// One wind for everything that moves in it: grass, ferns, leaves, rain, ash.
// Gusts travel across the land as a wave (you can watch one cross the field
// toward you); between them the grass only trembles. The weather sets how hard.

import * as THREE from "three";

export const wind = {
  uTime: { value: 0 },
  /** 0 = still air, 1 = a breezy day, 1.6+ = a storm */
  uGust: { value: 0.45 },
  /** where it blows toward (xz, unit) */
  uDir: { value: new THREE.Vector2(0.8, 0.6).normalize() },
};

/** CPU side: how hard it's gusting at a point, matching the shader. */
export function gustAt(x: number, z: number) {
  const d = wind.uDir.value;
  const w = Math.sin((x * d.x + z * d.y) * 0.09 - wind.uTime.value * 1.3) * 0.5 + 0.5;
  return wind.uGust.value * (0.35 + 0.65 * w * w);
}

/**
 * GLSL for a material's vertex stage: bends `transformed` along the wind by
 * `amount` metres per metre of `lever` (height above the root, squared for
 * grass, linear for leaves). Expects `uTime`, `uGust`, `uDir` uniforms.
 */
export function windGLSL(amount: number, lever: string) {
  return `
  #ifdef USE_INSTANCING
    vec3 iw = instanceMatrix[3].xyz;
  #else
    vec3 iw = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  #endif
  float ph = iw.x * 0.21 + iw.z * 0.17;
  float wave = sin(dot(iw.xz, uDir) * 0.09 - uTime * 1.3) * 0.5 + 0.5;
  float gust = uGust * (0.35 + 0.65 * wave * wave);
  float flutter = sin(uTime * 1.7 + ph) * 0.55 + sin(uTime * 3.9 + ph * 2.3) * 0.25 + sin(uTime * 7.1 + ph * 3.1) * 0.08 * uGust;
  float lean = gust * 1.4 + flutter * (0.35 + 0.65 * uGust);
  float bend = ${amount.toFixed(4)} * (${lever});
  transformed.x += uDir.x * lean * bend + uDir.y * flutter * bend * 0.3;
  transformed.z += uDir.y * lean * bend - uDir.x * flutter * bend * 0.3;
  transformed.y -= abs(lean) * bend * 0.18;
  // parted by whoever's walking through: away from them, harder the higher up the stem
  {
  #ifdef USE_INSTANCING
    mat3 toW = mat3(instanceMatrix);
  #else
    mat3 toW = mat3(modelMatrix);
  #endif
    vec3 wp = iw + toW * position;
    vec2 dd = wp.xz - uPush.xz;
    float dl = length(dd) + 1e-4;
    float pk = uPush.w * (1.0 - smoothstep(0.25, 1.35, dl)) * (1.0 - smoothstep(1.2, 2.2, abs(wp.y - uPush.y)));
    vec3 pushW = vec3(dd / dl, 0.0) * pk * min(1.6, bend * 9.0) * 0.55;
    pushW.y = -pk * min(1.0, bend * 9.0) * 0.12;
    transformed += (transpose(toW) * pushW) / max(1e-3, dot(toW[0], toW[0]));
  }`;
}

/** Hook the wind into a built-in material. */
export function windUniforms(s: { uniforms: Record<string, THREE.IUniform> }) {
  s.uniforms.uTime = wind.uTime;
  s.uniforms.uGust = wind.uGust;
  s.uniforms.uDir = wind.uDir;
  s.uniforms.uPush = PUSH;
}
export const WIND_DECL = "uniform float uTime;\nuniform float uGust;\nuniform vec2 uDir;\nuniform vec4 uPush;\n";

/** Someone walking through: xyz where, w how hard (0 standing … 1 running). Plants part around it. */
export const PUSH = { value: new THREE.Vector4(0, -999, 0, 0) };

/**
 * Cloth tied at its four corners (tarps, flags, awnings): the corners hold,
 * the middle and the loose edges billow, harder when it gusts. Works on any
 * material whose geometry has uvs (a PlaneGeometry). Returns the material.
 */
export function fabric<M extends THREE.Material>(m: M, give = 1): M {
  m.onBeforeCompile = (sh) => {
    windUniforms(sh);
    sh.vertexShader = WIND_DECL + sh.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 fw = instanceMatrix[3].xyz;
      #else
        vec3 fw = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      #endif
      vec2 fuv = uv;
      vec2 fc = min(fuv, 1.0 - fuv);
      float fFree = clamp(length(fc) * 2.6, 0.0, 1.0);
      float fWave = sin(dot(fw.xz, uDir) * 0.09 - uTime * 1.3) * 0.5 + 0.5;
      float fGust = uGust * (0.35 + 0.65 * fWave * fWave);
      float fBil = sin(uTime * 2.1 + fuv.x * 5.0 + fw.x) * 0.55 + sin(uTime * 4.7 + fuv.y * 7.0 - fuv.x * 3.0) * 0.3 + sin(uTime * 9.3 + fuv.x * 11.0) * 0.1 * uGust;
      transformed += normal * (fBil * (0.02 + 0.07 * fGust) + fGust * 0.05) * fFree * ${give.toFixed(3)};`,
    );
  };
  m.customProgramCacheKey = () => "fabric" + give;
  return m;
}

/** A plane that hangs: sags in the middle, more toward the free edge. */
export function sagPlane(w: number, h: number, sag: number, sx = 8, sy = 6) {
  const g = new THREE.PlaneGeometry(w, h, sx, sy);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / w, v = p.getY(i) / h;
    p.setZ(i, -Math.cos(u * Math.PI) * sag - (0.25 - v * v) * sag * 1.4 + Math.sin(u * 9 + v * 5) * sag * 0.08);
  }
  g.computeVertexNormals();
  return g;
}
