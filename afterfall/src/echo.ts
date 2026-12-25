// Echoes: ghostly recordings of subjects who fell before you.

import * as THREE from "three";
import { $, cine, type Interact, persist, player, say, sfx, state, toast, voice, wait, world } from "./ctx";
import { CAMP, heightAt } from "./world";
import { buildHumanoid } from "./models";
import { save } from "./save";
import { ECHO_FIRST_FIND, ECHO_FRAGMENTS, ECHOES, PAST, VIGNETTE_LEFT, VIGNETTE_NOTICE, VIGNETTE_SIT } from "./script";
import type { Ghost } from "./world";

export function spawnEcho(id: number, x: number, z: number) {
  const h = buildHumanoid({ cloth: 0xffffff, skin: 0xffffff, pants: 0xffffff, hair: 0xffffff });
  return world.spawnGhost(id, x, z, h.root);
}

export function echoProgress() {
  return `${save.echoes.length}/${ECHOES.length}`;
}

/** Ids that can still appear. #12 (your own voice) waits for the other eleven. */
export function unfoundEchoes() {
  return ECHOES.map((e) => e.id).filter((id) => !save.echoes.includes(id) && (id !== 11 || save.echoes.length >= 11));
}

/** An Echo: the picture slips, one sentence surfaces, a voice, then nothing.
 *  Not a cutscene. You keep walking. */
export async function listenEcho(g: Ghost) {
  world.removeGhost(g);
  sfx.ghost();
  const first = save.echoes.length === 0;
  const isNew = !save.echoes.includes(g.echoId);
  if (isNew) {
    save.echoes.push(g.echoId);
    persist();
  }
  const echo = ECHOES[g.echoId];
  $("echo-count").textContent = echoProgress();
  document.body.classList.remove("echoing");
  void document.body.offsetWidth;
  document.body.classList.add("echoing");
  window.setTimeout(() => document.body.classList.remove("echoing"), 1700);
  const frag = $("fragment");
  frag.innerHTML = `${ECHO_FRAGMENTS[g.echoId] ?? ""}<small>Patient ${echo.patient} · ${echoProgress()}</small>`;
  frag.classList.add("show");
  window.setTimeout(() => frag.classList.remove("show"), 4200);
  voice.interrupt();
  await wait(1400);
  if (first) await say(ECHO_FIRST_FIND);
  await say(echo.lines);
  // and every voice shakes one of your own memories loose
  const past = isNew ? PAST[save.echoes.length - 1] : undefined;
  if (past) {
    await wait(1600);
    await say(past);
  }
}

/** Hear a found Echo again (from the case). */
export async function replayEcho(id: number) {
  const echo = ECHOES[id];
  if (!echo || !save.echoes.includes(id)) return;
  sfx.ghost();
  document.body.classList.remove("echoing");
  void document.body.offsetWidth;
  document.body.classList.add("echoing");
  window.setTimeout(() => document.body.classList.remove("echoing"), 1700);
  const frag = $("fragment");
  frag.innerHTML = `${ECHO_FRAGMENTS[id] ?? ""}<small>Patient ${echo.patient} · replayed</small>`;
  frag.classList.add("show");
  window.setTimeout(() => frag.classList.remove("show"), 4200);
  voice.interrupt();
  await wait(900);
  await say(echo.lines);
}

// ------------------------------------------------------------------ the Echo at the fire
// Once you've found three Echoes, the first patient is sitting at your fire
// when you come back to it. She turns her head when you get close. Sit with
// her and she talks; walk away, or let her go, and she fades. Once per save.
let v: { root: THREE.Group; h: ReturnType<typeof buildHumanoid>; phase: "wait" | "noticed" | "sitting" | "fading"; t: number } | null = null;
// on the side of the fire nothing gets built on
const SEAT = () => new THREE.Vector3(CAMP.x - 1.9, heightAt(CAMP.x - 1.9, CAMP.z - 2.4), CAMP.z - 2.4);
function vignetteSpawn() {
  const h = buildHumanoid({ cloth: 0xffffff, skin: 0xffffff, pants: 0xffffff, hair: 0xffffff });
  const mat = new THREE.MeshBasicMaterial({ color: 0xbfe9f2, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  h.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.material = mat;
      m.castShadow = false;
    }
  });
  // sitting on the log, facing the fire
  h.legL.rotation.x = h.legR.rotation.x = -1.45;
  h.body.position.y = 0.5;
  const p = SEAT();
  h.root.position.copy(p);
  h.root.rotation.y = Math.atan2(CAMP.x - p.x, CAMP.z - p.z);
  world.scene.add(h.root);
  v = { root: h.root, h, phase: "wait", t: 0 };
}
function vignetteEnd(lines: typeof VIGNETTE_LEFT | null) {
  if (!v || v.phase === "fading") return;
  v.phase = "fading";
  v.t = 0;
  save.flags.vignette = true;
  persist();
  if (lines) void say(lines);
}
const opacity = (k: number) => {
  v?.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) (m.material as THREE.MeshBasicMaterial).opacity = k;
  });
};
/** Per frame in story mode. */
export function vignetteUpdate(dt: number) {
  if (!v) {
    if (save.flags.vignette || state.mode !== "story" || !state.exited || save.echoes.length < 3) return;
    if (!world.campfire.lit || cine.active) return;
    const d = Math.hypot(player.pos.x - CAMP.x, player.pos.z - CAMP.z);
    if (d > 22 && d < 60) vignetteSpawn(); // appear while you're away, never in view of you arriving at it
    return;
  }
  v.t += dt;
  const d = Math.hypot(player.pos.x - v.root.position.x, player.pos.z - v.root.position.z);
  if (v.phase === "wait") {
    opacity(Math.min(0.6, v.t * 0.25));
    if (d < 7) {
      v.phase = "noticed";
      v.t = 0;
      sfx.ghost();
      void say(VIGNETTE_NOTICE);
    }
  } else if (v.phase === "noticed" || v.phase === "sitting") {
    // her head follows you
    const want = Math.atan2(player.pos.x - v.root.position.x, player.pos.z - v.root.position.z) - v.root.rotation.y;
    const a = Math.atan2(Math.sin(want), Math.cos(want));
    v.h.head.rotation.y += (Math.max(-1.1, Math.min(1.1, a)) - v.h.head.rotation.y) * Math.min(1, dt * 3);
    if (d > 16) vignetteEnd(v.phase === "noticed" ? VIGNETTE_LEFT : null);
  } else {
    opacity(Math.max(0, 0.6 - v.t * 0.4));
    if (v.t > 1.5) {
      world.scene.remove(v.root);
      v = null;
    }
  }
}
export function vignetteInteracts(): Interact[] {
  if (!v || v.phase === "fading") return [];
  return [
    {
      pos: () => v!.root.position,
      r: 3,
      label: () => (v?.phase === "sitting" ? "Let her go" : "Sit with her"),
      when: () => v?.phase === "noticed" || v?.phase === "sitting",
      run: async () => {
        if (!v) return;
        if (v.phase === "sitting") {
          // skip: she understands
          voice.interrupt();
          toast("You let the memory go.", 2200);
          vignetteEnd(null);
          return;
        }
        v.phase = "sitting";
        voice.interrupt();
        await say(VIGNETTE_SIT);
        vignetteEnd(null);
      },
    },
  ];
}
export const _vignette = () => v?.phase ?? null;
