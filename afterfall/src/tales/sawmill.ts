// STORY 13: THE SAWMILL. Dunning Brothers Lumber, far east, under the ridge.
// Cal and Wade Dunning ran their father's mill for twenty years without
// agreeing about anything. Now there are Hollows nesting in the log deck,
// a valley that needs boards for its walls, and an old wigwam burner that
// hasn't been lit since the seventies. Cal wants the mill running. Wade
// wants it all to burn, Hollows and all.
//
// Clear the log yard (fight between the stacks; the brute goes through
// them); eat on the green chain with two men who won't look at each other;
// then decide whose plan you back, and fight the night that comes for it:
// keep the saw running while the boards come off, or lure them into the
// burner and light it.
//
// A real small mill: a log deck, a head rig with a band saw in an open
// shed, the green chain where the boards come off, and a wigwam burner, the
// cone of steel 30 to 60 ft tall that small mills burned their slab wood in.

import * as THREE from "three";
import { enemies, player, sfx, toast } from "../ctx";
import { choose } from "../choice";
import type { Person } from "../people";
import type { Line } from "../script";
import { shootNearest, Tale } from "../storykit";
import { Fire } from "../fire";

const CAL = { name: "Cal", pitch: 0.86, rate: 1.0 };
const WADE = { name: "Wade", pitch: 0.78, rate: 0.95 };
const CA = (t: string): Line => ["TEO", t, CAL];
const WA = (t: string): Line => ["TEO", t, WADE];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const BURNER = { x: 16, z: -10, r: 6, h: 14 };
const SAW = { x: -6, z: 0 };
const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

class Sawmill extends Tale {
  readonly id = "sawmill";
  readonly title = "The Sawmill";
  readonly site = "sawmill" as const;
  cal!: Person;
  wade!: Person;
  private blade!: THREE.Mesh;
  private sawOn = false;
  private burn: Fire | null = null;
  private boards: THREE.Mesh[] = [];
  private t = 0;
  private shotT = 4;

  yard = this.fight({
    name: "The log yard",
    center: () => this.L(0, 0, 10),
    retry: () => this.L(-14, 0, 18),
    leash: 70,
    waves: [
      { kinds: ["hollow", "hollow", "hollow", "hollow"], at: () => [this.L(-4, 0, 12), this.L(4, 0, 14), this.L(8, 0, 9), this.L(-8, 0, 8)], rise: false, say: [R("In the log stacks. Sleeping standing up.")] },
      { kinds: ["brute"], ring: [10, 14], rise: false, delay: 1.5, hp: 1.3, say: [CA("The big one lives under the deck! Mind the logs, it throws them!")] },
      { kinds: ["runner", "runner", "hollow"], ring: [12, 18], rise: false, delay: 1.5 },
    ],
  });

  run = this.fight({
    name: "The saw runs",
    center: () => this.L(SAW.x, 0, SAW.z),
    retry: () => this.L(SAW.x + 6, 0, SAW.z + 6),
    leash: 60,
    hold: 80,
    protect: { name: "Cal", pos: () => this.cal.root.position.clone().add(this.C), hp: 140 },
    waves: [
      { kinds: ["hollow", "hollow", "hollow"], ring: [16, 22], delay: 2, say: [R("The saw's loud. Every one in the hills heard it.")] },
      { kinds: ["runner", "runner", "hollow"], ring: [16, 22], delay: 14 },
      { kinds: ["brute", "hollow", "hollow"], ring: [16, 22], delay: 16, say: [CA("Twelve boards! Keep 'em off me!")] },
      { kinds: ["hollow", "runner", "runner", "hollow"], ring: [14, 22], delay: 14 },
      { kinds: ["brute", "runner", "runner"], ring: [16, 22], delay: 14, say: [WA("Heads up, Cal! Two of the big ones!")] },
    ],
  });

  fire = this.fight({
    name: "The burner",
    center: () => this.L(BURNER.x, 0, BURNER.z),
    retry: () => this.L(BURNER.x - 14, 0, BURNER.z + 10),
    leash: 60,
    hold: 60,
    waves: [
      { kinds: ["hollow", "hollow", "hollow", "hollow"], ring: [18, 24], delay: 2, say: [WA("That's it, come on. Come to the noise. Come see the pretty fire.")] },
      { kinds: ["runner", "runner", "runner"], ring: [18, 24], delay: 12 },
      { kinds: ["brute", "brute", "hollow"], ring: [16, 22], delay: 14, say: [R("They're going in. Into the cone. All of them, after the noise.")] },
      { kinds: ["hollow", "hollow", "runner", "runner"], ring: [16, 22], delay: 12 },
    ],
  });

  constructor() {
    super();
    this.zones = [
      {
        at: () => this.L(0, 0, 4),
        r: 50,
        when: () => this.step === "",
        run: async () => {
          this.step = "yard";
          toast("Story · The Sawmill", 3600);
          await this.talk([
            R("A sawmill. And two men on the roof of the shed, arguing."),
            CA("—told you it'd bring them, the shouting—"),
            WA("—you're the one shouting— Hey! You! Down there! Watch the logs! Watch the logs!"),
          ]);
          void this.clearYard();
        },
      },
    ];
    this.beats = [
      {
        at: () => this.L(0, 1, 10),
        r: 4,
        label: "Clear the log yard",
        when: () => this.step === "yard" && this.yard.state === "idle",
        run: () => void this.clearYard(),
      },
      {
        at: () => this.L(SAW.x + 4, 1.2, SAW.z - 4),
        r: 2.6,
        label: "Eat on the green chain with them",
        when: () => this.step === "rest",
        run: async () => {
          this.cal.setBase("sitTalk", 0.6, 0.4);
          this.wade.setBase("sit", 0.6, 0.4);
          await this.rest(this.L(SAW.x + 4.6, 0.78, SAW.z - 4.6), this.L(SAW.x + 4.6, 0.78, SAW.z), [
            CA("Venison jerky. Wade's. It's the only thing he's ever made that's any good."),
            WA("Cal thinks a sawmill is going to save the world."),
            CA("The valley needs walls, Wade. Walls are boards. Boards come off a saw. It's not complicated."),
            WA("Every time that saw runs, every Hollow in three counties comes to watch. They live in Dad's log deck now. They sleep in it."),
            WA("So I say we fire the old burner. Haven't lit it since '74. Run the saw once, loud, bring them all, and put them in the cone. Then burn it."),
            CA("And burn the mill with it, when it catches. Like Dad's did in '74."),
            R("They've had this fight before. A lot."),
            WA("Twenty years. Dad left it to both of us. Worst thing he ever did."),
            CA("...You decide. You're the one with the axe and no opinions."),
          ]);
          this.step = "choose";
        },
      },
      {
        at: () => this.L(SAW.x + 4, 1.2, SAW.z - 4),
        r: 2.6,
        label: "Pick a plan",
        when: () => this.step === "choose",
        run: () => void this.decide(),
      },
      {
        at: () => this.L(SAW.x + 2, 1.2, SAW.z),
        r: 2.6,
        label: () => (this.flag("plan") === "burn" ? "Start the saw, loud" : "Start the saw"),
        when: () => this.step === "work" && this.run.state === "idle" && this.fire.state === "idle",
        run: () => void this.work(),
      },
    ];
  }

  private async clearYard() {
    if (this.yard.state === "on") return;
    const won = await this.yard.run();
    if (!won) return;
    this.step = "rest";
    this.place();
    await this.talk([WA("Well. You're handy."), CA("Come down off it, Wade, it's lunch. You. Come sit. We don't get visitors who aren't dead.")]);
  }

  private async decide() {
    this.busy = true;
    const pick = await choose("The Dunnings", "Cal's plan: run the saw, cut boards for the valley's walls", "Wade's plan: lure them into the burner and light it");
    this.busy = false;
    this.setFlag("plan", pick === 0 ? "saw" : "burn");
    await this.talk(
      pick === 0
        ? [Y("Run the saw. The valley needs the boards more than we need quiet."), CA("Ha! Wade, get the rifle up on the roof."), WA("...Fine. But I'm saying 'told you' after.")]
        : [Y("Light the burner. Bring them in and end the nest."), WA("Now you're talking. Cal, run the saw. Just loud. Just once."), CA("If the mill catches I'm saying 'told you' first.")],
    );
    this.step = "work";
    this.place();
  }

  private async work() {
    this.sawOn = true;
    sfx.hit(true);
    if (this.flag("plan") === "saw") {
      const stack = setInterval(() => {
        if (this.run.state !== "on") return clearInterval(stack);
        const b = this.boards.find((x) => !x.visible);
        if (b) b.visible = true;
      }, 6500);
      const won = await this.run.run();
      clearInterval(stack);
      this.sawOn = false;
      if (!won) return;
      for (const b of this.boards) b.visible = true;
      await this.talk([CA("Twelve boards. Two-by-tens, true as a ruler. That's a wall, Wade. That's a section of wall."), WA("...It's a good wall."), CA("Did you just—"), WA("Don't.")]);
    } else {
      // the burner: they follow the noise inside the cone; when the hold ends, it goes up
      const won = await this.fire.run();
      this.sawOn = false;
      if (!won) return;
      this.burn = new Fire({ size: 3, smoke: 3, logs: true, stones: false, light: 4, lightRange: 30 });
      this.burn.group.position.set(BURNER.x, this.G(BURNER.x, BURNER.z) + 0.4, BURNER.z);
      this.root.add(this.burn.group);
      for (const e of [...enemies.list]) if (e.pos.distanceTo(this.L(BURNER.x, 0, BURNER.z)) < 14) enemies.finish(e);
      toast("The burner goes up with a roar you feel in your teeth.", 3600);
      await this.talk([WA("There. There it is. Dad, look at that. Fifty years and it still draws."), CA("...The mill didn't catch."), WA("Told you."), CA("You told me nothing, you said it'd be fine and hoped.")]);
    }
    this.step = "done-ish";
    await this.complete("sawmill", [R("Twenty years without agreeing. They agreed on lunch.")]);
  }

  protected place() {
    if (!this.cal) return;
    const s = this.step;
    const roof = s === "" || s === "yard";
    this.cal.root.position.set(SAW.x + 3.6, roof ? this.G(SAW.x, SAW.z) + 4.4 : this.G(SAW.x + 3.6, SAW.z - 4.6) + 0.78, roof ? SAW.z - 1 : SAW.z - 4.6);
    this.wade.root.position.set(SAW.x + 5.6, roof ? this.G(SAW.x, SAW.z) + 4.4 : this.G(SAW.x + 5.6, SAW.z - 4.6) + 0.78, roof ? SAW.z + 1 : SAW.z - 4.6);
    this.cal.root.rotation.y = this.wade.root.rotation.y = 0;
    this.cal.setBase(roof ? "idle" : "sit", 0.6, 0.4);
    this.wade.setBase(roof ? "idle" : "sit", 0.6, 0.4);
    if (s === "work") {
      this.cal.root.position.set(SAW.x + 1.2, this.G(SAW.x, SAW.z), SAW.z + 1.2);
      this.wade.root.position.set(SAW.x + 2, this.G(SAW.x, SAW.z) + 4.4, SAW.z);
      this.cal.setBase("idle");
      this.wade.setBase("idle");
    }
  }

  protected tick(dt: number) {
    this.t += dt;
    if (this.blade) this.blade.rotation.z += dt * (this.sawOn ? 40 : 0);
    if (this.run.state === "on" || this.fire.state === "on") {
      this.shotT -= dt;
      if (this.shotT <= 0) {
        this.shotT = 5 + Math.random() * 3;
        shootNearest(this.wade.root.position.clone().add(this.C).add(new THREE.Vector3(0, 1.4, 0)), player.pos, 30, 3);
      }
    }
  }

  protected build() {
    const gy = this.G(0, 0);
    const bark = std(0x5a4632, { roughness: 1 });
    const endgrain = std(0xc8a878, { roughness: 0.9 });
    const tin = std(0x7a7e80, { metalness: 0.5, roughness: 0.6 });
    const timber = std(0x8a6a48, { roughness: 0.9 });
    // the log deck: stacked logs in a yard, end grain showing
    for (let s = 0; s < 4; s++)
      for (let r = 0; r < 3; r++)
        for (let k = 0; k < 4 - r; k++) {
          const x = -9 + s * 6;
          const z = 8 + k * 0.62 + r * 0.31;
          const y = this.G(x, z) + 0.3 + r * 0.54;
          const log = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 5, 10), [bark, endgrain, endgrain]);
          log.rotation.z = Math.PI / 2;
          log.position.set(x, y, z + 2);
          log.castShadow = log.receiveShadow = true;
          this.root.add(log);
        }
    for (let s = 0; s < 4; s++) this.block(5, 1.6, 2.6, -9 + s * 6, this.G(-9 + s * 6, 11), 11);
    // the head rig shed: open sides, a tin roof on posts, the band saw and carriage
    const sx = SAW.x, sz = SAW.z;
    for (const [px, pz] of [[-5, -3], [5, -3], [-5, 3], [5, 3]] as const) this.beam(new THREE.Vector3(sx + px, gy, sz + pz), new THREE.Vector3(sx + px, gy + 4.2, sz + pz), 0.15, timber);
    this.box(11, 0.15, 7, tin, sx, gy + 4.2, sz);
    this.box(9, 0.4, 1.4, std(0x4a4a48, { metalness: 0.5 }), sx, gy, sz + 1.2);
    this.box(1.6, 2.8, 0.6, std(0x3a5a3a, { metalness: 0.5, roughness: 0.5 }), sx + 2, gy, sz - 0.4);
    this.blade = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.04, 28), std(0xc8ccd0, { metalness: 0.9, roughness: 0.25 }));
    this.blade.rotation.x = Math.PI / 2;
    this.blade.position.set(sx + 2, gy + 1.8, sz + 0.2);
    this.root.add(this.blade);
    // the green chain: a long table of rollers where boards come off
    this.box(2.2, 0.78, 8, timber, sx + 4.6, gy, sz - 4.6 + 2);
    for (let i = 0; i < 12; i++) {
      const b = this.box(0.25, 0.05, 3.6, std(0xd8b888, { roughness: 0.8 }), sx + 4.0 + (i % 4) * 0.28, gy + 0.78 + Math.floor(i / 4) * 0.06, sz - 3, 0, false);
      b.visible = false;
      this.boards.push(b);
    }
    // the wigwam burner: a steel cone, 14 m, open screen dome on top, a feed conveyor
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(BURNER.r * 0.45, BURNER.r, BURNER.h, 24, 1, true), std(0x6a4a3a, { metalness: 0.6, roughness: 0.75, side: THREE.DoubleSide }));
    cone.position.set(BURNER.x, this.G(BURNER.x, BURNER.z) + BURNER.h / 2, BURNER.z);
    cone.castShadow = cone.receiveShadow = true;
    this.root.add(cone);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(BURNER.r * 0.45, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a3a3a, wireframe: true }));
    dome.position.set(BURNER.x, this.G(BURNER.x, BURNER.z) + BURNER.h, BURNER.z);
    this.root.add(dome);
    // a wide door low on the side, where they'll go in
    this.box(3, 3.2, 0.3, std(0x1a1210), BURNER.x - BURNER.r * 0.7, this.G(BURNER.x, BURNER.z), BURNER.z + BURNER.r * 0.7, -0.78, false);
    this.beam(new THREE.Vector3(sx + 5, gy + 3, sz - 2), new THREE.Vector3(BURNER.x - 2, this.G(BURNER.x, BURNER.z) + 9, BURNER.z + 1), 0.5, tin);
    // sawdust and slab wood heaps
    const dust = new THREE.Mesh(new THREE.ConeGeometry(3, 1.6, 16), std(0xb89a6a, { roughness: 1 }));
    dust.position.set(sx + 8, gy + 0.8, sz + 6);
    this.root.add(dust);

    // Cal: suspenders, a hard hat. Wade: a hunting jacket, older, a rifle.
    this.cal = this.person({ sex: "m", skin: 0, hair: "buzzed", hairColor: 0x6a4a2a, top: 0x8a3a2a, sleeves: true, pants: 0x3a4a5a, boots: true, shoes: 0x3a2a1a, height: 1.02, width: 1.08 }, SAW.x + 3.6, SAW.z - 1, 0);
    this.wade = this.person({ sex: "m", skin: 0, hair: "beard", hairColor: 0x7a6a5a, top: 0x4a5a3a, sleeves: true, pants: 0x4a4a3a, boots: true, shoes: 0x3a2a1a, jacket: 0x8a5a2a, height: 1.0, width: 1.06 }, SAW.x + 5.6, SAW.z + 1, 0);
  }
}

export const sawmill = new Sawmill();
