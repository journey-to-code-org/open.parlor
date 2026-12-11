// How Iceberg Ahead! looks, and the words it uses: one of the parlor's themes, with whatever the
// host changed laid over it. None of this is the game: the table, its shots and its scoring are the
// engine's (open.games' pinball.ts), whatever it looks like. The host picks a theme and changes its
// words and colours from the admin app's Tuning page (packages/server/src/tunables.ts); what is
// saved there is laid over theme.json, which holds what has been promoted into the code.
import file from "./theme.json";

export type PinballArt = "titanic" | "wizard" | "space" | "neon";

export interface PinballTheme {
  art: PinballArt;
  /** The big words over the flippers, in two lines. */
  title: string;
  subtitle: string;
  /** Said wherever the game says the Titanic, ICEBERG and Sink the Titanic!. */
  ship: string;
  /** Seven letters, one on each drop target. */
  targets: string;
  multiball: string;
  colours: {
    sky: string;
    sea: string;
    bumpers: string;
    targets: string;
    leftRamp: string;
    rightRamp: string;
    slings: string;
    logo: string;
    display: string;
    cabinet: string;
  };
}

export const PINBALL_THEMES: Record<PinballArt, PinballTheme> = {
  titanic: {
    art: "titanic",
    title: "ICEBERG",
    subtitle: "AHEAD!",
    ship: "Titanic",
    targets: "ICEBERG",
    multiball: "Sink the Titanic!",
    colours: { sky: "#1a3a78", sea: "#081a3a", bumpers: "#cff2ff", targets: "#ffd84a", leftRamp: "#8fdcff", rightRamp: "#ff8f80", slings: "#ff8a3d", logo: "#ffd98a", display: "#ff9a1f", cabinet: "#5a2d12" },
  },
  wizard: {
    art: "wizard",
    title: "WIZARD'S",
    subtitle: "TOWER",
    ship: "Tower",
    targets: "WIZARDS",
    multiball: "Storm the Tower!",
    colours: { sky: "#2a1458", sea: "#0a0618", bumpers: "#e0b8ff", targets: "#ffd84a", leftRamp: "#b388ff", rightRamp: "#ff6fd8", slings: "#ff8a3d", logo: "#ffd84a", display: "#c38bff", cabinet: "#2a1a3a" },
  },
  space: {
    art: "space",
    title: "DEEP",
    subtitle: "SPACE",
    ship: "Mothership",
    targets: "ROCKETS",
    multiball: "Blast Off!",
    colours: { sky: "#050816", sea: "#0b1230", bumpers: "#9fe0ff", targets: "#e6e9f0", leftRamp: "#7fd8ff", rightRamp: "#ffb347", slings: "#7fd8ff", logo: "#e6f4ff", display: "#4fe0ff", cabinet: "#1d2330" },
  },
  neon: {
    art: "neon",
    title: "NEON",
    subtitle: "NIGHT",
    ship: "Big Sun",
    targets: "JACKPOT",
    multiball: "Overdrive!",
    colours: { sky: "#2b0636", sea: "#06021a", bumpers: "#ff4fd8", targets: "#29f3ff", leftRamp: "#29f3ff", rightRamp: "#ff4fd8", slings: "#ff4fd8", logo: "#ffe14f", display: "#ff4fd8", cabinet: "#120a24" },
  },
};

const ARTS = Object.keys(PINBALL_THEMES) as PinballArt[];
const isColour = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const isWords = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.trim().length <= max;

/** The theme as shipped (theme.json) with `over` (what the host saved) laid on top: always whole. */
export function readPinballTheme(over: unknown): PinballTheme {
  const layers = [file as Record<string, unknown>, (over && typeof over === "object" ? over : {}) as Record<string, unknown>];
  const pick = layers.map((l) => l.theme).filter((t): t is PinballArt => ARTS.includes(t as PinballArt)).pop() ?? "titanic";
  const base = PINBALL_THEMES[pick];
  const theme: PinballTheme = { ...base, colours: { ...base.colours } };
  for (const layer of layers) {
    const words = (layer.words && typeof layer.words === "object" ? layer.words : {}) as Record<string, unknown>;
    if (isWords(words.title, 14)) theme.title = words.title.trim();
    if (isWords(words.subtitle, 14)) theme.subtitle = words.subtitle.trim();
    if (isWords(words.ship, 14)) theme.ship = words.ship.trim();
    if (typeof words.targets === "string" && /^[A-Za-z!?]{7}$/.test(words.targets.trim())) theme.targets = words.targets.trim().toUpperCase();
    if (isWords(words.multiball, 22)) theme.multiball = words.multiball.trim();
    const colours = (layer.colours && typeof layer.colours === "object" ? layer.colours : {}) as Record<string, unknown>;
    for (const key of Object.keys(theme.colours) as (keyof PinballTheme["colours"])[]) if (isColour(colours[key])) theme.colours[key] = (colours[key] as string).toLowerCase();
  }
  return theme;
}

/**
 * The game's words in the theme's: Sink the Titanic! becomes the multiball's name, ICEBERG the
 * targets' word, the Titanic the ship. (Longest first, so the multiball's name isn't half-changed.)
 */
export function themedWords(theme: PinballTheme, text: string): string {
  const title = (word: string) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  return text
    .replace(/SINK THE TITANIC!?/g, theme.multiball.toUpperCase())
    .replace(/Sink the Titanic!?/g, theme.multiball)
    .replace(/TITANIC/g, theme.ship.toUpperCase())
    .replace(/Titanic/g, theme.ship)
    .replace(/ICEBERG/g, theme.targets)
    .replace(/Iceberg/g, title(theme.targets));
}

let current = readPinballTheme(undefined);
let loading: Promise<PinballTheme> | null = null;

/** The theme to draw with now: what was shipped, until the host's has been fetched. */
export const pinballTheme = (): PinballTheme => current;

/** Ask the server what the host saved. Until it answers, the table uses its own. */
export function loadPinballTheme(): Promise<PinballTheme> {
  if (typeof fetch !== "function") return Promise.resolve(current);
  loading ??= fetch("/tunables/pinball", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : null))
    .then((body: { values?: unknown } | null) => (current = readPinballTheme(body?.values)))
    .catch(() => current);
  return loading;
}
