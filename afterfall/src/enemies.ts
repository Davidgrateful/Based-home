// The Hollow (masked patients who fell before you) and their Warden.
// Readable state machines: chase → telegraphed wind-up → strike → recover.
//   hollow  — the baseline spearman
//   runner  — fast, fragile, short wind-up
//   brute   — slow, armored, ignores staggers, goes for the campfire
//   shaman  — keeps its distance and throws rift bolts you can dodge
//   warden  — Patient One: big swings, telegraphed ground slam, summons
//   thing   — not a patient: a native. Territorial, fears firelight, lunges

import * as THREE from "three";
import { pushOut, solidTop } from "./solids";
import { Q_LOW } from "./quality";
import { Person, type Pose } from "./people";
import { buildHandOrb, buildWardenBlade } from "./bodies";
import { buildHumanoid, buildSpear, buildThing, type Humanoid } from "./models";
import { type Circle, glowTexture, heightAt } from "./world";

/** the low tier (phones): the clips' own feet are close enough, and the time goes elsewhere */
const IK_OFF = Q_LOW;
const UP = new THREE.Vector3(0, 1, 0);
const DN = new THREE.Vector3();
const DQ = new THREE.Quaternion();
const DQ2 = new THREE.Quaternion();
const IDQ = new THREE.Quaternion();

/** the ground under an enemy: terrain, or a floor it's on */
const groundUnder = (x: number, z: number, feet: number) => {
  const t = heightAt(x, z);
  return Math.max(t, solidTop(x, z, Math.max(feet, t)));
};

export type EnemyKind = "hollow" | "runner" | "brute" | "shaman" | "warden" | "thing";
/** A stalker's mind: watch, hide, follow, stalk, test you, attack, back off, look for you. */
export type Mind = "observe" | "hide" | "follow" | "stalk" | "test" | "attack" | "retreat" | "search";
export type State = "spawn" | "chase" | "windup" | "strike" | "recover" | "slamUp" | "dead";

export interface PlayerLike {
  pos: THREE.Vector3;
  /** where they're looking (a stalker moves in when your back is turned) */
  yaw?: number;
  invuln: number;
  /** >0 mid-roll: a strike that lands in it was dodged */
  dashT?: number;
  airborne: boolean;
  down?: boolean;
  /** the local player answers how the blow went ("parry", "block", ...); a remote one doesn't */
  damage(n: number, from: THREE.Vector3, o?: { unblockable?: boolean; ranged?: boolean }): unknown;
}

// Order is the network id: only ever append.
export const KINDS: EnemyKind[] = ["hollow", "runner", "brute", "shaman", "warden", "thing"];
export const STATES: State[] = ["spawn", "chase", "windup", "strike", "recover", "slamUp", "dead"];

/** Compact network form: [id, kind, x, z, yaw, state, timer, hp, maxHp] */
export type EnemySnap = [number, number, number, number, number, number, number, number, number];

export interface FireLike {
  pos: THREE.Vector3;
  alive: boolean;
  damage(n: number): void;
}

export interface SpawnOpts {
  hpMul?: number;
  dmgMul?: number;
  speedMul?: number;
  rise?: boolean;
  /** Doesn't know you're there: patrols until it sees or hears you. */
  unaware?: boolean;
}

const STATS: Record<EnemyKind, { hp: number; speed: number; range: number; dmg: number; scale: number; windup: number }> = {
  hollow: { hp: 3, speed: 4.4, range: 2.0, dmg: 12, scale: 1, windup: 0.55 },
  runner: { hp: 2, speed: 7.2, range: 1.8, dmg: 8, scale: 0.9, windup: 0.38 },
  brute: { hp: 9, speed: 3.0, range: 2.6, dmg: 22, scale: 1.45, windup: 0.85 },
  shaman: { hp: 3, speed: 4.0, range: 16, dmg: 11, scale: 1, windup: 0.9 },
  warden: { hp: 34, speed: 3.4, range: 4.2, dmg: 26, scale: 2.3, windup: 0.8 },
  thing: { hp: 4, speed: 6.4, range: 2.8, dmg: 10, scale: 1.15, windup: 0.5 },
};

/** Fade a fallen body out (its own copies of the materials, so nothing that
 *  shares them fades too). */
const fadeMats = new WeakMap<object, THREE.Material[]>();
function fadeBody(key: object, root: THREE.Object3D, k: number) {
  let mats = fadeMats.get(key);
  if (!mats) {
    mats = [];
    const list = mats;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const one = (mm: THREE.Material) => {
        const c = mm.clone();
        // clone() drops the shader hooks (wounds, dirt): carry them over so the
        // body does not change look as it begins to fade
        c.onBeforeCompile = mm.onBeforeCompile;
        c.customProgramCacheKey = mm.customProgramCacheKey;
        c.transparent = true;
        list.push(c);
        return c;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(one) : one(mesh.material);
    });
    fadeMats.set(key, mats);
  }
  for (const mm of mats) mm.opacity = k;
}

export class Enemy {
  id = 0;
  netPos: THREE.Vector3 | null = null;
  netYaw = 0;
  kind: EnemyKind;
  model: Humanoid;
  pos: THREE.Vector3;
  yaw = 0;
  hp: number;
  maxHp: number;
  state: State = "spawn";
  timer = 0.9;
  speed: number;
  range: number;
  dmg: number;
  scale: number;
  windup: number;
  flash = 0;
  knock = new THREE.Vector3();
  /** the body snapping away from a blow: direction × lean (radians) */
  flinch = new THREE.Vector3();
  walk = Math.random() * 10;
  slamCount = 0;
  /** Damage taken is multiplied by this (a boss's shield, or an opening). */
  guard = 1;
  /** While > 0 the body does nothing of its own (a boss kneeling, leaping). */
  stunT = 0;
  /** parried: open, and the next blow lands like a heavy */
  openT = 0;
  /** A held pose that overrides the AI's animation (the Warden kneeling). */
  pose: Pose | null = null;
  /** Height above the ground (a boss in the air). */
  lift = 0;
  /** Hits can't take hp below this (a boss whose last phase isn't a fight). */
  floor = 0;
  summons = 0;
  castCd = 1.5 + Math.random();
  ring?: THREE.Mesh;
  orb?: THREE.MeshStandardMaterial;
  /** What flares when it winds up (the Shaman's crystal). */
  tell?: THREE.MeshStandardMaterial;
  bar: THREE.Group;
  barFill: THREE.Mesh;
  deadFor = 0;
  targetFire = false;
  /** Natives: where they range from, and whether you've given them a reason. */
  home = new THREE.Vector3();
  provoked = false;
  noticed = false;
  wanderT = 0;
  wanderYaw = 0;
  /** The state the body last animated (real people play clips on changes). */
  animState: State | "" = "";
  /** Stalker (Chapter One's Hollow): circles, hesitates, waits for an opening,
   *  rushes in, then backs off. Afraid of firelight. */
  stalk = false;
  /** Doesn't know you're there yet (stealth): patrols near home. */
  unaware = false;
  /** 0..1: how sure it is something's out there. 1 and it comes. */
  suspicion = 0;
  /** runners: time into the sprint-and-listen cycle */
  burst = Math.random() * 2;
  /** Killed quietly from behind. */
  silent = false;
  /** Seconds since it last went from unaware to coming for you. */
  alertT = 99;
  patrolT = 0;
  courage = 0;
  committed = false;
  pausing = false;
  burstT = 0;
  strafe = Math.random() < 0.5 ? 1 : -1;
  flee = 0;
  murmurT = 2 + Math.random() * 4;
  /** how quickly this one works itself up (the first Hollow is bolder) */
  bold = 1;
  /** how far off it likes to keep (0: the usual few metres) */
  keepOff = 0;
  /** What a stalker is doing (its mind). The first Hollow keeps its own ways
   *  (classic). */
  mind: Mind = "observe";
  mindT = 4;
  /** a plain chaser's tactics: second blow queued, a faked windup, a charge, limping off hurt */
  combo = 0;
  feint = false;
  charge = 0;
  hurtRun = 0;
  hurtOnce = false;
  /** Poise: how much punishment it takes before its footing goes (the
   *  big ones too). Spent by blows, back after a breather. */
  poise = -1;
  poiseMax = 1;
  sinceHit = 9;
  /** Swings thrown close together: past four it has to stop and blow. */
  tire = 0;
  windedT = 0;
  /** Shaken by a mate going down near it: backs off before it comes again. */
  shaken = 0;
  /** Gathering on the others before going back in. */
  regroupT = 0;
  /** when it's not its turn to attack, it circles at this side */
  circleT = 0;
  /** whether it's this one's turn to go in (set each frame) */
  turn = true;
  /** after its attack it gives up the turn for a moment and backs out */
  rest = 0;
  classic = false;
  tested = false;
  hiddenT = 0;

  constructor(kind: EnemyKind, at: THREE.Vector3, o: SpawnOpts) {
    this.kind = kind;
    const st = STATS[kind];
    const looks: Record<Exclude<EnemyKind, "thing">, Parameters<typeof buildHumanoid>[0]> = {
      hollow: { cloth: 0x7a8a88, skin: 0x8a6a52, pants: 0x3a3a36, mask: 0xe8e0cc, eye: 0xff3a1a, role: "hollow" },
      runner: { cloth: 0x6b6f78, skin: 0x9a7a62, pants: 0x3a3c44, mask: 0xf4efe2, eye: 0xffe040, role: "runner" },
      brute: { cloth: 0x1f1a17, skin: 0x6a4a3a, pants: 0x151210, mask: 0xa8a49c, eye: 0xff3010, bones: true, role: "brute" },
      shaman: { cloth: 0x2a1640, skin: 0x7a6a70, pants: 0x1a1024, mask: 0xe6e0d4, eye: 0x5ee0ff, role: "shaman" },
      warden: { cloth: 0x2a0d14, skin: 0x5a4a44, pants: 0x1a1214, mask: 0xd9cfb8, eye: 0xff1030, bones: true, role: "warden" },
    };
    const look = kind === "thing" ? null : looks[kind];
    this.model = look ? buildHumanoid(look) : buildThing();
    this.tell = look?.tell;
    if (kind === "thing") {
      /* no weapon: it is the weapon */
    } else if (kind === "warden") this.model.weapon.add(buildWardenBlade());
    else if (kind === "brute" || kind === "runner" || kind === "hollow") {
      /* the hands are the weapon now */
    } else if (kind === "shaman") {
      const s = buildHandOrb();
      this.model.weapon.add(s.group);
      this.orb = s.orbMat;
    } else this.model.weapon.add(buildSpear());
    this.scale = st.scale;
    this.model.root.scale.setScalar(this.scale);
    this.pos = at.clone();
    this.home.copy(at);
    this.wanderYaw = Math.random() * Math.PI * 2;
    this.maxHp = this.hp = st.hp * (o.hpMul ?? 1);
    this.speed = st.speed * (o.speedMul ?? 1) * (0.92 + Math.random() * 0.16);
    this.range = st.range;
    this.dmg = st.dmg * (o.dmgMul ?? 1);
    this.windup = st.windup;
    this.targetFire = kind === "brute";
    if (kind === "warden") {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.1, 7, 48),
        new THREE.MeshBasicMaterial({ color: 0xff2040, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      this.ring = ring;
    }
    // floating health bar
    this.bar = new THREE.Group();
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.09), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false }));
    this.barFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 0.06),
      new THREE.MeshBasicMaterial({ color: kind === "warden" ? 0xff2040 : kind === "thing" ? 0xc8e8d0 : 0xff8a5a, depthWrite: false }),
    );
    this.barFill.position.z = 0.001;
    this.bar.add(bg, this.barFill);
    this.bar.visible = false;
  }

  get alive() {
    return this.state !== "dead";
  }
}

interface Bolt {
  mesh: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  dmg: number;
}

const _tiltAxis = new THREE.Vector3();
const _tiltQ = new THREE.Quaternion();
/** Lean the whole body away from the last blow (about a world axis, so facing doesn't matter). */
function applyFlinch(root: THREE.Object3D, e: { yaw: number; flinch: THREE.Vector3 }) {
  root.rotation.set(0, e.yaw, 0);
  const a = e.flinch.length();
  if (a < 0.002) return;
  _tiltAxis.set(e.flinch.z, 0, -e.flinch.x).divideScalar(a);
  root.quaternion.premultiply(_tiltQ.setFromAxisAngle(_tiltAxis, a));
}

const TMPW = new THREE.Vector3();
const TMPW2 = new THREE.Vector3();

export class EnemyManager {
  list: Enemy[] = [];
  kills = 0;
  /** Co-op client: enemies are puppets driven by the host's snapshots. */
  puppet = false;
  /** Other players the Hollow can target (co-op). */
  others: PlayerLike[] = [];
  private nextId = 1;
  fire: FireLike | null = null;
  /** Seconds the Hollow hold at the edge of the firelight (a stand-off). */
  holdT = 0;
  /** Lit fires: natives won't come into their light. */
  lights: THREE.Vector3[] = [];
  /** Firelight the Hollow are afraid of: centre, radius, strength 0..1. */
  fear: { pos: THREE.Vector3; r: number; k: number } | null = null;
  /** How many may be committed to an attack at once (the rest circle). */
  maxAttackers = Infinity;
  /** Scales how quickly stalkers work up to an attack (the storm raises it). */
  aggression = 1;
  /** Dawn: the Hollow give up and walk back into the trees. */
  retreat = false;
  onWindup?: (e: Enemy) => void;
  /** It copies a sound you made (your steps, a twig). */
  onImitate?: (e: Enemy) => void;
  /** Where something could stand out of sight: trunks (set by the game). */
  cover: { x: number; z: number }[] = [];
  /** Where you were standing, a little while ago (a stalker may be there next). */
  private crumbs: { x: number; z: number; t: number }[] = [];
  private crumbT = 0;
  private clock = 0;
  private lastP = new THREE.Vector3();
  private pSpeed = 0;
  onMurmur?: (e: Enemy) => void;
  /** how much noise you're making (0 still … 1 sprinting through dry needles); set by the game */
  playerNoise = 0;
  /** How hard you are to see: crouched (0..1) and hidden in brush (0..1); set by the game. */
  stealth = { crouch: 0, hidden: 0 };
  /** An unaware one has seen you and is coming (and calls the others near it). */
  onAlert?: (e: Enemy) => void;
  /** A native has noticed someone (first growl, first sighting line). */
  onNotice?: (e: Enemy) => void;
  onHitPlayer?: () => void;
  /** a blow taken on the guard / turned aside by a parry / a shove that moved n */
  onBlocked?: (e: Enemy) => void;
  onParried?: (e: Enemy) => void;
  onShoved?: (n: number) => void;
  /** a body's poise gone: reeling and open */
  onBroken?: (e: Enemy) => void;
  /** out of breath after a flurry */
  onWinded?: (e: Enemy) => void;
  /** shoved into a wall or a trunk */
  onWallSlam?: (e: Enemy) => void;
  /** how hard a wall slam hurts (a share of a light blow's damage) */
  wallDmg = 1;
  onDeath?: (e: Enemy) => void;
  onSlam?: (e: Enemy) => void;
  onSummon?: (e: Enemy) => void;
  onHit?: (e: Enemy, dmg: number, heavy: boolean) => void;
  /** a strike or bolt that would have hit you went through a roll */
  onDodged?: (e: Enemy | null) => void;
  onCast?: (e: Enemy, to: THREE.Vector3) => void;
  private bolts: Bolt[] = [];
  private scene: THREE.Scene;
  private colliders: Circle[];
  /** the open world's nearby trees (rebuilt around the player) */
  extraColliders: Circle[] = [];
  /** where those were gathered */
  extraAt = { x: 0, z: 0 };
  private boltMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0x6fe6ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });

  /** The New Game+ cycle in play (0 outside one); set by main. */
  ngLevel: () => number = () => 0;

  constructor(scene: THREE.Scene, colliders: Circle[]) {
    this.scene = scene;
    this.colliders = colliders;
  }

  spawn(kind: EnemyKind, at: THREE.Vector3, o: SpawnOpts = {}) {
    const e = new Enemy(kind, at, o);
    if (o.unaware) e.unaware = true;
    // the difficulty setting: tougher or softer bodies, harder or lighter blows
    // New Game+: each cycle hits harder and takes more to put down
    const ng = this.ngLevel();
    e.maxHp = e.hp = e.hp * this.difficulty.hp * (1 + 0.35 * ng);
    e.dmg *= this.difficulty.dmg * (1 + 0.25 * ng);
    e.id = this.nextId++;
    const ground = heightAt(at.x, at.z);
    e.pos.y = o.rise === false ? ground : ground - 2 * e.scale;
    if (o.rise === false) e.timer = 0.6;
    e.model.root.position.copy(e.pos);
    this.scene.add(e.model.root, e.bar);
    if (e.ring) this.scene.add(e.ring);
    this.list.push(e);
    return e;
  }

  /** Spawn just out of sight around a point (they rise out of the ground). */
  spawnAround(center: THREE.Vector3, n: number, minR = 14, maxR = 20, kind: EnemyKind = "hollow", o: SpawnOpts = {}) {
    const out: Enemy[] = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = minR + Math.random() * (maxR - minR);
      out.push(this.spawn(kind, new THREE.Vector3(center.x + Math.cos(a) * r, 0, center.z + Math.sin(a) * r), o));
    }
    return out;
  }

  /** Living Hollow. Natives are wildlife, not a wave: they don't count. */
  get aliveCount() {
    return this.list.filter((e) => e.alive && e.kind !== "thing" && !e.unaware).length;
  }

  /** Quietly drop an enemy (wildlife that wandered out of range). */
  remove(e: Enemy) {
    this.scene.remove(e.model.root, e.bar);
    this.list = this.list.filter((q) => q !== e);
  }

  clear() {
    for (const e of this.list) {
      this.scene.remove(e.model.root, e.bar);
      if (e.ring) this.scene.remove(e.ring);
    }
    for (const b of this.bolts) this.scene.remove(b.mesh);
    this.bolts = [];
    this.list = [];
  }

  /**
   * Your guard met its blow on the instant: the blow glances off and it
   * reels, wide open. The big ones barely rock, and not for long.
   */
  parried(e: Enemy, from: THREE.Vector3) {
    const big = e.kind === "brute" || e.kind === "warden";
    const dx = e.pos.x - from.x;
    const dz = e.pos.z - from.z;
    e.state = "recover";
    e.timer = big ? 0.5 : 1.05;
    e.combo = 0;
    e.feint = false;
    e.charge = 0;
    e.openT = big ? 0.55 : 1.15;
    e.knock.set(dx, 0, dz).normalize().multiplyScalar(big ? 1.5 : 6);
    e.flinch.set(dx, 0, dz).normalize().multiplyScalar(big ? 0.1 : 0.4);
    if (e.model instanceof Person) void e.model.play("hitHead", 1.2);
    this.onParried?.(e);
  }

  /**
   * The haft driven out two-handed: whatever's close in front is pushed off
   * you and its blow broken off. No damage. Something the size of a Brute
   * gives a step and keeps coming. Returns how many it moved.
   */
  shove(from: THREE.Vector3, facing: number) {
    let n = 0;
    for (const e of this.list) {
      if (!e.alive || e.state === "spawn" || !e.model.root.visible) continue;
      const dx = e.pos.x - from.x;
      const dz = e.pos.z - from.z;
      const dist = Math.hypot(dx, dz) - (e.scale - 1) * 0.6;
      if (dist > 2.1) continue;
      let da = Math.atan2(dx, dz) - facing;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > 1.0 && dist > 0.8) continue;
      const big = e.kind === "brute" || e.kind === "warden";
      e.provoked = true;
      if (e.unaware) this.alert(e);
      e.knock.set(dx, 0, dz).normalize().multiplyScalar(e.kind === "warden" ? 1 : big ? 3.5 : 12);
      e.flinch.set(dx, 0, dz).normalize().multiplyScalar(big ? 0.08 : 0.34);
      // driven back into a wall, a trunk, a wreck: it hits it hard, and it's open
      if (e.kind !== "warden" && e.state !== "dead" && this.wallBehind(e, dx, dz)) {
        e.knock.set(0, 0, 0);
        e.hp = Math.max(e.hp - this.wallDmg * (big ? 1 : 1.5), e.floor);
        e.flash = 0.15;
        this.onWallSlam?.(e);
        if (e.hp <= 0) {
          this.kill(e);
          n++;
          continue;
        }
        this.breakPoise(e, -dx, -dz);
        n++;
        continue;
      }
      if (!big && e.state !== "dead") {
        e.state = "recover";
        e.timer = 0.7;
        e.combo = 0;
        e.feint = false;
        e.charge = 0;
        if (e.model instanceof Person) void e.model.play("hitChest", 1.3);
      }
      n++;
    }
    if (n) this.onShoved?.(n);
    return n;
  }

  /** A body's footing goes: it reels, wide open, for a long beat. */
  private breakPoise(e: Enemy, dx: number, dz: number) {
    const big = e.kind === "brute" || e.kind === "warden";
    e.poise = e.poiseMax;
    if (e.kind === "warden" && (e.stunT > 0 || e.pose)) return; // kneeling, leaping: a phase, not a stagger
    e.state = "recover";
    e.timer = big ? 1.35 : 1.6;
    e.combo = 0;
    e.feint = false;
    e.charge = 0;
    e.openT = big ? 1.4 : 1.6;
    e.knock.set(dx, 0, dz).normalize().multiplyScalar(big ? 4 : 9);
    e.flinch.set(dx, 0, dz).normalize().multiplyScalar(big ? 0.32 : 0.5);
    if (e.model instanceof Person) void e.model.play("hitHead", 0.8);
    this.onBroken?.(e);
  }
  /** Spend poise; true if this blow broke it. */
  private spendPoise(e: Enemy, d: number, heavy: boolean, charged: boolean) {
    if (e.poise < 0) {
      const k = e.kind === "warden" ? 0.18 : e.kind === "brute" ? 0.36 : 0.75;
      e.poiseMax = e.poise = e.maxHp * k;
    }
    e.sinceHit = 0;
    e.poise -= d * (charged ? 2.4 : heavy ? 1.5 : 1);
    return e.poise <= 0 && e.hp > 0;
  }
  /** Something solid right behind it, the way it's being driven. */
  private wallBehind(e: Enemy, dx: number, dz: number) {
    const l = Math.hypot(dx, dz) || 1;
    const p = TMPW.set(e.pos.x + (dx / l) * 1.15, e.pos.y, e.pos.z + (dz / l) * 1.15);
    const q = TMPW2.copy(p);
    pushOut(q, 0.32 * e.scale, e.pos.y);
    return Math.hypot(q.x - p.x, q.z - p.z) > 0.25;
  }

  /** Player swing: returns number of enemies hit. */
  hit(from: THREE.Vector3, facing: number, reach: number, arc: number, dmg: number, heavy0: boolean, apply = true, charged = false) {
    let n = 0;
    for (const e of this.list) {
      let heavy = heavy0;
      if (!e.alive || e.state === "spawn" || !e.model.root.visible) continue;
      const dx = e.pos.x - from.x;
      const dz = e.pos.z - from.z;
      const dist = Math.hypot(dx, dz) - (e.scale - 1) * 0.8;
      if (dist > reach) continue;
      let da = Math.atan2(dx, dz) - facing;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > arc && dist > 1.0) continue;
      e.flash = 0.15;
      e.provoked = true;
      if (e.unaware) this.alert(e);
      if (e.stalk && apply) {
        // hurt, it backs off: it wants you, but it doesn't want this
        if (!e.classic) e.mind = "stalk";
        e.committed = false;
        e.courage = Math.min(e.courage, 0.2) - 0.25;
        e.flee = heavy ? 0.9 : 0.55;
      }
      if (!apply) {
        this.onHit?.(e, dmg, heavy);
        n++;
        continue;
      }
      let d = dmg * e.guard;
      // caught open after a parry: it lands like the heaviest blow you have
      if (e.openT > 0) {
        d *= 1.6;
        heavy = true;
        e.openT = 0;
      }
      e.hp = Math.max(e.hp - d, e.floor);
      const k = e.kind === "warden" ? (heavy ? 3 : 1.5) : e.kind === "brute" ? (heavy ? 5 : 2) : heavy ? 13 : 7;
      e.knock.set(dx, 0, dz).normalize().multiplyScalar(k);
      // the blow lands from your side: the body snaps away from it, the big ones barely
      const lean = (e.kind === "warden" ? 0.08 : e.kind === "brute" ? 0.14 : heavy ? 0.42 : 0.26) * (0.85 + Math.random() * 0.3);
      e.flinch.set(dx, 0, dz).normalize().multiplyScalar(lean);
      const staggers = e.kind !== "brute" && e.kind !== "warden";
      if (staggers && (e.state === "windup" || e.state === "chase")) {
        e.state = "recover";
        e.timer = heavy ? 0.8 : 0.45;
      }
      const broke = this.spendPoise(e, d, heavy, charged);
      this.onHit?.(e, dmg, heavy);
      if (broke) this.breakPoise(e, dx, dz);
      else if (e.hp > 0 && e.model instanceof Person && (e.state === "chase" || e.state === "recover")) void e.model.play(heavy ? "hitHead" : "hitChest", 1.1);
      if (e.hp <= 0) this.kill(e);
      n++;
    }
    return n;
  }

  /**
   * Something from range: an arrow or a flare. An arrow that kills one that
   * hadn't noticed you is silent; one that doesn't kill wakes it (and its mates).
   */
  shot(e: Enemy, dmg: number, from: THREE.Vector3, o: { silent?: boolean; heavy?: boolean } = {}) {
    if (!e.alive) return;
    e.flash = 0.15;
    e.provoked = true;
    const dx = e.pos.x - from.x;
    const dz = e.pos.z - from.z;
    dmg *= e.guard;
    e.hp = Math.max(e.hp - dmg, e.floor);
    const k = e.kind === "warden" ? 1 : e.kind === "brute" ? 2 : o.heavy ? 8 : 4;
    e.knock.set(dx, 0, dz).normalize().multiplyScalar(k);
    e.flinch.set(dx, 0, dz).normalize().multiplyScalar(e.kind === "warden" ? 0.06 : 0.3);
    if (e.kind !== "brute" && e.kind !== "warden" && (e.state === "windup" || e.state === "chase")) {
      e.state = "recover";
      e.timer = o.heavy ? 0.7 : 0.4;
    }
    this.onHit?.(e, dmg, !!o.heavy);
    if (e.hp <= 0) {
      if (o.silent && e.unaware) {
        e.silent = true;
        e.unaware = false;
      }
      this.kill(e);
      return;
    }
    if (e.unaware) this.alert(e);
    if (this.spendPoise(e, dmg, !!o.heavy, false)) this.breakPoise(e, dx, dz);
    else if (e.model instanceof Person && (e.state === "chase" || e.state === "recover")) void e.model.play("hitChest", 1.1);
  }

  /** Something loud enough that every unaware thing nearby looks up. */
  /** Anything loud (set by the game: the Unspoken listens too). */
  onNoise?: (at: THREE.Vector3, r: number) => void;
  noise(at: THREE.Vector3, r: number) {
    this.onNoise?.(at, r);
    for (const o of this.list) if (o.alive && o.unaware && Math.hypot(o.pos.x - at.x, o.pos.z - at.z) < r) o.suspicion = Math.max(o.suspicion, 0.9);
  }

  /** It knows. It comes, and anything near it that's also unaware comes too. */
  alert(e: Enemy, spread = true) {
    if (!e.unaware) return;
    e.unaware = false;
    e.suspicion = 1;
    e.noticed = true;
    e.alertT = 0;
    this.onAlert?.(e);
    if (!spread) return;
    for (const o of this.list) if (o !== e && o.alive && o.unaware && Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < 14) this.alert(o, false);
  }

  /** Something unaware, close behind you can be taken quietly: the nearest one, or null. */
  takedownTarget(p: THREE.Vector3) {
    let best: Enemy | null = null;
    let bd = 1.9;
    for (const e of this.list) {
      if (!e.alive || e.state !== "chase" || !e.model.root.visible || e.kind === "warden" || e.kind === "brute") continue;
      // unaware, or a stalker that isn't looking your way
      if (!e.unaware) continue;
      const d = Math.hypot(e.pos.x - p.x, e.pos.z - p.z);
      if (d > bd) continue;
      // from behind: you're outside the front half of where it faces
      let a = Math.atan2(p.x - e.pos.x, p.z - e.pos.z) - e.yaw;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(a) < 1.75) continue;
      bd = d;
      best = e;
    }
    return best;
  }

  /** The quiet kill. Nobody else hears it unless they're right there and looking. */
  takedown(e: Enemy) {
    e.silent = true;
    e.unaware = false;
    e.hp = 0;
    this.kill(e);
    for (const o of this.list) {
      if (!o.alive || !o.unaware) continue;
      const d = Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z);
      let a = Math.atan2(e.pos.x - o.pos.x, e.pos.z - o.pos.z) - o.yaw;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      if (d < 9 && Math.abs(a) < 1) o.suspicion = Math.max(o.suspicion, d < 5 ? 1 : 0.6);
    }
  }

  /**
   * Unaware: walking a slow loop near where it was put. It sees in front of it,
   * hears behind it, and doubt builds before it's sure: past half it stops and
   * turns to look, at full it comes for you and calls the others.
   */
  private patrol(e: Enemy, dt: number, player: PlayerLike, dist: number) {
    const toYou = Math.atan2(player.pos.x - e.pos.x, player.pos.z - e.pos.z);
    let a = toYou - e.yaw;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    const cone = Math.abs(a) < 1.05 ? 1 : Math.abs(a) < 1.75 ? 0.35 : 0;
    const { crouch, hidden } = this.stealth;
    const sightR = 24 * (1 - 0.5 * crouch) * (1 - 0.75 * hidden);
    const seen = cone * Math.max(0, 1 - dist / sightR);
    const hearR = 3 + this.playerNoise * 20;
    const heard = Math.max(0, 1 - dist / hearR) * Math.min(1, this.playerNoise * 1.6);
    let rate = seen * seen * 2.2 + heard * 1.3;
    if (dist < 1.6 && cone > 0.5) rate = 99; // right in front of it
    if (rate > 0.02) e.suspicion = Math.min(1, e.suspicion + rate * dt);
    else e.suspicion = Math.max(0, e.suspicion - dt * 0.12);
    if (e.suspicion >= 1) {
      this.alert(e);
      return { want: toYou, move: 0, rate: 8 };
    }
    if (e.suspicion > 0.5) {
      // something's there: it stops and stares, then takes a few steps that way
      return { want: toYou, move: e.suspicion > 0.75 ? e.speed * 0.18 : 0, rate: 3 };
    }
    // the loop: wander a little way from home, pausing
    e.patrolT -= dt;
    if (e.patrolT <= 0) {
      e.patrolT = 3 + Math.random() * 4;
      const far = Math.hypot(e.home.x - e.pos.x, e.home.z - e.pos.z) > 7;
      const home = Math.atan2(e.home.x - e.pos.x, e.home.z - e.pos.z);
      e.wanderYaw = far ? home + (Math.random() - 0.5) * 0.6 : e.yaw + (Math.random() - 0.5) * 2.6;
    }
    return { want: e.wanderYaw, move: e.patrolT > 1.4 ? e.speed * 0.2 : 0, rate: 1.6 };
  }

  /** End one from outside (a boss whose last phase was scripted). */
  finish(e: Enemy, dieSpeed = 1.25) {
    if (!e.alive) return;
    e.floor = 0;
    e.hp = 0;
    this.kill(e, dieSpeed);
  }

  private kill(e: Enemy, dieSpeed = 1.25) {
    e.pose = null;
    if (e.model instanceof Person) void e.model.play("die", dieSpeed, true);
    e.state = "dead";
    e.deadFor = 0;
    // the killing blow throws it a little further than the others did
    e.knock.multiplyScalar(e.kind === "brute" || e.kind === "warden" ? 1 : 1.35);
    e.bar.visible = false;
    if (e.ring) (e.ring.material as THREE.MeshBasicMaterial).opacity = 0;
    this.kills++;
    // the ones near it see it go down: the plain ones lose their nerve a moment
    const nearDead = this.list.filter((o) => o !== e && o.alive && o.state !== "spawn" && !o.unaware && o.kind !== "warden" && o.kind !== "brute" && o.kind !== "shaman" && Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < 12);
    const left = this.list.filter((o) => o.alive && o.kind !== "warden").length;
    for (const o of nearDead) {
      // the last one standing is likelier to break off and look for the others
      if (Math.random() < (left <= 1 ? 0.75 : 0.45)) o.shaken = Math.max(o.shaken, 1.1 + Math.random() * 0.9);
    }
    this.onDeath?.(e);
  }

  /** A thrown noise: where, and how many seconds it keeps rattling. */
  lure: { pos: THREE.Vector3; t: number } | null = null;
  /** Set from the settings: multiplies every new enemy's health and damage. */
  difficulty = { hp: 1, dmg: 1 };

  update(dt: number, t: number, me: PlayerLike, camera: THREE.Camera) {
    if (this.lure) this.lure.t -= dt;
    const fire = this.fire && this.fire.alive ? this.fire : null;
    this.holdT = Math.max(0, this.holdT - dt);
    const targets = [me, ...this.others].filter((p) => !p.down);
    if (!targets.length) targets.push(me);
    const gone: Enemy[] = [];
    this.clock += dt;
    this.pSpeed = dt > 0 ? Math.hypot(me.pos.x - this.lastP.x, me.pos.z - this.lastP.z) / dt : 0;
    this.lastP.copy(me.pos);
    this.crumbT -= dt;
    if (this.crumbT <= 0) {
      this.crumbT = 3;
      this.crumbs.push({ x: me.pos.x, z: me.pos.z, t: this.clock });
      if (this.crumbs.length > 12) this.crumbs.shift();
    }
    // attack turns: the nearest few plain chasers may go in, the rest wait at the edge
    let busyNow = 0;
    const chasers = this.list.filter((o) => o.alive && !o.stalk && o.kind !== "warden" && o.kind !== "shaman" && o.state !== "spawn");
    chasers.sort((a, b) => Math.hypot(a.pos.x - me.pos.x, a.pos.z - me.pos.z) - Math.hypot(b.pos.x - me.pos.x, b.pos.z - me.pos.z));
    const turns = Math.min(this.maxAttackers, 2);
    // whoever is mid-attack keeps the turn until it has recovered; free turns go to the nearest
    let held = 0;
    for (const o of chasers) o.rest = Math.max(0, o.rest - dt);
    for (const o of chasers) {
      o.turn = o.state === "windup" || o.state === "strike" || o.state === "recover" || o.charge > 0 || o.hurtRun > 0;
      if (o.turn && o.hurtRun <= 0) held++;
    }
    for (const o of chasers) {
      if (held >= turns) break;
      if (!o.turn && o.rest <= 0) {
        o.turn = true;
        held++;
      }
    }
    for (const e of this.list) {
      const m = e.model;
      const ground = groundUnder(e.pos.x, e.pos.z, e.pos.y);
      // nearest standing survivor
      let player = targets[0];
      let best = Infinity;
      for (const p of targets) {
        const d = Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
        if (d < best) {
          best = d;
          player = p;
        }
      }

      // choose a target: brutes go for the fire; others do when you wander off
      let goFire = false;
      if (fire) {
        const dPlayerFire = Math.hypot(player.pos.x - fire.pos.x, player.pos.z - fire.pos.z);
        const dMeFire = Math.hypot(e.pos.x - fire.pos.x, e.pos.z - fire.pos.z);
        const dMePlayer = Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z);
        goFire = e.kind !== "thing" && ((e.targetFire && dMePlayer > 4) || (dPlayerFire > 22 && dMeFire < dMePlayer && e.kind !== "warden"));
      }
      // a noise somewhere else (a thrown rattle) pulls them off you for a while
      const lured =
        !goFire && this.lure && this.lure.t > 0 && e.kind !== "warden" && e.kind !== "shaman" &&
        Math.hypot(e.pos.x - this.lure.pos.x, e.pos.z - this.lure.pos.z) < 26 && Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z) > 3.5;
      const tgt = lured && this.lure ? this.lure.pos : goFire && fire ? fire.pos : player.pos;
      const dx = tgt.x - e.pos.x;
      const dz = tgt.z - e.pos.z;
      const dist = Math.hypot(dx, dz) - (goFire ? 0.8 : 0);
      let want = Math.atan2(dx, dz);

      // poise comes back after a breather; a flurry's tiredness wears off
      e.sinceHit += dt;
      if (e.poise >= 0 && e.sinceHit > 2.5) e.poise = Math.min(e.poiseMax, e.poise + e.poiseMax * 0.5 * dt);
      e.tire = Math.max(0, e.tire - dt * 0.2);
      e.windedT = Math.max(0, e.windedT - dt);
      if (m instanceof Person) {
        // winded: bent over its knees, heaving
        const want = e.windedT > 0 ? 0.55 + 0.12 * Math.sin(t * 7) : 0;
        m.stoop += (want - m.stoop) * Math.min(1, dt * 6);
        if (Math.abs(m.stoop) < 0.002) m.stoop = 0;
      }
      // hit flash
      e.flash = Math.max(0, e.flash - dt);
      for (const mm of m.mats) mm.emissive.setRGB(e.flash > 0 ? 1 : 0, e.flash > 0 ? 0.3 : 0, e.flash > 0 ? 0.3 : 0);

      if (e.state === "dead") {
        e.deadFor += dt;
        if (e.kind === "thing") m.root.rotation.z = Math.min(Math.PI / 2, m.root.rotation.z + dt * 4);
        else if (m instanceof Person) {
          // the body carries the blow that dropped it: it skids, scraping to a
          // stop, then settles into the lie of the ground under it
          if (e.knock.lengthSq() > 0.01) {
            e.pos.x += e.knock.x * dt;
            e.pos.z += e.knock.z * dt;
            e.knock.multiplyScalar(Math.exp(-dt * 4.5));
            pushOut(e.pos, 0.32 * e.scale, e.pos.y);
          }
          const g = groundUnder(e.pos.x, e.pos.z, e.pos.y + 0.5);
          e.pos.y = g;
          m.root.position.set(e.pos.x, g, e.pos.z);
          const lie = THREE.MathUtils.smoothstep(e.deadFor, 0.7, 1.3);
          if (lie > 0) {
            DN.set(heightAt(e.pos.x - 0.5, e.pos.z) - heightAt(e.pos.x + 0.5, e.pos.z), 1, heightAt(e.pos.x, e.pos.z - 0.5) - heightAt(e.pos.x, e.pos.z + 0.5)).normalize();
            DQ.setFromUnitVectors(UP, DN);
            DQ2.setFromAxisAngle(UP, e.yaw);
            m.root.quaternion.copy(DQ2).premultiply(DQ.slerp(IDQ, 1 - lie));
          }
        }
        else m.root.rotation.x = Math.min(Math.PI / 2, m.root.rotation.x + dt * 4);
        if (!(m instanceof Person)) m.root.position.y = ground + 0.2 * e.scale;
        // the body stays on the ground where it fell and fades, rather than
        // sinking through it
        const fade = 1 - THREE.MathUtils.smoothstep(e.deadFor, 2.6, 4);
        if (fade < 1) fadeBody(e, m.root, fade);
        if (e.deadFor > 4) {
          this.scene.remove(m.root, e.bar);
          if (e.ring) this.scene.remove(e.ring);
        }
        continue;
      }

      e.timer -= dt;
      e.openT = Math.max(0, e.openT - dt);
      let move = 0;
      if (this.puppet) {
        // mirror the host: glide to its position, keep its state for animation
        if (e.netPos) {
          const k = Math.min(1, dt * 10);
          const ox = e.pos.x;
          const oz = e.pos.z;
          e.pos.x += (e.netPos.x - e.pos.x) * k;
          e.pos.z += (e.netPos.z - e.pos.z) * k;
          move = Math.hypot(e.pos.x - ox, e.pos.z - oz) / Math.max(dt, 1e-3);
        }
        let dy = e.netYaw - e.yaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        e.yaw += dy * Math.min(1, dt * 10);
        e.pos.y = e.state === "spawn" ? Math.min(ground, e.pos.y + dt * 2.6 * e.scale) : groundUnder(e.pos.x, e.pos.z, e.pos.y);
        if (e.state === "slamUp" && e.ring) {
          const k = 1 - Math.max(0, e.timer) / 1.3;
          e.ring.position.set(e.pos.x, ground + 0.1, e.pos.z);
          e.ring.scale.setScalar(0.2 + k * 0.8);
          (e.ring.material as THREE.MeshBasicMaterial).opacity = 0.2 + k * 0.5;
        } else if (e.ring) (e.ring.material as THREE.MeshBasicMaterial).opacity = 0;
      } else {
        const turn = (rate: number) => {
          let d = want - e.yaw;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          e.yaw += d * Math.min(1, dt * rate);
        };
        const strikeTarget = (mul = 1) => {
          let da = want - e.yaw;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          // you're up a tower, a deck, a wreck: out of its reach, however close below
          const above = !goFire && player.pos.y - (e.pos.y - e.lift) > 2.2;
          if (dist < e.range + 0.7 && Math.abs(da) < 1.0 && !above) {
            if (goFire && fire) fire.damage(e.dmg * 0.7 * mul);
            else if (player.invuln <= 0) {
              const r = player.damage(e.dmg * mul, e.pos);
              if (r === "parry") this.parried(e, player.pos);
              else if (r === "block") this.onBlocked?.(e);
              else if (player === me && r !== "none") this.onHitPlayer?.();
            } else if (player === me && (player.dashT ?? 0) > 0) this.onDodged?.(e);
          }
        };

        if (e.stunT > 0) e.stunT -= dt;
        else switch (e.state) {
          case "spawn":
            e.pos.y = Math.min(ground, e.pos.y + dt * 2.6 * e.scale);
            turn(4);
            if (e.timer <= 0 && e.pos.y >= ground - 0.01) e.state = "chase";
            break;
          case "chase":
            if (e.unaware && !lured) {
              const r = this.patrol(e, dt, player, best);
              want = r.want;
              turn(r.rate);
              move = r.move;
              break;
            }
            if (e.kind === "thing") {
              // its own ecosystem: keep out of firelight, range near home,
              // and only hunt what comes close or hurts it
              const light = this.lights.find((l) => Math.hypot(e.pos.x - l.x, e.pos.z - l.z) < 14);
              if (light) {
                want = Math.atan2(e.pos.x - light.x, e.pos.z - light.z);
                turn(5);
                move = e.speed * 0.8;
                break;
              }
              // crouched in the brush you can get much closer before it cares
              const notice = 13 * (1 - 0.45 * this.stealth.crouch) * (1 - 0.6 * this.stealth.hidden);
              if (!e.provoked && best > notice) {
                e.wanderT -= dt;
                if (e.wanderT <= 0) {
                  e.wanderT = 2 + Math.random() * 3;
                  const home = Math.atan2(e.home.x - e.pos.x, e.home.z - e.pos.z);
                  const far = Math.hypot(e.home.x - e.pos.x, e.home.z - e.pos.z) > 12;
                  e.wanderYaw = far ? home : e.yaw + (Math.random() - 0.5) * 2.4;
                }
                want = e.wanderYaw;
                turn(2);
                move = e.wanderT > 1 ? e.speed * 0.22 : 0;
                break;
              }
              if (!e.noticed) {
                e.noticed = true;
                this.onNotice?.(e);
              }
            }
            if (this.retreat && e.kind !== "warden") {
              // dawn: back into the trees, not running, and gone
              want = Math.atan2(e.pos.x - player.pos.x, e.pos.z - player.pos.z);
              turn(3);
              move = e.speed * 0.55;
              if (best > 34) gone.push(e);
              break;
            }
            const fearHold = this.fear ?? (fire ? { pos: fire.pos, r: 22, k: 1 } : null);
            if (this.holdT > 0 && fearHold && e.kind !== "warden" && Math.hypot(e.pos.x - fearHold.pos.x, e.pos.z - fearHold.pos.z) < fearHold.r + 8) {
              want = Math.atan2(fearHold.pos.x - e.pos.x, fearHold.pos.z - e.pos.z);
              turn(4);
              move = 0; // standing at the edge of the light, staring in
              break;
            }
            if (e.stalk && e.kind !== "warden") {
              const st = e.classic ? this.stalkStep(e, dt, player, dist, want) : this.mindStep(e, dt, player, dist, want);
              want = st.want;
              turn(st.rate);
              move = st.move;
              if (st.attack) {
                e.state = "windup";
                e.timer = e.windup;
                this.onWindup?.(e);
              }
              break;
            }
            if (e.kind === "shaman" || e.kind === "warden") turn(6);
            if (e.kind === "shaman" && !goFire) {
              // kite at mid range, cast when ready
              move = dist > 13 ? e.speed : dist < 8 ? -e.speed * 0.8 : 0;
              e.castCd -= dt;
              if (e.castCd <= 0 && dist < 18) {
                e.state = "windup";
                e.timer = e.windup;
              }
              break;
            }
            move = e.speed;
            if (e.kind !== "warden") {
              const tac = this.tactics(e, dt, dist, want, busyNow);
              want = tac.want;
              move = tac.move;
              turn(tac.rate);
              // runners come in bursts: a hard sprint, then a dead stop to
              // listen, head up, before the next one (never once they're close)
              if (e.kind === "runner" && !lured && dist > 6) {
                e.burst += dt;
                const listening = e.burst % 3.4 > 2.4;
                if (listening) move = 0;
                e.pose = listening ? "ready" : null;
              } else if (e.kind === "runner" && e.pose === "ready") e.pose = null;
              if (!tac.mayStrike) break;
            }
            if (dist < (e.kind === "shaman" ? 2 : e.range)) {
              if (e.kind === "warden" && e.slamCount++ % 3 === 2) {
                e.state = "slamUp";
                e.timer = 1.3;
              } else {
                e.state = "windup";
                e.timer = e.windup;
                // some windups are a lie: it pulls back to bait the roll
                e.feint = e.kind === "hollow" && !goFire && Math.random() < 0.16;
                e.charge = 0;
                this.onWindup?.(e);
              }
            } else if (e.kind === "warden" && dist > 14 && Math.random() < dt * 0.4) {
              e.state = "slamUp";
              e.timer = 1.3;
            }
            break;
          case "windup":
            turn(e.kind === "shaman" ? 8 : 3);
            if (e.feint && e.timer < e.windup * 0.35) {
              // the feint: it checks, steps back, and watches what you do
              e.feint = false;
              e.state = "recover";
              e.timer = 0.45;
              e.knock.set(-Math.sin(e.yaw), 0, -Math.cos(e.yaw)).multiplyScalar(4);
              break;
            }
            if (e.timer <= 0) {
              e.state = "strike";
              e.timer = 0.15;
              if (e.kind !== "warden" && e.kind !== "shaman") e.tire += 1;
              if (e.kind === "shaman" && !goFire) {
                this.castBolt(e, player);
                e.castCd = 2.6 + Math.random() * 1.2;
              } else strikeTarget();
              // natives lunge through the bite; runners throw themselves into it
              if (e.kind === "thing") e.knock.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(9);
              if (e.kind === "runner") e.knock.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(7);
            }
            break;
          case "strike":
            if (e.timer <= 0 && e.combo > 0) {
              // the second blow: quicker, angrier
              e.combo--;
              e.state = "windup";
              e.timer = e.windup * 0.55;
              this.onWindup?.(e);
            } else if (e.timer <= 0) {
              // sometimes it follows straight through with another
              if (e.kind === "hollow" && !e.stalk && Math.random() < 0.3) e.combo = 1;
              e.state = "recover";
              e.timer = e.kind === "warden" ? 0.9 : e.kind === "runner" ? 0.5 : 0.8;
              // swung itself out: it has to stop and get its breath, and it's open
              if (e.tire >= 4) {
                e.tire = 0;
                e.combo = 0;
                e.timer = 1.7;
                e.windedT = 1.7;
                e.openT = 1.2;
                this.onWinded?.(e);
              }
            }
            break;
          case "slamUp": {
            // telegraphed ground slam: get out of the red ring or jump
            const ring = e.ring!;
            ring.position.set(e.pos.x, ground + 0.1, e.pos.z);
            const k = 1 - e.timer / 1.3;
            ring.scale.setScalar(0.2 + k * 0.8);
            (ring.material as THREE.MeshBasicMaterial).opacity = 0.2 + k * 0.5;
            if (e.timer <= 0) {
              (ring.material as THREE.MeshBasicMaterial).opacity = 0;
              this.onSlam?.(e);
              for (const p of targets) {
                const pd = Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
                if (pd < 7 && !p.airborne && p.invuln <= 0) {
                  p.damage(e.dmg * 1.2, e.pos, { unblockable: true });
                  if (p === me) this.onHitPlayer?.();
                }
              }
              if (fire && Math.hypot(fire.pos.x - e.pos.x, fire.pos.z - e.pos.z) < 7) fire.damage(e.dmg);
              e.state = "recover";
              e.timer = 1.1;
            }
            break;
          }
          case "recover":
            turn(2);
            move = e.speed * 0.15;
            if (e.timer <= 0) {
              e.state = "chase";
              if (!e.stalk && e.kind !== "warden" && e.kind !== "shaman") e.rest = 1.2 + Math.random() * 1.4;
              if (e.stalk) {
                // it struck (or was struck): back off and start working up to it again
                if (!e.classic) e.mind = "stalk";
                e.committed = false;
                e.courage = Math.min(e.courage, 0) - Math.random() * 0.3;
                e.flee = Math.max(e.flee, 0.7);
              }
            }
            break;
        }

        // Warden summons when wounded
        if (e.kind === "warden") {
          const f = e.hp / e.maxHp;
          if ((f < 0.66 && e.summons === 0) || (f < 0.33 && e.summons === 1)) {
            e.summons++;
            this.spawnAround(e.pos, 3, 8, 12);
            this.onSummon?.(e);
          }
        }

        // movement + separation
        const fx = Math.sin(e.yaw);
        const fz = Math.cos(e.yaw);
        let vx = fx * move + e.knock.x;
        let vz = fz * move + e.knock.z;
        e.knock.multiplyScalar(Math.max(0, 1 - dt * 8));
        for (const o of this.list) {
          if (o === e || !o.alive) continue;
          const ox = e.pos.x - o.pos.x;
          const oz = e.pos.z - o.pos.z;
          const d = Math.hypot(ox, oz);
          const min = 0.9 * (e.scale + o.scale) * 0.6;
          if (d < min && d > 0.001) {
            vx += (ox / d) * (min - d) * 6;
            vz += (oz / d) * (min - d) * 6;
          }
        }
        const pdx = player.pos.x - e.pos.x;
        const pdz = player.pos.z - e.pos.z;
        const pd = Math.hypot(pdx, pdz);
        if (pd < 0.9 * e.scale && pd > 0.001) {
          vx -= (pdx / pd) * 3;
          vz -= (pdz / pd) * 3;
        }
        // in short steps against walls and hulls, so a lunge can't pass through one
        const ns = Math.min(6, Math.ceil((Math.hypot(vx, vz) * dt) / 0.12));
        for (let i = 0; i < ns; i++) {
          e.pos.x += (vx * dt) / ns;
          e.pos.z += (vz * dt) / ns;
          pushOut(e.pos, 0.32 * e.scale, e.pos.y - e.lift);
        }
        for (const c of this.extraColliders.length && Math.hypot(e.pos.x - this.extraAt.x, e.pos.z - this.extraAt.z) < 70 ? this.colliders.concat(this.extraColliders) : this.colliders) {
          const cx = e.pos.x - c.x;
          const cz = e.pos.z - c.z;
          const d = Math.hypot(cx, cz);
          const min = c.r + 0.4 * e.scale;
          if (d < min && d > 0.001) {
            e.pos.x = c.x + (cx / d) * min;
            e.pos.z = c.z + (cz / d) * min;
          }
        }
        // walls, hulls, furniture: they can't walk through them either
        pushOut(e.pos, 0.32 * e.scale, e.pos.y - e.lift);
        if (e.state !== "spawn") e.pos.y = groundUnder(e.pos.x, e.pos.z, e.pos.y - e.lift) + e.lift;
      }

      // animation
      m.root.position.copy(e.pos);
      m.root.rotation.y = e.yaw;
      const am = Math.abs(move);
      e.walk += dt * am * 2.2;
      const sw = Math.sin(e.walk) * Math.min(1, am / 3) * 0.7;
      e.flinch.multiplyScalar(Math.exp(-dt * 7));
      if (m instanceof Person) {
        if (!IK_OFF) {
          // feet on the real ground while it stands, stalks and walks (not mid-lunge)
          m.ground ??= groundUnder;
          const want = e.state === "spawn" || e.state === "strike" || e.state === "slamUp" ? 0 : 1 - THREE.MathUtils.smoothstep(am, 2, 4.5);
          m.ikW += (want - m.ikW) * Math.min(1, dt * 8);
        }
        animatePerson(e, m, am);
        m.root.rotation.y = e.yaw;
        applyFlinch(m.root, e);
        e.bar.visible = e.hp < e.maxHp && e.kind !== "warden";
        if (e.bar.visible) {
          e.bar.position.set(e.pos.x, e.pos.y + 2.25 * e.scale, e.pos.z);
          e.bar.quaternion.copy(camera.quaternion);
          const f = Math.max(0, e.hp / e.maxHp);
          e.barFill.scale.x = f;
          e.barFill.position.x = -0.43 * (1 - f);
        }
        continue;
      }
      m.legL.rotation.x = sw;
      m.legR.rotation.x = -sw;
      m.armL.rotation.x = -sw * 0.8;
      m.eyes.emissiveIntensity = 2;
      if (e.orb) e.orb.emissiveIntensity = 1.5;
      if (e.tell) e.tell.emissiveIntensity = 0.2;
      if (e.state === "windup") {
        const k = 1 - e.timer / e.windup;
        if (e.kind === "shaman") {
          m.armR.rotation.x = -k * 2.6;
          if (e.orb) e.orb.emissiveIntensity = 1.5 + k * 10;
          if (e.tell) e.tell.emissiveIntensity = 0.2 + k * 4;
        } else {
          m.armR.rotation.x = -0.6 - k * 1.8;
          m.body.rotation.x = -0.15 * k;
        }
        m.eyes.emissiveIntensity = 2 + k * 8;
      } else if (e.state === "strike") {
        m.armR.rotation.x = -0.9;
        m.body.rotation.x = 0.25;
      } else if (e.state === "slamUp") {
        const k = 1 - e.timer / 1.3;
        m.armR.rotation.x = -k * 3;
        m.armL.rotation.x = -k * 3;
        m.eyes.emissiveIntensity = 2 + k * 10;
        m.root.position.y = e.pos.y + Math.sin(k * Math.PI) * 0.6;
      } else {
        m.armR.rotation.x += (-0.5 - m.armR.rotation.x) * Math.min(1, dt * 8);
        m.body.rotation.x += (0 - m.body.rotation.x) * Math.min(1, dt * 8);
      }
      if (e.kind === "runner") m.body.rotation.x = Math.max(m.body.rotation.x, am > 1 ? 0.35 : 0);
      if (e.kind === "thing") {
        // trot: diagonal pairs together
        const g = Math.sin(e.walk * 1.4) * Math.min(1, am / 2) * 0.6;
        m.legL.rotation.x = g;
        m.armR.rotation.x = g;
        m.legR.rotation.x = -g;
        m.armL.rotation.x = -g;
        const k = e.state === "windup" ? 1 - e.timer / e.windup : 0;
        m.body.rotation.x = e.state === "windup" ? 0.22 * k : e.state === "strike" ? -0.18 : 0;
        m.head.rotation.x = e.state === "windup" ? 0.3 * k : Math.sin(t * 2 + e.walk) * 0.05;
        m.body.position.y = 0.72 + Math.abs(g) * 0.05;
      }
      m.head.rotation.y = Math.sin(t * 1.3 + e.walk) * 0.1;
      applyFlinch(m.root, e);

      // health bar
      e.bar.visible = e.hp < e.maxHp && e.kind !== "warden";
      if (e.bar.visible) {
        e.bar.position.set(e.pos.x, e.pos.y + (e.kind === "thing" ? 1.35 : 2.25) * e.scale, e.pos.z);
        e.bar.quaternion.copy(camera.quaternion);
        const f = Math.max(0, e.hp / e.maxHp);
        e.barFill.scale.x = f;
        e.barFill.position.x = -0.43 * (1 - f);
      }
    }
    for (const e of gone) this.remove(e);
    this.list = this.list.filter((e) => e.alive || e.deadFor <= 4);
    this.updateBolts(dt, targets, me, fire);
  }

  /** A stalker that used to be a person. It watches from the trees, slips
   *  away when you come at it, follows when you walk, stands at the edge of
   *  your light, tests you with a rush that stops short, and only comes in
   *  properly when it's worked itself up to it. Sometimes, when it's been out
   *  of sight a while, it's standing where you were a minute ago. */
  /**
   * A plain chaser's fight: come in on a curve so a group arrives from the sides, wait
   * its turn at the edge when others are already swinging, limp off once when badly hurt,
   * and (brutes) charge from range.
   */
  private tactics(e: Enemy, dt: number, dist: number, toward: number, busy: number) {
    // badly hurt: it backs off once, then comes again
    if (!e.hurtOnce && e.hp > 0 && e.hp / e.maxHp < 0.34 && e.kind !== "brute") {
      e.hurtOnce = true;
      e.hurtRun = 1.4 + Math.random();
    }
    if (e.hurtRun > 0) {
      e.hurtRun -= dt;
      if (e.hurtRun <= 0) e.regroupT = 2.4;
      return { want: toward + Math.PI + e.strafe * 0.4, move: e.speed * 0.55, rate: 5, mayStrike: false };
    }
    // a mate went down beside it: it backs off, then goes to the others
    if (e.shaken > 0) {
      e.shaken -= dt;
      if (e.shaken <= 0) e.regroupT = 2.4;
      return { want: toward + Math.PI + e.strafe * 0.6, move: e.speed * (dist < 4 ? 0.75 : 0.35), rate: 5, mayStrike: false };
    }
    // regroup: close up on the nearest of the others before going back in together
    if (e.regroupT > 0) {
      e.regroupT -= dt;
      let mate: Enemy | null = null;
      let md = Infinity;
      for (const o of this.list) {
        if (o === e || !o.alive || o.state === "spawn") continue;
        const d = Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z);
        if (d < md && d < 30) {
          md = d;
          mate = o;
        }
      }
      if (mate && md > 2.6 && dist > 3) return { want: Math.atan2(mate.pos.x - e.pos.x, mate.pos.z - e.pos.z), move: e.speed * 0.8, rate: 5, mayStrike: false };
      e.regroupT = 0;
    }
    // the brute's charge: lines up, then comes straight at you, hard to turn
    if (e.kind === "brute") {
      if (e.charge > 0) {
        e.charge -= dt;
        return { want: toward, move: e.speed * 2.6, rate: 0.8, mayStrike: dist < e.range + 0.6 };
      }
      if (dist > 6 && dist < 13 && e.turn && Math.random() < dt * 0.5) {
        e.charge = 1.1;
        this.onWindup?.(e);
      }
    }
    // not its turn: circle at the edge, sidestepping, sometimes darting in to test you
    void busy;
    if (!e.turn && dist < 6 && e.state === "chase") {
      e.circleT -= dt;
      if (e.circleT <= 0) {
        e.circleT = 1.2 + Math.random() * 1.6;
        if (Math.random() < 0.35) e.strafe *= -1;
      }
      const keep = 3.4 + (e.kind === "brute" ? 1 : 0);
      const radial = dist < keep - 0.4 ? -0.6 : dist > keep + 0.6 ? 0.6 : 0;
      return { want: toward + e.strafe * (Math.PI / 2 - radial), move: e.speed * 0.45, rate: 5, mayStrike: false };
    }
    // closing: half of them curve in from the side instead of walking straight at you
    const flank = e.id % 2 === 0 ? e.strafe * Math.min(1, Math.max(0, (dist - 2.5) / 7)) * 0.65 : 0;
    return { want: toward + flank, move: e.speed, rate: 6, mayStrike: true };
  }

  private mindStep(e: Enemy, dt: number, player: PlayerLike, dist: number, toward: number) {
    const go = (m: Mind, t: number) => {
      e.mind = m;
      e.mindT = t;
      e.committed = m === "attack";
      if (m !== "stalk") e.pausing = false;
    };
    const away = toward + Math.PI;
    const fear = this.fear;
    const dFire = fear ? Math.hypot(e.pos.x - fear.pos.x, e.pos.z - fear.pos.z) : Infinity;
    const playerInLight = !!fear && Math.hypot(player.pos.x - fear.pos.x, player.pos.z - fear.pos.z) < fear.r;
    let look = Math.atan2(e.pos.x - player.pos.x, e.pos.z - player.pos.z) - (player.yaw ?? 0);
    look = Math.atan2(Math.sin(look), Math.cos(look));
    const watched = Math.abs(look) < 0.65;
    let rate = 0.12 * this.aggression * e.bold;
    if (!watched) rate *= 1.9;
    if (playerInLight && fear) rate *= 1 - 0.75 * fear.k;
    e.murmurT -= dt;
    if (e.murmurT <= 0 && e.model.root.visible) {
      e.murmurT = 6 + Math.random() * 8;
      this.onMurmur?.(e);
    }
    e.mindT -= dt;

    // it hears you: loud steps pull it out of hiding toward where you are
    const earshot = 8 + this.playerNoise * 22;
    if (this.playerNoise > 0.45 && dist < earshot && (e.mind === "hide" || e.mind === "observe" || e.mind === "search") && Math.random() < dt * this.playerNoise * 1.2) go("follow", 4 + Math.random() * 3);

    // hurt or startled: it backs away first and thinks later
    if (e.flee > 0) {
      e.flee -= dt;
      return { want: away + e.strafe * 0.5, move: e.speed * 0.7, rate: 6, attack: false };
    }
    // strong light: it won't stand in it unless it's already coming for you
    if (fear && fear.k > 0.4 && dFire < fear.r * 0.85 && e.mind !== "attack" && e.mind !== "test") go("retreat", 1.2);

    switch (e.mind) {
      case "observe": {
        // standing among the trees, watching. Too close and it's gone.
        e.courage += rate * 0.5 * dt;
        if (dist < 9) {
          go("hide", 2.5);
          break;
        }
        if (e.mindT <= 0) go(e.courage > 0.35 ? "stalk" : Math.random() < 0.5 ? "follow" : "stalk", 6 + Math.random() * 6);
        if (dist > 24) return { want: toward, move: e.speed * 0.45, rate: 3, attack: false };
        return { want: toward, move: 0, rate: 2, attack: false };
      }
      case "hide": {
        // away, toward the nearest trunk on the far side from you
        let want = away;
        const c = this.coverAway(e, player);
        if (c) want = Math.atan2(c.x - e.pos.x, c.z - e.pos.z);
        if (e.mindT <= 0 || (!watched && dist > 13)) {
          // and then it isn't there
          e.model.root.visible = false;
          e.bar.visible = false;
          e.hiddenT = 6 + Math.random() * 9;
          go("search", 99);
        }
        return { want, move: e.speed * 0.95, rate: 7, attack: false };
      }
      case "search": {
        if (!e.model.root.visible) {
          e.hiddenT -= dt;
          if (e.hiddenT > 0) return { want: toward, move: 0, rate: 1, attack: false };
          // back: where you were standing a while ago, if that's out of your sight
          const old = this.crumbs.find((c) => this.clock - c.t > 12 && Math.hypot(c.x - player.pos.x, c.z - player.pos.z) > 12 && !(fear && Math.hypot(c.x - fear.pos.x, c.z - fear.pos.z) < fear.r));
          if (old) e.pos.set(old.x, heightAt(old.x, old.z), old.z);
          else {
            const a = (player.yaw ?? 0) + Math.PI + (Math.random() - 0.5);
            e.pos.set(player.pos.x + Math.sin(a) * 20, 0, player.pos.z + Math.cos(a) * 20);
            e.pos.y = heightAt(e.pos.x, e.pos.z);
          }
          e.yaw = Math.atan2(player.pos.x - e.pos.x, player.pos.z - e.pos.z);
          e.model.root.visible = true;
          go("observe", 5 + Math.random() * 4);
        }
        return { want: toward, move: 0, rate: 3, attack: false };
      }
      case "follow": {
        // keeping pace a long way back; stops when you stop; copies your steps
        e.courage += rate * dt;
        if (dist < 7) {
          go("hide", 2);
          break;
        }
        if (this.pSpeed > 2 && Math.random() < dt * 0.25) this.onImitate?.(e);
        if (e.mindT <= 0) go("stalk", 8);
        const move = dist > 14 ? e.speed * 0.6 * Math.min(1, this.pSpeed / 4 + 0.3) : dist < 10 ? 0 : e.speed * 0.25;
        return { want: toward, move, rate: 4, attack: false };
      }
      case "test": {
        // a rush that stops short: to see what you do
        if (dist < 3.4 || e.mindT <= 0) {
          e.courage = 0.45;
          go("retreat", 1.1);
          break;
        }
        return { want: toward, move: e.speed * 1.3, rate: 8, attack: false };
      }
      case "attack": {
        if (fear && dFire < fear.r * 0.55 && fear.k > 0.55 && Math.random() < dt * 1.2) {
          e.courage = -0.2;
          go("retreat", 1);
          break;
        }
        if (dist < e.range) return { want: toward, move: 0, rate: 8, attack: true };
        return { want: toward, move: e.speed * 1.15, rate: 7, attack: false };
      }
      case "retreat": {
        if (e.mindT <= 0) go(Math.random() < 0.5 ? "observe" : "stalk", 5);
        let want = away;
        if (fear && dFire < fear.r + 2) want = Math.atan2(e.pos.x - fear.pos.x, e.pos.z - fear.pos.z);
        return { want, move: e.speed * 0.75, rate: 6, attack: false };
      }
      default: {
        // stalk: the ring at the edge of the light (or around you), in bursts
        e.courage += rate * dt;
        const busy = this.list.filter((o) => o.alive && (o.committed || o.state === "windup" || o.state === "strike")).length;
        if (e.courage >= 1 && busy < this.maxAttackers) {
          if (!e.tested && Math.random() < 0.6) {
            e.tested = true;
            go("test", 1.4);
          } else go("attack", 99);
          break;
        }
        const c = playerInLight && fear ? fear.pos : player.pos;
        const ringR = Math.max(e.keepOff, playerInLight && fear ? fear.r + 1.5 : 6.5 + (e.id % 3));
        const dc = Math.hypot(e.pos.x - c.x, e.pos.z - c.z);
        const radial = dc - ringR;
        const out = Math.atan2(e.pos.x - c.x, e.pos.z - c.z);
        let want = out + (e.strafe * Math.PI) / 2;
        if (radial > 1.5) want = out + Math.PI + e.strafe * 0.35;
        else if (radial < -1.2) want = out + e.strafe * 0.35;
        e.burstT -= dt;
        if (e.burstT <= 0) {
          e.pausing = !e.pausing;
          e.burstT = e.pausing ? 0.5 + Math.random() * 1.4 : 0.5 + Math.random() * 1.3;
          if (!e.pausing && Math.random() < 0.3) e.strafe *= -1;
          if (e.pausing && Math.random() < 0.15 && e.model instanceof Person) void e.model.play("hitHead", 0.45);
        }
        if (e.pausing) return { want: toward, move: 0, rate: 3, attack: false };
        return { want, move: e.speed * (Math.abs(radial) > 1.5 ? 0.55 : 0.38), rate: 5, attack: false };
      }
    }
    return { want: toward, move: 0, rate: 4, attack: false };
  }

  /** The nearest trunk on the far side of e from the player. */
  private coverAway(e: Enemy, player: PlayerLike) {
    let best: { x: number; z: number } | null = null;
    let bd = 14;
    for (const c of this.cover) {
      const d = Math.hypot(c.x - e.pos.x, c.z - e.pos.z);
      if (d > bd) continue;
      const fromP = Math.hypot(c.x - player.pos.x, c.z - player.pos.z);
      if (fromP < Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z)) continue;
      bd = d;
      best = c;
    }
    return best;
  }

  /** One frame of a stalker's chase: hold a ring outside the light (or around
   *  you), move in bursts, stop and stare, switch sides, and only rush in once
   *  it has worked itself up to it and nobody else is already attacking. */
  private stalkStep(e: Enemy, dt: number, player: PlayerLike, dist: number, toward: number) {
    e.murmurT -= dt;
    if (e.murmurT <= 0) {
      e.murmurT = 5 + Math.random() * 7;
      this.onMurmur?.(e);
    }
    if (e.flee > 0) {
      e.flee -= dt;
      return { want: toward + Math.PI + (e.strafe * 0.5), move: e.speed * 0.7, rate: 6, attack: false };
    }
    const fear = this.fear;
    const dFire = fear ? Math.hypot(e.pos.x - fear.pos.x, e.pos.z - fear.pos.z) : Infinity;
    const playerInLight = !!fear && Math.hypot(player.pos.x - fear.pos.x, player.pos.z - fear.pos.z) < fear.r;
    let look = Math.atan2(e.pos.x - player.pos.x, e.pos.z - player.pos.z) - (player.yaw ?? 0);
    look = Math.atan2(Math.sin(look), Math.cos(look));
    const watched = Math.abs(look) < 0.65;

    let rate = 0.12 * this.aggression * e.bold;
    if (!watched) rate *= 1.9; // it comes when you aren't looking
    if (playerInLight && fear) rate *= 1 - 0.75 * fear.k;
    e.courage += rate * dt;

    if (e.committed) {
      // and still, right at the fire, it can lose its nerve
      if (fear && dFire < fear.r * 0.55 && fear.k > 0.55 && Math.random() < dt * 1.2) {
        e.committed = false;
        e.courage = -0.2;
        e.flee = 0.8;
        return { want: toward + Math.PI, move: e.speed * 0.7, rate: 7, attack: false };
      }
      if (dist < e.range) return { want: toward, move: 0, rate: 8, attack: true };
      return { want: toward, move: e.speed * 1.15, rate: 7, attack: false };
    }
    const busy = this.list.filter((o) => o.alive && (o.committed || o.state === "windup" || o.state === "strike")).length;
    if (e.courage >= 1 && busy < this.maxAttackers) {
      e.committed = true;
      e.pausing = false;
      return { want: toward, move: e.speed * 1.15, rate: 7, attack: false };
    }

    // circle: the edge of the light if you're in it, else a few metres off you
    const c = playerInLight && fear ? fear.pos : player.pos;
    const ringR = Math.max(e.keepOff, playerInLight && fear ? fear.r + 1.5 : 6.5 + (e.id % 3));
    const dc = Math.hypot(e.pos.x - c.x, e.pos.z - c.z);
    const radial = dc - ringR;
    const out = Math.atan2(e.pos.x - c.x, e.pos.z - c.z);
    let want = out + (e.strafe * Math.PI) / 2;
    if (radial > 1.5) want = out + Math.PI + e.strafe * 0.35;
    else if (radial < -1.2) want = out + e.strafe * 0.35;

    e.burstT -= dt;
    if (e.burstT <= 0) {
      e.pausing = !e.pausing;
      e.burstT = e.pausing ? 0.5 + Math.random() * 1.4 : 0.5 + Math.random() * 1.3;
      if (!e.pausing && Math.random() < 0.3) e.strafe *= -1;
      if (e.pausing && Math.random() < 0.18 && e.model instanceof Person) void e.model.play("hitHead", 0.45);
    }
    if (e.pausing) return { want: toward, move: 0, rate: 3, attack: false }; // stop, and stare
    return { want, move: e.speed * (Math.abs(radial) > 1.5 ? 0.55 : 0.38), rate: 5, attack: false };
  }

  /** Host: compact snapshot of every enemy (incl. the recently dead). */
  snapshot(): EnemySnap[] {
    const r = (v: number) => Math.round(v * 100) / 100;
    return this.list.map((e) => [e.id, KINDS.indexOf(e.kind), r(e.pos.x), r(e.pos.z), r(e.yaw), STATES.indexOf(e.state), r(e.timer), r(e.hp), r(e.maxHp)]);
  }

  /** Client: make the local puppets match the host. */
  applySnapshot(snap: EnemySnap[]) {
    const seen = new Set<number>();
    for (const [id, k, x, z, yaw, st, timer, hp, maxHp] of snap) {
      seen.add(id);
      const state = STATES[st];
      let e = this.list.find((q) => q.id === id);
      if (!e) {
        if (state === "dead") continue;
        e = this.spawn(KINDS[k], new THREE.Vector3(x, 0, z), { rise: state === "spawn" });
        e.id = id;
        e.yaw = yaw;
      }
      e.netPos = new THREE.Vector3(x, 0, z);
      e.netYaw = yaw;
      e.maxHp = maxHp;
      if (hp < e.hp) e.flash = 0.15;
      e.hp = hp;
      if (!e.alive) continue;
      if (state === "dead") this.kill(e);
      else {
        e.state = state;
        e.timer = timer;
      }
    }
    for (const e of this.list) {
      if (!seen.has(e.id) && e.alive) {
        this.scene.remove(e.model.root, e.bar);
        if (e.ring) this.scene.remove(e.ring);
        e.state = "dead";
        e.deadFor = 99;
      }
    }
  }

  /** Client: show a bolt the host's shaman cast (visual only). */
  castBoltFrom(id: number, to: THREE.Vector3) {
    const e = this.list.find((q) => q.id === id);
    if (!e) return;
    const from = new THREE.Vector3(e.pos.x, e.pos.y + 2.0, e.pos.z);
    const s = new THREE.Sprite(this.boltMat);
    s.scale.setScalar(1.1);
    s.position.copy(from);
    this.scene.add(s);
    this.bolts.push({ mesh: s, vel: to.clone().sub(from).normalize().multiplyScalar(15), life: 3, dmg: 0 });
  }

  /** A bolt from e toward a point, for a boss's volley. */
  boltAt(e: Enemy, to: THREE.Vector3, dmg: number) {
    const from = new THREE.Vector3(e.pos.x, e.pos.y + 2.4, e.pos.z);
    const s = new THREE.Sprite(this.boltMat);
    s.scale.setScalar(1.3);
    s.position.copy(from);
    this.scene.add(s);
    this.onCast?.(e, to.clone());
    this.bolts.push({ mesh: s, vel: to.clone().sub(from).normalize().multiplyScalar(17), life: 3, dmg });
  }

  private castBolt(e: Enemy, player: PlayerLike) {
    const from = new THREE.Vector3(e.pos.x, e.pos.y + 2.0, e.pos.z);
    const to = new THREE.Vector3(player.pos.x, player.pos.y + 1.1, player.pos.z);
    const s = new THREE.Sprite(this.boltMat);
    s.scale.setScalar(1.1);
    s.position.copy(from);
    this.scene.add(s);
    this.onCast?.(e, to.clone());
    this.bolts.push({ mesh: s, vel: to.sub(from).normalize().multiplyScalar(15), life: 3, dmg: e.dmg });
  }

  private updateBolts(dt: number, players: PlayerLike[], me: PlayerLike, fire: FireLike | null) {
    for (const b of this.bolts) {
      b.life -= dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      b.mesh.scale.setScalar(1 + Math.sin(b.life * 30) * 0.15);
      const p = b.mesh.position;
      const hitP = players.find((pl) => Math.hypot(p.x - pl.pos.x, p.y - (pl.pos.y + 1.1), p.z - pl.pos.z) < 0.9);
      if (hitP) {
        if (hitP.invuln <= 0 && !this.puppet) {
          hitP.damage(b.dmg, p, { ranged: true });
          if (hitP === me) this.onHitPlayer?.();
        } else if (hitP === me && (hitP.dashT ?? 0) > 0) this.onDodged?.(null);
        b.life = 0;
      } else if (fire && Math.hypot(p.x - fire.pos.x, p.z - fire.pos.z) < 1.3) {
        fire.damage(b.dmg * 0.5);
        b.life = 0;
      } else if (p.y < heightAt(p.x, p.z)) b.life = 0;
      if (b.life <= 0) this.scene.remove(b.mesh);
    }
    this.bolts = this.bolts.filter((b) => b.life > 0);
  }
}

/** Real people: a base loop from the ground speed and a clip on each change
 *  of state, timed to the AI's windups. */
function animatePerson(e: Enemy, m: Person, am: number) {
  const fresh = e.state !== e.animState;
  e.animState = e.state;
  if (e.orb) e.orb.emissiveIntensity = 1.5;
      if (e.tell) e.tell.emissiveIntensity = 0.2;
  m.eyes.emissiveIntensity = 2;
  if (e.pose && e.state !== "dead") {
    m.setBase(e.pose, 1, 0.45);
    return;
  }
  switch (e.state) {
    case "spawn":
      m.setBase("crouch", 1, 0.1);
      break;
    case "windup": {
      const k = 1 - e.timer / e.windup;
      m.eyes.emissiveIntensity = 2 + k * 8;
      if (e.kind === "shaman") {
        if (e.orb) e.orb.emissiveIntensity = 1.5 + k * 10;
          if (e.tell) e.tell.emissiveIntensity = 0.2 + k * 4;
        if (fresh) void m.play("cast", 0.5 / Math.max(0.2, e.windup));
      } else if (fresh) {
        // the swing lands ~0.62s into the clip: line that up with the strike
        void m.play(e.kind === "runner" ? "jab" : "attack", Math.max(0.6, 0.62 / Math.max(0.15, e.windup)));
      }
      break;
    }
    case "slamUp": {
      const k = 1 - e.timer / 1.3;
      m.eyes.emissiveIntensity = 2 + k * 10;
      m.root.position.y = e.pos.y + Math.sin(k * Math.PI) * 0.6;
      if (fresh) void m.play("jumpStart", 1.05);
      break;
    }
    case "strike":
    case "recover":
      m.move(am * 0.6, true);
      break;
    default: {
      const run = e.kind === "runner" || e.kind === "brute" ? 1.35 : 1;
      // unaware: an ordinary shamble, arms down, not the fighting stance
      m.move(am * run, !e.unaware);
    }
  }
}
