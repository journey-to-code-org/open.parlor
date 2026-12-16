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
  - The backdrops are made the size of the page's canvas (960 by 540).

Out: out/atlas.webp (every frame and tile), out/atlas.json (where each is, its anchor, and the
animations as lists of frames), and out/<place>.webp for each backdrop and the title.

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
# Everything is cut at twice the game's own pixels, which is about the size it was drawn: the page
# draws it at half size on a canvas of twice the play field. Heights, scales and tile sizes below
# are in the game's pixels; atlas.json is in the atlas's, and says the scale.
ART = 2

# The sheets of characters. A sheet's sprites are found and put in rows; each row here is (name, how
# many frames it must have, how tall its median frame comes out in the game's pixels). A row with no
# name is left alone; a height of 0 means the scale of the row before. "find" says how to find the
# sprites (see pieces).
SHEETS = [
    dict(file="zu.jpg", rows=[("zu.idle", 6, 42), ("zu.run", 8, 0), ("zu.air", 6, 0), ("zu.shoot", 8, 0)]),
    dict(file="bra.jpg", rows=[("bra.idle", 4, 44), ("bra.run", 6, 0), ("bra.air", 5, 0), ("bra.shoot", 6, 0)]),
    # Grunt: three standing, three walking, two firing, hit, three falling. Drone: four flying, two
    # firing, hit, two blowing up. Hound: four running, two leaping, hit, two wrecked.
    # The shield mech (fourth row): three walking, two with the shield up, two firing, hit, three falling.
    dict(file="enemies-machines.jpg", rows=[("grunt", 12, 40), ("drone", 9, 22), (None, 9, 0), ("mech", 11, 44), ("hound", 9, 15)]),
    # The giant rat, running: the top row of the rats' sheet (the rows under it run into each other).
    dict(file="enemies-rats.jpg", find=dict(region=(0, 60, 1152, 150), least_height=24), rows=[("rat", 5, 16)]),
    # The boss: standing, striding, firing, hurt; then (third row) four frames of blowing apart.
    dict(file="boss-mech.jpg", find=dict(least_area=9000, least_height=100, join=9), gap=100, rows=[("boss", 4, 76), (None, None, 0), ("boss.die", 4, 0)]),
    # The later places' own enemies (sent 16 December, second batch). Each row is frames of moving,
    # then of attacking, then hit and falling; "bits" drops the loose pieces drawn beside them (a
    # dropped wrench, a thrown pot). The last row of the garage's and the timber town's is their boss.
    dict(file="garage-enemies.jpg", gap=70, bits=True, rows=[("garage.robot", 8, 40), ("garage.tire", 10, 22), ("garage.mechanic", 9, 42), ("garage.welder", 9, 42), ("garage.loader", 9, 72)]),
    dict(file="timber-enemies.jpg", gap=70, bits=True, rows=[("timber.logger", 10, 34), ("timber.miner", 9, 40), ("timber.axe", 9, 40), ("timber.dynamite", 9, 38), ("timber.boiler", 9, 76)]),
    dict(file="siege-enemies.jpg", gap=70, bits=True, rows=[("siege.archer", 9, 42), ("siege.spear", 9, 42), ("siege.firepot", 9, 38), ("siege.mace", 9, 42), ("siege.ram", 7, 30)]),
    dict(file="castle-enemies.jpg", gap=70, bits=True, rows=[("castle.crossbow", 9, 42), ("castle.halberd", 10, 42), ("castle.knight", 9, 44), ("castle.fire", 9, 40), ("castle.hammer", 9, 42)]),
    # The time storm's: a robot, a knight, a Roman and a reaper from one sheet (source/time-enemies.jpg
    # is that sheet without one of its rows), a trooper and a mech from another (city-enemies.jpg).
    dict(file="time-enemies.jpg", gap=70, bits=True, rows=[("time.robot", 10, 42), ("time.knight", 9, 42), ("time.roman", 9, 44), ("time.reaper", 9, 44)]),
    dict(file="city-enemies.jpg", gap=70, bits=True, rows=[("city.trooper", 9, 42), ("city.mech", 9, 72)]),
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
# Things that stand about each of the later places: <place>.prop.0 on, each the piece at a point of
# the place's tile sheet.
PROPS = {
    "garage": [(77, 530), (215, 525), (57, 695), (143, 707), (232, 690), (645, 690), (907, 490), (967, 490), (50, 810), (360, 575)],
    "timber": [(85, 490), (215, 490), (340, 500), (400, 500), (462, 500), (415, 580), (240, 580), (527, 580), (925, 590), (340, 705)],
    "siege": [(625, 315), (685, 315), (622, 560), (735, 560), (745, 620), (70, 585), (340, 560), (62, 790), (62, 700), (930, 610)],
    "castle": [(620, 495), (668, 495), (735, 495), (715, 548), (765, 548), (848, 490), (72, 500), (905, 300), (905, 395), (745, 718)],
    "lab": [(72, 385), (160, 385), (72, 490), (160, 490), (270, 390), (372, 395), (430, 395), (735, 400), (820, 395), (815, 500)],
    "time": [(928, 385), (1015, 340), (1090, 340), (905, 305), (65, 688), (498, 652), (560, 700), (922, 685), (985, 490), (1066, 495)],
}
# The flooded warehouse's come from the sheet of forklifts and machinery.
SHEET_OF = {"warehouse": "forklifts.jpg"}
PROPS["warehouse"] = [(118, 145), (348, 145), (535, 145), (715, 560), (125, 780), (345, 765), (775, 780), (910, 785)]
for place, points in PROPS.items():
    for n, point in enumerate(points):
        PIECES[f"{place}.prop.{n}"] = (SHEET_OF.get(place, f"{place}-tiles.jpg"), point, 0.3, True)

# The ground, from boxes on a tile sheet (x, y, w, h in the picture), made (w, h) in the game's
# pixels. Each is two tiles wide, so it is drawn near the size it was painted: for each place a
# block for the ground's inside (two tiles square), a cap along its surface, and a walkway's deck.
def ground(file, fill, cap, cap_h, *decks, deck_h=6):
    made = {"fill": dict(file=file, box=fill, size=(2 * TILE, 2 * TILE)), "cap": dict(file=file, box=cap, size=(2 * TILE, cap_h))}
    for n, deck in enumerate(decks):
        made[f"deck.{n}"] = dict(file=file, box=deck, size=(2 * TILE, deck_h))
    return made


GROUNDS = {
    "tile": ground(RT, (311, 39, 72, 72), (403, 145, 72, 22), 10, (769, 249, 82, 28), (851, 249, 82, 28), deck_h=11),
    "garage.tile": ground("garage-tiles.jpg", (21, 167, 111, 109), (330, 170, 64, 34), 10, (330, 238, 64, 22), deck_h=8),
    "timber.tile": ground("timber-tiles.jpg", (727, 66, 52, 43), (727, 23, 52, 40), 14, (152, 24, 116, 38), deck_h=10),
    "siege.tile": ground("siege-tiles.jpg", (947, 201, 49, 49), (1073, 201, 49, 24), 12, (683, 65, 72, 22), deck_h=9),
    "castle.tile": ground("castle-tiles.jpg", (405, 143, 72, 72), (405, 137, 72, 22), 9, (691, 160, 104, 22), deck_h=7),
    "lab.tile": ground("lab-tiles.jpg", (37, 38, 115, 115), (314, 208, 110, 34), 10, (461, 226, 104, 22), deck_h=7),
    "time.tile": ground("time-tiles.jpg", (723, 346, 110, 62), (160, 37, 113, 26), 8, (727, 124, 112, 16), deck_h=6),
}
TILES = {f"{place}.{part}": spec for place, parts in GROUNDS.items() for part, spec in parts.items()}

BACKDROPS = {name: f"{name}.jpg" for name in ["refinery", "lab", "warehouse", "garage", "valley", "dam", "timber", "castle", "siege", "time", "title"]}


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

    def sheet(file, threshold=26):
        if (file, threshold) not in loaded:
            rgb = load(file)
            loaded[file, threshold] = (rgb, cut_out(rgb, threshold))
        return loaded[file, threshold]

    for spec in SHEETS:
        # The later sheets draw a pale shadow under each figure: a wider net for the background takes it.
        rgb, alpha = sheet(spec["file"], 52 if spec.get("bits") else 26)
        rows = in_rows(pieces(alpha, **spec.get("find", {})), spec.get("gap", 60))
        if spec.get("bits"):
            # Loose bits are small both ways beside the row's usual frame (someone lying down is only short).
            usual = [(np.median([p["w"] for p in row]), np.median([p["h"] for p in row])) for row in rows]
            rows = [[p for p in row if p["w"] >= 0.6 * w or p["h"] >= 0.6 * h] for row, (w, h) in zip(rows, usual)]
            # What is left of a shadow is shut in between the feet: anything the background's colour
            # in the bottom of a frame goes too.
            background = np.median(rgb[:6].reshape(-1, 3), axis=0).astype(np.int16)
            for row in rows:
                for p in row:
                    low = int(p["h"] * 0.84)
                    crop = rgb[p["y"] + low : p["y"] + p["h"], p["x"] : p["x"] + p["w"]].astype(np.int16)
                    p["mask"][low:] &= np.abs(crop - background).max(axis=2) > 52
        counts = [len(r) for r in rows]
        wanted = [n for _, n, _ in spec["rows"]]
        if len(counts) != len(wanted) or any(w is not None and w != c for w, c in zip(wanted, counts)):
            raise SystemExit(f"{spec['file']}: found rows of {counts} frames, SHEETS says {wanted}")
        scale = None
        for (name, _, height), row in zip(spec["rows"], rows):
            if height:
                scale = ART * height / float(np.median([p["h"] for p in row]))
            if not name:
                continue
            frames = quantise([shrink(rgb[p["y"] : p["y"] + p["h"], p["x"] : p["x"] + p["w"]], p["mask"], scale) for p in row], 56)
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
        if on:
            p = min(on, key=lambda p: p["w"] * p["h"])
        else:
            # Nothing right on the point: the nearest piece, if it is close.
            p = min(found[file], key=lambda p: abs(p["x"] + p["w"] / 2 - px) + abs(p["y"] + p["h"] / 2 - py))
            if abs(p["x"] + p["w"] / 2 - px) + abs(p["y"] + p["h"] / 2 - py) > 60:
                raise SystemExit(f"{name}: nothing near {(px, py)} of {file}")
        small, a = shrink(rgb[p["y"] : p["y"] + p["h"], p["x"] : p["x"] + p["w"]], p["mask"], scale * ART)
        (small, a), = quantise([(small, a)], 32)
        images[name] = rgba(small, a)
        anchors[name] = (a.shape[1] // 2, a.shape[0]) if feet else (a.shape[1] // 2, a.shape[0] // 2)

    for name, spec in TILES.items():
        x, y, w, h = spec["box"]
        crop = load(spec["file"])[y : y + h, x : x + w]
        size = (spec["size"][0] * ART, spec["size"][1] * ART)
        small = cv2.resize(crop, size, interpolation=cv2.INTER_AREA if size[0] <= w else cv2.INTER_CUBIC)
        (small, a), = quantise([(small, np.ones(small.shape[:2], bool))], 32)
        images[name] = rgba(small, a)
        anchors[name] = (0, 0)

    sheet_, places = pack(images, 2048)
    Image.fromarray(sheet_).save(out / "atlas.webp", lossless=True, method=4)
    frames = {
        name: dict(x=int(places[name][0]), y=int(places[name][1]), w=int(images[name].shape[1]), h=int(images[name].shape[0]), ax=int(anchors[name][0]), ay=int(anchors[name][1]))
        for name in sorted(images)
    }
    (out / "atlas.json").write_text(json.dumps(dict(scale=ART, frames=frames, anims=anims), indent=1) + "\n")
    print(f"atlas: {len(frames)} pictures, {sheet_.shape[1]} by {sheet_.shape[0]}")

    for place, file in BACKDROPS.items():
        size = (SCREEN[0] * ART, SCREEN[1] * ART)
        picture = load(file)
        small = cv2.resize(picture, size, interpolation=cv2.INTER_AREA if picture.shape[1] >= size[0] else cv2.INTER_CUBIC)
        Image.fromarray(small).save(out / f"{place}.webp", quality=88, method=4)


if __name__ == "__main__":
    main()
