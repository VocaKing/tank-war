import assert from 'node:assert/strict';
import {showroomFrustum} from './src/ui/showroomFrame.js';
for(const [w,h] of [[923,411],[800,360],[640,320],[1280,720]]){
 const stage={left:w*.22,right:w-18,top:48,bottom:h-65};
 const f=showroomFrustum(w,h,stage,6.8,3.8),scale=(f.right-f.left)/w;
 assert.ok(Math.abs(-f.left/scale-(stage.left+stage.right)/2)<1e-6);
 assert.ok(Math.abs(f.top/scale-(stage.top+stage.bottom)/2)<1e-6);
 assert.ok(13.6/scale<=stage.right-stage.left+1e-6);
 assert.ok(7.6/scale<=stage.bottom-stage.top+1e-6);
}
console.log('showroom framing checks passed');
