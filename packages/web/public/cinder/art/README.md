# Cinderkeep's art

The pictures Cinderkeep is drawn with, in the folders they had in the Unity project the game began
as (its `Assets` folder). Only the `.png` files are here; Unity's `.meta` files are not needed.

```
Hero and Opponents/Sprites/Player/…      the hero, a file a frame
Hero and Opponents/Sprites/Enemy1…5/     the five opponents
PlatformerSet1/main_lev_build.png        the tile sheet the stone is drawn from
PlatformerSet1/other_and_decorative.png  the sheet for walls, props, chains and spikes
PlatformerSet1/0… background.png         the backdrops
PlatformerSet1/Animated/…                torches, diamonds, lights
```

`src/cinder/art.ts` lists which files are used for what. If this folder is emptied the game still
runs, drawing stand-ins of its own, and it draws a stand-in for any single file that is missing.

"Hero and Opponents" is by Szadzi art; its licence (`Hero and Opponents/license.txt`) allows using
and editing the art, in personal and commercial work, but not selling it. "PlatformerSet1" came
with no licence file in the Unity project: check its terms where it was got.
