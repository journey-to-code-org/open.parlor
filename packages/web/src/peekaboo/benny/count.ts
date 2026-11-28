// Count: one duck, two boots, three pigs… up to ten. Each round puts that many on the board; every
// one he taps is counted out loud; when they're all counted, the next number comes. After ten the
// whole board has a hoedown, to the liveliest part of Whirlwind in Overalls.

export interface Round {
  n: number;
  /** What's counted, one and more ("duck", "ducks"). */
  one: string;
  many: string;
  emoji: string;
}

export const ROUNDS: Round[] = [
  { n: 1, one: "duck", many: "ducks", emoji: "🦆" },
  { n: 2, one: "boot", many: "boots", emoji: "🥾" },
  { n: 3, one: "pig", many: "pigs", emoji: "🐷" },
  { n: 4, one: "chicken", many: "chickens", emoji: "🐔" },
  { n: 5, one: "apple", many: "apples", emoji: "🍎" },
  { n: 6, one: "sunflower", many: "sunflowers", emoji: "🌻" },
  { n: 7, one: "fish", many: "fish", emoji: "🐟" },
  { n: 8, one: "tractor", many: "tractors", emoji: "🚜" },
  { n: 9, one: "egg", many: "eggs", emoji: "🥚" },
  { n: 10, one: "star", many: "stars", emoji: "⭐" },
];

export const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** What the voice says as a round starts, at each count, and when it's done. */
export const countWords = {
  start: (r: Round) => (r.n === 1 ? `One ${r.one}!` : `Let's count ${NUMBER_WORDS[r.n]} ${r.many}!`),
  count: (k: number) => `${cap(NUMBER_WORDS[k]!)}!`,
  done: (r: Round) => `${cap(NUMBER_WORDS[r.n]!)} ${r.n === 1 ? r.one : r.many}!`,
};

/**
 * Where each thing sits on the board, as fractions of it: rows of up to four, in the middle, the
 * same on every device (so on a call both see the same one counted). A little sway, from the number.
 */
export function layout(n: number): { x: number; y: number }[] {
  const perRow = n <= 4 ? n : n <= 6 ? 3 : n <= 8 ? 4 : 5;
  const rows = Math.ceil(n / perRow);
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, n - row * perRow);
    const col = i - row * perRow;
    const sway = (((i * 37 + n * 11) % 7) - 3) * 0.008;
    return { x: (col + 0.5) / inRow * 0.84 + 0.08 + sway, y: 0.3 + ((row + 0.5) / rows) * 0.55 - sway };
  });
}

/** The hoedown: from the liveliest 16 seconds of Whirlwind in Overalls (found by loudness and busyness, on a beat). */
export const HOEDOWN = { song: "whirlwind", from: 115.19, seconds: 16 };
