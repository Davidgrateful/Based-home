// THE MERIDIAN FILES: ten documents the Institute left behind, one at each of
// the places it touched. Read in any order they tell the Transit Programme
// from the brochure to the last flight: who went, who signed, who came back
// wrong, and the one nobody scheduled.
//
// Each is a manila folder on the ground; E opens it as a typed page (the game
// waits while you read). Found files are saved, counted on the HUD, and stay
// readable where you found them.
import * as THREE from "three";
import { $, type Interact, persist, player, scene, sfx, state, TOUCH } from "./ctx";
import { net } from "./net";
import { reward } from "./economy";
import { save } from "./save";
import { ARENA, DEAD_TREE, heightAt, MAST, OLD_CAMP, PYLONS, SCAR, SETTLEMENT, SHED, STATION } from "./world";

interface MFile {
  id: string;
  kind: string;
  title: string;
  body: string[];
  sign?: string;
  where: string;
  at: [number, number];
}

export const FILES: MFile[] = [
  {
    id: "prospectus",
    kind: "Information for families",
    title: "The Transit Programme",
    body: [
      "Your loved one has been asleep for a long time. Medicine has done everything it can for them here.",
      "Meridian's Transit Programme offers something medicine cannot: somewhere else to wake up.",
      "Each subject travels sedated, in the care of a flight nurse, to a recovery site beyond conventional reach. Families are not able to visit. Families are not able to call.",
      "We understand how much we are asking. We ask because we believe they can come back.",
    ],
    where: "The wreck",
    at: [-16, 34],
  },
  {
    id: "consent",
    kind: "Consent form · family copy",
    title: "Subject 0001 · N. Vance",
    body: [
      "I, the undersigned guardian, consent to the transfer of the subject named above into the Meridian Transit Programme.",
      "I understand that the subject may not be returned to me. I understand that no contact will be possible after transit.",
      "I understand that the subject will be the first.",
    ],
    sign: "R. Vance. And in the margin, in the same pen, pressed hard: They said they'd wake you.",
    where: "The Watch",
    at: [STATION.x - 6, STATION.z + 5],
  },
  {
    id: "transit-0001",
    kind: "Transit log",
    title: "0001 · First transit",
    body: [
      "Subject delivered to site. Flight crew returned. Subject not recovered.",
      "Telemetry continuous for eleven months: heart rate steady, sedation long since worn off.",
      "Audio channel carries a voice, the subject's, counting. Engineering calls it an artefact.",
      "Engineering has stopped listening to it.",
    ],
    where: "Outside the stone circle",
    at: [ARENA.x + 30, ARENA.z - 18],
  },
  {
    id: "the-count",
    kind: "Internal memo",
    title: "Re: the Count",
    body: [
      "Subject 0001 is marking each new arrival. His tally matches our manifests exactly, and on two occasions has corrected them.",
      "Until further notice his count is to be treated as the site's ledger.",
      "Do not attempt retrieval. He knows how many of us there are, too.",
    ],
    where: "The dead tree",
    at: [DEAD_TREE.x + 5, DEAD_TREE.z - 4],
  },
  {
    id: "incident-0412",
    kind: "Incident report",
    title: "Returned subject · 0412",
    body: [
      "Subject 0412 walked back into the recovery camp on day nine. Responsive, upright, wearing its band.",
      "It did not speak. It did not blink. When the medic reached for the band it took her arm instead.",
      "Recommend: returned subjects to be designated HOLLOW and not approached. Recommend: the camp be moved.",
      "The camp was not moved. The camp was left.",
    ],
    where: "The Old Camp",
    at: [OLD_CAMP.x + 6, OLD_CAMP.z - 5],
  },
  {
    id: "roster",
    kind: "Flight roster",
    title: "Medevac crews · transfers flown",
    body: [
      "Okafor, pilot: 212 transfers. (The rest of the crew list is torn away.)",
      "Vance, R., flight nurse: 40. Note from scheduling: requested every transit to this site. Requested to stay with each subject until handover. Declined.",
      "Requested access to the 0001 file. Declined.",
    ],
    where: "The mast",
    at: [MAST.x - 4, MAST.z + 5],
  },
  {
    id: "scar",
    kind: "Site survey",
    title: "The blue scar",
    body: [
      "Readings at the scar do not settle. The ground there is warm in the rain and cold in the sun.",
      "Instruments left overnight on the scar recorded the following night twice.",
      "Survey team asked to be rotated out. Survey team was rotated out.",
    ],
    where: "The Blue Scar",
    at: [SCAR.x - 9, SCAR.z + 8],
  },
  {
    id: "changed",
    kind: "Internal memo",
    title: "Subjects who stayed",
    body: [
      "Some subjects do not return wrong. They do not return at all. They adapt: to the light, to the food, to the quiet.",
      "One has been seen keeping a fire. One has been heard singing to the others.",
      "We are no longer certain these are recoveries. We are no longer certain they are ours.",
    ],
    where: "The settlement",
    at: [SETTLEMENT.x + 22, SETTLEMENT.z - 18],
  },
  {
    id: "closure",
    kind: "Notice",
    title: "Programme closure",
    body: [
      "Effective immediately the Transit Programme is closed. Subject 10000 was the final transit.",
      "All remaining flights are cancelled. Site assets are to be abandoned in place.",
      "Families will be informed that their subjects are receiving ongoing care.",
    ],
    where: "The shed",
    at: [SHED.x + 5, SHED.z + 4],
  },
  {
    id: "unscheduled",
    kind: "Flight manifest",
    title: "Unscheduled · 14 MAR",
    body: [
      "No programme number. No authorisation code; the field is blank.",
      "Manifest: one subject, sedated. One flight nurse. Two crew.",
      "Under the signature line, in pencil, smaller than the print:",
      "He asked for the last one. Let him have one more.",
    ],
    where: "The far tower",
    at: [PYLONS[2].x - 8, PYLONS[2].z - 7],
  },
];

export const fileFound = (id: string) => !!save.flags["mf:" + id];
export const filesProgress = () => `${FILES.filter((f) => fileFound(f.id)).length}/${FILES.length}`;
export function renderFilesCount() {
  const el = document.getElementById("file-count");
  if (el) el.textContent = filesProgress();
}

// ---------------------------------------------------------------- the folders
const folderMat = new THREE.MeshStandardMaterial({ color: 0xbfa068, roughness: 0.9 });
const paperMat = new THREE.MeshStandardMaterial({ color: 0xe4dfd3, roughness: 1 });
const stampMat = new THREE.MeshBasicMaterial({ color: 0xa3302a });
const pos = new Map<string, THREE.Vector3>();
let built = false;
function buildFolders() {
  built = true;
  for (const f of FILES) {
    const [x, z] = f.at;
    const p = new THREE.Vector3(x, heightAt(x, z), z);
    pos.set(f.id, p);
    const g = new THREE.Group();
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.018, 0.33), folderMat);
    cover.position.y = 0.012;
    const page = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.006, 0.3), paperMat);
    page.position.set(0.02, 0.024, -0.01);
    page.rotation.y = 0.08;
    const stamp = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.03), stampMat);
    stamp.rotation.x = -Math.PI / 2;
    stamp.position.set(-0.04, 0.0225, 0.1);
    cover.castShadow = true;
    g.add(cover, page, stamp);
    g.position.copy(p);
    g.rotation.y = (x * 13 + z * 7) % 6.28;
    scene.add(g);
  }
}

// ---------------------------------------------------------------- reading
let reading = false;
/** The E that closed a file is still in the game's input when it unpauses. */
let closedAt = 0;
async function openFile(f: MFile) {
  const i = FILES.indexOf(f) + 1;
  await openPage({ kind: f.kind, no: `File ${String(i).padStart(2, "0")} / ${FILES.length}`, title: f.title, body: f.body, sign: f.sign });
}

/** A page to read on the paper overlay: a file, a ledger, a letter. The game waits while you read. */
export interface Page {
  kind: string;
  no: string;
  title: string;
  body: string[];
  sign?: string;
}
export const pageOpen = () => reading;
export async function openPage(f: Page) {
  reading = true;
  const el = $("mfile");
  el.querySelector(".mf-kind")!.textContent = f.kind;
  el.querySelector(".mf-no")!.textContent = f.no;
  el.querySelector(".mf-title")!.textContent = f.title;
  el.querySelector(".mf-body")!.innerHTML = f.body.map((l) => `<p>${l}</p>`).join("") + (f.sign ? `<p class="mf-sign">${f.sign}</p>` : "");
  el.querySelector(".mf-hint")!.textContent = TOUCH ? "Tap to close" : "Press E to close";
  el.classList.add("show");
  sfx.monitor();
  const wasPaused = state.paused;
  if (!net.active) state.paused = true;
  player.frozen = true;
  await new Promise<void>((done) => {
    // a beat before it can close, so the key that opened it doesn't
    const t0 = performance.now();
    const close = (e: Event) => {
      if (performance.now() - t0 < 350) return;
      if (e instanceof KeyboardEvent && !["KeyE", "Space", "Escape", "Enter"].includes(e.code)) return;
      removeEventListener("keydown", close);
      el.removeEventListener("pointerdown", close);
      done();
    };
    addEventListener("keydown", close);
    el.addEventListener("pointerdown", close);
  });
  el.classList.remove("show");
  if (!net.active) state.paused = wasPaused;
  player.frozen = false;
  reading = false;
  closedAt = performance.now();
}

let list: Interact[] | null = null;
/** Prompts for whatever folder is in reach (story and the Long Night). */
export function fileInteracts(): Interact[] {
  if (!built) buildFolders();
  return (list ??= FILES.map((f) => ({
    pos: () => pos.get(f.id)!,
    r: 2,
    label: () => (fileFound(f.id) ? "Read the Meridian file again" : "Pick up the Meridian file"),
    when: () => !reading && performance.now() - closedAt > 600,
    run: () => {
      const first = !fileFound(f.id);
      if (first) {
        save.flags["mf:" + f.id] = true;
        persist();
        renderFilesCount();
        if (state.mode === "story") window.setTimeout(() => reward("evidence", false), 600);
      }
      void openFile(f);
    },
  })));
}
