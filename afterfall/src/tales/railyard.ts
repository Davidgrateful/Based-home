// STORY 17: THE RAILYARD. Harlow Junction, east of the valley.
// Pia Okonjo was a conductor on the local freight. Her train stopped here
// the day of the Fall and never left; the engineer walked off into the
// trees. She's been living in a boxcar for six weeks with the door rolled
// three-quarters shut, watching the yard fill with runners. Out on the
// siding there's a track speeder, a little motor car the section crew used,
// and a flatcar of tinned food that was going to a supermarket chain.
//
// Clear the yard (runners, fast, in the open between the cars); throw the
// switch so the speeder can reach the flatcar; sit in the boxcar with the
// stove going; then ride the speeder out pushing the flatcar while they
// chase you down the line; and choose where the food goes.
//
// Real railroad things, to size: boxcars about 15 m long, 3 m wide and
// 4.6 m tall on two trucks; standard-gauge track (1.435 m between the rails)
// on ties and ballast; a hand-thrown switch stand with its target; a
// section crew's motor car.

import * as THREE from "three";
import { player, sfx, toast } from "../ctx";
import { choose } from "../choice";
import type { Person } from "../people";
import type { Line } from "../script";
import { shootNearest, Tale } from "../storykit";

const PIA = { name: "Pia", pitch: 1.04, rate: 1.1 };
const P = (t: string): Line => ["INES", t, PIA];
const R = (t: string): Line => ["RHEA", t];
const Y = (t: string): Line => ["YOU", t];

const GAUGE = 1.435;
const TRACKS = [-6, 0, 6]; // x of each track, running along z
const SIDING = 12;
const LINE_END = -80; // how far the run goes down the main line
const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

class Railyard extends Tale {
  readonly id = "railyard";
  readonly title = "The Railyard";
  readonly site = "railyard" as const;
  pia!: Person;
  private speeder = new THREE.Group();
  private flat = new THREE.Group();
  private target!: THREE.Group;
  private door!: THREE.Mesh;
  private ride = 0; // 0..1 down the line
  private shotT = 3;

  yard = this.fight({
    name: "The yard",
    center: () => this.L(0, 0, 0),
    retry: () => this.L(-14, 0, 20),
    leash: 70,
    waves: [
      { kinds: ["runner", "runner", "runner"], ring: [10, 18], rise: false, say: [R("Runners. Between the cars. Watch the gaps.")] },
      { kinds: ["runner", "runner", "hollow", "runner"], ring: [12, 20], rise: false, delay: 1.5 },
      { kinds: ["brute", "runner", "runner"], ring: [14, 20], rise: false, delay: 1.5, say: [P("(from the boxcar) The big one sleeps under the coal hopper! You woke it!")] },
    ],
  });

  run = this.fight({
    name: "Down the line",
    center: () => this.speederPos(),
    retry: () => this.speederPos().add(new THREE.Vector3(3, 0, 0)),
    leash: 40,
    hold: 70,
    protect: { name: "The speeder", pos: () => this.speederPos(), hp: 200 },
    waves: [
      { kinds: ["runner", "runner", "runner"], at: () => this.chasers(3), delay: 1, say: [P("Go go go! Don't look back! I said don't look back!")] },
      { kinds: ["runner", "runner", "hollow", "runner"], at: () => this.chasers(4), delay: 12 },
      { kinds: ["brute", "runner", "runner"], at: () => this.chasers(3), delay: 14, say: [R("Coming up the embankment! Both sides!")] },
      { kinds: ["runner", "runner", "runner", "runner"], at: () => this.chasers(4), delay: 14, say: [P("Grade's going downhill. Hold on to something.")] },
      { kinds: ["runner", "runner", "shaman"], at: () => this.chasers(3), delay: 12 },
    ],
  });

  /** the speeder, in world space */
  private speederPos() {
    return this.speeder.position.clone().add(this.C);
  }

  /** runners spawn behind and to the sides of the moving speeder */
  private chasers(n: number) {
    const p = this.speeder.position;
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) out.push(this.L(p.x + (i % 2 ? 7 : -7) + (i - n / 2), 0, p.z + 14 + i * 2));
    return out;
  }

  constructor() {
    super();
    this.zones = [
      {
        at: () => this.L(0, 0, 0),
        r: 56,
        when: () => this.step === "",
        run: async () => {
          this.step = "yard";
          toast("Story · The Railyard", 3600);
          await this.talk([
            R("A railyard. Boxcars, a hopper, a train that never left. And that boxcar's door is open a crack. There's an eye in it."),
            P("Don't come any closer! ...Unless you're going to do something about the runners. Then come closer."),
          ]);
          void this.clearYard();
        },
      },
    ];
    this.beats = [
      {
        at: () => this.L(0, 1, 8),
        r: 4,
        label: "Clear the yard",
        when: () => this.step === "yard" && this.yard.state === "idle",
        run: () => void this.clearYard(),
      },
      {
        at: () => this.L(TRACKS[2] + 2, 1, -12),
        r: 2.2,
        label: "Throw the switch to the siding",
        when: () => this.step === "switch",
        run: async () => {
          this.target.rotation.y = Math.PI / 2;
          sfx.hit(true);
          await this.talk([P("Lever down, all the way, then latch it. Target turns: red means it's lined for the siding. Good. Now the speeder can get to the flatcar.")]);
          this.step = "rest";
          this.place();
        },
      },
      {
        at: () => this.L(TRACKS[0] + 2.2, 1.4, 4),
        r: 2.4,
        label: "Sit in the boxcar with Pia",
        when: () => this.step === "rest",
        run: () => void this.stove(),
      },
      {
        at: () => this.speederPos().add(new THREE.Vector3(0, 1, 0)),
        r: 2.6,
        label: "Ride the speeder out",
        when: () => this.step === "ride" && this.run.state === "idle",
        run: () => void this.rideOut(),
      },
      {
        at: () => this.speederPos().add(new THREE.Vector3(1.5, 1, 0)),
        r: 2.6,
        label: "Talk to Pia about the food",
        when: () => this.step === "choose",
        run: () => void this.decide(),
      },
    ];
  }

  private async clearYard() {
    if (this.yard.state === "on") return;
    const won = await this.yard.run();
    if (!won) return;
    this.step = "switch";
    this.door.position.x += 1.6;
    this.place();
    await this.talk([
      P("(rolling the door open) Pia Okonjo. Conductor, Harlow local. Six weeks in that car. You're the first person who wasn't running."),
      P("There's a flatcar on the siding, forty tons of tinned food going to a supermarket that doesn't exist. And a section speeder that still runs. I can get it down the line to you."),
      P("But the switch is lined wrong, and I haven't been out of this car since the runners came. Throw it. Number four switch, by the hopper."),
    ]);
  }

  private async stove() {
    this.pia.setBase("sitTalk", 0.6, 0.4);
    await this.rest(this.L(TRACKS[0] + 0.8, 1.25, 3.4), this.L(TRACKS[0] - 1, 1.25, 4), [
      P("Coffee, and peaches from the flatcar. I went out once. Once. For peaches."),
      P("Twenty-two years on the railroad. My mother worked the same line. You know what I miss? The radio. Dispatch calling the trains. 'Harlow local, you're good to Milepost 40.' Every hour, all night."),
      P("When it happened, Dispatch kept calling. All the trains on the district, one by one. Nobody answered. She kept going down the list. For two hours."),
      R("She was trying to find someone."),
      P("She found me. I answered. She cried. Then the radio went dead and I've been talking to myself in a boxcar ever since."),
      P("...Speeder's fuelled. Once it starts, every runner in the yard hears it. And they're fast. Faster than us, uphill. Downhill we've got a chance."),
    ]);
    this.step = "ride";
    this.place();
  }

  private async rideOut() {
    if (this.run.state === "on") return;
    this.ride = 0.0001;
    toast("Stand on the speeder to ride. Step off to fight; don't fall behind.", 3600);
    const won = await this.run.run();
    if (!won) {
      this.ride = 0;
      this.speeder.position.set(SIDING, this.G(SIDING, 0) + 0.3, 0);
      this.flat.position.set(SIDING, this.G(SIDING, -6) + 0.3, -6);
      return;
    }
    this.ride = 1;
    this.step = "choose";
    this.place();
    await this.talk([P("...We lost them on the grade. We lost them! Oh, I'm going to be sick. I'm going to be so sick.")]);
  }

  private async decide() {
    await this.talk([
      P("The line goes two ways from here. West to your valley: forty tons of food, enough for the winter. Everybody eats."),
      P("Or the trestle over Harlow Creek. If I run the flatcar out onto it and fire it, the trestle comes down. Every horde that comes from the east comes over that bridge. They'd have to go round. Forty miles round."),
      R("Food for the winter, or a wall forty miles long."),
    ]);
    this.busy = true;
    const pick = await choose("The flatcar", "West to the valley: forty tons of food for the winter", "Burn the trestle: cut the east off, forty miles round");
    this.busy = false;
    this.setFlag("flatcar", pick === 0 ? "food" : "trestle");
    if (pick === 0) {
      await this.talk([P("West it is. 'Harlow local, you're good to the valley.' ...I always wanted to say that."), Y("Say it on the radio when we get there.")]);
    } else {
      toast("Far down the line, the trestle burns, and then falls into the creek.", 4200);
      await this.talk([P("There she goes. Hundred years old, that trestle. My mother's train went over it every day."), R("The east can go the long way round now. Thank you, Pia."), P("Don't thank me. Feed me. We burned the peaches.")]);
    }
    await this.complete("railyard", [R("Dispatch went down the list for two hours. One person answered.")]);
  }

  protected place() {
    if (!this.pia) return;
    const s = this.step;
    const inCar = s === "" || s === "yard" || s === "rest";
    this.pia.root.position.set(inCar ? TRACKS[0] + 0.8 : TRACKS[2] + 2.4, inCar ? this.G(TRACKS[0], 4) + 1.25 : this.G(TRACKS[2], -10), inCar ? 3.4 : -10);
    this.pia.root.rotation.y = inCar ? -Math.PI / 2 : 0;
    this.pia.setBase(inCar && s === "rest" ? "sitTalk" : "idle", 0.6, 0.4);
    if (s === "ride" || s === "choose" || this.done) {
      this.pia.root.position.copy(this.speeder.position).add(new THREE.Vector3(0.3, 0.5, 0.4));
      this.pia.setBase("sit", 0.6, 0.4);
    }
  }

  protected tick(dt: number) {
    // the run: the speeder pushes the flatcar down the main line, the player rides with them
    if (this.run.state === "on" && this.ride > 0 && this.ride < 1) {
      this.ride = Math.min(0.999, this.ride + dt / 70);
      const z = THREE.MathUtils.lerp(0, LINE_END, this.ride);
      const x = this.ride < 0.12 ? THREE.MathUtils.lerp(SIDING, TRACKS[2], this.ride / 0.12) : TRACKS[2];
      const was = this.speeder.position.clone();
      this.speeder.position.set(x, this.G(x, z) + 0.3, z);
      // riding the speeder, it carries you; step off to fight, jump back on
      const sp = this.speederPos();
      if (Math.hypot(player.pos.x - sp.x, player.pos.z - sp.z) < 2.4) player.pos.add(this.speeder.position.clone().sub(was).setY(0));
      this.flat.position.set(x, this.G(x, z - 6) + 0.3, z - 6);
      this.pia.root.position.copy(this.speeder.position).add(new THREE.Vector3(0.3, 0.5, 0.4));
      // Pia's revolver, over her shoulder at whatever's closest
      this.shotT -= dt;
      if (this.shotT <= 0) {
        this.shotT = 5 + Math.random() * 3;
        shootNearest(this.speederPos().add(new THREE.Vector3(0, 1.6, 0)), player.pos, 16, 3);
      }
    }
  }

  protected build() {
    const steel = std(0x5a4a40, { metalness: 0.6, roughness: 0.6 });
    const tie = std(0x4a3a2a, { roughness: 1 });
    const ballast = std(0x6a6662, { roughness: 1 });
    // track: ballast, ties every 0.5 m, two rails at standard gauge; the yard tracks, the siding, the main line out
    const lay = (x0: number, z0: number, x1: number, z1: number) => {
      const a = new THREE.Vector3(x0, this.G(x0, z0), z0);
      const b = new THREE.Vector3(x1, this.G(x1, z1), z1);
      const len = a.distanceTo(b);
      const dir = b.clone().sub(a).normalize();
      const side = new THREE.Vector3(-dir.z, 0, dir.x);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const bed = this.box(3.2, 0.25, len, ballast, mid.x, mid.y - 0.05, mid.z, Math.atan2(dir.x, dir.z), false);
      bed.receiveShadow = true;
      const ties = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.18, 0.23), tie, Math.floor(len / 0.5));
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dir.x, dir.z));
      for (let i = 0; i < ties.count; i++) {
        const p = a.clone().addScaledVector(dir, i * 0.5);
        p.y = this.G(p.x, p.z) + 0.2;
        ties.setMatrixAt(i, m.compose(p, q, new THREE.Vector3(1, 1, 1)));
      }
      ties.receiveShadow = true;
      this.root.add(ties);
      for (const s of [-1, 1]) {
        const o = side.clone().multiplyScalar((s * GAUGE) / 2);
        this.beam(a.clone().add(o).setY(a.y + 0.36), b.clone().add(o).setY(b.y + 0.36), 0.07, steel);
      }
    };
    for (const x of TRACKS) lay(x, 40, x, -30);
    lay(TRACKS[2], -30, TRACKS[2], LINE_END - 10);
    lay(SIDING, 20, SIDING, -6);
    lay(SIDING, -6, TRACKS[2], -14);
    // boxcars on the yard tracks; Pia's car with a sliding door and a stove pipe
    const colors = [0x6a2a1a, 0x3a4a5a, 0x7a5a2a, 0x5a2a2a];
    let k = 0;
    for (const [x, z] of [[TRACKS[0], 4], [TRACKS[0], 22], [TRACKS[1], 12], [TRACKS[1], -6], [TRACKS[2], 26]] as const) {
      const body = this.box(3.05, 3.6, 15.2, std(colors[k++ % 4], { roughness: 0.75, metalness: 0.3 }), x, this.G(x, z) + 1.0, z);
      body.castShadow = true;
      for (const s of [-1, 1]) this.box(2.4, 0.7, 2.4, steel, x, this.G(x, z) + 0.3, z + s * 5.6, 0, false);
      for (let r = -7; r <= 7; r += 1.0) this.box(3.1, 0.04, 0.06, steel, x, this.G(x, z) + 4.55, z + r, 0, false);
    }
    this.door = this.box(0.08, 3.0, 3.0, std(0x5a2a1a, { metalness: 0.3 }), TRACKS[0] + 1.56, this.G(TRACKS[0], 4) + 1.2, 4.4, 0, false);
    this.beam(new THREE.Vector3(TRACKS[0] - 0.6, this.G(TRACKS[0], 4) + 4.6, 2), new THREE.Vector3(TRACKS[0] - 0.6, this.G(TRACKS[0], 4) + 5.4, 2), 0.08, std(0x2a2a2a));
    const stove = new THREE.PointLight(0xff8a3a, 0.8, 6, 1.6);
    stove.position.set(TRACKS[0], this.G(TRACKS[0], 4) + 1.8, 3);
    this.root.add(stove);
    // the coal hopper over the middle track
    for (const s of [-1, 1]) this.beam(new THREE.Vector3(TRACKS[1] + s * 2, this.G(0, -16), -16), new THREE.Vector3(TRACKS[1] + s * 2, this.G(0, -16) + 7, -16), 0.3, std(0x3a3a3a, { metalness: 0.5 }));
    const hop = new THREE.Mesh(new THREE.CylinderGeometry(3, 1.2, 4, 4), std(0x2a2a2a, { metalness: 0.4, roughness: 0.8 }));
    hop.rotation.y = Math.PI / 4;
    hop.position.set(TRACKS[1], this.G(0, -16) + 7, -16);
    this.root.add(hop);
    // the switch stand and its target
    this.beam(new THREE.Vector3(TRACKS[2] + 2, this.G(TRACKS[2] + 2, -12), -12), new THREE.Vector3(TRACKS[2] + 2, this.G(TRACKS[2] + 2, -12) + 1.3, -12), 0.06, std(0x3a3a3a));
    this.target = new THREE.Group();
    this.target.position.set(TRACKS[2] + 2, this.G(TRACKS[2] + 2, -12) + 1.4, -12);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), std(0x2a8a3a, { side: THREE.DoubleSide }));
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), std(0xc02a1a, { side: THREE.DoubleSide }));
    back.rotation.y = Math.PI / 2;
    this.target.add(disc, back);
    this.root.add(this.target);
    // the speeder: a section motor car with an enclosed cab, after the Fairmont A4-D / MT14-M
    // (about 2.8 m long, 1.63 m wide, 1.5 m to the top of the body; 16-inch flanged wheels).
    // Front is -z, the way it runs. Group origin sits 0.3 m above the ballast.
    const yellow = std(0xd29a1e, { metalness: 0.25, roughness: 0.55 });
    const black = std(0x1c1c1c, { metalness: 0.4, roughness: 0.6 });
    const glassM = new THREE.MeshStandardMaterial({ color: 0x2e3c42, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.45 });
    const L = 2.8, W = 1.63, deckY = 0.24, sill = 0.92, eave = 1.66;
    const put = (m: THREE.Mesh, x: number, y: number, z: number) => { m.position.set(x, y, z); m.castShadow = true; this.speeder.add(m); return m; };
    const bx = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => put(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), x, y, z);
    // frame rails and the deck plate
    for (const sx of [-1, 1]) bx(0.08, 0.14, L, black, sx * (W / 2 - 0.12), deckY - 0.1, 0);
    bx(W, 0.05, L, yellow, 0, deckY, 0);
    // lower body: panels up to the window sill on all four sides
    for (const sx of [-1, 1]) bx(0.04, sill - deckY, L - 0.6, yellow, sx * (W / 2 - 0.02), (sill + deckY) / 2, 0.15);
    for (const sz of [-1, 1]) bx(W, sill - deckY, 0.04, yellow, 0, (sill + deckY) / 2, sz * (L / 2 - 0.3) + 0.15);
    // the cab: corner and door pillars, glass between them, a roof that overhangs
    const zf = -(L / 2 - 0.3) + 0.15, zr = L / 2 - 0.3 + 0.15;
    for (const sx of [-1, 1]) for (const z of [zf, (zf + zr) / 2, zr]) bx(0.06, eave - sill, 0.06, yellow, sx * (W / 2 - 0.03), (eave + sill) / 2, z);
    for (const sx of [-1, 1]) bx(0.02, eave - sill - 0.08, zr - zf - 0.1, glassM, sx * (W / 2 - 0.03), (eave + sill) / 2, (zf + zr) / 2);
    for (const z of [zf, zr]) bx(W - 0.1, eave - sill - 0.08, 0.02, glassM, 0, (eave + sill) / 2, z);
    bx(W + 0.12, 0.06, zr - zf + 0.24, yellow, 0, eave + 0.03, (zf + zr) / 2);
    // inside: the bench seat across the car, and the engine box under the rear of it
    bx(W - 0.2, 0.1, 0.45, std(0x3a2e26, { roughness: 0.9 }), 0, 0.5, 0.35);
    bx(W - 0.2, 0.45, 0.08, std(0x3a2e26, { roughness: 0.9 }), 0, 0.75, 0.6);
    bx(W - 0.3, 0.22, 0.5, black, 0, deckY + 0.13, 0.95);
    // open ends: bumper beams, the lift handles the crew used to set it off the rails, a step
    for (const sz of [-1, 1]) {
      bx(W + 0.06, 0.12, 0.1, black, 0, deckY - 0.06, sz * (L / 2));
      for (const sx of [-1, 1]) bx(0.04, 0.04, 0.32, black, sx * 0.55, deckY + 0.06, sz * (L / 2 + 0.14));
      // headlamps: a small sealed beam each end, lit
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 12), new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: 0xffdf9a, emissiveIntensity: 2.2 }));
      lamp.rotation.x = Math.PI / 2;
      put(lamp, 0, eave - 0.12, sz * (L / 2 - 0.3) + 0.15 + sz * 0.05);
    }
    // wheels: 16 in (0.41 m) treads with a wider flange on the inside, on standard gauge
    for (const z of [-0.85, 0.85]) for (const sx of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.1, 16), steel);
      w.rotation.z = Math.PI / 2;
      put(w, (sx * GAUGE) / 2, 0.055, z);
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.025, 16), steel);
      fl.rotation.z = Math.PI / 2;
      put(fl, (sx * GAUGE) / 2 - sx * 0.06, 0.055, z);
    }
    this.speeder.position.set(SIDING, this.G(SIDING, 0) + 0.3, 0);
    this.root.add(this.speeder);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.3, 9), steel);
    deck.position.y = 0.9;
    this.flat.add(deck);
    for (let i = 0; i < 6; i++) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.0, 1.2), std(0x8a6a44, { roughness: 0.95 }));
      crate.position.set(i % 2 ? 0.7 : -0.7, 1.55, -3 + Math.floor(i / 2) * 3);
      this.flat.add(crate);
    }
    this.flat.position.set(SIDING, this.G(SIDING, -6) + 0.3, -6);
    this.root.add(this.flat);

    // Pia: forties, a railroad hi-vis vest over a hoodie, a cap, a revolver on her belt
    this.pia = this.person({ sex: "f", skin: 3, hair: "buns", hairColor: 0x1a1410, top: 0x3a3a4a, sleeves: true, pants: 0x2a3a5a, boots: true, shoes: 0x2a2a20, jacket: 0xe8a020, height: 0.97, width: 0.98 }, TRACKS[0] + 0.8, 3.4, -Math.PI / 2);
  }
}

export const railyard = new Railyard();
