// STORY 12: THE BOATHOUSE. Marrow Lake, the north shore.
// Sully Grey has fished this lake for sixty years and rented rowboats off
// this dock for forty. His granddaughter Bea came up for the summer the
// week before the Fall. They eat what the lake gives them. At night,
// things walk up out of the water: the drowned from the evacuation buses
// that went off the causeway, still in their raincoats.
//
// Clear the dock when the lake gives up its dead; fish with Sully at dusk
// (it bites or it doesn't, like fishing does); hold the boathouse when the
// water comes alive at full dark; then row him out to the island where his
// wife is buried, or talk him into the valley.
//
// A lakeside boathouse on pilings, two bays and a loft, about 8 x 12 m; a
// plank dock 1.5 m wide; 14 ft aluminium rowboats; a bait shed.

import * as THREE from "three";
import { surface } from "../surface";
import { player, sfx, toast, world } from "../ctx";
import { choose } from "../choice";
import { LAKE, lakeLevel, SITES } from "../open";
import type { Person } from "../people";
import type { Line } from "../script";
import { campfire, shootNearest, Tale } from "../storykit";

const SULLY = { name: "Sully", pitch: 0.76, rate: 0.86 };
const BEA = { name: "Bea", pitch: 1.32, rate: 1.08 };
const S = (t: string): Line => ["TEO", t, SULLY];
const B = (t: string): Line => ["WREN", t, BEA];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

// site space: +z is up the bank, -z out over the lake
const DOCK_END = -16;
const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

// the lake itself, part of the world whether or not the story has been found
const water = (() => {
  const m = new THREE.MeshStandardMaterial({ color: 0x1c2a2a, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.88, depthWrite: false });
  const w = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r + 2, 64), m);
  w.rotation.x = -Math.PI / 2;
  w.position.set(LAKE.x, lakeLevel(), LAKE.z);
  w.receiveShadow = true;
  w.renderOrder = 1;
  w.userData.noGfx = true;
  world.scene.add(w);
  return w;
})();

class Boathouse extends Tale {
  readonly id = "boathouse";
  readonly title = "The Boathouse";
  readonly site = "boathouse" as const;
  sully!: Person;
  bea!: Person;
  private bobber!: THREE.Mesh;
  private casts = 0;
  private caught = 0;
  private bite = 0;
  private t = 0;
  private shotT = 5;

  /** points just under the water's edge, below the dock */
  private fromWater(n: number) {
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.35;
      const r = 10 + (i % 3) * 3;
      out.push(this.L(Math.cos(a) * r * 0.9, 0, -6 + Math.sin(a) * r));
    }
    return out;
  }

  dock = this.fight({
    name: "The dock",
    center: () => this.L(0, 0, -6),
    retry: () => this.L(0, 0, 10),
    leash: 60,
    waves: [
      { kinds: ["hollow", "hollow", "hollow"], at: () => this.fromWater(3), say: [R("Out of the water. They're walking up out of the lake.")] },
      { kinds: ["hollow", "hollow", "runner", "hollow"], at: () => this.fromWater(4), delay: 1.5, say: [B("Grandad, there's more! Raincoats! The bus people!")] },
    ],
  });

  night = this.fight({
    name: "Marrow Lake",
    center: () => this.L(0, 0, 0),
    retry: () => this.L(4, 0, 10),
    leash: 60,
    hold: 80,
    protect: { name: "The boathouse", pos: () => this.L(0, 0, 2), hp: 200 },
    waves: [
      { kinds: ["hollow", "hollow", "hollow"], at: () => this.fromWater(3), delay: 2 },
      { kinds: ["hollow", "runner", "runner"], at: () => this.fromWater(3), delay: 14, say: [S("East shore. By the reeds. I see three.")] },
      { kinds: ["hollow", "hollow", "hollow", "hollow"], at: () => this.fromWater(4), delay: 16 },
      { kinds: ["brute", "hollow", "hollow"], at: () => this.fromWater(3), delay: 16, say: [R("Something big under the dock. Coming up the ladder.")] },
      { kinds: ["runner", "runner", "hollow", "hollow"], at: () => this.fromWater(4), delay: 14, say: [B("Last ones! I think! I can see the bottom of the lake there's so many lights!")] },
    ],
  });

  constructor() {
    super();
    void water;
    this.zones = [
      {
        at: () => this.L(0, 0, 0),
        r: 44,
        when: () => this.step === "",
        run: async () => {
          this.step = "dock";
          toast("Story · The Boathouse", 3600);
          await this.talk([
            R("A boathouse, and a light on the dock. And— look at the water."),
            Y("Something's walking up the shallows."),
            S("Bea, inside! Inside and bar it! You! If you're alive, you're on the dock with me. Now!"),
          ]);
          void this.clearDock();
        },
      },
    ];
    this.beats = [
      {
        at: () => this.L(0, 1, -6),
        r: 3,
        label: "Clear the dock",
        when: () => this.step === "dock" && this.dock.state === "idle",
        run: () => void this.clearDock(),
      },
      {
        at: () => this.L(0.8, 1.2, DOCK_END + 1),
        r: 2.2,
        label: () => (this.bite > 0 ? "Strike!" : this.casts === 0 ? "Fish with Sully" : `Cast again (${this.caught} in the bucket)`),
        when: () => this.step === "fish",
        run: () => void this.cast(),
      },
      {
        at: () => this.L(0, 1.2, 2),
        r: 2.6,
        label: "Hold the boathouse",
        when: () => this.step === "hold" && this.night.state === "idle",
        run: () => void this.holdNight(),
      },
      {
        at: () => this.L(-1.4, 1.2, DOCK_END + 2.5),
        r: 2.4,
        label: "Talk to Sully about the island",
        when: () => this.step === "choose",
        run: () => void this.decide(),
      },
    ];
  }

  private async clearDock() {
    if (this.dock.state === "on") return;
    const won = await this.dock.run();
    if (!won) return;
    this.step = "fish";
    this.place();
    await this.talk([
      S("That's them for now. They come up at dusk and again at dark. Sixty years on this lake and it never gave me anything I didn't want till this summer."),
      S("The bus people. From the causeway. Forty-one of them went in. I counted the raincoats."),
      S("Well. The perch don't care. Sit. Fish. I've got a spare rod and nothing but time."),
    ]);
  }

  private async cast() {
    // a bite: strike while it's down and you've got one
    if (this.bite > 0) {
      this.bite = 0;
      this.caught++;
      sfx.click();
      const say: Line[][] = [
        [S("There! Lift, lift, don't horse it. ...A perch. Good one. Bea eats the perch, I eat the bluegill, nobody eats the bass. Bass are for respect.")],
        [S("Another. You're better at this than you look."), B("He says that to everybody. He said it to the Hollow that fell in the bait tank.")],
        [S("Three. That's supper. Put the rod down, son. Let's not be greedy with the lake.")],
      ];
      await this.talk(say[Math.min(2, this.caught - 1)]);
      if (this.caught >= 3) await this.supper();
      return;
    }
    this.casts++;
    this.bobber.visible = true;
    this.bobber.position.set(1.5 + Math.random() * 2, lakeLevel() - this.C.y + 0.02, DOCK_END - 3 - Math.random() * 3);
    const lines: Line[][] = [
      [S("Easy cast. Under the rod tip. ...There. Now you wait. That's the whole trick. Most people can't do the whole trick.")],
      [S("My wife, Nell, could outfish me any day of the week. She'd sing to them. I thought it was nonsense. It wasn't.")],
      [S("She's on the island. Out there. Under the big pine. Thirty years in March.")],
      [S("Patience."), B("He always says patience. Then he swears at the fish.")],
    ];
    await this.talk(lines[Math.min(lines.length - 1, this.casts - 1)]);
    // the fish bites a moment later, sometimes
    if (Math.random() < 0.72 || this.casts >= 4) this.bite = 3.5;
    else void this.talk([S("Nothing. Reel in, cast again.")]);
  }

  private async supper() {
    this.bobber.visible = false;
    this.sully.setBase("sitTalk", 0.6, 0.4);
    this.bea.setBase("sit", 0.6, 0.4);
    await this.rest(this.L(2.6, 0, 7.2), this.L(0, 0, 6), [
      S("Perch in the pan with a bit of butter we haven't got, and a bit of salt we have."),
      B("I came up for two weeks. Mom said it'd be good for me, no phone signal. She was right about the signal."),
      S("Her mother's in the city. We don't know. We don't talk about it at supper."),
      B("We talk about it at breakfast."),
      R("What's on the island, Sully?"),
      S("A cabin I built. A pine. Nell. I row out every Sunday with a thermos. I haven't since the Fall. The water's not empty any more."),
      S("...There. Hear that? Splashing on the far shore. It's going to be a long one tonight. Bea. The lamp."),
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
    await this.talk([S("Dawn. And the lake's flat. Flat as glass. Nell used to say that's when it's listening.")]);
  }

  private async decide() {
    await this.talk([
      S("It's Sunday. I know it's Sunday. I count."),
      S("I'd like to row out. Just once more. With a thermos. Tell her about Bea."),
      B("Grandad, there are THINGS in the water."),
      R("And there's a valley with a fire and a wall. He's eighty-one, sleeper."),
    ]);
    this.busy = true;
    const pick = await choose("Sully", "Row him out to the island: you'll take the oars and the rifle", "Talk them into the valley: Nell would want Bea safe");
    this.busy = false;
    this.setFlag("island", pick === 0 ? "rowed" : "valley");
    if (pick === 0) {
      toast("You row Sully across the flat water. Nothing rises.", 3600);
      await this.talk([
        S("...Hello, Nell. I brought somebody. And Bea's here. She's tall now. You'd hate her music."),
        S("I'll come back next Sunday. If I can. Thank you, son. Row us home."),
      ]);
    } else {
      await this.talk([Y("Nell would want Bea somewhere with walls. Come to the valley. The lake will wait."), S("...She would. She'd have had me packed an hour ago. Alright. Bea, get the rods. We're not leaving the rods.")]);
    }
    await this.complete("boathouse", [R("Sixty years on one lake. He counted the raincoats. Forty-one.")]);
  }

  protected place() {
    if (!this.sully) return;
    const s = this.step;
    this.sully.root.position.set(-0.8, 0, DOCK_END + 1.4);
    this.sully.root.rotation.y = Math.PI;
    this.sully.setBase(s === "fish" || s === "choose" ? "sit" : "idle", 0.6, 0.4);
    this.bea.root.visible = s !== "dock";
    this.bea.root.position.set(1.8, this.G(1.8, 6.6), 6.6);
    this.bea.root.rotation.y = 0;
    this.bea.setBase("idle");
    if (s === "hold") {
      this.sully.root.position.set(-1.2, this.G(-1.2, 1), 1);
      this.sully.setBase("idle");
    }
    // the dock is over the water at the lake's level
    this.sully.root.position.y = s === "hold" ? this.G(-1.2, 1) : lakeLevel() - this.C.y + 0.7;
  }

  protected indoors(p: THREE.Vector3) {
    const l = p.clone().sub(this.C);
    return Math.abs(l.x) < 4 && l.z > -4 && l.z < 4;
  }

  protected tick(dt: number) {
    this.t += dt;
    if (this.bobber && this.bobber.visible) {
      const base = lakeLevel() - this.C.y + 0.02;
      if (this.bite > 0) {
        this.bite -= dt;
        // it goes under, bobs, goes under
        this.bobber.position.y = base - 0.05 - Math.abs(Math.sin(this.t * 9)) * 0.06;
        if (this.bite <= 0) void this.talk([S("Missed him. Too slow. Cast again.")]);
      } else this.bobber.position.y = base + Math.sin(this.t * 2.2) * 0.012;
    }
    if (this.night.state === "on") {
      this.shotT -= dt;
      if (this.shotT <= 0) {
        this.shotT = 7 + Math.random() * 3;
        shootNearest(this.sully.root.position.clone().add(this.C).add(new THREE.Vector3(0, 1.4, 0)), player.pos, 20, 3);
      }
    }
  }

  protected build() {
    const deckY = lakeLevel() - this.C.y + 0.7; // local height of the planks
    const wood = std(0x6a5a48, { roughness: 0.95 });
    const plank = std(0x7a6a56, { roughness: 0.95 });
    // in the roof's own space: the courses run along the ridge on both slopes
    const shingle = surface(std(0x4a4440, { roughness: 0.9 }), "shingle", { world: false, tile: 1 / 4 });
    // the dock: planks on pilings, out from the bank over the water
    for (let z = 2; z > DOCK_END; z -= 0.3) this.box(1.5, 0.05, 0.27, plank, 0, deckY - 0.05, z, (Math.sin(z * 7) * 0.01), false);
    this.block(1.5, 0.2, -DOCK_END + 2, 0, deckY - 0.2, (DOCK_END + 2) / 2);
    for (let z = 1; z > DOCK_END; z -= 2.5)
      for (const s of [-1, 1]) this.beam(new THREE.Vector3(s * 0.78, deckY - 2.5, z), new THREE.Vector3(s * 0.78, deckY + 0.15, z), 0.1, wood);
    // the boathouse: two bays over the water, a loft, a shingled gable
    const bz = 0;
    for (const sx of [-4, 4]) this.box(0.15, 3.0, 8, wood, sx, deckY, bz);
    this.box(8.15, 3.0, 0.15, wood, 0, deckY, bz + 4);
    this.box(3.2, 3.0, 0.15, wood, -2.4, deckY, bz - 4, 0, false);
    this.box(3.2, 3.0, 0.15, wood, 2.4, deckY, bz - 4, 0, false);
    this.box(8.2, 0.12, 8, plank, 0, deckY + 3.0, bz, 0, false);
    this.box(8, 0.1, 2, plank, 0, deckY - 0.05, bz + 3, 0, true);
    const ang = 0.7;
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.1, 8.6), shingle);
      r.position.set(s * 2.1, deckY + 3.0 + 1.5, bz);
      r.rotation.z = -s * ang;
      r.castShadow = r.receiveShadow = true;
      this.root.add(r);
    }
    // the two boat slips with a rowboat in one
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.55, 4.3, 10, 1, true, 0, Math.PI), std(0x9aa0a4, { metalness: 0.6, roughness: 0.4, side: THREE.DoubleSide }));
    hull.rotation.set(Math.PI / 2, 0, Math.PI);
    hull.scale.set(1, 1, 0.55);
    hull.position.set(-2, deckY - 0.55, bz - 1.5);
    this.root.add(hull);
    // another tied up at the end of the dock
    const hull2 = hull.clone();
    hull2.position.set(1.6, deckY - 0.55, DOCK_END + 1);
    this.root.add(hull2);
    // the bait shed on the bank, the camp's fire, a lantern on a post at the dock's end
    const gy = this.G(4, 8);
    this.box(2.2, 2.2, 1.8, std(0x5a6a5a), 6, gy, 8.5);
    campfire(this.root, new THREE.Vector3(2, this.G(2, 6), 6), [new THREE.Vector3(2.6, this.G(2.6, 7.2), 7.2), new THREE.Vector3(0.6, this.G(0.6, 6.4), 6.4)]);
    this.beam(new THREE.Vector3(0.7, deckY, DOCK_END + 0.2), new THREE.Vector3(0.7, deckY + 1.8, DOCK_END + 0.2), 0.06, wood);
    const lan = new THREE.PointLight(0xffc070, 1.0, 9, 1.6);
    lan.position.set(0.7, deckY + 1.9, DOCK_END + 0.2);
    this.root.add(lan);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc070 }));
    glow.position.copy(lan.position);
    this.root.add(glow);
    // a bench on the dock end, rods against the rail, a bucket
    this.box(1.2, 0.42, 0.35, wood, -0.4, deckY, DOCK_END + 1.4, 0, false);
    for (const x of [-0.6, -0.5]) this.beam(new THREE.Vector3(x, deckY, DOCK_END + 2.4), new THREE.Vector3(x + 0.1, deckY + 2.2, DOCK_END + 2.6), 0.012, std(0x2a2a2a));
    this.box(0.3, 0.32, 0.3, std(0x8a8e90, { metalness: 0.6 }), 0.4, deckY, DOCK_END + 1.8, 0, false);
    this.bobber = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshStandardMaterial({ color: 0xe83a1a, roughness: 0.4 }));
    this.bobber.visible = false;
    this.root.add(this.bobber);
    // the island, out on the lake: a hump of rock, the cabin, the big pine
    const isl = new THREE.Group();
    isl.position.set(LAKE.x - SITES.boathouse.x + 8, lakeLevel() - this.C.y, LAKE.z - SITES.boathouse.z - 10);
    const rock = new THREE.Mesh(new THREE.SphereGeometry(6, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0x5a5e50, { roughness: 1 }));
    rock.scale.set(1, 0.3, 0.8);
    isl.add(rock);
    const pine = new THREE.Mesh(new THREE.ConeGeometry(1.6, 9, 9), std(0x2a3a26, { roughness: 1 }));
    pine.position.set(1, 5.6, 0);
    isl.add(pine);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.8, 2), wood);
    cab.position.set(-1.6, 1.9, 0.4);
    isl.add(cab);
    this.root.add(isl);

    // Sully: eighty-one, waders and a wool cap. Bea: fourteen, a borrowed flannel.
    this.sully = this.person({ sex: "m", skin: 0, hair: "beard", hairColor: 0xcac6be, top: 0x6a4a3a, sleeves: true, pants: 0x3a4a3a, boots: true, shoes: 0x2a2a20, jacket: 0x4a5a4a, height: 0.95, width: 1.0 }, -0.8, DOCK_END + 1.4, Math.PI);
    this.bea = this.person({ sex: "f", skin: 0, hair: "long", hairColor: 0x8a5a2a, top: 0x8a3a3a, sleeves: true, pants: 0x3a4a6a, boots: false, shoes: 0xe8e8e8, height: 0.88, width: 0.9 }, 1.8, 6.6, 0);
  }
}

export const boathouse = new Boathouse();
