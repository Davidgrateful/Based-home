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
//   The Empty Chair   Maren keeps a chair for Abel, whose voice calls from the
//                     woods. He's been under stones for years: do you tell her?
//   Patient 4382      Ines asks you to find her band on the wall, and tells you
//                     why going home isn't simple.
//   Nine Years        Dez's log and his old radio calls: hope, then guilt.
//   The Last Band     Oren asks for his brother's band. Under it is one of
//                     yours, and what he remembers depends on how many times
//                     the world has reset.
//
// Progress lives in save.flags ("sq:<id>" = given | got | done), so it
// survives reloads and resets with the save.
import { trustAdd } from "./rhea";
import * as THREE from "three";
import { type Interact, persist, say, sfx, state, toast, voice } from "./ctx";
import { choose } from "./choice";
import { showNote } from "./history";
import { earn } from "./economy";
import { farlands } from "./ctx";
import { save } from "./save";
import * as S from "./script";
import type { Line } from "./script";
import { heightAt, MAST, OC, OLD_CAMP, SETTLEMENT, TRADE } from "./world";
import { WALL_POS } from "./farlands";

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
  found: Line[] | (() => Line[]);
  back: Line[] | (() => Line[]);
  reward: [number, string];
  /** pages shown when you find it */
  note?: string[];
  /** a choice when you bring it back: b's lines replace `back` */
  choice?: { prompt: string; a: string; b: string; backB: Line[]; rewardB: [number, string] };
}
const lines = (l: Line[] | (() => Line[])) => (typeof l === "function" ? l() : l);
const done = (id: string) => save.flags["sq:" + id] === "done";
const S_ = SETTLEMENT;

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
  {
    id: "chair",
    name: "The Empty Chair",
    giver: () => ground(S_.x - 5 + 0.9, S_.z + 3.5 + 0.6),
    giverName: "Maren",
    available: afterSettlement,
    ask: S.SQ_CHAIR_ASK,
    hint: "Find where the voice calls from, past the settlement's north stones.",
    spot: ground(S_.x - 26, S_.z + 24),
    spotLabel: "Look at the cairn",
    found: S.SQ_CHAIR_FOUND,
    back: S.SQ_CHAIR_TRUTH,
    reward: [6, "Maren told you what Abel knew about the towers."],
    choice: { prompt: "What do you tell Maren?", a: "The truth", b: "That you found nothing", backB: S.SQ_CHAIR_KIND, rewardB: [6, "Maren shared her supper by the fire."] },
  },
  {
    id: "ines4382",
    name: "Patient 4382",
    giver: () => farlands.ines.pos,
    giverName: "Ines",
    available: () => afterSettlement() && done("ines"),
    ask: S.SQ_4382_ASK,
    hint: "Find 4382 on the settlement's band wall.",
    spot: WALL_POS.clone(),
    spotLabel: "Look for 4382",
    found: S.SQ_4382_FOUND,
    back: S.SQ_4382_BACK,
    reward: [5, "Ines left her band in your hand."],
  },
  {
    id: "dez9",
    name: "Nine Years of Silence",
    giver: () => ground(TRADE.x + 2.2, TRADE.z - 0.6),
    giverName: "Dez",
    available: () => afterSettlement() && done("dez"),
    ask: S.SQ_DEZ9_ASK,
    hint: "Read Dez's log, under his table.",
    spot: ground(TRADE.x - 1.4, TRADE.z + 1.1),
    spotLabel: "Read Dez's log",
    found: S.SQ_DEZ9_FOUND,
    back: S.SQ_DEZ9_BACK,
    note: S.DEZ_JOURNAL,
    reward: [8, "Dez gave you the log to keep."],
  },
  {
    id: "lastband",
    name: "The Last Wristband",
    giver: () => ground(S_.x + 15, S_.z + 4),
    giverName: "Oren",
    available: afterSettlement,
    ask: S.SQ_LAST_ASK,
    hint: "Find Oren's brother's band by the stones where you came down.",
    spot: ground(-4.4, 20.8),
    spotLabel: "Look in the moss",
    found: () => S.SQ_LAST_FOUND(save.loops),
    back: () => S.SQ_LAST_BACK(save.loops),
    reward: [10, "Oren gave you something for remembering."],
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
      cross.userData.noGlow = true;
      cross.position.y = 0.223;
      const cross2 = cross.clone();
      cross2.rotation.y = Math.PI / 2;
      g.add(box, cross, cross2);
    } else if (q.id === "chair") {
      // a cairn, old and mossy, a band on top
      const st = new THREE.MeshStandardMaterial({ color: 0x4f5a48, roughness: 1, flatShading: true });
      for (let i = 0; i < 5; i++) {
        const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3 - i * 0.045, 0), st);
        s.position.set(Math.sin(i * 2.3) * 0.05, 0.16 + i * 0.24, Math.cos(i * 1.7) * 0.05);
        s.scale.y = 0.6;
        g.add(s);
      }
      const b = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 14), new THREE.MeshStandardMaterial({ color: 0xd8d8d0, roughness: 0.7 }));
      b.position.y = 1.28;
      b.rotation.x = Math.PI / 2;
      g.add(b);
    } else if (q.id === "dez9") {
      const book = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.3), new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.9 }));
      book.position.y = 0.04;
      book.rotation.y = 0.4;
      g.add(book);
    } else if (q.id === "lastband") {
      for (const [x, c] of [[0, 0xe8ecef], [0.09, 0xc9b26a]] as const) {
        const b = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 14), new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));
        b.position.set(x, 0.03, x * 0.6);
        b.rotation.x = Math.PI / 2;
        g.add(b);
      }
    } else if (q.id === "ines4382") {
      return; // the band wall itself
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
  buildChair(scene);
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
    } else if (q.id === "chair") g.visible = !s || s === "given" || s === "got";
    else g.visible = s !== "got" && s !== "done";
  }
  // Maren's empty chair stays by the fire until she hears the truth
  if (chair) chair.visible = save.flags.chairTruth !== true;
}
let chair: THREE.Object3D | null = null;
function buildChair(scene: THREE.Scene) {
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a4532, roughness: 0.95 });
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.44), wood);
  seat.position.y = 0.45;
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 0.04), wood);
  back.position.set(0, 0.72, -0.2);
  g.add(seat, back);
  for (const [x, z] of [[-0.2, -0.19], [0.2, -0.19], [-0.2, 0.19], [0.2, 0.19]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.45, 0.04), wood);
    leg.position.set(x, 0.225, z);
    g.add(leg);
  }
  g.position.copy(ground(S_.x - 6.3, S_.z + 3.1));
  g.rotation.y = Math.atan2(S_.x - g.position.x, S_.z - g.position.z);
  scene.add(g);
  chair = g;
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
          let pick: 0 | 1 = 0;
          if (q.choice) {
            busy = true;
            pick = await choose(q.choice.prompt, q.choice.a, q.choice.b);
            if (q.id === "chair") save.flags.chairTruth = pick === 0;
          }
          setStep(q, "done");
          trustAdd(1);
          sync();
          await talk(pick === 1 && q.choice ? q.choice.backB : lines(q.back));
          const [n, why] = pick === 1 && q.choice ? q.choice.rewardB : q.reward;
          earn(n, why);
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
        if (q.note) showNote(q.note);
        toast(`Take it back to ${q.giverName}.`, 3600);
        await talk(lines(q.found));
      },
    });
  }
  return list;
}

/** For testing. */
export const _quests = QUESTS;
