// The open world: two kilometres a side, with the crash valley untouched at
// its heart. This file is geography only (no three.js scene work): how big the
// world is, where the roads run, and how the land outside the valley rises
// and falls. world.ts's terrain() hands its valley height through shapeOuter(),
// which leaves the valley sheet alone and shapes everything beyond it.

/** Half the world's side (m). The world is a square, centred on Z0 in z. */
export const HALF = 1000;
export const Z0 = 80;
/** The valley's own terrain sheet (world.ts builds it); nothing here touches it
 *  except the road that leaves its southern edge. */
export const CORE = { minX: -210, maxX: 210, minZ: -210, maxZ: 370 } as const;

/** How far past the Basin's rim its closed edge holds you, until it opens. */
export const BASIN_GATE = 8;

/** The evacuation road: a four-lane highway across the whole south. */
export const HW_Z = -600;
export const HW_HALF = 8; // asphalt half-width
export const HW_BED = 15; // levelled ground half-width (asphalt + shoulders)
/** The old service track from the valley's south edge down to the highway. */
export const ACCESS: [number, number][] = [
  [12, -150],
  [16, -205],
  [24, -280],
  [38, -370],
  [52, -470],
  [58, -560],
  [60, HW_Z],
];
/** The Brandt farm, out on the south-west farmland: the house's front door
 *  faces south, down its own lane to the highway. */
export const FARM = { x: -540, z: -330 } as const;
/** The farm lane, from the highway up to the yard. */
export const LANE: [number, number][] = [
  [-468, HW_Z],
  [-474, -560],
  [-492, -480],
  [-516, -410],
  [-534, -362],
  [-540, -344],
];
/** The story sites out in the world (stories 4 onward): each is graded to a
 *  level pad of radius r, cleared of trees, beaten earth in the middle. */
export const SITES = {
  lookout: { x: -720, z: 260, r: 20 },
  quarry: { x: 560, z: -220, r: 34 },
  transmitter: { x: 700, z: 400, r: 28 },
  chapel: { x: -330, z: 640, r: 26 },
  motel: { x: 640, z: -528, r: 30 },
  orchard: { x: -300, z: -430, r: 36 },
  medevac: { x: 380, z: 640, r: 22 },
  gym: { x: -120, z: -740, r: 30 },
  boathouse: { x: -560, z: 520, r: 18 },
  sawmill: { x: 760, z: 60, r: 30 },
  substation: { x: -700, z: -100, r: 26 },
  hospital: { x: 300, z: -400, r: 30 },
  drivein: { x: -640, z: -520, r: 44 },
  railyard: { x: 520, z: 160, r: 40 },
  observatory: { x: -760, z: 820, r: 24 },
  barracks: { x: -300, z: -690, r: 30 },
  longtable: { x: 130, z: -470, r: 26 },
} as const;
/** The lake beside the boathouse: a bowl, the water level a little under the pad. */
export const LAKE = { x: -560, z: 470, r: 46, depth: 4.5 } as const;
const SITE_LIST = Object.values(SITES);
export const siteDist = (x: number, z: number) => {
  let best = Infinity;
  for (const s of SITE_LIST) best = Math.min(best, Math.hypot(x - s.x, z - s.z) - s.r);
  return best;
};

/** Where a county road crosses the highway on an overpass (its x). */
export const OVERPASS_X = 230;
export const OVERPASS_H = 7.2;

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How far (x, z) lies outside the valley sheet (0 inside it). */
export function outsideCore(x: number, z: number) {
  const dx = Math.max(CORE.minX - x, 0, x - CORE.maxX);
  const dz = Math.max(CORE.minZ - z, 0, z - CORE.maxZ);
  return Math.hypot(dx, dz);
}
export const inCore = (x: number, z: number, pad = 0) =>
  x > CORE.minX + pad && x < CORE.maxX - pad && z > CORE.minZ + pad && z < CORE.maxZ - pad;
/** Inside the walkable world (the edge hills rise into a wall before this). */
export const inWorld = (x: number, z: number, pad = 0) => Math.abs(x) < HALF - pad && Math.abs(z - Z0) < HALF - pad;

function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return { d: Math.hypot(x - ax - dx * t, z - az - dz * t), t };
}
/** Distance to the farm lane. */
export function laneDist(x: number, z: number) {
  if (Math.abs(x - FARM.x) > 140 || z > FARM.z + 40 || z < HW_Z - 20) return Infinity;
  let best = Infinity;
  for (let i = 1; i < LANE.length; i++) best = Math.min(best, segDist(x, z, LANE[i - 1][0], LANE[i - 1][1], LANE[i][0], LANE[i][1]).d);
  return best;
}
/** Distance from the middle of the farmyard. */
export const yardDist = (x: number, z: number) => Math.hypot(x - FARM.x - 12, z - FARM.z - 8);
/** Distance to the service track, and how far along it (0 at the valley, 1 at the highway). */
// the track's segment lengths and bounds, worked out once: the ground height
// asks this thousands of times a frame while the open world streams in
let ACC_LEN: number[] | null = null;
let ACC_TOTAL = 0;
let ACC_BOX = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
const _acc = { d: 0, along: 0 };
/** (The result object is reused: read it before the next call.) */
export function accessDist(x: number, z: number) {
  if (!ACC_LEN) {
    ACC_LEN = [];
    for (let i = 0; i < ACCESS.length - 1; i++) ACC_LEN.push(Math.hypot(ACCESS[i + 1][0] - ACCESS[i][0], ACCESS[i + 1][1] - ACCESS[i][1]));
    ACC_TOTAL = ACC_LEN.reduce((a, b) => a + b, 0);
    const xs = ACCESS.map((p) => p[0]);
    const zs = ACCESS.map((p) => p[1]);
    ACC_BOX = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
  }
  // far from the whole track: the distance to its bounds is a safe lower bound,
  // and every caller only cares within a few tens of metres
  const bx = Math.max(ACC_BOX.minX - x, 0, x - ACC_BOX.maxX);
  const bz = Math.max(ACC_BOX.minZ - z, 0, z - ACC_BOX.maxZ);
  const far = Math.hypot(bx, bz);
  if (far > 60) {
    _acc.d = far;
    _acc.along = 0;
    return _acc;
  }
  let best = Infinity;
  let along = 0;
  let acc = 0;
  for (let i = 0; i < ACCESS.length - 1; i++) {
    const ax = ACCESS[i][0];
    const az = ACCESS[i][1];
    const dx = ACCESS[i + 1][0] - ax;
    const dz = ACCESS[i + 1][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) {
      best = d;
      along = (acc + t * ACC_LEN[i]) / ACC_TOTAL;
    }
    acc += ACC_LEN[i];
  }
  _acc.d = best;
  _acc.along = along;
  return _acc;
}
/** Distance to the county road that crosses the highway on the overpass. */
export const countyDist = (x: number, z: number) => (Math.abs(z - HW_Z) < 260 ? Math.abs(x - OVERPASS_X) : Infinity);

/** The broad land outside the valley: long hills, the ridge in the north-west
 *  rising toward the old observatory, flatter farmland in the south-west. */
function land(x: number, z: number) {
  const hills = Math.sin(x * 0.0047 + 1.3) * 14 + Math.cos(z * 0.0041) * 12 + Math.sin((x - z) * 0.0021) * 18 + Math.sin(x * 0.011 + z * 0.007) * 4 + Math.sin(x * 0.031 - z * 0.023) * 1.2;
  const ridge = (1 - smooth(150, 850, Math.hypot(x + 900, z - 980))) * 85;
  const farm = 1 - smooth(140, 380, Math.hypot(x + 540, z + 330));
  return hills * (1 - farm * 0.8) + ridge;
}
/** The ground without its small bumps (the valley's long waves plus the
 *  outer hills): what a road is graded to. */
function grade(x: number, z: number) {
  const w = smooth(10, 170, outsideCore(x, z));
  const hills = Math.sin(x * 0.0047 + 1.3) * 14 + Math.cos(z * 0.0041) * 12 + Math.sin((x - z) * 0.0021) * 18;
  const farm = 1 - smooth(140, 380, Math.hypot(x + 540, z + 330));
  const valley = Math.sin(x * 0.021) * 5 + Math.cos(z * 0.017) * 5 - 5;
  return valley + w * hills * (1 - farm * 0.8);
}
const edgeRise = (x: number, z: number) => (1 - smooth(0, 170, Math.min(HALF - Math.abs(x), HALF - Math.abs(z - Z0)))) * 60;

/** The highway's surface height at x (it runs straight along HW_Z). */
export function highwayY(x: number) {
  return grade(x, HW_Z) + edgeRise(x, HW_Z);
}
/** The overpass deck height. */
export const overpassY = () => highwayY(OVERPASS_X) + OVERPASS_H;
/** The farmyard's level ground. */
export const farmY = () => grade(FARM.x + 12, FARM.z + 8) + edgeRise(FARM.x, FARM.z);

/** A site's pad height. */
export function siteY(k: keyof typeof SITES) {
  const s = SITES[k];
  return grade(s.x, s.z) + edgeRise(s.x, s.z);
}
export const lakeLevel = () => siteY("boathouse") - 0.9;

/** The valley's height in, the world's height out. */
export function shapeOuter(x: number, z: number, g: number) {
  const w = smooth(10, 170, outsideCore(x, z));
  let h = w > 0 ? g + w * land(x, z) : g;
  h += edgeRise(x, z);
  // the service track: a graded bed, easing into the highway at its south end
  const a = accessDist(x, z);
  if (a.d < 12) {
    const k = 1 - smooth(3.5, 12, a.d);
    const bed = grade(x, z) + edgeRise(x, z);
    h += (bed - h) * k;
  }
  // the farm lane follows the lie of the land; the yard is levelled
  const ld = laneDist(x, z);
  if (ld < 9) {
    const k = 1 - smooth(2.5, 9, ld);
    h += (grade(x, z) + edgeRise(x, z) - h) * k;
  }
  const yd = yardDist(x, z);
  if (yd < 80) h += (farmY() - h) * (1 - smooth(52, 80, yd));
  // story sites: level pads easing back into the land over 22 m
  for (const k in SITES) {
    const st = SITES[k as keyof typeof SITES];
    const d = Math.hypot(x - st.x, z - st.z);
    if (d < st.r + 22) h += (siteY(k as keyof typeof SITES) - h) * (1 - smooth(st.r, st.r + 22, d));
  }
  // the lake: a bowl under the water line, shelving from the shore
  const ld2 = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (ld2 < LAKE.r + 10) {
    const floor = lakeLevel() - LAKE.depth * (1 - smooth(0, LAKE.r, ld2));
    const k = 1 - smooth(LAKE.r - 6, LAKE.r + 10, ld2);
    h += (Math.min(h, floor + 0.6) - h) * k;
    if (ld2 < LAKE.r - 4) h = Math.min(h, floor);
  }
  // the highway: a level bed, then the county road's embankments up to the overpass
  const dz = Math.abs(z - HW_Z);
  if (dz < HW_BED + 14) {
    const k = 1 - smooth(HW_BED, HW_BED + 14, dz);
    h += (highwayY(x) - h) * k;
  }
  const cd = countyDist(x, z);
  if (cd < 16) {
    const k = 1 - smooth(5, 16, cd);
    // ramps rise toward the bridge; under the deck the highway stays clear.
    // The step up to the deck is buried mid-way into the abutment block (its
    // face is at HW_BED + 3), so the ground mesh's slope across it stays
    // inside the concrete and the shoulder in front of the wall stays flat.
    const UNDER = HW_BED + 7.5;
    const ramp = smooth(150, 26, dz);
    const target = dz < UNDER ? highwayY(x) : highwayY(OVERPASS_X) + OVERPASS_H * ramp;
    h += (target - h) * k * (dz < UNDER ? 0 : 1);
  }
  return h;
}

/** The valley grows its own forest: inside its old circle and around the
 *  Basin. Everything else is the open world's. */
export const valleyOwns = (x: number, z: number) => Math.hypot(x, z - 20) < 208 || Math.hypot(x, z - 262) < 95;

/** Where the outer forest grows (0..1): patchy woods, thinner on the farmland,
 *  none on roads, the highway or the steepest edge hills. */
export function forestDensity(x: number, z: number) {
  if (!inWorld(x, z, 20) || valleyOwns(x, z)) return 0;
  if (Math.abs(z - HW_Z) < HW_BED + 6) return 0;
  if (accessDist(x, z).d < 7 || countyDist(x, z) < 9 || laneDist(x, z) < 6 || yardDist(x, z) < 85) return 0;
  if (siteDist(x, z) < 26 || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 8) return 0;
  const patch = smooth(-0.2, 0.55, Math.sin(x * 0.009 + Math.sin(z * 0.006) * 2.2) * Math.cos(z * 0.011 - x * 0.004) + Math.sin(x * 0.027 + z * 0.019) * 0.35);
  const farm = 1 - smooth(160, 420, Math.hypot(x + 540, z + 330));
  return patch * (1 - farm * 0.85);
}

/** How much undergrowth the ground outside the valley carries (0 on roads). */
export function outerGrow(x: number, z: number) {
  if (!inWorld(x, z, 10)) return 0;
  const hw = smooth(HW_HALF + 2, HW_HALF + 7, Math.abs(z - HW_Z));
  const tr = smooth(2.5, 5, accessDist(x, z).d);
  const co = smooth(3.5, 7, countyDist(x, z));
  const la = smooth(1.8, 3.5, laneDist(x, z));
  // the yard is beaten earth; grass comes back past the fences
  const ya = smooth(20, 34, yardDist(x, z));
  const si = smooth(-6, 8, siteDist(x, z));
  const lk = smooth(LAKE.r - 2, LAKE.r + 3, Math.hypot(x - LAKE.x, z - LAKE.z));
  return hw * tr * co * la * ya * si * lk;
}

/** A tint for the ground outside the valley (r, g, b multipliers on the floor). */
export function outerTint(x: number, z: number, out: { r: number; g: number; b: number }) {
  const farm = 1 - smooth(160, 420, Math.hypot(x + 540, z + 330));
  const ridge = 1 - smooth(200, 700, Math.hypot(x + 900, z - 980));
  out.r = 0.62 + farm * 0.28 + ridge * 0.12;
  out.g = 0.66 + farm * 0.18 + ridge * 0.06;
  out.b = 0.6 + ridge * 0.14;
  return out;
}

/** Named places in the open world, for the map and region cards. */
export const PLACES = {
  highway: { x: 0, z: HW_Z, name: "The Evacuation Road" },
  overpass: { x: OVERPASS_X, z: HW_Z, name: "The Overpass" },
  ridge: { x: -820, z: 900, name: "The Ridge" },
  farms: { x: -540, z: -330, name: "The Farmland" },
} as const;
