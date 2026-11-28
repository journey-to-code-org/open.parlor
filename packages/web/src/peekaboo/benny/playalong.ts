// Play-along: Benny's songs, with the board following what's sung. The songs are Mikey's
// (benny/*.mp3, made with Suno); when each line is sung was worked out from the recordings
// (scripts/song-timing.py) and is in benny/timing/.
//
// What the board shows comes from the words: a line's cue is read off its text by each song's
// rules ("Lion says roar" brings on the lion, "Where's the red?" asks for red), so a take with its
// own timing needs no list of its own. `stageAt` is what's on the board at a moment of the song;
// it is a plain function of the song and the time, so both ends of a call, each with its own clock,
// show the same thing.
import abc1 from "./timing/abc-1.json";
import abc2 from "./timing/abc-2.json";
import colors1 from "./timing/colors-1.json";
import zoo from "./timing/zoo.json";

export interface Timing {
  /** When each beat falls, in ms. */
  beats: number[];
  lines: { text: string; section: string; at: number; letters?: (string | number)[][] }[];
}

/** Something on the board: a letter, an animal, a colour, a part of him. */
export interface Item {
  id: string;
  word: string;
  emoji: string;
  /** A letter's own letter, shown big on its block. */
  letter?: string;
  /** A colour's colour. */
  color?: string;
  /** Shown with a family member's photo, if there is one: the baby himself, or his mother. */
  family?: "baby" | "mama";
  /** A picture in things.ts whose sound it makes when it's tapped. */
  thing?: string;
}

const LETTER_WORDS: [string, string, string, string?][] = [
  ["A", "Apple", "🍎"], ["B", "Benny", "👶"], ["C", "Cat", "🐱", "animals:cat"], ["D", "Dog", "🐶", "animals:dog"],
  ["E", "Elephant", "🐘"], ["F", "Frog", "🐸", "animals:frog"], ["G", "Goat", "🐐"], ["H", "Horse", "🐴", "animals:horse"],
  ["I", "Ice cream", "🍦"], ["J", "Jelly", "🍮"], ["K", "Kite", "🪁"], ["L", "Lion", "🦁", "animals:lion"], ["M", "Mommy", "👩"],
  ["N", "Nose", "👃"], ["O", "Owl", "🦉", "animals:owl"], ["P", "Pig", "🐷", "animals:pig"], ["Q", "Queen", "👸"], ["R", "Rabbit", "🐰"],
  ["S", "Sun", "☀️"], ["T", "Turtle", "🐢"], ["U", "Umbrella", "☂️"], ["V", "Van", "🚐"], ["W", "Water", "💧"],
  ["X", "Xylophone", "🎶"], ["Y", "Yo-yo", "🪀"], ["Z", "Zebra", "🦓"],
];
const COLOR_ITEMS: [string, string, string][] = [
  ["red", "#e53935", "🍎"], ["blue", "#1e88e5", "⚽"], ["yellow", "#fdd835", "☀️"], ["green", "#43a047", "🐸"], ["orange", "#fb8c00", "🎃"], ["purple", "#8e24aa", "🍇"],
];
const ZOO_ITEMS: [string, string, string?][] = [
  ["lion", "🦁", "animals:lion"], ["elephant", "🐘"], ["dog", "🐶", "animals:dog"], ["cat", "🐱", "animals:cat"],
  ["frog", "🐸", "animals:frog"], ["horse", "🐴", "animals:horse"], ["cow", "🐮", "animals:cow"], ["duck", "🦆", "animals:duck"],
  ["ears", "👂"], ["toes", "🦶"], ["nose", "👃"],
];
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export const ITEMS: Record<string, Item> = Object.fromEntries([
  ...LETTER_WORDS.map(([letter, word, emoji, thing]): Item => ({ id: letter, word, emoji, letter, ...(thing ? { thing } : {}), ...(letter === "B" ? { family: "baby" as const } : letter === "M" ? { family: "mama" as const } : {}) })),
  ...COLOR_ITEMS.map(([id, color, emoji]): Item => ({ id, word: cap(id), emoji, color })),
  ...ZOO_ITEMS.map(([id, emoji, thing]): Item => ({ id, word: cap(id), emoji, ...(thing ? { thing } : {}) })),
  { id: "baby", word: "Baby", emoji: "👶", family: "baby" } as Item,
].map((item) => [item.id, item]));

export const ALPHABET = LETTER_WORDS.map(([l]) => l);
const ANIMALS = ZOO_ITEMS.slice(0, 8).map(([id]) => id);
const COLORS = COLOR_ITEMS.map(([id]) => id);

/** The letters spelled out at the start of a line ("W-X-Y-and-Z!" is W, X, Y and Z), or none. */
export function spelledIn(text: string): string[] {
  const run = /^[A-Z](?:-(?:and-)?[A-Z])+\b/.exec(text)?.[0];
  return run ? run.split("-").filter((x) => /^[A-Z]$/.test(x)) : [];
}

/** When each spelled letter of a line is sung: the line's letter times, in order, for its spelled letters only (not the word "a"). */
function litTimes(line: Timing["lines"][number]): [string, number][] {
  const want = spelledIn(line.text);
  const out: [string, number][] = [];
  for (const [l, t] of line.letters ?? []) if (String(l) === want[out.length]) out.push([String(l), Number(t)]);
  return out;
}

/** What a line does to the board when it's sung. */
export type Cue =
  | { kind: "title" }
  /** A block for this letter joins the row (A to G). */
  | { kind: "block"; item: string }
  /** This comes on big, to tap; the ones before it wait in a row. */
  | { kind: "tap"; item: string }
  /** This joins the ones bouncing to the beat. */
  | { kind: "bounce"; item: string }
  /** These, all at once, bouncing to the beat. */
  | { kind: "group"; items: string[] }
  /** Spelled out: these letters, each lit as it's sung (`all`: the whole alphabet on the board). */
  | { kind: "spell"; letters: string[]; all?: boolean }
  /** "Where's the…?": one to find among these. */
  | { kind: "ask"; find: string; among: string[] }
  /** Everything on the board jumps, with confetti. */
  | { kind: "party" };

export type PlayAlongId = "abc" | "zoo" | "colors";

/** Each song's rules: a line's text (and what came before) to its cue, or null to leave the board as it is. */
const RULES: Record<PlayAlongId, (line: Timing["lines"][number], before: Timing["lines"]) => Cue | null> = {
  abc(line, before) {
    if (line.section === "intro") return before.length ? null : { kind: "title" };
    const letter = /^([A-Z]) is for/.exec(line.text)?.[1];
    if (letter) return line.section === "verse 1" ? { kind: "block", item: letter } : line.section === "verse 2" ? { kind: "tap", item: letter } : { kind: "bounce", item: letter };
    if (/you're doing|what do you think|YEE-HAW|ROCKED/i.test(line.text)) return { kind: "party" };
    const spelled = spelledIn(line.text);
    if (spelled.length) return { kind: "spell", letters: spelled, all: line.section === "final chorus" };
    if (line.section === "final chorus" && /now you can see/.test(line.text)) return { kind: "group", items: ALPHABET };
    return null;
  },
  zoo(line, before) {
    if (line.section === "intro") return before.length ? null : { kind: "title" };
    const animal = /^(\w+) says/.exec(line.text)?.[1]?.toLowerCase();
    if (animal && ANIMALS.includes(animal)) return { kind: "tap", item: animal };
    const where = /^Where's the (\w+)/.exec(line.text)?.[1]?.toLowerCase();
    if (where) {
      const find = { puppy: "dog", kitty: "cat" }[where] ?? where;
      const others = ["lion", "dog", "cat", "baby"].filter((x) => x !== find).slice(0, 2);
      return { kind: "ask", find, among: [find, ...others].sort() };
    }
    const part = /^Point to your (\w+)/.exec(line.text)?.[1];
    if (part) return { kind: "tap", item: part };
    if (/^Thunder clap/.test(line.text) && before.at(-1)?.section !== line.section) {
      const met = ANIMALS.filter((a) => before.some((l) => l.text.toLowerCase().startsWith(`${a} says`)));
      return { kind: "group", items: line.section === "final chorus" || !met.length ? ANIMALS : met };
    }
    if (/^Now everybody rocks/.test(line.text)) return { kind: "group", items: ANIMALS };
    if (/^Roar, woof|You did it|rockstar of the day/.test(line.text)) return { kind: "party" };
    return null;
  },
  colors(line, before) {
    if (line.section === "intro") return before.length ? null : { kind: "title" };
    const color = /^(\w+)(?:’s| is) the/.exec(line.text)?.[1]?.toLowerCase();
    if (color && COLORS.includes(color)) return { kind: "tap", item: color };
    const where = /^Where’s the (\w+)\?/.exec(line.text)?.[1]?.toLowerCase();
    if (where && COLORS.includes(where)) return { kind: "ask", find: where, among: COLORS };
    if (/^Back in the colors/.test(line.text) && before.at(-1)?.section !== line.section) {
      const named = COLORS.filter((c) => line.text.toLowerCase().includes(c));
      return { kind: "group", items: line.section === "final chorus" || named.length < 2 ? COLORS : named };
    }
    if (line.section === "outro" && /Point to/.test(line.text)) return { kind: "group", items: ["red", "blue", "yellow"] };
    if (/Give a clap|Everybody clap|You did it|rockstar of the day/.test(line.text)) return { kind: "party" };
    return null;
  },
};

/** A song's takes: the recording to play (a key in benny/songs.ts) and when its lines are sung. */
export const PLAY_ALONG: Record<PlayAlongId, { title: string; emoji: string; takes: { song: string; timing: Timing }[] }> = {
  abc: { title: "Benny Boo's ABC Song", emoji: "🪕", takes: [{ song: "abc-1", timing: abc1 }, { song: "abc-2", timing: abc2 }] },
  zoo: { title: "Rock the Zoo", emoji: "🤘", takes: [{ song: "zoo", timing: zoo }] },
  colors: { title: "Back in the Colors", emoji: "🎨", takes: [{ song: "colors-1", timing: colors1 }] },
};

/** Every line's cue, worked out once per take. */
const cueCache = new Map<Timing, (Cue | null)[]>();
export function cuesOf(id: PlayAlongId, timing: Timing): (Cue | null)[] {
  let cues = cueCache.get(timing);
  if (!cues) cueCache.set(timing, (cues = timing.lines.map((line, i) => RULES[id](line, timing.lines.slice(0, i)))));
  return cues;
}

export type Scene =
  | { kind: "title" }
  | { kind: "blocks"; items: string[] }
  | { kind: "tap"; items: string[]; now: string }
  | { kind: "bounce"; items: string[] }
  | { kind: "spell"; items: string[]; lit: string[] }
  | { kind: "ask"; items: string[]; find: string };

export interface Stage {
  /** The line being sung (-1 before the first), its words, and the next line's. */
  line: number;
  text: string | null;
  next: string | null;
  scene: Scene;
  /** Since when the latest party has been on (ms into the song), or null. */
  party: number | null;
  /** How far through the beat it is (0 on the beat, toward 1 before the next). */
  beat: number;
  /** The song is over. */
  over: boolean;
}

/** How long after the last line the song counts as over (the band plays out). */
const OUTRO_MS = 9000;

/** What's on the board `ms` into the song. */
export function stageAt(id: PlayAlongId, timing: Timing, ms: number): Stage {
  const cues = cuesOf(id, timing);
  const lines = timing.lines;
  let line = -1;
  while (line + 1 < lines.length && lines[line + 1]!.at <= ms) line++;
  let scene: Scene = { kind: "title" };
  let party: number | null = null;
  for (let i = 0; i <= line; i++) {
    // (Typed afresh each time round: what came before can be any scene.)
    scene = scene as Scene;
    const cue = cues[i];
    if (!cue) continue;
    const at = lines[i]!.at;
    switch (cue.kind) {
      case "title":
        scene = { kind: "title" };
        break;
      case "block":
        scene = { kind: "blocks", items: [...(scene.kind === "blocks" ? scene.items : []), cue.item] };
        break;
      case "tap":
        scene = { kind: "tap", items: [...(scene.kind === "tap" ? scene.items : []), cue.item], now: cue.item };
        break;
      case "bounce":
        scene = { kind: "bounce", items: [...(scene.kind === "bounce" && scene.items.every((x) => ITEMS[x]?.letter) ? scene.items : []), cue.item] };
        break;
      case "group":
        scene = { kind: "bounce", items: cue.items };
        break;
      case "spell": {
        // The letters lit so far: those of this line sung by now, and those of the lines before in the same run.
        const sung = litTimes(lines[i]!).filter(([, t]) => t <= ms).map(([l]) => l);
        const run: Extract<Scene, { kind: "spell" }> | null = scene.kind === "spell" ? scene : null;
        const items: string[] = cue.all ? ALPHABET : [...new Set([...(run?.items ?? []), ...cue.letters])];
        scene = { kind: "spell", items, lit: [...new Set([...(run?.lit ?? []), ...sung])] };
        break;
      }
      case "ask":
        scene = { kind: "ask", items: cue.among, find: cue.find };
        break;
      case "party":
        party = at;
        break;
    }
    if (cue.kind !== "party" && party !== null && at > party + 4000) party = null;
  }
  if (party !== null && ms > party + 4000) party = null;
  const beats = timing.beats;
  let b = 0;
  while (b + 1 < beats.length && beats[b + 1]! <= ms) b++;
  const span = (beats[b + 1] ?? beats[b]! + 500) - beats[b]!;
  return {
    line,
    text: line >= 0 ? lines[line]!.text : null,
    next: lines[line + 1]?.text ?? null,
    scene,
    party,
    beat: ms < beats[0]! ? 0 : Math.min(1, Math.max(0, (ms - beats[b]!) / span)),
    over: ms > (lines.at(-1)?.at ?? 0) + OUTRO_MS,
  };
}

/** Letter by letter (ABC, slowly): what the voice says for a letter, and after a pause for him to say it too. */
export const letterWords = (letter: string) => {
  const item = ITEMS[letter]!;
  return { first: `${letter}.`, then: `${letter} is for ${item.word.toLowerCase() === "benny" ? "Benny" : item.word.toLowerCase() === "mommy" ? "Mommy" : item.word.toLowerCase()}!` };
};
