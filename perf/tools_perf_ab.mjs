// Perf: interleaved A/B load benchmark. Serves two builds (A = baseline dist, B = perf dist) through page.route on the
// same origin, alternating A,B,A,B... so box-load drift hits both equally. Cold cache per run.
// Records milestones (menu ready, game built, first frame, HDRI seen, env visible), 1k-HDRI-applied time, bytes by type,
// draw calls / triangles / JS update+render CPU over a 20 s simulated battle with rendered frames, heap.
// usage: A=<dist> B=<dist> MAPS=village QS=high,medium REPS=2 node perf/tools_perf_ab.mjs
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path';
const A = process.env.A, B = process.env.B, maps = (process.env.MAPS || 'village').split(','), qs = (process.env.QS || 'high,medium').split(',');
const REPS = +(process.env.REPS || 2), SIM = +(process.env.SIM || 20), OUT = process.env.OUT || 'perf/results/ab.json';
const origin = 'http://perf.local/tank-war/';
const mime = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.hdr': 'application/octet-stream', '.json': 'application/json', '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/opt/google/chrome/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const INIT = () => {
  const B = window.__bench = { t: {}, frames: [] }; const now = () => performance.now();
  let _g, _r; Object.defineProperty(window, '__game', { configurable: true, get: () => _g, set: (v) => { _g = v; if (v && B.t.gameBuiltMs == null) B.t.gameBuiltMs = now(); } });
  Object.defineProperty(window, '__ready', { configurable: true, get: () => _r, set: (v) => { _r = v; if (v && B.t.menuReadyMs == null) B.t.menuReadyMs = now(); } });
  const raf = window.requestAnimationFrame.bind(window); let patched = false, cur = null;
  window.requestAnimationFrame = (cb) => raf((ts) => {
    const t0 = now(); const g = _g; const ld = document.querySelector('.loading');
    if (cur) { cur.endMs = t0; B.frames.push(cur); cur = null; }
    if (g && !patched) { patched = true; const R = g.renderer; R.info.autoReset = false; B.R = R;
      const u = g.update.bind(g), r = g.render.bind(g);
      g.update = (dt) => { const a = now(); u(dt); if (cur) cur.updateMs += now() - a; };
      g.render = () => { const a = now(); r(); if (cur) { cur.renderMs += now() - a; cur.drawCalls = R.info.render.calls; cur.triangles = R.info.render.triangles; } }; }
    if (g && B.t.firstFrameMs == null && ld && ld.style.display === 'none') B.t.firstFrameMs = t0;
    if (g && g.world) {
      if (g.world.hdriRes === '1k' && B.t.hdri1kMs == null) B.t.hdri1kMs = t0;
      if (g.world.hdrLoaded && B.t.hdrSeenMs == null) B.t.hdrSeenMs = t0;
      if (g.world.hdrLoaded && (!g.world.hdriRes || g.world.hdriRes === (g.quality === 'low' ? '1k' : '2k')) && B.t.hdriFinalMs == null) B.t.hdriFinalMs = t0;
    }
    if (g && B.t.firstFrameMs != null) { g.renderer.info.reset(); cur = { start: t0, updateMs: 0, renderMs: 0, drawCalls: 0, triangles: 0 }; }
    cb(ts);
  });
};
async function run(dist, label, map, q) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } }); const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 200)));
  page.on('response', (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) errs.push(r.status() + ' ' + r.url()); });
  await page.route('**/*', (rt) => {
    const u = new URL(rt.request().url()); if (u.host !== 'perf.local') return rt.continue();
    let rel = decodeURIComponent(u.pathname).replace(/^\/tank-war\//, ''); if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    const f = path.join(dist, rel); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return rt.fulfill({ status: 404, body: 'nf' });
    rt.fulfill({ body: fs.readFileSync(f), contentType: mime[path.extname(f)] || 'application/octet-stream' });
  });
  await page.addInitScript(INIT);
  const res = { label, map, q };
  try {
    await page.goto(`${origin}?autostart=1&map=${map}&tank=sherman&q=${q}&seed=7`, { timeout: 240000 });
    await page.waitForFunction(() => !!(window.__bench && window.__bench.t.firstFrameMs != null), null, { timeout: 600000, polling: 250 });
    // rendered battle stretch: simulate SIM seconds of battle in 1/30 s steps, interleaved with real rendered frames
    const battle = await page.evaluate(async (SIM) => {
      const g = window.__game; g.player.damage = () => {}; g.timeLimit = 1e9;
      const upd = [], ren = [], draws = [], tris = [];
      const n = Math.round(SIM / 0.5);
      for (let i = 0; i < n; i++) {
        const a = performance.now(); for (let k = 0; k < 15; k++) g.update(1 / 30); upd.push((performance.now() - a) / 15);
        const b = performance.now(); g.render(); ren.push(performance.now() - b);
        draws.push(g.renderer.info.render.calls); tris.push(g.renderer.info.render.triangles);
        await new Promise((r) => setTimeout(r, 0));
      }
      return { upd, ren, draws, tris, gameTime: g.time };
    }, SIM);
    await page.waitForFunction(() => !!(window.__game.world.hdrLoaded), null, { timeout: 300000, polling: 500 }).catch(() => {});
    await page.waitForTimeout(4000);
    Object.assign(res, await page.evaluate(() => {
      const B = window.__bench, g = window.__game, R = g.renderer; if (window.gc) { window.gc(); window.gc(); }
      const rs = performance.getEntriesByType('resource');
      const bytes = { total: 0, glb: 0, hdr: 0, tex: 0, js: 0, sharedDup: 0 }; const seen = new Map();
      for (const r of rs) { const kb = r.encodedBodySize / 1024; bytes.total += kb;
        if (/\.glb/.test(r.name)) bytes.glb += kb; else if (/\.hdr/.test(r.name)) bytes.hdr += kb; else if (/\/tex\/.*\.jpg/.test(r.name)) bytes.tex += kb; else if (/\.js$/.test(r.name)) bytes.js += kb;
        if (/shared\//.test(r.name)) { const c = (seen.get(r.name) || 0) + 1; seen.set(r.name, c); if (c > 1) bytes.sharedDup += kb; } }
      for (const k in bytes) bytes[k] = Math.round(bytes[k]);
      let detailed = 0; for (const t of g.tanks) { let d = false; t.model.root.traverse((o) => { if (o.userData.importedExpansion || o.userData.importedMaus || o.userData.importedFleet) d = true; }); if (d) detailed++; }
      return { t: Object.fromEntries(Object.entries(B.t).map(([k, v]) => [k, Math.round(v)])), bytes, programs: R.info.programs.length, geometries: R.info.memory.geometries, textures: R.info.memory.textures, heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), hdriRes: g.world.hdriRes || 'n/a', detailedTanks: detailed, quality: g.quality };
    }));
    const st = (a) => { const s = [...a].sort((x, y) => x - y); const p = (q) => s.length ? +s[Math.min(s.length - 1, Math.floor(q * s.length))].toFixed(2) : null; return { med: p(0.5), p95: p(0.95), avg: s.length ? +(s.reduce((x, y) => x + y, 0) / s.length).toFixed(2) : null }; };
    res.battle = { updateMs: st(battle.upd), renderCpuMs: st(battle.ren), drawCalls: st(battle.draws), triangles: st(battle.tris), gameTime: +battle.gameTime.toFixed(1) };
  } catch (e) { res.error = e.message.slice(0, 300); }
  res.errors = errs; res.load = fs.readFileSync('/proc/loadavg', 'utf8').split(' ')[0];
  await page.close();
  return res;
}
const all = [];
for (let rep = 0; rep < REPS; rep++) for (const map of maps) for (const q of qs) for (const [label, dist] of [['A-baseline', A], ['B-perf', B]]) {
  const r = await run(dist, label, map, q); all.push(r);
  console.log(JSON.stringify(r));
  fs.writeFileSync(OUT, JSON.stringify(all, null, 1));
}
await browser.close();
