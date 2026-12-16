"""Cuts Parlor Commando's sprites, tiles and backdrops out of the pictures in source/, into out/.

The pictures (source/, sent by Mikey on 16 December 2026, made with Gemini) are pictures of pixel
art, not sprite sheets: JPEGs on flat grey, not on any pixel grid, with frames of different sizes
and spacing. This makes them into what the page can draw:

  - The grey round each sprite is cut away: everything like the background colour that joins up
    with the edge of the picture. (Grey inside a sprite stays.)
  - Each sprite is found as a piece of what is left, and the pieces are put in rows, left to right.
    A sheet must have the number of frames in each row that SHEETS says, or this stops and says so.
  - Each frame is brought down to the game's own pixels (a set height for the sheet), its edge made
    hard, and its colours cut to a small palette, so that it is pixel art at the game's size.
  - Each frame gets an anchor: where its feet are, the middle of the bottom of the legs, so that
    frames of different widths stand in the same place.
  - Tiles are cut from set boxes and made exactly the tile's size.
  - The backdrops are made the play field's size (480 by 270).

Out: out/atlas.png (every frame and tile), out/atlas.json (where each is, its anchor, and the
animations as lists of frames), and out/<place>.png for each backdrop and the title.

Run by hand when the pictures or this change (it needs numpy, Pillow and OpenCV):

    python3 games/commando/art/cut.py
"""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

here = Path(__file__).parent
source = here / "source"
out = here / "out"

TILE = 16
SCREEN = (480, 270)

# The sheets of characters. A sheet's sprites are found and put in rows; each row here is (name, how
# many frames it must have, how tall its median frame comes out in the game's pixels). A row with no
# name is left alone; a height of 0 means the scale of the row before. "find" says how to find the
# sprites (see pieces).
SHEETS = [
    dict(file="zu.jpg", rows=[("zu.idle", 6, 42), ("zu.run", 8, 0), ("zu.air", 6, 0), ("zu.shoot", 8, 0)]),
    dict(file="bra.jpg", rows=[("bra.idle", 4, 44), ("bra.run", 6, 0), ("bra.air", 5, 0), ("bra.shoot", 6, 0)]),
    # Grunt: three standing, three walking, two firing, hit, three falling. Drone: four flying, two
    # firing, hit, two blowing up. Hound: four running, two leaping, hit, two wrecked.
    dict(file="enemies-machines.jpg", rows=[("grunt", 12, 40), ("drone", 9, 22), (None, 9, 0), (None, 11, 0), ("hound", 9, 15)]),
    # The boss: standing, striding, firing, hurt; then (third row) four frames of blowing apart.
    dict(file="boss-mech.jpg", find=dict(least_area=9000, least_height=100, join=9), gap=100, rows=[("boss", 4, 76), (None, None, 0), ("boss.die", 4, 0)]),
]

# Single pictures: the piece of a sheet that a point is on, at a scale. Anchored at their middles,
# or (feet=True) at the middle of their bottoms.
FX, RT = "shots-effects-hud.jpg", "refinery-tiles.jpg"
PIECES = {
    # What the players fire: pistol, Small, Medium, Large, Freaking huge.
    "shot.0": (FX, (357, 247), 0.26), "shot.1": (FX, (100, 251), 0.2), "shot.2": (FX, (468, 264), 0.3),
    "shot.3": (FX, (626, 250), 0.24), "shot.4": (FX, (774, 251), 0.3),
    # What comes back: a bullet, a bomb, fire.
    "foeshot.0": (FX, (233, 254), 0.2), "foeshot.1": (FX, (916, 260), 0.28), "foeshot.2": (FX, (220, 129), 0.22),
    "flash.0": (FX, (108, 129), 0.22), "flash.1": (FX, (348, 129), 0.22),
    "spark.0": (FX, (103, 460), 0.26), "spark.1": (FX, (198, 459), 0.22), "spark.2": (FX, (305, 460), 0.22),
    "boom.0": (FX, (103, 614), 0.34), "boom.1": (FX, (193, 615), 0.34), "boom.2": (FX, (293, 614), 0.34), "boom.3": (FX, (398, 595), 0.34),
    "bigboom.0": (FX, (545, 612), 0.48), "bigboom.1": (FX, (669, 612), 0.48), "bigboom.2": (FX, (790, 612), 0.48), "bigboom.3": (FX, (912, 611), 0.48),
    # The bar along the top.
    "face.0": (FX, (183, 763), 0.3), "face.1": (FX, (281, 764), 0.3),
    "heart.1": (FX, (447, 741), 0.3), "heart.0": (FX, (527, 741), 0.3),
    # What a capsule drops: Small, Medium, Large, Freaking huge, and (from the tile sheet) health.
    "pickup.1": (FX, (800, 762), 0.27), "pickup.2": (FX, (905, 763), 0.27), "pickup.3": (FX, (853, 763), 0.27), "pickup.4": (FX, (958, 762), 0.27),
    "pickup.5": (RT, (815, 699), 0.3),
    # The capsules, a colour for each thing they can hold.
    "capsule.1": (RT, (67, 629), 0.38), "capsule.2": (RT, (134, 629), 0.38), "capsule.3": (RT, (199, 628), 0.38),
    "capsule.4": (RT, (265, 628), 0.38), "capsule.5": (RT, (330, 629), 0.38),
    # The turret, and things that stand about the refinery.
    "turret": (RT, (1077, 430), 0.3, True),
    "prop.0": (RT, (74, 427), 0.27, True), "prop.1": (RT, (166, 427), 0.27, True), "prop.2": (RT, (538, 427), 0.27, True),
    "prop.3": (RT, (612, 427), 0.27, True), "prop.4": (RT, (686, 427), 0.27, True), "prop.5": (RT, (810, 530), 0.27, True),
    "prop.6": (RT, (1017, 528), 0.27, True), "prop.7": (RT, (439, 427), 0.27, True),
    "tower": (RT, (715, 132), 0.19, True),
}

# Tiles, from boxes on the tile sheet (x, y, w, h in the picture), made (w, h) in the game's pixels.
TILES = {
    "tile.fill": dict(file=RT, box=(311, 39, 72, 72), size=(TILE, TILE)),
    "tile.cap": dict(file=RT, box=(403, 145, 72, 36), size=(TILE, 8)),
    "tile.deck.0": dict(file=RT, box=(769, 249, 82, 28), size=(TILE, 6)),
    "tile.deck.1": dict(file=RT, box=(851, 249, 82, 28), size=(TILE, 6)),
}

BACKDROPS = {"refinery": "refinery.jpg", "lab": "lab.jpg", "warehouse": "warehouse.jpg", "valley": "valley.jpg", "dam": "dam.jpg", "title": "title.jpg"}


def load(name):
    return np.array(Image.open(source / name).convert("RGB"))


def cut_out(rgb, threshold=26):
    """The sprite pixels of a sheet: everything but the background that reaches the picture's edge."""
    h, w = rgb.shape[:2]
    border = np.concatenate([rgb[:6].reshape(-1, 3), rgb[-6:].reshape(-1, 3), rgb[:, :6].reshape(-1, 3), rgb[:, -6:].reshape(-1, 3)])
    background = np.median(border, axis=0).astype(np.int16)
    near = (np.abs(rgb.astype(np.int16) - background).max(axis=2) <= threshold).astype(np.uint8)
    # The background is what is near its colour and joined to the edge.
    count, labels = cv2.connectedComponents(near, connectivity=4)
    edge = [l for l in np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]])) if l != 0]
    sprite = ~((near == 1) & np.isin(labels, edge))
    sprite = cv2.morphologyEx(sprite.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    # The JPEG's grey halo round each sprite: a pixel off its edge.
    return cv2.erode(sprite, np.ones((3, 3), np.uint8)).astype(bool)


def pieces(alpha, region=None, least_area=600, least_height=30, join=5):  # noqa: default finds whole characters
    """The sprites of a sheet as boxes, each with its own mask. Bits closer than `join` are one piece
    (a muzzle flash off the end of a gun); specks and lines of text are dropped."""
    if region:
        x0, y0, x1, y1 = region
        cropped = np.zeros_like(alpha)
        cropped[y0:y1, x0:x1] = alpha[y0:y1, x0:x1]
        alpha = cropped
    grouped = cv2.dilate(alpha.astype(np.uint8), np.ones((join, join), np.uint8))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(grouped)
    found = []
    for i in range(1, count):
        x, y, w, h, _ = stats[i]
        mask = (labels[y : y + h, x : x + w] == i) & alpha[y : y + h, x : x + w]
        if mask.sum() < least_area or h < least_height:
            continue
        ys, xs = np.nonzero(mask)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        found.append(dict(x=x + x0, y=y + y0, w=x1 - x0, h=y1 - y0, mask=mask[y0:y1, x0:x1]))
    return found


def in_rows(found, gap=60):
    """Pieces put in rows by where their middles are, each row left to right."""
    found = sorted(found, key=lambda p: p["y"] + p["h"] / 2)
    rows, last = [], None
    for p in found:
        middle = p["y"] + p["h"] / 2
        if last is None or middle - last > gap:
            rows.append([])
        rows[-1].append(p)
        last = middle
    return [sorted(row, key=lambda p: p["x"]) for row in rows]


def shrink(rgb, mask, scale):
    """A piece brought down to the game's pixels: colours averaged over what was sprite, and a hard
    edge where at least half of a pixel was."""
    h, w = mask.shape
    size = (max(1, round(w * scale)), max(1, round(h * scale)))
    a = mask.astype(np.float32)
    premultiplied = rgb.astype(np.float32) * a[..., None]
    small = cv2.resize(premultiplied, size, interpolation=cv2.INTER_AREA)
    small_a = cv2.resize(a, size, interpolation=cv2.INTER_AREA)
    colour = small / np.maximum(small_a, 1e-6)[..., None]
    return np.clip(colour, 0, 255).astype(np.uint8), small_a >= 0.5


def quantise(frames, colours):
    """The frames' colours cut to a palette of `colours`, shared by all of them."""
    opaque = np.concatenate([rgb[a] for rgb, a in frames]).astype(np.float32)
    k = min(colours, len(opaque))
    criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 40, 0.5)
    cv2.setRNGSeed(1)
    _, _, centres = cv2.kmeans(opaque, k, None, criteria, 3, cv2.KMEANS_PP_CENTERS)
    centres = centres.astype(np.float32)
    done = []
    for rgb, a in frames:
        flat = rgb.reshape(-1, 3).astype(np.float32)
        nearest = np.argmin(((flat[:, None, :] - centres[None]) ** 2).sum(axis=2), axis=1)
        done.append((centres[nearest].reshape(rgb.shape).astype(np.uint8), a))
    return done


def anchor(a):
    """Where a frame stands: the middle of what is in its bottom fifth, and its bottom."""
    h = a.shape[0]
    ys, xs = np.nonzero(a[h - max(2, h // 5) :])
    return (int(np.median(xs)) if len(xs) else a.shape[1] // 2), h


def rgba(rgb, a):
    return np.dstack([rgb, (a * 255).astype(np.uint8)])


def pack(images, width=512):
    """Shelves, tallest first, a pixel apart. Gives the sheet and where each image went."""
    order = sorted(images, key=lambda name: -images[name].shape[0])
    places, x, y, shelf = {}, 1, 1, 0
    for name in order:
        h, w = images[name].shape[:2]
        if x + w + 1 > width:
            x, y, shelf = 1, y + shelf + 1, 0
        places[name] = (x, y)
        x += w + 1
        shelf = max(shelf, h)
    sheet = np.zeros((y + shelf + 1, width, 4), np.uint8)
    for name, (x, y) in places.items():
        h, w = images[name].shape[:2]
        sheet[y : y + h, x : x + w] = images[name]
    return sheet, places


def main():
    out.mkdir(exist_ok=True)
    images, anchors, anims = {}, {}, {}
    loaded = {}

    def sheet(file):
        if file not in loaded:
            rgb = load(file)
            loaded[file] = (rgb, cut_out(rgb))
        return loaded[file]

    for spec in SHEETS:
        rgb, alpha = sheet(spec["file"])
        rows = in_rows(pieces(alpha, **spec.get("find", {})), spec.get("gap", 60))
        counts = [len(r) for r in rows]
        wanted = [n for _, n, _ in spec["rows"]]
        if len(counts) != len(wanted) or any(w is not None and w != c for w, c in zip(wanted, counts)):
            raise SystemExit(f"{spec['file']}: found rows of {counts} frames, SHEETS says {wanted}")
        scale = None
        for (name, _, height), row in zip(spec["rows"], rows):
            if height:
                scale = height / float(np.median([p["h"] for p in row]))
            if not name:
                continue
            frames = quantise([shrink(rgb[p["y"] : p["y"] + p["h"], p["x"] : p["x"] + p["w"]], p["mask"], scale) for p in row], 28)
            names = []
            for i, (small, a) in enumerate(frames):
                images[f"{name}.{i}"] = rgba(small, a)
                anchors[f"{name}.{i}"] = anchor(a)
                names.append(f"{name}.{i}")
            anims[name] = names
            print(f"{name}: {len(row)} frames at {scale:.3f}")

    found = {}
    for name, (file, (px, py), scale, *feet) in PIECES.items():
        rgb, alpha = sheet(file)
        if file not in found:
            found[file] = pieces(alpha, least_area=60, least_height=8, join=5)
        on = [p for p in found[file] if p["x"] <= px < p["x"] + p["w"] and p["y"] <= py < p["y"] + p["h"]]
        if not on:
            raise SystemExit(f"{name}: nothing at {(px, py)} of {file}")
        p = min(on, key=lambda p: p["w"] * p["h"])
        small, a = shrink(rgb[p["y"] : p["y"] + p["h"], p["x"] : p["x"] + p["w"]], p["mask"], scale)
        (small, a), = quantise([(small, a)], 16)
        images[name] = rgba(small, a)
        anchors[name] = (a.shape[1] // 2, a.shape[0]) if feet else (a.shape[1] // 2, a.shape[0] // 2)

    for name, spec in TILES.items():
        x, y, w, h = spec["box"]
        crop = load(spec["file"])[y : y + h, x : x + w]
        small = cv2.resize(crop, spec["size"], interpolation=cv2.INTER_AREA)
        (small, a), = quantise([(small, np.ones(small.shape[:2], bool))], 12)
        images[name] = rgba(small, a)
        anchors[name] = (0, 0)

    sheet_, places = pack(images, 1024)
    Image.fromarray(sheet_).save(out / "atlas.png")
    frames = {
        name: dict(x=int(places[name][0]), y=int(places[name][1]), w=int(images[name].shape[1]), h=int(images[name].shape[0]), ax=int(anchors[name][0]), ay=int(anchors[name][1]))
        for name in sorted(images)
    }
    (out / "atlas.json").write_text(json.dumps(dict(frames=frames, anims=anims), indent=1) + "\n")
    print(f"atlas: {len(frames)} pictures, {sheet_.shape[1]} by {sheet_.shape[0]}")

    for place, file in BACKDROPS.items():
        small = cv2.resize(load(file), SCREEN, interpolation=cv2.INTER_AREA)
        Image.fromarray(small).save(out / f"{place}.png")


if __name__ == "__main__":
    main()
