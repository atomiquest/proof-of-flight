"""crest_lambda: function crest of the drills and compilers (haste-compiler, scala,
scala-99, erlang99, prep, options, corrode).

A thick, chunky Greek lambda (a plain letter: no chevron, no bars, nothing of any
language logo) with softly rounded edges, standing on a two-tier plinth (a chamfered slab
and a smaller chamfered step on it), so the base reads as designed. The long stroke
runs from a hooked top-left down to the bottom right, the short leg from its middle down
to the bottom left, as the player reads it from the front.

Kind: prop (crest; ASSETS.md range 300-500 tris). Units: meters.
Origin: base centre (the mount point on a landmark's socket_crest), lowest point at y = 0.
Front: glTF -Z (Blender +Y): the lambda reads correctly (not mirrored) from the front.
Shading in the game: lambert (MeshLambertMaterial keeps colour and vertex colours).

Nodes (names the game can rely on):
  body   root, static, the whole crest (one material, so it arrives as a Mesh).
Materials (1 -> 1 draw call):
  body   '#ffffff', vertex colours = two-stop gradient #b8b8b8 (plinth foot) to #ffffff
         (top of the lambda), roughness 0.55. Tint: the crest colour '#8f7ad6'.
Triangles: 464 (glyph 376, plinth 44, step 44).
Size 1.56 x 1.92 x 0.84 m (glyph 1.62 m tall, 0.40 m thick, on a 0.32 m two-tier plinth).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/crest_lambda.py -- [out.gltf]
"""
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m5_util as U  # noqa: E402

GH = 1.62                # glyph height
DEPTH = 0.40             # glyph thickness (Y)
BASE = (1.56, 0.84, 0.24)    # plinth, lower tier
STEP_IN, STEP_H = 0.06, 0.08  # upper tier: inset from the lower tier's edges, height


def glyph_outline():
    """Lambda outline in SCREEN coordinates (x to the viewer's right, z up), GH tall and
    centred in x, counter-clockwise from the short leg's bottom-left corner. Built from the
    stroke lines at a 1.5 design height: a heavy long stroke (0.33) from a hooked top-left
    to the bottom right, a lighter short leg (0.25) from its middle to the bottom left."""
    import math
    hgt = 1.5
    xt, xb, w_long = -0.30, 0.42, 0.33           # long stroke centre at top / bottom, width
    xs, slope, w_leg = -0.48, 0.565, 0.25        # short leg foot centre, dx/dz, width
    hl = 0.5 * w_long / math.cos(math.atan((xb - xt) / hgt))     # horizontal half-widths
    hs = 0.5 * w_leg / math.cos(math.atan(slope))
    k = (xt - xb) / hgt                          # long stroke centre: xb + k * z

    def long_left(z):
        return xb + k * z - hl

    def meet(off):                               # short leg edge (xs + slope z + off) = long left edge
        z = (xb - hl - xs - off) / (slope - k)
        return (xs + slope * z + off, z)

    hook = [(-0.42, 1.5), (-0.58, 1.49), (-0.65, 1.45), (-0.675, 1.37), (-0.635, 1.28),
            (-0.535, 1.245), (-0.43, 1.225)]
    z_i = 1.17
    pts = ([(xs - hs, 0.0), (xs + hs, 0.0), meet(hs), (xb - hl, 0.0), (xb + hl, 0.0),
            (xt + hl, hgt)] + hook + [(long_left(z_i), z_i), meet(-hs)])
    sc = GH / hgt
    pts = [(x * sc, z * sc) for x, z in pts]
    xs_ = [p[0] for p in pts]
    cx = 0.5 * (min(xs_) + max(xs_))
    return [(x - cx, z) for x, z in pts]


def build():
    L.reset_scene(seed=9)
    body_m = U.body_material(roughness=0.55)

    plinth = L.bevel_box('plinth', BASE, location=(0.0, 0.0, 0.0), bevel_width=0.05, segments=1,
                         material=body_m, origin='bottom')
    step = L.bevel_box('step', (BASE[0] - 2 * STEP_IN, BASE[1] - 2 * STEP_IN, STEP_H + 0.01),
                       location=(0.0, 0.0, BASE[2] - 0.01), bevel_width=0.03, segments=1,
                       material=body_m, origin='bottom')
    z2 = BASE[2] + STEP_H
    outline = [(x, z + z2 - 0.02) for x, z in U.screen_to_x(glyph_outline())]
    lam = U.prism('lambda', outline, -DEPTH * 0.5, DEPTH * 0.5, body_m)
    L.bevel(lam, width=0.05, segments=2, angle=30.0)   # wider is capped by the clamp at the hook
    L.shade_smooth(lam, angle=53.0, weighted=True)   # 45 deg bevel steps soft, sharp corners hard
    body = L.join([plinth, step, lam], 'body')

    L.triangulate()
    L.apply_all_transforms()
    U.paint_gradient(body)


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('crest_lambda'), budget='prop')
