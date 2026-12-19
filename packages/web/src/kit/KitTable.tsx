// One table for every game on the card kit. The engine's view says everything: your hand and what
// a tap does, cards to pick, buttons to press, the trick or the piles in the middle, the melds on
// the table, the scores. This only lays it out: others around you, the middle, your hand below.
import { useDealSound, useOverSound } from "../feedback/useKitSounds";
import { PlayAgain } from "./PlayAgain";
import { HowToButton } from "../HowToPlay";
import {
  kitGame,
  type Center,
  type KCard,
  type KitView,
  type Meld,
} from "@journey-to-code/games";
import { type TableSettings } from "@journey-to-code/rules";
import PlayingCard from "@open-parlor/ui/playing-card.zb";
import { RiversArea, TilesArea } from "./MahjongAreas";
import { useEffect, useRef, useState } from "react";
import { Bubble, TableChat, useBubbles, type ChatProps } from "../Chat";
import { Confetti } from "../Confetti";
import {
  loadFeedbackSettings,
  play,
  saveFeedbackSettings,
} from "../feedback/sounds";
import { EASE_OUT, glideFrom, lift, motionScale, reducedMotion, useCardFlip, useFlash } from "../motion";
import { seatAround } from "../palace/PalaceTable";
import { TableSettingsButton } from "../TableSettings";
import { usesCards } from "../categories";
import { useWants3d } from "../display";
import { ChipPile } from "./Chips";
import { chipsAtTable, type TableChips } from "./chips";
import { useChips3d } from "./useChips3d";
import { HandSortBar, useHandOrder } from "../HandSort";
import { cardKey } from "../handOrder";
import { SoundButton } from "../SoundButton";
import { named } from "./named";
import { ResultTable, sideName } from "./result";
import { useSteadyHeight } from "../steady";

// These live in files of their own, so a table that wants one doesn't bring the whole card table with it.
export { named, ResultTable, sideName };

const NO_CARDS: KCard[] = [];

export interface KitTableProps {
  view: KitView;
  names: string[];
  /** Resolves to an error message when the move is refused. */
  act: (move: Record<string, unknown>) => Promise<string | null>;
  onLeave: () => void;
  banner?: React.ReactNode;
  chat?: ChatProps;
  settings?: {
    value: TableSettings;
    change: (next: TableSettings) => Promise<void> | void;
  };
  /** Nobody's playing `view.me` from here: the table is being watched. */
  watching?: boolean;
  /** Several people share this screen and take turns at it: say whose turn it is by name, not "your". */
  together?: boolean;
  /** Open how to play (HowToPlay.tsx): the "?" in the top bar. */
  onHelp?: () => void;
  /** The same game again at once (a practice table): without it, "Play again" goes back to the game's page. */
  onAgain?: () => void;
}



export function KitTable({
  view,
  names,
  act,
  onLeave,
  banner,
  chat,
  settings,
  watching,
  together, onHelp, onAgain
}: KitTableProps) {
  // Your end of the table keeps its tallest height for the game, so the felt above it stays one size.
  const steadyMe = useSteadyHeight<HTMLElement>();
  const game = kitGame(view.game)!;
  const me = view.me;
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [soundOn, setSoundOn] = useState(() => loadFeedbackSettings().sound);
  const bubbles = useBubbles(chat?.messages ?? []);
  const root = useRef<HTMLElement>(null);
  const scale = motionScale(settings?.value.pace);
  useCardFlip(root, scale);
  const others = Array.from(
    { length: view.seats - 1 },
    (_, i) => (me + 1 + i) % view.seats,
  );
  const spots = seatAround(others);
  const myTurn =
    view.turn === me || (view.turn === null && (!!view.pick || !!view.choices || !!view.tap));
  const breathe = useFlash(view.turn === me, 700, false) && view.turn === me;
  useOverSound(view.over, me, watching || together);
  useDealSound(view.handHidden ? 0 : view.hand.length, undefined);
  const holding = useHandOrder(view.game, view.handHidden ? NO_CARDS : view.hand, (c) => c.id, cardKey);

  // A pick starts empty whenever what's being picked changes.
  const pickKey = view.pick
    ? `${view.phase}:${view.pick.prompt}:${view.pick.cards.join(",")}`
    : "";
  useEffect(() => setPicked([]), [pickKey]);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 2500);
    return () => clearTimeout(t);
  }, [error]);

  // Sounds: a card landing, your turn, the end.
  const centerKey = JSON.stringify(
    view.center.kind === "trick"
      ? view.center.plays.map((p) => p.card.id)
      : view.center.kind === "piles"
        ? [view.center.discardCount, view.center.stock]
        : view.center.kind === "fan"
          ? [view.center.from, view.center.count]
          : view.center.kind === "tiles"
            ? [view.center.tiles.length]
            : view.center.kind === "rivers"
              ? [view.center.last]
              : [],
  );
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (seen.current !== null && seen.current !== centerKey) play("card");
    seen.current = centerKey;
  }, [centerKey]);
  const turnSeen = useRef(false);
  useEffect(() => {
    if (view.turn === me && !turnSeen.current) play("yourTurn");
    turnSeen.current = view.turn === me;
  }, [view.turn, me]);
  const overSeen = useRef(!!view.over);
  useEffect(() => {
    if (view.over && !overSeen.current)
      play(view.over.winners.includes(me) ? "won" : "lost");
    overSeen.current = !!view.over;
  }, [view.over, me]);

  const send = async (move: Record<string, unknown>, cards: string[] = []) => {
    const putBack = cards.length ? lift(root.current, cards) : () => {};
    const refused = await act(move);
    if (refused) {
      putBack();
      setError(refused);
      play("nope");
    }
  };

  function tapCard(card: KCard) {
    if (view.pick?.cards.includes(card.id)) {
      setPicked((p) =>
        p.includes(card.id)
          ? p.filter((x) => x !== card.id)
          : p.length < view.pick!.max
            ? [...p, card.id]
            : view.pick!.max === 1
              ? [card.id]
              : p,
      );
      return;
    }
    if (view.tap?.cards.includes(card.id))
      void send({ type: view.tap.type, card: card.id }, [card.id]);
    else if (view.tap) {
      setError("You can't play that one now.");
      play("nope");
    }
  }

  function toggleSound() {
    const next = { ...loadFeedbackSettings(), sound: !soundOn };
    saveFeedbackSettings(next);
    setSoundOn(next.sound);
  }

  const status = error ? (
    <span className="error">{error}</span>
  ) : view.over || view.seats === 1 ? null : view.turn === me && !watching ? (
    <span className="mine">
      {view.pick?.prompt || view.gridTap?.prompt || (together ? `${names[me] ?? "Someone"}'s turn` : "Your turn")}
    </span>
  ) : view.turn === null && (view.pick || view.gridTap) ? (
    <span className="mine">{view.pick?.prompt ?? view.gridTap?.prompt}</span>
  ) : view.turn === null && view.tap ? (
    <span className="mine">Play, quick!</span>
  ) : view.turn === null && view.choices && !view.result ? null : view.turn !== null ? (
    `${names[view.turn] ?? "Someone"} is thinking…`
  ) : view.result ? null : (
    "Waiting for everyone…"
  );

  const tappable = new Set([
    ...(view.tap?.cards ?? []),
    ...(view.pick?.cards ?? []),
  ]);
  const pickReady =
    view.pick &&
    picked.length >= view.pick.min &&
    picked.length <= view.pick.max;
  const meldsOf = (seat: number) =>
    view.melds.filter((m) => !m.byTeam && m.owner === seat);
  const gridOf = (seat: number) => view.grids?.find((g) => g.owner === seat);
  const teamMelds = view.melds.filter((m) => m.byTeam);
  // In 3-D the felt is a table seen from your chair, set out in space with CSS (".table.three" in
  // styles.css): the same page, and every card still the button it was.
  const three = useWants3d(view.game);
  // A table played for chips (Hold'em, Five Card Draw, Blackjack) shows them: null anywhere else.
  const chips = chipsAtTable(view);
  // Your buttons are never left under your own seat and hand, which stay on screen at the bottom:
  // on a window too short for the whole table, it scrolls to show them (#359).
  const choicesBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const table = root.current;
    if (!table || !view.choices) return;
    const show = () => {
      const box = choicesBox.current;
      const mine = table.querySelector<HTMLElement>(":scope > .me");
      if (!box || !mine) return;
      const top = table.querySelector(".kit-bar")?.getBoundingClientRect().bottom ?? 0;
      const buttons = box.getBoundingClientRect();
      const below = buttons.bottom + 8 - mine.getBoundingClientRect().top;
      const above = top + 8 - buttons.top;
      const by = below > 0 ? below : above > 0 ? -above : 0;
      if (by) table.scrollBy({ top: by, behavior: reducedMotion() ? "auto" : "smooth" });
    };
    // After the cards and chips have moved to where they go.
    const soon = setTimeout(show, 120);
    addEventListener("resize", show);
    return () => {
      clearTimeout(soon);
      removeEventListener("resize", show);
    };
  }, [view]);
  // Solid chips where the device can draw them and the setting asks for 3-D; the CSS ones otherwise.
  const chips3d = useChips3d(root, !!chips && three);

  return (
    <main className={`table kit kit-${view.game}${three ? " three" : ""}${chips3d.up ? " chips-solid" : ""}`} ref={root}>
      {chips3d.canvas}
      <header className="palace-bar kit-bar">
        <button
          type="button"
          className="leave"
          aria-label="Leave game"
          onClick={() =>
            (view.over || confirm("Leave this game?")) && onLeave()
          }
        >
          ←
        </button>
        <div role="group" className="kit-scores" aria-label="Scores">
          {view.scores.map((s, i) => (
            <span
              key={i}
              className={`kit-score${s.seats.includes(me) ? " us" : ""}`}
            >
              <small>{sideName(s.seats, names)}</small>
              <strong>{s.value}</strong>
            </span>
          ))}
        </div>
        <span className="bar-buttons">
          {onHelp && <HowToButton onClick={onHelp} />}
          {settings && (
            <TableSettingsButton
              settings={settings.value}
              onChange={settings.change}
              solo={view.seats === 1}
              depth
              cards={usesCards(view.game)}
              chips={!!chips}
            />
          )}
          <SoundButton on={soundOn} toggle={toggleSound} inline />
        </span>
      </header>
      {banner}

      <div
        className={`felt palace-felt kit-felt${view.seats === 1 ? " solo" : ""}`}
      >
        {(["top", "left", "right"] as const).map((area) => (
          <div key={area} className={`opp-area ${area}`}>
            {spots
              .filter((s) => s.area === area)
              .map(({ seat }) => (
                <div key={seat} className={`opp ${area}`} data-seat={seat}>
                  <KitSeat
                    view={view}
                    chips={chips}
                    seat={seat}
                    name={names[seat] ?? `Seat ${seat + 1}`}
                  />
                  {meldsOf(seat).length > 0 && (
                    <MeldRow melds={meldsOf(seat)} size="mini" names={names} />
                  )}
                  {gridOf(seat) && (
                    <CardGrid grid={gridOf(seat)!} size="mini" />
                  )}
                </div>
              ))}
          </div>
        ))}

        <div className="center">
          <CenterArea
            center={view.center}
            view={view}
            names={names}
            send={send}
          />
          <div className="center-info">
            {view.track && (
              <ScoreTrack track={view.track} view={view} names={names} />
            )}
            {chips?.pot ? (
              // The pot beside "Pot 110" and the rest, on their line: a row of its own made the
              // middle too tall for a short window (#359).
              <div className="info-line">
                <ChipPile amount={chips.pot} kind="pot" columns={4} tall={5} />
                {view.info.length > 0 && (
                  <ul className="kit-info">
                    {view.info.map((line, i) => (
                      <li key={i}>{named(line, names)}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              view.info.length > 0 && (
                <ul className="kit-info">
                  {view.info.map((line, i) => (
                    <li key={i}>{named(line, names)}</li>
                  ))}
                </ul>
              )
            )}
            <p className="narration" aria-live="polite">
              {view.narration ? named(view.narration, names) : null}
            </p>
            <div className="status" role="status">
              {status}
            </div>
            {view.choices && !view.result && (
              <div
                ref={choicesBox}
                className={`felt-actions kit-choices ${view.choices.layout ?? ""}`}
              >
                {view.choices.prompt && (
                  <p>{named(view.choices.prompt, names)}</p>
                )}
                {view.choices.options.map((o, i) => (
                  <button
                    key={i}
                    type="button"
                    className={o.primary ? "primary" : "secondary"}
                    title={o.hint}
                    onClick={() => void send(o.move)}
                  >
                    {named(o.label, names)}
                  </button>
                ))}
              </div>
            )}
            {view.pick && (
              <div className="felt-actions">
                {view.pick.actions.map((a) => (
                  <button
                    key={`${a.label}-${JSON.stringify(a.extra ?? {})}`}
                    type="button"
                    className={a.primary ? "primary" : "secondary"}
                    disabled={!pickReady}
                    onClick={() => {
                      void send(
                        { type: a.type, ...(a.extra ?? {}), cards: picked },
                        picked,
                      );
                      setPicked([]);
                    }}
                  >
                    {named(a.label, names)}
                    {view.pick!.max > 1 ? ` (${picked.length})` : ""}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {teamMelds.length > 0 && (
          <div className="mine-on-table team-row">
            <TeamMelds melds={teamMelds} view={view} names={names} />
          </div>
        )}
        {gridOf(me) && (
          <div className="mine-on-table">
            <CardGrid
              grid={gridOf(me)!}
              size="table"
              tap={view.gridTap ?? null}
              send={send}
            />
          </div>
        )}
        {meldsOf(me).length > 0 && (
          <div className="mine-on-table">
            <MeldRow melds={meldsOf(me)} size="table" names={names} />
          </div>
        )}
      </div>

      <section ref={steadyMe} className="me" data-seat={me}>
        {chat && <TableChat {...chat} />}
        <div className="me-badge">
          <KitSeat view={view} seat={me} name={names[me] ?? "You"} row chips={chips} />
        </div>
        {!view.handHidden && <HandSortBar {...holding.bar} />}
        {view.handHidden === "none" ? null : view.handHidden ? (
          <div role="group"
            className="my-pile"
            aria-label={`Your pile: ${view.players[me]?.cards ?? 0} cards, face down`}
          >
            {(view.players[me]?.cards ?? 0) > 0 ? (
              <PlayingCard
                back
                size="table"
                style={
                  {
                    "--depth": Math.min(
                      6,
                      Math.ceil((view.players[me]?.cards ?? 0) / 8),
                    ),
                  } as React.CSSProperties
                }
              />
            ) : view.grids || view.seats === 1 ? null : (
              <div className="empty-slot">Out</div>
            )}
          </div>
        ) : (
          <div
            {...holding.hand}
            className={`hand sortable ${breathe ? "breathe" : ""}`}
            data-pad-home=""
            role="group"
            aria-label="Your hand"
            style={{ "--n": view.hand.length } as React.CSSProperties}
          >
            {holding.held.map(({ card }, i) => (
              <PlayingCard
                key={card.id}
                data-flip={card.id}
                data-from={
                  view.center.kind === "piles" ? ".kit-stock" : undefined
                }
                style={{ "--i": i } as React.CSSProperties}
                card={card}
                playable={myTurn && tappable.has(card.id)}
                dim={!!view.tap && view.turn === me && !tappable.has(card.id)}
                selected={picked.includes(card.id)}
                onPick={() => tapCard(card)}
              />
            ))}
          </div>
        )}
      </section>

      <div className="bubble-layer" aria-live="polite">
        {[...bubbles.entries()].map(([s, m]) => (
          <Bubble key={`${s}-${m.at}`} message={m} seat={s} />
        ))}
      </div>

      {view.result && !view.over && (
        <div className="sheet">
          <ResultTable result={view.result} names={names} me={me} />
          {view.choices ? (
            view.choices.options.map((o, i) => (
              <button
                key={i}
                type="button"
                className={o.primary ? "primary" : "secondary"}
                onClick={() => void send(o.move)}
              >
                {named(o.label, names)}
              </button>
            ))
          ) : (
            <p className="fine">Waiting for everyone…</p>
          )}
        </div>
      )}
      {view.over && view.over.winners.includes(me) && <Confetti />}
      {view.over && (
        <div className="sheet won-sheet">
          <h2>
            {view.over.winners.includes(me) && !together
              ? view.teams
                ? "You won! 🎉"
                : "You won! 🏆"
              : named(view.over.title, names)}
          </h2>
          {view.over.winners.includes(me) &&
            !view.result &&
            !view.over.title.includes(`{${me}}`) && (
              <p className="won-line">{named(view.over.title, names)}</p>
            )}
          {view.result && (
            <ResultTable result={view.result} names={names} me={me} untitled />
          )}
          <PlayAgain onAgain={onAgain} onLeave={onLeave} />
        </div>
      )}
      <h1 className="sr-only">{game.name}</h1>
    </main>
  );
}

/** A player at the table: name, their line ("Bid 3 · Took 1"), cards held, dealer and turn. */
function KitSeat({
  view,
  seat,
  name,
  row,
  chips,
}: {
  view: KitView;
  seat: number;
  name: string;
  row?: boolean;
  /** The table's chips, where the game is played for them: this seat's stack and bet are drawn. */
  chips?: TableChips | null;
}) {
  const p = view.players[seat]!;
  const active = view.turn === seat && !view.over;
  const team = view.teams ? (seat % 2 === view.me % 2 ? "us" : "them") : "";
  return (
    <div
      className={`kit-seat ${team}${active ? " active" : ""}${p.out ? " out" : ""}${row ? " row" : ""}`}
      aria-current={active ? "true" : undefined}
    >
      <strong>
        {name}
        {p.dealer && (
          <span className="dealer" title="Dealer">
            D
          </span>
        )}
      </strong>
      {p.line && (
        <span>
          {named(p.line, []).split(" · ").map((part, i) => (
            <span key={i} className="line-part">
              {i > 0 ? " · " : ""}
              {part}
            </span>
          ))}
        </span>
      )}
      {!row && !view.grids && p.cards > 0 && (
        <small>
          {p.cards} card{p.cards === 1 ? "" : "s"}
        </small>
      )}
      {p.badge && <em>{p.badge}</em>}
      {chips && (chips.stacks[seat]! > 0 || chips.bets[seat]! > 0) && (
        <span className="seat-chips">
          <ChipPile amount={chips.stacks[seat]!} kind="stack" tall={6} />
          <ChipPile amount={chips.bets[seat]!} kind="bet" tall={6} />
        </span>
      )}
    </div>
  );
}

/** The middle of the table: a trick laid toward each player, or the stock and discard piles. */
function CenterArea({
  center,
  view,
  names,
  send,
}: {
  center: Center;
  view: KitView;
  names: string[];
  send: (move: Record<string, unknown>) => void;
}) {
  if (center.kind === "trick") {
    // Nothing played yet and melds on show (Pinochle's meld): leave the room to the melds.
    if (!center.plays.length && view.melds.length) return null;
    const n = view.seats;
    return (
      <div role="group" className="kit-trick" aria-label="Cards on the table">
        {center.plays.map((p) => {
          // Each card sits toward the player who played it: you at the bottom, then round to your left.
          const k = (p.seat - view.me + n) % n;
          const angle = (k * 2 * Math.PI) / n;
          return (
            <div
              key={p.card.id}
              className="kit-played"
              style={
                {
                  "--x": (-Math.sin(angle)).toFixed(3),
                  "--y": Math.cos(angle).toFixed(3),
                  "--tilt": `${((k * 7) % 11) - 5}deg`,
                } as React.CSSProperties
              }
            >
              <PlayingCard
                card={p.card}
                size="table"
                won={center.winner === p.seat}
                data-flip={p.card.id}
                data-from={`[data-seat="${p.seat}"]`}
              />
            </div>
          );
        })}
        {center.winner !== null && (
          <div className="took">
            {center.winner === view.me
              ? "You take it"
              : `${names[center.winner]} takes it`}
          </div>
        )}
        {center.lead && <div className="kit-lead">{center.lead}</div>}
      </div>
    );
  }
  if (center.kind === "solitaire")
    return <SolitaireArea center={center} send={send} />;
  if (center.kind === "cross") return <CrossArea center={center} send={send} />;
  if (center.kind === "pyramid") {
    const can = new Set(center.tap?.cards ?? []);
    const one = (c: KCard) =>
      can.has(c.id) ? (
        <button
          key={c.id}
          type="button"
          className={`pyr-card can${center.held === c.id ? " held" : ""}`}
          aria-pressed={center.held === c.id}
          aria-label={`Pick the ${c.kind === "pip" ? c.rank : "card"}`}
          onClick={() => send({ type: center.tap!.type, card: c.id })}
        >
          <PlayingCard card={c} size="table" data-flip={c.id} />
        </button>
      ) : (
        <span key={c.id} className="pyr-card">
          <PlayingCard card={c} size="table" data-flip={c.id} />
        </span>
      );
    return (
      <div className="pyr">
        <div role="group" className="pyr-rows" aria-label="The pyramid">
          {center.rows.map((row, r) => (
            <div key={r} className="pyr-row">
              {row.map((c, i) =>
                c === "back" ? (
                  <span key={`back-${r}-${i}`} className="pyr-card">
                    <PlayingCard back size="table" />
                  </span>
                ) : c ? (
                  one(c)
                ) : (
                  <span key={`gap-${r}-${i}`} className="pyr-gap" />
                ),
              )}
            </div>
          ))}
        </div>
        {!center.noStock && <div className="pyr-side">
          {center.drawMove ? (
            <button type="button" className="pyr-card can" aria-label={center.stock ? `Turn a card (${center.stock} left)` : "Turn the pile over"} onClick={() => send(center.drawMove!)}>
              {center.stock ? <PlayingCard back size="table" /> : <span className="sol-slot again"><span>↻</span></span>}
            </button>
          ) : (
            <div className="sol-slot" />
          )}
          {center.waste ? one(center.waste) : <div className="sol-slot" />}
          <small>{center.stockLabel}</small>
        </div>}
      </div>
    );
  }
  if (center.kind === "board")
    return (
      <div className="board-area" style={{ "--cols": center.cols } as React.CSSProperties}>
        <CardGrid grid={{ cols: center.cols, cards: center.cards, empty: center.empty }} size="table" tap={center.tap} send={send} />
      </div>
    );
  if (center.kind === "pairs") {
    return (
      <div className="pairs-area">
        <div role="group" className="pairs-stock" aria-label={`${center.stock} to draw, ${center.trumpLabel}`}>
          {center.trumpCard && (
            <span className="pairs-trump">
              <PlayingCard card={center.trumpCard} size="table" />
            </span>
          )}
          {center.stock > (center.trumpCard ? 1 : 0) && (
            <span className="pairs-deck">
              <PlayingCard back size="table" />
            </span>
          )}
          <small>{center.stock ? `${center.stock} to draw · ${center.trumpLabel}` : center.trumpLabel}</small>
        </div>
        <div role="group" className="pairs" aria-label="The attack">
          {center.pairs.length ? (
            center.pairs.map((p) => (
              <div key={p.attack.id} className={`pair${p.defense ? " beaten" : ""}`}>
                <PlayingCard card={p.attack} size="table" data-flip={p.attack.id} />
                {p.defense && (
                  <span className="pair-defense">
                    <PlayingCard card={p.defense} size="table" data-flip={p.defense.id} />
                  </span>
                )}
              </div>
            ))
          ) : (
            <div className="empty-slot">{center.discards ? `${center.discards} beaten off` : ""}</div>
          )}
        </div>
      </div>
    );
  }
  if (center.kind === "fan") {
    // Their hand, face down and fanned: tap the card you want.
    const n = center.count;
    return (
      <div role="group"
        className="kit-fan-area"
        aria-label={center.label ? named(center.label, names) : "Their cards"}
      >
        <div
          className="kit-fan"
          data-from={`[data-seat="${center.from}"]`}
          style={{ "--n": n } as React.CSSProperties}
        >
          {Array.from({ length: n }, (_, i) => {
            const tilt = n > 1 ? (i / (n - 1) - 0.5) * Math.min(40, n * 4) : 0;
            const style = {
              "--tilt": `${tilt.toFixed(1)}deg`,
              "--lift": `${(Math.abs(tilt) * 0.35).toFixed(1)}px`,
            } as React.CSSProperties;
            return center.takeType ? (
              <button
                key={i}
                type="button"
                className="kit-fan-card pile-button"
                style={style}
                aria-label={`Take card ${i + 1} of ${n}`}
                onClick={() => send({ type: center.takeType!, index: i })}
              >
                <PlayingCard back size="table" />
              </button>
            ) : (
              <span key={i} className="kit-fan-card" style={style}>
                <PlayingCard back size="table" />
              </span>
            );
          })}
        </div>
        {center.label && <small>{named(center.label, names)}</small>}
      </div>
    );
  }
  if (center.kind === "tiles") return <TilesArea center={center} send={send} />;
  if (center.kind === "rivers") return <RiversArea center={center} me={view.me} names={names} />;
  if (center.kind === "piles") {
    const top = center.discard.slice(-3);
    return (
      <div role="group" className="pile-area kit-piles" aria-label="The piles">
        <div className="deck kit-stock">
          {center.stock === null ? null : center.stock > 0 ? (
            center.drawMove ? (
              <button
                type="button"
                className="pile-button"
                aria-label={`Draw a card (${center.stock} left)`}
                onClick={() => send(center.drawMove!)}
              >
                <PlayingCard
                  back
                  size="table"
                  style={
                    {
                      "--depth": Math.min(6, Math.ceil(center.stock / 8)),
                    } as React.CSSProperties
                  }
                />
              </button>
            ) : (
              <PlayingCard
                back
                size="table"
                style={
                  {
                    "--depth": Math.min(6, Math.ceil(center.stock / 8)),
                  } as React.CSSProperties
                }
              />
            )
          ) : (
            <div className="empty-slot">Empty</div>
          )}
          {center.stock !== null && (
            <small>{center.stockLabel ?? `${center.stock} to draw`}</small>
          )}
        </div>
        {center.held && (
          <div className="held-card">
            <PlayingCard
              card={center.held}
              size="table"
              won
              data-flip={center.held.id}
              data-from=".kit-stock"
            />
            <small>
              {center.heldLabel ? named(center.heldLabel, names) : "Drawn"}
            </small>
          </div>
        )}
        {center.spread && (
          <div className="pile pile-spread-area">
            {center.discard.length + (center.spreadHidden ?? 0) ? (
              <SpreadPile
                cards={center.discard}
                hidden={center.spreadHidden ?? 0}
                takeable={center.spread.cards}
                onTake={(id) => send({ type: center.spread!.type, card: id })}
              />
            ) : (
              <div className="empty-slot">
                {center.discardLabel ? "" : "Discards"}
              </div>
            )}
            <small>
              {center.discardLabel
                ? named(center.discardLabel, names)
                : `${center.discardCount} in the pile`}
            </small>
          </div>
        )}
        {center.faceDown && (
          <div className="pile">
            {center.discardCount ? (
              <div className="pile-stack">
                {Array.from(
                  { length: Math.min(3, center.discardCount) },
                  (_, i) => (
                    <div
                      key={`${center.discardCount}-${i}`}
                      className="pile-card"
                      style={{ "--i": i } as React.CSSProperties}
                    >
                      <PlayingCard back size="table" />
                    </div>
                  ),
                )}
              </div>
            ) : (
              <div className="empty-slot">Pile</div>
            )}
            <small>
              {center.discardLabel
                ? named(center.discardLabel, names)
                : `${center.discardCount} in the pile`}
            </small>
          </div>
        )}
        {!center.noDiscard && !center.spread && !center.faceDown && (
          <div className="pile">
            {top.length ? (
              <div className="pile-stack">
                {top.map((c, i) => {
                  const isTop = i === top.length - 1;
                  const card = (
                    <PlayingCard card={c} size="table" data-flip={c.id} />
                  );
                  return (
                    <div
                      key={c.id}
                      className="pile-card"
                      style={{ "--i": i } as React.CSSProperties}
                    >
                      {isTop && center.takeMove ? (
                        <button
                          type="button"
                          className="pile-button"
                          aria-label={`Take the discard pile (${center.discardCount})`}
                          onClick={() => send(center.takeMove!)}
                        >
                          {card}
                        </button>
                      ) : (
                        card
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="empty-slot">
                {center.discardLabel ? "" : "Discards"}
              </div>
            )}
            <small>
              {center.discardLabel
                ? named(center.discardLabel, names)
                : `${center.discardCount} in the pile`}
              {center.note ? ` · ${named(center.note, names)}` : ""}
            </small>
          </div>
        )}
      </div>
    );
  }
  return null;
}

/** How far a pressed card has to travel before it's a drag and not a tap. */
const DRAG_START = 8;

/**
 * A solitaire layout: stock, turned cards, free cells, foundations, then the columns. Tap a card and
 * it goes to its best place; drag it (with the cards on it) to put it exactly where you want.
 */
function SolitaireArea({
  center,
  send,
}: {
  center: Extract<Center, { kind: "solitaire" }>;
  send: (move: Record<string, unknown>) => void;
}) {
  const can = new Set(center.tap?.cards ?? []);
  const cols = center.columns.length;
  const drop = center.drop ?? null;
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: string;
    pointer: number;
    x: number;
    y: number;
    /** The pressed card and the ones lying on it: they travel together. Empty until it's a drag. */
    els: HTMLElement[];
    over: HTMLElement | null;
  } | null>(null);
  /** A drag ends with a click on the card that was dragged: that one isn't a tap. */
  const dragged = useRef(false);

  /** The place under the pointer: a foundation or free cell, or the column in line with it, however short. */
  const placeAt = (x: number, y: number): HTMLElement | null => {
    const places = [...(area.current?.querySelectorAll<HTMLElement>("[data-drop]") ?? [])];
    const columns = places.filter((p) => p.dataset.drop!.startsWith("column"));
    const top = Math.min(...columns.map((p) => p.getBoundingClientRect().top));
    if (y >= top - 4) {
      const near = columns
        .map((p) => ({ p, r: p.getBoundingClientRect() }))
        .map(({ p, r }) => ({ p, off: Math.abs(x - (r.left + r.width / 2)), reach: r.width * 0.75 }))
        .sort((a, b) => a.off - b.off)[0];
      return near && near.off <= near.reach ? near.p : null;
    }
    return (
      places.find((p) => {
        if (p.dataset.drop!.startsWith("column")) return false;
        const r = p.getBoundingClientRect();
        return x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4;
      }) ?? null
    );
  };
  const mark = (place: HTMLElement | null) => {
    const d = drag.current;
    if (!d || d.over === place) return;
    d.over?.classList.remove("drop-over");
    place?.classList.add("drop-over");
    d.over = place;
  };
  const press = (e: React.PointerEvent<HTMLButtonElement>, id: string) => {
    if (!drop || drag.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag.current = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, els: [], over: null };
    // Thin strips of overlapped cards: keep hold of the card once the pointer leaves it.
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const pull = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.els.length) {
      if (Math.hypot(dx, dy) < DRAG_START) return;
      const el = e.currentTarget;
      d.els = [el];
      if (el.parentElement?.classList.contains("sol-col"))
        for (let next = el.nextElementSibling; next; next = next.nextElementSibling) d.els.push(next as HTMLElement);
      d.els.forEach((x) => x.classList.add("dragging"));
    }
    d.els.forEach((x) => (x.style.translate = `${dx}px ${dy}px`));
    const place = placeAt(e.clientX, e.clientY);
    mark(place === e.currentTarget.closest("[data-drop]") ? null : place);
  };
  const letGo = (e: React.PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const place = d.over;
    mark(null);
    drag.current = null;
    if (!d.els.length) return; // Never moved: it's a tap, and the click that follows handles it.
    dragged.current = true;
    setTimeout(() => (dragged.current = false), 300);
    const offset = d.els[0]!.style.translate;
    const settle = () =>
      d.els.forEach((x) => {
        x.style.translate = "";
        x.classList.remove("dragging");
      });
    if (!cancelled && place && drop) {
      // Let the glide to the new place start from where the cards were let go.
      for (const x of d.els) {
        const host = x.querySelector<HTMLElement>("[data-flip]");
        if (host) glideFrom(host.dataset.flip!, host.getBoundingClientRect());
      }
      settle();
      const [to, index] = place.dataset.drop!.split(":");
      send({ type: drop.type, card: d.id, to, index: Number(index) });
      return;
    }
    // Dropped nowhere, or back where it came from: slide home.
    settle();
    if (!reducedMotion()) d.els.forEach((x) => x.animate([{ translate: offset, zIndex: 20 }, { translate: "0px 0px", zIndex: 20 }], { duration: 160, easing: EASE_OUT }));
  };

  const tapCard = (c: KCard, last: boolean, i: number, place?: string) =>
    can.has(c.id) ? (
      <button
        key={c.id}
        type="button"
        className={`sol-card${last ? " last" : ""}`}
        style={{ "--i": i } as React.CSSProperties}
        aria-label={`Move the ${c.kind === "pip" ? c.rank : "card"}`}
        data-drop={place}
        onPointerDown={(e) => press(e, c.id)}
        onPointerMove={pull}
        onPointerUp={(e) => letGo(e)}
        onPointerCancel={(e) => letGo(e, true)}
        onClick={() => {
          if (dragged.current) {
            dragged.current = false;
            return;
          }
          send({ type: center.tap!.type, card: c.id });
        }}
      >
        <PlayingCard card={c} size="table" data-flip={c.id} />
      </button>
    ) : (
      <span
        key={c.id}
        className={`sol-card${last ? " last" : ""}`}
        style={{ "--i": i } as React.CSSProperties}
        data-drop={place}
      >
        <PlayingCard card={c} size="table" data-flip={c.id} />
      </span>
    );
  const slot = (label: string, key: string, place?: string) => (
    <div role="group" key={key} className="sol-slot" aria-label={label} data-drop={place}>
      <span>{label}</span>
    </div>
  );
  const SUIT_MARKS = ["♠", "♥", "♦", "♣"];
  return (
    <div className={`sol${drop ? " draggable" : ""}`} ref={area} style={{ "--cols": cols } as React.CSSProperties}>
      <div className="sol-top">
        {center.stock !== null && (
          <div className="sol-stock">
            {center.stock > 0 ? (
              center.drawMove ? (
                <button
                  type="button"
                  className="sol-card"
                  aria-label={`Turn the stock (${center.stock} left)`}
                  onClick={() => send(center.drawMove!)}
                >
                  <PlayingCard back size="table" />
                </button>
              ) : (
                <PlayingCard back size="table" />
              )
            ) : center.drawMove ? (
              <button
                type="button"
                className="sol-slot again"
                aria-label="Turn the pile over"
                onClick={() => send(center.drawMove!)}
              >
                <span>↻</span>
              </button>
            ) : (
              slot("", "stock-empty")
            )}
            {center.stockLabel && <small>{center.stockLabel}</small>}
          </div>
        )}
        {center.stock !== null && (
          <div className="sol-waste">
            {center.waste.map((c, i) =>
              tapCard(c, i === center.waste.length - 1, i),
            )}
          </div>
        )}
        {center.cells && (
          <div className="sol-cells">
            {center.cells.map((c, i) =>
              c ? tapCard(c, true, 0, drop ? `cell:${i}` : undefined) : slot("", `cell-${i}`, drop ? `cell:${i}` : undefined),
            )}
          </div>
        )}
        <div className="sol-found">
          {center.foundations.map((c, i) =>
            c ? (
              <span key={i} className="sol-card" data-drop={drop?.foundations ? `foundation:${i}` : undefined}>
                <PlayingCard card={c} size="table" data-flip={c.id} />
              </span>
            ) : (
              slot(center.foundationLabels?.[i] ?? SUIT_MARKS[i] ?? "", `f-${i}`, drop?.foundations ? `foundation:${i}` : undefined)
            ),
          )}
        </div>
      </div>
      <div className="sol-cols">
        {center.columns.map((col, ci) => (
          <div role="group" key={ci} className="sol-col" aria-label={`Column ${ci + 1}`} data-drop={drop ? `column:${ci}` : undefined}>
            {col.down === 0 && col.up.length === 0 && slot("", `col-${ci}`)}
            {Array.from({ length: col.down }, (_, i) => (
              <span key={`d${i}`} className="sol-card down">
                <PlayingCard back size="table" />
              </span>
            ))}
            {col.up.map((c, i) => tapCard(c, i === col.up.length - 1, i))}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Piles in a cross round the stock, corners on the diagonals (Kings in the Corner).
 *
 * Each pile grows away from the stock, every card showing: the first card sits next to the middle and
 * each newer one lies a little further out (the top and corner piles upward, the bottom and bottom
 * corners downward, the sides outward). Going up or to the left, the earlier card is laid over the
 * newer one, so each card shows its own top-left corner. With `layout: "row"` (Spite and Malice) a
 * pile is still its top card with the bottom card peeking out above.
 */
const AREAS = ["n", "e", "s", "w", "nw", "ne", "se", "sw"];
const CROSS_FAN = ["up", "right", "down", "left", "up", "up", "down", "down"] as const;

function CrossArea({
  center,
  send,
}: {
  center: Extract<Center, { kind: "cross" }>;
  send: (move: Record<string, unknown>) => void;
}) {
  const row = center.layout === "row";
  return (
    <div className={`cross${row ? " row" : ""}`}>
      <div role="group" className="cross-stock" aria-label={`${center.stock} to draw`}>
        {center.stock > 0 ? <PlayingCard back size="table" /> : <div className="sol-slot" />}
        <small>{center.stock ? `${center.stock} to draw` : "None to draw"}</small>
      </div>
      {center.piles.map((p, i) => {
        const top = p.cards[p.cards.length - 1];
        const bottom = p.cards.length > 1 ? p.cards[0] : null;
        const dir = CROSS_FAN[i] ?? "down";
        // Laid in order, a later card is painted over an earlier one. Going up or left the earlier
        // card must be the one on top, so those piles are written out the other way round.
        const laid = p.cards.map((c, k) => ({ c, k }));
        if (dir === "up" || dir === "left") laid.reverse();
        const body = top && !row ? (
          <>
            <span className="cross-fan" data-dir={dir} style={{ "--n": p.cards.length } as React.CSSProperties}>
              {laid.map(({ c, k }) => (
                <span key={c.id} className="cross-card" style={{ "--k": k } as React.CSSProperties}>
                  <PlayingCard card={c} size="table" data-flip={c.id} />
                </span>
              ))}
            </span>
            {p.note && <small className="cross-count">{p.note}</small>}
          </>
        ) : top ? (
          <>
            {bottom && (
              <span className="cross-under">
                <PlayingCard card={bottom} size="table" />
              </span>
            )}
            <span className="cross-top">
              <PlayingCard card={top} size="table" data-flip={top.id} />
            </span>
            {p.cards.length > 2 && <small className="cross-count">{p.cards.length}</small>}
            {p.note && <small className="cross-count">{p.note}</small>}
          </>
        ) : (
          <div className="sol-slot">
            <span>{p.empty ?? ""}</span>
          </div>
        );
        return p.move ? (
          <button
            key={i}
            type="button"
            className={`cross-pile can${bottom ? " deep" : ""}`}
            style={center.layout === "row" ? undefined : { gridArea: AREAS[i] }}
            aria-label={p.label}
            onClick={() => send(p.move!)}
          >
            {body}
          </button>
        ) : (
          <div role="group" key={i} className={`cross-pile${bottom ? " deep" : ""}`} style={center.layout === "row" ? undefined : { gridArea: AREAS[i] }} aria-label={p.label}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

/** A pegging track: a lane per side, holes every five, the back peg and the front peg. */
function ScoreTrack({
  track,
  view,
  names,
}: {
  track: NonNullable<KitView["track"]>;
  view: KitView;
  names: string[];
}) {
  const at = (n: number) => `${(Math.min(n, track.to) / track.to) * 100}%`;
  return (
    <div role="group" className="score-track" aria-label="The board">
      {track.pegs.map((p, i) => (
        <div
          key={i}
          className={`track-lane${p.seats.includes(view.me) ? " us" : ""}`}
        >
          <span className="track-name">{sideName(p.seats, names)}</span>
          <div
            className="track-bar"
            style={{ "--holes": track.to / 5 } as React.CSSProperties}
          >
            <span className="peg back" style={{ left: at(p.back) }} />
            <span className="peg front" style={{ left: at(p.value) }} />
          </div>
          <strong>{p.value}</strong>
        </div>
      ))}
    </div>
  );
}

/** Cards laid out in rows and columns in front of a player (Golf); null is face down. */
function CardGrid({
  grid,
  size,
  tap,
  send,
}: {
  grid: { cols: number; cards: (KCard | null)[]; empty?: number[] };
  size: "mini" | "table";
  tap?: { type: string; cells: number[] } | null;
  send?: (move: Record<string, unknown>) => void;
}) {
  return (
    <div role="group"
      className={`card-grid ${size}`}
      style={{ "--cols": grid.cols } as React.CSSProperties}
      aria-label="Cards on the table"
    >
      {grid.cards.map((c, i) => {
        const blank = grid.empty?.includes(i);
        const face = blank ? (
          <span className={`grid-empty ${size}`} />
        ) : c ? (
          <PlayingCard card={c} size={size} data-flip={c.id} />
        ) : (
          <PlayingCard back size={size} />
        );
        return tap?.cells.includes(i) && send ? (
          <button
            key={i}
            type="button"
            className="grid-cell pile-button"
            aria-label={
              blank ? `Empty space ${i + 1}` : c ? `Your card ${i + 1}` : `Your face-down card ${i + 1}`
            }
            onClick={() => send({ type: tap.type, index: i })}
          >
            {face}
          </button>
        ) : (
          <span key={i} className="grid-cell">
            {face}
          </span>
        );
      })}
    </div>
  );
}


/** The spread-out discard pile. It stays a fixed size however long it gets: past a dozen cards
 * the cards shrink and split into up to three rows, and each row packs its cards tighter so
 * the whole pile fits, leaving every card's corner showing. A long pile used to wrap row after
 * row, push the table taller than the window and hide everyone's melds (issue #134). */
function SpreadPile({
  cards,
  hidden,
  takeable,
  onTake,
}: {
  cards: KCard[];
  hidden: number;
  takeable: string[];
  onTake: (id: string) => void;
}) {
  const total = cards.length + hidden;
  const rows = total <= 12 ? 1 : total <= 30 ? 2 : 3;
  const per = Math.ceil(total / rows);
  const slots: (KCard | null)[] = [...cards, ...Array.from({ length: hidden }, () => null)];
  const chunks = Array.from({ length: rows }, (_, r) => slots.slice(r * per, r * per + per)).filter((c) => c.length);
  return (
    <div className={`pile-spread${total > 12 ? " dense" : ""}`} style={{ "--n": total } as React.CSSProperties}>
      {chunks.map((row, r) => (
        <div key={r} className="pile-spread-row" style={{ "--k": row.length } as React.CSSProperties}>
          {row.map((c, i) =>
            !c ? (
              <span key={`hidden-${r}-${i}`} className="spread-card">
                <PlayingCard back size="table" />
              </span>
            ) : takeable.includes(c.id) ? (
              <button
                key={c.id}
                type="button"
                className="spread-card pile-button"
                aria-label="Take the pile from here"
                onClick={() => onTake(c.id)}
              >
                <PlayingCard card={c} size="table" data-flip={c.id} />
              </button>
            ) : (
              <span key={c.id} className="spread-card">
                <PlayingCard card={c} size="table" data-flip={c.id} />
              </span>
            ),
          )}
        </div>
      ))}
    </div>
  );
}

/** Melds in a row: each meld a little fan of cards with its label. */
function MeldRow({
  melds,
  size,
  names,
}: {
  melds: Meld[];
  size: "mini" | "table";
  names: string[];
}) {
  return (
    <div className={`kit-melds ${size}`}>
      {melds.map((m, i) => (
        <div role="group" key={i} className="kit-meld" aria-label={m.label ?? "Meld"}>
          <div className="kit-meld-cards">
            {m.cards.map((c) => (
              <PlayingCard key={c.id} card={c} size={size} data-flip={c.id} />
            ))}
          </div>
          {m.label && <small>{named(m.label, names)}</small>}
        </div>
      ))}
    </div>
  );
}

/** Partnership melds (Canasta): yours and theirs, each under the team's names. */
function TeamMelds({
  melds,
  view,
  names,
}: {
  melds: Meld[];
  view: KitView;
  names: string[];
}) {
  const mine = (view.me % 2) as 0 | 1;
  return (
    <div className="kit-team-melds">
      {([mine, (1 - mine) as 0 | 1] as const).map((team) => {
        const list = melds.filter((m) => m.owner === team);
        return (
          <section key={team} className={team === mine ? "us" : "them"}>
            <h3>{sideName([team, team + 2], names)}</h3>
            {list.length ? (
              <MeldRow melds={list} size="mini" names={names} />
            ) : (
              <p className="fine">No melds yet</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

