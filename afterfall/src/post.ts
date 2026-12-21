// Post-processing: bloom (the rift, shards, eyes and fire glow), then a
// finishing pass like a film grade: sun shafts where the light breaks through
// the canopy, a colour grade of its own for each place, a soft vignette and a
// little grain. Phones render straight to the screen.

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

/** A look per place: shadows tinted (lift), highlights tinted (gain), saturation, contrast, vignette. */
interface Grade {
  lift: [number, number, number];
  gain: [number, number, number];
  sat: number;
  con: number;
  vig: number;
}
const G = (lift: Grade["lift"], gain: Grade["gain"], sat: number, con: number, vig: number): Grade => ({ lift, gain, sat, con, vig });
const GRADES: Record<string, Grade> = {
  none: G([0.0, 0.0, 0.0], [1, 1, 1], 0.96, 1.04, 0.45),
  /** grey-green damp, the wreck still smoking */
  fallsite: G([0.0, 0.008, 0.012], [1.0, 1.0, 0.98], 0.92, 1.05, 0.45),
  /** dark wood: green-black shadows, colour drained */
  blackwood: G([0.0, 0.018, 0.012], [0.97, 1.0, 0.94], 0.82, 1.09, 0.62),
  /** the wrong ground: cold blue in the shadows */
  scar: G([0.0, 0.01, 0.03], [0.96, 1.0, 1.04], 0.88, 1.06, 0.5),
  /** dust and sun-bleached canvas */
  station: G([0.012, 0.008, 0.0], [1.02, 1.0, 0.95], 0.94, 1.04, 0.42),
  /** somebody's home once: amber */
  oldcamp: G([0.02, 0.01, 0.0], [1.04, 0.99, 0.92], 0.98, 1.05, 0.5),
  /** the humming fields: cold cyan steel */
  towers: G([0.0, 0.012, 0.02], [0.97, 1.0, 1.03], 0.9, 1.06, 0.45),
  /** the oldest stones: almost no colour left */
  warden: G([0.004, 0.006, 0.016], [0.96, 0.98, 1.03], 0.72, 1.1, 0.6),
  /** the Changed keep a fire: red in the dark */
  settlement: G([0.024, 0.006, 0.004], [1.03, 0.98, 0.93], 0.9, 1.07, 0.55),
  /** the Basin: teal */
  basin: G([0.0, 0.02, 0.026], [0.94, 1.02, 1.04], 0.9, 1.06, 0.55),
  /** white light: washed out */
  choir: G([0.02, 0.02, 0.024], [1, 1, 1], 0.6, 0.96, 0.25),
};

const FinishShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSun: { value: new THREE.Vector2(0.5, 0.5) },
    uSunCol: { value: new THREE.Color(1, 0.9, 0.75) },
    uShaft: { value: 0 },
    uAspect: { value: 16 / 9 },
    uLift: { value: new THREE.Vector3() },
    uGain: { value: new THREE.Vector3(1, 1, 1) },
    uSat: { value: 1 },
    uCon: { value: 1 },
    uVig: { value: 0.45 },
    uGrain: { value: 0.022 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uSun;
    uniform vec3 uSunCol, uLift, uGain;
    uniform float uShaft, uAspect, uSat, uCon, uVig, uGrain, uTime;
    varying vec2 vUv;
    const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // light shafts: march toward the sun gathering open sky (the bright
      // gaps between leaves and branches), fading with every step
      if (uShaft > 0.002) {
        vec2 d = (uSun - vUv) * (0.85 / 26.0);
        vec2 p = vUv + d * hash(vUv * 731.0 + uTime) ;
        float acc = 0.0, w = 1.0;
        for (int i = 0; i < 26; i++) {
          p += d;
          float l = dot(texture2D(tDiffuse, clamp(p, 0.0, 1.0)).rgb, LW);
          acc += smoothstep(0.7, 0.96, l) * w;
          w *= 0.94;
        }
        float near = 1.0 - smoothstep(0.0, 1.1, length((vUv - uSun) * vec2(uAspect, 1.0)));
        c += uSunCol * (acc / 11.0) * uShaft * near;
      }
      // grade
      float l = dot(c, LW);
      c = mix(vec3(l), c, uSat);
      c = c * uGain + uLift * (1.0 - smoothstep(0.0, 0.6, l));
      c = (c - 0.5) * uCon + 0.5;
      // vignette, a touch oval
      float v = smoothstep(1.05, 0.3, length((vUv - 0.5) * vec2(uAspect * 0.75, 1.0)) * 1.15);
      c *= mix(1.0, v, uVig);
      // grain, stronger in the darks as film's is
      c += (hash(vUv * vec2(1931.0, 1213.0) + fract(uTime * 7.31)) - 0.5) * uGrain * (1.2 - l);
      gl_FragColor = vec4(max(c, 0.0), 1.0);
    }`,
};

export interface PostLook {
  /** world-space direction toward the sun (or key light) */
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  /** 0 night .. 1 full day */
  day: number;
  /** 0 clear .. 1 overcast */
  cloud: number;
  region: string | null;
  indoor: boolean;
}

const TMP = new THREE.Vector3();
const FWD = new THREE.Vector3();

export function makePost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, low: boolean) {
  if (low) {
    return { render: () => renderer.render(scene, camera), setSize: (_w: number, _h: number) => {}, look: (_dt: number, _l: PostLook) => {} };
  }
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.42, 0.4, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const finish = new ShaderPass(FinishShader);
  composer.addPass(finish);
  const u = finish.uniforms as typeof FinishShader.uniforms;
  const cur: Grade = { ...GRADES.none, lift: [...GRADES.none.lift], gain: [...GRADES.none.gain] };
  let t = 0;
  return {
    render: () => composer.render(),
    setSize: (w: number, h: number) => {
      composer.setSize(w, h);
      bloom.resolution.set(w / 2, h / 2);
      u.uAspect.value = w / h;
    },
    /** Called every frame: ease toward the look of where you are and the light you're in. */
    look: (dt: number, l: PostLook) => {
      t += dt;
      u.uTime.value = t % 100;
      const g = GRADES[l.region ?? "none"] ?? GRADES.none;
      const k = Math.min(1, dt * 0.6);
      for (let i = 0; i < 3; i++) {
        cur.lift[i] += (g.lift[i] - cur.lift[i]) * k;
        cur.gain[i] += (g.gain[i] - cur.gain[i]) * k;
      }
      cur.sat += (g.sat - cur.sat) * k;
      cur.con += (g.con - cur.con) * k;
      cur.vig += (g.vig - cur.vig) * k;
      u.uLift.value.set(...cur.lift);
      u.uGain.value.set(...cur.gain);
      u.uSat.value = cur.sat;
      u.uCon.value = cur.con;
      u.uVig.value = cur.vig + (l.indoor ? 0.15 : 0);
      // shafts only with a low-ish sun in front of you, in daylight, through broken cloud
      camera.getWorldDirection(FWD);
      const facing = THREE.MathUtils.smoothstep(FWD.dot(l.sunDir), 0.1, 0.75);
      TMP.copy(camera.position).addScaledVector(l.sunDir, 500).project(camera);
      u.uSun.value.set(TMP.x * 0.5 + 0.5, TMP.y * 0.5 + 0.5);
      const want = l.indoor ? 0 : facing * THREE.MathUtils.smoothstep(l.day, 0.2, 0.7) * (1 - 0.75 * THREE.MathUtils.smoothstep(l.cloud, 0.45, 0.95)) * 0.55;
      u.uShaft.value += (want - u.uShaft.value) * Math.min(1, dt * 2);
      u.uSunCol.value.copy(l.sunColor);
    },
  };
}
