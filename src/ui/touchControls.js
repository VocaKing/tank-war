import { skillKey } from '../game/vehicleSkills.js';
// Touch controls use the same vehicle inputs, aiming and firing logic as desktop.
import { equipmentIcon, equipmentStatus } from './equipment.js';
import { makeControlsMarkup, applyLayout, readLayout, SECONDARY } from './touchLayout.js';

function updateEquipmentButton(button, slot) {
 const { state, label, count } = equipmentStatus(slot);
 const key = `${slot?.id ?? ''}/${state}/${label}/${count}`;
 if (button.dataset.equipment === key) return;
 button.dataset.equipment = key;
 button.dataset.state = state;
 button.setAttribute('aria-label', slot ? `${slot.def.name} · ${label} ${count}`.trim() : 'Empty equipment slot');
 (button.querySelector('.radial-caption')||button).innerHTML = `${equipmentIcon(slot?.id)}<span>${state === 'ready' ? count : label}</span>`;
}
export const isMobile = () => {
 const forced=new URLSearchParams(location.search).get('mobile');
 if(forced==='0')return false;
 return forced==='1'||document.documentElement.classList.contains('mobile-device')|| /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)|| (navigator.maxTouchPoints>0&&Math.min(screen.width,screen.height,innerWidth,innerHeight)<=1024)||Math.min(innerWidth,innerHeight)<=600;
};
export class TouchControls {
 constructor(game){
  this.g=game;this.throttle=0;this.steer=0;this.driveHeld=false;this.firing=false;this.listeners=[];
  const root=document.createElement('div');root.className='touch-controls';this.root=root;
  root.classList.add('radial-layout');
  root.innerHTML=makeControlsMarkup();
  game.hud.root.append(root);game.hud.root.classList.add('touch-hud','radial-hud');
  const statusNode=game.hud.$('h-veh'),saved=readLayout();
  const relayout=()=>applyLayout(root,saved,statusNode);
  const observer=new ResizeObserver(relayout);observer.observe(root);this.listeners.push(()=>observer.disconnect());relayout();
  let expanded=false,collapseTimer=null;
  const setExpanded=value=>{
   expanded=value;root.classList.toggle('radial-expanded',value);
   game.hud.root.classList.toggle('radial-menu-open',value);
   const more=root.querySelector('[data-action=more]');more.setAttribute('aria-expanded',String(value));more.querySelector('.radial-caption').textContent=value?'收起':'更多';
   clearTimeout(collapseTimer);
   if(value)collapseTimer=setTimeout(()=>setExpanded(false),5000);
  };
  setExpanded(false);this.collapse=()=>setExpanded(false);
  this.listeners.push(()=>clearTimeout(collapseTimer));
  const canvas=game.renderer.domElement,drive=root.querySelector('.touch-drive'),knob=drive.querySelector('i');
  const on=(target,event,fn,opts)=>{target.addEventListener(event,fn,opts);this.listeners.push(()=>target.removeEventListener(event,fn,opts));};
  const ready=()=>!game.paused&&!game.ended&&game.player.alive;
  let driveId=null,aimId=null,fireId=null,ax=0,ay=0;
  const resetDrive=()=>{driveId=null;this.driveHeld=false;this.throttle=this.steer=0;knob.style.transform='translate(-50%,-50%)';};
  const moveDrive=e=>{const r=drive.getBoundingClientRect(),radius=r.width*.35;let x=(e.clientX-r.left-r.width/2)/radius,y=(e.clientY-r.top-r.height/2)/radius;const l=Math.hypot(x,y);if(l>1){x/=l;y/=l;}this.steer=Math.abs(x)<.08?0:-x;this.throttle=Math.abs(y)<.08?0:-y;knob.style.transform='translate(calc(-50% + '+x*radius+'px),calc(-50% + '+y*radius+'px))';};
  on(drive,'pointerdown',e=>{if(!ready()||driveId!==null)return;e.preventDefault();driveId=e.pointerId;this.driveHeld=true;drive.setPointerCapture(e.pointerId);moveDrive(e);});
  on(drive,'pointermove',e=>{if(e.pointerId===driveId)moveDrive(e);});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])on(drive,type,e=>{if(e.pointerId===driveId)resetDrive();});
  on(canvas,'pointerdown',e=>{if(e.pointerType==='mouse'||!ready()||aimId!==null)return;e.preventDefault();aimId=e.pointerId;ax=e.clientX;ay=e.clientY;canvas.setPointerCapture(e.pointerId);},{passive:false});
  on(canvas,'pointermove',e=>{if(e.pointerId!==aimId)return;if(ready())game.mouseLook((e.clientX-ax)*2.2,(e.clientY-ay)*2.2);ax=e.clientX;ay=e.clientY;});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])on(canvas,type,e=>{if(e.pointerId===aimId)aimId=null;});
  const fire=root.querySelector('[data-action=fire]');
  on(fire,'pointerdown',e=>{if(!ready()||fireId!==null)return;e.preventDefault();game.audio.init();game.audio.resume();fireId=e.pointerId;fire.setPointerCapture(e.pointerId);this.firing=true;game.player.tryFire(game.time);});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])on(fire,type,e=>{if(e.pointerId===fireId){fireId=null;this.firing=false;}});
  const runAction=b=>{
   const a=b.dataset.action,p=game.player;
   if(a==='more'){setExpanded(!expanded);return;}
   if(SECONDARY.includes(a))setExpanded(false);
   if(a==='pause'){game.setPaused(!game.paused);return;}
   if(a==='score'){this.clear();const board=game.hud.$('h-board');const open=board.style.display!=='flex';game.hud.scoreboard(open);if(open){const box=board.querySelector('.box');if(box){const close=document.createElement('button');close.textContent='关闭战况';close.type='button';close.onpointerdown=e=>{e.preventDefault();e.stopPropagation();game.hud.scoreboard(false);};close.onclick=()=>game.hud.scoreboard(false);box.append(close);}}return;}
   if(!ready())return;
   if(a==='scope')game.toggleSniper();
   if(a==='zoom'){if(!game.cam.sniper)game.toggleSniper();else game.stepScopeZoom(1,true);}
   if(a==='armor')game.armorView.toggle();
   if(a==='lock')game.toggleLock();
   if(a==='ability'){if(skillKey(p.spec)==='G')p.vehicleSkill.activate();else p.tryAbility();}
   if(a==='extraSkill'&&skillKey(p.spec)==='K')p.vehicleSkill.activate();
   if(a==='brace'){if(p.usesSpade?.())p.toggleSpade();else if(p.spec.artillery?.autoDeploy){if(p.autoArtilleryState==='stowed'&&Math.abs(p.speed)<.3){p.autoArtilleryState='deploying';p.autoArtilleryTimer=p.spec.artillery.deploySeconds||1;}else if(p.autoArtilleryState==='deployed'){p.autoArtilleryState='packing';p.autoArtilleryTimer=p.spec.artillery.packSeconds||1;p.pendingFire=false;}}}
   if(a==='mode')p.cycleWeaponMode?.();
   if(a==='kit')p.cycleArmorPackage?.();
   if(a==='suspension')p.toggleSuspension?.();
   if(a.startsWith('ammo'))p.selectShell(+a.slice(4));
   if(a.startsWith('item'))game.useItem(+a.slice(4));
  };
  // iOS WebViews can suppress synthetic clicks during multitouch or while HUD
  // labels are updated. Activate immediately on the same pointerdown as Fire.
  for(const b of root.querySelectorAll('button:not([data-action=fire])')){
   b.type='button';
   on(b,'pointerdown',e=>{if(e.button!==undefined&&e.button!==0)return;e.preventDefault();e.stopPropagation();runAction(b);},{passive:false});
   on(b,'click',e=>{e.stopPropagation();if(e.detail===0&&(!e.pointerType||e.pointerType===''))runAction(b);});
  }
  this.clear=()=>{resetDrive();aimId=fireId=null;this.firing=false;setExpanded(false);};
  on(window,'blur',this.clear);on(document,'visibilitychange',()=>{if(document.hidden)this.clear();});
 }
 update(){
  const g=this.g,p=g.player;
  const label=(b,v)=>{const cap=b.querySelector('.radial-caption')||b;if(cap.textContent!==v)cap.textContent=v;};
  this.root.classList.toggle('touch-paused',g.paused||g.ended||!p.alive);
  if(g.paused||g.ended||!p.alive)this.clear();
  for(const b of this.root.querySelectorAll('button')){const a=b.dataset.action;if(a==='scope'){label(b,g.cam.sniper?'退出':'瞄准');b.classList.toggle('active',g.cam.sniper);}if(a==='zoom')label(b,g.cam.sniper?'×'+g.cam.zoom:'倍率');if(a==='armor')b.classList.toggle('active',g.armorView.enabled);if(a==='lock')b.classList.toggle('active',!!g.lock);
   if(a.startsWith('ammo')){const i=+a.slice(4);label(b,(p.spec.shells[i]?.type||('弹'+(i+1)))+' '+(p.ammo[i]??0));b.classList.toggle('active',!p.abilities.usingSecondary&&p.shellIdx===i);}
   if(a.startsWith('item'))updateEquipmentButton(b,p.equip.slots[+a.slice(4)]);
   if(a==='extraSkill'){b.hidden=skillKey(p.spec)!=='K';if(!b.hidden)label(b,p.vehicleSkill.cfg.name);}
   if(a==='ability'&&skillKey(p.spec)==='G'){label(b,p.vehicleSkill.cfg.name);b.title=p.vehicleSkill.cfg.name;}
   if(a==='ability'&&p.spec.secondary){label(b,p.abilities.usingSecondary?'副炮 · '+p.secondaryRounds:'切副炮');b.classList.toggle('active',p.abilities.usingSecondary);}
   if(a==='ability'&&p.spec.dozer){label(b,p.abilities.dozerActive?'收起推土铲':'推土铲');b.classList.toggle('active',p.abilities.dozerActive);}
   if(a==='brace')label(b,p.usesSpade?.()?'驻锄 · '+p.spadeState:p.spec.artillery?.autoDeploy?'部署 · '+p.autoArtilleryState:'驻锄');
   if(a==='mode')label(b,p.spec.multiTube?.modes?.[p.weaponModeIndex]?.name||'武器模式');
   if(a==='kit')label(b,p.spec.armorPackages?.[p.armorPackageIndex]?.name||'装甲套件');
   if(a==='suspension')label(b,'悬挂 · '+(p.suspensionMode||'normal'));
   if(a==='fire')label(b,p.afloat?'浮航':p.fireReloadLeft>0?p.fireReloadLeft.toFixed(1)+'s':'开火');
  }
 }
 dispose(){this.clear();for(const off of this.listeners)off();this.root.remove();}
}
