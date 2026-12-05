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
