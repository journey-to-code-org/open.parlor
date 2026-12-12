import { PACES, SKILLS, TURN_TIMERS, type TableSettings } from "@journey-to-code/rules";
import { PadMapping } from "./arcade/PadMapping";
import { createContext, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Choice } from "./RulesEditor";
import { CHIP_STARTERS, PARLOR_CHIPS, myChips, playWithChips, sameChips, watchChips } from "@open-parlor/ui/chip-design";
import { useChipDesign } from "./kit/Chips";
import { ReportLink } from "./ReportProblem";
import { loadTableSettings, saveTableSettings } from "./storage";
import {
  loadDisplay,
  MOTIONS,
  PLACINGS,
  saveDisplay,
  type DisplaySettings,
} from "./display";
import { putEverythingBack, useAnythingMoved, useDragPlace } from "./useDragPlace";

/**
 * Whether these settings are a table's on the server. Only there is a turn timer offered: the server
 * keeps the time, and a game on this device alone has nobody waiting on you.
 */
export const OnlineTable = createContext(false);

/** One other seat at a table on the server, and what this device may do about it. */
export interface TablePlayer {
  seat: number;
  name: string;
  bot: boolean;
  /** Their chat is hidden on this device. */
  hidden: boolean;
  /** The host has muted them for everyone. */
  muted: boolean;
}
export interface TablePlayersValue {
  players: TablePlayer[];
  /** Hide or show someone's chat, on this device only. */
  hide: (seat: number, hidden: boolean) => void;
  /** For the table's host, at a table that is or was open to everyone. */
  mute?: (seat: number, muted: boolean) => Promise<unknown>;
  remove?: (seat: number) => Promise<unknown>;
}
/** The other players at a table on the server, for the ⚙︎ sheet. Null at a table on this device. */
export const TablePlayers = createContext<TablePlayersValue | null>(null);

/** The people (and bots) you're playing with: hide someone's chat; the host can mute or remove them. */
export function PlayersFields() {
  const table = useContext(TablePlayers);
  const [problem, setProblem] = useState<string | null>(null);
  if (!table || table.players.length === 0) return null;
  const attempt = (work: () => Promise<unknown>) => {
    setProblem(null);
    work().catch((e: Error) => setProblem(e.message));
  };
  return (
    <>
      <h3>Players</h3>
      <ul className="player-tools">
        {table.players.map((p) => (
          <li key={p.seat}>
            <strong>
              {p.name}
              {p.bot && <small> (bot)</small>}
              {p.muted && <small> · muted</small>}
            </strong>
            <span>
              <button type="button" className="link" onClick={() => table.hide(p.seat, !p.hidden)}>
                {p.hidden ? "Show chat" : "Hide chat"}
              </button>
              {!p.bot && table.mute && (
                <button type="button" className="link" onClick={() => attempt(() => table.mute!(p.seat, !p.muted))}>
                  {p.muted ? "Unmute" : "Mute"}
                </button>
              )}
              {!p.bot && table.remove && (
                <button
                  type="button"
                  className="link danger"
                  onClick={() => {
                    if (window.confirm(`Remove ${p.name} from the table? A computer player takes their seat, and they can't come back to this table.`)) attempt(() => table.remove!(p.seat));
                  }}
                >
                  Remove
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {problem && <p className="error">{problem}</p>}
    </>
  );
}

/** The turn timer: how long a person has for a move before the computer makes it for them. */
export function TurnTimerField({
  settings,
  onChange,
}: {
  settings: TableSettings;
  onChange: (next: TableSettings) => void;
}) {
  return (
    <>
      <Choice
        label="Time for each move"
        value={settings.timer ?? "off"}
        options={TURN_TIMERS.map((t) => [t.id, t.label])}
        onChange={(v) => {
          const { timer: _was, ...rest } = settings;
          onChange(v === "off" ? rest : { ...rest, timer: v as TableSettings["timer"] });
        }}
      />
      <p className="fine">
        {settings.timer
          ? "When someone's time runs out, the computer makes their move, so the game keeps going."
          : "The game waits for everyone, however long they take."}
      </p>
    </>
  );
}

/** Opponents and speed, as two plain pickers; at a table on the server, the turn timer too. */
export function TableSettingsFields({
  settings,
  onChange,
}: {
  settings: TableSettings;
  onChange: (next: TableSettings) => void;
}) {
  const online = useContext(OnlineTable);
  return (
    <>
      {online && <TurnTimerField settings={settings} onChange={onChange} />}
      <Choice
        label="Computer opponents"
        value={settings.skill}
        options={SKILLS.map((s) => [s.id, s.label])}
        onChange={(v) =>
          onChange({ ...settings, skill: v as TableSettings["skill"] })
        }
      />
      <p className="fine">
        {SKILLS.find((s) => s.id === settings.skill)?.hint}
      </p>
      <Choice
        label="How fast they play"
        value={settings.pace}
        options={PACES.map((p) => [p.id, p.label])}
        onChange={(v) =>
          onChange({ ...settings, pace: v as TableSettings["pace"] })
        }
      />
    </>
  );
}

/** This device's own look: animations, suit colours and how a table sport is looked at. Saved at once. */
/** The animation hints for a game with no cards in it. */
const PLAIN_MOTION: Record<DisplaySettings["motion"], string> = {
  on: "Pieces glide and winners get confetti.",
  calm: "Quicker, smaller movements. No confetti or pulsing.",
  off: "Everything just appears where it goes.",
};

/** At a table played for chips: which set this device shows, and the way to the chip designer. */
function ChipFields() {
  const playing = useChipDesign();
  const [kept, setKept] = useState(myChips);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => watchChips(() => setKept(myChips())), []);
  const sets: [string, typeof PARLOR_CHIPS][] = [
    ...CHIP_STARTERS.map((d) => [`starter:${d.name}`, d] as [string, typeof PARLOR_CHIPS]),
    ...kept.map((k) => [`mine:${k.id}`, k.design] as [string, typeof PARLOR_CHIPS]),
  ];
  // The chips in play may be a set since changed or deleted in the designer: still the ones shown.
  const current = sets.find(([, d]) => sameChips(d, playing))?.[0] ?? "playing";
  const options: [string, string][] = [
    ...sets.map(([id, d], i) => [id, i < CHIP_STARTERS.length ? (d === PARLOR_CHIPS ? "The parlor's own" : d.name) : `${d.name} (yours)`] as [string, string]),
    ...(current === "playing" ? ([["playing", playing.name]] as [string, string][]) : []),
  ];
  return (
    <>
      <Choice
        label="Chips"
        value={current}
        options={options}
        onChange={(id) => {
          const chosen = sets.find(([key]) => key === id)?.[1];
          if (!chosen) return;
          try {
            playWithChips(chosen === PARLOR_CHIPS ? null : chosen);
            setProblem(null);
          } catch (e) {
            setProblem((e as Error).message);
          }
        }}
      />
      {problem && <p className="error">{problem}</p>}
      <a className="link" href="designer/#chips" target="_blank" rel="noopener">
        Design your own chips
      </a>
    </>
  );
}

export function DisplayFields({ sport = false, stones = false, depth = false, cards = true, chips = false }: { sport?: boolean; stones?: boolean; depth?: boolean; cards?: boolean; chips?: boolean }) {
  const [display, setDisplay] = useState(loadDisplay);
  const change = (patch: Partial<DisplaySettings>) => {
    const next = { ...display, ...patch };
    saveDisplay(next);
    setDisplay(next);
  };
  return (
    <>
      <Choice
        label="Animations"
        value={display.motion}
        options={MOTIONS.map((m) => [m.id, m.label])}
        onChange={(v) => change({ motion: v as DisplaySettings["motion"] })}
      />
      <p className="fine">
        {cards ? MOTIONS.find((m) => m.id === display.motion)?.hint : PLAIN_MOTION[display.motion]}
      </p>
      {chips && <ChipFields />}
      {cards && (
      <Choice
        label="Suit colours"
        value={display.suits}
        options={[
          ["2", "Red and black"],
          ["4", "Four colours: ♦ blue, ♣ green"],
        ]}
        onChange={(v) => change({ suits: v === "4" ? 4 : 2 })}
      />
      )}
      {sport && (
        <Choice
          label="The table is seen"
          value={display.view}
          options={[
            ["angled", "From an angle"],
            ["above", "From straight above"],
          ]}
          onChange={(v) => change({ view: v === "above" ? "above" : "angled" })}
        />
      )}
      {(sport || depth) && (
        <Choice
          label="The table is drawn"
          value={display.depth}
          options={[
            ["auto", "The best for each game"],
            ["3d", "Always in 3D"],
            ["flat", "Always flat, the classic drawing"],
          ]}
          onChange={(v) => change({ depth: v === "flat" || v === "3d" ? v : "auto" })}
        />
      )}
      {stones && (
        <>
          <Choice
            label="Putting a stone down"
            value={display.placing}
            options={PLACINGS.map((p) => [p.id, p.label])}
            onChange={(v) => change({ placing: v as DisplaySettings["placing"] })}
          />
          <p className="fine">{PLACINGS.find((p) => p.id === display.placing)?.hint}</p>
          <Choice
            label="Coordinates round the board"
            value={display.coords ? "on" : "off"}
            options={[
              ["on", "Shown"],
              ["off", "Hidden"],
            ]}
            onChange={(v) => change({ coords: v === "on" })}
          />
        </>
      )}
    </>
  );
}

/** The ⚙︎ at the table: change opponents and speed mid-game. A solo game has only this device's look. */
export function TableSettingsButton({
  settings,
  onChange,
  solo = false,
  sport = false,
  stones = false,
  depth = false,
  cards = true,
  chips = false,
}: {
  settings: TableSettings;
  onChange: (next: TableSettings) => Promise<void> | void;
  solo?: boolean;
  /** At a table sport: this device may also choose how the table is looked at. */
  sport?: boolean;
  /** At a board of crossings (Go): how a stone is put down, and whether the coordinates show. */
  stones?: boolean;
  /** At a table that has a 3-D look (Chess, Palace): this device may choose it or the flat drawing. */
  depth?: boolean;
  /** Whether the game is played with cards: a table with none has no suit colours to choose. */
  cards?: boolean;
  /** Whether the game is played for chips: this device may choose which chips it shows. */
  chips?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const drag = useDragPlace<HTMLButtonElement>("settings");
  const anythingMoved = useAnythingMoved();
  return (
    <>
      {drag.lift(
      <button
        type="button"
        ref={drag.target}
        className={`settings-toggle movable ${drag.moved ? "moved" : ""}`}
        style={drag.style}
        {...drag.handle}
        aria-label={solo ? (cards ? "Table settings: animations and suit colours" : "Table settings: animations") : "Table settings: opponents, speed and animations"}
        aria-expanded={open}
        title="Table settings (drag to move)"
        onClick={() => !drag.wasDrag() && setOpen(true)}
      >
        ⚙︎
      </button>,
      )}
      {open &&
        createPortal(
          <>
            {/* On the page itself, above everything at the table (the bar it opens from is a layer of its own). */}
            <div className="sheet-backdrop" onClick={() => setOpen(false)} />
            <SettingsEscape onClose={() => setOpen(false)} />
            <div
              className="sheet table-settings"
              role="dialog"
              aria-modal="true"
              aria-label="Table settings"
            >
              <h2>Table settings</h2>
              {!solo && (
                <TableSettingsFields
                  settings={settings}
                  onChange={async (next) => {
                    setProblem(null);
                    try {
                      await onChange(next);
                    } catch (e) {
                      setProblem((e as Error).message);
                    }
                  }}
                />
              )}
              {problem && <p className="error">{problem}</p>}
              <PlayersFields />
              {!solo && <h3>On this device</h3>}
              <DisplayFields sport={sport} stones={stones} depth={depth} cards={cards} chips={chips} />
              {/* A controller's buttons, for every table that isn't an arcade game's (those set theirs on their own setup screens). */}
              <PadMapping game="everywhere" />
              {anythingMoved && (
                <button type="button" className="link" onClick={putEverythingBack}>
                  Put the buttons I've moved back
                </button>
              )}
              <ReportLink before={() => setOpen(false)} />
              <button
                type="button"
                className="primary"
                onClick={() => setOpen(false)}
              >
                Done
              </button>
            </div>
          </>,
          document.body,
        )}
    </>
  );
}

/** Escape closes the settings, as it would any dialog. */
function SettingsEscape({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return null;
}

/**
 * On a setup screen: the opponents and speed new tables start with, remembered in this browser.
 * A solo game (a solitaire) has no computer players, so it only gets the look of the table.
 */
export function OpponentSettings({ solo = false, cards = true }: { solo?: boolean; cards?: boolean }) {
  const [settings, setSettings] = useState(loadTableSettings);
  return (
    <section
      className="feedback"
      aria-label={solo ? "The look of the table" : "Computer players and the look of the table"}
    >
      {!solo && (
        <TableSettingsFields
          settings={settings}
          onChange={(next) => {
            saveTableSettings(next);
            setSettings(next);
          }}
        />
      )}
      <DisplayFields cards={cards} />
    </section>
  );
}
