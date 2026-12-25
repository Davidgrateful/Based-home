// What's underfoot: picks the footstep sound and how the ground slows you.
import { POND, pondDist } from "./pond";
import { floorFx } from "./world";
import { HW_HALF, HW_Z, laneDist, OVERPASS_X, siteDist, yardDist } from "./open";
import { solidUnder } from "./solids";

export type Footing = "dirt" | "grass" | "needles" | "ash" | "rock" | "wood" | "metal" | "shallow" | "water";

export interface Underfoot {
  kind: Footing;
  /** water over the boot (m) */
  depth: number;
}

/** The plank jetty on the camp side of the pond (see pond.ts). */
function onJetty(x: number, z: number) {
  const bz = POND.z + POND.r + 0.8;
  return Math.abs(x - POND.x) < 0.6 && z < bz + 0.2 && z > bz - 2.0;
}

export function footingAt(x: number, z: number, y: number, region: string | null): Underfoot {
  // on a floor, a deck, a wing: its own sound
  const on = solidUnder(x, z, y);
  if (on) return { kind: on.footing, depth: 0 };
  if (!Number.isNaN(POND.y) && pondDist(x, z) < POND.r + 1) {
    if (onJetty(x, z)) return { kind: "wood", depth: 0 };
    const depth = POND.y - y;
    if (depth > 0.18) return { kind: "water", depth: Math.min(1.2, depth) };
    if (depth > 0.01) return { kind: "shallow", depth };
  }
  // the highway and the county road: asphalt
  if (Math.abs(z - HW_Z) < HW_HALF + 0.5 || (Math.abs(x - OVERPASS_X) < 3.6 && Math.abs(z - HW_Z) < 250)) return { kind: "rock", depth: 0 };
  if (laneDist(x, z) < 2.4 || yardDist(x, z) < 22 || siteDist(x, z) < -4) return { kind: "dirt", depth: 0 };
  const f = floorFx(x, z);
  if (f.basin > 0.55 || region === "scar") return { kind: "rock", depth: 0 };
  if (f.scorch > 0.5) return { kind: "ash", depth: 0 };
  if (region === "blackwood") return { kind: "needles", depth: 0 };
  if (f.dirt > 0.55) return { kind: "dirt", depth: 0 };
  return { kind: "grass", depth: 0 };
}
