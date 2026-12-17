// Cinderkeep's level editor. The game comes with twelve levels; the host makes more here. A level is
// stone painted on a grid, a place for the hero to start, and things put in it: lanterns, pickups,
// enemies, spikes, ledges, an ambush, a locked gate, a boss's hall, the way out. Saved levels are
// kept by the parlor's server (packages/server/src/cinder.ts) and the published ones are played
// after the game's own. "Try it" plays what is on the grid now, saved or not, in a tab of its own.
import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, viewChild } from "@angular/core";
import { Admin, message, when } from "../admin";
import type { KeptLevel, LevelFile, LevelThing } from "../api";

const ENEMIES = ["grunt", "shield", "brute", "leaper", "archer", "wisp", "spitter", "captain"] as const;
const ENEMY_NAMES: Record<string, string> = { grunt: "Skeleton", shield: "Shield-bearer", brute: "Shadow mound", leaper: "Spearman", archer: "Archer", wisp: "Wisp (flies)", spitter: "Spitter (lobs)", captain: "Captain" };
const PICKUPS = ["gem", "heart", "heartUp", "key", "feather", "blade"] as const;
const PICKUP_NAMES: Record<string, string> = { gem: "Gem", heart: "Heart", heartUp: "Heart container", key: "Key", feather: "Feather (second jump)", blade: "Ember Blade" };

/** What the pointer does on the grid. `clicks` is how many places the tool needs (a saw goes between two). */
interface Tool { id: string; name: string; group: "Stone" | "Level" | "Things" | "Hazards" | "Fights"; clicks?: 2; hint: string }
const TOOLS: Tool[] = [
  { id: "stone", name: "Stone", group: "Stone", hint: "Drag to lay stone." },
  { id: "air", name: "Air", group: "Stone", hint: "Drag to clear stone." },
  { id: "remove", name: "Remove a thing", group: "Stone", hint: "Click a thing to take it out." },
  { id: "start", name: "Hero's start", group: "Level", hint: "Click the tile he begins in." },
  { id: "exit", name: "Way out", group: "Level", hint: "Click the tile it stands in. A level needs one. It is sealed while a boss stands." },
  { id: "checkpoint", name: "Lantern", group: "Level", hint: "Where he comes back to. Click a tile on the floor." },
  { id: "sign", name: "Sign", group: "Level", hint: "Words shown while he stands near. {jump} {attack} {roll} {block} {move} become the player's own buttons." },
  { id: "torch", name: "Torch", group: "Level", hint: "Only light." },
  { id: "pickup", name: "Pickup", group: "Things", hint: "Click the tile it floats in." },
  { id: "enemy", name: "Enemy", group: "Things", hint: "Click a tile on the floor (a wisp: anywhere in the air)." },
  { id: "ladder", name: "Ladder", group: "Things", hint: "Click its top tile; it runs down by its length." },
  { id: "still", name: "Ledge", group: "Things", hint: "Jumped up through from below. Click its left end." },
  { id: "moving", name: "Moving ledge", group: "Things", clicks: 2, hint: "Click where it starts, then where it goes to." },
  { id: "falling", name: "Falling ledge", group: "Hazards", hint: "Gives way when stood on, and comes back." },
  { id: "spikes", name: "Spikes", group: "Hazards", hint: "Click the left tile of the bed, on the floor." },
  { id: "saw", name: "Saw", group: "Hazards", clicks: 2, hint: "Click one end of its run, then the other." },
  { id: "door", name: "Locked gate", group: "Fights", hint: "Opens for a key. Click the floor tile it stands on; it rises by its height." },
  { id: "ambush", name: "Ambush", group: "Fights", clicks: 2, hint: "Click the left end on the floor, then the right end (12 tiles or more apart). Gates shut at both." },
  { id: "boss", name: "Boss's hall", group: "Fights", clicks: 2, hint: "Click the left end on the floor, then the right end (14 tiles or more apart). The Keeper waits inside." },
];
const GROUPS = ["Stone", "Level", "Things", "Hazards", "Fights"] as const;

const COLOURS: Record<string, string> = { checkpoint: "#ffd27a", sign: "#c9b79a", pickup: "#7df0ff", spikes: "#c7cedb", platform: "#8a97b8", saw: "#e9eef7", ladder: "#a17a52", enemy: "#ff6b81", ambush: "#ff9a3d", door: "#ffd75e", boss: "#d9364a", exit: "#fff3c4", torch: "#ff7a2e" };
const LETTERS: Record<string, string> = { checkpoint: "L", sign: "?", pickup: "◆", spikes: "^", platform: "═", saw: "✹", ladder: "#", enemy: "E", ambush: "A", door: "G", boss: "B", exit: "⇥", torch: "t" };

const slug = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

function blank(id: string, name: string): LevelFile {
  const width = 60, height = 24;
  const rows = Array.from({ length: height }, (_, r) => (r >= 20 ? "#".repeat(width) : `##${" ".repeat(width - 4)}##`));
  return { id, name, rows, start: { col: 4, row: 18 }, events: [{ type: "checkpoint", col: 6, row: 20 }, { type: "exit", col: 55, row: 20 }] };
}

@Component({
  selector: "app-keep",
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bar">
      <p class="quiet">Cinderkeep comes with twelve levels: The Keep, The Well, The Long Road, and nine that get harder. Levels made here and published are played after them, in the order they were made, and can be picked from the game's Levels list.</p>
      <action-button (click)="create()" data-new-level>New level</action-button>
    </div>

    @if (levels().length) {
      <auto-grid min="14rem" gap="0.75rem">
        @for (l of levels(); track l.id) {
          <content-card [heading]="l.name">
            <span class="by">{{ l.level.rows[0]?.length ?? 0 }} by {{ l.level.rows.length }} · {{ l.level.events.length }} things · {{ when(l.at) }}</span>
            <cluster-layout gap="0.4rem" class="tags">
              <status-badge [variant]="l.published ? 'success' : 'warning'" [dot]="true">{{ l.published ? "Published" : "Not published" }}</status-badge>
            </cluster-layout>
            <div slot="footer">
              <cluster-layout gap="0.5rem">
                <action-button size="sm" (click)="open(l)">Edit</action-button>
                <action-button size="sm" variant="outline" (click)="copy(l)">Copy</action-button>
                <action-button size="sm" variant="destructive" (click)="remove(l)">Remove</action-button>
              </cluster-layout>
            </div>
          </content-card>
        }
      </auto-grid>
    } @else if (!file()) {
      <empty-state heading="No levels of your own yet" description="Start one: stone on a grid, a start, a way out, and whatever goes between."></empty-state>
    }

    @if (file(); as f) {
      <h2 class="sub">{{ isNew() ? "A new level" : "Editing “" + f.name + "”" }}</h2>
      <div class="keep-form">
        <label>Name <input type="text" maxlength="60" [value]="f.name" (input)="rename($any($event.target).value)" data-level-name /></label>
        <label>Id <input type="text" maxlength="40" [value]="f.id" [disabled]="!isNew()" (input)="setId($any($event.target).value)" /></label>
        <label>Wide <input type="number" min="12" max="320" [value]="width()" (change)="resize(+$any($event.target).value, height())" /></label>
        <label>Tall <input type="number" min="6" max="160" [value]="height()" (change)="resize(width(), +$any($event.target).value)" /></label>
        <label>Zoom <input type="range" min="6" max="24" [value]="zoom()" (input)="zoom.set(+$any($event.target).value)" /></label>
        <label class="keep-check"><input type="checkbox" [checked]="published()" (change)="published.set($any($event.target).checked)" /> Published</label>
      </div>

      <div class="keep-tools" role="toolbar" aria-label="Tools">
        @for (group of groups; track group) {
          <span class="keep-group">{{ group }}</span>
          @for (t of toolsOf(group); track t.id) {
            <button type="button" [class.on]="tool().id === t.id" (click)="pick(t)" [attr.data-tool]="t.id">{{ t.name }}</button>
          }
        }
      </div>
      <div class="keep-options">
        <span class="quiet">{{ pending() ? "Now click where it ends." : tool().hint }}</span>
        @switch (tool().id) {
          @case ("enemy") { <label>Kind <select (change)="enemy.set($any($event.target).value)">@for (k of enemies; track k) { <option [value]="k" [selected]="enemy() === k">{{ enemyNames[k] }}</option> }</select></label> }
          @case ("pickup") { <label>What <select (change)="pickup.set($any($event.target).value)">@for (k of pickups; track k) { <option [value]="k" [selected]="pickup() === k">{{ pickupNames[k] }}</option> }</select></label> }
          @case ("sign") { <label class="wide">Words <input type="text" maxlength="240" [value]="words()" (input)="words.set($any($event.target).value)" /></label> }
          @case ("ambush") { <label class="wide">Waves <input type="text" [value]="waves()" (input)="waves.set($any($event.target).value)" /></label><span class="quiet">Kinds with commas, waves with a slash: {{ enemies.join(", ") }}</span> }
          @case ("door") { <label>Tall <input type="number" min="1" max="30" [value]="len()" (change)="len.set(+$any($event.target).value)" /></label> }
          @case ("saw") { <label>Seconds there and back <input type="number" min="1" max="60" step="0.5" [value]="period()" (change)="period.set(+$any($event.target).value)" /></label> }
          @case ("moving") { <label>Long <input type="number" min="1" max="40" [value]="len()" (change)="len.set(+$any($event.target).value)" /></label><label>Seconds there and back <input type="number" min="1" max="60" step="0.5" [value]="period()" (change)="period.set(+$any($event.target).value)" /></label> }
          @case ("still") { <label>Long <input type="number" min="1" max="40" [value]="len()" (change)="len.set(+$any($event.target).value)" /></label> }
          @case ("falling") { <label>Long <input type="number" min="1" max="40" [value]="len()" (change)="len.set(+$any($event.target).value)" /></label> }
          @case ("spikes") { <label>Long <input type="number" min="1" max="200" [value]="len()" (change)="len.set(+$any($event.target).value)" /></label> }
          @case ("ladder") { <label>Long <input type="number" min="1" max="200" [value]="len()" (change)="len.set(+$any($event.target).value)" /></label> }
        }
      </div>

      <div class="keep-scroll">
        <canvas #grid class="keep-grid" (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up()" (pointerleave)="hover.set(null)" data-level-grid></canvas>
      </div>
      <p class="quiet keep-where">{{ whereLine() }}</p>

      @if (problems().length) {
        <alert-banner variant="warning" heading="Before it can be saved">
          <ul class="keep-problems">@for (p of problems(); track p) { <li>{{ p }}</li> }</ul>
        </alert-banner>
      }
      <cluster-layout gap="0.5rem">
        <action-button [disabled]="saving() || problems().length > 0" (click)="save()" data-save-level>{{ saving() ? "Saving…" : published() ? "Save and publish" : "Save" }}</action-button>
        <action-button variant="outline" [disabled]="problems().length > 0" (click)="tryIt()">Try it</action-button>
        <action-button variant="outline" (click)="close()">Close</action-button>
      </cluster-layout>
      <p class="quiet">The floor's stone is drawn in the game from the first level's own tiles, chosen by what is around each block. The player starts each level with fresh legs: jump 1.75, speed 1, growing as he goes.</p>
    }
  `,
})
export class KeepPage {
  protected readonly admin = inject(Admin);
  protected readonly when = when;
  protected readonly groups = GROUPS;
  protected readonly enemies = ENEMIES;
  protected readonly enemyNames = ENEMY_NAMES;
  protected readonly pickups = PICKUPS;
  protected readonly pickupNames = PICKUP_NAMES;

  protected readonly levels = signal<KeptLevel[]>([]);
  /** The level on the grid, or null when none is open. */
  protected readonly file = signal<LevelFile | null>(null);
  protected readonly isNew = signal(false);
  protected readonly published = signal(false);
  protected readonly saving = signal(false);
  protected readonly zoom = signal(12);
  protected readonly tool = signal<Tool>(TOOLS[0]!);
  protected readonly enemy = signal<string>("grunt");
  protected readonly pickup = signal<string>("gem");
  protected readonly words = signal("Something to tell the player.");
  protected readonly waves = signal("grunt, grunt, wisp / shield, archer");
  protected readonly len = signal(3);
  protected readonly period = signal(4);
  /** The first of a two-click tool's places, while the second is waited for. */
  protected readonly pending = signal<{ col: number; row: number } | null>(null);
  protected readonly hover = signal<{ col: number; row: number } | null>(null);
  private painting: "#" | " " | null = null;
  private last: { col: number; row: number } | null = null;
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>("grid");

  protected readonly width = computed(() => this.file()?.rows[0]?.length ?? 0);
  protected readonly height = computed(() => this.file()?.rows.length ?? 0);

  /** What stops this level being saved, in words. The server checks again. */
  protected readonly problems = computed(() => {
    const f = this.file(), found: string[] = [];
    if (!f) return found;
    if (!slug(f.id) || slug(f.id) !== f.id) found.push("Its id has to be lower-case letters, digits and dashes.");
    if (["keep", "well", "road", "draft"].includes(f.id) || /^more-\d+$/.test(f.id)) found.push(`“${f.id}” is one of the game's own levels: give it another id.`);
    if (this.isNew() && this.levels().some((l) => l.id === f.id)) found.push("Another of your levels has that id.");
    if (!f.events.some((e) => e.type === "exit")) found.push("It needs a way out.");
    if (f.rows[f.start.row]?.[f.start.col] === "#") found.push("The hero's start is inside stone.");
    if (f.events.filter((e) => e.type === "boss").length > 1) found.push("It can have one boss's hall.");
    return found;
  });

  protected readonly whereLine = computed(() => {
    const at = this.hover(), f = this.file();
    if (!at || !f) return "Column and row show here as you move over the grid.";
    const things = f.events.filter((e) => this.covers(e, at.col, at.row)).map((e) => this.describe(e));
    return `Column ${at.col}, row ${at.row}${things.length ? `: ${things.join("; ")}` : ""}`;
  });

  constructor() {
    void this.load();
    effect(() => this.draw());
  }

  private async load(): Promise<void> {
    try {
      this.levels.set(await this.admin.api.cinderLevels());
    } catch (error) {
      this.admin.toast(message(error), "danger");
    }
  }

  protected toolsOf(group: string): Tool[] {
    return TOOLS.filter((t) => t.group === group);
  }

  protected pick(tool: Tool): void {
    this.tool.set(tool);
    this.pending.set(null);
    this.len.set(tool.id === "door" ? 4 : tool.id === "ladder" ? 5 : 3);
  }

  // ---------- Opening and closing ----------

  protected create(): void {
    let n = this.levels().length + 1;
    while (this.levels().some((l) => l.id === `level-${n}`)) n++;
    this.file.set(blank(`level-${n}`, `Level ${n}`));
    this.isNew.set(true);
    this.published.set(false);
  }

  protected open(kept: KeptLevel): void {
    this.file.set(structuredClone(kept.level));
    this.isNew.set(false);
    this.published.set(kept.published);
  }

  protected copy(kept: KeptLevel): void {
    let id = `${kept.id.slice(0, 34)}-copy`, n = 2;
    while (this.levels().some((l) => l.id === id)) id = `${kept.id.slice(0, 32)}-copy${n++}`;
    this.file.set({ ...structuredClone(kept.level), id, name: `${kept.name} (copy)`.slice(0, 60) });
    this.isNew.set(true);
    this.published.set(false);
  }

  protected close(): void {
    this.file.set(null);
    this.pending.set(null);
  }

  protected rename(name: string): void {
    const f = this.file();
    if (!f) return;
    // Until it is first saved, a level's id follows its name.
    const follows = this.isNew() && (f.id === slug(f.name) || /^level-\d+$/.test(f.id));
    this.file.set({ ...f, name, id: follows && slug(name) ? slug(name) : f.id });
  }

  protected setId(id: string): void {
    const f = this.file();
    if (f) this.file.set({ ...f, id: id.trim() });
  }

  /** A new size: rows and columns are added or cut at the right and the bottom, and things left outside are dropped. */
  protected resize(width: number, height: number): void {
    const f = this.file();
    if (!f) return;
    const w = Math.max(12, Math.min(320, Math.round(width) || 12)), h = Math.max(6, Math.min(160, Math.round(height) || 6));
    const rows = Array.from({ length: h }, (_, r) => (f.rows[r] ?? " ".repeat(w)).slice(0, w).padEnd(w, " "));
    const inside = (e: LevelThing) => (e.col ?? e.from ?? 0) < w && e.row <= h && (typeof e.to === "number" ? e.to < w : !e.to || (e.to.col < w && e.to.row <= h));
    this.file.set({ ...f, rows, start: { col: Math.min(f.start.col, w - 1), row: Math.min(f.start.row, h - 1) }, events: f.events.filter(inside) });
  }

  // ---------- The grid ----------

  private cell(event: PointerEvent): { col: number; row: number } {
    const box = (event.currentTarget as HTMLCanvasElement).getBoundingClientRect(), z = this.zoom();
    return { col: Math.max(0, Math.min(this.width() - 1, Math.floor((event.clientX - box.left) / z))), row: Math.max(0, Math.min(this.height() - 1, Math.floor((event.clientY - box.top) / z))) };
  }

  protected down(event: PointerEvent): void {
    const at = this.cell(event), id = this.tool().id;
    if (id === "stone" || id === "air") {
      this.painting = id === "stone" ? "#" : " ";
      this.last = null;
      (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId);
      this.paint(at);
    } else this.place(at);
  }

  protected move(event: PointerEvent): void {
    const at = this.cell(event);
    this.hover.set(at);
    if (this.painting) this.paint(at);
  }

  protected up(): void {
    this.painting = null;
  }

  /** Lays stone or air from where the pointer last was to where it is, so a quick drag leaves no gaps. */
  private paint(at: { col: number; row: number }): void {
    const f = this.file(), from = this.last ?? at;
    this.last = at;
    if (!f || !this.painting) return;
    const rows = f.rows.slice(), steps = Math.max(Math.abs(at.col - from.col), Math.abs(at.row - from.row), 1);
    let changed = false;
    for (let i = 0; i <= steps; i++) {
      const col = Math.round(from.col + ((at.col - from.col) * i) / steps), row = Math.round(from.row + ((at.row - from.row) * i) / steps);
      if (rows[row]![col] === this.painting) continue;
      rows[row] = rows[row]!.slice(0, col) + this.painting + rows[row]!.slice(col + 1);
      changed = true;
    }
    if (changed) this.file.set({ ...f, rows });
  }

  /**
   * Puts the chosen thing where the grid was clicked. A thing that stands on the floor is clicked
   * in the tile it stands in, and kept by the row of the floor under it (one more): that is how the
   * game counts.
   */
  private place(at: { col: number; row: number }): void {
    const f = this.file(), tool = this.tool();
    if (!f) return;
    const floor = at.row + 1, add = (thing: LevelThing) => this.file.set({ ...f, events: [...f.events, thing] });
    if (tool.clicks === 2 && !this.pending()) { this.pending.set(at); return; }
    const first = this.pending();
    this.pending.set(null);
    switch (tool.id) {
      case "remove": { let hit = -1; f.events.forEach((e, i) => { if (this.covers(e, at.col, at.row)) hit = i; }); if (hit >= 0) this.file.set({ ...f, events: f.events.filter((_, i) => i !== hit) }); break; }
      case "start": if (f.rows[at.row]![at.col] !== "#") this.file.set({ ...f, start: at }); break;
      case "exit": this.file.set({ ...f, events: [...f.events.filter((e) => e.type !== "exit"), { type: "exit", col: at.col, row: floor }] }); break;
      case "checkpoint": case "torch": add({ type: tool.id, col: at.col, row: floor }); break;
      case "sign": if (this.words().trim()) add({ type: "sign", col: at.col, row: floor, text: this.words().trim() }); break;
      case "pickup": add({ type: "pickup", what: this.pickup(), col: at.col, row: floor }); break;
      case "enemy": add({ type: "enemy", kind: this.enemy(), col: at.col, row: floor }); break;
      case "ladder": add({ type: "ladder", col: at.col, row: at.row, len: this.len() }); break;
      case "still": case "falling": add({ type: "platform", kind: tool.id, col: at.col, row: at.row, len: this.len() }); break;
      case "moving": if (first) add({ type: "platform", kind: "moving", col: first.col, row: first.row, len: this.len(), to: { col: at.col, row: at.row }, period: this.period() }); break;
      case "spikes": add({ type: "spikes", col: at.col, row: floor, len: this.len() }); break;
      case "saw": if (first) add({ type: "saw", col: first.col, row: first.row + 1, to: { col: at.col, row: floor }, period: this.period() }); break;
      case "door": add({ type: "door", col: at.col, row: floor, height: this.len() }); break;
      case "ambush": case "boss": {
        if (!first) break;
        const from = Math.min(first.col, at.col), to = Math.max(first.col, at.col), least = tool.id === "boss" ? 14 : 12;
        if (to - from < least) { this.admin.toast(`Its two ends have to be ${least} tiles or more apart.`, "danger"); break; }
        if (tool.id === "boss") { this.file.set({ ...f, events: [...f.events.filter((e) => e.type !== "boss"), { type: "boss", from, to, row: first.row + 1 }] }); break; }
        const waves = this.waves().split("/").map((wave) => wave.split(",").map((k) => k.trim()).filter((k) => (ENEMIES as readonly string[]).includes(k))).filter((wave) => wave.length);
        if (!waves.length) { this.admin.toast("Name at least one enemy for its first wave.", "danger"); break; }
        add({ type: "ambush", from, to, row: first.row + 1, waves });
        break;
      }
    }
  }

  /** The tiles a thing is drawn over, as the grid shows it. */
  private boxOf(e: LevelThing): { c0: number; r0: number; c1: number; r1: number } {
    const col = e.col ?? e.from ?? 0, len = typeof e["len"] === "number" ? e["len"] : 1;
    switch (e.type) {
      case "platform": return { c0: col, r0: e.row, c1: col + len - 1, r1: e.row };
      case "ladder": return { c0: col, r0: e.row, c1: col, r1: e.row + len - 1 };
      case "spikes": return { c0: col, r0: e.row - 1, c1: col + len - 1, r1: e.row - 1 };
      case "door": return { c0: col, r0: e.row - (typeof e["height"] === "number" ? e["height"] : 3), c1: col + 1, r1: e.row - 1 };
      case "ambush": case "boss": return { c0: e.from ?? 0, r0: e.row - 1, c1: typeof e.to === "number" ? e.to : col, r1: e.row - 1 };
      default: return { c0: col, r0: e.row - 1, c1: col, r1: e.row - 1 };
    }
  }

  private covers(e: LevelThing, col: number, row: number): boolean {
    const b = this.boxOf(e);
    return col >= b.c0 && col <= b.c1 && row >= b.r0 && row <= b.r1;
  }

  private describe(e: LevelThing): string {
    switch (e.type) {
      case "enemy": return ENEMY_NAMES[String(e["kind"])] ?? "Enemy";
      case "pickup": return PICKUP_NAMES[String(e["what"])] ?? "Pickup";
      case "sign": return `Sign: “${String(e["text"])}”`;
      case "platform": return `${String(e["kind"])} ledge`;
      case "ambush": return `Ambush: ${(e["waves"] as string[][]).map((w) => w.join(", ")).join(" / ")}`;
      case "checkpoint": return "Lantern";
      case "door": return "Locked gate";
      case "boss": return "Boss's hall";
      case "exit": return "Way out";
      default: return e.type;
    }
  }

  private draw(): void {
    const canvas = this.canvas()?.nativeElement, f = this.file(), z = this.zoom(), pending = this.pending();
    if (!canvas || !f) return;
    const w = this.width(), h = this.height(), ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = w * z * ratio; canvas.height = h * z * ratio;
    canvas.style.width = `${w * z}px`; canvas.style.height = `${h * z}px`;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = "#15122a"; ctx.fillRect(0, 0, w * z, h * z);
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (f.rows[r]![c] === "#") {
      ctx.fillStyle = "#3f5a5c"; ctx.fillRect(c * z, r * z, z, z);
      if (f.rows[r - 1]?.[c] !== "#") { ctx.fillStyle = "#6fa3a0"; ctx.fillRect(c * z, r * z, z, Math.max(1, z / 6)); }
    }
    ctx.strokeStyle = "rgba(255,255,255,0.06)"; ctx.lineWidth = 1; ctx.beginPath();
    for (let c = 0; c <= w; c += 1) { ctx.moveTo(c * z + 0.5, 0); ctx.lineTo(c * z + 0.5, h * z); }
    for (let r = 0; r <= h; r += 1) { ctx.moveTo(0, r * z + 0.5); ctx.lineTo(w * z, r * z + 0.5); }
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.16)"; ctx.beginPath();
    for (let c = 0; c <= w; c += 10) { ctx.moveTo(c * z + 0.5, 0); ctx.lineTo(c * z + 0.5, h * z); }
    for (let r = 0; r <= h; r += 10) { ctx.moveTo(0, r * z + 0.5); ctx.lineTo(w * z, r * z + 0.5); }
    ctx.stroke();
    ctx.font = `700 ${Math.max(7, z - 2)}px ui-monospace, Menlo, monospace`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const e of f.events) {
      const b = this.boxOf(e), colour = COLOURS[e.type] ?? "#ffffff";
      ctx.fillStyle = colour; ctx.globalAlpha = e.type === "ambush" || e.type === "boss" ? 0.28 : 0.85;
      ctx.fillRect(b.c0 * z + 1, b.r0 * z + 1, (b.c1 - b.c0 + 1) * z - 2, (b.r1 - b.r0 + 1) * z - 2);
      ctx.globalAlpha = 1;
      if ((e.type === "saw" || (e.type === "platform" && e["kind"] === "moving")) && e.to && typeof e.to === "object") {
        const dy = e.type === "saw" ? -0.5 : 0.5;
        ctx.strokeStyle = colour; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo((b.c0 + 0.5) * z, (b.r0 + 0.5) * z); ctx.lineTo((e.to.col + 0.5) * z, (e.to.row + dy) * z); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.fillStyle = "#0d0b16";
      const letter = e.type === "enemy" ? String(e["kind"])[0]!.toUpperCase() : e.type === "pickup" ? ({ gem: "◆", heart: "♥", heartUp: "♥", key: "K", feather: "F", blade: "S" }[String(e["what"])] ?? "◆") : (LETTERS[e.type] ?? "?");
      ctx.fillText(letter, (b.c0 + 0.5) * z, (b.r0 + 0.5) * z + 0.5);
    }
    ctx.fillStyle = "#3fb8a6"; ctx.fillRect(f.start.col * z + 1, (f.start.row - 1) * z + 1, z - 2, z * 2 - 2);
    ctx.fillStyle = "#0d0b16"; ctx.fillText("H", (f.start.col + 0.5) * z, f.start.row * z);
    if (pending) { ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; ctx.strokeRect(pending.col * z + 1, pending.row * z + 1, z - 2, z - 2); }
  }

  // ---------- Keeping it ----------

  protected async save(): Promise<void> {
    const f = this.file();
    if (!f || this.saving() || this.problems().length) return;
    this.saving.set(true);
    try {
      const kept = await this.admin.api.saveCinderLevel(f.id, f, this.published());
      this.file.set(structuredClone(kept.level));
      this.isNew.set(false);
      this.admin.toast(kept.published ? `“${kept.name}” is saved and in the game.` : `“${kept.name}” is saved. It isn't in the game until it is published.`, "success");
      await this.load();
    } catch (error) {
      this.admin.toast(message(error), "danger");
    }
    this.saving.set(false);
  }

  /** Plays what is on the grid now, in a tab of its own: the game reads it from this browser's storage. */
  protected tryIt(): void {
    const f = this.file();
    if (!f) return;
    try {
      localStorage.setItem("cinder:draft", JSON.stringify({ ...f, id: "draft" }));
      window.open(new URL("../?cinder=draft", document.baseURI).href, "_blank");
    } catch {
      this.admin.toast("This browser wouldn't keep the draft for the game to read.", "danger");
    }
  }

  protected async remove(kept: KeptLevel): Promise<void> {
    if (!confirm(`Remove “${kept.name}”? It comes out of the game, and can't be brought back.`)) return;
    try {
      await this.admin.api.deleteCinderLevel(kept.id);
      if (this.file()?.id === kept.id) this.close();
      this.admin.toast(`“${kept.name}” is removed.`, "success");
      await this.load();
    } catch (error) {
      this.admin.toast(message(error), "danger");
    }
  }
}
