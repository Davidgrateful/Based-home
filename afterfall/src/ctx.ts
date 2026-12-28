// Shared game context: renderer, world, actors, HUD helpers and run state.
// Modes (story.ts, night.ts) and the main loop all import from here.

import { glyph } from "./controls";
import * as THREE from "three";
import "./texbudget"; // phones: texture budget, before anything loads
import { Sfx } from "./audio";
import { Cine } from "./cinematic";
import { Farlands } from "./farlands";
import { EnemyManager } from "./enemies";
import { FX } from "./fx";
import { Input, Player } from "./player";
import { initMoodEnv } from "./ibl";
import { makePost } from "./post";
import { persist, save } from "./save";
export { persist };
import type { Line } from "./script";
import { Q_HIGH, Q_LOW } from "./quality";
import { TokenLink } from "./token";
import { Voice } from "./voice";
import { AMBULANCE, BASIN_C, BASIN_R, glowTexture, heightAt, World, WORLD_RADIUS } from "./world";
import { pushOut, solidTop } from "./solids";
import { OuterWorld } from "./tiles";
import { Highway } from "./highway";
import { BASIN_GATE, HALF, Z0 } from "./open";

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const params = new URLSearchParams(location.search);
/** Phones and tablets: touch controls, no pointer lock, mobile quality. */
export const TOUCH = params.has("touch") || matchMedia("(pointer: coarse)").matches;
if (TOUCH) document.body.classList.add("touch");
// `?low` = no shadows/bloom, lower resolution. Default on touch devices (`?high` overrides).
export const LOW = Q_LOW;
export const HIGH = Q_HIGH;

export const canvas = $<HTMLCanvasElement>("game");
// MSAA on everything: on phones' tile-based GPUs it costs little, and without it
// every edge crawls (which reads as "blurry" once the frame is upscaled too)
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
const DPR = devicePixelRatio || 1;
/**
 * Render resolution, as a multiple of CSS pixels. Phone screens are 2-3x, so the old
 * cap of 1.25 stretched every frame about 2x and softened it; phones now start at up
 * to 2x and only step down if the frame rate needs it. A desktop on LOW renders at
 * full size (it used to render at 75% and upscale).
 */
const MAX_PR = TOUCH ? Math.min(DPR, 2) : LOW ? Math.min(DPR, 1.25) : Math.min(DPR, HIGH ? 2 : 1.75);
// phones start at 1.5x and earn 2x only with frames to spare: starting at 2x on a
// mid-range phone (4x the pixels of 1x) held a recorded play-through at 14-18 fps
const START_PR = TOUCH ? Math.min(MAX_PR, 1.5) : MAX_PR;
const MIN_PR = Math.min(MAX_PR, TOUCH ? 0.75 : 0.85);
renderer.setPixelRatio(START_PR);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !LOW;
renderer.shadowMap.type = THREE.PCFShadowMap;
// `?tm=agx|neutral|aces` picks the tone mapper (for comparing them)
const TM = new URLSearchParams(location.search).get("tm");
// Khronos PBR Neutral by default: compared side by side on the night campfire,
// ACES skewed the flames to a white blob and AgX flattened the night; Neutral
// kept both the dark and the fire's colour, and it keeps PBR base colours true
renderer.toneMapping = TM === "agx" ? THREE.AgXToneMapping : TM === "aces" ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.25;

export const scene = new THREE.Scene();
// image-based light painted from the mood (see ibl.ts)
scene.environment = initMoodEnv(renderer);
export const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.05, 1400);
export const post = makePost(renderer, scene, camera, LOW);
/**
 * Dynamic resolution, phones and computers: on a smoothed frame time, step the pixel
 * ratio down when frames run slow for a couple of seconds and back up when there's
 * headroom. "Headroom" is under 1/52 s, so a 60 Hz screen (16.7 ms a frame, vsync)
 * can climb back; the old test was 1/70 s, which a 60 Hz screen never reaches, so
 * one slow moment left the game blurry for good. A step that has to be undone soon
 * after going up sets a ceiling, so it doesn't see-saw.
 */
let prNow = START_PR, ceil = MAX_PR, ema = 1 / 60, slow = 0, fast = 0, sinceUp = 99;
export function adaptResolution(dt: number) {
  if (dt <= 0 || dt > 0.25) return; // a hitch or a background tab, not a trend
  ema += (dt - ema) * 0.08;
  sinceUp += dt;
  if (ema > 1 / 38) { slow += dt; fast = 0; } else if (ema < 1 / 52) { fast += dt; slow = 0; } else { slow = fast = 0; }
  let want = prNow;
  // well under 30 fps: a bigger step, sooner (it was 2 s per quarter step, so a
  // phone at 15 fps spent most of a minute getting down to a playable size)
  const bad = ema > 1 / 26;
  if (slow > (bad ? 1 : 2)) {
    want = Math.max(MIN_PR, prNow - (bad ? 0.5 : 0.25));
    if (sinceUp < 10) ceil = Math.max(MIN_PR, prNow - 0.25); // that step up was too far
  } else if (fast > 4) want = Math.min(ceil, prNow + 0.25);
  if (want !== prNow) {
    if (want > prNow) sinceUp = 0;
    prNow = want;
    slow = fast = 0;
    renderer.setPixelRatio(prNow);
    renderer.setSize(innerWidth, innerHeight);
    post.setSize(innerWidth, innerHeight);
  }
}
addEventListener("resize", () => {
  renderer.setSize(innerWidth, innerHeight);
  post.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

export const world = new World(scene);
export const input = new Input(canvas);
input.touch = TOUCH;

export const player = new Player(scene);
player.touchCam = TOUCH;
player.cameraBlockers = world.cameraBlockers;
/** A point in the ambulance's own frame (it can be driven off its scar now). */
const _al = { x: 0, z: 0, y: 0 };
export function ambLocal(x: number, z: number, y = 0) {
  const a = world.ambulance;
  const dx = x - a.position.x;
  const dz = z - a.position.z;
  const c = Math.cos(a.rotation.y);
  const s = Math.sin(a.rotation.y);
  _al.x = dx * c - dz * s;
  _al.z = dx * s + dz * c;
  _al.y = y - a.position.y;
  return _al;
}
/** ...and back out to the world */
export function ambWorld(lx: number, lz: number) {
  const a = world.ambulance;
  const c = Math.cos(a.rotation.y);
  const s = Math.sin(a.rotation.y);
  return { x: a.position.x + lx * c + lz * s, z: a.position.z - lx * s + lz * c };
}
player.camAvoid = (p) => {
  const l = ambLocal(p.x, p.z, p.y);
  return l.x > AMBULANCE.minX - 0.2 && l.x < AMBULANCE.maxX + 0.2 && l.z > AMBULANCE.minZ - 0.2 && l.z < AMBULANCE.maxZ + 0.35 && l.y < 3.1;
};
export const enemies = new EnemyManager(scene, world.colliders);
/** the open world around the valley: streamed ground and woods */
export const outer = new OuterWorld(scene, world.groundMat, world.forest);
enemies.extraColliders = outer.near;
/** the Evacuation Road, across the south */
export const highway = new Highway(scene, glowTexture);
export const voice = new Voice();
export const sfx = new Sfx();
voice.audioCtx = () => sfx.ctx; // recorded lines play through the game's audio
export const token = new TokenLink();
export const fx = new FX(scene);
export const cine = new Cine(voice);
/** The settlement, the Basin and the Choir (built once, woken by the story). */
export const farlands = new Farlands(scene, world, save.look);
farlands.setLive(!!save.flags.settlementFound);
world.basinOpen = !!save.flags.basinOpen;

export const state = {
  mode: "title" as "title" | "story" | "night",
  exited: false,
  runShards: 0,
  elapsed: 0,
  runStart: 0,
  paused: false,
  dead: false,
  hitStop: 0,
  remoteSwing: false, // a co-op guest's swing being resolved on the host
  slowMo: 1,
};

// ------------------------------------------------------------------ bounds
const AMB_IN = { minX: -0.15, maxX: 0.6, minZ: -2.9, maxZ: 2.95 };
export const bounds = {
  /** A low obstacle (log, stump) just ahead of `p` along `dir`, if there is one. */
  lowAhead(p: THREE.Vector3, dirX: number, dirZ: number) {
    if (!state.exited) return null;
    for (const c of world.colliders) {
      if (c.h === undefined) continue;
      const dx = c.x - p.x;
      const dz = c.z - p.z;
      const along = dx * dirX + dz * dirZ;
      if (along < 0.2 || along > c.r + 1.1) continue;
      if (Math.abs(dx * dirZ - dz * dirX) > c.r + 0.25) continue;
      return c;
    }
    return null;
  },
  /** What you stand on at (x, z): the terrain, or a floor / deck / wreck
   *  under you that's no more than a step above `feet` (default: the terrain,
   *  so low floors count and roofs don't). */
  groundAt(x: number, z: number, feet?: number) {
    const l = ambLocal(x, z);
    if (l.x > AMBULANCE.minX && l.x < AMBULANCE.maxX && l.z > AMBULANCE.minZ && l.z < AMBULANCE.maxZ) return world.ambulance.position.y + 0.36;
    const t = heightAt(x, z);
    return Math.max(t, solidTop(x, z, feet ?? t));
  },
  constrain(p: THREE.Vector3, r: number) {
    if (!state.exited) {
      const doorway = world.doorsOpen > 0.6;
      if (p.z > AMB_IN.maxZ && doorway) p.x = THREE.MathUtils.clamp(p.x, -1.0, 1.0);
      else p.x = THREE.MathUtils.clamp(p.x, AMB_IN.minX, AMB_IN.maxX);
      p.z = THREE.MathUtils.clamp(p.z, AMB_IN.minZ, doorway ? 8 : AMB_IN.maxZ);
      return;
    }
    pushOut(p, r * 0.72, p.y);
    const lift = p.y - heightAt(p.x, p.z);
    for (const c of world.colliders) {
      if (c.h !== undefined && lift > c.h * 0.6) continue; // up and over it
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const d = Math.hypot(dx, dz);
      const min = c.r + r;
      if (d < min && d > 1e-4) {
        p.x = c.x + (dx / d) * min;
        p.z = c.z + (dz / d) * min;
      }
    }
    const b = { minX: AMBULANCE.minX - r, maxX: AMBULANCE.maxX + r, minZ: AMBULANCE.minZ - 2.1 - r, maxZ: AMBULANCE.maxZ + r };
    const al = ambLocal(p.x, p.z, p.y);
    // (riding in it, you're inside the box: no push)
    if (!player.inVehicle && al.y < 3.2 && al.x > b.minX && al.x < b.maxX && al.z > b.minZ && al.z < b.maxZ) {
      let { x, z } = al;
      const pen = [x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z];
      const i = pen.indexOf(Math.min(...pen));
      if (i === 0) x = b.minX;
      else if (i === 1) x = b.maxX;
      else if (i === 2) z = b.minZ;
      else z = b.maxZ;
      const w = ambWorld(x, z);
      p.x = w.x;
      p.z = w.z;
    }
    // the open world's trees
    for (const c of outer.near) {
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const d = Math.hypot(dx, dz);
      const min = c.r + r;
      if (d < min && d > 1e-4) {
        p.x = c.x + (dx / d) * min;
        p.z = c.z + (dz / d) * min;
      }
    }
    // a survival night is fought in the valley: its old edge holds
    if (state.mode === "night") {
      const cx = p.x;
      const cz = p.z - 20;
      const d = Math.hypot(cx, cz);
      if (d > WORLD_RADIUS - 5) {
        p.x = (cx / d) * (WORLD_RADIUS - 5);
        p.z = (cz / d) * (WORLD_RADIUS - 5) + 20;
      }
    }
    // the world's edge: the hills climb into a wall before it
    const lim = HALF - 40;
    p.x = THREE.MathUtils.clamp(p.x, -lim, lim);
    p.z = THREE.MathUtils.clamp(p.z, Z0 - lim, Z0 + lim);
    // the Basin is closed off until the story opens it
    if (!world.basinOpen) {
      const bx = p.x - BASIN_C.x;
      const bz = p.z - BASIN_C.z;
      const db = Math.hypot(bx, bz);
      const gate = BASIN_R + BASIN_GATE;
      if (db < gate && db > 1e-4) {
        p.x = BASIN_C.x + (bx / db) * gate;
        p.z = BASIN_C.z + (bz / db) * gate;
      }
    }
  },
};

// ------------------------------------------------------------------ HUD
export const hud = {
  root: $("hud"),
  hp: $("hp-fill"),
  st: $("st-fill"),
  med: $("medkits"),
  shards: $("shards"),
  chapter: $("chapter"),
  objective: $("objective"),
  prompt: $("prompt"),
  marker: $("marker"),
  markerDist: $("marker-dist"),
  bossBar: $("boss"),
  bossName: $("boss-name"),
  bossFill: $("boss-fill"),
  vignette: $("vignette"),
  perk: $("perk"),
  toast: $("toast"),
  blackout: $("blackout"),
  fire: $("firebar"),
  fireFill: $("fire-fill"),
};

let toastTimer = 0;
export function toast(msg: string, ms = 2600) {
  hud.toast.textContent = msg;
  hud.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => hud.toast.classList.remove("show"), ms);
}

export function setObjective(chapter: string, text: string) {
  hud.chapter.textContent = chapter;
  hud.objective.textContent = text;
  hud.objective.classList.remove("pulse");
  void hud.objective.offsetWidth;
  hud.objective.classList.add("pulse");
}

export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function fade(to: number, ms = 1200) {
  hud.blackout.style.transition = `opacity ${ms}ms ease`;
  hud.blackout.style.opacity = String(to);
  return wait(ms);
}

export const say = (lines: Line[]) => voice.say(lines);

export function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Big centered card: chapter titles, omens, loop resets. */
export async function card(kicker: string, title: string, sub = "", ms = 3600) {
  const el = $("card");
  $("card-kicker").textContent = kicker;
  $("card-title").textContent = title;
  $("card-sub").textContent = sub;
  el.classList.remove("show");
  void el.offsetWidth;
  el.classList.add("show");
  sfx.sting();
  await wait(ms);
  el.classList.remove("show");
}

/** Apply permanent Memories (upgrades) to the player. */
export function applyMemories() {
  const m = save.mem;
  player.maxHp = 100 + m.skin * 15;
  player.hp = player.maxHp;
  player.dmgMul = (1 + m.muscle * 0.15) * (save.flags.axeHoned ? 1.12 : 1);
  player.regenMul = 1 + m.wind * 0.3;
  player.dodgeCost = 25 - m.wind * 4;
  player.pickupBonus = m.sense * 1.2;
  // survival knowledge (progress.ts): small, and it stays learned
  const up = (k: string) => !!save.flags["up:" + k];
  player.maxStamina = up("breath") ? 125 : 100;
  if (up("breath")) player.regenMul *= 1.25;
  if (up("feet")) player.dodgeCost -= 5;
  player.healAmount = up("medic") ? 60 : 45;
}

export function collectShard(value = 1) {
  state.runShards += value;
  save.bank += value;
  persist();
}

export function hurtFlash() {
  hud.vignette.classList.remove("hit");
  void hud.vignette.offsetWidth;
  hud.vignette.classList.add("hit");
}

export const heightAtCtx = heightAt;

// ------------------------------------------------------------------ interactions
export interface Interact {
  pos: () => THREE.Vector3;
  r: number;
  label: string | (() => string);
  when: () => boolean;
  run: () => void;
}

/** Behind the wheel, the only thing you can do is get out. */
let vehicleExit: Interact | null = null;
export function setVehicleExit(i: Interact | null) {
  vehicleExit = i;
}
export function runInteractions(list: Interact[]) {
  if (vehicleExit) list = [vehicleExit];
  let near: Interact | null = null;
  let nd = Infinity;
  // up a tower you can't reach what's on the ground under you, and back
  const lifted = (x: number, y: number, z: number) => y - heightAt(x, z) > 3;
  const high = lifted(player.pos.x, player.pos.y, player.pos.z);
  for (const it of list) {
    if (!it.when()) continue;
    const p = it.pos();
    if (lifted(p.x, p.y, p.z) !== high) continue;
    const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
    if (d < it.r && d < nd) {
      near = it;
      nd = d;
    }
  }
  hud.prompt.classList.toggle("show", !!near);
  if (near) {
    const label = typeof near.label === "function" ? near.label() : near.label;
    hud.prompt.innerHTML = `<kbd data-key="KeyE">${glyph("KeyE")}</kbd> ${label}`;
    if (input.tap("KeyE")) {
      near.run();
      // a beat of acknowledgement: the prompt dips
      hud.prompt.classList.remove("did");
      void hud.prompt.offsetWidth;
      hud.prompt.classList.add("did");
    }
  }
}

/** Pull in shards near the player. */
export function pickupShards(onFirst?: () => void) {
  const reach = (player.riftBound ? 3.2 : 1.8) + player.pickupBonus;
  const at = new THREE.Vector3(player.pos.x, player.pos.y + 1, player.pos.z);
  for (const s of world.shards) {
    if (s.taken) continue;
    const d = s.mesh.position.distanceTo(at);
    if (d < reach + 2.5 && d > reach) s.mesh.position.lerp(at, 0.08); // magnet
    if (d < reach) {
      s.taken = true;
      s.mesh.visible = false;
      collectShard(s.value ?? 1);
      sfx.pickup();
      if (state.runShards === (s.value ?? 1)) onFirst?.();
    }
  }
}
