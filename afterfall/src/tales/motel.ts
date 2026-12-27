// STORY 8: THE MOTEL. The Bluebird Motor Court, on the old state road.
// Nadia Petrov ran the night desk. When the Fall came the guests who could
// drive drove; the ones who couldn't stayed. Now it's Nadia, a nine-year-old
// called Kai whose dad went to find gas, and a row of locked doors with
// things behind some of them. The VACANCY sign still buzzes on a car battery.
//
// Clear the rooms one at a time (a door at a time, close quarters); sit out
// the heat of the day in the office over the last of the ice; get them to
// the station wagon across the lot when the runners come off the highway;
// and then the man in room 12 is Kai's father, and he's been bitten.
//
// Laid out like the motor courts of the 1950s: one storey, an L of rooms
// opening straight onto the parking, each about 12 x 24 ft, the office at
// the corner under a neon sign, a pool in the middle of the L.

import * as THREE from "three";
import { surface } from "../surface";
import { enemies, player, toast } from "../ctx";
import { choose } from "../choice";
import { carMesh } from "../highway";
import type { Person } from "../people";
import type { Line } from "../script";
import { shootNearest, Tale } from "../storykit";
import type { Enemy } from "../enemies";

const NADIA = { name: "Nadia", pitch: 1.0, rate: 1.05 };
const KAI = { name: "Kai", pitch: 1.45, rate: 1.1 };
const RAY = { name: "Ray", pitch: 0.86, rate: 0.85 };
const N = (t: string): Line => ["INES", t, NADIA];
const K = (t: string): Line => ["WREN", t, KAI];
const RY = (t: string): Line => ["TEO", t, RAY];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const RW = 3.7; // 12 ft
const RD = 7.3; // 24 ft
const RH = 3.0;
const ROOMS = 8;
const WAGON = { x: 18, z: 14 };

const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

class Motel extends Tale {
  readonly id = "motel";
  readonly title = "The Motel";
  readonly site = "motel" as const;
  nadia!: Person;
  kai!: Person;
  ray!: Person;
  private sign!: THREE.Mesh;
  private t = 0;
  private roomFoes: Enemy[] = [];
  private roomNo = 0;
  private nadT = 4;

  lot = this.fight({
    name: "The lot",
    center: () => this.nadia.root.position.clone().add(this.C),
    retry: () => this.L(-4, 0, 4),
    leash: 70,
    hold: 45,
    protect: { name: "Kai", pos: () => this.kai.root.position.clone().add(this.C), hp: 90 },
    waves: [
      { kinds: ["runner", "runner"], ring: [18, 24], delay: 2, say: [R("Runners, off the highway. Fast ones.")] },
      { kinds: ["runner", "hollow", "hollow"], ring: [16, 22], delay: 10 },
      { kinds: ["runner", "runner", "runner"], ring: [18, 26], delay: 12, say: [N("Kai, stay behind me. Behind me!")] },
      { kinds: ["brute", "runner"], ring: [16, 22], delay: 12 },
    ],
  });

  /** room i's door, in site space */
  private door(i: number) {
    return new THREE.Vector3(-14 + i * RW + RW / 2 - 0.95, 0, 0);
  }

  constructor() {
    super();
    this.zones = [
      {
        at: () => this.L(0, 0, 0),
        r: 50,
        when: () => this.step === "",
        run: async () => {
          this.step = "rooms";
          toast("Story · The Motel", 3600);
          await this.talk([
            R("A motel. The sign's still lit. Somebody's keeping a battery charged."),
            N("Stop there! Hands! ...You're not— okay. Okay. I'm Nadia. Night desk. Don't go near the rooms. Some of the guests didn't check out."),
            N("I have a boy in the office and eight rooms I can't sleep next to. I have keys. I don't have the nerve."),
            Y("Give me the keys."),
          ]);
        },
      },
    ];
    this.beats = [
      {
        at: () => this.L(this.door(this.roomNo).x, 1.2, this.door(this.roomNo).z + 0.8),
        r: 2.2,
        label: () => `Open room ${this.roomNo + 1}`,
        when: () => this.step === "rooms" && this.alive() === 0 && this.roomNo < 4,
        run: () => void this.openRoom(),
      },
      {
        at: () => this.L(13, 1.2, -3),
        r: 2.6,
        label: "Sit out the heat in the office",
        when: () => this.step === "rest",
        run: async () => {
          this.nadia.setBase("sitTalk", 0.6, 0.4);
          await this.rest(this.L(12.4, 0, -4.2), this.L(15, 0, -4.2), [
            N("Here. The ice machine still makes ice if I give it the generator for an hour. It's the only luxury left in the world."),
            K("She lets me have the cherry syrup on it. Dad says it's rotting my teeth."),
            Y("Where's your dad, Kai?"),
            K("He went for gas. Two days ago. He said lock the door and don't open it for anybody who doesn't know the password."),
            K("The password is 'bluebird'. Because of the sign. You can know it, you're okay."),
            N("Room 12 has been locked since yesterday morning. I heard someone go in. I didn't look. I haven't looked."),
            R("...You think it's him."),
            N("I think I've been waiting for somebody else to look. ...Listen. The highway. Engines? No. Feet. A lot of feet."),
          ]);
          this.step = "lot";
          this.place();
          void this.runLot();
        },
      },
      {
        at: () => this.nadia.root.position.clone().add(this.C).add(new THREE.Vector3(0, 1.2, 0)),
        r: 2.6,
        label: "Get them to the wagon",
        when: () => this.step === "lot" && this.lot.state === "idle",
        run: () => void this.runLot(),
      },
      {
        at: () => this.L(this.door(6).x, 1.2, this.door(6).z + 0.8),
        r: 2.4,
        label: "Open room 12",
        when: () => this.step === "twelve",
        run: () => void this.twelve(),
      },
    ];
  }

  private alive() {
    return this.roomFoes.filter((e) => e.hp > 0 && enemies.list.includes(e)).length;
  }

  private async openRoom() {
    const i = this.roomNo;
    const d = this.door(i);
    const inside = this.L(d.x, 0, d.z - 3.5);
    const kinds: ("hollow" | "runner" | "brute")[][] = [["hollow"], ["hollow", "hollow"], ["runner"], ["hollow", "brute"]];
    this.roomFoes = kinds[i].map((k, j) => enemies.spawn(k, inside.clone().add(new THREE.Vector3((j - 0.5) * 1.2, 0, 0)), { rise: false }));
    const say: Line[][] = [
      [R("One. In the bathroom doorway.")],
      [R("Two. A couple. Still holding hands.")],
      [Y("Runner— it's been waiting behind the door!")],
      [N("That's the one from the truckers' room. Watch it, it's huge!")],
    ];
    void this.talk(say[i]);
    this.roomNo++;
    if (this.roomNo >= 4) {
      const iv = setInterval(() => {
        if (this.alive() > 0) return;
        clearInterval(iv);
        this.step = "rest";
        void this.talk([N("That's the four I heard. Thank you. Thank you. Come to the office. Sit down before I start crying in front of a stranger.")]);
      }, 400);
    }
  }

  private async runLot() {
    if (this.lot.state === "on") return;
    const go = Promise.all([this.walkTo(this.nadia, WAGON.x - 1.5, WAGON.z - 2.6, 1.0), this.walkTo(this.kai, WAGON.x - 0.6, WAGON.z - 2.2, 1.0)]);
    const won = await this.lot.run();
    if (!won) {
      this.place();
      return;
    }
    await go;
    this.step = "twelve";
    await this.talk([
      N("In the car, Kai. In. Seatbelt."),
      K("We can't go! Dad doesn't know where we are! He'll come back and we'll be gone!"),
      N("...Room 12. Please. I'll keep him in the car."),
    ]);
  }

  private async twelve() {
    this.ray.root.visible = true;
    await this.talk([
      RY("Don't— don't come in. Is that... are you with Nadia? Is Kai okay?"),
      Y("He's okay. He's in the car. He knows the password."),
      RY("Bluebird. Ha. ...Look at my arm. I got the gas. I didn't get back to the truck fast enough."),
      RY("I can feel it. Like my blood's going quiet. A few hours, maybe. I locked myself in so he wouldn't see. So I wouldn't— so I wouldn't."),
      R("He wants to see him. And he's afraid of what he'll be when he does."),
    ]);
    this.busy = true;
    const pick = await choose("Ray", "Let Kai say goodbye, from the doorway", "Tell Kai his dad's not here, and drive");
    this.busy = false;
    this.setFlag("goodbye", pick === 0 ? "yes" : "no");
    if (pick === 0) {
      this.kai.root.position.set(this.door(6).x + 0.6, this.G(this.door(6).x, this.door(6).z + 2), this.door(6).z + 2);
      this.face(this.kai, this.door(6).x, this.door(6).z);
      await this.talk([
        K("Dad? Dad! You got gas! I knew it, I knew you'd—"),
        RY("Stay there, buddy. Right there. I'm sick, it's catching. I need you to go with Nadia. I'll catch up."),
        K("Promise?"),
        RY("...Bluebird. That's my promise. You say it and I'm there. Okay? Go on. Seatbelt."),
      ]);
    } else {
      await this.talk([
        Y("He's not in there, Kai. We'll leave a note. He'll know where to find you."),
        K("...Okay. Can I write it? I'll write 'bluebird'. He'll know it's me."),
        RY("(through the door, very quietly) ...Good boy."),
      ]);
    }
    this.ray.root.visible = false;
    toast("The wagon pulls out of the lot. Under the sign, a note: BLUEBIRD.", 3600);
    this.nadia.root.visible = this.kai.root.visible = false;
    this.wagon.visible = false;
    await this.complete("motel", [R("Some people lock the door so nobody sees. He did it so somebody wouldn't.")]);
  }

  private wagon = new THREE.Group();

  protected place() {
    if (!this.nadia) return;
    const s = this.step;
    const gone = this.done;
    this.nadia.root.visible = this.kai.root.visible = !gone;
    this.wagon.visible = !gone;
    this.ray.root.visible = false;
    if (s === "lot" || s === "twelve") return;
    this.nadia.root.position.set(14.2, this.G(14.2, -4.4), -4.4);
    this.nadia.root.rotation.y = -Math.PI / 2;
    this.kai.root.position.set(13, this.G(13, -5.6), -5.6);
    this.kai.root.rotation.y = 0;
    this.kai.setBase("sit", 0.6, 0.4);
    this.nadia.setBase("idle");
  }

  protected indoors(p: THREE.Vector3) {
    const l = p.clone().sub(this.C);
    return l.z < -0.2 && l.z > -RD && l.x > -14 && l.x < -14 + ROOMS * RW + 6;
  }

  protected tick(dt: number) {
    this.t += dt;
    // the sign buzzes and stutters on its battery
    const flick = Math.sin(this.t * 31) > 0.96 || Math.sin(this.t * 7.3) > 0.995 ? 0.25 : 1;
    (this.sign.material as THREE.MeshStandardMaterial).emissiveIntensity = 2.4 * flick;
    if (this.lot.state === "on") {
      this.nadT -= dt;
      if (this.nadT <= 0) {
        this.nadT = 6 + Math.random() * 3;
        shootNearest(this.nadia.root.position.clone().add(this.C).add(new THREE.Vector3(0, 1.4, 0)), player.pos, 20, 2);
      }
    }
  }

  protected build() {
    const stucco = surface(std(0xd8cdb8, { roughness: 0.95 }), "stucco", { albedo: 0.8 });
    const trim = std(0x3a6a8a, { roughness: 0.6 });
    const doorM = std(0x2e5a78, { roughness: 0.5 });
    const roofM = surface(std(0x6a5a4a, { roughness: 0.9 }), "asphalt"); // a flat tar-and-gravel roof
    const glass = new THREE.MeshStandardMaterial({ color: 0x6a8090, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.4, depthWrite: false });
    const gy = this.G(0, -RD / 2);
    // the row of rooms: back wall, party walls, front wall with door and window
    const x0 = -14;
    const len = ROOMS * RW;
    this.box(len + 6, 0.15, RD + 2.2, std(0x9a948a, { roughness: 1 }), x0 + len / 2 + 3, gy - 0.1, -RD / 2 + 1.1, 0, false);
    this.box(len + 6, RH, 0.2, stucco, x0 + len / 2 + 3, gy, -RD);
    for (let i = 0; i <= ROOMS; i++) this.box(0.15, RH, RD, stucco, x0 + i * RW, gy, -RD / 2);
    for (let i = 0; i < ROOMS; i++) {
      const cx = x0 + i * RW + RW / 2;
      // door (0.9) left, window (1.5) right
      this.box(0.4, RH, 0.2, stucco, cx - RW / 2 + 0.2, gy, 0);
      this.box(0.9, RH - 2.1, 0.2, stucco, cx - 0.95, gy + 2.1, 0, 0, false);
      const dr = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.08, 0.05), doorM);
      dr.geometry.translate(0.45, 1.04, 0);
      dr.position.set(cx - 1.4, gy, 0.05);
      dr.rotation.y = i < 4 || i === 6 ? 0 : -1.1; // the cleared ones stand open
      this.root.add(dr);
      this.box(0.55, RH, 0.2, stucco, cx - 0.22, gy, 0);
      this.box(1.5, 0.9, 0.2, stucco, cx + 0.85, gy, 0);
      this.box(1.5, 1.1, 0.06, glass, cx + 0.85, gy + 0.9, 0, 0, false);
      this.block(1.5, 1.1, 0.2, cx + 0.85, gy + 0.9, 0);
      this.box(1.5, RH - 2.0, 0.2, stucco, cx + 0.85, gy + 2.0, 0, 0, false);
      this.box(0.35, RH, 0.2, stucco, cx + RW / 2 - 0.17, gy, 0);
      // the brass number on the door
      const num = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.18), std(0xb89a48, { metalness: 0.8, roughness: 0.3 }));
      num.position.set(cx - 0.95, gy + 1.6, 0.11);
      this.root.add(num);
      // a bed and a TV in each
      this.box(1.5, 0.55, 2.0, std(0x8a7a6a), cx + 0.4, gy, -RD + 1.4);
      this.box(0.8, 0.5, 0.45, std(0x2a2a2a), cx - 1.0, gy + 0.7, -3.2, 0, false);
    }
    // the roof slab and the overhang over the walkway, on posts
    this.box(len + 6, 0.25, RD + 2.4, roofM, x0 + len / 2 + 3, gy + RH, -RD / 2 + 1.2, 0, false);
    for (let i = 0; i <= ROOMS; i++) this.beam(new THREE.Vector3(x0 + i * RW, gy, 2.2), new THREE.Vector3(x0 + i * RW, gy + RH, 2.2), 0.1, trim);
    // the office at the end of the row, with a desk and the ice machine
    const ox = x0 + len + 3;
    this.box(0.2, RH, RD, stucco, ox + 3, gy, -RD / 2);
    this.box(2.0, RH, 0.2, stucco, ox + 2, gy, 0);
    this.box(2.4, 1.0, 0.2, stucco, ox - 0.4, gy, 0);
    this.box(2.4, RH - 2.4, 0.06, glass, ox - 0.4, gy + 1.0, 0, 0, false);
    this.box(2.4, 0.9, 0.7, std(0x6a4a30, { roughness: 0.6 }), ox, gy, -2.6);
    this.box(0.8, 1.6, 0.7, std(0xc8ccd0, { metalness: 0.5, roughness: 0.4 }), ox + 2.2, gy, -6.4);
    this.box(0.5, 0.45, 0.5, std(0x5a4a3a), ox - 0.6, gy, -4.2);
    this.box(0.5, 0.45, 0.5, std(0x5a4a3a), ox - 1.8, gy, -5.6);
    const lamp = new THREE.PointLight(0xfff0d0, 0.9, 7, 1.6);
    lamp.position.set(ox, gy + 2.4, -3.5);
    this.root.add(lamp);
    // the sign on a pole: BLUEBIRD in blue neon over red VACANCY
    const pole = new THREE.Vector3(ox + 6, this.G(ox + 6, 6), 6);
    this.beam(pole, pole.clone().add(new THREE.Vector3(0, 7, 0)), 0.2, std(0x6a6e70, { metalness: 0.6 }));
    this.box(4.4, 1.6, 0.3, std(0xe8e0c8, { roughness: 0.6 }), pole.x, pole.y + 6, pole.z, 0, false);
    const neon = (txt: string, col: string, w: number, h: number) => {
      const c = document.createElement("canvas");
      c.width = 512;
      c.height = Math.round((512 * h) / w);
      const g = c.getContext("2d")!;
      g.fillStyle = "#000";
      g.fillRect(0, 0, c.width, c.height);
      g.font = `bold ${Math.round(c.height * 0.7)}px "Brush Script MT", cursive`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.strokeStyle = col;
      g.lineWidth = 8;
      g.strokeText(txt, c.width / 2, c.height / 2);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const signT = neon("Bluebird", "#7ac8ff", 4.2, 1.4);
    this.sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.4), new THREE.MeshStandardMaterial({ color: 0x101418, emissive: 0xffffff, emissiveMap: signT, emissiveIntensity: 2.4, roughness: 0.6 }));
    this.sign.position.set(pole.x, pole.y + 6.8, pole.z + 0.16);
    this.root.add(this.sign);
    const vac = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.5), new THREE.MeshStandardMaterial({ color: 0x101010, emissive: 0xffffff, emissiveMap: neon("VACANCY", "#ff3a2a", 2.4, 0.5), emissiveIntensity: 2.2 }));
    vac.position.set(pole.x, pole.y + 5.55, pole.z + 0.16);
    this.root.add(vac);
    // the drained pool in the L, with its ladder and a lounger in the deep end
    const px = -2, pz = 9;
    const py = this.G(px, pz);
    this.box(10, 0.12, 5, std(0xc8c0b0, { roughness: 1 }), px, py - 0.08, pz, 0, false);
    this.box(9, 0.05, 4, std(0x6a9aa8, { roughness: 0.9 }), px, py - 0.02, pz, 0, false);
    this.block(9, 0.3, 4, px, py - 0.25, pz);
    this.box(1.8, 0.35, 0.6, std(0xe8e4d8), px + 3, py, pz + 1, 0.6, false);
    // the station wagon, packed, across the lot
    const w = carMesh("suv", 0x7a5a3a);
    w.seat(WAGON.x, WAGON.z, -0.3, (a, b) => this.G(a, b));
    this.wagon.position.copy(w.group.position);
    this.wagon.rotation.copy(w.group.rotation);
    w.group.position.set(0, 0, 0);
    w.group.rotation.set(0, 0, 0);
    this.wagon.add(w.group);
    this.root.add(this.wagon);
    this.block(w.len, w.h, w.w, WAGON.x, this.G(WAGON.x, WAGON.z), WAGON.z, -0.3);
    // a gas can by room 12's door: he made it back
    this.box(0.35, 0.45, 0.2, std(0xb02a1a, { roughness: 0.5 }), this.door(6).x + 0.9, gy, 0.6, 0.3, false);

    // Nadia: late thirties, the desk blazer over a T-shirt. Kai: nine, a too-big hoodie. Ray: his dad, a trucker's cap.
    this.nadia = this.person({ sex: "f", skin: 1, hair: "long", hairColor: 0x2a1e18, top: 0xd8d4cc, sleeves: true, pants: 0x2a2e3a, boots: false, shoes: 0x1a1a1a, jacket: 0x2a3a5a, height: 0.98, width: 0.97 }, 14.2, -4.4, -Math.PI / 2);
    this.kai = this.person({ sex: "m", skin: 3, hair: "buzzed", hairColor: 0x1a1410, top: 0xb03a2a, sleeves: true, pants: 0x3a4a6a, boots: false, shoes: 0xe0e0e0, height: 0.72, width: 0.88 }, 13, -5.6, 0);
    this.ray = this.person({ sex: "m", skin: 3, hair: "beard", hairColor: 0x2a1e14, top: 0x6a6a5a, sleeves: true, pants: 0x3a3a40, boots: true, shoes: 0x2a2018, height: 1.0, width: 1.06 }, this.door(6).x, this.door(6).z - 1.4, 0);
    this.ray.root.visible = false;
  }
}

export const motel = new Motel();
