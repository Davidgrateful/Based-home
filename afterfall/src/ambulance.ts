// The ambulance you wake up in: a European high-roof van ambulance, the kind
// on any road in Europe, carried in the medevac jet's hold and thrown clear
// when it broke up. White, a wide red band and a thin red line, a star of life
// on the rear quarter, red and yellow chevrons on the back doors, black
// plastic bumpers and mouldings, a light bar on the roof cap. The crash is on
// it: the front corner caved in, a headlight gone, the windshield starred,
// mud and soot and scrapes down the side it slid on.
//
// Inside is the treatment room: white walls with blue trim, clear-fronted
// cabinets overhead, yellow grab rails on the ceiling, a yellow-framed
// stretcher with a black mattress, an attendant seat at its head, a spine
// board on the wall and a blue speckled floor. The lights are dead; only the
// red emergency lamp is on, and what was stowed has been thrown about.
//
// Same frame as the old box (the story, the doors, the axe on the wall, the
// tally marks scratched into the right flank and the locker on the left all
// rely on it): the floor is at y 0.3, the patient compartment runs
// z -3.25..3.25 with the rear doors at +z, the cab ahead at -z ending near
// z -5.4, and the outside of the side walls is at x = ±1.40.

import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { grime } from "./grime";
import { moonSky } from "./aircraft";
import { Q_HIGH } from "./quality";

const W = 2.7;
const H = 2.6;
const L = 6.5;
const FLOOR = 0.3;
/** outside of the side walls, and the roof */
const HW = 1.4;
const ROOF = FLOOR + H + 0.06;
/** the cab starts where the compartment ends */
const CAB_Z = -L / 2;
/** rounding of the cab (an extrusion bevel) */
const BEV = 0.14;
/** axles: front under the windshield, rear behind the side door */
const AX_F = -4.25;
const AX_R = 1.85;
const WHEEL_Y = 0.4;

const RED = "#c8161d";
const BLUE = "#1d4fa8";

const std = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Seeded random, so the damage is the same every time. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A rounded box (bevelled extrusion). */
function softGeo(w: number, h: number, d: number, r: number) {
  const shape = new THREE.Shape();
  const x = w / 2 - r;
  const y = h / 2 - r;
  shape.moveTo(-x, -h / 2);
  shape.lineTo(x, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -y);
  shape.lineTo(w / 2, y);
  shape.quadraticCurveTo(w / 2, h / 2, x, h / 2);
  shape.lineTo(-x, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, y);
  shape.lineTo(-w / 2, -y);
  shape.quadraticCurveTo(-w / 2, -h / 2, -x, -h / 2);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, d - r * 2), bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.9, bevelSegments: 2, curveSegments: 4 });
  geo.translate(0, 0, -(d - r * 2) / 2);
  return geo;
}
const soft = (w: number, h: number, d: number, r: number, m: THREE.Material) => new THREE.Mesh(softGeo(w, h, d, r), m);

// ------------------------------------------------------------------ the cab's side profile
/** The cab outline in (sx, y): sx runs forward from the compartment (negative
 *  is toward the nose); the extrusion bevel rounds it out by BEV all round. */
function cabOutline(): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  const P = (x: number, y: number) => pts.push(new THREE.Vector2(x, y));
  const Q = (cx: number, cy: number, x: number, y: number, n = 6) => {
    const a = pts[pts.length - 1];
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      pts.push(new THREE.Vector2(u * u * a.x + 2 * u * t * cx + t * t * x, u * u * a.y + 2 * u * t * cy + t * t * y));
    }
  };
  const top = ROOF - BEV;
  const bot = 0.24 + BEV;
  P(-0.16, bot);
  P(-0.16, top);
  P(-0.55, top);
  Q(-0.7, top, -0.76, 2.68); // the roof cap rolls over
  P(-0.84, 2.4); // windshield top
  P(-1.34, 1.52); // windshield foot
  P(-1.74, 1.3); // the short bonnet
  Q(-1.94, 1.24, -1.97, 1.02);
  P(-1.98, 0.5); // the face, down to the bumper
  Q(-1.97, bot, -1.85, bot);
  return pts;
}
/** Points every `step` along a polyline, so the dent has vertices to push. */
function densify(pts: THREE.Vector2[], step: number) {
  const out: THREE.Vector2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const n = Math.max(1, Math.ceil(a.distanceTo(b) / step));
    for (let k = 0; k < n; k++) out.push(a.clone().lerp(b, k / n));
  }
  return out;
}

// ------------------------------------------------------------------ paint
/** One flank of the van, cab to tail, as a decal over the flat side. Drawn
 *  in metres (z along, y up) so the marks line up with the geometry. */
const SIDE = { z0: -5.42, z1: 3.3, y0: 0.22, y1: 3.0 };
const PX = 235;
function sideLivery(s: -1 | 1) {
  const len = SIDE.z1 - SIDE.z0;
  const hgt = SIDE.y1 - SIDE.y0;
  const Wd = Math.round(len * PX);
  const Hd = Math.round(hgt * PX);
  return canvasTex(Wd, Hd, (g) => {
    const X = (z: number) => (s > 0 ? (SIDE.z1 - z) : z - SIDE.z0) * PX;
    const Y = (y: number) => (SIDE.y1 - y) * PX;
    const rect = (z0: number, z1: number, y0: number, y1: number) => {
      const a = X(z0);
      const b = X(z1);
      g.fillRect(Math.min(a, b), Y(y1), Math.abs(b - a), Y(y0) - Y(y1));
    };
    const strokeRect = (z0: number, z1: number, y0: number, y1: number, r = 0.05) => {
      const a = Math.min(X(z0), X(z1));
      const w = Math.abs(X(z1) - X(z0));
      g.beginPath();
      g.roundRect(a, Y(y1), w, Y(y0) - Y(y1), r * PX);
      g.stroke();
    };
    const R = rng(s > 0 ? 71 : 37);

    // the flat of the side: the compartment, and the cab's own outline
    g.save();
    g.beginPath();
    g.rect(Math.min(X(-3.45), X(3.25)), Y(2.8), Math.abs(X(3.25) - X(-3.45)), Y(0.3) - Y(2.8));
    const out = cabOutline();
    out.forEach((p, i) => (i ? g.lineTo(X(CAB_Z + p.x), Y(p.y)) : g.moveTo(X(CAB_Z + p.x), Y(p.y))));
    g.closePath();
    g.clip("nonzero");

    g.fillStyle = "#e9ebe8";
    g.fillRect(0, 0, Wd, Hd);
    // rain streaks from the roof, faint
    for (let i = 0; i < 40; i++) {
      const z = SIDE.z0 + R() * len;
      const gr = g.createLinearGradient(0, Y(2.8), 0, Y(1.6 - R()));
      gr.addColorStop(0, "rgba(120,110,95,0.16)");
      gr.addColorStop(1, "rgba(120,110,95,0)");
      g.fillStyle = gr;
      g.fillRect(X(z), Y(2.8), 2 + R() * 3, Y(1.2) - Y(2.8));
    }
    // black lower moulding along the sill
    g.fillStyle = "#1b1c1d";
    rect(SIDE.z0, SIDE.z1, 0.24, 0.52);
    // the band, and the thin line under the roof (they run onto the cab doors)
    g.fillStyle = RED;
    rect(SIDE.z0, SIDE.z1, 1.02, 1.3);
    rect(-3.45, SIDE.z1, 2.42, 2.47);
    rect(-4.2, -3.45, 2.42, 2.47);
    // panel seams
    g.strokeStyle = "rgba(60,64,70,0.75)";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(X(-3.42), Y(0.36));
    g.lineTo(X(-3.42), Y(2.78)); // the B-pillar: cab door to compartment
    g.moveTo(X(2.95), Y(0.36));
    g.lineTo(X(2.95), Y(2.78)); // rear quarter to the door pillar
    // the cab door's front edge follows the windshield pillar
    g.moveTo(X(CAB_Z - 1.42), Y(0.55));
    g.lineTo(X(CAB_Z - 1.42), Y(1.5));
    g.lineTo(X(CAB_Z - 0.78), Y(2.62));
    g.lineTo(X(-3.42), Y(2.62));
    g.stroke();
    // cab door handle
    g.fillStyle = "#1b1c1d";
    rect(-3.78, -3.58, 1.4, 1.46);
    if (s > 0) {
      // the sliding side door, and its dark window
      g.strokeStyle = "rgba(60,64,70,0.8)";
      strokeRect(-3.18, -1.72, 0.36, 2.58, 0.04);
      const gl = g.createLinearGradient(0, Y(2.3), 0, Y(1.55));
      gl.addColorStop(0, "#1d252d");
      gl.addColorStop(1, "#0d1115");
      g.fillStyle = gl;
      g.beginPath();
      g.roundRect(Math.min(X(-3.05), X(-1.85)), Y(2.3), Math.abs(X(-1.85) - X(-3.05)), Y(1.55) - Y(2.3), 0.07 * PX);
      g.fill();
      g.fillStyle = "rgba(255,255,255,0.08)";
      rect(-2.95, -2.6, 1.6, 2.26); // a reflection
      g.fillStyle = "#1b1c1d";
      rect(-1.98, -1.8, 1.4, 1.47); // handle
      rect(-3.18, -1.72, 1.73, 1.76); // the door's runner track
    } else {
      // the equipment locker (searched from outside), and a smaller hatch
      g.strokeStyle = "rgba(60,64,70,0.8)";
      strokeRect(-1.95, -0.45, 0.6, 2.25, 0.04);
      strokeRect(-3.05, -2.2, 0.6, 0.98, 0.03);
      g.fillStyle = "#1b1c1d";
      rect(-0.75, -0.58, 1.55, 1.62);
      rect(-2.45, -2.3, 0.8, 0.85);
      // fuel flap
      g.strokeStyle = "rgba(60,64,70,0.6)";
      strokeRect(-3.35, -3.1, 1.48, 1.68, 0.03);
    }
    // star of life on the rear quarter
    {
      const cx = X(2.45);
      const cy = Y(1.88);
      g.fillStyle = BLUE;
      for (let k = 0; k < 3; k++) {
        g.save();
        g.translate(cx, cy);
        g.rotate((k * Math.PI) / 3);
        g.fillRect(-0.085 * PX, -0.3 * PX, 0.17 * PX, 0.6 * PX);
        g.restore();
      }
      g.strokeStyle = "#ffffff";
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(cx, cy - 0.2 * PX);
      g.lineTo(cx, cy + 0.2 * PX);
      g.stroke();
      g.lineWidth = 4;
      g.beginPath();
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const yy = cy - 0.15 * PX + t * 0.3 * PX;
        const xx = cx + Math.sin(t * Math.PI * 3) * 0.05 * PX;
        if (i) g.lineTo(xx, yy);
        else g.moveTo(xx, yy);
      }
      g.stroke();
    }
    // AMBULANCE on the lower panel, under the band
    g.fillStyle = RED;
    g.font = `bold ${Math.round(0.26 * PX)}px Arial, Helvetica, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("AMBULANCE", X(0.55), Y(0.78));
    g.fillStyle = "#3a3f46";
    g.font = `bold ${Math.round(0.1 * PX)}px Arial, Helvetica, sans-serif`;
    g.fillText("UNIT 04", X(2.45), Y(1.42));
    // the dark wells the wheels sit in
    g.fillStyle = "#0e0f10";
    for (const z of [AX_F, AX_R]) {
      g.beginPath();
      g.arc(X(z), Y(WHEEL_Y), 0.49 * PX, 0, Math.PI * 2);
      g.fill();
    }

    // ---- the crash
    // mud thrown up behind the wheels, and splashed along the sill
    const mud = g.createLinearGradient(0, Y(0.3), 0, Y(1.05));
    mud.addColorStop(0, "rgba(72,58,40,0.75)");
    mud.addColorStop(1, "rgba(72,58,40,0)");
    g.fillStyle = mud;
    g.fillRect(0, Y(1.05), Wd, Y(0.3) - Y(1.05));
    for (const z of [AX_F, AX_R]) {
      for (let i = 0; i < 70; i++) {
        const a = Math.PI * (0.55 + R() * 0.6);
        const d = 0.5 + R() * 0.75;
        const zz = z + Math.cos(a) * d * (s > 0 ? -1 : 1) * (R() < 0.8 ? 1 : -1);
        const yy = WHEEL_Y + Math.sin(a) * d * 0.7;
        g.fillStyle = `rgba(${60 + R() * 20},${48 + R() * 14},${32 + R() * 10},${0.25 + R() * 0.5})`;
        g.beginPath();
        g.ellipse(X(zz), Y(yy), (0.01 + R() * 0.035) * PX, (0.008 + R() * 0.02) * PX, R() * 3, 0, Math.PI * 2);
        g.fill();
      }
    }
    // scrapes down the side it slid on (the left takes most of them)
    const scrapes = s < 0 ? 46 : 14;
    for (let i = 0; i < scrapes; i++) {
      const y = 0.55 + R() * (s < 0 ? 1.5 : 1.1);
      const z = SIDE.z0 + 0.5 + R() * (len - 1);
      const l = 0.3 + R() * (s < 0 ? 1.6 : 0.7);
      g.strokeStyle = R() < 0.5 ? `rgba(70,72,76,${0.35 + R() * 0.4})` : `rgba(150,150,145,${0.3 + R() * 0.4})`;
      g.lineWidth = 1 + R() * 2.5;
      g.beginPath();
      g.moveTo(X(z), Y(y));
      g.lineTo(X(z + l), Y(y - 0.02 - R() * 0.06));
      g.stroke();
    }
    if (s < 0) {
      // soot from the fire that caught the front, and a long gouge to bare metal
      const so = g.createRadialGradient(X(-4.7), Y(1.0), 0, X(-4.7), Y(1.0), 1.5 * PX);
      so.addColorStop(0, "rgba(18,15,12,0.85)");
      so.addColorStop(0.5, "rgba(26,22,18,0.45)");
      so.addColorStop(1, "rgba(26,22,18,0)");
      g.fillStyle = so;
      g.fillRect(0, 0, Wd, Hd);
      g.strokeStyle = "rgba(150,152,155,0.85)";
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(X(-4.9), Y(1.55));
      g.bezierCurveTo(X(-3.5), Y(1.46), X(-1.0), Y(1.6), X(1.4), Y(1.38));
      g.stroke();
      g.strokeStyle = "rgba(40,36,32,0.7)";
      g.lineWidth = 2;
      g.stroke();
    }
    g.restore();
  });
}

/** The back doors, outside: white over red and yellow chevrons, the band. */
function rearDoorTex(side: -1 | 1) {
  return canvasTex(256, 512, (q) => {
    const Y = (y: number) => (1 - (y - FLOOR) / H) * 512;
    q.fillStyle = "#e9ebe8";
    q.fillRect(0, 0, 256, 512);
    q.save();
    q.beginPath();
    q.rect(0, Y(0.98), 256, Y(0.32) - Y(0.98));
    q.clip();
    for (let i = -6; i < 10; i++) {
      q.fillStyle = i % 2 ? RED : "#f2cf1c";
      q.beginPath();
      const k = side > 0 ? 1 : -1;
      const x0 = side > 0 ? i * 44 : 256 - i * 44;
      q.moveTo(x0, Y(0.32));
      q.lineTo(x0 + 44 * k, Y(0.32));
      q.lineTo(x0 + 44 * k + 150 * k, Y(0.98));
      q.lineTo(x0 + 150 * k, Y(0.98));
      q.fill();
    }
    q.restore();
    q.fillStyle = RED;
    q.fillRect(0, Y(1.3), 256, Y(1.02) - Y(1.3));
    q.fillRect(0, Y(2.47), 256, Y(2.42) - Y(2.47));
    // grime at the bottom, kicked up from the road
    const d = q.createLinearGradient(0, Y(1.1), 0, 512);
    d.addColorStop(0, "rgba(70,56,40,0)");
    d.addColorStop(1, "rgba(70,56,40,0.6)");
    q.fillStyle = d;
    q.fillRect(0, 0, 256, 512);
  });
}

/** A star of cracks, white on clear, for broken glass. */
function crackTex(cx: number, cy: number, seed: number) {
  const t = canvasTex(512, 256, (q) => {
    const R = rng(seed);
    q.clearRect(0, 0, 512, 256);
    const x = cx * 512;
    const y = cy * 256;
    q.strokeStyle = "rgba(225,235,240,0.75)";
    q.lineCap = "round";
    // the spokes from the impact
    const spokes: [number, number][][] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + R() * 0.3;
      const pts: [number, number][] = [[x, y]];
      let px = x;
      let py = y;
      let ang = a;
      const n = 4 + Math.floor(R() * 5);
      for (let k = 0; k < n; k++) {
        ang += (R() - 0.5) * 0.5;
        const l = 18 + R() * 46;
        px += Math.cos(ang) * l;
        py += Math.sin(ang) * l * 0.85;
        pts.push([px, py]);
      }
      spokes.push(pts);
      q.lineWidth = 1 + R() * 1.4;
      q.beginPath();
      pts.forEach(([a1, b1], k) => (k ? q.lineTo(a1, b1) : q.moveTo(a1, b1)));
      q.stroke();
    }
    // rings between them
    for (let ring = 1; ring <= 3; ring++) {
      q.lineWidth = 0.8;
      q.beginPath();
      spokes.forEach((p, i) => {
        const k = Math.min(ring, p.length - 1);
        if (i) q.lineTo(p[k][0], p[k][1]);
        else q.moveTo(p[k][0], p[k][1]);
      });
      q.closePath();
      q.stroke();
    }
    // the crushed centre
    const c = q.createRadialGradient(x, y, 0, x, y, 22);
    c.addColorStop(0, "rgba(235,240,245,0.85)");
    c.addColorStop(1, "rgba(235,240,245,0)");
    q.fillStyle = c;
    q.fillRect(x - 24, y - 24, 48, 48);
  });
  return t;
}

/** Blue rubber floor with light and dark speckles. */
function floorTex() {
  const t = canvasTex(512, 512, (q) => {
    const R = rng(5);
    q.fillStyle = "#3a5878";
    q.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      const v = R();
      q.fillStyle = v < 0.45 ? "rgba(190,205,220,0.55)" : v < 0.8 ? "rgba(20,30,45,0.6)" : "rgba(120,150,185,0.6)";
      q.fillRect(R() * 512, R() * 512, 1 + R() * 2.2, 1 + R() * 2.2);
    }
    // scuffs and boot marks
    for (let i = 0; i < 30; i++) {
      q.strokeStyle = `rgba(20,22,26,${0.15 + R() * 0.25})`;
      q.lineWidth = 2 + R() * 5;
      q.beginPath();
      const x = R() * 512;
      const y = R() * 512;
      q.moveTo(x, y);
      q.lineTo(x + (R() - 0.5) * 80, y + (R() - 0.5) * 30);
      q.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 5);
  return t;
}

/** Bold block capitals for the front; mirrored, as they are on the bonnet. */
function wordTex(text: string, mirror: boolean, color = RED, bg = "") {
  return canvasTex(1024, 192, (q) => {
    q.clearRect(0, 0, 1024, 192);
    if (bg) {
      q.fillStyle = bg;
      q.fillRect(0, 0, 1024, 192);
    }
    if (mirror) {
      q.translate(1024, 0);
      q.scale(-1, 1);
    }
    q.fillStyle = color;
    q.font = "bold 150px Arial, Helvetica, sans-serif";
    q.textAlign = "center";
    q.textBaseline = "middle";
    q.fillText(text, 512, 100, 980);
  });
}

/** The spine board: blue, a row of hand-holds down each side. */
function boardTex() {
  return canvasTex(512, 128, (q) => {
    q.fillStyle = "#1f5fb0";
    q.fillRect(0, 0, 512, 128);
    q.fillStyle = "#0b1a2c";
    for (let i = 0; i < 7; i++) {
      for (const y of [10, 96]) {
        q.beginPath();
        q.roundRect(30 + i * 66, y, 44, 22, 10);
        q.fill();
      }
    }
    q.fillStyle = "#f2cf1c";
    q.fillRect(0, 56, 512, 16); // the strap
  });
}

export interface AmbulanceParts {
  group: THREE.Group;
  doorL: THREE.Group;
  doorR: THREE.Group;
  light: THREE.PointLight;
  monitor: THREE.MeshStandardMaterial;
  axe: THREE.Group;
  /** red / blue light-bar materials, flashed by the world */
  roofLights: THREE.MeshStandardMaterial[];
  wheels: THREE.Group[];
}

export function buildAmbulance(glowTexture: () => THREE.Texture): AmbulanceParts {
  const g = new THREE.Group();
  const env = moonSky();
  // vehicle paint: pigment under a clear lacquer (desktop draws the clear coat)
  const paintP: THREE.MeshStandardMaterialParameters = { color: 0xe4e6e2, roughness: 0.42, metalness: 0, envMap: env };
  const paint = grime(Q_HIGH ? new THREE.MeshPhysicalMaterial({ ...paintP, clearcoat: 0.8, clearcoatRoughness: 0.18 }) : std(0xe4e6e2, paintP));
  const chrome = std(0xc9ced4, { roughness: 0.2, metalness: 0.9, envMap: env });
  const black = std(0x1a1b1c, { roughness: 0.75 });
  const plastic = grime(std(0x202122, { roughness: 0.6 }), { k: 0.7 });
  const rubber = std(0x101112, { roughness: 0.92 });
  // glass is a dielectric: ~4% reflection head-on, nearly a mirror at a glancing angle
  const glass = new THREE.MeshStandardMaterial({ color: 0x141c24, roughness: 0.04, metalness: 0, envMap: env });
  const hole = std(0x070809, { roughness: 1 });
  /** everything that never moves goes here and is merged at the end */
  const statics: THREE.Object3D[] = [];
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0, keep = false) => {
    o.position.set(x, y, z);
    g.add(o);
    if (!keep) statics.push(o);
    return o;
  };

  // ---------- the compartment: a rounded shell, open at the back
  {
    const outer = new THREE.Shape();
    const rt = 0.16;
    const rb = 0.06;
    const y0 = FLOOR - 0.06;
    const y1 = ROOF;
    outer.moveTo(-HW + rb, y0);
    outer.lineTo(HW - rb, y0);
    outer.quadraticCurveTo(HW, y0, HW, y0 + rb);
    outer.lineTo(HW, y1 - rt);
    outer.quadraticCurveTo(HW, y1, HW - rt, y1);
    outer.lineTo(-HW + rt, y1);
    outer.quadraticCurveTo(-HW, y1, -HW, y1 - rt);
    outer.lineTo(-HW, y0 + rb);
    outer.quadraticCurveTo(-HW, y0, -HW + rb, y0);
    const holeP = new THREE.Path();
    const iw = W / 2 - 0.06;
    holeP.moveTo(-iw, FLOOR);
    holeP.lineTo(-iw, FLOOR + H - 0.04);
    holeP.lineTo(iw, FLOOR + H - 0.04);
    holeP.lineTo(iw, FLOOR);
    holeP.lineTo(-iw, FLOOR);
    outer.holes.push(holeP);
    // a little longer at the front, so it laps over the cab's rounded back edge
    const geo = new THREE.ExtrudeGeometry(outer, { depth: L + 0.2, bevelEnabled: false, curveSegments: 6 });
    geo.translate(0, 0, -L / 2 - 0.2);
    add(new THREE.Mesh(geo, paint));
    add(new THREE.Mesh(new THREE.BoxGeometry(W + 0.1, H + 0.1, 0.08), paint), 0, FLOOR + H / 2, -L / 2 - 0.02);
    // the flanks, cab to tail
    for (const s of [-1, 1] as const) {
      const m = grime(new THREE.MeshStandardMaterial({ map: sideLivery(s), roughness: 0.45, metalness: 0.05, envMap: env, envMapIntensity: 0.5, transparent: true, alphaTest: 0.05, polygonOffset: true, polygonOffsetFactor: -2 }));
      const dec = new THREE.Mesh(new THREE.PlaneGeometry(SIDE.z1 - SIDE.z0, SIDE.y1 - SIDE.y0), m);
      dec.rotation.y = (s * Math.PI) / 2;
      add(dec, s * (HW + 0.006), (SIDE.y0 + SIDE.y1) / 2, (SIDE.z0 + SIDE.z1) / 2);
    }
    // the roof: a star of life (for the helicopters), a vent, an AC unit
    const roofStar = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 1.3),
      new THREE.MeshStandardMaterial({
        map: canvasTex(256, 256, (q) => {
          q.translate(128, 128);
          q.fillStyle = BLUE;
          for (let k = 0; k < 3; k++) {
            q.save();
            q.rotate((k * Math.PI) / 3);
            q.fillRect(-26, -100, 52, 200);
            q.restore();
          }
        }),
        transparent: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    roofStar.rotation.x = -Math.PI / 2;
    add(roofStar, 0, ROOF + 0.004, 0.9);
    add(soft(1.0, 0.24, 1.0, 0.06, std(0xd8dbdd, { roughness: 0.5 })), 0.45, ROOF + 0.12, -1.6);
    add(soft(0.5, 0.1, 0.5, 0.04, plastic), -0.5, ROOF + 0.05, 2.2);
    // underbody: chassis rails, the exhaust, the step at the back
    add(new THREE.Mesh(new THREE.BoxGeometry(W - 0.7, 0.16, L + 1.8), black), 0, FLOOR - 0.14, -0.9);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 8), std(0x3a3632, { metalness: 0.6, roughness: 0.6 }));
    pipe.rotation.x = Math.PI / 2;
    add(pipe, -0.8, 0.12, 2.7);
    add(soft(W + 0.14, 0.2, 0.3, 0.05, plastic), 0, FLOOR - 0.06, L / 2 + 0.13); // rear bumper
    add(new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.04, 0.26), std(0x55585c, { metalness: 0.7, roughness: 0.5 })), 0, FLOOR + 0.05, L / 2 + 0.18); // step plate
    // tail lights up the rear pillars, blue beacons on the rear corners of the roof
    for (const s of [-1, 1]) {
      add(soft(0.08, 0.62, 0.07, 0.02, std(0x3a0505, { emissive: 0xff1a10, emissiveIntensity: 0.55, roughness: 0.2 })), s * 1.365, FLOOR + 0.72, L / 2 + 0.01);
      add(soft(0.08, 0.14, 0.07, 0.02, std(0xb06010, { emissive: 0xff8a10, emissiveIntensity: 0.2, roughness: 0.2 })), s * 1.365, FLOOR + 1.12, L / 2 + 0.01);
      // marker lights along the roof line
      for (const z of [-2.6, 0, 2.6]) add(soft(0.04, 0.05, 0.12, 0.015, std(0x8a5200, { emissive: 0xff9a20, emissiveIntensity: 0.25 })), s * (HW + 0.01), ROOF - 0.12, z);
    }
  }

  // ---------- the cab: one rounded shell, roof cap over a raked windshield, a short bonnet
  const roofLights: THREE.MeshStandardMaterial[] = [];
  {
    const shape = new THREE.Shape(densify(cabOutline(), 0.12));
    const depth = HW * 2 - BEV * 2;
    let geo: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, { depth, steps: 12, bevelEnabled: true, bevelThickness: BEV, bevelSize: BEV, bevelSegments: 4, curveSegments: 8 });
    geo.translate(0, 0, -depth / 2);
    geo.deleteAttribute("uv");
    geo.deleteAttribute("normal");
    geo = mergeVertices(geo, 1e-4);
    // the dent: the front left corner caved in where it hit (left is +ez: the cab is turned so ez runs to -x)
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const cap = depth / 2 + BEV - 1e-3;
    for (let i = 0; i < pos.count; i++) {
      const sx = pos.getX(i);
      const y = pos.getY(i);
      const ez = pos.getZ(i);
      if (ez >= cap) continue; // the flat side stays (the paint lies on it)
      const d = Math.hypot((sx + 2.1) * 1.1, (y - 0.95) * 1.3, ez - 1.45);
      const f = Math.max(0, 1 - d / 1.05);
      if (f <= 0) continue;
      const k = f * f * (3 - 2 * f);
      const wob = Math.sin(y * 23 + ez * 17) * 0.018 * k;
      pos.setXYZ(i, sx + 0.24 * k + wob, y - 0.04 * k, ez - 0.05 * k);
    }
    geo.computeVertexNormals();
    const cab = new THREE.Mesh(geo, paint);
    cab.rotation.y = -Math.PI / 2; // shape x -> world z, extrusion -> world -x
    add(cab, 0, 0, CAB_Z);
  }
  /** a point on the cab's outer skin: outline point p pushed out along its normal */
  const skin = (a: THREE.Vector2, b: THREE.Vector2, t: number, off = BEV + 0.012) => {
    const d = b.clone().sub(a).normalize();
    const n = new THREE.Vector2(-d.y, d.x); // outward for this clockwise-forward outline
    if (n.x > 0) n.multiplyScalar(-1);
    const p = a.clone().lerp(b, t).addScaledVector(n, off);
    return { z: CAB_Z + p.x, y: p.y, n: new THREE.Vector3(0, n.y, n.x).normalize(), len: a.distanceTo(b) };
  };
  /** turn a plane to face n, kept upright (its +y toward the sky) */
  const facing = (o: THREE.Object3D, n: THREE.Vector3) => {
    const up = new THREE.Vector3(0, 1, 0);
    const y = up.clone().addScaledVector(n, -up.dot(n)).normalize();
    const x = new THREE.Vector3().crossVectors(y, n);
    o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, n));
  };
  {
    const v = (x: number, y: number) => new THREE.Vector2(x, y);
    // windshield, starred from the impact on the left
    const ws = skin(v(-0.84, 2.4), v(-1.34, 1.52), 0.5);
    const wsW = HW * 2 - 0.32;
    const wsH = ws.len - 0.16;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(wsW, wsH), glass);
    facing(screen, ws.n);
    add(screen, 0, ws.y, ws.z);
    const crack = new THREE.Mesh(new THREE.PlaneGeometry(wsW, wsH), new THREE.MeshStandardMaterial({ map: crackTex(0.78, 0.62, 9), transparent: true, depthWrite: false, opacity: 0.85, roughness: 0.25 }));
    facing(crack, ws.n);
    add(crack, ws.n.x * 0.004, ws.y + ws.n.y * 0.004, ws.z + ws.n.z * 0.004);
    // the black frit round its edge
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(wsW + 0.1, wsH + 0.1), black);
    facing(frame, ws.n);
    add(frame, 0, ws.y - ws.n.y * 0.003, ws.z - ws.n.z * 0.003);
    // wipers, parked at its foot (one bent)
    const foot = skin(v(-0.84, 2.4), v(-1.34, 1.52), 0.93, BEV + 0.03);
    for (const [x, rz] of [
      [-0.55, 0.12],
      [0.45, -0.02],
    ]) {
      const wp = add(new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.025, 0.02), black), x, foot.y, foot.z);
      facing(wp, foot.n);
      wp.rotateZ(rz);
    }
    // AMBULANCE across the roof cap, and mirrored on the bonnet
    const capS = skin(v(-0.76, 2.68), v(-0.84, 2.4), 0.5, BEV + 0.035);
    const capW = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.27), new THREE.MeshStandardMaterial({ map: wordTex("AMBULANCE", false), transparent: true, alphaTest: 0.05, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2 }));
    facing(capW, capS.n);
    add(capW, 0, capS.y, capS.z);
    const bon = skin(v(-1.34, 1.52), v(-1.74, 1.3), 0.5);
    const bonW = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.28), new THREE.MeshStandardMaterial({ map: wordTex("AMBULANCE", true), transparent: true, alphaTest: 0.05, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2 }));
    facing(bonW, bon.n);
    add(bonW, 0.12, bon.y, bon.z);
    // door windows: dark glass on the right, gone on the left (a few teeth of it left in the frame)
    for (const s of [-1, 1] as const) {
      const shp = new THREE.Shape();
      const pts: [number, number][] = [
        [-0.2, 1.52],
        [-0.2, 2.3],
        [-0.72, 2.3],
        [-1.12, 1.6],
        [-1.08, 1.52],
      ];
      pts.forEach(([x, y], i) => {
        const xx = s > 0 ? -x : x;
        if (i) shp.lineTo(xx, y);
        else shp.moveTo(xx, y);
      });
      const win = new THREE.Mesh(new THREE.ShapeGeometry(shp), s > 0 ? glass : hole);
      win.rotation.y = (s * Math.PI) / 2;
      add(win, s * (HW + 0.012), 0, CAB_Z);
      if (s < 0) {
        const shards = new THREE.ShapeGeometry(
          new THREE.Shape([new THREE.Vector2(-0.25, 1.52), new THREE.Vector2(-0.4, 1.7), new THREE.Vector2(-0.5, 1.52), new THREE.Vector2(-0.62, 1.62), new THREE.Vector2(-0.74, 1.52)]),
        );
        const sh = new THREE.Mesh(shards, glass);
        sh.rotation.y = -Math.PI / 2;
        add(sh, -(HW + 0.016), 0, CAB_Z);
      }
    }
    // the face: grille (plain, no badge), headlights swept round the corners
    const face = CAB_Z - 1.98 - BEV;
    add(soft(1.16, 0.4, 0.06, 0.03, plastic), 0, 0.8, face - 0.01);
    for (let i = 0; i < 4; i++) add(new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.035, 0.03), black), 0, 0.66 + i * 0.09, face - 0.045);
    // blue flashers in the grille (they share the roof bar's blue)
    const redM = std(0xff1a2a, { emissive: 0xff1a2a, emissiveIntensity: 2, roughness: 0.15, transparent: true, opacity: 0.92 });
    const blueM = std(0x1a6bff, { emissive: 0x1a6bff, emissiveIntensity: 2, roughness: 0.15, transparent: true, opacity: 0.92 });
    roofLights.push(redM, blueM);
    for (const s of [-1, 1]) add(soft(0.16, 0.06, 0.04, 0.015, s < 0 ? redM : blueM), s * 0.36, 0.71, face - 0.06);
    for (const s of [-1, 1] as const) {
      const broken = s < 0;
      const lamp = new THREE.Group();
      lamp.add(soft(0.56, 0.22, 0.12, 0.04, broken ? hole : std(0xeef2f4, { emissive: 0xfff1d0, emissiveIntensity: 0.35, roughness: 0.08, envMap: env })));
      const bezel = soft(0.6, 0.26, 0.06, 0.04, black);
      bezel.position.z = 0.04;
      lamp.add(bezel);
      if (!broken) {
        const ind = soft(0.12, 0.08, 0.03, 0.015, std(0xb06010, { emissive: 0xff8a10, emissiveIntensity: 0.15 }));
        ind.position.set(s * 0.22, -0.03, -0.06);
        lamp.add(ind);
      }
      lamp.rotation.set(-0.28, s * 0.32, 0);
      add(lamp, s * 0.86, 1.06, face + 0.03 + (broken ? 0.18 : 0));
    }
    // the bumper: black, wrapped round the corners; hanging off on the left
    const bumper = new THREE.Group();
    const bar = soft(HW * 2 + 0.06, 0.32, 0.34, 0.08, plastic);
    bar.position.x = -(HW + 0.03); // pivot at its right end
    bumper.add(bar);
    for (const s of [-1, 1]) {
      const fog = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), std(0xdfe4e8, { emissive: 0xfff1d0, emissiveIntensity: 0.05, roughness: 0.1 }));
      fog.position.set(-(HW + 0.03) + s * 1.0, -0.02, -0.175);
      fog.rotation.y = Math.PI;
      bumper.add(fog);
    }
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.12), new THREE.MeshStandardMaterial({ map: wordTex("AF 1000 1", false, "#1a1a1a", "#f2f2ee"), color: 0xffffff, roughness: 0.5 }));
    plate.position.set(-(HW + 0.03), 0.03, -0.176);
    plate.rotation.y = Math.PI;
    bumper.add(plate);
    bumper.rotation.set(0.03, 0.05, 0.05); // the left end dropped and pushed back
    add(bumper, HW + 0.03, 0.4, face + 0.08);
    // mirrors on their arms (the left one hangs by its cable)
    for (const s of [-1, 1] as const) {
      const m = new THREE.Group();
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.3, 6), black);
      arm.rotation.z = Math.PI / 2;
      arm.position.x = s * 0.15;
      m.add(arm);
      const head = soft(0.07, 0.4, 0.22, 0.03, black);
      head.position.set(s * 0.32, 0, 0);
      m.add(head);
      const mg = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.34), glass);
      mg.position.set(s * 0.32, 0, 0.115);
      m.add(mg);
      if (s < 0) m.rotation.set(0.4, 0.3, -0.9);
      add(m, s * HW, s < 0 ? 1.45 : 1.75, CAB_Z - 1.15);
    }
    // the light bar on the roof cap, and the beacons on the rear corners
    add(soft(1.9, 0.1, 0.34, 0.04, black), 0, ROOF + 0.05, CAB_Z - 0.32);
    for (const [x, m] of [
      [-0.5, redM],
      [0.5, blueM],
    ] as const) {
      add(soft(0.86, 0.14, 0.28, 0.06, m), x, ROOF + 0.16, CAB_Z - 0.32);
    }
    add(soft(0.12, 0.1, 0.3, 0.03, chrome), 0, ROOF + 0.15, CAB_Z - 0.32); // the siren speaker between
    for (const s of [-1, 1]) {
      add(soft(0.2, 0.06, 0.2, 0.03, black), s * 1.18, ROOF + 0.03, L / 2 - 0.2);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), blueM);
      add(dome, s * 1.18, ROOF + 0.06, L / 2 - 0.2);
    }
  }

  const wheels: THREE.Group[] = [];
  // ---------- wheels: single at the back (it's a van), the front left knocked askew
  {
    const tyreGeo = new THREE.TorusGeometry(0.29, 0.11, 12, 28);
    const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.2, 20);
    rimGeo.rotateZ(Math.PI / 2);
    const capGeo = new THREE.CylinderGeometry(0.2, 0.21, 0.03, 20);
    capGeo.rotateZ(Math.PI / 2);
    const rim = std(0x7d8287, { metalness: 0.7, roughness: 0.4, envMap: env });
    const wheel = (x: number, z: number, steer = 0, camber = 0) => {
      const w = new THREE.Group();
      w.userData = { front: z === AX_F, side: Math.sign(x) };
      wheels.push(w);
      const tyre = new THREE.Mesh(tyreGeo, rubber);
      tyre.rotation.y = Math.PI / 2;
      tyre.scale.z = 1.45;
      const cap = new THREE.Mesh(capGeo, rim);
      cap.position.x = Math.sign(x) * 0.1;
      w.add(tyre, new THREE.Mesh(rimGeo, rim), cap);
      w.rotation.set(0, steer, camber);
      add(w, x, WHEEL_Y, z);
    };
    for (const s of [-1, 1]) {
      wheel(s * 1.3, AX_F, s < 0 ? 0.32 : 0, s < 0 ? -0.08 : 0);
      wheel(s * 1.3, AX_R);
      // black plastic arch flares
      for (const z of [AX_F, AX_R]) {
        const arch = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 6, 22, Math.PI), plastic);
        arch.rotation.y = Math.PI / 2;
        arch.scale.set(1, 1, 0.6);
        add(arch, s * (HW + 0.02), WHEEL_Y, z);
      }
    }
  }

  // ---------- inside: the treatment room
  const white = grime(std(0xe8ebec, { roughness: 0.55 }), { k: 0.55 });
  const blueTrim = std(0x1f5fb0, { roughness: 0.45 });
  const yellow = std(0xf0c419, { roughness: 0.4, metalness: 0.2 });
  const seatBlack = std(0x18191b, { roughness: 0.55 });
  const seatBlue = std(0x1f4f96, { roughness: 0.5 });
  const clear = new THREE.MeshStandardMaterial({ color: 0xd4e6f2, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false });
  const IN = W / 2 - 0.07; // inner face of the walls
  const CEIL = FLOOR + H - 0.07;
  add(new THREE.Mesh(new THREE.BoxGeometry(W - 0.12, 0.04, L - 0.1), grime(std(0xffffff, { map: floorTex(), roughness: 0.75 }), { k: 0.6 })), 0, FLOOR + 0.02, 0);
  for (const s of [-1, 1]) {
    add(new THREE.Mesh(new THREE.BoxGeometry(0.02, H - 0.1, L - 0.1), white), s * IN, FLOOR + H / 2, 0);
    // blue trim: a kick strip at the floor and a rub rail at hip height
    add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, L - 0.2), blueTrim), s * (IN - 0.02), FLOOR + 0.1, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, L - 0.4), blueTrim), s * (IN - 0.025), FLOOR + 0.98, 0.1);
  }
  add(new THREE.Mesh(new THREE.BoxGeometry(W - 0.14, 0.02, L - 0.1), white), 0, CEIL, 0);
  // the bulkhead to the cab, with its pass-through window
  add(new THREE.Mesh(new THREE.BoxGeometry(W - 0.14, H - 0.1, 0.02), white), 0, FLOOR + H / 2, -L / 2 + 0.04);
  add(new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.42), glass), 0.35, FLOOR + 1.7, -L / 2 + 0.055);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.5, 0.015), blueTrim), 0.35, FLOOR + 1.7, -L / 2 + 0.048);

  // overhead cabinets down both sides: clear fronts, blue edges, stock inside
  {
    const z0 = -2.85;
    const z1 = 2.55;
    const len = z1 - z0;
    const zc = (z0 + z1) / 2;
    const D = 0.36;
    const y0 = CEIL - 0.52;
    const stock: Record<string, THREE.BufferGeometry[]> = {};
    const R = rng(12);
    const COLORS = ["#ffffff", "#2a6fd0", "#3a9a52", "#e07a1e", "#d8d0b8"];
    for (const s of [-1, 1]) {
      const xi = s * (IN - D); // the open face
      const xm = s * (IN - D / 2);
      add(new THREE.Mesh(new THREE.BoxGeometry(D, 0.03, len), white), xm, y0, zc);
      add(new THREE.Mesh(new THREE.BoxGeometry(D, 0.02, len), white), xm, y0 + 0.26, zc); // shelf
      const bays = 5;
      for (let b = 0; b <= bays; b++) add(new THREE.Mesh(new THREE.BoxGeometry(D, 0.5, 0.025), white), xm, y0 + 0.25, z0 + (b / bays) * len);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, len), blueTrim), xi, y0 + 0.01, zc);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, len), blueTrim), xi, CEIL - 0.02, zc);
      for (let b = 0; b < bays; b++) {
        const bz = z0 + ((b + 0.5) / bays) * len;
        // the sliding fronts; one on the right was thrown off its runner and hangs open
        const thrown = s > 0 && b === 2;
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(len / bays - 0.05, 0.46), clear);
        pane.rotation.y = (-s * Math.PI) / 2;
        if (thrown) {
          pane.rotation.z = 0.5;
          add(pane, xi - s * 0.12, y0 - 0.12, bz + 0.1);
        } else add(pane, xi - s * 0.01, y0 + 0.25, bz);
        // stock on both shelves (fewer where the door came open)
        for (const sy of [y0 + 0.015, y0 + 0.27]) {
          let z = bz - len / bays / 2 + 0.06;
          while (z < bz + len / bays / 2 - 0.12) {
            const w = 0.08 + R() * 0.14;
            const h = 0.08 + R() * 0.13;
            if (!(thrown && R() < 0.6)) {
              const c = COLORS[Math.floor(R() * COLORS.length)];
              const box = new THREE.BoxGeometry(D * (0.5 + R() * 0.4), h, w);
              box.rotateY((R() - 0.5) * 0.3);
              box.translate(s * (IN - D * 0.5), sy + h / 2, z + w / 2);
              (stock[c] ??= []).push(box);
            }
            z += w + 0.02 + R() * 0.04;
          }
        }
      }
    }
    // what fell out of the open one, on the floor
    for (let i = 0; i < 6; i++) {
      const c = COLORS[i % COLORS.length];
      const box = new THREE.BoxGeometry(0.12 + R() * 0.1, 0.07, 0.16 + R() * 0.08);
      box.rotateY(R() * 3);
      box.translate(0.2 + R() * 0.45, FLOOR + 0.075, -0.6 + R() * 1.6);
      (stock[c] ??= []).push(box);
    }
    for (const [c, list] of Object.entries(stock)) add(new THREE.Mesh(mergeGeometries(list), std(new THREE.Color(c).getHex(), { roughness: 0.7 })));
  }
  // yellow grab rails along the ceiling, and the lamps (dead, but for the red one)
  for (const x of [-0.42, 0.42]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, L - 1.2, 10), yellow);
    rail.rotation.x = Math.PI / 2;
    add(rail, x, CEIL - 0.17, -0.1);
    for (const z of [-2.5, -0.9, 0.7, 2.3]) add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.17, 6), yellow), x, CEIL - 0.085, z);
  }
  for (const z of [-1.9, -0.4, 1.7]) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 24), std(0xb8bcc0, { roughness: 0.3 }));
    add(lamp, 0, CEIL - 0.015, z);
    add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 6, 24), chrome), 0, CEIL - 0.03, z).rotation.x = Math.PI / 2;
  }
  add(soft(0.24, 0.07, 0.14, 0.02, std(0x400606, { emissive: 0xff2010, emissiveIntensity: 1.6, roughness: 0.3 })), 0, CEIL - 0.035, 0.5);

  // the stretcher: yellow tube frame, black mattress, black straps
  {
    const cot = new THREE.Group();
    const tube = (a: THREE.Vector3, b: THREE.Vector3, r = 0.02) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 8), yellow);
      m.position.copy(a).lerp(b, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      cot.add(m);
    };
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const top = FLOOR + 0.56;
    const base = FLOOR + 0.12;
    for (const x of [-0.29, 0.29]) {
      tube(V(x, top, -0.98), V(x, top, 0.98)); // side rails
      tube(V(x, base, -0.75), V(x, base, 0.75)); // base rails
      // scissor legs
      tube(V(x, base, -0.7), V(x, top, 0.55), 0.016);
      tube(V(x, base, 0.7), V(x, top, -0.55), 0.016);
      // the drop-down side rail, raised
      tube(V(x * 1.06, top + 0.2, -0.55), V(x * 1.06, top + 0.2, 0.55), 0.012);
      for (const z of [-0.55, 0.55]) tube(V(x * 1.06, top, z), V(x * 1.06, top + 0.2, z), 0.012);
      for (const z of [-0.75, 0.75]) {
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12), seatBlack);
        wh.rotation.z = Math.PI / 2;
        wh.position.set(x, FLOOR + 0.06, z);
        cot.add(wh);
      }
    }
    for (const z of [-0.98, 0.98]) tube(V(-0.29, top, z), V(0.29, top, z));
    for (const z of [-0.75, 0.75]) tube(V(-0.29, base, z), V(0.29, base, z));
    // the mattress, the head section raised a little
    const mat = soft(0.56, 0.1, 1.45, 0.04, seatBlack);
    mat.position.set(0, top + 0.07, 0.25);
    cot.add(mat);
    const head = soft(0.56, 0.1, 0.55, 0.04, seatBlack);
    head.position.set(0, top + 0.13, -0.72);
    head.rotation.x = 0.22;
    cot.add(head);
    // straps across chest, hips and legs, buckles undone on one
    for (const [z, open] of [
      [-0.35, true],
      [0.15, false],
      [0.7, false],
    ] as const) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(open ? 0.3 : 0.6, 0.012, 0.06), seatBlack);
      st.position.set(open ? -0.16 : 0, top + 0.13, z);
      cot.add(st);
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.07), chrome);
      buckle.position.set(open ? -0.02 : 0.05, top + 0.135, z);
      cot.add(buckle);
      if (open) {
        const hang = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.3, 0.06), seatBlack);
        hang.position.set(0.3, top - 0.04, z);
        cot.add(hang);
      }
    }
    // a grey blanket, thrown off toward the foot
    const bl = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.8, 10, 10), std(0x6f767d, { roughness: 1, side: THREE.DoubleSide }));
    const bp = bl.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bp.count; i++) bp.setZ(i, Math.sin(bp.getY(i) * 9) * 0.03 + Math.cos(bp.getX(i) * 7) * 0.02);
    bl.geometry.computeVertexNormals();
    bl.rotation.set(-Math.PI / 2, 0, 0.3);
    bl.position.set(0.08, top + 0.15, 0.7);
    cot.add(bl);
    add(cot, -0.55, 0, -0.6);
  }
  // the attendant seat at the head of the stretcher, facing back
  {
    const seat = new THREE.Group();
    const base = soft(0.48, 0.1, 0.46, 0.04, seatBlack);
    base.position.y = FLOOR + 0.52;
    seat.add(base);
    const back = soft(0.48, 0.62, 0.1, 0.05, seatBlack);
    back.position.set(0, FLOOR + 0.92, -0.22);
    seat.add(back);
    for (const s of [-1, 1]) {
      const bol = soft(0.07, 0.52, 0.12, 0.03, seatBlue);
      bol.position.set(s * 0.25, FLOOR + 0.9, -0.2);
      seat.add(bol);
    }
    const headR = soft(0.3, 0.2, 0.09, 0.04, seatBlack);
    headR.position.set(0, FLOOR + 1.36, -0.22);
    seat.add(headR);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.46, 10), std(0x3a3d40, { metalness: 0.6, roughness: 0.4 }));
    ped.position.y = FLOOR + 0.24;
    seat.add(ped);
    add(seat, -0.55, 0, -2.85);
    // the gas panel on the wall beside it: oxygen and suction outlets
    add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.3, 0.42), white), -IN + 0.02, FLOOR + 1.35, -2.1);
    for (const [z, c] of [
      [-2.22, 0xf2f2f2],
      [-2.08, 0x2a8a3a],
      [-1.96, 0xf0c419],
    ] as const) {
      const o = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12), std(c, { roughness: 0.4 }));
      o.rotation.z = Math.PI / 2;
      add(o, -IN + 0.045, FLOOR + 1.35, z);
    }
  }
  // the right wall: a low cabinet run with a counter, the spine board above it, a bench aft
  {
    const xr = IN - 0.18;
    add(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.74, 2.45), white), xr, FLOOR + 0.37, -1.9);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.03, 2.5), std(0x45494d, { roughness: 0.5 })), xr - 0.01, FLOOR + 0.76, -1.9);
    for (const z of [-2.75, -2.15, -1.55, -0.95]) {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.6, 0.56), std(0xf4f6f6, { roughness: 0.4 })), xr - 0.185, FLOOR + 0.42, z);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.16), blueTrim), xr - 0.195, FLOOR + 0.62, z);
    }
    add(new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.06, 2.45), blueTrim), xr - 0.185, FLOOR + 0.05, -1.9);
    // on the counter: a sharps box, a box of gloves knocked over
    add(soft(0.12, 0.2, 0.16, 0.02, std(0xd8241a, { roughness: 0.5 })), xr - 0.02, FLOOR + 0.88, -2.7);
    add(soft(0.12, 0.12, 0.24, 0.015, std(0x3a6ad8, { roughness: 0.6 })), xr - 0.05, FLOOR + 0.84, -2.3).rotation.set(1.4, 0.3, 0);
    // the spine board, strapped flat to the wall
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 1.8), [blueTrim, std(0xffffff, { map: boardTex(), roughness: 0.45 }), blueTrim, blueTrim, blueTrim, blueTrim]);
    add(board, IN - 0.03, FLOOR + 1.5, -1.95);
    for (const z of [-2.5, -1.4]) add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.05), seatBlack), IN - 0.05, FLOOR + 1.5, z);
    // the bench, black with blue piping, and its backrest
    add(soft(0.46, 0.12, 1.75, 0.04, seatBlack), IN - 0.25, FLOOR + 0.46, 0.45);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 1.7), white), IN - 0.25, FLOOR + 0.2, 0.45);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.04, 1.72), seatBlue), IN - 0.48, FLOOR + 0.5, 0.45);
    add(soft(0.09, 0.5, 1.6, 0.04, seatBlack), IN - 0.05, FLOOR + 0.85, 0.45);
  }
  // heart monitor on its bracket above the bench (the world flickers it)
  const monitor = std(0x001a08, { emissive: 0x19ff6a, emissiveIntensity: 1.2 });
  add(soft(0.08, 0.5, 0.6, 0.02, std(0x222222)), 1.08, FLOOR + 1.4, 1.0);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.38, 0.48), monitor), 1.03, FLOOR + 1.4, 1.0);
  // thrown loose: the oxygen bottle, the kit bag, an IV bag, papers, a dangling strap
  {
    const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.62, 6, 14), std(0x2c7a3f, { metalness: 0.3, roughness: 0.35, envMap: env }));
    tank.rotation.set(0, 0.5, 1.5);
    add(tank, 0.35, FLOOR + 0.15, 2.3);
    add(soft(0.5, 0.26, 0.32, 0.06, std(0xb3241f, { roughness: 0.6 })), 0.3, FLOOR + 0.17, 1.2).rotation.y = 0.5;
    add(soft(0.14, 0.03, 0.2, 0.012, new THREE.MeshStandardMaterial({ color: 0xe8f0f4, roughness: 0.1, transparent: true, opacity: 0.6 })), -0.2, FLOOR + 0.06, 1.9).rotation.y = 0.8;
    const paper = std(0xf0eee6, { roughness: 0.9, side: THREE.DoubleSide });
    const R = rng(3);
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.297), paper);
      p.rotation.set(-Math.PI / 2, 0, R() * 3);
      add(p, -0.3 + R() * 0.9, FLOOR + 0.045 + i * 0.001, 0.4 + R() * 2.2);
    }
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 0.012), seatBlack);
    strap.rotation.x = 0.15;
    add(strap, -0.42, CEIL - 0.42, 1.3);
  }

  // fire axe on the wall bracket
  const axe = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.95, 10), std(0xb52b20, { roughness: 0.4 }));
  axe.add(handle);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.28), std(0xc9ccd2, { metalness: 0.85, roughness: 0.3, envMap: env }));
  blade.position.set(0, 0.38, 0.13);
  axe.add(blade);
  axe.position.set(-1.2, 1.7, 1.6);
  axe.rotation.y = Math.PI / 2;
  g.add(axe);
  for (const y of [-0.3, 0.25]) add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.08), chrome), -1.27, 1.7 + y, 1.6);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffcc66, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.setScalar(1.1);
  axe.add(glow);

  // rear doors (hinged): chevrons and band outside; white, blue window frames, yellow handles inside
  const inDoor = grime(std(0xe8ebec, { roughness: 0.55 }), { k: 0.5 });
  const mkDoor = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set((W / 2) * side, FLOOR, L / 2);
    const outMat = grime(std(0xffffff, { map: rearDoorTex(side), roughness: 0.45, envMap: env, envMapIntensity: 0.5 }));
    const geo = new THREE.BoxGeometry(W / 2 - 0.02, H, 0.08);
    const door = new THREE.Mesh(geo, [paint, paint, paint, paint, outMat, inDoor]);
    door.position.set((-W / 4) * side, H / 2, 0);
    door.castShadow = door.receiveShadow = true;
    pivot.add(door);
    const wx = (-W / 4) * side;
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), glass);
    win.position.set(wx, 1.6, 0.045);
    pivot.add(win);
    if (side > 0) {
      const cr = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshStandardMaterial({ map: crackTex(0.6, 0.35, 21), transparent: true, depthWrite: false, roughness: 0.25 }));
      cr.position.set(wx, 1.6, 0.048);
      pivot.add(cr);
    }
    // inside: the window, its blue frame, the yellow handle
    const winIn = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), glass);
    winIn.position.set(wx, 1.6, -0.045);
    winIn.rotation.y = Math.PI;
    pivot.add(winIn);
    for (const [w, h, x, y] of [
      [0.72, 0.05, 0, 0.335],
      [0.72, 0.05, 0, -0.335],
      [0.05, 0.72, 0.335, 0],
      [0.05, 0.72, -0.335, 0],
    ]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.02), blueTrim);
      f.position.set(wx + x, 1.6 + y, -0.05);
      pivot.add(f);
    }
    const yh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.04), yellow);
    yh.position.set(-0.14 * side, 1.15, -0.07);
    pivot.add(yh);
    const handleOut = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.04), black);
    handleOut.position.set(-0.14 * side, 1.15, 0.06);
    pivot.add(handleOut);
    for (const y of [0.35, H / 2, H - 0.35]) {
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.05), black);
      hinge.position.set(0.0, y, 0.045);
      pivot.add(hinge);
    }
    g.add(pivot);
    return pivot;
  };
  const doorL = mkDoor(-1);
  const doorR = mkDoor(1);

  // the red emergency lamp: all the light there is in here
  const light = new THREE.PointLight(0xff3030, 3.2, 7, 1.6);
  light.position.set(0, 2.5, 0.5);
  g.add(light);

  bake(g, statics);
  return { group: g, doorL, doorR, light, monitor, axe, roofLights, wheels };
}

/** Merge everything that never moves into one mesh per material: a few dozen
 *  draw calls instead of a few hundred (it matters on phones). */
function bake(g: THREE.Group, statics: THREE.Object3D[]) {
  g.updateMatrixWorld(true);
  const inv = g.matrixWorld.clone().invert();
  const byMat = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; uv: boolean }>();
  for (const o of statics) {
    o.updateMatrixWorld(true);
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return;
      if (Array.isArray(m.material)) {
        // multi-material: leave it as it is, in place
        const keep = m.clone();
        inv.clone().multiply(m.matrixWorld).decompose(keep.position, keep.quaternion, keep.scale);
        keep.castShadow = keep.receiveShadow = true;
        g.add(keep);
        return;
      }
      const mat = m.material as THREE.MeshStandardMaterial;
      const uv = !!(mat.map || mat.emissiveMap);
      let geo = m.geometry.clone();
      geo = geo.index ? geo.toNonIndexed() : geo;
      for (const k of Object.keys(geo.attributes)) if (k !== "position" && k !== "normal" && !(uv && k === "uv")) geo.deleteAttribute(k);
      if (!geo.attributes.normal) geo.computeVertexNormals();
      geo.clearGroups();
      geo.applyMatrix4(inv.clone().multiply(m.matrixWorld));
      const e = byMat.get(mat) ?? { geos: [], uv };
      e.geos.push(geo);
      byMat.set(mat, e);
    });
    g.remove(o);
  }
  for (const [mat, { geos }] of byMat) {
    const merged = mergeGeometries(geos);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    const see = !(mat.transparent || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial);
    mesh.castShadow = see;
    mesh.receiveShadow = true;
    g.add(mesh);
  }
}
