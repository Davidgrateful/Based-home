// STORY 10: THE MEDEVAC. A helicopter down in the north meadow.
// Lifeline Four was a light twin air ambulance, Meridian's, sent the
// morning after the Fall to find Medevac Two Six. It found the storm
// instead. Its flight nurse, Tamsin Hart, trained with Rhea. She's been
// living in the wreck for weeks with a broken leg, a flare pistol and the
// thing that used to be her pilot walking circles round the tail.
//
// Clear the meadow (the crew that didn't make it is still in flight suits);
// lift the rotor mast off her and splint the leg while Rhea talks you
// through it; sit under the tail boom with two medics who haven't seen each
// other since training; hold the wreck when the pilot comes back for the
// night; then decide what to do with the flight recorder that holds
// Meridian's orders.
//
// The aircraft is to the size of a real light twin air ambulance: 12.3 m
// long overall, a 10.4 m main rotor, a cabin about 3.5 x 1.5 m, skids, a
// shrouded tail rotor in the fin. No maker's marks.

import * as THREE from "three";
import { player, toast } from "../ctx";
import { showNote } from "../history";
import { choose } from "../choice";
import type { Person } from "../people";
import type { Line } from "../script";
import { shootNearest, Tale } from "../storykit";
import { Fire } from "../fire";

const TAM = { name: "Tamsin", pitch: 1.08, rate: 1.04 };
const T = (t: string): Line => ["INES", t, TAM];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });

class Medevac extends Tale {
  readonly id = "medevac";
  readonly title = "The Medevac";
  readonly site = "medevac" as const;
  tam!: Person;
  private heli = new THREE.Group();
  private mast!: THREE.Group;
  private burn: Fire | null = null;
  private shotT = 4;

  meadow = this.fight({
    name: "The meadow",
    center: () => this.L(0, 0, 0),
    retry: () => this.L(18, 0, 10),
    leash: 70,
    waves: [
      { kinds: ["hollow", "hollow", "hollow"], ring: [6, 12], rise: false, say: [R("Flight suits. Meridian flight suits. Oh, no.")] },
      { kinds: ["runner", "runner", "hollow"], ring: [12, 18], rise: false, delay: 2 },
    ],
  });

  night = this.fight({
    name: "The pilot",
    center: () => this.L(0, 0, 0),
    retry: () => this.L(3, 0, 3),
    leash: 60,
    hold: 70,
    protect: { name: "Tamsin", pos: () => this.tam.root.position.clone().add(this.C), hp: 120 },
    waves: [
      { kinds: ["hollow", "hollow", "hollow"], ring: [14, 20], delay: 2 },
      { kinds: ["brute"], ring: [18, 22], delay: 10, hp: 1.6, say: [T("That's him. That's Marcus. He still walks the preflight, round the tail. Every night."), R("Don't look at the name tape. Just don't.")] },
      { kinds: ["runner", "runner", "hollow"], ring: [14, 22], delay: 14 },
      { kinds: ["hollow", "hollow", "runner", "runner"], ring: [14, 20], delay: 16, say: [T("Flare's up! Everything in the county saw that. Sorry!")] },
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
          this.step = "meadow";
          toast("Story · The Medevac", 3600);
          await this.talk([
            R("A helicopter. On its side in the grass. That's... wait. Read me the tail. The number on the boom."),
            Y("L-4. Lifeline Four."),
            R("That's Tam's bird. Tamsin Hart. We trained together. They sent them to look for us. For Two Six."),
            R("And there are people round it. In flight suits. Standing very still."),
          ]);
          void this.clear();
        },
      },
    ];
    this.beats = [
      {
        at: () => this.L(0, 1, 0),
        r: 4,
        label: "Clear the meadow",
        when: () => this.step === "meadow" && this.meadow.state === "idle",
        run: () => void this.clear(),
      },
      {
        at: () => this.L(0.6, 1, 1.8),
        r: 2.4,
        label: "Lift the mast off her",
        when: () => this.step === "free",
        run: async () => {
          this.mast.rotation.z = 0.9;
          this.mast.position.y += 0.6;
          await this.talk([
            T("Who's— don't you dare be a Hollow. I've got one flare left and I will put it in your face."),
            R("Tam. Tam, it's Rhea. On his radio. It's Rhea."),
            T("...Vance? Rhea Vance? You're dead. Two Six went down in the storm, we found— we never found anything."),
            R("We went down. Some of us got up. Let him see your leg."),
          ]);
          this.step = "splint";
        },
      },
      {
        at: () => this.L(0.6, 1, 1.8),
        r: 2.4,
        label: "Splint her leg (Rhea talks you through it)",
        when: () => this.step === "splint",
        run: async () => {
          await this.talk([
            R("Closed fracture, lower leg. Good. Closed is good. There's a vacuum splint in the side locker, orange bag."),
            R("Check her foot first. Pulse on top of the foot, between the first two bones. Feel it?"),
            Y("...Yes. Faint."),
            R("Faint is fine. Straighten gently on my count, with traction, don't let go. Three. Two. One."),
            T("Agh— you could've— warned— oh, that's better. That's much better."),
            R("Splint round it, pump the air out till it's rigid. Check the pulse again. Still there? Then you just did my job, sleeper."),
          ]);
          this.step = "rest";
          this.place();
        },
      },
      {
        at: () => this.L(-3.5, 1, -1),
        r: 2.6,
        label: "Sit under the tail boom with them",
        when: () => this.step === "rest",
        run: async () => {
          this.tam.setBase("sitTalk", 0.6, 0.4);
          await this.rest(this.L(-3.4, 0, -2.2), this.L(-3.4, 0, 2), [
            T("Rations. Beef stew, 2019. Tastes of tin and regret."),
            R("You used to trade me your crackers for my cheese spread. Every shift."),
            T("You used to talk to the sedated ones. The whole flight. I thought you were mad."),
            R("They can hear more than you think."),
            T("...Rhea. The orders. When they sent us after Two Six. It wasn't 'find the crew'. It was 'recover the cargo'. They told us not to stop for survivors."),
            T("Marcus stopped anyway. He saw a fire, he set down. That's how we got caught in it. He stopped for people."),
            R("...That sounds like Marcus."),
            T("He still walks the preflight at night. Round the tail, the skids, the doors. He comes every night. He'll come tonight."),
          ]);
          this.step = "hold";
          this.place();
          void this.holdNight();
        },
      },
      {
        at: () => this.L(0.6, 1, 1.8),
        r: 2.6,
        label: "Hold the wreck",
        when: () => this.step === "hold" && this.night.state === "idle",
        run: () => void this.holdNight(),
      },
      {
        at: () => this.L(4.0, 1.2, 2.4),
        r: 1.5,
        label: "Read the flight log",
        when: () => this.step !== "" && this.step !== "meadow",
        run: async () => {
          showNote([
            "<b>Lifeline Four. Kneeboard card, grease pencil.</b>",
            "TASK: locate MEDEVAC 26, last known 41 nm N of Fallsite. <b>Priority: cargo recovery. Crew secondary.</b>",
            "Wx: 'electrical storm, stationary'. Storms don't sit still.",
            "Marcus, in the margin: <i>Fire on the ridge, 3 o'clock. People. Setting down.</i>",
            "Tam, last: <i>Day 19. Leg bad. Marcus still walks the preflight.</i>",
          ]);
        },
      },
      {
        at: () => this.L(3.0, 1.2, -1.2),
        r: 2.0,
        label: "The flight recorder",
        when: () => this.step === "choose",
        run: () => void this.decide(),
      },
    ];
  }

  private async clear() {
    if (this.meadow.state === "on") return;
    const won = await this.meadow.run();
    if (!won) return;
    this.step = "free";
    await this.talk([R("...I knew two of them. I'll tell you their names later. Not now. Check the cabin."), T("(muffled) ...hello? Is that a person? Please be a person.")]);
  }

  private async holdNight() {
    if (this.night.state === "on") return;
    const won = await this.night.run();
    if (!won) return;
    this.step = "choose";
    this.place();
    await this.talk([T("He's down. He's— okay. Okay. Goodbye, Marcus. You stopped for people."), R("He did.")]);
  }

  private async decide() {
    await this.talk([
      T("The recorder. Orange box behind the cabin wall. Voice and data. Every word Meridian said to us is on it."),
      R("Proof. That they told a rescue crew not to rescue anyone."),
      T("And a homing chip. Meridian will come for it, one day, and for whoever's carrying it. Or we burn the wreck, and no one ever knows we were here."),
    ]);
    this.busy = true;
    const pick = await choose("The recorder", "Take it: somebody should know what Meridian ordered", "Burn the wreck: let Lifeline Four disappear, and Tam with it");
    this.busy = false;
    this.setFlag("recorder", pick === 0 ? "taken" : "burned");
    if (pick === 0) {
      await this.talk([Y("We take it. One day somebody stands up in a room and plays it."), T("Then I'm coming with you. I'm in it too. I want to be in the room.")]);
    } else {
      this.burn = new Fire({ size: 1.6, smoke: 2, logs: false, stones: false, light: 3, lightRange: 18 });
      this.burn.group.position.set(0, this.G(0, 0) + 0.4, 0);
      this.root.add(this.burn.group);
      await this.talk([Y("Burn it. Nobody comes looking for a fire in a meadow."), T("...Goodbye, Four. You were a good bird."), R("And Tamsin Hart died in a crash. Officially. Lucky her.")]);
    }
    await this.complete("medevac", [R("They told them not to stop for people. He stopped anyway.")]);
  }

  protected place() {
    if (!this.tam) return;
    const s = this.step;
    this.tam.root.visible = s !== "" && s !== "meadow";
    this.tam.root.position.set(0.6, this.G(0.6, 1.8), 1.8);
    this.tam.root.rotation.y = Math.PI;
    this.tam.setBase(s === "rest" || s === "choose" || this.done ? "sitTalk" : "sit", 0.6, 0.4);
    if (s === "rest" || s === "choose" || s === "hold" || this.done) this.tam.root.position.set(-3.4, this.G(-3.4, -1.0), -1.0);
  }

  protected tick(dt: number) {
    // she fires the flare pistol, then the paramedic's revolver, from the wreck
    if (this.night.state === "on") {
      this.shotT -= dt;
      if (this.shotT <= 0) {
        this.shotT = 8 + Math.random() * 4;
        shootNearest(this.tam.root.position.clone().add(this.C).add(new THREE.Vector3(0, 1, 0)), player.pos, 18, 3);
      }
    }
  }

  protected build() {
    const white = std(0xeceae4, { roughness: 0.4, metalness: 0.2 });
    const red = std(0xb02a22, { roughness: 0.45, metalness: 0.2 });
    const dark = std(0x26282a, { roughness: 0.5, metalness: 0.4 });
    const glassM = new THREE.MeshStandardMaterial({ color: 0x3a4a52, roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.55 });
    const h = this.heli;
    // it lies on its side in the grass, nose a little down: a yaw on the ground, then a roll about its length
    const yaw = new THREE.Group();
    yaw.position.set(0, this.G(0, 0) + 0.78, 0);
    yaw.rotation.y = 0.4;
    yaw.add(h);
    h.rotation.set(Math.PI / 2 - 0.12, 0, -0.05);
    this.root.add(yaw);
    // cabin pod: a lathed body, 5 m nose to the boom root, 1.5 m wide
    const pts = [[0, 0], [0.45, 0.05], [0.75, 0.4], [0.82, 1.2], [0.8, 2.6], [0.74, 3.6], [0.55, 4.4], [0.32, 4.9], [0.0, 5.0]].map(([r, y]) => new THREE.Vector2(r, y));
    const pod = new THREE.Mesh(new THREE.LatheGeometry(pts, 18), white);
    pod.rotation.z = Math.PI / 2;
    pod.scale.set(1, 1, 0.92);
    pod.position.set(2.4, 0, 0);
    pod.castShadow = pod.receiveShadow = true;
    h.add(pod);
    // windscreen and the red cheatline
    const ws = new THREE.Mesh(new THREE.SphereGeometry(0.78, 16, 10, 0, Math.PI, 0, Math.PI / 2), glassM);
    ws.rotation.z = -Math.PI / 2;
    ws.position.set(1.9, 0.12, 0);
    h.add(ws);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.835, 0.835, 3.2, 18, 1, true), red);
    stripe.rotation.z = Math.PI / 2;
    stripe.scale.set(1, 1, 0.93);
    stripe.position.set(0.1, 0, 0);
    h.add(stripe);
    // the boom and the fin with its shrouded rotor
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.38, 5.6, 12), white);
    boom.rotation.z = Math.PI / 2;
    boom.position.set(-4.9, 0.4, 0);
    boom.castShadow = true;
    h.add(boom);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.6, 0.14), red);
    fin.position.set(-7.6, 0.95, 0);
    fin.rotation.z = 0.25;
    fin.castShadow = true;
    h.add(fin);
    const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.1, 8, 20), red);
    shroud.position.set(-7.5, 0.75, 0);
    h.add(shroud);
    const stab = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 2.0), white);
    stab.position.set(-6.4, 0.45, 0);
    h.add(stab);
    // skids on their cross tubes (one bent under)
    for (const s of [-1, 1]) {
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 8), dark);
      skid.rotation.z = Math.PI / 2;
      skid.position.set(1.2, -1.15, s * 1.05);
      h.add(skid);
      for (const x of [0.4, 2.2]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.0, 8), dark);
        leg.position.set(x, -0.75, s * 0.9);
        leg.rotation.x = s * 0.35;
        h.add(leg);
      }
    }
    // the rotor mast and the four blades, snapped: the mast lies across the cabin door
    this.mast = new THREE.Group();
    this.mast.position.set(0.8, 1.05, 0);
    h.add(this.mast);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.5, 12), dark);
    this.mast.add(hub);
    for (let i = 0; i < 4; i++) {
      const len = i === 0 ? 5.1 : i === 1 ? 2.2 : i === 2 ? 4.4 : 1.4;
      const bl = new THREE.Mesh(new THREE.BoxGeometry(len, 0.04, 0.3), std(0x3a3c3e, { roughness: 0.5 }));
      const a = (i / 4) * Math.PI * 2;
      bl.position.set(Math.cos(a) * (len / 2 + 0.3), 0.2, Math.sin(a) * (len / 2 + 0.3));
      bl.rotation.y = -a;
      bl.rotation.z = (i % 2 ? -1 : 1) * 0.12;
      this.mast.add(bl);
    }
    // the tail number
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 64;
    const g = c.getContext("2d")!;
    g.fillStyle = "#eceae4";
    g.fillRect(0, 0, 256, 64);
    g.fillStyle = "#1a1a1a";
    g.font = "bold 44px Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("L - 4", 128, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const num = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.25), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
    num.position.set(-4.6, 0.45, 0.33);
    h.add(num);
    // the wreck is something you walk round, not through
    this.block(9, 2.2, 3.2, -1.6, this.G(0, 0), 0, 0.4);
    // the debris: a door, a stretcher, the orange recorder box, a scorched patch
    this.box(1.2, 0.06, 1.0, white, 4.0, this.G(4, 2), 2.4, 0.7, false);
    this.box(2.0, 0.25, 0.6, std(0x9aa0a4, { metalness: 0.6 }), 3.4, this.G(3.4, -2), -2.0, -0.3, false);
    this.box(0.35, 0.25, 0.45, std(0xff7a1a, { roughness: 0.5 }), 3.0, this.G(3, -1.2), -1.2, 0.4, false);
    // the kneeboard: a grey clipboard thrown onto the door panel
    this.box(0.24, 0.025, 0.33, std(0x2c3034, { roughness: 0.7 }), 4.1, this.G(4, 2) + 0.06, 2.35, 1.1, false);
    this.box(0.2, 0.01, 0.26, std(0xe8e2d4, { roughness: 0.9 }), 4.1, this.G(4, 2) + 0.085, 2.35, 1.1, false);
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(4, 20), std(0x2a2420, { roughness: 1, transparent: true, opacity: 0.55, depthWrite: false }));
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.set(-1, this.G(-1, 0) + 0.03, 0);
    this.root.add(scorch);

    // Tamsin: early thirties, a Meridian flight suit (navy), one leg in a vacuum splint
    this.tam = this.person({ sex: "f", skin: 2, hair: "buns", hairColor: 0x3a2a1a, top: 0x2a3448, sleeves: true, pants: 0x2a3448, boots: true, shoes: 0x1a1a1a, jacket: 0x2a3448, height: 0.97, width: 0.96 }, 0.6, 1.8, Math.PI);
  }
}

export const medevac = new Medevac();
