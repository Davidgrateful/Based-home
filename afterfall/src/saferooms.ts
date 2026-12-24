// Safe places. Four spots where the dark doesn't reach for a while: the fire
// at camp, the shed, the station, the settlement. Each has a notebook left on a
// crate. Write in it and where you are, what you're carrying and how you are
// is kept; "Continue" brings you back there, not to the start of the chapter.
// Near one, with nothing hunting you, a small tune plays.
import * as THREE from "three";
import { enemies, type Interact, player, sfx, state, toast } from "./ctx";
import { crafted } from "./inventory";
import { persist, save } from "./save";
import { supplies, type Res } from "./survival";
import { CAMP, heightAt, SETTLEMENT, SHED, STATION } from "./world";
import type { World } from "./world";

interface Room {
  id: string;
  name: string;
  x: number;
  z: number;
  /** which way the crate faces */
  rot: number;
}

const ROOMS: Room[] = [
  { id: "camp", name: "the camp", x: CAMP.x - 2.6, z: CAMP.z + 1.4, rot: 0.6 },
  { id: "shed", name: "the shed", x: SHED.x + 1.6, z: SHED.z - 1.2, rot: -0.3 },
  { id: "station", name: "the station", x: STATION.x + 3.5, z: STATION.z - 6.5, rot: 1.2 },
  { id: "settlement", name: "the settlement", x: SETTLEMENT.x + 6, z: SETTLEMENT.z - 3, rot: 2.1 },
];

interface Rest {
  at: string;
  ch: string;
  hp: number;
  med: number;
  sup: Record<Res, number>;
  made: { ration: number; rattle: number; snare?: number; firebomb?: number; smoke?: number };
  when: number;
}

const restOf = (): Rest | null => {
  try {
    return typeof save.flags.rest === "string" ? (JSON.parse(save.flags.rest) as Rest) : null;
  } catch {
    return null;
  }
};

/** A crate, a notebook open on it, a pencil. */
function crate(scene: THREE.Object3D, r: Room) {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x5b4632, roughness: 0.95 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.46), wood);
  box.position.y = 0.25;
  box.castShadow = box.receiveShadow = true;
  // slats
  for (const y of [0.12, 0.38]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.05, 0.48), new THREE.MeshStandardMaterial({ color: 0x4a3828, roughness: 1 }));
    s.position.y = y;
    g.add(s);
  }
  const paper = new THREE.MeshStandardMaterial({ color: 0xd8d0bc, roughness: 0.9 });
  const cover = new THREE.MeshStandardMaterial({ color: 0x2f3a33, roughness: 0.8 });
  const book = new THREE.Group();
  for (const side of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.012, 0.21), cover);
    c.position.set(side * 0.076, 0, 0);
    c.rotation.z = side * -0.06;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.012, 0.2), paper);
    p.position.set(side * 0.074, 0.01, 0);
    p.rotation.z = side * -0.06;
    book.add(c, p);
  }
  book.position.set(0.02, 0.515, 0);
  book.rotation.y = 0.2;
  const pencil = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 6), new THREE.MeshStandardMaterial({ color: 0xb08a2e }));
  pencil.rotation.set(0, 0.9, Math.PI / 2);
  pencil.position.set(0.2, 0.51, 0.08);
  g.add(box, book, pencil);
  g.position.set(r.x, heightAt(r.x, r.z), r.z);
  g.rotation.y = r.rot;
  scene.add(g);
}

export class SafeRooms {
  /** 0..1, how safe it is right where you stand (for the music) */
  safe = 0;
  private wroteAt = -99;

  build(world: World) {
    for (const r of ROOMS) {
      crate(world.scene, r);
      world.colliders.push({ x: r.x, z: r.z, r: 0.45, h: 0.5 });
    }
  }

  private threat(x: number, z: number) {
    return enemies.list.some((e) => e.alive && e.model.root.visible && e.kind !== "thing" && Math.hypot(e.pos.x - x, e.pos.z - z) < 22);
  }

  update() {
    let s = 0;
    if (state.mode === "story" && state.exited)
      for (const r of ROOMS) {
        const d = Math.hypot(player.pos.x - r.x, player.pos.z - r.z);
        if (d < 9) s = Math.max(s, 1 - Math.max(0, d - 5) / 4);
      }
    this.safe = s > 0 && this.threat(player.pos.x, player.pos.z) ? 0 : s;
  }

  interacts(chapter: string): Interact[] {
    return ROOMS.map((r) => ({
      pos: () => new THREE.Vector3(r.x, 0, r.z),
      r: 1.8,
      label: () => (this.threat(r.x, r.z) ? `Write it down <span class="dim">not with them this close</span>` : "Write it down <span class=\"dim\">save</span>"),
      when: () => state.mode === "story" && state.exited && !state.dead,
      run: () => this.write(r, chapter),
    }));
  }

  private write(r: Room, chapter: string) {
    if (this.threat(r.x, r.z)) {
      toast("Not now. Something's too close.", 1800);
      return;
    }
    const rest: Rest = {
      at: r.id,
      ch: chapter,
      hp: Math.round(player.hp),
      med: player.medkits,
      sup: { ...supplies },
      made: { ...crafted },
      when: Date.now(),
    };
    save.flags.rest = JSON.stringify(rest);
    persist();
    sfx.pickup();
    const again = state.elapsed - this.wroteAt < 30;
    this.wroteAt = state.elapsed;
    toast(again ? "Written down." : `You write down where you are: ${r.name}. What you have. That you're still here.`, 2800);
  }

  /** Coming back: if the last thing you wrote was in this chapter, wake there. */
  resume(chapter: string) {
    const rest = restOf();
    if (!rest || rest.ch !== chapter) return false;
    const r = ROOMS.find((x) => x.id === rest.at);
    if (!r) return false;
    // stand a step back from the crate, facing it
    const bx = r.x + Math.sin(r.rot) * 1.3;
    const bz = r.z + Math.cos(r.rot) * 1.3;
    player.pos.set(bx, heightAt(bx, bz), bz);
    player.yaw = Math.atan2(r.x - bx, r.z - bz);
    player.hp = Math.max(player.hp, Math.min(player.maxHp, rest.hp));
    player.medkits = Math.max(player.medkits, rest.med);
    for (const k of Object.keys(supplies) as Res[]) supplies[k] = Math.max(supplies[k], rest.sup[k] ?? 0);
    crafted.ration = rest.made?.ration ?? 0;
    crafted.rattle = rest.made?.rattle ?? 0;
    crafted.snare = rest.made?.snare ?? 0;
    crafted.firebomb = rest.made?.firebomb ?? 0;
    crafted.smoke = rest.made?.smoke ?? 0;
    toast(`Back at ${r.name}.`, 2000);
    return true;
  }

  /** For the title screen: where you'd wake up. */
  where(chapter: string) {
    const rest = restOf();
    return rest && rest.ch === chapter ? ROOMS.find((x) => x.id === rest.at)?.name ?? "" : "";
  }
}

export const safeRooms = new SafeRooms();
