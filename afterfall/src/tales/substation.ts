// STORY 14: THE SUBSTATION. Pell Creek distribution substation, west woods.
// Augusta "Gus" Ferrante was a lineworker for the co-op for nineteen years.
// The day of the Fall she was up a pole on the Pell Creek feeder when the
// sky went white; she's been living in the control house ever since,
// keeping one transformer alive on a diesel and a prayer. She can put the
// valley's lights back on. The trouble is that live equipment hums, and the
// Hollows come to the hum.
//
// Switch it the way a lineworker would, one device at a time, with a fight
// at each (the yard wakes up every time something clunks); eat in the
// control house; hold the fence while the big transformer comes up to
// voltage; then choose what the power goes to.
//
// A small rural distribution substation as the co-op design guides lay
// them out: a gravel yard inside a grounded chain-link fence; the incoming
// line on a steel dead-end structure; air-break disconnect switches; one
// power transformer with its radiators; reclosers on the outgoing feeders;
// and a block control house with the batteries and the relay panels.

import * as THREE from "three";
import { player, sfx, toast } from "../ctx";
import { choose } from "../choice";
import { showNote } from "../history";
import type { Person } from "../people";
import type { Line } from "../script";
import { shootNearest, Tale } from "../storykit";

const GUS = { name: "Gus", pitch: 0.96, rate: 1.06 };
const G_ = (t: string): Line => ["INES", t, GUS];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const HALF = 14; // fence half-size
const XF = { x: 0, z: 0 }; // the transformer
const HOUSE = { x: -8, z: 8 };
const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o });

type Dev = { key: string; label: string; at: [number, number]; say: Line[] };

class Substation extends Tale {
  readonly id = "substation";
  readonly title = "The Substation";
  readonly site = "substation" as const;
  gus!: Person;
  private arms: THREE.Object3D[] = [];
  private hum = 0;
  private lamp!: THREE.PointLight;
  private feeders: THREE.Mesh[] = [];
  private shotT = 4;

  private readonly devs: Dev[] = [
    { key: "dis", label: "Close the line disconnect", at: [-9, -9], say: [G_("Big handle, all the way, don't stop halfway. Halfway is how you get an arc the size of a bus.")] },
    { key: "brk", label: "Reset the transformer breaker", at: [5, -5], say: [G_("Green flag means open. Push the close lever and it goes red. Red is live. Red means don't lick it.")] },
    { key: "rec", label: "Reset the feeder recloser", at: [9, 6], say: [G_("That box tries three times before it gives up. Like me with my ex-husband.")] },
  ];

  private gate(i: number) {
    const say: Line[] = [R("That clunk. Everything in the woods heard it."), G_("Every time! Every single time!"), R("Here they come. More than before.")];
    return this.fight({
      name: "The yard",
      center: () => this.L(0, 0, 0),
      retry: () => this.L(HOUSE.x + 2, 0, HOUSE.z - 2),
      leash: 50,
      waves: [
        { kinds: i === 2 ? ["runner", "runner", "hollow", "shaman"] : ["hollow", "hollow", "runner"], ring: [HALF + 2, HALF + 7], rise: i > 0, say: [say[i]] },
        { kinds: i === 0 ? ["hollow", "hollow"] : i === 1 ? ["hollow", "runner"] : ["hollow", "runner", "brute"], ring: [HALF + 2, HALF + 6], delay: 2 },
      ],
    });
  }
  private gates = [this.gate(0), this.gate(1), this.gate(2)];

  energise = this.fight({
    name: "Up to voltage",
    center: () => this.L(0, 0, 0),
    retry: () => this.L(HOUSE.x + 2, 0, HOUSE.z - 2),
    leash: 50,
    hold: 85,
    protect: { name: "The fence", pos: () => this.L(0, 0, 0), hp: 240 },
    waves: [
      { kinds: ["hollow", "hollow", "hollow", "runner"], ring: [HALF + 3, HALF + 9], delay: 2, say: [G_("Hear it? That hum's the sweetest sound in the world. And they love it more than I do.")] },
      { kinds: ["runner", "runner", "runner"], ring: [HALF + 3, HALF + 8], delay: 14 },
      { kinds: ["brute", "hollow", "hollow"], ring: [HALF + 3, HALF + 8], delay: 16, say: [R("A big one. On the fence. It's pulling the fence down.")] },
      { kinds: ["shaman", "hollow", "hollow", "runner"], ring: [HALF + 4, HALF + 9], delay: 14, say: [G_("Ninety percent! Don't let 'em near the bushings, the porcelain doesn't come back!")] },
      { kinds: ["brute", "runner", "runner", "hollow"], ring: [HALF + 3, HALF + 8], delay: 14 },
    ],
  });

  constructor() {
    super();
    this.zones = [
      {
        at: () => this.L(0, 0, 0),
        r: 44,
        when: () => this.step === "",
        run: async () => {
          this.step = "switch0";
          toast("Story · The Substation", 3600);
          await this.talk([
            R("A substation. Fenced. And a light in the little block building."),
            G_("Hold it right there. Hands. Okay, hands with no bite marks. Fine."),
            G_("Gus Ferrante. Pell Creek co-op, Line Crew Two. I can get the valley lit. Your valley, the one with the wall. I've been watching your fires from the pole."),
            G_("But I need a second pair of hands and somebody to hit things. Switching order's on the clipboard. One device at a time. Never skip."),
          ]);
        },
      },
    ];
    this.beats = [
      ...this.devs.map((d, i) => ({
        at: () => this.L(d.at[0], 1.2, d.at[1]),
        r: 2.4,
        label: d.label,
        when: () => this.step === `switch${i}` && this.gates[i].state === "idle",
        run: () => void this.throwDev(i),
      })),
      {
        at: () => this.L(HOUSE.x + 1.6, 1.2, HOUSE.z - 1.6),
        r: 2.4,
        label: "Read the switching order",
        when: () => this.step !== "",
        run: async () => {
          showNote([
            "<b>PELL CREEK SUB. Switching order #26. Clipboard, pencil.</b>",
            "1. Verify XFMR T1 isolated. Tag.",
            "2. CLOSE line disconnect 89-1. <i>(Gus: lean into it)</i>",
            "3. CLOSE breaker 52-T1. Confirm red flag.",
            "4. RESET recloser R-1 (valley feeder).",
            "5. Bring T1 up. Watch the oil temp. <b>Watch the fence.</b>",
            "Margin: <i>Dale says don't do this alone. Dale's not here. Day 31.</i>",
          ]);
        },
      },
      {
        at: () => this.L(HOUSE.x, 1.2, HOUSE.z - 2.4),
        r: 2.6,
        label: "Eat in the control house",
        when: () => this.step === "rest",
        run: () => void this.supper(),
      },
      {
        at: () => this.L(XF.x + 2.6, 1.2, XF.z),
        r: 2.6,
        label: "Hold the fence",
        when: () => this.step === "hold" && this.energise.state === "idle",
        run: () => void this.holdUp(),
      },
      {
        at: () => this.L(HOUSE.x + 1.6, 1.2, HOUSE.z - 1.6),
        r: 2.4,
        label: "Pick what gets the power",
        when: () => this.step === "choose",
        run: () => void this.decide(),
      },
    ];
  }

  private async throwDev(i: number) {
    await this.talk(this.devs[i].say);
    const a = this.arms[i];
    if (a) a.rotation.z = i === 0 ? -1.2 : 0.6;
    sfx.hit(true);
    const won = await this.gates[i].run();
    if (!won) {
      if (a) a.rotation.z = 0;
      return;
    }
    if (i < 2) {
      this.step = `switch${i + 1}`;
      await this.talk([[G_("Good. Next one. Don't run, walk. Running is how you trip into a bus bar.")], [G_("Two down. One to go. You're better at this than Dale.")]][i]);
    } else {
      this.step = "rest";
      this.place();
      await this.talk([G_("That's the switching done. The big one comes up next, and that takes a while. Come inside. I've got soup. I've always got soup.")]);
    }
  }

  private async supper() {
    this.gus.setBase("sitTalk", 0.6, 0.4);
    await this.rest(this.L(HOUSE.x - 1.4, 0.45, HOUSE.z), this.L(HOUSE.x + 1.4, 0, HOUSE.z), [
      G_("Tomato. With crackers. Twenty-three cans and then it's pumpkin, and nobody wants that."),
      G_("I was up a pole on Pell Creek Road when it happened. Belted in. Forty feet up, the sky goes white, the line goes dead. My truck partner was on the ground."),
      G_("Dale. I watched him from up there. I stayed up the pole two days. Belted in. It's the only reason I'm here."),
      R("I'm sorry, Gus."),
      G_("He'd hate that I'm doing this without a second man. He'd hate that you're the second man. No offence."),
      G_("Nineteen years I put the lights back on after storms. I always liked that bit. You close the last switch and a whole road lights up. People come out on their porches."),
      G_("...Right. Battery's charged. The big one needs ninety seconds of nobody touching my fence."),
    ]);
    this.step = "hold";
    this.place();
    void this.holdUp();
  }

  private async holdUp() {
    if (this.energise.state === "on") return;
    this.hum = 0.01;
    const won = await this.energise.run();
    if (!won) {
      this.hum = 0;
      return;
    }
    this.hum = 1;
    this.step = "choose";
    this.place();
    await this.talk([G_("She's up. Listen to that. Twelve and a half thousand volts and the sweetest hum you ever heard."), G_("Now. There's two feeders out of here and I can carry one, not both.")]);
  }

  private async decide() {
    await this.talk([
      G_("Feeder one goes up the valley road. Your whole camp. Lights on every porch. And every Hollow for five miles comes to look at them."),
      G_("Feeder two is the clinic line. Ines gets her fridge back, the incubator, the oxygen machine. Nobody else gets a bulb."),
      R("Light for everyone, or the medicine kept cold. Gus, that's not fair."),
      G_("Nothing's fair. Pick."),
    ]);
    this.busy = true;
    const pick = await choose("The feeder", "The valley road: lights on every porch, and the hum with them", "The clinic line: Ines gets refrigeration and oxygen, quietly");
    this.busy = false;
    this.setFlag("feeder", pick === 0 ? "valley" : "clinic");
    this.feeders[pick].material = std(0xffd890, { emissive: 0xffc060, emissiveIntensity: 1.5 });
    if (pick === 0) {
      toast("Far off, up the valley road, the porch lights come on one by one.", 4200);
      await this.talk([G_("...There. See that? There's somebody on a porch. Waving. Oh, Dale. Look at that."), R("They're going to come for those lights."), Y("Then we'll be standing at the lights.")]);
    } else {
      await this.talk([G_("Clinic it is. Nobody'll see a thing. Somewhere a fridge just started humming and a nurse is crying."), R("Ines doesn't cry. ...Ines might cry.")]);
    }
    await this.complete("substation", [R("Nineteen years putting the lights back. She waited two days up a pole. She did it again.")]);
  }

  protected place() {
    if (!this.gus) return;
    const s = this.step;
    const inside = s === "rest" || s === "choose" || this.done;
    this.gus.root.position.set(inside ? HOUSE.x - 1.4 : -3, inside ? this.G(HOUSE.x, HOUSE.z) + 0.45 : this.G(-3, -2), inside ? HOUSE.z : -2);
    this.gus.root.rotation.y = inside ? Math.PI / 2 : 0;
    this.gus.setBase(inside ? "sitTalk" : "idle", 0.6, 0.4);
    if (s === "hold") this.gus.root.position.set(XF.x - 2.6, this.G(XF.x - 2.6, XF.z + 2), XF.z + 2);
  }

  protected indoors(p: THREE.Vector3) {
    const l = p.clone().sub(this.C);
    return Math.abs(l.x - HOUSE.x) < 2.6 && Math.abs(l.z - HOUSE.z) < 2.0;
  }

  protected tick(dt: number) {
    if (this.lamp) this.lamp.intensity = 0.4 + this.hum * 1.8 + Math.sin(performance.now() * 0.06) * 0.05 * this.hum;
    if (this.hum > 0 && this.hum < 1) this.hum = Math.min(0.99, this.hum + dt / 85);
    if (this.energise.state === "on" || this.gates.some((g) => g.state === "on")) {
      this.shotT -= dt;
      if (this.shotT <= 0) {
        this.shotT = 6 + Math.random() * 3;
        shootNearest(this.gus.root.position.clone().add(this.C).add(new THREE.Vector3(0, 1.4, 0)), player.pos, 18, 3);
      }
    }
  }

  protected build() {
    const gy = this.G(0, 0);
    const steel = std(0x8a9094, { metalness: 0.7, roughness: 0.45 });
    const grey = std(0x6a7a72, { metalness: 0.5, roughness: 0.5 });
    const porcelain = std(0x6a4a3a, { roughness: 0.3 });
    // the gravel yard
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), std(0x7a7670, { roughness: 1 }));
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(0, gy + 0.03, 0);
    yard.receiveShadow = true;
    this.root.add(yard);
    // the fence: posts, mesh, three strands of barbed wire, a gate
    const mesh = new THREE.MeshStandardMaterial({ color: 0x9aa0a0, metalness: 0.6, roughness: 0.5, transparent: true, opacity: 0.4, side: THREE.DoubleSide });
    for (const [x, z, ry] of [[0, -HALF, 0], [0, HALF, 0], [-HALF, 0, Math.PI / 2], [HALF, 0, Math.PI / 2]] as const) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, 2.1), mesh);
      f.position.set(x, gy + 1.05, z);
      f.rotation.y = ry;
      f.userData.noGfx = true;
      this.root.add(f);
      this.block(ry ? 0.2 : HALF * 2, 2.4, ry ? HALF * 2 : 0.2, x, gy, z);
    }
    for (let i = -HALF; i <= HALF; i += 3.5)
      for (const [x, z] of [[i, -HALF], [i, HALF], [-HALF, i], [HALF, i]]) this.beam(new THREE.Vector3(x, gy, z), new THREE.Vector3(x, gy + 2.5, z), 0.05, steel);
    // the incoming line: a steel dead-end structure, H-frame
    for (const s of [-1, 1]) this.beam(new THREE.Vector3(-11 + s * 2, gy, -11), new THREE.Vector3(-11 + s * 2, gy + 9, -11), 0.3, steel);
    this.beam(new THREE.Vector3(-13.5, gy + 8.5, -11), new THREE.Vector3(-8.5, gy + 8.5, -11), 0.25, steel);
    for (const x of [-12.5, -11, -9.5]) {
      this.beam(new THREE.Vector3(x, gy + 8.5, -11), new THREE.Vector3(x, gy + 7.6, -11), 0.12, porcelain);
      this.beam(new THREE.Vector3(x, gy + 7.6, -11), new THREE.Vector3(x, gy + 12, -40), 0.02, std(0x2a2a2a, { metalness: 0.5 }));
    }
    // the air-break disconnect: three insulators and a blade per phase, on a stand, and the handle at ground level
    this.box(4, 3.2, 0.3, steel, -9, gy, -9.4, 0, false);
    for (const k of [-1, 0, 1]) {
      this.beam(new THREE.Vector3(-9 + k * 1.3, gy + 3.2, -9.4), new THREE.Vector3(-9 + k * 1.3, gy + 4.0, -9.4), 0.1, porcelain);
    }
    const arm0 = new THREE.Group();
    arm0.position.set(-9, gy + 1.0, -8.9);
    const h0 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.2, 0.06), std(0xd8c020, { roughness: 0.5 }));
    h0.position.y = 0.5;
    arm0.add(h0);
    this.root.add(arm0);
    this.arms.push(arm0);
    // the power transformer: tank, radiator fins, three bushings
    this.box(3.2, 2.8, 2.2, grey, XF.x, gy + 0.3, XF.z);
    this.box(3.6, 0.3, 2.6, std(0x5a5e5a), XF.x, gy, XF.z);
    for (let i = 0; i < 6; i++) this.box(0.06, 2.2, 1.0, grey, XF.x - 1.4 + i * 0.56, gy + 0.6, XF.z + 1.6, 0, false);
    for (const k of [-1, 0, 1]) this.beam(new THREE.Vector3(XF.x + k * 0.9, gy + 3.1, XF.z), new THREE.Vector3(XF.x + k * 0.9, gy + 4.3, XF.z), 0.14, porcelain);
    // the breaker cabinet and its lever
    this.box(1.2, 2.0, 0.9, grey, 5, gy, -5.6);
    const arm1 = new THREE.Group();
    arm1.position.set(5, gy + 1.3, -5.1);
    const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.06), std(0xb02a22));
    h1.position.x = 0.15;
    arm1.add(h1);
    this.root.add(arm1);
    this.arms.push(arm1);
    // the recloser: a grey canister on a pole frame, the control box at chest height
    this.beam(new THREE.Vector3(9, gy, 7), new THREE.Vector3(9, gy + 6, 7), 0.25, std(0x6a5a40));
    this.box(0.9, 1.0, 0.7, grey, 9, gy + 4.4, 7, 0, false);
    this.box(0.5, 0.7, 0.3, grey, 9, gy + 1.1, 6.4, 0, false);
    const arm2 = new THREE.Group();
    arm2.position.set(9, gy + 1.45, 6.2);
    arm2.add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.04), std(0xe8e020)));
    this.root.add(arm2);
    this.arms.push(arm2);
    // two outgoing feeders, wood poles running off: valley road and clinic line
    for (const [k, dx] of [[0, 1], [1, -1]] as const) {
      const wire = this.beam(new THREE.Vector3(9, gy + 5.6, 7), new THREE.Vector3(9 + dx * 20, gy + 7, 30), 0.03, std(0x2a2a2a));
      this.feeders[k] = wire as unknown as THREE.Mesh;
      this.beam(new THREE.Vector3(9 + dx * 20, gy - 0.5, 30), new THREE.Vector3(9 + dx * 20, gy + 8, 30), 0.14, std(0x6a5a40));
    }
    // the control house: block walls, a flat roof, one door and the battery room
    const hx = HOUSE.x, hz = HOUSE.z;
    this.box(5.2, 2.8, 0.2, std(0xb8b0a0, { roughness: 0.95 }), hx, gy, hz + 2);
    this.box(0.2, 2.8, 4.2, std(0xb8b0a0, { roughness: 0.95 }), hx - 2.6, gy, hz);
    this.box(0.2, 2.8, 4.2, std(0xb8b0a0, { roughness: 0.95 }), hx + 2.6, gy, hz);
    this.box(3.6, 2.8, 0.2, std(0xb8b0a0, { roughness: 0.95 }), hx - 0.8, gy, hz - 2);
    this.box(5.6, 0.2, 4.6, std(0x4a4a48), hx, gy + 2.8, hz, 0, false);
    for (let i = 0; i < 3; i++) this.box(0.6, 1.9, 0.4, grey, hx - 1.8 + i * 0.7, gy, hz + 1.6, 0, false);
    this.box(1.6, 0.45, 0.6, std(0x6a5a48), hx - 1.4, gy, hz, Math.PI / 2, false);
    this.lamp = new THREE.PointLight(0xfff0d0, 0.4, 10, 1.6);
    this.lamp.position.set(hx, gy + 2.5, hz);
    this.root.add(this.lamp);
    // the signs: on the fence, no symbols, just words, as utilities post them
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#f2efe6";
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = "#c01a1a";
    g.fillRect(0, 0, 256, 44);
    g.fillStyle = "#fff";
    g.font = "bold 34px Arial, sans-serif";
    g.textAlign = "center";
    g.fillText("DANGER", 128, 34);
    g.fillStyle = "#111";
    g.font = "bold 20px Arial, sans-serif";
    g.fillText("HIGH VOLTAGE", 128, 76);
    g.fillText("KEEP OUT", 128, 104);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    for (const x of [-6, 6]) {
      const sgn = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
      sgn.position.set(x, gy + 1.5, HALF + 0.05);
      this.root.add(sgn);
    }

    // Gus: fifties, FR shirt and bibs, a hard hat with stickers
    this.gus = this.person({ sex: "f", skin: 1, hair: "buns", hairColor: 0x5a4a3a, top: 0x3a5a8a, sleeves: true, pants: 0x6a5a3a, boots: true, shoes: 0x3a2a1a, jacket: 0x3a5a8a, height: 0.98, width: 1.04 }, -3, -2, 0);
  }
}

export const substation = new Substation();
