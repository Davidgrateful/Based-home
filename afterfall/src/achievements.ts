// Achievements: seventeen marks of what you've done, kept in save.flags
// ("ach:<id>"). Most are read off the save once a second; the Warden's two
// are told to us by the fight. Story ones stay hidden until earned, so the
// list on the title screen doesn't give anything away.
import { sideProgress } from "./sidequests";
import { save, persist, MEMORIES } from "./save";
import { FILES } from "./files";
import { ECHOES } from "./script";
import { state } from "./ctx";

interface Ach {
  id: string;
  name: string;
  desc: string;
  secret?: boolean;
  check?: () => boolean;
}

const sideDone = () => sideProgress().filter((q) => q.step === "done").length;
const filesFound = () => FILES.filter((f) => save.flags["mf:" + f.id]).length;
const deaths = () => Number(save.flags.deaths ?? 0);

export const ACHIEVEMENTS: Ach[] = [
  { id: "awake", name: "Out of the dark", desc: "Climb out of the ambulance.", check: () => state.mode === "story" && state.exited },
  { id: "file1", name: "Restricted", desc: "Read a Meridian file.", check: () => filesFound() >= 1 },
  { id: "files", name: "Paper trail", desc: "Find all ten Meridian files.", check: () => filesFound() >= FILES.length },
  { id: "echoes", name: "Whole again", desc: "Find every Echo.", check: () => save.echoes.length >= ECHOES.length },
  { id: "teo", name: "Teodor", desc: "Give Teo his name back.", secret: true, check: () => save.flags["sq:teo"] === "done" },
  { id: "side", name: "Good neighbour", desc: "Finish every side story.", check: () => sideDone() >= sideProgress().length },
  { id: "warden", name: "Riboflavin", desc: "Reach Noah.", secret: true },
  { id: "untouched", name: "Steady hands", desc: "Beat the Warden without falling once in the fight.", secret: true },
  { id: "ending", name: "Patient 10001", desc: "See the story through.", secret: true, check: () => save.storyDone },
  { id: "marks", name: "Fresh paint", desc: "Fall three times. The ambulance keeps count.", check: () => deaths() >= 3 },
  { id: "hush", name: "Hush", desc: "Meet the Unspoken.", check: () => !!save.flags["met:unspoken"] },
  { id: "memory", name: "Remembered", desc: "Raise a Memory as far as it goes.", check: () => MEMORIES.some((m) => save.mem[m.id] >= m.max) },
  { id: "night5", name: "Five dawns", desc: "Reach night 5 in The Long Night.", check: () => save.bestNight >= 5 },
  { id: "night10", name: "The long night", desc: "Reach night 10 in The Long Night.", check: () => save.bestNight >= 10 },
  { id: "ng1", name: "Again", desc: "Finish New Game+.", check: () => save.ngCleared >= 1 },
  { id: "ng3", name: "And again", desc: "Finish New Game+ on cycle 3.", check: () => save.ngCleared >= 3 },
  { id: "all", name: "Everything they buried", desc: "Earn every other achievement.", check: () => ACHIEVEMENTS.every((a) => a.id === "all" || has(a.id)) },
];

export const has = (id: string) => !!save.flags["ach:" + id];
export const achProgress = () => `${ACHIEVEMENTS.filter((a) => has(a.id)).length}/${ACHIEVEMENTS.length}`;

// --- the banner: bottom right, a few seconds, one at a time ---
let banner: HTMLElement | null = null;
const queue: Ach[] = [];
let showing = false;
function showNext() {
  if (showing || !queue.length) return;
  const a = queue.shift()!;
  if (!banner) {
    banner = document.createElement("div");
    banner.id = "ach";
    document.body.appendChild(banner);
  }
  banner.innerHTML = `<span class="ach-k">Achievement</span><b></b><span class="ach-d"></span>`;
  banner.querySelector("b")!.textContent = a.name;
  banner.querySelector(".ach-d")!.textContent = a.desc;
  showing = true;
  banner.classList.add("show");
  onUnlock?.();
  setTimeout(() => {
    banner!.classList.remove("show");
    setTimeout(() => {
      showing = false;
      showNext();
    }, 500);
  }, 4200);
}
/** The game hands us a sound to play when one is earned. */
export let onUnlock: (() => void) | undefined;
export function setUnlockSound(fn: () => void) {
  onUnlock = fn;
}

export function unlock(id: string, quiet = false) {
  if (has(id)) return;
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a) return;
  save.flags["ach:" + id] = true;
  persist();
  if (!quiet) {
    queue.push(a);
    showNext();
  }
}

let next = 0;
/** Read the save for anything newly earned (about once a second, real time). */
export function achTick(quiet = false) {
  const now = performance.now();
  if (!quiet && now < next) return;
  next = now + 1000;
  for (const a of ACHIEVEMENTS) if (a.check && !has(a.id) && a.check()) unlock(a.id, quiet);
}

// --- the Warden fight ---
let fightDeaths = -1;
export function bossFightStart() {
  // a retry is the same fight: only the first entry sets the count
  if (fightDeaths < 0) fightDeaths = deaths();
}
export function bossFightWon() {
  unlock("warden");
  if (fightDeaths === deaths()) unlock("untouched");
  fightDeaths = -1;
}

// --- the list, from the title screen ---
export function openAchievements(onClose: () => void) {
  let el = document.getElementById("achs");
  if (!el) {
    el = document.createElement("div");
    el.id = "achs";
    document.body.appendChild(el);
  }
  const rows = ACHIEVEMENTS.map((a) => {
    const got = has(a.id);
    const hide = a.secret && !got;
    return `<li class="${got ? "got" : ""}"><span class="ach-mark">${got ? "✓" : ""}</span><span class="ach-t">${hide ? "Hidden" : esc(a.name)}</span><span class="ach-dd">${hide ? "Keep going." : esc(a.desc)}</span></li>`;
  }).join("");
  el.innerHTML = `<div class="rec-sheet ach-sheet"><div class="rec-head"><span>Meridian Institute</span><span>Subject Record · Achievements</span><span class="rec-stamp">${achProgress()}</span></div><ul>${rows}</ul><div class="mf-hint">Click or press Escape to close</div></div>`;
  el.classList.add("show");
  const close = (e?: Event) => {
    if (e instanceof KeyboardEvent && !["Escape", "Enter", "Space", "KeyE"].includes(e.code)) return;
    el!.classList.remove("show");
    removeEventListener("keydown", close);
    el!.removeEventListener("click", close);
    onClose();
  };
  setTimeout(() => {
    addEventListener("keydown", close);
    el!.addEventListener("click", close);
  }, 250);
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
