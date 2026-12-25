// The surface and light pass, seven steps on top of the old renderer:
//
//   1  normal maps      fine surface relief on every lit material: world-space
//                       (triplanar) so a 20 m wall and a 20 cm crate get the
//                       same grain, no UVs needed, faded out with distance
//   2  roughness maps   the shine varies across a surface: smudges on metal,
//                       damp and dry patches on wood and stone
//   3  soft shadows     contact-hardening: sharp where a thing meets the
//                       ground, wider the further the shadow falls
//   4  ambient occlusion GTAO at half resolution, from the frame's own depth
//                       (no second render of the scene)
//   5  volumetric light lamps and fires glow in the fog round them; the moon
//                       and sun throw shafts through the trees
//   6  emissive bloom   only things that give off light bloom: a mask pass
//                       of the emissive layer, depth-tested against the frame
//   7  ACES + exposure  ACES filmic (as before), with an eye that adapts a
//                       little to how bright the frame is, never so far the
//                       night stops being night
//
// `gfx.level` turns them on in order (for the before/after shots); the game
// runs at 7 on desktop. Phones (LOW) get 1, 2 and 7: cheap texture work and
// the exposure; none of the extra passes.

import * as THREE from "three";

export const gfx = {
  /** How many of the seven steps are on. */
  level: 7,
  low: false,
  onLevel: [] as ((n: number) => void)[],
  setLevel(n: number) {
    this.level = n;
    U.uGfxN.value = n >= 1 ? 1 : 0;
    U.uGfxR.value = n >= 2 ? 1 : 0;
    for (const f of this.onLevel) f(n);
  },
};

// ---------------------------------------------------------------- the noise
// One 256 px tileable texture: R a height field (fbm), G a slower patchy
// field for roughness, B fine speckle.
function noiseTexture() {
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  const lattice = (s: number) => {
    const g = new Float32Array(s * s);
    for (let i = 0; i < g.length; i++) g[i] = Math.random();
    return (x: number, y: number) => {
      const x0 = Math.floor(x), y0 = Math.floor(y);
      const fx = x - x0, fy = y - y0;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const at = (i: number, j: number) => g[((j % s) + s) % s * s + (((i % s) + s) % s)];
      const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
      return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    };
  };
  const oct = [4, 8, 16, 32, 64].map((s) => ({ s, f: lattice(s) }));
  const patch = [3, 6].map((s) => ({ s, f: lattice(s) }));
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let h = 0, w = 0, amp = 1;
      for (const o of oct) {
        h += o.f((x / N) * o.s, (y / N) * o.s) * amp;
        w += amp;
        amp *= 0.55;
      }
      h /= w;
      const p = (patch[0].f((x / N) * 3, (y / N) * 3) * 0.65 + patch[1].f((x / N) * 6, (y / N) * 6) * 0.35);
      const i = (y * N + x) * 4;
      data[i] = Math.round(THREE.MathUtils.clamp((h - 0.5) * 1.8 + 0.5, 0, 1) * 255);
      data[i + 1] = Math.round(THREE.MathUtils.clamp((p - 0.5) * 2.2 + 0.5, 0, 1) * 255);
      data[i + 2] = Math.round(Math.random() * 255);
      data[i + 3] = 255;
    }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const U = {
  uGfxN: { value: 1 },
  uGfxR: { value: 1 },
  tGfx: { value: null as THREE.Texture | null },
};

// ---------------------------------------------------------------- steps 1 + 2
const VERT_DECL = /* glsl */ `
varying vec3 vGfxWP;
`;
const VERT_BODY = /* glsl */ `
{
  vec4 gfxP = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    gfxP = batchingMatrix * gfxP;
  #endif
  #ifdef USE_INSTANCING
    gfxP = instanceMatrix * gfxP;
  #endif
  vGfxWP = ( modelMatrix * gfxP ).xyz;
}
`;
const FRAG_DECL = /* glsl */ `
varying vec3 vGfxWP;
uniform sampler2D tGfx;
uniform float uGfxN, uGfxR;
uniform vec3 gfxP; // strength, scale (per metre), roughness variation
vec2 gfxD = vec2( 0.0 );
vec3 gfxTri( vec3 p, vec3 bw ) {
  return texture2D( tGfx, p.yz ).rgb * bw.x + texture2D( tGfx, p.zx ).rgb * bw.y + texture2D( tGfx, p.xy ).rgb * bw.z;
}
vec3 gfxOne( vec3 p, vec3 bw ) {
  // phones: the one projection that faces the surface most
  vec2 uv = bw.x > bw.y ? ( bw.x > bw.z ? p.yz : p.xy ) : ( bw.y > bw.z ? p.zx : p.xy );
  return texture2D( tGfx, uv ).rgb;
}
vec3 gfxPerturb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir ) {
  vec3 vSigmaX = dFdx( surf_pos );
  vec3 vSigmaY = dFdy( surf_pos );
  vec3 R1 = cross( vSigmaY, surf_norm );
  vec3 R2 = cross( surf_norm, vSigmaX );
  float fDet = dot( vSigmaX, R1 ) * faceDir;
  vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
  return normalize( abs( fDet ) * surf_norm - vGrad );
}
`;
// after the metalness map: work out the relief, vary the roughness
const FRAG_ROUGH = /* glsl */ `
{
  vec3 gN = normalize( cross( dFdx( vGfxWP ), dFdy( vGfxWP ) ) );
  vec3 bw = pow( abs( gN ), vec3( 4.0 ) );
  bw /= dot( bw, vec3( 1.0 ) );
  float dist = length( vViewPosition );
  float near = 1.0 - smoothstep( 10.0, 45.0, dist );
  vec3 p = vGfxWP * gfxP.y;
  vec3 a = gfxTri( p, bw );
  float h = a.r * 0.62;
  if ( near > 0.01 ) h += gfxTri( p * 3.7, bw ).r * 0.38;
  // relief: the slope of the height across this pixel
  gfxD = vec2( dFdx( h ), dFdy( h ) ) * gfxP.x * uGfxN * near;
  // shine: patchy (G), a touch of speckle (B), around the material's own value
  float rv = gfxTri( vGfxWP * gfxP.y * 0.23, bw ).g * 0.85 + a.r * 0.15;
  roughnessFactor = clamp( roughnessFactor * mix( 1.0, 0.7 + 0.6 * rv, gfxP.z * uGfxR ), 0.035, 1.0 );
}
`;
const FRAG_NORMAL = /* glsl */ `
if ( uGfxN > 0.0 ) normal = gfxPerturb( - vViewPosition, normal, gfxD, faceDirection );
`;

/** Decided once per material, so a fade that changes opacity never flips it. */
const decided = new WeakMap<THREE.Material, THREE.Vector3 | null>();
function surfaceFor(m: THREE.MeshStandardMaterial): THREE.Vector3 | null {
  let d = decided.get(m);
  if (d !== undefined) return d;
  const skip = !!m.normalMap || !!m.bumpMap || (m.transparent && m.opacity < 0.9) || m.wireframe || m.userData.surf || m.userData.noGfx;
  if (skip) d = null;
  // strength is the relief depth in metres; scale is noise tiles per metre
  else if (m.metalness > 0.45) d = new THREE.Vector3(0.0018, 2.2, 0.7); // metal: fine pitting, smudged shine
  else if (m.roughness >= 0.88) d = new THREE.Vector3(0.012, 0.9, 0.5); // stone, earth, bark, raw wood
  else d = new THREE.Vector3(0.005, 1.4, 0.6); // paint, plastic, finished wood
  decided.set(m, d);
  return d;
}

/** Steps 1 and 2 for every MeshStandardMaterial from the moment it first
 *  compiles: a hook on the class, which hooks that chain to their previous
 *  one (surface, grime, wind, near-fade) pass through. */
function installSurfaces(low: boolean) {
  const P = THREE.MeshStandardMaterial.prototype as unknown as {
    onBeforeCompile: (this: THREE.MeshStandardMaterial, s: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => void;
    customProgramCacheKey: (this: THREE.MeshStandardMaterial) => string;
  };
  const base = P.onBeforeCompile;
  const rough = low ? FRAG_ROUGH.replace(/gfxTri\(/g, "gfxOne(").replace("if ( near > 0.01 )", "if ( false )") : FRAG_ROUGH;
  P.onBeforeCompile = function (shader, r) {
    base.call(this, shader, r);
    const params = surfaceFor(this);
    if (!params) return;
    shader.uniforms.tGfx = U.tGfx;
    shader.uniforms.uGfxN = U.uGfxN;
    shader.uniforms.uGfxR = U.uGfxR;
    shader.uniforms.gfxP = { value: params };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + VERT_DECL)
      .replace("#include <project_vertex>", VERT_BODY + "\n#include <project_vertex>");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + FRAG_DECL)
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\n" + rough)
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + FRAG_NORMAL);
  };
  P.customProgramCacheKey = function () {
    return this.onBeforeCompile.toString() + (surfaceFor(this) ? "|gfx1" : "");
  };
}

// ---------------------------------------------------------------- step 3
// Contact-hardening shadows for the PCF path. The shadow map is compare-only,
// so the blocker search asks "is something at least d closer to the light?"
// at a few depths over a wide disc, which gives how far the shadow has
// fallen; the filter disc then grows with that distance.
const PCF_HEAD = "float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {";
const PCSS = /* glsl */ `
	float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
		float shadow = 1.0;
		shadowCoord.xyz /= shadowCoord.w;
		shadowCoord.z += shadowBias;
		bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
		bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
		if ( frustumTest ) {
			vec2 texel = vec2( 1.0 ) / shadowMapSize;
			float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
			// blocker search: 5 taps, 3 depths (0, ~1 m, ~4 m toward the light)
			float o0 = 0.0, o1 = 0.0, o2 = 0.0;
			float search = 9.0 * texel.x;
			for ( int i = 0; i < 5; i ++ ) {
				vec2 uv = shadowCoord.xy + vogelDiskSample( i, 5, phi ) * search;
				o0 += 1.0 - texture( shadowMap, vec3( uv, shadowCoord.z ) );
				o1 += 1.0 - texture( shadowMap, vec3( uv, shadowCoord.z - 0.0046 ) );
				o2 += 1.0 - texture( shadowMap, vec3( uv, shadowCoord.z - 0.018 ) );
			}
			if ( o0 < 0.01 ) return 1.0; // nothing between this and the light
			// how far the shadow fell, in metres (roughly)
			float fall = ( o0 * 0.4 + o1 * 1.8 + o2 * 4.5 ) / o0;
			float r = clamp( fall * 1.15, 1.0, 9.0 ) * texel.x * ( shadowRadius / 3.0 );
			float s = 0.0;
			for ( int i = 0; i < 10; i ++ ) s += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 10, phi ) * r, shadowCoord.z ) );
			shadow = s * 0.1;
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
`;
let pcfOriginal: string | null = null;
function setShadows(soft: boolean) {
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  const src = C.shadowmap_pars_fragment;
  if (pcfOriginal === null) pcfOriginal = src;
  if (!soft) {
    C.shadowmap_pars_fragment = pcfOriginal;
    return;
  }
  const at = pcfOriginal.indexOf(PCF_HEAD);
  if (at < 0) return; // a three.js we don't know: keep its own shadows
  // replace the PCF getShadow (up to the VSM branch that follows it)
  const end = pcfOriginal.indexOf("#elif defined( SHADOWMAP_TYPE_VSM )", at);
  C.shadowmap_pars_fragment = pcfOriginal.slice(0, at) + PCSS + "\n\t" + pcfOriginal.slice(end);
}

// ---------------------------------------------------------------- step 5
// Lamps and fires: a glow in the fog round each light, breathing with it.
function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,0.55)");
  grd.addColorStop(0.25, "rgba(255,255,255,0.22)");
  grd.addColorStop(0.6, "rgba(255,255,255,0.05)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
interface Halo {
  light: THREE.PointLight | THREE.SpotLight;
  sprite: THREE.Sprite;
  base: number;
  size: number;
}
const halos: Halo[] = [];
const haloLit = new WeakSet<THREE.Light>();
let haloTex: THREE.Texture | null = null;
let haloRoot: THREE.Group | null = null;
function addHalo(scene: THREE.Scene, l: THREE.PointLight | THREE.SpotLight) {
  if (haloLit.has(l)) return;
  haloLit.add(l);
  haloTex ??= glowTexture();
  if (!haloRoot) {
    haloRoot = new THREE.Group();
    haloRoot.name = "gfx-halos";
    haloRoot.userData.gfxHalo = true;
    scene.add(haloRoot);
  }
  const mat = new THREE.SpriteMaterial({ map: haloTex, color: l.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const s = new THREE.Sprite(mat);
  const range = l.distance > 0 ? l.distance : 8;
  const size = THREE.MathUtils.clamp(range * 0.5, 1.4, 6);
  s.scale.setScalar(size);
  s.renderOrder = 5;
  s.userData.gfxHalo = true;
  s.raycast = () => {};
  s.visible = false;
  haloRoot.add(s);
  halos.push({ light: l, sprite: s, base: Math.max(0.3, l.intensity), size });
}

/** Plain {x,y,z} objects on purpose: three's uniform cloning copies vectors
 *  but passes plain objects through by reference, so every fogged material
 *  ends up holding these same two objects and one write per frame reaches
 *  them all. */
export const SUN_VIEW = { x: 0, y: 0, z: -1 };
export const SUN_SCATTER = { x: 0, y: 0, z: 0 };
function installFogScatter() {
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  if (C.fog_fragment.includes("fogSunView")) return;
  C.fog_pars_vertex = C.fog_pars_vertex.replace("varying float vFogDepth;", "varying float vFogDepth;\n\tvarying vec3 vFogView;");
  C.fog_vertex = C.fog_vertex.replace("vFogDepth = - mvPosition.z;", "vFogDepth = - mvPosition.z;\n\tvFogView = mvPosition.xyz;");
  C.fog_pars_fragment = C.fog_pars_fragment.replace(
    "varying float vFogDepth;",
    "varying float vFogDepth;\n\tvarying vec3 vFogView;\n\tuniform vec3 fogSunView;\n\tuniform vec3 fogSunCol;",
  );
  C.fog_fragment = C.fog_fragment.replace(
    "gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );",
    `float fogMu = dot( normalize( vFogView ), fogSunView );
	// Henyey-Greenstein, g = 0.62 (forward-scattering mist), plus a floor
	float fogHG = 0.0613 / pow( 1.3844 - 1.24 * fogMu, 1.5 );
	vec3 fogLit = fogColor + fogSunCol * ( fogHG + 0.03 );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogLit, fogFactor );`,
  );
  const L = THREE.UniformsLib as unknown as Record<string, Record<string, { value: unknown }>>;
  L.fog.fogSunView = { value: SUN_VIEW };
  L.fog.fogSunCol = { value: SUN_SCATTER };
  const S = THREE.ShaderLib as unknown as Record<string, { uniforms: Record<string, { value: unknown }> }>;
  for (const k in S) {
    const u = S[k].uniforms;
    if (u && u.fogColor) {
      u.fogSunView = { value: SUN_VIEW };
      u.fogSunCol = { value: SUN_SCATTER };
    }
  }
}
installFogScatter();

// ---------------------------------------------------------------- the frame
export const BLOOM_LAYER = 7;

let scanT = 0;
let scanList: THREE.Object3D[] = [];
let scanI = 0;
const HSL = { h: 0, s: 0, l: 0 };
/** Does this thing give off light (and so belong in the bloom)? */
function glows(o: THREE.Object3D, m: THREE.Material) {
  if (o.userData.noGlow || m.userData.noGlow) return false;
  if (m.blending === THREE.AdditiveBlending) return true;
  const st = m as THREE.MeshStandardMaterial;
  if (st.emissive && (st.emissive.r + st.emissive.g + st.emissive.b) * (st.emissiveIntensity ?? 1) > 0.12 && !st.emissiveMap) return true;
  if (st.emissiveMap && (st.emissiveIntensity ?? 1) > 0.3) return true;
  const b = m as THREE.MeshBasicMaterial;
  if (b.isMeshBasicMaterial || (m as THREE.SpriteMaterial).isSpriteMaterial || (m as THREE.PointsMaterial).isPointsMaterial) {
    if (b.toneMapped === false) return true;
    if (b.map && !(m as THREE.SpriteMaterial).isSpriteMaterial) return false;
    b.color.getHSL(HSL);
    return HSL.l > 0.55 && Math.max(b.color.r, b.color.g, b.color.b) > 0.5;
  }
  return false;
}
const PBR_L = new THREE.Color();
/** Physically based conformance, once per material. Metalness is a switch in
 *  the real world: bare metal (1) or not (0); the in-between values here were
 *  from before there was an environment to reflect (a pure metal with nothing
 *  to reflect renders black). Bright "metal" becomes metal; dark half-metal is
 *  paint, oxide or dirt over it, which is a dielectric. And no dielectric is
 *  darker than charcoal (~0.04 linear) or lighter than fresh snow or white
 *  paint (~0.85): base colours are kept in that range (measured albedo tables;
 *  colours that tint a texture map are left alone). */
function conformPBR(m: THREE.Material) {
  const st = m as THREE.MeshStandardMaterial;
  if (!st.isMeshStandardMaterial || st.userData.pbr) return;
  st.userData.pbr = 1;
  if (st.userData.pbrKeep || st.metalnessMap) return;
  PBR_L.copy(st.color);
  const lum = 0.2126 * PBR_L.r + 0.7152 * PBR_L.g + 0.0722 * PBR_L.b;
  // glass and screens were often faked as dark smooth "metal": they're dielectric
  const glassy = st.transparent || (lum < 0.05 && st.roughness <= 0.15);
  if (!glassy && (st.metalness >= 0.7 || (st.metalness >= 0.5 && lum >= 0.2))) {
    st.metalness = 1;
    // even dirty iron reflects ~20% or more: lift a too-dark metal
    if (!st.map && lum < 0.18) st.color.multiplyScalar(0.18 / Math.max(lum, 0.01));
  } else if (st.metalness > 0) st.metalness = 0;
  if (st.metalness === 0 && !st.map) {
    const mx = Math.max(st.color.r, st.color.g, st.color.b);
    if (mx > 0.85) st.color.multiplyScalar(0.85 / mx);
    else if (lum < 0.02) st.color.lerp(PBR_L.setRGB(0.02, 0.02, 0.02), 1 - lum / 0.02);
  }
}

/** Walks the scene a slice at a time: new lights get their glow, things
 *  that give off light join the bloom layer. */
function scan(scene: THREE.Scene, dt: number) {
  scanT -= dt;
  if (scanI >= scanList.length) {
    if (scanT > 0) return;
    scanT = 1.2;
    scanList = [];
    scene.traverse((o) => scanList.push(o));
    scanI = 0;
  }
  const end = Math.min(scanList.length, scanI + 1500);
  for (; scanI < end; scanI++) {
    const o = scanList[scanI];
    if (o.userData.gfxHalo) continue;
    if ((o as THREE.PointLight).isPointLight || (o as THREE.SpotLight).isSpotLight) {
      if (!gfx.low) addHalo(scene, o as THREE.PointLight);
      continue;
    }
    const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!mat) continue;
    const list = Array.isArray(mat) ? mat : [mat];
    for (const m of list) conformPBR(m);
    for (const m of list) if (glows(o, m)) { o.layers.enable(BLOOM_LAYER); break; }
  }
}

const tmpV = new THREE.Vector3();
const tmpC = new THREE.Vector3();
/** Per frame: halos sit at their lights (pulled toward you a little, so the
 *  glow is never sliced by the ground it hangs over), breathe with them and
 *  thicken with the fog. */
function updateHalos(scene: THREE.Scene, cam: THREE.Camera) {
  const fog = scene.fog as THREE.FogExp2 | null;
  const dens = fog && "density" in fog ? fog.density : 0.01;
  const on = gfx.level >= 5;
  cam.getWorldPosition(tmpC);
  for (let i = halos.length - 1; i >= 0; i--) {
    const h = halos[i];
    const l = h.light;
    let vis = on && l.visible && l.intensity > 0.01;
    let top: THREE.Object3D = l;
    for (let p: THREE.Object3D | null = l.parent; p; p = p.parent) {
      if (!p.visible) vis = false;
      top = p;
    }
    if (top !== scene) vis = false; // its tile has been unloaded
    h.sprite.visible = vis;
    if (!vis) continue;
    l.getWorldPosition(tmpV);
    const d = tmpV.distanceTo(tmpC);
    // a halo in mist has an angular size, not a size in metres: walking up to
    // a fire, it must not swell past the view and wash the frame in its colour
    const size = Math.min(h.size, 0.5 * d);
    h.sprite.scale.setScalar(size);
    const pull = Math.min(size * 0.45, d * 0.5);
    h.sprite.position.copy(tmpV).addScaledVector(tmpC.clone().sub(tmpV).normalize(), pull);
    const k = THREE.MathUtils.clamp(l.intensity / h.base, 0, 1.6);
    const fogK = THREE.MathUtils.clamp(dens / 0.012, 0.35, 2.2);
    const near = THREE.MathUtils.smoothstep(d, 2.5, 8); // up close the light itself is the glare
    const far = 1 - THREE.MathUtils.smoothstep(d, 60, 110);
    const mat = h.sprite.material as THREE.SpriteMaterial;
    mat.opacity = 0.36 * k * fogK * near * far;
    mat.color.copy(l.color);
  }
}

/** The exposure the game set (ctx.ts); the eye adapts around it. */
let baseExposure = 1.25;
let eye = 1;
let gfxRecompile = false;
let isHigh = false;

export function installGfx(o: { low: boolean; high: boolean; exposure: number }) {
  gfx.low = o.low;
  isHigh = o.high;
  U.tGfx.value = noiseTexture();
  baseExposure = o.exposure;
  installSurfaces(o.low);
  if (o.high) setShadows(true);
  gfx.onLevel.push((n) => {
    if (!isHigh) return;
    const want = n >= 3;
    const C = THREE.ShaderChunk as unknown as Record<string, string>;
    const isSoft = pcfOriginal !== null && C.shadowmap_pars_fragment !== pcfOriginal;
    if (want !== isSoft) {
      setShadows(want);
      gfxRecompile = true; // every lit material rebuilds with the new shadow code
    }
  });
}

export interface GfxLook {
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  day: number;
  cloud: number;
  indoor: boolean;
}
const SV = new THREE.Vector3();
/** Once a frame, before the render. `avgLum` is the last measured average
 *  linear luminance of the frame (before tone mapping), or null. */
export function gfxFrame(dt: number, scene: THREE.Scene, cam: THREE.Camera, renderer: THREE.WebGLRenderer, l: GfxLook, avgLum: number | null) {
  scan(scene, dt);
  if (gfxRecompile) {
    gfxRecompile = false;
    scene.traverse((ob) => {
      const m = (ob as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
    });
  }
  updateHalos(scene, cam);
  // step 5: the haze toward the key light
  SV.copy(l.sunDir).transformDirection(cam.matrixWorldInverse);
  SUN_VIEW.x = SV.x;
  SUN_VIEW.y = SV.y;
  SUN_VIEW.z = SV.z;
  const k = gfx.level >= 5 && !l.indoor ? THREE.MathUtils.lerp(0.035, 0.2, THREE.MathUtils.smoothstep(l.day, 0.15, 0.8)) * (1 - 0.55 * THREE.MathUtils.smoothstep(l.cloud, 0.4, 0.95)) : 0;
  SUN_SCATTER.x = l.sunColor.r * k;
  SUN_SCATTER.y = l.sunColor.g * k;
  SUN_SCATTER.z = l.sunColor.b * k;
  // step 7: the eye. Night stays night: it opens a little in the dark and
  // closes a little in bright day, around the exposure the game chose.
  if (gfx.level >= 7) {
    let want = THREE.MathUtils.lerp(1.1, 0.9, THREE.MathUtils.smoothstep(l.day, 0.2, 0.85));
    if (avgLum !== null && avgLum > 0) want *= THREE.MathUtils.clamp(Math.pow(0.18 / avgLum, 0.22), 0.86, 1.14);
    if (l.indoor) want *= 1.05;
    eye += (want - eye) * Math.min(1, dt * 0.9);
  } else eye += (1 - eye) * Math.min(1, dt * 6);
  renderer.toneMappingExposure = baseExposure * eye;
}
/** For anything that wants to set the exposure the eye adapts around. */
export function setBaseExposure(v: number) {
  baseExposure = v;
}
