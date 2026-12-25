// The ambulance, running again. It came down off the road on the night of the
// crash with a flat battery, the front left wheel snapped on its hub and a
// dry tank. Everything it needs was left on the Evacuation Road: the news
// van's battery, a wheel off a car in the jam, a jerry can at the checkpoint.
// Fit them and it's yours to drive: light, forgiving handling that follows
// the ground, a chase camera, headlights, and the Hollow off the bumper.
//
// Progress lives in save.flags: ambQuest, ambBattery, ambWheel, ambFuel,
// ambFixed, and ambAt ("x,z,yaw") where you last parked it.

import * as THREE from "three";
import { ambLocal, ambWorld, bounds, enemies, highway, input, outer, persist, player, say, setVehicleExit, sfx, state, toast, voice, world, type Interact } from "./ctx";
import { CHECKPOINT_X, VAN_X, VAN_Z } from "./highway";
import { HW_Z } from "./open";
import { save } from "./save";
import * as S from "./script";
import { pushOut, solidTop } from "./solids";
import { heightAt } from "./world";

const fl = () => save.flags;
const available = () => state.mode === "story" && state.exited && !!fl().settlementFound;
const parts = () => ["ambBattery", "ambWheel", "ambFuel"].filter((k) => fl()[k]).length;

// the ambulance's own frame: front is -z, axles at -4.25 and +1.85, track 2.6
const AX_F = -4.25;
const AX_R = 1.85;
const TRACK = 1.3;
const WHEEL_R = 0.4;
const MAX_F = 19;
const MAX_B = 6;

/** where things are */
const ground = (x: number, z: number) => new THREE.Vector3(x, heightAt(x, z), z);
const BONNET = () => {
  const w = ambWorld(0, -6.1);
  return ground(w.x, w.z);
};
const DOOR = () => {
  const w = ambWorld(-2.15, -2.2);
  return ground(w.x, w.z);
};
const BATTERY = ground(VAN_X - 3.5, VAN_Z);
const FUEL = ground(CHECKPOINT_X - 4.4, HW_Z - 13.6);
/** the jam car nearest the service track: its front wheel, on the shoulder side */
let wheelSpot: THREE.Vector3 | null = null;
const WHEEL = () => {
  if (wheelSpot) return wheelSpot;
  let best = highway.cars[0];
  let bd = Infinity;
  for (const c of highway.cars) {
    if (c.z > HW_Z - 4) continue; // westbound, the outer lane
    const d = Math.hypot(c.x - 64, c.z - (HW_Z - 5.75));
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  wheelSpot = ground(best.x - 1.4, best.z - 1.6);
  return wheelSpot;
};

let busy = false;
async function talk(lines: S.Line[]) {
  busy = true;
  voice.interrupt();
  await say(lines);
  busy = false;
}

// ------------------------------------------------------------------ props
let can: THREE.Group | null = null;
let headlight: THREE.SpotLight | null = null;
let lamps: THREE.MeshBasicMaterial | null = null;
function build() {
  // a jerry can by the tent, red, dented
  can = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0x8a1e18, roughness: 0.55, metalness: 0.3 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.46, 0.34), red);
  body.position.y = 0.23;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.22), red);
  handle.position.set(0, 0.49, -0.03);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.06, 8), new THREE.MeshStandardMaterial({ color: 0x2a2a2a }));
  spout.position.set(0, 0.48, 0.13);
  can.add(body, handle, spout);
  can.position.copy(FUEL);
  can.rotation.y = 0.6;
  world.scene.add(can);
  // the headlights: one spot for the pair (one light on a phone), and the lamps glowing
  headlight = new THREE.SpotLight(0xfff0d8, 0, 46, 0.5, 0.55, 1.4);
  headlight.position.set(0, 1.0, -6.2);
  headlight.target.position.set(0, 0.2, -20);
  world.ambulance.add(headlight, headlight.target);
  lamps = new THREE.MeshBasicMaterial({ color: 0x40403a });
  for (const s of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.CircleGeometry(0.11, 14), lamps);
    l.position.set(s * 0.82, 0.92, -6.14);
    l.rotation.y = Math.PI;
    world.ambulance.add(l);
  }
}

/** The front left wheel: snapped askew until it's replaced. */
function wheelsTrue(fixed: boolean) {
  for (const w of world.ambWheels) {
    w.rotation.order = "YXZ";
    if (w.userData.front && w.userData.side < 0) {
      w.rotation.y = fixed ? 0 : 0.32;
      w.rotation.z = fixed ? 0 : -0.08;
    }
  }
}

// ------------------------------------------------------------------ engine
let engine: { osc: OscillatorNode; osc2: OscillatorNode; gain: GainNode; filt: BiquadFilterNode } | null = null;
function engineOn() {
  const ctx = sfx.ctx;
  if (!ctx || !sfx.master || engine) return;
  const osc = ctx.createOscillator();
  osc.type = "sawtooth";
  const osc2 = ctx.createOscillator();
  osc2.type = "square";
  const filt = ctx.createBiquadFilter();
  filt.type = "lowpass";
  filt.frequency.value = 320;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  osc.connect(filt);
  osc2.connect(filt);
  filt.connect(gain).connect(sfx.master);
  osc.start();
  osc2.start();
  gain.gain.setTargetAtTime(0.05, ctx.currentTime, 0.3);
  engine = { osc, osc2, gain, filt };
}
function engineOff() {
  if (!engine || !sfx.ctx) return;
  const e = engine;
  e.gain.gain.setTargetAtTime(0, sfx.ctx.currentTime, 0.25);
  window.setTimeout(() => {
    e.osc.stop();
    e.osc2.stop();
    e.gain.disconnect();
  }, 1200);
  engine = null;
}

// ------------------------------------------------------------------ driving
const car = { v: 0, steer: 0, spin: 0, hitCd: 0, bumpCd: 0, lookT: 0 };
let driving = false;
let firstPersonWas = false;
let placed = false;

function lerpAngle(a: number, b: number, k: number) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * k;
}

/** What the wheels stand on: the ground, or a solid (a deck, a road bed). */
function under(x: number, z: number, y: number) {
  return Math.max(heightAt(x, z), solidTop(x, z, y + 0.8));
}

const _q = new THREE.Vector3();
/** How far into things the hull would be at (x, z) facing yaw: solids, trees,
 *  the valley's colliders. A move is refused only if it goes in deeper, so
 *  it can always back out of whatever it was left parked against. */
function penetration(x: number, z: number, yaw: number, y: number) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  let pen = 0;
  for (const lz of [-5.2, -2.6, 0, 2.6]) {
    const px = x + lz * s;
    const pz = z + lz * c;
    _q.set(px, y, pz);
    pushOut(_q, 1.2, y + 0.3);
    pen += Math.abs(_q.x - px) + Math.abs(_q.z - pz);
    for (const col of world.colliders) {
      if (col.h !== undefined && col.h < 0.7) continue;
      // inside where it lay since the crash: nothing there was ever reachable
      if (Math.abs(col.x) < 1.4 && col.z > -5.4 && col.z < 3.3) continue;
      const d = Math.hypot(px - col.x, pz - col.z);
      if (d < col.r + 1.2) pen += col.r + 1.2 - d;
    }
    for (const col of outer.near) {
      const d = Math.hypot(px - col.x, pz - col.z);
      if (d < col.r + 1.2) pen += col.r + 1.2 - d;
    }
  }
  return pen;
}

function enter() {
  driving = true;
  player.inVehicle = true;
  player.frozen = true;
  firstPersonWas = player.firstPerson;
  player.firstPerson = false;
  player.yaw = world.ambulance.rotation.y + Math.PI;
  const i = world.cameraBlockers.indexOf(world.ambulance);
  if (i >= 0) world.cameraBlockers.splice(i, 1);
  car.v = 0;
  world.doorsTarget = 0; // the back doors swing shut as you pull away
  engineOn();
  sfx.click();
  toast(input.touch ? "Stick to drive · tap the prompt to get out" : "W/S drive · A/D steer · E get out", 4200);
}

function exit(force = false) {
  if (!force && Math.abs(car.v) > 2.5) return;
  car.v = 0;
  driving = false;
  player.inVehicle = false;
  player.frozen = false;
  player.firstPerson = firstPersonWas;
  player.camExtra = 0;
  if (!world.cameraBlockers.includes(world.ambulance)) world.cameraBlockers.push(world.ambulance);
  const d = DOOR();
  d.y = bounds.groundAt(d.x, d.z);
  player.pos.copy(d);
  player.vy = 0;
  engineOff();
  if (headlight) headlight.intensity = 0;
  if (lamps) lamps.color.set(0x40403a);
  const a = world.ambulance;
  fl().ambAt = `${a.position.x.toFixed(2)},${a.position.z.toFixed(2)},${a.rotation.y.toFixed(3)}`;
  persist();
}

function place(x: number, z: number, yaw: number) {
  const a = world.ambulance;
  a.position.x = x;
  a.position.z = z;
  a.rotation.y = yaw;
  settle(0);
}

/** Sit the body on its four wheels: height, pitch and roll from the ground. */
function settle(dt: number) {
  const a = world.ambulance;
  const y0 = a.position.y;
  const at = (lx: number, lz: number) => {
    const w = ambWorld(lx, lz);
    return under(w.x, w.z, y0);
  };
  const fl_ = at(-TRACK, AX_F);
  const fr = at(TRACK, AX_F);
  const rl = at(-TRACK, AX_R);
  const rr = at(TRACK, AX_R);
  const front = (fl_ + fr) / 2;
  const rear = (rl + rr) / 2;
  const y = (front + rear) / 2;
  const pitch = Math.atan2(front - rear, AX_R - AX_F);
  const roll = Math.atan2((fl_ + rl) / 2 - (fr + rr) / 2, TRACK * 2);
  const k = dt ? Math.min(1, dt * 10) : 1;
  a.position.y += (y - a.position.y) * k;
  a.rotation.order = "YXZ";
  a.rotation.x += (pitch - a.rotation.x) * k;
  a.rotation.z += (roll - a.rotation.z) * k;
}

function drive(dt: number) {
  const a = world.ambulance;
  const fwd = (input.down("KeyW") || input.down("ArrowUp") ? 1 : 0) - (input.down("KeyS") || input.down("ArrowDown") ? 1 : 0) + input.moveY;
  const right = (input.down("KeyD") ? 1 : 0) - (input.down("KeyA") ? 1 : 0) + input.moveX;
  const t = THREE.MathUtils.clamp(fwd, -1, 1);
  const st = THREE.MathUtils.clamp(right, -1, 1);
  // throttle, brake, reverse
  if (t > 0.05) car.v += (car.v < -0.2 ? 16 : 8) * t * dt;
  else if (t < -0.05) car.v += (car.v > 0.2 ? -16 : -5) * -t * dt;
  else car.v -= Math.sign(car.v) * Math.min(Math.abs(car.v), 2.4 * dt);
  car.v -= car.v * 0.1 * dt;
  car.v = THREE.MathUtils.clamp(car.v, -MAX_B, MAX_F);
  // off the asphalt it drags
  const onRoad = Math.abs(a.position.z - HW_Z) < 9 || a.position.z > -260 ? 1 : 0;
  if (!onRoad && Math.abs(car.v) > 11) car.v -= Math.sign(car.v) * 3 * dt;
  // steering: quick at low speed, calmer fast
  car.steer += (st - car.steer) * Math.min(1, dt * 5);
  const sp = Math.abs(car.v);
  const rate = car.steer * (1.15 - Math.min(sp, 19) / 32) * Math.min(1, sp / 2.5);
  const yaw = a.rotation.y - rate * Math.sign(car.v || 1) * dt;
  // forward is -z in its own frame
  const nx = a.position.x - Math.sin(yaw) * car.v * dt;
  const nz = a.position.z - Math.cos(yaw) * car.v * dt;
  if (penetration(nx, nz, yaw, a.position.y) > penetration(a.position.x, a.position.z, a.rotation.y, a.position.y) + 0.01) {
    if (sp > 3 && car.bumpCd <= 0) {
      sfx.hit(true);
      player.shake = Math.min(0.5, sp * 0.03);
      car.bumpCd = 0.5;
    }
    car.v *= -0.25;
  } else {
    a.position.x = nx;
    a.position.z = nz;
    a.rotation.y = yaw;
  }
  // the world's edge
  const lim = 955;
  a.position.x = THREE.MathUtils.clamp(a.position.x, -lim, lim);
  a.position.z = THREE.MathUtils.clamp(a.position.z, 80 - lim, 80 + lim);
  settle(dt);
  // the wheels: spin with the road, the fronts turn with the steering
  car.spin -= (car.v * dt) / WHEEL_R;
  for (const w of world.ambWheels) {
    w.rotation.x = car.spin;
    if (w.userData.front) w.rotation.y = -car.steer * 0.5;
  }
  // the Hollow off the bumper
  car.hitCd -= dt;
  car.bumpCd -= dt;
  if (sp > 5 && car.hitCd <= 0) {
    const front = ambWorld(0, car.v > 0 ? -5.6 : 3.6);
    const from = new THREE.Vector3(front.x, a.position.y, front.z);
    const facing = a.rotation.y + (car.v > 0 ? Math.PI : 0);
    if (enemies.hit(from, facing, 2.6, 1.3, sp * 0.45, sp > 9) > 0) {
      car.hitCd = 0.35;
      car.v *= 0.8;
      player.shake = 0.3;
    }
  }
  // you, in the cab: the body rides along (hidden), the camera chases
  const seat = ambWorld(0, -1.0);
  player.pos.set(seat.x, a.position.y + 0.36, seat.z);
  player.vy = 0;
  player.invuln = Math.max(player.invuln, sp > 3 ? 0.2 : 0);
  player.camExtra += (3.6 + sp * 0.12 - player.camExtra) * Math.min(1, dt * 2);
  if (input.mdx !== 0) car.lookT = 1.2;
  car.lookT -= dt;
  if (car.lookT <= 0 && sp > 1) player.yaw = lerpAngle(player.yaw, a.rotation.y + Math.PI * (car.v >= 0 ? 1 : 0), Math.min(1, dt * 2.2));
  player.pitch += (0.2 - player.pitch) * Math.min(1, dt * 1.5);
  // the engine note
  if (engine && sfx.ctx) {
    const now = sfx.ctx.currentTime;
    engine.osc.frequency.setTargetAtTime(38 + sp * 3.4, now, 0.1);
    engine.osc2.frequency.setTargetAtTime(19 + sp * 1.7, now, 0.1);
    engine.filt.frequency.setTargetAtTime(260 + sp * 30 + Math.max(0, t) * 220, now, 0.1);
  }
  if (headlight) headlight.intensity = 60;
  if (lamps) lamps.color.set(0xfff4dc);
}

// ------------------------------------------------------------------ interacts
let list: Interact[] | null = null;
const exitInteract: Interact = {
  pos: () => player.pos,
  r: 99,
  label: () => (Math.abs(car.v) > 2.5 ? "Slow down to get out" : "Get out"),
  when: () => driving,
  run: () => exit(),
};

export const drive_ = {
  interacts(): Interact[] {
    if (list) return list;
    const part = (key: string, label: string, pos: () => THREE.Vector3, lines: S.Line[], after?: () => void): Interact => ({
      pos,
      r: 2.4,
      label,
      when: () => available() && !busy && !!fl().ambQuest && !fl()[key],
      run: async () => {
        fl()[key] = true;
        persist();
        sfx.click();
        after?.();
        await talk(lines);
        toast(parts() === 3 ? "Everything it needs. Take it back to the ambulance." : `Ambulance parts: ${parts()} of 3`, 3600);
      },
    });
    list = [
      {
        pos: BONNET,
        r: 2.6,
        label: "Look under the bonnet",
        when: () => available() && !busy && !fl().ambQuest && !driving,
        run: async () => {
          fl().ambQuest = true;
          persist();
          sfx.click();
          await talk(S.AMB_LOOK);
          toast("Side story: Fix the ambulance. A battery, a wheel and fuel, from the Evacuation Road.", 5200);
        },
      },
      part("ambBattery", "Take the van's battery", () => BATTERY, S.AMB_BATTERY),
      part("ambWheel", "Take a wheel off the car", WHEEL, S.AMB_WHEEL),
      part("ambFuel", "Take the jerry can", () => FUEL, S.AMB_FUEL, () => can && (can.visible = false)),
      {
        pos: BONNET,
        r: 2.6,
        label: "Fit the parts",
        when: () => available() && !busy && parts() === 3 && !fl().ambFixed,
        run: async () => {
          fl().ambFixed = true;
          persist();
          wheelsTrue(true);
          sfx.click();
          await talk(S.AMB_FIXED);
          toast("Side story complete: Fix the ambulance. You can drive it now.", 4600);
        },
      },
      {
        pos: DOOR,
        r: 2.2,
        label: "Drive",
        when: () => available() && !busy && !!fl().ambFixed && !driving,
        run: () => enter(),
      },
    ];
    return list;
  },

  update(dt: number) {
    if (!can) build();
    if (can) can.visible = !fl().ambFuel && Math.abs(player.pos.z - HW_Z) < 200;
    // the prologue (or a replay of it) needs it where it fell, as it fell
    if (!state.exited) {
      if (driving) exit(true);
      const a = world.ambulance;
      if (a.position.x !== 0 || a.position.z !== 0 || a.rotation.y !== 0) {
        a.position.set(0, 0, 0);
        a.rotation.set(0, 0, 0);
        wheelsTrue(false);
      }
      placed = false;
      return;
    }
    if (!placed) {
      placed = true;
      wheelsTrue(!!fl().ambFixed);
      const at = String(fl().ambAt ?? "");
      const [x, z, yaw] = at.split(",").map(Number);
      if (at && Number.isFinite(x) && Number.isFinite(z) && Number.isFinite(yaw)) place(x, z, yaw);
    }
    setVehicleExit(driving ? exitInteract : null);
    if (driving) {
      if (state.dead || state.mode !== "story") exit(true);
      else drive(dt);
    }
  },
  get driving() {
    return driving;
  },
  /** for tests */
  _car: car,
  _local: ambLocal,
  _pen: () => penetration(world.ambulance.position.x, world.ambulance.position.z, world.ambulance.rotation.y, world.ambulance.position.y),
};
