// Shapestorm's paint jobs: colours for your own ship, its trail and its shots, each unlocked by a
// feat (feats.ts). Only on your own screen; to everyone else you're your seat's colour as always.
import { stormFeatsDone } from "./feats";

export interface Paint {
  id: string;
  name: string;
  /** The feat that unlocks it (none: always there). */
  feat: string | null;
  /** The colour, or "rainbow", which turns. */
  colour: string;
}

export const PAINTS: Paint[] = [
  { id: "seat", name: "Your seat's colour", feat: null, colour: "" },
  { id: "ice", name: "Ice", feat: "level5", colour: "#9ff3ff" },
  { id: "ember", name: "Ember", feat: "boss1", colour: "#ff7a2f" },
  { id: "violet", name: "Violet", feat: "powers5", colour: "#b388ff" },
  { id: "ghost", name: "Ghost", feat: "steady", colour: "#f4f7ff" },
  { id: "jade", name: "Jade", feat: "pacifist", colour: "#33e6a1" },
  { id: "gold", name: "Gold", feat: "score1m", colour: "#ffd700" },
  { id: "crimson", name: "Crimson", feat: "boss3", colour: "#ff2e4d" },
  { id: "rainbow", name: "Rainbow", feat: "score10m", colour: "rainbow" },
];

const KEY = "cardroom:shapestorm:paint";

/** The paint jobs this device has unlocked. */
export const paintsOpen = (done = stormFeatsDone()): Paint[] => PAINTS.filter((p) => !p.feat || done.includes(p.feat));

/** The paint chosen (if still unlocked), or the seat's colour. */
export function loadPaint(): Paint {
  try {
    const id = JSON.parse(localStorage.getItem(KEY) ?? "null") as unknown;
    return paintsOpen().find((p) => p.id === id) ?? PAINTS[0]!;
  } catch {
    return PAINTS[0]!;
  }
}
export function savePaint(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(id));
  } catch {
    /* not remembered */
  }
}
