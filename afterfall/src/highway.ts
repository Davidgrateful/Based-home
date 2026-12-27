// The Evacuation Road: the four-lane highway across the south of the open
// world, as it was left the night Meridian County emptied. The westbound
// lanes are jammed solid back from a checkpoint that stopped letting anyone
// through; the eastbound lanes are nearly empty, except for one school bus
// pointed the wrong way. A news van on the shoulder by the overpass. Built
// once, drawn only when you're near it.
//
// Every car is instanced (a handful of draw calls for the whole jam), and
// every car is solid: you can climb onto the roofs and walk the jam.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { addSolid } from "./solids";
import { surface } from "./surface";
import { highwayY, HW_HALF, HW_Z, OVERPASS_X, overpassY } from "./open";
import { heightAt } from "./world";
import { Q_LOW } from "./quality";
import { carGeometry, carMats, carPaint, seatOnGround, type CarShape } from "./cars";

const std = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

// ------------------------------------------------------------------ places
/** The school bus: eastbound, heading back the way everyone else fled. */
export const BUS_X = 128;
export const BUS_Z = HW_Z + 3.9;
/** Where the checkpoint stopped the westbound traffic. */
export const CHECKPOINT_X = -236;
/** The news van, on the westbound shoulder short of the overpass. */
export const VAN_X = 206;
export const VAN_Z = HW_Z - 10.2;
/** The bus stands on the grade: both axles on the asphalt (5 cm over the
 *  highway's line), so it is pitched a few degrees. */
const BUS_FA = 6.05;
const BUS_RA = 2.8;
function busSeat() {
  const yF = highwayY(BUS_X + BUS_FA) + 0.05;
  const yR = highwayY(BUS_X - BUS_RA) + 0.05;
  return { y: yR + (yF - yR) * (BUS_RA / (BUS_FA + BUS_RA)), pitch: Math.atan2(yF - yR, BUS_FA + BUS_RA) };
}
export const busLocal = (x: number, y: number, z: number) => {
  const { y: y0, pitch } = busSeat();
  const c = Math.cos(pitch);
  const s = Math.sin(pitch);
  return new THREE.Vector3(BUS_X + x * c - y * s, y0 + x * s + y * c, BUS_Z + z);
};
/** Inside the bus: the driver's seat, where the log is. */
export const BUS_LOG = busLocal(4.55, 1.95, -0.62);
/** The bus door (outside, at the step). */
export const BUS_DOOR = busLocal(4.0, 0, 1.9);
/** The middle of the aisle, among the drawings. */
export const BUS_AISLE = busLocal(0, 1.0, 0);
/** On the overpass deck, over the westbound lanes. */
export const OVERPASS_SPOT = new THREE.Vector3(OVERPASS_X + 2.2, overpassY(), HW_Z - 5);
/** The lanes: centre lines, westbound (south) and eastbound (north). */
const LANES_W = [HW_Z - 2.15, HW_Z - 5.75];
const LANES_E = [HW_Z + 2.15, HW_Z + 5.75];

/** Inside the bus's shell? (local box test) */
export function inBus(p: THREE.Vector3) {
  return Math.abs(p.x - BUS_X) < 5.3 && Math.abs(p.z - BUS_Z) < 1.15 && p.y > highwayY(BUS_X) + 0.7 && p.y < highwayY(BUS_X) + 3;
}

// ------------------------------------------------------------------ textures
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Road paint and wear, drawn as a pair of canvases (colour, roughness) laid
 *  out the same way: across the road in v, along it in u. Built after the
 *  way an aged interstate actually looks (FHWA/TxDOT distress manuals, the
 *  MUTCD marking widths):
 *  - aged asphalt is grey, not black; the wheel paths are worn lighter and
 *    smoother, the strip between them darker with drips of oil;
 *  - 15 cm lines: white edge lines, 3 m dashes on a 12 m cycle between the
 *    lanes, yellow on the median edge; all of it worn, chipped, dirty;
 *  - crack sealant ("tar snakes") along the lane joints and across the
 *    transverse cracks, glossy where the rest is matt;
 *  - patches of newer, darker asphalt with sealed seams, and rumble strips
 *    ground into the shoulder. */
function wornRoad(opts: { len: number; across: number; pxM: number; seed: number; draw: (k: Kit) => void }) {
  const W = Math.round(opts.len * opts.pxM);
  const H = Math.round(opts.across * opts.pxM);
  const r = rng(opts.seed);
  const col = document.createElement("canvas");
  const rou = document.createElement("canvas");
  col.width = rou.width = W;
  col.height = rou.height = H;
  const g = col.getContext("2d")!;
  const q = rou.getContext("2d")!;
  // v in metres from the road's middle (positive toward v = 1), u in metres along it
  const Y = (v: number) => H / 2 + v * opts.pxM;
  const X = (u: number) => u * opts.pxM;
  const kit: Kit = { g, q, r, W, H, X, Y, pxM: opts.pxM };
  // the base: weathered grey with the aggregate in it
  g.fillStyle = "#4a4a4b";
  g.fillRect(0, 0, W, H);
  q.fillStyle = "rgb(232,232,232)";
  q.fillRect(0, 0, W, H);
  for (let i = 0; i < (W * H) / 9; i++) {
    const v = 52 + r() * 46;
    g.fillStyle = `rgba(${v},${v},${v + 1},0.55)`;
    const s = 1 + r() * 1.6;
    g.fillRect(r() * W, r() * H, s, s);
  }
  // larger, slower blotches of tone (old resurfacing, sun-bleaching)
  for (let i = 0; i < 40; i++) {
    const x = r() * W;
    const y = r() * H;
    const rad = (2 + r() * 5) * opts.pxM;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const d = r() < 0.5;
    gr.addColorStop(0, d ? "rgba(30,30,32,0.12)" : "rgba(120,118,112,0.1)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  opts.draw(kit);
  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  const rough = new THREE.CanvasTexture(rou);
  for (const t of [map, rough]) {
    t.anisotropy = 8;
    t.wrapS = THREE.RepeatWrapping;
  }
  return { map, rough };
}
interface Kit {
  g: CanvasRenderingContext2D;
  q: CanvasRenderingContext2D;
  r: () => number;
  W: number;
  H: number;
  X: (u: number) => number;
  Y: (v: number) => number;
  pxM: number;
}
/** A lane's wheel paths (lighter, polished) and the oily strip between them. */
function lanes(k: Kit, centres: number[]) {
  const { g, q, r, W, Y, pxM } = k;
  for (const c of centres) {
    for (const s of [-0.9, 0.9]) {
      g.fillStyle = "rgba(150,148,142,0.09)";
      g.fillRect(0, Y(c + s) - 0.35 * pxM, W, 0.7 * pxM);
      q.fillStyle = "rgba(190,190,190,0.5)";
      q.fillRect(0, Y(c + s) - 0.3 * pxM, W, 0.6 * pxM);
    }
    g.fillStyle = "rgba(22,20,18,0.16)";
    g.fillRect(0, Y(c) - 0.4 * pxM, W, 0.8 * pxM);
    // drips: where cars stood, one after another
    for (let i = 0; i < (W / pxM) * 0.5; i++) {
      const x = r() * W;
      const y = Y(c + (r() - 0.5) * 0.7);
      const rx = (0.12 + r() * 0.35) * pxM;
      g.fillStyle = `rgba(14,12,10,${0.12 + r() * 0.25})`;
      g.beginPath();
      g.ellipse(x, y, rx, rx * (0.5 + r() * 0.4), r() * 3, 0, 7);
      g.fill();
      q.fillStyle = "rgba(120,120,120,0.35)";
      q.beginPath();
      q.ellipse(x, y, rx * 0.7, rx * 0.4, 0, 0, 7);
      q.fill();
    }
  }
}
/** Worn paint: a 15 cm line, dashed or not, chipped and dirtied. */
function line(k: Kit, v: number, colour: [number, number, number], dash: [number, number] | null, w = 0.15) {
  const { g, q, r, W, X, Y, pxM } = k;
  const y0 = Y(v) - (w * pxM) / 2;
  const h = w * pxM;
  const runs: [number, number][] = [];
  if (!dash) runs.push([0, W]);
  else for (let u = 0; X(u) < W; u += dash[0] + dash[1]) runs.push([X(u), X(u + dash[0])]);
  for (const [a, b] of runs) {
    // painted in short strokes: worn through in places, thicker in others
    for (let x = a; x < b; x += 2) {
      const wear = r();
      if (wear < 0.06) continue; // chipped off
      const al = 0.55 + 0.35 * r() - (wear < 0.2 ? 0.3 : 0);
      g.fillStyle = `rgba(${colour[0]},${colour[1]},${colour[2]},${al})`;
      g.fillRect(x, y0 + (r() - 0.5), 2.2, h);
      q.fillStyle = "rgba(150,150,150,0.8)";
      q.fillRect(x, y0, 2.2, h);
    }
    // grime over it, heaviest where the tyres cross
    g.fillStyle = "rgba(40,38,34,0.18)";
    g.fillRect(a, y0, b - a, h);
  }
}
/** Crack sealant: a meandering ribbon of glossy black. */
function snake(k: Kit, x: number, y: number, ang: number, lenM: number) {
  const { g, q, r, pxM } = k;
  const pts: [number, number][] = [[x, y]];
  let a = ang;
  for (let i = 0; i < lenM * 3; i++) {
    a += (r() - 0.5) * 0.9;
    a += (ang - a) * 0.25; // keep its general heading
    x += Math.cos(a) * pxM * 0.33;
    y += Math.sin(a) * pxM * 0.33;
    pts.push([x, y]);
  }
  for (const [ctx, style, w] of [
    [g, "rgba(16,16,17,0.9)", 0.07],
    [q, "rgba(80,80,80,1)", 0.07],
  ] as const) {
    ctx.strokeStyle = style;
    ctx.lineWidth = w * pxM * (0.8 + r() * 0.6);
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const [px, py] of pts) ctx.lineTo(px, py);
    ctx.stroke();
  }
  // the crack it sealed, carrying on past the sealant
  g.strokeStyle = "rgba(20,20,20,0.55)";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + Math.cos(a) * pxM * (0.4 + r()), y + Math.sin(a) * pxM * (0.4 + r()));
  g.stroke();
}
/** A rectangle of newer asphalt, darker and smoother, the seams sealed. */
function patch(k: Kit, u: number, v: number, lu: number, lv: number) {
  const { g, q, r, X, Y, pxM } = k;
  const x = X(u);
  const y = Y(v);
  const w = lu * pxM;
  const h = lv * pxM;
  g.fillStyle = "rgba(34,34,36,0.75)";
  g.fillRect(x, y, w, h);
  for (let i = 0; i < (w * h) / 30; i++) {
    const c = 40 + r() * 22;
    g.fillStyle = `rgba(${c},${c},${c},0.5)`;
    g.fillRect(x + r() * w, y + r() * h, 1.2, 1.2);
  }
  q.fillStyle = "rgba(200,200,200,1)";
  q.fillRect(x, y, w, h);
  g.strokeStyle = "rgba(14,14,15,0.85)";
  g.lineWidth = 0.06 * pxM;
  g.strokeRect(x, y, w, h);
  q.strokeStyle = "rgba(90,90,90,1)";
  q.lineWidth = 0.06 * pxM;
  q.strokeRect(x, y, w, h);
}

/** The interstate: 16 m across (two 3.6 m lanes each way, narrow inside
 *  shoulders against the median barrier, outer shoulders with rumble
 *  strips), 24 m along before it repeats. */
function roadTexture() {
  return wornRoad({
    len: 24,
    across: 2 * HW_HALF,
    pxM: Q_LOW ? 24 : 40,
    seed: 77,
    draw: (k) => {
      const { g, q, r, W, X, Y, pxM } = k;
      lanes(k, [-5.75, -2.15, 2.15, 5.75]);
      // the shoulders: a different lay of asphalt, and the rumble strips
      for (const s of [-1, 1]) {
        g.fillStyle = "rgba(70,68,64,0.25)";
        g.fillRect(0, Math.min(Y(s * 7.62), Y(s * 8)), W, 0.38 * pxM);
        for (let u = 0; X(u) < W; u += 0.3) {
          g.fillStyle = "rgba(24,24,24,0.5)";
          g.fillRect(X(u), Math.min(Y(s * 7.7), Y(s * 7.98)), 0.17 * pxM, 0.28 * pxM);
        }
      }
      // tar snakes along the lane joints and the edge of the paint, and
      // across where the road cracked in the cold
      for (const v of [-3.95, 3.95, -7.5, 7.5, -0.5, 0.5]) for (let i = 0; i < 3; i++) snake(k, r() * W, Y(v + (r() - 0.5) * 0.3), (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.3, 2 + r() * 6);
      for (let i = 0; i < 7; i++) snake(k, r() * W, Y(-7.4 + r() * 3), Math.PI / 2 + (r() - 0.5) * 0.5, 2 + r() * 5);
      for (let i = 0; i < 6; i++) snake(k, r() * W, Y(r() * 7.4), Math.PI / 2 + (r() - 0.5) * 0.5, 2 + r() * 5);
      // a few patches, each a lane wide
      patch(k, 3 + r() * 6, -5.75 - 1.6, 2.5 + r() * 3, 3.2);
      patch(k, 14 + r() * 4, 2.15 - 1.7, 1.5 + r() * 2, 1.9);
      // the paint
      const white: [number, number, number] = [222, 220, 210];
      const yellow: [number, number, number] = [214, 170, 52];
      line(k, -7.55, white, null);
      line(k, 7.55, white, null);
      line(k, -3.95, white, [3, 9]);
      line(k, 3.95, white, [3, 9]);
      line(k, -0.45, yellow, null);
      line(k, 0.45, yellow, null);
      // grit swept against the median barrier, and blown along the edges
      g.fillStyle = "rgba(96,86,70,0.28)";
      g.fillRect(0, Y(-0.35), W, 0.7 * pxM);
      for (let i = 0; i < 1500; i++) {
        const s = r() < 0.5 ? -1 : 1;
        g.fillStyle = `rgba(${110 + r() * 40},${100 + r() * 30},${80 + r() * 20},${0.25 + r() * 0.3})`;
        g.fillRect(r() * W, Y(s * (7.75 + r() * 0.25)), 1.5, 1.5);
      }
      q.fillStyle = "rgba(240,240,240,0.6)";
      q.fillRect(0, Y(-0.35), W, 0.7 * pxM);
    },
  });
}

/** The county road over the overpass: 6.8 m, two lanes, a double yellow
 *  centre line, white edge lines, cracked and patched. 12 m along. */
function countyTexture() {
  return wornRoad({
    len: 12,
    across: 6.8,
    pxM: Q_LOW ? 24 : 40,
    seed: 31,
    draw: (k) => {
      const { r, W, Y } = k;
      lanes(k, [-1.7, 1.7]);
      for (let i = 0; i < 6; i++) snake(k, r() * W, Y(-3 + r() * 6), (r() - 0.5) * 0.6 + (r() < 0.4 ? Math.PI / 2 : 0), 1.5 + r() * 4);
      patch(k, 2 + r() * 4, 0.2, 2 + r() * 2, 1.8);
      const white: [number, number, number] = [218, 216, 206];
      const yellow: [number, number, number] = [210, 166, 50];
      line(k, -3.2, white, null, 0.12);
      line(k, 3.2, white, null, 0.12);
      line(k, -0.1, yellow, null, 0.1);
      line(k, 0.1, yellow, null, 0.1);
    },
  });
}

/** A child's drawing, taped to a bus window. */
function drawing(seed: number) {
  const r = rng(((seed + 1) * 2654435761) % 2147483646 + 1);
  for (let i = 0; i < 5; i++) r();
  const cols = ["#d8372b", "#2a64c8", "#f2b822", "#3a9a45", "#7a3fa8", "#e67a24", "#222"];
  const pick = () => cols[Math.floor(r() * cols.length)];
  const words = ["MOM", "ME", "DAD", "BISCUIT", "GRANDMAS", "OUR HOUSE", "LILY", "MY CAT", "SAM", "HOME", "THE BUS", "MISS ROSA", "BEST FRIENDS", "NANA"];
  return canvasTex(128, 160, (g) => {
    g.fillStyle = r() < 0.2 ? "#f4e8c8" : "#f6f4ee";
    g.fillRect(0, 0, 128, 160);
    g.lineCap = "round";
    g.lineJoin = "round";
    const crayon = (c: string, w: number) => {
      g.strokeStyle = c;
      g.lineWidth = w;
    };
    // sun
    if (r() < 0.75) {
      crayon("#f2b822", 3);
      const sx = 18 + r() * 20;
      g.beginPath();
      g.arc(sx, 22, 10, 0, 6.3);
      g.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 6.28;
        g.beginPath();
        g.moveTo(sx + Math.cos(a) * 13, 22 + Math.sin(a) * 13);
        g.lineTo(sx + Math.cos(a) * 19, 22 + Math.sin(a) * 19);
        g.stroke();
      }
    }
    // ground
    crayon("#3a9a45", 4);
    g.beginPath();
    g.moveTo(4, 128);
    for (let x = 4; x < 126; x += 10) g.lineTo(x, 126 + Math.sin(x * 0.3) * 2);
    g.stroke();
    const kind = Math.floor(r() * 3);
    if (kind === 0) {
      // a house
      crayon(pick(), 3);
      g.strokeRect(58, 72, 50, 52);
      g.beginPath();
      g.moveTo(54, 74);
      g.lineTo(83, 46);
      g.lineTo(112, 74);
      g.stroke();
      crayon(pick(), 3);
      g.strokeRect(76, 98, 14, 26);
    } else if (kind === 1) {
      // a vehicle: the bus, or an ambulance
      const amb = r() < 0.4;
      crayon(amb ? "#d8372b" : "#e0a420", 4);
      g.strokeRect(30, 84, 78, 32);
      crayon("#222", 4);
      g.beginPath();
      g.arc(46, 118, 7, 0, 6.3);
      g.arc(94, 118, 7, 0, 6.3);
      g.stroke();
      if (amb) {
        crayon("#d8372b", 3);
        g.beginPath();
        g.moveTo(69, 92);
        g.lineTo(69, 108);
        g.moveTo(61, 100);
        g.lineTo(77, 100);
        g.stroke();
      }
    }
    // people: stick figures holding hands
    const n = 1 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const x = 16 + i * 22 + r() * 6;
      const h = 30 + r() * 16;
      crayon(pick(), 3);
      g.beginPath();
      g.arc(x, 126 - h, 6, 0, 6.3);
      g.moveTo(x, 132 - h);
      g.lineTo(x, 112);
      g.lineTo(x - 6, 126);
      g.moveTo(x, 112);
      g.lineTo(x + 6, 126);
      g.moveTo(x - 9, 120 - h * 0.55);
      g.lineTo(x + 9, 120 - h * 0.55);
      g.stroke();
    }
    // a word, in crayon capitals
    g.fillStyle = pick();
    g.font = "bold 15px 'Comic Sans MS', 'Chalkboard', sans-serif";
    g.save();
    g.translate(10, 150);
    g.rotate((r() - 0.5) * 0.12);
    g.fillText(words[Math.floor(r() * words.length)], 0, 0);
    g.restore();
    // tape
    g.fillStyle = "rgba(240,236,210,0.7)";
    g.fillRect(50, 0, 28, 8);
  });
}

// ------------------------------------------------------------------ cars
interface CarType extends CarShape {
  name: string;
  len: number;
  h: number;
  /** body width (without mirrors) */
  w: number;
  wheel: number;
  /** wheelbase, and the front overhang (bumper to front axle) */
  wb: number;
  fo: number;
  /** the painted lower body, up to the window line */
  body: [number, number][];
  /** the greenhouse: all glass, with the roof panel laid on top */
  glass: [number, number][];
  /** roof panel: from x0 to x1 at height y */
  roof: [number, number, number];
  /** a pickup's open bed: x from, x to, rail height */
  bed?: [number, number, number];
}
// Profiles drawn once at a nominal size, then scaled to real measurements
// (midsize sedan 4.8 x 1.85 x 1.44 m, wheelbase 2.85; compact hatch 4.1 x
// 1.78 x 1.47; midsize SUV 4.75 x 1.92 x 1.75; full-size crew-cab pickup
// 5.9 x 2.03 x 1.92, wheelbase 3.7).
function sized(t: Omit<CarType, "len" | "h"> & { len0: number; h0: number }, len: number, h: number): CarType {
  const sx = len / t.len0;
  const sy = h / t.h0;
  const P = (pts: [number, number][]) => pts.map(([x, y]) => [x * sx, y * sy] as [number, number]);
  return {
    ...t,
    len,
    h,
    body: P(t.body),
    glass: P(t.glass),
    roof: [t.roof[0] * sx, t.roof[1] * sx, t.roof[2] * sy],
    bed: t.bed ? [t.bed[0] * sx, t.bed[1] * sx, t.bed[2] * sy] : undefined,
  };
}
const TYPES: CarType[] = [
  sized({ name: "sedan", len0: 4.6, h0: 1.45, w: 1.85, wheel: 0.33, wb: 2.85, fo: 0.95, body: [[-2.3, 0.32], [2.3, 0.32], [2.3, 0.74], [2.02, 0.92], [1.15, 1.0], [-1.65, 1.03], [-2.3, 0.94]], glass: [[1.12, 0.99], [0.55, 1.4], [-0.95, 1.44], [-1.62, 1.02]], roof: [-0.98, 0.58, 1.44] }, 4.8, 1.44),
  sized({ name: "hatch", len0: 4.0, h0: 1.46, w: 1.78, wheel: 0.31, wb: 2.6, fo: 0.82, body: [[-2, 0.32], [2, 0.32], [2, 0.74], [1.72, 0.92], [0.9, 1.0], [-2, 1.03]], glass: [[0.88, 0.99], [0.34, 1.42], [-1.72, 1.45], [-1.96, 1.02]], roof: [-1.75, 0.37, 1.45] }, 4.1, 1.47),
  sized({ name: "suv", len0: 4.8, h0: 1.82, w: 1.92, wheel: 0.37, wb: 2.8, fo: 0.92, body: [[-2.4, 0.4], [2.4, 0.4], [2.4, 0.95], [2.12, 1.12], [1.25, 1.2], [-2.4, 1.22]], glass: [[1.22, 1.19], [0.84, 1.77], [-2.28, 1.82], [-2.38, 1.21]], roof: [-2.3, 0.86, 1.82] }, 4.75, 1.75),
  sized({ name: "pickup", len0: 5.3, h0: 1.78, w: 2.03, wheel: 0.4, wb: 3.7, fo: 0.98, body: [[-2.65, 0.4], [2.65, 0.4], [2.65, 0.95], [2.3, 1.1], [1.4, 1.15], [-2.65, 1.15]], glass: [[1.38, 1.14], [1.0, 1.74], [-0.32, 1.78], [-0.4, 1.14]], roof: [-0.36, 1.02, 1.78], bed: [-2.6, -0.45, 1.15] }, 5.9, 1.92),
];


interface CarSpot {
  t: number;
  x: number;
  z: number;
  yaw: number;
  tilt: number;
  color: number;
  burnt: boolean;
}

const PAINT = [0x8a8f96, 0x2e3138, 0xd8d8d2, 0x7a1e1a, 0x1f3a64, 0x3e5a3a, 0xb8b2a4, 0x55595e, 0x8a6a40, 0x9aa4ac, 0x23262a, 0x2a6a78, 0xa8482a, 0x5a3a6a, 0xc8b070, 0x0f2a1e];

export class Highway {
  group = new THREE.Group();
  private hazard: THREE.SpriteMaterial[] = [];
  private busLight: THREE.PointLight;
  private camSet = false;
  readonly cars: CarSpot[] = [];
  private countyTex!: { map: THREE.Texture; rough: THREE.Texture };

  constructor(scene: THREE.Scene, glow: () => THREE.Texture) {
    scene.add(this.group);
    this.group.visible = false;
    this.road();
    this.median();
    this.jam();
    this.busLight = this.bus(glow);
    this.van();
    this.checkpoint();
    this.overpass();
    this.signs();
  }

  // ---------------------------------------------------------------- road
  private road() {
    const tex = roadTexture();
    const X0 = -985;
    const X1 = 985;
    const STEP = 6;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    let n = 0;
    for (let x = X0; x <= X1; x += STEP) {
      const y = highwayY(x) + 0.05;
      pos.push(x, y, HW_Z - HW_HALF, x, y, HW_Z + HW_HALF);
      uv.push((x - X0) / 24, 0, (x - X0) / 24, 1);
      if (n > 0) idx.push((n - 1) * 2, (n - 1) * 2 + 1, n * 2, (n - 1) * 2 + 1, n * 2 + 1, n * 2);
      n++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // the paint stays; the photo brings the aggregate, cracks and tyre polish
    const m = new THREE.Mesh(g, surface(new THREE.MeshStandardMaterial({ map: tex.map, roughnessMap: tex.rough, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }), "asphalt", { albedo: 0.45, normal: 0.8 }));
    m.receiveShadow = true;
    this.group.add(m);
    // the county road, up onto the overpass and away
    const cpos: number[] = [];
    const cuv: number[] = [];
    const cidx: number[] = [];
    n = 0;
    for (let z = HW_Z - 250; z <= HW_Z + 250; z += 3) {
      const dz = Math.abs(z - HW_Z);
      if (dz < 26) {
        n = 0; // the deck carries it here
        continue;
      }
      const y = heightAt(OVERPASS_X, z) + 0.05;
      cpos.push(OVERPASS_X - 3.4, y, z, OVERPASS_X + 3.4, y, z);
      cuv.push(z / 12, 0, z / 12, 1);
      const b = cpos.length / 3 - 2;
      if (n > 0) cidx.push(b - 2, b, b - 1, b - 1, b, b + 1);
      n++;
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute("position", new THREE.Float32BufferAttribute(cpos, 3));
    cg.setAttribute("uv", new THREE.Float32BufferAttribute(cuv, 2));
    cg.setIndex(cidx);
    cg.computeVertexNormals();
    const county = countyTexture();
    this.countyTex = county;
    const cm = new THREE.Mesh(cg, surface(new THREE.MeshStandardMaterial({ map: county.map, roughnessMap: county.rough, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }), "asphalt", { albedo: 0.45, normal: 0.8 }));
    cm.receiveShadow = true;
    this.group.add(cm);
  }

  /** Concrete median barrier, with gaps where something went through it;
   *  guard rails along both shoulders. */
  private median() {
    const r = rng(5);
    const seg = new THREE.Shape([new THREE.Vector2(-0.3, 0), new THREE.Vector2(0.3, 0), new THREE.Vector2(0.12, 0.3), new THREE.Vector2(0.09, 0.82), new THREE.Vector2(-0.09, 0.82), new THREE.Vector2(-0.12, 0.3)]);
    const bg = new THREE.ExtrudeGeometry(seg, { depth: 3.9, bevelEnabled: false });
    bg.rotateY(Math.PI / 2);
    bg.translate(-1.95, 0, 0);
    const spots: THREE.Matrix4[] = [];
    let gapLeft = 0;
    for (let x = -980; x < 980; x += 4) {
      if (gapLeft > 0) {
        gapLeft--;
        continue;
      }
      if (r() < 0.012) {
        gapLeft = 1 + Math.floor(r() * 3);
        continue;
      }
      if (Math.abs(x - OVERPASS_X) < 3) continue; // the pier
      const y0 = highwayY(x - 2);
      const y1 = highwayY(x + 2);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x + 2, (y0 + y1) / 2, HW_Z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.atan2(y1 - y0, 4) + (r() - 0.5) * 0.01)), new THREE.Vector3(1, 1, 1));
      spots.push(m);
      addSolid(null, 4, 0.82, 0.5, x + 2, (y0 + y1) / 2 + 0.41, HW_Z, { footing: "rock" });
    }
    const im = new THREE.InstancedMesh(bg, surface(std(0x9a978e, { roughness: 0.95 }), "concrete"), spots.length);
    spots.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = im.receiveShadow = true;
    this.group.add(im);
    // guard rail: posts every 4 m, a W-beam between
    const post = new THREE.BoxGeometry(0.12, 0.8, 0.12);
    post.translate(0, 0.4, 0);
    const beam = new THREE.BoxGeometry(4, 0.32, 0.06);
    beam.translate(0, 0.62, 0);
    const posts: THREE.Matrix4[] = [];
    const beams: THREE.Matrix4[] = [];
    for (const side of [-1, 1])
      for (let x = -980; x < 980; x += 4) {
        if (r() < 0.02) continue; // torn away
        const z = HW_Z + side * (HW_HALF + 4.2);
        const y = highwayY(x);
        posts.push(new THREE.Matrix4().makeTranslation(x, y, z));
        const yb = highwayY(x + 2);
        beams.push(new THREE.Matrix4().compose(new THREE.Vector3(x + 2, yb, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.atan2(highwayY(x + 4) - y, 4))), new THREE.Vector3(1, 1, 1)));
      }
    const steel = std(0x8c9096, { roughness: 0.5, metalness: 0.6 });
    const pm = new THREE.InstancedMesh(post, steel, posts.length);
    posts.forEach((m, i) => pm.setMatrixAt(i, m));
    const bm = new THREE.InstancedMesh(beam, steel, beams.length);
    beams.forEach((m, i) => bm.setMatrixAt(i, m));
    this.group.add(pm, bm);
  }

  // ---------------------------------------------------------------- the jam
  private jam() {
    const r = rng(2024);
    const clear = (x: number, z: number) => {
      if (Math.abs(x - BUS_X) < 9 && Math.abs(z - BUS_Z) < 4) return false;
      if (Math.abs(x - VAN_X) < 6 && Math.abs(z - VAN_Z) < 3) return false;
      if (Math.abs(x - OVERPASS_X) < 4) return false;
      if (Math.abs(x - 60) < 9 && z > HW_Z) return false; // where the service track comes down
      return true;
    };
    const add = (x: number, z: number, yaw: number, wild: number) => {
      const t = Math.floor(r() * TYPES.length);
      const burnt = r() < 0.05;
      const spot: CarSpot = { t, x, z, yaw: yaw + (r() - 0.5) * 0.08 + (r() - 0.5) * wild, tilt: (r() - 0.5) * 0.03, color: PAINT[Math.floor(r() * PAINT.length)], burnt };
      if (clear(x, z)) this.cars.push(spot);
      return TYPES[t].len;
    };
    // westbound: nose to tail back from the checkpoint, thinning east
    for (const lz of LANES_W) {
      let x = CHECKPOINT_X + 6 + r() * 2;
      while (x < 520) {
        const dens = x < 160 ? 0.93 : 0.93 - ((x - 160) / 360) * 0.75;
        if (r() < dens) x += add(x, lz + (r() - 0.5) * 0.5, Math.PI, 0) + 0.9 + r() * 1.8;
        else x += 6 + r() * 10;
      }
    }
    // the shoulder: people who tried to drive round it
    for (let x = CHECKPOINT_X + 12; x < 300; x += 14 + r() * 30) add(x, HW_Z - 9.6 + (r() - 0.5), Math.PI, 0.5);
    // eastbound: nearly empty. A few turned back; a few drove the wrong way.
    for (const lz of LANES_E) for (let x = -700; x < 700; x += 40 + r() * 90) add(x, lz, r() < 0.5 ? 0 : Math.PI, 0.3);
    // and out on the far ends, a car here and there, abandoned when it ran dry
    for (let x = -960; x < CHECKPOINT_X - 30; x += 50 + r() * 120) add(x, LANES_W[Math.floor(r() * 2)], Math.PI, 0.6);
    for (let x = 540; x < 960; x += 50 + r() * 110) add(x, LANES_W[Math.floor(r() * 2)], Math.PI, 0.6);

    // the ground the cars stand on: the asphalt (drawn 5 cm over the
    // highway's line) between the shoulders, the verge outside them
    const ground = (x: number, z: number) => (Math.abs(z - HW_Z) <= HW_HALF ? highwayY(x) + 0.05 : heightAt(x, z));
    const paint = carPaint();
    const tyreMat = carMats.tyre();
    const rimMat = carMats.rim();
    const headMat = carMats.head();
    const tailMat = carMats.tail();
    const plateMat = carMats.plate();
    const col = new THREE.Color();
    const m = new THREE.Matrix4();
    const wm = new THREE.Matrix4();
    const flip = new THREE.Matrix4().makeRotationY(Math.PI);
    TYPES.forEach((T, ti) => {
      const mine = this.cars.filter((c) => c.t === ti);
      if (!mine.length) return;
      const G = carGeometry(T);
      const shell = new THREE.InstancedMesh(G.shell, paint, mine.length);
      const heads = new THREE.InstancedMesh(G.head, headMat, mine.length);
      const tails = new THREE.InstancedMesh(G.tail, tailMat, mine.length);
      const plates = new THREE.InstancedMesh(G.plate, plateMat, mine.length);
      const tyres = new THREE.InstancedMesh(G.tyre, tyreMat, mine.length * 4);
      const rims = new THREE.InstancedMesh(G.rim, rimMat, mine.length * 4);
      mine.forEach((c, i) => {
        const seat = seatOnGround(T, c.x, c.z, c.yaw, ground);
        // a little sag on its springs, one side or the other; lifted so no tyre sinks
        const roll = seat.roll + c.tilt * 0.5;
        const y = seat.y + Math.abs(Math.sin(c.tilt * 0.5)) * (T.w / 2);
        m.compose(new THREE.Vector3(c.x, y, c.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-roll, c.yaw, seat.pitch, "YXZ")), new THREE.Vector3(1, 1, 1));
        for (const im of [shell, heads, tails, plates]) im.setMatrixAt(i, m);
        col.setHex(c.burnt ? 0x1d1a18 : c.color).multiplyScalar(0.85 + ((c.x * 13.1) % 1 + 1) % 1 * 0.2);
        shell.setColorAt(i, col);
        G.wheels.forEach(([wx, wz], k) => {
          wm.makeTranslation(wx, T.wheel, wz);
          if (wz < 0) wm.multiply(flip);
          wm.premultiply(m);
          tyres.setMatrixAt(i * 4 + k, wm);
          rims.setMatrixAt(i * 4 + k, wm);
        });
        // solid: you can't walk through it, and you can stand on the roof
        addSolid(null, T.len, T.h, T.w, c.x, y + T.h / 2, c.z, { rot: [-roll, c.yaw, seat.pitch], footing: "metal" });
      });
      for (const x of [shell, heads, tails, plates, tyres, rims]) {
        x.castShadow = x.receiveShadow = true;
        this.group.add(x);
      }
      plates.castShadow = false;
    });
  }

  // ---------------------------------------------------------------- the bus
  /** Eleven metres of school bus, its hazards still blinking, the inside
   *  papered with what the children drew on the way. You can walk in. */
  private bus(glow: () => THREE.Texture) {
    const g = new THREE.Group();
    const seat = busSeat();
    const y0 = seat.y;
    g.position.set(BUS_X, y0, BUS_Z);
    g.rotation.z = seat.pitch;
    this.group.add(g);
    const L = 11;
    const W = 2.5;
    const FLOOR = 0.95;
    const TOP = 3.05;
    const yellow = std(0xcf9a1e, { roughness: 0.55, metalness: 0.15 });
    const black = std(0x141414, { roughness: 0.7 });
    const glassM = new THREE.MeshStandardMaterial({ color: 0x1a2026, roughness: 0.1, metalness: 0.5, transparent: true, opacity: 0.45 });
    const inside = std(0x8e8a80, { roughness: 0.9, side: THREE.BackSide });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      b.position.set(x, y, z);
      b.castShadow = b.receiveShadow = true;
      g.add(b);
      return b;
    };
    // the shell: lower body, window band, roof
    // the underbody, then side panels up to the window sills (y 0.95 .. 1.6),
    // so the inside stays open
    box(L, FLOOR - 0.5, W, 0, 0.5 + (FLOOR - 0.5) / 2, 0, yellow);
    for (const side of [-1, 1]) box(L, 1.6 - FLOOR, 0.06, 0, (1.6 + FLOOR) / 2, (side * (W - 0.06)) / 2, yellow);
    box(L, 0.35, W, 0, TOP - 0.18, 0, yellow); // above the windows
    const roof = new THREE.Mesh(new RoundedBoxGeometry(L + 0.04, 0.34, W + 0.02, 3, 0.15), std(0xd8d2c2, { roughness: 0.6 }));
    roof.position.set(0, TOP + 0.05, 0);
    roof.castShadow = true;
    g.add(roof);
    // pillars between windows, both sides; glass in between
    const WIN = 9;
    for (const side of [-1, 1]) {
      for (let i = 0; i <= WIN; i++) {
        const x = -L / 2 + 0.6 + (i / WIN) * (L - 2.2);
        box(0.12, TOP - 0.35 - 1.6, 0.06, x, 1.6 + (TOP - 0.35 - 1.6) / 2, (side * W) / 2, yellow);
      }
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(L - 2.2, TOP - 0.35 - 1.6), glassM);
      gl.position.set(-L / 2 + 0.6 + (L - 2.2) / 2, 1.6 + (TOP - 0.35 - 1.6) / 2, (side * W) / 2 + side * 0.01);
      gl.rotation.y = side > 0 ? 0 : Math.PI;
      g.add(gl);
      // black rub rails along the yellow
      for (const y of [0.85, 1.3]) box(L + 0.02, 0.08, 0.02, 0, y, (side * (W + 0.02)) / 2, black);
      // the district's name
      const name = new THREE.Mesh(
        new THREE.PlaneGeometry(4.2, 0.3),
        new THREE.MeshStandardMaterial({
          map: canvasTex(512, 40, (c) => {
            c.fillStyle = "#cf9a1e";
            c.fillRect(0, 0, 512, 40);
            c.fillStyle = "#111";
            c.font = "bold 30px 'Barlow Condensed', 'Arial Narrow', sans-serif";
            c.textAlign = "center";
            c.fillText("LOWMERE SCHOOL DISTRICT  ·  4", 256, 30);
          }),
          roughness: 0.6,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );
      name.position.set(-0.4, TOP - 0.18, (side * (W + 0.04)) / 2);
      name.rotation.y = side > 0 ? 0 : Math.PI;
      g.add(name);
    }
    // front and back: the windscreen, the emergency door at the back
    box(0.1, 1.1, W, L / 2, 1.05, 0, yellow);
    box(0.1, TOP - 1.6, 0.4, L / 2, (1.6 + TOP) / 2, -W / 2 + 0.2, yellow);
    box(0.1, TOP - 1.6, 0.4, L / 2, (1.6 + TOP) / 2, W / 2 - 0.2, yellow);
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.8, TOP - 1.7), glassM);
    ws.position.set(L / 2 + 0.06, (1.6 + TOP) / 2, 0);
    ws.rotation.y = Math.PI / 2;
    g.add(ws);
    box(0.1, TOP - 0.5, W, -L / 2, (TOP - 0.5) / 2 + 0.5, 0, yellow);
    // the hood: a short nose
    box(1.2, 0.9, W - 0.2, L / 2 + 0.6, 0.95, 0, yellow);
    box(0.06, 0.5, W - 0.6, L / 2 + 1.21, 0.85, 0, std(0x2a2a2a, { metalness: 0.6, roughness: 0.4 })); // grille
    // wheels
    const tyreG = new THREE.CylinderGeometry(0.52, 0.52, 0.34, 16);
    tyreG.rotateX(Math.PI / 2);
    for (const x of [L / 2 + 0.55, -L / 2 + 2.8])
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(tyreG, black);
        w.position.set(x, 0.52, s * (W / 2 - 0.15));
        w.castShadow = true;
        g.add(w);
      }
    // the inside: a floor, the seats, walls you can't walk through
    const floor = box(L - 0.2, 0.06, W - 0.16, 0, FLOOR, 0, std(0x3a3632, { roughness: 0.95 }));
    floor.receiveShadow = true;
    // the ceiling, and the panels below the windows, seen from inside
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(L - 0.2, W - 0.1), inside);
    ceil.rotation.x = -Math.PI / 2;
    ceil.position.set(0, TOP - 0.36, 0);
    g.add(ceil);
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(L - 0.2, 1.6 - FLOOR), inside);
      panel.position.set(0, (1.6 + FLOOR) / 2, side * (W / 2 - 0.04));
      panel.rotation.y = side > 0 ? 0 : Math.PI;
      g.add(panel);
    }
    const seatM = std(0x3d5560, { roughness: 0.8 });
    const seatBack = new THREE.BoxGeometry(0.12, 0.62, 0.95);
    const seatBase = new THREE.BoxGeometry(0.5, 0.14, 0.95);
    const seats: THREE.Matrix4[] = [];
    const bases: THREE.Matrix4[] = [];
    const ROWS = 10;
    for (let i = 0; i < ROWS; i++) {
      const x = L / 2 - 2.0 - i * 0.82;
      for (const s of [-1, 1]) {
        seats.push(new THREE.Matrix4().makeTranslation(x - 0.25, FLOOR + 0.62, s * 0.72));
        bases.push(new THREE.Matrix4().makeTranslation(x, FLOOR + 0.42, s * 0.72));
      }
    }
    const sb = new THREE.InstancedMesh(seatBack, seatM, seats.length);
    seats.forEach((m, i) => sb.setMatrixAt(i, m));
    const ss = new THREE.InstancedMesh(seatBase, seatM, bases.length);
    bases.forEach((m, i) => ss.setMatrixAt(i, m));
    g.add(sb, ss);
    // the driver's seat and wheel
    box(0.5, 0.5, 0.5, L / 2 - 0.75, FLOOR + 0.3, -0.62, std(0x2a2a2a));
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 6, 18), std(0x1a1a1a));
    wheel.position.set(L / 2 - 0.35, FLOOR + 0.95, -0.62);
    wheel.rotation.set(0, Math.PI / 2, 0.5);
    g.add(wheel);
    // the drawings: one on most windows, facing in, a crowd on the back wall
    let k = 0;
    for (const side of [-1, 1])
      for (let i = 0; i < WIN; i++) {
        if ((i + (side > 0 ? 1 : 0)) % 4 === 3) continue;
        const x = -L / 2 + 0.6 + ((i + 0.5) / WIN) * (L - 2.2);
        const d = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.52), new THREE.MeshStandardMaterial({ map: drawing(k++), roughness: 0.95, side: THREE.DoubleSide }));
        d.position.set(x + ((k * 7) % 5) * 0.03, 2.2 + ((k * 3) % 4) * 0.04, side * (W / 2 - 0.05));
        d.rotation.set(0, side > 0 ? Math.PI : 0, ((k * 5) % 7 - 3) * 0.03);
        g.add(d);
      }
    for (let i = 0; i < 9; i++) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.45), new THREE.MeshStandardMaterial({ map: drawing(100 + i), roughness: 0.95 }));
      d.position.set(-L / 2 + 0.12, FLOOR + 0.9 + Math.floor(i / 3) * 0.5, -0.8 + (i % 3) * 0.8);
      d.rotation.set(0, Math.PI / 2, ((i * 5) % 7 - 3) * 0.04);
      g.add(d);
    }
    // a dim light left on, and the hazards: amber, slow, still going
    const light = new THREE.PointLight(0xffd8a0, 0, 7, 1.8);
    light.position.set(0.8, FLOOR + 1.15, 0);
    g.add(light);
    for (const [x, z] of [[L / 2 + 1.0, -W / 2 + 0.25], [L / 2 + 1.0, W / 2 - 0.25], [-L / 2 - 0.02, -W / 2 + 0.25], [-L / 2 - 0.02, W / 2 - 0.25]]) {
      const mat = new THREE.SpriteMaterial({ map: glow(), color: 0xffa020, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const s = new THREE.Sprite(mat);
      s.scale.setScalar(0.9);
      s.position.set(x, 1.25, z);
      g.add(s);
      this.hazard.push(mat);
    }
    // the eight-light warning system: amber inboard, red outboard, front and back
    const amberM = new THREE.MeshStandardMaterial({ color: 0x5a3a08, emissive: 0x2a1600, roughness: 0.3 });
    const redM = new THREE.MeshStandardMaterial({ color: 0x4a0a08, emissive: 0x140202, roughness: 0.3 });
    const lampG = new THREE.CylinderGeometry(0.1, 0.1, 0.06, 14).rotateZ(Math.PI / 2);
    const header = (end: number) => {
      const x = end * (L / 2 + 0.06);
      for (const [z, m] of [[0.62, amberM], [-0.62, amberM], [1.0, redM], [-1.0, redM]] as const) {
        const l = new THREE.Mesh(lampG, m);
        l.position.set(x, TOP - 0.16, z);
        g.add(l);
      }
      const word = new THREE.Mesh(
        new THREE.PlaneGeometry(0.95, 0.2),
        new THREE.MeshStandardMaterial({
          map: canvasTex(256, 54, (c) => {
            c.fillStyle = "#cf9a1e";
            c.fillRect(0, 0, 256, 54);
            c.fillStyle = "#111";
            c.font = "bold 40px 'Barlow Condensed', 'Arial Narrow', sans-serif";
            c.textAlign = "center";
            c.fillText("SCHOOL BUS", 128, 42);
          }),
          roughness: 0.6,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );
      word.position.set(x + end * 0.01, TOP - 0.16, 0);
      word.rotation.y = end > 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(word);
    };
    header(1);
    header(-1);
    // glossy black bumpers
    box(0.22, 0.32, W + 0.12, L / 2 + 1.28, 0.55, 0, black);
    box(0.22, 0.32, W + 0.12, -L / 2 - 0.12, 0.55, 0, black);
    // the crossing arm, folded against the front bumper on the door side
    box(0.05, 0.05, 1.5, L / 2 + 1.42, 0.62, W / 2 - 0.75, yellow);
    // mirrors: flat ones at the windscreen corners, convex cross-view ones on the hood
    const chrome = std(0x1a1a1a, { roughness: 0.35, metalness: 0.6 });
    for (const s of [-1, 1]) {
      box(0.06, 0.42, 0.22, L / 2 + 0.05, 2.05, s * (W / 2 + 0.3), chrome);
      box(0.04, 0.04, 0.32, L / 2 + 0.05, 2.05, s * (W / 2 + 0.14), chrome);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), std(0x2a2e32, { roughness: 0.15, metalness: 0.8 }));
      ball.position.set(L / 2 + 1.15, 1.75, s * (W / 2 - 0.05));
      g.add(ball);
      box(0.03, 0.4, 0.03, L / 2 + 1.15, 1.5, s * (W / 2 - 0.05), chrome);
    }
    // the stop arm, folded out
    const stop = new THREE.Mesh(
      new THREE.CircleGeometry(0.3, 8),
      new THREE.MeshStandardMaterial({
        map: canvasTex(128, 128, (c) => {
          c.fillStyle = "#b8231c";
          c.beginPath();
          for (let i = 0; i < 8; i++) c.lineTo(64 + Math.cos((i / 8) * 6.28 + 0.39) * 62, 64 + Math.sin((i / 8) * 6.28 + 0.39) * 62);
          c.fill();
          c.fillStyle = "#fff";
          c.font = "bold 34px Arial, sans-serif";
          c.textAlign = "center";
          c.fillText("STOP", 64, 76);
        }),
        transparent: true,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
      }),
    );
    stop.position.set(L / 2 - 2.2, 1.35, -W / 2 - 0.45);
    g.add(stop);

    // solids, in the bus's own frame
    g.updateMatrixWorld(true);
    const S = (w: number, h: number, d: number, x: number, y: number, z: number) => addSolid(g, w, h, d, x, y, z, { footing: "metal" });
    S(L, FLOOR, W, 0, FLOOR / 2, 0); // the body under the floor (and the floor you walk on)
    S(L, 0.3, W, 0, TOP + 0.1, 0); // the roof
    S(L, TOP - FLOOR, 0.14, 0, (FLOOR + TOP) / 2, -W / 2 + 0.07); // driver's side wall
    // the door side: a gap at the front for the door
    S(L - 1.6, TOP - FLOOR, 0.14, -0.8, (FLOOR + TOP) / 2, W / 2 - 0.07);
    S(0.4, TOP - FLOOR, 0.14, L / 2 - 0.2, (FLOOR + TOP) / 2, W / 2 - 0.07);
    S(0.14, TOP - FLOOR, W, L / 2 - 0.07, (FLOOR + TOP) / 2, 0); // front
    S(0.14, TOP - FLOOR, W, -L / 2 + 0.07, (FLOOR + TOP) / 2, 0); // back
    S(1.2, 0.9, W - 0.2, L / 2 + 0.6, 0.95, 0); // the hood
    // the seats: two long benches either side of the aisle
    S(ROWS * 0.82, 0.5, 0.95, L / 2 - 2.0 - ((ROWS - 1) * 0.82) / 2, FLOOR + 0.25, -0.72);
    S(ROWS * 0.82, 0.5, 0.95, L / 2 - 2.0 - ((ROWS - 1) * 0.82) / 2, FLOOR + 0.25, 0.72);
    // the door step
    S(0.9, 0.5, 0.5, L / 2 - 0.8, 0.25, W / 2 + 0.25);
    return light;
  }

  /** A TV crew's van, its mast still up. */
  private van() {
    const g = new THREE.Group();
    // a high-roof van: the cab's glass on a low belt, the box behind it full height
    const T: CarType = { name: "van", len: 5.6, h: 2.45, w: 1.98, wb: 3.66, fo: 0.95, wheel: 0.38, roof: [1.05, 1.62, 2.28], body: [[-2.8, 0.4], [2.8, 0.4], [2.8, 1.0], [2.5, 1.22], [2.0, 1.45], [1.07, 1.5], [1.05, 2.42], [-2.8, 2.42]], glass: [[1.95, 1.5], [1.64, 2.26], [1.05, 2.3], [1.05, 1.5]] };
    // seated on the shoulder: all four wheels on the verge, nose a little down the bank
    const seat = seatOnGround(T, VAN_X, VAN_Z, Math.PI - 0.1, (x, z) => heightAt(x, z));
    g.position.set(VAN_X, seat.y, VAN_Z);
    g.rotation.set(-seat.roll, Math.PI - 0.1, seat.pitch, "YXZ");
    this.group.add(g);
    const G = carGeometry(T);
    const paint = carPaint();
    paint.color.setHex(0xe6e4de);
    const add = (geo: THREE.BufferGeometry, m: THREE.Material) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };
    add(G.shell, paint);
    add(G.head, carMats.head());
    add(G.tail, carMats.tail());
    add(G.plate, carMats.plate());
    const tyreMat = carMats.tyre();
    const rimMat = carMats.rim();
    for (const [wx, wz] of G.wheels)
      for (const [geo, mat] of [[G.tyre, tyreMat], [G.rim, rimMat]] as const) {
        const w = add(geo, mat);
        w.position.set(wx, T.wheel, wz);
        if (wz < 0) w.rotation.y = Math.PI;
      }
    // the station's name, both sides
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 0.9),
        new THREE.MeshStandardMaterial({
          map: canvasTex(512, 136, (c) => {
            c.fillStyle = "#e6e4de";
            c.fillRect(0, 0, 512, 136);
            c.fillStyle = "#1f3f8a";
            c.fillRect(0, 96, 512, 20);
            c.fillStyle = "#c0281e";
            c.font = "bold 64px 'Barlow Condensed', 'Arial Narrow', sans-serif";
            c.fillText("KVM 9", 20, 74);
            c.fillStyle = "#1f3f8a";
            c.font = "600 34px 'Barlow Condensed', 'Arial Narrow', sans-serif";
            c.fillText("VALLEY NEWS · LIVE", 210, 66);
          }),
          roughness: 0.5,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );
      p.position.set(-0.7, 1.55, s * 0.99);
      p.rotation.y = s > 0 ? 0 : Math.PI;
      g.add(p);
    }
    // the mast and dish
    const steel = std(0x9aa0a6, { metalness: 0.7, roughness: 0.35 });
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.2, 8), steel);
    mast.position.set(-1.6, 2.42 + 2.1, 0);
    g.add(mast);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.75, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.32), std(0xd8d6d0, { side: THREE.DoubleSide, roughness: 0.5 }));
    dish.position.set(-1.6, 6.6, 0);
    dish.rotation.set(-1.0, 0.6, 0);
    g.add(dish);
    g.updateMatrixWorld(true);
    addSolid(g, 5.6, 2.42, 1.9, 0, 1.21, 0, { footing: "metal" });
  }

  /** Where it stopped: concrete blocks across every lane, a white tent, dead
   *  floodlights, and the sign that told them to wait. */
  private checkpoint() {
    const x = CHECKPOINT_X;
    const conc = surface(std(0xa7a49a, { roughness: 0.95 }), "concrete");
    const block = new THREE.BoxGeometry(1.2, 0.9, 2.4);
    const blocks: THREE.Matrix4[] = [];
    for (let z = HW_Z - 9; z <= HW_Z + 9; z += 2.6) {
      const y = highwayY(x);
      const yaw = Math.sin(z * 3.1) * 0.08;
      blocks.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.45, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1)));
      addSolid(null, 1.2, 0.9, 2.4, x, y + 0.45, z, { rot: [0, yaw, 0], footing: "rock" });
    }
    const bm = new THREE.InstancedMesh(block, conc, blocks.length);
    blocks.forEach((m, i) => bm.setMatrixAt(i, m));
    bm.castShadow = bm.receiveShadow = true;
    this.group.add(bm);
    // the tent
    const tz = HW_Z - 17;
    const ty = heightAt(x - 8, tz);
    const tent = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 4.2, 3.2, 4, 1, true), std(0xd8d6ce, { side: THREE.DoubleSide, roughness: 0.9 }));
    tent.position.set(x - 8, ty + 1.6, tz);
    tent.rotation.y = Math.PI / 4;
    tent.scale.set(1.4, 1, 1);
    tent.castShadow = true;
    this.group.add(tent);
    addSolid(null, 5.5, 2.4, 5.5, x - 8, ty + 1.2, tz, { footing: "dirt" });
    // floodlight masts, dark
    const steel = std(0x5a5e62, { metalness: 0.5, roughness: 0.5 });
    for (const z of [HW_Z - 11.5, HW_Z + 11.5]) {
      const y = heightAt(x + 4, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 8, 8), steel);
      pole.position.set(x + 4, y + 4, z);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 1.8), steel);
      head.position.set(x + 4.2, y + 8, z);
      head.rotation.z = -0.4;
      this.group.add(pole, head);
    }
    // the sign
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 2.2),
      new THREE.MeshStandardMaterial({
        map: canvasTex(440, 220, (c) => {
          c.fillStyle = "#e8e4d8";
          c.fillRect(0, 0, 440, 220);
          c.fillStyle = "#b8231c";
          c.fillRect(0, 0, 440, 48);
          c.fillStyle = "#fff";
          c.font = "bold 30px 'Barlow Condensed', 'Arial Narrow', sans-serif";
          c.textAlign = "center";
          c.fillText("CHECKPOINT 3", 220, 35);
          c.fillStyle = "#151515";
          c.font = "600 26px 'Barlow Condensed', 'Arial Narrow', sans-serif";
          c.fillText("ALL VEHICLES STOP", 220, 92);
          c.fillText("REMAIN IN YOUR VEHICLE", 220, 126);
          c.font = "500 19px 'IBM Plex Mono', monospace";
          c.fillText("MERIDIAN RESPONSE · ROUTE CLOSED", 220, 176);
        }),
        roughness: 0.7,
        side: THREE.DoubleSide,
      }),
    );
    const sy = heightAt(x + 6, HW_Z - 10.5);
    sign.position.set(x + 6, sy + 2.4, HW_Z - 10.5);
    sign.rotation.y = Math.PI / 2;
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.6, 3.6), steel);
    legs.position.set(x + 5.96, sy + 1.3, HW_Z - 10.5);
    this.group.add(sign, legs);
  }

  /** The county road crosses over on a plain concrete bridge. */
  private overpass() {
    const conc = surface(std(0xa09d94, { roughness: 0.95 }), "concrete");
    const x = OVERPASS_X;
    const top = overpassY();
    const DECK = 52;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(9, 1.0, DECK), conc);
    deck.position.set(x, top - 0.5, HW_Z);
    deck.castShadow = deck.receiveShadow = true;
    this.group.add(deck);
    addSolid(null, 9, 1.0, DECK, x, top - 0.5, HW_Z, { footing: "rock" });
    // the asphalt on top
    // the county road's paint carries on over the deck (u along the road, v across)
    const deckG = new THREE.PlaneGeometry(6.8, DECK);
    const duv = deckG.attributes.uv;
    for (let i = 0; i < duv.count; i++) duv.setXY(i, (duv.getY(i) * DECK) / 12, duv.getX(i));
    const surf = new THREE.Mesh(deckG, surface(new THREE.MeshStandardMaterial({ map: this.countyTex.map, roughnessMap: this.countyTex.rough, roughness: 1 }), "asphalt", { albedo: 0.45, normal: 0.8 }));
    surf.rotation.x = -Math.PI / 2;
    surf.position.set(x, top + 0.02, HW_Z);
    this.group.add(surf);
    // parapets
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.05, DECK), conc);
      p.position.set(x + s * 4.3, top + 0.52, HW_Z);
      p.castShadow = true;
      this.group.add(p);
      addSolid(null, 0.35, 1.05, DECK, x + s * 4.3, top + 0.52, HW_Z, { footing: "rock" });
    }
    // piers: on the median and at both shoulders
    const hy = highwayY(x);
    for (const dz of [0, -(HW_HALF + 5.5), HW_HALF + 5.5]) {
      for (const sx of [-2.6, 2.6]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, top - hy - 1, 14), conc);
        col.position.set(x + sx, hy + (top - hy - 1) / 2, HW_Z + dz);
        col.castShadow = col.receiveShadow = true;
        this.group.add(col);
        addSolid(null, 1.0, top - hy - 1, 1.0, x + sx, hy + (top - hy - 1) / 2, HW_Z + dz, { footing: "rock" });
      }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(8, 0.6, 1.2), conc);
      cap.position.set(x, top - 1.3, HW_Z + dz);
      this.group.add(cap);
    }
    // abutments: the walls the embankments end in
    for (const s of [-1, 1]) {
      const zc = HW_Z + s * 22;
      const a = new THREE.Mesh(new THREE.BoxGeometry(11, top - hy + 1, 8), conc);
      a.position.set(x, hy + (top - hy + 1) / 2 - 1, zc);
      a.castShadow = a.receiveShadow = true;
      this.group.add(a);
      addSolid(null, 11, top - hy, 8, x, hy + (top - hy) / 2, zc, { footing: "rock" });
    }
  }

  /** The big green sign over the westbound lanes, and an evacuation route
   *  marker every so often. */
  private signs() {
    const steel = std(0x7c8186, { metalness: 0.6, roughness: 0.45 });
    const gx = 96;
    const gy = highwayY(gx);
    for (const z of [HW_Z - 10.4, HW_Z + 1.2]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 7.4, 10), steel);
      p.position.set(gx, gy + 3.7, z);
      this.group.add(p);
      addSolid(null, 0.4, 7.4, 0.4, gx, gy + 3.7, z, { footing: "metal" });
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.3, 12), steel);
    beam.position.set(gx, gy + 7.2, HW_Z - 4.6);
    this.group.add(beam);
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(8.4, 2.6),
      new THREE.MeshStandardMaterial({
        map: canvasTex(840, 260, (c) => {
          c.fillStyle = "#1d5a37";
          c.fillRect(0, 0, 840, 260);
          c.strokeStyle = "#e8eee8";
          c.lineWidth = 6;
          c.strokeRect(10, 10, 820, 240);
          c.fillStyle = "#f2f4f0";
          c.textAlign = "center";
          c.font = "600 70px 'Barlow Condensed', 'Arial Narrow', sans-serif";
          c.fillText("EVACUATION ROUTE", 420, 100);
          c.font = "500 50px 'Barlow Condensed', 'Arial Narrow', sans-serif";
          c.fillText("◄  WEST  ·  ALL LANES", 420, 176);
          c.font = "500 30px 'Barlow Condensed', 'Arial Narrow', sans-serif";
          c.fillText("LOWMERE  EXIT 12      STATE LINE 40", 420, 226);
        }),
        roughness: 0.6,
        side: THREE.DoubleSide,
      }),
    );
    panel.position.set(gx + 0.15, gy + 6.0, HW_Z - 4.6);
    panel.rotation.y = Math.PI / 2;
    this.group.add(panel);
    // small route markers along the shoulder
    const mark = new THREE.MeshStandardMaterial({
      map: canvasTex(128, 160, (c) => {
        c.fillStyle = "#f0f0ea";
        c.fillRect(0, 0, 128, 160);
        c.fillStyle = "#1f3f8a";
        c.fillRect(6, 6, 116, 148);
        c.fillStyle = "#f0f0ea";
        c.textAlign = "center";
        c.font = "bold 26px 'Barlow Condensed', 'Arial Narrow', sans-serif";
        c.fillText("EVACUATION", 64, 50);
        c.fillText("ROUTE", 64, 80);
        c.font = "bold 44px Arial, sans-serif";
        c.fillText("←", 64, 134);
      }),
      roughness: 0.6,
      side: THREE.DoubleSide,
    });
    for (let x = -900; x < 900; x += 160) {
      const z = HW_Z - HW_HALF - 6.2;
      const y = heightAt(x, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6), steel);
      pole.position.set(x, y + 1.2, z);
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.75), mark);
      s.position.set(x, y + 2.1, z);
      s.rotation.y = Math.PI / 2;
      this.group.add(pole, s);
    }
  }

  update(dt: number, t: number, focus: THREE.Vector3, player: { pos: THREE.Vector3; camCap: number }) {
    void dt;
    const near = Math.abs(focus.z - HW_Z) < 420;
    this.group.visible = near;
    if (!near) return;
    // the hazards: on half a second, off a second
    const on = (t % 1.5) < 0.55 ? 1 : 0;
    for (const m of this.hazard) m.opacity += (on * 0.95 - m.opacity) * 0.5;
    const db = Math.hypot(focus.x - BUS_X, focus.z - BUS_Z);
    this.busLight.intensity = db < 40 ? 1.1 : 0;
    // inside the bus the camera comes in close
    const inside = inBus(player.pos);
    if (inside) {
      player.camCap = 1.4;
      this.camSet = true;
    } else if (this.camSet) {
      player.camCap = Infinity;
      this.camSet = false;
    }
  }
}

/** One car at real measurements, for set dressing elsewhere: "sedan" |
 *  "hatch" | "suv" | "pickup". Origin at the middle of the footprint, on the
 *  ground, nose toward +x. `burnt` chars it. The caller adds the solid. */
export function carMesh(kind: "sedan" | "hatch" | "suv" | "pickup", color: number, burnt = false) {
  const T = TYPES.find((t) => t.name === kind)!;
  const g = new THREE.Group();
  const G = carGeometry(T);
  const paint = carPaint(burnt);
  paint.color.setHex(burnt ? 0x1d1a18 : color);
  if (burnt) {
    paint.roughness = 0.95;
    paint.metalness = 0.1;
  }
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  add(G.shell, paint);
  add(G.head, carMats.head());
  add(G.tail, carMats.tail());
  add(G.plate, carMats.plate()).castShadow = false;
  const tyreMat = carMats.tyre();
  const rimMat = carMats.rim();
  for (const [wx, wz] of G.wheels) {
    for (const [geo, mat] of [[G.tyre, tyreMat], [G.rim, rimMat]] as const) {
      const w = add(geo, mat);
      w.position.set(wx, T.wheel, wz);
      if (wz < 0) w.rotation.y = Math.PI;
    }
  }
  /** Stand it on uneven ground: all four wheels down. Sets the group's
   *  position and rotation (yaw as three.js measures it about +y). */
  const seat = (x: number, z: number, yaw: number, ground: (x: number, z: number) => number) => {
    const s = seatOnGround(T, x, z, yaw, ground);
    g.position.set(x, s.y, z);
    g.rotation.set(-s.roll, yaw, s.pitch, "YXZ");
  };
  return { group: g, len: T.len, w: T.w, h: T.h, seat };
}
