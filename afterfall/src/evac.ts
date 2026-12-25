// STORY: THE EVACUATION ROAD. Open world, south of the valley.
// The whole county drove west the night it happened and got as far as
// Checkpoint 3. One school bus turned round: its driver counted thirty-one
// children on and thirty off, and went back east for the one missing. She's
// still on the overpass, at the rail, counting. The boy's backpack is at her
// feet, and the tag on it says he was safe all along.
//
// Progress lives in save.flags: evac = log | done, plus evacArrive,
// evacDrawings, evacLunch, evacSeen, evacRosa = waiting | told.

import * as THREE from "three";
import { type Interact, persist, player, say, sfx, state, toast, voice, world } from "./ctx";
import { choose } from "./choice";
import { reward } from "./economy";
import { BUS_AISLE, BUS_LOG, BUS_X, BUS_Z, inBus } from "./highway";
import { showNote } from "./history";
import { mutate } from "./monsters";
import { HW_Z, OVERPASS_X, overpassY } from "./open";
import { Person } from "./people";
import { trustAdd } from "./rhea";
import { save } from "./save";
import * as S from "./script";
import { heightAt } from "./world";

/** Where she stands: the west rail of the bridge, looking back down the road. */
const ROSA = new THREE.Vector3(OVERPASS_X - 3.55, overpassY(), HW_Z + 4.2);
const BAG = new THREE.Vector3(OVERPASS_X - 2.85, overpassY(), HW_Z + 4.9);
const LUNCH_X = 176;
const LUNCH_Z = HW_Z + 9.4;
const LUNCH = () => new THREE.Vector3(LUNCH_X, heightAt(LUNCH_X, LUNCH_Z), LUNCH_Z);

const available = () => state.mode === "story" && !!save.flags.settlementFound;
const logRead = () => save.flags.evac === "log" || save.flags.evac === "done";

let busy = false;
async function talk(lines: S.Line[]) {
  busy = true;
  voice.interrupt();
  await say(lines);
  busy = false;
}

let rosa: Person | null = null;
let bag: THREE.Group | null = null;
let lunch: THREE.Group | null = null;

function build() {
  const scene = world.scene;
  // Rosa: a cardigan over a district polo, lanyard, grey under the skin now
  const p = new Person({ sex: "f", skin: 2, tint: 0x9c9a94, hair: "buns", hairColor: 0x4a4440, top: 0x3a5a78, sleeves: true, pants: 0x2a2a30, shoes: 0x1c1915, jacket: 0x6a5a4a, width: 1.02 });
  mutate(p, "hollow");
  p.root.position.copy(ROSA);
  p.root.rotation.y = -Math.PI / 2; // facing west, down the road
  scene.add(p.root);
  rosa = p;
  pose();

  // the backpack: small, red, a reflective strip
  bag = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0xa8322a, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.16), red);
  body.position.y = 0.18;
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.12, 0.17), new THREE.MeshStandardMaterial({ color: 0x7a2420, roughness: 0.8 }));
  flap.position.y = 0.33;
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.172), new THREE.MeshStandardMaterial({ color: 0xd8d8d0, roughness: 0.3, emissive: 0x202020 }));
  strip.position.y = 0.14;
  bag.add(body, flap, strip);
  bag.position.copy(BAG);
  bag.rotation.set(0, 0.5, 0.18);
  scene.add(bag);

  // the lunchbox, on the shoulder where she dropped it
  lunch = new THREE.Group();
  const tin = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.1), new THREE.MeshStandardMaterial({ color: 0x2a7a9a, roughness: 0.4, metalness: 0.5 }));
  tin.position.y = 0.05;
  tin.rotation.z = Math.PI / 2 - 0.2;
  const tape = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.004, 0.04), new THREE.MeshStandardMaterial({ color: 0xe8e0c8, roughness: 0.9 }));
  tape.position.set(0, 0.142, 0);
  lunch.add(tin, tape);
  lunch.position.copy(LUNCH());
  lunch.rotation.y = 0.7;
  scene.add(lunch);
}

/** Standing at the rail, or sat down at last against the parapet. */
function pose() {
  if (!rosa) return;
  if (save.flags.evacRosa === "told" || save.flags.overEnd === "rosa") {
    rosa.setBase("sit", 1, 0);
    rosa.root.position.set(ROSA.x + 0.45, ROSA.y - 0.42, ROSA.z);
    rosa.root.rotation.y = Math.PI / 2; // back to the rail, looking east: home
  } else rosa.setBase("idle", 0.6, 0);
}

let list: Interact[] | null = null;

export const evac = {
  /** Rosa sits down (when the Overpass ends with Sam beside her). */
  repose: () => pose(),
  interacts(): Interact[] {
    if (list) return list;
    list = [
      {
        pos: () => BUS_AISLE,
        r: 2.6,
        label: "Look at the drawings",
        when: () => available() && !busy && !save.flags.evacDrawings && inBus(player.pos),
        run: async () => {
          save.flags.evacDrawings = true;
          persist();
          sfx.click();
          await talk(S.EVAC_DRAWINGS);
        },
      },
      {
        pos: () => BUS_LOG,
        r: 1.9,
        label: "Read the driver's log",
        when: () => available() && !busy && !logRead() && inBus(player.pos),
        run: async () => {
          save.flags.evac = "log";
          persist();
          sfx.click();
          showNote(S.EVAC_LOG_PAGE);
          await talk(S.EVAC_LOG);
          toast("The driver went back east, toward the overpass.", 4200);
        },
      },
      {
        pos: LUNCH,
        r: 2.2,
        label: "Pick up the lunchbox",
        when: () => available() && !busy && logRead() && !save.flags.evacLunch,
        run: async () => {
          save.flags.evacLunch = true;
          persist();
          sfx.click();
          if (lunch) lunch.visible = false;
          await talk(S.EVAC_LUNCHBOX);
        },
      },
      {
        pos: () => BAG,
        r: 2.3,
        label: "Kneel by the backpack",
        when: () => available() && !busy && logRead() && save.flags.evac !== "done",
        run: async () => {
          busy = true;
          voice.interrupt();
          sfx.click();
          showNote(S.EVAC_BAG_PAGE);
          await say(S.EVAC_BAG);
          const pick = await choose("Rosa", "Leave her to wait", "Tell her Sam got home");
          save.flags.evacRosa = pick === 0 ? "waiting" : "told";
          save.flags.evac = "done";
          persist();
          trustAdd(pick === 0 ? 1 : 2);
          if (pick === 1) pose();
          await say(pick === 0 ? S.EVAC_WAIT : S.EVAC_TELL);
          reward("evac");
          toast("Story complete · The Evacuation Road", 4200);
          await say(S.EVAC_END);
          busy = false;
        },
      },
    ];
    return list;
  },

  update(_dt: number) {
    const p = player.pos;
    const near = Math.abs(p.z - HW_Z) < 160 && Math.abs(p.x - OVERPASS_X) < 300;
    if (near && !rosa) build();
    if (rosa) rosa.root.visible = bag!.visible = near;
    if (lunch) lunch.visible = near && !save.flags.evacLunch;
    if (!available() || busy || voice.busy) return;
    // first sight of the road, near the bus
    if (!save.flags.evacArrive && Math.abs(p.z - HW_Z) < 28 && Math.hypot(p.x - BUS_X, p.z - BUS_Z) < 70) {
      save.flags.evacArrive = true;
      persist();
      toast("Story · The Evacuation Road", 3600);
      void talk(S.EVAC_ARRIVE);
      return;
    }
    // Rosa, on the bridge, once you know who she is
    if (logRead() && save.flags.evac !== "done" && !save.flags.evacSeen && Math.hypot(p.x - ROSA.x, p.z - ROSA.z) < 26) {
      save.flags.evacSeen = true;
      persist();
      void talk(S.EVAC_SEE);
    }
  },
};

/** For the map and tests. */
export const evacSpots = { rosa: ROSA, bag: BAG, lunch: LUNCH };
