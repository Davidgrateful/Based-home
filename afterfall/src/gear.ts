// Kit: the things people carry. Clothes alone make a silhouette read as a
// mannequin; a strap across the chest, a bag on the hip, a radio clipped high
// make it read as a person with a job. Everything hangs off Person's torso and
// hips frames (y up from hip height, +z out of the chest), so it rides the
// skeleton without being skinned.

import * as THREE from "three";
import type { Person } from "./people";

const std = (color: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o });

function box(w: number, h: number, d: number, m: THREE.Material, r = 0.01) {
  const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2);
  // soften corners: push each vertex toward a rounded box
  if (r > 0) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const c = new THREE.Vector3(THREE.MathUtils.clamp(v.x, -hx, hx), THREE.MathUtils.clamp(v.y, -hy, hy), THREE.MathUtils.clamp(v.z, -hz, hz));
      const n = v.clone().sub(c);
      if (n.lengthSq() > 0) v.copy(c.add(n.normalize().multiplyScalar(r)));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
  }
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = true;
  return mesh;
}

/** The relaxed body's cross-section by height in the torso frame (measured
 *  off the rest pose): half width, front and back depth. */
function profile(y: number, f: boolean) {
  const M = [
    [-0.05, 0.167, 0.055, 0.108],
    [0.05, 0.149, 0.087, 0.129],
    [0.15, 0.141, 0.096, 0.099],
    [0.25, 0.127, 0.098, 0.089],
    [0.35, 0.154, 0.107, 0.129],
    [0.45, 0.16, 0.097, 0.12],
    [0.6, 0.07, 0.06, 0.07],
  ];
  const F = [
    [-0.05, 0.166, 0.062, 0.136],
    [0.05, 0.161, 0.074, 0.135],
    [0.15, 0.121, 0.086, 0.081],
    [0.25, 0.105, 0.101, 0.068],
    [0.35, 0.123, 0.118, 0.098],
    [0.45, 0.14, 0.067, 0.11],
    [0.58, 0.065, 0.055, 0.065],
  ];
  const T = f ? F : M;
  let i = 0;
  while (i < T.length - 2 && y > T[i + 1][0]) i++;
  const a = T[i], b = T[i + 1];
  const k = THREE.MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
  return { hw: a[1] + (b[1] - a[1]) * k, front: a[2] + (b[2] - a[2]) * k, back: a[3] + (b[3] - a[3]) * k };
}

/** Body measurements in the torso frame. */
function fit(p: Person) {
  const f = p.outfit.sex === "f";
  const w = p.outfit.width ?? 1;
  return {
    f,
    w,
    /** shoulder line, neck base */
    neckY: f ? 0.53 : 0.565,
    chestY: f ? 0.34 : 0.36,
    chestZ: (f ? 0.135 : 0.13) ,
    backZ: -0.15,
    halfW: (f ? 0.15 : 0.17) * w,
    hipX: (f ? 0.19 : 0.18) * w,
  };
}

/** A strap worn bandolier-style: over one shoulder, across the chest and
 *  back, down to the opposite hip. `side` 1 = over the right shoulder. */
export function crossStrap(p: Person, color: number, side: 1 | -1 = 1, width = 0.035) {
  const k = fit(p);
  const m = std(color, { roughness: 0.7 });
  const pts: THREE.Vector3[] = [];
  // a tilted loop: high point on the shoulder near the neck, low point on the far hip
  const N = 32;
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    const s = Math.sin(t); // +1 = shoulder side
    const c = Math.cos(t); // +1 = front
    const u = (s + 1) / 2; // 0 hip .. 1 shoulder
    const y = THREE.MathUtils.lerp(0.0, k.neckY - 0.005, u ** 1.15);
    const pr = profile(y, k.f);
    const top = u ** 6; // over the trapezius the loop pinches to the neck
    const half = THREE.MathUtils.lerp((pr.hw + 0.03) * k.w, 0.09, top);
    const z = c > 0 ? c * THREE.MathUtils.lerp(pr.front + 0.05, 0.075, top) : c * THREE.MathUtils.lerp(pr.back + 0.045, 0.08, top);
    pts.push(new THREE.Vector3(side * s * half, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  // a ribbon: each sample spreads across the body surface (tangent x outward)
  const S = 96;
  const verts: number[] = [];
  const idx: number[] = [];
  const out = new THREE.Vector3();
  const across = new THREE.Vector3();
  for (let i = 0; i <= S; i++) {
    const u = i / S;
    const c = curve.getPointAt(u % 1);
    const t = curve.getTangentAt(u % 1);
    out.set(c.x, 0, c.z).normalize();
    across.crossVectors(t, out).normalize();
    for (const e of [-1, 1]) verts.push(c.x + across.x * e * width / 2, c.y + across.y * e * width / 2, c.z + across.z * e * width / 2);
    if (i < S) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  m.side = THREE.DoubleSide;
  const strap = new THREE.Mesh(geo, m);
  strap.castShadow = true;
  p.torso.add(strap);
  return strap;
}

/** A bag on the hip. `cross` stitches a white cross on its flap (medic). */
export function hipBag(p: Person, color: number, side: 1 | -1 = -1, o: { cross?: boolean; size?: number } = {}) {
  const k = fit(p);
  const s = o.size ?? 1;
  const g = new THREE.Group();
  const leather = std(color, { roughness: 0.75 });
  const body = box(0.08 * s, 0.17 * s, 0.24 * s, leather, 0.02);
  g.add(body);
  const flap = box(0.088 * s, 0.07 * s, 0.245 * s, std(new THREE.Color(color).multiplyScalar(0.8).getHex(), { roughness: 0.7 }), 0.012);
  flap.position.y = 0.055 * s;
  g.add(flap);
  if (o.cross) {
    const white = std(0xe8e6e0, { roughness: 0.6 });
    const a = box(0.004, 0.022, 0.07, white, 0);
    const b = box(0.004, 0.07, 0.022, white, 0);
    a.position.set(0.046 * s, 0.01, 0);
    b.position.set(0.046 * s, 0.01, 0);
    g.add(a, b);
  }
  const buckle = box(0.01, 0.025, 0.03, std(0x8a8a86, { metalness: 0.7, roughness: 0.35 }), 0.003);
  buckle.position.set(0.048 * s, 0.03 * s, 0);
  g.add(buckle);
  g.position.set(side * (k.hipX + 0.045 * s), -0.06, 0.02);
  g.rotation.z = side * 0.06;
  p.hips.add(g);
  return g;
}

/** A shoulder radio clipped high on the chest, stub antenna up. */
export function radio(p: Person, side: 1 | -1 = -1) {
  const k = fit(p);
  const g = new THREE.Group();
  const dark = std(0x18191b, { roughness: 0.5 });
  g.add(box(0.05, 0.085, 0.028, dark, 0.008));
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, 0.06, 6), dark);
  ant.position.set(0.012, 0.07, 0);
  g.add(ant);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 4), new THREE.MeshStandardMaterial({ color: 0x40ff60, emissive: 0x30ff50, emissiveIntensity: 1.2 }));
  led.position.set(-0.012, 0.035, 0.015);
  g.add(led);
  g.position.set(side * 0.085, k.chestY + 0.11, k.chestZ + 0.03);
  g.rotation.x = -0.15;
  p.torso.add(g);
  return g;
}

/** A plastic ID card on a lanyard. */
export function badge(p: Person, cord = 0x23395c) {
  const k = fit(p);
  const g = new THREE.Group();
  const card = box(0.052, 0.074, 0.004, std(0xf2f2ee, { roughness: 0.3 }), 0.004);
  card.position.set(0.04, k.chestY - 0.02, k.chestZ + 0.04);
  card.rotation.x = -0.12;
  const photo = box(0.022, 0.026, 0.002, std(0x5a6a7a), 0);
  photo.position.set(0.032, k.chestY - 0.012, k.chestZ + 0.043);
  photo.rotation.x = -0.12;
  g.add(card, photo);
  // the cord: a V from behind the neck to the clip
  const m = std(cord, { roughness: 0.6 });
  for (const s of [-1, 1]) {
    const a = new THREE.Vector3(s * 0.06, k.neckY - 0.01, 0.02);
    const b = new THREE.Vector3(0.04 + s * 0.008, k.chestY + 0.02, k.chestZ + 0.04);
    const c = new THREE.Vector3((a.x + b.x) / 2 + s * 0.01, (a.y + b.y) / 2, k.chestZ + 0.045);
    const t = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, c, b), 10, 0.004, 4);
    g.add(new THREE.Mesh(t, m));
  }
  p.torso.add(g);
  return g;
}

/** A thick wrapped scarf: a ring at the throat and one end hanging. */
export function scarf(p: Person, color: number) {
  const k = fit(p);
  const m = std(color, { roughness: 1 });
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.026, 8, 20), m);
  ring.rotation.x = Math.PI / 2 - 0.3;
  ring.scale.set(1, 1, 0.9);
  ring.position.set(0, k.neckY - 0.025, 0.0);
  ring.castShadow = true;
  g.add(ring);
  const tail = box(0.065, 0.2, 0.02, m, 0.009);
  tail.position.set(0.05, k.neckY - 0.13, k.chestZ + 0.035);
  tail.rotation.set(-0.12, 0, 0.12);
  g.add(tail);
  p.torso.add(g);
  return g;
}

/** A rolled blanket strapped high across the back. */
export function bedroll(p: Person, color: number) {
  const k = fit(p);
  const g = new THREE.Group();
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.42, 14), std(color, { roughness: 1 }));
  roll.rotation.z = Math.PI / 2;
  roll.castShadow = true;
  g.add(roll);
  for (const s of [-1, 1]) {
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.008, 4, 16), std(0x3a2c20));
    tie.rotation.y = Math.PI / 2;
    tie.position.x = s * 0.14;
    g.add(tie);
  }
  g.position.set(0, k.chestY + 0.12, k.backZ - 0.07);
  p.torso.add(g);
  return g;
}

/** Small pouches on the belt line. */
export function pouches(p: Person, color: number, n = 2) {
  const k = fit(p);
  const m = std(color, { roughness: 0.8 });
  for (let i = 0; i < n; i++) {
    const s = i % 2 ? 1 : -1;
    const row = Math.floor(i / 2);
    const pouch = box(0.07, 0.08, 0.04, m, 0.012);
    const a = s * (0.55 + row * 0.5);
    pouch.position.set(Math.sin(a) * (k.hipX - 0.01), 0.07, Math.cos(a) * 0.13);
    pouch.rotation.y = a;
    p.hips.add(pouch);
  }
}

/** Thin-rimmed glasses. */
export function glasses(p: Person) {
  const m = std(0x1a1a1c, { metalness: 0.4, roughness: 0.4 });
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0035, 4, 16), m);
    rim.position.set(s * 0.034, 0, 0);
    rim.scale.y = 0.8;
    g.add(rim);
    const arm = box(0.003, 0.003, 0.1, m, 0);
    arm.position.set(s * 0.058, 0.004, -0.05);
    g.add(arm);
  }
  const bridge = box(0.022, 0.004, 0.004, m, 0);
  bridge.position.y = 0.006;
  g.add(bridge);
  g.position.set(0, -0.005, 0.105);
  p.head.add(g);
  return g;
}

/** A watch on the left wrist. */
export function watch(p: Person) {
  const g = new THREE.Group();
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.018, 14, 1, true), std(0x1d1d1d, { side: THREE.DoubleSide }));
  band.position.y = 0.06;
  g.add(band);
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.008, 14), std(0xc8c8c4, { metalness: 0.8, roughness: 0.3 }));
  face.rotation.x = Math.PI / 2;
  face.position.set(0, 0.06, 0.038);
  g.add(face);
  p.wristL.add(g);
  return g;
}

/** A narrow uniform tie. */
export function tie(p: Person, color: number) {
  const k = fit(p);
  const m = std(color, { roughness: 0.55 });
  const g = new THREE.Group();
  const knot = box(0.028, 0.026, 0.02, m, 0.006);
  knot.position.set(0, k.neckY - 0.03, k.chestZ - 0.005);
  const blade = box(0.05, 0.3, 0.008, m, 0.004);
  blade.position.set(0, k.neckY - 0.19, k.chestZ + 0.022);
  blade.rotation.x = -0.12;
  g.add(knot, blade);
  p.torso.add(g);
  return g;
}

// ---------------------------------------------------------------- the cast
// Who they are, in what they wear.

/** Flight medic Rhea Vance: navy jacket over a grey tee, med bag across her
 *  body, radio high on the chest, an ID she keeps turning face-in. */
export function dressRhea(p: Person) {
  crossStrap(p, 0x7a6a4c, 1);
  hipBag(p, 0x9a2c22, -1, { cross: true });
  radio(p, -1);
  badge(p);
  watch(p);
}

/** Captain Daniel Okafor: thirty years of white shirts and the same tie. */
export function dressOkafor(p: Person) {
  tie(p, 0x18203a);
  badge(p, 0x18203a);
  watch(p);
}

/** First Officer Dez Reyes: first black-site run, glasses, checks everything twice. */
export function dressDez(p: Person) {
  glasses(p);
  badge(p, 0x18203a);
  watch(p);
}

/** Ines: a long walk behind her and ahead. */
export function dressInes(p: Person) {
  scarf(p, 0x7a5a3e);
  crossStrap(p, 0x3a2a1e, -1, 0.03);
  hipBag(p, 0x5a4330, 1, { size: 0.9 });
  bedroll(p, 0x6b6452);
}

/** Teo: older, slower, carries everything close. */
export function dressTeo(p: Person) {
  scarf(p, 0x5c5850);
  pouches(p, 0x3e3226, 4);
}

/** The trader: everything for sale is somewhere on her. */
/** The trader: Dez, nine years on. Same glasses, same watch, the Meridian
 *  badge still clipped on under everything he's added since. */
export function dressTrader(p: Person) {
  glasses(p);
  watch(p);
  badge(p, 0x18203a);
  scarf(p, 0x8a4a2a);
  crossStrap(p, 0x3a2a1e, 1, 0.03);
  crossStrap(p, 0x2e2418, -1, 0.03);
  hipBag(p, 0x5a4330, -1);
  pouches(p, 0x4a3828, 4);
}

export const RHEA_OUTFIT = { sex: "f" as const, skin: 1, hair: "buns", hairColor: 0x74331f, top: 0x4a4d52, pants: 0x2a3140, shoes: 0x2a2420, boots: true, belt: 0x1a1a1a, jacket: 0x1f2d44, width: 0.92 };

/** Dress a figure if it's a real Person (the primitive fallback goes without). */
export function kit<T>(h: T, dress: (p: Person) => void): T {
  if ((h as { hips?: unknown }).hips instanceof THREE.Group) dress(h as unknown as Person);
  return h;
}
