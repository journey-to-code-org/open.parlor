// The parlor's own QR code: felt-green dots on the cream of a card, eyes like leaves with a red pip
// in each, and the parlor's spade in the middle. Every screen that shows a code draws it from here,
// so a code from the parlor looks like the parlor wherever it turns up (the lobby, a table's invite,
// moving to another device, the same-wifi join in both apps).
//
// @journey-to-code/symbology reads each design back before it gives it out. A link too long to
// carry the spade (the same-wifi codes are) is drawn without it, and if no design reads back the
// plain black-and-white code is drawn instead: a code that scans comes before one that looks good.
import type { Qr } from "@journey-to-code/symbology";
import { styledQr, type QrStyle } from "@journey-to-code/symbology/style";

/** The parlor's colours (styles.css): felt, its dark, the cream of a card, a heart's red. */
export const QR_COLORS = { felt: "#2b6a50", feltDark: "#143628", cream: "#fbf6ec", red: "#b3261e" } as const;

/** The spade from the parlor's icon, cream on a felt disc. */
export const PARLOR_SPADE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><circle cx="256" cy="256" r="256" fill="${QR_COLORS.feltDark}"/><path fill="${QR_COLORS.cream}" d="M256 112c-18 46-132 104-132 178 0 42 32 70 68 70 22 0 40-9 52-24-4 34-18 56-44 72h112c-26-16-40-38-44-72 12 15 30 24 52 24 36 0 68-28 68-70 0-74-114-132-132-178z"/></svg>`;

/** The parlor's look, without the spade. */
export const PARLOR_QR: QrStyle = {
  modules: { shape: "squircle", scale: 0.9 },
  eyes: { frame: "leaf", ball: "leaf" },
  colors: {
    foreground: { type: "linear", angle: 135, stops: [QR_COLORS.felt, QR_COLORS.feltDark] },
    eyeFrame: QR_COLORS.feltDark,
    eyeBall: QR_COLORS.red,
    background: QR_COLORS.cream,
  },
  margin: 4,
};

export interface ParlorQrOptions {
  /** What a screen reader says the code is. */
  title?: string;
  /** A line printed in a band under the code (up to 32 characters), e.g. "SCAN TO JOIN". */
  cta?: string;
  /** False to leave the spade out even where it would fit. */
  spade?: boolean;
}

export interface ParlorQr {
  svg: string;
  /** Which design read back: with the spade, without it, or the plain fallback. */
  look: "spade" | "felt" | "plain";
}

function plainSvg(qr: Qr, text: string, title: string): string {
  const code = qr.encode(text);
  const quiet = 4;
  const size = code.size + quiet * 2;
  let d = "";
  for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.modules[y * code.size + x] === 1) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  const safe = title.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">${safe ? `<title>${safe}</title>` : ""}<rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

const drawn = new Map<string, ParlorQr>();

/**
 * The parlor's QR code for `text`, as SVG markup, read back before it's given out. Designs are kept
 * by text and options, since a screen draws the same code each time it renders.
 */
export function parlorQr(qr: Qr, text: string, options: ParlorQrOptions = {}): ParlorQr {
  const { title = "", cta, spade = true } = options;
  const key = JSON.stringify([text, title, cta ?? "", spade]);
  const kept = drawn.get(key);
  if (kept) return kept;
  const frame = cta ? { text: cta.slice(0, 32), color: QR_COLORS.feltDark, textColor: QR_COLORS.cream } : null;
  const base: QrStyle = { ...PARLOR_QR, frame, title };
  const tries: [ParlorQr["look"], QrStyle][] = [];
  if (spade) tries.push(["spade", { ...base, logo: { svg: PARLOR_SPADE, size: 0.22, shape: "circle", padding: 0.5 }, maxVersion: 7 }]);
  // No spade: a long link (the same-wifi join) makes a dense code that one phone reads off another's
  // screen, so its modules fill their squares, at the lowest level that holds it.
  const dense: QrStyle = { ...base, logo: null, modules: { shape: "rounded", scale: 1 } };
  tries.push(["felt", { ...dense, level: "M" }], ["felt", dense]);
  let result: ParlorQr | null = null;
  for (const [look, style] of tries) {
    const { svg } = styledQr(qr, text, style);
    if (svg) {
      result = { svg, look };
      break;
    }
  }
  result ??= { svg: plainSvg(qr, text, title), look: "plain" };
  if (drawn.size > 64) drawn.clear();
  drawn.set(key, result);
  return result;
}
