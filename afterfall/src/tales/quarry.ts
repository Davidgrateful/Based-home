// STORY 5: THE QUARRY. Kessler Aggregate, east of the valley.
// Marta Kowal ran the crusher here for fourteen years. When the radio went
// she brought her two kids and anyone from the shift who'd come, and put a
// pit wall at their backs. Her brother Tomasz took the water truck for help
// eight days ago. Every afternoon at four she burns a tyre so he can find
// his way back. Every night there are more of them at the gate.
//
// Brace the gate; eat with them before dark; hold the gate through the
// night's push (she shoots from the office roof; so does Hale, if she came);
// and then the last one at the gate is wearing a hi-vis vest.

import * as THREE from "three";
import { toast } from "../ctx";
import { choose } from "../choice";
import { mutate } from "../monsters";
import type { Person } from "../people";
import type { Line } from "../script";
import { campfire, shootNearest, sleep, Tale } from "../storykit";
import { Fire } from "../fire";
import { save } from "../save";

const MARTA = { name: "Marta", pitch: 0.92, rate: 1.0 };
const ANA = { name: "Ana", pitch: 1.35, rate: 1.08 };
const BEN = { name: "Ben", pitch: 1.45, rate: 1.1 };
const HALEV = { name: "Hale", pitch: 0.84, rate: 0.92 };
const M = (t: string): Line => ["INES", t, MARTA];
const A = (t: string): Line => ["WREN", t, ANA];
const B = (t: string): Line => ["WREN", t, BEN];
const HL = (t: string): Line => ["INES", t, HALEV];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const GATE_Z = -27;
const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

class Quarry extends Tale {
  readonly id = "quarry";
  readonly title = "The Quarry";
  readonly site = "quarry" as const;
  marta!: Person;
  ana!: Person;
  ben!: Person;
  hale!: Person;
  tomasz!: Person;
  private braces: THREE.Object3D[] = [];
  private shotT = 0;
  private haleT = 2;
  private signal!: Fire;

  get haleHere() {
    return this.flagOf("lookout", "went") === "quarry";
  }
  private flagOf(tale: string, k: string) {
    return save.flags[`${tale}.${k}`];
  }

  gate = this.fight({
    name: "The gate",
    center: () => this.L(0, 0, GATE_Z + 4),
    retry: () => this.L(2, 0, 4),
    leash: 70,
    hold: 95,
    protect: { name: "Gate", pos: () => this.L(0, 0, GATE_Z), hp: 200 },
    waves: [
      { kinds: ["hollow", "hollow", "hollow", "hollow"], at: () => [-6, -2, 2, 6].map((x) => this.L(x, 0, GATE_Z - 18)), rise: false, delay: 3, say: [M("Here they come. Same as every night. Straight at the gate.")] },
      { kinds: ["runner", "runner", "runner"], at: () => [-10, 0, 10].map((x) => this.L(x, 0, GATE_Z - 24)), rise: false, delay: 16 },
      { kinds: ["hollow", "hollow", "brute"], at: () => [-5, 5, 0].map((x) => this.L(x, 0, GATE_Z - 20)), rise: false, delay: 18, say: [M("Big one! He'll go through the pallets like paper — stop him short!")] },
      { kinds: ["shaman", "hollow", "hollow", "runner"], at: () => [0, -8, 8, 3].map((x) => this.L(x, 0, GATE_Z - 26)), rise: false, delay: 20, say: [R("The one at the back's calling the others. Get to it.")] },
      { kinds: ["brute", "runner", "runner", "hollow", "hollow"], at: () => [0, -9, 9, -4, 4].map((x) => this.L(x, 0, GATE_Z - 22)), rise: false, delay: 18, say: [M("Last push. They always save the worst for the end of the night.")] },
    ],
  });

  constructor() {
    super();
    this.zones = [
      {
        at: () => this.L(0, 0, GATE_Z),
        r: 46,
        when: () => this.step === "",
        run: async () => {
          this.step = "brace";
          toast("Story · The Quarry", 3600);
          await this.talk([
            R("The black smoke. This is where it's coming from."),
            M("Far enough. Hands. ...You're not Tomasz. You're not a water truck either."),
            Y("We saw the smoke. Somebody on the ridge has been watching it for three days."),
            ...(this.haleHere ? [HL("Somebody on the ridge came to see for herself. Margaret Hale. I brought a rifle and no patience.")] : []),
            M("Marta Kowal. This is my quarry, and my kids, and whoever else is left of B shift. My brother went for help eight days ago."),
            M("They come every night. More every night. The gate won't hold another one like last night. If you're staying, brace it. Pallets are by the office."),
          ]);
          this.place();
        },
      },
    ];
    const brace = (i: number, x: number) => ({
      at: () => this.L(x, 0.8, GATE_Z + 1.4),
      r: 2.2,
      label: "Brace the gate",
      when: () => this.step === "brace" && !this.flag(`b${i}`),
      run: async () => {
        this.busy = true;
        this.setFlag(`b${i}`, true);
        this.braces[i].visible = true;
        await sleep(600);
        this.busy = false;
        const n = [0, 1, 2].filter((k) => this.flag(`b${k}`)).length;
        if (n < 3) toast(`Gate braced · ${n}/3`, 2000);
        else {
          this.step = "rest";
          await this.talk([M("That'll hold better than it did. Not forever. Come and eat. They don't come till it's full dark."), R("She's right. Eat while you can.")]);
        }
      },
    });
    this.beats = [
      brace(0, -3),
      brace(1, 0),
      brace(2, 3),
      {
        at: () => this.L(2, 0.6, 6),
        r: 2.8,
        label: "Eat with them at the fire",
        when: () => this.step === "rest",
        run: async () => {
          this.ana.setBase("sit", 0.7);
          this.ben.setBase("sit", 0.7);
          this.marta.setBase("sitTalk", 0.6);
          await this.rest(this.L(4.4, 0, 6.6), this.L(2, 0, 6), [
            M("Beans and the last of the venison. Ben, give the man a spoon. A clean one."),
            B("Is the lady in your radio real? Mum says you talk to the air."),
            R("I'm real, Ben. I'm just a long way off. I can hear you fine."),
            B("Whoa."),
            A("Can you see us? From where you are?"),
            R("No, Ana. I wish I could. Tell me what you see."),
            A("The fire. And Mum. And the big wall. And the stars come out over it like someone's turning them on."),
            M("Fourteen years I ran that crusher. Every rock in this county's road went through my hands. Now I count them at night. Keeps my head straight."),
            M("Tomasz took the water truck to the highway. Eight days. He'd have come back by now if he could."),
            Y("You keep the smoke going anyway."),
            M("Four o'clock. Every day. If he's out there he'll see it. ...Kids, to the tent. Now. Shoes on."),
            R("Listen. That's not the wind."),
          ]);
          this.step = "hold";
          this.place();
          await this.talk([M("Get to the gate. Don't let them through the pallets. I'll be on the roof.")]);
          void this.hold();
        },
      },
      {
        at: () => this.L(0, 0.8, GATE_Z + 3),
        r: 3,
        label: "Hold the gate",
        when: () => this.step === "hold" && this.gate.state === "idle",
        run: () => void this.hold(),
      },
      {
        at: () => this.tomasz.root.position.clone().add(this.C).add(new THREE.Vector3(0, 1.2, 0)),
        r: 4,
        label: "The one in the vest",
        when: () => this.step === "tomasz",
        run: () => void this.lastOne(),
      },
    ];
  }

  private async hold() {
    if (this.gate.state === "on") return;
    const won = await this.gate.run();
    if (!won) {
      for (const b of this.braces) b.visible = true;
      return;
    }
    this.step = "tomasz";
    this.place();
    await this.talk([
      R("That's the last of them. ...No. One more. At the gate. It isn't coming in."),
      M("Orange vest. Kessler Aggregate. That's — oh God. That's a work vest."),
    ]);
  }

  private async lastOne() {
    this.busy = true;
    await this.talk([
      M("Tomasz. Tomek. It's Marta. It's me."),
      R("He's not moving. He came back to the smoke. Some part of him came back to the smoke."),
      M("I can't. I can't do it and I can't leave him at my gate."),
    ]);
    this.busy = true;
    const pick = await choose("Tomasz", "Do it for her, quickly", "Let him walk away");
    this.busy = false;
    this.setFlag("tomasz", pick === 0 ? "rest" : "walk");
    if (pick === 0) {
      await this.talk([Y("Go inside, Marta. Be with the kids. I've got him.")]);
      await sleep(400);
      void this.tomasz.play("die", 1, true);
      await sleep(1400);
      await this.talk([R("It was quick. He didn't know."), M("...Thank you. I'll put him under the big wall in the morning. He liked the view from up there.")]);
    } else {
      await this.talk([Y("He came home, Marta. He found the smoke. Let him go."), M("Go on, Tomek. Go on.")]);
      this.tomasz.setBase("walk", 0.7);
      await this.walkTo(this.tomasz, 0, GATE_Z - 60, 0.9);
      this.tomasz.root.visible = false;
      await this.talk([M("I'll keep burning the tyre. Every day at four. In case.")]);
    }
    this.signal.lit = false;
    await this.complete("quarry", [R("Fourteen years of roads went through her hands. She'll get them somewhere safe. She doesn't need us for that.")]);
  }

  protected place() {
    if (!this.marta) return;
    const s = this.step;
    for (const [i, b] of this.braces.entries()) b.visible = !!this.flag(`b${i}`) || s === "hold" || s === "tomasz" || this.done;
    this.hale.root.visible = this.haleHere;
    this.tomasz.root.visible = s === "tomasz";
    this.marta.root.position.set(s === "hold" || s === "tomasz" ? -12 : 1.5, s === "hold" ? 3.05 : 0, s === "hold" ? 8 : s === "" || s === "brace" ? GATE_Z + 4 : 4.4);
    if (s !== "hold") this.marta.root.position.y = this.G(this.marta.root.position.x, this.marta.root.position.z);
    this.marta.setBase("idle");
    this.marta.root.rotation.y = s === "hold" ? Math.PI : s === "" || s === "brace" ? Math.PI : 0.3;
    const kidsIn = s === "hold" || s === "tomasz";
    this.ana.root.visible = this.ben.root.visible = !kidsIn;
    this.ana.root.position.set(0.4, 0, 8.2);
    this.ben.root.position.set(-0.6, 0, 7.4);
    this.ana.setBase("idle");
    this.ben.setBase("idle");
    if (this.haleHere) {
      this.hale.root.position.set(-16, 3.05, 8);
      this.hale.root.rotation.y = Math.PI;
      this.hale.setBase("idle");
    }
    if (s === "tomasz") {
      this.tomasz.root.position.set(0, this.G(0, GATE_Z - 3), GATE_Z - 3);
      this.tomasz.root.rotation.y = 0;
      this.tomasz.setBase("idle", 0.5);
    }
  }

  protected tick(dt: number) {
    if (this.gate.state !== "on") return;
    this.shotT -= dt;
    if (this.shotT <= 0) {
      // Marta's pump shotgun from the office roof: slow, heavy
      this.shotT = 4.5 + Math.random() * 2;
      shootNearest(this.L(-12, 4.5, 8), this.L(0, 0, GATE_Z), 34, 2.5);
    }
    if (this.haleHere) {
      this.haleT -= dt;
      if (this.haleT <= 0) {
        this.haleT = 6 + Math.random() * 3;
        shootNearest(this.L(-16, 4.5, 8), this.L(0, 0, GATE_Z - 10), 60, 3);
      }
    }
  }

  protected build() {
    const rock = std(0x8a8378, { roughness: 1 });
    const rockDark = std(0x6e675e, { roughness: 1 });
    const pallet = std(0x9a8462, { roughness: 0.95 });
    const steel = std(0x6a6e70, { metalness: 0.6, roughness: 0.5 });
    const rust = std(0x7a4a2a, { metalness: 0.3, roughness: 0.8 });
    const white = std(0xd8d4c8, { roughness: 0.7 });
    const glass = std(0x1e262c, { roughness: 0.2, metalness: 0.3 });

    // the pit: two benches of blasted rock on three sides, the haul road in from the south
    const wall = (x: number, z: number, w: number, d: number, h: number, m: THREE.Material) => this.box(w, h, d, m, x, 0, z);
    for (const [s, x] of [[-1, -30], [1, 30]] as const) {
      wall(x, 2, 6, 52, 5, rock);
      wall(x + s * 5, 2, 5, 56, 10, rockDark);
    }
    wall(0, 28, 60, 6, 5, rock);
    wall(0, 33, 70, 5, 10, rockDark);
    // boulders and old haul-truck tyres either side of the gate
    for (const s of [-1, 1])
      for (let i = 0; i < 6; i++) {
        const b = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4 + (i % 3) * 0.4, 0), rock);
        b.position.set(s * (6 + i * 3.8), 0.9, GATE_Z + (i % 2) * 0.8);
        b.rotation.set(i, i * 2, 0);
        b.castShadow = b.receiveShadow = true;
        this.root.add(b);
        this.block(3, 2.4, 2.6, s * (6 + i * 3.8), 0, GATE_Z + (i % 2) * 0.8);
      }
    // the gate: a chain-link panel and a wall of pallets behind it
    for (const x of [-4, 4]) this.box(0.12, 2.2, 0.12, steel, x, 0, GATE_Z - 0.4, 0, false);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshStandardMaterial({ color: 0x8a8e90, metalness: 0.6, roughness: 0.5, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
    mesh.position.set(0, 1.1, GATE_Z - 0.4);
    this.root.add(mesh);
    for (let i = 0; i < 4; i++) this.box(1.2, 1.0, 0.15, pallet, -3 + i * 2, 0, GATE_Z, (i - 1.5) * 0.05, false);
    this.block(8, 1.6, 0.6, 0, 0, GATE_Z);
    // the three braces you add: pallets on edge, a car door, a sheet of plate
    for (const [i, x] of [-3, 0, 3].entries()) {
      const g = new THREE.Group();
      this.box(1.2, 1.4, 0.14, pallet, x, 0, GATE_Z + 0.5, 0.1, false, g);
      this.beam(new THREE.Vector3(x, 1.2, GATE_Z + 0.5), new THREE.Vector3(x, 0, GATE_Z + 2.0), 0.12, pallet, g);
      g.visible = false;
      this.root.add(g);
      this.braces.push(g);
    }
    // the site office: a twelve-metre trailer up on blocks, a ladder to the roof
    this.box(12, 2.9, 3.6, white, -14, 0.3, 8);
    for (let i = 0; i < 4; i++) this.box(1.2, 0.8, 0.06, glass, -18.5 + i * 3, 1.5, 9.83, 0, false);
    this.box(0.9, 2.0, 0.06, std(0x5a5a58), -9.4, 0.3, 9.83, 0, false);
    for (let i = 0; i < 6; i++) this.box(0.4, 0.3, 0.4, rockDark, -19.5 + i * 2.2, 0, 8, 0, false);
    this.box(12.2, 0.1, 3.8, steel, -14, 3.2, 8, 0, false);
    // the crusher and its conveyor, rusting where it stopped
    this.box(4, 3.5, 4, rust, 16, 0, -6);
    this.box(5, 1.5, 5, rust, 16, 3.5, -6, 0.0, false);
    this.beam(new THREE.Vector3(16, 3, -3.5), new THREE.Vector3(16, 8, 12), 0.8, steel);
    for (let i = 0; i < 3; i++) this.beam(new THREE.Vector3(16, 0, -1 + i * 4.5), new THREE.Vector3(16, 3.8 + i * 1.5, -1 + i * 4.5), 0.18, steel);
    // gravel stockpiles
    for (const [x, z, r] of [[22, 16, 5], [-22, 18, 4]] as const) {
      const pile = new THREE.Mesh(new THREE.ConeGeometry(r, r * 0.8, 14), std(0x9a948a, { roughness: 1 }));
      pile.position.set(x, r * 0.4, z);
      pile.castShadow = pile.receiveShadow = true;
      this.root.add(pile);
      this.block(r * 1.2, r * 0.5, r * 1.2, x, 0, z);
    }
    // the signal barrel: a tyre burning black every afternoon at four
    this.box(0.6, 0.9, 0.6, rust, 12, 0, 14, 0, true);
    this.signal = new Fire({ size: 0.8, smoke: 2, light: 1.2, lightRange: 6 });
    this.signal.group.position.set(12, 0.9, 14);
    this.root.add(this.signal.group);
    // the fire, the tents, a water bowser
    campfire(this.root, new THREE.Vector3(2, 0, 6), [new THREE.Vector3(4.4, 0, 6.6), new THREE.Vector3(0, 0, 4.2), new THREE.Vector3(0.2, 0, 8.4)]);
    this.block(1.4, 0.42, 0.5, 4.4, 0, 6.6);
    for (const [x, z, c] of [[-4, 14, 0x3a6a8a], [-1, 16, 0xa84a2a]] as const) {
      const tent = new THREE.Mesh(new THREE.SphereGeometry(1.3, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(c, { roughness: 0.7, side: THREE.DoubleSide }));
      tent.scale.set(1.2, 0.85, 1);
      tent.position.set(x, 0, z);
      tent.castShadow = true;
      this.root.add(tent);
      this.block(2.8, 1.1, 2.4, x, 0, z);
    }
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 3.2, 16), std(0x3a5a7a, { metalness: 0.4, roughness: 0.5 }));
    tank.rotation.z = Math.PI / 2;
    tank.position.set(-20, 1.4, -6);
    tank.castShadow = true;
    this.root.add(tank);
    this.block(3.4, 2.2, 1.8, -20, 0, -6);

    // people
    const vest = 0xd06a1e; // hi-vis orange
    this.marta = this.person({ sex: "f", skin: 2, hair: "long", hairColor: 0x3a2a1c, top: 0x5a5a50, sleeves: true, pants: 0x2e3a4a, boots: true, shoes: 0x3a2a1c, jacket: vest, height: 0.98 }, 1.5, GATE_Z + 4, Math.PI);
    this.ana = this.person({ sex: "f", skin: 2, hair: "long", hairColor: 0x3a2a1c, top: 0x8a3a5a, sleeves: true, pants: 0x3a4a6a, shoes: 0xd8d8d0, height: 0.66 }, 0.4, 8.2, Math.PI);
    this.ben = this.person({ sex: "m", skin: 2, hair: "buzzed", hairColor: 0x3a2a1c, top: 0x3a6a3a, sleeves: true, pants: 0x3a4a6a, shoes: 0x2a2a2a, height: 0.6 }, -0.6, 7.4, Math.PI);
    this.hale = this.person({ sex: "f", skin: 1, hair: "buns", hairColor: 0x9a948a, top: 0x8a8466, sleeves: true, pants: 0x3e4a32, boots: true, shoes: 0x3a2a1c, jacket: 0x4a5236, height: 0.95, width: 0.96 }, -16, 8, Math.PI);
    this.tomasz = this.person({ sex: "m", skin: 2, hair: "buzzed", hairColor: 0x5a4a3a, top: 0x4a4a48, sleeves: true, pants: 0x3a3a3a, boots: true, shoes: 0x2a2a2a, jacket: 0xc8b028, height: 1.02, width: 1.05 }, 0, GATE_Z - 3, 0);
    mutate(this.tomasz, "hollow");
  }
}

export const quarry = new Quarry();
