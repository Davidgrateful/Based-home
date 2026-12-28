// The body's needs, kept honest and kept gentle: you get thirsty about twice
// as fast as you get hungry, as people do, and neither kills you. Going
// without makes your breath come back slower, which in this game is what
// gets you killed. What you carry has weight, and a heavy pack slows you.
//
// Also the two navigation aids: a compass strip (heading in degrees, the
// objective only when the marker itself would show) and a corner map
// (the field map's own survey, turned to the way you face).

import { $, cine, player, state, toast } from "./ctx";
import { supplies } from "./survival";
import { settings } from "./settings";
import { footingAt } from "./footing";
import { drawMini } from "./map";

/** kg each, from what they'd be: a food tin, a litre bottle, a 2 L fuel can,
 *  a fistful of scrap, a battery pack, a first-aid kit */
const KG = { food: 0.45, water: 1.0, fuel: 1.6, scrap: 0.9, batteries: 0.35 } as const;
const MED_KG = 0.7;
/** the axe, the clothes, the empty pack */
const BASE_KG = 3.4;
/** a load an untrained adult carries all day without slowing (about a fifth of body weight) */
export const COMFORT_KG = 14;

export class Needs {
  /** 100 sated, 0 starving */
  hunger = 85;
  thirst = 85;
  load = BASE_KG;
  private warned = { hunger: false, thirst: false };
  private compass!: HTMLCanvasElement;
  private mini!: HTMLCanvasElement;
  private bars!: HTMLElement;
  private hFill!: HTMLElement;
  private tFill!: HTMLElement;
  private loadEl!: HTMLElement;
  private miniT = 0;
  private miniReady = false;
  /** the objective, when the marker on screen shows it (main.ts sets it) */
  target: { x: number; z: number } | null = null;

  init() {
    this.compass = document.createElement("canvas");
    this.compass.id = "compass";
    this.compass.width = 360;
    this.compass.height = 44;
    $("hud").appendChild(this.compass);
    this.mini = document.createElement("canvas");
    this.mini.id = "minimap";
    this.mini.width = this.mini.height = 156;
    $("hud").appendChild(this.mini);
    this.bars = document.createElement("div");
    this.bars.id = "needs";
    this.bars.innerHTML = '<div class="bar food"><div></div></div><div class="bar drink"><div></div></div>';
    this.hFill = this.bars.querySelector(".food > div")!;
    this.tFill = this.bars.querySelector(".drink > div")!;
    const st = document.querySelector(".hud-vitals .bar.st");
    st?.after(this.bars);
    this.loadEl = document.createElement("span");
    this.loadEl.className = "inv-load";
    document.querySelector(".hud-vitals .inv")?.appendChild(this.loadEl);
  }

  /** what you're carrying, in kilograms */
  weigh() {
    let kg = BASE_KG + player.medkits * MED_KG;
    for (const k of Object.keys(KG) as (keyof typeof KG)[]) kg += (supplies[k] ?? 0) * KG[k];
    return kg;
  }

  /** Eat or drink: water from the bottle, or from the pond if you're standing in it. */
  consume() {
    const p = player.pos;
    const under = footingAt(p.x, p.z, p.y, null).kind;
    if ((under === "shallow" || under === "water") && this.thirst < 95) {
      this.thirst = Math.min(100, this.thirst + 40);
      toast("You drink from your hands. It tastes of iron and leaves.", 2200);
      return true;
    }
    const drink = this.thirst <= this.hunger;
    if (drink && supplies.water > 0) {
      supplies.water--;
      this.thirst = Math.min(100, this.thirst + 35);
      toast("You drink. Half the bottle, then make yourself stop.", 2000);
      return true;
    }
    if (supplies.food > 0 && this.hunger < 95) {
      supplies.food--;
      this.hunger = Math.min(100, this.hunger + 30);
      toast("You eat it cold, out of the tin.", 2000);
      return true;
    }
    if (supplies.water > 0 && this.thirst < 95) {
      supplies.water--;
      this.thirst = Math.min(100, this.thirst + 35);
      toast("You drink.", 1600);
      return true;
    }
    toast(supplies.food + supplies.water ? "You're not hungry or thirsty." : "Nothing to eat or drink.", 1800);
    return false;
  }

  update(dt: number, sprinting: boolean) {
    const playing = (state.mode === "story" || state.mode === "night") && state.exited && !cine.active && !state.paused && !state.dead;
    if (playing) {
      const soft = settings.difficulty === "story" ? 0.5 : settings.difficulty === "hard" ? 1.3 : 1;
      // about 35 minutes of play from full to empty for water, an hour for food
      this.thirst = Math.max(0, this.thirst - dt * (100 / 2100) * soft * (sprinting ? 1.8 : 1));
      this.hunger = Math.max(0, this.hunger - dt * (100 / 3600) * soft * (sprinting ? 1.3 : 1));
      for (const k of ["hunger", "thirst"] as const) {
        if (this[k] < 25 && !this.warned[k]) {
          this.warned[k] = true;
          const has = k === "hunger" ? supplies.food : supplies.water;
          toast(k === "hunger" ? `Your stomach's cramping.${has ? " H to eat." : ""}` : `Your mouth's gone dry.${has ? " H to drink." : " Find water."}`, 3200);
        }
        if (this[k] > 40) this.warned[k] = false;
      }
    }
    // going without: breath comes back slower (never below half)
    const lack = (v: number) => 1 - Math.min(1, Math.max(0, (30 - v) / 30));
    player.needRegen = 0.5 + 0.5 * Math.min(1, 0.4 + 0.6 * lack(this.hunger)) * Math.min(1, 0.3 + 0.7 * lack(this.thirst));
    // the pack: past a comfortable load every extra kilo slows you a little
    this.load = this.weigh();
    const over = Math.max(0, this.load - COMFORT_KG);
    player.carryMul = 1 - Math.min(0.22, over * 0.022);
    this.hud(dt);
  }

  private hud(dt: number) {
    const shown = state.mode !== "title" && state.exited && !cine.active;
    // the page is only touched when something it shows has changed: rewriting
    // the same widths and text every frame made the browser restyle the HUD
    const key = `${this.hunger.toFixed(1)}|${this.thirst.toFixed(1)}|${this.load.toFixed(1)}`;
    if (key !== this.hudKey) {
      this.hudKey = key;
      this.hFill.style.width = `${this.hunger.toFixed(1)}%`;
      this.tFill.style.width = `${this.thirst.toFixed(1)}%`;
      // the meters stay out of the way until they matter
      this.bars.classList.toggle("quiet", this.hunger > 60 && this.thirst > 60);
      this.loadEl.textContent = `${this.load.toFixed(1)} kg`;
      this.loadEl.classList.toggle("heavy", this.load > COMFORT_KG);
    }
    const hideC = !shown || !settings.compass;
    if (this.compass.hidden !== hideC) {
      this.compass.hidden = hideC;
      this.compassKey = "";
    }
    if (!this.compass.hidden) this.drawCompass();
    // (hidden until the survey sheet has been drawn, a few seconds in)
    const want = shown && settings.minimap;
    if (want) {
      this.miniT -= dt;
      if (this.miniT <= 0) {
        this.miniT = 1 / 12;
        this.miniReady = drawMini(this.mini, 160, player.yaw, 1 / 12);
      }
    }
    this.mini.hidden = !want || !this.miniReady;
  }

  /** a strip of the horizon 120 degrees wide, ticks every 5, labels every 45 */
  private compassKey = "";
  private hudKey = "";
  private drawCompass() {
    const c = this.compass;
    const g = c.getContext("2d")!;
    const W = c.width;
    const Hh = c.height;
    // yaw 0 faces +z (north); turning toward +x is turning west
    const heading = ((-player.yaw * 180) / Math.PI + 3600) % 360;
    // redraw only when what it shows has moved (it was every frame, about half a
    // millisecond of a phone's frame, standing still or not)
    const key = `${Math.round(heading * 4)}|${this.target ? Math.round(this.target.x - player.pos.x) + "," + Math.round(this.target.z - player.pos.z) : ""}`;
    if (key === this.compassKey) return;
    this.compassKey = key;
    const FOV = 120;
    const ppd = W / FOV;
    g.clearRect(0, 0, W, Hh);
    const grad = g.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, "rgba(233,230,223,0)");
    grad.addColorStop(0.2, "rgba(233,230,223,0.8)");
    grad.addColorStop(0.8, "rgba(233,230,223,0.8)");
    grad.addColorStop(1, "rgba(233,230,223,0)");
    g.strokeStyle = grad;
    g.fillStyle = grad;
    g.lineWidth = 1;
    g.font = '500 11px "IBM Plex Mono", monospace';
    g.textAlign = "center";
    const NAMES: Record<number, string> = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" };
    const start = Math.floor((heading - FOV / 2) / 5) * 5;
    for (let d = start; d <= heading + FOV / 2; d += 5) {
      const x = W / 2 + (d - heading) * ppd;
      const dd = ((d % 360) + 360) % 360;
      const major = dd % 45 === 0;
      g.beginPath();
      g.moveTo(x, 27);
      g.lineTo(x, 27 - (major ? 9 : dd % 15 === 0 ? 6 : 4));
      g.stroke();
      if (major) g.fillText(NAMES[dd], x, 12);
    }
    // the objective, when there's one on screen
    if (this.target) {
      // bearing with the same convention: 0 = +z, 90 = -x
      const b = ((Math.atan2(-(this.target.x - player.pos.x), this.target.z - player.pos.z) * 180) / Math.PI + 360) % 360;
      let rel = b - heading;
      rel = ((rel + 540) % 360) - 180;
      const x = W / 2 + Math.max(-FOV / 2, Math.min(FOV / 2, rel)) * ppd;
      g.fillStyle = "#e0873e";
      g.beginPath();
      g.moveTo(x, 28);
      g.lineTo(x + 4, 34);
      g.lineTo(x - 4, 34);
      g.closePath();
      g.fill();
    }
    g.fillStyle = "rgba(233,230,223,0.95)";
    g.fillRect(W / 2 - 0.5, 15, 1, 14);
    g.font = '600 10px "IBM Plex Mono", monospace';
    g.fillText(String(Math.round(heading) % 360).padStart(3, "0"), W / 2, Hh - 2);
  }
}

export const needs = new Needs();
