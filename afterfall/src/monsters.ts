// What the rift makes of a body.
//
// The Hollow are patients partway through turning; each kind is further
// along. The mask stays on: it's the last thing they chose.
//
//   Hollow  early. Growths push out under the gown at the shoulder and
//           throat; the jaw has split and come down below the mask, teeth
//           showing; the left hand has grown long bone fingers.
//   Runner  further. The skin has gone off the back: spine and ribs out in
//           the air. Both hands are claws now; it doesn't carry anything.
//   Brute   furthest. A mass has swallowed one shoulder and keeps growing;
//           the right arm has become the weapon, swollen to a club of meat
//           and bone. The scrap plates are sinking into it.
//   Shaman  the crystal tears its way out, flesh split round every shard.
//   Thing   was never human: one long body, ribbed and arched, eyeless,
//           the head split along its length into a jaw of needles, the
//           forelimbs long and ending in hooked blades.
//   Mimic   not a body at all: a shadow three metres tall that can wear a
//           voice. Long arms, a head too small, edges coming apart like smoke.
import * as THREE from "three";
import { Person } from "./people";
const PersonCtor = Person;
import type { Humanoid } from "./models";
import { add, boneMat, claw, cluster, fleshMat, organ, teeth } from "./flesh";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** The split jaw that hangs below the mask. */
function jaw(p: Person, drop: number, wide: number) {
  const g = new THREE.Group();
  g.position.set(0, -0.1, 0.07);
  p.head.add(g);
  const gum = fleshMat(0x6a2a2c, 0.3);
  add(g, organ(`jaw:${drop}:${wide}`, [[-wide, 0, 0.02], [0, -drop, 0.06], [wide, 0, 0.02]], (t) => 0.022 + Math.sin(t * Math.PI) * 0.018, { tub: 16, rad: 8, lump: 0.25 }), gum);
  teeth(g, V(-wide * 0.8, -drop * 0.35, 0.05), V(wide * 0.8, -drop * 0.35, 0.05), 7, 0.045, 1);
  // the cheek torn back on one side
  add(g, organ(`cheek:${wide}`, [[wide, 0.02, 0], [wide * 1.1, 0.05, -0.04], [wide * 0.9, 0.08, -0.08]], () => 0.014, { tub: 8, rad: 6, lump: 0.3 }), gum);
  return g;
}

function fingers(parent: THREE.Object3D, len: number, n = 3) {
  // the hand frame's y runs back up the forearm, so the claws grow along -y
  // from just past the palm, curling forward (+z)
  const b = boneMat(0xcfc3a8);
  for (let i = 0; i < n; i++) {
    const c = add(parent, claw(len, 0.45, 0.014), b, (i - (n - 1) / 2) * 0.022, -0.05, 0.02);
    c.rotation.z = (i - (n - 1) / 2) * 0.12;
  }
}

/** Vertebrae down the back, out of the skin. */
function spine(p: Person, from: number, to: number, n: number) {
  const b = boneMat();
  const raw = fleshMat(0x7a3a36, 0.3);
  add(p.torso, organ(`spinegash:${from}:${to}`, [[0, from, -0.13], [0, (from + to) / 2, -0.16], [0, to, -0.13]], (t) => 0.04 + Math.sin(t * Math.PI) * 0.02, { tub: 16, rad: 8, lump: 0.4 }), raw);
  for (let i = 0; i < n; i++) {
    const y = from + ((to - from) * i) / (n - 1);
    const v = add(p.torso, claw(0.07 + Math.sin((i / (n - 1)) * Math.PI) * 0.05, 0.25, 0.018), b, 0, y, -0.17);
    v.rotation.x = Math.PI / 2 + 0.5;
  }
}

/** Ribs out through one side. */
function ribs(p: Person, side: 1 | -1) {
  const b = boneMat();
  for (let i = 0; i < 4; i++) {
    const y = 0.42 - i * 0.07;
    const r = add(p.torso, organ(`rib:${i}`, [[0, 0, -0.12], [0.1, 0.0, -0.08], [0.15, -0.03, 0.03], [0.1, -0.05, 0.12]], () => 0.009, { tub: 12, rad: 5, lump: 0.1 }), b, 0, y, 0);
    r.scale.set(side * (1.35 - i * 0.05), 1.2, 1.25);
  }
  add(p.torso, organ(`ribgash`, [[0.12, 0.45, -0.05], [0.15, 0.32, 0.02], [0.12, 0.18, 0.06]], (t) => 0.03 + Math.sin(t * Math.PI) * 0.03, { tub: 12, rad: 8, lump: 0.45 }), fleshMat(0x6a2a28, 0.28)).scale.x = side;
}

export type Stage = "hollow" | "runner" | "brute" | "shaman";

/** Turn a dressed Hollow-kind body into its stage of the change. */
export function mutate(p: Person, stage: Stage) {
  // dead skin: the warmth gone out of it (the Brute and Shaman glow instead)
  if (stage === "hollow") p.pallor(0x3a3e3a, 0.4, 0x9a9e98);
  // the Runner's skin has gone raw: red, sinew showing
  if (stage === "runner") p.pallor(0x3a0c0a, 0.35, 0xc8806e);
  switch (stage) {
    case "hollow":
      fingers(p.wristL, 0.12);
      fingers(p.weapon, 0.12);
      return;
    case "runner":
      fingers(p.wristL, 0.12, 4);
      fingers(p.weapon, 0.12, 4);
      return;
    case "brute":
      return;
    case "shaman":
      fingers(p.wristL, 0.18, 4);
      return;
  }
}

/** The Brute's right arm, gone to a club of meat and bone (replaces the branch). */
export function fleshClub() {
  const g = new THREE.Group();
  add(g, organ("club", [[0, -0.15, 0], [0.02, 0.3, 0.01], [-0.02, 0.75, 0.03], [0, 1.05, 0]], (t) => 0.07 + Math.pow(t, 1.6) * 0.17 - (t > 0.93 ? (t - 0.93) * 2.5 : 0), { tub: 28, rad: 14, lump: 0.3, freq: 4 }), fleshMat(0x84605a));
  const b = boneMat();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, y = 0.45 + (i % 4) * 0.15;
    const r = 0.1 + y * 0.12;
    const s = add(g, claw(0.12 + (i % 3) * 0.05, 0.2, 0.022), b, Math.cos(a) * r, y, Math.sin(a) * r);
    s.lookAt(Math.cos(a) * 3, y + 0.6, Math.sin(a) * 3);
    s.rotateX(-Math.PI / 2);
  }
  // the plate it grew round
  const plate = add(g, new THREE.BoxGeometry(0.22, 0.2, 0.025), new THREE.MeshStandardMaterial({ color: 0x4a3e34, metalness: 0.5, roughness: 0.6 }), 0.14, 0.55, 0);
  plate.rotation.set(0.2, 0.4, 0.3);
  g.rotation.x = Math.PI / 2;
  g.position.z = 0.16;
  return g;
}

// ---------------------------------------------------------------- the Thing
// A hound the rift made: skinless, deep-chested and wasp-waisted, the ribs
// out through the flank, a ridge of spines, the jaw hanging open, two red
// eyes. Fills the Humanoid contract: legL/legR are the forelegs, armL/armR
// the hind legs, so the enemy code can trot it.
export function buildThingFlesh(): Humanoid {
  const raw = fleshMat(0x4a3a34, 0.42);
  const hide = fleshMat(0x2a2220, 0.55);
  const gum = fleshMat(0x5a1c1c, 0.28);
  const b = boneMat(0xd2c6ac);
  const eyes = new THREE.MeshStandardMaterial({ color: 0x221000, emissive: 0xff7a1a, emissiveIntensity: 3, roughness: 0.3 });
  const root = new THREE.Group();
  root.userData.noCull = true;
  const body = new THREE.Group();
  body.position.y = 0.72;
  root.add(body);
  // the trunk, tail end to shoulders: narrow loins, then the deep chest
  const prof = (t: number) => 0.05 + 0.1 * Math.min(1, t * 4) + Math.pow(Math.max(0, t - 0.35) / 0.65, 1.4) * 0.15 - Math.max(0, t - 0.9) * 1.2;
  add(body, organ("hound:trunk", [[0, 0.08, -0.62], [0, 0.1, -0.3], [0, 0.04, 0.05], [0, 0.02, 0.32], [0, 0.1, 0.48]], prof, { tub: 48, rad: 16, lump: 0.18, freq: 4, flat: 1.25 }), raw);
  // a darker hide still clinging in patches on the back
  add(body, organ("hound:hide", [[0, 0.2, -0.55], [0, 0.24, -0.2], [0, 0.26, 0.15], [0, 0.3, 0.42]], (t) => 0.06 + t * 0.06, { tub: 24, rad: 10, lump: 0.45, freq: 6, flat: 0.5 }), hide);
  // ribs out through both flanks
  for (const x of [-1, 1])
    for (let i = 0; i < 5; i++) {
      const z = 0.04 + i * 0.075;
      const r = add(body, organ(`hound:rib${i}`, [[0, 0.18, 0], [0.14, 0.08, 0.01], [0.17, -0.1, 0.02], [0.08, -0.24, 0.03]], () => 0.011, { tub: 12, rad: 5, lump: 0.08 }), b, 0, 0, z);
      r.scale.x = x * (1 + Math.sin((i / 4) * Math.PI) * 0.15);
    }
  // spines down the ridge, raked back
  const spike = boneMat(0x2e2622);
  for (let i = 0; i < 26; i++) {
    const t = (i % 13) / 12;
    const side = i < 13 ? 0 : i % 2 ? 1 : -1;
    const z = 0.5 - t * 1.0;
    const y = 0.28 + Math.sin(t * Math.PI) * 0.03 - t * 0.08 - Math.abs(side) * 0.06;
    const len = (0.14 + Math.pow(1 - t, 1.5) * 0.22) * (side ? 0.7 : 1);
    const s = add(body, claw(len, 0.35, 0.02), spike, side * 0.1 + Math.sin(i * 2.1) * 0.02, y, z);
    s.rotation.set(Math.PI - 1.15, 0, -side * 0.6);
  }
  // a mane of spines round the shoulders
  for (let i = 0; i < 10; i++) {
    const a = (i / 9 - 0.5) * 2.6;
    const s = add(body, claw(0.22 + (i % 3) * 0.05, 0.3, 0.018), spike, Math.sin(a) * 0.17, 0.18 + Math.cos(a) * 0.08, 0.4);
    s.rotation.set(Math.PI - 0.9, 0, -Math.sin(a) * 0.9);
  }
  // tail: a thin whip of muscle
  add(body, organ("hound:tail", [[0, 0.08, -0.6], [0, 0.02, -0.85], [0, -0.12, -1.05], [0, -0.3, -1.12]], (t) => 0.045 * (1 - t * 0.85), { tub: 16, rad: 8, lump: 0.2 }), raw);
  // neck and head, low and forward
  add(body, organ("hound:neck", [[0, 0.12, 0.42], [0, 0.1, 0.56], [0, 0.04, 0.66]], (t) => 0.13 - t * 0.03, { tub: 14, rad: 12, lump: 0.25 }), raw);
  const head = new THREE.Group();
  head.position.set(0, 0.03, 0.66);
  body.add(head);
  add(head, organ("hound:skull", [[0, 0.04, -0.04], [0, 0.06, 0.1], [0, 0.02, 0.26], [0, -0.01, 0.36]], (t) => 0.11 * (1 - t * 0.55), { tub: 20, rad: 14, lump: 0.14, flat: 0.85 }), raw);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.03, 0.02);
  jaw.rotation.x = 0.5;
  head.add(jaw);
  add(jaw, organ("hound:jaw", [[0, -0.02, 0], [0, -0.04, 0.16], [0, -0.03, 0.32]], (t) => 0.07 * (1 - t * 0.5), { tub: 16, rad: 10, lump: 0.15, flat: 0.6 }), raw);
  add(head, organ("hound:gums", [[0, -0.02, 0.04], [0, -0.03, 0.2], [0, -0.04, 0.33]], (t) => 0.06 * (1 - t * 0.45), { tub: 12, rad: 10, lump: 0.3, flat: 0.55 }), gum);
  for (const x of [-1, 1]) {
    teeth(head, V(x * 0.06, -0.03, 0.08), V(x * 0.03, -0.05, 0.34), 8, 0.06, -1);
    teeth(jaw, V(x * 0.05, -0.02, 0.06), V(x * 0.025, -0.03, 0.3), 7, 0.05, 1);
    // fangs
    add(head, claw(0.09, 0.15, 0.012), b, x * 0.035, -0.04, 0.33);
    // eyes, sunk in red
    add(head, new THREE.SphereGeometry(0.018, 10, 8), eyes, x * 0.075, 0.08, 0.16);
    // ears gone to swept-back spurs
    const ear = add(head, claw(0.16, 0.4, 0.016), spike, x * 0.07, 0.11, 0.02);
    ear.rotation.set(Math.PI - 0.6, 0, -x * 0.4);
  }
  // legs: straight forelegs, digitigrade hind legs, clawed paws
  const paw = (p: THREE.Group, x: number, y: number, z: number) => {
    add(p, new THREE.SphereGeometry(0.045, 10, 8), raw, x, y + 0.02, z).scale.set(1, 0.6, 1.3);
    for (let i = -1; i <= 1; i++) {
      const c = add(p, claw(0.07, 0.5, 0.01), b, x + i * 0.025, y + 0.02, z + 0.05);
      c.rotation.x = Math.PI / 2 + 0.3;
    }
  };
  const fore = (x: number) => {
    const p = new THREE.Group();
    p.position.set(x * 0.16, -0.02, 0.36);
    add(p, organ(`hound:fore${x}`, [[0, 0.06, 0], [x * 0.03, -0.22, 0.03], [x * 0.02, -0.46, 0.0], [x * 0.02, -0.66, 0.04]], (t) => 0.075 * (1 - t * 0.55), { tub: 20, rad: 10, lump: 0.22 }), raw);
    paw(p, x * 0.02, -0.7, 0.05);
    body.add(p);
    return p;
  };
  const hind = (x: number) => {
    const p = new THREE.Group();
    p.position.set(x * 0.13, 0.04, -0.48);
    add(p, organ(`hound:hind${x}`, [[0, 0.05, 0], [x * 0.03, -0.26, 0.14], [x * 0.03, -0.46, -0.12], [x * 0.03, -0.7, -0.06]], (t) => 0.1 * (1 - t * 0.65), { tub: 22, rad: 10, lump: 0.22 }), raw);
    paw(p, x * 0.03, -0.72, -0.04);
    body.add(p);
    return p;
  };
  const legL = fore(-1);
  const legR = fore(1);
  const armL = hind(-1);
  const armR = hind(1);
  const weapon = new THREE.Group();
  head.add(weapon);
  root.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  return { root, body, head, armL, armR, legL, legR, weapon, eyes, mats: [raw, hide] };
}

// ---------------------------------------------------------------- the Mimic
// The voice imitator: too tall, too thin, dark rags, a long white mask
// with nothing behind the eyes, and arms that reach past its knees,
// ending in claws.
export function buildMimic(): Person {
  const p = new PersonCtor({ sex: "m", skin: 0, tint: 0xd6d2ca, hair: "", hairColor: 0, top: 0x1c1c1e, sleeves: true, pants: 0x161618, shoes: 0x141414, boots: true, jacket: 0x18181a, width: 0.74, height: 1.16 });
  p.boneScale = { upperarm_l: 1.1, upperarm_r: 1.1, lowerarm_l: 1.2, lowerarm_r: 1.2, hand_l: 1.1, hand_r: 1.1, neck_01: 1.15 };
  p.pose = (q) => {
    q.bend("spine_02", "x", 0.2);
    q.bend("spine_03", "x", 0.22);
    q.bend("neck_01", "x", -0.15);
    q.bend("Head", "z", 0.18);
    for (const [s, k] of [["l", 1], ["r", -1]] as const) {
      q.bend(`upperarm_${s}`, "z", k * 0.2);
      q.bend(`upperarm_${s}`, "x", -0.15);
      q.bend(`calf_${s}`, "x", 0.15);
    }
  };
  p.pallor(0x8a8680, 0.4, 0xd6d2ca);
  // the mask: long, pale, the eyes two holes
  const white = new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.45 });
  add(p.head, new THREE.SphereGeometry(1, 24, 18), white, 0, 0.0, 0.05, [0.115, 0.165, 0.09]);
  const hole = new THREE.MeshBasicMaterial({ color: 0x050505 });
  for (const x of [-1, 1]) {
    const e = add(p.head, new THREE.SphereGeometry(1, 14, 10), hole, x * 0.045, 0.015, 0.128, [0.03, 0.05, 0.014]);
    e.rotation.z = x * 0.5;
  }
  p.eyes = new THREE.MeshStandardMaterial();
  p.customEyes = true;
  // rags: long strips from the shoulders and the waist
  // a long black coat to the shins, the collar turned up
  const coat = new THREE.MeshStandardMaterial({ color: 0x18181a, side: THREE.DoubleSide, roughness: 0.7 });
  add(p.hips, rags(0.19, 0.3, 0.86, 0.08, 3.1, 24), coat, 0, -0.38, 0);
  add(p.torso, new THREE.CylinderGeometry(0.1, 0.13, 0.14, 18, 1, true), coat, 0, 0.62, -0.01);
  // claws: long, dark, curved
  const nail = boneMat(0x2a2624);
  for (const w of [p.wristL, p.weapon])
    for (let i = 0; i < 4; i++) add(w, claw(0.16, 0.5, 0.012), nail, (i - 1.5) * 0.022, -0.05, 0.02).rotation.z = (i - 1.5) * 0.1;
  return p;
}

// ---------------------------------------------------------------- the Unspoken
// Activated by noise. Something tall, white and starved, with more arms
// than it should have and a long blank mask for a face.
export function buildUnspoken(): Person {
  const p = new PersonCtor({ sex: "m", skin: 0, tint: 0xe8e6e0, hair: "", hairColor: 0, top: -1, sleeves: false, pants: -1, shoes: 0xd8d4cc, boots: false, width: 0.64, height: 1.24 });
  p.pallor(0xbab6ae, 0.55, 0xe8e6e0);
  p.boneScale = { upperarm_l: 1.2, upperarm_r: 1.2, lowerarm_l: 1.5, lowerarm_r: 1.5, hand_l: 1.25, hand_r: 1.25, thigh_l: 1.12, thigh_r: 1.12, calf_l: 1.18, calf_r: 1.18, neck_01: 1.3 };
  p.pose = (q) => {
    q.lower(0.12);
    q.bend("spine_02", "x", 0.25);
    q.bend("spine_03", "x", 0.2);
    q.bend("neck_01", "x", -0.1);
    q.bend("Head", "z", 0.3);
    for (const [s, k] of [["l", 1], ["r", -1]] as const) {
      q.bend(`upperarm_${s}`, "z", k * 0.42);
      q.bend(`upperarm_${s}`, "x", -0.25);
      q.bend(`thigh_${s}`, "z", k * 0.1);
      q.bend(`thigh_${s}`, "x", -0.3);
      q.bend(`calf_${s}`, "x", 0.5);
    }
  };
  const skin = new THREE.MeshStandardMaterial({ color: 0xdedad2, roughness: 0.55 });
  const nail = boneMat(0xb8b2a6);
  // the second pair of arms, out of the ribs, thin as rods and longer than the first
  for (const x of [-1, 1]) {
    add(p.torso, organ(`unsp:arm${x}`, [[x * 0.14, 0.3, 0.02], [x * 0.4, 0.22, 0.1], [x * 0.58, -0.1, 0.18], [x * 0.62, -0.5, 0.22]], (t) => 0.032 * (1 - t * 0.5), { tub: 22, rad: 8, lump: 0.12 }), skin);
    for (let i = 0; i < 4; i++) {
      const c = add(p.torso, claw(0.2, 0.4, 0.01), nail, x * (0.6 + i * 0.02), -0.5, 0.22 + (i - 1.5) * 0.02);
      c.rotation.z = -x * (0.1 + i * 0.08);
    }
  }
  // ribs under the skin
  for (let i = 0; i < 4; i++) add(p.torso, organ(`unsp:rib${i}`, [[-0.13, 0, 0.09], [0, 0.015, 0.14], [0.13, 0, 0.09]], () => 0.008, { tub: 10, rad: 5, lump: 0.1 }), skin, 0, 0.44 - i * 0.06, 0);
  // the mask: long, blank, the eyes slanted slits
  const white = new THREE.MeshStandardMaterial({ color: 0xf0eee8, roughness: 0.4 });
  add(p.head, new THREE.SphereGeometry(1, 24, 18), white, 0, 0.03, 0.03, [0.11, 0.2, 0.11]);
  const slit = new THREE.MeshBasicMaterial({ color: 0x080808 });
  for (const x of [-1, 1]) add(p.head, new THREE.SphereGeometry(1, 12, 8), slit, x * 0.04, 0.03, 0.135, [0.03, 0.012, 0.01]).rotation.z = x * -0.4;
  p.customEyes = true;
  p.eyes = new THREE.MeshStandardMaterial();
  // long fingers on the first pair too
  for (const w of [p.wristL, p.weapon]) for (let i = 0; i < 4; i++) add(w, claw(0.18, 0.4, 0.01), nail, (i - 1.5) * 0.02, -0.05, 0.02).rotation.z = (i - 1.5) * 0.1;
  return p;
}

/** An open tube whose lower edge is torn into long hanging strips. */
function rags(top: number, bottom: number, h: number, depth: number, seed: number, segs: number) {
  const geo = new THREE.CylinderGeometry(top, bottom, h, segs, 6, true);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const k = (y + h / 2) / h; // 0 at the hem
    if (k < 0.5) {
      const a = Math.atan2(pos.getZ(i), pos.getX(i));
      const strip = Math.pow(Math.abs(Math.sin(a * segs * 0.5 + seed)), 3);
      pos.setY(i, y + (1 - strip) * depth * (1 - k * 2) * (0.6 + 0.4 * Math.sin(a * 3 + seed)));
    }
  }
  geo.computeVertexNormals();
  return geo;
}
