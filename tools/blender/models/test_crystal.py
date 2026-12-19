"""test_crystal: pipeline test asset, a faceted energy crystal on a small pedestal.

Kind: prop (budget 300-2000 tris). Units: meters. Origin: center of the pedestal's
bottom, on the ground. Front: glTF -Z (Blender +Y); the gold plaque faces front.

Nodes (names the game can rely on):
  base     static pedestal: stone body, gold belt, rim, claws and front plaque
  crystal  translucent shard cluster; origin = top center of the pedestal, so
           crystal.rotation.y spins it and crystal.position.y bobs it
  glow     emissive core inside the main shard, child of crystal; origin = core
           center, so glow.scale pulses in place (material 'core', emissiveIntensity 2.5)
Materials: stone, gold, crystal (alpha blend), core (emissive).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/test_crystal.py -- [out.gltf]
"""
import math
import os
import random
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import lib as L  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

TOP = 0.215        # height of the pedestal's top face
RIM_R = 0.262      # radius of the top rim


def shard(name, height, radius, mat, rng, tip=0.24):
    """Hexagonal crystal with a two-step point and chamfered (bevelled) edges.
    Local origin at its foot; the foot sinks 4 cm below the origin."""
    scales = [rng.uniform(0.84, 1.14) for _ in range(6)]
    profile = [(radius * 0.8, -0.04),
               (radius, 0.06 * height),
               (radius * 1.05, (1.0 - tip) * height),
               (radius * 0.7, (1.0 - tip * 0.42) * height),
               (0.0, height)]
    obj = L.lathe(name, profile, segments=6, material=mat, smooth=False,
                  phase=rng.uniform(0.0, 60.0), column_scale=scales)
    L.bevel(obj, width=radius * 0.08, segments=1, angle=20.0)
    return obj


def place(obj, location, azimuth_deg, lean_deg, spin_deg=0.0):
    """Stand obj at `location`, leaning outward toward `azimuth_deg` (0 = +X, 90 = front)."""
    az = math.radians(azimuth_deg)
    axis = Vector((-math.sin(az), math.cos(az), 0.0))
    obj.matrix_world = (Matrix.Translation(Vector(location))
                        @ Matrix.Rotation(math.radians(lean_deg), 4, axis)
                        @ Matrix.Rotation(math.radians(spin_deg), 4, 'Z'))


def build():
    L.reset_scene(seed=7)
    rng = random.Random(7)
    stone = L.pbr_material('stone', '#3d4554', metallic=0.15, roughness=0.55)
    gold = L.pbr_material('gold', '#e0aa48', metallic=0.55, roughness=0.32)
    crystal = L.pbr_material('crystal', '#2fa6ee', metallic=0.0, roughness=0.08, alpha=0.62,
                             emissive='#0f5c9e', emissive_strength=0.8)
    core = L.pbr_material('core', '#d2ffff', emissive='#3cecff', emissive_strength=2.5)

    # --- pedestal: 8-sided stepped plinth, a flat face toward the front (+Y)
    body = L.lathe('pedestal', [(0.40, 0.0), (0.40, 0.045), (0.355, 0.07), (0.335, 0.075),
                                (0.305, 0.175), (0.33, 0.18), (0.33, 0.20), (0.29, TOP)],
                   segments=8, phase=22.5, material=stone, smooth=True, angle=30.0)
    L.bevel(body, width=0.005, segments=1, angle=30.0)
    L.shade_smooth(body, angle=30.0, weighted=True)

    belt = L.lathe('belt', [(0.318, 0.100), (0.334, 0.106), (0.330, 0.140), (0.313, 0.146)],
                   segments=8, phase=22.5, material=gold, smooth=True, angle=30.0, cap=False)
    rim = L.lathe('rim', [(0.27, TOP - 0.012), (RIM_R + 0.006, TOP), (RIM_R, TOP + 0.016),
                          (0.21, TOP + 0.016), (0.205, TOP - 0.002)],
                  segments=8, phase=22.5, material=gold, smooth=True, angle=30.0, cap=False)
    # front plaque over the belt on the +Y (front) face; apothem = r * cos(22.5 deg)
    apothem = 0.334 * math.cos(math.radians(22.5))
    plaque = L.bevel_box('plaque', (0.13, 0.018, 0.075), location=(0.0, apothem + 0.003, 0.123),
                         bevel_width=0.005, segments=1, material=gold)
    # four curved claws on the diagonals, tapering toward the crystal
    claws = []
    for k in range(4):
        az = math.radians(45.0 + 90.0 * k)
        c, s = math.cos(az), math.sin(az)
        pts = [(r * c, r * s, z) for r, z in ((0.262, TOP - 0.01), (0.272, TOP + 0.06), (0.17, TOP + 0.13))]
        claws.append(L.curve_to_mesh('claw%d' % k, pts, radius=0.015, radii=[1.0, 0.85, 0.4],
                                     resolution=3, bevel_resolution=1, material=gold))
    base = L.join([body, belt, rim, plaque] + claws, 'base')

    # --- crystal cluster: main shard plus satellites between the claws
    main = shard('main', 0.66, 0.098, crystal, rng)
    place(main, (0.0, 0.0, TOP), 30.0, 4.0)
    core_at = main.matrix_world @ Vector((0.0, 0.0, 0.26))   # on the main shard's axis
    shards = [main]
    for i, (az, lean, h, rad, dist) in enumerate([(5, 26, 0.36, 0.052, 0.11), (92, 20, 0.30, 0.046, 0.12),
                                                  (178, 30, 0.42, 0.056, 0.11), (262, 24, 0.27, 0.042, 0.12),
                                                  (330, 34, 0.22, 0.036, 0.15)]):
        sh = shard('sat%d' % i, h, rad, crystal, rng)
        a = math.radians(az + rng.uniform(-6, 6))
        place(sh, (dist * math.cos(a), dist * math.sin(a), TOP), az, lean, rng.uniform(0, 60))
        shards.append(sh)
    cluster = L.join(shards, 'crystal')
    L.part(cluster, 'crystal', pivot=(0.0, 0.0, TOP))

    # --- emissive core inside the main shard (faceted bipyramid)
    glow = L.lathe('glow', [(0.0, -0.11), (0.040, -0.035), (0.046, 0.05), (0.0, 0.17)],
                   segments=6, phase=30.0, material=core, smooth=False)
    place(glow, core_at, 30.0, 4.0)
    L.part(glow, 'glow')                 # its origin is already the core's center
    L.parent(glow, cluster)

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('test_crystal'), budget='prop')
