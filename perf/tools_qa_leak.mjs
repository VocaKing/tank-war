// QA: between-match leak probe. Plays N matches back to back (exit -> menu -> new battle), after each exit forces GC and
// records renderer.info.memory geometries/textures, JS heap and how many exited Game / Scene objects are still reachable
// (WeakRef). All waits use boolean predicates so Playwright never holds a handle to a game object.
// usage: node tools_qa_leak.mjs [base] [map] [q] [exits=3]   env DIST=<dist dir> serves that build via page.route
import { chromium } from 'playwright'; import fs from 'fs'; import path from 'path';
const base = process.argv[2] || 'http://localhost:4176/', map = process.argv[3] || 'village', q = process.argv[4] || 'low', N = +(process.argv[5] || 3);
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/opt/google/chrome/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } }); const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 200)));
if (process.env.DIST) await page.route('**/*', (rt) => { const u = new URL(rt.request().url()); if (!u.host.startsWith('localhost')) return rt.continue(); let f = path.join(process.env.DIST, decodeURIComponent(u.pathname)); if (u.pathname.endsWith('/')) f = path.join(f, 'index.html'); if (!fs.existsSync(f)) return rt.continue(); const ext = path.extname(f); rt.fulfill({ body: fs.readFileSync(f), contentType: { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.hdr': 'application/octet-stream' }[ext] }); });
await page.goto(`${base}?autostart=1&map=${map}&q=${q}&seed=7`, { timeout: 300000 });
await page.waitForFunction(() => !!(window.__game && window.__game.player && window.__game.world.hdrLoaded), null, { timeout: 600000, polling: 1000 });
const snap = (tag) => page.evaluate(async (tag) => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 3; i++) { window.gc && window.gc(); await w(300); }
  const R = window.__qaR; const refs = window.__qaRefs || []; return { tag, geo: R.info.memory.geometries, tex: R.info.memory.textures, heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), aliveGames: refs.filter((r) => r.g.deref()).length, aliveScenes: refs.filter((r) => r.s.deref()).length, exited: refs.length }; }, tag);
await page.evaluate(() => { window.__qaR = window.__game.renderer; window.__qaRefs = []; window.__game.debug.simulate(5); });
const out = [await snap('in match 1')]; console.log(JSON.stringify(out[0]));
for (let i = 0; i < N; i++) {
  await page.evaluate(() => { const g = window.__game; window.__qaRefs.push({ g: new WeakRef(g), s: new WeakRef(g.scene) }); g.exit(); });
  const s = await snap('after exit ' + (i + 1)); out.push(s); console.log(JSON.stringify(s));
  if (i === N - 1) break;
  await page.evaluate(() => { window.__qaPrev = null; document.getElementById('m-battle').click(); });
  await page.waitForFunction((k) => !!(window.__game && window.__game.player && window.__qaRefs.every((r) => r.g.deref() !== window.__game) && window.__game.world.hdrLoaded), i, { timeout: 600000, polling: 1000 });
  await page.evaluate(() => window.__game.debug.simulate(5));
}
console.log(JSON.stringify({ map, q, dist: process.env.DIST || 'server', out, errs }));
await browser.close();
