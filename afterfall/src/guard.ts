// The two-handed low guard. Clips move the body; this puts both hands on the
// haft afterwards, every frame: the strong hand to a point in front of the
// hips (or up across the chest when blocking, or thrust out in a shove), the
// weapon's line pointed where a guard points it, and the off hand on the haft
// a forearm's width further up. Two-bone IK, solved in world space.
//
// Reference for the stance: how people who aren't fighters hold a long tool
// when something comes at them: hands spread on the handle, both elbows in,
// head of the tool up between you and it, knees bent and the weight on the
// back foot. A blocked blow is taken on the handle between the hands.

import * as THREE from "three";
import type { Person } from "./people";

/** Where the off hand sits up the haft from the strong one (m, along the weapon's +z). */
const SPREAD = 0.28;

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const v4 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const q3 = new THREE.Quaternion();

/** Turn `bone` by a rotation given in world space. */
function turnWorld(bone: THREE.Object3D, rot: THREE.Quaternion) {
  const parent = bone.parent!;
  const pw = parent.getWorldQuaternion(q2);
  const bw = bone.getWorldQuaternion(q3);
  // new world = rot * bw; local = pw^-1 * new world
  bone.quaternion.copy(pw.invert().multiply(rot.clone().multiply(bw)));
  bone.updateMatrixWorld(true);
}

/**
 * Bend upper and lower arm so the wrist lands on `target`, the elbow toward
 * `pole`. Returns how far the wrist still is from the target (m).
 */
function reach(upper: THREE.Bone, lower: THREE.Bone, hand: THREE.Bone, target: THREE.Vector3, pole: THREE.Vector3) {
  const a = upper.getWorldPosition(new THREE.Vector3());
  const b = lower.getWorldPosition(new THREE.Vector3());
  const c = hand.getWorldPosition(new THREE.Vector3());
  const la = a.distanceTo(b);
  const lb = b.distanceTo(c);
  const toT = v1.subVectors(target, a);
  const d = THREE.MathUtils.clamp(toT.length(), Math.abs(la - lb) + 1e-3, la + lb - 1e-3);
  const dir = toT.normalize();
  // the elbow: law of cosines, swung toward the pole
  const cosA = (la * la + d * d - lb * lb) / (2 * la * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const side = v2.subVectors(pole, a);
  side.addScaledVector(dir, -side.dot(dir));
  if (side.lengthSq() < 1e-8) side.set(0, -1, 0);
  side.normalize();
  const elbow = v3.copy(a).addScaledVector(dir, la * cosA).addScaledVector(side, la * sinA);
  // upper arm: its bone line onto the shoulder→elbow line
  turnWorld(upper, q1.setFromUnitVectors(v4.subVectors(b, a).normalize(), elbow.clone().sub(a).normalize()));
  // forearm: from where the elbow now is to the target
  const b2 = lower.getWorldPosition(new THREE.Vector3());
  const c2 = hand.getWorldPosition(new THREE.Vector3());
  const want = target.clone().sub(b2).normalize();
  turnWorld(lower, q1.setFromUnitVectors(c2.sub(b2).normalize(), want));
  return hand.getWorldPosition(new THREE.Vector3()).distanceTo(target);
}

export interface GuardPose {
  /** 0..1: how much of the guard is held (0 leaves the clip alone). */
  w: number;
  /** 0..1: low guard (0) to raised block (1). */
  block: number;
  /** 0..1: the haft thrust out in a shove. */
  shove: number;
  /** 0..1: just the off hand on the haft, the strong arm left to the clip (a swing). */
  offOnly: number;
  /** a breath in the guard (seconds, any clock) */
  t: number;
  /** a knife: the strong hand only, point forward; the other hand stays free */
  oneHand?: boolean;
}

const ARM = ["upperarm_r", "lowerarm_r", "hand_r", "upperarm_l", "lowerarm_l", "hand_l"] as const;

/**
 * Lay the guard over whatever the clip did this frame. `weapon` is the
 * group in the strong hand (z out of the fist, along the haft).
 */
export function applyGuard(p: Person, bones: Record<string, THREE.Bone>, weapon: THREE.Object3D, g: GuardPose) {
  if (g.w < 0.01) return;
  const B = ARM.map((n) => bones[n]);
  if (B.some((b) => !b)) return;
  const [uR, lR, hR, uL, lL, hL] = B;
  p.root.updateMatrixWorld(true);
  const before = B.map((b) => b.quaternion.clone());

  // the body's frame: forward +z, left +x, up +y, origin at the feet
  const root = p.root;
  const at = (x: number, y: number, z: number) => root.localToWorld(new THREE.Vector3(x, y, z));
  const dirIn = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize().transformDirection(root.matrixWorld);
  const breathe = Math.sin(g.t * 1.7) * 0.008;

  if (g.offOnly < 0.99) {
    // strong hand: low, in front of the right hip; raised across the chest to block; out in a shove
    const one = !!g.oneHand;
    const lowP = one ? new THREE.Vector3(-0.15, 1.1 + breathe, 0.32) : new THREE.Vector3(-0.09, 0.95 + breathe, 0.3);
    const blockP = one ? new THREE.Vector3(-0.12, 1.4, 0.3) : new THREE.Vector3(-0.18, 1.14, 0.38);
    const handP = lowP.lerp(blockP, g.block);
    handP.z += g.shove * 0.26;
    handP.y += g.shove * 0.06;
    const target = at(handP.x, handP.y, handP.z);
    // elbow down and out to the right, a little behind
    reach(uR, lR, hR, target, at(-0.55, 0.7, -0.1));
    // aim the haft: up and across to the left in the low guard (head of the
    // axe at about chin height), level across the chest in the block
    const lowD = one ? new THREE.Vector3(0.15, 0.45, 1) : new THREE.Vector3(0.36, 0.66, 0.66);
    const blockD = one ? new THREE.Vector3(0.6, 0.75, 0.25) : new THREE.Vector3(1, 0.42, 0.18);
    const want = dirIn(...(lowD.lerp(blockD, g.block).toArray() as [number, number, number]));
    const now = new THREE.Vector3(0, 0, 1).transformDirection(weapon.matrixWorld);
    turnWorld(hR, q1.setFromUnitVectors(now, want));
  }
  if (g.oneHand) {
    const after = B.map((b) => b.quaternion.clone());
    for (let i = 0; i < 6; i++) B[i].quaternion.copy(before[i]).slerp(after[i], i < 3 ? g.w * (1 - g.offOnly) : 0);
    return;
  }
  // off hand: a forearm further up the haft
  weapon.updateMatrixWorld(true);
  const grip = weapon.localToWorld(new THREE.Vector3(0, 0, SPREAD));
  // the wrist sits a few centimetres off the haft, on the side toward its own shoulder
  const haftW = new THREE.Vector3(0, 0, 1).transformDirection(weapon.matrixWorld);
  const toShoulder = uL.getWorldPosition(new THREE.Vector3()).sub(grip);
  toShoulder.addScaledVector(haftW, -toShoulder.dot(haftW));
  if (toShoulder.lengthSq() > 1e-6) grip.addScaledVector(toShoulder.normalize(), 0.045);
  reach(uL, lL, hL, grip, at(0.6, 0.75, -0.05));
  // wrap the off hand round the haft: fingers square across it, not along it
  const knuckle = bones.middle_01_l;
  if (knuckle) {
    const haft = new THREE.Vector3(0, 0, 1).transformDirection(weapon.matrixWorld);
    const wrist = hL.getWorldPosition(new THREE.Vector3());
    const fingers = knuckle.getWorldPosition(new THREE.Vector3()).sub(wrist).normalize();
    const across = fingers.clone().addScaledVector(haft, -fingers.dot(haft));
    if (across.lengthSq() > 0.05) turnWorld(hL, q1.setFromUnitVectors(fingers, across.normalize()));
  }

  // blend: the clip's pose to the guard by w (the strong arm by w*(1-offOnly))
  const wR = g.w * (1 - g.offOnly);
  for (let i = 0; i < 6; i++) {
    const w = i < 3 ? wR : g.w;
    const after = B[i].quaternion.clone();
    B[i].quaternion.copy(before[i]).slerp(after, w);
  }
}
