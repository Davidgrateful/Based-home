// Settings: one screen, reachable from the title and from pause. Everything is
// kept in this browser and applied the moment you change it, except graphics
// quality, which needs the page to load again.

import { motion } from "./motion";
import type { Sfx } from "./audio";
import type { Music } from "./music";
import type { Voice } from "./voice";
import type { Input, Player } from "./player";
import type { EnemyManager } from "./enemies";
import { padSettings } from "./controls";

const KEY = "afterfall.settings";

/** What you can rebind, and the key each starts on. */
export const ACTIONS: [code: string, label: string][] = [
  ["KeyW", "Forward"],
  ["KeyS", "Back"],
  ["KeyA", "Left"],
  ["KeyD", "Right"],
  ["ShiftLeft", "Sprint"],
  ["Space", "Jump"],
  ["KeyC", "Dodge"],
  ["KeyZ", "Crouch"],
  ["KeyF", "Attack"],
  ["KeyE", "Interact"],
  ["KeyQ", "Medkit"],
  ["KeyG", "Quick tool"],
  ["KeyH", "Eat / drink"],
  ["Tab", "Lock on"],
  ["KeyI", "Case"],
  ["KeyM", "Map"],
  ["KeyP", "Photo mode"],
];

export type Difficulty = "story" | "normal" | "hard";
const DIFF: Record<Difficulty, { hp: number; dmg: number; label: string; note: string }> = {
  story: { hp: 0.65, dmg: 0.5, label: "Story", note: "Enemies go down faster and hit softer." },
  normal: { hp: 1, dmg: 1, label: "Survivor", note: "The game as it's meant to be played." },
  hard: { hp: 1.3, dmg: 1.45, label: "Afterfall", note: "Tougher bodies, heavier blows." },
};

export interface Settings {
  gfx: "auto" | "low" | "high";
  mouseSens: number;
  padSens: number;
  invertY: boolean;
  fov: number;
  subs: number;
  master: number;
  music: number;
  effects: number;
  voices: number;
  difficulty: Difficulty;
  rumble: boolean;
  /** damp camera shake, sway and flashes */
  calm: boolean;
  /** how much of the HUD shows: all of it, the essentials, or none */
  hud: "full" | "minimal" | "off";
  /** scale of the HUD's corners (objective, vitals, weapon) */
  hudSize: number;
  /** the diamond that points at where you're going */
  marker: boolean;
  /** camera-turn motion blur (desktop picture only; off under reduced motion) */
  blur: boolean;
  compass: boolean;
  minimap: boolean;
  /** sun flare and a little colour fringing at the frame's edge (desktop) */
  lens: boolean;
  /** action code → the physical key it's on now (only the ones you changed) */
  binds: Record<string, string>;
}

const DEFAULTS: Settings = {
  gfx: "auto",
  mouseSens: 1,
  padSens: 1,
  invertY: false,
  fov: 68,
  subs: 1,
  master: 0.8,
  music: 1,
  effects: 1,
  voices: 1,
  difficulty: "normal",
  rumble: true,
  calm: typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
  hud: "full",
  hudSize: 1,
  marker: true,
  blur: true,
  compass: true,
  minimap: true,
  lens: true,
  binds: {},
};

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return { ...DEFAULTS, ...raw, binds: { ...(raw.binds ?? {}) } };
  } catch {
    return { ...DEFAULTS, binds: {} };
  }
}
export const settings: Settings = load();
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* private mode: settings last this visit only */
  }
};

/** Graphics choice as quality.ts reads it at start-up. */
export function savedGfx(): "auto" | "low" | "high" {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}").gfx ?? "auto";
  } catch {
    return "auto";
  }
}

export const keyName = (code: string) =>
  code
    .replace(/^Key|^Digit/, "")
    .replace(/^Arrow/, "")
    .replace("ShiftLeft", "Shift")
    .replace("ShiftRight", "R-Shift")
    .replace("ControlLeft", "Ctrl")
    .replace("AltLeft", "Alt");

interface Systems {
  sfx: Sfx;
  music: Music;
  voice: Voice;
  input: Input;
  player: Player;
  enemies: EnemyManager;
}
let sys: Systems | null = null;

function apply() {
  if (!sys) return;
  sys.sfx.setMaster(settings.master);
  sys.sfx.setEffects(settings.effects);
  sys.music.volume = settings.music;
  sys.voice.volume = settings.voices;
  sys.input.sens = settings.mouseSens;
  sys.input.invertY = settings.invertY;
  sys.player.baseFov = settings.fov;
  padSettings.lookSens = settings.padSens;
  padSettings.invertY = settings.invertY;
  padSettings.rumble = settings.rumble;
  motion.k = settings.calm ? 0.2 : 1;
  document.body.classList.toggle("calm", settings.calm);
  const d = DIFF[settings.difficulty];
  sys.enemies.difficulty.hp = d.hp;
  sys.enemies.difficulty.dmg = d.dmg;
  document.documentElement.style.setProperty("--sub-scale", String(settings.subs));
  document.documentElement.style.setProperty("--hud-scale", String(settings.hudSize));
  document.body.classList.toggle("hud-min", settings.hud === "minimal");
  document.body.classList.toggle("hud-off", settings.hud === "off");
  document.body.classList.toggle("no-marker", !settings.marker);
}

// --- key remapping: a key you moved arrives as the key the game expects ---
let rebinding: ((code: string) => void) | null = null;
function physicalToAction(code: string): string | null | undefined {
  for (const [action, phys] of Object.entries(settings.binds)) if (phys === code) return action;
  // a default key whose action moved elsewhere does nothing now
  if (settings.binds[code] && settings.binds[code] !== code) return null;
  return undefined;
}
function remapListener(e: KeyboardEvent) {
  if (!e.isTrusted) return;
  if (rebinding && e.type === "keydown") {
    e.preventDefault();
    e.stopImmediatePropagation();
    rebinding(e.code);
    return;
  }
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  const to = physicalToAction(e.code);
  if (to === undefined) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  if (to) dispatchEvent(new KeyboardEvent(e.type, { code: to, key: to, repeat: e.repeat, bubbles: true }));
}

// --- the screen ---
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, kids: (Node | string)[] = []) => {
  const n = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) n.className = cls;
  Object.assign(n, rest);
  for (const k of kids) n.append(k);
  return n;
};

let screen: HTMLElement;
let onClose: () => void = () => {};

function slider(label: string, get: () => number, set: (v: number) => void, min: number, max: number, step: number, fmt: (v: number) => string) {
  const out = el("output", { cls: "st-val", textContent: fmt(get()) });
  const r = el("input", { type: "range", min: String(min), max: String(max), step: String(step), value: String(get()) });
  r.setAttribute("aria-label", label);
  r.addEventListener("input", () => {
    set(Number(r.value));
    out.textContent = fmt(Number(r.value));
    apply();
    save();
  });
  return el("label", { cls: "st-row" }, [el("span", { cls: "st-l", textContent: label }), r, out]);
}

function choice<T extends string>(label: string, opts: [T, string][], get: () => T, set: (v: T) => void, note?: (v: T) => string) {
  const row = el("div", { cls: "st-row st-choice" });
  const btns = el("div", { cls: "st-seg" });
  const noteEl = el("p", { cls: "st-note" });
  const paint = () => {
    for (const b of btns.children) b.classList.toggle("on", (b as HTMLElement).dataset.v === get());
    noteEl.textContent = note ? note(get()) : "";
  };
  for (const [v, t] of opts) {
    const b = el("button", { cls: "st-opt", textContent: t, type: "button" });
    b.dataset.v = v;
    b.addEventListener("click", () => {
      set(v);
      apply();
      save();
      paint();
    });
    btns.append(b);
  }
  paint();
  row.append(el("span", { cls: "st-l", textContent: label }), btns);
  const wrap = el("div", { cls: "st-group" }, [row]);
  if (note) wrap.append(noteEl);
  return wrap;
}

function toggle(label: string, get: () => boolean, set: (v: boolean) => void) {
  return choice(label, [["off", "Off"], ["on", "On"]], () => (get() ? "on" : "off"), (v) => set(v === "on"));
}

function bindRows() {
  const box = el("div", { cls: "st-binds" });
  const paint = () => {
    box.replaceChildren();
    for (const [code, label] of ACTIONS) {
      const now = settings.binds[code] ?? code;
      const b = el("button", { cls: "st-key", type: "button", textContent: keyName(now) });
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        b.textContent = "Press a key…";
        b.classList.add("wait");
        rebinding = (phys) => {
          rebinding = null;
          if (phys !== "Escape") {
            // a key can only do one thing: whatever had it gets this action's old key
            const old = settings.binds[code] ?? code;
            for (const [other] of ACTIONS) {
              if (other !== code && (settings.binds[other] ?? other) === phys) {
                if (old === other) delete settings.binds[other];
                else settings.binds[other] = old;
              }
            }
            if (phys === code) delete settings.binds[code];
            else settings.binds[code] = phys;
            save();
          }
          paint();
        };
      });
      box.append(el("div", { cls: "st-row" }, [el("span", { cls: "st-l", textContent: label }), b]));
    }
    const reset = el("button", { cls: "btn", type: "button", textContent: "Reset keys" });
    reset.addEventListener("click", () => {
      settings.binds = {};
      save();
      paint();
    });
    box.append(reset);
  };
  paint();
  return box;
}

function build() {
  const tabs: [string, () => HTMLElement[]][] = [
    [
      "Game",
      () => [
        choice<Difficulty>("Difficulty", (Object.keys(DIFF) as Difficulty[]).map((k) => [k, DIFF[k].label]), () => settings.difficulty, (v) => (settings.difficulty = v), (v) => DIFF[v].note),
        slider("Subtitle size", () => settings.subs, (v) => (settings.subs = v), 0.8, 1.6, 0.1, (v) => `${Math.round(v * 100)}%`),
        toggle("Vibration", () => settings.rumble, (v) => (settings.rumble = v)),
        toggle("Reduced motion", () => settings.calm, (v) => (settings.calm = v)),
      ],
    ],
    [
      "HUD",
      () => [
        choice<Settings["hud"]>(
          "HUD",
          [["full", "Full"], ["minimal", "Minimal"], ["off", "Off"]],
          () => settings.hud,
          (v) => (settings.hud = v),
          (v) => (v === "full" ? "Everything on screen." : v === "minimal" ? "Objective, health and stamina only." : "Nothing but prompts, subtitles and the boss bar. Pain still shows at the screen's edge."),
        ),
        slider("HUD size", () => settings.hudSize, (v) => (settings.hudSize = v), 0.8, 1.4, 0.05, (v) => `${Math.round(v * 100)}%`),
        toggle("Objective marker", () => settings.marker, (v) => (settings.marker = v)),
        toggle("Compass", () => settings.compass, (v) => (settings.compass = v)),
        toggle("Corner map", () => settings.minimap, (v) => (settings.minimap = v)),
      ],
    ],
    [
      "Controls",
      () => [
        slider("Mouse sensitivity", () => settings.mouseSens, (v) => (settings.mouseSens = v), 0.3, 2.5, 0.05, (v) => v.toFixed(2)),
        slider("Stick sensitivity", () => settings.padSens, (v) => (settings.padSens = v), 0.3, 2.5, 0.05, (v) => v.toFixed(2)),
        toggle("Invert look", () => settings.invertY, (v) => (settings.invertY = v)),
        bindRows(),
      ],
    ],
    [
      "Picture",
      () => {
        const need = el("p", { cls: "st-note", textContent: "" });
        const reload = el("button", { cls: "btn", type: "button", textContent: "Reload to apply", hidden: true });
        reload.addEventListener("click", () => location.reload());
        const start = settings.gfx;
        const g = choice<Settings["gfx"]>(
          "Graphics",
          [
            ["auto", "Auto"],
            ["low", "Low"],
            ["high", "High"],
          ],
          () => settings.gfx,
          (v) => {
            settings.gfx = v;
            reload.hidden = v === start;
            need.textContent = v === start ? "" : "Takes effect when the game loads again. Your progress is saved.";
          },
          (v) => (v === "auto" ? "Low on phones and tablets, high on computers." : v === "low" ? "Faster: no shadows, fewer plants, lower resolution." : "Sharp shadows, dense forest. Needs a decent graphics card."),
        );
        return [
          g,
          slider("Field of view", () => settings.fov, (v) => (settings.fov = v), 55, 90, 1, (v) => `${v}°`),
          toggle("Motion blur", () => settings.blur, (v) => (settings.blur = v)),
          toggle("Lens flare and fringing", () => settings.lens, (v) => (settings.lens = v)),
          need,
          reload,
        ];
      },
    ],
    [
      "Sound",
      () => [
        slider("Master", () => settings.master, (v) => (settings.master = v), 0, 1, 0.05, (v) => `${Math.round(v * 100)}`),
        slider("Music", () => settings.music, (v) => (settings.music = v), 0, 1, 0.05, (v) => `${Math.round(v * 100)}`),
        slider("Effects", () => settings.effects, (v) => (settings.effects = v), 0, 1, 0.05, (v) => `${Math.round(v * 100)}`),
        slider("Voices", () => settings.voices, (v) => (settings.voices = v), 0, 1, 0.05, (v) => `${Math.round(v * 100)}`),
      ],
    ],
  ];
  const nav = el("div", { cls: "st-tabs" });
  nav.setAttribute("role", "tablist");
  const body = el("div", { cls: "st-body" });
  const show = (i: number) => {
    for (const [j, b] of [...nav.children].entries()) b.classList.toggle("on", i === j);
    body.replaceChildren(...tabs[i][1]());
  };
  tabs.forEach(([name], i) => {
    const b = el("button", { cls: "st-tab", type: "button", textContent: name });
    b.addEventListener("click", () => show(i));
    nav.append(b);
  });
  const done = el("button", { cls: "btn primary", type: "button", textContent: "Done" });
  done.addEventListener("click", closeSettings);
  screen = el("section", { id: "settings", cls: "screen" }, [
    el("div", { cls: "scrim" }),
    el("div", { cls: "col wide" }, [el("p", { cls: "kicker", textContent: "Settings" }), el("h2", { textContent: "Options" }), nav, body, el("div", { cls: "actions" }, [done])]),
  ]);
  screen.addEventListener("click", (e) => e.stopPropagation());
  document.body.append(screen);
  show(0);
}

export function openSettings(then: () => void) {
  onClose = then;
  screen.classList.add("show");
  (screen.querySelector(".st-tab") as HTMLElement | null)?.focus();
}
export function closeSettings() {
  rebinding = null;
  screen.classList.remove("show");
  onClose();
}
export const settingsOpen = () => screen?.classList.contains("show") ?? false;

export function initSettings(s: Systems) {
  sys = s;
  addEventListener("keydown", remapListener, true);
  addEventListener("keyup", remapListener, true);
  addEventListener("keydown", (e) => {
    if (e.code === "Escape" && settingsOpen() && !rebinding) closeSettings();
  });
  build();
  apply();
}
