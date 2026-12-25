// INTERLUDE: THE LONG ROAD. One night between Teo's fire and the Basin.
// Meridian's survey road runs east out of the deep woods with three dead
// relay boxes on it. Crank one and it hums while it tunes; the hum carries,
// and the Hollow come to find the singing. Each box you wake clears Rhea's
// signal a little more. The last one still holds a tape.

import * as THREE from "three";
import { enemies, type Interact, persist, player, say, setObjective, sfx, state, toast, voice, world } from "./ctx";
import { choose } from "./choice";
import { reward } from "./economy";
import { trustAdd } from "./rhea";
import { save } from "./save";
import * as S from "./script";
import { heightAt } from "./world";

const OBJ = "INTERLUDE · THE LONG ROAD";
/** where the boxes stand, west to east along the old survey road */
export const RELAYS = [new THREE.Vector3(-84, 0, 116), new THREE.Vector3(-56, 0, 134), new THREE.Vector3(-38, 0, 152)];
/** how long a box takes to tune while you stand by it (seconds) */
const TUNE = 22;
/** how far from the box you can be while it tunes */
const NEAR = 9;
/** the radio's breakup before any box is awake, after one, after two */
const STATIC = [0.72, 0.42, 0.16, 0];

interface Relay {
  pos: THREE.Vector3;
  root: THREE.Group;
  lamp: THREE.MeshStandardMaterial;
  ring: THREE.Mesh;
  light: THREE.PointLight;
  tune: number;
  awake: boolean;
}

const relays: Relay[] = [];
let active = -1;
let waves = 0;
let walkSaid = 0;
let built = false;
let running = false;

function buildRelay(at: THREE.Vector3): Relay {
  const g = new THREE.Group();
  const y = heightAt(at.x, at.z);
  g.position.set(at.x, y, at.z);
  const metal = new THREE.MeshStandardMaterial({ color: 0x4a4f4a, roughness: 0.75, metalness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c1e1d, roughness: 0.8 });
  // a tripod of scaffold pipe
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.6, 6), metal);
    leg.position.set(Math.sin(a) * 0.32, 0.74, Math.cos(a) * 0.32);
    leg.rotation.set(Math.cos(a) * 0.22, 0, -Math.sin(a) * 0.22);
    g.add(leg);
  }
  // the box itself, Meridian grey with a stencilled panel and a crank
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.48, 0.38), new THREE.MeshStandardMaterial({ color: 0x6b6f66, roughness: 0.6, metalness: 0.25 }));
  box.position.y = 1.55;
  g.add(box);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.18), new THREE.MeshStandardMaterial({ color: 0xc9c2a8, roughness: 0.9 }));
  panel.position.set(0, 1.6, 0.191);
  g.add(panel);
  const crank = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 6, 12), dark);
  crank.position.set(0.32, 1.5, 0);
  crank.rotation.y = Math.PI / 2;
  g.add(crank);
  // a mast with two crossbars
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 2.2, 5), dark);
  mast.position.y = 2.9;
  g.add(mast);
  for (const h of [3.3, 3.75]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.7, 4), dark);
    bar.position.y = h;
    bar.rotation.z = Math.PI / 2;
    g.add(bar);
  }
  // the status lamp: dead grey, then a slow amber pulse, then steady green
  const lamp = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0x000000, emissiveIntensity: 0 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), lamp);
  bulb.position.set(-0.2, 1.84, 0.1);
  g.add(bulb);
  // the area you have to hold, drawn on the ground while it tunes
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(NEAR - 0.25, NEAR, 48),
    new THREE.MeshBasicMaterial({ color: 0xe8b060, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  g.add(ring);
  const light = new THREE.PointLight(0xffb060, 0, 9, 2);
  light.position.set(-0.2, 1.9, 0.3);
  g.add(light);
  g.visible = false;
  world.scene.add(g);
  return { pos: new THREE.Vector3(at.x, y, at.z), root: g, lamp, ring, light, tune: 0, awake: false };
}

export const road = {
  /** called when the last box is awake and the tape is dealt with */
  onEnd: () => {},
  /** the checkpoint to wake at: the last box you woke, or the gate */
  checkpoint: null as THREE.Vector3 | null,

  build() {
    if (built) return;
    built = true;
    for (const p of RELAYS) relays.push(buildRelay(p));
  },

  /** Out of the settlement and into the dark. */
  async start(resumed = false) {
    road.build();
    running = true;
    active = -1;
    walkSaid = 0;
    const done = Number(save.flags.roadRelays ?? 0);
    relays.forEach((r, i) => {
      r.root.visible = true;
      r.awake = i < done;
      r.tune = r.awake ? 1 : 0;
      r.ring.visible = false;
      paint(r);
    });
    walkSaid = done;
    voice.static = Math.max(0, STATIC[done] - (save.flags.villagePower === "on" ? 0.18 : 0));
    road.checkpoint = done > 0 ? relays[done - 1].pos.clone().add(new THREE.Vector3(-3, 0, -3)) : null;
    world.setMood("deep", undefined, resumed ? 1 : 0.03);
    sfx.ambienceTo(0.1, 4);
    objective();
    if (!resumed && done === 0) {
      await say(S.ROAD_OPEN);
      // what you did in Lowmere carries out here
      if (save.flags.villagePower === "on") await say(S.ROAD_LOWMERE_ON);
      else if (save.flags.villagePower === "off") await say(S.ROAD_LOWMERE_OFF);
    }
  },

  stop() {
    running = false;
    active = -1;
    voice.static = 0;
    for (const r of relays) {
      r.ring.visible = false;
      r.light.intensity = r.awake ? 0.6 : 0;
    }
  },

  target(): THREE.Vector3 | null {
    if (active >= 0) return null;
    const next = relays.find((r) => !r.awake);
    return next ? next.pos : null;
  },

  interacts(): Interact[] {
    if (!running) return [];
    return relays.map((r, i) => ({
      pos: () => r.pos,
      r: 2.6,
      label: "Crank the relay",
      when: () => running && active === -1 && !r.awake && relays.slice(0, i).every((p) => p.awake),
      run: () => {
        active = i;
        waves = 0;
        r.tune = 0.01;
        r.ring.visible = true;
        sfx.charge();
        if (i === 0) void say(S.ROAD_RELAY_FOUND);
        setObjective(OBJ, "Stay by the relay while it tunes.");
      },
    }));
  },

  /** You fell. A box that was halfway through tuning goes quiet again. */
  onDeath() {
    if (active < 0) return;
    const r = relays[active];
    r.tune = 0;
    r.ring.visible = false;
    paint(r);
    active = -1;
    objective();
  },

  update(dt: number) {
    if (!running) return;
    const t = state.elapsed;
    for (const r of relays) {
      if (!r.root.visible) continue;
      const tuning = relays[active] === r;
      // amber while it tunes (faster as it gets closer), green once it's awake
      if (tuning) {
        const k = 0.5 + 0.5 * Math.sin(t * (3 + r.tune * 9));
        r.lamp.emissiveIntensity = 0.6 + k * 2.4;
        r.light.intensity = 0.4 + k * 1.2;
        (r.ring.material as THREE.MeshBasicMaterial).opacity = 0.18 + 0.3 * r.tune;
        r.ring.rotation.z += dt * (0.3 + r.tune);
      } else if (r.awake) r.lamp.emissiveIntensity = 1.6 + Math.sin(t * 1.4) * 0.25;
    }
    // somewhere between the boxes, Rhea talks you along the road
    const done = relays.filter((r) => r.awake).length;
    if (active < 0 && walkSaid < done && done < 3 && !voice.busy) {
      const from = relays[done - 1].pos;
      if (Math.hypot(player.pos.x - from.x, player.pos.z - from.z) > 12) {
        walkSaid = done;
        void say(done === 1 ? S.ROAD_WALK_1 : S.ROAD_WALK_2);
      }
    }
    if (active < 0) return;
    const r = relays[active];
    const inside = Math.hypot(r.pos.x - player.pos.x, r.pos.z - player.pos.z) < NEAR;
    if (inside) r.tune = Math.min(1, r.tune + dt / TUNE);
    // the hum carries: whatever's out there walks to the box, not to you
    enemies.lure = { pos: r.pos.clone(), t: 1.5 };
    // set by hand rather than setObjective: this ticks every frame
    const obj = document.getElementById("objective");
    if (obj) obj.textContent = inside ? `Tuning relay ${active + 1}/3… ${Math.round(r.tune * 100)}%` : "Get back to the relay!";
    if (r.tune > 0.15 && waves === 0) {
      waves = 1;
      void say(S.ROAD_HUM);
      // Lowmere's lights draw one more out of the dark; a dark west, one fewer
      const lowmere = save.flags.villagePower === "on" ? 1 : save.flags.villagePower === "off" ? -1 : 0;
      enemies.spawnAround(r.pos, Math.max(1, 2 + active + lowmere), 16, 22, "hollow");
    }
    if (r.tune > 0.55 && waves === 1) {
      waves = 2;
      if (active === 0) enemies.spawnAround(r.pos, 1, 18, 22, "runner");
      if (active === 1) {
        enemies.spawnAround(r.pos, 2, 18, 22, "runner");
        enemies.spawnAround(r.pos, 1, 16, 20, "shaman");
      }
      if (active === 2) {
        enemies.spawnAround(r.pos, 1, 16, 20, "brute");
        enemies.spawnAround(r.pos, 2, 18, 22, "hollow");
      }
    }
    if (r.tune >= 1) void woke(active);
  },
};

function paint(r: Relay) {
  r.lamp.color.set(r.awake ? 0x60ff90 : 0x222222);
  r.lamp.emissive.set(r.awake ? 0x30ff70 : 0xffa040);
  r.lamp.emissiveIntensity = r.awake ? 1.6 : 0;
  r.light.color.set(r.awake ? 0x70ffa0 : 0xffb060);
  r.light.intensity = r.awake ? 0.6 : 0;
}

function objective() {
  const done = relays.filter((r) => r.awake).length;
  setObjective(OBJ, done < 3 ? `Wake the relays on the survey road (${done}/3).` : "Follow the white light.");
}

async function woke(i: number) {
  const r = relays[i];
  r.awake = true;
  r.ring.visible = false;
  active = -1;
  paint(r);
  sfx.staticBurst();
  sfx.sting();
  const done = i + 1;
  save.flags.roadRelays = String(done);
  persist();
  voice.static = Math.max(0, STATIC[done] - (save.flags.villagePower === "on" ? 0.18 : 0));
  road.checkpoint = r.pos.clone().add(new THREE.Vector3(-3, 0, -3));
  toast(`Relay ${done}/3 awake`);
  objective();
  if (done === 1) await say(S.ROAD_RELAY_1);
  if (done === 2) await say(S.ROAD_RELAY_2);
  if (done < 3) return;
  // the last box still holds Meridian's intake tape
  await say(S.ROAD_RELAY_3);
  const pick = await choose("Noah's tape", "Play it for her.", "Keep it. Give it to her when she's out.");
  save.flags.roadTape = pick === 0 ? "played" : "kept";
  trustAdd(pick === 0 ? 2 : 1);
  persist();
  await say(pick === 0 ? S.ROAD_TAPE_PLAYED : S.ROAD_TAPE_KEPT);
  reward("road");
  await say(S.ROAD_END);
  road.stop();
  road.onEnd();
}

/** test hook */
export const _road = { relays, get active() { return active; }, tuneAll: () => { if (active >= 0) relays[active].tune = 0.999; } };
