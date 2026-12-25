import type { Look } from "./models";

// Persistent progress (per browser). Wrapped in try/catch: private windows or
// blocked storage just mean progress isn't kept.

export interface Memory {
  id: keyof Save["mem"];
  name: string;
  desc: string;
  max: number;
  cost: (lvl: number) => number;
}

export interface Save {
  /** Which shape this save is in (SAVE_VERSION when written by this build). */
  v: number;
  name: string; // what's written on your wristband
  look: Look | null; // null until the player has made a character
  storyDone: boolean;
  bank: number; // Rift Shards banked, spent on Memories
  echoes: number[];
  bestNight: number;
  loops: number;
  ngCleared: number; // New Game+ cycles finished
  mem: { skin: number; muscle: number; wind: number; medic: number; sense: number; keeper: number };
  regions: string[]; // region ids the player has walked into
  fog: string; // discovered map cells, base64 bitset (map.ts)
  flags: Record<string, boolean | string>; // one-time story beats and choices
}

// The storage key stays "v1" for good: renaming it would orphan every save.
// The shape's version lives inside the save as `v` instead.
const KEY = "afterfall.save.v1";
/** The last save as it was before a migration touched it, to roll back by hand. */
const BACKUP = "afterfall.save.backup";

/** Bump when the shape changes, and add the step from the old shape below. */
export const SAVE_VERSION = 2;

type Raw = Record<string, unknown>;
/** MIGRATIONS[n] turns a version-n save into version n+1. Never edit a shipped step. */
const MIGRATIONS: Record<number, (s: Raw) => void> = {
  // 1 → 2: saves before versioning. Flags could hold numbers from older
  // builds; they're strings now (the relay count, for one).
  1: (s) => {
    const f = s.flags;
    if (f && typeof f === "object") {
      for (const [k, val] of Object.entries(f as Raw)) {
        if (typeof val === "number") (f as Raw)[k] = String(val);
      }
    }
  },
};

const fresh = (): Save => ({
  v: SAVE_VERSION,
  name: "",
  look: null,
  storyDone: false,
  bank: 0,
  echoes: [],
  bestNight: 0,
  loops: 0,
  ngCleared: 0,
  mem: { skin: 0, muscle: 0, wind: 0, medic: 0, sense: 0, keeper: 0 },
  regions: [],
  fog: "",
  flags: {},
});

const num = (x: unknown, d: number) => (typeof x === "number" && Number.isFinite(x) ? x : d);
const str = (x: unknown, d: string) => (typeof x === "string" ? x : d);

/** Bring any stored save up to this build's shape. Fields that are missing or
 *  the wrong type fall back to a fresh save's, so one bad field can't break a load. */
export function migrate(raw: unknown): { save: Save; from: number } {
  const s: Raw = raw && typeof raw === "object" && !Array.isArray(raw) ? { ...(raw as Raw) } : {};
  const from = num(s.v, 1);
  for (let v = from; v < SAVE_VERSION; v++) MIGRATIONS[v]?.(s);
  const d = fresh();
  const mem = (s.mem && typeof s.mem === "object" ? s.mem : {}) as Raw;
  const flags: Save["flags"] = {};
  if (s.flags && typeof s.flags === "object") {
    for (const [k, val] of Object.entries(s.flags as Raw)) if (typeof val === "string" || typeof val === "boolean") flags[k] = val;
  }
  const out: Save = {
    // a save from a newer build keeps its number, so this build never claims it
    v: Math.max(from, SAVE_VERSION),
    name: str(s.name, d.name),
    look: s.look && typeof s.look === "object" ? (s.look as Look) : null,
    storyDone: s.storyDone === true,
    bank: num(s.bank, 0),
    echoes: Array.isArray(s.echoes) ? s.echoes.filter((x): x is number => typeof x === "number") : [],
    bestNight: num(s.bestNight, 0),
    loops: num(s.loops, 0),
    ngCleared: num(s.ngCleared, 0),
    mem: {
      skin: num(mem.skin, 0),
      muscle: num(mem.muscle, 0),
      wind: num(mem.wind, 0),
      medic: num(mem.medic, 0),
      sense: num(mem.sense, 0),
      keeper: num(mem.keeper, 0),
    },
    regions: Array.isArray(s.regions) ? s.regions.filter((x): x is string => typeof x === "string") : [],
    fog: str(s.fog, ""),
    flags,
  };
  return { save: out, from };
}

export const save: Save = (() => {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw) {
      const { save: s, from } = migrate(JSON.parse(raw));
      // keep the untouched copy whenever the shape changed under it
      if (from !== SAVE_VERSION) localStorage.setItem(BACKUP, raw);
      return s;
    }
  } catch {
    // an unreadable save must not be overwritten by the first autosave: park
    // it where it can be recovered, then fall back to the last backup
    try {
      if (raw) localStorage.setItem(KEY + ".unreadable", raw);
      const old = localStorage.getItem(BACKUP);
      if (old) return migrate(JSON.parse(old)).save;
    } catch {}
  }
  return fresh();
})();

/** The survivor's name, or Rhea's nickname for her sleeping patient. */
export const playerName = () => save.name.trim() || "Sleeper";

export function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {}
}

export function resetSave() {
  Object.assign(save, fresh());
  persist();
}

// "Memories": what leaks through the loop. Permanent upgrades.
export const MEMORIES: Memory[] = [
  { id: "skin", name: "Thick Skin", desc: "+15 max vitals", max: 5, cost: (l) => [15, 30, 50, 75, 110][l] },
  { id: "muscle", name: "Muscle Memory", desc: "+15% axe damage", max: 5, cost: (l) => [20, 40, 65, 95, 130][l] },
  { id: "wind", name: "Second Wind", desc: "+30% stamina regen, cheaper dodges", max: 3, cost: (l) => [15, 35, 60][l] },
  { id: "medic", name: "Field Medic", desc: "+1 medkit at the start of every night", max: 3, cost: (l) => [25, 50, 90][l] },
  { id: "sense", name: "Shard Sense", desc: "Pull shards in from farther away", max: 3, cost: (l) => [10, 25, 45][l] },
  { id: "keeper", name: "Firekeeper", desc: "+30 campfire durability", max: 4, cost: (l) => [15, 30, 50, 80][l] },
];
