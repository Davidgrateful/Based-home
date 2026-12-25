// A Christmas card from the Blackwood: the survivor and Rhea by a fire in the
// snow, the watch-post lamp burning behind them. Dev tool for social posts
// (open /xmas.html?v=1 or ?v=2, &w=1080&h=1350); not part of the build.
import * as THREE from "three";
import { buildPlayerModel, DEFAULT_LOOK } from "../src/models";
import { dressRhea, RHEA_OUTFIT } from "../src/gear";
import { Person, peopleReady, updatePeople } from "../src/people";

const q = new URLSearchParams(location.search);
const V = q.get("v") ?? "1";
const W = Number(q.get("w") ?? 1080);
const H = Number(q.get("h") ?? 1350);
const canvas = document.getElementById("c") as HTMLCanvasElement;
const r = new THREE.WebGLRenderer({ canvas, antialias: true });
r.setPixelRatio(1);
r.setSize(W, H);
r.shadowMap.enabled = true;
r.shadowMap.type = THREE.PCFSoftShadowMap;
r.outputColorSpace = THREE.SRGBColorSpace;
r.toneMapping = THREE.ACESFilmicToneMapping;
r.toneMappingExposure = 1.05;

await peopleReady.catch(() => {});
const s = new THREE.Scene();
s.background = new THREE.Color(0x0a1220);
s.fog = new THREE.FogExp2(0x0d1626, 0.045);
const rnd = (() => { let x = 7; return () => ((x = (x * 16807) % 2147483647) / 2147483647); })();

// night: cold moonlight, a little sky
s.add(new THREE.HemisphereLight(0x5a7096, 0x141a24, 0.55));
const moon = new THREE.DirectionalLight(0x9db6e0, 0.7);
moon.position.set(-8, 14, -6);
s.add(moon);

// snow on the ground, drifted
const groundG = new THREE.PlaneGeometry(80, 80, 120, 120);
const pos = groundG.attributes.position as THREE.BufferAttribute;
for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 0.4) * 0.08 + Math.cos(pos.getY(i) * 0.33) * 0.1 + rnd() * 0.03);
groundG.computeVertexNormals();
const ground = new THREE.Mesh(groundG, new THREE.MeshStandardMaterial({ color: 0xe6ecf5, roughness: 0.92 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
s.add(ground);

// the fire: stones, logs, flame, and the light it throws
const fire = new THREE.Group();
const stone = new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: 1 });
for (let i = 0; i < 11; i++) {
  const a = (i / 11) * Math.PI * 2;
  const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14 + rnd() * 0.05), stone);
  st.position.set(Math.cos(a) * 0.55, 0.06, Math.sin(a) * 0.55);
  st.castShadow = true;
  fire.add(st);
}
const bark = new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 1 });
for (let i = 0; i < 4; i++) {
  const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.8, 7), bark);
  const a = (i / 4) * Math.PI * 2 + 0.4;
  lg.rotation.set(-0.62, a, 0, "YXZ");
  lg.position.set(Math.sin(a) * 0.2, 0.3, Math.cos(a) * 0.2);
  fire.add(lg);
}
const flames: THREE.Mesh[] = [];
for (const [c, sx, h] of [[0xc8400c, 0.24, 0.7], [0xe8741e, 0.16, 0.5], [0xffc070, 0.07, 0.3]] as const) {
  const f = new THREE.Mesh(new THREE.ConeGeometry(sx, h, 10, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  f.position.y = 0.2 + h / 2;
  flames.push(f);
  fire.add(f);
}
const fireLight = new THREE.PointLight(0xff9a4a, 26, 14, 1.7);
fireLight.position.y = 0.7;
fireLight.castShadow = true;
fireLight.shadow.mapSize.set(1024, 1024);
fire.add(fireLight);
const ember = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xff8a3a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
ember.scale.set(2.2, 1.8, 1);
ember.position.y = 0.55;
fire.add(ember);
s.add(fire);

// the two of them on a fallen log either side of it
const seat = (x: number, z: number, ry: number) => {
  const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 1.6, 10), bark);
  lg.rotation.set(Math.PI / 2, ry, 0, "YXZ");
  lg.position.set(x, 0.2, z);
  lg.castShadow = lg.receiveShadow = true;
  const snowCap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.4, 10, 1, false, Math.PI * 0.75, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: 0xf2f5fa, roughness: 0.9 }));
  snowCap.rotation.copy(lg.rotation);
  snowCap.position.set(x, 0.23, z);
  s.add(lg, snowCap);
};
const people: Person[] = [];
const you = buildPlayerModel(DEFAULT_LOOK) as Person;
you.root.position.set(-1.35, 0.0, 0.25);
you.root.rotation.y = Math.PI / 2 - 0.25;
seat(-1.45, 0.25, -0.25);
people.push(you);
s.add(you.root);
if (V !== "2") {
  const rhea = new Person(RHEA_OUTFIT);
  dressRhea(rhea);
  rhea.root.position.set(1.35, 0.0, 0.3);
  rhea.root.rotation.y = -Math.PI / 2 + 0.3;
  seat(1.45, 0.3, 0.3);
  people.push(rhea);
  s.add(rhea.root);
}
for (const p of people) {
  p.root.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  p.setBase(V === "2" ? "sitTalk" : "sit", 1, 0);
}

// a little pine behind them, dressed with what there was: wristbands, tin lids,
// three bulbs off the ambulance, a shard of rift glass on top
const tree = new THREE.Group();
const needles = new THREE.MeshStandardMaterial({ color: 0x1c3a2a, roughness: 0.9 });
const dust = new THREE.MeshStandardMaterial({ color: 0xeef2f8, roughness: 0.9 });
for (let i = 0; i < 4; i++) {
  const rr = 0.9 - i * 0.2;
  const c = new THREE.Mesh(new THREE.ConeGeometry(rr, 0.75, 9), needles);
  c.position.y = 0.55 + i * 0.42;
  c.castShadow = true;
  const sn = new THREE.Mesh(new THREE.ConeGeometry(rr * 0.82, 0.32, 9), dust);
  sn.position.y = c.position.y + 0.24;
  tree.add(c, sn);
}
const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.4, 6), bark);
trunk.position.y = 0.2;
tree.add(trunk);
const bulbCols = [0xffcf7a, 0xff5040, 0x8fe3ff, 0xffcf7a, 0xfff2d0];
for (let i = 0; i < 16; i++) {
  const y = 0.45 + rnd() * 1.4;
  const rr = (0.9 - (y - 0.3) * 0.48) * 0.92;
  const a = rnd() * Math.PI * 2;
  const col = bulbCols[i % bulbCols.length];
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 2.5 }));
  b.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr);
  tree.add(b);
}
// wristbands: white loops hung on the branches
for (let i = 0; i < 5; i++) {
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 4, 14), new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.6 }));
  const y = 0.6 + i * 0.25;
  const a = i * 2.2 + 0.4;
  band.position.set(Math.cos(a) * (0.75 - i * 0.12), y, Math.sin(a) * (0.75 - i * 0.12));
  band.rotation.y = a;
  tree.add(band);
}
const glass = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), new THREE.MeshStandardMaterial({ color: 0x9ff0ff, emissive: 0x4fd8ff, emissiveIntensity: 2.2, roughness: 0.1 }));
glass.position.y = 2.32;
glass.scale.y = 1.6;
tree.add(glass);
const treeGlow = new THREE.PointLight(0xffd08a, 2.2, 4, 2);
treeGlow.position.y = 1.2;
tree.add(treeGlow);
tree.position.set(1.85, 0, -2.4);
tree.scale.setScalar(0.85);
s.add(tree);

// the forest: dusted pines, and far off the watch post with its lamp on
for (let i = 0; i < 70; i++) {
  const a = rnd() * Math.PI * 2;
  const d = 7 + rnd() * 26;
  const x = Math.cos(a) * d;
  const z = Math.sin(a) * d - 4;
  if (z > 2 && Math.abs(x) < 7) continue;
  const h = 3 + rnd() * 5;
  const g = new THREE.Group();
  for (let k = 0; k < 3; k++) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(h * (0.3 - k * 0.07), h * 0.45, 8), needles);
    c.position.y = h * (0.3 + k * 0.22);
    const sn = new THREE.Mesh(new THREE.ConeGeometry(h * (0.25 - k * 0.06), h * 0.16, 8), dust);
    sn.position.y = c.position.y + h * 0.15;
    g.add(c, sn);
  }
  g.position.set(x, 0, z);
  s.add(g);
}
const post = new THREE.Group();
const steel = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.7 });
for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 9, 6), steel);
  leg.position.set(x * 1.2, 4.5, z * 1.2);
  leg.rotation.set(z * 0.05, 0, -x * 0.05);
  post.add(leg);
}
const cab = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 3), steel);
cab.position.y = 10;
const roof = new THREE.Mesh(new THREE.ConeGeometry(2.4, 0.9, 4), dust);
roof.position.y = 11.45;
roof.rotation.y = Math.PI / 4;
const win = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.7), new THREE.MeshBasicMaterial({ color: 0xffd08a }));
win.position.set(0, 10.2, 1.51);
const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffc070, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
lampGlow.scale.set(5, 3, 1);
lampGlow.position.set(0, 10.2, 1.7);
post.add(cab, roof, win, lampGlow);
post.position.set(-9, 0, -34);
post.rotation.y = 0.35;
s.add(post);

function glowTex() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.25, "rgba(255,255,255,0.35)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// falling snow
const N = 4500;
const sp = new Float32Array(N * 3);
for (let i = 0; i < N; i++) {
  sp[i * 3] = (rnd() - 0.5) * 30;
  sp[i * 3 + 1] = rnd() * 12;
  sp[i * 3 + 2] = (rnd() - 0.5) * 22 - 1;
}
const snowG = new THREE.BufferGeometry();
snowG.setAttribute("position", new THREE.BufferAttribute(sp, 3));
const snow = new THREE.Points(snowG, new THREE.PointsMaterial({ color: 0xffffff, size: 0.085, map: glowTex(), transparent: true, depthWrite: false, opacity: 0.95 }));
s.add(snow);

// the camera: low, across the fire, both faces lit
const cam = new THREE.PerspectiveCamera(W > H ? 30 : 42, W / H, 0.1, 200);
cam.position.set(0.15, 1.95, W > H ? 8.2 : 7.4);
cam.lookAt(0, W > H ? 1.55 : 2.05, 0);

// the words
const LINES: Record<string, { big: string; quote: string; by: string }> = {
  "1": { big: "Merry Christmas", quote: "Nobody spends tonight alone. Not out here. Not anywhere.", by: "Rhea Vance, flight nurse" },
  "2": { big: "Merry Christmas", quote: "Whoever's still out there: keep the lamp lit. Somebody's coming home to it.", by: "Patient 10001" },
};
const L = LINES[V] ?? LINES["1"];
const ui = document.createElement("div");
ui.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;pointer-events:none;display:flex;flex-direction:column;justify-content:flex-start;align-items:center;text-align:center;color:#f1ece2;padding:${H * 0.05}px ${W * 0.07}px;box-sizing:border-box;`;
const u = Math.min(W / 1080, H / 1350);
ui.innerHTML = `
  <div style="font:600 ${22 * u}px 'Barlow Condensed',sans-serif;letter-spacing:.5em;opacity:.8;padding-left:.5em">AFTERFALL</div>
  <div style="display:flex;flex-direction:column;align-items:center;gap:${14 * u}px;margin-top:${H * (W > H ? 0.03 : 0.05)}px">
    <div style="font:500 italic ${108 * u}px/1 'Cormorant Garamond',serif;text-shadow:0 0 ${40 * u}px rgba(255,190,110,.45),0 2px 8px rgba(0,0,0,.6)">${L.big}</div>
    <div style="font:500 ${30 * u}px/1.35 'Barlow',sans-serif;max-width:${W * 0.74}px;opacity:.92;text-shadow:0 2px 10px rgba(0,0,0,.8)">“${L.quote}”</div>
    <div style="font:500 ${17 * u}px 'IBM Plex Mono',monospace;letter-spacing:.2em;opacity:.65;text-transform:uppercase">${L.by}</div>
  </div>
  <div style="margin-top:auto;font:500 ${16 * u}px 'IBM Plex Mono',monospace;letter-spacing:.14em;opacity:.6;text-shadow:0 1px 6px rgba(0,0,0,.8)">base-home.vercel.app/afterfall</div>`;
document.body.style.cssText = "margin:0;background:#05070b;position:relative";
document.body.appendChild(ui);

const clock = new THREE.Clock();
let t = 0;
updatePeople(1.6); // settle into the pose
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  t += dt;
  updatePeople(dt);
  flames.forEach((f, i) => { f.scale.set(1 + Math.sin(t * 9 + i) * 0.08, 1 + Math.sin(t * 13 + i * 2) * 0.15, 1); f.rotation.y = t * (1 + i); });
  fireLight.intensity = 24 + Math.sin(t * 11) * 3 + Math.sin(t * 23) * 2;
  const a = snowG.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < N; i++) {
    let y = a.getY(i) - dt * (0.5 + (i % 7) * 0.08);
    if (y < 0) y += 12;
    a.setY(i, y);
    a.setX(i, a.getX(i) + Math.sin(t + i) * dt * 0.08);
  }
  a.needsUpdate = true;
  r.render(s, cam);
  if (t > 3) (window as unknown as { __done: boolean }).__done = true;
  requestAnimationFrame(frame);
}
frame();
