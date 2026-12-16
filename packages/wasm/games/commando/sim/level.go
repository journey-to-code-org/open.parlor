package sim

// groundTop is the row the ground starts on: rows below it are solid.
const groundTop = 14

// build lays out step 1's level, by hand: flat ground with a block to jump on, a pit, two walkways,
// and targets placed from the seed. Step 3 replaces this with levels made from pieces.
func (g *Game) build() {
	for x := 0; x < LevelW; x++ {
		for y := groundTop; y < LevelH; y++ {
			g.set(x, y, Solid)
		}
	}
	// A block two tiles high, to jump onto.
	g.fill(40, groundTop-2, 43, groundTop-1, Solid)
	// A walkway over the start, and a high one further on.
	g.fill(20, groundTop-4, 31, groundTop-4, Walkway)
	g.fill(80, groundTop-4, 95, groundTop-4, Walkway)
	g.fill(88, groundTop-7, 99, groundTop-7, Walkway)
	// A pit three tiles across.
	g.fill(60, groundTop, 62, LevelH-1, Empty)
	// A wall near the end, with a ledge before it.
	g.fill(150, groundTop-2, 151, groundTop-1, Solid)
	g.fill(146, groundTop-2, 147, groundTop-2, Walkway)
	// A pit five tiles across with a walkway over it.
	g.fill(180, groundTop, 184, LevelH-1, Empty)
	g.fill(178, groundTop-2, 186, groundTop-2, Walkway)

	// Targets: about one a screen, each a few tiles either way from where it would be, standing on
	// whatever is there.
	n := 0
	for x := int32(30); x < LevelW-8 && n < MaxThings; x += g.Between(14, 26) {
		top := g.surface(int(x))
		if top < 0 {
			continue
		}
		g.Things[n] = Thing{Kind: Target, X: (x*Tile + Tile/2) * Scale, Y: int32(top) * Tile * Scale, W: 14 * Scale, H: 30 * Scale, HP: 3}
		n++
	}
}

func (g *Game) set(x, y int, t uint8) { g.Tiles[y*LevelW+x] = t }

func (g *Game) fill(x0, y0, x1, y1 int, t uint8) {
	for y := y0; y <= y1; y++ {
		for x := x0; x <= x1; x++ {
			g.set(x, y, t)
		}
	}
}

// At is the tile at a tile's column and row; outside the level is empty, except that the sides
// are walls.
func (g *Game) At(x, y int) uint8 {
	if x < 0 || x >= LevelW {
		return Solid
	}
	if y < 0 || y >= LevelH {
		return Empty
	}
	return g.Tiles[y*LevelW+x]
}

// surface is the row of the highest tile in a column that can be stood on, or -1.
func (g *Game) surface(x int) int {
	for y := 0; y < LevelH; y++ {
		if g.At(x, y) != Empty {
			return y
		}
	}
	return -1
}

// tileOf is the tile a position in units is in. Positions are never negative.
func tileOf(u int32) int { return int(u / (Tile * Scale)) }
