// Shapestorm's feats: counted from what the screen is told, earned once, with the next one up.
import { beforeEach, describe, expect, it } from "vitest";
import { createStormTally, settleStormFeats, stormFeatsDone } from "../src/arcade/shapes/feats";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
});
const view = (level: number, score: number, mult: number, events: { kind: string; seat?: number; amount?: number }[] = []) =>
  ({ stage: `Level ${level}`, pilots: [{ seat: 0, playing: true, score, lives: 1, stats: [{ key: "mult", label: "×", value: mult }] }], events }) as never;

describe("Shapestorm feats", () => {
  it("counts a run for this screen's pilot and earns each feat once", () => {
    const tally = createStormTally(0);
    tally.see(view(3, 5000, 12, [{ kind: "power", seat: 0 }, { kind: "power", seat: 1 }]));
    tally.see(view(6, 1_200_000, 99, [{ kind: "boss-down", seat: 0 }, { kind: "gate", seat: 0, amount: 11 }]));
    const t = tally.tally();
    expect(t).toMatchObject({ level: 6, multBest: 99, bosses: 1, powers: 1, gateBest: 11, levelNoBomb: 6 });
    const first = settleStormFeats(t, { id: "standard" });
    expect(first.earned.map((f) => f.id)).toEqual(expect.arrayContaining(["level5", "mult99", "score1m", "boss1", "steady", "gate10"]));
    expect(first.earned.map((f) => f.id)).not.toContain("pacifist");
    expect(stormFeatsDone()).toHaveLength(first.earned.length);
    expect(settleStormFeats(t, { id: "standard" }).earned).toHaveLength(0);
  });

  it("stops counting steady hands at the first bomb", () => {
    const tally = createStormTally(0);
    tally.see(view(2, 0, 1, [{ kind: "bomb", seat: 0 }]));
    tally.see(view(7, 0, 1));
    expect(tally.tally().levelNoBomb).toBe(2);
    expect(settleStormFeats(tally.tally(), {}).next?.feat.id).toBeDefined();
  });
});
