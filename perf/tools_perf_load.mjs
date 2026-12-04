// Perf: load-phase network + timing probe (byte counts per resource, long tasks, milestones).
// usage: node perf/tools_perf_load.mjs [base] [map] [q] [throttle=none|fast4g] [cold=1|0]
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:4180/tank-war/', map = process.argv[3] || 'village', q = process.argv[4] || 'high', throttle = process.argv[5] || 'none', cold = process.argv[6] !== '0';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/opt/google/chrome/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errs = [];
page.on('response', (r) => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 200)));
const cdp = await page.context().newCDPSession(page);
await cdp.send('Network.enable');
if (cold) await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
if (throttle === 'fast4g') await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: 9 * 1024 * 1024 / 8, uploadThroughput: 1.5 * 1024 * 1024 / 8 });
await page.addInitScript(() => {
  const P = window.__load = { longTasks: [] };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.longTasks.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch {}
});
await page.goto(`${base}?autostart=1&map=${map}&tank=sherman&q=${q}&seed=7`, { timeout: 240000 });
await page.waitForFunction(() => !!(window.__game && window.__game.player), null, { timeout: 600000, polling: 200 });
const playable = await page.evaluate(() => performance.now());
await page.waitForFunction(() => !!(window.__game && window.__game.world.hdrLoaded), null, { timeout: 600000, polling: 200 });
await page.waitForTimeout(3000);
const res = await page.evaluate(() => {
  const nav = performance.getEntriesByType('navigation')[0];
  const rs = performance.getEntriesByType('resource').map((r) => ({ name: r.name.replace(location.origin, ''), start: Math.round(r.startTime), end: Math.round(r.responseEnd), transfer: r.transferSize, decoded: r.decodedBodySize, encoded: r.encodedBodySize }));
  return { resources: rs, longTasks: window.__load.longTasks, domContentLoaded: Math.round(nav.domContentLoadedEventEnd), loadEvent: Math.round(nav.loadEventEnd) };
});
const total = res.resources.reduce((a, r) => a + (r.encoded || 0), 0);
console.log(JSON.stringify({ map, q, throttle, cold, playableMs: Math.round(playable), domContentLoaded: res.domContentLoaded, loadEvent: res.loadEvent, encodedBytesTotal: total, errs }));
for (const r of res.resources.sort((a, b) => b.encoded - a.encoded)) console.log(`${(r.encoded / 1024).toFixed(0).padStart(7)} KB  ${String(r.start).padStart(6)}-${String(r.end).padStart(6)} ms  ${r.name}`);
console.log('longTasks [start,dur]:', JSON.stringify(res.longTasks));
await browser.close();
