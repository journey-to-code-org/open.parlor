// Riftrunner's leaderboard: the best score each player has made on each stage, flown alone or as a
// crew, and a board for all five stages together (the sum of a player's solo bests).
//
//   riftrunner/board/<stage>/<solo|crew>   { runs: [Run, …] }, best first, at most KEEP
//
//   GET  /riftrunner/scores?stage=<id|all>&crew=<0|1>   { stage, crew, runs: [top TOP], place }
//   POST /riftrunner/scores   { stage, name, score, kills, time, crew?: [names] }   { kept, place, best }
//
// Riftrunner's rules run in the page, not in @journey-to-code/games, so unlike the parlor's arcade
// boards (standings.ts) a run can't be played again here to prove it. What is sent is only checked
// for being possible: a known stage, a sensible time, and no more points than that time could earn.
// It stops mistakes and the casual, not someone determined to cheat.
import { newPlayerId, playerCookie, playerOf } from "@journey-to-code/rooms/server";
import { nameOk } from "./names.js";

interface Sync {
  write(collection: string, key: string, fields: Record<string, unknown>): Promise<unknown>;
  documents(): Promise<{ get(collection: string, key: string): Record<string, unknown> | undefined }>;
}

export const RIFT_STAGES = ["belt", "canyon", "peaks", "cinder", "dread"] as const;
/** No stage can be flown faster than this, even boosting all the way (each is 11–14 km, at up to 240 m/s). */
export const FASTEST = 45;
export const SLOWEST = 3600;
export const KEEP = 50, TOP = 20;
/** The most points a run of `seconds` could make, flown perfectly: generous on purpose. */
export const mostPoints = (seconds: number) => 40_000 + seconds * 2_800;

export interface RiftRun {
  player: string;
  name: string;
  score: number;
  kills: number;
  time: number;
  /** The crew's names, for a run flown together (the one who sent it first). */
  crew?: string[];
  at: number;
}

type Check = { ok: true; stage: string; name: string; score: number; kills: number; time: number; crew: string[] | null } | { ok: false; error: string };

/** What is wrong with a run sent in, in words; or the run, with nothing in it but what a run has. */
export function checkRiftRun(input: Record<string, unknown>, blocked: string[] = []): Check {
  const stage = String(input.stage ?? "");
  if (!(RIFT_STAGES as readonly string[]).includes(stage)) return { ok: false, error: "That isn't one of Riftrunner's stages." };
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 20) : "";
  if (!name || !nameOk(name, blocked)) return { ok: false, error: "That name can't go on the leaderboard." };
  const score = input.score, kills = input.kills, time = input.time;
  if (typeof score !== "number" || !Number.isInteger(score) || score < 0) return { ok: false, error: "A score is a whole number." };
  if (typeof kills !== "number" || !Number.isInteger(kills) || kills < 0) return { ok: false, error: "Kills are a whole number." };
  if (typeof time !== "number" || !Number.isFinite(time) || time < FASTEST || time > SLOWEST) return { ok: false, error: "That run took an impossible time." };
  if (score > mostPoints(time)) return { ok: false, error: "That's more points than a run that long can make." };
  if (kills > time * 3) return { ok: false, error: "That's more kills than a run that long can make." };
  let crew: string[] | null = null;
  if (Array.isArray(input.crew) && input.crew.length > 1) {
    if (input.crew.length > 4) return { ok: false, error: "A crew is four pilots at most." };
    // A crew-mate's name the parlor wouldn't show is shown as Pilot.
    crew = input.crew.map((n) => (typeof n === "string" && n.trim() && nameOk(n.trim(), blocked) ? n.trim().slice(0, 20) : "Pilot"));
    if (score > mostPoints(time) * crew.length) return { ok: false, error: "That's more points than a run that long can make." };
  }
  return { ok: true, stage, name, score, kills, time: Math.round(time * 10) / 10, crew };
}

export function createRiftrunner(sync: Sync, { blockedWords = [] as string[], now = Date.now } = {}) {
  const keyOf = (stage: string, crew: boolean) => `board/${stage}/${crew ? "crew" : "solo"}`;
  const runsOf = async (stage: string, crew: boolean): Promise<RiftRun[]> => {
    const doc = (await sync.documents()).get("riftrunner", keyOf(stage, crew));
    return Array.isArray(doc?.runs) ? (doc.runs as RiftRun[]) : [];
  };
  const order = (a: { score: number; at: number }, b: { score: number; at: number }) => b.score - a.score || a.at - b.at;
  /** Posts from one player are taken this often at most. */
  const lastFrom = new Map<string, number>();
  // One change at a time, so two runs sent together can't lose each other.
  let turn: Promise<unknown> = Promise.resolve();
  const inTurn = <T,>(job: () => Promise<T>): Promise<T> => {
    const next = turn.then(job, job);
    turn = next.catch(() => {});
    return next;
  };

  /** All five stages: each player's solo bests added up, those who have flown at least one. */
  async function overall(): Promise<RiftRun[]> {
    const sums = new Map<string, RiftRun>();
    for (const stage of RIFT_STAGES) {
      for (const r of await runsOf(stage, false)) {
        const s = sums.get(r.player) ?? { player: r.player, name: r.name, score: 0, kills: 0, time: 0, at: 0 };
        s.score += r.score; s.kills += r.kills; s.time += r.time; s.at = Math.max(s.at, r.at);
        if (r.at >= s.at) s.name = r.name;
        sums.set(r.player, s);
      }
    }
    return [...sums.values()].sort(order);
  }

  return {
    async fetch(request: Request): Promise<Response | null> {
      const url = new URL(request.url);
      if (url.pathname !== "/riftrunner/scores") return null;
      const known = playerOf(request);
      const me = known ?? (request.method === "POST" ? newPlayerId() : null);
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...(me && !known ? { "set-cookie": playerCookie(me, request) } : {}) } });
      const shown = (list: RiftRun[]) => ({
        runs: list.slice(0, TOP).map((r) => ({ name: r.name, score: r.score, kills: r.kills, time: r.time, crew: r.crew, at: r.at, me: r.player === me })),
        place: me ? list.findIndex((r) => r.player === me) : -1,
        people: list.length,
      });
      if (request.method === "GET") {
        const stage = url.searchParams.get("stage") ?? "all";
        const crew = url.searchParams.get("crew") === "1";
        if (stage === "all") return json({ stage, crew: false, ...shown(await overall()) });
        if (!(RIFT_STAGES as readonly string[]).includes(stage)) return json({ error: "That isn't one of Riftrunner's stages." }, 404);
        return json({ stage, crew, ...shown(await runsOf(stage, crew)) });
      }
      if (request.method !== "POST" || !me) return json({ error: "Not found" }, 404);
      const last = lastFrom.get(me) ?? -Infinity;
      if (now() - last < 15_000) return json({ error: "Slow down: one run at a time." }, 429);
      const input = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const checked = checkRiftRun(input, blockedWords);
      if (!checked.ok) return json({ error: checked.error }, 400);
      lastFrom.set(me, now());
      const crew = checked.crew !== null;
      const result = await inTurn(async () => {
        const runs = await runsOf(checked.stage, crew);
        const mine = runs.find((r) => r.player === me);
        if (mine && mine.score >= checked.score) {
          // Not a best, but the name played under now is the one shown.
          if (mine.name !== checked.name) await sync.write("riftrunner", keyOf(checked.stage, crew), { runs: runs.map((r) => (r === mine ? { ...r, name: checked.name } : r)), deleted: false });
          return { kept: false, best: mine.score, list: runs };
        }
        const run: RiftRun = { player: me, name: checked.name, score: checked.score, kills: checked.kills, time: checked.time, at: now(), ...(checked.crew ? { crew: checked.crew } : {}) };
        const next = [...runs.filter((r) => r !== mine), run].sort(order).slice(0, KEEP);
        await sync.write("riftrunner", keyOf(checked.stage, crew), { runs: next, deleted: false });
        return { kept: next.includes(run), best: checked.score, list: next };
      });
      return json({ kept: result.kept, best: result.best, place: result.list.findIndex((r) => r.player === me) });
    },
  };
}
