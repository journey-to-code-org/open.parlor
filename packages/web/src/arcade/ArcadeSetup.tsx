// The setup screen for an arcade game: the rules, whether computer players join you, how the
// controls work, your best score, then Play. An arcade game is played against the game itself, so
// there is no table to open and nobody to name.
import { coachAgain } from "./shapes/coach";
import { loadPinballFriends, savePinballFriends } from "./pinball/friends";
import { shapestormStreak } from "./shapes/daily";
import { STORM_FEATS, stormFeatsDone } from "./shapes/feats";
import { loadPaint, PAINTS, paintsOpen, savePaint } from "./shapes/colours";
import { crewShips, fetchDailyBoard, loadShapestormShip, saveShapestormShip, type DailyRow } from "./shapes/ships";
import { arcadeGame, points, SHAPESTORM_SHIPS, SHAPESTORM_SHIP_IDS, type ShapestormShip, type ArcadeGameId, type ArcadeLog, type TableGame } from "@journey-to-code/games";
import SelectField from "@open-parlor/ui/zubra-ui/select-field.zb";
import { useEffect, useMemo, useState } from "react";
import { KitRulesFields, KitRulesSheet } from "../kit/KitRules";
import { Choice, Toggle } from "../RulesEditor";
import { SetupLayout } from "../SetupLayout";
import { OFFLINE_LINE, useOnline } from "../offline";
import { arcadeSays, arcadeTagline } from "./flavour";
import { PadMapping } from "./PadMapping";
import { loadAimAssist, loadArcadeBest, loadArcadeCrew, loadArcadeHouse, loadArcadeRules, loadAutofire, loadMyHouses, saveArcadeCrew, saveArcadeHouse, saveAimAssist, saveArcadeRules, saveAutofire, type ArcadeRules } from "../storage";
import { boardOf, fetchRuns, OFF_THE_BOARD, type HouseRun } from "./scores";
import { HOUSE_MODE, loadStormMode, stormMode } from "./storm/mode";
import { ascensionCleared, ascensionOpen, dailyRules, today } from "./tower/climb";
import { bestKey, featsDone, FEATS } from "./tower/feats";
import { dailyStreak, dropUnfinished, loadBestRun, loadUnfinished } from "./tower/runs";
import { setTowerAids, towerAids } from "./tower/aids";

/** Tower of Ryan's named fields (games 0.1.53): picked here, laid the same whatever the seed. */
const TOWER_MAPS: [string, string][] = [
  ["", "A new field every game"],
  ["valley", "Long Valley: two long winding roads"],
  ["caves", "Three Caves: three long ways in"],
  ["shortcut", "The Short Cut: one road nearly straight (hard)"],
  ["tangle", "The Tangle: roads splitting everywhere"],
];

interface Props {
  game: ArcadeGameId;
  onHome: () => void;
  /** `rival` is a housemate's run to take on: the same seed, and their score to beat. */
  /** `watch`: the computer flies it and nobody plays. */
  onPlay: (rules: ArcadeRules, seats: number, autofire: boolean, rival?: { name: string; score: number; seed: number }, watch?: boolean, replay?: { seed: number; log: ArcadeLog<unknown> }, resume?: { seed: number; log: ArcadeLog<unknown> }) => void;
  /** Open a table on the server for this many people (and computer players), to play the same game together. */
  /** `where`: "link" for people sent the link, "lobby" for anyone looking for this game, or a house's slug for a table at that house. */
  onTogether?: (rules: ArcadeRules, seats: number, where: string) => Promise<void>;
}

/** The games the computer can be watched playing by itself: the ones it is good enough at to be worth watching. */
const WATCHABLE: readonly ArcadeGameId[] = ["skyfire", "shapestorm", "pinball", "siegestorm"];

export function ArcadeSetup({ game: id, onHome, onPlay, onTogether }: Props) {
  const online = useOnline();
  const game = arcadeGame(id)!;
  const [rules, setRules] = useState<ArcadeRules>(() => loadArcadeRules(id));
  const [crew, setCrew] = useState(() => loadArcadeCrew(id));
  const [autofire, setAutofire] = useState(loadAutofire);
  const [aimAssist, setAimAssist] = useState(loadAimAssist);
  // Shapestorm: your ship; the computer players fly the others, so a crew shows them off.
  const [ship, setShip] = useState<ShapestormShip>(loadShapestormShip);
  // Pinball: the others at the table are friends here taking turns, or computer players.
  const [friends, setFriends] = useState(loadPinballFriends);
  const [paint, setPaint] = useState(() => loadPaint().id);
  const [showRules, setShowRules] = useState(false);
  const [together, setTogether] = useState(2);
  const [where, setWhere] = useState("link");
  const [opening, setOpening] = useState<string | null>(null);
  const houses = loadMyHouses();
  const [house, setHouse] = useState(loadArcadeHouse);
  const [runs, setRuns] = useState<HouseRun[]>([]);
  useEffect(() => {
    if (!house) return setRuns([]);
    let live = true;
    void fetchRuns(house.slug, id).then((r) => live && setRuns(r));
    return () => {
      live = false;
    };
  }, [house?.slug, id]);
  // The rules as flown: Shapestorm's with the crew's ships in (none when every ship is an Arrow, as the game keeps them).
  const ships = id === "shapestorm" ? crewShips(ship, crew) : [];
  // A daily run is one board for everyone, whatever they fly: the ship goes in with the controls at the start instead (see ArcadeTable).
  const daily = (rules as { id?: string }).id === "daily";
  const flown: ArcadeRules = !daily && ships.some((s) => s !== "arrow") ? ({ ...rules, ships } as ArcadeRules) : rules;
  // Today's board on the parlor's leaderboard, while the daily run is picked.
  const [dailyBoard, setDailyBoard] = useState<{ rows: DailyRow[]; mine: DailyRow | null; people: number } | null>(null);
  const dailyKey = daily && id === "shapestorm" ? boardOf(id, flown, crew) : "";
  useEffect(() => {
    if (!dailyKey || !online) return setDailyBoard(null);
    let live = true;
    void fetchDailyBoard(dailyKey).then((b) => live && setDailyBoard(b));
    return () => {
      live = false;
    };
  }, [dailyKey, online]);
  const start = (rival?: { name: string; score: number; seed: number }, watch?: boolean) => {
    saveArcadeRules(id, rules);
    saveArcadeCrew(id, crew);
    saveAutofire(autofire);
    onPlay(flown, crew, autofire, rival, watch);
  };
  // Shitstorm has one more set of rules than the game's own: the house's mode, when the host has made one.
  const [houseMode, setHouseMode] = useState(() => (id === "skyfire" ? stormMode() : null));
  useEffect(() => {
    if (id !== "skyfire") return;
    let live = true;
    void loadStormMode().then((mode) => live && setHouseMode(mode));
    return () => {
      live = false;
    };
  }, [id]);
  // Rules kept from last time that were the house's mode follow the mode as it is now; and if there is none any more, the game's own.
  useEffect(() => {
    if (id !== "skyfire" || rules.id !== HOUSE_MODE) return;
    const now = houseMode ? (game.normalize(houseMode.rules) as ArcadeRules) : (game.presets[0] as ArcadeRules);
    if (JSON.stringify(now) !== JSON.stringify(rules)) setRules(now);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [houseMode, id]);
  // Tower of Ryan: shape cues over the creeps for players who can't tell the colours apart (kept on this device).
  const [aids, setAids] = useState(towerAids);
  // Tower of Ryan: the day's run is one more set of rules, everybody's field the same today.
  const day = today();
  const presets: ArcadeRules[] = useMemo(() => {
    if (id === "bulwark") return [...game.presets, (game.normalize(dailyRules(day)) as ArcadeRules)];
    if (id === "shapestorm") return [...game.presets, (game.normalize({ id: "daily", name: `Daily ${day}`, day }) as ArcadeRules)];
    if (!houseMode) return game.presets;
    const mode = game.normalize(houseMode.rules) as ArcadeRules;
    // A mode that changes the game needs a game that can be changed: one from before that drops what it is told, and the mode would be offered as something it isn't.
    return houseMode.rules.tuning && !("tuning" in mode) ? game.presets : [...game.presets, mode];
  }, [game, houseMode, id, day]);
  const preset = presets.find((p) => p.id === rules.id && JSON.stringify(p) === JSON.stringify(rules));
  const errors: string[] = game.validate(rules);
  const best = loadArcadeBest(id, flown, crew);
  const board = runs.filter((run) => run.board === boardOf(id, flown, crew));
  // The rules sheet and editor only read a game's fields and its rules in words, which an arcade game has too.
  // They are worded the way the parlor words this game (see flavour.ts).
  const says = (text: string) => arcadeSays(id, text);
  // Tower of Ryan's ascension: only as high as one past the highest cleared on this device.
  const open = ascensionOpen();
  const fields = game.fields.map((f) => (id === "bulwark" && f.key === "ascension" && f.kind === "choice" ? { ...f, options: f.options.filter((o) => Number(o[0]) <= open), hint: `${f.hint ?? ""}. Cleared here: ${ascensionCleared() < 0 ? "none yet" : `up to ${ascensionCleared()}`}` } : f));
  const asTable = { ...game, fields: fields.map((f) => ({ ...f, label: says(f.label), ...(f.hint ? { hint: says(f.hint) } : {}) })), describe: (r: ArcadeRules) => game.describe(r).map(says) } as unknown as TableGame<any, any, any, any>;

  // Air hockey is one against another: no score to beat or post, and a second seat is a second person at this screen.
  const versus = id === "airhockey";
  // Zubra Quest is hours long and kept on this device as it goes: its runs are not sent to a house.
  const quest = id === "zubraquest";
  const crews: [string, string][] = [];
  for (let n = game.seats.min; n <= game.seats.max; n++) crews.push([String(n), versus ? (n === 1 ? "Against the house" : "Two players at this screen") : id === "pinball" && friends && n > 1 ? `${n} players taking turns` : n === 1 ? "On your own" : n === 2 ? "With a computer player" : `With ${n - 1} computer players`]);

  return (
    <SetupLayout
      game={OFF_THE_BOARD.has(game.id) ? undefined : game.id}
      solo
      emoji={game.emoji}
      title={game.name}
      tagline={arcadeTagline(id, game.tagline)}
      onHome={onHome}
      you={
        <>
          <SelectField
            label="Rules"
            value={preset ? preset.id : "custom"}
            options={[...presets.map((p) => ({ value: p.id, label: p.name })), ...(preset ? [] : [{ value: "custom", label: "Your own" }])]}
            onValueChange={(e: CustomEvent<string>) => {
              const next = presets.find((p) => p.id === e.detail);
              if (next) setRules(next);
            }}
          />
          {id === "bulwark" && rules.id !== "daily" && (
            <button type="button" className="secondary arcade-daily" onClick={() => (setRules((game.normalize(dailyRules(day)) as ArcadeRules)), setCrew(1))}>
              Today's run · {day}
            </button>
          )}
          {id === "bulwark" && rules.id === "daily" && <p className="arcade-best-line">The same field and waves for everyone who plays today. Post it to a house to see who held out longest.</p>}
          {id === "bulwark" && (() => {
            const streak = dailyStreak(day);
            return (
              <p className="arcade-best-line">
                {streak.streak > 0 ? (
                  <>
                    Daily streak: <strong>{streak.streak} day{streak.streak === 1 ? "" : "s"}</strong>
                    {streak.today > 0 ? <> · today's best: wave <strong>{streak.today}</strong></> : " · play today's run to keep it going"}
                  </>
                ) : (
                  "Play today's run every day for a daily streak."
                )}
                {" · "}Feats: <strong>{featsDone().length} of {FEATS.length}</strong>
              </p>
            );
          })()}
          {id === "shapestorm" && rules.id !== "daily" && (
            <button type="button" className="secondary arcade-daily" onClick={() => (setRules(game.normalize({ id: "daily", name: `Daily ${day}`, day }) as ArcadeRules), setCrew(1))}>
              Today's run · {day}
            </button>
          )}
          {id === "shapestorm" && rules.id === "daily" && (
            <div className="arcade-daily-board">
              <p className="arcade-best-line">The same shapes for everyone who plays today, on one board for the whole parlor, whichever ship they fly.</p>
              {dailyBoard && (
                <ol className="arcade-daily-rows" aria-label="Today's best">
                  {dailyBoard.rows.length === 0 && <li className="fine">Nobody's flown it yet today: be the first.</li>}
                  {dailyBoard.rows.map((row) => (
                    <li key={row.place} className={row.me ? "me" : undefined}>
                      <span>{row.place + 1}.</span> <span>{row.name}</span> <strong>{points(row.score)}</strong>
                    </li>
                  ))}
                  {dailyBoard.mine && dailyBoard.mine.place >= dailyBoard.rows.length && (
                    <li className="me">
                      <span>{dailyBoard.mine.place + 1}.</span> <span>{dailyBoard.mine.name}</span> <strong>{points(dailyBoard.mine.score)}</strong>
                    </li>
                  )}
                </ol>
              )}
              {dailyBoard && dailyBoard.people > 0 && <p className="fine">{dailyBoard.people} {dailyBoard.people === 1 ? "pilot has" : "pilots have"} flown it today.</p>}
            </div>
          )}
          {id === "shapestorm" && (() => {
            const streak = shapestormStreak(day);
            return (
              <p className="arcade-best-line">
                {streak.streak > 0 ? (
                  <>
                    Daily streak: <strong>{streak.streak} day{streak.streak === 1 ? "" : "s"}</strong>
                    {streak.today > 0 ? <> · today's best: <strong>{points(streak.today)}</strong></> : " · play today's run to keep it going"}
                  </>
                ) : (
                  "Play today's run every day for a daily streak."
                )}
                {" · "}Feats: <strong>{stormFeatsDone().length} of {STORM_FEATS.length}</strong>
              </p>
            );
          })()}
          {id === "bulwark" && (
            <Choice
              label="Colour cues"
              value={aids ? 1 : 0}
              options={[["0", "Colours only"], ["1", "Letters and symbols too"]]}
              onChange={(v) => {
                setTowerAids(v === "1");
                setAids(v === "1");
              }}
            />
          )}
          {id === "bulwark" && rules.id !== "daily" && (rules as { mode?: string }).mode !== "original" && (
            <SelectField
              label="Field"
              value={(rules as { map?: string }).map ?? ""}
              options={TOWER_MAPS.map(([value, label]) => ({ value, label }))}
              onValueChange={(e: CustomEvent<string>) => {
                const { map: _gone, ...rest } = rules as ArcadeRules & { map?: string };
                setRules((e.detail ? { ...rest, map: e.detail } : rest) as ArcadeRules);
              }}
            />
          )}
          {id === "shapestorm" && (
            <>
              <Choice label="Ship" value={ship} options={SHAPESTORM_SHIP_IDS.map((s) => [s, SHAPESTORM_SHIPS[s].name] as [string, string])} onChange={(v) => (setShip(v as ShapestormShip), saveShapestormShip(v as ShapestormShip))} />
              <p className="arcade-best-line">
                {SHAPESTORM_SHIPS[ship].blurb}
                {crew > 1 ? ` The computer players fly ${ships.slice(1).map((s) => SHAPESTORM_SHIPS[s].name).join(", ")}.` : ""}{daily ? "" : " Each ship has its own best scores."}
              </p>
              {(() => {
                const open = paintsOpen();
                const locked = PAINTS.filter((p) => !open.includes(p));
                const featOf = (id: string | null) => STORM_FEATS.find((f) => f.id === id);
                return (
                  <>
                    <Choice label="Paint" value={paint} options={open.map((p) => [p.id, p.name] as [string, string])} onChange={(v) => (setPaint(v), savePaint(v))} />
                    {locked.length > 0 && (
                      <p className="fine">
                        Still to unlock: {locked.map((p) => `${p.name} (${featOf(p.feat)?.hint.replace(/\.$/, "").toLowerCase() ?? "a feat"})`).join(", ")}.
                      </p>
                    )}
                  </>
                );
              })()}
            </>
          )}
          {crews.length > 1 && <Choice label={versus ? "Play" : "Crew"} value={crew} options={crews} onChange={(v) => setCrew(Number(v))} />}
          {versus && <p className="arcade-best-line">{crew > 1 ? "Lay the screen flat between you: blue has the near end, red the far end, a finger each." : "You have the near end. The house has the far end."}</p>}
          <p className="arcade-best-line" hidden={versus}>
            {best > 0 ? (
              <>
                Your best with these rules: <strong>{points(best)}</strong>
              </>
            ) : (
              "No score with these rules yet."
            )}
          </p>
          {houses.length > 0 && !versus && !quest && (
            <SelectField
              label="Scores go to"
              value={house?.slug ?? ""}
              options={[{ value: "", label: "This browser only" }, ...houses.map((h) => ({ value: h.slug, label: h.name }))]}
              onValueChange={(e: CustomEvent<string>) => {
                saveArcadeHouse(e.detail || null);
                setHouse(houses.find((h) => h.slug === e.detail) ?? null);
              }}
            />
          )}
          {house && !versus && !quest && (
            <section className="arcade-house" aria-label={`${house.name}'s best`}>
              <h3>{house.name}'s best with these rules</h3>
              {board.length === 0 ? (
                <p>Nobody has posted a run with these rules yet. Yours could be the first.</p>
              ) : (
                <ol>
                  {board.map((run) => (
                    <li key={run.name + run.at} className={run.me ? "mine" : ""}>
                      <b>{run.me ? `${run.name} (you)` : run.name}</b>
                      <span>
                        {points(run.score)} · {run.stage}
                      </span>
                      <button type="button" disabled={errors.length > 0} onClick={() => start({ name: run.me ? "your best" : run.name, score: run.score, seed: run.seed })}>
                        {run.me ? "Play that run again" : "Take it on"}
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}
        </>
      }
      actions={
        <>
          <button
            type="button"
            className="primary deal"
            disabled={errors.length > 0}
            onClick={() => start()}
          >
            Play
          </button>
          {id === "bulwark" &&
            (() => {
              // A run left part-way (the page closed mid-run): carried on from where it was.
              const left = loadUnfinished();
              return left ? (
                <span className="arcade-resume">
                  <button type="button" className="primary arcade-watch" title="Your last run, left part-way: played up to where you were, then it's yours again." onClick={() => onPlay(left.rules as ArcadeRules, left.seats, autofire, undefined, false, undefined, { seed: left.seed, log: left.log })}>
                    Continue your run (wave {left.wave})
                  </button>{" "}
                  <button
                    type="button"
                    className="tool-link"
                    onClick={(e) => {
                      dropUnfinished();
                      (e.currentTarget.parentElement as HTMLElement).hidden = true;
                    }}
                  >
                    Let it go
                  </button>
                </span>
              ) : null;
            })()}
          {id === "bulwark" &&
            (() => {
              // The best run kept here under these rules, watched again exactly as it was played.
              const kept = loadBestRun(bestKey(rules as never));
              return kept ? (
                <button type="button" className="secondary arcade-watch" title="Your best run with these rules, played back exactly as you played it." onClick={() => onPlay(kept.rules as ArcadeRules, kept.seats, autofire, undefined, true, { seed: kept.seed, log: kept.log })}>
                  Watch your best run (wave {kept.wave})
                </button>
              ) : null;
            })()}
          {WATCHABLE.includes(id) && (
            <button type="button" className="secondary arcade-watch" disabled={errors.length > 0} title="The computer flies it as well as it can, with these rules. Nothing is kept or posted." onClick={() => start(undefined, true)}>
              Watch the computer play
            </button>
          )}
          {errors.length > 0 && <p className="error">{errors.join(" ")}</p>}
          {onTogether && (
            <section className="arcade-together" aria-label="Play together">
              <h3>Play together</h3>
              <p>Everyone at the table plays the same game, live, on the same side.</p>
              <SelectField
                label="Who with"
                value={where}
                options={[{ value: "link", label: "People I send the link to" }, { value: "lobby", label: "Anyone looking for a game" }, ...houses.map((h) => ({ value: h.slug, label: `${h.name}: a table at the house` }))]}
                onValueChange={(e: CustomEvent<string>) => setWhere(e.detail || "link")}
              />
              <Choice label="Seats" value={together} options={Array.from({ length: game.seats.max - 1 }, (_, i) => [String(i + 2), `${i + 2} players`] as [string, string])} onChange={(v) => setTogether(Number(v))} />
              <button
                type="button"
                className="secondary"
                disabled={errors.length > 0 || opening === "" || !online}
                onClick={() => {
                  saveArcadeRules(id, rules);
                  setOpening("");
                  // The computer players at the table fly the other ships; each person flies the one they chose (sent with their controls at the start).
                  onTogether(id === "shapestorm" ? ({ ...rules, ships: crewShips(ship, together) } as ArcadeRules) : rules, together, where).catch((e: Error) => setOpening(e.message || "The table could not be opened."));
                }}
              >
                {opening === "" ? "Opening a table…" : where === "lobby" ? "Find players" : "Open a table"}
              </button>
              {!online && <p className="fine">{OFFLINE_LINE}</p>}
              {opening && <p className="error">{opening}</p>}
            </section>
          )}
        </>
      }
      table={
        <>
        {id === "skyfire" ? (
          <Toggle label="Guns fire by themselves" description="Off: hold Z or Space to fire. On a touch screen they always fire while your finger is down." checked={autofire} onChange={setAutofire} />
        ) : id === "shapestorm" ? (
          <>
            <Toggle label="Aim assist" description="With a thumb or a controller, your aim bends onto a shape close to where you're pointing. Never with the keys or a mouse." checked={aimAssist} onChange={(on) => (setAimAssist(on), saveAimAssist(on))} />
            <p className="fine">
              <button type="button" className="tool-link" onClick={(e) => (coachAgain(), ((e.currentTarget as HTMLButtonElement).textContent = "The tips will show next game"))}>
                Show me the controls again
              </button>
            </p>
          </>
        ) : id === "pinball" ? (
          <Toggle label="Friends take turns here" description="With more than one player, the others are people on this device taking turns at the same controls, a ball each, instead of computer players." checked={friends} onChange={(on) => (setFriends(on), savePinballFriends(on))} />
        ) : (
          <p className="fine">Sounds follow the switch at the bottom of the game's screen.</p>
        )}
        <PadMapping game={id} />
        </>
      }
      about={
        <>
          <KitRulesSheet game={asTable} rules={rules} />
          <button type="button" className="link" onClick={() => setShowRules((v) => !v)}>
            {showRules ? "Hide the rules" : "Change the rules"}
          </button>
          {showRules && (
            <section className="rules" aria-label="Rules">
              <KitRulesFields game={asTable} rules={rules} onChange={(patch) => setRules((r) => ({ ...r, ...patch, id: "custom", name: "Your own" }))} />
            </section>
          )}
          <h3 className="arcade-how">Controls</h3>
          <ul className="rules-lines">
            {game.controls.map((line) => (
              <li key={line}>{arcadeSays(id, line)}</li>
            ))}
          </ul>
        </>
      }
      more={<p className="fine">{quest ? "Played on this device: it needs no connection. Your quest is kept here between visits, and every new one is a new land." : versus ? "Played on this device: it needs no connection." : house ? `A finished run is sent to ${house.name}, which plays it back to check the score. "Take it on" gives you the very same game a housemate had.` : "Scores are kept in this browser."}</p>}
    />
  );
}
