// Character turnarounds: every kind, front / three-quarter / side, as the
// game builds them. Dev tool (open /lineup.html); not part of the build.
import * as THREE from "three";
import { Enemy, type EnemyKind } from "../src/enemies";
import { buildChanged, buildPlayerModel, DEFAULT_LOOK, type Humanoid } from "../src/models";
import { buildObserver, remnantOf } from "../src/bodies";
import { buildMimic, buildUnspoken } from "../src/monsters";
import { Person, peopleReady, updatePeople } from "../src/people";

const COLS = 2;
const CW = 900;
const CH = 380;
type Cell = { name: string; note: string; make: () => { root: THREE.Object3D; h: number } };
const enemy = (k: EnemyKind) => () => {
  const e = new Enemy(k, new THREE.Vector3(), { rise: false });
  e.model.root.scale.setScalar(e.scale);
  if (k === "shaman" && e.tell) e.tell.emissiveIntensity = 0.2;
  return { root: e.model.root, h: (k === "thing" ? 1.3 : 1.9) * e.scale };
};
const person = (f: () => Humanoid, h = 1.9) => () => ({ root: f().root, h });
const CELLS: Cell[] = [
  { name: "Hollow", note: "gaunt · slumped · torn shirt and trousers · wristband · long fingers", make: enemy("hollow") },
  { name: "Runner", note: "on all fours · spine through the skin · wraps · long arms", make: enemy("runner") },
  { name: "Brute", note: "huge · cracks of fire in the skin · hooded shawl · bare fists", make: enemy("brute") },
  { name: "Shaman", note: "branch crown · rift veins that flare to cast · torn robes", make: enemy("shaman") },
  { name: "Thing", note: "a hound the rift made: skinless · ribs through the flank · spines · red eyes", make: enemy("thing") },
  { name: "Warden", note: "carved-count mask · layered armour · IV-stand staff", make: enemy("warden") },
  { name: "Changed", note: "mended clothes · satchel · charm · crystal arm", make: person(() => buildChanged({ cloth: 0x5a6a58, skin: 0x9a7a62, pants: 0x3a3630, hair: 0x2a1a10, sex: "f" })) },
  { name: "Mimic (new)", note: "voice imitator · too tall · long white mask · claws past its knees", make: person(() => buildMimic(), 2.3) },
  { name: "Remnant (new)", note: "you, from an earlier cycle, in cyan glass", make: person(() => remnantOf(buildPlayerModel(DEFAULT_LOOK) as Person)) },
  { name: "Observer (new)", note: "tall · still · hooded · it never comes closer", make: person(() => buildObserver(), 2.2) },
  { name: "Unspoken (new)", note: "noise triggered · a pale shroud · sleeves to the ground · no face", make: () => ({ root: buildUnspoken(), h: 2.4 }) },
];

const only = new URLSearchParams(location.search).get("only")?.toLowerCase().split(",");
if (only) CELLS.splice(0, CELLS.length, ...CELLS.filter((c) => only.some((o) => c.name.toLowerCase().startsWith(o))));
const rows = Math.ceil(CELLS.length / COLS);
const canvas = document.getElementById("c") as HTMLCanvasElement;
const r = new THREE.WebGLRenderer({ canvas, antialias: true });
r.setPixelRatio(1);
r.setSize(CW * COLS, CH * rows);
r.setScissorTest(true);
r.shadowMap.enabled = true;
r.outputColorSpace = THREE.SRGBColorSpace;
r.toneMapping = THREE.ACESFilmicToneMapping;
document.body.style.cssText = "margin:0;background:#1b1d20;font:14px system-ui;color:#ddd";

const scenes: { s: THREE.Scene; cam: THREE.PerspectiveCamera }[] = [];
await peopleReady.catch(() => {});
CELLS.forEach((c, i) => {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x26292d);
  s.add(new THREE.HemisphereLight(0xdfe6ee, 0x2a2620, 1.4));
  const key = new THREE.DirectionalLight(0xfff2e2, 2.4);
  key.position.set(3, 6, 5);
  key.castShadow = true;
  s.add(key);
  const rim = new THREE.DirectionalLight(0x9fc8ff, 1.2);
  rim.position.set(-4, 3, -5);
  s.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  s.add(floor);
  let h = 1.9;
  // three of each: front, three-quarter, side
  [0, -Math.PI / 4, -Math.PI / 2].forEach((yaw, k) => {
    const m = c.make();
    h = m.h;
    m.root.rotation.y = yaw;
    m.root.position.x = (k - 1) * Math.max(1.1, h * (c.name === "Thing" ? 1.25 : 0.62));
    m.root.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    s.add(m.root);
  });
  const cam = new THREE.PerspectiveCamera(30, CW / CH, 0.1, 100);
  const d = h * 2.15 + 1.6;
  cam.position.set(0, h * 0.55, d);
  cam.lookAt(0, h * 0.5, 0);
  scenes.push({ s, cam });
  const lab = document.createElement("div");
  lab.style.cssText = `position:absolute;left:${(i % COLS) * CW + 16}px;top:${Math.floor(i / COLS) * CH + 12}px`;
  lab.innerHTML = `<b style="font-size:17px;letter-spacing:.06em">${c.name.toUpperCase()}</b><br><span style="opacity:.7">${c.note}</span>`;
  document.body.appendChild(lab);
});

let t = 0;
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  t += dt;
  updatePeople(dt);
  scenes.forEach(({ s, cam }, i) => {
    const x = (i % COLS) * CW;
    const y = (rows - 1 - Math.floor(i / COLS)) * CH;
    r.setViewport(x, y, CW, CH);
    r.setScissor(x, y, CW, CH);
    r.render(s, cam);
  });
  if (t > 2.5) (window as unknown as { __done: boolean }).__done = true;
  requestAnimationFrame(frame);
}
frame();
