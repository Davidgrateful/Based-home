// The world noticing you: crows that lift off when you come running, boot
// prints in the wet, tins that skitter when kicked, and puddles that gather and
// shine while it rains (and dry out slowly after).
import * as THREE from "three";
import type { Sfx } from "./audio";
import type { Footing } from "./footing";

type Ground = (x: number, z: number) => number;

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

// ------------------------------------------------------------------ boot prints
/** One boot sole: tread blocks, a heel, a little smeared at the toe. */
function printTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.globalAlpha = 0.85;
  g.beginPath();
  g.ellipse(32, 40, 17, 30, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(32, 100, 13, 18, 0, 0, Math.PI * 2);
  g.fill();
  // the tread: lugs pressed deeper
  g.globalCompositeOperation = "destination-out";
  g.globalAlpha = 0.55;
  for (let y = 16; y < 118; y += 9) for (let x = 18; x < 48; x += 9) if (!(y > 72 && y < 84)) g.fillRect(x + ((y / 9) % 2) * 3, y, 4, 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

class Prints {
  private mesh: THREE.InstancedMesh;
  private life: number[] = [];
  private next = 0;
  private readonly n = 48;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);
  private alpha: THREE.InstancedBufferAttribute;
  constructor(scene: THREE.Scene, private ground: Ground) {
    const geo = new THREE.PlaneGeometry(0.13, 0.29).rotateX(-Math.PI / 2);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(this.n), 1);
    geo.setAttribute("aAlpha", this.alpha);
    const mat = new THREE.MeshStandardMaterial({ map: printTexture(), color: 0x1d150d, transparent: true, depthWrite: false, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -3 });
    mat.onBeforeCompile = (s) => {
      s.vertexShader = "attribute float aAlpha;\nvarying float vA;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvA = aAlpha;");
      s.fragmentShader = "varying float vA;\n" + s.fragmentShader.replace("#include <alphatest_fragment>", "diffuseColor.a *= vA;\n#include <alphatest_fragment>");
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, this.n);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
  }
  add(x: number, z: number, yaw: number, side: number) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
    // a little to the side of the centre line, the foot that landed
    const px = x + Math.cos(yaw) * 0.11 * side;
    const pz = z - Math.sin(yaw) * 0.11 * side;
    const e = 0.4;
    const n = new THREE.Vector3(this.ground(px - e, pz) - this.ground(px + e, pz), 2 * e, this.ground(px, pz - e) - this.ground(px, pz + e)).normalize();
    this.q.setFromUnitVectors(this.up, n).multiply(this.q2.setFromAxisAngle(this.up, yaw + (side * 0.06)));
    this.m.compose(new THREE.Vector3(px, this.ground(px, pz) + 0.02, pz), this.q, new THREE.Vector3(side, 1, 1));
    this.mesh.setMatrixAt(i, this.m);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.life[i] = 45;
  }
  update(dt: number, rain: number) {
    for (let i = 0; i < this.mesh.count; i++) {
      // rain fills them in faster
      this.life[i] = Math.max(0, (this.life[i] ?? 0) - dt * (1 + rain * 2));
      this.alpha.setX(i, Math.min(0.75, this.life[i] / 12));
    }
    this.alpha.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ crows
interface Crow {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  peck: number;
  flying: boolean;
  t: number;
}

class Crows {
  private mesh: THREE.InstancedMesh;
  private flock: Crow[] = [];
  private gone = 20;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private rand = rng(777);
  private wing: { value: number }[] = [];
  private flap: THREE.InstancedBufferAttribute;
  constructor(scene: THREE.Scene, private ground: Ground, private sfx: Sfx) {
    // a compact black body, a head, two wings that fold or beat (aWing: how far out)
    const P = [0, 0.12, 0.2, 0, 0.1, -0.22, 0.07, 0.08, 0, -0.07, 0.08, 0, 0, 0.2, 0.16, 0, 0.04, 0, 0.32, 0.1, -0.02, -0.32, 0.1, -0.02, 0, 0.1, -0.34];
    const W = [0, 0, 0.3, 0.3, 0, 0, 1, 1, 0];
    const idx = [0, 2, 1, 0, 1, 3, 0, 4, 2, 0, 3, 4, 2, 5, 1, 3, 1, 5, 2, 6, 1, 3, 1, 7, 1, 8, 2, 1, 3, 8];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute("aWing", new THREE.Float32BufferAttribute(W, 1));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    this.flap = new THREE.InstancedBufferAttribute(new Float32Array(8), 1);
    geo.setAttribute("aFlap", this.flap);
    const mat = new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.55, side: THREE.DoubleSide });
    const time = { value: 0 };
    this.wing.push(time);
    mat.onBeforeCompile = (s) => {
      s.uniforms.uT = time;
      s.vertexShader = "uniform float uT;\nattribute float aWing;\nattribute float aFlap;\n" + s.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        // folded on the ground; beating hard when it lifts off
        float beat = sin(uT * 16.0 + float(gl_InstanceID) * 1.7);
        transformed.y += aWing * mix(-0.02, beat * 0.26, aFlap);
        transformed.x *= mix(0.35, 1.0, max(aFlap, 1.0 - aWing));`,
      );
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, 8);
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }
  /** Land a few somewhere open, in front of where you're heading, out of reach. */
  private settle(at: THREE.Vector3, heading: number, open: (x: number, z: number) => boolean) {
    for (let tries = 0; tries < 12; tries++) {
      const a = heading + (this.rand() - 0.5) * 1.6;
      const r = 16 + this.rand() * 12;
      const cx = at.x + Math.sin(a) * r;
      const cz = at.z + Math.cos(a) * r;
      if (!open(cx, cz)) continue;
      const n = 3 + Math.floor(this.rand() * 4);
      this.flock = [];
      for (let i = 0; i < n; i++) {
        const x = cx + (this.rand() - 0.5) * 4;
        const z = cz + (this.rand() - 0.5) * 4;
        this.flock.push({ pos: new THREE.Vector3(x, this.ground(x, z), z), vel: new THREE.Vector3(), yaw: this.rand() * 6.28, peck: this.rand() * 3, flying: false, t: 0 });
      }
      return;
    }
  }
  /** Something startled them: everybody up, away from `from`. */
  scare(from: THREE.Vector3) {
    let any = false;
    for (const c of this.flock) {
      if (c.flying) continue;
      any = true;
      c.flying = true;
      const away = Math.atan2(c.pos.x - from.x, c.pos.z - from.z) + (this.rand() - 0.5) * 0.9;
      c.vel.set(Math.sin(away) * (4 + this.rand() * 2), 3.5 + this.rand() * 2, Math.cos(away) * (4 + this.rand() * 2));
      c.yaw = away;
      c.t = this.rand() * 0.25;
    }
    if (any && this.flock[0]) {
      const p = this.flock[0].pos;
      // wings all at once, then a caw or two from the leader as it goes
      this.sfx.from(p, () => this.sfx.wings(this.flock.length));
      setTimeout(() => this.sfx.from(p, () => this.sfx.caw()), 280);
      if (this.rand() < 0.6) setTimeout(() => this.sfx.from(p, () => this.sfx.caw(0.8)), 900);
    }
  }
  update(dt: number, t: number, me: THREE.Vector3, speed: number, heading: number, day: boolean, open: (x: number, z: number) => boolean, loud: boolean) {
    this.wing[0].value = t;
    if (!this.flock.length) {
      this.gone -= dt;
      if (this.gone <= 0 && day) {
        this.settle(me, heading, open);
        this.gone = 35 + this.rand() * 40;
      }
    }
    let k = 0;
    for (const c of this.flock) {
      const d = Math.hypot(c.pos.x - me.x, c.pos.z - me.z);
      // you come too close, or come at a run, or a fight starts nearby
      if (!c.flying && (d < 6 || (d < 13 && speed > 6) || (loud && d < 30))) this.scare(me);
      if (c.flying) {
        c.t -= dt;
        if (c.t <= 0) {
          c.vel.y += dt * 1.2;
          c.pos.addScaledVector(c.vel, dt);
        }
      } else {
        // hop, peck, turn
        c.peck -= dt;
        if (c.peck <= 0) {
          c.peck = 0.6 + this.rand() * 2.2;
          if (this.rand() < 0.3) {
            c.yaw += (this.rand() - 0.5) * 2;
            c.pos.x += Math.sin(c.yaw) * 0.25;
            c.pos.z += Math.cos(c.yaw) * 0.25;
            c.pos.y = this.ground(c.pos.x, c.pos.z);
          }
        }
      }
      const pecking = !c.flying && c.peck < 0.25 ? 0.5 : 0;
      this.e.set(c.flying ? -0.35 : pecking, c.yaw, 0, "YXZ");
      this.q.setFromEuler(this.e);
      this.m.compose(c.pos, this.q, new THREE.Vector3(1, 1, 1));
      this.mesh.setMatrixAt(k, this.m);
      this.flap.setX(k, c.flying ? 1 : 0);
      k++;
    }
    this.mesh.count = k;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.flap.needsUpdate = true;
    // gone over the trees
    if (this.flock.length && this.flock.every((c) => c.flying && c.pos.y > this.ground(c.pos.x, c.pos.z) + 30)) this.flock = [];
  }
}

// ------------------------------------------------------------------ tins
interface Tin {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  rest: boolean;
}

class Tins {
  private tins: Tin[] = [];
  constructor(scene: THREE.Scene, private ground: Ground, private sfx: Sfx, spots: { x: number; z: number; n: number }[]) {
    const geo = new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10, 1, false);
    const r = rng(4242);
    const cols = [0x6b5a3f, 0x4c5c4a, 0x7a4a36, 0x8a8a86];
    for (const s of spots)
      for (let i = 0; i < s.n; i++) {
        const mat = new THREE.MeshStandardMaterial({ color: cols[i % cols.length], metalness: 0.75, roughness: 0.5 });
        const mesh = new THREE.Mesh(geo, mat);
        const x = s.x + (r() - 0.5) * 5;
        const z = s.z + (r() - 0.5) * 5;
        mesh.position.set(x, this.ground(x, z) + 0.045, z);
        // most of them lying on their side, a few upright
        mesh.rotation.set(r() < 0.7 ? Math.PI / 2 : 0, r() * 6.28, 0);
        mesh.castShadow = true;
        scene.add(mesh);
        this.tins.push({ mesh, vel: new THREE.Vector3(), spin: new THREE.Vector3(), rest: true });
      }
  }
  /** Feet and bodies passing through kick them along. */
  update(dt: number, movers: { pos: THREE.Vector3; vx: number; vz: number }[]) {
    for (const t of this.tins) {
      const p = t.mesh.position;
      for (const m of movers) {
        const dx = p.x - m.pos.x;
        const dz = p.z - m.pos.z;
        const d = Math.hypot(dx, dz);
        const sp = Math.hypot(m.vx, m.vz);
        if (d < 0.45 && sp > 0.8 && Math.abs(p.y - m.pos.y) < 0.6) {
          const k = Math.min(1.4, sp / 5);
          t.vel.set(m.vx * 0.7 + (dx / d) * 1.5, 1.2 + Math.random() * 1.4 * k, m.vz * 0.7 + (dz / d) * 1.5);
          t.spin.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 18);
          if (t.rest) this.sfx.from(p, () => this.sfx.tin(k));
          t.rest = false;
        }
      }
      if (t.rest) continue;
      t.vel.y -= 18 * dt;
      p.addScaledVector(t.vel, dt);
      t.mesh.rotation.x += t.spin.x * dt;
      t.mesh.rotation.y += t.spin.y * dt;
      t.mesh.rotation.z += t.spin.z * dt;
      const g = this.ground(p.x, p.z) + 0.045;
      if (p.y < g) {
        p.y = g;
        if (Math.abs(t.vel.y) > 1.2) this.sfx.from(p, () => this.sfx.tin(Math.min(1, Math.abs(t.vel.y) / 5) * 0.6));
        t.vel.y = -t.vel.y * 0.3;
        t.vel.x *= 0.6;
        t.vel.z *= 0.6;
        t.spin.multiplyScalar(0.5);
        if (Math.hypot(t.vel.x, t.vel.z) < 0.15 && Math.abs(t.vel.y) < 0.5) {
          t.rest = true;
          // settle on its side
          t.mesh.rotation.x = Math.PI / 2;
          t.mesh.rotation.z = 0;
        }
      }
    }
  }
}

// ------------------------------------------------------------------ puddles
class Puddles {
  private wet = 0;
  private base: THREE.Matrix4[] = [];
  private tmp = new THREE.Matrix4();
  private s = new THREE.Matrix4();
  private mat: THREE.MeshStandardMaterial;
  constructor(private mesh: THREE.InstancedMesh) {
    this.mat = mesh.material as THREE.MeshStandardMaterial;
    for (let i = 0; i < mesh.count; i++) {
      const m = new THREE.Matrix4();
      mesh.getMatrixAt(i, m);
      this.base.push(m);
    }
  }
  update(dt: number, rain: number) {
    // fills while it rains, dries out over a couple of minutes after
    const was = this.wet;
    this.wet = THREE.MathUtils.clamp(this.wet + (rain > 0.15 ? rain * dt / 40 : -dt / 150), 0, 1);
    if (Math.abs(was - this.wet) < 1e-5 && this.wet === 0) return;
    const w = this.wet;
    this.mat.roughness = THREE.MathUtils.lerp(0.22, 0.03, w);
    this.mat.color.setScalar(THREE.MathUtils.lerp(1, 0.6, w));
    this.mat.envMapIntensity = 1 + w * 1.5;
    const k = 1 + w * 0.55;
    for (let i = 0; i < this.base.length; i++) {
      this.s.makeScale(k, 1, k);
      this.tmp.copy(this.base[i]).multiply(this.s);
      this.mesh.setMatrixAt(i, this.tmp);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  get wetness() {
    return this.wet;
  }
}

// ------------------------------------------------------------------ the lot
export class Reactive {
  private prints: Prints;
  private crows: Crows;
  private tins: Tins;
  private puddles: Puddles | null;
  private side = 1;

  constructor(scene: THREE.Scene, ground: Ground, sfx: Sfx, o: { mud?: THREE.InstancedMesh; tins: { x: number; z: number; n: number }[] }) {
    this.prints = new Prints(scene, ground);
    this.crows = new Crows(scene, ground, sfx);
    this.tins = new Tins(scene, ground, sfx, o.tins);
    this.puddles = o.mud ? new Puddles(o.mud) : null;
  }

  /** How wet the ground is (0 dry … 1 after a long rain). */
  get wet() {
    return this.puddles?.wetness ?? 0;
  }

  /** A footfall: on soft wet ground it leaves a print. */
  step(x: number, z: number, yaw: number, kind: Footing, rainWet: number) {
    this.side = -this.side;
    const soft = kind === "dirt" || kind === "grass" || kind === "ash";
    const wet = Math.max(rainWet, this.wet);
    if ((soft && wet > 0.25) || kind === "shallow") this.prints.add(x, z, yaw, this.side);
  }

  /** Something loud happened (a fight, a shot): anything nearby takes off. */
  startle(at: THREE.Vector3) {
    this.crows.scare(at);
  }

  update(
    dt: number,
    t: number,
    o: {
      me: THREE.Vector3;
      speed: number;
      heading: number;
      day: boolean;
      rain: number;
      fight: boolean;
      open: (x: number, z: number) => boolean;
      movers: { pos: THREE.Vector3; vx: number; vz: number }[];
    },
  ) {
    this.prints.update(dt, o.rain);
    this.crows.update(dt, t, o.me, o.speed, o.heading, o.day, o.open, o.fight);
    this.tins.update(dt, o.movers);
    this.puddles?.update(dt, o.rain);
  }
}
