// Shitstorm's music: one song at a time, going round, faded from one to the next. It is under the
// table's sound switch like everything else. The recordings are fetched when first wanted
// (songs.ts); without them (offline, and the pack not kept) there is simply no music.
type Song = "canyon" | "town" | "boss";

const LEVEL = 0.38;
/** A moment of silence: playing it from a tap is what lets a phone play the songs later. */
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";

let audio: HTMLAudioElement | null = null;
let urls: Record<Song, string> | null = null;
let asked = false;
let woken = false;
let on = true;
let held = false;
let wanted: Song | null = null;
let playing: Song | null = null;
let fade: ReturnType<typeof setInterval> | null = null;
/** How much of its level the music is at: less for a moment, when something big is going off. */
let ducked = 1;
let unduck: ReturnType<typeof setTimeout> | null = null;

function fadeTo(level: number, then?: () => void) {
  if (fade) clearInterval(fade);
  const el = audio;
  if (!el) return;
  fade = setInterval(() => {
    const next = el.volume + Math.sign(level - el.volume) * 0.04;
    if (Math.abs(level - el.volume) <= 0.04) {
      el.volume = level;
      if (fade) clearInterval(fade);
      fade = null;
      then?.();
    } else el.volume = Math.max(0, Math.min(1, next));
  }, 40);
}

function apply() {
  const el = audio;
  if (!el || !woken) return;
  const want = on && !held ? wanted : null;
  if (want && !urls) {
    if (!asked) {
      asked = true;
      void import("./songs").then(
        (m) => ((urls = m.STORM_SONGS), apply()),
        () => (asked = false),
      );
    }
    return;
  }
  if (!want) {
    // Held or switched off: it stops where it is, and carries on from there.
    if (!el.paused) fadeTo(0, () => el.pause());
    if (!wanted) playing = null;
    return;
  }
  if (playing === want) {
    if (el.paused) void el.play().catch(() => undefined);
    fadeTo(LEVEL * ducked);
    return;
  }
  const change = () => {
    playing = want;
    el.src = urls![want];
    el.loop = true;
    el.volume = 0;
    void el.play().then(() => fadeTo(LEVEL * ducked), () => (playing = null));
  };
  if (playing && !el.paused) fadeTo(0, change);
  else change();
}

/** Call from a tap or a key press, with the table's sound setting: browsers only start audio then. */
export function wakeStormMusic(sound: boolean) {
  on = sound;
  if (woken || typeof Audio === "undefined") return apply();
  try {
    audio ??= new Audio();
    audio.preload = "auto";
    audio.src = SILENCE;
    void audio.play().then(
      () => ((woken = true), apply()),
      () => undefined,
    );
  } catch {
    audio = null;
  }
}
/** Which song should be going, or none. Cheap to call every frame. */
export function stormMusic(song: Song | null) {
  if (song === wanted) return;
  wanted = song;
  apply();
}
/** The game is paused, or carried on. */
export function holdStormMusic(hold: boolean) {
  if (hold === held) return;
  held = hold;
  apply();
}
export function setStormMusicOn(sound: boolean) {
  if (sound === on) return;
  on = sound;
  apply();
}

/** Turn the music down to `to` of its level for `seconds`, and let it come back: a flush, the fan going. */
export function duckStormMusic(to: number, seconds: number) {
  ducked = to;
  if (unduck) clearTimeout(unduck);
  unduck = setTimeout(() => {
    ducked = 1;
    unduck = null;
    if (audio && !audio.paused && playing && on && !held) fadeTo(LEVEL);
  }, seconds * 1000);
  if (audio && !audio.paused && playing && on && !held) fadeTo(LEVEL * ducked);
}
