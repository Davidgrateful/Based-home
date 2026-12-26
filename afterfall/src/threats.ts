// The four that don't fight like the rest, and the small director that
// decides when one of them is allowed to happen.
//
//   Observer  Appears at the edge of sight near the story's big beats and
//             watches. It never comes closer; when you look away, or walk
//             at it, it is gone.
//   Mimic     Rhea's voice from the trees, with something wrong in it. Go to
//             it and it shows itself and is gone (no damage: the fear is the
//             point). Hold back, and the real Rhea comes on the radio.
//   Remnant   You, from earlier (or from the cycle before this one), walking
//             a path you already walked. Watch it; walk around it; touch it
//             and it comes apart.
//   Unspoken  Late. It hunts by sound alone. Noise brings it and it closes
//             on the loudest thing; go quiet and it settles and leaves. The
//             first meeting can't hurt you, and while it is near a noise
//             meter shows how loud you are.
//
// Director rules (from the blueprint): nothing during cutscenes or dialogue,
// one event at a time with recovery time between, and nothing ever appears
// inside the player's view.
import { trustAdd } from "./rhea";
import * as THREE from "three";
import { buildObserver, remnantOf } from "./bodies";
import { buildMimic, buildUnspoken } from "./monsters";
import { buildPlayerModel, DEFAULT_LOOK } from "./models";
import { Person } from "./people";
import { heightAt } from "./world";
import { regionAt } from "./regions";
import { camera, cine, enemies, player, scene, sfx, state, toast, voice } from "./ctx";
import { save, persist } from "./save";
import { story } from "./story";
import { night } from "./night";
import { scares, watchPlayer, type Scare } from "./scares";
import type { Line } from "./script";

type Kind = "observer" | "mimic" | "remnant" | "unspoken";

const STAGE_ORDER = ["intro", "wake", "outside", "signs", "fire", "records", "first", "night1", "ch2", "ambush", "pylons", "boss", "ending", "changed", "settlement", "village", "road", "watch", "basin", "choir", "finale", "done"];
const at = (s: string) => STAGE_ORDER.indexOf(s);
const stageIn = (a: string, b: string) => {
  const i = at(story.stage);
  return i >= at(a) && i <= at(b);
};

// ---------------------------------------------------------------- helpers
const v = new THREE.Vector3();
const fwd = new THREE.Vector3();
/** On screen (roughly): in front of the camera and inside the frame. */
function inView(p: THREE.Vector3, margin = 1.05) {
  v.copy(p);
  v.y += 1.2;
  v.project(camera);
  return v.z < 1 && Math.abs(v.x) < margin && Math.abs(v.y) < margin;
}
const flat = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
function ground(x: number, z: number) {
  const y = heightAt(x, z);
  return Math.abs(y - player.pos.y) > 4 ? player.pos.y : y;
}
/** A spot `dist` away, off to the side or behind, out of the camera's view. */
function offscreen(dist: number, spread = 0.9): THREE.Vector3 | null {
  camera.getWorldDirection(fwd);
  const yaw = Math.atan2(fwd.x, fwd.z);
  for (let i = 0; i < 12; i++) {
    const a = yaw + Math.PI + (Math.random() * 2 - 1) * spread * Math.PI * 0.75;
    const d = dist * (0.85 + Math.random() * 0.3);
    const p = new THREE.Vector3(player.pos.x + Math.sin(a) * d, 0, player.pos.z + Math.cos(a) * d);
    p.y = ground(p.x, p.z);
    if (!inView(p, 1.3)) return p;
  }
  return null;
}
/** A tree trunk `min`..`max` away and out of view: somewhere to stand behind. */
function trunkOffscreen(min: number, max: number) {
  const ok = enemies.cover.filter((c) => {
    const d = Math.hypot(c.x - player.pos.x, c.z - player.pos.z);
    return d > min && d < max;
  });
  for (let i = 0; i < 10 && ok.length; i++) {
    const c = ok[Math.floor(Math.random() * ok.length)];
    // stand just behind the trunk, from where you are
    const dx = c.x - player.pos.x, dz = c.z - player.pos.z, d = Math.hypot(dx, dz);
    const p = new THREE.Vector3(c.x + (dx / d) * 0.8, 0, c.z + (dz / d) * 0.8);
    p.y = ground(p.x, p.z);
    if (!inView(p, 1.3)) return p;
  }
  return null;
}
function face(o: THREE.Object3D, to: THREE.Vector3) {
  o.rotation.y = Math.atan2(to.x - o.position.x, to.z - o.position.z);
}
const quiet = () => enemies.playerNoise;

// ---------------------------------------------------------------- the Remnant's memory
// Where you've been, sampled every quarter second, for the Double to walk again.
type Crumb = [number, number, number, number]; // x, z, yaw, t
const path: Crumb[] = [];
let crumbT = 0;
const KEEP = 600; // seconds
/** The last stretch of the run before a death, kept for the next cycle. */
function keepForNextCycle() {
  const tail = path.slice(-160); // ~40 s
  if (tail.length < 40) return;
  save.flags.remnantPath = JSON.stringify(tail.map((c) => [Math.round(c[0] * 10) / 10, Math.round(c[1] * 10) / 10]));
  persist();
}
function previousCycle(): [number, number][] | null {
  const s = save.flags.remnantPath;
  if (typeof s !== "string") return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- the event in play
interface Active {
  kind: Kind;
  t: number;
  root: THREE.Object3D;
  person?: Person;
  step: (dt: number, a: Active) => boolean; // false: over
  end?: () => void;
}
let active: Active | null = null;
let calm = 75; // seconds until the director may act
let watchT = 0;
const firstTime = (k: string) => !save.flags["met:" + k];
const met = (k: string) => {
  save.flags["met:" + k] = true;
  persist();
};

function place(root: THREE.Object3D, p: THREE.Vector3) {
  root.position.copy(p);
  scene.add(root);
}
function finish() {
  if (!active) return;
  active.end?.();
  active.root.removeFromParent();
  active = null;
  calm = 80 + Math.random() * 70;
}

// ---------------------------------------------------------------- Observer
function startObserver(): boolean {
  const p = offscreen(38 + Math.random() * 14, 0.7);
  if (!p) return false;
  const person = buildObserver();
  place(person.root, p);
  face(person.root, player.pos);
  person.setBase("idle", 0.6);
  let seen = 0;
  let away = 0;
  active = {
    kind: "observer",
    t: 0,
    root: person.root,
    person,
    step: (dt, a) => {
      face(a.root, player.pos);
      const d = flat(a.root.position, player.pos);
      if (inView(a.root.position)) {
        if (!seen) {
          // a low note the first moment you notice it
          sfx.from(a.root.position, () => sfx.signal(0.04, 0.45));
          met("observer");
        }
        seen += dt;
        away = 0;
      } else if (seen) away += dt;
      // gone once the sightline breaks, if you go to it, or if you never look
      return !(away > 0.35 || d < 18 || a.t > (seen ? 40 : 75));
    },
  };
  return true;
}

// ---------------------------------------------------------------- Mimic
const LURES: Line[][] = [
  [["RHEA", "Sleeper? Over here. Leave the light. Come to me.", { pitch: 1.02, rate: 0.9, fx: "far", radio: false }]],
  [["RHEA", "It's me. It's Rhea. I'm hurt, I can't walk. Follow my voice.", { pitch: 1.02, rate: 0.9, fx: "far", radio: false }]],
  [["RHEA", "Sleeper. Sleeper. Sleeper. This way.", { pitch: 1.0, rate: 0.86, fx: "far", radio: false }]],
];
const VERIFY: Line[][] = [
  [["RHEA", "Sleeper, whatever's calling you out there, it isn't me. I'm by the fire. I never left it.", { radio: true }]],
  [["RHEA", "That wasn't me. I'd never tell you to leave the light. Don't follow it.", { radio: true }]],
];
function startMimic(): boolean {
  const p = trunkOffscreen(20, 32) ?? offscreen(26, 0.5);
  if (!p) return false;
  const person = buildMimic();
  place(person.root, p);
  face(person.root, player.pos);
  person.setBase("idle", 0.4);
  let phase: "lure" | "reveal" | "gone" = "lure";
  let revealT = 0;
  const first = firstTime("mimic");
  sfx.from(p, () => sfx.twig(0.35));
  window.setTimeout(() => {
    if (active?.kind === "mimic" && phase === "lure") void voice.say(LURES[Math.floor(Math.random() * LURES.length)]);
  }, 1400);
  let verified = false;
  active = {
    kind: "mimic",
    t: 0,
    root: person.root,
    person,
    step: (dt, a) => {
      const d = flat(a.root.position, player.pos);
      if (phase === "lure") {
        face(a.root, player.pos);
        if (Math.random() < dt * 0.4) sfx.from(a.root.position, () => sfx.murmur(0.06));
        // you went to it: it shows itself, a breath away, and is gone
        if (d < 9) {
          phase = "reveal";
          (a as { phase?: string }).phase = "reveal";
          revealT = 0;
          voice.interrupt();
          const q = new THREE.Vector3().subVectors(a.root.position, player.pos).setY(0).normalize();
          a.root.position.set(player.pos.x + q.x * 2.6, 0, player.pos.z + q.z * 2.6);
          a.root.position.y = ground(a.root.position.x, a.root.position.z);
          face(a.root, player.pos);
          sfx.sting();
          sfx.from(a.root.position, () => sfx.rasp());
          void person.play("cast", 1.2);
          met("mimic");
          trustAdd(-1);
        } else if (!verified && a.t > (first ? 14 : 20)) {
          // you held back: the real one checks in
          verified = true;
          void voice.say(VERIFY[first ? 0 : 1]);
          met("mimic");
          trustAdd(2);
        }
        // having been warned, it withdraws once you aren't looking
        return !(verified && a.t > 30 && !inView(a.root.position));
      }
      revealT += dt;
      return revealT < 0.9;
    },
  };
  return true;
}

// ---------------------------------------------------------------- Remnant
function startRemnant(): boolean {
  // a stretch of your own path from minutes ago (or from the last cycle)
  // that passes near you now but isn't on screen
  const prev = previousCycle();
  let route: [number, number][] | null = null;
  const near = (x: number, z: number) => Math.hypot(x - player.pos.x, z - player.pos.z);
  if (prev && prev.length > 30) {
    const i = prev.findIndex(([x, z]) => near(x, z) > 12 && near(x, z) < 30);
    if (i >= 0) route = prev.slice(i, i + 60);
  }
  if (!route) {
    const now = path.length ? path[path.length - 1][3] : 0;
    const old = path.filter((c) => now - c[3] > 150);
    const i = old.findIndex((c) => near(c[0], c[1]) > 12 && near(c[0], c[1]) < 30);
    if (i >= 0) route = old.slice(i, i + 60).map((c) => [c[0], c[1]] as [number, number]);
  }
  if (!route || route.length < 16) return false;
  const start = new THREE.Vector3(route[0][0], 0, route[0][1]);
  start.y = ground(start.x, start.z);
  if (inView(start, 1.2)) return false;
  const person = remnantOf(buildPlayerModel(save.look ?? DEFAULT_LOOK) as Person);
  place(person.root, start);
  person.setBase("walk");
  const r = route;
  let k = 0;
  let touched = 0;
  active = {
    kind: "remnant",
    t: 0,
    root: person.root,
    person,
    step: (dt, a) => {
      if (touched) {
        touched += dt;
        a.root.scale.y = Math.max(0.01, 1 - touched * 3);
        a.root.scale.x = a.root.scale.z = 1 + touched * 2;
        return touched < 0.35;
      }
      // the recording runs at the speed it was made: a crumb every 0.25 s
      k += dt * 4;
      const i = Math.floor(k);
      if (i >= r.length - 1) return false;
      const f = k - i;
      const x = r[i][0] + (r[i + 1][0] - r[i][0]) * f;
      const z = r[i][1] + (r[i + 1][1] - r[i][1]) * f;
      const sp = Math.hypot(r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1]) * 4;
      if (sp > 0.05) a.root.rotation.y = Math.atan2(r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1]);
      person.setBase(sp < 0.3 ? "idle" : sp < 3 ? "walk" : sp < 5.5 ? "jog" : "sprint", 1, 0.3);
      a.root.position.set(x, ground(x, z), z);
      if (inView(a.root.position)) met("remnant");
      // walk into it and it comes apart
      if (flat(a.root.position, player.pos) < 0.9) {
        touched = 0.001;
        sfx.from(a.root.position, () => sfx.signal(0.06, 1.6));
      }
      return true;
    },
  };
  return true;
}

// ---------------------------------------------------------------- Unspoken
let hush: HTMLDivElement | null = null;
function meter(show: boolean, level = 0, near = 0) {
  if (!hush) {
    hush = document.createElement("div");
    hush.id = "hush";
    hush.innerHTML = `<span>NOISE</span><i><b></b></i>`;
    document.body.appendChild(hush);
  }
  hush.classList.toggle("show", show);
  hush.classList.toggle("danger", near > 0);
  (hush.querySelector("b") as HTMLElement).style.width = `${Math.round(Math.min(1, level) * 100)}%`;
}
let heard = 0; // how much noise has built up toward waking it
function startUnspoken(): boolean {
  const p = offscreen(20 + Math.random() * 6, 1);
  if (!p) return false;
  const person = buildUnspoken();
  place(person.root, p);
  face(person.root, player.pos);
  person.setBase("walk", 0.7);
  const first = firstTime("unspoken");
  const target = player.pos.clone();
  let still = 0;
  let blinkT = 3;
  let struck = false;
  sfx.from(p, () => sfx.rasp());
  if (first) toast("Something hunts by sound. Stand still, or crouch, and keep quiet.", 6000);
  active = {
    kind: "unspoken",
    t: 0,
    root: person.root,
    person,
    step: (dt, a) => {
      const n = quiet();
      const d = flat(a.root.position, player.pos);
      meter(true, n, d < 8 ? 1 : 0);
      // anything louder than a careful walk tells it where you are
      if (n > 0.3) target.copy(player.pos);
      still = n < 0.12 ? still + dt : 0;
      // quiet long enough: it loses you, settles, and goes
      if (still > 4.5 && a.t > 3) {
        met("unspoken");
        return false;
      }
      const to = new THREE.Vector3().subVectors(target, a.root.position).setY(0);
      const td = to.length();
      if (td > 0.6) {
        to.normalize();
        const sp = n > 0.3 ? 2.6 : 1.4;
        a.root.position.x += to.x * sp * dt;
        a.root.position.z += to.z * sp * dt;
        a.root.position.y = ground(a.root.position.x, a.root.position.z);
        face(a.root, target);
        person.setBase("walk", sp / 1.6, 0.3);
      } else person.setBase("idle", 0.5, 0.4);
      // and it closes the distance without walking it, when you aren't looking
      blinkT -= dt;
      if (blinkT <= 0 && td > 7 && !inView(a.root.position)) {
        blinkT = 3 + Math.random() * 2;
        a.root.position.addScaledVector(to, Math.min(5, td - 4));
        a.root.position.y = ground(a.root.position.x, a.root.position.z);
        sfx.from(a.root.position, () => sfx.signal(0.03, 0.3));
      }
      // on top of you and you're still making noise
      if (!struck && d < 1.7 && n > 0.2) {
        struck = true;
        if (!first) player.damage(30, a.root.position, { unblockable: true });
        sfx.sting();
        met("unspoken");
        return false;
      }
      return a.t < 70;
    },
    end: () => {
      meter(false);
      heard = 0;
    },
  };
  return true;
}

// ---------------------------------------------------------------- the director
function eligible(): Kind[] {
  const out: Kind[] = [];
  const r = regionAt(player.pos.x, player.pos.z)?.id;
  const busyPlace = r === "settlement" || r === "choir" || r === "warden";
  if (state.mode === "night") {
    out.push("observer");
    if (save.storyDone && night.n >= 2) out.push("unspoken");
    return out;
  }
  if (story.stage === "boss" || busyPlace) return out;
  if (stageIn("signs", "pylons") || stageIn("changed", "finale")) out.push("observer");
  if (stageIn("first", "pylons") && r !== "fallsite") out.push("mimic");
  if (stageIn("fire", "finale")) out.push("remnant");
  if (stageIn("changed", "finale")) out.push("unspoken");
  return out;
}
const START: Record<Kind, () => boolean> = { observer: startObserver, mimic: startMimic, remnant: startRemnant, unspoken: startUnspoken };

export const threats = {
  get active() {
    return active?.kind ?? null;
  },
  /** For testing: start one now, if it can be placed. */
  force(k: Kind) {
    if (active) finish();
    return START[k]();
  },
  stop() {
    finish();
    scares.stop();
  },
  /** For testing: one of the small scares, now. */
  scare: (k: Scare) => scares.start(k),
  scares,
  /** For testing: what is out there right now. */
  _root: () => active?.root ?? null,
  _phase: () => (active as { phase?: string } | null)?.phase ?? null,
  /** A loud moment (a shot, a slam, a thrown rattle): the Unspoken listens. */
  noise(r: number) {
    heard += r / 30;
  },
  onDeath() {
    keepForNextCycle();
    finish();
  },
  update(dt: number, running: boolean) {
    // the Remnant's tape: always recording while you play
    if (running && state.exited) {
      crumbT -= dt;
      if (crumbT <= 0) {
        crumbT = 0.25;
        const t = state.elapsed;
        path.push([player.pos.x, player.pos.z, player.yaw, t]);
        while (path.length && t - path[0][3] > KEEP) path.shift();
      }
      watchPlayer(dt);
    }
    scares.update(running ? dt : 0);
    if (scares.busy && (!running || cine.active || state.mode === "title")) scares.stop();
    if (active) {
      // a cutscene or a death ends whatever was happening
      if (!running || cine.active || state.mode === "title") {
        finish();
        return;
      }
      active.t += dt;
      if (!active.step(dt, active)) finish();
      return;
    }
    if (!running || !state.exited || cine.active || voice.busy || player.danger || scares.busy) return;
    calm -= dt;
    const kinds = eligible();
    // the Unspoken isn't scheduled: noise brings it
    if (kinds.includes("unspoken")) {
      heard += quiet() * dt * 0.12;
      heard = Math.max(0, heard - dt * 0.01);
      if (heard >= 1 && calm < 40) {
        if (!startUnspoken()) heard = 0.7;
        return;
      }
    }
    if (calm > 0) return;
    watchT -= dt;
    if (watchT > 0) return;
    watchT = 2;
    // the small scares answer how you've been playing; they come first when
    // one fits, but a threat still gets its turn
    const small = state.mode === "story" && story.stage !== "boss" ? scares.eligible() : [];
    if (small.length && (Math.random() < 0.6 || !kinds.length)) {
      if (scares.start(small[0])) {
        calm = 50 + Math.random() * 40;
        return;
      }
    }
    const pool = kinds.filter((k) => k !== "unspoken");
    if (!pool.length) return;
    const k = pool[Math.floor(Math.random() * pool.length)];
    if (!START[k]()) calm = 8; // nowhere good right now; look again soon
  },
};
