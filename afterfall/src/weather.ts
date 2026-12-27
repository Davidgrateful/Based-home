// The air itself: rain when the weather turns, and what hangs in the air in
// each place. Every region carries its own: ash still coming down over the
// Fallsite, spores and dropped leaves in the Blackwood, cold blue motes rising
// off the Scar, dust in the sun at the Watch, fireflies at the Old Camp after
// dark, birds over the open ground by day. All of it lives in a small box that
// follows the camera, fades in and out as you cross from one place to the
// next, and costs a few draw calls.

import * as THREE from "three";
import { LOW } from "./ctx";
import { gustAt, wind } from "./wind";
import { heightAt } from "./world";

// ------------------------------------------------------------------ what each place has in the air
type Kind = "ash" | "spore" | "mote" | "firefly" | "dust" | "leaf" | "snow";
type Mix = Partial<Record<Kind, number>>;
const PLACES: Record<string, Mix> = {
  fallsite: { ash: 0.8, dust: 0.4, firefly: 0.35, leaf: 0.2 },
  blackwood: { spore: 1, leaf: 1, firefly: 0.15 },
  scar: { mote: 1, ash: 0.15 },
  station: { dust: 1, leaf: 0.15 },
  oldcamp: { firefly: 1, ash: 0.35, leaf: 0.4 },
  towers: { dust: 0.6, mote: 0.4 },
  warden: { ash: 0.4, mote: 0.25 },
  settlement: { firefly: 0.9, spore: 0.3, leaf: 0.35 },
  basin: { mote: 1 },
  choir: { dust: 0.8 },
  open: { dust: 0.45, firefly: 0.45, leaf: 0.3 },
};
/** Where birds go: open sky over open ground. */
const BIRDS: Record<string, number> = { fallsite: 1, station: 1, towers: 1, open: 1, oldcamp: 0.6, settlement: 0.5 };

// ------------------------------------------------------------------ soft points
interface Spec {
  n: number;
  color: number;
  size: number; // metres
  additive: boolean;
  box: [number, number]; // half-width, half-height around the camera
  opacity: number;
}
const SPECS: Record<Exclude<Kind, "leaf">, Spec> = {
  ash: { n: 220, color: 0x7a7571, size: 0.05, additive: false, box: [14, 7], opacity: 0.85 },
  spore: { n: 170, color: 0xd6e6c4, size: 0.045, additive: true, box: [12, 5], opacity: 0.55 },
  mote: { n: 190, color: 0x6fe2ff, size: 0.07, additive: true, box: [15, 7], opacity: 0.9 },
  firefly: { n: 70, color: 0xd9f26a, size: 0.09, additive: true, box: [16, 3], opacity: 1 },
  dust: { n: 200, color: 0xfff0cc, size: 0.025, additive: true, box: [10, 4], opacity: 0.45 },
  // aggregated flakes are 5-20 mm across and fall at about a metre a second
  snow: { n: 900, color: 0xf3f5f8, size: 0.018, additive: false, box: [16, 9], opacity: 0.92 },
};

const pointsMat = (spec: Spec) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: spec.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uColor: { value: new THREE.Color(spec.color) }, uSize: { value: spec.size }, uScale: { value: 600 }, uOpacity: { value: 0 } },
    vertexShader: `attribute float aA; attribute float aS; varying float vA; uniform float uSize; uniform float uScale;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uSize * aS * uScale / max(-mv.z, 0.1), 1.0, 48.0); vA = aA; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying float vA;
      void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c);
        float a = smoothstep(0.5, 0.05, d) * vA * uOpacity; if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a); }`,
  });

class Drift {
  readonly pts: THREE.Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private seed: Float32Array;
  private alpha: Float32Array;
  weight = 0;
  constructor(
    readonly kind: Exclude<Kind, "leaf">,
    readonly spec: Spec,
    scene: THREE.Scene,
  ) {
    const n = LOW ? Math.ceil(spec.n * 0.5) : spec.n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.seed = new Float32Array(n);
    this.alpha = new Float32Array(n);
    const size = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.seed[i] = Math.random();
      size[i] = 0.55 + Math.random() * 0.9;
      this.pos[i * 3] = (Math.random() * 2 - 1) * spec.box[0];
      this.pos[i * 3 + 1] = (Math.random() * 2 - 1) * spec.box[1];
      this.pos[i * 3 + 2] = (Math.random() * 2 - 1) * spec.box[0];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aA", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aS", new THREE.BufferAttribute(size, 1));
    this.pts = new THREE.Points(g, pointsMat(spec));
    this.pts.frustumCulled = false;
    this.pts.visible = false;
    this.pts.renderOrder = 2;
    scene.add(this.pts);
    this.placed = false;
  }
  private placed: boolean;

  update(dt: number, t: number, c: THREE.Vector3, scale: number) {
    const on = this.weight > 0.01;
    this.pts.visible = on;
    if (!on) {
      this.placed = false;
      return;
    }
    const m = this.pts.material as THREE.ShaderMaterial;
    m.uniforms.uOpacity.value = this.spec.opacity * THREE.MathUtils.clamp(this.weight, 0, 1);
    m.uniforms.uScale.value = scale;
    const [R, H] = this.spec.box;
    const p = this.pos;
    const v = this.vel;
    const n = this.seed.length;
    const wd = wind.uDir.value;
    const g = gustAt(c.x, c.z);
    for (let i = 0; i < n; i++) {
      const s = this.seed[i];
      const k = i * 3;
      // first frame in a place: scatter around the camera rather than streaming in
      if (!this.placed) {
        p[k] = c.x + (Math.random() * 2 - 1) * R;
        p[k + 1] = c.y + (Math.random() * 2 - 1) * H;
        p[k + 2] = c.z + (Math.random() * 2 - 1) * R;
      }
      let a = 1;
      switch (this.kind) {
        case "ash": // grey flakes, tumbling down on the wind
          v[k] = wd.x * g * 1.6 + Math.sin(t * 1.3 + s * 40) * 0.25;
          v[k + 1] = -0.28 - s * 0.25 + Math.sin(t * 2.1 + s * 17) * 0.12;
          v[k + 2] = wd.y * g * 1.6 + Math.cos(t * 1.1 + s * 31) * 0.25;
          break;
        case "spore": // hang in the still air under the canopy, barely falling
          v[k] = Math.sin(t * 0.31 + s * 50) * 0.08 + wd.x * g * 0.15;
          v[k + 1] = Math.sin(t * 0.23 + s * 90) * 0.05 - 0.02;
          v[k + 2] = Math.cos(t * 0.27 + s * 70) * 0.08 + wd.y * g * 0.15;
          a = 0.45 + 0.55 * Math.max(0, Math.sin(t * 0.8 + s * 60)); // catching the light as they turn
          break;
        case "mote": // cold sparks rising off wrong ground
          v[k] = Math.sin(t * 0.5 + s * 30) * 0.15;
          v[k + 1] = 0.18 + s * 0.35;
          v[k + 2] = Math.cos(t * 0.45 + s * 20) * 0.15;
          a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (2 + s * 3) + s * 80));
          break;
        case "firefly": { // low over the grass, wandering, each blinking on its own clock
          v[k] = Math.sin(t * 0.7 + s * 40) * 0.6;
          v[k + 2] = Math.cos(t * 0.6 + s * 25) * 0.6;
          const ground = heightAt(p[k], p[k + 2]);
          const want = ground + 0.4 + s * 1.8 + Math.sin(t * 0.9 + s * 12) * 0.3;
          v[k + 1] = (want - p[k + 1]) * 1.5;
          const ph = (t * (0.35 + s * 0.3) + s * 7) % 1;
          a = ph < 0.18 ? Math.sin((ph / 0.18) * Math.PI) : 0.04;
          break;
        }
        case "snow": { // falling at their terminal speed, carried on the wind, each wobbling as it goes
          const fall = 0.75 + s * 0.6;
          v[k] = wd.x * g * 1.3 + Math.sin(t * (0.9 + s) + s * 50) * 0.3;
          v[k + 1] = -fall;
          v[k + 2] = wd.y * g * 1.3 + Math.cos(t * (0.8 + s) + s * 30) * 0.3;
          break;
        }
        case "dust": // specks turning in a shaft of sun
          v[k] = Math.sin(t * 0.4 + s * 60) * 0.05 + wd.x * g * 0.3;
          v[k + 1] = Math.sin(t * 0.3 + s * 40) * 0.04;
          v[k + 2] = Math.cos(t * 0.35 + s * 50) * 0.05 + wd.y * g * 0.3;
          a = 0.5 + 0.5 * Math.sin(t * 1.2 + s * 90);
          break;
      }
      p[k] += v[k] * dt;
      p[k + 1] += v[k + 1] * dt;
      p[k + 2] += v[k + 2] * dt;
      // keep the box around the camera: what leaves one side comes in the other
      const dx = p[k] - c.x;
      const dz = p[k + 2] - c.z;
      if (dx > R) p[k] -= 2 * R;
      else if (dx < -R) p[k] += 2 * R;
      if (dz > R) p[k + 2] -= 2 * R;
      else if (dz < -R) p[k + 2] += 2 * R;
      const dy = p[k + 1] - c.y;
      if (this.kind !== "firefly") {
        if (dy > H) p[k + 1] -= 2 * H;
        else if (dy < -H) p[k + 1] += 2 * H;
      }
      // fade at the edges of the box so nothing pops
      const edge = Math.min(1, (R - Math.abs(p[k] - c.x)) / 3, (R - Math.abs(p[k + 2] - c.z)) / 3);
      const near = Math.min(1, Math.hypot(p[k] - c.x, p[k + 1] - c.y, p[k + 2] - c.z) / 1.2); // never a blob on the lens
      this.alpha[i] = Math.max(0, edge) * near * a;
    }
    this.placed = true;
    const geo = this.pts.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aA.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ leaves
class Leaves {
  readonly mesh: THREE.InstancedMesh;
  private p: THREE.Vector3[] = [];
  private spin: THREE.Vector3[] = [];
  private rot: THREE.Euler[] = [];
  weight = 0;
  private readonly R = 11;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private one = new THREE.Vector3(1, 1, 1);
  constructor(scene: THREE.Scene) {
    const n = LOW ? 30 : 60;
    const geo = new THREE.PlaneGeometry(0.085, 0.055);
    geo.translate(0, 0, 0);
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    const tones = [0x6b4a2a, 0x8a5a2e, 0x5a5a2a, 0x7a3a24, 0x4a5530];
    for (let i = 0; i < n; i++) {
      this.p.push(new THREE.Vector3(9e9, 0, 0));
      this.spin.push(new THREE.Vector3(Math.random() * 6 - 3, Math.random() * 4 - 2, Math.random() * 6 - 3));
      this.rot.push(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      this.mesh.setColorAt(i, new THREE.Color(tones[i % tones.length]).multiplyScalar(0.8 + Math.random() * 0.4));
    }
    scene.add(this.mesh);
  }
  update(dt: number, t: number, c: THREE.Vector3) {
    // weight eases toward its target and can dip under 0: a negative count is a GL error every frame
    const n = Math.round(this.p.length * THREE.MathUtils.clamp(this.weight, 0, 1));
    this.mesh.count = n;
    if (!n) return;
    const wd = wind.uDir.value;
    for (let i = 0; i < n; i++) {
      const p = this.p[i];
      const ground = heightAt(p.x, p.z);
      if (Math.abs(p.x - c.x) > this.R || Math.abs(p.z - c.z) > this.R || p.y < ground - 0.05 || p.y > c.y + 14) {
        // a new one lets go somewhere up in the canopy
        p.set(c.x + (Math.random() * 2 - 1) * this.R, c.y + 3 + Math.random() * 8, c.z + (Math.random() * 2 - 1) * this.R);
      }
      const g = gustAt(p.x, p.z);
      const settled = p.y - ground < 0.03;
      if (!settled) {
        const s = i * 1.37;
        p.x += (wd.x * g * 1.8 + Math.sin(t * 1.8 + s) * 0.45) * dt;
        p.z += (wd.y * g * 1.8 + Math.cos(t * 1.5 + s) * 0.45) * dt;
        p.y -= (0.55 + Math.sin(t * 2.4 + s) * 0.3) * dt;
        const r = this.rot[i];
        const sp = this.spin[i];
        r.x += sp.x * dt;
        r.y += sp.y * dt;
        r.z += sp.z * dt;
      } else if (g > 1.1 && Math.random() < dt * 0.5) p.y += 0.6; // a gust picks it back up
      this.q.setFromEuler(this.rot[i]);
      this.m.compose(p, this.q, this.one);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ rain
class Rain {
  readonly lines: THREE.LineSegments;
  private drops: Float32Array; // x,y,z per drop
  private pos: Float32Array;
  private readonly R = 18;
  amount = 0;
  constructor(scene: THREE.Scene) {
    const n = LOW ? 500 : 1300;
    this.drops = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      this.drops[i * 3] = (Math.random() * 2 - 1) * this.R;
      this.drops[i * 3 + 1] = Math.random() * 20;
      this.drops[i * 3 + 2] = (Math.random() * 2 - 1) * this.R;
    }
    this.pos = new Float32Array(n * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xa8b4c2, transparent: true, opacity: 0, depthWrite: false }));
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    scene.add(this.lines);
  }
  private placed = false;
  update(dt: number, c: THREE.Vector3, light: number) {
    const on = this.amount > 0.02;
    this.lines.visible = on;
    if (!on) {
      this.placed = false;
      return;
    }
    const mat = this.lines.material as THREE.LineBasicMaterial;
    mat.opacity = Math.min(1, this.amount) * (0.22 + 0.25 * light);
    const wd = wind.uDir.value;
    const g = wind.uGust.value;
    const vx = wd.x * g * 3.2;
    const vz = wd.y * g * 3.2;
    const vy = -17;
    const len = 0.045; // seconds of travel the streak shows
    const d = this.drops;
    const R = this.R;
    // fewer drops in a drizzle: the rest sit out of sight
    const live = Math.floor((d.length / 3) * Math.min(1, this.amount));
    for (let i = 0; i < d.length / 3; i++) {
      const k = i * 3;
      if (!this.placed) {
        d[k] = c.x + (Math.random() * 2 - 1) * R;
        d[k + 1] = c.y - 4 + Math.random() * 18;
        d[k + 2] = c.z + (Math.random() * 2 - 1) * R;
      }
      d[k] += vx * dt;
      d[k + 1] += vy * dt;
      d[k + 2] += vz * dt;
      const dx = d[k] - c.x;
      const dz = d[k + 2] - c.z;
      if (dx > R) d[k] -= 2 * R;
      else if (dx < -R) d[k] += 2 * R;
      if (dz > R) d[k + 2] -= 2 * R;
      else if (dz < -R) d[k + 2] += 2 * R;
      if (d[k + 1] < c.y - 6) d[k + 1] += 20;
      const o = i * 6;
      const hide = i >= live ? 1e5 : 0;
      this.pos[o] = d[k];
      this.pos[o + 1] = d[k + 1] + hide;
      this.pos[o + 2] = d[k + 2];
      this.pos[o + 3] = d[k] - vx * len;
      this.pos[o + 4] = d[k + 1] - vy * len + hide;
      this.pos[o + 5] = d[k + 2] - vz * len;
    }
    this.placed = true;
    this.lines.geometry.attributes.position.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ birds
class Birds {
  readonly mesh: THREE.InstancedMesh;
  private readonly n = 9;
  private a = Math.random() * 6;
  private cx = 0;
  private cz = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3(1.7, 1.7, 1.7);
  private up = new THREE.Vector3(0, 1, 0);
  private v = new THREE.Vector3();
  weight = 0;
  constructor(scene: THREE.Scene) {
    // a body and two swept wings; aWing is how far out along the wing (flaps more)
    const P = [0, 0, 0.32, 0, 0, -0.18, 0.06, 0, 0.02, -0.06, 0, 0.02, 0.5, 0, -0.08, 0.08, 0, 0.1, -0.5, 0, -0.08, -0.08, 0, 0.1];
    const W = [0, 0, 0.15, 0.15, 1, 0.2, 1, 0.2];
    const idx = [0, 2, 1, 0, 1, 3, 2, 4, 5, 2, 1, 4, 3, 6, 7, 3, 1, 6];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute("aWing", new THREE.Float32BufferAttribute(W, 1));
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ color: 0x17191d, side: THREE.DoubleSide });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = wind.uTime;
      s.vertexShader = "uniform float uTime;\nattribute float aWing;\n" + s.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.3;
        // flap, flap, flap, glide
        float flap = mix(0.12, 1.0, step(0.0, sin(uTime * 0.55 + ph)));
        transformed.y += sin(uTime * 11.0 + ph * 5.0) * aWing * 0.28 * flap;`,
      );
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, this.n);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  update(dt: number, t: number, c: THREE.Vector3) {
    const on = this.weight > 0.35;
    if (!on) {
      this.mesh.visible = false;
      return;
    }
    if (!this.mesh.visible) {
      // a new flock comes in from somewhere
      this.cx = c.x;
      this.cz = c.z;
    }
    this.mesh.visible = true;
    // the flock's circle drifts after you, slowly
    this.cx += (c.x - this.cx) * Math.min(1, dt * 0.05);
    this.cz += (c.z - this.cz) * Math.min(1, dt * 0.05);
    this.a += dt * 0.07;
    const r = 55;
    const base = heightAt(this.cx, this.cz) + 38;
    for (let i = 0; i < this.n; i++) {
      // a loose, breathing V behind the leader
      const row = Math.ceil(i / 2);
      const side = i === 0 ? 0 : i % 2 ? 1 : -1;
      const a = this.a - row * 0.035 + Math.sin(t * 0.4 + i) * 0.006;
      const rr = r + side * row * 1.8 + Math.sin(t * 0.3 + i * 2) * 0.8;
      const x = this.cx + Math.cos(a) * rr;
      const z = this.cz + Math.sin(a) * rr;
      const y = base + Math.sin(t * 0.25 + i * 1.3) * 1.5 + row * 0.3;
      this.v.set(-Math.sin(a), 0, Math.cos(a)); // heading: along the circle
      this.q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.v);
      // bank into the turn
      this.q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.22));
      this.m.compose(new THREE.Vector3(x, y, z), this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    void this.up;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ the whole sky's worth
export class Weather {
  private drifts: Drift[];
  private leaves: Leaves;
  private rain: Rain;
  private birds: Birds;
  private target: Mix = {};
  private birdTarget = 0;
  /** turn the whole thing off (cutscenes indoors, the cockpit) */
  enabled = true;

  constructor(scene: THREE.Scene) {
    this.drifts = (Object.keys(SPECS) as (keyof typeof SPECS)[]).map((k) => new Drift(k, SPECS[k], scene));
    this.leaves = new Leaves(scene);
    this.rain = new Rain(scene);
    this.birds = new Birds(scene);
  }

  /**
   * @param place   region id (regions.ts), or null for open country
   * @param day     0 night .. 1 day
   * @param rain    0..1
   * @param indoor  under a roof: no rain, no birds
   */
  update(dt: number, t: number, cam: THREE.PerspectiveCamera, place: string | null, day: number, rain: number, indoor = false, snow = 0) {
    const c = cam.position;
    const mix = this.enabled && !indoor ? (PLACES[place ?? "open"] ?? PLACES.open) : {};
    const night = 1 - THREE.MathUtils.smoothstep(day, 0.25, 0.55);
    const sunny = THREE.MathUtils.smoothstep(day, 0.35, 0.75);
    const wet = 1 - Math.min(1, rain * 1.5);
    this.target = {
      ash: (mix.ash ?? 0) * (0.4 + 0.6 * wet),
      spore: (mix.spore ?? 0) * wet,
      mote: mix.mote ?? 0,
      firefly: (mix.firefly ?? 0) * night * wet,
      dust: (mix.dust ?? 0) * sunny * wet,
      leaf: mix.leaf ?? 0,
      snow: this.enabled && !indoor ? snow : 0,
    };
    // cross-fade over a couple of seconds as you walk from one place into the next
    const k = Math.min(1, dt * 0.6);
    for (const d of this.drifts) d.weight += ((this.target[d.kind] ?? 0) - d.weight) * k;
    this.leaves.weight += ((this.target.leaf ?? 0) - this.leaves.weight) * k;
    this.birdTarget = this.enabled && !indoor ? (BIRDS[place ?? "open"] ?? 0) * sunny * wet : 0;
    this.birds.weight += (this.birdTarget - this.birds.weight) * Math.min(1, dt * 0.3);
    // above the snowline the rain comes down as snow
    this.rain.amount += ((this.enabled && !indoor ? rain * (1 - Math.min(1, snow * 1.5)) : 0) - this.rain.amount) * Math.min(1, dt * 0.8);

    // pixels per metre at 1 m, for the point sizes
    const scale = (innerHeight * Math.min(devicePixelRatio, 2)) / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
    for (const d of this.drifts) d.update(dt, t, c, scale);
    this.leaves.update(dt, t, c);
    this.rain.update(dt, c, 0.35 + 0.65 * day);
    this.birds.update(dt, t, c);
  }

  /** How hard it's raining where you are (0..1), for the sound of it. */
  get raining() {
    return this.rain.amount;
  }
}
