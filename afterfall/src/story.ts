// CHAPTER ONE: THE DROP — the scripted campaign.

import { directorInteracts, directorUpdate } from "./director";
import { vignetteInteracts, vignetteUpdate } from "./echo";
import { rheaInteracts, rheaUpdate } from "./rhea";
import { stealth } from "./stealth";
import { arsenal } from "./weapons";
import { boss } from "./boss";
import { applyWorldMemory, memoryStoryUpdate } from "./memory";
import { safeRooms } from "./saferooms";
import * as THREE from "three";
import { Person } from "./people";
import { key } from "./cinematic";
import {
  $,
  bounds,
  camera,
  card,
  cine,
  enemies,
  farlands,
  fade,
  hud,
  type Interact,
  input,
  persist,
  pickupShards,
  pick,
  player,
  runInteractions,
  say,
  setObjective,
  sfx,
  state,
  toast,
  voice,
  wait,
  world,
} from "./ctx";
import { echoProgress, listenEcho, spawnEcho } from "./echo";
import type { Enemy } from "./enemies";
import { PlaneSet } from "./cinesets";
import { showRecords } from "./records";
import { markRegion } from "./regions";
import { CASE_POS, SHAPE_POS, Signs } from "./signs";
import { buildHumanoid, buildSpear, DEFAULT_LOOK } from "./models";
import { save } from "./save";
import * as S from "./script";
import { ARENA, BEACON, BLACKWOOD_X, CAMP, CHOIR_C, heightAt, PYLONS, SETTLEMENT } from "./world";
import { CHOIR_CASE, CHOIR_PIT, inBasin, inChoir, WALL_POS } from "./farlands";
import { choose } from "./choice";
import { evidenceInteracts, setDesignation } from "./history";
import { fileInteracts } from "./files";
import { bindStage, sideInteracts } from "./sidequests";
import { bossFightStart, bossFightWon } from "./achievements";
import { survival } from "./survival";
import { restock, reward } from "./economy";
import { tradingPost } from "./trade";
import { remembers } from "./remembers";
import { buildDiscoveries } from "./discoveries";
import { base } from "./camp";
import { chapterTwo } from "./chapter2";
import { toggleMap } from "./map";
import { RELAYS, road } from "./road";
import { watch } from "./watch";
import { farm } from "./farm";
import { overpass } from "./overpass";
import { kit } from "./storykit";
import "./tales";
import { evac } from "./evac";
import { drive_ } from "./drive";
import { bindVillageStage, village } from "./village";
import { towers } from "./towers";
const SHAPE_X = SHAPE_POS.x;
const SHAPE_Z = SHAPE_POS.z;

type Stage =
  | "intro" | "wake" | "outside" | "signs" | "fire" | "records" | "first" | "night1" | "ch2" | "ambush" | "pylons" | "boss" | "ending"
  | "changed" | "settlement" | "village" | "road" | "watch" | "basin" | "choir" | "finale" | "done";

export const story = {
  stage: "intro" as Stage,
  boss: null as Enemy | null,
  onComplete: () => {},
};

let checkpoint = new THREE.Vector3(0, 0.36, -1.2);
let activePylon = -1;
let pylonSpawned = 0;
let barkCd = 8;
let bossHalf = false;
let bossLow = false;
let firstShardSaid = false;
/** Chapter III opens with one stop at the fire before the towers. */
let breatherDue = false;

// Chapter One set dressing lives in the world for every mode (the tracks are
// still there on the hundredth night).
export const signs = new Signs(world.scene, world.ambulance);
bindStage(() => story.stage);
survival.build(signs);
tradingPost.build(world);
buildDiscoveries();
survival.onHome = () => void firstNightEnd();
survival.onNeedSupplies = () => tradingPost.reveal();
survival.onLoop = (run) => remembers.onLoop(run);
base.build();
base.onMap = () => toggleMap(true);
survival.campRadio = () => base.radioHere;
chapterTwo.build();
chapterTwo.onEnd = () => void chapterThreeOpen();
road.build();
towers.build();
road.onEnd = () => void startWatch();
watch.onEnd = () => startBasin();
bindVillageStage(() => story.stage);
village.build();
village.onEnd = () => {
  village.stop();
  void startRoad();
};
let signStep = 0;
let seenFor = 0;
let fireFoundSaid = false;
let firstHollow: Enemy | null = null;
const AMB_SIDE = new THREE.Vector3(2.8, 0, 0.3);

// Chapters Five to Seven
const late = { walkSaid: false, wallRead: false, talking: false, basinSaid: false, basinT: 0, echoSaid: false, fightDone: false, lightSaid: false, built: false };
const GATE = new THREE.Vector3(SETTLEMENT.x + 21, 0, SETTLEMENT.z);
const CHOIR_V = new THREE.Vector3(CHOIR_C.x, 0, CHOIR_C.z);
GATE.y = heightAt(GATE.x, GATE.z);
CHOIR_V.y = heightAt(CHOIR_V.x, CHOIR_V.z);
const chapter = (id: string) => {
  save.flags.chapter = id;
  persist();
};

// ------------------------------------------------------------------ COLD OPEN
async function coldOpen() {
  cine.begin();
  const caps = $("captions");
  hud.blackout.style.transition = "none";
  hud.blackout.style.opacity = "1";
  sfx.drone(true);
  const beat = 0; // the heart monitor in the cabin carries the pulse now

  // 1. Black. Typed transfer manifest.
  for (const line of S.COLD_OPEN_CAPTIONS) {
    if (cine.skipped) break;
    const el = document.createElement("div");
    el.className = "cap";
    el.textContent = line;
    caps.appendChild(el);
    sfx.beep();
    await cine.wait(1500);
  }
  await cine.wait(500);
  caps.classList.add("out");

  // 2. The flight, on screen: the plane in the clouds, the cockpit, the cabin.
  if (!cine.skipped) {
    const set = new PlaneSet(world.scene, world, save.look ?? DEFAULT_LOOK);
    set.onBeat = () => sfx.monitor();
    let tt = 0;
    cine.onTick = (dt) => {
      tt += dt;
      set.update(dt, tt, voice.busy);
      if (set.shaking) cine.shake = Math.max(cine.shake, 0.12 * set.shaking);
    };
    world.setMood("night");
    hud.blackout.style.transition = "opacity 1.6s ease";
    hud.blackout.style.opacity = "0";
    for (const b of S.COLD_OPEN_BEATS) {
      if (cine.skipped) break;
      for (const c of b.cue ?? []) {
        set.cue(c);
        if (c === "alarm") sfx.alarm();
        if (c === "beep") sfx.beep();
        if (c === "flood") {
          sfx.whoosh();
          sfx.rumble();
        }
      }
      const sh = set.shot(b.shot);
      cine.shot(sh.from, sh.to, sh.dur);
      await cine.say(b.lines);
      if (b.hold) await cine.wait(b.hold * 1000);
    }
    await cine.wait(1200);
    $("flash").classList.add("go");
    await cine.wait(700);
    set.dispose();
    cine.onTick = undefined;
  }
  sfx.drone(false);

  // 3. Cut outside: the sky tears, the plane falls, a Hollow watches.
  // Shot from the open crash scar so the trees frame the sky instead of hiding it.
  const camA = new THREE.Vector3(18, heightAt(18, 46) + 1.6, 46);
  const crash = new THREE.Vector3(-12, 1.5, 31);
  const dir = crash.clone().sub(camA).setY(0).normalize();
  const perp = new THREE.Vector3(-dir.z, 0, dir.x);
  const tearPos = crash.clone().addScaledVector(dir, 110).setY(150);
  const watcher = buildHumanoid({ cloth: 0x3b2e24, skin: 0x8a6a52, pants: 0x2a221c, mask: 0xe8e0cc, eye: 0xff6a20 });
  watcher.weapon.add(buildSpear());
  const wPos = camA.clone().addScaledVector(dir, 3.2).addScaledVector(perp, 1.3);
  wPos.y = heightAt(wPos.x, wPos.z);
  watcher.root.position.copy(wPos);
  watcher.root.rotation.y = Math.atan2(crash.x - wPos.x, crash.z - wPos.z);
  watcher.armR.rotation.x = -0.4;
  world.scene.add(watcher.root);

  if (!cine.skipped) {
    $("flash").classList.add("go");
    hud.blackout.style.transition = "opacity .2s";
    hud.blackout.style.opacity = "0";
    world.skyTear.visible = true;
    world.skyTear.position.copy(tearPos);
    world.skyTear.lookAt(camA);
    world.setMood("night");
    sfx.rumble();

    let t = 0;
    const plane = world.fallingPlane;
    cine.onTick = (dt) => {
      t += dt;
      const open = Math.min(1, t / 3);
      world.skyTear.scale.setScalar(0.05 + open * 1.7);
      world.skyTearMat.uniforms.uOpen.value = open * (t > 9 ? Math.max(0, 1 - (t - 9) / 3) : 1);
      const k = (t - 2.4) / 6.4;
      if (k > 0 && k < 1) {
        if (!plane.visible) {
          plane.visible = true;
          sfx.whoosh();
        }
        const e = k * k; // accelerating dive
        const p = new THREE.Vector3().lerpVectors(tearPos, crash, e);
        p.y += Math.sin(k * Math.PI) * 10;
        const next = new THREE.Vector3().lerpVectors(tearPos, crash, Math.min(1, (k + 0.02) ** 2));
        plane.position.copy(p);
        plane.lookAt(next);
        plane.rotateZ(Math.sin(t * 2) * 0.3 + 0.4);
        plane.scale.setScalar(1);
      } else if (k >= 1 && plane.visible) {
        plane.visible = false;
        sfx.crash();
        cine.shake = 1.2;
        $("flash").classList.remove("go");
        void $("flash").offsetWidth;
        $("flash").classList.add("go");
      }
    };
    await cine.shot(key(camA, tearPos), key(camA.clone().add(new THREE.Vector3(-1, 0.4, -1)), tearPos.clone().lerp(crash, 0.3)), 3.4);
    await cine.shot(
      key(camA.clone().add(new THREE.Vector3(-1, 0.4, -1)), tearPos),
      key(camA.clone().add(new THREE.Vector3(-7, -0.6, -6)), crash),
      5.6,
      { track: () => (plane.visible ? plane.position : crash) },
    );
    // 4. The watcher counts. Over his shoulder, toward the burning wreck.
    const behind = wPos.clone().addScaledVector(dir, -2.4).addScaledVector(perp, 0.9).setY(wPos.y + 1.9);
    const look = crash.clone().setY(2.5);
    const closer = behind.clone().addScaledVector(dir, 0.9).setY(wPos.y + 1.8);
    cine.shot(key(behind, look), key(closer, look), 7);
    await cine.say(S.COLD_OPEN_WATCHERS);
    await cine.wait(400);
  }

  // 5. Title slam.
  if (!cine.skipped) {
    $("titlecard").classList.add("show");
    sfx.sting();
    await cine.wait(4200);
  }
  // Clean end state whether or not the player skipped.
  $("titlecard").classList.remove("show");
  hud.blackout.style.transition = "opacity .6s";
  hud.blackout.style.opacity = "1";
  await wait(650);
  clearInterval(beat);
  sfx.drone(false);
  caps.innerHTML = "";
  caps.classList.remove("out");
  hud.blackout.classList.remove("alarm");
  world.scene.remove(watcher.root);
  world.fallingPlane.visible = false;
  world.skyTear.visible = false;
  cine.end();
}

// ------------------------------------------------------------------ ACT I
export async function startStory() {
  state.mode = "story";
  story.stage = "intro";
  applyWorldMemory();
  state.exited = false;
  player.firstPerson = true;
  player.frozen = true;
  player.pos.set(0, 0.36, -1.2);
  player.yaw = 0;
  world.setMood("night");
  world.setCampfire(false); // the pit is cold until the Long Night
  for (const [id, x, z] of [
    [0, -31, 23],
    [3, -46, 72],
    [10, CAMP.x + 1.6, CAMP.z + 1.2],
  ]) {
    if (!world.ghosts.some((g) => g.echoId === id)) spawnEcho(id, x, z);
  }

  farlands.dressAs(save.look); // the Choir will wear what you're wearing
  survival.reset();
  restock();
  await coldOpen();

  // WAKE
  // Hours have gone by in the dark. You come to before sunrise, in a fog so
  // thick the wreck is the whole world.
  world.setMood("predawn");
  world.snapMood();
  story.stage = "wake";
  state.runStart = state.elapsed;
  hud.root.classList.add("show");
  player.frozen = false;
  player.pitch = 0.35;
  hud.blackout.style.transition = "opacity 4s ease";
  hud.blackout.style.opacity = "0";
  $("blur").classList.add("waking");
  sfx.siren(true);
  setTimeout(() => sfx.siren(false), 6000);
  setObjective("PROLOGUE · WAKE", "Get out.");
  sfx.startAmbience();
  await say(S.WAKE);
  if (story.stage === "wake" && !player.hasAxe) setObjective("PROLOGUE · WAKE", "Take the axe.");
}

async function goOutside() {
  story.stage = "outside";
  checkpoint = new THREE.Vector3(0, 0, 6);
  voice.interrupt();
  // Crane-up reveal of the alien sky.
  cine.begin(false);
  const p = player.pos.clone();
  const from = key(camera.position, p.clone().add(new THREE.Vector3(0, 1.7, 6)));
  const to = key(p.clone().add(new THREE.Vector3(3, 4.5, -6)), p.clone().add(new THREE.Vector3(-30, 40, 80)));
  player.firstPerson = false;
  player.camDist = 5;
  player.model.root.visible = true;
  // the drop from the ambulance's back step: you land in the dirt, knees bent
  if (player.model instanceof Person) void player.model.play("land", 0.7);
  sfx.sting();
  cine.shot(from, to, 4.5);
  await cine.say(S.REVEAL.slice(0, 4));
  cine.end();
  player.pitch = -0.1;
  markRegion("fallsite");
  card("CHAPTER I", "THE FALL", "Something out there is still transmitting", 3000);
  world.setMood("morning", undefined, 0.02); // the sun comes up behind the fog while you walk
  setObjective("I · THE FALL", "Find the signal.");
  await say(S.REVEAL.slice(4));
}

async function beaconFound() {
  story.stage = "signs";
  world.beaconSpent = true; // it said what it had to say
  signStep = -1; // nothing triggers until the recording is done
  checkpoint = BEACON.clone().add(new THREE.Vector3(3, 0, -4));
  setObjective("I · THE FALL", "Listen.");
  await say(S.BLACK_BOX_FIND);
  if (story.stage !== "signs") return;
  await blackBoxFlashback();
  await say(S.BLACK_BOX);
  if (story.stage !== "signs") return;
  startSigns();
}

// ------------------------------------------------------------------ THE SIGNS
// Tracks → marks → breath → a shape → a voice. Then the fire, the records,
// and one Hollow walking into the light.
function startSigns() {
  world.setMood("overcast", undefined, 0.015); // the fog lifts; a flat white day
  story.stage = "signs";
  signStep = 0;
  seenFor = 0;
  checkpoint = new THREE.Vector3(3.5, 0, -3);
  sfx.ambienceTo(0.07, 6); // the wind drops away
  setObjective("I · THE FALL", "Go back to the ambulance.");
}

async function signsSequence(step: number) {
  signStep = step;
  if (step === 1) {
    await say(S.SIGN_TRACKS);
  } else if (step === 2) {
    await say(S.SIGN_MARKS);
    setDesignation(1);
    await wait(1200);
    if (story.stage !== "signs") return;
    sfx.breath(3);
    await wait(2600);
    await say(S.SIGN_BREATH);
    if (story.stage !== "signs") return;
    // something moving between the trees: a branch, a few steps, then nothing
    sfx.twig(0.32);
    await wait(900);
    sfx.steps(3, 0.16);
    await wait(1800);
    if (story.stage !== "signs") return;
    signs.showShape(true);
    signStep = 3;
    setObjective("I · THE FALL", "Look around.");
  } else if (step === 4) {
    await say(S.SIGN_SHAPE.slice(0, 2));
    signs.showShape(false); // gone between one look and the next
    sfx.ambienceTo(0.02, 0.4);
    await say(S.SIGN_SHAPE.slice(2));
    await wait(900);
    await say(S.SIGN_VOICE);
    if (story.stage !== "signs") return;
    sfx.ambienceTo(0.1, 4);
    story.stage = "fire";
    checkpoint = CAMP.clone().add(new THREE.Vector3(-2, 0, -2));
    setObjective("I · THE FALL", "Light the fire.");
    world.setMood("sunset", undefined, 0.03); // the light goes while you build it
  }
}

async function readRecords() {
  story.stage = "first";
  player.frozen = true;
  hud.prompt.classList.remove("show");
  await showRecords();
  setDesignation(2);
  reward("records");
  player.frozen = false;
  setObjective("I · THE FALL", "Patient 10001. Active.");
  await say(S.RECORDS_READ);
  if (story.stage !== "first") return;
  spawnFirstHollow(true);
}

/** One of them walks into the firelight. Not a wave: one. */
async function spawnFirstHollow(cinematic: boolean) {
  const dir = new THREE.Vector3(SHAPE_X - CAMP.x, 0, SHAPE_Z - CAMP.z).normalize();
  const at = CAMP.clone().addScaledVector(dir, 15);
  firstHollow = enemies.spawn("hollow", at, { rise: false, speedMul: 0.55, hpMul: 1.4 });
  // not a monster running at you: someone at the edge of the light who can't
  // decide, until they can
  firstHollow.stalk = true;
  firstHollow.classic = true; // the first one keeps its own ways
  firstHollow.windup = 0.7;
  firstHollow.courage = -0.2;
  firstHollow.bold = 2.4;
  barkCd = 14; // let it speak its own line first
  setObjective("I · THE FALL", "It's coming into the light.");
  sfx.ambienceTo(0.03, 1);
  // It stops where the firelight ends and stares in. It holds its head, the
  // way somebody does with a migraine. Looks back toward the plane. Then it
  // remembers what it is, and comes fast.
  const h = firstHollow;
  enemies.holdT = cinematic ? 9 : 5;
  window.setTimeout(() => {
    if (h.alive && "play" in h.model) void (h.model as { play: (c: string, s: number) => Promise<void> }).play("hitHead", 0.4);
  }, cinematic ? 4200 : 1500);
  window.setTimeout(() => {
    if (h.alive && enemies.holdT > 0) h.yaw = Math.atan2(BEACON.x - h.pos.x, BEACON.z - h.pos.z);
  }, cinematic ? 6600 : 3000);
  window.setTimeout(() => {
    if (h.alive) h.speed *= 2.0; // the walk breaks into a lope
  }, (cinematic ? 9 : 5) * 1000);
  if (!cinematic) return;
  cine.begin(false);
  const eye = player.pos.clone().addScaledVector(dir, -2.2).add(new THREE.Vector3(0.6, 1.7, 0));
  const look = at.clone().setY(at.y + 1.4);
  cine.shot(key(eye, look), key(eye.clone().addScaledVector(dir, 0.8), look), 4.2);
  await cine.say(S.FIRST_HOLLOW);
  cine.end();
}

async function firstHollowDown() {
  firstHollow = null;
  reward("firstHollow");
  sfx.ambienceTo(0.18, 3);
  await say(S.FIRST_HOLLOW_DOWN);
  if (story.stage !== "first") return;
  startFirstNight();
}

// ------------------------------------------------------------------ THE FIRST NIGHT
/** Keep the fire until dawn (survival.ts runs the night itself). */
function startFirstNight() {
  story.stage = "night1";
  chapter("night1");
  checkpoint = CAMP.clone().add(new THREE.Vector3(-2, 0, -2));
  survival.begin();
}

/** Home at dawn. She's relieved. Then she says one thing too many. */
async function firstNightEnd() {
  if (story.stage !== "night1") return;
  voice.interrupt();
  voice.static = 0;
  player.frozen = true;
  hud.prompt.classList.remove("show");
  cine.begin(false);
  const f = CAMP.clone().setY(CAMP.y + 0.9);
  const side = new THREE.Vector3(Math.sin(player.yaw + 1.9), 0, Math.cos(player.yaw + 1.9));
  const eye = f.clone().addScaledVector(side, 4.6).add(new THREE.Vector3(0, 0.7, 0));
  cine.shot(key(eye, f), key(eye.clone().addScaledVector(side, -0.9).add(new THREE.Vector3(0, -0.2, 0)), f.clone().lerp(player.pos.clone().setY(player.pos.y + 1.3), 0.5)), 26);
  await wait(1200);
  await cine.say(S.FIRST_NIGHT_END);
  await wait(2600); // and then nothing
  sfx.staticBurst(1.2, 0.08);
  await card("END OF CHAPTER I", "THE FALL", "", 4200);
  await fade(1, 1400);
  // on black, one line, held: the question Chapter Two begins with
  const q = $("question");
  q.textContent = S.CHAPTER_ONE_QUESTION;
  q.classList.add("show");
  await wait(4600);
  q.classList.remove("show");
  await wait(900);
  survival.end();
  reward("firstNight");
  restock(); // whoever keeps the table came by in the night
  cine.end();
  player.frozen = false;
  // you kept it until dawn
  world.setMood("dawn");
  world.snapMood();
  player.pos.copy(CAMP).add(new THREE.Vector3(-2, 0, -2.5));
  player.pos.y = heightAt(player.pos.x, player.pos.z);
  await wait(600);
  void fade(0, 1600);
  startChapterTwo();
}

/** The recording plays over what it describes: Okafor alone at the stick. */
async function blackBoxFlashback() {
  cine.begin();
  document.body.classList.add("flashback");
  const set = new PlaneSet(world.scene, world, save.look ?? DEFAULT_LOOK);
  set.flashback();
  set.onBeat = () => sfx.monitor();
  let tt = 0;
  cine.onTick = (dt) => {
    tt += dt;
    set.update(dt, tt, voice.busy);
    cine.shake = Math.max(cine.shake, 0.06);
  };
  sfx.alarm();
  const shots = ["okaforClose", "dezSeat", "cabinAlarm", "okaforClose"];
  for (let i = 0; i < S.BLACK_BOX_LOG.length; i++) {
    if (cine.skipped) break;
    const sh = set.shot(shots[i] ?? "okaforClose");
    cine.shot(sh.from, sh.to, sh.dur);
    await cine.say([S.BLACK_BOX_LOG[i]]);
  }
  set.dispose();
  document.body.classList.remove("flashback");
  cine.end();
}

// ------------------------------------------------------------------ ACT II
/** Chapter II: something has been keeping track of you (chapter2.ts runs it). */
function startChapterTwo() {
  story.stage = "ch2";
  chapter("ch2");
  checkpoint = CAMP.clone().add(new THREE.Vector3(-2, 0, -2));
  world.campfire.lit = true;
  card("CHAPTER II", "THE THING IN THE DARK", "Something walked round the fire", 3200);
  world.setMood("morning", undefined, 0.02); // morning finds the prints
  chapterTwo.start();
}

/** Out of the black at the camera: Rhea's back, and the towers are next. */
async function chapterThreeOpen() {
  voice.static = 0;
  reward("ambush");
  await card("CHAPTER III", "WHAT THEY BUILT", "", 3400);
  world.setMood("overcast", undefined, 0.03); // grey and still; the sun waits for the talk at the fire
  startPylons();
  sfx.ambienceTo(0.16, 3);
  void fade(0, 2200);
  await wait(1200);
  await say(S.CH3_OPEN);
}

function startPylons() {
  story.stage = "pylons";
  chapter("pylons");
  activePylon = -1;
  breatherDue = !save.flags.breather;
  setObjective("III · WHAT THEY BUILT", breatherDue ? "Get back to your fire." : "Wake the towers (0/3).");
}

/** One minute where nothing is chasing anybody: you, the fire, Rhea on the
 *  radio, and the first thing either of you has said that's true. */
async function fireBreather() {
  breatherDue = false;
  save.flags.breather = true;
  persist();
  world.setCampfire(true);
  const fire = CAMP.clone().setY(heightAt(CAMP.x, CAMP.z) + 0.7);
  const mid = player.pos.clone().lerp(fire, 0.5).setY(fire.y + 0.3);
  const away = player.pos.clone().sub(CAMP).setY(0).normalize();
  const side = new THREE.Vector3(-away.z, 0, away.x);
  const eye = (s: number, d: number, h: number) => mid.clone().addScaledVector(side, s * d).addScaledVector(away, -d * 0.55).setY(mid.y + h);
  cine.begin(false);
  sfx.ambienceTo(0.07, 3);
  cine.shot(key(eye(1, 5.6, 0.7), mid), key(eye(0.55, 4.4, 0.4), mid), 90);
  await cine.say(S.CH3_BREATHER);
  cine.end();
  sfx.ambienceTo(0.16, 4);
  world.setMood("day", undefined, 0.03); // and then the sun gets through, for the first time
  setObjective("III · WHAT THEY BUILT", "Wake the towers (0/3).");
}

async function pylonLit(i: number) {
  const lit = world.pylons.filter((p) => p.lit).length;
  reward("tower", false);
  sfx.charge();
  sfx.sting();
  toast(`Tower ${lit}/3 resonating`);
  checkpoint = PYLONS[i].clone().add(new THREE.Vector3(0, 0, -8));
  activePylon = -1;
  setObjective("III · WHAT THEY BUILT", `Wake the towers (${lit}/3).`);
  if (lit === 3) {
    story.stage = "boss";
    chapter("boss");
    checkpoint = ARENA.clone().add(new THREE.Vector3(0, 0, -34));
    sfx.rumble();
    setObjective("IV · PATIENT ONE", "Follow the beams.");
  }
  await say(S.PYLON_LIT[lit - 1]);
}

// ------------------------------------------------------------------ ACT III
async function spawnBoss() {
  // a retry starts at the phase you reached: don't replay what's been said
  bossHalf = boss.best >= 2;
  bossLow = boss.best >= 3;
  world.setMood("storm", undefined, 0.15); // he brings the weather with him
  const resumed = boss.best >= 2;
  bossFightStart();
  const b = enemies.spawn("warden", ARENA.clone());
  story.boss = b;
  boss.start(b);
  sfx.roar();
  cine.begin(false);
  const look = ARENA.clone().add(new THREE.Vector3(0, 3.5, 0));
  card("CHAPTER IV", "PATIENT ONE", "He was here first", 3200);
  await cine.shot(
    key(ARENA.clone().add(new THREE.Vector3(5, 1.2, -11)), look),
    key(ARENA.clone().add(new THREE.Vector3(2.5, 0.8, -8)), look.clone().add(new THREE.Vector3(0, 1.5, 0))),
    3.6,
  );
  cine.end();
  hud.bossBar.classList.add("show");
  // a retry picks up where you fell: his name, the objective and the words so far stand
  if (resumed) return;
  hud.bossName.textContent = "THE WARDEN · PATIENT ONE";
  setObjective("IV · PATIENT ONE", "Survive him. Dodge the red ring.");
  await say(S.WARDEN_INTRO);
}

async function bossDefeated() {
  story.stage = "ending";
  bossFightWon();
  boss.defeated();
  reward("warden");
  hud.bossBar.classList.remove("show");
  state.slowMo = 0.25;
  setTimeout(() => (state.slowMo = 1), 1600);
  voice.interrupt();
  setObjective("EPILOGUE", "The rift is opening…");
  await say(S.WARDEN_DEATH);
  // Orbit the opening rift.
  cine.begin(false);
  const r = world.rift.position.clone();
  let a = -0.6;
  cine.onTick = (dt) => {
    world.riftOpen = Math.min(1, world.riftOpen + dt * 0.35);
    a += dt * 0.08;
  };
  sfx.rumble();
  const around = (ang: number, d: number, h: number) => r.clone().add(new THREE.Vector3(Math.sin(ang) * d, h - 6, -Math.cos(ang) * d));
  cine.shot(key(around(-0.6, 30, 2), r), key(around(0.5, 20, 0), r), 14);
  await cine.say(S.EPILOGUE);
  void a;
  cine.onTick = undefined;
  // Ines steps out from behind the stones
  if (!cine.skipped) {
    const ip = player.pos.clone().add(new THREE.Vector3(4.5, 0, 4));
    farlands.placeInes(ip, player.pos);
    farlands.ines.h.root.visible = true;
    // a two-shot from the side: you, her, the stones and the open rift behind
    const dir = ip.clone().sub(player.pos).setY(0).normalize();
    const perp = new THREE.Vector3(-dir.z, 0, dir.x);
    const mid = player.pos.clone().lerp(ip, 0.5);
    const look = mid.clone().setY(heightAt(mid.x, mid.z) + 1.4);
    const eye = mid.clone().addScaledVector(perp, 5.2).addScaledVector(dir, -1.2).setY(look.y + 0.4);
    sfx.ghost();
    cine.shot(key(eye, look), key(eye.clone().addScaledVector(perp, -1.2), look), 30);
    await cine.say(S.INES_MEET);
  }
  cine.end();
  startChanged();
}

// ------------------------------------------------------------------ CHAPTER FIVE: THE CHANGED
function startChanged() {
  story.stage = "changed";
  chapter("changed");
  world.riftOpen = 1;
  world.setMood("golden", undefined, 0.02); // late light through the Blackwood
  farlands.setLive(true); // her fire's going: you'll see it through the trees
  farlands.placeInes(null);
  checkpoint = ARENA.clone().add(new THREE.Vector3(0, 0, -30));
  card("CHAPTER V", "THE PEOPLE WHO CAME BEFORE", "Someone keeps a fire in the Blackwood", 3200);
  setObjective("V · THE PEOPLE WHO CAME BEFORE", "Find their fire.");
}

async function arriveSettlement() {
  story.stage = "settlement";
  save.flags.settlementFound = true;
  persist();
  checkpoint = GATE.clone().add(new THREE.Vector3(-6, 0, 0));
  setObjective("V · THE PEOPLE WHO CAME BEFORE", "Sit with Teo.");
  await say(S.SETTLEMENT_ARRIVE);
}

async function fireTalk() {
  late.talking = true;
  const f = farlands.teo.pos.clone();
  const c = new THREE.Vector3(SETTLEMENT.x, f.y + 1.2, SETTLEMENT.z);
  cine.begin(false);
  const orbit = (a: number, d: number) => new THREE.Vector3(c.x + Math.cos(a) * d, c.y + 0.6, c.z + Math.sin(a) * d);
  cine.shot(key(orbit(0.6, 6), c), key(orbit(2.2, 5), c), 70);
  await cine.say(S.FIRE_TALK);
  const pick = await choose("Your wristband", "Leave it on the wall. Stay a person.", "Keep it. Find out what it opens.");
  save.flags.band = pick === 0 ? "left" : "kept";
  persist();
  if (pick === 0) {
    farlands.leaveBand();
    sfx.pickup();
  }
  await cine.say(pick === 0 ? S.CHOICE_LEFT : S.CHOICE_KEPT);
  cine.end();
  void startVillage();
}

// ------------------------------------------------------------------ INTERLUDE: THE VILLAGE THAT WAITED
async function startVillage(resumed = false) {
  story.stage = "village";
  chapter("village");
  if (!resumed) {
    // a fresh visit (New Game+ walks it again); what you chose stays in the world till then
    delete save.flags.lowPhase;
    delete save.flags.lowMem;
    persist();
  }
  farlands.setLive(true);
  checkpoint = GATE.clone().add(new THREE.Vector3(-6, 0, 0));
  world.setMood("deep", undefined, resumed ? 1 : 0.03);
  if (!resumed) card("INTERLUDE", "THE VILLAGE THAT WAITED", "Every clock has stopped", 3200);
  await village.start(resumed);
  if (!resumed) await say(S.VILLAGE_OPEN);
}

// ------------------------------------------------------------------ INTERLUDE: THE LONG ROAD
async function startRoad(resumed = false) {
  story.stage = "road";
  chapter("road");
  if (!resumed) {
    delete save.flags.roadRelays; // a fresh walk (New Game+ walks it again)
    delete save.flags.roadTape;
    persist();
  }
  farlands.setLive(true);
  checkpoint = GATE.clone();
  if (!resumed) card("INTERLUDE", "THE LONG ROAD", "Three boxes in the dark", 3200);
  await road.start(resumed);
}

// ------------------------------------------------------------------ INTERLUDE: THE WATCH
async function startWatch(resumed = false) {
  road.stop();
  story.stage = "watch";
  chapter("watch");
  if (!resumed) {
    // a fresh climb (New Game+ climbs it again); the lamp stays as you left it till then
    for (const k of ["watchTyped", "watchPencil", "watchLast", "watchLamp"]) delete save.flags[k];
    persist();
  }
  farlands.setLive(true);
  checkpoint = RELAYS[2].clone().add(new THREE.Vector3(-3, 0, -3));
  if (!resumed) card("INTERLUDE", "THE WATCH", "Somebody kept count", 3200);
  await watch.start(resumed);
}

// ------------------------------------------------------------------ CHAPTER SIX: THE RIFT BASIN
function startBasin() {
  road.stop();
  watch.stop();
  story.stage = "basin";
  chapter("basin");
  world.basinOpen = true;
  save.flags.basinOpen = true;
  persist();
  farlands.setLive(true);
  world.riftOpen = 1;
  late.basinSaid = late.echoSaid = late.fightDone = late.lightSaid = false;
  late.basinT = 0;
  checkpoint = ARENA.clone().add(new THREE.Vector3(0, 0, 14));
  card("CHAPTER VI", "THE DOOR", "It has been waiting", 3200);
  setObjective("VI · THE DOOR", "Follow the white light.");
}

function basinUpdate(dt: number) {
  const p = player.pos;
  if (inBasin(p.x, p.z)) {
    late.basinT += dt;
    if (!late.basinSaid) {
      late.basinSaid = true;
      farlands.ghostOn = true;
      checkpoint = new THREE.Vector3(0, 0, 206);
      void say(S.BASIN_ENTER).then(() => {
        const tape = save.flags.roadTape;
        if (tape && story.stage === "basin") void say(tape === "played" ? S.BASIN_ROAD_PLAYED : S.BASIN_ROAD_KEPT);
        const lamp = save.flags.watchLamp;
        if (lamp && story.stage === "basin") window.setTimeout(() => { if (story.stage === "basin" && !voice.busy) void say(lamp === "out" ? S.BASIN_WATCH_OUT : S.BASIN_WATCH_ON); }, 9000);
      });
    }
    if (!late.echoSaid && late.basinT > 12 && !voice.busy) {
      late.echoSaid = true;
      say(S.BASIN_ECHO);
    }
  }
  if (!late.fightDone && p.z > 246) {
    late.fightDone = true;
    checkpoint = new THREE.Vector3(p.x, 0, 240);
    say(S.BASIN_FIGHT);
    sfx.roar();
    enemies.spawnAround(p, 2, 12, 16, "shaman");
    enemies.spawnAround(p, 2, 10, 14, "hollow");
    for (let i = 0; i < 2; i++) enemies.spawn("thing", new THREE.Vector3(p.x + (i ? 13 : -13), 0, p.z + 9), { rise: false }).provoked = true;
  }
  if (!late.lightSaid && p.z > 278 && !voice.busy) {
    late.lightSaid = true;
    say(S.BASIN_LIGHT);
  }
  if (inChoir(p.x, p.z)) enterChoir();
}

// ------------------------------------------------------------------ CHAPTER SEVEN: THE CHOIR
async function enterChoir() {
  story.stage = "choir";
  late.built = false;
  enemies.clear();
  farlands.ghostOn = false;
  checkpoint = CHOIR_V.clone().add(new THREE.Vector3(0, 0, -14));
  voice.interrupt();
  card("CHAPTER VII", "PATIENT 10001", "", 3600);
  cine.begin(false);
  const c = CHOIR_V.clone().setY(CHOIR_V.y + 1.4);
  const ring = (a: number, d: number, h: number) => new THREE.Vector3(c.x + Math.cos(a) * d, c.y + h, c.z + Math.sin(a) * d);
  cine.shot(key(ring(-1.9, 19, 1.5), c), key(ring(-1.2, 15, 0.6), c), 60);
  await cine.say(save.flags.band === "left" ? S.CHOIR_GREET_LEFT : S.CHOIR_GREET_KEPT);
  await cine.say(S.CHOIR_TRUTH);
  cine.end();
  setObjective("VII · PATIENT 10001", "Build the fire.");
}

async function writeItDown() {
  story.stage = "finale";
  player.frozen = true;
  hud.prompt.classList.remove("show");
  await showRecords(true);
  player.frozen = false;
  setObjective("", "");
  await say(S.CHOIR_WRITTEN);
  await say(save.flags.band === "left" ? S.CHOIR_AGAIN_LEFT : S.CHOIR_AGAIN_KEPT);
  await finale();
}

/** Back on the plane. The first scene, the second time you hear it. */
async function finale() {
  cine.begin(false);
  const flash = $("flash");
  flash.classList.remove("go");
  void flash.offsetWidth;
  flash.classList.add("go");
  sfx.whoosh();
  await wait(500);
  player.pos.set(0, 0.36, -1.2); // out of the white, so the plane isn't fogged
  world.zoneMood = null;
  const set = new PlaneSet(world.scene, world, save.look ?? DEFAULT_LOOK);
  set.onBeat = () => sfx.monitor();
  let tt = 0;
  cine.onTick = (dt) => {
    tt += dt;
    set.update(dt, tt, voice.busy);
  };
  world.setMood("night");
  world.snapMood();
  const sh = (id: string) => {
    const k = set.shot(id);
    cine.shot(k.from, k.to, k.dur);
  };
  sh("cabinWide");
  await wait(2600);
  sh("rheaClose");
  await cine.say(S.ENDING_PLANE);
  await wait(900);
  // the beat the whole story turned on: this time it doesn't jump
  set.cue("monitorCalm");
  sh("monitor");
  await wait(2400);
  sh("rheaClose");
  await cine.say(S.ENDING_WHISPER);
  await wait(1400);
  hud.blackout.style.transition = "opacity 1.2s";
  hud.blackout.style.opacity = "1";
  await wait(1400);
  set.dispose();
  cine.onTick = undefined;
  $("titlecard").classList.add("show");
  sfx.sting();
  await wait(4600);
  $("titlecard").classList.remove("show");
  story.stage = "done";
  save.storyDone = true;
  delete save.flags.chapter;
  const ng = Number(save.flags.ngRun ?? 0);
  if (ng) save.ngCleared = Math.max(save.ngCleared, ng);
  delete save.flags.ngRun;
  persist();
  cine.end();
  story.onComplete();
}

// ------------------------------------------------------------------ interactions
const interacts: Interact[] = [
  {
    pos: () => new THREE.Vector3(-1.0, 0.36, 1.6),
    r: 1.6,
    label: "Take the fire axe",
    when: () => story.stage === "wake" && !player.hasAxe,
    run: () => {
      player.equipAxe();
      world.axeProp.visible = false;
      sfx.pickup();
      toast("Fire axe. Left mouse or F to swing. The third hit in a row is heavy.", 3500);
      setObjective("PROLOGUE · WAKE", "Open the doors.");
      voice.interrupt();
      say(S.TAKE_AXE);
    },
  },
  {
    pos: () => new THREE.Vector3(0, 0.36, 3.0),
    r: 1.7,
    label: "Kick open the rear doors",
    when: () => story.stage === "wake" && player.hasAxe && world.doorsTarget === 0,
    run: () => {
      world.doorsTarget = 1;
      sfx.door();
      player.shake = 0.3;
      setObjective("PROLOGUE · WAKE", "Step outside.");
    },
  },
  {
    pos: () => BEACON,
    r: 2.6,
    label: "Play the black box",
    when: () => story.stage === "outside",
    run: () => {
      sfx.beep();
      beaconFound();
    },
  },
  {
    pos: () => CAMP,
    r: 3.2,
    label: "Light the fire",
    when: () => story.stage === "fire",
    run: async () => {
      story.stage = "records";
      world.setCampfire(true);
      sfx.ignite();
      sfx.ambienceTo(0.16, 3);
      setObjective("I · THE FALL", "Read the case.");
      voice.interrupt();
      await say(S.FIRE_LIT);
    },
  },
  {
    pos: () => CASE_POS,
    r: 2.0,
    label: "Read the Meridian records",
    when: () => story.stage === "records" && !voice.busy,
    run: () => {
      readRecords();
    },
  },
  {
    pos: () => WALL_POS,
    r: 2.6,
    label: "Read the wristband wall",
    when: () => story.stage === "settlement" && !late.wallRead && !late.talking,
    run: () => {
      late.wallRead = true;
      voice.interrupt();
      say(S.WRISTBAND_WALL);
    },
  },
  {
    pos: () => farlands.teo.pos,
    r: 2.8,
    label: "Sit by the fire",
    when: () => story.stage === "settlement" && !late.talking,
    run: () => {
      voice.interrupt();
      fireTalk();
    },
  },
  {
    pos: () => CHOIR_PIT,
    r: 2.6,
    label: "Build the fire",
    when: () => story.stage === "choir" && !late.built && !cine.active,
    run: async () => {
      late.built = true;
      farlands.buildPit();
      sfx.door();
      await wait(700);
      farlands.lightPit();
      sfx.ignite();
      setObjective("VII · PATIENT 10001", "Write it down.");
      await say(S.CHOIR_BUILD);
    },
  },
  {
    pos: () => CHOIR_CASE,
    r: 2.2,
    label: "Write it down",
    when: () => story.stage === "choir" && late.built && !voice.busy,
    run: () => {
      writeItDown();
    },
  },
  ...PYLONS.map((p, i) => ({
    pos: () => p,
    r: 6,
    label: "Touch the tower",
    when: () => story.stage === "pylons" && !breatherDue && activePylon === -1 && !world.pylons[i].lit,
    run: () => {
      activePylon = i;
      pylonSpawned = 0;
      world.pylons[i].charge = 0.01;
      sfx.charge();
      enemies.spawnAround(p, 3, 14, 20, i === 2 ? "runner" : "hollow");
      const intro = towers.begin(i);
      void (async () => {
        if (i === 0) await say(S.PYLON_TOUCH);
        if (intro) await say(intro);
      })();
      setObjective("III · WHAT THEY BUILT", towers.status());
    },
  })),
];

/** Echo interaction picks whichever ghost is closest. */
function echoInteract(): Interact | null {
  let best = null;
  let bd = Infinity;
  for (const g of world.ghosts) {
    const d = Math.hypot(g.pos.x - player.pos.x, g.pos.z - player.pos.z);
    if (d < bd) {
      bd = d;
      best = g;
    }
  }
  if (!best) return null;
  const g = best;
  return { pos: () => g.pos, r: 2.4, label: `Listen to the Echo <span class="dim">${echoProgress()}</span>`, when: () => state.exited, run: () => listenEcho(g) };
}

// ------------------------------------------------------------------ hooks
export function storyOnDeath(e: Enemy) {
  if (e.kind === "warden" && state.mode === "story") bossDefeated();
  if (e === firstHollow && state.mode === "story") firstHollowDown();
}

export async function storyPlayerDown() {
  state.dead = true;
  voice.interrupt();
  survival.onPlayerDeath(); // what you carried stays where you fell (half of it)
  if (story.stage === "night1") {
    // the night doesn't end. It begins again.
    await fade(1, 1600);
    enemies.clear();
    player.pos.copy(CAMP).add(new THREE.Vector3(-1.6, 0, -2.6));
    player.pos.y = bounds.groundAt(player.pos.x, player.pos.z);
    player.yaw = Math.random() * 6.28;
    player.hp = player.maxHp;
    player.medkits = Math.max(player.medkits, 1);
    player.invuln = 3;
    survival.loopNight();
    state.dead = false;
    $("blur").classList.remove("waking");
    void $("blur").offsetWidth;
    $("blur").classList.add("waking");
    await wait(900);
    void fade(0, 2600);
    return;
  }
  // Not GAME OVER. The world resets, and some of it doesn't.
  //   kept:  the map, the records, Echoes, what you found, the camp, what you know
  //   lost:  where you were, what you carried (half of it lies where you fell),
  //          the small caches (they're somewhere else now), the objective
  const deaths = Number(save.flags.deaths ?? 0) + 1;
  save.flags.deaths = String(deaths);
  persist();
  applyWorldMemory(); // one more mark on the ambulance, one more band by the fire
  await fade(1, 1600);
  enemies.clear();
  // the first chapters wake you at the fire (the shelter, once it's up); later
  // ones at the last place you made it to
  const home = ["first", "records", "ch2"].includes(story.stage);
  const shelter = base.built("shelter") ? base.slots.find((s) => s.p.id === "shelter")!.pos : null;
  const kw = kit.wake(); // a story fight out in the world, or the last fire you sat at near here
  const wake = kw ? kw : home ? (shelter ? shelter.clone().add(new THREE.Vector3(0, 0, -1.4)) : CAMP.clone().add(new THREE.Vector3(-1.6, 0, -2.6))) : checkpoint;
  player.pos.copy(wake);
  player.pos.y = bounds.groundAt(wake.x, wake.z);
  player.yaw = Math.atan2(CAMP.x - wake.x, CAMP.z - wake.z) || player.yaw;
  player.hp = player.maxHp;
  player.medkits = Math.max(player.medkits, 1);
  player.invuln = 3;
  survival.reroll();
  if (home) {
    world.campfire.lit = true; // burning when you wake. You didn't feed it.
    world.campfire.hp = world.campfire.maxHp;
  }
  remembers.onDeath(deaths);
  if (story.stage === "ch2") chapterTwo.onDeath(deaths);
  if (story.stage === "road") road.onDeath();
  if (story.stage === "watch") watch.onDeath();
  if (story.stage === "village") village.onDeath();
  if (story.stage === "first") spawnFirstHollow(false);

  if (story.stage === "basin" && late.fightDone && checkpoint.z >= 240) late.fightDone = false; // the fight comes again
  if (story.stage === "pylons" && activePylon >= 0) {
    // the puzzle keeps what you solved; the tower dims until you touch it again
    world.pylons[activePylon].charge = 0;
    towers.onDeath();
    activePylon = -1;
    setObjective("III · WHAT THEY BUILT", `Wake the towers (${world.pylons.filter((p) => p.lit).length}/3).`);
  }
  if (story.stage === "boss" && story.boss) {
    story.boss = null;
    hud.bossBar.classList.remove("show");
    setObjective("IV · PATIENT ONE", "Return to the stone circle.");
  }
  state.dead = false;
  $("blur").classList.remove("waking");
  void $("blur").offsetWidth;
  $("blur").classList.add("waking");
  await wait(900);
  void fade(0, 2600);
}

export function storyTarget(): THREE.Vector3 | null {
  switch (story.stage) {
    case "outside":
      return BEACON;
    case "signs":
      return signStep >= 0 && signStep < 2 ? AMB_SIDE : null;
    case "fire":
      return CAMP;
    case "changed":
      return GATE;
    case "settlement":
      return late.talking ? null : farlands.teo.pos;
    case "village":
      return village.target() ?? farlands.teo.pos;
    case "road":
      return road.target() ?? ARENA;
    case "watch":
      return watch.target() ?? ARENA;
    case "basin":
      return CHOIR_V;
    case "choir":
      return late.built ? CHOIR_CASE : CHOIR_PIT;
    case "records":
      return CASE_POS;
    case "night1":
      return survival.target();
    case "ch2":
      return chapterTwo.target();
    case "pylons": {
      if (breatherDue) return CAMP;
      if (activePylon >= 0) return null;
      let best: THREE.Vector3 | null = null;
      let bd = Infinity;
      for (const p of world.pylons) {
        if (p.lit) continue;
        const d = p.pos.distanceTo(player.pos);
        if (d < bd) {
          bd = d;
          best = p.pos;
        }
      }
      return best;
    }
    case "boss":
      return story.boss ? null : ARENA;
    default:
      return null;
  }
}

export function storyUpdate(dt: number) {
  if (state.exited) memoryStoryUpdate(dt);
  rheaUpdate(dt);
  vignetteUpdate(dt);
  directorUpdate(dt);
  if (player.hp <= 0 && !state.dead) {
    storyPlayerDown();
    return;
  }

  if (story.stage === "wake" && !state.exited && player.pos.z > 3.9) {
    state.exited = true;
    goOutside();
  }

  const echo = echoInteract();
  const sv = [...(story.stage === "ch2" ? chapterTwo.interacts() : []), ...(story.stage === "road" ? road.interacts() : []), ...(story.stage === "watch" ? watch.interacts() : []), ...(story.stage === "village" ? village.interacts() : []), ...(story.stage === "pylons" ? towers.interacts() : []), ...survival.interacts(story.stage), ...tradingPost.interacts(), ...(state.exited ? base.interacts(story.stage) : []), ...(state.exited ? safeRooms.interacts(String(save.flags.chapter ?? story.stage)) : [])];
  const quiet = [...stealth.interacts(), ...arsenal.interacts()];
  const finds = [...evidenceInteracts(), ...fileInteracts(), ...sideInteracts(world.scene), ...(state.exited ? evac.interacts() : []), ...(state.exited ? drive_.interacts() : []), ...(state.exited ? farm.interacts() : []), ...(state.exited ? overpass.interacts() : []), ...kit.interacts(), ...rheaInteracts(), ...vignetteInteracts(), ...directorInteracts()];
  runInteractions(echo ? [...quiet, ...interacts, ...sv, ...finds, echo] : [...quiet, ...interacts, ...sv, ...finds]);
  survival.update(dt, story.stage);
  evac.update(dt);
  farm.update(dt);
  overpass.update(dt);
  kit.update(dt);
  if (story.stage === "night1") remembers.update(dt);
  base.update(dt);
  tradingPost.update(dt);

  if (state.exited)
    pickupShards(() => {
      if (!firstShardSaid) {
        firstShardSaid = true;
        say(S.FIRST_SHARD);
      }
    });

  signs.update(dt, state.elapsed);
  if (story.stage === "signs" && signStep >= 0 && !cine.active) {
    const p = player.pos;
    if (signStep === 0 && signs.nearTrack(p) < 1.6) signsSequence(1);
    else if (signStep <= 1 && !voice.busy && Math.hypot(p.x - AMB_SIDE.x, p.z - AMB_SIDE.z) < 2.6) signsSequence(2);
    else if (signStep === 3) {
      seenFor += signs.shapeSeen(camera) ? dt : 0;
      if (seenFor > 0.9 || (signs.shapeT > 14 && !voice.busy)) signsSequence(4);
    }
  }
  if (story.stage === "fire" && !fireFoundSaid && !voice.busy && Math.hypot(player.pos.x - CAMP.x, player.pos.z - CAMP.z) < 6) {
    fireFoundSaid = true;
    say(S.FIRE_FOUND);
  }

  if (story.stage === "pylons" && breatherDue && !cine.active && !voice.busy && Math.hypot(player.pos.x - CAMP.x, player.pos.z - CAMP.z) < 5) void fireBreather();

  if (story.stage === "changed") {
    if (!late.walkSaid && player.pos.x < BLACKWOOD_X && !voice.busy) {
      late.walkSaid = true;
      say(S.CHANGED_WALK);
    }
    if (Math.hypot(player.pos.x - SETTLEMENT.x, player.pos.z - SETTLEMENT.z) < 19) arriveSettlement();
  }
  if (story.stage === "basin") basinUpdate(dt);
  village.update(dt);
  if (story.stage === "village" && village.checkpoint) checkpoint = village.checkpoint;
  if (story.stage === "road") {
    road.update(dt);
    if (road.checkpoint) checkpoint = road.checkpoint;
  }
  if (story.stage === "watch") {
    watch.update(dt);
    if (watch.checkpoint) checkpoint = watch.checkpoint;
  }
  towers.update(dt, performance.now() / 1000);
  if (story.stage !== "pylons") towers.stop();

  if (story.stage === "ch2") chapterTwo.update(dt);

  if (story.stage === "pylons" && activePylon >= 0) {
    // each tower wakes its own way (towers.ts); the beam brightens as you get there
    const p = world.pylons[activePylon];
    p.charge = Math.max(0.01, towers.progress());
    hud.objective.textContent = towers.status();
    if (p.charge > 0.45 && pylonSpawned === 0) {
      pylonSpawned = 1;
      enemies.spawnAround(p.pos, 1 + activePylon, 14, 20, "hollow");
      if (activePylon >= 1) enemies.spawnAround(p.pos, 1, 16, 20, "shaman");
    }
    if (towers.solved() && !p.lit) {
      p.charge = 1;
      p.lit = true;
      towers.stop();
      pylonLit(activePylon);
    }
  }

  if (story.stage === "boss" && !story.boss && Math.hypot(player.pos.x - ARENA.x, player.pos.z - ARENA.z) < 26) spawnBoss();
  const b = story.boss;
  boss.update(dt, story.stage === "boss" ? b : null);
  if (b && b.alive) {
    hud.bossFill.style.width = `${Math.max(0, b.hp / b.maxHp) * 100}%`;
    const f = b.hp / b.maxHp;
    if (f < 0.62 && !bossHalf) {
      bossHalf = true;
      say(S.WARDEN_HALF);
    }
    if (f < 0.32 && !bossLow) {
      bossLow = true;
      say(S.WARDEN_LOW);
    }
  }

  barkCd -= dt;
  // the night's Hollow murmur instead (survival.ts): no shouting at the fire
  if (barkCd <= 0 && enemies.aliveCount > 0 && !voice.busy && story.stage !== "night1" && story.stage !== "first" && story.stage !== "ch2") {
    barkCd = 9 + Math.random() * 6;
    say([["HOLLOW", pick(S.HOLLOW_BARKS)]]);
  }
}

export function storyOnSummon() {
  say(S.WARDEN_SUMMON);
}

/** Debug: jump to a stage. */
export function storySkip(to: Stage) {
  voice.interrupt();
  applyWorldMemory();
  cine.skip();
  cine.end();
  hud.root.classList.add("show");
  hud.blackout.style.opacity = "0";
  player.frozen = false;
  if (!player.hasAxe) player.equipAxe();
  world.axeProp.visible = false;
  world.doorsTarget = 1;
  state.exited = true;
  player.firstPerson = false;
  story.stage = to;
  // the sky the chapter is played under (a resumed save mustn't keep the menu's black fog)
  const sky: Partial<Record<Stage, Parameters<typeof world.setMood>[0]>> = {
    outside: "predawn", signs: "overcast", fire: "sunset", records: "sunset", first: "night", night1: "night",
    ch2: "morning", ambush: "morning", pylons: save.flags.breather ? "day" : "overcast", boss: "storm", ending: "storm",
    changed: "golden", settlement: "golden", village: "deep", road: "deep", watch: "deep",
  };
  world.setMood(sky[to] ?? "night");
  world.snapMood();
  // past the registry you know what you are
  if (!["intro", "wake", "outside", "signs", "fire", "records"].includes(to)) setDesignation(2, true);
  world.beaconSpent = !["intro", "wake", "outside"].includes(to);
  if (to === "outside") player.pos.set(0, 0, 6);
  if (["signs", "fire"].includes(to)) world.setCampfire(false);
  if (to === "signs") {
    player.pos.copy(BEACON).add(new THREE.Vector3(3, 0, -4));
    startSigns();
  }
  if (to === "fire") {
    player.pos.set(3, 0, 4);
    story.stage = "fire";
  }
  if (to === "records") {
    world.setCampfire(true);
    player.pos.set(CAMP.x - 1, 0, CAMP.z - 2);
  }
  if (!["intro", "wake", "outside", "signs", "fire", "records", "first", "night1"].includes(to)) tradingPost.reveal(true);
  remembers.restore();
  if (to === "night1") {
    world.setCampfire(true);
    player.pos.copy(CAMP).add(new THREE.Vector3(-2, 0, -2.5));
    startFirstNight();
  }
  if (to === "ambush" || to === "ch2") {
    world.setCampfire(true);
    player.pos.copy(CAMP).add(new THREE.Vector3(-2, 0, -2));
    startChapterTwo();
  }
  if (to === "pylons") startPylons();
  if (to === "boss") {
    world.pylons.forEach((p) => (p.lit = true));
    player.pos.set(0, heightAt(0, 128), 128);
  }
  if (["changed", "settlement", "village", "road", "watch", "basin", "choir"].includes(to)) {
    world.pylons.forEach((p) => (p.lit = true));
    world.setCampfire(true);
    farlands.dressAs(save.look);
  }
  if (to === "changed") {
    player.pos.copy(ARENA).add(new THREE.Vector3(0, 0, -6));
    startChanged();
  }
  if (to === "settlement") {
    farlands.setLive(true);
    farlands.placeInes(null);
    player.pos.copy(GATE);
    story.stage = "changed";
  }
  if (to === "village") {
    farlands.setLive(true);
    farlands.placeInes(null);
    player.pos.copy(GATE);
    void startVillage(true);
  }
  if (to === "road") {
    farlands.placeInes(null);
    player.pos.copy(GATE);
    void startRoad(true);
  }
  if (to === "watch") {
    farlands.placeInes(null);
    player.pos.copy(RELAYS[2]).add(new THREE.Vector3(-3, 0, -3));
    void startWatch(true);
  }
  if (to === "basin") {
    player.pos.copy(ARENA).add(new THREE.Vector3(0, 0, 14));
    startBasin();
  }
  if (to === "choir") {
    world.basinOpen = true;
    player.pos.set(CHOIR_C.x, 0, CHOIR_C.z - 30);
    startBasin();
    story.stage = "basin";
  }
  void input;
}

/** Pick the story up at a saved chapter (the menu's Continue). */
export function resumeStory(ch: Stage) {
  state.mode = "story";
  state.runStart = state.elapsed;
  farlands.dressAs(save.look);
  sfx.startAmbience();
  applyWorldMemory();
  markRegion("fallsite");
  storySkip(ch);
  world.setCampfire(true);
  if (ch === "pylons") {
    // back at the fire, facing north toward the towers
    player.pos.set(CAMP.x + 0.5, 0, CAMP.z + 3.2);
    player.yaw = 0;
  }
  // wrote it down somewhere safe this chapter: wake there instead
  if (state.exited) safeRooms.resume(ch);
}

export const CHAPTER_NAMES: Record<string, string> = {
  night1: "Chapter I · The First Night",
  ch2: "Chapter II · The Thing in the Dark",
  pylons: "Chapter III · What They Built",
  boss: "Chapter IV · Patient One",
  changed: "Chapter V · The People Who Came Before",
  village: "Interlude · The Village That Waited",
  road: "Interlude · The Long Road",
  watch: "Interlude · The Watch",
  basin: "Chapter VI · The Door",
};
