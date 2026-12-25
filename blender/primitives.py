"""What cases.py and decor.py share: simple shapes, and the export.

Measurements are given in the page's frame (x to the right, y up, z towards the camera), in
tube units (1 = 105 mm); P() turns them into Blender's, and the glTF export does the reverse
trip.
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Vector


def P(x, y, z):
    return Vector((x, -z, y))


def make_object(name, bm, centre=(0, 0, 0), recalc_normals=True):
    if recalc_normals:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.location = P(*centre)
    bpy.context.collection.objects.link(ob)
    return ob


def rounded_rect(cx, cy, w, h, r, n=8):
    """A rectangle with round corners, counter-clockwise."""
    r = max(min(r, w, h), 1e-4)
    return [
        (cx + sx * (w - r) + r * math.cos(a), cy + sy * (h - r) + r * math.sin(a))
        for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1)))
        for a in (math.pi / 2 * (k + i / n) for i in range(n + 1))
    ]


def skin(bm, rings, loop=False):
    """A skin from one ring of points to the next, closed at both ends."""
    rows = [[bm.verts.new(p) for p in a] for a in rings]
    if not loop:
        bm.faces.new(rows[0])
        bm.faces.new(rows[-1])
    for a, b in zip(rows, rows[1:] + (rows[:1] if loop else [])):
        for i in range(len(a)):
            j = (i + 1) % len(a)
            bm.faces.new((a[i], a[j], b[j], b[i]))


def shell(bm, sections, corner, rounding, n=5):
    """A box-like body. sections: (z, cx, cy, w, h) from front to back; corner: radius of the
    four long edges; rounding: radius of the front and back edges."""

    def end(s, way):
        z, cx, cy, w, h = s
        for i in range(n):
            a = math.pi / 2 * i / n
            e, d = rounding * (1 - math.sin(a)), rounding * (1 - math.cos(a))
            yield [P(x, y, z - way * d) for x, y in rounded_rect(cx, cy, w - e, h - e, corner - e)]
            # d starts from 0: the end stays at the requested measurement

    def ring(s, dz=0.0):
        z, cx, cy, w, h = s
        return [P(x, y, z + dz) for x, y in rounded_rect(cx, cy, w, h, corner)]

    skin(
        bm,
        [
            *end(sections[0], 1),
            ring(sections[0], -rounding),
            *(ring(s) for s in sections[1:-1]),
            ring(sections[-1], rounding),
            *reversed(list(end(sections[-1], -1))),
        ],
    )


def box(bm, c, d, r=0.0, tilt=0.0):
    """A box of centre c and half-sides d, rounded edges, tilted around x."""
    a = bmesh.ops.create_cube(bm, size=2)["verts"]
    m = Matrix.Translation(P(*c)) @ Matrix.Rotation(tilt, 4, "X") @ Matrix.Diagonal((d[0], d[2], d[1], 1))
    bmesh.ops.transform(bm, matrix=m, verts=a)
    if r:
        edges = list({e for v in a for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=r, segments=3, profile=0.5, affect="EDGES")


def cylinder(bm, a, b, ra, rb, n=24):
    """A truncated cone from point a to point b."""
    a, b = P(*a), P(*b)
    axis = b - a
    m = Matrix.Translation((a + b) / 2) @ axis.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=ra, radius2=rb, depth=axis.length, matrix=m)


def sweep(bm, path, section, loop=False):
    """Moves a section (offset, z) along a path (x, y)."""
    n, rings = len(path), []
    for i, (x, y) in enumerate(path):
        a = path[(i - 1) % n if loop else max(i - 1, 0)]
        b = path[(i + 1) % n if loop else min(i + 1, n - 1)]
        t = Vector((b[0] - a[0], b[1] - a[1])).normalized()
        rings.append([P(x + t.y * e, y - t.x * e, z) for e, z in section])
    skin(bm, rings, loop)


def finish(ob, hollow=None, angle=40):
    """Cuts the holes, then smooths the roundings without bulging the flat faces."""
    bpy.context.view_layer.objects.active = ob
    if hollow:
        m = ob.modifiers.new("hollow", "BOOLEAN")
        m.operation, m.solver, m.object = "DIFFERENCE", "EXACT", hollow
        bpy.ops.object.modifier_apply(modifier="hollow")
        bpy.data.objects.remove(hollow)
    ob.data.shade_smooth()
    ob.data.set_sharp_from_angle(angle=math.radians(angle))
    ob.modifiers.new("normals", "WEIGHTED_NORMAL").keep_sharp = True
    bpy.ops.object.modifier_apply(modifier="normals")
    return ob


def piece(name, make, recalc_normals=True, **k):
    """recalc_normals=False keeps the orientation given to the faces: to be set for a sheet, which
    has no inside."""
    bm = bmesh.new()
    make(bm)
    return finish(make_object(name, bm, recalc_normals=recalc_normals), **k)


def cutter(make):
    bm = bmesh.new()
    make(bm)
    return make_object("cutter", bm)


def lathe(bm, profile, centre=(0, 0, 0), n=48):
    """A part turned around the vertical. profile: (radius, height), from one end to the other."""
    x, y, z = centre
    skin(
        bm,
        [
            [P(x + r * math.cos(a), y + h, z + r * math.sin(a)) for a in (2 * math.pi * i / n for i in range(n))]
            for r, h in profile
        ],
    )


def bead(bm, path, z, l, h):
    """A raised ring of width l and height h, laid on face z around an outline."""
    a = l * 0.32
    sweep(bm, path, [(0, z - 0.004), (0, z + h - a), (a, z + h), (l - a, z + h), (l, z + h - a), (l, z - 0.004)], loop=True)


def pipe(bm, points, r, n=12, steps=8):
    """A tube that runs smoothly through these points. r: radius, or (width, thickness)."""
    q = [P(*p) for p in points]
    q = [q[0] * 2 - q[1], *q, q[-1] * 2 - q[-2]]
    line = []
    for a, b, c, d in zip(q, q[1:], q[2:], q[3:]):
        for i in range(steps):
            t = i / steps
            line.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
    line.append(q[-2])
    width, thick = r if isinstance(r, tuple) else (r, r)
    heading = (line[1] - line[0]).normalized()
    side = heading.orthogonal().normalized()
    rings = []
    for i, p in enumerate(line):
        t = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
        side = (side - t * side.dot(t)).normalized()
        other = t.cross(side)
        rings.append([p + side * width * math.cos(a) + other * thick * math.sin(a) for a in (2 * math.pi * k / n for k in range(n))])
    skin(bm, rings)


def place(bm, x, z, angle=0.0, y=0.0, verts=None):
    """Turns around the vertical (in degrees), then puts down at this spot of the desk."""
    m = Matrix.Translation(P(x, y, z)) @ Matrix.Rotation(math.radians(angle), 4, "Z")
    bmesh.ops.transform(bm, matrix=m, verts=verts or bm.verts)


def image(bm, u, v, faces=None):
    """Says which spot of the picture falls on each point: u and v are functions of (x, y, z).
    v goes from the bottom (0) to the top (1) of the picture."""
    layer = bm.loops.layers.uv.verify()
    for f in faces or bm.faces:
        for c in f.loops:
            p = c.vert.co
            q = (p.x, p.z, -p.y)
            c[layer].uv = (u(*q), v(*q))


def export(target):
    bpy.ops.export_scene.gltf(
        filepath=target,
        export_format="GLB",
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="NONE",
        export_animations=False,
    )
    for ob in sorted(bpy.data.objects, key=lambda o: o.name):
        loose = sum(1 for e in ob.data.edges if e.is_loose)
        print("PIECE", ob.name, len(ob.data.vertices), "vertices", loose or "")
