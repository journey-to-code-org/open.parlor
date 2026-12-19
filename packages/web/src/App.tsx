import { createRoom } from "@journey-to-code/rooms/client";
import type { PalaceRules } from "@journey-to-code/palace";
import type { RulePreset } from "@journey-to-code/rules";
import { lazy, Suspense, useEffect, useState } from "react";
import { ChallengePage } from "./ChallengePage";
import { EmbedHome } from "./EmbedHome";
import { HousePage } from "./HousePage";
import { houses } from "./housesApi";
import { lobby } from "./lobbyApi";
import { setBugContext } from "./bugReport";
import { LobbyPage } from "./LobbyPage";
import { RoomTable } from "./RoomTable";
import { PalaceSetup } from "./palace/PalaceSetup";
import { Setup } from "./Setup";
// The front page is a Vue island: loaded only when it's shown, so table links don't fetch Vue.
const Home = lazy(() => import("./home/Home").then((m) => ({ default: m.Home })));
import { isArcadeGame, isIdleGame, isKitGame, type ArcadeGameId, type ArcadeLog, type KitGameId } from "@journey-to-code/games";
import type { SoloGameId } from "./GamePicker";
import { ArcadeSetup } from "./arcade/ArcadeSetup";
import { isLiveArcade } from "./arcade/live";
import { lazyScreen } from "./offline/lazy";
import { fetchRace, fetchRunLog } from "./leaders";
import { unpack } from "./arcade/scores";
import { KitSetup } from "./kit/KitSetup";
import { onCourse } from "./golf/CoursePicker";
import { onLane } from "./golf/LanePicker";
import { fiveFrames, nineHoles } from "@journey-to-code/games";
import { LocalKit } from "./kit/LocalKit";
import { WifiHost } from "./wifi/WifiHost";
import { WifiJoin } from "./wifi/WifiJoin";
import { MoveDevice } from "./MoveDevice";
import { TournamentPage } from "./TournamentPage";
import { loadArcadeCrew, loadArcadeRules, loadAutofire, loadKitRules, loadKitSeats, loadGame, loadLastGame, loadName, loadSameRules, loadTableSettings, rememberHouse, rememberPlayed, saveGame, type ArcadeRules, type GameId } from "./storage";

// The tables: each is fetched when a game of its kind is first opened, so a device need only keep
// the kinds its owner wants for playing offline (offline/packs.ts).
const LocalTable = lazyScreen(() => import("./LocalTable").then((m) => m.LocalTable));
const LocalPalace = lazyScreen(() => import("./palace/LocalPalace").then((m) => m.LocalPalace));
const Sketchbook = lazyScreen(() => import("./word/Sketchbook").then((m) => m.Sketchbook));
const IdleTable = lazyScreen(() => import("./idle/IdleTable").then((m) => m.IdleTable));
const Shootout = lazyScreen(() => import("./drive/Shootout").then((m) => m.Shootout));
const ArcadeTable = lazyScreen(() => import("./arcade/ArcadeTable").then((m) => m.ArcadeTable));
const RacePage = lazyScreen(() => import("./RacePage").then((m) => m.RacePage));
const LeadersPage = lazyScreen(() => import("./LeadersPage").then((m) => m.LeadersPage));
const SiegeTable = lazyScreen(() => import("./siege/SiegeTable").then((m) => m.SiegeTable));
const AirHockeyTable = lazyScreen(() => import("./arcade/AirHockeyTable").then((m) => m.AirHockeyTable));
const QuestTable = lazyScreen(() => import("./quest/QuestTable").then((m) => m.QuestTable));
const Peekaboo = lazyScreen(() => import("./peekaboo/Peekaboo").then((m) => m.Peekaboo));
const Cinderkeep = lazyScreen(() => import("./cinder/Cinderkeep").then((m) => m.Cinderkeep));
const Skyrift = lazyScreen(() => import("./skyrift/Skyrift").then((m) => m.Skyrift));
const Riftrunner = lazyScreen(() => import("./riftrunner/Riftrunner").then((m) => m.Riftrunner));
const Bryce = lazyScreen(() => import("./bryce/Bryce").then((m) => m.Bryce));
const Forehead = lazyScreen(() => import("./forehead/Forehead").then((m) => m.Forehead));
const CounterTable = lazyScreen(() => import("./counter/CounterTable").then((m) => m.CounterTable));
const CourseEditor = lazyScreen(() => import("./golf/editors").then((m) => m.CourseEditor));
const LaneEditor = lazyScreen(() => import("./golf/editors").then((m) => m.LaneEditor));

type Screen =
  | { kind: "home" }
  /** The parlor's leaderboard; with a game, that game's own board. */
  | { kind: "leaders"; game?: string }
  | { kind: "setup" }
  | { kind: "lobby" }
  | { kind: "local"; name: string; preset: RulePreset; seed: number }
  | { kind: "local-palace"; name: string; rules: PalaceRules; seats: number; seed: number }
  | { kind: "sketchbook" }
  | { kind: "local-kit"; game: KitGameId; name: string; /** The other people playing at this device, after `name`. */ others?: string[]; rules: unknown; seats: number; seed: number; /** Leaving goes back to the course (or lane) editor, at this one. */ back?: string }
  | { kind: "wifi-host"; game: KitGameId; name: string; /** The other people playing at the host's device. */ others?: string[]; rules: unknown; seats: number; seed: number }
  | { kind: "wifi-join" }
  | { kind: "move" }
  /** Peekaboo, the baby game: played here, or a video call joined from its link (`?peekaboo=join#code`). */
  | { kind: "peekaboo" }
  /** Cinderkeep, the action platformer: a game of its own on a canvas, kept on this device. */
  | { kind: "cinder" }
  /** Skyrift, the 3-D flying shooter: a game of its own, kept on this device. */
  | { kind: "skyrift" }
  /** Riftrunner, Skyrift on rails in the manner of After Burner: a game of its own, kept on this device. */
  | { kind: "riftrunner" }
  /** Bryce's Lunch Break, the sniper game: a game of its own, kept on this device. */
  | { kind: "bryce" }
  /** Forehead, the video-call guessing game: a call started here, or joined from its link (`?forehead=join#code`). */
  | { kind: "forehead" }
  | { kind: "arcade"; game: ArcadeGameId; rules: ArcadeRules; seats: number; seed: number; autofire: boolean; rival?: { name: string; score: number }; watch?: boolean; replay?: { seed: number; log: ArcadeLog<unknown> }; resume?: { log: ArcadeLog<unknown> } }
  | { kind: "golf"; id: string }
  | { kind: "lane"; id: string }
  | { kind: "room"; id: string; house: string | null }
  | { kind: "house"; slug: string; code: string | null }
  | { kind: "tournament"; slug: string; id: string }
  | { kind: "challenge"; code: string }
  /** A run on the leaderboard to race, from a friend's link. */
  | { kind: "race"; game: string; id: string };

/** The screen is in the URL, so links work and the back button does what people expect. */
function fromUrl(): Screen {
  const q = new URLSearchParams(location.search);
  const table = q.get("table");
  const house = q.get("house");
  if (table) return { kind: "room", id: table, house };
  const tournament = q.get("tournament");
  if (house && tournament) return { kind: "tournament", slug: house, id: tournament };
  if (house) return { kind: "house", slug: house, code: q.get("code") };
  const challenge = q.get("challenge");
  if (challenge) return { kind: "challenge", code: challenge };
  // ?race=<game>/<id>: a run on the leaderboard a friend sent, to beat.
  const race = /^([A-Za-z0-9_-]+)\/([a-z0-9]+)$/.exec(q.get("race") ?? "");
  if (race) return { kind: "race", game: race[1]!, id: race[2]! };
  if (q.get("lobby")) return { kind: "lobby" };
  // The leaderboard: ?leaders=1 for the whole of it, ?leaders=<game> for one game's board.
  const leaders = q.get("leaders");
  if (leaders) return leaders === "1" ? { kind: "leaders" } : { kind: "leaders", game: leaders };
  // A table on this wifi: the host's QR code is a link here, with their offer after the #.
  if (q.get("wifi")) return { kind: "wifi-join" };
  // The same player on another device: its QR code is a link here, with the code after the #.
  if (q.get("me")) return { kind: "move" };
  if (q.get("peekaboo")) return { kind: "peekaboo" };
  if (q.get("forehead")) return { kind: "forehead" };
  if (q.get("cinder")) return { kind: "cinder" };
  if (q.get("skyrift")) return { kind: "skyrift" };
  if (q.get("riftrunner")) return { kind: "riftrunner" };
  if (q.get("bryce")) return { kind: "bryce" };
  const golf = q.get("golf");
  if (golf) return { kind: "golf", id: golf };
  const lane = q.get("lane");
  if (lane) return { kind: "lane", id: lane };
  // A game named in the address (or the blog embed) goes to its setup; otherwise the front page.
  return q.get("game") || q.get("embed") === "1" ? { kind: "setup" } : { kind: "home" };
}

const gameInUrl = (): GameId | SoloGameId | null => {
  const q = new URLSearchParams(location.search);
  const asked = q.get("game");
  if (asked === "palace" || asked === "spades" || isKitGame(asked)) return asked as GameId;
  return isArcadeGame(asked) || isIdleGame(asked) ? asked : null;
};

function go(params: Record<string, string | null>) {
  const url = new URL(location.href);
  url.search = "";
  // What follows the # is a wifi table's offer (wifi/signal.ts): it belongs to the screen it came with.
  url.hash = "";
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  history.pushState(null, "", url);
}

export function App() {
  const [screen, setScreen] = useState<Screen>(fromUrl);
  const embedded = new URLSearchParams(location.search).get("embed") === "1";
  const [game, setGame] = useState<GameId | SoloGameId>(() => gameInUrl() ?? loadGame());
  /** A run on the leaderboard played again, to watch: its rules, crew, seed and every move. */
  const watchRun = async (g: string, id: string) => {
    const [run, logz] = await Promise.all([fetchRace(g, id), fetchRunLog(g, id)]);
    const log = logz ? await unpack(logz) : null;
    if (!run || !log || !isArcadeGame(run.game)) return false;
    setGame(run.game);
    go({ game: run.game });
    setScreen({ kind: "arcade", game: run.game, rules: run.rules, seats: run.seats, autofire: loadAutofire(), seed: run.seed, rival: { name: run.name, score: run.score }, watch: true, replay: { seed: run.seed, log } });
    return true;
  };
  /** The game played last, again at once with the rules it was played with (from the front page): its setup page is where leaving goes. */
  const quickPlay = (g: GameId | SoloGameId) => {
    const seed = Math.floor(Math.random() * 2 ** 31);
    if (!isArcadeGame(g) && !isKitGame(g)) return pickGame(g);
    rememberPlayed(g);
    setGame(g);
    go({ game: g });
    scrollTo(0, 0);
    if (isArcadeGame(g)) return setScreen({ kind: "arcade", game: g, rules: loadArcadeRules(g), seats: loadArcadeCrew(g), autofire: loadAutofire(), seed });
    setScreen({ kind: "local-kit", game: g, name: loadName() || "You", rules: loadKitRules(g), seats: loadKitSeats(g), seed });
  };
  const openLeaders = (game?: string) => {
    go({ leaders: game ?? "1" });
    setScreen(game ? { kind: "leaders", game } : { kind: "leaders" });
    scrollTo(0, 0);
  };
  const pickGame = (g: GameId | SoloGameId) => {
    // The game to come back to is a table game: an arcade game is a visit.
    if (!isArcadeGame(g) && !isIdleGame(g)) saveGame(g);
    // Every game counts towards the front page's "Jump back in", the arcade's too.
    rememberPlayed(g);
    setGame(g);
    go(embedded ? { embed: "1", game: g } : { game: g });
    setScreen({ kind: "setup" });
    scrollTo(0, 0);
  };

  // In the embed there is no front page to go back to: the "all games" buttons are hidden (styles.css).
  useEffect(() => {
    document.documentElement.classList.toggle("in-embed", embedded);
  }, [embedded]);

  // A bug report says which screen and game it came from.
  useEffect(() => {
    const practice = screen.kind === "local" || screen.kind === "local-palace" || screen.kind === "local-kit";
    const wifi = screen.kind === "wifi-host" || screen.kind === "wifi-join";
    const itsGame = screen.kind === "local" ? "spades" : screen.kind === "local-palace" ? "palace" : screen.kind === "local-kit" || screen.kind === "wifi-host" || screen.kind === "arcade" ? screen.game : screen.kind === "setup" ? game : undefined;
    setBugContext({
      screen: screen.kind === "arcade" ? "arcade" : practice ? "practice table" : wifi ? "wifi table" : screen.kind === "room" ? "table" : `${screen.kind}${embedded ? " (embedded)" : ""}`,
      game: itsGame,
      table: screen.kind === "room" ? screen.id : undefined,
    });
  }, [screen, game, embedded]);

  // "🏆 Leaderboard" on a game's setup page (LeadersLink.tsx) asks for that game's board.
  useEffect(() => {
    const onLeaders = (e: Event) => openLeaders((e as CustomEvent<string | undefined>).detail);
    addEventListener("parlor:leaders", onLeaders);
    return () => removeEventListener("parlor:leaders", onLeaders);
  }, []);

  useEffect(() => {
    const onPop = () => {
      setScreen(fromUrl());
      const g = gameInUrl();
      if (g) setGame(g);
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);

  /** The front page; inside the blog embed, the game's own practice screen. */
  /** The Mini Golf course editor: a course of yours, someone else's to copy, or "new". */
  const editCourse = (id: string) => {
    go({ golf: id });
    setScreen({ kind: "golf", id });
    scrollTo(0, 0);
  };
  /** The bowling lane editor: a lane of yours, someone else's to copy, or "new". */
  const editLane = (id: string) => {
    go({ lane: id });
    setScreen({ kind: "lane", id });
    scrollTo(0, 0);
  };
  const home = () => {
    if (embedded) {
      go({ embed: "1", game });
      setScreen({ kind: "setup" });
      return;
    }
    go({});
    setScreen({ kind: "home" });
    scrollTo(0, 0);
  };
  const openHouse = (slug: string) => {
    go({ house: slug });
    setScreen({ kind: "house", slug, code: null });
  };
  const openTournament = (slug: string, id: string) => {
    go({ house: slug, tournament: id });
    setScreen({ kind: "tournament", slug, id });
  };
  const openTable = (id: string, house: string | null) => {
    go({ table: id, house });
    setScreen({ kind: "room", id, house });
  };
  /** A live arcade table: for people sent the link, for anyone looking for the game, or at one of the player's houses. */
  const openTogether = async (game: ArcadeGameId, rules: ArcadeRules, seats: number, where: string) => {
    const settings = loadTableSettings();
    if (where === "link") return openTable(await createRoom({ game, rules, seats }, { settings }), null);
    if (where === "lobby") {
      // Someone the parlor knows by name is seated at a waiting table straight away, or at a new one
      // everyone can see. Someone it doesn't opens a table and can open it to everyone once seated.
      const name = loadName().trim();
      if (!name) return openTable(await createRoom({ game, rules, seats }, { settings }), null);
      return openTable((await lobby.join({ game: game as never, name, rules, seats, settings })).id, null);
    }
    return openTable((await houses.openTable(where, undefined, game as never, seats, settings, rules)).id, where);
  };
  const openLobby = () => {
    go({ lobby: "1" });
    setScreen({ kind: "lobby" });
    scrollTo(0, 0);
  };
  /** A seat at an open table waiting for this game, or a new open table to wait at. */
  const findPlayers = async (g: GameId, name: string, rules: unknown, seats?: number) => {
    const { id } = await lobby.join({ game: g, name, rules, seats, settings: loadTableSettings(), sameRules: loadSameRules() });
    openTable(id, null);
  };

  // Inside the <card-room> embed on someone's page: practice only. An arcade or idle game is played
  // against the game itself, so it keeps its own screens below, without the ways out to a table.
  if (embedded && screen.kind === "setup" && !isArcadeGame(game) && !isIdleGame(game)) {
    return (
      <EmbedHome
        game={game}
        onPractice={(name, rules, seats) => {
          const seed = Math.floor(Math.random() * 2 ** 31);
          setScreen(
            isKitGame(game)
              ? { kind: "local-kit", game, name, rules, seats, seed }
              : game === "palace"
                ? { kind: "local-palace", name, rules: rules as PalaceRules, seats, seed }
                : { kind: "local", name, preset: rules as RulePreset, seed },
          );
        }}
      />
    );
  }
  if (screen.kind === "home")
    return (
      <Suspense fallback={<main className="home" />}>
        <Home
          last={loadLastGame()}
          onPick={pickGame}
          onOpenHouse={openHouse}
          onLobby={openLobby}
          onMove={() => {
            go({ me: "move" });
            setScreen({ kind: "move" });
            scrollTo(0, 0);
          }}
          onLeaders={() => openLeaders()}
          onAgain={quickPlay}
          onWifi={() => {
            go({ wifi: "join" });
            setScreen({ kind: "wifi-join" });
            scrollTo(0, 0);
          }}
        />
      </Suspense>
    );
  if (screen.kind === "lobby") return <LobbyPage onOpenTable={(id) => openTable(id, null)} onLeave={home} />;
  if (screen.kind === "leaders")
    return (
      <Suspense fallback={<main className="leaders" />}>
        <LeadersPage
          key={screen.game ?? ""}
          game={screen.game}
          onLeave={home}
          onPick={pickGame}
          onGame={openLeaders}
          onRace={(g, id) => {
            go({ race: `${g}/${id}` });
            setScreen({ kind: "race", game: g, id });
            scrollTo(0, 0);
          }}
          onWatch={watchRun}
        />
      </Suspense>
    );
  if (screen.kind === "local") return <LocalTable key={screen.seed} {...screen} onLeave={home} />;
  if (screen.kind === "local-palace") return <LocalPalace key={screen.seed} {...screen} onLeave={home} />;
  if (screen.kind === "wifi-host") return <WifiHost key={screen.seed} {...screen} onLeave={() => setScreen({ kind: "setup" })} />;
  if (screen.kind === "wifi-join") return <WifiJoin onLeave={home} />;
  if (screen.kind === "peekaboo") return <Peekaboo onLeave={home} />;
  if (screen.kind === "forehead") return <Forehead onLeave={home} />;
  if (screen.kind === "cinder") return <Cinderkeep onLeave={home} />;
  if (screen.kind === "skyrift") return <Skyrift onLeave={home} />;
  if (screen.kind === "riftrunner") return <Riftrunner onLeave={home} />;
  if (screen.kind === "bryce") return <Bryce onLeave={home} />;
  if (screen.kind === "move") return <MoveDevice onLeave={home} onOpenHouse={openHouse} />;
  if (screen.kind === "sketchbook") return <Sketchbook onLeave={() => pickGame("drawguess")} />;
  if (screen.kind === "local-kit")
    return (
      <LocalKit
        key={screen.seed}
        {...screen}
        onLeave={screen.back ? () => (screen.game === "bowling" ? editLane : editCourse)(screen.back!) : home}
        // The same game again, at once: the same rules and players, a new deal.
        onAgain={() => setScreen({ ...screen, seed: Math.floor(Math.random() * 2 ** 31) })}
      />
    );
  if (screen.kind === "lane")
    return (
      <LaneEditor
        key={screen.id}
        id={screen.id}
        onLeave={() => pickGame("bowling")}
        onSaved={(id) => {
          const url = new URL(location.href);
          url.searchParams.set("lane", id);
          history.replaceState(null, "", url);
        }}
        onPlay={(lane, name) =>
          setScreen({ kind: "local-kit", game: "bowling", name: loadName() || "You", rules: onLane({ ...fiveFrames }, lane, name), seats: 2, seed: Math.floor(Math.random() * 2 ** 31), back: new URLSearchParams(location.search).get("lane") ?? "new" })
        }
      />
    );
  if (screen.kind === "golf")
    return (
      <CourseEditor
        key={screen.id}
        id={screen.id}
        onLeave={() => pickGame("minigolf")}
        onSaved={(id) => {
          // The address says which course this is now, without a new step for the back button.
          const url = new URL(location.href);
          url.searchParams.set("golf", id);
          history.replaceState(null, "", url);
        }}
        onPlay={(course, holes) =>
          setScreen({ kind: "local-kit", game: "minigolf", name: loadName() || "You", rules: { ...onCourse({ ...nineHoles }, course), holes }, seats: 2, seed: Math.floor(Math.random() * 2 ** 31), back: new URLSearchParams(location.search).get("golf") ?? "new" })
        }
      />
    );
  if (screen.kind === "room") {
    return <RoomTable key={screen.id} id={screen.id} onLeave={screen.house ? () => openHouse(screen.house!) : home} onOpenTable={(next) => openTable(next, screen.house ?? null)} />;
  }
  if (screen.kind === "race")
    return (
      <Suspense fallback={<main className="leaders" />}>
        <RacePage
          game={screen.game}
          id={screen.id}
          onHome={home}
          onSetup={(g) => pickGame(g as GameId | SoloGameId)}
          onRace={(run) => {
            if (!isArcadeGame(run.game)) return;
            setGame(run.game);
            go({ game: run.game });
            setScreen({ kind: "arcade", game: run.game, rules: run.rules, seats: run.seats, autofire: loadAutofire(), seed: run.seed, rival: { name: run.name, score: run.score } });
          }}
        />
      </Suspense>
    );
  if (screen.kind === "challenge") return <ChallengePage code={screen.code} onSent={(id) => openTable(id, null)} onLeave={home} />;
  if (screen.kind === "house") {
    return <HousePage key={screen.slug} slug={screen.slug} code={screen.code} onOpenTable={(id) => openTable(id, screen.slug)} onOpenTournament={(id) => openTournament(screen.slug, id)} onLeave={home} />;
  }
  if (screen.kind === "tournament") {
    return <TournamentPage key={screen.id} slug={screen.slug} id={screen.id} onOpenTable={(id) => openTable(id, screen.slug)} onBack={() => openHouse(screen.slug)} />;
  }
  // Air hockey is two ends of one table, with a finger at each: it has a table of its own.
  if (screen.kind === "arcade" && screen.game === "counter") return <CounterTable key={screen.seed} rules={screen.rules} seed={screen.seed} onLeave={() => setScreen({ kind: "setup" })} />;
  if (screen.kind === "arcade" && screen.game === "zubraquest") return <QuestTable key={screen.seed} rules={screen.rules} seed={screen.seed} onLeave={() => setScreen({ kind: "setup" })} />;
  if (screen.kind === "arcade" && screen.game === "siegestorm") return <SiegeTable key={screen.seed} rules={screen.rules} seats={screen.seats} seed={screen.seed} watch={screen.watch} onLeave={() => setScreen({ kind: "setup" })} />;
  if (screen.kind === "arcade" && screen.game === "airhockey") return <AirHockeyTable key={screen.seed} rules={screen.rules} seats={screen.seats} seed={screen.seed} onLeave={() => setScreen({ kind: "setup" })} />;
  if (screen.kind === "arcade") return <ArcadeTable key={`${screen.seed}:${screen.rival?.name ?? ""}`} {...screen} onLeave={() => setScreen({ kind: "setup" })} />;
  if (isIdleGame(game)) return <IdleTable key={game} game={game} onHome={home} />;
  // Road to the Shootout is a game compiled to WebAssembly, shown in a frame of its own.
  if (game === "pinkslips") return <Shootout key={game} onHome={home} />;
  if (isArcadeGame(game)) {
    return <ArcadeSetup key={game} game={game} onHome={home} onPlay={(rules, seats, autofire, rival, watch, replay, resume) => setScreen({ kind: "arcade", game, rules, seats, autofire, seed: resume ? resume.seed : replay ? replay.seed : rival ? rival.seed : Math.floor(Math.random() * 2 ** 31), rival, ...(watch || replay ? { watch: true } : {}), ...(replay ? { replay } : {}), ...(resume ? { resume: { log: resume.log } } : {}) })} onTogether={isLiveArcade(game) && !embedded ? (rules, seats, where) => openTogether(game, rules, seats, where) : undefined} />;
  }
  if (isKitGame(game)) {
    return (
      <KitSetup
        key={game}
        game={game}
        onHome={home}
        onPractice={(name, rules, seats, others) => setScreen({ kind: "local-kit", game, name, others, rules, seats, seed: Math.floor(Math.random() * 2 ** 31) })}
        onWifi={(name, rules, seats, others) => setScreen({ kind: "wifi-host", game, name, others, rules, seats, seed: Math.floor(Math.random() * 2 ** 31) })}
        onFamilyTable={async (rules, seats) => openTable(await createRoom({ game, rules, seats }, { settings: loadTableSettings() }), null)}
        onFindPlayers={(name, rules, seats) => findPlayers(game, name, rules, seats)}
        onOpenHouse={openHouse}
        onEditCourse={editCourse}
        onEditLane={editLane}
        onSketch={() => {
          setScreen({ kind: "sketchbook" });
          scrollTo(0, 0);
        }}
      />
    );
  }
  if (game === "palace") {
    return (
      <PalaceSetup
        onHome={home}
        onPractice={(name, rules, seats) => setScreen({ kind: "local-palace", name, rules, seats, seed: Math.floor(Math.random() * 2 ** 31) })}
        onFamilyTable={async (rules, seats) => openTable(await createRoom({ game: "palace", rules, seats }, { settings: loadTableSettings() }), null)}
        onFindPlayers={(name, rules, seats) => findPlayers("palace", name, rules, seats)}
        onOpenHouse={openHouse}
      />
    );
  }
  return (
    <Setup
      onHome={home}
      onStart={(name, preset) => setScreen({ kind: "local", name, preset, seed: Math.floor(Math.random() * 2 ** 31) })}
      onFamilyTable={async (preset) => openTable(await createRoom(preset, { settings: loadTableSettings() }), null)}
      onFindPlayers={(name, preset) => findPlayers("spades", name, preset)}
      onOpenHouse={openHouse}
      onMakeHouse={async (houseName, you, preset) => {
        const house = await houses.create(houseName, you, preset);
        rememberHouse(house);
        openHouse(house.slug);
      }}
    />
  );
}
