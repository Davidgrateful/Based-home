// Character voices. Every scripted line is pre-recorded (tools/voice: a local
// neural TTS pass, treated per character: radio, tape, the Choir...) and
// shipped as a few packs under public/voice, fetched in story order. If a
// line has no recording, or its pack isn't in yet, the browser's own speech
// stands in, with a per-speaker voice, pitch and rate. Subtitles type on for
// every line, and a timer keeps the story moving when nothing can be heard.

import type { Line } from "./script";

export type SpeakerId = "RHEA" | "YOU" | "PILOT" | "DEZ" | "HOLLOW" | "WARDEN" | "CHOIR" | "ECHO" | "INES" | "TEO" | "TRADER" | "WREN" | "RADIO";

interface Speaker {
  name: string;
  color: string;
  pitch: number;
  rate: number;
  prefer: string[];
  radio?: boolean;
  ghost?: boolean;
}

const FEMALE = ["samantha", "zira", "female", "victoria", "karen", "moira", "tessa", "fiona", "aria", "jenny", "libby", "sonia"];
const MALE = ["daniel", "alex", "guy", "male", "david", "mark", "fred", "ryan", "thomas"];

const SPEAKERS: Record<SpeakerId, Speaker> = {
  RHEA: { name: "Rhea", color: "#8fc7bd", pitch: 1.12, rate: 1.03, prefer: FEMALE, radio: true },
  YOU: { name: "You", color: "#e2c48a", pitch: 0.95, rate: 0.98, prefer: MALE },
  PILOT: { name: "Okafor", color: "#a8b3d0", pitch: 0.82, rate: 1.05, prefer: ["fred", ...MALE], radio: true },
  DEZ: { name: "Dez", color: "#c7b98f", pitch: 1.08, rate: 1.16, prefer: ["alex", "ryan", "guy", ...MALE] },
  HOLLOW: { name: "Hollow", color: "#d4887a", pitch: 0.45, rate: 0.82, prefer: MALE },
  WARDEN: { name: "The Warden", color: "#cf5f56", pitch: 0.1, rate: 0.74, prefer: MALE },
  CHOIR: { name: "The Choir", color: "#e6f1f3", pitch: 1.7, rate: 0.68, prefer: ["whisper", ...FEMALE], ghost: true },
  ECHO: { name: "Echo", color: "#a9d6de", pitch: 1.0, rate: 0.9, prefer: [...FEMALE, ...MALE], ghost: true },
  // the Changed: patients who stayed long enough to be rewritten
  INES: { name: "Ines", color: "#7fd3e0", pitch: 0.92, rate: 1.06, prefer: ["moira", "tessa", "fiona", ...FEMALE] },
  TRADER: { name: "The trader", color: "#c7b98f", pitch: 0.94, rate: 1.04, prefer: ["alex", "ryan", "guy", ...MALE] },
  TEO: { name: "Teo", color: "#c9b48e", pitch: 0.62, rate: 0.86, prefer: ["fred", "thomas", ...MALE] },
  // Lowmere: the girl who hid, and the clinic's radio
  WREN: { name: "Wren", color: "#e8d9b0", pitch: 1.55, rate: 0.95, prefer: ["samantha", "aria", "jenny", ...FEMALE], ghost: true },
  RADIO: { name: "Lowmere radio", color: "#b9b2a2", pitch: 0.86, rate: 0.92, prefer: ["daniel", "guy", ...MALE], radio: true },
};

/** Silence between two lines of the same voice, and between two voices (ms). */
const GAP_SAME = 260;
const GAP_TURN = 520;

/** [pack, byte offset, byte length, milliseconds] */
type Clip = [string, number, number, number];
/** Packs in the order the game needs them. */
const PACK_ORDER = ["intro", "common", "story", "night", "echo", "late"];

/** The recorded performances: a manifest, and packs fetched on demand. */
class VoiceBank {
  manifest: Record<string, Clip> | null = null;
  private packs = new Map<string, Promise<ArrayBuffer | null>>();

  async load() {
    try {
      const r = await fetch("./voice/manifest.json");
      if (!r.ok) return;
      this.manifest = await r.json();
      // fetch every pack, one after another, the opening first
      for (const p of PACK_ORDER) await this.pack(p);
    } catch {
      this.manifest = null;
    }
  }

  pack(name: string) {
    let p = this.packs.get(name);
    if (!p) {
      p = fetch(`./voice/${name}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null);
      this.packs.set(name, p);
    }
    return p;
  }

  clip(key: string) {
    return this.manifest?.[key] ?? null;
  }

  /** Decoded audio for a clip, or null if it can't be had within `wait` ms. */
  async audio(ctx: AudioContext, c: Clip, wait: number): Promise<AudioBuffer | null> {
    const pack = await Promise.race([this.pack(c[0]), new Promise<null>((r) => setTimeout(() => r(null), wait))]);
    if (!pack) return null;
    try {
      return await ctx.decodeAudioData(pack.slice(c[1], c[1] + c[2]));
    } catch {
      return null;
    }
  }
}

export class Voice {
  /** Recorded lines (falls back to browser speech line by line). */
  bank = new VoiceBank();
  /** The game's AudioContext (created on the first tap; see audio.ts). */
  audioCtx: () => AudioContext | undefined = () => undefined;
  /** Your lines in the second recorded voice ("Lighter" in the creator). */
  altVoice = false;
  private playing: AudioBufferSourceNode | null = null;
  private out: GainNode | null = null;
  private vol = 1;
  /** Voices loudness, 0..1 (settings). */
  get volume() {
    return this.vol;
  }
  set volume(v: number) {
    this.vol = v;
    if (this.out) this.out.gain.value = v;
  }
  muted = false;
  /** 0..1: how badly the radio is breaking up (Chapter One's night). Radio
   *  lines lose words in the subtitles and drop out in the audio. */
  static = 0;
  /** Called when a radio line starts under static (a hiss to go with it). */
  onStatic?: (amount: number, ms: number) => void;
  /** Substituted for {name} in every line and used as YOUR speaker label. */
  playerName = "Sleeper";
  private voices: SpeechSynthesisVoice[] = [];
  private box: HTMLElement;
  private who: HTMLElement;
  private text: HTMLElement;
  private token = 0;
  private active = 0;
  private typer = 0;
  private queue: Promise<void> = Promise.resolve();
  onLine?: (speaker: SpeakerId, radio: boolean) => void;
  /** Speech starts / the exchange is over: the mix ducks under the voice. */
  onSpeaking?: (on: boolean) => void;
  private lastSpeaker: SpeakerId | null = null;
  private lastEnd = 0;
  private isSpeaking = false;
  private speaking(on: boolean) {
    if (on === this.isSpeaking) return;
    this.isSpeaking = on;
    this.onSpeaking?.(on);
  }

  get busy() {
    return this.active > 0;
  }

  constructor() {
    void this.bank.load();
    this.box = document.getElementById("subtitle")!;
    this.who = document.getElementById("sub-who")!;
    this.text = document.getElementById("sub-text")!;
    if ("speechSynthesis" in window) {
      const load = () => (this.voices = speechSynthesis.getVoices());
      load();
      speechSynthesis.addEventListener?.("voiceschanged", load);
    }
  }

  private pick(s: Speaker): SpeechSynthesisVoice | undefined {
    const en = this.voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
    const pool = en.length ? en : this.voices;
    for (const p of s.prefer) {
      const v = pool.find((v) => v.name.toLowerCase().includes(p));
      if (v) return v;
    }
    return pool[0];
  }

  /** Queue lines; resolves when they have all been spoken (or interrupted). */
  /** Tests only: lines pass at a tenth of reading speed, silently. */
  testFast = false;

  say(lines: Line[]): Promise<void> {
    const t = this.token;
    this.queue = this.queue.then(async () => {
      for (const line of lines) {
        if (t !== this.token) return;
        // room to breathe between lines: a short beat when the same voice goes
        // on, a longer one when someone else answers (a real exchange, not a
        // list being read out)
        if (this.lastSpeaker) {
          const since = performance.now() - this.lastEnd;
          const gap = (line[0] === this.lastSpeaker ? GAP_SAME : GAP_TURN) - since;
          if (gap > 0) await new Promise((r) => setTimeout(r, this.testFast ? gap / 10 : gap));
          if (t !== this.token) return;
        }
        await this.speakOne(line, t);
        this.lastSpeaker = line[0];
        this.lastEnd = performance.now();
      }
      this.speaking(false);
    });
    return this.queue;
  }

  private unlocked = false;
  /** iOS only allows speech after a tap: speak a silent blank inside one. */
  unlock() {
    if (this.unlocked || !("speechSynthesis" in window)) return;
    this.unlocked = true;
    try {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      speechSynthesis.speak(u);
    } catch {}
  }

  /** Drop everything queued or speaking (used on respawn, skip, restart). */
  interrupt() {
    this.token++;
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    try {
      this.playing?.stop();
    } catch {}
    this.playing = null;
    this.box.classList.remove("show");
    clearInterval(this.typer);
    this.active = 0;
    this.queue = Promise.resolve();
    this.lastSpeaker = null;
    this.speaking(false);
  }

  private speakOne([id, raw, opts]: Line, t: number): Promise<void> {
    const s = SPEAKERS[id];
    const radioLine = opts?.radio ?? !!s.radio;
    // the radio is never quite clean: now and then a line breaks up a little anyway
    const noise = radioLine ? Math.max(this.static, Math.random() < 0.14 ? 0.22 : 0) : 0;
    let line = raw.replace(/\{name\}/g, this.playerName);
    if (noise > 0.05) {
      // the words that don't make it through
      const words = line.split(" ");
      line = words.map((w, i) => (i > 0 && Math.random() < noise * 0.45 ? "–" : w)).join(" ");
    }
    const pitch = opts?.pitch ?? s.pitch;
    const rate = opts?.rate ?? s.rate;
    this.who.textContent = (opts?.name ?? (id === "YOU" ? this.playerName : s.name)).replace(/\{name\}/g, this.playerName);
    this.who.style.color = s.color;
    this.box.classList.toggle("radio", opts?.radio ?? !!s.radio);
    this.box.classList.toggle("ghost", !!s.ghost || opts?.fx === "far");
    this.box.classList.add("show");
    this.onLine?.(id, opts?.radio ?? !!s.radio);
    this.active++;

    // a beat of silence, held on screen ("…"): no sound at all
    if (/^[.…\s]+$/.test(raw)) {
      clearInterval(this.typer);
      this.text.textContent = "…";
      return new Promise((resolve) =>
        setTimeout(() => {
          this.active = Math.max(0, this.active - 1);
          resolve();
        }, 2600),
      );
    }

    // the whole line at once, the way film subtitles work: you read at your
    // own pace instead of waiting on a typewriter
    clearInterval(this.typer);
    this.text.textContent = line;
    this.box.classList.remove("swap");
    void this.box.offsetWidth; // restart the fade for a new line
    this.box.classList.add("swap");
    this.speaking(true);
    // nobody should lose a line because the audio was quicker than their eyes
    const readBy = performance.now() + Math.max(1300, line.length * 52);

    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        const hold = Math.max(220, readBy - performance.now());
        setTimeout(() => {
          this.active = Math.max(0, this.active - 1);
          // stay up through the beat before a reply; go once the exchange is over
          setTimeout(() => {
            if (t === this.token && this.active === 0) this.box.classList.remove("show");
          }, GAP_TURN + 120);
          resolve();
        }, hold);
      };
      const radio = opts?.radio ?? !!s.radio;
      const key = `${id}|${radio ? 1 : 0}|${raw}`;
      const clip = (id === "YOU" && this.altVoice ? this.bank.clip(key + "#b") : null) ?? this.bank.clip(key);
      const ctx = this.audioCtx();
      if (clip && (this.muted || !ctx)) {
        // no sound, but the recording knows how long the line really is
        setTimeout(finish, clip[3] + 250);
        return;
      }
      if (clip && ctx) {
        this.bank.audio(ctx, clip, 2500).then((buf) => {
          if (done || t !== this.token) return finish();
          if (!buf) return this.speakTts(line, s, pitch, rate, finish);
          if (!this.out) {
            this.out = ctx.createGain();
            this.out.gain.value = this.vol;
            this.out.connect(ctx.destination);
          }
          const src = ctx.createBufferSource();
          src.buffer = buf;
          if (opts?.fx === "far") {
            // the same voice, from out in the dark: muffled, quieter, trailing
            const lp = ctx.createBiquadFilter();
            lp.type = "lowpass";
            lp.frequency.value = 1300;
            const g = ctx.createGain();
            g.gain.value = 0.42;
            const d = ctx.createDelay(1);
            d.delayTime.value = 0.21;
            const fb = ctx.createGain();
            fb.gain.value = 0.38;
            src.connect(lp).connect(g).connect(this.out);
            g.connect(d).connect(fb).connect(d);
            fb.connect(this.out);
          } else if (noise > 0.05) {
            // drop-outs: the signal fades to almost nothing for a moment, now and then
            const g = ctx.createGain();
            const t0 = ctx.currentTime;
            const n = Math.round(noise * buf.duration * 1.6);
            for (let i = 0; i < n; i++) {
              const at = t0 + 0.3 + Math.random() * Math.max(0.1, buf.duration - 0.6);
              const len = 0.12 + Math.random() * 0.25;
              g.gain.setValueAtTime(1, at);
              g.gain.linearRampToValueAtTime(0.06, at + 0.03);
              g.gain.setValueAtTime(0.06, at + len);
              g.gain.linearRampToValueAtTime(1, at + len + 0.04);
            }
            src.connect(g).connect(this.out);
            this.onStatic?.(noise, buf.duration * 1000);
          } else src.connect(this.out);
          src.onended = () => {
            if (this.playing === src) this.playing = null;
            finish();
          };
          this.playing = src;
          src.start();
          setTimeout(finish, buf.duration * 1000 + 1500); // in case onended never comes
        });
        return;
      }
      this.speakTts(line, s, pitch, rate, finish);
    });
  }

  /** Browser speech, for lines without a recording. */
  private speakTts(line: string, s: Speaker, pitch: number, rate: number, finish: () => void) {
    {
      // Reading-speed fallback; also caps engines whose onend never fires.
      const ms = (Math.max(1600, line.length * 60) / rate) * (this.testFast ? 0.1 : 1);
      const canSpeak = !this.testFast && !this.muted && "speechSynthesis" in window && this.voices.length > 0;
      if (!canSpeak) {
        setTimeout(finish, ms);
        return;
      }
      const u = new SpeechSynthesisUtterance(line);
      const v = this.pick(s);
      if (v) u.voice = v;
      u.pitch = pitch;
      u.rate = rate;
      u.volume = this.vol;
      u.onend = finish;
      u.onerror = finish;
      speechSynthesis.speak(u);
      setTimeout(finish, ms * 2.2 + 1500);
    }
  }

  /** Play one of your lines in the chosen voice (the creator's preview). */
  preview(alt: boolean) {
    this.altVoice = alt;
    this.interrupt();
    void this.say([["YOU", "I'm here. I think. Where's here?"]]);
  }
}
