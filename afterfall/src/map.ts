// The field map. It starts blank except for where you stand and fills in as
// you walk: terrain, trees, landmarks, region names. Places the story hasn't
// reached are interference at the edge. It never shows the objective; the
// world does that.

import { $, cine, farlands, persist, player, state, TOUCH, world } from "./ctx";
import { net } from "./net";
import { save } from "./save";
import { regionAt, REGIONS } from "./regions";
import { CASE_POS } from "./signs";
import { ARENA, BASIN_C, BASIN_R, BEACON, CAMP, CHOIR_C, DEAD_TREE, heightAt, MAST, OLD_CAMP, PYLONS, SHED, SCAR, SETTLEMENT, STATION, TRADE, VILLAGE, WORLD_RADIUS } from "./world";
import { ACCESS, FARM, forestDensity, HALF, LANE, HW_HALF, HW_Z, inCore, inWorld, OVERPASS_X, PLACES, SITES, Z0 } from "./open";
import { BUS_X, BUS_Z, CHECKPOINT_X, VAN_X, VAN_Z } from "./highway";
import { LOW } from "./ctx";
import { designation, EVIDENCE, evidenceFound, knownPatients, LANDMARKS, landmarkFound } from "./history";

// The sheet covers the whole open world (north = +z is up, east = -x is
// right); the valley gets its own finer survey laid over the middle.
const CX = 0;
const CZ = Z0;
const SPAN = 2 * HALF;
const GRID = 280; // fog cells per side (~7.1 m each)
const FOG_V = "v3:"; // bump when the window changes
const REVEAL = 26; // metres revealed around the player
// the valley survey's window (and the v2 fog's, which covered only this)
const VCX = 0;
const VCZ = 75;
const VSPAN = 520;

const fog = new Uint8Array(GRID * GRID);
/** bounds of what's been walked, kept as cells are revealed */
const seenBox = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, n: 0 };
const cellX = (k: number) => CX - (((k % GRID) + 0.5) / GRID - 0.5) * SPAN;
const cellZ = (k: number) => CZ - ((Math.floor(k / GRID) + 0.5) / GRID - 0.5) * SPAN;
function reveal(k: number) {
  if (fog[k]) return false;
  fog[k] = 1;
  const x = cellX(k), z = cellZ(k);
  seenBox.x0 = Math.min(seenBox.x0, x); seenBox.x1 = Math.max(seenBox.x1, x);
  seenBox.z0 = Math.min(seenBox.z0, z); seenBox.z1 = Math.max(seenBox.z1, z);
  seenBox.n++;
  return true;
}
(() => {
  try {
    if (save.fog.startsWith(FOG_V)) {
      const bin = atob(save.fog.slice(FOG_V.length));
      for (let i = 0; i < fog.length; i++) if ((bin.charCodeAt(i >> 3) >> (i & 7)) & 1) reveal(i);
    } else if (save.fog.startsWith("v2:")) {
      // the old valley-only sheet: carry every walked cell across
      const G2 = 72;
      const bin = atob(save.fog.slice(3));
      for (let i = 0; i < G2 * G2; i++) {
        if (!((bin.charCodeAt(i >> 3) >> (i & 7)) & 1)) continue;
        const x = VCX - (((i % G2) + 0.5) / G2 - 0.5) * VSPAN;
        const z = VCZ - ((Math.floor(i / G2) + 0.5) / G2 - 0.5) * VSPAN;
        for (const [ox, oz] of [[0, 0], [-2.5, -2.5], [2.5, -2.5], [-2.5, 2.5], [2.5, 2.5]]) {
          const c = cellOf(x + ox, z + oz);
          if (c >= 0) reveal(c);
        }
      }
    }
  } catch {}
})();

function packFog() {
  const bytes = new Uint8Array(Math.ceil(fog.length / 8));
  for (let i = 0; i < fog.length; i++) if (fog[i]) bytes[i >> 3] |= 1 << (i & 7);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return FOG_V + btoa(s);
}

/** World → 0..1 map space. */
function mx(x: number) { return 0.5 - (x - CX) / SPAN; }
function mz(z: number) { return 0.5 - (z - CZ) / SPAN; }
function cellOf(x: number, z: number) {
  const i = Math.floor(mx(x) * GRID);
  const j = Math.floor(mz(z) * GRID);
  return i < 0 || j < 0 || i >= GRID || j >= GRID ? -1 : j * GRID + i;
}
/** valley survey space */
const vx = (x: number) => 0.5 - (x - VCX) / VSPAN;
const vz = (z: number) => 0.5 - (z - VCZ) / VSPAN;
export const discovered = (x: number, z: number) => {
  const c = cellOf(x, z);
  return c >= 0 && fog[c] === 1;
};

let dirty = false;
let saveT = 0;
let revealT = 0;

/** Called every frame while playing. */
let mapBtn: HTMLElement | null = null;

export function mapUpdate(dt: number, walking: boolean) {
  if (mapBtn) mapBtn.hidden = cine.active || state.dead;
  revealT -= dt;
  saveT -= dt;
  if (walking && revealT <= 0) {
    revealT = 0.25;
    const p = player.pos;
    const cell = SPAN / GRID;
    const n = Math.ceil(REVEAL / cell);
    const ci = Math.floor(mx(p.x) * GRID);
    const cj = Math.floor(mz(p.z) * GRID);
    for (let j = cj - n; j <= cj + n; j++)
      for (let i = ci - n; i <= ci + n; i++) {
        if (i < 0 || j < 0 || i >= GRID || j >= GRID) continue;
        const d = Math.hypot(i - ci, j - cj) * cell;
        if (d <= REVEAL && reveal(j * GRID + i)) dirty = true;
      }
  }
  if (dirty && saveT <= 0) {
    saveT = 3;
    dirty = false;
    save.fog = packFog();
    persist();
  }
  // draw the survey sheets a few rows a frame, so opening the map never stalls
  if (!open && state.mode !== "title") sheets(3);
  if (open) draw();
}

let job: Generator<void, void> | null = null;
/** Work on the survey sheets for up to `ms` milliseconds. */
function sheets(ms: number) {
  if (base && worldBase) return;
  const t0 = performance.now();
  while (!(base && worldBase) && performance.now() - t0 < ms) {
    job ??= !base ? buildBase() : buildWorldBase();
    if (job.next().done) job = null;
  }
}

// ------------------------------------------------------------------ drawing
let base: HTMLCanvasElement | null = null;
let worldBase: HTMLCanvasElement | null = null;
const BASE = 768;

/** The survey sheet, drawn once: dark paper, hill shading, contour lines
 *  every 2.5 m (heavier every 10), the woods stippled in, the edge of the
 *  known world dashed. Fog is laid over it when the map is open. */
function* buildBase(): Generator<void, void> {
  const S = BASE;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const img = g.createImageData(S, S);
  const H = new Float32Array(S * S);
  const inside = new Uint8Array(S * S);
  for (let py = 0; py < S; py++, py % 24 || (yield))
    for (let px = 0; px < S; px++) {
      const x = VCX - (px / S - 0.5) * VSPAN;
      const z = VCZ - (py / S - 0.5) * VSPAN;
      const i = py * S + px;
      H[i] = heightAt(x, z);
      inside[i] = Math.hypot(x, z - 20) <= WORLD_RADIUS || Math.hypot(x - BASIN_C.x, z - BASIN_C.z) <= BASIN_R ? 1 : 0;
    }
  for (let py = 0; py < S; py++, py % 24 || (yield))
    for (let px = 0; px < S; px++) {
      const i = py * S + px;
      const k = i * 4;
      const x = VCX - (px / S - 0.5) * VSPAN;
      const z = VCZ - (py / S - 0.5) * VSPAN;
      // paper, with a little grain
      const grain = (Math.sin(px * 12.9898 + py * 78.233) * 43758.5453) % 1;
      let r = 30, gg = 28, b = 24;
      if (inside[i]) {
        const hx = H[Math.min(i + 1, S * S - 1)] - H[i];
        const shade = Math.max(-0.18, Math.min(0.18, -hx * 0.9));
        r = 38; gg = 36; b = 31;
        if (x < -38) [r, gg, b] = [28, 30, 27]; // the Blackwood
        if (Math.hypot(x - BASIN_C.x, z - BASIN_C.z) < BASIN_R) [r, gg, b] = [28, 36, 40];
        if (Math.hypot(x - CHOIR_C.x, z - CHOIR_C.z) < 22) [r, gg, b] = [70, 74, 74];
        if (Math.hypot(x - SCAR.x, z - SCAR.z) < 9) [r, gg, b] = [32, 40, 44];
        if (Math.hypot(x + 6, z - 18) < 20) [r, gg, b] = [34, 30, 28]; // burnt ground
        const l = 1 + shade;
        r *= l; gg *= l; b *= l;
      }
      const n = 1 + (grain - 0.5) * 0.08;
      img.data[k] = r * n;
      img.data[k + 1] = gg * n;
      img.data[k + 2] = b * n;
      img.data[k + 3] = inside[i] ? 255 : 0;
    }
  // contours: where the 2.5 m band changes between neighbours
  for (let py = 0; py < S - 1; py++, py % 24 || (yield))
    for (let px = 0; px < S - 1; px++) {
      const i = py * S + px;
      if (!inside[i]) continue;
      const a = Math.floor(H[i] / 2.5);
      if (a === Math.floor(H[i + 1] / 2.5) && a === Math.floor(H[i + S] / 2.5)) continue;
      const major = Math.max(a, Math.floor(H[i + 1] / 2.5), Math.floor(H[i + S] / 2.5)) % 4 === 0;
      const k = i * 4;
      const add = major ? 34 : 18;
      img.data[k] += add;
      img.data[k + 1] += add * 0.95;
      img.data[k + 2] += add * 0.85;
    }
  g.putImageData(img, 0, 0);
  // the woods: a stipple of small trunks; the Blackwood dense and dark
  for (const t of world.treeSpots) {
    const x = vx(t.x) * S;
    const y = vz(t.z) * S;
    if (t.kind === 1) {
      g.fillStyle = "rgba(10,12,11,0.85)";
      g.beginPath();
      g.arc(x, y, 3, 0, Math.PI * 2);
      g.fill();
    } else {
      g.strokeStyle = t.kind === 2 ? "rgba(150,70,58,0.55)" : "rgba(170,176,160,0.32)";
      g.lineWidth = 1;
      g.beginPath();
      g.arc(x, y, 1.5, 0, Math.PI * 2);
      g.stroke();
    }
  }
  // the Basin's closed rim
  g.strokeStyle = "rgba(233,230,223,0.22)";
  g.setLineDash([4, 6]);
  g.beginPath();
  g.arc(vx(BASIN_C.x) * S, vz(BASIN_C.z) * S, (BASIN_R / VSPAN) * S, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  base = c;
}

/** The whole two kilometres at a coarser survey: hill shading, contours
 *  every 10 m (heavier every 50), forest darker, the farms paler. */
function* buildWorldBase(): Generator<void, void> {
  const S = LOW ? 640 : 1024;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const img = g.createImageData(S, S);
  const H = new Float32Array(S * S);
  for (let py = 0; py < S; py++, py % 24 || (yield))
    for (let px = 0; px < S; px++) H[py * S + px] = heightAt(CX - (px / S - 0.5) * SPAN, CZ - (py / S - 0.5) * SPAN);
  for (let py = 0; py < S; py++, py % 24 || (yield))
    for (let px = 0; px < S; px++) {
      const i = py * S + px;
      const k = i * 4;
      const x = CX - (px / S - 0.5) * SPAN;
      const z = CZ - (py / S - 0.5) * SPAN;
      const grain = (Math.sin(px * 12.9898 + py * 78.233) * 43758.5453) % 1;
      let r = 30, gg = 28, b = 24;
      if (inWorld(x, z)) {
        const hx = H[Math.min(i + 1, S * S - 1)] - H[i];
        const shade = Math.max(-0.2, Math.min(0.2, -hx * 0.35));
        const f = forestDensity(x, z);
        r = 38 - f * 9; gg = 36 - f * 5; b = 31 - f * 4;
        if (Math.hypot(x + 540, z + 330) < 300) { r += 6; gg += 5; b += 1; } // the farms
        const l = 1 + shade;
        r *= l; gg *= l; b *= l;
        if (py < S - 1 && px < S - 1) {
          const band = inCore(x, z) ? 2.5 : 10;
          const a0 = Math.floor(H[i] / band);
          const a1 = Math.floor(H[i + 1] / band);
          const a2 = Math.floor(H[i + S] / band);
          if (a0 !== a1 || a0 !== a2) {
            const add = Math.max(a0, a1, a2) % (band === 10 ? 5 : 4) === 0 ? 30 : 15;
            r += add; gg += add * 0.95; b += add * 0.85;
          }
        }
      }
      const n = 1 + (grain - 0.5) * 0.08;
      img.data[k] = r * n;
      img.data[k + 1] = gg * n;
      img.data[k + 2] = b * n;
      img.data[k + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  // the edge of the world: the hills close in past this
  g.strokeStyle = "rgba(233,230,223,0.22)";
  g.setLineDash([4, 6]);
  const e = ((HALF - 30) / SPAN) * S;
  g.strokeRect(S / 2 - e, S / 2 - e, e * 2, e * 2);
  g.setLineDash([]);
  worldBase = c;
}

/** Unsurveyed ground: darker paper, hatched. */
let hatch: CanvasPattern | null = null;
let fogOut: HTMLCanvasElement | null = null;
function hatchPattern(g: CanvasRenderingContext2D) {
  if (hatch) return hatch;
  const p = document.createElement("canvas");
  p.width = p.height = 12;
  const pg = p.getContext("2d")!;
  pg.fillStyle = "#151412";
  pg.fillRect(0, 0, 12, 12);
  pg.strokeStyle = "rgba(233,230,223,0.06)";
  pg.beginPath();
  pg.moveTo(0, 12);
  pg.lineTo(12, 0);
  pg.stroke();
  hatch = g.createPattern(p, "repeat");
  return hatch;
}

type Kind = "fire" | "warm" | "rift" | "danger" | "plain" | "white" | "crash" | "tower" | "unknown";
interface Mark {
  x: number;
  z: number;
  label: string;
  kind: Kind;
  lit?: () => boolean;
  /** on the map yet? (default: once you've walked near it) */
  known?: () => boolean;
}

const near = (x: number, z: number) => () => discovered(x, z);
const SITE_NAMES = {
  lookout: "Fire lookout",
  quarry: "Quarry",
  transmitter: "Cole Hill relay",
  chapel: "Chapel",
  motel: "Bluebird Motor Court",
  orchard: "Orchard",
  medevac: "Helicopter",
  gym: "High school",
  boathouse: "Boathouse",
  sawmill: "Sawmill",
  substation: "Substation",
  hospital: "St. Brendan's",
  drivein: "Starlite drive-in",
  railyard: "Harlow Junction",
  observatory: "Observatory",
  barracks: "Post 9",
  longtable: "Long table",
} as const;

const MARKS: Mark[] = [
  { get x() { return world.ambulance.position.x; }, get z() { return world.ambulance.position.z; }, label: "Ambulance", kind: "warm", known: () => true },
  { x: BUS_X, z: BUS_Z, label: "School bus", kind: "plain" },
  { x: VAN_X, z: VAN_Z, label: "News van", kind: "plain" },
  { x: CHECKPOINT_X, z: HW_Z, label: "Checkpoint 3", kind: "danger" },
  { x: OVERPASS_X, z: HW_Z, label: "Overpass", kind: "plain" },
  { x: FARM.x, z: FARM.z, label: "Farmhouse", kind: "plain" },
  // the story sites out in the open country, pencilled in once you've been near; inked once their story's done
  ...(Object.keys(SITE_NAMES) as (keyof typeof SITE_NAMES)[]).map((k) => ({ x: SITES[k].x, z: SITES[k].z, label: SITE_NAMES[k], get kind() { return save.flags[k] === "done" ? ("warm" as const) : ("plain" as const); } })),
  { x: CAMP.x, z: CAMP.z, label: "Fire", kind: "fire", lit: () => world.campfire.lit, known: () => !save.flags["camp:shelter"] },
  { x: CAMP.x, z: CAMP.z, label: "Camp", kind: "fire", lit: () => world.campfire.lit, known: () => !!save.flags["camp:shelter"] },
  { x: -12, z: 30, label: "Crash site", kind: "crash", known: () => true },
  { x: BEACON.x, z: BEACON.z, label: "", kind: "plain" }, // the black box: in the wreck, under "Crash site"
  { x: CASE_POS.x, z: CASE_POS.z, label: "", kind: "plain" },
  { x: MAST.x, z: MAST.z, label: "Radio mast", kind: "tower", known: () => landmarkFound("watchtower") },
  { x: STATION.x, z: STATION.z, label: "", kind: "danger", known: () => save.regions.includes("station") },
  { x: DEAD_TREE.x, z: DEAD_TREE.z, label: "Dead tree", kind: "plain", known: () => landmarkFound("deadtree") },
  { x: SHED.x, z: SHED.z, label: "Shed", kind: "plain" },
  { x: TRADE.x, z: TRADE.z, label: "Trading post", kind: "plain", known: () => !!save.flags.tradeFound },
  { x: SCAR.x, z: SCAR.z, label: "", kind: "rift", known: () => save.regions.includes("scar") },
  { x: OLD_CAMP.x, z: OLD_CAMP.z, label: "", kind: "fire", lit: () => false, known: () => save.regions.includes("oldcamp") },
  ...PYLONS.map((p, i) => ({ x: p.x, z: p.z, label: "Tower", kind: "rift" as const, lit: () => world.pylons[i]?.lit ?? false })),
  { x: ARENA.x, z: ARENA.z, label: "Stone circle", kind: "rift" },
  { x: SETTLEMENT.x, z: SETTLEMENT.z, label: "Settlement", kind: "fire", lit: () => farlands.live },
  { x: VILLAGE.x, z: VILLAGE.z, label: "Lowmere", kind: "plain", known: () => save.regions.includes("village") || ["village", "road", "watch", "basin", "choir"].includes(String(save.flags.chapter ?? "")) },
  { x: CHOIR_C.x, z: CHOIR_C.z, label: "White light ?", kind: "unknown", known: () => landmarkFound("whitelight") && !save.regions.includes("choir") },
  { x: CHOIR_C.x, z: CHOIR_C.z, label: "White light", kind: "white", known: () => save.regions.includes("choir") },
];
void near;

const COL = { ink: "#e9e6df", dim: "#85827b", fire: "#e0873e", rift: "#62d6e8", danger: "#c4473a", pencil: "#b9563f" };

let open = false;
let sx = (x: number) => x;
let sz = (z: number) => z;
let canvas: HTMLCanvasElement;
let fogCanvas: HTMLCanvasElement;

function garble(s: string) {
  return s.replace(/[A-Z]/gi, (ch) => (Math.random() < 0.35 ? "▒" : ch));
}

/** A label's own slight tilt, as if written by hand (stable per label). */
const tilt = (s: string) => {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return ((h % 100) / 100) * 0.08;
};

/** Frame what has been discovered (and you), so the first map is a small
 *  patch around the ambulance and it widens as you walk. */
function fitView() {
  const cell = SPAN / GRID;
  const x0 = Math.min(player.pos.x, seenBox.x0 - cell), x1 = Math.max(player.pos.x, seenBox.x1 + cell);
  const z0 = Math.min(player.pos.z, seenBox.z0 - cell), z1 = Math.max(player.pos.z, seenBox.z1 + cell);
  const span = Math.min(SPAN, Math.max(130, Math.max(x1 - x0, z1 - z0) * 1.35));
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, span };
}

/** A1, B1 … Z1, AA1: survey squares lettered west to east. */
const colName = (i: number) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : "") + String.fromCharCode(65 + (i % 26));

function draw() {
  sheets(Infinity);
  const S = canvas.width;
  const g = canvas.getContext("2d")!;
  const v = fitView();
  sx = (x: number) => (0.5 - (x - v.x) / v.span) * S;
  sz = (z: number) => (0.5 - (z - v.z) / v.span) * S;
  const src = (img: number) => [mx(v.x + v.span / 2) * img, mz(v.z + v.span / 2) * img, (v.span / SPAN) * img, (v.span / SPAN) * img] as const;
  g.fillStyle = "#151412";
  g.fillRect(0, 0, S, S);
  g.imageSmoothingEnabled = true;
  g.drawImage(worldBase!, ...src(worldBase!.width), 0, 0, S, S);
  // the valley's finer survey, laid over its part of the sheet
  const vs = (VSPAN / v.span) * S;
  g.drawImage(base!, sx(VCX + VSPAN / 2), sz(VCZ + VSPAN / 2), vs, vs);
  // roads, inked so they stay sharp at any zoom
  const mpp = v.span / S; // metres per pixel
  g.lineCap = "round";
  g.strokeStyle = "rgba(14,14,13,0.9)";
  g.lineWidth = Math.max(2, (HW_HALF * 2) / mpp);
  g.beginPath(); g.moveTo(sx(HALF), sz(HW_Z)); g.lineTo(sx(-HALF), sz(HW_Z)); g.stroke();
  g.strokeStyle = "rgba(233,230,223,0.28)";
  g.lineWidth = Math.max(0.6, 0.25 / mpp);
  g.setLineDash([Math.max(2, 3 / mpp), Math.max(3, 9 / mpp)]);
  g.beginPath(); g.moveTo(sx(HALF), sz(HW_Z)); g.lineTo(sx(-HALF), sz(HW_Z)); g.stroke();
  g.setLineDash([]);
  g.strokeStyle = "rgba(20,19,17,0.85)";
  g.lineWidth = Math.max(1.4, 7 / mpp);
  g.beginPath(); g.moveTo(sx(OVERPASS_X), sz(HW_Z - 260)); g.lineTo(sx(OVERPASS_X), sz(HW_Z + 260)); g.stroke();
  g.strokeStyle = "rgba(120,104,82,0.75)";
  g.lineWidth = Math.max(1, 4 / mpp);
  g.beginPath();
  ACCESS.forEach(([ax, az], i) => (i ? g.lineTo(sx(ax), sz(az)) : g.moveTo(sx(ax), sz(az))));
  g.stroke();
  g.beginPath();
  LANE.forEach(([ax, az], i) => (i ? g.lineTo(sx(ax), sz(az)) : g.moveTo(sx(ax), sz(az))));
  g.stroke();

  // unsurveyed ground: hatched dark paper through a feathered mask
  const fg = fogCanvas.getContext("2d")!;
  const fi = fg.createImageData(GRID, GRID);
  for (let i = 0; i < fog.length; i++) fi.data[i * 4 + 3] = fog[i] ? 0 : 255;
  fg.putImageData(fi, 0, 0);
  fogOut ??= document.createElement("canvas");
  if (fogOut.width !== S) fogOut.width = fogOut.height = S;
  const fo = fogOut.getContext("2d")!;
  fo.globalCompositeOperation = "source-over";
  fo.clearRect(0, 0, S, S);
  fo.imageSmoothingEnabled = true;
  fo.drawImage(fogCanvas, ...src(GRID), 0, 0, S, S);
  fo.globalCompositeOperation = "source-in";
  fo.fillStyle = hatchPattern(fo) ?? "#151412";
  fo.fillRect(0, 0, S, S);
  g.drawImage(fogOut, 0, 0);

  const u = S / 600; // type scale
  // survey grid: squares lettered west to east, numbered north to south,
  // every 50 m close in and every 250 m across the whole sheet
  const step = v.span > 900 ? 250 : v.span > 400 ? 100 : 50;
  g.strokeStyle = "rgba(233,230,223,0.07)";
  g.lineWidth = 1;
  g.font = `500 ${9 * u}px "IBM Plex Mono", monospace`;
  g.fillStyle = "rgba(233,230,223,0.32)";
  g.textAlign = "left";
  for (let wx = CX + HALF - Math.floor((CX + HALF - (v.x + v.span / 2)) / step) * step; wx >= v.x - v.span / 2; wx -= step) {
    const X = sx(wx);
    g.beginPath(); g.moveTo(X, 0); g.lineTo(X, S); g.stroke();
    g.fillText(colName(Math.round((CX + HALF - wx) / step)), X + 3 * u, 12 * u);
  }
  for (let wz = CZ + HALF - Math.floor((CZ + HALF - (v.z + v.span / 2)) / step) * step; wz >= v.z - v.span / 2; wz -= step) {
    const Y = sz(wz);
    g.beginPath(); g.moveTo(0, Y); g.lineTo(S, Y); g.stroke();
    g.fillText(String(Math.round((CZ + HALF - wz) / step) + 1), 4 * u, Y - 3 * u);
  }
  // north
  g.save();
  g.translate(S - 26 * u, 30 * u);
  g.strokeStyle = g.fillStyle = "rgba(233,230,223,0.6)";
  g.beginPath(); g.moveTo(0, -14 * u); g.lineTo(5 * u, 6 * u); g.lineTo(0, 2 * u); g.lineTo(-5 * u, 6 * u); g.closePath(); g.stroke();
  g.textAlign = "center";
  g.font = `600 ${10 * u}px "IBM Plex Mono", monospace`;
  g.fillText("N", 0, 20 * u);
  g.restore();

  // if most of the sheet is still blank, say so where it's blank
  g.textAlign = "center";
  g.font = `600 ${13 * u}px "Barlow Condensed", sans-serif`;
  g.fillStyle = "rgba(233,230,223,0.16)";
  for (const [fx, fz] of [[0.5, 0.18], [0.2, 0.62], [0.8, 0.7]]) {
    const wx = v.x - (fx - 0.5) * v.span;
    const wz = v.z - (fz - 0.5) * v.span;
    if (!discovered(wx, wz)) g.fillText("U N K N O W N   T E R R I T O R Y", fx * S, fz * S);
  }

  // labels never overlap: each claims its box, and a later one that would
  // land on it is left off (marks come in order of importance)
  const taken: number[][] = [];
  const claim = (x: number, y: number, w: number, h: number) => {
    const r = [x - w / 2 - 2 * u, y - h, x + w / 2 + 2 * u, y + 3 * u];
    if (taken.some((t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1])) return false;
    taken.push(r);
    return true;
  };
  // the arrow's label first: you are never hidden
  const youTag = designation() >= 2 ? "10001" : "YOU";
  g.font = `600 ${11 * u}px "IBM Plex Mono", monospace`;
  claim(sx(player.pos.x), sz(player.pos.z) + 20 * u, g.measureText(youTag).width, 11 * u);
  // each walked region is named at its own spot
  for (const r of REGIONS) {
    // hand-placed, so two neighbours never write over each other
    const x = sx(r.label[0]);
    const y = sz(r.label[1]);
    g.save();
    g.translate(x, y);
    g.rotate(tilt(r.name) - 0.04);
    if (r.locked?.()) {
      if (!save.storyDone && !save.flags.settlementFound) {
        g.restore();
        continue;
      }
      g.font = `600 ${13 * u}px "Barlow Condensed", sans-serif`;
      g.fillStyle = "rgba(233,230,223,0.3)";
      g.fillText(garble(r.name.toUpperCase()), 0, 0);
    } else if (save.regions.includes(r.id)) {
      g.font = `600 ${15 * u}px "Barlow Condensed", sans-serif`;
      if (!claim(x, y, g.measureText(r.name).width * 1.15, 15 * u)) {
        g.restore();
        continue;
      }
      g.fillStyle = "rgba(233,230,223,0.6)";
      g.fillText(r.name.toUpperCase().split("").join(String.fromCharCode(8202)), 0, 0);
    }
    g.restore();
  }

  // the open country: broad names, pencilled faintly once you've been near
  g.font = `500 ${12 * u}px "Barlow Condensed", sans-serif`;
  g.fillStyle = "rgba(233,230,223,0.34)";
  g.textAlign = "center";
  for (const pl of [PLACES.farms, PLACES.ridge]) {
    if (!discovered(pl.x, pl.z)) continue;
    g.save();
    g.translate(sx(pl.x), sz(pl.z));
    g.rotate(tilt(pl.name) - 0.04);
    g.fillText(pl.name.toUpperCase().split("").join(" "), 0, 0);
    g.restore();
  }

  // landmarks, inked by hand
  for (const m of MARKS) {
    if (!(m.known ? m.known() : discovered(m.x, m.z))) continue;
    const x = sx(m.x);
    const y = sz(m.z);
    const lit = m.lit ? m.lit() : true;
    const col = m.kind === "white" ? "#f2f8fa" : m.kind === "fire" ? (lit ? COL.fire : COL.dim) : m.kind === "rift" ? (lit ? COL.rift : COL.dim) : m.kind === "danger" ? COL.danger : m.kind === "warm" || m.kind === "crash" || m.kind === "tower" ? COL.ink : COL.dim;
    g.fillStyle = col;
    g.strokeStyle = col;
    g.lineWidth = 1.5 * u;
    g.save();
    g.translate(x, y);
    if (m.kind === "fire") {
      g.beginPath();
      g.arc(0, 0, 4 * u, 0, Math.PI * 2);
      lit ? g.fill() : g.stroke();
    } else if (m.kind === "crash") {
      g.beginPath();
      g.moveTo(-6 * u, -6 * u); g.lineTo(6 * u, 6 * u);
      g.moveTo(6 * u, -6 * u); g.lineTo(-6 * u, 6 * u);
      g.stroke();
    } else if (m.kind === "tower") {
      g.beginPath();
      g.moveTo(0, -8 * u); g.lineTo(5 * u, 5 * u); g.lineTo(-5 * u, 5 * u); g.closePath();
      g.stroke();
    } else if (m.kind === "unknown") {
      g.font = `600 ${16 * u}px "IBM Plex Mono", monospace`;
      g.textAlign = "center";
      g.fillText("?", 0, 6 * u);
    } else {
      // a pencil ring, drawn twice and not quite closed
      for (const o of [0, 1]) {
        g.beginPath();
        g.arc(o * 0.6 * u, o * 0.4 * u, (5.5 + o * 0.7) * u, 0.3 + o, Math.PI * 1.85 + o);
        g.stroke();
      }
    }
    g.restore();
    g.font = `500 ${11 * u}px "IBM Plex Mono", monospace`;
    if (m.label && claim(x, y + 17 * u, g.measureText(m.label).width, 11 * u)) {
      g.save();
      g.translate(x, y + 17 * u);
      g.rotate(tilt(m.label));
      g.font = `500 ${11 * u}px "IBM Plex Mono", monospace`;
      g.textAlign = "center";
      g.fillStyle = "rgba(233,230,223,0.78)";
      g.fillText(m.label.toUpperCase(), 0, 0);
      g.restore();
    }
  }
  // with a map table at camp, every find gets a pencil cross where it was
  if (save.flags["camp:table"]) {
    g.strokeStyle = COL.pencil;
    g.lineWidth = 1.2 * u;
    for (const e of EVIDENCE) {
      if (!evidenceFound(e.id)) continue;
      const ex = sx(e.at.x);
      const ey = sz(e.at.z);
      g.beginPath();
      g.moveTo(ex - 3 * u, ey - 3 * u); g.lineTo(ex + 3 * u, ey + 3 * u);
      g.moveTo(ex + 3 * u, ey - 3 * u); g.lineTo(ex - 3 * u, ey + 3 * u);
      g.stroke();
    }
  }
  // the evidence, pencilled where it was found: numbers that don't stop
  g.font = `500 ${10 * u}px "IBM Plex Mono", monospace`;
  g.fillStyle = COL.pencil;
  const placed = new Map<string, number>();
  g.strokeStyle = COL.pencil;
  g.lineWidth = 1 * u;
  const done = new Set<string>();
  const anchors = new Map<string, [number, number]>();
  for (const e of EVIDENCE) {
    if (!evidenceFound(e.id) || !e.patients.length) continue;
    const fresh = e.patients.filter((p) => !done.has(p));
    if (!fresh.length) continue;
    fresh.forEach((p) => done.add(p));
    // one pencilled column per place, anchored at the first thing found there
    const key = e.where;
    const n = placed.get(key) ?? 0;
    placed.set(key, n + 1);
    const ex = sx(e.at.x);
    const ey = sz(e.at.z);
    // the column goes on whichever side of the mark has paper left
    const left = ex + 90 * u > S;
    const anchor = anchors.get(key) ?? [left ? ex - 34 * u : ex + 34 * u, ey + 26 * u];
    anchors.set(key, anchor);
    const lx = anchor[0];
    const ly = anchor[1] + n * 12 * u;
    g.beginPath();
    g.moveTo(ex + 2 * u, ey + 2 * u);
    g.lineTo(lx - 3 * u, ly - 4 * u);
    g.stroke();
    g.save();
    g.translate(lx, ly);
    g.rotate(-0.05);
    g.textAlign = lx < ex ? "right" : "left";
    g.fillText(fresh.join(" · "), 0, 0);
    g.restore();
  }

  // you: the arrow. Once you know, it isn't "you" any more.
  const px = sx(player.pos.x);
  const py = sz(player.pos.z);
  const a = Math.atan2(-Math.cos(player.yaw), -Math.sin(player.yaw));
  g.save();
  g.translate(px, py);
  g.rotate(a);
  g.fillStyle = COL.fire;
  g.beginPath();
  g.moveTo(9 * u, 0);
  g.lineTo(-6 * u, 5.5 * u);
  g.lineTo(-3 * u, 0);
  g.lineTo(-6 * u, -5.5 * u);
  g.closePath();
  g.fill();
  g.restore();
  g.font = `600 ${11 * u}px "IBM Plex Mono", monospace`;
  g.textAlign = "center";
  g.fillStyle = designation() >= 2 ? COL.pencil : COL.fire;
  g.fillText(youTag, px, py + 20 * u);
}

/** The notes beside the sheet: how much is surveyed, the places, the numbers. */
function notes() {
  $("map-surveyed").textContent = `Surveyed ${Math.max(1, Math.round((seenBox.n / fog.length) * 100))}%`;
  const places: string[] = [];
  for (const r of REGIONS) if (save.regions.includes(r.id)) places.push(`<li><span>${r.no}</span>${r.name}</li>`);
  for (const l of LANDMARKS) if (landmarkFound(l.id)) places.push(`<li><span>··</span>${l.name}</li>`);
  $("map-places").innerHTML = places.join("") || "<li class='mn-none'>Nothing yet.</li>";
  const pts = knownPatients().map((p) => `<li><span>${p.no}</span>${p.where}</li>`);
  if (designation() >= 2) pts.push(`<li class="mn-you"><span>10001</span>You</li>`);
  $("map-patients").innerHTML = pts.join("") || "<li class='mn-none'>None found.</li>";
}

/**
 * The corner map: the same survey sheet and the same fog, a small circle of
 * it around you, turned so the way you face is up. Like the field map it
 * never shows the objective. Returns false until the sheet exists.
 */
let miniFogT = 0;
export function drawMini(c: HTMLCanvasElement, span: number, yaw: number, dt: number) {
  if (!base || !worldBase) return false;
  const S = c.width;
  const g = c.getContext("2d")!;
  const px = player.pos.x;
  const pz = player.pos.z;
  const big = span * 1.5; // drawn wider than the circle so turning never shows an edge
  const k = S / span; // pixels per metre
  g.clearRect(0, 0, S, S);
  g.save();
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = "#151412";
  g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2);
  g.rotate(yaw);
  const src = (img: number) => [mx(px + big / 2) * img, mz(pz + big / 2) * img, (big / SPAN) * img, (big / SPAN) * img] as const;
  const B = big * k;
  g.drawImage(worldBase, ...src(worldBase.width), -B / 2, -B / 2, B, B);
  // the valley's finer survey where it overlaps
  const vx = (-(VCX + VSPAN / 2 - px)) * k * -1;
  const vz = (-(VCZ + VSPAN / 2 - pz)) * k * -1;
  g.drawImage(base, -vx, -vz, VSPAN * k, VSPAN * k);
  // the highway, inked
  g.strokeStyle = "rgba(14,14,13,0.9)";
  g.lineWidth = Math.max(2, HW_HALF * 2 * k);
  g.beginPath();
  g.moveTo((px - HALF) * k, (pz - HW_Z) * k);
  g.lineTo((px + HALF) * k, (pz - HW_Z) * k);
  g.stroke();
  // unsurveyed ground stays dark (refreshed a few times a second)
  miniFogT -= dt;
  if (miniFogT <= 0) {
    miniFogT = 0.4;
    const fg = fogCanvas.getContext("2d")!;
    const fi = fg.createImageData(GRID, GRID);
    for (let i = 0; i < fog.length; i++) fi.data[i * 4 + 3] = fog[i] ? 0 : 235;
    fg.putImageData(fi, 0, 0);
  }
  g.imageSmoothingEnabled = true;
  g.drawImage(fogCanvas, ...src(GRID), -B / 2, -B / 2, B, B);
  g.restore();
  // you, at the middle, pointing up; north marked on the rim
  g.fillStyle = COL.ink;
  g.beginPath();
  g.moveTo(S / 2, S / 2 - 7);
  g.lineTo(S / 2 + 5, S / 2 + 5);
  g.lineTo(S / 2, S / 2 + 2);
  g.lineTo(S / 2 - 5, S / 2 + 5);
  g.closePath();
  g.fill();
  const na = yaw - Math.PI / 2; // where north lies on the rim
  g.font = '600 10px "IBM Plex Mono", monospace';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = COL.pencil;
  g.fillText("N", S / 2 + Math.cos(na) * (S / 2 - 9), S / 2 + Math.sin(na) * (S / 2 - 9));
  g.strokeStyle = "rgba(233,230,223,0.35)";
  g.lineWidth = 1;
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2);
  g.stroke();
  return true;
}

export function toggleMap(on = !open) {
  if (state.mode === "title" || (on && (cine.active || state.paused || state.dead))) return;
  open = on;
  $("map").classList.toggle("show", open);
  if (!net.active) state.paused = open;
  if (open) {
    const S = Math.round(Math.min(innerWidth, innerHeight) * Math.min(2, devicePixelRatio || 1));
    canvas.width = canvas.height = S;
    draw();
    notes();
  }
}

export function initMap() {
  canvas = $<HTMLCanvasElement>("map-canvas");
  fogCanvas = document.createElement("canvas");
  fogCanvas.width = fogCanvas.height = GRID;
  addEventListener("keydown", (e) => {
    if (e.code === "KeyM" && !e.repeat) toggleMap();
    else if (open && e.code === "Escape") toggleMap(false);
  });
  $("map").addEventListener("pointerdown", () => toggleMap(false));
  if (TOUCH) {
    const b = document.createElement("button");
    b.id = "t-map";
    b.textContent = "Map";
    b.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      toggleMap();
    });
    document.body.appendChild(b);
    mapBtn = b;
  }
}

export const mapOpen = () => open;
