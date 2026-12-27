// STORY 19: THE BARRACKS. Meridian Security Post 9, the southern woods.
// Corporal Hanna Lind was Meridian site security: a contractor, not a
// soldier, though the uniform's the same colour. Her section was sent to
// the Evacuation Road checkpoint on the second day with orders she
// followed. Then her section turned, one by one, and she locked them in the
// barracks' gym and has been sitting outside the door with a rifle ever
// since. She's the only Meridian employee who has ever waved you in.
//
// Break through the motor pool; get into the armoury with her (a fight in
// the corridor); clean rifles at the mess table while she tells you about
// the checkpoint; hold the post when the gym doors give and her section
// comes out; and decide what happens to her.
//
// A small prefab security post: two single-storey barracks huts, a mess
// hall, a motor pool with two patrol trucks, a guard tower at the gate, a
// chain-link perimeter. Meridian's own logo stays unseen; the uniforms are
// charcoal, the trucks are white.

import * as THREE from "three";
import { surface } from "../surface";
import { player, toast } from "../ctx";
import { choose } from "../choice";
import { showNote } from "../history";
import { carMesh } from "../highway";
import type { Person } from "../people";
import type { Line } from "../script";
import { shootNearest, Tale } from "../storykit";

const HANNA = { name: "Cpl. Lind", pitch: 0.98, rate: 1.02 };
const H = (t: string): Line => ["INES", t, HANNA];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const GYM = { x: 8, z: -8 };
const MESS = { x: -8, z: -6 };
const ARMS = { x: -10, z: 8 };
const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });

class Barracks extends Tale {
  readonly id = "barracks";
  readonly title = "The Barracks";
  readonly site = "barracks" as const;
  hanna!: Person;
  private doors!: THREE.Mesh;
  private shotT = 3;

  motor = this.fight({
    name: "The motor pool",
    center: () => this.L(10, 0, 10),
    retry: () => this.L(0, 0, 24),
    leash: 60,
    waves: [
      { kinds: ["hollow", "hollow", "runner", "runner"], ring: [8, 14], rise: false, say: [R("Charcoal uniforms. Meridian. Meridian guards.")] },
      { kinds: ["runner", "runner", "runner", "hollow"], ring: [10, 16], rise: false, delay: 1.5 },
    ],
  });

  corridor = this.fight({
    name: "The armoury",
    center: () => this.L(ARMS.x, 0, ARMS.z),
    retry: () => this.L(ARMS.x + 8, 0, ARMS.z + 6),
    leash: 30,
    waves: [
      { kinds: ["hollow", "hollow", "hollow"], at: () => [this.L(ARMS.x - 2, 0, ARMS.z - 2), this.L(ARMS.x - 3, 0, ARMS.z + 1), this.L(ARMS.x - 1, 0, ARMS.z + 3)], rise: false, say: [H("The duty officer. And the armourer. Don't— just don't look at their faces.")] },
      { kinds: ["brute"], at: () => [this.L(ARMS.x - 3, 0, ARMS.z)], rise: false, delay: 1, hp: 1.3, say: [H("Sergeant Okoro. He was a good sergeant. Put him down.")] },
    ],
  });

  section = this.fight({
    name: "The section",
    center: () => this.L(0, 0, 0),
    retry: () => this.L(-2, 0, 14),
    leash: 55,
    hold: 100,
    protect: { name: "Hanna", pos: () => this.hanna.root.position.clone().add(this.C), hp: 160 },
    waves: [
      { kinds: ["runner", "runner", "runner", "runner"], at: () => this.gymDoor(4), delay: 1, say: [H("The doors! They're out! That's my section, that's— that's all of them!")] },
      { kinds: ["hollow", "hollow", "brute", "hollow"], at: () => this.gymDoor(4), delay: 12 },
      { kinds: ["runner", "runner", "hollow", "hollow", "hollow"], ring: [18, 24], delay: 14, say: [R("The noise has brought the woods. They're coming over the fence.")] },
      { kinds: ["brute", "brute", "runner", "runner"], ring: [16, 22], delay: 16, say: [H("Mag! I need a mag! ...Thanks.")] },
      { kinds: ["shaman", "hollow", "hollow", "runner", "runner", "runner"], ring: [16, 24], delay: 16 },
      { kinds: ["brute", "runner", "runner", "runner", "runner"], ring: [16, 22], delay: 14, say: [H("That's the last of the section. That's Petra. She was nineteen.")] },
    ],
  });

  private gymDoor(n: number) {
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) out.push(this.L(GYM.x - 5 - (i % 2), 0, GYM.z + 2 + i * 0.8));
    return out;
  }

  constructor() {
    super();
    this.zones = [
      {
        at: () => this.L(0, 0, 0),
        r: 50,
        when: () => this.step === "",
        run: async () => {
          this.step = "motor";
          toast("Story · The Barracks", 3600);
          await this.talk([
            R("A Meridian post. Barracks, a tower, white trucks. I'd go round."),
            H("(from the tower) Hey! You! Don't run! I'm not shooting at you! I'm shooting at the ones behind you!"),
          ]);
          void this.clearMotor();
        },
      },
    ];
    this.beats = [
      {
        at: () => this.L(10, 1, 10),
        r: 4,
        label: "Clear the motor pool",
        when: () => this.step === "motor" && this.motor.state === "idle",
        run: () => void this.clearMotor(),
      },
      {
        at: () => this.L(ARMS.x + 3, 1.2, ARMS.z),
        r: 2.6,
        label: "Into the armoury with Hanna",
        when: () => this.step === "arms" && this.corridor.state === "idle",
        run: () => void this.armoury(),
      },
      {
        at: () => this.L(ARMS.x, 1.2, ARMS.z + 2),
        r: 2.2,
        label: "Read the checkpoint orders",
        when: () => this.step !== "" && this.step !== "motor",
        run: async () => {
          showNote([
            "<b>MERIDIAN SITE SECURITY. Post 9. Movement order, Day 2.</b>",
            "Section 3 to establish control point, Evacuation Road, MP 14.",
            "No vehicles to pass. <b>No persons to pass.</b> Persons symptomatic or otherwise.",
            "Use of force: as required to maintain the control point.",
            "Handwritten under it: <i>'otherwise'. Read it again, Hanna. 'Or otherwise.'</i>",
          ]);
        },
      },
      {
        at: () => this.L(MESS.x, 1, MESS.z + 2.2),
        r: 2.6,
        label: "Clean rifles at the mess table",
        when: () => this.step === "rest",
        run: () => void this.mess(),
      },
      {
        at: () => this.L(GYM.x - 6, 1, GYM.z + 4),
        r: 2.6,
        label: "Hold the post",
        when: () => this.step === "hold" && this.section.state === "idle",
        run: () => void this.hold(),
      },
      {
        at: () => this.L(MESS.x, 1, MESS.z + 2.2),
        r: 2.6,
        label: "Talk to Hanna",
        when: () => this.step === "choose",
        run: () => void this.decide(),
      },
    ];
  }

  private async clearMotor() {
    if (this.motor.state === "on") return;
    const won = await this.motor.run();
    if (!won) return;
    this.step = "arms";
    this.place();
    await this.talk([
      H("Hanna Lind. Corporal. Meridian site security, Post 9. Don't. I know what you think of the uniform. I think it too."),
      H("I've got six of my section locked in the gym. Turned. The doors won't hold another week. I need what's in the armoury, and the armoury's got the duty officer in it."),
    ]);
  }

  private async armoury() {
    if (this.corridor.state === "on") return;
    const won = await this.corridor.run();
    if (!won) return;
    this.step = "rest";
    this.place();
    toast("Rifles, magazines, a crate of flares, a radio set.", 3200);
    await this.talk([H("Okay. Okay. I've got rifles and a radio and nobody left to report to. Sit down. Help me clean these. I need to do something with my hands.")]);
  }

  private async mess() {
    this.hanna.setBase("sitTalk", 0.6, 0.4);
    await this.rest(this.L(MESS.x - 0.9, 0.45, MESS.z + 1.2), this.L(MESS.x + 1, 0.8, MESS.z + 1.2), [
      H("Field strip. Pin out, bolt carrier back. You've done this. Your hands have."),
      H("Day two, they sent my section to the Evacuation Road. Milepost fourteen. We put two trucks across it. And people came. Hundreds. Cars, buses, people walking."),
      H("The order said no persons to pass. 'Symptomatic or otherwise.' I read it four times. Otherwise."),
      R("...What did you do, Hanna."),
      H("We held the line. We held it for nine hours. I didn't fire. I want to say that. I didn't fire. Some of mine did. I didn't stop them."),
      H("Then the ones in the cars started turning, and there was no line, and we drove back here. And then my section started turning too."),
      R("I flew Meridian medevac that night. I wore the patch too."),
      H("...Then you know. You know what it's like to be on the wrong side of a door you were ordered to hold."),
      H("(the gym doors bang, once, then again, and don't stop) ...That's not the usual. That's not the usual at all. Get up. Get up!"),
    ]);
    this.step = "hold";
    this.place();
    void this.hold();
  }

  private async hold() {
    if (this.section.state === "on") return;
    this.doors.rotation.y = 1.2;
    const won = await this.section.run();
    if (!won) {
      this.doors.rotation.y = 0;
      return;
    }
    this.step = "choose";
    this.place();
    await this.talk([H("...Six. That's all six. Okoro, Petra, Danny, both the Halls, Frank. That's Section 3."), H("I'm the last of Section 3.")]);
  }

  private async decide() {
    await this.talk([
      H("I can't stay here. There's nothing left to guard. And I can't go to your valley."),
      R("Why not?"),
      H("Because people from that road made it to your valley. I've seen your fires. Somebody there was in one of those cars. They'll know the uniform. They'll know my face, maybe."),
      Y("Then they get to decide that."),
    ]);
    this.busy = true;
    const pick = await choose("Hanna", "Bring her to the valley: let the people from the road decide", "Let her go: north, alone, with a rifle and the radio");
    this.busy = false;
    this.setFlag("hanna", pick === 0 ? "valley" : "north");
    if (pick === 0) {
      await this.talk([H("...Okay. I'll take the patch off. No. I'll leave it on. They should see it."), R("I'll walk in with you. I wore one too.")]);
    } else {
      await this.talk([H("North. There's a fire tower and a lot of nothing. I'll keep the radio on. If your valley ever needs a rifle, call Post 9."), Y("Hanna. You didn't fire."), H("I didn't stop them, either. Go home.")]);
    }
    await this.complete("barracks", [R("'Or otherwise.' She read it four times. I never read mine at all.")]);
  }

  protected place() {
    if (!this.hanna) return;
    const s = this.step;
    const tower = s === "" || s === "motor";
    const sit = s === "rest" || s === "choose" || this.done;
    if (tower) this.hanna.root.position.set(-2, this.G(-2, 18) + 4.2, 18);
    else if (sit) this.hanna.root.position.set(MESS.x - 0.9, this.G(MESS.x, MESS.z) + 0.45, MESS.z + 1.2);
    else if (s === "hold") this.hanna.root.position.set(GYM.x - 9, this.G(GYM.x - 9, GYM.z + 6), GYM.z + 6);
    else this.hanna.root.position.set(ARMS.x + 3.5, this.G(ARMS.x, ARMS.z), ARMS.z + 1);
    this.hanna.root.rotation.y = sit ? Math.PI / 2 : s === "hold" ? Math.PI * 0.75 : Math.PI;
    this.hanna.setBase(sit ? "sitTalk" : "idle", 0.6, 0.4);
  }

  protected tick(dt: number) {
    if (this.section.state === "on" || this.motor.state === "on" || this.corridor.state === "on") {
      this.shotT -= dt;
      if (this.shotT <= 0) {
        this.shotT = 3.5 + Math.random() * 2;
        shootNearest(this.hanna.root.position.clone().add(this.C).add(new THREE.Vector3(0, 1.4, 0)), player.pos, 30, 3);
      }
    }
  }

  protected indoors(p: THREE.Vector3) {
    const l = p.clone().sub(this.C);
    return Math.abs(l.x - MESS.x) < 4 && Math.abs(l.z - MESS.z) < 3;
  }

  protected build() {
    const gy = this.G(0, 0);
    const hut = std(0xb8bab4, { roughness: 0.7, metalness: 0.2 });
    const roof = surface(std(0x5a5e60, { metalness: 0.5, roughness: 0.5 }), "corrugated", { tile: 0.8, hue: 0.6 });
    // the huts: long prefab buildings on blocks, ribbed roofs
    for (const [x, z, w, l] of [[GYM.x, GYM.z, 10, 7], [MESS.x, MESS.z, 8, 6], [ARMS.x, ARMS.z, 6, 5], [8, 4, 10, 5]] as const) {
      this.box(w, 3, l, hut, x, this.G(x, z) + 0.3, z);
      this.box(w + 0.4, 0.15, l + 0.4, roof, x, this.G(x, z) + 3.3, z, 0, false);
      this.box(w, 0.3, l, std(0x6a6a64), x, this.G(x, z), z, 0, false);
    }
    // the gym's double doors, chained, a pile of furniture against them
    this.doors = this.box(0.12, 2.2, 2.0, std(0x4a4e50, { metalness: 0.5 }), GYM.x - 5.08, this.G(GYM.x, GYM.z) + 0.3, GYM.z + 1, 0, false);
    for (let i = 0; i < 4; i++) this.box(1.2, 0.8, 0.6, std(0x6a5a48), GYM.x - 5.8 - (i % 2) * 0.5, this.G(GYM.x - 6, GYM.z) + Math.floor(i / 2) * 0.8, GYM.z + 0.4 + (i % 2) * 1.2, 0.3 * i, false);
    // the mess table and benches inside the mess hut
    this.box(2.4, 0.78, 0.9, std(0x8a8a84, { metalness: 0.4 }), MESS.x, this.G(MESS.x, MESS.z) + 0.3, MESS.z + 1.2, 0, false);
    for (const s of [-1, 1]) this.box(2.4, 0.45, 0.3, std(0x8a8a84, { metalness: 0.4 }), MESS.x, this.G(MESS.x, MESS.z) + 0.3, MESS.z + 1.2 + s * 0.75, 0, false);
    const strip = new THREE.PointLight(0xe8f0ff, 0.7, 9, 1.6);
    strip.position.set(MESS.x, this.G(MESS.x, MESS.z) + 3, MESS.z);
    this.root.add(strip);
    // the motor pool: two white patrol trucks, one with its door open
    for (const [x, z, ry] of [[10, 12, 0.2], [14, 9, -0.4]] as const) {
      const t = carMesh("pickup", 0xe8e8e4);
      t.seat(x, z, ry, (a, b) => this.G(a, b)); // all four wheels on the ground
      this.root.add(t.group);
      this.block(t.w, t.h, t.len, x, this.G(x, z), z, ry);
    }
    // the guard tower at the gate and the fence
    const tx = -2, tz = 18;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) this.beam(new THREE.Vector3(tx + dx, this.G(tx, tz), tz + dz), new THREE.Vector3(tx + dx * 0.9, this.G(tx, tz) + 4.2, tz + dz * 0.9), 0.12, std(0x6a6a64, { metalness: 0.4 }));
    this.box(2.4, 0.15, 2.4, std(0x6a6a64), tx, this.G(tx, tz) + 4.1, tz, 0, false);
    this.box(2.6, 0.15, 2.6, roof, tx, this.G(tx, tz) + 6.2, tz, 0, false);
    const fence = new THREE.MeshStandardMaterial({ color: 0x9aa0a0, metalness: 0.6, roughness: 0.5, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
    for (const [x, z, ry, len] of [[0, -20, 0, 44], [-22, 0, Math.PI / 2, 40], [22, 0, Math.PI / 2, 40], [-13, 20, 0, 18], [13, 20, 0, 18]] as const) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.4), fence);
      f.position.set(x, this.G(x, z) + 1.2, z);
      f.rotation.y = ry;
      f.userData.noGfx = true;
      this.root.add(f);
    }
    // a floodlight on the tower, still running off the post's generator
    const flood = new THREE.SpotLight(0xf0f4ff, 3, 40, 0.5, 0.4, 1.2);
    flood.position.set(tx, this.G(tx, tz) + 6, tz);
    flood.target.position.set(4, gy, 0);
    this.root.add(flood, flood.target);

    // Hanna: thirties, charcoal security fatigues, plate carrier, hair in a tight bun
    this.hanna = this.person({ sex: "f", skin: 0, hair: "buns", hairColor: 0xb89a6a, top: 0x34363a, sleeves: true, pants: 0x34363a, boots: true, shoes: 0x1a1a1a, jacket: 0x2a2c30, height: 1.0, width: 1.0 }, -2, 18, Math.PI);
  }
}

export const barracks = new Barracks();
