// Lowmere's plan: where each building stands in the village's own frame
// (origin at the middle of the street, +z north toward Teo's settlement).
// Kept apart from the builder so the world can keep grass out of the rooms
// without importing the chapter.

export interface Building {
  id: "ashby" | "halloran" | "school" | "white" | "blue" | "green" | "clinic" | "gen";
  /** centre of the floor */
  x: number;
  z: number;
  /** which way the front door faces: +1 east (+x), -1 west, 0 north (+z), 2 south */
  face: 1 | -1 | 0 | 2;
  /** width along the front, depth front to back, wall height */
  w: number;
  d: number;
  h: number;
  /** you can walk in */
  open: boolean;
}

export const BUILDINGS: Building[] = [
  { id: "ashby", x: -9.2, z: 8, face: 1, w: 6.4, d: 5.4, h: 2.6, open: true },
  { id: "halloran", x: 9.2, z: 12.5, face: -1, w: 6.2, d: 5.2, h: 2.55, open: true },
  { id: "school", x: -9.6, z: -9.5, face: 1, w: 7.6, d: 6.0, h: 2.9, open: true },
  { id: "white", x: 9.2, z: -5.5, face: -1, w: 6.0, d: 5.0, h: 2.5, open: false },
  { id: "blue", x: -9.2, z: 22.5, face: 1, w: 5.8, d: 5.0, h: 2.5, open: false },
  { id: "green", x: 9.4, z: 25.5, face: -1, w: 6.0, d: 5.2, h: 2.5, open: false },
  { id: "clinic", x: 0, z: -24, face: 0, w: 10, d: 7, h: 3.1, open: true },
  { id: "gen", x: -12.5, z: 31, face: 1, w: 3.2, d: 2.8, h: 2.3, open: false },
];

/** The street runs north-south down x = 0. */
export const STREET_HALF = 3.2;

/** Is the village-frame point (lx, lz) under a roof (porches included)? */
export function underRoof(lx: number, lz: number, pad = 0.4) {
  for (const b of BUILDINGS) {
    const side = b.face === 1 || b.face === -1;
    const hw = (side ? b.d : b.w) / 2 + pad;
    const hd = (side ? b.w : b.d) / 2 + pad;
    // the porch, 1.7 m out of the front
    const px = b.face === 1 ? 1.7 : b.face === -1 ? -1.7 : 0;
    const pz = b.face === 0 ? 1.7 : b.face === 2 ? -1.7 : 0;
    const minX = b.x - hw + Math.min(0, px);
    const maxX = b.x + hw + Math.max(0, px);
    const minZ = b.z - hd + Math.min(0, pz);
    const maxZ = b.z + hd + Math.max(0, pz);
    if (lx > minX && lx < maxX && lz > minZ && lz < maxZ) return true;
  }
  return false;
}

/** How much grass grows here: none indoors, a little on the trodden street,
 *  the rest gone to seed (six years of nobody mowing). */
export function villageGrow(lx: number, lz: number) {
  if (underRoof(lx, lz)) return 0;
  if (Math.abs(lx) < STREET_HALF && lz > -21 && lz < 33) return 0.12;
  return 0.85;
}
