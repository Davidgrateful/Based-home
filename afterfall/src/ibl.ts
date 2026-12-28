// Image-based lighting from the mood.
//
// The night in this game is lifted for play: the painted sky is almost black,
// and the ambient light is a hemisphere light the moods set brighter than a
// real moonlit night. So the environment map isn't baked from the sky shader
// (it would black the world out); it's painted from the same mood: the
// hemisphere's sky colour overhead, a brighter band at the horizon where the
// fog and haze glow, the ground's bounce below, and a broad lobe toward the
// moon or sun. It's carried at the same energy as the hemisphere light it
// replaces (radiance = intensity * colour / pi, which integrates back to the
// same irradiance), and then:
//
//  - diffuse ambient becomes directional: the side facing open sky is lighter
//    than the side facing the ground, the side toward the moon a little more;
//  - every Standard surface reflects that sky, sharp on wet rock, glass and
//    paint, blurred on rough bark, by the PMREM's roughness levels.
//
// Every lit material (Standard, and in this three also Lambert and Phong, so the
// foliage too) takes 70% of its ambient from it and keeps 30% of the
// hemisphere light (a patch to three's light chunk, below), so nothing is lit
// twice.
// Re-baked a few times a second as the mood moves: one tiny cube and a PMREM
// at 64 px, into the same texture, so materials holding it follow along.

import * as THREE from "three";
import { Q_LOW } from "./quality";
/** seconds between small re-bakes: each is 7 cube renders and 16 blur passes, which a phone feels */
const REBAKE = Q_LOW ? 1 : 0.25;

/** what share of ambient the environment carries for Standard materials */
export const IBL_SHARE = 0.7;

const SIZE = 64;

let pmrem: THREE.PMREMGenerator | null = null;
let target: THREE.WebGLRenderTarget | null = null;
let cubeRT: THREE.WebGLCubeRenderTarget;
let cubeCam: THREE.CubeCamera;
let envScene: THREE.Scene;
let mat: THREE.ShaderMaterial;
let renderer: THREE.WebGLRenderer;
let since = 99;
const last = new Float32Array(10);

/** Cut the hemisphere light for materials that take the environment (it
 *  carries that share of the ambient instead). Global, so it reaches materials
 *  with their own onBeforeCompile too, like the ground's. */
function patchChunks(): boolean {
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  const from = "irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );";
  if (C.lights_fragment_begin.includes("IBL_SHARE_PATCHED")) return true;
  // three r187 rebuilt PMREMs and dropped the cube-UV mapping this keys on: if
  // the chunk no longer matches, don't light with the environment at all (it
  // would add to the full hemisphere light and wash every surface out)
  if (!C.lights_fragment_begin.includes(from) || !C.envmap_physical_pars_fragment?.includes("ENVMAP_TYPE_CUBE_UV")) {
    console.warn("[ibl] three's light chunks changed; mood environment used for reflections only");
    return false;
  }
  C.lights_fragment_begin = C.lights_fragment_begin.replace(
    from,
    `// IBL_SHARE_PATCHED
			#if ( defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) ) && defined( ENVMAP_TYPE_CUBE_UV )
			irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal ) * ${(1 - IBL_SHARE).toFixed(3)};
			#else
			${from}
			#endif`,
  );
  return true;
}

let lightsWithEnv = false;

/** Builds the mood environment. Returns it for `scene.environment`, or null if
 *  three's chunks could not be patched (then it only feeds reflections, via
 *  moodEnv()). */
export function initMoodEnv(r: THREE.WebGLRenderer): THREE.Texture | null {
  if (target) return lightsWithEnv ? target.texture : null;
  renderer = r;
  lightsWithEnv = patchChunks();
  envScene = new THREE.Scene();
  mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uSky: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() },
      uHaze: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunCol: { value: new THREE.Color() },
      uSun: { value: 0 },
    },
    vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uSky, uGround, uHaze, uSunDir, uSunCol;
      uniform float uSun;
      void main() {
        vec3 d = normalize(vDir);
        // ground below, sky above, crossing over a little below the horizon
        vec3 c = mix(uGround, uSky, smoothstep(-0.28, 0.2, d.y));
        // the horizon glows: haze and fog lit from above are brighter than the
        // zenith, tinted by the fog's own colour
        float band = exp(-abs(d.y - 0.03) * 7.0);
        c += (uSky * 0.18 + uHaze * 0.3) * band;
        // overhead the sky is a little deeper than at 45 degrees
        c *= 1.0 - 0.18 * smoothstep(0.5, 1.0, d.y);
        // toward the moon or sun: a broad brightening of the sky round it
        float s = max(dot(d, uSunDir), 0.0);
        c += uSunCol * uSun * (pow(s, 5.0) * 0.5 + pow(s, 48.0) * 2.0);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat));
  cubeRT = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, generateMipmaps: false });
  cubeCam = new THREE.CubeCamera(0.1, 100, cubeRT);
  pmrem = new THREE.PMREMGenerator(r);
  bake();
  return lightsWithEnv ? target!.texture : null;
}

/** The environment texture (null before initMoodEnv). */
export function moodEnv() {
  return target?.texture ?? null;
}

function bake() {
  const tm = renderer.toneMapping;
  const sm = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NoToneMapping;
  cubeCam.update(renderer, envScene);
  target = pmrem!.fromCubemap(cubeRT.texture, target);
  renderer.toneMapping = tm;
  renderer.shadowMap.autoUpdate = sm;
}

/** Per frame, from the world's current light: the hemisphere light's colours
 *  and intensity (flash included), the fog, and the sun or moon. */
export function updateMoodEnv(dt: number, o: { sky: THREE.Color; ground: THREE.Color; hemi: number; haze: THREE.Color; sunDir: THREE.Vector3; sunCol: THREE.Color; sun: number }) {
  if (!target) return;
  since += dt;
  // (0.88: smooth surfaces now also get the sky's specular, which the
  // hemisphere light never gave; keep the total where the moods were tuned)
  const k = (IBL_SHARE * o.hemi * 0.88) / Math.PI;
  const u = mat.uniforms;
  (u.uSky.value as THREE.Color).copy(o.sky).multiplyScalar(k);
  (u.uGround.value as THREE.Color).copy(o.ground).multiplyScalar(k);
  // the fog colour is the night itself, far darker than the lifted light:
  // lift it the same way so the horizon keeps its hue
  const hz = u.uHaze.value as THREE.Color;
  hz.copy(o.haze);
  const hl = Math.max(1e-3, hz.r * 0.3 + hz.g * 0.59 + hz.b * 0.11);
  const sl = Math.max(1e-3, o.sky.r * 0.3 + o.sky.g * 0.59 + o.sky.b * 0.11);
  hz.multiplyScalar((sl / hl) * k);
  (u.uSunDir.value as THREE.Vector3).copy(o.sunDir).normalize();
  (u.uSunCol.value as THREE.Color).copy(o.sunCol);
  u.uSun.value = (o.sun * 0.12) / Math.PI;
  // re-bake only when the light has moved enough to see, and not too often
  // (a lightning flash re-bakes every frame it lasts)
  const now = [o.sky.r, o.sky.g, o.sky.b, o.ground.r, o.ground.g, o.hemi, o.sun, o.sunDir.x, o.sunDir.y, o.haze.r];
  let diff = 0;
  for (let i = 0; i < 10; i++) diff = Math.max(diff, Math.abs(now[i] - last[i]) / (Math.abs(last[i]) + 0.05));
  if (diff < 0.015 || (since < REBAKE && diff < 0.3)) return;
  since = 0;
  last.set(now);
  bake();
}
