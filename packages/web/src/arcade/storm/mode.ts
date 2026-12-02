// Shitstorm's one mode of the house's own, as the host set it in the admin app's Tuning page
// (packages/server/src/tunables.ts has what may be set, and checks it). Two halves:
//
//   the game's   which foes come and how hard it all is. It rides in the rules as `tuning`, which
//                the game checks again for itself (open.games' SkyfireTuning), so every screen at a
//                table and the server that checks a posted score play the same game.
//   the look     where it is flown, what a bullet is, which song and which sound. That is the
//                parlor's alone, and applies while the rules being played are this mode's.
//
// What can be picked for a picture, a song or a sound is what the parlor already has (the lists in
// LOOK_CHOICES). A file of the host's own would be one more name on those lists, with somewhere to
// fetch it from: nothing else here would change.
import { STORM_SOUNDS, type StormSound } from "./assets";
import file from "./mode.json";
import { STORM_PLACES, type StormPlace } from "./place";

/** The id the mode's rules go by: not one of the game's own, and not "custom" (which the setup page uses for rules changed by hand). */
export const HOUSE_MODE = "house-mode";

export const STORM_SONG_IDS = ["one-more-wave", "velvet-orbit", "system-synchron", "knuckles-white", "shuriken-in-the-rain", "twelve-levels-of-madness", "kimi-to-game-no-naka-de"] as const;
export type StormSongId = (typeof STORM_SONG_IDS)[number];
/**
 * The song of each place in the game's own modes: six songs over twelve stages, so each is heard
 * twice on the way round. "Twelve Levels of Madness" is the sixth stage's (Mikey's ask: far enough in
 * to be earned, near enough that somebody who plays often gets there), and the twelfth's.
 */
export const STAGE_SONG: Record<StormPlace, StormSongId> = {
  gridlock: "one-more-wave",
  sewage: "velvet-orbit",
  dumpster: "knuckles-white",
  server: "shuriken-in-the-rain",
  apocalypse: "kimi-to-game-no-naka-de",
  airport: "twelve-levels-of-madness",
  crash: "one-more-wave",
  suburbia: "velvet-orbit",
  fryer: "knuckles-white",
  redtape: "shuriken-in-the-rain",
  casino: "kimi-to-game-no-naka-de",
  town: "twelve-levels-of-madness",
  canyon: "one-more-wave",
};
/** The moments a sound can be chosen for. */
export const SOUND_ROLES = ["shot", "kill", "bigKill", "flush", "hit", "pickup", "boss"] as const;
export type SoundRole = (typeof SOUND_ROLES)[number];

export interface StormLook {
  /** Flown through the twelve stages in turn ("both", from when there were two places), or over one place all the way through. */
  place: "both" | StormPlace;
  bullets: "droppings" | "orbs";
  /** The song for each moment; null for none. The stages take the first two by turns: "canyon" on the first, third and fifth, "town" on the second and fourth. */
  songs: Record<"canyon" | "town" | "boss", StormSongId | null>;
  /** A recording for a moment, where the host chose one that isn't the game's own. */
  sounds: Partial<Record<SoundRole, StormSound>>;
}
export const OWN_LOOK: StormLook = { place: "both", bullets: "droppings", songs: { canyon: "one-more-wave", town: "velvet-orbit", boss: "system-synchron" }, sounds: {} };

export interface StormMode {
  /** The rules to play it by, as they go on the setup page's list (the game makes them its own with `normalize`). */
  rules: { id: string; name: string; lives: number; bombs: number; bulletSpeed: number; extends: boolean; tuning?: Record<string, unknown> };
  look: StormLook;
}

const plain = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const whole = (value: unknown, fallback: number, min: number, max: number) => Math.min(max, Math.max(min, typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback));
const picked = <T extends string>(value: unknown, of: readonly T[], fallback: T): T => (of.includes(value as T) ? (value as T) : fallback);
/** A number the host set, or nothing: only what was changed is handed to the game. */
const set = (out: Record<string, unknown>, key: string, value: unknown) => {
  if (typeof value === "number" && Number.isFinite(value)) out[key] = Math.round(value);
};

/** The mode as saved (the file shipped with the game, with what the host saved laid over it), or null when there is none to offer. */
export function readStormMode(over: unknown): StormMode | null {
  const saved = { ...plain(file), ...plain(over) };
  if (!Object.keys(saved).length || saved.offered === "no") return null;
  const player = plain(saved.player);
  const waves = plain(saved.waves);
  const boss = plain(saved.boss);
  const look = plain(saved.look);
  const songs = plain(look.songs);
  const sounds = plain(look.sounds);

  const tuning: Record<string, unknown> = {};
  set(tuning, "waveSize", waves.size);
  set(tuning, "toughness", waves.toughness);
  set(tuning, "fireRate", waves.fireRate);
  set(tuning, "ramp", waves.ramp);
  set(tuning, "hazards", waves.hazards);
  set(tuning, "bossEvery", boss.every);
  set(tuning, "bossHealth", boss.health);
  set(tuning, "bossStays", boss.stays);
  set(tuning, "power", player.power);
  set(tuning, "firstExtend", player.firstExtend);
  const foes: Record<string, Record<string, unknown>> = {};
  for (const [kind, value] of Object.entries(plain(saved.foes))) {
    const one = plain(value);
    const kept: Record<string, unknown> = {};
    if (one.comes === "no") kept.on = false;
    set(kept, "from", one.from);
    set(kept, "often", one.often);
    if (Object.keys(kept).length) foes[kind] = kept;
  }
  if (Object.keys(foes).length) tuning.foes = foes;

  const name = typeof saved.name === "string" && saved.name.trim() ? saved.name.trim().slice(0, 24) : "House mode";
  const song = (value: unknown, own: StormSongId): StormSongId | null => (value === "none" ? null : picked(value, STORM_SONG_IDS, own));
  const chosen: StormLook["sounds"] = {};
  for (const role of SOUND_ROLES) if (typeof sounds[role] === "string" && sounds[role] in STORM_SOUNDS) chosen[role] = sounds[role] as StormSound;
  return {
    rules: {
      id: HOUSE_MODE,
      name,
      lives: whole(player.ships, 3, 1, 9),
      bombs: whole(player.flushes, 3, 0, 6),
      bulletSpeed: whole(player.bulletSpeed, 100, 60, 150),
      extends: player.extraShips !== "no",
      ...(Object.keys(tuning).length ? { tuning } : {}),
    },
    look: {
      place: picked(look.place, ["both", ...STORM_PLACES] as const, "both"),
      bullets: picked(look.bullets, ["droppings", "orbs"] as const, "droppings"),
      songs: { canyon: song(songs.canyon, "one-more-wave"), town: song(songs.town, "velvet-orbit"), boss: song(songs.boss, "system-synchron") },
      sounds: chosen,
    },
  };
}

const KEPT = "cardroom:skyfire:house-mode";
let current: StormMode | null = readStormMode(undefined);
let loading: Promise<StormMode | null> | null = null;

/** The mode to offer right now: what the server last said, or what this device last heard it say. */
export const stormMode = (): StormMode | null => current;

/**
 * Ask the server what the host saved. What it says is kept on this device, so the mode is still on
 * the list (and still looks right) with no network; a server that can't be reached changes nothing.
 */
export function loadStormMode(): Promise<StormMode | null> {
  if (typeof fetch !== "function") return Promise.resolve(current);
  if (!loading) {
    try {
      const kept = localStorage.getItem(KEPT);
      if (kept) current = readStormMode(JSON.parse(kept));
    } catch {
      // Nothing kept, or it can't be read: the game's own.
    }
    loading = fetch("/tunables/skyfire", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((body: { values?: unknown }) => {
        current = readStormMode(body?.values);
        try {
          localStorage.setItem(KEPT, JSON.stringify(body?.values ?? {}));
        } catch {
          // No room to keep it: it is asked for again next time.
        }
        return current;
      })
      .catch(() => current);
  }
  return loading;
}

// The look in force: the mode's while its rules are the ones being played, and the game's own otherwise.
let look: StormLook = OWN_LOOK;
export const stormLook = (): StormLook => look;
/**
 * The song for this moment of a game: the boss's while it is there, and otherwise the place's. In the
 * game's own modes each stage has its song (STAGE_SONG); the house's mode has the two it chose, by turns.
 */
export function stormSongNow(moment: "canyon" | "town" | "boss" | null, place: StormPlace): StormSongId | null {
  if (!moment) return null;
  if (moment === "boss") return look.songs.boss;
  return look === OWN_LOOK ? STAGE_SONG[place] : look.songs[moment];
}
/** Say which rules are being played: call it when a game of Shitstorm starts. */
export function playingStormRules(rules: { id?: unknown } | null | undefined) {
  look = rules?.id === HOUSE_MODE && current ? current.look : OWN_LOOK;
}
