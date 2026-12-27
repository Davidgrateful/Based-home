// Player controller: first-person while trapped in the ambulance, then a
// third-person over-the-shoulder camera once outside.

import { motion } from "./motion";
import * as THREE from "three";
import { buildAxe, buildPlayerModel, DEFAULT_LOOK, type Humanoid, type Look } from "./models";
import { Person } from "./people";

/** How the thing in your hand handles. */
/** How far into the swing clip its backswing peaks (the charged blow's held pose). */
export let CHARGE_POSE = 0.18;
export const setChargePose = (f: number) => (CHARGE_POSE = f);
/** The first moments of a raised guard: a blow met then is turned aside (a parry). */
export const PARRY_WIN = 0.2;
const SHOVE_T = 0.32;
const SHOVE_COST = 14;
/** stamina a swing costs (light, heavy); with less than that you swing tired */
const SWING_COST = [8, 16];

export type HurtResult = "none" | "hit" | "block" | "parry" | "broke";

export interface Gear {
  /** stamina a blocked blow costs, times its damage (a knife blocks badly; default 1) */
  guard?: number;
  /** one-handed: the off hand stays off it (a knife) */
  oneHand?: boolean;
  /** seconds a light swing takes, and until the next */
  swing: number;
  cd: number;
  heavySwing: number;
  heavyCd: number;
  /** hits in the chain: 3 ends in a heavy overhead */
  combo: number;
  /** every blow lands like a heavy (the pipe) */
  allHeavy: boolean;
  /** damage multiplier */
  dmg: number;
  reach: number;
  arc: number;
  ranged: boolean;
}
export const AXE_GEAR: Gear = { swing: 0.4, cd: 0.46, heavySwing: 0.58, heavyCd: 0.74, combo: 3, allHeavy: false, dmg: 1, reach: 2.7, arc: 1.2, ranged: false };

export class Input {
  keys = new Set<string>();
  pressed = new Set<string>();
  mdx = 0;
  mdy = 0;
  attack = false;
  dash = false;
  /** Right mouse held: the guard. */
  guard = false;
  /** Left mouse held (a held swing winds up a heavy). */
  private lmb = false;
  locked = false;
  /** Touch: analog stick (x = strike right, y = forward), -1..1 */
  moveX = 0;
  moveY = 0;
  touch = false;
  /** Mouse sensitivity multiplier and invert-Y (settings). */
  sens = 1;
  invertY = false;
  private settleUntil = 0;
  private el: HTMLElement;

  constructor(el: HTMLElement) {
    this.el = el;
    addEventListener("keydown", (e) => {
      // typing into a field (your name, a message) isn't playing
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (["Space", "Tab", "ArrowUp", "ArrowDown"].includes(e.code)) e.preventDefault();
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    addEventListener("blur", () => {
      this.keys.clear();
      this.guard = false;
      this.lmb = false;
    });
    el.addEventListener("mousedown", (e) => {
      if (!this.locked) return;
      if (e.button === 0) {
        this.attack = true;
        this.lmb = true;
      }
      if (e.button === 2) this.guard = true;
      if (e.button === 1) {
        e.preventDefault();
        this.pressed.add("Tab"); // middle click: lock on
      }
    });
    addEventListener("mouseup", (e) => {
      if (e.button === 0) this.lmb = false;
      if (e.button === 2) this.guard = false;
    });
    addEventListener("contextmenu", (e) => e.preventDefault());
    document.addEventListener("pointerlockchange", () => {
      this.locked = document.pointerLockElement === el;
      this.settleUntil = performance.now() + 150;
    });
    addEventListener("mousemove", (e) => {
      if (!this.locked) return;
      // Browsers can report one huge bogus delta right after locking the pointer.
      if (performance.now() < this.settleUntil || Math.abs(e.movementX) > 250 || Math.abs(e.movementY) > 250) return;
      this.mdx += e.movementX * this.sens;
      this.mdy += e.movementY * this.sens * (this.invertY ? -1 : 1);
    });
  }

  lock() {
    if (this.touch) return; // phones and tablets play without pointer lock
    const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined;
    p?.catch?.(() => {});
  }

  down(c: string) {
    return this.keys.has(c);
  }
  /** Guard held on any device: right mouse, X, a pad's LB, the touch button. */
  get guarding() {
    return this.guard || this.keys.has("KeyX") || this.keys.has("Guard");
  }
  /** The attack held down on any device (left mouse, F, a pad's RB/RT, the touch button). */
  get attackHeld() {
    return this.lmb || this.keys.has("KeyF") || this.keys.has("AttackHold");
  }
  tap(c: string) {
    return this.pressed.has(c);
  }
  endFrame() {
    this.mdx = this.mdy = 0;
    this.pressed.clear();
    this.attack = this.dash = false;
  }
}

export interface Bounds {
  groundAt(x: number, z: number, feet?: number): number;
  lowAhead?(p: THREE.Vector3, dirX: number, dirZ: number): { h?: number } | null;
  constrain(p: THREE.Vector3, r: number): void;
}

export class Player {
  model: Humanoid;
  pos = new THREE.Vector3(0, 0.36, -1.2);
  vy = 0;
  yaw = 0;
  pitch = 0.05;
  facing = 0;
  hp = 100;
  maxHp = 100;
  stamina = 100;
  /** how deep it runs (Last breath raises it) */
  maxStamina = 100;
  /** a foot comes down (main.ts plays it) */
  onStep?: (speed: number) => void;
  medkits = 2;
  invuln = 0;
  hurtFlash = 0;
  airborne = false;
  private ikBounds: Bounds | null = null;
  /** Below 1 inside gravity anomalies (the Basin). */
  gravityMul = 1;
  /** A second, separate low-gravity source (the Gravity Array's terminal). */
  gravityK = 1;
  hasAxe = false;
  riftBound = false; // token-holder perk
  firstPerson = true;
  camDist = 0;
  /** Something hostile is close (set by the game each frame): the camera comes in. */
  danger = false;
  private tension = 0;
  frozen = false;
  /** Sitting (at a fire, on a bench): frozen, in the sitting clip. Story code sets it. */
  seated: false | "sit" | "sitTalk" = false;
  attackT = 0; // >0 while swinging
  attackCd = 0;
  combo = 0;
  comboWindow = 0;
  attackBuffer = 0;
  swingDur = 0.34;
  // stats (set from Memories upgrades)
  dmgMul = 1;
  regenMul = 1;
  /** hunger and thirst slow the breath coming back (needs.ts) */
  needRegen = 1;
  /** a heavy pack slows you (needs.ts) */
  carryMul = 1;
  /** the body snaps away from a blow: from where, how hard (0..1) */
  flinchAt(from: THREE.Vector3, k: number) {
    const dx = this.pos.x - from.x;
    const dz = this.pos.z - from.z;
    const l = Math.hypot(dx, dz) || 1;
    // into the body's own frame: x its left, z its forward
    const s = Math.sin(this.facing);
    const c = Math.cos(this.facing);
    this.flinchX = (dx * c - dz * s) / l;
    this.flinchZ = (dx * s + dz * c) / l;
    this.flinchK = Math.max(this.flinchK, k);
  }
  /**
   * What the body does under the clip, each frame: the breath (slow at rest,
   * heaving when spent), a limp when badly hurt, the snap away from a blow,
   * a shot's kick, the coil of a wind-up, and the head going to whatever's
   * closest and awake.
   */
  private bodyLayers(dt: number) {
    const m = this.model;
    if (!(m instanceof Person)) return;
    this.flinchK *= Math.exp(-dt * 7);
    this.recoilK *= Math.exp(-dt * 9);
    const spent = 1 - this.stamina / this.maxStamina;
    // about 15 breaths a minute at rest, up past 40 when spent
    this.breathT += dt * Math.PI * 2 * (0.26 + 0.5 * spent * spent);
    if (!this.poseHooked) {
      this.poseHooked = true;
      m.pose = (q) => this.applyBody(q);
    }
    // the head finds the threat (not while the camera's locked on, or in a scene)
    if (!this.frozen && !this.firstPerson && !this.seated) {
      const th = this.lockYaw === null ? this.threatAt?.() : null;
      let yawT = 0;
      let pitchT = 0;
      if (th) {
        const dx = th.x - this.pos.x;
        const dz = th.z - this.pos.z;
        const d = Math.hypot(dx, dz);
        let a = Math.atan2(dx, dz) - this.facing;
        a = Math.atan2(Math.sin(a), Math.cos(a));
        if (d < 16 && Math.abs(a) < 2) {
          yawT = THREE.MathUtils.clamp(a, -1.05, 1.05) * 0.9;
          pitchT = THREE.MathUtils.clamp(-(th.y + 1.4 - (this.pos.y + 1.6)) / Math.max(d, 1), -0.35, 0.35);
        }
      }
      m.lookYaw = yawT;
      m.lookPitch = pitchT;
    }
  }
  private applyBody(q: Person) {
    if (this.dashT > 0 || this.firstPerson || this.inVehicle) return;
    // a landing taken in the knees (the feet stay on the ground; the IK bends them)
    if (this.landDip > 0.01) q.lower(this.landDip * 0.09);
    const spent = 1 - this.stamina / this.maxStamina;
    // the breath: the chest rising, the head riding it
    const amp = 0.012 + 0.05 * spent * spent;
    const b = Math.sin(this.breathT) * amp;
    q.bend("spine_03", "x", -b);
    q.bend("neck_01", "x", b * 0.6);
    // spent and standing: bent over it, getting it back
    const bent = THREE.MathUtils.smoothstep(spent, 0.8, 0.98) * (1 - Math.min(1, this.spd / 2)) * (this.guarding ? 0.3 : 1);
    if (bent > 0.01) {
      q.bend("spine_02", "x", 0.2 * bent);
      q.bend("neck_01", "x", -0.15 * bent);
    }
    // a limp: the bad leg won't take the weight, so the hip drops onto it and the body leans off it
    const limpK = 1 - THREE.MathUtils.smoothstep(this.hp / this.maxHp, 0.12, 0.36);
    if (limpK > 0.01 && !this.airborne) {
      const go = Math.min(1, this.spd / 1.5);
      const st = Math.max(0, Math.sin(this.walk));
      q.lower((0.012 + 0.04 * st * st * go) * limpK);
      q.bend("spine_01", "z", (0.04 + 0.07 * st * go) * limpK);
      q.bend("spine_02", "x", 0.08 * limpK);
    }
    // the snap away from a blow (on top of whatever the clip does with it)
    const f = this.flinchK;
    if (f > 0.01) {
      q.bend("spine_02", "x", this.flinchZ * 0.3 * f);
      q.bend("spine_02", "z", -this.flinchX * 0.22 * f);
      q.bend("neck_01", "x", this.flinchZ * 0.25 * f);
    }
    // a shot's kick through the shoulders
    if (this.recoilK > 0.01) q.bend("spine_03", "x", -0.14 * this.recoilK);
    // winding up: the body coils, the hips sink
    const c = this.chargeT > 0 ? this.chargeK : 0;
    if (c > 0.01) {
      const e = c * (2 - c);
      q.bend("spine_03", "y", 0.4 * e);
      q.bend("spine_02", "x", -0.1 * e);
      q.lower(0.07 * e);
    }
  }
  /** a shot kicks back through the arms and shoulders */
  recoil(k = 1) {
    this.recoilK = Math.max(this.recoilK, k);
    this.pitch -= 0.03 * k;
    this.shake = Math.max(this.shake, 0.05 * k);
  }
  dodgeCost = 25;
  pickupBonus = 0;
  /** what a medkit gives back (Field medic raises it) */
  healAmount = 45;
  dashT = 0;
  dashDir = new THREE.Vector3();
  walk = 0;
  shake = 0;
  onSwingHit?: (facing: number, dmg: number, heavy: boolean, charged?: boolean) => number;
  // ---- the charged blow: hold the swing to wind up a heavy, let go to bring it down
  /** seconds held down since the press */
  private pressT = 0;
  /** > 0 while winding up */
  chargeT = 0;
  /** how far wound up, 0..1 (full at CHARGE_FULL seconds) */
  chargeK = 0;
  /** the swing in flight is a charged one (its wind-up, 0..1), or -1 */
  private charged = -1;
  private chargeRang = false;
  onCharge?: () => void;
  onChargeFull?: () => void;
  onChargeRelease?: (k: number) => void;
  // ---- the body under it all (pose layers): a flinch, the breath, a limp, a recoil
  private flinchK = 0;
  private flinchX = 0;
  private flinchZ = 0;
  private breathT = 0;
  private recoilK = 0;
  /** where the nearest threat is (set by the game), for the head to go to it */
  threatAt?: () => THREE.Vector3 | null;
  private poseHooked = false;
  // ---- the guard: hold to block, raise it on the blow to parry, swing from it to shove
  /** guard up this frame */
  guarding = false;
  /** seconds since it came up: under PARRY_WIN a blow is parried */
  guardT = 0;
  /** dropped and raised again too soon: no parry in that one */
  private parryLock = 0;
  /** knocked open: no guard until this runs out */
  guardBreak = 0;
  shoveT = 0;
  private shoveCd = 0;
  private shoveDone = false;
  /** spent stamina: it starts coming back after this */
  private restT = 0;
  /** this swing was thrown with nothing left: slower and weaker */
  private tiredSwing = false;
  /** the stance, eased: how much of the two-handed guard the arms hold */
  private stanceW = 0;
  private blockK = 0;
  private stanceT = 0;
  readonly guardPose = { w: 0, block: 0, shove: 0, offOnly: 0, t: 0, oneHand: false };
  /** a blow taken on the guard (true: it broke the guard) */
  onBlock?: (broke: boolean) => void;
  /** a blow turned aside on the guard's first instant */
  onParry?: (from: THREE.Vector3) => void;
  /** the shove lands: push what's in front of you; returns how many */
  onShove?: (facing: number) => number;
  /** the guard came up */
  onGuard?: () => void;
  onHurt?: () => void;
  cameraBlockers: THREE.Object3D[] = [];
  /** places the camera mustn't be (inside the ambulance from outside) */
  camAvoid?: (p: THREE.Vector3) => boolean;
  /** the farthest the camera may sit from the head (small rooms pull it in) */
  camCap = Infinity;
  /** driving: the camera pulls back and up into a chase cam, the body hides */
  camExtra = 0;
  inVehicle = false;
  swingYaw = 0;
  /** Returns the yaw toward a nearby enemy, or null. Used on touch screens. */
  /** The nearest enemy's bearing within range (and, if given, within `cone` radians of where you look). */
  aimAssist?: (from: THREE.Vector3, range?: number, cone?: number) => number | null;
  private ray = new THREE.Raycaster();
  /** current ground speed along the heading (m/s) */
  spd = 0;
  private lastSpd = 0;
  moveAngle = 0;
  private winded = 0;
  private lean = 0;
  private bodyPitch = 0;
  /** 0..1, set on landing; eases out (knees and camera dip) */
  landDip = 0;
  /** Phones: a slightly wider lens, closer camera, auto-follow behind. */
  touchCam = false;
  /** The lens at rest (settings: field of view). */
  baseFov = 68;
  private pivot = new THREE.Vector3();
  private pivotInit = false;
  private camClear = CAM_FREE;
  private camT = 0;
  private sprintCam = 0;
  private idleLook = 0;
  onLand?: (impact: number) => void;
  onJump?: () => void;
  onVault?: () => void;
  private vaultT = 0;
  private grade = 0;
  /** a skid on a hard reversal or stop at speed (k 0..1) */
  onSkid?: (k: number) => void;
  /** speed multiplier from what's underfoot: water, brush (set from outside each frame) */
  groundMul = 1;
  /** Crouched: slow, quiet, low (Z, R3 or the touch button toggles it). */
  crouched = false;
  /** 0..1 eased crouch, for the camera and pose. */
  crouchK = 0;
  /** yaw toward a locked-on target (set from outside), or null */
  lockYaw: number | null = null;
  /** a point the camera should keep in frame with you (the locked target), or null */
  camFocus: THREE.Vector3 | null = null;
  /** someone's talking: the camera leans in slowly, the lens narrows */
  talkCam = false;
  private talkK = 0;
  private focusK = 0;
  private focusAt = new THREE.Vector3();
  /** how deep you're wading (m) */
  wade = 0;
  private slopeMul = 1;
  private skidCd = 0;
  private swingDone = false;
  private axe?: THREE.Group;
  /** What's in your hand, set by the weapons module. Defaults to the axe. */
  gear: Gear = AXE_GEAR;
  /** Builds the mesh for what's in your hand (else the axe). */
  buildWeapon?: () => THREE.Group;
  /** A ranged weapon fired: returns false if it couldn't (no ammo). */
  onFire?: (yaw: number) => boolean;

  constructor(scene: THREE.Scene) {
    this.model = buildPlayerModel(DEFAULT_LOOK);
    scene.add(this.model.root);
  }

  /** Rebuild the survivor from a wardrobe look (character creator). */
  setLook(look: Look) {
    const parent = this.model.root.parent;
    const visible = this.model.root.visible;
    parent?.remove(this.model.root);
    this.model = buildPlayerModel(look);
    this.model.root.visible = visible;
    parent?.add(this.model.root);
    this.axe = undefined;
    this.refreshAxe();
  }

  equipAxe() {
    this.hasAxe = true;
    this.refreshAxe();
  }

  setRiftBound(on: boolean) {
    if (this.riftBound === on) return;
    this.riftBound = on;
    if (on) this.medkits += 1;
    this.refreshAxe();
  }

  /** Put what you're holding in your hand. */
  refreshWeapon() {
    this.refreshAxe();
  }

  private refreshAxe() {
    if (this.axe) this.model.weapon.remove(this.axe);
    if (!this.hasAxe) return;
    this.axe = this.buildWeapon?.() ?? buildAxe(this.riftBound);
    this.model.weapon.add(this.axe);
  }

  /**
   * Something hits you. A guard facing it takes the blow on the haft: at the
   * very start of the guard it's turned aside (a parry), after that it costs
   * stamina, and with too little stamina the guard breaks and half gets through.
   * `unblockable`: a slam, a grab; `ranged`: blocked, never parried.
   */
  damage(n: number, from: THREE.Vector3, o: { unblockable?: boolean; ranged?: boolean } = {}): HurtResult {
    if (this.invuln > 0 || this.hp <= 0) return "none";
    let broke = false;
    if (this.guarding && !o.unblockable) {
      const toward = Math.atan2(from.x - this.pos.x, from.z - this.pos.z);
      if (Math.abs(angleDiff(this.facing, toward)) < 1.2) {
        if (this.guardT < PARRY_WIN && !o.ranged) {
          this.invuln = 0.3;
          this.stamina = Math.min(this.maxStamina, this.stamina + 12);
          this.shake = Math.max(this.shake, 0.22);
          this.guardT = PARRY_WIN; // one parry per raise
          this.onParry?.(from);
          return "parry";
        }
        const cost = n * 1.6 * (this.gear.guard ?? 1);
        if (this.stamina >= cost) {
          this.stamina -= cost;
          this.restT = 0.7;
          this.invuln = 0.25;
          this.shake = Math.max(this.shake, 0.16);
          // the blow still shoves you back a step
          const k = new THREE.Vector3(this.pos.x - from.x, 0, this.pos.z - from.z).normalize();
          this.dashDir.copy(k).multiplyScalar(Math.min(7, 2 + n * 0.2));
          this.dashT = -0.12;
          this.onBlock?.(false);
          this.flinchAt(from, 0.35);
          return "block";
        }
        // nothing left to hold it with: the guard is knocked aside
        this.stamina = 0;
        this.restT = 1.1;
        this.guardBreak = 1.1;
        this.guarding = false;
        n *= 0.5;
        broke = true;
        this.onBlock?.(true);
      }
    }
    this.hp = Math.max(0, this.hp - n);
    this.invuln = 0.6;
    this.hurtFlash = 1;
    this.flinchAt(from, 1);
    this.chargeT = 0; // a blow knocks the wind-up out of you
    this.shake = 0.35;
    const k = new THREE.Vector3(this.pos.x - from.x, 0, this.pos.z - from.z).normalize();
    this.dashDir.copy(k).multiplyScalar(9);
    this.dashT = -0.18; // negative dashT = knockback, no i-frames from it
    if (this.model instanceof Person && this.attackT <= 0) void this.model.play(Math.random() < 0.5 ? "hitChest" : "hitHead", 1.1);
    this.onHurt?.();
    return broke ? "broke" : "hit";
  }

  heal() {
    if (this.medkits <= 0 || this.hp >= this.maxHp) return false;
    this.medkits--;
    this.hp = Math.min(this.maxHp, this.hp + this.healAmount);
    return true;
  }

  get damagePerHit() {
    return (this.riftBound ? 1.5 : 1) * this.dmgMul;
  }

  update(dt: number, input: Input, bounds: Bounds, camera: THREE.PerspectiveCamera) {
    // ---- look
    const turnKeys = (input.down("ArrowLeft") ? 1 : 0) - (input.down("ArrowRight") ? 1 : 0);
    const pitchKeys = (input.down("ArrowDown") ? 1 : 0) - (input.down("ArrowUp") ? 1 : 0);
    this.yaw -= input.mdx * 0.0024 - turnKeys * dt * 2.4;
    // locked on: the camera keeps the target framed (you can still nudge it)
    if (this.lockYaw !== null && !this.firstPerson) this.yaw = lerpAngle(this.yaw, this.lockYaw, Math.min(1, dt * 5));
    this.pitch = THREE.MathUtils.clamp(this.pitch + input.mdy * 0.0022 + pitchKeys * dt * 1.5, -0.7, 1.1);

    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2);
    this.attackCd = Math.max(0, this.attackCd - dt);
    this.shake = Math.max(0, this.shake - dt);

    // ---- guard and shove
    const melee = this.hasAxe && !this.gear.ranged;
    this.guardBreak = Math.max(0, this.guardBreak - dt);
    this.parryLock = Math.max(0, this.parryLock - dt);
    this.shoveCd = Math.max(0, this.shoveCd - dt);
    this.restT = Math.max(0, this.restT - dt);
    // committed: no guard mid-swing or mid-roll; it comes up the moment you're free
    const wantGuard = input.guarding && melee && !this.frozen && !this.inVehicle && this.guardBreak <= 0 && this.dashT <= 0 && this.attackT <= 0;
    if (wantGuard && !this.guarding) {
      this.guarding = true;
      this.guardT = this.parryLock > 0 ? PARRY_WIN : 0; // flicking it gives no parry
      this.onGuard?.();
    } else if (!wantGuard && this.guarding) {
      this.guarding = false;
      if (this.guardT < 0.6) this.parryLock = 0.45;
    }
    if (this.guarding) this.guardT += dt;
    // a swing from the guard is a shove: the haft driven out two-handed
    const swingPress = input.attack || input.tap("KeyF");
    const shovePress = (this.guarding && swingPress) || input.tap("Shove");
    if (shovePress && melee && !this.frozen && this.shoveT <= 0 && this.shoveCd <= 0 && this.dashT <= 0 && this.attackT <= 0) {
      if (this.stamina >= SHOVE_COST * 0.5) {
        this.stamina = Math.max(0, this.stamina - SHOVE_COST);
        this.restT = 0.6;
        this.shoveT = SHOVE_T;
        this.shoveCd = 0.85;
        this.shoveDone = false;
        const assisted = this.lockYaw ?? this.aimAssist?.(this.pos, 2.6) ?? null;
        this.swingYaw = assisted ?? this.yaw;
        this.facing = this.swingYaw;
        this.onSwing?.(false);
      }
    }
    if (this.shoveT > 0) {
      this.shoveT = Math.max(0, this.shoveT - dt);
      this.facing = lerpAngle(this.facing, this.swingYaw, Math.min(1, dt * 20));
      if (!this.shoveDone && this.shoveT < SHOVE_T * 0.5) {
        this.shoveDone = true;
        if (this.onShove?.(this.facing)) this.shake = Math.max(this.shake, 0.12);
      }
    }
    // the swing press went into the shove
    const swingNow = swingPress && !shovePress;

    // ---- move
    // Momentum, not teleporting velocity: the survivor leans into a start,
    // carries speed through a turn in an arc, and plants a foot to stop.
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const wish = new THREE.Vector3();
    if (!this.frozen) {
      if (input.down("KeyW")) wish.add(fwd);
      if (input.down("KeyS")) wish.sub(fwd);
      if (input.down("KeyD")) wish.add(right);
      if (input.down("KeyA")) wish.sub(right);
      // touch stick: analog, pushing it to the edge sprints
      if (input.moveX || input.moveY) wish.addScaledVector(fwd, input.moveY).addScaledVector(right, input.moveX);
    }
    const stick = Math.hypot(input.moveX, input.moveY);
    const moving = wish.lengthSq() > 0.0004;
    if (moving) wish.normalize();
    else wish.set(0, 0, 0);
    // the lie of the land: climbing costs speed and breath, a downhill runs a touch quicker
    const ax = this.pos.x + Math.sin(this.moveAngle) * 0.8;
    const az = this.pos.z + Math.cos(this.moveAngle) * 0.8;
    const grade = this.airborne ? 0 : (bounds.groundAt(ax, az, this.pos.y) - bounds.groundAt(this.pos.x, this.pos.z, this.pos.y)) / 0.8;
    this.grade += (grade - this.grade) * Math.min(1, dt * 5);
    this.vaultT = Math.max(0, this.vaultT - dt);
    this.slopeMul += ((grade > 0 ? 1 - Math.min(0.35, grade * 0.9) : 1 + Math.min(0.08, -grade * 0.3)) - this.slopeMul) * Math.min(1, dt * 6);
    this.skidCd = Math.max(0, this.skidCd - dt);
    // crouch: a toggle; sprinting, jumping or rolling stands you up
    if (input.tap("KeyZ") && !this.firstPerson && !this.airborne) this.crouched = !this.crouched;
    if (this.crouched && (this.airborne || this.dashT > 0 || ((input.down("ShiftLeft") || input.down("ShiftRight")) && moving))) this.crouched = false;
    this.crouchK += ((this.crouched ? 1 : 0) - this.crouchK) * Math.min(1, dt * 7);
    const sprint = moving && !this.crouched && !this.guarding && (input.down("ShiftLeft") || input.down("ShiftRight") || stick > 0.93) && this.stamina > 1 && !this.firstPerson;
    // a held sprint that runs dry drops to a jog, and has to breathe before it sprints again
    if (this.stamina <= 1) this.winded = 1.2;
    this.winded = Math.max(0, this.winded - dt);
    const canSprint = sprint && this.winded <= 0;
    // breath comes back after a moment's rest, slowly behind a held guard
    const regen = this.restT > 0 ? 0 : 18 * this.regenMul * this.needRegen * (this.guarding ? 0.4 : 1);
    this.stamina = THREE.MathUtils.clamp(this.stamina + (canSprint ? -22 * (1 + Math.max(0, grade) * 1.6 + this.wade) : regen) * dt, 0, this.maxStamina);
    let top = this.firstPerson ? 2.4 : canSprint ? 8.6 : 5.2;
    if (stick > 0 && !canSprint) top *= Math.max(0.3, Math.min(1, stick * 1.2));
    if (this.attackT > 0 || this.shoveT > 0) top *= 0.45;
    if (this.chargeT > 0) top *= 0.35;
    // badly hurt: a limp, slower and uneven
    const limpK = 1 - THREE.MathUtils.smoothstep(this.hp / this.maxHp, 0.12, 0.36);
    top *= 1 - 0.2 * limpK;
    if (this.guarding) top = Math.min(top, 2.1);
    if (this.crouched) top = Math.min(top, 2.3);
    // water, brush and slope (set each frame from what's underfoot)
    top *= this.groundMul * this.slopeMul * this.carryMul;

    // heading: turn toward the stick/keys at a rate that falls with speed,
    // so a sprint carves a curve and a standing turn is quick
    const prevFacing = this.facing;
    let target = moving ? top : 0;
    const squareTo = this.lockYaw !== null && !canSprint ? this.lockYaw : this.guarding ? this.yaw : null;
    if (moving && !this.firstPerson && this.attackT <= 0 && this.shoveT <= 0) {
      // locked on (or guarding) and not sprinting: square up to it and step around it
      const want = squareTo ?? Math.atan2(wish.x, wish.z);
      const diff = angleDiff(this.facing, want);
      const sp = this.spd / 8.6;
      // a hard reversal at speed: brake and pivot rather than moonwalk
      if (Math.abs(diff) > 2.3 && this.spd > 3.5) {
        target *= 0.25;
        if (this.skidCd <= 0 && !this.airborne) {
          this.onSkid?.(Math.min(1, this.spd / 8.6));
          this.skidCd = 0.7;
        }
      }
      else target *= 1 - Math.min(0.45, Math.abs(diff) / Math.PI) * sp;
      const rate = THREE.MathUtils.lerp(16, 7.5, Math.min(1, sp));
      const step = diff * Math.min(1, dt * rate);
      const cap = THREE.MathUtils.lerp(14, 6.5, Math.min(1, sp)) * dt;
      this.facing += THREE.MathUtils.clamp(step, -cap, cap);
    }
    // speed: quick to answer, slower to reach a full sprint, firm to stop
    const accel = target > this.spd ? (canSprint ? 3.2 : 7.5) : moving ? 6 : 11;
    this.spd += (target - this.spd) * Math.min(1, dt * accel);
    if (this.spd < 0.02 && !moving) this.spd = 0;
    // let go at a full run: the boots slide a little before you stop
    if (!moving && this.spd > 6 && this.skidCd <= 0 && !this.airborne && !this.firstPerson) {
      this.onSkid?.(Math.min(1, (this.spd - 5) / 3.6) * 0.7);
      this.skidCd = 0.7;
    }
    // which way the body actually travels
    if (!moving && squareTo !== null && !this.firstPerson && this.attackT <= 0 && this.shoveT <= 0) this.facing = lerpAngle(this.facing, squareTo, Math.min(1, dt * 10));
    const strafing = squareTo !== null;
    const dirAngle = this.firstPerson || this.attackT > 0 || strafing ? (moving ? Math.atan2(wish.x, wish.z) : this.moveAngle) : this.facing;
    if (moving || this.firstPerson) this.moveAngle = dirAngle;
    const travel = new THREE.Vector3(Math.sin(this.moveAngle), 0, Math.cos(this.moveAngle));
    const accelNow = (this.spd - this.lastSpd) / Math.max(dt, 1e-4);
    this.lastSpd = this.spd;

    // dash / dodge
    if (!this.frozen && !this.firstPerson && (input.dash || input.tap("KeyC")) && this.stamina >= this.dodgeCost && this.dashT === 0) {
      this.stamina -= this.dodgeCost;
      this.dashT = 0.28;
      this.invuln = Math.max(this.invuln, 0.36); // a little forgiving: a dodge on the tell should land
      this.dashDir.copy(moving ? wish : new THREE.Vector3(Math.sin(this.facing), 0, Math.cos(this.facing))).multiplyScalar(19);
      if (this.model instanceof Person) {
        this.facing = Math.atan2(this.dashDir.x, this.dashDir.z);
        void this.model.play("roll", 3.2);
      }
      this.onDash?.();
    }
    const vel = travel.multiplyScalar(this.spd);
    if (this.dashT > 0) {
      vel.copy(this.dashDir);
      this.dashT = Math.max(0, this.dashT - dt);
      if (this.dashT === 0) this.spd = Math.min(this.spd, 4); // come out of a roll at a jog
    } else if (this.dashT < 0) {
      vel.add(this.dashDir);
      this.dashT = Math.min(0, this.dashT + dt);
    }
    const before = this.pos.clone();
    // in steps no longer than a hand's width, so a fast run on a slow frame
    // can't carry you through a wall in one jump
    const n = Math.min(8, Math.ceil((Math.hypot(vel.x, vel.z) * dt) / 0.12));
    for (let i = 0; i < n; i++) {
      this.pos.x += (vel.x * dt) / n;
      this.pos.z += (vel.z * dt) / n;
      bounds.constrain(this.pos, 0.45);
    }
    // walked into something: lose the speed instead of grinding against it
    const moved = Math.hypot(this.pos.x - before.x, this.pos.z - before.z);
    const meant = Math.hypot(vel.x, vel.z) * dt;
    if (meant > 1e-4 && moved < meant * 0.35 && this.dashT === 0) this.spd *= Math.max(0, 1 - dt * 10);

    // jump + gravity
    const ground = bounds.groundAt(this.pos.x, this.pos.z, this.pos.y);
    // a log or stump in the way at a run: vault it (or press jump at it at any pace)
    const low = !this.airborne && !this.frozen && !this.firstPerson && this.dashT === 0 && (this.spd > 5.6 || input.tap("Space")) && moving
      ? bounds.lowAhead?.(this.pos, Math.sin(this.moveAngle), Math.cos(this.moveAngle))
      : null;
    if (low) {
      this.vy = 4.6 + (low.h ?? 0.5) * 2.2;
      this.airborne = true;
      this.vaultT = 0.5;
      this.spd = Math.max(this.spd, 4.5);
      if (this.model instanceof Person) void this.model.play("jumpStart", 3.2);
      this.onVault?.();
    } else if (!this.frozen && !this.firstPerson && input.tap("Space") && !this.airborne) {
      this.vy = 7.5 * (1 - Math.min(0.55, this.wade * 0.7)); // water to the thigh holds you down
      this.airborne = true;
      this.onJump?.();
      if (this.model instanceof Person) void this.model.play("jumpStart", 2.4);
    }
    this.vy -= 22 * this.gravityMul * this.gravityK * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= ground) {
      if (this.airborne) {
        // touch down: a dip through the knees and the camera, deeper the harder
        const impact = Math.min(1, Math.max(0, -this.vy - 3) / 9);
        this.landDip = Math.max(this.landDip, 0.25 + impact * 0.75);
        if (impact > 0.35 && this.spd < 3 && this.model instanceof Person) void this.model.play("land", 2.2);
        this.onLand?.(impact);
      }
      this.pos.y = ground;
      this.vy = 0;
      this.airborne = false;
    } else if (this.pos.y > ground + 0.35 && this.vy < -2) this.airborne = true; // walked off an edge
    this.landDip = Math.max(0, this.landDip - dt * 3.2);

    // ---- attack
    // 3-hit combo: left, right, then an overhead heavy that hits harder.
    this.comboWindow = Math.max(0, this.comboWindow - dt);
    // input buffer: a press during the cooldown still lands when it ends
    if (swingNow && !this.guarding) this.attackBuffer = 0.3;
    else this.attackBuffer = Math.max(0, this.attackBuffer - dt);
    const g = this.gear;
    // ---- the charged blow: keep the swing held and the light one turns into a wind-up
    const held = input.attackHeld && !this.frozen && this.hasAxe && !g.ranged && !this.inVehicle && !this.firstPerson;
    if (swingNow) this.pressT = 1e-4;
    else if (this.pressT > 0) this.pressT = held ? this.pressT + dt : 0;
    if (this.chargeT <= 0 && this.pressT >= 0.2 && held && !this.guarding && this.shoveT <= 0 && this.dashT <= 0 && (this.attackT <= 0 || !this.swingDone) && this.stamina >= SWING_COST[1]) {
      // the light swing hasn't landed yet: draw it back instead
      this.chargeT = 1e-4;
      this.chargeK = 0;
      this.chargeRang = false;
      this.attackT = 0;
      this.swingDone = true;
      this.attackBuffer = 0;
      this.combo = 0;
      this.comboWindow = 0;
      this.restT = 0.6;
      this.onCharge?.();
    }
    if (this.chargeT > 0) {
      const CHARGE_FULL = 0.95;
      this.chargeT += dt;
      this.chargeK = Math.min(1, this.chargeT / CHARGE_FULL);
      this.restT = 0.6; // no breath back while you hold it
      this.facing = lerpAngle(this.facing, this.lockYaw ?? this.yaw, Math.min(1, dt * 8));
      // drawn back: the clip held at its backswing, drawn further as it winds
      if (this.model instanceof Person) this.model.holdAt("attack", CHARGE_POSE * Math.min(1, this.chargeT / 0.25));
      if (this.chargeK >= 1 && !this.chargeRang) {
        this.chargeRang = true;
        this.onChargeFull?.();
      }
      if (input.guarding || this.dashT !== 0 || this.frozen) {
        // dropped: the guard, a roll or a blow takes it
        this.chargeT = 0;
        this.chargeK = 0;
        this.model instanceof Person && this.model.clear();
      } else if (!held || this.chargeT > 2.6) {
        // let go: bring it down
        const k = this.chargeK;
        this.chargeT = 0;
        this.pressT = 0;
        this.charged = k;
        const cost = SWING_COST[1] * (1 + 0.4 * k);
        this.tiredSwing = this.stamina < cost;
        this.stamina = Math.max(0, this.stamina - cost);
        this.restT = 0.7;
        this.swingDur = g.heavySwing * 0.8;
        this.attackT = this.swingDur;
        this.attackCd = g.heavyCd;
        this.comboWindow = 0;
        this.swingDone = false;
        const assisted = this.lockYaw ?? (input.touch ? this.aimAssist?.(this.pos) : null);
        this.swingYaw = assisted ?? this.facing;
        this.facing = this.swingYaw;
        if (this.model instanceof Person) void this.model.play("attack", 2.3);
        this.onSwing?.(true);
        this.onChargeRelease?.(k);
      }
    } else this.chargeK = Math.max(0, this.chargeK - dt * 4);
    if (!this.frozen && this.hasAxe && g.ranged && this.attackBuffer > 0 && this.attackCd <= 0) {
      // a bow or a flare gun: turn to the shot and loose it
      this.attackBuffer = 0;
      const assisted = this.lockYaw ?? this.aimAssist?.(this.pos, 34, 0.32) ?? null;
      this.swingYaw = assisted ?? this.yaw;
      this.facing = this.swingYaw;
      if (this.onFire?.(this.swingYaw)) {
        this.attackCd = g.cd;
        this.recoil(g.dmg > 1.5 ? 1.4 : 0.7);
        if (this.model instanceof Person) void this.model.play("cast", 1.6);
      } else this.attackCd = 0.4;
    }
    if (!this.frozen && this.hasAxe && !g.ranged && this.attackBuffer > 0 && this.attackCd <= 0 && this.shoveT <= 0 && !this.guarding && this.chargeT <= 0) {
      this.attackBuffer = 0;
      this.charged = -1;
      this.combo = this.comboWindow > 0 ? (this.combo + 1) % g.combo : 0;
      const heavy = g.allHeavy || (g.combo === 3 && this.combo === 2);
      // every swing costs breath; thrown with too little it's slow and weak, and the chain resets
      const cost = SWING_COST[heavy ? 1 : 0] * (g.combo >= 4 ? 0.6 : 1);
      this.tiredSwing = this.stamina < cost;
      this.stamina = Math.max(0, this.stamina - cost);
      this.restT = 0.55;
      const slow = this.tiredSwing ? 1.35 : 1;
      if (this.tiredSwing) this.combo = 0;
      this.swingDur = (heavy ? g.heavySwing : g.swing) * slow;
      this.attackT = this.swingDur;
      this.attackCd = (heavy ? g.heavyCd : g.cd) * slow;
      this.comboWindow = this.attackCd + 0.45;
      this.swingDone = false;
      // touch: swing toward the nearest enemy instead of the camera
      const assisted = this.lockYaw ?? (input.touch ? this.aimAssist?.(this.pos) : null);
      this.swingYaw = assisted ?? this.yaw;
      this.facing = this.swingYaw;
      if (this.model instanceof Person) void this.model.play("attack", ((heavy ? 1.9 : 2.8) * (0.34 / g.swing) ** (heavy ? 0 : 0.6)) / slow);
      this.onSwing?.(heavy);
    }
    if (this.attackT > 0) {
      this.attackT = Math.max(0, this.attackT - dt);
      if (!this.swingDone && this.attackT < this.swingDur * 0.5) {
        this.swingDone = true;
        const ch = this.charged;
        const heavy = ch >= 0 || this.gear.allHeavy || (this.gear.combo === 3 && this.combo === 2);
        // a charged blow: from a heavy's weight up to nearly twice that, fully wound
        const mul = ch >= 0 ? 2 * (1 + 0.85 * ch) : heavy && !this.gear.allHeavy ? 2 : 1;
        const hits = this.onSwingHit?.(this.facing, this.damagePerHit * this.gear.dmg * mul * (this.tiredSwing ? 0.7 : 1), heavy, ch >= 0.35) ?? 0;
        if (hits) this.shake = Math.max(this.shake, ch >= 0 ? 0.3 + 0.15 * ch : heavy ? 0.25 : 0.12);
        this.charged = -1;
      }
    }

    // ---- facing & animation
    if (this.attackT > 0) this.facing = lerpAngle(this.facing, this.swingYaw, dt * 20);
    else if (this.firstPerson) this.facing = this.yaw;
    this.bodyLayers(dt);

    const m = this.model;
    m.root.position.copy(this.pos);
    m.root.rotation.y = this.facing;
    if (m instanceof Person) {
      this.ikBounds = bounds;
      m.ground ??= (x, z, y) => this.ikBounds?.groundAt(x, z, y) ?? y;
      // feet on the ground while standing and walking; let the clip own them in the air and at a run
      const want = this.airborne || this.firstPerson ? 0 : 1 - THREE.MathUtils.smoothstep(this.spd, 2.2, 5);
      m.ikW += (want - m.ikW) * Math.min(1, dt * 8);
    }
    const ground2 = Math.hypot(vel.x, vel.z) * (this.dashT !== 0 ? 0 : 1);
    const stride = this.frozen ? 0 : ground2;
    const beforeStep = Math.floor(this.walk / Math.PI);
    this.walk += dt * stride * 1.6;
    // a footfall every half cycle, on the ground and actually going somewhere
    if (Math.floor(this.walk / Math.PI) !== beforeStep && !this.airborne && !this.frozen && stride > 0.5) this.onStep?.(stride);
    // lean into turns (how fast the heading swings, times how fast you go),
    // and a touch forward under acceleration, back as you brake
    const turnRate = angleDiff(prevFacing, this.facing) / Math.max(dt, 1e-4);
    const leanTo = THREE.MathUtils.clamp(-turnRate * this.spd * 0.016, -0.2, 0.2);
    this.lean += (leanTo - this.lean) * Math.min(1, dt * 7);
    // lean into a climb, sit back going down; pitch forward over a vault
    const pitchTo = THREE.MathUtils.clamp(accelNow * 0.012, -0.09, 0.07) + (this.spd / 8.6) * 0.05 + THREE.MathUtils.clamp(this.grade * 0.22, -0.08, 0.14) + (this.vaultT > 0 ? 0.3 * Math.sin((this.vaultT / 0.5) * Math.PI) : 0);
    this.bodyPitch += (pitchTo - this.bodyPitch) * Math.min(1, dt * 5);
    const sw = Math.sin(this.walk) * Math.min(1, stride / 4) * 0.8;
    if (m instanceof Person) {
      // real clips, blended by speed; the lean and the landing are added on top
      if (this.seated) m.setBase(this.seated, 0.8, 0.5);
      else {
        // turning on the spot: the feet step round with it instead of the body sliding
        const turnStep = stride < 0.5 && !this.firstPerson && this.attackT <= 0 && this.chargeT <= 0 ? THREE.MathUtils.smoothstep(Math.abs(turnRate), 1.2, 3.5) * 1.3 : 0;
        m.locomote(dt, this.airborne || this.frozen ? 0 : Math.max(stride, turnStep), { combat: this.hasAxe, airborne: this.airborne && this.pos.y - ground > 0.25, crouch: this.crouchK });
      }
      m.body.rotation.set(this.firstPerson ? 0 : this.bodyPitch, 0, this.firstPerson ? 0 : this.lean);
      // the two-handed low guard, laid over the clip (guard.ts): held standing
      // and walking, up across the chest to block, driven out in a shove; the
      // off hand stays on the haft through a swing; a run carries it in one hand
      const gp = this.guardPose;
      const free = melee && !this.inVehicle && !this.seated && !this.frozen && !this.firstPerson && this.dashT <= 0 && !(this.airborne && this.pos.y - ground > 0.25);
      gp.oneHand = !!this.gear.oneHand;
      const swinging = this.attackT > 0;
      let want = 0;
      if (free) {
        if (this.guarding || this.shoveT > 0) want = 1;
        else if (this.chargeT > 0) want = 0; // the wind-up is the clip's own
        else if (swinging) want = gp.oneHand ? 0 : 1;
        else want = (1 - THREE.MathUtils.smoothstep(this.spd, 2.4, 4.6)) * (this.crouched ? 0.85 : 1);
      }
      this.stanceW += (want - this.stanceW) * Math.min(1, dt * (want > this.stanceW ? 9 : 14));
      this.blockK += ((this.guarding ? 1 : 0) - this.blockK) * Math.min(1, dt * 16);
      gp.offOnly += ((swinging || this.chargeT > 0 ? 1 : 0) - gp.offOnly) * Math.min(1, dt * 24);
      gp.shove = this.shoveT > 0 ? Math.sin(Math.PI * (1 - this.shoveT / SHOVE_T)) : 0;
      gp.w = this.stanceW;
      gp.block = this.blockK * (1 - gp.shove * 0.6);
      this.stanceT += dt;
      gp.t = this.stanceT;
      m.guardPose = gp;
      // on a slope the downhill foot reaches further: settle the hips a little
      // (where the feet are planted on the real ground, that does it instead)
      // (a landing's dip is taken in the knees, in applyBody, not by sinking the feet)
      m.body.position.y = 0.95 - Math.min(0.07, Math.abs(this.grade) * 0.09) * (1 - m.ikW);
    } else {
    m.legL.rotation.x = this.airborne ? -0.5 : sw;
    m.legR.rotation.x = this.airborne ? 0.3 : -sw;
    m.armL.rotation.x = -sw * 0.7;
    m.body.rotation.y = 0;
    if (this.attackT > 0) {
      const k = 1 - this.attackT / this.swingDur; // 0→1
      const raise = k < 0.4 ? k / 0.4 : 1 - (k - 0.4) / 0.6;
      if (this.combo === 2) {
        m.armR.rotation.x = -0.3 - raise * 3.0 + (k > 0.4 ? (k - 0.4) * 2.2 : 0);
        m.armL.rotation.x = m.armR.rotation.x;
        m.armR.rotation.z = 0;
        m.body.rotation.x = k > 0.4 ? 0.4 : -0.25;
      } else {
        m.armR.rotation.x = -0.4 - raise * 2.4 + (k > 0.4 ? (k - 0.4) * 1.5 : 0);
        m.armR.rotation.z = this.combo ? -0.3 : 0.3;
        m.body.rotation.y = (this.combo ? 1 : -1) * (k - 0.5) * 0.8;
        m.body.rotation.x = k > 0.4 ? 0.2 : -0.1;
      }
    } else {
      m.armR.rotation.x += ((this.hasAxe ? -0.5 : 0) + sw * 0.5 - m.armR.rotation.x) * Math.min(1, dt * 10);
      m.armR.rotation.z = 0;
      m.body.rotation.x = this.dashT > 0 ? 0.35 : 0;
    }
    }
    m.root.visible = !this.inVehicle && (!this.firstPerson || this.camDist > 0.8);

    // ---- camera
    // A camera operator, not a rigid arm: it trails the body a fraction,
    // breathes in toward danger, pushes the lens wider at a sprint, comes in
    // fast when a wall is in the way and eases back out slowly after.
    this.tension += ((this.danger ? 1 : 0) - this.tension) * Math.min(1, dt * (this.danger ? 1.6 : 0.5));
    const sprintK = Math.min(1, Math.max(0, this.spd - 5.4) / 3.2);
    this.sprintCam += (sprintK - this.sprintCam) * Math.min(1, dt * 2.5);
    this.talkK += ((this.talkCam && this.spd < 2 ? 1 : 0) - this.talkK) * Math.min(1, dt * (this.talkCam ? 0.35 : 1.2));
    this.focusK += ((this.camFocus ? 1 : 0) - this.focusK) * Math.min(1, dt * 3);
    if (this.camFocus) this.focusAt.copy(this.camFocus);
    // locked on: in tighter over the shoulder; talking: a slow push-in
    const want = (this.touchCam ? 5.6 : 6.1) + this.camExtra - this.tension * 1.5 + this.sprintCam * 0.6 - this.focusK * 1.1 - this.talkK * 1.2;
    this.camDist += ((this.firstPerson ? 0 : want) - this.camDist) * Math.min(1, dt * 2.2);
    // a capped camera (a small room) keeps the pivot at head height, under the ceiling
    const reach = Math.min(1, Math.min(this.camDist, this.camCap) / 5.2);
    // the pivot follows the head with a little lag; vertically more, so a jump
    // or a step doesn't yank the frame
    const headAt = new THREE.Vector3(this.pos.x, this.pos.y + 1.7 + reach * 0.5 - this.crouchK * 0.55 + this.camExtra * 0.2, this.pos.z);
    if (!this.pivotInit || this.firstPerson || headAt.distanceToSquared(this.pivot) > 25) {
      this.pivot.copy(headAt);
      this.pivotInit = true;
    } else {
      const kh = Math.min(1, dt * 14);
      const kv = Math.min(1, dt * (this.airborne ? 5 : 9));
      this.pivot.x += (headAt.x - this.pivot.x) * kh;
      this.pivot.z += (headAt.z - this.pivot.z) * kh;
      this.pivot.y += (headAt.y - this.pivot.y) * kv;
    }
    const head = this.pivot.clone();
    head.y -= this.landDip * 0.12;
    // touch: when you run without steering the camera, it drifts round behind you
    if (this.touchCam && !this.firstPerson && input.mdx === 0 && Math.abs(turnKeys) === 0) {
      this.idleLook += dt;
      if (this.spd > 2.5 && this.idleLook > 1.2 && this.attackT <= 0) this.yaw = lerpAngle(this.yaw, this.facing, dt * 0.9 * Math.min(1, this.spd / 6));
    } else this.idleLook = 0;
    const dir = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      -Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    const camRight = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const side = this.inVehicle ? 0 : reach * (0.62 + this.focusK * 0.28);
    let dist = Math.min(this.camDist, this.camCap);
    if (this.cameraBlockers.length && dist > 0.5) {
      // what's between the head and where the camera wants to be
      const back = dir.clone().multiplyScalar(-dist).addScaledVector(camRight, side);
      const len = back.length();
      this.ray.camera = camera;
      this.ray.set(head, back.normalize());
      this.ray.far = len;
      const hit = this.ray.intersectObjects(this.cameraBlockers, true)[0];
      // how far back the camera may go: in at once when something's in the
      // way (never show the inside of a wall), back out at a walk once clear
      const allowed = hit ? dist * Math.max(0.1, (hit.distance - 0.3) / len) : CAM_FREE;
      this.camClear = allowed < this.camClear ? allowed : Math.min(allowed, this.camClear + dt * 4);
      dist = Math.min(dist, this.camClear);
    } else this.camClear = CAM_FREE;
    const at = (d: number) => head.clone().addScaledVector(dir, -d).addScaledVector(camRight, side * (d / Math.max(0.01, this.camDist)));
    let camPos = at(dist);
    // never end up inside something you're standing outside of (the open
    // ambulance: the ray goes straight through the doorway)
    if (this.camAvoid && !this.camAvoid(head)) for (let k = 0; k < 10 && this.camAvoid(camPos); k++) camPos = at((dist *= 0.8));
    // the floor under the camera, not the roof over it
    camPos.y = Math.max(camPos.y, bounds.groundAt(camPos.x, camPos.z, Math.min(camPos.y, head.y)) + 0.4);
    camera.position.copy(camPos);
    // shake as a smooth tremor (layered sines), not per-frame static; a faint
    // handheld sway at a sprint
    this.camT += dt;
    const tr = (this.shake * 0.5 + this.sprintCam * 0.025) * motion.k;
    if (tr > 0.001) {
      const t = this.camT;
      camera.position.x += (Math.sin(t * 37.1) + Math.sin(t * 23.7) * 0.6) * tr * 0.35;
      camera.position.y += (Math.sin(t * 41.3 + 1.3) + Math.sin(t * 19.9) * 0.6) * tr * 0.35;
      camera.position.z += (Math.sin(t * 31.7 + 2.1) + Math.sin(t * 27.3) * 0.6) * tr * 0.35;
    }
    if (this.firstPerson && moving) camera.position.y += Math.sin(this.walk * 2) * 0.03 * motion.k;
    const look = head.clone().addScaledVector(dir, 10).addScaledVector(camRight, side);
    // keep the target in the frame with you: aim partway toward it, at its chest
    if (this.focusK > 0.01) look.lerp(this.focusAt.clone().setY(this.focusAt.y + 1.1), 0.35 * this.focusK);
    camera.lookAt(look);
    // the lens: a little wider at a full sprint and through a roll
    const fov = this.baseFov + this.sprintCam * 6 + (this.dashT > 0 ? 3 : 0) + (this.touchCam ? 4 : 0) - this.talkK * 6 - this.focusK * 2;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
      camera.updateProjectionMatrix();
    }
  }

  onSwing?: (heavy: boolean) => void;
  onDash?: () => void;
}

/** "Nothing in the way" for the camera's allowed distance. */
const CAM_FREE = 99;

/** Signed shortest turn from a to b (radians). */
function angleDiff(a: number, b: number) {
  const d = b - a;
  return Math.atan2(Math.sin(d), Math.cos(d));
}

function lerpAngle(a: number, b: number, k: number) {
  let d = b - a;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return a + d * Math.min(1, k);
}
