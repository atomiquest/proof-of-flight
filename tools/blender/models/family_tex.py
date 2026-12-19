"""family_tex: TeX language family landmark, a giant page on a slanted spine stand.

Kind: prop (family landmark, budget 500-1,200 tris). Units: meters. Origin: base centre
on the ground (the islet top). Front: glTF -Z (Blender +Y): the printed face of the page
faces the approaching player and reads like a book page to them: spine and clamps on
their left (the landmark's +X), a title and two indented paragraphs of ruled lines cut
as V-grooves (short last lines, a page number at the foot), top right corner rolled
forward.

Size: the page is 6 x 9 m and 0.3 m thick, leaning back 14 deg; it hangs from a slanted
spine post (dark, three clamps, a cap) on its left edge, 0.3 m above a two-tier plinth
(8 x 4.2 m, centred on the origin). Overall 10.6 m tall (the post cap's level top).

Nodes (Three.js names; all are root-level siblings, so a node's rest matrix is its own):
  body          static: plinth, spine post with its cap, three clamps. The cap leans with
                the post but its top is cut level (0.95 x 0.98 m, 0.71 x 0.74 m flat inside
                its chamfers): the crest's seat. Materials `body` and `dark`, so it arrives
                as a Group of 2 meshes (body_1, body_2).
  page          ANIMATED: the sheet, one material (`body`), so it arrives as a Mesh. Origin
                = the foot of the spine (the page's bottom-left corner as the player sees it,
                mid-thickness), (3.0, 1.0, -0.85). Its rest rotation is the 14 deg lean
                (rotation.x = 0.2443 rad), so its local +Y runs up the slanted spine: flutter
                it about local +Y by +/-6 deg (page.rotation.y = 0.105 * sin(w t); Euler order
                XYZ keeps the lean), or pose Ry(a) with setNodeAt. The free edge (x -3.0)
                then swings 0.63 m; the clamps sit on the hinge line, so nothing collides.
  socket_crest  at the centre of the cap's level top, (3.31, 10.6, 1.54); upright: local
                -Z = front, +Y up (not leaning), so an upright crest sits flat on it.
  socket_ring   just outside the spine post at mid-height, (3.91, 5.37, 0.24), local -Z
                pointing +X. +X faces the road when the landmark stands on the road's right;
                for a landmark on the road's left use the page's free edge instead
                (x -3.45, same y and z) and point -X (do not mirror instances: InstancedMesh
                culling).
Materials (2 of the allowed 3):
  body  #ffffff, rough 0.65, vertex colours: vertical gradient #b8b8b8 (y 0) to #ffffff
        (y 10.6); the faces of the ruled-line grooves (0.2 m wide, the title 0.36 m, the
        page number 0.24 x 0.6 m) are painted half as bright (linear x0.5, about sRGB
        x0.73) so the lines read as printed text. Tint `language`.
  dark  #2b2826, rough 0.8: the spine post, its cap and the clamps.
Triangles: 1,040 (page 732, body 308). Draw calls: 3 (body x2, page).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/family_tex.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m4_util as U  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

W, H = 6.0, 9.0       # page width (u, from the spine) and height (v, from the bottom)
FW = 0.15             # front surface at w = +FW, back at -FW (0.3 m thick)
GD = 0.09             # groove depth
E = 0.1               # groove end taper
TILT = 14.0           # lean back, degrees
PIVOT = Vector((3.0, 0.85, 1.0))    # bottom of the spine: the page's bottom-left corner as
                                    # the reader sees it (mid-thickness), world
CURL_A = 2.3          # curled corner: fold line from (W - A, H) to (W, H - A)
CURL_R = 0.6          # roll radius
C_FOLD = W + H - CURL_A
STEP = 0.23           # sampling across the curl
TOP = 10.6            # gradient 1.0: the spine cap's level top (the crest's seat)
CAP_V = 9.25          # the cap sits square on the post top, this far up the spine
# (v centre, groove width, u start, u end): a title, then two indented paragraphs whose
# last lines run short
LINES = [(7.75, 0.36, 1.68, 4.48),
         (6.75, 0.2, 1.25, 5.4), (6.13, 0.2, 0.75, 5.4), (5.51, 0.2, 0.75, 5.4), (4.89, 0.2, 0.75, 3.2),
         (4.0, 0.2, 1.25, 5.4), (3.38, 0.2, 0.75, 5.4), (2.76, 0.2, 0.75, 5.4), (2.14, 0.2, 0.75, 5.4),
         (1.52, 0.2, 0.75, 2.4),
         (0.62, 0.24, 2.7, 3.3)]        # and a page number (0.24 x 0.6 m: above the 0.2 m floor)
EXTRA_ROWS = (7.15, 7.36, 8.15, 8.38, 8.6, 8.8)   # more rows where the corner curls
ROT = Matrix.Rotation(math.radians(TILT), 3, 'X')


def page_to_world(u, w, v):
    """Page coordinates (u from the spine toward the free edge, w out of the face, v up)
    to world: the reader faces -Y, so the spine is on +X (the reader's left)."""
    return PIVOT + ROT @ Vector((-u, w, v))


def curl_samples(v):
    uf = C_FOLD - v
    if uf >= W - 0.05:
        return []
    out = [max(uf, 0.0)]
    u = uf + STEP
    while u < W - 0.06:
        out.append(u)
        u += STEP
    return out


def merge(pts):
    """Sort (u, w) points by u and drop near duplicates (the first one wins)."""
    out = []
    for p in sorted(pts, key=lambda p: p[0]):
        if out and abs(p[0] - out[-1][0]) < 0.02:
            continue
        out.append(p)
    return out


def curl(u, w, v):
    """Roll the top right corner forward around an axis parallel to the fold line."""
    s = (u + v - C_FOLD) / math.sqrt(2.0)
    if s <= 0.0:
        return (u, w, v)
    n = (1.0 / math.sqrt(2.0), 1.0 / math.sqrt(2.0))
    fu, fv = u - s * n[0], v - s * n[1]
    th = s / CURL_R
    d = (CURL_R - w) * math.sin(th)
    return (fu + d * n[0], CURL_R - (CURL_R - w) * math.cos(th), fv + d * n[1])


def page_mesh(mat):
    front = [(0.0, [(0.0, FW), (W, FW)])]
    for vc, gw, u0, u1 in LINES:
        for dv, deep in ((-gw * 0.5, False), (0.0, True), (gw * 0.5, False)):
            v = vc + dv
            wd = FW - GD if deep else FW
            pts = [(0.0, FW), (u0 - E, FW), (u0, wd), (u1, wd), (u1 + E, FW), (W, FW)]
            pts += [(u, FW) for u in curl_samples(v) if u > u1 + E + 0.05]
            front.append((v, merge(pts)))
    for v in EXTRA_ROWS + (H,):
        front.append((v, merge([(0.0, FW), (W, FW)] + [(u, FW) for u in curl_samples(v)])))
    front.sort(key=lambda r: r[0])
    back = [(0.0, [(0.0, -FW), (W, -FW)])]
    for v, pts in front:
        if v >= C_FOLD - W - 0.01 and curl_samples(v):
            back.append((v, merge([(0.0, -FW), (W, -FW)] + [(u, -FW) for u in curl_samples(v)])))
    if back[-1][0] < H - 1e-6:
        back.append((H, merge([(0.0, -FW), (W, -FW)] + [(u, -FW) for u in curl_samples(H)])))

    verts, faces = [], []

    def rows_idx(rows):
        out = []
        for v, pts in rows:
            idx = []
            for (u, w) in pts:
                verts.append(curl(u, w, v))
                idx.append(len(verts) - 1)
            out.append(idx)
        return out
    fi, bi = rows_idx(front), rows_idx(back)
    for rows, idx in ((front, fi), (back, bi)):
        for k in range(len(rows) - 1):
            faces += U.zip_rows(idx[k], idx[k + 1], [p[0] for p in rows[k][1]],
                                [p[0] for p in rows[k + 1][1]])
    vf, vb = [r[0] for r in front], [r[0] for r in back]
    faces += U.zip_rows([r[0] for r in fi], [r[0] for r in bi], vf, vb)      # spine edge
    faces += U.zip_rows([r[-1] for r in fi], [r[-1] for r in bi], vf, vb)    # free edge
    faces += U.zip_rows(fi[0], bi[0], [p[0] for p in front[0][1]], [p[0] for p in back[0][1]])
    faces += U.zip_rows(fi[-1], bi[-1], [p[0] for p in front[-1][1]], [p[0] for p in back[-1][1]])
    # local axes: x = -u (toward the free edge is -X), y = w (out of the face), z = v (up the spine)
    obj = U.mesh('page', [(-u, w, v) for (u, w, v) in verts], faces, mat, recalc=True)
    L.shade_smooth(obj, angle=23.5)     # curl facets (15-20 deg) soft, groove faces (26+) crisp
    obj.location = PIVOT
    obj.rotation_euler = (math.radians(TILT), 0.0, 0.0)
    return obj


def level_cap(name, half, mat):
    """Chamfered cap on the slanted spine post: its sides follow the post (leaning TILT)
    and its bottom sits square on the post top, but its top is cut level at TOP, a flat
    seat for the crest (0.95 x 0.98 m)."""
    base = page_to_world(-0.31, 0.0, CAP_V)
    sn, cs = math.sin(math.radians(TILT)), math.cos(math.radians(TILT))

    def top(y):          # local height of the cap's top at local depth y (front = +y)
        return (TOP - base.z - y * sn) / cs
    h = half
    verts = [(-h, -h, 0.0), (h, -h, 0.0), (h, h, 0.0), (-h, h, 0.0),
             (-h, -h, top(-h)), (h, -h, top(-h)), (h, h, top(h)), (-h, h, top(h))]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    obj = U.mesh(name, verts, faces, mat, recalc=True)
    obj.location = base
    obj.rotation_euler = (math.radians(TILT), 0.0, 0.0)
    L.bevel(obj, width=0.12, segments=1, angle=30.0)
    L.shade_smooth(obj, angle=30.0, weighted=True)
    return obj


def seat_centre():
    """Where the spine post's axis meets the cap's level top (world)."""
    base = page_to_world(-0.31, 0.0, CAP_V)
    return page_to_world(-0.31, 0.0, CAP_V + (TOP - base.z) / math.cos(math.radians(TILT)))


def stand(body_m, dark_m):
    rot = (TILT, 0.0, 0.0)
    parts = [L.bevel_box('plinth_lo', (8.0, 4.2, 0.38), location=(0.0, 0.0, 0.0), bevel_width=0.14,
                         segments=1, material=body_m, origin='bottom'),
             L.bevel_box('plinth_hi', (7.3, 3.6, 0.36), location=(0.0, 0.0, 0.34), bevel_width=0.12,
                         segments=1, material=body_m, origin='bottom')]
    parts.append(L.bevel_box('post', (0.62, 0.62, 9.8), location=page_to_world(-0.31, 0.0, -0.55),
                             rotation=rot, bevel_width=0.08, segments=1, material=dark_m,
                             origin='bottom'))
    parts.append(level_cap('cap', 0.475, dark_m))
    for v in (0.75, 4.4, 7.95):
        parts.append(L.bevel_box('clamp', (0.85, 0.66, 0.6), location=page_to_world(0.02, 0.0, v),
                                 rotation=rot, bevel_width=0.08, segments=1, material=dark_m))
    body = L.join(parts, 'body')
    U.paint(body, lambda w, n, co, m: U.grad(w.z / TOP) if m == 'body' else '#ffffff')
    return body


def build():
    L.reset_scene(seed=27)
    body_m = L.pbr_material('body', '#ffffff', roughness=0.65, vertex_colors=True)
    dark_m = L.pbr_material('dark', '#2b2826', roughness=0.8)

    stand(body_m, dark_m)
    page = page_mesh(body_m)

    def groove(cos):
        hit = any(-co.x + co.z < C_FOLD - 0.1 and FW - GD - 0.01 < co.y < FW - 0.01 for co in cos)
        return 0.5 if hit else 1.0
    U.paint(page, lambda w, n, co, m: U.grad(w.z / TOP), face_fn=groove)
    L.part(page, 'page', keep_rotation=True)

    L.socket('socket_crest', seat_centre())
    L.socket('socket_ring', page_to_world(-0.31 - 0.6, 0.0, 4.5), direction=(1, 0, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('family_tex'), budget='prop')
