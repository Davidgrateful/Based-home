// The kit the open-world stories (4 onward) are built from. A Tale owns a
// site out in the world: it builds when you come near, shows when you're in
// range, and runs its beats. The kit gives every story the same tools:
//
//   Fight     waves of Hollows: clear them, hold out for a time, or keep
//             someone alive while they come (the Hollows go for whoever is
//             nearer: wander off and they go for her).
//   rest()    sit at a fire: heal, a checkpoint, and people talking.
//   patrol()  Hollows that don't know you're there yet (stealth, takedowns).
//
// A fall mid-fight wakes you at the fight's own retry point, and the fight is
// there to be had again.

import * as THREE from "three";
import { type Interact, bounds, enemies, fade, persist, player, say, sfx, state, toast, voice, world } from "./ctx";
import { type Enemy, type EnemyKind } from "./enemies";
import { reward } from "./economy";
import { Fire } from "./fire";
import { save } from "./save";
import type { Line } from "./script";
import { trustAdd } from "./rhea";
import { addSolid, type Solid, removeSolid } from "./solids";
import { SITES, siteY } from "./open";
import { type Outfit, Person } from "./people";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Waits until `f` is true, in game time (a paused game doesn't count down). */
export async function until(f: () => boolean, maxMs = 1e9) {
  let t = 0;
  while (!f() && t < maxMs) {
    await sleep(100);
    if (!state.paused) t += 100;
  }
}

// ---------------------------------------------------------------- the bar
// One line of HUD for whatever the kit is running: "HOLD · 0:42", "MARTA ▮▮▮▯".
let bar: HTMLDivElement | null = null;
function setBar(text: string | null) {
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "kit-bar";
    Object.assign(bar.style, {
      position: "fixed", top: "84px", left: "50%", transform: "translateX(-50%)", padding: "6px 16px",
      font: "600 13px/1.2 Barlow, system-ui, sans-serif", letterSpacing: "0.18em", color: "#e8e2d4",
      background: "rgba(10,10,10,0.55)", borderTop: "1px solid rgba(232,90,40,0.7)", pointerEvents: "none",
      zIndex: "30", textTransform: "uppercase", whiteSpace: "nowrap", display: "none",
    });
    document.body.appendChild(bar);
  }
  bar.style.display = text ? "block" : "none";
  if (text) bar.textContent = text;
}

// ---------------------------------------------------------------- fights
export interface Wave {
  kinds: EnemyKind[];
  /** Where they come from: fixed points, or a ring around the fight. */
  at?: () => THREE.Vector3[];
  ring?: [number, number];
  /** Climb out of the ground (default) or walk in already standing. */
  rise?: boolean;
  hp?: number;
  dmg?: number;
  speed?: number;
  /** Seconds after the last wave started (hold-outs) — or, without `hold`, after it was cleared. */
  delay?: number;
  say?: Line[];
}
export interface FightOpts {
  name: string;
  center: () => THREE.Vector3;
  waves: Wave[];
  /** Leave this far and the fight is called off (it comes back). */
  leash?: number;
  /** Where a fall wakes you. */
  retry: () => THREE.Vector3;
  /** A hold-out: survive this many seconds (waves come on their delays). */
  hold?: number;
  /** Someone to keep alive while they come. */
  protect?: { name: string; pos: () => THREE.Vector3; hp: number };
}

let active: Fight | null = null;
/** The fight you fell in (the loop notices the fall before story.ts asks). */
let fellIn: Fight | null = null;

export class Fight {
  state: "idle" | "on" | "won" = "idle";
  list: Enemy[] = [];
  private stop = false;
  hpLeft = 0;
  constructor(public o: FightOpts) {}

  get alive() {
    return this.list.filter((e) => e.alive && enemies.list.includes(e));
  }

  private spawn(w: Wave) {
    const c = this.o.center();
    const pts = w.at?.() ?? [];
    w.kinds.forEach((k, i) => {
      let p = pts[i % Math.max(1, pts.length)];
      if (!p) {
        const [a, b] = w.ring ?? [14, 22];
        // from the side you aren't looking at, mostly
        const ang = player.yaw + Math.PI + (Math.random() - 0.5) * 2.4 + i * 0.7;
        const r = a + Math.random() * (b - a);
        p = V(c.x + Math.sin(ang) * r, 0, c.z + Math.cos(ang) * r);
      }
      const e = enemies.spawn(k, p.clone(), { rise: w.rise ?? true, hpMul: w.hp, dmgMul: w.dmg, speedMul: w.speed });
      this.list.push(e);
    });
  }

  /** Runs the fight. True once it's won; false if it was called off (you
   *  walked away, fell, or the one you were keeping alive went down). */
  async run(): Promise<boolean> {
    if (this.state === "on") return false;
    this.state = "on";
    this.stop = false;
    this.list = [];
    active = this;
    const o = this.o;
    this.hpLeft = o.protect?.hp ?? 0;
    let t = 0;
    let last = 0;
    let wi = 0;
    let lost = false;
    const hud = () => {
      const parts: string[] = [o.name];
      if (o.hold) {
        const left = Math.max(0, Math.ceil(o.hold - t));
        parts.push(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`);
      } else parts.push(`${this.alive.length} left`);
      if (o.protect) {
        const k = Math.max(0, Math.ceil((this.hpLeft / o.protect.hp) * 8));
        parts.push(`${o.protect.name} ${"▮".repeat(k)}${"▯".repeat(8 - k)}`);
      }
      setBar(parts.join("  ·  "));
    };
    sfx.ghost?.();
    let prev = performance.now();
    while (!this.stop) {
      await sleep(100);
      // real elapsed time, so a slow frame rate doesn't stretch a 70 s hold;
      // capped, so a pause or a backgrounded tab doesn't skip ahead
      const now = performance.now();
      const dt = Math.min(0.5, (now - prev) / 1000);
      prev = now;
      if (state.paused || state.dead) {
        if (state.dead) {
          fellIn = this;
          lost = true;
          break;
        }
        continue;
      }
      t += dt;
      // the next wave: on its delay in a hold-out; once the last is down otherwise
      const w = o.waves[wi];
      if (w) {
        const ready = o.hold ? t - last >= (w.delay ?? 0) : (wi === 0 || this.alive.length === 0) && t - last >= (w.delay ?? 0);
        if (ready) {
          this.spawn(w);
          if (w.say && !voice.busy) void say(w.say);
          wi++;
          last = t;
        }
      } else if (!o.hold && this.alive.length === 0) break;
      if (o.hold && t >= o.hold && wi >= o.waves.length) {
        // time: whatever's still standing breaks off and goes
        for (const e of this.alive) enemies.finish(e, 0.8);
        break;
      }
      // someone to keep alive: they go for her when you aren't close
      if (o.protect) {
        const p = o.protect.pos();
        let near = 0;
        for (const e of this.alive) if (Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < 1.9) near++;
        this.hpLeft -= near * 6 * dt; // 0.6 a tenth of a second per attacker
        if (near && Math.random() < 0.8 * dt) sfx.hit?.(false);
        enemies.lure = { pos: p.clone(), t: 0.4 };
        if (this.hpLeft <= 0) {
          lost = true;
          break;
        }
      }
      // too far: called off
      const c = o.center();
      if (Math.hypot(player.pos.x - c.x, player.pos.z - c.z) > (o.leash ?? 90)) {
        lost = true;
        break;
      }
      hud();
    }
    setBar(null);
    enemies.lure = null;
    if (active === this) active = null;
    if (lost || this.stop) {
      for (const e of this.list) if (enemies.list.includes(e)) enemies.remove(e);
      this.list = [];
      this.state = "idle";
      if (!state.dead && this.hpLeft <= 0 && o.protect) toast(`${o.protect.name} went down. Again.`, 3200);
      else if (!state.dead && !this.stop) toast("You left them to it.", 2600);
      return false;
    }
    this.state = "won";
    return true;
  }

  abort() {
    this.stop = true;
  }
}

/** Someone else's shot (a rifle from a tower, a shotgun at a barricade): the
 *  nearest living Hollow to `aim` within `range` of `from` takes `dmg`. */
export function shootNearest(from: THREE.Vector3, aim: THREE.Vector3, range: number, dmg: number) {
  let best: Enemy | null = null;
  let bd = Infinity;
  for (const e of enemies.list) {
    if (!e.alive || e.state === "spawn" || e.unaware) continue;
    if (e.pos.distanceTo(from) > range) continue;
    const d = e.pos.distanceTo(aim);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  if (!best) return null;
  const dir = Math.atan2(best.pos.x - from.x, best.pos.z - from.z);
  const at = best.pos.clone().add(new THREE.Vector3(-Math.sin(dir) * 0.4, 0, -Math.cos(dir) * 0.4));
  sfx.flareShot();
  enemies.hit(at, dir, 0.9, Math.PI, dmg, true);
  return best;
}

/** Hollows that haven't seen you: they stand or shuffle where they're put. */
export function patrol(points: THREE.Vector3[], kind: EnemyKind = "hollow") {
  return points.map((p) => enemies.spawn(kind, p.clone(), { rise: false, unaware: true }));
}

// ---------------------------------------------------------------- the fire
/** A fire to sit at: a ring of stones, logs, and a seat that holds you at
 *  sitting height. Lights only when it's near (FarCull hides the rest). */
export function campfire(parent: THREE.Object3D, local: THREE.Vector3, seats: THREE.Vector3[] = []) {
  const f = new Fire({ size: 0.9, smoke: 1, logs: true, stones: true, light: 2.2, lightRange: 11 });
  f.group.position.copy(local);
  parent.add(f.group);
  const logM = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 });
  const seatsOut: Solid[] = [];
  for (const s of seats) {
    // a log to sit on: 0.42 m, the height the sitting clip expects
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 1.5, 10), logM);
    log.rotation.z = Math.PI / 2;
    log.rotation.y = Math.atan2(s.x - local.x, s.z - local.z);
    log.position.set(s.x, 0.21, s.z);
    log.castShadow = log.receiveShadow = true;
    parent.add(log);
  }
  return { fire: f, seats: seatsOut };
}

// ---------------------------------------------------------------- tales
export interface Beat {
  at: () => THREE.Vector3;
  r: number;
  label: string | (() => string);
  when: () => boolean;
  run: () => Promise<void> | void;
}
export interface Zone {
  at: () => THREE.Vector3;
  r: number;
  when: () => boolean;
  run: () => Promise<void> | void;
}

export const TALES: Tale[] = [];

export abstract class Tale {
  abstract readonly id: string;
  abstract readonly title: string;
  /** The site: a key of SITES (open.ts), graded flat in the terrain. */
  abstract readonly site: keyof typeof SITES;
  root = new THREE.Group();
  built = false;
  busy = false;
  fights: Fight[] = [];
  beats: Beat[] = [];
  zones: Zone[] = [];
  buildR = 230;
  showR = 330;
  private list: Interact[] | null = null;
  private camSet = false;
  private walkers: { p: Person; x: number; z: number; sp: number; done: () => void }[] = [];

  /** Someone standing on the site (local x, z), facing yaw. */
  person(o: Outfit, x: number, z: number, yaw = 0) {
    const p = new Person(o);
    p.root.position.set(x, this.G(x, z), z);
    p.root.rotation.y = yaw;
    this.root.add(p.root);
    return p;
  }
  /** Walk (or, over 3 m/s, run) to a site-local point; resolves on arrival. */
  walkTo(p: Person, x: number, z: number, sp = 1.4) {
    this.walkers = this.walkers.filter((w) => w.p !== p);
    p.setBase(sp > 3 ? "jog" : "walk", sp > 3 ? sp / 4 : sp / 1.6, 0.3);
    return new Promise<void>((done) => this.walkers.push({ p, x, z, sp, done }));
  }
  /** Turn someone toward a site-local point. */
  face(p: Person, x: number, z: number) {
    p.root.rotation.y = Math.atan2(x - p.root.position.x, z - p.root.position.z);
  }
  /** The player's position in site-local space. */
  get me() {
    return player.pos.clone().sub(this.C);
  }

  constructor() {
    TALES.push(this);
  }

  get C() {
    const s = SITES[this.site];
    return V(s.x, siteY(this.site), s.z);
  }
  /** Site-local to world (+x east, +z north, y up from the pad). */
  L(x: number, y: number, z: number) {
    return this.C.add(V(x, y, z));
  }
  /** The ground under a site-local point (props off the pad follow the land). */
  G(x: number, z: number) {
    const w = this.L(x, 0, z);
    return bounds.groundAt(w.x, w.z) - this.C.y;
  }
  get step() {
    return String(save.flags[this.id] ?? "");
  }
  set step(v: string) {
    save.flags[this.id] = v;
    persist();
  }
  flag(k: string) {
    return save.flags[`${this.id}.${k}`];
  }
  setFlag(k: string, v: string | boolean) {
    save.flags[`${this.id}.${k}`] = v;
    persist();
  }
  get done() {
    return this.step === "done";
  }
  available() {
    return state.mode === "story" && state.exited && !!save.flags.settlementFound;
  }

  protected abstract build(): void;
  /** Put people where the story has left them (after a build, a load, a fall). */
  protected place() {}
  protected tick(_dt: number) {}
  /** Inside a room or under a roof: a shorter camera there. */
  protected indoors(_p: THREE.Vector3) {
    return false;
  }

  fight(o: FightOpts) {
    const f = new Fight(o);
    this.fights.push(f);
    return f;
  }

  /** Lines, with the rest of the story waiting. */
  async talk(lines: Line[]) {
    this.busy = true;
    voice.interrupt();
    try {
      await say(lines);
    } finally {
      this.busy = false;
    }
  }

  /** Sit at a fire: everyone heals, the fall comes back here, and people talk. */
  async rest(seat: THREE.Vector3, face: THREE.Vector3, lines: Line[]) {
    this.busy = true;
    voice.interrupt();
    player.frozen = true;
    await fade(1, 700);
    await sleep(750);
    player.pos.copy(seat);
    player.pos.y = bounds.groundAt(seat.x, seat.z, seat.y + 0.6) + 0.02;
    player.vy = 0;
    player.yaw = player.facing = Math.atan2(face.x - seat.x, face.z - seat.z);
    player.seated = "sit";
    player.hp = player.maxHp;
    player.medkits = Math.max(player.medkits, 2);
    this.wakeAt = seat.clone();
    await sleep(300);
    void fade(0, 1100);
    await sleep(900);
    toast("Rested · health restored", 2600);
    try {
      await say(lines);
    } finally {
      player.seated = false;
      player.frozen = false;
      this.busy = false;
    }
  }

  /** A fade and a cut: up a ladder, down the stairs, through a door. */
  async move(to: THREE.Vector3, face: THREE.Vector3) {
    this.busy = true;
    player.frozen = true;
    await fade(1, 600);
    await sleep(500);
    player.pos.copy(to);
    player.pos.y = bounds.groundAt(to.x, to.z, to.y + 0.6) + 0.02;
    player.vy = 0;
    player.yaw = player.facing = Math.atan2(face.x - to.x, face.z - to.z);
    await sleep(250);
    void fade(0, 900);
    player.frozen = false;
    this.busy = false;
  }

  /** A beam between two site-local points (legs, braces, rafters). */
  beam(a: THREE.Vector3, b: THREE.Vector3, t: number, m: THREE.Material, parent: THREE.Object3D = this.root) {
    const len = a.distanceTo(b);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(t, len, t), m);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  /** The end: shards, a word from Rhea, the card. */
  async complete(rewardKey: Parameters<typeof reward>[0], last: Line[] = []) {
    this.step = "done";
    trustAdd(1);
    reward(rewardKey);
    toast(`Story complete · ${this.title}`, 4200);
    if (last.length) await say(last);
  }

  /** Where a fall wakes you, if it happens here. */
  wakeAt: THREE.Vector3 | null = null;

  interacts(): Interact[] {
    if (this.list) return this.list;
    this.list = this.beats.map((b) => ({
      pos: b.at,
      r: b.r,
      label: b.label,
      when: () => this.available() && this.built && !this.busy && !voice.busy && b.when(),
      run: async () => {
        sfx.click();
        await b.run();
      },
    }));
    return this.list;
  }

  update(dt: number) {
    const p = player.pos;
    const c = this.C;
    const d = Math.hypot(p.x - c.x, p.z - c.z);
    if (!this.built && d < this.buildR && state.mode === "story") {
      this.built = true;
      this.root.position.copy(c);
      world.scene.add(this.root);
      this.build();
      this.place();
    }
    if (!this.built) return;
    this.root.visible = d < this.showR;
    if (!this.root.visible) return;
    const inside = this.indoors(p);
    if (inside) {
      player.camCap = 2.4;
      this.camSet = true;
    } else if (this.camSet) {
      player.camCap = Infinity;
      this.camSet = false;
    }
    for (const w of [...this.walkers]) {
      const r = w.p.root.position;
      const dx = w.x - r.x;
      const dz = w.z - r.z;
      const d2 = Math.hypot(dx, dz);
      if (d2 < 0.2) {
        this.walkers.splice(this.walkers.indexOf(w), 1);
        w.p.setBase("idle", 1, 0.35);
        w.done();
        continue;
      }
      r.x += (dx / d2) * Math.min(d2, w.sp * dt);
      r.z += (dz / d2) * Math.min(d2, w.sp * dt);
      r.y = this.G(r.x, r.z);
      w.p.root.rotation.y = Math.atan2(dx, dz);
    }
    this.tick(dt);
    if (!this.available() || this.busy || voice.busy) return;
    for (const z of this.zones) {
      const a = z.at();
      if (z.when() && Math.hypot(p.x - a.x, p.z - a.z) < z.r && Math.abs(p.y - a.y) < 6) {
        void z.run();
        return;
      }
    }
  }

  /** A fall: fights stop, people go back where they were. */
  onDeath() {
    for (const f of this.fights) f.abort();
    this.busy = false;
    player.seated = false;
    this.place();
  }

  // -------------------------------------------------- building helpers
  /** A box in site-local space; solid unless `solid` is false. */
  box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, ry = 0, solid = true, parent: THREE.Object3D = this.root) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y + h / 2, z);
    mesh.rotation.y = ry;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    if (solid && parent === this.root) addSolid(this.root, w, h, d, x, y + h / 2, z, { rot: [0, ry, 0], footing: "wood" });
    return mesh;
  }
  /** A solid block with no mesh of its own (walls drawn some other way). */
  block(w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) {
    return addSolid(this.root, w, h, d, x, y + h / 2, z, { rot: [0, ry, 0], footing: "wood" });
  }
  unblock(s: Solid) {
    removeSolid(s);
  }
}

// ---------------------------------------------------------------- the registry
export const kit = {
  interacts(): Interact[] {
    return state.exited ? TALES.flatMap((t) => t.interacts()) : [];
  },
  update(dt: number) {
    for (const t of TALES) t.update(dt);
  },
  /** story.ts asks where to wake you after a fall. */
  wake(): THREE.Vector3 | null {
    const f = active ?? fellIn;
    fellIn = null;
    for (const t of TALES) t.onDeath();
    if (f) return f.o.retry();
    let best: THREE.Vector3 | null = null;
    let bd = 120;
    for (const t of TALES) {
      if (!t.wakeAt) continue;
      const d = t.wakeAt.distanceTo(player.pos);
      if (d < bd) {
        bd = d;
        best = t.wakeAt;
      }
    }
    return best?.clone() ?? null;
  },
  get fighting() {
    return active;
  },
};
