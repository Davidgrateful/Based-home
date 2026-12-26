// PATIENT ONE, in three phases.
//
//   I   THE COUNT      (full → two thirds)  what he always was: the cleaver,
//                      a slam every third swing behind a red ring.
//   II  THE GROUND OPENS (→ one third)      he kneels, the circle splits. Cyan
//                      cracks run out from the middle and flare in turn (watch
//                      which ones brighten, stand between them). He leaps at
//                      you from range, and throws the rift at you in threes.
//   III NOAH           (→ the end)          the rift closes round him like glass:
//                      your blows glance off. Three of the standing stones sing.
//                      Bring him to one: when he lands his slam beside it the
//                      stone breaks, the glass breaks with it, and he's down and
//                      open for a few seconds. When the last stone goes, so does
//                      the glass, for good.
//   IV  REE            (the last sliver)    he stops fighting. Nothing can bring
//                      him lower; he kneels in the middle while the rift fights
//                      for him (cyan rings fall where you stand, the cracks
//                      burst) and Rhea talks him down. Stay alive and get to
//                      him. Her old line ends it.
//
// A fall mid-fight is a checkpoint: the retry starts at the phase you reached.
//
// It drives the Warden from outside: enemies.ts only knows guard (damage
// taken), stunT (do nothing of your own) and lift (height off the ground).
import * as THREE from "three";
import { enemies, fx, hud, LOW, player, scene, setObjective, sfx, state, toast, voice, world } from "./ctx";
import type { Enemy } from "./enemies";
import { Person } from "./people";
import * as S from "./script";
import { ARENA, heightAt } from "./world";

const CRACKS = 6;
const CRACK_LEN = 19;
const LEAP_T = 1.15;
const LEAP_R = 6.2;
const STONE_R = 5.8;

type Stone = (typeof world.arenaStones)[number];

function ringMesh(color: number) {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(0.86, 1, 56),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  );
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  scene.add(m);
  return m;
}

class Boss {
  phase = 0;
  /** The furthest phase reached: where a retry starts. Cleared when he falls. */
  best = 1;
  /** Set by the story: called when phase IV ends (he's done). */
  onReached?: () => void;
  // phase IV
  private reachT = 0;
  private blade: THREE.Object3D | null = null;
  private talked = false;
  private strikeCd = 0;
  private strikes: { ring: THREE.Mesh; at: THREE.Vector3; t: number }[] = [];
  private b: Enemy | null = null;
  private base = { speed: 0, windup: 0 };
  // transitions
  private kneel = 0;
  // the leap
  private leapCd = 0;
  private leapT = -1;
  private leapFrom = new THREE.Vector3();
  private leapTo = new THREE.Vector3();
  private leapRing = ringMesh(0xff2a3a);
  // the volley
  private volleyCd = 0;
  // the cracks
  private cracks: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; a: number; hot: boolean }[] = [];
  private crackK = 0;
  private pulseT = 0;
  private pulseHit = false;
  // the glass and the stones
  private shield: THREE.Mesh;
  private shieldMat: THREE.MeshBasicMaterial;
  private shellMat: THREE.MeshBasicMaterial;
  private shieldOn = false;
  private shieldFlash = 0;
  private openT = 0;
  private singing: Stone[] = [];
  private broken: { s: Stone; t: number }[] = [];
  private singMat = new THREE.MeshStandardMaterial({ color: 0x5a6a70, emissive: 0x58d8e8, emissiveIntensity: 0.9, roughness: 0.8 });
  private lastHp = 0;
  private toldGlance = false;

  constructor() {
    this.shieldMat = new THREE.MeshBasicMaterial({ color: 0x8fe8f0, transparent: true, opacity: 0, wireframe: true, depthWrite: false, blending: THREE.AdditiveBlending });
    // glass: a faint faceted shell, with its edges catching the light
    this.shield = new THREE.Mesh(new THREE.IcosahedronGeometry(1, LOW ? 1 : 2), this.shieldMat);
    this.shellMat = new THREE.MeshBasicMaterial({ color: 0x5fc8d8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.shield.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.99, 1), this.shellMat));
    this.shield.visible = false;
    scene.add(this.shield);
    const mat = () => new THREE.MeshBasicMaterial({ color: 0x7fe0ea, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 0; i < CRACKS; i++) {
      const a = (i / CRACKS) * Math.PI * 2 + 0.3;
      const m = mat();
      // a jagged seam: a few short slabs end to end, each kinked a little
      const g = new THREE.Group();
      const segs = 5;
      for (let k = 0; k < segs; k++) {
        const len = CRACK_LEN / segs;
        const r0 = 2.2 + k * len;
        const kink = (Math.sin(i * 7.1 + k * 3.3) * 0.5) * 0.9;
        const x = ARENA.x + Math.sin(a) * (r0 + len / 2) + Math.cos(a) * kink;
        const z = ARENA.z + Math.cos(a) * (r0 + len / 2) - Math.sin(a) * kink;
        const s = new THREE.Mesh(new THREE.PlaneGeometry(0.55 - k * 0.06, len * 1.05), m);
        s.rotation.x = -Math.PI / 2;
        s.rotation.z = a + Math.sin(i + k) * 0.12;
        s.position.set(x, heightAt(x, z) + 0.06, z);
        g.add(s);
      }
      g.visible = false;
      scene.add(g);
      this.cracks.push({ mesh: g as unknown as THREE.Mesh, mat: m, a, hot: false });
    }
  }

  /** The Warden has stepped into the circle. */
  start(b: Enemy) {
    this.end();
    this.b = b;
    this.phase = 1;
    this.base = { speed: b.speed, windup: b.windup };
    this.lastHp = b.hp;
    this.leapCd = 6;
    this.volleyCd = 5;
    this.toldGlance = false;
    this.broken = [];
    this.crackK = 0;
    this.pulseT = 0;
    hud.bossName.textContent = "THE WARDEN · PATIENT ONE";
    // the stones stand again (a retry after a fall)
    for (const s of world.arenaStones) {
      s.mesh.rotation.x = 0;
      s.mesh.position.y = heightAt(s.x, s.z) + s.h / 2 - 0.3;
      s.mesh.material = s.mat;
      s.mesh.visible = true;
      if (!world.colliders.includes(s.c)) world.colliders.push(s.c);
    }
    const st = world.arenaStones;
    this.singing = st.length >= 9 ? [st[1], st[Math.floor(st.length / 2)], st[st.length - 2]] : st.slice(0, 3);
    // the retry starts where you fell
    b.floor = b.maxHp * 0.05;
    if (this.best >= 2) {
      b.hp = b.maxHp * (this.best === 2 ? 0.64 : this.best === 3 ? 0.31 : 0.05);
      this.lastHp = b.hp;
      if (this.best === 4) {
        // the stones he broke stay broken
        for (const s of this.singing) this.broken.push({ s, t: 1 });
        for (const s of this.singing) {
          const i = world.colliders.indexOf(s.c);
          if (i >= 0) world.colliders.splice(i, 1);
          s.mesh.rotation.x = 1.35;
        }
        this.toReach(b);
      } else this.toPhase(this.best as 2 | 3);
    }
  }

  /** He fell: the next fight (a new cycle) starts from the beginning. */
  defeated() {
    this.best = 1;
  }

  // ---------------------------------------------------------------- IV
  private toReach(b: Enemy) {
    this.phase = 4;
    this.best = 4;
    this.reachT = 0;
    this.talked = false;
    this.strikeCd = 2.5;
    this.shieldOn = false;
    this.openT = 0;
    this.leapT = -1;
    this.leapRing.visible = false;
    hud.bossBar.classList.remove("shielded", "open");
    hud.bossBar.classList.add("reach");
    hud.bossName.textContent = "NOAH";
    // the glass is gone, and the ones he called drop where they stand
    this.shield.visible = false;
    this.shieldMat.opacity = this.shellMat.opacity = 0;
    for (const e of enemies.list) if (e !== b && e.alive) enemies.finish(e);
    b.guard = 0;
    b.lift = 0;
    b.stunT = 999;
    b.state = "recover";
    b.timer = 999;
    if (b.ring) (b.ring.material as THREE.MeshBasicMaterial).opacity = 0;
    // he walks back into the middle of the circle and goes down on both knees
    b.pos.x += (ARENA.x - b.pos.x) * 0.5;
    b.pos.z += (ARENA.z - b.pos.z) * 0.5;
    b.pose = "kneel";
    // and lets go of the blade: it lies in the dirt beside him
    this.dropBlade(b);
    sfx.from(b.pos, () => sfx.roar());
    sfx.rumble();
    player.shake = 0.8;
    world.setMood("storm", undefined, 0.35);
    toast("He's stopped fighting. The rift hasn't. Stay alive, and get to him.", 4800);
    setObjective("IV · REE", "Stay alive. Get to him.");
    voice.interrupt();
    void voice.say(S.WARDEN_REACH).then(() => (this.talked = true));
  }

  private dropBlade(b: Enemy) {
    const w = b.model.weapon;
    if (!w.children.length || this.blade) return;
    const g = new THREE.Group();
    for (const c of w.children) g.add(c.clone());
    w.visible = false;
    const a = b.yaw + 0.9;
    const x = b.pos.x + Math.sin(a) * 1.6, z = b.pos.z + Math.cos(a) * 1.6;
    g.position.set(x, heightAt(x, z) + 0.06, z);
    g.rotation.set(Math.PI / 2, 0, b.yaw + 0.4);
    g.scale.setScalar(b.scale);
    scene.add(g);
    this.blade = g;
    sfx.from(g.position, () => sfx.slam());
  }

  private updateReach(dt: number, b: Enemy) {
    this.reachT += dt;
    b.stunT = 999;
    b.guard = 0;
    // the rift strikes where you stand: a cyan ring, a beat, then it bursts
    this.strikeCd -= dt;
    if (this.strikeCd <= 0) {
      this.strikeCd = Math.max(0.9, 1.8 - this.reachT * 0.02);
      const a = Math.random() * Math.PI * 2;
      const off = Math.random() < 0.6 ? Math.random() * 1.2 : 1.5 + Math.random() * 2.5;
      const at = new THREE.Vector3(player.pos.x + Math.sin(a) * off, 0, player.pos.z + Math.cos(a) * off);
      at.y = heightAt(at.x, at.z) + 0.07;
      let s = this.strikes.find((x) => x.t < 0);
      if (!s) {
        s = { ring: ringMesh(0x6fe6f2), at: new THREE.Vector3(), t: -1 };
        this.strikes.push(s);
      }
      s.at.copy(at);
      s.t = 0;
      s.ring.position.copy(at);
      s.ring.scale.setScalar(2.3);
      s.ring.visible = true;
      sfx.from(at, () => sfx.signal(0.05, 0.6));
    }
    const WARN = 1.15;
    for (const s of this.strikes) {
      if (s.t < 0) continue;
      s.t += dt;
      const m = s.ring.material as THREE.MeshBasicMaterial;
      m.opacity = Math.min(0.9, 0.2 + (s.t / WARN) * 0.7);
      s.ring.scale.setScalar(2.3 * (1 - 0.15 * Math.min(1, s.t / WARN)));
      if (s.t >= WARN) {
        fx.sparks(s.at.clone().setY(s.at.y + 0.2), 16, 9);
        sfx.from(s.at, () => sfx.slam());
        const d = Math.hypot(player.pos.x - s.at.x, player.pos.z - s.at.z);
        if (d < 2.1 && !player.airborne && player.invuln <= 0) {
          player.damage(12, s.at, { unblockable: true }); // a shockwave through the ground
          enemies.onHitPlayer?.();
        }
        player.shake = Math.max(player.shake, 0.25);
        s.t = -1;
        s.ring.visible = false;
        m.opacity = 0;
      }
    }
    this.fadeCracks(dt, 1);
    this.pulseCracks(dt);
    // you reached him, and she's said what she had to (or it's gone on long enough)
    const d = Math.hypot(player.pos.x - b.pos.x, player.pos.z - b.pos.z);
    if (d < 3.2) setObjective("IV · REE", "Stay with him.");
    if ((d < 3.2 && (this.talked || this.reachT > 28)) || this.reachT > 60) {
      for (const s of this.strikes) {
        s.t = -1;
        s.ring.visible = false;
      }
      hud.bossBar.classList.remove("reach");
      this.best = 1;
      b.stunT = 0;
      // he goes over slowly, and you go down beside him
      state.slowMo = 0.5;
      setTimeout(() => (state.slowMo = 1), 1800);
      enemies.finish(b, 0.5);
      if (player.model instanceof Person && d < 4.5) void player.model.play("kneel", 0.8);
      this.onReached?.();
    }
  }

  /** The fight is over (he fell, you fell, or the story moved on). */
  end() {
    if (this.b) {
      this.b.guard = 1;
      this.b.stunT = 0;
      this.b.lift = 0;
    }
    this.b = null;
    this.phase = 0;
    if (this.blade) {
      scene.remove(this.blade);
      this.blade = null;
    }
    this.leapT = -1;
    this.leapRing.visible = false;
    this.shieldOn = false;
    this.openT = 0;
    this.kneel = 0;
    for (const s of this.strikes) {
      s.t = -1;
      s.ring.visible = false;
    }
    hud.bossBar.classList.remove("shielded", "open", "reach");
    for (const s of this.singing) if (!this.broken.some((x) => x.s === s)) s.mesh.material = s.mat;
  }

  private toPhase(n: 2 | 3) {
    const b = this.b!;
    this.phase = n;
    this.best = Math.max(this.best, n);
    this.leapT = -1;
    this.leapRing.visible = false;
    b.lift = 0;
    if (b.ring) (b.ring.material as THREE.MeshBasicMaterial).opacity = 0;
    // he goes down on one knee, and the circle answers
    this.kneel = 2.6;
    b.pose = "kneel";
    b.stunT = 2.6;
    b.state = "recover";
    b.timer = 2.6;
    b.guard = 0;
    sfx.from(b.pos, () => sfx.roar());
    sfx.rumble();
    player.shake = 0.9;
    fx.sparks(b.pos.clone().add(new THREE.Vector3(0, 0.4, 0)), 40, 12);
    if (n === 2) {
      b.speed = this.base.speed * 1.15;
      b.windup = this.base.windup * 0.85;
      toast("The circle is splitting. Stay off the cracks when they flare.", 4200);
      setObjective("IV · PATIENT ONE", "Stay off the cracks when they flare.");
      this.leapCd = 4;
      this.volleyCd = 3;
    } else {
      b.speed = this.base.speed * 1.25;
      b.windup = this.base.windup * 0.8;
      hud.bossName.textContent = "NOAH VANCE · PATIENT ONE";
      for (const s of this.singing) s.mesh.material = this.singMat;
      sfx.charge();
      toast("The rift closes round him. Three of the stones are singing.", 4400);
      setObjective("IV · NOAH", "Lure his slam into a singing stone.");
      this.leapCd = 3.5;
    }
  }

  update(dt: number, b: Enemy | null) {
    if (!b || !b.alive) {
      if (this.b) this.end();
      this.fadeCracks(dt, 0);
      this.updateBroken(dt);
      this.shield.visible = false;
      return;
    }
    if (this.b !== b) this.start(b);
    const f = b.hp / b.maxHp;
    if (this.phase === 1 && f < 0.66) this.toPhase(2);
    else if (this.phase === 2 && f < 0.33) this.toPhase(3);
    else if (this.phase === 3 && f <= 0.051 && this.kneel <= 0) this.toReach(b);
    if (this.phase === 4) {
      this.updateReach(dt, b);
      this.updateBroken(dt);
      return;
    }

    // out of the kneel: the phase's guard takes over
    if (this.kneel > 0) {
      this.kneel -= dt;
      if (this.kneel <= 0) {
        b.pose = null;
        if (this.phase === 3) this.raiseShield();
        else b.guard = 1;
      }
    }

    const dist = Math.hypot(player.pos.x - b.pos.x, player.pos.z - b.pos.z);
    const free = this.kneel <= 0 && this.leapT < 0 && b.stunT <= 0 && b.state === "chase";

    // the leap (II and III): from range, onto where you stand
    if (this.phase >= 2) {
      this.leapCd -= dt;
      if (free && this.leapCd <= 0 && dist > 6.5) this.startLeap(b);
    }
    if (this.leapT >= 0) this.updateLeap(dt, b);

    // the volley (II only: in III he wants you close)
    if (this.phase === 2) {
      this.volleyCd -= dt;
      if (free && this.volleyCd <= 0 && dist > 7 && dist < 24) {
        this.volleyCd = 5.5 + Math.random() * 2;
        const to = new THREE.Vector3(player.pos.x, player.pos.y + 1.1, player.pos.z);
        const side = new THREE.Vector3(-(to.z - b.pos.z), 0, to.x - b.pos.x).normalize();
        for (const k of [-1, 0, 1]) enemies.boltAt(b, to.clone().addScaledVector(side, k * 3.2), b.dmg * 0.45);
        b.stunT = 0.5;
        b.state = "windup";
      }
    }

    // the cracks
    this.fadeCracks(dt, this.phase >= 2 ? 1 : 0);
    if (this.phase >= 2 && this.kneel <= 0) this.pulseCracks(dt);

    // the glass
    if (this.shieldOn || this.shieldMat.opacity > 0.01) {
      this.shield.visible = true;
      this.shield.position.set(b.pos.x, b.pos.y + 1.15 * b.scale, b.pos.z);
      this.shield.scale.setScalar(1.25 * b.scale);
      this.shield.rotation.y += dt * 0.4;
      this.shieldFlash = Math.max(0, this.shieldFlash - dt * 3);
      const want = this.shieldOn ? 0.16 + this.shieldFlash * 0.6 + Math.sin(performance.now() / 180) * 0.03 : 0;
      this.shieldMat.opacity += (want - this.shieldMat.opacity) * Math.min(1, dt * 8);
      this.shellMat.opacity = this.shieldMat.opacity * 0.45;
    } else this.shield.visible = false;
    if (b.hp < this.lastHp && this.shieldOn) {
      this.shieldFlash = 1;
      fx.sparks(this.shield.position.clone(), 6, 4);
      if (!this.toldGlance) {
        this.toldGlance = true;
        toast("It glances off. Bring him to a singing stone.", 3200);
      }
    }
    this.lastHp = b.hp;

    // open: the glass broke with the stone
    if (this.openT > 0) {
      this.openT -= dt;
      if (this.openT <= 0) {
        hud.bossBar.classList.remove("open");
        if (this.singing.some((s) => !this.isBroken(s))) this.raiseShield();
        else {
          b.guard = 1;
          toast("The last stone is gone. So is his glass.", 3000);
          setObjective("IV · NOAH", "Finish it.");
        }
      }
    }
    this.updateBroken(dt);
  }

  private raiseShield() {
    if (!this.b) return;
    if (!this.singing.some((s) => !this.isBroken(s))) {
      this.b.guard = 1;
      return;
    }
    this.shieldOn = true;
    this.b.guard = 0.12;
    hud.bossBar.classList.add("shielded");
  }

  private isBroken(s: Stone) {
    return this.broken.some((x) => x.s === s);
  }

  private startLeap(b: Enemy) {
    this.leapCd = this.phase === 3 ? 4.2 + Math.random() * 1.5 : 6.5 + Math.random() * 2;
    this.leapT = 0;
    this.leapFrom.copy(b.pos);
    // where you are, kept inside the circle
    const dx = player.pos.x - ARENA.x;
    const dz = player.pos.z - ARENA.z;
    const r = Math.hypot(dx, dz);
    const k = r > 22.5 ? 22.5 / r : 1;
    this.leapTo.set(ARENA.x + dx * k, 0, ARENA.z + dz * k);
    this.leapTo.y = heightAt(this.leapTo.x, this.leapTo.z);
    b.stunT = LEAP_T + 0.2;
    b.state = "windup";
    b.yaw = Math.atan2(this.leapTo.x - b.pos.x, this.leapTo.z - b.pos.z);
    sfx.from(b.pos, () => sfx.roar());
    this.leapRing.visible = true;
  }

  private updateLeap(dt: number, b: Enemy) {
    this.leapT += dt;
    const k = Math.min(1, this.leapT / LEAP_T);
    // a crouch, then up and over
    const e = k < 0.18 ? 0 : (k - 0.18) / 0.82;
    const s = e * e * (3 - 2 * e);
    b.pos.x = this.leapFrom.x + (this.leapTo.x - this.leapFrom.x) * s;
    b.pos.z = this.leapFrom.z + (this.leapTo.z - this.leapFrom.z) * s;
    b.lift = Math.sin(Math.PI * e) * 7;
    b.stunT = Math.max(b.stunT, 0.1);
    const ring = this.leapRing;
    ring.position.set(this.leapTo.x, this.leapTo.y + 0.12, this.leapTo.z);
    ring.scale.setScalar(LEAP_R * (0.25 + 0.75 * k));
    (ring.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.6 * k;
    if (k >= 1) {
      this.leapT = -1;
      b.lift = 0;
      ring.visible = false;
      (ring.material as THREE.MeshBasicMaterial).opacity = 0;
      // the landing
      const pd = Math.hypot(player.pos.x - b.pos.x, player.pos.z - b.pos.z);
      if (pd < LEAP_R && !player.airborne && player.invuln <= 0) {
        player.damage(b.dmg * 1.1, b.pos, { unblockable: true }); // all of it, landing on you
        enemies.onHitPlayer?.();
      }
      enemies.onSlam?.(b);
      b.state = "recover";
      b.timer = 1.1;
      b.stunT = 1.0;
    }
  }

  /** A slam landed at the Warden's feet (the ringed slam or the leap). */
  slam(b: Enemy) {
    if (b !== this.b || this.phase !== 3) return;
    for (const s of this.singing) {
      if (this.isBroken(s)) continue;
      if (Math.hypot(s.x - b.pos.x, s.z - b.pos.z) > STONE_R) continue;
      this.breakStone(s, b);
      return;
    }
  }

  private breakStone(s: Stone, b: Enemy) {
    this.broken.push({ s, t: 0 });
    const i = world.colliders.indexOf(s.c);
    if (i >= 0) world.colliders.splice(i, 1);
    s.mesh.material = s.mat;
    fx.sparks(new THREE.Vector3(s.x, heightAt(s.x, s.z) + s.h * 0.6, s.z), 50, 14);
    sfx.from(s.mesh.position, () => sfx.slam());
    sfx.sting();
    player.shake = 1;
    // the glass goes with it, and he goes down
    this.shieldOn = false;
    this.shieldFlash = 1;
    fx.sparks(this.shield.position.clone(), 30, 10);
    hud.bossBar.classList.remove("shielded");
    hud.bossBar.classList.add("open");
    b.guard = 1.6;
    b.stunT = 4;
    b.state = "recover";
    b.timer = 4;
    this.openT = 6;
    const left = this.singing.filter((x) => !this.isBroken(x)).length;
    toast(left ? `The stone breaks, and so does the glass. He's open! (${left} left)` : "The last stone breaks. He's open!", 3200);
  }

  private updateBroken(dt: number) {
    for (const x of this.broken) {
      if (x.t >= 1) continue;
      x.t = Math.min(1, x.t + dt * 1.2);
      const k = x.t * x.t;
      x.s.mesh.rotation.x = k * 1.35;
      x.s.mesh.position.y = heightAt(x.s.x, x.s.z) + x.s.h / 2 - 0.3 - k * (x.s.h * 0.4);
    }
  }

  private fadeCracks(dt: number, want: number) {
    this.crackK += (want - this.crackK) * Math.min(1, dt * 0.8);
    for (const c of this.cracks) {
      c.mesh.visible = this.crackK > 0.01;
      if (!c.hot) c.mat.opacity = 0.22 * this.crackK;
    }
  }

  private pulseCracks(dt: number) {
    // every few seconds: some cracks brighten for a second, then burst
    const PERIOD = this.phase === 4 ? 6.5 : this.phase === 3 ? 5.5 : 4.5;
    const WARN = 1.1;
    this.pulseT += dt;
    if (this.pulseT >= PERIOD) {
      this.pulseT = 0;
      this.pulseHit = false;
      const n = this.phase >= 3 ? 2 : 3;
      const order = this.cracks.map((_, i) => i).sort(() => Math.random() - 0.5);
      this.cracks.forEach((c, i) => (c.hot = order.indexOf(i) < n));
    }
    const warnStart = PERIOD - WARN;
    for (const c of this.cracks) {
      if (!c.hot) continue;
      if (this.pulseT < warnStart) c.mat.opacity = 0.22;
      else {
        const k = (this.pulseT - warnStart) / WARN;
        c.mat.opacity = 0.3 + 0.6 * k + Math.sin(this.pulseT * 40) * 0.08;
      }
    }
    // the burst
    if (this.pulseT >= PERIOD - 0.05 && !this.pulseHit) {
      this.pulseHit = true;
      for (const c of this.cracks) {
        if (!c.hot) continue;
        c.mat.opacity = 1;
        for (let k = 0; k < 4; k++) {
          const r = 4 + k * 4.5;
          const x = ARENA.x + Math.sin(c.a) * r;
          const z = ARENA.z + Math.cos(c.a) * r;
          fx.sparks(new THREE.Vector3(x, heightAt(x, z) + 0.2, z), 8, 7);
        }
        if (this.onCrack(c.a)) {
          player.damage(13, player.pos.clone().add(new THREE.Vector3(Math.cos(c.a), 0, -Math.sin(c.a))), { unblockable: true });
          enemies.onHitPlayer?.();
        }
        c.hot = false;
      }
      sfx.rumble();
      player.shake = Math.max(player.shake, 0.35);
    }
  }

  /** Is the player standing on the crack that runs out along angle a? */
  private onCrack(a: number) {
    if (player.airborne || player.invuln > 0) return false;
    const dx = player.pos.x - ARENA.x;
    const dz = player.pos.z - ARENA.z;
    const along = dx * Math.sin(a) + dz * Math.cos(a);
    const across = Math.abs(dx * Math.cos(a) - dz * Math.sin(a));
    return along > 1.8 && along < 2.2 + CRACK_LEN + 0.5 && across < 1.25;
  }
}

export const boss = new Boss();
