// What each of them wears: the dressing that tells one kind of threat from
// another at a glance, at gameplay distance, on a phone.
//
//   Hollow   faded hospital layers, a torn gown with an uneven hem, the
//            wristband nobody cut off, the pale mask, the spear.
//   Runner   narrow, one sleeve torn away, barefoot, leaning into the run.
//   Brute    bulk, not ornament: scrap-plate shoulders, layered chest
//            plates, heavy boots, the pale mask.
//   Shaman   narrow, in dark robe layers and a hood; rift crystal grows out
//            of the shoulders, dull until it casts.
//   Warden   a mask of his own with the count carved into it, layered
//            armour scored with tallies, and the staff: the IV stand from
//            the bed he woke up in, a stone lashed to the top.
//   Changed  people, not Hollow: mended clothes, a satchel, a charm,
//            the crystal kept to one arm.
//
// And three that don't fight (yet): the Mimic, the Remnant, the Observer.
import * as THREE from "three";
import { Person } from "./people";
import { organ } from "./flesh";

const M = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
function put(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

/** An open tube with a ragged lower edge: a gown, a robe, a coat tail. */
function skirt(top: number, bottom: number, h: number, rag: number, seed: number, segs = 18, arc = Math.PI * 2) {
  const g = new THREE.CylinderGeometry(top, bottom, h, segs, 3, true, 0, arc);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < -h / 2 + 1e-3) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      p.setY(i, y + Math.abs(Math.sin(a * 3.7 + seed) * 0.6 + Math.sin(a * 9.3 + seed * 2.1) * 0.4) * rag);
    }
  }
  g.computeVertexNormals();
  return g;
}

/** Tally marks, four and a slash, drawn on a surface facing +z. */
function tallies(parent: THREE.Object3D, m: THREE.Material, x: number, y: number, z: number, groups: number, size = 0.04, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  for (let k = 0; k < groups; k++) {
    const ox = k * size * 1.6;
    for (let i = 0; i < 4; i++) put(g, new THREE.BoxGeometry(size * 0.09, size, size * 0.05), m, ox + i * size * 0.25, 0, 0);
    const s = put(g, new THREE.BoxGeometry(size * 0.08, size * 1.3, size * 0.05), m, ox + size * 0.37, 0, size * 0.03);
    s.rotation.z = 1.0;
  }
  parent.add(g);
  return g;
}

function wristband(p: Person, color = 0xe8e6dc) {
  const band = put(p.wristL, new THREE.CylinderGeometry(0.036, 0.036, 0.03, 14), M(color, { roughness: 0.6 }), 0, 0.035, 0);
  return band;
}

// ---------------------------------------------------------------- skin light
/** Branching lines painted on black: the Brute's cracks, the Shaman's veins.
 *  Used as an emissive map, so only the lines glow. */
function glowLines(seed: number, color: string, n: number, width: number) {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, S, S);
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.strokeStyle = color;
  g.shadowColor = color;
  g.lineCap = "round";
  const branch = (x: number, y: number, ang: number, w: number, depth: number) => {
    g.lineWidth = w;
    g.shadowBlur = w * 3;
    g.beginPath();
    g.moveTo(x, y);
    const steps = 10 + rnd() * 14;
    for (let i = 0; i < steps; i++) {
      ang += (rnd() - 0.5) * 0.9;
      x += Math.cos(ang) * 7;
      y += Math.sin(ang) * 7;
      g.lineTo(x, y);
      if (depth < 3 && rnd() < 0.12) branch(x, y, ang + (rnd() < 0.5 ? 1 : -1) * (0.5 + rnd() * 0.6), w * 0.6, depth + 1);
    }
    g.stroke();
  };
  for (let i = 0; i < n; i++) branch(rnd() * S, rnd() * S, rnd() * Math.PI * 2, width * (0.6 + rnd() * 0.8), 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let _cracks: THREE.Texture | null = null;
let _veins: THREE.Texture | null = null;
const cracks = () => (_cracks ??= glowLines(11, "#ff4a18", 30, 2.6));
const veins = () => (_veins ??= glowLines(5, "#46e4ff", 60, 2.2));

// ---------------------------------------------------------------- held postures
// Layered over every clip each frame (see Person.pose). Angles about the
// body's own axes: +x bends a spine forward / swings a hanging limb back,
// +z swings a hanging left limb outward (right limbs mirror with -z).

/** The Hollow: slumped, head hanging forward and to one side, knees soft. */
function slump(p: Person) {
  p.lower(0.05);
  p.bend("spine_02", "x", 0.22);
  p.bend("spine_03", "x", 0.2);
  p.bend("neck_01", "x", 0.12);
  p.bend("Head", "z", 0.22);
  for (const [s, k] of [["l", 1], ["r", -1]] as const) {
    p.bend(`thigh_${s}`, "x", -0.16);
    p.bend(`calf_${s}`, "x", 0.32);
    p.bend(`upperarm_${s}`, "x", -0.18);
    p.bend(`upperarm_${s}`, "z", k * 0.08);
  }
}
/** The Runner: bent low and forward, knees loaded, long arms hanging. */
function hunt(p: Person) {
  p.lower(0.16);
  p.bend("spine_01", "x", 0.25);
  p.bend("spine_02", "x", 0.3);
  p.bend("spine_03", "x", 0.22);
  p.bend("neck_01", "x", -0.42);
  p.bend("Head", "x", -0.18);
  for (const [s, k] of [["l", 1], ["r", -1]] as const) {
    p.bend(`thigh_${s}`, "x", -0.55);
    p.bend(`thigh_${s}`, "z", k * 0.08);
    p.bend(`calf_${s}`, "x", 0.85);
    p.bend(`upperarm_${s}`, "x", -0.55);
    p.bend(`upperarm_${s}`, "z", k * 0.14);
  }
}
/** The Brute: a wide, low stance, arms held out from the bulk. */
function heave(p: Person) {
  p.lower(0.1);
  p.bend("spine_02", "x", 0.18);
  p.bend("spine_03", "x", 0.16);
  p.bend("neck_01", "x", -0.28);
  for (const [s, k] of [["l", 1], ["r", -1]] as const) {
    p.bend(`thigh_${s}`, "x", -0.3);
    p.bend(`thigh_${s}`, "z", k * 0.16);
    p.bend(`calf_${s}`, "x", 0.5);
    p.bend(`upperarm_${s}`, "z", k * 0.38);
    p.bend(`upperarm_${s}`, "x", -0.2);
  }
}
/** The Shaman: upright and still, arms open from the sides. */
function open(p: Person) {
  p.bend("Head", "z", -0.12);
  for (const [s, k] of [["l", 1], ["r", -1]] as const) p.bend(`upperarm_${s}`, "z", k * 0.32);
}

/** Bandage wound round a limb: a few bands at slight angles. */
function wraps(parent: THREE.Object3D, r: number, from: number, to: number, along: "x" | "y", m: THREE.Material) {
  const n = Math.round(Math.abs(to - from) / 0.03);
  for (let i = 0; i < n; i++) {
    const t = from + ((to - from) * i) / Math.max(1, n - 1);
    const b = put(parent, new THREE.CylinderGeometry(r, r * 1.02, 0.034, 12, 1, true), m, along === "x" ? t : 0, along === "y" ? t : 0, 0);
    if (along === "x") b.rotation.z = Math.PI / 2;
    b.rotation.x += Math.sin(i * 2.7) * 0.18;
  }
}
/** Lank strands hanging from the back of the head. */
function strands(head: THREE.Object3D, n: number, len: number, color: number, key: string) {
  const m = M(color, { roughness: 0.7 });
  for (let i = 0; i < n; i++) {
    const a = (i / (n - 1) - 0.5) * 2.6;
    const x = Math.sin(a) * 0.1, z = Math.cos(a) * -0.07;
    const l = len * (0.7 + ((i * 37) % 10) / 25);
    put(head, organ(`${key}${i}`, [[x, 0.08, z], [x * 1.25, -0.05, z - 0.04], [x * 1.4 + Math.sin(i) * 0.03, -l, z - 0.03]], (t) => 0.012 * (1 - t * 0.7), { tub: 10, rad: 5, lump: 0.2 }), m);
  }
}
/** Twisted branches growing up and out from behind the mask. */
function twigCrown(head: THREE.Object3D, bark: THREE.Material = M(0x2a2420, { roughness: 1 })) {
  for (let i = 0; i < 9; i++) {
    const a = (i / 8 - 0.5) * 2.8;
    const bx = Math.sin(a) * 0.09, bz = -0.04 - Math.cos(a) * 0.03;
    const h = 0.22 + ((i * 7) % 5) * 0.04;
    const tx = Math.sin(a) * (0.16 + h * 0.5), ty = 0.12 + h, tz = bz - 0.06;
    put(head, organ(`twig${i}`, [[bx, 0.08, bz], [(bx + tx) / 2 + Math.sin(i * 3) * 0.03, (0.1 + ty) / 2, bz - 0.02], [tx, ty, tz]], (t) => 0.012 * (1 - t * 0.85), { tub: 10, rad: 5, lump: 0.35, freq: 9 }), bark);
    // a fork off each
    const fx = (bx + tx) * 0.6, fy = (0.1 + ty) * 0.6;
    put(head, organ(`twigf${i}`, [[fx, fy, bz - 0.03], [fx + Math.sign(tx || 1) * 0.06, fy + 0.07, bz - 0.06]], (t) => 0.007 * (1 - t * 0.8), { tub: 6, rad: 4, lump: 0.3 }), bark);
  }
}

/** The Shaman's focus: rift light held in the hand where the staff was. */
export function buildHandOrb() {
  const g = new THREE.Group();
  const orbMat = new THREE.MeshStandardMaterial({ color: 0x0a2a33, emissive: 0x3ec8e6, emissiveIntensity: 1.3, roughness: 0.2 });
  put(g, new THREE.IcosahedronGeometry(0.06, 1), orbMat, 0, 0, 0.06);
  for (let i = 0; i < 4; i++) {
    const c = put(g, new THREE.OctahedronGeometry(0.022, 0), orbMat, Math.sin(i * 1.6) * 0.07, Math.cos(i * 1.6) * 0.07, 0.06);
    c.scale.y = 2;
  }
  return { group: g, orbMat };
}

const GOWNS = [0xc4c6c0, 0xb8bcb6, 0xc0bfb6, 0xb4b8b8];

export type Role = "hollow" | "runner" | "brute" | "shaman" | "warden";

/** The body options each kind starts from (passed to Person). */
export function roleShape(role: Role | undefined) {
  switch (role) {
    case "hollow":
      return { top: GOWNS[Math.floor(Math.random() * GOWNS.length)], sleeves: false, width: 0.86 + Math.random() * 0.05, shoes: 0x6a5a52, boots: false, pants: 0x8a7a70 };
    case "runner":
      return { top: -1, sleeves: false, width: 0.78, shoes: 0x7a4a40, boots: false, pants: -1 };
    case "brute":
      return { width: 1.42, boots: true, shoes: 0x2a2622, sleeves: true, top: 0x2c2a28, pants: 0x5a5040 };
    case "shaman":
      return { width: 0.82, sleeves: true, boots: false, height: 1.06, top: 0x26303a };
    case "warden":
      return { width: 1.14, boots: true, sleeves: true };
    default:
      return {};
  }
}

/** A steel plate, bevelled by a second, slightly smaller box on top. */
function plate(parent: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
  const g = put(parent, new THREE.BoxGeometry(w, h, d), m, x, y, z);
  put(g, new THREE.BoxGeometry(w * 0.86, h * 0.86, d * 0.5), m, 0, 0, d * 0.5);
  return g;
}

/** Dress a Hollow-family body for its role. Returns the material that
 *  should flare on an attack tell (the Shaman's veins), if any. */
export function dress(p: Person, role: Role | undefined, cloth: number): THREE.MeshStandardMaterial | undefined {
  const seed = Math.random() * 10;
  const bandage = M(0x9a9282, { side: THREE.DoubleSide, roughness: 1 });
  switch (role) {
    case "hollow": {
      // the hospital gown, knee length, stained and torn at the hem;
      // bandages where they were treated; the wristband
      wristband(p);
      p.pose = slump;
      p.boneScale = { lowerarm_l: 1.08, lowerarm_r: 1.08 };
      const gown = M(new THREE.Color(cloth).multiplyScalar(0.95).getHex(), { side: THREE.DoubleSide, roughness: 1 });
      put(p.hips, skirt(0.17, 0.23, 0.52, 0.12, seed, 18), gown, 0, -0.2, 0);
      // the ties down the back
      for (let i = 0; i < 3; i++) put(p.torso, new THREE.BoxGeometry(0.05, 0.012, 0.02), bandage, 0, 0.42 - i * 0.12, -0.16);
      wraps(p.limb(Math.random() < 0.5 ? "lowerarm_r" : "lowerarm_l"), 0.04, 0.03, 0.16, "x", bandage);
      wraps(p.limb("calf_l"), 0.056, -0.2, -0.32, "y", bandage);
      return;
    }
    case "runner": {
      // stripped and raw: lean, long-armed, a dark rag at the hips
      p.pose = hunt;
      p.boneScale = { upperarm_l: 1.1, upperarm_r: 1.1, lowerarm_l: 1.22, lowerarm_r: 1.22, hand_l: 1.1, hand_r: 1.1, thigh_l: 1.05, thigh_r: 1.05 };
      const rag = M(0x4a1614, { side: THREE.DoubleSide, roughness: 1 });
      put(p.hips, skirt(0.16, 0.19, 0.24, 0.18, seed, 14), rag, 0, -0.06, 0);
      wraps(p.limb("lowerarm_l"), 0.04, 0.04, 0.12, "x", bandage);
      return;
    }
    case "brute": {
      // a living tank: plate over a dark suit, a medic's red-banded patch on the chest
      p.pose = heave;
      p.boneScale = { spine_03: 1.12, Head: 0.92, upperarm_l: 1.24, upperarm_r: 1.24, lowerarm_l: 1.08, lowerarm_r: 1.08, hand_l: 1.3, hand_r: 1.3, thigh_l: 1.08, thigh_r: 1.08 };
      const steel = M(0x8a8c8a, { metalness: 0.5, roughness: 0.6 });
      const dark = M(0x4a4a48, { metalness: 0.45, roughness: 0.65 });
      const red = M(0xa01418, { roughness: 0.6 });
      const white = M(0xd8d4cc, { roughness: 0.6 });
      const chest = plate(p.torso, 0.4, 0.34, 0.05, steel, 0, 0.38, 0.16);
      chest.rotation.x = -0.08;
      put(chest, new THREE.BoxGeometry(0.16, 0.16, 0.01), white, 0, 0.02, 0.05);
      put(chest, new THREE.BoxGeometry(0.15, 0.03, 0.012), red, 0, 0.055, 0.058);
      put(chest, new THREE.BoxGeometry(0.15, 0.03, 0.012), red, 0, -0.015, 0.058);
      plate(p.torso, 0.4, 0.36, 0.05, dark, 0, 0.36, -0.16).rotation.y = Math.PI;
      // abdomen bands
      for (let i = 0; i < 2; i++) put(p.torso, new THREE.BoxGeometry(0.36 - i * 0.02, 0.07, 0.34), dark, 0, 0.16 - i * 0.075, 0);
      // pauldrons: big and layered
      for (const x of [-1, 1])
        for (let i = 0; i < 3; i++) {
          const s = put(p.torso, new THREE.SphereGeometry(0.12 - i * 0.015, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), i % 2 ? dark : steel, x * (0.22 + i * 0.025), 0.53 - i * 0.06, 0);
          s.scale.set(1.1, 0.55, 1.05);
          s.rotation.z = x * (0.35 + i * 0.2);
        }
      // bracers, knee guards, greaves
      for (const [s, k] of [["l", 1], ["r", -1]] as const) {
        const fa = p.limb(`lowerarm_${s}`);
        put(fa, new THREE.CylinderGeometry(0.07, 0.062, 0.17, 12), dark, k * 0.13, 0, 0).rotation.z = Math.PI / 2;
        const calf = p.limb(`calf_${s}`);
        plate(calf, 0.12, 0.12, 0.04, steel, 0, 0.0, 0.08);
        put(calf, new THREE.CylinderGeometry(0.075, 0.068, 0.26, 12), dark, 0, -0.22, 0.0);
        const th = p.limb(`thigh_${s}`);
        plate(th, 0.14, 0.18, 0.035, dark, 0, -0.16, 0.09);
      }
      // a belt of pouches
      put(p.hips, new THREE.TorusGeometry(0.2, 0.03, 6, 22), dark, 0, 0.02, 0).rotation.x = Math.PI / 2;
      for (const a of [-0.9, -0.3, 0.3, 0.9]) put(p.hips, new THREE.BoxGeometry(0.07, 0.08, 0.04), M(0x3a3226), Math.sin(a) * 0.2, -0.01, Math.cos(a) * 0.2);
      return;
    }
    case "shaman": {
      p.pose = open;
      p.boneScale = { lowerarm_l: 1.12, lowerarm_r: 1.12, hand_l: 1.2, hand_r: 1.2 };
      // the veins carry the rift light; they flare when it casts
      const tell = new THREE.MeshStandardMaterial({ emissiveIntensity: 0.2 });
      p.skinFx(veins(), 0.9, 0x8a9098);
      p.glowFrom = { m: tell, base: 0.7, gain: 0.9 };
      // a long robe-coat in cold blue-grey, the hem torn into strips
      const coat = M(0x2a3644, { side: THREE.DoubleSide, roughness: 1 });
      const under = M(0x1a2028, { side: THREE.DoubleSide, roughness: 1 });
      const glow = new THREE.MeshStandardMaterial({ color: 0x0a3040, emissive: 0x46e4ff, emissiveIntensity: 1.2, roughness: 0.4 });
      put(p.hips, skirt(0.19, 0.36, 0.86, 0.3, seed, 26), under, 0, -0.36, 0);
      put(p.hips, skirt(0.2, 0.34, 0.8, 0.28, seed + 4, 22), coat, 0, -0.34, 0.005).rotation.y = 0.6;
      put(p.torso, skirt(0.13, 0.27, 0.26, 0.12, seed + 2, 18), coat, 0, 0.52, -0.01);
      put(p.hips, new THREE.TorusGeometry(0.17, 0.02, 6, 22), under, 0, 0.04, 0).rotation.x = Math.PI / 2;
      // rift energy running down the front of the robe
      for (const x of [-1, 1]) put(p.torso, new THREE.BoxGeometry(0.012, 0.36, 0.01), glow, x * 0.06, 0.34, 0.165);
      twigCrown(p.head, glow);
      return tell;
    }
    case "warden": {
      const plate = M(0x2a2326, { metalness: 0.6, roughness: 0.5 });
      const plate2 = M(0x3a3134, { metalness: 0.55, roughness: 0.55 });
      const bone = M(0xd8cfba, { roughness: 0.65 });
      const scratch = M(0xbfb39a, { roughness: 0.7 });
      // layered pauldrons, three deep
      for (const x of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const s = put(p.torso, new THREE.SphereGeometry(0.15 - i * 0.02, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), i % 2 ? plate2 : plate, x * (0.24 + i * 0.025), 0.53 - i * 0.065, 0);
          s.scale.set(1.15, 0.5, 1.05);
          s.rotation.z = x * (0.35 + i * 0.2);
        }
      }
      // chest plate, scored with the count
      const chest = put(p.torso, new THREE.BoxGeometry(0.36, 0.3, 0.05), plate, 0, 0.36, 0.14);
      chest.rotation.x = -0.1;
      tallies(p.torso, scratch, -0.13, 0.43, 0.168, 3, 0.05);
      tallies(p.torso, scratch, -0.13, 0.35, 0.16, 3, 0.05);
      tallies(p.torso, scratch, -0.13, 0.27, 0.152, 2, 0.05);
      put(p.torso, new THREE.BoxGeometry(0.34, 0.28, 0.04), plate2, 0, 0.36, -0.15);
      // tassets: plates hanging from the belt
      for (const [x, z, ry] of [[-0.12, 0.13, 0.15], [0.12, 0.13, -0.15], [-0.19, 0.0, Math.PI / 2], [0.19, 0.0, -Math.PI / 2]] as const) {
        const t = put(p.hips, new THREE.BoxGeometry(0.15, 0.24, 0.025), plate2, x, -0.12, z);
        t.rotation.set(0.12, ry, 0);
      }
      // a crown of bone, ornament the Brute doesn't have
      for (let i = 0; i < 5; i++) {
        const a = (i - 2) * 0.35;
        const spike = put(p.head, new THREE.ConeGeometry(0.026, 0.2, 8), bone, Math.sin(a) * 0.1, 0.15, Math.cos(a) * 0.03 - 0.06);
        spike.rotation.z = -a * 0.6;
      }
      // a red tabard, front and back, torn at the hem
      const red = M(0x5e1216, { side: THREE.DoubleSide, roughness: 0.95 });
      for (const z of [0.15, -0.15]) {
        const t = put(p.hips, skirt(0.09, 0.12, 0.62, 0.16, seed + z, 10), red, 0, -0.28, z);
        t.scale.z = 0.25;
      }
      for (const x of [-1, 1]) put(p.torso, new THREE.BoxGeometry(0.06, 0.012, 0.3), red, x * 0.28, 0.5, 0).rotation.z = x * 0.5;
      wristband(p, 0xd8d4c4);
      return;
    }
  }
  return;
}

/** The Warden's own mask: bigger and squarer than the Hollow's, the count
 *  carved across the brow and down one cheek, a crack through the other. */
export function wardenMarks(mask: THREE.Object3D) {
  mask.scale.multiplyScalar(1.12);
  const cut = M(0x2a2220, { roughness: 0.9 });
  tallies(mask, cut, -0.052, 0.07, 0.155, 2, 0.032);
  const cheek = tallies(mask, cut, 0.03, -0.05, 0.15, 1, 0.026);
  cheek.rotation.y = -0.3;
  const crack = put(mask, new THREE.BoxGeometry(0.006, 0.11, 0.004), cut, -0.05, -0.06, 0.15);
  crack.rotation.z = -0.4;
}

/** The Warden's staff: the drip stand from the bed he woke in. Hooks at the
 *  top, a stone lashed under them, five castor legs worn to stumps, the
 *  count scratched all the way down. */
export function buildIVStaff() {
  const g = new THREE.Group();
  const steel = M(0x8a8c8e, { metalness: 0.85, roughness: 0.35 });
  const rustM = M(0x5a4232, { metalness: 0.4, roughness: 0.8 });
  const pole = put(g, new THREE.CylinderGeometry(0.022, 0.026, 2.3, 10), steel, 0, 0.35, 0);
  pole.rotation.z = 0.02;
  // the hook crown
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const arm = put(g, new THREE.CylinderGeometry(0.008, 0.008, 0.2, 6), steel, Math.cos(a) * 0.08, 1.5, Math.sin(a) * 0.08);
    arm.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2);
    const hook = put(g, new THREE.TorusGeometry(0.025, 0.006, 6, 10, Math.PI * 1.3), steel, Math.cos(a) * 0.16, 1.53, Math.sin(a) * 0.16);
    hook.rotation.y = -a;
  }
  // a stone lashed on below the hooks: what he hits with
  const stone = new THREE.DodecahedronGeometry(0.2, 1);
  const sp = stone.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sp.count; i++) sp.setY(i, sp.getY(i) * 1.35);
  stone.computeVertexNormals();
  const st = put(g, stone, M(0x4a4648, { roughness: 0.95, emissive: 0x3a0008, emissiveIntensity: 0.4 }), 0, 1.22, 0);
  st.scale.setScalar(0.62);
  const rope = M(0x6a5a44, { roughness: 1 });
  for (const y of [1.08, 1.22, 1.36]) {
    const r = put(g, new THREE.TorusGeometry(0.045, 0.01, 6, 14), rope, 0, 1.22 + (y - 1.22) * 0.6, 0);
    r.rotation.x = Math.PI / 2;
  }
  // the base: five legs, castors long gone
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leg = put(g, new THREE.CylinderGeometry(0.012, 0.014, 0.26, 6), rustM, Math.cos(a) * 0.1, -0.8, Math.sin(a) * 0.1);
    leg.rotation.set(Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25);
  }
  // the count, all the way down
  const nick = M(0x2a2a2a);
  for (let i = 0; i < 26; i++) {
    const n = put(g, new THREE.BoxGeometry(0.05, 0.006, 0.006), nick, 0, -0.55 + i * 0.055, 0.018);
    n.rotation.y = (i % 5 === 4 ? 0.6 : 0) + 0.1;
  }
  g.rotation.x = Math.PI / 2;
  g.position.z = 0.15;
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  return g;
}

/** The Changed: mended, carrying their own things. */
export function dressChanged(p: Person, cloth: number) {
  const patch = [0x6a5a48, 0x4a5258, 0x7a6a50];
  const pm = patch.map((c) => M(c, { roughness: 1 }));
  put(p.torso, new THREE.BoxGeometry(0.08, 0.07, 0.01), pm[0], -0.08, 0.32, 0.145).rotation.z = 0.1;
  put(p.torso, new THREE.BoxGeometry(0.06, 0.09, 0.01), pm[1], 0.12, 0.2, 0.14).rotation.z = -0.15;
  put(p.hips, new THREE.BoxGeometry(0.07, 0.06, 0.01), pm[2], 0.1, -0.2, 0.12);
  // stitching across one patch
  const thread = M(0xd8d0b8);
  for (let i = 0; i < 4; i++) put(p.torso, new THREE.BoxGeometry(0.003, 0.018, 0.012), thread, -0.11 + i * 0.02, 0.355, 0.15);
  // a satchel on a strap, worn across
  const leather = M(new THREE.Color(cloth).lerp(new THREE.Color(0x5a4030), 0.7).getHex(), { roughness: 0.8 });
  const strap = put(p.torso, new THREE.BoxGeometry(0.035, 0.6, 0.012), leather, 0, 0.3, 0.15);
  strap.rotation.z = 0.75;
  const back = put(p.torso, new THREE.BoxGeometry(0.035, 0.6, 0.012), leather, 0, 0.3, -0.15);
  back.rotation.z = -0.75;
  put(p.hips, new THREE.BoxGeometry(0.2, 0.16, 0.07), leather, -0.22, -0.04, 0.02).rotation.y = 0.3;
  // a charm at the wrist: something from home
  const charm = put(p.wristL, new THREE.TorusGeometry(0.038, 0.006, 6, 16), M(0xb08a3a, { metalness: 0.7, roughness: 0.4 }), 0, 0.05, 0);
  charm.rotation.x = Math.PI / 2;
}

// ------------------------------------------------------------------ new threats (art only for now)

let _stripes: THREE.CanvasTexture | null = null;
function stripes() {
  if (_stripes) return _stripes;
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 64;
  const x = c.getContext("2d")!;
  for (let y = 0; y < 64; y++) {
    const v = (y % 8 < 5 ? 150 : 40) + ((y * 37) % 23);
    x.fillStyle = `rgb(${v},${v},${v})`;
    x.fillRect(0, y, 4, 1);
  }
  _stripes = new THREE.CanvasTexture(c);
  _stripes.wrapS = _stripes.wrapT = THREE.RepeatWrapping;
  _stripes.repeat.set(1, 6);
  return _stripes;
}

/** Turn any body into a Remnant: you, from an earlier cycle, in cyan glass
 *  with its edges a little out of register. */
export function remnantOf(p: Person) {
  const glass = new THREE.MeshStandardMaterial({ color: 0x6fd6e0, emissive: 0x2a9fb0, emissiveIntensity: 0.9, transparent: true, opacity: 0.55, alphaMap: stripes(), depthWrite: false, roughness: 0.3 });
  const apply = () => {
    p.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.material = glass;
        m.castShadow = false;
      }
    });
  };
  p.whenReady(apply);
  return p;
}

/** The Observer: a tall still figure in a dark hood and a long coat, the face
 *  pale. It never comes closer. */
export function buildObserver() {
  const p = new Person({ sex: "m", skin: 0, tint: 0xd8d4cc, hair: "", hairColor: 0, top: 0x1a1a1c, sleeves: true, pants: 0x141416, shoes: 0x1a1612, boots: true, jacket: 0x2a2622, width: 0.9, height: 1.14 });
  // a long coat, dark over a worn brown, and a hood over a white mask
  const coat = M(0x2a2622, { side: THREE.DoubleSide, roughness: 0.95 });
  const brown = M(0x5a4a3a, { side: THREE.DoubleSide, roughness: 0.95 });
  put(p.hips, skirt(0.2, 0.34, 0.9, 0.1, 2.2, 22), coat, 0, -0.4, 0);
  const lap = put(p.hips, skirt(0.21, 0.35, 0.86, 0.12, 5.4, 22, Math.PI * 0.6), brown, 0, -0.38, 0);
  lap.rotation.y = Math.PI / 2 + 0.2;
  put(p.torso, skirt(0.13, 0.27, 0.3, 0.06, 4.1, 20), coat, 0, 0.52, -0.01).scale.z = 0.85;
  const hood = put(p.head, new THREE.SphereGeometry(0.17, 22, 14, Math.PI * 0.62, Math.PI * 1.76, 0, Math.PI * 0.78), coat, 0, 0.03, -0.01);
  hood.scale.set(1.12, 1.25, 1.3);
  const white = M(0xe6e2da, { roughness: 0.45 });
  put(p.head, new THREE.SphereGeometry(1, 22, 16), white, 0, -0.01, 0.055).scale.set(0.1, 0.135, 0.075);
  const slit = new THREE.MeshBasicMaterial({ color: 0x050505 });
  for (const x of [-1, 1]) {
    const e = put(p.head, new THREE.BoxGeometry(0.04, 0.008, 0.01), slit, x * 0.036, 0.02, 0.125);
    e.rotation.z = x * -0.25;
  }
  for (let i = 0; i < 3; i++) put(p.head, new THREE.BoxGeometry(0.004, 0.05, 0.01), slit, (i - 1) * 0.018, -0.07, 0.115);
  p.customEyes = true;
  p.eyes = new THREE.MeshStandardMaterial();
  return p;
}

/** The Warden's blade: a long, heavy cleaver, chipped, its grip bound. */
export function buildWardenBlade() {
  const g = new THREE.Group();
  const steel = M(0x8a8c8e, { metalness: 0.55, roughness: 0.45 });
  const edge = M(0xc8cacc, { metalness: 0.6, roughness: 0.25 });
  const wrap = M(0x3a2018, { roughness: 0.9 });
  put(g, new THREE.CylinderGeometry(0.024, 0.028, 0.3, 10), wrap, 0, -0.02, 0);
  put(g, new THREE.BoxGeometry(0.14, 0.03, 0.05), steel, 0, 0.14, 0);
  const shape = new THREE.Shape();
  shape.moveTo(-0.04, 0);
  shape.lineTo(-0.035, 0.78);
  shape.lineTo(0.04, 0.9);
  shape.lineTo(0.08, 0.82);
  shape.lineTo(0.075, 0.45);
  shape.lineTo(0.09, 0.38);
  shape.lineTo(0.06, 0.32);
  shape.lineTo(0.04, 0);
  const blade = put(g, new THREE.ExtrudeGeometry(shape, { depth: 0.014, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.004, bevelSegments: 1 }), steel, 0, 0.15, -0.007);
  blade.rotation.y = Math.PI / 2;
  const e = put(g, new THREE.BoxGeometry(0.006, 0.8, 0.008), edge, 0, 0.56, 0.065);
  e.rotation.x = 0.03;
  g.rotation.x = Math.PI / 2;
  g.position.z = 0.04;
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  return g;
}
