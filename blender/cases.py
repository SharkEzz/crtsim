"""Builds the models of the scene and exports them to src/scene/models.glb.

    blender --background --factory-startup --python blender/cases.py

Three cases: desktop monitor, living-room television, portable with a handle. The measurements
they share with the page (outlines, knobs, light, desk) are in src/scene/shapes.json; what is
only used here is in this file.

Tube units: the half-height of the screen is 1, that is 105 mm. Measurements are given in the
page's frame (x to the right, y up, z towards the camera, front panel at z = 0); see
primitives.py, which also holds the simple shapes. The glass and the inner edge of the bezel are
not here: their shape follows the curvature settings, src/scene/scene.ts builds them.

An object is named "case/part". The page chooses the material from the part (MATTER in
scene.ts); the knobs keep their centre as origin, so that they can turn.
"""

import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from primitives import P, box, cutter, cylinder, export, finish, make_object, piece, rounded_rect, shell, skin, sweep

OUTPUT = os.path.join(HERE, "../src/scene/models.glb")
with open(os.path.join(HERE, "../src/scene/shapes.json"), encoding="utf-8") as f:
    SHAPES = json.load(f)
WALL = -3.6


# ── shared parts ──


def round_knob(name, x, y, r, protrusion, ridges=36):
    """A fluted knob on its collar, and the line that says where it points."""
    bm = bmesh.new()

    def ring(radius, z, groove):
        n = ridges * 4
        points = []
        for i in range(n):
            a, q = 2 * math.pi * i / n, radius - groove * (i % 4 in (0, 1))
            points.append(P(q * math.cos(a), q * math.sin(a), z))
        return points

    s, c = protrusion, r * 0.045
    skin(
        bm,
        [
            ring(r * 1.16, -0.01, 0),
            ring(r * 1.16, s * 0.12, 0),
            ring(r * 1.1, s * 0.2, 0),
            ring(r, s * 0.24, c),
            ring(r * 0.97, s * 0.9, c),
            ring(r * 0.93, s * 0.98, c * 0.5),
            ring(r * 0.86, s, 0),
        ],
    )
    finish(make_object(name, bm, (x, y, 0)), angle=30)
    bm = bmesh.new()
    box(bm, (0, r * 0.55, s), (r * 0.06, r * 0.3, 0.002))
    finish(make_object(name + "-mark", bm, (x, y, 0)))


def controls(name, f, protrusion):
    """The knobs and buttons of shapes.json, each in its hollow; returns the hollows to cut."""
    hollows = []
    for key, (x, y, *t) in f["controls"].items():
        if key == "bright":
            round_knob(f"{name}/{key}", x, y, t[0], protrusion)
            continue
        if key == "contrast":
            # the twin of the other: same mesh, written only once in the file
            for end in ("", "-mark"):
                ob = bpy.data.objects.new(f"{name}/{key}{end}", bpy.data.meshes[f"{name}/bright{end}"])
                ob.location = P(x, y, 0)
                bpy.context.collection.objects.link(ob)
            continue
        w, h = t if len(t) == 2 else (t[0], t[0])
        corner = 0.012 if len(t) == 2 else t[0]
        bm = bmesh.new()
        shell(bm, [(0.018, 0, 0, w, h), (-0.03, 0, 0, w, h)], corner, 0.007, 3)
        finish(make_object(f"{name}/{key}", bm, (x, y, 0)))
        hollows.append((x, y, w + 0.009, h + 0.009, corner + 0.009))
    x, y, r = f["led"]
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=10, radius=r * 0.94)
    bmesh.ops.scale(bm, vec=(1, 0.5, 1), verts=bm.verts)
    finish(make_object(f"{name}/led", bm, (x, y, 0)), angle=180)
    hollows.append((x, y, r, r, r))

    def cut(bm):
        for x, y, w, h, c in hollows:
            skin(bm, [[P(*q, z) for q in rounded_rect(x, y, w, h, c, 6)] for z in (0.2, -0.045)])

    return cut


def opening(bm, f):
    w, h, r = f["outline"]
    skin(bm, [[P(*q, z) for q in rounded_rect(0, 0, w, h, r, 16)] for z in (0.2, -0.6)])


def slots(bm, cx, cy, w, h, pitch, half, deep, upright=True):
    """Speaker slots: upright, or lying down."""
    n = int((w if upright else h) / pitch)
    for i in range(-n, n + 1):
        if upright:
            box(bm, (cx + i * pitch, cy, 0), (half, h, deep))
        else:
            box(bm, (cx, cy + i * pitch, 0), (w, half, deep))


def backing(name, cx, cy, w, h, z):
    """The black seen at the bottom of the slots."""
    piece(name, lambda bm: box(bm, (cx, cy, z), (w, h, 0.002)))


# ── the three cases ──


def monitor(name, f):
    cx, cy, w, h = f["box"]
    depth = f["depth"]
    narrow = 1 + 0.085 * (depth - 0.45)
    # the top slopes down towards the back: the vents follow its slope
    top = lambda z: cy + h / (1 + 0.085 * max(0, -z - 0.45))
    slope = -math.atan((top(-1.0) - top(-2.5)) / 1.5)
    buttons = controls(name, f, 0.048)

    def hollows(bm):
        opening(bm, f)
        buttons(bm)
        slots(bm, -0.42, -1.35, 0.36, 0.085, 0.032, 0.0055, 0.035)
        # the groove of the front panel, and the seam between the front panel and the shell
        box(bm, (cx, -1.155, 0), (w + 0.1, 0.005, 0.012))
        for s in (-1, 1):
            box(bm, (cx + s * w, cy, -0.42), (0.012, h + 0.1, 0.006))
            box(bm, (cx, cy + s * h, -0.42), (w + 0.1, 0.012, 0.006))
        for i in range(20):
            z = -1.0 - i * 0.075
            for s in (-1, 1):
                box(bm, (cx + s * 0.5, top(z), z), (0.44, 0.045, 0.014), tilt=slope)

    piece(
        f"{name}/case",
        lambda bm: shell(
            bm,
            [(0, cx, cy, w, h), (-0.45, cx, cy, w, h), (-depth, cx, cy, w / narrow, h / narrow)],
            0.085,
            0.06,
        ),
        hollow=cutter(hollows),
    )
    backing(f"{name}/grille", -0.42, -1.35, 0.37, 0.09, -0.034)
    piece(
        f"{name}/vents",
        lambda bm: box(bm, (cx, top(-1.71) - 0.043, -1.71), (0.96, 0.002, 0.8), tilt=slope),
    )
    low = f["floor"]

    def stand(bm):
        shell(bm, [(-0.25, 0, low + 0.035, 1.0, 0.035), (-2.05, 0, low + 0.035, 1.0, 0.035)], 0.02, 0.02, 3)
        cylinder(bm, (0, low + 0.06, -1.15), (0, cy - h + 0.03, -1.15), 0.78, 0.7, 64)

    piece(f"{name}/stand", stand)


def television(name, f):
    cx, cy, w, h = f["box"]
    x0, y0, x1, y1 = f["plate"]
    px, py, pw, ph = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    buttons = controls(name, f, 0.11)

    def cabinet(bm):
        opening(bm, f)
        skin(bm, [[P(*q, z) for q in rounded_rect(px, py, pw + 0.004, ph + 0.004, 0.03)] for z in (0.2, -0.07)])

    def grille(bm):
        buttons(bm)
        slots(bm, px, -0.55, 0.22, 0.34, 0.048, 0.013, 0.04, upright=False)

    piece(
        f"{name}/case",
        lambda bm: shell(bm, [(0, cx, cy, w, h), (-f["depth"], cx, cy, w, h)], 0.06, 0.035),
        hollow=cutter(cabinet),
    )
    piece(
        f"{name}/panel",
        lambda bm: shell(bm, [(0.006, px, py, pw, ph), (-0.06, px, py, pw, ph)], 0.026, 0.006, 3),
        hollow=cutter(grille),
    )
    backing(f"{name}/grille", px, -0.55, 0.23, 0.36, -0.038)
    # the back: a bell that narrows around the neck of the tube
    piece(
        f"{name}/back",
        lambda bm: shell(
            bm,
            [(-1.86, cx, cy, w - 0.12, h - 0.1), (-2.15, cx, cy, w - 0.14, h - 0.12), (-2.95, 0.1, cy, 0.9, 0.72)],
            0.15,
            0.05,
        ),
    )
    ow, oh, r = f["outline"]
    trim = [(0.013 * math.cos(a), 0.003 + 0.013 * math.sin(a)) for a in (2 * math.pi * i / 10 for i in range(10))]
    piece(
        f"{name}/trim",
        lambda bm: sweep(bm, rounded_rect(0, 0, ow + 0.012, oh + 0.012, r + 0.012, 16), trim, True),
        angle=180,
    )

    def feet(bm):
        for x in (cx - w + 0.28, cx + w - 0.28):
            for z in (-0.3, -1.6):
                s = 1 if x > cx else -1
                cylinder(bm, (x + s * 0.05, f["floor"], z), (x, cy - h + 0.02, z), 0.04, 0.075)

    piece(f"{name}/feet", feet)


def portable(name, f):
    cx, cy, w, h = f["box"]
    buttons = controls(name, f, 0.045)

    def hollows(bm):
        opening(bm, f)
        buttons(bm)
        slots(bm, -0.32, -1.25, 0.36, 0.06, 0.028, 0.006, 0.035, upright=False)
        for s in (-1, 1):
            box(bm, (cx + s * w, cy, -0.36), (0.012, h + 0.1, 0.006))
            box(bm, (cx, cy + s * h, -0.36), (w + 0.1, 0.012, 0.006))

    piece(
        f"{name}/case",
        lambda bm: shell(
            bm,
            [(0, cx, cy, w, h), (-0.7, cx, cy, w, h), (-1.3, cx, cy - 0.02, w * 0.93, h * 0.94), (-f["depth"], cx, cy - 0.08, w * 0.66, h * 0.7)],
            0.2,
            0.06,
        ),
        hollow=cutter(hollows),
    )
    backing(f"{name}/grille", -0.32, -1.25, 0.37, 0.075, -0.034)

    def handle(bm):
        low, high, half, r, n = 1.02, 1.42, 0.86, 0.2, 10
        arc = lambda sx, a0: [
            (sx * (half - r) + r * math.cos(a), high - r + r * math.sin(a))
            for a in (a0 + math.pi / 2 * i / n for i in range(n + 1))
        ]
        path = [(half, low), *arc(1, 0), *arc(-1, math.pi / 2), (-half, low)]
        sweep(bm, path, [(e, z - 0.75) for e, z in rounded_rect(0, 0, 0.035, 0.1, 0.03, 4)])

    piece(f"{name}/handle", handle)

    def antenna(bm):
        base, heading = Vector((1.0, 0.92, -1.45)), Vector((0.42, 0.9, 0)).normalized()
        d = 0.0
        for length, r in ((0.16, 0.034), (0.5, 0.019), (0.45, 0.014), (0.42, 0.01)):
            cylinder(bm, base + heading * d, base + heading * (d + length), r, r, 14)
            d += length
        bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.022,
                                  matrix=Matrix.Translation(P(*(base + heading * d))))

    piece(f"{name}/antenna", antenna)

    def feet(bm):
        for x in (-1.05, 1.05):
            box(bm, (x, f["floor"] + 0.05, -0.28), (0.13, 0.05, 0.07), 0.012)
            box(bm, (x * 0.8, f["floor"] + 0.17, -1.5), (0.13, 0.17, 0.07), 0.012)

    piece(f"{name}/feet", feet)


# ── the scene ──

bpy.ops.wm.read_factory_settings(use_empty=True)
monitor("monitor", SHAPES["monitor"])
television("tv", SHAPES["tv"])
portable("portable", SHAPES["portable"])
# the desk and the wall, placed at zero: the page moves them to the height of the case
for name, corners in (
    ("desk", [(-40, 0, 40), (40, 0, 40), (40, 0, WALL), (-40, 0, WALL)]),
    ("wall", [(-40, -1, WALL), (40, -1, WALL), (40, 40, WALL), (-40, 40, WALL)]),
):
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(P(*c)) for c in corners])
    make_object(name, bm, recalc_normals=False)

export(OUTPUT)
