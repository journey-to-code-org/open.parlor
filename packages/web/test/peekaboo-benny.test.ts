// Benny's songs in Peekaboo: the play-along timings and cues, counting, Joyride, and their board events.
import { describe, expect, it } from "vitest";
import { apply, emptyBoard, type BoardEvent, type BoardState } from "../src/peekaboo/board";
import { countWords, HOEDOWN, layout, ROUNDS } from "../src/peekaboo/benny/count";
import { ALPHABET, ITEMS, letterWords, PLAY_ALONG, spelledIn, stageAt, type PlayAlongId } from "../src/peekaboo/benny/playalong";
import { LANES, VEHICLES, vroomWords } from "../src/peekaboo/benny/ride";
import { DEFAULT_SETTINGS, THINGS, type Mode } from "../src/peekaboo/things";

const thing = (id: string) => THINGS.find((t) => t.id === id);
const run = (state: BoardState, ...events: BoardEvent[]) => events.reduce((s, e) => apply(s, e, thing, DEFAULT_SETTINGS).state, state);
const heard = (state: BoardState, event: BoardEvent) => apply(state, event, thing, DEFAULT_SETTINGS).heard;
const songs = Object.keys(PLAY_ALONG) as PlayAlongId[];

describe("the play-along timings", () => {
  for (const id of songs)
    for (const take of PLAY_ALONG[id].takes)
      it(`${take.song}: lines and beats in order`, () => {
        const { lines, beats } = take.timing;
        expect(lines.length).toBeGreaterThan(10);
        for (let i = 1; i < lines.length; i++) expect(lines[i]!.at).toBeGreaterThanOrEqual(lines[i - 1]!.at);
        for (let i = 1; i < beats.length; i++) expect(beats[i]!).toBeGreaterThan(beats[i - 1]!);
      });

  it("ABC: every letter's line, A to Z in order, a bar or so apart within a verse", () => {
    for (const take of PLAY_ALONG.abc.takes) {
      const letters = take.timing.lines.filter((l) => /^[A-Z] is for/.test(l.text));
      expect(letters.map((l) => l.text[0])).toEqual(ALPHABET);
      for (let i = 1; i < letters.length; i++) {
        if (letters[i]!.section !== letters[i - 1]!.section) continue;
        const gap = letters[i]!.at - letters[i - 1]!.at;
        expect(gap).toBeGreaterThan(1500);
        expect(gap).toBeLessThan(3000);
      }
      // A to G, H to P, Q to Z: the three verses.
      expect(letters.filter((l) => l.section === "verse 1")).toHaveLength(7);
      expect(letters.filter((l) => l.section === "verse 2")).toHaveLength(9);
      expect(letters.filter((l) => l.section === "verse 3")).toHaveLength(10);
    }
  });

  it("spots letters spelled out, not a lone word", () => {
    expect(spelledIn("A-B-C-D, sing with me")).toEqual(["A", "B", "C", "D"]);
    expect(spelledIn("W-X-Y-and-Z!")).toEqual(["W", "X", "Y", "Z"]);
    expect(spelledIn("A great big yell")).toEqual([]);
  });
});

describe("the play-along stage", () => {
  for (const id of songs)
    it(`${id}: a title first, things to do in the middle, over at the end`, () => {
      const take = PLAY_ALONG[id].takes[0]!;
      const last = take.timing.lines.at(-1)!.at;
      expect(stageAt(id, take.timing, 0).scene.kind).toBe("title");
      const kinds = new Set<string>();
      for (let ms = 0; ms < last; ms += 250) kinds.add(stageAt(id, take.timing, ms).scene.kind);
      expect(kinds.size).toBeGreaterThanOrEqual(3);
      expect(stageAt(id, take.timing, last + 60_000).over).toBe(true);
      // Everything a scene shows is something there's a picture for.
      for (let ms = 0; ms < last; ms += 500) {
        const scene = stageAt(id, take.timing, ms).scene;
        if ("items" in scene) for (const item of scene.items) expect(ITEMS[item], item).toBeDefined();
        if (scene.kind === "ask") expect(scene.items).toContain(scene.find);
      }
    });

  it("ABC: blocks in the first verse, taps in the second, bouncing letters in the third", () => {
    const take = PLAY_ALONG.abc.takes[0]!;
    const at = (letter: string) => take.timing.lines.find((l) => l.text.startsWith(`${letter} is for`))!.at + 300;
    const scene = (letter: string) => stageAt("abc", take.timing, at(letter)).scene;
    expect(scene("C").kind).toBe("blocks");
    expect(scene("K").kind).toBe("tap");
    expect(scene("S").kind).toBe("bounce");
    const final = take.timing.lines.find((l) => l.section === "final chorus")!.at + 300;
    // The final chorus: all 26 letters together, the ones sung lit.
    expect(stageAt("abc", take.timing, final).scene).toMatchObject({ kind: "spell", items: ALPHABET });
  });

  it("Rock the Zoo and Colors ask \"Where's the…?\"", () => {
    for (const id of ["zoo", "colors"] as const) {
      const take = PLAY_ALONG[id].takes[0]!;
      const ask = take.timing.lines.find((l) => /^Where/.test(l.text))!;
      const scene = stageAt(id, take.timing, ask.at + 400).scene;
      expect(scene.kind).toBe("ask");
    }
  });

  it("says a letter, then what it's for", () => {
    expect(letterWords("A")).toEqual({ first: "A.", then: "A is for apple!" });
  });
});

describe("the play-along on the board", () => {
  it("starts in a play-along mode only, and a right tap counts once", () => {
    expect(run(emptyBoard("tap"), { t: "along", on: true, take: 0 }).along).toBeNull();
    let b = run(emptyBoard("zoo"), { t: "along", on: true, take: 9, key: 1 });
    expect(b.along).toEqual({ take: 0, key: 1 });
    expect(heard(b, { t: "tapped", item: "lion", key: 2, right: true })?.sound).toBe("cheer");
    b = run(b, { t: "tapped", item: "lion", key: 2, right: true });
    expect(b.found).toEqual(["lion"]);
    expect(heard(b, { t: "tapped", item: "lion", key: 3, right: true })).toBeNull();
    expect(run(b, { t: "tapped", item: "nope", key: 4 }).tapped).toEqual(b.tapped);
    expect(run(b, { t: "along", on: false }).along).toBeNull();
  });

  it("ABC slowly: one letter at a time, A to Z", () => {
    expect(run(emptyBoard("abc"), { t: "letter", n: 25 }).letter).toBe(25);
    expect(run(emptyBoard("abc"), { t: "letter", n: 26 }).letter).toBeNull();
    expect(run(emptyBoard("zoo"), { t: "letter", n: 0 }).letter).toBeNull();
  });
});

describe("counting", () => {
  it("one to ten, each round with its own thing", () => {
    expect(ROUNDS.map((r) => r.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(new Set(ROUNDS.map((r) => r.emoji)).size).toBe(10);
  });

  it("lays things out on the board, apart from each other", () => {
    for (const r of ROUNDS) {
      const at = layout(r.n);
      expect(at).toHaveLength(r.n);
      for (const p of at) {
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(1);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(1);
      }
      for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) expect(Math.hypot(at[i]!.x - at[j]!.x, at[i]!.y - at[j]!.y)).toBeGreaterThan(0.1);
    }
  });

  it("counts each one once, out loud, and cheers at the last", () => {
    let b = run(emptyBoard("count"), { t: "count", n: 3 });
    expect(b.count).toEqual({ n: 3, done: [] });
    expect(heard(b, { t: "counted", i: 2 })?.text).toBe(countWords.count(1));
    b = run(b, { t: "counted", i: 2 }, { t: "counted", i: 2 }, { t: "counted", i: 0 });
    expect(b.count!.done).toEqual([2, 0]);
    const last = heard(b, { t: "counted", i: 1 })!;
    expect(last.sound).toBe("cheer");
    expect(last.text).toContain(countWords.count(3));
    expect(run(b, { t: "counted", i: 3 })).toBe(b);
  });

  it("the hoedown after ten: on, then over", () => {
    let b = run(emptyBoard("count"), { t: "count", n: 10 }, { t: "hoedown", on: true });
    expect(b.hoedown).toBe(true);
    b = run(b, { t: "hoedown", on: false });
    expect(b.hoedown).toBe(false);
    expect(b.count).toBeNull();
    expect(run(emptyBoard("tap"), { t: "hoedown", on: true }).hoedown).toBe(false);
    expect(HOEDOWN.seconds).toBeGreaterThan(5);
  });
});

describe("Joyride", () => {
  it("every vehicle is on the road once", () => {
    const ids = LANES.flatMap((l) => l.vehicles.map((v) => v.id));
    expect(new Set(ids).size).toBe(VEHICLES.length);
    expect(ids.sort()).toEqual(VEHICLES.map((v) => v.id).sort());
  });

  it("rides in Joyride only; a tapped vehicle says its name and sound", () => {
    expect(run(emptyBoard("dance" as Mode), { t: "ride", on: true }).riding).toBe(false);
    const b = run(emptyBoard("ride"), { t: "ride", on: true });
    expect(b.riding).toBe(true);
    expect(heard(b, { t: "vroom", id: "truck", key: 1 })?.text).toBe("Truck! Honk honk!");
    expect(run(b, { t: "vroom", id: "truck", key: 1 }).vroom).toEqual({ id: "truck", key: 1 });
    expect(heard(b, { t: "vroom", id: "spaceship", key: 2 })).toBeNull();
    expect(run(b, { t: "ride", on: false })).toMatchObject({ riding: false, vroom: null });
    expect(vroomWords(VEHICLES[0]!)).toBe("Car! Beep beep!");
  });
});
