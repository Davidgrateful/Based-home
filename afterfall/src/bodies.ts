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
function skirt(top: number, bottom: number, h: number, rag: number, seed: number, segs = 18) {
  const g = new THREE.CylinderGeometry(top, bottom, h, segs, 3, true);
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
/** The Runner: down on all fours, spine bowed, head up and searching. */
function crawl(p: Person) {
  p.lower(0.42);
  p.bend("spine_01", "x", 0.62);
  p.bend("spine_02", "x", 0.66);
  p.bend("spine_03", "x", 0.56);
  p.bend("neck_01", "x", -0.95);
  p.bend("Head", "x", -0.6);
  for (const [s, k] of [["l", 1], ["r", -1]] as const) {
    p.bend(`thigh_${s}`, "x", -1.25);
    p.bend(`thigh_${s}`, "z", k * 0.22);
    p.bend(`calf_${s}`, "x", 1.65);
    p.bend(`foot_${s}`, "x", -0.25);
    p.bend(`upperarm_${s}`, "x", -2.05);
    p.bend(`upperarm_${s}`, "z", k * 0.28);
    p.bend(`lowerarm_${s}`, "x", 0.5);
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
function twigCrown(head: THREE.Object3D) {
  const bark = M(0x2a2420, { roughness: 1 });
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

const GOWNS = [0x5e6660, 0x6a6e66, 0x5a6266, 0x707268];

export type Role = "hollow" | "runner" | "brute" | "shaman" | "warden";

/** The body options each kind starts from (passed to Person). */
export function roleShape(role: Role | undefined) {
  switch (role) {
    case "hollow":
      return { top: GOWNS[Math.floor(Math.random() * GOWNS.length)], sleeves: false, width: 0.84 + Math.random() * 0.05, shoes: 0x4a3c34, boots: false };
    case "runner":
      return { top: -1, sleeves: false, width: 0.8, shoes: 0x4a3c34, boots: false, pants: 0x4a4038 };
    case "brute":
      return { width: 1.42, boots: false, shoes: 0x3a2e28, sleeves: false, top: 0x3a3430, pants: 0x2a221e };
    case "shaman":
      return { width: 0.82, sleeves: true, boots: false, height: 1.06, top: 0x2c2626 };
    case "warden":
      return { width: 1.14, boots: true, sleeves: true };
    default:
      return {};
  }
}

/** Dress a Hollow-family body for its role. Returns the material that
 *  should flare on an attack tell (the Shaman's veins), if any. */
export function dress(p: Person, role: Role | undefined, cloth: number): THREE.MeshStandardMaterial | undefined {
  const seed = Math.random() * 10;
  const bandage = M(0x7c7262, { side: THREE.DoubleSide, roughness: 1 });
  switch (role) {
    case "hollow": {
      wristband(p);
      p.pose = slump;
      p.boneScale = { lowerarm_l: 1.1, lowerarm_r: 1.1 };
      // the shirt torn to a ragged hem below the waist, stained
      const shirt = M(new THREE.Color(cloth).multiplyScalar(0.85).getHex(), { side: THREE.DoubleSide, roughness: 1 });
      put(p.hips, skirt(0.165, 0.2, 0.24, 0.14, seed, 16), shirt, 0, -0.02, 0);
      // trouser legs shredded at the shin
      const pants = M(0x3a3a34, { side: THREE.DoubleSide, roughness: 1 });
      for (const s of ["l", "r"]) {
        const c = p.limb(`calf_${s}`);
        put(c, skirt(0.065, 0.075, 0.16, 0.1, seed + s.length, 12), pants, 0, -0.14, 0);
      }
      return;
    }
    case "runner": {
      wristband(p, 0xd8d4c4);
      p.pose = crawl;
      p.boneScale = { upperarm_l: 1.12, upperarm_r: 1.12, lowerarm_l: 1.2, lowerarm_r: 1.2, hand_l: 1.1, hand_r: 1.1 };
      // what's left of the clothes: a red rag at the hips, bandage on the limbs
      const rag = M(0x5a1e1c, { side: THREE.DoubleSide, roughness: 1 });
      const loin = put(p.hips, skirt(0.17, 0.2, 0.26, 0.2, seed, 14), rag, 0, -0.08, 0);
      loin.scale.z = 1.05;
      for (const [s, k] of [["l", 1], ["r", -1]] as const) {
        wraps(p.limb(`lowerarm_${s}`), 0.042, k * 0.05, k * 0.18, "x", bandage);
        wraps(p.limb(`calf_${s}`), 0.058, -0.24, -0.36, "y", bandage);
      }
      strands(p.head, 9, 0.32, 0x1a1612, "rstrand");
      return;
    }
    case "brute": {
      p.pose = heave;
      p.boneScale = { spine_03: 1.12, Head: 0.92, upperarm_l: 1.24, upperarm_r: 1.24, lowerarm_l: 1.08, lowerarm_r: 1.08, hand_l: 1.3, hand_r: 1.3, thigh_l: 1.08, thigh_r: 1.08 };
      p.skinFx(cracks(), 1.1, 0xd0c0b2);
      // a ragged shawl thrown over the shoulders, heavier on the left
      const shawl = M(0x6a645c, { side: THREE.DoubleSide, roughness: 1 });
      const sh = put(p.torso, skirt(0.12, 0.3, 0.3, 0.16, seed, 20), shawl, 0.03, 0.52, -0.01);
      sh.rotation.z = -0.18;
      sh.scale.z = 0.85;
      // the hood of it pulled up over the skull, the mask showing
      const hood = put(p.head, new THREE.SphereGeometry(0.16, 20, 12, Math.PI * 0.8, Math.PI * 1.4, 0, Math.PI * 0.66), shawl, 0, 0.0, -0.04);
      hood.scale.set(1.0, 1.05, 1.1);
      // a leather apron and straps
      const leather = M(0x3a2a20, { side: THREE.DoubleSide, roughness: 0.8 });
      const apron = put(p.torso, new THREE.PlaneGeometry(0.3, 0.42, 1, 4), leather, 0, 0.22, 0.17);
      apron.rotation.x = -0.12;
      put(p.torso, new THREE.BoxGeometry(0.04, 0.4, 0.36), leather, 0.1, 0.38, 0).rotation.z = 0.4;
      // wraps on the forearms and shins, torn cuffs
      for (const [s, k] of [["l", 1], ["r", -1]] as const) {
        wraps(p.limb(`lowerarm_${s}`), 0.06, k * 0.04, k * 0.2, "x", bandage);
        wraps(p.limb(`calf_${s}`), 0.072, -0.22, -0.36, "y", bandage);
        put(p.limb(`thigh_${s}`), skirt(0.09, 0.1, 0.12, 0.08, seed + k, 12), M(0x2a221e, { side: THREE.DoubleSide }), 0, -0.4, 0);
      }
      return;
    }
    case "shaman": {
      p.pose = open;
      p.boneScale = { lowerarm_l: 1.12, lowerarm_r: 1.12, hand_l: 1.2, hand_r: 1.2 };
      // the veins carry the rift light; they flare when it casts
      const tell = new THREE.MeshStandardMaterial({ emissiveIntensity: 0.2 });
      p.skinFx(veins(), 0.9, 0x8a8a90);
      p.glowFrom = { m: tell, base: 0.7, gain: 0.9 };
      // robes in layers: grey over rust-red, the hems torn into long strips
      const grey = M(0x3a3532, { side: THREE.DoubleSide, roughness: 1 });
      const red = M(0x5a1a1c, { side: THREE.DoubleSide, roughness: 1 });
      put(p.hips, skirt(0.19, 0.36, 0.86, 0.34, seed, 26), red, 0, -0.36, 0);
      put(p.hips, skirt(0.2, 0.32, 0.6, 0.3, seed + 4, 22), grey, 0, -0.22, 0.0).rotation.y = 0.6;
      put(p.torso, skirt(0.13, 0.27, 0.26, 0.14, seed + 2, 18), grey, 0, 0.52, -0.01);
      // a sash, and a cloth bound across the chest
      put(p.hips, new THREE.TorusGeometry(0.17, 0.022, 6, 22), red, 0, 0.04, 0).rotation.x = Math.PI / 2;
      const band = put(p.torso, new THREE.TorusGeometry(0.19, 0.02, 6, 22), red, 0, 0.38, 0);
      band.rotation.set(Math.PI / 2, 0.6, 0);
      band.scale.set(1, 0.75, 1);
      twigCrown(p.head);
      strands(p.head, 7, 0.4, 0x141210, "sstrand");
      wristband(p, 0xcfcac0);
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
  const p = new Person({ sex: "m", skin: 0, tint: 0xf2eee8, hair: "", hairColor: 0, top: 0x141416, sleeves: true, pants: 0x101012, shoes: 0x0c0c0d, boots: true, jacket: 0x0e0e10, width: 0.9, height: 1.16 });
  const cloth = M(0x0d0d0f, { side: THREE.DoubleSide, roughness: 1 });
  // a deep hood: the face sits back in it, the peak comes forward over the brow
  const hood = put(p.head, new THREE.SphereGeometry(0.17, 22, 14, Math.PI * 0.62, Math.PI * 1.76, 0, Math.PI * 0.78), cloth, 0, 0.03, -0.01);
  hood.scale.set(1.12, 1.25, 1.3);
  const peak = put(p.head, new THREE.ConeGeometry(0.08, 0.14, 12, 1, true), cloth, 0, 0.17, 0.06);
  peak.rotation.x = 0.9;
  const drape = put(p.torso, skirt(0.12, 0.3, 0.32, 0.06, 4.1, 20), cloth, 0, 0.52, -0.01);
  drape.scale.z = 0.8;
  put(p.hips, skirt(0.2, 0.3, 0.86, 0.08, 2.2, 22), cloth, 0, -0.36, 0);
  const dark = M(0x111010);
  for (const x of [-1, 1]) put(p.head, new THREE.SphereGeometry(0.013, 10, 8), dark, x * 0.034, 0.012, 0.118).scale.set(1, 0.8, 0.4);
  p.customEyes = true;
  p.pallor(0xc4c0ba, 0.6);
  return p;
}
