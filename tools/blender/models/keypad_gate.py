"""keypad_gate: the 4 x 4 key wall across the corridor at dts02-6502-signer +7 s (DTS-02's keypad).

Kind: prop (budget 600-1,200 tris). Units: meters. Shading in the game: standard. Tint: none.
Origin: base centre on the road. Front: glTF -Z (Blender +Y): the key faces. Like the landmarks,
turn it so this front faces the approaching player (rotation.y = PI when the road runs toward
-Z); its back is a plain dark plate.
Size: 18 m wide (x), 12 m tall, 0.8 m deep (0.84 m with the raised key light). Keys 4.0 x 2.5 m
in a 4 x 4 grid with 0.3 m gaps (the grid is 16.9 x 10.9 m, centred, from 0.55 m to 11.45 m above
the road).
Look: a dark backplate with a raised bezel; 16 sculpted cream keycaps with hex legends printed
as seven-segment glyphs (DTS-02's digits), laid out like a classic hex pad:
    1 2 3 C / 4 5 6 D / 7 8 9 E / A 0 B F   (row-major from the player's top-left).

Nodes (all at the root):
  body           the frame (backplate + bezel). One material (frame).
  keys           all 16 keycaps and their legends, static. One material (key).
  glow_key       the key light: a glowing pad that covers one key's top face (and its legend).
                 One material (glow). Its origin is the centre of key 00's face (6.45, 10.2, -0.36),
                 the same point as socket_key_00; the pad is a raised gold cap whose chamfered rim
                 climbs from 0.01 m to 0.08 m in front of the key face. To light key n, copy
                 socket_key_n's position into glow_key.position.
  socket_key_00 .. socket_key_15
                 the key face centres, row-major from the top-left AS SEEN BY THE APPROACHING
                 PLAYER facing the keys: key 00 is the top key on the gate's +X side, 01 the next
                 one toward -X, 04 starts the second row. Column x = 6.45, 2.15, -2.15, -6.45;
                 row y = 10.2, 7.4, 4.6, 1.8; z = -0.36 (the key faces). Local -Z points out of
                 the face. Key n covers x +-2.0 and y +-1.25 around its socket.

Materials (3):
  frame  #2f3437, rough 0.5.
  key    #f1eee6, rough 0.6, vertex colours: each cap shades from x#d6d0c4 at its foot to white
         on its top face; legends #2f3437.
  glow   #3a2a10 (dark, so the emissive alone drives it), emissive #ffd24a, k 1.0: the lit key
         reads as star gold, the colour the player learns from stars, against the cream caps.

Triangles: 898 (body 164, keys 700, glow_key 34). Draw calls: 3. The glow arrives as emissive #ffd24a
with emissiveIntensity 1 (k 1.0 is folded into the colour by the exporter).

Run: blender -b --factory-startup --python-exit-code 1 \\
       --python tools/blender/models/keypad_gate.py -- [out.gltf]
"""
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m7_util as U  # noqa: E402

GW, GH, GD = 18.0, 12.0, 0.8
KW, KH, GAP = 4.0, 2.5, 0.3
PLATE_Y0, PLATE_Y1 = -0.4, 0.1      # backplate (Blender y; +Y is the front)
KEY_Y = 0.36                         # key top faces
COL_X = [6.45, 2.15, -2.15, -6.45]   # column 0 is the approaching player's left (+X)
ROW_Z = [10.2, 7.4, 4.6, 1.8]        # row 0 is the top
LAYOUT = ['123C', '456D', '789E', 'A0BF']   # a classic hex keypad, row-major from the top-left
GLYPHS = {'0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg', '5': 'acdfg',
          '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', 'A': 'abcefg', 'B': 'cdefg',
          'C': 'adef', 'D': 'bcdeg', 'E': 'adefg', 'F': 'aefg'}   # seven-segment hex (b, d lower case)


def xz_ring(pts, y, cx, cz):
    """2D outline (u = viewer's right, v = up) -> world ring at depth y around (cx, cz)."""
    return [(cx - u, y, cz + v) for u, v in pts]


def build():
    L.reset_scene(seed=77)
    frame = L.pbr_material('frame', '#2f3437', metallic=0.0, roughness=0.5)
    key = L.pbr_material('key', '#f1eee6', metallic=0.0, roughness=0.6, vertex_colors=True)
    # a dark base colour, so the emissive alone drives the lit key: star gold, not a lit cream pad
    glow = L.pbr_material('glow', '#3a2a10', metallic=0.0, roughness=0.5,
                          emissive='#ffd24a', emissive_strength=1.0)

    # ------------------------------------------------------------------ frame
    plate = L.bevel_box('plate', (GW, PLATE_Y1 - PLATE_Y0, GH), location=(0, 0.5 * (PLATE_Y0 + PLATE_Y1), 0),
                        origin='bottom', bevel_width=0.12, segments=1, material=frame)
    # bezel: a raised lip around the grid
    gw, gh = 4 * KW + 3 * GAP, 4 * KH + 3 * GAP
    zc = ROW_Z[3] - KH / 2 + gh / 2
    outer = U.rrect(GW - 0.24, GH - 0.24, 0.45, 2)
    inner = U.rrect(gw + 0.12, gh + 0.12, 0.4, 2)
    bez = U.loft('bezel', [xz_ring(outer, PLATE_Y1 - 0.05, 0, GH / 2), xz_ring(outer, 0.27, 0, GH / 2),
                           xz_ring(inner, 0.27, 0, zc), xz_ring(inner, PLATE_Y1 - 0.05, 0, zc)],
                 frame, cap_start=False, cap_end=False)
    L.bevel(bez, width=0.06, segments=1, angle=50.0)
    L.shade_smooth(bez, angle=30.0, weighted=True)
    body = L.join([plate, bez], 'body')

    # ------------------------------------------------------------------ keys + printed legends
    caps = []
    base = U.rrect(KW - 0.04, KH - 0.04, 0.42, 2)
    top = U.rrect(KW - 0.46, KH - 0.46, 0.3, 2)
    for r, z in enumerate(ROW_Z):
        for c, x in enumerate(COL_X):
            caps.append(U.loft('cap%d%d' % (r, c), [xz_ring(base, PLATE_Y1 - 0.04, x, z),
                                                    xz_ring(top, KEY_Y, x, z)],
                               key, cap_start=False, cap_end=True, smooth=True, angle=50.0))
    # hex legends as seven-segment glyphs (DTS-02's digits), printed on the key tops
    legend_verts, legend_faces = [], []
    gw, gh, t = 0.62, 1.1, 0.15
    seg_rect = {
        'a': (0.0, gh / 2, gw, t), 'g': (0.0, 0.0, gw, t), 'd': (0.0, -gh / 2, gw, t),
        'f': (-gw / 2, gh / 4, t, gh / 2), 'b': (gw / 2, gh / 4, t, gh / 2),
        'e': (-gw / 2, -gh / 4, t, gh / 2), 'c': (gw / 2, -gh / 4, t, gh / 2)}
    for r, z in enumerate(ROW_Z):
        for c, x in enumerate(COL_X):
            ch = LAYOUT[r][c]
            for sname in GLYPHS[ch]:
                su, sv, w, h = seg_rect[sname]
                i = len(legend_verts)
                y = KEY_Y + 0.006
                # u = viewer's right = world -X
                legend_verts += [(x - (su - w / 2), y, z + sv - h / 2), (x - (su + w / 2), y, z + sv - h / 2),
                                 (x - (su + w / 2), y, z + sv + h / 2), (x - (su - w / 2), y, z + sv + h / 2)]
                legend_faces.append((i, i + 1, i + 2, i + 3))
    legend = L.mesh_object('legend', legend_verts, legend_faces, material=key)
    for poly in legend.data.polygons:        # every glyph segment faces the player (+Y)
        if poly.normal.y < 0:
            poly.flip()
    L.shade_flat(legend)
    U.paint(legend, lambda p, n, m, cc: U.ratio('#2f3437', '#f1eee6'))
    keys = L.join(caps, 'keys')

    def shade(p, n, m, c):
        t = U.smoothstep(PLATE_Y1, KEY_Y, p.y)
        return U.mix('#d6d0c4', '#ffffff', t)
    U.paint(keys, shade)
    keys = L.join([keys, legend], 'keys')

    # ------------------------------------------------------------------ key light (on key 00)
    lx, lz = COL_X[0], ROW_Z[0]
    pad_o = U.rrect(KW - 0.42, KH - 0.42, 0.28, 2)
    pad_i = U.rrect(KW - 0.62, KH - 0.62, 0.2, 2)
    # a raised gold cap: the chamfered rim climbs from the key face to a top 0.08 m proud
    pad = U.loft('glow_key', [xz_ring(pad_o, KEY_Y + 0.01, lx, lz), xz_ring(pad_i, KEY_Y + 0.08, lx, lz)],
                 glow, cap_start=False, cap_end=True, smooth=True, angle=30.0)   # rim/top 35 deg hard, corners 25 deg soft
    L.part(pad, 'glow_key', pivot=(lx, KEY_Y, lz))

    # ------------------------------------------------------------------ sockets at the key faces
    for r, z in enumerate(ROW_Z):
        for c, x in enumerate(COL_X):
            L.socket('socket_key_%02d' % (r * 4 + c), (x, KEY_Y, z), direction=(0, 1, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('keypad_gate'), budget='prop')
