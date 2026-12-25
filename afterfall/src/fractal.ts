// Fractal trees: ez-tree's child-branch step, replaced with the rules real
// trees follow. Imported for its effect (flora.ts).

import * as THREE from "three";
import { Tree } from "ez-tree";

/** Branching as real trees do it, in place of ez-tree's own child step:
 *  - phyllotaxis: shoots come in order up the stem, each ~137.5 degrees (the
 *    golden angle) round from the last, so no two line up and the crown fills
 *    evenly, instead of a ring evenly spaced at random heights;
 *  - Leonardo's rule: a branch's cross-section is shared out among what grows
 *    from it (field-measured in beech and fir; Eloy 2011 derives it from a
 *    self-similar skeleton resisting wind). A child at a node gets about
 *    1/(n+1) of the area left there, n being the shoots still above it, so the
 *    low ones are slender and the top ones near the leader's size (capped at
 *    the preset's ratio), not all a fixed 0.7 of the parent however many;
 *  - apical dominance: on broadleaves the upper shoots stay shorter than the
 *    lower ones, so the crown narrows toward the top (conifers already do).
 *  The same at every level, so the tree stays self-similar: a fractal. */
export const GOLDEN = Math.PI * (3 - Math.sqrt(5));
{
  type V3 = THREE.Vector3;
  type Sec = { origin: V3; orientation: THREE.Euler; radius: number };
  const P = Tree.prototype as unknown as {
    __fractal?: boolean;
    generateChildBranches(this: { options: Tree["options"]; rng: { random(max?: number, min?: number): number }; branchQueue: unknown[] }, count: number, level: number, sections: Sec[]): void;
  };
  if (!P.__fractal) {
    P.__fractal = true;
    const X = new THREE.Vector3(1, 0, 0);
    const Yax = new THREE.Vector3(0, 1, 0);
    P.generateChildBranches = function (count, level, sections) {
      const b = this.options.branch as unknown as Record<string, Record<number, number>> & { levels: number };
      const ever = (this.options as unknown as { type: string }).type === "evergreen";
      const start = b.start[level];
      const phase = this.rng.random() * Math.PI * 2;
      const xs: number[] = [];
      for (let w = 0; w < count; w++) xs.push(this.rng.random(1, start));
      xs.sort((a, c) => a - c);
      for (let w = 0; w < count; w++) {
        const x = xs[w];
        const M = Math.floor(x * (sections.length - 1));
        const I = sections[M];
        const c = M === sections.length - 1 ? I : sections[M + 1];
        const G = sections.length > 1 ? (x - M / (sections.length - 1)) * (sections.length - 1) : 0;
        const origin = new THREE.Vector3().lerpVectors(I.origin, c.origin, G);
        const local = (1 - G) * I.radius + G * c.radius;
        const share = Math.min(b.radius[level], Math.sqrt(1 / (count - w + 1)) * 1.1);
        const q0 = new THREE.Quaternion().setFromEuler(I.orientation);
        const q1 = new THREE.Quaternion().setFromEuler(c.orientation);
        const along = new THREE.Euler().setFromQuaternion(q1.slerp(q0, G));
        const az = phase + w * GOLDEN + (this.rng.random() - 0.5) * 0.3;
        const tilt = new THREE.Quaternion().setFromAxisAngle(X, (b.angle[level] * Math.PI) / 180);
        const spin = new THREE.Quaternion().setFromAxisAngle(Yax, az);
        const orientation = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(along).multiply(spin.multiply(tilt)));
        const up = (x - start) / Math.max(1e-3, 1 - start);
        const length = b.length[level] * (ever ? 1 - x : 1 - 0.32 * up);
        this.branchQueue.push({ origin, orientation, length, radius: share * local, level, sectionCount: b.sections[level], segmentCount: b.segments[level] });
      }
    };
  }
}

