"""crest_web: function crest of apps and clients (aws, solar, scoogle, websocket,
slack-invite-automation, demo-dapp, example-helloworld, starknet-rs,
solana-program-library).

A chunky app window standing on a slim base: a rounded frame with a thick title bar
carrying three 0.2 m dots, and a recessed content pane painted 20 % darker than the frame
(the recess casts no shadow in play). A big cream mouse-pointer arrow floats just in front
of its lower right, pointing up-left at the pane.

Kind: prop (crest; ASSETS.md range 300-500 tris). Units: meters.
Origin: base centre (the mount point on a landmark's socket_crest), lowest point at y = 0.
Front: glTF -Z (Blender +Y): the window face; the pointer reads correctly (tip up-left)
from the front.
Shading in the game: lambert (MeshLambertMaterial keeps colour and vertex colours).

Nodes (names the game can rely on):
  body   root, static, the whole crest: window and base (material `body`), pointer and
         title-bar dots (material `accent`). Two materials, so Three.js loads it as a Group
         of two meshes (body_1, body_2); InstancedMesh sets get one primitive each.
Materials (2 -> 2 draw calls):
  body    '#ffffff', vertex colours = two-stop gradient #b8b8b8 (base) to #ffffff (title
          bar), the content pane at 0.8 of it, roughness 0.5. Tint: the crest colour
          '#4a86c5'.
  accent  '#fbf7ee' pointer and dots, roughness 0.4. Not tinted.
Triangles: 436. Size 1.90 x 1.50 x 0.62 m.

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/crest_web.py -- [out.gltf]
"""
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m5_util as U  # noqa: E402

WIN_W, WIN_H, WIN_D = 1.90, 1.40, 0.18    # window frame
BORDER, TITLE = 0.12, 0.28                # frame border, title bar height
CORNER = 0.14                             # outer corner radius
BASE = (1.10, 0.62, 0.13)                 # base slab
PANE_BACK = 0.07                          # how far the content pane sits behind the frame face
PANE_SHADE = 0.8                          # vertex colour of the pane, relative to the gradient
DOT_R, DOT_PITCH = 0.10, 0.27             # title-bar dots (0.2 m: the greeble floor)
PTR_H, PTR_D = 1.00, 0.13                 # pointer height and thickness
# classic pointer, SCREEN coordinates (x right, y DOWN, icon pixels): tip, left edge,
# notch, tail, notch, right wing
POINTER = [(0, 0), (0, 15), (4, 11.2), (7, 18), (9.6, 16.9), (6.7, 10.4), (11, 10.4)]


def build():
    L.reset_scene(seed=8)
    body_m = U.body_material(roughness=0.5)
    pane_m = U.marker('pane')
    acc_m = L.pbr_material('accent', '#fbf7ee', metallic=0.0, roughness=0.4)

    z_win = BASE[2] - 0.03                      # the frame sinks a little into the base
    cz = z_win + WIN_H * 0.5
    in_h = WIN_H - BORDER - TITLE
    in_cz = z_win + BORDER + in_h * 0.5
    frame = U.frame_ring('frame', WIN_W, WIN_H, CORNER, WIN_W - 2 * BORDER, in_h, 0.05, in_cz, cz,
                 -WIN_D * 0.5, WIN_D * 0.5, 0.03, body_m)
    pane = L.bevel_box('pane', (WIN_W - 2 * BORDER + 0.02, 0.05, in_h + 0.02),
                       location=(0.0, WIN_D * 0.5 - PANE_BACK - 0.025, z_win + BORDER + in_h * 0.5),
                       bevel_width=0.0, material=pane_m)
    base = L.bevel_box('base', BASE, location=(0.0, 0.0, 0.0), bevel_width=0.04, segments=1,
                       material=body_m, origin='bottom')

    # three title-bar dots on the viewer's left (Blender +X)
    dots = []
    z_title = z_win + WIN_H - TITLE * 0.5
    for k in range(3):
        x = WIN_W * 0.5 - 0.25 - k * DOT_PITCH
        d = L.cylinder('dot%d' % k, radius=DOT_R, depth=0.045, segments=10,
                       location=(x, WIN_D * 0.5 - 0.01, z_title), rotation=(-90.0, 0.0, 0.0),
                       material=acc_m)
        dots.append(d)

    # the pointer: tip at the pane's centre-right, tail down to the frame's bottom edge
    s = PTR_H / 18.0
    tip = (0.12, z_win + BORDER + in_h * 0.93)          # screen x (viewer's right), z
    pts = [(tip[0] + x * s, tip[1] - y * s) for x, y in POINTER]
    ptr = U.prism('pointer', U.screen_to_x(pts), WIN_D * 0.5 + 0.03, WIN_D * 0.5 + 0.03 + PTR_D, acc_m)
    L.bevel(ptr, width=0.025, segments=1, angle=30.0)
    L.shade_smooth(ptr, angle=40.0, weighted=True)

    body = L.join([frame, pane, base, ptr] + dots, 'body')
    L.triangulate()
    L.apply_all_transforms()
    U.paint_gradient(body, tinted=('body', '_pane'))
    U.shade_marked(body, {'pane': PANE_SHADE})


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('crest_web'), budget='prop')
