// Shared battle/editor geometry. CSS clip-path defines the actual clickable ring sectors.
export const LAYOUT_KEY='tw_touch_layout_v2';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const LABELS={drive:'移动',fire:'开火',scope:'瞄准',ability:'主动技能',extraSkill:'专属技能',item0:'装备 1',item1:'装备 2',item2:'装备 3',ammo0:'弹 1',ammo1:'弹 2',ammo2:'弹 3',more:'更多',zoom:'倍率',armor:'装甲',lock:'锁定',brace:'驻锄',mode:'武器',kit:'套件',suspension:'悬挂',score:'战况',pause:'暂停',status:'车辆状态'};
export const SECONDARY=['zoom','armor','lock','extraSkill','brace','mode','kit','suspension','score','pause'];
export const RING=['scope','ability','item0','item1','item2'];
export const IDS=Object.keys(LABELS);
export function sanitizeLayout(input){
 const result={};
 if(!input||typeof input!=='object')return result;
 for(const id of IDS){
  const v=input[id];
  if(!v||typeof v!=='object')continue;
  const o={};
  if(Number.isFinite(v.x)&&Number.isFinite(v.y)){o.x=clamp(v.x,0,1);o.y=clamp(v.y,0,1);}
  if(Number.isFinite(v.s))o.s=clamp(v.s,.65,1.65);
  if(Object.keys(o).length)result[id]=o;
 }
 return result;
}
export function readLayout(storage=globalThis.localStorage){
 try{return sanitizeLayout(JSON.parse(storage.getItem(LAYOUT_KEY)||'{}'));}catch{return {};}
}
export function writeLayout(value,storage=globalThis.localStorage){
 storage.setItem(LAYOUT_KEY,JSON.stringify(sanitizeLayout(value)));
}
function sector(cx,cy,inner,outer,start,end){
 const p=[];
 const n=Math.max(8,Math.ceil((end-start)/3));
 const point=(r,a)=>[cx+r*Math.cos(a*Math.PI/180),cy+r*Math.sin(a*Math.PI/180)];
 for(let i=0;i<=n;i++)p.push(point(outer,start+(end-start)*i/n));
 for(let i=n;i>=0;i--)p.push(point(inner,start+(end-start)*i/n));
 const left=Math.min(...p.map(v=>v[0])),top=Math.min(...p.map(v=>v[1]));
 const width=Math.max(...p.map(v=>v[0]))-left,height=Math.max(...p.map(v=>v[1]))-top;
 const label=point((inner+outer)/2,(start+end)/2);
 const clip='polygon('+p.map(([x,y])=>((x-left)/width*100).toFixed(3)+'% '+((y-top)/height*100).toFixed(3)+'%').join(',')+')';
 return {x:left+width/2,y:top+height/2,w:width,h:height,clip,lx:(label[0]-left)/width,ly:(label[1]-top)/height,kind:'sector'};
}
export function defaultGeometry(width,height){
 const W=Math.max(1,width),H=Math.max(1,height),u=Math.min(W,H);
 const r=clamp(u*.102,30,54), inner=r*1.13,outer=r*2.07;
 const cx=W-r-18,cy=H-outer-8;
 const box=(x,y,w,h,kind='rect')=>({x,y,w,h,kind});
 const out={};
 const d=clamp(u*.30,84,150);out.drive=box(14+d/2,H-14-d/2,d,d,'circle');
 out.fire=box(cx,cy,2*r,2*r,'circle');
 out.scope=sector(cx,cy,inner,outer,183,224);
 out.ability=sector(cx,cy,inner,outer,228,270);
 // Three smaller ring sectors on the lower-left of the fire button.
 out.item0=sector(cx,cy,inner,outer*.94,146,180);
 out.item1=sector(cx,cy,inner,outer*.94,113,142);
 out.item2=sector(cx,cy,inner,outer*.94,80,109);
 const aw=clamp(u*.112,34,54),ah=clamp(u*.081,26,38);
 for(let i=0;i<3;i++)out['ammo'+i]=box(9+aw/2+i*(aw+3),9+ah/2,aw,ah);
 const sw=clamp(u*.125,40,60),sh=clamp(u*.09,29,42);
 out.more=box(W-8-sw/2,8+sh/2,sw,sh);
 SECONDARY.forEach((id,i)=>{out[id]=box(W-8-sw/2-(i%2)*(sw+4),8+sh+5+sh/2+Math.floor(i/2)*(sh+4),sw,sh);});
 const statusW=clamp(W*.31,170,340);
 out.status=box(W*.5,H-10-clamp(u*.235,79,115)/2,statusW,clamp(u*.235,79,115),'status');
 return out;
}
export function resolvedGeometry(id,W,H,layout={},defaults=defaultGeometry(W,H)){
 const b=defaults[id],v=layout[id]||{},s=clamp(v.s??1,.65,1.65);
 const w=Math.min(W-4,b.w*s),h=Math.min(H-4,b.h*s);
 const x=clamp(v.x===undefined?b.x:v.x*W,w/2+2,W-w/2-2);
 const y=clamp(v.y===undefined?b.y:v.y*H,h/2+2,H-h/2-2);
 return {...b,x,y,w,h,s};
}
export function makeControlsMarkup(){
 const b=(id,cls='')=>'<button type="button" data-action="'+id+'" data-layout="'+id+'" class="radial-control '+cls+'" aria-label="'+LABELS[id]+'"><span class="radial-caption">'+LABELS[id]+'</span></button>';
 return '<div class="touch-drive radial-control" data-layout="drive" aria-label="驾驶摇杆"><span>驾驶</span><i></i></div>'+
 b('fire','touch-fire')+RING.map(id=>b(id,'ring-sector'+(id.startsWith('item')?' ring-item':''))).join('')+
 ['ammo0','ammo1','ammo2'].map(id=>b(id,'compact-ammo')).join('')+
 b('more','radial-more')+SECONDARY.map(id=>b(id,'secondary-action')).join('');
}
export function applyLayout(root,layout={},statusNode=null){
 const W=root.clientWidth,H=root.clientHeight;
 if(W<20||H<20)return;
 const defaults=defaultGeometry(W,H);
 const all=[...root.querySelectorAll('[data-layout]')];if(statusNode)all.push(statusNode);
 for(const el of all){
  const id=el===statusNode?'status':el.dataset.layout;
  if(!defaults[id])continue;
  const g=resolvedGeometry(id,W,H,layout,defaults);
  el.style.setProperty('--control-x',(g.x-g.w/2)+'px');
  el.style.setProperty('--control-y',(g.y-g.h/2)+'px');
  el.style.setProperty('--control-w',g.w+'px');
  el.style.setProperty('--control-h',g.h+'px');
  el.style.setProperty('--control-scale',g.s);
  if(g.clip){
   el.style.clipPath=g.clip;
   el.style.setProperty('--caption-x',g.lx*100+'%');
   el.style.setProperty('--caption-y',g.ly*100+'%');
  }
 }
}
