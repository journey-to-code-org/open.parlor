// Peekaboo: a game for a baby (about one year old) and the grown-ups who love him. Tap anywhere and
// a picture pops up and is named; lift the blanket; find the one asked for; sing Old MacDonald; read
// a little book of his own pictures. In a video call one parent is with the baby and the other on
// their own phone, seeing him, sharing the board, turning the pages and playing peekaboo with their
// face. Grammi can send surprises from her phone, which wait in his game until he opens them.
//
// The grown-ups' controls are behind a button that has to be held (a baby's slap opens nothing).
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { LinkNote } from "../call/LinkNote";
import type { Link } from "../call/link";
import { ShareQr } from "../ShareQr";
import { stayAwake } from "../wifi/link";
import { apply, emptyBoard, hint, PADS, PLAY_ALONG_MODES, type BoardEvent, type BoardState, type Bubble, type Heard } from "./board";
import { HOEDOWN, layout, ROUNDS } from "./benny/count";
import { LANES, RIDE_SONG } from "./benny/ride";
import { ALPHABET, ITEMS, letterWords, PLAY_ALONG, stageAt, type Item, type PlayAlongId, type Stage } from "./benny/playalong";
import { joinLink, PeekabooCall, type CallState } from "./call";
import { FxLayer, type Fx } from "./fx";
import { frame, keepSnap, loadWords, saveWords, type Box, type Words } from "./keep";
import { Album, Family, MyPictures, restoreBox, SurpriseBox, Voices, WordsDiary } from "./panels";
import { HoldButton, MODES, ModePicker, Picture, Video } from "./parts";
import { SendSurprise } from "./SendSurprise";
import { markSetup, Setup, setupSeen } from "./setup";
import { effect } from "./sfx";
import bubblesScore from "./pop-pop-bubbles.json";
import bubblesSong from "./pop-pop-bubbles.mp3";
import { BEAT_MS, playTune, singable, timing, verse, type Line } from "./song";
import { MACDONALD, SONG_IDS, SONG_NAMES, SONGBOOK, songOf, songRotation, songThing } from "./songs";
import { makeBook, pageText } from "./story";
import { loadJson, saveJson } from "./store";
import { CATEGORIES, DANCE_IDS, createBag, familyThings, findRound, inPlay, mineThings, placeAt, randomFrom, THINGS, tidyMine, whereIs, type Category, type Mine, type Person, type Settings, type Thing } from "./things";
import theme from "./little-feet-go-stomp.mp3";
import { audioContext, dataUrl, loadFamily, loadSettings, playData, playSong, quiet, songClock, stopSong, recording, saveFamily, saveSettings, say, sayAnd, sounds, tidyFamily } from "./voice";
import "./peekaboo.css";

/** A tap closer than this to the one before is the same slap: babies hit the screen with a whole hand, again and again. */
const TAP_GAP_MS = 650;
/** Bubbles and Music answer quicker taps: a baby bangs a drum faster than he names pictures. */
const QUICK_TAP_GAP_MS = 180;
/** How long a bubble takes to float from the bottom of the board to past its top. */
const BUBBLE_RISE_MS = 9000;
/** How often the leading device blows a bubble by itself, and how many it keeps in the air. */
const BUBBLE_EVERY_MS = 1300;
const BUBBLES_UP = 6;
/** Music's pads: an instrument each (sfx.ts plays them), in a colour each. */
const PAD_LOOKS = [
  { emoji: "🥁", color: "#ef5350" },
  { emoji: "🎹", color: "#ffa726" },
  { emoji: "🎺", color: "#ffee58" },
  { emoji: "🔔", color: "#66bb6a" },
  { emoji: "🎸", color: "#42a5f5" },
  { emoji: "🪈", color: "#ab47bc" },
];
/** Dance's songs: their titles, and the words with when each line starts for the one whose words are shown. */
const DANCE_TITLES: Record<string, string> = {
  stomp: "Little Feet Go Stomp!",
  bubbles: "Pop Pop Bubbles!",
  soda: "Soda Bottle Cowboy!",
  runs: "Benny Boo Runs the Show!",
  whirlwind: "Whirlwind in Overalls!",
  zoo: "Rock the Zoo!",
  "colors-2": "Back in the Colors!",
  joyride: "The Joyride Rhythm!",
};
const BUBBLES_LYRICS = bubblesScore.lines.map((l) => ({ text: l.text, at: (l.at * 60_000) / bubblesScore.bpm }));

/**
 * Benny's songs (benny/songs.ts) are fetched the first time one is wanted, not with the game: they
 * are 20 MB, a pack of their own for playing offline. Rejects with no connection and no copy kept.
 */
type BennySongs = typeof import("./benny/songs");
let bennySongs: Promise<BennySongs> | null = null;
const loadBennySongs = () =>
  (bennySongs ??= import("./benny/songs").then(
    (m) => m,
    (e) => {
      bennySongs = null;
      throw e;
    },
  ));
const NO_SONGS = "Benny's songs need the internet here. To have them without it, keep \"Peekaboo's songs\" in the parlor's offline games.";
/** A song's address: the two that come with the game, or one of Benny's. */
const songUrl = async (id: string) => (id === "stomp" ? theme : id === "bubbles" ? bubblesSong : (await loadBennySongs()).SONG_URLS[id]!);
/** A song's cover, moving when there's a loop of it (Benny's songs only; nothing if they can't be had). */
function Cover({ song }: { song: string | null | undefined }) {
  const [cover, setCover] = useState<{ picture: string; loop?: string } | undefined>();
  useEffect(() => {
    let on = true;
    setCover(undefined);
    if (song)
      loadBennySongs().then(
        (m) => on && setCover(m.SONG_COVERS[song]),
        () => undefined,
      );
    return () => {
      on = false;
    };
  }, [song]);
  if (!cover) return null;
  return cover.loop ? <video className="pk-cover" src={cover.loop} poster={cover.picture} autoPlay muted loop playsInline aria-hidden="true" /> : <img className="pk-cover" src={cover.picture} alt="" />;
}
/** How long a bubble takes to float off the top, from where it was blown. */
const riseMs = (b: Bubble) => Math.round(BUBBLE_RISE_MS * (b.y + 0.25) / 1.35);
/** A song in the songbook, as lines and the length of a beat. */
const songbookLines = (id: string): { lines: Line[]; beat: number } => {
  const song = songOf(id);
  return { lines: song?.lines ?? [], beat: song?.beat ?? BEAT_MS };
};
const POP_LIFE_MS = 5000;
const PEEK_SHOW_MS = 3500;
const FOUND_SHOW_MS = 2800;
const FACE_HIDE_MS = 1800;
/** A photo of his face this long after the moment: his reaction, not the tap. */
const SNAP_DELAY_MS = 700;
const SNAP_GAP_MS = 6000;
const GIFT_POLL_MS = 45_000;
const MINE_KEY = "peekaboo.mine";

/** A surprise from someone's phone, as the baby's device gets it. */
interface Gift {
  id: string;
  from: string;
  picture: string;
  photo: string;
  audio: string;
  note: string;
}

type Wire =
  | BoardEvent
  | { t: "sync"; settings: Settings; family: Person[]; mine: Mine[]; board: BoardState }
  /** A photo taken on one end, kept in both albums. */
  | { t: "snap"; photo: string; caption: string; at: number }
  /** A finger on the other end's board: it sparkles here too, so each sees where the other touches. */
  | { t: "touch"; x: number; y: number }
  /** A surprise being opened on the baby's screen (without its sound: that comes through the call). */
  | { t: "gift"; gift: Omit<Gift, "audio"> | null };

interface GameOptions {
  settings: Settings;
  family: Person[];
  mine: Mine[];
  practice: string[];
  /** This device plays the voice and sounds (the one with the baby). */
  speaks: boolean;
  /** This device moves the game on by itself; in a call only the baby's device does, so the two never both do. */
  leads: boolean;
  /** The story's pages are read out by the device (not when someone is reading them live on a call). */
  reads: boolean;
  send: (w: Wire) => void;
  /** A moment worth a photo of his face. */
  onMoment?: (caption: string) => void;
  /** The baby is playing now (the settings are shut): a sparkle and a chime now and then if nobody touches. */
  awake?: boolean;
}

/** A picture's own sound effect; shapes and colours take a note each from where they come in their kind. */
const playEffect = (th: Thing) => effect(th, Math.max(0, THINGS.filter((x) => x.category === th.category).indexOf(th)));
/** How long nobody has to touch before the board calls for attention, and how many times it does. */
const IDLE_MS = 12_000;
const IDLE_CALLS = 3;

function useGame({ settings, family, mine, practice, speaks, leads, reads, send, onMoment, awake = false }: GameOptions) {
  const [board, setBoard] = useState<BoardState>(() => emptyBoard(settings.mode));
  const [face, setFace] = useState(false);
  const [verseStart, setVerseStartState] = useState(0);
  const verseStartRef = useRef(0);
  const setVerseStart = (at: number) => {
    verseStartRef.current = at;
    setVerseStartState(at);
  };
  const [jump, setJump] = useState(0);
  const fxRef = useRef<Fx | null>(null);
  const said = useRef(0);
  const lastTouch = useRef(performance.now());
  const boardRef = useRef(board);
  boardRef.current = board;
  const all = useMemo(() => new Map([...THINGS, ...familyThings(family), ...mineThings(mine)].map((th) => [th.id, th])), [family, mine]);
  const thing = useCallback((id: string) => all.get(id), [all]);
  const playing = useMemo(() => inPlay(settings, family, randomFrom(Date.now()), mine, practice), [settings, family, mine, practice]);
  const bag = useMemo(() => createBag(playing, randomFrom(Date.now() ^ 0x5bd1e995), practice), [playing, practice]);
  // Old MacDonald's animals: the ones in play, or every animal when animals aren't.
  const singBag = useMemo(() => createBag(singable(playing).length ? singable(playing) : singable(THINGS), randomFrom(Date.now() ^ 0x2545f491), practice), [playing, practice]);
  const lastTap = useRef(0);
  // The songbook in turn, from the songs the grown-ups picked; and Dance's songs in turn.
  const songs = useMemo(() => songRotation(settings.songs, randomFrom(Date.now() ^ 0x68e31da4)), [settings.songs]);
  const danceTurn = useRef(0);
  // Which take of each play-along song is next, and the recording playing now (to keep time with it).
  const alongTurn = useRef<Record<string, number>>({});
  const alongToken = useRef<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [letterAt, setLetterAt] = useState(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const momentRef = useRef(onMoment);
  momentRef.current = onMoment;
  const stopTune = useRef<() => void>(() => {});

  const hear = useCallback(
    (heard: Heard | null) => {
      if (!heard || !speaks) return;
      if (heard.sound) sounds[heard.sound]();
      if (heard.bubble !== undefined) sounds.bubble(heard.bubble);
      const token = ++said.current;
      if (!heard.text) return;
      const th = heard.key ? thing(heard.key) : undefined;
      // Its name first, then its own sound (a moo, a beep), unless something else has been said since.
      const patience = new Promise<void>((done) => setTimeout(done, 1500 + heard.text.length * 90));
      void sayAnd(heard.text, heard.key)
        .then((over) => Promise.race([over, patience]))
        .then(() => th && settingsRef.current.effects && said.current === token && playEffect(th));
    },
    [speaks, thing],
  );

  const set = (state: BoardState) => {
    boardRef.current = state;
    setBoard(state);
  };

  /** Apply an event here; `share` sends it to the other end as well. */
  const run = useCallback(
    (event: BoardEvent, share: boolean) => {
      if (share) send(event);
      if (event.t === "face") {
        setFace(true);
        setTimeout(() => {
          setFace(false);
          hear(apply(boardRef.current, event, thing, settingsRef.current).heard);
        }, FACE_HIDE_MS);
        return;
      }
      const before = boardRef.current;
      const { state, heard } = apply(before, event, thing, settingsRef.current);
      set(state);
      if (event.t === "verse" && state.verse && state !== before) {
        // The song: the grown-up's own singing if they recorded it, the tune otherwise. Each end ends it by itself.
        const macdonald = state.verse.song === MACDONALD;
        const { lines, beat } = macdonald ? { lines: verse(thing(event.id)!), beat: BEAT_MS } : songbookLines(state.verse.song);
        const voiceKey = macdonald ? `song:${event.id}` : `song:songbook:${state.verse.song}`;
        setVerseStart(performance.now());
        const end = () => set(apply(boardRef.current, { t: "sung", key: event.key }, thing, settingsRef.current).state);
        const length = timing(lines, beat).length + 600;
        if (speaks) {
          void recording(voiceKey)
            .catch(() => null)
            .then(async (clip) => {
              if (clip) {
                const over = await sayAnd("", voiceKey);
                await over;
                end();
              } else {
                stopTune.current = playTune(lines, audioContext(), beat);
                setTimeout(end, length);
              }
            });
        } else setTimeout(end, length);
        return;
      }
      if (event.t === "dance" && state !== before) {
        // The song, on the device that makes the sounds; when it has played through, the dance is over.
        if (event.on) setVerseStart(performance.now());
        if (!speaks) return;
        if (!event.on) return stopSong(700);
        void songUrl(state.song ?? "stomp").then(
          (url) => playSong(url, 0.85).ended.then((played) => played && run({ t: "dance", on: false }, true)),
          () => {
            setNotice(NO_SONGS);
            run({ t: "dance", on: false }, true);
          },
        );
        return;
      }
      if (event.t === "ride" && state !== before) {
        if (!speaks) return;
        if (!event.on) return stopSong(700);
        void songUrl(RIDE_SONG).then(
          (url) => playSong(url, 0.85).ended.then((played) => played && run({ t: "ride", on: false }, true)),
          () => {
            setNotice(NO_SONGS);
            run({ t: "ride", on: false }, true);
          },
        );
        return;
      }
      if (event.t === "along" && state !== before) {
        // A play-along song: on the device that makes the sounds; its own clock is the recording's.
        if (event.on) setVerseStart(performance.now());
        if (!speaks) return;
        if (!event.on) {
          alongToken.current = null;
          return stopSong(600);
        }
        const take = PLAY_ALONG[state.mode as PlayAlongId]?.takes[state.along!.take];
        if (!take) return;
        void songUrl(take.song).then(
          (url) => {
            const playing = playSong(url, 0.9);
            alongToken.current = playing.token;
            setVerseStart(performance.now());
            void playing.ended.then((played) => played && run({ t: "along", on: false }, true));
          },
          () => {
            setNotice(NO_SONGS);
            run({ t: "along", on: false }, true);
          },
        );
        return;
      }
      if (event.t === "tapped" && state !== before) {
        // What it was: its own sound (a lion roars), or a boing; and a cheer for the one asked for.
        const item = ITEMS[event.item];
        const th = item?.thing ? thing(item.thing) : undefined;
        if (speaks && !heard) {
          if (th && settingsRef.current.effects) playEffect(th);
          else sounds.boing();
        }
        hear(heard);
        if (heard?.sound === "cheer") fxRef.current?.confetti();
        return;
      }
      if (event.t === "letter" && state !== before) {
        // One letter at a time: the letter, a pause for him to say it too, then what it's for.
        setLetterAt(performance.now());
        if (!speaks) return;
        const words = letterWords(ALPHABET[event.n]!);
        const token = ++said.current;
        void say(words.first);
        setTimeout(() => said.current === token && void say(words.then), 2800);
        if (event.n === 25) setTimeout(() => said.current === token && fxRef.current?.confetti(), 3400);
        return;
      }
      if (event.t === "hoedown" && state !== before) {
        if (!speaks) return;
        if (!event.on) return stopSong(900);
        // The liveliest bit of Whirlwind in Overalls; the theme song if Benny's songs can't be had.
        void songUrl(HOEDOWN.song).then(
          (url) => playSong(url, 0.9, { from: HOEDOWN.from, seconds: HOEDOWN.seconds }),
          () => playSong(theme, 0.9, { seconds: HOEDOWN.seconds }),
        );
        return;
      }
      if (event.t === "note" && state !== before) {
        if (speaks) sounds.pad(event.pad);
        return;
      }
      if (event.t === "blow" && state !== before && speaks && event.y !== undefined) sounds.blow();
      hear(heard);
      if (event.t === "pop" && state !== before) fxRef.current?.burst(event.x, event.y);
      if (event.t === "burst" && state !== before) fxRef.current?.burst(event.x, event.y);
      if (heard?.sound === "cheer") fxRef.current?.confetti();
      if (event.t === "peek" && heard) fxRef.current?.confetti(0.5, 0.5);
      if (event.t === "counted" && heard?.sound === "cheer") momentRef.current?.(`Counted ${heard.text.split("! ").pop()?.replace("!", "").toLowerCase()}!`);
      if (heard?.sound === "cheer" && event.t === "pick") momentRef.current?.(`Found the ${thing(event.id)?.word.toLowerCase()}!`);
      if (event.t === "peek" && heard) momentRef.current?.(`Peekaboo, ${thing(before.hidden!.id)?.word.toLowerCase()}!`);
    },
    [thing, hear, send, speaks],
  );

  useEffect(
    () => () => {
      stopTune.current();
      if (speaks) stopSong(200);
    },
    [speaks],
  );

  // A new mode starts on an empty board.
  useEffect(() => {
    if (boardRef.current.mode !== settings.mode) {
      stopTune.current();
      if (speaks && (boardRef.current.dancing || boardRef.current.along || boardRef.current.hoedown || boardRef.current.riding)) stopSong(500);
      alongToken.current = null;
      set(emptyBoard(settings.mode));
    }
  }, [settings.mode]);

  // Pictures that popped up fade away by themselves (here only: each end fades its own).
  useEffect(() => {
    if (!board.popped.length) return;
    const oldest = board.popped[0]!;
    const timer = setTimeout(() => setBoard((b) => ({ ...b, popped: b.popped.filter((p) => p.key !== oldest.key) })), POP_LIFE_MS);
    return () => clearTimeout(timer);
  }, [board.popped]);

  // Bubbles float off the top by themselves (here only: each end lets its own go).
  useEffect(() => {
    if (!board.bubbles.length) return;
    const timers = board.bubbles.map((b) =>
      setTimeout(() => setBoard((now) => ({ ...now, bubbles: now.bubbles.filter((x) => x.key !== b.key) })), riseMs(b) + 400),
    );
    return () => timers.forEach(clearTimeout);
    // Only the bubbles that are new need a timer: keyed by the list of keys.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.bubbles.map((b) => b.key).join(",")]);

  // Bubbles: the leading device keeps a few in the air, a picture in one of every three.
  useEffect(() => {
    if (!leads || board.mode !== "bubbles") return;
    const timer = setInterval(() => {
      if (boardRef.current.bubbles.length >= BUBBLES_UP) return;
      const id = playing.length && Math.random() < 1 / 3 ? bag.next().id : undefined;
      run({ t: "blow", key: Math.floor(Math.random() * 2 ** 31), x: 0.12 + Math.random() * 0.76, size: 0.7 + Math.random() * 0.6, hue: Math.floor(Math.random() * 360), ...(id ? { id } : {}) }, true);
    }, BUBBLE_EVERY_MS);
    return () => clearInterval(timer);
  }, [leads, board.mode, playing, bag, run]);

  // The device that leads moves the game along: a new picture under the blanket, the next question, a new book.
  useEffect(() => {
    if (!leads || !playing.length) return;
    if (board.mode === "peek" && (!board.hidden || board.hidden.open)) {
      const timer = setTimeout(() => run({ t: "hide", id: bag.next().id }, true), board.hidden ? PEEK_SHOW_MS : 200);
      return () => clearTimeout(timer);
    }
    if (board.mode === "find" && (!board.round || board.round.found) && playing.length >= 2) {
      const timer = setTimeout(() => run({ t: "ask", ...findRound(playing, settings.choices, Math.random, board.round?.target) }, true), board.round ? FOUND_SHOW_MS : 400);
      return () => clearTimeout(timer);
    }
    if (board.mode === "count" && board.hoedown) {
      const timer = setTimeout(() => run({ t: "hoedown", on: false }, true), HOEDOWN.seconds * 1000 + 600);
      return () => clearTimeout(timer);
    }
    if (board.mode === "count" && (!board.count || board.count.done.length === board.count.n)) {
      // The next number, a little after the last was counted; after ten, the hoedown.
      const n = board.count?.n ?? 0;
      const timer = setTimeout(() => run(n >= 10 ? { t: "hoedown", on: true } : { t: "count", n: n + 1 }, true), board.count ? 2600 : 500);
      return () => clearTimeout(timer);
    }
    if (board.mode === "story" && !board.book) {
      const timer = setTimeout(() => run({ t: "book", pages: makeBook(playing, Math.random), read: reads }, true), 300);
      return () => clearTimeout(timer);
    }
  }, [leads, board.mode, board.hidden, board.round, board.book, board.count, board.hoedown, playing, bag, run, settings.choices, reads]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [notice]);

  /** How far into the play-along song it is: the recording's own clock where it plays, the time since it started elsewhere. */
  const alongMs = useCallback(() => (alongToken.current !== null ? songClock(alongToken.current) : null) ?? performance.now() - verseStartRef.current, []);

  /** Turn the story's page: forward, back, or (from the last page) a new book. */
  const turn = useCallback(
    (by: 1 | -1) => {
      const book = boardRef.current.book;
      if (!book) return;
      if (book.page === book.pages.length && by === 1) return run({ t: "book", pages: makeBook(playing, Math.random), read: reads }, true);
      run({ t: "page", n: book.page + by, read: reads }, true);
    },
    [run, playing, reads],
  );

  /** Any touch at all: sparkles at once, here and on the other end, whatever else it does. */
  const touch = useCallback(
    (x: number, y: number) => {
      lastTouch.current = performance.now();
      fxRef.current?.ripple(x, y);
      send({ t: "touch", x, y });
    },
    [send],
  );

  /**
   * A tap on the board (x and y as fractions of it), on a choice, on a picture that popped up, or on
   * a bubble or a pad (`hit`: which, and for a bubble where it had got to). Answers whether it did anything.
   */
  const tap = useCallback(
    (x: number, y: number, on?: string, popped?: number, hit?: { bubble?: number; pad?: number; at?: [number, number]; item?: string; counted?: number; vehicle?: string }): boolean => {
      const now = performance.now();
      const b = boardRef.current;
      const quick = b.mode === "bubbles" || b.mode === "music" || b.mode === "count" || b.mode === "ride" || (PLAY_ALONG_MODES.includes(b.mode) && !!b.along);
      if (now - lastTap.current < (quick ? QUICK_TAP_GAP_MS : TAP_GAP_MS)) return false;
      lastTap.current = now;
      if (b.mode === "tap" && playing.length) {
        // A picture poked says its name again, twice; after that a new one takes its place (babies hit one spot over and over).
        const poked = popped === undefined ? undefined : b.popped.find((p) => p.key === popped);
        if (poked && (poked.pokes ?? 0) < 2) run({ t: "poke", key: poked.key }, true);
        else run({ t: "pop", id: bag.next().id, ...placeAt(x, y), key: Math.floor(Math.random() * 2 ** 31) }, true);
      } else if (b.mode === "peek" && b.hidden && !b.hidden.open) run({ t: "peek" }, true);
      else if (b.mode === "find" && b.round && !b.round.found) run(on ? { t: "pick", id: on } : { t: "again" }, true);
      else if (b.mode === "sing" && !b.verse) {
        const song = songs.next();
        run({ t: "verse", id: song === MACDONALD ? singBag.next().id : song, key: Math.floor(Math.random() * 2 ** 31), song }, true);
      } else if (b.mode === "sing" && b.verse) {
        // Mid-song, a tap makes the picture jump (and an animal call out).
        setJump((j) => j + 1);
        const animal = b.verse.song === MACDONALD ? thing(b.verse.id) : undefined;
        if (speaks && animal && settingsRef.current.effects) playEffect(animal);
        else if (b.verse.song !== MACDONALD) fxRef.current?.burst(x, y);
      } else if (b.mode === "dance" && !b.dancing) {
        const list = settingsRef.current.dances;
        run({ t: "dance", on: true, song: list[danceTurn.current++ % list.length] }, true);
      }
      else if (b.mode === "dance") {
        // While the song plays, every tap is a jump and a burst of stars.
        setJump((j) => j + 1);
        fxRef.current?.burst(x, y);
      } else if (b.mode === "story") turn(x < 0.5 ? -1 : 1);
      else if (b.mode === "bubbles" && hit?.bubble !== undefined) {
        const [bx, by] = hit.at ?? [x, y];
        run({ t: "burst", key: hit.bubble, x: bx, y: by }, true);
      } else if (b.mode === "bubbles") {
        // Anywhere else: a new bubble, blown from the finger.
        run({ t: "blow", key: Math.floor(Math.random() * 2 ** 31), x, y, size: 0.8 + Math.random() * 0.4, hue: Math.floor(Math.random() * 360) }, true);
      } else if (b.mode === "abc" && settingsRef.current.abcSlow) {
        // One letter at a time: the next, and after Z, A again.
        run({ t: "letter", n: b.letter === null ? 0 : (b.letter + 1) % 26 }, true);
      } else if (PLAY_ALONG_MODES.includes(b.mode) && !b.along) {
        const takes = PLAY_ALONG[b.mode as PlayAlongId].takes.length;
        const take = (alongTurn.current[b.mode] ?? 0) % takes;
        alongTurn.current[b.mode] = take + 1;
        run({ t: "along", on: true, take, key: Math.floor(Math.random() * 2 ** 31) }, true);
      } else if (PLAY_ALONG_MODES.includes(b.mode) && hit?.item) {
        const song = PLAY_ALONG[b.mode as PlayAlongId].takes[b.along!.take]!;
        const stage = stageAt(b.mode as PlayAlongId, song.timing, alongMs());
        run({ t: "tapped", item: hit.item, key: Math.floor(Math.random() * 2 ** 31), right: stage.scene.kind === "ask" && stage.scene.find === hit.item }, true);
        fxRef.current?.burst(x, y);
      } else if (PLAY_ALONG_MODES.includes(b.mode)) fxRef.current?.burst(x, y);
      else if (b.mode === "count" && hit?.counted !== undefined && b.count && !b.count.done.includes(hit.counted)) {
        run({ t: "counted", i: hit.counted }, true);
        fxRef.current?.burst(x, y);
      } else if (b.mode === "count" && b.hoedown) {
        setJump((j) => j + 1);
        fxRef.current?.burst(x, y);
      } else if (b.mode === "ride" && !b.riding) run({ t: "ride", on: true }, true);
      else if (b.mode === "ride" && hit?.vehicle) {
        run({ t: "vroom", id: hit.vehicle, key: Math.floor(Math.random() * 2 ** 31) }, true);
        fxRef.current?.burst(x, y);
      } else if (b.mode === "ride") fxRef.current?.burst(x, y);
      else if (b.mode === "music" && hit?.pad !== undefined) {
        run({ t: "note", pad: hit.pad, key: Math.floor(Math.random() * 2 ** 31) }, true);
        fxRef.current?.burst(x, y);
      } else return false;
      return true;
    },
    [playing, bag, singBag, songs, run, turn, thing, speaks, alongMs],
  );

  // Nobody has touched for a while: a sparkle and a soft chime, a few times, then it waits quietly.
  useEffect(() => {
    if (!awake || !speaks) return;
    let calls = 0;
    let since = (lastTouch.current = performance.now());
    const timer = setInterval(() => {
      if (lastTouch.current !== since) {
        since = lastTouch.current;
        calls = 0;
      }
      if (calls >= IDLE_CALLS || boardRef.current.verse || boardRef.current.dancing || boardRef.current.mode === "bubbles" || boardRef.current.along || boardRef.current.hoedown || boardRef.current.riding || performance.now() - since < IDLE_MS * (calls + 1)) return;
      calls++;
      sounds.twinkle();
      fxRef.current?.burst(0.2 + Math.random() * 0.6, 0.25 + Math.random() * 0.5);
    }, 1000);
    return () => clearInterval(timer);
  }, [awake, speaks]);

  return { board, setBoard, boardRef, face, thing, run, tap, touch, turn, playing, verseStart, fxRef, jump, speaks, alongMs, notice, letterAt, family, slow: settings.abcSlow };
}

/** The words being sung, the line being sung now the biggest: a verse's lines, or any lines with when each starts. */
function Lyrics({ lines, beat = BEAT_MS, at: given, start }: { lines: { text: string; sound?: boolean }[]; beat?: number; at?: number[]; start: number }) {
  const starts = useMemo(() => given ?? timing(lines as Line[], beat).starts, [lines, beat, given]);
  const [now, setNow] = useState(performance.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(timer);
  }, []);
  const at = now - start;
  // Before the first line (a song's opening bars), nothing is lit yet.
  let current = given ? -1 : 0;
  starts.forEach((s, i) => at >= s && (current = i));
  if (current < 0) return <div className="pk-lyrics pk-lyrics-wait" aria-hidden="true"><p className="pk-now">🎶</p></div>;
  return (
    <div className="pk-lyrics" aria-live="polite">
      {lines.map((line, i) =>
        Math.abs(i - current) <= 1 ? (
          <p key={i} className={`${i === current ? "pk-now" : ""}${line.sound ? " pk-sound" : ""}`}>
            {line.text}
          </p>
        ) : null,
      )}
    </div>
  );
}

/** A family member's photo for an item that has one: the baby himself (B is for Benny), or his mother. */
function familyPhoto(family: Person[], who: "baby" | "mama"): string | undefined {
  const pick = who === "baby" ? family.find((p) => /benny|baby/i.test(p.name)) ?? family[family.length - 1] : family.find((p) => /mama|mommy|mom/i.test(p.name)) ?? family[0];
  return pick?.photo;
}

/** Something on a play-along board: a letter's block, a colour's splash, an animal; tappable. */
function ItemView({ item, family, size = "big", showLetter = true, className = "" }: { item: Item; family: Person[]; size?: "big" | "small" | "block"; showLetter?: boolean; className?: string }) {
  const photo = item.family ? familyPhoto(family, item.family) : undefined;
  return (
    <div data-item={item.id} className={`pk-item pk-item-${size}${item.color ? " pk-item-color" : ""}${item.letter ? " pk-item-letter" : ""} ${className}`} style={item.color ? { ["--c" as string]: item.color } : item.letter ? { ["--c" as string]: `hsl(${(item.letter.charCodeAt(0) - 65) * 47} 75% 58%)` } : undefined}>
      {size === "block" && item.letter ? (
        <>
          <span className="pk-item-big-letter">{item.letter}</span>
          {photo ? <img src={photo} alt="" draggable={false} /> : <span className="pk-item-emoji">{item.emoji}</span>}
        </>
      ) : (
        <>
          {photo ? <img src={photo} alt="" draggable={false} /> : <span className="pk-item-emoji">{item.emoji}</span>}
          {showLetter && item.letter && <span className="pk-item-badge">{item.letter}</span>}
        </>
      )}
      <span className="pk-item-word">{item.word}</span>
    </div>
  );
}

/** Play-along: the board following the song, worked out from how far into it it is. */
function PlayAlongBoard({ game }: { game: ReturnType<typeof useGame> }) {
  const { board } = game;
  const id = board.mode as PlayAlongId;
  const song = PLAY_ALONG[id];
  const take = song.takes[board.along!.take] ?? song.takes[0]!;
  const [stage, setStage] = useState<Stage>(() => stageAt(id, take.timing, game.alongMs()));
  useEffect(() => {
    const timer = setInterval(() => setStage(stageAt(id, take.timing, game.alongMs())), 60);
    return () => clearInterval(timer);
  }, [id, take, game]);
  // A party: confetti, once each.
  const lastParty = useRef<number | null>(null);
  useEffect(() => {
    if (stage.party !== null && stage.party !== lastParty.current) game.fxRef.current?.confetti();
    lastParty.current = stage.party;
  }, [stage.party, game.fxRef]);
  const scene = stage.scene;
  const family = game.family;
  const item = (x: string) => ITEMS[x]!;
  // On the beat: a hop that peaks just after it.
  const hop = Math.sin(Math.PI * Math.min(1, stage.beat * 1.6)) * (stage.beat < 0.62 ? 1 : 0);
  const tappedKey = board.tapped ? `${board.tapped.item}:${board.tapped.key}` : "";
  const isTapped = (x: string) => board.tapped?.item === x;
  return (
    <div className={`pk-along pk-along-${scene.kind}${stage.party !== null ? " pk-party" : ""}`} style={{ ["--hop" as string]: hop.toFixed(3) }}>
      {scene.kind === "title" && (
        <div className="pk-along-title">
          <Cover song={take.song} />
          <span className="pk-along-emoji">{song.emoji}</span>
          <p>{song.title}</p>
        </div>
      )}
      {scene.kind === "blocks" && (
        <div className="pk-blocks">
          {scene.items.map((x) => (
            <ItemView key={x === scene.items.at(-1) ? `${x}:new` : x} item={item(x)} family={family} size="block" className={isTapped(x) ? `pk-tapped k${tappedKey}` : ""} />
          ))}
        </div>
      )}
      {scene.kind === "tap" && (
        <>
          <div className="pk-along-row">
            {scene.items.slice(0, -1).map((x) => (
              <ItemView key={x} item={item(x)} family={family} size="small" className={isTapped(x) ? "pk-tapped" : ""} />
            ))}
          </div>
          <div className="pk-along-now" key={scene.now}>
            <div key={isTapped(scene.now) ? tappedKey : "still"} className={isTapped(scene.now) ? "pk-tapped" : ""}>
              <ItemView item={item(scene.now)} family={family} />
            </div>
          </div>
        </>
      )}
      {scene.kind === "bounce" && (
        <div className={`pk-bouncers${scene.items.length > 8 ? " pk-many" : ""}`}>
          {scene.items.map((x, i) => (
            <div key={x} className="pk-bouncer" style={{ ["--i" as string]: i }}>
              <ItemView item={item(x)} family={family} size={item(x).letter ? "block" : "big"} className={isTapped(x) ? "pk-tapped" : ""} />
            </div>
          ))}
        </div>
      )}
      {scene.kind === "spell" && (
        <div className={`pk-spell${scene.items.length > 12 ? " pk-many" : ""}`}>
          {scene.items.map((x) => (
            <span key={x} data-item={x} className={`pk-spell-letter${scene.lit.includes(x) ? " pk-lit" : ""}`} style={{ ["--c" as string]: `hsl(${(x.charCodeAt(0) - 65) * 47} 75% 58%)` }}>
              {x}
            </span>
          ))}
        </div>
      )}
      {scene.kind === "ask" && (
        <>
          <p className="pk-question">Where's the {item(scene.find).word.toLowerCase()}?</p>
          <div className="pk-ask">
            {scene.items.map((x) => (
              <ItemView key={x} item={item(x)} family={family} className={board.found.includes(x) ? "pk-found-it" : isTapped(x) && x !== scene.find ? "pk-wiggle" : ""} />
            ))}
          </div>
        </>
      )}
      {stage.text && (
        <div className="pk-lyrics pk-along-words" aria-live="polite">
          <p className="pk-now">{stage.text}</p>
          {stage.next && <p>{stage.next}</p>}
        </div>
      )}
    </div>
  );
}

/** ABC one letter at a time: the letter, big, with what it's for, and an ear while it's his turn to say it. */
function LetterCard({ game }: { game: ReturnType<typeof useGame> }) {
  const n = game.board.letter;
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((t) => t + 1), 250);
    return () => clearInterval(timer);
  }, []);
  if (n === null)
    return (
      <div className="pk-sing-invite" aria-hidden="true">
        <span>🔤</span>
        <p>Tap for A!</p>
        <p className="pk-invite-sub">One letter at a time</p>
      </div>
    );
  const item = ITEMS[ALPHABET[n]!]!;
  const since = performance.now() - game.letterAt;
  return (
    <div className="pk-letter-card" key={n}>
      <ItemView item={item} family={game.family} size="block" />
      <p className="pk-letter-say">{since < 2800 ? `${item.letter}… 👂 your turn!` : letterWords(item.letter!).then}</p>
      <div className="pk-letter-strip" aria-hidden="true">
        {ALPHABET.map((l, i) => (
          <span key={l} className={i === n ? "pk-on" : i < n ? "pk-done" : ""}>
            {l}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Count: the round's things to tap, each numbered as it's counted; and after ten, the hoedown. */
function CountBoard({ game }: { game: ReturnType<typeof useGame> }) {
  const { board } = game;
  if (board.hoedown)
    return (
      <div className="pk-hoedown">
        <p className="pk-dance-title">🤠 Yee-haw! Hoedown!</p>
        <div key={game.jump} className={`pk-hoedancers${game.jump ? " pk-jump" : ""}`}>
          {ROUNDS.map((r, i) => (
            <span key={r.n} className="pk-hoedancer" style={{ ["--i" as string]: i }}>
              {r.emoji}
            </span>
          ))}
        </div>
      </div>
    );
  const count = board.count;
  const round = count ? ROUNDS.find((r) => r.n === count.n) : undefined;
  if (!count || !round) return <p className="pk-invite" aria-hidden="true">🔢</p>;
  const done = count.done.length === count.n;
  return (
    <div className={`pk-count${done ? " pk-count-done" : ""}`} key={count.n}>
      <p className="pk-count-title">
        <b>{done ? count.n : count.done.length || ""}</b> {done ? (count.n === 1 ? round.one : round.many) : count.n === 1 ? `${round.one}` : `${round.many}`}
      </p>
      {layout(count.n).map((at, i) => {
        const k = count.done.indexOf(i);
        return (
          <button key={i} type="button" data-count={i} className={`pk-counted${k >= 0 ? " pk-is-counted" : ""}`} style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, ["--i" as string]: i }} aria-label={k >= 0 ? `${round.one} ${k + 1}` : `A ${round.one}`}>
            <span className="pk-counted-emoji">{round.emoji}</span>
            {k >= 0 && <span className="pk-count-badge">{k + 1}</span>}
          </button>
        );
      })}
      {done && <Stars />}
    </div>
  );
}

/** Joyride: lanes of things that go, rolling by while the song plays; the one tapped bounces. */
function RideBoard({ game }: { game: ReturnType<typeof useGame> }) {
  const { board } = game;
  if (!board.riding)
    return (
      <div className="pk-sing-invite" aria-hidden="true">
        <Cover song={RIDE_SONG} />
        <p>{DANCE_TITLES[RIDE_SONG]}</p>
        <p className="pk-invite-sub">🚗 Tap to ride!</p>
      </div>
    );
  return (
    <div className="pk-ride">
      <div className="pk-road">
        {LANES.map(({ lane, rightward, seconds, vehicles }) => (
          <div key={lane} className={`pk-lane${rightward ? " pk-rightward" : ""}`} style={{ ["--lane" as string]: lane, ["--secs" as string]: `${seconds}s` }}>
            {vehicles.map((v, i) => (
              <button key={v.id} type="button" data-vehicle={v.id} className={`pk-vehicle${board.vroom?.id === v.id ? " pk-vroomed" : ""}`} style={{ ["--i" as string]: i }} aria-label={v.word}>
                <span key={board.vroom?.id === v.id ? board.vroom.key : 0} className="pk-vehicle-emoji">
                  {v.emoji}
                </span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The board: what the baby sees and taps. */
function Board({ game, children }: { game: ReturnType<typeof useGame>; children?: React.ReactNode }) {
  const { board, thing, tap } = game;
  const el = useRef<HTMLDivElement>(null);
  const at = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = el.current!.getBoundingClientRect();
    return [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height] as const;
  };
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    const hit = e.target as HTMLElement;
    if (hit.closest("[data-own-tap]")) return;
    const [x, y] = at(e);
    game.touch(x, y);
    const on = hit.closest<HTMLElement>("[data-thing]")?.dataset.thing;
    const popped = hit.closest<HTMLElement>("[data-pop]")?.dataset.pop;
    // A bubble: where it has floated to now, for its pop to burst from.
    const bubble = hit.closest<HTMLElement>("[data-bubble]");
    const pad = hit.closest<HTMLElement>("[data-pad]")?.dataset.pad;
    const item = hit.closest<HTMLElement>("[data-item]")?.dataset.item;
    const counted = hit.closest<HTMLElement>("[data-count]")?.dataset.count;
    const vehicle = hit.closest<HTMLElement>("[data-vehicle]")?.dataset.vehicle;
    let bubbleAt: [number, number] | undefined;
    if (bubble) {
      const box = el.current!.getBoundingClientRect();
      const b = bubble.getBoundingClientRect();
      bubbleAt = [(b.left + b.width / 2 - box.left) / box.width, (b.top + b.height / 2 - box.top) / box.height];
    }
    const did = tap(x, y, on, popped === undefined ? undefined : Number(popped), { bubble: bubble ? Number(bubble.dataset.bubble) : undefined, pad: pad === undefined ? undefined : Number(pad), at: bubbleAt, item, counted: counted === undefined ? undefined : Number(counted), vehicle });
    if (game.speaks) {
      if (!did) sounds.tick();
      navigator.vibrate?.(8);
    }
  };
  /** A finger dragged across the board leaves a trail of stars. */
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && !e.buttons) return;
    game.fxRef.current?.trail(...at(e));
  };
  const target = board.round ? thing(board.round.target) : undefined;
  const hidden = board.hidden ? thing(board.hidden.id) : undefined;
  const singing = board.verse?.song === MACDONALD ? thing(board.verse.id) : undefined;
  const fromBook = board.verse && board.verse.song !== MACDONALD ? songOf(board.verse.song) : undefined;
  const danceTitle = board.song ? DANCE_TITLES[board.song] : undefined;
  const book = board.book;
  const page = book && book.page < book.pages.length ? thing(book.pages[book.page]!) : undefined;
  return (
    <div ref={el} className={`pk-board pk-mode-${board.mode}`} onPointerDown={down} onPointerMove={move} role="application" aria-label="The baby's board: tap anywhere">
      <div className="pk-sky" aria-hidden="true" />
      {board.mode === "tap" && !board.popped.length && <p className="pk-invite" aria-hidden="true">👋</p>}
      {board.popped.map((p) => {
        const th = thing(p.id);
        return th ? (
          <div key={`${p.key}:${p.pokes ?? 0}`} data-pop={p.key} className={`pk-pop ${p.pokes ? "pk-poked" : `pk-in-${th.category}`}`} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>
            <Picture thing={th} />
          </div>
        ) : null;
      })}
      {board.mode === "peek" && hidden && (
        <div className={`pk-peek${board.hidden!.open ? " pk-open" : ""}`}>
          <Picture thing={hidden} />
          <span className="pk-eyes" aria-hidden="true">
            👀
          </span>
          <div className="pk-blanket" aria-hidden="true" />
        </div>
      )}
      {board.mode === "find" && board.round && target && (
        <>
          <p className="pk-question">{whereIs(target)}</p>
          <div className="pk-choices">
            {board.round.choices.map((id) => {
              const th = thing(id);
              if (!th) return null;
              const state = board.round!.found ? (id === board.round!.target ? "pk-found" : "pk-faded") : id === board.round!.wrong ? "pk-wiggle" : hint(board) && id === board.round!.target ? "pk-hint" : "";
              return (
                <button key={`${board.round!.target}:${id}`} type="button" data-thing={id} className={`pk-choice ${state}`} aria-label={th.word}>
                  <Picture thing={th} />
                </button>
              );
            })}
          </div>
          {board.round.found && <Stars />}
        </>
      )}
      {board.mode === "sing" &&
        (fromBook ? (
          <div className="pk-sing" key={board.verse!.key}>
            <div className="pk-notes" aria-hidden="true">
              {["🎵", "🎶", "🎵", "🎶", "🎵"].map((n, i) => (
                <span key={i} style={{ ["--i" as string]: i }}>
                  {n}
                </span>
              ))}
            </div>
            <p className="pk-song-title">{fromBook.name}</p>
            <div className="pk-bounce">
              <div key={game.jump} className={`pk-song-pictures${game.jump ? " pk-jump" : ""}`} aria-hidden="true">
                {fromBook.emoji.map((e, i) => (
                  <span key={i} style={{ ["--i" as string]: i }}>
                    {e}
                  </span>
                ))}
              </div>
            </div>
            <Lyrics lines={fromBook.lines} beat={fromBook.beat ?? BEAT_MS} start={game.verseStart} />
          </div>
        ) : singing ? (
          <div className="pk-sing" key={board.verse!.key}>
            <div className="pk-notes" aria-hidden="true">
              {["🎵", "🎶", "🎵", "🎶", "🎵"].map((n, i) => (
                <span key={i} style={{ ["--i" as string]: i }}>
                  {n}
                </span>
              ))}
            </div>
            <div className="pk-bounce">
              <div key={game.jump} className={game.jump ? "pk-jump" : ""}>
                <Picture thing={singing} />
              </div>
            </div>
            <Lyrics lines={verse(singing)} start={game.verseStart} />
          </div>
        ) : (
          <div className="pk-sing-invite" aria-hidden="true">
            <span>🎤</span>
            <p>🎵 Tap to sing!</p>
          </div>
        ))}
      {board.mode === "dance" &&
        (board.dancing ? (
          <div className="pk-dance">
            <div className="pk-notes" aria-hidden="true">
              {["🎵", "🎶", "🎵", "🎶", "🎵"].map((n, i) => (
                <span key={i} style={{ ["--i" as string]: i }}>
                  {n}
                </span>
              ))}
            </div>
            <Cover song={board.song} />
            <p className="pk-dance-title">{danceTitle ?? "Little Feet Go Stomp!"}</p>
            {board.song === "bubbles" && <Lyrics lines={BUBBLES_LYRICS} at={BUBBLES_LYRICS.map((l) => l.at)} start={game.verseStart} />}
            <div key={game.jump} className={`pk-dancers${game.jump ? " pk-jump" : ""}`}>
              {game.playing.slice(0, 6).map((th, i) => (
                <div key={th.id} className="pk-dancer" style={{ ["--i" as string]: i }}>
                  <Picture thing={th} />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="pk-sing-invite" aria-hidden="true">
            <span>💃</span>
            <p>🎶 Tap to dance!</p>
          </div>
        ))}
      {board.mode === "bubbles" && (
        <>
          {!board.bubbles.length && <p className="pk-invite" aria-hidden="true">🫧</p>}
          {board.bubbles.map((b) => {
            const th = b.id ? thing(b.id) : undefined;
            return (
              <div
                key={b.key}
                data-bubble={b.key}
                className="pk-bubble"
                style={{ left: `${b.x * 100}%`, ["--from" as string]: `${b.y * 100}%`, ["--size" as string]: b.size, ["--hue" as string]: b.hue, ["--rise" as string]: `${riseMs(b)}ms` }}
                aria-label={th ? `A bubble with a ${th.word.toLowerCase()} in it` : "A bubble"}
              >
                <div className="pk-bubble-wobble">{th && <Picture thing={th} />}</div>
              </div>
            );
          })}
        </>
      )}
      {board.mode === "music" && (
        <div className="pk-pads">
          {PAD_LOOKS.slice(0, PADS).map((pad, i) => (
            <button
              key={board.hit?.pad === i ? `${i}:${board.hit.key}` : i}
              type="button"
              data-pad={i}
              className={`pk-pad${board.hit?.pad === i ? " pk-hit" : ""}`}
              style={{ ["--pad" as string]: pad.color }}
              aria-label={`Play the ${["drum", "piano", "trumpet", "bell", "guitar", "whistle"][i]}`}
            >
              <span aria-hidden="true">{pad.emoji}</span>
            </button>
          ))}
        </div>
      )}
      {PLAY_ALONG_MODES.includes(board.mode) &&
        (board.mode === "abc" && game.slow ? (
          <LetterCard game={game} />
        ) : board.along ? (
          <PlayAlongBoard game={game} />
        ) : (
          <div className="pk-sing-invite" aria-hidden="true">
            <span>{PLAY_ALONG[board.mode as PlayAlongId].emoji}</span>
            <p>{PLAY_ALONG[board.mode as PlayAlongId].title}</p>
            <p className="pk-invite-sub">🎶 Tap to play along!</p>
          </div>
        ))}
      {board.mode === "count" && <CountBoard game={game} />}
      {board.mode === "ride" && <RideBoard game={game} />}
      {game.notice && <p className="pk-notice">{game.notice}</p>}
      {board.mode === "story" && book && (
        <div className="pk-book" key={book.page}>
          {page ? (
            <>
              <Picture thing={page} />
              <p className="pk-page-text">{pageText(page)}</p>
            </>
          ) : (
            <>
              <div className="pk-goodnight">
                {book.pages.map((id) => {
                  const th = thing(id);
                  return th ? <Picture key={id} thing={th} /> : null;
                })}
              </div>
              <p className="pk-page-text">🌙 Good night!</p>
            </>
          )}
          <div className="pk-dots" aria-label={`Page ${book.page + 1} of ${book.pages.length + 1}`}>
            {[...book.pages, "night"].map((id, i) => (
              <span key={i} className={i === book.page ? "pk-on" : ""} />
            ))}
          </div>
          <span className="pk-turn pk-turn-back" aria-hidden="true">
            ‹
          </span>
          <span className="pk-turn pk-turn-next" aria-hidden="true">
            ›
          </span>
        </div>
      )}
      {children}
      <FxLayer ref={game.fxRef} />
    </div>
  );
}

function Stars() {
  return (
    <div className="pk-stars" aria-hidden="true">
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i} style={{ ["--i" as string]: i }}>
          ⭐
        </span>
      ))}
    </div>
  );
}

/** A surprise, opened: the picture or photo, who it's from, and their words. */
function GiftOpen({ gift, thing, onClose }: { gift: Omit<Gift, "audio">; thing: (id: string) => Thing | undefined; onClose?: () => void }) {
  const th = gift.picture ? thing(gift.picture) : undefined;
  return (
    <div className="pk-gift-open" data-own-tap onPointerDown={(e) => (e.stopPropagation(), onClose?.())}>
      <div className="pk-ribbon" aria-hidden="true" />
      {gift.photo ? <img className="pk-gift-photo" src={gift.photo} alt="" /> : th ? <Picture thing={th} /> : <span className="pk-emoji">🎁</span>}
      <p className="pk-gift-from">From {gift.from} 💝</p>
      {gift.note && <p className="pk-gift-note">{gift.note}</p>}
      <Stars />
    </div>
  );
}

const STATE_WORDS: Record<CallState, string> = {
  waiting: "Waiting for them to open the link…",
  connecting: "Connecting…",
  connected: "Connected",
  reconnecting: "Reconnecting…",
  ended: "The call has ended.",
};

/** Settings kept here, the mine list and the words diary, with saving. */
function useKept<T>(load: () => T, save: (v: T) => unknown) {
  const [value, setValue] = useState(load);
  const change = useCallback(
    (next: T) => {
      setValue(next);
      save(next);
    },
    [save],
  );
  return [value, change] as const;
}
const loadMine = () => loadJson(MINE_KEY, tidyMine);
const saveMine = (m: Mine[]) => saveJson(MINE_KEY, m);

/** The device with the baby (or the only device, with no call). */
function WithBaby({ onLeave }: { onLeave: () => void }) {
  const [settings, setSettings] = useState(loadSettings);
  const [family, setFamily] = useState(loadFamily);
  const [mine, setMine] = useKept(loadMine, saveMine);
  const [words, setWords] = useKept<Words>(loadWords, saveWords);
  const [box, setBox] = useState<Box | null>(restoreBox);
  const [started, setStarted] = useState(false);
  const [panel, setPanel] = useState(false);
  // Making it his (setup.tsx): offered the first time, and from the settings after that.
  const [setup, setSetup] = useState(() => !setupSeen());
  const [call, setCall] = useState<PeekabooCall<Wire> | null>(null);
  const [callState, setCallState] = useState<CallState | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [callLink, setCallLink] = useState<Link | null>(null);
  // Whether this phone shows its own picture on the board during a call (remembered here, not sent).
  const [showMe, setShowMe] = useState(() => loadJson(SHOW_ME_KEY, (raw) => raw !== false));
  const toggleShowMe = () => {
    setShowMe(!showMe);
    saveJson(SHOW_ME_KEY, !showMe);
  };
  const [blocked, setBlocked] = useState(false);
  const onBlocked = useRef(() => setBlocked(true)).current;
  const [callProblem, setCallProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [albumVersion, setAlbumVersion] = useState(0);
  const [gifts, setGifts] = useState<Gift[]>([]);
  const [opened, setOpened] = useState<Gift | null>(null);
  const [closable, setClosable] = useState(false);
  const openedIds = useRef(new Set<string>());
  const [camera, setCamera] = useState<MediaStream | null>(null);
  const camVideo = useRef<HTMLVideoElement | null>(null);
  const callRef = useRef(call);
  callRef.current = call;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const familyRef = useRef(family);
  familyRef.current = family;
  const mineRef = useRef(mine);
  mineRef.current = mine;
  const send = useCallback((w: Wire) => callRef.current?.send(w), []);
  const live = !!call && callState !== "ended";
  const connected = live && callState === "connected";

  // Photos of his face at the good moments, when the grown-ups turned that on.
  const lastSnap = useRef(0);
  const onMoment = useCallback(
    (caption: string) => {
      if (!settingsRef.current.snaps || performance.now() - lastSnap.current < SNAP_GAP_MS) return;
      lastSnap.current = performance.now();
      setTimeout(async () => {
        const photo = await frame(camVideo.current, caption);
        if (!photo) return;
        await keepSnap(photo, caption).catch(() => {});
        setAlbumVersion((v) => v + 1);
        if (callRef.current?.open) send({ t: "snap", photo: await dataUrl(photo), caption, at: Date.now() });
      }, SNAP_DELAY_MS);
    },
    [send],
  );

  const awakeNow = started && !panel && !opened;
  const game = useGame({ settings, family, mine, practice: words.practice, speaks: true, leads: true, reads: !connected, send, onMoment, awake: awakeNow });

  const changeSettings = (next: Settings) => {
    setSettings(next);
    saveSettings(next);
    send({ t: "settings", settings: next });
  };
  const changeFamily = (next: Person[]) => {
    setFamily(next);
    saveFamily(next);
    send({ t: "family", family: next });
  };
  const changeMine = (next: Mine[]) => {
    setMine(next);
    send({ t: "mine", mine: next });
  };

  // The camera for snapshots: the call's own when there is a call, this page's when there isn't.
  useEffect(() => {
    if (!started || !settings.snaps) return setCamera(null);
    if (live && call!.local.getVideoTracks().length) return setCamera(call!.local);
    let own: MediaStream | null = null;
    let stopped = false;
    void navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "user", width: { ideal: 960 } }, audio: false })
      .then((s) => (stopped ? s.getTracks().forEach((t) => t.stop()) : ((own = s), setCamera(s))))
      .catch(() => setCamera(null));
    return () => {
      stopped = true;
      own?.getTracks().forEach((t) => t.stop());
    };
  }, [started, settings.snaps, live, call]);

  // What the other end does arrives here.
  useEffect(() => {
    if (!call) return;
    const offs = [
      call.on("state", setCallState),
      call.on("remote", setRemote),
      call.on("link", setCallLink),
      // The other phone starts from what this one has: the settings, the family, their pictures and the board.
      call.on("open", () => call.send({ t: "sync", settings: settingsRef.current, family: familyRef.current, mine: mineRef.current, board: game.boardRef.current })),
      call.on("message", (w) => {
        if (w.t === "sync" || w.t === "family" || w.t === "mine" || w.t === "gift") return; // these are this device's to say
        if (w.t === "touch") return game.fxRef.current?.ripple(w.x, w.y);
        if (w.t === "snap") {
          void fetch(w.photo)
            .then((r) => r.blob())
            .then((b) => keepSnap(b, w.caption, w.at))
            .then(() => setAlbumVersion((v) => v + 1))
            .catch(() => {});
          return;
        }
        if (w.t === "settings") {
          const next = { ...settingsRef.current, ...w.settings, snaps: settingsRef.current.snaps };
          setSettings(next);
          saveSettings(next);
          return;
        }
        game.run(w, false);
      }),
    ];
    setCallState(call.state);
    setCallLink(call.link);
    return () => offs.forEach((off) => off());
  }, [call, game.run, game.boardRef, game.fxRef]);

  // Surprises from Grammi: looked for when the game starts or the settings close, and every so often while it's played.
  useEffect(() => {
    if (!started || !box || panel) return;
    let stop = false;
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      const r = await fetch(`/surprises/boxes/${box.box}?key=${box.key}`, { cache: "no-store" }).catch(() => null);
      if (stop || !r?.ok) return;
      const { waiting } = (await r.json()) as { waiting: Gift[] };
      // One opened here a moment ago may not be marked opened on the server yet.
      setGifts(waiting.filter((g) => !openedIds.current.has(g.id)));
    };
    void look();
    const timer = setInterval(() => void look(), GIFT_POLL_MS);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [started, box, panel]);

  const openGift = async (gift: Gift) => {
    openedIds.current.add(gift.id);
    setGifts((all) => all.filter((g) => g.id !== gift.id));
    setOpened(gift);
    setClosable(false);
    const { audio: _audio, ...shown } = gift;
    send({ t: "gift", gift: shown });
    sounds.cheer();
    game.fxRef.current?.confetti();
    void fetch(`/surprises/boxes/${box!.box}/${gift.id}/opened`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: box!.key }) }).catch(() => {});
    onMoment(`A surprise from ${gift.from}!`);
    const th = gift.picture ? game.thing(gift.picture) : undefined;
    // A slap can't close it before it's been heard; after that a tap does, or it closes by itself.
    const sure = setTimeout(() => setClosable(true), 15_000);
    await new Promise((w) => setTimeout(w, 500));
    if (gift.audio) await playData(gift.audio);
    else await (await sayAnd(`A surprise from ${gift.from}!`));
    if (th) await (await sayAnd(th.say, th.id));
    clearTimeout(sure);
    setClosable(true);
    setTimeout(() => setOpened((o) => (o?.id === gift.id ? (send({ t: "gift", gift: null }), null) : o)), 10_000);
  };
  const closeGift = () => {
    if (!closable) return;
    quiet();
    setOpened(null);
    send({ t: "gift", gift: null });
  };

  useEffect(() => (started ? stayAwake() : undefined), [started]);
  useEffect(() => () => void callRef.current?.hangUp(), []);

  const start = () => {
    // A grown-up's tap: the one that lets the page make sounds and go full screen.
    sounds.pop();
    void say("Hi!");
    // A little of the theme song to open with, until he touches the screen (or a quarter of a minute).
    if (!started && settings.theme && settings.mode !== "dance") {
      const { token } = playSong(theme, 0.4);
      const hush = () => stopSong(900, token);
      setTimeout(() => addEventListener("pointerdown", hush, { once: true }), 400);
      setTimeout(hush, 15_000);
    }
    void document.documentElement.requestFullscreen?.().catch(() => {});
    setStarted(true);
    setPanel(false);
  };
  const leave = () => {
    quiet();
    stopSong(200);
    void call?.hangUp();
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    onLeave();
  };
  const startCall = async () => {
    setCallProblem(null);
    try {
      const c = await PeekabooCall.start<Wire>();
      setCall(c);
      if (c.note) setCallProblem(c.note);
    } catch (e) {
      setCallProblem((e as Error).message);
    }
  };
  const hangUp = () => {
    void call?.hangUp();
    setCall(null);
    setCallState(null);
    setRemote(null);
  };
  const link = call ? joinLink(call.code) : "";
  const shareLink = async () => {
    if (typeof navigator.share === "function") return void navigator.share({ title: "Peekaboo", text: "Come play Peekaboo with us", url: link }).catch(() => {});
    await navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const toggle = (c: Category) => {
    const has = settings.categories.includes(c);
    const categories = has ? settings.categories.filter((x) => x !== c) : [...settings.categories, c];
    if (categories.length) changeSettings({ ...settings, categories });
  };
  const chosenThings = [...THINGS, ...familyThings(family), ...mineThings(mine)].filter((th) => settings.categories.includes(th.category));
  // For the setup's "your voice": the pictures he'll see most, other than his people and things (asked for already).
  const mostSeen = (() => {
    const pick = game.playing.filter((th) => th.category !== "family" && !th.id.startsWith("mine:"));
    return (pick.length >= 4 ? pick : THINGS.filter((th) => settings.categories.includes(th.category))).slice(0, 6);
  })();
  const finishSetup = (play: boolean) => {
    markSetup("done");
    setSetup(false);
    // His people and things only come up in the kinds that are switched on: switch on the ones filled in.
    const kinds = new Set(settings.categories);
    if (familyThings(family).some((th) => th.photo) || family.some((p) => p.name.trim() && !["Mama", "Dada", "Baby"].includes(p.name.trim()))) kinds.add("family");
    for (const th of mineThings(mine)) kinds.add(th.category);
    if (kinds.size !== settings.categories.length) changeSettings({ ...settings, categories: CATEGORIES.map((c) => c.id).filter((c) => kinds.has(c)) });
    if (play) start();
  };

  return (
    <main className="pk-root" onContextMenu={(e) => e.preventDefault()}>
      {blocked && (
        <button type="button" className="pk-unblock" onClick={() => (document.querySelectorAll<HTMLVideoElement>(".pk-root video").forEach((v) => void v.play().catch(() => {})), setBlocked(false))}>
          ▶️ Tap to see and hear them
        </button>
      )}
      <Board game={game}>
        {live && showMe && call!.local.getVideoTracks().length > 0 && (
          <div className="pk-me" aria-hidden="true">
            <Video stream={call!.local} muted mirror label="" className="pk-me-video" />
          </div>
        )}
        {live && (
          <div className={`pk-face${game.face ? " pk-face-hidden" : ""}`} aria-hidden={!remote}>
            {remote ? <Video stream={remote} label="The other parent, on the call" className="pk-face-video" onBlocked={onBlocked} /> : <span className="pk-face-wait">📞</span>}
            <div className="pk-blanket" aria-hidden="true" />
          </div>
        )}
        {started && !opened && gifts.length > 0 && (
          <button type="button" className="pk-gift" data-own-tap onPointerDown={(e) => (e.stopPropagation(), void openGift(gifts[0]!))} aria-label={`A surprise from ${gifts[0]!.from}: tap to open`}>
            <span aria-hidden="true">🎁</span>
          </button>
        )}
        {opened && <GiftOpen gift={opened} thing={game.thing} onClose={closeGift} />}
      </Board>
      {camera && <Video stream={camera} muted label="" className="pk-hidden-camera" onVideo={(v) => (camVideo.current = v)} />}
      {started && !panel && <HoldButton onOpen={() => setPanel(true)} />}

      {setup && (!started || panel) && (
        <Setup
          family={family}
          onFamily={changeFamily}
          mine={mine}
          onMine={changeMine}
          most={mostSeen}
          onDone={finishSetup}
          onLater={() => {
            markSetup("later");
            setSetup(false);
          }}
        />
      )}
      {(!started || panel) && !setup && (
        <div className="pk-panel" role="dialog" aria-modal="true" aria-labelledby="pk-title">
          <div className="pk-panel-inner">
            <h2 id="pk-title">
              <span aria-hidden="true">🙈</span> Peekaboo
            </h2>
            <p className="fine">For a baby and a grown-up, together. Say the words with him, point, and wait for him to tap. To get back here during play, hold the 🔒 in the corner.</p>
            <button type="button" className="pk-go" onClick={start}>
              {started ? "Back to the game" : "Start"}
            </button>
            <button type="button" className="secondary pk-make-his" onClick={() => setSetup(true)}>
              ✨ Make Peekaboo his: your photos and voices
            </button>

            <section className="pk-section">
              <h3>What to play</h3>
              <ModePicker mode={settings.mode} onMode={(mode) => changeSettings({ ...settings, mode })} />
              <p className="fine">{MODES.find((m) => m.id === settings.mode)!.what}</p>
              <div className="pk-kinds">
                {CATEGORIES.map((c) => (
                  <label key={c.id} className="pk-check">
                    <input type="checkbox" checked={settings.categories.includes(c.id)} onChange={() => toggle(c.id)} /> <span aria-hidden="true">{c.emoji}</span> {c.name}
                  </label>
                ))}
              </div>
              <label className="pk-check">
                <input type="checkbox" checked={settings.few} onChange={(e) => changeSettings({ ...settings, few: e.target.checked })} /> A few pictures, over and over (how words are learned)
              </label>
              <label className="pk-check">
                <input type="checkbox" checked={settings.sounds} onChange={(e) => changeSettings({ ...settings, sounds: e.target.checked })} /> Say the sound too ("Cow! Moo!")
              </label>
              <label className="pk-check">
                <input type="checkbox" checked={settings.effects} onChange={(e) => changeSettings({ ...settings, effects: e.target.checked })} /> Play each one's own sound after its name (a moo, a beep-beep, a boing)
              </label>
              <label className="pk-check">
                <input type="checkbox" checked={settings.theme} onChange={(e) => changeSettings({ ...settings, theme: e.target.checked })} /> 🎶 Play a little of the theme song when the game starts
              </label>
              {settings.mode === "find" && (
                <label className="pk-check">
                  <input type="checkbox" checked={settings.choices === 3} onChange={(e) => changeSettings({ ...settings, choices: e.target.checked ? 3 : 2 })} /> Three to choose from (harder)
                </label>
              )}
              {settings.mode === "sing" && (
                <fieldset className="pk-choose">
                  <legend>Songs Sing takes turns with</legend>
                  {SONG_IDS.map((id) => (
                    <label key={id} className="pk-check">
                      <input type="checkbox" checked={settings.songs.includes(id)} disabled={settings.songs.length === 1 && settings.songs.includes(id)} onChange={(e) => changeSettings({ ...settings, songs: e.target.checked ? [...settings.songs, id] : settings.songs.filter((x) => x !== id) })} /> {SONG_NAMES[id]}
                    </label>
                  ))}
                </fieldset>
              )}
              {settings.mode === "dance" && (
                <fieldset className="pk-choose">
                  <legend>Songs Dance takes turns with</legend>
                  {DANCE_IDS.map((id) => (
                    <label key={id} className="pk-check">
                      <input type="checkbox" checked={settings.dances.includes(id)} disabled={settings.dances.length === 1 && settings.dances.includes(id)} onChange={(e) => changeSettings({ ...settings, dances: e.target.checked ? [...settings.dances, id] : settings.dances.filter((x) => x !== id) })} /> {DANCE_TITLES[id]!.replace(/!$/, "")}
                    </label>
                  ))}
                </fieldset>
              )}
              {settings.mode === "abc" && (
                <label className="pk-check">
                  <input type="checkbox" checked={settings.abcSlow} onChange={(e) => changeSettings({ ...settings, abcSlow: e.target.checked })} /> 🐢 One letter at a time, with a pause for him to say it back (no song)
                </label>
              )}
              <label className="pk-check">
                <input type="checkbox" checked={settings.snaps} onChange={(e) => changeSettings({ ...settings, snaps: e.target.checked })} /> 📸 Take his photo when he finds one, lifts the blanket or opens a surprise (uses the camera; photos stay on this device)
              </label>
            </section>

            <section className="pk-section">
              <h3>Video call</h3>
              {!call ? (
                <>
                  <p className="fine">Call the other parent (or Grammi): they see him and the board, can tap pictures onto his screen, turn the story's pages, take photos, and play peekaboo with their own face.</p>
                  <button type="button" className="secondary" onClick={() => void startCall()}>
                    📞 Start a call
                  </button>
                </>
              ) : (
                <>
                  <p className="pk-call-state">{STATE_WORDS[callState ?? call.state]}</p>
                  {callLink && <LinkNote className="pk-callnote" link={callLink} name="the other phone" device="the other phone" relay={call.relay} onRetry={() => call.reconnect()} />}
                  {call.local.getVideoTracks().length > 0 && (
                    <figure className="pk-preview">
                      <Video stream={call.local} muted mirror label="Your camera, as the other phone sees it" className="pk-preview-video" />
                      <figcaption className="fine">What the other phone sees (mirrored here, as a mirror would be). They see all of it.</figcaption>
                    </figure>
                  )}
                  {call.local.getVideoTracks().length > 0 && (
                    <label className="pk-check">
                      <input type="checkbox" checked={showMe} onChange={toggleShowMe} /> Show me in the corner of the board
                    </label>
                  )}
                  {callState !== "connected" && callState !== "ended" && (
                    <>
                      <p className="fine">Send them this link:</p>
                      <input className="pk-link" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="The link to join the call" />
                      <div className="pk-row">
                        <button type="button" className="secondary" onClick={() => void shareLink()}>
                          {copied ? "Copied" : typeof navigator.share === "function" ? "Share the link" : "Copy the link"}
                        </button>
                        <ShareQr url={link} label="A QR code for joining the call" what="Point their phone's camera at it" />
                      </div>
                    </>
                  )}
                  <button type="button" className="secondary" onClick={hangUp}>
                    {callState === "ended" ? "Close" : "Hang up"}
                  </button>
                </>
              )}
              {callProblem && <p className="fine pk-problem">{callProblem}</p>}
            </section>

            <SurpriseBox box={box} onBox={setBox} />
            <Family family={family} onChange={changeFamily} />
            <MyPictures mine={mine} onChange={changeMine} />
            <WordsDiary words={words} things={chosenThings} onChange={setWords} />
            <Voices things={chosenThings} title="Your voices" blurb={'Record yourself saying each one ("Cow! Moo!"). Your voice is played in place of the computer\'s. Recordings stay on this device.'} />
            <Voices things={singable(THINGS)} prefix="song:" most={40_000} title="Your singing (Old MacDonald)" blurb="Record yourself singing a verse for an animal (up to 40 seconds): it plays in place of the tune when that animal's verse comes up." />
            <Voices things={SONGBOOK.map(songThing)} prefix="song:" most={60_000} title="Your singing (the songbook)" blurb="Record yourself singing a song (up to a minute): it plays in place of the music box when that song comes up." />
            <Album version={albumVersion} />

            <button type="button" className="secondary" onClick={leave}>
              Leave Peekaboo
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

/** Where this phone remembers whether to show its own picture on the board during a call. */
const SHOW_ME_KEY = "peekaboo:show-me";

/** The other parent's (or Grammi's) phone: the baby on the call, the same board, and buttons to play along. */
function JoinCall({ code, onLeave }: { code: string; onLeave: () => void }) {
  const [call, setCall] = useState<PeekabooCall<Wire> | null>(null);
  const [state, setState] = useState<CallState | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [link, setLink] = useState<Link | null>(null);
  const [blocked, setBlocked] = useState(false);
  const onBlocked = useRef(() => setBlocked(true)).current;
  const [problem, setProblem] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [family, setFamily] = useState<Person[]>([]);
  const [mine, setMine] = useState<Mine[]>([]);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [gift, setGift] = useState<Omit<Gift, "audio"> | null>(null);
  const [albumOpen, setAlbumOpen] = useState(false);
  const [albumVersion, setAlbumVersion] = useState(0);
  const [flash, setFlash] = useState(false);
  const babyVideo = useRef<HTMLVideoElement | null>(null);
  const callRef = useRef(call);
  callRef.current = call;
  const send = useCallback((w: Wire) => callRef.current?.send(w), []);
  // The baby's device speaks and leads; this one only taps, and hears it all through the call. Its pages are read live.
  const game = useGame({ settings, family, mine, practice: [], speaks: false, leads: false, reads: false, send });

  useEffect(() => {
    if (!call) return;
    const offs = [
      call.on("state", setState),
      call.on("remote", setRemote),
      call.on("link", setLink),
      call.on("message", (w) => {
        if (w.t === "sync") {
          setSettings(w.settings);
          setFamily(tidyFamily(w.family));
          setMine(tidyMine(w.mine));
          game.boardRef.current = w.board;
          game.setBoard(w.board);
          return;
        }
        if (w.t === "settings") return setSettings(w.settings);
        if (w.t === "family") return setFamily(tidyFamily(w.family));
        if (w.t === "mine") return setMine(tidyMine(w.mine));
        if (w.t === "touch") return game.fxRef.current?.ripple(w.x, w.y);
        if (w.t === "gift") {
          if (w.gift) game.fxRef.current?.confetti();
          return setGift(w.gift);
        }
        if (w.t === "snap") {
          void fetch(w.photo)
            .then((r) => r.blob())
            .then((b) => keepSnap(b, w.caption, w.at))
            .then(() => setAlbumVersion((v) => v + 1))
            .catch(() => {});
          return;
        }
        game.run(w, false);
      }),
    ];
    setState(call.state);
    setLink(call.link);
    return () => offs.forEach((off) => off());
  }, [call, game.run, game.boardRef, game.setBoard, game.fxRef]);
  useEffect(() => (call ? stayAwake() : undefined), [call]);
  useEffect(() => () => void callRef.current?.hangUp(), []);

  const join = async () => {
    setJoining(true);
    setProblem(null);
    try {
      const c = await PeekabooCall.join<Wire>(code);
      setCall(c);
      if (c.note) setProblem(c.note);
    } catch (e) {
      setProblem((e as Error).message);
    }
    setJoining(false);
  };
  const leave = () => {
    void call?.hangUp();
    onLeave();
  };
  const setMode = (mode: Settings["mode"]) => {
    const next = { ...settings, mode };
    setSettings(next);
    send({ t: "settings", settings: next });
  };
  const snap = async () => {
    const caption = "Playing Peekaboo";
    const photo = await frame(babyVideo.current, caption);
    if (!photo) return;
    setFlash(true);
    setTimeout(() => setFlash(false), 300);
    await keepSnap(photo, caption).catch(() => {});
    setAlbumVersion((v) => v + 1);
    send({ t: "snap", photo: await dataUrl(photo), caption, at: Date.now() });
  };

  if (!call || state === "ended") {
    return (
      <main className="pk-join">
        <h1>
          <span aria-hidden="true">🙈</span> Peekaboo
        </h1>
        {state === "ended" ? (
          <p>The call has ended. Ask for a new link to call again.</p>
        ) : (
          <>
            <p>You've been asked to play Peekaboo on a video call. You'll see the baby and the game, can tap pictures onto their screen, read them a story, and play peekaboo with your face.</p>
            <button type="button" className="pk-go" disabled={joining || !code} onClick={() => void join()}>
              {joining ? "Joining…" : "📞 Join with camera"}
            </button>
          </>
        )}
        {problem && <p className="pk-problem">{problem}</p>}
        <button type="button" className="secondary" onClick={leave}>
          Go to the parlor
        </button>
      </main>
    );
  }

  const book = game.board.book;
  return (
    <main className="pk-root pk-remote">
      <div className={`pk-stage${flash ? " pk-flash" : ""}`}>
        {remote ? <Video stream={remote} label="The baby, on the call" className="pk-baby" onVideo={(v) => (babyVideo.current = v)} onBlocked={onBlocked} /> : !link && <p className="pk-call-state">{STATE_WORDS[state ?? call.state]}</p>}
        <div className={`pk-self${game.face ? " pk-face-hidden" : ""}`}>
          <Video stream={call.local} muted mirror label="You" className="pk-self-video" />
          <div className="pk-blanket" aria-hidden="true" />
        </div>
        {link && link.state !== "connected" ? (
          <LinkNote className="pk-callnote pk-callnote-over" link={link} name="the baby's phone" device="the baby's phone" relay={call.relay} onRetry={() => call.reconnect()} />
        ) : (
          state !== "connected" && remote && <p className="pk-call-state pk-over">{STATE_WORDS[state ?? call.state]}</p>
        )}
        {blocked && (
          <button type="button" className="pk-unblock" onClick={() => (document.querySelectorAll<HTMLVideoElement>(".pk-root video").forEach((v) => void v.play().catch(() => {})), setBlocked(false))}>
            ▶️ Tap to see and hear them
          </button>
        )}
      </div>
      <Board game={game}>{gift && <GiftOpen gift={gift} thing={game.thing} />}</Board>
      <div className="pk-controls">
        <ModePicker mode={settings.mode} onMode={setMode} />
        {settings.mode === "story" && book && (
          <div className="pk-row pk-story-row">
            <button type="button" className="secondary" disabled={book.page === 0} onClick={() => game.turn(-1)}>
              ‹ Back
            </button>
            <span className="fine">You read it to him: the pages turn on his screen too.</span>
            <button type="button" className="secondary" onClick={() => game.turn(1)}>
              {book.page === book.pages.length ? "New book" : "Next ›"}
            </button>
          </div>
        )}
        <div className="pk-row">
          <button type="button" className="pk-peekaboo" disabled={game.face} onClick={() => game.run({ t: "face" }, true)}>
            🙈 Peekaboo!
          </button>
          <button type="button" className="secondary" disabled={!remote} onClick={() => void snap()} aria-label="Take a photo of the baby">
            📸
          </button>
          <button type="button" className="secondary" onClick={() => setAlbumOpen(true)} aria-label="The album">
            🖼
          </button>
          <button
            type="button"
            className="secondary"
            aria-pressed={!mic}
            onClick={() => {
              call.setMicrophone(!mic);
              setMic(!mic);
            }}
          >
            {mic ? "🎙 Mute" : "🔇 Unmute"}
          </button>
          <button
            type="button"
            className="secondary"
            aria-pressed={!cam}
            onClick={() => {
              call.setCamera(!cam);
              setCam(!cam);
            }}
          >
            {cam ? "📷 Off" : "📷 On"}
          </button>
          <button type="button" className="pk-hangup" onClick={leave}>
            Hang up
          </button>
        </div>
      </div>
      {albumOpen && (
        <div className="pk-panel" role="dialog" aria-modal="true" aria-label="The album">
          <div className="pk-panel-inner">
            <Album version={albumVersion} open />
            <button type="button" className="pk-go" onClick={() => setAlbumOpen(false)}>
              Back to the call
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

export function Peekaboo({ onLeave }: { onLeave: () => void }) {
  const q = new URLSearchParams(location.search).get("peekaboo");
  const code = decodeURIComponent(location.hash.slice(1));
  if (q === "join") return <JoinCall code={code} onLeave={onLeave} />;
  if (q === "send") return <SendSurprise box={code} onLeave={onLeave} />;
  return <WithBaby onLeave={onLeave} />;
}
