// The blueprint's six Omens for the Long Night. Each has a tell you can see
// or hear, one clear rule, and a way back:
//
//   FALSE DAWN       the sky lightens after the last wave... and it isn't
//                    morning. Tell: the moons are still up and Rhea says so.
//                    Rule: one more, smaller wave. Way back: hold the fire;
//                    real dawn pays extra.
//   DEAD FREQUENCY   Rhea's channel dies when the storm hits: no warnings.
//                    Way back: retune the radio at the fire.
//   THE DOUBLE       your own Remnant walks your last route during dusk.
//                    Harmless; it shows the way you went last time.
//   ASHFALL          ash fog: you can't see far. Way back: a column of
//                    firelight over the camp you can always walk toward.
//   BORROWED VOICE   a voice you know calls from the wrong direction. Walk to
//                    it and the Hollow that borrowed it are waiting.
//   COLD FIRE        the fire burns pale and eats fuel fast. Way back: open
//                    two caches (dry kindling) and it catches properly.
//
// Everything here is local to each player except the fire drain and the
// false dawn's extra wave, which the host decides (night.ts).
import * as THREE from "three";
import { enemies, type Interact, player, say, sfx, toast, voice, world } from "./ctx";
import { caption, side } from "./scares";
import * as S from "./script";
import type { Line } from "./script";
import { threats } from "./threats";
import { CAMP, heightAt } from "./world";

const st = {
  id: "",
  falseDone: false,
  falseT: -1,
  deadAir: false,
  coldFuel: 0, // caches opened tonight while the fire is cold
  coldFixed: false,
  borrowT: 0,
  borrowed: 0,
  lure: null as THREE.Vector3 | null,
  doubleT: -1,
};
let pillar: THREE.Mesh | null = null;
let fireColor: THREE.Color | null = null;

const is = (id: string) => st.id === id;

/** A night begins (dusk). */
export function omenStart(o: S.Omen) {
  omenEnd();
  st.id = o.id;
  st.falseDone = false;
  st.falseT = -1;
  st.deadAir = false;
  st.coldFuel = 0;
  st.coldFixed = false;
  st.borrowT = 18 + Math.random() * 10;
  st.borrowed = 0;
  st.lure = null;
  st.doubleT = is("double") ? 12 : -1;
  if (is("ashfall")) {
    world.setMood("fog", 0.042);
    // the way home: firelight standing up out of the ash, seen from anywhere
    const g = new THREE.CylinderGeometry(0.6, 1.6, 60, 12, 1, true);
    const m = new THREE.MeshBasicMaterial({ color: 0xff9a4a, transparent: true, opacity: 0.22, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    pillar = new THREE.Mesh(g, m);
    pillar.position.set(CAMP.x, heightAt(CAMP.x, CAMP.z) + 30, CAMP.z);
    world.scene.add(pillar);
  }
  if (is("cold")) {
    const l = world.campfire.light;
    fireColor = l.color.clone();
    l.color.set(0x9fd6ff);
    setTimeout(() => say(S.OMEN_LINES.cold), 5200);
  }
}

/** The storm hits. */
export function omenStorm() {
  if (is("deadfreq")) {
    st.deadAir = true;
    voice.interrupt();
    caption("Rhea's channel: dead air", 5);
    toast("Rhea's gone quiet. Retune the radio at the fire.", 4200);
    sfx.signal(0.04, 1.6);
  }
}

/** The night is over (dawn, a reset, or leaving). */
export function omenEnd() {
  if (pillar) {
    world.scene.remove(pillar);
    pillar.geometry.dispose();
    (pillar.material as THREE.Material).dispose();
    pillar = null;
  }
  if (fireColor) {
    world.campfire.light.color.copy(fireColor);
    fireColor = null;
  }
  st.deadAir = false;
  st.lure = null;
}

/** Rhea can't be heard while the frequency is dead. */
export function omenFilter(lines: Line[]): Line[] {
  if (!st.deadAir) return lines;
  const kept = lines.filter((l) => l[0] !== "RHEA");
  if (kept.length < lines.length) caption("static where Rhea's voice should be", 2.5);
  return kept;
}

/** A cache was opened: kindling for a cold fire. */
export function omenCache() {
  if (!is("cold") || st.coldFixed) return;
  st.coldFuel++;
  if (st.coldFuel === 1) toast("Dry kindling. One more and the fire will take it.", 3200);
  if (st.coldFuel >= 2) {
    st.coldFixed = true;
    if (fireColor) world.campfire.light.color.copy(fireColor);
    fireColor = null;
    sfx.ignite();
    toast("The fire catches properly. Warm again.", 3600);
    void say(S.OMEN_LINES.coldFixed);
  }
}

/** Host: the last wave fell. True if the dawn is a false one (night.ts holds). */
export function omenWavesDone(): boolean {
  if (!is("falsedawn") || st.falseDone) return false;
  st.falseDone = true;
  st.falseT = 11;
  world.setMood("dawn");
  sfx.sting();
  toast("Dawn...?", 2600);
  setTimeout(() => say(S.OMEN_LINES.falseDawn), 3000);
  return true;
}

/** Host, each frame: fuel drain, and whether the false dawn ends now. */
export function omenHost(dt: number, phase: string): { requeue: boolean } {
  if (is("cold") && !st.coldFixed && phase === "storm") {
    const cf = world.campfire;
    cf.hp = Math.max(1, cf.hp - dt * 0.9);
  }
  if (st.falseT > 0) {
    st.falseT -= dt;
    if (st.falseT <= 0) {
      world.setMood("storm");
      sfx.roar();
      sfx.rumble();
      toast("It wasn't dawn. One more wave.", 3400);
      return { requeue: true };
    }
  }
  return { requeue: false };
}

/** True while a false dawn is holding the night open. */
export const omenHolding = () => st.falseT > 0;

/** Every player, each frame. */
export function omenUpdate(dt: number, phase: string) {
  if (pillar) pillar.rotation.y += dt * 0.2;
  // the Double: your own Remnant walks your last route
  if (st.doubleT > 0 && phase === "dusk") {
    st.doubleT -= dt;
    if (st.doubleT <= 0) {
      if (!threats.active && threats.force("remnant")) caption("your own footsteps, out in the trees", 4);
      else st.doubleT = 6;
    }
  }
  // Borrowed Voice: someone you trust, from the wrong side
  if (is("borrowed") && (phase === "dusk" || phase === "storm") && st.borrowed < 3) {
    if (!st.lure) {
      st.borrowT -= dt;
      if (st.borrowT <= 0 && !voice.busy) {
        st.borrowT = 24 + Math.random() * 14;
        const toCamp = Math.atan2(CAMP.x - player.pos.x, CAMP.z - player.pos.z);
        const a = toCamp + Math.PI + (Math.random() - 0.5) * 1.6; // away from the fire
        const r = 22 + Math.random() * 8;
        const x = player.pos.x + Math.sin(a) * r;
        const z = player.pos.z + Math.cos(a) * r;
        st.lure = new THREE.Vector3(x, heightAt(x, z), z);
        st.borrowed++;
        const line = S.BORROWED[Math.floor(Math.random() * S.BORROWED.length)];
        void voice.say(line);
        const at = st.lure;
        sfx.from(at, () => sfx.twig(0.3));
        caption(`a voice you know, ${side(at)}, away from the fire`, 4);
      }
    } else {
      const d = Math.hypot(player.pos.x - st.lure.x, player.pos.z - st.lure.z);
      if (d < 7) {
        // it was never them
        const p = st.lure;
        st.lure = null;
        for (let i = 0; i < 2; i++) enemies.spawn("hollow", new THREE.Vector3(p.x + (i - 0.5) * 3, 0, p.z + 1.5));
        sfx.alerted();
        caption("it wasn't them", 3);
      } else if (d > 60) st.lure = null;
    }
  }
}

/** Retune the radio at the fire (Dead Frequency). */
export function omenInteracts(): Interact[] {
  return [
    {
      pos: () => CAMP,
      r: 2.8,
      label: "Retune the radio",
      when: () => st.deadAir,
      run: () => {
        st.deadAir = false;
        sfx.signal(0.08, 0.9);
        caption("Rhea's channel: back", 3);
        void say(S.OMEN_LINES.retuned);
      },
    },
  ];
}

/** For testing. */
export const _omen = st;
