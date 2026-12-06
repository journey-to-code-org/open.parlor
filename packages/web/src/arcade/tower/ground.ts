// Tower of Ryan's Siege adds road the waves lay, and the square being laid now, to the view of the
// ground (`build.laid`, `build.works`, from @journey-to-code/games 0.1.48). Read through here so the
// screens build against the published games package before and after it has them.
import type { ArcadeView } from "@journey-to-code/games";

type Build = NonNullable<ArcadeView["build"]>;

/** Road the waves have laid, and the squares being laid now: none for any other game, or mode. */
export function siegeGround(build: Build): { laid: readonly number[]; works: readonly number[] } {
  const more = build as Build & { laid?: number[]; works?: number[] };
  return { laid: more.laid ?? [], works: more.works ?? [] };
}

type Named = { key: string; label: string; hint: string; tone: string };
/**
 * What Tower of Ryan's Wild and its ways of playing together add to the view (@journey-to-code/games
 * 0.1.51): every one may be missing, as it is from an older games package, and the table then shows
 * nothing of it.
 */
export type WildBuild = Omit<Build, "next"> & {
  next: (NonNullable<Build["next"]> & { weather?: Named }) | null;
  banks?: number[];
  livesBy?: number[];
  offer?: Named[];
  mutators?: Named[];
  weather?: Named;
  zones?: number[];
  lanes?: number[];
  raid?: number;
  secrets?: { seat: number; text: string; raid?: boolean }[];
};
/** A view's ground, read as Wild's (see WildBuild). */
export const wildBuild = (build: Build | undefined): WildBuild | undefined => build as WildBuild | undefined;
/** A thing's name over it (Wild's nemesis, games 0.1.51), if it has one. */
export const labelOf = (thing: ArcadeView["things"][number]): string | undefined => (thing as { label?: string }).label;
