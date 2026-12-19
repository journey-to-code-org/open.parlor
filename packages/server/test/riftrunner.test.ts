// Riftrunner's leaderboard: runs checked for being possible, each player's best per stage kept,
// solo and crew apart, and all five stages added up.
import { memoryLog } from "@zubra/sync/server";
import { afterEach, describe, expect, it } from "vitest";
import { createCardRoom } from "../src/app.js";
import { checkRiftRun, mostPoints } from "../src/riftrunner.js";

const BASE = "http://test";
let open: ReturnType<typeof createCardRoom>[] = [];
afterEach(() => {
  open.forEach((c) => c.close());
  open = [];
});

function setup() {
  const app = createCardRoom({ log: memoryLog({ keep: "latest" }), botDelay: 1, talk: false });
  open.push(app);
  /** A browser of its own: it keeps the player cookie the parlor gives it. */
  const browser = () => {
    let cookie = "";
    const call = async (path: string, body?: unknown) => {
      const r = (await app.fetch(new Request(BASE + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined })))!;
      const set = r.headers.get("set-cookie");
      if (set) cookie = set.split(";")[0]!;
      return { status: r.status, body: await r.json() };
    };
    return call;
  };
  return { browser };
}

const run = (more: Record<string, unknown> = {}) => ({ stage: "belt", name: "Mikey", score: 42_000, kills: 30, time: 110, ...more });

describe("Riftrunner's leaderboard", () => {
  it("turns away runs that couldn't have happened", () => {
    expect(checkRiftRun(run()).ok).toBe(true);
    expect(checkRiftRun(run({ stage: "moon" })).ok).toBe(false);
    expect(checkRiftRun(run({ time: 10 })).ok).toBe(false);
    expect(checkRiftRun(run({ score: mostPoints(110) + 1 })).ok).toBe(false);
    expect(checkRiftRun(run({ kills: 1000 })).ok).toBe(false);
    expect(checkRiftRun(run({ score: 1.5 })).ok).toBe(false);
    expect(checkRiftRun(run({ name: "" })).ok).toBe(false);
    expect(checkRiftRun(run({ name: "shithead" })).ok).toBe(false);
    expect(checkRiftRun(run({ crew: ["a", "b", "c", "d", "e"] })).ok).toBe(false);
  });

  it("keeps each player's best on each stage, best first", async () => {
    const { browser } = setup();
    const mikey = browser(), tommy = browser();
    expect((await mikey("/riftrunner/scores", run())).body).toMatchObject({ kept: true, place: 0 });
    expect((await tommy("/riftrunner/scores", run({ name: "Tommy", score: 50_000 }))).body).toMatchObject({ kept: true, place: 0 });
    const board = (await mikey("/riftrunner/scores?stage=belt")).body;
    expect(board.runs.map((r: { name: string }) => r.name)).toEqual(["Tommy", "Mikey"]);
    expect(board.place).toBe(1);
    expect(board.runs[1].me).toBe(true);
  });

  it("doesn't let a worse run replace a better one, or one player post over and over", async () => {
    const { browser } = setup();
    const mikey = browser();
    await mikey("/riftrunner/scores", run());
    expect((await mikey("/riftrunner/scores", run({ score: 1000 }))).status).toBe(429);
    const board = (await mikey("/riftrunner/scores?stage=belt")).body;
    expect(board.runs).toHaveLength(1);
    expect(board.runs[0].score).toBe(42_000);
  });

  it("keeps crews on a board of their own, and adds up all five stages", async () => {
    const { browser } = setup();
    const mikey = browser(), tommy = browser();
    await mikey("/riftrunner/scores", run({ crew: ["Mikey", "Tommy"], score: 70_000 }));
    await tommy("/riftrunner/scores", run({ name: "Tommy", stage: "canyon", score: 20_000 }));
    expect((await mikey("/riftrunner/scores?stage=belt")).body.runs).toHaveLength(0);
    const crew = (await mikey("/riftrunner/scores?stage=belt&crew=1")).body;
    expect(crew.runs[0]).toMatchObject({ name: "Mikey", crew: ["Mikey", "Tommy"], score: 70_000 });
    const all = (await tommy("/riftrunner/scores?stage=all")).body;
    expect(all.runs.map((r: { name: string; score: number }) => [r.name, r.score])).toEqual([["Tommy", 20_000]]);
  });
});
