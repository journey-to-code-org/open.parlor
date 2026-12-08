// "Play again with the same people": the end of a table, and the next one. Someone who sat at a
// finished table asks for its options (the game, its rules, its seats) to open a new one the same,
// then says where it is; everyone still looking at the old table is told, and joins with a tap.
//
//   GET  /rematch/<table>        → { options (to whoever sat there), next: { to, by } | null }
//   POST /rematch/<table> {to}   → the new table, for everyone at the old one
import { playerOf } from "@journey-to-code/rooms/server";

interface Sync {
  write(collection: string, key: string, fields: Record<string, unknown>): Promise<unknown>;
  documents(): Promise<{ get(collection: string, key: string): Record<string, unknown> | undefined }>;
}

const ID = /^\/rematch\/([A-Za-z0-9_-]{1,64})$/;

export function createRematch(sync: Sync, { holders, now = () => Date.now() }: { /** Who holds each seat of a table (rooms' holders). */ holders: (id: string) => Promise<(string | null)[]>; now?: () => number }) {
  return {
    async fetch(request: Request): Promise<Response | null> {
      const url = new URL(request.url);
      const m = ID.exec(url.pathname);
      if (!m) return null;
      const id = m[1]!;
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
      const me = playerOf(request);
      const docs = await sync.documents();
      const room = docs.get("rooms", id);
      if (!room) return json({ error: "No such table" }, 404);
      const seat = me ? (await holders(id)).indexOf(me) : -1;
      const next = docs.get("rematch", id);
      if (request.method === "GET") {
        const options = seat >= 0 ? (docs.get("games", id)?.options ?? null) : null;
        return json({ options, next: next && !next.deleted ? { to: next.to, by: next.by } : null });
      }
      if (request.method !== "POST") return json({ error: "Not found" }, 404);
      if (seat < 0) return json({ error: "Only someone who sat at this table can start the next one." }, 403);
      const input = (await request.json().catch(() => ({}))) as { to?: unknown };
      const to = typeof input.to === "string" ? input.to : "";
      if (!to || to === id || !docs.get("rooms", to)) return json({ error: "That isn't a table." }, 400);
      // The first new table is the one everyone's sent to; a second ask is told where it is.
      if (next && !next.deleted) return json({ to: next.to, by: next.by });
      const seats = (room.seats as { name?: string }[] | undefined) ?? [];
      const by = seats[seat]?.name ?? "Someone";
      await sync.write("rematch", id, { to, by, at: now(), deleted: false });
      return json({ to, by });
    },
  };
}
