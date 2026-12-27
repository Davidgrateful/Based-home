// STORY 11: THE GYM. Harlan Consolidated High, the gymnasium.
// Coach Dwayne Pruitt had the varsity on a bus to an away game when the sky
// went. He brought them back to the one building he had keys to. Seven kids,
// a coach, a vending machine he broke open on day two, and doors that rattle
// every night.
//
// Board the side doors with them; shoot free throws with a sixteen-year-old
// who can't stop talking about the scholarship that doesn't exist any more;
// hold the gym through the night (both ends, the doors bend); then the kids
// want to learn to fight, and the coach wants them to run.
//
// The court is a high-school court, 84 x 50 ft, the rims at 10 ft on 6 x 3.5
// ft backboards; folding bleachers down one side; the building around it
// about 30 x 20 m with a roof eight metres up on steel trusses.

import * as THREE from "three";
import { surface } from "../surface";
import { player, sfx, toast } from "../ctx";
import { choose } from "../choice";
import type { Person } from "../people";
import type { Line } from "../script";
import { shootNearest, Tale } from "../storykit";

const COACH = { name: "Coach Pruitt", pitch: 0.82, rate: 1.0 };
const JAY = { name: "Jaylen", pitch: 1.12, rate: 1.12 };
const MAE = { name: "Mae", pitch: 1.28, rate: 1.06 };
const C = (t: string): Line => ["TEO", t, COACH];
const J = (t: string): Line => ["WREN", t, JAY];
const M = (t: string): Line => ["INES", t, MAE];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const CL = 25.6; // court length
const CW = 15.2;
const BL = 30;
const BW = 20;
const BH = 8;
const RIM = 3.05;

const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

class Gym extends Tale {
  readonly id = "gym";
  readonly title = "The Gym";
  readonly site = "gym" as const;
  coach!: Person;
  jay!: Person;
  mae!: Person;
  private boards: THREE.Mesh[] = [];
  private made = 0;
  private shots = 0;
  private ball!: THREE.Mesh;
  private ballT = -1;
  private shotT = 4;

  night = this.fight({
    name: "The long night",
    center: () => this.L(0, 0, 0),
    retry: () => this.L(0, 0, 3),
    leash: 50,
    hold: 100,
    protect: { name: "The doors", pos: () => this.L(0, 0, 0), hp: 260 },
    waves: [
      { kinds: ["hollow", "hollow", "hollow"], at: () => this.doorsOut(3), delay: 2, say: [C("North doors! They're on the north doors!")] },
      { kinds: ["runner", "runner", "hollow", "hollow"], at: () => this.doorsOut(4, true), delay: 14, say: [M("South side too! Coach!")] },
      { kinds: ["hollow", "hollow", "brute"], at: () => this.doorsOut(3), delay: 18 },
      { kinds: ["shaman", "runner", "runner", "runner"], at: () => this.doorsOut(4, true), delay: 18, say: [R("A Singer outside. It's working them up.")] },
      { kinds: ["brute", "hollow", "hollow", "runner", "runner"], at: () => this.doorsOut(5), delay: 18, say: [J("The board's going! The board's going!")] },
      { kinds: ["runner", "runner", "runner", "hollow"], at: () => this.doorsOut(4, true), delay: 14 },
    ],
  });

  /** points just outside the doors at either end */
  private doorsOut(n: number, south = false) {
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) out.push(this.L((i - (n - 1) / 2) * 1.4, 0, (south ? -1 : 1) * (BL / 2 + 3 + (i % 2))));
    return out;
  }

  constructor() {
    super();
    this.zones = [
      {
        at: () => this.L(0, 0, 0),
        r: 46,
        when: () => this.step === "",
        run: async () => {
          this.step = "board";
          toast("Story · The Gym", 3600);
          await this.talk([
            R("A school. The gym's got light inside. And boards over half the windows."),
            C("That's far enough! Turn around! ...Is that a person? Jaylen, it's a person. Open the door. Slowly!"),
            C("Dwayne Pruitt. Varsity coach. These are my kids. Seven of them. We've been here twenty-six days."),
            C("Side doors are the problem. If you can swing a hammer, we've got boards and about two hours of light."),
          ]);
        },
      },
    ];
    this.beats = [
      ...[0, 1, 2].map((i) => ({
        at: () => this.L(BW / 2 - 0.3, 1.2, -6 + i * 6),
        r: 2.2,
        label: `Board the side door (${i + 1})`,
        when: () => this.step === "board" && !this.boards[i].visible,
        run: async () => {
          this.boards[i].visible = true;
          sfx.hit();
          if (this.boards.every((b) => b.visible)) {
            this.step = "rest";
            await this.talk([C("That'll hold. Better than last week. Get some water. Jaylen, show him the hoop, he's earned it.")]);
          }
        },
      })),
      {
        at: () => this.L(0, 1.2, CL / 2 - 4.6),
        r: 2.4,
        label: () => (this.shots === 0 ? "Shoot free throws with Jaylen" : `Shoot again (${this.made}/${this.shots})`),
        when: () => this.step === "rest" && this.shots < 5,
        run: async () => {
          this.shots++;
          const make = Math.random() < 0.55 + this.shots * 0.05;
          if (make) this.made++;
          this.ballT = 0;
          this.ballMake = make;
          const lines: Line[][] = [
            [J("Bend your knees. It's all legs. ...Okay, that was ugly but it counts if it goes."), J("I had a scout coming. From State. The Saturday after.")],
            [J("Better. Elbow in."), J("Mom said if I got the scholarship she'd quit the second job. She worked at the hospital. Nights.")],
            [J("See, you're getting it."), Y("Where's your mom now, Jaylen?"), J("...Free throw. Shoot.")],
            [J("Coach keeps us doing drills. Every morning. Like there's gonna be a season. I think it's for him."), C("I heard that.")],
            [J("Seventy percent from the line. That's starter numbers. I'd start you."), J("Thanks for not asking about my mom again.")],
          ];
          await this.talk(lines[this.shots - 1]);
          if (this.shots >= 5) await this.sitDown();
        },
      },
      {
        at: () => this.L(-4, 1.2, 0),
        r: 2.6,
        label: "Hold the gym",
        when: () => this.step === "hold" && this.night.state === "idle",
        run: () => void this.holdNight(),
      },
      {
        at: () => this.L(-3, 1.2, 2),
        r: 2.6,
        label: "Talk to the coach about the kids",
        when: () => this.step === "choose",
        run: () => void this.decide(),
      },
    ];
  }

  private ballMake = false;

  private async sitDown() {
    this.coach.setBase("sitTalk", 0.6, 0.4);
    await this.rest(this.L(-BW / 2 + 2.0, 0.84, 1.2), this.L(0, 0, 1.2), [
      C("Sit. Bleachers. Have a candy bar, we've got four hundred of them and nothing else."),
      M("Coach makes us ration them. Two a day. Like they're gonna go bad."),
      C("Everything goes bad, Mae."),
      C("I'm a gym teacher. I teach volleyball and how to put the mats away. I don't know how to keep seven kids alive."),
      R("You've done it for twenty-six days."),
      C("Every night they come to the doors. They don't stop. They're... they're louder tonight. I don't like how loud."),
      M("Coach. Coach, the lights in the parking lot. There's a lot of them."),
    ]);
    this.step = "hold";
    this.place();
    void this.holdNight();
  }

  private async holdNight() {
    if (this.night.state === "on") return;
    const won = await this.night.run();
    if (!won) return;
    this.step = "choose";
    this.place();
    await this.talk([C("...Sun's up. They're going. They're going back to wherever."), J("We held! We HELD it! Did you see that? Did you see Mae with the mop?")]);
  }

  private async decide() {
    await this.talk([
      J("Teach us. To fight. Like you. We're not kids, we're seventeen, Mae's eighteen next month."),
      C("Absolutely not. You're going to the valley camp. All of you. Today. I'll walk you there myself."),
      M("And then what? They come to the valley too. Somebody's gonna have to stand at a door."),
    ]);
    this.busy = true;
    const pick = await choose("The team", "Teach them: they'll be at a door either way", "Back the coach: get them to the valley, let them be kids a while longer");
    this.busy = false;
    this.setFlag("team", pick === 0 ? "fight" : "valley");
    await this.talk(
      pick === 0
        ? [Y("I'll teach them. Footwork first. Coach, you'll like it. It's all drills."), C("...Lord help me. Fine. Knees bent. It's all legs.")]
        : [Y("Coach is right. Go to the valley. Play a game. There'll be doors later."), J("...Okay. But I'm bringing the ball."), C("Thank you.")],
    );
    await this.complete("gym", [R("Twenty-six days of drills. For a season that isn't coming. It was for them.")]);
  }

  protected place() {
    if (!this.coach) return;
    const s = this.step;
    this.coach.root.position.set(-4, this.G(-4, 2), 2);
    this.coach.root.rotation.y = Math.PI / 2;
    this.jay.root.position.set(1.2, this.G(1.2, CL / 2 - 4.4), CL / 2 - 4.4);
    this.jay.root.rotation.y = 0;
    this.mae.root.position.set(-BW / 2 + 2.0, this.G(0, 0) + 0.84, -0.4);
    this.mae.root.rotation.y = Math.PI / 2;
    this.mae.setBase("sit", 0.6, 0.4);
    this.coach.setBase(s === "choose" || this.done ? "idle" : "idle");
    if (s === "hold" || s === "choose") {
      this.jay.root.position.set(2, this.G(2, CL / 2 - 2), CL / 2 - 2);
      this.mae.root.position.set(-2, this.G(-2, -CL / 2 + 2), -CL / 2 + 2);
      this.mae.setBase("idle");
    }
    for (const b of this.boards) b.visible = b.visible || s !== "board";
  }

  protected indoors(p: THREE.Vector3) {
    const l = p.clone().sub(this.C);
    return Math.abs(l.x) < BW / 2 && Math.abs(l.z) < BL / 2;
  }

  protected tick(dt: number) {
    // the ball's arc to the hoop and back down
    if (this.ballT >= 0) {
      this.ballT += dt;
      const t = Math.min(1, this.ballT / 1.0);
      const a = new THREE.Vector3(0.8, 2.1, CL / 2 - 4.6);
      const b = new THREE.Vector3(this.ballMake ? 0 : 0.35, RIM + 0.15, CL / 2 - 1.2 - 0.1);
      this.ball.position.lerpVectors(a, b, t);
      this.ball.position.y += Math.sin(t * Math.PI) * 1.4;
      if (this.ballT > 1) {
        const f = Math.min(1, (this.ballT - 1) / 0.5);
        this.ball.position.y = THREE.MathUtils.lerp(RIM + 0.15, 0.12, f);
        if (this.ballT > 1.6) this.ballT = -1;
      }
      this.ball.position.y += this.G(0, 0);
    }
    if (this.night.state === "on") {
      this.shotT -= dt;
      if (this.shotT <= 0) {
        this.shotT = 7 + Math.random() * 4;
        shootNearest(this.coach.root.position.clone().add(this.C).add(new THREE.Vector3(0, 1.4, 0)), player.pos, 18, 2);
      }
    }
  }

  protected build() {
    const gy = this.G(0, 0);
    const brick = surface(std(0x8a5a44, { roughness: 0.95 }), "brick", { hue: 0.4 });
    const block = std(0xc8c0ae, { roughness: 0.9 });
    // the floor: maple, with the court painted on it
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 640;
    const g = c.getContext("2d")!;
    g.fillStyle = "#c89a62";
    g.fillRect(0, 0, 1024, 640);
    for (let i = 0; i < 160; i++) {
      g.fillStyle = `rgba(${120 + (i % 7) * 8},${80 + (i % 5) * 6},40,0.12)`;
      g.fillRect(0, i * 4, 1024, 2);
    }
    g.strokeStyle = "#f4f0e8";
    g.lineWidth = 5;
    const sx = 1024 / CL, sz = 640 / CW;
    g.strokeRect(4, 4, 1016, 632);
    g.beginPath();
    g.moveTo(512, 4);
    g.lineTo(512, 636);
    g.stroke();
    g.beginPath();
    g.arc(512, 320, 1.83 * sx, 0, Math.PI * 2);
    g.stroke();
    for (const e of [0, 1]) {
      const x0 = e ? 1020 : 4;
      const dir = e ? -1 : 1;
      g.fillStyle = "rgba(120,30,30,0.85)";
      g.fillRect(e ? x0 - 5.8 * sx : x0, 320 - 1.83 * sz, 5.8 * sx, 3.66 * sz);
      g.strokeRect(e ? x0 - 5.8 * sx : x0, 320 - 1.83 * sz, 5.8 * sx, 3.66 * sz);
      g.beginPath();
      g.arc(x0 + dir * 1.6 * sx, 320, 6.02 * sx, -Math.PI / 2, Math.PI / 2, e === 1);
      g.stroke();
    }
    g.fillStyle = "#7a1e1e";
    g.font = "bold 70px Georgia, serif";
    g.textAlign = "center";
    g.fillText("HARLAN", 512, 120);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const court = new THREE.Mesh(new THREE.PlaneGeometry(CW, CL), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 }));
    court.geometry.rotateZ(Math.PI / 2);
    court.rotation.x = -Math.PI / 2;
    court.position.set(0, gy + 0.03, 0);
    court.receiveShadow = true;
    this.root.add(court);
    this.box(BW, 0.1, BL, std(0x6a6058), 0, gy - 0.08, 0, 0, false);
    // walls: block below, brick outside, high windows, two pairs of doors at each end
    for (const s of [-1, 1]) {
      this.box(0.3, BH, BL, brick, s * (BW / 2), gy, 0);
      for (let i = 0; i < 5; i++) this.box(0.32, 1.2, 3, std(0x9ab0c0, { roughness: 0.1, metalness: 0.3 }), s * (BW / 2), gy + 5.6, -12 + i * 6, 0, false);
      // the end walls with a double door in the middle
      const z = s * (BL / 2);
      this.box((BW - 3) / 2, BH, 0.3, brick, -BW / 4 - 0.75, gy, z);
      this.box((BW - 3) / 2, BH, 0.3, brick, BW / 4 + 0.75, gy, z);
      this.box(3, BH - 2.4, 0.3, brick, 0, gy + 2.4, z, 0, false);
      this.box(3, 2.4, 0.12, std(0x5a6a7a, { metalness: 0.5, roughness: 0.5 }), 0, gy, z + s * 0.25, 0, false);
      // the hoop: pole-less, hung from the wall, a 6 x 3.5 ft board, rim at 10 ft
      const hz = s * (CL / 2 - 1.2);
      this.box(1.83, 1.07, 0.04, new THREE.MeshStandardMaterial({ color: 0xe8eef0, roughness: 0.1, transparent: true, opacity: 0.55 }), 0, gy + RIM - 0.15, s * (CL / 2 - 0.05) - s * 0.0, 0, false);
      this.beam(new THREE.Vector3(0, gy + RIM + 0.5, s * (BL / 2 - 0.2)), new THREE.Vector3(0, gy + RIM + 0.5, s * (CL / 2)), 0.08, std(0x3a3a3a, { metalness: 0.6 }));
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.01, 6, 20), std(0xe8501a, { metalness: 0.6, roughness: 0.4 }));
      rim.rotation.x = Math.PI / 2;
      rim.position.set(0, gy + RIM, hz);
      this.root.add(rim);
      const net = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.16, 0.42, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0xf0f0f0, wireframe: true }));
      net.position.set(0, gy + RIM - 0.21, hz);
      this.root.add(net);
    }
    this.box(BW, 0.4, BL, std(0x5a5e62, { metalness: 0.3 }), 0, gy + BH, 0, 0, false);
    for (let i = 0; i < 6; i++) this.beam(new THREE.Vector3(-BW / 2, gy + BH - 0.4, -12.5 + i * 5), new THREE.Vector3(BW / 2, gy + BH - 0.4, -12.5 + i * 5), 0.25, std(0x7a7e82, { metalness: 0.6, roughness: 0.5 }));
    // the bleachers: five rows of planks stepping up the west wall
    for (let r = 0; r < 5; r++) this.box(1.0, 0.42 + r * 0.42, 18, std(0x9a7a50, { roughness: 0.7 }), -BW / 2 + 0.8 + (4 - r) * 0.9 - 3.6 + 3.6, gy, 0, 0, r === 0);
    // the side doors (east wall) that need boarding
    for (let i = 0; i < 3; i++) {
      const z = -6 + i * 6;
      this.box(0.1, 2.2, 1.0, std(0x5a6a7a, { metalness: 0.5 }), BW / 2 - 0.2, gy, z, 0, false);
      const b = this.box(0.08, 1.8, 1.5, std(0x8a6a44, { roughness: 1 }), BW / 2 - 0.3, gy + 0.2, z, 0, false);
      b.rotation.x = 0.12;
      b.visible = false;
      this.boards.push(b);
    }
    // the broken vending machine, a pile of mats, sleeping bags
    this.box(1.0, 1.85, 0.8, std(0xb02a22, { roughness: 0.5, metalness: 0.3 }), BW / 2 - 1.0, gy, BL / 2 - 2.5);
    for (let i = 0; i < 7; i++) this.box(0.8, 0.12, 2.0, std([0x3a5a8a, 0x8a3a3a, 0x3a7a4a][i % 3]), -6 + i * 1.6, gy + 0.03, -9, 0.1 * (i % 3), false);
    this.box(2.0, 0.6, 1.2, std(0x2a4a7a), 6, gy, -11, 0, false);
    const lamp = new THREE.PointLight(0xfff2d8, 1.6, 14, 1.6);
    lamp.position.set(0, gy + 5.5, 0);
    this.root.add(lamp);
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), std(0xd0641a, { roughness: 0.7 }));
    this.ball.position.set(0.8, gy + 0.12, CL / 2 - 4.6);
    this.root.add(this.ball);

    // the coach: fifties, team polo and a whistle. Jaylen: sixteen, tall. Mae: track jacket.
    this.coach = this.person({ sex: "m", skin: 4, hair: "buzzed", hairColor: 0x2a2420, top: 0x7a1e1e, sleeves: false, pants: 0x2a2a30, boots: false, shoes: 0xe8e8e8, height: 1.02, width: 1.1 }, -4, 2, Math.PI / 2);
    this.jay = this.person({ sex: "m", skin: 4, hair: "buzzed", hairColor: 0x1a1410, top: 0xe8e4dc, sleeves: false, pants: 0x7a1e1e, boots: false, shoes: 0xf0f0f0, height: 1.06, width: 0.92 }, 1.2, CL / 2 - 4.4, 0);
    this.mae = this.person({ sex: "f", skin: 2, hair: "long", hairColor: 0x3a2a1a, top: 0x7a1e1e, sleeves: true, pants: 0x2a2a30, boots: false, shoes: 0xe8e8e8, jacket: 0x7a1e1e, height: 0.96, width: 0.92 }, -BW / 2 + 2, -0.4, Math.PI / 2);
  }
}

export const gym = new Gym();
