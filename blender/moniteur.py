"""Construit les modèles de la scène et les exporte dans src/scene/monitor.glb.

    blender --background --factory-startup --python blender/moniteur.py

Unités du tube : la demi-hauteur de l'écran vaut 1, soit 105 mm. Les mesures sont données dans
le repère de la page (x à droite, y en haut, z vers la caméra) ; P() les passe dans celui de
Blender, et l'export glTF fait le chemin inverse. La vitre et le bord intérieur du cadre n'y sont
pas : leur forme suit les réglages de courbure, src/scene/scene.ts les construit.
"""

import math
import os

import bmesh
import bpy

SORTIE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../src/scene/monitor.glb")

CENTRE, DEMI = (0.0, -0.17), (1.66, 1.37)
PROFONDEUR = 3.0
ARRONDI = 0.075
# l'ouverture de la façade : le contour extérieur du cadre
OUVERTURE, COIN = (4 / 3 + 0.085, 1.09), 0.1
BUREAU, MUR = -1.705, -3.6


def P(x, y, z):
    return (x, -z, y)


def objet(nom, bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(nom)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(nom, me)
    bpy.context.collection.objects.link(ob)
    return ob


def boite(nom, anneaux, arrondi, segments=4):
    """Une boîte aux arêtes arrondies ; anneaux : (z, cx, cy, demi-largeur, demi-hauteur),
    de l'avant vers l'arrière. Les anneaux du milieu gardent leur arête vive."""
    bm = bmesh.new()
    rangs = [
        [bm.verts.new(P(cx + sx * w, cy + sy * h, z)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for z, cx, cy, w, h in anneaux
    ]
    bm.faces.new(rangs[0])
    bm.faces.new(rangs[-1])
    for a, b in zip(rangs, rangs[1:]):
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new((a[i], a[j], b[j], b[i]))
    milieu = {v for r in rangs[1:-1] for v in r}
    aretes = [e for e in bm.edges if not (e.verts[0] in milieu and e.verts[1] in milieu
                                          and any(e.verts[0] in r and e.verts[1] in r for r in rangs))]
    bmesh.ops.bevel(bm, geom=aretes, offset=arrondi, segments=segments, profile=0.5,
                    affect="EDGES", clamp_overlap=True)
    return objet(nom, bm)


def prisme(nom, demi, coin, z0, z1, segments=12):
    """Un rectangle aux coins ronds, tiré de z0 à z1 : sert à percer."""
    tour = []
    for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for i in range(segments + 1):
            a = math.pi / 2 * (k + i / segments)
            tour.append((sx * (demi[0] - coin) + coin * math.cos(a), sy * (demi[1] - coin) + coin * math.sin(a)))
    bm = bmesh.new()
    a, b = ([bm.verts.new(P(x, y, z)) for x, y in tour] for z in (z0, z1))
    bm.faces.new(a)
    bm.faces.new(b)
    for i in range(len(tour)):
        j = (i + 1) % len(tour)
        bm.faces.new((a[i], a[j], b[j], b[i]))
    return objet(nom, bm)


def plan(nom, coins):
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(P(*c)) for c in coins])
    me = bpy.data.meshes.new(nom)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(nom, me)
    bpy.context.collection.objects.link(ob)
    return ob


def finir(ob, *modificateurs):
    """Applique les modificateurs, puis lisse les arrondis sans bomber les faces plates."""
    bpy.context.view_layer.objects.active = ob
    for nom, genre, valeurs in modificateurs:
        m = ob.modifiers.new(nom, genre)
        for k, v in valeurs.items():
            setattr(m, k, v)
        bpy.ops.object.modifier_apply(modifier=nom)
    ob.data.shade_smooth()
    ob.data.set_sharp_from_angle(angle=math.radians(40))
    ob.modifiers.new("normales", "WEIGHTED_NORMAL").keep_sharp = True
    bpy.ops.object.modifier_apply(modifier="normales")


bpy.ops.wm.read_factory_settings(use_empty=True)

# le boîtier, plus étroit vers l'arrière
fin = 1 + 0.085 * (PROFONDEUR - 0.45)
boitier = boite(
    "case",
    [
        (0.0, *CENTRE, *DEMI),
        (-0.45, *CENTRE, *DEMI),
        (-PROFONDEUR, *CENTRE, DEMI[0] / fin, DEMI[1] / fin),
    ],
    ARRONDI,
)
percage = prisme("percage", OUVERTURE, COIN, 0.2, -0.6)
finir(boitier, ("ouverture", "BOOLEAN", {"operation": "DIFFERENCE", "solver": "EXACT", "object": percage}))
bpy.data.objects.remove(percage)

finir(boite("stand", [(-0.25, 0, -1.62, 1.0, 0.09), (-2.05, 0, -1.62, 1.0, 0.09)], 0.03, 3))
plan("desk", [(-40, BUREAU, 40), (40, BUREAU, 40), (40, BUREAU, MUR), (-40, BUREAU, MUR)])
plan("wall", [(-40, BUREAU, MUR), (40, BUREAU, MUR), (40, 40, MUR), (-40, 40, MUR)])

bpy.ops.export_scene.gltf(
    filepath=SORTIE,
    export_format="GLB",
    export_yup=True,
    export_normals=True,
    export_texcoords=False,
    export_materials="NONE",
    export_animations=False,
)
for ob in bpy.data.objects:
    print(ob.name, len(ob.data.vertices), "sommets", len(ob.data.polygons), "faces")
