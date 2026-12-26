// STORY 6: THE TRANSMITTER. The relay site on Cole Hill, east of the valley.
// Abel Mensah kept the county's radio relays alive for twenty years. When
// the Fall came he climbed into the equipment shelter with the backup
// batteries and kept one channel on the air, a loop he recorded himself:
// "If you can hear this, you are not alone." The batteries are nearly flat.
// The Hollows stand in the compound listening to the hum.
//
// Get into the compound without waking them (take them one by one, or
// fight it out); get the generator going, which every Hollow on the hill
// will hear, and hold the shelter while it warms up; sit with him while
// the radio talks back; then decide what the loop says from now on.
//
// The site is laid out like a real one: a three-legged self-supporting
// lattice tower, wider at the base the taller it goes; a 12 x 20 ft
// equipment shelter; an ice bridge (the covered cable tray from shelter to
// tower); a diesel generator on a slab; chain-link and barbed wire round
// it; a red flashing beacon (an L-864 flashes 30 times a minute) on top and
// steady red side lights halfway up.

import * as THREE from "three";
import { surface } from "../surface";
import { enemies, player, toast } from "../ctx";
import { showNote } from "../history";
import { choose } from "../choice";
import type { Person } from "../people";
import type { Line } from "../script";
import { patrol, shootNearest, Tale } from "../storykit";
import { save } from "../save";
import type { Enemy } from "../enemies";

const ABEL = { name: "Abel", pitch: 0.8, rate: 0.9 };
const A = (t: string): Line => ["TEO", t, ABEL];
const RADIO = (name: string, t: string, pitch = 1): Line => ["INES", t, { name, pitch, rate: 1 }];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const TOWER_H = 46; // 150 ft
const BASE = 6.2; // face width at the foot
const TOP = 1.4; // face width at the top
const SHELTER = { x: -9, z: -2, w: 6.1, d: 3.7, h: 3.0 }; // 20 x 12 ft
const GEN = { x: -9, z: 5.2 };
const FENCE = 15; // half-size of the compound

const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

class Transmitter extends Tale {
  readonly id = "transmitter";
  readonly title = "The Transmitter";
  readonly site = "transmitter" as const;
  abel!: Person;
  private sentries: Enemy[] = [];
  private beacon!: THREE.Mesh;
  private beaconLight!: THREE.PointLight;
  private side: THREE.Mesh[] = [];
  private genOn = false;
  private t = 0;
  private shotT = 3;

  hold = this.fight({
    name: "The generator",
    center: () => this.L(SHELTER.x, 0, SHELTER.z),
    retry: () => this.L(SHELTER.x + 4, 0, SHELTER.z - 5),
    leash: 70,
    hold: 75,
    protect: { name: "Shelter", pos: () => this.L(SHELTER.x, 0, SHELTER.z), hp: 180 },
    waves: [
      { kinds: ["hollow", "hollow", "hollow", "hollow"], ring: [20, 28], delay: 3, say: [R("That's it, they've heard it. Every one on the hill.")] },
      { kinds: ["runner", "runner", "hollow"], ring: [22, 30], delay: 14 },
      { kinds: ["shaman", "hollow", "hollow"], ring: [24, 30], delay: 16, say: [A("The tall one. It is singing to them. Stop it singing!")] },
      { kinds: ["brute", "runner", "runner"], ring: [18, 24], delay: 18, say: [R("Brute at the fence. It's going to come straight through.")] },
      { kinds: ["hollow", "hollow", "runner", "hollow"], ring: [16, 24], delay: 12 },
    ],
  });

  constructor() {
    super();
    this.zones = [
      {
        at: () => this.L(0, 0, 0),
        r: 52,
        when: () => this.step === "",
        run: async () => {
          this.step = "sneak";
          toast("Story · The Transmitter", 3600);
          this.wakeSentries();
          await this.talk([
            R("Listen. Under the wind. A voice."),
            RADIO("Radio", "...if you can hear this, you are not alone. This is Cole Hill. Come to the light on the hill. If you can hear this, you are not—"),
            Y("And they're all standing in the compound, listening to it."),
            R("Five, six of them. Still. Get in quiet, take them one at a time. Or don't. But the door's on the far side."),
          ]);
        },
      },
    ];
    this.beats = [
      {
        at: () => this.L(SHELTER.x + SHELTER.w / 2 + 0.3, 1.2, SHELTER.z),
        r: 2.2,
        label: () => (this.sentriesLeft() > 0 ? "Knock (they're still in the yard)" : "Knock on the shelter door"),
        when: () => this.step === "sneak",
        run: async () => {
          if (this.sentriesLeft() > 0) {
            // knocking wakes the yard: it becomes a fight
            for (const e of this.sentries) if (e.hp > 0) e.unaware = false;
            await this.talk([R("Well. They know we're here now.")]);
            return;
          }
          this.step = "power";
          await this.talk([
            A("Who is that? Say something. Something they wouldn't say."),
            Y("...I've got a terrible singing voice and a friend in my head who never shuts up."),
            R("Rude."),
            A("Ha. Alright. Alright. Come in, close it behind you. I am Abel. I have been talking to nobody for forty days."),
            A("The batteries are at eleven percent. When they go, the loop goes. The generator is outside, east wall. It has diesel. It has not been started because it is very, very loud."),
            Y("And everything on the hill comes to see."),
            A("Yes. Forty minutes of warm-up before I can switch over. I can do it faster. Ten minutes. Maybe less. If you hold the door."),
          ]);
        },
      },
      {
        at: () => this.L(GEN.x + 1.5, 1.0, GEN.z),
        r: 2.2,
        label: () => (this.hold.state === "idle" ? "Start the generator" : "The generator"),
        when: () => this.step === "power" && this.hold.state === "idle",
        run: () => void this.startGen(),
      },
      {
        at: () => this.L(SHELTER.x, 1.2, SHELTER.z),
        r: 2.6,
        label: "Sit with Abel by the radio",
        when: () => this.step === "rest",
        run: async () => {
          this.abel.setBase("sitTalk", 0.6, 0.4);
          const heard = this.heard();
          await this.rest(this.L(SHELTER.x + 1.4, 0, SHELTER.z + 0.9), this.L(SHELTER.x - 1, 0, SHELTER.z + 0.9), [
            A("Sit. That box is a battery, it is very comfortable. There is tea. It is mostly hot water and a memory of tea."),
            A("Twenty years I kept these relays alive. Ambulances, fire, the school buses. You never think about the radio until there is no radio."),
            R("Who did you record the loop for?"),
            A("My daughter is in the city. Was. Is. I do not know the word for it yet. She has a scanner. She used to listen to my channel to know when I was coming home."),
            A("So I talk. In case. ...Listen. The squelch. Somebody is keying up."),
            ...heard,
            A("Forty days. Forty days of nobody. And now three voices in one night."),
          ]);
          this.step = "choose";
          this.place();
        },
      },
      {
        at: () => this.L(SHELTER.x - 0.6, 1.2, SHELTER.z + 1.2),
        r: 2.4,
        label: "Read the log on the desk",
        when: () => this.step !== "" && this.step !== "sneak",
        run: async () => {
          showNote([
            "<b>Station log, Cole Hill relay. Black biro, then pencil.</b>",
            "<b>Day 1.</b> Grid down 03:12. Batteries holding. All channels dead but mine.",
            "<b>Day 4.</b> Recorded the loop. Feels foolish. Leaving it on.",
            "<b>Day 9.</b> They came up the access road. They stand by the fence and listen to the hum. They don't come in while it hums.",
            "<b>Day 22.</b> Battery 38%. Rationed the heater.",
            "<b>Day 40.</b> 11%. If anybody reads this: the generator pull-cord is behind the panel, not on it. Prime it first. Three pumps.",
          ]);
        },
      },
      {
        at: () => this.L(SHELTER.x, 1.2, SHELTER.z),
        r: 2.6,
        label: "Decide what the loop says",
        when: () => this.step === "choose",
        run: () => void this.decide(),
      },
    ];
  }

  private sentriesLeft() {
    return this.sentries.filter((e) => e.hp > 0 && enemies.list.includes(e)).length;
  }
  private wakeSentries() {
    if (this.sentries.length && this.sentriesLeft() > 0) return;
    this.sentries = patrol(
      [
        [2, 0, 6],
        [-2, 0, -8],
        [6, 0, -3],
        [-4, 0, 9],
        [9, 0, 7],
        [-13, 0, -9],
      ].map(([x, y, z]) => this.L(x, y, z)),
      "hollow",
    );
  }

  private heard(): Line[] {
    const lines: Line[] = [RADIO("Radio", "...Cole Hill, Cole Hill, this is— is anyone actually there? Over.", 1.1)];
    const went = save.flags["lookout.went"];
    if (went === "quarry") lines.push(RADIO("Hale (radio)", "Cole Hill, this is Pell Ridge Lookout, at the quarry now. Thirty-some people here and a gate that holds. I hear you fine. Over.", 0.84));
    else if (went === "settlement") lines.push(RADIO("Hale (radio)", "Cole Hill, this is Pell Ridge Lookout, in the valley camp. I hear you fine. There's a fire here that never goes out. Over.", 0.84));
    else lines.push(RADIO("Radio", "Cole Hill, this is a truck on the old county road, six of us. We thought we were the last. Over.", 0.95));
    lines.push(A("This is Cole Hill. I hear you. I hear you. Stay on this channel. Over."));
    return lines;
  }

  private async startGen() {
    if (this.hold.state === "on") return;
    await this.talk([A("Three pumps of the primer. Cord's behind the panel. Pull like you mean it, then get inside the fence and stay there.")]);
    this.genOn = true;
    toast("The generator coughs, catches, and roars.", 2600);
    const won = await this.hold.run();
    if (!won) {
      this.genOn = false;
      return;
    }
    this.step = "rest";
    await this.talk([
      A("Switching over... now. ...Mains. We have mains! Twenty kilowatts of ugly diesel. It is the most beautiful sound in the world."),
      R("They've stopped coming. The hum's louder than the loop ever was. They don't like it."),
      A("Come in. Sit. You have earned a terrible cup of tea."),
    ]);
  }

  private async decide() {
    await this.talk([
      A("The loop. With mains I can put it out at full power. Two hundred kilometres. More, at night."),
      A("It says: come to the light on the hill. And they come. People. And Hollows, who come to anything that hums."),
      R("Or he says nothing. And the hill stays quiet, and he stays alive, and nobody finds anybody."),
    ]);
    this.busy = true;
    const pick = await choose("The loop", "Full power: tell them where the valley is", "Keep it quiet: listen only, answer the ones who call");
    this.busy = false;
    this.setFlag("loop", pick === 0 ? "loud" : "quiet");
    await this.talk(
      pick === 0
        ? [
            Y("Full power. Tell them the valley. Tell them there's a fire."),
            A("Then I will need a bigger fence. ...This is Cole Hill. If you can hear this, you are not alone. Go to the valley, follow the river, look for the fire..."),
          ]
        : [
            Y("Listen. Answer the ones who call. Don't light a beacon for everything with teeth."),
            A("A careful man's answer. My daughter would say a coward's. ...Alright. We listen. And when someone calls, Cole Hill answers."),
          ],
    );
    await this.complete("transmitter", [R("Forty days of talking to nobody. Somebody answered.")]);
  }

  protected place() {
    if (!this.abel) return;
    this.abel.root.visible = true;
    this.abel.root.position.set(SHELTER.x - 1, this.G(SHELTER.x, SHELTER.z), SHELTER.z + 0.9);
    this.abel.root.rotation.y = Math.PI / 2;
    this.abel.setBase(this.step === "choose" || this.done ? "sitTalk" : "sit", 0.6, 0.4);
    this.genOn = this.genOn || this.done || this.step === "rest" || this.step === "choose";
  }

  protected indoors(p: THREE.Vector3) {
    const l = p.clone().sub(this.C);
    return Math.abs(l.x - SHELTER.x) < SHELTER.w / 2 && Math.abs(l.z - SHELTER.z) < SHELTER.d / 2 && l.y < this.G(l.x, l.z) + 3;
  }

  protected tick(dt: number) {
    this.t += dt;
    // the beacon: 30 flashes a minute, a short bright pulse
    const ph = (this.t % 2) / 2;
    const on = ph < 0.25 ? Math.sin((ph / 0.25) * Math.PI) : 0;
    (this.beacon.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.4 + on * 5;
    this.beaconLight.intensity = on * 6;
    // the generator shakes on its mounts while it runs
    if (this.genOn && this.gen) this.gen.position.y = this.G(GEN.x, GEN.z) + Math.sin(this.t * 90) * 0.004;
    // Abel shoots out of the shelter's door during the hold
    if (this.hold.state === "on") {
      this.shotT -= dt;
      if (this.shotT <= 0) {
        this.shotT = 6 + Math.random() * 4;
        shootNearest(this.L(SHELTER.x + SHELTER.w / 2, 1.5, SHELTER.z), player.pos, 26, 2);
      }
    }
  }

  private gen: THREE.Object3D | null = null;

  protected build() {
    const steel = std(0xa4a9aa, { metalness: 0.65, roughness: 0.45 });
    const conc = surface(std(0x9c9890, { roughness: 0.95 }), "concrete");
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

    // ---- the tower: three legs on a triangle, tapering, X-braced panels
    const corner = (i: number, y: number) => {
      const w = BASE + (TOP - BASE) * (y / TOWER_H);
      const r = w / Math.sqrt(3); // circumradius of the triangle
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
      return V(Math.cos(a) * r, y, Math.sin(a) * r);
    };
    for (let i = 0; i < 3; i++) {
      this.beam(corner(i, 0), corner(i, TOWER_H), 0.2, steel);
      const f = corner(i, 0);
      this.box(1.1, 0.6, 1.1, conc, f.x, -0.25, f.z, 0, false);
    }
    this.block(BASE * 0.55, TOWER_H * 0.25, BASE * 0.55, 0, 0, 0);
    const panels = 12;
    for (let p = 0; p < panels; p++) {
      // panels get shorter toward the top, like the real ones
      const y0 = TOWER_H * (1 - Math.pow(1 - p / panels, 1.15));
      const y1 = TOWER_H * (1 - Math.pow(1 - (p + 1) / panels, 1.15));
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3;
        this.beam(corner(i, y0), corner(j, y1), 0.06, steel);
        this.beam(corner(j, y0), corner(i, y1), 0.06, steel);
        this.beam(corner(i, y1), corner(j, y1), 0.07, steel);
      }
    }
    // antennas: panel antennas on a top platform, two dishes, a whip
    for (let i = 0; i < 3; i++) {
      const c = corner(i, TOWER_H - 2);
      const out = c.clone().setY(0).normalize();
      for (let k = -1; k <= 1; k++) {
        const ant = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.8, 0.12), std(0xe8e6e0, { roughness: 0.6 }));
        const side = new THREE.Vector3(-out.z, 0, out.x).multiplyScalar(k * 0.5);
        ant.position.copy(c).addScaledVector(out, 0.5).add(side);
        ant.lookAt(ant.position.clone().add(out));
        this.root.add(ant);
      }
    }
    for (const [y, a] of [[TOWER_H * 0.62, 0.6], [TOWER_H * 0.7, 2.6]] as const) {
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.5, 20, 1, true), std(0xe0ddd4, { roughness: 0.7, side: THREE.DoubleSide }));
      const c = corner(0, y);
      dish.position.set(Math.cos(a) * 1.6 + c.x * 0.2, y, Math.sin(a) * 1.6 + c.z * 0.2);
      dish.rotation.z = Math.PI / 2;
      dish.rotation.y = -a;
      this.root.add(dish);
    }
    this.beam(V(0, TOWER_H, 0), V(0, TOWER_H + 4, 0), 0.06, steel);
    // the beacon on top and the steady side lights halfway
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshStandardMaterial({ color: 0x400806, emissive: 0xff1a0a, emissiveIntensity: 1, roughness: 0.3 }));
    this.beacon.position.set(0, TOWER_H + 4.2, 0);
    this.root.add(this.beacon);
    this.beaconLight = new THREE.PointLight(0xff2a14, 0, 40, 1.6);
    this.beaconLight.position.copy(this.beacon.position);
    this.root.add(this.beaconLight);
    for (let i = 0; i < 3; i++) {
      const c = corner(i, TOWER_H / 2);
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshStandardMaterial({ color: 0x300606, emissive: 0xff2010, emissiveIntensity: 2.2 }));
      s.position.copy(c).multiplyScalar(1.04).setY(TOWER_H / 2);
      this.root.add(s);
      this.side.push(s);
    }

    // ---- the equipment shelter: precast concrete, a steel door, AC unit
    const S = SHELTER;
    const gy = this.G(S.x, S.z);
    this.box(S.w + 0.4, 0.25, S.d + 0.4, conc, S.x, gy - 0.1, S.z, 0, false);
    const wall = surface(std(0xc9c4b6, { roughness: 0.9 }), "concrete"); // precast panels
    const t = 0.15;
    this.box(S.w, S.h, t, wall, S.x, gy, S.z - S.d / 2);
    this.box(S.w, S.h, t, wall, S.x, gy, S.z + S.d / 2);
    this.box(t, S.h, S.d, wall, S.x - S.w / 2, gy, S.z);
    // the door end (east), a doorway 0.95 wide
    const seg = (S.d - 0.95) / 2;
    for (const s of [-1, 1]) this.box(t, S.h, seg, wall, S.x + S.w / 2, gy, S.z + s * (0.475 + seg / 2));
    this.box(t, S.h - 2.1, 0.95, wall, S.x + S.w / 2, gy + 2.1, S.z, 0, false);
    const door = this.box(0.05, 2.08, 0.92, std(0x6a6e6c, { metalness: 0.5, roughness: 0.5 }), S.x + S.w / 2 + 0.55, gy, S.z + 0.5, 1.2, false);
    void door;
    this.box(S.w + 0.3, 0.2, S.d + 0.3, std(0xa8a49a), S.x, gy + S.h, S.z, 0, true);
    // the wall-mount air conditioner on the south wall
    this.box(1.0, 1.1, 0.35, std(0xd6d2c4, { roughness: 0.6 }), S.x - 1.2, gy + 1.2, S.z - S.d / 2 - 0.25, 0, false);
    // inside: equipment racks, battery strings, a desk with the radio and a lamp
    const rackM = std(0x2a2c2e, { metalness: 0.4, roughness: 0.6 });
    for (let i = 0; i < 4; i++) this.box(0.6, 2.1, 0.8, rackM, S.x - S.w / 2 + 0.5 + i * 0.75, gy, S.z - S.d / 2 + 0.55);
    for (let i = 0; i < 3; i++) this.box(0.9, 0.45, 0.35, std(0x3a3e40), S.x + 0.7, gy + i * 0.48, S.z - S.d / 2 + 0.35, 0, false);
    this.box(1.4, 0.75, 0.6, std(0x5a4c3c), S.x - 0.6, gy, S.z + S.d / 2 - 0.4);
    const radio = this.box(0.42, 0.14, 0.3, std(0x202224, { metalness: 0.3 }), S.x - 0.6, gy + 0.75, S.z + S.d / 2 - 0.4, 0, false);
    void radio;
    const dial = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.05), new THREE.MeshBasicMaterial({ color: 0x8aff9a, toneMapped: false }));
    dial.position.set(S.x - 0.6, gy + 0.83, S.z + S.d / 2 - 0.56);
    dial.rotation.y = Math.PI;
    this.root.add(dial);
    const lamp = new THREE.PointLight(0xffd8a0, 1.4, 7, 1.6);
    lamp.position.set(S.x - 0.2, gy + 1.5, S.z + 0.6);
    this.root.add(lamp);
    // a seat for you (a battery box) and his chair
    this.box(0.5, 0.42, 0.4, std(0x3a3e40), S.x + 1.4, gy, S.z + 0.9);

    // ---- the ice bridge: a covered steel tray on posts, shelter to tower
    const a = V(S.x + 1.2, gy + 2.6, S.z - 0.2);
    const b = V(-1.8, this.G(-1.8, -0.6) + 2.6, -0.6);
    this.beam(a, b, 0.6, std(0x9ea3a4, { metalness: 0.6, roughness: 0.5 }));
    for (let k = 1; k < 4; k++) {
      const p = a.clone().lerp(b, k / 4);
      this.beam(V(p.x, this.G(p.x, p.z), p.z), p, 0.08, steel);
    }

    // ---- the generator: a diesel set in a weather enclosure, on a slab, with its tank
    const g = new THREE.Group();
    g.position.set(GEN.x, this.G(GEN.x, GEN.z), GEN.z);
    this.root.add(g);
    this.gen = g;
    this.box(3.4, 0.2, 1.6, conc, 0, -0.05, 0, 0, false, g);
    this.box(2.9, 1.5, 1.1, std(0xc8c0a8, { metalness: 0.3, roughness: 0.6 }), 0, 0.15, 0, 0, false, g);
    this.box(0.4, 0.7, 0.04, std(0x2a2a2a), 1.0, 0.6, 0.57, 0, false, g);
    this.beam(V(-1.1, 1.65, 0), V(-1.1, 2.3, 0), 0.08, std(0x3a3a3a, { metalness: 0.6 }), g);
    this.block(3.2, 1.7, 1.4, GEN.x, this.G(GEN.x, GEN.z), GEN.z);

    // ---- the compound fence: chain-link panels, posts, barbed wire on arms
    const meshM = new THREE.MeshStandardMaterial({ color: 0x8e9496, metalness: 0.5, roughness: 0.6, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
    const postM = std(0x8a8f90, { metalness: 0.6, roughness: 0.5 });
    for (const [x0, z0, x1, z1] of [[-FENCE, -FENCE, FENCE, -FENCE], [FENCE, -FENCE, FENCE, FENCE], [FENCE, FENCE, -FENCE, FENCE], [-FENCE, FENCE, -FENCE, -FENCE]] as const) {
      const n = 10;
      for (let i = 0; i < n; i++) {
        const xa = x0 + ((x1 - x0) * i) / n, za = z0 + ((z1 - z0) * i) / n;
        const xb = x0 + ((x1 - x0) * (i + 1)) / n, zb = z0 + ((z1 - z0) * (i + 1)) / n;
        // a gap for the gate in the east side, where the access road comes in
        const gate = x0 === FENCE && x1 === FENCE && (i === 4 || i === 5);
        const ya = this.G(xa, za), yb = this.G(xb, zb);
        this.beam(V(xa, ya, za), V(xa, ya + 2.4, za), 0.06, postM);
        if (gate) continue;
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(Math.hypot(xb - xa, zb - za), 2.1), meshM);
        pane.position.set((xa + xb) / 2, (ya + yb) / 2 + 1.05, (za + zb) / 2);
        pane.rotation.y = Math.atan2(-(zb - za), xb - xa);
        this.root.add(pane);
        this.block(Math.hypot(xb - xa, zb - za), 2.1, 0.1, (xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2, Math.atan2(-(zb - za), xb - xa));
        for (const h of [2.2, 2.35, 2.5]) this.beam(V(xa, ya + h, za), V(xb, yb + h, zb), 0.012, postM);
      }
    }
    // the gate, hanging open off its hinge
    const gx = FENCE, gz = -FENCE * 0.2;
    const gp = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.0), meshM);
    gp.position.set(gx + 1.2, this.G(gx, gz) + 1.0, gz + 1.0);
    gp.rotation.y = 0.9;
    this.root.add(gp);
    // a propane tank and a sign on the fence
    const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 1.6, 6, 14), std(0xe6e2d6, { roughness: 0.5, metalness: 0.2 }));
    tank.rotation.z = Math.PI / 2;
    tank.position.set(-12, this.G(-12, 10) + 0.75, 10);
    this.root.add(tank);

    // Abel: fifty-eight, a fleece over a work shirt, reading glasses on a cord
    this.abel = this.person(
      { sex: "m", skin: 3, hair: "buzzed", hairColor: 0x3a3632, top: 0x4a5a6a, sleeves: true, pants: 0x34383c, boots: true, shoes: 0x2a2420, jacket: 0x2c3a46, height: 1.0, width: 1.04 },
      SHELTER.x - 1,
      SHELTER.z + 0.9,
      Math.PI / 2,
    );
  }
}

export const transmitter = new Transmitter();
