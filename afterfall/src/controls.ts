// Gamepads. Any standard controller (Xbox, PlayStation, Switch Pro, most
// others): the browser maps them all to one layout. Buttons become the same
// key presses the game already understands, so every system works with a pad
// without knowing it's there; the sticks drive movement and the camera.
//
//   Left stick   move (click to sprint)      Right stick  camera (click: crouch)
//   A / Cross    jump                        B / Circle   dodge
//   X / Square   interact                    Y / Triangle medkit
//   RB, RT       attack                      LB, LT       lock on
//   View/Share   the case                    Start/Options pause
//   D-pad        up: map · down: photo · left/right: choices
//
// In menus (the title, pause, the case, a choice) the d-pad and left stick move
// between buttons, A presses, B backs out.
import type { Input } from "./player";

type Device = "kb" | "pad";
let device: Device = "kb";
let input: Input | null = null;
const held = new Map<number, boolean>();
let sprintLatch = false;
let wroteStick = false;
let navCd = 0;
/** Look sensitivity for the right stick (settings can change it). */
export const padSettings = { lookSens: 1, invertY: false, rumble: true };
/** Called when Start is pressed (pause / resume). */
export let onStart: () => void = () => {};
export const setOnStart = (f: () => void) => (onStart = f);

const BUTTON_KEY: Record<number, string> = {
  0: "Space",
  1: "KeyC",
  2: "KeyE",
  3: "KeyQ",
  4: "Guard", // LB held: the guard (LB + RB shoves); LT still locks on
  5: "KeyF",
  6: "Tab",
  7: "KeyF",
  8: "KeyI",
  10: "KeyG",
  11: "KeyZ",
  12: "KeyM",
  13: "KeyP",
  14: "Digit1",
  15: "Digit2",
};

/** What to print for a key in a prompt, for whichever device you're using. */
export function glyph(code: string): string {
  if (device === "pad") {
    const g: Record<string, string> = { KeyE: "X", KeyQ: "Y", Space: "A", KeyC: "B", Guard: "LB", Digit1: "◀", Digit2: "▶", KeyV: "R3", KeyI: "View", KeyM: "▲", KeyZ: "R3", KeyG: "L3" };
    if (g[code]) return g[code];
  }
  if (code === "Guard") return "Right mouse";
  return code.replace(/^Key|^Digit/, "");
}
export const usingPad = () => device === "pad";

function setDevice(d: Device) {
  if (d === device) return;
  device = d;
  document.body.classList.toggle("pad", d === "pad");
  // prompts already on screen re-label themselves
  for (const k of document.querySelectorAll<HTMLElement>("kbd[data-key]")) k.textContent = glyph(k.dataset.key!);
}

function key(code: string, down: boolean) {
  dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code, key: code, bubbles: true }));
}

let playing = false;
const inMenu = () => !playing || !!document.querySelector(".screen.show, #choice.show, #map.show");

/** Visible, enabled buttons in whatever menu is up, in reading order. */
function menuButtons(): HTMLElement[] {
  const root = document.querySelector<HTMLElement>("#choice.show, #case.show, .screen.show") ?? document.body;
  return [...root.querySelectorAll<HTMLElement>("button, [data-i], a.btn, input[type=range]")].filter((b) => {
    if ((b as HTMLButtonElement).disabled || b.hidden) return false;
    const r = b.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== "hidden";
  });
}

function moveFocus(dx: number, dy: number) {
  const list = menuButtons();
  if (!list.length) return;
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || !list.includes(cur)) return list[0].focus();
  // nearest button in the pressed direction
  const a = cur.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let best: HTMLElement | null = null;
  let bd = Infinity;
  for (const b of list) {
    if (b === cur) continue;
    const r = b.getBoundingClientRect();
    const x = r.left + r.width / 2 - ax;
    const y = r.top + r.height / 2 - ay;
    const along = x * dx + y * dy;
    if (along <= 2) continue;
    const across = Math.abs(x * dy - y * dx);
    const d = along + across * 2.5;
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  best?.focus();
}

/** Left/right on a focused slider moves the slider instead of the focus. */
function nudge(dir: number) {
  const r = document.activeElement as HTMLInputElement | null;
  if (!r || r.tagName !== "INPUT" || r.type !== "range") return false;
  dir > 0 ? r.stepUp() : r.stepDown();
  r.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

export function initControls(i: Input) {
  input = i;
  addEventListener("keydown", (e) => {
    if (e.isTrusted) setDevice("kb");
  });
  addEventListener("mousedown", () => setDevice("kb"));
  addEventListener("gamepadconnected", () => setDevice("pad"));
}

/** Read the pads; call once a frame before the game reads input. */
export function pollControls(dt: number, inGame: boolean) {
  playing = inGame;
  if (!input || !navigator.getGamepads) return;
  const pad = [...navigator.getGamepads()].find((p) => p && p.connected && p.mapping === "standard") ?? [...navigator.getGamepads()].find((p) => p?.connected);
  if (!pad) return;
  const dead = (v: number) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
  const lx = dead(pad.axes[0] ?? 0);
  const ly = dead(pad.axes[1] ?? 0);
  const rx = dead(pad.axes[2] ?? 0);
  const ry = dead(pad.axes[3] ?? 0);
  const pressed = (b: number) => !!pad.buttons[b] && (pad.buttons[b].pressed || pad.buttons[b].value > 0.5);
  const anyActivity = lx || ly || rx || ry || pad.buttons.some((b) => b.pressed);
  if (anyActivity) setDevice("pad");
  if (device !== "pad") return;

  const menu = inMenu();
  const photo = document.body.classList.contains("photo");
  navCd -= dt;

  for (let b = 0; b < pad.buttons.length; b++) {
    const on = pressed(b);
    const was = held.get(b) ?? false;
    if (on === was) continue;
    held.set(b, on);
    if (menu) {
      if (!on) continue;
      if (b === 0) {
        // press what's focused; if nothing in this menu is, the first A just picks its first button
        const list = menuButtons();
        const cur = document.activeElement as HTMLElement | null;
        if (cur && list.includes(cur)) cur.click();
        else list[0]?.focus();
      }
      else if (b === 1) {
        // back out: the case and the map close on Escape; the pause screen resumes
        if (document.querySelector("#pause.show")) onStart();
        else {
          key("Escape", true);
          key("Escape", false);
        }
      } else if (b === 9) onStart();
      else if (b === 8 && document.querySelector("#case.show")) {
        key("KeyI", true);
        key("KeyI", false);
      }
      else if (b === 12) moveFocus(0, -1);
      else if (b === 13) moveFocus(0, 1);
      else if ((b === 14 || b === 15) && nudge(b === 15 ? 1 : -1)) continue;
      else if (b === 14) moveFocus(-1, 0);
      else if (b === 15) moveFocus(1, 0);
      continue;
    }
    if (b === 9) {
      if (on) onStart();
      continue;
    }
    if (b === 10) {
      // L3: sprint until you let the stick go
      if (on) sprintLatch = !sprintLatch;
      continue;
    }
    if (photo && b === 0) {
      key("Enter", on);
      continue;
    }
    // in the field the d-pad's left and right step through weapons (in a choice it's a menu)
    const code = b === 14 ? "BracketLeft" : b === 15 ? "BracketRight" : BUTTON_KEY[b];
    if (code) key(code, on);
    if (on && (b === 5 || b === 7)) input.attack = true;
    if (b === 5 || b === 7) key("AttackHold", on); // held: the charged blow
    if (on && b === 1) input.dash = true;
  }

  if (menu) {
    // the left stick walks the menu too
    if (navCd <= 0 && (Math.abs(lx) > 0.6 || Math.abs(ly) > 0.6)) {
      navCd = 0.22;
      if (Math.abs(lx) > Math.abs(ly)) {
        if (!nudge(Math.sign(lx))) moveFocus(Math.sign(lx), 0);
      } else moveFocus(0, Math.sign(ly));
    }
    if (wroteStick) input.moveX = input.moveY = 0;
    wroteStick = false;
    return;
  }

  // movement
  if (lx || ly) {
    input.moveX = lx;
    input.moveY = -ly;
    wroteStick = true;
  } else if (wroteStick) {
    input.moveX = input.moveY = 0;
    wroteStick = false;
    sprintLatch = false;
  }
  const sprinting = sprintLatch && Math.hypot(lx, ly) > 0.3;
  if (sprinting !== input.keys.has("ShiftLeft")) key("ShiftLeft", sprinting);
  // camera: a curve so small pushes are fine and full tilt turns fast
  const s = 950 * padSettings.lookSens * dt;
  input.mdx += rx * Math.abs(rx) * s;
  input.mdy += ry * Math.abs(ry) * s * 0.7 * (padSettings.invertY ? -1 : 1);
}

/** A shake in the hands: the pad's motors, or the phone's buzz. 0..1 strength. */
export function rumble(strength: number, ms: number, pattern?: number[]) {
  if (!padSettings.rumble) return;
  const k = Math.max(0, Math.min(1, strength));
  if (device === "pad") {
    const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected);
    const act = (pad as unknown as { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } })?.vibrationActuator;
    act?.playEffect?.("dual-rumble", { duration: ms, strongMagnitude: k, weakMagnitude: Math.min(1, k * 0.6 + 0.2) })?.catch?.(() => {});
    return;
  }
  buzz(pattern ?? Math.round(ms * (0.35 + k * 0.5)));
}

// A phone's motor only knows on and off, so strength becomes length and rhythm.
// Short taps for your own blows, a longer double knock when you're hurt.
const TOUCHSCREEN = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
let lastBuzz = 0;
/** The last pattern sent to the phone (for tests). */
export const haptics = { last: null as number | number[] | null, count: 0, force: false };
function buzz(p: number | number[]) {
  if (!TOUCHSCREEN && !haptics.force) return;
  const now = performance.now();
  if (now - lastBuzz < 70) return; // a flurry of hits shouldn't turn into one long drone
  lastBuzz = now;
  haptics.last = p;
  haptics.count++;
  try {
    navigator.vibrate?.(p);
  } catch {
    /* some browsers (iPhone Safari) have no vibration: the game plays the same without it */
  }
}
