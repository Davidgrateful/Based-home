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
import type { Person } from "./people";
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
  const b = boneMat(0xcfc3a8);
  for (let i = 0; i < n; i++) {
    const c = add(parent, claw(len, 0.45, 0.014), b, (i - (n - 1) / 2) * 0.022, 0.09, 0.02);
    c.rotation.x = Math.PI; // along the hand, curling forward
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
  // dead skin: grey-green, the warmth gone out of it
  p.pallor(0x343a34, 0.7, stage === "brute" ? 0x8a908a : 0x9aa49a);
  const skin = fleshMat(0x8a6a62);
  const raw = fleshMat(0x7a3434, 0.3);
  switch (stage) {
    case "hollow":
      cluster(p.torso, 0.17, 0.5, -0.02, 0.1, 4, 1, skin);
      cluster(p.torso, 0.07, 0.6, 0.05, 0.05, 3, 4, raw);
      cluster(p.torso, -0.1, 0.25, 0.12, 0.05, 2, 3, skin);
      jaw(p, 0.05, 0.045);
      fingers(p.wristL, 0.16);
      return;
    case "runner":
      spine(p, 0.12, 0.56, 8);
      ribs(p, -1);
      jaw(p, 0.08, 0.05);
      fingers(p.wristL, 0.4, 4);
      fingers(p.weapon, 0.42, 4);
      return;
    case "brute": {
      // the mass on the left shoulder, still growing
      cluster(p.torso, -0.22, 0.5, -0.04, 0.16, 6, 2, skin);
      cluster(p.torso, -0.12, 0.62, -0.1, 0.09, 3, 5, raw);
      cluster(p.torso, -0.08, 0.3, -0.16, 0.08, 3, 3, skin);
      jaw(p, 0.06, 0.055);
      return;
    }
    case "shaman":
      // torn flesh round each crystal (dress() put the crystal on the back)
      for (const [x, y, z] of [[0.2, 0.5, -0.03], [-0.12, 0.48, -0.13], [0.0, 0.4, -0.15], [0.06, 0.29, -0.15]] as const) cluster(p.torso, x, y, z, 0.04, 2, Math.round(x * 50 + 9), raw);
      jaw(p, 0.1, 0.04);
      fingers(p.wristL, 0.2);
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
export function buildThingFlesh(): Humanoid {
  const hide = fleshMat(0x4c5048, 0.42);
  const belly = fleshMat(0x9a8a7a, 0.5);
  const raw = fleshMat(0x6e2c2c, 0.3);
  const b = boneMat(0xcfc6ae);
  const eyes = new THREE.MeshStandardMaterial({ color: 0x0b0d0b, emissive: 0xc8ffd8, emissiveIntensity: 2, roughness: 0.3 });
  const root = new THREE.Group();
  root.userData.noCull = true;
  const body = new THREE.Group();
  body.position.y = 0.72;
  root.add(body);
  // one long body, tail to neck, arched high over the hips, ribbed along the chest
  const rib = (t: number) => (t > 0.38 && t < 0.78 ? 1 + Math.max(0, Math.sin(t * 70)) * 0.07 : 1);
  const prof = (t: number) => (0.02 + Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5) * 0.25 - Math.max(0, t - 0.8) * 0.55) * rib(t);
  add(body, organ("thing:body", [[0, -0.05, -1.05], [0, 0.08, -0.65], [0, 0.3, -0.2], [0, 0.32, 0.12], [0, 0.18, 0.45], [0, 0.12, 0.68]], prof, { tub: 64, rad: 18, lump: 0.14, freq: 3.5, flat: 0.85 }), hide);
  add(body, organ("thing:belly", [[0, -0.08, -0.6], [0, 0.04, -0.15], [0, 0.0, 0.3]], (t) => 0.06 + Math.sin(t * Math.PI) * 0.14, { tub: 24, rad: 12, lump: 0.2, flat: 0.7 }), belly);
  // quills down the arch
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const z = -0.7 + t * 1.15;
    const y = 0.22 + Math.sin(t * Math.PI) * 0.36;
    const q = add(body, claw(0.12 + Math.sin(t * Math.PI) * 0.2, 0.5, 0.02), b, 0, y, z);
    q.rotation.x = Math.PI - 0.9;
  }
  // the head: long, eyeless, split along its length; the lower half hangs open
  const head = new THREE.Group();
  head.position.set(0, 0.12, 0.62);
  body.add(head);
  add(head, organ("thing:skull", [[0, 0.04, 0], [0, 0.08, 0.2], [0, 0.06, 0.42], [0, 0.0, 0.56]], (t) => 0.13 * (1 - t * 0.7) + 0.01, { tub: 24, rad: 14, lump: 0.12, flat: 0.75 }), hide);
  const lower = new THREE.Group();
  lower.rotation.x = 0.38;
  head.add(lower);
  add(lower, organ("thing:jaw", [[0, -0.04, 0], [0, -0.07, 0.22], [0, -0.06, 0.48]], (t) => 0.09 * (1 - t * 0.7) + 0.01, { tub: 20, rad: 12, lump: 0.15, flat: 0.6 }), hide);
  add(head, organ("thing:gums", [[0, -0.02, 0.05], [0, -0.04, 0.3], [0, -0.05, 0.5]], (t) => 0.07 * (1 - t * 0.6), { tub: 14, rad: 10, lump: 0.3, flat: 0.5 }), raw);
  for (const x of [-1, 1]) {
    teeth(head, V(x * 0.075, -0.01, 0.08), V(x * 0.035, -0.03, 0.52), 11, 0.07, -1);
    teeth(lower, V(x * 0.06, -0.03, 0.08), V(x * 0.03, -0.05, 0.46), 10, 0.06, 1);
  }
  // sensory pits along the skull where eyes would be: the only light on it
  for (let i = 0; i < 4; i++) for (const x of [-1, 1]) add(head, new THREE.SphereGeometry(0.012, 8, 6), eyes, x * (0.1 - i * 0.015), 0.1 + i * 0.008, 0.08 + i * 0.1);
  // horns: long stalks swept back off the skull, feeling the air
  const horn = boneMat(0xa8a090);
  for (const x of [-1, 1]) {
    add(head, organ(`thing:horn${x}`, [[x * 0.06, 0.12, 0.12], [x * 0.14, 0.32, -0.05], [x * 0.2, 0.4, -0.35]], (t) => 0.03 * (1 - t) + 0.003, { tub: 14, rad: 7, lump: 0.08 }), horn);
  }
  // the throat sac: the light it hunts by
  add(head, new THREE.SphereGeometry(0.07, 12, 10), eyes, 0, -0.1, 0.05).scale.set(1, 0.7, 1.3);
  // limbs: forelimbs long, reaching, ending in hooked blades; hind legs folded
  const fore = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x * 0.2, 0.02, 0.4);
    add(pivot, organ(`thing:fore${x}`, [[0, 0, 0], [x * 0.1, 0.2, 0.22], [x * 0.16, -0.3, 0.42], [x * 0.18, -0.68, 0.52]], (t) => 0.075 * (1 - t * 0.6) + (t > 0.3 && t < 0.45 ? 0.02 : 0), { tub: 26, rad: 10, lump: 0.2 }), hide);
    const blade = add(pivot, claw(0.26, 0.7, 0.03), b, x * 0.18, -0.6, 0.52);
    blade.rotation.x = 0.2;
    body.add(pivot);
    return pivot;
  };
  const hind = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x * 0.2, 0.05, -0.45);
    add(pivot, organ(`thing:hind${x}`, [[0, 0, 0], [x * 0.1, -0.28, 0.2], [x * 0.14, -0.5, -0.15], [x * 0.15, -0.73, -0.05]], (t) => 0.09 * (1 - t * 0.65), { tub: 24, rad: 10, lump: 0.2 }), hide);
    add(pivot, claw(0.1, 0.5, 0.02), b, x * 0.15, -0.68, -0.04).rotation.x = Math.PI / 2;
    body.add(pivot);
    return pivot;
  };
  const legL = fore(-1);
  const legR = fore(1);
  const armL = hind(-1);
  const armR = hind(1);
  const weapon = new THREE.Group();
  head.add(weapon);
  root.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  return { root, body, head, armL, armR, legL, legR, weapon, eyes, mats: [hide, belly] };
}

// ---------------------------------------------------------------- the Mimic
const shadowMats: THREE.ShaderMaterial[] = [];
function shadowMat() {
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vN; varying vec3 vW; varying vec3 vV;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      varying vec3 vN; varying vec3 vW; varying vec3 vV; uniform float uTime;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
      float n(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      void main(){
        float fr = 1.0 - abs(dot(normalize(vN), vV));
        vec3 q = vW * 3.0 + vec3(0.0, -uTime * 0.6, 0.0);
        float smoke = n(q) * 0.6 + n(q * 2.3) * 0.4;
        // solid black at the core, coming apart toward the silhouette, and upward
        float edge = smoothstep(0.35, 0.95, fr + smoke * 0.55 - 0.2);
        float a = (1.0 - edge) * 0.96;
        if (a < 0.02) discard;
        vec3 col = mix(vec3(0.0), vec3(0.05, 0.01, 0.03), fr);
        gl_FragColor = vec4(col, a);
      }`,
  });
  shadowMats.push(m);
  return m;
}
/** Advance the smoke on every Mimic. */
export function tickShadows(t: number) {
  for (const m of shadowMats) m.uniforms.uTime.value = t;
}

export function buildShadowMimic() {
  const g = new THREE.Group();
  const m = shadowMat();
  const T = (k: string, pts: [number, number, number][], r: (t: number) => number) => add(g, organ(`mimic:${k}`, pts, r, { tub: 30, rad: 12, lump: 0.25, freq: 2.5 }), m);
  // a long body, stooped, three metres if it stood straight
  T("body", [[0, 1.0, 0], [0, 1.6, 0.02], [0, 2.2, 0.12], [0, 2.6, 0.3]], (t) => 0.34 - t * 0.08 + Math.sin(t * Math.PI) * 0.12);
  // what hangs off it: a ragged mass of dark from the shoulders to the knees
  T("shroud", [[0, 2.5, 0.22], [0, 1.9, 0.05], [0, 1.2, -0.05], [0, 0.55, -0.02]], (t) => 0.3 + t * 0.32);
  for (const x of [-1, 1]) T(`shoulder${x}`, [[0, 2.45, 0.2], [x * 0.26, 2.48, 0.2], [x * 0.4, 2.36, 0.22]], () => 0.13);
  // a head too small, pushed forward on a long neck
  T("neck", [[0, 2.55, 0.28], [0, 2.75, 0.45], [0, 2.82, 0.62]], () => 0.06);
  T("head", [[0, 2.8, 0.58], [0, 2.86, 0.7], [0, 2.82, 0.82]], (t) => 0.02 + Math.sin(t * Math.PI) * 0.1);
  // arms: far too long, hanging past the knees, fingers trailing
  for (const x of [-1, 1]) {
    T(`arm${x}`, [[x * 0.4, 2.36, 0.22], [x * 0.62, 1.8, 0.28], [x * 0.66, 1.1, 0.45], [x * 0.58, 0.45, 0.6]], (t) => 0.09 * (1 - t * 0.5));
    for (let i = 0; i < 4; i++) T(`f${x}${i}`, [[x * 0.58, 0.45, 0.6], [x * (0.56 + i * 0.03), 0.22, 0.66 + i * 0.02], [x * (0.54 + i * 0.05), 0.02, 0.74 + i * 0.03]], (t) => 0.02 * (1 - t) + 0.002);
    // legs: thin, the knees bent the wrong way
    T(`leg${x}`, [[x * 0.12, 1.05, 0], [x * 0.16, 0.55, -0.2], [x * 0.14, 0.05, 0.05]], (t) => 0.08 * (1 - t * 0.6));
  }
  // the mouth: a faint slit, the only thing on the face
  const mouth = add(g, new THREE.PlaneGeometry(0.12, 0.012), new THREE.MeshBasicMaterial({ color: 0x3a0a0c }), 0, 2.8, 0.83);
  mouth.rotation.x = -0.2;
  g.userData.noCull = true;
  g.scale.setScalar(1.12);
  return g;
}
