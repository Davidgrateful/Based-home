// A light twin-engine medevac helicopter, after the Airbus H135 / EC135:
// 12.26 m long with the rotor turning, a 10.4 m four-blade main rotor, a
// 10-blade Fenestron in the tail, a pod cabin about 1.6 m wide on tube skids.
// (Airbus H135 technical information; Aviation Week aircraft overview.)
//
// The body is one lofted surface, nose to tail: superellipse sections,
// rounder at the nose, squarer through the cabin, the belly sweeping up into
// the boom, so there are no seams between pod and boom. The livery (red belly,
// cheatline, windows, door lines, titles, tail number) is painted onto it.
//
// Local frame: +x is the nose, +y up, +z the right-hand side; origin near the
// middle of the cabin, the skids' bottoms at y = -1.3.

import * as THREE from "three";
import { Q_HIGH } from "./quality";

export interface HeliOpts {
  /** big titles on the sides */
  title?: string;
  /** on the boom */
  reg?: string;
  /** belly and cheatline colour */
  stripe?: string;
  /** soot, cracked glass, scrapes */
  wrecked?: boolean;
}

interface Sec {
  x: number;
  hw: number; // half width
  top: number;
  bot: number;
  n: number; // superellipse exponent: 2 is round, higher is squarer
}

// The body, nose (x 3.15) to the end of the boom (x -7.55)
const BODY: Sec[] = [
  { x: 3.18, hw: 0.04, top: -0.02, bot: -0.12, n: 2 },
  { x: 3.1, hw: 0.3, top: 0.12, bot: -0.36, n: 2.1 },
  { x: 2.9, hw: 0.52, top: 0.36, bot: -0.56, n: 2.3 },
  { x: 2.55, hw: 0.7, top: 0.62, bot: -0.68, n: 2.6 },
  { x: 2.0, hw: 0.79, top: 0.8, bot: -0.75, n: 3.0 },
  { x: 1.2, hw: 0.81, top: 0.87, bot: -0.77, n: 3.5 },
  { x: -0.6, hw: 0.81, top: 0.88, bot: -0.77, n: 3.5 },
  { x: -1.5, hw: 0.79, top: 0.86, bot: -0.72, n: 3.3 },
  { x: -2.05, hw: 0.72, top: 0.82, bot: -0.48, n: 3.0 },
  { x: -2.5, hw: 0.56, top: 0.78, bot: -0.12, n: 2.7 },
  { x: -2.9, hw: 0.38, top: 0.75, bot: 0.14, n: 2.3 },
  { x: -3.3, hw: 0.3, top: 0.73, bot: 0.2, n: 2.1 },
  { x: -5.2, hw: 0.22, top: 0.66, bot: 0.26, n: 2.0 },
  { x: -7.0, hw: 0.17, top: 0.62, bot: 0.3, n: 2.0 },
  { x: -7.4, hw: 0.15, top: 0.6, bot: 0.32, n: 2.0 },
  { x: -7.55, hw: 0.04, top: 0.5, bot: 0.42, n: 2.0 },
];
// The engine cowling: the hump behind the rotor mast over both engines
const COWL: Sec[] = [
  { x: 1.05, hw: 0.08, top: 0.88, bot: 0.6, n: 2 },
  { x: 0.85, hw: 0.42, top: 1.12, bot: 0.6, n: 2.6 },
  { x: 0.4, hw: 0.56, top: 1.32, bot: 0.6, n: 3.2 },
  { x: -1.4, hw: 0.58, top: 1.36, bot: 0.6, n: 3.4 },
  { x: -2.15, hw: 0.5, top: 1.22, bot: 0.6, n: 3.0 },
  { x: -2.6, hw: 0.3, top: 1.0, bot: 0.6, n: 2.4 },
  { x: -2.85, hw: 0.06, top: 0.82, bot: 0.66, n: 2 },
];

const RING = 40;

/** A lofted surface through superellipse sections. u runs along x (0 at the
 *  last section, 1 at the first), v round the section: 0 underneath, 0.25 the
 *  right side (+z), 0.5 the top, 0.75 the left. */
function loft(secs: Sec[]) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const x0 = secs[secs.length - 1].x;
  const x1 = secs[0].x;
  for (const s of secs) {
    const mid = (s.top + s.bot) / 2;
    const hh = (s.top - s.bot) / 2;
    for (let j = 0; j <= RING; j++) {
      const v = j / RING;
      const th = v * Math.PI * 2 - Math.PI / 2; // -90 deg: straight down
      const c = Math.cos(th);
      const si = Math.sin(th);
      const e = 2 / s.n;
      const z = s.hw * Math.sign(c) * Math.pow(Math.abs(c), e);
      const y = mid + hh * Math.sign(si) * Math.pow(Math.abs(si), e);
      pos.push(s.x, y, z);
      uv.push((s.x - x0) / (x1 - x0), v);
    }
  }
  const W = RING + 1;
  for (let i = 0; i < secs.length - 1; i++)
    for (let j = 0; j < RING; j++) {
      const a = i * W + j;
      const b = a + W;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Where a point of the body lies in the livery, for painting. */
function bodyU(x: number) {
  const x0 = BODY[BODY.length - 1].x;
  const x1 = BODY[0].x;
  return (x - x0) / (x1 - x0);
}

/** Round-the-body distance at x (m), for keeping painted text in proportion:
 *  the boom is far thinner than the cabin, so the same v covers less metal. */
function perimeter(x: number) {
  let i = 0;
  while (i < BODY.length - 2 && BODY[i + 1].x > x) i++;
  const a = BODY[i];
  const b = BODY[i + 1];
  const t = Math.min(1, Math.max(0, (a.x - x) / (a.x - b.x)));
  const hw = a.hw + (b.hw - a.hw) * t;
  const hh = (a.top - a.bot + (b.top - b.bot - (a.top - a.bot)) * t) / 2;
  // Ramanujan's ellipse perimeter, a little more for the squarer sections
  return Math.PI * (3 * (hw + hh) - Math.sqrt((3 * hw + hh) * (hw + 3 * hh))) * 1.06;
}

/** The livery and its roughness, painted onto the body's (u, v). */
function livery(o: HeliOpts) {
  const W = 2048;
  const H = 1024;
  const col = document.createElement("canvas");
  col.width = W;
  col.height = H;
  const rough = document.createElement("canvas");
  rough.width = W;
  rough.height = H;
  const g = col.getContext("2d")!;
  const r = rough.getContext("2d")!;
  // canvas y is flipped against v
  const X = (x: number) => bodyU(x) * W;
  const Y = (v: number) => (1 - v) * H;
  const stripe = o.stripe ?? "#b3241d";
  g.fillStyle = "#ecebe6";
  g.fillRect(0, 0, W, H);
  r.fillStyle = "rgb(0,92,0)"; // paint: fairly glossy
  r.fillRect(0, 0, W, H);
  // red belly: the lower third all round, and a cheatline above it
  g.fillStyle = stripe;
  g.fillRect(0, Y(0.17), W, Y(0) - Y(0.17));
  g.fillRect(0, Y(1), W, Y(0.83) - Y(1));
  for (const vc of [0.25, 0.75]) {
    const up = vc === 0.25 ? 1 : -1;
    g.fillRect(X(-3.3), Y(vc - up * 0.03) - (up > 0 ? 0 : 10), X(3.0) - X(-3.3), 10);
  }
  // window and door shapes on one side; v measured from that side's middle,
  // + upward (so the left side mirrors)
  const side = (vc: number, up: number, f: (rect: (xa: number, xb: number, va: number, vb: number, rad?: number) => void) => void) =>
    f((xa, xb, va, vb, rad = 18) => {
      const ya = Y(vc + up * va);
      const yb = Y(vc + up * vb);
      const y0 = Math.min(ya, yb);
      const h = Math.abs(yb - ya);
      for (const [ctx, fill] of [[g, "#1b2329"], [r, "rgb(0,18,0)"]] as const) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.roundRect(X(xa), y0, X(xb) - X(xa), h, rad);
        ctx.fill();
      }
    });
  for (const [vc, up] of [[0.25, 1], [0.75, -1]] as const) {
    side(vc, up, (rect) => {
      rect(1.55, 2.5, 0.02, 0.17, 26); // cockpit door window
      rect(-0.55, 1.05, 0.03, 0.16, 20); // sliding cabin door window
      rect(-1.6, -0.85, 0.04, 0.15, 16); // rear cabin window
      rect(2.35, 2.95, -0.13, -0.04, 18); // chin window, low in the nose
    });
    // door seams and the sliding door's rail
    g.strokeStyle = "rgba(40,40,40,0.55)";
    g.lineWidth = 3;
    g.strokeRect(X(1.35), Y(vc + up * 0.2), X(2.55) - X(1.35), (up > 0 ? 1 : -1) * (Y(vc - up * 0.12) - Y(vc + up * 0.2)));
    g.strokeRect(X(-0.75), Y(vc + up * 0.2), X(1.2) - X(-0.75), (up > 0 ? 1 : -1) * (Y(vc - up * 0.12) - Y(vc + up * 0.2)));
    g.fillStyle = "#444";
    g.fillRect(X(-1.9), Y(vc + up * 0.205) - 2, X(1.2) - X(-1.9), 4);
    // titles: upright on the right side; turned half round on the left, where
    // the surface's u and v both run the other way for someone looking at it
    const L = BODY[0].x - BODY[BODY.length - 1].x;
    const text = (s: string, x: number, v: number, px: number, color: string) => {
      g.save();
      g.translate(X(x), Y(vc + up * v));
      if (up < 0) g.rotate(Math.PI);
      // canvas pixels per metre run W/L along the body but H/perimeter round it
      g.scale(1, H / perimeter(x) / (W / L));
      g.fillStyle = color;
      g.font = `bold ${px}px Arial, Helvetica, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(s, 0, 0);
      g.restore();
    };
    text(o.title ?? "LIFELINE", 0.25, -0.065, 64, stripe);
    text(o.reg ?? "L-4", -5.2, 0.0, 46, "#1a1a1a");
    text("AIR MEDICAL", 2.0, -0.08, 22, stripe);
  }
  // the windscreen: one big curved pane each side of a centre post, over the nose
  for (const [va, vb] of [[0.29, 0.49], [0.51, 0.71]]) {
    for (const [ctx, fill] of [[g, "#1d262d"], [r, "rgb(0,14,0)"]] as const) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(X(2.15), Y(vb), X(3.08) - X(2.15), Y(va) - Y(vb), 30);
      ctx.fill();
    }
  }
  // panel lines on the boom and the cowling join, and a walkway scuff
  g.strokeStyle = "rgba(60,60,60,0.35)";
  g.lineWidth = 2;
  for (const x of [-3.3, -4.6, -6.1]) {
    g.beginPath();
    g.moveTo(X(x), 0);
    g.lineTo(X(x), H);
    g.stroke();
  }
  if (o.wrecked) {
    // soot from the engine bay down the boom, scrapes along the side it slid on,
    // and a star of cracks in the windscreen
    const soot = g.createLinearGradient(X(-3.2), 0, X(-6.5), 0);
    soot.addColorStop(0, "rgba(20,18,16,0.55)");
    soot.addColorStop(1, "rgba(20,18,16,0)");
    g.fillStyle = soot;
    g.fillRect(X(-6.5), Y(0.62), X(-3.2) - X(-6.5), Y(0.38) - Y(0.62));
    g.strokeStyle = "rgba(90,80,70,0.6)";
    for (let i = 0; i < 40; i++) {
      const x = -2 + Math.random() * 4.8;
      const v = 0.19 + Math.random() * 0.12;
      g.lineWidth = 1 + Math.random() * 2;
      g.beginPath();
      g.moveTo(X(x), Y(v));
      g.lineTo(X(x - 0.3 - Math.random() * 0.6), Y(v + (Math.random() - 0.5) * 0.02));
      g.stroke();
    }
    g.strokeStyle = "rgba(220,225,230,0.7)";
    g.lineWidth = 2;
    const cx = X(2.7);
    const cy = Y(0.4);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const l = 30 + Math.random() * 110;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l * 0.7);
      g.stroke();
    }
  }
  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const rmap = new THREE.CanvasTexture(rough);
  rmap.anisotropy = 8;
  return { map, rmap };
}

/** A shaped tail fin around the Fenestron, extruded through its thickness. */
function finGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-6.9, 0.28);
  s.lineTo(-8.12, 0.12);
  s.quadraticCurveTo(-8.32, 0.5, -8.22, 1.05);
  s.lineTo(-8.62, 2.1);
  s.lineTo(-8.28, 2.14);
  s.lineTo(-7.42, 1.15);
  s.quadraticCurveTo(-7.05, 0.8, -6.9, 0.62);
  s.lineTo(-6.9, 0.28);
  const hole = new THREE.Path();
  hole.absarc(-7.62, 0.6, 0.42, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.34, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 3, curveSegments: 28 });
  g.translate(0, 0, -0.17);
  return g;
}

/** The whole helicopter. The rotor head and blades are in `mast`, which sits on
 *  the top of the cowling at (0.15, 1.36, 0). */
export function buildH135(o: HeliOpts = {}) {
  const group = new THREE.Group();
  const { map, rmap } = livery(o);
  // aircraft paint is a pigment base under a clear lacquer: two specular layers.
  // Desktop renders the clear coat (dull and scratched on a wreck); phones the base.
  const coat = (p: THREE.MeshStandardMaterialParameters) =>
    Q_HIGH ? new THREE.MeshPhysicalMaterial({ ...p, clearcoat: 1, clearcoatRoughness: o.wrecked ? 0.35 : 0.06 }) : new THREE.MeshStandardMaterial(p);
  const paint = coat({ map, roughnessMap: rmap, roughness: 1, metalness: 0 });
  const red = coat({ color: o.stripe ?? 0xb3241d, roughness: 0.4, metalness: 0 });
  const white = coat({ color: 0xecebe6, roughness: 0.38, metalness: 0 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x24272a, roughness: 0.55, metalness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8c9196, roughness: 0.4, metalness: 0.8 });
  const blade = new THREE.MeshStandardMaterial({ color: 0x2c2e30, roughness: 0.45, metalness: 0.2 });
  const add = <T extends THREE.Object3D>(m: T, parent: THREE.Object3D = group) => {
    m.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) c.castShadow = c.receiveShadow = true;
    });
    parent.add(m);
    return m;
  };

  add(new THREE.Mesh(loft(BODY), paint));
  add(new THREE.Mesh(loft(COWL), white));
  // engine air intakes (dark grilles, each side of the cowling) and the two
  // exhausts angled up and back at its rear
  for (const sz of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.04), dark);
    intake.position.set(-0.55, 1.12, sz * 0.57);
    add(intake);
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.42, 14, 1, true), dark);
    ex.material = new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.7, metalness: 0.6, side: THREE.DoubleSide });
    ex.rotation.z = Math.PI / 2 + 0.5;
    ex.rotation.y = sz * 0.35;
    ex.position.set(-2.35, 1.12, sz * 0.3);
    add(ex);
  }
  // the tail: horizontal stabiliser with its endplate fins, then the fin and
  // the Fenestron's shroud, ten blades and a hub inside it
  const stab = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 2.5), white);
  stab.position.set(-6.15, 0.46, 0);
  add(stab);
  for (const sz of [-1, 1]) {
    const ep = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.04), red);
    ep.position.set(-6.2, 0.55, sz * 1.25);
    ep.rotation.z = 0.25;
    add(ep);
  }
  add(new THREE.Mesh(finGeometry(), red));
  const fan = new THREE.Group();
  fan.position.set(-7.62, 0.6, 0);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.2, 14), dark);
  hub.rotation.x = Math.PI / 2;
  fan.add(hub);
  for (let i = 0; i < 10; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.015), steel);
    const a = (i / 10) * Math.PI * 2;
    b.position.set(Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0.03);
    b.rotation.z = a;
    b.rotation.x = 0.5;
    fan.add(b);
  }
  // the stators behind the fan, which the Fenestron uses to straighten the flow
  for (let i = 0; i < 6; i++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.025, 0.02), dark);
    const a = (i / 6) * Math.PI * 2 + 0.3;
    st.position.set(Math.cos(a) * 0.26, Math.sin(a) * 0.26, -0.08);
    st.rotation.z = a;
    fan.add(st);
  }
  add(fan);
  // skids: two tubes with up-turned toes on two arched cross tubes
  const skids = new THREE.Group();
  for (const sz of [-1, 1]) {
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.45, -1.25, sz * 1.0),
      new THREE.Vector3(0.4, -1.28, sz * 1.0),
      new THREE.Vector3(1.9, -1.28, sz * 1.0),
      new THREE.Vector3(2.35, -1.2, sz * 1.0),
      new THREE.Vector3(2.55, -1.02, sz * 1.0),
    ]);
    skids.add(new THREE.Mesh(new THREE.TubeGeometry(path, 24, 0.045, 10), dark));
  }
  for (const x of [-0.75, 1.45]) {
    const arch = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, -1.27, -1.0),
      new THREE.Vector3(x, -1.0, -0.88),
      new THREE.Vector3(x, -0.8, -0.5),
      new THREE.Vector3(x, -0.78, 0),
      new THREE.Vector3(x, -0.8, 0.5),
      new THREE.Vector3(x, -1.0, 0.88),
      new THREE.Vector3(x, -1.27, 1.0),
    ]);
    skids.add(new THREE.Mesh(new THREE.TubeGeometry(arch, 24, 0.045, 10), dark));
  }
  add(skids);
  // under the nose: the searchlight; on top of the cowling and the fin: the red
  // anti-collision beacons; nav lights at the stabiliser tips
  const searchlight = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.16, 14), dark);
  searchlight.position.set(2.3, -0.82, 0.25);
  add(searchlight);
  const lamp = (x: number, y: number, z: number, c: number) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.8 }));
    m.position.set(x, y, z);
    group.add(m);
  };
  lamp(-1.6, 1.38, 0, 0xff2a1a);
  lamp(-8.5, 2.12, 0, 0xff2a1a);
  lamp(-6.15, 0.5, 1.26, 0x22ff66);
  lamp(-6.15, 0.5, -1.26, 0xff2a1a);
  // the rotor head: mast, hub plate, scissors, four blades. 10.4 m across: each
  // blade about 4.9 m from the hub's edge, 0.3 m chord, a little twist and droop
  const mast = new THREE.Group();
  mast.position.set(0.15, 1.36, 0);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.42, 14), steel);
  shaft.position.y = 0.2;
  mast.add(shaft);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.1, 18), dark);
  plate.position.y = 0.42;
  mast.add(plate);
  const swash = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 18), steel);
  swash.position.y = 0.12;
  mast.add(swash);
  const blades: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.045, 0.3, 12, 1, 1), blade);
    // taper the tip and give the root a thicker cuff
    const p = bl.geometry.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) {
      const t = (p.getX(k) + 2.45) / 4.9;
      p.setZ(k, p.getZ(k) * (t > 0.92 ? 1 - (t - 0.92) * 4 : 1));
      p.setY(k, p.getY(k) * (t < 0.08 ? 2.2 : 1));
    }
    bl.geometry.computeVertexNormals();
    bl.geometry.translate(2.45 + 0.3, 0, 0);
    const holder = new THREE.Group();
    holder.rotation.y = (i / 4) * Math.PI * 2;
    holder.position.y = 0.44;
    bl.rotation.z = -0.025; // a little droop at rest
    holder.add(bl);
    mast.add(holder);
    blades.push(bl);
  }
  add(mast);
  return { group, mast, blades, skids, fan };
}

/** Break a standing helicopter into the wreck the meadow has: blades snapped
 *  short and bent, one skid crushed under the side it fell on, the fan stopped
 *  askew. Works on what buildH135 returned. */
export function wreckH135(h: ReturnType<typeof buildH135>) {
  // blade lengths that are left, and how far each folded where it hit
  const keep = [1, 0.42, 0.78, 0.22];
  const bend = [0.35, -0.6, 0.55, -0.2];
  h.blades.forEach((b, i) => {
    const p = b.geometry.attributes.position as THREE.BufferAttribute;
    const L = 0.3 + 4.9 * keep[i];
    for (let k = 0; k < p.count; k++) {
      let x = p.getX(k);
      if (x > L) x = L; // snapped: the rest is gone
      const past = Math.max(0, x - 1.2);
      p.setX(k, x - past * (1 - Math.cos(bend[i])) * 0.4);
      p.setY(k, p.getY(k) - past * Math.sin(bend[i]) * 0.5);
    }
    p.needsUpdate = true;
    b.geometry.computeVertexNormals();
  });
  // the right skid (the side it lies on) folded in flat against the belly
  h.skids.children.forEach((c) => {
    const m = c as THREE.Mesh;
    const p = m.geometry.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) {
      const z = p.getZ(k);
      if (z > 0.3) {
        p.setZ(k, 0.3 + (z - 0.3) * 0.3);
        p.setY(k, p.getY(k) + (z - 0.3) * 0.25);
      }
    }
    p.needsUpdate = true;
    m.geometry.computeVertexNormals();
  });
  h.fan.rotation.z = 0.4;
}
