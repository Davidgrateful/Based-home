// How it's made: one model, three passes side by side (wireframe, clay, final),
// as the game builds it. Dev tool for making-of shots (open /process.html?m=ambulance);
// not part of the build. ?m= ambulance | airliner | wreck | survivor | hollow |
// brute | warden | thing | mimic | observer | unspoken. ?single=wire|clay|final for one big pass.
import * as THREE from "three";
import { buildAmbulance } from "../src/ambulance";
import { buildAircraft, wreckPieces } from "../src/aircraft";
import { Enemy, type EnemyKind } from "../src/enemies";
import { buildPlayerModel, DEFAULT_LOOK } from "../src/models";
import { buildObserver } from "../src/bodies";
import { buildMimic, buildUnspoken } from "../src/monsters";
import { peopleReady, updatePeople } from "../src/people";

const q = new URLSearchParams(location.search);
const M = q.get("m") ?? "ambulance";
const single = q.get("single");
const yaw = Number(q.get("yaw") ?? -0.65);

const glow = () => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
};
const enemy = (k: EnemyKind) => () => {
  const e = new Enemy(k, new THREE.Vector3(), { rise: false });
  e.model.root.scale.setScalar(e.scale);
  return e.model.root;
};
const MAKERS: Record<string, { make: () => THREE.Object3D; title: string; note: string }> = {
  ambulance: { make: () => buildAmbulance(glow).group, title: "The ambulance", note: "box-body medevac · built in code, no imported mesh" },
  airliner: { make: () => buildAircraft({ lights: false }).group, title: "The airliner", note: "narrow-body · lofted fuselage · swept wing" },
  wreck: { make: () => wreckPieces().piece(-4.6, 3.6, "medical"), title: "The wreck", note: "the aft cabin, torn open · medical fit-out" },
  survivor: { make: () => buildPlayerModel(DEFAULT_LOOK).root, title: "Patient 10001", note: "the survivor · rigged, animated" },
  hollow: { make: enemy("hollow"), title: "Hollow", note: "hospital gown · bandages · wristband" },
  brute: { make: enemy("brute"), title: "Brute", note: "heavy plate · massive arms" },
  warden: { make: enemy("warden"), title: "The Warden", note: "dark plate · the cleaver" },
  thing: { make: enemy("thing"), title: "Thing", note: "a native predator · hound form" },
  mimic: { make: () => buildMimic().root, title: "Mimic", note: "long coat · white mask" },
  observer: { make: () => buildObserver().root, title: "Observer", note: "watches from afar" },
  unspoken: { make: () => buildUnspoken().root, title: "Unspoken", note: "four long arms · blank mask" },
};
const spec = MAKERS[M] ?? MAKERS.ambulance;

const PASSES = single ? [single] : ["wire", "clay", "final"];
const W = single ? 1920 : 900;
const H = single ? 1080 : 900;
const canvas = document.getElementById("c") as HTMLCanvasElement;
const r = new THREE.WebGLRenderer({ canvas, antialias: true });
r.setPixelRatio(1);
r.setSize(W * PASSES.length, H);
r.setScissorTest(true);
r.shadowMap.enabled = true;
r.shadowMap.type = THREE.PCFSoftShadowMap;
r.outputColorSpace = THREE.SRGBColorSpace;
r.toneMapping = THREE.ACESFilmicToneMapping;
document.body.style.cssText = "margin:0;background:#0d0f12;font:15px 'IBM Plex Mono',ui-monospace,monospace;color:#d8dde2";

await peopleReady.catch(() => {});

const clay = new THREE.MeshStandardMaterial({ color: 0xb9b4aa, roughness: 0.78, metalness: 0 });
const wireMat = new THREE.MeshBasicMaterial({ color: 0x6fd3e8, wireframe: true, transparent: true, opacity: 0.55 });
const scenes: { s: THREE.Scene; cam: THREE.PerspectiveCamera }[] = [];
let size = new THREE.Vector3();
for (const pass of PASSES) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(pass === "wire" ? 0x07090c : 0x15181c);
  const obj = spec.make();
  obj.rotation.y = yaw;
  s.add(obj);
  obj.updateMatrixWorld(true);
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh && !(o as THREE.Sprite).isSprite) return;
    if ((o as THREE.Sprite).isSprite) {
      o.visible = pass === "final";
      return;
    }
    // helpers the game never shows (shadow catchers, invisible blockers) stay hidden in every pass
    const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.Material[];
    if (!m.visible || mats.every((x) => !x.visible || x.colorWrite === false || (x.transparent && x.opacity < 0.12))) {
      m.visible = false;
      return;
    }
    m.castShadow = m.receiveShadow = pass !== "wire";
    if (pass === "wire") m.material = wireMat;
    if (pass === "clay") m.material = clay;
  });
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3();
  obj.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.visible) box.expandByObject(o); });
  size = box.getSize(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3());
  obj.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
  // studio light: a warm key, a cool rim, a soft fill from the floor
  s.add(new THREE.HemisphereLight(0xdfe6ee, 0x2a2620, pass === "final" ? 1.1 : 1.3));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.6);
  const R = Math.max(size.x, size.z, size.y);
  key.position.set(R * 0.9, R * 1.4, R * 1.1);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const sc = key.shadow.camera as THREE.OrthographicCamera;
  sc.left = sc.bottom = -R;
  sc.right = sc.top = R;
  sc.far = R * 5;
  s.add(key);
  const rim = new THREE.DirectionalLight(0x9fc8ff, 1.4);
  rim.position.set(-R, R * 0.6, -R);
  s.add(rim);
  if (pass !== "wire") {
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R * 2.2, 64), new THREE.MeshStandardMaterial({ color: 0x24272c, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    s.add(floor);
  } else {
    const grid = new THREE.GridHelper(R * 3, 30, 0x2a5a66, 0x16262c);
    s.add(grid);
  }
  const cam = new THREE.PerspectiveCamera(single ? 28 : 32, W / H, 0.05, 500);
  const half = THREE.MathUtils.degToRad(cam.fov / 2);
  const wide = Math.max(size.x, size.z);
  const d = (Math.max(size.y, wide / cam.aspect) / (2 * Math.tan(half))) * 1.3 + wide * 0.4;
  cam.position.set(d * 0.15, size.y * 0.55 + wide * 0.18, d);
  cam.lookAt(0, size.y * 0.47, 0);
  scenes.push({ s, cam });
}
const LABEL: Record<string, string> = { wire: "01 · WIREFRAME", clay: "02 · CLAY", final: "03 · IN GAME" };
PASSES.forEach((p, i) => {
  const lab = document.createElement("div");
  lab.style.cssText = `position:absolute;left:${i * W + 28}px;top:24px;letter-spacing:.16em;font-size:14px;opacity:.85`;
  lab.textContent = LABEL[p] ?? p;
  document.body.appendChild(lab);
});
const title = document.createElement("div");
title.style.cssText = `position:absolute;left:28px;bottom:26px;letter-spacing:.08em`;
title.innerHTML = `<div style="font-size:30px;letter-spacing:.2em;font-weight:600">${spec.title.toUpperCase()}</div><div style="opacity:.65;margin-top:6px">AFTERFALL · ${spec.note}</div>`;
document.body.appendChild(title);

const clock = new THREE.Clock();
let t = 0;
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  t += dt;
  updatePeople(dt);
  scenes.forEach(({ s, cam }, i) => {
    r.setViewport(i * W, 0, W, H);
    r.setScissor(i * W, 0, W, H);
    r.render(s, cam);
  });
  if (t > 2.5) (window as unknown as { __done: boolean }).__done = true;
  requestAnimationFrame(frame);
}
frame();
