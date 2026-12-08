// "Play again with the same people", at the end of a family table: a new table the same as this one
// (the game, its rules, its seats, its settings), and everyone still here told where it is, to join
// with a tap. The server keeps which table comes next (server/src/rematch.ts).
import { useEffect, useState } from "react";
import { createRoom } from "@journey-to-code/rooms/client";

type Next = { to: string; by: string };

export function Rematch({ id, seated, settings, onOpen }: { id: string; /** Whether this device sat at the table (only they can start the next). */ seated: boolean; settings: unknown; onOpen: (id: string) => void }) {
  const [next, setNext] = useState<Next | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Asked now and then while the table stays open at its end: someone else may start the next one.
  useEffect(() => {
    let live = true;
    const ask = () =>
      fetch(`rematch/${encodeURIComponent(id)}`, { credentials: "same-origin" })
        .then((r) => (r.ok ? (r.json() as Promise<{ next: Next | null }>) : null))
        .then((body) => live && body?.next && setNext(body.next))
        .catch(() => {});
    void ask();
    const timer = setInterval(ask, 4000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [id]);

  const start = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const asked = (await (await fetch(`rematch/${encodeURIComponent(id)}`, { credentials: "same-origin" })).json()) as { options: unknown; next: Next | null };
      if (asked.next) return onOpen(asked.next.to);
      if (!asked.options) throw new Error("This table's rules can't be found.");
      const to = await createRoom(asked.options as never, { settings: settings as never });
      const told = await fetch(`rematch/${encodeURIComponent(id)}`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ to }) });
      const body = (await told.json()) as { to?: string; error?: string };
      // Someone else was quicker: their table is everyone's.
      onOpen(body.to ?? to);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "The next table couldn't be opened.");
      setBusy(false);
    }
  };

  if (next)
    return (
      <div className="rematch" role="status">
        <span>
          🔁 <b>{next.by}</b> started the next game with everyone.
        </span>
        <button type="button" className="primary" onClick={() => onOpen(next.to)}>
          Join them
        </button>
      </div>
    );
  if (!seated) return null;
  return (
    <div className="rematch">
      <button type="button" className="primary" disabled={busy} onClick={() => void start()}>
        {busy ? "Opening the next table…" : "🔁 Play again with the same people"}
      </button>
      <small>A new table, the same game and rules; everyone here is asked to join.</small>
      {problem && <p className="error">{problem}</p>}
    </div>
  );
}
