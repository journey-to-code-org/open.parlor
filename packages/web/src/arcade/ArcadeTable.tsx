// The arcade table: any arcade game, played in this browser. You have seat 0 and computer players
// the rest. The game runs at its own rate whatever the screen's (a fixed step, caught up a few ticks
// at a time), is drawn from its view on a canvas, and stops while the page is hidden or paused.
//
// A game that is steered (Shitstorm) is played with the keys and a finger on the field. A game that
// builds on a grid (Tower of Ryan) says so in its view (`build`), and gets a shop under the field: pick
// something and tap a square to build it, or tap what stands there to upgrade or sell it. A game
// with things to buy that are built nowhere (Chip Stack) says so too (`market`): its field is
// shorter, a tap on it is a tap, and everything on offer is listed underneath.
import { gridOf, onRoad } from "./tower/hexgrid";
import { arcadeGame, points, recorder, SHAPESTORM_SHIP_PICK_TICKS, shortly, type ArcadeBuild, type ArcadeGameId, type ArcadeLog, type ArcadeMarket, type ArcadeView } from "@journey-to-code/games";
import { useEffect, useMemo, useRef, useState } from "react";
import { loadFeedbackSettings, saveFeedbackSettings } from "../feedback/sounds";
import { loadAimAssist, loadArcadeBest, loadArcadeHouse, loadAutofire, loadName, saveArcadeBest, saveName, type ArcadeRules } from "../storage";
import { boardOf, OFF_THE_BOARD, sendRun, sendToLeaders, type HouseRun } from "./scores";
import { leadersHere, raceUrl, sendOn } from "../leaders";
import { wants3d } from "../display";
import { controlsFor, freshPadMap, shapestormPad, type ShapestormPads } from "./controls";
import { claimPad, padPoller } from "./pad";
import { padFocus } from "./padFocus";
import { createPredictor, type Frame } from "./predict";
import { SiegeTable } from "../siege/SiegeTable";
import { mountArcadeSheets, type SheetsProps } from "../solid/arcade/Sheets";
import { LiveSolidIsland } from "../wifi/island";
import { arcadeSays } from "./flavour";
import { hasArcade3d, loadArcade3d, type Arcade3d } from "./scene3d";
import { createArcadeScreen, toneOf, type ArcadePointer } from "./screen";
import { createShapestormScreen, holdShapestormMusic, stopShapestormMusic } from "./shapes/paint";
import { recordShapestormDaily, shapestormStreak } from "./shapes/daily";
import { createStormTally, settleStormFeats } from "./shapes/feats";
import { loadShapestormShip } from "./shapes/ships";
import { createPinballScreen } from "./pinball/paint";
import { loadPinballFriends } from "./pinball/friends";
import { loadPaint, PAINTS } from "./shapes/colours";
import { coachDone as stormCoachDone, coachedAlready as stormCoached, createShapestormCoach } from "./shapes/coach";
import { ShopIcon } from "./tower/ShopIcon";
import { RunCounter, tallyLines } from "./tower/looks";
import { bestKey, bestLine, bestWave, reachWave, settleFeats } from "./tower/feats";
import { coachDone, coachNow, saveCoach } from "./tower/coach";
import { dropUnfinished, keepIfBest, keepUnfinished, recordDaily } from "./tower/runs";
import { shareCard } from "./tower/sharecard";
import { lookMotion } from "./bulwark-look";
import { arcadeAudio, notes, sample, setArcadeSound, wakeArcadeSound } from "./sounds";
import { createTowerSfx, setTowerVolume, towerVolume } from "./tower/sfx";
import { clearAscension } from "./tower/climb";
import { aimedPower, buildableOf, roadPlacing, wildBuild, type WildBuild } from "./tower/ground";
import { roomNamed } from "../room/names";

import { holdStormMusic, setStormMusicOn, stormMusic, wakeStormMusic } from "./storm/music";
import { loadStormMode, playingStormRules, stormLook, stormSongNow } from "./storm/mode";
import { stormPlace, stormSong } from "./storm/place";
import NumberTicker from "@open-parlor/ui/zubra-ui/number-ticker.zb";
import { useSteadyHeight } from "../steady";

/** What the server's room says of an arcade game played live (see the server's arcade.ts). */
export interface LiveView {
  live: true;
  game: ArcadeGameId;
  seats: number;
  seat: number;
  rate: number;
  /** The whole game, as the arcade game itself keeps it. */
  arcade: unknown;
  /** Thousandths of a tick the game is behind (or, below zero, ahead of) the time it was reached. */
  owed: number;
  /** When it was reached, by the server's clock (ms); 0 before the first move. */
  at: number;
  /** How many of each seat's orders have been carried out. */
  done: number[];
  over: boolean;
}
/**
 * A game played live at a table on the server, with other people. The server's game is the real
 * one: this page is handed all of it every so often, plays it forward itself in between (the game
 * is deterministic), and sends its own orders to the table. An order shows here at once, and is
 * put back on top of each newer game from the server until the server's own count says it landed.
 */
export interface LiveDriver {
  seat: number;
  names: string[];
  /** The newest view from the room, and a number that changes when it does. */
  view: () => LiveView;
  version: () => number;
  serverNow: () => number;
  /** `gaps`: how many ticks each order waited after the one before it. */
  send: (inputs: unknown[], gaps: number[]) => Promise<unknown>;
}

/**
 * A game flown live at a table (Shitstorm): the server plays the one real game and says, over a
 * socket, what every seat's controls did on each tick. This page starts from the game as it stood
 * when it joined and plays every tick it is told of, so it sees the very same game a moment behind;
 * all it sends is what its own controls are doing.
 */
export interface StreamDriver {
  /** The table, which is where the socket is: /live/<table>. */
  table: string;
  /** The seat this page flies, or null when it only watches. */
  seat: number | null;
  names: string[];
  /** How the game came out, when the room already knows: a page that arrives after the end has no game to join. */
  result: { score: number; stage: string; scores: number[]; ticks: number } | null;
}

interface Props {
  game: ArcadeGameId;
  rules: ArcadeRules;
  seats: number;
  seed: number;
  autofire: boolean;
  /** A housemate's run being taken on: this is their seed, and that is their score. */
  rival?: { name: string; score: number };
  /** Nobody flies: the computer does, as well as it can, and you watch. Nothing is kept or posted. */
  watch?: boolean;
  /** A run kept on this device, watched again exactly as it was played (with `watch`): every command in it, tick by tick. */
  replay?: { log: ArcadeLog<unknown> };
  /** A run left part-way (Tower of Ryan): played up to where it was, at once, then carried on from there. */
  resume?: { log: ArcadeLog<unknown> };
  /** Played live at a table on the server, instead of here. */
  live?: LiveDriver;
  /** Flown live at a table on the server. */
  stream?: StreamDriver;
  /** Back to the game's setup screen. */
  onLeave: () => void;
}

/** What the corners show. The score is written straight to the page, as it changes most ticks. */
/** Tower of Ryan's named fields, for the share card (the game's own names, from games 0.1.53). */
const MAP_NAMES: Record<string, string> = { valley: "Long Valley", caves: "Three Caves", shortcut: "The Short Cut", tangle: "The Tangle" };

/** How long something picked to place stays picked with nothing placed. */
const BUILD_IDLE_MS = 12_000;

interface Hud {
  stage: string;
  lives: number;
  stats: ArcadeView["pilots"][number]["stats"];
  build: WildBuild | null;
  market: ArcadeMarket | null;
}
interface Ending {
  score: number;
  best: number;
  isBest: boolean;
  /** Ended part-way, from the pause sheet: it counts as it stood. */
  early?: boolean;
  stage: string;
  time: string;
  scores: number[];
  /** Tower of Ryan: the best wave, the feats this run did, and the one it came closest to. */
  notes?: string[];
}
/** What the house made of the run: still on its way, kept or not, or never got there. */
type Posted = { state: "sending" } | { state: "failed" } | { state: "done"; kept: boolean; best: number; place: number; top: HouseRun[] };

/** Whether this game was last switched to 3-D or to flat on this device; null when it never has been. */
function loadArcadeDepth(game: ArcadeGameId): boolean | null {
  try {
    const saved = localStorage.getItem(`cardroom:arcade3d:${game}`);
    return saved === "on" ? true : saved === "off" ? false : null;
  } catch {
    return null;
  }
}

/** Gold and lives, counted by Zubra. `from` stays at the first number, so a later change counts from where it was. */
function CountingNumber({ value, prefix = "" }: { value: number; prefix?: string }) {
  const from = useRef(value);
  const motion = lookMotion();
  return <NumberTicker value={value} from={from.current} duration={motion === 0 ? 0 : motion < 1 ? 140 : 220} prefix={prefix} />;
}

/** The computer players: steady, and not quite perfect. */
const WINGMAN = { skill: 0.75, sloppy: 0.04 };
/** The one that is watched: as good as the computer gets. */
const ACE = { skill: 1, sloppy: 0 };
const clock = (ticks: number, rate: number) => `${Math.floor(ticks / rate / 60)}:${String(Math.floor(ticks / rate) % 60).padStart(2, "0")}`;

/** How often saved-up orders go to the table, and how many at once (the server takes no more). */
const SEND_EVERY_MS = 350;
const SEND_AT_MOST = 24;

/** 1st, 2nd, 3rd, 4th… */
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

export function ArcadeTable({ game: id, rules, seats, seed, autofire, rival, watch, replay, resume, live: table, stream, onLeave }: Props) {
  // At a table on the server, either way: the game is everyone's, so no pause, no second go, no score of one's own.
  const shared = !!table || !!stream;
  const game = arcadeGame(id)!;
  const canvas = useRef<HTMLCanvasElement>(null);
  // The rails above and below the field keep their tallest height, so badges and second lines coming and going never resize the field.
  const steadyTop = useSteadyHeight<HTMLDivElement>(0.25);
  const steadyLow = useSteadyHeight<HTMLDivElement>(0.25);
  // The 3-D scene's canvas lies under the field's own, which then only draws what goes over it.
  const glCanvas = useRef<HTMLCanvasElement>(null);
  const gl = useRef<Arcade3d | null>(null);
  /** Whether the frame just drawn was the 3-D scene's: where a tap lands depends on it. */
  const solid = useRef(false);
  // This game's own choice on this device, where one has been made with the 3D switch; until then
  // it follows the setting the tables share (⚙︎ at any of them: "The table is drawn").
  const [depth, setDepth] = useState(() => loadArcadeDepth(id) ?? wants3d(id));
  const depthRef = useRef(depth);
  depthRef.current = depth;
  const says = (text: string) => arcadeSays(id, text);
  const scoreEl = useRef<HTMLElement>(null);
  const bankEl = useRef<HTMLElement>(null);
  const [run, setRun] = useState(0);
  const [paused, setPaused] = useState(false);
  const [ending, setEnding] = useState<Ending | null>(null);
  // Ending the run part-way from the pause sheet (it counts), and counting it as it stands when leaving.
  const endHere = useRef<(() => void) | null>(null);
  const leaveNow = useRef<(() => void) | null>(null);
  // This run's place on the parlor's leaderboard, to send a friend to race (leaders.ts), and how the sending went.
  const [race, setRace] = useState<{ id: string; kept: boolean } | null>(null);
  // A finished run waiting for a name to go on the leaderboard under.
  const [askName, setAskName] = useState(false);
  const awaitingName = useRef<((name: string) => void) | null>(null);
  const [challenged, setChallenged] = useState<string | undefined>(undefined);
  /** Tower of Ryan's run, counted as it goes, for the end card; the best wave before it, and whether it's been beaten yet. */
  const runCounter = useRef(new RunCounter());
  const bestBefore = useRef({ key: "", wave: 0, beaten: false });
  /** A moment worth a word over the field (a new best wave), and until when. */
  const [toast, setToast] = useState<string | null>(null);
  const [house] = useState(() => (shared ? null : loadArcadeHouse()));
  const [posted, setPosted] = useState<Posted | null>(null);
  const [hud, setHud] = useState<Hud>({ stage: "", lives: 0, stats: [], build: null, market: null });
  // Building: what is picked in the shop, and which square is picked out on the field.
  const [pick, setPick] = useState<string | null>(null);
  // Tower of Ryan played at twice the speed (never at a table; never while a boss is on the field).
  const [fast, setFast] = useState(false);
  const fastRef = useRef(false);
  fastRef.current = fast;
  // The keys, shown with "?".
  const [keysShown, setKeysShown] = useState(false);
  // On a touchscreen, where a tower would go and what it'd reach, before it's built: a second tap on the same hex builds it.
  const [aimed, setAimed] = useState<[number, number] | null>(null);
  // Shapestorm's first flight on this device: a tip at a time (shapes/coach.ts).
  const [stormTip, setStormTip] = useState<string | null>(null);
  const aimedRef = useRef<[number, number] | null>(null);
  aimedRef.current = aimed;
  useEffect(() => setAimed(null), [pick]);
  /** A mouse (and so, most likely, a keyboard): the keys are offered. */
  const keyboard = typeof matchMedia === "function" && matchMedia("(pointer: fine)").matches;
  /** One more each time something is placed, so the time to place the next starts again. */
  const [placed, setPlaced] = useState(0);
  /** Tower of Ryan's sounds for the buttons round the field: made as they play, like its others. */
  const uiSound = useMemo(() => (id === "bulwark" ? createTowerSfx(arcadeAudio) : null), [id]);
  const [volume, setVolume] = useState(towerVolume);
  const [chosen, setChosen] = useState<[number, number] | null>(null);
  const pointing = useRef<{ pick: string | null; chosen: [number, number] | null; hover: [number, number] | null }>({ pick: null, chosen: null, hover: null });
  /** Whether a controller is moving the cursor on the grid (so it's drawn, with or without anything picked). */
  const padCursor = useRef(false);
  /** Chip Stack: the item a controller has picked out in the shop. */
  const [shopPick, setShopPick] = useState<string | null>(null);
  pointing.current.pick = pick;
  pointing.current.chosen = chosen;
  const [sound, setSound] = useState(() => loadFeedbackSettings().sound);
  const [best, setBest] = useState(() => loadArcadeBest(id, rules, seats));
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  // Shapestorm aims at the mouse from your ship: where the field is on the page, and where the ship is on it.
  const shipAt = useRef<[number, number] | null>(null);
  // Iceberg Ahead! (pinball): whether a ball is waiting on the plunger (a finger then pulls it back, not a flipper).
  const ballReady = useRef(false);
  // ...and the shapes on it, for aim assist on a thumb or a controller.
  const targetsAt = useRef<{ x: number; y: number }[]>([]);
  const controls = useMemo(() => controlsFor(id, { autofire: () => autofire, bounds: () => canvas.current?.getBoundingClientRect() ?? null, ship: () => shipAt.current, targets: () => targetsAt.current, assist: loadAimAssist, ready: () => ballReady.current }), [id, autofire]);

  useEffect(() => {
    const el = canvas.current!;
    const normal = game.normalize(rules);
    if (id === "skyfire") {
      // The house's own mode brings its own look and sounds; anything else is played as the game has it.
      playingStormRules(rules);
      void loadStormMode().then(() => playingStormRules(rules));
    }
    // Play again: a new game from a new seed, unless a housemate's run is being taken on, which is always the same game.
    // A kept run watched again plays its own seed every time.
    const playing = run === 0 || rival || replay ? seed : Math.floor(Math.random() * 2 ** 31);
    let state = table ? structuredClone(table.view().arcade) : game.newGame(normal, seats, playing);
    const mySeat = table?.seat ?? stream?.seat ?? 0;
    // Flown at a table: the server's game as this page plays it (predict.ts), and the socket it comes over.
    const flight = stream ? createPredictor(game, stream.seat) : null;
    flight?.reset(state, 0, Array.from({ length: seats }, () => game.idle));
    let serverOver = false;
    let joined = false;
    let socket: WebSocket | null = null;
    let again: ReturnType<typeof setTimeout> | undefined;
    const endOf = (result: { score: number; stage: string; scores: number[]; ticks: number }) => {
      over = true;
      setEnding({ score: result.score, best: 0, isBest: false, stage: result.stage, time: clock(result.ticks, game.rate), scores: result.scores });
    };
    /** How the server's own game stands, as far as this page has been told. */
    const standing = () => {
      const sum = game.summary(flight!.real);
      return { score: sum.score, stage: game.view(flight!.real).stage, scores: sum.scores, ticks: sum.ticks };
    };
    function connect() {
      if (!stream || !flight || !live) return;
      const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/live/${encodeURIComponent(stream.table)}`);
      socket = ws;
      ws.onmessage = (e) => {
        const m = JSON.parse(String(e.data)) as { snap?: unknown; tick?: number; inputs?: unknown[]; over?: boolean; f?: Frame[] };
        if (m.snap) {
          flight.reset(m.snap, m.tick ?? 0, m.inputs ?? []);
          state = m.snap;
          joined = true;
          serverOver = !!m.over;
        } else if (m.f) flight.told(m.f);
        if (m.over) serverOver = true;
      };
      ws.onclose = (e) => {
        if (!live || over) return;
        // No game in the air at this table: it ended, or the server lost it.
        if (e.code === 4404) return endOf(stream.result ?? (joined ? standing() : { ...standing(), stage: "Lost in the storm" }));
        again = setTimeout(connect, 1000);
      };
    }
    /**
     * Shapestorm: the ship chosen on this device goes in with the controls for the game's opening
     * moments, so a live table or a daily run (whose rules don't say it) flies it too.
     */
    const myShip = id === "shapestorm" ? loadShapestormShip() : null;
    function withShip(input: unknown): unknown {
      if (!myShip || !input || typeof input !== "object") return input;
      return ((state as { tick?: number }).tick ?? 0) <= SHAPESTORM_SHIP_PICK_TICKS ? { ...(input as object), ship: myShip } : input;
    }
    /** One frame of a game that is flown: my controls out, the server's ticks in, and the game to draw. */
    function fly() {
      // As the server will take them: the same controls, said the same way.
      const out = flight!.frame(game.input(withShip(controls.read())));
      if (out.send && socket?.readyState === 1) socket.send(out.send);
      state = out.state;
      for (let i = 0; i < out.played; i++) {
        frame++;
        screen.settle();
        gl.current?.settle();
      }
      screen.hear(out.events as Parameters<typeof screen.hear>[0], false, 0);
      gl.current?.hear(out.events as Parameters<typeof screen.hear>[0]);
      if (serverOver && !flight!.behind && !over) {
        state = flight!.real;
        endOf(standing());
      }
    }
    // Live: every seat holding still, which is all this page knows of anyone else between the server's words.
    const held = (): { n: number }[] => {
      const seen = (state as { seen?: number[] }).seen ?? [];
      return Array.from({ length: seats }, (_, seat) => ({ ...(game.idle as object), n: seen[seat] ?? 0 }));
    };
    /** One of my orders carried out on the game here, as the server will: this seat's next, in a tick of its own. */
    const carryOut = (order: { gap: number }, spaced = true) => {
      for (let i = 0; spaced && i < order.gap; i++) game.step(state, held());
      const inputs = held();
      inputs[mySeat] = { ...order, n: inputs[mySeat]!.n + 1 };
      game.step(state, inputs);
    };
    // My orders the server has not said it carried out, oldest first; and those not sent yet.
    let pending: { gap: number }[] = [];
    let outbox: { gap: number }[] = [];
    let sinceOrder = 0;
    let landedBefore = table ? (table.view().done[mySeat] ?? 0) : 0;
    let lastRead = -1;
    let seenVersion = -1;
    /** Take up the server's newest game: played forward to now, with my own orders that have not landed put back on top. */
    function adopt() {
      if (!table) return;
      const v = table.view();
      seenVersion = table.version();
      state = structuredClone(v.arcade);
      const landed = (v.done[mySeat] ?? 0) - landedBefore;
      if (landed > 0) pending = pending.slice(landed);
      landedBefore = v.done[mySeat] ?? 0;
      const behind = v.at ? Math.max(0, table.serverNow() - v.at) : 0;
      let ticks = Math.min(v.rate * 5, Math.floor((behind * v.rate + v.owed) / 1000));
      while (ticks-- > 0) game.step(state, held());
      for (const order of pending) carryOut(order);
      owed = 0;
      if (v.over && !over) {
        over = true;
        const sum = game.summary(state);
        setEnding({ score: sum.score, best: 0, isBest: false, stage: game.view(state).stage, time: clock(sum.ticks, game.rate), scores: sum.scores });
      }
    }
    let sending = false;
    const post = table
      ? setInterval(() => {
          if (sending || !outbox.length || over) return;
          const batch = outbox.splice(0, SEND_AT_MOST);
          sending = true;
          table.send(batch, batch.map((o) => o.gap)).then(
            () => (sending = false),
            () => {
              // The table never got these: they are nobody's orders now.
              sending = false;
              pending = pending.filter((o) => !batch.includes(o));
            },
          );
        }, SEND_EVERY_MS)
      : null;
    // The run is written down as it is played, for the house to play back.
    const rec = recorder(game, seats);
    // Shapestorm, flown here for the first time: the controls, a tip at a time.
    // Shapestorm's feats: counted for the pilot at this screen, in a run of their own.
    const stormTally = id === "shapestorm" && !watch && !replay && !stream ? createStormTally(mySeat) : null;
    const coachStorm = id === "shapestorm" && run === 0 && !watch && !replay && !table && !stream && !stormCoached() && !(rules as { pacifism?: boolean }).pacifism ? createShapestormCoach(typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches) : null;
    let stormTipNow: string | null = null;
    // A run left part-way: played up to where it was before the first frame (and written down again as it goes).
    const resuming = run === 0 && resume && !table && !stream ? resume.log : null;
    if (resuming) {
      const held: unknown[] = Array.from({ length: seats }, () => game.idle);
      let at = 0;
      for (let tick = 0; tick < resuming.ticks && !game.view(state).over; tick++) {
        while (at < resuming.changes.length && resuming.changes[at]![0] <= tick) {
          const [, seat, input] = resuming.changes[at++]!;
          if (seat >= 0 && seat < seats) held[seat] = input;
        }
        game.step(state, rec.tick([...held]));
      }
    }
    // Tower of Ryan's run as it goes, kept now and then, to pick up again if the page is closed.
    const keepsGoing = id === "bulwark" && !table && !stream && !watch && !replay;
    let keptAt = 0;
    const keepNow = () => {
      if (!keepsGoing || over) return;
      const wave = Number(/Wave (\d+)/.exec(game.view(state).stage ?? "")?.[1] ?? 0);
      if (wave >= 1) keepUnfinished({ rules: normal, seats, seed: playing, log: rec.log, wave, at: Date.now() });
    };
    let live = true;
    setPosted(null);
    setRace(null);
    setAskName(false);
    awaitingName.current = null;
    setChallenged(undefined);
    // Words that name a seat ({0}, as Tower of Ryan's raids and the traitor's reveal do) are written with names.
    // Pinball: the others at the table are friends on this device taking turns, or computer players.
    const pinballFriends = id === "pinball" && seats > 1 && !table && !stream && !watch && !replay && loadPinballFriends();
    const seatNames = (table ?? stream)?.names ?? Array.from({ length: seats }, (_, i) => (pinballFriends ? `Player ${i + 1}` : i === 0 ? "You" : `Computer ${i}`));
    // Shapestorm: your paint job (a feat's reward), on your screen only.
    const myPaint = id === "shapestorm" ? loadPaint().colour : "";
    const screen = id === "pinball" ? createPinballScreen(el, (text) => roomNamed(says(text), seatNames)) : id === "shapestorm" ? createShapestormScreen(el, game.view(state).field, (text) => roomNamed(says(text), seatNames), () => (controls as { pads?: () => ShapestormPads }).pads?.() ?? { move: null, aim: null }, () => mySeat, () => myPaint) : createArcadeScreen(el, game.view(state).field, (text) => roomNamed(says(text), seatNames), id);
    screen.resize();
    gl.current?.reset();
    controls.clear();
    runCounter.current.clear();
    if (id === "bulwark") {
      const key = bestKey(rules as never);
      bestBefore.current = { key, wave: bestWave(key), beaten: false };
    }
    setEnding(null);
    setPaused(false);
    setChosen(null);
    pointing.current.hover = null;
    let over = false;
    let frame = 0;
    let last = performance.now();
    let owed = 0;
    let hudKey = "";
    let sung = false;
    let raf = 0;
    const stepMs = 1000 / game.rate;

    function liveTick() {
      const read = controls.read() as { n: number; cmd?: string };
      if (read.n !== lastRead && read.cmd && read.cmd !== "none") {
        lastRead = read.n;
        // How long since my last order goes with it, so the table can space them as they were given.
        const order = { ...read, gap: Math.min(sinceOrder, 30) };
        sinceOrder = 0;
        pending.push(order);
        outbox.push(order);
        carryOut(order, false);
      } else {
        lastRead = read.n;
        sinceOrder++;
        game.step(state, held());
      }
      const seen = game.view(state);
      const heard = seen.events;
      if (id === "bulwark") runCounter.current.see(seen.things, heard, Number(/Wave (\d+)/.exec(seen.stage ?? "")?.[1] ?? 0));
      screen.hear(heard, false, 0);
      screen.settle();
      gl.current?.hear(heard);
      gl.current?.settle();
    }

    // A kept run watched again: its commands, as they were given.
    const replayHeld: unknown[] = Array.from({ length: seats }, () => game.idle);
    let replayAt = 0;
    let replayTick = 0;
    function tick() {
      if (table) return liveTick();
      let inputs: unknown[];
      if (replay) {
        const changes = replay.log.changes;
        while (replayAt < changes.length && changes[replayAt]![0] <= replayTick) {
          const [, seat, input] = changes[replayAt++]!;
          if (seat >= 0 && seat < seats) replayHeld[seat] = input;
        }
        replayTick++;
        inputs = [...replayHeld];
      } else {
        inputs = [watch ? game.bot(state, 0, ACE) : withShip(controls.read())];
        // Pinball with friends on this device: they take turns at the same controls.
        if (id === "pinball" && !watch && pinballFriends) for (let seat = 1; seat < seats; seat++) inputs.push(inputs[0]);
        // Shapestorm on the sofa: each controller picked up after the first flies the next ship; the rest are computer pilots.
        for (let seat = 1; seat < seats; seat++) inputs.push((id === "shapestorm" && !watch ? shapestormPad(seat) : null) ?? game.bot(state, seat, WINGMAN));
      }
      game.step(state, rec.tick(inputs));
      if (keepsGoing && rec.log.ticks - keptAt >= game.rate * 5) {
        keptAt = rec.log.ticks;
        keepNow();
      }
      const view = game.view(state);
      stormTally?.see(view);
      if (coachStorm) {
        const tip = coachStorm.see((inputs[mySeat] ?? null) as { dx: number; dy: number; aim: number } | null, view.events, mySeat);
        if (tip !== stormTipNow) {
          stormTipNow = tip;
          setStormTip(tip);
        }
      }
      if (id === "bulwark") {
        const wave = Number(/Wave (\d+)/.exec(view.stage ?? "")?.[1] ?? 0);
        runCounter.current.see(view.things, view.events, wave);
        // A new best wave: kept as it's reached, and said once a run, over the field.
        if (!watch && view.events.some((e) => e.kind === "wave") && reachWave(bestBefore.current.key, wave) && bestBefore.current.wave > 0 && !bestBefore.current.beaten) {
          bestBefore.current.beaten = true;
          setToast(`New best wave! ${wave}`);
          notes([659, 784, 1046]);
        }
      }
      screen.hear(view.events, false, 0);
      screen.settle();
      gl.current?.hear(view.events);
      gl.current?.settle();
      if (view.over) {
        over = true;
        finish(view, false);
      }
    }

    // Whether a run here counts (as a best, on the leaderboard, in the house): not one watched,
    // played back, or a shared table's.
    const countsHere = !watch && !replay && !table && !stream;
    let counted = false;

    /** The run over, or (early) ended here part-way: kept as a best, sent on, and the end card shown. */
    function finish(view: ArcadeView, early: boolean) {
      if (keepsGoing) dropUnfinished();
      const sum = game.summary(state);
      // A game that was only watched is nobody's run: it is not anyone's best, and it is posted nowhere.
      counted = true;
      const isBest = !watch && saveArcadeBest(id, rules, seats, sum.score);
      const now = loadArcadeBest(id, rules, seats);
      setBest(now);
      // Tower of Ryan: how this run stands against the best wave, the feats it did, and what's next.
      let towerNotes: string[] | undefined;
      if (id === "bulwark" && !watch) {
        const wave = Number(/Wave (\d+)/.exec(view.stage ?? "")?.[1] ?? 0);
        const tally = runCounter.current.tally(wave, view.build?.built ?? []);
        const feats = settleFeats(tally, rules as never);
        // Kept to be watched again, if it's the best yet here; the daily run's day remembered.
        const kept = keepIfBest(bestBefore.current.key, { rules: normal, seats, seed: playing, log: rec.log, wave, score: sum.score, at: Date.now() });
        const day = (rules as { id?: string; day?: string }).id === "daily" ? (rules as { day?: string }).day : undefined;
        if (day) recordDaily(day, wave);
        towerNotes = [
          bestLine(wave, bestBefore.current.wave),
          ...feats.earned.map((f) => `New feat: ${f.label}. ${f.hint}`),
          feats.next ? `Next feat: ${feats.next.feat.label} (${Math.round(feats.next.near * 100)}% there). ${feats.next.feat.hint}` : null,
          `Feats: ${feats.done} of ${feats.of}.`,
          kept ? "Kept as your best run here: watch it again from the setup page." : null,
        ].filter((x): x is string => !!x);
      }
      // Shapestorm: the feats this run did, the next one up, and (a daily run) the day's best and the streak.
      if (stormTally) {
        const feats = settleStormFeats(stormTally.tally(), rules as never);
        const day = (rules as { id?: string; day?: string }).id === "daily" ? (rules as { day?: string }).day : undefined;
        const daily: string[] = [];
        if (day) {
          const beat = recordShapestormDaily(day, sum.score);
          const streak = shapestormStreak(day);
          daily.push(beat ? `Your best for ${day} so far.` : `Today's best stays at ${points(streak.today)}.`, `Daily streak: ${streak.streak} day${streak.streak === 1 ? "" : "s"}.`);
        }
        towerNotes = [
          ...daily,
          ...feats.earned.map((f) => `New feat: ${f.label}. ${f.hint}`),
          ...feats.earned.flatMap((f) => PAINTS.filter((p) => p.feat === f.id).map((p) => `New paint job unlocked: ${p.name}. Pick it on the setup page.`)),
          feats.next ? `Next feat: ${feats.next.feat.label} (${Math.round(feats.next.near * 100)}% there). ${feats.next.feat.hint}` : null,
          `Feats: ${feats.done} of ${feats.of}.`,
        ].filter((x): x is string => !!x);
      }
      setEnding({ score: sum.score, best: now, isBest, early, stage: view.stage, time: clock(sum.ticks, game.rate), scores: sum.scores, ...(towerNotes ? { notes: towerNotes } : {}) });
      if (isBest && sum.score > 0) notes([523, 659, 784, 1046, 1318]);
      // Every run played here (not watched, not a shared table's) goes to the parlor's leaderboard,
      // checked there by playing it again; its place there is added to the end card.
      const toLeaders = (name: string) =>
        void sendToLeaders({ game: id, rules: normal, seats, seed: playing, log: rec.log, score: sum.score, name, ...(early ? { left: true } : {}) }).then((got) => {
          if (!live || !got) return;
          if (got.id) setRace({ id: got.id, kept: got.kept });
          if (!got.kept || got.place < 0 || got.place >= 10) return;
          const line = got.place === 0 ? "🏆 Top of the parlor's leaderboard for these rules!" : `🏆 ${ordinal(got.place + 1)} on the parlor's leaderboard for these rules.`;
          setEnding((e) => (e ? { ...e, notes: [...(e.notes ?? []), line] } : e));
        });
      const name = loadName().trim();
      if (!watch && !table && !stream && sum.score > 0 && !OFF_THE_BOARD.has(id)) {
        if (name) toLeaders(name);
        // No name yet: the end card asks for one (where this parlor keeps a leaderboard), and the run waits for it.
        else
          void leadersHere().then((here) => {
            if (!here || !live) return;
            awaitingName.current = (given) => {
              saveName(given);
              awaitingName.current = null;
              setAskName(false);
              toLeaders(given);
            };
            setAskName(true);
          });
      }
      if (house && !watch) {
        setPosted({ state: "sending" });
        const board = boardOf(id, rules, seats);
        void sendRun(house.slug, { game: id, rules: normal, seats, seed: playing, log: rec.log, score: sum.score, ...(early ? { left: true } : {}) }).then((got) => {
          if (!live) return;
          if (!got) return setPosted({ state: "failed" });
          const top = got.runs.filter((r) => r.board === board);
          setPosted({ state: "done", kept: got.kept, best: got.best, place: top.findIndex((r) => r.me) + 1, top: top.slice(0, 5) });
        });
      }
    }

    /**
     * Left part-way (the Leave button, the page closed): the run counts as it stood, quietly, as a
     * best here and on the leaderboard (where there's a name to put it under). Not a moment's run.
     */
    function countAsLeft(keepalive: boolean) {
      if (over || counted || !countsHere) return;
      const sum = game.summary(state);
      if (sum.score <= 0 || rec.log.ticks < game.rate * 5) return;
      counted = true;
      saveArcadeBest(id, rules, seats, sum.score);
      const name = loadName().trim();
      if (name && !OFF_THE_BOARD.has(id)) void sendToLeaders({ game: id, rules: normal, seats, seed: playing, log: rec.log, score: sum.score, name, left: true }, keepalive);
      if (house) void sendRun(house.slug, { game: id, rules: normal, seats, seed: playing, log: rec.log, score: sum.score, left: true });
    }
    endHere.current = () => {
      if (over || !countsHere) return;
      over = true;
      setPaused(false);
      finish(game.view(state), true);
    };
    leaveNow.current = () => countAsLeft(false);

    function loop(now: number) {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(100, now - last);
      last = now;
      if (table && table.version() !== seenVersion) adopt();
      if (stream) {
        if (!over) fly();
        else {
          screen.settle();
          gl.current?.settle();
          frame++;
        }
      } else if ((table || !pausedRef.current) && !over) {
        // A big moment slows a game played here for a beat (never one played together, which keeps time).
        // Twice as fast when asked (not at a table, and not while a boss or a nemesis is on the field).
        const speed = !table && fastRef.current && !(wildBuild(game.view(state).build) as { boss?: unknown } | undefined)?.boss ? 2 : 1;
        owed += dt * (table ? 1 : (screen.pace?.() ?? 1)) * speed;
        // Catch up a few ticks at most: after a long stall the game carries on from where it was.
        let steps = 0;
        while (owed >= stepMs && steps++ < 5 && !over) {
          tick();
          owed -= stepMs;
          frame++;
        }
        if (owed > stepMs * 5) owed = 0;
      } else if (over) {
        screen.settle();
        gl.current?.settle();
        frame++;
      }
      const view = onRoad(game.view(state));
      const build = wildBuild(view.build);
      // Tower of Ryan: a level of ascension cleared (wave 30) is remembered here, and the next one opens.
      if (id === "bulwark") for (const e of view.events) if (e.kind === "cleared" && typeof e.amount === "number") clearAscension(e.amount);
      let pointer: ArcadePointer | undefined;
      if (build && !over) {
        const { pick: picked, chosen: at, hover } = pointing.current;
        const standing = at && build.built.find((b) => b.col === at[0] && b.row === at[1]);
        const item = picked ? build.shop.find((i) => i.key === picked) : undefined;
        if (aimedPower(picked)) {
          if (hover) pointer = { cell: hover, range: 2, tone: "orange", open: true };
        } else if (standing) pointer = { cell: [standing.col, standing.row], range: standing.range, tone: "white" };
        // Ryan (Tower of Ryan's Wild) goes anywhere; a tower only where nothing is.
        else if (item && hover) {
          // Where it may go: walls also on the road, spikes only there (whatever the mode); nothing locked.
          const onRoad = roadPlacing(item);
          const cell = hover[1] * build.cols + hover[0];
          const fits = onRoad === "never" ? !build.closed.includes(cell) : onRoad === "also" || buildableOf(build as ArcadeBuild, gridOf(build as ArcadeBuild), "only").road.includes(cell);
          pointer = { cell: hover, range: item.range, tone: item.tone, open: item.key === "ryan" || (!item.locked && fits && !build.built.some((b) => b.col === hover[0] && b.row === hover[1])), building: item.key !== "ryan" && !item.locked, onRoad };
        }
        // Something picked to build and nothing chosen: the screens show where it may go, hover or not.
        else if (item && item.key !== "ryan" && !item.locked) pointer = { building: true, onRoad: roadPlacing(item) };
        // A controller's cursor, with nothing picked: just where it is.
        else if (hover && padCursor.current) pointer = { cell: hover, open: true, tone: "white" };
      }
      // In three dimensions where the scene is up and wanted: its canvas has the field and what is
      // on it, and this one only what is written over it. Everywhere else it is drawn flat as ever.
      const mine = view.things.find((t) => t.kind === "ship" && t.seat === mySeat);
      shipAt.current = mine ? [mine.x, mine.y] : null;
      if (id === "shapestorm") targetsAt.current = view.things.filter((t) => t.kind.startsWith("foe:") && !t.ghost);
      if (id === "pinball") ballReady.current = (state as { balls?: { ready: boolean }[] }).balls?.some((b) => b.ready) === true;
      const scene = gl.current;
      const glEl = glCanvas.current;
      if (glEl && glEl.style.width !== el.style.width) {
        glEl.style.width = el.style.width;
        glEl.style.height = el.style.height;
      }
      solid.current = !!scene && depthRef.current && scene.render({ view, frame, width: el.clientWidth, height: el.clientHeight, dpr: Math.min(2, window.devicePixelRatio || 1), still: lookMotion() === 0, ...(pointer ? { pointer } : {}) });
      if (glEl) glEl.style.visibility = solid.current ? "visible" : "hidden";
      if (solid.current) screen.drawOverlay(view, frame, scene!.project);
      else screen.draw(view, frame, pointer);
      if (id === "skyfire") {
        // The storm has music: the place's song, the fan's while it is there, and none once it is over.
        // (Which place, and which song goes with it, is the mode's to say when the house's own is being played.)
        const moment = stormSong(view, stormLook().place);
        if (!moment && sung) sample("gameOver", 0.5, { jitter: 0 });
        sung = !!moment;
        stormMusic(stormSongNow(moment, stormPlace(view.stage, stormLook().place)));
      }
      const me = view.pilots[mySeat] ?? view.pilots[0];
      const market = view.market;
      if (scoreEl.current) scoreEl.current.textContent = market ? shortly(view.score) : points(view.score);
      if (bankEl.current && market) bankEl.current.textContent = shortly(market.bank);
      if (me) {
        const building = build
          ? `|${build.bank}|${build.lives}|${build.next ? `${build.next.wave}:${Math.ceil(build.next.inTicks / game.rate)}:${build.next.bonus}:${build.next.weather?.key ?? ""}` : ""}|${build.built.map((b) => `${b.id}:${b.level}:${b.upgrade}:${b.sell}`).join(",")}|${build.banks?.join(",") ?? ""}|${build.livesBy?.join(",") ?? ""}|${build.offer?.map((o) => o.key).join(",") ?? ""}|${build.weather?.key ?? ""}|${build.mutators?.length ?? 0}|${build.raid ?? ""}|${build.shop.map((i) => i.cost).join(",")}|${build.powers?.map((p) => `${p.cost}:${Math.ceil((p.wait[mySeat] ?? 0) / game.rate)}`).join(",") ?? ""}|${build.contract ? `${build.contract.key}:${build.contract.broken}:${Math.ceil((build.contract.inTicks ?? 0) / game.rate)}` : ""}|${build.streak ?? 0}`
          : "";
        // The bank is written straight to the page; the list is drawn again only when what it says changes.
        const selling = market ? `|${market.perSecond}|${market.perTap}|${market.items.map((i) => `${i.key}:${i.cost}:${i.owned ?? ""}:${i.can ? 1 : 0}:${i.label}`).join(",")}|${market.badges.map((b) => b.label).join(",")}` : "";
        const stats = market ? "" : me.stats.map((s) => (s.max && s.max >= 100 ? Math.round((s.value * 20) / s.max) : s.value)).join(",");
        const key = `${view.stage}|${me.lives}|${stats}${building}${selling}`;
        if (key !== hudKey) {
          hudKey = key;
          setHud({ stage: view.stage, lives: me.lives, stats: me.stats, build: build ?? null, market: market ?? null });
        }
      }
    }
    raf = requestAnimationFrame(loop);
    connect();
    /** A tap or a key: sound may start now, and the storm's music with it. */
    const wake = () => {
      wakeArcadeSound();
      if (id === "skyfire") wakeStormMusic(loadFeedbackSettings().sound);
    };

    // A game at a table is everyone's: it does not stop for one of them.
    const pause = () => !over && !shared && setPaused(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      // Pinball tells the two Shift keys apart: a flipper each.
      const key = id === "pinball" && e.key === "Shift" ? e.code.toLowerCase() : e.key.toLowerCase();
      if (["arrowleft", "arrowright", "arrowup", "arrowdown", " "].includes(key)) e.preventDefault();
      press(key, e.type === "keydown", e.repeat);
    };
    /** A key down or up, from the keyboard or from a controller (which holds keys down as its mapping says). */
    const press = (key: string, down: boolean, repeat = false) => {
      const e = { repeat };
      if (down) wake();
      if (key.startsWith("pad")) {
        if (down) padMove(key);
        return;
      }
      if (down && !e.repeat && over && key === "enter" && !shared) return setRun((n) => n + 1);
      const build = wildBuild(game.view(state).build);
      if (build && down && !e.repeat) {
        // ?: the keys, shown; F: faster (alone, not at a table).
        if (key === "?") return setKeysShown((shown) => !shown);
        if (key === "f" && !table && !over) return setFast((f) => !f);
      }
      if (build && down && !e.repeat && !over) {
        // Building by keyboard: a number picks from the shop, U and S are for the tower picked out, Space sends the wave.
        const { chosen: at, pick: picked } = pointing.current;
        const item = build.shop[Number(key) - 1];
        if (item) {
          setPick(item.key);
          return setChosen(null);
        }
        if (key === "escape" && (at || picked)) {
          setChosen(null);
          return setPick(null);
        }
        if (at && key === "u") return controls.order?.("upgrade", at[0], at[1]);
        // R: a raid (Rivals: on whoever has most lives left; the traitor: at the gate).
        if (key === "r" && build.raid !== undefined) {
          if (build.livesBy) {
            const target = build.livesBy.map((lives, seat) => ({ lives, seat })).filter((o) => o.seat !== mySeat && o.lives > 0).sort((a, b) => b.lives - a.lives)[0];
            if (target) return controls.order?.("raid", target.seat);
          } else if (build.secrets?.some((x) => x.seat === mySeat && x.raid)) return controls.order?.("raid");
        }
        if (at && key === "s") {
          controls.order?.("sell", at[0], at[1]);
          return setChosen(null);
        }
        if (key === " ") return controls.order?.("send");
        // Z: what was just built, back for all it cost (while the game allows it).
        if (key === "z" && (build as { undo?: unknown[] }).undo?.[mySeat]) {
          setChosen(null);
          return controls.order?.("undo");
        }
        // M: a meteor, aimed with the next tap; B: a blizzard, now.
        if (key === "m" && build.powers?.some((p) => p.key === "meteor")) {
          setChosen(null);
          return setPick("power:meteor");
        }
        if (key === "b" && build.powers?.some((p) => p.key === "freeze")) return controls.order?.("power", 0, 0, "freeze");
      }
      if (down && !e.repeat && !over && !shared && (key === "p" || key === "escape")) return setPaused((p) => !p);
      controls.key(key, down);
    };
    // A controller: its buttons are keys, as its mapping on the setup screen says. Start pauses, or
    // once the game is over starts the next.
    freshPadMap();
    const release = claimPad();
    const pad = padPoller(id, (key, down, repeat) => {
      // Start is "play again" on the end card, but not while a name is being typed there on the keyboard.
      if (key === "pause" && card.typing()) return;
      press(key === "pause" ? (over && !shared ? "enter" : "p") : key, down, repeat);
    });
    // Paused or over, a controller also works the card on the screen: its buttons, and the name for
    // the leaderboard, on a keyboard of its own (padFocus.ts). Its buttons are the ones everywhere
    // else has (set in any table's ⚙︎ sheet).
    const card = padFocus(() => document.querySelector(".arcade-sheet"));
    const cardPad = padPoller("everywhere", card);
    let carding = false;
    let padFrame = requestAnimationFrame(function padTick() {
      pad.poll();
      const now = !shared && (over || pausedRef.current);
      if (now) cardPad.poll();
      else if (carding) (cardPad.clear(), card.close());
      carding = now;
      padFrame = requestAnimationFrame(padTick);
    });
    const onBlur = () => {
      pad.clear();
      cardPad.clear();
      controls.clear();
      pause();
    };
    const onHide = () => {
      if (!document.hidden) return;
      keepNow();
      pause();
    };
    const onResize = () => screen.resize();
    const scale = () => game.view(state).field.width / Math.max(1, el.getBoundingClientRect().width);
    /** The cell of the grid (a square, or Tower of Ryan's hexes) under a pointer, if the game has a grid and the pointer is on it. */
    const cellAt = (e: PointerEvent): [number, number] | null => {
      const seen = game.view(state);
      const build = seen.build;
      const box = el.getBoundingClientRect();
      if (!build || !box.width) return null;
      // In the 3-D scene the ground is seen from an angle: the scene says what is under the pointer.
      const spot = solid.current ? gl.current?.pick((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height) : undefined;
      if (solid.current && !spot) return null;
      const x = spot ? spot[0] : ((e.clientX - box.left) / box.width) * seen.field.width;
      const y = spot ? spot[1] : ((e.clientY - box.top) / box.height) * seen.field.height;
      const cell = gridOf(build).cellAt(x, y);
      return cell >= 0 ? [cell % build.cols, Math.floor(cell / build.cols)] : null;
    };
    const down = (e: PointerEvent) => {
      wake();
      const seen = game.view(state);
      if (seen.market && !over && (table || !pausedRef.current)) {
        // A tap on the field is a tap on the chip, unless it lands on something to catch.
        const box = el.getBoundingClientRect();
        const x = ((e.clientX - box.left) / Math.max(1, box.width)) * seen.field.width;
        const y = ((e.clientY - box.top) / Math.max(1, box.height)) * seen.field.height;
        // In the 3-D scene the golden chip stands up off the table: it is caught where it is drawn.
        const where = (t: { x: number; y: number; r: number }): [number, number] => (solid.current && gl.current ? gl.current.project(t.x, t.y, t.r * 1.25) : [t.x, t.y]);
        const gold = seen.things.find((t) => t.kind === "golden" && Math.hypot(where(t)[0] - x, where(t)[1] - y) <= t.r * 1.6);
        return controls.order?.(gold ? "catch" : "tap");
      }
      const build = seen.build;
      const cell = cellAt(e);
      if (build && cell && !over && (table || !pausedRef.current)) {
        padCursor.current = false;
        return tapCell(build, cell, e.pointerType === "mouse");
      }
      controls.pointerDown(e.pointerId, e.clientX, e.clientY, e.pointerType);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* a pointer that can't be captured still moves the ship while it is over the field */
      }
    };
    /** A tap on a cell of the grid (or a controller's A on its cursor): a power aimed, a tower picked out, or one built. `seen` is whether where it'll go has been shown already (a mouse's hover, a controller's cursor). */
    const tapCell = (build: NonNullable<ArcadeView["build"]>, cell: [number, number], seen: boolean) => {
      const { pick: picked } = pointing.current;
      pointing.current.hover = cell;
      const power = aimedPower(picked);
      if (power) {
        // A meteor goes where the tap is, tower or not; then back to looking.
        controls.order?.("power", cell[0], cell[1], power);
        setPick(null);
      } else if (build.built.some((b) => b.col === cell[0] && b.row === cell[1])) setChosen(cell);
      else {
        setChosen(null);
        // The game says why not, if not: the road, something there already, not enough gold.
        // A finger has no hover: the first tap shows where a tower would go and what it'd reach, a second on the same hex builds it.
        const item = picked ? build.shop.find((i) => i.key === picked) : undefined;
        if (picked && !seen && item && item.range > 0 && item.key !== "ryan" && !item.locked) {
          const was = aimedRef.current;
          if (!was || was[0] !== cell[0] || was[1] !== cell[1]) {
            setAimed(cell);
            return;
          }
        }
        setAimed(null);
        if (picked) {
          controls.order?.("build", cell[0], cell[1], picked);
          // Still placing: the twelve seconds to place the next start again.
          setPlaced((n) => n + 1);
        }
      }
    };
    /** A controller's own moves (pad.ts): a cursor on the grid, and through the shop. */
    const padMove = (key: string) => {
      const seen = game.view(state);
      if (over || (!table && pausedRef.current)) return;
      const market = seen.market;
      if (market) {
        // In the order the shop shows them: by group.
        const goods = [...new Set(market.items.map((i) => i.group))].flatMap((g) => market.items.filter((i) => i.group === g));
        if (!goods.length) return;
        setShopPick((was) => {
          const at = Math.max(0, goods.findIndex((i) => i.key === was));
          if (key === "padbuy") {
            const item = goods.find((i) => i.key === was);
            if (item?.can) controls.order?.(item.key);
            return was;
          }
          if (key === "padnext") return goods[was === null ? 0 : (at + 1) % goods.length]!.key;
          if (key === "padprev") return goods[was === null ? goods.length - 1 : (at + goods.length - 1) % goods.length]!.key;
          return was;
        });
        return;
      }
      const build = wildBuild(seen.build);
      if (!build) return;
      const was = pointing.current.hover ?? [Math.floor(build.cols / 2), Math.floor(build.rows / 2)];
      if (key === "padprev" || key === "padnext") {
        const shop = build.shop;
        if (!shop.length) return;
        const at = shop.findIndex((i) => i.key === pointing.current.pick);
        const next = key === "padnext" ? (at + 1) % shop.length : at <= 0 ? shop.length - 1 : at - 1;
        setChosen(null);
        setPick(shop[next]!.key);
        padCursor.current = true;
        pointing.current.hover = was;
        return;
      }
      if (key === "padplace") {
        if (!padCursor.current || !pointing.current.hover) {
          padCursor.current = true;
          pointing.current.hover = was;
          return;
        }
        return tapCell(build, pointing.current.hover, true);
      }
      const [dc, dr] = key === "padup" ? [0, -1] : key === "paddown" ? [0, 1] : key === "padleft" ? [-1, 0] : key === "padright" ? [1, 0] : [0, 0];
      // The first press shows the cursor where it is; after that it moves.
      pointing.current.hover = padCursor.current ? [Math.max(0, Math.min(build.cols - 1, was[0] + dc)), Math.max(0, Math.min(build.rows - 1, was[1] + dr))] : was;
      padCursor.current = true;
    };
    const move = (e: PointerEvent) => {
      // A mouse shows where a tower would go before it is built; a finger has no hover.
      if (e.pointerType === "mouse") {
        pointing.current.hover = cellAt(e);
        padCursor.current = false;
      }
      controls.pointerMove(e.pointerId, e.clientX, e.clientY, scale());
    };
    const up = (e: PointerEvent) => controls.pointerUp(e.pointerId);
    addEventListener("keydown", onKey);
    addEventListener("keyup", onKey);
    addEventListener("blur", onBlur);
    addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onHide);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    const watcher = typeof ResizeObserver === "function" ? new ResizeObserver(onResize) : null;
    if (el.parentElement) watcher?.observe(el.parentElement);
    wake();
    const onPageHide = () => {
      keepNow();
      countAsLeft(true);
    };
    addEventListener("pagehide", onPageHide);
    return () => {
      // Left part-way: kept as it stands, to carry on from the setup page (Tower of Ryan), and counted as it stood.
      keepNow();
      countAsLeft(false);
      removeEventListener("pagehide", onPageHide);
      endHere.current = null;
      leaveNow.current = null;
      live = false;
      if (id === "skyfire") stormMusic(null);
      if (id === "shapestorm") stopShapestormMusic();
      if (post) clearInterval(post);
      clearTimeout(again);
      socket?.close();
      cancelAnimationFrame(raf);
      cancelAnimationFrame(padFrame);
      release();
      card.close();
      removeEventListener("keydown", onKey);
      removeEventListener("keyup", onKey);
      removeEventListener("blur", onBlur);
      removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onHide);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      watcher?.disconnect();
    };
  }, [run]);

  // The 3-D scene is fetched once the table is up, and only for a game that has one and where WebGL
  // works; until it is there (and for good, where it isn't) the field is drawn flat.
  useEffect(() => {
    const el = glCanvas.current;
    if (!el || !hasArcade3d(id)) return;
    let alive = true;
    let made: Arcade3d | null = null;
    loadArcade3d(el, id, game.view(game.newGame(game.normalize(rules), seats, seed)).field).then((scene) => {
      if (!alive || !scene) return scene?.dispose();
      made = scene;
      gl.current = scene;
    });
    return () => {
      alive = false;
      gl.current = null;
      made?.dispose();
    };
  }, [id]);

  /** In 3-D or flat: this device's choice for this game. */
  function toggleDepth() {
    const next = !depth;
    setDepth(next);
    try {
      localStorage.setItem(`cardroom:arcade3d:${id}`, next ? "on" : "off");
    } catch {
      /* private mode: it still applies for now */
    }
  }

  // A stat that is a meter (a timer running down) is drawn as a bar under the number before it,
  // which is what it belongs to: the chain's timer under the multiplier.
  const cells: { stat: Hud["stats"][number]; meter?: Hud["stats"][number] }[] = [];
  for (const stat of hud.stats) {
    const before = cells[cells.length - 1];
    const isMeter = (stat.max ?? 0) >= 100;
    if (isMeter && before && !before.meter) before.meter = stat;
    else if (!isMeter) cells.push({ stat });
  }

  const market = hud.market;
  // The shop item a controller picked out, kept in sight.
  useEffect(() => {
    if (shopPick) document.querySelector(".arcade-good.picked")?.scrollIntoView({ block: "nearest" });
  }, [shopPick]);
  const groups = market ? [...new Set(market.items.map((i) => i.group))] : [];
  const build = hud.build;
  const standing = build && chosen ? build.built.find((b) => b.col === chosen[0] && b.row === chosen[1]) : undefined;
  // Whose gold and lives these are: the seat's own in Tower of Ryan's Rivals, everyone's otherwise.
  const meSeat = (table ?? stream)?.seat ?? 0;
  const myBank = build ? (build.banks?.[meSeat] ?? build.bank) : 0;
  const myLives = build ? (build.livesBy?.[meSeat] ?? build.lives) : 0;
  const secret = build?.secrets?.find((x) => x.seat === meSeat);
  // Tower of Ryan's guided first run: the tip for now, if any (seen through tips are remembered).
  const coachSeen = useRef(coachDone());
  const waveNow = Number(/Wave (\d+)/.exec(hud?.stage ?? "")?.[1] ?? 0);
  const coach =
    id === "bulwark" && build && !watch && !shared && !ending
      ? coachNow(
          {
            wave: waveNow,
            built: build.built.map((b) => ({ key: b.key, level: b.level })),
            bossNext: !!build.next && build.next.wave % 10 === 0,
            powers: !!build.powers?.length,
            roadKinds: build.shop.some((i) => i.road && !i.locked),
            walls: build.shop.some((i) => i.key === "wall" && !i.locked),
          },
          coachSeen.current,
        )
      : null;
  const coachFinished = coach?.finished.join(",") ?? "";
  useEffect(() => {
    const seen = coachSeen.current;
    if (!coachFinished || seen === "skip") return;
    for (const id of coachFinished.split(",")) seen.add(id);
    saveCoach(seen);
  }, [coachFinished]);
  // A boss next: said once as the wave before it starts.
  const bossWave = build?.next && build.next.wave % 10 === 0 ? build.next.wave : 0;
  useEffect(() => {
    if (bossWave && id === "bulwark" && !ending) setToast(`Boss next: wave ${bossWave}`);
  }, [bossWave]);
  const pickedItem = build && pick ? (build.shop.find((i) => i.key === pick) ?? build.powers?.find((p) => `power:${p.key}` === pick)) : undefined;
  const nameOf = (seat: number) => (table ?? stream)?.names[seat] ?? (seat === 0 ? "You" : `Computer ${seat}`);
  // A word over the field fades after a couple of seconds.
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);
  // The first thing in the shop is picked to begin with, so the first tap on the field builds.
  useEffect(() => {
    if (build && pick === null && !chosen) setPick(build.shop[0]?.key ?? null);
  }, [build === null]);
  // Placing something (or aiming a meteor) ends by itself if nothing is placed for twelve seconds,
  // and at once on a tap anywhere off the field (the shop and the powers pick things of their own).
  useEffect(() => {
    if (!pick || chosen) return;
    const timer = setTimeout(() => setPick(null), BUILD_IDLE_MS);
    return () => clearTimeout(timer);
  }, [pick, chosen, placed]);
  useEffect(() => {
    if (!pick) return;
    const away = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || canvas.current?.contains(target) || glCanvas.current?.contains(target)) return;
      if (target.closest?.(".arcade-shop, .arcade-power")) return;
      setPick(null);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [pick]);

  // Paused, the storm's music waits too. Tower of Ryan makes its own click (tower/sfx.ts).
  useEffect(() => {
    if (paused) uiSound?.play("ui");
    if (id !== "skyfire") return;
    holdStormMusic(paused);
    holdShapestormMusic(paused);
    if (paused) sample("pause", 0.35, { jitter: 0 });
  }, [paused, id]);

  function toggleSound() {
    const next = !sound;
    setSound(next);
    saveFeedbackSettings({ ...loadFeedbackSettings(), sound: next });
    setArcadeSound(next);
    setStormMusicOn(next);
    if (next) wakeArcadeSound();
  }

  const seated = table ?? stream;
  const sheets: SheetsProps = {
    paused,
    controls: game.controls.map(says),
    ending: ending && {
      final: points(ending.score),
      early: !!ending.early,
      best: replay ? `${rival ? `${rival.name}'s run` : "Your run"}, played again move for move. Your best: ${points(ending.best)}` : watch ? `The computer flew that one. Your best: ${points(ending.best)}` : shared ? "Everyone at the table, together." : ending.isBest ? "A new best on this device." : `Your best: ${points(ending.best)}`,
      rival: rival && !replay
        ? ending.score > rival.score
          ? `You beat ${rival.name} (${points(rival.score)}) at the very same game.`
          : ending.score === rival.score
            ? `Level with ${rival.name} at the very same game.`
            : `${rival.name === "your best" ? "Your best" : rival.name} had ${points(rival.score)} at this same game.`
        : null,
      market: !!market,
      stage: market ? null : ending.stage,
      time: ending.time,
      // Tower of Ryan's run, told: waves held, its best tower, what it brought down.
      notes: ending.notes ?? [],
      tally: id === "bulwark" && build ? tallyLines(runCounter.current.tally(Number(/Wave (\d+)/.exec(ending.stage ?? "")?.[1] ?? 0), build.built)) : [],
      pairs:
        ending.scores.length > 1
          ? ending.scores.map((n, seat) => ({
              who: shared ? (seat === seated!.seat ? `${seated!.names[seat] ?? "You"} (you)` : (seated!.names[seat] ?? `Seat ${seat + 1}`)) : watch ? `Computer ${seat + 1}` : seat === 0 ? "You" : `Computer ${seat}`,
              points: points(n),
            }))
          : [],
    },
    house: house && {
      name: house.name,
      posted:
        posted && posted.state === "done"
          ? {
              state: "done",
              line: posted.kept ? `That is your best in ${house.name}${posted.place ? `: number ${posted.place} with these rules.` : "."}` : `Your best in ${house.name} is still ${points(posted.best)}.`,
              top: posted.top.map((r) => ({ key: r.name + r.at, who: r.me ? `${r.name} (you)` : r.name, points: points(r.score), me: !!r.me })),
            }
          : posted,
    },
    shared,
    again: watch ? "Watch another" : rival ? "Try that game again" : "Play again",
    ...(askName ? { onName: (name: string) => awaitingName.current?.(name) } : {}),
    // A friend sent the very same game, to beat: the run kept on the leaderboard (this one, or a better one here).
    ...(race && ending && !watch && !shared
      ? {
          challenged,
          onChallenge: () => {
            // The link races the run kept: this one, or a better one of theirs with these rules.
            const text = race.kept ? `I scored ${points(ending.score)} at ${game.name}. Same game, same luck: can you beat it?` : `Can you beat my best at ${game.name}? Same game, same luck.`;
            void sendOn({ title: `Beat me at ${game.name}`, text, url: raceUrl(id, race.id) }).then((how) => how === "copied" && setChallenged("Link copied: send it on"));
          },
        }
      : {}),
    // Tower of Ryan's run as a picture, to send on.
    ...(id === "bulwark" && ending && !watch
      ? {
          onShare: () => {
            const wave = Number(/Wave (\d+)/.exec(ending.stage ?? "")?.[1] ?? 0);
            const map = (rules as { map?: string }).map;
            void shareCard({
              title: game.name,
              wave,
              score: `${points(ending.score)} points`,
              lines: build ? tallyLines(runCounter.current.tally(wave, build.built)).slice(1) : [],
              rules: `${(rules as { name?: string }).name ?? ""}${map ? ` · ${MAP_NAMES[map] ?? map}` : ""}`,
            });
          },
        }
      : {}),
    onCarryOn: () => setPaused(false),
    ...(!watch && !replay && !shared && !ending ? { onEnd: () => endHere.current?.() } : {}),
    onLeave: () => {
      leaveNow.current?.();
      onLeave();
    },
    onAgain: () => setRun((n) => n + 1),
  };

  return (
    <main className="arcade" data-game={game.id}>
      {/* The cabinet's marquee (its name, lit up) is drawn from data-marquee on a wide screen. */}
      <div className={build ? "arcade-cabinet builds" : "arcade-cabinet"} data-marquee={game.name}>
        <div ref={steadyTop} className="arcade-rail">
          <div className="arcade-cell">
            <small>Score</small>
            <b className="arcade-score" ref={scoreEl}>0</b>
          </div>
          <div className="arcade-cell">
            <small>Best</small>
            <b className="arcade-best">{market ? shortly(best) : points(best)}</b>
          </div>
          <span className="arcade-grow" />
          <div className="arcade-cell right">
            <small>{watch ? `${game.name} · the computer flying` : game.name}</small>
            <b>{hud.stage}</b>
          </div>
        </div>
        {/* A game that builds keeps its field one size whatever is shown round it: on a wide screen the shop is to the
            field's left and the notes to its right; on a narrow one both are in a dock of fixed height under it. */}
        <div className={build ? "arcade-play" : "arcade-play plain"}>
        <div className={`arcade-stage ${market ? "short" : ""}`}>
          <canvas ref={glCanvas} className="arcade-gl" aria-hidden />
          <canvas ref={canvas} tabIndex={0} aria-label={`${game.name}: the field`} />
          {toast && (
            <div className="arcade-toast" role="status">
              {toast}
            </div>
          )}
          {/* Shapestorm's first flight: the controls, a tip at a time, over the top of the field (so the field doesn't shrink for it). */}
          {stormTip && !ending && (
            <p className="arcade-tip arcade-coach arcade-over" role="note">
              <b>💡</b> {stormTip}{" "}
              <button
                type="button"
                className="arcade-link"
                onClick={() => {
                  stormCoachDone();
                  setStormTip(null);
                }}
              >
                Skip
              </button>
            </p>
          )}
          {/* The pause and game-over sheets are a Solid island (solid/arcade/Sheets.tsx). */}
          <LiveSolidIsland mount={mountArcadeSheets} props={sheets} />
        </div>
        {market && (
          <div className="arcade-market">
            <div className="arcade-till">
              <div className="arcade-cell">
                <small>In the bank</small>
                <b className="arcade-bank" ref={bankEl}>
                  0
                </b>
              </div>
              <div className="arcade-cell">
                <small>A second</small>
                <b>{shortly(market.perSecond)}</b>
              </div>
              <div className="arcade-cell">
                <small>A tap</small>
                <b>{shortly(market.perTap)}</b>
              </div>
              <span className="arcade-grow" />
              {market.badges.map((b) => (
                <span key={b.key} className="arcade-badge" data-tone={b.tone}>
                  {b.label}
                </span>
              ))}
            </div>
            <div className="arcade-goods">
              {groups.map((group) => (
                <section key={group} aria-label={group}>
                  <h3>{group}</h3>
                  {market.items
                    .filter((i) => i.group === group)
                    .map((item) => (
                      <button key={item.key} type="button" className={shopPick === item.key ? "arcade-good picked" : "arcade-good"} disabled={!item.can || !!ending} onClick={() => controls.order?.(item.key)}>
                        <span className="arcade-good-name">
                          <b>{item.label}</b>
                          <small>{item.hint}</small>
                        </span>
                        {item.owned !== undefined && <span className="arcade-owned">{item.owned}</span>}
                        {item.cost > 0 && <span className="arcade-cost">{shortly(item.cost)}</span>}
                      </button>
                    ))}
                </section>
              ))}
            </div>
          </div>
        )}
        <div className={build ? "arcade-dock" : "arcade-dock plain"}>
        {build && !ending && (
          <div className="arcade-shop">
            {standing ? (
              <>
                <div className="arcade-cell arcade-about">
                  <small>
                    Level {standing.level} of {standing.maxLevel}
                  </small>
                  <b>{standing.label}</b>
                </div>
                <span className="arcade-grow" />
                <button type="button" className="arcade-btn buy" disabled={standing.upgrade === null || standing.upgrade > myBank} onClick={() => controls.order?.("upgrade", standing.col, standing.row)}>
                  {standing.upgrade === null ? "Fully upgraded" : `Upgrade · ${standing.upgrade}`}
                </button>
                <button
                  type="button"
                  className="arcade-btn"
                  onClick={() => {
                    controls.order?.("sell", standing.col, standing.row);
                    setChosen(null);
                  }}
                >
                  Sell · {standing.sell}
                </button>
                <button type="button" className="arcade-btn" aria-label="Back to the shop" onClick={() => setChosen(null)}>
                  ✕
                </button>
              </>
            ) : (
              build.shop.map((item, i) => (
                // A thing not in this game stays in the shop, locked, so players know it's there to be had (tapping it says where).
                <button key={item.key} type="button" className="arcade-btn item" data-tone={item.tone} data-locked={item.locked ? "" : undefined} aria-pressed={pick === item.key} aria-disabled={item.locked ? true : undefined} disabled={!item.locked && item.cost > myBank} title={`${item.locked ? `${item.locked}. ` : ""}${item.hint} (key ${i + 1})`} onClick={() => (setPick(item.key), uiSound?.play("ui"))}>
                  <ShopIcon kind={item.key} colour={toneOf(item.tone)} />
                  <b>{item.label}</b>
                  <small>{item.locked ? "🔒" : item.key === "ryan" ? "Send" : item.cost}</small>
                </button>
              ))
            )}
            {/* Powers, at the end of the shop (which wraps, so they never push the rail off a phone): a meteor is aimed with the next tap on the field (M); a blizzard goes off at once (B). */}
            {!standing &&
              build.powers?.map((p) => {
                const wait = Math.ceil((p.wait[meSeat] ?? 0) / game.rate);
                const aiming = pick === `power:${p.key}`;
                return (
                  <button
                    key={p.key}
                    type="button"
                    className="arcade-btn item arcade-power"
                    data-tone={p.tone}
                    aria-pressed={aiming}
                    disabled={wait > 0 || p.cost > myBank}
                    title={`${p.hint} (${p.key === "meteor" ? "M" : "B"})`}
                    onClick={() => {
                      uiSound?.play("ui");
                      if (!p.aimed) return controls.order?.("power", 0, 0, p.key);
                      setChosen(null);
                      setPick(aiming ? null : `power:${p.key}`);
                    }}
                  >
                    <ShopIcon kind={p.key} colour={toneOf(p.tone)} />
                    <b>{aiming ? "Tap a hex" : p.label}</b>
                    <small>{wait > 0 ? `${wait}s` : p.cost}</small>
                  </button>
                );
              })}
            {/* Undo, faster, the keys: in the shop's row, which wraps, so a phone's rail keeps its sound controls on the screen. */}
            {/* What was just built, back for all it cost (Z), while the game allows it. */}
            {!standing &&
              (() => {
              const undo = (build as { undo?: ({ label: string; back: number } | null)[] }).undo?.[meSeat];
              return undo && !ending ? (
                <button
                  type="button"
                  className="arcade-btn undo"
                  title="Take back what you just built, for everything it cost. Until it hits something, or the next wave starts (Z)"
                  onClick={() => {
                    setChosen(null);
                    controls.order?.("undo");
                  }}
                >
                  <b>↶ Undo</b>
                  <small>
                    {undo.label} · +{undo.back}
                  </small>
                </button>
              ) : null;
            })()}
            {/* Faster (F): alone only; a boss or a nemesis on the field is always played at full attention. */}
            {!standing && !shared && !watch && !ending && (
              <button type="button" className="arcade-btn speed" aria-pressed={fast} title="Twice as fast. Back to normal while a boss is on the field (F)" onClick={() => setFast((f) => !f)}>
                <b>{fast ? "⏩ 2×" : "▶ 1×"}</b>
                <small>{fast && (build as { boss?: unknown }).boss ? "Boss: 1×" : "Speed"}</small>
              </button>
            )}
            {!standing && keyboard && !ending && (
              <button type="button" className="arcade-btn keys" aria-pressed={keysShown} title="The keys (?)" onClick={() => setKeysShown((s) => !s)}>
                <b>⌨</b>
                <small>Keys</small>
              </button>
            )}
          </div>
        )}
        <div className={build ? "arcade-notes" : "arcade-notes plain"}>
        {build?.offer && !ending && (
          // Tower of Ryan's Wild: a mutator to draft, one of three, for the rest of the game.
          <div className="arcade-offer" role="group" aria-label="Pick a mutator">
            <small>Pick one, for the rest of the game</small>
            {build.offer.map((o, i) => (
              <button key={o.key} type="button" className="arcade-btn item" data-tone={o.tone} title={o.hint} onClick={() => (controls.order?.("pick", i), uiSound?.play("ui"))}>
                <b>{o.label}</b>
                <small>{o.hint}</small>
              </button>
            ))}
          </div>
        )}
        {/* On a touchscreen: a tower shown where it would go, waiting for a second tap. */}
        {aimed && pick && build && !ending && (
          <p className="arcade-tip" role="note">
            <b>👆 Tap again</b> on the same hex to build it there, or tap another hex to look there instead.
          </p>
        )}
        {/* The keys (?), for anyone at a keyboard. */}
        {keysShown && build && (
          <div className="arcade-keys" role="note" aria-label="Keys">
            <b>Keys</b>
            <ul>
              <li>
                <kbd>1</kbd>–<kbd>{Math.min(9, build.shop.length)}</kbd> pick from the shop
              </li>
              <li>
                <kbd>U</kbd> upgrade · <kbd>S</kbd> sell the tower picked out
              </li>
              <li>
                <kbd>Z</kbd> take back what you just built
              </li>
              <li>
                <kbd>Space</kbd> send the next wave
              </li>
              {build.powers?.length ? (
                <li>
                  <kbd>M</kbd> meteor · <kbd>B</kbd> blizzard
                </li>
              ) : null}
              {build.raid !== undefined && (
                <li>
                  <kbd>R</kbd> raid
                </li>
              )}
              {!shared && (
                <li>
                  <kbd>F</kbd> faster · <kbd>P</kbd> or <kbd>Esc</kbd> pause
                </li>
              )}
              <li>
                <kbd>?</kbd> hide this
              </li>
            </ul>
          </div>
        )}
        {/* The guided first run: one tip at a time, until it's done (or skipped). */}
        {coach?.tip && (
          <p className="arcade-tip arcade-coach" role="note">
            <b>💡 Tip</b> {coach.tip.text}{" "}
            <button
              type="button"
              className="arcade-link"
              onClick={() => {
                coachSeen.current = "skip";
                saveCoach("skip");
                setToast(null);
                uiSound?.play("ui");
              }}
            >
              Skip tips
            </button>
          </p>
        )}
        {/* A boss with the next wave: warned of for the whole wave before. */}
        {bossWave && !ending ? (
          <p className="arcade-tip arcade-boss-line">
            <b>⚠ Boss next: wave {bossWave}.</b> {build?.powers?.length ? "Keep gold back for a meteor (M), and drop it just ahead of the boss." : "Get your strongest towers along its road."}
          </p>
        ) : null}
        {/* Wild's perfect streak: what's at stake on this wave. */}
        {build?.streak && build.streak >= 2 && !ending ? (
          <p className="arcade-tip arcade-streak-line">
            <b>🔥 Perfect ×{build.streak}</b> Hold this wave with nothing through for +{4 * Math.min(10, build.streak + 1)} gold.
          </p>
        ) : null}
        {/* Wild's contract on this wave: a line of its own, so it never pushes the rail off a phone. */}
        {build?.contract && !ending && (
          <p className="arcade-tip arcade-contract-line" data-broken={build.contract.broken ? "" : undefined} title={build.contract.hint}>
            <b>{build.contract.broken ? "✗ Contract broken:" : "📜 Contract:"}</b> {build.contract.label}. {build.contract.hint} Bounty {build.contract.reward}
            {build.contract.inTicks !== undefined && !build.contract.broken ? `, ${Math.ceil(build.contract.inTicks / game.rate)}s left` : ""}.
          </p>
        )}
        {/* What the thing picked does, and where it goes: on the page, not only in a tooltip, so it reads on a phone too. */}
        {build && !standing && !ending && pickedItem && (
          <p className="arcade-tip" data-tone={pickedItem.tone}>
            <b>{pickedItem.label}{"road" in pickedItem && pickedItem.road ? " · goes on the road" : ""}</b> {"locked" in pickedItem && pickedItem.locked ? `🔒 ${pickedItem.locked}. ` : ""}
            {pickedItem.hint}
          </p>
        )}
        </div>
        </div>
        </div>
        <div ref={steadyLow} className="arcade-rail low">
          {build ? (
            <>
              <div className="arcade-cell">
                <small>Lives</small>
                <b className="arcade-hearts">
                  <CountingNumber value={myLives} prefix="♥ " />
                </b>
              </div>
              <div className="arcade-cell">
                <small>Gold</small>
                <b className="arcade-best">
                  <CountingNumber value={myBank} />
                </b>
              </div>
              {build.next && !ending && (
                <button type="button" className="arcade-btn send" title={[build.next.preview, build.next.weather?.hint].filter(Boolean).join(". ")} onClick={() => controls.order?.("send")}>
                  <b>
                    Send wave {build.next.wave}
                    {build.next.bonus > 0 ? ` · +${build.next.bonus}` : ""}
                  </b>
                  <small>
                    {build.next.weather ? `${build.next.weather.label} · ` : ""}
                    {build.next.preview} · {Math.ceil(build.next.inTicks / game.rate)}s
                  </small>
                </button>
              )}
              {/* Tower of Ryan's Rivals: raids on the others; the traitor's, at the gate. */}
              {build.raid !== undefined && !ending && build.livesBy
                ? build.livesBy.map((lives, seat) =>
                    seat === meSeat || lives <= 0 ? null : (
                      <button key={seat} type="button" className="arcade-btn raid" disabled={build.raid! > myBank} title="Six runners down their way in (R raids whoever has most lives)" onClick={() => controls.order?.("raid", seat)}>
                        <b>Raid {nameOf(seat)}</b>
                        <small>{build.raid}</small>
                      </button>
                    ),
                  )
                : build.raid !== undefined && secret?.raid && !ending && (
                    <button type="button" className="arcade-btn raid" disabled={build.raid > myBank} title="Six runners at the gate, on everyone's gold (R)" onClick={() => controls.order?.("raid")}>
                      <b>Send runners</b>
                      <small>{build.raid}</small>
                    </button>
                  )}
              {build.weather && (
                <span className="arcade-badge" data-tone={build.weather.tone} title={build.weather.hint}>
                  {build.weather.label}
                </span>
              )}
              {build.mutators?.map((m) => (
                <span key={m.key} className="arcade-badge" data-tone={m.tone} title={m.hint}>
                  {m.label}
                </span>
              ))}
              {secret && <span className="arcade-secret" title={secret.text}>{secret.raid ? "🗡 You are the traitor" : "🕵 One of you is a traitor"}</span>}
            </>
          ) : market ? null : (
            <div className="arcade-cell">
              <small>Ships</small>
              <b className="arcade-lives">{"▲".repeat(Math.max(0, hud.lives - 1)) || "–"}</b>
            </div>
          )}
          {!build && !market && cells.map(({ stat: s, meter }) => (
            <div className="arcade-cell" key={s.key}>
              <small>{says(s.label)}</small>
              {/* A multiplier is a number (Shapestorm's is "mult", up to 99); so is any count too long for dots. */}
              {s.key === "multiplier" || s.key === "mult" ? (
                <b data-hot={s.value >= 8 ? 2 : s.value >= 3 ? 1 : 0}>×{s.value}</b>
              ) : s.value > PIPS_MOST ? (
                <b className={`arcade-pips ${s.key}`}>{s.value}</b>
              ) : (
                <b className={`arcade-pips ${s.key}`} aria-label={`${s.value}${s.max ? ` of ${s.max}` : ""}`}>
                  {"●".repeat(s.value) || "–"}
                </b>
              )}
              {meter?.max && <div className="arcade-bar" role="img" aria-label={`${meter.label}: ${Math.round((meter.value * 100) / meter.max)}%`} style={{ ["--fill" as string]: `${(meter.value * 100) / meter.max}%` }} />}
            </div>
          ))}
          <span className="arcade-grow" />
          {controls.specialLabel && (
            <button type="button" className="arcade-btn special" onPointerDown={(e) => (e.preventDefault(), controls.special())}>
              {says(controls.specialLabel)}
            </button>
          )}
          {hasArcade3d(id) && (
            <button type="button" className="arcade-btn" aria-pressed={depth} title={depth ? "Drawn in 3D. Press for the flat drawing." : "Drawn flat. Press for 3D."} onClick={toggleDepth}>
              3D
            </button>
          )}
          <button type="button" className="arcade-btn" hidden={shared} onClick={() => !ending && !shared && setPaused((p) => !p)}>
            {paused ? "Carry on" : "Pause"}
          </button>
          <button type="button" className="arcade-btn" aria-pressed={sound} aria-label={sound ? "Turn sounds off" : "Turn sounds on"} onClick={toggleSound}>
            {sound ? "🔊" : "🔇"}
          </button>
          {uiSound && (
            <input
              type="range"
              className="arcade-volume"
              min={0}
              max={100}
              step={5}
              value={Math.round(volume * 100)}
              disabled={!sound}
              aria-label="Volume"
              title={`Volume ${Math.round(volume * 100)}%`}
              onChange={(e) => {
                const v = Number(e.currentTarget.value) / 100;
                setTowerVolume(v);
                setVolume(v);
                uiSound.play("ui");
              }}
            />
          )}
        </div>
      </div>
    </main>
  );
}

/** The most a stat is drawn as dots (bombs, power); past that it's a number, so it can't run off the bar. */
const PIPS_MOST = 8;

export { LIVE_ARCADE, isLiveArcade } from "./live";

/** An arcade game at a table on the server: the room's views in, this seat's orders out. */
export function LiveArcade({ view, table, seat, flying, names, serverNow, act, onLeave }: { view: LiveView | FlownView; table: string; seat: number; /** False for someone only watching. */ flying: boolean; names: string[]; serverNow: () => number; act: (move: unknown) => Promise<unknown>; onLeave: () => void }) {
  if ("stream" in view) return <Flown view={view} table={table} seat={flying ? seat : null} names={names} onLeave={onLeave} />;
  return <Ordered view={view} seat={seat} names={names} serverNow={serverNow} act={act} onLeave={onLeave} />;
}

/** What the room says of a game that is flown: who sits where, and how it came out. The game itself comes over the socket. */
export interface FlownView {
  live: true;
  stream: true;
  game: ArcadeGameId;
  seats: number;
  seat: number;
  over: boolean;
  result: StreamDriver["result"];
}

function Flown({ view, table, seat, names, onLeave }: { view: FlownView; table: string; seat: number | null; names: string[]; onLeave: () => void }) {
  const game = arcadeGame(view.game)!;
  // The driver is read once, as the table opens: the socket says everything after that.
  const driver = useMemo<StreamDriver>(() => ({ table, seat, names, result: view.result }), [table, seat]);
  // Siege Storm has a table of its own (siege/SiegeTable.tsx): sticks and orders at once.
  if (view.game === "siegestorm") return <SiegeTable rules={game.presets[0] as ArcadeRules} seats={view.seats} seed={0} stream={driver} onLeave={onLeave} />;
  return <ArcadeTable game={view.game} rules={game.presets[0] as ArcadeRules} seats={view.seats} seed={0} autofire={loadAutofire()} stream={driver} onLeave={onLeave} />;
}

function Ordered({ view, seat, names, serverNow, act, onLeave }: { view: LiveView; seat: number; names: string[]; serverNow: () => number; act: (move: unknown) => Promise<unknown>; onLeave: () => void }) {
  const latest = useRef({ view, version: 0 });
  if (latest.current.view !== view) latest.current = { view, version: latest.current.version + 1 };
  const driver = useMemo<LiveDriver>(
    () => ({
      seat,
      names,
      view: () => latest.current.view,
      version: () => latest.current.version,
      serverNow,
      send: (inputs, gaps) => act({ type: "cmd", inputs, gaps }),
    }),
    [seat, names.join("|")],
  );
  const game = arcadeGame(view.game)!;
  return <ArcadeTable game={view.game} rules={game.presets[0] as ArcadeRules} seats={view.seats} seed={0} autofire={false} live={driver} onLeave={onLeave} />;
}
