"""dress_reef: Lambda Reef dressing, a coral-rock islet cluster (batch M8).

Three rounded, wave-undercut rock knobs on a low lobed reef shelf:
  - a weathered 18 m pillar, with a one-sided weathering step at about 45 % of its height
    (a notch on the front-left, a small overhanging ledge on the back-right) under a long,
    gently tapering tower;
  - an 11 m dome;
  - a 6.5 m boulder.
Two lobed fan corals (10 and 7.4 m tall) grow from the shelf. Each is a broad fan spread
+-78 degrees from the vertical, with three round lobes between deep notches and ribbed
facets radiating from the root. Its sides are cupped 2.6 / 2.0 m forward, so edge-on it
reads as a curved blade. It thins from the root to the rim and leans back, so its face
catches the sky. Seen 200 to 600 m out (layer 3).

Kind: prop (ASSETS.md 9 range 300-700 tris). Units: meters.
Origin: base centre on the waterline: the shelf's flat bottom is y = 0, nothing below it;
stand it on the sea plane. Front: glTF -Z (Blender +Y); the best view (the big fan
face-on, knobs stepping down from back-left to front) faces front. Any yaw works: from
every side at least one fan shows its face or its curved edge.
Size: 30 m (X) x 18 m tall (Y) x 30 m (Z).

Nodes:
  body   the whole cluster, static, two materials (rock + coral), so it arrives as a
         Group of two meshes; the instancing API makes one InstancedMesh per material.
No animated parts and no sockets.

Materials (2), both tinted through the instance colour (ASSETS.md 11: rock, coral: era):
  rock   #ffffff, metal 0, rough 0.9, vertex colours: two-stop vertical gradient #b8b8b8
         at y = 0 to #ffffff at the top of the tallest knob (y = 18). Era tint #c99a72.
  coral  #ffffff, metal 0, rough 0.9, vertex colours: the same two-stop gradient over each
         fan's own height (trunk foot #b8b8b8, crest #ffffff). Tint it per instance with
         #e8643c or #d8434f: it is the reef's only colour accent, so do not give it the
         era rock tint.
Both flat shaded, Lambert in the game.
Draw calls: 2 (instanced: 2 InstancedMeshes for up to 40). Triangles: 586 (rock 462, coral 124).
Fallback: spheres and a flattened cone.

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/dress_reef.py -- [out.gltf]
"""
import math
import os
import random
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import lib as L  # noqa: E402
import _m8_util as U  # noqa: E402

HALF = 15.0     # half footprint (30 x 30 m)
HEIGHT = 18.0   # tallest knob

# rounded knob profile as (radius fraction, height fraction): a waist sunk in the shelf, a
# deep wave-cut notch (the dark band that gives tropical rock islets their mushroom
# silhouette), an overhanging lip, a bulging body and a rounded, slightly flattened crown
KNOB = [(0.60, 0.00), (0.56, 0.09), (0.92, 0.20), (1.00, 0.45), (0.90, 0.75),
        (0.62, 0.92), (0.30, 1.00)]
# the tall pillar also has a weathering step a little below half its height (sea-worn
# limestone) under a long, gently tapering tower; the step ring is pushed 0.8 m toward the
# back-right (PILLAR_SHIFT), so it is a deep notch on the front-left and an overhanging
# ledge on the back-right rather than an even collar (which read as a chess pawn's neck)
PILLAR = [(0.60, 0.00), (0.55, 0.07), (0.92, 0.17), (1.00, 0.33), (0.95, 0.42), (0.82, 0.465),
          (0.86, 0.60), (0.62, 0.92), (0.30, 1.00)]
PILLAR_STEP = 5                       # index of the step ring in PILLAR
PILLAR_SHIFT = (0.57, -0.57)          # 0.8 m toward the back-right (+X, -Y)


def knob(name, x, y, radius, top, rng, mat, n=9, lean=(0.0, 0.0), squash=(1.0, 1.0), profile=KNOB,
         offsets=None):
    z0 = 0.3                                     # rooted inside the shelf
    h = top - z0
    prof = [(radius * r, h * z) for r, z in profile]
    return U.rock_lathe(name, (x, y, z0), prof, n, rng, jitter=0.05, twist=0.12, dz=0.2,
                        lean=lean, sx=squash[0], sy=squash[1], cap_top=True, cap_bottom=False,
                        material=mat, offsets=offsets)


# rim radius multipliers of the fan corals, side to side (13 rim points, 12 facets): every
# lobe gets two or three rim points so it reads round, with deep notches between the lobes
FAN_LOBES = {
    'a': [0.82, 1.0, 1.0, 0.70, 0.96, 1.0, 1.0, 1.0, 0.96, 0.70, 1.0, 1.0, 0.82],
    'b': [0.80, 1.0, 0.97, 0.72, 0.98, 1.0, 0.97, 1.0, 0.93, 0.70, 0.98, 1.0, 0.86],
}


def fan(name, root, width, height, thick, yaw, lean, cup, rng, mat, lobes):
    """Sea-fan coral: a lobed fan opening upward from `root` (x, y, z) in its local XZ plane,
    spread +-78 degrees from the vertical inside a `width` x `height` half ellipse, broad face
    toward local +Y. The rim radius is scaled per rim point by `lobes` (round lobes between
    deep notches); the sides are cupped forward by `cup` m (edge-on it reads as a curved
    blade) and it thins from `thick` at the root to 35 % at the rim. Both faces are fans of
    flat facets from the root, so the face reads ribbed like a gorgonian. Leaned `lean`
    degrees (top toward local +Y), then turned `yaw` degrees about Z. Plus a stub trunk below
    the root. Returns a mesh object in world space."""
    half = 78.0
    n = len(lobes) - 1
    angs = [-half + 2.0 * half * i / n for i in range(n + 1)]

    def rim_r(a):
        s, c = math.sin(math.radians(a)), math.cos(math.radians(a))
        return 1.0 / math.sqrt((s / (0.5 * width)) ** 2 + (c / height) ** 2)
    rim = [rim_r(a) * k * rng.uniform(0.94, 1.0) for a, k in zip(angs, lobes)]
    xf = (Matrix.Translation(Vector(root)) @ Matrix.Rotation(math.radians(yaw), 4, 'Z')
          @ Matrix.Rotation(math.radians(-lean), 4, 'X'))
    bm = bmesh.new()
    t_rim = 0.5 * thick * (1.0 - 0.65)
    front, back = [], []
    for a, r in zip(angs, rim):
        x, z = r * math.sin(math.radians(a)), r * math.cos(math.radians(a))
        y = cup * (x / (0.5 * width)) ** 2
        front.append(bm.verts.new(xf @ Vector((x, y + t_rim, z))))
        back.append(bm.verts.new(xf @ Vector((x, y - t_rim, z))))
    root_f = bm.verts.new(xf @ Vector((0.0, 0.5 * thick, 0.0)))
    root_b = bm.verts.new(xf @ Vector((0.0, -0.5 * thick, 0.0)))
    for j in range(n):
        bm.faces.new((root_f, front[j], front[j + 1]))
        bm.faces.new((root_b, back[j + 1], back[j]))
    # the edge band all round: root -> rim side to side -> root
    loop_f, loop_b = [root_f] + front, [root_b] + back
    for k in range(len(loop_f)):
        k2 = (k + 1) % len(loop_f)
        bm.faces.new((loop_f[k], loop_b[k], loop_b[k2], loop_f[k2]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) == 4],
                          quad_method='BEAUTY', ngon_method='BEAUTY')
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = L.link(bpy.data.objects.new(name, me))
    L.set_material(obj, mat)
    # stub trunk from the shelf up into the fan's root
    rx, ry, rz = root
    zb = max(0.05, rz - 1.4)                     # never below the waterline
    trunk = U.rock_lathe(name + '_trunk', (rx, ry, zb), [(0.75, 0.0), (0.42, rz + 0.3 - zb)], 5, rng,
                         jitter=0.05, twist=0.1, cap_top=False, cap_bottom=False, material=mat)
    return L.join([obj, trunk], name)


def build():
    L.reset_scene(seed=21)
    rng = random.Random(21)
    rock = L.pbr_material('rock', '#ffffff', metallic=0.0, roughness=0.9, vertex_colors=True)
    coral = L.pbr_material('coral', '#ffffff', metallic=0.0, roughness=0.9, vertex_colors=True)

    # --- reef shelf: a low, lobed reef flat at the waterline, exactly 30 x 30 m
    n = 16
    ph = rng.uniform(0.0, 360.0)
    outline = []
    for j in range(n):
        a = 2.0 * math.pi * j / n
        r = 12.5 * (1.0 + 0.16 * math.sin(3.0 * a + ph) + rng.uniform(-0.06, 0.06))
        outline.append((r * math.cos(a), r * math.sin(a)))
    # scale each half on its own so the extents are exactly +-15 m on both axes
    xmax, xmin = max(x for x, _ in outline), min(x for x, _ in outline)
    ymax, ymin = max(y for _, y in outline), min(y for _, y in outline)
    outline = [(x * (HALF / xmax if x > 0 else HALF / -xmin), y * (HALF / ymax if y > 0 else HALF / -ymin))
               for x, y in outline]
    shelf = U.loft('shelf', [[(x, y, 0.0) for x, y in outline],
                             [(x * 0.93, y * 0.93, 0.55 + rng.uniform(-0.1, 0.1)) for x, y in outline],
                             [(x * 0.74, y * 0.74, 0.95 + rng.uniform(-0.12, 0.12)) for x, y in outline]],
                   rock, top=(0.0, 0.0, 1.35), cap_bottom=True)

    # --- three mushroom knobs, leaning apart: a tall column, a broad dome, a small boulder
    shift = [PILLAR_SHIFT if i == PILLAR_STEP else (0.0, 0.0) for i in range(len(PILLAR))]
    k_a = knob('knob_a', -3.4, -3.8, 4.9, HEIGHT, rng, rock, n=9, lean=(-0.06, -0.03), squash=(1.0, 0.9),
               profile=PILLAR, offsets=shift)
    k_b = knob('knob_b', 5.4, -0.6, 5.4, 11.0, rng, rock, n=9, lean=(0.06, -0.02), squash=(1.0, 0.85))
    k_c = knob('knob_c', -3.0, 6.0, 3.7, 6.5, rng, rock, n=8, lean=(-0.05, 0.07))
    rocks = [shelf, k_a, k_b, k_c]
    for o in rocks:
        L.shade_flat(o)
        L.paint_vertex_colors(o, U.vgrad(0.0, HEIGHT))

    # --- two big fan corals growing from the shelf, broad faces toward the front quarter
    f1 = fan('fan_a', (6.6, 7.6, 1.2), 11.0, 10.0, 1.2, -18.0, -10.0, 2.6, rng, coral, FAN_LOBES['a'])
    f2 = fan('fan_b', (-10.4, 0.8, 1.1), 8.0, 7.4, 1.1, 52.0, -8.0, 2.0, rng, coral, FAN_LOBES['b'])
    for o in (f1, f2):
        L.shade_flat(o)
        lo, hi = U.z_range([o])
        L.paint_vertex_colors(o, U.vgrad(lo, hi))

    L.join(rocks + [f1, f2], 'body')
    L.triangulate()
    L.apply_all_transforms()
    U.check_tris(300, 700)


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('dress_reef'), budget='prop')
