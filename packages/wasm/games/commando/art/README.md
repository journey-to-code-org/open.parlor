# Parlor Commando's art

`source/` holds the twenty pictures Mikey sent on 16 December 2026, made with Gemini for this game:
the two players (Zu and Bra), the enemies, the boss, the vehicles, the shots and effects, five
places with a tile set each, a mock-up of the first stage and the title screen. They are kept as
they came, as the starting point for everything cut from them.

`cut.py` makes `out/` from them: the sprites cut off their grey, brought down to the game's own
pixels with a small palette, anchored at the feet and packed into `out/atlas.png` with
`out/atlas.json`; a few tiles; and each place's backdrop at the play field's size. Run it by hand
after changing either (numpy, Pillow and OpenCV):

    python3 games/commando/art/cut.py

What is cut so far: Zu and Bra (every frame), the patrol grunt (standing in for the targets), a
plasma shot and a muzzle flash, three refinery tiles, and the refinery backdrop. The rest of the
sheets wait for the steps that use them (see `claude/run-and-gun-go.md` in the Open Parlor project).

Neither player has frames for being hit, dying, aiming straight up or down, lying flat, climbing or
swimming: `src/commando/sprites.ts` says which frame stands in for each.
