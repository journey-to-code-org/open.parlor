// Tower of Ryan's shop, drawn: a small picture of each thing on its button (and the powers'), so the
// shop reads at a glance and takes less room on a phone than words alone. Plain SVG, in the thing's
// own colour, after the way each is drawn on the board.
import type { ReactElement } from "react";

const INK = "#0e131c";

/** The picture for a shop item (a tower's key, "ryan", or a power's "meteor" / "freeze"), or null if there is none. */
export function ShopIcon({ kind, colour }: { kind: string; colour: string }): ReactElement | null {
  const body = ICONS[kind];
  if (!body) return null;
  return (
    <svg className="arcade-icon" viewBox="-50 -50 100 100" width="28" height="28" aria-hidden="true" focusable="false">
      {body(colour)}
    </svg>
  );
}

const plinth = <polygon points="0,-44 38,-22 38,22 0,44 -38,22 -38,-22" fill="#2a3140" stroke={INK} strokeWidth="5" />;

const ICONS: Record<string, (c: string) => ReactElement> = {
  dart: (c) => (
    <>
      {plinth}
      <circle r="20" fill={c} stroke={INK} strokeWidth="5" />
      <rect x="0" y="-7" width="36" height="14" rx="4" fill="#44474f" stroke={INK} strokeWidth="4" />
    </>
  ),
  mortar: (c) => (
    <>
      {plinth}
      <circle r="22" fill={c} stroke={INK} strokeWidth="5" />
      <circle r="12" fill="#7a4a22" stroke={INK} strokeWidth="4" />
      <circle r="5" fill={INK} />
    </>
  ),
  frost: (c) => (
    <>
      {plinth}
      <polygon points="0,-34 14,0 0,34 -14,0" fill={c} stroke={INK} strokeWidth="4" />
      <polygon points="-30,-10 0,-4 30,-10 0,4" fill="#e8fbff" opacity="0.8" />
    </>
  ),
  tesla: (c) => (
    <>
      {plinth}
      <circle r="18" fill={c} stroke={INK} strokeWidth="5" />
      <polyline points="-6,-30 6,-14 -4,-4 8,14" fill="none" stroke="#fff6c4" strokeWidth="5" strokeLinecap="round" />
    </>
  ),
  sniper: (c) => (
    <>
      {plinth}
      <circle r="16" fill={c} stroke={INK} strokeWidth="5" />
      <rect x="-4" y="-5" width="46" height="10" rx="3" fill="#44474f" stroke={INK} strokeWidth="3" />
      <rect x="4" y="-16" width="16" height="8" rx="2" fill="#20242c" />
    </>
  ),
  ballista: (c) => (
    <>
      {plinth}
      <circle r="16" fill={c} stroke={INK} strokeWidth="5" />
      <path d="M8,-30 A34,34 0 0 1 8,30" fill="none" stroke="#5a3b1c" strokeWidth="7" />
      <polyline points="8,-30 -12,0 8,30" fill="none" stroke="#e8e2d0" strokeWidth="2" />
      <line x1="-14" y1="0" x2="38" y2="0" stroke="#cfd3da" strokeWidth="5" />
      <polygon points="44,0 34,-6 34,6" fill="#cfd3da" />
    </>
  ),
  wall: () => (
    <>
      <rect x="-40" y="-18" width="80" height="36" rx="4" fill="#8f8a7e" stroke={INK} strokeWidth="5" />
      <line x1="-40" y1="0" x2="40" y2="0" stroke={INK} strokeWidth="3" />
      <line x1="-14" y1="-18" x2="-14" y2="0" stroke={INK} strokeWidth="3" />
      <line x1="14" y1="-18" x2="14" y2="0" stroke={INK} strokeWidth="3" />
      <line x1="0" y1="0" x2="0" y2="18" stroke={INK} strokeWidth="3" />
    </>
  ),
  trap: () => (
    <>
      <rect x="-38" y="-30" width="76" height="60" rx="8" fill="#3d4049" stroke={INK} strokeWidth="5" />
      {[-24, -8, 8, 24].map((x) => (
        <polygon key={x} points={`${x - 7},10 ${x},-18 ${x + 7},10`} fill="#d5dae2" stroke={INK} strokeWidth="2" />
      ))}
    </>
  ),
  mine: () => (
    <>
      <path d="M-40,14 A40,34 0 0 1 40,14 Z" fill="#6b4f33" stroke={INK} strokeWidth="5" />
      <path d="M-16,14 A16,18 0 0 1 16,14 Z" fill="#1a1410" />
      <rect x="-26" y="16" width="52" height="20" rx="4" fill="#5b5f68" stroke={INK} strokeWidth="4" />
      {[-14, 0, 14].map((x) => (
        <circle key={x} cx={x} cy="16" r="7" fill="#ffd166" stroke={INK} strokeWidth="2" />
      ))}
    </>
  ),
  beacon: (c) => (
    <>
      <circle r="44" fill={c} opacity="0.18" />
      <rect x="-10" y="-4" width="20" height="42" fill="#8b8f99" stroke={INK} strokeWidth="4" />
      <polygon points="0,-40 14,-18 0,-6 -14,-18" fill={c} stroke={INK} strokeWidth="4" />
    </>
  ),
  bait: () => (
    <>
      <ellipse cy="22" rx="40" ry="12" fill="#e9edf2" stroke={INK} strokeWidth="4" />
      <polygon points="-32,18 32,18 32,-14 -32,2" fill="#ffd166" stroke={INK} strokeWidth="4" />
      <circle cx="-8" cy="4" r="5" fill="#e0a93a" />
      <circle cx="14" cy="-2" r="4" fill="#e0a93a" />
    </>
  ),
  ryan: () => (
    <>
      <circle cy="16" r="24" fill="#f2c14e" stroke={INK} strokeWidth="5" />
      <circle cy="-14" r="14" fill="#f0d9b5" stroke={INK} strokeWidth="4" />
      <polygon points="-14,-24 -8,-38 0,-28 8,-38 14,-24" fill="#ffd166" stroke={INK} strokeWidth="3" />
    </>
  ),
  meteor: () => (
    <>
      <line x1="10" y1="-10" x2="44" y2="-44" stroke="#ffb86b" strokeWidth="14" strokeLinecap="round" opacity="0.7" />
      <circle r="20" fill="#5b4636" stroke="#1a120c" strokeWidth="5" />
      <circle cx="-6" cy="6" r="6" fill="#ffb86b" />
    </>
  ),
  freeze: () => (
    <>
      {[0, 60, 120].map((a) => (
        <line key={a} x1="0" y1="-38" x2="0" y2="38" stroke="#bff6ff" strokeWidth="7" strokeLinecap="round" transform={`rotate(${a})`} />
      ))}
      <circle r="8" fill="#7df9ff" />
    </>
  ),
};
