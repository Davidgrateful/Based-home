// The flesh kit: what the rift does to a body, built procedurally.
//
//   organ()   a tube along a curve with a radius profile and lumpy noise:
//             limbs, spines, jaws, whole bodies, one continuous surface
//   growth()  a tumour: a sphere pushed out of shape
//   fleshMat  wet, veined, mottled; a texture painted once at start
//   bone, teeth, claws
//
// Geometry is cached by key, so a crowd of Hollow shares one set of growths.
import * as THREE from "three";

// ---------------------------------------------------------------- noise
function hash(x: number, y: number, z: number) {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}
function vnoise(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
}
export function fbm(x: number, y: number, z: number) {
  return vnoise(x, y, z) * 0.55 + vnoise(x * 2.1, y * 2.1, z * 2.1) * 0.3 + vnoise(x * 4.3, y * 4.3, z * 4.3) * 0.15;
}

// ---------------------------------------------------------------- materials
let _fleshTex: THREE.CanvasTexture | null = null;
/** Mottled skin with veins under it, painted once. Used as map and bump. */
function fleshTex() {
  if (_fleshTex) return _fleshTex;
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      // tile: sample noise on a torus so the edges meet
      const a = (x / S) * Math.PI * 2, b = (y / S) * Math.PI * 2;
      const n = fbm(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + Math.cos(b) * 2, Math.sin(b) * 2);
      const v = 150 + (n - 0.5) * 140;
      const i = (y * S + x) * 4;
      img.data[i] = v;
      img.data[i + 1] = v * 0.86;
      img.data[i + 2] = v * 0.84;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  // veins: dark wandering lines that branch
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 26; k++) {
    let x = rnd() * S, y = rnd() * S, ang = rnd() * Math.PI * 2;
    g.strokeStyle = `rgba(${60 + rnd() * 30},${10 + rnd() * 10},${25 + rnd() * 20},${0.35 + rnd() * 0.35})`;
    g.lineWidth = 0.8 + rnd() * 1.8;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 40; s++) {
      ang += (rnd() - 0.5) * 0.8;
      x += Math.cos(ang) * 4;
      y += Math.sin(ang) * 4;
      g.lineTo(x, y);
      if (rnd() < 0.06) g.lineWidth *= 0.8;
    }
    g.stroke();
  }
  // sores
  for (let k = 0; k < 40; k++) {
    const x = rnd() * S, y = rnd() * S, r = 1 + rnd() * 4;
    g.fillStyle = `rgba(${90 + rnd() * 40},${20},${20},${0.25 + rnd() * 0.3})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  _fleshTex = new THREE.CanvasTexture(c);
  _fleshTex.colorSpace = THREE.SRGBColorSpace;
  _fleshTex.wrapS = _fleshTex.wrapT = THREE.RepeatWrapping;
  _fleshTex.repeat.set(2, 2);
  return _fleshTex;
}

const mats = new Map<string, THREE.MeshStandardMaterial>();
/** Wet flesh in a given colour (the texture carries the veins). */
export function fleshMat(color = 0x8a5a52, wet = 0.38) {
  const k = `f${color}:${wet}`;
  let m = mats.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, map: fleshTex(), bumpMap: fleshTex(), bumpScale: 2.2, roughness: wet, metalness: 0.02 });
    mats.set(k, m);
  }
  return m;
}
export function boneMat(color = 0xd6ccb4) {
  const k = `b${color}`;
  let m = mats.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.55, bumpMap: fleshTex(), bumpScale: 0.6 });
    mats.set(k, m);
  }
  return m;
}

// ---------------------------------------------------------------- shapes
const geos = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry) {
  let g = geos.get(key);
  if (!g) {
    g = make();
    geos.set(key, g);
  }
  return g;
}

/**
 * A tube that follows `pts`, with radius radius(t) (t 0..1 along it) and the
 * surface pushed in and out by noise: one continuous body part.
 */
export function organ(key: string, pts: [number, number, number][], radius: (t: number) => number, o: { tub?: number; rad?: number; lump?: number; freq?: number; seed?: number; flat?: number } = {}) {
  return cached(`o:${key}`, () => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const tub = o.tub ?? 40, rad = o.rad ?? 14;
    const g = new THREE.TubeGeometry(curve, tub, 1, rad, false);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3(), c = new THREE.Vector3();
    const lump = o.lump ?? 0.18, freq = o.freq ?? 3, seed = o.seed ?? 1, flat = o.flat ?? 1;
    for (let i = 0; i <= tub; i++) {
      const t = i / tub;
      curve.getPointAt(t, c);
      const r = radius(t);
      for (let j = 0; j <= rad; j++) {
        const idx = i * (rad + 1) + j;
        v.fromBufferAttribute(pos, idx).sub(c); // unit normal (radius 1)
        v.y *= flat;
        const n = fbm(c.x * freq + v.x * 0.8 + seed, c.y * freq + v.y * 0.8, c.z * freq + v.z * 0.8);
        const k = r * (1 + (n - 0.5) * 2 * lump);
        pos.setXYZ(idx, c.x + v.x * k, c.y + v.y * k, c.z + v.z * k);
      }
    }
    g.computeVertexNormals();
    return g;
  });
}

/** A tumour: a ball pushed out of shape. */
export function growthGeo(seed: number, lump = 0.35, detail = 3) {
  return cached(`g:${seed}:${lump}:${detail}`, () => {
    const g = new THREE.IcosahedronGeometry(1, detail);
    const p = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = fbm(v.x * 2.2 + seed, v.y * 2.2 - seed, v.z * 2.2);
      v.multiplyScalar(1 + (n - 0.5) * 2 * lump);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  });
}

export function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, s: number | [number, number, number] = 1) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  if (Array.isArray(s)) mesh.scale.set(...s);
  else mesh.scale.setScalar(s);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

/** A cluster of growths around a point: one big, a few smaller pushing out of it. */
export function cluster(parent: THREE.Object3D, x: number, y: number, z: number, r: number, n: number, seed: number, m = fleshMat()) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  add(g, growthGeo(seed % 6, 0.32), m, 0, 0, 0, [r, r * 0.85, r]);
  for (let i = 0; i < n; i++) {
    const a = seed * 3.1 + i * 2.39, b = (i * 1.7) % 3 - 1;
    const rr = r * (0.35 + ((i * 37) % 10) / 25);
    add(g, growthGeo((seed + i + 1) % 6, 0.3), m, Math.cos(a) * r * 0.85, b * r * 0.5, Math.sin(a) * r * 0.85, rr);
  }
  return g;
}

/** A row of teeth along a line, pointing `dir` (+1 up, -1 down). */
export function teeth(parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, n: number, len: number, dir: 1 | -1, m = boneMat(0xe2d8bc)) {
  const geo = cached(`tooth`, () => new THREE.ConeGeometry(0.5, 1, 6));
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const p = from.clone().lerp(to, t);
    const l = len * (0.6 + 0.4 * Math.sin(t * Math.PI)) * (0.8 + ((i * 7) % 5) / 12);
    const tooth = add(parent, geo, m, p.x, p.y + (dir * l) / 2, p.z, [l * 0.22, l, l * 0.22]);
    if (dir < 0) tooth.rotation.x = Math.PI;
    tooth.rotation.z = (t - 0.5) * 0.4 * dir;
  }
}

/** A curved bone blade: claws, spurs, the Thing's forelimb hooks. */
export function claw(len: number, curve = 0.35, r = 0.03) {
  return organ(`claw:${len}:${curve}:${r}`, [[0, 0, 0], [0, -len * 0.5, curve * len * 0.25], [0, -len, curve * len]], (t) => r * (1 - t * 0.92) + 0.001, { tub: 10, rad: 6, lump: 0.04 });
}
