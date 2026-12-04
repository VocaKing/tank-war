// Perf: order of 1k vs 2k texture/HDRI requests and when each resolution is applied to scene textures.
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:4180/tank-war/', map = process.argv[3] || 'village', q = process.argv[4] || 'high', secs = +(process.argv[5] || 45);
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/opt/google/chrome/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const cdp = await page.context().newCDPSession(page); await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
await page.goto(`${base}?autostart=1&map=${map}&tank=sherman&q=${q}&seed=7`);
const t0 = Date.now(); const tl = [];
while ((Date.now() - t0) / 1000 < secs) {
  const s = await page.evaluate(() => {
    const g = window.__game; if (!g) return null;
    const sizes = {};
    g.scene.traverse((o) => { for (const m of Array.isArray(o.material) ? o.material : [o.material]) { if (!m) return; for (const k of ['map', 'normalMap']) { const t = m[k]; if (t && t.image && t.image.width >= 512) { const key = (t.image.width >= 2048 ? '2k' : '1k'); sizes[key] = (sizes[key] || 0) + 1; } } } });
    let det = 0; for (const t of g.tanks) t.model.root.traverse((o) => { if (o.userData.importedExpansion || o.userData.importedMaus || o.userData.importedFleet) det++; });
    return { hdri: g.world.hdriRes || null, sizes, detailedNodes: det };
  }).catch(() => 'busy');
  tl.push({ t: Date.now() - t0, s });
  await page.waitForTimeout(1000);
}
let last = '';
for (const x of tl) { const k = JSON.stringify(x.s); if (k !== last) { console.log('state', x.t, k); last = k; } }
const res = await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => /tex\/.*\.(jpg|hdr)/.test(r.name)).map((r) => ({ n: r.name.split('/tex/')[1], s: Math.round(r.startTime), e: Math.round(r.responseEnd) })));
for (const r of res.sort((a, b) => a.s - b.s)) console.log(`net ${String(r.s).padStart(6)}-${String(r.e).padStart(6)} ${r.n}`);
await browser.close();
