// "🏆 Leaderboard" on a game's setup page: that game's own board on the parlor's leaderboard, with
// where you stand on it. Shown only where the parlor's server keeps one (standings.ts). Opening it
// is App's: it listens for "parlor:leaders".
import { useEffect, useState } from "react";

interface Got {
  people: number;
  /** Your place on it, from 0; null when you're not on it. */
  place: number | null;
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

export function LeadersLink({ game }: { game: string }) {
  const [got, setGot] = useState<Got | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`leaders/game/${encodeURIComponent(game)}`, { credentials: "same-origin" })
      .then((r) => (r.ok && (r.headers.get("content-type") ?? "").includes("json") ? r.json() : null))
      .then((body: { kind?: string; people?: number; mine?: { place: number } | null; boards?: { people: number; mine: { place: number } | null }[] } | null) => {
        if (!live || !body?.kind) return;
        // An arcade game: its busiest board, and your best place over all of them.
        const boards = body.boards ?? [];
        const people = body.people ?? boards[0]?.people ?? 0;
        const places = body.kind === "arcade" ? boards.flatMap((b) => (b.mine ? [b.mine.place] : [])) : body.mine ? [body.mine.place] : [];
        setGot({ people, place: places.length ? Math.min(...places) : null });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [game]);
  if (!got) return null;
  const line = got.place !== null ? `You're ${ordinal(got.place + 1)} of ${got.people}` : got.people ? `${got.people} ${got.people === 1 ? "person" : "people"} on it` : "Nobody on it yet: be the first";
  return (
    <p className="leaders-link">
      <button type="button" className="tool-link" onClick={() => dispatchEvent(new CustomEvent("parlor:leaders", { detail: game }))}>
        🏆 Leaderboard
      </button>{" "}
      <small>{line}</small>
    </p>
  );
}
