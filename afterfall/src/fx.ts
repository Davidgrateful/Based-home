// Combat juice: floating damage numbers and spark bursts.

import * as THREE from "three";
import { glowTexture } from "./world";

interface Num {
  el: HTMLElement;
  pos: THREE.Vector3;
  life: number;
}
interface Spark {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
}

const MAX_SPARKS = 220;
const MAX_DROPS = 160;
const MAX_SPLATS = 36;

interface Splat {
  mesh: THREE.Mesh;
  life: number;
  grow: number;
  size: number;
}

/** An irregular wet blot with a few satellite drops, white on transparent (tinted per use). */
function splatTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const blob = (x: number, y: number, r: number, a: number) => {
    g.globalAlpha = a;
    g.beginPath();
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2;
      const rr = r * (0.75 + Math.random() * 0.4);
      const px = x + Math.cos(t) * rr;
      const py = y + Math.sin(t) * rr;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.fill();
  };
  g.fillStyle = "#fff";
  blob(64, 64, 26, 0.85);
  blob(64, 64, 18, 1);
  for (let i = 0; i < 9; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = 30 + Math.random() * 28;
    blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + Math.random() * 6, 0.9);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class FX {
  private nums: Num[] = [];
  private layer: HTMLElement;
  private live: Spark[] = [];
  private points: THREE.Points;
  private v = new THREE.Vector3();
  private drops: Spark[] = [];
  private dropPts: THREE.Points;
  private splats: Splat[] = [];
  private splatGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private splatTex: THREE.Texture | null = null;
  private nextSplat = 0;
  /** ground height (set by the game) so splats lie on the terrain */
  ground: (x: number, z: number) => number = () => 0;
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.layer = document.getElementById("numbers")!;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0xffd08a, size: 0.16, map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.scene = scene;
    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_DROPS * 3), 3));
    this.dropPts = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0x1a0705, size: 0.07, transparent: true, opacity: 0.9, depthWrite: false }));
    this.dropPts.frustumCulled = false;
    scene.add(this.dropPts);
  }

  /** Dark spatter thrown off a hit, along the blow (`dir`), falling onto the ground. */
  spatter(at: THREE.Vector3, dir: THREE.Vector3, n = 12, color = 0x1a0705) {
    (this.dropPts.material as THREE.PointsMaterial).color.setHex(color);
    for (let i = 0; i < n && this.drops.length < MAX_DROPS; i++) {
      const sp = 2 + Math.random() * 4;
      this.drops.push({
        pos: at.clone(),
        vel: new THREE.Vector3(dir.x * sp + (Math.random() - 0.5) * 2, 1 + Math.random() * 3, dir.z * sp + (Math.random() - 0.5) * 2),
        life: 0.9,
      });
    }
  }

  /** A stain on the ground that soaks in over half a minute. */
  splat(x: number, z: number, size = 1, color = 0x220806) {
    if (!this.splatTex) this.splatTex = splatTexture();
    let s = this.splats[this.nextSplat];
    if (!s) {
      const mat = new THREE.MeshStandardMaterial({
        map: this.splatTex,
        transparent: true,
        depthWrite: false,
        roughness: 0.25,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      });
      s = { mesh: new THREE.Mesh(this.splatGeo, mat), life: 0, grow: 0, size };
      s.mesh.receiveShadow = true;
      s.mesh.renderOrder = 1;
      this.scene.add(s.mesh);
      this.splats[this.nextSplat] = s;
    }
    this.nextSplat = (this.nextSplat + 1) % MAX_SPLATS;
    const y = this.ground(x, z);
    // tilt to the slope
    const e = 0.4;
    const nx = this.ground(x - e, z) - this.ground(x + e, z);
    const nz = this.ground(x, z - e) - this.ground(x, z + e);
    s.mesh.position.set(x, y + 0.025, z);
    s.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 2 * e, nz).normalize());
    s.mesh.rotateY(Math.random() * 6.28);
    (s.mesh.material as THREE.MeshStandardMaterial).color.setHex(color);
    s.mesh.visible = true;
    s.life = 30;
    s.grow = 0;
    s.size = size;
  }

  number(pos: THREE.Vector3, text: string, cls = "") {
    const el = document.createElement("div");
    el.className = `num ${cls}`;
    el.textContent = text;
    this.layer.appendChild(el);
    this.nums.push({ el, pos: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0, 0)), life: 0.9 });
  }

  sparks(at: THREE.Vector3, n = 14, speed = 6) {
    for (let i = 0; i < n && this.live.length < MAX_SPARKS; i++) {
      this.live.push({
        pos: at.clone(),
        vel: new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed),
        life: 0.35 + Math.random() * 0.3,
      });
    }
  }

  update(dt: number, camera: THREE.Camera) {
    for (const n of this.nums) {
      n.life -= dt;
      n.pos.y += dt * 1.4;
      this.v.copy(n.pos).project(camera);
      const hidden = this.v.z > 1;
      n.el.style.transform = `translate(${((this.v.x + 1) / 2) * innerWidth}px, ${((1 - this.v.y) / 2) * innerHeight}px) translate(-50%,-50%) scale(${0.8 + n.life * 0.4})`;
      n.el.style.opacity = hidden ? "0" : String(Math.min(1, n.life * 2.5));
      if (n.life <= 0) n.el.remove();
    }
    this.nums = this.nums.filter((n) => n.life > 0);

    const attr = this.points.geometry.attributes.position as THREE.BufferAttribute;
    for (const s of this.live) {
      s.life -= dt;
      s.vel.y -= 14 * dt;
      s.pos.addScaledVector(s.vel, dt);
    }
    this.live = this.live.filter((s) => s.life > 0);
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this.live[i];
      if (s) attr.setXYZ(i, s.pos.x, s.pos.y, s.pos.z);
      else attr.setXYZ(i, 0, -999, 0);
    }
    attr.needsUpdate = true;

    // spatter: falls, and leaves small spots where it lands
    const da = this.dropPts.geometry.attributes.position as THREE.BufferAttribute;
    for (const d of this.drops) {
      d.life -= dt;
      d.vel.y -= 16 * dt;
      d.pos.addScaledVector(d.vel, dt);
      if (d.pos.y < this.ground(d.pos.x, d.pos.z)) {
        if (Math.random() < 0.08) this.splat(d.pos.x, d.pos.z, 0.25 + Math.random() * 0.2, (this.dropPts.material as THREE.PointsMaterial).color.getHex());
        d.life = 0;
      }
    }
    this.drops = this.drops.filter((d) => d.life > 0);
    for (let i = 0; i < MAX_DROPS; i++) {
      const d = this.drops[i];
      if (d) da.setXYZ(i, d.pos.x, d.pos.y, d.pos.z);
      else da.setXYZ(i, 0, -999, 0);
    }
    da.needsUpdate = true;

    for (const s of this.splats) {
      if (!s || !s.mesh.visible) continue;
      s.life -= dt;
      s.grow = Math.min(1, s.grow + dt * 5);
      s.mesh.scale.setScalar(s.size * (0.4 + 0.6 * s.grow));
      (s.mesh.material as THREE.MeshStandardMaterial).opacity = Math.min(0.92, s.life / 8);
      if (s.life <= 0) s.mesh.visible = false;
    }
  }
}
