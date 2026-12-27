// STORY: THE OVERPASS. Open world, under the county-road bridge over the highway.
// Rosa's log says Sam O. got off at the overpass to find his dad; the tag in
// her bag says Meridian released him to his father at 9:40. Both were true.
// Kofi Osei found his son at the overpass, and they waited under it for a
// westbound bus that never came. When Kofi's hands began to shake the way the
// radio described, he wrote it all down for Sam and walked west so he wouldn't
// be there when it took him. Sam was seven. He's sixteen now, and he has lived
// under the bridge the whole time, with Rosa counting to thirty on the deck
// right above his head. His dad told him: if anyone comes who knows Miss
// Rosa's name, you can trust them.
//
// The camp is on the north shoulder between the shoulder piers and the
// abutment wall, under the 9 m deck: a blue tarp lean-to on pallets, milk
// crates, a two-burner camp stove, water jugs, a cooler, a cold fire ring and
// a tin-can alarm line strung between the piers. The abutment wall is his
// calendar: tallies in fives, and a growth chart from SAM 7 to SAM 16.
//
// save.flags: overArrive, overAlarm, overWall, over = notebook | met | done,
// overEnd = rosa | valley.

import * as THREE from "three";
import { type Interact, fade, persist, player, say, sfx, state, toast, voice, world } from "./ctx";
import { choose } from "./choice";
import { reward } from "./economy";
import { evac } from "./evac";
import { showNote } from "./history";
import { highwayY, HW_Z, OVERPASS_X, overpassY } from "./open";
import { Person } from "./people";
import { trustAdd } from "./rhea";
import { save } from "./save";
import * as S from "./script";
import { addSolid } from "./solids";
import { heightAt } from "./world";

// camp-local frame: x along the highway, +z toward the north abutment wall
const C = () => new THREE.Vector3(OVERPASS_X, highwayY(OVERPASS_X), HW_Z + 16);
const WALL_Z = 2; // the abutment face, local
const PIER_Z = -2.5; // the shoulder piers, local (columns at x = +-2.6)
const L = (x: number, y: number, z: number) => C().add(new THREE.Vector3(x, y, z));
const local = (p: THREE.Vector3) => p.clone().sub(C());
// where Rosa stands on the deck (as evac.ts has her) and where Sam sits by her
const ROSA = () => new THREE.Vector3(OVERPASS_X - 3.55, overpassY(), HW_Z + 4.2);
const SAM_WATCH = { x: 14, z: -1.2 };
const SAM_SEAT = { x: 0.35, z: 0.75 };

const available = () => state.mode === "story" && state.exited && !!save.flags.settlementFound;
const step = () => String(save.flags.over ?? "");
const inCamp = (p: THREE.Vector3) => {
  const l = local(p);
  return Math.abs(l.x) < 4.4 && l.z > PIER_Z - 0.2 && l.z < WALL_Z && Math.abs(l.y) < 2.5;
};

// ---------------------------------------------------------------- textures
let seed = 31;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
function tex(w: number, h: number, draw: (x: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

/** The abutment wall in chalk: nine years of tallies, his heights, a bus. */
function chalkTex() {
  const W = 2048;
  const H = 512; // 10 m x 2.5 m: 204.8 px a metre
  const PX = W / 10;
  return tex(W, H, (g) => {
    g.clearRect(0, 0, W, H);
    g.lineCap = "round";
    const chalk = (a: number, c = "236,232,220") => `rgba(${c},${a})`;
    // tallies, five to a gate, row after row: the left two thirds of the wall
    let days = 0;
    const ROWS = 11;
    for (let r = 0; r < ROWS; r++) {
      const y0 = 30 + r * 36 + (rnd() - 0.5) * 6;
      let x = 20 + rnd() * 10;
      for (let gx = 0; gx < 40; gx++) {
        x += 32 + rnd() * 12;
        const y = y0 + gx * (rnd() - 0.4) * 0.5;
        if (x > W * 0.64) break;
        const a = 0.35 + rnd() * 0.35;
        g.strokeStyle = chalk(a);
        g.lineWidth = 2.2 + rnd() * 1.4;
        for (let k = 0; k < 4; k++) {
          g.beginPath();
          g.moveTo(x + k * 6 + rnd() * 2, y + rnd() * 3);
          g.lineTo(x + k * 6 + rnd() * 2, y + 24 + rnd() * 3);
          g.stroke();
        }
        g.beginPath();
        g.moveTo(x - 3, y + 20);
        g.lineTo(x + 24, y + 4);
        g.stroke();
        days += 5;
      }
    }
    // a word scrawled over the top rows, big, from when he was small
    hand(g, "DAD SAYS STAY UNDER THE BRIDGE", 80, 472, 50, chalk(0.6, "246,226,120"), 1.4);
    // the bus, and an arrow up through the deck to her
    const bx = W * 0.67;
    const by = 150;
    g.strokeStyle = chalk(0.7, "246,206,90");
    g.lineWidth = 4;
    g.strokeRect(bx, by, 220, 80);
    for (let i = 0; i < 5; i++) g.strokeRect(bx + 14 + i * 40, by + 14, 28, 24);
    for (const wx of [bx + 44, bx + 176]) {
      g.beginPath();
      g.arc(wx, by + 84, 16, 0, Math.PI * 2);
      g.stroke();
    }
    hand(g, "MISS ROSA", bx + 30, by - 50, 34, chalk(0.78), 0.8);
    g.beginPath();
    g.moveTo(bx + 110, by - 20);
    g.lineTo(bx + 110, by - 110);
    g.moveTo(bx + 92, by - 90);
    g.lineTo(bx + 110, by - 112);
    g.lineTo(bx + 128, by - 90);
    g.stroke();
    // the growth chart on the right: a line at his height every birthday.
    // The wall's foot is 0.3 m above the ground here (the plane starts there).
    const cx = W * 0.86;
    const ground = 0.3;
    const heights = [1.22, 1.28, 1.34, 1.4, 1.47, 1.55, 1.62, 1.68, 1.71, 1.7];
    heights.forEach((h, i) => {
      const y = H - (h - ground) * PX;
      if (y < 4) return;
      const late = i >= 7; // his own hand from thirteen: neater, lower down the wall
      g.strokeStyle = chalk(late ? 0.85 : 0.6, late ? "236,232,220" : "246,226,120");
      g.lineWidth = late ? 3 : 4;
      g.beginPath();
      g.moveTo(cx - 40, y);
      g.lineTo(cx + 40, y);
      g.stroke();
      hand(g, `SAM ${7 + i}`, cx + 48, y + 9, late ? 22 : 25, g.strokeStyle as string, late ? 0.25 : 1);
    });
    g.strokeStyle = chalk(0.5);
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx, H);
    g.lineTo(cx, 20);
    g.stroke();
    void days;
  });
}

/** Capitals in chalk, one at a time, each a little off: a hand, not a font.
 *  `mess` is how unsteady the hand is (a seven-year-old's is 1.4). */
function hand(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, mess: number) {
  g.save();
  g.fillStyle = color;
  g.font = `600 ${size}px 'Segoe Print', 'Bradley Hand', 'Marker Felt', 'Chalkboard SE', 'DejaVu Sans', sans-serif`;
  let cx = x;
  for (const ch of text) {
    g.save();
    g.translate(cx, y + (rnd() - 0.5) * size * 0.12 * mess);
    g.rotate((rnd() - 0.5) * 0.14 * mess);
    const s = 1 + (rnd() - 0.5) * 0.18 * mess;
    g.scale(s, s);
    g.fillText(ch, 0, 0);
    g.restore();
    cx += g.measureText(ch).width * (1.02 + rnd() * 0.08 * mess) + size * 0.04;
  }
  g.restore();
}

// ---------------------------------------------------------------- the camp
let G: THREE.Group | null = null;
const cans: THREE.Object3D[] = [];
let canSwing = 0;
let notebook: THREE.Object3D | null = null;
let lid: THREE.Object3D | null = null;
let sam: Person | null = null;
let built = false;

function box(p: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, ry = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  mesh.castShadow = mesh.receiveShadow = true;
  p.add(mesh);
  return mesh;
}

/** A plastic milk crate: an open box of slats, 33 x 33 x 28 cm. */
function crate(p: THREE.Object3D, m: THREE.Material, x: number, y: number, z: number, ry = 0) {
  const c = new THREE.Group();
  const S = 0.33;
  const H = 0.28;
  box(c, S, 0.02, S, m, 0, 0.01, 0);
  for (const s of [-1, 1]) {
    for (const y2 of [0.05, 0.14, 0.23]) {
      box(c, S, 0.035, 0.015, m, 0, y2, (s * S) / 2);
      box(c, 0.015, 0.035, S, m, (s * S) / 2, y2, 0);
    }
    for (const t of [-1, 1]) box(c, 0.03, H, 0.03, m, (s * S) / 2, H / 2, (t * S) / 2);
  }
  box(c, S + 0.01, 0.03, S + 0.01, m, 0, H - 0.015, 0).scale.set(1, 1, 1);
  c.position.set(x, y, z);
  c.rotation.y = ry;
  p.add(c);
  return c;
}

function build() {
  if (built) return;
  built = true;
  const g = new THREE.Group();
  G = g;
  g.position.copy(C());
  world.scene.add(g);
  const tarpBlue = std(0x2f5f9a, { roughness: 0.7, side: THREE.DoubleSide });
  const wood = std(0x8a7254, { roughness: 0.95 });
  const greyWood = std(0x6e6556, { roughness: 1 });
  const milkRed = std(0xa23a2c, { roughness: 0.55 });
  const milkBlue = std(0x2c4f8a, { roughness: 0.55 });
  const steel = std(0x7a7d80, { metalness: 0.7, roughness: 0.45 });
  const black = std(0x1a1a1a, { roughness: 0.6 });
  const campGreen = std(0x2f5a3a, { metalness: 0.4, roughness: 0.5 });
  const foam = std(0x8a8a74, { roughness: 1 });
  const bagM = std(0x7a2e24, { roughness: 0.9 });
  const jugM = std(0x5a7aa0, { roughness: 0.3, transparent: true, opacity: 0.85 });
  const soot = std(0x1c1a18, { roughness: 1 });
  const rock = std(0x6a665e, { roughness: 1 });

  // the chalk wall: drawn on a plane just off the abutment face
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), new THREE.MeshStandardMaterial({ map: chalkTex(), transparent: true, roughness: 1, depthWrite: false }));
  wall.position.set(0, 0.3 + 1.25, WALL_Z - 0.012);
  wall.rotation.y = Math.PI;
  g.add(wall);

  // two pallets, a foam mattress and a sleeping bag under a blue tarp lean-to
  for (const [px, pz] of [[-2.3, 0.95], [-1.1, 0.95]] as const) {
    const pal = new THREE.Group();
    for (let i = 0; i < 7; i++) box(pal, 0.1, 0.02, 1.2, i % 3 ? wood : greyWood, -0.5 + i * 0.167, 0.13, 0);
    for (const sz of [-0.5, 0, 0.5]) box(pal, 1.0, 0.1, 0.09, greyWood, 0, 0.06, sz);
    pal.position.set(px, 0, pz);
    pal.rotation.y = Math.PI / 2;
    g.add(pal);
  }
  addSolid(g, 2.3, 0.15, 1.0, -1.7, 0.075, 0.95, { footing: "wood" });
  box(g, 1.9, 0.1, 0.8, foam, -1.7, 0.2, 0.95);
  const sb = box(g, 1.75, 0.09, 0.7, bagM, -1.75, 0.29, 0.9);
  sb.rotation.z = 0.02;
  box(g, 0.45, 0.12, 0.32, std(0x6a6a72, { roughness: 1 }), -2.45, 0.32, 0.95); // a rolled jacket for a pillow
  // the tarp: tied high on the abutment wall, staked low toward the road
  const tarpGeo = new THREE.PlaneGeometry(3.4, 2.4, 8, 6);
  const pos = tarpGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i);
    const v = pos.getY(i);
    pos.setZ(i, Math.sin((u / 3.4 + 0.5) * Math.PI) * 0.06 * (1 - Math.abs(v) / 1.2) - 0.08 * Math.cos(v * 1.3));
  }
  tarpGeo.computeVertexNormals();
  const tarp = new THREE.Mesh(tarpGeo, tarpBlue);
  tarp.position.set(-1.7, 1.05, 0.95);
  tarp.rotation.set(0.85, 0, 0); // high edge tied to the wall, low edge staked toward the road
  tarp.castShadow = tarp.receiveShadow = true;
  g.add(tarp);
  for (const sx of [-3.35, -0.05]) {
    const rope = box(g, 0.008, 0.6, 0.008, std(0xcfc8a8), sx, 0.25, -0.05);
    rope.rotation.x = 0.6;
    // the stake, driven into the ground where it is (the bank slopes): a few centimetres show
    box(g, 0.03, 0.16, 0.03, wood, sx, heightAt(g.position.x + sx, g.position.z - 0.2) - g.position.y + 0.02, -0.2);
  }
  // milk crates: a table, a seat, a shelf against the wall
  crate(g, milkRed, 0.35, 0, 0.75, 0.2);
  crate(g, milkBlue, 1.2, 0, 1.55, 0);
  crate(g, milkRed, 1.2, 0.29, 1.55, 0.05);
  crate(g, milkBlue, 1.15, 0, 0.6, -0.15);
  addSolid(g, 0.4, 0.58, 0.4, 1.2, 0.29, 1.55, { footing: "metal" });
  addSolid(g, 0.4, 0.3, 0.4, 1.15, 0.15, 0.6, { footing: "metal" });
  // on the table crate: a two-burner camp stove, a dented pot, a can of beans
  const stove = new THREE.Group();
  box(stove, 0.55, 0.11, 0.3, campGreen, 0, 0.055, 0);
  box(stove, 0.55, 0.22, 0.012, campGreen, 0, 0.2, 0.15); // the lid, up
  for (const s of [-1, 1]) box(stove, 0.012, 0.12, 0.3, campGreen, s * 0.27, 0.15, 0.0);
  for (const s of [-1, 1]) {
    const grate = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.006, 4, 12), black);
    grate.rotation.x = Math.PI / 2;
    grate.position.set(s * 0.13, 0.115, 0);
    stove.add(grate);
  }
  const canister = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.18, 10), std(0x2a5aa0, { metalness: 0.5, roughness: 0.4 }));
  canister.rotation.z = Math.PI / 2;
  canister.position.set(0.38, 0.06, 0);
  stove.add(canister);
  stove.position.set(1.15, 0.3, 0.6);
  stove.rotation.y = -0.15;
  g.add(stove);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.085, 0.1, 14, 1, true), std(0x9a9a98, { metalness: 0.7, roughness: 0.4, side: THREE.DoubleSide }));
  pot.position.set(1.02, 0.47, 0.6);
  g.add(pot);
  const tinG = new THREE.CylinderGeometry(0.038, 0.038, 0.11, 10);
  const tinM = std(0xb8b2a2, { metalness: 0.75, roughness: 0.35 });
  for (const [x, z] of [[1.33, 0.52], [1.2, 1.5], [1.3, 1.62], [0.6, 1.75], [0.68, 1.8]] as const) {
    const t = new THREE.Mesh(tinG, tinM);
    t.position.set(x, x > 1.1 && z > 1.4 ? 0.64 : x > 1.1 ? 0.36 : 0.055, z);
    g.add(t);
  }
  // water: three 5-gallon jugs, one nearly empty
  for (const [i, x] of [-0.15, 0.25, 0.65].entries()) {
    const level = i === 2 ? 0.25 : 0.9;
    const j = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.48, 14), jugM);
    j.position.set(x, 0.24, 1.75);
    g.add(j);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.46 * level, 12), std(0x3a5a7a, { roughness: 0.15 }));
    water.position.set(x, 0.01 + (0.46 * level) / 2, 1.75);
    g.add(water);
    box(g, 0.05, 0.04, 0.05, std(0x2a4a8a), x, 0.5, 1.75);
  }
  addSolid(g, 1.2, 0.5, 0.35, 0.25, 0.25, 1.75, { footing: "metal" });
  // the cooler, his dad's notebook inside
  const cooler = new THREE.Group();
  box(cooler, 0.62, 0.36, 0.38, std(0xd8d2c4, { roughness: 0.5 }), 0, 0.18, 0);
  box(cooler, 0.62, 0.05, 0.38, std(0x3a6a8a, { roughness: 0.5 }), 0, 0.02, 0);
  lid = new THREE.Group();
  box(lid, 0.62, 0.06, 0.38, std(0x3a6a8a, { roughness: 0.5 }), 0, 0.03, 0.19);
  lid.position.set(0, 0.36, -0.19);
  cooler.add(lid);
  notebook = new THREE.Group();
  box(notebook, 0.17, 0.018, 0.23, std(0x2a2a2a, { roughness: 0.9 }), 0, 0, 0);
  box(notebook, 0.16, 0.012, 0.22, std(0xe8e2cc, { roughness: 1 }), 0.002, 0.013, 0);
  notebook.position.set(0.05, 0.37, 0.02);
  notebook.rotation.y = 0.3;
  cooler.add(notebook);
  cooler.position.set(-0.55, 0, -0.75);
  cooler.rotation.y = 0.35;
  g.add(cooler);
  addSolid(g, 0.65, 0.38, 0.42, -0.55, 0.19, -0.75, { rot: [0, 0.35, 0], footing: "metal" });
  // a cold fire ring on the concrete, stained black around it
  const scorch = new THREE.Mesh(new THREE.CircleGeometry(0.75, 18), std(0x141210, { roughness: 1, transparent: true, opacity: 0.7, depthWrite: false }));
  scorch.rotation.x = -Math.PI / 2;
  scorch.position.set(2.6, 0.012, -0.4);
  g.add(scorch);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11 + rnd() * 0.05, 0), rock);
    r.position.set(2.6 + Math.cos(a) * 0.45, 0.07, -0.4 + Math.sin(a) * 0.45);
    r.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    r.scale.y = 0.7;
    g.add(r);
  }
  for (let i = 0; i < 4; i++) {
    const s = box(g, 0.05, 0.05, 0.4 + rnd() * 0.2, soot, 2.6 + (rnd() - 0.5) * 0.3, 0.06, -0.4 + (rnd() - 0.5) * 0.3, rnd() * 3);
    s.rotation.z = 0.1;
  }
  // a wire line between the piers with his shirts on it, and the can alarm
  // across the gap at shin height: anyone walking in rings it
  for (const [y, dark] of [[2.1, true], [0.32, false]] as const) {
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 4.7, 4), dark ? black : std(0xcfc8a8));
    line.rotation.z = Math.PI / 2;
    line.position.set(0, y, PIER_Z);
    g.add(line);
  }
  for (const [x, c] of [[-1.3, 0x5a6a4a], [-0.55, 0x8a8a90]] as const) {
    const shirt = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.62, 3, 3), std(c, { roughness: 1, side: THREE.DoubleSide }));
    shirt.geometry.translate(0, -0.31, 0);
    shirt.position.set(x, 2.1, PIER_Z);
    g.add(shirt);
    cans.push(shirt);
  }
  for (let i = 0; i < 7; i++) {
    const holder = new THREE.Group();
    holder.position.set(-2.1 + i * 0.7, 0.32, PIER_Z);
    const can = new THREE.Mesh(tinG, tinM);
    can.position.y = -0.09;
    const str = box(holder, 0.003, 0.05, 0.003, std(0xcfc8a8), 0, -0.02, 0);
    str.castShadow = false;
    holder.add(can);
    g.add(holder);
    cans.push(holder);
  }
  // his bike against the pier, the chain gone to rust
  const bike = new THREE.Group();
  const tyre = new THREE.TorusGeometry(0.31, 0.022, 6, 22);
  for (const x of [-0.52, 0.52]) {
    const w = new THREE.Mesh(tyre, black);
    w.position.set(x, 0.33, 0);
    bike.add(w);
  }
  const frame = std(0x7a2a2a, { metalness: 0.5, roughness: 0.6 });
  const tube = (a: [number, number], b: [number, number]) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const t = box(bike, len, 0.03, 0.03, frame, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0);
    t.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  tube([-0.52, 0.33], [0, 0.33]);
  tube([0, 0.33], [-0.1, 0.78]);
  tube([-0.52, 0.33], [-0.1, 0.72]);
  tube([-0.1, 0.72], [0.4, 0.74]);
  tube([0, 0.33], [0.4, 0.74]);
  tube([0.4, 0.74], [0.52, 0.33]);
  box(bike, 0.22, 0.04, 0.08, black, -0.12, 0.82, 0);
  box(bike, 0.04, 0.04, 0.5, black, 0.44, 0.95, 0);
  bike.position.set(3.0, 0, PIER_Z + 0.45);
  bike.rotation.set(0, 0.1, 0.12);
  g.add(bike);
  // litter in the corner where the deck meets the wall: what blows in off a highway
  for (let i = 0; i < 10; i++) {
    const m = box(g, 0.1 + rnd() * 0.2, 0.01, 0.08 + rnd() * 0.15, std([0x8a8070, 0x5a5048, 0xc8c0b0][i % 3], { roughness: 1 }), -4 + rnd() * 1.2, 0.008, 1.0 + rnd() * 0.9, rnd() * 3);
    m.castShadow = false;
  }

  // Sam: sixteen, a little under the median height and thin with it, a
  // hoodie gone shapeless, jeans, a man's boots two sizes big
  sam = new Person({ sex: "m", skin: 4, hair: "buzzed", hairColor: 0x1a1410, top: 0x47525c, sleeves: true, pants: 0x3a4658, boots: true, shoes: 0x3a2a1c, jacket: 0x5a4a3a, width: 0.86, height: 0.97 });
  world.scene.add(sam.root);
  place();
}

/** Sam where the story has left him. */
function place() {
  if (!sam) return;
  const end = save.flags.overEnd;
  sam.root.visible = true;
  if (end === "rosa") {
    const r = ROSA();
    sam.setBase("sit", 0.9, 0);
    sam.root.position.set(r.x + 0.45, r.y - 0.42, r.z + 0.78);
    sam.root.rotation.y = Math.PI / 2;
  } else if (end === "valley") {
    sam.root.visible = false;
  } else if (step() === "met" || step() === "done") {
    sam.setBase("sitTalk", 0.6, 0);
    sam.root.position.copy(L(SAM_SEAT.x, 0.3 - 0.42, SAM_SEAT.z));
    sam.root.rotation.y = Math.PI - 0.5;
  } else if (save.flags.overAlarm) {
    sam.setBase("idle", 0.8, 0);
    sam.root.position.copy(L(SAM_WATCH.x, 0, SAM_WATCH.z));
    sam.root.rotation.y = -Math.PI / 2;
  } else sam.root.visible = false;
  walk = null;
}

/** Sam walking somewhere (the seat by the stove, or off up the shoulder). */
let walk: { to: THREE.Vector3; then: () => void } | null = null;

// the cans: a dry metallic clatter that dies away
function clatter(at: THREE.Vector3) {
  const ctx = sfx.ctx;
  if (!ctx || !sfx.master) return;
  const d = at.distanceTo(player.pos);
  const vol = Math.max(0, 1 - d / 40) * 0.5;
  if (vol < 0.02) return;
  const now = ctx.currentTime;
  for (let i = 0; i < 9; i++) {
    const t = now + i * (0.045 + Math.random() * 0.06);
    const len = 0.09;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let k = 0; k < ch.length; k++) ch[k] = (Math.random() * 2 - 1) * Math.exp(-k / (ctx.sampleRate * 0.012));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 2200 + Math.random() * 2400;
    bp.Q.value = 6;
    const gn = ctx.createGain();
    gn.gain.value = vol * (1 - i / 11);
    src.connect(bp).connect(gn).connect(sfx.master);
    src.start(t);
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
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let list: Interact[] | null = null;
let camSet = false;

async function ending(pick: 0 | 1) {
  save.flags.overEnd = pick === 0 ? "rosa" : "valley";
  save.flags.over = "done";
  persist();
  trustAdd(2);
  if (pick === 0) {
    // up the embankment and out along the deck to her
    player.frozen = true;
    fade(1, 900);
    await sleep(1000);
    if (save.flags.evacRosa !== "told") evac.repose();
    place();
    const r = ROSA();
    player.pos.set(r.x + 1.9, r.y, r.z - 1.6);
    player.vy = 0;
    player.yaw = player.facing = Math.atan2(r.x - player.pos.x, r.z + 0.4 - player.pos.z);
    await sleep(400);
    fade(0, 1200);
    await sleep(900);
    player.frozen = false;
    await say(save.flags.evacRosa === "told" ? S.OVER_ROSA_SAT : S.OVER_ROSA);
  } else {
    await say(S.OVER_VALLEY);
    sam!.setBase("walk", 1, 0.3);
    walk = { to: L(-60, 0, -1.6), then: () => (sam!.root.visible = false) };
  }
  reward("overpass");
  toast("Story complete · The Overpass", 4200);
  await say(S.OVER_END);
}

export const overpass = {
  interacts(): Interact[] {
    if (list) return list;
    list = [
      {
        pos: () => L(1.5, 1.4, WALL_Z - 0.2),
        r: 2.6,
        label: "Read the wall",
        when: () => available() && built && !busy && inCamp(player.pos),
        run: async () => {
          sfx.click();
          showNote(S.OVER_WALL_PAGE);
          if (!save.flags.overWall) {
            save.flags.overWall = true;
            persist();
            await talk(S.OVER_WALL);
          }
        },
      },
      {
        pos: () => L(-0.55, 0.5, -0.75),
        r: 1.7,
        label: () => (step() ? "Read the notebook again" : "Open the cooler"),
        when: () => available() && built && !busy && inCamp(player.pos),
        run: async () => {
          sfx.click();
          if (lid) lid.rotation.x = -1.9;
          showNote(S.OVER_NOTE_PAGE);
          if (!step()) {
            save.flags.over = "notebook";
            persist();
            await talk(S.OVER_NOTE);
          }
        },
      },
      {
        pos: () => sam!.root.position.clone().setY(sam!.root.position.y + 1.2),
        r: 3.2,
        label: () => (step() === "met" ? "Tell him about Rosa" : "Talk to him"),
        when: () => available() && built && !busy && !!sam && sam.root.visible && !walk && !!save.flags.overAlarm && step() !== "done",
        run: async () => {
          busy = true;
          voice.interrupt();
          if (step() === "met") {
            if (save.flags.evac !== "done") {
              await say(S.OVER_NOT_YET);
              busy = false;
              return;
            }
            await say(S.OVER_ASK);
            const pick = await choose("Sam", "Walk him up to Rosa", "Send him to the settlement");
            await ending(pick === 0 ? 0 : 1);
            busy = false;
            return;
          }
          if (step() !== "notebook") {
            await say(S.OVER_WARY);
            busy = false;
            return;
          }
          await say(S.OVER_TRUST);
          save.flags.over = "met";
          persist();
          // he comes back in and sits by his stove
          sam!.setBase("walk", 1, 0.3);
          walk = {
            to: L(SAM_SEAT.x, 0, SAM_SEAT.z - 0.6),
            then: () => place(),
          };
          busy = false;
        },
      },
    ];
    return list;
  },

  update(dt: number) {
    const p = player.pos;
    const c = C();
    const d = Math.hypot(p.x - c.x, p.z - c.z);
    if (!built && d < 260 && state.mode === "story") build();
    if (!built || !G) return;
    const near = d < 300;
    G.visible = near;
    if (!near) return;
    const t = performance.now() / 1000;
    // the cans and shirts sway in the draught under the deck; ring when hit
    canSwing = Math.max(0, canSwing - dt * 0.6);
    for (const [i, o] of cans.entries()) o.rotation.x = Math.sin(t * (1.1 + i * 0.13) + i) * (0.04 + canSwing * 0.6);
    // the camera stays under the deck with you
    const under = inCamp(p);
    if (under) {
      player.camCap = 2.2;
      camSet = true;
    } else if (camSet) {
      player.camCap = Infinity;
      camSet = false;
    }
    // Sam on the move
    if (walk && sam) {
      const sp = sam.root.position;
      const dx = walk.to.x - sp.x;
      const dz = walk.to.z - sp.z;
      const dd = Math.hypot(dx, dz);
      if (dd < 0.25) {
        const w = walk;
        walk = null;
        w.then();
      } else {
        sam.root.rotation.y = Math.atan2(dx, dz);
        const st = Math.min(dd, 1.5 * dt);
        sp.x += (dx / dd) * st;
        sp.z += (dz / dd) * st;
        sp.y = highwayY(sp.x);
      }
    }
    if (sam && sam.root.visible && !walk && step() !== "met" && step() !== "done") {
      // he keeps his eyes on you
      const sp = sam.root.position;
      sam.root.rotation.y = Math.atan2(p.x - sp.x, p.z - sp.z);
    }
    if (!available() || busy || voice.busy) return;
    const l = local(p);
    // under the bridge for the first time
    if (!save.flags.overArrive && d < 30 && Math.abs(l.y) < 3) {
      save.flags.overArrive = true;
      persist();
      toast("Story · The Overpass", 3600);
      void talk(S.OVER_ARRIVE);
      return;
    }
    // walking in across the can line
    if (!save.flags.overAlarm && inCamp(p)) {
      save.flags.overAlarm = true;
      persist();
      canSwing = 1;
      clatter(L(0, 0.3, PIER_Z));
      place();
      void talk(S.OVER_ALARM);
    }
  },
};

/** For tests. */
export const overSpots = { L, sam: () => sam, group: () => G, ROSA, place: () => place() };
