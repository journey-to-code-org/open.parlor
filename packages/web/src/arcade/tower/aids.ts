// Tower of Ryan's shape cues, for players who can't tell its colours apart: each creep's kind as a
// letter over it, and an elite's gift as a symbol beside its name. Kept on this device.
const KEY = "arcade.towerAids";

export const towerAids = (): boolean => {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
export function setTowerAids(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* nothing to keep it in */
  }
}

/** Each kind's letter. */
export const KIND_MARKS: Record<string, string> = {
  grunt: "G", runner: "R", swarm: "S", brute: "B", flyer: "F", boss: "★", saboteur: "D", healer: "H", bridger: "P", gremlin: "$", splitter: "X", splitling: "x", mum: "M",
};
/** Each elite gift's symbol. */
export const GIFT_MARKS: Record<string, string> = { Shielded: "◈", Armoured: "▣", Swift: "➤", Regenerating: "✚" };

/** A creep's cue: its letter, and its gift's symbol if it has one. */
export const cueOf = (kind: string, gift?: string) => `${KIND_MARKS[kind] ?? "?"}${gift && GIFT_MARKS[gift] ? GIFT_MARKS[gift] : ""}`;

/** Draw a cue in a dark pill: in field units at (x, y) on a flat field, or wherever `size` says on an overlay. */
export function paintCue(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, size: number) {
  ctx.save();
  ctx.font = `900 ${size}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const w = ctx.measureText(text).width + size * 0.6;
  ctx.fillStyle = "rgba(0,0,0,0.75)";
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - size * 0.62, w, size * 1.24, size * 0.4);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, x, y + size * 0.04);
  ctx.restore();
}
