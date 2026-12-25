// The case: everything you're carrying laid out in a grid, one stack to a
// slot. Pick one to look at it closely; use it; or put two together. The world
// holds its breath while it's open (except in co-op, where it never stops).
//
//   Food + Water      → Ration     eat it anywhere, more than a mouthful heals
//   Water + Fuel      → Medkit     boil the water, wash a dressing
//   Scrap + Batteries → Rattle     wired tin and a buzzer: throw it, and what's
//                                  hunting you goes to listen to it instead
//   Scrap + Fuel      → 2 shells   for the flare gun
//   Scrap + Food      → Snare      set at your feet; holds the first thing in
//   Fuel + Batteries  → Firebomb   thrown: a pool of fire that burns and lights
//   Food + Fuel       → Smoke tin  thrown: a cloud; what's hunting you loses you
//
// G (L3, the tin button on a phone) uses the quick tool without opening the case.
//
// Below the grid, the holster: every weapon you've found. Pick one to hold it,
// or spend a scrap mending it.
import * as THREE from "three";
import { $, enemies, input, player, sfx, state, toast, TOUCH, world } from "./ctx";
import { carryCap, supplies, type Res } from "./survival";
import { net } from "./net";
import { heightAt } from "./world";
import { save } from "./save";
import { ECHOES } from "./script";
import { replayEcho } from "./echo";
import { arsenal, DEFS, WEAPON_ORDER, type WeaponId } from "./weapons";
import { type ToolKind, toolsUpdate, useTool } from "./tools";

type Kind = Res | "med" | "ration" | "rattle" | "flares" | "arrows" | ToolKind;
type Made = "ration" | "rattle" | ToolKind;
const MADE = new Set<Kind>(["ration", "rattle", "snare", "firebomb", "smoke"]);
const isMade = (k: Kind): k is Made => MADE.has(k);

/** What you've made. Lives as long as your supplies do (until you go down). */
export const crafted: Record<Made, number> = { ration: 0, rattle: 0, snare: 0, firebomb: 0, smoke: 0 };
/** What G uses: the last tool you made or used. */
let quick: "rattle" | ToolKind = "rattle";

const INFO: Record<Kind, { name: string; desc: string; icon: string }> = {
  food: { name: "Food", desc: "Tins without labels, a sleeve of crackers. Eat by the fire, or put it with water for a proper meal.", icon: "M8 10h16v14a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2z M8 10q8-4 16 0 M11 15h10" },
  water: { name: "Water", desc: "Bottled, from before. Drink by the fire, boil it with a little fuel to clean a dressing.", icon: "M13 5h6v4l2 3v13a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2V12l2-3z M11 17h10" },
  fuel: { name: "Fuel", desc: "Solid fuel tabs and a splash of something that burns. The fire eats it all night.", icon: "M9 9h14v17H9z M13 5h6v4h-6z M12 15l8 6 M20 15l-8 6" },
  scrap: { name: "Scrap", desc: "Wire, tin, a hinge, bolts. Three rig an alarm around camp. With a battery it makes a noise you can throw.", icon: "M6 22l8-14 4 6 3-4 5 12z M14 8l2 2" },
  batteries: { name: "Batteries", desc: "Keeps the radio alive, mostly. Wire one to a tin and it buzzes for as long as it lasts.", icon: "M10 9h12v17H10z M14 6h4v3h-4z M16 13v8 M13 17h6" },
  med: { name: "Medkit", desc: "A field dressing and what's left of a tube of antiseptic.", icon: "M7 10h18v14H7z M13 7h6v3h-6z M16 13v8 M12 17h8" },
  ration: { name: "Ration", desc: "Food and water together, warm if you were lucky. Eaten anywhere, it puts real strength back.", icon: "M7 14h18l-2 10H9z M10 14q6-7 12 0 M12 10l1-3 M16 10V6 M20 10l-1-3" },
  flares: { name: "Flare shells", desc: "Fat orange shells for the flare gun. Scrap for the case, fuel for the charge.", icon: "M11 8h10v18H11z M11 13h10 M14 4h4v4h-4z M16 17v5" },
  arrows: { name: "Arrows", desc: "Straight shafts, fletched. If one doesn't break, you can pull it out of whatever it hit.", icon: "M6 26 24 8 M18 7h7v7 M6 26l2-6 M6 26l6-2" },
  snare: { name: "Snare", desc: "A wire noose staked down beside a bait tin. Set it at your feet: the first thing that walks into it is held fast and cut. A Brute tears it out.", icon: "M16 22a7 4 0 1 0 0.01 0 M23 22V10 M21 10h4 M14 20h4v3h-4z" },
  firebomb: { name: "Firebomb", desc: "A fuel tin with a battery spark taped to the cap. Thrown, it bursts into a pool of fire that burns what stands in it. The Thing won't cross it.", icon: "M11 12h10v14H11z M13 8h6v4h-6z M16 4c2 2-1 3 1 4 M14 18l2-3 2 3-2 3z" },
  smoke: { name: "Smoke tin", desc: "Wax paper and a fuel tab, damped so it chokes instead of burning. Thrown, it rolls out a thick cloud. Whatever's hunting you near it loses you.", icon: "M11 16h10v10H11z M10 12q3-4 6-1t6-2 M9 8q3-3 6 0t7-1" },
  rattle: { name: "Rattle", desc: "A tin full of bolts with a buzzer wired in. Thrown, it rattles for a while, and what's hunting you goes to find it.", icon: "M11 9h10v16H11z M11 13h10 M11 21h10 M14 16l1 2 2-3 1 2 M21 6l3-2 M21 9l4 0" },
};

const RECIPES: { a: Kind; b: Kind; make: Kind; how: string }[] = [
  { a: "food", b: "water", make: "ration", how: "You heat it up and eat half." },
  { a: "water", b: "fuel", make: "med", how: "Boiled, and a dressing washed and wrung out." },
  { a: "scrap", b: "batteries", make: "rattle", how: "Wired, taped, shaken. It works." },
  { a: "scrap", b: "fuel", make: "flares", how: "Two shells, packed tight. Keep them dry." },
  { a: "scrap", b: "food", make: "snare", how: "Wire twisted to a noose, a tin of crumbs for bait." },
  { a: "fuel", b: "batteries", make: "firebomb", how: "Fuel in the tin, the spark taped to the cap. Careful." },
  { a: "food", b: "fuel", make: "smoke", how: "Packed damp. It'll smoke, not burn." },
];

const count = (k: Kind): number =>
  k === "med" ? player.medkits : isMade(k) ? crafted[k] : k === "flares" || k === "arrows" ? arsenal.s[k] : supplies[k as Res];
const cap = (k: Kind) => (k === "med" ? 9 : isMade(k) ? 3 : k === "flares" ? 9 : k === "arrows" ? 24 : carryCap());
const take = (k: Kind) => {
  if (k === "flares" || k === "arrows") arsenal.addAmmo(k, -1);
  else if (k === "med") player.medkits--;
  else if (isMade(k)) crafted[k]--;
  else supplies[k as Res]--;
};
const give = (k: Kind) => {
  if (k === "flares") arsenal.addAmmo("flares", 2);
  else if (k === "med") player.medkits++;
  else if (isMade(k)) {
    crafted[k]++;
    if (k !== "ration") quick = k;
  } else supplies[k as Res]++;
};
const ORDER: Kind[] = ["med", "ration", "rattle", "firebomb", "smoke", "snare", "flares", "arrows", "food", "water", "fuel", "scrap", "batteries"];
const slots = () => (carryCap() > 5 ? 12 : 8);

let open = false;
let sel = 0;
let combining: Kind | null = null;
/** A weapon picked in the holster (the right side shows it instead of an item). */
let selW: WeaponId | null = null;
let root: HTMLElement;
let wasPaused = false;

function items() {
  return ORDER.filter((k) => count(k) > 0);
}

function svg(path: string, size = 32) {
  return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="${path}"/></svg>`;
}

function render() {
  const list = items();
  sel = Math.min(sel, Math.max(0, list.length - 1));
  const cur = list[sel];
  const n = slots();
  let grid = "";
  for (let i = 0; i < n; i++) {
    const k = list[i];
    if (!k) {
      grid += `<div class="cs-slot empty"></div>`;
      continue;
    }
    const cls = ["cs-slot", i === sel ? "sel" : "", combining === k ? "hold" : "", combining && combining !== k && recipe(combining, k) ? "fits" : ""].join(" ");
    grid += `<button class="${cls}" data-i="${i}">${svg(INFO[k].icon)}<span>${count(k)}</span></button>`;
  }
  const owned = WEAPON_ORDER.filter((w) => arsenal.owns(w));
  const holster = owned
    .map((w) => {
      const d = DEFS[w];
      const k = d.dur ? Math.max(0, arsenal.dur(w)) / d.dur : 1;
      return `<button class="cs-w ${selW === w ? "sel" : ""} ${arsenal.cur === w ? "held" : ""}" data-w="${w}" aria-label="${d.name}">${svg(d.icon, 26)}${d.dur ? `<i style="width:${Math.round(k * 100)}%" class="${k < 0.25 ? "low" : ""}"></i>` : d.ammo ? `<span>${arsenal.s[d.ammo]}</span>` : ""}</button>`;
    })
    .join("");
  if (selW) {
    const d = DEFS[selW];
    const k = d.dur ? Math.max(0, arsenal.dur(selW)) : 0;
    const cond = d.dur ? (k <= 0 ? (d.breaks ? "Broken" : "Dull") : k / d.dur < 0.25 ? "Worn thin" : k / d.dur < 0.6 ? "Used" : "Good") : `${arsenal.s[d.ammo!]} ${d.ammo === "arrows" ? "arrows" : "shells"}`;
    root.innerHTML = `
    <div class="cs-col">
      <p class="kicker">The case</p>
      <div class="cs-grid" style="--cols:4">${Array.from({ length: n }, (_, i) => (list[i] ? `<button class="cs-slot" data-i="${i}">${svg(INFO[list[i]].icon)}<span>${count(list[i])}</span></button>` : `<div class="cs-slot empty"></div>`)).join("")}</div>
      <p class="kicker cs-hol">Weapons</p>
      <div class="cs-holster">${holster}</div>
    </div>
    <div class="cs-col cs-look">
      <div class="cs-big">${svg(d.icon, 112)}</div>
      <h3>${d.name} <span>${cond}</span></h3>
      <p>${d.desc}</p>
      <div class="cs-acts">
        ${arsenal.cur === selW ? `<span class="cs-held">In your hand</span>` : `<button class="btn" data-act="equip">Hold it</button>`}
        ${d.dur && k < d.dur ? `<button class="btn" data-act="repair">Mend (1 scrap, have ${supplies.scrap})</button>` : ""}
      </div>
      <p class="cs-hint">${TOUCH ? "" : "<kbd>1</kbd>–<kbd>5</kbd> or the mouse wheel switch in the field · <kbd>I</kbd> close"}</p>
      <button class="cs-close" data-act="close" aria-label="Close">×</button>
    </div>`;
    return;
  }
  const info = cur ? INFO[cur] : null;
  const usable = cur === "med" || cur === "ration" || cur === "rattle";
  const hint = combining
    ? `Combine <b>${INFO[combining].name}</b> with…`
    : TOUCH
      ? ""
      : `<kbd>Arrows</kbd> choose · <kbd>Enter</kbd> use · <kbd>C</kbd> combine · <kbd>I</kbd> close`;
  root.innerHTML = `
    <div class="cs-col">
      <p class="kicker">The case</p>
      <div class="cs-grid" style="--cols:4">${grid}</div>
      <p class="cs-used">${list.length} / ${n} slots</p>
      ${owned.length > 1 ? `<p class="kicker cs-hol">Weapons</p><div class="cs-holster">${holster}</div>` : ""}
    </div>
    <div class="cs-col cs-look">
      ${
        info && cur
          ? `<div class="cs-big">${svg(info.icon, 112)}</div>
             <h3>${info.name} <span>${count(cur)} / ${cap(cur)}</span></h3>
             <p>${info.desc}</p>
             <div class="cs-acts">
               ${usable ? `<button class="btn" data-act="use">${cur === "rattle" ? "Throw" : "Use"}</button>` : ""}
               <button class="btn" data-act="combine">${combining ? "Cancel" : "Combine"}</button>
             </div>`
          : `<p class="cs-none">Nothing. Search what you find out there.</p>`
      }
      ${save.echoes.length ? `<p class="kicker cs-hol">Echoes</p><ul class="cs-echoes">${[...save.echoes].sort((x, y) => x - y).map((id) => `<li><span>Patient ${ECHOES[id].patient}</span><button class="btn" data-echo="${id}">Replay</button></li>`).join("")}</ul>` : ""}
      <ul class="cs-recipes">${RECIPES.map((r) => `<li class="${count(r.a) && count(r.b) ? "have" : ""}">${INFO[r.a].name} + ${INFO[r.b].name} <span>→</span> ${INFO[r.make].name}</li>`).join("")}</ul>
      <p class="cs-hint">${hint}</p>
      <button class="cs-close" data-act="close" aria-label="Close">×</button>
    </div>`;
}

function recipe(a: Kind, b: Kind) {
  return RECIPES.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));
}

function combineWith(k: Kind) {
  const a = combining;
  combining = null;
  if (!a || a === k) return render();
  const r = recipe(a, k);
  if (!r) {
    toast(`${INFO[a].name} and ${INFO[k].name} don't go together.`, 1800);
    sfx.click();
    return render();
  }
  if (count(r.make) >= cap(r.make)) {
    toast(`You can't carry another ${INFO[r.make].name.toLowerCase()}.`, 1800);
    return render();
  }
  take(r.a);
  take(r.b);
  give(r.make);
  sfx.pickup();
  toast(r.how, 2000);
  sel = items().indexOf(r.make);
  render();
}

function use(k: Kind) {
  if (k === "med") {
    if (player.heal()) {
      sfx.heal();
      toast("Medkit used");
    } else toast("You're not hurt.", 1400);
  } else if (k === "ration") {
    if (player.hp >= player.maxHp && player.stamina >= 99) return toast("You're not hungry.", 1400);
    crafted.ration--;
    player.hp = Math.min(player.maxHp, player.hp + 35);
    player.stamina = 100;
    sfx.heal();
    toast("You eat. It helps.", 1600);
  } else if (k === "rattle" || k === "snare" || k === "firebomb" || k === "smoke") {
    crafted[k]--;
    quick = k;
    toggleCase(false);
    if (k === "rattle") throwRattle();
    else useTool(k);
    return;
  }
  render();
}

// ------------------------------------------------------------------ the rattle
export function throwRattle() {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 10), new THREE.MeshStandardMaterial({ color: 0x77736a, metalness: 0.8, roughness: 0.45 }));
  mesh.castShadow = true;
  world.scene.add(mesh);
  const pos = player.pos.clone().setY(player.pos.y + 1.4);
  const dir = new THREE.Vector3(Math.sin(player.yaw), 0, Math.cos(player.yaw));
  const vel = dir.multiplyScalar(9).setY(4.5);
  let landed = false;
  let life = 9;
  let tick = 0;
  sfx.swing();
  const step = (dt: number) => {
    if (!landed) {
      vel.y -= 14 * dt;
      pos.addScaledVector(vel, dt);
      const g = heightAt(pos.x, pos.z) + 0.06;
      mesh.rotation.x += dt * 14;
      if (pos.y <= g) {
        pos.y = g;
        landed = true;
        mesh.rotation.set(Math.PI / 2, Math.random() * 6, 0);
        enemies.lure = { pos: pos.clone(), t: 8 };
        sfx.from(pos, () => sfx.tin(1));
      }
    } else {
      life -= dt;
      tick -= dt;
      // it buzzes and skitters about on the ground
      if (tick <= 0 && life > 1) {
        tick = 0.22 + Math.random() * 0.2;
        sfx.from(pos, () => sfx.tin(0.45));
        mesh.rotation.y += (Math.random() - 0.5) * 0.8;
      }
    }
    mesh.position.copy(pos);
    if (life > 0) return true;
    world.scene.remove(mesh);
    return false;
  };
  rattles.push(step);
}
const rattles: ((dt: number) => boolean)[] = [];

/** Thrown things in flight or on the ground. Run every frame the world runs. */
export function caseUpdate(dt: number) {
  for (let i = rattles.length - 1; i >= 0; i--) if (!rattles[i](dt)) rattles.splice(i, 1);
  toolsUpdate(dt);
  paintQuick();
}

// ------------------------------------------------------------------ the quick tool
const QUICK: ("rattle" | ToolKind)[] = ["rattle", "firebomb", "smoke", "snare"];
/** The tool G would use now: the last one, else any you're carrying. */
function quickKind() {
  if (crafted[quick] > 0) return quick;
  return QUICK.find((k) => crafted[k] > 0) ?? null;
}
/** G: use the quick tool without opening the case. */
export function useQuickTool() {
  const k = quickKind();
  if (!k) {
    toast("No tools made. Combine supplies in the case (I).", 1800);
    return;
  }
  crafted[k]--;
  quick = k;
  if (k === "rattle") throwRattle();
  else useTool(k);
}
let quickEl: HTMLElement | null = null;
let quickShown = "";
function paintQuick() {
  if (!quickEl) return;
  const k = quickKind();
  const text = k ? `${INFO[k].name} ×${crafted[k]}` : "";
  if (text === quickShown) return;
  quickShown = text;
  quickEl.classList.toggle("show", !!k);
  if (k) quickEl.innerHTML = `${svg(INFO[k].icon, 20)}<span>${text}</span><kbd>G</kbd>`;
}
export const hasQuickTool = () => !!quickKind();

// ------------------------------------------------------------------ open / close
export const caseOpen = () => open;

export function toggleCase(on = !open) {
  if (state.mode === "title" || (on && (state.dead || (state.paused && !open) || document.body.classList.contains("photo")))) return;
  if (on === open) return;
  open = on;
  combining = null;
  selW = null;
  root.classList.toggle("show", open);
  if (open) {
    wasPaused = state.paused;
    if (!net.active) state.paused = true;
    if (!TOUCH) document.exitPointerLock?.();
    sfx.click();
    render();
  } else {
    state.paused = wasPaused && net.active ? state.paused : false;
    if (!TOUCH) input.lock();
  }
}

export function initCase() {
  quickEl = document.createElement("div");
  quickEl.id = "quick-tool";
  document.body.appendChild(quickEl);
  root = document.createElement("div");
  root.id = "case";
  root.className = "screen";
  document.body.appendChild(root);
  root.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest("[data-i],[data-act],[data-w],[data-echo]") as HTMLElement | null;
    if (t?.dataset.echo) {
      toggleCase(false);
      void replayEcho(Number(t.dataset.echo));
      return;
    }
    if (!t) return;
    const list = items();
    if (t.dataset.w) {
      combining = null;
      selW = selW === t.dataset.w ? null : (t.dataset.w as WeaponId);
      sfx.click();
      return render();
    }
    if (selW && t.dataset.act === "equip") {
      arsenal.equip(selW);
      return render();
    }
    if (selW && t.dataset.act === "repair") {
      toast(arsenal.repair(selW, supplies), 1800);
      return render();
    }
    if (t.dataset.i) selW = null;
    if (t.dataset.i) {
      const i = Number(t.dataset.i);
      const k = list[i];
      if (!k) return;
      if (combining) return combineWith(k);
      sel = i;
      sfx.click();
      return render();
    }
    const cur = list[sel];
    if (t.dataset.act === "close") toggleCase(false);
    else if (t.dataset.act === "use" && cur) use(cur);
    else if (t.dataset.act === "combine" && cur) {
      combining = combining ? null : cur;
      render();
    }
  });
  addEventListener("keydown", (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return; // typing a name or a message
    if (e.code === "KeyI" && !e.repeat) return toggleCase();
    if (!open) return;
    const list = items();
    const cols = 4;
    if (e.code === "Escape") toggleCase(false);
    else if (e.code === "ArrowRight") sel = Math.min(list.length - 1, sel + 1);
    else if (e.code === "ArrowLeft") sel = Math.max(0, sel - 1);
    else if (e.code === "ArrowDown") sel = Math.min(list.length - 1, sel + cols);
    else if (e.code === "ArrowUp") sel = Math.max(0, sel - cols);
    else if (e.code === "Enter" && list[sel]) {
      if (combining) return combineWith(list[sel]);
      return use(list[sel]);
    } else if (e.code === "KeyC" && list[sel]) combining = combining ? null : list[sel];
    else return;
    e.preventDefault();
    render();
  });
  if (TOUCH) {
    const b = document.createElement("button");
    b.id = "t-case";
    b.textContent = "Case";
    b.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      toggleCase();
    });
    document.body.appendChild(b);
  }
}
