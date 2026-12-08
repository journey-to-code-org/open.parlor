// A link to race a run on the parlor's leaderboard (`?race=<game>/<id>`): who set it and what to
// beat, then the very same game (rules, crew and seed), with their score on the end card.
import { useEffect, useState } from "react";
import { arcadeGame, isArcadeGame, points } from "@journey-to-code/games";
import { fetchRace, type RaceRun } from "./leaders";
import { useOnline } from "./offline";

export function RacePage({ game, id, onRace, onSetup, onHome }: { game: string; id: string; onRace: (run: RaceRun) => void; onSetup: (game: string) => void; onHome: () => void }) {
  const [run, setRun] = useState<RaceRun | null>(null);
  const [missing, setMissing] = useState(false);
  const online = useOnline();
  useEffect(() => {
    // Offline, nothing's asked: it's asked again once the device is back online.
    if (!online || run) return;
    setMissing(false);
    void fetchRace(game, id).then((got) => (got ? setRun(got) : setMissing(true)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, id, online]);
  const about = isArcadeGame(game) ? arcadeGame(game) : null;
  return (
    <main className="leaders race">
      <header className="leaders-head">
        <h1>
          <span aria-hidden="true">{about?.emoji ?? "🏁"}</span> {run ? `Beat ${run.name} at ${about?.name ?? game}` : (about?.name ?? "A race")}
        </h1>
      </header>
      {!run && !online && <p className="leaders-quiet">You're offline: the run to race needs the internet. It'll come by itself once you're online.</p>}
      {!run && !missing && online && <p className="leaders-quiet">Fetching the run…</p>}
      {missing && (
        <>
          <p>That run can't be found: it may have been knocked off the leaderboard, or the server didn't answer. There's still a game to play.</p>
          <p>
            {about && (
              <button type="button" className="primary" onClick={() => onSetup(game)}>
                Play {about.name}
              </button>
            )}{" "}
            <button type="button" className="secondary" onClick={onHome}>
              Every game
            </button>
          </p>
        </>
      )}
      {run && (
        <>
          <p className="race-target">
            <b>{run.name}</b> scored <b>{points(run.score)}</b>
            {run.stage ? ` (${run.stage})` : ""}.
          </p>
          <p>Same game, same luck: everything that comes at you comes at you just as it came at {run.name}. Score more and you've beaten them.</p>
          <p>
            <button type="button" className="primary" onClick={() => onRace(run)}>
              Race {run.name}
            </button>{" "}
            <button type="button" className="secondary" onClick={() => onSetup(game)}>
              Just play {about?.name ?? "it"}
            </button>
          </p>
        </>
      )}
    </main>
  );
}
