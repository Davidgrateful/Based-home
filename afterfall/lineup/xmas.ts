// A Christmas card from the valley, close up: the survivor and Rhea side by
// side on one log, the fire throwing light on their faces, a small pine dressed
// with what there was, the ambulance behind them with its doors open and a
// string of its bulbs run out to the tree. Built from the game's own models:
// its people, its trees, its fire, its ambulance.
// Dev tool for social posts (open /xmas.html?v=1 or ?v=2, &w=1080&h=1350);
// not part of the build.
import * as THREE from "three";
import barkUrl from "ez-tree-assets/bark/oak_color_1k.jpg";
import { buildAmbulance } from "../src/ambulance";
import { Fire, updateFires } from "../src/fire";
import { Forest, type TreeSpot } from "../src/flora";
import { dressRhea, RHEA_OUTFIT } from "../src/gear";
import { buildPlayerModel, DEFAULT_LOOK } from "../src/models";
import { Person, peopleReady, updatePeople } from "../src/people";

const q = new URLSearchParams(location.search);
const V = q.get("v") ?? "1";
const W = Number(q.get("w") ?? 1080);
const H = Number(q.get("h") ?? 1350);
const WIDE = W > H;
const canvas = document.getElementById("c") as HTMLCanvasElement;
const r = new THREE.WebGLRenderer({ canvas, antialias: true });
r.setPixelRatio(1);
r.setSize(W, H);
r.shadowMap.enabled = true;
r.shadowMap.type = THREE.PCFSoftShadowMap;
r.outputColorSpace = THREE.SRGBColorSpace;
r.toneMapping = THREE.ACESFilmicToneMapping;
r.toneMappingExposure = 1.1;

await peopleReady.catch(() => {});
const s = new THREE.Scene();
const NIGHT = 0x0b1322;
s.background = new THREE.Color(NIGHT);
s.fog = new THREE.FogExp2(NIGHT, 0.06);
const rnd = (() => { let x = 11; return () => ((x = (x * 16807) % 2147483647) / 2147483647); })();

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
const GLOW = glowTex();

// cold moonlight from behind, a dim sky, and a soft fill so faces never go black
s.add(new THREE.HemisphereLight(0x5c7299, 0x161c26, 0.6));
const moon = new THREE.DirectionalLight(0xa8c0e8, 0.9);
moon.position.set(-6, 10, -8);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
s.add(moon);

// snow, drifted, with a little sparkle in its roughness
const groundG = new THREE.PlaneGeometry(90, 90, 160, 160);
const gp = groundG.attributes.position as THREE.BufferAttribute;
for (let i = 0; i < gp.count; i++) {
  const x = gp.getX(i);
  const y = gp.getY(i);
  gp.setZ(i, Math.sin(x * 0.45) * 0.07 + Math.cos(y * 0.31 + x * 0.1) * 0.09 + rnd() * 0.025);
}
groundG.computeVertexNormals();
const ground = new THREE.Mesh(groundG, new THREE.MeshStandardMaterial({ color: 0xdfe6f0, roughness: 0.85 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
s.add(ground);

// one log for the two of them, real bark, snow along its top
const barkTex = new THREE.TextureLoader().load(barkUrl);
barkTex.colorSpace = THREE.SRGBColorSpace;
barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping;
barkTex.repeat.set(2, 1);
const barkMat = new THREE.MeshStandardMaterial({ map: barkTex, color: 0x9a8070, roughness: 1 });
const log = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 2.6, 18), barkMat);
log.rotation.z = Math.PI / 2;
log.position.set(0, 0.225, -0.36);
log.castShadow = log.receiveShadow = true;
s.add(log);
const endMat = new THREE.MeshStandardMaterial({ color: 0xb59a78, roughness: 0.9 });
for (const sx of [-1, 1]) {
  const end = new THREE.Mesh(new THREE.CircleGeometry(0.23, 18), endMat);
  end.position.set(sx * 1.301, 0.225, -0.36);
  end.rotation.y = (sx * Math.PI) / 2;
  s.add(end);
}

// the two of them, turned a little toward the fire on their right
const people: Person[] = [];
const you = buildPlayerModel(DEFAULT_LOOK) as Person;
you.root.position.set(-0.34, 0, -0.02);
you.root.rotation.y = 0.32;
const rhea = new Person(RHEA_OUTFIT);
dressRhea(rhea);
rhea.root.position.set(0.34, 0, 0.0);
rhea.root.rotation.y = 0.05;
for (const p of [you, rhea]) {
  p.root.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  people.push(p);
  s.add(p.root);
}
you.setBase(V === "2" ? "sitTalk" : "sit", 1, 0);
rhea.setBase(V === "2" ? "sit" : "sitTalk", 1, 0);

// the fire: the game's own, logs and stones and sparks and smoke
const FIRE_AT = new THREE.Vector3(1.55, 0, 1.35);
const fire = new Fire({ size: 0.8, smoke: 1, logs: true, stones: true, light: 30, lightRange: 14 });
fire.group.position.copy(FIRE_AT);
s.add(fire.group);
if (fire.light) {
  fire.light.castShadow = true;
  fire.light.shadow.mapSize.set(1024, 1024);
  fire.light.shadow.bias = -0.002;
}
// warmth on the faces: the fire's light, carried a little higher
const faceFill = new THREE.PointLight(0xffa860, 4.5, 6, 1.6);
faceFill.position.set(0.3, 1.3, 1.5);
s.add(faceFill);

// the trees: the game's own, a few close, the rest fading into the snow
const spots: TreeSpot[] = [];
for (let i = 0; i < 46; i++) {
  const a = -Math.PI * 0.95 + rnd() * Math.PI * 0.9; // behind them, in an arc
  const d = 6 + rnd() * 24;
  const x = Math.cos(a) * d;
  const z = Math.sin(a) * d - 1.5;
  if (Math.hypot(x + 4.6, z + 8.5) < 5) continue; // room for the ambulance
  spots.push({ x, y: 0, z, rot: rnd() * 6.28, h: 11 + rnd() * 9, kind: 1, pick: rnd() });
}
// the little one they dressed: a young pine, just taller than Rhea standing
const XMAS = new THREE.Vector3(1.45, 0, -1.0);
const XH = 2.3;
// three young pines grown into one, so the crown is full enough to dress
for (const [rot, h] of [[0.6, XH], [2.7, XH * 0.94], [4.6, XH * 0.9]]) spots.push({ x: XMAS.x, y: 0, z: XMAS.z, rot, h, kind: 1, pick: 0.7 });
const forest = new Forest(spots);
s.add(forest.group);

// what they hung on it: bulbs off the ambulance, white wristbands, tin lids,
// a shard of rift glass on top
const deco = new THREE.Group();
deco.position.copy(XMAS);
s.add(deco);
const bulbCols = [0xffcf7a, 0xff5a40, 0x8fe3ff, 0xffe2a8];
const bulbMats = bulbCols.map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 3 }));
const coneR = (y: number) => 0.42 * (1 - y / XH);
for (let i = 0; i < 22; i++) {
  const y = 0.45 + rnd() * 1.45;
  const a = rnd() * Math.PI * 2;
  const rr = coneR(y) * (0.75 + rnd() * 0.2);
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), bulbMats[i % bulbMats.length]);
  b.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr);
  deco.add(b);
  if (i % 3 === 0) {
    const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: bulbCols[i % bulbCols.length], transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    g.scale.setScalar(0.22);
    g.position.copy(b.position);
    deco.add(g);
  }
}
const bandMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.6 });
const tinMat = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.8, roughness: 0.3 });
for (let i = 0; i < 7; i++) {
  const y = 0.5 + i * 0.22;
  const a = i * 2.4 + 0.3;
  const rr = coneR(y) * 0.85;
  const o = i % 2
    ? new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 4, 14), bandMat)
    : new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.006, 14), tinMat);
  o.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr);
  o.rotation.set(i % 2 ? 0 : Math.PI / 2, a, 0);
  deco.add(o);
}
const glass = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), new THREE.MeshStandardMaterial({ color: 0x9ff0ff, emissive: 0x4fd8ff, emissiveIntensity: 2.4, roughness: 0.1 }));
glass.position.y = XH * 0.9;
glass.scale.y = 1.7;
deco.add(glass);
const glassGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0x6fe0ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
glassGlow.scale.setScalar(0.6);
glassGlow.position.y = XH * 0.9;
deco.add(glassGlow);
const treeLight = new THREE.PointLight(0xffd08a, 2.5, 4, 2);
treeLight.position.y = 1.1;
deco.add(treeLight);

// the ambulance behind them, rear doors open, its cabin light on
const amb = buildAmbulance(() => GLOW);
amb.group.position.set(-4.6, 0, -8.5);
amb.group.rotation.y = 0.75;
amb.doorL.rotation.y = -0.9 * 4.62 * 0.55;
amb.doorR.rotation.y = 0.9 * 4.62 * 0.55;
amb.group.traverse((o) => {
  o.castShadow = true;
  o.receiveShadow = true;
});
s.add(amb.group);
amb.light.intensity = 6;
const backLight = new THREE.PointLight(0xffd6a0, 5, 7, 1.8);
backLight.position.set(0, 1.4, 2.2);
amb.group.add(backLight);
amb.group.updateMatrixWorld(true);

// a string of bulbs run from the ambulance's back step out to the tree
const A = new THREE.Vector3(0.8, 1.9, 3.3).applyMatrix4(amb.group.matrixWorld);
const B = XMAS.clone().add(new THREE.Vector3(-0.35, 1.55, 0.2));
const wire: THREE.Vector3[] = [];
for (let i = 0; i <= 40; i++) {
  const t = i / 40;
  const p = A.clone().lerp(B, t);
  p.y -= Math.sin(t * Math.PI) * 0.7; // it sags
  wire.push(p);
}
s.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(wire), new THREE.LineBasicMaterial({ color: 0x1a1a1a })));
for (let i = 2; i < 40; i += 3) {
  const c = bulbCols[(i / 3) % bulbCols.length | 0];
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 3.2 }));
  b.position.copy(wire[i]).y -= 0.04;
  s.add(b);
  const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: c, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.scale.setScalar(0.3);
  g.position.copy(b.position);
  s.add(g);
}

// falling snow, nearer and bigger in front for depth
const N = 5000;
const sp = new Float32Array(N * 3);
for (let i = 0; i < N; i++) {
  sp[i * 3] = (rnd() - 0.5) * 18;
  sp[i * 3 + 1] = rnd() * 9;
  sp[i * 3 + 2] = (rnd() - 0.5) * 16 - 1;
}
const snowG = new THREE.BufferGeometry();
snowG.setAttribute("position", new THREE.BufferAttribute(sp, 3));
const snow = new THREE.Points(snowG, new THREE.PointsMaterial({ color: 0xffffff, size: 0.05, map: GLOW, transparent: true, depthWrite: false, opacity: 0.9 }));
s.add(snow);

// the camera: low, across the fire from them, close
const cam = new THREE.PerspectiveCamera(WIDE ? 30 : 38, W / H, 0.1, 200);
if (WIDE) {
  cam.position.set(-0.05, 1.4, 4.4);
  cam.lookAt(0.45, 1.12, 0);
} else {
  cam.position.set(-0.2, 1.42, 3.7);
  cam.lookAt(0.12, 1.08, 0);
}

// the words
const LINES: Record<string, { quote: string; by: string }> = {
  "1": { quote: "Nobody spends tonight alone. Not out here. Not anywhere.", by: "Rhea Vance, flight nurse" },
  "2": { quote: "Whoever's still out there: keep the lamp lit. Somebody's coming home to it.", by: "Patient 10001" },
};
const L = LINES[V] ?? LINES["1"];
const u = Math.min(W / 1080, H / 1350);
const ui = document.createElement("div");
ui.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;pointer-events:none;color:#f3ede2;box-sizing:border-box;`;
const shade = WIDE
  ? "linear-gradient(180deg,rgba(5,8,14,.55) 0%,rgba(5,8,14,0) 34%,rgba(5,8,14,0) 70%,rgba(5,8,14,.8) 100%)"
  : "linear-gradient(180deg,rgba(5,8,14,.6) 0%,rgba(5,8,14,0) 30%,rgba(5,8,14,0) 72%,rgba(5,8,14,.8) 100%)";
ui.innerHTML = `
  <div style="position:absolute;inset:0;background:${shade}"></div>
  <div style="position:absolute;left:0;right:0;top:${H * (WIDE ? 0.07 : 0.055)}px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:${10 * u}px">
    <div style="font:600 ${20 * u}px 'Barlow Condensed',sans-serif;letter-spacing:.55em;padding-left:.55em;opacity:.75">AFTERFALL</div>
    <div style="font:500 italic ${(WIDE ? 118 : 132) * u}px/0.95 'Cormorant Garamond',serif;text-shadow:0 0 ${50 * u}px rgba(255,180,100,.35),0 3px 14px rgba(0,0,0,.7)">Merry Christmas</div>
  </div>
  <div style="position:absolute;left:0;right:0;bottom:${H * 0.05}px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:${12 * u}px;padding:0 ${W * 0.08}px">
    <div style="font:500 ${29 * u}px/1.35 'Barlow',sans-serif;max-width:${W * (WIDE ? 0.6 : 0.8)}px;text-shadow:0 2px 12px rgba(0,0,0,.9)">“${L.quote}”</div>
    <div style="font:500 ${15 * u}px 'IBM Plex Mono',monospace;letter-spacing:.22em;opacity:.7;text-transform:uppercase">${L.by}</div>
    <div style="margin-top:${10 * u}px;font:500 ${14 * u}px 'IBM Plex Mono',monospace;letter-spacing:.14em;opacity:.5">base-home.vercel.app/afterfall</div>
  </div>`;
document.body.style.cssText = "margin:0;background:#05070b;position:relative";
document.body.appendChild(ui);

const clock = new THREE.Clock();
let t = 0;
updatePeople(1.6); // settle into the pose
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  t += dt;
  updatePeople(dt);
  updateFires(dt, t, cam);
  forest.update(dt, t, cam.position, cam.getWorldDirection(new THREE.Vector3()));
  faceFill.intensity = 4.2 + Math.sin(t * 7) * 0.4 + Math.sin(t * 17) * 0.25;
  const a = snowG.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < N; i++) {
    let y = a.getY(i) - dt * (0.45 + (i % 7) * 0.07);
    if (y < 0) y += 9;
    a.setY(i, y);
    a.setX(i, a.getX(i) + Math.sin(t + i) * dt * 0.07);
  }
  a.needsUpdate = true;
  r.render(s, cam);
  if (t > 4) (window as unknown as { __done: boolean }).__done = true;
  requestAnimationFrame(frame);
}
frame();
