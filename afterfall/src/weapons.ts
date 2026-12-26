// What you fight with. The axe is always yours; the rest are out there to find:
//
//   Knife      at the old camp       quick, four cuts to a chain, short reach
//   Pipe       in the crash scar     slow; every blow knocks them back
//   Bow        at the hunter's hide  silent: an arrow that kills one that
//                                    hadn't seen you wakes nobody. Walk over
//                                    your arrows to take them back.
//   Flare gun  in the shed           loud and bright: sets them burning, lights
//                                    the dark where it lands. Shells are made
//                                    from scrap and fuel in the case.
//
// Blades and pipes wear with every blow and are mended with scrap in the case.
// The knife and the pipe can break; the axe only goes dull.
//
// 1-5 pick one; [ ] or the mouse wheel step through; d-pad left/right on a pad.

import * as THREE from "three";
import { enemies, fx, input, player, sfx, state, toast, world, type Interact } from "./ctx";
import { AXE_GEAR, type Gear } from "./player";
import { buildAxe } from "./models";
import { heightAt, HIDE, OLD_CAMP, SCAR, SHED } from "./world";
import { save, persist } from "./save";
import { net } from "./net";
import { rumble } from "./controls";
import { Q_LOW } from "./quality";

export type WeaponId = "axe" | "knife" | "pipe" | "bow" | "flare";
export const WEAPON_ORDER: WeaponId[] = ["axe", "knife", "pipe", "bow", "flare"];

interface Def {
  name: string;
  desc: string;
  gear: Gear;
  /** blows before it breaks (0: never wears) */
  dur: number;
  /** breaks at 0 (else it only goes dull) */
  breaks: boolean;
  ammo?: "arrows" | "flares";
  icon: string;
}

export const DEFS: Record<WeaponId, Def> = {
  axe: {
    name: "Fire axe",
    desc: "Red handle, a pick on the back. It was in the ambulance. It doesn't break, but a dull edge does a lot less.",
    gear: AXE_GEAR,
    dur: 90,
    breaks: false,
    icon: "M8 26 20 10 M18 6c4-1 7 1 8 3-3 0-4 1-5 4l-4-4c0-1 0-2 1-3Z",
  },
  knife: {
    name: "Knife",
    desc: "A hunting knife, the edge kept. Four quick cuts to a chain; you have to be close.",
    gear: { swing: 0.22, cd: 0.28, heavySwing: 0.3, heavyCd: 0.46, combo: 4, guard: 1.6, oneHand: true, allHeavy: false, dmg: 0.62, reach: 2.15, arc: 0.95, ranged: false },
    dur: 55,
    breaks: true,
    icon: "M6 26l4-4 M10 22l3 1 12-15-3-1-13 12z",
  },
  pipe: {
    name: "Pipe",
    desc: "A length of hydraulic line off the wreck, heavy at one end. Slow, but every blow knocks them back.",
    gear: { swing: 0.5, cd: 0.76, heavySwing: 0.5, heavyCd: 0.76, combo: 2, guard: 0.8, allHeavy: true, dmg: 1.55, reach: 3.05, arc: 1.4, ranged: false },
    dur: 40,
    breaks: true,
    icon: "M7 25 24 8 M21 6l5 5 M5 23l4 4",
  },
  bow: {
    name: "Bow",
    desc: "A recurve from the hide, waxed string. Hold steady and it's silent. Arrows can be picked up again.",
    gear: { swing: 0, cd: 0.95, heavySwing: 0, heavyCd: 0, combo: 1, allHeavy: false, dmg: 3.2, reach: 0, arc: 0, ranged: true },
    dur: 0,
    breaks: false,
    ammo: "arrows",
    icon: "M10 5q14 11 0 22 M10 5v22 M6 16h20 M23 13l3 3-3 3",
  },
  flare: {
    name: "Flare gun",
    desc: "Orange plastic, one shell at a time. Loud, and they burn. Where it lands it lights the dark for a while.",
    gear: { swing: 0, cd: 1.15, heavySwing: 0, heavyCd: 0, combo: 1, allHeavy: false, dmg: 2.4, reach: 0, arc: 0, ranged: true },
    dur: 0,
    breaks: false,
    ammo: "flares",
    icon: "M6 12h16v5H12l-1 7H7l1-7H6z M22 13h4v3h-4 M14 17v3",
  },
};

interface ArsenalState {
  owned: WeaponId[];
  cur: WeaponId;
  dur: Partial<Record<WeaponId, number>>;
  arrows: number;
  flares: number;
}

function loadState(): ArsenalState {
  const raw = save.flags.arsenal;
  const base: ArsenalState = { owned: ["axe"], cur: "axe", dur: { axe: DEFS.axe.dur }, arrows: 0, flares: 0 };
  if (typeof raw !== "string") return base;
  try {
    const s = JSON.parse(raw);
    return { ...base, ...s, owned: Array.from(new Set(["axe", ...(s.owned ?? [])])) as WeaponId[] };
  } catch {
    return base;
  }
}

// --------------------------------------------------------------- meshes
const m = (c: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
function shadowed(g: THREE.Group) {
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  g.rotation.x = Math.PI / 2;
  return g;
}
export function buildWeaponMesh(id: WeaponId): THREE.Group {
  const g = new THREE.Group();
  if (id === "axe") return buildAxe(player.riftBound);
  if (id === "knife") {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.13, 8), m(0x2a2420, { roughness: 0.8 }));
    grip.position.y = 0.06;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.012, 0.03), m(0x8a8c90, { metalness: 0.8, roughness: 0.4 }));
    guard.position.y = 0.13;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.2, 0.038), m(0xc8ccd2, { metalness: 0.9, roughness: 0.25 }));
    blade.position.set(0, 0.235, 0.004);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.019, 0.05, 4), blade.material);
    tip.position.y = 0.36;
    tip.scale.set(0.6, 1, 1);
    g.add(grip, guard, blade, tip);
  } else if (id === "pipe") {
    const rust = m(0x6e4a36, { metalness: 0.55, roughness: 0.75 });
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.92, 10), rust);
    pipe.position.y = 0.32;
    const fitting = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 8), m(0x8a8478, { metalness: 0.7, roughness: 0.5 }));
    fitting.position.y = 0.74;
    const tape = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.18, 8), m(0x1c1c1e, { roughness: 0.9 }));
    tape.position.y = -0.02;
    g.add(pipe, fitting, tape);
  } else if (id === "bow") {
    const wood = m(0x5a3a22, { roughness: 0.55 });
    const limb = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.018, 6, 24, Math.PI * 0.62), wood);
    limb.rotation.z = Math.PI / 2 - Math.PI * 0.31;
    limb.position.x = -0.5;
    const s = 0.62 * Math.sin(Math.PI * 0.31);
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, s * 2, 4), m(0xd8d2c0));
    string.position.x = -0.5 + 0.62 * Math.cos(Math.PI * 0.31);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.12, 8), m(0x2a2420));
    grip.position.x = 0.12;
    const bow = new THREE.Group();
    bow.add(limb, string, grip);
    bow.position.set(-0.12, 0.05, 0);
    bow.rotation.y = Math.PI / 2;
    g.add(bow);
  } else if (id === "flare") {
    const orange = m(0xd8641e, { roughness: 0.45 });
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 0.06), orange);
    grip.position.y = 0.05;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.12), orange);
    body.position.set(0, 0.14, 0.05);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.18, 10), orange);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.15, 0.17);
    g.add(grip, body, barrel);
  }
  return shadowed(g);
}

// --------------------------------------------------------------- projectiles
interface Shot {
  kind: "arrow" | "flare";
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  stuck: boolean;
  light?: THREE.PointLight;
}

class Arsenal {
  s: ArsenalState = loadState();
  private shots: Shot[] = [];
  private burning = new Map<object, { t: number; tick: number }>();
  private lights: THREE.PointLight[] = [];
  private hud: HTMLElement | null = null;
  private picks: { id: WeaponId; at: THREE.Vector3; mesh: THREE.Group }[] = [];
  private arrowGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.72, 4);
  private arrowMat = m(0x7a5a3a);
  private fletchMat = m(0xc9c2b0, { side: THREE.DoubleSide });

  get cur() {
    return this.s.cur;
  }
  owns(id: WeaponId) {
    return this.s.owned.includes(id);
  }
  dur(id: WeaponId) {
    return this.s.dur[id] ?? DEFS[id].dur;
  }
  ammo(id: WeaponId) {
    const a = DEFS[id].ammo;
    return a ? this.s[a] : Infinity;
  }
  private store() {
    save.flags.arsenal = JSON.stringify(this.s);
    persist();
  }

  init() {
    // light for flares, made once so nothing recompiles when one is fired
    for (let i = 0; i < (Q_LOW ? 1 : 2); i++) {
      const l = new THREE.PointLight(0xff5a28, 0, 22, 1.6);
      world.scene.add(l);
      this.lights.push(l);
    }
    this.hud = document.createElement("div");
    this.hud.id = "weapon";
    document.body.appendChild(this.hud);
    player.buildWeapon = () => buildWeaponMesh(this.s.cur);
    player.onFire = (yaw) => this.fire(yaw);
    this.apply();
    this.placePickups();
    addEventListener(
      "wheel",
      (e) => {
        if (!input.locked || document.body.classList.contains("photo") || state.mode === "title") return;
        this.cycle(e.deltaY > 0 ? 1 : -1);
      },
      { passive: true },
    );
  }

  /** Put the current weapon's handling and mesh on the player. */
  apply() {
    const d = DEFS[this.s.cur];
    let g = d.gear;
    // a dull axe does a lot less
    if (this.s.cur === "axe" && this.dur("axe") <= 0) g = { ...g, dmg: 0.6 };
    player.gear = g;
    player.refreshWeapon();
    this.paint();
  }

  equip(id: WeaponId, quiet = false) {
    if (!this.owns(id) || this.s.cur === id) return;
    if (net.isClient && DEFS[id].gear.ranged) {
      toast("Bows and flares only work for the host in co-op.", 2000);
      return;
    }
    this.s.cur = id;
    this.store();
    this.apply();
    if (!quiet) sfx.click();
  }

  cycle(dir: number) {
    const own = WEAPON_ORDER.filter((w) => this.owns(w));
    if (own.length < 2) return;
    const i = own.indexOf(this.s.cur);
    this.equip(own[(i + dir + own.length) % own.length]);
  }

  give(id: WeaponId) {
    if (!this.owns(id)) this.s.owned.push(id);
    this.s.dur[id] = DEFS[id].dur;
    if (id === "bow") this.s.arrows += 10;
    if (id === "flare") this.s.flares += 3;
    this.store();
    this.equip(id, true);
    this.apply();
  }

  /** A blow landed: edges wear. */
  wear(hits: number) {
    const id = this.s.cur;
    const d = DEFS[id];
    if (!d.dur || d.gear.ranged) return;
    const before = this.dur(id);
    const now = Math.max(0, before - hits);
    this.s.dur[id] = now;
    if (now <= 0 && before > 0) {
      if (d.breaks) {
        this.s.owned = this.s.owned.filter((w) => w !== id);
        delete this.s.dur[id];
        this.s.cur = "axe";
        toast(`The ${d.name.toLowerCase()} breaks.`, 2400);
        sfx.from(player.pos, () => sfx.tin(1));
        rumble(0.6, 160);
      } else toast("The axe has gone dull. Mend it with scrap in the case.", 2600);
      this.apply();
    } else if (now === Math.round(d.dur * 0.2) && before > now) toast(`The ${d.name.toLowerCase()} is wearing thin.`, 1800);
    this.store();
    this.paint();
  }

  /** One scrap puts back half of what it can take. */
  repair(id: WeaponId, scrap: { scrap: number }) {
    const d = DEFS[id];
    if (!d.dur || this.dur(id) >= d.dur) return "It doesn't need it.";
    if (scrap.scrap <= 0) return "You need scrap to mend it.";
    scrap.scrap--;
    this.s.dur[id] = Math.min(d.dur, this.dur(id) + Math.ceil(d.dur / 2));
    this.store();
    if (id === this.s.cur) this.apply();
    sfx.pickup();
    return `You work the ${d.name.toLowerCase()} back into shape.`;
  }

  addAmmo(kind: "arrows" | "flares", n: number) {
    this.s[kind] = Math.max(0, this.s[kind] + n);
    this.store();
    this.paint();
  }
  addFlares(n: number) {
    this.s.flares += n;
    this.store();
    this.paint();
  }

  // ---- firing
  fire(yaw: number) {
    const id = this.s.cur;
    const d = DEFS[id];
    if (!d.ammo) return false;
    if (this.s[d.ammo] <= 0) {
      toast(id === "bow" ? "No arrows. Pick up the ones you've shot." : "No shells. Make them from scrap and fuel in the case.", 2000);
      sfx.click();
      return false;
    }
    this.s[d.ammo]--;
    this.store();
    const from = player.pos.clone().setY(player.pos.y + 1.45);
    from.x += Math.sin(yaw) * 0.5;
    from.z += Math.cos(yaw) * 0.5;
    const speed = id === "bow" ? 46 : 30;
    const vel = new THREE.Vector3(Math.sin(yaw), 0.04, Math.cos(yaw)).multiplyScalar(speed);
    let mesh: THREE.Object3D;
    let light: THREE.PointLight | undefined;
    if (id === "bow") {
      const g = new THREE.Group();
      const shaft = new THREE.Mesh(this.arrowGeo, this.arrowMat);
      shaft.rotation.x = Math.PI / 2;
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.1), this.fletchMat);
      f.position.z = -0.3;
      f.rotation.x = Math.PI / 2;
      g.add(shaft, f);
      mesh = g;
      sfx.from(from, () => sfx.bowTwang());
    } else {
      mesh = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb070 }));
      light = this.lights.find((l) => l.intensity === 0) ?? this.lights[0];
      sfx.from(from, () => sfx.flareShot());
      enemies.noise(from, 30);
      rumble(0.5, 100);
      player.shake = Math.max(player.shake, 0.08);
    }
    mesh.position.copy(from);
    world.scene.add(mesh);
    this.shots.push({ kind: id === "bow" ? "arrow" : "flare", mesh, pos: from, vel, life: id === "bow" ? 3 : 16, stuck: false, light });
    this.paint();
    return true;
  }

  update(dt: number) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.life -= dt;
      if (!s.stuck) {
        s.vel.y -= (s.kind === "arrow" ? 3.5 : 6) * dt;
        const step = s.vel.clone().multiplyScalar(dt);
        const steps = Math.ceil(step.length() / 0.4);
        for (let k = 0; k < steps && !s.stuck; k++) {
          s.pos.addScaledVector(step, 1 / steps);
          // a body
          for (const e of enemies.list) {
            if (!e.alive || !e.model.root.visible || e.state === "spawn") continue;
            const cy = e.pos.y + 1.1 * e.scale;
            if (Math.hypot(e.pos.x - s.pos.x, e.pos.z - s.pos.z) < 0.55 * e.scale && Math.abs(s.pos.y - cy) < 1.1 * e.scale) {
              this.hitEnemy(s, e);
              break;
            }
          }
          if (s.stuck) break;
          // a trunk or a wall
          if (world.colliders.some((c) => Math.hypot(c.x - s.pos.x, c.z - s.pos.z) < c.r && s.pos.y < heightAt(c.x, c.z) + (c.h ?? 6))) this.land(s);
          // the ground
          else if (s.pos.y <= heightAt(s.pos.x, s.pos.z) + 0.04) {
            s.pos.y = heightAt(s.pos.x, s.pos.z) + 0.04;
            this.land(s);
          }
        }
        if (!s.stuck) s.mesh.lookAt(s.pos.clone().add(s.vel));
        s.mesh.position.copy(s.pos);
      }
      if (s.light) {
        // a flare burns hot, then gutters
        const k = Math.max(0, Math.min(1, s.life / 3));
        s.light.intensity = (s.stuck ? 9 : 6) * k * (0.85 + Math.random() * 0.3);
        s.light.position.copy(s.pos).setY(s.pos.y + 0.4);
        if (s.stuck && Math.random() < dt * 14) fx.sparks(s.pos.clone().setY(s.pos.y + 0.1), 1, 1.6);
      }
      // walk over an arrow to take it back
      if (s.kind === "arrow" && s.stuck && s.life < 59 && Math.hypot(s.pos.x - player.pos.x, s.pos.z - player.pos.z) < 1.3) {
        this.s.arrows++;
        this.store();
        this.paint();
        sfx.pickup();
        s.life = 0;
      }
      if (s.life <= 0) {
        world.scene.remove(s.mesh);
        if (s.light) s.light.intensity = 0;
        this.shots.splice(i, 1);
      }
    }
    // the burning
    for (const [e, b] of this.burning) {
      const en = e as (typeof enemies.list)[number];
      b.t -= dt;
      b.tick -= dt;
      if (!en.alive || b.t <= 0) {
        this.burning.delete(e);
        continue;
      }
      if (Math.random() < dt * 20) fx.sparks(en.pos.clone().setY(en.pos.y + 0.6 + Math.random() * 1.2 * en.scale), 1, 2.5);
      if (b.tick <= 0) {
        b.tick = 0.6;
        enemies.shot(en, 0.7, en.pos.clone().add(new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5)));
      }
    }
    // pickups turn slowly and glint
    for (const p of this.picks) p.mesh.rotation.y += dt * 0.6;
  }

  private hitEnemy(s: Shot, e: (typeof enemies.list)[number]) {
    const d = s.kind === "arrow" ? DEFS.bow : DEFS.flare;
    const dmg = d.gear.dmg * player.damagePerHit;
    if (s.kind === "arrow") {
      enemies.shot(e, dmg, player.pos, { silent: true });
      sfx.from(s.pos, () => sfx.hit(false));
      // the arrow stays in it; it drops where the body does (and can be taken back)
      s.stuck = true;
      s.pos.set(e.pos.x, heightAt(e.pos.x, e.pos.z) + 0.05, e.pos.z);
      s.mesh.position.copy(s.pos);
      s.mesh.rotation.set(0, Math.random() * 6, Math.PI / 2);
      s.life = 60;
    } else {
      enemies.shot(e, dmg, player.pos, { heavy: true });
      this.burning.set(e, { t: 4, tick: 0.6 });
      sfx.from(s.pos, () => sfx.hit(true));
      s.stuck = true;
      s.pos.set(e.pos.x, heightAt(e.pos.x, e.pos.z) + 0.1, e.pos.z);
      s.mesh.position.copy(s.pos);
      s.life = Math.min(s.life, 12);
    }
  }

  private land(s: Shot) {
    s.stuck = true;
    if (s.kind === "arrow") {
      s.life = 60;
      sfx.from(s.pos, () => sfx.tin(0.25));
    } else {
      s.life = Math.min(s.life, 14);
      sfx.from(s.pos, () => sfx.tin(0.4));
    }
  }

  // ---- the HUD: what's in your hand, and how it's holding up
  paint() {
    if (!this.hud) return;
    const id = this.s.cur;
    const d = DEFS[id];
    const own = this.s.owned.length > 1;
    this.hud.classList.toggle("show", own && player.hasAxe && state.mode !== "title");
    const max = d.dur || 1;
    const k = d.dur ? Math.max(0, this.dur(id)) / max : 1;
    const ammo = d.ammo ? `<span class="w-ammo">${this.s[d.ammo]}</span>` : "";
    this.hud.innerHTML = `<svg viewBox="0 0 32 32" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${d.icon}"/></svg><span class="w-name">${d.name}</span>${ammo}${d.dur ? `<span class="w-bar ${k < 0.25 ? "low" : ""}"><i style="width:${Math.round(k * 100)}%"></i></span>` : ""}`;
  }

  // ---- out in the world
  private placePickups() {
    const spots: [WeaponId, { x: number; z: number }, number, number][] = [
      ["knife", OLD_CAMP, 5.2, 0.6],
      ["pipe", SCAR, -4.5, 3.5],
      ["bow", HIDE, 1.6, 1.2],
      ["flare", SHED, -2.2, 2.6],
    ];
    for (const [id, p, ox, oz] of spots) {
      const at = new THREE.Vector3(p.x + ox, 0, p.z + oz);
      at.y = heightAt(at.x, at.z);
      const mesh = buildWeaponMesh(id);
      mesh.rotation.set(Math.PI / 2 - 0.1, 0, Math.PI / 2);
      const holder = new THREE.Group();
      holder.add(mesh);
      holder.position.copy(at).setY(at.y + (id === "bow" ? 0.15 : 0.06));
      holder.visible = !this.owns(id);
      world.scene.add(holder);
      this.picks.push({ id, at, mesh: holder });
    }
  }

  interacts(): Interact[] {
    return this.picks.map((p) => ({
      pos: () => p.at,
      r: 1.8,
      label: `Take the ${DEFS[p.id].name.toLowerCase()}`,
      when: () => player.hasAxe && !this.owns(p.id),
      run: () => {
        this.give(p.id);
        p.mesh.visible = false;
        sfx.pickup();
        toast(`${DEFS[p.id].name}. ${p.id === "bow" ? "Ten arrows with it." : p.id === "flare" ? "Three shells in the box." : "Switch with 1–5, [ ], or the mouse wheel."}`, 2600);
      },
    }));
  }

  /** Number keys and brackets: pick or step through. Call each frame the game runs. */
  keys() {
    const show = this.s.owned.length > 1 && player.hasAxe && state.mode !== "title";
    if (this.hud && show !== this.hud.classList.contains("show")) this.paint();
    if (document.body.classList.contains("photo")) return;
    for (let i = 0; i < WEAPON_ORDER.length; i++) if (input.tap(`Digit${i + 1}`) && !document.querySelector("#choice.show")) this.equip(WEAPON_ORDER[i]);
    if (input.tap("BracketRight")) this.cycle(1);
    if (input.tap("BracketLeft")) this.cycle(-1);
  }

  /** Back to the start (a new run): the axe and nothing else. */
  reset() {
    this.s = { owned: ["axe"], cur: "axe", dur: { axe: DEFS.axe.dur }, arrows: 0, flares: 0 };
    this.store();
    for (const p of this.picks) p.mesh.visible = true;
    this.apply();
  }
}

export const arsenal = new Arsenal();
