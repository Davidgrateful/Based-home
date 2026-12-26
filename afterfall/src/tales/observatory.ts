// STORY 18: THE OBSERVATORY. Cassidy Peak, the far north-west.
// Dr. Noor Haddad ran the university's small teaching observatory up here:
// one dome, one 16-inch telescope, a cot in the warm room. The night of the
// Fall she had the camera on a long exposure of the eastern sky. She has a
// photographic record of the moment the sky opened, and she's been alone on
// the mountain with it ever since.
//
// Fight up the switchbacks (Things hunt the ridges); crank the dome round
// and open the shutter; lie on the roof and learn the sky from her (the real
// one: the pointer stars, Polaris, the belt); hold the dome through a long
// exposure while the mountain fills up; and choose what happens to the
// plates.
//
// To size: a teaching observatory's dome, about 5 m across at the base ring
// (the common small-dome sizes run 8 to 16 ft 6 in), a shutter slot that
// opens from the horizon to past the zenith, on a round block building;
// a warm room beside it.

import * as THREE from "three";
import { surface } from "../surface";
import { player, sfx, toast } from "../ctx";
import { choose } from "../choice";
import { showNote } from "../history";
import type { Person } from "../people";
import type { Line } from "../script";
import { shootNearest, Tale } from "../storykit";

const NOOR = { name: "Dr. Haddad", pitch: 1.06, rate: 1.0 };
const N = (t: string): Line => ["INES", t, NOOR];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const DOME_R = 2.6;
const WALL_H = 2.6;
const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });

class Observatory extends Tale {
  readonly id = "observatory";
  readonly title = "The Observatory";
  readonly site = "observatory" as const;
  noor!: Person;
  private dome = new THREE.Group();
  private shutter!: THREE.Mesh;
  private scope = new THREE.Group();
  private turn = 0;
  private aim = 0;
  private stars!: THREE.Points;
  private shotT = 5;

  ridge = this.fight({
    name: "The switchbacks",
    center: () => this.L(10, 0, 14),
    retry: () => this.L(22, 0, 26),
    leash: 60,
    waves: [
      { kinds: ["thing", "thing", "thing"], ring: [8, 14], rise: false, say: [R("On the rocks. Low. Things, a pack of them.")] },
      { kinds: ["thing", "thing", "runner", "runner"], ring: [10, 16], rise: false, delay: 1.5 },
      { kinds: ["brute", "thing", "thing"], ring: [10, 16], rise: false, delay: 1.5, say: [N("(from the roof, with a rifle) Left! The big one's on your left!")] },
    ],
  });

  exposure = this.fight({
    name: "Long exposure",
    center: () => this.L(0, 0, 0),
    retry: () => this.L(6, 0, 8),
    leash: 50,
    hold: 90,
    protect: { name: "The dome", pos: () => this.L(0, 0, 0), hp: 220 },
    waves: [
      { kinds: ["thing", "thing", "thing", "thing"], ring: [14, 20], delay: 2, say: [N("Shutter open. Ninety seconds. Nothing touches the pier. If the pier shakes, the stars streak.")] },
      { kinds: ["runner", "runner", "hollow", "hollow"], ring: [14, 20], delay: 14 },
      { kinds: ["brute", "thing", "thing"], ring: [14, 18], delay: 16, say: [R("They're climbing the dome. Off! Get it off!")] },
      { kinds: ["shaman", "thing", "thing", "runner"], ring: [16, 20], delay: 16, say: [N("Thirty seconds. Hold still, sky. Hold still.")] },
      { kinds: ["thing", "thing", "thing", "runner", "runner"], ring: [14, 20], delay: 14 },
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
          this.step = "ridge";
          toast("Story · The Observatory", 3600);
          await this.talk([
            R("A dome on the peak. White. And something moving on the rocks below it."),
            N("(far off, from a megaphone) If you're climbing my mountain, climb faster. They hunt the ridges at dusk."),
          ]);
          void this.climb();
        },
      },
    ];
    this.beats = [
      {
        at: () => this.L(10, 1, 14),
        r: 4,
        label: "Fight up the switchbacks",
        when: () => this.step === "ridge" && this.ridge.state === "idle",
        run: () => void this.climb(),
      },
      {
        at: () => this.L(0, 1.2, DOME_R + 0.2),
        r: 2.2,
        label: () => `Crank the dome round (${Math.round(this.turn * 100)}%)`,
        when: () => this.step === "dome",
        run: async () => {
          this.turn = Math.min(1, this.turn + 0.34);
          sfx.click();
          if (this.turn >= 1) {
            await this.talk([N("East. Good. Now the shutter: the chain on the right, pull it hand over hand. ...There's the sky. Isn't it something.")]);
            this.step = "rest";
            this.place();
          }
        },
      },
      {
        at: () => this.L(-DOME_R - 1.4, 1.2, 0),
        r: 2.2,
        label: "Read the night log",
        when: () => this.step !== "",
        run: async () => {
          showNote([
            "<b>Cassidy Peak Observatory. Observing log.</b>",
            "Target: M42 region, wide field. Seeing 2/5. Transparency good. Exp 300s, plate 14.",
            "21:47: <i>Bright transient, low E, azimuth ~95°. NOT the target. Left exposure running.</i>",
            "21:48: <i>It's on the ground first. Then above it. Like the sky's answering.</i>",
            "21:52: <i>Every star on the eastern horizon shifted. All of them. Half a degree. Stars do not do that.</i>",
            "Later, another pen: <i>Day 40. Nobody to tell.</i>",
          ]);
        },
      },
      {
        at: () => this.L(4, 1.2, -1),
        r: 2.6,
        label: "Lie on the roof and learn the sky",
        when: () => this.step === "rest",
        run: () => void this.sky(),
      },
      {
        at: () => this.L(0, 1.2, DOME_R + 0.2),
        r: 2.6,
        label: "Hold the dome through the exposure",
        when: () => this.step === "hold" && this.exposure.state === "idle",
        run: () => void this.hold(),
      },
      {
        at: () => this.L(-DOME_R - 1.4, 1.2, 0),
        r: 2.6,
        label: "The plates",
        when: () => this.step === "choose",
        run: () => void this.decide(),
      },
    ];
  }

  private async climb() {
    if (this.ridge.state === "on") return;
    const won = await this.ridge.run();
    if (!won) return;
    this.step = "dome";
    this.place();
    await this.talk([
      N("Noor Haddad. Astronomer. Or I was. Come in, come in, mind the cables."),
      N("I need the dome turned east. The motor's dead. There's a crank. It takes a while. Turn it, and I'll show you why I've stayed up here."),
    ]);
  }

  private async sky() {
    this.noor.setBase("sitTalk", 0.6, 0.4);
    await this.rest(this.L(4.6, 0.1, -1.6), this.L(4.6, 30, -20), [
      N("Lie back. Let your eyes go. Twenty minutes and you'll see twice as many."),
      N("That's the Big Dipper. The two stars at the end of the bowl, the pointers. Follow them up, five times the gap. That's Polaris. The pole star. Everything turns round it."),
      N("And there, rising: three in a row. The belt. Hanging under it, the sword. The fuzzy one in the middle of the sword isn't a star. It's a cloud where stars are being born. Fourteen hundred light years."),
      R("I used to watch the stars from the helicopter. At night, on the long flights. The pilot named them for me. I never remembered."),
      N("The light from that cloud left before anyone built a city. Whatever happened here, it doesn't know yet. I find that a comfort."),
      N("...The night it happened, I had a camera on that part of the sky. I've got the plates. I've been afraid to look at them properly. I need one more, tonight, of the same sky, to compare."),
      N("It's a long exposure. Ninety seconds. Anything bumps the pier, the stars streak and it's ruined. And they'll come, up here. The shutter makes a noise."),
    ]);
    this.step = "hold";
    this.place();
    void this.hold();
  }

  private async hold() {
    if (this.exposure.state === "on") return;
    const won = await this.exposure.run();
    if (!won) return;
    this.step = "choose";
    this.place();
    await this.talk([
      N("Closed. Got it. Give me— give me ten minutes with the blink comparator."),
      N("...They're back. The stars on the eastern horizon. Half a degree off that night, and tonight they're back where they belong. Whatever opened, it closed."),
      N("But on the first plate, the light starts on the ground. Then the sky. Something on the ground opened it. And there's a facility out that way. Meridian's."),
    ]);
  }

  private async decide() {
    await this.talk([
      N("This is the only record. Fourteen glass plates. The sky moving, and where it started."),
      R("Meridian would kill for those. They'd come up the mountain for them."),
      N("Or I give them to your valley, and somebody, someday, knows what happened to the world. Or I put them in the furnace, and nobody comes up my mountain looking."),
    ]);
    this.busy = true;
    const pick = await choose("The plates", "Take the plates to the valley: someone should know", "Burn them: no one climbs the mountain for glass");
    this.busy = false;
    this.setFlag("plates", pick === 0 ? "kept" : "burned");
    await this.talk(
      pick === 0
        ? [Y("We take them. And you. Somebody has to read them to us."), N("I'll pack them in the eyepiece cases. Padded. ...I haven't been down the mountain in forty days."), R("We'll walk slow.")]
        : [Y("Burn them. You've seen what they show. That's enough to keep in one head."), N("...Fourteen plates. My whole career and the end of the world, in a furnace. Alright. But I'm keeping the sky.")],
    );
    await this.complete("observatory", [R("The light from that cloud doesn't know yet. She's right. It is a comfort.")]);
  }

  protected place() {
    if (!this.noor) return;
    const s = this.step;
    const roof = s === "" || s === "ridge" || s === "rest";
    this.noor.root.position.set(roof ? 4.6 : -DOME_R - 1.4, this.G(4, -1) + (roof ? (s === "rest" ? 0.1 : 0) : 0), roof ? -1.6 : 0.8);
    this.noor.root.rotation.y = roof ? Math.PI : -Math.PI / 2;
    this.noor.setBase(s === "rest" ? "sitTalk" : "idle", 0.6, 0.4);
    if (s === "hold") this.noor.root.position.set(0.5, this.G(0, 0), 0.6);
  }

  protected indoors(p: THREE.Vector3) {
    const l = p.clone().sub(this.C);
    return Math.hypot(l.x, l.z) < DOME_R;
  }

  protected tick(dt: number) {
    // the dome follows the crank; the telescope swings up to the east when it's open
    this.dome.rotation.y += ((this.turn * Math.PI) / 2 - this.dome.rotation.y) * Math.min(1, dt * 1.5);
    const open = this.turn >= 1 ? 1 : 0;
    this.shutter.position.y += (open * 0.9 - this.shutter.position.y) * Math.min(1, dt * 1.2);
    this.aim += (open * 0.7 - this.aim) * Math.min(1, dt);
    this.scope.rotation.x = -this.aim;
    if (this.stars) this.stars.rotation.y += dt * 0.0006;
    if (this.exposure.state === "on" || this.ridge.state === "on") {
      this.shotT -= dt;
      if (this.shotT <= 0) {
        this.shotT = 7 + Math.random() * 3;
        shootNearest(this.noor.root.position.clone().add(this.C).add(new THREE.Vector3(0, 1.4, 0)), player.pos, 28, 3);
      }
    }
  }

  protected build() {
    const gy = this.G(0, 0);
    const block = std(0xd8d4cc, { roughness: 0.95 });
    const white = std(0xf0f0ec, { metalness: 0.4, roughness: 0.35 });
    // the round building and the warm room beside it
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(DOME_R, DOME_R, WALL_H, 28, 1, true), block);
    wall.position.set(0, gy + WALL_H / 2, 0);
    wall.castShadow = wall.receiveShadow = true;
    (wall.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    this.root.add(wall);
    this.block(DOME_R * 2, WALL_H, DOME_R * 2, 0, gy, 0);
    this.box(4.5, 2.6, 3.6, block, -DOME_R - 1.8, gy, 0);
    this.box(4.8, 0.2, 3.9, std(0x4a4a48), -DOME_R - 1.8, gy + 2.6, 0, 0, false);
    // the flat roof deck where you lie and watch
    this.box(4.5, 0.3, 4.5, std(0x8a8680), 5, gy, -1.5);
    // the dome: a hemisphere with a slot, on the turning ring; the shutter covers the slot
    this.dome.position.set(0, gy + WALL_H, 0);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(DOME_R + 0.05, 28, 14, 0.25, Math.PI * 2 - 0.5, 0, Math.PI / 2), white);
    shell.rotation.y = -Math.PI / 2;
    shell.castShadow = true;
    this.dome.add(shell);
    this.shutter = new THREE.Mesh(new THREE.SphereGeometry(DOME_R + 0.1, 6, 10, -0.28, 0.56, 0, Math.PI / 2), white);
    this.shutter.rotation.y = -Math.PI / 2;
    this.dome.add(this.shutter);
    this.root.add(this.dome);
    // the pier and telescope: a concrete pier, a fork mount, a 16-inch tube
    this.box(0.8, 1.2, 0.8, surface(std(0x9a9690), "concrete"), 0, gy, 0, 0, false);
    this.scope.position.set(0, gy + 1.6, 0);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.8, 18), std(0x1a1a1e, { metalness: 0.4, roughness: 0.5 }));
    tube.rotation.x = Math.PI / 2;
    tube.position.z = 0.2;
    this.scope.add(tube);
    for (const s of [-1, 1]) {
      const fork = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.2), std(0x3a3a40, { metalness: 0.5 }));
      fork.position.set(s * 0.32, -0.25, 0);
      this.scope.add(fork);
    }
    this.root.add(this.scope);
    const red = new THREE.PointLight(0xff2a1a, 0.4, 5, 2); // astronomers work by red light
    red.position.set(0, gy + 2.2, -1);
    this.root.add(red);
    // a sky of real-ish stars above the peak (the Dipper, the belt), only this site's
    const pts: number[] = [];
    const add = (az: number, alt: number) => {
      const r = 400;
      pts.push(Math.cos(alt) * Math.sin(az) * r, Math.sin(alt) * r + gy, -Math.cos(alt) * Math.cos(az) * r);
    };
    // the Dipper's seven, roughly as they sit in the north
    for (const [a, b] of [[0.0, 0.7], [0.12, 0.72], [0.22, 0.69], [0.3, 0.66], [0.36, 0.58], [0.48, 0.56], [0.5, 0.64]]) add(a - 0.2, b);
    // the belt and sword, low in the east-south-east
    for (const [a, b] of [[1.9, 0.38], [1.93, 0.36], [1.96, 0.34], [1.95, 0.28], [1.95, 0.25]]) add(a, b);
    for (let i = 0; i < 900; i++) add(Math.random() * Math.PI * 2, Math.asin(Math.random()) * 0.95 + 0.04);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xfff8f0, size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
    this.stars.userData.noGlow = true;
    this.root.add(this.stars);
    // a few boulders on the ridge, the road's guard rail
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6 + (i % 3) * 0.4, 0), std(0x6a6a64, { roughness: 1 }));
      const a = i * 0.7;
      b.position.set(Math.cos(a) * (10 + i), this.G(Math.cos(a) * (10 + i), Math.sin(a) * (10 + i)) + 0.3, Math.sin(a) * (10 + i));
      b.castShadow = true;
      this.root.add(b);
    }

    // Noor: forties, a parka over a sweater, a red headlamp round her neck
    this.noor = this.person({ sex: "f", skin: 2, hair: "long", hairColor: 0x1a1410, top: 0x5a3a4a, sleeves: true, pants: 0x2a2a30, boots: true, shoes: 0x2a2a2a, jacket: 0x3a4a5a, height: 0.97, width: 0.98 }, 4.6, -1.6, Math.PI);
  }
}

export const observatory = new Observatory();
