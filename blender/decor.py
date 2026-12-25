"""Builds the objects of the room and exports them to src/scene/decor.glb.

    blender --background --factory-startup --python blender/decor.py

An object is named "group/part". Each group is made around its own foot, set at y = 0; what
hangs on the wall has its back at z = 0. src/scene/decor.ts chooses where to put it, its colour
and what is printed on it: image() only says where the print falls.
The keys of the keyboard come from src/scene/keys.json, which the page also reads for their
letters.
"""

import json
import math
import os
import sys

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from primitives import (  # noqa: E402
    P,
    Matrix,
    Vector,
    bead,
    box,
    cutter,
    cylinder,
    export,
    image,
    lathe,
    piece,
    pipe,
    place,
    rounded_rect,
    skin,
)

OUTPUT = os.path.join(HERE, "..", "src", "scene", "decor.glb")
KEYBOARD = json.load(open(os.path.join(HERE, "..", "src", "scene", "keys.json")))

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()


def lean(bm, angle, verts=None):
    """Tilts around x, in degrees: the back goes up."""
    bmesh.ops.transform(bm, matrix=Matrix.Rotation(math.radians(angle), 4, "X"), verts=verts or bm.verts)


def added(bm, make):
    """The points and faces that make() adds."""
    v, f = set(bm.verts), set(bm.faces)
    make()
    return [x for x in bm.verts if x not in v], [x for x in bm.faces if x not in f]


# ───────────────────────── Office ─────────────────────────

# Keyboard: made flat, the front at z = +, then tilted.
PITCH = KEYBOARD["pitch"]
WIDE = KEYBOARD["blocks"]["pad"][0] + KEYBOARD["blocks"]["pad"][1]
X0, Z0 = -WIDE * PITCH / 2, -KEYBOARD["rows"] * PITCH / 2
RIM_X, RIM_Z = 0.13, 0.17
BASE = 0.2


def key_spot(block, x, row, w, h):
    """Centre and half-sides of a key."""
    gx = KEYBOARD["blocks"][block][0]
    return X0 + (gx + x + w / 2) * PITCH, Z0 + (row + h / 2) * PITCH, w * PITCH / 2, h * PITCH / 2


def lettering(bm):
    image(
        bm,
        lambda x, y, z: (x - X0) / (WIDE * PITCH),
        lambda x, y, z: 1 - (z - Z0) / (KEYBOARD["rows"] * PITCH),
    )


def keys(greyed):
    def make(bm):
        for block, x, row, w, h, _, *grey in KEYBOARD["keys"]:
            if bool(grey) != greyed:
                continue
            cx, cz, dw, dh = key_spot(block, x, row, w, h)
            # the back rows are higher, as on a real keyboard
            high = BASE + 0.115 + 0.012 * abs(2.4 - row)
            rings = []
            for e, r, y, dz in (
                (0.006, 0.012, BASE - 0.05, 0),
                (0.008, 0.014, BASE + 0.02, 0),
                (0.026, 0.02, high - 0.008, -0.006),
                (0.031, 0.018, high, -0.006),
                (0.05, 0.012, high - 0.006, -0.006),
            ):
                rings.append([P(px, y, pz + dz) for px, pz in rounded_rect(cx, cz, dw - e, dh - e, r, 2)])
            skin(bm, rings)
        lettering(bm)
        lean(bm, 5)

    return make


def keyboard(bm):
    box(bm, (0, BASE / 2 + 0.015, 0), (WIDE * PITCH / 2 + RIM_X, BASE / 2, 2.5 * PITCH + RIM_Z), 0.035)
    # the back is higher: a wedge under the rear
    box(bm, (0, 0.0, -0.45), (WIDE * PITCH / 2 + RIM_X - 0.06, 0.04, 0.12), 0.01)
    lean(bm, 5)


def wells(bm):
    for x, w in KEYBOARD["blocks"].values():
        c = X0 + (x + w / 2) * PITCH
        box(bm, (c, BASE + 0.02, 0), (w * PITCH / 2 + 0.006, 0.09, 2.5 * PITCH + 0.006), 0.012)
    lean(bm, 5)


piece("keyboard/case", keyboard, hollow=cutter(wells))
piece("keyboard/keys", keys(False), angle=50)
piece("keyboard/mods", keys(True), angle=50)
piece(
    "keyboard/cable",
    lambda bm: pipe(
        bm,
        [(0.9, 0.16, -0.55), (0.9, 0.1, -0.78), (0.82, 0.03, -1.0), (0.62, 0.03, -1.35), (0.7, 0.03, -1.8), (0.7, 0.03, -2.6)],
        0.028,
        8,
    ),
)

# Mug
piece(
    "mug/body",
    lambda bm: (
        lathe(
            bm,
            [
                (0.24, 0.0), (0.28, 0.0), (0.3, 0.02), (0.33, 0.06), (0.385, 0.14), (0.395, 0.24), (0.395, 0.88),
                (0.392, 0.905), (0.38, 0.915), (0.368, 0.905), (0.36, 0.86), (0.355, 0.2), (0.3, 0.1), (0.0001, 0.09),
            ],
        ),
        pipe(bm, [(0.37, 0.74, 0), (0.52, 0.77, 0), (0.655, 0.66, 0), (0.67, 0.45, 0), (0.56, 0.26, 0), (0.37, 0.2, 0)], (0.062, 0.035), 12),
        image(bm, lambda x, y, z: 0.5, lambda x, y, z: y / 0.915),
    ),
)
piece("mug/coffee", lambda bm: lathe(bm, [(0.0001, 0.6), (0.357, 0.6), (0.357, 0.74), (0.34, 0.732), (0.0001, 0.73)]))


# Three manuals in their cloth slipcases, spines towards us; the last one leans on the others
def manuals(bm):
    x, total = 0.0, 1.62
    for i, (w, h, d) in enumerate(((0.5, 2.24, 1.62), (0.42, 2.24, 1.62), (0.56, 2.24, 1.62))):
        def one():
            box(bm, (x + w / 2, h / 2, -d / 2), (w / 2 - 0.004, h / 2, d / 2), 0.022)
        v, f = added(bm, one)
        image(bm, lambda px, y, z: px / total, lambda px, y, z: y / 2.24, f)
        if i == 2:
            # pivots on its bottom edge, then comes to touch the neighbour
            a = math.radians(7)
            m = Matrix.Translation(P(x + w + 0.03, 0, 0)) @ Matrix.Rotation(-a, 4, "Y") @ Matrix.Translation(-P(x + w, 0, 0))
            bmesh.ops.transform(bm, matrix=m, verts=v)
            low = min(p.co.z for p in v)
            for p in v:
                p.co.z -= low
                p.co.x += 0.255
        x += w
    place(bm, -0.81, 0)


piece("manuals/books", manuals)


# 5.25-inch floppies: one on top of the other, the first one slides out of its sleeve
def floppy(x, z, angle, y, part):
    def make(bm):
        c = 0.633
        v, f = added(bm, lambda: box(bm, (0, 0.008, 0), (c, 0.008, c), 0.004))
        image(bm, lambda px, py, pz: (part + (px + c) / (2 * c)) / 2, lambda px, py, pz: 1 - (pz + c) / (2 * c), f)
        place(bm, x, z, angle, y, v)

    return make


def floppies(bm):
    floppy(0, 0, 9, 0.0, 0)(bm)
    floppy(0.16, 0.2, -14, 0.018, 1)(bm)


piece("floppies/jacket", floppies)

# Pencil, lying along x
piece(
    "pencil/body",
    lambda bm: (
        cylinder(bm, (-0.62, 0.036, 0), (0.62, 0.036, 0), 0.036, 0.036, 6),
        cylinder(bm, (-0.8, 0.036, 0), (-0.62, 0.036, 0), 0.004, 0.034, 12),
        cylinder(bm, (0.62, 0.036, 0), (0.82, 0.036, 0), 0.034, 0.034, 12),
        image(bm, lambda x, y, z: (x + 0.8) / 1.62, lambda x, y, z: 0.5),
    ),
    angle=30,
)

# Articulated lamp: foot, two arms, shade turned down and to the left
ELBOW, HEAD = (0.42, 1.72, -0.3), (-0.42, 3.3, 0.3)
AIM = (-0.5, -0.8, 0.33)


def aim_at(bm, verts, origin, heading):
    """Brings the vertical axis of a part onto a direction, then puts its origin at a spot."""
    q = P(*heading).normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(P(*origin)) @ q, verts=verts)


def arm(bm):
    lathe(bm, [(0.0001, 0), (0.7, 0), (0.72, 0.02), (0.72, 0.08), (0.69, 0.115), (0.2, 0.15), (0.1, 0.18), (0.08, 0.3), (0.0001, 0.3)], n=64)
    for e in (-0.055, 0.055):
        cylinder(bm, (0, 0.25, e), (ELBOW[0], ELBOW[1], ELBOW[2] + e), 0.022, 0.022, 12)
        cylinder(bm, (ELBOW[0], ELBOW[1], ELBOW[2] + e), (HEAD[0], HEAD[1], HEAD[2] + e), 0.022, 0.022, 12)
    for c in (ELBOW, HEAD):
        cylinder(bm, (c[0], c[1], c[2] - 0.1), (c[0], c[1], c[2] + 0.1), 0.06, 0.06, 20)


def springs(bm):
    for a, b, d in (((0, 0.3, 0), ELBOW, 0.09), (ELBOW, HEAD, 0.09)):
        q = [tuple(a[i] + (b[i] - a[i]) * t for i in range(3)) for t in (0.08, 0.42)]
        cylinder(bm, (q[0][0] + d, q[0][1], q[0][2]), (q[1][0] + d * 0.6, q[1][1], q[1][2]), 0.032, 0.032, 12)


def shade(profile):
    def make(bm):
        v, _ = added(bm, lambda: lathe(bm, profile, n=48))
        aim_at(bm, v, HEAD, AIM)

    return make


piece("lamp/arm", arm)
piece("lamp/spring", springs)
piece(
    "lamp/shade",
    shade([
        (0.0001, -0.32), (0.13, -0.32), (0.17, -0.29), (0.19, -0.1), (0.24, 0.02), (0.42, 0.2), (0.56, 0.42), (0.62, 0.62),
        (0.63, 0.635), (0.61, 0.63), (0.6, 0.6),
    ]),
)
piece("lamp/inner", shade([(0.0001, 0.02), (0.2, 0.06), (0.39, 0.22), (0.53, 0.43), (0.595, 0.61), (0.61, 0.62)]))
piece("lamp/bulb", shade([(0.0001, 0.06), (0.08, 0.08), (0.1, 0.18), (0.17, 0.3), (0.185, 0.38), (0.15, 0.48), (0.08, 0.53), (0.0001, 0.545)]))


# Posters: paper fixed to the wall, peeling a little at the bottom
def poster(w, h, thick=0.012):
    def make(bm):
        n = 10
        for k in range(n):
            y0, y1 = -h + 2 * h * k / n, -h + 2 * h * (k + 1) / n
            e = [thick + 0.05 * ((h - y) / (2 * h)) ** 3 for y in (y0, y1)]
            bm.faces.new([bm.verts.new(P(*p)) for p in ((-w, y0, e[0]), (w, y0, e[0]), (w, y1, e[1]), (-w, y1, e[1]))])
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        image(bm, lambda x, y, z: (x + w) / (2 * w), lambda x, y, z: (y + h) / (2 * h))

    return make


piece("poster/sheet", poster(0.98, 1.4), recalc_normals=False)
piece("calendar/sheet", poster(0.78, 1.12, 0.03), recalc_normals=False)
piece("calendar/bar", lambda bm: box(bm, (0, 1.12, 0.03), (0.8, 0.035, 0.03), 0.01))
piece("flyer/sheet", poster(0.86, 1.2), recalc_normals=False)

# ───────────────────────── Living room ─────────────────────────


# VHS tapes stacked askew, spines towards us
def tapes(bm):
    for i, (angle, dx) in enumerate(((3, 0.0), (-6, 0.05), (10, -0.06), (1, 0.02))):
        w, h, d = 0.98, 0.262, 0.54
        v, f = added(bm, lambda: box(bm, (0, h / 2, 0), (w, h / 2 - 0.003, d), 0.02))
        image(bm, lambda x, y, z: (x + w) / (2 * w), lambda x, y, z: (i + y / h) / 4, f)
        place(bm, dx, 0, angle, i * h, v)


piece("tapes/boxes", tapes)

piece(
    "remote/body",
    lambda bm: (box(bm, (0, 0.105, 0), (0.27, 0.095, 0.86), 0.045), image(bm, lambda x, y, z: (x + 0.27) / 0.54, lambda x, y, z: 1 - (z + 0.86) / 1.72)),
)


def remote_buttons(bm):
    for r in range(4):
        for c in range(3):
            box(bm, (-0.14 + 0.14 * c, 0.21, -0.32 + 0.15 * r), (0.045, 0.02, 0.045), 0.01)
    for c in (-0.1, 0.1):
        for r in range(2):
            box(bm, (c, 0.21, 0.36 + 0.17 * r), (0.065, 0.02, 0.05), 0.012)
    cylinder(bm, (-0.14, 0.19, -0.6), (-0.14, 0.235, -0.6), 0.05, 0.045, 20)


piece("remote/buttons", remote_buttons)


# Photo in its frame, on a stand: leaning back
def frame(bm):
    w, h, e = 0.72, 0.92, 0.1
    c = [(rounded_rect(0, h, w, h, 0.02, 2), z) for z in (0.0, 0.085, 0.1)]
    i = [(rounded_rect(0, h, w - e, h - e, 0.005, 2), z) for z in (0.09, 0.055)]
    skin(bm, [[P(x, y, z) for x, y in q] for q, z in (*c, *i)])
    box(bm, (0, 0.55, -0.3), (0.16, 0.62, 0.015), 0.005, -0.42)
    lean(bm, 9)


def photo(bm):
    w, h = 0.63, 0.83
    bm.faces.new([bm.verts.new(P(x, 0.92 + y, 0.062)) for x, y in ((-w, -h), (w, -h), (w, h), (-w, h))])
    image(bm, lambda x, y, z: (x + w) / (2 * w), lambda x, y, z: (y - 0.92 + h) / (2 * h))
    lean(bm, 9)


piece("photo/frame", frame)
piece("photo/print", photo, recalc_normals=False)

# Living-room lamp: ceramic foot, fabric shade
piece(
    "tablelamp/base",
    lambda bm: lathe(
        bm,
        [
            (0.0001, 0), (0.44, 0), (0.46, 0.03), (0.44, 0.08), (0.36, 0.13), (0.4, 0.25), (0.56, 0.5), (0.61, 0.8),
            (0.54, 1.12), (0.34, 1.4), (0.17, 1.56), (0.13, 1.66), (0.15, 1.72), (0.0001, 1.73),
        ],
        n=64,
    ),
)
piece("tablelamp/stem", lambda bm: cylinder(bm, (0, 1.7, 0), (0, 2.25, 0), 0.045, 0.045, 16))
piece(
    "tablelamp/shade",
    lambda bm: lathe(bm, [(1.02, 2.02), (1.03, 2.02), (1.03, 2.06), (0.7, 3.36), (0.7, 3.4), (0.69, 3.4), (0.69, 3.36), (1.015, 2.06), (1.02, 2.02)], n=72),
)

# ───────────────────────── In every room ─────────────────────────

# Modem: an aluminium sleeve, a black front and its lights. The measurements of the front come
# from src/scene/modem.json, which the page also reads for the print and the light.
MODEM = json.load(open(os.path.join(HERE, "..", "src", "scene", "modem.json")))
MX, MY, MZ = MODEM["size"]


def modem_feet(bm):
    for x in (-0.44, 0.44):
        for z in (-0.5, 0.5):
            cylinder(bm, (x, 0, z), (x, 0.04, z), 0.045, 0.05, 20)


def front_print(bm):
    x0, y0, x1, y1 = MODEM["front"]
    z = MZ + 0.0365
    bm.faces.new([bm.verts.new(P(x, y, z)) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))])
    image(bm, lambda x, y, z: (x - x0) / (x1 - x0), lambda x, y, z: (y - y0) / (y1 - y0))


def wires(bm):
    # the telephone and the computer
    pipe(bm, [(-0.3, 0.2, -0.66), (-0.3, 0.18, -0.85), (-0.34, 0.04, -1.05), (-0.5, 0.03, -1.5), (-0.4, 0.03, -2.4)], 0.018, 8)
    pipe(bm, [(0.2, 0.2, -0.66), (0.2, 0.18, -0.9), (0.16, 0.06, -1.15), (-0.1, 0.045, -1.6), (-0.2, 0.045, -2.4)], 0.04, 10)


# Phone directory, spine to the front: it raises the modem, whose lights the keyboard would hide
def cover(bm):
    for y in (0.012, 0.298):
        box(bm, (0, y, 0), (0.67, 0.012, 0.75), 0.005)
    box(bm, (0, 0.155, 0.75), (0.67, 0.155, 0.014), 0.008)


def spine(bm):
    bm.faces.new([bm.verts.new(P(x, y, 0.7655)) for x, y in ((-0.66, 0.01), (0.66, 0.01), (0.66, 0.3), (-0.66, 0.3))])
    image(bm, lambda x, y, z: (x + 0.66) / 1.32, lambda x, y, z: (y - 0.01) / 0.29)


piece("directory/cover", cover)
piece("directory/pages", lambda bm: box(bm, (0, 0.155, 0), (0.65, 0.133, 0.735), 0.004))
piece("directory/spine", spine, recalc_normals=False)

piece("modem/case", lambda bm: box(bm, (0, 0.03 + MY, 0), (MX, MY, MZ), 0.035))
piece("modem/front", lambda bm: box(bm, (0, 0.03 + MY, MZ + 0.005), (MX + 0.008, MY + 0.008, 0.03), 0.02))
piece("modem/print", front_print, recalc_normals=False)
piece("modem/feet", modem_feet)
piece("modem/cable", wires)


def surrounds(bm):
    # each light comes out of a small frame, which its glow lights from inside
    l, h = MODEM["light"]
    for _, x in MODEM["lights"]:
        bead(bm, rounded_rect(x, MODEM["y"], l + 0.0015, h + 0.0015, 0.006, 5), MZ + 0.0365, 0.007, 0.0085)


piece("modem/frames", surrounds)
for i, (_, x) in enumerate(MODEM["lights"]):
    l, h = MODEM["light"]
    piece(f"modem/light{i}", lambda bm: box(bm, (x, MODEM["y"], MODEM["z"]), (l, h, 0.008), 0.006))

# AT tower: a sheet-metal box, a pierced plastic front, and behind it some black, which the slots
# let you see. The front of the front panel is at z = 0. The measurements of what the page
# prints, lights or pushes in come from src/scene/tower.json.
TOWER = json.load(open(os.path.join(HERE, "..", "src", "scene", "tower.json")))
TX, TY, TZ = TOWER["size"]
BAYS = ((0, 2.885, 0.695, 0.19), (0, 2.475, 0.695, 0.19), (0, 2.135, 0.5, 0.115))


def sheet(area, z):
    """A printed sheet, facing us."""
    x0, y0, x1, y1 = area

    def make(bm):
        bm.faces.new([bm.verts.new(P(x, y, z)) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))])
        image(bm, lambda x, y, z: (x - x0) / (x1 - x0), lambda x, y, z: (y - y0) / (y1 - y0))

    return make


def movable(name, make):
    """A part that the page moves: it is made around its own middle."""
    x, y, l, h = TOWER["buttons"][name]
    piece(f"tower/{name}", lambda bm: make(bm, l, h)).location = P(x, y, 0)


def display_hole(bm, slack=0.0):
    x0, y0, x1, y1 = TOWER["display"]
    box(bm, ((x0 + x1) / 2, (y0 + y1) / 2, -0.05), ((x1 - x0) / 2 + slack, (y1 - y0) / 2 + slack, 0.2))


def openings(bm):
    for x, y, l, h in BAYS:
        box(bm, (x, y, -0.05), (l + 0.01, h + 0.01, 0.2))
    for i in range(6):
        box(bm, (-0.31, 1.02 + i * 0.05, -0.05), (0.39, 0.013, 0.2))
    x, y, l, h = TOWER["buttons"]["power"]
    box(bm, (x, y, -0.05), (l + 0.012, h + 0.012, 0.2))
    # wider than the hollow of the black panel, whose edges must show
    display_hole(bm, 0.02)


def tower_feet(bm):
    for x in (-0.62, 0.62):
        for z in (-0.35, -2.95):
            cylinder(bm, (x, 0, z), (x, 0.06, z), 0.09, 0.1, 24)


def hood(bm):
    box(bm, (0, (TY + 0.05) / 2, -(TZ + 0.14) / 2), (TX - 0.012, (TY - 0.05) / 2 - 0.012, (TZ - 0.14) / 2), 0.02)


def slits(*holes):
    def make(bm):
        for x, y, l, h in holes:
            box(bm, (x, y, 0), (l, h, 0.1))

    return make


# where the lights of the two drives come out
SOCKETS = [(x, y, 0.033, 0.016) for _, x, y in TOWER["lights"][3:]]


def lever(bm):
    # open: the drive is empty
    cylinder(bm, (0, 2.79, -0.01), (0, 2.79, 0.022), 0.05, 0.046, 28)
    box(bm, (0.04, 2.79, 0.035), (0.13, 0.022, 0.016), 0.008)


def rocker(bm, l, h):
    # two slopes that meet in a dip: you press one side or the other
    profile = ((-h, 0.1), (0, 0.045), (h, 0.1), (h, -0.09), (-h, -0.09))
    skin(bm, [[P(x, y, z) for y, z in profile] for x in (-l, l)])
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.008, segments=2, profile=0.5, affect="EDGES")
    image(bm, lambda x, y, z: (x + l) / (2 * l), lambda x, y, z: (y + h) / (2 * h))


def push_button(bm, l, h):
    box(bm, (0, 0, 0.02), (l, h, 0.045), 0.012)


# The segments of a digit, each between two of its corners; those of the tower light up in
# groups: never, always, at 12 MHz, at 6 MHz. They sit at the bottom of a hollow, DEEP, just in
# front of the red filter.
DEEP = -0.012


def digits(bm, group):
    c = TOWER["digits"]
    l, h, e = c["w"], c["h"], c["t"] / 2
    layer = bm.loops.layers.uv.verify()
    for x0, letters in zip(c["x"], group):
        for s in letters:
            xa, ya, xb, yb = TOWER["segments"][s]
            a, b = (Vector((x0 + (u - 0.5) * l, (v - 0.5) * h)) for u, v in ((xa, ya), (xb, yb)))
            t = (b - a).normalized()
            n = Vector((-t.y, t.x)) * e
            a, b = a + t * 0.004, b - t * 0.004
            pts = [a, a + t * e - n, b - t * e - n, b, b - t * e + n, a + t * e + n]
            f = bm.faces.new([bm.verts.new(P(q.x + q.y * c["lean"], c["y"] + q.y, DEEP + 0.0012)) for q in pts])
            # the spot on the segment, from -1 to 1 lengthwise and across; the export flips v
            for loop, (u, v) in zip(f.loops, ((-1, 0), (-0.8, -1), (0.8, -1), (1, 0), (0.8, 1), (-0.8, 1))):
                loop[layer].uv = (u, 1 - v)


def around(area, hole, z):
    """A printed sheet, pierced with a window."""
    x0, y0, x1, y1 = area
    a0, b0, a1, b1 = hole

    def make(bm):
        for p0, q0, p1, q1 in ((x0, y0, x1, b0), (x0, b1, x1, y1), (x0, b0, a0, b1), (a1, b0, x1, b1)):
            bm.faces.new([bm.verts.new(P(x, y, z)) for x, y in ((p0, q0), (p1, q0), (p1, q1), (p0, q1))])
        image(bm, lambda x, y, z: (x - x0) / (x1 - x0), lambda x, y, z: (y - y0) / (y1 - y0))

    return make


piece("tower/case", hood)
piece("tower/feet", tower_feet)
piece("tower/dark", lambda bm: box(bm, (0, TY / 2, -0.136), (TX - 0.03, TY / 2 - 0.08, 0.003)))
piece(
    "tower/front",
    lambda bm: box(bm, (0, (TY + 0.05) / 2, -0.065), (TX, (TY - 0.05) / 2, 0.065), 0.035),
    hollow=cutter(openings),
)
piece("tower/drive0", lambda bm: box(bm, (0, 2.885, -0.034), (0.695, 0.19, 0.026), 0.008), hollow=cutter(slits((0, 2.91, 0.63, 0.017), SOCKETS[0])))
piece("tower/lever", lever)
x, y, l, h = TOWER["buttons"]["power"]
piece(
    "tower/frame",
    lambda bm: box(bm, (x, y, 0.004), (l + 0.045, h + 0.045, 0.022), 0.012),
    hollow=cutter(lambda bm: box(bm, (x, y, 0), (l + 0.012, h + 0.012, 0.1))),
)
piece("tower/cover", lambda bm: box(bm, (0, 2.475, -0.034), (0.695, 0.19, 0.026), 0.008))
piece("tower/drive1", lambda bm: box(bm, (0, 2.135, -0.034), (0.5, 0.115, 0.026), 0.008), hollow=cutter(slits((0, 2.162, 0.455, 0.024), SOCKETS[1])))
piece("tower/flap", lambda bm: box(bm, (0, 2.162, -0.045), (0.45, 0.02, 0.01), 0.003))
piece("tower/eject", lambda bm: box(bm, (0.38, 2.07, -0.004), (0.06, 0.02, 0.014), 0.005))
piece("tower/panel", lambda bm: box(bm, (0, 1.67, 0.0), (0.72, 0.27, 0.0135), 0.008), hollow=cutter(display_hole))
piece("tower/print", around((-0.71, 1.41, 0.71, 1.93), TOWER["display"], 0.0142), recalc_normals=False)
piece("tower/window", sheet(TOWER["display"], DEEP), recalc_normals=False)
piece("tower/sticker", sheet(TOWER["sticker"], 0.0015), recalc_normals=False)
piece("tower/badge", sheet(TOWER["badge"], 0.0015), recalc_normals=False)
for i, g in enumerate(TOWER["groups"]):
    piece(f"tower/seg{i}", lambda bm: digits(bm, g), recalc_normals=False)
# Three 5 mm diodes, a stem and a dome, each in its ring; those of the drives are flat and come
# out of a slot.
DOME = [(0.0001, 0), (0.024, 0), (0.024, 0.008)] + [(0.024 * math.cos(a), 0.008 + 0.019 * math.sin(a)) for a in (math.pi / 2 * i / 8 for i in range(1, 8))] + [(0.0001, 0.027)]


def collars(bm):
    for _, x, y in TOWER["lights"][:3]:
        bead(bm, rounded_rect(x, y, 0.0255, 0.0255, 0.0255, 10), 0.0142, 0.0095, 0.009)
    x0, y0, x1, y1 = TOWER["display"]
    bead(bm, rounded_rect((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, 0.004, 3), 0.0142, 0.011, 0.007)


piece("tower/collars", collars)
for i, (_, x, y) in enumerate(TOWER["lights"]):
    if i < 3:
        piece(f"tower/light{i}", lambda bm: lathe(bm, DOME, n=36), angle=180).location = P(x, y, 0.012)
        ob = bpy.data.objects[f"tower/light{i}"]
        ob.data.transform(Matrix.Rotation(math.pi / 2, 4, "X"))
    else:
        piece(f"tower/light{i}", lambda bm: box(bm, (x, y, -0.004), (0.03, 0.013, 0.008), 0.004))
movable("power", rocker)
movable("turbo", push_button)
movable("reset", push_button)

# ───────────────────────── Games room ─────────────────────────


# Arcade stick desk: one stick and six buttons
def stick_box(bm):
    box(bm, (0, 0.17, 0), (1.75, 0.16, 0.66), 0.03)
    lean(bm, 4)


def stick_top(bm):
    v = [bm.verts.new(P(x, 0.334, z)) for x, z in ((-1.7, 0.61), (1.7, 0.61), (1.7, -0.61), (-1.7, -0.61))]
    bm.faces.new(v)
    image(bm, lambda x, y, z: (x + 1.7) / 3.4, lambda x, y, z: 1 - (z + 0.61) / 1.22)
    lean(bm, 4)


BUTTONS = [(0.25 + 0.42 * c + 0.06 * r, -0.2 + 0.4 * r - 0.1 * (c == 1)) for r in range(2) for c in range(3)]


def plungers(bm):
    for x, z in BUTTONS:
        v, _ = added(bm, lambda: lathe(bm, [(0.0001, 0), (0.105, 0), (0.105, 0.05), (0.095, 0.066), (0.07, 0.06), (0.0001, 0.055)], n=28))
        place(bm, x, z, 0, 0.335, v)
    lean(bm, 4)


def button_rings(bm):
    for x, z in BUTTONS:
        v, _ = added(bm, lambda: lathe(bm, [(0.11, 0), (0.155, 0), (0.15, 0.025), (0.115, 0.03), (0.11, 0)], n=28))
        place(bm, x, z, 0, 0.335, v)
    v, _ = added(bm, lambda: lathe(bm, [(0.0001, 0), (0.24, 0), (0.235, 0.012), (0.0001, 0.016)], n=36))
    place(bm, -0.95, 0.02, 0, 0.335, v)
    lean(bm, 4)


piece("stick/box", stick_box)
piece("stick/top", stick_top, recalc_normals=False)
piece("stick/buttons", plungers)
piece("stick/rings", button_rings)
piece("stick/shaft", lambda bm: cylinder(bm, (-0.95, 0.33, 0.04), (-0.93, 0.86, 0.0), 0.034, 0.034, 16))
piece("stick/ball", lambda bm: bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=20, radius=0.17, matrix=Matrix.Translation(P(-0.925, 0.98, -0.005))))

# Cup, lid and straw
piece(
    "cup/body",
    lambda bm: (
        lathe(bm, [(0.0001, 0.02), (0.27, 0.02), (0.275, 0), (0.29, 0), (0.41, 1.32), (0.0001, 1.33)], n=56),
        image(bm, lambda x, y, z: (math.atan2(x, z) / (2 * math.pi)) % 1 if abs(x) > 1e-6 or z > 0 else 0.5, lambda x, y, z: y / 1.33),
    ),
)
piece("cup/lid", lambda bm: lathe(bm, [(0.415, 1.29), (0.435, 1.3), (0.435, 1.37), (0.41, 1.39), (0.37, 1.385), (0.35, 1.42), (0.0001, 1.42)], n=56))
piece("cup/straw", lambda bm: pipe(bm, [(0.02, 0.9, 0), (0.07, 1.5, 0), (0.1, 1.9, 0), (0.17, 2.02, 0), (0.36, 2.1, 0)], 0.032, 12))


# Tokens, in a small heap
def tokens(bm):
    for x, y, z in ((0, 0, 0), (0.02, 0.022, 0.01), (-0.01, 0.044, 0.0), (0.015, 0.066, 0.02), (0.31, 0, 0.1), (0.12, 0, 0.34), (-0.27, 0, 0.21), (0.29, 0.022, 0.13)):
        v, _ = added(bm, lambda: lathe(bm, [(0.0001, 0), (0.115, 0), (0.12, 0.004), (0.12, 0.018), (0.115, 0.022), (0.105, 0.019), (0.0001, 0.019)], n=28))
        place(bm, x, z, 0, y, v)


piece("tokens/coins", tokens)


# Two neon tubes along the wall, on either side of the monitor
def neon(y):
    def make(bm):
        for s in (-1, 1):
            pipe(bm, [(s * 7.5, y, 0.16), (s * 1.2, y, 0.16), (s * 0.95, y, 0.14), (s * 0.9, y, 0.02)], 0.045, 12, 4)

    return make


piece("neon/pink", neon(0.17))
piece("neon/blue", neon(-0.17))


def clips(bm):
    for s in (-1, 1):
        for x in (1.6, 3.1, 4.6, 6.1):
            for y in (0.17, -0.17):
                cylinder(bm, (s * x, y, 0), (s * x, y, 0.13), 0.03, 0.02, 10)


piece("neon/clips", clips)

export(OUTPUT)
