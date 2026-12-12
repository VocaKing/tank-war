import {LABELS,IDS,RING,SECONDARY,readLayout,writeLayout,sanitizeLayout,defaultGeometry,resolvedGeometry,applyLayout,makeControlsMarkup} from './touchLayout.js';

export function openTouchLayoutEditor(host,onClose){
 if(document.querySelector('.touch-layout-editor'))return;
 const overlay=document.createElement('section');
 overlay.className='touch-layout-editor';
 overlay.setAttribute('role','dialog');overlay.setAttribute('aria-label','自定义战斗按键');
 overlay.innerHTML='<div class="layout-stage radial-layout layout-preview">'+
 '<div class="layout-sky"></div><div class="layout-preview-reticle">＋</div>'+
 '<div class="layout-preview-teams">● ● ● ● ● ● ●　 15:00　 ● ● ● ● ● ● ●</div>'+
 '<div class="layout-preview-map">MAP</div>'+makeControlsMarkup()+
 '<div class="radial-control layout-status-demo" data-layout="status"><b>STEEL FRONT · TANK</b><div class="demo-hp">1750 / 1750</div><span>32 km/h　 ENGINE　 TRACKS　 GUN</span><small>成员状态 · 车辆技能</small></div></div>'+
 '<div class="layout-toolbar"><button data-command="cancel">返回</button><strong>自定义按键</strong><select aria-label="选中按键"></select><label>大小 <input aria-label="按键大小" type="range" min="65" max="165" value="100"><output>100%</output></label><label class="layout-link"><input type="checkbox" checked>联动开火环</label><button data-command="reset">默认</button><button data-command="save" class="save-layout">保存</button></div>'+
 '<div class="layout-tip">拖动按键调整位置 · 选择按键后调整大小 · 更多功能键全部显示以便编辑</div>';
 host.appendChild(overlay);
 let draft=readLayout(),selected='fire',drag=null,closed=false;
 const stage=overlay.querySelector('.layout-stage'),select=overlay.querySelector('select'),range=overlay.querySelector('input[type=range]'),output=overlay.querySelector('output'),link=overlay.querySelector('.layout-link input');
 for(const id of IDS){const o=document.createElement('option');o.value=id;o.textContent=LABELS[id];select.append(o);}
 const nodes=[...stage.querySelectorAll('[data-layout]')];
 function refresh(){
  applyLayout(stage,draft);
  select.value=selected;range.value=Math.round((draft[selected]?.s??1)*100);output.textContent=range.value+'%';
  for(const el of nodes)el.classList.toggle('layout-selected',el.dataset.layout===selected);
 }
 function choose(id){selected=id;refresh();}
 function setPosition(id,x,y,s){
  const W=stage.clientWidth,H=stage.clientHeight;
  draft[id]={x:x/W,y:y/H,s};
 }
 function current(id){return resolvedGeometry(id,stage.clientWidth,stage.clientHeight,draft);}
 function group(){return selected==='fire'&&link.checked?['fire',...RING]:[selected];}
 for(const el of nodes){
  el.addEventListener('pointerdown',ev=>{
   if(drag||ev.button!==0)return;
   ev.preventDefault();ev.stopPropagation();choose(el.dataset.layout);
   const ids=group();drag={pointer:ev.pointerId,el,x:ev.clientX,y:ev.clientY,items:ids.map(id=>({id,...current(id)}))};
   el.setPointerCapture(ev.pointerId);
  });
  el.addEventListener('pointermove',ev=>{
   if(!drag||ev.pointerId!==drag.pointer)return;
   const W=stage.clientWidth,H=stage.clientHeight;
   let dx=ev.clientX-drag.x,dy=ev.clientY-drag.y;
   for(const a of drag.items){dx=Math.max(2+a.w/2-a.x,Math.min(W-2-a.w/2-a.x,dx));dy=Math.max(2+a.h/2-a.y,Math.min(H-2-a.h/2-a.y,dy));}
   for(const a of drag.items)setPosition(a.id,a.x+dx,a.y+dy,a.s);
   refresh();
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(event,ev=>{if(drag?.pointer===ev.pointerId)drag=null;});
 }
 select.onchange=()=>choose(select.value);
 range.oninput=()=>{
  const scale=Number(range.value)/100,old=current(selected),ratio=scale/old.s;
  for(const id of group()){
   const a=current(id);
   if(id===selected)setPosition(id,a.x,a.y,scale);
   else setPosition(id,old.x+(a.x-old.x)*ratio,old.y+(a.y-old.y)*ratio,Math.max(.65,Math.min(1.65,a.s*ratio)));
  }
  refresh();
 };
 function close(){if(closed)return;closed=true;observer.disconnect();overlay.remove();window.__closeTouchLayoutEditor=null;onClose?.();}
 const observer=new ResizeObserver(refresh);observer.observe(stage);
 overlay.querySelector('[data-command=cancel]').onclick=close;
 overlay.querySelector('[data-command=reset]').onclick=()=>{draft={};refresh();};
 overlay.querySelector('[data-command=save]').onclick=()=>{try{writeLayout(sanitizeLayout(draft));close();}catch{overlay.querySelector('.layout-tip').textContent='保存失败，请检查本地存储权限。';}};
 window.__closeTouchLayoutEditor=close;
 refresh();
}
