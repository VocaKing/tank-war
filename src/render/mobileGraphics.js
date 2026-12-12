// Explicit mobile graphics settings. No automatic quality reduction after a user's choice.
export const GRAPHICS_KEY='tw_mobile_graphics_v1';
export const DEFAULT_GRAPHICS=Object.freeze({resolution:65,textures:'auto',shadows:'auto',post:'auto',fps:60});
const allowed=(v,list,otherwise)=>list.includes(v)?v:otherwise;
export function sanitizeGraphics(v={}){
 if(!v||typeof v!=='object')v={};
 return {
  resolution:allowed(v.resolution,[40,50,65,75,85,100],65),
  textures:allowed(v.textures,['auto','1k','2k'],'auto'),
  shadows:allowed(v.shadows,['auto',1024,1536,2048,3072],'auto'),
  post:allowed(v.post,['auto','off','on'],'auto'),
  fps:allowed(v.fps,[30,45,60,90,0],60)
 };
}
export function readGraphics(storage){
 try{return sanitizeGraphics(JSON.parse((storage??globalThis.localStorage).getItem(GRAPHICS_KEY)||'{}'));}catch{return {...DEFAULT_GRAPHICS};}
}
export function saveGraphics(settings,storage){(storage??globalThis.localStorage).setItem(GRAPHICS_KEY,JSON.stringify(sanitizeGraphics(settings)));}
export const PRESETS=Object.freeze({
 performance:{quality:'low',resolution:50,textures:'1k',shadows:1024,post:'off',fps:60},
 balanced:{quality:'medium',resolution:65,textures:'auto',shadows:1536,post:'off',fps:60},
 high:{quality:'high',resolution:85,textures:'2k',shadows:2048,post:'off',fps:60},
 ultra:{quality:'high',resolution:100,textures:'2k',shadows:3072,post:'on',fps:60}
});
// Protect mobile GPU allocations even at native scale. Explicit actual dimensions are shown in UI.
export function mobilePixelRatio(width,height,dpr,settings,maxDimension=8192){
 const w=Math.max(1,width),h=Math.max(1,height);
 const ratio=Math.max(.1,dpr||1);
 return Math.min(ratio*sanitizeGraphics(settings).resolution/100,Math.sqrt(4_000_000/(w*h)),Math.max(1,maxDimension)/Math.max(w,h));
}
export function graphicsWorldOptions(settings){
 const v=sanitizeGraphics(settings);
 return {textureQuality:v.textures==='auto'?undefined:v.textures==='2k'?'high':'low',shadowSize:v.shadows==='auto'?undefined:v.shadows,post:v.post};
}
export function shouldUsePost(quality,settings){return settings?.post==='on'||(settings?.post!=='off'&&quality==='high');}
