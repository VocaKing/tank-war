import assert from 'node:assert/strict';
import {sanitizeGraphics,readGraphics,saveGraphics,PRESETS,mobilePixelRatio,graphicsWorldOptions,shouldUsePost} from './src/render/mobileGraphics.js';
assert.equal(sanitizeGraphics(null).resolution,65);
assert.equal(sanitizeGraphics({resolution:999,shadows:-1,fps:123}).fps,60);
const data=new Map(),store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
saveGraphics(PRESETS.ultra,store);
assert.equal(readGraphics(store).resolution,100);
assert.equal(graphicsWorldOptions(PRESETS.ultra).shadowSize,3072);
assert.equal(graphicsWorldOptions(PRESETS.high).textureQuality,'high');
assert.equal(shouldUsePost('high',PRESETS.high),false);
assert.equal(shouldUsePost('medium',PRESETS.ultra),true);
for(const [w,h,d] of [[923,411,2.625],[800,360,3],[1440,900,2],[1280,720,4]]){
 const low=mobilePixelRatio(w,h,d,PRESETS.performance);
 const ultra=mobilePixelRatio(w,h,d,PRESETS.ultra);
 assert.ok(ultra>=low && ultra<=d);
 assert.ok(w*h*ultra*ultra<=4_000_001);
 assert.ok(mobilePixelRatio(w,h,d,PRESETS.ultra,1024)*Math.max(w,h)<=1024.0001);
}
console.log('mobile graphics settings, persistence, pixel budget and preset checks passed');
