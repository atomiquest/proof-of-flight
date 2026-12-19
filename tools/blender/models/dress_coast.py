"""dress_coast: Proof Coast dressing, a crystal sea stack (batch M8).

A cliff-walled sea-stack rock column, 9 facets around, with:
  - a deep wave-cut notch at the waterline;
  - near-vertical strata of uneven height (a tall clean cliff band, a short recessed one, an
    overhanging one), separated by sharp 0.6 m ledges and undercuts;
  - a swaying axis and a low dome on top.
It is crowned by one chunky cluster of two faceted teal crystals (15 m and 10 m long,
radius 3.3 and 2.4 m). They grow out of the dome with their feet merged and lean a little
apart. A 9 m stack stands beside it in the water (front-left). Seen 200 to 600 m out in the
blue hour; the crystals carry the glow.

Kind: prop (ASSETS.md 9 range 300-700 tris). Units: meters.
Origin: base centre on the waterline: the stack's flat bottom is y = 0, nothing below it;
stand it on the sea plane. Front: glTF -Z (Blender +Y); both crystals show from the
front (the big one back-left, the small one front-right). Any yaw works.
Size: 15 m (X) x 45 m tall (Y) x 15 m (Z).

Nodes:
  body   the rock (stack and its small neighbour), static, one material `rock` (a Mesh).
  glow   the two crystals, one material `crystal` (a Mesh). Origin = the crown's shared
         foot on the dome, glTF (-0.3, 30.33, 0.15), so a scale pulse grows the crystals
         from the rock. Pulse glow.material.emissiveIntensity and/or glow.scale. It is one
         shared material, so pulsing it pulses every instance.
No sockets.

Materials (2):
  rock     #ffffff, metal 0, rough 0.9, vertex colours: two-stop vertical gradient #b8b8b8
           at y = 0 to #ffffff at the top of the rock (y = 31), flat shaded. Tinted per era
           through the instance colour (Coast #8d7a6c).
  crystal  #7cc9cc, emissive #3aa9b4 at k 0.5, metal 0, rough 0.4, vertex colours: a soft
           gradient #c4c4c4 at each crystal's foot to #ffffff at its tip, flat shaded. Not
           tinted. The exporter folds k into the factor, so the emissive arrives as
           #287b83 with emissiveIntensity 1 (the same light); read the start value from
           the material.
Both Lambert in the game.
Draw calls: 2 (instanced: 2 InstancedMeshes for up to 30). Triangles: 398 (body 306, glow 92).
Fallback: a box column and two prisms.

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/dress_coast.py -- [out.gltf]
"""
import math
import os
import random
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Matrix, Vector  # noqa: E402

import lib as L  # noqa: E402
import _m8_util as U  # noqa: E402

HALF = 7.5          # half footprint (15 x 15 m)
HEIGHT = 45.0       # crystal tip
ROCK_TOP = 31.0

# sea stack profile (radius, height): a flared foot, a deep wave-cut notch, an overhang lip,
# then cliff-walled strata of uneven height (a tall clean cliff band, a short recessed one,
# an overhanging one) whose walls are near vertical and whose steps are sharp 0.6 m ledges
# and undercuts, a chamfered shoulder and a low dome the crystals grow out of
STACK = [(6.6, 0.0), (4.7, 2.0), (6.3, 4.1), (6.2, 10.9), (5.0, 11.5), (5.1, 15.5), (6.0, 16.1),
         (5.6, 24.4), (4.7, 25.0), (4.6, 27.6), (3.9, 29.6), (2.4, ROCK_TOP)]
SIDES = 9           # facets around the stack (the batch's 8 to 9 sided rock facet scale)
# the stack's axis sways a little: (dx, dy) per profile point
SWAY = [(0.0, 0.0), (0.1, 0.0), (0.2, 0.05), (0.35, 0.1), (0.4, 0.1), (0.45, 0.1), (0.35, 0.05),
        (0.2, 0.0), (0.05, -0.05), (-0.15, -0.1), (-0.25, -0.15), (-0.3, -0.15)]


def crystal(name, foot, height, radius, lean_az, lean, spin, rng, mat):
    """Hexagonal crystal with a two-step point and crisp facets (chamfers were tried: they
    soften the read at 200 m and cost 160 tris), its foot sunk 2 m into the rock at `foot`
    (x, y, z), leaning `lean` degrees toward azimuth `lean_az` (0 = +X, 90 = front)."""
    scales = [rng.uniform(0.86, 1.12) for _ in range(6)]
    prof = [(radius * 0.85, -2.0), (radius, 0.4), (radius * 1.05, 0.70 * height),
            (radius * 0.66, 0.87 * height), (0.0, height)]
    obj = L.lathe(name, prof, segments=6, phase=spin, column_scale=scales, material=mat, smooth=False)
    az = math.radians(lean_az)
    axis = Vector((-math.sin(az), math.cos(az), 0.0))
    obj.matrix_world = Matrix.Translation(Vector(foot)) @ Matrix.Rotation(math.radians(lean), 4, axis)
    L.apply_all_transforms([obj])
    return obj


def build():
    L.reset_scene(seed=51)
    rng = random.Random(51)
    rock = L.pbr_material('rock', '#ffffff', metallic=0.0, roughness=0.9, vertex_colors=True)
    cryst = L.pbr_material('crystal', '#7cc9cc', metallic=0.0, roughness=0.4,
                           emissive='#3aa9b4', emissive_strength=0.5, vertex_colors=True)

    # --- the sea stack: a faceted column whose axis sways a little
    stack = U.rock_lathe('stack', (0.0, 0.0, 0.0), STACK, SIDES, rng, jitter=0.08, twist=0.22,
                         dz=0.3, sy=0.92, cap_top=True, cap_bottom=True, material=rock,
                         offsets=SWAY, tilt=(0.1, -0.04))
    # --- a smaller stack beside it in the water (front-left), notched the same way
    small = U.rock_lathe('small', (-4.7, 3.9, 0.0), [(2.4, 0.0), (1.8, 1.1), (2.4, 2.2), (2.2, 5.6),
                                                    (1.8, 6.4), (1.7, 8.0), (0.9, 9.0)],
                         7, rng, jitter=0.08, twist=0.2, dz=0.15, lean=(-0.03, 0.02),
                         cap_top=True, cap_bottom=True, material=rock)
    # keep the footprint exactly 15 x 15 m: scale each half of the rock about the centre
    rocks = [stack, small]
    xs = [v.co.x for o in rocks for v in o.data.vertices]
    ys = [v.co.y for o in rocks for v in o.data.vertices]
    kx = (HALF / max(xs), HALF / -min(xs))
    ky = (HALF / max(ys), HALF / -min(ys))
    for o in rocks:
        for v in o.data.vertices:
            v.co.x *= kx[0] if v.co.x > 0 else kx[1]
            v.co.y *= ky[0] if v.co.y > 0 else ky[1]
        o.data.update()
        L.shade_flat(o)
        L.paint_vertex_colors(o, U.vgrad(0.0, ROCK_TOP))
    L.join(rocks, 'body')

    # --- two chunky teal crystals growing out of the dome as one crown, their feet merged,
    #     leaning a little apart; the big one reaches exactly HEIGHT
    top_c = (-0.3, -0.15, ROCK_TOP - 0.8)        # the crown's shared foot, on the dome's axis
    big_foot = (top_c[0] - 0.9, top_c[1] - 0.4, top_c[2])
    small_foot = (top_c[0] + 1.6, top_c[1] + 1.0, top_c[2] - 0.6)
    d = Vector(big_foot[:2]) - Vector(small_foot[:2])
    small_foot = (small_foot[0] + 0.5 * d.normalized().x, small_foot[1] + 0.5 * d.normalized().y,
                  small_foot[2])                   # 0.5 m toward the big one: the feet merge
    big = crystal('crystal_big', big_foot, 15.0, 3.3, 205.0, 12.0, 10.0, rng, cryst)
    little = crystal('crystal_small', small_foot, 10.0, 2.4, 35.0, 18.0, 35.0, rng, cryst)
    crystals = [big, little]
    dz = HEIGHT - max(v.co.z for o in crystals for v in o.data.vertices)
    for o in crystals:
        for v in o.data.vertices:
            v.co.z += dz
        o.data.update()
        lo, hi = U.z_range([o])
        L.paint_vertex_colors(o, U.vgrad(lo, hi, lo='#c4c4c4'))
    glow = L.join(crystals, 'glow')
    # pivot on the crowns' shared foot on the dome, so a scale pulse grows them from the rock
    L.part(glow, 'glow', pivot=(top_c[0], top_c[1], top_c[2] + dz))
    L.log('glow pivot (glTF): (%.3f, %.3f, %.3f)' % (top_c[0], top_c[2] + dz, -top_c[1]))

    L.triangulate()
    L.apply_all_transforms()
    U.check_tris(300, 700)


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('dress_coast'), budget='prop')
