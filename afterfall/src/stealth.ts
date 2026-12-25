// Stealth. Between the story's set pieces, small groups of Hollow drift through
// the woods not knowing you're there. Crouch (Z) to move slow and quiet, keep to
// the bushes, and they may never look up. Doubt shows over their heads as a
// mark that fills; full and they come, calling the others near them. Get behind
// one that hasn't noticed and you can take it without a sound.

import * as THREE from "three";
import { camera, enemies, player, sfx, state, world, type Interact } from "./ctx";
import { ARENA, CAMP, SETTLEMENT, SHED, STATION } from "./world";
import type { Enemy } from "./enemies";
import { rumble } from "./controls";
import { Person } from "./people";

/** Story stages that are open country between set pieces. */
const ROAMING = new Set(["pylons", "changed", "village", "road", "watch", "basin"]);
/** Nowhere near the places people live or the fights the story stages. */
const CLEAR: [THREE.Vector3 | { x: number; z: number }, number][] = [
  [CAMP, 34],
  [SETTLEMENT, 46],
  [STATION, 30],
  [ARENA, 48],
  [SHED, 20],
];

export class Stealth {
  private cd = 25;
  private groups: Enemy[][] = [];
  private marks: HTMLElement[] = [];
  private v = new THREE.Vector3();
  /** Story stage, set by the game. */
  stage = "";
  /** Quiet kills, for the record. */
  takedowns = 0;

  private clearAt(x: number, z: number) {
    return CLEAR.every(([p, r]) => Math.hypot(p.x - x, p.z - z) > r);
  }

  /** A group of two or three, out in the trees some way ahead of you. */
  spawnGroup(at?: { x: number; z: number }) {
    let x = 0;
    let z = 0;
    let ok = !!at;
    if (at) ({ x, z } = at);
    for (let i = 0; i < 16 && !ok; i++) {
      const a = player.yaw + (Math.random() - 0.5) * 2.2;
      const r = 32 + Math.random() * 16;
      x = player.pos.x + Math.sin(a) * r;
      z = player.pos.z + Math.cos(a) * r;
      ok = this.clearAt(x, z) && !world.colliders.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + 1.5);
    }
    if (!ok) return null;
    // they walk in pairs (the bible): now and then the second is a runner
    const n = 2;
    const g: Enemy[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const e = enemies.spawn(i === 1 && Math.random() < 0.3 ? "runner" : "hollow", new THREE.Vector3(x + Math.sin(a) * 2.2, 0, z + Math.cos(a) * 2.2), { rise: false, unaware: true });
      e.yaw = Math.random() * Math.PI * 2;
      e.wanderYaw = e.yaw;
      g.push(e);
    }
    this.groups.push(g);
    return g;
  }

  update(dt: number) {
    // patrols come and go only in open country, and never into a fight
    const roaming = state.mode === "story" && ROAMING.has(this.stage);
    for (const g of this.groups) {
      for (const e of g) {
        if (!e.alive || !e.unaware) continue;
        // far behind you and still unaware: it walks off
        if (Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z) > 95) {
          e.model.root.visible = false;
          e.hp = 0;
          e.state = "dead";
          e.deadFor = 99;
        }
      }
    }
    for (const e of enemies.list) e.alertT += dt;
    // (a cleared field takes its patrols with it)
    this.groups = this.groups.filter((g) => g.some((e) => e.alive && enemies.list.includes(e)));
    if (roaming) {
      this.cd -= dt;
      const fighting = enemies.aliveCount > 0;
      if (this.cd <= 0 && !fighting && this.groups.length < 2 && this.clearAt(player.pos.x, player.pos.z)) {
        this.cd = 70 + Math.random() * 50;
        this.spawnGroup();
      }
    }
    this.paintMarks();
  }

  /** Doubt over their heads: a mark that fills, amber, then red when they come. */
  private paintMarks() {
    const show = enemies.list.filter((e) => e.alive && e.model.root.visible && (e.unaware ? e.suspicion > 0.04 : e.alertT < 1.4));
    while (this.marks.length < show.length) {
      const m = document.createElement("div");
      m.className = "sus";
      m.innerHTML = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" class="sus-bg"/><circle cx="12" cy="12" r="10" class="sus-fill" pathLength="100"/><text x="12" y="16.5">?</text></svg>`;
      document.body.appendChild(m);
      this.marks.push(m);
    }
    this.marks.forEach((m, i) => {
      const e = show[i];
      if (!e) {
        m.style.display = "none";
        return;
      }
      this.v.set(e.pos.x, e.pos.y + 2.25 * e.scale, e.pos.z).project(camera);
      if (this.v.z > 1) {
        m.style.display = "none";
        return;
      }
      m.style.display = "";
      m.style.transform = `translate(${((this.v.x + 1) / 2) * innerWidth}px, ${((1 - this.v.y) / 2) * innerHeight}px) translate(-50%, -50%)`;
      const alerted = !e.unaware;
      m.classList.toggle("alert", alerted);
      const fill = m.querySelector(".sus-fill") as SVGCircleElement;
      fill.style.strokeDashoffset = String(100 - Math.round((alerted ? 1 : e.suspicion) * 100));
      (m.querySelector("text") as SVGTextElement).textContent = alerted ? "!" : "?";
    });
  }

  /** The prompt and the act: behind an unaware one, E (or a swing) takes it. */
  interacts(): Interact[] {
    return [
      {
        pos: () => enemies.takedownTarget(player.pos)?.pos ?? player.pos,
        r: 2.2,
        label: "Takedown",
        when: () => !!enemies.takedownTarget(player.pos) && !player.airborne,
        run: () => this.takedown(),
      },
    ];
  }

  takedown() {
    const e = enemies.takedownTarget(player.pos);
    if (!e) return false;
    // step in close behind it, facing the same way
    player.facing = player.yaw = e.yaw;
    if (player.model instanceof Person) void player.model.play("attack", 1.5);
    enemies.takedown(e);
    sfx.from(e.pos, () => sfx.takedown());
    rumble(0.45, 140, [30, 50, 70]);
    state.hitStop = 0.12;
    this.takedowns++;
    return true;
  }

  clear() {
    this.groups = [];
    this.cd = 25;
  }
}

export const stealth = new Stealth();
