// Things you make in the case and use in the world, beside the rattle:
//
//   Snare     Scrap + Food       a wire noose staked down with a bait tin.
//                                Set at your feet; the first thing that walks
//                                into it is held fast for a few seconds and
//                                cut. A Brute tears it out of the ground.
//   Firebomb  Fuel + Batteries   a fuel tin with a battery spark taped to the
//                                cap. Thrown, it bursts into a pool of fire
//                                that burns whatever stands in it and lights
//                                the dark; the Thing won't cross it.
//   Smoke tin Food + Fuel        wax paper and a fuel tab, damped down so it
//                                chokes instead of burning. Thrown, it rolls
//                                out a thick cloud: anything hunting you
//                                near it loses you.
//
// The quick tool (G, L3 on a pad, the tin button on a phone) uses the last
// kind you made or used without opening the case.

import * as THREE from "three";
import { enemies, fx, player, sfx, toast, world } from "./ctx";
import { heightAt } from "./world";
import { Q_LOW } from "./quality";

export type ToolKind = "snare" | "firebomb" | "smoke";

type Step = (dt: number) => boolean;
const live: Step[] = [];

const mat = (c: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...o });

/** A small arc from your hand to where it lands; `land` runs once on the ground. */
function lob(mesh: THREE.Object3D, speed: number, land: (at: THREE.Vector3) => void) {
  world.scene.add(mesh);
  const pos = player.pos.clone().setY(player.pos.y + 1.4);
  const vel = new THREE.Vector3(Math.sin(player.yaw), 0, Math.cos(player.yaw)).multiplyScalar(speed).setY(4.8);
  sfx.swing();
  live.push((dt) => {
    vel.y -= 14 * dt;
    pos.addScaledVector(vel, dt);
    mesh.rotation.x += dt * 12;
    const g = heightAt(pos.x, pos.z) + 0.06;
    if (pos.y <= g) {
      pos.y = g;
      world.scene.remove(mesh);
      land(pos.clone());
      return false;
    }
    mesh.position.copy(pos);
    return true;
  });
}

// ------------------------------------------------------------------ snare
function setSnare() {
  const at = player.pos.clone().add(new THREE.Vector3(Math.sin(player.yaw), 0, Math.cos(player.yaw)).multiplyScalar(1.2));
  at.y = heightAt(at.x, at.z);
  const g = new THREE.Group();
  const wire = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.008, 4, 24), mat(0x9a9890, { metalness: 0.7, roughness: 0.4 }));
  wire.rotation.x = Math.PI / 2;
  wire.position.y = 0.03;
  const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.01, 0.3, 5), mat(0x4a3a2a));
  stake.position.set(0.38, 0.1, 0);
  const tin = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 8), mat(0x7a6a50, { metalness: 0.6 }));
  tin.position.y = 0.035;
  g.add(wire, stake, tin);
  g.position.copy(at);
  world.scene.add(g);
  sfx.pickup();
  toast("Snare set.", 1400);
  let life = 240;
  let held: (typeof enemies.list)[number] | null = null;
  let holdT = 0;
  live.push((dt) => {
    life -= dt;
    if (held) {
      holdT -= dt;
      // it thrashes against the wire
      held.stunT = Math.max(held.stunT, 0.1);
      held.pos.x += (at.x - held.pos.x) * Math.min(1, dt * 6);
      held.pos.z += (at.z - held.pos.z) * Math.min(1, dt * 6);
      if (Math.random() < dt * 4) sfx.from(at, () => sfx.tin(0.5));
      if (holdT <= 0 || !held.alive) life = 0;
    } else {
      for (const e of enemies.list) {
        if (!e.alive || e.kind === "warden" || e.state === "spawn") continue;
        if (Math.hypot(e.pos.x - at.x, e.pos.z - at.z) > 0.9) continue;
        sfx.from(at, () => sfx.hit(true));
        fx.sparks(at.clone().setY(at.y + 0.3), 6, 3);
        enemies.shot(e, 0.9, at, { heavy: true });
        if (e.kind === "brute") {
          // it tears the stake out and keeps coming
          e.stunT = Math.max(e.stunT, 1.2);
          life = 0;
        } else {
          held = e;
          holdT = 4.5;
          e.stunT = 4.5;
        }
        break;
      }
    }
    wire.scale.setScalar(held ? 0.5 : 1);
    if (life > 0) return true;
    world.scene.remove(g);
    return false;
  });
}

// ------------------------------------------------------------------ firebomb
function throwFirebomb() {
  const tin = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 10), mat(0xa83a22, { metalness: 0.5, roughness: 0.5 }));
  tin.castShadow = true;
  lob(tin, 11, (at) => {
    sfx.from(at, () => sfx.hit(true));
    sfx.ignite?.();
    fx.sparks(at.clone().setY(at.y + 0.4), 24, 6);
    const R = 3.2;
    const g = new THREE.Group();
    g.position.copy(at);
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(R, 28),
      new THREE.MeshBasicMaterial({ color: 0xff7a30, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.05;
    g.add(pool);
    const flames: THREE.Mesh[] = [];
    const fmat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 0; i < (Q_LOW ? 6 : 12); i++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.22 + Math.random() * 0.2, 0.8 + Math.random() * 0.8, 6), fmat);
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * (R - 0.4);
      f.position.set(Math.cos(a) * r, 0.4, Math.sin(a) * r);
      g.add(f);
      flames.push(f);
    }
    const light = new THREE.PointLight(0xff7a30, 3, 16, 1.6);
    light.position.y = 1.2;
    g.add(light);
    world.scene.add(g);
    // the Thing keeps out of firelight
    const lightPos = at.clone();
    enemies.lights.push(lightPos);
    let life = 7;
    let tick = 0;
    live.push((dt) => {
      life -= dt;
      tick -= dt;
      const k = Math.min(1, life / 1.5);
      for (const [i, f] of flames.entries()) f.scale.set(k, k * (0.75 + 0.35 * Math.sin(life * 13 + i * 1.7)), k);
      light.intensity = 3 * k * (0.85 + Math.random() * 0.3);
      (pool.material as THREE.MeshBasicMaterial).opacity = 0.55 * k;
      if (tick <= 0) {
        tick = 0.5;
        for (const e of enemies.list) {
          if (!e.alive || Math.hypot(e.pos.x - at.x, e.pos.z - at.z) > R) continue;
          enemies.shot(e, e.kind === "warden" ? 0.25 : 0.7, at);
          fx.sparks(e.pos.clone().setY(e.pos.y + 0.8), 3, 2.5);
        }
      }
      if (life > 0) return true;
      world.scene.remove(g);
      const i = enemies.lights.indexOf(lightPos);
      if (i >= 0) enemies.lights.splice(i, 1);
      return false;
    });
  });
}

// ------------------------------------------------------------------ smoke
let smokeTex: THREE.Texture | null = null;
function puffTexture() {
  if (smokeTex) return smokeTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  const gr = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, "rgba(255,255,255,0.9)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  smokeTex = new THREE.CanvasTexture(c);
  return smokeTex;
}

function throwSmoke() {
  const tin = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 10), mat(0x5a5c58, { metalness: 0.5 }));
  lob(tin, 9, (at) => {
    sfx.from(at, () => sfx.tin(0.6));
    sfx.from(at, () => sfx.staticBurst(1.2, 0.08));
    const R = 5;
    const puffs: { s: THREE.Sprite; v: THREE.Vector3; base: number }[] = [];
    const n = Q_LOW ? 14 : 24;
    for (let i = 0; i < n; i++) {
      const m = new THREE.SpriteMaterial({ map: puffTexture(), color: 0x9a9c98, transparent: true, opacity: 0, depthWrite: false });
      const s = new THREE.Sprite(m);
      const base = 3.2 + Math.random() * 2.8;
      s.scale.setScalar(0.5);
      s.position.copy(at).setY(at.y + 0.3);
      world.scene.add(s);
      const a = Math.random() * Math.PI * 2;
      puffs.push({ s, v: new THREE.Vector3(Math.cos(a), 0.15 + Math.random() * 0.3, Math.sin(a)).multiplyScalar(0.8 + Math.random() * 1.6), base });
    }
    let life = 11;
    let t = 0;
    live.push((dt) => {
      life -= dt;
      t += dt;
      const grow = Math.min(1, t / 1.6);
      const fade = Math.min(1, life / 2);
      for (const p of puffs) {
        if (Math.hypot(p.s.position.x - at.x, p.s.position.z - at.z) < R - 1) p.s.position.addScaledVector(p.v, dt * (1 - grow * 0.8));
        p.s.position.y += dt * 0.12;
        p.s.scale.setScalar(p.base * grow);
        p.s.material.opacity = 0.78 * grow * fade;
      }
      // anything hunting you near the cloud, or anything hunting you while
      // you stand in it, loses you and has to start looking again
      if (grow > 0.5 && fade > 0.3) {
        const inside = Math.hypot(player.pos.x - at.x, player.pos.z - at.z) < R;
        for (const e of enemies.list) {
          if (!e.alive || e.kind === "warden" || e.kind === "brute") continue;
          if (Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z) < 2.2) continue; // too close to lose you
          if (e.unaware) {
            // already lost you: while you're in the smoke it can't find you again
            if (inside) e.suspicion = Math.min(e.suspicion, 0.3);
            continue;
          }
          const near = Math.hypot(e.pos.x - at.x, e.pos.z - at.z) < R + 1.5;
          if (!near && !inside) continue;
          e.unaware = true;
          e.suspicion = 0.2;
          e.home.copy(at); // it casts about round the cloud
        }
      }
      if (life > 0) return true;
      for (const p of puffs) {
        world.scene.remove(p.s);
        p.s.material.dispose();
      }
      return false;
    });
  });
}

/** Put a tool to use. Returns false if it can't be used right now. */
export function useTool(k: ToolKind) {
  if (k === "snare") setSnare();
  else if (k === "firebomb") throwFirebomb();
  else throwSmoke();
  return true;
}

/** Run every frame the world runs. */
export function toolsUpdate(dt: number) {
  for (let i = live.length - 1; i >= 0; i--) if (!live[i](dt)) live.splice(i, 1);
}
