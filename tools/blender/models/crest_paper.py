"""crest_paper: function crest of papers, specs and proposals (whitepaper, bips,
solana-improvement-documents, bunker_coin, dts02-6502-signer, aeyakovenko.github.io,
test_interface).

A standing sheet of paper (1.3 x 1.9 m, 8 cm thick, so it stays a card, not a hairline,
when seen edge-on in passing): its foot rolls back into a scroll that it stands on, the
sheet billows gently toward the viewer, its top corner (the viewer's top right) curls over
toward the viewer, and three raised ruled lines (a paragraph: two long, one short) run
across its face, inked darker in vertex colour so they read at 50 m without shadows. One
material.

Kind: prop (crest; ASSETS.md range 300-500 tris). Units: meters.
Origin: base centre (the mount point on a landmark's socket_crest): the centre of the
roll's footprint, lowest point at y = 0. Front: glTF -Z (Blender +Y): the ruled face, which
leans back 5 degrees. Size 1.31 x 1.99 x 0.60 m.
Shading in the game: lambert (MeshLambertMaterial keeps colour and vertex colours).

Nodes (names the game can rely on):
  body   root, static, the whole crest (one material, so it arrives as a Mesh).
Materials (1 -> 1 draw call):
  body   '#ffffff', vertex colours = two-stop gradient #b8b8b8 (bottom of the roll) to
         #ffffff (top edge), the ruled lines at 0.55 of it, roughness 0.7. Tint: the crest
         colour '#f5f1e6'.
Triangles: 444.

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/crest_paper.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m5_util as U  # noqa: E402
from mathutils import Vector  # noqa: E402

W = 1.30                 # sheet width
TH = 0.08                # sheet thickness
L_UP = 1.72              # upright length, from the roll's front tangent to the top edge
LEAN = math.radians(5.0)  # the sheet leans back
R0 = 0.23                # roll outer radius (mid-surface)
TURNS = 1.3              # how far the foot rolls up (inner radius stays above 2 x TH/2)
PITCH = 1.4 * TH         # spiral pitch (radius lost per turn; leaves a gap between turns)
INK = 0.55               # vertex colour of the ruled lines, relative to the gradient
ROLL_STEP = 15.0         # degrees between roll rows
CURL_A = 0.52            # the curled corner: fold line cuts this much off the top and right edges
CURL_R = 0.13            # curl radius
CURL_N = 12              # strips across the curl
BOW = 0.05               # the sheet billows this much toward the viewer below the curled corner
BANDS = 6                # rows under the curled corner, so the bow can bend the sheet
# ruled lines: (height above the roll tangent along the sheet, left end u, right end u)
# u is measured to the viewer's right from the sheet's centre line
LINES = [(1.32, -0.47, 0.36), (1.06, -0.47, 0.36), (0.80, -0.47, 0.02)]
LINE_H, LINE_TOP, LINE_UP = 0.11, 0.055, 0.028  # bar base height, flat top height, how proud

T_UP = Vector((0.0, -math.sin(LEAN), math.cos(LEAN)))   # up the sheet (Blender axes)
N_UP = Vector((0.0, math.cos(LEAN), math.sin(LEAN)))    # sheet front normal
RIGHT = Vector((-1.0, 0.0, 0.0))                         # the viewer's right = Blender -X
CENTER = Vector((0.0, -R0 * math.cos(LEAN), R0))         # roll centre (y fixed below)
TANGENT = CENTER + R0 * Vector((0.0, math.cos(LEAN), math.sin(LEAN)))


def spiral_rows():
    """Mid-surface points of the rolled foot, every ROLL_STEP degrees from the tangent point
    inward (clockwise seen from +X: down the front, back under, up behind)."""
    total = 360.0 * TURNS
    n = int(math.ceil(total / ROLL_STEP - 1e-9))
    rows = []
    for k in range(n + 1):
        a = math.radians(min(k * ROLL_STEP, total))
        r = R0 - PITCH * a / (2.0 * math.pi)
        rows.append(CENTER + r * Vector((0.0, math.cos(LEAN - a), math.sin(LEAN - a))))
    return rows


def bow(v):
    """Billow of the upright toward the viewer at height v: a sin^2 bump between the roll
    and the foot of the curled corner (flat slope at both ends, so the curl stays planar)."""
    top = L_UP - CURL_A
    return BOW * math.sin(math.pi * max(0.0, min(v, top)) / top) ** 2


def curl(u, v):
    """Page coordinates (u to the viewer's right, v up the sheet from the tangent) -> 3D on
    the mid-surface of the upright part, with the top-right corner rolled toward the viewer."""
    m = Vector((1.0, 1.0)).normalized()                     # fold normal, toward the corner
    f = Vector((W * 0.5 - CURL_A, L_UP))                     # a point on the fold line
    p = Vector((u, v))
    d = (p - f).dot(m)
    w = bow(v)
    if d > 0.0:
        th = d / CURL_R
        p = p - d * m + CURL_R * math.sin(th) * m
        w = CURL_R * (1.0 - math.cos(th))
    return TANGENT + p.y * T_UP + p.x * RIGHT + w * N_UP


def sheet(name, material):
    """Mid-surface of the sheet (faces counter-clockwise in page coordinates, so their
    normals face the front), given thickness with a Solidify modifier."""
    verts, faces = [], []

    def add(p):
        verts.append(tuple(p))
        return len(verts) - 1

    hw = W * 0.5
    # rolled foot: rows from the tangent (row 0) inward
    rows = spiral_rows()
    row_ids = [(add(p + (-hw) * RIGHT), add(p + hw * RIGHT)) for p in rows]
    for (l0, r0), (l1, r1) in zip(row_ids, row_ids[1:]):
        faces.append((l1, r1, r0, l0))                      # row 1 is further down the page
    # upright: the pentagon left of the fold, then strips across the curled corner
    bl, br = row_ids[0]
    for k in range(1, BANDS + 1):                           # bands under the curled corner
        v = (L_UP - CURL_A) * k / BANDS
        nl = add(curl(-hw, v))
        nr = add(curl(hw, v)) if k < BANDS else None
        if k < BANDS:
            faces.append((bl, br, nr, nl))
            bl, br = nl, nr
        else:
            top_left_band = nl
    tl = add(curl(-hw, L_UP))
    lines = []
    for k in range(CURL_N + 1):
        d = CURL_A / math.sqrt(2.0) * k / CURL_N
        a_u = hw - CURL_A + d * math.sqrt(2.0)               # on the top edge
        b_v = L_UP - CURL_A + d * math.sqrt(2.0)             # on the right edge
        if k == CURL_N:
            c = add(curl(hw, L_UP))
            lines.append((c, c))
        else:
            lines.append((add(curl(a_u, L_UP)), add(curl(hw, b_v))))
    faces.append((bl, br, lines[0][1], top_left_band))   # last band, up to the fold's foot
    faces.append((top_left_band, lines[0][1], lines[0][0], tl))
    for k in range(CURL_N):
        (a0, b0), (a1, b1) = lines[k], lines[k + 1]
        faces.append((b0, b1, a0) if a1 == b1 else (b0, b1, a1, a0))
    obj = L.mesh_object(name, verts, faces, material)
    sol = obj.modifiers.new('Solidify', 'SOLIDIFY')
    sol.thickness = TH
    sol.offset = 0.0
    sol.use_even_offset = True
    sol.use_quality_normals = True
    sol.use_rim = True
    L.apply_modifiers(obj)
    return obj


def ruled_line(name, v, u0, u1, material):
    """A raised ruled line: a bar with a chamfered profile (lower slope, flat face, upper
    slope) lying on the sheet's front face, from u0 to u1."""
    base = TANGENT + (TH * 0.5 + bow(v)) * N_UP
    prof = [(-LINE_H * 0.5, 0.0), (-LINE_TOP * 0.5, LINE_UP), (LINE_TOP * 0.5, LINE_UP),
            (LINE_H * 0.5, 0.0)]
    verts = []
    for u in (u0, u1):
        for dv, dn in prof:
            verts.append(tuple(base + (v + dv) * T_UP + u * RIGHT + dn * N_UP))
    faces = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (0, 3, 2, 1), (4, 5, 6, 7)]
    obj = L.mesh_object(name, verts, faces, material)
    me = obj.data
    c = sum((v.co for v in me.vertices), Vector()) / len(me.vertices)
    for poly in me.polygons:
        if poly.normal.dot(poly.center - c) < 0:
            poly.flip()
    me.update()
    L.shade_flat(obj)
    return obj


def build():
    L.reset_scene(seed=2)
    body_m = U.body_material(roughness=0.7)
    ink_m = U.marker('ink')
    page = sheet('sheet', body_m)
    L.shade_smooth(page, angle=40.0)
    parts = [page] + [ruled_line('line%d' % i, v, u0, u1, ink_m) for i, (v, u0, u1) in enumerate(LINES)]
    body = L.join(parts, 'body')

    # centre the roll's footprint on the origin (y) and put the lowest point on the ground
    L.triangulate()
    L.apply_all_transforms()
    me = body.data
    ys = [v.co.y for v in me.vertices if v.co.z < 0.05]
    zmin = min(v.co.z for v in me.vertices)
    shift = Vector((0.0, -0.5 * (min(ys) + max(ys)), -zmin))
    for v in me.vertices:
        v.co += shift
    me.update()
    U.paint_gradient(body, tinted=('body', '_ink'))
    U.shade_marked(body, {'ink': INK})


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('crest_paper'), budget='prop')
