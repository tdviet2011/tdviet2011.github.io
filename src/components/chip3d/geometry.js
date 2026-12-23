import { BufferGeometry, CatmullRomCurve3, ExtrudeGeometry, Float32BufferAttribute, Path, Shape, TubeGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Small deterministic generator, so the chip looks the same on every visit.
export function randomizer(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundedSquare(target, half, radius) {
  target.moveTo(-half + radius, -half);
  target.lineTo(half - radius, -half); target.quadraticCurveTo(half, -half, half, -half + radius);
  target.lineTo(half, half - radius); target.quadraticCurveTo(half, half, half - radius, half);
  target.lineTo(-half + radius, half); target.quadraticCurveTo(-half, half, -half, half - radius);
  target.lineTo(-half, -half + radius); target.quadraticCurveTo(-half, -half, -half + radius, -half);
  return target;
}

// Bevelled square plate lying flat, bottom face at y = 0. `hole` cuts a square cavity.
export function plate({ half, height, radius = .3, bevel = .06, hole = 0 }) {
  const shape = roundedSquare(new Shape(), half - bevel, radius);
  if (hole) shape.holes.push(roundedSquare(new Path(), hole + bevel, .12));
  const geometry = new ExtrudeGeometry(shape, { depth: height - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 6 });
  return geometry.rotateX(-Math.PI / 2).translate(0, bevel, 0);
}

// Gull-wing lead: leaves the body at x = 0, steps down and lands flat on the board.
export function gullWingLead(width) {
  const t = .1;
  const shape = new Shape();
  shape.moveTo(-.1, .62); shape.lineTo(.34, .62); shape.quadraticCurveTo(.44, .62, .47, .52);
  shape.lineTo(.58, .12 + t); shape.quadraticCurveTo(.6, .02 + t, .7, .02 + t); shape.lineTo(1.12, .02 + t);
  shape.lineTo(1.12, .02); shape.lineTo(.62, .02); shape.quadraticCurveTo(.5, .02, .47, .12);
  shape.lineTo(.36, .46); shape.quadraticCurveTo(.34, .52, .28, .52); shape.lineTo(-.1, .52);
  return new ExtrudeGeometry(shape, { depth: width - .04, bevelEnabled: true, bevelSize: .015, bevelThickness: .02, bevelSegments: 1, curveSegments: 4 }).translate(0, 0, -(width - .04) / 2);
}

export function bondWires(ends) {
  return mergeGeometries(ends.map(([from, to, peak]) => {
    const a = new Vector3(...from), b = new Vector3(...to);
    const rise = a.clone().lerp(b, .22).setY(peak), fall = a.clone().lerp(b, .62).setY(peak - .1);
    return new TubeGeometry(new CatmullRomCurve3([a, rise, fall, b]), 12, .022, 5);
  }));
}

// Flat glowing traces merged into one mesh. Each path: { points: [[x, z], ...], y, owner, seed, speed }.
// `width` is the full glow width; the shader draws the thin core inside it.
export function traces(paths, width) {
  const position = [], along = [], info = [], index = [];
  for (const { points, y = 0, owner = -1, seed = 0, speed = 1 } of paths) {
    let travelled = 0;
    points.forEach(([x, z], i) => {
      const [px, pz] = points[Math.max(0, i - 1)], [nx, nz] = points[Math.min(points.length - 1, i + 1)];
      const unit = (dx, dz) => { const l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
      const d0 = i ? unit(x - px, z - pz) : unit(nx - x, nz - z);
      const d1 = i < points.length - 1 ? unit(nx - x, nz - z) : d0;
      const [mx, mz] = unit(d0[0] + d1[0], d0[1] + d1[1]);
      const miter = 1 / Math.max(.4, mx * d0[0] + mz * d0[1]);
      if (i) travelled += Math.hypot(x - px, z - pz);
      const base = position.length / 3;
      for (const side of [-1, 1]) {
        position.push(x - mz * side * miter * width / 2, y, z + mx * side * miter * width / 2);
        along.push(travelled, side);
        info.push(owner, seed, speed);
      }
      if (i) index.push(base - 2, base - 1, base, base - 1, base + 1, base);
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('aAlong', new Float32BufferAttribute(along, 2));
  geometry.setAttribute('aInfo', new Float32BufferAttribute(info, 3));
  geometry.setIndex(index);
  return geometry;
}
