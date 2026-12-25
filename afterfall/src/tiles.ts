// The open world's ground and woods, streamed around you. The valley keeps its
// own hand-built terrain sheet; out here the land is cut into 250 m tiles. Every
// tile has a coarse version, built at load, so the hills read on the horizon;
// the tiles near you are rebuilt in detail, one per frame, and dropped again
// when you leave. Trees are grown per 50 m cell from the land's forest map and
// handed to a second Forest that shares the valley's tree models.

import * as THREE from "three";
import { Forest, type TreeSpot } from "./flora";
import { accessDist, CORE, countyDist, laneDist, siteDist, yardDist, forestDensity, HALF, HW_HALF, HW_Z, inCore, outerGrow, outerTint, smooth, Z0 } from "./open";
import { Q_LOW } from "./quality";
import { floorFx, floorFx2, heightAt } from "./world";

const TILE = 250;
const N = Math.round((HALF * 2) / TILE);
const X0 = -HALF;
const ZS = Z0 - HALF;
/** detail: coarse everywhere, fine near you */
const SEG_FAR = 20;
const SEG_NEAR = Q_LOW ? 56 : 88;
/** how close (m, to the tile's edge) a tile must be to get its detailed ground */
const NEAR_R = Q_LOW ? 90 : 150;
/** trees: grown out to the forest's own draw distance, plus a margin */
const WOOD_R = Q_LOW ? 175 : 265;
const CELL = 50;
/** how close a tree must be to be an obstacle (rebuilt as you move) */
const BLOCK_R = 70;

export interface Collider {
  x: number;
  z: number;
  r: number;
  h?: number;
}

interface Tile {
  ix: number;
  iz: number;
  x0: number;
  z0: number;
  far: THREE.Mesh | null;
  near: THREE.Mesh | null;
  /** the valley sheet covers this tile completely: nothing to draw */
  hidden: boolean;
}

function rng(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export class OuterWorld {
  group = new THREE.Group();
  /** trees close enough to walk into */
  near: Collider[] = [];
  private tiles: Tile[] = [];
  private forest: Forest;
  private cells = new Map<number, TreeSpot[]>();
  private woodAt = new THREE.Vector3(1e9, 0, 1e9);
  /** where the blocking trees were last gathered */
  blockAt = new THREE.Vector3(1e9, 0, 1e9);
  private mat: THREE.Material;

  constructor(scene: THREE.Scene, mat: THREE.Material, valleyForest: Forest) {
    this.mat = mat;
    scene.add(this.group);
    for (let iz = 0; iz < N; iz++)
      for (let ix = 0; ix < N; ix++) {
        const x0 = X0 + ix * TILE;
        const z0 = ZS + iz * TILE;
        const hidden = x0 >= CORE.minX && x0 + TILE <= CORE.maxX && z0 >= CORE.minZ && z0 + TILE <= CORE.maxZ;
        const t: Tile = { ix, iz, x0, z0, far: null, near: null, hidden };
        if (!hidden) {
          t.far = this.mesh(t, SEG_FAR);
          this.group.add(t.far);
        }
        this.tiles.push(t);
      }
    this.forest = new Forest([], valleyForest);
    this.group.add(this.forest.group);
  }

  /** One tile's ground at a given detail. Where the valley sheet lies, the
   *  tile's triangles are dropped (and its edge tucked under the sheet). */
  private mesh(t: Tile, seg: number) {
    const geo = new THREE.PlaneGeometry(TILE, TILE, seg, seg);
    geo.rotateX(-Math.PI / 2);
    geo.translate(t.x0 + TILE / 2, 0, t.z0 + TILE / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const fx = new Float32Array(pos.count * 3);
    const fx2 = new Float32Array(pos.count * 3);
    const tint = { r: 1, g: 1, b: 1 };
    const inside: boolean[] = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const under = inCore(x, z);
      inside.push(inCore(x, z, 1.5));
      pos.setY(i, heightAt(x, z) - (under ? 0.45 : 0));
      // the same texture scale as the valley's sheet, so the floor tiles on
      uv.setXY(i, (x + 210) / 420, (370 - z) / 580);
      const n = Math.sin(x * 0.08) * Math.cos(z * 0.06) * 0.5 + 0.5;
      outerTint(x, z, tint);
      const k = 0.85 + n * 0.2;
      colors.set([0.6 * tint.r * k + 0.05, 0.65 * tint.g * k + 0.05, 0.63 * tint.b * k + 0.04], i * 3);
      const f = floorFx(x, z);
      // the track and the highway's gravel shoulders are bare ground
      const track = 1 - smooth(2.2, 4.2, accessDist(x, z).d);
      const shoulder = 1 - smooth(HW_HALF + 4, HW_HALF + 9, Math.abs(z - HW_Z));
      const county = 1 - smooth(3, 6, countyDist(x, z));
      const lane = 1 - smooth(1.6, 3.2, laneDist(x, z));
      const yard = (1 - smooth(14, 30, yardDist(x, z))) * 0.9;
      // a story site is a clearing: trampled in patches where people stood and
      // worked, grass between, not a yard of bare earth
      const siteIn = 1 - smooth(-14, 2, siteDist(x, z));
      const wornN = Math.sin(x * 0.19 + Math.sin(z * 0.13) * 1.7) * Math.cos(z * 0.17 - x * 0.06) * 0.5 + 0.5;
      const site = siteIn * (0.25 + 0.6 * smooth(0.5, 0.8, wornN));
      // tracks and gravel shoulders are stony; the yard and the sites trodden earth
      const stony = Math.max(track, shoulder * 0.9, county * 0.85, lane * 0.7);
      fx.set([Math.max(f.dirt, yard, site, stony * 0.5), f.scorch, f.choir], i * 3);
      // grass in the open: wherever the outer forest doesn't grow and things do
      fx2.set(floorFx2(x, z, (1 - forestDensity(x, z)) * Math.max(outerGrow(x, z), siteIn * 0.9), stony), i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.setAttribute("fx", new THREE.BufferAttribute(fx, 3));
    geo.setAttribute("fx2", new THREE.BufferAttribute(fx2, 3));
    // drop triangles that lie wholly under the valley sheet
    const idx = geo.index!;
    const keep: number[] = [];
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i);
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      if (inside[a] && inside[b] && inside[c]) continue;
      keep.push(a, b, c);
    }
    geo.setIndex(keep);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, this.mat);
    m.receiveShadow = true;
    return m;
  }

  /** The trees of one 50 m cell, grown the same way every time. */
  private cell(cx: number, cz: number) {
    const key = (cx + 100) * 1000 + (cz + 100);
    let spots = this.cells.get(key);
    if (spots) return spots;
    spots = [];
    const r = rng(key * 7919 + 17);
    const x0 = cx * CELL;
    const z0 = cz * CELL;
    for (let i = 0; i < 14; i++) {
      const x = x0 + r() * CELL;
      const z = z0 + r() * CELL;
      const d = forestDensity(x, z);
      const pick = r();
      const roll = r();
      const rot = r() * 6.28;
      const hr = r();
      if (roll > d * 0.85) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 4)) continue;
      // west of the valley the woods turn to Blackwood stock
      const dark = x < -380 && r() < 0.7;
      spots.push({ x, y: heightAt(x, z), z, rot, h: dark ? 15 + hr * 9 : 9 + hr * 9, kind: dark ? 1 : 0, pick });
    }
    this.cells.set(key, spots);
    return spots;
  }

  update(dt: number, t: number, focus: THREE.Vector3, cam: THREE.Camera) {
    // the ground: detailed tiles near you, one rebuilt per frame
    let built = false;
    for (const tile of this.tiles) {
      if (tile.hidden) continue;
      const dx = Math.max(tile.x0 - focus.x, 0, focus.x - (tile.x0 + TILE));
      const dz = Math.max(tile.z0 - focus.z, 0, focus.z - (tile.z0 + TILE));
      const want = Math.hypot(dx, dz) < NEAR_R;
      if (want && !tile.near && !built) {
        tile.near = this.mesh(tile, SEG_NEAR);
        this.group.add(tile.near);
        built = true;
      } else if (!want && tile.near && Math.hypot(dx, dz) > NEAR_R + 60) {
        this.group.remove(tile.near);
        tile.near.geometry.dispose();
        tile.near = null;
      }
      if (tile.far) tile.far.visible = !tile.near;
    }
    // the woods: regrown when you've moved a fair way
    if (Math.hypot(focus.x - this.woodAt.x, focus.z - this.woodAt.z) > 35) {
      this.woodAt.copy(focus);
      const spots: TreeSpot[] = [];
      const c0x = Math.floor((focus.x - WOOD_R) / CELL);
      const c1x = Math.floor((focus.x + WOOD_R) / CELL);
      const c0z = Math.floor((focus.z - WOOD_R) / CELL);
      const c1z = Math.floor((focus.z + WOOD_R) / CELL);
      for (let cz = c0z; cz <= c1z; cz++)
        for (let cx = c0x; cx <= c1x; cx++) {
          const ccx = cx * CELL + CELL / 2;
          const ccz = cz * CELL + CELL / 2;
          if (Math.hypot(ccx - focus.x, ccz - focus.z) > WOOD_R + CELL) continue;
          // the valley grows its own forest
          if (Math.hypot(ccx, ccz - 20) < 208 - CELL) continue;
          for (const s of this.cell(cx, cz)) spots.push(s);
        }
      this.forest.reset(spots);
    }
    if (Math.hypot(focus.x - this.blockAt.x, focus.z - this.blockAt.z) > 10) {
      this.blockAt.copy(focus);
      this.near.length = 0;
      const c0x = Math.floor((focus.x - BLOCK_R) / CELL);
      const c1x = Math.floor((focus.x + BLOCK_R) / CELL);
      const c0z = Math.floor((focus.z - BLOCK_R) / CELL);
      const c1z = Math.floor((focus.z + BLOCK_R) / CELL);
      for (let cz = c0z; cz <= c1z; cz++)
        for (let cx = c0x; cx <= c1x; cx++) {
          if (Math.hypot(cx * CELL + CELL / 2, cz * CELL + CELL / 2 - 20) < 208 - CELL) continue;
          for (const s of this.cell(cx, cz)) if (Math.hypot(s.x - focus.x, s.z - focus.z) < BLOCK_R) this.near.push({ x: s.x, z: s.z, r: s.kind === 1 ? 0.75 : 0.6 });
        }
    }
    this.forest.update(dt, t, cam.position, cam.getWorldDirection(new THREE.Vector3()));
  }

  /** For tests and the debug hook. */
  stats() {
    return {
      tiles: this.tiles.filter((t) => !t.hidden).length,
      near: this.tiles.filter((t) => t.near).length,
      trees: this.cells.size,
      blocking: this.near.length,
    };
  }
}
