"""Ce que boitiers.py et decors.py ont en commun : des formes simples, et l'export.

Les mesures sont données dans le repère de la page (x à droite, y en haut, z vers la caméra), en
unités du tube (1 = 105 mm) ; P() les passe dans celui de Blender, et l'export glTF fait le
chemin inverse.
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Vector


def P(x, y, z):
    return Vector((x, -z, y))


def objet(nom, bm, centre=(0, 0, 0), sens=True):
    if sens:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(nom)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(nom, me)
    ob.location = P(*centre)
    bpy.context.collection.objects.link(ob)
    return ob


def contour(cx, cy, w, h, r, n=8):
    """Un rectangle aux coins ronds, dans le sens direct."""
    r = max(min(r, w, h), 1e-4)
    return [
        (cx + sx * (w - r) + r * math.cos(a), cy + sy * (h - r) + r * math.sin(a))
        for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1)))
        for a in (math.pi / 2 * (k + i / n) for i in range(n + 1))
    ]


def tendre(bm, anneaux, boucle=False):
    """Une peau d'un anneau de points au suivant, fermée aux deux bouts."""
    rangs = [[bm.verts.new(p) for p in a] for a in anneaux]
    if not boucle:
        bm.faces.new(rangs[0])
        bm.faces.new(rangs[-1])
    for a, b in zip(rangs, rangs[1:] + (rangs[:1] if boucle else [])):
        for i in range(len(a)):
            j = (i + 1) % len(a)
            bm.faces.new((a[i], a[j], b[j], b[i]))


def coque(bm, sections, coin, arrondi, n=5):
    """Une caisse. sections : (z, cx, cy, w, h) de l'avant vers l'arrière ; coin : rayon des
    quatre longues arêtes ; arrondi : celui des arêtes de l'avant et de l'arrière."""

    def bord(s, sens):
        z, cx, cy, w, h = s
        for i in range(n):
            a = math.pi / 2 * i / n
            e, d = arrondi * (1 - math.sin(a)), arrondi * (1 - math.cos(a))
            yield [P(x, y, z - sens * d) for x, y in contour(cx, cy, w - e, h - e, coin - e)]
            # d part de 0 : le bout reste à la cote demandée

    def rang(s, dz=0.0):
        z, cx, cy, w, h = s
        return [P(x, y, z + dz) for x, y in contour(cx, cy, w, h, coin)]

    tendre(
        bm,
        [
            *bord(sections[0], 1),
            rang(sections[0], -arrondi),
            *(rang(s) for s in sections[1:-1]),
            rang(sections[-1], arrondi),
            *reversed(list(bord(sections[-1], -1))),
        ],
    )


def pave(bm, c, d, r=0.0, tourne=0.0):
    """Une boîte de centre c et de demi-côtés d, arêtes arrondies, inclinée autour de x."""
    a = bmesh.ops.create_cube(bm, size=2)["verts"]
    m = Matrix.Translation(P(*c)) @ Matrix.Rotation(tourne, 4, "X") @ Matrix.Diagonal((d[0], d[2], d[1], 1))
    bmesh.ops.transform(bm, matrix=m, verts=a)
    if r:
        aretes = list({e for v in a for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=aretes, offset=r, segments=3, profile=0.5, affect="EDGES")


def cylindre(bm, a, b, ra, rb, n=24):
    """Un cône tronqué du point a au point b."""
    a, b = P(*a), P(*b)
    axe = b - a
    m = Matrix.Translation((a + b) / 2) @ axe.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=ra, radius2=rb, depth=axe.length, matrix=m)


def balayage(bm, chemin, section, boucle=False):
    """Promène une section (écart, z) le long d'un chemin (x, y)."""
    n, anneaux = len(chemin), []
    for i, (x, y) in enumerate(chemin):
        a = chemin[(i - 1) % n if boucle else max(i - 1, 0)]
        b = chemin[(i + 1) % n if boucle else min(i + 1, n - 1)]
        t = Vector((b[0] - a[0], b[1] - a[1])).normalized()
        anneaux.append([P(x + t.y * e, y - t.x * e, z) for e, z in section])
    tendre(bm, anneaux, boucle)


def finir(ob, creux=None, angle=40):
    """Perce, puis lisse les arrondis sans bomber les faces plates."""
    bpy.context.view_layer.objects.active = ob
    if creux:
        m = ob.modifiers.new("creux", "BOOLEAN")
        m.operation, m.solver, m.object = "DIFFERENCE", "EXACT", creux
        bpy.ops.object.modifier_apply(modifier="creux")
        bpy.data.objects.remove(creux)
    ob.data.shade_smooth()
    ob.data.set_sharp_from_angle(angle=math.radians(angle))
    ob.modifiers.new("normales", "WEIGHTED_NORMAL").keep_sharp = True
    bpy.ops.object.modifier_apply(modifier="normales")
    return ob


def piece(nom, faire, sens=True, **k):
    """sens=False garde l'orientation donnée aux faces : à préciser pour une feuille, qui n'a pas
    de dedans."""
    bm = bmesh.new()
    faire(bm)
    return finir(objet(nom, bm, sens=sens), **k)


def percage(faire):
    bm = bmesh.new()
    faire(bm)
    return objet("percage", bm)


def tour(bm, profil, centre=(0, 0, 0), n=48):
    """Une pièce tournée autour de la verticale. profil : (rayon, hauteur), de bout en bout."""
    x, y, z = centre
    tendre(
        bm,
        [
            [P(x + r * math.cos(a), y + h, z + r * math.sin(a)) for a in (2 * math.pi * i / n for i in range(n))]
            for r, h in profil
        ],
    )


def bague(bm, chemin, z, l, h):
    """Un jonc de largeur l et de hauteur h, posé sur la face z autour d'un contour."""
    a = l * 0.32
    balayage(bm, chemin, [(0, z - 0.004), (0, z + h - a), (a, z + h), (l - a, z + h), (l, z + h - a), (l, z - 0.004)], boucle=True)


def tuyau(bm, points, r, n=12, pas=8):
    """Un tube qui passe en douceur par ces points. r : rayon, ou (largeur, épaisseur)."""
    q = [P(*p) for p in points]
    q = [q[0] * 2 - q[1], *q, q[-1] * 2 - q[-2]]
    ligne = []
    for a, b, c, d in zip(q, q[1:], q[2:], q[3:]):
        for i in range(pas):
            t = i / pas
            ligne.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
    ligne.append(q[-2])
    larg, epais = r if isinstance(r, tuple) else (r, r)
    sens = (ligne[1] - ligne[0]).normalized()
    cote = sens.orthogonal().normalized()
    anneaux = []
    for i, p in enumerate(ligne):
        t = (ligne[min(i + 1, len(ligne) - 1)] - ligne[max(i - 1, 0)]).normalized()
        cote = (cote - t * cote.dot(t)).normalized()
        autre = t.cross(cote)
        anneaux.append([p + cote * larg * math.cos(a) + autre * epais * math.sin(a) for a in (2 * math.pi * k / n for k in range(n))])
    tendre(bm, anneaux)


def placer(bm, x, z, angle=0.0, y=0.0, verts=None):
    """Tourne autour de la verticale (en degrés), puis pose à cet endroit du bureau."""
    m = Matrix.Translation(P(x, y, z)) @ Matrix.Rotation(math.radians(angle), 4, "Z")
    bmesh.ops.transform(bm, matrix=m, verts=verts or bm.verts)


def image(bm, u, v, faces=None):
    """Dit quel endroit de l'image tombe sur chaque point : u et v sont des fonctions de (x, y, z).
    v va du bas (0) vers le haut (1) de l'image."""
    couche = bm.loops.layers.uv.verify()
    for f in faces or bm.faces:
        for c in f.loops:
            p = c.vert.co
            q = (p.x, p.z, -p.y)
            c[couche].uv = (u(*q), v(*q))


def exporter(sortie):
    bpy.ops.export_scene.gltf(
        filepath=sortie,
        export_format="GLB",
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="NONE",
        export_animations=False,
    )
    for ob in sorted(bpy.data.objects, key=lambda o: o.name):
        ouvertes = sum(1 for e in ob.data.edges if e.is_loose)
        print("PIECE", ob.name, len(ob.data.vertices), "sommets", ouvertes or "")
