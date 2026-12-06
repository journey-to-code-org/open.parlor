// Tower of Ryan's daily run and ascension, as this device keeps them: today's date (the player's own
// calendar), and the highest level of ascension cleared here, so the next one up can be offered.
const KEY = "arcade.towerAscension";

/** Today, as the daily run names a day: "2026-12-06", by this device's calendar. */
export function today(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** The highest level of ascension cleared on this device (-1: not even level 0 yet). */
export function ascensionCleared(): number {
  try {
    const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    const n = saved === null ? -1 : Number(saved);
    return Number.isInteger(n) && n >= -1 ? n : -1;
  } catch {
    return -1;
  }
}

/** A level cleared (wave 30 reached at it): remembered, if it is higher than any before. */
export function clearAscension(level: number) {
  if (!Number.isInteger(level) || level <= ascensionCleared()) return;
  try {
    localStorage.setItem(KEY, String(level));
  } catch {
    /* no storage: nothing is remembered */
  }
}

/** The levels open to play: everything up to one past the highest cleared (level 0 is always open, and so is 1 once 0 is cleared). */
export const ascensionOpen = (cleared = ascensionCleared()) => Math.max(0, cleared + 1);

/**
 * The daily run's rules for a day, as the game's own `bulwarkDaily` gives them (games 0.1.51): written
 * here so the parlor builds against an older games package too, which simply plays them as Standard.
 */
export const dailyRules = (day: string) => ({ id: "daily", name: `Daily ${day}`, lives: 20, gold: 300, toughness: 100, interest: true, mode: "wild", ascension: 0, crew: "together", day });
