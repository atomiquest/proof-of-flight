"""crest_rack: function crest of clusters, consensus, build and test (mesos, dcos,
mesos-edsl, PrefixSumFramework, distcc, dcos-erlang-bootstrap, gen_socket, tcp_metrics,
toaster, tower_sim, turbine, mcp, rayoff).

A mini server rack, 0.96 x 1.78 x 1.06 m: a slate cabinet with an overhanging cap, a
recessed plinth, two front rails and a raised, slightly darker panel on each side, holding
four thin server units in near-black slots. Each unit carries a row of four status LEDs
(viewer's left) and a dark drive-bay slot (viewer's right); a glowing LED strip runs down
the right rail. The game renders without shadows, so the slots behind and under the units
and the drive bays carry their darkness in vertex colour (0.3 of the gradient).

Kind: prop (crest; ASSETS.md range 300-500 tris). Units: meters.
Origin: base centre (the mount point on a landmark's socket_crest), lowest point at y = 0.
Front: glTF -Z (Blender +Y): the unit fronts and LED strips.
Shading in the game: lambert (MeshLambertMaterial keeps colour, vertex colours, emissive).

Nodes (names the game can rely on):
  body   root, static: cabinet, cap, plinth, rails, side panels, units and bays;
         material `body`.
  glow   all lights as one mesh, one material `glow`, child of body: 16 status LEDs
         (front-facing quads) and the rail strip (a thin box). Origin = the middle of the
         rack front, glTF (0, 0.90, -0.50). It blinks per instance through the instance
         colour (manifest tint 'glow: set'): PF.assets multiplies the emissive by the
         instance colour (js/assets.js, patch()), so setColorAt(i, 'glow', '#000000')
         turns an instance's LEDs fully off. All 16 LEDs and the strip blink together;
         blinking each rack unit on its own would need separate glow_0..glow_3 nodes.
Materials (2 -> 2 draw calls, one InstancedMesh each):
  body   '#ffffff', vertex colours = two-stop gradient #b8b8b8 (plinth) to #ffffff (cap),
         the slots and drive bays at 0.3 of it, the side panels at 0.85, roughness 0.5.
         Tint: the crest colour '#5c6670'.
  glow   base '#ffd24a' with emissive '#ffd24a' k 0.8 (the LED colour). Not tinted.
Triangles: 480 (body 436: cabinet, cap, plinth, rails, units, bays, side panels 2 x 12; glow 44).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/crest_rack.py -- [out.gltf]
"""
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m5_util as U  # noqa: E402

CW, CD = 0.84, 0.90          # cabinet core width (X) and depth (Y)
PLINTH = 0.12                # plinth height
CAB_H = 1.56                 # cabinet core height (above the plinth)
CAP = 0.10                   # cap thickness
UNITS = 4
UNIT_H, GAP = 0.27, 0.10     # server unit height and the dark gap between units
UNIT_W, UNIT_OUT = 0.62, 0.05  # unit width and how far it stands out of the cabinet front
RAIL_W, RAIL_OUT = 0.10, 0.09  # front rails (posts) and how far they stand out
LED, LED_GAP = 0.055, 0.08   # status LED size and pitch (4 per unit)
STRIP = (0.04, 0.02, 1.30)   # vertical LED strip on the right rail (X, proud, Z)
BAY = (0.20, 0.035, 0.13)    # drive-bay slot (X, Y, Z), 0.01 proud of the unit face
PANEL_IN, PANEL_OUT = 0.10, 0.03   # side panels: inset from the side's edges, how proud
DARK = 0.3                   # vertex colour of the slots and bays, relative to the gradient
PANEL_SHADE = 0.85           # vertex colour of the side panels: they read under flat light


def quad(verts, faces, cx, y, cz, w, h):
    """A front-facing (+Y) square light, as a quad."""
    b = len(verts)
    verts += [(cx + w * 0.5, y, cz - h * 0.5), (cx - w * 0.5, y, cz - h * 0.5),
              (cx - w * 0.5, y, cz + h * 0.5), (cx + w * 0.5, y, cz + h * 0.5)]
    faces.append((b, b + 1, b + 2, b + 3))


def build():
    L.reset_scene(seed=6)
    body_m = U.body_material(roughness=0.5)
    dark_m = U.marker('dark')
    panel_m = U.marker('panel')
    glow_m = L.pbr_material('glow', '#ffd24a', metallic=0.0, roughness=0.4,
                            emissive='#ffd24a', emissive_strength=0.8)

    front = CD * 0.5
    z_cab = PLINTH
    cabinet = L.bevel_box('cabinet', (CW, CD, CAB_H), location=(0.0, 0.0, z_cab),
                          bevel_width=0.04, segments=1, material=body_m, origin='bottom')
    L.apply_modifiers(cabinet)
    # the cabinet front between the rails shows only in the slots around the units: dark
    L.assign_faces(cabinet, dark_m, lambda c, n: n.y > 0.99 and abs(c.y - front) < 1e-3 and abs(c.x) < 0.32)
    parts = [
        L.bevel_box('plinth', (CW - 0.10, CD - 0.10, PLINTH), location=(0.0, 0.0, 0.0),
                    bevel_width=0.0, material=body_m, origin='bottom'),
        cabinet,
        L.bevel_box('cap', (CW + 0.12, CD + 0.12, CAP), location=(0.0, 0.0, z_cab + CAB_H),
                    bevel_width=0.035, segments=1, material=body_m, origin='bottom'),
    ]
    # a raised, chamfer-less panel on each side (the sides are what the player sees passing)
    for sx in (-1, 1):
        parts.append(L.bevel_box('panel%d' % (sx > 0), (PANEL_OUT + 0.01, CD - 2 * PANEL_IN,
                                                       CAB_H - 2 * PANEL_IN),
                                 location=(sx * (CW * 0.5 + PANEL_OUT * 0.5 - 0.005), 0.0,
                                           z_cab + PANEL_IN),
                                 bevel_width=0.0, material=panel_m, origin='bottom'))
    rail_x = CW * 0.5 - RAIL_W * 0.5
    for sx in (-1, 1):
        parts.append(L.bevel_box('rail%d' % (sx > 0), (RAIL_W, RAIL_OUT + 0.06, CAB_H),
                                 location=(sx * rail_x, front + RAIL_OUT * 0.5 - 0.03, z_cab),
                                 bevel_width=0.025, segments=1, material=body_m, origin='bottom'))
    stack = UNITS * UNIT_H + (UNITS - 1) * GAP
    z0 = z_cab + (CAB_H - stack) * 0.5
    verts, faces = [], []
    y_led = front + UNIT_OUT + 0.004
    for i in range(UNITS):
        zu = z0 + i * (UNIT_H + GAP)
        unit = L.bevel_box('unit%d' % i, (UNIT_W, UNIT_OUT + 0.04, UNIT_H),
                           location=(0.0, front + UNIT_OUT * 0.5 - 0.02, zu), bevel_width=0.03,
                           segments=1, material=body_m, origin='bottom')
        L.apply_modifiers(unit)
        L.assign_faces(unit, dark_m, lambda c, n: n.z < -0.99)        # the underside: slot shadow
        parts.append(unit)
        # a dark drive-bay slot on the viewer's right of the unit face (Blender -X side),
        # pushed in so it stands only 0.01 proud
        parts.append(L.bevel_box('bay%d' % i, BAY,
                                 location=(-0.17, front + UNIT_OUT + 0.01 - BAY[1] * 0.5,
                                           zu + UNIT_H * 0.5),
                                 bevel_width=0.0, material=dark_m))
        # four status LEDs on the viewer's left of the unit face (Blender +X side)
        for k in range(4):
            quad(verts, faces, UNIT_W * 0.5 - 0.075 - k * LED_GAP, y_led, zu + UNIT_H * 0.5, LED, LED)
    body = L.join(parts, 'body')
    dots = L.mesh_object('dots', verts, faces, glow_m)
    L.shade_flat(dots)
    # the LED strip runs down the face of the viewer's right rail (Blender -X)
    rail_front = front + RAIL_OUT                                  # front face of the rails
    strip = L.bevel_box('strip', STRIP, location=(-rail_x, rail_front + STRIP[1] * 0.5 - 0.006,
                                                   z_cab + CAB_H * 0.5), bevel_width=0.0, material=glow_m)
    glow = L.join([dots, strip], 'glow')
    L.part(glow, 'glow', pivot=(0.0, front + UNIT_OUT, z_cab + CAB_H * 0.5))
    L.parent(glow, body)

    L.triangulate()
    L.apply_all_transforms()
    U.paint_gradient(body, tinted=('body', '_dark', '_panel'))
    U.shade_marked(body, {'dark': DARK, 'panel': PANEL_SHADE})


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('crest_rack'), budget='prop')
