// Music that listens to the fight. No files: a few oscillators and noise, scheduled ahead.
//
//  - a low pad (D minor) that sits under exploring, barely there
//  - a high, close cluster that creeps in as something gets near
//  - a pulse (low drum, then ticks on the off-beats) once you're fighting
//  - a sting when a fight starts, and a chord that lets go when it ends
import type { Sfx } from "./audio";
import { RegionMusic } from "./regionmusic";

const D2 = 73.42;

export class Music {
  private sfx: Sfx;
  private bus?: GainNode;
  private pad?: GainNode;
  private high?: GainNode;
  private padFilter?: BiquadFilterNode;
  private nextBeat = 0;
  private beat = 0;
  private level = { calm: 0, danger: 0, combat: 0 };
  private wasCombat = false;
  private calmFor = 0;
  /** Set from outside: 1 while you're somewhere safe (a save room). A music box plays. */
  safe = 0;
  private safeK = 0;
  /** 0..1 how loud the score sits in the mix */
  volume = 1;
  /** Set from outside: the region you're in (each has its own piece while you explore). */
  region: string | null = null;
  private regional: RegionMusic;

  constructor(sfx: Sfx) {
    this.sfx = sfx;
    this.regional = new RegionMusic(sfx);
  }

  private start() {
    const ctx = this.sfx.ctx;
    if (!ctx || !this.sfx.master || this.bus) return;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.9;
    this.bus.connect(this.sfx.master);

    // the pad: D, A, F, slightly detuned saws through a slow-breathing lowpass
    this.pad = ctx.createGain();
    this.pad.gain.value = 0;
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = "lowpass";
    this.padFilter.frequency.value = 420;
    this.padFilter.Q.value = 0.6;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const lg = ctx.createGain();
    lg.gain.value = 160;
    lfo.connect(lg).connect(this.padFilter.frequency);
    lfo.start();
    for (const [f, det] of [[D2, -6], [D2, 5], [D2 * 1.5, 3], [D2 * 2.378, -4]] as const) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.detune.value = det;
      const g = ctx.createGain();
      g.gain.value = 0.05;
      o.connect(g).connect(this.padFilter);
      o.start();
    }
    this.padFilter.connect(this.pad).connect(this.bus);

    // the high cluster: a minor second rubbing, with a slow tremolo
    this.high = ctx.createGain();
    this.high.gain.value = 0;
    const trem = ctx.createOscillator();
    trem.frequency.value = 5.5;
    const tg = ctx.createGain();
    tg.gain.value = 0.35;
    const hv = ctx.createGain();
    hv.gain.value = 0.65;
    trem.connect(tg).connect(hv.gain);
    trem.start();
    for (const f of [587.3, 622.3, 880]) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = f > 800 ? 0.008 : 0.016;
      o.connect(g).connect(hv);
      o.start();
    }
    hv.connect(this.high).connect(this.bus);
    this.nextBeat = ctx.currentTime + 0.1;
  }

  /**
   * Every frame. `danger` 0..1: something near. `combat` 0..1: you're in it.
   * `quiet`: title, cutscenes, the plane: no score.
   */
  update(dt: number, danger: number, combat: number, quiet: boolean) {
    const ctx = this.sfx.ctx;
    if (!ctx) return;
    this.start();
    if (!this.bus || !this.pad || !this.high) return;
    const now = ctx.currentTime;
    const L = this.level;
    this.safeK += ((quiet || combat > 0.3 ? 0 : this.safe) - this.safeK) * Math.min(1, dt * 0.5);
    const want = quiet ? { calm: 0, danger: 0, combat: 0 } : { calm: (1 - Math.max(danger, combat) * 0.6) * (1 - this.safeK * 0.7), danger, combat };
    L.calm += (want.calm - L.calm) * Math.min(1, dt * 0.4);
    L.danger += (want.danger - L.danger) * Math.min(1, dt * (want.danger > L.danger ? 0.8 : 0.3));
    L.combat += (want.combat - L.combat) * Math.min(1, dt * (want.combat > L.combat ? 2.5 : 0.35));
    // a region's own piece while you explore; danger and fights push it under
    const placeLevel = quiet ? 0 : L.calm * (1 - Math.max(L.danger, L.combat) * 0.85) * (1 - this.safeK) * this.volume;
    const presence = this.regional.update(dt, quiet ? null : this.region, placeLevel);
    this.pad.gain.setTargetAtTime(L.calm * 0.32 * this.volume * (1 - presence * 0.85), now, 0.5);
    this.high.gain.setTargetAtTime(Math.max(0, L.danger - 0.25) * 0.55 * this.volume, now, 0.4);
    this.padFilter!.frequency.setTargetAtTime(380 + L.combat * 500, now, 0.6);

    // a fight starts: one hit of brass and drum; it ends: the chord lets go
    const inFight = L.combat > 0.6;
    if (inFight && !this.wasCombat) this.sting();
    if (inFight) this.calmFor = 0;
    else if (this.wasCombat) {
      this.calmFor += dt;
      if (L.combat < 0.15 && this.calmFor > 2.5) {
        this.wasCombat = false;
        this.resolve();
      }
    }
    if (inFight) this.wasCombat = true;

    // the pulse: scheduled a little ahead so frame hitches don't stutter it
    const bpm = 84 + L.combat * 30;
    const spb = 60 / bpm;
    if (this.nextBeat < now) this.nextBeat = now + 0.05;
    while (this.nextBeat < now + 0.2) {
      this.hitBeat(this.nextBeat, this.beat, L.combat * this.volume, L.danger * this.volume);
      if (this.safeK > 0.05 && this.beat % 4 === 0) this.musicBox(this.nextBeat, this.safeK * this.volume);
      this.nextBeat += spb / 2; // eighths
      this.beat = (this.beat + 1) % 16;
    }
  }

  private hitBeat(t: number, i: number, combat: number, danger: number) {
    const ctx = this.sfx.ctx!;
    // low drum on 1 and the "and" of 2 (a limp, not a march); quiet heartbeat when only in danger
    const drum = i % 8 === 0 || i % 8 === 3 ? (combat > 0.2 ? combat : danger > 0.6 && i % 8 === 0 ? (danger - 0.6) * 0.8 : 0) : 0;
    if (drum > 0.02) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(92, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.28);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.28 * drum, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      o.connect(g).connect(this.bus!);
      o.start(t);
      o.stop(t + 0.35);
    }
    // ticks on the off-beats, harder as the fight goes on
    if (combat > 0.55 && i % 2 === 1) this.tick(t, (combat - 0.5) * 0.09 * (i % 4 === 3 ? 1 : 0.6));
    // a bass note under the drum: D, then Eb every other bar (it never settles)
    if (combat > 0.35 && i % 8 === 0) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = i === 8 ? D2 * 1.0595 : D2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09 * combat, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.connect(g).connect(this.bus!);
      o.start(t);
      o.stop(t + 1);
    }
  }

  private tick(t: number, gain: number) {
    const ctx = this.sfx.ctx!;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 4;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 5200;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(this.bus!);
    src.start(t);
  }

  private chord(freqs: number[], dur: number, gain: number, type: OscillatorType, cutoff: number, attack: number) {
    const ctx = this.sfx.ctx!;
    const t = ctx.currentTime + 0.02;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(cutoff * 0.4, t);
    f.frequency.exponentialRampToValueAtTime(cutoff, t + attack + 0.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain * this.volume + 0.0002, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(this.bus!);
    for (const fr of freqs) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = fr;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
  }

  /** The save room: a slow, worn little tune, like a music box left wound. */
  private boxStep = 0;
  private musicBox(t: number, k: number) {
    // D minor, wandering, resting on the fifth; a rest every eighth note of the phrase
    const TUNE = [4, 7, 11, 9, 7, 4, 2, 0, 4, 7, 12, 11, 9, 7, 9, -1];
    const n = TUNE[this.boxStep++ % TUNE.length];
    if (n < 0) return;
    const ctx = this.sfx.ctx!;
    const f = D2 * 4 * Math.pow(2, n / 12);
    for (const [mul, g, type] of [[1, 1, "sine"], [2.01, 0.25, "sine"], [3.98, 0.08, "triangle"]] as const) {
      const o = ctx.createOscillator();
      const v = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f * mul, t);
      // a slightly worn spring: the pitch sags a hair as it rings
      o.frequency.linearRampToValueAtTime(f * mul * 0.997, t + 2);
      v.gain.setValueAtTime(0, t);
      v.gain.linearRampToValueAtTime(0.05 * g * k, t + 0.005);
      v.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
      o.connect(v).connect(this.bus!);
      o.start(t);
      o.stop(t + 2.3);
    }
  }

  /** A fight starts: a low, wrong cluster, hit once. */
  private sting() {
    this.chord([D2 / 2, D2, D2 * 1.0595, D2 * 1.5], 2.2, 0.16, "sawtooth", 1400, 0.03);
  }
  /** It's over: D minor opening to F major, and gone. */
  private resolve() {
    this.chord([D2 * 2, D2 * 2.378, D2 * 3], 4.5, 0.05, "triangle", 1800, 1.2);
    setTimeout(() => this.chord([D2 * 2.378, D2 * 3, D2 * 3.564], 5, 0.045, "triangle", 2200, 1.4), 1800);
  }
}
