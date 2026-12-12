// A controller on a screen made of forms (Delbie's Counter): it goes from one thing on the screen
// to the next, and works the one it's on. The screen's components keep their parts in shadow roots,
// so the walk goes into those; a dialog that's open keeps the controller inside it.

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

/** Set a field's value as if typed, so whatever watches it hears. */
function typeInto(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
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
  return (key: string, down: boolean) => {
    if (key === "padnext" || key === "padprev") {
      if (down) go(key === "padnext" ? 1 : -1);
      return;
    }
    const code = CODES[key];
    if (!code) return;
    const el = deepActive();
    // Nothing to work: the arrows go between things, like the shoulders.
    if (!el) {
      if (down && (key === "arrowdown" || key === "arrowright")) go(1);
      if (down && (key === "arrowup" || key === "arrowleft")) go(-1);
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
    el.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { key: code, code, bubbles: true, composed: true, cancelable: true }));
  };
}
