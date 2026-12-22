// Small things far away: a tin at 80 m is a pixel or two, but it still costs a
// draw call (and the shadow pass, and every post pass that re-renders depth).
// Every so often, anything small enough to vanish at its distance is moved to a
// layer the camera doesn't render. Its `visible` flag is never touched, so the
// story code that shows and hides things keeps working; it comes back the
// moment you're close enough to see it.
import * as THREE from "three";

const HIDDEN = 6;
/** a mesh is drawn while its radius covers more than about this many radians */
const MIN_ANGLE = 0.011;

export class FarCull {
  private t = 0;
  private sphere = new THREE.Sphere();
  culled = 0;
  constructor(private scene: THREE.Scene, private low: boolean) {}

  update(dt: number, cam: THREE.Vector3) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.4;
    const k = this.low ? 1.45 : 1.2;
    let n = 0;
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || m.userData.noCull) return;
      for (let a: THREE.Object3D | null = m.parent; a; a = a.parent) if (a.userData.noCull) return; // characters
      // only meshes on the plain default layer (shadow-only casters and the like are left alone)
      const L = m.layers.mask;
      if (L !== 1 && L !== 1 << HIDDEN) return;
      const g = m.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      this.sphere.copy(g.boundingSphere!).applyMatrix4(m.matrixWorld);
      const r = this.sphere.radius;
      if (r > 2.5) return; // big things (buildings, the plane, rocks) always draw
      // lights in the dark (unlit or glowing things) are meant to be seen from afar
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      if ((mat as unknown as THREE.MeshBasicMaterial).isMeshBasicMaterial || (mat.emissive && mat.emissiveIntensity > 0 && mat.emissive.getHex() !== 0)) return;
      const d = this.sphere.center.distanceTo(cam);
      const far = d > Math.max(30, (r / MIN_ANGLE) * (1 / k));
      m.layers.mask = far ? 1 << HIDDEN : 1;
      if (far) n++;
    });
    this.culled = n;
  }
}
