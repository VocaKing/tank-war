// Perf: vegetation / tank mesh breakdown (chunks, LOD, material groups, shadow casting).
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:4180/tank-war/', map = process.argv[3] || 'village', q = process.argv[4] || 'high';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/opt/google/chrome/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
await page.goto(`${base}?autostart=1&map=${map}&tank=sherman&q=${q}&seed=7`, { timeout: 240000 });
await page.waitForFunction(() => !!(window.__game && window.__game.player && window.__game.world.hdrLoaded), null, { timeout: 600000, polling: 500 });
const out = await page.evaluate(() => {
  const g = window.__game, veg = g.world.veg;
  const chunks = [];
  for (const [k, ch] of veg.chunks) {
    const types = {};
    for (const [type, pair] of Object.entries(ch.meshes)) types[type] = pair.map((m) => ({ count: m.count, visible: m.visible, groups: m.geometry.groups.length, cast: m.castShadow, mats: Array.isArray(m.material) ? m.material.length : 1 }));
    chunks.push({ k, near: ch.near, types });
  }
  const tanks = g.tanks.map((t) => {
    let meshes = 0, inst = 0, cast = 0, draws = 0, tris = 0;
    t.model.root.traverse((o) => {
      if (!(o.isMesh || o.isInstancedMesh)) return;
      let vis = true; for (let p = o; p; p = p.parent) if (!p.visible) vis = false;
      if (!vis) return;
      meshes++; if (o.isInstancedMesh) inst++;
      const groups = o.geometry.groups.length || 1;
      draws += Array.isArray(o.material) ? groups : 1;
      if (o.castShadow) cast++;
      const idx = o.geometry.index, c = idx ? idx.count : o.geometry.attributes.position.count;
      tris += (c / 3) * (o.isInstancedMesh ? o.count : 1);
    });
    return { id: t.spec.id, meshes, inst, cast, draws, tris: Math.round(tris) };
  });
  return { chunks: chunks.length, chunkDetail: chunks, tanks, lodDist: veg.lodDist, chunkSize: veg.chunkSize };
});
console.log('chunks', out.chunks, 'chunkSize', out.chunkSize, 'lodDist', out.lodDist);
for (const c of out.chunkDetail) console.log(JSON.stringify(c));
for (const t of out.tanks) console.log(JSON.stringify(t));
await browser.close();
