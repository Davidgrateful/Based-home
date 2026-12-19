// Dev-only cast lineup: open /lineup.html on the dev server to see every
// character front / side / back. window.show("rhea") etc. Not part of the build.
import * as THREE from "three";
import { Person, peopleReady, updatePeople, track } from "../src/people";
import * as G from "../src/gear";
import { buildChanged, buildHumanoid, buildPlayerModel, DEFAULT_LOOK, buildGreatAxe, buildAxe, type Humanoid } from "../src/models";

const W = 1200, H = 700;
const r = new THREE.WebGLRenderer({ canvas: document.getElementById("c") as HTMLCanvasElement, antialias: true, preserveDrawingBuffer: true });
r.setSize(W, H); r.setPixelRatio(1);
r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2d31);
scene.add(new THREE.HemisphereLight(0xdfe6ee, 0x3a3430, 1.6));
const key = new THREE.DirectionalLight(0xfff2e0, 2.6); key.position.set(3, 5, 4); scene.add(key);
const rim = new THREE.DirectionalLight(0x9fc4ff, 1.4); rim.position.set(-4, 3, -4); scene.add(rim);
const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 1 }));
floor.rotation.x = -Math.PI / 2; scene.add(floor);
const cam = new THREE.PerspectiveCamera(28, W / H, 0.1, 50);
cam.position.set(0, 1.05, 7.2); cam.lookAt(0, 0.95, 0);

const S = { shirt: 0xd9d4c6, navy: 0x1f2a3c };
const cast: Record<string, () => Humanoid> = {
  player: () => buildPlayerModel(DEFAULT_LOOK),
  rhea: () => G.kit(new Person(G.RHEA_OUTFIT), G.dressRhea),
  pilot: () => G.kit(new Person({ sex: "m", skin: 5, hair: "buzzed", hairColor: 0x8c8984, beard: true, top: S.shirt, sleeves: false, pants: S.navy, shoes: 0x111111, belt: 0x111111, width: 1.06 }), G.dressOkafor),
  dez: () => G.kit(new Person({ sex: "m", skin: 2, hair: "simpleparted", hairColor: 0x16120f, top: S.shirt, pants: S.navy, shoes: 0x111111, belt: 0x111111, width: 0.94, height: 1.02 }), G.dressDez),
  ines: () => G.kit(buildChanged({ cloth: 0x3d4a52, skin: 0x8d6a52, pants: 0x2b2a28, hair: 0x1b1714, wrap: 0x6a5a48 }), G.dressInes),
  teo: () => G.kit(buildChanged({ cloth: 0x4a3b2c, skin: 0x6e5444, pants: 0x2a231c, hair: 0x9a958c, wrap: 0x3a3430 }), G.dressTeo),
  trader: () => G.kit(buildChanged({ cloth: 0x5a4a3a, skin: 0x8a6a52, pants: 0x2a2520, hair: 0x8a857c, wrap: 0x4a3f36, sex: "f" }), G.dressTrader),
  hollow: () => buildHumanoid({ cloth: 0x3b2e24, skin: 0x8a6a52, pants: 0x2a221c, mask: 0xe8e0cc, eye: 0xff3a1a }),
  warden: () => { const h = buildHumanoid({ cloth: 0x2a0d14, skin: 0x5a4a44, pants: 0x1a1214, mask: 0xd9cfb8, eye: 0xff1030, bones: true }); h.weapon.add(buildGreatAxe()); return h; },
};

(window as any).show = async (name: string) => {
  await peopleReady;
  for (const c of [...scene.children]) if (c.userData.who) scene.remove(c);
  const angles = [0.35, Math.PI / 2 + 0.1, Math.PI];
  angles.forEach((a, i) => {
    const h = cast[name]();
    if (name === "player") h.weapon.add(buildAxe(false));
    h.root.position.x = (i - 1) * 1.55;
    h.root.rotation.y = a;
    h.root.userData.who = 1;
    scene.add(h.root);
    if (h instanceof Person) { track(h); h.setBase("idle", 1, 0); }
  });
  for (let i = 0; i < 30; i++) updatePeople(1 / 30);
  r.render(scene, cam);
  return true;
};
(window as any).ready = true;
