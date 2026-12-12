import * as THREE from 'three';
import './render/atmos.js';
import { Garage } from './ui/garage.js';
import { Menu } from './ui/menu.js';
import { initPhysics } from './game/physics.js';
import { Game } from './game/game.js';
import { TANK_BY_ID, refreshLocalBalance } from './game/tankData.js';
import { STORAGE_KEY } from './game/balanceConfig.js';
import { loadDetailedTankModel } from './models/tankModel.js';
import { Audio } from './game/audio.js';
import { setMaxAniso } from './world/textures.js';
import { isMobile } from './ui/touchControls.js';
import { renderPixelRatio } from './render/pixelRatio.js';
import { readGraphics, saveGraphics, mobilePixelRatio, graphicsWorldOptions } from './render/mobileGraphics.js';
import { openGraphicsPanel } from './ui/graphicsSettings.js';
import { detectGpuTier } from './render/gpuTier.js';
import './ui/mobile.css';
import { openTouchLayoutEditor } from './ui/touchLayoutEditor.js';

const canvas = document.getElementById('gl'); const ui = document.getElementById('ui');
const params = new URLSearchParams(location.search);
const mobile = isMobile(); if (mobile) { document.body.classList.add('mobile-mode'); document.documentElement.classList.add('mobile-device'); }
let mobileGraphics = mobile ? readGraphics() : null;
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, powerPreference: 'high-performance' }); }
catch(e) {
  ui.innerHTML='<div style="pointer-events:auto;padding:24px"><h2>3D graphics unavailable</h2><p>当前设备未能启动 WebGL。仍可编辑坦克平衡配置。</p><button id="fallback-balance">游戏平衡编辑器</button></div>';
  document.getElementById('fallback-balance').onclick=()=>import('./ui/balanceEditor.js');
  throw e;
}
function resizeRenderer(quality) {
  const ratio = mobile ? mobilePixelRatio(innerWidth,innerHeight,devicePixelRatio,mobileGraphics,Math.min(renderer.capabilities.maxTextureSize,renderer.getContext().getParameter(renderer.getContext().MAX_RENDERBUFFER_SIZE))) : renderPixelRatio(quality, innerWidth, innerHeight, devicePixelRatio, false);
  if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight);
}
resizeRenderer('menu');
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9; renderer.outputColorSpace = THREE.SRGBColorSpace;
setMaxAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
const audio = new Audio();
if (window.SteelFrontAndroid) {
  window.__steelFrontAndroidLifecycle = active => {
    if (!active) {
      const battle = window.__game;
      if (battle && !battle.ended && !battle.paused) battle.setPaused(true);
      battle?.touch?.clear();
      if (audio.ctx?.state === 'running') audio.ctx.suspend().catch(() => {});
    } else if (audio.ctx?.state === 'suspended') audio.resume();
  };
  document.addEventListener('visibilitychange', () => {
    window.__steelFrontAndroidLifecycle(!document.hidden);
  });
}

const garage = new Garage(renderer); garage.resize(innerWidth, innerHeight);
let game = null; let mode = 'menu';
const loading = document.createElement('div'); loading.className = 'loading'; loading.innerHTML = '<div><h2>Generating battlefield…</h2><p>Sculpting 1.4 km of terrain, planting forests, building villages</p><div class="spin"></div></div>'; ui.appendChild(loading);
const gpuTier = detectGpuTier(renderer); window.__gpuTier = gpuTier;
const menu = new Menu(ui, garage, start, openBalance);
// First desktop visit without a saved graphics choice: weak GPUs start on Medium/Low instead of High.
if (!mobile && !localStorage.getItem('tw_q') && gpuTier.tier !== 'high') { menu.quality = gpuTier.tier; const qs = menu.root.querySelector('#m-q'); if (qs) qs.value = gpuTier.tier; }
function syncGarageBalance() {
  if (mode !== 'menu' || !refreshLocalBalance()) return;
  menu.select(menu.tank);
  if (menu.armorOn) menu.refreshArmor();
}
addEventListener('storage', (event) => {
  if (event.storageArea === localStorage && (event.key === STORAGE_KEY || event.key === null)) syncGarageBalance();
});
addEventListener('pageshow', syncGarageBalance);
const requestedTank = params.get('tank');
const tankId = Object.prototype.hasOwnProperty.call(TANK_BY_ID, requestedTank) ? requestedTank : null;
if (tankId && !params.has('autostart')) menu.select(tankId);
if (mobile) { if (!localStorage.getItem('tw_mobile_q_init')) { menu.quality='medium'; menu.root.querySelector('#m-q').value='medium'; localStorage.setItem('tw_q','medium'); localStorage.setItem('tw_mobile_q_init','1'); } const hint=document.createElement('div');hint.className='mobile-garage-hint';hint.textContent='手机版 v2 · 滑动查看全部功能 · 战斗建议横屏';menu.root.prepend(hint);
 const inspect=document.createElement('button');inspect.className='mobile-inspect';inspect.textContent='全屏查看 3D 模型';menu.root.append(inspect);
 const back=document.createElement('button');back.className='mobile-inspect-back';back.textContent='返回车库';back.hidden=true;ui.append(back);
 const graphicsButton=document.createElement('button');graphicsButton.className='mobile-inspect mobile-graphics-button';graphicsButton.textContent='画质设置 / Graphics settings';menu.root.append(graphicsButton);
 graphicsButton.onclick=()=>{if(mode!=='menu')return;menu.show(false);openGraphicsPanel(ui,{quality:menu.quality,settings:mobileGraphics,maxDimension:Math.min(renderer.capabilities.maxTextureSize,renderer.getContext().getParameter(renderer.getContext().MAX_RENDERBUFFER_SIZE)),onSave:(quality,settings)=>{saveGraphics(settings);mobileGraphics=settings;menu.quality=quality;localStorage.setItem('tw_q',quality);menu.root.querySelector('#m-q').value=quality;resizeRenderer('menu');garage.resize(innerWidth,innerHeight);},onClose:()=>menu.show(true)});};
 const layoutButton=document.createElement('button');layoutButton.className='mobile-inspect mobile-layout-button';layoutButton.textContent='自定义战斗按键 / Controls';menu.root.append(layoutButton);
 layoutButton.onclick=()=>{if(mode!=='menu')return;menu.show(false);openTouchLayoutEditor(ui,()=>menu.show(true));};
 if(window.SteelFrontAndroid?.checkForUpdates){const update=document.createElement('button');update.className='mobile-inspect';update.textContent='检查更新 / Check for Updates';menu.root.append(update);update.onclick=()=>{if(mode==='menu')window.SteelFrontAndroid.checkForUpdates();};}
 inspect.onclick=()=>{menu.show(false);back.hidden=false;};
 back.onclick=()=>{back.hidden=true;menu.show(true);};
 }
async function openBalance() {
  if (mode !== 'menu') return;
  mode = 'balance';
  try { await import('./ui/balanceEditor.js'); }
  catch(e) { console.error(e); mode = 'menu'; alert('Unable to open balance editor. Please reload and retry.'); }
}
function start(opts, gesture = true) {
  syncGarageBalance();
  if (gesture) { audio.init(); audio.resume(); }
  menu.show(false); loading.style.display = 'flex'; mode = 'loading';
  setTimeout(async () => {
    try {
      const seed = Number(params.get('seed')) || ((Math.random() * 1e9) | 0) || 1;
      const match = Game.prepareMatch(opts.mapId, opts.tankId, seed);
      const { team0, team1 } = match.lineup;
      const lineup = new Set([...team0, ...team1]);
      // Only the physics engine blocks the battle. Detailed tank GLBs (maus-engineering.glb is 8.8 MB)
      // download in the background; tanks spawn with the detailed model when it is already ready,
      // otherwise the procedural fallback, then swap once the GLB is in, the tank is undamaged, and
      // no shell is in flight (armour raycasts the model meshes).
      THREE.Cache.enabled = true; // dedupe shared armour-expansion textures referenced by several GLBs
      const detailedModels = Promise.all(Array.from(lineup, id => loadDetailedTankModel(TANK_BY_ID[id])));
      const physicsEngine = await initPhysics();
      resizeRenderer(opts.quality);
      game = new Game(renderer, ui, audio, { ...opts, graphics: mobile ? graphicsWorldOptions(mobileGraphics) : undefined, physicsEngine, fixedGunTest: params.get('fixedGunTest') === '1', seed, match, onExit: () => {
        game = null; window.__game = null; mode = 'menu';
        resizeRenderer('menu'); syncGarageBalance(); menu.show(true); garage.resize(innerWidth, innerHeight);
      } });
      window.__game = game;
      game.detailedModelsReady = detailedModels;
      game.upgradeDetailedTankModels(detailedModels);
      // THREE.Cache also keeps every downloaded GLB/HDRI ArrayBuffer alive; drop those once the detailed
      // models are in (the parsed templates own their geometry/textures). Shared images stay deduped while loading.
      detailedModels.then(() => setTimeout(() => THREE.Cache.clear(), 1000)).catch(() => {});
      if (game.world.exposure) renderer.toneMappingExposure = game.world.exposure; else if (game.world.def.exposure) renderer.toneMappingExposure = game.world.def.exposure * 1.5;
      mode = 'game';
    } catch (e) { console.error(e); loading.innerHTML = '<div><h2>Failed to start</h2><pre>' + (e.stack || e) + '</pre></div>'; return; }
    loading.style.display = 'none';
  }, 50);
}
window.__start = start; window.__menu = menu;
addEventListener('resize', () => { resizeRenderer(game?.quality ?? 'menu'); garage.resize(innerWidth, innerHeight); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && game) game.frameRequested = true;
});
let last = performance.now(), lastDraw=last, nextDraw=0; let fpsAcc = 0, fpsN = 0; window.__fps = 0;
function loop() {
  requestAnimationFrame(loop); const now = performance.now(); const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const limit=mobile?mobileGraphics.fps:0, interval=limit?1000/limit:0;
  const draw=!interval||now+0.5>=nextDraw;
  if(draw){nextDraw=interval?Math.max(nextDraw+interval,now-interval*.5+interval):now; }
  let rendered=false;
  if (mode === 'menu' && draw) { renderer.toneMappingExposure = 0.9; garage.render(Math.min(.1,(now-lastDraw)/1000)); rendered=true; }
  else if (mode === 'game' && game) {
    if (game.debugPaused) game.updateCamera(1 / 60);
    else game.update(dt);
    if (game.frameRequested||(draw&&(!game.paused||game.debugPaused))) { game.render(); rendered=true; }
  }
  if(rendered){lastDraw=now;fpsN++;}
  fpsAcc += dt; if(fpsAcc>1){window.__fps=fpsN/fpsAcc;fpsAcc=0;fpsN=0;}
}
loop();
window.__ready = true;
// Signal only after the garage has rendered; the native intro does not guess progress.
if (window.SteelFrontAndroid) {
  requestAnimationFrame(() => requestAnimationFrame(() => window.SteelFrontAndroid?.garageReady()));
}
if (params.get('autostart')) start({ tankId: tankId || 'sherman', mapId: params.get('map') || 'village', quality: params.get('q') || (localStorage.getItem('tw_q') || (mobile?'medium':gpuTier.tier)), loadout: params.get('loadout') ? params.get('loadout').split(',').map(Number) : undefined, items: params.get('items') ? params.get('items').split(',') : undefined, aimAssist: params.get('aa') !== '0' && localStorage.getItem('tw_aa') !== '0' }, false);
