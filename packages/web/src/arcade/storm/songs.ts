// Shitstorm's music, the recordings: Mikey's, re-encoded at 112 kbit/s. This module is only imported
// when the music is wanted, so the songs are a pack of their own for playing offline
// (offline/packs.json), kept only on devices that choose it.
import wave from "./music/one-more-wave.mp3";
import boss from "./music/system-synchron.mp3";
import kimi from "./music/kimi-to-game-no-naka-de.mp3";
import knuckles from "./music/knuckles-white.mp3";
import shuriken from "./music/shuriken-in-the-rain.mp3";
import twelve from "./music/twelve-levels-of-madness.mp3";
import orbit from "./music/velvet-orbit.mp3";

/** The songs, by name. Which plays when is the look's business (mode.ts): by itself, "One More Wave" over the canyon, "Velvet Orbit" over the town, "System Synchron" when it hits the fan. */
export const STORM_SONGS = { "one-more-wave": wave, "velvet-orbit": orbit, "system-synchron": boss, "knuckles-white": knuckles, "shuriken-in-the-rain": shuriken, "twelve-levels-of-madness": twelve, "kimi-to-game-no-naka-de": kimi } as const;
