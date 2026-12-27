// The streak a swung blade leaves on the eye: a short ribbon between the
// head of the weapon and a point down its haft, laid down while the blow is
// in the air and gone a tenth of a second later. Kept faint and grey, the
// way motion reads on film, not a glowing arc.

import * as THREE from "three";

const N = 16; // samples kept
const LIFE = 0.12; // seconds a sample lasts

export class SwingTrail {
  private pos = new Float32Array(N * 2 * 3);
  private alpha = new Float32Array(N * 2);
  private times = new Float32Array(N).fill(-1);
  private head = 0;
  private clock = 0;
  private mesh: THREE.Mesh;
  private obj: THREE.Object3D | null = null;
  private tip = new THREE.Vector3();
  private base = new THREE.Vector3();
  private live = false;
  /** 0..1: how strong the streak is (a heavy, a charged blow) */
  strength = 1;

  constructor(scene: THREE.Scene) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aA", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < N - 1; i++) {
      const a = i * 2;
      const b = (i + 1) * 2;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(0xd8d6d0) }, uOp: { value: 0.22 } },
      vertexShader: `attribute float aA; varying float vA;
        void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uOp; varying float vA;
        void main(){ if (vA < 0.003) discard; gl_FragColor = vec4(uColor, vA * uOp); }`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Follow this weapon (its far end is the head). */
  attach(obj: THREE.Object3D | null) {
    this.obj = obj;
    if (!obj) return;
    obj.updateWorldMatrix(true, true);
    const inv = obj.matrixWorld.clone().invert();
    const box = new THREE.Box3();
    const b = new THREE.Box3();
    obj.traverse((c) => {
      const mesh = c as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      b.copy(mesh.geometry.boundingBox!).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
      box.union(b);
    });
    if (box.isEmpty()) {
      this.tip.set(0, 0.8, 0);
      this.base.set(0, 0.45, 0);
      return;
    }
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const ax = size.x > size.y && size.x > size.z ? "x" : size.y > size.z ? "y" : "z";
    const half = size[ax] / 2;
    // the head is the end further from the hand (the group's origin)
    const sign = Math.abs(c[ax] + half) > Math.abs(c[ax] - half) ? 1 : -1;
    this.tip.copy(c);
    this.tip[ax] = c[ax] + sign * half;
    this.base.copy(this.tip);
    this.base[ax] = this.tip[ax] - sign * size[ax] * 0.42;
  }

  update(dt: number, active: boolean) {
    this.clock += dt;
    if (active && this.obj) {
      this.obj.updateWorldMatrix(true, false);
      const i = this.head;
      const t = this.tip.clone().applyMatrix4(this.obj.matrixWorld);
      const b = this.base.clone().applyMatrix4(this.obj.matrixWorld);
      // a fresh swing: no stale samples to stretch a wedge back to
      if (!this.live) for (let k = 0; k < N; k++) this.pos.set([b.x, b.y, b.z, t.x, t.y, t.z], k * 6);
      this.pos.set([b.x, b.y, b.z, t.x, t.y, t.z], i * 6);
      this.times[i] = this.clock;
      this.head = (i + 1) % N;
      this.live = true;
    }
    if (!this.live) return;
    // lay the samples out oldest to newest along the strip
    let any = false;
    const src = this.pos.slice();
    const srcT = this.times.slice();
    for (let k = 0; k < N; k++) {
      const j = (this.head + k) % N; // oldest first
      const age = srcT[j] < 0 ? LIFE : this.clock - srcT[j];
      const a = Math.max(0, 1 - age / LIFE) * this.strength;
      if (a > 0) any = true;
      for (let q = 0; q < 6; q++) this.pos[k * 6 + q] = src[j * 6 + q];
      this.times[k] = srcT[j];
      this.alpha[k * 2] = a * 0.15; // the haft end barely shows
      this.alpha[k * 2 + 1] = a;
    }
    this.head = 0;
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aA.needsUpdate = true;
    this.mesh.visible = any;
    if (!any) {
      this.live = false;
      this.times.fill(-1);
    }
  }
}
