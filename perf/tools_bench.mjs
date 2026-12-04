// Tank War load + frame benchmark (QA, reusable by the whole team).
// usage: node tools_bench.mjs [base=http://localhost:4176/] [maps=village] [qualities=high] [tank=sherman]
//        options (env):  FRAMES=10 (sampled frames after the environment is visible)  W=960 H=540 (viewport)
//                        DIST=<dist dir> (serve that build through page.route instead of the server's dist; A/B without a 2nd port)
//                        LABEL=<name> (tag in the JSON)  OUT=<file.json> (append/merge results, keyed by label/map/q)  SEED=7
//        maps / qualities may be comma lists; each combination runs in a fresh page, sequentially (no parallel load noise).
// Output: one JSON line per run + a one-line summary per run; OUT file holds { runs: [...] }.
//
// Milestones (ms since navigation start, performance.now() in the page; captured by an init script, no game-code hooks):
//   menuReadyMs     window.__ready set: all JS downloaded/parsed, renderer + garage created, autostart begins
//   gameBuiltMs     window.__game set: Game constructor returned = terrain, water, structures (buildings/props/fences),
//                   vegetation, grass, nav, tanks and post composer built (all synchronous; HDRI still loading)
//   firstFrameMs    first requestAnimationFrame callback after the loading overlay is hidden = the first in-game frame
//                   (main.js renders once synchronously - shader compile - before hiding the overlay) is on screen
//   envVisibleMs    "full environment visible": world.hdrLoaded (HDRI decoded + PMREM env + background set) AND, on High,
//                   game.post exists AND two consecutive frames rendered after that with no new shader program compiled
//                   (renderer.info.programs.length stable = env-map / fog / post shader variants all compiled). Timestamp
//                   = end of the first of those two stable frames.
//   hdrSeenMs / postSeenMs  first frame start at which world.hdrLoaded / game.post were true (diagnostic: where env time goes)
//   (derived) buildMs = gameBuiltMs - menuReadyMs, firstRenderMs = firstFrameMs - gameBuiltMs, envAfterFirstMs = env - first
// Frame metrics over FRAMES frames after envVisible: frameMs (rAF interval: median/p95), updateMs (Game.update JS),
// renderMs (Game.render CPU incl. GL submit), drawCalls / triangles (renderer.info summed over every pass of a frame:
// autoReset is turned off and reset at frame start), programs, geometries, textures, heapMB (after gc).
// NOTE: on the QA box WebGL is SwiftShader (software). Absolute times are far slower than a real GPU; compare runs made
// on the same box at similar load (check `uptime`). Draw calls / triangles / heap / build-time ratios are meaningful.
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path';
const base = process.argv[2] || 'http://localhost:4176/';
const maps = (process.argv[3] || 'village').split(','); const quals = (process.argv[4] || 'high').split(','); const tank = process.argv[5] || 'sherman';
const FRAMES = +(process.env.FRAMES || 10), W = +(process.env.W || 960), H = +(process.env.H || 540), SEED = process.env.SEED || 7, LABEL = process.env.LABEL || (process.env.DIST ? path.basename(process.env.DIST) : 'server');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/opt/google/chrome/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const INIT = () => {
  const B = window.__bench = { t: {}, frames: [], stableN: 0 }; const now = () => performance.now();
  let _g, _r; Object.defineProperty(window, '__game', { configurable: true, get: () => _g, set: (v) => { _g = v; if (v && B.t.gameBuiltMs == null) B.t.gameBuiltMs = now(); } });
  Object.defineProperty(window, '__ready', { configurable: true, get: () => _r, set: (v) => { _r = v; if (v && B.t.menuReadyMs == null) B.t.menuReadyMs = now(); } });
  const raf = window.requestAnimationFrame.bind(window); let lastStart = null, patched = false, lastProg = -1, cur = null;
  window.requestAnimationFrame = (cb) => raf((ts) => {
    const t0 = now(); const g = _g; const ld = document.querySelector('.loading');
    if (cur) { cur.endMs = t0; B.frames.push(cur); cur = null; }
    if (g && !patched) { patched = true; const R = g.renderer; R.info.autoReset = false; B.R = R;
      const u = g.update.bind(g), r = g.render.bind(g); g.update = (dt) => { const a = now(); u(dt); if (cur) cur.updateMs += now() - a; };
      g.render = () => { const a = now(); r(); if (cur) { cur.renderMs += now() - a; cur.drawCalls = R.info.render.calls; cur.triangles = R.info.render.triangles; } }; }
    if (g && B.t.firstFrameMs == null && ld && ld.style.display === 'none') B.t.firstFrameMs = t0;
    if (g && B.t.firstFrameMs != null) {
      const R = g.renderer; R.info.reset(); const progs = (R.info.programs || []).length;
      if (g.world.hdrLoaded && B.t.hdrSeenMs == null) B.t.hdrSeenMs = t0; if (g.post && B.t.postSeenMs == null) B.t.postSeenMs = t0;
      const envReady = g.world.hdrLoaded && (g.quality !== 'high' || !!g.post);
      if (B.t.envVisibleMs == null) { if (envReady && progs === lastProg) { if (++B.stableN === 1) B.envCand = t0; if (B.stableN >= 2) B.t.envVisibleMs = B.envCand; } else B.stableN = 0; }
      lastProg = progs; cur = { start: t0, updateMs: 0, renderMs: 0, drawCalls: 0, triangles: 0, envVisible: B.t.envVisibleMs != null, programs: progs };
    }
    lastStart = t0; cb(ts);
  });
};
let all = []; if (process.env.OUT && fs.existsSync(process.env.OUT)) { try { all = JSON.parse(fs.readFileSync(process.env.OUT, 'utf8')).runs || []; } catch { all = []; } }
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.floor(s.length / 2)].toFixed(1) : null; }; const p95 = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * 0.95))].toFixed(1) : null; };
for (const map of maps) for (const q of quals) {
  const page = await browser.newPage({ viewport: { width: W, height: H } }); const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 200)));
  if (process.env.DIST) await page.route('**/*', (rt) => { const u = new URL(rt.request().url()); if (!u.host.startsWith('localhost')) return rt.continue(); let f = path.join(process.env.DIST, decodeURIComponent(u.pathname)); if (u.pathname.endsWith('/')) f = path.join(f, 'index.html'); if (!fs.existsSync(f)) return rt.continue(); const ext = path.extname(f); rt.fulfill({ body: fs.readFileSync(f), contentType: { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.hdr': 'application/octet-stream', '.json': 'application/json' }[ext] }); });
  await page.addInitScript(INIT);
  const res = { label: LABEL, map, q, tank, viewport: [W, H], frames: FRAMES };
  try {
    await page.goto(`${base}?autostart=1&map=${map}&tank=${tank}&q=${q}&seed=${SEED}`, { timeout: 240000 });
    await page.waitForFunction(() => !!(window.__bench && window.__bench.t.envVisibleMs != null), null, { timeout: 600000, polling: 500 });
    await page.waitForFunction((n) => window.__bench.frames.filter((f) => f.envVisible).length >= n, FRAMES, { timeout: 900000, polling: 500 });
    Object.assign(res, await page.evaluate(() => { const B = window.__bench, g = window.__game, R = g.renderer; if (window.gc) { window.gc(); window.gc(); }
      const fr = B.frames.filter((f) => f.envVisible); const sc = { objects: 0, meshes: 0 }; g.scene.traverse((o) => { sc.objects++; if (o.isMesh || o.isInstancedMesh) sc.meshes++; });
      return { t: Object.fromEntries(Object.entries(B.t).map(([k, v]) => [k, Math.round(v)])), fr: fr.map((f) => ({ frameMs: f.endMs - f.start, updateMs: f.updateMs, renderMs: f.renderMs, drawCalls: f.drawCalls, triangles: f.triangles })),
        programs: (R.info.programs || []).length, geometries: R.info.memory.geometries, textures: R.info.memory.textures, heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), scene: sc, hdri: g.world.hdrLoaded, post: !!g.post }; }));
    const t = res.t; res.derived = { buildMs: t.gameBuiltMs - t.menuReadyMs, firstRenderMs: t.firstFrameMs - t.gameBuiltMs, envAfterFirstMs: t.envVisibleMs - t.firstFrameMs, compileAfterHdrMs: t.envVisibleMs - t.hdrSeenMs };
    const F = res.fr; res.frame = { frameMs_med: med(F.map((f) => f.frameMs)), frameMs_p95: p95(F.map((f) => f.frameMs)), updateMs_med: med(F.map((f) => f.updateMs)), renderMs_med: med(F.map((f) => f.renderMs)), drawCalls_med: med(F.map((f) => f.drawCalls)), triangles_med: med(F.map((f) => f.triangles)) }; delete res.fr;
  } catch (e) { res.error = e.message.slice(0, 300); }
  res.consoleErrors = errs; res.load = fs.readFileSync('/proc/loadavg', 'utf8').split(' ')[0]; res.at = new Date().toISOString();
  console.log(JSON.stringify(res));
  if (!res.error) console.log(`BENCH ${LABEL} ${map}/${q}: first frame ${(res.t.firstFrameMs / 1000).toFixed(1)} s, env visible ${(res.t.envVisibleMs / 1000).toFixed(1)} s (build ${(res.derived.buildMs / 1000).toFixed(1)} s), frame ${res.frame.frameMs_med} ms (update ${res.frame.updateMs_med} / render ${res.frame.renderMs_med}), ${res.frame.drawCalls_med} draws, ${(res.frame.triangles_med / 1e6).toFixed(2)} M tris, heap ${res.heapMB} MB, ${errs.length} errors`);
  else console.log(`BENCH ${LABEL} ${map}/${q}: ERROR ${res.error}`);
  all = all.filter((r) => !(r.label === res.label && r.map === map && r.q === q)); all.push(res);
  if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify({ note: 'tools_bench.mjs results; times in ms since navigation start; SwiftShader box', runs: all }, null, 1));
  await page.close();
}
await browser.close();
