// Export the playable light tank after checking its orthographic design.
import { readFile, writeFile } from 'node:fs/promises';
import { BufferGeometry, Float32BufferAttribute, LatheGeometry, Quaternion, ShapeUtils, Vector2, Vector3 } from 'three';
import { ModelParts, appendParts, parseGlb, serializeGlb, compactAsset, loft, ring, mirrored, plate, plateOutline } from './tools_rear_turrets.mjs';
import { MAX_RECOIL } from './src/models/gunClearance.js';
import { VESPER, VESPER_STUDY as d, VESPER_SCALE, VESPER_TURRET_DROP, VESPER_PEDESTAL, VESPER_HULL,
  VESPER_HULL_RINGS, VESPER_FENDER, VESPER_SHOULDER, VESPER_REAR_VENTS, VESPER_TURRET, VESPER_TURRET_RINGS,
  VESPER_CRADLE, vesperBarrelStation, vesperScalePoint, vesperSectionRows, vesperTrackLoop } from './src/models/vesperDesign.js';

const file = new URL('./public/models/fleet/vesper48.glb',import.meta.url);
const base = new URL('./public/models/fleet/aegis140.glb',import.meta.url);
const { gltf, bytes } = parseGlb(await readFile(base));
const zAxis=new Vector3(0,0,1), yAxis=new Vector3(0,1,0);
const aft=new Vector3(0,0,-1);
const sideAxis=s=>new Vector3(s,0,0);
const profile=(plan,stations)=>loft(stations.map(r=>ring(mirrored(plan),...r)));
const sectionMesh=(sections,side)=>loft(vesperSectionRows(sections,side)
  .map(row=>row.map(([x,y,z])=>[x,-z,y]))).rotateX(-Math.PI/2);
const facet=(parts,mat,x,z,width,length,low,high,bevel=.07,rake=0)=>
  parts.plate(mat,plateOutline(x,z,width,length,bevel),low,high,.065,rake);

function bolt(parts, p, axis=yAxis, radius=.023) {
  parts.round('black',p,radius*1.18,.011,{direction:axis,segments:10});
  parts.round('steel',p.map((v,i)=>v+axis.getComponent(i)*.009),radius*.81,.015,{direction:axis,segments:6,tint:.89});
}
function polygon(parts,mat,plan,project) {
  const mesh=new BufferGeometry();
  mesh.setAttribute('position',new Float32BufferAttribute(plan.flatMap(v=>project(...v)),3));
  mesh.setIndex(ShapeUtils.triangulateShape(plan.map(([x,y])=>new Vector2(x,y)),[]).flat());
  mesh.computeVertexNormals();parts.add(mat,mesh);
}
function skin(parts,side,mat,points,inside,outside) {
  const outline=points.map(([z,y])=>[-side*y,z]);
  if(side>0)outline.reverse();
  parts.add(mat,plate(outline,inside,outside,.035).rotateZ(-side*Math.PI/2));
}
// Optical elements sit behind the same-plane metal rim, with a taper back into their mount.
function optic(parts, [x,y,z], radius, depth, lens, heading=zAxis) {
  const along=t=>[x+heading.x*t,y+heading.y*t,z+heading.z*t];
  parts.round('black',along(-depth*.16),radius*1.08,depth,{direction:heading,segments:22,top:radius});
  parts.round('steel',along(depth*.31),radius,.045,{direction:heading,segments:22,top:radius*.94});
  // An open ring protects the inset optical face without a solid cap in front.
  const profile=[[radius*.90,0],[radius,.005],[radius,.027],[radius*.92,.033],[radius*.83,.033],[radius*.83,.002]];
  const glassFrame=new LatheGeometry(profile.map(p=>new Vector2(...p)),24);
  glassFrame.applyQuaternion(new Quaternion().setFromUnitVectors(yAxis,heading));
  parts.add('steel',glassFrame.translate(...along(depth*.33)),.76);
  parts.round(lens,along(depth*.33+.024),radius*.81,.012,{direction:heading,segments:24});
}
function louvers(parts,x,y,z,w,l,count) {
  facet(parts,'black',x,z,w,l,y-.067,y,.05);
  for(let i=0;i<count;i++){
    const v=z+((i+.5)/count-.5)*(l-.035);
    parts.box(i%2?'dark':'steel',[x,y+.009,v],[w*.92,.021,.028],0,.75);
  }
  for(const side of [-1,1]) {
    parts.box('paint',[x+side*w*.471,y+.013,z],[.031,.040,l]);
    parts.box('paint',[x,y+.013,z+side*l*.485],[w*.936,.040,.025]);
  }
}
function fenderPaint(parts, side) {
  const patches = [
    [2, [[.16,.09],[.91,.34],[.96,.70],[.25,.85],[.09,.49]]],
    [3, [[.31,.14],[.96,.26],[.98,.57],[.53,.83],[.12,.65]]],
    [4, [[.15,.49],[.71,.43],[.97,.51],[.81,.61],[.25,.66],[.10,.55]]],
  ];
  for (const [index, patch] of patches) {
    const [z,innerFront,outerFront,,y]=VESPER_FENDER[index];
    const [end,innerBack,outerBack,,height]=VESPER_FENDER[index+1];
    polygon(parts,'pattern',patch,(u,v)=>{
      const inner=innerFront+(innerBack-innerFront)*v, outer=outerFront+(outerBack-outerFront)*v;
      return [side*(inner+.067+(outer-inner-.134)*u),y+(height-y)*v+.002,z+(end-z)*v];
    });
  }
}
function sideNumber(parts, side, x, y, z) {
  const bars = {
    a: [.030,.052,.078,.011], b: [.067,.031,.013,.044], c: [.067,-.022,.013,.043],
    d: [.030,-.047,.078,.011], e: [-.007,-.022,.013,.043], f: [-.007,.031,.013,.044], g: [.030,.005,.078,.011],
  };
  for (const [i,digit] of ['bcfg','abcdefg'].entries()) {
    for (const name of digit) {
      const [cx,cy,w,h]=bars[name], u=z+side*(.13-i*.112-cx), v=y+cy;
      polygon(parts,'mark',[[u-w/2,v-h/2],[u+w/2,v-h/2],[u+w/2,v+h/2],[u-w/2,v+h/2]],(u,v)=>[side*x,v,u]);
    }
  }
}
function chassis(){
  const b=new ModelParts();
  b.add('paint',profile(VESPER_HULL,VESPER_HULL_RINGS));
  b.add('dark',profile(VESPER_HULL,[[.68,.862,.342],[.81,.948,.602]]));
  b.round('black',[0,1.423,d.turretZ],.679,.091,{segments:42,top:.644});
  b.round('steel',[0,1.471,d.turretZ],.524,.038,{segments:42,tint:.71});
  b.round('dark',[0,1.49,d.turretZ],.466,.059,{segments:36});
  for(const z of [.294,.989])for(const x of [-.47,.47])bolt(b,[x,1.459,z],yAxis,.025);

  // The centre grille is pitched into the bow, between the projecting fenders.
  const grille=[[-.825,0],[.825,0],[.775,1],[-.775,1]];
  polygon(b,'black',grille,(x,t)=>[x,.779+t*.33,3.095-t*.427]);
  b.rail('gray',[-.824,.779,3.098],[.824,.779,3.098],.038,8);
  b.rail('gray',[-.790,1.104,2.678],[.790,1.104,2.678],.042,8);
  for(let i=-5;i<=5;i++){
    const x=i*.143;
    const fin=[[x-.021,0],[x+.022,0],[x+.036,1],[x-.013,1]];
    polygon(b,'steel',fin,(x,t)=>[x,.795+t*.313,3.104-t*.417]);
    polygon(b,'dark',[[0,0],[1,0],[1,1],[0,1]],(s,t)=>[x+.018+s*.015,.788+t*.313,3.108-t*.425-s*.025]);
    bolt(b,[x,.794,3.122],zAxis,.016);
  }
  for(const x of d.lightsX){
    facet(b,'paint',x,2.604,.226,.236,1.009,1.186,.056,-.25);
    optic(b,[x,d.lightsY,d.lightsZ],.087,.155,'white');
    for (const s of [-1,1])bolt(b,[x+s*.091,1.105,2.714],zAxis,.015);
  }
  b.add('paint',profile([[0,.247],[.175,.248],[.221,.161],[.209,-.181],[.139,-.246],[0,-.246]],
    [[1.14,1,1.163,2.185],[1,1,1.378,2.183],[.80,.79,1.578,2.18]]));
  const [cx,cy,cz]=d.sensor;
  b.box('black',[cx,cy,cz-.024],[.260,.248,.101]);
  b.box('red',[cx,cy,cz+.021],[.155,.175,.015]);
  for (const s of [-1,1]) {
    b.rail('steel',[s*.116,1.281,cz+.028],[s*.108,1.529,cz+.013],.020,8);
    bolt(b,[s*.128,1.524,cz+.022],zAxis,.011);
  }
  b.rail('steel',[-.105,1.524,cz+.018],[.105,1.524,cz+.018],.020,8);
  for(const [x,z] of [[-.26,2.206],[.243,2.178]]){
    b.rail('dark',[x,1.325,z-.24],[x,1.154,z+.045],.032,8);
    b.rail('gray',[x,1.154,z+.045],[x*.81,1.144,z+.19],.023,8);
  }
  for(const s of [-1,1]){
    const axis=sideAxis(s);
    b.add('paint',sectionMesh(VESPER_FENDER,s));
    fenderPaint(b,s);
    b.add('gray',sectionMesh(VESPER_SHOULDER,s),.83);
    // Lens housing ends at the sloped front of the raised shoulder.
    const direction=new Vector3(s*.135,0,1).normalize();
    optic(b,[s*1.113,1.411,.356],.096,.138,'red',direction);
    b.rail('dark',[s*.958,1.22,1.36],[s*.992,1.23,.467],.028,9);
    for(const z of [.55,.79,1.19])bolt(b,[s*.984,1.264,z],yAxis,.018);
    b.round('dark',[s*.876,1.388,1.075],.146,.086,{segments:15});
    b.round('gray',[s*.876,1.432,1.075],.122,.045,{segments:15,top:.109});
    bolt(b,[s*.876,1.453,1.075],yAxis,.022);
    for(const z of [2.86,2.07,1.46,-1.84,-2.66])bolt(b,[s*1.325,z===2.86?.965:z===2.07?1.121:1.18,z],yAxis,.018);
    const brow=[[s*1.407,.825,3.106],[s*1.54,.948,2.875],[s*1.589,1.033,2.523],
      [s*1.59,1.102,2.046],[s*1.587,1.164,1.437]];
    for(const [i,p] of brow.slice(1).entries())b.rail('dark',brow[i],p,.014,6);
    for(const [index,z] of [d.trackRear,...d.roadWheels,d.trackFront].entries()){
      const outer=index===0||index===d.roadWheels.length+1;
      const y=z===d.trackRear?d.rearIdlerY:z===d.trackFront?d.frontIdlerY:.397, r=outer?.319:.351;
      b.round('rubber',[s*d.trackX,y,z],r,.367,{direction:axis,segments:27});
      b.round('wheel',[s*(d.trackX+.184),y,z],r*.87,.071,{direction:axis,segments:26,top:r*.75});
      b.round('black',[s*(d.trackX+.222),y,z],r*.67,.015,{direction:axis,segments:22});
      b.round('wheel',[s*(d.trackX+.242),y,z],r*.39,.052,{direction:axis,segments:20,top:r*.33});
      b.round('steel',[s*(d.trackX+.275),y,z],r*.206,.034,{direction:axis,segments:14});
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4;
        bolt(b,[s*(d.trackX+.264),y+Math.sin(a)*r*.298,z+Math.cos(a)*r*.298],axis,.016);
        if(outer)b.rail('steel',[s*(d.trackX+.233),y+Math.sin(a)*r*.65,z+Math.cos(a)*r*.65],
          [s*(d.trackX+.217),y+Math.sin(a)*r*.927,z+Math.cos(a)*r*.927],.023,6);
      }
    }
    const skirt=[[2.90,.744],[2.53,.985],[1.34,1.105],[-1.91,1.101],[-2.58,1.058],[-2.733,.866],[-2.46,.708],[2.48,.713]];
    skin(b,s,'dark',skirt,1.36,1.564);
    const modules=[[2.58,1.59,1.067],[1.56,.55,1.114],[.52,-.72,1.107],[-.75,-1.88,1.092],[-1.91,-2.54,1.034]];
    for(const [i,[front,back,top]] of modules.entries()){
      const rim=[[front-.08,top],[back+.08,top],[back,top-.08],[back+.11,.763],[front-.14,.763],[front,top-.13]];
      skin(b,s,i===1||i===3?'gray':'paint',rim,1.43,1.59);
      for(const [z,y] of [[front-.154,top-.05],[back+.153,top-.05],[back+.17,.807]])bolt(b,[s*1.587,y,z],axis,.018);
    }
    b.box('black',[s*1.583,.971,1.985],[.026,.051,.53]);
    b.box('steel',[s*1.597,.969,1.983],[.013,.018,.46],0,.55);
    sideNumber(b,s,1.597,.94,1.162);
    skin(b,s,'steel',[[.692,1.058],[.264,1.058],[.218,1.02],[.218,.917],[.268,.891],[.689,.891],[.726,.927],[.726,1.023]],1.571,1.608);
    b.box('black',[s*1.608,.974,.474],[.016,.125,.428]);
    for(const z of [.329,.474,.619])optic(b,[s*1.607,.977,z],.048,.052,'cyan',axis);

    // The lower rail is an open trapezoid held by the raised end links.
    const guard=[[.389,1.692],[.199,1.458],[.19,-1.202],[.386,-1.456]];
    for(const [i,[y,z]] of guard.entries()){
      if(i)b.rail('steel',[s*1.54,...guard[i-1]],[s*1.54,y,z],.024,8);
      b.rail('dark',[s*1.423,y+.021,z],[s*1.544,y,z],.041,8);
      bolt(b,[s*1.553,y,z],axis,.022);
    }
    b.rail('gray',[s*1.542,.374,1.48],[s*1.542,.374,-1.23],.022,8);
    for(const z of [-1.224,1.471])b.rail('steel',[s*1.545,.196,z],[s*1.543,.369,z],.020,7);
    for(const z of [-1.81,-1.56,-1.31,1.72,1.94])b.box('black',[s*1.566,.66,z],[.035,.045,.146]);

    facet(b,'gray',s*.858,-1.894,.521,.65,1.249,1.458,.085);
    facet(b,'dark',s*.855,-1.906,.411,.483,1.442,1.476,.055);
    b.grip(s*.855,1.476,-1.906,.235);
    for(const z of [-2.10,-1.70])bolt(b,[s*.675,1.477,z],yAxis,.019);
    facet(b,'paint',s*.752,-2.953,.577,.229,1.016,1.306,.079);
    b.box('black',[s*.75,1.178,-3.068],[.52,.139,.045]);
    for(const x of [.574,.75,.926]){
      b.box('red',[s*x,1.184,-3.092],[.137,.073,.016]);
      for(const y of [1.157,1.214])b.rail('steel',[s*(x-.065),y,-3.1],[s*(x+.065),y,-3.1],.008,6);
    }
    b.rail('steel',[s*.988,1.213,-2.97],[s*1.186,1.352,-3.053],.026,8);
    b.rail('steel',[s*1.186,1.352,-3.053],[s*1.064,1.398,-2.58],.027,8);
    b.rail('dark',[s*1.064,1.398,-2.58],[s*1.022,1.217,-2.575],.027,8);
    b.round('steel',[s*.324,.646,-2.988],.095,.16,{direction:aft,segments:16,tint:.67});
    b.round('black',[s*.324,.646,-3.066],.063,.022,{direction:aft,segments:13});
  }
  b.rail('steel',[-1.186,1.352,-3.053],[1.186,1.352,-3.053],.022,8);
  for(const [x,z,w,l,y,n] of VESPER_REAR_VENTS) louvers(b,x,y,z,w,l,n);
  for(const x of [-.372,.372])b.rail('dark',[x,1.465,-2.29],[x,1.465,-3.059],.021,8);
  facet(b,'dark',1.106,-2.123,.236,.215,1.203,1.388,.045);
  b.whip(1.106,1.387,-2.129,1.637,.04);
  return b;
}

function overhead(){
  const t=new ModelParts();
  t.add('paint',profile(VESPER_TURRET,VESPER_TURRET_RINGS));
  facet(t,'gray',0,-.983,.865,1.706,1.027,1.086,.135,.002);
  facet(t,'dark',0,-1.651,.783,.331,1.064,1.097,.082,-.012);
  t.rail('steel',[-.31,1.089,-1.63],[.31,1.089,-1.63],.015,7);
  // Separate upper and lower skins meet the pod ends, leaving a recessed lengthwise slot.
  for(const s of [-1,1]){
    const side=sideAxis(s);
    skin(t,s,'black',[[-.515,.716],[-.662,.846],[-1.737,.865],[-1.876,.81],[-1.842,.705],[-.67,.665]],.440,.601);
    skin(t,s,'gray',[[.206,.699],[-.055,.963],[-.369,1.046],[-1.745,1.045],[-1.926,.973],
      [-1.93,.766],[-1.781,.765],[-1.744,.849],[-1.197,.849],[-1.053,.797],[-.666,.797],[-.504,.725]],.387,.622);
    skin(t,s,'paint',[[.176,.629],[-.42,.739],[-.689,.748],[-.804,.714],[-1.64,.714],
      [-1.802,.749],[-1.922,.746],[-1.873,.646],[-1.717,.578],[-.472,.574]],.402,.615);
    for(const [z,y] of [[-.48,.974],[-.83,.970],[-1.36,.972],[-1.77,.972],[-1.68,.636],[-.84,.642]])bolt(t,[s*.621,y,z],side,.017);
    t.rail('dark',[s*.605,.793,-.683],[s*.609,.793,-1.038],.015,7);
    t.rail('steel',[s*.604,.728,-.82],[s*.606,.723,-1.681],.015,7);
    t.rail('steel',[s*.505,.939,-.936],[s*.535,1.295,-.801],.024,8);
    t.rail('steel',[s*.535,1.295,-.801],[s*.416,1.278,-.721],.025,8);
    t.rail('dark',[s*.423,1.278,-.721],[s*.401,1.072,-.851],.020,8);
    t.rail('steel',[s*.429,.602,-1.889],[s*.418,.496,-1.992],.019,7);
  }
  const [x,y,z]=d.primaryOptic;
  facet(t,'dark',x,z-.028,.401,.398,1.008,1.177,.070);
  facet(t,'paint',x,z-.087,.407,.267,1.111,1.542,.075);
  for(const s of [-1,1]){
    t.rail('steel',[x+s*.157,1.069,z-.056],[x+s*.183,1.382,z-.02],.033,8);
    bolt(t,[x+s*.183,1.332,z+.067],zAxis,.019);
  }
  optic(t,[x,y,z],.218,.325,'white');
  const [sx,sy,sz]=d.secondaryOptic;
  facet(t,'paint',sx,sz-.072,.265,.322,1.005,1.167,.062);
  optic(t,[sx,sy,sz],.127,.255,'white');

  facet(t,'dark',-.365,.182,.274,.403,.775,.936,.049);
  t.rail('dark',[-.372,.847,.261],[-.372,.848,.676],.083,14);
  for(let i=0;i<6;i++){
    const a=Math.PI*i/3,x=-.372+.049*Math.cos(a),y=.85+.049*Math.sin(a);
    t.rail('steel',[x,y,.532],[x,y,1.328],.016,8);
  }
  t.round('dark',[-.372,.85,.76],.082,.044,{direction:zAxis,segments:14});
  t.round('steel',[-.372,.85,1.019],.075,.033,{direction:zAxis,segments:15,tint:.71});
  t.round('dark',[-.372,.85,1.279],.071,.035,{direction:zAxis,segments:14});
  for (const [x,y] of [[-.046,.855],[.047,.855],[.001,.925]])optic(t,[x,y,-1.98],.032,.041,'red',aft);
  t.box('black',[0,.736,-1.991],[.207,.098,.029]);
  t.box('red',[0,.737,-2.008],[.137,.052,.021]);
  for (const {geometry} of t.parts) geometry.translate(0,-VESPER_TURRET_DROP,0);
  for (const [material,y,radius,depth,top] of VESPER_PEDESTAL) {
    t.round(material,[0,y,0],radius,depth,{segments:36,top,tint:material==='steel'?.65:1});
  }
  return t;
}

function weapon(){
  const mount=new ModelParts(), barrel=new ModelParts();
  for(const s of [-1,1]){
    mount.add('paint',sectionMesh(VESPER_CRADLE,s));
    const innerRib=VESPER_CRADLE.map(([z,inner,,bottom,top])=>[z,inner+.005,inner+.097,
      bottom+(top-bottom)*.44,top+.027]);
    mount.add('gray',sectionMesh(innerRib,s));
    const lowerRib=VESPER_CRADLE.slice(0,7).map(([z,,outer,bottom])=>[s*(outer-.026),bottom+.064,z]);
    const crown=VESPER_CRADLE.map(([z,inner,, ,top])=>[s*(inner+.078),top+.022,z]);
    for(const [i,p] of crown.slice(1).entries())mount.rail('steel',crown[i],p,.016,7);
    for(const [i,p] of lowerRib.slice(1).entries())mount.rail('gray',lowerRib[i],p,.019,7);
    for(const [i,a] of VESPER_CRADLE.slice(1,-2).entries()){
      const [az,,ax,ab,at]=a, [bz,,bx,bb,bt]=VESPER_CRADLE[i+2];
      const sideStrip=[[.09,.46],[.89,.46],[.97,.52],[.87,.61],[.12,.61],[.021,.55]];
      polygon(mount,'black',sideStrip,(u,v)=>[s*(ax+(bx-ax)*u+.0027),ab+(bb-ab)*u+v*((at-ab)*(1-u)+(bt-bb)*u),az+(bz-az)*u]);
    }
    for(const [z,inner,outer,,top] of VESPER_CRADLE.slice(1,-1)){
      bolt(mount,[s*(inner+(outer-inner)*.63),top+.007,z],yAxis,.015);
    }
    const outline=[[s*.346,-.136],[s*.529,-.136],[s*.54,-.108],[s*.54,.027],
      [s*.507,.05],[s*.349,.05],[s*.324,.015],[s*.324,-.106]];
    polygon(mount,'signal',outline,(x,y)=>[x,y,2.341]);
    polygon(mount,'black',outline.map(([x,y])=>[s*.433+(x-s*.433)*.71,-.047+(y+.047)*.61]),(x,y)=>[x,y,2.344]);
    mount.rail('gray',[s*.399,-.151,-.086],[s*.585,.12,-.095],.083,12);
  }
  mount.round('black',[0,0,-.021],.253,.396,{direction:zAxis,segments:28,top:.227});
  mount.round('dark',[0,0,.246],.248,.236,{direction:zAxis,segments:28,top:.197});
  const tube=profile=>new LatheGeometry(profile.map(([r,z])=>new Vector2(r,vesperBarrelStation(z))),42).rotateX(Math.PI/2);
  const tip=d.barrelLength;
  barrel.add('steel',tube([[0,.134],[.172,.134],[.184,.45],[.142,.503],[.142,1.15],[.158,1.20],[.158,1.66],[.128,1.708],
    [.111,2.88],[.145,2.913],[.143,3.31],[.112,3.36],[.102,4.065],[.126,4.146],[.129,4.356],[.112,tip],
    [.062,tip],[.061,4.17],[0,4.17]]),.75);
  barrel.round('black',[0,0,vesperBarrelStation(4.179)],.060,.015,{direction:zAxis,segments:28});
  for (const [z,r] of [[1.57,.166],[2.44,.128],[2.91,.148],[3.31,.15],[3.525,.119],[3.824,.117],[4.15,.126]]) {
    barrel.round('dark',[0,0,vesperBarrelStation(z)],r,.030,{direction:zAxis,segments:30});
  }
  barrel.add('signal',tube([[.066,tip-.019],[.115,tip-.021],[.113,tip-.002],[.065,tip-.002]]),.68);
  for(const s of [-1,1]) {
    for(let i=0;i<4;i++)barrel.box('black',[s*.12,.024,vesperBarrelStation(4.166+i*.046)],[.018,.041,.030]);
    barrel.rail('gray',[s*.081,.129,1.39],[s*.084,.139,vesperBarrelStation(3.668)],.018,7);
    barrel.rail('dark',[s*.097,.122,vesperBarrelStation(3.65)],[s*.053,.11,vesperBarrelStation(3.94)],.019,7);
  }
  for(const [z,l] of [[1.66,.29],[2.02,.333],[2.464,.42],[2.966,.41],[3.414,.315]]) {
    facet(barrel,'dark',0,z,.19,l,.128,.169,.023);
    facet(barrel,'gray',0,z+.012,.132,l*.78,.164,.178,.023);
    barrel.box('black',[0,.18,z],[.035,.013,l*.76]);
    for(const x of [-.071,.071])bolt(barrel,[x,.177,z-l*.28],yAxis,.011);
  }
  return {mount,barrel};
}

const node=name=>gltf.nodes.find(n=>n.name===name);
const root=gltf.nodes[gltf.scenes[0].nodes[0]],body=node('body'),turret=node('turret'),gun=node('gun'),recoil=node('recoiling-barrel');
root.name=VESPER.id;
const [sx,sy,sz]=VESPER_SCALE;
const deckBoxes=[[-1.25,1.25,-2.73,2.29,1.445],[-.21,.21,1.99,2.44,1.58],[-.98,.98,-3.03,-2.32,1.487],
  [-1.33,-.79,-1.13,.21,1.607],[.79,1.33,-1.13,.21,1.607]];
// Use the lower envelope of the tube and both arms for depression clearance.
// Allow for the projected shift of the pitch rotation and the tube's recoil.
const tubeSweeps=[[.28,1.21,.185],[1.21,1.72,.17],[1.72,2.90,.133],[2.90,3.40,.154],[3.40,d.barrelLength,.132]]
  .map(([start,end,radius])=>[0,-radius*sy-.010,Math.max(.03,vesperBarrelStation(start)*sz-MAX_RECOIL-.055),
    vesperBarrelStation(end)*sz+.055,radius*sx+.012]);
const cradleSweeps=VESPER_CRADLE.slice(0,-1).flatMap(([front,inner,outer,bottom],i)=>{
  const [back,innerBack,outerBack,bottomBack]=VESPER_CRADLE[i+1];
  if(front<.05)return [];
  const left=Math.min(inner,innerBack),right=Math.max(outer,outerBack);
  return [-1,1].map(side=>[side*(left+right)/2*sx,Math.min(bottom,bottomBack)*sy-.010,
    Math.max(.03,back*sz-.055),front*sz+.055,(right-left)/2*sx+.012]);
});
root.extras={fleetModelId:VESPER.id,fleetModelRevision:VESPER.revision,referenceSource:VESPER.source,
  deckClearance:deckBoxes.map(([left,right,back,front,top])=>[left*sx,right*sx,back*sz,front*sz,top*sy]),
  gunHullSweeps:[...tubeSweeps,...cradleSweeps]};
turret.translation=[0,VESPER.hullRoof,VESPER.turretZ];
gun.translation=[0,VESPER.gunY,VESPER.gunZ];
node('sight').translation=vesperScalePoint([.35,.22,.18]);
node('muzzle').translation=[0,0,VESPER.barrelLength];
const track=gltf.materials.find(m=>m.name==='aegis140_Track');
const rubber=gltf.materials.find(m=>m.name==='aegis140_Rubber');
track.name=VESPER.id+'_Track'; rubber.name=VESPER.id+'_Rubber';
Object.assign(track.pbrMetallicRoughness,{baseColorFactor:[.29,.33,.37,1],metallicFactor:.51,roughnessFactor:.82});
const palette={rubber:rubber.name};
const maps=gltf.materials.find(m=>m.name==='VX-9 medium gray armor');
function surface(key,label,rgb,metal,rough,texture=false,emissive){
  const name='Vesper-48 '+label;
  palette[key]=name;
  const info={ name, doubleSided:true, pbrMetallicRoughness:{baseColorFactor:[...rgb,1],metallicFactor:metal,roughnessFactor:rough},
    ...(texture&&{normalTexture:{...maps.normalTexture,scale:.31}}),...(emissive&&{emissiveFactor:emissive}) };
  if((key==='wheel'||key==='steel')&&maps.pbrMetallicRoughness.baseColorTexture)info.pbrMetallicRoughness.baseColorTexture=maps.pbrMetallicRoughness.baseColorTexture;
  const i=gltf.materials.findIndex(m=>m.name===name);
  if(i<0)gltf.materials.push(info);else gltf.materials[i]=info;
}
surface('paint','slate armor',[.037,.045,.055],.52,.66,true);
surface('gray','brushed gray armor',[.071,.082,.096],.57,.63,true);
surface('dark','underside steel',[.026,.035,.044],.48,.75,true);
surface('black','recess',[.010,.014,.019],.32,.81);
surface('steel','fasteners and barrel steel',[.125,.14,.147],.70,.51,true);
surface('wheel','cast wheel',[.081,.102,.119],.52,.68,true);
surface('mark','painted identification marks',[.53,.58,.59],.25,.61);
surface('pattern','geometric camo',[.056,.064,.073],.50,.68);
surface('signal','brick red trim',[.28,.022,.017],.45,.56);
surface('red','red optics',[.54,.049,.023],.13,.31,false,[.72,.025,.008]);
surface('white','warm searchlight lens',[.83,.81,.67],.16,.25,false,[.65,.51,.27]);
surface('cyan','teal armored glass',[.049,.171,.182],.46,.29,false,[.009,.034,.039]);
let data=bytes;
function add(parent,parts,name,keep){
  parent.children=parent.children.filter(i=>keep.includes(gltf.nodes[i].name));
  for (const {geometry} of parts.parts) geometry.scale(...VESPER_SCALE);
  const output=appendParts(gltf,data,parts.parts,palette,name);data=output.bytes;
  parent.children.push(gltf.nodes.push({name,mesh:output.mesh})-1);
}
const hull=chassis(), turretBody=overhead(), {mount,barrel}=weapon();
root.extras.exteriorDetailParts=hull.parts.length+turretBody.parts.length+mount.parts.length+barrel.parts.length;
add(body,hull,'Vesper chassis',['turret','track_0','track_1']);
add(turret,turretBody,'Vesper elevated turret',['gun']);
add(gun,mount,'Vesper rail cradle',['recoiling-barrel','sight']);
add(recoil,barrel,'Vesper segmented barrel',['muzzle']);

function accessor(values,type){
  const binary=Buffer.from(new Float32Array(values).buffer);
  const view=gltf.bufferViews.push({buffer:0,byteOffset:data.length,byteLength:binary.length})-1;
  data=Buffer.concat([data,binary]);
  return gltf.accessors.push({bufferView:view,componentType:5126,type,count:values.length/(type==='VEC3'?3:4)})-1;
}
const path=vesperTrackLoop(100);
for(const [side,sign] of [[0,-1],[1,1]]){
  const belt=node('track_'+side);
  belt.extras.poses=path.map(([y,z,a])=>[...vesperScalePoint([sign*d.trackX,y,z]),-Math.sin(a/2),0,0,Math.cos(a/2)]
    .map(v=>+v.toFixed(7)));
  for(const i of belt.children){
    const batch=gltf.nodes[i], mesh=gltf.nodes[batch.children[0]];
    const s=mesh.scale[1];
    const p=mesh.translation=vesperScalePoint(mesh.translation);
    mesh.scale=vesperScalePoint([s*.69,s,s*.731]);
    const poses=batch.extras.indices.map(i=>belt.extras.poses[i]);
    const attributes=mesh.extensions.EXT_mesh_gpu_instancing.attributes;
    attributes.TRANSLATION=accessor(poses.flatMap(pose=>pose.slice(0,3).map((v,i)=>(v-p[i])/mesh.scale[i])),'VEC3');
    attributes.ROTATION=accessor(poses.flatMap(pose=>pose.slice(3)),'VEC4');
  }
}
const output=serializeGlb(gltf,compactAsset(gltf,data));
await writeFile(file,output);
console.log(`${VESPER.name} exported with ${root.extras.exteriorDetailParts} parts and animated track anchors.`);
