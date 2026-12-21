// Weathering for anything that's been out in this place too long: mud thrown
// up the lower part, rain streaks running down from the top, specks of grit,
// and the dirt dulling whatever shine it had. Computed in world space, so it
// doesn't care how a face is unwrapped (boxes, extrusions, anything).

import * as THREE from "three";

export interface GrimeOpts {
  /** overall strength (0..1+) */
  k?: number;
  /** how high the mud reaches, in metres */
  band?: number;
  /**
   * "world": height is world y (things standing at y≈0, like the ambulance).
   * "local": height is measured from the mesh's own origin plus `lift`
   * (props on uneven ground: crates built around their centre).
   */
  ground?: "world" | "local";
  lift?: number;
  /** grit/streak scale: larger = finer, for small props */
  fine?: number;
}

export function grime<M extends THREE.MeshStandardMaterial>(m: M, o: GrimeOpts = {}): M {
  // settings go in as uniforms, so every weathered material shares one shader
  // program instead of compiling its own (that cost frames on slow devices)
  const u = {
    gK: { value: o.k ?? 1 },
    gB: { value: o.band ?? 1.35 },
    gLocal: { value: o.ground === "local" ? 1 : 0 },
    gLift: { value: o.lift ?? 0.25 },
    gFine: { value: o.fine ?? 1 },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = "varying vec3 vGW;\nvarying float vGO;\n" + sh.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\n  vGW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vGO = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).y;",
    );
    sh.fragmentShader =
      `varying vec3 vGW;
      varying float vGO;
      uniform float gK, gB, gLocal, gLift, gFine;
      float gh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float gn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(gh(i), gh(i + vec3(1,0,0)), f.x), mix(gh(i + vec3(0,1,0)), gh(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(gh(i + vec3(0,0,1)), gh(i + vec3(1,0,1)), f.x), mix(gh(i + vec3(0,1,1)), gh(i + vec3(1,1,1)), f.x), f.y), f.z); }
      ` + sh.fragmentShader
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          vec3 gP = vGW * gFine;
          float gH = mix(vGW.y, vGW.y - vGO + gLift, gLocal);
          float gMud = (1.0 - smoothstep(gB * 0.52, gB * (1.0 + gn(gP * 1.3) * 0.33), gH)) * smoothstep(0.25, 0.65, gn(gP * 3.1) * 0.7 + gn(gP * 9.0) * 0.3 + (gB - gH) / gB * 0.47);
          float gS = gn(vec3((gP.x + gP.z) * 13.0, gH * 0.5 / gB * 1.35, gP.x * 0.3));
          float gStreak = smoothstep(0.58, 0.92, gS) * smoothstep(gB * 0.67, gB * 1.85, gH);
          float gSpot = smoothstep(0.72, 0.9, gn(gP * 12.0)) * 0.6;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.058, 0.04) * (0.7 + 0.6 * gn(gP * 6.0)), gMud * 0.88 * gK);
          diffuseColor.rgb *= 1.0 - (gStreak * 0.38 + gSpot * 0.22) * gK;`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.92, clamp((gMud * 0.9 + gStreak * 0.4 + gSpot * 0.3) * gK, 0.0, 1.0));",
        );
  };
  m.customProgramCacheKey = () => "grime";
  return m;
}

/**
 * A loose sheet of paper that's been outside: curled at the edges, a soft
 * crease, damp and dirty where it lies on the ground. Geometry in the xz
 * plane (lying flat), so place it without rotating x.
 */
export function paperSheet(seed: number, w = 0.21, h = 0.29) {
  const g = new THREE.PlaneGeometry(w, h, 4, 5);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  const curlA = 0.03 + ((seed * 7.13) % 1) * 0.04, curlB = 0.02 + ((seed * 3.71) % 1) * 0.05;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / w, z = p.getZ(i) / h; // -0.5..0.5
    const crease = -Math.abs(x) * 0.012 * Math.sin(seed * 2.3); // folded once, down the middle
    const curl = Math.pow(Math.max(0, z), 2) * curlA * 4 + Math.pow(Math.max(0, -x), 2) * curlB * 4;
    p.setY(i, crease + curl);
  }
  g.computeVertexNormals();
  return g;
}
export const PAPER = grime(
  new THREE.MeshStandardMaterial({ color: 0xa8a294, roughness: 1, side: THREE.DoubleSide }),
  { ground: "local", band: 0.06, lift: 0.0, fine: 9, k: 0.55 },
);
