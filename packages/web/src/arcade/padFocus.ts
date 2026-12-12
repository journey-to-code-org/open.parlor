// A controller on a screen made of forms (Delbie's Counter, a game's end card): it goes from one
// thing on the screen to the next, and works the one it's on. The screen's components keep their
// parts in shadow roots, so the walk goes into those; a dialog that's open keeps the controller
// inside it. A field that wants words gets a keyboard on the screen (padKeyboard), worked with the
// d-pad and A.
//
// The d-pad goes to whatever has the focus, as the keyboard's arrows would: a board moves its
// cursor, a sport's stage aims. On a plain button it goes to the nearest thing that way on the
// screen. Two marks on a page help: `data-pad-arrows` on something whose arrows are its own (a
// board's grid of cells, which are buttons), and `data-pad-home` on where the controller starts
// when nothing has the focus (the board, the stage to aim on).

const FOCUSABLE = 'button, [href], input:not([type="hidden"]), select, textarea, [tabindex], [role="tab"], [role="option"], [role="switch"], [role="checkbox"], [role="radio"]';
const PRESSABLE = 'button, a[href], [role="button"], [role="tab"], [role="option"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"], input[type="checkbox"], input[type="radio"], summary';

/** The element that really has the focus, inside however many shadow roots. */
export function deepActive(doc: Document = document): HTMLElement | null {
  let at = doc.activeElement as HTMLElement | null;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement as HTMLElement;
  return at && at !== doc.body ? at : null;
}

const usable = (el: HTMLElement) => {
  if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true" || el.closest("[inert]")) return false;
  if (el.tabIndex < 0) return false;
  return el.getClientRects().length > 0;
};

/** The dialog open on top, anywhere under `root` (into shadow roots), if there is one. */
export function openDialog(root: ParentNode): HTMLElement | null {
  let top: HTMLElement | null = null;
  const walk = (node: ParentNode) => {
    for (const child of Array.from(node.children) as HTMLElement[]) {
      if ((child.tagName === "DIALOG" && (child as HTMLDialogElement).open) || child.getAttribute("aria-modal") === "true") top = child;
      if (child.shadowRoot) walk(child.shadowRoot);
      walk(child);
    }
  };
  walk(root);
  return top;
}

/** Everything that can be gone to under `root`, in the order of the page, into shadow roots; only what's in an open dialog, if one is. */
export function focusables(root: ParentNode): HTMLElement[] {
  const found: HTMLElement[] = [];
  const dialogs: HTMLElement[] = [];
  const walk = (node: ParentNode) => {
    for (const child of Array.from(node.children) as HTMLElement[]) {
      if ((child.tagName === "DIALOG" && (child as HTMLDialogElement).open) || child.getAttribute("aria-modal") === "true") dialogs.push(child);
      if (child.matches(FOCUSABLE) && usable(child)) found.push(child);
      if (child.shadowRoot) walk(child.shadowRoot);
      walk(child);
    }
  };
  walk(root);
  const dialog = dialogs.at(-1);
  if (!dialog) return found;
  return found.filter((el) => within(dialog, el));
}

/** Whether `el` is inside `box`, counting a shadow root's host as its parent. */
function within(box: Node, el: Node): boolean {
  for (let at: Node | null = el; at; at = at.parentNode ?? (at as ShadowRoot).host ?? null) if (at === box) return true;
  return false;
}

/** A field that holds a number (a price, a count): the controller can dial it. */
function numberField(el: HTMLElement): HTMLInputElement | null {
  if (!(el instanceof HTMLInputElement)) return null;
  const kind = el.type === "number" || el.inputMode === "decimal" || el.inputMode === "numeric";
  return kind || (el.type === "text" && /^\$?\s*-?\d*\.?\d*$/.test(el.value.trim()) && el.value.trim() !== "") ? el : null;
}

/** A field that wants words typed into it (a name, a part): the controller brings up a keyboard for it. */
export function wordsField(el: HTMLElement): HTMLInputElement | HTMLTextAreaElement | null {
  if (el instanceof HTMLTextAreaElement) return el.readOnly ? null : el;
  if (!(el instanceof HTMLInputElement) || el.readOnly) return null;
  return ["text", "search", "email", "url", ""].includes(el.type) && !numberField(el) ? el : null;
}

/** Set a field's value as if typed, so whatever watches it hears. */
function typeInto(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")?.set;
  if (set) set.call(input, value);
  else input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
}

const CODES: Record<string, string> = { arrowup: "ArrowUp", arrowdown: "ArrowDown", arrowleft: "ArrowLeft", arrowright: "ArrowRight", enter: "Enter", escape: "Escape" };

/**
 * A controller's keys (pad.ts: "padnext" and "padprev" to go between things, the arrows, Enter and
 * Escape) worked on the screen under `root`.
 */
export function padFocus(root: () => ParentNode | null) {
  /** The keyboard on the screen, while one's up. */
  let board: PadKeyboard | null = null;
  const go = (by: number) => {
    const at = root();
    if (!at) return;
    // A dialog open on the page (it may be put at the end of the page, outside the screen) is where the controller is.
    const all = focusables(openDialog(at) ?? openDialog(document.body) ?? at);
    if (!all.length) return;
    const now = deepActive();
    let i = now ? all.findIndex((el) => el === now || within(el, now) || within(now, el)) : -1;
    if (i < 0) i = by > 0 ? -1 : 0;
    const next = all[(i + by + all.length) % all.length]!;
    next.focus();
    next.scrollIntoView?.({ block: "nearest" });
  };
  /** The nearest thing to go to on the screen from `from`, that way, or null. */
  const toward = (from: HTMLElement, key: string) => {
    const at = root();
    if (!at) return null;
    const a = from.getBoundingClientRect();
    const ax = a.left + a.width / 2;
    const ay = a.top + a.height / 2;
    const [dx, dy] = key === "arrowup" ? [0, -1] : key === "arrowdown" ? [0, 1] : key === "arrowleft" ? [-1, 0] : [1, 0];
    let best: HTMLElement | null = null;
    let bestScore = Infinity;
    for (const el of focusables(openDialog(at) ?? openDialog(document.body) ?? at)) {
      if (el === from) continue;
      const b = el.getBoundingClientRect();
      const along = (b.left + b.width / 2 - ax) * dx! + (b.top + b.height / 2 - ay) * dy!;
      if (along <= 4) continue;
      const across = Math.abs((b.left + b.width / 2 - ax) * dy!) + Math.abs((b.top + b.height / 2 - ay) * dx!);
      // Straight ahead counts most: a thing a little to the side beats one far off in line.
      const score = along + across * 2.5;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    return best;
  };
  /** Where the controller starts on a page: the thing marked home, or the first thing there is. */
  const home = () => {
    const at = root();
    const marked = at && "querySelector" in at ? (at.querySelector("[data-pad-home]") as HTMLElement | null) : null;
    const first = marked ? (marked.matches(FOCUSABLE) && usable(marked) ? marked : focusables(marked)[0]) : null;
    if (first) {
      first.focus();
      first.scrollIntoView?.({ block: "nearest" });
    } else go(1);
  };
  const send = (key: string, down: boolean) => {
    if (board) {
      if (!down) return;
      // The shoulders finish with the field and go on, as they do from anything else.
      if (key === "padnext" || key === "padprev") {
        board.close();
        go(key === "padnext" ? 1 : -1);
        return;
      }
      board.key(key);
      return;
    }
    if (key === "padnext" || key === "padprev") {
      if (down) go(key === "padnext" ? 1 : -1);
      return;
    }
    const code = CODES[key];
    if (!code) return;
    const el = deepActive();
    // Nothing to work: the arrows (or A) go to where the controller starts.
    if (!el) {
      if (down && (key === "enter" || key.startsWith("arrow"))) home();
      return;
    }
    // A plain button or link, or a field for words with no list to it, uses no arrows of its own:
    // they go between things (a field's words come from the keyboard, on A).
    const plainField = !!wordsField(el) && el.getAttribute("role") !== "combobox" && !el.hasAttribute("aria-autocomplete") && !el.hasAttribute("list") && !(el instanceof HTMLTextAreaElement);
    if (key.startsWith("arrow") && (plainField || el.matches("button, a[href], summary")) && !el.closest('[role="tablist"], [role="radiogroup"], [role="listbox"], [role="menu"], [role="toolbar"], [role="grid"], [data-pad-arrows]')) {
      if (down) {
        const next = toward(el, key);
        if (next) {
          next.focus();
          next.scrollIntoView?.({ block: "nearest" });
        }
      }
      return;
    }
    if (down && key.startsWith("arrow")) {
      // A number field: up and down a whole one, left and right a cent (or one, for whole numbers).
      const field = numberField(el);
      if (field) {
        const was = Number(field.value.replace(/[^\d.-]/g, "")) || 0;
        const cents = field.inputMode === "decimal" || /\./.test(field.value) || field.step === "0.01";
        const by = key === "arrowup" ? 1 : key === "arrowdown" ? -1 : key === "arrowright" ? (cents ? 0.01 : 1) : cents ? -0.01 : -1;
        const next = Math.max(0, Math.round((was + by) * 100) / 100);
        typeInto(field, cents ? next.toFixed(2) : String(next));
        return;
      }
    }
    if (down && key === "enter" && el.matches(PRESSABLE)) {
      el.click();
      return;
    }
    // A field for words: A brings up the keyboard.
    const words = wordsField(el);
    if (down && key === "enter" && words) {
      board = padKeyboard(words, () => (board = null));
      return;
    }
    el.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { key: code, code, bubbles: true, composed: true, cancelable: true }));
  };
  return Object.assign(send, {
    /** Put the keyboard away, if it's up (the screen is going). */
    close: () => board?.close(),
    /** Whether the keyboard is up: something is being typed. */
    typing: () => board !== null,
  });
}

/** The keys on the keyboard, row by row. The last row's are words: shift, space, back, done. */
const ROWS = ["1234567890", "qwertyuiop", "asdfghjkl'", "zxcvbnm,.-"].map((row) => [...row]);
const LAST = ["shift", "space", "back", "done"] as const;
const LAST_SAYS: Record<(typeof LAST)[number], string> = { shift: "⇧ Aa", space: "Space", back: "⌫", done: "Done" };

export interface PadKeyboard {
  /** A controller's key, down: the arrows move, Enter presses the key picked out, Escape rubs out. */
  key(key: string): void;
  close(): void;
  /** Where the cursor is, and whether capitals are on (for tests). */
  readonly at: { row: number; col: number; caps: boolean };
}

/**
 * A keyboard on the screen for `field`, over the bottom of the page (or inside the dialog that's
 * open, so it isn't shut out of it): the d-pad moves round it, A types the key picked out, B rubs
 * out (or, with nothing left, puts it away), Done puts it away and sends the field's form if it's
 * in one. It draws itself, so it looks the same wherever it is.
 *
 * It's only for a controller: only a controller's A brings it up (padFocus), and the moment a real
 * keyboard is typed on, or the screen is touched or clicked anywhere but on it, it goes, and the
 * field is left to the keyboard or the finger (a phone brings up its own).
 */
export function padKeyboard(field: HTMLInputElement | HTMLTextAreaElement, closed: () => void): PadKeyboard {
  const at = { row: 1, col: 0, caps: false };
  const host = openDialog(document.body) ?? document.body;
  const box = document.createElement("div");
  box.className = "pad-keyboard";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "Keyboard");
  Object.assign(box.style, {
    position: "fixed",
    left: "50%",
    bottom: "12px",
    transform: "translateX(-50%)",
    width: "min(640px, calc(100vw - 16px))",
    zIndex: "2147483000",
    padding: "10px",
    borderRadius: "14px",
    background: "rgba(20, 18, 28, 0.97)",
    boxShadow: "0 8px 32px rgba(0, 0, 0, 0.6)",
    border: "1px solid rgba(255, 255, 255, 0.18)",
    color: "#f4f1ea",
    font: "600 16px system-ui, sans-serif",
    display: "grid",
    gap: "6px",
  } satisfies Partial<CSSStyleDeclaration>);
  const shown = document.createElement("div");
  Object.assign(shown.style, { padding: "6px 10px", borderRadius: "8px", background: "rgba(255, 255, 255, 0.08)", minHeight: "1.4em", whiteSpace: "pre", overflow: "hidden", textOverflow: "ellipsis" });
  const hint = document.createElement("div");
  hint.textContent = "A types · B rubs out · Done when finished";
  Object.assign(hint.style, { fontSize: "12px", opacity: "0.7", textAlign: "center", fontWeight: "400" });
  box.append(shown);
  const keys: HTMLButtonElement[][] = [];
  const rowsOf = [...ROWS.map((row) => row as string[]), [...LAST] as string[]];
  rowsOf.forEach((row, r) => {
    const line = document.createElement("div");
    Object.assign(line.style, { display: "grid", gridTemplateColumns: r === ROWS.length ? "1fr 3fr 1fr 1.4fr" : `repeat(${row.length}, 1fr)`, gap: "5px" });
    keys.push(
      row.map((k, c) => {
        const b = document.createElement("button");
        b.type = "button";
        b.tabIndex = -1;
        Object.assign(b.style, { padding: "10px 0", borderRadius: "8px", border: "1px solid rgba(255, 255, 255, 0.15)", background: "rgba(255, 255, 255, 0.07)", color: "inherit", font: "inherit", cursor: "pointer" });
        // A tap or click types it too, without taking the focus from the field.
        b.addEventListener("pointerdown", (e) => e.preventDefault());
        b.addEventListener("click", () => {
          at.row = r;
          at.col = c;
          press();
        });
        line.append(b);
        return b;
      }),
    );
    box.append(line);
  });
  box.append(hint);
  host.append(box);
  // A real keyboard, or a finger or mouse off the keyboard: they don't need it.
  const typed = (e: KeyboardEvent) => {
    if (e.isTrusted) close();
  };
  const touched = (e: PointerEvent) => {
    if (e.isTrusted && !e.composedPath().includes(box)) close();
  };
  addEventListener("keydown", typed, true);
  addEventListener("pointerdown", touched, true);

  const value = () => field.value;
  const write = (next: string) => {
    const most = field.maxLength > 0 ? field.maxLength : Infinity;
    typeInto(field, next.slice(0, most));
    draw();
  };
  const draw = () => {
    shown.textContent = value() || " ";
    keys.forEach((row, r) =>
      row.forEach((b, c) => {
        const k = rowsOf[r]![c]!;
        b.textContent = r === ROWS.length ? LAST_SAYS[k as (typeof LAST)[number]] : at.caps ? k.toUpperCase() : k;
        const here = r === at.row && c === at.col;
        b.style.background = here ? "#ffd84a" : k === "shift" && at.caps ? "rgba(255, 216, 74, 0.35)" : "rgba(255, 255, 255, 0.07)";
        b.style.color = here ? "#1a1200" : "inherit";
      }),
    );
  };
  const close = () => {
    if (!box.isConnected) return;
    removeEventListener("keydown", typed, true);
    removeEventListener("pointerdown", touched, true);
    box.remove();
    closed();
  };
  const press = () => {
    const k = rowsOf[at.row]![at.col]!;
    if (at.row < ROWS.length) {
      write(value() + (at.caps ? k.toUpperCase() : k));
      // Capitals for one letter, as a phone's shift is.
      if (at.caps) at.caps = false;
    } else if (k === "shift") at.caps = !at.caps;
    else if (k === "space") write(value() + " ");
    else if (k === "back") write(value().slice(0, -1));
    else {
      close();
      field.focus();
      field.form?.requestSubmit?.();
      return;
    }
    draw();
  };
  const move = (dr: number, dc: number) => {
    if (dr) {
      // Up and down keep to about the same place across the row.
      const from = rowsOf[at.row]!.length;
      at.row = (at.row + dr + rowsOf.length) % rowsOf.length;
      const to = rowsOf[at.row]!.length;
      at.col = Math.min(to - 1, Math.floor(((at.col + 0.5) * to) / from));
    } else at.col = (at.col + dc + rowsOf[at.row]!.length) % rowsOf[at.row]!.length;
    draw();
  };
  // A new name starts with a capital.
  if (!value()) at.caps = true;
  draw();
  return {
    at,
    close,
    key(key) {
      if (key === "arrowup") move(-1, 0);
      else if (key === "arrowdown") move(1, 0);
      else if (key === "arrowleft") move(0, -1);
      else if (key === "arrowright") move(0, 1);
      else if (key === "enter") press();
      else if (key === "escape") {
        if (value()) write(value().slice(0, -1));
        else close();
      }
    },
  };
}
