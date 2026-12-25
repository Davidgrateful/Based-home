// STORY 9: THE ORCHARD. Lindqvist Orchard, southwest of the valley.
// Pearl and Josiah Lindqvist have kept bees and apples on this slope for
// fifty-one years. Josiah went blind in '19; Pearl is his eyes. They never
// left, because the bees can't. For a week now something has been taking
// the hens and the dog, something quick that runs in packs between the
// rows at dusk: the Things.
//
// Hunt the pack through the rows (they circle, they flank; keep your back
// to a trunk); sit on the porch with bread and the last of the honey and
// last year's cider; then help Pearl take the honey off the hives while
// the pack comes back, with the smoker going and Josiah counting them by
// sound; then decide whether the Lindqvists leave their bees.
//
// Semi-dwarf apple trees about 4 x 5.5 m apart in rows; Langstroth hives,
// a 10-frame box about 20 x 16 in with deep boxes 9 5/8 in tall, on
// stands at the end of the rows; a farmhouse porch; a cider press.

import * as THREE from "three";
import { player, toast } from "../ctx";
import { choose } from "../choice";
import type { Person } from "../people";
import type { Line } from "../script";
import { shootNearest, Tale } from "../storykit";

const PEARL = { name: "Pearl", pitch: 1.0, rate: 0.92 };
const JOSIAH = { name: "Josiah", pitch: 0.78, rate: 0.85 };
const P = (t: string): Line => ["INES", t, PEARL];
const J = (t: string): Line => ["TEO", t, JOSIAH];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const ROWS = 6;
const COLS = 6;
const DX = 4.0;
const DZ = 5.5;
const HIVES = [new THREE.Vector3(14, 0, -8), new THREE.Vector3(14, 0, -6.4), new THREE.Vector3(14, 0, -4.8)];
const PORCH = { x: -16, z: 10 };

const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

class Orchard extends Tale {
  readonly id = "orchard";
  readonly title = "The Orchard";
  readonly site = "orchard" as const;
  pearl!: Person;
  josiah!: Person;
  private hiveLids: THREE.Mesh[] = [];
  private smoke = 0;
  private taken = 0;
  private shotT = 5;

  pack = this.fight({
    name: "The rows",
    center: () => this.L(0, 0, 0),
    retry: () => this.L(PORCH.x + 3, 0, PORCH.z - 3),
    leash: 80,
    waves: [
      { kinds: ["thing", "thing", "thing"], ring: [10, 16], rise: false, say: [R("There. Low, between the trunks. Three. They're circling you.")] },
      { kinds: ["thing", "thing", "thing", "thing"], ring: [12, 18], rise: false, delay: 1.5, say: [J("More coming from the top rows. I can hear them in the grass.")] },
      { kinds: ["thing", "thing", "brute"], ring: [14, 20], rise: false, delay: 2, say: [P("Behind you! By the old Gravenstein!")] },
    ],
  });

  honey = this.fight({
    name: "The hives",
    center: () => this.L(12, 0, -6.4),
    retry: () => this.L(8, 0, -2),
    leash: 60,
    hold: 55,
    protect: { name: "Pearl", pos: () => this.pearl.root.position.clone().add(this.C), hp: 110 },
    waves: [
      { kinds: ["thing", "thing"], ring: [14, 20], rise: false, delay: 3, say: [J("Two. Coming up the third row. Quick ones.")] },
      { kinds: ["thing", "thing", "thing"], ring: [14, 22], rise: false, delay: 12 },
      { kinds: ["thing", "thing", "hollow", "hollow"], ring: [14, 22], delay: 14, say: [J("Something slower too. Dragging its feet.")] },
      { kinds: ["thing", "thing", "thing", "thing"], ring: [12, 18], rise: false, delay: 12, say: [P("Last box! Keep them off me!")] },
    ],
  });

  constructor() {
    super();
    this.zones = [
      {
        at: () => this.L(0, 0, 0),
        r: 50,
        when: () => this.step === "",
        run: async () => {
          this.step = "pack";
          toast("Story · The Orchard", 3600);
          await this.talk([
            R("Apple trees. And bees, I can hear them. Somebody's kept this place."),
            P("You there! Don't come down the rows! Not at this hour!"),
            Y("Why not?"),
            J("Because it's dusk, son. And they're already in the trees. Listen."),
            R("...Movement. Fast. Low to the ground. Not Hollows. Things."),
          ]);
          void this.hunt();
        },
      },
    ];
    this.beats = [
      {
        at: () => this.L(0, 1, 0),
        r: 4,
        label: "Hunt the pack",
        when: () => this.step === "pack" && this.pack.state === "idle",
        run: () => void this.hunt(),
      },
      {
        at: () => this.L(PORCH.x, 1.4, PORCH.z),
        r: 2.6,
        label: "Sit on the porch with them",
        when: () => this.step === "rest",
        run: async () => {
          this.pearl.setBase("sitTalk", 0.6, 0.4);
          this.josiah.setBase("sit", 0.6, 0.4);
          await this.rest(this.L(PORCH.x + 1.2, 0.6, PORCH.z - 0.2), this.L(0, 0, 0), [
            P("Bread's from yesterday. Honey's from June. The cider's from last October and it's got a kick, so sip it."),
            J("Fifty-one years we've been on this hill. Pearl's father planted the Gravensteins. Pearl planted the rest."),
            P("He means I made him plant them. He did the digging. I did the pointing."),
            J("Still do. She's my eyes now. Have been since '19. I do the listening."),
            R("You never thought of leaving? When the sky went?"),
            P("And go where? The bees don't travel. You can't put sixty thousand bees in a station wagon and say 'there, there'."),
            J("Pearl. The hives. If we're to take the honey off before the frost, it's tonight. They're quieter at night."),
            P("And so are we. ...You. You can swing that thing. Walk with me to the hives?"),
          ]);
          this.step = "hives";
          this.place();
        },
      },
      {
        at: () => this.L(12.6, 1.2, -6.4),
        r: 2.6,
        label: () => (this.honey.state === "on" ? `Help her (${this.taken}/3)` : "Light the smoker and start"),
        when: () => this.step === "hives" && this.honey.state === "idle",
        run: () => void this.takeHoney(),
      },
      {
        at: () => this.L(PORCH.x, 1.4, PORCH.z),
        r: 2.6,
        label: "Talk about the bees",
        when: () => this.step === "choose",
        run: () => void this.decide(),
      },
    ];
  }

  private async hunt() {
    if (this.pack.state === "on") return;
    const won = await this.pack.run();
    if (!won) return;
    this.step = "rest";
    await this.talk([J("That's all of them. I counted the feet. Pearl, put the kettle on, we've got company."), P("Come up to the porch. Mind the second step, it's been loose since Nixon.")]);
  }

  private async takeHoney() {
    if (this.honey.state === "on") return;
    this.smoke = 1;
    this.taken = 0;
    void this.walkTo(this.pearl, 13, -6.4, 0.8);
    const lift = setInterval(() => {
      if (this.honey.state !== "on") return clearInterval(lift);
      if (this.taken < 3) {
        this.hiveLids[this.taken].position.y += 0.5;
        this.hiveLids[this.taken].rotation.z = 0.5;
        this.taken++;
      }
    }, 17000);
    const won = await this.honey.run();
    clearInterval(lift);
    this.smoke = 0;
    if (!won) {
      for (const l of this.hiveLids) {
        l.rotation.z = 0;
      }
      this.place();
      return;
    }
    this.taken = 3;
    this.step = "choose";
    this.place();
    await this.talk([P("Three supers. Forty pounds of honey if it's an ounce. Josiah! We're alive and we're rich!"), J("I heard. I heard every one of them, and I heard you. Come up, both of you.")]);
  }

  private async decide() {
    await this.talk([
      Y("There's a settlement in the valley. A fire, walls, people. You'd be safe."),
      J("And the bees?"),
      P("We'd close them up at night and drive them down at dawn. You can move a hive three miles or three feet. Anything between, they fly home to where it was and die looking."),
      J("So it's all of them or none of them. And all of them means a truck and two trips and the pack in the rows."),
    ]);
    this.busy = true;
    const pick = await choose("The Lindqvists", "Move the hives down to the valley: you'll ride shotgun", "Stay with the bees: you'll come back with news");
    this.busy = false;
    this.setFlag("bees", pick === 0 ? "valley" : "orchard");
    await this.talk(
      pick === 0
        ? [Y("All of them. Two trips. I'll ride in the back with the hives."), P("You'll be stung fifty times."), Y("I've had worse days."), J("Ha! I like him, Pearl. Pack the cider.")]
        : [Y("Stay. Keep them. I'll bring news, and I'll bring people to buy honey."), P("We'll have the kettle on."), J("And I'll be listening for you. I'll know your step now.")],
    );
    await this.complete("orchard", [R("Fifty-one years, sixty thousand bees and one porch step loose since Nixon.")]);
  }

  protected place() {
    if (!this.pearl) return;
    const s = this.step;
    this.pearl.root.position.set(PORCH.x + 0.4, this.G(PORCH.x, PORCH.z) + 0.6, PORCH.z - 0.2);
    this.pearl.root.rotation.y = Math.PI * 0.75;
    this.josiah.root.position.set(PORCH.x + 2.0, this.G(PORCH.x, PORCH.z) + 0.6, PORCH.z - 0.2);
    this.josiah.root.rotation.y = Math.PI * 0.75;
    const sit = s === "rest" || s === "choose" || this.done;
    this.pearl.setBase(sit ? "sitTalk" : "idle", 0.6, 0.4);
    this.josiah.setBase(sit || s === "hives" ? "sit" : "idle", 0.6, 0.4);
    if (s === "hives") this.pearl.root.position.set(10.5, this.G(10.5, -4), -4);
  }

  protected tick(dt: number) {
    // smoke from the smoker, a little puff-cloud that hangs over the hives
    if (this.smokeP) {
      this.smokeP.visible = this.smoke > 0;
      if (this.smoke > 0) {
        this.smokeP.position.copy(this.pearl.root.position).add(new THREE.Vector3(0.3, 1.0, 0));
        this.smokeP.rotation.y += dt * 0.6;
      }
    }
    // Josiah calls the shots from the porch; Pearl's shotgun at the hives
    if (this.honey.state === "on") {
      this.shotT -= dt;
      if (this.shotT <= 0) {
        this.shotT = 7 + Math.random() * 4;
        shootNearest(this.pearl.root.position.clone().add(this.C).add(new THREE.Vector3(0, 1.3, 0)), player.pos, 14, 3);
      }
    }
  }

  private smokeP: THREE.Object3D | null = null;

  protected build() {
    // the rows: trunks and crowns instanced (thirty-six trees, two draw calls)
    const trunkG = new THREE.CylinderGeometry(0.09, 0.14, 1.4, 7);
    trunkG.translate(0, 0.7, 0);
    const crownG = new THREE.IcosahedronGeometry(1.5, 1);
    crownG.scale(1, 0.78, 1);
    const trunks = new THREE.InstancedMesh(trunkG, std(0x4a3a2a, { roughness: 1 }), ROWS * COLS);
    const crowns = new THREE.InstancedMesh(crownG, std(0x3e5a2a, { roughness: 0.9 }), ROWS * COLS);
    const fruit = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 6, 4), std(0xa8301e, { roughness: 0.5 }), ROWS * COLS * 14);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    let fi = 0;
    let k = 0;
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const x = -10 + c * DX + ((r * 7 + c * 3) % 5) * 0.08;
        const z = -13 + r * DZ;
        const y = this.G(x, z);
        const s = 0.85 + ((r * 13 + c * 7) % 7) * 0.04;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (r * 31 + c * 17) % 6);
        trunks.setMatrixAt(k, m.compose(v.set(x, y, z), q, sc.set(s, s, s)));
        crowns.setMatrixAt(k, m.compose(v.set(x, y + 1.4 + 1.0 * s, z), q, sc.set(s, s, s)));
        for (let a = 0; a < 14; a++) {
          const t = a * 2.4;
          fruit.setMatrixAt(fi++, m.compose(v.set(x + Math.cos(t) * 1.3 * s, y + 1.6 + (a % 4) * 0.35 * s, z + Math.sin(t) * 1.3 * s), q, sc.set(1, 1, 1)));
        }
        this.block(0.35, 1.6, 0.35, x, y, z);
        k++;
      }
    for (const im of [trunks, crowns, fruit]) {
      im.castShadow = im.receiveShadow = true;
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      this.root.add(im);
    }
    // windfalls in the grass
    for (let i = 0; i < 40; i++) {
      const x = -11 + ((i * 37) % 24), z = -14 + ((i * 53) % 30);
      const a = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4), std(0x8a3a1e, { roughness: 0.7 }));
      a.position.set(x, this.G(x, z) + 0.03, z);
      this.root.add(a);
    }
    // the hives on their stands: a deep, two supers, a telescoping lid
    const white = std(0xe8e4d8, { roughness: 0.8 });
    for (const h of HIVES) {
      const y = this.G(h.x, h.z);
      this.box(0.6, 0.4, 0.55, std(0x5a4a3a), h.x, y, h.z);
      this.box(0.505, 0.245, 0.41, white, h.x, y + 0.4, h.z, 0, false);
      this.box(0.505, 0.17, 0.41, std(0xd8cc9a, { roughness: 0.8 }), h.x, y + 0.645, h.z, 0, false);
      this.box(0.505, 0.17, 0.41, std(0xe0d8b8, { roughness: 0.8 }), h.x, y + 0.815, h.z, 0, false);
      const lid = this.box(0.56, 0.06, 0.46, std(0x9a9a98, { metalness: 0.6, roughness: 0.4 }), h.x, y + 0.985, h.z, 0, false);
      this.hiveLids.push(lid as THREE.Mesh);
      // bees: a few dots hanging round the entrance
      for (let b = 0; b < 6; b++) {
        const bee = new THREE.Mesh(new THREE.SphereGeometry(0.008, 4, 3), std(0x2a2010));
        bee.position.set(h.x - 0.3 - b * 0.03, y + 0.45 + (b % 3) * 0.05, h.z + (b - 3) * 0.04);
        this.root.add(bee);
      }
    }
    // the smoker's smoke
    const sm = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 1), new THREE.MeshStandardMaterial({ color: 0xc8c8c4, transparent: true, opacity: 0.25, depthWrite: false, roughness: 1 }));
    sm.visible = false;
    this.root.add(sm);
    this.smokeP = sm;

    // the farmhouse porch (the house itself sits behind it)
    const hx = PORCH.x, hz = PORCH.z;
    const gy = this.G(hx, hz);
    const siding = std(0xc8b89a, { roughness: 0.9 });
    this.box(9, 0.6, 2.4, std(0x7a6a5a), hx + 1, gy, hz, 0, true);
    for (const s of [-1, 1]) this.beam(new THREE.Vector3(hx + 1 + s * 4.3, gy + 0.6, hz - 1.1), new THREE.Vector3(hx + 1 + s * 4.3, gy + 3.2, hz - 1.1), 0.1, std(0xe8e4dc));
    this.box(9.4, 0.12, 2.8, std(0x5a5048), hx + 1, gy + 3.2, hz - 0.1, 0, false);
    this.box(9, 3.6, 7, siding, hx + 1, gy + 0.6, hz + 4.7);
    this.box(1.4, 0.42, 0.5, std(0x6a5a48), hx + 1.2, gy + 0.6, hz - 0.2, 0, false);
    this.box(0.8, 0.42, 0.5, std(0x6a5a48), hx + 2.2, gy + 0.6, hz - 0.2, 0, false);
    for (let i = 0; i < 3; i++) this.box(1.6, 0.2, 0.35, std(0x6a5a4a), hx + 1, gy + i * 0.2, hz - 1.4 - i * 0.3);
    const lamp = new THREE.PointLight(0xffc888, 1.2, 9, 1.6);
    lamp.position.set(hx + 1, gy + 2.8, hz - 0.4);
    this.root.add(lamp);
    // the cider press under a lean-to
    const px = -14, pz = 2;
    const py = this.G(px, pz);
    this.box(0.9, 0.8, 0.9, std(0x6a4a30, { roughness: 0.8 }), px, py, pz);
    this.beam(new THREE.Vector3(px, py + 0.8, pz), new THREE.Vector3(px, py + 1.8, pz), 0.07, std(0x3a3a3a, { metalness: 0.7 }));
    this.box(1.2, 0.08, 0.15, std(0x6a4a30), px, py + 1.8, pz, 0, false);
    for (let i = 0; i < 4; i++) this.box(0.45, 0.6, 0.45, std(0x5a4430, { roughness: 0.9 }), px + 1.0 + i * 0.5, py, pz + 0.8, i * 0.3, false);

    // Pearl: seventy-four, a work shirt and a beekeeper's veil pushed back. Josiah: dark glasses, a cane.
    this.pearl = this.person({ sex: "f", skin: 0, hair: "long", hairColor: 0xc8c4bc, top: 0xd8d0b8, sleeves: true, pants: 0x5a5a48, boots: true, shoes: 0x3a2a1c, height: 0.92, width: 0.96 }, PORCH.x + 0.4, PORCH.z - 0.2, Math.PI * 0.75);
    this.josiah = this.person({ sex: "m", skin: 0, hair: "beard", hairColor: 0xd8d4cc, top: 0x6a7a8a, sleeves: true, pants: 0x3a3a34, boots: true, shoes: 0x2a2018, height: 0.98, width: 1.0 }, PORCH.x + 2.0, PORCH.z - 0.2, Math.PI * 0.75);
  }
}

export const orchard = new Orchard();
