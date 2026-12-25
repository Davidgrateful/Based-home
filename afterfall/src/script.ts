// ============================================================================
// AFTERFALL — the script.
//
// STORY BIBLE
// ----------
// Logline: A sedated patient on a black-site medevac flight wakes up on the far
// side of a tear in the sky. Meridian sent ten thousand subjects through. The
// registry says the player is number 10001, ACTIVE, dated three days before the
// flight, in handwriting. The world on the other side has been counting.
//
// The engine of the story is one question: why does the sky open for YOU?
//   Cold open:  we SEE the flight. A tired captain, a rookie co-pilot, a medic
//               who talks to her sleeping patient. Then the sky opens.
//   Act I   (Wake → Black box): survival, wonder, and a dead pilot's warning,
//               shown in flashback.
//   Act II  (Hollow → Towers):  the Hollow are former patients. Rhea is hiding
//               something. Every tower lit costs a secret.
//   Act III (Warden → Rift):    Patient One was waiting for 10000. You are
//               not the one he expected. The door opens, and something answers.
//   The Long Night (the loop):  the rift loops Patient 10001. Every death
//               resets the night; memories leak through. Echo #12 is your own
//               voice: you built the fire, carried the case and wrote yourself
//               into the registry on an earlier cycle. (Kept unspoken until then.)
//
// The heart of it is you and Rhea. She talks to sleepers because nobody talked
// to her brother. She is the only voice you have, and she is lying about where
// she is: her leg was never fine. She crawled to the Basin and has been holding
// the door since the second night. Every cycle before this one you came
// through alone. This time someone held on. The door closes behind whoever
// goes; someone has to stay and keep the fire. She does. You wake on the plane
// before any of it, she says her line, and this time your heart doesn't jump.
// Bittersweet: this Rhea lives; that one stays, and nobody wakes up alone again.
//
// Under it, three people the door took:
//   NOAH VANCE — Rhea's little brother. A year in a hospital bed, then Meridian
//     came with a clipboard and a promise to wake him. He woke on this side,
//     the first, with nobody talking to him. He became the Warden and counted
//     every patient after him. Rhea took the flights to find him. She does,
//     mid-fight, by his voice. He dies to her old line: "I've got you."
//   DEZ REYES — went out through the windscreen before impact and landed nine
//     years early (time runs wrong on the way down). He is the trader. He
//     heard Rhea on the radio every night and never answered.
//   YOU — signed Meridian's consent in a car park so your little sister Juno
//     would get a kidney. She tied a bracelet on you: "so it doesn't fall off
//     where you're going". Meridian cut it off. That's what you pick at. Each
//     Echo you find shakes one memory of her loose. Home by spring.
//
// Characters (and how they talk)
//   YOU             — Patient 10001 (they don't know it yet), named and dressed
//                     by the player. Rhea calls them "sleeper". Dry. Says less
//                     than they feel. Jokes when scared.
//   RHEA VANCE      — Flight medic. Talks to unconscious patients because "they
//                     can hear more than you think". Warm, quick, a little bossy.
//                     Jokes first, bad news second. Hiding orders she hates.
//   CAPT. DANIEL OKAFOR — Pilot, thirty years flying. Dry, patient, fatherly.
//                     Calls everyone by their last name. Dies at the stick.
//   DEZ REYES       — First officer. First black-site run. Over-checks gauges,
//                     talks too much when nervous. In the log: "Dez is gone."
//                     Not dead. Gone. (Chapter Two.)
//   THE HOLLOW      — Some of the subjects before you, masked so they can't see
//                     who they were. Their barks are scraps of hospital life.
//                     (Not every threat is a patient: the Things were here first,
//                     and the Changed adapted. See docs/PRODUCTION.md.)
//   THE WARDEN      — Patient One. Speaks in pronouncements; cracks at the end.
//   THE CHOIR       — The voice behind the rift. "The ones who didn't forget."
//
// Writing rules: people interrupt, trail off, and answer the question under
// the question. Short lines (they're spoken by TTS). Every scene ends on a
// question. Nobody explains everything.
// ============================================================================

import type { SpeakerId } from "./voice";

export type Line = [SpeakerId, string, { name?: string; pitch?: number; rate?: number; radio?: boolean; fx?: "far" }?];

/** A cinematic beat: a camera shot, what happens in it, and who speaks. */
export interface Beat {
  shot: string;
  lines: Line[];
  cue?: ("alarm" | "rift" | "shake" | "flood" | "monitorFast" | "monitorCalm" | "beep")[];
  hold?: number; // extra seconds on the shot after the lines
}

const IN = { radio: false }; // spoken in the room, not over the radio
const COM = { radio: true, name: "Okafor (intercom)" };

// ---------------------------------------------------------------- COLD OPEN
export const COLD_OPEN_CAPTIONS = [
  "MERIDIAN INSTITUTE · PATIENT TRANSFER · DESIGNATION WITHHELD",
  "03:12 · 31,000 FT · FLIGHT PLAN: [REDACTED]",
];

/** The flight, shot by shot. The camera, the cast and the cues live in cinesets.ts. */
export const COLD_OPEN_BEATS: Beat[] = [
  {
    shot: "exterior",
    lines: [["PILOT", "Meridian Control, Medevac Two Six. Level three one zero. Cargo's asleep. Crew's awake. Mostly."]],
  },
  {
    shot: "cockpitWide",
    lines: [
      ["DEZ", "Mostly?"],
      ["PILOT", "You've checked that fuel gauge nine times, Reyes.", IN],
      ["DEZ", "It's my first black-site run, Captain. I'm allowed nine."],
    ],
  },
  {
    shot: "cockpitFaces",
    lines: [
      ["PILOT", "It's a hospital transfer.", IN],
      ["DEZ", "Hospitals don't pay triple. And they don't make you sign an NDA in the parking lot."],
      ["PILOT", "Fair.", IN],
    ],
  },
  {
    shot: "cabinWide",
    cue: ["beep"],
    lines: [
      ["RHEA", "Cabin to cockpit. Are you two done gossiping? My patient's trying to sleep.", { radio: true }],
      ["PILOT", "Your patient's sedated, Vance.", COM],
    ],
  },
  {
    shot: "monitor",
    cue: ["monitorFast"],
    lines: [["RHEA", "Mm. Then explain why their heart rate just jumped to one forty.", IN]],
  },
  {
    shot: "cockpitFaces",
    lines: [
      ["DEZ", "Is that bad? That sounds bad."],
      ["RHEA", "In someone this sedated? It means they're having one hell of a dream.", { radio: true }],
    ],
  },
  {
    shot: "rheaClose",
    lines: [
      ["RHEA", "Hey, sleeper. It's Rhea again. Whatever you're dreaming about, you can let it go.", IN],
      ["RHEA", "My little brother spent a year in a bed like this. Nobody talked to him.", IN],
      ["RHEA", "So I talk to all of you. I've got you. Nobody's going anywhere tonight.", IN],
    ],
    hold: 0.8,
  },
  {
    shot: "windshield",
    cue: ["rift"],
    lines: [
      ["DEZ", "Captain. Twelve o'clock. Is that a storm?"],
      ["PILOT", "Storms don't glow like that.", IN],
      ["DEZ", "It's opening. Why is it opening?"],
    ],
  },
  {
    shot: "cockpitFaces",
    cue: ["alarm", "shake"],
    lines: [
      ["PILOT", "Autopilot off. Hard left, now.", IN],
      ["DEZ", "She's not answering! Everything's dead, the controls are dead!"],
    ],
  },
  {
    shot: "cabinAlarm",
    cue: ["alarm", "shake", "monitorFast"],
    lines: [
      ["RHEA", "Captain, talk to me!", IN],
      ["PILOT", "Vance, strap in. Strap the patient in!", COM],
      ["RHEA", "Already done. Sleeper, hold on to me. Hold on.", IN],
    ],
  },
  {
    shot: "okaforClose",
    cue: ["alarm", "shake", "flood"],
    lines: [["PILOT", "Mayday, mayday, Medevac Two Six. We're going in. God help whoever's down there.", IN]],
  },
];

export const COLD_OPEN_WATCHERS: Line[] = [
  ["HOLLOW", "Count it.", { name: "Watcher", pitch: 0.4 }],
  ["HOLLOW", "Ten thousand.", { name: "Watcher", pitch: 0.65 }],
  ["HOLLOW", "No. Count again.", { name: "Watcher", pitch: 0.4 }],
  ["HOLLOW", "Ten thousand. And one.", { name: "Watcher", pitch: 0.65, rate: 0.8 }],
];

export const TITLE_TAGLINE = "The sky has a door. You fell through it.";

// ---------------------------------------------------------------- ACT I
export const WAKE: Line[] = [
  ["YOU", "Rhea?"],
  ["RHEA", "Sleeper? Oh, thank God. Tap the radio if you can hear me. Anything."],
  ["YOU", "I'm here. I think. Where's here?"],
  ["RHEA", "{name}. That's what your wristband says. Hi, {name}. I'm Rhea. I've been talking to you for six hours and you never once talked back."],
  ["YOU", "Sorry. I was unconscious."],
  ["RHEA", "Excuses. And stop picking at the wristband. You always pick at it."],
  ["YOU", "Always?"],
  ["RHEA", "You picked at it the whole flight. Listen. I got thrown clear. My leg's fine. ...It's not fine. I'm moving."],
  ["RHEA", "That smell is fuel. Find something heavy and get out of that box before it decides to become a fireball."],
];

export const TAKE_AXE: Line[] = [
  ["YOU", "Fire axe. Okay. Okay, I can do fire axe."],
  ["RHEA", "Good. Now the doors. Kick them like they owe you money."],
];

export const REVEAL: Line[] = [
  ["YOU", "Rhea."],
  ["RHEA", "What? What's wrong?"],
  ["YOU", "Look up."],
  ["RHEA", "Okay. That's two moons."],
  ["YOU", "Two moons."],
  ["RHEA", "I counted. Three times. Still two."],
  ["RHEA", "Panic later. The black box has its own battery. If it's still sending, someone might hear. Get to the wreck."],
];

/** When you've been wandering a while: Rhea gives directions by what you can
 *  see, never by a marker. One line per objective. */
export const NAV: Record<string, Line[]> = {
  outside: [["RHEA", "The wreck's ahead of you. Follow the smoke."]],
  signs: [["RHEA", "Head back to the ambulance. Keep the dead tree behind you."]],
  fire: [["RHEA", "The fire pit's by the ambulance. Look for the stones."]],
  records: [["RHEA", "The case. It's by the stones, where the fire is."]],
  night1: [["RHEA", "Follow the smoke back. The fire's by the ambulance."]],
  pylons: [["RHEA", "Listen for the towers. One's west, past that blue scar. One's east, out by the dead tree. One's north."]],
  boss: [["RHEA", "Follow the beams north. To the stones."]],
  changed: [["RHEA", "East. Where the trees go black."]],
  basin: [["RHEA", "North. Toward the white light."]],
};

export const FIRST_SHARD: Line[] = [
  ["YOU", "It's warm. And it's humming."],
  ["RHEA", "My scanner just jumped off the chart. Not near me. Near you. Keep it. Keep all of them."],
];

/** Played over the flashback of Okafor alone in the burning cockpit. */
export const BLACK_BOX_LOG: Line[] = [
  ["PILOT", "This is Captain Daniel Okafor. Final log. If you're hearing this, we didn't make it.", { name: "Okafor (recording)", radio: true }],
  ["PILOT", "Meridian lied to us. That light opened the second our patient's heart rate spiked.", { name: "Okafor (recording)", radio: true }],
  ["PILOT", "Reyes is gone. I looked away for one second and his seat was empty.", { name: "Okafor (recording)", radio: true }],
  ["PILOT", "Vance is in the back with the patient. If anyone finds this, keep them away from the towers. Please.", { name: "Okafor (recording)", radio: true }],
];

export const BLACK_BOX: Line[] = [
  ["YOU", "Rhea. Did you know?"],
  ["RHEA", "Not all of it."],
  ["YOU", "How much of it?"],
  ["RHEA", "Later. I swear, later."],
  ["RHEA", "Go back to the ambulance. There's a medkit in the side locker, and I want you near something with walls."],
];

// ---------------------------------------------------------------- THE SIGNS
// Anticipation before the first Hollow: tracks, marks, breath, a shape, a voice.
export const SIGN_TRACKS: Line[] = [
  ["YOU", "Footprints. Bare feet."],
  ["RHEA", "Ours?"],
  ["YOU", "Nobody on that plane walked out barefoot."],
  ["YOU", "They go around the ambulance. All the way around. Like someone was checking on me."],
];
export const SIGN_MARKS: Line[] = [
  ["YOU", "Something scratched the side of the ambulance."],
  ["RHEA", "Scratched, or wrote?"],
  ["YOU", "Tally marks. Hundreds of them."],
  ["YOU", "And one word under all of them. Hundred."],
  ["RHEA", "Keep moving."],
];
export const SIGN_BREATH: Line[] = [
  ["RHEA", "{name}, is that you breathing like that?"],
  ["YOU", "Like what?"],
  ["RHEA", "Nothing. It's the static. Must be the static."],
];
export const SIGN_SHAPE: Line[] = [
  ["YOU", "Rhea. There's someone standing by the wreck."],
  ["RHEA", "A survivor? Wave at them."],
  ["YOU", "They're gone."],
];
export const SIGN_VOICE: Line[] = [["HOLLOW", "Nurse?", { name: "By the wreck", pitch: 0.7, rate: 0.75 }]];

export const FIRE_FOUND: Line[] = [
  ["YOU", "Someone built a fire pit. Stones, kindling, dry wood. Right next to where I woke up."],
  ["RHEA", "Then light it. Whatever's out there, I'd rather it saw you from far away than up close."],
];
export const FIRE_LIT: Line[] = [
  ["RHEA", "Better. I can see your smoke from here."],
  ["YOU", "There's a case by the stones. Meridian. Somebody carried it here from the wreck."],
  ["RHEA", "Don't open that. {name}, those files aren't for"],
  ["YOU", "It's already open."],
];
export const RECORDS_READ: Line[] = [
  ["YOU", "Rhea. There's a record for me."],
  ["RHEA", "That's not possible. They don't assign a number until"],
  ["YOU", "Ten thousand and one. Active. Dated three days before we took off."],
  ["YOU", "Rhea?"],
  ["RHEA", "I'm here. I signed off on ten thousand myself. There was no one after."],
  ["YOU", "Then who wrote me in?"],
  ["RHEA", "It's handwritten. Isn't it."],
  ["YOU", "How did you know that?"],
  ["RHEA", "Stay by the fire. Please. Just stay by the fire."],
];
export const FIRST_HOLLOW: Line[] = [["HOLLOW", "Room four. Don't close it. Don't close the door.", { pitch: 0.7, rate: 0.8 }]];
export const FIRST_HOLLOW_DOWN: Line[] = [
  ["YOU", "It's wearing a wristband. Twenty two ninety one."],
  ["RHEA", "That one says terminated."],
  ["YOU", "Then why was it walking?"],
];

export const BLACK_BOX_FIND: Line[] = [["YOU", "Black box. It's still got power. There's a recording."]];

// ---------------------------------------------------------------- THE FIRST NIGHT
// Chapter One's survival loop: keep the fire, get through to dawn. Rhea is on
// the radio, less and less of her as the night goes on.
export const NIGHT1_START: Line[] = [
  ["RHEA", "That one won't be the last."],
  ["RHEA", "There's weather coming. I can hear it on the radio, rolling in from the north."],
  ["YOU", "How long?"],
  ["RHEA", "Long enough to find things that burn. Food. Water. Go."],
];
/** Radio check-ins while you scavenge. Short; never more than she'd say. */
export const RADIO_FAR: Line[] = [
  ["RHEA", "How far are you?"],
  ["YOU", "I don't know."],
  ["RHEA", "Then you're farther than you should be."],
];
export const RADIO_FOUND: Line[] = [
  ["RHEA", "What have you got?"],
  ["YOU", "Tins. Water. Somebody's socks."],
  ["RHEA", "Keep the tins."],
];
export const RADIO_FIRE: Line[] = [
  ["RHEA", "Is the fire still going?"],
  ["YOU", "For now."],
  ["RHEA", "Make it longer than for now."],
];
export const RADIO_BATTERY: Line[] = [
  ["RHEA", "You're breaking up. Your radio's dying."],
  ["YOU", "Then I'll find it something to eat."],
];
export const DEEP_NIGHT: Line[] = [
  ["RHEA", "It's gone very quiet where you are. Talk to me. Tell me something true."],
  ["YOU", "I don't remember anything true."],
  ["RHEA", "Then I'll go first. I'm scared of the dark. Always have been."],
  ["YOU", "And you took the night shift."],
  ["RHEA", "Nobody talks to the sleepers at night. Somebody has to."],
  ["YOU", "Rhea. Where are you, exactly?"],
  ["RHEA", "Close enough. Keep the fire up for me."],
];
export const GLIMPSE: Line[] = [
  ["YOU", "Rhea. Someone's standing in the trees."],
  ["RHEA", "Say again?"],
  ["YOU", "Nothing. They're gone."],
];
export const STORM_START: Line[] = [["RHEA", "Here it comes. Stay by the fire, {name}. Whatever you hear out there, it isn't"]];
export const STORM_LOST: Line[] = [["YOU", "Rhea?"]];
export const FIRE_OUT: Line[] = [["YOU", "It's out. I need something that burns."]];
export const ALARM_RIGGED: Line[] = [["YOU", "If anything walks into that, I'll hear it."]];
export const DAWN1: Line[] = [
  ["YOU", "They're going back into the trees."],
  ["RHEA", "Sun's coming up. Or whatever that is. Come back to the fire."],
];
/** The trading post, the first time you come up to it. */
export const TRADE_FIRST: Line[] = [
  ["YOU", "There's someone at that table."],
  ["TRADER", "Sit if you want. Pay for what you touch. Count your change. Twice. Nine times if you like."],
  ["YOU", "Pay with what?"],
  ["TRADER", "Shards. Same as everyone."],
  ["RHEA", "Who's that with you?"],
  ["YOU", "Somebody selling medkits."],
  ["RHEA", "Then buy one."],
];
/** What he says, now and then, when you buy. */
export const TRADER_THANKS: Line[] = [
  ["TRADER", "Fair."],
  ["TRADER", "That'll keep you a while."],
  ["TRADER", "Spend it before it spends you."],
];
export const TRADER_TEACH: Line[] = [["TRADER", "Watch my hands. I'll only do it once."]];
/** The Watch's surplus, the first time you look. */
export const SURPLUS_FIRST: Line[] = [["YOU", "Meridian surplus. Somebody's chalked prices on the lids."]];
/** Early in the night, with not much found: you need more than the wreck has. */
export const SUPPLY_NEED: Line[] = [
  ["YOU", "I need more than what's lying around. Fuel. Medicine."],
  ["RHEA", "There's a light on the path toward the old camp. A lantern. It isn't mine."],
  ["YOU", "Somebody else is out here?"],
];

// ---------------------------------------------------------------- THE LONG NIGHT (Chapter One)
// Die in the first night and the night begins again. You keep what you've
// learned; the world keeps a little more each time. Nobody explains it.
/** Your own pack, where you went down. */
export const PACK_FOUND: Line[] = [
  ["YOU", "That's my pack."],
  ["YOU", "I don't remember putting it down."],
];
/** Into the deep woods: better finds, more of them, less light. */
export const DEEP_WARN: Line[] = [
  ["RHEA", "You're in the dark part of the woods. Your signal's going."],
  ["YOU", "There's something out here worth finding."],
  ["RHEA", "There's always something out there. Be quick."],
];
export const RARE_FOUND: Line[] = [["YOU", "A Meridian crate. Somebody dropped this out here on purpose."]];
/** A sound in the dark, and your own voice answering it, late. */
export const WHO_THERE: Line[] = [["YOU", "Who's there?"]];
export const WHO_THERE_BACK: Line[] = [["YOU", "Who's there?", { fx: "far" }]];
export const MARKED_TREE: Line[] = [
  ["YOU", "Somebody's cut a mark into this tree."],
  ["YOU", "It's fresh."],
];
export const OLD_FIRE: Line[] = [
  ["YOU", "Their fire's lit."],
  ["RHEA", "Is that another survivor?"],
  ["YOU", "There's nobody here."],
];
export const WATCHER: Line[] = [["HOLLOW", "And one."]];
/** From the fifth night on: the night starts when you do. */
export const STORM_WAKE: Line[] = [
  ["RHEA", "The storm's coming in again. It only ever starts when you wake up."],
  ["YOU", "When I wake up?"],
  ["RHEA", "That isn't what I meant."],
];
export const NIGHT_AGAIN: Line[] = [
  ["RHEA", "That one won't be the last."],
  ["YOU", "You always say that."],
  ["RHEA", "Do I?"],
];
/** Shown when an Echo is found: one sentence, held, then gone. */
export const ECHO_FRAGMENTS = [
  "Home by spring.",
  "Don't sing back.",
  "Her name was on my arm.",
  "So we don't have to see.",
  "Like feeding something.",
  "Don't let him see the fire.",
  "She calls herself Rhea.",
  "It's a set of instructions.",
  "Closer every night.",
  "Home is what it eats.",
  "Keep it lit.",
  "Find Rhea.",
];
/** Held on black at the end of Chapter One. */
export const CHAPTER_ONE_QUESTION = "Why does the world need Patient 10001?";

/** Back at the fire, after the first night. She says one thing too many. */
export const FIRST_NIGHT_END: Line[] = [
  ["RHEA", "You're back."],
  ["YOU", "You knew I'd make it."],
  ["RHEA", "…"],
  ["YOU", "Rhea?"],
  ["RHEA", "I knew where you'd come back from."],
];

// ---------------------------------------------------------------- THE THINGS
// First sighting of a native. Not a patient. Not anybody.
export const THING_FIRST: Line[] = [
  ["YOU", "Rhea. Something's watching me. It's not one of them."],
  ["RHEA", "Not a Hollow?"],
  ["YOU", "No mask. No wristband. No face, really."],
  ["RHEA", "Then it was here before any of us. Back away slow. Find a fire if you can."],
];

// ---------------------------------------------------------------- ACT II
export const PYLON_TOUCH: Line[] = [["HOLLOW", "No! No, the towers wake him!"]];

/** The three towers each wake a different way (towers.ts). Rhea's first word on each. */
export const TOWER_INTRO_RES: Line[] = [
  ["RHEA", "Three dishes round that one, and it's playing something. A recording."],
  ["RHEA", "Turn the dishes till what they make sits on top of what it's playing. Then hold it."],
];
export const TOWER_INTRO_GRAV: Line[] = [
  ["RHEA", "There are pieces missing from that tower. They're up in the air, {name}. Just hanging there."],
  ["RHEA", "There's a box by the stones. Meridian built nothing without a switch. Try it."],
];
export const TOWER_INTRO_MEM: Line[] = [
  ["RHEA", "Stones round that one, with times cut into them. Like watches that stopped."],
  ["YOU", "Somebody wanted something remembered in order."],
];
export const TOWER_MEMORY_HINT: Line[] = [["RHEA", "They go dark when you get it wrong. Read the times."]];
export const TOWER_MEMORY_DONE: Line[] = [
  ["YOU", "I remember the plane. I was awake for some of it."],
  ["RHEA", "...Some of it?"],
  ["YOU", "The engines. Everyone bracing. Then grass."],
  ["RHEA", "Hold on to that. Whatever they took, that part's yours."],
];

export const PYLON_LIT: Line[][] = [
  [
    ["RHEA", "It worked, the signal jumped! And there's something riding underneath it. Voices."],
    ["CHOIR", "Ten thousand and one."],
    ["YOU", "Tell me you heard that."],
    ["RHEA", "I heard it. I really wish I hadn't. Keep going."],
  ],
  [
    // the radio drops out; when she comes back she won't say where she is
    ["YOU", "Rhea?"],
    ["YOU", "Rhea, are you there?"],
    ["RHEA", "...I'm here."],
    ["YOU", "Where?"],
    ["RHEA", "{name}, I need to tell you something before I lose my nerve."],
    ["YOU", "That's never a good start."],
    ["RHEA", "My orders weren't to keep you alive. They were to keep you asleep. Until we landed."],
    ["YOU", "Landed where?"],
    ["RHEA", "I think they meant here."],
    ["RHEA", "I'm sorry. I'm so sorry, {name}."],
    ["YOU", "Are you still going to talk me through it?"],
    ["RHEA", "Every step."],
  ],
  [
    ["WARDEN", "Who rings my towers?"],
    ["RHEA", "All three beams point north. To that stone circle."],
    ["YOU", "Something's waiting there."],
    ["RHEA", "Something's been waiting there a very long time."],
  ],
];

// ---------------------------------------------------------------- ACT III
export const WARDEN_INTRO: Line[] = [
  ["WARDEN", "Ten thousand."],
  ["WARDEN", "No."],
  ["WARDEN", "Ten thousand. And one?", { rate: 0.8 }],
  ["WARDEN", "You're not the one I was expecting."],
  ["YOU", "Who were you expecting?"],
  ["WARDEN", "The last one. They promised me the last one. I was the first. I have counted every one of them down."],
  ["WARDEN", "There is no one after the last. So what are you?"],
  ["RHEA", "{name}, the red ring! When it glows, jump or run!"],
];
export const WARDEN_SUMMON: Line[] = [["WARDEN", "Children! Hold the one I didn't count!"]];
export const WARDEN_HALF: Line[] = [
  ["WARDEN", "You think the sky saved you? The sky ate you!"],
  ["RHEA", "{name}. That voice. Get closer to him. I need to hear him."],
  ["WARDEN", "Who's that on your radio? Someone used to talk like that. Someone used to sit by the bed."],
  ["RHEA", "Noah?"],
  ["WARDEN", "Don't. That's the name from the bed. Nobody comes to the bed."],
];
export const WARDEN_LOW: Line[] = [
  ["WARDEN", "I remember rain. Real rain. Cold, on my face."],
  ["RHEA", "Noah, it's Rhea. It's Ree. I signed the paper. They said they'd wake you."],
  ["WARDEN", "They did. Here. In the dark. And nobody talked to me. I counted so I'd hear a voice."],
  ["RHEA", "I flew forty transfers looking for you. I'm so sorry. I'm so sorry."],
];
/** Phase IV: he has stopped fighting; the rift hasn't. She talks him down. */
export const WARDEN_REACH: Line[] = [
  ["WARDEN", "Stop. Stop hitting. I can't count when you hit."],
  ["RHEA", "Then don't count. Noah, listen to me. Just listen."],
  ["WARDEN", "The ground won't let me. It wants the number. It always wants the number."],
  ["RHEA", "{name}, get to him. Whatever it throws at you, get to him. He has to hear me up close."],
  ["RHEA", "Noah. You used to make me read the cereal box out loud. Every word. Even the ingredients."],
  ["WARDEN", "Riboflavin.", { rate: 0.8 }],
  ["RHEA", "Riboflavin. You remember."],
  ["WARDEN", "Ree. It's so loud in here."],
  ["RHEA", "I know. I'm here now. I'm not leaving the bed."],
];
export const WARDEN_DEATH: Line[] = [
  ["WARDEN", "Patient One. Discharged."],
  ["WARDEN", "Ree? It's quiet. Nobody's counting."],
  ["WARDEN", "Talk to me. Like you used to."],
  ["RHEA", "Hey, sleeper. It's Rhea. Whatever you're dreaming about, you can let it go."],
  ["RHEA", "I've got you. Nobody's going anywhere."],
];

export const EPILOGUE: Line[] = [
  ["YOU", "Rhea. I'm sorry."],
  ["RHEA", "He was so cold. Even through the radio. ...Don't. Not now. If I stop, I won't start again."],
  ["RHEA", "{name}, the signal's through! But it's not going home. Something on the other side is pulling it."],
  ["CHOIR", "Ten thousand and one. We counted every fall. You are the one we did not count."],
  ["YOU", "Who are you?"],
  ["CHOIR", "Come and see."],
  ["RHEA", "Don't you dare go anywhere without me."],
];

// ---------------------------------------------------------------- CHAPTER FIVE: THE CHANGED
export const INES_MEET: Line[] = [
  ["INES", "Don't swing. I'm not one of them."],
  ["YOU", "You've got a wristband."],
  ["INES", "Forty three eighty two. They wrote me down as missing. I wasn't missing. I was busy."],
  ["INES", "You put the Warden down. Do you know what that means?"],
  ["YOU", "That he stops trying to kill me?"],
  ["INES", "It means nobody's standing in the door. Everything out here is going to come and look."],
  ["RHEA", "{name}, I've got two signals on you. One of them's wrong. It's too bright."],
  ["INES", "Tell her Ines says hello. She'll remember me. She's the one who dropped me off."],
  ["RHEA", "Ines?"],
  ["INES", "There are people in the deep woods. Living ones. Keep the red light on your right and walk until the trees go black. I'll have the fire going."],
];
export const CHANGED_WALK: Line[] = [
  ["RHEA", "{name}. About Ines."],
  ["YOU", "She said you dropped her off."],
  ["RHEA", "I've flown forty transfers. I talked every one of them down. I told myself they were going somewhere better."],
  ["YOU", "Were they?"],
  ["RHEA", "I never asked. That was the job. Not asking."],
];
export const SETTLEMENT_ARRIVE: Line[] = [
  ["TEO", "Another one walking in on their own feet. That's twice this year."],
  ["INES", "Teo, this is ten thousand and one."],
  ["TEO", "No. There's no such number."],
  ["YOU", "That's what everyone keeps telling me."],
];
export const WRISTBAND_WALL: Line[] = [
  ["YOU", "Wristbands. Hundreds of them, nailed up in rows."],
  ["INES", "Everyone who makes it here leaves theirs. It's how we stop being numbers."],
  ["YOU", "There's one here with my number on it."],
  ["INES", "That's not possible."],
  ["YOU", "The plastic's gone yellow. It's been here for years."],
  ["INES", "Teo's going to want to see that."],
];
export const FIRE_TALK: Line[] = [
  ["TEO", "Sit. The fire doesn't ask questions."],
  ["TEO", "Meridian thinks it's a door. It isn't. It's a mouth. And it's always hungry."],
  ["INES", "And sometimes it spits us back out. Changed. Alive. It's a door, Teo. Doors go both ways."],
  ["TEO", "Everyone who wants to go home walks north into the Basin. Nobody walks back."],
  ["INES", "Because nobody's tried it with a key."],
  ["RHEA", "{name}, listen to me. Meridian has a pickup at the heart of the Basin. That's what the towers were for. I can get you out. I just need you there."],
  ["TEO", "Your radio woman. Ask her what happens to the ones she picks up."],
  ["YOU", "Rhea?"],
  ["RHEA", "I don't know. I never asked."],
  ["TEO", "Leave your band on the wall. Stay. Be a person here instead of a number out there."],
  ["INES", "Or keep it, walk north, and find out what the number's for."],
];
export const CHOICE_LEFT: Line[] = [
  ["YOU", "{name}. Not ten thousand and one. Just {name}."],
  ["TEO", "Then the fire's yours, whenever you want it."],
  ["INES", "You're still going north."],
  ["YOU", "I'm still going north."],
];
export const CHOICE_KEPT: Line[] = [
  ["YOU", "I'm keeping it. If it's a key, I want to know what it opens."],
  ["TEO", "Everyone says that."],
  ["INES", "Not everyone gets to be right."],
];

// ---------------------------------------------------------------- CHAPTER SIX: THE RIFT BASIN
export const BASIN_ENTER: Line[] = [
  ["RHEA", "The signal's so strong here I can hear my own heartbeat in it."],
  ["YOU", "Rhea, the rocks are floating."],
  ["RHEA", "Of course they are. Why wouldn't they be."],
];
export const BASIN_ECHO: Line[] = [
  ["YOU", "Someone's following me. It's me. A few seconds behind."],
  ["RHEA", "Don't look at it too long."],
];
export const BASIN_FIGHT: Line[] = [["HOLLOW", "The one walks north! Stop the one!", { pitch: 0.6 }]];
export const BASIN_LIGHT: Line[] = [
  ["RHEA", "{name}, there's a light ahead of you. White. My whole screen's just white."],
  ["YOU", "Rhea, where are you? The truth this time."],
  ["RHEA", "At the pickup. In the middle of the light. I've been here since the second night."],
  ["YOU", "Your leg."],
  ["RHEA", "I couldn't walk, so I crawled. Somebody had to hold the door."],
  ["YOU", "I'm coming."],
  ["RHEA", "I know. I think I've always known you would."],
];

// ---------------------------------------------------------------- CHAPTER SEVEN: THE CHOIR
export const CHOIR_GREET_KEPT: Line[] = [["CHOIR", "Ten thousand and one."]];
export const CHOIR_GREET_LEFT: Line[] = [["CHOIR", "{name}. You came with a name. You are the first who did."]];
export const CHOIR_TRUTH: Line[] = [
  ["CHOIR", "Meridian opened the door ten thousand times. The ten thousand and first time, the door opened itself."],
  ["YOU", "Why?"],
  ["CHOIR", "Because you were already on this side."],
  ["YOU", "Who are you?"],
  ["CHOIR", "The ones who didn't forget. Every one of us walked in here alone. Every one of us was you."],
  ["CHOIR", "This time, someone held on."],
  ["YOU", "Rhea."],
  ["CHOIR", "The door closes behind the one who goes. Someone must stay. Someone must build the fire, and write it down."],
];
export const CHOIR_BUILD: Line[] = [
  ["YOU", "Stones. Kindling. Dry wood."],
  ["YOU", "Right next to where I woke up."],
];
export const CHOIR_WRITTEN: Line[] = [
  ["YOU", "Ten thousand and one. Active. Flight, the fourteenth of March."],
  ["YOU", "It was my handwriting. The whole time."],
  ["RHEA", "{name}. I can hear them too. They told me how it ends."],
  ["YOU", "Then you know I'm staying."],
  ["RHEA", "No. You've built that fire alone ten thousand times. Let somebody keep it for you."],
  ["YOU", "Rhea, don't."],
  ["RHEA", "I talk to sleepers. It's what I do. Noah counted them alone for years. Every one that falls through now, I'll be here. Nobody wakes up alone again."],
  ["YOU", "I'll come back for you."],
  ["RHEA", "I know. You always say that."],
  ["RHEA", "Whoever you keep reaching for on your wrist. Go and let them see you."],
  ["RHEA", "Go home, {name}. I've got you."],
];
export const CHOIR_AGAIN_KEPT: Line[] = [["CHOIR", "Ten thousand and one. Discharged."]];
export const CHOIR_AGAIN_LEFT: Line[] = [["CHOIR", "{name}. Go home."]];
/** Back on the plane, before any of it. The first scene, heard the second
 *  time. She doesn't know. This time the heart rate stays where it is. */
export const ENDING_PLANE: Line[] = [
  ["RHEA", "Hey, sleeper. It's Rhea again. Whatever you're dreaming about, you can let it go."],
  ["RHEA", "I've got you. Nobody's going anywhere tonight."],
];
export const ENDING_WHISPER: Line[] = [
  ["YOU", "I know.", { name: "The patient", rate: 0.7, pitch: 0.85 }],
  ["YOU", "Thank you.", { name: "The patient", rate: 0.7, pitch: 0.85 }],
  ["YOU", "Home by spring.", { name: "The patient", rate: 0.7, pitch: 0.85 }],
  ["RHEA", "...Sleeper?"],
];

// ---------------------------------------------------------------- HOLLOW BARKS
// Scraps of hospital life — the people they were leaking through the masks.
export const HOLLOW_BARKS = [
  "Visiting hours are over.",
  "Is it Tuesday? It feels like Tuesday.",
  "Take your medicine.",
  "Fall. Forget. Belong.",
  "I had a name. I had a name!",
  "Don't look at the moons.",
  "Count it! Ten thousand!",
  "Lights out. Lights out!",
  "Nurse? Nurse!",
  "Room four. Room four.",
  "Mom?",
  "Don't close it!",
  "And one. And one.",
];

// ---------------------------------------------------------------- THE LONG NIGHT
export const NIGHT_INTRO_FIRST: Line[] = [
  ["RHEA", "{name}, the rift went wild when the Warden fell. It's spitting Hollow out of the sky, and I can't reach you before dark."],
  ["RHEA", "The fire pit by the ambulance. Somebody built it for you. Light it. Stay in the light."],
];

/** Played when the loop resets. Index = loop count (last one repeats). */
export const LOOP_WAKE: Line[][] = [
  [],
  [
    ["YOU", "Rhea. I died. I felt it."],
    ["RHEA", "What? You're right here, {name}. You never left the fire."],
    ["YOU", "Then why do I remember the dark?"],
  ],
  [
    ["YOU", "Same moons. Same smoke. Same fire."],
    ["RHEA", "{name}, you're scaring me."],
    ["YOU", "Good. Stay scared. It keeps you alive."],
  ],
  [
    ["RHEA", "Sleeper? Tap the radio if you can hear me. Anything."],
    ["YOU", "I know. I always know what you're going to say."],
    ["RHEA", "Then tell me how tonight ends."],
    ["YOU", "Differently."],
  ],
  [["YOU", "Again. The shards remember. So do I."]],
];

export const NIGHT_OPENERS: Line[][] = [
  [["RHEA", "First night out here. Keep the fire burning. Whatever comes out of the dark, it hates the light."]],
  [["RHEA", "I found tracks by the river. Bare feet. Dozens of them. Heading your way."]],
  [["RHEA", "I keep hearing my name in the static. In my own voice. That's normal, right?"], ["YOU", "Totally normal."], ["RHEA", "You're a terrible liar."]],
  [["RHEA", "The second moon looks bigger tonight. Tell me I'm wrong."], ["YOU", "You're wrong."], ["RHEA", "Liar."]],
  [["RHEA", "Something big is walking toward your fire. Something that used to be the Warden."]],
  [["RHEA", "I tried to walk to you today. Six hours. I ended up right where I started."]],
  [["RHEA", "If I stop answering, keep the fire lit anyway. Promise me."], ["YOU", "Promise."]],
  [["RHEA", "The Hollow are learning. They watched you fight last night."]],
  [["CHOIR", "Ten thousand and one. Stop counting the nights. We stopped long ago."]],
];

export interface Omen {
  id: string;
  name: string;
  text: string;
  speed?: number;
  shardMul?: number;
  dmg?: number;
  waveGap?: number;
  echo?: number;
  bias?: "runner" | "brute" | "shaman";
  starfall?: boolean;
  quiet?: boolean;
  fog?: number;
  blood?: boolean;
}

export const OMENS: Omen[] = [
  { id: "blood", name: "BLOOD MOON", text: "The Hollow are frenzied. They move faster, and every shard counts double.", speed: 1.25, shardMul: 2, blood: true },
  { id: "choir", name: "CHOIR NIGHT", text: "Shamans lead the storm. The Echoes are louder tonight.", bias: "shaman", echo: 1 },
  { id: "quiet", name: "THE QUIET", text: "No barks. No warning. They hit harder, but every kill heals you.", dmg: 1.3, quiet: true },
  { id: "starfall", name: "STARFALL", text: "Shards rain from the sky. Go get them before the storm.", starfall: true },
  { id: "iron", name: "IRON HOLLOW", text: "Brutes march tonight, and they're coming for the fire.", bias: "brute" },
  { id: "thin", name: "THIN SKY", text: "The rift is torn wide. Waves come faster.", waveGap: 0.6 },
  { id: "fog", name: "THE DROP FOG", text: "A white fog rolls in. You won't see them until they're close.", fog: 0.03, bias: "runner" },
  // the blueprint's Omens (omens.ts): each with a tell, a rule and a way back
  { id: "falsedawn", name: "FALSE DAWN", text: "Light comes early tonight. Don't trust it until the moons are gone." },
  { id: "deadfreq", name: "DEAD FREQUENCY", text: "When the storm hits, Rhea's channel dies. Retune the radio at the fire." },
  { id: "double", name: "THE DOUBLE", text: "Someone is walking your last route. It's you. Let it pass." },
  { id: "ashfall", name: "ASHFALL", text: "Ash comes down like snow. Follow the firelight home." },
  { id: "borrowed", name: "BORROWED VOICE", text: "A voice you trust will call from the wrong side of the fire. Don't go." },
  { id: "cold", name: "COLD FIRE", text: "The fire burns pale and hungry. Bring it kindling from two caches." },
];

export const OMEN_LINES: Record<"falseDawn" | "retuned" | "cold" | "coldFixed", Line[]> = {
  falseDawn: [["RHEA", "{name}, look up. Both moons are still there. That isn't the sun. Get back to the fire."]],
  retuned: [["RHEA", "{name}? There you are. I lost you for a while. I kept talking anyway."]],
  cold: [["RHEA", "Your fire's the wrong colour. It's burning cold. Find it something dry, or it won't last the storm."]],
  coldFixed: [["RHEA", "That's better. That's the orange I like."]],
};
/** Borrowed Voice: someone you trust, slightly wrong, from the wrong side. */
export const BORROWED: Line[][] = [
  [["RHEA", "{name}, I'm out here. Come away from the fire. It's safer in the dark.", { pitch: 1.03, rate: 0.9, fx: "far", radio: false }]],
  [["INES", "Ten thousand and one. Over here. I've found a door.", { pitch: 0.97, rate: 0.88, fx: "far", radio: false }]],
  [["TRADER", "Vance sent me. She says leave the fire and follow me.", { pitch: 0.95, rate: 0.88, fx: "far", radio: false, name: "Dez" }]],
];
export const FIRST_NIGHT_OMEN: Omen = { id: "first", name: "THE FIRST NIGHT", text: "Scavenge the wreckage. Get back to the fire before the storm." };
export const WARDEN_OMEN: Omen = { id: "warden", name: "WARDEN'S ECHO", text: "Patient One won't stay dead. He's coming for the fire.", bias: "brute" };

export const DAWN_LINES: Line[][] = [
  [["RHEA", "Sun's up. Or whatever that is. You made it, {name}."]],
  [["RHEA", "Dawn. I could hear you fighting from here. Rest."]],
  [["YOU", "Still here."], ["RHEA", "Still here."]],
  [["RHEA", "That's another night. I'm marking them on my arm."]],
];

// ---------------------------------------------------------------- WORLD MEMORY
// The loop keeps evidence. These play the first time each change is noticed.
export const MEM_CAIRN: Line[] = [["YOU", "That cairn wasn't here last time."], ["RHEA", "Last time?"], ["YOU", "Never mind."]];
export const MEM_TREE: Line[] = [["YOU", "That tree was standing yesterday. Or whenever yesterday was."]];
export const MEM_MAST: Line[] = [["RHEA", "{name}, the mast light's out. I can't find you without it."], ["YOU", "Then I'll find you."]];
/** Back at the ambulance after a fall in the story: a new mark, freshly cut. */
export const FRESH_MARK: Line[][] = [
  [["YOU", "That one's new. Under the others. The metal's still bright."], ["RHEA", "{name}? You went quiet. Like you were somewhere else."]],
  [["YOU", "Another one. Every time I wake up there's another one."]],
  [["YOU", "Two of them now. Who's cutting them? I never see a knife."], ["RHEA", "Maybe you don't want to."]],
  [["YOU", "I stopped asking who makes them. I just count."]],
];
// ---------------------------------------------------------------- side stories
const DZ = { name: "Dez" };
export const SQ_TEO_ASK: Line[] = [
  ["TEO", "You read the wall. Good. Then read me something."],
  ["TEO", "I can't remember what I was called before the number. All these years of fires, and that's the one thing that went."],
  ["TEO", "The first of us nailed our bands to a post at the old camp. Mine was the one the sun never got to. Bring it here."],
];
export const SQ_TEO_FOUND: Line[] = [
  ["YOU", "Zero zero three four. Still readable. And under it, scratched in with something sharp: T-E-O-D."],
];
export const SQ_TEO_BACK: Line[] = [
  ["TEO", "Thirty-four."],
  ["YOU", "There's more. Scratched in underneath. T, E, O, D."],
  ["TEO", "Teodor. My mother called me Teodor when she was angry and Teo when she wasn't."],
  ["TEO", "Hm. I'd decided I'd made the Teo up."],
  ["TEO", "Keep the shards. I've no use for them. I've got a name."],
];
export const SQ_INES_ASK: Line[] = [
  ["INES", "See the lamps by the gate? Every one came out of an emergency kit off a plane like yours."],
  ["INES", "There's one more kit in your wreck. I've seen the red of it through the hull. I can't go back in there. You can."],
];
export const SQ_INES_FOUND: Line[] = [
  ["YOU", "An emergency kit. Two lamps, flares, and a card in the lid: Inspected. R. Vance."],
  ["RHEA", "I checked every kit on that plane myself. Twice. Bring her the lamps, {name}."],
];
export const SQ_INES_BACK: Line[] = [
  ["INES", "Two more lamps. That's one for every year since Teo stopped counting."],
  ["INES", "Your radio woman packed this? Tell her the lamps work. Tell her somebody's using them."],
  ["RHEA", "I heard. ...Thank you, Ines."],
];
export const SQ_DEZ_ASK: Line[] = [
  ["TRADER", "Nine years I've had a radio woman in my head, and never once got a word back to her.", DZ],
  ["TRADER", "There's a relay box at the foot of the mast. Okafor rigged it on the first run. Wire it back up and I'll do the rest.", DZ],
];
export const SQ_DEZ_FOUND: Line[] = [
  ["YOU", "The relay's wired. The light's green."],
  ["RHEA", "{name}? Something just opened up on the band. A second channel. Who's on it?"],
];
export const SQ_DEZ_BACK: Line[] = [
  ["TRADER", "Vance. It's Reyes. Can you hear me properly?", DZ],
  ["RHEA", "Dez. I can hear you. I can actually hear you."],
  ["TRADER", "I wanted to say it wasn't your fault. The windscreen. Any of it. You flew them because you were looking for him.", DZ],
  ["RHEA", "...I know. I'm trying to know it."],
  ["TRADER", "Try harder. That's from Okafor too. He'd have said it shorter.", DZ],
];
export const MEM_BANDS: Line[] = [["YOU", "Wristbands on the stones by the fire. Mine. More of them every time."]];
// Escalation around the fire, one beat per night, slowly.
export const MEM_SHAPE: Line[] = [["YOU", "Someone at the edge of the light again."], ["RHEA", "Same one?"], ["YOU", "I think it's always the same one."]];
export const MEM_VOICE: Line[] = [
  ["RHEA", "Sleeper? Over here.", { name: "From the trees", radio: false, rate: 0.85 }],
  ["RHEA", "{name}, that wasn't me. I didn't say anything. I swear I didn't say anything."],
];
export const MEM_PAGE: Line[] = [["YOU", "There's a page by the fire. The registry. My line."], ["RHEA", "Is the ink"], ["YOU", "Still wet."]];
export const MEM_STANDOFF: Line[] = [["RHEA", "They've stopped at the edge of the light. Why have they stopped?"], ["YOU", "They're waiting to see if I remember."]];
export const MEM_TEAR: Line[] = [["CHOIR", "Again."]];
export const MEM_UNDERSTAND: Line[] = [
  ["YOU", "I understand it now. It isn't punishing me. It's waiting for me to build the fire."],
  ["RHEA", "Then build it. I'll be on the radio. I'm always on the radio."],
];

export const FIRE_LOW: Line[] = [["RHEA", "The fire's dying! Get back to it!"]];

// ---------------------------------------------------------------- ECHOES
// Twelve recordings from subjects who fell before. Collected across both
// modes; the last one only appears once the other eleven are found. Numbers
// match the registry the player reads at the fire (records.ts).
export interface Echo {
  id: number;
  patient: string;
  lines: Line[];
}

const E = (patient: string, pitch: number, text: string): Line => ["ECHO", text, { name: `Patient ${patient}`, pitch }];

export const ECHOES: Echo[] = [
  { id: 0, patient: "0007", lines: [E("0007", 1.2, "Patient seven. Day one. They said it was a clinical trial. They said I'd be home by spring.")] },
  { id: 1, patient: "0412", lines: [E("0412", 0.8, "Four twelve. The shards sing when you're close to the towers. Don't sing back.")] },
  { id: 2, patient: "1123", lines: [E("1123", 1.4, "Eleven twenty three. I forgot my daughter's name today. I wrote it on my arm. Now I can't read my own handwriting.")] },
  { id: 3, patient: "2031", lines: [E("2031", 0.7, "Twenty thirty one. The masks aren't for war. They're so we don't have to see who we used to be.")] },
  { id: 4, patient: "3344", lines: [E("3344", 1.0, "Thirty three forty four. Meridian sends one of us through every few days. Like feeding something.")] },
  { id: 5, patient: "4382", lines: [E("4382", 1.3, "Forty three eighty two. They'll list me as missing. I'm not missing. The Warden was kind once. He taught me how to make fire. He kept asking if anyone had a sister called Ree.")] },
  { id: 6, patient: "5063", lines: [E("5063", 0.9, "Fifty sixty three. There's a voice on the radio every time one of us falls. Warm. Funny. Calls herself Rhea.")] },
  { id: 7, patient: "6071", lines: [E("6071", 0.6, "Sixty seventy one. Fall. Forget. Belong. It isn't a prayer. It's a set of instructions.")] },
  { id: 8, patient: "7291", lines: [E("7291", 1.1, "Seventy two ninety one. Transferred, they'll say. The second moon is closer every night. I measured it with my thumb.")] },
  { id: 9, patient: "9843", lines: [E("9843", 1.5, "Ninety eight forty three. If you're the last one, listen. The door doesn't lead home. Home is what it eats.")] },
  { id: 10, patient: "10000", lines: [E("10000", 1.0, "Ten thousand. There was a fire pit by the wreck when I landed. Already built. Like somebody knew. I kept it lit. Whoever you are, keep it lit.")] },
  {
    id: 11,
    patient: "10001",
    lines: [
      ["YOU", "Ten thousand and one. {name}. If you're hearing this, it's already happened. I've done this before. Many times.", { name: "Patient 10001" }],
      ["YOU", "I built the fire. I carried the case to it. I wrote us into the book, so you'd know you were expected.", { name: "Patient 10001" }],
      ["YOU", "Stop counting the nights. Start counting the people. Find Rhea.", { name: "Patient 10001" }],
      ["RHEA", "{name}? Who were you talking to?"],
      ["YOU", "Me."],
    ],
  },
];

/** What each Echo shakes loose: one memory of your own, in order of finding
 *  (the twelfth is after your own voice). Somebody is waiting at home. */
export const PAST: Line[][] = [
  [["YOU", "There was a bracelet. Woven. Green and yellow thread. Somebody cut it off to put this band on."], ["RHEA", "Is that why you pick at it?"], ["YOU", "I think so."]],
  [["YOU", "Juno."], ["RHEA", "Who's Juno?"], ["YOU", "I don't know yet. But I said it like I've said it a thousand times."]],
  [["YOU", "A kitchen. Two chairs. One of them always mine. She did her homework on the other one."], ["RHEA", "She?"], ["YOU", "Juno. My sister. I think I raised her."]],
  [["YOU", "She laughs like a car that won't start. It makes everybody else laugh."]],
  [["YOU", "Hospital lights. A waiting room. I knew every snack in the vending machine by heart."], ["RHEA", "Sounds like my brother's year."]],
  [["YOU", "Her kidneys. The list was long, and we were near the bottom of it."]],
  [["YOU", "A man in a good coat. Meridian. He said transit trial. Six weeks. Treatment paid for the next of kin."], ["RHEA", "Oh, {name}."]],
  [["YOU", "I signed in a car park. On the bonnet of his car."], ["RHEA", "They like car parks. The pilots signed in one too."]],
  [["YOU", "She made me promise. Home by spring."], ["RHEA", "That's what they told patient seven."], ["YOU", "They tell everyone that. I still believe it."]],
  [["YOU", "The last thing she did was tie the bracelet on. Double knot. So it doesn't fall off where you're going."]],
  [["YOU", "Rhea. I didn't fall through by accident. I sold myself to Meridian so she'd get a kidney."], ["RHEA", "No. You bought her one. There's a difference."]],
  [["YOU", "Every loop I forget her. And every time, I remember on the way out."], ["RHEA", "Then this time, remember on the way in. Say her name."], ["YOU", "Juno."]],
];
export const ECHO_FIRST_FIND: Line[] = [["RHEA", "{name}? Your signal just doubled. Like there are two of you standing there."]];

// ---------------------------------------------------------------- THE CAMP
/** Said as each piece of the camp goes up (camp.ts). */
export const CAMP_BUILT: Record<"pit" | "storage" | "shelter" | "medic" | "radio" | "table", Line[]> = {
  pit: [["YOU", "Stones round it. It'll hold the heat now."]],
  storage: [["YOU", "Somewhere to keep things. Somewhere that stays put."]],
  shelter: [
    ["YOU", "A roof. More or less."],
    ["YOU", "First time it's felt like I'm staying."],
  ],
  medic: [
    ["YOU", "Clean cloth. Needle. Everything laid out in the right order."],
    ["YOU", "I don't remember learning the right order."],
  ],
  radio: [
    ["YOU", "Rhea. Is that better?"],
    ["RHEA", "Clear as anything. What did you do?"],
    ["YOU", "Built a radio out of a broken one."],
  ],
  table: [
    ["YOU", "Everything I've found, in one place."],
    ["YOU", "Some of these pencil marks were here already. Same hand as mine."],
  ],
};
/** Calling her from the camp set. Which one you get shifts from life to life. */
export const CAMP_RADIO: Line[][] = [
  [["YOU", "Still there?"], ["RHEA", "Still here. Still no planes."]],
  [["RHEA", "You sound closer when you're at your fire. I know that's not how radios work."]],
  [["YOU", "Talk to me about anything."], ["RHEA", "There's a song stuck in my head and I can't remember a single word of it."]],
  [["RHEA", "Keep the fire high tonight. I don't know why I said tonight. It's always tonight."]],
];

// ---------------------------------------------------------------- CHAPTER II: THE THING IN THE DARK
export const CH2_RING: Line[] = [
  ["YOU", "Prints. All the way round the fire."],
  ["RHEA", "An animal?"],
  ["YOU", "Bare feet. It stopped every few steps. Like it was listening."],
  ["YOU", "Then it went that way."],
  ["RHEA", "That's toward the Blackwood. Don't."],
  ["YOU", "It knows where I sleep. I want to know where it goes."],
];
/** Rhea's voice, from the trees. It isn't Rhea. */
export const CH2_MIMIC: Line[] = [["RHEA", "Over here. Quickly.", { radio: false, fx: "far" }]];
export const CH2_NOT_ME: Line[] = [
  ["YOU", "Rhea? Where are you?"],
  ["RHEA", "Where I always am. On the radio."],
  ["YOU", "I just heard you. Out there, in the trees."],
  ["RHEA", "That wasn't me."],
];
/** A later attempt: the one in the trail knows you. */
export const CH2_KNOWS: Line[] = [["HOLLOW", "Again."]];
export const CH2_FOLLOWED: Line[] = [
  ["YOU", "It's behind me. It isn't trying to catch up."],
  ["RHEA", "Then what's it doing?"],
  ["YOU", "Seeing where I go."],
];
/** The first major Echo: a patient who was here before, at the same fire. */
export const CH2_ECHO: Line[] = [
  ["ECHO", "Second day. It walked round my fire in the night. All the way round.", { name: "Patient 4012" }],
  ["ECHO", "It isn't hunting me. Hunting would be quicker.", { name: "Patient 4012" }],
  ["ECHO", "It wants to know where I go. So I stopped going anywhere.", { name: "Patient 4012" }],
  ["ECHO", "If you can hear this, you made a fire too.", { name: "Patient 4012" }],
];
export const CH2_ECHO_FRAGMENT = "It wants to know where you go.";
export const CH2_AFTER_ECHO: Line[] = [
  ["RHEA", "You went quiet. Are you all right?"],
  ["YOU", "It's my second day too."],
  ["RHEA", "What?"],
  ["YOU", "Nothing. I'm coming back."],
];
export const CH2_RHEA_CUT: Line[] = [["RHEA", "There you are. Listen, I went back through the transfer logs. Your flight was never—"]];
export const CH2_RHEA_GONE: Line[] = [
  ["YOU", "Rhea?"],
  ["YOU", "Rhea. Say something."],
];
export const CH2_SIGNAL: Line[] = [
  ["YOU", "That's not her."],
  ["YOU", "It's close. It's coming from out there."],
];
export const CH2_HIDE_NEAR: Line[] = [["YOU", "I walked right past here this morning."]];
export const CH2_CAMERA_1: Line[] = [
  ["YOU", "It's pointed at the crash."],
  ["YOU", "Somebody's been watching us."],
];
export const CH2_CAMERA_2: Line[] = [
  ["YOU", "It started recording at two fifty-one."],
  ["YOU", "We came down at twelve minutes past three."],
];
/** Out of the black: she's back. Chapter III begins. */
export const CH3_OPEN: Line[] = [
  ["RHEA", "Can you hear me? Please. Say anything."],
  ["YOU", "I'm here."],
  ["RHEA", "You were gone four hours. Everything went dead. What happened?"],
  ["YOU", "Somebody filmed the crash, Rhea. From before it happened."],
  ["RHEA", "That's not possible."],
  ["YOU", "Then somebody knew."],
  ["RHEA", "Okay. Okay. Before anything else, get back to your fire. Please. I need to know you're somewhere warm."],
];
/** Chapter III, at the fire: one minute where nothing is chasing anybody. */
export const CH3_BREATHER: Line[] = [
  ["RHEA", "Are you at the fire?"],
  ["YOU", "Sitting at it. Not doing much else."],
  ["RHEA", "Good. Stay a minute. Everything out there can wait one minute."],
  ["YOU", "Rhea. Your brother. The one in the bed."],
  ["RHEA", "Noah."],
  ["RHEA", "Motorbike. Wet road. A year of machines breathing for him. Then a company came with a clipboard."],
  ["YOU", "Meridian."],
  ["RHEA", "They said they had a trial. That they could wake him. I signed before the man finished his sentence."],
  ["YOU", "Did they? Wake him?"],
  ["RHEA", "They moved him. Somewhere I wasn't cleared for. So I took this job to find out where."],
  ["RHEA", "Forty transfers. I talk to every one of them. In case one of them is him."],
  ["YOU", "And?"],
  ["RHEA", "And they never are. ...Your turn. Something true."],
  ["YOU", "I keep reaching for something on my wrist that isn't there."],
  ["RHEA", "That's not nothing. That's somebody."],
  ["RHEA", "There are towers north of you. Old ones. Your signal's riding on something up there. If anyone's listening, that's where from."],
  ["YOU", "Rhea. What if one of them is him?"],
  ["RHEA", "...Then I hope he remembers me."],
];

// ---------------------------------------------------------------- DYING, AFTER THE FIRST NIGHT
/** Waking at the fire again. Nobody explains it. */
export const WAKE_AGAIN: Line[][] = [
  [
    ["RHEA", "You went quiet for a minute there."],
    ["YOU", "I was out. I think."],
  ],
  [
    ["RHEA", "Careful past the big rock this time."],
    ["YOU", "This time?"],
    ["RHEA", "I don't know why I said that."],
  ],
  [
    ["YOU", "Somebody's fed the fire."],
    ["RHEA", "Well, it wasn't me."],
  ],
  [
    ["RHEA", "Welcome back."],
    ["YOU", "Back from where?"],
    ["RHEA", "I meant to the fire. Didn't I?"],
  ],
];
/** The trader, after you've died a couple of times. Once. */
/** The first time you sit at his table once the towers are waking: Rhea hears him. */
export const TRADER_DEZ: Line[] = [
  ["RHEA", "{name}. Who's at the table? Get them to say something. Let me hear them."],
  ["YOU", "She wants to hear your voice."],
  ["TRADER", "Hello, Vance."],
  ["RHEA", "...Reyes?"],
  ["TRADER", "Nobody's called me that in nine years.", { name: "Dez" }],
  ["YOU", "Nine years? We crashed four days ago."],
  ["TRADER", "You did. The windscreen came in and I went out. The door spat me down early. Time runs wrong on the way through.", { name: "Dez" }],
  ["RHEA", "Okafor said you were gone. On the recording."],
  ["TRADER", "He held the stick to the end. I heard that too. I hear everything on this side.", { name: "Dez" }],
  ["RHEA", "You heard me? On the radio? Every night?"],
  ["TRADER", "Every night. Talking to sleepers on an open channel. I never answered.", { name: "Dez" }],
  ["RHEA", "Why not?"],
  ["TRADER", "Because then I'd have to tell you how it ends.", { name: "Dez" }],
  ["YOU", "How does it end?"],
  ["TRADER", "Buy something, {name}. You're going to need it.", { name: "Dez" }],
];
export const TRADER_KNOWS: Line[] = [
  ["TRADER", "You look better than last time."],
  ["YOU", "Last time?"],
  ["TRADER", "Hm? Never mind me."],
];

// ------------------------------------------------------------------ Rhea, between the beats (rhea.ts)
/** First time you walk into a place. */
export const RHEA_REGION: Partial<Record<"blackwood" | "scar" | "station" | "oldcamp" | "towers" | "warden" | "settlement" | "basin", Line[]>> = {
  blackwood: [["RHEA", "You've gone into the dark trees. I can hear it in your breathing. Keep talking to me if it gets bad."]],
  scar: [["RHEA", "The signal goes funny around you. Is the ground blue there? Don't stand on the bright parts."]],
  station: [["RHEA", "That's the old watch post. Someone sat up there for years writing things down. I never found out who."]],
  oldcamp: [["RHEA", "The Old Camp. People lived there before the fire got hard to keep. Be gentle with their things."]],
  towers: [["RHEA", "You hear that hum? That's the towers. They get louder when they're working. I don't know what for."]],
  warden: [["RHEA", "{name}. Those are his stones. Please be careful. Please come back."]],
  settlement: [["RHEA", "There's a fire there that isn't ours. They were people too. Most of them still are."]],
  basin: [["RHEA", "You're breaking up. The basin eats radio. If I go quiet, it's not because I stopped."]],
};
/** A wristband in your hand. */
export const RHEA_BAND: Line[][] = [
  [["RHEA", "Another band? Read me the number. ...I'll write it down. Somebody should."]],
  [["RHEA", "Every one of those was somebody's whole name, once. Now it's four digits."]],
  [["RHEA", "You keep finding them. I keep hoping one of them is a name I know."]],
];
/** Back at the fire after a long time out. */
export const RHEA_FIRE: Line[][] = [
  [["RHEA", "You're back at the fire. I can hear it crackle. Good. Sit a minute."]],
  [["RHEA", "There you are. I was counting. Don't make me count that high again."]],
  [["RHEA", "Home, sort of. Warm your hands before you go out again."]],
  [["RHEA", "I always know when you're back. You go quiet in a different way."]],
];
/** Optional talks, opened by trust. They change nothing but what you know. */
export const RHEA_TRUST_1: Line[] = [
  ["YOU", "Rhea. Why do you talk to people who can't answer?"],
  ["RHEA", "Because my brother couldn't. A whole year. The nurses talked over him like he was furniture."],
  ["RHEA", "So I promised. Every bed I ever sat next to, I talk. Just in case someone's in there, listening."],
  ["RHEA", "...Someone was."],
];
export const RHEA_TRUST_2: Line[] = [
  ["YOU", "What will you do, after?"],
  ["RHEA", "After? I don't think about after. I think about the next fire."],
  ["RHEA", "...That's a lie. I think about a kitchen. A window. Somebody else's turn to keep watch."],
  ["RHEA", "If there's an after, {name}, I'd like you to be in it. Even if you don't remember why."],
];

// ------------------------------------------------------------------ more side stories (sidequests.ts)
const MAREN = { name: "Maren", pitch: 0.96, rate: 0.92 } as const;
const OREN = { name: "Oren", pitch: 0.88, rate: 0.95 } as const;

// The Empty Chair
export const SQ_CHAIR_ASK: Line[] = [
  ["INES", "That chair's for Abel. Don't sit in it.", MAREN],
  ["INES", "He went for wood and didn't come back. But I hear him at night, out past the north stones. He calls my name.", MAREN],
  ["INES", "They won't go. They say it isn't him. You go. Please. Tell me what's out there.", MAREN],
];
export const SQ_CHAIR_FOUND: Line[] = [
  ["YOU", "A cairn. Old. Moss on every stone. A band on top: Patient 2107. Abel."],
  ["YOU", "He's been here a long time. Many fires. Whatever calls her name, it isn't him."],
];
export const SQ_CHAIR_TRUTH: Line[] = [
  ["YOU", "I found him, Maren. Under stones. It's been years. The voice isn't Abel."],
  ["INES", "...I know. I think I knew. I just wanted someone else to say it.", MAREN],
  ["INES", "He used to work the towers before we came down. He said they weren't built to send. They were built to listen.", MAREN],
  ["INES", "Take that with you. He'd want it used.", MAREN],
];
export const SQ_CHAIR_KIND: Line[] = [
  ["YOU", "I didn't find him. Just trees."],
  ["INES", "Then he's still out there. Good. I'll keep his chair warm.", MAREN],
  ["INES", "Sit with me a while? Not in his. In yours.", MAREN],
];

// Patient 4382
export const SQ_4382_ASK: Line[] = [
  ["INES", "You read bands now? Then find mine on the wall. Four three eight two."],
  ["INES", "I took it off the day I stopped counting days. I want to see if I can still look at it."],
];
export const SQ_4382_FOUND: Line[] = [["YOU", "Four three eight two. Bottom row, nearly white. Somebody tied a thread through it, twice."]];
export const SQ_4382_BACK: Line[] = [
  ["INES", "That's the one. The thread was my daughter's. She was six. She'll be... I don't know what she'll be."],
  ["INES", "Everyone here asks the same thing: if a door opened, would you go?"],
  ["INES", "I would. And I'm scared she'd look at me like a stranger. Like a number. That's why I stay and light the lamps."],
  ["INES", "Keep it for me a while. If you go home, someone should carry it."],
];

// Nine Years of Silence
export const DEZ_JOURNAL = [
  "DEZ REYES — LOG, IN PENCIL",
  "Day 3: Radio works. Nobody answers. Okafor says batteries for a year if we're careful.",
  "Day 90: Okafor rigged a relay at the mast. Went to test the far side. Asked me to come. I said I was tired.",
  "Day 91: Lit the fire high all night.",
  "Year 2: Built the table. Trading keeps the hands busy. Stopped saying the date. Started saying his name instead.",
  "Year 6: A woman on the channel. Vance. She talks to someone in a bed like they can hear. I answer every night. She never hears. Maybe that's fair.",
  "Year 9: If anyone reads this: wire the relay. Tell her it wasn't her fault. Tell me it wasn't mine.",
];
export const SQ_DEZ9_ASK: Line[] = [
  ["TRADER", "You wired the relay. She talks to me now. Every night. I don't know what to do with that.", { name: "Dez" }],
  ["TRADER", "My log's under the table. Read it, if you want. Then tell me if I've earned the right to keep talking to her.", { name: "Dez" }],
];
export const SQ_DEZ9_FOUND: Line[] = [
  ["TRADER", "Year one. This is Reyes on the mast. Okafor, if you can hear this, the fire's lit.", { name: "Dez", radio: true }],
  ["TRADER", "Year four. Okafor. ...Just checking the channel.", { name: "Dez", radio: true }],
  ["TRADER", "Year seven. Vance, it's Reyes. You can't hear me. I'll say it anyway. Goodnight.", { name: "Dez", radio: true }],
];
export const SQ_DEZ9_BACK: Line[] = [
  ["YOU", "You kept the fire lit for him. Every night. For nine years."],
  ["TRADER", "He asked me to come with him. I said I was tired. That's the whole story. Nine years of it.", { name: "Dez" }],
  ["YOU", "You told Rhea it wasn't her fault. Try saying it to yourself."],
  ["TRADER", "...It wasn't my fault. Huh. Sounds stupid out loud. Okafor would've laughed at me.", { name: "Dez" }],
];

// The Last Wristband
export const SQ_LAST_ASK: Line[] = [
  ["TRADER", "I lost my brother's band near where you came down. By the stones. Bring it back and I'll owe you.", OREN],
];
/** What you find there depends on how many times the world has reset. */
export const SQ_LAST_FOUND = (loops: number): Line[] =>
  loops === 0
    ? [["YOU", "His brother's band, in the moss. And under it another one. Ten thousand and one. Mine. I'm wearing mine."]]
    : [
        ["YOU", "His brother's band. And under it, one of mine. Ten thousand and one, scratched with a tally: " + (loops + 1) + "."],
        ["YOU", "I've been here before. I left it for myself."],
      ];
export const SQ_LAST_BACK = (loops: number): Line[] =>
  loops === 0
    ? [
        ["TRADER", "A band? I didn't... my brother? I had a brother?", OREN],
        ["TRADER", "Keep it. It sounds like somebody I'd have liked. I'm sorry. Things go, here.", OREN],
      ]
    : [
        ["TRADER", "You again. With a band. You brought me one last time too, didn't you? I can tell by your face.", OREN],
        ["TRADER", "Every time you come back, I've forgotten him again. Every time, you remember. Keep doing that.", OREN],
      ];

// ------------------------------------------------------------------ the Echo at the fire (echo.ts)
const P7 = { name: "Patient 0007", pitch: 1.18 } as const;
/** She notices you. */
export const VIGNETTE_NOTICE: Line[] = [["ECHO", "...You can see me? Nobody ever looks this way.", P7]];
export const VIGNETTE_SIT: Line[] = [
  ["ECHO", "This was my fire, first. Before the camp, before the plane. I lit it the night I came through.", P7],
  ["YOU", "Patient seven."],
  ["ECHO", "Is that what's left? A number by a fire. Well. Better than nothing by a fire.", P7],
  ["ECHO", "They told me I'd be home by spring. I've seen so many springs here. None of them were mine.", P7],
  ["ECHO", "Keep it lit for the next one. Somebody always comes. Somebody always needs the light.", P7],
];
export const VIGNETTE_LEFT: Line[] = [["ECHO", "Oh. Of course. Go on, then. It's warm when you get back.", P7]];

// ------------------------------------------------------------------ the director's extras (director.ts)
const HOL = { pitch: 0.62, rate: 0.82, fx: "far", radio: false } as const;
/** A patrol that has learned your hiding place, talking itself into checking. */
export const HOLLOW_CHECKING: Line[] = [["HOLLOW", "...the green. The green place. Again. Look. Look in the green.", HOL]];
/** Her voice, out of the trees. */
export const RADIO_ODD: Line[] = [["RHEA", "{name}? ...{name}, can you hear me? I'm on the other set. The old one.", { fx: "far", radio: false }]];
/** The handset. What's on it depends on how many times you've woken here. */
export const OLD_HANDSET = (loops: number): Line[] => [
  ["YOU", "An old handset. Battery nearly gone. It's playing on a loop."],
  ["RHEA", "If you find this one, it means you lost the other radio again. That's all right. You always do.", { radio: true }],
  loops > 0
    ? ["RHEA", "Last time you told me to leave a set out here for you. So here it is. Hi. I've missed you.", { radio: true }]
    : ["RHEA", "I'll leave this one out here in case. I don't know why I think you'll need it. I just do.", { radio: true }],
];
/** One Hollow waking the others: the words they have left. */
export const HOLLOW_CALLS: Line[][] = [
  [["HOLLOW", "Here. HERE. Warm one. Come.", HOL]],
  [["HOLLOW", "...a person. A person! Wake. Wake up.", HOL]],
  [["HOLLOW", "Found. Found it. Don't let it go home.", HOL]],
];

// ---------------------------------------------------------------- INTERLUDE: THE VILLAGE THAT WAITED
// Between Teo's fire and the Long Road. Lowmere was Meridian's staff village on
// this side; the night the trucks came, everyone boarded but one. Her evening
// is still going round: the doors, the chairs, the radio reading the weather.
const MARA = { name: "Echo · Mara Ashby", pitch: 1.02, rate: 0.95 };
const SOL = { name: "Echo · Sol Halloran", pitch: 0.7, rate: 0.84 };
const JUNE = { name: "Echo · June Halloran", pitch: 1.06, rate: 0.9 };
const TEACH = { name: "Echo · Miss Dunne", pitch: 1.0, rate: 1.0 };
export const VILLAGE_OPEN: Line[] = [
  ["INES", "Before you walk anywhere. Your radio woman should hear this."],
  ["INES", "West of here, past the black trees, there's a village. Lowmere. Meridian built it for their own people."],
  ["TEO", "Nobody goes to Lowmere."],
  ["INES", "The lights went out six years ago and the radio's still reading the weather. Every night. Same forecast."],
  ["RHEA", "Lowmere. I know Lowmere. I flew the supply runs in."],
  ["RHEA", "They emptied it in one night. My log just says the trucks went north."],
  ["YOU", "North. Where you want me to go."],
  ["RHEA", "...Yes."],
  ["INES", "There'll be a register. Meridian wrote everything down. Even that."],
  ["YOU", "Then I'll go and read it."],
];
export const VILLAGE_ARRIVE: Line[] = [
  ["YOU", "Every door's open. Every one."],
  ["YOU", "There's a table set in that one. Plates out. Like they just stood up."],
  ["RHEA", "Six years, {name}. Nobody's sat at that table for six years."],
];
export const VILLAGE_CLOCK: Line[] = [["YOU", "Seven forty-two. Every clock in this place stopped at seven forty-two."]];
export const VILLAGE_GEN_FOUND: Line[] = [
  ["YOU", "Generator shed. The drum's full. Somebody topped it up on their way out."],
  ["RHEA", "Who fills a generator on the night they leave?"],
  ["YOU", "Someone who wanted the lights left on."],
];
export const VILLAGE_GEN_HUM: Line[] = [["HOLLOW", "Lights. Lights in the houses. Somebody's home.", { pitch: 0.6 }]];
export const VILLAGE_LIT: Line[] = [
  ["RADIO", "...good evening, Lowmere. Dry tonight. Cooler later. Wind from the north."],
  ["RADIO", "Trucks leave the square at half past seven. One bag each, please. Wristbands on."],
];
export const WREN_FIRST: Line[] = [
  ["WREN", "You came back."],
  ["WREN", "Did you bring the others?"],
  ["YOU", "Hey. It's all right. What's your name?"],
  ["WREN", "Mum says I'm not to talk to the patients."],
  ["RHEA", "{name}? Who are you talking to? I've only got one signal down there. Yours."],
];
export const VILLAGE_SEARCH: Line[] = [["YOU", "Three houses with a lamp in the window. She ran into one of them. I'll look in all three."]];
export const MEM_ASHBY: Line[] = [
  ["ECHO", "One bag, Wren. One. Put the rest back.", MARA],
  ["WREN", "Biscuit doesn't count as a bag."],
  ["ECHO", "Biscuit can't come where we're going, love.", MARA],
  ["WREN", "Then where's he going to go?"],
  ["ECHO", "Eat your tea. Half past seven, the trucks.", MARA],
  ["WREN", "I'm not hungry."],
];
export const MEM_ASHBY_AFTER: Line[] = [["YOU", "Her plate's still full."]];
export const MEM_HALLORAN: Line[] = [
  ["ECHO", "Forty years in houses Meridian built. I'm not getting on their truck, June.", SOL],
  ["ECHO", "It isn't their truck, Sol. It's the only truck.", JUNE],
  ["ECHO", "North. They say the pickup's north. There's nothing north but that light.", SOL],
  ["ECHO", "Then we'll go and look at the light together. Coat on.", JUNE],
  ["ECHO", "Seven down. Somewhere better. Six letters.", SOL],
  ["ECHO", "Leave it, love. Finish it when we're back.", JUNE],
];
export const MEM_HALLORAN_AFTER: Line[] = [["RHEA", "When we're back. They all thought they were coming back."]];
export const MEM_SCHOOL: Line[] = [
  ["ECHO", "Coats on. Line up by the door. Answer when I call you.", TEACH],
  ["ECHO", "Abbott. Bell. Carter. Dunne.", TEACH],
  ["ECHO", "Ashby. Wren Ashby?", TEACH],
  ["ECHO", "...Has anybody seen Wren?", TEACH],
  ["ECHO", "She said she was going to hide till it's finished.", { name: "Echo · a boy", pitch: 1.45, rate: 1.05 }],
  ["ECHO", "Right. Hold hands. We'll find her on the way.", TEACH],
];
export const MEM_SCHOOL_AFTER: Line[] = [["RHEA", "They didn't find her. Did they."]];
export const VILLAGE_BROADCAST: Line[] = [
  ["RADIO", "...this is Lowmere clinic. This is Lowmere clinic. Wren Ashby, if you can hear this, come to the clinic."],
  ["RADIO", "Your mum's left the lights on for you, sweetheart. Come to the clinic."],
  ["YOU", "That's not the weather any more."],
  ["RHEA", "The clinic. Go."],
];
export const VILLAGE_REGISTER: Line[] = [
  ["YOU", "The register. 'Lowmere. Evacuation to the northern pickup. Departed nineteen thirty.'"],
  ["YOU", "Sixty-four names. Every one ticked off. Except one."],
  ["YOU", "'Ashby, Wren. Age eight. Not boarded. Searched nineteen forty. Not found. Trucks could not wait.'"],
  ["YOU", "Under it, different ink. 'Lights left on. Generator full. Mum.'"],
  ["RHEA", "I flew in there every month. There was a little girl who'd stand on the clinic roof and wave at the plane. Every single time."],
  ["RHEA", "I never asked her name."],
  ["YOU", "Wren. Her name was Wren."],
];
export const VILLAGE_CUPBOARD_SEE: Line[] = [["YOU", "The linen cupboard. It's been latched from the inside."]];
export const VILLAGE_CUPBOARD: Line[] = [
  ["YOU", "A blanket. A torch, flat. A dog's collar. Biscuit."],
  ["YOU", "And a drawing. The trucks, and a lot of people. One small one at the back, waving."],
  ["WREN", "Is it half past yet?"],
  ["YOU", "...It's late, Wren."],
  ["WREN", "Mum said she'd leave the lights on so I could find the trucks."],
  ["WREN", "Are the lights still on?"],
];
export const VILLAGE_LEFT_ON: Line[] = [
  ["YOU", "They're on. They'll stay on."],
  ["WREN", "Then they'll come back. They have to, if the lights are on."],
  ["WREN", "I'll wait here. I'm good at waiting."],
  ["RHEA", "The mast on the clinic just came up on my board. I can hear Lowmere's radio from here."],
  ["RHEA", "So can everything else out there, I'd think."],
];
export const VILLAGE_TURNED_OFF: Line[] = [
  ["YOU", "It's bedtime, Wren. You've waited long enough."],
  ["WREN", "Will you stay till I'm asleep?"],
  ["YOU", "I'll stay."],
  ["WREN", "Tell Mum I didn't hide on purpose. I just didn't want to leave Biscuit."],
  ["RHEA", "{name}. Can you hear that? The clocks."],
  ["YOU", "They've started again."],
];
export const VILLAGE_END: Line[] = [
  ["RHEA", "Go back to Teo's fire. Get some warmth in you before the road."],
  ["YOU", "Rhea. Sixty-four people walked north to that pickup."],
  ["RHEA", "I know. When you get here, I'll tell you everything I know about it. I promise."],
];
export const VILLAGE_BACK: Line[] = [
  ["TEO", "You went to Lowmere."],
  ["YOU", "There was a girl. She's still waiting for the trucks."],
  ["TEO", "There's always someone waiting. Sit. Eat something."],
];
export const LOW_DRAWING: Line[] = [["YOU", "A crayon drawing. A dog, a house, and a plane, very big. 'WREN, 8.'"]];
export const LOW_CROSSWORD: Line[] = [["YOU", "A crossword, nearly done. Seven down, 'somewhere better'. He's written HEAVEN, then crossed it out."]];
export const LOW_BOARD: Line[] = [["YOU", "'Evacuation tonight. Trucks from the square, half past seven. One bag each. Wristbands on. Do not wait for anyone.'"]];
export const LOW_BAGS: Line[] = [["YOU", "Second bags. Packed anyway, and left by the door when they were told one each."]];
export const LOW_RADIO_LOOP: Line[][] = [
  [["RADIO", "...dry tonight, cooler later. Wind from the north..."]],
  [["RADIO", "...trucks from the square at half past seven. Please be ready..."]],
  [["RADIO", "...one bag each. Children, hold an adult's hand..."]],
];
export const LOW_RADIO_CLINIC: Line[][] = [
  [["RADIO", "...Wren, sweetheart, come to the clinic..."]],
  [["RADIO", "...this is Lowmere clinic. The lights are on..."]],
];
export const ROAD_LOWMERE_ON: Line[] = [["RHEA", "Lowmere's mast is carrying you. I can hear you better out here. So can they, I'd bet."]];
export const ROAD_LOWMERE_OFF: Line[] = [["RHEA", "It's very dark out west tonight. Good. Let her sleep."]];

// ---------------------------------------------------------------- INTERLUDE: THE LONG ROAD
// Between Teo's fire and the Basin: one night on the old survey road, waking
// Meridian's relay boxes so Rhea can hear you all the way to the door.
const NOAH = { name: "Noah", radio: true, pitch: 1.08, rate: 0.96 } as const;
export const ROAD_OPEN: Line[] = [
  ["TEO", "Not tonight. Nobody walks into the Basin in the dark."],
  ["RHEA", "{name}? You're... breaking... I lost you for a whole minute just now."],
  ["INES", "Her signal dies past the black trees. It always has."],
  ["TEO", "Meridian ran a survey road east from here. Three relay boxes on it. Dead for years."],
  ["INES", "Wake them up and she'll hear you all the way to the door."],
  ["TEO", "They hum when they wake. Everything out there hears the hum."],
  ["YOU", "Then I'll be quick about it."],
];
export const ROAD_RELAY_FOUND: Line[] = [["YOU", "Meridian relay. The casing's dry. If I crank the battery, it should wake."]];
export const ROAD_HUM: Line[] = [["HOLLOW", "Something sings in the trees. Find the singing.", { pitch: 0.6 }]];
export const ROAD_RELAY_1: Line[] = [
  ["RHEA", "...there you are. {name}, I've got you again. Don't do that to me."],
  ["YOU", "Two more boxes, then you've got me the whole way."],
];
export const ROAD_WALK_1: Line[] = [
  ["RHEA", "Can I tell you something while you walk? It's easier when I can't see your face."],
  ["RHEA", "Noah used to meet me off the night bus. Every night. Even when he'd worked a double."],
  ["RHEA", "He said the dark's only scary if you're on your own in it."],
  ["YOU", "You're not on your own in it."],
  ["RHEA", "Neither are you. Keep walking."],
];
export const ROAD_RELAY_2: Line[] = [["RHEA", "Clearer. I can hear the leaves under your boots."]];
export const ROAD_WALK_2: Line[] = [
  ["YOU", "Rhea. Before the towers. Did you know it was him?"],
  ["RHEA", "I knew they took him first. Patient One. I signed on with Meridian to find out where they'd put him."],
  ["RHEA", "I just never thought I'd find him on the far end of a fight with you."],
  ["YOU", "I'm sorry."],
  ["RHEA", "You keep saying that. You didn't make him what he was. They did."],
];
export const ROAD_RELAY_3: Line[] = [
  ["RHEA", "Full signal. {name}... wait. The box is playing something. A recording, stored on it."],
  ["WARDEN", "Intake log. Subject one. State your name for the tape.", NOAH],
  ["WARDEN", "Noah Vance. Do I hold this thing? Okay. Hi.", NOAH],
  ["WARDEN", "If my sister asks, I'll be back for dinner. Tell her to save me the burnt bits.", NOAH],
  ["RHEA", "{name}? It cut out on my end. Was that a voice?"],
];
export const ROAD_TAPE_PLAYED: Line[] = [
  ["YOU", "It's him, Rhea. From before. Listen."],
  ["WARDEN", "If my sister asks, I'll be back for dinner. Tell her to save me the burnt bits.", NOAH],
  ["RHEA", "...He always ate the burnt bits. Every single time."],
  ["RHEA", "Thank you. I mean it. Okay. Go, before I can't."],
];
export const ROAD_TAPE_KEPT: Line[] = [
  ["YOU", "There's something on here for you. Not tonight. When you're out, I'll hand it to you myself."],
  ["RHEA", "That's a promise, then. You have to come back to keep it."],
];
export const ROAD_END: Line[] = [["RHEA", "The Basin's ahead of you. Follow the white light. I'm right here."]];
export const BASIN_ROAD_PLAYED: Line[] = [["RHEA", "Burnt bits. I keep thinking it. Sorry. Go on."]];
export const BASIN_ROAD_KEPT: Line[] = [["RHEA", "You still owe me a recording. I haven't forgotten."]];

// ---------------------------------------------------------------- INTERLUDE: THE WATCH
// After the road, before the door: the lamp on the old watch post answers the
// last relay. Somebody sat up there for years writing things down. It was Noah,
// counting. The last lines in the book are not in his hand.
export const WATCH_OPEN: Line[] = [
  ["RHEA", "{name}, wait. Something answered the last box. A carrier, from the east."],
  ["RHEA", "The old watch post by the station. Its lamp's blinking. Two, and a pause. Two, and a pause."],
  ["YOU", "Someone's up there?"],
  ["RHEA", "Someone sat up there for years writing things down. I told you I never found out who."],
  ["RHEA", "The door will keep one more night. I don't think I will. I want to know."],
  ["YOU", "Then we'll know. I'm going."],
];
export const WATCH_WALK: Line[] = [
  ["RHEA", "When I first got here I'd see that lamp through the trees. I thought it meant someone was coming for us."],
  ["RHEA", "Nobody came. It stayed on anyway. Every night."],
  ["YOU", "Someone was keeping it on."],
  ["RHEA", "Someone was keeping something."],
];
export const WATCH_ARRIVE: Line[] = [
  ["YOU", "The lamp's stopped blinking. There's a ladder up the side."],
  ["RHEA", "Nine metres of rust. Both hands, please."],
];
export const WATCH_TOP: Line[] = [
  ["YOU", "Nobody here. A desk, a cot. Books. Hundreds of them."],
  ["RHEA", "Ledgers. Meridian bought them by the crate. Read me one?"],
];
export const WATCH_READ_TYPED: Line[] = [
  ["RHEA", "Two hundred and twelve. Then Meridian packed up and left the lamp burning."],
  ["YOU", "Somebody kept it lit after that. The rest is in pencil."],
];
export const WATCH_READ_PENCIL: Line[] = [
  ["RHEA", "...Read me that last line again."],
  ["YOU", "'Ree isn't here. That's the whole point of counting.'"],
  ["RHEA", "Look at his sevens. A little bar through every one. Noah's done that since school."],
  ["RHEA", "He was up here. All those years I watched the lamp from the trees, he was right up there."],
  ["YOU", "Rhea..."],
  ["RHEA", "Keep reading. Please. If you stop, I'll have to think."],
];
export const WATCH_READ_LAST: Line[] = [
  ["YOU", "Rhea. The last lines aren't his."],
  ["RHEA", "No. He never wrote in ink. He said ink was for people who knew they were right."],
  ["YOU", "It's the same hand as the registry at the fire. The line with my number on it."],
  ["RHEA", "Then who's been keeping his lamp lit?"],
  ["YOU", "Somebody who knew I'd come up the ladder tonight."],
];
export const WATCH_RING: Line[] = [
  ["HOLLOW", "Count it.", { pitch: 0.4 }],
  ["HOLLOW", "Ten thousand.", { pitch: 0.65 }],
  ["HOLLOW", "And one. And one is in the tower.", { pitch: 0.5, rate: 0.85 }],
  ["RHEA", "{name}. Look out the window. The ground."],
  ["RHEA", "They're standing in a ring round the legs. Just standing. Looking up at the light."],
  ["YOU", "Like they've done it every night."],
  ["RHEA", "His lamp. They've been coming to his lamp for years. And he sat up here and counted them."],
];
export const WATCH_LAMP_OUT: Line[] = [
  ["YOU", "He kept it lit long enough."],
  ["RHEA", "...Thank you."],
  ["RHEA", "Look. They're turning away. Back into the trees, like they've forgotten why they came."],
  ["RHEA", "Goodnight, Noah. Nobody's counting."],
];
export const WATCH_LAMP_ON: Line[] = [
  ["YOU", "The book says leave it on. Somebody's still coming."],
  ["RHEA", "Then they'll find it burning. He'd have liked that."],
  ["RHEA", "They're not leaving, {name}. They won't let you down quietly."],
  ["YOU", "Then I'll go down loudly."],
];
export const WATCH_DOWN_QUIET: Line[] = [["RHEA", "Quietly now. Slip away while they're walking."]];
export const WATCH_DOWN_LOUD: Line[] = [["HOLLOW", "The one comes down! Hold the one!", { pitch: 0.6 }]];
export const WATCH_END: Line[] = [
  ["RHEA", "You're clear. Thank you for reading them to me. All of them."],
  ["RHEA", "Now the door. North, past the stones. Follow the white light. I'm right here."],
];
export const BASIN_WATCH_OUT: Line[] = [["RHEA", "The east's dark behind you now. First time in years. It looks like a different place."]];
export const BASIN_WATCH_ON: Line[] = [["RHEA", "I can still see his lamp from here. Over your shoulder. Still burning."]];

// ------------------------------------------------------------------ story: the Evacuation Road
export const EVAC_ARRIVE: Line[] = [
  ["RHEA", "The highway. This is where the whole county went, the night it happened."],
  ["RHEA", "They told everyone west. Look at it. Nobody got west."],
  ["YOU", "There's a school bus. Facing the other way."],
  ["RHEA", "Someone turned it round. On this road, that night. Let's see why."],
];
export const EVAC_DRAWINGS: Line[] = [
  ["YOU", "They drew on the way. Houses. Dogs. Somebody's mum."],
  ["RHEA", "Look, the bus, over and over. They thought it was an adventure. That's how she'd have kept them calm."],
];
export const EVAC_LOG_PAGE = [
  "<b>LOWMERE SCHOOL DISTRICT 4 · ROUTE 9 · DRIVER'S LOG</b>",
  "Driver: R. Alvarez",
  "Evacuation run. Picked up at Lowmere Elementary, 7:05 PM. Counted them on: <b>31</b>.",
  "8:50. Checkpoint 3. Meridian took the children off for the medical buses. Counted them off: <b>30</b>.",
  "Sam O. not on their list. Not on my bus. Asked every one of them. Lily says he got off at the overpass to find his dad.",
  "They won't let me through west. Fine. I'm not going west.",
  "Turned her round. Going back for him.",
];
export const EVAC_LOG: Line[] = [
  ["YOU", "Thirty-one on. Thirty off. She went back for the one."],
  ["RHEA", "Against the whole county driving the other way. The overpass. That's back east, past the van."],
];
export const EVAC_LUNCHBOX: Line[] = [
  ["YOU", "A lunchbox. Tape on the lid: SAM. Row 9."],
  ["RHEA", "She came this way on foot. When the bus wouldn't go any further."],
];
export const EVAC_SEE: Line[] = [
  ["RHEA", "On the bridge. Standing at the rail. Don't run at her."],
  ["HOLLOW", "...twenty-nine. Thirty...", { name: "Rosa", pitch: 0.9, rate: 0.8 }],
];
export const EVAC_BAG_PAGE = [
  "<b>A child's backpack, at her feet.</b>",
  "A drawing of a bus and a lot of stick figures. Over one of them, in crayon: MISS ROSA.",
  "Clipped to the strap, a Meridian tag, typed:",
  "<b>COLLECTED · SAMUEL O. · AGE 7 · OVERPASS 12 · 9:40 PM · RELEASED TO FATHER</b>",
];
export const EVAC_BAG: Line[] = [
  ["YOU", "He was all right. His dad found him. Ten minutes before she got here."],
  ["RHEA", "And she's been counting ever since. Waiting for thirty-one."],
  ["HOLLOW", "...thirty...", { name: "Rosa", pitch: 0.9, rate: 0.8 }],
];
export const EVAC_WAIT: Line[] = [
  ["YOU", "I'll leave her be. It's the last thing she has."],
  ["RHEA", "Then she keeps her post. Somebody should be on this bridge when the road comes back."],
];
export const EVAC_TELL: Line[] = [
  ["YOU", "Rosa. Sam's safe. His dad came for him. He got home."],
  ["HOLLOW", "...thirty-one.", { name: "Rosa", pitch: 0.95, rate: 0.75 }],
  ["RHEA", "She's sitting down. First time in nine years, I'd bet."],
  ["RHEA", "Leave the bag with her. Let her keep it."],
];
export const EVAC_END: Line[] = [["RHEA", "Everyone left the same night. Not everyone stopped trying to get someone home."]];

// ---------------------------------------------------------------- STORY: THE FARMHOUSE
const JUNE_V = { name: "June", pitch: 1.0, rate: 0.7 };
export const FARM_ARRIVE: Line[] = [
  ["RHEA", "A farm. House, barn, two bins. No lights. But listen."],
  ["YOU", "Is that a radio?"],
  ["RHEA", "Nine years on batteries. Somebody's been changing them."],
];
export const FARM_DOG: Line[] = [
  ["RHEA", "Stop. There's a dog at the barn doors."],
  ["YOU", "She's old. Look at her muzzle."],
  ["RHEA", "She'd have been a pup when this started. Don't reach for those doors. Not yet."],
];
export const FARM_DOG_BLOCKS: Line[] = [["RHEA", "She won't let you near them. Get down to her level first."]];
export const FARM_DOG_KNEEL: Line[] = [
  ["YOU", "Hey. Hey, girl. I'm not here to hurt anyone."],
  ["RHEA", "Tag says Piper. She's sniffing your hand."],
  ["RHEA", "There it goes. The tail. She's decided about you."],
];
export const FARM_RADIO: Line[] = [
  ["RADIO", "...an emergency broadcast for Lowmere County. All residents leave now, westbound on the interstate."],
  ["RADIO", "Do not go back for livestock. Do not go back for animals. Do not go back for anyone who is sick."],
  ["RADIO", "...this is an emergency broadcast for Lowmere County..."],
  ["YOU", "It's a tape. Somebody recorded it off the air and set it to loop."],
  ["RHEA", "Somebody wanted to keep hearing the thing they decided not to do."],
];
export const FARM_RADIO_LOOP: Line[] = [["RADIO", "...do not go back for anyone who is sick. This is an emergency broadcast for Lowmere County..."]];
export const FARM_RADIO_OFF: Line[] = [["RHEA", "The quiet's worse."]];
export const FARM_RADIO_ON: Line[] = [["RHEA", "Leave it on. It's not ours to stop."]];
export const FARM_LETTER_PAGE = [
  "<b>Ellie —</b>",
  "The school bus will take you to Grandma's in Harlow. Miss Alvarez has your name on her list. Do what she says and don't let go of your bag.",
  "Your dad's sick. Not the flu. He knows who I am most of the day, and the rest of the day he's frightened of himself. The radio says don't go back for anyone who's sick. I'm not going anywhere, so it doesn't apply.",
  "He's in the barn, where I can reach him. Piper won't leave the doors. I've tried.",
  "There's a key on the hook by the stove. If you come home and the radio's off, don't use it. If it's still on, I'm still changing the batteries, and I'm still me.",
  "Love you past the silos.",
  "<b>— Mum</b>",
];
export const FARM_LETTER: Line[] = [
  ["YOU", "She put her daughter on Rosa's bus."],
  ["RHEA", "Thirty of them got off that bus safe. Ellie was one of the thirty."],
  ["RHEA", "And the radio's on."],
];
export const FARM_KEY: Line[] = [
  ["YOU", "The key's still on the hook."],
  ["RHEA", "The radio's still on. That's what she said to look for."],
];
export const FARM_KEY_QUIET: Line[] = [
  ["YOU", "The radio's off. She said not to use it if it was off."],
  ["RHEA", "We turned it off. Not her. Put it back on before we go in."],
];
export const FARM_LOCKED: Line[] = [
  ["YOU", "Chained. Padlocked. The lock's been oiled."],
  ["RHEA", "Someone opens this. Often. The key's in the house."],
];
export const FARM_LOCKED_AGAIN: Line[] = [["RHEA", "Padlocked. The key's in the house, on a hook."]];
export const FARM_OPEN: Line[] = [
  ["RHEA", "Slowly. Let them see us."],
  ["HOLLOW", "...past the silos...", JUNE_V],
  ["YOU", "She's humming."],
];
export const FARM_BARN: Line[] = [
  ["RHEA", "There's a box of batteries on the bale next to her. Half of them used."],
  ["YOU", "Hollow don't change batteries."],
  ["RHEA", "This one does. Every week, for nine years. And she feeds him."],
  ["YOU", "And him?"],
  ["RHEA", "He's sitting where she can reach him. The chain's for the other part of the day. I don't think there's another part any more."],
  ["HOLLOW", "...Walt. Someone's here.", JUNE_V],
];
export const FARM_LEAVE: Line[] = [
  ["YOU", "We'll close it up and leave the radio on."],
  ["RHEA", "Then she's still her. That was the deal she made."],
];
export const FARM_UNCHAIN: Line[] = [
  ["YOU", "There. No more chain."],
  ["RHEA", "He's not getting up. He's just leaning on her."],
  ["RHEA", "And there goes Piper. Nine years holding a door. She can put it down now."],
];
export const FARM_END: Line[] = [["RHEA", "Somewhere west, Ellie's grown up. I hope she comes home one day and the radio's still on."]];

// ---------------------------------------------------------------- STORY: THE OVERPASS
const SAM_V = { name: "Sam", pitch: 1.08, rate: 1.02 };
const ROSA_V = { name: "Rosa", pitch: 0.95, rate: 0.75 };
export const OVER_ARRIVE: Line[] = [
  ["RHEA", "Under the bridge. Someone lives down here."],
  ["YOU", "Tarp, crates, water jugs. Footprints in the dust, fresh ones."],
  ["RHEA", "And Rosa's standing right over our heads. Twenty feet of air and a slab of concrete."],
];
export const OVER_ALARM: Line[] = [
  ["RHEA", "Cans on a string. We just rang somebody's doorbell."],
  ["RHEA", "There. Out on the shoulder, past the pier. A boy. Don't reach for anything."],
];
export const OVER_WARY: Line[] = [
  ["TEO", "That's my camp. Get out of it.", SAM_V],
  ["YOU", "We're not here to take anything."],
  ["TEO", "Everybody says that. Then they take things.", SAM_V],
  ["RHEA", "He isn't running. He's waiting to see what we do. Something's keeping him here."],
];
export const OVER_WALL_PAGE = [
  "<b>The abutment wall, in chalk.</b>",
  "Tally marks in gates of five, row under row, until the wall runs out of room. Nine years of days.",
  "Across the bottom, in big yellow capitals from a small hand: DAD SAYS STAY UNDER THE BRIDGE.",
  "A school bus. Over it, MISS ROSA, and an arrow pointing straight up through the deck.",
  "On the right, a growth chart. SAM 7 at the height of your belt. A line every birthday in yellow chalk, until SAM 13. After that the hand is neater and the chalk is white.",
  "SAM 16 is a hair below SAM 15.",
];
export const OVER_WALL: Line[] = [
  ["YOU", "He's counting days. She's counting children. Twenty feet apart."],
  ["RHEA", "Sixteen's lower than fifteen. Not enough to eat."],
  ["RHEA", "And the arrow. He knows exactly who's up there."],
];
export const OVER_NOTE_PAGE = [
  "<b>A school exercise book. On the cover: SAMUEL OSEI, YEAR 2. Inside, a man's handwriting.</b>",
  "Oct 14. Found him at the overpass, thank God. A Meridian man put a tag on him, wrote RELEASED TO FATHER, and told us to wait here for a westbound bus.",
  "Oct 16. No bus. The checkpoint isn't letting anyone west. We're staying under the bridge. It's dry and you can see both ways.",
  "Nov 2. The bus driver is still up on the bridge. Rosa, from Sam's school. She isn't right any more, but she doesn't come down. She stands at the rail and counts. Sam took his school bag up and left it at her feet so she'd see his tag and know he'd been collected. She kept it. She still stops at thirty.",
  "Day 214. My hands have started. The way the radio said. I know what comes after.",
  "Sam. I'm going to walk west until I can't. Don't follow me. Stay under the bridge. Count the days, so you know how long you've been brave. Water from the culvert, tins in the crates, the cans on the line at night.",
  "If anyone ever comes who knows Miss Rosa's name, you can trust them. She'd never let a bad person near her bus.",
  "<b>— Dad</b>",
];
export const OVER_NOTE: Line[] = [
  ["YOU", "He walked away so he wouldn't be here when it happened."],
  ["RHEA", "And left his son one rule. Rosa's name."],
  ["RHEA", "The boy on the shoulder. Go and say it to him."],
];
export const OVER_TRUST: Line[] = [
  ["YOU", "Sam? We know Rosa. Miss Rosa Alvarez. She drove your bus."],
  ["TEO", "...Say it again.", SAM_V],
  ["YOU", "Rosa Alvarez."],
  ["TEO", "Dad said. He said if anyone ever said her name.", SAM_V],
  ["TEO", "Nobody ever did. Nine years.", SAM_V],
  ["RHEA", "Hi, Sam. Can we sit with you a while?"],
];
export const OVER_NOT_YET: Line[] = [
  ["TEO", "Is she all right? Up there?", SAM_V],
  ["YOU", "I don't know yet."],
  ["TEO", "Then don't tell me anything till you do. She's got my bag. Dad said she'd keep it safe.", SAM_V],
  ["RHEA", "Her bag. On the bridge. We should go and see Rosa first."],
];
export const OVER_ASK: Line[] = [
  ["TEO", "You went up there. You saw her.", SAM_V],
  ["YOU", "She's still got your bag. Your tag's still clipped to it."],
  ["TEO", "I wave every morning. She never looks down.", SAM_V],
];
export const OVER_ROSA: Line[] = [
  ["TEO", "Hi, Miss Rosa. It's Sam. Row nine.", SAM_V],
  ["HOLLOW", "...twenty-nine. Thirty...", ROSA_V],
  ["HOLLOW", "...thirty-one.", ROSA_V],
  ["RHEA", "She's sitting down. First time in nine years."],
  ["TEO", "I can stay up here a bit. Can't I? I'll stay with her a bit.", SAM_V],
];
export const OVER_ROSA_SAT: Line[] = [
  ["TEO", "Hi, Miss Rosa. It's Sam. Row nine.", SAM_V],
  ["RHEA", "She sat down when we told her. Now she can see it was true."],
  ["HOLLOW", "...thirty-one.", ROSA_V],
  ["TEO", "I'll stay up here a bit.", SAM_V],
];
export const OVER_VALLEY: Line[] = [
  ["YOU", "There's a settlement up in the valley. A fire, food, people who'll ask your name and remember it."],
  ["TEO", "Dad went west.", SAM_V],
  ["YOU", "I know. This is north. Tell them Rosa sent you."],
  ["TEO", "...I'll leave the chalk. In case somebody else comes.", SAM_V],
  ["RHEA", "Go on. We'll tell her you went."],
];
export const OVER_END: Line[] = [["RHEA", "Nine years, twenty feet apart, and both of them counting."]];

// ------------------------------------------------------------------ side story: fix the ambulance
export const AMB_LOOK: Line[] = [
  ["YOU", "Battery's flat. Front left wheel's snapped on the hub. And the tank's bone dry."],
  ["RHEA", "Everything on the highway was left with the keys in. Batteries, wheels, fuel. It's all down there, south."],
  ["RHEA", "Get it running and I'll never walk to the Station again."],
];
export const AMB_BATTERY: Line[] = [["YOU", "The news van's battery. It still holds a charge. Just."]];
export const AMB_WHEEL: Line[] = [["YOU", "Same bolt pattern, near enough. Sorry, whoever you were."]];
export const AMB_FUEL: Line[] = [["YOU", "A jerry can behind the tent, half full. Meridian never came back for it."]];
export const AMB_FIXED: Line[] = [
  ["YOU", "Battery in. Wheel on. Fuel in."],
  ["RHEA", "Go on, then. Turn it."],
  ["YOU", "...She runs."],
  ["RHEA", "Nine years I've walked everywhere. Don't you dare put it in a ditch."],
];
