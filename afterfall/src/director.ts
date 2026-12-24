// Two things the blueprint asks the horror director for, beyond threats.ts:
//
//   A HIDING PLACE THEY LEARN   hide in the same brush while a patrol passes,
//                               and on the third time the next patrol comes
//                               to check it. You get a warning you can read
//                               (a caption, their broken speech) before they
//                               arrive, so it's a reason to move, not a trap.
//   A RADIO IN THE WRONG PLACE  once a save, Rhea's voice comes out of the
//                               trees instead of your ear: an old handset,
//                               still playing something she said to you on a
//                               loop you don't remember.
//   BROKEN SPEECH               when one Hollow spots you and wakes the rest
//                               near it, you hear it call them.
//   THE WATCHER AT THE WATCH    from far off there's someone standing by the
//                               Watch, looking your way. Get close: nobody.
//   YOUR OWN ECHO               in the Rift Basin a glassy copy of you walks
//                               your path three seconds behind.
import * as THREE from "three";
import { enemies, type Interact, persist, player, say, sfx, state, toast, voice, world } from "./ctx";
import { caption, side } from "./scares";
import { save } from "./save";
import * as S from "./script";
import { stealth } from "./stealth";
import { heightAt, STATION } from "./world";
import { buildObserver, remnantOf } from "./bodies";
import { buildPlayerModel, DEFAULT_LOOK } from "./models";
import { Person, untrack } from "./people";
import { regionAt } from "./regions";
import type { Enemy } from "./enemies";

// ---------------------------------------------------------------- the hiding place
const CELL = 6;
const visits = new Map<string, number>();
let hidingIn = "";
let watched = false; // a patrol came near while you were in it
let warnCd = 0;
const key = (x: number, z: number) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`;

function nearPatrol(r: number) {
  return enemies.list.some((e) => e.alive && e.unaware && Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z) < r);
}

function hidingUpdate(dt: number) {
  warnCd -= dt;
  const hid = enemies.stealth.hidden > 0.5;
  const k = key(player.pos.x, player.pos.z);
  if (hid) {
    if (hidingIn !== k) {
      hidingIn = k;
      watched = false;
    }
    if (!watched && nearPatrol(22)) watched = true;
  } else if (hidingIn) {
    // you left the brush: if they passed while you were in it, it counts
    if (watched) visits.set(hidingIn, (visits.get(hidingIn) ?? 0) + 1);
    hidingIn = "";
    watched = false;
  }
  // the third time, the next patrol comes to look
  if (hid && (visits.get(k) ?? 0) >= 2 && warnCd <= 0) {
    const scout = enemies.list.find((e) => e.alive && e.unaware && Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z) < 40);
    if (scout) {
      warnCd = 50;
      visits.set(k, 0);
      enemies.lure = { pos: player.pos.clone(), t: 14 };
      voice.interrupt();
      void say(S.HOLLOW_CHECKING);
      caption(`they know this brush. They're coming to check it, ${side(scout.pos)}`, 5);
      toast("They've learned this hiding place. Move.", 3400);
    }
  }
}

// ---------------------------------------------------------------- the radio in the trees
let radio: { g: THREE.Group; t: number; played: boolean } | null = null;
let radioCd = 90;
function radioUpdate(dt: number) {
  if (save.flags.radioFound || state.mode !== "story" || !state.exited) return;
  if (!radio) {
    radioCd -= dt;
    if (radioCd > 0 || voice.busy || stealth.stage === "" || enemies.aliveCount > 0) return;
    radioCd = 60;
    // somewhere behind and to one side, in the trees
    const a = player.yaw + Math.PI + (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.6);
    const x = player.pos.x + Math.sin(a) * 18;
    const z = player.pos.z + Math.cos(a) * 18;
    if (world.colliders.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 1)) return;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.22, 0.05), new THREE.MeshStandardMaterial({ color: 0x2a2c2a, roughness: 0.7 }));
    body.position.y = 0.04;
    body.rotation.z = Math.PI / 2;
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 4), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    ant.position.set(0.14, 0.05, 0);
    ant.rotation.z = Math.PI / 2;
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff3a2a }));
    led.position.set(-0.05, 0.07, 0.02);
    g.add(body, ant, led);
    g.position.set(x, heightAt(x, z), z);
    world.scene.add(g);
    radio = { g, t: 0, played: false };
    // the tell: her voice, from the wrong side
    sfx.from(g.position, () => sfx.signal(0.06, 1.2));
    void voice.say(S.RADIO_ODD);
    caption(`Rhea's voice, from a radio in the trees ${side(g.position)}`, 5);
    return;
  }
  radio.t += dt;
  if (radio.t % 4 < dt) sfx.from(radio.g.position, () => sfx.signal(0.03, 1.4));
}
export function directorInteracts(): Interact[] {
  if (!radio) return [];
  return [
    {
      pos: () => radio!.g.position,
      r: 2,
      label: "Pick up the radio",
      when: () => !!radio && !radio.played,
      run: async () => {
        if (!radio) return;
        radio.played = true;
        save.flags.radioFound = true;
        persist();
        sfx.click();
        voice.interrupt();
        await say(S.OLD_HANDSET(save.loops));
        world.scene.remove(radio.g);
        radio = null;
      },
    },
  ];
}

// ---------------------------------------------------------------- broken speech
let callCd = 0;
/** A Hollow has spotted you (enemies.onAlert). If it has friends nearby, it calls them. */
export function alertSpeech(e: Enemy) {
  if (callCd > performance.now() || (e.kind !== "hollow" && e.kind !== "runner")) return;
  const friends = enemies.list.filter((o) => o !== e && o.alive && Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < 14).length;
  if (!friends) return;
  callCd = performance.now() + 25000;
  const line = S.HOLLOW_CALLS[Math.floor(Math.random() * S.HOLLOW_CALLS.length)];
  if (!voice.busy) void voice.say(line);
  caption(`a Hollow calling the others, ${side(e.pos)}`, 3);
}

// ---------------------------------------------------------------- the watcher at the Watch
let watcher: Person | null = null;
let watcherGone = false;
const WATCHER_AT = () => new THREE.Vector3(STATION.x - 6, heightAt(STATION.x - 6, STATION.z - 8), STATION.z - 8);
function watcherUpdate() {
  const d = Math.hypot(player.pos.x - STATION.x, player.pos.z - STATION.z);
  const want = state.mode === "story" && state.exited && !watcherGone && d > 55 && d < 160;
  if (want && !watcher) {
    watcher = buildObserver();
    watcher.root.position.copy(WATCHER_AT());
    watcher.setBase("idle", 0.3);
    world.scene.add(watcher.root);
  }
  if (watcher) {
    // it always faces you
    watcher.root.rotation.y = Math.atan2(player.pos.x - watcher.root.position.x, player.pos.z - watcher.root.position.z);
    if (d < 55) {
      // you came to look: there's nobody
      world.scene.remove(watcher.root);
      untrack(watcher);
      watcher = null;
      watcherGone = true;
      caption("nobody at the Watch. Fresh footprints, going nowhere", 4);
    } else if (!want) {
      world.scene.remove(watcher.root);
      untrack(watcher);
      watcher = null;
    }
  }
  // it comes back another time
  if (watcherGone && d > 170) watcherGone = false;
}

// ---------------------------------------------------------------- your own echo in the Basin
const DELAY = 3;
const trail: [number, number, number, number][] = []; // x, z, yaw, time
let ghost: Person | null = null;
let clock = 0;
function basinEchoUpdate(dt: number) {
  clock += dt;
  const inBasin = state.mode === "story" && regionAt(player.pos.x, player.pos.z)?.id === "basin";
  if (!inBasin) {
    if (ghost) {
      world.scene.remove(ghost.root);
      untrack(ghost);
      ghost = null;
    }
    trail.length = 0;
    return;
  }
  trail.push([player.pos.x, player.pos.z, player.facing ?? player.yaw, clock]);
  while (trail.length > 2 && clock - trail[1][3] > DELAY) trail.shift();
  if (clock - trail[0][3] < DELAY - 0.1) return; // not three seconds of you yet
  if (!ghost) {
    ghost = remnantOf(buildPlayerModel(save.look ?? DEFAULT_LOOK) as Person);
    world.scene.add(ghost.root);
  }
  const [x, z, yaw] = trail[0];
  const [nx, nz] = trail[1] ?? trail[0];
  const sp = Math.hypot(nx - x, nz - z) / Math.max(dt, 1e-3);
  ghost.root.position.set(x, heightAt(x, z), z);
  ghost.root.rotation.y = yaw;
  ghost.setBase(sp < 0.4 ? "idle" : sp < 4 ? "walk" : "jog", 1, 0.3);
}

/** Per frame in story mode. */
export function directorUpdate(dt: number) {
  hidingUpdate(dt);
  radioUpdate(dt);
  watcherUpdate();
  basinEchoUpdate(dt);
}
/** For testing. */
export const _director = {
  get watcher() {
    return watcher;
  },
  get ghost() {
    return ghost;
  },
  visits, get radio() { return radio; }, set radioCd(v: number) { radioCd = v; } };
