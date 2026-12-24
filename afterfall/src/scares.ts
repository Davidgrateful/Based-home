// The horror director's small events: authored scares, chosen by how you
// play rather than at random (blueprint 05).
//
// It keeps a short memory of you:
//   fire    how long you've spent by the campfire lately (you rely on it)
//   hide    how long you've spent in brush lately (you hide)
//   route   how often you walk back over your own path (you have habits)
// and each event answers one of them:
//   prints  you rely on the fire: bare footprints in its ash circle it while
//           you are away.
//   cairn   you repeat a route: a cairn of stones stands on it. Each time you
//           come back, there's one more stone. Something is counting you.
//   sniff   you hide: while you're in the brush, something moves round it,
//           close, slowly, and goes.
//   steps   anyone: footsteps behind you that keep your pace, and stop when
//           you stop. Turn round and there's nothing.
// Every sound an event makes also shows as a small caption (for players who
// can't hear it), and none of them can hurt you.
import * as THREE from "three";
import { camera, enemies, player, scene, sfx, state, world } from "./ctx";
import { heightAt } from "./world";
import { save, persist } from "./save";

// ---------------------------------------------------------------- what it knows about you
export const habits = { fire: 0, hide: 0, route: 0 };
const trail: { x: number; z: number; t: number }[] = [];
let trailT = 0;
let onOld = false;
export function watchPlayer(dt: number) {
  const fire = world.campfire;
  const nearFire = fire?.lit && fire.group.position.distanceTo(player.pos) < 8;
  // each one rises while you do it and fades over a few minutes
  habits.fire = Math.max(0, habits.fire + (nearFire ? dt : -dt * 0.15));
  habits.hide = Math.max(0, habits.hide + (enemies.stealth.hidden > 0.5 ? dt : -dt * 0.1));
  habits.route = Math.max(0, habits.route - dt * 0.02);
  trailT -= dt;
  if (trailT <= 0) {
    trailT = 1;
    const t = state.elapsed;
    // walking where you walked more than two minutes ago
    const old = trail.some((c) => t - c.t > 120 && Math.hypot(c.x - player.pos.x, c.z - player.pos.z) < 4);
    if (old && !onOld) habits.route += 1;
    onOld = old;
    trail.push({ x: player.pos.x, z: player.pos.z, t });
    while (trail.length && t - trail[0].t > 900) trail.shift();
  }
}
/** A spot on a path you've walked more than once, out of sight and not too close. */
function habitSpot(): THREE.Vector3 | null {
  const t = state.elapsed;
  const old = trail.filter((c) => t - c.t > 120);
  for (let i = 0; i < 16 && old.length; i++) {
    const c = old[Math.floor(Math.random() * old.length)];
    const d = Math.hypot(c.x - player.pos.x, c.z - player.pos.z);
    if (d < 18 || d > 60) continue;
    const p = new THREE.Vector3(c.x, heightAt(c.x, c.z), c.z);
    if (!seen(p, 1.3)) return p;
  }
  return null;
}

// ---------------------------------------------------------------- helpers
const v = new THREE.Vector3();
export function seen(p: THREE.Vector3, margin = 1.05) {
  v.copy(p);
  v.y += 0.6;
  v.project(camera);
  return v.z < 1 && Math.abs(v.x) < margin && Math.abs(v.y) < margin;
}
let cue: HTMLDivElement | null = null;
let cueT = 0;
/** The sound, as a caption: [footsteps, behind you]. */
export function caption(text: string, secs = 3) {
  if (!cue) {
    cue = document.createElement("div");
    cue.id = "soundcue";
    document.body.appendChild(cue);
  }
  cue.textContent = `[${text}]`;
  cue.classList.add("show");
  cueT = secs;
}
function captionUpdate(dt: number) {
  if (cueT > 0) {
    cueT -= dt;
    if (cueT <= 0) cue?.classList.remove("show");
  }
}
/** Where a point is, said the way you'd say it: behind you, to your left... */
export function side(p: THREE.Vector3) {
  const f = new THREE.Vector3();
  camera.getWorldDirection(f);
  const a = Math.atan2(p.x - player.pos.x, p.z - player.pos.z) - Math.atan2(f.x, f.z);
  const s = Math.atan2(Math.sin(a), Math.cos(a));
  if (Math.abs(s) > 2.2) return "behind you";
  if (Math.abs(s) < 0.6) return "ahead";
  return s > 0 ? "to your left" : "to your right";
}

// ---------------------------------------------------------------- props that stay a while
let printTex: THREE.CanvasTexture | null = null;
function footprintTex() {
  if (printTex) return printTex;
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(196,190,180,0.8)"; // ash: whatever it was walked through the fire
  g.beginPath();
  g.ellipse(16, 40, 9, 17, 0, 0, Math.PI * 2); // sole
  g.fill();
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    g.ellipse(7 + i * 4.6, 14 - Math.abs(i - 1.5) * 2, 2.4, 3.2, 0, 0, Math.PI * 2); // toes
    g.fill();
  }
  printTex = new THREE.CanvasTexture(c);
  return printTex;
}
const props: { o: THREE.Object3D; life: number; mats: THREE.Material[] }[] = [];
function keep(o: THREE.Object3D, life: number) {
  const mats: THREE.Material[] = [];
  o.traverse((m) => {
    const mm = (m as THREE.Mesh).material as THREE.Material | undefined;
    if (mm) mats.push(mm);
  });
  scene.add(o);
  props.push({ o, life, mats });
}
function propsUpdate(dt: number) {
  for (let i = props.length - 1; i >= 0; i--) {
    const p = props[i];
    p.life -= dt;
    // fade away only when nobody's looking
    if (p.life <= 0 && !seen(p.o.position, 1.2)) {
      p.o.removeFromParent();
      props.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------- the events
export type Scare = "prints" | "cairn" | "sniff" | "steps";
const lastAt: Record<Scare, number> = { prints: -1e9, cairn: -1e9, sniff: -1e9, steps: -1e9 };
const COOL: Record<Scare, number> = { prints: 600, cairn: 300, sniff: 240, steps: 300 };

/** Footprints circle the fire while you're away from it. */
function prints(): boolean {
  const fire = world.campfire;
  if (!fire) return false;
  const c = fire.group.position;
  if (c.distanceTo(player.pos) < 25 || seen(c, 1.4)) return false;
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ map: footprintTex(), transparent: true, depthWrite: false, opacity: 1, polygonOffset: true, polygonOffsetFactor: -4 });
  const geo = new THREE.PlaneGeometry(0.42, 0.8) // bigger than a person's;
  const n = 22;
  for (let i = 0; i < n; i++) {
    // round and round, a little further out on the second pass
    const a = (i / n) * Math.PI * 3.4;
    const r = 2.6 + (i / n) * 0.9 + (i % 2 ? 0.18 : -0.18);
    const x = c.x + Math.sin(a) * r;
    const z = c.z + Math.cos(a) * r;
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -(a + Math.PI / 2) + (i % 2 ? 0.12 : -0.12);
    m.position.set(x, heightAt(x, z) + 0.07, z);
    g.add(m);
  }
  keep(g, 300);
  save.flags.printsSeen = true;
  persist();
  return true;
}

/** A cairn on a path you keep walking; one more stone each time you come back. */
let cairn: { g: THREE.Group; n: number; away: boolean; at: THREE.Vector3 } | null = null;
const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6a6660, roughness: 0.95 });
const stoneGeo = new THREE.DodecahedronGeometry(0.2, 0);
function addStone(c: NonNullable<typeof cairn>) {
  const s = new THREE.Mesh(stoneGeo, stoneMat);
  const k = 1 - c.n * 0.09;
  s.scale.set(k * 1.2, k * 0.7, k);
  s.position.set((Math.random() - 0.5) * 0.06, 0.1 + c.n * 0.21 * k, (Math.random() - 0.5) * 0.06);
  s.rotation.y = Math.random() * 6;
  s.castShadow = true;
  c.g.add(s);
  c.n++;
}
function cairnStart(): boolean {
  if (cairn) return false;
  const p = habitSpot();
  if (!p) return false;
  const g = new THREE.Group();
  g.position.copy(p);
  cairn = { g, n: 0, away: true, at: p };
  for (let i = 0; i < 3; i++) addStone(cairn);
  keep(g, 1e9);
  return true;
}
function cairnUpdate() {
  if (!cairn) return;
  const d = Math.hypot(player.pos.x - cairn.at.x, player.pos.z - cairn.at.z);
  if (d > 30) cairn.away = true;
  // you came back: by the time you see it again, there's one more
  else if (cairn.away && d < 22 && !seen(cairn.at, 1.3) && cairn.n < 9) {
    cairn.away = false;
    addStone(cairn);
  }
}

/** You're hiding: something moves round the brush you're in. */
function sniff(): Active | null {
  if (enemies.stealth.hidden < 0.5) return null;
  let a = Math.random() * Math.PI * 2;
  let t = 0;
  let next = 0;
  return {
    step(dt) {
      t += dt;
      // leave it the moment you do
      if (enemies.stealth.hidden < 0.3 && t > 1) return false;
      a += dt * 0.5;
      next -= dt;
      if (next <= 0) {
        next = 0.9 + Math.random() * 0.8;
        const p = new THREE.Vector3(player.pos.x + Math.sin(a) * 4.5, player.pos.y, player.pos.z + Math.cos(a) * 4.5);
        sfx.from(p, () => (Math.random() < 0.7 ? sfx.brush(1.4) : sfx.twig(0.3)));
        if (Math.random() < 0.25) sfx.from(p, () => sfx.rasp());
        caption(`something in the brush, ${side(p)}`, 1.8);
      }
      return t < 9;
    },
  };
}

/** Footsteps behind you, at your pace. Stop, and they stop. */
function steps(): Active | null {
  if (player.spd < 1) return null;
  let t = 0;
  let stepT = 0;
  let stopped = 0;
  return {
    step(dt) {
      t += dt;
      const f = new THREE.Vector3();
      camera.getWorldDirection(f);
      f.y = 0;
      f.normalize();
      const behind = player.pos.clone().addScaledVector(f, -7);
      if (player.spd < 0.6) stopped += dt;
      else {
        if (stopped > 0.6) return false; // you stopped; so did they. and now nothing.
        stopped = 0;
        stepT -= dt * Math.min(2, player.spd / 2.5);
        if (stepT <= 0) {
          stepT = 1;
          sfx.from(behind, () => sfx.steps(2, 0.22));
          caption("footsteps, behind you", 1.6);
        }
      }
      // one last one after you stop, as if it didn't quite
      if (stopped > 0.35 && stopped - dt <= 0.35) sfx.from(behind, () => sfx.steps(1, 0.16));
      // stand still long enough and they're simply gone
      return t < 14 && stopped < 1.5;
    },
  };
}

// ---------------------------------------------------------------- the director's side
interface Active {
  step: (dt: number) => boolean;
}
let active: Active | null = null;
export const scares = {
  get busy() {
    return !!active;
  },
  /** Which of them fit how you're playing right now (best fit first). */
  eligible(): Scare[] {
    const t = state.elapsed;
    const ok = (k: Scare) => t - lastAt[k] > COOL[k];
    const out: [Scare, number][] = [];
    if (ok("prints") && habits.fire > 60) out.push(["prints", habits.fire / 60]);
    if (ok("cairn") && !cairn && habits.route >= 3) out.push(["cairn", habits.route / 3]);
    if (ok("sniff") && habits.hide > 15 && enemies.stealth.hidden > 0.5) out.push(["sniff", 2 + habits.hide / 15]);
    if (ok("steps") && player.spd > 1.5) out.push(["steps", 0.8]);
    return out.sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  },
  start(k: Scare): boolean {
    let ok = false;
    if (k === "prints") ok = prints();
    else if (k === "cairn") ok = cairnStart();
    else {
      const a = k === "sniff" ? sniff() : steps();
      if (a) {
        active = a;
        ok = true;
      }
    }
    if (ok) lastAt[k] = state.elapsed;
    return ok;
  },
  stop() {
    active = null;
  },
  update(dt: number) {
    captionUpdate(dt);
    propsUpdate(dt);
    cairnUpdate();
    if (active && !active.step(dt)) active = null;
  },
  /** For testing. */
  _cairn: () => cairn,
  _props: () => props.length,
  _trail: () => trail,
};
