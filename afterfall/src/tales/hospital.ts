// STORY 15: THE FIELD HOSPITAL. St. Brendan's, the car park.
// The hospital fell in the first week; the wards are full of things in
// gowns. Dr. Ilse Varga, a trauma surgeon, walked out with two nurses and
// set up a surgery tent in the ambulance bay. She has a generator, a dozen
// patients, a lamp, and a rule: nobody she can save goes without.
//
// Triage the new arrivals the way the field manuals teach it (walk,
// breathing, perfusion, commands: "30, 2, can do"), Rhea at your shoulder;
// go down into the hospital to the blood bank for the O-negative; drink bad
// coffee in the tent; hold the tent while Ilse operates; and then the bitten
// man, and whether she tries the thing she thinks might work.
//
// The tent is a field-hospital shelter, the kind with an aluminium frame
// and white fabric, about 6 x 10 m; inside a surgical table, a lamp, IV
// poles, and stretchers on stands. Triage tags are the colours the START
// method uses: green, yellow, red, black. A text "CLINIC" sign, no emblems.

import * as THREE from "three";
import { surface } from "../surface";
import { player, toast } from "../ctx";
import { choose } from "../choice";
import { showNote } from "../history";
import type { Person } from "../people";
import type { Line } from "../script";
import { shootNearest, Tale } from "../storykit";

const ILSE = { name: "Dr. Varga", pitch: 0.94, rate: 1.04 };
const I = (t: string): Line => ["INES", t, ILSE];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const TENT = { x: 0, z: 0, w: 6, l: 10 };
const DOOR = { x: -14, z: -12 }; // the hospital's ambulance entrance
const BANK = { x: -22, z: -26 }; // the blood bank, down the corridor
const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });

type Case = { who: string; findings: string; right: string; wrong: string; why: string; tag: number };
const TAGS = [0x3a9a3a, 0xe8c020, 0xc02020, 0x1a1a1a];

class Hospital extends Tale {
  readonly id = "hospital";
  readonly title = "The Field Hospital";
  readonly site = "hospital" as const;
  ilse!: Person;
  private tagged = 0;
  private right = 0;
  private tags: THREE.Mesh[] = [];
  private lamp!: THREE.SpotLight;
  private shotT = 4;

  private readonly cases: Case[] = [
    { who: "A man holding his arm, walking up on his own", findings: "Walks to you. Talking. Forearm bent wrong.", right: "Green: walking wounded, he waits", wrong: "Red: that arm's broken", tag: 0, why: "He walked here. Walking is green. The arm waits; he's not dying of it." },
    { who: "A woman on a door they carried her on", findings: "Can't walk. Breathing 36 a minute, short and fast.", right: "Red: breathing over thirty", wrong: "Yellow: she's talking, she can wait", tag: 2, why: "Over thirty a minute is red before anything else. Thirty, two, can do." },
    { who: "A teenage boy, leg wrapped in a jacket", findings: "Can't walk. Breathing 18. Press his nail: the pink comes back in one second. Squeeze my hand? He does.", right: "Yellow: breathing, perfusing, obeys", wrong: "Red: look at that leg", tag: 1, why: "Breathing under thirty, refill under two seconds, follows commands. Yellow. He'll wait an hour and live." },
    { who: "An old man, very pale", findings: "Can't walk. Breathing 22. Nail stays white three seconds. No pulse at the wrist.", right: "Red: refill over two, no radial pulse", wrong: "Yellow: breathing's fine", tag: 2, why: "Perfusion. Refill over two seconds, no radial pulse: he's bleeding somewhere. Red." },
  ];

  bank = this.fight({
    name: "The blood bank",
    center: () => this.L((DOOR.x + BANK.x) / 2, 0, (DOOR.z + BANK.z) / 2),
    retry: () => this.L(DOOR.x + 4, 0, DOOR.z + 4),
    leash: 40,
    waves: [
      { kinds: ["hollow", "hollow", "hollow"], at: () => [this.L(-17, 0, -18), this.L(-19, 0, -21), this.L(-21, 0, -24)], rise: false, say: [R("Gowns. Wristbands. Patients. They're still wearing their wristbands.")] },
      { kinds: ["runner", "runner"], at: () => [this.L(-24, 0, -28), this.L(-20, 0, -29)], rise: false, delay: 1.5 },
      { kinds: ["brute", "hollow"], at: () => [this.L(-24, 0, -22), this.L(-15, 0, -14)], rise: false, delay: 1.5, say: [R("Behind us! It came out of the stairwell!")] },
    ],
  });

  surgery = this.fight({
    name: "The tent",
    center: () => this.L(TENT.x, 0, TENT.z),
    retry: () => this.L(TENT.x + 5, 0, TENT.z + 7),
    leash: 50,
    hold: 90,
    protect: { name: "The tent", pos: () => this.L(TENT.x, 0, TENT.z), hp: 220 },
    waves: [
      { kinds: ["hollow", "hollow", "hollow"], ring: [16, 22], delay: 2, say: [I("Scalpel. And somebody keep the noise down out there, I'm in his belly.")] },
      { kinds: ["runner", "runner", "hollow"], at: () => [this.L(DOOR.x, 0, DOOR.z), this.L(DOOR.x + 1, 0, DOOR.z - 1), this.L(DOOR.x - 1, 0, DOOR.z + 1)], delay: 14, say: [R("The ambulance doors! They're coming out of the hospital!")] },
      { kinds: ["hollow", "hollow", "brute"], ring: [16, 22], delay: 16 },
      { kinds: ["shaman", "runner", "runner"], ring: [18, 22], delay: 16, say: [I("Found it. The spleen. Clamp. Clamp! Thank you.")] },
      { kinds: ["hollow", "runner", "runner", "hollow"], at: () => [this.L(DOOR.x, 0, DOOR.z), this.L(DOOR.x + 1, 0, DOOR.z), this.L(DOOR.x, 0, DOOR.z + 1), this.L(DOOR.x - 1, 0, DOOR.z)], delay: 14, say: [I("Closing. Two minutes. Give me two minutes.")] },
    ],
  });

  constructor() {
    super();
    this.zones = [
      {
        at: () => this.L(0, 0, 0),
        r: 46,
        when: () => this.step === "",
        run: async () => {
          this.step = "triage";
          toast("Story · The Field Hospital", 3600);
          await this.talk([
            R("A tent in the ambulance bay. White. A generator. Somebody's running a field hospital."),
            I("You. Are you hurt? No? Then you work. I've got four new ones off a truck and two hands."),
            I("Ilse Varga, trauma. You're a medic, I can hear it, you talk like one. Tag them. Green, yellow, red. Fast. Don't fall in love with any of them."),
            R("START triage, sleeper. Walk, breathing, pulse, commands. I'll be right here."),
          ]);
        },
      },
    ];
    this.beats = [
      ...this.cases.map((c, i) => ({
        at: () => this.L(-4 + i * 2.6, 1, 8),
        r: 1.8,
        label: `Triage: ${c.who.toLowerCase()}`,
        when: () => this.step === "triage" && !this.tags[i].visible,
        run: () => void this.triage(i),
      })),
      {
        at: () => this.L(DOOR.x, 1.2, DOOR.z),
        r: 3,
        label: "Go down to the blood bank",
        when: () => this.step === "bank" && this.bank.state === "idle",
        run: () => void this.run(),
      },
      {
        at: () => this.L(BANK.x, 1.2, BANK.z),
        r: 2.2,
        label: "Read the blood bank's log",
        when: () => this.step !== "",
        run: async () => {
          showNote([
            "<b>St. Brendan's Blood Bank. Issue log, last page.</b>",
            "O NEG: 4 units. A POS: 11. B POS: 2. Platelets expired.",
            "<i>Night shift, day 3: generator failing, fridge on battery. Moved O-neg to the bottom shelf, coldest.</i>",
            "<i>Day 4: they're on the stairs. If anybody reads this, the O-neg is on the bottom shelf. Take it. Somebody should use it.</i>",
          ]);
        },
      },
      {
        at: () => this.L(TENT.x + 1.6, 1, TENT.z + 3.5),
        r: 2.4,
        label: "Coffee with Dr. Varga",
        when: () => this.step === "rest",
        run: () => void this.coffee(),
      },
      {
        at: () => this.L(TENT.x, 1, TENT.z + 4.6),
        r: 2.4,
        label: "Hold the tent",
        when: () => this.step === "hold" && this.surgery.state === "idle",
        run: () => void this.hold(),
      },
      {
        at: () => this.L(TENT.x - 1.8, 1, TENT.z - 3),
        r: 2.4,
        label: "The bitten man",
        when: () => this.step === "choose",
        run: () => void this.decide(),
      },
    ];
  }

  private async triage(i: number) {
    const c = this.cases[i];
    await this.talk([R(c.findings)]);
    this.busy = true;
    const flip = i % 2 === 1;
    const pick = await choose(c.who, flip ? c.wrong : c.right, flip ? c.right : c.wrong);
    this.busy = false;
    const ok = flip ? pick === 1 : pick === 0;
    if (ok) this.right++;
    this.tags[i].visible = true;
    (this.tags[i].material as THREE.MeshStandardMaterial).color.setHex(TAGS[c.tag]);
    await this.talk(ok ? [I(["Good.", "Yes. Red. Get her on the table by the lamp.", "Good. Yellow. Somebody give him water.", "Red. Yes. You've done this before."][i])] : [R("No— " + c.why), I("Listen to her. Fix the tag.")]);
    this.tagged++;
    if (this.tagged >= this.cases.length) {
      this.setFlag("triage", String(this.right));
      this.step = "bank";
      await this.talk([
        I(this.right >= 3 ? "Four for four, near enough. You can stay." : "You'll learn. Everybody tags the leg first."),
        I("The old man's bleeding inside. I can find it, but I need blood. O-negative. There's four units in the blood bank, basement, down the corridor. If the fridge held."),
        I("I'm not going down there. I'm the only surgeon for sixty miles. You are going down there."),
      ]);
    }
  }

  private async run() {
    if (this.bank.state === "on") return;
    const won = await this.bank.run();
    if (!won) return;
    this.step = "rest";
    this.place();
    toast("Four units of O-negative, still cold, from the bottom shelf.", 3600);
    await this.talk([R("Bottom shelf. Still cold. Somebody moved them there for us. Day four, they wrote."), I("(radio) Do you have it? ...Then walk. Don't run with blood. Walk.")]);
  }

  private async coffee() {
    this.ilse.setBase("sitTalk", 0.6, 0.4);
    await this.rest(this.L(TENT.x + 2.2, 0.45, TENT.z + 3), this.L(TENT.x, 0, TENT.z + 3), [
      I("He's on the table, he's prepped, Marisol is scrubbing in. I've got four minutes and I'm going to spend them on coffee. It's terrible. Have some."),
      R("Where did you train?"),
      I("Budapest, then Baltimore. Nineteen years of gunshots and car wrecks. I thought I'd seen the worst a body can do. I was wrong in the first week."),
      I("They came in on the third day. All at once. Bitten. We admitted them. We did what you do: fluids, antibiotics, beds. And at three a.m. they all got up."),
      I("I walked out with Marisol and Teo and a trauma cart. I left two hundred patients behind. Some of them were still patients."),
      R("You couldn't have—"),
      I("I know what I couldn't have. I'm a surgeon, I know exactly what I couldn't have. ...Right. Coffee's done. It'll be noisy. The tent's canvas. They'll hear the saw."),
    ]);
    this.step = "hold";
    this.place();
    void this.hold();
  }

  private async hold() {
    if (this.surgery.state === "on") return;
    this.lamp.intensity = 6;
    const won = await this.surgery.run();
    if (!won) return;
    this.step = "choose";
    this.place();
    await this.talk([I("...He'll live. He'll live. Ruptured spleen, two units, and he'll live. Write that down somewhere. Somebody write that down."), I("Now. The other thing. Come here. Don't touch him.")]);
  }

  private async decide() {
    await this.talk([
      I("Bitten. Left hand, an hour ago, on the truck. The black's already in his forearm. You can see it in the veins."),
      I("When they came in on day three, the ones we lost fastest were bitten on the neck, the trunk. The ones bitten on a hand took a day. A whole day."),
      I("I think if you take the arm above the black, fast enough, it might stop. I think. I've never been able to try. There was never time and a tourniquet and a saw in the same place."),
      R("And if it doesn't work, he goes through an amputation and turns anyway. And we're in a canvas tent with him."),
      I("Yes. Or he goes to sleep. Morphine. Quietly. Before it gets bad. That's the other thing I can give him."),
    ]);
    this.busy = true;
    const pick = await choose("The bitten man", "Let her try: take the arm, now, and hope", "Let him go gently: morphine, and someone holding his hand");
    this.busy = false;
    this.setFlag("bitten", pick === 0 ? "tried" : "gentle");
    if (pick === 0) {
      toast("Tourniquet. The saw. Rhea holds his shoulders. It's quick. It's not quiet.", 4200);
      await this.talk([I("...Done. Above the elbow. Now we wait. Watch the veins. If the black stops at the stump..."), I("We won't know till morning. Whatever happens, I'll write it down. Somebody has to start writing it down."), R("I'll sit with him. If it goes the wrong way, I'll be the one.")]);
    } else {
      await this.talk([I("Alright. His name is Paul. He drives a truck for a grocery chain. He's got a daughter in Ohio."), Y("I'll hold his hand."), I("...Thank you. That's not nothing. That's the most important thing in the tent, usually.")]);
    }
    await this.complete("hospital", [R("She left two hundred patients behind. She's been trying to go back for them ever since. One at a time.")]);
  }

  protected place() {
    if (!this.ilse) return;
    const s = this.step;
    const sit = s === "rest" || s === "choose" || this.done;
    this.ilse.root.position.set(sit ? TENT.x + 2.2 : TENT.x - 1.2, this.G(TENT.x, TENT.z) + (sit ? 0.45 : 0), sit ? TENT.z + 3 : TENT.z + 6);
    this.ilse.root.rotation.y = sit ? -Math.PI / 2 : 0;
    this.ilse.setBase(sit ? "sitTalk" : "idle", 0.6, 0.4);
    if (s === "hold") {
      this.ilse.root.position.set(TENT.x + 0.8, this.G(TENT.x, TENT.z), TENT.z - 0.4);
      this.ilse.root.rotation.y = -Math.PI / 2;
      this.ilse.setBase("idle");
    }
  }

  protected indoors(p: THREE.Vector3) {
    const l = p.clone().sub(this.C);
    const inTent = Math.abs(l.x - TENT.x) < TENT.w / 2 && Math.abs(l.z - TENT.z) < TENT.l / 2;
    const inside = l.x < DOOR.x + 1 && l.z < DOOR.z + 1;
    return inTent || inside;
  }

  protected tick(dt: number) {
    if (this.surgery.state === "on") {
      // Marisol, the scrub nurse, has a shotgun under the instrument tray
      this.shotT -= dt;
      if (this.shotT <= 0) {
        this.shotT = 9 + Math.random() * 3;
        shootNearest(this.L(TENT.x + 2, 1.4, TENT.z + TENT.l / 2), player.pos, 16, 3);
      }
    }
  }

  protected build() {
    const gy = this.G(0, 0);
    const canvas = std(0xe8e4d8, { roughness: 0.95, side: THREE.DoubleSide });
    const alu = std(0xb8bcc0, { metalness: 0.7, roughness: 0.4 });
    // the asphalt of the ambulance bay, painted bay lines
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(44, 40), surface(std(0x3a3a3c, { roughness: 0.95 }), "asphalt"));
    lot.rotation.x = -Math.PI / 2;
    lot.position.set(-6, gy + 0.03, -6);
    lot.receiveShadow = true;
    this.root.add(lot);
    for (let i = 0; i < 5; i++) this.box(0.12, 0.01, 5.5, std(0xe8e4d8), 6 + i * 3, gy + 0.04, -10, 0, false);
    // the tent: a half-cylinder of canvas on aluminium arches, open at the front
    const tent = new THREE.Mesh(new THREE.CylinderGeometry(TENT.w / 2, TENT.w / 2, TENT.l, 20, 1, true, -Math.PI / 2, Math.PI), canvas);
    tent.rotation.x = Math.PI / 2;
    tent.rotation.y = Math.PI / 2;
    tent.scale.set(1, 1, 0.9);
    tent.position.set(TENT.x, gy + 0.2, TENT.z);
    tent.castShadow = tent.receiveShadow = true;
    this.root.add(tent);
    for (let k = -2; k <= 2; k++) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(TENT.w / 2 + 0.02, 0.03, 6, 16, Math.PI), alu);
      arch.position.set(TENT.x, gy + 0.2, TENT.z + k * (TENT.l / 4.2));
      arch.scale.set(1, 0.9, 1);
      this.root.add(arch);
    }
    this.block(0.3, 3, TENT.l, TENT.x - TENT.w / 2, gy, TENT.z);
    this.block(0.3, 3, TENT.l, TENT.x + TENT.w / 2, gy, TENT.z);
    this.block(TENT.w, 3, 0.3, TENT.x, gy, TENT.z - TENT.l / 2);
    // inside: the table, the lamp, IV poles, stretchers on stands
    this.box(0.7, 0.9, 2.0, std(0x8a9094, { metalness: 0.6, roughness: 0.4 }), TENT.x, gy, TENT.z - 0.4, 0, false);
    this.box(0.7, 0.05, 2.0, std(0x3a5a6a), TENT.x, gy + 0.9, TENT.z - 0.4, 0, false);
    this.lamp = new THREE.SpotLight(0xfff6e8, 2, 6, 0.5, 0.5, 1.4);
    this.lamp.position.set(TENT.x, gy + 2.6, TENT.z - 0.4);
    this.lamp.target.position.set(TENT.x, gy + 0.9, TENT.z - 0.4);
    this.root.add(this.lamp, this.lamp.target);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.3, 0.12, 16), new THREE.MeshStandardMaterial({ color: 0xe8e8e8, emissive: 0xfff6e8, emissiveIntensity: 1.2 }));
    head.position.copy(this.lamp.position);
    this.root.add(head);
    for (const [x, z] of [[-1.2, -1.2], [1.2, 0.6], [-1.6, -3.2]] as const) {
      this.beam(new THREE.Vector3(TENT.x + x, gy, TENT.z + z), new THREE.Vector3(TENT.x + x, gy + 1.9, TENT.z + z), 0.02, alu);
      this.box(0.12, 0.2, 0.05, std(0xd8e0e8, { transparent: true, opacity: 0.7, roughness: 0.2 }), TENT.x + x + 0.1, gy + 1.7, TENT.z + z, 0, false);
    }
    for (let i = 0; i < 3; i++) this.box(0.6, 0.65, 1.9, std(0x3a5a3a), TENT.x - 1.8, gy, TENT.z - 3 + i * 2.2, 0, false);
    this.box(1.6, 0.45, 0.5, std(0x6a6a6a), TENT.x + 2.2, gy, TENT.z + 3, Math.PI / 2, false);
    // the new arrivals in a row on the asphalt, each with a tag that's blank until you triage them
    for (let i = 0; i < 4; i++) {
      this.box(0.6, 0.15, 1.9, std(0x6a5a48), -4 + i * 2.6, gy, 8.4, 0, false);
      const tag = this.box(0.12, 0.2, 0.02, std(0xffffff), -4 + i * 2.6 + 0.3, gy + 0.3, 7.5, 0, false);
      tag.visible = false;
      this.tags.push(tag);
    }
    // the hospital: a long wall of it, the ambulance doors, the corridor down to the blood bank
    const wall = surface(std(0xc8c0b0, { roughness: 0.9 }), "concrete");
    this.box(30, 12, 1, wall, -16, gy, -13.5);
    this.box(1, 12, 20, wall, -30.5, gy, -24);
    this.box(3, 3, 0.3, std(0x2a2a2a), DOOR.x, gy, DOOR.z - 1.3, 0, false);
    this.box(2.4, 2.8, 16, std(0x1a1a1a, { roughness: 1 }), (DOOR.x + BANK.x) / 2, gy - 0.05, (DOOR.z + BANK.z) / 2 - 1, -0.55, false);
    this.box(1.0, 2.0, 0.8, std(0xe8e8e8, { metalness: 0.4 }), BANK.x, gy, BANK.z - 0.6);
    const fl = new THREE.PointLight(0xb8d0ff, 0.6, 8, 1.6);
    fl.position.set(BANK.x, gy + 1.8, BANK.z + 0.4);
    this.root.add(fl);
    // the sign over the bay: words only
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#f4f1ea";
    g.fillRect(0, 0, 512, 128);
    g.fillStyle = "#1a2a3a";
    g.font = "bold 66px Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("CLINIC", 256, 68);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2, 0.5), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
    sign.position.set(TENT.x, gy + 3.2, TENT.z + TENT.l / 2 + 0.05);
    this.root.add(sign);

    // Ilse: fifties, scrubs under a fleece, reading glasses on a cord
    this.ilse = this.person({ sex: "f", skin: 0, hair: "simpleparted", hairColor: 0x8a8682, top: 0x4a7a8a, sleeves: true, pants: 0x4a7a8a, boots: false, shoes: 0x2a2a2a, jacket: 0x3a3a40, height: 0.98, width: 0.96 }, TENT.x - 1.2, TENT.z + 6, 0);
  }
}

export const hospital = new Hospital();
