// Benny's songs, the recordings: Mikey's (made with Suno), re-encoded at 128 kbit/s and evened out in
// loudness with the theme song. This module is only imported when one is wanted, so the songs are a
// pack of their own for playing offline (offline/packs.json), kept only on devices that choose it.
import abc1 from "./abc-song-1.mp3";
import abc2 from "./abc-song-2.mp3";
import runs from "./benny-boo-runs-the-show.mp3";
import colors1 from "./colors-1.mp3";
import colors2 from "./colors-2.mp3";
import zoo from "./rock-the-zoo.mp3";
import soda from "./soda-bottle-cowboy.mp3";
import whirlwind from "./whirlwind-in-overalls.mp3";
import joyride from "./joyride.mp3";
import colorsCover from "./covers/colors.jpg";
import colorsLoop from "./covers/colors.mp4";
import joyrideCover from "./covers/joyride.jpg";
import joyrideLoop from "./covers/joyride.mp4";
import zooCover from "./covers/zoo.jpg";

export const SONG_URLS: Record<string, string> = {
  "abc-1": abc1,
  "abc-2": abc2,
  runs,
  "colors-1": colors1,
  "colors-2": colors2,
  zoo,
  soda,
  whirlwind,
  joyride,
};

/**
 * The songs' covers (Mikey's): a picture, and for some a short muted loop of it moving. Colors' is
 * cropped below its title, which borrowed a band's logo.
 */
export const SONG_COVERS: Record<string, { picture: string; loop?: string }> = {
  zoo: { picture: zooCover },
  "colors-1": { picture: colorsCover, loop: colorsLoop },
  "colors-2": { picture: colorsCover, loop: colorsLoop },
  joyride: { picture: joyrideCover, loop: joyrideLoop },
};
