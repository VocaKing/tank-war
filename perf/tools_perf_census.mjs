// Perf: per-frame draw-call / triangle census by scene category, separating main camera pass and shadow passes.
// usage: node perf/tools_perf_census.mjs [base] [map] [q]
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:4180/tank-war/', map = process.argv[3] || 'village', q = process.argv[4] || 'high';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/opt/google/chrome/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
await page.goto(`${base}?autostart=1&map=${map}&tank=sherman&q=${q}&seed=7`, { timeout: 240000 });
await page.waitForFunction(() => !!(window.__game && window.__game.player && window.__game.world.hdrLoaded), null, { timeout: 600000, polling: 500 });
const out = await page.evaluate(() => {
  const g = window.__game, R = g.renderer, gl = R.getContext();
  g.debugPaused = true; // stop rAF loop updates; we drive frames manually
  // classify objects
  const tankRoots = new Set(g.tanks.map((t) => t.model.root));
  const cat = (o) => {
    let p = o, inTank = false, names = [];
    while (p) { if (tankRoots.has(p)) inTank = true; names.push(p.name || p.type); p = p.parent; }
    if (inTank) return 'tanks';
    const path = names.reverse().join('/');
    if (/vegetation/.test(path)) return 'vegetation';
    if (/grass/i.test(path) || (o.material && o.material.customProgramCacheKey && o.material.customProgramCacheKey() === 'grass5')) return 'grass';
    if (/terrain/i.test(path)) return 'terrain';
    if (/water/i.test(path)) return 'water';
    if (/structure|building/i.test(path)) return 'structures';
    if (/sky/i.test(path)) return 'sky';
    return 'other:' + (names[1] || names[0] || o.type);
  };
  const orig = R.renderBufferDirect; const seq = [];
  let log = [], pass = 0;
  R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const before = R.info.render.calls;
    const r = orig.call(this, camera, scene, geometry, material, object, group);
    const dc = R.info.render.calls - before;
    const idx = geometry.index, cnt = group ? group.count : (idx ? idx.count : geometry.attributes.position.count);
    let tris = cnt / 3; if (object.isInstancedMesh) tris *= object.count;
    if (!seq.length || seq[seq.length-1].rt !== R.getRenderTarget()) seq.push({ rt: R.getRenderTarget(), label: (R.getRenderTarget() ? 'rt' + (R.getRenderTarget().depthTexture ? '(depthTex)' : '') : 'screen') + '@' + (camera.isOrthographicCamera ? 'ortho' : 'persp'), draws: 0 });
    seq[seq.length-1].draws += dc;
    const pk = R.getRenderTarget() ? 'offscreen(' + (R.getRenderTarget().depthTexture || R.getRenderTarget().texture?.format === 1026 ? 'depth/shadow' : 'color') + ')' : 'screen';
    log.push({ pass: pk, cam: camera.type + (camera.isOrthographicCamera ? '-ortho' : ''), cat: cat(object), dc, tris: Math.round(tris), inst: object.isInstancedMesh ? object.count : 1 });
    return r;
  };
  // warm-up frame then measure
  g.__origRender ? g.__origRender() : g.render();
  for (const s of [g.world.sun, g.world.farSun]) if (s) s.shadow.needsUpdate = true;
  log = []; seq.length = 0;
  R.info.autoReset = false; R.info.reset();
  const t0 = performance.now();
  g.render();
  const ms = performance.now() - t0;
  const total = { calls: R.info.render.calls, tris: R.info.render.triangles };
  const agg = {};
  for (const e of log) { const k = e.pass + ' | ' + e.cat; agg[k] ||= { draws: 0, tris: 0, objs: 0 }; agg[k].draws += e.dc; agg[k].tris += e.tris; agg[k].objs++; }
  // scene object counts
  const sc = {}; g.scene.traverse((o) => { if (o.isMesh || o.isInstancedMesh || o.isPoints || o.isSprite) { const k = cat(o); sc[k] ||= { n: 0, visible: 0 }; sc[k].n++; if (o.visible) sc[k].visible++; } });
  return { seq: seq.map(x => x.label + ':' + x.draws), map: g.world.def.id, q: g.quality, post: !!g.post, ms: +ms.toFixed(1), total, agg, sc, shadowAuto: { near: g.world.sun.shadow.autoUpdate, far: g.world.farSun ? g.world.farSun.shadow.autoUpdate : null } };
});
console.log(JSON.stringify({ map: out.map, q: out.q, post: out.post, renderCpuMs: out.ms, totalCalls: out.total.calls, totalTris: out.total.tris }));
for (const [k, v] of Object.entries(out.agg).sort((a, b) => b[1].draws - a[1].draws)) console.log(`${String(v.draws).padStart(5)} draws ${String(v.tris).padStart(9)} tris  ${k}`);
console.log('pass sequence:', JSON.stringify(out.seq));
console.log('scene renderables:', JSON.stringify(out.sc));
await browser.close();
