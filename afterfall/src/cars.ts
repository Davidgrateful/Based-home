// Cars built the way a car is drawn: a lofted body, not an extruded side
// view. Each type keeps its real measurements (length, height, width,
// wheelbase, overhangs) and its side profile; this file gives it the rest:
//
// - plan shape: from above, a car is a rounded rectangle, not a box; the
//   corners are taken in hard enough to hide the overhangs (a superellipse);
// - section: the sides bulge out at the door's waist and tuck in under the
//   sill, then roll over the shoulder onto a slightly crowned hood and roof;
// - tumblehome: the glass leans in toward the roof, narrower up top than at
//   the belt line;
// - wheel arches cut up into the body over each axle, dark wheel wells;
// - glass, black plastic and the painted panels told apart per face, so the
//   windows, pillars, rocker trim and grille sit where they do on a real car;
// - tyres with a rounded shoulder, alloy rims, number plates, lamp clusters,
//   door seams and handles;
// - clearcoat paint under a layer of road dust that is heaviest low down and
//   on the flat tops, different on every car.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Q_LOW } from "./quality";

export interface CarShape {
  name: string;
  len: number;
  h: number;
  w: number;
  wheel: number;
  wb: number;
  fo: number;
  body: [number, number][];
  glass: [number, number][];
  roof: [number, number, number];
  bed?: [number, number, number];
}

/** Surface kinds, per face: painted panel, glass, black plastic trim,
 *  underside / wheel well. */
const PAINT = 0;
const GLASS = 1;
const TRIM = 2;
const UNDER = 3;

/** Height of a polyline at x (points in any order; clamped at the ends). */
function lineY(pts: [number, number][], x: number) {
  const s = [...pts].sort((a, b) => a[0] - b[0]);
  if (x <= s[0][0]) return s[0][1];
  for (let i = 1; i < s.length; i++) {
    if (x <= s[i][0]) {
      const [x0, y0] = s[i - 1];
      const [x1, y1] = s[i];
      // two points at one x (a vertical edge): the higher one
      if (x1 - x0 < 1e-6) return Math.max(y0, y1);
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return s[s.length - 1][1];
}

/** Half-width of the body in plan at x: a superellipse, so the nose and tail
 *  read as flat-faced with rounded corners. */
function planW(T: CarShape, x: number) {
  const xn = Math.min(1, Math.abs(x) / (T.len / 2));
  return (T.w / 2) * Math.pow(Math.max(0, 1 - Math.pow(xn, 5)), 1 / 5);
}

/** A loft: rings of points at stations along x, joined into faces; kinds per
 *  face from `kind(stationIndex, segIndex)`. Smooth normals, then flattened so
 *  every face carries its own kind. */
function loft(xs: number[], ring: (x: number) => [number, number][], kind: (x: number, seg: number, zMid: number) => number) {
  const rings = xs.map((x) => ring(x));
  const n = rings[0].length;
  const pos: number[] = [];
  for (let i = 0; i < xs.length; i++) for (const [y, z] of rings[i]) pos.push(xs[i], y, z);
  const idx: number[] = [];
  const faceKind: number[] = [];
  for (let i = 0; i < xs.length - 1; i++)
    for (let j = 0; j < n; j++) {
      const j2 = (j + 1) % n;
      const a = i * n + j;
      const b = i * n + j2;
      const c = (i + 1) * n + j;
      const d = (i + 1) * n + j2;
      const zMid = (rings[i][j][1] + rings[i][j2][1]) / 2;
      const k = kind((xs[i] + xs[i + 1]) / 2, j, zMid);
      idx.push(a, c, b, b, c, d);
      faceKind.push(k, k);
    }
  let g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g = g.toNonIndexed();
  const kinds = new Float32Array(g.attributes.position.count);
  for (let f = 0; f < faceKind.length; f++) kinds.fill(faceKind[f], f * 3, f * 3 + 3);
  g.setAttribute("aKind", new THREE.BufferAttribute(kinds, 1));
  return g;
}

/** Stations: dense at the ends (where the plan curves) and over the arches. */
function stations(x0: number, x1: number, n: number, extra: number[] = []) {
  const xs: number[] = [];
  for (let i = 0; i < n; i++) {
    const u = -1 + (2 * i) / (n - 1);
    xs.push((x0 + x1) / 2 + ((x1 - x0) / 2) * Math.sin((Math.PI / 2) * u));
  }
  for (const e of extra) if (e > x0 && e < x1) xs.push(e);
  xs.sort((a, b) => a - b);
  return xs.filter((x, i) => i === 0 || x - xs[i - 1] > 0.004);
}

function withKind(g: THREE.BufferGeometry, k: number) {
  const ng = g.index ? g.toNonIndexed() : g;
  ng.setAttribute("aKind", new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count).fill(k), 1));
  for (const name of Object.keys(ng.attributes)) if (!["position", "normal", "aKind"].includes(name)) ng.deleteAttribute(name);
  return ng;
}

export interface CarGeo {
  /** everything painted, glazed or trimmed: one mesh, kinds per face */
  shell: THREE.BufferGeometry;
  /** a wheel at the origin, axle along z, outer face toward +z */
  tyre: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
  /** wheel centres (x, z) in the car's frame; the car's origin is on the
   *  ground under the middle of the footprint, nose toward +x */
  wheels: [number, number][];
  /** lamp boxes, front and back, for their own glowing materials */
  head: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  plate: THREE.BufferGeometry;
}

const cache = new Map<string, CarGeo>();

export function carGeometry(T: CarShape): CarGeo {
  const hit = cache.get(T.name);
  if (hit) return hit;
  const L2 = T.len / 2;
  const top = T.body.slice(2);
  const sill = T.body[0][1] * 0.86;
  const axF = L2 - T.fo;
  const axR = axF - T.wb;
  const ra = T.wheel + 0.075; // the arch clears the tyre by a few centimetres
  const crown = 0.03;
  const N = Q_LOW ? 30 : 60;
  const archX: number[] = [];
  for (const ax of [axF, axR]) for (let k = -6; k <= 6; k++) archX.push(ax + (k / 6) * ra);
  // the bed of a pickup: the body drops to the bed floor between the rails
  const bedFloor = T.bed ? T.bed[2] - 0.38 : 0;
  const inBed = (x: number) => !!T.bed && x > T.bed[0] + 0.06 && x < T.bed[1] - 0.04;
  const bodyTop = (x: number) => (inBed(x) ? bedFloor : lineY(top, x));
  const bodyXs = stations(-L2, L2, N, [...archX, ...(T.bed ? [T.bed[0] + 0.06, T.bed[0] + 0.07, T.bed[1] - 0.04, T.bed[1] - 0.03] : [])]);
  const bottom = (x: number, y1: number) => {
    let y0 = sill;
    for (const ax of [axF, axR]) {
      const d = x - ax;
      if (Math.abs(d) < ra) y0 = Math.max(y0, T.wheel + Math.sqrt(ra * ra - d * d));
    }
    return Math.min(y0, y1 - 0.14);
  };
  // the body: half a section from the bottom centre up and over to the top
  // centre, mirrored for the other side
  const half = (x: number): [number, number][] => {
    const y1 = bodyTop(x);
    const y0 = bottom(x, y1);
    const h = y1 - y0;
    const W = planW(T, x);
    return [
      [y0, 0],
      [y0, 0.8 * W],
      [y0 + 0.1 * h, 0.95 * W],
      [y0 + 0.3 * h, 0.99 * W],
      [y0 + 0.5 * h, 1.0 * W],
      [y0 + 0.78 * h, 0.985 * W],
      [y1 - 0.035, 0.945 * W],
      [y1 - 0.006, 0.87 * W],
      [y1 + crown * 0.6, 0.45 * W],
      [y1 + crown, 0],
    ];
  };
  const ringOf = (h: [number, number][]) => {
    const r: [number, number][] = [];
    for (let i = h.length - 1; i >= 1; i--) r.push([h[i][0], -h[i][1]]);
    r.push(h[0]);
    for (let i = 1; i < h.length - 1; i++) r.push(h[i]);
    return r;
  };
  // ring index -> section segment: 0..8 down the -z side, 9..16 up the +z side
  const segOf = (j: number, n: number) => {
    const m = (n + 2) / 2; // points per half section (10)
    return j < m - 1 ? m - 2 - j : j - (m - 1);
  };
  const body = loft(bodyXs, (x) => ringOf(half(x)), (x, j, z) => {
    const seg = segOf(j, 18);
    if (seg <= 1) return UNDER; // the floor and the turn up into the sill
    // black rocker trim along the sill, but not up round the arches (painted there)
    if (seg === 2) return bottom(x, bodyTop(x)) > sill + 0.01 ? PAINT : TRIM;
    // the grille and lower intake across the nose; a diffuser at the back
    if (x > L2 - 0.12 && (seg === 3 || seg === 4) && Math.abs(z) < 0.6 * planW(T, L2 - 0.4)) return TRIM;
    if (x < -L2 + 0.1 && seg === 3) return TRIM;
    // inside the bed of a pickup
    if (inBed(x) && seg >= 7) return UNDER;
    return PAINT;
  });

  // the greenhouse: glass from the belt line to the roof, leaning in
  const gl = [...T.glass].sort((a, b) => a[0] - b[0]);
  const gx0 = gl[0][0];
  const gx1 = gl[gl.length - 1][0];
  const [rx0, rx1] = [T.roof[0], T.roof[1]];
  // where the windscreen and rear glass meet the roof
  const front = T.glass[1][0];
  const rear = T.glass[2][0];
  const xB = rx0 + (rx1 - rx0) * (T.name === "pickup" ? 0.5 : 0.55);
  const ghXs = stations(gx0, gx1, Q_LOW ? 16 : 30, [front, rear, xB - 0.05, xB + 0.05, front - 0.12, rear + 0.14]);
  const ghHalf = (x: number): [number, number][] => {
    const yb = bodyTop(x) - 0.02;
    const yt = Math.max(yb + 0.01, lineY(T.glass, x));
    const W = planW(T, x);
    const hgt = yt - yb;
    return [
      [yb, 0.87 * W],
      [yb + 0.55 * hgt, 0.8 * W],
      [yt - 0.05 * Math.min(1, hgt / 0.2), 0.72 * W],
      [yt - 0.008, 0.62 * W],
      [yt + 0.006, 0.32 * W],
      [yt + 0.012, 0],
    ];
  };
  const house = loft(ghXs, (x) => ringOf(ghHalf(x)), (x, j) => {
    const seg = segOf(j, 10);
    if (seg <= 1) {
      // the side windows, between the A pillar and the C pillar, split by the B pillar
      if (Math.abs(x - xB) < 0.05) return TRIM;
      if (x > front - 0.12 || x < rear + 0.14) return PAINT;
      return GLASS;
    }
    if (seg === 2) return PAINT; // the roof rail, running down the pillars
    // the top: windscreen, roof panel, rear window
    if (x > front || x < rear) return GLASS;
    return x > rx0 - 0.02 && x < rx1 + 0.02 ? PAINT : GLASS;
  });

  // the small parts: mirrors, handles, a pickup's bed rails and tailgate
  const parts: THREE.BufferGeometry[] = [];
  const belt = lineY(top, front);
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, k: number) => parts.push(withKind(new THREE.BoxGeometry(w, h, d).translate(x, y, z), k));
  for (const s of [-1, 1]) {
    // the door mirrors, at the foot of the A pillar
    const mx = gx1 - 0.08;
    const mz = planW(T, mx) * 0.88;
    box(0.2, 0.11, 0.17, mx, belt + 0.07, s * (mz + 0.1), PAINT);
    box(0.07, 0.05, 0.1, mx + 0.02, belt + 0.03, s * (mz + 0.01), TRIM);
    // door handles, just under the belt line
    for (const hx of [xB + 0.34, xB - 0.62]) if (hx < axF - ra && hx > axR + ra * 0.6) box(0.17, 0.035, 0.03, hx, belt - 0.11, s * planW(T, hx) * 1.0, TRIM);
  }
  if (T.bed) {
    const [b0, b1, by] = T.bed;
    const bw = planW(T, (b0 + b1) / 2);
    for (const s of [-1, 1]) box(b1 - b0, by - bedFloor, 0.08, (b0 + b1) / 2, (by + bedFloor) / 2, s * (bw * 0.95 - 0.04), PAINT);
    box(0.08, by - bedFloor + 0.02, bw * 1.85, b0 + 0.04, (by + bedFloor) / 2, 0, PAINT);
    box(0.06, by - bedFloor + 0.05, bw * 1.85, b1 - 0.02, (by + bedFloor) / 2, 0, PAINT);
  }
  // the bumpers' black lower lips
  box(0.1, 0.07, planW(T, L2 - 0.15) * 1.7, L2 - 0.12, sill + 0.03, 0, TRIM);
  box(0.1, 0.07, planW(T, -L2 + 0.15) * 1.7, -L2 + 0.12, sill + 0.03, 0, TRIM);

  const shell = mergeGeometries([body, house, ...parts])!;

  // the wheel: tyre with a rounded shoulder, an alloy rim
  const R = T.wheel;
  const tw = R > 0.36 ? 0.27 : 0.22;
  const prof = [
    [0.66, -0.5],
    [0.9, -0.5],
    [0.975, -0.43],
    [1.0, -0.3],
    [1.0, 0.3],
    [0.975, 0.43],
    [0.9, 0.5],
    [0.66, 0.5],
  ].map(([r, y]) => new THREE.Vector2(r * R, y * tw));
  const tyre = new THREE.LatheGeometry(prof, Q_LOW ? 12 : 22).rotateX(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(0.66 * R, 0.62 * R, tw * 0.86, Q_LOW ? 12 : 22, 1).rotateX(Math.PI / 2).translate(0, 0, -0.01);
  const wz = T.w / 2 - tw / 2 - 0.035;
  const wheels: [number, number][] = [
    [axF, wz],
    [axF, -wz],
    [axR, wz],
    [axR, -wz],
  ];

  // lamps: clusters wrapped round the front corners, a bar across the back
  const yF = lineY(top, L2 - 0.05);
  const yR = lineY(top, -L2 + 0.05);
  const hz = planW(T, L2 - 0.08) * 0.62;
  const head = mergeGeometries([-1, 1].map((s) => new THREE.BoxGeometry(0.16, 0.1, 0.34).rotateY(s * 0.32).translate(L2 - 0.07, yF - 0.09, s * hz)))!;
  const tz = planW(T, -L2 + 0.08) * 0.58;
  const tail = mergeGeometries([-1, 1].map((s) => new THREE.BoxGeometry(0.1, 0.13, 0.34).rotateY(-s * 0.25).translate(-L2 + 0.075, yR - 0.13, s * tz)))!;
  const plate = mergeGeometries([
    // a US plate: 12 by 6 inches
    new THREE.PlaneGeometry(0.305, 0.152).rotateY(Math.PI / 2).translate(L2 + 0.012, sill + 0.17, 0),
    new THREE.PlaneGeometry(0.305, 0.152).rotateY(-Math.PI / 2).translate(-L2 - 0.012, Math.max(sill + 0.24, yR - 0.34), 0),
  ])!;
  const out = { shell, tyre, rim, wheels, head, tail, plate };
  cache.set(T.name, out);
  return out;
}

// ---------------------------------------------------------------- materials

const dustU = { uDust: { value: 0.55 } };
/** How dusty the abandoned cars are (0 washed, 1 a season on the road). */
export const CAR_DUST = dustU.uDust;

/** The paint: a metallic base under clearcoat, with glass, trim and the
 *  underside picked out by face, and dust settled on it. Instance colours
 *  give each car its paint. */
export function carPaint(burntAll = false) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.38, metalness: 0.45, clearcoat: burntAll ? 0 : 0.85, clearcoatRoughness: 0.22 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uDust = dustU.uDust;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aKind;\nvarying float vKind;\nvarying vec3 vLP;\nvarying vec3 vON;\nvarying float vSeed;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vKind = aKind; vLP = position; vON = normal;
        vSeed = 0.0;
        #ifdef USE_INSTANCING
          vSeed = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.291);
        #endif`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uDust;
        varying float vKind; varying vec3 vLP; varying vec3 vON; varying float vSeed;
        float cH(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float cN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(cH(i), cH(i + vec3(1,0,0)), f.x), mix(cH(i + vec3(0,1,0)), cH(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(cH(i + vec3(0,0,1)), cH(i + vec3(1,0,1)), f.x), mix(cH(i + vec3(0,1,1)), cH(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float kP, kG, kT, kU, cDust;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        kP = 1.0 - step(0.5, vKind);
        kG = step(0.5, vKind) * (1.0 - step(1.5, vKind));
        kT = step(1.5, vKind) * (1.0 - step(2.5, vKind));
        kU = step(2.5, vKind);
        diffuseColor.rgb = diffuseColor.rgb * kP + vec3(0.016, 0.019, 0.022) * kG + vec3(0.03) * kT + vec3(0.012, 0.011, 0.01) * kU;
        // road dust: thrown up low down, settled on the flat tops; streaked by rain down the sides
        float low = 1.0 - smoothstep(0.12, 0.8, vLP.y);
        float tops = smoothstep(0.55, 0.92, normalize(vON).y);
        float n = cN(vLP * vec3(2.2, 5.0, 2.2) + vSeed * 40.0) * 0.6 + cN(vLP * 11.0 + 3.0) * 0.4;
        float streak = cN(vec3(vLP.x * 9.0, vLP.y * 0.8, vLP.z * 9.0) + vSeed * 17.0);
        cDust = clamp(uDust * (0.45 + 0.9 * vSeed) * (low * 0.85 + tops * 0.7 + 0.12) * (0.55 + 0.9 * n) * (0.75 + 0.5 * streak), 0.0, 0.9);
        cDust *= (1.0 - kU) * (1.0 - 0.45 * kG);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.33, 0.28), cDust);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = roughnessFactor * kP + 0.06 * kG + 0.62 * kT + 0.95 * kU;
        roughnessFactor = mix(roughnessFactor, 0.92, cDust);`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor *= kP * (1.0 - cDust);`,
      )
      .replace(
        "#include <lights_physical_fragment>",
        `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= (kP + 0.25 * kG) * (1.0 - cDust * 0.9);
        #endif`,
      );
  };
  m.customProgramCacheKey = () => "carpaint";
  return m;
}

/** Five-spoke alloy, a little dull with brake dust. */
let rimTex: THREE.Texture | null = null;
function rimTexture() {
  if (rimTex) return rimTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#8d9094";
  g.fillRect(0, 0, 128, 128);
  // the spaces between the spokes, dark, with the brake behind
  g.fillStyle = "#1b1c1e";
  for (let i = 0; i < 5; i++) {
    const a0 = (i / 5) * Math.PI * 2 + 0.28;
    const a1 = a0 + Math.PI * 2 / 5 - 0.56;
    g.beginPath();
    g.arc(64, 64, 52, a0, a1);
    g.arc(64, 64, 20, a1 - 0.1, a0 + 0.1, true);
    g.closePath();
    g.fill();
  }
  // the hub and lug nuts
  g.fillStyle = "#5c5f63";
  g.beginPath();
  g.arc(64, 64, 13, 0, 7);
  g.fill();
  g.fillStyle = "#2a2b2d";
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    g.beginPath();
    g.arc(64 + Math.cos(a) * 9, 64 + Math.sin(a) * 9, 1.8, 0, 7);
    g.fill();
  }
  // a rim of grime round the edge
  const gr = g.createRadialGradient(64, 64, 44, 64, 64, 64);
  gr.addColorStop(0, "rgba(60,50,40,0)");
  gr.addColorStop(1, "rgba(60,50,40,0.55)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  rimTex = new THREE.CanvasTexture(c);
  rimTex.colorSpace = THREE.SRGBColorSpace;
  return rimTex;
}

export const carMats = {
  tyre: () => new THREE.MeshStandardMaterial({ color: 0x1a1a1b, roughness: 0.93 }),
  rim: () => new THREE.MeshStandardMaterial({ map: rimTexture(), metalness: 0.7, roughness: 0.42 }),
  head: () => new THREE.MeshPhysicalMaterial({ color: 0xcfd2d0, roughness: 0.08, metalness: 0.3, clearcoat: 1, emissive: 0x16160f }),
  tail: () => new THREE.MeshPhysicalMaterial({ color: 0x6a0c0a, roughness: 0.12, clearcoat: 1, emissive: 0x1a0302 }),
  plate: () => new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.55 }),
};

/** A generic plate: pale, a dark border, a row of characters too small to read at a distance. */
let plateTex: THREE.Texture | null = null;
function plateTexture() {
  if (plateTex) return plateTex;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#d6d4cc";
  g.fillRect(0, 0, 128, 64);
  g.strokeStyle = "#2a3448";
  g.lineWidth = 3;
  g.strokeRect(2, 2, 124, 60);
  g.fillStyle = "#24304a";
  g.font = "bold 9px 'Arial Narrow', sans-serif";
  g.textAlign = "center";
  g.fillText("MERIDIAN COUNTY", 64, 15);
  g.font = "bold 28px 'Arial Narrow', sans-serif";
  g.fillText("4KR 719", 64, 47);
  // road grime over it
  const gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, "rgba(70,60,50,0.05)");
  gr.addColorStop(1, "rgba(70,60,50,0.4)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 64);
  plateTex = new THREE.CanvasTexture(c);
  plateTex.colorSpace = THREE.SRGBColorSpace;
  return plateTex;
}

/** Pitch, roll and height that put all four wheels on the ground at once
 *  (the car's footprint fitted to the ground under its wheels). */
export function seatOnGround(T: CarShape, x: number, z: number, yaw: number, ground: (x: number, z: number) => number) {
  const axF = T.len / 2 - T.fo;
  const axR = axF - T.wb;
  const tz = T.w / 2 - 0.15;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  // car frame (nose +x, left +z) to world, three.js yaw about +y
  const at = (lx: number, lz: number) => ground(x + lx * c + lz * s, z - lx * s + lz * c);
  const fl = at(axF, tz);
  const fr = at(axF, -tz);
  const rl = at(axR, tz);
  const rr = at(axR, -tz);
  const pitch = Math.atan2((fl + fr) / 2 - (rl + rr) / 2, T.wb); // nose up: positive
  const roll = Math.atan2((fl + rl) / 2 - (fr + rr) / 2, 2 * tz); // left side up: positive
  // the middle of the footprint at the average; the highest wheel decides
  // if the ground under the car is a hump (so no wheel ends up buried)
  const mid = (fl + fr + rl + rr) / 4;
  const cxOff = (axF + axR) / 2; // the footprint's middle is not the car's
  const y = mid - Math.sin(pitch) * cxOff;
  return { y, pitch, roll };
}
