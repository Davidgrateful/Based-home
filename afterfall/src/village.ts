// INTERLUDE: THE VILLAGE THAT WAITED.
//
// Lowmere was Meridian's staff village on this side of the tear. The night the
// trucks came, sixty-four people boarded and one did not: Wren Ashby, eight,
// who hid in the clinic's linen cupboard because her dog couldn't come. Her
// mother filled the generator and left the lights on for her.
//
// You get the power back on; the houses light and the radio reads the weather
// again, and the village starts living its last evening over: doors, chairs,
// footsteps. A lamp in each of three houses brings back a minute of that
// evening. Then the radio stops reading the weather and starts calling Wren
// to the clinic, and so do you go. The register has her name, unticked. The
// cupboard has her. Whether the lights stay on is up to you.

import * as THREE from "three";
import { interiorGlass, roomPane } from "./interior";
import { peeling } from "./peel";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { cine, enemies, farlands, type Interact, persist, player, say, setObjective, sfx, state, toast, voice, wait, world } from "./ctx";
import { choose } from "./choice";
import { trustAdd } from "./rhea";
import { save } from "./save";
import * as S from "./script";
import { VILLAGE, VILLAGE_Y } from "./world";
import { BUILDINGS, type Building } from "./lowmere";
import { Person, track, untrack } from "./people";
import { addSolid } from "./solids";

/** furniture and fittings you can't walk through (building or village frame) */
const block = (p: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) =>
  addSolid(p, w, h, d, x, y, z, { rot: [0, ry, 0], footing: "wood" });

const OBJ = "INTERLUDE · THE VILLAGE THAT WAITED";
type Phase = "walk" | "dark" | "spinning" | "lit" | "broadcast" | "register" | "cupboard" | "return" | "done";
type Mem = "ashby" | "halloran" | "school";
const MEMS: Mem[] = ["ashby", "halloran", "school"];
/** how long the generator takes to catch while you stand by it (seconds) */
const SPIN = 16;
const NEAR_GEN = 9;

const B = (id: Building["id"]) => BUILDINGS.find((b) => b.id === id)!;
const yawOf = (f: Building["face"]) => (f === 1 ? Math.PI / 2 : f === -1 ? -Math.PI / 2 : f === 0 ? 0 : Math.PI);
/** a building's own frame (front door toward +z, floor at 0) to the world */
function bw(b: Building, lx: number, lz: number, ly = 0) {
  const a = yawOf(b.face);
  const x = b.x + lx * Math.cos(a) + lz * Math.sin(a);
  const z = b.z - lx * Math.sin(a) + lz * Math.cos(a);
  return new THREE.Vector3(VILLAGE.x + x, VILLAGE_Y + ly, VILLAGE.z + z);
}
/** the village's own frame to the world */
const vw = (lx: number, lz: number, ly = 0) => new THREE.Vector3(VILLAGE.x + lx, VILLAGE_Y + ly, VILLAGE.z + lz);
const flat = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);

// ---------------------------------------------------------------- textures
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
function tex(w: number, h: number, draw: (x: CanvasRenderingContext2D, w: number, h: number) => void, repeat = true) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** clapboard: eight lapped boards a tile, the paint worn through in places */
const clapTex = () =>
  tex(256, 256, (x, w, h) => {
    const n = 8;
    const bh = h / n;
    for (let i = 0; i < n; i++) {
      const y = i * bh;
      const g = x.createLinearGradient(0, y, 0, y + bh);
      g.addColorStop(0, "#f3efe7");
      g.addColorStop(0.8, "#dcd6ca");
      g.addColorStop(0.93, "#b8b1a3");
      g.addColorStop(1, "#6f695d");
      x.fillStyle = g;
      x.fillRect(0, y, w, bh);
      for (let k = 0; k < 26; k++) {
        x.fillStyle = `rgba(80,70,52,${0.03 + rnd() * 0.05})`;
        x.fillRect(rnd() * w, y + 2 + rnd() * (bh - 6), 20 + rnd() * 70, 1);
      }
      // a butt joint now and then
      x.fillStyle = "rgba(70,64,54,0.45)";
      x.fillRect(Math.floor(rnd() * w), y, 1.5, bh);
    }
    // the paint's gone in flakes, grey wood under it
    for (let k = 0; k < 90; k++) {
      x.fillStyle = `rgba(118,108,92,${0.25 + rnd() * 0.4})`;
      x.beginPath();
      x.ellipse(rnd() * w, rnd() * h, 1 + rnd() * 6, 0.6 + rnd() * 1.6, 0, 0, 6.3);
      x.fill();
    }
  });
const paperTex = () =>
  tex(256, 256, (x, w, h) => {
    x.fillStyle = "#e9e2d0";
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      x.fillStyle = i % 2 ? "rgba(150,130,96,0.10)" : "rgba(255,255,255,0.10)";
      x.fillRect(i * 32, 0, 32, h);
    }
    // a small sprig, over and over
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        const cx = i * 32 + 16;
        const cy = j * 32 + (i % 2 ? 16 : 0);
        x.fillStyle = "rgba(120,104,80,0.35)";
        x.beginPath();
        x.ellipse(cx, cy, 2, 4, 0.5, 0, 6.3);
        x.ellipse(cx + 3, cy + 3, 2, 4, -0.5, 0, 6.3);
        x.fill();
      }
    // damp: brown tide marks
    for (let k = 0; k < 3; k++) {
      const g = x.createRadialGradient(rnd() * w, rnd() * h, 4, rnd() * w, rnd() * h, 50 + rnd() * 60);
      g.addColorStop(0, "rgba(120,95,60,0.0)");
      g.addColorStop(0.8, "rgba(120,95,60,0.12)");
      g.addColorStop(1, "rgba(120,95,60,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
    }
  });
const floorTex = () =>
  tex(256, 256, (x, w, h) => {
    const n = 6;
    const bh = h / n;
    for (let i = 0; i < n; i++) {
      const tone = 96 + rnd() * 26;
      x.fillStyle = `rgb(${tone + 22},${tone},${tone - 30})`;
      x.fillRect(0, i * bh, w, bh);
      for (let k = 0; k < 40; k++) {
        x.fillStyle = `rgba(50,34,20,${0.05 + rnd() * 0.09})`;
        x.fillRect(rnd() * w, i * bh + rnd() * bh, 30 + rnd() * 90, 1);
      }
      x.fillStyle = "rgba(30,20,12,0.7)";
      x.fillRect(0, i * bh, w, 1.5);
      x.fillRect(Math.floor(rnd() * w), i * bh, 1.5, bh);
    }
    // worn paths, pale
    const g = x.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0.3, "rgba(255,240,210,0)");
    g.addColorStop(0.5, "rgba(255,240,210,0.08)");
    g.addColorStop(0.7, "rgba(255,240,210,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
  });
/** corrugated iron: the ridges run down the slope, the rust follows the rain */
const tinTex = () =>
  tex(256, 256, (x, w, h) => {
    for (let i = 0; i < w; i++) {
      const k = 0.5 + 0.5 * Math.sin((i / w) * Math.PI * 2 * 10);
      const v = 70 + k * 60;
      x.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
      x.fillRect(i, 0, 1, h);
    }
    for (let k = 0; k < 34; k++) {
      const cx = rnd() * w;
      const cy = rnd() * h;
      const g = x.createLinearGradient(cx, cy, cx, cy + 40 + rnd() * 120);
      g.addColorStop(0, `rgba(122,62,28,${0.35 + rnd() * 0.35})`);
      g.addColorStop(1, "rgba(122,62,28,0)");
      x.fillStyle = g;
      x.fillRect(cx - 2 - rnd() * 6, cy, 4 + rnd() * 12, 160);
    }
  });
function signTex(lines: string[], w = 512, h = 128, bg = "#e9e3d4", fg = "#26313c", font = "bold 64px Arial") {
  return tex(
    w,
    h,
    (x) => {
      x.fillStyle = bg;
      x.fillRect(0, 0, w, h);
      x.strokeStyle = fg;
      x.lineWidth = 6;
      x.strokeRect(8, 8, w - 16, h - 16);
      x.fillStyle = fg;
      x.font = font;
      x.textAlign = "center";
      x.textBaseline = "middle";
      lines.forEach((l, i) => x.fillText(l, w / 2, (h / (lines.length + 1)) * (i + 1)));
      // weather
      for (let k = 0; k < 60; k++) {
        x.fillStyle = `rgba(90,80,60,${rnd() * 0.18})`;
        x.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 10, 1 + rnd() * 3);
      }
    },
    false,
  );
}
/** seven forty-two */
const clockTex = () =>
  tex(
    128,
    128,
    (x) => {
      x.fillStyle = "#efe9dc";
      x.beginPath();
      x.arc(64, 64, 62, 0, 6.3);
      x.fill();
      x.fillStyle = "#222";
      x.font = "bold 15px Georgia";
      x.textAlign = "center";
      x.textBaseline = "middle";
      for (let i = 1; i <= 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        x.fillText(String(i), 64 + Math.sin(a) * 48, 64 - Math.cos(a) * 48);
      }
      const hand = (a: number, len: number, wd: number) => {
        x.lineWidth = wd;
        x.strokeStyle = "#1a1a1a";
        x.beginPath();
        x.moveTo(64, 64);
        x.lineTo(64 + Math.sin(a) * len, 64 - Math.cos(a) * len);
        x.stroke();
      };
      hand(((7 + 42 / 60) / 12) * Math.PI * 2, 30, 5);
      hand((42 / 60) * Math.PI * 2, 44, 3);
    },
    false,
  );
const drawingTex = () =>
  tex(
    256,
    192,
    (x, w, h) => {
      x.fillStyle = "#f4f1e8";
      x.fillRect(0, 0, w, h);
      x.lineWidth = 4;
      x.lineCap = "round";
      const crayon = (c: string, pts: number[][]) => {
        x.strokeStyle = c;
        x.beginPath();
        pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
        x.stroke();
      };
      // a house
      crayon("#b0402e", [[30, 150], [30, 100], [70, 70], [110, 100], [110, 150], [30, 150]]);
      // a dog
      crayon("#6b4a2a", [[140, 150], [150, 130], [190, 130], [198, 118], [205, 130], [200, 150]]);
      crayon("#6b4a2a", [[150, 150], [150, 160]]);
      crayon("#6b4a2a", [[190, 150], [190, 160]]);
      // a plane, very big
      crayon("#3a5aa0", [[40, 40], [210, 30], [230, 38], [210, 46], [40, 44]]);
      crayon("#3a5aa0", [[120, 38], [100, 10]]);
      crayon("#3a5aa0", [[120, 42], [100, 70]]);
      // the sun
      x.fillStyle = "#e6b830";
      x.beginPath();
      x.arc(230, 100, 14, 0, 6.3);
      x.fill();
      x.fillStyle = "#3a3a3a";
      x.font = "bold 20px Comic Sans MS, cursive";
      x.fillText("WREN 8", 20, h - 10);
    },
    false,
  );
const chalkTex = () =>
  tex(
    512,
    256,
    (x, w, h) => {
      x.fillStyle = "#24302a";
      x.fillRect(0, 0, w, h);
      for (let k = 0; k < 200; k++) {
        x.fillStyle = `rgba(220,225,215,${rnd() * 0.05})`;
        x.fillRect(rnd() * w, rnd() * h, 10 + rnd() * 60, 2 + rnd() * 6);
      }
      x.fillStyle = "rgba(235,238,228,0.88)";
      x.font = "30px Comic Sans MS, cursive";
      ["EVACUATION TONIGHT", "Trucks 7:30 from the square", "ONE bag each", "Wristbands ON", "Hold hands!"].forEach((l, i) => x.fillText(l, 26, 46 + i * 44));
    },
    false,
  );
const registerTex = () =>
  tex(
    512,
    384,
    (x, w, h) => {
      x.fillStyle = "#ece5d2";
      x.fillRect(0, 0, w, h);
      x.fillStyle = "rgba(0,0,0,0.12)";
      x.fillRect(w / 2 - 2, 0, 4, h);
      x.strokeStyle = "rgba(60,90,140,0.35)";
      x.lineWidth = 1;
      for (let y = 30; y < h; y += 13) {
        x.beginPath();
        x.moveTo(8, y);
        x.lineTo(w - 8, y);
        x.stroke();
      }
      x.fillStyle = "#1d2a3d";
      x.font = "bold 13px Courier New";
      x.fillText("LOWMERE  EVACUATION  19:30", 14, 20);
      x.fillText("NORTHERN PICKUP", w / 2 + 14, 20);
      x.font = "10px Courier New";
      for (let i = 0; i < 52; i++) {
        const col = i < 26 ? 0 : 1;
        const y = 41 + (i % 26) * 13;
        const nx = 14 + col * (w / 2);
        x.fillStyle = "#24324a";
        x.fillText("____________ " + (i + 1), nx, y);
        x.fillStyle = "#1f5a2a";
        x.fillText("✓", nx + 150, y);
      }
      // the one line nobody ticked
      x.fillStyle = "#7a1f1a";
      x.font = "bold 11px Courier New";
      x.fillText("ASHBY, W. (8) NOT BOARDED", w / 2 + 14, h - 18);
    },
    false,
  );
const crossTex = () =>
  tex(
    256,
    256,
    (x, w, h) => {
      x.fillStyle = "#e2dccb";
      x.fillRect(0, 0, w, h);
      x.fillStyle = "#3a3a3a";
      for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) if ((i * 7 + j * 3) % 5 === 0) x.fillRect(40 + i * 20, 40 + j * 20, 20, 20);
      x.strokeStyle = "#555";
      for (let i = 0; i <= 9; i++) {
        x.beginPath();
        x.moveTo(40 + i * 20, 40);
        x.lineTo(40 + i * 20, 220);
        x.moveTo(40, 40 + i * 20);
        x.lineTo(220, 40 + i * 20);
        x.stroke();
      }
      x.fillStyle = "#2a3a6a";
      x.font = "bold 15px Courier New";
      "HEAVEN".split("").forEach((c, i) => x.fillText(c, 45, 76 + i * 20));
      x.strokeStyle = "#2a3a6a";
      x.lineWidth = 2;
      x.beginPath();
      x.moveTo(44, 60);
      x.lineTo(58, 180);
      x.stroke();
      x.fillStyle = "#222";
      x.font = "bold 16px Georgia";
      x.fillText("LOWMERE LEDGER", 50, 24);
    },
    false,
  );
/** a soft disc of light for the ground under a lamp */
const poolTex = () =>
  tex(
    128,
    128,
    (x) => {
      const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,200,130,0.55)");
      g.addColorStop(0.5, "rgba(255,180,110,0.18)");
      g.addColorStop(1, "rgba(255,170,100,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, 128, 128);
    },
    false,
  );

/** UVs projected from the box's own axes, in metres / tile, offset so the
 *  pieces of one wall line up. */
function boxUV(g: THREE.BufferGeometry, tile: number, o = { x: 0, y: 0, z: 0 }) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    let u: number;
    let v: number;
    if (ax >= ay && ax >= az) {
      u = p.getZ(i) + o.z;
      v = p.getY(i) + o.y;
    } else if (ay >= az) {
      u = p.getX(i) + o.x;
      v = p.getZ(i) + o.z;
    } else {
      u = p.getX(i) + o.x;
      v = p.getY(i) + o.y;
    }
    uv.setXY(i, u / tile, v / tile);
  }
  uv.needsUpdate = true;
  return g;
}

// ---------------------------------------------------------------- materials
interface Mats {
  clap: THREE.MeshStandardMaterial[];
  paper: THREE.MeshStandardMaterial[];
  floor: THREE.MeshStandardMaterial;
  tin: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  oak: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  china: THREE.MeshStandardMaterial;
  food: THREE.MeshStandardMaterial;
  cloth: THREE.MeshStandardMaterial[];
  bulb: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  red: THREE.MeshStandardMaterial;
}
let M: Mats;
const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
function mats(): Mats {
  const clap = clapTex();
  const paper = paperTex();
  return {
    // faded paints: chalk white, duck-egg, sage, ochre, grey-blue
    // (peeling: the village has stood empty long enough for its paint to go)
    clap: [0xe9e4da, 0xb8cdd0, 0xb7c3a6, 0xd6bf8e, 0xa9b3bd].map((c, i) => peeling(std(c, { map: clap, roughness: 0.88 }), { ground: VILLAGE_Y + 0.2, amount: 0.34 + (i % 3) * 0.08, boards: 7 })),
    paper: [0xffffff, 0xd9e2d6, 0xf0d9c8].map((c) => std(c, { map: paper, roughness: 0.95 })),
    floor: std(0xffffff, { map: floorTex(), roughness: 0.78 }),
    tin: std(0xc4c4c0, { map: tinTex(), roughness: 0.55, metalness: 0.45 }),
    trim: peeling(std(0xe2dccf, { roughness: 0.7 }), { ground: VILLAGE_Y + 0.2, amount: 0.28 }),
    dark: std(0x2f2822, { roughness: 0.9 }),
    stone: std(0x6e6a63, { roughness: 1 }),
    ceiling: std(0x6a655c, { roughness: 1 }),
    wood: std(0x7a5a3c, { roughness: 0.75 }),
    oak: std(0x9a7a52, { roughness: 0.7 }),
    metal: std(0x8c8f92, { roughness: 0.45, metalness: 0.7 }),
    china: std(0xece8de, { roughness: 0.35 }),
    food: std(0x7a4a26, { roughness: 0.9 }),
    cloth: [0x6a2f2a, 0x3d4b5e, 0x7d7a52, 0x5a4a6a, 0xb7a88a].map((c) => std(c, { roughness: 1 })),
    bulb: std(0x2a2520, { emissive: 0xffc07a, emissiveIntensity: 0, roughness: 0.4 }),
    black: std(0x161616, { roughness: 0.6 }),
    white: std(0xf2efe8, { roughness: 0.6 }),
    red: std(0x8a2a22, { roughness: 0.6 }),
  };
}

// ---------------------------------------------------------------- building pieces
interface Shell {
  g: THREE.Group;
  glass: THREE.MeshStandardMaterial;
  /** inside the front door, a step in */
  door: THREE.Group | null;
  /** wall segments, building frame: [x0, z0, x1, z1] (for colliders) */
  walls: [number, number, number, number][];
  /** invisible boxes the camera can't pass through */
  blockers: THREE.Mesh[];
}
const T = 0.14; // wall thickness

/** One wall, along x from -len/2 to len/2, outer face toward +z, with holes. */
function wall(len: number, h: number, holes: { x0: number; x1: number; y0: number; y1: number }[], outer: THREE.Material, inner: THREE.Material, edge: THREE.Material) {
  const g = new THREE.Group();
  const add = (x0: number, x1: number, y0: number, y1: number) => {
    if (x1 - x0 < 0.01 || y1 - y0 < 0.01) return;
    const w = x1 - x0;
    const hh = y1 - y0;
    const geo = new THREE.BoxGeometry(w, hh, T);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    boxUV(geo, 1.6, { x: cx, y: cy, z: 0 });
    const m = new THREE.Mesh(geo, [edge, edge, edge, edge, outer, inner]);
    m.position.set(cx, cy, 0);
    g.add(m);
  };
  const hs = [...holes].sort((a, b) => a.x0 - b.x0);
  let cur = -len / 2;
  for (const o of hs) {
    add(cur, o.x0, 0, h);
    add(o.x0, o.x1, 0, o.y0);
    add(o.x0, o.x1, o.y1, h);
    cur = o.x1;
  }
  add(cur, len / 2, 0, h);
  return g;
}

let paneSeed = 0;
/** A window in a hole: frame, sill, glass, a curtain each side. */
function windowIn(parent: THREE.Group, x: number, y0: number, y1: number, w: number, glass: THREE.Material, curtain: THREE.Material) {
  const h = y1 - y0;
  const frame = (fw: number, fh: number, fx: number, fy: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, T + 0.04), M.trim);
    m.position.set(fx, fy, 0);
    parent.add(m);
  };
  frame(w + 0.12, 0.07, x, y1 + 0.02);
  frame(0.07, h, x - w / 2 - 0.02, (y0 + y1) / 2);
  frame(0.07, h, x + w / 2 + 0.02, (y0 + y1) / 2);
  frame(0.04, h, x, (y0 + y1) / 2); // the mullion
  frame(w, 0.04, x, (y0 + y1) / 2);
  const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.05, T + 0.16), M.trim);
  sill.position.set(x, y0 - 0.02, 0.04);
  parent.add(sill);
  // each pane its own room behind it (interior.ts), when the glass is room glass
  const pane = new THREE.Mesh(roomPane(new THREE.PlaneGeometry(w, h), w, h, (paneSeed += 1.618)), glass);
  pane.position.set(x, (y0 + y1) / 2, 0.01);
  parent.add(pane);
  // curtains, half drawn, just inside
  for (const s of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(w * 0.3, h + 0.15, 0.02), curtain);
    c.position.set(x + s * (w * 0.36), (y0 + y1) / 2 + 0.05, -T / 2 - 0.03);
    parent.add(c);
  }
}

function shell(b: Building, paint: THREE.Material, inner: THREE.Material, curtain: THREE.Material, doorOpen: number): Shell {
  const g = new THREE.Group();
  const { w, d, h } = b;
  const clinic = b.id === "clinic";
  const shed = b.id === "gen";
  // the shut houses' windows have rooms behind them; where you can walk in and
  // see the real one, plain glass
  const glass = b.open || shed ? new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.12, metalness: 0.4, emissive: 0xffb25c, emissiveIntensity: 0 }) : interiorGlass(0xffb25c);
  const dw = clinic ? 1.7 : shed ? 1.3 : 1.1; // the doorway
  const dh = clinic ? 2.25 : 2.1;
  const winW = clinic ? 1.4 : 1.0;
  const wy0 = 0.95;
  const wy1 = Math.min(h - 0.35, 2.05);
  const walls: Shell["walls"] = [];
  const blockers: THREE.Mesh[] = [];
  const blocker = (bwid: number, bh: number, bd: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bwid, bh, bd));
    m.position.set(x, y, z);
    m.visible = false;
    g.add(m);
    blockers.push(m);
  };

  // front
  const frontHoles = [{ x0: -dw / 2, x1: dw / 2, y0: 0, y1: dh }];
  const winX = clinic ? [-3.2, 3.2] : shed ? [] : [-w * 0.3, w * 0.3];
  for (const x of winX) frontHoles.push({ x0: x - winW / 2, x1: x + winW / 2, y0: wy0, y1: wy1 });
  const front = wall(w, h, frontHoles, paint, inner, paint);
  front.position.set(0, 0, d / 2 - T / 2);
  for (const x of winX) windowIn(front, x, wy0, wy1, winW, glass, curtain);
  g.add(front);
  walls.push([-w / 2, d / 2 - T / 2, -dw / 2, d / 2 - T / 2], [dw / 2, d / 2 - T / 2, w / 2, d / 2 - T / 2]);
  blocker((w - dw) / 2, h, T, -(w + dw) / 4, h / 2, d / 2 - T / 2);
  blocker((w - dw) / 2, h, T, (w + dw) / 4, h / 2, d / 2 - T / 2);
  blocker(dw, h - dh, T, 0, (h + dh) / 2, d / 2 - T / 2);
  // back
  const backHoles = shed ? [] : [{ x0: w * 0.15, x1: w * 0.15 + 0.9, y0: 1.05, y1: wy1 }];
  const back = wall(w, h, backHoles, paint, inner, paint);
  back.position.set(0, 0, -d / 2 + T / 2);
  back.rotation.y = Math.PI;
  if (!shed) windowIn(back, -(w * 0.15 + 0.45), 1.05, wy1, 0.9, glass, curtain);
  g.add(back);
  walls.push([-w / 2, -d / 2 + T / 2, w / 2, -d / 2 + T / 2]);
  blocker(w, h, T, 0, h / 2, -d / 2 + T / 2);
  // sides
  for (const s of [-1, 1]) {
    const len = d - 2 * T;
    const holes = shed ? [] : [{ x0: -winW / 2, x1: winW / 2, y0: wy0, y1: wy1 }];
    const side = wall(len, h, holes, paint, inner, paint);
    side.position.set((s * (w - T)) / 2, 0, 0);
    side.rotation.y = (s * Math.PI) / 2;
    if (!shed) windowIn(side, 0, wy0, wy1, winW, glass, curtain);
    g.add(side);
    walls.push([(s * (w - T)) / 2, -d / 2, (s * (w - T)) / 2, d / 2]);
    blocker(T, h, d, (s * (w - T)) / 2, h / 2, 0);
  }
  // a stone footing outside, and the floor
  const foot = new THREE.Mesh(boxUV(new THREE.BoxGeometry(w + 0.1, 0.28, d + 0.1), 1), M.stone);
  foot.position.y = 0.1;
  foot.scale.set(1, 1, 1);
  g.add(foot);
  const floor = new THREE.Mesh(boxUV(new THREE.BoxGeometry(w - 2 * T, 0.06, d - 2 * T), 1.4), shed ? M.stone : M.floor);
  floor.position.y = 0.03;
  g.add(floor);
  // skirting and a picture rail
  if (!shed)
    for (const [sw, sd, sx, sz] of [
      [w - 2 * T, 0.03, 0, d / 2 - T - 0.015],
      [w - 2 * T, 0.03, 0, -d / 2 + T + 0.015],
      [0.03, d - 2 * T, w / 2 - T - 0.015, 0],
      [0.03, d - 2 * T, -w / 2 + T + 0.015, 0],
    ]) {
      const sk = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.12, sd), M.dark);
      sk.position.set(sx, 0.09, sz);
      g.add(sk);
    }
  // ceiling
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(w - 2 * T, 0.04, d - 2 * T), M.ceiling);
  ceil.position.y = h - 0.02;
  g.add(ceil);
  // roof: the ridge runs along the front; gables on the sides; tin
  const pitch = shed ? 0.18 : 0.52;
  const over = shed ? 0.25 : 0.4;
  const rise = (d / 2) * Math.tan(pitch);
  const half = d / 2 + over;
  const sw = half / Math.cos(pitch);
  for (const s of [1, -1]) {
    const geo = boxUV(new THREE.BoxGeometry(w + 2 * over, 0.07, sw), 1.1);
    const slab = new THREE.Mesh(geo, M.tin);
    slab.rotation.x = s * pitch;
    const zc = (s * half) / 2;
    slab.position.set(0, h + rise - Math.abs(zc) * Math.tan(pitch) + 0.06, zc);
    g.add(slab);
    // fascia board under the eave
    const fas = new THREE.Mesh(new THREE.BoxGeometry(w + 2 * over, 0.16, 0.04), M.trim);
    fas.position.set(0, h + rise - half * Math.tan(pitch) - 0.02, s * half);
    g.add(fas);
  }
  blocker(w + 0.5, rise + 0.3, d + 0.6, 0, h + rise / 2, 0);
  // gables, on the sides
  for (const s of [-1, 1]) {
    const shp = new THREE.Shape();
    shp.moveTo(-d / 2, 0);
    shp.lineTo(d / 2, 0);
    shp.lineTo(0, rise);
    shp.closePath();
    const geo = new THREE.ExtrudeGeometry(shp, { depth: T, bevelEnabled: false });
    geo.translate(0, 0, -T / 2);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 1.6, uv.getY(i) / 1.6);
    const gab = new THREE.Mesh(geo, paint);
    gab.rotation.y = Math.PI / 2;
    gab.position.set((s * (w - T)) / 2, h, 0);
    g.add(gab);
  }
  // a chimney on the back slope
  if (!shed && !clinic) {
    const ch = new THREE.Mesh(boxUV(new THREE.BoxGeometry(0.5, 1.4, 0.5), 1), M.stone);
    ch.position.set(w * 0.28, h + rise * 0.6 + 0.4, -d * 0.18);
    g.add(ch);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 0.6), M.dark);
    cap.position.set(w * 0.28, h + rise * 0.6 + 1.12, -d * 0.18);
    g.add(cap);
  }
  // the porch: boards, two posts, a lean-to roof
  if (!shed) {
    const pw = clinic ? 4.2 : Math.min(w - 1, 3.4);
    const deck = new THREE.Mesh(boxUV(new THREE.BoxGeometry(pw, 0.08, 1.7), 1.4), M.floor);
    deck.position.set(0, 0.05, d / 2 + 0.85);
    g.add(deck);
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.35, 0.11), M.trim);
      post.position.set((s * (pw - 0.2)) / 2, 1.18, d / 2 + 1.6);
      g.add(post);
    }
    const pr = new THREE.Mesh(boxUV(new THREE.BoxGeometry(pw + 0.3, 0.05, 1.95), 1.1), M.tin);
    pr.position.set(0, 2.42, d / 2 + 0.95);
    pr.rotation.x = 0.14;
    g.add(pr);
  }
  // the door
  let door: THREE.Group | null = null;
  if (!clinic) {
    door = new THREE.Group();
    door.position.set(-dw / 2, 0, d / 2 - T / 2);
    const slab = new THREE.Mesh(boxUV(new THREE.BoxGeometry(dw - 0.04, dh - 0.03, 0.05), 1.6), shed ? M.tin : M.trim);
    slab.position.set(dw / 2, dh / 2, 0);
    door.add(slab);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), M.metal);
    knob.position.set(dw - 0.12, 1.0, 0.05);
    door.add(knob);
    door.rotation.y = doorOpen;
    g.add(door);
  }
  // door and corner trim
  for (const s of [-1, 1]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.08, dh + 0.06, T + 0.05), M.trim);
    jamb.position.set((s * (dw + 0.08)) / 2, dh / 2, d / 2 - T / 2);
    g.add(jamb);
    for (const z of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.1, h, 0.1), M.trim);
      c.position.set((s * w) / 2, h / 2, (z * d) / 2);
      g.add(c);
    }
  }
  const head = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.2, 0.08, T + 0.05), M.trim);
  head.position.set(0, dh + 0.04, d / 2 - T / 2);
  g.add(head);
  return { g, glass, door, walls, blockers };
}

// ---------------------------------------------------------------- furniture (building frame)
function box(parent: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, ry = 0, tile = 0) {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (tile) boxUV(geo, tile);
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  parent.add(mesh);
  return mesh;
}
function table(p: THREE.Object3D, x: number, z: number, w = 1.3, d = 0.85, ry = 0) {
  const t = new THREE.Group();
  box(t, w, 0.05, d, M.oak, 0, 0.75, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(t, 0.06, 0.73, 0.06, M.wood, (sx * (w - 0.12)) / 2, 0.365, (sz * (d - 0.12)) / 2);
  t.position.set(x, 0, z);
  t.rotation.y = ry;
  p.add(t);
  block(p, w, 0.78, d, x, 0.39, z, ry);
  return t;
}
function chair(p: THREE.Object3D, x: number, z: number, ry: number, fallen = false) {
  const c = new THREE.Group();
  box(c, 0.42, 0.04, 0.42, M.wood, 0, 0.46, 0);
  box(c, 0.42, 0.5, 0.04, M.wood, 0, 0.72, -0.19);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(c, 0.04, 0.46, 0.04, M.wood, sx * 0.18, 0.23, sz * 0.18);
  c.position.set(x, 0, z);
  c.rotation.y = ry;
  if (fallen) {
    c.rotation.x = -Math.PI / 2;
    c.position.y = 0.02;
    c.position.z += 0.45;
  }
  p.add(c);
  return c;
}
function plate(p: THREE.Object3D, x: number, z: number, full: boolean, y = 0.775) {
  const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.02, 16), M.china);
  pl.position.set(x, y + 0.01, z);
  p.add(pl);
  if (full) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 6), M.food);
    f.scale.set(1, 0.4, 0.8);
    f.position.set(x, y + 0.035, z);
    p.add(f);
  }
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.09, 12), M.china);
  cup.position.set(x + 0.18, y + 0.045, z + 0.06);
  p.add(cup);
}
function bed(p: THREE.Object3D, x: number, z: number, ry: number, w = 0.95, l = 1.95, blanket = M.cloth[1]) {
  const b = new THREE.Group();
  box(b, w + 0.06, 0.3, l + 0.06, M.wood, 0, 0.2, 0);
  const mat = new THREE.Mesh(new RoundedBoxGeometry(w, 0.16, l, 2, 0.05), M.white);
  mat.position.y = 0.42;
  b.add(mat);
  const bl = new THREE.Mesh(new RoundedBoxGeometry(w + 0.04, 0.08, l * 0.62, 2, 0.03), blanket);
  bl.position.set(0, 0.5, l * 0.16);
  b.add(bl);
  const pil = new THREE.Mesh(new RoundedBoxGeometry(w * 0.6, 0.1, 0.32, 2, 0.04), M.china);
  pil.position.set(0, 0.54, -l / 2 + 0.25);
  b.add(pil);
  box(b, w + 0.06, 0.8, 0.05, M.wood, 0, 0.45, -l / 2 - 0.02);
  b.position.set(x, 0, z);
  b.rotation.y = ry;
  p.add(b);
  block(p, w + 0.06, 0.56, l + 0.1, x, 0.28, z, ry);
  return b;
}
function radio(p: THREE.Object3D, x: number, y: number, z: number, ry: number) {
  const r = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.26, 0.18, 2, 0.03), M.wood);
  body.position.y = 0.13;
  r.add(body);
  box(r, 0.2, 0.16, 0.01, M.black, -0.08, 0.13, 0.091);
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.045, 14), M.bulb);
  dial.position.set(0.11, 0.15, 0.092);
  r.add(dial);
  r.position.set(x, y, z);
  r.rotation.y = ry;
  p.add(r);
  return r;
}
/** a table lamp; its shade has its own material so it can be lit alone */
function lamp(p: THREE.Object3D, x: number, y: number, z: number) {
  const shadeM = std(0xd9c9a0, { emissive: 0xffc27a, emissiveIntensity: 0, roughness: 0.9, side: THREE.DoubleSide });
  const l = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.05, 12), M.metal);
  base.position.y = 0.025;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 6), M.metal);
  stem.position.y = 0.2;
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, 0.2, 16, 1, true), shadeM);
  shade.position.y = 0.42;
  l.add(base, stem, shade);
  l.position.set(x, y, z);
  p.add(l);
  return { group: l, mat: shadeM };
}
function wallClock(p: THREE.Object3D, x: number, y: number, z: number, ry: number, face: THREE.Texture) {
  const c = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 20), M.wood);
  rim.rotation.x = Math.PI / 2;
  const f = new THREE.Mesh(new THREE.CircleGeometry(0.15, 20), new THREE.MeshStandardMaterial({ map: face, roughness: 0.6 }));
  f.position.z = 0.027;
  c.add(rim, f);
  c.position.set(x, y, z);
  c.rotation.y = ry;
  p.add(c);
  return c;
}
function picture(p: THREE.Object3D, x: number, y: number, z: number, ry: number, w: number, h: number, m: THREE.Material) {
  const f = new THREE.Group();
  box(f, w + 0.06, h + 0.06, 0.03, M.dark, 0, 0, 0);
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  pic.position.z = 0.017;
  f.add(pic);
  f.position.set(x, y, z);
  f.rotation.y = ry;
  p.add(f);
  return f;
}
function suitcase(p: THREE.Object3D, x: number, y: number, z: number, ry: number, m: THREE.Material, s = 1) {
  const c = new THREE.Mesh(new RoundedBoxGeometry(0.55 * s, 0.38 * s, 0.2 * s, 2, 0.03), m);
  c.position.set(x, y + 0.19 * s, z);
  c.rotation.y = ry;
  p.add(c);
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.06 * s, 0.012, 4, 10, Math.PI), M.black);
  h.position.set(x, y + 0.38 * s + 0.005, z);
  h.rotation.y = ry;
  p.add(h);
}

// ---------------------------------------------------------------- the ghosts
const ghostMat = (tint: number) => new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
interface Ghost {
  p: Person;
  m: THREE.MeshBasicMaterial;
  want: number;
}
function ghost(sex: "m" | "f", at: THREE.Vector3, yaw: number, pose: "sit" | "idle" | "talk", tint = 0xbfe6ef, height = 1, hair = "simpleparted"): Ghost {
  const p = new Person({ sex, skin: 1, hair, hairColor: 0x333333, top: 0xffffff, sleeves: true, pants: 0xffffff, shoes: 0xffffff, height, width: height < 0.8 ? 0.85 : 1 });
  const m = ghostMat(tint);
  p.whenReady(() =>
    p.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.material = m;
        mesh.castShadow = false;
      }
    }),
  );
  p.root.position.copy(at);
  p.root.rotation.y = yaw;
  p.setBase(pose, 1, 0);
  world.scene.add(p.root);
  track(p);
  const g: Ghost = { p, m, want: 0.5 };
  // its own fade, so it keeps easing through cutscenes too
  let last = performance.now();
  const fade = () => {
    if (!p.root.parent) return;
    const now = performance.now();
    const k = Math.min(1, ((now - last) / 1000) * 2.2);
    last = now;
    m.opacity += (g.want - m.opacity) * k;
    requestAnimationFrame(fade);
  };
  requestAnimationFrame(fade);
  return g;
}
function dropGhost(g: Ghost) {
  untrack(g.p);
  g.p.root.removeFromParent();
}

// ---------------------------------------------------------------- the village
interface Room {
  id: Mem;
  b: Building;
  lamp: THREE.MeshStandardMaterial;
  /** where the lamp is (world), where the room's light hangs */
  lampAt: THREE.Vector3;
  lightAt: THREE.Vector3;
  done: boolean;
}

const rooms: Room[] = [];
const glass: Record<string, THREE.MeshStandardMaterial> = {};
const doors: Record<string, THREE.Group> = {};
/** the street's lamp heads (world), and their glow */
const lampHeads: THREE.Vector3[] = [];
let pools: THREE.MeshBasicMaterial;
let cones: THREE.MeshBasicMaterial;
let streetLights: THREE.PointLight[] = [];
let roomLight: THREE.PointLight;
let mastLamp: THREE.MeshStandardMaterial;
let paLamp: THREE.MeshStandardMaterial;
let flywheel: THREE.Object3D;
let cupboardDoor: THREE.Group;
let root: THREE.Group;
let built = false;

let phase: Phase = "walk";
let spin = 0;
let waves = 0;
/** 0 off .. 1 fully lit (eases, flickers) */
let power = 0;
let powerWant = 0;
let flick = 0;
let saidArrive = false;
let saidClock = false;
let saidGen = false;
let wren: Ghost | null = null;
let wrenRun = 0;
let busy = false;
let radioT = 20;
let repeatT = 14;
let mimicDone = false;
let remnantDone = false;
let observerDone = false;
let indoorSet = false;
let hum: { osc: OscillatorNode; gain: GainNode } | null = null;
let humT = 0;

function powerHum(level: number) {
  const ctx = sfx.ctx;
  if (!ctx) return;
  if (!hum && level > 0) {
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 50;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 180;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(lp).connect(gain).connect(sfx.master ?? ctx.destination);
    osc.start();
    hum = { osc, gain };
  }
  if (!hum) return;
  hum.gain.gain.setTargetAtTime(level, ctx.currentTime, 0.4);
}

function build() {
  M = mats();
  root = new THREE.Group();
  root.position.set(VILLAGE.x, VILLAGE_Y, VILLAGE.z);
  root.name = "lowmere";
  const statics = new THREE.Group();
  root.add(statics);
  const clock = clockTex();
  const paintOf: Record<string, number> = { ashby: 2, halloran: 1, school: 3, white: 0, blue: 4, green: 2, clinic: 0, gen: 0 };
  const paperOf: Record<string, number> = { ashby: 0, halloran: 2, school: 1, white: 0, blue: 1, green: 2, clinic: 1, gen: 0 };
  const blockers: THREE.Mesh[] = [];
  for (const b of BUILDINGS) {
    const openDoor = b.open ? -1.75 : b.id === "gen" ? -1.4 : 0;
    const sh = shell(b, b.id === "gen" ? M.tin : M.clap[paintOf[b.id]], M.paper[paperOf[b.id]], M.cloth[(paintOf[b.id] + 2) % 5], openDoor);
    sh.g.position.set(b.x, 0, b.z);
    sh.g.rotation.y = yawOf(b.face);
    glass[b.id] = sh.glass;
    if (sh.door) doors[b.id] = sh.door;
    blockers.push(...sh.blockers);
    statics.add(sh.g);
    // the structure: walls (with the doorway left open), the floor you stand
    // on, the porch deck and its posts, the door itself where it hangs
    for (const [x0, z0, x1, z1] of sh.walls) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      addSolid(sh.g, len + T, b.h, T, (x0 + x1) / 2, b.h / 2, (z0 + z1) / 2, { rot: [0, Math.atan2(-(z1 - z0), x1 - x0), 0] });
    }
    addSolid(sh.g, b.w, 0.36, b.d, 0, 0.06 - 0.18, 0, { footing: b.id === "gen" ? "rock" : "wood" });
    if (b.id !== "gen") {
      const pw = b.id === "clinic" ? 4.2 : Math.min(b.w - 1, 3.4);
      addSolid(sh.g, pw, 0.3, 1.7, 0, 0.09 - 0.15, b.d / 2 + 0.85);
      for (const sx of [-1, 1]) addSolid(sh.g, 0.14, 2.35, 0.14, (sx * (pw - 0.2)) / 2, 1.18, b.d / 2 + 1.6);
    }
    if (sh.door) {
      const dw = b.id === "gen" ? 1.3 : 1.1;
      addSolid(sh.door, dw - 0.04, 2.08, 0.06, dw / 2, 1.04, 0);
    }
    furnish(b, sh.g, clock);
  }
  for (const m of blockers) world.cameraBlockers.push(m);

  street(statics);
  // bake: one mesh per material (doors, lamps and the people stay their own)
  bake(statics);
  world.scene.add(root);
  roomLight = new THREE.PointLight(0xffc27e, 0, 7, 2);
  world.scene.add(roomLight);
  streetLights = [0, 1].map(() => {
    const l = new THREE.PointLight(0xffb468, 0, 16, 1.8);
    world.scene.add(l);
    return l;
  });
}

/** What's in each house. Building frame: front door at +z, floor at 0. */
function furnish(b: Building, g: THREE.Group, clock: THREE.Texture) {
  const { w, d } = b;
  const inX = w / 2 - T;
  const inZ = d / 2 - T;
  const roomOf = (id: Mem, lampLocal: [number, number, number]) => {
    const l = lamp(g, ...lampLocal);
    rooms.push({ id, b, lamp: l.mat, lampAt: bw(b, lampLocal[0], lampLocal[2], lampLocal[1] + 0.4), lightAt: bw(b, lampLocal[0] * 0.6, lampLocal[2] * 0.6, 1.25), done: false });
  };
  if (b.id === "ashby") {
    // the kitchen-living room: tea on the table, three places, one chair over
    table(g, -0.6, -0.4, 1.3, 0.85);
    plate(g, -0.9, -0.6, true);
    plate(g, -0.3, -0.6, false);
    plate(g, -0.6, -0.05, true); // hers: still full
    chair(g, -0.9, -1.15, 0);
    chair(g, -0.3, -1.15, 0);
    chair(g, -0.6, 0.45, Math.PI, true);
    // stove and pipe, sideboard, the lamp on it
    box(g, 0.7, 0.85, 0.6, M.black, -inX + 0.4, 0.425, -inZ + 0.4);
    block(g, 0.7, 0.85, 0.6, -inX + 0.4, 0.425, -inZ + 0.4);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, b.h - 0.9, 8), M.black);
    pipe.position.set(-inX + 0.4, 0.85 + (b.h - 0.9) / 2, -inZ + 0.4);
    g.add(pipe);
    const kettle = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), M.metal);
    kettle.scale.y = 0.8;
    kettle.position.set(-inX + 0.35, 0.93, -inZ + 0.35);
    g.add(kettle);
    box(g, 1.4, 0.8, 0.45, M.wood, inX - 0.9, 0.4, -inZ + 0.25);
    block(g, 1.4, 0.8, 0.45, inX - 0.9, 0.4, -inZ + 0.25);
    roomOf("ashby", [inX - 0.55, 0.8, -inZ + 0.25]);
    radio(g, inX - 1.3, 0.8, -inZ + 0.25, 0);
    wallClock(g, 0.6, 1.95, -inZ + 0.01, 0, clock);
    // her bed in the corner, the drawing pinned over it
    bed(g, inX - 0.55, inZ - 1.3, Math.PI, 0.8, 1.6, M.cloth[0]);
    picture(g, inX - 0.01, 1.35, inZ - 1.3, -Math.PI / 2, 0.42, 0.32, new THREE.MeshStandardMaterial({ map: drawingTex(), roughness: 0.9 }));
    // a dog's bowl by the stove; bags by the door
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.06, 14), M.red);
    bowl.position.set(-inX + 1.0, 0.03, -inZ + 0.5);
    g.add(bowl);
    suitcase(g, 1.0, 0, inZ - 0.25, 0.1, M.cloth[1]);
    suitcase(g, 1.55, 0, inZ - 0.3, -0.2, M.cloth[3], 0.8);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.2), M.cloth[0]);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(-0.6, 0.065, -0.4);
    g.add(rug);
  }
  if (b.id === "halloran") {
    // the front room: two armchairs at the radio, a crossword nearly done
    for (const [x, z, ry] of [[-0.9, -0.6, 0.5], [0.6, -0.9, -0.3]] as const) {
      const a = new THREE.Group();
      box(a, 0.8, 0.42, 0.78, M.cloth[2], 0, 0.3, 0);
      box(a, 0.8, 0.6, 0.16, M.cloth[2], 0, 0.75, -0.32);
      box(a, 0.14, 0.24, 0.7, M.cloth[2], -0.33, 0.6, 0.02);
      box(a, 0.14, 0.24, 0.7, M.cloth[2], 0.33, 0.6, 0.02);
      a.position.set(x, 0, z);
      a.rotation.y = ry;
      g.add(a);
      block(g, 0.8, 0.9, 0.78, x, 0.45, z, ry);
    }
    box(g, 0.6, 0.5, 0.45, M.wood, -0.15, 0.25, -inZ + 0.35);
    block(g, 0.6, 0.5, 0.45, -0.15, 0.25, -inZ + 0.35);
    radio(g, -0.15, 0.5, -inZ + 0.35, 0);
    roomOf("halloran", [0.35, 0.5, -inZ + 0.3]);
    const low = table(g, -0.1, 0.1, 0.7, 0.5);
    low.scale.y = 0.6;
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshStandardMaterial({ map: crossTex(), roughness: 1 }));
    paper.rotation.x = -Math.PI / 2;
    paper.rotation.z = 0.3;
    paper.position.set(-0.1, 0.475, 0.1);
    g.add(paper);
    plate(g, 0.15, 0.2, false, 0.45);
    wallClock(g, inX - 0.01, 1.9, -0.6, -Math.PI / 2, clock);
    bed(g, -inX + 0.75, inZ - 1.2, Math.PI / 2, 1.4, 1.95, M.cloth[4]);
    picture(g, -0.8, 1.6, -inZ + 0.01, 0, 0.5, 0.36, M.cloth[1]);
    picture(g, 0.3, 1.7, -inZ + 0.01, 0, 0.3, 0.4, M.cloth[3]);
    // his coat still on the hook; hers gone
    box(g, 0.5, 0.04, 0.04, M.wood, inX - 0.01 - 0.02, 1.7, inZ - 0.7, Math.PI / 2);
    box(g, 0.4, 0.8, 0.12, M.cloth[1], inX - 0.1, 1.3, inZ - 0.7, Math.PI / 2);
  }
  if (b.id === "school") {
    // the schoolroom: desks in rows, the blackboard, small coats on the pegs
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), new THREE.MeshStandardMaterial({ map: chalkTex(), roughness: 0.95 }));
    board.position.set(0, 1.55, -inZ + 0.02);
    g.add(board);
    box(g, 2.5, 0.05, 0.08, M.wood, 0, 0.93, -inZ + 0.05);
    table(g, -1.6, -inZ + 1.0, 1.2, 0.6);
    roomOf("school", [-1.9, 0.775, -inZ + 1.0]);
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 3; c++) {
        const x = -1.6 + c * 1.6;
        const z = -0.3 + r * 1.25;
        const t = table(g, x, z, 0.8, 0.5);
        t.scale.y = 0.8;
        chair(g, x, z + 0.48, Math.PI, r === 1 && c === 2).scale.setScalar(0.85);
      }
    for (let i = 0; i < 6; i++) {
      box(g, 0.03, 0.03, 0.12, M.metal, -inX + 0.06, 1.45, inZ - 0.5 - i * 0.35);
      if (i % 2 === 0) box(g, 0.08, 0.55, 0.3, M.cloth[i % 5], -inX + 0.1, 1.15, inZ - 0.5 - i * 0.35);
    }
    wallClock(g, 1.7, 2.2, -inZ + 0.01, 0, clock);
  }
  if (b.id === "clinic") {
    // reception: the counter, the register open on it, the PA set behind
    box(g, 2.6, 1.0, 0.6, M.trim, -1.6, 0.5, -0.3);
    block(g, 2.7, 1.05, 0.7, -1.6, 0.52, -0.3);
    box(g, 2.7, 0.05, 0.7, M.oak, -1.6, 1.02, -0.3);
    const reg = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.46), new THREE.MeshStandardMaterial({ map: registerTex(), roughness: 0.95 }));
    reg.rotation.x = -Math.PI / 2;
    reg.rotation.z = 0.08;
    reg.position.set(-1.6, 1.05, -0.3);
    g.add(reg);
    box(g, 1.2, 0.75, 0.55, M.wood, -2.6, 0.375, -inZ + 0.35);
    block(g, 1.2, 0.75, 0.55, -2.6, 0.375, -inZ + 0.35);
    radio(g, -2.85, 0.75, -inZ + 0.35, 0).scale.setScalar(1.3);
    const mic = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.22, 8), M.black);
    mic.position.set(-2.3, 0.86, -inZ + 0.35);
    mic.rotation.z = 0.3;
    g.add(mic);
    wallClock(g, -1.6, 2.4, -inZ + 0.01, 0, clock);
    // the ward: two beds behind a rail
    bed(g, 2.4, -0.6, 0, 0.9, 1.95, M.cloth[1]);
    bed(g, 3.7, -0.6, 0, 0.9, 1.95, M.cloth[1]);
    box(g, 2.8, 0.03, 0.03, M.metal, 3.05, 2.35, 0.6);
    const curtain = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.9, 0.02), M.cloth[4]);
    curtain.position.set(2.0, 1.4, 0.6);
    g.add(curtain);
    box(g, 0.9, 1.9, 0.4, M.white, inX - 0.5, 0.95, -inZ + 0.25);
    block(g, 0.9, 1.9, 0.4, inX - 0.5, 0.95, -inZ + 0.25);
    block(g, 1.1, 2.2, 0.64, 0.55, 1.1, -inZ + 0.33); // the linen cupboard
    box(g, 0.02, 1.7, 0.36, M.metal, inX - 0.95, 0.95, -inZ + 0.25);
    // the linen cupboard, tall, by the back wall: her door
    // an open carcass: back, sides, top, floor (she has to fit in it)
    box(g, 1.1, 2.2, 0.03, M.trim, 0.55, 1.1, -inZ + 0.03);
    box(g, 0.03, 2.2, 0.62, M.trim, 0.015, 1.1, -inZ + 0.33);
    box(g, 0.03, 2.2, 0.62, M.trim, 1.085, 1.1, -inZ + 0.33);
    box(g, 1.1, 0.03, 0.62, M.trim, 0.55, 2.2, -inZ + 0.33);
    box(g, 1.1, 0.04, 0.62, M.dark, 0.55, 0.02, -inZ + 0.33);
    cupboardDoor = new THREE.Group();
    cupboardDoor.position.set(0.0, 0, -inZ + 0.65);
    box(cupboardDoor, 1.06, 2.1, 0.04, M.trim, 0.53, 1.07, 0);
    box(cupboardDoor, 0.04, 0.12, 0.04, M.metal, 0.95, 1.05, 0.03);
    g.add(cupboardDoor);
    // inside it: her blanket, the torch, the collar
    const nest = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.18, 0.5, 2, 0.06), M.cloth[0]);
    nest.position.set(0.55, 0.12, -inZ + 0.33);
    g.add(nest);
    const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.2, 8), M.black);
    torch.rotation.z = Math.PI / 2;
    torch.position.set(0.3, 0.24, -inZ + 0.3);
    g.add(torch);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 4, 14), M.red);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0.75, 0.23, -inZ + 0.33);
    g.add(collar);
    // shelves of folded sheets above her
    for (let i = 0; i < 3; i++) {
      box(g, 1.0, 0.03, 0.55, M.trim, 0.55, 1.05 + i * 0.4, -inZ + 0.33);
      box(g, 0.8, 0.16, 0.4, M.white, 0.55, 1.15 + i * 0.4, -inZ + 0.33);
    }
    // the sign over the door
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5), new THREE.MeshStandardMaterial({ map: signTex(["LOWMERE CLINIC"], 512, 100, "#ece6d8", "#2a4a7a", "bold 54px Arial"), roughness: 0.8 }));
    sign.position.set(0, b.h + 0.05, d / 2 + 0.02);
    g.add(sign);
    // the mast on the roof, a lamp on top for the planes
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 6, 6), M.metal);
    mast.position.set(-w / 2 + 1.2, b.h + 3, -d / 2 + 1.0);
    g.add(mast);
    for (let i = 0; i < 4; i++) box(g, 0.6 - i * 0.1, 0.03, 0.03, M.metal, -w / 2 + 1.2, b.h + 1.6 + i * 1.2, -d / 2 + 1.0);
    mastLamp = std(0x401010, { emissive: 0xff3020, emissiveIntensity: 0 });
    const ml = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), mastLamp);
    ml.position.set(-w / 2 + 1.2, b.h + 6.05, -d / 2 + 1.0);
    g.add(ml);
  }
  if (b.id === "white" || b.id === "blue" || b.id === "green") {
    // shut houses: you only see their windows (and what's behind the curtains)
    table(g, 0, -0.5, 1.1, 0.75);
    chair(g, 0.4, -1.1, 0);
    box(g, 1.2, 0.8, 0.45, M.wood, -inX + 0.8, 0.4, -inZ + 0.25);
    block(g, 1.2, 0.8, 0.45, -inX + 0.8, 0.4, -inZ + 0.25);
  }
  if (b.id === "gen") {
    // the generator: an engine on skids, a flywheel, the fuel drum
    box(g, 1.2, 0.12, 0.7, M.dark, 0, 0.06, -0.3);
    block(g, 1.4, 0.75, 0.8, 0.1, 0.37, -0.3);
    block(g, 0.65, 0.9, 0.65, -0.95, 0.45, -0.6);
    const eng = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.6, 0.55, 2, 0.05), std(0x3a5a3a, { roughness: 0.6, metalness: 0.4 }));
    eng.position.set(0, 0.42, -0.3);
    g.add(eng);
    flywheel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 18), M.metal);
    flywheel.rotation.z = Math.PI / 2;
    flywheel.position.set(0.5, 0.45, -0.3);
    g.add(flywheel);
    const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 8), M.black);
    exh.position.set(-0.3, 1.5, -0.45);
    g.add(exh);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.88, 16), std(0x7a2a1c, { roughness: 0.6, metalness: 0.4 }));
    drum.position.set(-0.95, 0.44, -0.6);
    g.add(drum);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.25), new THREE.MeshStandardMaterial({ map: signTex(["GENERATOR"], 256, 64, "#d8cf9a", "#222", "bold 36px Arial"), roughness: 0.8 }));
    sign.position.set(0, b.h - 0.25, d / 2 + 0.01);
    g.add(sign);
  }
}

function street(p: THREE.Group) {
  // lamp posts down the street, alternate sides
  const heads: [number, number][] = [[-3.6, 27], [3.6, 17], [-3.6, 6], [3.6, -4], [-3.6, -14]];
  pools = new THREE.MeshBasicMaterial({ map: poolTex(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  cones = new THREE.MeshBasicMaterial({ color: 0xffc98a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  for (const [x, z] of heads) {
    const s = Math.sign(x);
    box(p, 0.16, 5.4, 0.16, M.wood, x, 2.7, z);
    box(p, 1.4, 0.08, 0.08, M.wood, x - s * 0.6, 5.1, z);
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.32, 0.2, 12, 1, true), M.dark);
    hood.position.set(x - s * 1.2, 5.0, z);
    p.add(hood);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), M.bulb);
    bulb.position.set(x - s * 1.2, 4.9, z);
    p.add(bulb);
    lampHeads.push(vw(x - s * 1.2, z, 4.85));
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), pools);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x - s * 1.2, 0.04, z);
    root.add(pool);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 2.2, 4.8, 16, 1, true), cones);
    cone.position.set(x - s * 1.2, 2.45, z);
    root.add(cone);
    world.colliders.push({ x: VILLAGE.x + x, z: VILLAGE.z + z, r: 0.25 });
  }
  // the wire: generator shed to each post, then over to the houses
  const wire = new THREE.LineBasicMaterial({ color: 0x1a1a1a });
  const sag = (a: THREE.Vector3, b: THREE.Vector3) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) {
      const k = i / 8;
      pts.push(a.clone().lerp(b, k).setY(a.y + (b.y - a.y) * k - Math.sin(k * Math.PI) * 0.35));
    }
    p.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wire));
  };
  const top = heads.map(([x, z]) => new THREE.Vector3(x, 5.2, z));
  sag(new THREE.Vector3(-11.2, 2.5, 31), top[0]);
  for (let i = 0; i < top.length - 1; i++) sag(top[i], top[i + 1]);
  for (const b of BUILDINGS) {
    if (b.id === "gen") continue;
    const near = top.reduce((a, c) => (Math.hypot(c.x - b.x, c.z - b.z) < Math.hypot(a.x - b.x, a.z - b.z) ? c : a));
    const e = bw(b, b.w * 0.35, b.d / 2, b.h + 0.1).sub(root.position);
    sag(near, e);
  }
  // the square: a notice board, bags nobody came back for, the PA horn
  box(p, 0.1, 2.0, 0.1, M.wood, -2.2, 1.0, -16.5);
  box(p, 0.1, 2.0, 0.1, M.wood, -0.6, 1.0, -16.5);
  const note = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9), new THREE.MeshStandardMaterial({ map: signTex(["EVACUATION TONIGHT", "TRUCKS 7:30 · ONE BAG EACH", "WRISTBANDS ON"], 512, 320, "#e8e2cf", "#5a1f1a", "bold 34px Arial"), roughness: 0.9 }));
  note.position.set(-1.4, 1.45, -16.44);
  p.add(note);
  box(p, 1.6, 1.0, 0.05, M.wood, -1.4, 1.45, -16.5);
  block(p, 1.8, 2.0, 0.16, -1.4, 1.0, -16.5);
  block(p, 1.9, 0.6, 1.3, 1.8, 0.3, -15.05); // the bags
  for (let i = 0; i < 7; i++) suitcase(p, 1.2 + (i % 3) * 0.6, (i > 4 ? 0.38 : 0) + 0, -15.5 + Math.floor(i / 3) * 0.45, (i * 0.7) % 1.2 - 0.4, M.cloth[i % 5], 0.9 + (i % 2) * 0.2);
  box(p, 0.12, 4.2, 0.12, M.metal, 4.2, 2.1, -18.5);
  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.3, 0.55, 12, 1, true), M.metal);
  horn.rotation.x = Math.PI / 2;
  horn.position.set(4.2, 4.0, -18.25);
  p.add(horn);
  paLamp = std(0x201810, { emissive: 0xffa040, emissiveIntensity: 0 });
  const pal = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), paLamp);
  pal.position.set(4.2, 3.7, -18.4);
  p.add(pal);
  // picket fences along the front gardens
  for (const b of BUILDINGS) {
    if (b.id === "gen" || b.id === "clinic") continue;
    const s = b.face === 1 ? 1 : -1;
    const fx = b.x + s * (b.d / 2 + 2.3);
    for (let z = b.z - b.w / 2; z <= b.z + b.w / 2; z += 0.18) {
      if (Math.abs(z - b.z) < 0.7) continue; // the gate's gone
      box(p, 0.05, 0.8 + ((z * 7) % 0.1), 0.07, M.trim, fx, 0.4, z);
    }
    box(p, 0.04, 0.06, b.w, M.trim, fx, 0.6, b.z);
    for (const sz of [-1, 1]) {
      const a = b.z + sz * 0.7;
      const e = b.z + sz * (b.w / 2);
      block(p, 0.1, 0.85, Math.abs(e - a), fx, 0.42, (a + e) / 2);
    }
  }
  // a washing line behind the Ashbys', still pegged out
  const ash = B("ashby");
  const l0 = new THREE.Vector3(ash.x - ash.d / 2 - 2.2, 1.85, ash.z - 2);
  const l1 = new THREE.Vector3(ash.x - ash.d / 2 - 2.2, 1.85, ash.z + 3);
  box(p, 0.08, 1.9, 0.08, M.wood, l0.x, 0.95, l0.z);
  box(p, 0.08, 1.9, 0.08, M.wood, l1.x, 0.95, l1.z);
  p.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([l0, l1]), wire));
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Mesh(new THREE.PlaneGeometry(0.5 - (i % 2) * 0.2, 0.6 - (i % 2) * 0.25), new THREE.MeshStandardMaterial({ color: [0xd8d0c0, 0x8a4a4a, 0x6a7a9a, 0xe0d8a0][i], side: THREE.DoubleSide, roughness: 1 }));
    c.rotation.y = Math.PI / 2;
    c.position.set(l0.x, 1.85 - 0.32 + (i % 2) * 0.12, l0.z + 0.8 + i * 1.0);
    p.add(c);
  }
  // a bicycle against the Halloran porch
  const hal = B("halloran");
  const bike = new THREE.Group();
  for (const z of [-0.5, 0.5]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.02, 6, 20), M.black);
    wheel.position.set(0, 0.34, z);
    wheel.rotation.y = Math.PI / 2;
    bike.add(wheel);
  }
  box(bike, 0.03, 0.03, 0.95, M.red, 0, 0.6, 0);
  box(bike, 0.03, 0.5, 0.03, M.red, 0, 0.5, -0.15);
  bike.position.set(hal.x - hal.d / 2 - 2.0, 0, hal.z + 2.4);
  bike.rotation.z = 0.25;
  p.add(bike);
}

/** Merge every static mesh under `g` into one mesh per material. */
function bake(g: THREE.Group) {
  g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const lines: THREE.Line[] = [];
  const keep: THREE.Object3D[] = [];
  const dynamic = new Set<THREE.Object3D>([...Object.values(doors), cupboardDoor, flywheel].filter(Boolean));
  g.traverse((o) => {
    if (dynamic.has(o)) {
      keep.push(o);
      return;
    }
    let up = o.parent;
    while (up && up !== g) {
      if (dynamic.has(up)) return;
      up = up.parent;
    }
    if ((o as THREE.Line).isLine) {
      lines.push(o as THREE.Line);
      return;
    }
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    const mat = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const k of Object.keys(src.attributes)) if (!["position", "normal", "uv"].includes(k)) src.deleteAttribute(k);
    if (!src.attributes.uv) src.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(src.attributes.position.count * 2), 2));
    src.applyMatrix4(mat);
    const add = (mt: THREE.Material, geo: THREE.BufferGeometry) => {
      const l = buckets.get(mt) ?? [];
      l.push(geo);
      buckets.set(mt, l);
    };
    if (Array.isArray(m.material)) {
      const groups = m.geometry.groups;
      for (const gr of groups) {
        const part = new THREE.BufferGeometry();
        for (const k of ["position", "normal", "uv"]) {
          const a = src.attributes[k] as THREE.BufferAttribute;
          part.setAttribute(k, new THREE.BufferAttribute((a.array as Float32Array).slice(gr.start * a.itemSize, (gr.start + gr.count) * a.itemSize), a.itemSize));
        }
        add(m.material[gr.materialIndex ?? 0], part);
      }
    } else add(m.material, src);
  });
  // what stays dynamic moves to the root, where it was
  for (const o of keep) {
    const pivot = new THREE.Group();
    new THREE.Matrix4().multiplyMatrices(inv, o.parent!.matrixWorld).decompose(pivot.position, pivot.quaternion, pivot.scale);
    o.removeFromParent();
    pivot.add(o);
    root.add(pivot);
  }
  for (const l of lines) {
    const mw = new THREE.Matrix4().multiplyMatrices(inv, l.matrixWorld);
    l.removeFromParent();
    mw.decompose(l.position, l.quaternion, l.scale);
    root.add(l);
  }
  // the camera blockers stay too (invisible)
  const hidden: THREE.Mesh[] = [];
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !m.visible) hidden.push(m);
  });
  for (const h of hidden) {
    const mw = new THREE.Matrix4().multiplyMatrices(inv, h.matrixWorld);
    h.removeFromParent();
    mw.decompose(h.position, h.quaternion, h.scale);
    root.add(h);
  }
  g.removeFromParent();
  for (const [mt, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mt);
    const transparent = (mt as THREE.MeshStandardMaterial).transparent;
    mesh.castShadow = !transparent;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
}

// ---------------------------------------------------------------- state helpers
function setPower(k: number) {
  power = k;
  const on = k * (1 - flick);
  M.bulb.emissiveIntensity = on * 2.4;
  pools.opacity = on * 0.55;
  cones.opacity = on * 0.045;
  for (const id of Object.keys(glass)) if (id !== "gen") glass[id].emissiveIntensity = on * (id === "clinic" && phase !== "broadcast" && phase !== "register" && phase !== "cupboard" ? 0.35 : 0.9);
  mastLamp.emissiveIntensity = on * (0.5 + 0.5 * Math.sin(state.elapsed * 3)) * 3;
  paLamp.emissiveIntensity = on * 1.5;
  for (const r of rooms) r.lamp.emissiveIntensity = r.done ? on * 1.6 : 0;
}

function saved<T extends string>(k: string, d: T): T {
  return (save.flags[k] as T) ?? d;
}
function memsDone(): Mem[] {
  return String(save.flags.lowMem ?? "")
    .split(",")
    .filter((m): m is Mem => (MEMS as string[]).includes(m));
}
function objective() {
  const n = memsDone().length;
  const text: Record<Phase, string> = {
    walk: "Find Lowmere, west of Teo's fire.",
    dark: "Get the power on.",
    spinning: "Stay by the generator.",
    lit: `Search the lit houses (${n}/3).`,
    broadcast: "Follow the broadcast to the clinic.",
    register: "Read the register.",
    cupboard: "Open the linen cupboard.",
    return: "Go back to Teo's fire.",
    done: "",
  };
  if (phase !== "done") setObjective(OBJ, text[phase]);
}
function go(p: Phase) {
  phase = p;
  if (["lit", "broadcast", "register", "cupboard", "return", "done"].includes(p)) save.flags.lowPhase = p;
  persist();
  objective();
}
const inVillage = () => flat(player.pos, vw(0, 0)) < 34;
const ENTRY = () => vw(0, 30);
const GEN = () => bw(B("gen"), 0.2, -0.2);
const CLINIC_DESK = () => bw(B("clinic"), -1.6, 0.4);
const CUPBOARD = () => bw(B("clinic"), 0.55, -B("clinic").d / 2 + 1.3);

export const village = {
  /** the way back to the fire was walked: the Long Road begins */
  onEnd: () => {},
  /** set by main: start one of the threats (the Mimic, the Remnant, the Observer) */
  threat: (_k: "observer" | "mimic" | "remnant") => false as boolean,
  checkpoint: null as THREE.Vector3 | null,
  get phase() {
    return phase;
  },

  build() {
    if (built) return;
    built = true;
    build();
    // what the world remembers from before: lit, or dark for good
    if (save.flags.villagePower === "on") powerWant = power = 1;
    setPower(power);
  },

  /** West from the fire. */
  async start(resumed = false) {
    village.build();
    const p = saved<Phase>("lowPhase", "walk");
    const mems = memsDone();
    for (const r of rooms) r.done = mems.includes(r.id);
    phase = resumed && p !== "walk" ? p : "walk";
    if (phase === "lit" && mems.length >= 3) phase = "broadcast";
    powerWant = phase === "walk" ? 0 : 1;
    power = powerWant;
    saidArrive = phase !== "walk";
    saidGen = saidArrive;
    spin = 0;
    village.checkpoint = phase === "walk" ? null : ENTRY();
    setPower(power);
    objective();
    if (phase === "lit" && !wren) {
      // patrols come back with the lights
      enemies.spawn("hollow", vw(-1, 12), { unaware: true });
      enemies.spawn("hollow", vw(1.5, -8), { unaware: true });
    }
  },

  stop() {
    powerHum(0);
    if (wren) dropGhost(wren);
    wren = null;
    if (indoorSet) world.indoor = indoorSet = false;
  },

  target(): THREE.Vector3 | null {
    switch (phase) {
      case "walk":
        return ENTRY();
      case "dark":
      case "spinning":
        return GEN();
      case "lit": {
        const next = rooms.find((r) => !r.done);
        return next ? bw(next.b, 0, next.b.d / 2 + 1.2) : null;
      }
      case "broadcast":
      case "register":
        return CLINIC_DESK();
      case "cupboard":
        return CUPBOARD();
      case "return":
        return farlands.teo.pos;
      default:
        return null;
    }
  },

  interacts(): Interact[] {
    const list: Interact[] = [
      {
        pos: GEN,
        r: 2.4,
        label: "Pull the starter cord",
        when: () => phase === "dark" && !busy,
        run: () => {
          phase = "spinning";
          spin = 0.01;
          waves = 0;
          sfx.from(GEN(), () => sfx.charge());
          objective();
        },
      },
      ...rooms.map(
        (r): Interact => ({
          pos: () => r.lampAt,
          r: 1.8,
          label: r.id === "halloran" ? "Turn the lamp on by the radio" : r.id === "school" ? "Light the desk lamp" : "Switch on the lamp",
          when: () => phase === "lit" && !r.done && !busy,
          run: () => void remember(r),
        }),
      ),
      // things to look at (any time the power's on)
      look(() => bw(B("ashby"), B("ashby").w / 2 - T - 0.3, B("ashby").d / 2 - T - 1.3, 1.3), "Look at the drawing", S.LOW_DRAWING),
      look(() => bw(B("halloran"), -0.1, 0.1, 0.5), "Read the crossword", S.LOW_CROSSWORD),
      look(() => vw(-1.4, -16.2, 1.4), "Read the notice", S.LOW_BOARD),
      look(() => vw(1.8, -15.1, 0.4), "Look at the bags", S.LOW_BAGS),
      {
        pos: CLINIC_DESK,
        r: 1.9,
        label: "Read the register",
        when: () => (phase === "broadcast" || phase === "register") && !busy,
        run: () => void readRegister(),
      },
      {
        pos: CUPBOARD,
        r: 1.6,
        label: "Open the linen cupboard",
        when: () => phase === "cupboard" && !busy,
        run: () => void openCupboard(),
      },
    ];
    return list;
  },

  /** You fell: a generator halfway to catching stalls again. */
  onDeath() {
    if (phase === "spinning") {
      phase = "dark";
      spin = 0;
      powerWant = 0;
      objective();
    }
  },

  update(dt: number) {
    if (!built) return;
    const t = state.elapsed;
    // the lights ease up (and stutter while the generator catches)
    if (flick > 0) flick = Math.max(0, flick - dt * 3);
    const target = phase === "spinning" ? spin * 0.6 * (Math.random() < 0.15 ? 0.2 : 1) : powerWant;
    power += (target - power) * Math.min(1, dt * (phase === "spinning" ? 8 : 1.5));
    setPower(power);
    if (flywheel) flywheel.rotation.x += dt * (power > 0.05 ? 24 : spin * 30);
    // the generator's hum, louder as you get near the shed
    humT -= dt;
    if (humT <= 0) {
      humT = 0.25;
      const dg = flat(player.pos, GEN());
      const want = (powerWant > 0.5 || phase === "spinning" ? 0.06 : 0) * Math.max(0, 1 - dg / 45) * (state.mode === "title" ? 0 : 1);
      if (want > 0 || hum) powerHum(want);
    }
    placeLights();
    const inside = BUILDINGS.some((b) => b.open && insideOf(b, player.pos));
    if (inside !== indoorSet && (inside || indoorSet)) {
      world.indoor = inside;
      indoorSet = inside;
    }
    if (wren) {
      updateWren(dt);
    }
    if (story() !== "village") return;
    const near = flat(player.pos, vw(0, 0));
    if (phase === "walk" && near < 33) {
      go("dark");
      village.checkpoint = ENTRY();
      if (!saidArrive) {
        saidArrive = true;
        void say(S.VILLAGE_ARRIVE);
      }
    }
    if (phase === "dark" && !saidGen && flat(player.pos, GEN()) < 7 && !voice.busy) {
      saidGen = true;
      void say(S.VILLAGE_GEN_FOUND);
    }
    if (!saidClock && phase !== "walk" && !voice.busy && BUILDINGS.some((b) => b.open && insideOf(b, player.pos))) {
      saidClock = true;
      void say(S.VILLAGE_CLOCK);
    }
    // the Observer, once, at the edge of the trees while it's still dark
    if (!observerDone && phase === "dark" && near < 25 && !voice.busy && !cine.active) observerDone = village.threat("observer");
    if (phase === "spinning") spinUpdate(dt);
    if (phase === "lit" || phase === "broadcast") {
      // the radio, from every house
      radioT -= dt;
      if (radioT <= 0 && !voice.busy && !busy && near < 30) {
        radioT = 32 + Math.random() * 18;
        const pool = phase === "broadcast" ? S.LOW_RADIO_CLINIC : S.LOW_RADIO_LOOP;
        void say(pool[Math.floor(Math.random() * pool.length)]);
      }
      repeatEvening(dt, t);
      // the second memory brings the Mimic; leaving the third, your own footsteps
      const n = memsDone().length;
      if (n >= 1 && !mimicDone && !busy && !voice.busy && !insideAny()) mimicDone = village.threat("mimic");
      if (n >= 2 && !remnantDone && !busy && !voice.busy && !insideAny()) remnantDone = village.threat("remnant");
    }
    if (phase === "return" && flat(player.pos, farlands.teo.pos) < 9 && !busy) {
      phase = "done";
      void (async () => {
        await say(S.VILLAGE_BACK);
        village.onEnd();
      })();
    }
  },
};

function look(pos: () => THREE.Vector3, label: string, lines: S.Line[]): Interact {
  let said = false;
  return {
    pos,
    r: 1.7,
    label,
    when: () => story() === "village" && phase !== "walk" && !busy && !said,
    run: () => {
      said = true;
      void say(lines);
    },
  };
}

/** the story's stage, without importing the story (it imports us) */
let stageOf: () => string = () => "";
export function bindVillageStage(f: () => string) {
  stageOf = f;
}
const story = () => stageOf();

function insideOf(b: Building, p: THREE.Vector3) {
  const a = yawOf(b.face);
  const dx = p.x - (VILLAGE.x + b.x);
  const dz = p.z - (VILLAGE.z + b.z);
  const lx = dx * Math.cos(a) - dz * Math.sin(a);
  const lz = dx * Math.sin(a) + dz * Math.cos(a);
  return Math.abs(lx) < b.w / 2 - 0.1 && Math.abs(lz) < b.d / 2 - 0.1;
}
const insideAny = () => BUILDINGS.some((b) => insideOf(b, player.pos));

/** Two street lamps and one room light, always where you are. */
function placeLights() {
  const on = power * (1 - flick);
  const byDist = [...lampHeads].sort((a, b) => flat(a, player.pos) - flat(b, player.pos));
  streetLights.forEach((l, i) => {
    const h = byDist[i];
    l.position.copy(h);
    l.intensity = on * 9 * (flat(h, player.pos) < 40 ? 1 : 0);
  });
  // the nearest room with its lamp on (or the clinic, once it's calling)
  let best: THREE.Vector3 | null = null;
  let bd = 14;
  for (const r of rooms) {
    if (!r.done) continue;
    const d = flat(r.lightAt, player.pos);
    if (d < bd) {
      bd = d;
      best = r.lightAt;
    }
  }
  const clinicOn = ["broadcast", "register", "cupboard", "return", "done"].includes(phase) || save.flags.villagePower === "on";
  const cl = bw(B("clinic"), -0.5, -0.2, 1.6);
  if (clinicOn && flat(cl, player.pos) < bd) best = cl;
  if (best) roomLight.position.copy(best);
  roomLight.intensity = best ? on * 3.2 : 0;
}

/** The village plays its last evening over: a door, a chair, steps, a kettle. */
function repeatEvening(dt: number, t: number) {
  repeatT -= dt;
  if (repeatT > 0) return;
  repeatT = 9 + Math.random() * 12;
  const shut = ["white", "blue", "green"] as const;
  const b = B(shut[Math.floor(Math.random() * shut.length)]);
  const at = bw(b, 0, b.d / 2 + 0.6, 1);
  if (flat(at, player.pos) > 30) return;
  const k = Math.floor(Math.random() * 4);
  if (k === 0) {
    // the door swings open, then slams
    const d = doors[b.id];
    if (d) {
      sfx.from(at, () => sfx.door());
      d.rotation.y = -1.2;
      window.setTimeout(() => {
        d.rotation.y = 0;
        sfx.from(at, () => sfx.slam());
      }, 1600 + Math.random() * 1200);
    }
  } else if (k === 1) sfx.from(at, () => sfx.steps(5, 0.35));
  else if (k === 2) sfx.from(at, () => sfx.murmur(0.12));
  else sfx.from(bw(B("ashby"), -B("ashby").w / 2 + 0.6, -B("ashby").d / 2 + 0.6, 1), () => sfx.signal(0.035, 0.6 + Math.sin(t) * 0.05)); // the kettle
}

function spinUpdate(dt: number) {
  const g = GEN();
  const inside = flat(g, player.pos) < NEAR_GEN;
  if (inside) spin = Math.min(1, spin + dt / SPIN);
  enemies.lure = { pos: g.clone(), t: 1.5 };
  const obj = document.getElementById("objective");
  if (obj) obj.textContent = inside ? `The generator's catching… ${Math.round(spin * 100)}%` : "Get back to the generator!";
  if (Math.random() < dt * 3) sfx.from(g, () => sfx.signal(0.02, 0.3 + spin * 0.4));
  if (spin > 0.18 && waves === 0) {
    waves = 1;
    void say(S.VILLAGE_GEN_HUM);
    enemies.spawnAround(g, 2, 16, 22, "hollow");
  }
  if (spin > 0.6 && waves === 1) {
    waves = 2;
    enemies.spawnAround(g, 1, 18, 22, "runner");
    enemies.spawnAround(g, 1, 16, 20, "hollow");
  }
  if (spin >= 1) void lightsOn();
}

async function lightsOn() {
  powerWant = 1;
  flick = 1;
  go("lit");
  village.checkpoint = ENTRY();
  sfx.staticBurst(0.8, 0.25);
  sfx.sting();
  toast("Power restored");
  busy = true;
  await wait(900);
  await say(S.VILLAGE_LIT);
  // and she's there, under the lamp at the end of the street
  const at = vw(2.3, 17);
  wren = ghost("f", at, Math.atan2(player.pos.x - at.x, player.pos.z - at.z), "idle", 0xf2e4c4, 0.68, "long");
  wren.want = 0.55;
  wrenRun = 0;
  sfx.ghost();
  await say(S.WREN_FIRST);
  // she runs, toward the houses
  wrenRun = 0.01;
  wren.p.setBase("jog", 1.1, 0.2);
  await say(S.VILLAGE_SEARCH);
  busy = false;
  objective();
  // patrols, now there's light to walk by
  enemies.spawn("hollow", vw(-1, 12), { unaware: true });
  enemies.spawn("hollow", vw(1.5, -8), { unaware: true });
}

function updateWren(dt: number) {
  const w = wren!;
  if (wrenRun > 0) {
    wrenRun += dt;
    const door = bw(B("ashby"), 0, B("ashby").d / 2 + 0.5);
    const dir = door.clone().sub(w.p.root.position).setY(0);
    const d = dir.length();
    if (d > 0.3) {
      w.p.root.position.addScaledVector(dir.normalize(), Math.min(d, dt * 3.2));
      w.p.root.rotation.y = Math.atan2(dir.x, dir.z);
    }
    if (d < 1.5 || wrenRun > 3) w.want = 0;
    if (wrenRun > 4.5) {
      dropGhost(w);
      wren = null;
    }
  }
}

/** A lamp on, and a minute of that evening comes back in its light. */
async function remember(r: Room) {
  busy = true;
  r.done = true;
  const done = memsDone();
  if (!done.includes(r.id)) done.push(r.id);
  save.flags.lowMem = done.join(",");
  persist();
  sfx.click();
  flick = 0.6;
  sfx.ghost();
  const b = r.b;
  const ghosts: Ghost[] = [];
  const face = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(to.x - from.x, to.z - from.z);
  if (r.id === "ashby") {
    const tbl = bw(b, -0.6, -0.4);
    const mum = bw(b, -0.9, -1.15);
    const girl = bw(b, -0.6, 0.35);
    ghosts.push(ghost("f", mum, face(mum, tbl), "sit"));
    ghosts.push(ghost("f", girl, face(girl, tbl), "sit", 0xf2e4c4, 0.68, "long"));
  } else if (r.id === "halloran") {
    const sol = bw(b, -0.9, -0.6);
    const june = bw(b, 0.4, 0.6);
    ghosts.push(ghost("m", sol, face(sol, bw(b, 0, 0.6)), "sit", 0xbfe6ef, 0.97, "buzzed"));
    ghosts.push(ghost("f", june, face(june, sol), "talk", 0xbfe6ef, 0.95, "buns"));
  } else {
    const teacher = bw(b, -1.0, -b.d / 2 + 1.5);
    ghosts.push(ghost("f", teacher, face(teacher, bw(b, 0, 1)), "talk"));
    for (let i = 0; i < 3; i++) {
      const c = bw(b, 1.6 - i * 0.6, b.d / 2 - 1.0);
      ghosts.push(ghost(i % 2 ? "m" : "f", c, face(c, teacher), "idle", 0xd6eef2, 0.66 + i * 0.03, i % 2 ? "buzzed" : "long"));
    }
  }
  for (const g of ghosts) g.want = 0.5;
  voice.interrupt();
  await wait(600);
  await say(r.id === "ashby" ? S.MEM_ASHBY : r.id === "halloran" ? S.MEM_HALLORAN : S.MEM_SCHOOL);
  for (const g of ghosts) g.want = 0;
  await wait(1400);
  for (const g of ghosts) dropGhost(g);
  const n = memsDone().length;
  toast(`A memory of the last evening (${n}/3)`);
  await say(r.id === "ashby" ? S.MEM_ASHBY_AFTER : r.id === "halloran" ? S.MEM_HALLORAN_AFTER : S.MEM_SCHOOL_AFTER);
  busy = false;
  if (n >= 3) {
    // the radio changes its mind
    go("broadcast");
    village.checkpoint = vw(0, -12);
    sfx.staticBurst(1.0, 0.3);
    radioT = 40;
    await say(S.VILLAGE_BROADCAST);
    enemies.spawnAround(vw(0, -14), 2, 14, 20, "runner");
  } else objective();
}

async function readRegister() {
  busy = true;
  go("register");
  sfx.rummage();
  await say(S.VILLAGE_REGISTER);
  trustAdd(1);
  await say(S.VILLAGE_CUPBOARD_SEE);
  go("cupboard");
  busy = false;
}

async function openCupboard() {
  busy = true;
  sfx.from(CUPBOARD(), () => sfx.door());
  // the door swings out
  const t0 = performance.now();
  const swing = () => {
    const k = Math.min(1, (performance.now() - t0) / 900);
    cupboardDoor.rotation.y = -k * 1.75;
    if (k < 1) requestAnimationFrame(swing);
  };
  swing();
  await wait(700);
  // she's sitting in it, on the blanket, the way she's been sitting
  const b = B("clinic");
  const seat = bw(b, 0.55, -b.d / 2 + T + 0.42);
  // a camera off to the side, so she isn't behind your shoulder
  cine.begin(false);
  const inZ = b.d / 2 - T;
  // you step back to let the light in; the camera finds her past your shoulder
  const aside = bw(b, -0.55, -inZ + 1.55);
  player.pos.set(aside.x, player.pos.y, aside.z);
  player.yaw = Math.atan2(seat.x - aside.x, seat.z - aside.z);
  player.model.root.visible = false;
  void cine.shot(
    { pos: bw(b, 1.7, -inZ + 2.9, 1.65), look: bw(b, 0.45, -inZ + 0.4, 0.55) },
    { pos: bw(b, 1.45, -inZ + 2.3, 1.4), look: bw(b, 0.55, -inZ + 0.4, 0.45) },
    9,
  );
  wren = ghost("f", seat, Math.atan2(player.pos.x - seat.x, player.pos.z - seat.z), "sit", 0xd8c8a8, 0.68, "long");
  wren.want = 0.42;
  sfx.ghost();
  await say(S.VILLAGE_CUPBOARD);
  cine.end();
  const pick = await choose("The lights", "Leave them on. Let her keep waiting.", "Turn them off. Let her sleep.");
  save.flags.villagePower = pick === 0 ? "on" : "off";
  trustAdd(1);
  persist();
  if (pick === 0) {
    await say(S.VILLAGE_LEFT_ON);
    wren.want = 0;
  } else {
    await say(S.VILLAGE_TURNED_OFF);
    wren.want = 0;
    // the generator coughs and stops; every clock in Lowmere starts again
    powerWant = 0;
    powerHum(0);
    sfx.from(GEN(), () => sfx.slam());
  }
  await wait(1800);
  if (wren) dropGhost(wren);
  wren = null;
  await say(S.VILLAGE_END);
  go("return");
  village.checkpoint = vw(0, 26);
  busy = false;
}

/** test hook */
export const _village = {
  get phase() {
    return phase;
  },
  get power() {
    return power;
  },
  get busy() {
    return busy;
  },
  rooms,
  spinAll: () => {
    if (phase === "spinning") spin = 0.999;
  },
  gen: GEN,
  desk: CLINIC_DESK,
  cupboard: CUPBOARD,
  entry: ENTRY,
};
