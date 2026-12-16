// Nine more levels for Cinderkeep, each harder than the one before. They are not drawn by hand: each
// is laid out from a list of stretches (a pit, a bed of spikes under ledges, a wall with a ladder, an
// ambush...) picked by a number that is the same every time, so a level is the same for everyone.
// How hard a level is decides how many stretches it has, which enemies turn up and how many, how
// quick its blades are, how far apart its lanterns are, and whether a hall is held at its end.
//
// Every stretch is passable with the legs he starts a level with: no pit wider than two tiles
// without a ledge in it, no step higher than two, and ladders or lifts wherever the way goes up.
import type { EnemyKind, LevelEvent } from "./level";
import type { LevelFile } from "./levels";

const NAMES = ["The Cistern", "The Ossuary", "The Gallery", "The Forge", "The Rampart", "The Catacombs", "The Belfry", "The Gauntlet", "The Crown"];
const HEIGHT = 34, FLOOR = 24;

/** The enemies a level of each hardness can draw on: later ones are added, none taken away. */
const POOL: EnemyKind[][] = [["grunt"], ["grunt", "wisp"], ["grunt", "wisp", "archer"], ["grunt", "wisp", "archer", "shield"], ["grunt", "wisp", "archer", "shield", "spitter", "leaper"], ["wisp", "archer", "shield", "spitter", "leaper", "brute"], ["archer", "shield", "spitter", "leaper", "brute", "captain"], ["archer", "shield", "spitter", "leaper", "brute", "captain"], ["shield", "spitter", "leaper", "brute", "captain", "archer", "wisp"]];

function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let n = Math.imul(a ^ (a >>> 15), 1 | a);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

/** One level. `hard` runs from 1 to 9. */
export function madeLevel(hard: number): LevelFile {
  const rand = random(7919 * hard + 13), pick = <X,>(from: readonly X[]) => from[Math.floor(rand() * from.length)]!;
  const cols: string[][] = []; // the level, a column at a time, as it grows to the right
  const events: LevelEvent[] = [];
  const pool = POOL[hard - 1]!;
  /** Adds `count` columns of ground whose top is at `floor`; `pit` leaves them empty. */
  const ground = (count: number, floor = FLOOR, pit = false) => { for (let i = 0; i < count; i++) cols.push(Array.from({ length: HEIGHT }, (_, r) => (!pit && r >= floor ? "#" : " "))); };
  const stone = (c0: number, r0: number, c1: number, r1: number) => { for (let c = c0; c <= c1; c++) for (let r = Math.max(0, r0); r <= r1; r++) if (cols[c]) cols[c]![r] = "#"; };
  const x = () => cols.length;
  const foe = (col: number, row = FLOOR, kind: EnemyKind = pick(pool)) => events.push({ type: "enemy", kind, col, row: kind === "wisp" ? row - 3 : row });
  const gems = (col: number, row: number, count: number, every = 2) => { for (let i = 0; i < count; i++) events.push({ type: "pickup", what: "gem", col: col + i * every, row }); };
  const blade = Math.max(1.8, 3.5 - hard * 0.18), lift = Math.max(4, 6.5 - hard * 0.25);

  // The stretches. Each lays its ground and what is on it, starting at the level's right-hand end.
  const stretches: Record<string, () => void> = {
    open: () => { const at = x(); ground(12); gems(at + 2, FLOOR - 1, 4); foe(at + 8); if (hard >= 5) foe(at + 4); },
    pits: () => { const count = 1 + Math.min(3, Math.floor(hard / 2)); for (let i = 0; i < count; i++) { ground(4); events.push({ type: "pickup", what: "gem", col: x(), row: FLOOR - 3 }); ground(2, FLOOR, true); } ground(4); if (hard >= 3) foe(x() - 2); },
    bridge: () => {
      const ledges = 3 + Math.min(4, Math.floor(hard / 2)), at = x();
      ground(2); ground(ledges * 4, FLOOR, true); ground(3);
      for (let i = 0; i < ledges; i++) { events.push({ type: "platform", kind: "falling", col: at + 3 + i * 4, row: FLOOR, len: 2 }); if (i % 2 === 0) events.push({ type: "pickup", what: "gem", col: at + 3 + i * 4, row: FLOOR - 2 }); }
      for (let i = 0; i < Math.floor((hard + 1) / 3); i++) events.push({ type: "enemy", kind: "wisp", col: at + 6 + i * 6, row: FLOOR - 4 - (i % 2) });
    },
    spikes: () => {
      const ledges = 2 + Math.min(3, Math.floor(hard / 3)), at = x();
      ground(3 + ledges * 4 + 2);
      events.push({ type: "spikes", col: at + 3, row: FLOOR, len: ledges * 4 - 1 });
      for (let i = 0; i < ledges; i++) { events.push({ type: "platform", kind: hard >= 4 && i % 2 === 1 ? "falling" : "still", col: at + 3 + i * 4, row: FLOOR - 2, len: 2 }); events.push({ type: "pickup", what: "gem", col: at + 3 + i * 4, row: FLOOR - 4 }); }
    },
    blades: () => {
      const at = x();
      ground(20);
      events.push({ type: "saw", col: at + 2, row: FLOOR, to: { col: at + 8, row: FLOOR }, period: blade });
      if (hard >= 3) events.push({ type: "saw", col: at + 12, row: FLOOR - 5, to: { col: at + 12, row: FLOOR }, period: blade * 0.8 });
      if (hard >= 6) events.push({ type: "saw", col: at + 15, row: FLOOR, to: { col: at + 18, row: FLOOR - 4 }, period: blade });
      gems(at + 3, FLOOR - 3, 3, 2);
    },
    steps: () => {
      const at = x();
      ground(3); ground(3, FLOOR - 1); ground(3, FLOOR - 2); ground(5, FLOOR - 3); ground(3, FLOOR - 2); ground(3, FLOOR - 1); ground(3);
      foe(at + 11, FLOOR - 3, hard >= 3 ? pick(pool.filter((k) => k !== "wisp")) : "grunt"); gems(at + 9, FLOOR - 5, 3);
    },
    wall: () => {
      // A wall with a ladder up its near side and a drop down its far one.
      const at = x(), tall = 5 + Math.min(4, Math.floor(hard / 2));
      ground(14);
      stone(at + 4, FLOOR - tall, at + 6, FLOOR - 1);
      events.push({ type: "ladder", col: at + 3, row: FLOOR - tall, len: tall }, { type: "platform", kind: "still", col: at + 2, row: FLOOR - tall, len: 2 });
      gems(at + 4, FLOOR - tall - 1, 2); foe(at + 11);
      if (hard >= 4) foe(at + 5, FLOOR - tall, pick(["archer", "spitter"] as const));
    },
    lift: () => {
      const at = x(), wide = 10 + Math.min(8, hard);
      ground(wide + 5);
      events.push({ type: "spikes", col: at + 3, row: FLOOR, len: wide - 1 }, { type: "platform", kind: "moving", col: at + 1, row: FLOOR - 2, len: 3, to: { col: at + wide, row: FLOOR - 2 }, period: lift });
      gems(at + 5, FLOOR - 4, 3, 3);
      if (hard >= 5) events.push({ type: "saw", col: at + Math.floor(wide / 2) + 2, row: FLOOR - 7, to: { col: at + Math.floor(wide / 2) + 2, row: FLOOR - 3 }, period: blade });
      if (hard >= 2) events.push({ type: "enemy", kind: "wisp", col: at + wide - 2, row: FLOOR - 6 });
    },
    camp: () => {
      // A raised block with someone who shoots or lobs on it, and company on the ground.
      const at = x();
      ground(18);
      stone(at + 12, FLOOR - 2, at + 15, FLOOR - 1);
      foe(at + 13, FLOOR - 2, hard >= 5 ? pick(["archer", "spitter"] as const) : hard >= 3 ? "archer" : "grunt");
      foe(at + 6, FLOOR, pick(pool.filter((k) => k !== "wisp"))); if (hard >= 4) foe(at + 9, FLOOR, pick(pool.filter((k) => k !== "wisp"))); if (hard >= 7) foe(at + 4);
    },
  };

  // The start: a wall behind him and enough quiet ground that nothing can reach him where he stands.
  ground(22);
  stone(0, 0, 1, FLOOR - 1);
  events.push({ type: "torch", col: 6, row: FLOOR - 1 }, { type: "sign", col: 4, row: FLOOR, text: `${NAMES[hard - 1]}. ${["Nothing here that the Keep did not teach.", "Things that fly, now.", "They shoot, here.", "Shields, and a locked gate.", "What lobs, what lunges.", "The shadows are awake.", "Captains.", "Everything, and faster.", "The last of it."][hard - 1]}` });

  // The middle: so many stretches, no kind twice running, with a lantern every so often.
  const kinds = Object.keys(stretches).filter((k) => hard >= 2 || (k !== "lift" && k !== "wall")), between = hard <= 3 ? 2 : hard <= 6 ? 3 : 4, count = 7 + hard;
  let last = "", locked = false;
  for (let i = 0; i < count; i++) {
    if (i > 0 && i % between === 0) {
      const at = x();
      ground(6);
      events.push({ type: "checkpoint", col: at + 2, row: FLOOR });
      if (rand() < 1.1 - hard * 0.1) events.push({ type: "pickup", what: "heart", col: at + 4, row: FLOOR - 1 });
    }
    // Half way: an ambush, from the third level on. Two thirds of the way: a locked gate, from the fourth.
    if (hard >= 3 && i === Math.floor(count / 2)) {
      const at = x(), fighters = pool.filter((k) => k !== "wisp" || hard >= 5), waves = Array.from({ length: Math.min(4, 1 + Math.floor(hard / 2)) }, (_, w) => Array.from({ length: Math.min(4, 2 + Math.floor((hard + w) / 4)) }, () => pick(fighters)));
      ground(30);
      events.push({ type: "ambush", from: at + 2, to: at + 27, row: FLOOR, waves }, { type: "pickup", what: hard === 5 ? "heartUp" : "heart", col: at + 14, row: FLOOR - 1, after: -1 });
    }
    if (hard >= 4 && !locked && i === Math.floor((count * 2) / 3)) {
      locked = true;
      const at = x();
      ground(24);
      stone(at + 4, FLOOR - 4, at + 9, FLOOR - 4);
      events.push({ type: "ladder", col: at + 3, row: FLOOR - 4, len: 4 }, { type: "platform", kind: "still", col: at + 2, row: FLOOR - 4, len: 2 }, { type: "pickup", what: "key", col: at + 8, row: FLOOR - 4 }, { type: "enemy", kind: pick(["leaper", "shield", "grunt"] as const), col: at + 6, row: FLOOR - 4 });
      stone(at + 18, 0, at + 19, FLOOR - 6);
      events.push({ type: "sign", col: at + 14, row: FLOOR, text: "A locked gate. Its key is back there, up the ladder." }, { type: "door", col: at + 18, row: FLOOR, height: 5 });
    }
    let kind = pick(kinds);
    while (kind === last) kind = pick(kinds);
    last = kind;
    stretches[kind]!();
    ground(3);
  }

  // The end: a lantern, then the way out; on every third level, in a hall that is held.
  const end = x(), held = hard % 3 === 0;
  ground(held ? 36 : 14);
  events.push({ type: "checkpoint", col: end + 2, row: FLOOR }, { type: "pickup", what: "heart", col: end + 4, row: FLOOR - 1 });
  if (held) events.push({ type: "sign", col: end + 5, row: FLOOR, text: "This hall is held." }, { type: "boss", from: end + 8, to: end + 33, row: FLOOR });
  events.push({ type: "exit", col: x() - 5, row: FLOOR });
  stone(x() - 2, 0, x() - 1, FLOOR - 1);
  if (hard === 2) events.push({ type: "pickup", what: "feather", col: end + 6, row: FLOOR - 1 });
  if (hard === 7) events.push({ type: "pickup", what: "heartUp", col: end + 6, row: FLOOR - 1 });

  const rows = Array.from({ length: HEIGHT }, (_, r) => cols.map((col) => col[r]).join(""));
  return { id: `more-${hard}`, name: NAMES[hard - 1]!, rows, start: { col: 4, row: FLOOR - 2 }, events };
}

export const moreLevels = (): LevelFile[] => Array.from({ length: 9 }, (_, i) => madeLevel(i + 1));
