import {TANKS,TANK_BY_ID} from '../game/tankData.js';
import {MAPS} from '../world/maps.js';
const icons={
 fleet:'<path d="M3 15h18v4H3zM5 15V9h10l3 6M9 9V5h5l2 4M15 7h7"/>',
 stats:'<path d="M4 19V9m6 10V5m6 14v-7m5 7H2"/>',
 load:'<path d="M4 7h16v13H4zM8 7V4h8v3M4 12h16m-10 0v3h4v-3"/>',
 armor:'<path d="M12 3l8 4v6c0 4-4 7-8 9-4-2-8-5-8-9V7zM12 7v11"/>',
 settings:'<path d="M4 7h16M4 12h16M4 17h16M8 4v6m8-1v6m-6-1v6"/>',
 eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
 back:'<path d="M14 5l-7 7 7 7"/>', next:'<path d="M10 5l7 7-7 7"/>',
 close:'<path d="M5 5l14 14M19 5L5 19"/>'
};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+icons[k]+'</svg>';
export function mountMobileGarage(menu,garage,actions){
 const root=menu.root;root.classList.add('showroom-home');
 const get=id=>root.querySelector('#'+id);
 const list=root.querySelector('.tanklist'),stats=get('m-stats'),skills=get('m-mobile-skills');
 const bottom=root.querySelector('.bottom'),tools=root.querySelector('.menutools'),balance=get('m-balance'),brand=root.querySelector('.brand'),deploy=get('m-mobile-deploy');
 // Move original interactive nodes, do not clone or replace their handlers.
 const shell=document.createElement('div');shell.className='showroom-shell';
 shell.innerHTML='<header class="showroom-header"><div class="showroom-logo"><i></i><div><b>STEEL FRONT</b><small>ARMORED WARFARE</small></div></div><div class="showroom-head-center"><span>车库 / GARAGE</span></div><button data-open="settings" class="showroom-settings">'+icon('settings')+'<span>设置</span></button></header>'+
 '<div class="showroom-stage" aria-label="3D tank preview"></div>'+
 '<div class="showroom-ident"><div class="showroom-class"></div><h2></h2><div class="showroom-meta"></div><div class="showroom-specs"></div></div>'+
 '<div class="showroom-orbit"><button data-step="-1" aria-label="上一辆">'+icon('back')+'</button><div><b>360°</b><small>拖动旋转 · DRAG TO ROTATE</small><span class="showroom-model-state" role="status"></span></div><button data-step="1" aria-label="下一辆">'+icon('next')+'</button></div>'+
 '<button class="showroom-inspect" data-open="inspect" aria-label="全屏查看">'+icon('eye')+'</button>'+
 '<footer class="showroom-dock"><div class="showroom-nav"><button data-open="fleet">'+icon('fleet')+'<span>载具</span></button><button data-open="stats">'+icon('stats')+'<span>性能</span></button><button data-open="load">'+icon('load')+'<span>弹药装备</span></button><button data-open="armor">'+icon('armor')+'<span>装甲</span></button></div><div class="showroom-deploy"><span class="showroom-map"></span></div></footer>'+
 '<div class="showroom-scrim" hidden></div><aside class="showroom-drawer" hidden aria-label="车库面板"><header><div><small>STEEL FRONT / GARAGE</small><h3></h3></div><button data-close aria-label="关闭">'+icon('close')+'</button></header><div class="showroom-drawer-body"></div></aside>'+
 '<button class="showroom-inspect-back" hidden>返回车库 / GARAGE</button>';
 root.append(shell);
 // Retain legacy elements inside a hidden vault until their owning drawer opens.
 const vault=document.createElement('div');vault.className='showroom-vault';vault.hidden=true;root.append(vault);
 for(const n of [brand,list,stats,skills,bottom,tools,balance])if(n)vault.append(n);
 shell.querySelector('.showroom-deploy').append(deploy);deploy.textContent='出战 / BATTLE';
 const stage=shell.querySelector('.showroom-stage'),drawer=shell.querySelector('.showroom-drawer'),body=drawer.querySelector('.showroom-drawer-body'),scrim=shell.querySelector('.showroom-scrim');
 const sections={};
 for(const key of ['fleet','stats','settings']){
  const p=document.createElement('section');p.className='showroom-panel showroom-panel-'+key;p.hidden=true;body.append(p);sections[key]=p;
 }
 // Search and tier filter retain original selection handlers and all tank entries.
 const filter=document.createElement('div');filter.className='showroom-filter';filter.innerHTML='<input type="search" placeholder="搜索载具 / Search" aria-label="搜索载具"><select aria-label="等级"><option value="">全部等级</option><option value="1">Tier I</option><option value="2">Tier II</option><option value="3">Tier III</option><option value="4">Tier IV</option></select>';
 sections.fleet.append(filter,list);const count=document.createElement('small');count.className='showroom-count';sections.fleet.append(count);
 function applyFilter(){
  const term=filter.querySelector('input').value.trim().toLowerCase(),tier=filter.querySelector('select').value;let n=0;
  for(const b of list.querySelectorAll('.tcard')){
   const t=TANK_BY_ID[b.dataset.id],visible=(!tier||String(t.tier)===tier)&&(!term||[t.name,t.short,t.nation,t.cls,t.id].join(' ').toLowerCase().includes(term));
   b.hidden=!visible;if(visible)n++;
  }
  for(const e of list.querySelectorAll('.tier')){
   let next=e.nextElementSibling,visible=false;while(next&&!next.classList.contains('tier')){if(!next.hidden)visible=true;next=next.nextElementSibling;}e.hidden=!visible;
  }
  count.textContent=n+' / '+TANKS.length+' 辆载具';
 }
 filter.querySelector('input').oninput=applyFilter;filter.querySelector('select').onchange=applyFilter;applyFilter();
 sections.stats.append(stats,skills);
 const settings=sections.settings;
 const settingsGroup=document.createElement('div');settingsGroup.className='showroom-setting-list';
 const settingButton=(title,description,fn)=>{const b=document.createElement('button');b.type='button';b.innerHTML='<span><b>'+title+'</b><small>'+description+'</small></span>'+icon('next');b.onclick=fn;settingsGroup.append(b);return b;};
 settingButton('画质设置 / Graphics','分辨率 · 贴图 · 阴影 · 帧率',()=>{close();actions.graphics();});
 settingButton('自定义战斗按键 / Controls','移动、缩放并保存战斗 HUD',()=>{close();actions.controls();});
 if(actions.update)settingButton('检查更新 / Updates','下载可用的签名版本',()=>{close();actions.update();});
 settingButton('载具比较 / Compare','完整车辆数据对比',()=>{close();menu.showTable(true);});
 settingButton('平衡编辑器 / Balance','自定义车辆及武器数据',()=>{close();menu.onBalance();});
 settings.append(settingsGroup);
 // Keep original quality and aim-assist settings wired up and accessible.
 const aa=get('m-aa').closest('label');settings.append(aa);
 let opened=null,inspecting=false;
 function close(){
  if(!opened)return false;
  opened=null;drawer.hidden=true;scrim.hidden=true;
  for(const p of Object.values(sections))p.hidden=true;
  root.classList.remove('showroom-drawer-open');return true;
 }
 function open(key){
  if(key==='load'){close();menu.showLoadout(true);return;}
  if(key==='armor'){close();menu.toggleArmor();return;}
  if(key==='inspect'){close();inspecting=true;root.classList.add('showroom-inspecting');shell.querySelector('.showroom-inspect-back').hidden=false;garage.setShowroomStage(null,true);garage.resize(innerWidth,innerHeight);return;}
  if(opened===key){close();return;}
  opened=key;drawer.hidden=false;scrim.hidden=false;
  drawer.querySelector('h3').textContent={fleet:'载具库 / VEHICLES',stats:'车辆性能 / DETAILS',settings:'设置 / SETTINGS'}[key];
  for(const [k,p] of Object.entries(sections))p.hidden=k!==key;
  root.classList.add('showroom-drawer-open');body.scrollTop=0;
  if(key==='fleet')list.querySelector('.tcard.sel:not([hidden])')?.scrollIntoView({block:'nearest'});
 }
 shell.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>open(b.dataset.open));
 shell.querySelector('[data-close]').onclick=close;scrim.onclick=close;
 function endInspect(){
  if(!inspecting)return false;inspecting=false;root.classList.remove('showroom-inspecting');shell.querySelector('.showroom-inspect-back').hidden=true;garage.setShowroomStage(stage);garage.resize(innerWidth,innerHeight);return true;
 }
 shell.querySelector('.showroom-inspect-back').onclick=endInspect;
 function sync(){
  const t=TANK_BY_ID[menu.tank];if(!t)return;
  shell.querySelector('.showroom-class').textContent='TIER '+['I','II','III','IV'][t.tier-1]+'  /  '+t.cls;
  shell.querySelector('.showroom-ident h2').textContent=t.short;
  shell.querySelector('.showroom-meta').textContent=t.nation+' · '+t.year;
  const spec=shell.querySelector('.showroom-specs');spec.replaceChildren();
  for(const [label,value] of [['HP',t.hp],['KM/H',t.maxSpeed],['PEN / MM',t.shells[0].pen]]){
   const cell=document.createElement('div'),v=document.createElement('b'),l=document.createElement('small');v.textContent=value;l.textContent=label;cell.append(v,l);spec.append(cell);
  }
  shell.querySelector('.showroom-map').textContent='7 VS 7  ·  '+(MAPS.find(m=>m.id===menu.map)?.name||'战斗');
  shell.querySelector('[data-open=armor]').classList.toggle('selected',!!menu.armorOn);
 }
 const previousSelect=menu.select.bind(menu);menu.select=id=>{previousSelect(id);sync();};
 const previousMap=menu.selectMap.bind(menu);menu.selectMap=id=>{previousMap(id);sync();};
 const previousArmor=menu.refreshArmor.bind(menu);menu.refreshArmor=()=>{previousArmor();sync();};
 for(const b of list.querySelectorAll('.tcard'))b.addEventListener('click',close);
 for(const b of shell.querySelectorAll('[data-step]'))b.onclick=()=>{const i=TANKS.findIndex(t=>t.id===menu.tank);menu.select(TANKS[(i+Number(b.dataset.step)+TANKS.length)%TANKS.length].id);};
 const state=shell.querySelector('.showroom-model-state');
 garage.onPreviewState=(status)=>{state.textContent=status==='loading'?'加载精细模型… / LOADING':status==='fallback'?'预览模型 / PREVIEW':'';};
 garage.onPreviewState(garage.current?'ready':'loading');
 garage.setShowroomStage(stage);
 const resize=new ResizeObserver(()=>{if(!inspecting&&root.style.display!=='none')garage.resize(innerWidth,innerHeight);});resize.observe(stage);
 window.__closeMobileGaragePanel=()=>{
  if(close()||endInspect())return true;
  for(const [id,fn] of [['m-maps',()=>menu.showMapSelect(false)],['m-lo',()=>menu.showLoadout(false)],['m-tbl',()=>menu.showTable(false)]]){
   if(get(id).style.display==='flex'){fn();return true;}
  }
  if(menu.armorOn){menu.toggleArmor();return true;}
  return false;
 };
 sync();return {close,sync};
}
