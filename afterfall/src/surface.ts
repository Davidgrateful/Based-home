// Real surfaces: photo-scanned wood, painted metal, corrugated iron, woven
// canvas, rock, asphalt, concrete, brick, stucco and roof shingles (Poly
// Haven, CC0; tools/world/textures.py), laid onto props
// by projecting from three sides in the object's own space ("triplanar"), so
// boxes, extrusions and rocks need no hand-made UVs and the pattern stays put
// on things that sway. The object keeps its own colour: the photo brings the
// grain, dents and ribs (light and shade, a little of its hue) and the bumps.
//
// Chains onto whatever shader hook the material already has (grime, wind), so
// apply it last. Phones take one projection instead of three.

import * as THREE from "three";

export type SurfSet = "planks" | "paint" | "corrugated" | "weave" | "rock" | "asphalt" | "concrete" | "brick" | "stucco" | "shingle";

export interface SurfOpts {
  /** tiles per metre */
  tile?: number;
  /** how much of the photo's light and shade reaches the colour (0..1) */
  albedo?: number;
  /** how much of the photo's own hue comes through (0..1) */
  hue?: number;
  /** bump strength */
  normal?: number;
  /** how much the roughness map varies the shine (0..1) */
  rough?: number;
  /** project in world space, so brick courses and slab joints run on unbroken
   *  across the separate boxes a wall is built from (static things only).
   *  Default: on for the building sets, off for the rest. */
  world?: boolean;
}

/** Sets laid on buildings and roads, which never move: world space by default. */
const WORLD_SETS = new Set<SurfSet>(["asphalt", "concrete", "brick", "stucco", "shingle"]);

// mean linear colour and roughness of each set, so the photo only adds variation
const AVG: Record<SurfSet, [number, number, number, number]> = {
  planks: [0.0793, 0.055, 0.0403, 0.738],
  paint: [0.1631, 0.0429, 0.0214, 0.823],
  corrugated: [0.1953, 0.1901, 0.1821, 0.617],
  weave: [0.0771, 0.1717, 0.2789, 0.813],
  rock: [0.1202, 0.0584, 0.0273, 0.835],
  asphalt: [0.1078, 0.1065, 0.0943, 0.771],
  concrete: [0.2569, 0.2248, 0.1562, 0.774],
  brick: [0.1537, 0.0982, 0.0809, 0.532],
  stucco: [0.4245, 0.4207, 0.4000, 0.888],
  shingle: [0.1089, 0.1063, 0.0972, 0.857],
};

/** Tiles per metre for each photo at its real size (Poly Haven's measured
 *  dimensions): asphalt 3 m, concrete 2.16 m, brick 1 m, stucco 1.8 m, shingle
 *  courses 8 m. */
export const REAL_TILE: Partial<Record<SurfSet, number>> = {
  asphalt: 1 / 3,
  concrete: 1 / 2.16,
  brick: 1,
  stucco: 1 / 1.8,
  shingle: 1 / 8,
};

const params = new URLSearchParams(location.search);
const touch = params.has("touch") || matchMedia("(pointer: coarse)").matches;
const FAST = params.has("low") || (touch && !params.has("high"));

interface Maps {
  d: THREE.Texture;
  n: THREE.Texture;
  r: THREE.Texture;
  /** 0 until all three maps have arrived (a missing map would read black) */
  on: { value: number };
}
const cache = new Map<SurfSet, Maps>();
const loader = new THREE.TextureLoader();

function maps(set: SurfSet): Maps {
  let m = cache.get(set);
  if (m) return m;
  const on = { value: 0 };
  let left = 3;
  const load = (k: "d" | "n" | "r") => {
    const t = loader.load(`./world/tex/${set}-${k}.webp`, () => {
      if (--left === 0) on.value = 1;
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = k === "d" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = FAST ? 1 : 4;
    return t;
  };
  m = { d: load("d"), n: load("n"), r: load("r"), on };
  cache.set(set, m);
  return m;
}

export function surface<M extends THREE.MeshStandardMaterial>(m: M, set: SurfSet, o: SurfOpts = {}): M {
  m.userData.surf = true; // its own maps: gfx.ts leaves it alone
  const t = maps(set);
  const a = AVG[set];
  const u = {
    sD: { value: t.d },
    sN: { value: t.n },
    sR: { value: t.r },
    sOn: t.on,
    sTile: { value: o.tile ?? REAL_TILE[set] ?? 1 },
    sAlb: { value: o.albedo ?? 1 },
    sHue: { value: o.hue ?? 0 },
    sNK: { value: o.normal ?? 1 },
    sRK: { value: o.rough ?? 0.6 },
    sAvg: { value: new THREE.Vector4(a[0], a[1], a[2], a[3]) },
  };
  m.userData.surfU = u; // to tune it live
  const world = o.world ?? WORLD_SETS.has(set);
  const prev = m.onBeforeCompile;
  // read now, before the hook is replaced: the default key is the hook's own source
  const prevKey = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader =
      "varying vec3 vSP;\nvarying vec3 vSN;\n" +
      sh.vertexShader.replace(
        "#include <begin_vertex>",
        // the rest position: the pattern rides along when cloth billows
        world
          ? `#include <begin_vertex>
  {
    mat4 sM = modelMatrix;
  #ifdef USE_INSTANCING
    sM = sM * instanceMatrix;
  #endif
    vSP = (sM * vec4(transformed, 1.0)).xyz;
    vSN = mat3(sM) * normal;
  }`
          : "#include <begin_vertex>\n  vSP = position;\n  vSN = normal;",
      );
    sh.fragmentShader =
      `${FAST ? "#define S_FAST\n" : ""}${world ? "#define S_WORLD\n" : ""}varying vec3 vSP;
      varying vec3 vSN;
      uniform mat3 normalMatrix;
      uniform sampler2D sD, sN, sR;
      uniform float sOn, sTile, sAlb, sHue, sNK, sRK;
      uniform vec4 sAvg;
      vec3 sW;
      vec2 sUx, sUy, sUz;
      vec4 sTri(sampler2D t){
      #ifdef S_FAST
        return sW.x > 0.5 ? texture2D(t, sUx) : sW.y > 0.5 ? texture2D(t, sUy) : texture2D(t, sUz);
      #else
        return texture2D(t, sUx) * sW.x + texture2D(t, sUy) * sW.y + texture2D(t, sUz) * sW.z;
      #endif
      }
      ` +
      sh.fragmentShader
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          {
            vec3 sn0 = normalize(vSN);
            #ifdef S_FAST
              vec3 an = abs(sn0);
              sW = an.x > an.y && an.x > an.z ? vec3(1, 0, 0) : an.y > an.z ? vec3(0, 1, 0) : vec3(0, 0, 1);
            #else
              sW = pow(abs(sn0), vec3(4.0));
              sW /= sW.x + sW.y + sW.z;
            #endif
            vec3 sp = vSP * sTile;
            sUx = sp.zy; sUy = sp.zx; sUz = sp.xy; // from above, the grain runs along x
            vec3 sc = sTri(sD).rgb;
            float sL = dot(sc, vec3(0.2126, 0.7152, 0.0722)) / dot(sAvg.rgb, vec3(0.2126, 0.7152, 0.0722));
            vec3 sTint = mix(vec3(1.0), sc / max(sAvg.rgb, vec3(0.005)) / max(sL, 0.05), sHue);
            diffuseColor.rgb *= mix(vec3(1.0), clamp(sL, 0.15, 2.2) * sTint, sAlb * sOn);
          }`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor * mix(1.0, sTri(sR).g / sAvg.a, sRK * sOn), 0.04, 1.0);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          {
          #ifdef S_FAST
            vec2 sn = (sTri(sN).xy * 2.0 - 1.0) * sNK * sOn;
            vec3 sd = sW.x > 0.5 ? vec3(0.0, sn.y, sn.x) : sW.y > 0.5 ? vec3(sn.y, 0.0, sn.x) : vec3(sn, 0.0);
          #else
            vec2 nx = (texture2D(sN, sUx).xy * 2.0 - 1.0) * sNK * sOn;
            vec2 ny = (texture2D(sN, sUy).xy * 2.0 - 1.0) * sNK * sOn;
            vec2 nz = (texture2D(sN, sUz).xy * 2.0 - 1.0) * sNK * sOn;
            vec3 sd = vec3(0.0, nx.y, nx.x) * sW.x + vec3(ny.y, 0.0, ny.x) * sW.y + vec3(nz, 0.0) * sW.z;
          #endif
          #ifdef S_WORLD
            normal = normalize(normal + mat3(viewMatrix) * sd * faceDirection);
          #else
            normal = normalize(normal + normalMatrix * sd * faceDirection);
          #endif
          }`,
        );
  };
  m.customProgramCacheKey = () => prevKey + (world ? "|surfw" : "|surf");
  return m;
}
