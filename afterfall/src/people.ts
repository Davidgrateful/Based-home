// Realistic people: Quaternius' CC0 base bodies and animation library
// (public/people, built by tools/people/build.mjs), dressed by the game.
//
// Clothes are generated from the body itself: every vertex is assigned to the
// bone that moves it most, so the torso/arms, legs and feet can be lifted off
// the skin as a fitted layer that deforms with the same skeleton. Hair is a
// separate skinned mesh rebound to the wearer's bones by name. Every person
// has an AnimationMixer and a small vocabulary: a looping base (idle, walk,
// sit, drive...) and one-shots (attack, hit, die, roll...) faded over it.
//
// Person satisfies the old Humanoid shape, so code written for the primitive
// figures keeps working: head and weapon are real attachment points (on the
// head and right-hand bones); the limb groups are inert stand-ins.

import * as THREE from "three";
import { applyGuard, type GuardPose } from "./guard";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { budgetModel } from "./texbudget";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { fetchModel } from "./assets";
import type { Humanoid } from "./models";

// ---------------------------------------------------------------- library
interface Lib {
  body: Record<"m" | "f", GLTF>;
  dark: Record<"m" | "f", THREE.Texture>;
  hair: Record<string, GLTF>;
  clips: Record<string, THREE.AnimationClip>;
  shells: Record<"m" | "f", Record<Region, THREE.BufferGeometry>>;
}
let lib: Lib | null = null;
const waiting: (() => void)[] = [];

const HAIRS = ["buzzed", "buzzedfemale", "simpleparted", "long", "buns", "beard"];
const BASE = "./people/";

async function load(): Promise<void> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const tex = new THREE.TextureLoader();
  const get = async (f: string) => loader.parseAsync(await fetchModel(BASE, f), BASE);
  const [m, f, anims, ...hair] = await Promise.all([get("male.glb"), get("female.glb"), get("anims.glb"), ...HAIRS.map((h) => get(`hair-${h}.glb`))]);
  for (const g of [m, f, ...hair]) budgetModel(g.scene); // phones: smaller maps, before first upload
  const dark = (s: string) =>
    tex.loadAsync(BASE + `skin-dark-${s}.webp`).then((t) => {
      t.flipY = false; // glTF texture convention
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
  const [dm, df] = await Promise.all([dark("m"), dark("f")]);
  const clips: Record<string, THREE.AnimationClip> = {};
  for (const c of anims.animations) clips[c.name] = cleanClip(c);
  lib = {
    body: { m, f },
    dark: { m: dm, f: df },
    hair: Object.fromEntries(HAIRS.map((h, i) => [h, hair[i]])),
    clips,
    shells: { m: (deflate(m, 1), makeShells(m)), f: (deflate(f, 0.8), makeShells(f)) },
  };
  for (const w of waiting.splice(0)) w();
}

let failed = false;
/** Ready once every asset has loaded (the menu waits on this). */
export const peopleReady: Promise<void> = load().catch((e) => {
  failed = true;
  console.error("people failed to load", e);
});
/** False if the people couldn't load (the game falls back to the old figures). */
export const peopleOk = () => !failed;

/** Keep only rotations (and the hips' height), so the library's mannequin
 *  proportions don't stretch our bodies. */
function cleanClip(c: THREE.AnimationClip) {
  c.tracks = c.tracks.filter((t) => t.name.endsWith(".quaternion") || t.name === "pelvis.position");
  return c;
}

// ---------------------------------------------------------------- clothing shells
type Region = "top" | "sleeves" | "pants" | "shoes" | "boots" | "belt" | "jacket";
const REGIONS: Region[] = ["top", "sleeves", "pants", "shoes", "boots", "belt", "jacket"];
/** Height off the skin (m); outer layers sit further out. */
const LIFT: Record<Region, number> = { top: 0.015, sleeves: 0.014, pants: 0.015, shoes: 0.016, boots: 0.034, belt: 0.026, jacket: 0.034 };
/** Smoothing passes: cloth bridges the grooves of the muscle sculpt. */
const DRAPE: Record<Region, number> = { top: 14, sleeves: 10, pants: 14, shoes: 3, boots: 6, belt: 4, jacket: 22 };

/** Where a vertex sits on the T-posed rest body (metres) and which bone owns it. */
interface Spot {
  bone: string;
  x: number;
  y: number;
}
/** Which garments cover a spot. `k` are the rig's landmarks. */
function covers(r: Region, s: Spot, k: { waist: number; shortSleeve: number; wrist: number }) {
  const b = s.bone;
  const ax = Math.abs(s.x);
  const torso = /^(spine_0[123]|clavicle_[lr])$/.test(b);
  const upper = /^upperarm_[lr]$/.test(b);
  const lower = /^lowerarm_[lr]$/.test(b);
  const hips = /^(pelvis|spine_01|thigh_[lr])$/.test(b);
  const leg = /^(pelvis|spine_01|thigh_[lr]|calf_[lr])$/.test(b);
  const foot = /^(foot_[lr]|ball_[lr]|ball_leaf_[lr])$/.test(b);
  switch (r) {
    case "top":
      return ((torso || /^pelvis$/.test(b)) && s.y > k.waist - 0.03) || (upper && ax < k.shortSleeve);
    case "sleeves":
      return (upper && ax >= k.shortSleeve - 0.05) || (lower && ax < k.wrist);
    case "pants":
      return leg && s.y < k.waist + 0.02 && !(b.startsWith("calf") && s.y < 0.06);
    case "shoes":
      return foot || (b.startsWith("calf") && s.y < 0.14);
    case "boots":
      return foot || (b.startsWith("calf") && s.y < 0.3);
    case "belt":
      return hips && s.y > k.waist - 0.05 && s.y < k.waist;
    case "jacket":
      return torso || upper || (lower && ax < k.wrist - 0.02) || (/^(pelvis|spine_01)$/.test(b) && s.y > k.waist - 0.07);
  }
}

function bodyMesh(g: THREE.Object3D) {
  let best: THREE.SkinnedMesh | null = null;
  g.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh && (!best || m.geometry.attributes.position.count > best.geometry.attributes.position.count)) best = m;
  });
  return best! as THREE.SkinnedMesh;
}


/** Relax the shell (neighbour averaging), then push any vertex that sank
 *  back out so it stays at least `lift` above the skin along its normal.
 *  Works on positions welded across UV seams; open edges (hems) stay put. */
function drape(p: THREE.BufferAttribute, skin: THREE.BufferAttribute, nor: THREE.BufferAttribute, tris: number[], passes: number, lift: number) {
  // weld: one id per distinct skin position
  const ids = new Map<string, number>();
  const canon = new Int32Array(p.count).fill(-1);
  const rep: number[] = [];
  const used = new Set(tris);
  for (const v of used) {
    const key = `${Math.round(skin.getX(v) * 1e4)},${Math.round(skin.getY(v) * 1e4)},${Math.round(skin.getZ(v) * 1e4)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = rep.length;
      ids.set(key, id);
      rep.push(v);
    }
    canon[v] = id;
  }
  const n = rep.length;
  const nb: Set<number>[] = Array.from({ length: n }, () => new Set());
  const edges = new Map<number, number>();
  for (let i = 0; i < tris.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const x = canon[tris[i + k]];
      const y = canon[tris[i + ((k + 1) % 3)]];
      nb[x].add(y);
      nb[y].add(x);
      const e = Math.min(x, y) * n + Math.max(x, y);
      edges.set(e, (edges.get(e) ?? 0) + 1);
    }
  const pinned = new Uint8Array(n);
  for (const [e, c] of edges)
    if (c === 1) {
      pinned[Math.floor(e / n)] = 1;
      pinned[e % n] = 1;
    }
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = p.getX(rep[i]);
    a[i * 3 + 1] = p.getY(rep[i]);
    a[i * 3 + 2] = p.getZ(rep[i]);
  }
  const tmp = new Float32Array(a.length);
  for (let it = 0; it < passes; it++) {
    tmp.set(a);
    for (let v = 0; v < n; v++) {
      if (pinned[v]) continue;
      let x = 0, y = 0, z = 0;
      for (const u of nb[v]) {
        x += tmp[u * 3];
        y += tmp[u * 3 + 1];
        z += tmp[u * 3 + 2];
      }
      const k = 0.5 / nb[v].size;
      a[v * 3] = tmp[v * 3] * 0.5 + x * k;
      a[v * 3 + 1] = tmp[v * 3 + 1] * 0.5 + y * k;
      a[v * 3 + 2] = tmp[v * 3 + 2] * 0.5 + z * k;
      const s = rep[v];
      const nx = nor.getX(s), ny = nor.getY(s), nz = nor.getZ(s);
      const d = (a[v * 3] - skin.getX(s)) * nx + (a[v * 3 + 1] - skin.getY(s)) * ny + (a[v * 3 + 2] - skin.getZ(s)) * nz;
      if (d < lift) {
        a[v * 3] += nx * (lift - d);
        a[v * 3 + 1] += ny * (lift - d);
        a[v * 3 + 2] += nz * (lift - d);
      }
    }
  }
  for (const v of used) p.setXYZ(v, a[canon[v] * 3], a[canon[v] * 3 + 1], a[canon[v] * 3 + 2]);
}

// ---------------------------------------------------------------- ordinary bodies
// The base bodies are a superhero sculpt: bowling-ball shoulders, carved pecs,
// a wasp waist. Nobody on a medevac flight looks like that. Before anything is
// cut from it, the body is relaxed (muscle grooves smoothed away) and pulled
// in where the sculpt is heaviest. Face, hands and feet are left exactly as
// they are. Garments are cut from the result, so they fit the new shape.

/** Metres taken off along the normal, per bone. */
const SLIM: Record<string, number> = {
  clavicle: 0.016, upperarm: 0.014, lowerarm: 0.007, spine_03: 0.013, spine_02: 0.008, spine_01: 0.004,
  pelvis: 0.004, thigh: 0.008, calf: 0.005, neck: 0.004,
};
/** How freely each region relaxes (0 = untouched). */
const RELAX: Record<string, number> = {
  clavicle: 1, upperarm: 1, lowerarm: 0.8, spine_03: 1, spine_02: 1, spine_01: 0.9, pelvis: 0.7, thigh: 0.8, calf: 0.6, neck: 0.3,
};
const boneKey = (n: string) => (n.startsWith("spine_") ? n.slice(0, 8) : n.split("_")[0]);

function deflate(g: GLTF, amount: number) {
  const body = bodyMesh(g.scene);
  const geo = body.geometry;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const ji = geo.attributes.skinIndex as THREE.BufferAttribute;
  const jw = geo.attributes.skinWeight as THREE.BufferAttribute;
  const bones = body.skeleton.bones;
  body.computeBoundingBox();
  geo.computeBoundingBox();
  const unit = (body.boundingBox!.max.y - body.boundingBox!.min.y) / (geo.boundingBox!.max.y - geo.boundingBox!.min.y);
  const n = pos.count;
  // per-vertex slimming and relax weight, blended by skin weights so joints stay smooth
  const slim = new Float32Array(n);
  const relax = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    for (let j = 0; j < 4; j++) {
      const w = jw.getComponent(v, j);
      if (w <= 0) continue;
      const k = boneKey(bones[ji.getComponent(v, j)]?.name ?? "");
      slim[v] += w * (SLIM[k] ?? 0);
      relax[v] += w * (RELAX[k] ?? 0);
    }
  }
  // weld across UV seams
  const ids = new Map<string, number>();
  const canon = new Int32Array(n);
  const rep: number[] = [];
  for (let v = 0; v < n; v++) {
    const key = `${pos.getX(v)},${pos.getY(v)},${pos.getZ(v)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = rep.length;
      ids.set(key, id);
      rep.push(v);
    }
    canon[v] = id;
  }
  const m = rep.length;
  const nb: Set<number>[] = Array.from({ length: m }, () => new Set());
  const index = geo.index!;
  for (let i = 0; i < index.count; i += 3)
    for (let k = 0; k < 3; k++) {
      const a = canon[index.getX(i + k)];
      const b = canon[index.getX(i + ((k + 1) % 3))];
      nb[a].add(b);
      nb[b].add(a);
    }
  const a = new Float32Array(m * 3);
  const r = new Float32Array(m);
  const s = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    const v = rep[i];
    a[i * 3] = pos.getX(v);
    a[i * 3 + 1] = pos.getY(v);
    a[i * 3 + 2] = pos.getZ(v);
    r[i] = relax[v];
    s[i] = slim[v];
  }
  const tmp = new Float32Array(a.length);
  for (let it = 0; it < 7; it++) {
    tmp.set(a);
    for (let i = 0; i < m; i++) {
      const f = r[i] * 0.55;
      if (f <= 0 || nb[i].size === 0) continue;
      let x = 0, y = 0, z = 0;
      for (const u of nb[i]) {
        x += tmp[u * 3];
        y += tmp[u * 3 + 1];
        z += tmp[u * 3 + 2];
      }
      const k = 1 / nb[i].size;
      a[i * 3] += (x * k - tmp[i * 3]) * f;
      a[i * 3 + 1] += (y * k - tmp[i * 3 + 1]) * f;
      a[i * 3 + 2] += (z * k - tmp[i * 3 + 2]) * f;
    }
  }
  const out = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
  for (let v = 0; v < n; v++) {
    const i = canon[v];
    const d = (s[i] * amount) / unit;
    out.setXYZ(v, a[i * 3] - nor.getX(v) * d, a[i * 3 + 1] - nor.getY(v) * d, a[i * 3 + 2] - nor.getZ(v) * d);
  }
  geo.setAttribute("position", out);
  // fresh normals, averaged across seams so the relaxed shape shades smoothly
  geo.deleteAttribute("normal");
  geo.computeVertexNormals();
  const nn = geo.attributes.normal as THREE.BufferAttribute;
  const sum = new Float32Array(m * 3);
  for (let v = 0; v < n; v++) {
    const i = canon[v];
    sum[i * 3] += nn.getX(v);
    sum[i * 3 + 1] += nn.getY(v);
    sum[i * 3 + 2] += nn.getZ(v);
  }
  const t = new THREE.Vector3();
  for (let v = 0; v < n; v++) {
    const i = canon[v];
    t.set(sum[i * 3], sum[i * 3 + 1], sum[i * 3 + 2]).normalize();
    nn.setXYZ(v, t.x, t.y, t.z);
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  // the sculpt's normal map draws the muscle back in: keep only a whisper of it
  const mat = body.material as THREE.MeshStandardMaterial;
  if (mat.normalMap) mat.normalScale.set(0.3, 0.3);
}

/** Cut the body into fitted garment shells, one geometry per garment. */
function makeShells(g: GLTF): Record<Region, THREE.BufferGeometry> {
  const body = bodyMesh(g.scene);
  const geo = body.geometry;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const ji = geo.attributes.skinIndex as THREE.BufferAttribute;
  const jw = geo.attributes.skinWeight as THREE.BufferAttribute;
  const bones = body.skeleton.bones;
  g.scene.updateMatrixWorld(true);
  const at = (name: string) => bones.find((b) => b.name === name)!.getWorldPosition(new THREE.Vector3());
  const k = {
    waist: at("pelvis").y + 0.075,
    shortSleeve: at("upperarm_l").x + 0.12,
    wrist: at("hand_l").x - 0.03,
  };
  // every vertex on the rest body, in metres
  const spots: Spot[] = [];
  const v3 = new THREE.Vector3();
  for (let v = 0; v < pos.count; v++) {
    let bi = 0;
    let bw = -1;
    for (let j = 0; j < 4; j++) {
      const w = jw.getComponent(v, j);
      if (w > bw) {
        bw = w;
        bi = ji.getComponent(v, j);
      }
    }
    body.getVertexPosition(v, v3);
    body.localToWorld(v3);
    spots.push({ bone: bones[bi]?.name ?? "", x: v3.x, y: v3.y });
  }
  const index = geo.index!;
  // positions are quantized (meshopt): metres per stored unit, from the rest pose
  body.computeBoundingBox();
  geo.computeBoundingBox();
  const unit = (body.boundingBox!.max.y - body.boundingBox!.min.y) / (geo.boundingBox!.max.y - geo.boundingBox!.min.y);
  const out = {} as Record<Region, THREE.BufferGeometry>;
  for (const r of REGIONS) {
    const inside = spots.map((s) => covers(r, s, k));
    const g2 = geo.clone();
    // float positions: lifting a packed int16 at the edge of its range would wrap
    const p2 = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    const lift = LIFT[r] / unit;
    for (let v = 0; v < p2.count; v++) {
      p2.setXYZ(v, pos.getX(v) + nor.getX(v) * lift, pos.getY(v) + nor.getY(v) * lift, pos.getZ(v) + nor.getZ(v) * lift);
    }
    g2.setAttribute("position", p2);
    const tris: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i);
      const b = index.getX(i + 1);
      const c = index.getX(i + 2);
      // whole triangles only: hems follow the edge loops instead of zig-zagging
      if (inside[a] && inside[b] && inside[c]) tris.push(a, b, c);
    }
    g2.setIndex(tris);
    drape(p2, pos, nor, tris, DRAPE[r], lift);
    // cloth hangs: trouser legs fall straight past the calf, a jacket's hem
    // stands off the hips instead of shrink-wrapping them
    for (let v = 0; v < p2.count; v++) {
      const y = spots[v].y;
      let extra = 0;
      if (r === "pants" && y < 0.55) extra = 0.014 * Math.min(1, (0.55 - y) / 0.35);
      else if (r === "jacket" && y < k.waist + 0.12) extra = 0.016 * Math.min(1, (k.waist + 0.12 - y) / 0.15);
      else if (r === "top" && y < k.waist + 0.08) extra = 0.006;
      if (extra) {
        const d = extra / unit;
        p2.setXYZ(v, p2.getX(v) + nor.getX(v) * d, p2.getY(v) + nor.getY(v) * d, p2.getZ(v) + nor.getZ(v) * d);
      }
    }
    // wear: dust climbing from the ground, a little mottling so it isn't paint
    const col = new Float32Array(p2.count * 3);
    for (let v = 0; v < p2.count; v++) {
      const y = spots[v].y;
      const sx = spots[v].x;
      const h = Math.sin(sx * 91.7 + y * 47.3) * 43758.5453;
      const noise = (h - Math.floor(h) - 0.5) * 0.08;
      const dust = Math.max(0, 1 - y / (r === "boots" || r === "shoes" ? 0.3 : 0.6)) * (r === "boots" || r === "shoes" ? 0.5 : 0.35);
      const knee = r === "pants" ? Math.max(0, 1 - Math.abs(y - 0.5) / 0.06) * 0.08 : 0;
      // dust pulls toward a dry earth colour; knees and elbows wear lighter
      const base = 1 + noise + knee;
      col[v * 3] = base * (1 - dust) + 0.62 * dust;
      col[v * 3 + 1] = base * (1 - dust) + 0.55 * dust;
      col[v * 3 + 2] = base * (1 - dust) + 0.45 * dust;
    }
    g2.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g2.computeVertexNormals();
    out[r] = g2;
  }
  return out;
}

/** A faint woven texture so fabric doesn't read as paint. */
let weave: THREE.CanvasTexture | null = null;
function fabricNormal() {
  if (weave) return weave;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const img = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const k = (y * 128 + x) * 4;
      const wx = Math.sin((x / 128) * Math.PI * 48) * 18 + (Math.random() - 0.5) * 14;
      const wy = Math.sin((y / 128) * Math.PI * 48) * 18 + (Math.random() - 0.5) * 14;
      img.data[k] = 128 + wx;
      img.data[k + 1] = 128 + wy;
      img.data[k + 2] = 255;
      img.data[k + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  weave = new THREE.CanvasTexture(c);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(16, 16);
  return weave;
}

// ---------------------------------------------------------------- appearance
export interface Outfit {
  sex: "m" | "f";
  /** 0..5, porcelain to deep */
  skin: number;
  /** override the skin tint (the Hollow's grey, the Changed's pallor) */
  tint?: number;
  /** "", or a hair-*.glb name */
  hair: string;
  hairColor: number;
  beard?: boolean;
  top: number; // fabric colour
  sleeves?: boolean; // long sleeves (false: short)
  pants: number;
  shoes?: number;
  /** boots instead of shoes */
  boots?: boolean;
  /** a belt colour */
  belt?: number;
  /** an outer jacket colour */
  jacket?: number;
  /** body width multiplier (lean / standard / heavy) */
  width?: number;
  height?: number;
}

const SKIN_TINT = [0xfff1ea, 0xf3dccb, 0xe9c4a6, 0xffffff, 0xd6b29c, 0xa98b7c];

// ---------------------------------------------------------------- animation names
const CLIP: Record<string, string> = {
  idle: "Idle_Loop",
  talk: "Idle_Talking_Loop",
  walk: "Walk_Loop",
  stroll: "Walk_Formal_Loop",
  jog: "Jog_Fwd_Loop",
  sprint: "Sprint_Loop",
  ready: "Sword_Idle",
  attack: "Sword_Attack",
  jab: "Punch_Jab",
  cross: "Punch_Cross",
  hitChest: "Hit_Chest",
  hitHead: "Hit_Head",
  die: "Death01",
  roll: "Roll",
  jumpStart: "Jump_Start",
  jump: "Jump_Loop",
  land: "Jump_Land",
  sit: "Sitting_Idle_Loop",
  sitTalk: "Sitting_Talking_Loop",
  drive: "Driving_Loop",
  cast: "Spell_Simple_Shoot",
  castIdle: "Spell_Simple_Idle_Loop",
  crouch: "Crouch_Idle_Loop",
  kneel: "Fixing_Kneeling",
  interact: "Interact",
  pickup: "PickUp_Table",
};
export type Pose = keyof typeof CLIP;

/** The clips the player's blended locomotion owns. */
const LOCO: Pose[] = ["idle", "ready", "walk", "jog", "sprint", "jump", "crouch"];
/** Ground speed (m/s) at which each moving clip looks right at 1x. */
const GAIT = { walk: 1.6, jog: 4.2, sprint: 7.6 } as const;
/** Spine up: what an upper-body layer animates. */
const UPPER_BONES = /^(spine_0[23]|neck|Head|clavicle|upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)/;
const UPPER_ONLY = new Set<Pose>(["attack", "jab", "cross", "hitChest", "hitHead", "cast", "interact", "pickup"]);

// ---------------------------------------------------------------- Person
const live = new Set<Person>();

export class Person implements Humanoid {
  root = new THREE.Group();
  /** The figure, pivoting at the hips (0.95 m up, like the old figures):
   *  code that bobs or leans `body` keeps working. */
  body = new THREE.Group();
  /** On the upper spine, origin at the hips' rest height: scarves, packs. */
  torso = new THREE.Group();
  /** On the pelvis, same frame as `torso` (y from hip height, z forward): bags, pouches. */
  hips = new THREE.Group();
  /** On the left wrist, y up the forearm: the hospital wristband. */
  wristL = new THREE.Group();
  /** On the head bone: masks, headsets, beanies. */
  head = new THREE.Group();
  /** In the right hand: weapons. */
  weapon = new THREE.Group();
  /** Inert stand-ins kept for the old Humanoid shape. */
  armL = new THREE.Group();
  armR = new THREE.Group();
  legL = new THREE.Group();
  legR = new THREE.Group();
  eyes = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, emissive: 0x000000, emissiveIntensity: 0 });
  /** Materials that flash when hit (skin and clothes). */
  mats: THREE.MeshStandardMaterial[] = [];
  outfit: Outfit;
  ready = false;
  private mixer: THREE.AnimationMixer | null = null;
  private actions: Record<string, THREE.AnimationAction> = {};
  private baseName: Pose = "idle";
  private baseSpeed = 1;
  private oneShot: THREE.AnimationAction | null = null;
  private model: THREE.Object3D | null = null;
  private bones: Record<string, THREE.Bone> = {};
  private skinMat: THREE.MeshStandardMaterial | null = null;
  private eyeGlow = 0;
  /** Set when something else (a mask) owns `eyes`. */
  customEyes = false;
  /** A forward hunch through the spine (0 upright), on top of any clip. */
  stoop = 0;
  /** A held posture layered over every clip (the Runner's crawl, the Brute's
   *  stance): called each frame after the mixer; use bend() and lower(). */
  pose: ((p: Person) => void) | null = null;
  /** What's under a foot (world x, z, near height y): set it to plant the
   *  feet on slopes and steps instead of on the flat plane of the clip. */
  ground: ((x: number, z: number, y: number) => number) | null = null;
  /** How much the feet follow the ground (0 off, 1 fully): ease it down in
   *  the air and at a run, where a foot is down too briefly to see. */
  ikW = 0;
  private offL = 0;
  private offR = 0;
  /** The two-handed guard laid over the clip each frame (the player's; guard.ts). */
  guardPose: GuardPose | null = null;
  /** Bone scales set once the body exists (long arms, heavy fists). */
  boneScale: Record<string, number> = {};
  /** The skin's glow follows this material's emissiveIntensity (an attack tell). */
  glowFrom: { m: THREE.MeshStandardMaterial; base: number; gain: number } | null = null;
  private limbs: { bone: string; g: THREE.Group }[] = [];
  /** A frame that rides on a bone: origin at the joint, axes as the root's
   *  were in the T-pose (legs run down -y, the left arm out along +x). */
  limb(bone: string) {
    const g = new THREE.Group();
    // still in the rest pose until the first update, so a late call is fine
    if (this.attachRest) this.attachRest(g, bone);
    else this.limbs.push({ bone, g });
    return g;
  }
  private attachRest: ((g: THREE.Group, bone: string) => void) | null = null;
  private scaled = false;
  /** Light painted into the skin (cracks, veins): `map` is the glow pattern. */
  skinFx(map: THREE.Texture, k: number, tint?: number) {
    this.whenReady(() => {
      const s = this.skinMat;
      if (!s) return;
      s.emissive.setHex(0xffffff);
      s.emissiveMap = map;
      s.emissiveIntensity = k;
      if (tint !== undefined) s.color.setHex(tint);
      s.needsUpdate = true;
    });
  }
  private static bq = new THREE.Quaternion();
  private static bq2 = new THREE.Quaternion();
  private static bv = new THREE.Vector3();
  private static bv2 = new THREE.Vector3();
  /** Turn a bone about one of the body's own axes (x: its left, y: up,
   *  z: forward), whatever the clip has done to it. +x bends a spine forward,
   *  swings a hanging limb back. */
  bend(name: string, ax: "x" | "y" | "z", a: number) {
    const b = this.bones[name];
    if (!b?.parent || !a) return;
    const axis = Person.bv.set(ax === "x" ? 1 : 0, ax === "y" ? 1 : 0, ax === "z" ? 1 : 0).applyQuaternion(this.body.getWorldQuaternion(Person.bq));
    axis.applyQuaternion(b.parent.getWorldQuaternion(Person.bq2).invert());
    b.quaternion.premultiply(Person.bq.setFromAxisAngle(axis, a));
  }
  /** Drop the hips by `dy` metres along the body's up. */
  lower(dy: number) {
    const b = this.bones.pelvis;
    if (!b?.parent) return;
    const w = b.getWorldPosition(Person.bv);
    const up = Person.bv2.set(0, 1, 0).applyQuaternion(this.body.getWorldQuaternion(Person.bq));
    w.addScaledVector(up, -dy * this.body.getWorldScale(Person.bv2.clone()).y);
    b.parent.worldToLocal(w);
    b.position.copy(w);
  }
  private readyCbs: (() => void)[] = [];
  /** Drain the colour out of the skin (the Mimic, the Observer): the skin
   *  texture is kept for its detail, washed toward `color`. */
  pallor(color: number, k: number, tint = 0xffffff) {
    this.whenReady(() => {
      const s = this.skinMat;
      if (!s) return;
      s.color.setHex(tint);
      s.emissive.setHex(color);
      s.emissiveIntensity = k;
    });
  }
  /** Run once the body exists (now, if it already does). */
  whenReady(f: () => void) {
    if (this.ready) f();
    else this.readyCbs.push(f);
  }

  constructor(o: Outfit) {
    this.root.userData.noCull = true; // parts of one body never vanish separately
    this.outfit = o;
    live.add(this);
    this.body.position.y = 0.95;
    this.root.add(this.body);
    if (lib) this.build();
    else waiting.push(() => this.build());
  }

  private build() {
    const L = lib!;
    const o = this.outfit;
    const model = cloneSkinned(L.body[o.sex].scene);
    this.model = model;
    model.traverse((n) => {
      if ((n as THREE.Bone).isBone) this.bones[n.name] = n as THREE.Bone;
      const m = n as THREE.SkinnedMesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.frustumCulled = false; // skinned bounds don't follow the pose
        const mat = (m.material as THREE.MeshStandardMaterial).clone();
        m.material = mat;
        if (/Superhero/i.test(mat.name)) {
          this.skinMat = mat;
          this.mats.push(mat);
        } else if (/Eyes/i.test(mat.name)) {
          mat.emissive = new THREE.Color(0x000000);
          if (!this.customEyes) this.eyes = mat;
        } else if (/Hair/i.test(mat.name)) {
          mat.color.setHex(o.hairColor); // eyebrows
        }
      }
    });
    model.position.y = -0.95;
    this.body.add(model);
    // Attachment frames, worked out on the T-posed rest body (in the root's
    // own space, wherever the root already stands) so the old builders' axes
    // still hold: head = y up, z out of the face, origin at the centre of the
    // skull; weapon = z out of the fist, y back up the forearm.
    this.root.updateMatrixWorld(true);
    const rootQ = this.root.getWorldQuaternion(new THREE.Quaternion());
    const rootS = this.root.getWorldScale(new THREE.Vector3());
    const local = (b: THREE.Bone) => this.root.worldToLocal(b.getWorldPosition(new THREE.Vector3()));
    const attach = (g: THREE.Group, bone: THREE.Bone | undefined, at: THREE.Vector3, rot = new THREE.Quaternion()) => {
      if (!bone) return;
      const inv = bone.getWorldQuaternion(new THREE.Quaternion()).invert();
      g.quaternion.copy(inv).multiply(rootQ).multiply(rot);
      g.position.copy(bone.worldToLocal(this.root.localToWorld(at.clone())));
      // bones may carry the armature's scale; attachments scale with the root only
      const sc = bone.getWorldScale(new THREE.Vector3());
      g.scale.set(rootS.x / sc.x, rootS.y / sc.y, rootS.z / sc.z);
      bone.add(g);
    };
    const B = this.bones;
    const zTurn = (a: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a);
    if (B.Head) {
      attach(this.head, B.Head, local(B.Head).add(new THREE.Vector3(0, 0.075, 0)));
      this.head.scale.multiplyScalar(0.84); // a real skull is smaller than the old figures'
    }
    if (B.spine_03) attach(this.torso, B.spine_03, new THREE.Vector3(0, 0.95, 0));
    if (B.pelvis) attach(this.hips, B.pelvis, new THREE.Vector3(0, 0.95, 0));
    // left wrist: the arm runs out along +x in the T-pose; y points back to the elbow
    if (B.hand_l) attach(this.wristL, B.hand_l, local(B.hand_l).add(new THREE.Vector3(-0.025, 0, 0)), zTurn(Math.PI / 2));
    // right palm: a little past the wrist toward the fingers (-x)
    if (B.hand_r) attach(this.weapon, B.hand_r, local(B.hand_r).add(new THREE.Vector3(-0.075, -0.015, 0)), zTurn(-Math.PI / 2));
    this.attachRest = (g, n) => {
      if (B[n]) attach(g, B[n], local(B[n]));
    };
    for (const l of this.limbs) this.attachRest(l.g, l.bone);
    this.dress();
    this.mixer = new THREE.AnimationMixer(model);
    for (const [k, clip] of Object.entries(CLIP)) {
      const c = L.clips[clip];
      if (c) this.actions[k] = this.mixer.clipAction(c);
    }
    this.ready = true;
    for (const f of this.readyCbs.splice(0)) f();
    this.setBase(this.baseName, this.baseSpeed, 0);
  }

  /** Skin, clothes, hair. Call again after changing `outfit`. */
  dress() {
    if (!this.model || !lib) return;
    const L = lib;
    const o = this.outfit;
    const body = bodyMesh(this.model);
    // skin
    const sm = this.skinMat!;
    const dark = o.skin >= 3;
    if (dark && !sm.userData.light) sm.userData.light = sm.map;
    sm.map = dark ? L.dark[o.sex] : (sm.userData.light ?? sm.map);
    sm.color.setHex(o.tint ?? SKIN_TINT[o.skin] ?? 0xffffff);
    sm.needsUpdate = true;
    // clothes: fitted shells on the same skeleton
    const old: THREE.Object3D[] = [];
    this.model.traverse((c) => c.userData.garment && old.push(c));
    for (const c of old) c.removeFromParent();
    this.mats = [sm];
    const wear = (r: Region, color: number, rough = 0.88) => {
      const mat = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, vertexColors: true, normalMap: fabricNormal(), normalScale: new THREE.Vector2(0.3, 0.3) });
      const mesh = new THREE.SkinnedMesh(L.shells[o.sex][r], mat);
      mesh.name = r;
      mesh.bind(body.skeleton, body.bindMatrix);
      mesh.userData.garment = true;
      mesh.castShadow = false; // the body's shadow is the same shape
      mesh.frustumCulled = false;
      body.parent!.add(mesh);
      this.mats.push(mat);
    };
    if (o.top >= 0) wear("top", o.top); // -1: bare-chested
    if (o.top >= 0 && o.sleeves !== false) wear("sleeves", o.top);
    if (o.pants >= 0) wear("pants", o.pants, 0.92); // -1: bare legs
    wear(o.boots ? "boots" : "shoes", o.shoes ?? 0x1d1b19, 0.6);
    if (o.belt !== undefined) wear("belt", o.belt, 0.5);
    if (o.jacket !== undefined) wear("jacket", o.jacket, 0.8);
    // hair (and beard)
    const styles = [o.hair, o.beard ? "beard" : ""].filter(Boolean);
    for (const s of styles) {
      const src = L.hair[s];
      if (!src) continue;
      const tmpl = bodyMesh(src.scene);
      const mesh = new THREE.SkinnedMesh(tmpl.geometry, (tmpl.material as THREE.MeshStandardMaterial).clone());
      (mesh.material as THREE.MeshStandardMaterial).color.setHex(o.hairColor);
      mesh.name = "hair-" + s;
      const bones = tmpl.skeleton.bones.map((b) => this.bones[b.name] ?? b);
      mesh.bind(new THREE.Skeleton(bones, tmpl.skeleton.boneInverses), tmpl.bindMatrix);
      mesh.userData.garment = true;
      mesh.frustumCulled = false;
      body.parent!.add(mesh);
    }
    // build: wider/narrower and taller/shorter
    this.model.scale.set(o.width ?? 1, o.height ?? 1, o.width ?? 1);
  }

  setOutfit(o: Outfit) {
    this.outfit = o;
    this.dress();
  }

  /** The looping base pose. */
  setBase(name: Pose, speed = 1, fade = 0.25) {
    this.endLoco();
    const changed = name !== this.baseName;
    this.baseName = name;
    this.baseSpeed = speed;
    if (!this.ready) return;
    const a = this.actions[name];
    if (!a) return;
    a.timeScale = speed;
    if (!changed && a.isRunning()) return;
    for (const [k, other] of Object.entries(this.actions)) if (k !== name && other !== this.oneShot && other.isRunning()) other.fadeOut(fade);
    a.reset().setEffectiveWeight(1).fadeIn(fade).play();
  }

  /** Pick idle / walk / jog / sprint from a ground speed in m/s. */
  move(speed: number, combat = false) {
    if (speed < 0.3) this.setBase(combat ? "ready" : "idle");
    else if (speed < 2.6) this.setBase("walk", Math.max(0.6, speed / 1.6));
    else if (speed < 6) this.setBase("jog", Math.max(0.7, speed / 4));
    else this.setBase("sprint", Math.max(0.8, speed / 7.5));
  }

  // ------------------------------------------------------------ locomotion
  // The player doesn't switch between walk/jog/sprint clips: all of them run
  // at once on one shared gait phase, weighted by ground speed, so speeding up
  // or slowing down never pops and the feet stay in step through the blend.
  private loco = false;
  private locoW: Partial<Record<Pose, number>> = {};
  private gait = 0;
  /** 0..1: how much of the base shows under a full-body one-shot (roll, land). */
  private baseShow = 1;
  private oneShotFull = false;
  private upper: Partial<Record<Pose, THREE.AnimationAction>> = {};

  /** Drive the base from ground speed (m/s). Call every frame. */
  locomote(dt: number, speed: number, o: { combat?: boolean; airborne?: boolean; crouch?: number } = {}) {
    if (!this.ready) return;
    if (!this.loco) {
      this.loco = true;
      for (const k of LOCO) {
        const a = this.actions[k];
        if (!a) continue;
        const was = a.isRunning() ? a.getEffectiveWeight() : 0;
        a.stopFading();
        a.reset().play();
        a.setEffectiveWeight(was);
        this.locoW[k] = was;
      }
    }
    // target weights: a piecewise-linear blend across the gait speeds
    const target: Partial<Record<Pose, number>> = {};
    const stand: Pose = o.combat ? "ready" : "idle";
    if (o.airborne) target.jump = 1;
    else {
      const s = Math.max(0, speed);
      const pts: [Pose, number][] = [[stand, 0], ["walk", GAIT.walk], ["jog", GAIT.jog], ["sprint", GAIT.sprint]];
      if (s <= 0.12) target[stand] = 1;
      else if (s >= GAIT.sprint) target.sprint = 1;
      else
        for (let i = 0; i < pts.length - 1; i++) {
          const [a, sa] = pts[i];
          const [b, sb] = pts[i + 1];
          if (s >= sa && s <= sb) {
            const k = (s - sa) / (sb - sa);
            target[a] = 1 - k;
            target[b] = k;
            break;
          }
        }
    }
    // crouched: the low pose under everything, with a slow walk through it when moving
    const ck = o.airborne ? 0 : (o.crouch ?? 0);
    if (ck > 0.001) {
      const moving = speed > 0.12;
      for (const k of Object.keys(target) as Pose[]) target[k] = (target[k] ?? 0) * (1 - ck);
      target.crouch = ck * (moving ? 0.62 : 1);
      if (moving) target.walk = (target.walk ?? 0) + ck * 0.38;
    }
    // one shared phase for the moving clips: each plays at the speed that
    // matches the ground, the cycle rate is their weighted average
    let rate = 0;
    let wsum = 0;
    for (const k of ["walk", "jog", "sprint"] as const) {
      const a = this.actions[k];
      const w = this.locoW[k] ?? 0;
      if (!a || w < 0.001) continue;
      const scale = THREE.MathUtils.clamp(speed / GAIT[k], 0.55, 1.6);
      rate += (w * scale) / a.getClip().duration;
      wsum += w;
    }
    if (wsum > 0) this.gait = (this.gait + (rate / wsum) * dt) % 1;
    // full-body one-shots (roll, land) take over the whole figure for a moment
    const showTarget = this.oneShot && this.oneShotFull ? 0 : 1;
    this.baseShow += (showTarget - this.baseShow) * Math.min(1, dt * (showTarget ? 8 : 20));
    const ease = Math.min(1, dt * (o.airborne ? 14 : 9));
    for (const k of LOCO) {
      const a = this.actions[k];
      if (!a) continue;
      const w = (this.locoW[k] ?? 0) + ((target[k] ?? 0) - (this.locoW[k] ?? 0)) * ease;
      this.locoW[k] = w;
      if (k === "walk" || k === "jog" || k === "sprint") {
        a.timeScale = 0; // the phase sets the time
        a.time = this.gait * a.getClip().duration;
      } else a.timeScale = 1;
      a.setEffectiveWeight(w * this.baseShow);
      if (!a.isRunning()) a.play();
    }
  }

  /** Where the gait is (0..1 per cycle): footfalls, bob. */
  get gaitPhase() {
    return this.gait;
  }

  private endLoco() {
    if (!this.loco) return;
    this.loco = false;
    for (const k of LOCO) {
      const a = this.actions[k];
      if (!a) continue;
      a.timeScale = 1;
      if (k !== this.baseName) a.fadeOut(0.2);
    }
  }

  /** The upper-body cut of a clip (spine up), so the legs keep walking. */
  private upperAction(name: Pose) {
    let a = this.upper[name];
    if (a) return a;
    const full = this.actions[name];
    if (!full || !this.mixer) return null;
    const src = full.getClip();
    const tracks = src.tracks.filter((t) => UPPER_BONES.test(t.name.split(".")[0]));
    a = this.mixer.clipAction(new THREE.AnimationClip(src.name + "_upper", src.duration, tracks));
    this.upper[name] = a;
    return a;
  }

  /** A one-shot over the base (attack, hit, roll...). Resolves when done. */
  play(name: Pose, speed = 1, hold = false): Promise<void> {
    if (!this.ready) return Promise.resolve();
    // while the player is moving, swings and flinches play on the upper body
    // only and the legs keep their gait; everything else takes the whole body
    const layered = this.loco && UPPER_ONLY.has(name);
    const a = layered ? this.upperAction(name) : this.actions[name];
    if (!a) return Promise.resolve();
    if (this.oneShot && this.oneShot !== a) this.oneShot.fadeOut(0.1);
    this.oneShot = a;
    this.oneShotFull = !layered && this.loco;
    a.reset();
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.timeScale = speed;
    // weights are averaged per bone: a heavy one-shot wins the bones it has
    a.setEffectiveWeight(layered ? 12 : 1).fadeIn(0.08).play();
    return new Promise((done) => {
      const end = (e: { action: THREE.AnimationAction }) => {
        if (e.action !== a) return;
        this.mixer!.removeEventListener("finished", end);
        if (!hold) {
          a.fadeOut(0.18);
          if (this.oneShot === a) this.oneShot = null;
        }
        done();
      };
      this.mixer!.addEventListener("finished", end);
    });
  }

  /** Hold a one-shot at a point in it (0..1 of the clip): a wind-up drawn and kept there. */
  holdAt(name: Pose, frac: number) {
    if (!this.ready) return;
    const layered = this.loco && UPPER_ONLY.has(name);
    const a = layered ? this.upperAction(name) : this.actions[name];
    if (!a) return;
    if (this.oneShot !== a) {
      if (this.oneShot) this.oneShot.fadeOut(0.12);
      this.oneShot = a;
      this.oneShotFull = !layered && this.loco;
      a.reset();
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
      a.setEffectiveWeight(layered ? 12 : 1).fadeIn(0.12).play();
    }
    a.timeScale = 0;
    a.time = frac * a.getClip().duration;
  }

  /** Drop any held one-shot (after a death pose, on a respawn). */
  clear() {
    if (!this.oneShot) return;
    this.oneShot.fadeOut(0.2);
    this.oneShot = null;
  }

  /** True while a one-shot is playing. */
  get busy() {
    return !!this.oneShot;
  }

  /** Glowing eyes (the Hollow); 0 for none. */
  glow(color: number, intensity: number) {
    this.eyeGlow = intensity;
    this.eyes.emissive?.setHex(color);
    this.eyes.emissiveIntensity = intensity;
  }

  bone(name: string) {
    return this.bones[name];
  }

  /** Extra head turn on top of the clip (radians): yaw about the body's up
   *  axis, pitch nodding down (+). Eased, so cutscenes can just set targets. */
  lookYaw = 0;
  lookPitch = 0;
  private yawNow = 0;
  private pitchNow = 0;

  update(dt: number) {
    this.mixer?.update(dt);
    if (this.mixer && !this.scaled) {
      this.scaled = true;
      for (const [n, s] of Object.entries(this.boneScale)) this.bones[n]?.scale.setScalar(s);
    }
    if (this.mixer && this.root.visible) {
      // where the clip put each foot, before any held posture moves the hips
      const fl = this.bones.foot_l, fr = this.bones.foot_r;
      const watch = !!(fl && fr && (this.pose || this.stoop || this.guardPose || this.ground));
      if (watch) {
        this.clipL = fl.getWorldPosition(Person.ia).y;
        this.clipR = fr.getWorldPosition(Person.ia).y;
      }
      if (this.pose) this.pose(this);
      if (this.stoop) {
        this.bend("spine_02", "x", this.stoop * 0.5);
        this.bend("spine_03", "x", this.stoop * 0.5);
        this.bend("neck_01", "x", -this.stoop * 0.7);
      }
      if (this.guardPose) applyGuard(this, this.bones, this.weapon, this.guardPose);
      // a posture that drops the hips carries the legs down with them: a
      // foot pushed below where the clip had it is lifted back by bending
      // the knee, so a crouch reads as a crouch and not as legs in the soil
      let sunk = 0;
      if (watch) {
        this.sinkL = Math.max(0, this.clipL - fl.getWorldPosition(Person.ia).y);
        this.sinkR = Math.max(0, this.clipR - fr.getWorldPosition(Person.ia).y);
        sunk = Math.max(this.sinkL, this.sinkR);
      }
      if ((this.ground && this.ikW > 0.01) || sunk > 0.006) this.plantFeet(dt);
    }
    if (this.glowFrom && this.skinMat) this.skinMat.emissiveIntensity = this.glowFrom.base + this.glowFrom.m.emissiveIntensity * this.glowFrom.gain;
    const k = Math.min(1, dt * 5);
    this.yawNow += (this.lookYaw - this.yawNow) * k;
    this.pitchNow += (this.lookPitch - this.pitchNow) * k;
    if (Math.abs(this.yawNow) + Math.abs(this.pitchNow) > 0.002) this.turnHead();
  }

  private static ia = new THREE.Vector3();
  private static ib = new THREE.Vector3();
  private static ic = new THREE.Vector3();
  private static it = new THREE.Vector3();
  private static iq = new THREE.Quaternion();
  private static iq2 = new THREE.Quaternion();
  private static ix = new THREE.Vector3();
  private static iy = new THREE.Vector3();
  /**
   * Foot planting: the clip was made on a flat floor. Where the ground under
   * a foot is higher or lower than under the hips, the hips drop to let the
   * lower foot reach, and each leg bends (two-bone IK, the law of cosines,
   * after Daniel Holden's "Simple Two Joint IK") to put its foot on the ground.
   */
  private clipL = 0;
  private clipR = 0;
  private sinkL = 0;
  private sinkR = 0;
  private plantFeet(dt: number) {
    const B = this.bones;
    const g = this.ground;
    const rootY = this.root.getWorldPosition(Person.ia).y;
    const k = Math.min(1, dt * 14);
    const off: number[] = [];
    for (const side of ["l", "r"] as const) {
      const f = B["foot_" + side];
      if (!f || !B["calf_" + side] || !B["thigh_" + side]) return;
      f.getWorldPosition(Person.ib);
      let o = g ? g(Person.ib.x, Person.ib.z, rootY + 0.5) - rootY : 0;
      o = THREE.MathUtils.clamp(o, -0.4, 0.4) * (g ? this.ikW : 0);
      if (side === "l") o = this.offL += (o - this.offL) * k;
      else o = this.offR += (o - this.offR) * k;
      off.push(o);
    }
    const drop = Math.min(0, off[0], off[1]);
    if (drop < -0.005) this.lower(-drop);
    B.pelvis?.updateMatrixWorld(true);
    for (const [i, side] of (["l", "r"] as const).entries()) {
      // how far this foot must come up from where the lowered hips left it
      // (the terrain's share, and whatever a held posture pushed it down)
      const rise = off[i] - drop + (i === 0 ? this.sinkL : this.sinkR);
      if (rise < 0.004) continue;
      const a = B["thigh_" + side];
      const b = B["calf_" + side];
      const c = B["foot_" + side];
      const A = a.getWorldPosition(Person.ia);
      const Bk = b.getWorldPosition(Person.ib);
      const C = c.getWorldPosition(Person.ic);
      const T = Person.it.copy(C);
      T.y += rise;
      const lab = A.distanceTo(Bk);
      const lcb = Bk.distanceTo(C);
      const lat = THREE.MathUtils.clamp(A.distanceTo(T), 0.01, lab + lcb - 0.01);
      const acos = (v: number) => Math.acos(THREE.MathUtils.clamp(v, -1, 1));
      const ca = Person.ix.subVectors(C, A).normalize();
      const ba = Person.iy.subVectors(Bk, A).normalize();
      const ac_ab_0 = acos(ca.dot(ba));
      const ab = ba.clone().negate();
      const cb = C.clone().sub(Bk).normalize();
      const ba_bc_0 = acos(ab.dot(cb));
      const ta = T.clone().sub(A).normalize();
      const ac_at_0 = acos(ca.dot(ta));
      const ac_ab_1 = acos((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat));
      const ba_bc_1 = acos((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb));
      const axis0 = ca.clone().cross(ba);
      if (axis0.lengthSq() < 1e-8) axis0.set(1, 0, 0).applyQuaternion(this.body.getWorldQuaternion(Person.iq)); // leg dead straight: bend at the body's left-right
      axis0.normalize();
      const axis1 = ca.clone().cross(ta);
      const aG = a.getWorldQuaternion(Person.iq).invert();
      const bG = b.getWorldQuaternion(Person.iq2).invert();
      // world order: open the triangle about the knee's plane first, then
      // swing the whole leg onto the target (both axes in the leg's frame before either turn)
      if (axis1.lengthSq() > 1e-10) a.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axis1.normalize().applyQuaternion(aG), ac_at_0));
      a.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axis0.clone().applyQuaternion(aG), ac_ab_1 - ac_ab_0));
      b.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axis0.applyQuaternion(bG), ba_bc_1 - ba_bc_0));
      a.updateMatrixWorld(true);
    }
  }

  private static qa = new THREE.Quaternion();
  private static qb = new THREE.Quaternion();
  private static qp = new THREE.Quaternion();
  private static ax = new THREE.Vector3();
  /** Spread the turn over neck and head, in the body's own frame. */
  private turnHead() {
    const rootQ = this.root.getWorldQuaternion(Person.qa.clone());
    for (const [name, w] of [
      ["neck_01", 0.4],
      ["Head", 0.6],
    ] as const) {
      const b = this.bones[name];
      if (!b?.parent) continue;
      const up = Person.ax.set(0, 1, 0).applyQuaternion(rootQ);
      const turn = Person.qb.setFromAxisAngle(up, this.yawNow * w);
      const side = Person.ax.set(1, 0, 0).applyQuaternion(rootQ);
      turn.multiply(new THREE.Quaternion().setFromAxisAngle(side, this.pitchNow * w));
      // world-space turn -> the bone's parent space
      const pq = b.parent.getWorldQuaternion(Person.qp);
      const local = pq.clone().invert().multiply(turn).multiply(pq);
      b.quaternion.premultiply(local);
    }
  }
}

/** Every Person in the scene updates from one place (people join on creation;
 *  only those in the scene and visible are animated). */
export function track(p: Person) {
  live.add(p);
  return p;
}
export function untrack(p: Person) {
  live.delete(p);
}
export function updatePeople(dt: number) {
  for (const p of live) if (p.root.parent && p.root.visible) p.update(dt);
}

/** The Hollow's carved bone mask, shaped for a real face (goes on Person.head).
 *  Returns the group and the eye material, which glows through the holes. */
export function boneMask(color: number, eye: number) {
  const g = new THREE.Group();
  const bone = new THREE.MeshStandardMaterial({ color, roughness: 0.62 });
  // a shallow shell over the face: front half of a squashed sphere
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.1, 28, 18, 0, Math.PI, 0.12, Math.PI * 0.8), bone);
  shell.scale.set(1.12, 1.32, 1.2);
  shell.position.set(0, -0.012, 0.035);
  g.add(shell);
  // brow ridge and a crude nose bridge
  const brow = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 16, Math.PI), bone);
  brow.position.set(0, 0.03, 0.15);
  brow.scale.set(1.05, 0.5, 1);
  g.add(brow);
  const eyes = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: eye, emissiveIntensity: 2.2 });
  for (const x of [-1, 1]) {
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.017, 14), eyes);
    hole.position.set(x * 0.036, 0.004, 0.153);
    hole.scale.y = 0.7;
    hole.rotation.y = x * 0.25;
    g.add(hole);
  }
  // a painted slash
  const paint = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.16, 0.004), new THREE.MeshStandardMaterial({ color: 0x6e1a1c, roughness: 0.8 }));
  paint.position.set(0.03, -0.02, 0.151);
  paint.rotation.z = 0.35;
  g.add(paint);
  g.traverse((m) => ((m as THREE.Mesh).castShadow = true));
  return { mask: g, eyes, bone };
}
