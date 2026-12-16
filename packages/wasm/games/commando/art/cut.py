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
animations as lists of frames), and out/<place>.png for each backdrop.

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

# The sheets of characters. Each row is (name, how many frames). "height" is how tall, in the
# game's pixels, the median frame of the first row comes out. "region" keeps to part of a sheet.
SHEETS = {
    "zu": dict(file="zu.jpg", height=42, rows=[("idle", 6), ("run", 8), ("air", 6), ("shoot", 8)]),
    "bra": dict(file="bra.jpg", height=44, rows=[("idle", 4), ("run", 6), ("air", 5), ("shoot", 6)]),
    "grunt": dict(file="enemies-machines.jpg", region=(0, 60, 1152, 200), height=40, rows=[("all", 12)]),
}

# Single pieces: the first piece found in a box of a sheet, made a set width.
PIECES = {
    "shot.plasma": dict(file="shots-effects-hud.jpg", box=(30, 225, 150, 275), width=12),
    "shot.flash": dict(file="shots-effects-hud.jpg", box=(60, 95, 150, 165), width=12),
}

# Tiles, from boxes on a sheet (x, y, w, h in the picture), made (w, h) in the game's pixels.
TILES = {
    "refinery.fill": dict(file="refinery-tiles.jpg", box=(312, 40, 70, 70), size=(TILE, TILE)),
    "refinery.top": dict(file="refinery-tiles.jpg", box=(494, 144, 74, 38), size=(TILE, 8)),
    "refinery.walkway": dict(file="refinery-tiles.jpg", box=(310, 144, 74, 32), size=(TILE, 7)),
}

BACKDROPS = {"refinery": "refinery.jpg"}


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


def pieces(alpha, region=None, least_area=600, least_height=30, join=5):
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

    for who, spec in SHEETS.items():
        rgb = load(spec["file"])
        alpha = cut_out(rgb)
        rows = in_rows(pieces(alpha, spec.get("region")))
        counts = [len(r) for r in rows]
        wanted = [n for _, n in spec["rows"]]
        if counts != wanted:
            raise SystemExit(f"{spec['file']}: found rows of {counts} frames, SHEETS says {wanted}")
        scale = spec["height"] / float(np.median([p["h"] for p in rows[0]]))
        shrunk = [[shrink(rgb[p["y"] : p["y"] + p["h"], p["x"] : p["x"] + p["w"]], p["mask"], scale) for p in row] for row in rows]
        flat = quantise([f for row in shrunk for f in row], spec.get("colours", 28))
        n = 0
        for (anim, _), row in zip(spec["rows"], shrunk):
            names = []
            for i in range(len(row)):
                rgb_small, a = flat[n]
                n += 1
                name = f"{who}.{anim}.{i}"
                images[name] = rgba(rgb_small, a)
                anchors[name] = anchor(a)
                names.append(name)
            anims[f"{who}.{anim}"] = names
        print(f"{who}: {sum(counts)} frames at {scale:.3f}")

    for name, spec in PIECES.items():
        rgb = load(spec["file"])
        alpha = cut_out(rgb)
        x0, y0, x1, y1 = spec["box"]
        found = sorted(pieces(alpha, (x0, y0, x1, y1), least_area=40, least_height=4, join=3), key=lambda p: (p["x"], p["y"]))
        if not found:
            raise SystemExit(f"{name}: nothing in {spec['box']} of {spec['file']}")
        p = found[0]
        small, a = shrink(rgb[p["y"] : p["y"] + p["h"], p["x"] : p["x"] + p["w"]], p["mask"], spec["width"] / p["w"])
        (small, a), = quantise([(small, a)], 12)
        images[name] = rgba(small, a)
        anchors[name] = (a.shape[1] // 2, a.shape[0] // 2)

    for name, spec in TILES.items():
        x, y, w, h = spec["box"]
        crop = load(spec["file"])[y : y + h, x : x + w]
        small = cv2.resize(crop, spec["size"], interpolation=cv2.INTER_AREA)
        (small, a), = quantise([(small, np.ones(small.shape[:2], bool))], 10)
        images[name] = rgba(small, a)
        anchors[name] = (0, 0)

    sheet, places = pack(images)
    Image.fromarray(sheet).save(out / "atlas.png")
    frames = {
        name: dict(x=int(places[name][0]), y=int(places[name][1]), w=int(images[name].shape[1]), h=int(images[name].shape[0]), ax=int(anchors[name][0]), ay=int(anchors[name][1]))
        for name in sorted(images)
    }
    (out / "atlas.json").write_text(json.dumps(dict(frames=frames, anims=anims), indent=1) + "\n")
    print(f"atlas: {len(frames)} pictures, {sheet.shape[1]} by {sheet.shape[0]}")

    for place, file in BACKDROPS.items():
        small = cv2.resize(load(file), SCREEN, interpolation=cv2.INTER_AREA)
        Image.fromarray(small).save(out / f"{place}.png")


if __name__ == "__main__":
    main()
