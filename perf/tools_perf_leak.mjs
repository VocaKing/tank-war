// Perf: between-match leak probe (fixed restart: uses window.__start directly instead of the BATTLE button,
// which now opens the map-select screen). Records renderer.info memory + JS heap after GC, and whether the
// exited Game / Scene are still reachable (WeakRef). usage: node perf/tools_perf_leak.mjs [base] [map] [q] [matches=3]
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:4180/tank-war/', map = process.argv[3] || 'village', q = process.argv[4] || 'high', N = +(process.argv[5] || 3);
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/opt/google/chrome/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
await page.goto(`${base}?autostart=1&map=${map}&tank=sherman&q=${q}&seed=7`, { timeout: 300000 });
await page.waitForFunction(() => !!(window.__game && window.__game.player && window.__game.world.hdrLoaded), null, { timeout: 600000, polling: 1000 });
const snap = (tag) => page.evaluate(async (tag) => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 3; i++) { window.gc && window.gc(); await w(300); }
  const R = window.__qaR; const refs = window.__qaRefs || []; return { tag, geo: R.info.memory.geometries, tex: R.info.memory.textures, progs: R.info.programs.length, heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), aliveGames: refs.filter((r) => r.g.deref()).length, aliveScenes: refs.filter((r) => r.s.deref()).length, exited: refs.length }; }, tag);
await page.evaluate(() => { window.__qaR = window.__game.renderer; window.__qaRefs = []; window.__game.debug.simulate(5); });
console.log(JSON.stringify(await snap('in match 1')));
for (let i = 0; i < N; i++) {
  await page.evaluate(() => { const g = window.__game; window.__qaRefs.push({ g: new WeakRef(g), s: new WeakRef(g.scene) }); g.exit(); });
  console.log(JSON.stringify(await snap('after exit ' + (i + 1))));
  if (i === N - 1) break;
  await page.evaluate(([map, q]) => { window.__start({ tankId: 'sherman', mapId: map, quality: q }, false); }, [map, q]);
  await page.waitForFunction(() => !!(window.__game && window.__game.player && window.__game.world.hdrLoaded), null, { timeout: 600000, polling: 1000 });
  await page.evaluate(() => window.__game.debug.simulate(5));
  console.log(JSON.stringify(await snap('in match ' + (i + 2))));
}
await browser.close();
