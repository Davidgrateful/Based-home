// Interior mapping: rooms behind windows that aren't there.
//
// After Joost van Dongen, "Interior Mapping" (CGI 2008): the window pane traces
// a ray from the eye into a box behind itself (walls, floor, ceiling at fixed
// distances) and paints whatever face it hits, so each window shows a whole
// room in correct perspective, sliding as you walk past, with no geometry. On
// top of the box, a card of furniture at half depth (a wardrobe, a table and
// chair, a dresser) gives a second layer of parallax.
//
// Every pane is its own room: its size and a seed ride on the geometry
// (`aRoom`), so the wallpaper, the furniture, whether its lamp is on, all
// differ window to window. The room is lit by a lamp under the ceiling (the
// material's emissive: its colour and intensity are the house's light) and by
// a little of the outdoor light coming in (`roomLight`). The glass itself is
// ordinary PBR glass, so it reflects the sky (the mood environment) and the
// room fades behind that reflection as you look along the wall (Fresnel).

import * as THREE from "three";

/** the outdoor light reaching into rooms through their windows (set per frame) */
export const roomLight = { value: new THREE.Color(0, 0, 0) };

/** Mark a pane as a room: its width and height (m) and a seed. */
export function roomPane(geo: THREE.BufferGeometry, w: number, h: number, seed: number) {
  const n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([w, h, seed], i * 3);
  geo.setAttribute("aRoom", new THREE.BufferAttribute(a, 3));
  return geo;
}

/** Glass with a room behind it. `emissive` * `emissiveIntensity` is the lamp. */
export function interiorGlass(lamp = 0xffb25c) {
  const m = new THREE.MeshStandardMaterial({ color: 0x0b0d0f, roughness: 0.07, metalness: 0, emissive: lamp, emissiveIntensity: 0 });
  m.userData.noGfx = true;
  m.onBeforeCompile = (s) => {
    s.uniforms.uRoomLight = roomLight;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aRoom;\nvarying vec3 vRoom;\nvarying vec3 vRoomP;\nvarying vec3 vRoomCam;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vRoom = aRoom;
        vRoomP = position;
        // the eye, in the pane's own frame
        vRoomCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform vec3 uRoomLight;
        varying vec3 vRoom;
        varying vec3 vRoomP;
        varying vec3 vRoomCam;
        float rh(float n) { return fract(sin(n * 91.345) * 47453.5453); }
        // what the eye sees through the glass, before the glass itself
        vec3 room(vec3 lamp) {
          float seed = vRoom.z;
          vec3 ro = vec3(vRoomP.xy, 0.0);
          vec3 rd = normalize(vRoomP - vRoomCam);
          rd.z = min(rd.z, -1e-3);
          // the box: wider than the window, the floor a sill's height below it
          float W = max(1.5, vRoom.x * 1.4) + rh(seed + 1.0) * 0.6;
          float D = 2.6 + rh(seed + 2.0) * 1.4;
          float fl = -vRoom.y * 0.5 - 0.9;
          float ce = vRoom.y * 0.5 + 0.7;
          vec3 bmin = vec3(-W, fl, -D);
          vec3 bmax = vec3(W, ce, 1.0);
          vec3 far = mix(bmin, bmax, step(0.0, rd));
          vec3 rs = vec3(abs(rd.x) < 1e-5 ? 1e-5 : rd.x, abs(rd.y) < 1e-5 ? 1e-5 : rd.y, rd.z);
          vec3 tv = (far - ro) / rs;
          float t = min(min(tv.x, tv.y), tv.z);
          vec3 p = ro + rd * t;
          // the wallpaper: four faded patterns, a wainscot to waist height
          int pick = int(floor(rh(seed + 3.0) * 4.0));
          vec3 paper = pick == 0 ? vec3(0.30, 0.34, 0.25) : pick == 1 ? vec3(0.40, 0.27, 0.25) : pick == 2 ? vec3(0.44, 0.40, 0.31) : vec3(0.26, 0.30, 0.34);
          vec3 alb;
          float edge; // distance to the face's nearest corner line, for the dark in the corners
          if (t == tv.z) {
            // the back wall, and a picture hung on it
            alb = paper * (0.93 + 0.07 * step(0.5, fract(p.x * 5.0)));
            if (p.y < fl + 0.9) alb = vec3(0.16, 0.1, 0.06);
            vec2 pc = vec2((rh(seed + 4.0) - 0.5) * W, fl + 1.55);
            vec2 q = abs(p.xy - pc);
            if (q.x < 0.32 && q.y < 0.24) alb = (q.x < 0.27 && q.y < 0.19) ? vec3(0.22, 0.2, 0.16) * (0.7 + 0.5 * rh(seed + 5.0)) : vec3(0.06, 0.04, 0.02);
            edge = min(min(W - abs(p.x), p.y - fl), ce - p.y);
          } else if (t == tv.x) {
            alb = paper * 0.85 * (0.93 + 0.07 * step(0.5, fract(p.z * 5.0)));
            if (p.y < fl + 0.9) alb = vec3(0.14, 0.09, 0.05);
            edge = min(min(-p.z, p.z + D), min(p.y - fl, ce - p.y));
          } else if (rd.y < 0.0) {
            // the floor: boards running back from the window
            float b = floor(p.x * 5.5);
            alb = vec3(0.2, 0.12, 0.07) * (0.75 + 0.4 * rh(b + seed));
            alb *= 0.6 + 0.4 * smoothstep(0.0, 0.06, abs(fract(p.x * 5.5) - 0.5) * 2.0 - 0.9 + 0.06);
            edge = min(W - abs(p.x), p.z + D);
          } else {
            alb = vec3(0.48, 0.46, 0.42);
            edge = min(W - abs(p.x), p.z + D);
          }
          // the furniture card, half way back
          float zc = -D * (0.45 + rh(seed + 6.0) * 0.2);
          float tc = (zc - ro.z) / rd.z;
          if (tc > 0.0 && tc < t) {
            vec3 c = ro + rd * tc;
            float x0 = (rh(seed + 7.0) - 0.5) * W;
            float y = c.y - fl;
            float x = c.x - x0;
            int kind = int(floor(rh(seed + 8.0) * 3.0));
            bool hit = false;
            if (kind == 0) hit = abs(x) < 0.5 && y < 1.95; // a wardrobe
            else if (kind == 1) hit = (abs(x) < 0.65 && y > 0.7 && y < 0.76) || (abs(abs(x) - 0.58) < 0.035 && y < 0.72) || (x > 0.8 && x < 1.2 && (y < 0.46 || (x > 1.14 && y < 1.0))); // a table, a chair beside it
            else hit = abs(x) < 0.6 && y < 0.85; // a dresser
            if (hit) { alb = vec3(0.1, 0.07, 0.045); p = c; t = tc; edge = 1.0; }
          }
          // the lamp under the ceiling, if this room's is on
          vec3 L = vec3(0.0, ce - 0.4, -D * 0.5);
          float on = step(0.3, rh(seed + 9.0));
          vec3 dl = L - p;
          float fall = 1.0 / (1.0 + dot(dl, dl) * 0.45);
          vec3 lit = lamp * on * 2.4 * fall + uRoomLight * (1.1 + p.z / D * 0.6);
          vec3 col = alb * lit * (0.55 + 0.45 * smoothstep(0.0, 0.4, edge));
          // the shade itself, where the eye passes close to it
          vec3 toL = L - ro;
          float along = max(dot(toL, rd), 0.0);
          float near = length(toL - rd * along);
          if (along < t + 0.1) col += lamp * on * smoothstep(0.16, 0.05, near) * 1.6;
          return col;
        }`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        {
          // what's inside shows through the glass less as you look along it
          vec3 vd = normalize(vRoomCam - vRoomP);
          float F = 0.04 + 0.96 * pow(1.0 - clamp(vd.z, 0.0, 1.0), 5.0);
          totalEmissiveRadiance = room(emissive) * (1.0 - F);
        }`,
      );
  };
  m.customProgramCacheKey = () => "interior1";
  return m;
}
