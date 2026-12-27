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
import { settings } from "./settings";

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
    // the camera itself: shutter streak, lens
    uBlur: { value: new THREE.Vector2() },
    uCA: { value: 0 },
    uFlare: { value: 0 },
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
    uniform float uCA, uFlare;
    uniform vec2 uBlur;
    vec2 vogel(int i, int n, float phi) {
      float r = sqrt((float(i) + 0.5) / float(n));
      float a = float(i) * 2.39996323 + phi;
      return vec2(cos(a), sin(a)) * r;
    }
    varying vec2 vUv;
    const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      // lateral chromatic aberration: a real lens bends red and blue a hair
      // differently, more toward the frame's edge
      vec2 fromC = vUv - 0.5;
      vec2 ca = fromC * dot(fromC, fromC) * uCA;
      vec3 c = uCA > 0.0001
        ? vec3(texture2D(tDiffuse, vUv + ca).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - ca).b)
        : texture2D(tDiffuse, vUv).rgb;
      // motion blur: the streak a 180-degree shutter leaves while the camera turns
      if (dot(uBlur, uBlur) > 1e-7) {
        vec3 acc = c;
        float j = hash(vUv * 917.0 + uTime) - 0.5;
        for (int i = 1; i < 8; i++) acc += texture2D(tDiffuse, vUv + uBlur * ((float(i) + j) / 7.0 - 0.5)).rgb;
        c = acc / 8.0;
      }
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
      // lens flare: only when the sun's disc itself is in the frame and not
      // behind a leaf or a wall. Ghosts lie on the line from the sun through
      // the middle of the frame, as reflections between lens elements do.
      if (uFlare > 0.002) {
        float vis = 0.0;
        for (int i = 0; i < 5; i++) vis += smoothstep(0.86, 0.98, dot(texture2D(tDiffuse, clamp(uSun + vogel(i, 5, 0.0) * 0.006, 0.0, 1.0)).rgb, LW));
        vis *= 0.2 * uFlare;
        if (vis > 0.001) {
          vec2 axis = vec2(0.5) - uSun;
          vec3 fl = vec3(0.0);
          for (int i = 0; i < 5; i++) {
            float t = float(i) * 0.42 + 0.35;
            vec2 g = (vUv - (uSun + axis * t * 2.0)) * vec2(uAspect, 1.0);
            float r = 0.025 + float(i) * 0.018;
            float ring = 1.0 - smoothstep(r * 0.6, r, length(g)); // (edges in order: reversed is undefined in GLSL)
            fl += ring * mix(vec3(0.5, 0.75, 1.0), vec3(1.0, 0.75, 0.45), float(i) / 4.0) * (0.05 - float(i) * 0.006);
          }
          float glow = exp(-length((vUv - uSun) * vec2(uAspect, 1.0)) * 7.0);
          c += (fl + uSunCol * glow * 0.12) * vis;
        }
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
  /** the cinematic camera or photo mode: the lens can fall out of focus */
  cine: boolean;
  /** metres from the lens to the subject (the survivor), to focus on */
  focus: number;
  /** 0..1 how wet the open ground is (rain, not under a roof) */
  wet: number;
  /** 0..1, just hurt: the picture swims a little at the edges */
  hurt: number;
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

/** Depth of field for the cinematic camera and photo mode: focus on whoever
 *  is the survivor, as a 35 mm lens wide open would. Works on
 *  the scene as drawn (before bloom and tone mapping, where a lens blurs) and
 *  writes back in place, leaving the depth for the ambient occlusion after it.
 *  Costs nothing while it's off. */
class DofPass extends Pass {
  amount = 0;
  focus = 5;
  private rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private blur = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null }, tDepth: { value: null }, uNear: { value: 0.1 }, uFar: { value: 1000 }, uAmt: { value: 0 }, uAspect: { value: 1 }, uFocus: { value: 5 } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor, tDepth;
        uniform float uNear, uFar, uAmt, uAspect, uFocus;
        varying vec2 vUv;
        float viewZ(vec2 uv) {
          float d = texture2D(tDepth, uv).x;
          return uNear * uFar / (uFar - d * (uFar - uNear));
        }
        float coc(float z, float focus) { return clamp(abs(z - focus) / max(z, 0.1) * 1.6, 0.0, 1.0) * uAmt; }
        void main() {
          vec4 base = texture2D(tColor, vUv);
          float focus = uFocus;
          float c0 = coc(viewZ(vUv), focus);
          if (c0 < 0.04) { gl_FragColor = base; return; }
          float phi = fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
          vec3 acc = vec3(0.0);
          float wsum = 0.0;
          for (int i = 0; i < 20; i++) {
            float r = sqrt((float(i) + 0.5) / 20.0);
            float a = float(i) * 2.39996323 + phi;
            vec2 o = vec2(cos(a), sin(a)) * r * c0 * vec2(0.012 / uAspect, 0.012);
            // a sharp thing in front doesn't smear over what's behind it
            float w = step(0.04, coc(viewZ(vUv + o), focus)) + 0.05;
            acc += texture2D(tColor, vUv + o).rgb * w;
            wsum += w;
          }
          gl_FragColor = vec4(mix(base.rgb, acc / wsum, smoothstep(0.04, 0.25, c0)), base.a);
        }`,
      depthTest: false,
      depthWrite: false,
    }),
  );
  private copy = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: "uniform sampler2D tColor; varying vec2 vUv; void main() { gl_FragColor = texture2D(tColor, vUv); }",
      depthTest: false,
      depthWrite: false,
    }),
  );
  constructor(private camera: THREE.Camera) {
    super();
    this.needsSwap = false;
  }
  render(r: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, rb: THREE.WebGLRenderTarget) {
    if (this.amount < 0.01 || !rb.depthTexture) return;
    if (this.rt.width !== rb.width || this.rt.height !== rb.height) this.rt.setSize(rb.width, rb.height);
    const m = this.blur.material as THREE.ShaderMaterial;
    const pc = this.camera as THREE.PerspectiveCamera;
    m.uniforms.tColor.value = rb.texture;
    m.uniforms.tDepth.value = rb.depthTexture;
    m.uniforms.uNear.value = pc.near;
    m.uniforms.uFar.value = pc.far;
    m.uniforms.uAmt.value = this.amount;
    m.uniforms.uFocus.value = this.focus;
    m.uniforms.uAspect.value = rb.width / rb.height;
    const auto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(this.rt);
    this.blur.render(r);
    (this.copy.material as THREE.ShaderMaterial).uniforms.tColor.value = this.rt.texture;
    r.setRenderTarget(rb); // colour only: the depth stays for the AO
    this.copy.render(r);
    r.autoClear = auto;
  }
}

/**
 * Rain on level ground: screen-space reflections. A wet road or lot is a
 * dull mirror, brightest at a grazing angle (Fresnel, water's 2%). Normals
 * come from the depth itself; a ray is marched from each level, wet pixel
 * along the mirrored view and takes the colour where it passes behind
 * something. Off (and free) whenever it's dry.
 */
class WetPass extends Pass {
  wet = 0;
  private rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private q = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null },
        tDepth: { value: null },
        uProj: { value: new THREE.Matrix4() },
        uProjInv: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uWet: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor, tDepth;
        uniform mat4 uProj, uProjInv, uCamWorld;
        uniform float uWet, uTime;
        varying vec2 vUv;
        vec3 viewPos(vec2 uv) {
          float d = texture2D(tDepth, uv).x;
          vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
          return p.xyz / p.w;
        }
        void main() {
          vec4 base = texture2D(tColor, vUv);
          gl_FragColor = base;
          float d0 = texture2D(tDepth, vUv).x;
          if (d0 >= 0.9999) return; // sky
          vec3 P = viewPos(vUv);
          vec3 N = normalize(cross(dFdx(P), dFdy(P)));
          if (dot(N, P) > 0.0) N = -N;
          vec3 Nw = mat3(uCamWorld) * N;
          float level = smoothstep(0.93, 0.985, Nw.y);
          float dist = -P.z;
          // grass and soil drink the water; only grey hard ground (asphalt,
          // concrete, a pale painted roof) holds a film that mirrors
          float mx = max(base.r, max(base.g, base.b));
          float sat = (mx - min(base.r, min(base.g, base.b))) / max(mx, 1e-3);
          float hard = 1.0 - smoothstep(0.1, 0.28, sat);
          float k = uWet * level * hard * (1.0 - smoothstep(40.0, 70.0, dist));
          if (k < 0.01) return;
          vec3 V = normalize(P);
          vec3 R = reflect(V, N);
          // Schlick with water's F0 = 0.02
          float F = 0.02 + 0.98 * pow(1.0 - max(dot(-V, N), 0.0), 5.0);
          float jit = fract(sin(dot(vUv * 731.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453);
          vec3 pos = P + N * 0.02;
          float stepLen = 0.25 + dist * 0.02;
          vec2 hitUv = vec2(-1.0);
          for (int i = 0; i < 28; i++) {
            pos += R * stepLen * (1.0 + (float(i) + jit) * 0.12);
            vec4 c = uProj * vec4(pos, 1.0);
            vec2 uv = c.xy / c.w * 0.5 + 0.5;
            if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || pos.z > -0.05) break;
            float sz = viewPos(uv).z;
            float behind = sz - pos.z; // > 0: the scene is in front of the ray here
            if (behind > 0.0 && behind < 0.6 + stepLen * 2.0) { hitUv = uv; break; }
          }
          if (hitUv.x < 0.0) return;
          vec2 e = smoothstep(0.0, 0.12, hitUv) * smoothstep(1.0, 0.88, hitUv);
          float fade = e.x * e.y;
          // the wet surface's own small roughness: a few neighbours, not a mirror
          vec3 refl = texture2D(tColor, hitUv).rgb * 0.5 + texture2D(tColor, hitUv + vec2(0.004, 0.0)).rgb * 0.25 + texture2D(tColor, hitUv - vec2(0.004, 0.0)).rgb * 0.25;
          gl_FragColor = vec4(base.rgb * (1.0 - 0.35 * k) + refl * F * k * fade * 1.6, base.a);
        }`,
      depthTest: false,
      depthWrite: false,
    }),
  );
  private copy = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: "uniform sampler2D tColor; varying vec2 vUv; void main() { gl_FragColor = texture2D(tColor, vUv); }",
      depthTest: false,
      depthWrite: false,
    }),
  );
  private t = 0;
  constructor(private camera: THREE.Camera) {
    super();
    this.needsSwap = false;
  }
  render(r: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, rb: THREE.WebGLRenderTarget) {
    if (this.wet < 0.02 || !rb.depthTexture) return;
    if (this.rt.width !== rb.width || this.rt.height !== rb.height) this.rt.setSize(rb.width, rb.height);
    const m = this.q.material as THREE.ShaderMaterial;
    const cam = this.camera as THREE.PerspectiveCamera;
    m.uniforms.tColor.value = rb.texture;
    m.uniforms.tDepth.value = rb.depthTexture;
    m.uniforms.uProj.value.copy(cam.projectionMatrix);
    m.uniforms.uProjInv.value.copy(cam.projectionMatrixInverse);
    m.uniforms.uCamWorld.value.copy(cam.matrixWorld);
    m.uniforms.uWet.value = this.wet;
    m.uniforms.uTime.value = this.t = (this.t + 0.618) % 10;
    const auto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(this.rt);
    this.q.render(r);
    (this.copy.material as THREE.ShaderMaterial).uniforms.tColor.value = this.rt.texture;
    r.setRenderTarget(rb);
    this.copy.render(r);
    r.autoClear = auto;
  }
}

const PREV_VP = new THREE.Matrix4();
const CUR_VP = new THREE.Matrix4();
const AHEAD = new THREE.Vector3();
let havePrev = false;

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
  const wetP = new WetPass(camera);
  composer.addPass(wetP);
  const dof = new DofPass(camera);
  composer.addPass(dof);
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
    /** (for the test hooks) */
    passes: { wet: wetP, dof },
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
      // ---- the camera itself
      const pc = camera as THREE.PerspectiveCamera;
      dof.amount += ((l.cine ? 1 : 0) - dof.amount) * Math.min(1, dt * 3);
      // the ground stays wet a while after the rain stops
      wetP.wet += (l.wet - wetP.wet) * Math.min(1, dt * (l.wet > wetP.wet ? 0.25 : 0.03));
      dof.focus += (l.focus - dof.focus) * Math.min(1, dt * 5); // a focus puller, not a snap
      // where a point far ahead was on screen last frame: how far the view
      // swung, which the shutter smears over half a frame (180 degrees)
      CUR_VP.multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse);
      const blurOn = settings.blur && !settings.calm && dt > 0;
      if (havePrev && blurOn) {
        camera.getWorldDirection(AHEAD).multiplyScalar(80).add(camera.position);
        AHEAD.applyMatrix4(PREV_VP);
        // AHEAD is now last frame's NDC of a point at the middle of this one
        let bx = -AHEAD.x * 0.5;
        let by = -AHEAD.y * 0.5;
        const len = Math.hypot(bx, by);
        // half the swing; ignore jumps (a cut, a respawn) and the tiniest drift
        const k = len > 0.25 || len < 0.0015 ? 0 : 0.5 * Math.min(1, 0.035 / Math.max(len * 0.5, 1e-6));
        bx *= k;
        by *= k;
        u.uBlur.value.set(bx, by);
      } else u.uBlur.value.set(0, 0);
      PREV_VP.copy(CUR_VP);
      havePrev = true;
      u.uCA.value = settings.lens ? 0.006 + 0.03 * Math.min(1, l.hurt) : 0;
      const sunIn = TMP.z < 1 && u.uSun.value.x > 0.02 && u.uSun.value.x < 0.98 && u.uSun.value.y > 0.02 && u.uSun.value.y < 0.98;
      u.uFlare.value = settings.lens && !l.indoor && sunIn ? facing * THREE.MathUtils.smoothstep(l.day, 0.2, 0.6) * (1 - THREE.MathUtils.smoothstep(l.cloud, 0.4, 0.85)) : 0;
    },
  };
}
