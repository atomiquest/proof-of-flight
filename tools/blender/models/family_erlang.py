"""family_erlang: language family landmark for Erlang, five process bubbles budding off a
supervisor, carried on a curved stem that grows out of a faceted rock (Erlang's actor
processes and supervision).

Kind: prop (ASSETS.md section 6: 500-1,200 tris; export budget 'prop'). Units: meters.
Instanced in the game (max 8), shading 'lambert'. Size about 9.1 x 10.0 x 5.8 m (w x h x d).
Origin: base centre on the ground (lowest point at z = 0; glTF y = 0).
Front: glTF -Z (Blender +Y): the cluster's open side, the trunk visible between the buds.

Shape: five smooth spheres with radii 2.6 (the supervisor, on the vertical axis at 7.35 m),
1.9, 1.4, 1.05 and 0.8 m, each budding off its parent (touching, 0.08-0.14 m overlap), on a
dark, tapered, curved trunk. The trunk's foot is sunk 0.3 m into a faceted, flat-shaded dark
rock (9 sides, r about 2.4 m, 1.0 m tall), like family_lean's base. Like a little bonsai on a
stone: tinted bubbles, dark wood and rock.

Nodes:
  body          static: trunk and rock, one mesh, material `dark`, so it arrives as a Mesh.
  bubbles       ANIMATED: all five spheres in one mesh, one material (`body`), 948 tris, so it
                arrives as a Mesh. Pivot (node origin) = the supervisor's centre, glTF
                (0, 7.35, 0). Bob it up and down by 0.3 m along local +Y:
                bubbles.position.y = 7.35 + 0.3 * sin(w t). Over the whole bob the trunk's top
                stays at least 1.5 m inside the supervisor, the trunk always enters it from
                below, and it keeps at least 0.54 m from every other bubble (b2, at the bottom
                of the bob); the lowest bubble keeps 0.6 m from the rock.
  socket_crest  glTF (0, 10.30, 0): 0.35 m above the supervisor's top, so the 0.3 m bob never
                touches the crest (it hovers over the bubble; WORLD may bob the crest with the
                bubbles instead). Identity rotation: local -Z front, +Y up. Top-level, static.
  socket_ring   glTF (2.70, 7.35, 0): 0.1 m off the supervisor's +X equator; local -Z points +X
                (glTF), the road side when the landmark stands on the player's right. For a
                landmark on the left use (-2.70, 7.35, 0), 0.1 m off its -X side. Top-level,
                static. Do not mirror the mesh.
Materials (2):
  body  #ffffff, metallic 0, roughness 0.65, vertex colours: the bubbles. Tinted by the game
        (language colour, or glass on mirror forks).
  dark  #2b2826, roughness 0.8: trunk and rock. Not tinted.
Vertex colours (COLOR_0 on every primitive): `body` gets the two-stop vertical gradient,
#b8b8b8 at z = 0 to #ffffff at the top (10.02 m), painted in the rest pose; `dark` is painted
constant #ffffff, so it renders at the authored #2b2826 (the M4 convention).
Triangles: 1,174 (bubbles 948, body 226). Draw calls: 2 (bubbles, body).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/family_erlang.py -- [out.gltf]
"""
import os
import random
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m3_util as U  # noqa: E402
from mathutils import Vector  # noqa: E402

# Layout in Blender coordinates (x = the asset's right = the viewer's LEFT seen from the front).
SUPER = (0.0, 0.0, 7.35)          # supervisor centre, on the vertical axis
SUPER_R = 2.6
# buds: (name, radius, parent, direction from the parent's centre, overlap with the parent)
BUDS = [
    ('b1', 1.9, 's', (-1.0, -0.3, -0.7), 0.14),
    ('b2', 1.4, 's', (0.8, 0.5, -0.9), 0.12),
    ('b3', 1.05, 'b1', (0.15, 0.55, -1.0), 0.1),
    ('b4', 0.8, 's', (-0.75, 0.4, 0.6), 0.08),
]
CUTS = {2.6: 6, 1.9: 4, 1.4: 3, 1.05: 3, 0.8: 3}   # quads per cube face edge (24-edge supervisor)
ROCK_R, ROCK_H = 2.4, 1.0          # the faceted rock the trunk grows from
FOOT_R = 0.62 * 1.25               # trunk radius at its foot
FOOT_SINK = 0.3                    # the trunk's foot sits this far under the rock's surface


def layout():
    centres = {'s': (Vector(SUPER), SUPER_R)}
    for name, r, par, d, overlap in BUDS:
        pc, pr = centres[par]
        centres[name] = (pc + Vector(d).normalized() * (pr + r - overlap), r)
    return centres


def surface_below(obj, radius):
    """Lowest height of obj's top surface over the disc of `radius` round the vertical axis
    (obj is a lathe rock with a pole on the axis): along each face edge from the pole to the
    upper ring, interpolated at `radius`."""
    me = obj.data
    pole = max(me.vertices, key=lambda v: v.co.z - 10.0 * v.co.xy.length)
    lows = []
    for e in me.edges:
        a, b = (me.vertices[i] for i in e.vertices)
        if pole not in (a, b):
            continue
        rim = b if a == pole else a
        d = rim.co.xy.length
        t = min(1.0, radius / d)
        lows.append(pole.co.z + (rim.co.z - pole.co.z) * t)
    return min(lows)


def build():
    L.reset_scene(seed=3)
    rng = random.Random(3)
    mats = U.materials(dark=True)
    body_mat = mats['body']
    centres = layout()

    spheres = []
    for name, (c, r) in centres.items():
        spheres.append(U.quad_sphere('sph_' + name, r, CUTS[r], location=tuple(c), material=body_mat))
    bubbles = L.join(spheres, 'bubbles')

    # the stone: a low faceted rock, flat shaded like family_lean's base (big painterly facets)
    rock = U.rock('rock', ROCK_R, ROCK_H, 9, rng, mats['dark'],
                  profile=[(1.0, 0.0), (1.07, 0.3), (0.92, 0.66), (0.55, 0.93), (0.0, 1.0)],
                  jitter=0.1, jitter_xy=0.035)
    foot_z = surface_below(rock, FOOT_R) - FOOT_SINK
    sc = Vector(SUPER)
    stem = L.curve_to_mesh('stem', [(0.0, 0.0, foot_z), (-0.1, 0.1, 2.6), (0.9, -0.35, 4.3),
                                    (sc.x, sc.y, sc.z - 0.6)],
                           radius=0.62, radii=[1.25, 0.82, 0.68, 0.6], resolution=3,
                           bevel_resolution=2, material=mats['dark'])
    body = L.join([rock, stem], 'body')

    _, z1 = U.world_z_range([body, bubbles])
    U.paint_family([body, bubbles], 0.0, z1)

    L.part(bubbles, 'bubbles', pivot=tuple(sc))
    L.socket('socket_crest', (sc.x, sc.y, sc.z + SUPER_R + 0.35), direction=(0, 1, 0))
    # 0.1 m off the supervisor's +X equator (the mirrored point is 0.1 m off its -X side)
    L.socket('socket_ring', (SUPER_R + 0.1, sc.y, sc.z), direction=(1, 0, 0))

    L.triangulate()
    L.apply_all_transforms()
    L.log('trunk foot at z %.3f, %.2f m under the rock surface' % (foot_z, FOOT_SINK))


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('family_erlang'), budget='prop')
