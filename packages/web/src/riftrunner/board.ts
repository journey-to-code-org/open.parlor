// Riftrunner's leaderboard, from the page: the parlor's board for each stage (the server's
// riftrunner.ts), and sending a finished run to it. Without a parlor to reach (offline, or a copy
// served without one) the page keeps only its own bests.

export interface BoardRun { name: string; score: number; kills: number; time: number; crew?: string[]; me: boolean; at: number }
export interface Board { stage: string; crew: boolean; runs: BoardRun[]; place: number; people: number }

const at = (path: string) => new URL(`${import.meta.env.BASE_URL}${path}`, location.origin).href;

/** One stage's board (or "all", every stage's solo bests added up); null if the parlor can't be reached. */
export async function fetchBoard(stage: string, crew: boolean): Promise<Board | null> {
  try {
    const r = await fetch(at(`riftrunner/scores?stage=${encodeURIComponent(stage)}&crew=${crew ? 1 : 0}`), { credentials: "same-origin" });
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return null;
    const body = (await r.json()) as Board;
    return Array.isArray(body.runs) ? body : null;
  } catch {
    return null;
  }
}

export type Sent = { kept: boolean; place: number; best: number } | { error: string } | null;

/** Send a stage flown to the end. Null when the parlor can't be reached; an error when it says no. */
export async function sendRun(run: { stage: string; name: string; score: number; kills: number; time: number; crew?: string[] }): Promise<Sent> {
  try {
    const r = await fetch(at("riftrunner/scores"), { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(run) });
    if (!(r.headers.get("content-type") ?? "").includes("json")) return null;
    const body = (await r.json()) as Record<string, unknown>;
    if (!r.ok) return { error: String(body.error ?? "The leaderboard wouldn't take that run.") };
    return { kept: body.kept === true, place: Number(body.place), best: Number(body.best) || 0 };
  } catch {
    return null;
  }
}
