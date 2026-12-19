"""wall_a: "Wall A" on the horizon of 3sat's set piece, the fortress wall the campaign besieges.
It cracks when you reach SAT and never falls, still marked OPEN.

Kind: prop (budget 400-1,000 tris). Units: meters. Shading in the game: standard. Tint: none.
A horizon object (layer 4) seen at 300-600 m: everything is big, flat-shaded and silhouette
first. The silhouette steps tower / wall / tower: the curtain walls stop at 30 m (26 m wall and
4 x 4 m merlons with 3 m gaps), the end towers rise to 47 m and the central tower to 50 m. The
tower shafts use the full 6 m depth and stand 1.6 m proud of the 2.8 m thick curtain, so their
sides throw a light and shadow edge from oblique views.
Origin: base centre on the ground. Front: glTF -Z (Blender +Y): the plaque side.
Size: 120 m wide (x), 50 m tall, 6 m deep (z) at the tower shafts; the parapets, footings and
the plaque's light frame stand out to 7.2 m in all (z -3.66 to +3.5).

Nodes (all at the root):
  body          static: two curtain walls (x 18-48 each side) with merlons, a string course and a
                stepped buttress each, two end towers (x 48-60) with projecting parapets and arrow
                slits, the central tower (x -18 to 18) with its parapet, battered footings, and
                the dark plaque slab (30 x 12 m). Materials stone + crack (a Group of 2).
  crack         the jagged crack (with two branches) in the bay between the central tower and
                the left buttress (x -29.9 to -22.9), one material (crack), standing 0.62 m in
                front of the curtain face (clear of the footing and string course). Origin at its
                foot on the ground, (-24.5, 0, -2.02), so scaling it in y from 0 to 1 grows it
                upward (full height 24.8 m, below the curtain top at 26 m; 3.2 m wide at the foot).
  glow_plaque   the gold light frame around the OPEN plaque (33.2 x 15.2 m outside), one material
                (glow). Origin at the plaque centre (0, 33.0, -3.0) so it can pulse in scale.
  socket_banner the plaque face centre, (0, 33.0, -3.52), 0.02 m proud of the slab: write "OPEN"
                and "Cycle #149" there on the 30 x 12 m dark slab (about 45 x 18 px at 400 m in
                a 1280 x 720 view). Local -Z points out of the plaque, local +Y up.

Materials (3):
  stone  #c9b8a8, rough 0.85, vertex colours: two-stop gradient x#a3a3a3 at the ground to
         x#ffffff at the top, battered footings and undersides darker.
  crack  #2b2826, rough 0.9 (the crack, the plaque slab, arrow slits).
  glow   #ffd24a, emissive #ffd24a, k 0.6 (the plaque light).

Triangles: 646 (body 576, crack 22, glow_plaque 48). Draw calls: body 2 + crack 1 + glow 1 = 4.
The glow arrives as emissive #cba739 with emissiveIntensity 1 (k 0.6 folded into the colour).

Run: blender -b --factory-startup --python-exit-code 1 \\
       --python tools/blender/models/wall_a.py -- [out.gltf]
"""
import os
import random
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m7_util as U  # noqa: E402

HALF_W = 60.0
TOP_Z = 50.0
FOOT_Z = 7.0                         # battered footings run from the ground to here
# (shaft half depth, footing half depth at the ground, top of wall or parapet, merlon height)
CURTAIN = (1.4, 1.85, 26.0, 4.0)     # curtain walls x +-18 to +-48: 26 m + 4 m merlons = 30 m
END_T = (3.0, 3.4, 43.0, 4.0)        # end towers x +-48 to +-60: 47 m with merlons
MID_T = (3.0, 3.4, 46.0, 4.0)        # central tower x +-18: 50 m with merlons
MID_HW = 18.0
CURT_X0, CURT_X1 = 18.0, 48.0
BUTT_X = 33.0                        # buttress in the middle of each curtain wall
PLAQUE_Z, PLAQUE_W, PLAQUE_H = 33.0, 30.0, 12.0


def box(name, x0, x1, y0, y1, z0, z1, mat, bottom=False):
    pts = [(x1, y0), (x1, y1), (x0, y1), (x0, y0)]
    return U.extrude(name, pts, z0, z1, material=mat, plane='XY', cap_start=bottom, cap_end=True)


def footing(name, x0, x1, hd_top, hd_bot, z1, mat):
    """Battered (sloped) footing from the ground to z1, wider at the bottom."""
    dx = hd_bot - hd_top
    rings = [[(x1 + dx, -hd_bot, 0.0), (x1 + dx, hd_bot, 0.0), (x0 - dx, hd_bot, 0.0), (x0 - dx, -hd_bot, 0.0)],
             [(x1, -hd_top, z1), (x1, hd_top, z1), (x0, hd_top, z1), (x0, -hd_top, z1)]]
    return U.loft(name, rings, mat, cap_start=False, cap_end=False)


def merlons(prefix, x0, x1, y_front, depth, z0, h, mat, width=3.0, gap=2.2, sides=()):
    """Merlons along the front edge from x0 to x1 (centred run), plus optional side runs
    [(x, y0, y1)] along the depth."""
    objs = []
    n = max(1, int((x1 - x0 + gap) // (width + gap)))
    run = n * width + (n - 1) * gap
    start = 0.5 * (x0 + x1) - run / 2
    for i in range(n):
        a = start + i * (width + gap)
        objs.append(box('%s%d' % (prefix, i), a, a + width, y_front - depth, y_front, z0, z0 + h, mat))
    for (x, ya, yb) in sides:
        objs.append(box(prefix + 's', x - depth / 2, x + depth / 2, ya, yb, z0, z0 + h, mat))
    return objs


def build():
    L.reset_scene(seed=149)
    rng = random.Random(149)
    stone = L.pbr_material('stone', '#c9b8a8', metallic=0.0, roughness=0.85, vertex_colors=True)
    crack_m = L.pbr_material('crack', '#2b2826', metallic=0.0, roughness=0.9)
    glow = L.pbr_material('glow', '#ffd24a', metallic=0.0, roughness=0.5,
                          emissive='#ffd24a', emissive_strength=0.6)

    parts = []
    foot_z = FOOT_Z
    # ------------------------------------------------------------------ curtain walls
    # 2.8 m thick and 30 m tall with 4 x 4 m merlons and 3 m gaps, well below the towers, so the
    # silhouette steps tower / wall / tower at 400-600 m. The wall runs 0.6 m into the towers.
    hd, fd, ztop, mh = CURTAIN
    for sx in (-1, 1):
        x0, x1 = sorted((sx * CURT_X0, sx * CURT_X1))
        parts.append(footing('cfoot', x0, x1, hd, fd, foot_z, stone))
        parts.append(box('curtain', x0 - 0.6, x1 + 0.6, -hd, hd, foot_z - 0.1, ztop, stone))
        parts.append(box('course', x0 - 0.6, x1 + 0.6, -hd - 0.35, hd + 0.35, 13.0, 14.0, stone, bottom=True))
        parts += merlons('cm', x0 + 1.0, x1 - 1.0, hd, 1.2, ztop, mh, stone, width=4.0, gap=3.0)
        # a stepped buttress in the middle of each curtain wall
        xb = sx * BUTT_X
        parts.append(footing('bfoot', xb - 1.9, xb + 1.9, hd + 0.85, hd + 1.25, foot_z, stone))
        bw = [(xb + 1.9, hd - 0.1), (xb + 1.9, hd + 0.85), (xb - 1.9, hd + 0.85), (xb - 1.9, hd - 0.1)]
        parts.append(U.extrude('butt', bw, foot_z - 0.1, 17.0, material=stone, plane='XY', cap_start=False))
        # sloped weathering on top of the buttress, stepping back into the wall
        cap = [[(xb + 1.9, hd - 0.1, 17.0), (xb + 1.9, hd + 0.85, 17.0), (xb - 1.9, hd + 0.85, 17.0), (xb - 1.9, hd - 0.1, 17.0)],
               [(xb + 1.9, hd - 0.1, 20.5), (xb + 1.9, hd + 0.05, 20.5), (xb - 1.9, hd + 0.05, 20.5), (xb - 1.9, hd - 0.1, 20.5)]]
        parts.append(U.loft('bcap', cap, stone, cap_start=False, cap_end=False))
    # ------------------------------------------------------------------ end towers
    # the shafts use the full +-3 m depth, so they stand 1.6 m proud of the curtain
    hd, fd, ztop, mh = END_T
    for sx in (-1, 1):
        x0, x1 = sorted((sx * CURT_X1, sx * HALF_W))
        x0i, x1i = x0 + 0.5, x1 - 0.5                 # upper shaft, footing flares to the full width
        parts.append(footing('tfoot', x0i, x1i, hd, fd, foot_z, stone))
        parts.append(box('tower', x0i, x1i, -hd, hd, foot_z - 0.1, ztop - 3.0, stone))
        # projecting parapet (machicolation band) and its merlons
        parts.append(box('tpar', x0, x1, -hd - 0.4, hd + 0.4, ztop - 3.0, ztop, stone, bottom=True))
        xo = x1 if sx > 0 else x0
        parts += merlons('tm', x0, x1, hd + 0.4, 1.2, ztop, mh, stone, width=2.6, gap=1.9,
                         sides=[(xo - sx * 0.6, -hd - 0.4, -hd + 1.3), (xo - sx * 0.6, -0.7, 0.9)])
        # arrow slits (dark) up the tower front
        for z in (19.0, 27.0, 35.0):
            xc = 0.5 * (x0i + x1i)
            parts.append(box('slit', xc - 0.55, xc + 0.55, hd - 0.05, hd + 0.08, z, z + 4.2, crack_m))
    # ------------------------------------------------------------------ central tower with the plaque
    hd, fd, ztop, mh = MID_T
    w = MID_HW
    parts.append(footing('mfoot', -w, w, hd, fd, foot_z, stone))
    parts.append(box('mid', -w, w, -hd, hd, foot_z - 0.1, ztop - 3.5, stone))
    parts.append(box('mpar', -w - 0.6, w + 0.6, -hd - 0.5, hd + 0.5, ztop - 3.5, ztop, stone, bottom=True))
    parts += merlons('mm', -w - 0.6, w + 0.6, hd + 0.5, 1.2, ztop, mh, stone, width=3.0, gap=2.2,
                     sides=[(w, -hd - 0.5, -hd + 1.3), (-w, -hd - 0.5, -hd + 1.3),
                            (w, -0.7, 0.9), (-w, -0.7, 0.9)])
    parts.append(box('course_m', -w - 0.4, w + 0.4, -hd - 0.4, hd + 0.4, 13.0, 14.0, stone, bottom=True))
    # the plaque slab (dark) on the central tower's front: 30 x 12 m, readable at 400 m
    pw, ph = PLAQUE_W, PLAQUE_H
    parts.append(box('plaque', -pw / 2, pw / 2, hd - 0.1, hd + 0.5, PLAQUE_Z - ph / 2, PLAQUE_Z + ph / 2, crack_m,
                     bottom=True))
    body = L.join(parts, 'body')

    def shade(p, n, m, c):
        if m != 'stone':
            return '#ffffff'
        col = U.mix('#a3a3a3', '#ffffff', p.z / TOP_Z)
        if n.z < -0.5:
            col = U.mix(col, '#000000', 0.35)
        elif 0.05 < n.z < 0.9 and c.z < 8.0:               # battered footings
            col = U.mix(col, '#000000', 0.1)
        return col
    U.paint(body, shade)

    # ------------------------------------------------------------------ crack (grows upward)
    # in the bay between the central tower (x -18) and the left buttress (x -31.1), 0.6 m in front
    # of the curtain face (clear of its footing and string course), below the curtain top (26 m)
    cx0, cy = -24.5, CURTAIN[0] + 0.62
    lo, hi = -28.6, -20.4                  # centre-line clamp: the ribbon stays inside the bay

    def clampx(x):
        return min(hi, max(lo, x))
    pts = [(cx0, 0.0)]
    x, z, side = cx0, 0.0, 1
    while z < 23.8:
        z = min(24.8, z + rng.uniform(3.2, 5.0))
        side = -side if rng.random() < 0.8 else side
        x = clampx(x + side * rng.uniform(1.8, 3.4))
        pts.append((x, z))
    verts, faces = [], []

    def ribbon(path, w0, w1):
        base = len(verts)
        n = len(path)
        for i, (px, pz) in enumerate(path):
            w = w0 + (w1 - w0) * i / (n - 1)
            verts.append((px - w / 2, cy, pz))
            verts.append((px + w / 2, cy, pz))
        for i in range(n - 1):
            a = base + 2 * i
            faces.append((a, a + 1, a + 3, a + 2))
    ribbon(pts, 3.2, 1.0)
    # two branches splitting off the main crack
    for k, (dx, dz) in ((2, (-5.5, 6.5)), (4, (4.5, 6.0))):
        bx, bz = pts[k]
        ribbon([(bx, bz), (clampx(bx + dx * 0.55), bz + dz * 0.45), (clampx(bx + dx), min(24.5, bz + dz))], 1.8, 0.6)
    crack = L.mesh_object('crack', verts, faces, material=crack_m)
    for poly in crack.data.polygons:           # every strip faces the viewer (+Y)
        if poly.normal.y < 0:
            poly.flip()
    L.shade_flat(crack)
    U.paint(crack, lambda p, n, m, c: '#ffffff')
    L.part(crack, 'crack', pivot=(cx0, cy, 0.0))

    # ------------------------------------------------------------------ plaque light frame
    def xz(pts2, y):
        return [(-u, y, PLAQUE_Z + v) for u, v in pts2]
    fo, fi = U.chamfer_rect(pw + 3.2, ph + 3.2, 1.2), U.chamfer_rect(pw + 0.3, ph + 0.3, 0.3)
    yb, yf = MID_T[0] - 0.05, MID_T[0] + 0.66
    frame = U.loft('glow_plaque', [xz(fo, yb), xz(fo, yf), xz(fi, yf), xz(fi, yb)], glow,
                   cap_start=False, cap_end=False)
    U.paint(frame, lambda p, n, m, c: '#ffffff')
    L.part(frame, 'glow_plaque', pivot=(0, MID_T[0], PLAQUE_Z))

    # ------------------------------------------------------------------ socket
    L.socket('socket_banner', (0, MID_T[0] + 0.52, PLAQUE_Z), direction=(0, 1, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('wall_a'), budget='prop')
