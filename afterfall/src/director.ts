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
import * as THREE from "three";
import { enemies, type Interact, persist, player, say, sfx, state, toast, voice, world } from "./ctx";
import { caption, side } from "./scares";
import { save } from "./save";
import * as S from "./script";
import { stealth } from "./stealth";
import { heightAt } from "./world";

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

/** Per frame in story mode. */
export function directorUpdate(dt: number) {
  hidingUpdate(dt);
  radioUpdate(dt);
}
/** For testing. */
export const _director = { visits, get radio() { return radio; }, set radioCd(v: number) { radioCd = v; } };
