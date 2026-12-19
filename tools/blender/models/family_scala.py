"""family_scala: language family landmark for Scala, a slim column wrapped by a two-turn
spiral stair with a round landing on top ("scala" is Italian for staircase; not the stacked
curl logo).

Kind: prop (ASSETS.md section 6: 500-1,200 tris; export budget 'prop'). Units: meters.
Instanced in the game (max 8), shading 'lambert'. Size 7.20 x 9.94 x 7.20 m (w x h x d).
Origin: base centre on the ground (lowest point at z = 0; glTF y = 0).
Front: glTF -Z (Blender +Y): the stair's first step starts at the front and the stair
arrives back at the front-right of the landing after two turns (counterclockwise seen from
above).

Shape: a two-tier round plinth (r 3.6 m), a dark slim column (r 0.7 m, flared foot), 24 chunky
steps (rise 0.34 m, 30 degrees each) as one continuous stepped ribbon with a helical soffit,
tapering from r 3.1 m at the bottom to r 2.55 m at the top, a round landing (r 2.6 m, floor at
9.16 m) that meets the stair's outer edge and caps the tower like a drum, with a low parapet
(r 2.3-2.6 m) open where the stair arrives, and a short newel pedestal in its centre for the
crest.

Nodes:
  body          static, one mesh with 2 materials, so Three.js r128 loads it as a Group of
                2 meshes (body_1 = `body`, body_2 = `dark`); 1,113 tris.
  socket_crest  glTF (0.00, 9.94, 0.00): on the newel pedestal in the middle of the landing.
                Identity rotation: local -Z points front, local +Y up. Top-level.
  socket_ring   glTF (2.65, 8.95, 0.00): 5 cm off the +X rim of the round landing, just under
                the parapet; local -Z points +X (glTF), the road side when the landmark stands
                on the player's right. For a landmark on the left use (-2.65, 8.95, 0): the
                landing is round, so that point is 5 cm off its rim too. Top-level. Do not
                mirror the mesh.
No animated nodes.
Materials (2):
  body  #ffffff, metallic 0, roughness 0.65, vertex colours: plinth, stair, landing, parapet
        and pedestal. Tinted by the game (language colour, or glass on mirror forks).
  dark  #2b2826, roughness 0.8: the column core, so the tinted helix reads against it. Not
        tinted (stays dark on glass variants too).
Vertex colours (COLOR_0 on both primitives): `body` gets the two-stop vertical gradient,
#b8b8b8 at z = 0 to #ffffff at the top (9.94 m); `dark` is painted constant #ffffff, so the
column renders at the authored #2b2826 (the M4 convention).
Triangles: 1,113. Draw calls: 2.

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/family_scala.py -- [out.gltf]
"""
import math
import os
import sys

import bmesh

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m3_util as U  # noqa: E402

PLINTH_H = 0.66       # top of the two-tier round plinth, where the stair starts
RISE = 0.34           # height of one step
STEPS = 24            # two turns of 12
STEP_DEG = 30.0
START_DEG = 75.0      # first step at the front (+Y = 90 deg), climbing counterclockwise
R_IN = 0.55           # inner edge of the steps (inside the column)
R_OUT = (3.1, 2.55)   # outer edge of the steps, bottom and top (a gentle taper)
THICK = 0.32          # thickness under the back of each tread
SUB = 2               # arc segments per step
COL_R = 0.7
LAND_R = 2.6          # landing radius: meets the stair's outer edge (2.55 m at the top)
PARAPET = (2.3, 2.6)  # parapet inner and outer radius


def spiral_stair(name, mat):
    """One continuous stepped ribbon: treads, risers, a helical soffit and the outer face
    (the inner edge is buried in the column and left open)."""
    bm = bmesh.new()
    depth = RISE + THICK
    n = STEPS * SUB

    def ang(k):
        return math.radians(START_DEG + STEP_DEG * k / float(SUB))

    def rout(k):
        return R_OUT[0] + (R_OUT[1] - R_OUT[0]) * k / float(n)

    def vert(r, k, z):
        a = ang(k)
        return bm.verts.new((r * math.cos(a), r * math.sin(a), z))

    tread = lambda i: PLINTH_H + (i + 1) * RISE                     # noqa: E731
    under = lambda k: PLINTH_H + RISE + RISE * k / float(SUB) - depth  # noqa: E731
    bi = [vert(R_IN, k, under(k)) for k in range(n + 1)]
    bo = [vert(rout(k), k, under(k)) for k in range(n + 1)]
    ti, to = [], []
    for i in range(STEPS):
        ti.append([vert(R_IN, i * SUB + j, tread(i)) for j in range(SUB + 1)])
        to.append([vert(rout(i * SUB + j), i * SUB + j, tread(i)) for j in range(SUB + 1)])
    f = bm.faces.new
    for k in range(n):                                   # soffit (faces down)
        f((bi[k], bi[k + 1], bo[k + 1], bo[k]))
    for i in range(STEPS):
        for j in range(SUB):                             # tread (faces up)
            f((ti[i][j], to[i][j], to[i][j + 1], ti[i][j + 1]))
        if i == 0:                                       # first riser, from the soffit
            f((bi[0], bo[0], to[0][0], ti[0][0]))
        else:                                            # riser (faces down the stair)
            f((ti[i - 1][SUB], to[i - 1][SUB], to[i][0], ti[i][0]))
        k0 = i * SUB
        first = [bo[k0], bo[k0 + 1], to[i][1], to[i][0]] + ([to[i - 1][SUB]] if i else [])
        f(first)                                         # outer face (faces out)
        for j in range(1, SUB):
            f((bo[k0 + j], bo[k0 + j + 1], to[i][j + 1], to[i][j]))
    f((bi[n], ti[STEPS - 1][SUB], to[STEPS - 1][SUB], bo[n]))   # end face (faces up the stair)
    return L._bm_object(name, bm, mat)


def parapet(name, mat, r_in, r_out, z0, z1, gap_from, gap_to, segments=18):
    """Low ring wall from angle gap_to round to gap_from + 360 (degrees): open where the
    stair arrives. Closed box section with end caps."""
    bm = bmesh.new()
    span = (gap_from - gap_to) % 360.0
    rows = []
    for k in range(segments + 1):
        a = math.radians(gap_to + span * k / segments)
        c, s_ = math.cos(a), math.sin(a)
        rows.append([bm.verts.new((r_in * c, r_in * s_, z0)), bm.verts.new((r_out * c, r_out * s_, z0)),
                     bm.verts.new((r_out * c, r_out * s_, z1)), bm.verts.new((r_in * c, r_in * s_, z1))])
    for r0, r1 in zip(rows, rows[1:]):
        bm.faces.new((r0[1], r1[1], r1[2], r0[2]))      # outer wall
        bm.faces.new((r0[2], r1[2], r1[3], r0[3]))      # top
        bm.faces.new((r0[3], r1[3], r1[0], r0[0]))      # inner wall
    bm.faces.new((rows[0][0], rows[0][1], rows[0][2], rows[0][3]))
    bm.faces.new((rows[-1][3], rows[-1][2], rows[-1][1], rows[-1][0]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return L._bm_object(name, bm, mat)


def build():
    L.reset_scene(seed=5)
    mats = U.materials(dark=True)
    body_mat = mats['body']

    # two-tier round plinth: the first two "steps" of the stair
    plinth = L.cylinder('plinth', radius=3.6, depth=0.36, segments=16, material=body_mat,
                        bevel_width=0.1, bevel_segments=1)
    plinth2 = L.cylinder('plinth2', radius=3.2, depth=PLINTH_H - 0.36 + 0.05, segments=16,
                         location=(0, 0, 0.31), material=body_mat, bevel_width=0.1, bevel_segments=1)
    top = PLINTH_H + (STEPS + 1) * RISE                  # landing floor
    column = L.lathe('column', [(0.95, PLINTH_H - 0.05), (0.8, PLINTH_H + 0.35), (COL_R, PLINTH_H + 0.9),
                                (COL_R * 0.92, top - 0.6), (0.85, top - 0.3)],
                     segments=12, material=mats['dark'], smooth=True, angle=50.0, cap=False)
    stair = spiral_stair('stair', body_mat)
    L.shade_smooth(stair, angle=40.0)
    landing = L.cylinder('landing', radius=LAND_R, depth=0.42, segments=16, location=(0, 0, top - 0.42),
                         material=body_mat, bevel_width=0.1, bevel_segments=1)
    # the stair's last step arrives between these angles: leave the parapet open there
    end_deg = START_DEG + STEP_DEG * STEPS
    wall = parapet('parapet', body_mat, PARAPET[0], PARAPET[1], top - 0.05, top + 0.5,
                   gap_from=end_deg - STEP_DEG * 1.6, gap_to=end_deg + 4.0)
    L.bevel(wall, width=0.05, segments=1, angle=30.0)
    L.shade_smooth(wall, angle=30.0, weighted=True)
    newel = L.lathe('newel', [(0.62, top - 0.05), (0.6, top + 0.5), (0.85, top + 0.6),
                              (0.85, top + 0.78), (0.0, top + 0.78)],
                    segments=12, material=body_mat, smooth=True, angle=50.0, cap=False)
    body = L.join([plinth, plinth2, column, stair, landing, wall, newel], 'body')

    _, z1 = U.world_z_range([body])
    U.paint_family([body], 0.0, z1)

    L.socket('socket_crest', (0.0, 0.0, z1), direction=(0, 1, 0))
    # on the landing's rim on the +X side, under the parapet: the landing is round, so the
    # mirrored point (-x) is on the rim too
    L.socket('socket_ring', (LAND_R + 0.05, 0.0, top - 0.21), direction=(1, 0, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('family_scala'), budget='prop')
