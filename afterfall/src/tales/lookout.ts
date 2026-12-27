// STORY 4: THE LOOKOUT. Pell Ridge fire tower, out west in the pines.
// Maggie Hale watched these hills for smoke for thirty-one summers. Nine
// days ago the Hollows found the tower and never left: they stand round the
// legs at dark and claw the bottom flight of stairs. She's up there with a
// rifle, a percolator and a box of crackers, and her leg has gone bad.
//
// Fight your way in to the tower; climb up; read the fire finder (it shows
// smoke at the quarry three days running); sit out the dusk on the catwalk
// with her; then get her down the stairs and along the fire road to her
// truck with the Hollows coming back for the night. Where she drives is
// your call: the settlement, or the quarry she's been watching.
//
// The tower is a 40 ft steel tower with a 14 x 14 ft live-in cab, like the
// Aermotor CL-100: batter-legged galvanized angle, switchback stairs inside
// the frame, a catwalk round the cab, an Osborne fire finder in the middle.

import * as THREE from "three";
import { player, toast } from "../ctx";
import { showNote } from "../history";
import { choose } from "../choice";
import { carMesh } from "../highway";
import type { Line } from "../script";
import { campfire, shootNearest, sleep, Tale } from "../storykit";
import type { Person } from "../people";

const HALE = { name: "Hale", pitch: 0.84, rate: 0.92 };
const H = (t: string): Line => ["INES", t, HALE];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const CAB_Y = 12.2; // 40 ft to the cab floor
const CAB = 4.27; // 14 ft square
const WALK = 1.0; // catwalk width
const TRUCK = { x: 34, z: -10 };

const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });

class Lookout extends Tale {
  readonly id = "lookout";
  readonly title = "The Lookout";
  readonly site = "lookout" as const;
  hale!: Person;
  private shotT = 0;

  ring = this.fight({
    name: "The tower",
    center: () => this.L(0, 0, 0),
    retry: () => this.L(-26, 0, 6),
    leash: 80,
    waves: [
      { kinds: ["hollow", "hollow", "hollow", "hollow", "hollow"], rise: false, at: () => [0, 1, 2, 3, 4].map((i) => this.L(Math.cos(i * 1.26) * 4.6, 0, Math.sin(i * 1.26) * 4.6)) },
      { kinds: ["runner", "runner", "runner"], ring: [20, 26], rise: false, delay: 1.5, say: [R("Runners. Out of the treeline, three of them.")] },
      { kinds: ["brute", "hollow"], ring: [16, 22], delay: 2, say: [H("Big one! West side, coming round the leg!")] },
    ],
  });

  road = this.fight({
    name: "The fire road",
    center: () => this.hale.root.position.clone().add(this.C),
    retry: () => this.L(4, 0, -4),
    leash: 70,
    hold: 52,
    protect: { name: "Hale", pos: () => this.hale.root.position.clone().add(this.C), hp: 120 },
    waves: [
      { kinds: ["hollow", "hollow", "hollow"], ring: [12, 18], delay: 2 },
      { kinds: ["runner", "runner"], ring: [16, 22], delay: 12, say: [H("Behind us. I hear them.")] },
      { kinds: ["hollow", "hollow", "brute"], ring: [14, 20], delay: 14, say: [R("They're between her and the truck. Get in front of her.")] },
      { kinds: ["runner", "hollow", "hollow"], ring: [12, 18], delay: 12 },
    ],
  });

  constructor() {
    super();
    const up = () => this.L(0, CAB_Y, 0);
    this.zones = [
      {
        at: () => this.L(0, 0, 0),
        r: 44,
        when: () => this.step === "",
        run: async () => {
          this.step = "ring";
          toast("Story · The Lookout", 3600);
          await this.talk([
            R("A fire tower. And something round the bottom of it."),
            Y("Six of them. Standing at the legs like they're waiting for a bus."),
            H("Whoever that is down there — they're not waiting. They're wearing out the stairs. Nine days now."),
            R("She's alive. Clear the legs and she can come down."),
          ]);
          void this.fightRing();
        },
      },
    ];
    this.beats = [
      {
        at: () => this.L(-2.2, 1.2, 0),
        r: 2.4,
        label: () => (this.ring.state === "won" ? "Climb the tower" : "Fight for the tower"),
        when: () => this.step === "ring" && this.ring.state === "idle",
        run: () => void this.fightRing(),
      },
      {
        at: () => this.L(-2.2, 1.2, 0),
        r: 2.4,
        label: "Climb the tower",
        when: () => this.step === "climb" || (this.step === "rest" && this.me.y < CAB_Y - 2),
        run: async () => {
          await this.move(this.L(-CAB / 2 - WALK / 2, CAB_Y, 1.2), up());
          if (this.step === "climb") {
            this.step = "rest";
            await this.talk([
              H("Slow. Hands where I can see them. ...Alright. You're not one of them. They don't climb."),
              Y("You're Hale? The radio said—"),
              H("Margaret Hale. Pell Ridge Lookout. Thirty-one summers. Never once had company I wanted until today."),
              H("Sit down before you fall down. There's coffee. It's terrible."),
            ]);
          }
        },
      },
      {
        at: () => this.L(0, CAB_Y + 1.1, 0),
        r: 1.8,
        label: "Look through the fire finder",
        when: () => this.me.y > CAB_Y - 1 && this.step !== "",
        run: async () => {
          showNote([
            "<b>Osborne Fire Finder, Pell Ridge. A map disc under a brass sighting ring.</b>",
            "Pencilled bearings round the rim, in a tidy hand, nine days of them:",
            "<b>074°</b> — Brandt place. Lantern in the barn, nights. Somebody still there.",
            "<b>091°</b> — valley. A fire that never goes out. Big. People round it, or something like people.",
            "<b>118°</b> — Lowmere. No lights. Never any lights.",
            "<b>133°</b> — the quarry. Black smoke, 3 days running, same hour. A signal. Someone wants found.",
            "Under it, pressed hard: <i>Dale would have gone. Dale isn't here.</i>",
          ]);
          if (!this.flag("finder")) {
            this.setFlag("finder", true);
            await this.talk([
              H("The quarry. Three days of black smoke at four in the afternoon. That's not a fire, that's a clock."),
              R("Someone's signalling. And nobody's answering."),
              H("Dale would've gone. My husband. He drove the water truck. He'd have been down there in an hour."),
            ]);
          }
        },
      },
      {
        at: () => this.L(0, CAB_Y + 0.6, -CAB / 2 - WALK / 2),
        r: 2.2,
        label: "Sit with her on the catwalk",
        when: () => this.step === "rest",
        run: async () => {
          this.hale.setBase("sitTalk", 0.6, 0.4);
          await this.rest(this.L(0.6, CAB_Y, -CAB / 2 - WALK / 2), this.L(0.6, CAB_Y, -40), [
            H("Here. Mind the cup, the handle's off."),
            Y("You've been up here nine days on crackers and this?"),
            H("Eleven boxes of saltines and a percolator older than you. I've lived on worse. 1988, the Larch fire. Twenty days."),
            R("What did you do, all that time?"),
            H("Same as always. Watch. Thirty-one years I watched for smoke. Now I watch for people. Fewer of them every day."),
            H("You learn the light. Dusk is when they come back. You'll see the first one in the trees about... now."),
            R("She's right. Movement. West treeline."),
            H("My leg's gone bad. I cut it on the stairs the first night and it's gone hot. I can't do forty feet with them grabbing at me."),
            H("But with you on the stairs? Truck's at the bottom of the fire road. Keys are in it. They always are."),
            Y("Then we go now, before it's full dark."),
          ]);
          this.step = "down";
          this.place();
        },
      },
      {
        at: () => this.L(0, CAB_Y + 1, 1.8),
        r: 2.6,
        label: "Help her down the stairs",
        when: () => this.step === "down" && this.me.y > CAB_Y - 1,
        run: async () => {
          await this.move(this.L(3.2, 0, -2.6), this.L(TRUCK.x, 0, TRUCK.z));
          this.hale.setBase("idle", 1, 0);
          this.hale.root.position.set(4.4, this.G(4.4, -3.4), -3.4);
          await this.talk([H("Don't wait for me. Shoot what's close. I'll keep walking."), R("Fifty metres of fire road. Keep her moving.")]);
          void this.escort();
        },
      },
      {
        at: () => this.hale.root.position.clone().add(this.C).add(new THREE.Vector3(0, 1.2, 0)),
        r: 3,
        label: "Walk her to the truck",
        when: () => this.step === "road" && this.road.state === "idle",
        run: () => void this.escort(),
      },
    ];
  }

  private async fightRing() {
    if (this.ring.state === "on") return;
    const won = await this.ring.run();
    if (!won) return;
    this.step = "climb";
    await this.talk([H("That's the lot. That's all of them. Lord. Come up. Stairs are inside the frame, mind the eighth step."), R("Go on up. Slowly. She's got a rifle and nine days of nerves.")]);
  }

  private async escort() {
    if (this.road.state === "on") return;
    this.step = "road";
    const go = this.walkTo(this.hale, TRUCK.x - 2.6, TRUCK.z + 1.4, 0.95);
    const won = await this.road.run();
    if (!won) {
      // she sits down where she is; ask her up again
      this.hale.root.position.set(4.4, this.G(4.4, -3.4), -3.4);
      this.hale.setBase("idle");
      return;
    }
    await go;
    this.face(this.hale, TRUCK.x, TRUCK.z);
    await this.talk([
      H("Keys in the visor. Told you. Thirty-one years and nobody ever stole it."),
      H("So. Where am I going? I've got half a tank and one good leg."),
    ]);
    this.busy = true;
    const pick = await choose("Hale", "Go to the settlement: they need a lookout", "Go to the quarry: answer the smoke");
    this.busy = false;
    this.setFlag("went", pick === 0 ? "settlement" : "quarry");
    await this.talk(
      pick === 0
        ? [
            Y("There's a settlement in the valley. A big fire. They could use someone who knows how to watch."),
            H("The fire that never goes out. Alright. I'll find a high place and a chair. Tell them not to touch my coffee."),
          ]
        : [
            Y("The quarry. Someone's been signalling for three days. Somebody should answer."),
            H("Dale would have. ...Alright. Somebody should. Come find me there. I'll be the one on the high ground with the rifle."),
          ],
    );
    this.hale.root.visible = false;
    this.truck.visible = false;
    toast("Hale drives off down the fire road.", 3000);
    await this.complete("lookout", [R("Thirty-one years watching for smoke. Now she's going toward it.")]);
  }

  private truck = new THREE.Group();

  protected place() {
    if (!this.hale) return;
    const s = this.step;
    this.hale.root.visible = true;
    this.truck.visible = !this.done;
    if (this.done) {
      this.hale.root.visible = false;
    } else if (s === "road") {
      this.hale.root.position.set(4.4, this.G(4.4, -3.4), -3.4);
      this.hale.setBase("idle");
    } else {
      // on the catwalk, at the rail
      this.hale.root.position.set(-0.4, CAB_Y, -CAB / 2 - WALK / 2);
      this.hale.root.rotation.y = Math.PI;
      this.hale.setBase(s === "rest" || s === "down" ? "idle" : "idle");
    }
  }

  protected indoors(p: THREE.Vector3) {
    const l = p.clone().sub(this.C);
    return l.y > CAB_Y - 1 && Math.abs(l.x) < CAB / 2 + WALK + 0.3 && Math.abs(l.z) < CAB / 2 + WALK + 0.3;
  }

  protected tick(dt: number) {
    // she shoots from the catwalk while you fight for the legs
    if (this.ring.state === "on") {
      this.shotT -= dt;
      if (this.shotT <= 0) {
        this.shotT = 5 + Math.random() * 4;
        shootNearest(this.L(0, CAB_Y + 1.4, -CAB / 2), player.pos, 40, 2);
      }
    }
  }

  protected build() {
    const steel = std(0x9aa0a2, { metalness: 0.6, roughness: 0.5 });
    const wood = std(0x6e5a44, { roughness: 0.95 });
    const plank = std(0x8a7458, { roughness: 0.95 });
    const cabWall = std(0x6f7a5a, { roughness: 0.85 }); // the old Forest Service green
    const trim = std(0xd8d2c0, { roughness: 0.8 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x9fb4c0, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.28, depthWrite: false });
    const roofM = std(0x3a3e40, { metalness: 0.4, roughness: 0.6 });
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

    // footings and four battered legs of galvanized angle, braced in panels
    const base = 3.1;
    const top = CAB / 2 - 0.05;
    const leg = (sx: number, sz: number, y: number) => {
      const k = y / CAB_Y;
      const w = base + (top - base) * k;
      return V(sx * w, y, sz * w);
    };
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        this.box(0.7, 0.5, 0.7, std(0x8a8880, { roughness: 1 }), sx * base, -0.2, sz * base, 0, false);
        this.beam(leg(sx, sz, 0), leg(sx, sz, CAB_Y), 0.16, steel);
        this.block(0.4, CAB_Y - 0.5, 0.4, sx * (base + top) / 2, 0, sz * (base + top) / 2);
      }
    const panels = 5;
    for (let i = 0; i < panels; i++) {
      const y0 = (i / panels) * CAB_Y;
      const y1 = ((i + 1) / panels) * CAB_Y;
      for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]] as const) {
        this.beam(leg(ax, az, y0), leg(bx, bz, y1), 0.06, steel);
        this.beam(leg(bx, bz, y0), leg(ax, az, y1), 0.06, steel);
        this.beam(leg(ax, az, y1), leg(bx, bz, y1), 0.08, steel);
      }
    }
    // switchback stairs inside the frame: six flights, landings at each panel
    const flights = 6;
    for (let f = 0; f < flights; f++) {
      const y0 = (f / flights) * CAB_Y;
      const rise = CAB_Y / flights;
      const dir = f % 2 ? -1 : 1;
      const z0 = f % 2 ? 0.55 : -0.55;
      const steps = 10;
      for (let s = 0; s < steps; s++) {
        const x = dir * (-1.1 + (s / steps) * 2.2);
        this.box(0.24, 0.04, 0.8, plank, x, y0 + (s + 1) * (rise / steps) - 0.04, z0, 0, false);
      }
      this.beam(V(dir * -1.2, y0, z0 - 0.42), V(dir * 1.2, y0 + rise, z0 - 0.42), 0.06, steel);
      this.beam(V(dir * -1.2, y0 + 0.95, z0 + 0.42), V(dir * 1.2, y0 + rise + 0.95, z0 + 0.42), 0.04, steel);
      this.box(0.9, 0.05, 2.0, plank, dir * 1.6, y0 + rise - 0.05, 0, 0, false);
    }
    // the cab: catwalk deck, lower walls, glass all round, a hip roof
    const deck = CAB + WALK * 2;
    this.box(deck, 0.12, deck, plank, 0, CAB_Y - 0.12, 0);
    for (const s of [-1, 1]) {
      // the catwalk rail (solid, so nobody walks off the edge)
      this.box(deck, 1.05, 0.05, wood, 0, CAB_Y, s * (deck / 2 - 0.03));
      this.box(0.05, 1.05, deck, wood, s * (deck / 2 - 0.03), CAB_Y, 0);
    }
    const wallH = 2.4;
    for (const [w, d, x, z, door] of [
      [CAB, 0.08, 0, -CAB / 2, false],
      [CAB, 0.08, 0, CAB / 2, false],
      [0.08, CAB, -CAB / 2, 0, true],
      [0.08, CAB, CAB / 2, 0, false],
    ] as const) {
      if (door) {
        // the door on the west side, out to the catwalk and the stair head
        const seg = (CAB - 0.9) / 2;
        for (const s of [-1, 1]) {
          this.box(w, 1.0, seg, cabWall, x, CAB_Y, s * (0.45 + seg / 2));
          this.box(w, wallH - 1.0, seg, glass, x, CAB_Y + 1.0, s * (0.45 + seg / 2), 0, false);
          this.block(0.1, wallH - 1.0, seg, x, CAB_Y + 1.0, s * (0.45 + seg / 2));
        }
        this.box(w, 0.3, 0.9, cabWall, x, CAB_Y + 2.1, 0, 0, false);
        continue;
      }
      this.box(w, 1.0, d, cabWall, x, CAB_Y, z);
      this.box(w, wallH - 1.0, d, glass, x, CAB_Y + 1.0, z, 0, false);
      this.block(w, wallH - 1.0, d, x, CAB_Y + 1.0, z);
    }
    // mullions and the sill line
    for (let i = -2; i <= 2; i++)
      for (const s of [-1, 1]) {
        this.box(0.06, wallH - 1.0, 0.1, trim, (i * CAB) / 5, CAB_Y + 1.0, (s * CAB) / 2, 0, false);
        this.box(0.1, wallH - 1.0, 0.06, trim, (s * CAB) / 2, CAB_Y + 1.0, (i * CAB) / 5, 0, false);
      }
    const roof = new THREE.Mesh(new THREE.ConeGeometry((CAB + 0.9) * 0.72, 1.3, 4, 1), roofM);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(0, CAB_Y + wallH + 0.65, 0);
    roof.castShadow = true;
    this.root.add(roof);
    // inside: the fire finder on its stand, a cot, the stove, the glass-footed stool
    this.box(0.5, 1.0, 0.5, wood, 0, CAB_Y, 0, 0, true);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 28), std(0xd8ccaa, { roughness: 0.9 }));
    disc.position.set(0, CAB_Y + 1.02, 0);
    this.root.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.02, 6, 32), std(0xb08a3a, { metalness: 0.8, roughness: 0.3 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, CAB_Y + 1.05, 0);
    this.root.add(ring);
    for (const s of [-1, 1]) this.box(0.02, 0.22, 0.04, std(0xb08a3a, { metalness: 0.8, roughness: 0.3 }), s * 0.42, CAB_Y + 1.05, 0, 0, false);
    this.box(1.9, 0.42, 0.75, std(0x5a5a4a), 1.2, CAB_Y, 1.55);
    this.box(0.5, 0.7, 0.5, std(0x2a2a2a, { metalness: 0.5 }), 1.6, CAB_Y, -1.6);
    this.beam(V(1.6, CAB_Y + 0.7, -1.6), V(1.6, CAB_Y + 2.8, -1.6), 0.12, std(0x2a2a2a, { metalness: 0.5 }));
    // the lightning stool: wooden, on four glass insulators
    for (const [dx, dz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]] as const) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.08, 10), new THREE.MeshStandardMaterial({ color: 0x6ab0a0, roughness: 0.1, transparent: true, opacity: 0.8 }));
      ins.position.set(-1.3 + dx, CAB_Y + 0.04, -1.4 + dz);
      this.root.add(ins);
    }
    this.box(0.38, 0.5, 0.38, wood, -1.3, CAB_Y + 0.08, -1.4, 0, false);
    // the catwalk bench (her coffee spot, facing the sunset)
    this.box(1.4, 0.42, 0.34, wood, 0.6, CAB_Y, -CAB / 2 - WALK / 2 - 0.1);
    // a percolator and a cup on the rail post
    const perc = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.24, 12), std(0x9a9a98, { metalness: 0.8, roughness: 0.3 }));
    perc.position.set(-0.2, CAB_Y + 0.54, -CAB / 2 - WALK / 2 - 0.1);
    this.root.add(perc);

    // the base: a woodpile, a cold fire ring, claw marks on the bottom flight
    campfire(this.root, new THREE.Vector3(-9, 0, 5)).fire.lit = false;
    for (let i = 0; i < 6; i++) this.box(1.2, 0.2, 0.2, wood, 7 + (i % 3) * 0.05, (Math.floor(i / 3) * 0.2), 4 + (i % 3) * 0.22, 0.05, false);
    this.block(1.3, 0.4, 0.7, 7, 0, 4.2);

    // her truck at the bottom of the fire road: Forest Service green, keys in the visor
    const t = carMesh("pickup", 0x5a6a48);
    // all four wheels on the slope: seated, then the wrapper takes the pose
    t.seat(TRUCK.x, TRUCK.z, 0.4, (a, b) => this.G(a, b));
    this.truck.position.copy(t.group.position);
    this.truck.rotation.copy(t.group.rotation);
    t.group.position.set(0, 0, 0);
    t.group.rotation.set(0, 0, 0);
    this.truck.add(t.group);
    this.root.add(this.truck);
    this.block(t.len, t.h, t.w, TRUCK.x, this.G(TRUCK.x, TRUCK.z), TRUCK.z, 0.4);

    // Maggie Hale: sixty-one, khaki uniform shirt, green trousers, grey bun
    this.hale = this.person(
      { sex: "f", skin: 1, hair: "buns", hairColor: 0x9a948a, top: 0x8a8466, sleeves: true, pants: 0x3e4a32, boots: true, shoes: 0x3a2a1c, jacket: 0x4a5236, height: 0.95, width: 0.96 },
      -0.4,
      0,
      Math.PI,
    );
    void sleep;
  }
}

export const lookout = new Lookout();
