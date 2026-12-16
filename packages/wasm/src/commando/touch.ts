// Controls for a touchscreen, laid over the page: a stick under the left thumb that starts wherever
// the thumb lands, and FIRE, JUMP and DASH under the right. They give the same input byte the keys
// and a pad do, so the game doesn't know the difference.
//
// The right thumb's buttons are found by where the thumb is, not which one it landed on: a thumb
// laid across FIRE and JUMP holds both, and one sliding from FIRE to JUMP changes over without
// lifting.
import { INPUT } from "./sim.ts";

export interface Touch {
  /** What is held now, as an input byte. */
  bits(): number;
  /** Puts the controls on the screen. Nothing shows until a finger has touched the page. */
  show(): void;
  shown(): boolean;
}

/** How far the knob travels from the middle of the stick, and how far the thumb moves before it counts. */
const REACH = 40;
const DEAD = 9;
/** A button is held from a little outside its edge, so two side by side can be held with one thumb. */
const GENEROUS = 1.35;
/** The sine of 22.5°: the stick reads as eight directions. */
const EIGHTH = 0.3827;

export function touchControls(host: HTMLElement, on: { pause(): void; mute(): void; quit(): void }): Touch {
  const layer = document.createElement("div");
  layer.className = "touch";
  layer.hidden = true;
  layer.innerHTML = `
    <div class="zone left"><div class="base"><div class="knob"></div></div></div>
    <div class="zone right">
      <div class="btn dash" data-bit="${INPUT.SPECIAL}">DASH</div>
      <div class="btn fire" data-bit="${INPUT.FIRE}">FIRE</div>
      <div class="btn jump" data-bit="${INPUT.JUMP}">JUMP</div>
    </div>
    <div class="bar">
      <button type="button" data-do="quit" aria-label="Back to the title">✕</button>
      <button type="button" data-do="pause" aria-label="Pause">II</button>
      <button type="button" data-do="mute" aria-label="Sound on or off">♪</button>
    </div>`;
  host.append(layer);
  const left = layer.querySelector<HTMLElement>(".left")!;
  const right = layer.querySelector<HTMLElement>(".right")!;
  const base = layer.querySelector<HTMLElement>(".base")!;
  const knob = layer.querySelector<HTMLElement>(".knob")!;
  const buttons = [...layer.querySelectorAll<HTMLElement>(".btn")].map((el) => ({ el, bit: Number(el.dataset.bit) }));

  // ---- the stick ----
  let stick = 0;
  let thumb = -1;
  let ox = 0;
  let oy = 0;
  function lean(x: number, y: number) {
    let dx = x - ox;
    let dy = y - oy;
    const far = Math.hypot(dx, dy);
    // A thumb that travels past the edge drags the stick along, so coming back is never a long way.
    if (far > REACH * 1.5) {
      ox += (dx / far) * (far - REACH * 1.5);
      oy += (dy / far) * (far - REACH * 1.5);
      settle();
      dx = x - ox;
      dy = y - oy;
    }
    const pull = Math.min(far, REACH) / (far || 1);
    knob.style.transform = `translate(${dx * pull}px, ${dy * pull}px)`;
    stick = 0;
    if (far < DEAD) return;
    const cos = dx / far;
    const sin = dy / far;
    if (cos > EIGHTH) stick |= INPUT.RIGHT;
    if (cos < -EIGHTH) stick |= INPUT.LEFT;
    if (sin > EIGHTH) stick |= INPUT.DOWN;
    if (sin < -EIGHTH) stick |= INPUT.UP;
  }
  /** Puts the stick's ring where the thumb landed. */
  function settle() {
    const box = left.getBoundingClientRect();
    base.style.left = `${ox - box.left - base.offsetWidth / 2}px`;
    base.style.top = `${oy - box.top - base.offsetHeight / 2}px`;
    base.style.bottom = "auto";
  }
  function letGo() {
    thumb = -1;
    stick = 0;
    knob.style.transform = "";
    base.style.left = base.style.top = base.style.bottom = "";
    base.classList.remove("held");
  }
  left.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (thumb !== -1) return;
    thumb = e.pointerId;
    left.setPointerCapture(e.pointerId);
    ox = e.clientX;
    oy = e.clientY;
    settle();
    base.classList.add("held");
    lean(e.clientX, e.clientY);
  });
  left.addEventListener("pointermove", (e) => {
    if (e.pointerId === thumb) lean(e.clientX, e.clientY);
  });
  for (const end of ["pointerup", "pointercancel", "lostpointercapture"] as const)
    left.addEventListener(end, (e) => {
      if (e.pointerId === thumb) letGo();
    });

  // ---- the buttons ----
  const fingers = new Map<number, number>();
  let pressed = 0;
  function under(x: number, y: number): number {
    let bits = 0;
    for (const { el, bit } of buttons) {
      const box = el.getBoundingClientRect();
      if (Math.hypot(x - (box.left + box.width / 2), y - (box.top + box.height / 2)) < (box.width / 2) * GENEROUS) bits |= bit;
    }
    return bits;
  }
  function gather() {
    pressed = 0;
    for (const bits of fingers.values()) pressed |= bits;
    for (const { el, bit } of buttons) el.classList.toggle("held", (pressed & bit) !== 0);
  }
  right.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    right.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, under(e.clientX, e.clientY));
    gather();
  });
  right.addEventListener("pointermove", (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, under(e.clientX, e.clientY));
    gather();
  });
  for (const end of ["pointerup", "pointercancel", "lostpointercapture"] as const)
    right.addEventListener(end, (e) => {
      if (fingers.delete(e.pointerId)) gather();
    });

  // ---- pause, sound, and out ----
  layer.querySelector(".bar")!.addEventListener("click", (e) => {
    const what = (e.target as HTMLElement).closest<HTMLElement>("[data-do]")?.dataset.do as keyof typeof on | undefined;
    if (what) on[what]();
  });

  // A long press mustn't open a menu or select anything, and leaving the page lets everything go.
  layer.addEventListener("contextmenu", (e) => e.preventDefault());
  const drop = () => {
    letGo();
    fingers.clear();
    gather();
  };
  addEventListener("blur", drop);
  document.addEventListener("visibilitychange", drop);

  return {
    bits: () => (layer.hidden ? 0 : stick | pressed),
    show: () => (layer.hidden = false),
    shown: () => !layer.hidden,
  };
}
