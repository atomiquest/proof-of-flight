"""family_haskell: language family landmark for Haskell, a tall lambda arch on a rock islet top.

Kind: prop (ASSETS.md section 6: 500-1,200 tris; export budget 'prop'). Units: meters.
Instanced in the game (max 8), shading 'lambert'. Size 9.96 x 10.20 x 6.02 m (w x h x d).
Origin: base centre on the ground (lowest point at z = 0; glTF y = 0).
Front: glTF -Z (Blender +Y): the face of the letter, which reads as a lambda from the front.

Shape: a plain Greek lambda (no bind bars), 2 m thick, carved as one bevelled solid from a
single outline: the long stroke drops straight from its flat top, then bows like an arch down
to the right foot; the short leg leaves it 2/3 of the way up and runs to the left foot; the V
between the two legs is rounded into an arch (crown 4.27 m up, 3.3 m clear above the rock)
where the ring hangs. The letter stands on a dark, faceted, flat-shaded rock islet top (like
family_lean's base): a low, broken-up mound (about 1 m) that keeps the arch open, and a
boulder centred on each foot, wider than the letter's depth, so both feet plunge cleanly into
the rock (about 1.3-2 m up) from the front and the back.

Nodes:
  body          static: the lambda and the rock, one mesh with 2 materials, so Three.js r128
                loads it as a Group of 2 meshes (body_1 = `body`: the lambda, 620 tris;
                body_2 = `dark`: the rock, 174 tris).
  socket_crest  glTF (1.70, 10.20, 0.00): on the flat, level top of the long stroke. Identity
                rotation: local -Z points front, local +Y up. The function crest sits here.
                Top-level.
  socket_ring   glTF (-0.18, 4.22, 0.00): inside the arch, 5 cm under its crown, centred in
                depth: where the ring hangs and the ring tether starts. Local -Z points +X
                (glTF), the road side when the landmark stands on the player's right; for a
                landmark on the left use the mirrored point (0.18, 4.22, 0). Never mirror the
                mesh itself: the letter would read backwards. Top-level.
No animated nodes.
Materials (2):
  body  #ffffff, metallic 0, roughness 0.65, vertex colours: the lambda. The game tints it with
        the lifted language colour (instance colour), or swaps it for the shared glass on
        mirror forks (aws then reads as a glass lambda on dark rock).
  dark  #2b2826, roughness 0.8: the rock. Not tinted.
Vertex colours (COLOR_0 on both primitives): `body` gets the two-stop vertical gradient,
#b8b8b8 at z = 0 to #ffffff at the top (10.2 m); `dark` is painted constant #ffffff, so it
renders at the authored #2b2826 (the M4 convention).
Triangles: 794. Draw calls: 2 (body x 2 materials).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/family_haskell.py -- [out.gltf]
"""
import math
import os
import random
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m3_util as U  # noqa: E402

DEPTH = 2.0                       # thickness of the letter (Blender y)
# The letter is drawn as the player sees it from the front: (u, z) with u to the viewer's right,
# which is Blender -x (front = +Y, so the asset's +X is on the viewer's left).
LONG = [(-1.7, 10.2), (-1.7, 8.6), (2.7, 4.6), (3.1, 0.2)]    # long stroke, cubic Bezier (u, z)
SHORT = [(0.25, 6.9), (-3.0, 0.3)]                              # short leg, straight (u, z)
LONG_W = (0.95, 0.92)              # half widths of the long stroke, top and foot
SHORT_W = 0.68                    # half width of the short leg
FILLET_R = 0.8                    # radius of the arch's rounded crown
MOUND_H = 1.05                    # height of the rock mound between the feet (under the arch)


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1])


def unit(v):
    n = math.hypot(v[0], v[1])
    return (v[0] / n, v[1] / n)


def ux(pts):
    """Viewer (u, z) -> Blender (x, z)."""
    return [(-u, z) for u, z in pts]


def seg_hit(p, q, a, b):
    """(point, t) where segment pq meets segment ab (2D), else None."""
    d = (q[0] - p[0]) * (b[1] - a[1]) - (q[1] - p[1]) * (b[0] - a[0])
    if abs(d) < 1e-12:
        return None
    t = ((a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0])) / d
    s = ((a[0] - p[0]) * (q[1] - p[1]) - (a[1] - p[1]) * (q[0] - p[0])) / d
    if 0.0 <= t <= 1.0 and 0.0 <= s <= 1.0:
        return (p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])), t
    return None


def poly_hit(pa, pb):
    """First crossing of polylines pa and pb: (point, index into pa, index into pb)."""
    for i in range(len(pa) - 1):
        for j in range(len(pb) - 1):
            h = seg_hit(pa[i], pa[i + 1], pb[j], pb[j + 1])
            if h:
                return h[0], i, j
    raise ValueError('polylines do not cross')


def closest(poly, c):
    """Closest point of polyline poly to c: (point, segment index)."""
    best = None
    for i in range(len(poly) - 1):
        p, q = poly[i], poly[i + 1]
        dx, dz = q[0] - p[0], q[1] - p[1]
        t = max(0.0, min(1.0, ((c[0] - p[0]) * dx + (c[1] - p[1]) * dz) / (dx * dx + dz * dz)))
        x = (p[0] + t * dx, p[1] + t * dz)
        d = math.hypot(x[0] - c[0], x[1] - c[1])
        if best is None or d < best[0]:
            best = (d, x, i)
    return best[1], best[2]


def offset(pts, widths, side):
    """Edge of a stroke: the centerline moved by its half width along the left normal (side +1)
    or the right normal (side -1)."""
    out = []
    n = len(pts)
    for i, (x, z) in enumerate(pts):
        a, b = pts[max(i - 1, 0)], pts[min(i + 1, n - 1)]
        tx, tz = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(tx, tz)
        w = widths[i] if isinstance(widths, (list, tuple)) else widths
        out.append((x - side * tz / ln * w, z + side * tx / ln * w))
    return out


def lambda_outline():
    """The letter's outline (u, z) as one simple polygon, and the crown of the arch.
    Long stroke from the top down to the right foot; the short leg from inside it down to
    the left foot; the V between the two inner edges is rounded by a circle of FILLET_R
    tangent to both."""
    n = 16
    long_pts = U.bezier_points(LONG, n)
    long_w = [LONG_W[0] + (LONG_W[1] - LONG_W[0]) * i / n for i in range(n + 1)]
    leg_pts = [SHORT[0], SHORT[1]]
    outer = offset(long_pts, long_w, +1.0)          # upper-right edge, top -> foot
    inner = offset(long_pts, long_w, -1.0)          # lower-left edge (the arch side), top -> foot
    # the stroke leaves the top straight down, so its end is cut flat (a level seat for the crest)
    outer[0] = (LONG[0][0] + long_w[0], LONG[0][1])
    inner[0] = (LONG[0][0] - long_w[0], LONG[0][1])
    leg_in = offset(leg_pts, SHORT_W, +1.0)         # leg edge on the arch side, top -> foot
    leg_out = offset(leg_pts, SHORT_W, -1.0)        # leg's upper-left edge, top -> foot
    # upper crotch: where the leg's upper-left edge leaves the long stroke
    j1, j1_i, _ = poly_hit(inner, leg_out)
    # fillet: its centre lies FILLET_R inside the opening from both inner edges
    fine = U.bezier_points(LONG, 160)
    fine_w = [LONG_W[0] + (LONG_W[1] - LONG_W[0]) * i / 160.0 for i in range(161)]
    centre, _, _ = poly_hit(offset(fine, [w + FILLET_R for w in fine_w], -1.0),
                            offset(leg_pts, SHORT_W + FILLET_R, +1.0))
    t1, t1_i = closest(inner, centre)               # tangent point on the long stroke
    t2, _ = closest(leg_in, centre)                 # tangent point on the leg
    apex, _, _ = poly_hit(inner, leg_in)
    bis = unit(sub(centre, apex))
    a1 = math.atan2(t1[1] - centre[1], t1[0] - centre[0])
    a2 = math.atan2(t2[1] - centre[1], t2[0] - centre[0])
    ac = math.atan2(-bis[1], -bis[0])               # the crown: the arc point nearest the apex
    span = (a2 - a1) % (2.0 * math.pi)
    if (ac - a1) % (2.0 * math.pi) > span:
        span -= 2.0 * math.pi
    arc = [(centre[0] + FILLET_R * math.cos(a1 + span * k / 8.0),
            centre[1] + FILLET_R * math.sin(a1 + span * k / 8.0)) for k in range(1, 8)]
    crown = (centre[0] - bis[0] * FILLET_R, centre[1] - bis[1] * FILLET_R)
    ring = list(outer)                                  # top -> right foot (outer edge)
    ring += inner[n:t1_i:-1] + [t1]                     # right foot -> up the arch side to t1
    ring += arc + [t2]                                  # round crown -> leg
    ring += [leg_in[1], leg_out[1]]                     # down the leg to its foot, across it
    ring += [j1]                                        # up the leg's upper-left edge
    ring += inner[j1_i::-1]                             # up the long stroke to the top
    return ring, crown


def lambda_glyph(mat):
    ring, crown = lambda_outline()
    glyph = U.prism('lambda', ux(ring), DEPTH, mat)
    L.bevel(glyph, width=0.24, segments=2, angle=30.0)
    L.shade_smooth(glyph, angle=75.0, weighted=True)
    return glyph, crown


def build():
    L.reset_scene(seed=11)
    rng = random.Random(11)
    mats = U.materials(dark=True)
    body_mat, dark_mat = mats['body'], mats['dark']

    glyph, crown = lambda_glyph(body_mat)
    rng_b = random.Random(12)          # the boulders draw from their own stream
    # dark rock islet top (like family_lean's base): a low, broken-up faceted mound that keeps
    # the arch open, and a boulder over each foot so the letter grows out of the rock
    # (u = viewer right = Blender -x)
    mound = U.rock('mound', 4.0, MOUND_H, 9, rng, dark_mat, location=(-0.1, -0.1, 0.0), squash_y=0.74,
                   profile=[(1.0, 0.0), (1.05, 0.3), (0.92, 0.64), (0.62, 0.88), (0.0, 1.0)],
                   jitter=0.16, jitter_xy=0.03)
    # each boulder is centred on its foot and on the letter's depth, wide enough that even its
    # narrowest facet clears the 2 m thick foot, so the feet plunge cleanly into the rock
    boulder_r = U.rock('boulder_r', 2.0, 2.3, 7, rng_b, dark_mat, location=(-3.3, 0.0, 0.0),
                       profile=[(1.0, 0.0), (1.08, 0.4), (0.88, 0.82), (0.45, 1.0)])
    boulder_l = U.rock('boulder_l', 1.85, 2.0, 7, rng_b, dark_mat, location=(3.0, 0.0, 0.0),
                       profile=[(1.0, 0.0), (1.08, 0.4), (0.88, 0.82), (0.45, 1.0)])
    body = L.join([glyph, mound, boulder_r, boulder_l], 'body')

    z0, z1 = U.world_z_range([body])
    U.paint_family([body], 0.0, z1)

    L.socket('socket_crest', (-LONG[0][0], 0.0, z1), direction=(0, 1, 0))
    L.socket('socket_ring', (-crown[0], 0.0, crown[1] - 0.05), direction=(1, 0, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('family_haskell'), budget='prop')
