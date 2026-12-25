// STORY 16: THE DRIVE-IN. The Starlite, out on the south-west flats.
// Lou Petrakis has run the projector here since 1971. When the sky went, he
// locked himself in the booth with the carbon-arc lamp his father put in and
// a candy counter's worth of food. He's worked out that a film playing loud,
// out here, pulls every Hollow off the valley road for a night. He wants to
// show one more. He needs help.
//
// Clear the snack bar; find the film (the last reel is in the manager's
// car) and the parts for the lamp; sit on a car hood with Lou and watch the
// first reel come up; then hold the screen when the whole county comes to
// the pictures; and choose whether the Starlite keeps showing.
//
// A drive-in the way the old ones were: a big screen on a steel frame,
// curved rows of ramps so the cars tilt up at it, speaker posts between the
// cars, and the projection booth on top of the snack bar in the middle of
// the lot, throwing its beam over the cars.

import * as THREE from "three";
import { player, toast } from "../ctx";
import { choose } from "../choice";
import { carMesh } from "../highway";
import type { Person } from "../people";
import type { Line } from "../script";
import { shootNearest, Tale } from "../storykit";

const LOU = { name: "Lou", pitch: 0.8, rate: 0.9 };
const L_ = (t: string): Line => ["TEO", t, LOU];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const SCREEN = { z: -34, w: 30, h: 13, base: 4 };
const BOOTH = { x: 0, z: 8 };
const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

class DriveIn extends Tale {
  readonly id = "drivein";
  readonly title = "The Drive-In";
  readonly site = "drivein" as const;
  lou!: Person;
  private film!: THREE.CanvasTexture;
  private filmCtx!: CanvasRenderingContext2D;
  private screenMat!: THREE.MeshStandardMaterial;
  private ray!: THREE.Mesh;
  private running = false;
  private got = { reel: false, rods: false };
  private t = 0;
  private shotT = 4;

  snack = this.fight({
    name: "The snack bar",
    center: () => this.L(BOOTH.x, 0, BOOTH.z),
    retry: () => this.L(BOOTH.x + 10, 0, BOOTH.z + 12),
    leash: 50,
    waves: [
      { kinds: ["hollow", "hollow", "hollow", "hollow"], at: () => [this.L(-3, 0, 6), this.L(2, 0, 7), this.L(4, 0, 10), this.L(-4, 0, 11)], rise: false, say: [R("Paper hats. They worked the counter.")] },
      { kinds: ["runner", "runner", "runner"], ring: [10, 16], rise: false, delay: 1.5 },
    ],
  });

  show = this.fight({
    name: "Opening night",
    center: () => this.L(0, 0, -6),
    retry: () => this.L(BOOTH.x + 3, 0, BOOTH.z + 3),
    leash: 70,
    hold: 100,
    protect: { name: "The booth", pos: () => this.L(BOOTH.x, 0, BOOTH.z), hp: 260 },
    waves: [
      { kinds: ["hollow", "hollow", "hollow", "hollow"], ring: [30, 38], delay: 2, say: [L_("Here they come. Every Friday. Like the old days, they all come for the cartoons.")] },
      { kinds: ["runner", "runner", "runner", "hollow"], ring: [30, 38], delay: 14 },
      { kinds: ["brute", "hollow", "hollow", "hollow"], ring: [28, 36], delay: 16, say: [R("Under the screen. Dozens. They're just... watching it.")] },
      { kinds: ["shaman", "runner", "runner", "hollow", "hollow"], ring: [28, 36], delay: 16, say: [L_("Reel change in sixty! Keep 'em off my booth!")] },
      { kinds: ["brute", "brute", "runner", "runner"], ring: [28, 34], delay: 18 },
      { kinds: ["hollow", "hollow", "hollow", "runner", "runner", "runner"], ring: [30, 38], delay: 14, say: [L_("Last reel! This is the good part!")] },
    ],
  });

  constructor() {
    super();
    this.zones = [
      {
        at: () => this.L(0, 0, 0),
        r: 60,
        when: () => this.step === "",
        run: async () => {
          this.step = "snack";
          toast("Story · The Drive-In", 3600);
          await this.talk([
            R("A drive-in. The screen's still standing. And— a light in the booth. Someone's up there."),
            L_("(over a speaker post, crackling) Testing. Testing. You down there with the axe. The snack bar's full of my old staff. I'd take it as a kindness."),
          ]);
          void this.clearSnack();
        },
      },
    ];
    this.beats = [
      {
        at: () => this.L(BOOTH.x, 1, BOOTH.z + 3.5),
        r: 3,
        label: "Clear the snack bar",
        when: () => this.step === "snack" && this.snack.state === "idle",
        run: () => void this.clearSnack(),
      },
      {
        at: () => this.L(14, 1.2, -6),
        r: 2.4,
        label: "Get the last reel from the manager's car",
        when: () => this.step === "parts" && !this.got.reel,
        run: async () => {
          this.got.reel = true;
          await this.talk([R("A film can on the passenger seat. Reel six. There's a note taped to it."), Y("'Lou: for Saturday. Don't let Eddie scratch it. — Marion'")]);
          await this.checkParts();
        },
      },
      {
        at: () => this.L(-6, 1.2, 12),
        r: 2.2,
        label: "Find the carbon rods in the storeroom",
        when: () => this.step === "parts" && !this.got.rods,
        run: async () => {
          this.got.rods = true;
          await this.talk([R("A box marked CARBONS, POSITIVE, 13MM. Half full.")]);
          await this.checkParts();
        },
      },
      {
        at: () => this.L(-8, 1, 0),
        r: 2.6,
        label: "Watch the first reel on a car hood with Lou",
        when: () => this.step === "watch",
        run: () => void this.watch(),
      },
      {
        at: () => this.L(BOOTH.x, 1, BOOTH.z - 2.5),
        r: 2.6,
        label: "Hold the screen",
        when: () => this.step === "hold" && this.show.state === "idle",
        run: () => void this.holdShow(),
      },
      {
        at: () => this.L(BOOTH.x, 1, BOOTH.z - 2.5),
        r: 2.6,
        label: "Talk to Lou about Fridays",
        when: () => this.step === "choose",
        run: () => void this.decide(),
      },
    ];
  }

  private async clearSnack() {
    if (this.snack.state === "on") return;
    const won = await this.snack.run();
    if (!won) return;
    this.step = "parts";
    this.place();
    await this.talk([
      L_("(coming down the booth stairs) Thank you. That was Eddie, Rosa, the Kaminski boy. Good kids. Terrible with the popcorn machine."),
      L_("Lou Petrakis. I've thrown pictures here since '71. My father before me. Carbon-arc lamp, the old kind. Nothing else out here makes a light like it."),
      L_("I need two things. Reel six is in Marion's car, the blue one by the fence. She was the manager. And the carbon rods in the storeroom. Then we show a picture."),
      R("Why would you show a film now, Lou?"),
      L_("Because they come. Every Hollow from here to the highway, for the light and the noise. And while they're here, they're not anywhere else. Your valley, say."),
    ]);
  }

  private async checkParts() {
    if (!this.got.reel || !this.got.rods) return;
    this.step = "watch";
    this.running = true;
    this.ray.visible = true;
    this.place();
    await this.talk([L_("Rods in. Strike the arc. ...There. Hear the hum? Reel one's threaded. Come sit on a car with me. First reel, nobody comes. They take a while to notice. Like real audiences.")]);
  }

  private async watch() {
    this.lou.setBase("sit", 0.6, 0.4);
    await this.rest(this.L(-8, 0.95, 0.6), this.L(0, SCREEN.base + 4, SCREEN.z), [
      L_("It's a western. 1953. My father showed it here the year the Starlite opened. I show it every opening night."),
      L_("Marion and I met at this snack bar. 1974. She dropped a whole tray of hot dogs and laughed so hard the projectionist missed a reel change. The projectionist was me."),
      R("Is she...?"),
      L_("Cancer. Nine years ago. She kept managing it from the hospital bed, by telephone. Saturday's reel six was going to be the anniversary show."),
      L_("This is the part. Watch. The town all comes out on the street. ...It used to get a cheer. Horns. Every car honking."),
      Y("(the screen flickers blue and gold over a lot of empty cars)"),
      L_("...There they are. At the edge of the light. Up you get, son. They're here for the second feature."),
    ]);
    this.step = "hold";
    this.place();
    void this.holdShow();
  }

  private async holdShow() {
    if (this.show.state === "on") return;
    const won = await this.show.run();
    if (!won) return;
    this.step = "choose";
    this.place();
    await this.talk([L_("The End. Lights up. ...They're gone. Back to the dark. Every one that came here tonight didn't go to your valley.")]);
  }

  private async decide() {
    await this.talk([
      L_("I can do this every Friday. I've got eleven features and a box of rods. The valley gets a quiet night, every Friday, for as long as the rods hold out."),
      R("And you, alone in a booth, with the whole county outside every week. Lou, you'd be bait."),
      L_("I've been bait since '71. Ask the mosquitoes."),
    ]);
    this.busy = true;
    const pick = await choose("The Starlite", "Keep the Starlite showing: Friday nights for the valley", "Bring Lou home: the valley will find another way");
    this.busy = false;
    this.setFlag("starlite", pick === 0 ? "showing" : "dark");
    if (pick === 0) {
      await this.talk([Y("Keep showing them, Lou. We'll send someone out every Friday to sit with you."), L_("Two for the price of one. Bring your own popcorn, the machine's had it."), R("Every Friday, then. I'll come myself.")]);
    } else {
      this.running = false;
      this.ray.visible = false;
      await this.talk([Y("Come home with us, Lou. Nobody should be bait alone."), L_("...Alright. I'm bringing reel six. And the lamp. I'm not leaving my father's lamp."), R("We'll find you a wall to throw it on.")]);
    }
    await this.complete("drivein", [R("He showed one more picture. Every car honking. In his head, at least.")]);
  }

  protected place() {
    if (!this.lou) return;
    const s = this.step;
    this.lou.root.visible = s !== "" && s !== "snack";
    const sit = s === "watch";
    this.lou.root.position.set(sit ? -8.9 : BOOTH.x + 1.2, this.G(-8, 0) + (sit ? 0.95 : 0), sit ? 0.6 : BOOTH.z - 2.6);
    this.lou.root.rotation.y = Math.PI;
    this.lou.setBase(sit ? "sit" : "idle", 0.6, 0.4);
    if (s === "hold") this.lou.root.position.set(BOOTH.x, this.G(BOOTH.x, BOOTH.z) + 3.2, BOOTH.z - 1);
  }

  protected indoors(p: THREE.Vector3) {
    const l = p.clone().sub(this.C);
    return Math.abs(l.x - BOOTH.x) < 4 && Math.abs(l.z - BOOTH.z) < 3;
  }

  protected tick(dt: number) {
    this.t += dt;
    // the picture: a projected image painted live, the light breathing as the arc burns
    if (this.running && this.filmCtx && Math.floor(this.t * 12) !== Math.floor((this.t - dt) * 12)) {
      const g = this.filmCtx;
      const k = this.t * 0.08;
      const sky = g.createLinearGradient(0, 0, 0, 128);
      sky.addColorStop(0, `hsl(${30 + Math.sin(k) * 10},40%,${50 + Math.sin(k * 3) * 6}%)`);
      sky.addColorStop(1, "#3a2a1a");
      g.fillStyle = sky;
      g.fillRect(0, 0, 256, 110);
      g.fillStyle = "#2a1a10";
      g.fillRect(0, 70, 256, 40);
      // a street of false-fronts and a rider crossing it
      for (let i = 0; i < 6; i++) g.fillRect(10 + i * 42, 40 - (i % 3) * 8, 34, 40 + (i % 3) * 8);
      const rx = ((this.t * 14) % 300) - 30;
      g.fillStyle = "#120a06";
      g.fillRect(rx, 72, 14, 10);
      g.fillRect(rx + 4, 62, 5, 10);
      g.fillStyle = `rgba(0,0,0,${0.08 + Math.random() * 0.08})`;
      g.fillRect(0, 0, 256, 110);
      // scratches and dust, as film has
      g.fillStyle = "rgba(255,255,255,0.5)";
      if (Math.random() < 0.5) g.fillRect(Math.random() * 256, 0, 1, 110);
      this.film.needsUpdate = true;
      this.screenMat.emissiveIntensity = 0.9 + Math.random() * 0.08;
    }
    if (this.show.state === "on") {
      this.shotT -= dt;
      if (this.shotT <= 0) {
        this.shotT = 7 + Math.random() * 3;
        shootNearest(this.lou.root.position.clone().add(this.C).add(new THREE.Vector3(0, 1.4, 0)), player.pos, 26, 3);
      }
    }
  }

  protected build() {
    const gy = this.G(0, 0);
    const steel = std(0x5a5e60, { metalness: 0.6, roughness: 0.6 });
    // the screen: the panel and the steel frame behind it
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 110;
    this.filmCtx = c.getContext("2d")!;
    this.filmCtx.fillStyle = "#d8d4c8";
    this.filmCtx.fillRect(0, 0, 256, 110);
    this.film = new THREE.CanvasTexture(c);
    this.film.colorSpace = THREE.SRGBColorSpace;
    this.screenMat = new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.9, emissive: 0xffffff, emissiveMap: this.film, emissiveIntensity: 0 });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), this.screenMat);
    scr.position.set(0, this.G(0, SCREEN.z) + SCREEN.base + SCREEN.h / 2, SCREEN.z);
    this.root.add(scr);
    const sy = this.G(0, SCREEN.z);
    this.box(SCREEN.w + 1, SCREEN.h + 1, 0.3, std(0x4a4a46), 0, sy + SCREEN.base - 0.5, SCREEN.z - 0.3);
    this.box(SCREEN.w + 1, SCREEN.base - 0.5, 0.6, std(0x6a6a60, { roughness: 1 }), 0, sy, SCREEN.z - 0.3);
    for (let i = 0; i <= 6; i++) {
      const x = -SCREEN.w / 2 + i * (SCREEN.w / 6);
      this.beam(new THREE.Vector3(x, sy, SCREEN.z - 0.6), new THREE.Vector3(x, sy + SCREEN.base + SCREEN.h + 0.5, SCREEN.z - 0.6), 0.25, steel);
      this.beam(new THREE.Vector3(x, sy, SCREEN.z - 5), new THREE.Vector3(x, sy + SCREEN.base + SCREEN.h, SCREEN.z - 0.6), 0.18, steel);
    }
    // the ramps: curved rows with speaker posts, a few abandoned cars still parked
    const colors = [0x2a4a7a, 0x8a2a22, 0xd8d0c0, 0x2a5a3a, 0x6a6a68];
    let k = 0;
    for (let row = 0; row < 5; row++) {
      const r = 22 + row * 7;
      for (let a = -0.55; a <= 0.56; a += 0.11) {
        const x = Math.sin(a) * r;
        const z = SCREEN.z + Math.cos(a) * r;
        if (Math.hypot(x - BOOTH.x, z - BOOTH.z) < 7) continue;
        this.beam(new THREE.Vector3(x, this.G(x, z), z), new THREE.Vector3(x, this.G(x, z) + 1.1, z), 0.04, steel);
        this.box(0.22, 0.16, 0.08, std(0x5a5a50, { metalness: 0.4 }), x, this.G(x, z) + 1.05, z, -a, false);
        if ((k++ * 7) % 11 === 0 && Math.abs(x - 14) > 3) {
          const car = carMesh("sedan", colors[k % colors.length]);
          car.group.position.set(x + 1.6 * Math.cos(a), this.G(x, z) + 0.15, z - 1.6 * Math.sin(a));
          car.group.rotation.set(-0.08, Math.PI - a, 0);
          this.root.add(car.group);
          this.block(car.w, car.h, car.len, car.group.position.x, car.group.position.y - 0.15, car.group.position.z, Math.PI - a);
        }
      }
    }
    // Marion's car, by the fence, and the car Lou watches from
    const mar = carMesh("sedan", 0x4a7ab0);
    mar.group.position.set(14, this.G(14, -6) + 0.05, -6);
    mar.group.rotation.y = Math.PI / 2;
    this.root.add(mar.group);
    this.block(mar.w, mar.h, mar.len, 14, this.G(14, -6), -6, Math.PI / 2);
    const watch = carMesh("sedan", 0x7a5a3a);
    watch.group.position.set(-8, this.G(-8, 2) + 0.05, 2.4);
    watch.group.rotation.y = Math.PI;
    this.root.add(watch.group);
    this.block(watch.w, watch.h, watch.len, -8, this.G(-8, 2), 2.4, Math.PI);
    // the snack bar and the booth on top, the beam out of its port
    const by = this.G(BOOTH.x, BOOTH.z);
    this.box(9, 3, 6, std(0xd8c8a8, { roughness: 0.9 }), BOOTH.x, by, BOOTH.z);
    this.box(4, 2.6, 3.4, std(0xb8a888, { roughness: 0.9 }), BOOTH.x, by + 3, BOOTH.z + 0.6);
    this.box(9.4, 0.2, 6.4, std(0x4a3a2a), BOOTH.x, by + 3, BOOTH.z, 0, false);
    this.box(4.4, 0.2, 3.8, std(0x4a3a2a), BOOTH.x, by + 5.6, BOOTH.z + 0.6, 0, false);
    this.box(6, 0.7, 0.2, std(0xc02a1a, { emissive: 0xc02a1a, emissiveIntensity: 0.3 }), BOOTH.x, by + 2.2, BOOTH.z - 3.1, 0, false);
    const port = new THREE.Vector3(BOOTH.x, by + 4.4, BOOTH.z - 1.1);
    const sc = new THREE.Vector3(0, sy + SCREEN.base + SCREEN.h / 2, SCREEN.z);
    const len = port.distanceTo(sc);
    const bg = new THREE.ConeGeometry(SCREEN.w * 0.55, len, 4, 1, true);
    bg.rotateY(Math.PI / 4);
    bg.translate(0, -len / 2, 0);
    this.ray = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xfff2d8, transparent: true, opacity: 0.045, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.ray.position.copy(port);
    this.ray.lookAt(sc);
    this.ray.rotateX(-Math.PI / 2);
    this.ray.scale.set(1, 1, SCREEN.h / SCREEN.w);
    this.ray.visible = false;
    this.ray.userData.noGlow = true;
    this.root.add(this.ray);
    const arc = new THREE.PointLight(0xfff2d8, 1.2, 8, 1.6);
    arc.position.copy(port).add(new THREE.Vector3(0, 0, 0.8));
    this.root.add(arc);
    // the marquee by the gate, words only
    const m = document.createElement("canvas");
    m.width = 512;
    m.height = 160;
    const g = m.getContext("2d")!;
    g.fillStyle = "#f4ecd8";
    g.fillRect(0, 0, 512, 160);
    g.fillStyle = "#1a1a1a";
    g.font = "bold 58px Georgia, serif";
    g.textAlign = "center";
    g.fillText("STARLITE", 256, 66);
    g.font = "bold 30px Arial, sans-serif";
    g.fillText("FRI · SAT · GATES AT DUSK", 256, 124);
    const mt = new THREE.CanvasTexture(m);
    mt.colorSpace = THREE.SRGBColorSpace;
    const mq = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.56), new THREE.MeshStandardMaterial({ map: mt, roughness: 0.7 }));
    mq.position.set(24, this.G(24, 20) + 4, 20);
    mq.rotation.y = -0.6;
    this.root.add(mq);
    this.ray.updateMatrix();

    // Lou: seventies, cardigan, a cap with the Starlite's name stitched on
    this.lou = this.person({ sex: "m", skin: 0, hair: "simpleparted", hairColor: 0xd8d4cc, top: 0x6a4a3a, sleeves: true, pants: 0x3a3a3a, boots: false, shoes: 0x2a1a10, jacket: 0x7a6a4a, height: 0.95, width: 1.02 }, BOOTH.x + 1.2, BOOTH.z - 2.6, Math.PI);
  }
}

export const drivein = new DriveIn();
