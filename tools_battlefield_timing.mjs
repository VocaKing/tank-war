import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

const vite = await createServer({ appType: 'custom', server: { middlewareMode: true, ws: false } });
try {
  const { Game } = await vite.ssrLoadModule('/src/game/game.js');
  const { World } = await vite.ssrLoadModule('/src/world/world.js');
  const { createControl, CONTROL_RADIUS, SOLO_CONTROL_CAPTURE_SECONDS, contributionRate } = await vite.ssrLoadModule('/src/game/controlCapture.js');
  const { TANKS } = await vite.ssrLoadModule('/src/game/tankData.js');
  const { MAPS } = await vite.ssrLoadModule('/src/world/maps.js');
  assert.equal(TANKS.length,48,'Full production roster must not regress');
  assert.equal(new Set(TANKS.map(t=>t.id)).size,48);
  for (const id of ['t14','strv103','fv4005s1','m50ontos','centauro2','sprutsd','archer','bmpt','2s38','xm8ags','mauseng','pzh2000','aegis140','vesper48']) assert.ok(TANKS.some(t=>t.id===id),id+' missing');
  assert.ok(MAPS.every(m=>m.controlPoint.r===CONTROL_RADIUS));
  const {STATIONARY_SKILLS}=await vite.ssrLoadModule('/src/game/vehicleSkills.js');
  const stationary=TANKS.filter(t=>STATIONARY_SKILLS.has(t.skill?.id));
  assert.equal(stationary.length,7);
  assert.ok(stationary.every(t=>t.casemate&&t.cls==='Tank Destroyer'),'Stationary skills must remain exclusive to turretless TDs');
  assert.equal(TANKS.filter(t=>t.skill).length,34);

  const vehicle = (team = 0) => ({ team, pos: { x: 0, z: 0 }, alive: true, lastDamagedAt: -100 });
  function battlefield(tanks) {
    return Object.assign(Object.create(Game.prototype), {
      tanks, time: 0, ended: false, capture: [{ points: 0 }, { points: 0 }],
      control: createControl(),
      world: {
        bases: [{ x: -200, z: 0, r: 35 }, { x: 200, z: 0, r: 35 }],
        controlPoint: { x: 0, z: 0, r: CONTROL_RADIUS },
        setControlTeam(team) { this.markerTeam = team; },
      },
    });
  }
  const dt = 1 / 60;
  for (const [index, strength] of [1, 1.8, 2.4, 2.8, 3, 3.2, 3.4].entries()) {
    for (const team of [0, 1]) {
      const game = battlefield(Array.from({ length: index + 1 }, () => vehicle(team)));
      const time = SOLO_CONTROL_CAPTURE_SECONDS / strength;
      const ticks = Math.floor((time - 0.001) / dt);
      for (let i = 0; i < ticks; i++) game.updateCapture(dt);
      assert.ok(game.control.points < 100, 'the point must not be taken early');
      assert.equal(game.control.team, team);
      assert.equal(game.world.markerTeam, team);
      game.updateCapture(2 * dt);
      assert.equal(game.control.points, 100, 'the point must be taken at the expected rate');
    }
  }

  const ally = vehicle();
  const enemy = vehicle(1);
  const game = battlefield([
    ally, { ...vehicle(), airborne: true }, { ...vehicle(), afloat: true }, { ...vehicle(), alive: false },
  ]);
  game.updateCapture(30);
  assert.equal(game.control.points, 12.5, 'only the grounded, living occupant contributes');
  game.tanks.push(enemy);
  game.updateCapture(30);
  assert.equal(game.control.contested, true);
  assert.equal(game.control.points, 12.5, 'opposing tanks pause capture');
  ally.pos.x = 50;
  game.updateCapture(45);
  assert.equal(game.control.team, 1);
  assert.equal(game.control.points, 18.75, 'departed enemy credit is removed and new occupants accumulate from zero');
  enemy.pos.x = 50;
  game.updateCapture(2.5);
  assert.equal(game.control.team, null);
  assert.equal(game.control.points, 0, 'the empty point immediately returns to neutral');
  const a = vehicle(), b = vehicle(), reset = battlefield([a,b]);
  reset.updateCapture(60); assert.equal(reset.control.points,45);
  reset.resetControlContribution(a); assert.equal(reset.control.points,20);
  reset.time += 1; reset.updateCapture(24); assert.ok(Math.abs(reset.control.points-38)<1e-8);
  a.pos.x=CONTROL_RADIUS; reset.updateCapture(1); assert.ok(!reset.control.contributions.has(a));
  b.pos.x=CONTROL_RADIUS; reset.updateCapture(1); assert.equal(reset.control.points,0);

  const world = Object.assign(Object.create(World.prototype), {
    sun: new THREE.DirectionalLight(),
    sunDir: new THREE.Vector3(0.6, 0.7, 0.4).normalize(),
    terrain: { height: () => 0 },
    shadowS: 88, shadowTexel: 176 / 3072, shadowMotionLimit: 176 / 3072,
    shadowFocus: new THREE.Vector3(), shadowVehiclePoses: new WeakMap(),
  });
  const caster = {
    model: Object.fromEntries(['root', 'body', 'turret', 'gun', 'barrel'].map(name => [name, new THREE.Group()])),
    spec: { dims: { L: 6, W: 3, gunLen: 4 } }, alive: true,
  };
  const focus = new THREE.Vector3();
  const { root } = caster.model;
  const shadow = world.sun.shadow;
  const refresh = () => {
    shadow.needsUpdate = false; // The renderer consumes this flag after drawing the map.
    world.updateShadowCenter(focus, [caster]);
    return shadow.needsUpdate;
  };

  assert.equal(refresh(), true);
  for (let frame = 0; frame < 120; frame++) assert.equal(refresh(), false, 'a stationary scene uses the cached shadow');
  const lightPosition = world.sun.position.clone();
  for (const speed of [40, 45, 50]) {
    root.position.x += speed / 3.6 * dt;
    assert.equal(refresh(), true, 'a nearby moving tank updates the shadow in the current frame');
  }
  assert.deepEqual(world.sun.position.toArray(), lightPosition.toArray(), 'moving casters reuse the same shadow camera');
  root.rotation.y += Math.PI / 4;
  assert.equal(refresh(), true, 'turning moves the hull silhouette');
  caster.model.turret.rotation.y += 0.05;
  assert.equal(refresh(), true, 'turret traverse invalidates the shadow while parked');
  caster.model.gun.rotation.x += 0.05;
  assert.equal(refresh(), true, 'gun elevation invalidates the shadow while parked');
  caster.model.barrel.position.z -= 0.1;
  assert.equal(refresh(), true, 'recoil invalidates the shadow while parked');
  root.visible = false;
  assert.equal(refresh(), true, 'hiding a vehicle clears its cached shadow');
  assert.equal(refresh(), false, 'a hidden vehicle does not force extra refreshes');
  root.visible = true;
  root.position.x = 500;
  root.position.x += 1;
  assert.equal(refresh(), false, 'a vehicle outside the shadow map does not trigger an extra refresh');
  focus.x = 20;
  assert.equal(refresh(), true, 'the shadow camera follows significant camera travel');
  world.invalidateShadows();
  world.updateShadowCenter(focus, [caster]);
  assert.equal(shadow.needsUpdate, true, 'a scene change requests one more shadow draw');

  console.log('Verified full roster, independent control-point capture and motion-aware vehicle shadows.');
} finally {
  await vite.close();
}
