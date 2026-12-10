// Shapestorm's daily run, as this device keeps it: the best score each day it was played, for a
// streak of days and today's best (the streak counted the way Tower of Ryan's is).
import { dailyStreak } from "../tower/runs";

const DAYS_KEY = "arcade.shapestormDays";

/** The daily run, by day: the best score each day it was played. */
export function shapestormDays(): Record<string, number> {
  try {
    const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(DAYS_KEY);
    const days = saved ? (JSON.parse(saved) as unknown) : {};
    return days && typeof days === "object" ? (days as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** A daily run over: the day's best kept. Says whether it beat the day's best so far. */
export function recordShapestormDaily(day: string, score: number): boolean {
  const days = shapestormDays();
  const beat = score > (days[day] ?? -1);
  days[day] = Math.max(days[day] ?? 0, score);
  // Only the last few months are worth keeping.
  const keep = Object.keys(days).sort().slice(-120);
  try {
    localStorage.setItem(DAYS_KEY, JSON.stringify(Object.fromEntries(keep.map((d) => [d, days[d]!]))));
  } catch {
    // Kept for this game only, then.
  }
  return beat;
}

/** Days in a row the daily run has been played, up to today, and today's best. */
export const shapestormStreak = (today: string) => dailyStreak(today, shapestormDays());
