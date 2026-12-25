"""Construit les objets de la pièce et les exporte dans src/scene/decors.glb.

    blender --background --factory-startup --python blender/decors.py

Un objet s'appelle « groupe/pièce ». Chaque groupe est fait autour de son propre pied, posé à
y = 0 ; ce qui s'accroche au mur a le dos à z = 0. C'est src/scene/decor.ts qui choisit où le
poser, sa couleur et ce qui est imprimé dessus : image() dit seulement où tombe l'impression.
Les touches du clavier viennent de src/scene/keys.json, que la page lit aussi pour leurs lettres.
"""

import json
import math
import os
import sys

import bmesh
import bpy

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)
from briques import (  # noqa: E402
    P,
    Matrix,
    Vector,
    bague,
    contour,
    cylindre,
    exporter,
    image,
    pave,
    percage,
    piece,
    placer,
    tendre,
    tour,
    tuyau,
)

SORTIE = os.path.join(ICI, "..", "src", "scene", "decors.glb")
CLAVIER = json.load(open(os.path.join(ICI, "..", "src", "scene", "keys.json")))

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()


def penche(bm, angle, verts=None):
    """Incline autour de x, en degrés : l'arrière monte."""
    bmesh.ops.transform(bm, matrix=Matrix.Rotation(math.radians(angle), 4, "X"), verts=verts or bm.verts)


def nouveaux(bm, faire):
    """Les points et les faces que faire() ajoute."""
    v, f = set(bm.verts), set(bm.faces)
    faire()
    return [x for x in bm.verts if x not in v], [x for x in bm.faces if x not in f]


# ───────────────────────── Bureau ─────────────────────────

# Clavier : fait à plat, l'avant à z = +, puis incliné.
PAS = CLAVIER["pitch"]
LARGE = CLAVIER["blocks"]["pad"][0] + CLAVIER["blocks"]["pad"][1]
X0, Z0 = -LARGE * PAS / 2, -CLAVIER["rows"] * PAS / 2
BORD_X, BORD_Z = 0.13, 0.17
SOCLE = 0.2


def place(bloc, x, rang, w, h):
    """Centre et demi-côtés d'une touche."""
    gx = CLAVIER["blocks"][bloc][0]
    return X0 + (gx + x + w / 2) * PAS, Z0 + (rang + h / 2) * PAS, w * PAS / 2, h * PAS / 2


def lettres(bm):
    image(
        bm,
        lambda x, y, z: (x - X0) / (LARGE * PAS),
        lambda x, y, z: 1 - (z - Z0) / (CLAVIER["rows"] * PAS),
    )


def touches(grises):
    def faire(bm):
        for bloc, x, rang, w, h, _, *gris in CLAVIER["keys"]:
            if bool(gris) != grises:
                continue
            cx, cz, dw, dh = place(bloc, x, rang, w, h)
            # les rangs du fond sont plus hauts, comme sur un vrai clavier
            haut = SOCLE + 0.115 + 0.012 * abs(2.4 - rang)
            anneaux = []
            for e, r, y, dz in (
                (0.006, 0.012, SOCLE - 0.05, 0),
                (0.008, 0.014, SOCLE + 0.02, 0),
                (0.026, 0.02, haut - 0.008, -0.006),
                (0.031, 0.018, haut, -0.006),
                (0.05, 0.012, haut - 0.006, -0.006),
            ):
                anneaux.append([P(px, y, pz + dz) for px, pz in contour(cx, cz, dw - e, dh - e, r, 2)])
            tendre(bm, anneaux)
        lettres(bm)
        penche(bm, 5)

    return faire


def clavier(bm):
    pave(bm, (0, SOCLE / 2 + 0.015, 0), (LARGE * PAS / 2 + BORD_X, SOCLE / 2, 2.5 * PAS + BORD_Z), 0.035)
    # le fond est plus haut : une cale sous l'arrière
    pave(bm, (0, 0.0, -0.45), (LARGE * PAS / 2 + BORD_X - 0.06, 0.04, 0.12), 0.01)
    penche(bm, 5)


def logements(bm):
    for x, w in CLAVIER["blocks"].values():
        c = X0 + (x + w / 2) * PAS
        pave(bm, (c, SOCLE + 0.02, 0), (w * PAS / 2 + 0.006, 0.09, 2.5 * PAS + 0.006), 0.012)
    penche(bm, 5)


piece("keyboard/case", clavier, creux=percage(logements))
piece("keyboard/keys", touches(False), angle=50)
piece("keyboard/mods", touches(True), angle=50)
piece(
    "keyboard/cable",
    lambda bm: tuyau(
        bm,
        [(0.9, 0.16, -0.55), (0.9, 0.1, -0.78), (0.82, 0.03, -1.0), (0.62, 0.03, -1.35), (0.7, 0.03, -1.8), (0.7, 0.03, -2.6)],
        0.028,
        8,
    ),
)

# Tasse
piece(
    "mug/body",
    lambda bm: (
        tour(
            bm,
            [
                (0.24, 0.0), (0.28, 0.0), (0.3, 0.02), (0.33, 0.06), (0.385, 0.14), (0.395, 0.24), (0.395, 0.88),
                (0.392, 0.905), (0.38, 0.915), (0.368, 0.905), (0.36, 0.86), (0.355, 0.2), (0.3, 0.1), (0.0001, 0.09),
            ],
        ),
        tuyau(bm, [(0.37, 0.74, 0), (0.52, 0.77, 0), (0.655, 0.66, 0), (0.67, 0.45, 0), (0.56, 0.26, 0), (0.37, 0.2, 0)], (0.062, 0.035), 12),
        image(bm, lambda x, y, z: 0.5, lambda x, y, z: y / 0.915),
    ),
)
piece("mug/coffee", lambda bm: tour(bm, [(0.0001, 0.6), (0.357, 0.6), (0.357, 0.74), (0.34, 0.732), (0.0001, 0.73)]))


# Trois manuels dans leurs coffrets de toile, dos vers nous ; le dernier s'appuie sur les autres
def manuels(bm):
    x, total = 0.0, 1.62
    for i, (w, h, d) in enumerate(((0.5, 2.24, 1.62), (0.42, 2.24, 1.62), (0.56, 2.24, 1.62))):
        def un():
            pave(bm, (x + w / 2, h / 2, -d / 2), (w / 2 - 0.004, h / 2, d / 2), 0.022)
        v, f = nouveaux(bm, un)
        image(bm, lambda px, y, z: px / total, lambda px, y, z: y / 2.24, f)
        if i == 2:
            # pivote sur son arête du bas, puis vient toucher le voisin
            a = math.radians(7)
            m = Matrix.Translation(P(x + w + 0.03, 0, 0)) @ Matrix.Rotation(-a, 4, "Y") @ Matrix.Translation(-P(x + w, 0, 0))
            bmesh.ops.transform(bm, matrix=m, verts=v)
            bas = min(p.co.z for p in v)
            for p in v:
                p.co.z -= bas
                p.co.x += 0.255
        x += w
    placer(bm, -0.81, 0)


piece("manuals/books", manuels)


# Disquettes de 5,25 pouces : une sur l'autre, la première sort de sa pochette
def disquette(x, z, angle, y, part):
    def faire(bm):
        c = 0.633
        v, f = nouveaux(bm, lambda: pave(bm, (0, 0.008, 0), (c, 0.008, c), 0.004))
        image(bm, lambda px, py, pz: (part + (px + c) / (2 * c)) / 2, lambda px, py, pz: 1 - (pz + c) / (2 * c), f)
        placer(bm, x, z, angle, y, v)

    return faire


def disquettes(bm):
    disquette(0, 0, 9, 0.0, 0)(bm)
    disquette(0.16, 0.2, -14, 0.018, 1)(bm)


piece("floppies/jacket", disquettes)

# Crayon, couché le long de x
piece(
    "pencil/body",
    lambda bm: (
        cylindre(bm, (-0.62, 0.036, 0), (0.62, 0.036, 0), 0.036, 0.036, 6),
        cylindre(bm, (-0.8, 0.036, 0), (-0.62, 0.036, 0), 0.004, 0.034, 12),
        cylindre(bm, (0.62, 0.036, 0), (0.82, 0.036, 0), 0.034, 0.034, 12),
        image(bm, lambda x, y, z: (x + 0.8) / 1.62, lambda x, y, z: 0.5),
    ),
    angle=30,
)

# Lampe articulée : pied, deux bras, abat-jour tourné vers le bas et la gauche
COUDE, TETE = (0.42, 1.72, -0.3), (-0.42, 3.3, 0.3)
VISE = (-0.5, -0.8, 0.33)


def tourne_vers(bm, verts, origine, sens):
    """Amène l'axe vertical d'une pièce sur une direction, puis pose son origine à un endroit."""
    q = P(*sens).normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(P(*origine)) @ q, verts=verts)


def bras(bm):
    tour(bm, [(0.0001, 0), (0.7, 0), (0.72, 0.02), (0.72, 0.08), (0.69, 0.115), (0.2, 0.15), (0.1, 0.18), (0.08, 0.3), (0.0001, 0.3)], n=64)
    for e in (-0.055, 0.055):
        cylindre(bm, (0, 0.25, e), (COUDE[0], COUDE[1], COUDE[2] + e), 0.022, 0.022, 12)
        cylindre(bm, (COUDE[0], COUDE[1], COUDE[2] + e), (TETE[0], TETE[1], TETE[2] + e), 0.022, 0.022, 12)
    for c in (COUDE, TETE):
        cylindre(bm, (c[0], c[1], c[2] - 0.1), (c[0], c[1], c[2] + 0.1), 0.06, 0.06, 20)


def ressorts(bm):
    for a, b, d in (((0, 0.3, 0), COUDE, 0.09), (COUDE, TETE, 0.09)):
        q = [tuple(a[i] + (b[i] - a[i]) * t for i in range(3)) for t in (0.08, 0.42)]
        cylindre(bm, (q[0][0] + d, q[0][1], q[0][2]), (q[1][0] + d * 0.6, q[1][1], q[1][2]), 0.032, 0.032, 12)


def abat(profil):
    def faire(bm):
        v, _ = nouveaux(bm, lambda: tour(bm, profil, n=48))
        tourne_vers(bm, v, TETE, VISE)

    return faire


piece("lamp/arm", bras)
piece("lamp/spring", ressorts)
piece(
    "lamp/shade",
    abat([
        (0.0001, -0.32), (0.13, -0.32), (0.17, -0.29), (0.19, -0.1), (0.24, 0.02), (0.42, 0.2), (0.56, 0.42), (0.62, 0.62),
        (0.63, 0.635), (0.61, 0.63), (0.6, 0.6),
    ]),
)
piece("lamp/inner", abat([(0.0001, 0.02), (0.2, 0.06), (0.39, 0.22), (0.53, 0.43), (0.595, 0.61), (0.61, 0.62)]))
piece("lamp/bulb", abat([(0.0001, 0.06), (0.08, 0.08), (0.1, 0.18), (0.17, 0.3), (0.185, 0.38), (0.15, 0.48), (0.08, 0.53), (0.0001, 0.545)]))


# Affiches : du papier fixé au mur, un peu décollé en bas
def affiche(w, h, epais=0.012):
    def faire(bm):
        n = 10
        for k in range(n):
            y0, y1 = -h + 2 * h * k / n, -h + 2 * h * (k + 1) / n
            e = [epais + 0.05 * ((h - y) / (2 * h)) ** 3 for y in (y0, y1)]
            bm.faces.new([bm.verts.new(P(*p)) for p in ((-w, y0, e[0]), (w, y0, e[0]), (w, y1, e[1]), (-w, y1, e[1]))])
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        image(bm, lambda x, y, z: (x + w) / (2 * w), lambda x, y, z: (y + h) / (2 * h))

    return faire


piece("poster/sheet", affiche(0.98, 1.4), sens=False)
piece("calendar/sheet", affiche(0.78, 1.12, 0.03), sens=False)
piece("calendar/bar", lambda bm: pave(bm, (0, 1.12, 0.03), (0.8, 0.035, 0.03), 0.01))
piece("flyer/sheet", affiche(0.86, 1.2), sens=False)

# ───────────────────────── Salon ─────────────────────────


# Cassettes VHS empilées de travers, dos vers nous
def cassettes(bm):
    for i, (angle, dx) in enumerate(((3, 0.0), (-6, 0.05), (10, -0.06), (1, 0.02))):
        w, h, d = 0.98, 0.262, 0.54
        v, f = nouveaux(bm, lambda: pave(bm, (0, h / 2, 0), (w, h / 2 - 0.003, d), 0.02))
        image(bm, lambda x, y, z: (x + w) / (2 * w), lambda x, y, z: (i + y / h) / 4, f)
        placer(bm, dx, 0, angle, i * h, v)


piece("tapes/boxes", cassettes)

piece(
    "remote/body",
    lambda bm: (pave(bm, (0, 0.105, 0), (0.27, 0.095, 0.86), 0.045), image(bm, lambda x, y, z: (x + 0.27) / 0.54, lambda x, y, z: 1 - (z + 0.86) / 1.72)),
)


def boutons_tele(bm):
    for r in range(4):
        for c in range(3):
            pave(bm, (-0.14 + 0.14 * c, 0.21, -0.32 + 0.15 * r), (0.045, 0.02, 0.045), 0.01)
    for c in (-0.1, 0.1):
        for r in range(2):
            pave(bm, (c, 0.21, 0.36 + 0.17 * r), (0.065, 0.02, 0.05), 0.012)
    cylindre(bm, (-0.14, 0.19, -0.6), (-0.14, 0.235, -0.6), 0.05, 0.045, 20)


piece("remote/buttons", boutons_tele)


# Photo dans son cadre, sur un pied : penchée en arrière
def cadre(bm):
    w, h, e = 0.72, 0.92, 0.1
    c = [(contour(0, h, w, h, 0.02, 2), z) for z in (0.0, 0.085, 0.1)]
    i = [(contour(0, h, w - e, h - e, 0.005, 2), z) for z in (0.09, 0.055)]
    tendre(bm, [[P(x, y, z) for x, y in q] for q, z in (*c, *i)])
    pave(bm, (0, 0.55, -0.3), (0.16, 0.62, 0.015), 0.005, -0.42)
    penche(bm, 9)


def photo(bm):
    w, h = 0.63, 0.83
    bm.faces.new([bm.verts.new(P(x, 0.92 + y, 0.062)) for x, y in ((-w, -h), (w, -h), (w, h), (-w, h))])
    image(bm, lambda x, y, z: (x + w) / (2 * w), lambda x, y, z: (y - 0.92 + h) / (2 * h))
    penche(bm, 9)


piece("photo/frame", cadre)
piece("photo/print", photo, sens=False)

# Lampe de salon : pied de céramique, abat-jour de tissu
piece(
    "tablelamp/base",
    lambda bm: tour(
        bm,
        [
            (0.0001, 0), (0.44, 0), (0.46, 0.03), (0.44, 0.08), (0.36, 0.13), (0.4, 0.25), (0.56, 0.5), (0.61, 0.8),
            (0.54, 1.12), (0.34, 1.4), (0.17, 1.56), (0.13, 1.66), (0.15, 1.72), (0.0001, 1.73),
        ],
        n=64,
    ),
)
piece("tablelamp/stem", lambda bm: cylindre(bm, (0, 1.7, 0), (0, 2.25, 0), 0.045, 0.045, 16))
piece(
    "tablelamp/shade",
    lambda bm: tour(bm, [(1.02, 2.02), (1.03, 2.02), (1.03, 2.06), (0.7, 3.36), (0.7, 3.4), (0.69, 3.4), (0.69, 3.36), (1.015, 2.06), (1.02, 2.02)], n=72),
)

# ───────────────────────── Dans toutes les pièces ─────────────────────────

# Modem : un fourreau d'aluminium, une façade noire et ses voyants. Les mesures de la façade
# viennent de src/scene/modem.json, que la page lit aussi pour l'impression et la lumière.
MODEM = json.load(open(os.path.join(ICI, "..", "src", "scene", "modem.json")))
MX, MY, MZ = MODEM["size"]


def pieds(bm):
    for x in (-0.44, 0.44):
        for z in (-0.5, 0.5):
            cylindre(bm, (x, 0, z), (x, 0.04, z), 0.045, 0.05, 20)


def facade(bm):
    x0, y0, x1, y1 = MODEM["front"]
    z = MZ + 0.0365
    bm.faces.new([bm.verts.new(P(x, y, z)) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))])
    image(bm, lambda x, y, z: (x - x0) / (x1 - x0), lambda x, y, z: (y - y0) / (y1 - y0))


def fils(bm):
    # le téléphone et l'ordinateur
    tuyau(bm, [(-0.3, 0.2, -0.66), (-0.3, 0.18, -0.85), (-0.34, 0.04, -1.05), (-0.5, 0.03, -1.5), (-0.4, 0.03, -2.4)], 0.018, 8)
    tuyau(bm, [(0.2, 0.2, -0.66), (0.2, 0.18, -0.9), (0.16, 0.06, -1.15), (-0.1, 0.045, -1.6), (-0.2, 0.045, -2.4)], 0.04, 10)


# Annuaire, le dos vers l'avant : il relève le modem, dont le clavier cacherait les voyants
def couverture(bm):
    for y in (0.012, 0.298):
        pave(bm, (0, y, 0), (0.67, 0.012, 0.75), 0.005)
    pave(bm, (0, 0.155, 0.75), (0.67, 0.155, 0.014), 0.008)


def tranche(bm):
    bm.faces.new([bm.verts.new(P(x, y, 0.7655)) for x, y in ((-0.66, 0.01), (0.66, 0.01), (0.66, 0.3), (-0.66, 0.3))])
    image(bm, lambda x, y, z: (x + 0.66) / 1.32, lambda x, y, z: (y - 0.01) / 0.29)


piece("directory/cover", couverture)
piece("directory/pages", lambda bm: pave(bm, (0, 0.155, 0), (0.65, 0.133, 0.735), 0.004))
piece("directory/spine", tranche, sens=False)

piece("modem/case", lambda bm: pave(bm, (0, 0.03 + MY, 0), (MX, MY, MZ), 0.035))
piece("modem/front", lambda bm: pave(bm, (0, 0.03 + MY, MZ + 0.005), (MX + 0.008, MY + 0.008, 0.03), 0.02))
piece("modem/print", facade, sens=False)
piece("modem/feet", pieds)
piece("modem/cable", fils)


def cadres(bm):
    # chaque voyant sort d'un petit cadre, que sa lumière éclaire par dedans
    l, h = MODEM["light"]
    for _, x in MODEM["lights"]:
        bague(bm, contour(x, MODEM["y"], l + 0.0015, h + 0.0015, 0.006, 5), MZ + 0.0365, 0.007, 0.0085)


piece("modem/frames", cadres)
for i, (_, x) in enumerate(MODEM["lights"]):
    l, h = MODEM["light"]
    piece(f"modem/light{i}", lambda bm: pave(bm, (x, MODEM["y"], MODEM["z"]), (l, h, 0.008), 0.006))

# Tour AT : une caisse de tôle, une façade de plastique percée, et derrière elle du noir, que
# laissent voir les fentes. L'avant de la façade est à z = 0. Les mesures de ce que la page
# imprime, allume ou enfonce viennent de src/scene/tower.json.
TOUR = json.load(open(os.path.join(ICI, "..", "src", "scene", "tower.json")))
TX, TY, TZ = TOUR["size"]
BAIES = ((0, 2.885, 0.695, 0.19), (0, 2.475, 0.695, 0.19), (0, 2.135, 0.5, 0.115))


def feuille(zone, z):
    """Une feuille imprimée, face à nous."""
    x0, y0, x1, y1 = zone

    def faire(bm):
        bm.faces.new([bm.verts.new(P(x, y, z)) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))])
        image(bm, lambda x, y, z: (x - x0) / (x1 - x0), lambda x, y, z: (y - y0) / (y1 - y0))

    return faire


def mobile(nom, faire):
    """Une pièce que la page bouge : elle est faite autour de son propre milieu."""
    x, y, l, h = TOUR["buttons"][nom]
    piece(f"tower/{nom}", lambda bm: faire(bm, l, h)).location = P(x, y, 0)


def afficheur(bm, jeu=0.0):
    x0, y0, x1, y1 = TOUR["display"]
    pave(bm, ((x0 + x1) / 2, (y0 + y1) / 2, -0.05), ((x1 - x0) / 2 + jeu, (y1 - y0) / 2 + jeu, 0.2))


def ouvertures(bm):
    for x, y, l, h in BAIES:
        pave(bm, (x, y, -0.05), (l + 0.01, h + 0.01, 0.2))
    for i in range(6):
        pave(bm, (-0.31, 1.02 + i * 0.05, -0.05), (0.39, 0.013, 0.2))
    x, y, l, h = TOUR["buttons"]["power"]
    pave(bm, (x, y, -0.05), (l + 0.012, h + 0.012, 0.2))
    # plus large que le creux du panneau noir, dont on doit voir les bords
    afficheur(bm, 0.02)


def pieds_tour(bm):
    for x in (-0.62, 0.62):
        for z in (-0.35, -2.95):
            cylindre(bm, (x, 0, z), (x, 0.06, z), 0.09, 0.1, 24)


def capot(bm):
    pave(bm, (0, (TY + 0.05) / 2, -(TZ + 0.14) / 2), (TX - 0.012, (TY - 0.05) / 2 - 0.012, (TZ - 0.14) / 2), 0.02)


def fentes(*trous):
    def faire(bm):
        for x, y, l, h in trous:
            pave(bm, (x, y, 0), (l, h, 0.1))

    return faire


# où sortent les voyants des deux lecteurs
LOGEMENTS = [(x, y, 0.033, 0.016) for _, x, y in TOUR["lights"][3:]]


def levier(bm):
    # ouvert : le lecteur est vide
    cylindre(bm, (0, 2.79, -0.01), (0, 2.79, 0.022), 0.05, 0.046, 28)
    pave(bm, (0.04, 2.79, 0.035), (0.13, 0.022, 0.016), 0.008)


def bascule(bm, l, h):
    # deux pentes qui se rejoignent en creux : on appuie d'un côté ou de l'autre
    profil = ((-h, 0.1), (0, 0.045), (h, 0.1), (h, -0.09), (-h, -0.09))
    tendre(bm, [[P(x, y, z) for y, z in profil] for x in (-l, l)])
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.008, segments=2, profile=0.5, affect="EDGES")
    image(bm, lambda x, y, z: (x + l) / (2 * l), lambda x, y, z: (y + h) / (2 * h))


def bouton(bm, l, h):
    pave(bm, (0, 0, 0.02), (l, h, 0.045), 0.012)


# Les segments d'un chiffre, chacun entre deux de ses coins ; ceux de la tour s'allument par
# groupes : jamais, toujours, à 12 MHz, à 6 MHz. Ils sont au fond d'un creux, FOND, juste devant
# le filtre rouge.
FOND = -0.012


def chiffres(bm, groupe):
    c = TOUR["digits"]
    l, h, e = c["w"], c["h"], c["t"] / 2
    couche = bm.loops.layers.uv.verify()
    for x0, lettres_ in zip(c["x"], groupe):
        for s in lettres_:
            xa, ya, xb, yb = TOUR["segments"][s]
            a, b = (Vector((x0 + (u - 0.5) * l, (v - 0.5) * h)) for u, v in ((xa, ya), (xb, yb)))
            t = (b - a).normalized()
            n = Vector((-t.y, t.x)) * e
            a, b = a + t * 0.004, b - t * 0.004
            pts = [a, a + t * e - n, b - t * e - n, b, b - t * e + n, a + t * e + n]
            f = bm.faces.new([bm.verts.new(P(q.x + q.y * c["lean"], c["y"] + q.y, FOND + 0.0012)) for q in pts])
            # l'endroit sur le segment, de -1 à 1 en long et en large ; l'export retourne v
            for coin, (u, v) in zip(f.loops, ((-1, 0), (-0.8, -1), (0.8, -1), (1, 0), (0.8, 1), (-0.8, 1))):
                coin[couche].uv = (u, 1 - v)


def autour(zone, trou, z):
    """Une feuille imprimée, percée d'une fenêtre."""
    x0, y0, x1, y1 = zone
    a0, b0, a1, b1 = trou

    def faire(bm):
        for p0, q0, p1, q1 in ((x0, y0, x1, b0), (x0, b1, x1, y1), (x0, b0, a0, b1), (a1, b0, x1, b1)):
            bm.faces.new([bm.verts.new(P(x, y, z)) for x, y in ((p0, q0), (p1, q0), (p1, q1), (p0, q1))])
        image(bm, lambda x, y, z: (x - x0) / (x1 - x0), lambda x, y, z: (y - y0) / (y1 - y0))

    return faire


piece("tower/case", capot)
piece("tower/feet", pieds_tour)
piece("tower/dark", lambda bm: pave(bm, (0, TY / 2, -0.136), (TX - 0.03, TY / 2 - 0.08, 0.003)))
piece(
    "tower/front",
    lambda bm: pave(bm, (0, (TY + 0.05) / 2, -0.065), (TX, (TY - 0.05) / 2, 0.065), 0.035),
    creux=percage(ouvertures),
)
piece("tower/drive0", lambda bm: pave(bm, (0, 2.885, -0.034), (0.695, 0.19, 0.026), 0.008), creux=percage(fentes((0, 2.91, 0.63, 0.017), LOGEMENTS[0])))
piece("tower/lever", levier)
x, y, l, h = TOUR["buttons"]["power"]
piece(
    "tower/frame",
    lambda bm: pave(bm, (x, y, 0.004), (l + 0.045, h + 0.045, 0.022), 0.012),
    creux=percage(lambda bm: pave(bm, (x, y, 0), (l + 0.012, h + 0.012, 0.1))),
)
piece("tower/cover", lambda bm: pave(bm, (0, 2.475, -0.034), (0.695, 0.19, 0.026), 0.008))
piece("tower/drive1", lambda bm: pave(bm, (0, 2.135, -0.034), (0.5, 0.115, 0.026), 0.008), creux=percage(fentes((0, 2.162, 0.455, 0.024), LOGEMENTS[1])))
piece("tower/flap", lambda bm: pave(bm, (0, 2.162, -0.045), (0.45, 0.02, 0.01), 0.003))
piece("tower/eject", lambda bm: pave(bm, (0.38, 2.07, -0.004), (0.06, 0.02, 0.014), 0.005))
piece("tower/panel", lambda bm: pave(bm, (0, 1.67, 0.0), (0.72, 0.27, 0.0135), 0.008), creux=percage(afficheur))
piece("tower/print", autour((-0.71, 1.41, 0.71, 1.93), TOUR["display"], 0.0142), sens=False)
piece("tower/window", feuille(TOUR["display"], FOND), sens=False)
piece("tower/sticker", feuille(TOUR["sticker"], 0.0015), sens=False)
piece("tower/badge", feuille(TOUR["badge"], 0.0015), sens=False)
for i, g in enumerate(TOUR["groups"]):
    piece(f"tower/seg{i}", lambda bm: chiffres(bm, g), sens=False)
# Trois diodes de 5 mm, une tige et un dôme, chacune dans sa bague ; celles des lecteurs sont plates
# et sortent d'une fente.
DOME = [(0.0001, 0), (0.024, 0), (0.024, 0.008)] + [(0.024 * math.cos(a), 0.008 + 0.019 * math.sin(a)) for a in (math.pi / 2 * i / 8 for i in range(1, 8))] + [(0.0001, 0.027)]


def bagues(bm):
    for _, x, y in TOUR["lights"][:3]:
        bague(bm, contour(x, y, 0.0255, 0.0255, 0.0255, 10), 0.0142, 0.0095, 0.009)
    x0, y0, x1, y1 = TOUR["display"]
    bague(bm, contour((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, 0.004, 3), 0.0142, 0.011, 0.007)


piece("tower/collars", bagues)
for i, (_, x, y) in enumerate(TOUR["lights"]):
    if i < 3:
        piece(f"tower/light{i}", lambda bm: tour(bm, DOME, n=36), angle=180).location = P(x, y, 0.012)
        ob = bpy.data.objects[f"tower/light{i}"]
        ob.data.transform(Matrix.Rotation(math.pi / 2, 4, "X"))
    else:
        piece(f"tower/light{i}", lambda bm: pave(bm, (x, y, -0.004), (0.03, 0.013, 0.008), 0.004))
mobile("power", bascule)
mobile("turbo", bouton)
mobile("reset", bouton)

# ───────────────────────── Salle de jeux ─────────────────────────


# Pupitre : un manche et six boutons
def pupitre(bm):
    pave(bm, (0, 0.17, 0), (1.75, 0.16, 0.66), 0.03)
    penche(bm, 4)


def dessus(bm):
    v = [bm.verts.new(P(x, 0.334, z)) for x, z in ((-1.7, 0.61), (1.7, 0.61), (1.7, -0.61), (-1.7, -0.61))]
    bm.faces.new(v)
    image(bm, lambda x, y, z: (x + 1.7) / 3.4, lambda x, y, z: 1 - (z + 0.61) / 1.22)
    penche(bm, 4)


BOUTONS = [(0.25 + 0.42 * c + 0.06 * r, -0.2 + 0.4 * r - 0.1 * (c == 1)) for r in range(2) for c in range(3)]


def champignons(bm):
    for x, z in BOUTONS:
        v, _ = nouveaux(bm, lambda: tour(bm, [(0.0001, 0), (0.105, 0), (0.105, 0.05), (0.095, 0.066), (0.07, 0.06), (0.0001, 0.055)], n=28))
        placer(bm, x, z, 0, 0.335, v)
    penche(bm, 4)


def collerettes(bm):
    for x, z in BOUTONS:
        v, _ = nouveaux(bm, lambda: tour(bm, [(0.11, 0), (0.155, 0), (0.15, 0.025), (0.115, 0.03), (0.11, 0)], n=28))
        placer(bm, x, z, 0, 0.335, v)
    v, _ = nouveaux(bm, lambda: tour(bm, [(0.0001, 0), (0.24, 0), (0.235, 0.012), (0.0001, 0.016)], n=36))
    placer(bm, -0.95, 0.02, 0, 0.335, v)
    penche(bm, 4)


piece("stick/box", pupitre)
piece("stick/top", dessus, sens=False)
piece("stick/buttons", champignons)
piece("stick/rings", collerettes)
piece("stick/shaft", lambda bm: cylindre(bm, (-0.95, 0.33, 0.04), (-0.93, 0.86, 0.0), 0.034, 0.034, 16))
piece("stick/ball", lambda bm: bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=20, radius=0.17, matrix=Matrix.Translation(P(-0.925, 0.98, -0.005))))

# Gobelet, couvercle et paille
piece(
    "cup/body",
    lambda bm: (
        tour(bm, [(0.0001, 0.02), (0.27, 0.02), (0.275, 0), (0.29, 0), (0.41, 1.32), (0.0001, 1.33)], n=56),
        image(bm, lambda x, y, z: (math.atan2(x, z) / (2 * math.pi)) % 1 if abs(x) > 1e-6 or z > 0 else 0.5, lambda x, y, z: y / 1.33),
    ),
)
piece("cup/lid", lambda bm: tour(bm, [(0.415, 1.29), (0.435, 1.3), (0.435, 1.37), (0.41, 1.39), (0.37, 1.385), (0.35, 1.42), (0.0001, 1.42)], n=56))
piece("cup/straw", lambda bm: tuyau(bm, [(0.02, 0.9, 0), (0.07, 1.5, 0), (0.1, 1.9, 0), (0.17, 2.02, 0), (0.36, 2.1, 0)], 0.032, 12))


# Jetons, en petit tas
def jetons(bm):
    for x, y, z in ((0, 0, 0), (0.02, 0.022, 0.01), (-0.01, 0.044, 0.0), (0.015, 0.066, 0.02), (0.31, 0, 0.1), (0.12, 0, 0.34), (-0.27, 0, 0.21), (0.29, 0.022, 0.13)):
        v, _ = nouveaux(bm, lambda: tour(bm, [(0.0001, 0), (0.115, 0), (0.12, 0.004), (0.12, 0.018), (0.115, 0.022), (0.105, 0.019), (0.0001, 0.019)], n=28))
        placer(bm, x, z, 0, y, v)


piece("tokens/coins", jetons)


# Deux tubes au néon le long du mur, de part et d'autre du moniteur
def neon(y):
    def faire(bm):
        for s in (-1, 1):
            tuyau(bm, [(s * 7.5, y, 0.16), (s * 1.2, y, 0.16), (s * 0.95, y, 0.14), (s * 0.9, y, 0.02)], 0.045, 12, 4)

    return faire


piece("neon/pink", neon(0.17))
piece("neon/blue", neon(-0.17))


def attaches(bm):
    for s in (-1, 1):
        for x in (1.6, 3.1, 4.6, 6.1):
            for y in (0.17, -0.17):
                cylindre(bm, (s * x, y, 0), (s * x, y, 0.13), 0.03, 0.02, 10)


piece("neon/clips", attaches)

exporter(SORTIE)
