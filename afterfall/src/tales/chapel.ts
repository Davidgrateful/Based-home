// STORY 7: THE CHAPEL. Mount Ephron, a white clapboard church on the north road.
// Ruth Abernathy taught at the county school for thirty-five years and
// played the organ here on Sundays. Now she keeps six strangers in the pews
// and rings the bell at dusk for anyone still out on the roads. The last
// three nights the bell has had an answer: a Singer, standing in the
// graveyard, and the Hollows come to its song, and they come to the bell.
//
// Break the choir in the graveyard (the Singer first, or it raises more);
// eat with them in the pews; hold the double doors when the Singers come
// back for the bell at full dark; then decide: ring it again tomorrow, or
// take the clapper down.
//
// Built like the small rural churches the surveys describe: a one-room,
// front-gabled nave about 25 x 36 ft in white clapboard, a square
// one-stage belfry rising out of the roof over the door, tall sash
// windows down each side, pews either side of an aisle.

import * as THREE from "three";
import { player, toast } from "../ctx";
import { showNote } from "../history";
import { choose } from "../choice";
import type { Person } from "../people";
import type { Line } from "../script";
import { shootNearest, Tale } from "../storykit";

const RUTH = { name: "Ruth", pitch: 1.02, rate: 0.9 };
const OWEN = { name: "Owen", pitch: 0.9, rate: 1.05 };
const U = (t: string): Line => ["INES", t, RUTH];
const O = (t: string): Line => ["TEO", t, OWEN];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const W = 7.6; // 25 ft
const LEN = 11; // 36 ft
const EAVE = 4.2;
const RIDGE = 7.6; // a steep gable
const DOOR_Z = LEN / 2;

const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

class Chapel extends Tale {
  readonly id = "chapel";
  readonly title = "The Chapel";
  readonly site = "chapel" as const;
  ruth!: Person;
  owen!: Person;
  private bell!: THREE.Group;
  private swing = 0;
  private t = 0;

  choir = this.fight({
    name: "The graveyard",
    center: () => this.L(-6, 0, 13),
    retry: () => this.L(9, 0, 16),
    leash: 70,
    waves: [
      {
        kinds: ["shaman", "hollow", "hollow", "hollow", "hollow"],
        rise: false,
        at: () => [this.L(-7, 0, 15), this.L(-4, 0, 12), this.L(-9, 0, 12), this.L(-5, 0, 17), this.L(-10, 0, 16)],
        say: [R("The Singer's in the middle. Every time it opens its mouth, the ground opens too. It goes first.")],
      },
      { kinds: ["hollow", "hollow", "runner"], ring: [10, 16], delay: 1.5, say: [R("More. Out of the graves. That's— don't think about that.")] },
      { kinds: ["brute"], ring: [14, 18], delay: 2, say: [U("The big one took the Tolliver boy! Mind it!")] },
    ],
  });

  doors = this.fight({
    name: "The doors",
    center: () => this.L(0, 0, DOOR_Z + 3),
    retry: () => this.L(0, 0, DOOR_Z - 2),
    leash: 60,
    hold: 80,
    protect: { name: "The doors", pos: () => this.L(0, 0, DOOR_Z + 0.4), hp: 200 },
    waves: [
      { kinds: ["hollow", "hollow", "hollow"], ring: [14, 20], delay: 2 },
      { kinds: ["shaman", "hollow", "hollow"], ring: [18, 24], delay: 12, say: [R("Singing. Out by the road. It's calling them to the bell.")] },
      { kinds: ["runner", "runner", "runner"], ring: [16, 22], delay: 14 },
      { kinds: ["shaman", "shaman", "hollow", "hollow"], ring: [20, 26], delay: 16, say: [O("Two of them now! Two!")] },
      { kinds: ["brute", "hollow", "runner"], ring: [14, 20], delay: 14, say: [U("Hold the door, child. Hold it. Owen, the bar!")] },
    ],
  });

  constructor() {
    super();
    this.zones = [
      {
        at: () => this.L(0, 0, 10),
        r: 46,
        when: () => this.step === "",
        run: async () => {
          this.step = "choir";
          toast("Story · The Chapel", 3600);
          this.swing = 4;
          await this.talk([
            R("A bell. Somebody's ringing a bell. At this hour."),
            Y("And something's singing back."),
            R("A Singer, in the graveyard. With a crowd. They're facing the church like it's a Sunday."),
          ]);
          void this.fightChoir();
        },
      },
    ];
    this.beats = [
      {
        at: () => this.L(-6, 1, 13),
        r: 3,
        label: "Clear the graveyard",
        when: () => this.step === "choir" && this.choir.state === "idle",
        run: () => void this.fightChoir(),
      },
      {
        at: () => this.L(0, 1.2, DOOR_Z + 0.6),
        r: 2.4,
        label: "Knock on the church door",
        when: () => this.step === "door",
        run: async () => {
          this.step = "rest";
          this.place();
          await this.talk([
            U("Well, you're not one of them, they don't knock. Come in. Wipe your feet, it's still a church."),
            U("Ruth Abernathy. I taught half this county to read and the other half to sit still. These are my strays."),
            O("Owen. I drove the propane truck. She makes us say grace. Even over beans."),
            U("Especially over beans."),
          ]);
        },
      },
      {
        at: () => this.L(-1.2, 1, 0),
        r: 2.6,
        label: "Eat with them in the pews",
        when: () => this.step === "rest",
        run: async () => {
          this.ruth.setBase("sitTalk", 0.6, 0.4);
          this.owen.setBase("sit", 0.6, 0.4);
          await this.rest(this.L(-1.6, 0, -0.6), this.L(-1.6, 0, -6), [
            U("Beans, and bread I baked in the stove in the vestry. Not bad for a woman of seventy-three with no electricity."),
            R("Why ring the bell, Ruth? It brings them."),
            U("It brings people too. Owen came to it. And the Garzas, and young Pell. Six people in nine nights. You count the six, dear. Not the others."),
            O("She rings it, I stand at the door with the shotgun. Some nights it's a person. Most nights it isn't."),
            U("My mother rang this bell in 1953, when the river came up. Every half hour, all night, so the boats could find the high ground. Nobody told her it was dangerous. Everybody knew."),
            U("...Do you know any hymns? No? I'll hum. You eat."),
            R("She's humming. And outside— Listen. The Singers. They're coming back, and they're singing the same tune."),
            U("They always come back at full dark. Owen. The bar."),
          ]);
          this.step = "hold";
          this.place();
          void this.holdDoors();
        },
      },
      {
        at: () => this.L(0, 1.2, DOOR_Z - 1),
        r: 2.6,
        label: "Hold the doors",
        when: () => this.step === "hold" && this.doors.state === "idle",
        run: () => void this.holdDoors(),
      },
      {
        at: () => this.L(2.6, 1.2, -LEN / 2 + 1),
        r: 2,
        label: "Read the register by the organ",
        when: () => this.step !== "" && this.step !== "choir",
        run: async () => {
          showNote([
            "<b>Mount Ephron Church. Visitors' register, a pencil on a string.</b>",
            "Owen Brask — propane, Day 3. <i>Heard the bell from the ridge road.</i>",
            "Lupe & Danny Garza + baby — Day 5. <i>Walked from Lowmere. Bell.</i>",
            "Pell — Day 7. <i>(He won't give a first name.)</i>",
            "And in Ruth's hand, along the margin: <i>Rang for 40 minutes tonight. Nobody. Rang for 40 more. Somebody.</i>",
          ]);
        },
      },
      {
        at: () => this.L(0, 1.2, DOOR_Z - 1.6),
        r: 2.6,
        label: "Decide about the bell",
        when: () => this.step === "choose",
        run: () => void this.decide(),
      },
    ];
  }

  private async fightChoir() {
    if (this.choir.state === "on") return;
    const won = await this.choir.run();
    if (!won) return;
    this.step = "door";
    this.swing = 0;
    await this.talk([R("It's quiet. Even the bell's stopped. Whoever's inside is listening for us."), Y("Front door, then.")]);
  }

  private async holdDoors() {
    if (this.doors.state === "on") return;
    const won = await this.doors.run();
    if (!won) return;
    this.step = "choose";
    this.place();
    await this.talk([
      O("Gone. They're gone. Every one. I've never seen it go that long."),
      U("They came for the bell. They always come for the bell."),
    ]);
  }

  private async decide() {
    await this.talk([
      U("So. Tomorrow at dusk. Do I ring?"),
      O("Every time it rings they come. One night they'll come through the wall."),
      U("And every time it rings, someone on the roads knows which way is up the hill. You decide, dear. I'm tired of deciding."),
    ]);
    this.busy = true;
    const pick = await choose("The bell", "Ring it: someone on the road is listening", "Take the clapper down: keep the ones you have");
    this.busy = false;
    this.setFlag("bell", pick === 0 ? "ring" : "silent");
    await this.talk(
      pick === 0
        ? [Y("Ring it. Owen's got the door. And now he's got help."), U("Then I'll ring it. Every night. Until the roads are empty or the pews are full.")]
        : [Y("Take it down. Six people are enough to lose."), U("...Alright. My mother would have argued. I'm too old to argue. Owen, fetch the ladder. We'll hang the clapper over the door, so I remember.")],
    );
    if (pick === 1) this.bell.visible = false;
    await this.complete("chapel", [R("Six people in nine nights. She counts the six.")]);
  }

  protected place() {
    if (!this.ruth) return;
    const s = this.step;
    const inside = s === "rest" || s === "hold" || s === "choose" || this.done;
    this.ruth.root.visible = inside || s === "door";
    this.owen.root.visible = inside;
    this.ruth.root.position.set(-1.2, this.G(-1.2, -1.4), -1.4);
    this.ruth.root.rotation.y = 0;
    this.owen.root.position.set(1.0, this.G(1, DOOR_Z - 1.5), DOOR_Z - 1.5);
    this.owen.root.rotation.y = 0;
    this.ruth.setBase(s === "rest" ? "sitTalk" : "idle", 0.6, 0.4);
    this.owen.setBase("idle");
    if (this.bell) this.bell.visible = this.flag("bell") !== "silent";
  }

  protected indoors(p: THREE.Vector3) {
    const l = p.clone().sub(this.C);
    return Math.abs(l.x) < W / 2 && Math.abs(l.z) < LEN / 2 && l.y < this.G(0, 0) + EAVE;
  }

  private ownT = 4;
  protected tick(dt: number) {
    this.t += dt;
    // the bell swings while it's being rung
    if (this.bell) this.bell.rotation.x = this.swing > 0 ? Math.sin(this.t * 2.6) * 0.6 : this.bell.rotation.x * 0.95;
    // Owen fires out of the door during the hold
    if (this.doors.state === "on") {
      this.ownT -= dt;
      if (this.ownT <= 0) {
        this.ownT = 7 + Math.random() * 3;
        shootNearest(this.L(0, 1.5, DOOR_Z + 0.2), player.pos, 22, 3);
      }
    }
  }

  protected build() {
    const clap = std(0xe8e4da, { roughness: 0.8 });
    const trim = std(0xf2efe6, { roughness: 0.7 });
    const roofM = std(0x3a3c3e, { roughness: 0.75, metalness: 0.2 });
    const wood = std(0x6a4e34, { roughness: 0.8 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x8aa0aa, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.35, depthWrite: false });
    const gy = this.G(0, 0);
    const T = 0.16;
    // stone footing and a wooden floor
    this.box(W + 0.4, 0.5, LEN + 0.4, std(0x8a8478, { roughness: 1 }), 0, gy - 0.35, 0, 0, false);
    this.box(W, 0.1, LEN, std(0x7a5e40, { roughness: 0.8 }), 0, gy + 0.1, 0, 0, false);
    const fy = gy + 0.2;
    // side walls with three tall sash windows each
    for (const s of [-1, 1]) {
      const x = s * W / 2;
      const winZ = [-3.2, 0, 3.2];
      let z0 = -LEN / 2;
      for (const wz of winZ) {
        const a = wz - 0.55;
        this.box(T, EAVE, a - z0, clap, x, fy, (z0 + a) / 2);
        this.box(T, 0.9, 1.1, clap, x, fy, wz);
        this.box(T, 0.05, 1.1, trim, x + s * 0.02, fy + 0.9, wz, 0, false);
        this.box(T * 0.5, 2.4, 1.1, glass, x, fy + 0.9, wz, 0, false);
        this.block(T, 2.4, 1.1, x, fy + 0.9, wz);
        this.box(T, EAVE - 3.3, 1.1, clap, x, fy + 3.3, wz);
        z0 = wz + 0.55;
      }
      this.box(T, EAVE, LEN / 2 - z0, clap, x, fy, (z0 + LEN / 2) / 2);
    }
    // the back wall and the gable above it; the front with its double door
    this.box(W, EAVE, T, clap, 0, fy, -LEN / 2);
    for (const z of [-LEN / 2, LEN / 2]) {
      const g = new THREE.Shape();
      g.moveTo(-W / 2, 0);
      g.lineTo(W / 2, 0);
      g.lineTo(0, RIDGE - EAVE);
      g.closePath();
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(g, { depth: T, bevelEnabled: false }), clap);
      m.position.set(0, fy + EAVE, z - T / 2);
      m.castShadow = m.receiveShadow = true;
      this.root.add(m);
    }
    const dw = 1.8;
    for (const s of [-1, 1]) this.box((W - dw) / 2, EAVE, T, clap, s * (dw / 2 + (W - dw) / 4), fy, LEN / 2);
    this.box(dw, EAVE - 2.6, T, clap, 0, fy + 2.6, LEN / 2);
    // the two door leaves, standing a little open
    for (const s of [-1, 1]) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(dw / 2, 2.55, 0.06), std(0x6a2a22, { roughness: 0.6 }));
      leaf.geometry.translate((-s * dw) / 4, 1.275, 0);
      leaf.position.set((s * dw) / 2, fy, LEN / 2 + 0.05);
      leaf.rotation.y = s * 0.35;
      leaf.castShadow = true;
      this.root.add(leaf);
    }
    // steps up to the door
    // (solid blocks from the ground outside up to the floor, in three even risers)
    {
      const stone = std(0x9a948a, { roughness: 1 });
      const gOut = Math.min(this.G(-1.3, LEN / 2 + 1.5), this.G(1.3, LEN / 2 + 1.5), this.G(0, LEN / 2 + 1.5));
      for (let i = 0; i < 3; i++) {
        const z = LEN / 2 + 1.3 - i * 0.4;
        const top = gOut + ((fy - gOut) * (i + 1)) / 3;
        const bot = Math.min(this.G(-1.3, z), this.G(1.3, z)) - 0.1;
        this.box(2.6, top - bot, 0.4, stone, 0, bot, z);
      }
    }
    // the roof: two planes at the pitch of the gable
    const slope = Math.hypot(W / 2 + 0.4, RIDGE - EAVE);
    const ang = Math.atan2(RIDGE - EAVE, W / 2);
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(slope, 0.1, LEN + 0.6), roofM);
      r.position.set((s * (W / 2 + 0.4)) / 2 - s * 0.2, fy + EAVE + (RIDGE - EAVE) / 2 + 0.05, 0);
      r.rotation.z = -s * ang;
      r.castShadow = r.receiveShadow = true;
      this.root.add(r);
    }
    // the belfry: a square stage out of the roof over the door, louvred, a pyramid cap
    const B = 2.2;
    const by = fy + RIDGE - 1.2;
    this.box(B, 2.0, B, clap, 0, by, LEN / 2 - B / 2 - 0.2, 0, false);
    const lv = std(0xd8d4ca);
    for (const [dx, dz, ry] of [[0, B / 2, 0], [0, -B / 2, 0], [B / 2, 0, Math.PI / 2], [-B / 2, 0, Math.PI / 2]] as const)
      for (let k = 0; k < 6; k++) this.box(1.4, 0.04, 0.12, lv, dx, by + 2.1 + k * 0.22, LEN / 2 - B / 2 - 0.2 + dz, ry, false);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) this.box(0.2, 1.5, 0.2, trim, (dx * B) / 2.1, by + 2.0, LEN / 2 - B / 2 - 0.2 + (dz * B) / 2.1, 0, false);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(B * 0.82, 2.6, 4), roofM);
    cap.rotation.y = Math.PI / 4;
    cap.position.set(0, by + 3.5 + 1.3, LEN / 2 - B / 2 - 0.2);
    cap.castShadow = true;
    this.root.add(cap);
    // the bell, on its yoke
    this.bell = new THREE.Group();
    this.bell.position.set(0, by + 3.3, LEN / 2 - B / 2 - 0.2);
    const bellG = new THREE.LatheGeometry(
      [[0.05, 0], [0.42, 0.02], [0.4, 0.1], [0.33, 0.3], [0.3, 0.55], [0.24, 0.66], [0.0, 0.7]].map(([x, y]) => new THREE.Vector2(x, y - 0.7)),
      20,
    );
    const bell = new THREE.Mesh(bellG, std(0x7a6034, { metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide }));
    this.bell.add(bell);
    this.box(0.9, 0.12, 0.14, wood, 0, 0, 0, 0, false, this.bell);
    this.root.add(this.bell);

    // inside: pews either side of an aisle, the organ, a lectern, oil lamps
    for (let i = 0; i < 6; i++) {
      const z = -2.6 + i * 1.15;
      for (const s of [-1, 1]) {
        this.box(2.6, 0.45, 0.4, wood, s * 2.0, fy, z);
        this.box(2.6, 0.5, 0.06, wood, s * 2.0, fy + 0.45, z + 0.2, 0, false);
      }
    }
    this.box(1.3, 1.25, 0.6, std(0x4a2e20, { roughness: 0.6 }), 2.6, fy, -LEN / 2 + 0.5);
    this.box(0.6, 1.1, 0.5, wood, 0, fy + 0.3, -LEN / 2 + 1.2);
    this.box(W - 0.4, 0.3, 2, wood, 0, fy, -LEN / 2 + 1.1, 0, false);
    for (const [x, z] of [[-W / 2 + 0.4, -2], [W / 2 - 0.4, 1.5], [0, -LEN / 2 + 1.1]] as const) {
      const l = new THREE.PointLight(0xffb870, 1.1, 8, 1.6);
      l.position.set(x, fy + 1.9, z);
      this.root.add(l);
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffc070 }));
      flame.position.copy(l.position);
      this.root.add(flame);
    }

    // the graveyard: headstones in rows, a cast-iron fence, a yew
    const stone = std(0x8c8a84, { roughness: 1 });
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 5; c++) {
        const x = -12 + c * 1.8 + (r % 2) * 0.4;
        const z = 10 + r * 2.2;
        const h = 0.6 + ((r * 5 + c) % 3) * 0.18;
        const g = this.box(0.6, h, 0.12, stone, x, this.G(x, z) - 0.05, z, ((r + c) % 3 - 1) * 0.08, false);
        void g;
      }
    for (let i = 0; i < 22; i++) this.beam(new THREE.Vector3(-14 + i * 0.5, this.G(-14 + i * 0.5, 8.4), 8.4), new THREE.Vector3(-14 + i * 0.5, this.G(-14 + i * 0.5, 8.4) + 1.1, 8.4), 0.02, std(0x1e1e1e, { metalness: 0.6 }));

    // Ruth: seventy-three, cardigan, long skirt, white hair up. Owen: forties, work coat.
    this.ruth = this.person({ sex: "f", skin: 0, hair: "buns", hairColor: 0xdedad2, top: 0x7a5a6a, sleeves: true, pants: 0x3a3440, boots: false, shoes: 0x2a2220, jacket: 0x6a4a5a, height: 0.93, width: 0.98 }, -1.2, -1.4, 0);
    this.owen = this.person({ sex: "m", skin: 2, hair: "beard", hairColor: 0x5a4030, top: 0x5a4a3a, sleeves: true, pants: 0x2e3440, boots: true, shoes: 0x2a2018, jacket: 0x3e4a3a, height: 1.02, width: 1.06 }, 1.0, DOOR_Z - 1.5, 0);
  }
}

export const chapel = new Chapel();
