// Sound effects with WebAudio: mostly made on the fly, with the world's
// ambience (wind, trees, rain, insects, birds, crows, a dog, creaking trees)
// from real field recordings in public/sfx (CC0; sources in public/sfx/SOURCES.md).
import type { Footing } from "./footing";

/** How far the world's sound drops under a line of dialogue. */
const DUCK = 0.42;

/** The recorded beds: measured loudness of each file (LUFS) and where it sits in
 *  the mix at full level, so a new recording only needs its measurement here. */
const BEDS = {
  // cut: a low-cut (Hz) for rumble that only eats headroom (phones can't play it anyway)
  wind: { lufs: -36.5, aim: -30, cut: 90 },
  trees: { lufs: -31, aim: -34, cut: 140 },
  birds: { lufs: -22.5, aim: -38, cut: 350 },
  crickets: { lufs: -19.4, aim: -36, cut: 1200 },
  rain: { lufs: -23.4, aim: -25, cut: 160 },
} as const;
type BedName = keyof typeof BEDS;
const SHOTS = ["crow1", "crow2", "crow3", "flock", "dog1", "dog2", "dog3", "dog4", "creak1", "creak2", "creak3"] as const;

/** One lane of a recorded bed: plays a 9–15 s stretch from a random point,
 *  then crossfades (equal power) into another stretch, so the loop never shows. */
type Lane = { out: StereoPannerNode; next: number };
type Bed = { buf: AudioBuffer; level: GainNode; lanes: Lane[]; want: number };
const XF = 2.5;
const FADE_IN = new Float32Array(32).map((_, i) => Math.sin((i / 31) * Math.PI * 0.5));
const FADE_OUT = new Float32Array(32).map((_, i) => Math.cos((i / 31) * Math.PI * 0.5));

export class Sfx {
  ctx?: AudioContext;
  master?: GainNode;
  private noiseBuf?: AudioBuffer;
  private ambience?: GainNode;
  private sirenOsc?: OscillatorNode;
  private sirenGain?: GainNode;
  volume = 0.8;

  /** where the next sounds come from in the world (see `from`), or null: in your head */
  private spot: { x: number; y: number; z: number } | null = null;
  /** HRTF on desktop; phones get the cheaper equal-power panner */
  hrtf = true;
  private verb?: GainNode;
  private fx?: GainNode;
  private fxVol = 1;
  /** Effects loudness, 0..1, under the master (settings). */
  setEffects(v: number) {
    this.fxVol = v;
    if (this.fx) this.fx.gain.value = v;
  }
  /** Master loudness, 0..1 (settings). */
  setMaster(v: number) {
    this.volume = v;
    this.setMuted(this.muted);
  }

  init() {
    if (this.ctx) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(ctx.destination);
    // the world's sounds go through their own level, so the music can be set apart
    this.fx = ctx.createGain();
    this.fx.gain.value = this.fxVol;
    this.fx.connect(this.master);
    // a room: everything sends a little into a short reverb, more when you're inside
    const conv = ctx.createConvolver();
    const irLen = Math.floor(ctx.sampleRate * 1.4);
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < irLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3.2);
    }
    conv.buffer = ir;
    this.verb = ctx.createGain();
    this.verb.gain.value = 0.05;
    this.master.connect(this.verb).connect(conv).connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // the recorded world under everything that follows the story's ambience level
    this.worldAmb = ctx.createGain();
    this.worldAmb.gain.value = 1;
    this.loadWorld();
  }

  // ---- the recorded world ----
  private worldAmb?: GainNode;
  private beds: Partial<Record<BedName, Bed>> = {};
  private shots: Partial<Record<(typeof SHOTS)[number], AudioBuffer>> = {};
  private async loadWorld() {
    const ctx = this.ctx!;
    const get = async (name: string) => {
      const r = await fetch(`./sfx/${name}.mp3`);
      if (!r.ok) throw new Error(`sfx/${name}.mp3: ${r.status}`);
      return ctx.decodeAudioData(await r.arrayBuffer());
    };
    // beds first (they're what you hear), one at a time so a phone isn't decoding five at once
    for (const name of Object.keys(BEDS) as BedName[]) {
      try {
        const buf = await get(name);
        const level = ctx.createGain();
        level.gain.value = 0;
        const trim = ctx.createGain();
        trim.gain.value = 10 ** ((BEDS[name].aim - BEDS[name].lufs) / 20);
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = BEDS[name].cut;
        hp.Q.value = 0.6;
        level.connect(hp).connect(trim);
        if (name === "rain") this.rainBed = trim;
        else trim.connect(this.worldAmb!);
        // two lanes, panned apart and out of step: stereo width from one mono file
        const lanes = [-0.55, 0.55].map((p) => {
          const out = ctx.createStereoPanner();
          out.pan.value = p;
          out.connect(level);
          return { out, next: 0 };
        });
        this.beds[name] = { buf, level, lanes, want: 0 };
      } catch (e) {
        console.warn("[afterfall] ambience", name, e);
      }
    }
    this.wireBeds();
    for (const name of SHOTS) {
      try {
        this.shots[name] = await get(name);
      } catch (e) {
        console.warn("[afterfall] sound", name, e);
      }
    }
  }
  private rainBed?: GainNode;
  /** Hook the recorded beds into the ambience and rain chains once both exist. */
  private wireBeds() {
    if (this.bed && this.worldAmb && !this.worldAmbWired) {
      this.worldAmb.connect(this.bed);
      this.worldAmbWired = true;
    }
    if (this.rainG && this.rainBed && !this.rainBedWired) {
      this.rainBed.connect(this.rainG);
      this.rainBedWired = true;
    }
    // with the real thing playing, the made-up wind keeps only a low rumble,
    // and the made-up leaves and rain hiss step back
    if (this.beds.wind && this.synthWind) this.synthWind.gain.value = 0.3;
    if (this.beds.trees && this.leavesTrim) this.leavesTrim.gain.value = 0;
    if (this.beds.rain && this.synthRain) this.synthRain.gain.value = 0.25;
  }
  private worldAmbWired = false;
  private rainBedWired = false;
  private synthWind?: GainNode;
  private leavesTrim?: GainNode;
  private synthRain?: GainNode;
  /** Set how loud a bed should be (0..1); it eases there over `secs`. */
  private bedTo(name: BedName, v: number, secs = 1.5) {
    const b = this.beds[name];
    if (!b || !this.ctx) return;
    if (Math.abs(v - b.want) < 0.01) return;
    b.want = v;
    b.level.gain.setTargetAtTime(v, this.ctx.currentTime, secs / 3);
  }
  /** Keep every audible bed's lanes fed; call every frame. */
  tick() {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const b of Object.values(this.beds)) {
      if (!b) continue;
      // silent beds stop scheduling; they fade back in from a fresh stretch
      if (b.want < 0.002 && b.level.gain.value < 0.002) continue;
      b.lanes.forEach((l, i) => {
        if (now < l.next - 0.5) return;
        const buf = b.buf;
        const dur = Math.min(buf.duration - 0.1, 9 + Math.random() * 6);
        // skip the encoder's lead-in; second lane starts out of step with the first
        const off = 0.05 + Math.random() * Math.max(0, buf.duration - dur - 0.1);
        const at = l.next > now ? l.next : now + 0.02 + i * 0.7;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const g = ctx.createGain();
        g.gain.value = 0;
        g.gain.setValueCurveAtTime(FADE_IN, at, XF);
        g.gain.setValueCurveAtTime(FADE_OUT, at + dur - XF, XF);
        src.connect(g).connect(l.out);
        src.start(at, off, dur);
        src.onended = () => {
          src.disconnect();
          g.disconnect();
        };
        l.next = at + dur - XF;
      });
    }
  }
  /** A recorded one-shot, from far off: quieter, duller, somewhere left or right. */
  private far(name: (typeof SHOTS)[number], gain: number, cutoff: number, pan: number, rate = 1, when = 0) {
    const ctx = this.ctx;
    const buf = this.shots[name];
    if (!ctx || !buf || !this.bed) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.value = gain;
    const sp = ctx.createStereoPanner();
    sp.pan.value = pan;
    src.connect(lp).connect(g).connect(sp).connect(this.bed);
    src.start(ctx.currentTime + when);
    src.onended = () => {
      src.disconnect();
      lp.disconnect();
      g.disconnect();
      sp.disconnect();
    };
    return true;
  }

  /** Play whatever `fn` makes from a point in the world (positional, falls off with distance). */
  from(p: { x: number; y: number; z: number }, fn: () => void) {
    this.spot = p;
    try {
      fn();
    } finally {
      this.spot = null;
    }
  }
  /** Put the ears where the camera is, facing where it faces. */
  listen(pos: { x: number; y: number; z: number }, fwd: { x: number; y: number; z: number }) {
    const l = this.ctx?.listener;
    if (!l) return;
    if (l.positionX) {
      const t = this.ctx!.currentTime;
      l.positionX.setTargetAtTime(pos.x, t, 0.02);
      l.positionY.setTargetAtTime(pos.y, t, 0.02);
      l.positionZ.setTargetAtTime(pos.z, t, 0.02);
      l.forwardX.setTargetAtTime(fwd.x, t, 0.02);
      l.forwardY.setTargetAtTime(fwd.y, t, 0.02);
      l.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0);
    }
  }
  /** How much room there is around you: 0 open forest … 1 a metal cabin. */
  room(k: number) {
    if (!this.ctx || !this.verb) return;
    this.verb.gain.setTargetAtTime(0.04 + k * 0.32, this.ctx.currentTime, 0.4);
  }
  /** The last node of a voice: positional when `from` is active, else straight to the mix. */
  private out(node: AudioNode, pan = 0) {
    const ctx = this.ctx!;
    if (this.spot) {
      const p = ctx.createPanner();
      p.panningModel = this.hrtf ? "HRTF" : "equalpower";
      p.distanceModel = "inverse";
      p.refDistance = 2.5;
      p.rolloffFactor = 1.1;
      p.maxDistance = 80;
      p.positionX.value = this.spot.x;
      p.positionY.value = this.spot.y;
      p.positionZ.value = this.spot.z;
      node.connect(p).connect(this.fx ?? this.master!);
    } else if (pan) {
      const sp = ctx.createStereoPanner();
      sp.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(sp).connect(this.fx ?? this.master!);
    } else node.connect(this.fx ?? this.master!);
  }

  private muted = false;
  private ducked = false;
  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.volume * (this.ducked ? DUCK : 1);
  }

  /** Pull the world down under dialogue so every word lands, and let it
   *  swell back in a moment after the exchange ends. */
  duck(on: boolean) {
    this.ducked = on;
    if (!this.ctx || !this.master || this.muted) return;
    this.master.gain.setTargetAtTime(this.volume * (on ? DUCK : 1), this.ctx.currentTime, on ? 0.12 : 0.7);
  }

  private noise(dur: number, freq: number, q: number, gain: number, type: BiquadFilterType = "bandpass", when = 0, pan = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf || !(gain > 0.0002)) return;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    this.out(src.connect(f).connect(g), pan);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  private tone(freq: number, dur: number, gain: number, type: OscillatorType = "sine", slideTo?: number, when = 0) {
    const ctx = this.ctx;
    // a silent note (a fade that reached nothing) would throw on the ramp
    if (!ctx || !this.master || !(gain > 0.0002)) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    this.out(o.connect(g));
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  swing() { this.noise(0.18, 1800, 0.8, 0.35, "bandpass"); }
  /**
   * A blow landing, in layers the way a foley artist builds one: the meat of
   * it (a low thump through the body), the snap of cloth and skin on top, a
   * crack under a heavy, and a deep weight behind a charged one. Each a little
   * off pitch from the last, so ten in a row don't sound like one.
   */
  hit(heavy = false, charged = false) {
    const v = 0.9 + Math.random() * 0.2;
    this.noise(heavy ? 0.22 : 0.12, (heavy ? 250 : 400) * v, 1, heavy ? 1.2 : 0.8, "lowpass");
    this.tone((heavy ? 90 : 120) * v, heavy ? 0.25 : 0.15, 0.4, "square", 40);
    this.noise(0.03, 3200 * v, 1.4, heavy ? 0.26 : 0.15, "bandpass", 0, (Math.random() - 0.5) * 0.3);
    if (heavy) this.noise(0.05, 1900 * v, 2.2, 0.3, "bandpass", 0.012);
    if (charged) {
      this.tone(52, 0.45, 0.5, "sine", 30);
      this.noise(0.4, 140, 0.7, 0.6, "lowpass", 0.02);
    }
  }
  /** Its footing gone: the knees buckle, a hard breath knocked out of it. */
  poiseBreak() {
    this.noise(0.08, 1500, 1.8, 0.35, "bandpass");
    this.noise(0.3, 420, 0.8, 0.5, "lowpass", 0.03);
    this.tone(140, 0.32, 0.12, "sawtooth", 70, 0.03);
  }
  /** A body driven into something solid. */
  wallSlam() {
    this.noise(0.28, 160, 0.8, 1.1, "lowpass");
    this.tone(62, 0.35, 0.5, "sine", 38);
    this.noise(0.09, 900, 1.2, 0.4, "bandpass", 0.01);
    for (let i = 0; i < 3; i++) this.noise(0.04, 1200 + Math.random() * 1500, 2, 0.08, "bandpass", 0.12 + i * 0.07 + Math.random() * 0.04);
  }
  /** Drawing the weapon back: the grip tightening, a breath held. */
  chargeStart() {
    this.noise(0.35, 700, 0.9, 0.12, "bandpass");
    this.noise(0.5, 2400, 0.6, 0.05, "highpass", 0.05);
  }
  /** As far back as it'll go: the creak of the haft in the hands. */
  chargeFull() {
    this.noise(0.06, 1100, 3, 0.16, "bandpass");
    this.tone(220, 0.12, 0.04, "triangle", 200);
  }
  /** It swung itself out: ragged breaths. */
  winded() {
    for (let i = 0; i < 3; i++) this.noise(0.22, 900, 0.7, 0.12, "bandpass", i * 0.42);
  }
  /** A wooden crate staved in: the crack of the boards, then the slats coming down. */
  splinter() {
    this.noise(0.05, 2600, 1.2, 0.5, "bandpass");
    this.noise(0.12, 900, 0.9, 0.35, "bandpass");
    this.tone(170, 0.14, 0.18, "triangle", 80);
    for (let i = 0; i < 5; i++) this.noise(0.04 + Math.random() * 0.03, 1100 + Math.random() * 900, 2, 0.12 - i * 0.015, "bandpass", 0.16 + i * 0.09 + Math.random() * 0.05, (Math.random() - 0.5) * 0.6);
  }
  kill() { this.noise(0.35, 180, 0.8, 0.9, "lowpass"); this.tone(300, 0.3, 0.15, "triangle", 80); }
  sting() {
    this.tone(55, 2.2, 0.7, "sine", 40);
    this.noise(1.6, 120, 0.6, 0.7, "lowpass");
    this.tone(1760, 1.6, 0.06, "sine", 1700, 0.05);
    this.tone(2637, 1.4, 0.04, "sine", 2600, 0.12);
  }
  alarm() { for (let i = 0; i < 6; i++) this.tone(i % 2 ? 660 : 880, 0.18, 0.18, "square", undefined, i * 0.22); }
  whoosh() { this.noise(3.5, 500, 0.4, 0.9, "bandpass"); this.tone(220, 3.5, 0.25, "sawtooth", 60); }
  rumble() { this.noise(3, 60, 0.5, 1.0, "lowpass"); this.tone(32, 3, 0.6, "sine", 25); }
  ghost() { this.tone(523, 1.4, 0.12, "sine", 784); this.tone(659, 1.6, 0.1, "sine", 988, 0.1); this.noise(1.2, 3000, 2, 0.15, "bandpass"); }
  monitor() { this.tone(1040, 0.07, 0.04, "sine"); }
  coin() { this.tone(1320, 0.08, 0.12, "triangle", 1760); }

  /** Engine drone for the cabin scene. */
  private droneNodes?: { o: OscillatorNode; g: GainNode };
  drone(on: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    if (on && !this.droneNodes) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = 62;
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 240;
      const g = ctx.createGain();
      g.gain.value = 0.12;
      o.connect(f).connect(g).connect(this.master);
      o.start();
      this.droneNodes = { o, g };
    } else if (!on && this.droneNodes) {
      const { o, g } = this.droneNodes;
      g.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      setTimeout(() => o.stop(), 800);
      this.droneNodes = undefined;
    }
  }
  /** A hand over the mouth, a short heavy blow, a body let down. */
  takedown() { this.noise(0.12, 260, 0.9, 0.5, "lowpass"); this.tone(95, 0.18, 0.28, "sine", 55); this.noise(0.4, 140, 0.7, 0.25, "lowpass", 0.22); }
  /** A bowstring let go: a dry snap and a short hum. */
  bowTwang() { this.noise(0.05, 2400, 3, 0.18, "bandpass"); this.tone(140, 0.22, 0.09, "triangle", 120); }
  /** A flare shell: a hard pop and a hiss going away. */
  flareShot() { this.noise(0.1, 900, 0.7, 0.7, "lowpass"); this.tone(110, 0.14, 0.4, "square", 50); this.noise(0.9, 3200, 1.2, 0.16, "bandpass", 0.05); }
  /** It's seen you: a sharp rising breath. */
  alerted() { this.tone(240, 0.16, 0.12, "sawtooth", 520); this.noise(0.15, 1600, 2, 0.12, "bandpass"); }
  hurt() { this.tone(220, 0.25, 0.35, "sawtooth", 90); this.noise(0.2, 600, 1, 0.5, "lowpass"); }
  pickup() { this.tone(880, 0.12, 0.25, "triangle", 1320); this.tone(1320, 0.18, 0.18, "sine", 1760, 0.07); }
  dash() { this.noise(0.25, 900, 0.5, 0.4, "highpass"); }
  heal() { this.tone(440, 0.4, 0.2, "sine", 880); }
  beep() { this.tone(1000, 0.08, 0.15, "square"); }
  /** One clean pitched note (the tower dishes, the recording). */
  note(freq: number, dur = 0.5, gain = 0.1, when = 0) { this.tone(freq, dur, gain, "sine", undefined, when); this.tone(freq * 2, dur * 0.6, gain * 0.25, "triangle", undefined, when); }
  /** One footfall: dirt and needles outdoors, a hollow knock on the ambulance floor. */
  footstep(speed: number, metal = false) {
    this.step(metal ? "metal" : "dirt", speed);
  }
  /**
   * One footfall on a given surface. `speed` is the stride (≈2 walk … 9 sprint);
   * `wet` 0..1 adds the squelch of rain-soaked ground; `depth` is water over the boot (m).
   */
  step(kind: Footing, speed: number, wet = 0, depth = 0, pan = 0) {
    const g = Math.min(1, 0.55 + speed * 0.07);
    const r = Math.random;
    switch (kind) {
      case "metal":
        this.tone(95 + r() * 20, 0.07, 0.07 * g, "triangle", 60);
        this.noise(0.05, 1400, 1.2, 0.03 * g, "bandpass", 0, pan);
        return;
      case "wood":
        // a board that gives a little: hollow knock, then a creak if you're heavy on it
        this.tone(150 + r() * 40, 0.12, 0.09 * g, "triangle", 95);
        this.noise(0.08, 620 + r() * 120, 4, 0.06 * g, "bandpass", 0, pan);
        if (r() < 0.25) this.tone(380 + r() * 120, 0.18, 0.012 * g, "sawtooth", 300, 0.04);
        return;
      case "rock":
        // boot on stone: a hard tap and loose grit scattering
        this.noise(0.035, 1800 + r() * 600, 1.4, 0.07 * g, "bandpass", 0, pan);
        this.noise(0.07, 4200, 0.9, 0.03 * g, "highpass", 0.012, pan);
        this.tone(110 + r() * 30, 0.05, 0.04 * g, "sine", 70);
        break;
      case "needles":
        // the Blackwood floor: dry needles and twigs crackling under the weight
        this.noise(0.1 + r() * 0.03, 380 + r() * 140, 0.8, 0.075 * g, "lowpass", 0, pan);
        for (let i = 0; i < 3; i++) this.noise(0.018, 2400 + r() * 2600, 3, (0.03 + r() * 0.03) * g, "bandpass", 0.01 + r() * 0.07, pan);
        if (r() < 0.12 * g) this.twig(0.12 * g);
        break;
      case "ash":
        // burnt ground: muffled, powdery, almost no grit
        this.noise(0.14, 240 + r() * 80, 0.7, 0.08 * g, "lowpass", 0, pan);
        this.noise(0.12, 1600, 0.5, 0.012 * g, "bandpass", 0.02, pan);
        break;
      case "shallow":
        // ankle-deep: a slap of water and droplets falling back
        this.noise(0.16, 900 + r() * 400, 0.8, 0.11 * g, "bandpass", 0, pan);
        this.noise(0.22, 3800, 0.7, 0.035 * g, "highpass", 0.05, pan);
        this.tone(420 + r() * 200, 0.05, 0.012, "sine", 900, 0.06);
        return;
      case "water": {
        // wading: the leg pushing through, a heavier, slower surge
        const d = Math.min(1, depth / 0.9);
        this.noise(0.35 + d * 0.2, 520 + r() * 160, 0.6, (0.09 + d * 0.05) * g, "lowpass", 0, pan);
        this.noise(0.28, 1400 + r() * 500, 0.9, 0.05 * g, "bandpass", 0.08, pan);
        this.noise(0.2, 4200, 0.6, 0.02 * g, "highpass", 0.18, pan);
        return;
      }
      default:
        // dirt and grass
        this.noise(0.09 + r() * 0.03, 320 + r() * 160, 0.8, 0.09 * g, "lowpass", 0, pan);
        this.noise(0.05, 2200 + r() * 1200, 1.5, 0.025 * g, "bandpass", 0.015, pan);
    }
    if (wet > 0.05) {
      // mud: a short suck as the boot pulls free
      this.noise(0.09, 520 + r() * 200, 3, 0.05 * wet * g, "bandpass", 0.07, pan);
      this.tone(240 + r() * 60, 0.06, 0.01 * wet, "sine", 120, 0.08);
    }
  }
  /** A strike that missed you by an inch: air tearing past, then a held, ringing quiet. */
  /** Steel turned on steel at the last instant: a bright ring over a knock. */
  parry() {
    this.noise(0.07, 3400, 2.2, 0.55, "bandpass");
    this.noise(0.14, 320, 1, 0.55, "lowpass");
    this.tone(1760, 0.42, 0.05, "triangle", 1640);
    this.tone(2630, 0.3, 0.028, "sine", 2580, 0.005);
  }
  /** A blow taken on the haft: a dead wooden knock; a broken guard cracks. */
  block(broke = false) {
    this.noise(broke ? 0.22 : 0.13, broke ? 380 : 520, 1.1, broke ? 1.1 : 0.8, "lowpass");
    this.tone(broke ? 95 : 150, broke ? 0.2 : 0.11, 0.22, "square", broke ? 55 : 80);
    if (broke) this.noise(0.18, 1300, 0.8, 0.5, "bandpass", 0.02);
  }
  /** The haft driven into a body: a heavy push and a breath out. */
  shove() {
    this.noise(0.16, 240, 0.9, 0.8, "lowpass");
    this.noise(0.12, 850, 1, 0.22, "bandpass", 0.03);
  }
  perfectDodge() {
    this.noise(0.22, 1800, 0.5, 0.16, "bandpass");
    this.noise(0.35, 600, 0.7, 0.08, "lowpass", 0.05);
    this.tone(1320, 0.5, 0.03, "sine", 1180, 0.04);
    this.tone(660, 0.6, 0.025, "sine", 640, 0.04);
  }
  /** A flock lifting off at once: a clatter of wings. */
  wings(n = 4) {
    for (let i = 0; i < Math.min(8, n * 2); i++) this.noise(0.09 + Math.random() * 0.06, 700 + Math.random() * 900, 0.9, 0.07 + Math.random() * 0.05, "bandpass", i * 0.035 + Math.random() * 0.04);
    this.noise(0.5, 400, 0.6, 0.05, "lowpass", 0.05);
  }
  /** A crow: hoarse, falling, twice. */
  caw(k = 1) {
    const ctx = this.ctx;
    const pick = (["crow1", "crow2", "crow3"] as const)[Math.floor(Math.random() * 3)];
    const buf = this.shots[pick];
    if (ctx && buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = k * (0.94 + Math.random() * 0.12);
      const g = ctx.createGain();
      g.gain.value = 0.45;
      src.connect(g);
      this.out(g);
      src.start();
      src.onended = () => src.disconnect();
      return;
    }
    for (let i = 0; i < 2; i++) {
      const at = i * 0.32;
      this.tone(620 * k, 0.22, 0.035, "sawtooth", 470 * k, at);
      this.noise(0.2, 1300 * k, 2.5, 0.05, "bandpass", at);
    }
  }
  /** A tin can kicked or landing: a bright, short clank. */
  tin(k = 1) {
    this.tone(1900 + Math.random() * 500, 0.12, 0.03 * k, "triangle", 1600);
    this.tone(3100 + Math.random() * 600, 0.08, 0.015 * k, "sine");
    this.noise(0.05, 3500, 2, 0.05 * k, "bandpass");
  }
  /** Pushing off: cloth and a short breath out. */
  jump(heavy = false) {
    this.noise(0.16, 1100, 0.6, 0.06, "bandpass");
    this.noise(0.22, 650, 1.1, heavy ? 0.05 : 0.03, "bandpass", 0.02); // the breath
  }
  /** Touchdown: weight into the ground, gear settling a beat later. */
  land(kind: Footing, impact: number, wet = 0, depth = 0) {
    const k = 0.4 + impact;
    if (kind === "water" || kind === "shallow") {
      this.noise(0.5, 700, 0.5, 0.16 * k, "lowpass");
      this.noise(0.45, 2600, 0.6, 0.07 * k, "bandpass", 0.04);
      this.noise(0.6, 5200, 0.6, 0.025 * k, "highpass", 0.15);
      return;
    }
    this.step(kind, 6 + impact * 5, wet, depth);
    this.tone(70, 0.14, 0.12 * impact, "sine", 40);
    this.noise(0.16, 260, 0.7, 0.12 * impact, "lowpass");
    if (impact > 0.3) this.gear(0.6 * impact, 0.06);
  }
  /** Boots skidding on a hard stop or reversal at speed. */
  skid(kind: Footing, k = 1, wet = 0) {
    if (kind === "water" || kind === "shallow") {
      this.noise(0.4, 1100, 0.5, 0.08 * k, "bandpass");
      return;
    }
    const hard = kind === "rock" || kind === "wood" || kind === "metal";
    this.noise(0.28, hard ? 2400 : 900, 0.6, (hard ? 0.05 : 0.08) * k, "bandpass");
    this.noise(0.24, 3800, 0.6, 0.025 * k, "highpass", 0.03);
    if (wet > 0.1) this.noise(0.2, 500, 2, 0.05 * wet * k, "bandpass", 0.05);
  }
  /** Shouldering through a bush: leaves dragging past the jacket. */
  brush(k = 1, pan = 0) {
    for (let i = 0; i < 4; i++) this.noise(0.08 + Math.random() * 0.08, 2600 + Math.random() * 2400, 0.9, (0.02 + Math.random() * 0.02) * k, "bandpass", i * 0.045 + Math.random() * 0.03, pan);
    this.noise(0.3, 900, 0.6, 0.018 * k, "bandpass", 0, pan);
  }
  /** Kit on the back knocking about at a run: buckles, a bottle, a strap. */
  gear(k = 1, when = 0) {
    for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) {
      const at = when + Math.random() * 0.08;
      this.noise(0.02, 3200 + Math.random() * 2000, 4, 0.018 * k, "bandpass", at);
      if (Math.random() < 0.4) this.tone(1200 + Math.random() * 900, 0.04, 0.004 * k, "triangle", undefined, at);
    }
  }
  /** One laboured breath, in then out (`k` 0..1 = how hard). */
  pant(k = 1) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    const t0 = ctx.currentTime;
    for (const [start, len, freq, peak] of [[0, 0.32, 760, 0.05], [0.4, 0.45, 520, 0.07]] as const) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = freq * (0.9 + Math.random() * 0.2);
      f.Q.value = 1.1;
      const g = ctx.createGain();
      const t = t0 + start;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak * k + 0.0002, t + len * 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      src.connect(f).connect(g).connect(this.master);
      src.start(t, Math.random());
      src.stop(t + len + 0.05);
    }
  }
  /** A carrier on the radio: two short pips, then nothing (Chapter II's signal). */
  signal(gain = 0.1, pitch = 1) {
    this.tone(1480 * pitch, 0.06, gain, "sine");
    this.tone(1480 * pitch, 0.06, gain, "sine", undefined, 0.12);
    this.noise(0.22, 2600, 0.7, gain * 0.35, "bandpass");
  }
  door() { this.noise(0.6, 250, 2, 0.6, "lowpass"); this.tone(70, 0.5, 0.3, "sawtooth", 50); }
  slam() { this.noise(0.9, 120, 1, 1.2, "lowpass"); this.tone(55, 0.8, 0.8, "sine", 30); }
  charge() { this.tone(200, 0.6, 0.12, "sawtooth", 600); }
  roar() { this.tone(90, 1.4, 0.5, "sawtooth", 45); this.noise(1.2, 300, 0.7, 0.6, "lowpass"); }
  heartbeat(g = 0.7) { this.tone(60, 0.12, g, "sine", 40); this.tone(55, 0.14, g * 0.7, "sine", 35, 0.22); }
  crash() {
    this.noise(2.5, 200, 0.4, 1.5, "lowpass");
    this.noise(1.5, 2000, 0.3, 0.8, "bandpass", 0.1);
    this.tone(80, 2, 0.8, "sawtooth", 25);
  }

  /** Dying ambulance siren that winds down. */
  siren(on: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    if (on && !this.sirenOsc) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.9;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 180;
      lfo.connect(lfoGain).connect(o.frequency);
      o.frequency.value = 700;
      const g = ctx.createGain();
      g.gain.value = 0.06;
      o.connect(g).connect(this.master);
      o.start();
      lfo.start();
      this.sirenOsc = o;
      this.sirenGain = g;
    } else if (!on && this.sirenOsc && this.sirenGain) {
      const t = ctx.currentTime;
      this.sirenOsc.frequency.cancelScheduledValues(t);
      this.sirenGain.gain.setTargetAtTime(0, t, 0.8);
      const o = this.sirenOsc;
      setTimeout(() => o.stop(), 4000);
      this.sirenOsc = undefined;
    }
  }

  /** Something breathing close by: slow filtered swells, in and out. */
  breath(n = 3) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    for (let i = 0; i < n; i++) {
      const t = ctx.currentTime + i * 2.6;
      for (const [start, len, freq, peak] of [[0, 1.1, 520, 0.22], [1.25, 1.2, 380, 0.16]] as const) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const f = ctx.createBiquadFilter();
        f.type = "bandpass";
        f.frequency.value = freq;
        f.Q.value = 0.9;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t + start);
        g.gain.exponentialRampToValueAtTime(peak, t + start + len * 0.45);
        g.gain.exponentialRampToValueAtTime(0.0001, t + start + len);
        src.connect(f).connect(g).connect(this.master);
        src.start(t + start, Math.random());
        src.stop(t + start + len + 0.05);
      }
    }
  }
  /** A struck match catching, then the kindling going up. */
  ignite() {
    this.noise(0.12, 3200, 1, 0.5, "highpass");
    this.noise(1.6, 700, 0.5, 0.55, "bandpass", 0.1);
    this.tone(90, 1.2, 0.18, "sine", 140, 0.1);
  }
  /** Pen on paper. */
  scratch() { this.noise(0.09 + Math.random() * 0.06, 2400 + Math.random() * 1500, 2, 0.12, "bandpass"); }
  /** A native's call: a dry run of clicks, then a low warble. */
  /** The menu cursor: a soft wooden knock. */
  cursor() { this.tone(150, 0.08, 0.16, "sine", 95); this.noise(0.035, 1900, 3, 0.07, "bandpass"); }
  click() {
    for (let i = 0; i < 7; i++) this.noise(0.02, 2600 + i * 120, 4, 0.35 - i * 0.03, "bandpass", i * 0.05);
    this.tone(180, 0.6, 0.12, "triangle", 120, 0.4);
  }
  /** A dry branch snapping somewhere out in the dark (quieter = further). */
  twig(gain = 0.5) {
    this.noise(0.05, 2200, 3, gain, "bandpass");
    this.noise(0.08, 900, 1.5, gain * 0.6, "bandpass", 0.03);
    this.tone(140, 0.09, gain * 0.25, "triangle", 70, 0.02);
  }
  /** Feet in leaf litter: n soft, uneven steps. */
  steps(n = 4, gain = 0.25) {
    let at = 0;
    for (let i = 0; i < n; i++) {
      at += 0.42 + Math.random() * 0.25;
      this.noise(0.14, 520 + Math.random() * 260, 0.9, gain * (0.7 + Math.random() * 0.4), "lowpass", at);
      this.noise(0.05, 2600, 2, gain * 0.25, "bandpass", at + 0.02);
    }
  }
  /** A person's voice, too far or too low to make out: a few formant-ish syllables. */
  murmur(gain = 0.16) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const n = 2 + Math.floor(Math.random() * 3);
    let at = 0;
    const base = 105 + Math.random() * 60;
    for (let i = 0; i < n; i++) {
      const t = ctx.currentTime + at;
      const len = 0.16 + Math.random() * 0.22;
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(base * (0.9 + Math.random() * 0.25), t);
      o.frequency.linearRampToValueAtTime(base * (0.8 + Math.random() * 0.3), t + len);
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 500 + Math.random() * 500;
      f.Q.value = 4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(f).connect(g).connect(this.master);
      o.start(t);
      o.stop(t + len + 0.05);
      at += len + 0.05 + Math.random() * 0.15;
    }
  }
  /** A sharp intake of breath: the tell before a Hollow swings. */
  rasp() {
    this.noise(0.32, 1500, 1.2, 0.3, "bandpass");
    this.noise(0.25, 420, 1, 0.18, "lowpass", 0.05);
  }
  /** Something rummaged through: zips, clatter, cloth. */
  rummage() {
    for (let i = 0; i < 4; i++) this.noise(0.06 + Math.random() * 0.06, 1200 + Math.random() * 2400, 1.4, 0.25, "bandpass", i * 0.07 + Math.random() * 0.04);
  }
  /** Putting something together: knocks of wood, a stone set down, a strap pulled tight. */
  build() {
    for (let i = 0; i < 6; i++) {
      const t = i * 0.22 + Math.random() * 0.06;
      this.noise(0.05, 700 + Math.random() * 500, 2.5, 0.32, "bandpass", t);
      this.tone(110 + Math.random() * 40, 0.08, 0.16, "triangle", 70, t);
    }
    this.noise(0.25, 1800, 1, 0.12, "bandpass", 1.4);
  }
  /** The tin-can line rattling. */
  cans() {
    for (let i = 0; i < 9; i++) this.tone(1900 + Math.random() * 1400, 0.07, 0.07, "triangle", 1500 + Math.random() * 600, i * 0.045 + Math.random() * 0.03);
  }
  /** Radio static: a burst of hiss. */
  staticBurst(dur = 0.5, gain = 0.22) {
    this.noise(dur, 3200, 0.4, gain, "bandpass");
    this.noise(dur * 0.7, 900, 0.6, gain * 0.5, "highpass", 0.03);
  }
  /** Distant thunder. */
  thunder(near = 0.5) {
    this.noise(2.4 + near, 90 + near * 80, 0.6, 0.45 + near * 0.6, "lowpass");
    this.noise(0.4, 600, 0.5, near * 0.5, "lowpass");
    this.tone(38, 2.2, 0.35 * near + 0.1, "sine", 28);
  }
  /** Rain on the canopy and the ground, faded in and out. */
  rain(level: number, secs = 3) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    if (!this.rainGain) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 2400;
      f.Q.value = 0.35;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.master);
      src.start();
      this.rainGain = g;
    }
    const g = this.rainGain;
    g.gain.cancelScheduledValues(ctx.currentTime);
    g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
    g.gain.linearRampToValueAtTime(level, ctx.currentTime + secs);
  }
  private rainGain?: GainNode;
  private bed?: GainNode;
  private leaves?: GainNode;
  private dread?: GainNode;
  private tension = 0;
  private gustT = 0;
  private bugT = 0;
  private callT = 20;
  private creakT = 8;
  private silenceT = 0;
  private silenceCd = 0;
  private pulseT = 0;
  private crowT = 15;
  private dogT = 50;

  /** The world breathing, every frame. tension 0..1 (how close something is);
   *  pan -1..1 (where it is); crash: metres from the wreck; out: outdoors. */
  atmosphere(dt: number, o: { tension: number; pan: number; crash: number; out: boolean; night: boolean; day?: number; rain?: number; snow?: number }) {
    const ctx = this.ctx;
    if (!ctx || !this.bed || !this.leaves || !this.dread) return;
    const was = this.tension;
    this.tension += (o.tension - this.tension) * Math.min(1, dt * (o.tension > this.tension ? 1.2 : 0.4));
    const T = this.tension;
    const now = ctx.currentTime;
    // the forest goes quiet when something's close; and once, it stops altogether
    this.silenceCd -= dt;
    if (was < 0.7 && T >= 0.7 && this.silenceCd <= 0) {
      this.silenceT = 2.2 + Math.random() * 1.2;
      this.silenceCd = 40;
    }
    this.silenceT = Math.max(0, this.silenceT - dt);
    const bed = this.silenceT > 0 ? 0.05 : 1 - T * 0.65;
    this.bed.gain.setTargetAtTime(o.out ? bed : 0.4, now, this.silenceT > 0 ? 0.08 : 0.6);
    // the recorded world: wind always, trees in gusts, birds by day and insects by
    // night, and both of those hush when something is near
    const day = o.day ?? (o.night ? 0 : 1);
    const wet = o.rain ?? 0;
    const cold = o.snow ?? 0;
    const calm = Math.max(0, 1 - T * 1.8);
    const dayK = Math.min(1, Math.max(0, (day - 0.35) / 0.35));
    const nightK = 1 - Math.min(1, Math.max(0, (day - 0.15) / 0.3));
    this.bedTo("wind", o.out ? 0.85 + wet * 0.4 + cold * 0.3 : 0.35);
    this.bedTo("birds", o.out ? dayK * calm * (1 - wet) * (1 - cold) : 0, 3);
    this.bedTo("crickets", o.out ? nightK * calm * (1 - wet * 0.8) * (1 - cold) : 0, 3);
    this.dread.gain.setTargetAtTime(this.silenceT > 0 ? 0 : Math.max(0, T - 0.3) * 0.09, now, 0.8);
    // gusts through the leaves
    this.gustT -= dt;
    if (this.gustT <= 0) {
      this.gustT = 3 + Math.random() * 6;
      const gust = Math.random();
      this.leaves.gain.setTargetAtTime(0.008 + gust * 0.04, now, 1.5);
      this.bedTo("trees", o.out ? 0.35 + gust * 0.9 : 0.1, 4);
      // a strong gust leans on the trees
      if (o.out && gust > 0.75 && Math.random() < 0.45) {
        const n = (["creak1", "creak2", "creak3"] as const)[Math.floor(Math.random() * 3)];
        this.far(n, 0.1 + Math.random() * 0.12, 2600 + Math.random() * 1800, (Math.random() - 0.5) * 1.6, 0.85 + Math.random() * 0.25, 0.8);
      }
    }
    if (!o.out || this.silenceT > 0) return;
    // insects, only when nothing's near (made up, until the recording is in)
    this.bugT -= dt;
    if (this.bugT <= 0 && o.night && !this.beds.crickets) {
      this.bugT = 0.7 + Math.random() * 0.9;
      if (T < 0.35) {
        const f = 4300 + Math.random() * 900;
        const pan = (Math.random() - 0.5) * 1.4;
        for (let i = 0; i < 3 + Math.floor(Math.random() * 3); i++) this.noise(0.025, f, 18, 0.05 * (1 - T * 2.5), "bandpass", i * 0.055, pan);
      }
    }
    // something far off: an owl, a bird that isn't quite a bird
    this.callT -= dt;
    if (this.callT <= 0) {
      this.callT = 25 + Math.random() * 40;
      if (T < 0.5) {
        this.tone(340, 0.35, 0.025, "sine", 300);
        this.tone(330, 0.5, 0.022, "sine", 290, 0.55);
      }
    }
    // crows somewhere in the daylight; at night, a dog left behind, very far off
    this.crowT -= dt;
    if (this.crowT <= 0) {
      this.crowT = 28 + Math.random() * 55;
      if (T < 0.45 && day > 0.25 && wet < 0.5) {
        const n = 1 + Math.floor(Math.random() * 3);
        const pan = (Math.random() - 0.5) * 1.7;
        for (let i = 0; i < n; i++) this.far((["crow1", "crow2", "crow3"] as const)[Math.floor(Math.random() * 3)], 0.1 + Math.random() * 0.14, 2200 + Math.random() * 2500, pan, 0.92 + Math.random() * 0.14, i * (0.7 + Math.random() * 0.6));
      }
    }
    this.dogT -= dt;
    if (this.dogT <= 0) {
      this.dogT = 70 + Math.random() * 110;
      if (T < 0.3 && nightK > 0.6 && wet < 0.4) {
        const pan = (Math.random() - 0.5) * 1.8;
        const rate = 0.9 + Math.random() * 0.15;
        let at = 0;
        for (let i = 0; i < 2 + Math.floor(Math.random() * 4); i++) {
          this.far((["dog1", "dog2", "dog3", "dog4"] as const)[Math.floor(Math.random() * 4)], 0.05 + Math.random() * 0.04, 900 + Math.random() * 500, pan, rate, at);
          at += 0.38 + Math.random() * 0.45;
        }
      }
    }
    // the wreck, still settling
    this.creakT -= dt;
    if (this.creakT <= 0) {
      this.creakT = 9 + Math.random() * 16;
      if (o.crash < 45) {
        const k = 1 - o.crash / 45;
        if (Math.random() < 0.5) this.tone(72, 1.3, 0.05 * k, "sawtooth", 56);
        else for (let i = 0; i < 2; i++) this.tone(2200 + Math.random() * 600, 0.03, 0.04 * k, "triangle", undefined, i * 0.4);
      }
    }
    // close: its movement, from where it is
    this.pulseT -= dt;
    if (T > 0.55 && this.pulseT <= 0) {
      this.pulseT = 1.6 + Math.random() * 2.5;
      if (Math.random() < 0.6) this.noise(0.12, 520, 0.9, 0.05 + T * 0.08, "lowpass", 0, o.pan);
      else this.noise(0.05, 2200, 3, 0.04 + T * 0.06, "bandpass", 0, o.pan);
    }
  }
  /** One pop of burning wood; call at random intervals near a fire. */
  crackle(gain = 0.2) {
    this.noise(0.03 + Math.random() * 0.04, 1800 + Math.random() * 2400, 1.2, gain, "bandpass");
  }
  private rainG?: GainNode;
  private rainNow = -1;
  /** Rain on everything around you: a hiss with a softer patter under it. */
  rainTo(level: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    if (Math.abs(level - this.rainNow) < 0.02) return;
    this.rainNow = level;
    if (!this.rainG) {
      this.rainG = ctx.createGain();
      this.rainG.gain.value = 0;
      this.synthRain = ctx.createGain();
      this.synthRain.gain.value = 1;
      this.synthRain.connect(this.rainG);
      const hiss = ctx.createBufferSource();
      hiss.buffer = this.noiseBuf;
      hiss.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 1100;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 7500;
      hiss.connect(hp).connect(lp).connect(this.synthRain);
      const patter = ctx.createBufferSource();
      patter.buffer = this.noiseBuf;
      patter.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 420;
      bp.Q.value = 0.7;
      const pg = ctx.createGain();
      pg.gain.value = 0.6;
      patter.connect(bp).connect(pg).connect(this.synthRain);
      this.rainG.connect(this.fx ?? this.master);
      this.wireBeds();
      hiss.start(0, 0.3);
      patter.start(0, 1.1);
    }
    this.rainG.gain.setTargetAtTime(level, ctx.currentTime, 0.6);
    this.synthRain!.gain.value = this.beds.rain ? 0.04 : 0.16;
    this.bedTo("rain", level > 0.02 ? 1 : 0, 2);
  }

  /** Fade the wind bed; near-silence is a tool, not a bug. */
  ambienceTo(level: number, secs = 2) {
    const ctx = this.ctx;
    if (!ctx || !this.ambience) return;
    this.ambience.gain.cancelScheduledValues(ctx.currentTime);
    this.ambience.gain.setValueAtTime(this.ambience.gain.value, ctx.currentTime);
    this.ambience.gain.linearRampToValueAtTime(level, ctx.currentTime + secs);
    // the recordings follow the story's quiet moments too (0.18 is the normal level)
    if (this.worldAmb) {
      const w = this.worldAmb.gain;
      w.cancelScheduledValues(ctx.currentTime);
      w.setValueAtTime(w.value, ctx.currentTime);
      w.linearRampToValueAtTime(Math.min(1.2, level / 0.18), ctx.currentTime + secs);
    }
  }

  /** Alien wind bed. */
  startAmbience() {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf || this.ambience) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 380;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lg = ctx.createGain();
    lg.gain.value = 200;
    lfo.connect(lg).connect(f.frequency);
    const g = ctx.createGain();
    g.gain.value = 0.18;
    this.bed = ctx.createGain();
    this.bed.connect(this.fx ?? this.master);
    this.synthWind = ctx.createGain();
    src.connect(f).connect(g).connect(this.synthWind).connect(this.bed);
    src.start();
    lfo.start();
    // trees: a rustle under the wind, in gusts
    const leaves = ctx.createBufferSource();
    leaves.buffer = this.noiseBuf;
    leaves.loop = true;
    const lf = ctx.createBiquadFilter();
    lf.type = "bandpass";
    lf.frequency.value = 1700;
    lf.Q.value = 0.5;
    this.leaves = ctx.createGain();
    this.leaves.gain.value = 0.02;
    this.leavesTrim = ctx.createGain();
    leaves.connect(lf).connect(this.leaves).connect(this.leavesTrim).connect(this.bed);
    leaves.start(0, 0.7);
    // under everything when it's close: a low pressure, felt more than heard
    const sub = ctx.createOscillator();
    sub.frequency.value = 41;
    const sub2 = ctx.createOscillator();
    sub2.frequency.value = 61.3;
    this.dread = ctx.createGain();
    this.dread.gain.value = 0;
    sub.connect(this.dread);
    sub2.connect(this.dread);
    this.dread.connect(this.master);
    sub.start();
    sub2.start();
    // Low drone
    const drone = ctx.createOscillator();
    drone.frequency.value = 43.65;
    const dg = ctx.createGain();
    dg.gain.value = 0.05;
    drone.connect(dg).connect(this.master);
    drone.start();
    this.ambience = g;
    this.wireBeds();
  }
}
