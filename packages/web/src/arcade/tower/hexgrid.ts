// The ground of a game that builds on a grid, as the screens need it: where a cell's middle is,
// which cell a spot of the field is in, a cell's outline, and the cells a tower's reach covers.
// Tower of Ryan's field is hexagons (`build.shape === "hex"`, from @journey-to-code/games 0.1.49):
// pointy-topped, in rows, every odd row set half a hex right, and reach counted in hexes. An older
// games package sends squares, with reach in field units; both are handled, so the screens build
// and draw against either.
import type { ArcadeView } from "@journey-to-code/games";

type Build = NonNullable<ArcadeView["build"]>;
/** What 0.1.49 adds to the build view. Read through here so older packages type-check too. */
type HexBuild = Build & {
  shape?: "square" | "hex";
  hex?: { left: number; top: number; rowStep: number; radius: number };
  roads?: [number, number][][];
  entries?: number[];
  exit?: number;
};

export interface Grid {
  hex: boolean;
  cols: number;
  rows: number;
  /** How big a cell is: a hex's radius (middle to corner), or half a square's side. */
  radius: number;
  centre(cell: number): [number, number];
  /** The cell a spot of the field is in, or -1 off the board. */
  cellAt(x: number, y: number): number;
  /** The corners of a cell, clockwise from the top (a hex) or the top-left (a square), pulled in by `inset`. */
  corners(cell: number, inset?: number): [number, number][];
  /** The cell across each side of a cell, in the order of `corners`' sides (side i runs from corner i to i + 1); -1 off the board. */
  across(cell: number): number[];
  /** The cells a reach of `range` from `cell` covers (hexes: that many steps; squares: middles within that many field units). */
  reach(cell: number, range: number): number[];
  /** Every road, as points to draw (straight runs straightened); the ways in and the gate (-1 when the game doesn't say). */
  roads: [number, number][][];
  /** Where to draw a walker at (x, y) across the field, so it walks the road as drawn (x unchanged off a straightened run). */
  drawX(x: number, y: number): number;
  entries: number[];
  exit: number;
}

/** Hex steps between two cells of a pointy-topped "odd-r" grid. */
export function hexSteps(a: number, b: number, cols: number): number {
  const axial = (cell: number) => {
    const col = cell % cols;
    const row = Math.floor(cell / cols);
    return [col - (row - (row & 1)) / 2, row] as const;
  };
  const [aq, ar] = axial(a);
  const [bq, br] = axial(b);
  const dq = aq - bq;
  const dr = ar - br;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

export function gridOf(build: Build): Grid {
  const b = build as HexBuild;
  const { cols, rows } = build;
  const all = Array.from({ length: cols * rows }, (_, c) => c);
  const roads = b.roads?.length ? b.roads : [build.road];
  if (b.shape === "hex" && b.hex) {
    const { left, top, rowStep, radius } = b.hex;
    const width = build.cell;
    const centre = (cell: number): [number, number] => {
      const col = cell % cols;
      const row = Math.floor(cell / cols);
      return [left + width * col + (row & 1 ? width / 2 : 0), top + rowStep * row];
    };
    const cellAt = (x: number, y: number) => {
      const guess = Math.round((y - top) / rowStep);
      let best = -1;
      let bestD = Infinity;
      for (let row = guess - 1; row <= guess + 1; row++) {
        if (row < 0 || row >= rows) continue;
        const near = Math.round((x - left - (row & 1 ? width / 2 : 0)) / width);
        for (let col = near - 1; col <= near + 1; col++) {
          if (col < 0 || col >= cols) continue;
          const [cx, cy] = centre(row * cols + col);
          const d = (cx - x) ** 2 + (cy - y) ** 2;
          if (d < bestD) {
            bestD = d;
            best = row * cols + col;
          }
        }
      }
      // Only inside the hex (near enough: its inner circle and a little).
      return bestD <= (radius * 1.02) ** 2 ? best : -1;
    };
    // Pointy-topped: corners at -90°, -30°, 30°, 90°, 150°, 210° (top, then clockwise).
    const ANGLES = [-90, -30, 30, 90, 150, 210].map((d) => (d * Math.PI) / 180);
    const corners = (cell: number, inset = 0): [number, number][] => {
      const [cx, cy] = centre(cell);
      const r = radius - inset;
      return ANGLES.map((a) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    };
    // Side i (corner i to i + 1) faces -60°, 0°, 60°, 120°, 180°, 240°.
    const FACING = [-60, 0, 60, 120, 180, 240].map((d) => (d * Math.PI) / 180);
    const across = (cell: number) => {
      const [cx, cy] = centre(cell);
      return FACING.map((a) => {
        const x = cx + Math.cos(a) * width;
        const y = cy + Math.sin(a) * width;
        const n = cellAt(x, y);
        return n === cell ? -1 : n;
      });
    };
    const straight = straightening(roads, cellAt, cols, width);
    const roadShift = straight.shift;
    return {
      hex: true,
      cols,
      rows,
      radius,
      centre,
      cellAt,
      corners,
      across,
      reach: (cell, range) => all.filter((c) => hexSteps(cell, c, cols) <= range),
      roads: straight.roads,
      drawX: (x, y) => {
        // Between the two rows it is between, blend the two hexes' shifts.
        const r0 = Math.floor((y - top) / rowStep);
        const t = (y - top - r0 * rowStep) / rowStep;
        const at = (row: number) => {
          if (row < 0 || row >= rows) return 0;
          const near = Math.round((x - left - (row & 1 ? width / 2 : 0)) / width);
          const col = Math.min(cols - 1, Math.max(0, near));
          return roadShift(row * cols + col);
        };
        return x + at(r0) * (1 - t) + at(r0 + 1) * t;
      },
      entries: b.entries ?? [],
      exit: b.exit ?? -1,
    };
  }
  // Squares.
  const side = build.cell;
  const centre = (cell: number): [number, number] => [((cell % cols) + 0.5) * side, (Math.floor(cell / cols) + 0.5) * side];
  return {
    hex: false,
    cols,
    rows,
    radius: side / 2,
    centre,
    cellAt: (x, y) => {
      const col = Math.floor(x / side);
      const row = Math.floor(y / side);
      return col >= 0 && col < cols && row >= 0 && row < rows ? row * cols + col : -1;
    },
    corners: (cell, inset = 0) => {
      const x = (cell % cols) * side + inset;
      const y = Math.floor(cell / cols) * side + inset;
      const s = side - inset * 2;
      return [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
    },
    across: (cell) => {
      const col = cell % cols;
      const row = Math.floor(cell / cols);
      return [row > 0 ? cell - cols : -1, col < cols - 1 ? cell + 1 : -1, row < rows - 1 ? cell + cols : -1, col > 0 ? cell - 1 : -1];
    },
    reach: (cell, range) => {
      const [x, y] = centre(cell);
      return all.filter((c) => {
        const [cx, cy] = centre(c);
        return (cx - x) ** 2 + (cy - y) ** 2 <= range * range;
      });
    },
    roads,
    drawX: (x) => x,
    entries: b.entries ?? [],
    exit: b.exit ?? -1,
  };
}

/**
 * Roads to draw. Pointy-topped hexes have no straight up-and-down: a road going straight down
 * steps half a hex right, then half a hex left, row after row, and drawn through every middle it
 * wobbles. A hex in the middle of such a run (road in the same column above and below, none beside
 * it) is drawn on the line between the two columns instead, a quarter of a hex from its middle.
 * It is worked out per hex, so every road through a hex agrees on it and junctions still meet.
 */
function straightening(roads: [number, number][][], cellAt: (x: number, y: number) => number, cols: number, width: number): { roads: [number, number][][]; shift: (cell: number) => number } {
  const road = new Set<number>();
  for (const r of roads) for (const [x, y] of r) {
    const c = cellAt(x, y);
    if (c >= 0) road.add(c);
  }
  const shift = (cell: number) => {
    const col = cell % cols;
    const row = Math.floor(cell / cols);
    const up = cell - cols;
    const down = cell + cols;
    const beside = (col > 0 && road.has(cell - 1)) || (col < cols - 1 && road.has(cell + 1));
    if (row === 0 || !road.has(cell) || !road.has(up) || !road.has(down) || beside) return 0;
    // Odd rows sit half a hex right of even ones: meet in the middle.
    return row & 1 ? -width / 4 : width / 4;
  };
  return {
    shift,
    roads: roads.map((r) =>
      r.map(([x, y]) => {
        const c = cellAt(x, y);
        return c >= 0 ? ([x + shift(c), y] as [number, number]) : ([x, y] as [number, number]);
      }),
    ),
  };
}

/**
 * Tower of Ryan's walkers step from hex middle to hex middle, which on a road going straight down
 * is half a hex right, half a hex left; the road is drawn straight down the middle of that, so the
 * walkers are drawn along it too. Only where they are drawn: the game's own numbers are untouched.
 */
export function onRoad(view: ArcadeView): ArcadeView {
  if (!view.build || view.game !== "bulwark") return view;
  const grid = gridOf(view.build);
  if (!grid.hex) return view;
  return { ...view, things: view.things.map((t) => (t.kind.startsWith("creep:") && t.kind !== "creep:flyer" ? { ...t, x: grid.drawX(t.x, t.y) } : t)) };
}

/** Trace a cell's outline as a path (for fill or stroke). */
export function tracePath(g: CanvasRenderingContext2D, points: readonly (readonly [number, number])[]) {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}

/**
 * The edge of an area of cells, as line segments: every side of a cell in the area whose
 * neighbour across it is not. For drawing a reach as the hexes it covers.
 */
export function outlineOf(grid: Grid, cells: readonly number[]): [number, number, number, number][] {
  const inside = new Set(cells);
  const out: [number, number, number, number][] = [];
  for (const cell of cells) {
    const pts = grid.corners(cell);
    grid.across(cell).forEach((n, i) => {
      if (n >= 0 && inside.has(n)) return;
      const [ax, ay] = pts[i]!;
      const [bx, by] = pts[(i + 1) % pts.length]!;
      out.push([ax, ay, bx, by]);
    });
  }
  return out;
}
