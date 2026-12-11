// Tunables: the numbers a game lets its host change without a new release, kept on the server and
// read by the game when it starts.
//
//   settings/tunables   server only: one field for each game, { version, values, at }
//
// What is stored is an override: only what the host changed, never the whole table. The game merges
// it over its own defaults, so a game that gains a card or a foe is not broken by an old override.
// Every write bumps the version, and a game records the version it was played on, so a replay or a
// challenge link made on old numbers can say which numbers it needs.
//
// Each game has a schema of its own below. A schema is the range of every number it may take and the
// shape of the tables around them; it is not a list of the game's cards, which the server does not
// know (a card or foe the game doesn't have is simply never read).

/** What a value may be. */
export type Shape =
  | { type: "int"; min: number; max: number; /** How the admin form draws it. A text field, when this is left off. */ control?: "slider" | "stepper"; unit?: string; /** The game's own number, shown until the host types one. */ fallback?: number; label?: string; hint?: string }
  | { type: "enum"; of: readonly string[]; /** "cards" draws one card per choice instead of a menu. */ control?: "cards"; cards?: readonly { id: string; title: string; detail?: string }[]; fallback?: string; label?: string; hint?: string }
  /** A short line of words: a name. Trimmed; never empty when it is there. */
  | { type: "text"; max: number; fallback?: string; label?: string; hint?: string }
  /** A colour, as `#rrggbb`. */
  | { type: "colour"; fallback?: string; label?: string; hint?: string }
  /** Any number of entries, keyed by names that look like `key`. */
  | { type: "record"; key: RegExp; value: Shape; max: number }
  /** Named fields, each optional unless `required`. Anything else is refused. */
  | { type: "object"; fields: Readonly<Record<string, Shape>>; required?: readonly string[] }
  | { type: "list"; item: Shape; min: number; max: number };

const int = (min: number, max: number): Shape => ({ type: "int", min, max });
const name = /^[a-z][a-z0-9-]{0,23}$/;

/** The Back Room's tunables (packages/wasm/src/battler): the cards, the foes, and the pauses between floors. */
const BACK_ROOM: Shape = {
  type: "object",
  fields: {
    /** Hit points at the start of a run. */
    maxHp: int(10, 200),
    /** What is healed between floors. */
    rest: int(0, 60),
    cards: {
      type: "record",
      key: name,
      max: 64,
      value: {
        type: "object",
        fields: {
          cost: int(0, 5),
          damage: int(0, 99),
          hits: int(1, 8),
          block: int(0, 99),
          vulnerable: int(0, 5),
          draw: int(0, 5),
          energy: int(0, 5),
          heal: int(0, 40),
        },
      },
    },
    foes: {
      type: "record",
      key: name,
      max: 32,
      value: {
        type: "object",
        fields: {
          hp: int(1, 999),
          pattern: {
            type: "list",
            min: 1,
            max: 12,
            item: {
              type: "object",
              fields: { kind: { type: "enum", of: ["attack", "block"] }, amount: int(0, 99), hits: int(1, 8) },
              required: ["kind", "amount"],
            },
          },
        },
      },
    },
  },
};

/** The daily sudoku's clues for each weekday (Sunday first): packages/server/src/sudoku.ts. */
const SUDOKU: Shape = {
  type: "object",
  fields: { clues: { type: "list", min: 7, max: 7, item: int(22, 60) } },
};

/**
 * How Tower of Ryan is drawn (packages/web/src/arcade/bulwark-look.json). The road the creeps
 * walk is the game's; this only changes the paint and the blasts.
 */
const BULWARK: Shape = {
  type: "object",
  fields: {
    roadBend: { type: "int", min: 0, max: 100, control: "slider", unit: "%", fallback: 72, label: "Road", hint: "How far the road bends at a corner, and how much its edges wander. 0 keeps the square corners." },
    smokePuffs: { type: "int", min: 0, max: 12, control: "stepper", fallback: 6, label: "Smoke", hint: "Puffs of smoke a blast leaves hanging." },
    blast: {
      type: "enum",
      of: ["embers", "blast", "inferno"],
      control: "cards",
      fallback: "blast",
      label: "Explosions",
      hint: "What a shell, a kill and a hit on the gate look like.",
      cards: [
        { id: "embers", title: "Embers", detail: "A few sparks and a ring, the way a hit used to go." },
        { id: "blast", title: "Blast", detail: "Fire, smoke and a ring of air, as Over the Hill does." },
        { id: "inferno", title: "Inferno", detail: "The same blast, larger, with more fire." },
      ],
    },
  },
};

/**
 * How Iceberg Ahead!, the pinball table, looks (packages/web/src/arcade/pinball/theme.ts reads it,
 * over theme.json). Only the look and the words: the table, its shots and its scoring are the game's.
 * A theme is a whole look the parlor has; the rest changes any part of it.
 */
const colour = (label: string, hint: string): Shape => ({ type: "colour", label, hint });
const PINBALL: Shape = {
  type: "object",
  fields: {
    theme: {
      type: "enum",
      of: ["titanic", "wizard", "space", "neon"],
      control: "cards",
      fallback: "titanic",
      label: "Theme",
      hint: "The table's whole look. Anything set below is laid over it.",
      cards: [
        { id: "titanic", title: "Iceberg Ahead!", detail: "The night sea, the Titanic steaming across it, ice floes for bumpers." },
        { id: "wizard", title: "The Wizard's Tower", detail: "A violet night sky, a crescent moon, rune circles and crystal bumpers." },
        { id: "space", title: "Deep Space", detail: "Stars and a ringed planet, a rocket for the ship, glowing moons for bumpers." },
        { id: "neon", title: "Neon Night", detail: "A synthwave grid running to a striped sun, hot pink and cyan." },
      ],
    },
    words: {
      type: "object",
      fields: {
        title: { type: "text", max: 14, label: "Name on the table", hint: "The big words over the flippers: the first line." },
        subtitle: { type: "text", max: 14, label: "Its second line", hint: "Under it, a little smaller." },
        ship: { type: "text", max: 14, label: "What's being sunk", hint: "Said wherever the game says the Titanic." },
        targets: { type: "text", max: 7, label: "The drop targets' word", hint: "Seven letters, one on each target, said wherever the game says ICEBERG." },
        multiball: { type: "text", max: 22, label: "The multiball's name", hint: "Said wherever the game says Sink the Titanic!" },
      },
    },
    colours: {
      type: "object",
      fields: {
        sky: colour("Playfield, far end", "The top of the playfield."),
        sea: colour("Playfield, near end", "Down by the flippers."),
        bumpers: colour("Pop bumpers", "Their caps, and the light they give off."),
        targets: colour("Drop targets", "The plates the letters are on."),
        leftRamp: colour("Left ramp", "Its plastic."),
        rightRamp: colour("Right ramp", "Its plastic."),
        slings: colour("Slingshots", "Their plastics."),
        logo: colour("Name on the table", "The big words over the flippers."),
        display: colour("Score display", "The dot-matrix display along the top (amber on a real machine)."),
        cabinet: colour("Cabinet", "The wooden sides."),
      },
    },
  },
};

/** Every game that can be tuned, and the shape of its tunables. */
const pct = (min: number, max: number, label: string, hint: string): Shape => ({ type: "int", min, max, control: "slider", unit: "%", fallback: 100, label, hint });
const yesNo = (label: string, hint: string, first: "yes" | "no" = "yes"): Shape => ({ type: "enum", of: first === "yes" ? ["yes", "no"] : ["no", "yes"], label, hint });
/** The foes a wave of Shitstorm can bring, as the game names them, and the first wave each comes on by itself. */
const STORM_FOES: readonly [kind: string, label: string, from: number][] = [
  ["drone", "Pigeons (drones)", 1],
  ["dart", "Gulls (darts)", 2],
  ["gunship", "Outhouses (gunships)", 3],
  ["spinner", "Toilet rolls (spinners)", 4],
  ["carrier", "Honey wagons (carriers)", 7],
  ["seeker", "Seekers", 3],
  ["splitter", "Splitters", 4],
  ["weaver", "Weavers", 5],
  ["well", "Wells", 6],
];
/** The recordings a sound can be taken from (packages/web/src/arcade/storm/assets.ts has the files). */
const STORM_SOUNDS = ["shoot", "spread", "railgun", "plasma", "explodeSmall", "explodeBoss", "hull", "shieldHit", "emp", "overdrive", "drain", "pickup", "recharge", "start", "comboUp", "fanfare", "lock", "dash", "alarm", "bossRoar", "pause", "gameOver", "flyby", "auditStamp", "auditShredder", "auditPurge", "auditOverload"] as const;
const sound = (own: string, label: string, hint: string): Shape => ({ type: "enum", of: [own, ...STORM_SOUNDS.filter((id) => id !== own)], label, hint });
const SONGS = ["one-more-wave", "velvet-orbit", "system-synchron", "knuckles-white", "shuriken-in-the-rain", "twelve-levels-of-madness", "kimi-to-game-no-naka-de", "none"] as const;
const song = (own: string, label: string): Shape => ({ type: "enum", of: [own, ...SONGS.filter((id) => id !== own)], label, hint: "Which song plays, or none." });

/**
 * Shitstorm's one mode of the house's own (packages/web/src/arcade/storm/mode.ts reads it). The
 * game's part of it rides in the rules as `tuning` (open.games' SkyfireTuning, which checks it all
 * again); the look and the sounds are the parlor's. What can be picked for a picture, a song or a
 * sound is what the parlor already has: there is nowhere yet to keep a file of the host's own, and
 * when there is, its name goes on these lists.
 */
const SKYFIRE: Shape = {
  type: "object",
  fields: {
    name: { type: "text", max: 24, fallback: "House mode", label: "What the mode is called", hint: "Shown in the Rules list on Shitstorm's setup page." },
    offered: yesNo("Offer it to players", "No keeps what is saved here but takes the mode off the setup page."),
    player: {
      type: "object",
      fields: {
        ships: { type: "int", min: 1, max: 9, control: "stepper", fallback: 3, label: "Ships", hint: "How many each pilot starts with." },
        flushes: { type: "int", min: 0, max: 6, control: "stepper", fallback: 3, label: "Flushes", hint: "How many each ship carries." },
        power: { type: "int", min: 1, max: 5, control: "stepper", fallback: 1, label: "Guns to start with", hint: "1 is two streams of water; 5 is eight." },
        bulletSpeed: { type: "int", min: 60, max: 150, control: "slider", unit: "%", fallback: 100, label: "How fast their bullets fly", hint: "Of the game's usual speed." },
        extraShips: yesNo("Extra ships for score", "One at the first score below, one at a million, and one every million and a half after."),
        firstExtend: { type: "int", min: 50, max: 2000, control: "slider", unit: "k", fallback: 300, label: "First extra ship at", hint: "The crew's score, in thousands." },
      },
    },
    waves: {
      type: "object",
      fields: {
        size: pct(50, 300, "How much a wave brings", "100% is the game's own."),
        toughness: pct(25, 400, "How much a foe takes", "The boss has its own, below."),
        fireRate: pct(50, 250, "How often they fire", "The boss and the honey wagon keep their own beat."),
        ramp: pct(0, 300, "How fast it gets harder", "0% keeps the first wave's pace for ever."),
        hazards: pct(0, 300, "How often a stage's hazard comes", "Traffic, sludge, canisters and the wall of fire. 0% is never."),
      },
    },
    boss: {
      type: "object",
      fields: {
        every: { type: "int", min: 0, max: 10, control: "stepper", fallback: 5, label: "A boss every this many waves", hint: "0 for no boss at all. (1 is taken as 2.)" },
        health: pct(25, 400, "How much the boss takes", "100% is the game's own."),
        stays: { type: "int", min: 20, max: 180, control: "slider", unit: "s", fallback: 75, label: "How long it stays", hint: "Seconds before it leaves, taking its reward with it." },
      },
    },
    foes: {
      type: "object",
      fields: Object.fromEntries(
        STORM_FOES.map(([kind, label, from]) => [
          kind,
          {
            type: "object",
            fields: {
              comes: yesNo(label, "No, and a wave never brings one."),
              from: { type: "int", min: 1, max: 30, control: "stepper", fallback: from, label: "From wave", hint: "The first wave it may come on." },
              often: { type: "int", min: 10, max: 500, control: "slider", unit: "%", fallback: 100, label: "How often", hint: "How often a wave picks it, against the others." },
            },
          } satisfies Shape,
        ]),
      ),
    },
    look: {
      type: "object",
      fields: {
        place: {
          type: "enum",
          of: ["both", "gridlock", "sewage", "dumpster", "server", "apocalypse", "airport", "crash", "suburbia", "fryer", "redtape", "casino", "canyon", "town"],
          control: "cards",
          fallback: "both",
          label: "Where it is flown",
          hint: "The picture behind the game.",
          cards: [
            { id: "both", title: "All twelve stages", detail: "Each in turn, changing every five waves, and round again." },
            { id: "gridlock", title: "Monday Morning Gridlock", detail: "Stage 1: over the motorway at rush hour, all the way through." },
            { id: "sewage", title: "Sewage & Skyline", detail: "Stage 2: over the storm drains in a green thunderstorm." },
            { id: "dumpster", title: "Dumpster Fire Canyon", detail: "Stage 3: over burning scrap and molten trenches." },
            { id: "server", title: "Server Meltdown", detail: "Stage 4: over a motherboard that is overheating." },
            { id: "apocalypse", title: "Category 5 Apocalypse", detail: "Stage 5: over torn-up road hanging in the storm." },
            { id: "airport", title: "Final Boarding Call", detail: "Stage 6: over the runways of a wrecked airport." },
            { id: "crash", title: "Market Crash", detail: "Stage 7: over cracked coins and falling charts." },
            { id: "suburbia", title: "HOA Violation", detail: "Stage 8: over the lawns and hedges of the suburbs." },
            { id: "fryer", title: "Deep Fried Inferno", detail: "Stage 9: over a car park flooded with fryer oil." },
            { id: "redtape", title: "Red Tape Vortex", detail: "Stage 10: over marble offices coming apart round a vortex." },
            { id: "casino", title: "The House Always Wins", detail: "Stage 11: over the card tables." },
            { id: "canyon", title: "The canyon", detail: "The game's first place: a floor going away to a sunset." },
            { id: "town", title: "Where It All Began", detail: "Stage 12: the town at night the game began with. In the game's own modes this is the stage that isn't meant to be beaten." },
          ],
        },
        bullets: {
          type: "enum",
          of: ["droppings", "orbs"],
          control: "cards",
          fallback: "droppings",
          label: "What their bullets are",
          hint: "Only how they are drawn.",
          cards: [
            { id: "droppings", title: "Droppings", detail: "What the game is named for, in a glow of the bullet's colour." },
            { id: "orbs", title: "Orbs of light", detail: "A bright bead in a ring of its colour, and nothing rude." },
          ],
        },
        songs: { type: "object", fields: { canyon: song("one-more-wave", "On the first, third and fifth stages (and the canyon)"), town: song("velvet-orbit", "On the second and fourth stages (and the town)"), boss: song("system-synchron", "While the boss is there") } },
        sounds: {
          type: "object",
          fields: {
            shot: sound("shoot", "Your shot", "Heard most of all."),
            kill: sound("explodeSmall", "A kill", "Something small shot down."),
            bigKill: sound("explodeSmall", "A big kill", "Played lower and louder than a kill."),
            flush: sound("emp", "A flush", "The bomb going off."),
            hit: sound("hull", "You are hit", "A ship lost."),
            pickup: sound("pickup", "A medal", "Higher each one in a row."),
            boss: sound("bossRoar", "The boss arrives", "Once, as it comes on."),
          },
        },
      },
    },
  },
};

export const TUNABLE_GAMES: Readonly<Record<string, { name: string; shape: Shape; /** The file in the repository that holds the numbers promoted into the code (see promote.ts). */ promoted: string }>> = {
  "back-room": { name: "Delbie's Back Room", shape: BACK_ROOM, promoted: "packages/wasm/src/battler/promoted.json" },
  sudoku: { name: "The daily sudoku", shape: SUDOKU, promoted: "packages/server/src/promoted/sudoku.json" },
  bulwark: { name: "Tower of Ryan", shape: BULWARK, promoted: "packages/web/src/arcade/bulwark-look.json" },
  skyfire: { name: "Shitstorm: the house's mode", shape: SKYFIRE, promoted: "packages/web/src/arcade/storm/mode.json" },
  pinball: { name: "Iceberg Ahead!: the table's look", shape: PINBALL, promoted: "packages/web/src/arcade/pinball/theme.json" },
};

/** What one game's overrides may weigh as JSON. A whole table of cards and foes is about 2,000. */
export const MAX_BYTES = 8_000;

/** Checks `value` against `shape`. Returns what is wrong, each as a path and a reason; empty if it is fine. */
export function check(shape: Shape, value: unknown, path = ""): string[] {
  const at = path || "values";
  switch (shape.type) {
    case "int":
      if (typeof value !== "number" || !Number.isInteger(value)) return [`${at} must be a whole number.`];
      return value < shape.min || value > shape.max ? [`${at} must be from ${shape.min} to ${shape.max}.`] : [];
    case "enum":
      return typeof value === "string" && shape.of.includes(value) ? [] : [`${at} must be one of ${shape.of.join(", ")}.`];
    case "text":
      if (typeof value !== "string" || !value.trim() || value !== value.trim()) return [`${at} must be some words.`];
      // (Nothing that isn't a letter, a digit, a space or plain punctuation: it is shown on a page.)
      if (value.length > shape.max || !/^[\p{L}\p{N} .,'!?&()-]+$/u.test(value)) return [`${at} must be at most ${shape.max} letters, digits, spaces and plain punctuation.`];
      return [];
    case "colour":
      return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? [] : [`${at} must be a colour, as #rrggbb.`];
    case "list": {
      if (!Array.isArray(value)) return [`${at} must be a list.`];
      if (value.length < shape.min || value.length > shape.max) return [`${at} must have ${shape.min === shape.max ? shape.min : `${shape.min} to ${shape.max}`} entries.`];
      return value.flatMap((item, i) => check(shape.item, item, `${at}[${i}]`));
    }
    case "record": {
      if (!isPlain(value)) return [`${at} must be an object.`];
      const keys = Object.keys(value);
      if (keys.length > shape.max) return [`${at} has too many entries (at most ${shape.max}).`];
      return keys.flatMap((k) => (shape.key.test(k) ? check(shape.value, value[k], `${at}.${k}`) : [`${at}.${k} isn't a valid name.`]));
    }
    case "object": {
      if (!isPlain(value)) return [`${at} must be an object.`];
      const named = (k: string) => (path ? `${path}.${k}` : k);
      const missing = (shape.required ?? []).filter((k) => !(k in value)).map((k) => `${named(k)} is needed.`);
      return [...missing, ...Object.keys(value).flatMap((k) => (k in shape.fields ? check(shape.fields[k]!, value[k], named(k)) : [`${named(k)} isn't something this game lets you change.`]))];
    }
  }
}

/** A shape as plain JSON (a name pattern becomes its source), for the admin app to check forms against. */
export function plain(shape: Shape): unknown {
  switch (shape.type) {
    case "record": return { ...shape, key: shape.key.source, value: plain(shape.value) };
    case "list": return { ...shape, item: plain(shape.item) };
    case "object": return { type: "object", fields: Object.fromEntries(Object.entries(shape.fields).map(([k, v]) => [k, plain(v)])), ...(shape.required ? { required: shape.required } : {}) };
    default: return shape;
  }
}

const isPlain = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;

interface Sync {
  write(collection: string, key: string, fields: Record<string, unknown>): Promise<unknown>;
  documents(): Promise<{ get(collection: string, key: string): Record<string, unknown> | undefined }>;
}

export interface Saved {
  version: number;
  values: Record<string, unknown>;
  /** When it was last changed, in milliseconds. */
  at: number;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-cache" } });
const NONE: Saved = { version: 0, values: {}, at: 0 };

export function createTunables(sync: Sync, { mount = "/tunables", now = () => Date.now() }: { mount?: string; now?: () => number } = {}) {
  const docs = sync.documents();

  async function get(game: string): Promise<Saved> {
    const raw = (await docs).get("settings", "tunables")?.[game] as Partial<Saved> | undefined;
    if (!raw || typeof raw.version !== "number" || !isPlain(raw.values)) return NONE;
    return { version: raw.version, values: raw.values, at: typeof raw.at === "number" ? raw.at : 0 };
  }

  return {
    games: () => Object.entries(TUNABLE_GAMES).map(([id, g]) => ({ id, name: g.name, shape: plain(g.shape) })),
    get,
    /** Replaces a game's overrides. Resolves to what is wrong with them (nothing changes), or to what is now saved. */
    async set(game: string, values: unknown): Promise<{ problems: string[] } | { saved: Saved }> {
      const spec = TUNABLE_GAMES[game];
      if (!spec) return { problems: ["That game has nothing to tune."] };
      if (JSON.stringify(values ?? null).length > MAX_BYTES) return { problems: ["That is too much to keep."] };
      const problems = check(spec.shape, values);
      if (problems.length) return { problems };
      const saved: Saved = { version: (await get(game)).version + 1, values: values as Record<string, unknown>, at: now() };
      await sync.write("settings", "tunables", { [game]: saved });
      return { saved };
    },
    /** Back to the game's own numbers. The version still goes up, so anything made on the old ones can tell. */
    async reset(game: string): Promise<Saved | null> {
      if (!TUNABLE_GAMES[game]) return null;
      const saved: Saved = { version: (await get(game)).version + 1, values: {}, at: now() };
      await sync.write("settings", "tunables", { [game]: saved });
      return saved;
    },
    /** Answers GET /tunables/<game> (what the game reads when it starts); null for anything else. */
    async fetch(request: Request): Promise<Response | null> {
      const { pathname } = new URL(request.url);
      if (!pathname.startsWith(`${mount}/`)) return null;
      if (request.method !== "GET") return json({ error: "Not found" }, 404);
      const game = pathname.slice(mount.length + 1);
      if (!TUNABLE_GAMES[game]) return json({ error: "Not found" }, 404);
      const { version, values } = await get(game);
      return json({ version, values });
    },
  };
}

export type Tunables = ReturnType<typeof createTunables>;
