// Making Peekaboo his: a walk through, the first time, of what makes the game his own. His name
// and face, the people he knows (their photos, and their voices saying their names), photos of his
// own things, and a grown-up's voice for the pictures he'll see most. A baby learns from the faces,
// voices and things he knows, much more than from cartoons and a computer's voice. Everything is
// kept the same way the settings keep it, and can be changed there later.
import { useEffect, useState } from "react";
import { loadJson, saveJson } from "./store";
import { familyThings, type Mine, type Person, type Thing } from "./things";
import { dropRecording, keepRecording, record, recordedKeys, say, smallPhoto } from "./voice";

const SETUP_KEY = "peekaboo:setup";

/** Whether the walk through has been finished or put off (it then waits in the settings). */
export const setupSeen = () => loadJson(SETUP_KEY, (raw) => raw === "done" || raw === "later");
export const markSetup = (how: "done" | "later") => saveJson(SETUP_KEY, how);

/** The baby in the family list: the one that started as "Baby" (👶), or the last added if none. */
export const babyIndex = (family: Person[]) => family.findIndex((p) => p.emoji === "👶");

/**
 * The key a person's recording is kept under: their picture's id. Only named people are pictures,
 * numbered in order, so it's their place among the named ones (none without a name yet).
 */
export function personKey(family: Person[], i: number): string | null {
  if (!family[i]?.name.trim()) return null;
  return `family:${family.slice(0, i).filter((p) => p.name.trim()).length}`;
}

/** People to add with a tap, and his things to photograph: ideas, each a name ready to go. */
export const PEOPLE_IDEAS: Person[] = [
  { name: "Grammi", emoji: "👵" },
  { name: "Pappaw", emoji: "👴" },
  { name: "Sister", emoji: "👧" },
  { name: "Brother", emoji: "👦" },
  { name: "Aunt", emoji: "👩" },
  { name: "Uncle", emoji: "👨" },
];
export const THING_IDEAS: { word: string; sound?: string; category: Mine["category"] }[] = [
  { word: "Cup", category: "things" },
  { word: "Blankie", category: "things" },
  { word: "Ball", sound: "Bounce!", category: "things" },
  { word: "Teddy", sound: "Hug!", category: "things" },
  { word: "Shoes", category: "things" },
  { word: "Doggy", sound: "Woof woof!", category: "animals" },
  { word: "Kitty", sound: "Meow!", category: "animals" },
  { word: "Truck", sound: "Vroom!", category: "vehicles" },
];

const STEPS = ["Hello", "Him", "His people", "His things", "Your voice", "All set"] as const;

/** The recordings kept on this device, by key, kept up to date as they're made. */
function useRecorded() {
  const [have, setHave] = useState<Set<string>>(new Set());
  useEffect(() => void recordedKeys().then((keys) => setHave(new Set(keys))), []);
  const add = (key: string) => setHave((h) => new Set(h).add(key));
  const drop = (key: string) =>
    setHave((h) => {
      const next = new Set(h);
      next.delete(key);
      return next;
    });
  return { have, add, drop };
}
type Recorded = ReturnType<typeof useRecorded>;

/** One recording: record (then stop), play it back, or record again. One at a time, across the page. */
let stopping: (() => void) | null = null;
function RecordButton({ recKey, words, recorded, most = 6000 }: { recKey: string | null; words: string; recorded: Recorded; most?: number }) {
  const [busy, setBusy] = useState<{ stop(): Promise<Blob> } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const has = !!recKey && recorded.have.has(recKey);
  const end = async (r = busy) => {
    if (!r || !recKey) return;
    setBusy(null);
    stopping = null;
    const clip = await r.stop();
    if (!clip.size) return;
    await keepRecording(recKey, clip).catch(() => setProblem("Couldn't keep that recording on this device."));
    recorded.add(recKey);
    void say("", recKey);
  };
  const begin = async () => {
    if (!recKey) return;
    stopping?.();
    setProblem(null);
    try {
      const r = await record(most);
      setBusy(r);
      stopping = () => void end(r);
      // It stops by itself after `most`: keep what was said.
      void r.done.then(() => setBusy((b) => (b === r ? (void end(r), null) : b)));
    } catch {
      setProblem("Couldn't use the microphone. Allow it for this page, and try again.");
    }
  };
  return (
    <span className="pk-rec">
      {busy ? (
        <button type="button" className="pk-recording" onClick={() => void end()}>
          ⏹ Stop
        </button>
      ) : (
        <button type="button" className={has ? "secondary" : "pk-rec-go"} disabled={!recKey} onClick={() => void begin()} aria-label={`${has ? "Record again" : "Record"}: say "${words}"`}>
          🎙 {has ? "Again" : "Record"}
        </button>
      )}
      {has && !busy && (
        <>
          <button type="button" className="secondary" aria-label={`Play "${words}"`} onClick={() => void say(words, recKey!)}>
            ▶
          </button>
          <button type="button" className="secondary" aria-label={`Remove your recording of "${words}"`} onClick={() => void dropRecording(recKey!).then(() => recorded.drop(recKey!))}>
            ✕
          </button>
        </>
      )}
      {busy && <span className="pk-rec-say">Say “{words}”</span>}
      {problem && <span className="fine pk-problem">{problem}</span>}
    </span>
  );
}

/** A round photo that's also the button to take or choose one. */
function PhotoPick({ photo, emoji, label, onPhoto, big }: { photo?: string; emoji: string; label: string; onPhoto: (photo: string) => void; big?: boolean }) {
  return (
    <label className={`pk-photo${big ? " pk-photo-big" : ""}`}>
      {photo ? <img src={photo} alt="" /> : <span aria-hidden="true">{emoji}</span>}
      {!photo && <span className="pk-photo-add" aria-hidden="true">📷</span>}
      <input type="file" accept="image/*" aria-label={label} onChange={async (e) => e.target.files?.[0] && onPhoto(await smallPhoto(e.target.files[0]).catch(() => photo ?? ""))} />
    </label>
  );
}

export interface SetupProps {
  family: Person[];
  onFamily: (f: Person[]) => void;
  mine: Mine[];
  onMine: (m: Mine[]) => void;
  /** The pictures he'll see most (the few in play), for the grown-up's voice. */
  most: Thing[];
  /** Finished: `play` when the grown-up wants to start playing straight away. */
  onDone: (play: boolean) => void;
  /** Put off: it waits in the settings. */
  onLater: () => void;
}

export function Setup({ family, onFamily, mine, onMine, most, onDone, onLater }: SetupProps) {
  const [step, setStep] = useState(0);
  const recorded = useRecorded();
  // Leaving a step stops a recording still going.
  const go = (n: number) => {
    stopping?.();
    setStep(n);
  };
  const setPerson = (i: number, p: Partial<Person>) => onFamily(family.map((x, j) => (j === i ? { ...x, ...p } : x)));
  // Make sure there is a baby to name: the family may have had him taken out.
  const baby = babyIndex(family);
  const ensureBaby = () => {
    if (babyIndex(family) < 0) onFamily([...family, { name: "", emoji: "👶" }]);
  };
  const him = baby >= 0 ? family[baby]! : undefined;
  const hisName = him?.name.trim() && him.name.trim() !== "Baby" ? him.name.trim() : "him";
  const people = family.map((p, i) => ({ p, i })).filter(({ i }) => i !== baby);
  const [thingProblem, setThingProblem] = useState<string | null>(null);
  const addThing = async (file: File | undefined, idea?: (typeof THING_IDEAS)[number]) => {
    if (!file) return;
    setThingProblem(null);
    try {
      const photo = await smallPhoto(file);
      onMine([...mine, { id: Math.random().toString(36).slice(2, 10), word: idea?.word ?? "", sound: idea?.sound ?? "", category: idea?.category ?? "things", photo }]);
    } catch {
      setThingProblem("Couldn't read that photo. Try another.");
    }
  };
  const setThing = (i: number, m: Partial<Mine>) => onMine(mine.map((x, j) => (j === i ? { ...x, ...m } : x)));
  const named = familyThings(family);
  const recordings = [...named.map((t) => t.id), ...mine.map((m) => `mine:${m.id}`), ...most.map((t) => t.id)].filter((k) => recorded.have.has(k)).length;
  const photos = family.filter((p) => p.photo).length + mine.length;

  const next = (
    <button type="button" className="pk-go" onClick={() => go(step + 1)}>
      Next
    </button>
  );
  return (
    <div className="pk-panel pk-setup" role="dialog" aria-modal="true" aria-labelledby="pk-setup-title">
      <div className="pk-panel-inner">
        <ol className="pk-steps" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          {STEPS.map((name, i) => (
            <li key={name} className={i === step ? "pk-on" : i < step ? "pk-done" : ""}>
              <button type="button" onClick={() => go(i)} aria-label={name} aria-current={i === step ? "step" : undefined} />
            </li>
          ))}
        </ol>

        {step === 0 && (
          <>
            <h2 id="pk-setup-title">
              <span aria-hidden="true">✨</span> Make Peekaboo his
            </h2>
            <p>Babies learn from the faces, voices and things they know. A few minutes now and Peekaboo shows him:</p>
            <ul className="pk-setup-list">
              <li>
                <span aria-hidden="true">👶</span> his own name and face
              </li>
              <li>
                <span aria-hidden="true">👨‍👩‍👦</span> his people, saying their own names
              </li>
              <li>
                <span aria-hidden="true">🧸</span> photos of his own things
              </li>
              <li>
                <span aria-hidden="true">🎙</span> your voice instead of the computer's
              </li>
            </ul>
            <p className="fine">Everything stays on this phone (and goes to the other phone during a call). Any step can be skipped, and changed later in the settings.</p>
            <button
              type="button"
              className="pk-go"
              onClick={() => {
                ensureBaby();
                go(1);
              }}
            >
              Let's do it
            </button>
            <button type="button" className="secondary" onClick={onLater}>
              Not now
            </button>
          </>
        )}

        {step === 1 && (
          <>
            <h2 id="pk-setup-title">Who's the baby?</h2>
            {him ? (
              <div className="pk-setup-him">
                <PhotoPick big photo={him.photo} emoji="👶" label="A photo of him" onPhoto={(photo) => setPerson(baby, { photo })} />
                <input type="text" value={him.name === "Baby" ? "" : him.name} maxLength={24} placeholder="His name" onChange={(e) => setPerson(baby, { name: e.target.value })} aria-label="His name" />
                <p className="fine">Tap the circle for a photo of his face. Babies love their own face.</p>
                <p className="fine">Then say his name the way you call him.</p>
                <RecordButton recKey={him.name === "Baby" ? null : personKey(family, baby)} words={`${him.name.trim() || "His name"}!`} recorded={recorded} />
              </div>
            ) : (
              <button type="button" className="secondary" onClick={ensureBaby}>
                + Add him
              </button>
            )}
            {next}
          </>
        )}

        {step === 2 && (
          <>
            <h2 id="pk-setup-title">{hisName === "him" ? "His people" : `${hisName}'s people`}</h2>
            <p className="fine">A photo of each face, and each person saying their own name (“Mama!”). Hand the phone round, or do your best impressions.</p>
            <ul className="pk-list pk-setup-people">
              {people.map(({ p, i }) => (
                <li key={i}>
                  <PhotoPick photo={p.photo} emoji={p.emoji} label={`A photo of ${p.name || "this person"}`} onPhoto={(photo) => setPerson(i, { photo })} />
                  <div className="pk-setup-fields">
                    <input type="text" value={p.name} maxLength={24} placeholder="Name" onChange={(e) => setPerson(i, { name: e.target.value })} aria-label="Name" />
                    <RecordButton recKey={personKey(family, i)} words={`${p.name.trim() || "Name"}!`} recorded={recorded} />
                  </div>
                  <button type="button" className="secondary pk-setup-x" aria-label={`Remove ${p.name || "this person"}`} onClick={() => onFamily(family.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                </li>
              ))}
            </ul>
            {family.length < 8 && (
              <div className="pk-chips">
                {PEOPLE_IDEAS.filter((idea) => !family.some((p) => p.name.trim().toLowerCase() === idea.name.toLowerCase())).map((idea) => (
                  <button key={idea.name} type="button" className="secondary" onClick={() => onFamily([...family, { ...idea }])}>
                    + {idea.emoji} {idea.name}
                  </button>
                ))}
                <button type="button" className="secondary" onClick={() => onFamily([...family, { name: "", emoji: "🙂" }])}>
                  + Someone else
                </button>
              </div>
            )}
            <p className="fine">Recordings go with names: if you rename someone, record them again.</p>
            {next}
          </>
        )}

        {step === 3 && (
          <>
            <h2 id="pk-setup-title">{hisName === "him" ? "His things" : `${hisName}'s things`}</h2>
            <p className="fine">Photos of the real things he sees every day: his cup, his blanket, the dog. Tap an idea to take its photo, or add anything.</p>
            {mine.length > 0 && (
              <ul className="pk-list pk-setup-things">
                {mine.map((m, i) => (
                  <li key={m.id}>
                    <img className="pk-thumb pk-thumb-big" src={m.photo} alt="" />
                    <div className="pk-setup-fields">
                      <input type="text" value={m.word} maxLength={24} placeholder="What is it? (Cup)" onChange={(e) => setThing(i, { word: e.target.value })} aria-label="What it's called" />
                      <RecordButton recKey={m.word.trim() ? `mine:${m.id}` : null} words={m.sound?.trim() ? `${m.word.trim()}! ${m.sound.trim()}` : `${m.word.trim() || "Its name"}!`} recorded={recorded} />
                    </div>
                    <button type="button" className="secondary pk-setup-x" aria-label={`Remove ${m.word || "this picture"}`} onClick={() => onMine(mine.filter((_, j) => j !== i))}>
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {thingProblem && <p className="fine pk-problem">{thingProblem}</p>}
            {mine.length < 40 && (
              <div className="pk-chips">
                {THING_IDEAS.filter((idea) => !mine.some((m) => m.word.trim().toLowerCase() === idea.word.toLowerCase())).map((idea) => (
                  <label key={idea.word} className="secondary pk-file-button">
                    📷 {idea.word}
                    <input type="file" accept="image/*" onChange={(e) => void addThing(e.target.files?.[0], idea).then(() => (e.target.value = ""))} />
                  </label>
                ))}
                <label className="secondary pk-file-button">
                  📷 Something else
                  <input type="file" accept="image/*" onChange={(e) => void addThing(e.target.files?.[0]).then(() => (e.target.value = ""))} />
                </label>
              </div>
            )}
            {next}
          </>
        )}

        {step === 4 && (
          <>
            <h2 id="pk-setup-title">Your voice</h2>
            <p className="fine">These are the pictures he'll see most. Record each one the way you'd say it to him; your voice plays instead of the computer's. Songs can be recorded in the settings too.</p>
            <ul className="pk-list pk-setup-voices">
              {most.map((th) => (
                <li key={th.id}>
                  <span className="pk-list-name">{th.photo ? <img className="pk-thumb" src={th.photo} alt="" /> : <span className="pk-thumb" aria-hidden="true">{th.emoji}</span>} {th.word}</span>
                  <RecordButton recKey={th.id} words={th.say} recorded={recorded} />
                </li>
              ))}
            </ul>
            {next}
          </>
        )}

        {step === 5 && (
          <>
            <h2 id="pk-setup-title">
              <span aria-hidden="true">🎉</span> All set
            </h2>
            <p>
              {photos ? `${photos} photo${photos === 1 ? "" : "s"}` : "No photos yet"} and {recordings ? `${recordings} recording${recordings === 1 ? "" : "s"}` : "no recordings yet"}. His people and things come up in Tap, Where's…?, Peekaboo and Story, in your voices.
            </p>
            <p className="fine">To add more later: hold the 🔒 in the corner, then “Make Peekaboo his”.</p>
            <button type="button" className="pk-go" onClick={() => onDone(true)}>
              Start playing
            </button>
            <button type="button" className="secondary" onClick={() => onDone(false)}>
              Back to the settings
            </button>
          </>
        )}

        {step > 0 && step < 5 && (
          <button type="button" className="pk-setup-back" onClick={() => go(step - 1)}>
            ‹ Back
          </button>
        )}
      </div>
    </div>
  );
}
