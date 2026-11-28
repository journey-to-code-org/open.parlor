// What is on Peekaboo's board, and how it changes. Every change is an event; both ends of a call
// apply the same events in the same way, so their boards stay alike. `apply` also says what should
// be heard for each event, and the screen plays it (only on the device with the baby, in a call:
// the other parent hears it through the call).
import { ITEMS } from "./benny/playalong";
import { countWords, ROUNDS } from "./benny/count";
import { vehicle, vroomWords } from "./benny/ride";
import { MACDONALD, songOf } from "./songs";
import { goodNight, pageText } from "./story";
import { DANCE_IDS, thatsThe, whereIs, type Mine, type Mode, type Person, type Settings, type Thing } from "./things";

export type BoardEvent =
  /** A picture pops up where a finger touched (x and y are fractions of the board). */
  | { t: "pop"; id: string; x: number; y: number; key: number }
  /** A picture on the board is poked: it jiggles and is named again (saying it again is how it sticks). */
  | { t: "poke"; key: number }
  /** Peekaboo: a new picture goes under the blanket. */
  | { t: "hide"; id: string }
  /** Peekaboo: the blanket comes off. */
  | { t: "peek" }
  /** Where's the…?: a new question. */
  | { t: "ask"; target: string; choices: string[] }
  /** Where's the…?: a picture was tapped. */
  | { t: "pick"; id: string }
  /** Where's the…?: tapped somewhere else; ask again. */
  | { t: "again" }
  /** The grown-ups changed what is played. */
  | { t: "settings"; settings: Settings }
  /** The family, from the device with the baby. */
  | { t: "family"; family: Person[] }
  /** In a call: the other parent hides behind a blanket, then "Peekaboo!". */
  | { t: "face" }
  /** The grown-ups' own pictures, from the device with the baby. */
  | { t: "mine"; mine: Mine[] }
  /**
   * Sing-along: a song starts (`key` tells one singing from the next). `song` is its id in the
   * songbook; Old MacDonald (the default) has a verse for each animal, and `id` is the animal.
   */
  | { t: "verse"; id: string; key: number; song?: string }
  /** Sing-along: the verse is over. */
  | { t: "sung"; key: number }
  /** Dance: a song starts (the theme song unless `song` says which), or is over. */
  | { t: "dance"; on: boolean; song?: string }
  /** Bubbles: a bubble is blown at `x` across (from the bottom, or at a finger's `y`), carrying a picture or not. */
  | { t: "blow"; key: number; x: number; y?: number; size: number; hue: number; id?: string }
  /** Bubbles: a bubble pops, where it had floated to. */
  | { t: "burst"; key: number; x: number; y: number }
  /** Music: a pad is played. */
  | { t: "note"; pad: number; key: number }
  /** Play-along (ABC, Rock the Zoo, Colors): the song starts (which take of it), or is over. */
  | { t: "along"; on: boolean; take?: number; key?: number }
  /** Play-along: something on the board is tapped; `right` when it was the one asked for. */
  | { t: "tapped"; item: string; key: number; right?: boolean }
  /** ABC one letter at a time: letter `n` (0 is A). */
  | { t: "letter"; n: number }
  /** Count: a round of `n` things. */
  | { t: "count"; n: number }
  /** Count: thing `i` of the round is counted. */
  | { t: "counted"; i: number }
  /** Count: the hoedown after ten, on or over. */
  | { t: "hoedown"; on: boolean }
  /** Joyride: the song starts, or is over. */
  | { t: "ride"; on: boolean }
  /** Joyride: a vehicle is tapped. */
  | { t: "vroom"; id: string; key: number }
  /** Storytime: a new book of these pictures, open at its first page. */
  | { t: "book"; pages: string[]; read: boolean }
  /** Storytime: turn to page `n` (the page after the last picture is good night). `read`: the device reads it out. */
  | { t: "page"; n: number; read: boolean };

export interface Popped {
  id: string;
  x: number;
  y: number;
  key: number;
  /** How many times it has been poked. */
  pokes?: number;
}

export interface Bubble {
  key: number;
  x: number;
  /** Where it was blown, from the top (1 is the bottom edge). */
  y: number;
  /** 0.6 to 1.4 times the usual size. */
  size: number;
  hue: number;
  /** A picture inside it, if it carries one. */
  id?: string;
}

export interface BoardState {
  mode: Mode;
  popped: Popped[];
  hidden: { id: string; open: boolean } | null;
  round: { target: string; choices: string[]; misses: number; found: boolean; wrong: string | null } | null;
  verse: { id: string; key: number; song: string } | null;
  book: { pages: string[]; page: number } | null;
  dancing: boolean;
  /** The song being danced to (an id in DANCE_SONGS), while dancing. */
  song: string | null;
  bubbles: Bubble[];
  /** The pad played last, to light it up. */
  hit: { pad: number; key: number } | null;
  /** Play-along: the song playing (which take), since `key`. */
  along: { take: number; key: number } | null;
  /** Play-along: the last thing tapped, and the "Where's the…?" ones found so far. */
  tapped: { item: string; key: number } | null;
  found: string[];
  /** ABC one letter at a time: the letter on the board (0 is A). */
  letter: number | null;
  /** Count: the round, and which of its things have been counted, in the order they were. */
  count: { n: number; done: number[] } | null;
  hoedown: boolean;
  /** Joyride: whether the song is on, and the vehicle last tapped. */
  riding: boolean;
  vroom: { id: string; key: number } | null;
}

export interface Heard {
  text: string;
  /** The picture whose recording, if there is one, says it instead. */
  key?: string;
  sound?: "pop" | "cheer" | "boop" | "swish" | "boing";
  /** A bubble's pop, by its size. */
  bubble?: number;
}

export const MAX_POPPED = 4;
export const MAX_BUBBLES = 10;
/** How many pads Music has. */
export const PADS = 6;
/** The songs Dance can play: the theme song, Pop Pop Bubbles, and Benny's songs. */
export const DANCE_SONGS = DANCE_IDS;
export const emptyBoard = (mode: Mode): BoardState => ({ mode, popped: [], hidden: null, round: null, verse: null, book: null, dancing: false, song: null, bubbles: [], hit: null, along: null, tapped: null, found: [], letter: null, count: null, hoedown: false, riding: false, vroom: null });
/** The modes that play along with one of Benny's songs. */
export const PLAY_ALONG_MODES: Mode[] = ["abc", "zoo", "colors"];

export function apply(state: BoardState, event: BoardEvent, thing: (id: string) => Thing | undefined, settings: Settings): { state: BoardState; heard: Heard | null } {
  const spoken = (th: Thing): Heard => ({ text: settings.sounds ? th.say : `${th.word}!`, key: th.id });
  switch (event.t) {
    case "pop": {
      const th = thing(event.id);
      if (!th) return { state, heard: null };
      const popped = [...state.popped, { id: event.id, x: event.x, y: event.y, key: event.key }].slice(-MAX_POPPED);
      return { state: { ...state, popped }, heard: { ...spoken(th), sound: "pop" } };
    }
    case "poke": {
      const poked = state.popped.find((p) => p.key === event.key);
      const th = poked && thing(poked.id);
      if (!poked || !th) return { state, heard: null };
      // It goes to the end of the line, so it stays a while longer.
      return { state: { ...state, popped: [...state.popped.filter((p) => p !== poked), { ...poked, pokes: (poked.pokes ?? 0) + 1 }] }, heard: { ...spoken(th), sound: "boing" } };
    }
    case "hide":
      return thing(event.id) ? { state: { ...state, hidden: { id: event.id, open: false } }, heard: null } : { state, heard: null };
    case "peek": {
      if (!state.hidden || state.hidden.open) return { state, heard: null };
      const th = thing(state.hidden.id);
      return { state: { ...state, hidden: { ...state.hidden, open: true } }, heard: th ? { text: `Peekaboo! ${spoken(th).text}`, key: th.id, sound: "swish" } : null };
    }
    case "ask": {
      const th = thing(event.target);
      if (!th || !event.choices.includes(event.target) || event.choices.some((id) => !thing(id))) return { state, heard: null };
      return { state: { ...state, round: { target: event.target, choices: event.choices, misses: 0, found: false, wrong: null } }, heard: { text: whereIs(th) } };
    }
    case "again": {
      const round = state.round;
      const th = round && !round.found ? thing(round.target) : undefined;
      return { state, heard: th ? { text: whereIs(th) } : null };
    }
    case "pick": {
      const round = state.round;
      if (!round || round.found || !round.choices.includes(event.id)) return { state, heard: null };
      const target = thing(round.target);
      const picked = thing(event.id);
      if (!target || !picked) return { state, heard: null };
      if (event.id === round.target) {
        return { state: { ...state, round: { ...round, found: true, wrong: null } }, heard: { text: `Yay! ${spoken(target).text}`, key: target.id, sound: "cheer" } };
      }
      // Not it: name what was tapped (that's learning too), and ask again. No buzzer.
      return { state: { ...state, round: { ...round, misses: round.misses + 1, wrong: event.id } }, heard: { text: `${thatsThe(picked)} ${whereIs(target)}`, sound: "boop" } };
    }
    case "settings":
      return { state: event.settings.mode === state.mode ? state : emptyBoard(event.settings.mode), heard: null };
    case "family":
    case "mine":
      return { state, heard: null };
    case "dance": {
      if (state.mode !== "dance" || state.dancing === event.on) return { state, heard: null };
      const song = event.on ? (DANCE_SONGS.includes(event.song ?? "") ? event.song! : DANCE_SONGS[0]!) : null;
      return { state: { ...state, dancing: event.on, song }, heard: null };
    }
    case "verse": {
      const song = event.song ?? MACDONALD;
      const ok = song === MACDONALD ? !!thing(event.id) : !!songOf(song);
      return ok && !state.verse ? { state: { ...state, verse: { id: event.id, key: event.key, song } }, heard: null } : { state, heard: null };
    }
    case "blow": {
      if (state.mode !== "bubbles" || state.bubbles.some((b) => b.key === event.key)) return { state, heard: null };
      const clamp = (n: number, lo: number, hi: number) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo);
      const bubble: Bubble = { key: event.key, x: clamp(event.x, 0.08, 0.92), y: event.y === undefined ? 1.1 : clamp(event.y, 0.15, 1.1), size: clamp(event.size, 0.6, 1.4), hue: clamp(event.hue, 0, 360), ...(event.id && thing(event.id) ? { id: event.id } : {}) };
      return { state: { ...state, bubbles: [...state.bubbles, bubble].slice(-MAX_BUBBLES) }, heard: null };
    }
    case "burst": {
      const gone = state.bubbles.find((b) => b.key === event.key);
      if (!gone) return { state, heard: null };
      const th = gone.id ? thing(gone.id) : undefined;
      return { state: { ...state, bubbles: state.bubbles.filter((b) => b !== gone) }, heard: th ? { ...spoken(th), bubble: gone.size } : { text: "", bubble: gone.size } };
    }
    case "along": {
      if (!PLAY_ALONG_MODES.includes(state.mode)) return { state, heard: null };
      if (!event.on) return state.along ? { state: { ...state, along: null, tapped: null }, heard: null } : { state, heard: null };
      if (state.along) return { state, heard: null };
      const take = Number.isInteger(event.take) && event.take! >= 0 && event.take! < 4 ? event.take! : 0;
      return { state: { ...state, along: { take, key: event.key ?? 0 }, tapped: null, found: [] }, heard: null };
    }
    case "tapped": {
      if (!state.along || !ITEMS[event.item]) return { state, heard: null };
      const right = event.right === true && !state.found.includes(event.item);
      return { state: { ...state, tapped: { item: event.item, key: event.key }, found: right ? [...state.found, event.item] : state.found }, heard: right ? { text: "", sound: "cheer" } : null };
    }
    case "letter": {
      if (state.mode !== "abc" || !Number.isInteger(event.n) || event.n < 0 || event.n > 25) return { state, heard: null };
      return { state: { ...state, letter: event.n }, heard: null };
    }
    case "count": {
      const round = ROUNDS.find((r) => r.n === event.n);
      if (state.mode !== "count" || !round) return { state, heard: null };
      return { state: { ...state, count: { n: event.n, done: [] }, hoedown: false }, heard: { text: countWords.start(round) } };
    }
    case "counted": {
      const count = state.count;
      const round = count && ROUNDS.find((r) => r.n === count.n);
      if (!count || !round || !Number.isInteger(event.i) || event.i < 0 || event.i >= count.n || count.done.includes(event.i)) return { state, heard: null };
      const done = [...count.done, event.i];
      const finished = done.length === count.n;
      return { state: { ...state, count: { ...count, done } }, heard: finished ? { text: `${countWords.count(done.length)} ${countWords.done(round)}`, sound: "cheer" } : { text: countWords.count(done.length), sound: "pop" } };
    }
    case "hoedown":
      if (state.mode !== "count" || state.hoedown === event.on) return { state, heard: null };
      return { state: { ...state, hoedown: event.on, count: event.on ? state.count : null }, heard: null };
    case "ride":
      if (state.mode !== "ride" || state.riding === event.on) return { state, heard: null };
      return { state: { ...state, riding: event.on, vroom: null }, heard: null };
    case "vroom": {
      const v = vehicle(event.id);
      if (state.mode !== "ride" || !v) return { state, heard: null };
      return { state: { ...state, vroom: { id: v.id, key: event.key } }, heard: { text: vroomWords(v), sound: "pop" } };
    }
    case "note":
      return state.mode === "music" && Number.isInteger(event.pad) && event.pad >= 0 && event.pad < PADS ? { state: { ...state, hit: { pad: event.pad, key: event.key } }, heard: null } : { state, heard: null };
    case "sung":
      return state.verse?.key === event.key ? { state: { ...state, verse: null }, heard: null } : { state, heard: null };
    case "book": {
      const pages = event.pages.filter((id) => thing(id)).slice(0, 12);
      return pages.length ? { state: { ...state, book: { pages, page: 0 } }, heard: event.read ? { text: pageText(thing(pages[0]!)!) } : null } : { state, heard: null };
    }
    case "page": {
      const book = state.book;
      if (!book) return { state, heard: null };
      const n = Math.max(0, Math.min(book.pages.length, Math.floor(event.n)));
      if (n === book.page) return { state, heard: null };
      const next = { ...state, book: { ...book, page: n } };
      if (!event.read) return { state: next, heard: { text: "", sound: "swish" } };
      const text = n === book.pages.length ? goodNight(book.pages.map((id) => thing(id)!)) : pageText(thing(book.pages[n]!)!);
      return { state: next, heard: { text, sound: "swish" } };
    }
    case "face":
      return { state, heard: { text: "Peekaboo!", sound: "swish" } };
  }
}

/** Whether a picture in a "Where's the…?" round should glow, as a hint, after two tries that weren't it. */
export const hint = (state: BoardState) => !!state.round && !state.round.found && state.round.misses >= 2;
