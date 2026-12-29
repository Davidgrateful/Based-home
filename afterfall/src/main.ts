// AFTERFALL — bootstrap: menus, mode switching, combat feel, render loop.

import "./style.css";
import * as THREE from "three";
import { coopSwing, coopUpdate, inviteLink, joinRoom, renderVoiceHud } from "./coop";
import { goFullscreen, initTouch } from "./touch";
import { voiceChat } from "./voicechat";
import { castLine } from "./cinesets";
import { applySaved, creator, menuCamera, menuLightOff, openCreator } from "./creator";
import {
  $,
  applyMemories,
  bounds,
  camera,
  cine,
  enemies,
  farlands,
  fx,
  hud,
  hurtFlash,
  canvas,
  input,
  LOW,
  player,
  post,
  say,
  TOUCH,
  sfx,
  state,
  toast,
  collectShard,
  token,
  voice,
  world,
  adaptResolution,
  renderer,
  outer,
  highway,
} from "./ctx";
import { echoProgress } from "./echo";
import { codeOf, night, nightDebug, nightOnDeath, nightTarget, nightUpdate, renderShop, run, seedOf, startLongNight } from "./night";
import { _omen } from "./omens";
import { _rhea, trust, trustAdd } from "./rhea";
import { _director, alertSpeech } from "./director";
import { _road } from "./road";
import { _towers } from "./towers";
import { persist, playerName, resetSave, save } from "./save";
import { CHAPTER_NAMES, resumeStory, story, storyOnDeath, storyOnSummon, storySkip, storyTarget, storyUpdate, startStory, signs } from "./story";
import { net, randomRoom } from "./net";
import { LINKS } from "./token";
import { initMap, mapUpdate } from "./map";
import { regionAt, regionsUpdate } from "./regions";
import { threats } from "./threats";
import { _village, village } from "./village";
import { _watch } from "./watch";
import { addSolid, solids, solidsDebug } from "./solids";
village.threat = (k) => threats.force(k);
import { FILES, renderFilesCount } from "./files";
import { _quests as sideQuests } from "./sidequests";
import { evac, evacSpots } from "./evac";
import { farm, farmSpots } from "./farm";
import { overpass, overSpots } from "./overpass";
import { kit, TALES } from "./storykit";
import { Breakables } from "./breakables";
import { SwingTrail } from "./trail";
import { setChargePose } from "./player";
import { WOUND_U, woundify } from "./wounds";
import { needs } from "./needs";
import { gfx } from "./gfx";
import { drive_ } from "./drive";
import { footingAt, type Underfoot } from "./footing";
import type { Enemy } from "./enemies";
import { heightAt, SNOW_LINE } from "./world";
import { Music } from "./music";
import { PhotoMode } from "./photo";
import { safeRooms } from "./saferooms";
import { haptics, initControls, pollControls, rumble, setOnStart } from "./controls";
import { initSettings, openSettings, settings, settingsOpen } from "./settings";
import { stealth } from "./stealth";
import { boss } from "./boss";
import { arsenal } from "./weapons";
import { FarCull, LightBudget } from "./perf";
import { caseOpen, caseUpdate, crafted, initCase, throwRattle, useQuickTool } from "./inventory";
import { Reactive } from "./reactive";
import { PUSH } from "./wind";
import { CAMP, floorFx, OLD_CAMP, STATION, TRADE } from "./world";
import { SEE_PLAYER } from "./flora";
import { Weather } from "./weather";
import * as S from "./script";
import { historyUpdate, renderDesignation } from "./history";
import { faunaUpdate } from "./fauna";
import { setMemoryCamera } from "./memory";
import { Person, peopleReady, track, updatePeople } from "./people";
import { PlaneSet } from "./cinesets";
import { base } from "./camp";
import { chapterTwo } from "./chapter2";
import { carryCap, supplies, survival } from "./survival";
import { CATALOG, earn, PRICES, purchase, quote } from "./economy";
import { tradingPost } from "./trade";
import { achProgress, achTick, openAchievements, setUnlockSound } from "./achievements";
import { countKill } from "./progress";

// ------------------------------------------------------------------ hooks
// what's underfoot drives the footsteps, and how the ground holds you back
let foot: Underfoot = { kind: "dirt", depth: 0 };
const inPlane = () => !state.exited && state.mode === "story";
const wetness = () => (world.indoor ? 0 : Math.min(1, world.rain * 1.4));
let stepN = 0;
player.onStep = (speed) => {
  sfx.step(inPlane() ? "metal" : foot.kind, speed, wetness(), foot.depth);
  if (!inPlane()) reactive.step(player.pos.x, player.pos.z, player.moveAngle, foot.kind, wetness());
  // kit knocking about at a run, every other stride
  if (speed > 6.5 && ++stepN % 2 === 0 && !inPlane()) sfx.gear(0.6 + (speed - 6.5) * 0.15, 0.03);
};
player.onJump = () => sfx.jump(player.wade > 0.2);
// a hand on the bark, boots over: the push and the scuff
player.onVault = () => {
  sfx.jump(true);
  sfx.step("wood", 3);
};
player.onSkid = (k) => sfx.skid(inPlane() ? "metal" : foot.kind, k, wetness());
voice.onSpeaking = (on) => {
  sfx.duck(on);
  player.talkCam = on;
};
voice.onLine = (id, radio) => {
  if (radio) sfx.beep();
  castLine(id);
  farlands.onLine(id);
  tradingPost.onLine(id);
};
player.onSwing = () => sfx.swing();
player.onDash = () => {
  sfx.dash();
  WOUND_U.uMud.value = Math.min(1, WOUND_U.uMud.value + 0.07); // a roll in the dirt
};
// ---- the charged blow: the grip tightening, the creak at full draw
player.onCharge = () => sfx.chargeStart();
player.onChargeFull = () => {
  sfx.chargeFull();
  rumble(0.25, 40);
};
// ---- an impact frame: one dark, hard beat on the biggest blows (not under reduced motion)
let impactCd = 0;
const impactFrame = (k = 1) => {
  if (settings.calm || impactCd > 0) return;
  impactCd = 0.34; // never more than three a second
  const el = document.getElementById("impact") ?? Object.assign(document.body.appendChild(document.createElement("div")), { id: "impact" });
  el.style.opacity = String(0.22 * k);
  requestAnimationFrame(() => requestAnimationFrame(() => (el.style.opacity = "0")));
};
// the head turns to whatever's closest and awake
player.threatAt = () => {
  let best: THREE.Vector3 | null = null;
  let bd = 16;
  for (const e of enemies.list) {
    if (!e.alive || e.state === "spawn" || e.unaware || !e.model.root.visible) continue;
    const d = Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z);
    if (d < bd) {
      bd = d;
      best = e.pos;
    }
  }
  return best;
};
player.onLand = (impact) => {
  if (impact > 0.5) WOUND_U.uMud.value = Math.min(1, WOUND_U.uMud.value + 0.05 * impact);
  // boots hitting the ground: one heavier step, scaled by the drop
  sfx.land(inPlane() ? "metal" : foot.kind, impact, wetness(), foot.depth);
  if (impact > 0.5) {
    player.shake = Math.max(player.shake, impact * 0.12);
    rumble(Math.min(0.7, impact * 0.4), 90);
  }
};
player.onHurt = () => {
  sfx.hurt();
  hurtFlash();
  rumble(0.85, 230, [55, 45, 85]);
};
const reach = TOUCH ? 0.4 : 0; // thumbs are less precise than a mouse
// a swing right after a perfect dodge is a counter: it lands like the heavy and hurts more
let counterT = 0;
let swingCharged = false;
player.onSwingHit = (facing, dmg, heavy, charged = false) => {
  swingCharged = charged;
  if (counterT > 0) {
    dmg *= 1.75;
    heavy = true;
    counterT = 0;
  }
  const g = player.gear;
  const R = g.reach + (heavy && !g.allHeavy ? 0.5 : 0) + reach;
  const arc = heavy && !g.allHeavy ? g.arc + 0.3 : g.arc;
  const n = net.isClient ? coopSwing(facing, dmg, heavy) : enemies.hit(player.pos, facing, R + (charged ? 0.3 : 0), arc, dmg, heavy, true, charged);
  if (n && charged) impactFrame(1);
  swingCharged = false;
  if (n) arsenal.wear(n);
  // a crate in the way takes the blow too (only if nothing living did)
  if (!n && crates.hit(player.pos, facing, R, arc, heavy)) arsenal.wear(1);
  return n;
};
fx.ground = heightAt;
// ---- crates you can stave in: quick, and loud
const crates = new Breakables(world.scene);
const trail = new SwingTrail(world.scene);
let trailOn: THREE.Object3D | null = null;
crates.onBreak = (at, broke) => {
  sfx.from(at, () => (broke ? sfx.splinter() : sfx.hit(false)));
  const up = at.clone().setY(at.y + 0.25);
  fx.spatter(up, new THREE.Vector3(at.x - player.pos.x, 0.6, at.z - player.pos.z).normalize(), broke ? 14 : 5, 0x6b553a);
  state.hitStop = Math.max(state.hitStop, broke ? 0.05 : 0.03);
  player.shake = Math.max(player.shake, broke ? 0.08 : 0.04);
  rumble(broke ? 0.45 : 0.25, broke ? 90 : 50);
  // the crack of boards carries: anything in earshot that hadn't noticed you turns its head
  enemies.noise(at, broke ? 22 : 12);
};
crates.onLoot = (_at, loot) => {
  const got: string[] = [];
  if (loot.shards) {
    collectShard(loot.shards);
    got.push(`+${loot.shards} Shards`);
  }
  if (loot.med) {
    player.medkits += loot.med;
    got.push("+1 Medkit");
  }
  for (const [k, name] of [["scrap", "Scrap"], ["food", "Food"], ["water", "Water"]] as const) {
    const n = loot[k];
    if (n && supplies[k] < carryCap()) {
      supplies[k] += n;
      got.push(`+${n} ${name}`);
    }
  }
  toast(got.length ? got.join("  ") : "Nothing in it but straw.", 1800);
};
/** Hollow bleed something dark and thin; the animals bleed red. */
const bleed = (e: Enemy) => (e.kind === "thing" ? 0x3a0705 : e.kind === "shaman" ? 0x0d1416 : 0x140808);
// touch: swings turn toward the nearest Hollow within reach
player.aimAssist = (from, range = 4.5, cone) => {
  let best = null as number | null;
  let bd = range;
  for (const e of enemies.list) {
    if (!e.alive || e.state === "spawn" || !e.model.root.visible) continue;
    const d = Math.hypot(e.pos.x - from.x, e.pos.z - from.z);
    if (cone !== undefined) {
      let a = Math.atan2(e.pos.x - from.x, e.pos.z - from.z) - player.yaw;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(a) > cone) continue;
    }
    if (d < bd) {
      bd = d;
      best = Math.atan2(e.pos.x - from.x, e.pos.z - from.z);
    }
  }
  return best;
};
enemies.onHit = (e, _dmg, heavy) => {
  const at = e.pos.clone().add(new THREE.Vector3(0, 1.4 * e.scale, 0));
  fx.sparks(at, heavy ? 8 : 4, heavy ? 6 : 4);
  const dir = new THREE.Vector3(e.pos.x - player.pos.x, 0, e.pos.z - player.pos.z).normalize();
  fx.spatter(at.clone().addScaledVector(dir, 0.2), dir, heavy ? 16 : 8, bleed(e));
  if (heavy || Math.random() < 0.35) fx.splat(e.pos.x + dir.x * 0.6, e.pos.z + dir.z * 0.6, heavy ? 0.9 : 0.55, bleed(e));
  const ch = swingCharged;
  sfx.from(at, () => sfx.hit(heavy, ch));
  if (!state.remoteSwing) {
    // the heavier the blow, the longer the world holds on it
    state.hitStop = heavy ? 0.085 + Math.min(0.03, _dmg / 1500) : 0.045;
    player.shake = Math.max(player.shake, heavy ? 0.16 : 0.07); // the axe lands: you feel it
    rumble(heavy ? 0.6 : 0.3, heavy ? 120 : 60);
  }
};
// ---- the guard: a block knocks, a parry rings and the world catches its breath, a shove thuds
const handAt = () => player.pos.clone().add(new THREE.Vector3(Math.sin(player.facing) * 0.55, 1.3, Math.cos(player.facing) * 0.55));
player.onBlock = (broke) => {
  sfx.block(broke);
  arsenal.wear(1); // the haft takes it
  fx.sparks(handAt(), broke ? 6 : 3, broke ? 5 : 3);
  state.hitStop = Math.max(state.hitStop, broke ? 0.07 : 0.04);
  rumble(broke ? 0.8 : 0.45, broke ? 200 : 90);
  if (broke) {
    hurtFlash();
    toast("Guard broken: no breath left to hold it");
  }
};
player.onParry = () => {
  sfx.parry();
  fx.sparks(handAt(), 14, 7);
  state.hitStop = Math.max(state.hitStop, 0.11);
  rumble(0.7, 130, [20, 50, 30]);
  document.body.classList.add("focus");
  setTimeout(() => document.body.classList.remove("focus"), 380);
};
player.onShove = (facing) => {
  if (net.isClient) return 0;
  enemies.wallDmg = player.damagePerHit * player.gear.dmg;
  return enemies.shove(player.pos, facing);
};
// its footing gone: a hard crack, the world holds on it
enemies.onBroken = (e) => {
  sfx.from(e.pos, () => sfx.poiseBreak());
  state.hitStop = Math.max(state.hitStop, 0.1);
  player.shake = Math.max(player.shake, 0.14);
  rumble(0.6, 110);
  impactFrame(0.7);
};
enemies.onWinded = (e) => sfx.from(e.pos, () => sfx.winded());
// shoved into a wall: it hits it hard and stays down a beat
enemies.onWallSlam = (e) => {
  const at = e.pos.clone().add(new THREE.Vector3(0, 1.1 * e.scale, 0));
  sfx.from(at, () => sfx.wallSlam());
  fx.sparks(at, 6, 3);
  fx.spatter(at, new THREE.Vector3(e.pos.x - player.pos.x, 0, e.pos.z - player.pos.z).normalize(), 8, bleed(e));
  state.hitStop = Math.max(state.hitStop, 0.12);
  player.shake = Math.max(player.shake, 0.22);
  rumble(0.8, 150);
  impactFrame(1);
  enemies.noise(e.pos, 14);
};
enemies.onShoved = () => {
  sfx.shove();
  state.hitStop = Math.max(state.hitStop, 0.05);
  rumble(0.5, 90);
};
let dodgeCd = 0;
enemies.onDodged = () => {
  if (dodgeCd > 0) return;
  dodgeCd = 1.2;
  counterT = 1.6;
  sfx.perfectDodge();
  rumble(0.35, 140, [18, 60, 18]);
  document.body.classList.add("focus");
  if (state.slowMo === 1) state.slowMo = 0.35;
  setTimeout(() => {
    document.body.classList.remove("focus");
    if (state.slowMo === 0.35) state.slowMo = 1;
  }, 420);
};
// ------------------------------------------------------------------ score + ears
const music = new Music(sfx);
sfx.hrtf = !LOW;
const earFwd = new THREE.Vector3();
const lockedOn = () => lock !== null;
const photo = new PhotoMode(canvas);
const farCull = new FarCull(world.scene, LOW);
/** phones: a fixed few point lights, the ones that matter where you stand */
const lightBudget = LOW ? new LightBudget(world.scene, 4) : null;
// ------------------------------------------------------------------ the world noticing
const reactive = new Reactive(world.scene, heightAt, sfx, {
  mud: world.litter?.mud,
  tins: [
    { x: CAMP.x + 3, z: CAMP.z - 2, n: 3 },
    { x: OLD_CAMP.x - 2, z: OLD_CAMP.z + 3, n: 4 },
    { x: STATION.x + 5, z: STATION.z - 4, n: 4 },
    { x: TRADE.x - 3, z: TRADE.z + 2, n: 3 },
  ],
});
const reactLast = new THREE.Vector3();
const reactMovers: { pos: THREE.Vector3; vx: number; vz: number }[] = [];
/** Which grade the picture takes here (post.ts): a story site's own look
 *  inside 45 m of it, else the region's. */
function gradeRegion(x: number, z: number): string | null {
  for (const t of TALES) if (t.built && Math.hypot(x - t.C.x, z - t.C.z) < 45) return "site:" + t.id;
  return regionAt(x, z)?.id ?? null;
}

function reactUpdate(dt: number, t: number, fight: boolean) {
  const out = state.exited && state.mode !== "title";
  const vx = dt > 0 ? (player.pos.x - reactLast.x) / dt : 0;
  const vz = dt > 0 ? (player.pos.z - reactLast.z) / dt : 0;
  reactLast.copy(player.pos);
  // plants part around your legs as you walk through
  PUSH.value.set(player.pos.x, player.pos.y, player.pos.z, out && !player.airborne ? Math.min(1, 0.25 + player.spd / 4) : 0);
  reactMovers.length = 0;
  if (out && !player.airborne) reactMovers.push({ pos: player.pos, vx, vz });
  for (const e of enemies.list) if (e.alive && e.model.root.visible) reactMovers.push({ pos: e.pos, vx: Math.sin(e.yaw) * 3, vz: Math.cos(e.yaw) * 3 });
  reactive.update(dt, t, {
    me: player.pos,
    speed: out ? player.spd : 0,
    heading: player.moveAngle,
    day: out && world.daylight > 0.45 && world.rain < 0.4,
    rain: out ? world.rain : 0,
    fight: out && fight,
    open: (x, z) => {
      const f = floorFx(x, z);
      return f.dirt > 0.3 && regionAt(x, z)?.id !== "blackwood";
    },
    movers: reactMovers,
  });
}
function togglePhoto() {
  if (photo.active) photo.exit(camera);
  else if (state.mode !== "title" && !cine.active && !state.dead) {
    photo.enter(camera, player.pos);
    state.paused = false;
    $("pause").classList.remove("show");
  }
}
$("btn-photo").addEventListener("click", (e) => {
  e.stopPropagation();
  togglePhoto();
  if (!TOUCH) input.lock();
});
// ------------------------------------------------------------------ lock-on
let lock: Enemy | null = null;
const lockEl = document.createElement("div");
lockEl.id = "lockon";
document.body.appendChild(lockEl);
const lockV = new THREE.Vector3();
function pickLock(): Enemy | null {
  let best: Enemy | null = null;
  let score = Infinity;
  for (const e of enemies.list) {
    if (!e.alive || e.state === "spawn" || !e.model.root.visible) continue;
    const dx = e.pos.x - player.pos.x;
    const dz = e.pos.z - player.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 18) continue;
    let da = Math.atan2(dx, dz) - player.yaw;
    da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da)));
    if (da > 1.3) continue; // has to be roughly where you're looking
    const sc = d + da * 9;
    if (sc < score) {
      score = sc;
      best = e;
    }
  }
  return best;
}
function lockUpdate(dt: number) {
  dodgeCd = Math.max(0, dodgeCd - dt);
  counterT = Math.max(0, counterT - dt);
  const active = state.mode !== "title" && !cine.active && !player.firstPerson;
  if (active && input.tap("Tab")) lock = lock ? null : pickLock();
  if (lock && (!active || !lock.alive || Math.hypot(lock.pos.x - player.pos.x, lock.pos.z - player.pos.z) > 22)) lock = null;
  player.lockYaw = lock ? Math.atan2(lock.pos.x - player.pos.x, lock.pos.z - player.pos.z) : null;
  player.camFocus = lock ? lock.pos : null;
  if (lock) {
    lockV.set(lock.pos.x, lock.pos.y + 1.3 * lock.scale, lock.pos.z).project(camera);
    lockEl.style.transform = `translate(${((lockV.x + 1) / 2) * innerWidth}px, ${((1 - lockV.y) / 2) * innerHeight}px)`;
    lockEl.classList.toggle("hot", lock.state === "windup");
  }
  lockEl.classList.toggle("on", !!lock && lockV.z < 1);
  // (the touch lock button stays while a lock is held, so it can be let go)
  lockEl.dataset.held = lock ? "1" : "";
}

enemies.onNoise = (_at, r) => threats.noise(r);
enemies.ngLevel = () => (state.mode === "story" ? Number(save.flags.ngRun ?? 0) : 0);
setUnlockSound(() => sfx.pickup());
enemies.onSlam = (e) => {
  boss.slam(e);
  sfx.from(e.pos, () => sfx.slam());
  player.shake = 0.5;
  fx.sparks(e.pos.clone().add(new THREE.Vector3(0, 0.3, 0)), 30, 10);
};
enemies.onSummon = () => {
  if (state.mode === "story") storyOnSummon();
};
enemies.onAlert = (e) => {
  sfx.from(e.pos, () => sfx.alerted());
  alertSpeech(e);
};
enemies.onDeath = (e) => {
  if (!e.silent) sfx.from(e.pos, () => sfx.kill());
  fx.sparks(e.pos.clone().add(new THREE.Vector3(0, 1, 0)), 8, 5);
  fx.splat(e.pos.x, e.pos.z, 1.5 * e.scale, bleed(e));
  if (lock === e) lock = null;
  // a beat after the blow that did it: the body hitting the ground
  setTimeout(() => rumble(e.kind === "warden" ? 1 : 0.5, e.kind === "warden" ? 600 : 110, e.kind === "warden" ? [120, 60, 120, 60, 260] : undefined), 90);
  // the last one standing goes down: the moment hangs
  if (e.kind !== "thing" && enemies.aliveCount === 0 && state.slowMo === 1) {
    state.slowMo = 0.3;
    setTimeout(() => (state.slowMo = 1), 700);
  }
  survival.onEnemyDeath(e);
  if (state.mode === "story" && e.kind !== "thing") countKill();
  // the Hollow carry shards: some of them drop where they fall
  if (state.mode === "story" && e.kind !== "thing" && e.kind !== "warden" && Math.random() < 0.5) world.addShard(e.pos.x, e.pos.z, true);
  storyOnDeath(e);
  nightOnDeath(e);
};
// the tell before a swing: a sharp breath in (dodge on it)
enemies.onWindup = (e) => {
  if (e.pos.distanceTo(player.pos) < 12) sfx.from(e.pos, () => sfx.rasp());
};
// it copies you: your steps, a few paces behind, quieter
enemies.onImitate = (e) => {
  const d = e.pos.distanceTo(player.pos);
  if (d < 30) sfx.from(e.pos, () => sfx.steps(2 + Math.floor(Math.random() * 2), 0.08 + 0.06 * (1 - d / 30)));
};
enemies.cover = world.treeSpots;
const weather = new Weather(world.scene);
world.onThunder = (delay, near) =>
  window.setTimeout(() => {
    sfx.thunder(near);
  }, delay * 1000);
// the title screen sits in black fog; every mode sets its own sky on start
world.setMood("menu");
world.snapMood();
document.body.classList.add("on-title");
// a stalker under its breath: too low to make out, quieter the further off
enemies.onMurmur = (e) => {
  const d = e.pos.distanceTo(player.pos);
  if (d < 26) sfx.from(e.pos, () => sfx.murmur(0.06 + 0.1 * (1 - d / 26)));
};

// ------------------------------------------------------------------ main menu
function renderMenu() {
  // a finished story leaves no chapter behind, so one here is a run in progress (a replay or New Game+ included)
  const ch = typeof save.flags.chapter === "string" ? save.flags.chapter : "";
  $("btn-continue").hidden = !CHAPTER_NAMES[ch];
  const at = safeRooms.where(ch);
  const ngRun = Number(save.flags.ngRun ?? 0);
  $("continue-sub").textContent = (ngRun ? `New Game+ ${ngRun} · ` : "") + (CHAPTER_NAMES[ch] ?? "") + (at ? ` · ${at}` : "");
  $("btn-ngplus").hidden = !save.storyDone;
  const nextNg = Math.min(save.ngCleared + 1, 5);
  $("ngplus-sub").textContent = `Cycle ${nextNg}. Keep your Memories; everything hits harder.`;
  achTick(true);
  $("achs-sub").textContent = achProgress();
  queueMicrotask(menuDesc);
  $("stat-best").textContent = save.bestNight ? `Night ${save.bestNight}` : "None";
  $("stat-loops").textContent = String(save.loops);
  $("stat-echoes").textContent = echoProgress();
  $("stat-bank").textContent = String(save.bank);
  $("echo-count").textContent = echoProgress();
  renderFilesCount();
  $("night-sub").textContent = save.bestNight
    ? `Best: night ${save.bestNight}. ${save.loops} loop${save.loops === 1 ? "" : "s"} so far.`
    : save.storyDone
      ? "Survive until dawn. Then do it again."
      : "Survive until dawn. Best played after Chapter One.";
}

// one quiet line under the menu: whatever's under the cursor or focus
const menuDesc = () => {
  const first = [...document.querySelectorAll<HTMLElement>("#title .mi")].find((b) => !b.hidden);
  $("menu-desc").textContent = first?.querySelector(".mi-d")?.textContent ?? "";
};
for (const b of document.querySelectorAll<HTMLElement>("#title .mi")) {
  const show = () => {
    if ($("menu-desc").textContent !== b.querySelector(".mi-d")?.textContent) sfx.cursor();
    $("menu-desc").textContent = b.querySelector(".mi-d")?.textContent ?? "";
  };
  b.addEventListener("pointerenter", show);
  b.addEventListener("focus", show);
  b.addEventListener("pointerleave", menuDesc);
}

// arrow keys / W S walk the menu like a pad would
addEventListener("keydown", (e) => {
  if (state.mode !== "title" || $("title").classList.contains("hidden") || creator.open) return;
  const dir = e.key === "ArrowDown" || e.key === "s" || e.key === "S" ? 1 : e.key === "ArrowUp" || e.key === "w" || e.key === "W" ? -1 : 0;
  if (!dir) return;
  e.preventDefault();
  sfx.init();
  const items = [...document.querySelectorAll<HTMLElement>("#title .mi")].filter((b) => !b.hidden);
  const at = items.indexOf(document.activeElement as HTMLElement);
  items[at < 0 ? (dir > 0 ? 0 : items.length - 1) : (at + dir + items.length) % items.length].focus();
});

function showScreen(id: "title" | "wallet" | "coop") {
  $("title").classList.toggle("hidden", id !== "title");
  $("wallet").classList.toggle("show", id === "wallet");
  $("coop").classList.toggle("show", id === "coop");
}

function leaveMenu() {
  sfx.init();
  voice.unlock();
  goFullscreen();
  $("title").classList.add("hidden");
  $("wallet").classList.remove("show");
  $("coop").classList.remove("show");
  menuLightOff();
  document.body.classList.remove("on-title");
  input.lock();
}

/** First time through, make a survivor before playing. */
function withSurvivor(then: () => void) {
  sfx.init();
  voice.unlock();
  if (save.look) then();
  else openCreator(then);
}

$("btn-continue").addEventListener("click", () =>
  withSurvivor(() => {
    leaveMenu();
    resumeStory(save.flags.chapter as Parameters<typeof resumeStory>[0]);
  }),
);
$("btn-story").addEventListener("click", () =>
  withSurvivor(() => {
    delete save.flags.ngRun;
    leaveMenu();
    startStory();
  }),
);
$("btn-ngplus").addEventListener("click", () =>
  withSurvivor(() => {
    save.flags.ngRun = String(Math.min(save.ngCleared + 1, 5));
    delete save.flags.chapter;
    persist();
    leaveMenu();
    startStory();
  }),
);
$("btn-achs").addEventListener("click", () => openAchievements(() => { renderMenu(); $("btn-achs").focus(); }));
$("btn-night").addEventListener("click", () =>
  withSurvivor(() => {
    leaveMenu();
    hud.blackout.style.transition = "none";
    hud.blackout.style.opacity = "1";
    startLongNight(false);
  }),
);
$("btn-character").addEventListener("click", () => {
  sfx.init();
  openCreator();
});
$("btn-wallet").addEventListener("click", () => showScreen("wallet"));

// ------------------------------------------------------------------ co-op lobby
const coopCode = $<HTMLInputElement>("coop-code");
coopCode.addEventListener("keydown", (e) => e.stopPropagation());
$("btn-coop").addEventListener("click", () => {
  sfx.init();
  showScreen("coop");
});
async function enterRoom(code: string) {
  const status = $("coop-status");
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  if (!clean) {
    status.textContent = "Type a room code, or create a room.";
    return;
  }
  status.textContent = `Connecting to ${clean}…`;
  if (voiceChat.mode !== "off") voiceChat.enableMic(); // ask while we still have the click
  try {
    await joinRoom(clean);
  } catch (e) {
    status.textContent = (e as Error).message;
    return;
  }
  history.replaceState(null, "", `?room=${net.room}`);
  $("btn-voice-mode").hidden = false;
  $("btn-voice-mute").hidden = false;
  renderVoiceHud();
  status.textContent = "";
  leaveMenu();
  hud.blackout.style.transition = "none";
  hud.blackout.style.opacity = "1";
  startLongNight(false);
  toast(net.isHost ? `Room ${net.room} is open. Share the invite link from the pause menu.` : `Joined room ${net.room}`, 4500);
}
$("btn-coop-join").addEventListener("click", () => withSurvivor(() => enterRoom(coopCode.value)));
$("btn-coop-create").addEventListener("click", () => withSurvivor(() => enterRoom(randomRoom())));
$("btn-voice-mode").addEventListener("click", () => voiceChat.cycleMode());
$("btn-voice-mute").addEventListener("click", () => voiceChat.setOthersMuted(!voiceChat.othersMuted));
$("btn-invite").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(inviteLink());
    toast("Invite link copied");
  } catch {
    toast(inviteLink(), 6000);
  }
});
{
  const room = new URLSearchParams(location.search).get("room");
  if (room) {
    coopCode.value = room.toUpperCase();
    showScreen("coop");
    $("coop-status").textContent = "You've been invited. Join when you're ready.";
  }
}
for (const b of document.querySelectorAll<HTMLElement>("[data-back]")) b.addEventListener("click", () => showScreen("title"));
$("btn-mute").addEventListener("click", () => {
  voice.muted = !voice.muted;
  sfx.setMuted(voice.muted);
  $("mute-sub").textContent = voice.muted ? "Off" : "On";
});
$("btn-reset").addEventListener("click", () => {
  if (confirm("Erase your survivor and all AFTERFALL progress on this browser?")) {
    resetSave();
    arsenal.reset();
    applySaved();
    renderDesignation();
    renderMenu();
  }
});
$("pause").addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest("button")) return;
  if (TOUCH) resume();
  else input.lock();
});
function resume() {
  state.paused = false;
  $("pause").classList.remove("show");
}
initMap();
needs.init();
initCase();
initControls(input);
arsenal.init();
initSettings({ sfx, music, voice, input, player, enemies });
$("btn-settings").addEventListener("click", () => openSettings(() => $("btn-settings").focus()));
$("btn-psettings").addEventListener("click", (e) => {
  e.stopPropagation();
  $("pause").classList.remove("show");
  openSettings(() => {
    if (state.paused) $("pause").classList.add("show");
  });
});
// Start on a pad: pause and resume (there's no pointer lock to lose)
setOnStart(() => {
  if (state.mode === "title" || cine.active || settingsOpen()) return;
  if (state.paused && $("pause").classList.contains("show")) resume();
  else if (!state.paused) {
    state.paused = true;
    $("pause").classList.add("show");
  }
});
safeRooms.build(world);
setMemoryCamera(camera);
initTouch(() => {
  state.paused = true;
  $("pause").classList.add("show");
});
document.addEventListener("pointerlockchange", () => {
  if (photo.active && !input.locked && !TOUCH) photo.exit(camera);
  if (caseOpen()) return; // the case unlocks the mouse itself
  if (tradingPost.open) return; // the post pauses the world itself; leaving it resumes
  const overlay = $("shop").classList.contains("show") || $("end").classList.contains("show") || $("choice").classList.contains("show");
  const playing = state.mode !== "title" && !cine.active && !overlay;
  state.paused = !input.locked && playing;
  $("pause").classList.toggle("show", state.paused);
});
$("btn-nolock").addEventListener("click", () => {
  state.paused = false;
  $("pause").classList.remove("show");
});
$("btn-title").addEventListener("click", () => location.reload());

// ------------------------------------------------------------------ wallet
function renderToken() {
  const info = token.info;
  const sym = info ? `$${info.symbol}` : "";
  for (const el of document.querySelectorAll<HTMLElement>("[data-token-sym]")) el.textContent = sym;
  const status = $("token-status");
  const trade = $<HTMLAnchorElement>("btn-trade");
  const launch = $<HTMLAnchorElement>("btn-launch");
  const chip = $("wallet-chip");
  trade.hidden = !token.tokenAddress;
  launch.hidden = !!token.tokenAddress;
  if (token.tokenAddress) trade.href = LINKS.token(token.tokenAddress);
  const short = token.account ? `${token.account.slice(0, 6)}…${token.account.slice(-4)}` : "";
  if (!token.tokenAddress) {
    status.innerHTML = `No game token is set yet. Launch one on vibe/vibe, then set <code>VITE_TOKEN_ADDRESS</code> or open the game with <code>?token=0x…</code>.`;
    $("wallet-sub").textContent = "Token not launched yet";
  } else if (!token.account) {
    status.textContent = `Holders of ${sym || "the token"} on Robinhood Chain Testnet start every run Rift-bound.`;
    $("wallet-sub").textContent = "Not connected";
  } else {
    status.innerHTML = token.holder
      ? `<span class="ok">${short}</span> holds ${token.balanceText} ${sym}. You are Rift-bound.`
      : `<span class="warn">${short}</span> holds no ${sym}. Pick some up on vibe/vibe to unlock the Rift axe.`;
    $("wallet-sub").textContent = token.holder ? `${short}. Rift-bound` : `${short}. No ${sym}`;
  }
  $("btn-connect").textContent = token.account ? "Refresh balance" : "Connect wallet";
  chip.hidden = !token.account;
  chip.textContent = token.account ? `${short} · ${token.balanceText} ${sym}` : "";
  player.setRiftBound(token.holder);
  hud.perk.hidden = !token.holder;
}
token.onChange = renderToken;
$("btn-launch").setAttribute("href", LINKS.create);
$("btn-faucet").setAttribute("href", LINKS.faucet);
$("btn-connect").addEventListener("click", async () => {
  const err = token.account ? (await token.refresh(), null) : await token.connect();
  if (err) toast(err, 4000);
  else if (token.holder) toast("Rift-bound. Your axe hums with rift energy.");
});

async function signRun(out: HTMLElement) {
  try {
    if (!token.account) {
      const err = await token.connect();
      if (err) throw new Error(err);
    }
    const sig = await token.signRun({
      name: playerName(),
      shards: state.runShards,
      kills: enemies.kills,
      seconds: Math.round(state.elapsed - state.runStart),
      night: save.bestNight,
      echoes: save.echoes.length,
    });
    out.textContent = `Signed ${sig.slice(0, 18)}…${sig.slice(-8)} (copied)`;
    navigator.clipboard?.writeText(sig).catch(() => {});
  } catch (e) {
    out.textContent = (e as Error).message.split("\n")[0];
  }
}
$("btn-sign").addEventListener("click", () => signRun($("sign-out")));
$("shop-sign").addEventListener("click", () => signRun($("shop-sign-out")));
$("btn-again").addEventListener("click", () => location.reload());
$("btn-end-night").addEventListener("click", () => {
  $("end").classList.remove("show");
  hud.blackout.style.transition = "none";
  hud.blackout.style.opacity = "1";
  input.lock();
  startLongNight(false);
});

story.onComplete = () => {
  document.exitPointerLock?.();
  hud.root.classList.remove("show");
  const secs = Math.round(state.elapsed - state.runStart);
  $("end-name").textContent = save.name ? `${playerName()}'s` : "your";
  $("end-shards").textContent = String(state.runShards);
  $("end-kills").textContent = String(enemies.kills);
  $("end-time").textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  $("end-echoes").textContent = echoProgress();
  $("end").classList.add("show");
};

// ------------------------------------------------------------------ objective marker
const v = new THREE.Vector3();
// The story doesn't hang a diamond on every objective: you find your way by
// the world. The marker shows only close up (to pin the exact thing), or once
// you've gone a while without getting any nearer; then Rhea gives directions
// by what you can see, once per objective.
let navTarget: THREE.Vector3 | null = null;
let navBest = Infinity;
let navSince = 0;
const navSaid = new Set<string>();
function updateMarker() {
  const t = state.mode === "story" ? storyTarget() : state.mode === "night" ? nightTarget() : null;
  if (!t || cine.active) {
    hud.marker.style.display = "none";
    needs.target = null;
    return;
  }
  const dist = Math.hypot(t.x - player.pos.x, t.z - player.pos.z);
  if (state.mode === "story") {
    if (t !== navTarget) {
      navTarget = t;
      navBest = dist;
      navSince = state.elapsed;
    }
    if (dist < navBest - 3) {
      navBest = dist;
      navSince = state.elapsed; // getting closer: not lost
    }
    const lost = state.elapsed - navSince > 40;
    const nav = S.NAV[story.stage];
    if (lost && nav && !navSaid.has(story.stage) && !voice.busy) {
      navSaid.add(story.stage);
      void say(nav);
    }
    if (dist > 30 && !lost) {
      hud.marker.style.display = "none";
      needs.target = null;
    needs.target = null;
      return;
    }
  }
  hud.marker.style.display = "block";
  needs.target = settings.marker ? t : null;
  v.set(t.x, t.y + 3, t.z).project(camera);
  const behind = v.z > 1;
  let x = v.x;
  let y = v.y;
  if (behind) {
    x = -x;
    y = -y;
  }
  const m = 0.88;
  if (behind || Math.abs(x) > m || Math.abs(y) > m) {
    const s = m / Math.max(Math.abs(x), Math.abs(y), 1e-3);
    x *= s;
    y *= s;
  }
  y = Math.max(y, -0.62); // pinned to the edge, never over the vitals at the bottom
  hud.marker.style.left = `${((x + 1) / 2) * innerWidth}px`;
  hud.marker.style.top = `${((1 - y) / 2) * innerHeight}px`;
  hud.markerDist.textContent = `${Math.round(Math.hypot(t.x - player.pos.x, t.z - player.pos.z))} m`;
}

// ------------------------------------------------------------------ main loop
const timer = new THREE.Timer();
let healCd = 0;
let wasDead = false;

// ------------------------------------------------------------------ the body
// water and brush slow you; brushing a bush rustles; branches snap; a hard run leaves
// you breathing it off; low health brings the heartbeat up.
let brushIn = 0;
let brushCd = 0;
let snapCd = 0;
let breathT = 0;
let beatT = 0;
let wasDeep = false;
const BRUSH_STEP = 0.45;
function bodyFeel(dt: number) {
  const p = player.pos;
  const out = !inPlane() && state.mode !== "title";
  foot = out ? footingAt(p.x, p.z, p.y, regionAt(p.x, p.z)?.id ?? null) : { kind: "metal", depth: 0 };
  const depth = player.airborne ? 0 : foot.depth;
  player.wade = depth;
  let mul = 1 - Math.min(0.55, depth * 0.62);
  // pushing through the undergrowth
  const b = out && !player.airborne ? (world.near?.bushAt(p.x, p.z) ?? { leafy: 0, branch: 0 }) : { leafy: 0, branch: 0 };
  const thick = Math.max(b.leafy, b.branch * 0.7);
  mul *= 1 - thick * 0.22;
  player.groundMul = mul;
  // how loud you are, for anything listening in the trees
  const LOUD: Record<string, number> = { needles: 1, rock: 0.9, wood: 0.95, metal: 1, water: 0.85, shallow: 0.8, dirt: 0.6, grass: 0.5, ash: 0.35 };
  const noise = player.airborne ? 0 : Math.min(1, (player.spd / 8.6) ** 1.5 * (LOUD[foot.kind] ?? 0.6) + thick * 0.25 * Math.min(1, player.spd / 3));
  const quiet = 1 - player.crouchK * 0.55;
  enemies.playerNoise += (noise * quiet - enemies.playerNoise) * Math.min(1, dt * 3);
  // how hard you are to see: crouched, and how deep in leaves (tall grass helps a little)
  enemies.stealth.crouch = player.crouchK;
  enemies.stealth.hidden = out ? Math.min(1, b.leafy * 1.6 * (0.45 + player.crouchK * 0.55) + (foot.kind === "grass" ? 0.25 * player.crouchK : 0)) : 0;
  const moving = player.spd > 0.6;
  brushCd -= dt;
  snapCd -= dt;
  if (thick > 0.05 && moving) {
    brushIn += dt * player.spd;
    if (brushIn > BRUSH_STEP || brushCd < -0.5) {
      brushIn = 0;
      brushCd = 0;
      if (b.leafy > 0.05) sfx.brush(Math.min(1.2, 0.4 + b.leafy + player.spd / 10));
    }
    if (b.branch > 0.15 && snapCd <= 0) {
      sfx.twig(0.18 + Math.min(0.3, player.spd / 30));
      snapCd = 0.5 + Math.random() * 0.6;
    }
  }
  // stepping into deep water: one surge
  const deep = depth > 0.35;
  if (deep && !wasDeep && moving) sfx.land("water", 0.3);
  wasDeep = deep;
  // breathing it off after a hard run
  const spent = 1 - player.stamina / player.maxStamina;
  breathT -= dt;
  if (out && spent > 0.45 && player.spd < 6 && breathT <= 0) {
    sfx.pant(Math.min(1, (spent - 0.35) * 1.6));
    breathT = 1.1 - spent * 0.35;
  }
  // low health: the pulse in your ears
  beatT -= dt;
  const hurt = 1 - player.hp / player.maxHp;
  if (hurt > 0.65 && !state.dead && beatT <= 0) {
    sfx.heartbeat(0.18 + (hurt - 0.65) * 0.9);
    beatT = 1.05 - (hurt - 0.65) * 1.1;
  }
}

/**
 * Phones: build the scene's shaders ahead of time, off the frame. Without it, a
 * new kind of surface built its shader the first frame it was seen (a freeze of
 * seconds stepping out of the wreck). Only where the browser compiles in the
 * background (KHR_parallel_shader_compile), and only on LOW, which draws straight
 * to the screen so the programs built are the ones used (desktop's post chain
 * draws into its own target and would need different ones). Never in the way of
 * loading: nothing waits on it, and any failure just leaves shaders to build on
 * first sight, as before.
 */
const canWarm = LOW && !!renderer.extensions.get("KHR_parallel_shader_compile");
let warmMode = "";
let warming = false;
let warmAgain = false;
function warmShaders() {
  if (!canWarm) return;
  if (warming) {
    // a mode changed mid-way: run once more for what it added
    warmAgain = true;
    return;
  }
  warming = true;
  let p: Promise<unknown>;
  try {
    p = renderer.compileAsync(world.scene, camera);
  } catch (e) {
    console.warn("[afterfall] shader warm-up", e);
    p = Promise.resolve();
  }
  // a driver that never reports a program ready must not hold this forever
  Promise.race([p, new Promise((r) => setTimeout(r, 15000))]).catch(() => {}).finally(() => {
    warming = false;
    if (warmAgain) {
      warmAgain = false;
      setTimeout(warmShaders, 100);
    }
  });
}

function tick(now?: number) {
  requestAnimationFrame(tick);
  timer.update(now);
  if (state.mode !== warmMode) {
    warmMode = state.mode;
    // a frame later, once the new mode has built what it shows
    setTimeout(warmShaders, 300);
  }
  // (not behind the loading screen: frames there are slow for reasons that pass,
  // and judging them left the game starting at its lowest resolution)
  if (!document.getElementById("boot")) adaptResolution(timer.getDelta());
  let dt = Math.min(timer.getDelta(), 1 / 20);
  if (state.hitStop > 0) {
    state.hitStop -= dt;
    dt *= 0.06;
  }
  dt *= state.slowMo;
  const t = timer.getElapsed();
  pollControls(Math.min(timer.getDelta(), 0.1), state.mode !== "title" && !state.dead);
  const running = !state.paused && !state.dead && state.mode !== "title" && !cine.active;
  // in co-op the world keeps going while you're paused or down
  const simulate = state.mode !== "title" && !cine.active && (running || (net.active && state.mode === "night"));
  if (running) state.elapsed += dt;
  // achievements: earned anywhere outside the menu (cutscenes and pauses included)
  if (state.mode !== "title") achTick();

  if (input.tap("KeyP") && (photo.active || !state.paused)) togglePhoto();
  if (photo.active) {
    photo.update(Math.min(timer.getDelta(), 0.1), input, camera, bounds.groundAt);
  } else if (state.mode === "title" && !cine.active) {
    menuCamera(dt, t);
  } else if (cine.active) {
    cine.update(dt, camera);
    player.invuln = Math.max(player.invuln, 0.3);
    enemies.update(dt, t, player, camera);
  } else if (!state.paused || simulate) {
    if (state.dead && !wasDead) threats.onDeath();
    if (state.dead !== wasDead && player.model instanceof Person) {
      if (state.dead) void player.model.play("die", 1, true);
      else player.model.clear();
    }
    wasDead = state.dead;
    player.danger = enemies.list.some((e) => e.alive && e.kind !== "thing" && !e.unaware && e.model.root.visible && e.pos.distanceTo(player.pos) < 14);
    if (!state.paused) drive_.update(dt);
    if (!state.dead && !state.paused) {
      bodyFeel(dt);
      lockUpdate(dt);
      // a swing at an unaware back is a takedown, not a fight
      if (input.attack && running && stealth.takedown()) input.attack = false;
      player.update(dt, input, bounds, camera);
    }
    else if (state.dead) camera.position.y += (player.pos.y + 0.6 - camera.position.y) * dt;
    if (running) {
      healCd -= dt;
      if (input.tap("KeyQ") && healCd <= 0) {
        if (player.heal()) {
          sfx.heal();
          toast("Medkit used");
        }
        healCd = 0.6;
      }
      if (input.tap("KeyG") && healCd <= 0) {
        useQuickTool();
        healCd = 0.6;
      }
    }
    if (simulate) {
      if (state.mode === "story") storyUpdate(dt);
      else if (state.mode === "night") nightUpdate(dt);
      if (state.exited) faunaUpdate(dt);
    }
    threats.update(simulate ? dt : 0, running && simulate);
    enemies.update(simulate ? dt : 0, t, player, camera);
  }
  coopUpdate(dt, camera);
  world.update(dt, t, player.pos, camera);
  outer.update(dt, t, player.pos, camera);
  highway.update(dt, t, player.pos, player);
  enemies.extraAt.x = outer.blockAt.x;
  enemies.extraAt.z = outer.blockAt.z;
  {
    // inside the wreck, the plane's cabin or a flashback, there is no weather
    const under = world.indoor || document.body.classList.contains("flashback") || (state.mode !== "title" && !state.exited);
    // it snows when the sky says so, or up on the peaks under a grey sky (rain up there falls as snow)
    const high = THREE.MathUtils.smoothstep(camera.position.y, SNOW_LINE - 12, SNOW_LINE + 18);
    const snowing = Math.max(world.snow, high * Math.max(world.rain * 1.4, THREE.MathUtils.smoothstep(world.cloud, 0.55, 0.85) * 0.55));
    weather.update(dt, t, camera, regionAt(camera.position.x, camera.position.z)?.id ?? null, world.daylight, world.rain, under, snowing);
    sfx.rainTo(weather.raining);
    sfx.tick();
  }
  survival.visuals(dt);
  // the world breathing: closer it is, quieter everything else gets
  if (state.mode !== "title" && !state.paused) {
    let near = Infinity;
    let pan = 0;
    for (const e of enemies.list) {
      if (!e.alive || e.kind === "thing" || !e.model.root.visible) continue;
      const d = Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z);
      if (d < near) {
        near = d;
        // left/right of where you're looking
        const rel = Math.atan2(e.pos.x - camera.position.x, e.pos.z - camera.position.z) - player.yaw;
        pan = -Math.sin(rel);
      }
    }
    const phase = survival.phase;
    const tension = Math.min(1, (near < 7 ? 1 : near < 14 ? 0.75 : near < 26 ? 0.45 : 0) + (phase === "deep" ? 0.15 : phase === "storm" ? 0.25 : 0));
    sfx.atmosphere(dt, { tension, pan, crash: Math.hypot(player.pos.x + 14, player.pos.z - 30), out: state.exited && !world.indoor, night: world.daylight < 0.3, day: world.daylight, rain: weather.raining, snow: world.snow });
    // the score: in a fight when something is close and coming for you
    let fight = lockedOn() ? 0.8 : 0;
    for (const e of enemies.list) {
      if (!e.alive || e.kind === "thing" && !e.provoked) continue;
      const d = Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z);
      if (d < 10 && (e.state !== "chase" || !e.stalk || e.committed)) fight = Math.max(fight, d < 5 ? 1 : 0.75);
    }
    safeRooms.update();
    stealth.stage = state.mode === "story" ? story.stage : "";
    if (running) {
      stealth.update(dt);
      arsenal.update(dt);
      arsenal.keys();
    }
    music.safe = safeRooms.safe;
    music.region = regionAt(player.pos.x, player.pos.z)?.id ?? null;
    music.update(dt, tension, fight, cine.active || !state.exited);
    if (running) caseUpdate(dt);
    reactUpdate(dt, t, fight > 0.7);
  } else music.update(dt, 0, 0, true);
  // the ears go where the camera is; rooms ring, the forest doesn't
  camera.getWorldDirection(earFwd);
  sfx.listen(camera.position, earFwd);
  sfx.room(state.mode !== "title" && !state.exited ? 0.85 : world.indoor ? 0.7 : 0);
  updatePeople(dt);
  crates.update(dt);
  // the weapon's streak through the air, while a melee blow is travelling
  impactCd = Math.max(0, impactCd - dt);
  const wpn = player.model.weapon.children[0] ?? null;
  if (wpn !== trailOn) {
    trailOn = wpn;
    trail.attach(wpn);
  }
  const flying = player.attackT > 0 && !player.gear.ranged && player.attackT > player.swingDur * 0.25 && player.attackT < player.swingDur * 0.8;
  trail.strength = player.combo === 2 || player.gear.allHeavy ? 1 : 0.7;
  trail.update(dt, flying && !player.firstPerson);
  // what the fight leaves on you: blood that spreads as you weaken (slow to go
  // once you're patched up), mud that the rain and the water rinse away
  const hurtNow = 1 - player.hp / player.maxHp;
  const wu = WOUND_U.uWound;
  wu.value += (hurtNow - wu.value) * Math.min(1, dt * (hurtNow > wu.value ? 3 : 0.08));
  WOUND_U.uMud.value = Math.max(0, WOUND_U.uMud.value - dt * (0.004 * world.rain * (world.indoor ? 0 : 1) + (player.wade > 0.2 ? 0.03 : 0)));
  // (a change of clothes brings new cloth: stain it too)
  const pm = player.model;
  if (pm instanceof Person && pm.ready && pm.mats.length && !pm.mats[pm.mats.length - 1].userData.wound) woundify(pm);
  needs.update(dt, player.spd > 5.5 && !player.airborne);
  if (input.tap("KeyH") && !state.paused && state.mode !== "title" && !cine.active) needs.consume();
  // a few crates at each story place, the first time you come near it
  if (state.mode === "story") for (const t of TALES) if (t.built) crates.seed(t.id, t.C.x, t.C.z, LOW ? 3 : 5);
  farlands.update(dt, t, player);
  fx.update(dt, camera);
  if (state.mode !== "title") {
    mapUpdate(dt, running && state.exited !== false);
    if (running && state.exited) {
      regionsUpdate(dt, player.pos.x, player.pos.z);
      historyUpdate(dt);
    }
  }
  // the fire is the one warm sound out here
  if (world.campfire.lit && state.mode !== "title") {
    const d = world.campfire.group.position.distanceTo(player.pos);
    if (d < 14 && Math.random() < dt * 7 * (1 - d / 14)) sfx.crackle(0.05 + 0.2 * (1 - d / 14));
  }

  hud.hp.style.width = `${(player.hp / player.maxHp) * 100}%`;
  hud.st.style.width = `${(player.stamina / player.maxStamina) * 100}%`;
  hud.med.textContent = String(player.medkits);
  hud.shards.textContent = String(save.bank); // what you have to spend
  hud.root.classList.toggle("low", player.hp < player.maxHp * 0.3);
  updateMarker();

  SEE_PLAYER.value.set(player.pos.x, player.pos.y + 1.1, player.pos.z, state.mode === "title" ? 0 : 1);
  post.look(dt, {
    sunDir: world.sunDirNow,
    sunColor: world.sun.color,
    day: world.daylight,
    cloud: world.cloudNow,
    region: state.mode === "title" ? null : gradeRegion(player.pos.x, player.pos.z),
    indoor: world.indoor,
    cine: cine.active || photo.active,
    hurt: player.hurtFlash,
    focus: camera.position.distanceTo(player.pos) * 0.97 + 0.3, // the chest, not the feet
    wet: wetness(),
  });
  farCull.update(dt, camera.position);
  lightBudget?.update(dt, camera.position);
  post.render();
  if (photo.wantShot) photo.capture();
  input.endFrame();
}

applySaved();
renderDesignation();
applyMemories();
world.setCampfire(true);
renderMenu();
renderToken();
renderShop();
token.loadInfo();
tick();
// the world is built and the first frame is up: lift the loading screen
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    const boot = document.getElementById("boot");
    clearInterval((window as unknown as { __bootTips?: number }).__bootTips);
    boot?.classList.add("gone");
    setTimeout(() => boot?.remove(), 900);
  }),
);

// debug / testing hook
(window as unknown as Record<string, unknown>).__afterfall = {
  boss,
  threats,
  files: FILES,
  side: sideQuests,
  lnight: { run, omen: _omen, codeOf, seedOf },
  rhea: { _rhea, trust, trustAdd },
  director: _director,
  road: _road,
  towers: _towers,
  village: _village,
  watch: _watch,
  outer,
  highway,
  evac,
  evacSpots,
  farm,
  farmSpots,
  overpass,
  overSpots,
  kit,
  voice,
  TALES,
  crates,
  WOUND_U,
  woundify,
  needs,
  post,
  gfx,
  drive: drive_,
  solids,
  addSolid,
  setChargePose,
  heightAt,
  solidsDebug: () => solidsDebug(world.scene),
  signsFresh: () => signs.freshCount,
  get stage() {
    return state.mode === "night" ? `night:${night.n}:${night.phase}` : story.stage;
  },
  state,
  player,
  crafted,
  caseTick: caseUpdate,
  throwRattle,
  haptics,
  stealth,
  arsenal,
  safeRooms,
  renderer,
  farCull,
  get reactive() {
    return reactive;
  },
  get underfoot() {
    return foot;
  },
  bounds,
  input,
  enemies,
  world,
  save,
  cine,
  night,
  creator,
  openCreator,
  story: (to?: Parameters<typeof storySkip>[0]) => {
    leaveMenu();
    state.mode = "story";
    if (to) storySkip(to);
    else startStory();
  },
  longNight: () => {
    leaveMenu();
    startLongNight(false);
  },
  nightDebug,
  farlands,
  people: { Person, track, ready: peopleReady },
  PlaneSet,
  scene: world.scene,
  camera,
  spawn: (kind: Parameters<typeof enemies.spawn>[0], x: number, z: number) => enemies.spawn(kind, new THREE.Vector3(x, 0, z), { rise: false }),
  say,
  net,
  enterRoom,
  voiceChat,
  regions: { regionsUpdate, historyUpdate },
  survival,
  supplies,
  economy: { CATALOG, PRICES, quote, purchase, earn },
  tradingPost,
  camp: base,
  sfx,
  fx,
  ch2: chapterTwo,
  storyState: story,
  weather,
};
