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
/**
 * A thing in the shop as games 0.1.52 has it: `road`, it may go on the road (walls, spikes) even
 * where nothing else may; `locked`, it isn't in this game, and why.
 */
export type ShopItem = Build["shop"][number] & { road?: boolean; locked?: string };
export type WildBuild = Omit<Build, "next" | "shop"> & {
  shop: ShopItem[];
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
  /** Powers (games 0.1.52): a meteor on a hex, a blizzard over the field; `wait`, ticks each seat has to wait. */
  powers?: { key: string; label: string; hint: string; cost: number; tone: string; aimed: boolean; wait: number[] }[];
  /** Wild's perfect streak (games 0.1.53). */
  streak?: number;
  /** Wild's contract on this wave (games 0.1.52). */
  contract?: { key: string; label: string; hint: string; reward: number; broken: boolean; inTicks?: number };
};
/** What is picked to be aimed: a power waiting for its hex ("power:meteor"), or undefined. */
export const aimedPower = (pick: string | null | undefined): string | undefined => (pick?.startsWith("power:") ? pick.slice(6) : undefined);
/** A thing's stripes (Wild's veteran towers, games 0.1.52). */
export const rankOf = (thing: object): number => (thing as { rank?: number }).rank ?? 0;
/** A view's ground, read as Wild's (see WildBuild). */
export const wildBuild = (build: Build | undefined): WildBuild | undefined => build as WildBuild | undefined;
/** A thing's name over it (Wild's nemesis, games 0.1.51), if it has one. */
export const labelOf = (thing: ArcadeView["things"][number]): string | undefined => (thing as { label?: string }).label;

/**
 * Where on the road the thing being placed may go: "never" (a tower that shoots: only where the
 * game opens the road, Siege and Wild), "also" (a wall, Siege and Wild only: off the road or on it) or "only"
 * (spikes: on the road and nowhere else).
 */
export type RoadPlacing = "never" | "also" | "only";
/** How a thing in the shop goes on the road (see RoadPlacing). */
export const roadPlacing = (item: ShopItem | undefined): RoadPlacing => (!item?.road ? "never" : item.key === "trap" ? "only" : "also");

/**
 * Where something may be built now (Tower of Ryan on hexes): `free`, the hexes off the road with
 * nothing on them; `road`, where road may be built on too (Siege and Wild, whose `closed` is empty),
 * the road and laid road with nothing on it. The game still says no where it would close a way.
 */
export function buildableOf(build: Build, grid: { cellAt(x: number, y: number): number }, onRoad: RoadPlacing = "never"): { free: number[]; road: number[] } {
  const road = new Set<number>();
  for (const r of build.roads ?? [build.road]) for (const [x, y] of r) {
    const c = grid.cellAt(x, y);
    if (c >= 0) road.add(c);
  }
  const laid = new Set(siegeGround(build).laid);
  const closed = new Set(build.closed);
  const taken = new Set(build.built.map((b) => b.row * build.cols + b.col));
  const free: number[] = [];
  const roadFree: number[] = [];
  const placing = onRoad;
  for (let c = 0; c < build.cols * build.rows; c++) {
    // Classic's road is closed to towers, but not to walls and spikes.
    if (taken.has(c) || (closed.has(c) && placing === "never")) continue;
    if (road.has(c) || laid.has(c)) {
      if (build.closed.length === 0 || placing !== "never") roadFree.push(c);
    } else if (placing !== "only") free.push(c);
  }
  return { free, road: roadFree };
}
