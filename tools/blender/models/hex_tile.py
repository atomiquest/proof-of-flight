"""hex_tile: second pipeline test asset, a bevelled hexagonal floor tile with a glowing rune.

Kind: prop (budget 300-2000 tris). Units: meters. Origin: center of the tile's bottom,
on the ground. Front: glTF -Z (Blender +Y); a flat side and a small metal arrow on the
rim face front, the corners point left/right (+/-X) where the two grips sit.

Nodes (names the game can rely on):
  tile        static: stone hex slab (bevelled prism), metal rim, six corner bolts,
              two side grips (mirrored), front arrow
  glow        emissive rune plate inset in the top, child of tile; origin = plate
              center on the top face, so glow.scale pulses in place
              (material 'rune', emissiveIntensity 1.5)
  socket_top  empty above the rune center, local -Z (Three.js) pointing up: where
              a pickup or effect spawns
Materials: stone, metal, rune (emissive).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/hex_tile.py -- [out.gltf]
"""
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import lib as L  # noqa: E402

R = 0.5          # circumradius of the hexagon (center to corner)
TOP = 0.08       # slab height


def build():
    L.reset_scene(seed=3)
    stone = L.pbr_material('stone', '#59606b', metallic=0.1, roughness=0.6)
    metal = L.pbr_material('metal', '#b9c2cc', metallic=0.5, roughness=0.35)
    rune = L.pbr_material('rune', '#1b2a33', emissive='#ff9a2e', emissive_strength=1.5)

    # --- slab: flat-sided hex prism (cylinder with 6 segments), every edge bevelled;
    #     corners at +-X, a flat side toward the front (+Y)
    slab = L.cylinder('slab', radius=R, depth=TOP, segments=6, material=stone, bevel_width=0.012)

    # --- metal rim: hex ring standing on the top face, same corners as the slab
    rim = L.lathe('rim', [(R * 0.86, TOP - 0.004), (R * 0.88, TOP + 0.012), (R * 0.80, TOP + 0.012),
                          (R * 0.78, TOP - 0.004)], segments=6, material=metal,
                  smooth=True, angle=30.0, cap=False)

    # --- six bolts on the rim corners: one modelled at +X, radial copies around Z
    bolt = L.cylinder('bolt', radius=0.022, depth=0.016, segments=8, location=(R * 0.83, 0, TOP + 0.008),
                      material=metal, bevel_width=0.004, bevel_segments=1)
    L.radial_array(bolt, 6, 'Z')

    # --- grips: model the +X one, mirror it across the tile's center plane (world x = 0)
    grip = L.bevel_box('grip', (0.05, 0.16, 0.035), location=(R + 0.01, 0.0, TOP * 0.5),
                       bevel_width=0.008, segments=2, material=metal)
    L.mirror(grip, 'X', about=(0, 0, 0))

    # --- front arrow on the rim (+Y), a small wedge pointing front
    lo, hi = TOP + 0.012, TOP + 0.022
    arrow = L.mesh_object('arrow', [(-0.03, 0.36, lo), (0.03, 0.36, lo), (0.0, 0.41, lo),
                                    (-0.03, 0.36, hi), (0.03, 0.36, hi), (0.0, 0.41, hi)],
                          [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], material=metal)
    L.shade_flat(arrow)

    tile = L.join([slab, rim, bolt, grip, arrow], 'tile')

    # --- glowing rune: thin hex plate on the top face, a separate animatable node
    glow = L.lathe('glow', [(0.0, TOP - 0.002), (0.22, TOP - 0.002), (0.22, TOP + 0.004),
                            (0.17, TOP + 0.008), (0.0, TOP + 0.008)], segments=6, phase=30.0,
                   material=rune, smooth=True, angle=30.0, cap=False)
    L.part(glow, 'glow', pivot=(0, 0, TOP))
    L.parent(glow, tile)

    L.socket('socket_top', (0, 0, TOP + 0.25), direction=(0, 0, 1), parent=tile)

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('hex_tile'), budget='prop')
