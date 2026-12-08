// "🏆 Leaderboard" on a game's setup page: that game's own board on the parlor's leaderboard, with
// where you stand on it. Shown only where the parlor's server keeps one (standings.ts). Opening it
// is App's: it listens for "parlor:leaders".
import { useEffect, useState } from "react";
import { ordinal, toPass } from "./leaders";

interface Got {
  /** Who's just ahead of you, and what it'd take. */
  ahead: { name: string; need: number; unit: "points" | "wins" } | null;
  people: number;
  /** Your place on it, from 0; null when you're not on it. */
  place: number | null;
}

export function LeadersLink({ game }: { game: string }) {
  const [got, setGot] = useState<Got | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`leaders/game/${encodeURIComponent(game)}`, { credentials: "same-origin" })
      .then((r) => (r.ok && (r.headers.get("content-type") ?? "").includes("json") ? r.json() : null))
      .then((body: { kind?: string; people?: number; rows?: { place: number; won: number }[]; mine?: { place: number; won: number } | null; boards?: { people: number; runs: { name: string; score: number; place: number }[]; mine: { place: number; score: number } | null }[] } | null) => {
        if (!live || !body?.kind) return;
        // An arcade game: its busiest board, and your best place over all of them.
        const boards = body.boards ?? [];
        const people = body.people ?? boards[0]?.people ?? 0;
        const places = body.kind === "arcade" ? boards.flatMap((b) => (b.mine ? [b.mine.place] : [])) : body.mine ? [body.mine.place] : [];
        // Who's one place ahead on your best board, where they're in the hundred shown.
        let ahead: Got["ahead"] = null;
        if (body.kind === "table" && body.mine) {
          const a = (body.rows ?? []).find((r) => r.place === body.mine!.place - 1) as { name?: string; won: number } | undefined;
          if (a?.name) ahead = { name: a.name, need: Math.max(1, a.won - body.mine.won + 1), unit: "wins" };
        } else if (body.kind === "arcade") {
          const best = boards.filter((b) => b.mine).sort((x, y) => x.mine!.place - y.mine!.place)[0];
          const a = best?.runs.find((r) => r.place === best.mine!.place - 1);
          if (best?.mine && a) ahead = { name: a.name, need: a.score - best.mine.score + 1, unit: "points" };
        }
        setGot({ people, place: places.length ? Math.min(...places) : null, ahead });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [game]);
  if (!got) return null;
  const line = got.place !== null ? `You're ${ordinal(got.place + 1)} of ${got.people}${got.ahead ? `: ${toPass(got.ahead)}` : got.place === 0 ? ": top of the board" : ""}` : got.people ? `${got.people} ${got.people === 1 ? "person" : "people"} on it` : "Nobody on it yet: be the first";
  return (
    <p className="leaders-link">
      <button type="button" className="tool-link" onClick={() => dispatchEvent(new CustomEvent("parlor:leaders", { detail: game }))}>
        🏆 Leaderboard
      </button>{" "}
      <small>{line}</small>
    </p>
  );
}
