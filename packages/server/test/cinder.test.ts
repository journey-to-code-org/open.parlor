// Cinderkeep's levels made in the parlor: the host keeps them through the admin endpoints, and the
// game reads the published ones.
import { memoryLog } from "@zubra/sync/server";
import { afterEach, describe, expect, it } from "vitest";
import { createCardRoom } from "../src/app.js";
import { checkLevel } from "../src/cinder.js";

const BASE = "http://test";
const TOKEN = "let-grammi-in";
let open: ReturnType<typeof createCardRoom>[] = [];
afterEach(() => {
  open.forEach((c) => c.close());
  open = [];
});

function setup() {
  const app = createCardRoom({ log: memoryLog({ keep: "latest" }), botDelay: 1, talk: false, adminToken: TOKEN });
  open.push(app);
  const get = async (path: string) => {
    const r = (await app.fetch(new Request(BASE + path)))!;
    return { status: r.status, body: await r.json() };
  };
  const admin = async (path: string, body?: unknown, token = TOKEN) => {
    const r = (await app.fetch(new Request(`${BASE}/moderation${path}`, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined })))!;
    return { status: r.status, body: await r.json() };
  };
  return { get, admin };
}

const level = (more: Record<string, unknown> = {}) => ({
  name: "The Cellar",
  rows: [...Array.from({ length: 8 }, () => "#" + " ".repeat(18) + "#"), "#".repeat(20), "#".repeat(20)],
  start: { col: 3, row: 6 },
  events: [{ type: "checkpoint", col: 4, row: 8 }, { type: "enemy", kind: "wisp", col: 9, row: 5 }, { type: "exit", col: 16, row: 8 }],
  ...more,
});

describe("Cinderkeep's levels", () => {
  it("are none to begin with", async () => {
    const { get, admin } = setup();
    expect((await get("/cinder/levels")).body).toEqual({ levels: [] });
    expect((await admin("/cinder")).body).toEqual({ levels: [] });
  });

  it("are kept by the host, and played only once published", async () => {
    const { get, admin } = setup();
    const kept = await admin("/cinder/cellar", { level: level(), published: false });
    expect(kept.status).toBe(200);
    expect(kept.body).toMatchObject({ id: "cellar", name: "The Cellar", published: false });
    expect((await get("/cinder/levels")).body.levels).toEqual([]);
    expect((await admin("/cinder")).body.levels).toHaveLength(1);

    await admin("/cinder/cellar", { level: level({ name: "The Deep Cellar" }), published: true });
    const played = (await get("/cinder/levels")).body.levels;
    expect(played).toHaveLength(1);
    expect(played[0]).toMatchObject({ id: "cellar", name: "The Deep Cellar", start: { col: 3, row: 6 } });
    expect(played[0].events).toHaveLength(3);
  });

  it("keep the order they were made in, whichever is changed last", async () => {
    const { get, admin } = setup();
    await admin("/cinder/first", { level: level({ name: "First" }), published: true });
    await new Promise((r) => setTimeout(r, 5));
    await admin("/cinder/second", { level: level({ name: "Second" }), published: true });
    await admin("/cinder/first", { level: level({ name: "First again" }), published: true });
    expect((await get("/cinder/levels")).body.levels.map((l: { name: string }) => l.name)).toEqual(["First again", "Second"]);
  });

  it("can be removed", async () => {
    const { get, admin } = setup();
    await admin("/cinder/cellar", { level: level(), published: true });
    expect((await admin("/cinder/cellar/delete", {})).status).toBe(200);
    expect((await get("/cinder/levels")).body.levels).toEqual([]);
    expect((await admin("/cinder")).body.levels).toEqual([]);
    expect((await admin("/cinder/cellar/delete", {})).status).toBe(404);
  });

  it("need the admin token to keep", async () => {
    const { get, admin } = setup();
    expect((await admin("/cinder/cellar", { level: level(), published: true }, "a-guess")).status).toBe(401);
    expect((await get("/cinder/levels")).body.levels).toEqual([]);
  });

  it("are refused, with the reason, when they are not levels", async () => {
    const { admin } = setup();
    const refused = async (id: string, change: Record<string, unknown>) => { const r = await admin(`/cinder/${id}`, { level: level(change), published: true }); expect(r.status, JSON.stringify(change)).toBe(422); return r.body.error as string; };
    expect(await refused("cellar", { events: [{ type: "checkpoint", col: 4, row: 8 }] })).toMatch(/way out/);
    expect(await refused("cellar", { start: { col: 0, row: 6 } })).toMatch(/inside stone/);
    expect(await refused("cellar", { start: { col: 99, row: 6 } })).toMatch(/inside the level/);
    expect(await refused("cellar", { rows: ["###"] })).toMatch(/rows/);
    expect(await refused("cellar", { events: [{ type: "exit", col: 16, row: 8 }, { type: "dragon", col: 1, row: 1 }] })).toMatch(/kind/);
    expect(await refused("keep", {})).toMatch(/game's own/);
    expect(await refused("more-4", {})).toMatch(/game's own/);
  });

  it("are tidied as they are kept: stone and air only, every row as wide as the widest", () => {
    const checked = checkLevel("cellar", level({ rows: ["#..x      #  ", ...level().rows.slice(1)] }));
    expect("level" in checked && checked.level.rows[0]).toBe("#         #         ");
  });
});
