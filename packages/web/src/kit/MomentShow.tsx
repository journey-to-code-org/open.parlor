// A moment at the table, made something of: the game marks it (a strike, a hole in one, a Yacht,
// checkmate, down a snake: `moment` on a sport's or a board's view), and this puts it up. A small
// one is a word at the top for a moment; a big one a banner that pops; one to remember a bigger
// banner with confetti and a fanfare. A bad one (a gutter ball) is a groan in grey. Only moments
// that happen while the table is open: whatever was on the view when it opened is history.
import type { Moment } from "@journey-to-code/games";
import { useEffect, useRef, useState } from "react";
import { Confetti } from "../Confetti";
import { play } from "../feedback/sounds";

/** How long each size stays up. */
const SHOWN_MS = [0, 1600, 2400, 3400];

export function MomentShow({ moment, names, me, quiet = false, skip }: { moment: Moment | null | undefined; names: readonly string[]; /** Your seat, to say "You"; null when watching. */ me: number | null; /** No fanfare (sounds follow the table's settings anyway: this is for a table that has its own). */ quiet?: boolean; /** A moment the table already makes something of its own way. */ skip?: (m: Moment) => boolean }) {
  const first = useRef(moment?.id ?? 0);
  const [up, setUp] = useState<Moment | null>(null);
  useEffect(() => {
    if (!moment || moment.id <= first.current) return;
    first.current = moment.id;
    if (skip?.(moment)) return;
    setUp(moment);
    if (!quiet) {
      if (moment.mood === "bad") {
        if (moment.size >= 2) play("trickThem");
      } else if (moment.size === 3) play("won");
      else if (moment.size === 2) play("trickUs");
    }
    const t = setTimeout(() => setUp((m) => (m?.id === moment.id ? null : m)), SHOWN_MS[moment.size]);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moment?.id]);
  if (!up) return null;
  const who = up.seat === null ? "" : up.seat === me ? "You" : (names[up.seat] ?? "");
  return (
    <>
      <div key={up.id} className={`moment-show size-${up.size} mood-${up.mood}`} role="status" aria-live="polite">
        <span className="moment-text">{up.text}</span>
        {who && <small className="moment-who">{who}</small>}
      </div>
      {up.size === 3 && up.mood === "good" && <Confetti key={`c${up.id}`} count={30} pieces={["⭐", "✨", "🎉", "🌟"]} />}
    </>
  );
}
