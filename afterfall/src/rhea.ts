// Rhea, between the scripted beats: a line when you come back to the fire,
// when you walk somewhere new, when you find a wristband. Each pool plays
// through before it repeats, with a long gap between lines and a cap per
// session, so she sounds attentive rather than chatty.
//
// Trust is hidden (save.flags.trust). It goes up when you listen to her and
// down when you follow a voice that isn't hers. High trust opens two
// optional conversations at the fire. It never changes the ending.
import { CAMP } from "./world";
import { cine, type Interact, persist, player, say, state, voice, world } from "./ctx";
import { save } from "./save";
import * as S from "./script";
import type { Line } from "./script";

const GAP = 150; // seconds between unprompted lines
const CAP = 8; // unprompted lines per session
let gap = 40;
let spoken = 0;
let queued: Line[] | null = null;
let queuedT = 0;
const used: Record<string, number[]> = {};

export const trust = () => Number(save.flags.trust ?? 0);
export function trustAdd(n: number) {
  save.flags.trust = String(Math.max(-5, Math.min(12, trust() + n)));
  persist();
}

/** Next unused line from a pool (cycles once all are used). */
function next(pool: string, lines: Line[][]): Line[] {
  const u = (used[pool] ??= []);
  if (u.length >= lines.length) u.length = 0;
  const free = lines.map((_, i) => i).filter((i) => !u.includes(i));
  const i = free[Math.floor(Math.random() * free.length)];
  u.push(i);
  return lines[i];
}

/** Say it when she can: not over a cutscene or someone else talking. */
function offer(lines: Line[], force = false) {
  if (!force && (spoken >= CAP || gap > 0)) return;
  queued = lines;
  queuedT = 20;
}

// ------------------------------------------------------------------ triggers
/** First time in a region (story mode). */
export function rheaRegion(id: string) {
  if (state.mode !== "story") return;
  const l = S.RHEA_REGION[id as keyof typeof S.RHEA_REGION];
  if (l) offer(l, true); // a new place always gets its line
}

/** A wristband in your hand. */
export function rheaWristband() {
  if (state.mode !== "story") return;
  offer(next("band", S.RHEA_BAND), true);
}

let away = 0;
let wasFar = false;
/** Per frame, in story mode. */
export function rheaUpdate(dt: number) {
  gap -= dt;
  // coming back to the fire after a long time out
  if (state.exited && world.campfire.lit) {
    const d = Math.hypot(player.pos.x - CAMP.x, player.pos.z - CAMP.z);
    if (d > 40) {
      away += dt;
      if (away > 60) wasFar = true;
    } else if (d < 5 && wasFar) {
      wasFar = false;
      away = 0;
      offer(next("fire", S.RHEA_FIRE));
    } else if (d <= 40) away = Math.max(0, away - dt * 0.5);
  }
  if (queued) {
    queuedT -= dt;
    if (queuedT <= 0) queued = null;
    else if (!voice.busy && !cine.active && !state.dead) {
      const l = queued;
      queued = null;
      spoken++;
      gap = GAP;
      void say(l);
    }
  }
}

// ------------------------------------------------------------------ trust talks
const heard = (k: string) => !!save.flags["rt:" + k];
export function rheaInteracts(): Interact[] {
  if (state.mode !== "story") return [];
  const tier = trust() >= 6 && !heard("2") ? "2" : trust() >= 3 && !heard("1") ? "1" : "";
  if (!tier) return [];
  return [
    {
      pos: () => CAMP,
      r: 3,
      label: "Ask Rhea something",
      when: () => world.campfire.lit && !voice.busy && !cine.active,
      run: () => {
        save.flags["rt:" + tier] = true;
        persist();
        voice.interrupt();
        void say(tier === "1" ? S.RHEA_TRUST_1 : S.RHEA_TRUST_2);
      },
    },
  ];
}

/** For testing. */
export const _rhea = {
  get queued() {
    return queued;
  },
  set gap(v: number) {
    gap = v;
  },
  get spoken() {
    return spoken;
  },
  /** Pretend you have been far from the fire a long time. */
  wentFar() {
    wasFar = true;
  },
};
