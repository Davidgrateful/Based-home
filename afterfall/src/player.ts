// Player controller: first-person while trapped in the ambulance, then a
// third-person over-the-shoulder camera once outside.

import { motion } from "./motion";
import * as THREE from "three";
import { buildAxe, buildPlayerModel, DEFAULT_LOOK, type Humanoid, type Look } from "./models";
import { Person } from "./people";

/** How the thing in your hand handles. */
export interface Gear {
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
export const AXE_GEAR: Gear = { swing: 0.34, cd: 0.38, heavySwing: 0.5, heavyCd: 0.62, combo: 3, allHeavy: false, dmg: 1, reach: 2.7, arc: 1.2, ranged: false };

export class Input {
  keys = new Set<string>();
  pressed = new Set<string>();
  mdx = 0;
  mdy = 0;
  attack = false;
  dash = false;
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
    addEventListener("blur", () => this.keys.clear());
    el.addEventListener("mousedown", (e) => {
      if (!this.locked) return;
      if (e.button === 0) this.attack = true;
      if (e.button === 2) this.dash = true;
      if (e.button === 1) {
        e.preventDefault();
        this.pressed.add("Tab"); // middle click: lock on
      }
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
  dodgeCost = 25;
  pickupBonus = 0;
  /** what a medkit gives back (Field medic raises it) */
  healAmount = 45;
  dashT = 0;
  dashDir = new THREE.Vector3();
  walk = 0;
  shake = 0;
  onSwingHit?: (facing: number, dmg: number, heavy: boolean) => number;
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

  damage(n: number, from: THREE.Vector3) {
    if (this.invuln > 0 || this.hp <= 0) return;
    this.hp = Math.max(0, this.hp - n);
    this.invuln = 0.6;
    this.hurtFlash = 1;
    this.shake = 0.35;
    const k = new THREE.Vector3(this.pos.x - from.x, 0, this.pos.z - from.z).normalize();
    this.dashDir.copy(k).multiplyScalar(9);
    this.dashT = -0.18; // negative dashT = knockback, no i-frames from it
    if (this.model instanceof Person && this.attackT <= 0) void this.model.play(Math.random() < 0.5 ? "hitChest" : "hitHead", 1.1);
    this.onHurt?.();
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
    const sprint = moving && !this.crouched && (input.down("ShiftLeft") || input.down("ShiftRight") || stick > 0.93) && this.stamina > 1 && !this.firstPerson;
    // a held sprint that runs dry drops to a jog, and has to breathe before it sprints again
    if (this.stamina <= 1) this.winded = 1.2;
    this.winded = Math.max(0, this.winded - dt);
    const canSprint = sprint && this.winded <= 0;
    this.stamina = THREE.MathUtils.clamp(this.stamina + (canSprint ? -22 * (1 + Math.max(0, grade) * 1.6 + this.wade) : 18 * this.regenMul) * dt, 0, this.maxStamina);
    let top = this.firstPerson ? 2.4 : canSprint ? 8.6 : 5.2;
    if (stick > 0 && !canSprint) top *= Math.max(0.3, Math.min(1, stick * 1.2));
    if (this.attackT > 0) top *= 0.45;
    if (this.crouched) top = Math.min(top, 2.3);
    // water, brush and slope (set each frame from what's underfoot)
    top *= this.groundMul * this.slopeMul;

    // heading: turn toward the stick/keys at a rate that falls with speed,
    // so a sprint carves a curve and a standing turn is quick
    const prevFacing = this.facing;
    let target = moving ? top : 0;
    if (moving && !this.firstPerson && this.attackT <= 0) {
      // locked on and not sprinting: square up to it and step around it
      const want = this.lockYaw !== null && !canSprint ? this.lockYaw : Math.atan2(wish.x, wish.z);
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
    if (!moving && this.lockYaw !== null && !this.firstPerson && this.attackT <= 0) this.facing = lerpAngle(this.facing, this.lockYaw, Math.min(1, dt * 10));
    const strafing = this.lockYaw !== null && !canSprint;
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
    if (input.attack || input.tap("KeyF")) this.attackBuffer = 0.3;
    else this.attackBuffer = Math.max(0, this.attackBuffer - dt);
    const g = this.gear;
    if (!this.frozen && this.hasAxe && g.ranged && this.attackBuffer > 0 && this.attackCd <= 0) {
      // a bow or a flare gun: turn to the shot and loose it
      this.attackBuffer = 0;
      const assisted = this.lockYaw ?? this.aimAssist?.(this.pos, 34, 0.32) ?? null;
      this.swingYaw = assisted ?? this.yaw;
      this.facing = this.swingYaw;
      if (this.onFire?.(this.swingYaw)) {
        this.attackCd = g.cd;
        if (this.model instanceof Person) void this.model.play("cast", 1.6);
      } else this.attackCd = 0.4;
    }
    if (!this.frozen && this.hasAxe && !g.ranged && this.attackBuffer > 0 && this.attackCd <= 0) {
      this.attackBuffer = 0;
      this.combo = this.comboWindow > 0 ? (this.combo + 1) % g.combo : 0;
      const heavy = g.allHeavy || (g.combo === 3 && this.combo === 2);
      this.swingDur = heavy ? g.heavySwing : g.swing;
      this.attackT = this.swingDur;
      this.attackCd = heavy ? g.heavyCd : g.cd;
      this.comboWindow = this.attackCd + 0.45;
      this.swingDone = false;
      // touch: swing toward the nearest enemy instead of the camera
      const assisted = this.lockYaw ?? (input.touch ? this.aimAssist?.(this.pos) : null);
      this.swingYaw = assisted ?? this.yaw;
      this.facing = this.swingYaw;
      if (this.model instanceof Person) void this.model.play("attack", (heavy ? 1.9 : 2.8) * (0.34 / g.swing) ** (heavy ? 0 : 0.6));
      this.onSwing?.(heavy);
    }
    if (this.attackT > 0) {
      this.attackT = Math.max(0, this.attackT - dt);
      if (!this.swingDone && this.attackT < this.swingDur * 0.5) {
        this.swingDone = true;
        const heavy = this.gear.allHeavy || (this.gear.combo === 3 && this.combo === 2);
        const hits = this.onSwingHit?.(this.facing, this.damagePerHit * this.gear.dmg * (heavy && !this.gear.allHeavy ? 2 : 1), heavy) ?? 0;
        if (hits) this.shake = Math.max(this.shake, heavy ? 0.25 : 0.12);
      }
    }

    // ---- facing & animation
    if (this.attackT > 0) this.facing = lerpAngle(this.facing, this.swingYaw, dt * 20);
    else if (this.firstPerson) this.facing = this.yaw;

    const m = this.model;
    m.root.position.copy(this.pos);
    m.root.rotation.y = this.facing;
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
      else m.locomote(dt, this.airborne || this.frozen ? 0 : stride, { combat: this.hasAxe, airborne: this.airborne && this.pos.y - ground > 0.25, crouch: this.crouchK });
      m.body.rotation.set(this.firstPerson ? 0 : this.bodyPitch, 0, this.firstPerson ? 0 : this.lean);
      // on a slope the downhill foot reaches further: settle the hips a little
      m.body.position.y = 0.95 - this.landDip * 0.09 - Math.min(0.07, Math.abs(this.grade) * 0.09);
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
