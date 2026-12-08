import { openRoom, RoomError, type ChatMessage, type Room } from "@journey-to-code/rooms/client";
import { TableChat, type ChatProps } from "./Chat";
import { TableChatFeed } from "./TableChatFeed";
import { useTableChat } from "./tableChat";
import type { RoomDoc } from "@journey-to-code/rooms/server";
import { cleanSettings, partnerOf, personaFor, pickPersonas, seatsOf, teamOf, type Seat, type SeatView, type TableSettings } from "@journey-to-code/rules";
import TextField from "@open-parlor/ui/zubra-ui/text-field.zb";
import { applyDeck, deckAtTable, prefersOwnDeck, savedDeck, type TableDeck } from "@journey-to-code/decks";
import { TableDeckPicker } from "./TableDeck";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { lobby } from "./lobbyApi";
import { loadSavedName, saveName, saveTableSettings } from "./storage";
import { Rematch } from "./Rematch";
import { Table } from "./Table";
import { useTable, type Move } from "./useTable";
import type { PalaceMove, PalaceView } from "@journey-to-code/palace";
import { PalaceTable } from "./palace/PalaceTable";
import { isBoardGame, isKitGame, isSportGame, isWordGame, kitGame, type BoardView, type KitView, type SportView } from "@journey-to-code/games";
import { ARCADE_LIST, GAME_LIST } from "./GamePicker";
import type { FlownView, LiveView } from "./arcade/ArcadeTable";
import { isLiveArcade } from "./arcade/live";
import { lazyScreen } from "./offline/lazy";
import { GameTable } from "./kit/GameTable";
import { OnlineTable, TablePlayers, TableSettingsFields, TurnTimerField, type TablePlayersValue } from "./TableSettings";
import { TableTime } from "./board/SeatClock";
import { TurnClock } from "./TurnClock";
import { seatAtTable, sharesDevice, type SeatSight } from "./kit/sameDevice";
import { SECONDS, secondBase, secondRoom } from "./second";
import { usesCards } from "./categories";
import { ShareQr } from "./ShareQr";

// An arcade game at a table: fetched when one is opened, like every other kind of table.
const LiveArcade = lazyScreen(() => import("./arcade/ArcadeTable").then((m) => m.LiveArcade));

type Summary = { game?: string; rules: string; scores?: { points: number }[]; hand?: number; finished?: number[] };
type AnyRoom = Room<unknown, unknown, Summary>;
type SpadesRoom = Room<SeatView, Move, Summary>;
type Info = { game?: string; rules?: string } | null;
const gameOf = (doc: RoomDoc<Summary>): string => {
  const g = (doc as { info?: Info }).info?.game ?? doc.summary?.game;
  return g === "palace" || isKitGame(g) || isLiveArcade(g) ? g! : "spades";
};
/** Whether a table's game is over, by its summary (as the server's moderation tells). */
const finishedSummary = (summary: unknown) => {
  const s = summary as { phase?: string; over?: boolean } | null | undefined;
  return s?.phase === "finished" || s?.over === true;
};
/** Seats by compass point in spades and other four-seat partnership games; numbered otherwise. */
const seatLabel = (game: string, i: number) => (game === "spades" ? SEAT_LABELS[i]! : `Seat ${i + 1}`);

const SEAT_LABELS = ["South", "West", "North", "East"];
/** Someone else at this device, at this table: which of the device's extra people they are, their own room, and their seat. */
interface Beside {
  n: number;
  room: AnyRoom;
  seat: number;
}
/** How long a board waits before it turns to the next person at this device, as at a table shared in practice. */
const HANDOVER_MS = 900;
const WATCHING = "You're watching: the computer plays this seat.";

/** A family table on the server: sit down, invite people, fill seats with bots, then play. */
export function RoomTable({ id, onLeave, onOpenTable }: { id: string; onLeave: () => void; /** Another table: the next game with the same people. */ onOpenTable?: (id: string) => void }) {
  // The table's chat (tableChat.tsx): opened before its feed is drawn, and followed whatever the table shows.
  const talk = useTableChat(id);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  return (
    <>
      <TableChatFeed id={id} onMessages={setMessages} />
      <TableScreen id={id} onLeave={onLeave} onOpenTable={onOpenTable} messages={messages} say={talk.say} />
    </>
  );
}

function TableScreen({ id, onLeave, onOpenTable, messages, say }: { id: string; onLeave: () => void; onOpenTable?: (id: string) => void; messages: ChatMessage[]; say: (text: string) => Promise<string | null> }) {
  const room: AnyRoom = useMemo(() => openRoom<unknown, unknown, Summary>(id), [id]);
  const [doc, setDoc] = useState<RoomDoc<Summary> | null>(null);
  const [mySeat, setMySeat] = useState<Seat | null>(null);
  const [view, setView] = useState<unknown>(null);
  const [viewVersion, setViewVersion] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  // Seats whose chat this device has hidden.
  const [hidden, setHidden] = useState<number[]>([]);
  // Someone without a seat watches. At a table of computer players they look over one seat's
  // shoulder and see its hand. At a table with people they see the table from one seat's side and
  // nobody's hand (the server's watch view), if the parlor's host lets people watch.
  const [watchSeat, setWatchSeat] = useState(0);
  const overShoulder = mySeat === null && !!doc?.watchable;
  const fromTheSide = mySeat === null && !!doc?.started && !doc.watchable;
  const source: Seat | "watch" | null = overShoulder ? (watchSeat as Seat) : fromTheSide ? "watch" : mySeat;
  const watching = overShoulder || (fromTheSide && view !== null);
  const seat = watching ? (watchSeat as Seat) : mySeat;

  useEffect(() => {
    room
      .info()
      .then((info) => {
        setDoc(info);
        setMySeat(info.seat as Seat | null);
      })
      .catch((e) => (e instanceof RoomError && e.status === 404 ? setMissing(true) : setProblem(String(e.message ?? e))));
    const off = room.onRoom((next) => setDoc((prev) => ({ ...prev, ...next }) as RoomDoc<Summary>));
    // A phone that slept has a stale idea of the server's clock: ask again when it wakes.
    const woke = () => document.visibilityState === "visible" && void room.syncClock().catch(() => {});
    document.addEventListener("visibilitychange", woke);
    return () => {
      off();
      document.removeEventListener("visibilitychange", woke);
      room.close();
    };
  }, [room]);

  // The table's deck dresses every card on the page while this table is open: the same cards for
  // everyone here, unless this browser's owner always wants their own (set in the card designer).
  const tableDeck = (doc?.deck ?? null) as TableDeck | null;
  const deckKey = tableDeck ? JSON.stringify(tableDeck) : "";
  useEffect(() => {
    const dress = () => applyDeck(document.documentElement, deckAtTable(tableDeck, savedDeck(), prefersOwnDeck()));
    dress();
    // Choosing another deck in the designer's tab changes the cards here at once.
    window.addEventListener("storage", dress);
    return () => {
      window.removeEventListener("storage", dress);
      applyDeck(document.documentElement, savedDeck());
    };
  }, [deckKey]);

  useEffect(() => {
    if (source === null) return;
    setView(null);
    return room.onView(source, (doc) => {
      setView(doc.view);
      setViewVersion(doc.version ?? null);
    });
  }, [room, source]);

  // More than one person at this device (second.ts), in a game with nothing to hide: each has a
  // room and a seat of their own, and the screen shows the table of whichever of them is to move.
  const shares = doc !== null && sharesDevice(gameOf(doc));
  const [beside, setBeside] = useState<Beside[]>([]);
  const besideNow = useRef(beside);
  besideNow.current = beside;
  useEffect(() => {
    if (!shares) return;
    let live = true;
    // Coming back to the table (a reload, a phone that slept): find the seats this device already has.
    void (async () => {
      const found: Beside[] = [];
      for (let n = 1; n <= SECONDS; n++) {
        const second = secondRoom<unknown, unknown, Summary>(id, n);
        const info = await second.info().catch(() => null);
        if (live && info && info.seat !== null) found.push({ n, room: second, seat: info.seat });
        else second.close();
      }
      if (live) setBeside((now) => [...now.filter((b) => !found.some((f) => f.n === b.n)), ...found].sort((a, b) => a.n - b.n));
    })();
    return () => {
      live = false;
      besideNow.current.forEach((b) => b.room.close());
    };
  }, [id, shares]);
  const [besideViews, setBesideViews] = useState<Record<number, unknown>>({});
  const besideKey = beside.map((b) => `${b.n}:${b.seat}`).join(",");
  useEffect(() => {
    setBesideViews({});
    const offs = beside.map((b) => b.room.onView(b.seat, (doc) => setBesideViews((was) => ({ ...was, [b.seat]: doc.view }))));
    return () => offs.forEach((off) => off());
  }, [besideKey]);
  // A seat beside yours can be taken away before the deal too (the host removed them, or the lobby freed it).
  const besideGone = doc !== null && !doc.started ? beside.filter((b) => !doc.seats[b.seat]?.name).map((b) => b.n).join(",") : "";
  useEffect(() => {
    if (!besideGone) return;
    for (const b of besideNow.current.filter((b) => besideGone.split(",").includes(String(b.n)))) {
      b.room.info().then((info) => {
        if (info.seat !== null) return;
        b.room.close();
        setBeside((now) => now.filter((other) => other.n !== b.n));
      }, () => undefined);
    }
  }, [besideGone]);
  /** This device's seats, its own first. */
  const locals = mySeat === null ? [] : [mySeat as number, ...beside.map((b) => b.seat)];
  const [here, setHere] = useState<number | null>(null);
  const at = here !== null && locals.includes(here) ? here : mySeat;
  const sights = { ...besideViews, ...(mySeat !== null && view ? { [mySeat]: view } : {}) } as Record<number, SeatSight | undefined>;
  const next = at !== null && locals.length > 1 ? seatAtTable(sights, locals, at) : at;
  const turning = doc !== null && isBoardGame(gameOf(doc));
  useEffect(() => {
    if (next === null || next === at) return;
    const timer = setTimeout(() => setHere(next), turning ? HANDOVER_MS : 0);
    return () => clearTimeout(timer);
  }, [next, at, turning]);

  // Your seat can be taken away before the deal (the host removed you, or you went quiet at an open
  // table). The public seats say so; check with the server before believing it.
  const seatGone = mySeat !== null && doc !== null && (doc.started ? Boolean(doc.seats[mySeat]?.bot) : !doc.seats[mySeat]?.name);
  useEffect(() => {
    if (!seatGone) return;
    room.info().then((info) => {
      if (info.seat !== null) return;
      setMySeat(null);
      setProblem("You're no longer seated at this table.");
    }, () => undefined);
  }, [room, seatGone]);

  // At an open table, waiting: keep telling the lobby you're still here, or it frees your seat for
  // someone else. A phone that slept may have lost its seat, so look again when the page comes back.
  const waiting = Boolean(doc?.open) && !doc?.started && mySeat !== null;
  useEffect(() => {
    if (!waiting) return;
    const here = () => {
      if (document.visibilityState === "hidden") return;
      lobby.here(id).catch(() => undefined);
      // The people beside you are waiting too.
      for (const b of besideNow.current) lobby.here(id, b.n).catch(() => undefined);
    };
    const back = () => {
      if (document.visibilityState === "hidden") return;
      room.info().then((info) => {
        if (info.seat !== null || info.started) return void here();
        setMySeat(null);
        setProblem("You were away a while, so your seat was freed for someone else. Sit back down if one's still open.");
      }, () => undefined);
    };
    // Closing the tab gives the seat back straight away, rather than after the lobby notices the quiet.
    const gone = () => {
      navigator.sendBeacon?.(`/rooms/${encodeURIComponent(id)}/stand`);
      for (const b of besideNow.current) navigator.sendBeacon?.(`${secondBase(b.n)}/rooms/${encodeURIComponent(id)}/stand`);
    };
    here();
    const timer = setInterval(here, 20_000);
    document.addEventListener("visibilitychange", back);
    addEventListener("pagehide", gone);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
      removeEventListener("pagehide", gone);
    };
  }, [room, id, waiting]);

  if (missing) {
    return (
      <main className="setup lobby">
        <h1>No table here</h1>
        <p>There's no table with the code {id}. Check the link, or start a new one.</p>
        <button type="button" className="primary" onClick={onLeave}>
          Back
        </button>
      </main>
    );
  }
  if (!doc) return <main className="setup lobby"><p>Finding the table…</p></main>;
  // The parlor's host closed this table (the admin app): nothing more can happen here.
  if (doc.closed) {
    return (
      <main className="setup lobby">
        <h1>This table is closed</h1>
        <p>{doc.closed}</p>
        <button type="button" className="primary" onClick={onLeave}>
          Back
        </button>
      </main>
    );
  }

  const chat: ChatProps = {
    messages: hidden.length ? messages.filter((m) => !hidden.includes(m.seat)) : messages,
    mySeat,
    send: say,
  };
  const game = gameOf(doc);
  const names = Object.fromEntries(doc.seats.map((s, i) => [i, s.name ?? seatLabel(game, i)])) as Record<Seat, string>;

  // The table's settings, which anyone seated can change mid-game.
  const tableSettings = mySeat === null ? undefined : {
    value: cleanSettings((doc as { settings?: unknown }).settings),
    change: async (next: TableSettings) => {
      // Opponents and pace are remembered for the next table; a turn timer belongs to this one.
      saveTableSettings({ skill: next.skill, pace: next.pace });
      await room.settings(next);
    },
  };
  // Every table gets the same countdown, on whichever seat the server's deadline names, and its
  // settings offer the turn timer.
  // The other players, for the ⚙︎ sheet. Anyone can hide someone's chat on their own device. At a
  // table that is or was open to everyone, its host can mute and remove.
  const hosting = doc.host != null && doc.host === mySeat;
  const players: TablePlayersValue = {
    players: doc.seats.flatMap((s, i) => (locals.includes(i) || !s.name ? [] : [{ seat: i, name: s.name, bot: s.bot, hidden: hidden.includes(i), muted: Boolean(doc.muted?.includes(i)) }])),
    hide: (seat, hide) => setHidden((was) => (hide ? [...was, seat] : was.filter((s) => s !== seat))),
    mute: hosting ? (seat, muted) => lobby.mute(id, seat, muted) : undefined,
    remove: hosting ? (seat) => lobby.remove(id, seat) : undefined,
  };
  // A game's own clocks (a chess clock at each seat) count from when the last move was made, by the
  // server's clock. The room says when that was and the view says what the clocks read then; they
  // arrive separately, so the time is only passed on once the two are about the same move.
  const time = { since: doc.moved != null && (viewVersion === null || viewVersion === doc.version) ? doc.moved : null, now: room.serverNow };
  const online = (table: React.ReactNode) => (
    <OnlineTable.Provider value={true}>
      <TablePlayers.Provider value={players}>
        <TableTime.Provider value={time}>{table}</TableTime.Provider>
        {/* At the end: the next game, with the same people. */}
        {onOpenTable && finishedSummary(doc.summary) && <Rematch id={id} seated={mySeat !== null} settings={(doc as { settings?: unknown }).settings} onOpen={onOpenTable} />}
        {doc.paused && (
          <p className="paused-banner" role="status" data-testid="paused">
            The host paused this game{doc.paused.reason ? `: ${doc.paused.reason}` : "."} Nobody can play until it is resumed.
          </p>
        )}
        <TurnClock deadline={doc.deadline} mySeat={(locals.length > 1 ? at : mySeat) as Seat | null} now={room.serverNow} />
      </TablePlayers.Provider>
    </OnlineTable.Provider>
  );

  // A watcher's taps don't play: the computer plays every seat.
  const act = watching ? () => Promise.resolve<string | null>(WATCHING) : (move: unknown) => room.act(move).then(() => null, (e: Error) => e.message);
  const banner = watching ? (
    <div className="banner watching">
      <label>
        👀 Watching {overShoulder ? "over" : "from"}{" "}
        <select value={watchSeat} onChange={(e) => setWatchSeat(Number(e.target.value))}>
          {doc.seats.map((s, i) => (
            <option key={i} value={i}>
              {s.name ?? seatLabel(game, i)}
            </option>
          ))}
        </select>
        {overShoulder ? "’s shoulder" : "’s side"}
      </label>
      {!overShoulder && <span className="hint">Hands are hidden</span>}
    </div>
  ) : null;

  if (doc.started && seat !== null && view) {
    // An arcade game played live: everyone on the same side, no turns and so no turn clock.
    if (isLiveArcade(game)) {
      const live = view as LiveView | FlownView;
      const names = doc.seats.map((s, i) => s.name ?? seatLabel(game, i));
      // Someone watching gives no orders; a seat that is theirs does.
      return <LiveArcade view={{ ...live, seat }} table={id} seat={seat} flying={!watching} names={names} serverNow={room.serverNow} act={watching ? () => Promise.resolve() : (move) => room.act(move)} onLeave={onLeave} />;
    }
    if (isKitGame(game)) {
      // With more than one person at this device, the table shown and played is that of whoever's
      // move it is: the device's own player, or one of the people beside them, each through their own room.
      const together = locals.length > 1;
      const second = together && at !== mySeat ? beside.find((b) => b.seat === at && besideViews[b.seat]) : undefined;
      const shown = second ? besideViews[second.seat] : view;
      const names = doc.seats.map((s, i) => s.name ?? seatLabel(game, i));
      const actAs = (move: unknown) => {
        const mover = second?.room ?? room;
        const sight = shown as SeatSight;
        // After a hole, a frame or a game of a match, one press moves everyone here on: they have
        // all seen the same scores on the same screen.
        const movesOn = together && !!sight.result && !sight.over;
        return mover.act(move).then(
          () => {
            if (movesOn) for (const other of [room, ...beside.map((b) => b.room)]) if (other !== mover) void other.act(move).catch(() => undefined);
            return null;
          },
          (e: Error) => e.message,
        );
      };
      const label = (doc as { label?: string }).label ?? `Table ${id}`;
      return online(
        <GameTable
          // The watch view looks on from the first seat; turn it to the side being watched from.
          view={fromTheSide ? { ...(view as KitView | BoardView | SportView), me: seat } : (shown as KitView | BoardView | SportView)}
          watching={watching}
          names={names}
          act={together ? actAs : act}
          onLeave={onLeave}
          banner={
            banner ??
            (together ? (
              <div className="banner">
                <label>
                  {label} · at this device:{" "}
                  <select value={at ?? 0} onChange={(e) => setHere(Number(e.target.value))} aria-label="Whose table this screen shows">
                    {locals.map((s) => (
                      <option key={s} value={s}>
                        {names[s]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : (
              <div className="banner">{label}</div>
            ))
          }
          chat={chat}
          settings={tableSettings}
          together={together}
        />,
      );
    }
    if (game === "palace") {
      return online(
        <PalaceTable
          view={view as PalaceView}
          seat={seat}
          watching={watching}
          names={doc.seats.map((s, i) => s.name ?? seatLabel(game, i))}
          act={act as (move: PalaceMove) => Promise<string | null>}
          onLeave={onLeave}
          banner={banner ?? <div className="banner">Table {id}</div>}
          chat={chat}
          settings={tableSettings}
        />,
      );
    }
    // Spades asks its room to act: a watcher's room refuses.
    const spades = (watching ? { ...room, act: () => Promise.reject(new Error(WATCHING)) } : room) as unknown as SpadesRoom;
    const turned = fromTheSide ? ({ ...(view as SeatView), seat, team: teamOf(seat), partner: partnerOf(seat), teamSeats: seatsOf(teamOf(seat)) } as SeatView) : (view as SeatView);
    return online(<PlayingTable room={spades} view={turned} seat={seat} names={names} onLeave={onLeave} code={id} chat={chat} settings={tableSettings} banner={banner} watching={watching} />);
  }
  if (overShoulder) {
    return (
      <main className="setup lobby">
        <p>Pulling up a chair…</p>
      </main>
    );
  }

  // Leaving an open table before the deal gives the seat back, so nobody waits on an empty chair.
  const leave = () => {
    if (waiting) {
      void room.stand().catch(() => undefined);
      for (const b of beside) void b.room.stand().catch(() => undefined);
    }
    onLeave();
  };
  return <Lobby room={room} doc={doc} mySeat={mySeat} onSat={setMySeat} beside={beside} onBeside={setBeside} shares={shares} problem={problem} setProblem={setProblem} onLeave={leave} chat={chat} settings={tableSettings} />;
}

function PlayingTable(props: {
  room: SpadesRoom;
  view: SeatView;
  seat: Seat;
  names: Record<Seat, string>;
  onLeave: () => void;
  code: string;
  chat: ChatProps;
  settings?: { value: TableSettings; change: (next: TableSettings) => Promise<void> };
  banner?: ReactNode;
  watching?: boolean;
}) {
  const table = useTable({
    view: props.view,
    seat: props.seat,
    watching: props.watching,
    act: (move) =>
      props.room.act(move).then(
        () => null,
        (e: Error) => e.message,
      ),
  });
  return (
    <Table
      table={table}
      names={props.names}
      onLeave={props.onLeave}
      banner={props.banner ?? <div className="banner">Table {props.code}</div>}
      chat={props.chat}
      settings={props.settings}
    />
  );
}

function Lobby(props: {
  room: AnyRoom;
  doc: RoomDoc<Summary>;
  mySeat: Seat | null;
  onSat: (seat: Seat) => void;
  /** The other people at this device who have a seat here, and whether this game lets a device seat more than one. */
  beside: Beside[];
  onBeside: (next: Beside[]) => void;
  shares: boolean;
  problem: string | null;
  setProblem: (p: string | null) => void;
  onLeave: () => void;
  chat: ChatProps;
  settings?: { value: TableSettings; change: (next: TableSettings) => Promise<void> };
}) {
  const { room, doc, mySeat } = props;
  const game = gameOf(doc);
  const arcade = isLiveArcade(game);
  const about = ARCADE_LIST.find((g) => g.id === game) ?? GAME_LIST.find((g) => g.id === game) ?? GAME_LIST[0]!;
  const partners = game === "spades" || (isKitGame(game) && kitGame(game)!.teams);
  const info = (doc as { info?: Info }).info;
  const [name, setName] = useState(loadSavedName);
  const [copied, setCopied] = useState(false);
  const { beside, onBeside } = props;
  /** The name of the next person to sit down beside you. */
  const [other, setOther] = useState("");
  const link = typeof location === "undefined" ? "" : `${location.origin}${location.pathname}?table=${room.id}`;
  const full = doc.seats.every((s) => s.bot || s.name);

  const attempt = (work: () => Promise<unknown>) => {
    props.setProblem(null);
    work().catch((e: Error) => props.setProblem(e.message));
  };

  async function share() {
    const text = `Pull up a chair: join my ${about.name} table ${about.emoji}`;
    try {
      if (navigator.share) await navigator.share({ title: about.name, text, url: link });
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      /* the person closed the share sheet */
    }
  }

  return (
    <main className="setup lobby">
      <TableChat {...props.chat} />
      <header className="setup-head">
        <div className="suits" aria-hidden>
          {game === "spades" ? "♠ ♥ ♣ ♦" : about.emoji}
        </div>
        <h1>{doc.label ?? `${about.name} · Table ${room.id}`}</h1>
        <p>
          {doc.open && !doc.started ? `An open table: anyone in the parlor can take a seat, and it ${usesCards(game) ? "deals" : "starts"} as soon as every seat is taken. ` : ""}
          {doc.started ? "This game has started." : doc.locked ? (mySeat !== null ? `Your tournament match. ${usesCards(game) ? "Deal" : "Start"} when you're ready; the game waits for whoever's turn it is.` : "A tournament match. The seats are set.") : arcade ? "Everyone at the table plays the same game, on the same side, at the same time. Fill empty seats with bots." : game === "palace" ? "First one out wins. Fill empty seats with bots." : partners ? "Partners sit across from each other." : `${about.blurb}. Fill empty seats with bots.`}
          {info?.rules ? ` ${info.rules}.` : ""}
        </p>
      </header>

      {mySeat === null && !doc.started && (
        <TextField label={game === "spades" ? "Your spades name" : "Your name"} required value={name} maxlength={20} autocomplete="nickname" onValueChange={(e: CustomEvent<string>) => setName(e.detail)} />
      )}

      <ol className="seats" aria-label="Seats">
        {doc.seats.map((s, i) => {
          const mine = mySeat === i;
          const empty = !s.bot && !s.name;
          return (
            <li key={i} className={`seat-row ${partners ? `team-${i % 2 === 0 ? "a" : "b"}` : ""} ${mine ? "mine" : ""}`}>
              <span className="where">{seatLabel(game, i)}</span>
              <strong>
                {s.bot ? `${s.name} (bot)` : (s.name ?? "Empty")}
                {/* The blurbs describe how they play spades. */}
                {game === "spades" && s.bot && s.name && personaFor(s.name).blurb && <small className="blurb">{personaFor(s.name).blurb}</small>}
              </strong>
              {mine && <em>you</em>}
              {beside.some((b) => b.seat === i) && <em>at this device</em>}
              {!doc.started && !doc.locked && beside.some((b) => b.seat === i) && (
                <button
                  type="button"
                  className="link"
                  onClick={() =>
                    attempt(async () => {
                      const second = beside.find((b) => b.seat === i)!;
                      await second.room.stand();
                      second.room.close();
                      onBeside(beside.filter((b) => b !== second));
                    })
                  }
                >
                  Stand up
                </button>
              )}
              {!mine && doc.open && !doc.started && doc.host === i && <em>host</em>}
              {doc.muted?.includes(i) && <em>muted</em>}
              {doc.open && !doc.started && mySeat !== null && doc.host === mySeat && !mine && !s.bot && s.name && (
                <button
                  type="button"
                  className="link danger"
                  onClick={() => {
                    if (window.confirm(`Remove ${s.name} from the table? They won't be able to sit back down here.`)) attempt(() => lobby.remove(room.id, i));
                  }}
                >
                  Remove
                </button>
              )}
              {!doc.started && !doc.locked && empty && mySeat === null && (
                <button
                  type="button"
                  className="secondary small"
                  disabled={!name.trim()}
                  onClick={() =>
                    attempt(async () => {
                      saveName(name.trim());
                      const { seat } = await room.sit(i, name.trim());
                      props.onSat(seat as Seat);
                    })
                  }
                >
                  Sit here
                </button>
              )}
              {!doc.started && !doc.locked && empty && mySeat !== null && (
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    // A random partner from the roster, not one already at the table.
                    const taken = doc.seats.flatMap((s) => (s.bot && s.name ? [s.name] : []));
                    const [pick] = pickPersonas(1, Math.random, taken);
                    void attempt(() => room.addBot(i, pick?.name));
                  }}
                >
                  Add a bot
                </button>
              )}
              {!doc.started && !doc.locked && s.bot && mySeat !== null && (
                <button type="button" className="link" onClick={() => attempt(() => room.removeBot(i))}>
                  Remove
                </button>
              )}
            </li>
          );
        })}
      </ol>

      {props.shares && mySeat !== null && !doc.started && !doc.locked && !full && beside.length < SECONDS && (
        <section className="house-block" aria-label="Someone else at this device">
          <TextField label="Someone else at this device" value={other} maxlength={20} onValueChange={(e: CustomEvent<string>) => setOther(e.detail)} />
          <button
            type="button"
            className="secondary small"
            onClick={() =>
              attempt(async () => {
                const free = doc.seats.findIndex((s) => !s.bot && !s.name);
                const n = Array.from({ length: SECONDS }, (_, i) => i + 1).find((k) => !beside.some((b) => b.n === k))!;
                const second = secondRoom<unknown, unknown, Summary>(room.id, n);
                try {
                  const { seat } = await second.sit(free, other.trim() || `Player ${free + 1}`);
                  onBeside([...beside, { n, room: second, seat }].sort((a, b) => a.n - b.n));
                  setOther("");
                } catch (e) {
                  second.close();
                  throw e;
                }
              })
            }
          >
            Seat them here
          </button>
          <p className="fine">They take a seat of their own and share this screen with you: it shows the table of whoever's move it is. Everyone else plays from their own device.</p>
        </section>
      )}

      {!doc.started && props.settings && doc.seats.length > 1 && !arcade && (
        <section className="house-block" aria-label="Turn timer">
          <TurnTimerField settings={props.settings.value} onChange={(next) => attempt(() => props.settings!.change(next))} />
        </section>
      )}
      {/* A deck is for a game played with cards: not a board, dice, words, a table sport, or Mahjong's tiles. */}
      {usesCards(game) && <TableDeckPicker table={room.id} deck={(doc.deck ?? null) as TableDeck | null} canChoose={!doc.started && mySeat !== null} onProblem={props.setProblem} />}
      {!doc.started && props.settings && doc.seats.some((s) => s.bot) && (
        <section className="house-block" aria-label="Computer players">
          <TableSettingsFields settings={props.settings.value} onChange={(next) => attempt(() => props.settings!.change(next))} />
        </section>
      )}
      {!doc.started && (
        <>
          {!doc.locked && (
            <button type="button" className="secondary" onClick={share}>
              {copied ? "Link copied" : "Invite people"}
            </button>
          )}
          {!doc.locked && <ShareQr url={link} label={`A QR code for this ${about.name} table`} what="Point a phone's camera here to join this table" />}
          {mySeat !== null && !doc.locked && doc.seats.length > 1 && !full && (
            <button type="button" className="secondary" aria-pressed={Boolean(doc.open)} onClick={() => attempt(() => lobby.setOpen(room.id, !doc.open))}>
              {doc.open ? "Close the table (invited people only)" : "Open the table to everyone"}
            </button>
          )}
          {mySeat !== null && (
            <button type="button" className="primary deal" disabled={!full} onClick={() => attempt(() => room.start())}>
              {full ? (usesCards(game) ? "Deal" : "Start the game") : doc.open ? "Waiting for players…" : "Waiting for every seat"}
            </button>
          )}
        </>
      )}
      {doc.started && mySeat === null && doc.summary?.scores && (
        <p className="rules-summary">
          Hand {doc.summary.hand} · {doc.summary.scores[0]!.points} to {doc.summary.scores[1]!.points}
        </p>
      )}
      {props.problem && <p className="error">{props.problem}</p>}
      <button type="button" className="link" onClick={props.onLeave}>
        Leave
      </button>
    </main>
  );
}
