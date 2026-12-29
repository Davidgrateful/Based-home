// Phone and tablet controls. Left thumb: a floating stick (push to the edge
// to sprint). Right thumb: drag anywhere to look, buttons for the actions.
// No pointer lock on touch; a Pause button stands in for Esc.

import { $, cine, enemies, input, player, sfx, state, TOUCH, voice } from "./ctx";
import { net } from "./net";
import { voiceChat } from "./voicechat";
import { hasQuickTool } from "./inventory";

const R = 56; // stick radius in px

const svg = (d: string) =>
  `<svg viewBox="0 0 24 24" width="46%" height="46%" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS: Record<string, string> = {
  // two blades crossed: switch
  swap: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h13l-3-3M20 17H7l3 3"/></svg>',
  // a low figure
  crouch: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="13" cy="6" r="2"/><path d="M12 9l-3 4 4 2-1 5M9 13l-3 2M13 15l4 1"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>',
  // a hatchet
  attack: svg('<path d="M5 19 15 9"/><path d="M13 5c3-1 6 0 7 2-2 0-3 1-4 3l-3-3c0-1 0-1.5 0-2Z"/>'),
  // the haft held level between two fists: the guard
  guard: svg('<path d="M3 10h18"/><path d="M7 7v6M16 7v6"/><path d="M19 7l2 3-2 3"/>'),
  // a push: arrow into a bar
  shove: svg('<path d="M3 12h12"/><path d="m11 7 5 5-5 5"/><path d="M20 5v14"/>'),
  // a roll: an arc with an arrowhead
  dodge: svg('<path d="M19 13a7 7 0 1 1-2.1-5"/><path d="M17.5 3.5 17 8l-4.5-.6"/>'),
  jump: svg('<path d="M12 19V6"/><path d="m6 11 6-6 6 6"/>'),
  // an open hand
  use: svg('<path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12"/><path d="M11 11V5a1.5 1.5 0 0 1 3 0v6"/><path d="M14 11V6.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 6-5.5 6S7 18.5 5.5 16L4 13.5a1.4 1.4 0 0 1 2.3-1.6L8 14"/>'),
  heal: svg('<path d="M12 6v12M6 12h12"/>'),
  tool: svg('<path d="M8 9h8v11H8z M10 5h4v4h-4z M15 4l3-2"/>'),
  talk: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
};

/** A short tick in the hand, where the phone can (Android). */
const buzz = (ms: number) => {
  try {
    navigator.vibrate?.(ms);
  } catch {}
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text = "") {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text) e.textContent = text;
  return e;
}

export function initTouch(onPause: () => void) {
  if (!TOUCH) return;

  const root = el("div", { id: "touch" });
  const stickZone = el("div", { id: "t-stick-zone" });
  const lookZone = el("div", { id: "t-look-zone" });
  const stick = el("div", { id: "t-stick" });
  const knob = el("div", { id: "t-knob" });
  stick.appendChild(knob);
  const btns = el("div", { id: "t-btns" });
  // icons, not words: a thumb finds a shape faster than it reads a label
  const mk = (act: string, label: string) => {
    const b = el("button", { "data-act": act, "aria-label": label });
    b.innerHTML = ICONS[act] ?? "";
    btns.appendChild(b);
    return b;
  };
  const attack = mk("attack", "Swing");
  mk("dodge", "Dodge");
  const guard = mk("guard", "Guard (hold)");
  mk("shove", "Shove");
  mk("jump", "Jump");
  const use = mk("use", "Use");
  const heal = mk("heal", "Heal");
  const talk = mk("talk", "Talk");
  mk("lock", "Lock on");
  const crouch = mk("crouch", "Crouch");
  const swap = mk("swap", "Switch weapon");
  const tool = mk("tool", "Quick tool");
  const pause = el("button", { id: "t-pause", "aria-label": "Pause" }, "Pause");
  root.append(stickZone, lookZone, stick, btns, pause);
  document.body.appendChild(root);
  document.body.appendChild(el("div", { id: "rotate" }, "Turn your phone sideways to play"));
  void attack;

  // ---- stick
  let stickId = -1;
  let ox = 0;
  let oy = 0;
  stickZone.addEventListener("pointerdown", (e) => {
    if (stickId !== -1) return;
    stickId = e.pointerId;
    ox = e.clientX;
    oy = e.clientY;
    stick.style.left = `${ox}px`;
    stick.style.top = `${oy}px`;
    stick.classList.add("on");
    stickZone.setPointerCapture(e.pointerId);
  });
  stickZone.addEventListener("pointermove", (e) => {
    if (e.pointerId !== stickId) return;
    let dx = (e.clientX - ox) / R;
    let dy = (e.clientY - oy) / R;
    const m = Math.hypot(dx, dy);
    if (m > 1) {
      dx /= m;
      dy /= m;
    }
    const dead = m < 0.12;
    input.moveX = dead ? 0 : dx;
    input.moveY = dead ? 0 : -dy;
    stick.classList.toggle("sprint", m >= 0.93);
    knob.style.transform = `translate(${dx * R}px, ${dy * R}px)`;
  });
  const stickUp = (e: PointerEvent) => {
    if (e.pointerId !== stickId) return;
    stickId = -1;
    input.moveX = input.moveY = 0;
    knob.style.transform = "";
    stick.classList.remove("on");
  };
  stickZone.addEventListener("pointerup", stickUp);
  stickZone.addEventListener("pointercancel", stickUp);

  // ---- look
  let lookId = -1;
  let lx = 0;
  let ly = 0;
  lookZone.addEventListener("pointerdown", (e) => {
    if (lookId !== -1) return;
    lookId = e.pointerId;
    lx = e.clientX;
    ly = e.clientY;
    lookZone.setPointerCapture(e.pointerId);
  });
  lookZone.addEventListener("pointermove", (e) => {
    if (e.pointerId !== lookId) return;
    input.mdx += (e.clientX - lx) * 1.7;
    input.mdy += (e.clientY - ly) * 1.3;
    lx = e.clientX;
    ly = e.clientY;
  });
  const lookUp = (e: PointerEvent) => {
    if (e.pointerId === lookId) lookId = -1;
  };
  lookZone.addEventListener("pointerup", lookUp);
  lookZone.addEventListener("pointercancel", lookUp);

  // ---- buttons
  btns.addEventListener("pointerdown", (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    e.preventDefault();
    b.classList.add("down");
    switch (b.dataset.act) {
      case "attack":
        input.attack = true;
        input.keys.add("AttackHold");
        buzz(12);
        break;
      case "dodge":
        input.dash = true;
        buzz(18);
        break;
      case "guard":
        input.keys.add("Guard");
        buzz(8);
        break;
      case "shove":
        input.pressed.add("Shove");
        buzz(16);
        break;
      case "jump":
        input.pressed.add("Space");
        break;
      case "use":
        input.pressed.add("KeyE");
        break;
      case "heal":
        input.pressed.add("KeyQ");
        break;
      case "tool":
        input.pressed.add("KeyG");
        buzz(10);
        break;
      case "swap":
        input.pressed.add("BracketRight");
        buzz(8);
        break;
      case "crouch":
        input.pressed.add("KeyZ");
        buzz(8);
        break;
      case "lock":
        input.pressed.add("Tab");
        buzz(8);
        break;
      case "talk":
        voiceChat.setPtt(true);
        break;
    }
  });
  const release = (e: PointerEvent) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    b.classList.remove("down");
    if (b.dataset.act === "talk") voiceChat.setPtt(false);
    if (b.dataset.act === "guard") input.keys.delete("Guard");
    if (b.dataset.act === "attack") input.keys.delete("AttackHold");
  };
  btns.addEventListener("pointerup", release);
  btns.addEventListener("pointercancel", release);
  btns.addEventListener("pointerleave", release);
  pause.addEventListener("click", onPause);

  // iOS only starts audio inside a touch: resume everything on any tap
  addEventListener(
    "pointerdown",
    () => {
      if (sfx.ctx?.state === "suspended") sfx.ctx.resume().catch(() => {});
      voiceChat.resumeAudio();
      voice.unlock();
    },
    { passive: true },
  );

  // the use pill carries the prompt's words: "Open", "Pick up the pipe"
  const useLabel = el("span");
  use.appendChild(useLabel);
  const promptEl = $("prompt");
  let useText = "";
  const shove = btns.querySelector<HTMLButtonElement>('[data-act="shove"]')!;
  const lock = btns.querySelector<HTMLButtonElement>('[data-act="lock"]')!;
  // the goal sits under the vitals, however tall they are today
  const vitals = document.querySelector<HTMLElement>(".hud-vitals");
  if (vitals && "ResizeObserver" in window) {
    new ResizeObserver(() => {
      const r = vitals.getBoundingClientRect();
      if (r.height > 0) document.body.style.setProperty("--obj-top", `${Math.round(r.bottom + 10)}px`);
    }).observe(vitals);
  }
  // the browser drops fullscreen (a swipe, a notification): ask again on the next
  // tap. On pointerup, where a touch counts as the user's go-ahead (pointerdown
  // doesn't, on Android), never over a menu, and not after the player has left
  // fullscreen twice: then they mean it.
  let fsExits = 0;
  let wasFs = false;
  document.addEventListener("fullscreenchange", () => {
    if (wasFs && !document.fullscreenElement) fsExits++;
    wasFs = !!document.fullscreenElement;
  });
  addEventListener(
    "pointerup",
    () => {
      if (!root.classList.contains("on") || fsExits >= 2) return;
      if (document.fullscreenElement || !document.fullscreenEnabled) return;
      goFullscreen();
    },
    { passive: true },
  );
  let fightK = 0;
  let lastT = performance.now();
  const show = (b: HTMLElement, on: boolean) => b.classList.toggle("gone", !on);

  // per-frame state: show while playing; buttons only when they can be used
  const update = () => {
    requestAnimationFrame(update);
    const overlay = ["shop", "end", "pause", "creator"].some((id) => $(id)?.classList.contains("show"));
    const playing = state.mode !== "title" && !cine.active && !overlay && !state.dead;
    document.body.classList.toggle("playing", state.mode !== "title");
    root.classList.toggle("on", playing);
    if (!playing) return;
    // use: only with something in reach, labelled with what it does
    const ready = promptEl.classList.contains("show");
    show(use, ready);
    if (ready) {
      let t = "";
      promptEl.childNodes.forEach((n) => {
        if ((n as HTMLElement).tagName !== "KBD") t += n.textContent ?? "";
      });
      t = t.replace(/\s+/g, " ").trim() || "Use";
      if (t !== useText) {
        useText = t;
        useLabel.textContent = t;
      }
    }
    // fight buttons with something close (held a moment, so they don't blink)
    // anything alive within lock-on reach (18 m), aware of you or not: a
    // sneaking player wants shove and lock-on too
    let near = false;
    for (const e of enemies.list) {
      if (!e.alive || e.state === "spawn" || !e.model.root.visible) continue;
      if (Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z) < 18) {
        near = true;
        break;
      }
    }
    const now = performance.now();
    fightK = near ? 2.5 : Math.max(0, fightK - Math.min(0.5, (now - lastT) / 1000));
    lastT = now;
    show(shove, fightK > 0);
    show(lock, fightK > 0 || $("lockon")?.dataset.held === "1");
    // the medkit button only when there's something to heal and something to heal with
    show(heal, player.hp < player.maxHp && player.medkits > 0);
    crouch.classList.toggle("on", player.crouched);
    guard.classList.toggle("on", player.guarding);
    tool.hidden = !hasQuickTool();
    swap.hidden = !document.getElementById("weapon")?.classList.contains("show");
    talk.hidden = !net.active || voiceChat.mode === "off";
    talk.classList.toggle("live", voiceChat.transmitting);
  };
  update();
}

/** Go fullscreen and landscape where the browser allows it (Android). */
export function goFullscreen() {
  if (!TOUCH) return;
  const d = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  const p = d.requestFullscreen?.() ?? d.webkitRequestFullscreen?.();
  Promise.resolve(p)
    .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape"))
    .catch(() => {});
}
