import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { VESPER, VESPER_STUDY as d, VESPER_SCALE, VESPER_TURRET_DROP, VESPER_PEDESTAL, VESPER_HULL,
  VESPER_HULL_RINGS, VESPER_FENDER, VESPER_SHOULDER, VESPER_REAR_VENTS, VESPER_TURRET, VESPER_TURRET_RINGS,
  VESPER_CRADLE, vesperBarrelStation, vesperSectionRows, vesperTrackLoop } from './src/models/vesperDesign.js';
import { mirrored, ring } from './tools_rear_turrets.mjs';

const file = new URL('./public/models/fleet/vesper48-three-views.svg',import.meta.url);
const scale = 75;
const end = d.hullLength / 2, gunY = d.hullRoof + d.gunY - VESPER_TURRET_DROP, gunZ = d.turretZ + d.gunZ;
const muzzle = gunZ + vesperBarrelStation(d.barrelLength);
const views = {
  front: { center: [219, 435], axes: [[0, 1], [1, -1]], depth: 2 },
  right: { center: [909, 435], axes: [[2, -1], [1, -1]], depth: 0 },
  top: { center: [909, 705], axes: [[2, -1], [0, 1]], depth: 1 },
};
const turret = ([x,y,z]) => [x, y+d.hullRoof, z+d.turretZ];
const shell = ([x,y,z]) => turret([x, y-VESPER_TURRET_DROP, z]);
const gun = ([x,y,z]) => [x, y+gunY, z+gunZ];
const marks = {
  nose: [0, .781, end], tail: [0, .781, -end], pivot: [0, d.hullRoof, d.turretZ],
  muzzle: [0, gunY, muzzle], shellTop: shell([0,d.turretRoof-d.hullRoof,-.60-d.turretZ]),
  podTail: shell([0,2.168-d.hullRoof,-2]),
  cradleTip: gun([.438, -.071, VESPER_CRADLE[0][0]]),
  shoulderPeak: [1.10, VESPER_SHOULDER[2][4], VESPER_SHOULDER[2][0]],
  searchlight: shell([d.primaryOptic[0], d.opticsRoof-d.hullRoof, d.primaryOptic[2]]),
  ...Object.fromEntries(d.lightsX.map((x,i) => ['lamp'+i, [x, d.lightsY, d.lightsZ]])),
};

// Points read from Encho Enchev's MLT4s.jpg (1600 × 901). Register to the study,
// then display the source and the revised game model at the same chassis length.
const portfolio = 'https://deadvertex1.blogspot.com/2017/06/light-tank-concept.html';
const imageScale = d.hullLength / (1584 - 416);
const fromSide = ([u,v]) => [0, (766-v)*imageScale, (1000-u)*imageScale];
const sourceDatums = [
  ['Muzzle', [23, 369], marks.muzzle, -VESPER_TURRET_DROP, vesperBarrelStation(d.barrelLength)-d.barrelLength],
  ['Turret pivot', [875, 497], marks.pivot],
  ['Shell roof', [1113, 293], marks.shellTop, -VESPER_TURRET_DROP],
  ['Pod tail', [1249, 356], marks.podTail, -VESPER_TURRET_DROP],
  ['Paired cradle tip', [414, 385], marks.cradleTip, -VESPER_TURRET_DROP],
  ['Raised deck shoulder', [1071, 435], marks.shoulderPeak, -.153],
  ['Main searchlight top', [922, 206], marks.searchlight, -VESPER_TURRET_DROP],
];
const sideTraces = [
  [[23,362],[30,353],[89,353],[92,360],[218,360],[225,351],[309,351],[319,355],[414,355]],
  [[414,355],[672,356],[758,339],[817,315],[875,277],[899,276]],
  [[414,385],[420,410],[607,412],[677,409],[768,409],[817,427]],
  [[975,292],[1235,292],[1247,304],[1249,373],[1234,393],[941,393]],
  [[822,427],[812,457],[800,480],[818,491],[948,494],[945,430]],
  [[416,636],[443,581],[527,561],[667,541],[758,537],[935,561],[1020,562],[1365,554]],
  [[946,499],[1002,453],[1071,435],[1169,436],[1181,446],[1202,491]],
  [[665,689],[709,731],[1217,730],[1263,683]],
  [[438,660],[451,700],[486,728],[550,752],[620,768]],
];
const wheelPixels = [1286, 1149, 1015, 884, 753, 623];
const surfaces = [];
function face(p,c) { surfaces.push({p,c}); }
function sides(rows,color,cap=true) {
  if (cap) {
    face(rows[0],color);
    face(rows.at(-1),color);
  }
  for (let i=1;i<rows.length;i++) for (let j=0;j<rows[i].length;j++) {
    const k=(j+1)%rows[i].length;
    face([rows[i-1][j], rows[i-1][k], rows[i][k], rows[i][j]],color);
  }
}
function box([x,y,z],[w,h,l],c) {
  const quad=y=>[[x-w/2,y,z-l/2],[x+w/2,y,z-l/2],[x+w/2,y,z+l/2],[x-w/2,y,z+l/2]];
  sides([quad(y-h/2),quad(y+h/2)],c);
}
function disc(center,radius,depth,axis,color) {
  const row=sign=>Array.from({length:24},(_,i)=>{
    const p=[...center], angle=i*Math.PI/12;
    p[axis]+=sign*depth/2;
    p[(axis+1)%3]+=Math.cos(angle)*radius;
    p[(axis+2)%3]+=Math.sin(angle)*radius;
    return p;
  });
  sides([row(-1),row(1)],color);
}

sides(VESPER_HULL_RINGS.map(r=>ring(mirrored(VESPER_HULL),...r)),'#455663');
sides(VESPER_TURRET_RINGS.map(r=>ring(mirrored(VESPER_TURRET),...r).map(shell)),'#516571');
for (const [material,y,radius,depth] of VESPER_PEDESTAL) {
  disc(turret([0,y,0]),radius,depth,1,material==='steel'?'#72818a':'#495a63');
}
disc(turret([0,.05,0]),.654,.10,1,'#495a63');
for (const s of [-1,1]) {
  const loop=(radius,width)=>vesperTrackLoop(80,radius).map(([y,z])=>[s*d.trackX+width,y,z]);
  sides([loop(d.trackRadius,-d.trackWidth/2),loop(d.trackRadius,d.trackWidth/2)],'#303942',false);
  for (const w of [-d.trackWidth/2,d.trackWidth/2]) sides([loop(d.trackRadius-.07,w),loop(d.trackRadius,w)],'#303942',false);
  for (const z of [d.trackRear,...d.roadWheels,d.trackFront]) {
    const y=z===d.trackRear?d.rearIdlerY:z===d.trackFront?d.frontIdlerY:.397;
    disc([s*(d.trackX+.217),y,z],.348,.054,0,'#647381');
    disc([s*(d.trackX+.251),y,z],.130,.035,0,'#83919a');
  }
  sides(vesperSectionRows(VESPER_FENDER,s),'#5b6d7a');
  sides(vesperSectionRows(VESPER_SHOULDER,s),'#526570');
  sides(vesperSectionRows(VESPER_CRADLE,s).map(row=>row.map(gun)),'#596c76');
  const panels=[[2.58,1.59,1.067],[1.56,.55,1.114],[.52,-.72,1.107],[-.75,-1.88,1.092],[-1.91,-2.54,1.034]];
  for (const [front,back,top] of panels) {
    face([[s*1.587,top,front-.08],[s*1.587,top,back+.08],[s*1.587,top-.08,back],
      [s*1.587,.763,back+.11],[s*1.587,.763,front-.14],[s*1.587,top-.13,front]],'#697985');
  }
  for (const y of [.198,.376]) box([s*1.53,y,.20],[.036,.034,2.64],'#778994');
  for (const z of [.30,.48,.66]) disc([s*1.599,.977,z],.052,.042,0,'#466772');
  disc([s*1.113,1.411,.388],.105,.114,2,'#c26358');
  box([s*.79,1.22,-2.918],[.48,.094,.048],'#bb514d');
  box([s*.935,1.161,-1.88],[.48,.125,.57],'#566773');
  face([[s*.60,.769,-1.88],[s*.60,.823,-1.80],[s*.60,.824,-1.23],[s*.60,.766,-1.30]].map(shell),'#293840');
  box([s*.47,gunY-.015,end+.013],[.113,.12,.025],'#ba5749');
}
for (const [x,z,w,l,y,n] of VESPER_REAR_VENTS) {
  box([x,y,z],[w,.051,l],'#303b45');
  for (let i=0;i<n;i++)box([x,y+.028,z+l*((i+.5)/n-.5)],[w*.84,.012,.017],'#61717b');
}
for (const x of d.lightsX) disc([x,d.lightsY,d.lightsZ],.083,.17,2,'#eee0bb');
for (let i=-5;i<=5;i++) {
  const x=.134*i;
  face([[x-.026,.778,3.101],[x+.026,.778,3.101],[x+.026,1.126,2.666],[x-.026,1.126,2.666]],'#70818a');
}
box([0,1.396,2.251],[.37,.367,.32],'#4b5c67');
box(d.sensor,[.19,.181,.026],'#c25f50');
disc(shell(d.primaryOptic),.222,.33,2,'#63737d');
disc(shell([d.primaryOptic[0],d.primaryOptic[1],d.primaryOptic[2]+.169]),.159,.012,2,'#eee0bb');
disc(shell(d.secondaryOptic),.125,.25,2,'#83939e');
disc(shell([d.secondaryOptic[0],d.secondaryOptic[1],d.secondaryOptic[2]+.129]),.087,.013,2,'#e0dfcf');
disc(shell([-.375,.855,.726]),.062,.67,2,'#52606b');
for (const [a,b,r] of [[.26,1.22,.171],[1.22,2.89,.120],[2.89,3.34,.147],[3.34,4.15,.105],[4.15,d.barrelLength,.121]]) {
  const start=vesperBarrelStation(a),stop=vesperBarrelStation(b);
  disc(gun([0,0,(start+stop)/2]),r,stop-start,2,'#566b76');
}
disc([0,gunY,muzzle+.001],.062,.002,2,'#253540');

const fmt=x=>+x.toFixed(4);
const project=(p,{center,axes})=>axes.map(([axis,sign],i)=>fmt(center[i]+p[axis]*VESPER_SCALE[axis]*sign*scale));
const texts=(x,y,text,style='')=>`<text x="${x}" y="${y}" class="${style}">${text}</text>`;
function paint(view) {
  const z=f=>f.p.reduce((a,p)=>a+p[view.depth],0)/f.p.length;
  return [...surfaces].sort((a,b)=>z(a)-z(b)).map(({p,c})=>{
    const points=p.map(v=>project(v,view));
    const area=points.reduce((a,[x,y],i)=>{const [nx,ny]=points[(i+1)%points.length];return a+x*ny-nx*y;},0);
    return Math.abs(area)>.075?`<polygon points="${points.map(v=>v.join(',')).join(' ')}" fill="${c}"/>`:'';
  }).join('');
}
const vertical=(x,y1,y2)=>`<path class="guide" d="M${x} ${y1}V${y2}"/>`;
const measure=(x1,x2,y,label)=>`<path class="dim" d="M${x1} ${y}H${x2}" marker-start="url(#arr)" marker-end="url(#arr)"/>${texts((x1+x2)/2,y-7,label,'measure')}`;
const side = p=>project(p,views.right);
const nose=side(marks.nose)[0],tail=side(marks.tail)[0],tip=side(marks.muzzle)[0];
const reference=sideTraces.map(points=>`<polyline points="${points.map(p=>side(fromSide(p)).join(',')).join(' ')}"/>`).join('')+
  sourceDatums.map(([label,pixel])=>{
    const [x,y]=side(fromSide(pixel));
    return `<circle cx="${x}" cy="${y}" r="3.3"><title>${label} · source (${pixel.join(', ')})</title></circle>`;
  }).join('');
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1260" height="955" viewBox="0 0 1260 955">
<title>Vesper-48 · Reference-checked three views</title>
<defs><pattern id="grid" width="${scale/2}" height="${scale/2}" patternUnits="userSpaceOnUse"><path d="M${scale/2} 0H0V${scale/2}" fill="none" stroke="#dfe7ea"/></pattern><marker id="arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8L2 4Z" fill="#27606a"/></marker>
<style>text{font:16px system-ui,sans-serif;fill:#233842}.title{font-size:43px;font-weight:700}.sub{fill:#516c74}.label{font-size:18px;font-weight:700;letter-spacing:.06em}.note{font-size:14px;fill:#50656c}.measure{text-anchor:middle;fill:#235359;font-size:14px;font-weight:600;paint-order:stroke;stroke:#f6f9f9;stroke-width:4px}.guide{fill:none;stroke:#a4b9bc;stroke-dasharray:5 5}.dim{fill:none;stroke:#27606a;stroke-width:1.25}.model polygon{stroke:#354652;stroke-width:.52;stroke-linejoin:round}.reference{stroke:#f0a75c;stroke-width:1.7;fill:none}.reference polyline{stroke-dasharray:6 4}.reference circle{fill:#ffd095;stroke:#824421;stroke-width:.8}.refkey{stroke:#b86b28;stroke-width:2;stroke-dasharray:5 4}.credit{fill:#245a63;text-decoration:underline}</style></defs>
<path fill="#f6f9f9" d="M0 0H1260V955H0Z"/><path fill="#294a51" d="M0 0H1260V10H0Z"/>
${texts(62,72,VESPER.name,'title')}${texts(65,106,'Revised game proportions based on Light tank concept by Encho Enchev','sub')}
<path fill="url(#grid)" d="M64 134H1202V855H64Z"/>
${vertical(nose,168,855)}${vertical(tail,168,855)}${vertical(side(marks.pivot)[0],169,855)}${vertical(219,172,478)}
<path stroke="#9db0b7" d="M65 435H1201M423 705H1201"/>
${Object.entries(views).map(([name,v])=>`<g class="model" id="${name}">${paint(v)}</g>`).join('')}
<g class="reference">${reference}</g>
${texts(76,151,'FRONT','label')}${texts(447,151,'RIGHT SIDE','label')}${texts(447,540,'TOP','label')}
${texts(76,171,'Reconstructed from the oblique render','note')}${texts(447,558,'Plan checked against the elevated render','note')}
${measure(project([-d.hullWidth/2,0,0],views.front)[0],project([d.hullWidth/2,0,0],views.front)[0],476,`${VESPER.hullWidth.toFixed(2)} m`)}
${measure(nose,tail,476,`${VESPER.hullLength.toFixed(2)} m hull`)}${measure(tip,tail,509,`${VESPER.gunForwardLength.toFixed(2)} m overall`)}
<path class="refkey" d="M914 155h26"/>${texts(948,160,'Source at the same chassis length','note')}
<path class="dim" d="M447 885h${2*scale}m${-2*scale} -5v10m${scale} -10v10m${scale} -10v10"/>
${texts(444,911,'0')}${texts(443+scale,911,'1')}${texts(441+2*scale,911,'2 m')}
${texts(644,884,'The game model uses a shorter turret mount and a longer forward barrel.','note')}
<a href="${portfolio}">${texts(666,913,'Author’s alternate views','credit')}</a>
<a href="${VESPER.source}">${texts(865,913,'Original Behance project','credit')}</a>
<g display="none">${Object.entries(views).flatMap(([view,v])=>Object.entries(marks).map(([mark,p])=>{
  const [x,y]=project(p,v);
  return `<circle data-view="${view}" data-mark="${mark}" cx="${x}" cy="${y}" r="0"/>`;
})).join('')}</g></svg>\n`;

for (const [label,pixels,[,y,z],dy=0,dz=0] of sourceDatums) {
  const [,referenceY,referenceZ]=fromSide(pixels);
  assert.ok(Math.hypot(y-referenceY-dy,z-referenceZ-dz)<.075,`${label} differs from the intended source adjustment`);
}
d.roadWheels.forEach((z,i)=>assert.ok(Math.abs(z-fromSide([wheelPixels[i],766])[2])<.042));
assert.ok(Math.abs(d.frontIdlerY-fromSide([0,662])[1])<.04);
// MLT5s is pitched. Compare the projected left/right rail centres as a band
// relative to the hull's width, whose near edge is closer to the camera.
const [,inner,outer]=VESPER_CRADLE[0];
assert.ok((inner+outer)/d.hullWidth>.23 && (inner+outer)/d.hullWidth<.31,'Cradle plan spread');
assert.ok(Math.abs((end+muzzle)*VESPER_SCALE[2]-VESPER.gunForwardLength)<.001);

if (process.argv.includes('--write')) await writeFile(file,svg);
const checked=await readFile(file,'utf8');
assert.equal(checked,svg,'Published drawing does not match the vehicle design');
const axes = new Map();
const marksInSheet=[...checked.matchAll(/data-view="(\w+)" data-mark="(\w+)" cx="([^"]+)" cy="([^"]+)"/g)];
assert.equal(marksInSheet.length,Object.keys(marks).length*3);
for (const [,view,mark,x,y] of marksInSheet) {
  const {axes:projections,center}=views[view];
  for (const [i,coordinate] of [x,y].entries()) {
    const [axis,sign]=projections[i],value=(Number(coordinate)-center[i])/(sign*scale*VESPER_SCALE[axis]),key=mark+'/'+axis;
    assert.ok(Math.abs(value-marks[mark][axis])<.000002);
    if (axes.has(key)) assert.ok(Math.abs(value-axes.get(key))<.000002);
    axes.set(key,value);
  }
}
console.log(`Vesper-48: ${sourceDatums.length} source landmarks, ${wheelPixels.length} road wheel positions and ${Object.keys(marks).length} cross-view datums checked.`);
