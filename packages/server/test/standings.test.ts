// The parlor's leaderboard: everyone, at whichever game. Tables count as they finish; arcade runs
// are played again before they're kept; one standing across the lot, in parlor points.
import { memoryLog } from "@zubra/sync/server";
import { arcadeGame, recorder } from "@journey-to-code/games";
import { afterEach, describe, expect, it } from "vitest";
import { createCardRoom } from "../src/app.js";
import { createStandings, finishOf, passedBy, POINTS, weekEnds, weekOf } from "../src/standings.js";

const BASE = "http://test";
let open: ReturnType<typeof createCardRoom>[] = [];
afterEach(() => {
  open.forEach((c) => c.close());
  open = [];
});

function phone(app: ReturnType<typeof createCardRoom>) {
  let cookie = "";
  return async (path: string, body?: unknown) => {
    const response = (await app.fetch(new Request(BASE + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined })))!;
    const set = response.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0]!;
    return { status: response.status, body: await response.json() };
  };
}

/** A whole game of Tower of Ryan played badly by the computer, written down. */
function run(seed: number) {
  const game = arcadeGame("bulwark")!;
  const rules = game.presets[0]!;
  const state = game.newGame(rules, 1, seed);
  const rec = recorder(game, 1);
  let r = seed;
  const rand = () => ((r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  for (let i = 0; i < game.rate * 60 * 40 && !game.view(state).over; i++) game.step(state, rec.tick([game.bot(state, 0, { skill: 0, sloppy: 0.5 }, rand)]));
  return { game: "bulwark", rules, seats: 1, seed, log: rec.log, score: game.summary(state).score };
}

describe("the parlor's leaderboard", () => {
  it("reads how every kind of table finished", () => {
    expect(finishOf({ phase: "finished", winner: 1, scores: [] }, 4)).toEqual({ won: [false, true, false, true], places: [1, 0, 1, 0] });
    expect(finishOf({ game: "palace", phase: "finished", finished: [2, 0], loser: 1 }, 3)).toEqual({ places: [1, 2, 0], won: [false, false, true] });
    expect(finishOf({ over: true, order: [1, 0, 2], winners: [1], teams: false }, 3)).toEqual({ places: [1, 0, 2], won: [false, true, false] });
    expect(finishOf({ over: true, order: [0, 2, 1, 3], winners: [0, 2], teams: true }, 4)!.places).toEqual([0, 1, 0, 1]);
    expect(finishOf({ over: true, score: 3, rules: "x" }, 1)).toBeNull();
  });

  it("counts people at tables (not bots), and puts tables and arcade runs in one standing", async () => {
    const docs = new Map<string, Record<string, unknown>>();
    const sync = { write: async (c: string, k: string, f: Record<string, unknown>) => void docs.set(`${c}/${k}`, f), documents: async () => ({ get: (c: string, k: string) => docs.get(`${c}/${k}`) }) };
    const s = createStandings(sync, { now: () => 1000 });
    await s.tableFinished("hearts", { over: true, order: [1, 0, 2, 3], winners: [1], teams: false }, ["ann", "bo", null, "cy"], ["Ann", "Bo", "Bot", "Cy"]);
    await s.tableFinished("spades", { phase: "finished", winner: 0 }, ["ann", null, "cy", null], ["Ann", "B1", "Cy", "B2"]);
    const people = docs.get("standings/people")!.people as Record<string, { tables: Record<string, { played: number; won: number; beat: number }> }>;
    expect(people.ann!.tables.hearts).toEqual({ played: 1, won: 0, beat: 1 });
    expect(people.bo!.tables.hearts).toEqual({ played: 1, won: 1, beat: 2 });
    expect(people.ann!.tables.spades).toEqual({ played: 1, won: 1, beat: 0 });
    expect(Object.keys(people).sort()).toEqual(["ann", "bo", "cy"]);
    // A name a public table wouldn't show isn't counted.
    await s.tableFinished("hearts", { over: true, order: [0, 1], winners: [0], teams: false }, ["zz", "ann"], ["shithead", "Ann"]);
    expect("zz" in (docs.get("standings/people")!.people as object)).toBe(false);
    expect(POINTS.win).toBe(3);
    // Each game's own board, places and all.
    const hearts = (await s.fetch(new Request("http://parlor.test/leaders/game/hearts")))!;
    const body = (await hearts.json()) as { kind: string; people: number; rows: { place: number; name: string; won: number }[] };
    expect(body.kind).toBe("table");
    expect(body.rows.map((r) => [r.place, r.name])).toEqual([[0, "Bo"], [1, "Ann"], [2, "Cy"]]);
    // This week's board starts again on Monday: last week's tables aren't on it.
    let clock = Date.UTC(2026, 11, 1);
    const weekly = createStandings(sync, { now: () => clock });
    await weekly.tableFinished("spades", { phase: "finished", winner: 0 }, ["ann", null, "cy", null], ["Ann", "B1", "Cy", "B2"]);
    clock = Date.UTC(2026, 11, 8);
    const thisWeek = (await (await weekly.fetch(new Request("http://parlor.test/leaders/game/spades?week=1")))!.json()) as { kind: string };
    expect(thisWeek.kind).toBe("empty");
    expect(new Date(weekEnds(weekOf(clock))).toISOString()).toBe("2026-12-14T00:00:00.000Z");
  });

  it("keeps last week in the hall of fame, crowns its winners, and tells whoever's passed", async () => {
    expect(passedBy(["a", "b"], ["b", "a"], "b")).toBe("a");
    expect(passedBy(["a", "b"], ["a", "b"], "b")).toBeNull();
    // Nobody is passed by someone they were never ahead of.
    expect(passedBy([], ["b", "a"], "b")).toBeNull();
    const docs = new Map<string, Record<string, unknown>>();
    const sync = { write: async (c: string, k: string, f: Record<string, unknown>) => void docs.set(`${c}/${k}`, f), documents: async () => ({ get: (c: string, k: string) => docs.get(`${c}/${k}`) }) };
    let clock = Date.UTC(2026, 11, 1);
    const told: { player: string; title: string }[] = [];
    const s = createStandings(sync, { now: () => clock, notify: async (player, n) => void told.push({ player, title: n.title }) });
    await s.tableFinished("hearts", { over: true, order: [0, 1], winners: [0], teams: false }, ["ann", "bo"], ["Ann", "Bo"]);
    await s.tableFinished("hearts", { over: true, order: [1, 0], winners: [1], teams: false }, ["ann", "bo"], ["Ann", "Bo"]);
    await s.tableFinished("hearts", { over: true, order: [1, 0], winners: [1], teams: false }, ["ann", "bo"], ["Ann", "Bo"]);
    await new Promise((r) => setTimeout(r, 20));
    expect(told).toEqual([{ player: "ann", title: "🏆 Bo passed you at Hearts" }]);
    clock = Date.UTC(2026, 11, 8);
    const all = (await (await s.fetch(new Request("http://parlor.test/leaders")))!.json()) as { hall: { overall: { name: string }[] }[]; overall: { name: string; crown: boolean }[] };
    expect(all.hall[0]!.overall.map((r) => r.name)).toEqual(["Bo", "Ann"]);
    expect(all.overall.find((r) => r.name === "Bo")!.crown).toBe(true);
    expect(JSON.stringify(all)).not.toContain('"player"');
  });

  it("keeps an arcade run only once it's played again here, and ranks everyone together", async () => {
    const app = createCardRoom({ log: memoryLog({ keep: "latest" }), botDelay: 5 });
    open.push(app);
    const bo = phone(app);
    const ann = phone(app);
    const r = run(5);
    expect((await bo("/leaders/runs", { ...r, score: r.score + 1, name: "Bo" })).status).toBe(400);
    expect((await bo("/leaders/runs", { ...r, name: "" })).status).toBe(400);
    const kept = await bo("/leaders/runs", { ...r, name: "Bo" });
    expect(kept.status).toBe(200);
    expect(kept.body).toMatchObject({ kept: true, place: 0 });
    // The same score again is not kept twice.
    expect((await bo("/leaders/runs", { ...r, name: "Bo" })).body.kept).toBe(false);
    const seen = (await ann("/leaders")).body;
    expect(seen.overall[0]).toMatchObject({ name: "Bo", points: POINTS.arcade(0), me: false });
    expect(seen.arcade[0]).toMatchObject({ game: "bulwark" });
    expect(seen.arcade[0].boards[0].runs[0]).toMatchObject({ name: "Bo", score: r.score });
    expect((await bo("/leaders")).body.overall[0].me).toBe(true);
    // The game's own board: every rule set, with where the asker stands on each.
    const board = (await bo("/leaders/game/bulwark")).body;
    expect(board).toMatchObject({ game: "bulwark", kind: "arcade" });
    expect(board.boards[0]).toMatchObject({ people: 1, mine: { name: "Bo", place: 0, me: true } });
    expect((await ann("/leaders/game/spades")).body.kind).toBe("empty");
    // A link to race Bo's run: the same seed and rules, and the score to beat.
    const raced = (await ann(`/leaders/run/bulwark/${kept.body.id}`)).body;
    expect(raced).toMatchObject({ name: "Bo", score: r.score, seed: r.seed, seats: r.seats });
    expect((await ann("/leaders/run/bulwark/nope")).status).toBe(404);
    // Where Bo stands, everywhere: top of the board, nobody ahead.
    expect((await bo("/leaders/me")).body.places).toContainEqual(expect.objectContaining({ key: "overall", place: 0, ahead: null }));
    // Taking yourself off it, and back.
    await bo("/leaders/hide", { hidden: true });
    expect((await ann("/leaders")).body.overall).toEqual([]);
    await bo("/leaders/hide", { hidden: false });
    expect((await ann("/leaders")).body.overall).toHaveLength(1);
  }, 60_000);
});

describe("keeping arcade runs", () => {
  const run = (board: string, score: number, day?: string) => ({ player: `p${board}${score}`, name: "x", score, board, rules: day ? { day } : {}, seats: 1, seed: 1, stage: "", at: 0 });
  it("keeps every board's best few however full, and lets old daily boards go", async () => {
    const { keepRuns } = await import("../src/standings.js");
    const big = Array.from({ length: 450 }, (_, i) => run("big", 1_000_000 + i));
    const today = run("daily-today", 5, "2026-12-10");
    const old = run("daily-old", 9_999_999, "2026-11-01");
    const kept = keepRuns([...big, today, old], Date.UTC(2026, 11, 10));
    expect(kept).toContain(today);
    expect(kept).not.toContain(old);
    expect(kept.length).toBe(400);
    expect(kept[0]!.score).toBe(1_000_449);
  });
});
