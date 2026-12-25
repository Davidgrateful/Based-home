// INTERLUDE: THE WATCH. After the Long Road, before the door.
// When the last relay wakes, the lamp on the old watch post blinks back. Rhea
// has watched that lamp from the trees since the second night and never found
// out who kept it. You climb up and read her the ledgers: Meridian's typed log,
// then years of pencil in her brother's hand, counting every one who fell.
// The last lines are in ink, in somebody else's hand. Below, the Hollow stand
// in a ring and look up at the light. Put it out, or leave it on for the next one.

import * as THREE from "three";
import { bounds, enemies, type Interact, persist, player, say, setObjective, sfx, state, toast, voice, world } from "./ctx";
import { choose } from "./choice";
import { reward } from "./economy";
import type { Enemy } from "./enemies";
import { openPage, pageOpen, type Page } from "./files";
import { trustAdd } from "./rhea";
import { save } from "./save";
import * as S from "./script";
import { addSolid } from "./solids";
import { heightAt, LOOKOUT, LOOKOUT_H, WATCH_LADDER } from "./world";

const OBJ = "INTERLUDE · THE WATCH";
const L = LOOKOUT_H;
/** how long the ladder takes, up or down (seconds) */
const CLIMB = 3.4;

type Phase = "walk" | "read" | "ring" | "down" | "clear" | "done";
let phase: Phase = "walk";
let running = false;
let built = false;
let walkSaid = false;
let arriveSaid = false;
let topSaid = false;
let busy = false;
/** the ledgers read: typed log, pencil ledgers, the open book */
const read = { typed: false, pencil: false, last: false };
let ring: Enemy[] = [];
let ringT = 0;
let lamp: THREE.PointLight;
let bulb: THREE.MeshStandardMaterial;
let climb: { dir: 1 | -1; t: number; from: THREE.Vector3; to: THREE.Vector3 } | null = null;

/** the lookout's foot, the ladder, and the spots either end of it (world) */
const base = () => new THREE.Vector3(LOOKOUT.x, heightAt(LOOKOUT.x, LOOKOUT.z), LOOKOUT.z);
const local = (x: number, y: number, z: number) => base().add(new THREE.Vector3(x, y, z));
const LADDER_FOOT = () => {
  const p = local(WATCH_LADDER[0], 0, WATCH_LADDER[1] + 0.75);
  p.y = heightAt(p.x, p.z);
  return p;
};
const LADDER_TOP = () => local(WATCH_LADDER[0], L, WATCH_LADDER[1] - 0.6);
const SHELF = () => local(0, L, -1.1);
const PENCIL = () => local(1.05, L, 0.2);
const DESK = () => local(-1.0, L, 0);
const up = () => player.pos.y > base().y + L - 1.5;

// ------------------------------------------------------------------ the pages
const TYPED: Page = {
  kind: "Observation log · Post 3",
  no: "Ledger 1 of 63",
  title: "Arrivals, as seen from the post",
  body: [
    "Post 3 overlooks the fall site. The observer logs each arrival: time, condition, direction of travel.",
    "0001 · 03:14 · Arrived intact. Lay still nine hours. Stood. Faced the post. Began, as far as we can tell, to count.",
    "0040 · 02:51 · Arrived intact. Walked straight to 0001 and sat down beside him.",
    "Standing order: keep the lamp lit and aimed at the site. They walk toward a light. Better ours than their fire.",
  ],
  sign: "The typed entries stop at 0212. The rest of the shelf is in pencil.",
};
const PENCIL_PAGE: Page = {
  kind: "Ledger · pencil",
  no: "Ledger 41 of 63",
  title: "4,117 to 4,180",
  body: [
    "4,117 · came down on the ridge. Shoes, no band. Walked off west before I could shout.",
    "4,118 · 4,119 · 4,120 · same night. Didn't see the faces. Counted the lights going down.",
    "I keep the count because nobody else does. Somebody should know how many of us there are.",
    "Ree would say I'm being dramatic. Ree isn't here. That's the whole point of counting.",
  ],
  sign: "Every seven in the book has a little bar through it.",
};
const LAST_PAGE: Page = {
  kind: "Ledger · the last one",
  no: "Ledger 63 of 63",
  title: "9,998 to 10,000",
  body: [
    "9,998. 9,999.",
    "10,000. That's the last. They promised me the last one. I'm going down to the stones to meet it, so it doesn't land alone.",
    "The lamp's yours now, whoever reads this. Keep it lit. They come to the light, and they shouldn't come to nothing.",
  ],
  sign: "Under his last line, in another hand, in ink that hasn't faded: 10,001 · ACTIVE. And below it: Tonight the boxes wake, all three, in order. The next one comes up the ladder before the moon sets. Leave the lamp on.",
};

// ------------------------------------------------------------------ the room
function tallyTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 384;
  const g = c.getContext("2d")!;
  g.fillStyle = "#5e4c39";
  g.fillRect(0, 0, 512, 384);
  // plywood grain
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgba(30,20,10,${0.05 + Math.random() * 0.08})`;
    g.beginPath();
    const y = Math.random() * 384;
    g.moveTo(0, y);
    g.bezierCurveTo(170, y + Math.random() * 12 - 6, 340, y + Math.random() * 12 - 6, 512, y + Math.random() * 10 - 5);
    g.stroke();
  }
  // years of fives, in pencil, packed to the edges
  g.strokeStyle = "rgba(28,28,30,0.62)";
  g.lineWidth = 1.4;
  for (let row = 0; row < 26; row++)
    for (let col = 0; col < 22; col++) {
      const x = 8 + col * 23 + (row % 2) * 4;
      const y = 8 + row * 14.4;
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        g.moveTo(x + k * 4, y + Math.random());
        g.lineTo(x + k * 4 + Math.random() - 0.5, y + 10);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(x - 2, y + 9);
      g.lineTo(x + 15, y + 1);
      g.stroke();
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildRoom() {
  const look = world.lookout;
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x6a5238, roughness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.8 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x3c3f42, roughness: 0.55, metalness: 0.6 });
  const paper = new THREE.MeshStandardMaterial({ color: 0xdcd3bf, roughness: 1 });
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, ry = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, L + y, z);
    b.rotation.y = ry;
    b.castShadow = b.receiveShadow = true;
    g.add(b);
    return b;
  };
  // the desk under the window, a chair pushed back from it
  box(0.62, 0.05, 1.7, wood, -1.3, 0.76, 0);
  for (const [x, z] of [[-1.55, -0.78], [-1.05, -0.78], [-1.55, 0.78], [-1.05, 0.78]]) box(0.05, 0.76, 0.05, dark, x, 0.38, z);
  box(0.42, 0.04, 0.42, wood, -0.6, 0.46, 0.25, 0.4);
  box(0.42, 0.5, 0.04, wood, -0.42, 0.72, 0.33, 0.4 + Math.PI / 2);
  for (const [x, z] of [[-0.78, 0.1], [-0.45, 0.06], [-0.74, 0.45], [-0.42, 0.42]]) box(0.03, 0.46, 0.03, dark, x, 0.23, z);
  // the open book, a pencil worn to a stub, a tin mug
  box(0.34, 0.02, 0.48, paper, -1.25, 0.795, -0.15, 0.08);
  box(0.36, 0.015, 0.5, dark, -1.25, 0.785, -0.15, 0.08);
  box(0.09, 0.008, 0.008, new THREE.MeshStandardMaterial({ color: 0xc9a23c }), -1.12, 0.81, 0.22, 0.5);
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 10), metal);
  mug.position.set(-1.4, L + 0.84, 0.5);
  g.add(mug);
  // the lamp in the window: a caged bulb on a hook, aimed at the crash
  bulb = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0d0, emissiveIntensity: 2.2 });
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), bulb);
  b.position.set(-1.45, L + 1.62, 0);
  const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.18, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0x222222, wireframe: true }));
  cage.position.copy(b.position);
  g.add(b, cage);
  lamp = new THREE.PointLight(0xffe2b0, 0, 7, 2);
  lamp.position.set(-1.2, L + 1.55, 0);
  g.add(lamp);
  // the shelf on the back wall: sixty-three ledgers and room for no more
  box(2.6, 1.9, 0.34, wood, 0, 0.95, -1.42).material = dark;
  const spineColors = [0x3b2f26, 0x4a2c24, 0x2c3440, 0x3d3a2a, 0x5a4a38, 0x2f2b28];
  const spine = new THREE.BoxGeometry(0.06, 0.32, 0.26);
  const n = 63;
  const ledgers = new THREE.InstancedMesh(spine, new THREE.MeshStandardMaterial({ roughness: 0.9 }), n);
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const shelfRow = Math.floor(i / 21);
    const k = i % 21;
    m.makeRotationZ((Math.random() - 0.5) * 0.06);
    m.setPosition(-1.15 + k * 0.11, L + 0.38 + shelfRow * 0.58, -1.36);
    ledgers.setMatrixAt(i, m);
    ledgers.setColorAt(i, col.set(spineColors[i % spineColors.length]).offsetHSL(0, 0, (Math.random() - 0.5) * 0.06));
  }
  ledgers.castShadow = true;
  g.add(ledgers);
  for (const y of [0.2, 0.78, 1.36]) box(2.56, 0.03, 0.32, wood, 0, y, -1.42);
  // the tally wall, floor to ceiling, and the cot in front of it
  const tally = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 2.0), new THREE.MeshStandardMaterial({ map: tallyTexture(), roughness: 1 }));
  tally.position.set(1.53, L + 1.05, 0);
  tally.rotation.y = -Math.PI / 2;
  g.add(tally);
  box(0.72, 0.06, 1.85, metal, 1.15, 0.42, -0.35);
  box(0.66, 0.1, 1.8, new THREE.MeshStandardMaterial({ color: 0x5a5a4c, roughness: 1 }), 1.15, 0.5, -0.35);
  for (const [x, z] of [[0.83, -1.24], [1.47, -1.24], [0.83, 0.54], [1.47, 0.54]]) box(0.04, 0.42, 0.04, metal, x, 0.21, z);
  // the pencil ledgers he was working through, stacked by the cot
  for (let i = 0; i < 7; i++) box(0.26, 0.05, 0.34, new THREE.MeshStandardMaterial({ color: spineColors[i % 6], roughness: 0.9 }), 1.05 + (i % 2) * 0.03, 0.025 + i * 0.05, 0.85, i * 0.2);
  look.add(g);
  look.updateMatrixWorld(true);
  // what you can't walk through up here
  addSolid(look, 0.62, 0.8, 1.7, -1.3, L + 0.4, 0, { footing: "metal" });
  addSolid(look, 2.6, 1.9, 0.34, 0, L + 0.95, -1.42, { footing: "metal" });
  addSolid(look, 0.72, 0.55, 1.85, 1.15, L + 0.27, -0.35, { footing: "metal" });
}

// ------------------------------------------------------------------ the chapter
export const watch = {
  onEnd: () => {},
  checkpoint: null as THREE.Vector3 | null,

  build() {
    if (built) return;
    built = true;
    buildRoom();
  },

  async start(resumed = false) {
    watch.build();
    running = true;
    busy = false;
    climb = null;
    ring = [];
    const f = save.flags;
    read.typed = !!f.watchTyped;
    read.pencil = !!f.watchPencil;
    // read the last book but never chose: read it again and the choice comes back
    read.last = !!f.watchLast && !!f.watchLamp;
    phase = read.last ? "clear" : read.typed || read.pencil ? "read" : "walk";
    walkSaid = resumed;
    arriveSaid = resumed;
    topSaid = read.typed || read.pencil;
    world.lookoutLamp = f.watchLamp === "out" ? 0 : 1;
    world.lookoutSignal = phase === "walk";
    watch.checkpoint = resumed ? LADDER_FOOT().add(new THREE.Vector3(2, 0, 3)) : null;
    world.setMood("deep", undefined, resumed ? 1 : 0.03);
    objective();
    if (!resumed) await say(S.WATCH_OPEN);
  },

  stop() {
    running = false;
    player.camCap = Infinity;
    world.lookoutSignal = false;
    if (lamp) lamp.intensity = 0;
    if (climb) finishClimb();
  },

  target(): THREE.Vector3 | null {
    if (!running) return null;
    if (phase === "walk") return LADDER_FOOT();
    if (phase === "read") return up() ? (!read.typed ? SHELF() : !read.pencil ? PENCIL() : DESK()) : LADDER_FOOT();
    if (phase === "down") return up() ? LADDER_TOP() : null;
    return null;
  },

  interacts(): Interact[] {
    if (!running) return [];
    const free = () => !busy && !climb && !pageOpen() && !voice.busy;
    return [
      {
        pos: LADDER_FOOT,
        r: 1.8,
        label: "Climb the watch post",
        when: () => !climb && !busy && !up() && phase !== "done" && phase !== "clear",
        run: () => startClimb(1),
      },
      {
        pos: LADDER_TOP,
        r: 1.1,
        label: "Climb down",
        when: () => !climb && !busy && up() && phase !== "ring",
        run: () => startClimb(-1),
      },
      {
        pos: SHELF,
        r: 1.3,
        label: () => (read.typed ? "Read the first ledger again" : "Read the first ledger"),
        when: () => up() && free(),
        run: () => void readTyped(),
      },
      {
        pos: PENCIL,
        r: 1.1,
        label: () => (read.pencil ? "Read the pencil ledger again" : "Read the ledgers by the cot"),
        when: () => up() && free() && read.typed,
        run: () => void readPencil(),
      },
      {
        pos: DESK,
        r: 1.2,
        label: () => (read.last ? "Read the open book again" : "Read the book open on the desk"),
        when: () => up() && free() && read.typed && read.pencil && phase !== "ring",
        run: () => void readLast(),
      },
    ];
  },

  onDeath() {
    if (climb) finishClimb();
    busy = false;
    ring = [];
    // the ring doesn't wait for you a second time; the lamp choice stands
    if (phase === "down" || phase === "clear") phase = "clear";
    objective();
  },

  update(dt: number) {
    if (!running) return;
    // the lamp: a real light when you're near, off when you're not
    const near = Math.hypot(player.pos.x - LOOKOUT.x, player.pos.z - LOOKOUT.z) < 30;
    const on = world.lookoutLamp > 0;
    lamp.intensity = near && on ? 2.2 + Math.sin(state.elapsed * 13) * 0.15 : 0;
    bulb.emissiveIntensity = on ? 2.2 : 0;
    // in the cabin the camera stays in the room with you, not out through the door
    const lx = player.pos.x - LOOKOUT.x;
    const lz = player.pos.z - LOOKOUT.z;
    const inCabin = up() && Math.abs(lx) < 1.75 && Math.abs(lz) < 1.75;
    player.camCap = inCabin ? 1.5 : climb ? 2.6 : Infinity;
    if (climb) {
      stepClimb(dt);
      return;
    }
    const d = Math.hypot(player.pos.x - LOOKOUT.x, player.pos.z - LOOKOUT.z);
    if (phase === "walk") {
      if (!walkSaid && d < 120 && d > 50 && !voice.busy) {
        walkSaid = true;
        void say(S.WATCH_WALK);
      }
      if (d < 14) {
        world.lookoutSignal = false;
        phase = "read";
        objective();
        if (!arriveSaid) void say(S.WATCH_ARRIVE);
        arriveSaid = true;
      }
    }
    if (phase === "read" && up() && !topSaid && !climb) {
      topSaid = true;
      void say(S.WATCH_TOP);
    }
    // while you're up there they gather under the light and look up
    if (ring.length && (phase === "ring" || (phase === "down" && up()))) {
      enemies.lure = { pos: base(), t: 1 };
    }
    if (phase === "down" && !up()) {
      phase = "clear";
      objective();
      if (save.flags.watchLamp === "on") {
        void say(S.WATCH_DOWN_LOUD);
        enemies.spawnAround(base(), 2, 16, 22, "runner");
      } else void say(S.WATCH_DOWN_QUIET);
    }
    if (phase === "clear") {
      const fighting = ring.some((e) => e.alive);
      const far = d > (save.flags.watchLamp === "on" ? 55 : 40);
      if ((!fighting && d > 18) || far) void end();
    }
    // the lamp put out: they wander off into the red trees and are gone
    if (save.flags.watchLamp === "out" && ring.length) {
      ringT += dt;
      const away = base().add(new THREE.Vector3(18, 0, 14));
      enemies.lure = { pos: away, t: 1 };
      if (ringT > 7) {
        for (const e of ring) if (e.alive) enemies.remove(e);
        ring = [];
      }
    }
  },
};

function objective() {
  const lines: Record<Phase, string> = {
    walk: "Go to the old watch post, east by the field station.",
    read: up() ? "Read the ledgers." : "Climb the watch post.",
    ring: "Decide about the lamp.",
    down: "Climb down.",
    clear: save.flags.watchLamp === "on" ? "Get clear of the watch post." : "Slip away from the watch post.",
    done: "Follow the white light.",
  };
  setObjective(OBJ, lines[phase]);
}

// ------------------------------------------------------------------ the ladder
function startClimb(dir: 1 | -1) {
  const foot = LADDER_FOOT();
  const top = LADDER_TOP();
  const rungs = local(WATCH_LADDER[0], 0, WATCH_LADDER[1] + 0.42);
  const from = dir > 0 ? foot : top;
  const to = dir > 0 ? top : foot;
  climb = { dir, t: 0, from, to };
  player.frozen = true;
  player.yaw = Math.PI; // face the rungs
  player.pos.set(rungs.x, from.y, rungs.z);
  sfx.gear(0.8);
}

function stepClimb(dt: number) {
  if (!climb) return;
  climb.t = Math.min(1, climb.t + dt / CLIMB);
  const rungs = local(WATCH_LADDER[0], 0, WATCH_LADDER[1] + 0.42);
  // hand over hand: up in pulls, not a glide
  const k = climb.t;
  const pull = k + Math.sin(k * Math.PI * 18) * 0.008;
  const bottom = climb.dir > 0 ? climb.from.y : climb.to.y;
  const topY = base().y + L;
  const y = climb.dir > 0 ? bottom + (topY - bottom) * pull : topY - (topY - bottom) * pull;
  player.pos.set(rungs.x, y, rungs.z);
  player.vy = 0;
  player.yaw = Math.PI;
  if (Math.floor(k * 18) !== Math.floor((k - dt / CLIMB) * 18)) sfx.footstep(1.2, true);
  if (climb.t >= 1) finishClimb();
}

function finishClimb() {
  if (!climb) return;
  const to = climb.to;
  const dir = climb.dir;
  climb = null;
  player.pos.set(to.x, 0, to.z);
  player.pos.y = dir > 0 ? base().y + L : bounds.groundAt(to.x, to.z);
  player.vy = 0;
  player.frozen = false;
  if (dir > 0) player.yaw = 0;
  objective();
}

// ------------------------------------------------------------------ the ledgers
async function readTyped() {
  busy = true;
  await openPage(TYPED);
  const first = !read.typed;
  read.typed = true;
  save.flags.watchTyped = true;
  persist();
  busy = false;
  if (first) await say(S.WATCH_READ_TYPED);
}

async function readPencil() {
  busy = true;
  await openPage(PENCIL_PAGE);
  const first = !read.pencil;
  read.pencil = true;
  save.flags.watchPencil = true;
  persist();
  busy = false;
  if (first) {
    trustAdd(1);
    await say(S.WATCH_READ_PENCIL);
  }
}

async function readLast() {
  busy = true;
  await openPage(LAST_PAGE);
  if (read.last) {
    busy = false;
    return;
  }
  read.last = true;
  save.flags.watchLast = true;
  persist();
  phase = "ring";
  objective();
  watch.checkpoint = LADDER_FOOT().add(new THREE.Vector3(2, 0, 3));
  await say(S.WATCH_READ_LAST);
  // the ring: they come out of the red trees and stand under the light
  ring = enemies.spawnAround(base(), 5, 15, 21, "hollow");
  ring.push(...enemies.spawnAround(base(), 1, 17, 21, "brute"));
  sfx.sting();
  await say(S.WATCH_RING);
  const pick = await choose("The lamp", "Put it out. Let him rest.", "Leave it burning. For the next one.");
  save.flags.watchLamp = pick === 0 ? "out" : "on";
  persist();
  if (pick === 0) {
    world.lookoutLamp = 0;
    ringT = 0;
    trustAdd(2);
    sfx.staticBurst();
    await say(S.WATCH_LAMP_OUT);
  } else {
    trustAdd(1);
    await say(S.WATCH_LAMP_ON);
  }
  phase = "down";
  busy = false;
  objective();
}

async function end() {
  if (phase === "done") return;
  phase = "done";
  objective();
  toast("The Watch · read to the end");
  reward("watch");
  await say(S.WATCH_END);
  watch.stop();
  watch.onEnd();
}

/** test hook */
export const _watch = {
  get phase() { return phase; },
  get busy() { return busy; },
  get climbing() { return !!climb; },
  get ring() { return ring; },
  read,
  LADDER_FOOT,
  LADDER_TOP,
  SHELF,
  PENCIL,
  DESK,
};
