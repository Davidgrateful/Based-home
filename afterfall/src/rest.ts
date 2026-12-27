// Resting things on the ground: for wrecks and props whose shape is too
// irregular to place by a single height. Every mesh's vertices (sampled) are
// taken to the world and compared with the ground under them; the object is
// lifted until nothing of it is below the surface, then settled back down by
// a centimetre or two so it touches rather than floats.

import * as THREE from "three";

const v = new THREE.Vector3();

/** How far the object's lowest point is below the ground (positive = buried). */
export function penetration(obj: THREE.Object3D, ground: (x: number, z: number) => number, maxPerMesh = 600) {
  obj.updateWorldMatrix(true, true);
  let worst = -Infinity;
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    const p = m.geometry.attributes.position;
    if (!p) return;
    const step = Math.max(1, Math.floor(p.count / maxPerMesh));
    for (let i = 0; i < p.count; i += step) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      worst = Math.max(worst, ground(v.x, v.z) - v.y);
    }
  });
  return worst;
}

/** Lift `obj` (by its own position, in its parent's frame) so its lowest
 *  point sits `sink` metres into the ground (a hair, so it reads as resting
 *  on it, not hovering). Returns the lift applied. */
export function restOnGround(obj: THREE.Object3D, ground: (x: number, z: number) => number, sink = 0.02) {
  const pen = penetration(obj, ground);
  if (!Number.isFinite(pen)) return 0;
  const dy = pen - sink;
  obj.position.y += dy;
  obj.updateWorldMatrix(false, true);
  return dy;
}
