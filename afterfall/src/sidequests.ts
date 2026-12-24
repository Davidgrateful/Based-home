// Side stories: three small errands for the people who've been here longest.
// They open once you've left the settlement for the Basin, run alongside the
// main story, and each ends with a few lines you won't hear any other way.
//
//   Teo's name        Teo has forgotten what he was called before the number.
//                     His first band is on the Old Camp post; bring it back.
//   Ines' lanterns    The settlement's lamps came out of the plane's emergency
//                     kits. One kit is still in the wreck.
//   A word for Vance  Dez has never talked to Rhea properly. The relay box at
//                     the mast still works if someone wires it back up.
//
// Progress lives in save.flags ("sq:<id>" = given | got | done), so it
// survives reloads and resets with the save.
import { trustAdd } from "./rhea";
import * as THREE from "three";
import { type Interact, persist, say, sfx, state, toast, voice } from "./ctx";
import { earn } from "./economy";
import { farlands } from "./ctx";
import { save } from "./save";
import * as S from "./script";
import type { Line } from "./script";
import { heightAt, MAST, OC, OLD_CAMP, TRADE } from "./world";

type Step = "given" | "got" | "done";
interface Quest {
  id: string;
  name: string;
  giver: () => THREE.Vector3;
  giverName: string;
  available: () => boolean;
  ask: Line[];
  hint: string;
  /** where the thing is, and what doing it looks like */
  spot: THREE.Vector3;
  spotLabel: string;
  found: Line[];
  back: Line[];
  reward: [number, string];
}

const ground = (x: number, z: number) => new THREE.Vector3(x, heightAt(x, z), z);
const LATE = ["basin", "choir", "finale", "done"];
const afterSettlement = () => !!save.flags.settlementFound && LATE.includes(storyStage());
let storyStage = () => "";
/** The story module tells us its stage (it imports us, so no import back). */
export function bindStage(fn: () => string) {
  storyStage = fn;
}

const QUESTS: Quest[] = [
  {
    id: "teo",
    name: "Teo's name",
    giver: () => farlands.teo.pos,
    giverName: "Teo",
    available: afterSettlement,
    ask: S.SQ_TEO_ASK,
    hint: "Find Teo's first band on the post at the Old Camp.",
    // hung on a nail a little way down from the post (its own prompt, not the post's)
    spot: ground(OLD_CAMP.x + OC.post[0] + 1.4, OLD_CAMP.z + OC.post[1] + 1.2),
    spotLabel: "Take the band that still reads",
    found: S.SQ_TEO_FOUND,
    back: S.SQ_TEO_BACK,
    reward: [10, "Teo pressed shards into your hand and wouldn't take them back."],
  },
  {
    id: "ines",
    name: "Ines' lanterns",
    giver: () => farlands.ines.pos,
    giverName: "Ines",
    available: afterSettlement,
    ask: S.SQ_INES_ASK,
    hint: "Bring the last emergency kit from the plane wreck.",
    spot: ground(-14, 27),
    spotLabel: "Pull the emergency kit out of the wreck",
    found: S.SQ_INES_FOUND,
    back: S.SQ_INES_BACK,
    reward: [8, "Ines kept the lamps and gave you what was in the kit's lining."],
  },
  {
    id: "dez",
    name: "A word for Vance",
    // beside his table (the table itself is the trade prompt)
    giver: () => ground(TRADE.x + 2.2, TRADE.z - 0.6),
    giverName: "Dez",
    available: () => afterSettlement() && !!save.flags.dezKnown,
    ask: S.SQ_DEZ_ASK,
    hint: "Wire the relay box at the mast back up.",
    spot: ground(MAST.x - 2, MAST.z - 3),
    spotLabel: "Wire the relay back up",
    found: S.SQ_DEZ_FOUND,
    back: S.SQ_DEZ_BACK,
    reward: [12, "Dez slid a pouch across the table. 'For the call.'"],
  },
];

const stepOf = (q: Quest) => save.flags["sq:" + q.id] as Step | undefined;
function setStep(q: Quest, s: Step) {
  save.flags["sq:" + q.id] = s;
  persist();
}
export const sideProgress = () => QUESTS.map((q) => ({ name: q.name, step: stepOf(q) ?? null, hint: q.hint }));

// a small prop at each spot, there until it's been taken
const props = new Map<string, THREE.Object3D>();
function buildProps(scene: THREE.Scene) {
  const make = (q: Quest) => {
    const g = new THREE.Group();
    if (q.id === "teo") {
      const b = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.013, 6, 14), new THREE.MeshStandardMaterial({ color: 0xd8c27a, roughness: 0.6 }));
      b.position.y = 1.1;
      g.add(b);
    } else if (q.id === "ines") {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.3), new THREE.MeshStandardMaterial({ color: 0xc8462e, roughness: 0.7 }));
      box.position.y = 0.11;
      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.004, 0.035), new THREE.MeshBasicMaterial({ color: 0xf2f2ee }));
      cross.position.y = 0.223;
      const cross2 = cross.clone();
      cross2.rotation.y = Math.PI / 2;
      g.add(box, cross, cross2);
    } else {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.2), new THREE.MeshStandardMaterial({ color: 0x5a6058, roughness: 0.8, metalness: 0.3 }));
      box.position.y = 0.6;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6), new THREE.MeshStandardMaterial({ color: 0x3a3c3a }));
      pole.position.y = 0.4;
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), new THREE.MeshBasicMaterial({ color: 0x3a1010 }));
      led.position.set(0.1, 0.72, 0.105);
      led.name = "led";
      g.add(pole, box, led);
    }
    g.position.copy(q.spot);
    scene.add(g);
    props.set(q.id, g);
  };
  for (const q of QUESTS) make(q);
  sync();
}
/** Show each prop only while it's waiting to be found (the relay stays, lit). */
function sync() {
  for (const q of QUESTS) {
    const g = props.get(q.id);
    if (!g) continue;
    const s = stepOf(q);
    if (q.id === "dez") {
      const led = g.getObjectByName("led") as THREE.Mesh | undefined;
      if (led) (led.material as THREE.MeshBasicMaterial).color.set(s === "got" || s === "done" ? 0x5af07a : 0x3a1010);
    } else g.visible = s !== "got" && s !== "done";
  }
}

let busy = false;
async function talk(lines: Line[]) {
  busy = true;
  voice.interrupt();
  await say(lines);
  busy = false;
}

let list: Interact[] | null = null;
export function sideInteracts(scene: THREE.Scene): Interact[] {
  if (list) return list;
  buildProps(scene);
  list = [];
  for (const q of QUESTS) {
    // the giver: asks, and later hears how it went
    list.push({
      pos: q.giver,
      r: 2.6,
      label: () => (stepOf(q) === "got" ? `Give it to ${q.giverName}` : `Talk to ${q.giverName}`),
      when: () => state.mode === "story" && q.available() && !busy && (!stepOf(q) || stepOf(q) === "got"),
      run: async () => {
        if (!stepOf(q)) {
          setStep(q, "given");
          toast(`Side story: ${q.name}. ${q.hint}`, 5200);
          sfx.click();
          await talk(q.ask);
        } else {
          setStep(q, "done");
          trustAdd(1);
          sync();
          await talk(q.back);
          earn(q.reward[0], q.reward[1]);
          toast(`Side story complete: ${q.name}`, 3600);
        }
      },
    });
    // the errand itself
    list.push({
      pos: () => q.spot,
      r: 2.2,
      label: q.spotLabel,
      when: () => state.mode === "story" && stepOf(q) === "given",
      run: async () => {
        setStep(q, "got");
        sync();
        sfx.click();
        toast(`Take it back to ${q.giverName}.`, 3600);
        await talk(q.found);
      },
    });
  }
  return list;
}

/** For testing. */
export const _quests = QUESTS;
