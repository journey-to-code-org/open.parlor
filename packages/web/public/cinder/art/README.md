# Cinderkeep's art

Cinderkeep draws with stand-in art until its two art packs are put here. They are the ones the game's
Unity project used (the `metroidvania-tutorial` branch of `gamejamdev.js-2024`, where they are kept in
Git LFS). Copy the two folders from that project's `Assets` folder, keeping their names:

```
packages/web/public/cinder/art/Hero and Opponents/Sprites/Player/…   the hero
packages/web/public/cinder/art/Hero and Opponents/Sprites/Enemy1…5/  the five enemies
packages/web/public/cinder/art/PlatformerSet1/main_lev_build.png     the tile sheet the level is drawn from
packages/web/public/cinder/art/PlatformerSet1/0… background.png      the backdrops
packages/web/public/cinder/art/PlatformerSet1/Animated/…             torches, diamonds, lights
```

Only the `.png` files are read (the `.meta` files beside them are Unity's and can be left out). Nothing
else needs changing: the game looks for the tile sheet when it starts, and if it is there it uses every
picture it finds, and its own stand-in for any that is missing. `src/cinder/art.ts` lists which files
are used for what.

Before committing them: "Hero and Opponents" is by Szadzi art, and its licence allows using and
editing the art but not selling it. "PlatformerSet1" came with no licence file. This repository is
public, so check that each pack's terms allow its files to be published here.
