import assert from 'node:assert/strict';
import {IDS,RING,SECONDARY,defaultGeometry,resolvedGeometry,sanitizeLayout,readLayout,writeLayout} from './src/ui/touchLayout.js';
for(const [w,h] of [[923,411],[800,360],[640,320],[1280,720],[360,800]]){
 const d=defaultGeometry(w,h);
 assert.equal(Object.keys(d).length,IDS.length);
 for(const id of IDS){
  const a=resolvedGeometry(id,w,h,{},d);
  assert.ok(a.x-a.w/2>=1.99 && a.x+a.w/2<=w-1.99,id+' horizontal');
  assert.ok(a.y-a.h/2>=1.99 && a.y+a.h/2<=h-1.99,id+' vertical');
  const b=resolvedGeometry(id,w,h,{[id]:{x:0,y:1,s:1.65}},d);
  assert.ok(b.x-b.w/2>=1.99&&b.y+b.h/2<=h-1.99,id+' custom bounds');
 }
 for(const id of RING)assert.match(d[id].clip,/^polygon\(/);
 assert.equal(d.fire.w,d.fire.h);
 assert.equal(d.drive.w,d.drive.h);
 if(w>h){
  assert.ok(d.scope.x<d.fire.x&&d.scope.y<d.fire.y);
  assert.ok(d.ability.x<d.fire.x&&d.ability.y<d.fire.y);
  for(const id of ['item0','item1','item2'])assert.ok(d[id].y>d.fire.y);
  assert.ok(d.status.y>h*.7);
 }
}
assert.deepEqual(sanitizeLayout({fire:{x:-1,y:3,s:99},junk:{x:1},drive:{s:NaN}}),{fire:{x:0,y:1,s:1.65}});
const memory=new Map(), storage={setItem:(k,v)=>memory.set(k,v),getItem:k=>memory.get(k)};
writeLayout({fire:{x:.6,y:.8,s:1.2}},storage);
assert.deepEqual(readLayout(storage),{fire:{x:.6,y:.8,s:1.2}});
assert.equal(SECONDARY.length,10);
console.log('radial layout geometry / persistence checks passed');
