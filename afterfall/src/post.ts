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
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { Pass, FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { BLOOM_LAYER, gfx, gfxFrame, installGfx } from "./gfx";
import { fireGlare } from "./fire";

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
  // the open world. References: the slate sky and washed-out earth tones of
  // The Road (2009, shot by Javier Aguirresarobe); sodium-vapour amber for
  // the roadside lots; hospital fluorescents' green.
  /** the evacuation road: slate grey, earth tones washed out */
  highway: G([0.006, 0.008, 0.012], [1.0, 0.99, 0.96], 0.76, 1.08, 0.48),
  /** the farm: dust, ochre, sun-bleached */
  farm: G([0.014, 0.008, 0.0], [1.03, 1.0, 0.92], 0.86, 1.05, 0.45),
  /** Lowmere, the village that waited: cold and still */
  village: G([0.0, 0.006, 0.016], [0.97, 0.99, 1.02], 0.78, 1.07, 0.52),
  // the story sites, each its own place (site:<id>)
  "site:hospital": G([0.0, 0.014, 0.012], [0.97, 1.01, 0.99], 0.8, 1.06, 0.5),
  "site:motel": G([0.012, 0.005, 0.0], [1.05, 0.99, 0.87], 0.88, 1.06, 0.5),
  "site:drivein": G([0.012, 0.004, 0.006], [1.04, 0.98, 0.9], 0.88, 1.07, 0.55),
  "site:quarry": G([0.012, 0.01, 0.004], [1.02, 1.0, 0.95], 0.74, 1.03, 0.42),
  "site:chapel": G([0.004, 0.006, 0.014], [0.98, 0.99, 1.02], 0.72, 1.05, 0.5),
  "site:sawmill": G([0.016, 0.008, 0.0], [1.04, 0.99, 0.92], 0.9, 1.05, 0.48),
  "site:railyard": G([0.016, 0.006, 0.0], [1.03, 0.98, 0.92], 0.82, 1.08, 0.5),
  "site:orchard": G([0.01, 0.008, 0.0], [1.03, 1.0, 0.94], 0.92, 1.04, 0.45),
  "site:barracks": G([0.004, 0.01, 0.0], [0.99, 1.0, 0.93], 0.78, 1.07, 0.5),
  "site:medevac": G([0.004, 0.01, 0.0], [0.99, 1.0, 0.93], 0.78, 1.07, 0.5),
  "site:substation": G([0.0, 0.012, 0.02], [0.97, 1.0, 1.03], 0.84, 1.06, 0.46),
  "site:transmitter": G([0.0, 0.012, 0.02], [0.97, 1.0, 1.03], 0.84, 1.06, 0.46),
  "site:observatory": G([0.0, 0.008, 0.024], [0.96, 0.99, 1.04], 0.8, 1.06, 0.5),
  "site:boathouse": G([0.0, 0.016, 0.02], [0.96, 1.01, 1.02], 0.86, 1.05, 0.5),
  "site:lookout": G([0.0, 0.014, 0.018], [0.97, 1.01, 1.02], 0.86, 1.05, 0.48),
  "site:gym": G([0.01, 0.006, 0.002], [1.02, 0.99, 0.95], 0.84, 1.06, 0.5),
  "site:longtable": G([0.018, 0.008, 0.0], [1.04, 0.99, 0.91], 0.92, 1.05, 0.5),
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
    uNight: { value: 0 },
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
    uniform float uShaft, uAspect, uSat, uCon, uVig, uGrain, uTime, uNight;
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
      // grade, on the finished (tone-mapped) picture, as a colourist works:
      // night vision first, then saturation, slope and offset (ASC CDL), then
      // contrast as an S-curve about mid-grey
      float l = dot(c, LW);
      // the Purkinje shift: in the dark the eye's rods take over, colour
      // drains and what's left leans blue. Lamps and fires are bright enough
      // for the cones, so they keep theirs.
      float sc = uNight * (1.0 - smoothstep(0.03, 0.38, l));
      c = mix(c, l * vec3(0.8, 0.94, 1.16), sc * 0.6);
      c = mix(vec3(l), c, uSat);
      c = c * uGain + uLift * (1.0 - smoothstep(0.0, 0.6, l));
      // bend toward black and white instead of clipping at them
      c = clamp(c, 0.0, 1.0);
      vec3 cLo = 0.42 * pow(c / 0.42, vec3(uCon));
      vec3 cHi = 1.0 - 0.58 * pow((1.0 - c) / 0.58, vec3(uCon));
      c = mix(cLo, cHi, step(0.42, c));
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
  /** a region id (regions.ts), or site:<id> inside a story site */
  region: string | null;
  indoor: boolean;
}

const TMP = new THREE.Vector3();
const FWD = new THREE.Vector3();

/**
 * Step 6: bloom from light sources only. The things that give off light
 * (the bloom layer) are drawn again, on their own, with no lights at all, so
 * only their emissive colour shows, depth-tested against the frame they're
 * in: a lamp behind a wall stays behind the wall. That image feeds the bloom.
 * Below step 6 it's the old way: everything bright enough blooms.
 */
class EmissiveBloom extends Pass {
  bloom: UnrealBloomPass;
  private rts = new Map<THREE.Texture, THREE.WebGLRenderTarget>();
  private w = 1;
  private h = 1;
  constructor(private scene: THREE.Scene, private camera: THREE.Camera, w: number, h: number) {
    super();
    this.needsSwap = false;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.42, 0.4, 0.82);
    this.w = w;
    this.h = h;
  }
  /** a colour target sharing the frame's own depth */
  private target(depth: THREE.DepthTexture) {
    let rt = this.rts.get(depth);
    if (!rt) {
      rt = new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, depthBuffer: true });
      rt.depthTexture = depth;
      this.rts.set(depth, rt);
    }
    if (rt.width !== this.w || rt.height !== this.h) rt.setSize(this.w, this.h);
    return rt;
  }
  setSize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.bloom.setSize(w, h);
    for (const rt of this.rts.values()) rt.setSize(w, h);
  }
  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, dt: number, mask: boolean) {
    if (gfx.level < 6 || !readBuffer.depthTexture) {
      this.bloom.threshold = 0.82;
      this.bloom.strength = 0.42;
      this.bloom.render(renderer, writeBuffer, readBuffer, dt, mask);
      return;
    }
    const rt = this.target(readBuffer.depthTexture);
    const cam = this.camera;
    const mask0 = cam.layers.mask;
    const bg = this.scene.background;
    const auto = renderer.autoClear;
    const cc = renderer.getClearColor(new THREE.Color());
    const ca = renderer.getClearAlpha();
    cam.layers.set(BLOOM_LAYER);
    this.scene.background = null;
    renderer.autoClear = false;
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, false, false);
    const sm = renderer.shadowMap.autoUpdate;
    const mw = this.scene.matrixWorldAutoUpdate;
    renderer.shadowMap.autoUpdate = false; // nothing lit here: no shadow maps
    this.scene.matrixWorldAutoUpdate = false; // already done for this frame
    renderer.render(this.scene, cam);
    renderer.shadowMap.autoUpdate = sm;
    this.scene.matrixWorldAutoUpdate = mw;
    cam.layers.mask = mask0;
    this.scene.background = bg;
    renderer.autoClear = auto;
    renderer.setClearColor(cc, ca);
    // lights give off far more than the 0.82 a lit wall reaches: a lower
    // threshold, and a touch more strength, as nothing else competes now
    // and less of it when a fire fills the view (else it floods the frame orange)
    const near = Math.min(1, Math.max(0, (fireGlare.cover - 0.1) / 0.3));
    this.bloom.threshold = 0.18;
    this.bloom.strength = 0.62 * (1 - 0.6 * near * near * (3 - 2 * near));
    this.bloom.render(renderer, writeBuffer, rt, dt, mask);
    // the bloom of the lights, alone, laid over the frame
    this.add.material.uniforms.tDiffuse.value = this.bloom.renderTargetsHorizontal[0].texture;
    renderer.setRenderTarget(readBuffer);
    renderer.autoClear = false; // a quad drawn over the frame, not a fresh frame
    this.add.render(renderer);
    renderer.autoClear = auto;
  }
  private add = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tDiffuse, vUv); }",
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  ) as FullScreenQuad & { material: THREE.ShaderMaterial };
}

/** Step 7's light meter: the frame, before tone mapping, shrunk to 32 x 18,
 *  read back without stalling (the answer arrives a frame or two later). */
class LumaMeter extends Pass {
  avg: number | null = null;
  private rt = new THREE.WebGLRenderTarget(32, 18, { depthBuffer: false });
  private buf = new Uint8Array(32 * 18 * 4);
  private busy = false;
  private t = 0;
  private quad = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      // 0..4 linear, square-root coded so the darks keep their steps
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
        void main(){ float l = dot(texture2D(tDiffuse, vUv).rgb, vec3(0.2126, 0.7152, 0.0722));
          gl_FragColor = vec4(vec3(sqrt(clamp(l / 4.0, 0.0, 1.0))), 1.0); }`,
      depthTest: false,
      depthWrite: false,
    }),
  ) as FullScreenQuad & { material: THREE.ShaderMaterial };
  constructor() {
    super();
    this.needsSwap = false;
  }
  render(renderer: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, dt: number) {
    this.t -= dt;
    if (gfx.level < 7 || this.busy || this.t > 0) return;
    this.t = 0.25;
    this.quad.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.rt);
    this.quad.render(renderer);
    this.busy = true;
    renderer
      .readRenderTargetPixelsAsync(this.rt, 0, 0, 32, 18, this.buf)
      .then(() => {
        // log-average, as a camera meter (and the eye) weighs a scene
        let s = 0;
        const n = 32 * 18;
        for (let i = 0; i < n; i++) {
          const v = this.buf[i * 4] / 255;
          s += Math.log(v * v * 4 + 1e-4);
        }
        this.avg = Math.exp(s / n);
      })
      .catch(() => {})
      .finally(() => (this.busy = false));
  }
}

export function makePost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, low: boolean) {
  installGfx({ low, high: !low && renderer.shadowMap.enabled, exposure: renderer.toneMappingExposure });
  if (low) {
    return {
      render: () => renderer.render(scene, camera),
      setSize: (_w: number, _h: number) => {},
      look: (dt: number, l: PostLook) => gfxFrame(dt, scene, camera, renderer, l, null),
    };
  }
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  // 4x MSAA: the renderer's own antialias only covers the screen, and this frame is
  // drawn off-screen first, so without samples here every edge stair-stepped
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  rt.depthTexture = new THREE.DepthTexture(size.x, size.y);
  rt.depthTexture.type = THREE.UnsignedIntType;
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  // step 4: ambient occlusion from the frame's own depth (no second pass of
  // the scene), worked out at half resolution and smoothed
  // (built without it first: handed a depth texture straight away, r186's
  // constructor reads a normal target it never made)
  const ao = new GTAOPass(scene, camera, size.x / 2, size.y / 2);
  ao.setGBuffer(rt.depthTexture);
  ao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.6, thickness: 1.2, distanceFallOff: 1, scale: 1.1, samples: 10, screenSpaceRadius: false });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 10 });
  ao.blendIntensity = 0.85;
  // ambient occlusion shades the light a surface gets, not the fog between it
  // and you: fade it out with distance so far trees don't go blotchy in haze
  ao.gtaoMaterial.fragmentShader = ao.gtaoMaterial.fragmentShader.replace("ao = pow(ao, scale);", "ao = pow(ao, scale);\n\t\t\tao = mix(ao, 1., smoothstep(14., 42., -viewPos.z));");
  ao.gtaoMaterial.needsUpdate = true;
  const aoSize = ao.setSize.bind(ao);
  ao.setSize = (w: number, h: number) => aoSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
  const aoRender = ao.render.bind(ao);
  ao.render = (r: THREE.WebGLRenderer, wb: THREE.WebGLRenderTarget, rb: THREE.WebGLRenderTarget, d: number, m: boolean) => {
    const dep = rb.depthTexture;
    if (dep && ao.depthTexture !== dep) {
      ao.depthTexture = dep;
      ao.gtaoMaterial.uniforms.tDepth.value = dep;
      ao.pdMaterial.uniforms.tDepth.value = dep;
    }
    aoRender(r, wb, rb, d, m);
  };
  // bloom is worked out before the AO (it needs the frame's depth, which is
  // still in the buffer then) and added after it
  const bloomP = new EmissiveBloom(scene, camera, size.x, size.y);
  composer.addPass(bloomP);
  composer.addPass(ao);
  const meter = new LumaMeter();
  composer.addPass(meter);
  composer.addPass(new OutputPass());
  const finish = new ShaderPass(FinishShader);
  composer.addPass(finish);
  gfx.onLevel.push((n) => (ao.enabled = n >= 4));
  const u = finish.uniforms as typeof FinishShader.uniforms;
  const cur: Grade = { ...GRADES.none, lift: [...GRADES.none.lift], gain: [...GRADES.none.gain] };
  let t = 0;
  return {
    render: () => composer.render(),
    setSize: (w: number, h: number) => {
      composer.setPixelRatio(renderer.getPixelRatio()); // follows the dynamic resolution
      composer.setSize(w, h);
      u.uAspect.value = w / h;
    },
    /** Called every frame: ease toward the look of where you are and the light you're in. */
    look: (dt: number, l: PostLook) => {
      gfxFrame(dt, scene, camera, renderer, l, meter.avg);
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
      // overcast light is flatter and greyer; night drains colour (above)
      u.uSat.value = cur.sat * (1 - 0.08 * l.cloud);
      u.uNight.value = 1 - THREE.MathUtils.smoothstep(l.day, 0.04, 0.35);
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
