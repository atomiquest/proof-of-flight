"""crest_crate: function crest of serialisers, stores and memory (bincode, recycler, bv-rs,
appendvec, rust-brotli, token-omnibus).

A chunky wooden crate: three stacked, chamfered planks (their chamfers meet in deep V
seams), each set a little off the others and the middle one rolled a degree, so it looks
hand-built, framed by four chamfered walnut corner posts that run down to the ground as
feet and stand 8 cm proud of the lid (four corner nubs in the silhouette), and bound by two
walnut straps that loop over the lid and under the floor.

Kind: prop (crest; ASSETS.md range 300-500 tris). Units: meters.
Origin: base centre (the mount point on a landmark's socket_crest); the posts' and straps'
undersides at y = 0. Front: glTF -Z (Blender +Y). Mirror-symmetric in the front view apart
from the hand-set planks.
Shading in the game: lambert (MeshLambertMaterial keeps colour and vertex colours).

Nodes (names the game can rely on):
  body   root, static, the whole crest: planks (material `body`), corner posts and straps
         (material `accent`). Two materials, so Three.js loads it as a Group of two
         meshes (body_1, body_2); InstancedMesh sets get one primitive each. Nothing
         animates.
Materials (2 -> 2 draw calls):
  body    '#ffffff', vertex colours = two-stop gradient #b8b8b8 (bottom plank) to #ffffff
          (lid), roughness 0.75. Tint: the crest colour '#b98a5e'.
  accent  '#6b4a35' walnut posts and straps, roughness 0.6. Not tinted.
Triangles: 452 (planks 3 x 44, posts 4 x 44, straps 2 x 72). Size 1.84 x 1.69 x 1.62 m.

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/crest_crate.py -- [out.gltf]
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

W, D, H = 1.76, 1.52, 1.56       # crate (X, Y, Z)
PLANKS = 3
CHAMFER = 0.055                  # plank chamfer (two meet in each seam)
STRAP_W = 0.24                   # strap width (X)
STRAP_T = 0.05                   # strap thickness (how proud it stands)
STRAP_X = 0.46                   # strap centre offset from the middle
STRAP_R = 0.10                   # strap corner radius (outer surface follows the chamfer)
POST = 0.19                      # corner post (square), proud of both faces by POST_OUT
POST_OUT = 0.04
POST_UP = 0.08                   # the posts rise this far above the lid
PLANK_SHIFT = (0.025, -0.02, 0.03)   # hand-built: each plank's X offset (bottom to top)
PLANK_ROLL = (0.0, 1.0, 0.0)     # and its roll about Y, degrees (the middle one is a bit off)
Z0 = STRAP_T                     # the crate floats on its straps


def strap(name, xc, material):
    """A closed strap loop around the crate in the Y/Z plane (outer face and both sides; the
    inner face lies on the wood and is left out), rounded corners of 2 steps."""
    hy, hz = D * 0.5, H * 0.5
    cz = Z0 + hz
    ring = []          # (inner point, outer point) around the loop, Y/Z
    for sy, sz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        c = Vector((sy * (hy - STRAP_R + 0.02), cz + sz * (hz - STRAP_R + 0.02)))
        for k in range(3):
            a = math.radians(a0 + 45.0 * k)
            d = Vector((math.cos(a), math.sin(a)))
            ring.append((c + d * (STRAP_R - 0.02 - 0.004), c + d * (STRAP_R - 0.02 + STRAP_T)))
    n = len(ring)
    verts = []
    for x in (xc - STRAP_W * 0.5, xc + STRAP_W * 0.5):
        for pin, pout in ring:
            verts.append((x, pin.x, pin.y))
            verts.append((x, pout.x, pout.y))
    faces = []
    off = 2 * n                       # second side
    for i in range(n):
        j = (i + 1) % n
        ii, io, ji, jo = 2 * i, 2 * i + 1, 2 * j, 2 * j + 1
        faces.append((io, jo, off + jo, off + io))        # outer face
        faces.append((ii, ji, jo, io))                    # side at x0
        faces.append((off + ii, off + io, off + jo, off + ji))   # side at x1
    obj = L.mesh_object(name, verts, faces, material)
    me = obj.data
    for poly in me.polygons:          # outward: away from the loop's centre line / strap mid-plane
        c = poly.center
        out = Vector((0.0, c.y, c.z - cz)) if abs(c.x - xc) < STRAP_W * 0.49 else Vector((c.x - xc, 0.0, 0.0))
        if poly.normal.dot(out) < 0:
            poly.flip()
    me.update()
    L.shade_smooth(obj, angle=40.0)
    return obj


def build():
    L.reset_scene(seed=4)
    body_m = U.body_material(roughness=0.75)
    band_m = L.pbr_material('accent', '#6b4a35', metallic=0.0, roughness=0.6)

    ph = H / PLANKS
    planks = [L.bevel_box('plank%d' % i, (W, D, ph), location=(PLANK_SHIFT[i], 0.0, Z0 + (i + 0.5) * ph),
                          rotation=(0.0, PLANK_ROLL[i], 0.0), bevel_width=CHAMFER, segments=1,
                          material=body_m)
              for i in range(PLANKS)]
    # corner posts hide the plank ends and reach the ground as the crate's feet
    posts = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            c = (sx * (W * 0.5 - POST * 0.5 + POST_OUT), sy * (D * 0.5 - POST * 0.5 + POST_OUT), 0.0)
            posts.append(L.bevel_box('post%d' % len(posts), (POST, POST, Z0 + H + POST_UP), location=c,
                                     bevel_width=0.035, segments=1, material=band_m, origin='bottom'))
    straps = [strap('strap%d' % i, x, band_m) for i, x in enumerate((-STRAP_X, STRAP_X))]
    body = L.join(planks + posts + straps, 'body')

    L.triangulate()
    L.apply_all_transforms()
    U.paint_gradient(body)


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('crest_crate'), budget='prop')
