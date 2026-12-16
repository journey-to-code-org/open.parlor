//go:build wasip1

// The game as a WebAssembly module: a WASI reactor (no main loop of its own) whose exports the page
// calls. The game is one value in the module's memory, as is what to draw, and the page reads both
// in place: the addresses never change, since Go doesn't move them.
//
// Built by scripts/build-go.mjs: GOOS=wasip1 GOARCH=wasm go build -buildmode=c-shared.
package main

import (
	"unsafe"

	"open.parlor/commando/sim"
)

var (
	game  sim.Game
	frame sim.Frame
	// shape is what the page checks it was written for: the numbers both sides must agree on.
	shape = [...]int32{
		sim.Version, sim.Scale, sim.Tile, sim.ScreenW, sim.ScreenH, sim.LevelW, sim.LevelH,
		sim.MaxPlayers, sim.MaxEvents, sim.MaxDraws, sim.DrawCols, sim.HCount,
		int32(unsafe.Sizeof(sim.Event{}) / 4), sim.HPlayer, sim.HPerPlayer, sim.Places,
	}
)

func address[T any](p *T) uint32 { return uint32(uintptr(unsafe.Pointer(p))) }

// start begins a game at a stage of its seed (1 is the first).
//
//go:wasmexport start
func start(seed uint32, players, stage int32) { game.ResetAt(seed, int(players), stage, false) }

// step plays one tic with each player's input byte, and gives what the game is doing then.
//
//go:wasmexport step
func step(a, b int32) int32 {
	game.Step([sim.MaxPlayers]uint8{uint8(a), uint8(b)})
	return game.Phase
}

// bot is a computer player's input byte for the next tic.
//
//go:wasmexport bot
func bot(player int32) int32 { return int32(game.Bot(player)) }

// draw works out what to draw; the page reads it at frame_at.
//
//go:wasmexport draw
func draw() { frame.Fill(&game) }

//go:wasmexport hash
func hash() uint32 { return game.Hash() }

//go:wasmexport shape_at
func shapeAt() uint32 { return address(&shape) }

//go:wasmexport shape_length
func shapeLength() int32 { return int32(len(shape)) }

//go:wasmexport frame_at
func frameAt() uint32 { return address(&frame) }

//go:wasmexport events_at
func eventsAt() uint32 { return address(&game.Ev) }

// event_count is how many of the events at events_at the last step made.
//
//go:wasmexport event_count
func eventCount() int32 { return game.Events }

//go:wasmexport tiles_at
func tilesAt() uint32 { return address(&game.Tiles) }

// game_at and game_size are the game's bytes: copying them out is saving, copying them back is
// loading.
//
//go:wasmexport game_at
func gameAt() uint32 { return address(&game) }

//go:wasmexport game_size
func gameSize() int32 { return int32(unsafe.Sizeof(game)) }

func main() {}
