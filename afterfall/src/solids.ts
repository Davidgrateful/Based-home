// Solid boxes: the parts of the world you stand on and can't walk through.
//
// The terrain is a height field and most props are circles (trunks, rocks), but
// a house floor, a porch, a fallen wing, a fuselage lying on its side are boxes,
// often tilted. Each solid is an oriented box in world space (any rotation).
// Two questions are asked of them:
//   - what's under my feet here? the highest top I could be standing on
//     (one I'm on, or can step up onto) — or the terrain;
//   - am I inside one? if it stands between my ankles and my head, push me out.
// A box whose top is within a step of your feet is floor; anything taller is a
// wall; anything entirely over your head is a ceiling and leaves you alone.

import * as THREE from "three";
import type { Footing } from "./footing";

export interface Solid {
  /** world -> box space */
  inv: THREE.Matrix4;
  /** box space -> world */
  mat: THREE.Matrix4;
  /** half extents in box space */
  hx: number;
  hy: number;
  hz: number;
  /** what your boots hit when you stand on it */
  footing: Footing;
  /** world centre and the radius of its footprint (for the broad phase) */
  cx: number;
  cz: number;
  rad: number;
}

/** How high a step you take without jumping (a stair, a porch, a sill). */
export const STEP = 0.36;
/** How tall the body is that has to fit (feet to head). */
const BODY = 1.7;
const CELL = 8;
const grid = new Map<number, Solid[]>();
export const solids: Solid[] = [];
const key = (ix: number, iz: number) => (ix + 1000) * 4096 + (iz + 1000);

const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _p = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/**
 * A solid box w×h×d at (x, y, z) in `parent`'s frame (rotated by `rot`, XYZ
 * radians), invisible. The parent must already sit where it will stay: its
 * world matrix is read now. Returns the solid.
 */
export function addSolid(
  parent: THREE.Object3D | null,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  opts: { rot?: [number, number, number]; footing?: Footing } = {},
): Solid {
  const local = new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(...(opts.rot ?? [0, 0, 0]))), new THREE.Vector3(1, 1, 1));
  let world = local;
  if (parent) {
    parent.updateWorldMatrix(true, false);
    world = new THREE.Matrix4().multiplyMatrices(parent.matrixWorld, local);
  }
  // pull the scale out into the half extents so the matrix is rigid
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  world.decompose(pos, quat, scl);
  const mat = new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1));
  const s: Solid = {
    mat,
    inv: mat.clone().invert(),
    hx: (w / 2) * Math.abs(scl.x),
    hy: (h / 2) * Math.abs(scl.y),
    hz: (d / 2) * Math.abs(scl.z),
    footing: opts.footing ?? "wood",
    cx: pos.x,
    cz: pos.z,
    rad: 0,
  };
  s.rad = Math.hypot(s.hx, s.hy, s.hz);
  solids.push(s);
  const r = s.rad + 1;
  for (let ix = Math.floor((s.cx - r) / CELL); ix <= Math.floor((s.cx + r) / CELL); ix++)
    for (let iz = Math.floor((s.cz - r) / CELL); iz <= Math.floor((s.cz + r) / CELL); iz++) {
      const k = key(ix, iz);
      const l = grid.get(k);
      if (l) l.push(s);
      else grid.set(k, [s]);
    }
  return s;
}

function near(x: number, z: number): Solid[] | undefined {
  return grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
}

/**
 * Where a vertical line through (x, z) passes through the box: [bottom, top]
 * in world y, or null if it misses. Exact for any rotation.
 */
function column(s: Solid, x: number, z: number): [number, number] | null {
  _o.set(x, 0, z).applyMatrix4(s.inv);
  _d.set(0, 1, 0).transformDirection(s.inv);
  let t0 = -Infinity;
  let t1 = Infinity;
  const slab = (o: number, d: number, h: number) => {
    if (Math.abs(d) < 1e-9) {
      if (o < -h || o > h) t0 = Infinity;
      return;
    }
    let a = (-h - o) / d;
    let b = (h - o) / d;
    if (a > b) [a, b] = [b, a];
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
  };
  slab(_o.x, _d.x, s.hx);
  slab(_o.y, _d.y, s.hy);
  slab(_o.z, _d.z, s.hz);
  return t0 <= t1 ? [t0, t1] : null;
}

/**
 * The highest solid top under (x, z) that someone with feet at `feet` stands
 * on (it's at or below a step up from there), or -Infinity if none.
 */
export function solidTop(x: number, z: number, feet: number): number {
  const l = near(x, z);
  if (!l) return -Infinity;
  let best = -Infinity;
  for (const s of l) {
    if (Math.abs(x - s.cx) > s.rad || Math.abs(z - s.cz) > s.rad) continue;
    const c = column(s, x, z);
    if (!c) continue;
    if (c[1] <= feet + STEP && c[1] > best) best = c[1];
  }
  return best;
}

/** The solid you're standing on at (x, z, feet), if any (for footsteps). */
export function solidUnder(x: number, z: number, feet: number): Solid | null {
  const l = near(x, z);
  if (!l) return null;
  let best: Solid | null = null;
  let top = -Infinity;
  for (const s of l) {
    if (Math.abs(x - s.cx) > s.rad || Math.abs(z - s.cz) > s.rad) continue;
    const c = column(s, x, z);
    if (!c || c[1] > feet + 0.08 || c[1] < feet - 0.12) continue;
    if (c[1] > top) {
      top = c[1];
      best = s;
    }
  }
  return best;
}

/**
 * Push a body (radius r, feet at `feet`) out of every solid that stands
 * between its ankles and its head. Moves p.x / p.z only.
 */
export function pushOut(p: THREE.Vector3, r: number, feet: number) {
  const l = near(p.x, p.z);
  if (!l) return;
  for (const s of l) {
    if (Math.abs(p.x - s.cx) > s.rad + r || Math.abs(p.z - s.cz) > s.rad + r) continue;
    // into box space at chest height
    _p.set(p.x, feet + 0.9, p.z).applyMatrix4(s.inv);
    const ex = s.hx + r;
    const ez = s.hz + r;
    if (Math.abs(_p.x) >= ex || Math.abs(_p.z) >= ez) continue;
    // the box's own column, at the nearest point of it to us
    // (a hair inside its faces, or rounding can miss a thin wall altogether)
    const ix = s.hx * 0.98;
    const iz = s.hz * 0.98;
    const qx = THREE.MathUtils.clamp(_p.x, -ix, ix);
    const qz = THREE.MathUtils.clamp(_p.z, -iz, iz);
    _o.set(qx, _p.y, qz).applyMatrix4(s.mat);
    const c = column(s, _o.x, _o.z);
    if (!c) continue;
    if (c[1] <= feet + STEP) continue; // floor: walk onto it
    if (c[0] >= feet + BODY) continue; // overhead
    // out through the nearer side, in box space
    const px = ex - Math.abs(_p.x);
    const pz = ez - Math.abs(_p.z);
    if (px < pz) _p.x = Math.sign(_p.x || 1) * ex;
    else _p.z = Math.sign(_p.z || 1) * ez;
    _p.applyMatrix4(s.mat);
    p.x = _p.x;
    p.z = _p.z;
  }
}

/** Is (x, z), or anything within `pad` of it, under one of these solids? */
export function underSolid(x: number, z: number, pad = 0, only?: (s: Solid) => boolean): boolean {
  const l = near(x, z);
  if (!l) return false;
  for (const s of l) {
    if (only && !only(s)) continue;
    if (Math.abs(x - s.cx) > s.rad + pad || Math.abs(z - s.cz) > s.rad + pad) continue;
    if (column(s, x, z)) return true;
    if (pad > 0) for (const [dx, dz] of [[pad, 0], [-pad, 0], [0, pad], [0, -pad]]) if (column(s, x + dx, z + dz)) return true;
  }
  return false;
}

/** Remove every solid (a fresh world). */
/** Take one solid out again (a door slid open). */
export function removeSolid(s: Solid) {
  const i = solids.indexOf(s);
  if (i < 0) return;
  solids.splice(i, 1);
  for (const l of grid.values()) {
    const j = l.indexOf(s);
    if (j >= 0) l.splice(j, 1);
  }
}

export function clearSolids() {
  solids.length = 0;
  grid.clear();
}

/** debug: draw them */
export function solidsDebug(scene: THREE.Scene) {
  const mat = new THREE.MeshBasicMaterial({ color: 0x40ff80, wireframe: true });
  const geo = new THREE.BoxGeometry(1, 1, 1);
  for (const s of solids) {
    const m = new THREE.Mesh(geo, mat);
    _m.copy(s.mat).multiply(new THREE.Matrix4().makeScale(s.hx * 2, s.hy * 2, s.hz * 2));
    m.matrixAutoUpdate = false;
    m.matrix.copy(_m);
    scene.add(m);
  }
}
