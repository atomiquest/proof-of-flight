"""family_cuda: CUDA language family landmark, a thread-grid tower under a hipped roof.

Kind: prop (family landmark, budget 500-1,200 tris). Units: meters. Origin: base centre
on the ground (the islet top). Front: glTF -Z (Blender +Y); the tower is square, so every
side shows the same 4-wide grid.

Size: a 4 x 4 grid of thin pillars (2 m apart at the base, tapering 12 % inward like a
pylon; corner pillars 0.9 m and edge pillars 0.72 m, both with 0.1 m chamfered edges;
inner pillars 0.6 m) on a two-tier base, with 3 levels of cross-bars (y 3.25, 5.65, 8.05)
and a lit junction box at every crossing, under a crown slab (7.3 m, y 10.2 to 10.7) and
a hipped, chamfered roof cap that rises from 6.0 m wide (y 10.65) to a 2.6 m flat seat
(y 11.6); 11.6 m tall, 7.9 x 7.9 m footprint.

Nodes (Three.js names; all are root-level siblings, so a node's rest matrix is its own):
  body          static: base, 16 pillars, 24 cross-bars, crown slab and hipped cap.
                Material `body`.
  glow          the 48 crossing nodes (16 per level: 1.0 x 1.0 x 0.7 m boxes round the
                pillars, the bars run into them), one material (`glow`), so it arrives as a
                Mesh; origin = the tower axis at the middle bar level (0, 5.65, 0). The game
                pulses it (instance colour on the one material). For the wave the spec asks
                for, use local y in the glow material's shader: the three node levels sit at
                y -2.4, 0 and +2.4 relative to this origin.
  socket_crest  on the cap's flat seat (2.6 x 2.6 m), (0, 11.6, 0); local -Z = front, +Y up.
  socket_ring   the +X face at the middle bar level, (3.6, 5.65, 0), local -Z pointing +X.
                +X faces the road when the landmark stands on the road's right; for a
                landmark on the road's left use (-x, y, z) and point -X (do not mirror
                instances with a negative scale: InstancedMesh culling).
Materials (2 of the allowed 3):
  body  #ffffff, rough 0.65, vertex colours: vertical gradient #b8b8b8 (y 0) to #ffffff
        (y 11.6, the seat); tint `language` multiplies it.
  glow  #ffffff, emissive #ffffff k 0.5 (the crossing nodes, tinted like the body).
Triangles: 1,168 (body 592, glow 576). Draw calls: 2 (body, glow).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/family_cuda.py -- [out.gltf]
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

GRID = (-3.0, -1.0, 1.0, 3.0)   # pillar axes at the base (x and y)
Z0 = 0.95         # top of the base: pillars start here
Z1 = 10.2         # underside of the crown
TOP = 11.6        # the cap's seat (socket_crest)
TAPER = 0.12      # the grid narrows by 12 % from Z0 to Z1
LEVELS = (3.25, 5.65, 8.05)
BAR = 0.17        # bar half width
NODE = (0.5, 0.35)  # crossing node box: horizontal and vertical half size
CHAMFER = 0.1     # outer pillars: square with chamfered edges (8 sides)
CAP = (6.0, 2.6, 10.65)   # hipped cap: base width, seat width, base height (seat at TOP)


def s(z):
    return 1.0 - TAPER * (z - Z0) / (Z1 - Z0)


def pillar(name, px, py, mat):
    """Tapered pillar (sides only: its ends are buried in the base and crown). Corner
    pillars are the thickest, so the tower's silhouette edges read first; the 12 outer
    pillars (every one seen on a face) have chamfered edges (8 sides) that catch the light,
    the 4 inner ones, mostly hidden, stay plain squares."""
    edge = (abs(px) == 3.0) + (abs(py) == 3.0)
    w0 = (0.3, 0.36, 0.45)[edge]
    c0 = CHAMFER if edge else 0.0
    zb, zt = Z0 - 0.05, Z1 + 0.05
    verts = []
    for z, kw in ((zb, 1.0), (zt, 0.88)):
        k = s(z)
        cx, cy = px * k, py * k
        w, c = w0 * kw, c0 * kw
        if c > 0:     # counter-clockwise from above, like the square
            ring = [(w, c - w), (w, w - c), (w - c, w), (c - w, w), (-w, w - c), (-w, c - w),
                    (c - w, -w), (w - c, -w)]
        else:
            ring = [(-w, -w), (w, -w), (w, w), (-w, w)]
        verts += [(cx + x, cy + y, z) for (x, y) in ring]
    n = len(verts) // 2
    faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    obj = U.mesh(name, verts, faces, mat, recalc=False)
    L.shade_flat(obj)
    return obj


def hipped_cap(mat):
    """The crown's top: a hipped, chamfered square frustum rising from the crown slab to a
    flat seat for the crest, so the tower ends in a roof line instead of a table top."""
    sq2 = math.sqrt(2.0)
    cap = L.lathe('crown_hi', [(CAP[0] * 0.5 * sq2, CAP[2]), (CAP[1] * 0.5 * sq2, TOP)], segments=4,
                  phase=45.0, material=mat, smooth=False)
    L.bevel(cap, width=0.1, segments=1, angle=10.0)
    return cap


def node_box(name, c, mat):
    """A lit junction box round the pillar at a crossing."""
    obj = L.bevel_box(name, (2 * NODE[0], 2 * NODE[0], 2 * NODE[1]), location=c, bevel_width=0.0,
                      material=mat)
    L.shade_flat(obj)
    return obj


def bar(name, length, axis, c, mat):
    """Cross-bar with open ends (they stop inside the outer junction boxes)."""
    x, y, z = c
    h, w = length * 0.5, BAR
    if axis == 'X':
        verts = [(x - h, y - w, z - w), (x + h, y - w, z - w), (x + h, y + w, z - w), (x - h, y + w, z - w),
                 (x - h, y - w, z + w), (x + h, y - w, z + w), (x + h, y + w, z + w), (x - h, y + w, z + w)]
        faces = [(0, 1, 5, 4), (3, 7, 6, 2), (0, 3, 2, 1), (4, 5, 6, 7)]
    else:
        verts = [(x - w, y - h, z - w), (x + w, y - h, z - w), (x + w, y + h, z - w), (x - w, y + h, z - w),
                 (x - w, y - h, z + w), (x + w, y - h, z + w), (x + w, y + h, z + w), (x - w, y + h, z + w)]
        faces = [(1, 2, 6, 5), (0, 4, 7, 3), (0, 3, 2, 1), (4, 5, 6, 7)]
    obj = U.mesh(name, verts, faces, mat, recalc=False)
    L.shade_flat(obj)
    return obj


def build():
    L.reset_scene(seed=26)
    body_m = L.pbr_material('body', '#ffffff', roughness=0.65, vertex_colors=True)
    glow_m = L.pbr_material('glow', '#ffffff', roughness=0.5, emissive='#ffffff', emissive_strength=0.5)

    parts = [L.bevel_box('base_lo', (7.9, 7.9, 0.5), bevel_width=0.14, segments=1,
                         material=body_m, origin='bottom'),
             L.bevel_box('base_hi', (7.2, 7.2, Z0 - 0.45), location=(0, 0, 0.45), bevel_width=0.12,
                         segments=1, material=body_m, origin='bottom'),
             L.bevel_box('crown_lo', (7.3, 7.3, 0.5), location=(0, 0, Z1), bevel_width=0.14,
                         segments=1, material=body_m, origin='bottom'),
             hipped_cap(body_m)]
    for i, px in enumerate(GRID):
        for j, py in enumerate(GRID):
            parts.append(pillar('pillar_%d%d' % (i, j), px, py, body_m))
    nodes = []
    for lv, z in enumerate(LEVELS):
        k = s(z)
        span = 2 * (3.0 * k + NODE[0] - 0.05)
        for i, g in enumerate(GRID):
            parts.append(bar('bar_x%d%d' % (lv, i), span, 'X', (0, g * k, z), body_m))
            parts.append(bar('bar_y%d%d' % (lv, i), span, 'Y', (g * k, 0, z), body_m))
        for i, px in enumerate(GRID):
            for j, py in enumerate(GRID):
                nodes.append(node_box('node_%d%d%d' % (lv, i, j), (px * k, py * k, z), glow_m))
    body = L.join(parts, 'body')
    U.paint(body, lambda w, n, co, m: U.grad(w.z / TOP))

    glow = L.join(nodes, 'glow')
    U.paint(glow, lambda w, n, co, m: '#ffffff')
    L.part(glow, 'glow', pivot=(0.0, 0.0, LEVELS[1]))

    L.socket('socket_crest', (0.0, 0.0, TOP))
    L.socket('socket_ring', (3.6, 0.0, LEVELS[1]), direction=(1, 0, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('family_cuda'), budget='prop')
