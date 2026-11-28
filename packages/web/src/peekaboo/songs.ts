// The songbook for Sing: traditional nursery songs, free for anyone to sing (all of them were sung
// long before 1929), each with its words and its tune for the music box. Old MacDonald is in song.ts:
// it has a verse for each animal; these have one verse each.
import type { Line } from "./song";
import type { Thing } from "./things";

export interface Song {
  id: string;
  name: string;
  /** What's on the screen while it is sung. */
  emoji: string[];
  lines: Line[];
  /** How long a beat is, in ms, if not the usual. */
  beat?: number;
}

/** Old MacDonald's id in the songbook: a verse for each animal (song.ts). */
export const MACDONALD = "macdonald";

// Notes, as MIDI numbers: middle C is 60.
const C = 60, D = 62, E = 64, F = 65, G = 67, A = 69, C5 = 72;
type N = readonly [number, number];
const line = (text: string, notes: N[]): Line => ({ text, notes });

const TWINKLE_A: N[] = [[C, 1], [C, 1], [G, 1], [G, 1], [A, 1], [A, 1], [G, 2]];
const TWINKLE_B: N[] = [[F, 1], [F, 1], [E, 1], [E, 1], [D, 1], [D, 1], [C, 2]];
const TWINKLE_C: N[] = [[G, 1], [G, 1], [F, 1], [F, 1], [E, 1], [E, 1], [D, 2]];
const BAA_A: N[] = [[C, 1], [C, 1], [G, 1], [G, 1], [A, 0.5], [A, 0.5], [A, 0.5], [A, 0.5], [G, 2]];
const MARY_A: N[] = [[E, 1], [D, 1], [C, 1], [D, 1], [E, 1], [E, 1], [E, 2]];
const RAIN: N[] = [[G, 0.5], [G, 0.5], [E, 1], [A, 0.5], [G, 0.5], [G, 1], [E, 2]];

export const SONGBOOK: Song[] = [
  {
    id: "twinkle",
    name: "Twinkle, Twinkle, Little Star",
    emoji: ["⭐", "🌙", "✨"],
    lines: [
      line("Twinkle, twinkle, little star,", TWINKLE_A),
      line("How I wonder what you are!", TWINKLE_B),
      line("Up above the world so high,", TWINKLE_C),
      line("Like a diamond in the sky.", TWINKLE_C),
      line("Twinkle, twinkle, little star,", TWINKLE_A),
      line("How I wonder what you are!", TWINKLE_B),
    ],
  },
  {
    id: "row",
    name: "Row, Row, Row Your Boat",
    emoji: ["🚣", "🌊", "🐟"],
    beat: 420,
    lines: [
      line("Row, row, row your boat,", [[C, 1.5], [C, 1.5], [C, 1], [D, 0.5], [E, 1.5]]),
      line("Gently down the stream.", [[E, 1], [D, 0.5], [E, 1], [F, 0.5], [G, 3]]),
      line("Merrily, merrily, merrily, merrily,", [[C5, 0.5], [C5, 0.5], [C5, 0.5], [G, 0.5], [G, 0.5], [G, 0.5], [E, 0.5], [E, 0.5], [E, 0.5], [C, 0.5], [C, 0.5], [C, 0.5]]),
      line("Life is but a dream!", [[G, 1], [F, 0.5], [E, 1], [D, 0.5], [C, 3]]),
    ],
  },
  {
    id: "spider",
    name: "The Itsy Bitsy Spider",
    emoji: ["🕷️", "🌧️", "☀️"],
    beat: 420,
    lines: [
      line("The itsy bitsy spider climbed up the water spout.", [[G, 0.5], [C, 1], [C, 0.5], [C, 1], [D, 0.5], [E, 1.5], [E, 1], [E, 0.5], [D, 1], [C, 0.5], [D, 1], [E, 0.5], [C, 1.5]]),
      line("Down came the rain and washed the spider out.", [[E, 1.5], [E, 1], [F, 0.5], [G, 3], [G, 1], [F, 0.5], [E, 1], [F, 0.5], [G, 1.5], [E, 1.5]]),
      line("Out came the sun and dried up all the rain,", [[C, 1.5], [C, 1], [D, 0.5], [E, 3], [E, 1], [D, 0.5], [C, 1], [D, 0.5], [E, 1.5], [C, 1.5]]),
      line("And the itsy bitsy spider climbed up the spout again!", [[G, 0.5], [G, 0.5], [C, 1], [C, 0.5], [C, 1], [D, 0.5], [E, 1.5], [E, 1], [E, 0.5], [D, 1], [C, 0.5], [D, 1], [E, 0.5], [C, 2]]),
    ],
  },
  {
    id: "baa",
    name: "Baa, Baa, Black Sheep",
    emoji: ["🐑", "🧶", "🏡"],
    lines: [
      line("Baa, baa, black sheep, have you any wool?", BAA_A),
      line("Yes sir, yes sir, three bags full!", TWINKLE_B),
      line("One for the master, and one for the dame,", [[G, 1], [G, 0.5], [G, 0.5], [F, 1], [F, 1], [E, 0.5], [E, 0.5], [E, 0.5], [E, 0.5], [D, 2]]),
      line("And one for the little boy who lives down the lane.", [[G, 0.5], [G, 0.5], [G, 0.5], [G, 0.5], [F, 0.5], [F, 0.5], [F, 0.5], [F, 0.5], [E, 1], [E, 1], [E, 1], [D, 2]]),
      line("Baa, baa, black sheep, have you any wool?", BAA_A),
      line("Yes sir, yes sir, three bags full!", TWINKLE_B),
    ],
  },
  {
    id: "mary",
    name: "Mary Had a Little Lamb",
    emoji: ["🐑", "🏫", "❄️"],
    lines: [
      line("Mary had a little lamb,", MARY_A),
      line("Little lamb, little lamb,", [[D, 1], [D, 1], [D, 2], [E, 1], [G, 1], [G, 2]]),
      line("Mary had a little lamb, its", [[E, 1], [D, 1], [C, 1], [D, 1], [E, 1], [E, 1], [E, 1], [E, 1]]),
      line("fleece was white as snow!", [[D, 1], [D, 1], [E, 1], [D, 1], [C, 4]]),
    ],
  },
  {
    id: "rain",
    name: "Rain, Rain, Go Away",
    emoji: ["🌧️", "☂️", "🌈"],
    lines: [
      line("Rain, rain, go away,", [[G, 1], [E, 1], [G, 0.5], [G, 0.5], [E, 2]]),
      line("Come again another day.", RAIN),
      line("Little baby wants to play,", RAIN),
      line("Rain, rain, go away!", [[G, 1], [E, 1], [G, 0.5], [G, 0.5], [E, 2]]),
    ],
  },
  {
    id: "buns",
    name: "Hot Cross Buns",
    emoji: ["🥯", "🔥", "😋"],
    // Short, so it goes round twice, as it's sung.
    lines: [0, 1].flatMap(() => [
      line("Hot cross buns!", [[E, 1], [D, 1], [C, 2]]),
      line("Hot cross buns!", [[E, 1], [D, 1], [C, 2]]),
      line("One a penny, two a penny,", [[C, 0.5], [C, 0.5], [C, 0.5], [C, 0.5], [D, 0.5], [D, 0.5], [D, 0.5], [D, 0.5]]),
      line("Hot cross buns!", [[E, 1], [D, 1], [C, 2]]),
    ]),
  },
];

/** Every song's id, Old MacDonald first. */
export const SONG_IDS = [MACDONALD, ...SONGBOOK.map((s) => s.id)];
export const SONG_NAMES: Record<string, string> = { [MACDONALD]: "Old MacDonald", ...Object.fromEntries(SONGBOOK.map((s) => [s.id, s.name])) };
export const songOf = (id: string | undefined) => SONGBOOK.find((s) => s.id === id);

/** A song as a picture, for the panel where a grown-up records themselves singing it. */
export const songThing = (song: Song): Thing => ({ id: `songbook:${song.id}`, word: song.name, emoji: song.emoji[0]!, category: "things", say: song.name });

/** The songs a grown-up picked, made safe: only real ones, and every one if none. */
export function tidySongs(raw: unknown): string[] {
  const ids = Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string" && SONG_IDS.includes(id)) : [];
  return ids.length ? [...new Set(ids)] : [...SONG_IDS];
}

/** Songs in turn, in a shuffled order, none twice in a row (a new order each time round). */
export function songRotation(ids: readonly string[], random: () => number) {
  let order: string[] = [];
  let last: string | null = null;
  return {
    next(): string {
      if (!ids.length) return MACDONALD;
      if (!order.length) {
        order = [...ids];
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [order[i], order[j]] = [order[j]!, order[i]!];
        }
        if (order.length > 1 && order[0] === last) order.push(order.shift()!);
      }
      last = order.shift()!;
      return last;
    },
  };
}
