// What a fight leaves on you: blood soaking through the shirt and drying
// dark where you've been hurt (more of it the closer you are to dying, less
// once you've patched yourself up), and mud up the legs from every roll and
// fall, slowly rinsed off by rain. Painted in the body's own bind-pose
// space, so a stain stays on the cloth as the body moves under it.

import * as THREE from "three";
import type { Person } from "./people";

export const WOUND_U = {
  uWound: { value: 0 },
  uMud: { value: 0 },
  uWMin: { value: 0 },
  uWScale: { value: 1 },
};

const NOISE = /* glsl */ `
  float wH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float wN(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(wH(i), wH(i + vec3(1, 0, 0)), u.x), mix(wH(i + vec3(0, 1, 0)), wH(i + vec3(1, 1, 0)), u.x), u.y),
      mix(mix(wH(i + vec3(0, 0, 1)), wH(i + vec3(1, 0, 1)), u.x), mix(wH(i + vec3(0, 1, 1)), wH(i + vec3(1, 1, 1)), u.x), u.y),
      u.z);
  }`;

function hook(m: THREE.MeshStandardMaterial) {
  if (m.userData.wound) return;
  m.userData.wound = true;
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey?.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    Object.assign(sh.uniforms, WOUND_U);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uWMin, uWScale;\nvarying vec3 vWP;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWP = vec3(position.x, position.y - uWMin, position.z) * uWScale;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uWound, uMud;\nvarying vec3 vWP;\n${NOISE}`)
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        {
          // blood: patches over the chest, belly and arms, spreading as you weaken
          float wn = wN(vWP * vec3(9.0, 6.5, 9.0)) * 0.65 + wN(vWP * 24.0 + 7.0) * 0.35;
          float torso = smoothstep(0.38, 0.52, vWP.y) * (1.0 - smoothstep(0.86, 0.93, vWP.y));
          float th = 1.0 - uWound * 0.34; // even near death, patches, not a whole shirt
          // mostly the trunk and arms; a little on the legs, a cut or two on the face
          float region = max(torso, 0.22 + 0.2 * (1.0 - smoothstep(0.3, 0.45, vWP.y)));
          float blood = smoothstep(th, th + 0.035, wn * (0.75 + 0.25 * region) + torso * 0.14) * step(0.002, uWound) * region;
          // older at the edges (brown), fresh in the middle (dark red)
          float core = smoothstep(th + 0.05, th + 0.15, wn + torso * 0.14);
          vec3 stain = diffuseColor.rgb * mix(vec3(0.36, 0.13, 0.08), vec3(0.42, 0.04, 0.035), core) + vec3(0.035, 0.0, 0.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, stain, blood * 0.8);
          // mud: thrown up from the boots, splashed higher by a roll
          float legs = 1.0 - smoothstep(0.12, 0.5, vWP.y);
          float mn = wN(vWP * 13.0 + 3.0) * 0.6 + wN(vWP * 37.0) * 0.4;
          float mth = 1.0 - uMud * 0.6;
          float mud = smoothstep(mth, mth + 0.05, mn * 0.6 + legs * 0.5) * step(0.002, uMud) * legs;
          // wet earth, dark; drier and lighter at the edges of a splash
          float edge = 1.0 - smoothstep(mth + 0.05, mth + 0.18, mn * 0.6 + legs * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.055, 0.042, 0.03), vec3(0.11, 0.09, 0.065), edge) * (0.85 + 0.3 * mn), mud * 0.85);
        }`,
      );
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey() : "") + "|wound";
  m.needsUpdate = true;
}

/** Stain this body's skin and clothes (call again after a change of clothes; cheap). */
export function woundify(p: Person) {
  if (!p.ready) return;
  // the body's height in its bind pose sets the scale of everything
  let best: THREE.SkinnedMesh | null = null;
  let bh = 0;
  p.root.traverse((c) => {
    const s = c as THREE.SkinnedMesh;
    if (!s.isSkinnedMesh) return;
    if (!s.geometry.boundingBox) s.geometry.computeBoundingBox();
    const h = s.geometry.boundingBox!.max.y - s.geometry.boundingBox!.min.y;
    if (h > bh) {
      bh = h;
      best = s;
    }
  });
  if (!best) return;
  const bb = (best as THREE.SkinnedMesh).geometry.boundingBox!;
  WOUND_U.uWMin.value = bb.min.y;
  WOUND_U.uWScale.value = 1 / Math.max(bh, 1e-4);
  for (const m of p.mats) hook(m);
}
