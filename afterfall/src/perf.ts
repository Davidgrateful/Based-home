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
