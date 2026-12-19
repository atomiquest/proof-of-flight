"""family_lean: Lean language family landmark, a cluster of proof crystals with a glowing core.

Kind: prop (family landmark, budget 500-1,200 tris). Units: meters. Origin: base centre
on the ground (the islet top). Front: glTF -Z (Blender +Y): the glowing core stands at
the front of the cluster, framed by the crystals.

Size: three faceted, chamfered hexagonal crystals (9.5, 6.7 and 4.6 m long; their points
stand at about 10, 7.2 and 5.2 m) leaning outward from a faceted dark rock base with two
boulders and two small shards, around a soft inner core crystal; 10.0 m tall, 7.7 m wide,
5.6 m deep.

Nodes (Three.js names; all are root-level siblings, so a node's rest matrix is its own):
  body          static: rock base, boulders, the three crystals and two shards. Materials
                `dark` (rock) and `body` (crystals), so it arrives as a Group of 2 meshes.
  glow          the soft inner core (a smooth, double-pointed gem 4.6 m tall, its foot in the
                rock), one material (`glow`), so it arrives as a Mesh; origin = its centre,
                (0, 3.28, -1.31). Pulse material.emissiveIntensity (and/or scale).
                WORLD: leave `glow` UNTINTED for this family (no `language` tint, no instance
                colour). Lean's lifted language colour is proof teal, the core's own hue, so a
                tinted core reads as a fourth crystal; untinted on its white base it stays a
                pale teal light, brighter than the tinted crystals.
  socket_crest  0.15 m above the centre of the tallest crystal's point as built (the chamfer
                cut the apex to a small hexagonal facet, centre (-0.18, 9.96, 1.55)), so
                (-0.18, 10.11, 1.55). Local -Z = front, +Y up.
  socket_ring   the +X side of the rock base, (3.85, 1.7, -0.2), local -Z pointing +X. +X
                faces the road when the landmark stands on the road's right; for a landmark
                on the road's left use (-x, y, z) and point -X (do not mirror instances:
                InstancedMesh culling).
Materials (3):
  body  #ffffff, rough 0.65, vertex colours: vertical gradient #b8b8b8 (y 0) to #ffffff
        (y 10); tint `language` (or `glass` for mirror forks) multiplies it.
  dark  #2b2826, rough 0.8: the rock base (stays opaque under the glass variant).
  glow  #ffffff, emissive proof teal #4fb3bf k 0.8 (the core; under the 0.9 cap for cyan).
Triangles: 910 (body 862, glow 48). Draw calls: 3 (body x2, glow).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/family_lean.py -- [out.gltf]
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
import _m4_util as U  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

TOP = 9.98         # the tallest point: gradient 1.0


def place(obj, location, azimuth_deg, lean_deg, spin_deg=0.0):
    """Stand obj at `location`, leaning toward `azimuth_deg` (0 = +X, 90 = front +Y)."""
    az = math.radians(azimuth_deg)
    axis = Vector((-math.sin(az), math.cos(az), 0.0))
    obj.matrix_world = (Matrix.Translation(Vector(location))
                        @ Matrix.Rotation(math.radians(lean_deg), 4, axis)
                        @ Matrix.Rotation(math.radians(spin_deg), 4, 'Z'))
    L._sync()
    return obj


def crystal(name, length, radius, mat, rng, foot=0.45):
    """Hexagonal prism with a two-step point, irregular facets, chamfered edges.
    Local origin on its axis; the foot extends `foot` below it (buried in the rock)."""
    scales = [rng.uniform(0.88, 1.1) for _ in range(6)]
    prof = [(radius * 0.9, -foot), (radius, 0.0), (radius * 1.04, length * 0.72),
            (radius * 0.6, length * 0.87), (0.0, length)]
    obj = L.lathe(name, prof, segments=6, material=mat, smooth=False,
                  phase=rng.uniform(0.0, 60.0), column_scale=scales)
    L.bevel(obj, width=radius * 0.09, segments=1, angle=20.0)
    return obj


def rock(name, prof, segments, location, scale_y, mat, rng, jitter=0.14):
    """Faceted rock: a lathe with irregular columns, then every vertex above the ground
    nudged a little (the bottom stays flat on the islet)."""
    obj = L.lathe(name, prof, segments=segments, material=mat, smooth=False,
                  phase=rng.uniform(0.0, 40.0),
                  column_scale=[rng.uniform(0.82, 1.12) for _ in range(segments)])
    for v in obj.data.vertices:
        if v.co.z > 0.05:
            v.co.x += rng.uniform(-jitter, jitter)
            v.co.y += rng.uniform(-jitter, jitter)
            v.co.z += rng.uniform(-jitter, jitter)
        v.co.y *= scale_y
    obj.location = location
    return obj


def build():
    L.reset_scene(seed=28)
    rng = random.Random(28)
    body_m = L.pbr_material('body', '#ffffff', roughness=0.65, vertex_colors=True)
    dark_m = L.pbr_material('dark', '#2b2826', roughness=0.8)
    glow_m = L.pbr_material('glow', '#ffffff', roughness=0.5, emissive='#4fb3bf', emissive_strength=0.8)

    # --- rock base: a faceted mound plus two boulders
    base = rock('rock', [(3.4, 0.0), (3.6, 0.55), (3.15, 1.3), (2.2, 1.95), (0.9, 2.3), (0.0, 2.35)],
                10, (0.0, 0.0, 0.0), 0.85, dark_m, rng)
    b1 = rock('boulder1', [(1.0, 0.0), (1.15, 0.45), (0.85, 1.0), (0.3, 1.3), (0.0, 1.32)], 6,
              (2.95, 1.25, 0.0), 1.0, dark_m, rng, jitter=0.08)
    b2 = rock('boulder2', [(0.8, 0.0), (0.92, 0.35), (0.65, 0.8), (0.0, 0.95)], 6,
              (-2.85, 1.45, 0.0), 1.0, dark_m, rng, jitter=0.06)

    # --- three crystals leaning outward from the rock (tips at about 10.3, 7.2 and 5.2 m),
    #     and two small shards at its foot
    tall = place(crystal('tall', 9.5, 1.35, body_m, rng), (0.15, -0.65, 0.9), 250.0, 6.0, 8.0)
    mid = place(crystal('mid', 6.7, 1.02, body_m, rng), (-1.3, 0.15, 1.0), 165.0, 21.0, 25.0)
    small = place(crystal('small', 4.6, 0.82, body_m, rng), (1.35, 0.4, 1.0), 15.0, 25.0, 40.0)
    shard_a = place(crystal('shard_a', 1.7, 0.4, body_m, rng, foot=0.25), (-2.3, 1.35, 0.6),
                    140.0, 38.0, 10.0)
    shard_b = place(crystal('shard_b', 2.0, 0.44, body_m, rng, foot=0.25), (2.35, -0.95, 0.65),
                    320.0, 32.0, 30.0)
    body = L.join([base, b1, b2, tall, mid, small, shard_a, shard_b], 'body')
    U.paint(body, lambda w, n, co, m: U.grad(w.z / TOP) if m == 'body' else '#ffffff')

    # the tall crystal's point as built: the chamfer cut its apex down to a small hexagonal
    # facet (6 vertices within 0.45 m of the highest one; nothing else within 0.6 m), so take
    # that facet's centre, not the unbevelled apex
    pts = [body.matrix_world @ v.co for v in body.data.vertices]
    apex = max(pts, key=lambda c: c.z)
    facet = [c for c in pts if (c - apex).length < 0.6]
    assert len(facet) == 6, len(facet)
    tip = sum(facet, Vector()) / len(facet)

    # --- the soft core: a smooth elongated gem cradled at the front of the cluster
    core = L.lathe('glow', [(0.0, -0.3), (0.72, 0.8), (0.92, 2.2), (0.66, 3.4), (0.0, 4.3)],
                   segments=8, material=glow_m, smooth=True, angle=80.0, phase=22.5)
    place(core, (0.05, 1.0, 1.3), 100.0, 9.0)
    centre = core.matrix_world @ Vector((0.0, 0.0, 2.0))
    U.paint(core, lambda w, n, co, m: '#ffffff')
    L.part(core, 'glow', pivot=tuple(centre))

    L.socket('socket_crest', (tip.x, tip.y, tip.z + 0.15))
    L.socket('socket_ring', (3.85, 0.2, 1.7), direction=(1, 0, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('family_lean'), budget='prop')
