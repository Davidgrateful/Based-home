// Chapter III's three towers, each woken a different way (blueprint 09):
//
//   0  Resonance Spire  pattern     Three emitter dishes around the tower.
//                                   Turn each until the live waveform lies on
//                                   the recording's, then hold the signal steady.
//   1  Gravity Array    navigation  Three fragments belong in the tower; two
//                                   float out of reach. The terminal lets the
//                                   ground go of you for a while.
//   2  Memory Engine    narrative   Four stones, each holding a moment of the
//                                   night of the Fall with the time it stopped.
//                                   Touch them in order and the tower shows you
//                                   the rest.
//
// The story still owns the tower (touching it, the Hollow that come, lighting
// it, the lines after); this module owns the puzzle and reports progress 0..1.

import * as THREE from "three";
import { type Interact, player, say, sfx, toast, world } from "./ctx";
import { save } from "./save";
import * as S from "./script";
import { heightAt, PYLONS } from "./world";

export type TowerKind = "resonance" | "gravity" | "memory";
export const TOWER_KIND: TowerKind[] = ["resonance", "gravity", "memory"];

const glow = (c: number, k = 1.4) => new THREE.MeshStandardMaterial({ color: 0x15181b, emissive: c, emissiveIntensity: k, roughness: 0.4 });
const metal = new THREE.MeshStandardMaterial({ color: 0x4a4f52, metalness: 0.7, roughness: 0.45 });
const stoneMat = new THREE.MeshStandardMaterial({ color: 0x5b5a55, roughness: 0.95 });

/** A point on the ground at angle a (radians) and distance r from tower i. */
function around(i: number, a: number, r: number, up = 0) {
  const c = PYLONS[i];
  const x = c.x + Math.cos(a) * r;
  const z = c.z + Math.sin(a) * r;
  return new THREE.Vector3(x, heightAt(x, z) + up, z);
}

let active = -1;
let built = false;

// ------------------------------------------------------------------ resonance
const FREQ = [1, 2, 3, 5]; // the four settings each dish can sit on
const TARGET = [2, 0, 3]; // what the recording is
const BASE_HZ = [196, 262, 330];
const dish: { pos: THREE.Vector3; head: THREE.Group; lamp: THREE.MeshStandardMaterial; set: number }[] = [];
let stable = 0; // seconds held once matched
const STABLE_FOR = 6;
let wave: HTMLCanvasElement | null = null;
let heardRecording = false;

function buildResonance() {
  for (let k = 0; k < 3; k++) {
    const pos = around(0, (k / 3) * Math.PI * 2 + 0.5, 4.2);
    const g = new THREE.Group();
    g.position.copy(pos);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 1.3, 6), metal);
    post.position.y = 0.65;
    const head = new THREE.Group();
    head.position.y = 1.35;
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.08, 16), metal);
    plate.rotation.x = Math.PI / 2.6;
    const lampMat = glow(0x2ad8ff, 0.3);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), lampMat);
    lamp.position.set(0, 0.05, 0.12);
    head.add(plate, lamp);
    g.add(post, head);
    world.scene.add(g);
    dish.push({ pos, head, lamp: lampMat, set: (TARGET[k] + 1 + k) % 4 });
  }
  // the readout: two lines, the recording and what the dishes are making now
  wave = document.createElement("canvas");
  wave.id = "tower-wave";
  wave.width = 320;
  wave.height = 84;
  document.body.appendChild(wave);
}

const sample = (sets: number[], x: number) => sets.reduce((s, v, k) => s + Math.sin(x * FREQ[v] + k * 1.3) / 3, 0);

function drawWave(t: number) {
  if (!wave) return;
  const c = wave.getContext("2d")!;
  const W = wave.width;
  const H = wave.height;
  c.clearRect(0, 0, W, H);
  c.fillStyle = "rgba(10,11,13,0.62)";
  c.fillRect(0, 0, W, H);
  const line = (sets: number[], col: string, w: number, drift: number) => {
    c.strokeStyle = col;
    c.lineWidth = w;
    c.beginPath();
    for (let px = 0; px <= W; px += 3) {
      const y = H / 2 - sample(sets, (px / W) * Math.PI * 4 + drift) * (H * 0.38);
      if (px === 0) c.moveTo(px, y);
      else c.lineTo(px, y);
    }
    c.stroke();
  };
  line(TARGET, "rgba(232,226,214,0.45)", 3, 0);
  const cur = dish.map((d) => d.set);
  const ok = cur.every((v, k) => v === TARGET[k]);
  line(cur, ok ? "#7fe4f2" : "#2ad8ff", 1.6, ok ? 0 : Math.sin(t * 3) * 0.25);
  // one mark per dish: lit when that dish is right
  for (let k = 0; k < 3; k++) {
    c.fillStyle = cur[k] === TARGET[k] ? "#7fe4f2" : "rgba(232,226,214,0.25)";
    c.fillRect(10 + k * 14, H - 12, 9, 4);
  }
}

function playRecording() {
  heardRecording = true;
  TARGET.forEach((v, k) => sfx.note(BASE_HZ[k] * (1 + FREQ[v] * 0.12), 0.7, 0.09, k * 0.55));
}

// ------------------------------------------------------------------ gravity
type Frag = { home: THREE.Vector3; mesh: THREE.Mesh; at: "home" | "carried" | "seated"; slot: number };
const frags: Frag[] = [];
let terminal: { pos: THREE.Vector3; lamp: THREE.MeshStandardMaterial } | null = null;
let lowT = 0;
const LOW_FOR = 30;
let weSetGravity = false;
const HIGH = 4.0; // too high for a normal jump to reach (≈1.3 m), easy with the terminal on (≈4.2 m)

function buildGravity() {
  const spots: [number, number, number][] = [
    [2.6, 8.5, 0], // on the ground, outside the stones
    [0.9, 5.2, HIGH],
    [4.2, 5.0, HIGH],
  ];
  for (const [a, r, up] of spots) {
    const home = around(1, a, r, up + 0.9);
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), glow(0x7fe4f2, 1.8));
    mesh.position.copy(home);
    world.scene.add(mesh);
    frags.push({ home, mesh, at: "home", slot: -1 });
  }
  const pos = around(1, -0.9, 4.0);
  const g = new THREE.Group();
  g.position.copy(pos);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.1, 0.4), metal);
  box.position.y = 0.55;
  const lamp = glow(0x9a7cff, 0.3);
  const face = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.02), lamp);
  face.position.set(0, 0.85, 0.21);
  g.add(box, face);
  g.lookAt(PYLONS[1].x, pos.y, PYLONS[1].z);
  world.scene.add(g);
  terminal = { pos, lamp };
}

const carried = () => frags.find((f) => f.at === "carried");

function setLowGravity(on: boolean) {
  if (on && !weSetGravity) {
    weSetGravity = true;
    player.gravityK = 0.32;
  } else if (!on && weSetGravity) {
    weSetGravity = false;
    player.gravityK = 1;
  }
}

function updateGravity(dt: number, t: number) {
  const c = PYLONS[1];
  const near = Math.hypot(player.pos.x - c.x, player.pos.z - c.z) < 15;
  lowT = Math.max(0, lowT - dt);
  setLowGravity(active === 1 && lowT > 0 && near);
  if (terminal) terminal.lamp.emissiveIntensity = lowT > 0 ? 1.2 + Math.sin(t * 6) * 0.4 : 0.3;
  if (lowT > 0 && lowT < 5 && Math.floor(lowT * 2) !== Math.floor((lowT + dt) * 2)) sfx.beep();
  const held = carried();
  const seatedN = frags.filter((f) => f.at === "seated").length;
  for (const [i, f] of frags.entries()) {
    if (f.at === "home") {
      f.mesh.position.set(f.home.x, f.home.y + Math.sin(t * 1.6 + i) * 0.12, f.home.z);
      f.mesh.rotation.y += dt;
      // close enough (a jump counts) and hands free: you take it
      const chest = player.pos.clone().setY(player.pos.y + 1.0);
      if (!held && active === 1 && chest.distanceTo(f.mesh.position) < 1.3) {
        f.at = "carried";
        sfx.pickup();
        toast("Fragment taken. Seat it in the tower.", 1800);
      }
    } else if (f.at === "carried") {
      f.mesh.position.set(player.pos.x + Math.sin(player.yaw + 0.9) * 0.45, player.pos.y + 1.25, player.pos.z + Math.cos(player.yaw + 0.9) * 0.45);
      f.mesh.rotation.y += dt * 3;
    } else {
      const a = (f.slot / 3) * Math.PI * 2 + t * 0.6;
      f.mesh.position.set(c.x + Math.cos(a) * 1.25, heightAt(c.x, c.z) + 1.6 + seatedN * 0.4, c.z + Math.sin(a) * 1.25);
    }
  }
}

// ------------------------------------------------------------------ memory
/** The night of the Fall, by the times the watches stopped. */
const MOMENTS = [
  { time: "21:40", text: "A gate. A nurse checks the band on your wrist and tells you to sleep." },
  { time: "22:55", text: "Cabin lights down low. A few stretchers down, someone is crying very quietly." },
  { time: "23:12", text: "The engines change their note. Nobody says brace. Everybody braces." },
  { time: "--:--", text: "Grass under your face. Fire. Two moons where one should be." },
];
/** Where each moment stands around the tower: shuffled, so walking round isn't the answer. */
const PLACE = [2, 0, 3, 1];
const memStones: { pos: THREE.Vector3; mat: THREE.MeshStandardMaterial; moment: number }[] = [];
let seq = 0;
let memWrong = 0;

function timeTexture(s: string) {
  const cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 64;
  const c = cv.getContext("2d")!;
  c.fillStyle = "#2a2926";
  c.fillRect(0, 0, 128, 64);
  c.fillStyle = "#d9d3c4";
  c.font = "600 34px monospace";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(s, 64, 34);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildMemory() {
  for (let k = 0; k < 4; k++) {
    const m = PLACE[k];
    const pos = around(2, (k / 4) * Math.PI * 2 + 0.4, 4.4);
    const g = new THREE.Group();
    g.position.copy(pos);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.3, 0.22), stoneMat);
    slab.position.y = 0.6;
    const mat = new THREE.MeshStandardMaterial({ map: timeTexture(MOMENTS[m].time), emissive: 0x2ad8ff, emissiveIntensity: 0, roughness: 0.8 });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), mat);
    plate.position.set(0, 0.95, 0.115);
    g.add(slab, plate);
    // the face looks out from the tower
    g.lookAt(pos.x * 2 - PYLONS[2].x, pos.y, pos.z * 2 - PYLONS[2].z);
    world.scene.add(g);
    memStones.push({ pos, mat, moment: m });
  }
}

function touchMemory(k: number) {
  const st = memStones[k];
  sfx.ghost();
  void say([["YOU", `${MOMENTS[st.moment].time === "--:--" ? "No time on this one." : MOMENTS[st.moment].time + "."} ${MOMENTS[st.moment].text}`]]);
  if (st.moment === seq) {
    seq++;
    st.mat.emissiveIntensity = 0.8;
    if (seq === 4) void say(S.TOWER_MEMORY_DONE);
  } else {
    // out of order: the stones forget, gently
    seq = 0;
    memWrong++;
    for (const s of memStones) s.mat.emissiveIntensity = 0;
    sfx.tin(0.4);
    if (memWrong === 2) void say(S.TOWER_MEMORY_HINT);
  }
}

// ------------------------------------------------------------------ the module
export const towers = {
  build() {
    if (built) return;
    built = true;
    buildResonance();
    buildGravity();
    buildMemory();
  },

  /** You touched tower i. A puzzle part-done before a fall picks up where it was.
   *  Returns Rhea's first word on this tower, the first time only. */
  begin(i: number) {
    active = i;
    if (i === 0 && !heardRecording) playRecording();
    const flag = `tower${i}Told`;
    if (save.flags[flag]) return null;
    save.flags[flag] = true;
    return [S.TOWER_INTRO_RES, S.TOWER_INTRO_GRAV, S.TOWER_INTRO_MEM][i];
  },

  stop() {
    if (active === -1 && !weSetGravity) return;
    active = -1;
    setLowGravity(false);
    if (wave) wave.classList.remove("show");
  },

  /** 0..1 for the tower in hand. */
  progress(): number {
    if (active === 0) return (dish.filter((d, k) => d.set === TARGET[k]).length / 3) * 0.75 + (stable / STABLE_FOR) * 0.25;
    if (active === 1) return frags.filter((f) => f.at === "seated").length / 3;
    if (active === 2) return seq / 4;
    return 0;
  },

  /** The line under the objective while you work. */
  status(): string {
    if (active === 0) {
      const ok = dish.filter((d, k) => d.set === TARGET[k]).length;
      if (ok < 3) return `Resonance Spire: match the recording (${ok}/3 dishes).`;
      return insideRing(0) ? `Holding the signal… ${Math.round((stable / STABLE_FOR) * 100)}%` : "Matched. Stand by the tower to hold it.";
    }
    if (active === 1) {
      const n = frags.filter((f) => f.at === "seated").length;
      const lowNote = lowT > 0 ? ` Low gravity ${Math.ceil(lowT)}s.` : "";
      return carried() ? `Gravity Array: seat the fragment (${n}/3).${lowNote}` : `Gravity Array: gather the fragments (${n}/3).${lowNote}`;
    }
    if (active === 2) return `Memory Engine: touch the stones in order (${seq}/4).`;
    return "";
  },

  solved() {
    return towers.progress() >= 0.999;
  },

  interacts(): Interact[] {
    if (!built) return [];
    const list: Interact[] = [];
    dish.forEach((d, k) =>
      list.push({
        pos: () => d.pos,
        r: 1.9,
        label: "Turn the dish",
        when: () => active === 0 && stable < STABLE_FOR,
        run: () => {
          d.set = (d.set + 1) % 4;
          stable = 0;
          sfx.note(BASE_HZ[k] * (1 + FREQ[d.set] * 0.12), 0.45, 0.1);
          if (d.set === TARGET[k]) sfx.coin();
        },
      }),
    );
    list.push({
      pos: () => PYLONS[0],
      r: 3.2,
      label: "Play the recording",
      when: () => active === 0 && dish.some((d, k) => d.set !== TARGET[k]),
      run: playRecording,
    });
    if (terminal) {
      const tm = terminal;
      list.push({
        pos: () => tm.pos,
        r: 1.9,
        label: "Wake the gravity terminal",
        when: () => active === 1 && lowT <= 0 && frags.some((f) => f.at === "home"),
        run: () => {
          lowT = LOW_FOR;
          sfx.whoosh();
          toast("The ground lets go of you.", 2000);
        },
      });
    }
    list.push({
      pos: () => PYLONS[1],
      r: 3.2,
      label: "Seat the fragment",
      when: () => active === 1 && !!carried(),
      run: () => {
        const f = carried()!;
        f.at = "seated";
        f.slot = frags.filter((x) => x.at === "seated").length - 1;
        sfx.charge();
        sfx.pickup();
      },
    });
    memStones.forEach((_, k) =>
      list.push({
        pos: () => memStones[k].pos,
        r: 1.8,
        label: "Touch the stone",
        when: () => active === 2 && seq < 4 && memStones[k].mat.emissiveIntensity === 0,
        run: () => touchMemory(k),
      }),
    );
    return list;
  },

  /** You fell: a fragment in your hands goes back where it floated. */
  onDeath() {
    const f = carried();
    if (f) f.at = "home";
    lowT = 0;
    setLowGravity(false);
    stable = 0;
    active = -1;
  },

  update(dt: number, t: number) {
    if (!built) return;
    updateGravity(dt, t);
    for (const [k, d] of dish.entries()) {
      d.head.rotation.y += ((d.set * Math.PI) / 2 - d.head.rotation.y) * Math.min(1, dt * 6);
      d.lamp.emissiveIntensity = active === 0 && d.set === TARGET[k] ? 1.6 : 0.3;
    }
    const showWave = active === 0 && Math.hypot(player.pos.x - PYLONS[0].x, player.pos.z - PYLONS[0].z) < 14;
    wave?.classList.toggle("show", showWave);
    if (showWave) drawWave(t);
    if (active === 0) {
      const matched = dish.every((d, k) => d.set === TARGET[k]);
      if (matched && insideRing(0)) stable = Math.min(STABLE_FOR, stable + dt);
    }
  },
};

const insideRing = (i: number) => Math.hypot(player.pos.x - PYLONS[i].x, player.pos.z - PYLONS[i].z) < 6;

/** For tests: solve the tower in hand in one go. */
export const _towers = {
  get active() {
    return active;
  },
  frags,
  dish,
  memStones,
  matchDishes: () => dish.forEach((d, k) => (d.set = TARGET[k])),
  order: () => [0, 1, 2, 3].map((m) => memStones.findIndex((s) => s.moment === m)),
};
