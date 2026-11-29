// The profiles below use the dimensions of the reference study. X is lateral and +Z is forward.
export const VESPER_STUDY = {
  hullLength: 6.20, hullWidth: 3.16, hullRoof: 1.43,
  turretZ: .66, gunZ: .12, gunY: .675, barrelLength: 4.40, turretRoof: 2.51, opticsRoof: 2.98,
  trackX: 1.28, trackWidth: .47, trackFront: 2.60, trackRear: -2.38, trackRadius: .376, trackY: .411,
  frontIdlerY: .553, rearIdlerY: .517,
  roadWheels: [-1.52, -.79, -.08, .62, 1.31, 2.00],
  lightsX: [-.68, -.274, .274, .68], lightsY: 1.164, lightsZ: 2.64,
  primaryOptic: [.32, 1.319, -.245], secondaryOptic: [-.315, 1.16, .002],
  sensor: [0, 1.416, 2.41],
};

const study = VESPER_STUDY;
const hullLength = 7.05, hullWidth = 3.48, barrelLength = 5.80;
const bodyScale = hullLength / study.hullLength, widthScale = hullWidth / study.hullWidth;
export const VESPER_SCALE = [widthScale, bodyScale, bodyScale];
export const VESPER_TURRET_DROP = .255;

// Game dimensions in metres, shared by the mesh, garage, and physics.
export const VESPER = {
  id: 'vesper48', name: 'Vesper-48', revision: '2026-11-vesper-proportions',
  hullLength, hullWidth, barrelLength,
  hullRoof: study.hullRoof * bodyScale,
  turretZ: study.turretZ * bodyScale,
  gunZ: study.gunZ * bodyScale,
  gunY: (study.gunY - VESPER_TURRET_DROP) * bodyScale,
  turretRoof: (study.turretRoof - VESPER_TURRET_DROP) * bodyScale,
  gunForwardLength: hullLength / 2 + (study.turretZ + study.gunZ) * bodyScale + barrelLength,
  trackX: study.trackX * widthScale,
  trackWidth: study.trackWidth * widthScale,
  trackFront: study.trackFront * bodyScale,
  trackRear: study.trackRear * bodyScale,
  trackRadius: study.trackRadius * bodyScale,
  frontIdlerY: study.frontIdlerY * bodyScale,
  source: 'https://www.behance.net/gallery/54326805/Light-tank-concept',
};

export function vesperScalePoint([x, y, z]) {
  return [x * widthScale, y * bodyScale, z * bodyScale];
}

// Extend the tapered front tube. The cradle, breech, and muzzle collar keep their profiles.
export function vesperBarrelStation(z) {
  const extension = barrelLength / bodyScale - study.barrelLength;
  const fraction = Math.max(0, Math.min(1, (z - 3.36) / (4.065 - 3.36)));
  return z + extension * fraction;
}

export const VESPER_HULL = [[0, 3.10], [.812, 3.10], [.953, 2.87], [1.39, 2.34], [1.436, -.95],
  [1.402, -2.60], [1.267, -2.97], [.86, -3.10], [0, -3.10]];
export const VESPER_HULL_RINGS = [
  [.70, .88, .342], [.82, .96, .553], [1, 1, .781], [.985, .978, 1.04, -.045, -.049],
  [.846, .82, 1.377, -.275, -.017], [.794, .732, 1.422, -.31],
];

// Sections from bow to stern, each [z, inner x, outer x, underside, crown].
export const VESPER_FENDER = [
  [3.10, .978, 1.392, .738, .842], [2.88, .959, 1.533, .734, .965],
  [2.52, .93, 1.58, .779, 1.058], [2.04, .875, 1.58, .862, 1.124],
  [1.43, .82, 1.58, .89, 1.191], [-1.88, .92, 1.58, .892, 1.184],
  [-2.61, .966, 1.54, .837, 1.136], [-2.96, 1.019, 1.389, .784, 1.048],
];
export const VESPER_SHOULDER = [
  [.40, .81, 1.224, 1.193, 1.469], [.214, .789, 1.283, 1.206, 1.536],
  [-.385, .809, 1.317, 1.224, 1.607], [-.873, .837, 1.328, 1.215, 1.607],
  [-1.278, .921, 1.314, 1.205, 1.472],
];
export const VESPER_REAR_VENTS = [[0, -2.685, .68, .72, 1.453, 17], [-.752, -2.684, .435, .698, 1.449, 15],
  [.752, -2.684, .435, .698, 1.449, 15]];

// Turret coordinates are relative to the pedestal, cradle coordinates to the gun pivot.
// The deck collar ends .09 m above the pivot, beneath the recessed rotating ring.
export const VESPER_PEDESTAL = [
  ['dark', .093, .437, .108, .424], ['steel', .145, .411, .025, .407],
  ['dark', .208, .412, .123, .426], ['paint', .270, .453, .092, .434],
];
export const VESPER_TURRET = [[0, .53], [.26, .485], [.495, .247], [.571, -.36],
  [.60, -1.78], [.526, -1.957], [.36, -2.0], [0, -2.0]];
export const VESPER_TURRET_RINGS = [
  [.75, .91, .549], [.99, .992, .61], [1, 1, .738], [.974, .981, .996], [.81, .955, 1.08, -.035],
];
export const VESPER_CRADLE = [
  [2.336, .313, .563, -.176, .085], [2.193, .306, .554, -.178, .112],
  [1.53, .29, .495, -.169, .086], [.856, .29, .486, -.150, .119],
  [.49, .315, .521, -.146, .199], [.023, .366, .629, -.173, .376],
  [-.277, .377, .665, -.173, .449], [-.458, .364, .618, -.101, .466],
  [-.591, .382, .572, -.047, .385],
];

export function vesperSectionRows(sections, side) {
  return sections.map(([z, inner, outer, bottom, top]) => {
    const bevel = Math.min(.062, (top - bottom) * .32, (outer - inner) * .27);
    const row = [[inner + bevel, bottom], [outer - bevel, bottom], [outer, bottom + bevel],
      [outer, top - bevel], [outer - bevel, top], [inner + bevel, top], [inner, top - bevel], [inner, bottom + bevel]];
    if (side > 0) row.reverse();
    return row.map(([x, y]) => [side * x, y, z]);
  });
}

// Offset a convex path around the low road wheels and the raised end wheels.
// Each segment is either a common tangent or a circular wrap at its end.
export function vesperTrackLoop(count, radius = study.trackRadius) {
  const d = study;
  const centers = [[d.roadWheels[0], d.trackY], [d.roadWheels.at(-1), d.trackY],
    [d.trackFront, d.frontIdlerY], [d.trackRear, d.rearIdlerY]];
  const edges = centers.map(([z,y],i) => {
    const [nextZ,nextY] = centers[(i+1)%centers.length], dz=nextZ-z, dy=nextY-y;
    return { angle:Math.atan2(dy,dz), length:Math.hypot(dy,dz) };
  });
  const circlePoint = ([z,y],a) => [y-radius*Math.cos(a), z+radius*Math.sin(a), a];
  const spans = centers.flatMap((center,i) => {
    const first = edges.at(i-1).angle, {angle,length} = edges[i];
    const turn = (angle-first+2*Math.PI)%(2*Math.PI), [y,z] = circlePoint(center,angle);
    return [{ length: turn*radius, position: s=>circlePoint(center, first+s/radius) },
      { length, position: s=>[y+s*Math.sin(angle), z+s*Math.cos(angle), angle] }];
  });
  const length = spans.reduce((sum,span)=>sum+span.length,0);
  return Array.from({length:count},(_,i)=>{
    let s=length*i/count;
    for(const span of spans) {
      if(s<span.length) return span.position(s);
      s-=span.length;
    }
    return spans[0].position(0);
  });
}
