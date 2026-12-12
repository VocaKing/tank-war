import {PRESETS,DEFAULT_GRAPHICS,sanitizeGraphics,mobilePixelRatio} from '../render/mobileGraphics.js';
export function openGraphicsPanel(host,options){
 if(document.querySelector('.graphics-settings'))return;
 let draft={...sanitizeGraphics(options.settings)},quality=['low','medium','high'].includes(options.quality)?options.quality:'medium';
 const root=document.createElement('section');root.className='graphics-settings';root.setAttribute('role','dialog');root.setAttribute('aria-label','Graphics settings');
 root.innerHTML='<div class="graphics-sheet"><header><div><small>STEEL FRONT / DISPLAY</small><h2>Graphics settings · 画质设置</h2></div><button data-cmd="cancel">Back</button></header>'+
 '<div class="graphics-presets"><button data-preset="performance">Performance</button><button data-preset="balanced">Balanced</button><button data-preset="high">High</button><button data-preset="ultra">Ultra</button></div>'+
 '<div class="graphics-fields">'+
 '<label><span>Scene detail / 场景精度<small>Terrain, vegetation, geometry and effects</small></span><select data-key="quality"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>'+
 '<label><span>Render resolution / 渲染分辨率<small data-resolution></small></span><select data-key="resolution"><option value="40">40%</option><option value="50">50%</option><option value="65">65%</option><option value="75">75%</option><option value="85">85%</option><option value="100">100% Native</option></select></label>'+
 '<label><span>Terrain textures / 地表贴图<small>Available 2K texture sets; vehicle assets unchanged</small></span><select data-key="textures"><option value="auto">Scene default</option><option value="1k">1K</option><option value="2k">2K</option></select></label>'+
 '<label><span>Shadow resolution / 阴影精度<small>Near shadow map</small></span><select data-key="shadows"><option value="auto">Scene default</option><option value="1024">1024²</option><option value="1536">1536²</option><option value="2048">2048²</option><option value="3072">3072²</option></select></label>'+
 '<label><span>Post-processing / 后处理<small>Ambient occlusion, bloom, SMAA</small></span><select data-key="post"><option value="auto">Scene default</option><option value="off">Off</option><option value="on">On (supported GPU)</option></select></label>'+
 '<label><span>Render FPS limit / 帧率上限<small>Rendering only; physics unchanged</small></span><select data-key="fps"><option value="30">30</option><option value="45">45</option><option value="60">60</option><option value="90">90</option><option value="0">Unlimited</option></select></label></div>'+
 '<p class="graphics-note">Scene settings apply to your next battle. Resolution applies to the garage too. Ultra may heat the device or reduce FPS. No automatic downgrade. Maximum 4 million render pixels; actual size depends on the GPU.</p>'+
 '<footer><button data-cmd="reset">Balanced defaults</button><button data-cmd="save">Apply &amp; save / 保存</button></footer><div class="graphics-error" role="status"></div></div>';
 host.append(root);
 const fields=[...root.querySelectorAll('[data-key]')],resolution=root.querySelector('[data-resolution]');
 function sync(){
  for(const e of fields)e.value=String(e.dataset.key==='quality'?quality:draft[e.dataset.key]);
  const ratio=mobilePixelRatio(innerWidth,innerHeight,devicePixelRatio,draft,options.maxDimension);
  resolution.textContent=Math.round(innerWidth*ratio)+' × '+Math.round(innerHeight*ratio)+' estimated 3D pixels';
  for(const b of root.querySelectorAll('[data-preset]')){
   const p=PRESETS[b.dataset.preset];b.classList.toggle('selected',p.quality===quality&&Object.keys(draft).every(k=>draft[k]===p[k]));
  }
 }
 function choosePreset(name){const {quality:q,...v}=PRESETS[name];quality=q;draft=sanitizeGraphics(v);sync();}
 for(const b of root.querySelectorAll('[data-preset]'))b.onclick=()=>choosePreset(b.dataset.preset);
 for(const e of fields)e.onchange=()=>{
  const k=e.dataset.key;
  if(k==='quality')quality=e.value;
  else draft=sanitizeGraphics({...draft,[k]:['resolution','fps'].includes(k)||(k==='shadows'&&e.value!=='auto')?Number(e.value):e.value});
  sync();
 };
 function close(){removeEventListener('resize',sync);root.remove();window.__closeGraphicsSettings=null;options.onClose();}
 window.__closeGraphicsSettings=close;
 root.querySelector('[data-cmd=cancel]').onclick=close;
 root.querySelector('[data-cmd=reset]').onclick=()=>choosePreset('balanced');
 root.querySelector('[data-cmd=save]').onclick=()=>{try{options.onSave(quality,draft);close();}catch(e){root.querySelector('.graphics-error').textContent='Unable to save settings: '+e.message;}};
 addEventListener('resize',sync);sync();
}
