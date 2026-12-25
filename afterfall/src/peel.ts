// Peeling paint, for weathered wooden buildings.
//
// How exterior paint actually fails on clapboard (builders' and extension
// guides: moisture is nearly always the cause): water gets into the wood and
// swells it under the paint until the bond lets go. So it goes first
//  - on the lower courses, where rain splashes back off the ground,
//  - along each board's bottom lap edge, which wicks water in,
//  - and in old thick coats it cracks and lifts in flakes rather than blisters.
// Under it: a pale primer ring at the edges of each flake, then bare wood gone
// silver-grey in the weather, its grain running along the board.
//
// All procedural (3D noise on the world position, so any wall in any
// orientation works), on top of the material's own colour and map: paint where
// the mask holds, primer and grey wood where it doesn't, the flake edges raised
// (a normal bump from the paint's thickness) with a dark line under each lift,
// paint satin and the wood rough.

import * as THREE from "three";
import { Q_LOW } from "./quality";

export interface PeelOpts {
  /** world height of the ground at the building (for the splash zone) */
  ground: number;
  /** 0 fresh .. 1 most of the paint gone. Typically 0.3 - 0.6. */
  amount?: number;
  /** boards per uv unit, for the lap edges (0: no boards, e.g. trim) */
  boards?: number;
}

export function peeling<T extends THREE.MeshStandardMaterial>(m: T, o: PeelOpts): T {
  const amount = o.amount ?? 0.45;
  const boards = o.boards ?? 0;
  m.userData.noGfx = true;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r);
    s.uniforms.uPeelGround = { value: o.ground };
    s.uniforms.uPeelAmt = { value: amount };
    s.uniforms.uPeelBoards = { value: boards };
    s.defines = { ...(s.defines ?? {}), USE_UV: "", PEEL_OCT: Q_LOW ? 2 : 4 };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPeelP;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        {
          vec4 pp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
          pp = instanceMatrix * pp;
          #endif
          vPeelP = (modelMatrix * pp).xyz;
        }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uPeelGround, uPeelAmt, uPeelBoards;
        varying vec3 vPeelP;
        float pH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float pN(vec3 x) {
          vec3 i = floor(x), f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(pH(i), pH(i + vec3(1, 0, 0)), f.x), mix(pH(i + vec3(0, 1, 0)), pH(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(pH(i + vec3(0, 0, 1)), pH(i + vec3(1, 0, 1)), f.x), mix(pH(i + vec3(0, 1, 1)), pH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }
        float pF(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < PEEL_OCT; i++) { v += a * pN(p); p = p * 2.13 + 7.1; a *= 0.5; } return v; }
        // 1 where paint holds, 0 bare; and the paint's "thickness" for the bump
        float peelBare;
        float peelPrimer;
        float peelLift;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        {
          vec3 P = vPeelP;
          // flakes: big patches broken by finer cracking, stretched a little
          // along the boards (old paint splits along the grain)
          float n = pF(P * vec3(2.2, 3.4, 2.2)) * 0.75 + pF(P * vec3(9.0, 14.0, 9.0)) * 0.25;
          // where it goes first: low on the wall (splash-back) and at the laps
          float hgt = P.y - uPeelGround;
          float splash = 1.0 - smoothstep(0.15, 1.3, hgt);
          float lap = 0.0;
          if (uPeelBoards > 0.0) lap = 1.0 - smoothstep(0.0, 0.22, fract(vUv.y * uPeelBoards));
          // and a broad weather side: some stretches of wall worse than others
          float side = pN(P * 0.35 + 3.0);
          float th = 1.0 - uPeelAmt * (0.55 + 0.6 * side) - splash * 0.28 - lap * 0.12;
          peelBare = smoothstep(th - 0.012, th + 0.012, n);
          peelPrimer = smoothstep(th - 0.05, th - 0.012, n) * (1.0 - peelBare);
          peelLift = smoothstep(th - 0.07, th - 0.035, n) * (1.0 - peelBare);
          // grey weathered wood, grain along the board (horizontal)
          float grain = pN(vec3(P.x * 1.5 + P.z * 1.5, P.y * 60.0, P.z * 0.5)) * 0.6 + pN(P * vec3(4.0, 120.0, 4.0)) * 0.4;
          vec3 wood = mix(vec3(0.13, 0.12, 0.105), vec3(0.27, 0.255, 0.225), grain);
          wood *= 0.8 + 0.25 * pN(P * 0.9);
          vec3 primer = vec3(0.62, 0.6, 0.55);
          vec3 c = diffuseColor.rgb;
          c = mix(c, primer, peelPrimer * 0.7);
          c *= 1.0 - peelLift * (1.0 - peelPrimer) * 0.28; // the shadow under a lifted edge
          diffuseColor.rgb = mix(c, wood, peelBare);
        }`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(min(roughnessFactor, 0.72), 0.94, peelBare);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        {
          // the paint stands proud of the bare wood: bump its edges in screen space
          float H = (1.0 - peelBare) + peelLift * 0.6;
          vec3 pdx = dFdx(-vViewPosition), pdy = dFdy(-vViewPosition);
          float hx = dFdx(H), hy = dFdy(H);
          vec3 r1 = cross(pdy, normal), r2 = cross(normal, pdx);
          float det = dot(pdx, r1);
          // (three's perturbNormalArb, with the paint's edge ~4 mm proud)
          vec3 grad = sign(det) * (hx * r1 + hy * r2) * 0.004;
          normal = normalize(abs(det) * normal - grad);
        }`,
      );
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => key() + `|peel${boards > 0 ? 1 : 0}`;
  return m;
}
