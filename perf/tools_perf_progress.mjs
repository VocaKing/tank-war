// Perf: progressive-load smoke test. Logs network start/end per asset, HDRI resolution in use over time,
// texture sizes of terrain maps over time, detailed-model state, and console errors. Optional screenshots.
// usage: node perf/tools_perf_progress.mjs [base] [map] [q] [seconds=40] [shotPrefix]
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:4180/tank-war/', map = process.argv[3] || 'village', q = process.argv[4] || 'high', secs = +(process.argv[5] || 40), shot = process.argv[6];
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/opt/google/chrome/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
page.on('response', (r) => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
const cdp = await page.context().newCDPSession(page); await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
await page.goto(`${base}?autostart=1&map=${map}&tank=sherman&q=${q}&seed=7`, { timeout: 240000 });
const t0 = Date.now();
const timeline = []; let shotDone = false;
while ((Date.now() - t0) / 1000 < secs) {
  let s = null;
  try {
    s = await page.evaluate(() => {
      const g = window.__game; if (!g) return { game: false };
      const tex = []; const seen = new Set();
      g.scene.traverse((o) => { const m = o.material; if (!m) return; for (const mm of Array.isArray(m) ? m : [m]) for (const k of ['map', 'normalMap']) { const t = mm[k]; if (t && t.image && t.image.width && !seen.has(t.uuid) && /leafy|forest|rocks|gravel|sand|dry/.test(t.name || '') ) { seen.add(t.uuid); } } });
      const bg = g.scene.background;
      const models = g.tanks.map((t) => { let d = false; t.model.root.traverse((o) => { if (o.userData.importedExpansion || o.userData.importedMaus || o.userData.importedFleet) d = true; }); return t.spec.id + ':' + (d ? 'detailed' : 'fallback'); });
      return { game: true, hdrLoaded: g.world.hdrLoaded, hdriRes: g.world.hdriRes || null, bgW: bg && bg.image ? bg.image.width : null, models };
    });
  } catch (e) { s = { err: e.message.slice(0, 80) }; }
  timeline.push({ t: Math.round(performance.now() ? (Date.now() - t0) : 0), ...s });
  if (shot && !shotDone && s && s.hdrLoaded) { await page.screenshot({ path: `${shot}-1k.png`, timeout: 120000 }).catch(() => {}); shotDone = true; }
  await page.waitForTimeout(1000);
}
if (shot) await page.screenshot({ path: `${shot}-final.png`, timeout: 180000 }).catch(() => {});
const res = await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => /hdr|glb|_2k\.jpg|shared\//.test(r.name)).map((r) => ({ n: r.name.replace(location.origin, '').replace('/tank-war/', ''), s: Math.round(r.startTime), e: Math.round(r.responseEnd), kb: Math.round(r.encodedBodySize / 1024) })));
let last = '';
for (const x of timeline) { const k = JSON.stringify({ ...x, t: 0 }); if (k !== last) { console.log('state', JSON.stringify(x)); last = k; } }
for (const r of res.sort((a, b) => a.s - b.s)) console.log(`net ${String(r.s).padStart(6)}-${String(r.e).padStart(6)} ms ${String(r.kb).padStart(6)} KB ${r.n}`);
console.log('errors', JSON.stringify(errs));
await browser.close();
