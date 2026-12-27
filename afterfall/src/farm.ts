// STORY: THE FARMHOUSE. Open world, the south-west farmland.
// The night the county left, June Brandt put her daughter on Rosa's school
// bus and stayed. Her husband Walt was sick, the kind of sick the radio said
// not to go back for, so she chained him in the barn where she could reach
// him and kept the kitchen radio playing the evacuation order on tape. Her
// letter says: if the radio's still on, I'm still changing the batteries and
// I'm still me. Nine years on the radio is still on. Piper, the collie, has
// never left the barn doors.
//
// Built to real proportions: an I-house (two storeys, one room deep, side
// gables, 11 x 6 m), a gambrel barn (12 x 18 m, 4.8 m walls), two 18 ft grain
// bins in 44 in corrugated rings under 30 degree roofs, a farm windmill, and a
// border collie 53 cm at the shoulder.
//
// Progress lives in save.flags: farm = letter | key | open | done, farmArrive,
// farmHeard, farmRadio = off, farmDog = calm, farmDogSeen, farmTried,
// farmJune = closed | unchained.

import * as THREE from "three";
import { surface } from "./surface";
import { peeling } from "./peel";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { type Interact, LOW, persist, player, say, sfx, state, toast, voice, world } from "./ctx";
import { choose } from "./choice";
import { reward } from "./economy";
import { showNote } from "./history";
import { mutate } from "./monsters";
import { FARM, farmY, LANE, yardDist } from "./open";
import { Person } from "./people";
import { trustAdd } from "./rhea";
import { save } from "./save";
import * as S from "./script";
import { addSolid, pushOut, removeSolid, type Solid, solidTop } from "./solids";
import { heightAt } from "./world";

// ---------------------------------------------------------------- layout (farm-local metres; -z is south)
const F = 0.55; // the house floor, on its stone foundation
const H1 = 2.75; // ground-floor ceiling
const HW = 11; // house width (x)
const HD = 6; // house depth (z)
const T = 0.16; // wall thickness
const BARN = { x: 32, z: 12 }; // barn centre; its doors face west-ish, toward the house (-x)
const BL = 18;
const BW = 12;
const SW = 4.8; // barn side-wall height
const DOG_GUARD = { x: 21.3, z: 12.2 };
const JUNE = { x: 33.2, z: 13.35 };
const WALT = { x: 33.42, z: 12.0 };
const DOG_REST = { x: 32.25, z: 12.7 };

let G: THREE.Group | null = null;
const Y = () => farmY();
const W = (lx: number, ly: number, lz: number) => new THREE.Vector3(FARM.x + lx, Y() + ly, FARM.z + lz);
const local = (p: THREE.Vector3) => ({ x: p.x - FARM.x, y: p.y - Y(), z: p.z - FARM.z });

const available = () => state.mode === "story" && state.exited && !!save.flags.settlementFound;
const step = () => String(save.flags.farm ?? "");
const has = (...s: string[]) => s.includes(step());

// ---------------------------------------------------------------- textures
let seed = 9;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
function tex(w: number, h: number, draw: (x: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** lapped clapboard, 7 boards a metre, the white gone grey in streaks */
const clapTex = () =>
  tex(256, 256, (x, w, h) => {
    const n = 7;
    const bh = h / n;
    for (let i = 0; i < n; i++) {
      const y = i * bh;
      const g = x.createLinearGradient(0, y, 0, y + bh);
      g.addColorStop(0, "#ecebe4");
      g.addColorStop(0.82, "#d5d2c7");
      g.addColorStop(0.94, "#a9a597");
      g.addColorStop(1, "#5f5b50");
      x.fillStyle = g;
      x.fillRect(0, y, w, bh);
      x.fillStyle = "rgba(60,56,46,0.4)";
      x.fillRect(Math.floor(rnd() * w), y, 1.5, bh);
    }
    for (let k = 0; k < 140; k++) {
      x.fillStyle = `rgba(96,90,76,${0.12 + rnd() * 0.3})`;
      x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 6 + rnd() * 40);
    }
  });
/** vertical barn boards, red oxide, sun-bleached, battens on the joints */
const barnTex = () =>
  tex(256, 256, (x, w, h) => {
    const n = 8;
    const bw = w / n;
    for (let i = 0; i < n; i++) {
      const l = 0.85 + rnd() * 0.3;
      x.fillStyle = `rgb(${Math.round(122 * l)},${Math.round(40 * l)},${Math.round(30 * l)})`;
      x.fillRect(i * bw, 0, bw, h);
      for (let k = 0; k < 30; k++) {
        x.fillStyle = `rgba(${rnd() < 0.5 ? "70,30,24" : "170,120,100"},${0.08 + rnd() * 0.18})`;
        x.fillRect(i * bw + rnd() * bw, rnd() * h, 1, 10 + rnd() * 60);
      }
      x.fillStyle = "rgba(40,14,10,0.85)";
      x.fillRect(i * bw, 0, 3, h);
      x.fillStyle = "rgba(150,70,56,0.5)";
      x.fillRect(i * bw + 3, 0, 1, h);
    }
    // weathering: the paint's gone to grey wood low down, where the rain splashes
    const g = x.createLinearGradient(0, h * 0.75, 0, h);
    g.addColorStop(0, "rgba(90,80,70,0)");
    g.addColorStop(1, "rgba(90,80,70,0.45)");
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
  });
/** standing-seam roof steel, the galvanising gone to rust in runs */
const tinTex = () =>
  tex(256, 256, (x, w, h) => {
    x.fillStyle = "#6c6e6c";
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) {
      x.fillStyle = "rgba(25,25,25,0.6)";
      x.fillRect((i * w) / 6, 0, 2, h);
      x.fillStyle = "rgba(200,200,195,0.35)";
      x.fillRect((i * w) / 6 + 2, 0, 2, h);
    }
    for (let k = 0; k < 40; k++) {
      x.fillStyle = `rgba(${120 + rnd() * 40},${60 + rnd() * 20},30,${0.15 + rnd() * 0.3})`;
      x.fillRect(rnd() * w, rnd() * h * 0.6, 2 + rnd() * 6, 30 + rnd() * 120);
    }
  });
/** 44-inch corrugated bin sheet: ribs every 4 inches, bolt lines at the laps */
const corrTex = () =>
  tex(64, 256, (x, w, h) => {
    const ribs = 11;
    for (let i = 0; i < ribs; i++) {
      const y = (i * h) / ribs;
      const g = x.createLinearGradient(0, y, 0, y + h / ribs);
      g.addColorStop(0, "#b9bcbb");
      g.addColorStop(0.5, "#7c807f");
      g.addColorStop(1, "#c9cbc8");
      x.fillStyle = g;
      x.fillRect(0, y, w, h / ribs);
    }
    x.fillStyle = "rgba(40,40,40,0.7)";
    for (let k = 0; k < 4; k++) x.fillRect(k * 16 + 7, h - 4, 2, 2);
    for (let k = 0; k < 6; k++) {
      x.fillStyle = `rgba(130,80,40,${0.1 + rnd() * 0.2})`;
      x.fillRect(rnd() * w, rnd() * h, 2, 20 + rnd() * 50);
    }
  });
const boardsTex = () =>
  tex(256, 256, (x, w, h) => {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const l = 0.85 + rnd() * 0.25;
      x.fillStyle = `rgb(${Math.round(120 * l)},${Math.round(88 * l)},${Math.round(58 * l)})`;
      x.fillRect(0, (i * h) / n, w, h / n);
      x.fillStyle = "rgba(30,20,12,0.7)";
      x.fillRect(0, (i * h) / n, w, 2);
      x.fillRect(Math.floor(rnd() * w), (i * h) / n, 2, h / n);
    }
  });
/** faded kitchen wallpaper: a small sprig on cream */
const paperTex = () =>
  tex(128, 128, (x, w, h) => {
    x.fillStyle = "#d8cfb4";
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const cx = i * 32 + (j % 2) * 16 + 8;
        const cy = j * 32 + 10;
        x.fillStyle = "rgba(110,130,90,0.5)";
        x.fillRect(cx, cy, 2, 10);
        x.fillStyle = "rgba(170,80,70,0.5)";
        x.beginPath();
        x.arc(cx + 1, cy, 3, 0, 6.3);
        x.fill();
      }
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(90,70,40,0.15)");
    g.addColorStop(1, "rgba(90,70,40,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
  });
const stoneTex = () =>
  tex(256, 128, (x, w, h) => {
    x.fillStyle = "#4a4640";
    x.fillRect(0, 0, w, h);
    let y = 0;
    while (y < h) {
      const rh = 18 + rnd() * 14;
      let xx = -rnd() * 30;
      while (xx < w) {
        const rw = 26 + rnd() * 34;
        const l = 70 + rnd() * 40;
        x.fillStyle = `rgb(${l + 8},${l + 4},${l - 4})`;
        x.fillRect(xx + 2, y + 2, rw - 4, rh - 4);
        xx += rw;
      }
      y += rh;
    }
  });
function textTex(lines: string[], w: number, h: number, bg: string, fg: string, font: string) {
  const t = tex(w, h, (x) => {
    x.fillStyle = bg;
    x.fillRect(0, 0, w, h);
    x.fillStyle = fg;
    x.font = font;
    x.textAlign = "center";
    x.textBaseline = "middle";
    lines.forEach((l, i) => x.fillText(l, w / 2, ((i + 0.5) * h) / lines.length));
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** world-space-ish UVs on a box so textures tile at `tile` metres */
function boxUV(g: THREE.BufferGeometry, tile: number, ox = 0, oy = 0, oz = 0) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    let u: number;
    let v: number;
    if (ax >= ay && ax >= az) [u, v] = [p.getZ(i) + oz, p.getY(i) + oy];
    else if (ay >= az) [u, v] = [p.getX(i) + ox, p.getZ(i) + oz];
    else [u, v] = [p.getX(i) + ox, p.getY(i) + oy];
    uv.setXY(i, u / tile, v / tile);
  }
  uv.needsUpdate = true;
  return g;
}

const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
interface Mats {
  clap: THREE.Material;
  paper: THREE.Material;
  barn: THREE.Material;
  tin: THREE.Material;
  corr: THREE.Material;
  boards: THREE.Material;
  stone: THREE.Material;
  trim: THREE.Material;
  white: THREE.Material;
  ceiling: THREE.Material;
  wood: THREE.Material;
  dark: THREE.Material;
  glass: THREE.Material;
  metal: THREE.Material;
  rust: THREE.Material;
  hay: THREE.Material;
  enamel: THREE.Material;
  black: THREE.Material;
  china: THREE.Material;
  cloth: THREE.Material[];
  brick: THREE.Material;
  concrete: THREE.Material;
}
let M: Mats;
function mats(): Mats {
  return {
    clap: peeling(std(0xffffff, { map: clapTex(), roughness: 0.9 }), { ground: Y() + 0.3, amount: 0.5, boards: 7 }),
    paper: std(0xffffff, { map: paperTex(), roughness: 0.95 }),
    barn: peeling(std(0xffffff, { map: barnTex(), roughness: 0.92 }), { ground: Y() + 0.1, amount: 0.36 }),
    tin: std(0xffffff, { map: tinTex(), roughness: 0.5, metalness: 0.55 }),
    corr: std(0xffffff, { map: corrTex(), roughness: 0.4, metalness: 0.7 }),
    boards: std(0xffffff, { map: boardsTex(), roughness: 0.8 }),
    stone: std(0xffffff, { map: stoneTex(), roughness: 1 }),
    trim: peeling(std(0xb4afa2, { roughness: 0.9 }), { ground: Y() + 0.3, amount: 0.4 }), // weathered white paint: bright enough, not a lamp under the flashlight
    white: peeling(std(0xbcb7aa, { roughness: 0.88 }), { ground: Y() + 0.3, amount: 0.35 }),
    ceiling: std(0x8a8476, { roughness: 1 }),
    wood: std(0x6e5034, { roughness: 0.78 }),
    dark: std(0x2a241e, { roughness: 0.9 }),
    glass: std(0x10151a, { roughness: 0.1, metalness: 0.5 }),
    metal: std(0x5a5d60, { roughness: 0.45, metalness: 0.75 }),
    rust: std(0x5e3a24, { roughness: 0.8, metalness: 0.35 }),
    hay: std(0xb59a58, { roughness: 1 }),
    enamel: std(0xd9d3c0, { roughness: 0.35 }),
    black: std(0x161616, { roughness: 0.6 }),
    china: std(0xece8de, { roughness: 0.35 }),
    cloth: [0x6a2f2a, 0x3d4b5e, 0x7d7a52, 0xb7a88a].map((c) => std(c, { roughness: 1 })),
    brick: surface(std(0x7a4636, { roughness: 0.95 }), "brick", { hue: 0.4 }),
    concrete: surface(std(0x8a8780, { roughness: 1 }), "concrete"),
  };
}

// ---------------------------------------------------------------- pieces
function box(p: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, ry = 0, tile = 0) {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (tile) boxUV(geo, tile, x, y, z);
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  mesh.castShadow = mesh.receiveShadow = true;
  p.add(mesh);
  return mesh;
}
const solid = (w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, footing: "wood" | "rock" | "metal" | "dirt" = "wood") =>
  addSolid(G, w, h, d, x, y, z, { rot: [0, ry, 0], footing });

/** A wall along its own x (centred), outer face toward +z, with openings. */
function wall(len: number, h: number, holes: { x0: number; x1: number; y0: number; y1: number }[], outer: THREE.Material, inner: THREE.Material) {
  const g = new THREE.Group();
  const add = (x0: number, x1: number, y0: number, y1: number) => {
    if (x1 - x0 < 0.01 || y1 - y0 < 0.01) return;
    const geo = new THREE.BoxGeometry(x1 - x0, y1 - y0, T);
    boxUV(geo, 1.4, (x0 + x1) / 2, (y0 + y1) / 2, 0);
    const m = new THREE.Mesh(geo, outer);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    if (inner !== outer) {
      const pg = new THREE.PlaneGeometry(x1 - x0, y1 - y0);
      boxUV(pg, 1.4, (x0 + x1) / 2, (y0 + y1) / 2, 0);
      const ip = new THREE.Mesh(pg, inner);
      ip.position.set((x0 + x1) / 2, (y0 + y1) / 2, -T / 2 - 0.004);
      ip.rotation.y = Math.PI;
      ip.receiveShadow = true;
      g.add(ip);
    }
  };
  let cur = -len / 2;
  for (const o of [...holes].sort((a, b) => a.x0 - b.x0)) {
    add(cur, o.x0, 0, h);
    add(o.x0, o.x1, 0, o.y0);
    add(o.x0, o.x1, o.y1, h);
    cur = o.x1;
  }
  add(cur, len / 2, 0, h);
  return g;
}
/** A double-hung sash window in an opening: casing, sill, two sashes, glass. */
function sash(p: THREE.Object3D, x: number, y0: number, y1: number, w: number, curtain?: THREE.Material) {
  const h = y1 - y0;
  const f = (fw: number, fh: number, fx: number, fy: number, d = T + 0.06) => box(p, fw, fh, d, M.trim, fx, fy, 0);
  f(w + 0.24, 0.1, x, y1 + 0.05);
  f(0.1, h, x - w / 2 - 0.05, (y0 + y1) / 2);
  f(0.1, h, x + w / 2 + 0.05, (y0 + y1) / 2);
  f(w, 0.05, x, (y0 + y1) / 2 + 0.02, 0.06); // the meeting rail
  f(0.03, h, x, (y0 + y1) / 2, 0.05); // muntins: two-over-two
  const sill = box(p, w + 0.3, 0.05, T + 0.2, M.trim, x, y0 - 0.02, 0.05);
  sill.castShadow = false;
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), M.glass);
  pane.position.set(x, (y0 + y1) / 2, 0.01);
  p.add(pane);
  const back = pane.clone();
  back.rotation.y = Math.PI;
  back.position.z = -0.01;
  p.add(back);
  if (curtain)
    for (const s of [-1, 1]) {
      const c = box(p, w * 0.28, h + 0.1, 0.02, curtain, x + s * (w * 0.37), (y0 + y1) / 2 + 0.04, -T / 2 - 0.04);
      c.castShadow = false;
    }
}
function chair(p: THREE.Object3D, x: number, z: number, ry: number, m = M.wood) {
  const c = new THREE.Group();
  box(c, 0.42, 0.04, 0.42, m, 0, 0.46, 0);
  box(c, 0.42, 0.05, 0.03, m, 0, 0.95, -0.19);
  for (const k of [-0.13, 0, 0.13]) box(c, 0.025, 0.46, 0.025, m, k, 0.71, -0.19);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(c, 0.035, 0.46, 0.035, m, sx * 0.18, 0.23, sz * 0.18);
  c.position.set(x, 0, z);
  c.rotation.y = ry;
  p.add(c);
  return c;
}

// ---------------------------------------------------------------- the house
let radioDial: THREE.MeshStandardMaterial | null = null;
let houseLight: THREE.PointLight | null = null;
let keyMesh: THREE.Object3D | null = null;
let letterMesh: THREE.Object3D | null = null;

function house(g: THREE.Group) {
  const h = new THREE.Group();
  g.add(h);
  const curtain = std(0xc9b48a, { roughness: 1, side: THREE.DoubleSide });
  // the stone foundation, the floor on it
  box(h, HW + 0.1, F, HD + 0.1, M.stone, 0, F / 2, 0, 0, 1.6);
  solid(HW, F, HD, 0, F / 2, 0, 0, "rock");
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HW - 2 * T, HD - 2 * T), M.boards);
  boxUV(floor.geometry, 1.2);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = F + 0.006;
  floor.receiveShadow = true;
  h.add(floor);
  // ground-floor walls (openings in each wall's own x)
  const win = (x: number, w = 0.9) => ({ x0: x - w / 2, x1: x + w / 2, y0: 0.82, y1: 2.25 });
  const at = (wg: THREE.Group, x: number, z: number, ry: number) => {
    wg.position.set(x, F, z);
    wg.rotation.y = ry;
    h.add(wg);
    return wg;
  };
  // front (faces -z): its own x runs opposite the house's
  const front = at(wall(HW, H1, [{ x0: -0.5, x1: 0.5, y0: 0, y1: 2.1 }, win(3.4), win(-3.2)], M.clap, M.paper), 0, -HD / 2 + T / 2, Math.PI);
  sash(front, 3.4, 0.82, 2.25, 0.9, curtain);
  sash(front, -3.2, 0.82, 2.25, 0.9, curtain);
  const back = at(wall(HW, H1, [win(-3.4), win(2.4, 1.0)], M.clap, M.paper), 0, HD / 2 - T / 2, 0);
  sash(back, -3.4, 0.82, 2.25, 0.9, curtain);
  sash(back, 2.4, 1.0, 2.25, 1.0, curtain);
  const east = at(wall(HD - 2 * T, H1, [win(0.4)], M.clap, M.paper), HW / 2 - T / 2, 0, Math.PI / 2);
  sash(east, 0.4, 0.82, 2.25, 0.9, curtain);
  const west = at(wall(HD - 2 * T, H1, [win(-0.4)], M.clap, M.paper), -HW / 2 + T / 2, 0, -Math.PI / 2);
  sash(west, -0.4, 0.82, 2.25, 0.9, curtain);
  // the partition, parlour (west) from kitchen (east), with its doorway
  at(wall(HD - 2 * T, H1, [{ x0: 0.2, x1: 1.1, y0: 0, y1: 2.05 }], M.paper, M.paper), -1.4, 0, Math.PI / 2);
  // wall solids (doorways left open)
  const wy = F + H1 / 2;
  solid(HW / 2 - 0.5, H1, T, -(HW / 2 + 0.5) / 2, wy, -HD / 2 + T / 2);
  solid(HW / 2 - 0.5, H1, T, (HW / 2 + 0.5) / 2, wy, -HD / 2 + T / 2);
  solid(HW, H1, T, 0, wy, HD / 2 - T / 2);
  solid(T, H1, HD, HW / 2 - T / 2, wy, 0);
  solid(T, H1, HD, -HW / 2 + T / 2, wy, 0);
  solid(T, H1, 1.74, -1.4, wy, -1.97); // partition, south of its door
  solid(T, H1, 3.04, -1.4, wy, 1.32); // and north
  // ceiling, upper storey (closed: the stairs are blocked), roof
  box(h, HW - 2 * T, 0.12, HD - 2 * T, M.ceiling, 0, F + H1 + 0.06, 0);
  const U = 2.6;
  const upper = new THREE.BoxGeometry(HW, U, HD);
  boxUV(upper, 1.4, 0, F + H1 + U / 2, 0);
  const up = new THREE.Mesh(upper, M.clap);
  up.position.y = F + H1 + U / 2;
  up.castShadow = up.receiveShadow = true;
  h.add(up);
  box(h, HW + 0.08, 0.1, HD + 0.08, M.trim, 0, F + H1 + 0.02, 0); // the belt course
  // upper windows: three across the front, two behind, one each gable
  const upWin = (x: number, z: number, ry: number) => {
    const wg = new THREE.Group();
    wg.position.set(x, F + H1 + 0.1, z);
    wg.rotation.y = ry;
    h.add(wg);
    sash(wg, 0, 0.55, 1.85, 0.85, curtain);
  };
  for (const x of [-3.2, 0, 3.4]) upWin(x, -HD / 2 - 0.005, Math.PI);
  for (const x of [-3.4, 2.4]) upWin(x, HD / 2 + 0.005, 0);
  upWin(HW / 2 + 0.005, 0, Math.PI / 2);
  upWin(-HW / 2 - 0.005, 0, -Math.PI / 2);
  // the roof: side gables, an 8-in-12 pitch, standing-seam steel
  const E = F + H1 + U;
  const run = HD / 2 + 0.45;
  const rise = (HD / 2) * (8 / 12);
  const ang = Math.atan2(rise, HD / 2);
  const slope = run / Math.cos(ang);
  for (const s of [-1, 1]) {
    const r = box(h, HW + 0.7, 0.07, slope, M.tin, 0, E + rise - (Math.sin(ang) * slope) / 2 + 0.05, (s * Math.cos(ang) * slope) / 2);
    r.rotation.x = s * ang;
    (r.geometry as THREE.BoxGeometry).computeBoundingBox();
    boxUV(r.geometry, 0.9);
  }
  box(h, HW + 0.72, 0.12, 0.2, M.metal, 0, E + rise + 0.07, 0); // ridge cap
  // the gable triangles
  const tri = new THREE.Shape([new THREE.Vector2(-HD / 2, 0), new THREE.Vector2(HD / 2, 0), new THREE.Vector2(0, rise)]);
  for (const s of [-1, 1]) {
    const geo = new THREE.ShapeGeometry(tri);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 1.4, uv.getY(i) / 1.4);
    const m = new THREE.Mesh(geo, M.clap);
    // (a clone doesn't carry the shader hook: peel it again)
    m.material = peeling((M.clap as THREE.MeshStandardMaterial).clone(), { ground: Y() + 0.3, amount: 0.5, boards: 7 });
    (m.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    m.position.set((s * HW) / 2, E, 0);
    m.rotation.y = (s * Math.PI) / 2;
    h.add(m);
  }
  // the chimney at the kitchen end, brick
  box(h, 0.7, rise + 1.6, 0.6, M.brick, HW / 2 - 0.9, E + (rise + 1.6) / 2 - 0.2, 0.9);
  box(h, 0.82, 0.1, 0.72, M.concrete, HW / 2 - 0.9, E + rise + 1.4, 0.9);
  // corner boards
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(h, 0.14, E - F, 0.14, M.trim, sx * (HW / 2 + 0.01), F + (E - F) / 2, sz * (HD / 2 + 0.01));
  // the front door, standing open
  const door = new THREE.Group();
  door.position.set(0.48, F, -HD / 2 + T / 2);
  box(door, 0.94, 2.06, 0.05, M.white, -0.47, 1.03, 0);
  for (const y of [0.55, 1.45]) box(door, 0.7, 0.6, 0.065, M.trim, -0.47, y, 0);
  door.rotation.y = -1.25;
  h.add(door);

  // the porch: full width, 2.4 m deep, under a shed roof on turned posts
  const PD = 2.4;
  const PZ = -HD / 2 - PD / 2;
  const PY = F - 0.1;
  box(h, HW, 0.08, PD, M.boards, 0, PY - 0.04, PZ, 0, 1.2);
  box(h, HW, PY - 0.08, PD - 0.2, M.stone, 0, (PY - 0.08) / 2, PZ + 0.05, 0, 1.6);
  solid(HW, PY, PD, 0, PY / 2, PZ);
  // three steps down to the yard, 15 cm risers
  const sr = PY / 3;
  for (let i = 0; i < 3; i++) {
    const top = sr * (i + 1);
    const z = -HD / 2 - PD - 0.3 * (3 - i) + 0.15;
    box(h, 1.7, top, 0.3, M.boards, 0, top / 2, z);
    solid(1.7, top, 0.3, 0, top / 2, z);
  }
  const postX = [-5.3, -2.7, -0.95, 0.95, 2.7, 5.3];
  for (const x of postX) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 2.5, 10), M.white);
    p.position.set(x, PY + 1.25, -HD / 2 - PD + 0.15);
    p.castShadow = true;
    h.add(p);
    solid(0.16, 2.5, 0.16, x, PY + 1.25, -HD / 2 - PD + 0.15);
  }
  // railing between the posts (not across the steps): top rail, bottom rail, balusters
  const balG = new THREE.BoxGeometry(0.035, 0.78, 0.035);
  const bal: THREE.Matrix4[] = [];
  const rail = (x0: number, x1: number, z: number) => {
    const len = x1 - x0;
    box(h, len, 0.06, 0.09, M.white, (x0 + x1) / 2, PY + 0.88, z);
    box(h, len, 0.05, 0.07, M.white, (x0 + x1) / 2, PY + 0.1, z);
    for (let x = x0 + 0.1; x < x1 - 0.05; x += 0.12) bal.push(new THREE.Matrix4().makeTranslation(x, PY + 0.49, z));
    solid(len, 0.95, 0.1, (x0 + x1) / 2, PY + 0.47, z);
  };
  const fz = -HD / 2 - PD + 0.15;
  rail(-5.3, -0.95, fz);
  rail(0.95, 5.3, fz);
  const balIM = new THREE.InstancedMesh(balG, M.white, bal.length);
  bal.forEach((m, i) => balIM.setMatrixAt(i, m));
  h.add(balIM);
  // the porch roof: steel on a slight fall
  const pr = box(h, HW + 0.4, 0.06, PD + 0.4, M.tin, 0, F + H1 - 0.15, PZ - 0.15);
  pr.rotation.x = -0.14;
  box(h, HW + 0.4, 0.16, 0.06, M.white, 0, F + H1 - 0.42, -HD / 2 - PD - 0.04); // fascia
  // a swing at the west end, chains up to the roof
  const swing = new THREE.Group();
  box(swing, 1.3, 0.05, 0.48, M.wood, 0, 0.45, 0);
  box(swing, 1.3, 0.42, 0.04, M.wood, 0, 0.7, 0.22);
  for (const s of [-1, 1]) box(swing, 0.015, F + H1 - 0.2 - PY - 0.45, 0.015, M.metal, s * 0.62, 0.45 + (F + H1 - 0.2 - PY - 0.45) / 2, 0);
  swing.position.set(-4.0, PY, -HD / 2 - 0.55);
  swing.rotation.y = Math.PI;
  h.add(swing);

  // ---------------- the kitchen (east room)
  // the range: cream enamel, a black top, its pipe into the chimney
  const range = new THREE.Group();
  box(range, 1.0, 0.86, 0.66, M.enamel, 0, 0.43, 0);
  box(range, 1.04, 0.04, 0.7, M.black, 0, 0.88, 0);
  box(range, 1.0, 0.5, 0.1, M.enamel, 0, 1.15, 0.29);
  for (const x of [-0.25, 0.25]) for (const z of [-0.12, 0.12]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 16), M.dark);
    b.position.set(x, 0.905, z);
    range.add(b);
  }
  box(range, 0.4, 0.3, 0.02, M.black, -0.2, 0.45, -0.335); // oven door glass
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, H1 - 1.4, 12), M.black);
  pipe.position.set(0.2, 1.4 + (H1 - 1.4) / 2, 0.2);
  range.add(pipe);
  range.position.set(4.55, F, HD / 2 - T - 0.36);
  h.add(range);
  solid(1.0, 0.9, 0.66, 4.55, F + 0.45, HD / 2 - T - 0.36);
  // the key board, by the stove
  const kb = box(h, 0.36, 0.2, 0.02, M.wood, 3.75, F + 1.55, HD / 2 - T - 0.01);
  kb.castShadow = false;
  for (const x of [-0.12, 0, 0.12]) box(h, 0.01, 0.01, 0.04, M.metal, 3.75 + x, F + 1.52, HD / 2 - T - 0.04);
  keyMesh = new THREE.Group();
  box(keyMesh, 0.025, 0.07, 0.006, M.metal, 0, -0.04, 0);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.003, 6, 12), M.metal);
  keyMesh.add(ring);
  keyMesh.position.set(3.75, F + 1.5, HD / 2 - T - 0.05);
  h.add(keyMesh);
  // the sink run under the back window
  box(h, 2.4, 0.88, 0.6, M.white, 2.2, F + 0.44, HD / 2 - T - 0.3);
  box(h, 2.46, 0.05, 0.64, M.wood, 2.2, F + 0.9, HD / 2 - T - 0.32);
  box(h, 0.7, 0.02, 0.42, M.metal, 2.4, F + 0.93, HD / 2 - T - 0.32);
  box(h, 0.03, 0.25, 0.03, M.metal, 2.4, F + 1.05, HD / 2 - T - 0.08);
  solid(2.4, 0.92, 0.6, 2.2, F + 0.46, HD / 2 - T - 0.3);
  // dishes left on the drainer, one cup upside down
  for (let i = 0; i < 4; i++) {
    const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.02, 14), M.china);
    pl.position.set(1.4 + i * 0.03, F + 1.03, HD / 2 - T - 0.2);
    pl.rotation.x = Math.PI / 2 - 0.3;
    h.add(pl);
  }
  // the table, four chairs, three places cleared and one set
  const table = new THREE.Group();
  box(table, 1.5, 0.05, 0.92, M.wood, 0, 0.75, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(table, 0.07, 0.73, 0.07, M.wood, sx * 0.68, 0.365, sz * 0.4);
  const cloth = box(table, 1.2, 0.006, 0.7, std(0xd8cfc0, { roughness: 1 }), 0, 0.777, 0);
  cloth.castShadow = false;
  table.position.set(1.7, F, -0.7);
  h.add(table);
  solid(1.5, 0.78, 0.92, 1.7, F + 0.39, -0.7);
  chair(h, 1.7, -0.05, Math.PI).position.y = F;
  chair(h, 1.7, -1.35, 0).position.y = F;
  chair(h, 0.75, -0.7, Math.PI / 2).position.y = F;
  const pulled = chair(h, 2.75, -0.55, -Math.PI / 2 - 0.5);
  pulled.position.y = F;
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.02, 16), M.china);
  plate.position.set(1.7, F + 0.79, -0.25);
  h.add(plate);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.09, 12), M.china);
  cup.position.set(1.92, F + 0.82, -0.2);
  h.add(cup);
  // the letter, under the salt cellar
  letterMesh = new THREE.Group();
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.28), std(0xf0ead8, { roughness: 1 }));
  paper.rotation.x = -Math.PI / 2;
  paper.rotation.z = 0.2;
  letterMesh.add(paper);
  const lines = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.2), new THREE.MeshBasicMaterial({ map: textTex(["Ellie —", "", "~~~ ~~~~ ~~", "~~~~ ~~ ~~~~", "~~ ~~~~~ ~~~", "", "love you past", "the silos", "— Mum"], 128, 160, "#f0ead8", "#2c3a5a", "italic 13px Georgia"), transparent: true, opacity: 0.85 }));
  lines.rotation.x = -Math.PI / 2;
  lines.rotation.z = 0.2;
  lines.position.y = 0.001;
  letterMesh.add(lines);
  const salt = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.07, 10), M.china);
  salt.position.set(0.06, 0.035, -0.08);
  letterMesh.add(salt);
  letterMesh.position.set(1.5, F + 0.781, -0.8);
  h.add(letterMesh);
  // the battery lantern on the table: the room's only light
  const lantern = new THREE.Group();
  box(lantern, 0.12, 0.03, 0.12, M.metal, 0, 0.015, 0);
  const globe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 12), std(0xfff0d0, { emissive: 0xffc070, emissiveIntensity: 0.9, roughness: 0.3 }));
  globe.position.y = 0.09;
  lantern.add(globe);
  box(lantern, 0.12, 0.02, 0.12, M.metal, 0, 0.16, 0);
  lantern.position.set(2.1, F + 0.78, -0.95);
  h.add(lantern);
  houseLight = new THREE.PointLight(0xffb868, 1.4, 9, 1.6);
  houseLight.position.set(2.1, F + 1.0, -0.95);
  h.add(houseLight);
  // the radio on its shelf by the east window, and the can of dead batteries
  box(h, 0.9, 0.03, 0.26, M.wood, HW / 2 - T - 0.13, F + 1.2, -1.7, Math.PI / 2);
  const radio = new THREE.Group();
  const rb = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.24, 0.16, 2, 0.03), std(0x5a3a24, { roughness: 0.6 }));
  rb.position.y = 0.12;
  radio.add(rb);
  box(radio, 0.2, 0.15, 0.01, M.dark, -0.07, 0.12, 0.081);
  radioDial = std(0x2a2520, { emissive: 0xffb050, emissiveIntensity: 1, roughness: 0.4 });
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.04, 14), radioDial);
  dial.position.set(0.1, 0.14, 0.082);
  radio.add(dial);
  const tape = new THREE.Group(); // a cassette deck strapped on top: the order, on a loop
  box(tape, 0.24, 0.06, 0.12, M.black, 0, 0, 0);
  box(tape, 0.1, 0.002, 0.065, std(0x8a8070), 0, 0.031, 0);
  tape.position.set(0, 0.27, 0);
  radio.add(tape);
  radio.position.set(HW / 2 - T - 0.13, F + 1.215, -1.85);
  radio.rotation.y = -Math.PI / 2;
  h.add(radio);
  const can = new THREE.Group();
  const tin = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.32, 16, 1, true), std(0x8a2a22, { roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide }));
  tin.position.y = 0.16;
  can.add(tin);
  const cells: THREE.Matrix4[] = [];
  for (let i = 0; i < 46; i++) {
    const a = rnd() * 6.28;
    const r = rnd() * 0.11;
    const inside = i < 34;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3));
    const pos = inside ? new THREE.Vector3(Math.cos(a) * r, 0.24 + rnd() * 0.1, Math.sin(a) * r) : new THREE.Vector3(Math.cos(a) * (0.16 + rnd() * 0.25), 0.008, Math.sin(a) * (0.16 + rnd() * 0.25));
    cells.push(new THREE.Matrix4().compose(pos, inside ? q : new THREE.Quaternion().setFromEuler(new THREE.Euler(0, a, Math.PI / 2)), new THREE.Vector3(1, 1, 1)));
  }
  const cellIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0165, 0.0165, 0.06, 8), std(0x3a3a3a, { roughness: 0.4, metalness: 0.6 }), cells.length);
  cells.forEach((m, i) => cellIM.setMatrixAt(i, m));
  can.add(cellIM);
  can.position.set(HW / 2 - T - 0.3, F, -2.3);
  h.add(can);
  // a calendar on the partition: October, crossed off to the 14th
  const cal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.5),
    std(0xffffff, {
      map: tex(128, 192, (x) => {
        x.fillStyle = "#efe9da";
        x.fillRect(0, 0, 128, 192);
        x.fillStyle = "#6a8a5a";
        x.fillRect(0, 0, 128, 70);
        x.fillStyle = "#2a2a2a";
        x.font = "bold 16px Arial";
        x.textAlign = "center";
        x.fillText("OCTOBER", 64, 90);
        x.font = "9px Arial";
        for (let d = 1; d <= 31; d++) {
          const cx = 12 + ((d - 1) % 7) * 17;
          const cy = 108 + Math.floor((d - 1) / 7) * 16;
          x.fillStyle = "#2a2a2a";
          x.fillText(String(d), cx, cy);
          if (d <= 14) {
            x.strokeStyle = "#8a2a22";
            x.beginPath();
            x.moveTo(cx - 5, cy - 7);
            x.lineTo(cx + 5, cy + 2);
            x.stroke();
          }
        }
      }),
      roughness: 1,
    }),
  );
  cal.position.set(-1.4 + T / 2 + 0.006, F + 1.55, -1.6);
  cal.rotation.y = Math.PI / 2;
  h.add(cal);
  // Piper's bowl, by the back wall, still filled
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.07, 16), std(0x3a5a8a, { roughness: 0.4, metalness: 0.5 }));
  bowl.position.set(0.0, F + 0.035, HD / 2 - T - 0.35);
  h.add(bowl);

  // ---------------- the parlour (west room)
  const sofa = new THREE.Group();
  const upholst = std(0x5a6a4a, { roughness: 1 });
  const seat = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.42, 0.85, 2, 0.06), upholst);
  seat.position.y = 0.25;
  sofa.add(seat);
  const backr = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.5, 0.22, 2, 0.06), upholst);
  backr.position.set(0, 0.68, 0.32);
  sofa.add(backr);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.55, 0.85, 2, 0.06), upholst);
    arm.position.set(s * 0.95, 0.4, 0);
    sofa.add(arm);
  }
  const throwb = box(sofa, 0.8, 0.03, 0.7, M.cloth[0], -0.3, 0.47, 0);
  throwb.rotation.z = 0.05;
  sofa.position.set(-3.6, F, HD / 2 - T - 0.55);
  h.add(sofa);
  solid(2.1, 0.5, 0.9, -3.6, F + 0.25, HD / 2 - T - 0.55);
  // a rug, a low table, an old set in the corner
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), std(0x7a3a2a, { roughness: 1 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(-3.5, F + 0.01, 0.4);
  h.add(rug);
  const tv = new THREE.Group();
  box(tv, 0.6, 0.48, 0.5, std(0x3a3028, { roughness: 0.6 }), 0, 0.24, 0);
  box(tv, 0.44, 0.34, 0.01, M.glass, 0, 0.26, -0.255);
  tv.position.set(-4.85, F + 0.5, -2.2);
  tv.rotation.y = Math.PI / 2 + 0.6;
  h.add(tv);
  box(h, 0.7, 0.5, 0.5, M.wood, -4.85, F + 0.25, -2.2, 0.6);
  solid(0.7, 1.0, 0.6, -4.85, F + 0.5, -2.2, 0.6);
  // the photograph on the sideboard: three of them and a pup
  box(h, 1.4, 0.8, 0.45, M.wood, -2.1, F + 0.4, -HD / 2 + T + 0.24);
  solid(1.4, 0.8, 0.45, -2.1, F + 0.4, -HD / 2 + T + 0.24);
  const photo = new THREE.Group();
  box(photo, 0.26, 0.2, 0.02, M.wood, 0, 0.1, 0);
  const pic = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.16),
    new THREE.MeshBasicMaterial({
      map: tex(176, 128, (x) => {
        x.fillStyle = "#b8c4c8";
        x.fillRect(0, 0, 176, 64);
        x.fillStyle = "#8a9a5a";
        x.fillRect(0, 64, 176, 64);
        x.fillStyle = "#7a2a22";
        x.fillRect(120, 30, 46, 40); // the barn behind them
        const fig = (cx: number, h: number, c: string) => {
          x.fillStyle = "#d8b8a0";
          x.beginPath();
          x.arc(cx, 112 - h - 8, 7, 0, 6.3);
          x.fill();
          x.fillStyle = c;
          x.fillRect(cx - 8, 112 - h, 16, h);
        };
        fig(48, 46, "#7a2a22");
        fig(76, 42, "#6a7a5a");
        fig(62, 26, "#d8b040");
        x.fillStyle = "#111";
        x.fillRect(90, 100, 18, 9); // the pup
        x.fillStyle = "#eee";
        x.fillRect(104, 98, 6, 6);
        x.fillStyle = "rgba(240,220,180,0.25)";
        x.fillRect(0, 0, 176, 128);
      }),
    }),
  );
  pic.position.set(0, 0.1, -0.011);
  pic.rotation.y = Math.PI;
  photo.add(pic);
  photo.position.set(-1.95, F + 0.8, -HD / 2 + T + 0.3);
  photo.rotation.set(-0.15, 0.2, 0);
  h.add(photo);
  const arm = new THREE.Mesh(new RoundedBoxGeometry(0.85, 0.8, 0.85, 2, 0.1), std(0x6a4a3a, { roughness: 1 }));
  arm.position.set(-2.3, F + 0.4, 0.9);
  arm.rotation.y = -0.9;
  h.add(arm);
  solid(0.85, 0.8, 0.85, -2.3, F + 0.4, 0.9, -0.9);
}

// ---------------------------------------------------------------- the barn
let barnLight: THREE.PointLight | null = null;
const doors: THREE.Group[] = [];
let doorSolids: Solid[] = [];
let chainMesh: THREE.Object3D | null = null;
let lockChain: THREE.Object3D | null = null;
let doorsT = 0;
let doorsTarget = 0;

function barn(g: THREE.Group) {
  const b = new THREE.Group();
  b.position.set(BARN.x, 0, BARN.z);
  g.add(b);
  const hx = BL / 2;
  const hz = BW / 2;
  // the gambrel: steep lower slopes to a break at 8.0 m, then 9.8 m at the ridge
  const prof: [number, number][] = [
    [-hz, 0],
    [hz, 0],
    [hz, SW],
    [3.4, 8.0],
    [0, 9.8],
    [-3.4, 8.0],
    [-hz, SW],
  ];
  const end = (atX: number, door: boolean) => {
    const sh = new THREE.Shape(prof.map(([z, y]) => new THREE.Vector2(z, y)));
    if (door) {
      const hole = new THREE.Path([new THREE.Vector2(-1.95, 0.02), new THREE.Vector2(1.95, 0.02), new THREE.Vector2(1.95, 4.05), new THREE.Vector2(-1.95, 4.05)]);
      sh.holes.push(hole);
    }
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.15, bevelEnabled: false });
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.4, uv.getY(i) / 2.4);
    const m = new THREE.Mesh(geo, M.barn);
    m.rotation.y = Math.PI / 2;
    m.position.set(atX - 0.075, 0, 0);
    m.castShadow = m.receiveShadow = true;
    b.add(m);
  };
  end(-hx, true);
  end(hx, false);
  for (const s of [-1, 1]) {
    const geo = new THREE.BoxGeometry(BL, SW, 0.15);
    boxUV(geo, 2.4);
    const m = new THREE.Mesh(geo, M.barn);
    m.position.set(0, SW / 2, s * hz);
    m.castShadow = m.receiveShadow = true;
    b.add(m);
    addSolid(b, BL, SW, 0.2, 0, SW / 2, s * hz, { footing: "wood" });
    // small four-light windows along the sides, trimmed white
    for (const x of [-5, 0, 5]) {
      box(b, 0.95, 0.75, 0.05, M.glass, x, 2.6, s * (hz + 0.08));
      box(b, 1.1, 0.08, 0.06, M.trim, x, 3.0, s * (hz + 0.09));
      box(b, 1.1, 0.08, 0.06, M.trim, x, 2.2, s * (hz + 0.09));
      for (const dx of [-0.51, 0, 0.51]) box(b, 0.06, 0.8, 0.06, M.trim, x + dx, 2.6, s * (hz + 0.09));
    }
  }
  // gable-end solids round the doorway
  addSolid(b, 0.2, SW, hz - 1.95, -hx, SW / 2, -(hz + 1.95) / 2, { footing: "wood" });
  addSolid(b, 0.2, SW, hz - 1.95, -hx, SW / 2, (hz + 1.95) / 2, { footing: "wood" });
  addSolid(b, 0.2, SW, BW, hx, SW / 2, 0, { footing: "wood" });
  // the roof: four steel planes
  const plane = (z0: number, y0: number, z1: number, y1: number) => {
    const len = Math.hypot(z1 - z0, y1 - y0) + 0.25;
    const geo = new THREE.BoxGeometry(BL + 0.6, 0.06, len);
    boxUV(geo, 0.9);
    const m = new THREE.Mesh(geo, M.tin);
    m.position.set(0, (y0 + y1) / 2 + 0.04, (z0 + z1) / 2);
    m.rotation.x = -Math.atan2(y1 - y0, z1 - z0);
    m.castShadow = m.receiveShadow = true;
    b.add(m);
  };
  for (const s of [-1, 1]) {
    plane(s * (hz + 0.25), SW - 0.25 * ((8 - SW) / (hz - 3.4)), s * 3.4, 8.0);
    plane(s * 3.4, 8.0, 0, 9.8);
  }
  // white trim: the corners, the eaves line, round the doors
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(b, 0.16, SW, 0.16, M.trim, sx * (hx + 0.02), SW / 2, sz * (hz + 0.02));
  box(b, 0.12, 0.16, 4.2, M.trim, -hx - 0.08, 4.12, 0);
  for (const s of [-1, 1]) box(b, 0.12, 4.1, 0.16, M.trim, -hx - 0.08, 2.05, s * 2.03);
  // the hayloft door and its hood
  box(b, 0.08, 1.8, 1.8, M.barn, -hx - 0.06, 6.5, 0);
  for (const [a, c] of [[1, 1], [1, -1]] as const) {
    const x = box(b, 0.06, 2.5, 0.1, M.trim, -hx - 0.11, 6.5, 0);
    x.rotation.x = 0.78 * a * c;
  }
  box(b, 0.1, 0.08, 2.0, M.trim, -hx - 0.1, 7.44, 0);
  box(b, 0.1, 0.08, 2.0, M.trim, -hx - 0.1, 5.56, 0);
  const hood = box(b, 1.2, 0.05, 2.3, M.tin, -hx - 0.55, 7.85, 0);
  hood.rotation.z = -0.35;
  // the track and the two sliding doors with their white X braces
  box(b, 0.12, 0.14, 8.2, M.dark, -hx - 0.2, 4.2, 0);
  for (const s of [-1, 1]) {
    const d = new THREE.Group();
    box(d, 0.07, 4.0, 1.96, M.barn, 0, 2.0, 0, 0, 2.4);
    for (const y of [0.06, 2.0, 3.94]) box(d, 0.05, 0.12, 1.96, M.trim, -0.05, y, 0);
    for (const z of [-0.94, 0.94]) box(d, 0.05, 4.0, 0.1, M.trim, -0.05, 2.0, z);
    for (const [y, r] of [[1.03, 1], [2.97, -1]] as const) {
      const x = box(d, 0.04, 2.15, 0.09, M.trim, -0.055, y, 0);
      x.rotation.x = 0.68 * r;
    }
    box(d, 0.06, 0.1, 0.2, M.dark, -0.06, 4.08, s * 0.6); // the hanger wheels
    d.position.set(-hx - 0.17, 0, s * 0.98);
    d.userData.side = s;
    b.add(d);
    doors.push(d);
  }
  // chained and padlocked: a loop through both handles
  lockChain = new THREE.Group();
  const link = new THREE.TorusGeometry(0.035, 0.009, 6, 10);
  for (let i = 0; i < 9; i++) {
    const l = new THREE.Mesh(link, M.metal);
    l.position.set(-0.04, 1.15 - Math.sin((i / 8) * Math.PI) * 0.08, (i - 4) * 0.055);
    l.rotation.set(0, Math.PI / 2, i % 2 ? Math.PI / 2 : 0);
    lockChain.add(l);
  }
  const lock = box(lockChain, 0.04, 0.08, 0.07, std(0x9a8a50, { metalness: 0.7, roughness: 0.35 }), -0.06, 1.03, 0.0);
  lock.castShadow = false;
  lockChain.position.set(-hx - 0.24, 0, 0);
  b.add(lockChain);

  // inside: the posts, the stalls on the north side, the hay, the loft
  for (const x of [-4, 2, 5.5]) {
    box(b, 0.22, SW, 0.22, M.wood, x, SW / 2, 0);
    addSolid(b, 0.22, SW, 0.22, x, SW / 2, 0, { footing: "wood" });
  }
  box(b, BL, 0.25, 0.22, M.wood, 0, SW - 0.12, 0); // the tie beam
  for (const x of [-6, -3, 0, 3]) {
    box(b, 0.06, 1.4, 3.0, M.boards, x, 0.7, hz - 1.6, 0, 1.2);
    addSolid(b, 0.08, 1.4, 3.0, x, 0.7, hz - 1.6, { footing: "wood" });
  }
  box(b, 9.06, 0.1, 0.08, M.wood, -1.5, 1.3, hz - 3.1); // the stall rail
  // the loft over the back third, a ladder up to it
  box(b, 6, 0.12, BW - 0.4, M.boards, hx - 3, SW - 0.3, 0, 0, 1.2);
  for (const s of [-1, 1]) box(b, 0.06, SW - 0.3, 0.06, M.wood, hx - 6.1, (SW - 0.3) / 2, -2.5 + s * 0.22);
  for (let y = 0.3; y < SW - 0.4; y += 0.3) box(b, 0.04, 0.04, 0.44, M.wood, hx - 6.1, y, -2.5);
  // small square bales (14 x 18 x 36 in), stacked at the back and up in the loft
  const baleG = new THREE.BoxGeometry(0.91, 0.36, 0.46);
  boxUV(baleG, 0.5);
  const baleM = std(0xc4a868, { map: (() => {
    const t = tex(64, 64, (x) => {
      x.fillStyle = "#b89a5a";
      x.fillRect(0, 0, 64, 64);
      for (let k = 0; k < 220; k++) {
        x.strokeStyle = `rgba(${rnd() < 0.5 ? "90,70,30" : "220,200,140"},0.5)`;
        x.beginPath();
        const a = rnd() * 64;
        const c = rnd() * 64;
        x.moveTo(a, c);
        x.lineTo(a + (rnd() - 0.5) * 14, c + (rnd() - 0.5) * 4);
        x.stroke();
      }
      x.fillStyle = "rgba(60,50,30,0.8)";
      x.fillRect(0, 20, 64, 2);
      x.fillRect(0, 44, 64, 2);
    });
    return t;
  })(), roughness: 1 });
  const bales: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const put = (x: number, y: number, z: number, ry = 0) => bales.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1)));
  for (let k = 0; k < 4; k++)
    for (let i = 0; i < 22; i++)
      for (let j = 0; j < (k < 3 ? 2 : 1); j++) put(hx - 0.6 - j * 0.95 - (k % 2) * 0.2, 0.18 + k * 0.36, -hz + 0.6 + i * 0.5 + (rnd() - 0.5) * 0.05, Math.PI / 2 + (rnd() - 0.5) * 0.06);
  for (let i = 0; i < 18; i++) put(hx - 1.5 - (i % 3) * 1.4, SW - 0.06 + 0.18, -hz + 1 + Math.floor(i / 3) * 1.8, rnd() * 0.3);
  addSolid(b, 2.2, 1.44, BW - 0.6, hx - 1.3, 0.72, 0, { footing: "dirt" });
  // June's bale, on its edge beside the post
  put(JUNE.x - BARN.x, 0.23, JUNE.z - BARN.z + 0.02, 0.2);
  const baleIM = new THREE.InstancedMesh(baleG, baleM, bales.length);
  bales.forEach((m, i) => baleIM.setMatrixAt(i, m));
  baleIM.castShadow = baleIM.receiveShadow = true;
  b.add(baleIM);
  // loose hay trodden into the floor: soft-edged drifts, not cut-outs
  const drift = new THREE.MeshStandardMaterial({
    map: tex(128, 128, (x) => {
      const g = x.createRadialGradient(64, 64, 6, 64, 64, 62);
      g.addColorStop(0, "rgba(150,124,70,0.85)");
      g.addColorStop(0.6, "rgba(130,108,60,0.5)");
      g.addColorStop(1, "rgba(120,100,56,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, 128, 128);
      for (let k = 0; k < 260; k++) {
        const a = rnd() * 6.28;
        const r = rnd() * 50;
        const cx = 64 + Math.cos(a) * r;
        const cy = 64 + Math.sin(a) * r;
        x.strokeStyle = `rgba(${rnd() < 0.5 ? "190,160,95" : "95,78,42"},${0.5 * (1 - r / 56)})`;
        x.beginPath();
        x.moveTo(cx, cy);
        const d = rnd() * 6.28;
        x.lineTo(cx + Math.cos(d) * 9, cy + Math.sin(d) * 9);
        x.stroke();
      }
    }),
    transparent: true,
    depthWrite: false,
    roughness: 1,
  });
  for (let i = 0; i < 12; i++) {
    const sz = 1.2 + rnd() * 1.6;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz * (0.6 + rnd() * 0.5)), drift);
    p.rotation.set(-Math.PI / 2, 0, rnd() * 6.28);
    p.position.set(-6 + rnd() * 13, 0.012 + i * 0.0006, -4 + rnd() * 8);
    p.receiveShadow = true;
    b.add(p);
  }
  // her things: a bucket, a stool, a box of batteries on the bale beside her
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.3, 14, 1, true), std(0x7a7d80, { metalness: 0.7, roughness: 0.45, side: THREE.DoubleSide }));
  bucket.position.set(JUNE.x - BARN.x + 0.7, 0.15, JUNE.z - BARN.z - 0.4);
  b.add(bucket);
  const bx = box(b, 0.14, 0.05, 0.1, std(0xd8a030, { roughness: 0.7 }), JUNE.x - BARN.x - 0.45, 0.025, JUNE.z - BARN.z + 0.35);
  bx.rotation.y = 0.4;
  // the lantern on its nail on the post
  const lan = new THREE.Group();
  box(lan, 0.1, 0.02, 0.1, M.metal, 0, 0, 0);
  const gl = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.11, 12), std(0xfff0d0, { emissive: 0xffb050, emissiveIntensity: 0.9, roughness: 0.3 }));
  gl.position.y = 0.07;
  lan.add(gl);
  box(lan, 0.1, 0.02, 0.1, M.metal, 0, 0.14, 0);
  lan.position.set(2 - 0.14, 1.7, 0.12);
  b.add(lan);
  barnLight = new THREE.PointLight(0xffa850, 1.6, 11, 1.6);
  barnLight.position.set(2 - 0.3, 1.9, 0.3);
  b.add(barnLight);
  // the chain from the post to his ankle
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 14), M.metal);
  ring.position.set(2 - 0.12, 0.5, 0);
  ring.rotation.y = Math.PI / 2;
  b.add(ring);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(2 - 0.14, 0.48, 0),
    new THREE.Vector3(2 - 0.4, 0.05, 0.12),
    new THREE.Vector3(WALT.x - BARN.x - 0.55, 0.03, WALT.z - BARN.z + 0.3),
    new THREE.Vector3(WALT.x - BARN.x - 0.75, 0.08, WALT.z - BARN.z + 0.15),
  ]);
  chainMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.011, 5), M.metal);
  b.add(chainMesh);
}

// ---------------------------------------------------------------- grain bins, windmill, fences, the lane
let wheel: THREE.Group | null = null;
const sheets: THREE.Mesh[] = [];

function yard(g: THREE.Group) {
  // two 18 ft bins: five 44 in rings, a 30 degree roof, a fill cap, a ladder
  for (const [x, z] of [[6, 28], [13, 29.5]] as const) {
    const r = 2.74;
    const hgt = 5 * 1.118;
    const bin = new THREE.Group();
    bin.position.set(x, 0, z);
    g.add(bin);
    const cyl = new THREE.CylinderGeometry(r, r, hgt, 40, 1, true);
    const uv = cyl.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 14, uv.getY(i) * 5);
    const wallM = new THREE.Mesh(cyl, M.corr);
    wallM.position.y = hgt / 2 + 0.2;
    wallM.castShadow = wallM.receiveShadow = true;
    bin.add(wallM);
    const rise = r * Math.tan(Math.PI / 6);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(r + 0.12, rise, 40, 1, true), std(0xa8aaa8, { metalness: 0.7, roughness: 0.4, side: THREE.DoubleSide }));
    roof.position.y = 0.2 + hgt + rise / 2;
    roof.castShadow = true;
    bin.add(roof);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.25, 16), M.metal);
    cap.position.y = 0.2 + hgt + rise + 0.05;
    bin.add(cap);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.4, r + 0.45, 0.2, 40), M.concrete);
    pad.position.y = 0.1;
    pad.receiveShadow = true;
    bin.add(pad);
    // vertical stiffeners and the access door
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const s = box(bin, 0.06, hgt, 0.04, M.metal, Math.cos(a) * (r + 0.02), 0.2 + hgt / 2, Math.sin(a) * (r + 0.02));
      s.rotation.y = -a;
      s.castShadow = false;
    }
    box(bin, 0.75, 0.75, 0.05, M.metal, 0, 0.75, -r - 0.02);
    // the ladder up the side, with its cage hoops near the top
    for (const s of [-1, 1]) box(bin, 0.04, hgt + 0.3, 0.04, M.metal, r + 0.2, 0.35 + hgt / 2, s * 0.2);
    for (let y = 0.5; y < hgt + 0.3; y += 0.3) box(bin, 0.03, 0.03, 0.4, M.metal, r + 0.2, y, 0);
    // an octagon of solids is round enough to walk round
    addSolid(bin, r * 1.75, hgt + 0.2, r * 1.75, 0, (hgt + 0.2) / 2, 0, { footing: "metal" });
    addSolid(bin, r * 1.75, hgt + 0.2, r * 1.75, 0, (hgt + 0.2) / 2, 0, { rot: [0, Math.PI / 4, 0], footing: "metal" });
  }
  // the windmill: a steel lattice tower, 9 m, an 8 ft wheel and a tail vane
  const mill = new THREE.Group();
  mill.position.set(-15, 0, 23);
  g.add(mill);
  const TH = 9;
  const legs: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sz] of legs) {
    const a = new THREE.Vector3(sx * 1.2, 0, sz * 1.2);
    const c = new THREE.Vector3(sx * 0.3, TH, sz * 0.3);
    const len = a.distanceTo(c);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, len, 0.06), M.rust);
    leg.position.copy(a).add(c).multiplyScalar(0.5);
    leg.lookAt(c);
    leg.rotateX(Math.PI / 2);
    leg.castShadow = true;
    mill.add(leg);
    addSolid(mill, 0.2, 1.5, 0.2, sx * 1.15, 0.75, sz * 1.15, { footing: "metal" });
  }
  for (let k = 1; k < 5; k++) {
    const t = k / 5;
    const half = 1.2 - 0.9 * t;
    for (const [sx, sz, rot] of [[0, -1, 0], [0, 1, 0], [-1, 0, Math.PI / 2], [1, 0, Math.PI / 2]] as const) {
      const g2 = box(mill, half * 2, 0.04, 0.04, M.rust, sx * half, TH * t, sz * half, rot);
      g2.castShadow = false;
    }
  }
  box(mill, 0.9, 0.06, 0.9, M.rust, 0, TH, 0);
  const head = new THREE.Group();
  head.position.set(0, TH + 0.35, 0);
  head.rotation.y = 0.8;
  mill.add(head);
  box(head, 0.3, 0.3, 0.6, M.rust, 0, 0, 0);
  box(head, 0.06, 0.06, 2.0, M.rust, 0, 0.05, -1.2);
  const vane = box(head, 0.03, 0.7, 1.1, std(0x8a8c88, { metalness: 0.6, roughness: 0.5 }), 0, 0.2, -2.3);
  vane.castShadow = true;
  wheel = new THREE.Group();
  wheel.position.set(0, 0, 0.45);
  head.add(wheel);
  const bladeG = new THREE.BoxGeometry(0.2, 1.0, 0.01);
  bladeG.translate(0, 0.72, 0);
  const bladeM = std(0x9a9c98, { metalness: 0.65, roughness: 0.45 });
  for (let i = 0; i < 18; i++) {
    const bl = new THREE.Mesh(bladeG, bladeM);
    bl.rotation.z = (i / 18) * Math.PI * 2;
    bl.rotation.y = 0.45;
    bl.castShadow = true;
    const holder = new THREE.Group();
    holder.rotation.z = (i / 18) * Math.PI * 2;
    bl.rotation.z = 0;
    holder.add(bl);
    wheel.add(holder);
  }
  for (const rr of [0.3, 1.2]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.015, 4, 36), M.rust);
    wheel.add(rim);
  }
  // the stock tank under it
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.6, 28, 1, true), std(0x8a8c88, { metalness: 0.65, roughness: 0.5, side: THREE.DoubleSide }));
  tank.position.set(2.2, 0.3, 0.8);
  mill.add(tank);
  const water = new THREE.Mesh(new THREE.CircleGeometry(1.08, 28), std(0x1a2422, { roughness: 0.1, metalness: 0.3 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(2.2, 0.45, 0.8);
  mill.add(water);
  addSolid(mill, 1.9, 0.6, 1.9, 2.2, 0.3, 0.8, { footing: "metal" });

  // the clothesline behind the house: two T posts, a few sheets still pegged
  for (const x of [-5, 6]) {
    box(g, 0.1, 2.2, 0.1, M.wood, x, 1.1, 9);
    box(g, 0.1, 0.08, 1.2, M.wood, x, 2.15, 9);
  }
  for (const dz of [-0.45, 0, 0.45]) box(g, 11, 0.008, 0.008, M.dark, 0.5, 2.15, 9 + dz);
  for (const [x, dz, w, c] of [[-2.8, -0.45, 1.6, 0xe8e4da], [-0.6, 0, 1.4, 0xc9d4dc], [2.4, -0.45, 1.8, 0xe0d4c0], [3.4, 0.45, 0.6, 0x6a2f2a]] as const) {
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.25, 6, 4), std(c, { roughness: 1, side: THREE.DoubleSide }));
    sh.geometry.translate(0, -0.62, 0);
    sh.position.set(x, 2.15, 9 + dz);
    sh.castShadow = true;
    g.add(sh);
    sheets.push(sh);
  }

  // the pasture fence: cedar posts and three strands of barbed wire, round the west field
  const fence: [number, number][] = [[44, -14], [44, 44], [110, 44], [110, -14]];
  const posts: THREE.Matrix4[] = [];
  const wirePts: number[] = [];
  const gy = (lx: number, lz: number) => heightAt(FARM.x + lx, FARM.z + lz) - Y();
  for (let i = 0; i < fence.length; i++) {
    const [ax, az] = fence[i];
    const [bx, bz] = fence[(i + 1) % fence.length];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 3.6));
    let prev: THREE.Vector3 | null = null;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      // a gate gap on the barn side
      if (i === 0 && t > 0.38 && t < 0.48) {
        prev = null;
        continue;
      }
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      const y = gy(x, z);
      posts.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.6, z), new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.08, rnd() * 3, (rnd() - 0.5) * 0.08)), new THREE.Vector3(1, 1, 1)));
      const cur = new THREE.Vector3(x, y, z);
      if (prev) {
        for (const wy of [0.45, 0.8, 1.1]) wirePts.push(prev.x, prev.y + wy, prev.z, cur.x, cur.y + wy - 0.03, cur.z);
        const mx = (prev.x + cur.x) / 2;
        const mz = (prev.z + cur.z) / 2;
        addSolid(g, 0.12, 1.25, prev.distanceTo(cur), mx, (prev.y + cur.y) / 2 + 0.62, mz, { rot: [0, Math.atan2(cur.x - prev.x, cur.z - prev.z), 0], footing: "wood" });
      }
      prev = cur;
    }
  }
  const postIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.07, 1.2, 7), std(0x6a5a48, { roughness: 1 }), posts.length);
  posts.forEach((m, i) => postIM.setMatrixAt(i, m));
  postIM.castShadow = true;
  g.add(postIM);
  const wg = new THREE.BufferGeometry();
  wg.setAttribute("position", new THREE.Float32BufferAttribute(wirePts, 3));
  g.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x4a4a48 })));
}

/** The mailbox where the lane meets the highway: the family's name, the flag up. */
function mailbox(scene: THREE.Scene) {
  const [lx, lz] = LANE[0];
  const x = lx - 5;
  const z = lz + 17;
  const m = new THREE.Group();
  m.position.set(x, heightAt(x, z), z);
  m.rotation.y = Math.PI / 2;
  box(m, 0.1, 1.05, 0.1, M.wood, 0, 0.52, 0);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.48, 14, 1, false, 0, Math.PI), std(0x8a8c88, { metalness: 0.6, roughness: 0.45, side: THREE.DoubleSide }));
  tube.rotation.z = Math.PI / 2;
  tube.rotation.y = Math.PI / 2;
  tube.position.set(0, 1.1, 0);
  m.add(tube);
  box(m, 0.24, 0.12, 0.48, std(0x8a8c88, { metalness: 0.6, roughness: 0.45 }), 0, 1.04, 0);
  const name = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.09), new THREE.MeshBasicMaterial({ map: textTex(["BRANDT"], 256, 56, "#8a8c88", "#1a1a1a", "bold 40px Arial"), transparent: true }));
  name.position.set(0.123, 1.06, 0);
  name.rotation.y = Math.PI / 2;
  m.add(name);
  box(m, 0.02, 0.22, 0.05, std(0xb02a20, { roughness: 0.5 }), -0.13, 1.25, 0.1); // the flag, up
  scene.add(m);
  return m;
}

// ---------------------------------------------------------------- Piper, the collie
class Dog {
  root = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private ears: THREE.Object3D[] = [];
  private legs: { hip: THREE.Group; knee: THREE.Group; front: boolean; side: number }[] = [];
  private tail: THREE.Group[] = [];
  private t = Math.random() * 10;
  private phase = 0;
  speed = 0;
  mode: "guard" | "calm" | "lie" = "guard";
  /** where the head wants to look (world), or null */
  look: THREE.Vector3 | null = null;
  private lieK = 0;

  constructor() {
    const coat = std(0x141210, { roughness: 0.95 });
    const white = std(0xe3ded2, { roughness: 0.95 });
    const tan = std(0x7a5236, { roughness: 0.95 });
    const r = this.root;
    r.add(this.body);
    this.body.position.y = 0.0;
    // the trunk: a deep chest, a tucked loin; 53 cm at the withers, a touch longer than tall
    const trunk = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.36, 6, 14), coat);
    trunk.rotation.x = Math.PI / 2;
    trunk.scale.set(0.9, 1, 1.15);
    trunk.position.set(0, 0.43, -0.02);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 10), white);
    chest.scale.set(0.8, 1.05, 0.75);
    chest.position.set(0, 0.39, 0.2);
    const ruff = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), white);
    ruff.scale.set(0.95, 0.9, 0.7);
    ruff.position.set(0, 0.5, 0.24);
    const back = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), coat);
    back.scale.set(0.9, 0.8, 1.2);
    back.position.set(0, 0.5, 0.12);
    const rump = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), coat);
    rump.scale.set(0.95, 0.95, 1);
    rump.position.set(0, 0.45, -0.22);
    this.body.add(trunk, chest, ruff, back, rump);
    // the neck up to the head, a red collar with a tag
    const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.14, 6, 10), coat);
    neck.position.set(0, 0.58, 0.3);
    neck.rotation.x = -0.75;
    this.body.add(neck);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.014, 6, 18), std(0x8a2a22, { roughness: 0.6 }));
    collar.position.set(0, 0.6, 0.33);
    collar.rotation.x = Math.PI / 2 - 0.75;
    this.body.add(collar);
    const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.004, 12), std(0xc9b060, { metalness: 0.8, roughness: 0.3 }));
    tag.rotation.x = Math.PI / 2;
    tag.position.set(0, 0.52, 0.41);
    this.body.add(tag);
    // the head: skull, a white blaze, a tapering muzzle, semi-erect ears tipped over
    const h = this.head;
    h.position.set(0, 0.68, 0.38);
    this.body.add(h);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), coat);
    skull.scale.set(0.95, 0.88, 1.08);
    h.add(skull);
    const cheekL = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), tan);
    cheekL.position.set(0.045, -0.025, 0.05);
    const cheekR = cheekL.clone();
    cheekR.position.x = -0.045;
    h.add(cheekL, cheekR);
    const blaze = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.006, 0.12), white);
    blaze.position.set(0, 0.074, 0.03);
    blaze.rotation.x = 0.35;
    h.add(blaze);
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.05, 0.13, 12), white);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(0, -0.03, 0.13);
    h.add(muzzle);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), std(0x0a0a0a, { roughness: 0.3 }));
    nose.scale.set(1.2, 0.9, 1);
    nose.position.set(0, -0.02, 0.2);
    h.add(nose);
    const eyeM = std(0x2a1608, { roughness: 0.15, emissive: 0x1a0c04, emissiveIntensity: 0.3 });
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), eyeM);
      e.position.set(s * 0.04, 0.02, 0.08);
      h.add(e);
      const ear = new THREE.Group();
      ear.position.set(s * 0.055, 0.065, -0.01);
      const flap = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.085, 6), coat);
      flap.scale.set(1, 1, 0.35);
      flap.position.y = 0.04;
      ear.add(flap);
      ear.rotation.set(0.25, 0, -s * 0.35);
      const tip = new THREE.Group();
      tip.position.y = 0.06;
      ear.add(tip);
      h.add(ear);
      this.ears.push(ear);
    }
    // four legs: white socks on the fronts, the hinds angled at the hock
    const leg = (x: number, y: number, z: number, front: boolean, side: number) => {
      const hip = new THREE.Group();
      hip.position.set(x, y, z);
      this.body.add(hip);
      const up = new THREE.Mesh(new THREE.CapsuleGeometry(front ? 0.036 : 0.05, front ? 0.15 : 0.13, 4, 8), coat);
      up.position.y = -0.1;
      if (!front) up.rotation.x = 0.35;
      hip.add(up);
      const knee = new THREE.Group();
      knee.position.set(0, -0.21, front ? 0 : -0.04);
      hip.add(knee);
      const low = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.15, 4, 8), front ? white : coat);
      low.position.y = -0.09;
      knee.add(low);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), white);
      paw.scale.set(1, 0.6, 1.4);
      paw.position.set(0, -0.19, 0.015);
      knee.add(paw);
      this.legs.push({ hip, knee, front, side });
    };
    leg(0.075, 0.42, 0.19, true, 1);
    leg(-0.075, 0.42, 0.19, true, -1);
    leg(0.08, 0.44, -0.24, false, 1);
    leg(-0.08, 0.44, -0.24, false, -1);
    // the tail: plumed, carried low, a white tip
    let parent: THREE.Object3D = this.body;
    const segs = [[0.04, coat], [0.05, coat], [0.05, coat], [0.04, white]] as const;
    segs.forEach(([rad, m], i) => {
      const s = new THREE.Group();
      s.position.set(0, i === 0 ? 0.5 : -0.1, i === 0 ? -0.34 : 0);
      if (i === 0) s.rotation.x = 0.6;
      else s.rotation.x = -0.18;
      const seg = new THREE.Mesh(new THREE.CapsuleGeometry(rad, 0.07, 4, 8), m);
      seg.position.y = -0.05;
      s.add(seg);
      parent.add(s);
      parent = s;
      this.tail.push(s);
    });
    r.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t;
    const lieT = this.mode === "lie" && this.speed < 0.2 ? 1 : 0;
    this.lieK += (lieT - this.lieK) * Math.min(1, dt * 2.5);
    const L = this.lieK;
    this.phase += dt * (2 + this.speed * 5.2);
    const gait = Math.min(1, this.speed / 1.2);
    // breathing
    const br = Math.sin(t * (this.mode === "guard" ? 3.4 : 2.2)) * 0.012;
    this.body.scale.set(1 + br, 1 + br, 1);
    this.body.position.y = -L * 0.3 + Math.abs(Math.sin(this.phase)) * 0.012 * gait;
    // legs: a walk, diagonal pairs; lying, the fronts out ahead and the hinds tucked
    for (const l of this.legs) {
      const off = (l.front ? 0 : Math.PI) + (l.side > 0 ? 0 : Math.PI) + (l.front ? 0 : Math.PI / 2);
      const sw = Math.sin(this.phase + off) * 0.55 * gait;
      const lift = Math.max(0, Math.cos(this.phase + off)) * 0.6 * gait;
      if (l.front) {
        l.hip.rotation.x = sw * (1 - L) - L * 1.45;
        l.knee.rotation.x = -lift * (1 - L) + L * 0.15;
      } else {
        l.hip.rotation.x = sw * (1 - L) + L * 1.2;
        l.knee.rotation.x = lift * (1 - L) - L * 2.3;
        l.hip.rotation.z = L * l.side * 0.5;
      }
    }
    // the tail: low and still on guard, a slow sweep calm, thumping lying down
    const wag = this.mode === "guard" ? Math.sin(t * 1.3) * 0.05 : Math.sin(t * (this.mode === "lie" ? 5 : 9)) * (this.mode === "lie" ? 0.3 : 0.55);
    this.tail[0].rotation.y = wag;
    this.tail[0].rotation.x = this.mode === "guard" ? 0.3 : 0.85 + L * 0.5;
    for (let i = 1; i < this.tail.length; i++) this.tail[i].rotation.y = wag * 0.4;
    // the head: low on guard, ears back; turns toward what it's watching
    let yaw = 0;
    if (this.look) {
      const lx = this.look.x - this.root.position.x;
      const lz = this.look.z - this.root.position.z;
      yaw = Math.atan2(lx, lz) - this.root.rotation.y;
      while (yaw > Math.PI) yaw -= Math.PI * 2;
      while (yaw < -Math.PI) yaw += Math.PI * 2;
      yaw = Math.max(-0.9, Math.min(0.9, yaw));
    }
    this.head.rotation.y += (yaw - this.head.rotation.y) * Math.min(1, dt * 4);
    const pitch = this.mode === "guard" ? 0.35 : L * 0.15 - 0.05 + Math.sin(t * 0.7) * 0.04;
    this.head.rotation.x += (pitch - this.head.rotation.x) * Math.min(1, dt * 3);
    this.head.position.y = 0.68 - (this.mode === "guard" ? 0.06 : 0) - L * 0.05;
    for (const [i, e] of this.ears.entries()) {
      const s = i === 0 ? 1 : -1;
      e.rotation.x = this.mode === "guard" ? -0.6 : 0.25 + Math.sin(t * 0.9 + i) * 0.05;
      e.rotation.z = -s * (this.mode === "guard" ? 0.7 : 0.35);
    }
  }
}

// ---------------------------------------------------------------- sounds: a growl, a bark, a whine
function dogSound(kind: "growl" | "bark" | "whine", at: THREE.Vector3) {
  const ctx = sfx.ctx;
  if (!ctx || !sfx.master) return;
  const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
  const vol = Math.max(0, 1 - d / 30) * (kind === "bark" ? 0.5 : 0.35);
  if (vol < 0.02) return;
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(sfx.master);
  if (kind === "growl") {
    const len = 1.3;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i / ctx.sampleRate * 2 * Math.PI * 28));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 170;
    bp.Q.value = 3;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.linearRampToValueAtTime(80, now + len);
    const og = ctx.createGain();
    og.gain.value = 0.25;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 420;
    osc.connect(og).connect(lp).connect(out);
    src.connect(bp).connect(out);
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(vol, now + 0.2);
    out.gain.setValueAtTime(vol, now + len - 0.3);
    out.gain.linearRampToValueAtTime(0, now + len);
    src.start(now);
    osc.start(now);
    src.stop(now + len);
    osc.stop(now + len);
  } else if (kind === "bark") {
    for (const [o, f] of [[0, 1], [0.24, 0.92]] as const) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(560 * f, now + o);
      osc.frequency.exponentialRampToValueAtTime(260 * f, now + o + 0.13);
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 900;
      bp.Q.value = 1.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, now + o);
      g.gain.linearRampToValueAtTime(vol, now + o + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + o + 0.16);
      osc.connect(bp).connect(g).connect(out);
      osc.start(now + o);
      osc.stop(now + o + 0.18);
    }
  } else {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.linearRampToValueAtTime(1100, now + 0.35);
    osc.frequency.linearRampToValueAtTime(700, now + 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(vol * 0.5, now + 0.1);
    g.gain.linearRampToValueAtTime(0, now + 0.8);
    osc.connect(g).connect(out);
    osc.start(now);
    osc.stop(now + 0.85);
  }
}

// ---------------------------------------------------------------- the family
let june: Person | null = null;
let walt: Person | null = null;
let dog: Dog | null = null;
let box_: THREE.Group | null = null;
/** where Piper is walking to, and how she lies once there (yaw) */
let dogGoal: { at: THREE.Vector3; yaw: number } | null = null;
let built = false;

function people(scene: THREE.Scene) {
  // June: a barn coat over a cardigan, jeans, boots; grey under the skin now
  june = new Person({ sex: "f", skin: 1, tint: 0x9a9890, hair: "buns", hairColor: 0x6a625a, top: 0x6a7a5a, sleeves: true, pants: 0x34404e, boots: true, shoes: 0x2a2018, jacket: 0x3f4430, width: 0.98 });
  mutate(june, "hollow");
  scene.add(june.root);
  // Walt: plaid shirt, work trousers, a farmer's build
  walt = new Person({ sex: "m", skin: 2, tint: 0x8e8c86, hair: "", hairColor: 0x5a5048, beard: true, top: 0x7a2a22, sleeves: true, pants: 0x3a3428, boots: true, shoes: 0x2a2018, width: 1.1 });
  mutate(walt, "hollow");
  scene.add(walt.root);
  dog = new Dog();
  scene.add(dog.root);
  place();
}

/** Put everyone where the story has left them (`walk`: Piper walks there). */
function place(walk = false) {
  if (!june || !walt || !dog) return;
  june.setBase("sitTalk", 0.5, 0);
  june.root.position.copy(W(JUNE.x, 0.04, JUNE.z));
  june.root.rotation.y = Math.PI - 0.25;
  walt.setBase("sit", 0.6, 0);
  if (save.flags.farmJune === "unchained") {
    walt.root.position.copy(W(JUNE.x - 0.05, -0.42, JUNE.z - 0.78));
    walt.root.rotation.y = 0.2;
    if (chainMesh) chainMesh.visible = false;
  } else {
    walt.root.position.copy(W(WALT.x, -0.42, WALT.z));
    walt.root.rotation.y = -Math.PI / 2 + 0.1;
  }
  if (step() === "done") {
    const inside = save.flags.farmJune === "unchained";
    const at = inside ? W(DOG_REST.x, 0, DOG_REST.z) : W(DOG_GUARD.x - 0.4, 0, DOG_GUARD.z + 0.6);
    const yaw = inside ? Math.PI / 2 : -Math.PI / 2;
    if (walk) {
      dog.mode = "calm";
      dogGoal = { at, yaw };
    } else {
      dog.mode = "lie";
      dog.root.position.copy(at);
      dog.root.rotation.y = yaw;
    }
  } else {
    dog.mode = save.flags.farmDog === "calm" ? "calm" : "guard";
    dog.root.position.copy(W(DOG_GUARD.x, 0, DOG_GUARD.z));
    dog.root.rotation.y = -Math.PI / 2;
  }
  const open = has("open") || (step() === "done" && save.flags.farmJune === "unchained");
  doorsT = doorsTarget = open ? 1 : 0;
  if (lockChain) lockChain.visible = !has("open", "done");
  setDoorSolids(!open);
}

function setDoorSolids(closed: boolean) {
  for (const s of doorSolids) removeSolid(s);
  doorSolids = [];
  if (!closed || !G) return;
  doorSolids.push(addSolid(G, 0.2, 4.0, 3.9, BARN.x - BL / 2 - 0.17, 2.0, BARN.z, { footing: "wood" }));
}

/** Merge everything that never moves into one mesh per material: the farm is
 *  hundreds of boards and fittings, and a phone wants a few dozen draws. */
function bake(root: THREE.Group, keep: THREE.Object3D[]) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();
  const skip = new Set<THREE.Object3D>();
  for (const k of keep) k.traverse((o) => skip.add(o));
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const dead: THREE.Mesh[] = [];
  const mt = new THREE.Matrix4();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || skip.has(m) || (m as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material)) return;
    const src = m.geometry;
    const g = src.index ? src.toNonIndexed() : src.clone();
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal" && name !== "uv") g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g.clearGroups();
    g.applyMatrix4(mt.multiplyMatrices(inv, m.matrixWorld));
    const mat = m.material as THREE.Material;
    const l = byMat.get(mat);
    if (l) l.push(g);
    else byMat.set(mat, [g]);
    dead.push(m);
  });
  for (const m of dead) m.parent?.remove(m);
  for (const [mat, geos] of byMat) {
    const merged = mergeGeometries(geos);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }
}

/** Plain boxes for the camera to stop against, so it never ends up outside a
 *  wall looking at the clapboard while you stand in the parlour. */
function camWalls(root: THREE.Group) {
  const m = new THREE.MeshBasicMaterial();
  const g = new THREE.Group();
  g.visible = false;
  const b = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    g.add(mesh);
  };
  const top = F + H1 + 2.6;
  for (const s of [-1, 1]) {
    b(HW, top, T, 0, top / 2, s * (HD / 2 - T / 2));
    b(T, top, HD, s * (HW / 2 - T / 2), top / 2, 0);
  }
  b(T, H1, 1.74, -1.4, F + H1 / 2, -1.97);
  b(T, H1, 3.04, -1.4, F + H1 / 2, 1.32);
  b(HW, 0.2, HD, 0, F + H1 + 0.1, 0);
  const hx = BL / 2;
  const hz = BW / 2;
  for (const s of [-1, 1]) b(BL, SW, 0.2, BARN.x, SW / 2, BARN.z + s * hz);
  b(0.2, 9, BW, BARN.x + hx, 4.5, BARN.z);
  for (const s of [-1, 1]) b(0.2, 9, hz - 1.95, BARN.x - hx, 4.5, BARN.z + s * (hz + 1.95) / 2);
  b(0.2, 5, 3.9, BARN.x - hx, 6.5, BARN.z);
  b(BL, 0.2, BW, BARN.x, SW + 0.1, BARN.z);
  root.add(g);
  g.updateMatrixWorld(true);
  world.cameraBlockers.push(g);
}

function build() {
  if (built) return;
  built = true;
  M = mats();
  G = new THREE.Group();
  G.position.set(FARM.x, Y(), FARM.z);
  world.scene.add(G);
  G.updateWorldMatrix(true, true);
  house(G);
  barn(G);
  yard(G);
  box_ = mailbox(world.scene);
  people(world.scene);
  bake(G, [...doors, lockChain!, keyMesh!, letterMesh!, chainMesh!, wheel!, ...sheets]);
  camWalls(G);
  if (LOW && houseLight && barnLight) {
    houseLight.distance = 7;
    barnLight.distance = 9;
  }
}

// ---------------------------------------------------------------- the story
let busy = false;
async function talk(lines: S.Line[]) {
  busy = true;
  voice.interrupt();
  await say(lines);
  busy = false;
}
const inHouse = (p: THREE.Vector3) => {
  const l = local(p);
  return Math.abs(l.x) < HW / 2 - 0.1 && Math.abs(l.z) < HD / 2 - 0.1 && l.y > F - 0.3 && l.y < F + H1;
};
const inKitchen = (p: THREE.Vector3) => inHouse(p) && local(p).x > -1.4;
const inBarn = (p: THREE.Vector3) => {
  const l = local(p);
  return Math.abs(l.x - BARN.x) < BL / 2 && Math.abs(l.z - BARN.z) < BW / 2;
};
const radioOn = () => save.flags.farmRadio !== "off";

let list: Interact[] | null = null;
let growlT = 0;
let loopT = 30;
let camSet = false;
let wasIn = false;

export const farm = {
  interacts(): Interact[] {
    if (list) return list;
    list = [
      {
        pos: () => W(HW / 2 - T - 0.13, F + 1.3, -1.85),
        r: 2.0,
        label: () => (radioOn() ? "Turn the radio off" : "Turn the radio back on"),
        when: () => available() && built && !busy && inKitchen(player.pos) && !!save.flags.farmHeard,
        run: async () => {
          sfx.click();
          save.flags.farmRadio = radioOn() ? "off" : "";
          persist();
          await talk(radioOn() ? S.FARM_RADIO_ON : S.FARM_RADIO_OFF);
        },
      },
      {
        pos: () => W(1.5, F + 0.8, -0.8),
        r: 1.8,
        label: "Read the letter",
        when: () => available() && built && !busy && inHouse(player.pos) && !step(),
        run: async () => {
          save.flags.farm = "letter";
          persist();
          sfx.click();
          showNote(S.FARM_LETTER_PAGE);
          await talk(S.FARM_LETTER);
          toast("The key on the hook by the stove.", 4200);
        },
      },
      {
        pos: () => W(3.75, F + 1.5, HD / 2 - T - 0.1),
        r: 1.7,
        label: "Take the key from the hook",
        when: () => available() && built && !busy && inKitchen(player.pos) && has("letter"),
        run: async () => {
          save.flags.farm = "key";
          persist();
          sfx.click();
          if (keyMesh) keyMesh.visible = false;
          await talk(radioOn() ? S.FARM_KEY : S.FARM_KEY_QUIET);
        },
      },
      {
        pos: () => dog!.root.position,
        r: 2.6,
        label: "Kneel and hold out a hand",
        when: () => available() && built && !busy && !!dog && dog.mode === "guard",
        run: async () => {
          busy = true;
          voice.interrupt();
          player.frozen = true;
          dogSound("whine", dog!.root.position);
          await say(S.FARM_DOG_KNEEL);
          save.flags.farmDog = "calm";
          persist();
          dog!.mode = "calm";
          trustAdd(1);
          player.frozen = false;
          busy = false;
        },
      },
      {
        pos: () => W(BARN.x - BL / 2 - 0.4, 1.1, BARN.z),
        r: 2.6,
        label: () => (has("key") ? "Unlock the barn" : "Try the barn doors"),
        when: () => available() && built && !busy && !has("open", "done") && (save.flags.farmDog === "calm" || has("key")),
        run: async () => {
          if (save.flags.farmDog !== "calm") {
            dogSound("bark", dog!.root.position);
            await talk(S.FARM_DOG_BLOCKS);
            return;
          }
          if (!has("key")) {
            sfx.click();
            await talk(save.flags.farmTried ? S.FARM_LOCKED_AGAIN : S.FARM_LOCKED);
            save.flags.farmTried = true;
            persist();
            return;
          }
          busy = true;
          voice.interrupt();
          sfx.hit(false);
          if (lockChain) lockChain.visible = false;
          save.flags.farm = "open";
          persist();
          doorsTarget = 1;
          setDoorSolids(false);
          await say(S.FARM_OPEN);
          busy = false;
        },
      },
      {
        pos: () => W(JUNE.x - 0.3, 0.9, JUNE.z - 0.5),
        r: 2.4,
        label: "Sit with them",
        when: () => available() && built && !busy && has("open") && inBarn(player.pos),
        run: async () => {
          busy = true;
          voice.interrupt();
          sfx.click();
          await say(S.FARM_BARN);
          const pick = await choose("June and Walt", "Close the doors and leave them", "Take the chain off");
          save.flags.farmJune = pick === 0 ? "closed" : "unchained";
          save.flags.farm = "done";
          if (pick === 0) save.flags.farmRadio = "";
          persist();
          trustAdd(pick === 0 ? 1 : 2);
          if (pick === 1) {
            if (chainMesh) chainMesh.visible = false;
            sfx.click();
          }
          await say(pick === 0 ? S.FARM_LEAVE : S.FARM_UNCHAIN);
          if (pick === 0) {
            doorsTarget = 0;
            setDoorSolids(true);
            if (lockChain) lockChain.visible = false;
          }
          // Piper goes in and lies down at their feet, or back to her doors
          place(true);
          reward("farm");
          toast("Story complete · The Farmhouse", 4200);
          await say(S.FARM_END);
          busy = false;
        },
      },
    ];
    return list;
  },

  update(dt: number) {
    const p = player.pos;
    const d = Math.hypot(p.x - FARM.x - 12, p.z - FARM.z - 8);
    if (!built && d < 300 && state.mode === "story") build();
    if (!built || !G) return;
    const near = d < 380;
    G.visible = near;
    june!.root.visible = walt!.root.visible = dog!.root.visible = near;
    const mb = Math.hypot(p.x - box_!.position.x, p.z - box_!.position.z);
    box_!.visible = mb < 300;
    if (!near) return;
    const t = performance.now() / 1000;
    // lights only when you're close enough to see them
    houseLight!.intensity = d < 70 ? 1.4 + Math.sin(t * 7.3) * 0.04 : 0;
    barnLight!.intensity = d < 70 ? 1.6 + Math.sin(t * 9.1 + 1) * 0.06 : 0;
    radioDial!.emissiveIntensity = radioOn() ? 1 : 0.05;
    if (wheel) wheel.rotation.z += dt * (0.6 + Math.sin(t * 0.2) * 0.3);
    for (const [i, s] of sheets.entries()) s.rotation.x = Math.sin(t * 1.3 + i * 1.7) * 0.12 + 0.05;
    // the doors slide on their track
    doorsT += Math.sign(doorsTarget - doorsT) * Math.min(Math.abs(doorsTarget - doorsT), dt / 1.6);
    for (const dr of doors) dr.position.z = (dr.userData.side as number) * (0.98 + doorsT * 1.95);
    // inside, the camera comes in close
    const inside = inHouse(p) || inBarn(p);
    if (inside) {
      player.camCap = 1.5;
      camSet = true;
    } else if (camSet) {
      player.camCap = Infinity;
      camSet = false;
    }
    // Piper
    const dg = dog!;
    const dd = Math.hypot(p.x - dg.root.position.x, p.z - dg.root.position.z);
    dg.look = dd < 18 ? p : null;
    dg.speed = 0;
    if (dg.mode === "guard") {
      growlT -= dt;
      if (dd < 9 && growlT <= 0 && available()) {
        growlT = 2.2 + Math.random();
        dogSound(dd < 4 ? "bark" : "growl", dg.root.position);
      }
    } else if (dogGoal || (dg.mode === "calm" && step() !== "done")) {
      // at your heel round the yard; back to the doors if you leave it
      const home = yardDist(p.x, p.z) < 46 && !inHouse(p);
      const target = dogGoal ? dogGoal.at : home ? new THREE.Vector3(p.x - Math.sin(player.yaw) * 1.8, 0, p.z - Math.cos(player.yaw) * 1.8) : W(DOG_GUARD.x, 0, DOG_GUARD.z);
      const tx = target.x - dg.root.position.x;
      const tz = target.z - dg.root.position.z;
      const td = Math.hypot(tx, tz);
      if (dogGoal && td < 0.35) {
        dg.mode = "lie";
        dg.root.rotation.y = dogGoal.yaw;
        dogGoal = null;
      } else if (td > (dogGoal ? 0.3 : 1.2)) {
        const sp = dogGoal ? Math.min(1.6, td * 2) : Math.min(3.6, td * 1.4);
        dg.speed = sp;
        const want = Math.atan2(tx, tz);
        let dy = want - dg.root.rotation.y;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        dg.root.rotation.y += dy * Math.min(1, dt * 5);
        const np = dg.root.position.clone();
        np.x += Math.sin(dg.root.rotation.y) * sp * dt;
        np.z += Math.cos(dg.root.rotation.y) * sp * dt;
        const g = heightAt(np.x, np.z);
        np.y = Math.max(g, solidTop(np.x, np.z, dg.root.position.y));
        pushOut(np, 0.3, np.y);
        dg.root.position.copy(np);
      }
    }
    dg.update(dt);
    if (!available() || busy || voice.busy) return;
    // first sight of the farm
    if (!save.flags.farmArrive && d < 75) {
      save.flags.farmArrive = true;
      persist();
      toast("Story · The Farmhouse", 3600);
      void talk(S.FARM_ARRIVE);
      return;
    }
    // Piper, the first time she warns you off
    if (!save.flags.farmDogSeen && dg.mode === "guard" && dd < 12) {
      save.flags.farmDogSeen = true;
      persist();
      void talk(S.FARM_DOG);
      return;
    }
    // the radio: the order in full the first time in the kitchen, a line of it after
    const inK = inKitchen(p);
    if (inK && !save.flags.farmHeard) {
      save.flags.farmHeard = true;
      persist();
      void talk(S.FARM_RADIO);
      loopT = 45;
    } else if (inK && radioOn()) {
      loopT -= dt;
      if (!wasIn || loopT <= 0) {
        loopT = 45;
        void say(S.FARM_RADIO_LOOP);
      }
    }
    wasIn = inK;
  },
};

/** For the map and tests. */
export const farmSpots = { W, house: { x: FARM.x, z: FARM.z }, guard: () => W(DOG_GUARD.x, 0, DOG_GUARD.z), june: () => W(JUNE.x, 0, JUNE.z), barnDoor: () => W(BARN.x - BL / 2 - 1.2, 0, BARN.z), dog: () => dog, group: () => G, F };
