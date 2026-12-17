// Cinderkeep's levels made in this parlor. The game comes with levels of its own; the host makes
// more in the admin panel's level editor, and the ones they publish are played after those.
//
//   cinder/<id>   server only: { name, level, published, at, gone }
//
//   GET /cinder/levels   { levels: [level, …] }: the published ones, oldest first, as the game reads them
//
// A level is rows of letters for its stone, where the hero starts, and a list of events (see
// packages/web/src/cinder/levels.ts, which checks every field again before playing one). Here it is
// only checked for being the right shape and a sensible size. Saving and removing go through the
// moderation endpoints, behind the admin token.

interface Sync {
  write(collection: string, key: string, fields: Record<string, unknown>): Promise<unknown>;
  documents(): Promise<{ all(collection: string, prefix?: string): Array<{ key: string } & Record<string, unknown>> }>;
}

export const MAX_LEVELS = 40, MAX_LEVEL_BYTES = 200_000, MAX_WIDTH = 320, MAX_HEIGHT = 160, MAX_EVENTS = 500;
const EVENT_TYPES = ["checkpoint", "sign", "pickup", "spikes", "platform", "saw", "ladder", "enemy", "ambush", "door", "boss", "exit", "torch"];
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
/** Ids the game's own levels have: a level made here can't take one. */
const TAKEN = ["keep", "well", "road", "draft"];

export interface LevelFile { id: string; name: string; rows: string[]; start: { col: number; row: number }; events: Record<string, unknown>[] }
export interface KeptLevel { id: string; name: string; published: boolean; at: number; level: LevelFile }

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const whole = (value: unknown, min: number, max: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

/** What is wrong with a level, in words for the host; or the level, with nothing in it but what a level has. */
export function checkLevel(id: string, raw: unknown): { problem: string } | { level: LevelFile } {
  if (!ID.test(id)) return { problem: "A level's id is lower-case letters, digits and dashes, forty at most." };
  if (TAKEN.includes(id) || /^more-\d+$/.test(id)) return { problem: `"${id}" is one of the game's own levels. Give yours another id.` };
  if (!raw || typeof raw !== "object") return { problem: "That isn't a level." };
  if (JSON.stringify(raw).length > MAX_LEVEL_BYTES) return { problem: "That level is too big to keep." };
  const f = raw as Record<string, unknown>;
  if (!Array.isArray(f.rows) || f.rows.length < 6 || f.rows.length > MAX_HEIGHT || !f.rows.every((row) => typeof row === "string" && row.length <= MAX_WIDTH)) return { problem: `A level is 6 to ${MAX_HEIGHT} rows of tiles, each at most ${MAX_WIDTH} wide.` };
  const rows = f.rows as string[], width = Math.max(...rows.map((row) => row.length));
  if (width < 12) return { problem: "A level is at least 12 tiles wide." };
  const start = f.start as { col?: unknown; row?: unknown } | undefined;
  if (!start || !whole(start.col, 0, width - 1) || !whole(start.row, 0, rows.length - 1)) return { problem: "The hero's start has to be inside the level." };
  if (rows[start.row]![start.col] === "#") return { problem: "The hero's start is inside stone." };
  const events = Array.isArray(f.events) ? f.events : [];
  if (events.length > MAX_EVENTS) return { problem: `A level holds ${MAX_EVENTS} events at most.` };
  if (!events.every((e): e is Record<string, unknown> => !!e && typeof e === "object" && !Array.isArray(e) && EVENT_TYPES.includes((e as { type?: unknown }).type as string))) return { problem: "One of the level's events is of a kind the game doesn't have." };
  if (!events.some((e) => e.type === "exit")) return { problem: "A level needs a way out." };
  const name = typeof f.name === "string" && f.name.trim() ? f.name.trim().slice(0, 60) : "A level";
  return { level: { id, name, rows: rows.map((row) => row.replace(/[^#]/g, " ").padEnd(width, " ")), start: { col: start.col, row: start.row }, events } };
}

export function createCinder(sync: Sync, { mount = "/cinder", now = () => Date.now() }: { mount?: string; now?: () => number } = {}) {
  async function all(): Promise<KeptLevel[]> {
    const docs = await sync.documents();
    return docs
      .all("cinder")
      .filter((d) => d.gone !== true && d.level && typeof d.level === "object")
      .map((d) => ({ id: d.key, name: String(d.name ?? "A level"), published: d.published === true, at: typeof d.at === "number" ? d.at : 0, level: d.level as LevelFile }))
      .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  }

  return {
    all,
    /** Keeps a level, new or changed. Resolves to what is wrong with it (nothing changes), or to what is now kept. */
    async set(id: string, raw: unknown, published: boolean): Promise<{ problem: string } | { kept: KeptLevel }> {
      const checked = checkLevel(id, raw);
      if ("problem" in checked) return checked;
      const before = await all(), was = before.find((l) => l.id === id);
      if (!was && before.length >= MAX_LEVELS) return { problem: `This parlor keeps ${MAX_LEVELS} levels at most. Remove one first.` };
      // A level keeps its place in the order when it is changed: `at` is when it was first made.
      const kept: KeptLevel = { id, name: checked.level.name, published, at: was?.at ?? now(), level: checked.level };
      await sync.write("cinder", id, { name: kept.name, level: kept.level, published, at: kept.at, gone: false });
      return { kept };
    },
    async remove(id: string): Promise<boolean> {
      if (!(await all()).some((l) => l.id === id)) return false;
      await sync.write("cinder", id, { gone: true, level: null, published: false });
      return true;
    },
    /** Answers GET /cinder/levels; null for anything else. */
    async fetch(request: Request): Promise<Response | null> {
      const { pathname } = new URL(request.url);
      if (pathname !== `${mount}/levels`) return null;
      if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "Not found" }, 404);
      return json({ levels: (await all()).filter((l) => l.published).map((l) => l.level) }, 200, { "cache-control": "no-cache" });
    },
  };
}

export type Cinder = ReturnType<typeof createCinder>;
