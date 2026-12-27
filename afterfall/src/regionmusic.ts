// Music for each place. While you explore, every region plays its own piece:
// a drone that sets the colour, an instrument that wanders over it, and for
// some a pulse (a clock, a drum, a radar). Walking from one region into the
// next crossfades them; danger and fights duck them under the score.
//
// No files: oscillators, filtered noise and a shared room, like the rest of
// the score. Phrases are generated from each region's scale, so it never
// loops the same way twice.

import type { Sfx } from "./audio";

type Lead = "piano" | "epiano" | "pluck" | "bell" | "blip" | "glass" | "voice";
type Pulse = "tom" | "tick" | "hand" | "toll";

interface Profile {
  /** the key's tonic, Hz */
  root: number;
  /** semitones of the mode */
  scale: number[];
  bpm: number;
  drone?: {
    wave: OscillatorType;
    /** semitones from the root */
    notes: number[];
    cutoff: number;
    gain: number;
    /** detune drift, cents */
    wobble?: number;
    /** a band of air at this frequency under the drone */
    air?: number;
    /** sung "ah" instead of a plain tone */
    formant?: boolean;
    /** a throb, Hz */
    trem?: number;
  };
  lead?: {
    inst: Lead;
    /** a phrase starts every this many eighths */
    every: number;
    len: [number, number];
    /** octave above the root */
    oct: number;
    gain: number;
    /** heard through an old radio */
    radio?: boolean;
  };
  pulse?: { inst: Pulse; pattern: number[]; gain: number; freq?: number };
  /** how much of it goes into the room */
  wet: number;
}

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const PENT = [0, 3, 5, 7, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const WHOLE = [0, 2, 4, 6, 8, 10];
const HIRA = [0, 2, 3, 7, 8];

const D3 = 146.83, C3 = 130.81, E3 = 164.81, A3 = 220, G3 = 196, Fs3 = 185, Bb2 = 116.54, F3 = 174.61;

/** 32 eighths: four bars. A pattern shorter than that repeats. */
export const PROFILES: Record<string, Profile> = {
  // the wreck: a low string drone, a piano picking out what's left
  fallsite: {
    root: D3, scale: PENT, bpm: 66,
    drone: { wave: "sawtooth", notes: [-12, -5], cutoff: 380, gain: 0.05, wobble: 6 },
    lead: { inst: "piano", every: 16, len: [3, 5], oct: 0, gain: 0.06 },
    wet: 0.5,
  },
  // nothing grows light here: very low, a slow heart, a bell a long way off
  blackwood: {
    root: C3, scale: PHRYGIAN, bpm: 54,
    drone: { wave: "sawtooth", notes: [-24, -17, -12], cutoff: 220, gain: 0.042, air: 300 },
    lead: { inst: "bell", every: 32, len: [1, 2], oct: 1, gain: 0.03 },
    pulse: { inst: "tom", pattern: [1, 0, 0, 0.6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], gain: 0.08, freq: 70 },
    wet: 0.8,
  },
  // the ground is wrong: glass tones sliding off pitch, rubbing a semitone apart
  scar: {
    root: E3, scale: WHOLE, bpm: 60,
    drone: { wave: "sine", notes: [0, 1, 12], cutoff: 2000, gain: 0.025, wobble: 25 },
    lead: { inst: "glass", every: 12, len: [2, 3], oct: 1, gain: 0.035 },
    wet: 0.9,
  },
  // somebody was watching: radar blips over a cold pad, a sweep ticking
  station: {
    root: A3, scale: DORIAN, bpm: 80,
    drone: { wave: "triangle", notes: [-12, -5], cutoff: 600, gain: 0.05 },
    lead: { inst: "blip", every: 8, len: [3, 6], oct: 1, gain: 0.045 },
    pulse: { inst: "tick", pattern: [1, 0, 0, 0, 0, 0, 0, 0], gain: 0.02 },
    wet: 0.6,
  },
  // somebody lived here: a guitar left by the fire
  oldcamp: {
    root: G3, scale: MINOR, bpm: 72,
    drone: { wave: "triangle", notes: [-12], cutoff: 400, gain: 0.03 },
    lead: { inst: "pluck", every: 8, len: [4, 6], oct: 0, gain: 0.09 },
    wet: 0.4,
  },
  // they hum when you get close: one chord, throbbing
  towers: {
    root: Fs3, scale: LYDIAN, bpm: 60,
    drone: { wave: "sawtooth", notes: [-12, -5, 0, 7], cutoff: 900, gain: 0.03, wobble: 3, trem: 4.2 },
    lead: { inst: "bell", every: 24, len: [1, 1], oct: 1, gain: 0.025 },
    wet: 0.7,
  },
  // the oldest stones: low brass, a low choir, a war drum every two bars
  warden: {
    root: Bb2, scale: MINOR, bpm: 50,
    drone: { wave: "sawtooth", notes: [-12, -5, 0, 3], cutoff: 500, gain: 0.03 },
    lead: { inst: "voice", every: 32, len: [1, 2], oct: 0, gain: 0.04 },
    pulse: { inst: "tom", pattern: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], gain: 0.14, freq: 55 },
    wet: 0.7,
  },
  // the Changed keep a fire: hand drums and a chant
  settlement: {
    root: D3, scale: HIRA, bpm: 76,
    drone: { wave: "sawtooth", notes: [-12, -5], cutoff: 350, gain: 0.04 },
    lead: { inst: "voice", every: 16, len: [2, 3], oct: 0, gain: 0.035 },
    pulse: { inst: "hand", pattern: [1, 0, 0.4, 0, 0.7, 0, 0.4, 0.3], gain: 0.1 },
    wet: 0.5,
  },
  // down is a suggestion: tones that float up and drift back
  basin: {
    root: C3, scale: LYDIAN, bpm: 58,
    drone: { wave: "sine", notes: [0, 7, 14], cutoff: 3000, gain: 0.02, wobble: 15 },
    lead: { inst: "glass", every: 8, len: [3, 5], oct: 1, gain: 0.03 },
    wet: 0.95,
  },
  // everyone left the same night: a worn electric piano, its tape wobbling
  highway: {
    root: D3, scale: MINOR, bpm: 64,
    drone: { wave: "triangle", notes: [-12, -5], cutoff: 300, gain: 0.03 },
    lead: { inst: "epiano", every: 16, len: [3, 4], oct: 0, gain: 0.06 },
    wet: 0.55,
  },
  // the radio's still on: an old song, small and crackling, too cheerful
  farm: {
    root: F3, scale: MAJOR, bpm: 84,
    drone: { wave: "sine", notes: [-12], cutoff: 400, gain: 0.012, air: 3200 },
    lead: { inst: "pluck", every: 4, len: [6, 8], oct: 0, gain: 0.06, radio: true },
    wet: 0.3,
  },
  // every clock has stopped (but you can hear one): tick, tock, a bell, a broken piano
  village: {
    root: A3, scale: MINOR, bpm: 60,
    drone: { wave: "sine", notes: [-12], cutoff: 500, gain: 0.035 },
    lead: { inst: "piano", every: 16, len: [2, 4], oct: 0, gain: 0.09 },
    pulse: { inst: "tick", pattern: [1, 0, 0.7, 0], gain: 0.05 },
    wet: 0.6,
  },
  // the white light: a choir, very bright, very still
  choir: {
    root: C3, scale: MAJOR, bpm: 52,
    drone: { wave: "sawtooth", notes: [0, 4, 7, 12], cutoff: 3000, gain: 0.035, formant: true, wobble: 8 },
    lead: { inst: "bell", every: 16, len: [1, 3], oct: 2, gain: 0.02 },
    wet: 0.95,
  },
};

interface Live {
  id: string;
  out: GainNode;
  stop: () => void;
  k: number;
}

const st = (n: number) => Math.pow(2, n / 12);

export class RegionMusic {
  private sfx: Sfx;
  private bus?: GainNode;
  private room?: GainNode;
  private noise?: AudioBuffer;
  private live = new Map<string, Live>();
  private cur: string | null = null;
  private next = 0;
  private step = 0;
  private toll = 0;

  constructor(sfx: Sfx) {
    this.sfx = sfx;
  }

  private init() {
    const ctx = this.sfx.ctx;
    if (!ctx || !this.sfx.master || this.bus) return;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    const sr = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, sr * 2, sr);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    // a big, soft room: 3.4 s, darker as it dies
    const ir = ctx.createBuffer(2, Math.floor(sr * 3.4), sr);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / d.length;
        lp += (Math.random() * 2 - 1 - lp) * (0.45 - t * 0.4);
        d[i] = lp * (1 - t) ** 3;
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    this.room = ctx.createGain();
    this.room.connect(conv).connect(this.bus);
    this.bus.connect(this.sfx.master);
    this.next = ctx.currentTime + 0.1;
  }

  /** Everything a region plays continuously: its drone (and air, and throb). */
  private open(id: string): Live | null {
    const ctx = this.sfx.ctx!;
    const P = PROFILES[id];
    if (!P) return null;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.bus!);
    const wet = ctx.createGain();
    wet.gain.value = P.wet;
    out.connect(wet).connect(this.room!);
    const stops: (() => void)[] = [];
    const D = P.drone;
    if (D) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = D.cutoff;
      let into: AudioNode = lp;
      const dg = ctx.createGain();
      dg.gain.value = D.gain;
      if (D.formant) {
        // an "ah": two vocal formants over the saws
        const sum = ctx.createGain();
        for (const [f, g] of [[800, 1], [1150, 0.6], [2900, 0.25]] as const) {
          const bp = ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.value = f;
          bp.Q.value = 7;
          const bg = ctx.createGain();
          bg.gain.value = g * 2.4;
          lp.connect(bp).connect(bg).connect(sum);
        }
        into = sum;
      }
      if (D.trem) {
        const lfo = ctx.createOscillator();
        lfo.frequency.value = D.trem;
        const depth = ctx.createGain();
        depth.gain.value = D.gain * 0.6;
        lfo.connect(depth).connect(dg.gain);
        lfo.start();
        stops.push(() => lfo.stop());
      }
      (into === lp ? lp : into).connect(dg).connect(out);
      D.notes.forEach((n, i) => {
        const o = ctx.createOscillator();
        o.type = D.wave;
        o.frequency.value = P.root * st(n);
        o.detune.value = (i % 2 ? 1 : -1) * 4;
        o.connect(lp);
        if (D.wobble) {
          const w = ctx.createOscillator();
          w.frequency.value = 0.07 + i * 0.031;
          const wg = ctx.createGain();
          wg.gain.value = D.wobble;
          w.connect(wg).connect(o.detune);
          w.start();
          stops.push(() => w.stop());
        }
        o.start();
        stops.push(() => o.stop());
      });
      if (D.air) {
        const src = ctx.createBufferSource();
        src.buffer = this.noise!;
        src.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = D.air;
        bp.Q.value = 0.9;
        const ag = ctx.createGain();
        ag.gain.value = D.gain * 0.5;
        src.connect(bp).connect(ag).connect(out);
        src.start(0, Math.random());
        stops.push(() => src.stop());
      }
    }
    const L: Live = { id, out, k: 0, stop: () => { for (const s of stops) s(); out.disconnect(); } };
    this.live.set(id, L);
    return L;
  }

  /**
   * Every frame. `region`: where you are (null: the open country, which keeps
   * the old pad). `level`: how much room the score leaves for it, 0..1.
   * Returns how present a region's piece is (the pad steps back by that much).
   */
  update(dt: number, region: string | null, level: number) {
    const ctx = this.sfx.ctx;
    if (!ctx) return 0;
    this.init();
    if (!this.bus) return 0;
    const now = ctx.currentTime;
    const id = region && PROFILES[region] ? region : null;
    if (id && !this.live.has(id)) this.open(id);
    this.cur = id;
    this.bus.gain.setTargetAtTime(Math.max(0, level), now, 0.6);
    // crossfade: in over ~4 s, out over ~3 s, then let it go
    let presence = 0;
    for (const L of this.live.values()) {
      const want = L.id === id ? 1 : 0;
      L.k += (want - L.k) * Math.min(1, dt * (want > L.k ? 0.25 : 0.33));
      L.out.gain.setTargetAtTime(L.k, now, 0.3);
      if (L.id === id) presence = L.k;
      if (want === 0 && L.k < 0.01) {
        L.stop();
        this.live.delete(L.id);
      }
    }
    // the region's players, on eighths
    const P = id ? PROFILES[id] : null;
    const L = id ? this.live.get(id) : undefined;
    if (this.next < now) this.next = now + 0.05;
    while (this.next < now + 0.25) {
      if (P && L && L.k > 0.25 && level > 0.05) this.play(P, L.out, this.next, this.step);
      this.next += 60 / (P?.bpm ?? 60) / 2;
      this.step = (this.step + 1) % 32;
    }
    return presence;
  }

  private play(P: Profile, out: AudioNode, t: number, s: number) {
    const E = 60 / P.bpm / 2;
    if (P.pulse) {
      const g = P.pulse.pattern[s % P.pulse.pattern.length];
      if (g > 0) this.pulse(P.pulse.inst, t, g * P.pulse.gain, P.pulse.freq ?? 0, s, out);
    }
    // Lowmere: the bell that tolls the hour nobody keeps
    if (P === PROFILES.village && s === 0 && this.toll++ % 2 === 0) this.bell(t, P.root / 2, 0.05, out, 6);
    const Ld = P.lead;
    if (Ld && s % Ld.every === 0 && Math.random() < 0.8) {
      const n = Ld.len[0] + Math.floor(Math.random() * (Ld.len[1] - Ld.len[0] + 1));
      const sc = P.scale;
      let deg = Math.floor(Math.random() * sc.length);
      let at = t;
      const dest = Ld.radio ? this.radio(out, t, n * E * 2.5) : out;
      for (let i = 0; i < n; i++) {
        const oct = Ld.oct + Math.floor(deg / sc.length);
        const f = P.root * Math.pow(2, oct) * st(sc[((deg % sc.length) + sc.length) % sc.length]);
        this.lead(Ld.inst, at, f, Ld.gain * (0.75 + Math.random() * 0.25), dest);
        // a walk: mostly steps, sometimes a leap, sometimes a held note
        deg += [-2, -1, -1, 1, 1, 2, 0][Math.floor(Math.random() * 7)];
        deg = Math.max(-sc.length, Math.min(sc.length * 2, deg));
        at += E * (Math.random() < 0.3 ? 2 : 1) * (Ld.inst === "voice" || Ld.inst === "glass" ? 3 : 1);
      }
    }
  }

  /** An old radio between the phrase and the region: thin, boxy, crackling. */
  private radio(out: AudioNode, t: number, dur: number) {
    const ctx = this.sfx.ctx!;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 450;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2600;
    hp.connect(lp).connect(out);
    for (let i = 0; i < Math.ceil(dur * 3); i++) {
      if (Math.random() < 0.5) this.burst(t + Math.random() * dur, 0.006, 0.02, "highpass", 2500, out);
    }
    return hp;
  }

  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak + 0.0001, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private osc(type: OscillatorType, f: number, t: number, dur: number, to: AudioNode, detune = 0) {
    const ctx = this.sfx.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(to);
    o.start(t);
    o.stop(t + dur);
    return o;
  }

  private burst(t: number, dur: number, gain: number, type: BiquadFilterType, f: number, to: AudioNode, q = 0.8) {
    const ctx = this.sfx.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise!;
    const bf = ctx.createBiquadFilter();
    bf.type = type;
    bf.frequency.value = f;
    bf.Q.value = q;
    const g = ctx.createGain();
    this.env(g, t, gain, 0.002, dur);
    src.connect(bf).connect(g).connect(to);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  private bell(t: number, f: number, gain: number, to: AudioNode, len = 4) {
    const ctx = this.sfx.ctx!;
    [1, 2.76, 5.4, 8.93].forEach((m, i) => {
      const g = ctx.createGain();
      this.env(g, t, gain / (1 + i), 0.004, len / (1 + i * 0.6));
      g.connect(to);
      this.osc("sine", f * m, t, len + 0.1, g);
    });
  }

  private lead(inst: Lead, t: number, f: number, gain: number, to: AudioNode) {
    const ctx = this.sfx.ctx!;
    const g = ctx.createGain();
    g.connect(to);
    switch (inst) {
      case "piano": {
        // a felt piano: the fundamental, a slightly sharp octave, a little third partial
        this.env(g, t, gain, 0.005, 2.6);
        this.osc("sine", f, t, 2.8, g);
        const g2 = ctx.createGain();
        this.env(g2, t, gain * 0.35, 0.004, 1.4);
        g2.connect(to);
        this.osc("sine", f * 2.003, t, 1.6, g2);
        this.osc("triangle", f * 3.01, t, 0.6, g2);
        break;
      }
      case "epiano": {
        // FM, the bell of a tine fading out of it, the tape a little slow
        this.env(g, t, gain, 0.004, 2.2);
        const car = this.osc("sine", f, t, 2.4, g, (Math.random() - 0.5) * 18);
        const mod = ctx.createOscillator();
        mod.frequency.value = f;
        const mg = ctx.createGain();
        mg.gain.setValueAtTime(f * 1.6, t);
        mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 1.2);
        mod.connect(mg).connect(car.frequency);
        mod.start(t);
        mod.stop(t + 2.4);
        break;
      }
      case "pluck": {
        // a guitar string: a bright edge closing fast
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.Q.value = 2;
        lp.frequency.setValueAtTime(f * 9, t);
        lp.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.35);
        lp.connect(g);
        this.env(g, t, gain, 0.003, 1.3);
        this.osc("sawtooth", f, t, 1.4, lp);
        this.osc("triangle", f * 2, t, 1.4, lp, 3);
        break;
      }
      case "bell":
        g.disconnect();
        this.bell(t, f, gain, to);
        break;
      case "blip": {
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = f * 2;
        bp.Q.value = 3;
        bp.connect(g);
        this.env(g, t, gain, 0.002, 0.12);
        this.osc("square", f, t, 0.16, bp);
        break;
      }
      case "glass": {
        // swells in, slides a little off its note, rings away
        this.env(g, t, gain, 0.9, 2.6);
        const o = this.osc("sine", f, t, 3.6, g);
        o.detune.setValueAtTime(0, t);
        o.detune.linearRampToValueAtTime((Math.random() - 0.5) * 90, t + 3.4);
        this.osc("sine", f * 2.01, t, 3.6, g);
        break;
      }
      case "voice": {
        // a held "ah", with a singer's vibrato
        const sum = ctx.createGain();
        for (const [ff, gg] of [[730, 1], [1090, 0.5], [2440, 0.2]] as const) {
          const bp = ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.value = ff;
          bp.Q.value = 8;
          const bg = ctx.createGain();
          bg.gain.value = gg * 3;
          sum.connect(bp).connect(bg).connect(g);
        }
        this.env(g, t, gain, 1.1, 2.8);
        const o = this.osc("sawtooth", f, t, 4.2, sum);
        const vib = ctx.createOscillator();
        vib.frequency.value = 5.2;
        const vg = ctx.createGain();
        vg.gain.setValueAtTime(0, t);
        vg.gain.linearRampToValueAtTime(14, t + 1.5);
        vib.connect(vg).connect(o.detune);
        vib.start(t);
        vib.stop(t + 4.2);
        break;
      }
    }
  }

  private pulse(inst: Pulse, t: number, gain: number, freq: number, s: number, to: AudioNode) {
    const ctx = this.sfx.ctx!;
    switch (inst) {
      case "tom": {
        const g = ctx.createGain();
        this.env(g, t, gain, 0.005, 0.5);
        g.connect(to);
        const o = this.osc("sine", freq || 80, t, 0.6, g);
        o.frequency.setValueAtTime(freq || 80, t);
        o.frequency.exponentialRampToValueAtTime((freq || 80) * 0.55, t + 0.4);
        break;
      }
      case "tick":
        // tick, tock: two woods of a clock
        this.burst(t, 0.025, gain, "bandpass", s % 4 < 2 ? 3400 : 2600, to, 5);
        break;
      case "hand":
        this.burst(t, 0.13, gain, "bandpass", s % 4 === 0 ? 260 : 520, to, 2);
        {
          const g = ctx.createGain();
          this.env(g, t, gain * 0.6, 0.003, 0.12);
          g.connect(to);
          this.osc("sine", s % 4 === 0 ? 120 : 190, t, 0.16, g);
        }
        break;
      case "toll":
        this.bell(t, freq || 110, gain, to, 6);
        break;
    }
  }

  get region() {
    return this.cur;
  }
}
