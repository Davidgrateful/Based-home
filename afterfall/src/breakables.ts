// Wooden crates you can stave in. Searching a site is quiet and slow; a crate
// broken open with whatever you're carrying gives up what's in it at once,
// and everything in earshot hears the boards go.
//
// The crate is a slatted pine box of the kind used for produce and hardware
// (60 x 40 x 32 cm, open slats over four corner posts), weathered grey where
// the sun's had it. Its slats fly as separate boards with their own spin,
// bounce once or twice and lie where they land.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { addSolid, removeSolid, solidTop, underSolid, type Solid } from "./solids";
import { footingAt } from "./footing";
import { heightAt } from "./world";

const W = 0.6;
const D = 0.4;
const H = 0.32;
const SLAT = 0.075;
const T = 0.014;

/** The slats of one crate, each a board you could pick up. */
function boards(): THREE.BoxGeometry[] {
  const out: THREE.BoxGeometry[] = [];
  const add = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    out.push(g);
  };
  // corner posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(0.035, H, 0.035, sx * (W / 2 - 0.018), H / 2, sz * (D / 2 - 0.018));
  // three slats a side, gaps between (the open look of a produce crate)
  for (let i = 0; i < 3; i++) {
    const y = 0.035 + i * ((H - 0.05) / 2);
    for (const sz of [-1, 1]) add(W, SLAT, T, 0, y + SLAT / 2, sz * (D / 2 + T / 2));
    for (const sx of [-1, 1]) add(T, SLAT, D, sx * (W / 2 + T / 2), y + SLAT / 2, 0);
  }
  // the bottom boards
  for (let i = 0; i < 3; i++) add(W, T, 0.11, 0, T / 2, (i - 1) * 0.13);
  return out;
}

const PARTS = boards();
const WHOLE = mergeGeometries(PARTS.map((g) => g.clone()));
/** a board as it flies: one slat's size, centred */
const BOARD = new THREE.BoxGeometry(W, SLAT, T);
const POST = new THREE.BoxGeometry(0.035, H, 0.035);

const woodMat = (tone: number) =>
  new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.09, 0.28 - tone * 0.18, 0.36 + tone * 0.1), roughness: 0.88, metalness: 0 });
const MATS = [woodMat(0), woodMat(0.5), woodMat(1)];

interface Crate {
  mesh: THREE.Mesh;
  solid: Solid;
  x: number;
  z: number;
  y: number;
  yaw: number;
  hp: number;
}
interface Board {
  m: THREE.Mesh;
  v: THREE.Vector3;
  w: THREE.Vector3;
  rest: number;
  age: number;
  post: boolean;
}

export type Loot = { shards?: number; med?: number; scrap?: number; food?: number; water?: number };

export class Breakables {
  crates: Crate[] = [];
  private flying: Board[] = [];
  private seeded = new Set<string>();
  /** what a broken crate held; the game hands it out (shards, a medkit, scrap) */
  onLoot?: (at: THREE.Vector3, loot: Loot) => void;
  /** the crack of the boards, as loud as it is */
  onBreak?: (at: THREE.Vector3, heavy: boolean) => void;

  constructor(private scene: THREE.Scene) {}

  /** Put a few crates on open ground around a place, once. */
  seed(key: string, cx: number, cz: number, n: number, rMin = 6, rMax = 22) {
    if (this.seeded.has(key)) return;
    this.seeded.add(key);
    let s = 0;
    for (const ch of key) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    let placed = 0;
    for (let tries = 0; tries < n * 12 && placed < n; tries++) {
      const a = rnd() * Math.PI * 2;
      const r = rMin + rnd() * (rMax - rMin);
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (this.open(x, z) === null) continue;
      // crates come in twos and threes, stacked or shoved together
      const group = 1 + Math.floor(rnd() * 3);
      const yaw0 = rnd() * Math.PI;
      for (let k = 0; k < group && placed < n; k++) {
        const ox = x + Math.cos(yaw0) * (k === 2 ? 0 : k * 0.66);
        const oz = z + Math.sin(yaw0) * (k === 2 ? 0 : k * 0.66);
        const stack = k === 2;
        const base = this.open(ox, oz);
        if (base === null) continue;
        const g = base + (stack ? H + 0.003 : 0);
        this.add(ox, g, oz, -yaw0 + (rnd() - 0.5) * 0.25, MATS[Math.floor(rnd() * 3)]);
        placed++;
      }
    }
  }

  /** The floor here if a crate can sit on it: flat (ground, a lot, a deck),
   *  dry, and nothing built in the way. Else null. */
  private open(x: number, z: number): number | null {
    const t = heightAt(x, z);
    const G = Math.max(t, solidTop(x, z, t + 0.4));
    const kind = footingAt(x, z, G, null).kind;
    if (kind === "water" || kind === "shallow") return null;
    for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
      const g = Math.max(heightAt(x + dx, z + dz), solidTop(x + dx, z + dz, G + 0.1));
      if (Math.abs(g - G) > 0.12) return null;
    }
    // a wall, a car, a counter: anything standing between knee and head height
    const inWay = (s: Solid) => {
      const cy = s.mat.elements[13];
      return cy + s.hy > G + 0.15 && cy - s.hy < G + 2;
    };
    if (underSolid(x, z, 0.45, inWay)) return null;
    return G;
  }

  private add(x: number, y: number, z: number, yaw: number, mat: THREE.Material) {
    const mesh = new THREE.Mesh(WHOLE, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    const solid = addSolid(null, W + 0.03, H, D + 0.03, x, y + H / 2, z, { rot: [0, yaw, 0], footing: "wood" });
    this.crates.push({ mesh, solid, x, z, y, yaw, hp: 2 });
  }

  /**
   * A swing: every crate inside its reach and arc takes the blow. A heavy one
   * (or a second light one) stoves it in. Returns how many it hit.
   */
  hit(from: THREE.Vector3, facing: number, reach: number, arc: number, heavy: boolean) {
    let n = 0;
    for (const c of [...this.crates]) {
      const dx = c.x - from.x;
      const dz = c.z - from.z;
      const d = Math.hypot(dx, dz);
      if (d > reach + 0.35 || Math.abs(c.y - from.y) > 1.6) continue;
      let a = Math.atan2(dx, dz) - facing;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(a) > arc && d > 0.7) continue;
      n++;
      c.hp -= heavy ? 2 : 1;
      if (c.hp > 0) {
        // it gives: a board cracks, the box shifts a hand's width
        c.mesh.rotation.y += (Math.random() - 0.5) * 0.12;
        c.mesh.position.x += (dx / (d || 1)) * 0.04;
        c.mesh.position.z += (dz / (d || 1)) * 0.04;
        this.onBreak?.(c.mesh.position, false);
        continue;
      }
      this.burst(c, dx / (d || 1), dz / (d || 1), heavy);
    }
    return n;
  }

  private burst(c: Crate, nx: number, nz: number, heavy: boolean) {
    this.scene.remove(c.mesh);
    removeSolid(c.solid);
    this.crates.splice(this.crates.indexOf(c), 1);
    const at = c.mesh.position.clone();
    const mat = c.mesh.material as THREE.Material;
    // the slats fly out from where they were, away from the blow and up
    const parts = PARTS.length;
    for (let i = 0; i < parts; i++) {
      const src = PARTS[i];
      src.computeBoundingBox();
      const bb = src.boundingBox!;
      const local = bb.getCenter(new THREE.Vector3());
      const size = bb.getSize(new THREE.Vector3());
      const isPost = size.y > 0.2;
      const m = new THREE.Mesh(isPost ? POST : BOARD, mat);
      const world = local.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, c.mesh.rotation.y).add(at);
      m.position.copy(world);
      m.rotation.y = c.mesh.rotation.y + (size.z > size.x ? Math.PI / 2 : 0);
      if (!isPost && size.y < 0.03) m.rotation.x = Math.PI / 2; // a bottom board lies flat
      m.castShadow = true;
      this.scene.add(m);
      const out = local.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, c.mesh.rotation.y).setY(0).normalize();
      const sp = (heavy ? 3.2 : 2.2) * (0.6 + Math.random() * 0.8);
      const v = new THREE.Vector3(out.x * 1.2 + nx * sp, 1.4 + Math.random() * (heavy ? 3 : 2), out.z * 1.2 + nz * sp);
      const w = new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 14);
      this.flying.push({ m, v, w, rest: 0, age: 0, post: isPost });
    }
    this.onBreak?.(at, true);
    const r = Math.random();
    // what a crate at a roadside or a farm really held: tins, bottled water, odds and ends
    const loot: Loot = r < 0.1 ? { med: 1 } : r < 0.3 ? { food: 1, shards: 1 } : r < 0.48 ? { water: 1 } : r < 0.66 ? { scrap: 1, shards: 2 } : r < 0.9 ? { shards: 2 + Math.floor(Math.random() * 4) } : {};
    this.onLoot?.(at.clone().setY(at.y + 0.3), loot);
  }

  update(dt: number) {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const b = this.flying[i];
      b.age += dt;
      if (b.rest > 0.4) {
        // lying where it fell; cleared once the place is far behind you
        if (b.age > 90) {
          this.scene.remove(b.m);
          this.flying.splice(i, 1);
        }
        continue;
      }
      b.v.y -= 9.81 * dt;
      b.m.position.addScaledVector(b.v, dt);
      b.m.rotation.x += b.w.x * dt;
      b.m.rotation.y += b.w.y * dt;
      b.m.rotation.z += b.w.z * dt;
      const g = Math.max(heightAt(b.m.position.x, b.m.position.z), solidTop(b.m.position.x, b.m.position.z, b.m.position.y + 0.3)) + 0.012;
      if (b.m.position.y < g) {
        b.m.position.y = g;
        if (Math.abs(b.v.y) > 1.2) {
          // a board lands on an end or an edge and kicks up off it
          b.v.y *= -0.32;
          b.v.x *= 0.55;
          b.v.z *= 0.55;
          b.w.multiplyScalar(0.5);
        } else {
          // settle: a board comes to rest on its wide face, a post on its side
          b.v.set(0, 0, 0);
          b.w.set(0, 0, 0);
          const yaw = b.m.rotation.y;
          b.m.rotation.set(b.post ? 0 : Math.PI / 2, yaw, b.post ? Math.PI / 2 : 0);
          b.m.position.y = g - 0.012 + (b.post ? 0.0175 : T / 2);
          b.rest += 1;
        }
      }
    }
  }
}
