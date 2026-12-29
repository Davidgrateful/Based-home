// Small things far away: a tin at 80 m is a pixel or two, but it still costs a
// draw call (and the shadow pass, and every post pass that re-renders depth).
// Every so often, anything small enough to vanish at its distance is moved to a
// layer the camera doesn't render. Its `visible` flag is never touched, so the
// story code that shows and hides things keeps working; it comes back the
// moment you're close enough to see it.
//
// Anything at all, characters and buildings included, is culled the same way
// once it lies wholly past the point where the fog is opaque: the valley's
// people and houses seen from a farm 600 m off are fog-coloured pixels that
// still cost a draw each.
import * as THREE from "three";

const HIDDEN = 6;
/** a mesh is drawn while its radius covers more than about this many radians */
const MIN_ANGLE = 0.011;

export class FarCull {
  private t = 0;
  private sphere = new THREE.Sphere();
  culled = 0;
  /** the fog rule (off only to compare, from the debug hook) */
  fog = true;
  constructor(private scene: THREE.Scene, private low: boolean) {}

  update(dt: number, cam: THREE.Vector3) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.4;
    const k = this.low ? 1.45 : 1.2;
    // exp2 fog leaves under 1/255 of a colour past 2.35 / density; a margin
    // for the 0.4 s between passes (a car covers 7 m of it)
    const fog = this.scene.fog as THREE.FogExp2 | null;
    const fogCut = this.fog && fog && fog.density > 0 ? 2.6 / fog.density + 15 : Infinity;
    let n = 0;
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
      // only meshes on the plain default layer (shadow-only casters and the like are left alone)
      const L = m.layers.mask;
      if (L !== 1 && L !== 1 << HIDDEN) return;
      const g = m.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      this.sphere.copy(g.boundingSphere!).applyMatrix4(m.matrixWorld);
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      // behind the fog: gone, unless it's drawn through the fog (the sky, beacons)
      if (fogCut < Infinity && mats.every((x) => (x as THREE.MeshBasicMaterial).fog !== false && !(x as THREE.ShaderMaterial).isShaderMaterial)) {
        // a skinned body's sphere is its bind pose: allow for the limbs
        const pad = (m as THREE.SkinnedMesh).isSkinnedMesh ? 3 : 0;
        if (this.sphere.center.distanceTo(cam) - this.sphere.radius - pad > fogCut) {
          m.layers.mask = 1 << HIDDEN;
          n++;
          return;
        }
      }
      if ((m as THREE.SkinnedMesh).isSkinnedMesh || m.userData.noCull) {
        if (L !== 1) m.layers.mask = 1;
        return;
      }
      let char = false;
      for (let a: THREE.Object3D | null = m.parent; a; a = a.parent) if (a.userData.noCull) char = true; // characters
      if (char) {
        if (L !== 1) m.layers.mask = 1;
        return;
      }
      const r = this.sphere.radius;
      if (r > 2.5) {
        // big things (buildings, the plane, rocks) draw while the fog lets them
        if (L !== 1) m.layers.mask = 1;
        return;
      }
      // lights in the dark (unlit or glowing things) are meant to be seen from afar
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      if ((mat as unknown as THREE.MeshBasicMaterial).isMeshBasicMaterial || (mat.emissive && mat.emissiveIntensity > 0 && mat.emissive.getHex() !== 0)) {
        if (L !== 1) m.layers.mask = 1;
        return;
      }
      const d = this.sphere.center.distanceTo(cam);
      const far = d > Math.max(30, (r / MIN_ANGLE) * (1 / k));
      m.layers.mask = far ? 1 << HIDDEN : 1;
      if (far) n++;
    });
    this.culled = n;
  }
}

/**
 * Phones: every lit surface pays for every point light in view, per pixel. Near
 * the wreck that was 26 (fires, lamps, flares), which alone cost more than the
 * rest of the frame. On LOW the real lights are moved to a layer the camera
 * doesn't render (their `visible`, colour and intensity stay theirs, so game
 * code that flickers or switches them keeps working) and a fixed set of stand-in
 * lights copies the few that matter most where you stand: brightness over
 * distance squared. The stand-ins never change in number, so no shader is ever
 * rebuilt when a fire is lit or a lamp goes out.
 */
const POOLED = 5;
export class LightBudget {
  private slots: THREE.PointLight[] = [];
  private t = 0;
  private real = new Set<THREE.PointLight>();
  private tmp = new THREE.Vector3();
  constructor(private scene: THREE.Scene, private size: number) {
    for (let i = 0; i < size; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 2);
      l.userData.slot = true;
      this.slots.push(l);
      scene.add(l);
    }
    // a light made later (a fire lit, a place built as you reach it) joins on its
    // first matrix update, which the renderer runs before it gathers the lights:
    // it is never counted for a frame, so no shader is rebuilt for it
    const real = this.real;
    const proto = THREE.PointLight.prototype as THREE.PointLight & { __pooled?: boolean };
    if (!proto.__pooled) {
      proto.__pooled = true;
      const orig = proto.updateMatrixWorld;
      proto.updateMatrixWorld = function (this: THREE.PointLight, force?: boolean) {
        if (!this.userData.slot && !real.has(this)) {
          // only lights in the game's world (a menu or preview scene keeps its own)
          let root: THREE.Object3D = this;
          while (root.parent) root = root.parent;
          if (root === scene) {
            this.layers.set(POOLED);
            real.add(this);
          }
        }
        return orig.call(this, force);
      };
    }
    scene.traverse((o) => {
      const l = o as THREE.PointLight;
      if (l.isPointLight && !l.userData.slot) {
        l.layers.set(POOLED);
        real.add(l);
      }
    });
  }
  update(dt: number, cam: THREE.Vector3) {
    // re-pick a few times a second; copy the picked lights' values every frame
    // so a flickering fire still flickers
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.25;
      const score = (l: THREE.PointLight) => {
        if (l.intensity <= 0) return -1;
        let q: THREE.Object3D | null = l;
        let root: THREE.Object3D = l;
        while (q) {
          if (!q.visible) return -1;
          root = q;
          q = q.parent;
        }
        if (root !== this.scene) {
          // taken out of the world: give it back its own layer
          this.real.delete(l);
          l.layers.set(0);
          return -1;
        }
        l.getWorldPosition(this.tmp);
        const d2 = this.tmp.distanceToSquared(cam);
        if (l.distance > 0 && d2 > (l.distance + 4) ** 2) return -1; // can't reach anything you see
        return l.intensity / (1 + d2);
      };
      const picked = [...this.real]
        .map((l) => [l, score(l)] as const)
        .filter((e) => e[1] > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, this.size);
      for (let i = 0; i < this.size; i++) this.slots[i].userData.src = picked[i]?.[0] ?? null;
    }
    for (const s of this.slots) {
      const src = s.userData.src as THREE.PointLight | null;
      if (!src) {
        s.intensity = 0;
        continue;
      }
      src.getWorldPosition(s.position);
      s.color.copy(src.color);
      s.intensity = src.intensity;
      s.distance = src.distance;
      s.decay = src.decay;
    }
  }
}
