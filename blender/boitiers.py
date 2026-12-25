"""Construit les modèles de la scène et les exporte dans src/scene/models.glb.

    blender --background --factory-startup --python blender/boitiers.py

Trois boîtiers : moniteur de bureau, téléviseur de salon, portable à poignée. Leurs mesures
communes avec la page (contours, boutons, voyant, bureau) sont dans src/scene/shapes.json ; ce
qui ne sert qu'ici est dans ce fichier.

Unités du tube : la demi-hauteur de l'écran vaut 1, soit 105 mm. Les mesures sont données dans
le repère de la page (x à droite, y en haut, z vers la caméra, façade en z = 0) ; P() les passe
dans celui de Blender, et l'export glTF fait le chemin inverse. La vitre et le bord intérieur du
cadre n'y sont pas : leur forme suit les réglages de courbure, src/scene/scene.ts les construit.

Un objet s'appelle « boîtier/pièce ». La page choisit la matière d'après la pièce (MATTER dans
scene.ts) ; les boutons gardent leur centre pour origine, afin de pouvoir tourner.
"""

import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.join(ICI, "../src/scene/models.glb")
with open(os.path.join(ICI, "../src/scene/shapes.json"), encoding="utf-8") as f:
    FORMES = json.load(f)
MUR = -3.6


def P(x, y, z):
    return Vector((x, -z, y))


# ── briques ──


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


def piece(nom, faire, **k):
    bm = bmesh.new()
    faire(bm)
    return finir(objet(nom, bm), **k)


def percage(faire):
    bm = bmesh.new()
    faire(bm)
    return objet("percage", bm)


# ── pièces communes ──


def bouton_rond(nom, x, y, r, saillie, nervures=36):
    """Un bouton cannelé sur sa collerette, et le trait qui dit où il pointe."""
    bm = bmesh.new()

    def anneau(rayon, z, creux):
        n = nervures * 4
        points = []
        for i in range(n):
            a, q = 2 * math.pi * i / n, rayon - creux * (i % 4 in (0, 1))
            points.append(P(q * math.cos(a), q * math.sin(a), z))
        return points

    s, c = saillie, r * 0.045
    tendre(
        bm,
        [
            anneau(r * 1.16, -0.01, 0),
            anneau(r * 1.16, s * 0.12, 0),
            anneau(r * 1.1, s * 0.2, 0),
            anneau(r, s * 0.24, c),
            anneau(r * 0.97, s * 0.9, c),
            anneau(r * 0.93, s * 0.98, c * 0.5),
            anneau(r * 0.86, s, 0),
        ],
    )
    finir(objet(nom, bm, (x, y, 0)), angle=30)
    bm = bmesh.new()
    pave(bm, (0, r * 0.55, s), (r * 0.06, r * 0.3, 0.002))
    finir(objet(nom + "-mark", bm, (x, y, 0)))


def commandes(nom, f, saillie):
    """Les boutons de shapes.json, chacun dans son creux ; rend les creux à percer."""
    creux = []
    for cle, (x, y, *t) in f["controls"].items():
        if cle == "bright":
            bouton_rond(f"{nom}/{cle}", x, y, t[0], saillie)
            continue
        if cle == "contrast":
            # le jumeau de l'autre : même maillage, écrit une seule fois dans le fichier
            for fin in ("", "-mark"):
                ob = bpy.data.objects.new(f"{nom}/{cle}{fin}", bpy.data.meshes[f"{nom}/bright{fin}"])
                ob.location = P(x, y, 0)
                bpy.context.collection.objects.link(ob)
            continue
        w, h = t if len(t) == 2 else (t[0], t[0])
        coin = 0.012 if len(t) == 2 else t[0]
        bm = bmesh.new()
        coque(bm, [(0.018, 0, 0, w, h), (-0.03, 0, 0, w, h)], coin, 0.007, 3)
        finir(objet(f"{nom}/{cle}", bm, (x, y, 0)))
        creux.append((x, y, w + 0.009, h + 0.009, coin + 0.009))
    x, y, r = f["led"]
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=10, radius=r * 0.94)
    bmesh.ops.scale(bm, vec=(1, 0.5, 1), verts=bm.verts)
    finir(objet(f"{nom}/led", bm, (x, y, 0)), angle=180)
    creux.append((x, y, r, r, r))

    def percer(bm):
        for x, y, w, h, c in creux:
            tendre(bm, [[P(*q, z) for q in contour(x, y, w, h, c, 6)] for z in (0.2, -0.045)])

    return percer


def ouverture(bm, f):
    w, h, r = f["outline"]
    tendre(bm, [[P(*q, z) for q in contour(0, 0, w, h, r, 16)] for z in (0.2, -0.6)])


def fentes(bm, cx, cy, w, h, pas, demi, fond, debout=True):
    """Des fentes de haut-parleur : debout, ou couchées."""
    n = int((w if debout else h) / pas)
    for i in range(-n, n + 1):
        if debout:
            pave(bm, (cx + i * pas, cy, 0), (demi, h, fond))
        else:
            pave(bm, (cx, cy + i * pas, 0), (w, demi, fond))


def fond(nom, cx, cy, w, h, z):
    """Le noir qu'on voit au fond des fentes."""
    piece(nom, lambda bm: pave(bm, (cx, cy, z), (w, h, 0.002)))


# ── les trois boîtiers ──


def moniteur(nom, f):
    cx, cy, w, h = f["box"]
    prof = f["depth"]
    etroit = 1 + 0.085 * (prof - 0.45)
    # le dessus descend vers l'arrière : les ouïes suivent sa pente
    dessus = lambda z: cy + h / (1 + 0.085 * max(0, -z - 0.45))
    pente = -math.atan((dessus(-1.0) - dessus(-2.5)) / 1.5)
    boutons = commandes(nom, f, 0.048)

    def creux(bm):
        ouverture(bm, f)
        boutons(bm)
        fentes(bm, -0.42, -1.35, 0.36, 0.085, 0.032, 0.0055, 0.035)
        # la rainure de la façade, et le joint entre la façade et la coque
        pave(bm, (cx, -1.155, 0), (w + 0.1, 0.005, 0.012))
        for s in (-1, 1):
            pave(bm, (cx + s * w, cy, -0.42), (0.012, h + 0.1, 0.006))
            pave(bm, (cx, cy + s * h, -0.42), (w + 0.1, 0.012, 0.006))
        for i in range(20):
            z = -1.0 - i * 0.075
            for s in (-1, 1):
                pave(bm, (cx + s * 0.5, dessus(z), z), (0.44, 0.045, 0.014), tourne=pente)

    piece(
        f"{nom}/case",
        lambda bm: coque(
            bm,
            [(0, cx, cy, w, h), (-0.45, cx, cy, w, h), (-prof, cx, cy, w / etroit, h / etroit)],
            0.085,
            0.06,
        ),
        creux=percage(creux),
    )
    fond(f"{nom}/grille", -0.42, -1.35, 0.37, 0.09, -0.034)
    piece(
        f"{nom}/vents",
        lambda bm: pave(bm, (cx, dessus(-1.71) - 0.043, -1.71), (0.96, 0.002, 0.8), tourne=pente),
    )
    bas = f["floor"]

    def pied(bm):
        coque(bm, [(-0.25, 0, bas + 0.035, 1.0, 0.035), (-2.05, 0, bas + 0.035, 1.0, 0.035)], 0.02, 0.02, 3)
        cylindre(bm, (0, bas + 0.06, -1.15), (0, cy - h + 0.03, -1.15), 0.78, 0.7, 64)

    piece(f"{nom}/stand", pied)


def televiseur(nom, f):
    cx, cy, w, h = f["box"]
    x0, y0, x1, y1 = f["plate"]
    px, py, pw, ph = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    boutons = commandes(nom, f, 0.11)

    def caisse(bm):
        ouverture(bm, f)
        tendre(bm, [[P(*q, z) for q in contour(px, py, pw + 0.004, ph + 0.004, 0.03)] for z in (0.2, -0.07)])

    def grille(bm):
        boutons(bm)
        fentes(bm, px, -0.55, 0.22, 0.34, 0.048, 0.013, 0.04, debout=False)

    piece(
        f"{nom}/case",
        lambda bm: coque(bm, [(0, cx, cy, w, h), (-f["depth"], cx, cy, w, h)], 0.06, 0.035),
        creux=percage(caisse),
    )
    piece(
        f"{nom}/panel",
        lambda bm: coque(bm, [(0.006, px, py, pw, ph), (-0.06, px, py, pw, ph)], 0.026, 0.006, 3),
        creux=percage(grille),
    )
    fond(f"{nom}/grille", px, -0.55, 0.23, 0.36, -0.038)
    # le dos : une cloche qui se resserre autour du col du tube
    piece(
        f"{nom}/back",
        lambda bm: coque(
            bm,
            [(-1.86, cx, cy, w - 0.12, h - 0.1), (-2.15, cx, cy, w - 0.14, h - 0.12), (-2.95, 0.1, cy, 0.9, 0.72)],
            0.15,
            0.05,
        ),
    )
    ow, oh, r = f["outline"]
    jonc = [(0.013 * math.cos(a), 0.003 + 0.013 * math.sin(a)) for a in (2 * math.pi * i / 10 for i in range(10))]
    piece(
        f"{nom}/trim",
        lambda bm: balayage(bm, contour(0, 0, ow + 0.012, oh + 0.012, r + 0.012, 16), jonc, True),
        angle=180,
    )

    def pieds(bm):
        for x in (cx - w + 0.28, cx + w - 0.28):
            for z in (-0.3, -1.6):
                s = 1 if x > cx else -1
                cylindre(bm, (x + s * 0.05, f["floor"], z), (x, cy - h + 0.02, z), 0.04, 0.075)

    piece(f"{nom}/feet", pieds)


def portable(nom, f):
    cx, cy, w, h = f["box"]
    boutons = commandes(nom, f, 0.045)

    def creux(bm):
        ouverture(bm, f)
        boutons(bm)
        fentes(bm, -0.32, -1.25, 0.36, 0.06, 0.028, 0.006, 0.035, debout=False)
        for s in (-1, 1):
            pave(bm, (cx + s * w, cy, -0.36), (0.012, h + 0.1, 0.006))
            pave(bm, (cx, cy + s * h, -0.36), (w + 0.1, 0.012, 0.006))

    piece(
        f"{nom}/case",
        lambda bm: coque(
            bm,
            [(0, cx, cy, w, h), (-0.7, cx, cy, w, h), (-1.3, cx, cy - 0.02, w * 0.93, h * 0.94), (-f["depth"], cx, cy - 0.08, w * 0.66, h * 0.7)],
            0.2,
            0.06,
        ),
        creux=percage(creux),
    )
    fond(f"{nom}/grille", -0.32, -1.25, 0.37, 0.075, -0.034)

    def poignee(bm):
        bas, haut, demi, r, n = 1.02, 1.42, 0.86, 0.2, 10
        arc = lambda sx, a0: [
            (sx * (demi - r) + r * math.cos(a), haut - r + r * math.sin(a))
            for a in (a0 + math.pi / 2 * i / n for i in range(n + 1))
        ]
        chemin = [(demi, bas), *arc(1, 0), *arc(-1, math.pi / 2), (-demi, bas)]
        balayage(bm, chemin, [(e, z - 0.75) for e, z in contour(0, 0, 0.035, 0.1, 0.03, 4)])

    piece(f"{nom}/handle", poignee)

    def antenne(bm):
        base, sens = Vector((1.0, 0.92, -1.45)), Vector((0.42, 0.9, 0)).normalized()
        d = 0.0
        for longueur, r in ((0.16, 0.034), (0.5, 0.019), (0.45, 0.014), (0.42, 0.01)):
            cylindre(bm, base + sens * d, base + sens * (d + longueur), r, r, 14)
            d += longueur
        bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.022,
                                  matrix=Matrix.Translation(P(*(base + sens * d))))

    piece(f"{nom}/antenna", antenne)

    def pieds(bm):
        for x in (-1.05, 1.05):
            pave(bm, (x, f["floor"] + 0.05, -0.28), (0.13, 0.05, 0.07), 0.012)
            pave(bm, (x * 0.8, f["floor"] + 0.17, -1.5), (0.13, 0.17, 0.07), 0.012)

    piece(f"{nom}/feet", pieds)


# ── la scène ──

bpy.ops.wm.read_factory_settings(use_empty=True)
moniteur("monitor", FORMES["monitor"])
televiseur("tv", FORMES["tv"])
portable("portable", FORMES["portable"])
# le bureau et le mur, posés à zéro : la page les met à la hauteur du boîtier
for nom, coins in (
    ("desk", [(-40, 0, 40), (40, 0, 40), (40, 0, MUR), (-40, 0, MUR)]),
    ("wall", [(-40, -1, MUR), (40, -1, MUR), (40, 40, MUR), (-40, 40, MUR)]),
):
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(P(*c)) for c in coins])
    objet(nom, bm, sens=False)

bpy.ops.export_scene.gltf(
    filepath=SORTIE,
    export_format="GLB",
    export_yup=True,
    export_normals=True,
    export_texcoords=False,
    export_materials="NONE",
    export_animations=False,
)
for ob in sorted(bpy.data.objects, key=lambda o: o.name):
    ouvertes = sum(1 for e in ob.data.edges if e.is_loose)
    print("PIECE", ob.name, len(ob.data.vertices), "sommets", ouvertes or "")
