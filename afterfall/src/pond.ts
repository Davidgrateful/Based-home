// The pond below the Old Camp: where the people who lived there drew their
// water. Black and still under the Blackwood, a few planks run out into it,
// reeds round the edge. The surface catches the sky at a glancing angle,
// shivers in the wind, and rings up when it rains. Shallow edges show the mud.
//
// The ground is carved for it in world.ts (heightAt); this builds what sits
// in and around the hollow.

import * as THREE from "three";
import { WIND_DECL, windGLSL, windUniforms } from "./wind";
import { surface } from "./surface";

/** Centre, radius of open water (m), and the water level (set once the terrain is known). */
export const POND = { x: -61, z: -18, r: 7.5, y: Number.NaN };

/** Distance from the pond's centre. */
export const pondDist = (x: number, z: number) => Math.hypot(x - POND.x, z - POND.z);

/**
 * The hollow: a bowl under the water and a low bank round it, blended into
 * whatever the ground was doing. `water` is the level, `g` the ground before.
 */
export function pondCarve(x: number, z: number, g: number, water: number) {
  const d = pondDist(x, z);
  const R = POND.r;
  if (d > R + 6) return g;
  const ss = THREE.MathUtils.smoothstep;
  const bowl = water - 0.95 * (1 - ss(d, 0, R * 0.92)) + 0.3 * ss(d, R * 0.82, R + 3);
  return g + (bowl - g) * (1 - ss(d, R + 1, R + 6));
}

/** Live values the world feeds in each frame. */
export const POND_U = {
  uRain: { value: 0 },
  uSky: { value: new THREE.Color(0x8a939c) },
};

export function buildPond(scene: THREE.Scene, heightAt: (x: number, z: number) => number, low: boolean) {
  const g = new THREE.Group();
  const Y = POND.y;

  // ---- the water: a fine disc with each vertex's depth, for the muddy shallows
  // a polar grid, so the depth varies smoothly across it
  const rings = low ? 10 : 18;
  const segs = low ? 40 : 72;
  const pos: number[] = [];
  const depth: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const r = ((POND.r + 0.6) * i) / rings;
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      pos.push(x, 0, z);
      depth.push(Math.max(0, Y - heightAt(POND.x + x, POND.z + z)));
    }
  }
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < segs; j++) {
      const a = i * segs + j;
      const b = i * segs + ((j + 1) % segs);
      const c = (i + 1) * segs + j;
      const d = (i + 1) * segs + ((j + 1) % segs);
      idx.push(a, b, c, b, d, c); // facing up
    }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  wg.setAttribute("aDepth", new THREE.Float32BufferAttribute(depth, 1));
  wg.setIndex(idx);
  wg.computeVertexNormals();

  const water = new THREE.MeshStandardMaterial({ color: 0x0b1310, roughness: 0.12, metalness: 0, transparent: true, depthWrite: false });
  water.onBeforeCompile = (sh) => {
    windUniforms(sh);
    Object.assign(sh.uniforms, POND_U);
    sh.vertexShader =
      "attribute float aDepth;\nvarying float vDepth;\nvarying vec3 vWW;\n" +
      sh.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n  vDepth = aDepth;\n  vWW = (modelMatrix * vec4(position, 1.0)).xyz;",
      );
    sh.fragmentShader =
      `${WIND_DECL}uniform float uRain;
      uniform vec3 uSky;
      varying float vDepth;
      varying vec3 vWW;
      float wh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      // slope of the surface: wind ripples running downwind, plus rain rings
      vec2 wSlope(vec2 p){
        vec2 d = normalize(uDir + vec2(1e-4));
        vec2 s = vec2(0.0);
        float k = 0.25 + uGust * 0.6;
        for (int i = 0; i < 4; i++) {
          float fi = float(i);
          vec2 dir = normalize(d + vec2(sin(fi * 2.3), cos(fi * 1.7)) * 0.55);
          float f = 1.7 + fi * 1.9;
          float ph = dot(p, dir) * f - uTime * (1.2 + fi * 0.7);
          s += dir * cos(ph) * f * 0.012 * k / (1.0 + fi * 0.6);
        }
        if (uRain > 0.01) {
          vec2 cell = floor(p * 1.6);
          for (int dx = -1; dx <= 1; dx++) for (int dz = -1; dz <= 1; dz++) {
            vec2 c = cell + vec2(float(dx), float(dz));
            float ph = wh(c);
            float t = fract(uTime * 0.9 + ph);
            vec2 o = (c + vec2(wh(c + 3.1), wh(c + 7.7))) / 1.6;
            vec2 v = p - o;
            float r = length(v) + 1e-4;
            float rr = t * 0.55;
            float w = sin((r - rr) * 48.0) * exp(-abs(r - rr) * 26.0) * (1.0 - t) * step(wh(c + 11.0), uRain);
            s += v / r * w * 0.5;
          }
        }
        return s;
      }
      ` +
      sh.fragmentShader
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          vec2 sl = wSlope(vWW.xz);
          normal = normalize(normal + (viewMatrix * vec4(-sl.x, 0.0, -sl.y, 0.0)).xyz);`,
        )
        .replace(
          "#include <opaque_fragment>",
          `// the sky at a glancing angle, the mud where it's shallow
          vec3 vdir = normalize(vViewPosition);
          float fres = pow(1.0 - clamp(dot(vdir, normal), 0.0, 1.0), 4.0);
          float shallow = 1.0 - smoothstep(0.0, 0.5, vDepth);
          // a sun glint, not a flare: the bloom would blow a wet highlight into a blob
          outgoingLight = min(outgoingLight, vec3(1.4));
          outgoingLight = mix(outgoingLight, uSky * 0.6, clamp(0.04 + fres * 0.7, 0.0, 0.8) * (1.0 - shallow * 0.7));
          outgoingLight = mix(outgoingLight, vec3(0.05, 0.04, 0.03), shallow * 0.45);
          diffuseColor.a = mix(0.93, 0.3, shallow) * smoothstep(0.0, 0.14, vDepth);
          #include <opaque_fragment>`,
        );
  };
  water.customProgramCacheKey = () => "pond";
  const surf = new THREE.Mesh(wg, water);
  surf.position.set(POND.x, Y, POND.z);
  surf.receiveShadow = true;
  surf.renderOrder = 1;
  g.add(surf);

  // ---- reeds round the edge: thin tapering blades in clumps, swaying
  const blade = new THREE.ConeGeometry(0.012, 1, 3, 4, true);
  blade.translate(0, 0.5, 0);
  const reedMat = new THREE.MeshLambertMaterial({ color: 0x5d6a3c, side: THREE.DoubleSide });
  reedMat.onBeforeCompile = (s) => {
    windUniforms(s);
    s.vertexShader = WIND_DECL + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>\n${windGLSL(0.12, "position.y * position.y")}`);
  };
  const N = low ? 220 : 520;
  const reeds = new THREE.InstancedMesh(blade, reedMat, N);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const col = new THREE.Color();
  let n = 0;
  for (let c = 0; c < 46 && n < N; c++) {
    // clumps on the shallow ring, thicker on the far side from the camp
    const a = rnd() * Math.PI * 2;
    if (Math.sin(a) > 0.55 && rnd() < 0.7) continue; // keep the camp side open to the water
    const r = POND.r * (0.72 + rnd() * 0.32);
    const cx = POND.x + Math.cos(a) * r;
    const cz = POND.z + Math.sin(a) * r;
    const k = 8 + Math.floor(rnd() * 12);
    for (let i = 0; i < k && n < N; i++) {
      const x = cx + (rnd() - 0.5) * 1.1;
      const z = cz + (rnd() - 0.5) * 1.1;
      const h = 0.9 + rnd() * 0.9;
      e.set((rnd() - 0.5) * 0.25, rnd() * 6.28, (rnd() - 0.5) * 0.25);
      m.compose(v.set(x, Math.min(heightAt(x, z), Y) - 0.15, z), q.setFromEuler(e), s.set(1 + rnd(), h, 1 + rnd()));
      reeds.setMatrixAt(n, m);
      reeds.setColorAt(n, col.setHSL(0.17 + rnd() * 0.06, 0.3 + rnd() * 0.15, 0.22 + rnd() * 0.12));
      n++;
    }
  }
  reeds.count = n;
  reeds.receiveShadow = true;
  g.add(reeds);

  // ---- a few planks run out from the camp side: where they knelt to fill cans
  const plank = surface(new THREE.MeshStandardMaterial({ color: 0x4a3d32, roughness: 1 }), "planks", { tile: 1.2, hue: 0.4 });
  const post = new THREE.MeshStandardMaterial({ color: 0x2e2620, roughness: 1 });
  const jetty = new THREE.Group();
  const a0 = Math.PI / 2; // toward the camp (+z)
  const bx = POND.x + Math.cos(a0) * (POND.r + 0.8);
  const bz = POND.z + Math.sin(a0) * (POND.r + 0.8);
  jetty.position.set(bx, Y + 0.22, bz);
  jetty.rotation.y = -a0 + Math.PI / 2;
  for (let i = 0; i < 7; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.05 - (i % 2) * 0.06, 0.05, 0.22), plank);
    p.position.set((i % 3) * 0.02 - 0.02, i === 5 ? -0.04 : 0, -i * 0.27);
    p.rotation.set(i === 5 ? 0.12 : 0, (i % 2 ? 0.03 : -0.02), i === 6 ? -0.08 : 0);
    p.castShadow = p.receiveShadow = true;
    jetty.add(p);
  }
  for (const [px, pz] of [[-0.45, -0.3], [0.45, -0.3], [-0.45, -1.55], [0.45, -1.55]]) {
    const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.3, 6), post);
    pl.position.set(px, -0.45, pz);
    pl.castShadow = true;
    jetty.add(pl);
  }
  g.add(jetty);

  // ---- a sunken bucket at the end of it, half in the water
  const bucket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.12, 0.28, 12, 1, true),
    surface(new THREE.MeshStandardMaterial({ color: 0x6a6e70, roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide }), "paint", { tile: 3, albedo: 0.6, normal: 0.2 }),
  );
  bucket.position.set(bx + 0.5, Y - 0.08, bz - 2.3);
  bucket.rotation.set(0.5, 0, 0.9);
  g.add(bucket);

  scene.add(g);
  return {
    group: g,
    /** where to stand to fill a bottle: the end of the planks */
    fill: new THREE.Vector3(bx, Y, bz - 1.6),
    update(rain: number, sky: THREE.Color) {
      POND_U.uRain.value = rain;
      POND_U.uSky.value.copy(sky);
    },
  };
}
