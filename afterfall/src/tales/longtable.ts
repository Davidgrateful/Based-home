// STORY 20: THE LONG TABLE. The meadow below the valley camp.
// Everyone you found out there comes in for one night. Marta brings the
// quarry's last dynamite for the fireworks nobody asked for; Sully brings
// perch; Coach brings the team; Lou brings his father's lamp. Who actually
// turns up depends on what you chose with each of them. Ines wants a table
// long enough for all of them, and it's never been done, and the noise of
// a hundred people eating carries a long way.
//
// Build the table with them (carry boards, set lanterns); hold the meadow
// against the biggest night yet, with whoever you brought standing with
// you; and then sit down. That's the last beat. You just sit down and eat.
//
// The table: trestles and planks, end to end, forty metres of it under
// string lights on poles, the way a harvest supper or a church picnic is
// laid out; benches both sides.

import * as THREE from "three";
import { player, toast } from "../ctx";
import { save } from "../save";
import type { Person } from "../people";
import type { Line } from "../script";
import { campfire, shootNearest, Tale, TALES } from "../storykit";

const INES = { name: "Ines", pitch: 1.0, rate: 1.0 };
const I = (t: string): Line => ["INES", t, INES];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];
const V = (name: string, pitch: number, t: string): Line => ["TEO", t, { name, pitch, rate: 1 }];

const NEED = 8; // stories finished before the valley can gather
const LEN = 40;
const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
const isDone = (id: string) => save.flags[id] === "done";

/** Who sits at the table: one line each, picked by what you chose out there. */
function guests(): { who: string; pitch: number; line: string; fights: boolean }[] {
  const f = (k: string) => save.flags[k];
  const g: { who: string; pitch: number; line: string; fights: boolean }[] = [];
  if (isDone("quarry")) g.push({ who: "Marta", pitch: 0.9, line: "I brought dynamite. For after. Don't look at me like that.", fights: true });
  if (isDone("transmitter")) g.push({ who: "Abel", pitch: 0.85, line: "The relay's on. If anyone else is out there, tonight they'll hear us laughing.", fights: false });
  if (isDone("chapel")) g.push({ who: "Ruth", pitch: 1.1, line: f("chapel.bell") === "ring" ? "I rang the bell before I left. Let them all know there's a supper." : "Grace, then. Quietly. For the ones who aren't here.", fights: false });
  if (isDone("motel")) g.push({ who: "Nadia", pitch: 1.12, line: "Kai made a pie. It's mostly crust. Tell him it's perfect.", fights: false });
  if (isDone("orchard")) g.push({ who: "Pearl", pitch: 1.16, line: "Cider. The first pressing. Don't drink it fast.", fights: false });
  if (isDone("medevac")) g.push({ who: "Tamsin", pitch: 1.08, line: f("medevac.recorder") === "taken" ? "I brought the recorder. Not tonight. But one day, in a room, I'll play it." : "Tamsin Hart died in a crash, officially. She came to supper anyway.", fights: true });
  if (isDone("gym")) g.push({ who: "Coach Pruitt", pitch: 0.82, line: f("gym.team") === "fight" ? "My kids are on the east fence. Knees bent. It's all legs." : "My kids are playing a pickup game behind the tents. First game in two months.", fights: f("gym.team") === "fight" });
  if (isDone("boathouse")) g.push({ who: "Sully", pitch: 0.76, line: "Perch for forty. Bea cleaned them. Bea's never going to forgive me.", fights: false });
  if (isDone("sawmill")) g.push({ who: "Wade", pitch: 0.78, line: "Cal built the table. I built the benches. You can tell which is better.", fights: true });
  if (isDone("substation")) g.push({ who: "Gus", pitch: 0.96, line: f("substation.feeder") === "valley" ? "See those lights on the poles? That's my feeder. Dale would cry." : "The clinic fridge is humming. It's the best sound in the valley.", fights: false });
  if (isDone("hospital")) g.push({ who: "Dr. Varga", pitch: 0.94, line: f("hospital.bitten") === "tried" ? "Paul's here. One arm. He's alive. I'm writing everything down." : "I'm off shift. First time in sixty days. Pass the cider.", fights: false });
  if (isDone("drivein")) g.push({ who: "Lou", pitch: 0.8, line: f("drivein.starlite") === "showing" ? "It's Friday. The Starlite's showing a western, forty miles off. Every Hollow in the county is watching it instead of us." : "I brought my father's lamp. After supper, we're putting a picture on the tent.", fights: false });
  if (isDone("railyard")) g.push({ who: "Pia", pitch: 1.04, line: f("railyard.flatcar") === "food" ? "Forty tons of tins. Tonight it's peaches for everyone." : "No peaches. We burned the peaches. And a hundred-year-old bridge. Worth it.", fights: true });
  if (isDone("observatory")) g.push({ who: "Noor", pitch: 1.06, line: "Look up after the fireworks. The belt's rising. Fourteen hundred light years, and it doesn't know yet.", fights: false });
  if (isDone("barracks")) g.push({ who: "Hanna", pitch: 0.98, line: f("barracks.hanna") === "valley" ? "Somebody from the road sat next to me. She didn't say anything. She passed the bread." : "(on the radio, crackling) Post 9 to the valley. Quiet up here. Eat something for me.", fights: f("barracks.hanna") === "valley" });
  return g;
}

class LongTable extends Tale {
  readonly id = "longtable";
  readonly title = "The Long Table";
  readonly site = "longtable" as const;
  ines!: Person;
  private lanterns: THREE.Mesh[] = [];
  private planks: THREE.Mesh[] = [];
  private set = 0;
  private told = 0;
  private shotT = 2;
  private crowd: Person[] = [];

  night = this.fight({
    name: "The longest night",
    center: () => this.L(0, 0, 0),
    retry: () => this.L(0, 0, 6),
    leash: 70,
    hold: 120,
    protect: { name: "The table", pos: () => this.L(0, 0, 0), hp: 320 },
    waves: [
      { kinds: ["hollow", "hollow", "hollow", "hollow", "runner"], ring: [26, 34], delay: 2, say: [R("Here they come. They heard us. Of course they heard us.")] },
      { kinds: ["runner", "runner", "runner", "runner"], ring: [26, 34], delay: 14 },
      { kinds: ["brute", "hollow", "hollow", "hollow"], ring: [24, 32], delay: 16, say: [I("Everyone who can hold something, hold it! Everyone who can't, under the table!")] },
      { kinds: ["shaman", "shaman", "runner", "runner", "runner"], ring: [26, 34], delay: 16 },
      { kinds: ["brute", "brute", "hollow", "hollow", "runner", "runner"], ring: [24, 32], delay: 18, say: [R("This is the big one. Hold. Everybody hold.")] },
      { kinds: ["thing", "thing", "thing", "thing", "runner", "runner"], ring: [24, 32], delay: 16 },
      { kinds: ["brute", "brute", "brute"], ring: [26, 30], delay: 18, say: [R("Three of the big ones. Together. They came for the noise."), I("Then give them some.")] },
    ],
  });

  private count() {
    return TALES.filter((t) => t.id !== this.id && isDone(t.id)).length;
  }

  constructor() {
    super();
    this.zones = [
      {
        at: () => this.L(0, 0, 0),
        r: 30,
        when: () => this.step === "" && this.count() >= NEED,
        run: async () => {
          this.step = "build";
          toast("Story · The Long Table", 3600);
          await this.talk([
            I("There you are. Look. Look who's here. People keep walking up the road with food and saying your name."),
            I("I want a table. One table. Long enough for everybody. We've never done it; it's too loud; it brings them. I want it anyway."),
            R("Ines wants a party. Somebody write down the date."),
            I("Carry boards. Hang lanterns. Then we eat, and if they come, we stand up, and then we sit back down and eat some more."),
          ]);
        },
      },
      {
        at: () => this.L(0, 0, 0),
        r: 24,
        when: () => this.step === "" && this.count() < NEED && performance.now() - this.told > 60000,
        run: () => {
          this.told = performance.now();
          toast(`A long table, half-built, in the meadow. Ines is waiting for more of the valley's neighbours (${this.count()}/${NEED} found).`, 5200);
        },
      },
    ];
    this.beats = [
      ...[0, 1, 2, 3].map((i) => ({
        at: () => this.L(-LEN / 2 + 5 + i * 10, 1, 1.6),
        r: 2.4,
        label: `Lay the planks (${i + 1}/4)`,
        when: () => this.step === "build" && !this.planks[i].visible,
        run: async () => {
          for (let k = i * 3; k < i * 3 + 3; k++) if (this.lanterns[k]) this.lanterns[k].visible = true;
          this.planks[i].visible = true;
          this.set++;
          if (this.set >= 4) {
            this.step = "hold";
            this.place();
            await this.talk([I("That's a table. That's forty metres of table. ...And there's the first scream from the tree line. Right on time."), R("Up. Everybody up.")]);
            void this.hold();
          }
        },
      })),
      {
        at: () => this.L(0, 1, 2),
        r: 3,
        label: "Hold the meadow",
        when: () => this.step === "hold" && this.night.state === "idle",
        run: () => void this.hold(),
      },
      {
        at: () => this.L(1, 1, 1.4),
        r: 2.6,
        label: "Sit down and eat",
        when: () => this.step === "feast",
        run: () => void this.feast(),
      },
    ];
  }

  private async hold() {
    if (this.night.state === "on") return;
    const won = await this.night.run();
    if (!won) return;
    this.step = "feast";
    this.place();
    await this.talk([I("...Is that it? Is that all of them?"), R("That's all of them. Tonight. Sit down, Ines. Sit down, sleeper.")]);
  }

  private async feast() {
    const g = guests();
    const lines: Line[] = [I("Everybody sit. Everybody. Even you, Marta, put that down.")];
    for (const x of g) lines.push(V(x.who, x.pitch, x.line));
    lines.push(
      R("Look at it. Forty metres of people who were alone two months ago."),
      Y("You kept saying one day we'd eat at a table."),
      R("I did. I thought I was lying. ...Pass the bread."),
      I("A toast. To the ones who aren't here. And to the ones who walked up the road tonight. And to the sleeper, who went and knocked on every door."),
    );
    await this.rest(this.L(1, 0.45, 1.4), this.L(1, 0.8, 0), lines);
    await this.complete("longtable", [R("We ate. That's the whole story. We sat down at a long table, and we ate.")]);
  }

  protected place() {
    if (!this.ines) return;
    const s = this.step;
    const seated = s === "feast" || this.done;
    this.ines.root.position.set(-1, this.G(-1, seated ? 1.4 : 3.4) + (seated ? 0.45 : 0), seated ? 1.4 : 3.4);
    this.ines.root.rotation.y = Math.PI;
    this.ines.setBase(seated ? "sitTalk" : "idle", 0.6, 0.4);
    // the guests: one figure per story you finished, along the benches when you eat
    const n = Math.min(this.crowd.length, this.count());
    this.crowd.forEach((p, i) => {
      p.root.visible = i < n && s !== "";
      const side = i % 2 ? -1 : 1;
      const x = -LEN / 2 + 3 + Math.floor(i / 2) * 2.4;
      p.root.position.set(x, this.G(x, side * 1.4) + (seated ? 0.45 : 0), side * (seated ? 1.4 : 4));
      p.root.rotation.y = side > 0 ? Math.PI : 0;
      p.setBase(seated ? (i % 3 ? "sit" : "sitTalk") : "idle", 0.6, 0.4);
    });
    for (const pl of this.planks) pl.visible = pl.visible || (s !== "" && s !== "build");
    for (const l of this.lanterns) l.visible = l.visible || (s !== "" && s !== "build");
  }

  protected tick(dt: number) {
    if (this.night.state === "on") {
      // whoever came to fight stands with you
      const fighters = guests().filter((x) => x.fights).length;
      this.shotT -= dt;
      if (this.shotT <= 0 && fighters > 0) {
        this.shotT = Math.max(1.2, 6 / fighters) + Math.random();
        const from = this.crowd[Math.floor(Math.random() * Math.max(1, Math.min(this.crowd.length, fighters)))];
        if (from) shootNearest(from.root.position.clone().add(this.C).add(new THREE.Vector3(0, 1.4, 0)), player.pos, 30, 3);
      }
    }
  }

  protected build() {
    const wood = std(0x8a6a48, { roughness: 0.9 });
    const cloth = std(0xe8e0d0, { roughness: 0.95 });
    // the trestles are already out; the planks go on as you lay them
    for (let x = -LEN / 2 + 1; x <= LEN / 2 - 1; x += 2.5) {
      for (const s of [-1, 1]) this.beam(new THREE.Vector3(x, this.G(x, 0), s * 0.35), new THREE.Vector3(x, this.G(x, 0) + 0.74, 0), 0.05, wood);
      for (const z of [-1.4, 1.4]) this.box(0.08, 0.42, 0.08, wood, x, this.G(x, z), z, 0, false);
    }
    for (let i = 0; i < 4; i++) {
      const x = -LEN / 2 + 5 + i * 10;
      const pl = this.box(10, 0.06, 1.0, cloth, x, this.G(x, 0) + 0.74, 0, 0, false);
      pl.visible = false;
      this.planks.push(pl);
      for (const z of [-1.4, 1.4]) this.box(10, 0.06, 0.32, wood, x, this.G(x, z) + 0.42, z, 0, false);
    }
    this.block(LEN, 0.8, 1.2, 0, this.G(0, 0), 0);
    // string lights on poles down both sides: a warm bulb every couple of metres
    const bulb = new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffc070, emissiveIntensity: 2 });
    for (let k = 0; k < 12; k++) {
      const x = -LEN / 2 + 2 + k * (LEN - 4) / 11;
      const z = k % 2 ? 3.2 : -3.2;
      this.beam(new THREE.Vector3(x, this.G(x, z), z), new THREE.Vector3(x, this.G(x, z) + 3.2, z), 0.05, wood);
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), bulb);
      b.position.set(x, this.G(x, z) + 3.15, z);
      b.visible = false;
      this.root.add(b);
      this.lanterns.push(b);
    }
    for (let k = 0; k < 3; k++) {
      const l = new THREE.PointLight(0xffc070, 1.2, 18, 1.6);
      l.position.set(-LEN / 3 + k * (LEN / 3), this.G(0, 0) + 3, 0);
      this.root.add(l);
    }
    campfire(this.root, new THREE.Vector3(0, this.G(0, 8), 8), [new THREE.Vector3(1.2, this.G(1.2, 9), 9)]);
    // bowls and jugs down the table, set when it's laid
    for (let i = 0; i < 16; i++) {
      const x = -LEN / 2 + 2 + i * 2.4;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.08, 0.07, 10), std(0xd8c8a8, { roughness: 0.5 }));
      bowl.position.set(x, this.G(x, 0) + 0.81, (i % 2 ? 0.3 : -0.3));
      this.root.add(bowl);
    }

    // Ines, and the crowd: a dozen of the valley's people, dressed as they came
    this.ines = this.person({ sex: "f", skin: 2, hair: "long", hairColor: 0x2a1a10, top: 0x5a6a4a, sleeves: true, pants: 0x3a3a40, boots: true, shoes: 0x2a2a20, jacket: 0x6a5a4a, height: 0.97, width: 0.98 }, -1, 3.4, Math.PI);
    const tops = [0x8a3a2a, 0x3a5a7a, 0x6a6a3a, 0x7a5a8a, 0x3a6a5a, 0xb08040, 0x5a4a3a, 0x2a3a5a];
    const hair = ["buzzed", "long", "beard", "buns", "simpleparted", "buzzedfemale"] as const;
    for (let i = 0; i < 12; i++) {
      const p = this.person({ sex: i % 2 ? "f" : "m", skin: i % 4, hair: hair[i % hair.length], hairColor: [0x1a1410, 0x5a4a3a, 0x8a6a4a, 0xc8c0b8][i % 4], top: tops[i % tops.length], sleeves: true, pants: 0x2a2a30, boots: i % 3 === 0, shoes: 0x2a2a20, height: 0.92 + (i % 5) * 0.03, width: 0.92 + (i % 4) * 0.05 }, 0, 0, 0);
      p.root.visible = false;
      this.crowd.push(p);
    }
  }
}

export const longtable = new LongTable();
