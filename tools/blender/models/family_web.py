"""family_web: language family landmark for JavaScript, TypeScript and HTML, three floating
browser-window panels staggered in depth on a thin mast.

Kind: prop (ASSETS.md section 6: 500-1,200 tris; export budget 'prop'). Units: meters.
Instanced in the game (max 8), shading 'lambert'. Size 7.40 x 10.60 x 4.00 m (w x h x d).
Origin: base centre on the ground (lowest point at z = 0; glTF y = 0).
Front: glTF -Z (Blender +Y): the faces of the windows.

Shape: three browser windows (5.2 x 3.4 m frames, 0.4 m thick, 0.42 m borders under a 0.82 m
title band, 0.1 m chamfers) cascaded like desktop windows, top-left at the back to
bottom-right in front (0.6 m apart in depth, 2.1 m apart in height). Each is an open frame
(a see-through 4.36 x 2.16 m viewport) whose title band carries three round window dots
(smooth half-domes, r 0.24 m) at the viewer's left; the viewport shows a page: an image card
in its lower-left and two text lines (2.2 and 1.6 m long, 0.22 m tall) in its upper half,
joined to the right border. Each window hangs from a slim dark mast (behind them) by an arm
and a sleeve that slides on the mast as the windows bob; a small dark foot, and a flat,
chamfered cap disc (r 0.65 m, 0.25 m tall) on the mast top as the crest's seat.

Nodes:
  body          static: foot, mast and cap disc, one mesh, material `dark`, 196 tris, so it
                arrives as a Mesh.
  panels        ANIMATED: the three windows with their arms and sleeves, one mesh, one material
                (`body`), 852 tris, so it arrives as a Mesh. Origin = the middle window's centre,
                glTF (0, 5.90, -0.60). Bob it +-0.25 m along local +Y:
                panels.position.y = 5.90 + 0.25 * sin(w t). Over the bob nothing touches the
                foot, the cap disc (0.4 m clear) or the mast (the sleeves slide on it).
  socket_crest  glTF (0, 10.60, 0.60): the centre of the cap disc's flat top (the mast stands
                0.6 m behind the base centre). Identity rotation: local -Z front, +Y up.
                Top-level, static.
  socket_ring   glTF (2.05, 0.20, 0): 5 cm off the +X rim of the round foot, below the windows,
                so a tether from it never crosses them; local -Z points +X (glTF), the road side
                when the landmark stands on the player's right. The foot is round and centred,
                so for a landmark on the left use (-2.05, 0.20, 0). Do not mirror the mesh (the
                cascade, the dots and the page would read backwards). Top-level, static. Note:
                it sits at the foot (0.2 m), lower than most families' sockets.
Materials (2):
  body  #ffffff, metallic 0, roughness 0.65, vertex colours: the windows. Tinted by the game
        (language colour, or glass on mirror forks).
  dark  #2b2826, roughness 0.8: foot, mast and cap disc. Not tinted.
Vertex colours (COLOR_0 on every primitive): `body` gets the two-stop vertical gradient,
#b8b8b8 at z = 0 to #ffffff at the top (10.60 m), painted in the rest pose; `dark` is painted
constant #ffffff, so it renders at the authored #2b2826 (the M4 convention).
Triangles: 1,048 (panels 852, body 196). Draw calls: 2 (panels, body).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/family_web.py -- [out.gltf]
"""
import math
import os
import sys

import bmesh

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m3_util as U  # noqa: E402

PW, PH, PT = 5.2, 3.4, 0.4        # panel width, height, thickness
TB_H = 0.82                       # title bar height (top band of the frame)
BORDER = 0.42                     # frame border on the other three sides
BEVEL = 0.1                       # chamfer on the frames
MAST_Y = -0.6                     # the mast stands behind the base centre
MAST_TOP = 10.4
CAP_R, CAP_H = 0.65, 0.25         # the flat cap disc on the mast top, the crest's seat
DOT = [(0.24, 0.0), (0.17, 0.12), (0.0, 0.17)]   # window dot: a smooth half-dome (r, height)
CARD = (1.9, 1.45)                # image card in the lower-left of each viewport (w, h)
LINES = [(2.2, 0.38), (1.6, 0.82)]  # text lines from the right border: (length, depth under the
                                    # viewport's top edge to the line's centre)
LINE_H, LINE_D = 0.22, 0.25       # text line height and depth
# panel centres as the player sees them from the front: (u = viewer right, y = toward the
# viewer, z); cascaded like desktop windows: top-left at the back, bottom-right in front
PANELS = [(-1.1, 0.0, 8.0), (0.0, 0.6, 5.9), (1.1, 1.2, 3.8)]


def frame(name, x, y, z, mat):
    """Window frame: a W x H x T slab with a see-through viewport, as one closed ring with
    planar faces (front and back rings, outer and inner walls), chamfered."""
    bm = bmesh.new()
    hw, hh, ht = PW * 0.5, PH * 0.5, PT * 0.5
    outer = [(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)]
    inner = [(-hw + BORDER, -hh + BORDER), (hw - BORDER, -hh + BORDER), (hw - BORDER, hh - TB_H),
             (-hw + BORDER, hh - TB_H)]
    ring = lambda pts, yy: [bm.verts.new((x + px, y + yy, z + pz)) for px, pz in pts]  # noqa: E731
    of, ob, inf, inb = ring(outer, ht), ring(outer, -ht), ring(inner, ht), ring(inner, -ht)
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((of[i], of[j], inf[j], inf[i]))      # front ring
        bm.faces.new((ob[j], ob[i], inb[i], inb[j]))      # back ring
        bm.faces.new((ob[i], ob[j], of[j], of[i]))        # outer wall
        bm.faces.new((inf[i], inf[j], inb[j], inb[i]))    # inner wall
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = L._bm_object(name, bm, mat)
    L.bevel(obj, width=BEVEL, segments=1, angle=30.0)
    L.shade_smooth(obj, angle=30.0, weighted=True)
    return obj


def panel(k, u, y, z, mat):
    x = -u                                          # viewer right = Blender -x
    front = y + PT * 0.5
    parts = [frame('frame%d' % k, x, y, z, mat)]
    tb_z = z + PH * 0.5 - TB_H * 0.5
    # the three window dots at the viewer's left: smooth half-domes that shade like round
    # buttons, their open base ring sunk 2 cm into the title band
    for d in range(3):
        du = -PW * 0.5 + 0.6 + 0.58 * d
        dot = L.lathe('dot%d_%d' % (k, d), DOT, segments=8, material=mat, smooth=True,
                      angle=70.0, cap=False)
        dot.location = (-(u + du), front - 0.02, tb_z)
        dot.rotation_euler = (math.radians(-90.0), 0.0, 0.0)   # local +Z (the dome) -> front (+Y)
        parts.append(dot)
    # the page: an image card in the lower-left of the viewport, set into the frame, ...
    bw, bh = CARD
    bu = u - PW * 0.5 + BORDER - 0.05 + bw * 0.5
    bz = z - PH * 0.5 + BORDER - 0.05 + bh * 0.5
    parts.append(L.bevel_box('block%d' % k, (bw, PT - 0.12, bh), location=(-bu, y - 0.02, bz),
                             bevel_width=0.08, segments=1, material=mat))
    # ... and two text lines in its upper half, joined to the right border (their ends sink
    # 0.08 m into it), clear of the arms that pass through the windows behind
    vp_top = z + PH * 0.5 - TB_H
    vp_right = u + PW * 0.5 - BORDER
    for i, (length, dz) in enumerate(LINES):
        lu = vp_right - length * 0.5 + 0.04
        parts.append(L.bevel_box('line%d_%d' % (k, i), (length + 0.08, LINE_D, LINE_H),
                                 location=(-lu, y, vp_top - dz), bevel_width=0.0, material=mat))
        L.shade_flat(parts[-1])
    # an arm back to a sleeve round the mast; the arm ends inside the sleeve wall (0.25 m from
    # the mast axis: clear of the 0.19 m mast, under the sleeve's 0.34 m skin)
    back = y - PT * 0.5
    arm_end = MAST_Y + 0.25
    parts.append(L.bevel_box('arm%d' % k, (0.3, back - arm_end + 0.05, 0.34),
                             location=(0.0, 0.5 * (back + arm_end) + 0.025, z + PH * 0.5 - TB_H * 0.5),
                             bevel_width=0.0, material=mat))
    L.shade_flat(parts[-1])
    parts.append(L.cylinder('sleeve%d' % k, radius=0.34, depth=0.8, segments=10,
                            location=(0.0, MAST_Y, z + PH * 0.5 - TB_H * 0.5 - 0.4), material=mat))
    return parts


def build():
    L.reset_scene(seed=8)
    mats = U.materials(dark=True)
    body_mat, dark_mat = mats['body'], mats['dark']

    parts = []
    for k, (u, y, z) in enumerate(PANELS):
        parts += panel(k, u, y, z, body_mat)
    panels = L.join(parts, 'panels')

    base = L.lathe('base', [(1.95, 0.0), (2.0, 0.14), (1.65, 0.38), (0.6, 0.52), (0.0, 0.54)],
                   segments=12, material=dark_mat, smooth=True, angle=50.0, cap=False)
    mast = L.cylinder('mast', radius=0.19, depth=MAST_TOP - 0.3, segments=10, location=(0.0, MAST_Y, 0.3),
                      material=dark_mat, smooth=True)
    # a flat, chamfered cap disc on the mast top: a level seat for the crest
    cap = L.cylinder('cap', radius=CAP_R, depth=CAP_H, segments=10, location=(0.0, MAST_Y, MAST_TOP - 0.05),
                     material=dark_mat, bevel_width=0.07, bevel_segments=1)
    body = L.join([base, mast, cap], 'body')

    _, z1 = U.world_z_range([body, panels])
    U.paint_family([body, panels], 0.0, z1)

    pu, py, pz = PANELS[1]
    L.part(panels, 'panels', pivot=(-pu, py, pz))
    L.socket('socket_crest', (0.0, MAST_Y, z1), direction=(0, 1, 0))
    L.socket('socket_ring', (2.05, 0.0, 0.2), direction=(1, 0, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('family_web'), budget='prop')
