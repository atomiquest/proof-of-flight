"""breadboard: one road tile of dts02-6502-signer's set piece, a giant solderless breadboard with
a W65C02S CPU, two memory banks, the signer EPROM, jumper wires, passives, a seven-segment
display and a power LED.

Kind: hero (budget 4,000-7,000 tris). Units: meters. Shading in the game: standard. Tint: none
(the game clones the chip material of chip_bank_a / chip_bank_b and tints it red when locked).
Origin: base centre of the board on the ground. Front: glTF -Z (Blender +Y) is down the road,
so the approaching player sees the +Z side; the display window faces that way.
Size: board 18 m wide (x), 26 m long (z), 0.6 m thick; chips stand up to 2.6 m above the ground
and the display lectern on the right edge up to 3.35 m.
Tiling: the board's ends are flat and its channels, grooves and rail stripes run straight
through, so tiles placed 26 m apart along the road join seamlessly.

Board layout (x): three terminal strips 5 m wide centred at x = -5, 0, +5, each with a DIP
channel (0.6 m wide, 0.3 m deep) along the road and 3 hole columns per side (pitch 0.75 m; rows
every 0.75 m at z = 12.375 - 0.75 k, k = 0..33); power rails at |x| 7.98 and 8.46 between a blue
(|x| 7.68) and a red (|x| 8.8) stripe. Chips straddle a channel, so place them at x = -5, 0 or +5;
with these even pin counts the pins land in holes when the chip centre's z is a multiple of
0.75 m. Wires and passives stay in the lanes the chips never use (|x| 2.75 and |x| > 7).

Nodes (all at the root unless noted). Chip origins sit at the centre of the chip's footprint
on the board's top surface (y = 0.6); the notch / pin 1 points down the road (-Z):
  board              static: board, holes, rail stripes, wires, resistor, capacitor, crystal,
                     reset button, display lectern, LED legs. One material (a Mesh). The hole
                     dots and rail stripes sit 0.025 m above the board top (no depth fight with
                     it out to the tile's 250 m approach).
  chip_cpu           the W65C02S, DIP-40: 15.0 m long, 4.5 m wide over the pins, 2.6 m tall.
                     Pins joined: a Group of chip + pins. Default at (0, 0.6, 3.75).
  chip_bank_a        memory bank, DIP-28: 10.5 x 3.0 m, 2.2 m tall. ONE material (chip), so
                     .material can be cloned and tinted red. Default at (-5, 0.6, 4.5).
    chip_bank_a_pins child of chip_bank_a (local origin 0): its pins, pins material.
  chip_bank_b        the same, default at (5, 0.6, -3.0); child chip_bank_b_pins.
  chip_signer        the signer EPROM, DIP-16 with a brass window ring on top: 6.0 x 3.0 m,
                     2.55 m tall. Group of chip + pins. Default at (0, 0.6, -8.25).
  glow_led           the power LED dome (0.84 m wide, 1.0 m tall) on the left power rail, one
                     material (glow). Origin at its centre (-7.615, 1.55, -7.875). Darken it while
                     the display is blanked (emissiveIntensity 0; file value 1.0).
  socket_display     the centre of the seven-segment window on the display lectern at the right
                     edge (x 6.75-8.95, z -9.9 to -11.4, 2.75 m above the board top): (7.85, 2.14,
                     -10.28), 0.02 m in front of the window. Its local -Z is the window normal:
                     toward the approaching player (+Z) and 19 deg up, so the score faces a
                     player 20-50 m back and 3-5 m up almost head-on; local +Y runs up the face.
                     The window is 1.9 m wide x 1.5 m tall with 4 unlit digits 0.96 m tall
                     (#3a1d1a); paint the score on a 1.9 x 1.5 m quad at the socket.

Materials (4):
  board  #f1eee6, rough 0.8, vertex colours (multiply): white on the board, #cfc8b8 hole dots,
         channels, grooves and edges (painted by face), rail stripes #3f7fbf / #d9534f, wires
         #d9534f / #3f7fbf / #e7c34a, display housing #2f3437, window darker, segments #3a1d1a,
         legs #d8c9a8, passives in palette tones. ASSETS.md lists a separate `wire` material: it
         is merged into `board` here (same plastic, colours per vertex) so that the LED's glow
         fits the 4-material cap. The game never references `wire`.
  chip   #2f3437, rough 0.45.
  pins   #d8c9a8, metal 0.5, rough 0.35.
  glow   #ff6a5a, emissive #ff6a5a, k 1.0 (the LED).

Triangles: 6,752 (board 3,800, cpu 872, banks 152 + 504 each, signer 600, LED 168).
Draw calls: 10 for the whole file (board 1, LED 1, each chip 2); a tile without chips costs 2.

Run: blender -b --factory-startup --python-exit-code 1 \\
       --python tools/blender/models/breadboard.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import bpy  # noqa: E402
import lib as L  # noqa: E402
import _m7_util as U  # noqa: E402

BW, BL, BT = 18.0, 26.0, 0.6       # board width (x), length (y), thickness
TOP = BT
PITCH = 0.75
ROW0 = -12.375                     # first hole row (y); 34 rows
NROWS = 34
STRIPS = (-5.0, 0.0, 5.0)
COLS = (0.75, 1.5, 2.25)           # hole column offsets from a strip's channel centre
CH_W, CH_D = 0.6, 0.3              # DIP channel width and depth
RAIL_X = (7.98, 8.46)              # power rail hole columns (|x|)
BLUE_X, RED_X = 7.68, 8.8          # rail stripes (|x|)
HOLE = 0.4

BOARD_COL = '#f1eee6'
SHADOW = '#cfc8b8'
RED, BLUE, YELLOW = '#d9534f', '#3f7fbf', '#e7c34a'
CHIP, UNLIT, PIN = '#2f3437', '#3a1d1a', '#d8c9a8'

# display lectern on the right edge near the front, LED beside it: a 0.3 m lip, then the window
# face rising 2.45 m over a 0.85 m run (its normal 19 deg above horizontal, so the score faces the
# approaching player instead of the sky), a short flat top and a vertical back
DISP_X0, DISP_X1, DISP_Y0, DISP_Y1 = 6.75, 8.95, 9.9, 11.4
DISP_LIP, DISP_RUN, DISP_H = 0.3, 0.85, 2.75      # above the board top
LED_AT = (-7.615, 7.875)          # on the left power rail (row 27), clear of the display
# default chip centres (y along the road); even pin counts sit on multiples of 0.75 m
CPU_Y, BANK_A_Y, BANK_B_Y, SIGNER_Y = -3.75, -4.5, 3.0, 8.25


def row_y(k):
    return ROW0 + PITCH * k


def vc(color):
    """Vertex colour for `color` on the board material."""
    return U.ratio(color, BOARD_COL)


def paint_const(obj, color):
    c = vc(color)
    U.paint(obj, lambda p, n, m, cc: c)
    return obj


# ----------------------------------------------------------------------------------- board

def board_slab(mat):
    """Cross-section with three DIP channels and four seam grooves, extruded along the road."""
    pts = [(BW / 2, 0.0), (BW / 2, TOP)]
    notches = []
    for c in STRIPS:
        notches.append((c, CH_W / 2, CH_D, 'box'))
    for g in (-7.5, -2.5, 2.5, 7.5):
        notches.append((g, 0.07, 0.07, 'v'))
    # walk the top edge from +u (viewer right = world -X) to -u; outline is symmetric
    for c, hw, d, kind in sorted(notches, key=lambda t: -t[0]):
        if kind == 'box':
            pts += [(c + hw, TOP), (c + hw, TOP - d), (c - hw, TOP - d), (c - hw, TOP)]
        else:
            pts += [(c + hw, TOP), (c, TOP - d), (c - hw, TOP)]
    pts += [(-BW / 2, TOP), (-BW / 2, 0.0)]
    slab = U.extrude('slab', pts, -BL / 2, BL / 2, material=mat, plane='XZ')
    L.bevel(slab, width=0.06, segments=1, angle=50.0)
    L.shade_smooth(slab, angle=30.0, weighted=True)

    def shade(p, n, m, c):
        if n.z > 0.9 and p.z > TOP - 0.01:
            return vc(BOARD_COL)
        if n.z > 0.9:                       # channel floors
            return vc(SHADOW)
        if n.z < -0.5:
            return vc(U.mix(SHADOW, '#000000', 0.35))
        if abs(c.x) > BW / 2 - 0.2 or abs(c.y) > BL / 2 - 0.2:   # outer edges and the tile ends
            return vc(U.mix(SHADOW, '#000000', 0.12))
        return vc(SHADOW)                   # channel and groove walls
    U.paint(slab, shade)
    return slab


def holes(mat, skip):
    """Hole dots: small quads just above the board top, painted the board-shadow colour."""
    verts, faces = [], []
    z = TOP + 0.025                          # 2.5 cm up: no depth fight with the board top at 250 m
    h = HOLE / 2

    def add(x, y):
        if skip(x, y):
            return
        i = len(verts)
        verts.extend([(x - h, y - h, z), (x + h, y - h, z), (x + h, y + h, z), (x - h, y + h, z)])
        faces.append((i, i + 1, i + 2, i + 3))
    for k in range(NROWS):
        y = row_y(k)
        for c in STRIPS:
            for off in COLS:
                add(c - off, y)
                add(c + off, y)
        if k % 6 != 5:                       # rails come in groups of five
            for rx in RAIL_X:
                add(rx, y)
                add(-rx, y)
    o = L.mesh_object('holes', verts, faces, material=mat)
    L.shade_flat(o)
    return paint_const(o, SHADOW)


def stripe(name, x, color, mat):
    w = 0.1
    z = TOP + 0.025
    o = L.mesh_object(name, [(x - w, -BL / 2 + 0.25, z), (x + w, -BL / 2 + 0.25, z), (x + w, BL / 2 - 0.25, z),
                             (x - w, BL / 2 - 0.25, z)], [(0, 1, 2, 3)], material=mat)
    L.shade_flat(o)
    return paint_const(o, color)


def wire(name, a, b, color, mat, h=0.24, arch=False):
    """Jumper wire from hole a=(x, y) to hole b. Flat jumpers hug the board (centre h above the
    top); arch=True gives a rounded hop of height h. Both ends are buried in the board (no caps)."""
    r = 0.14
    ax, ay = a
    bx, by = b
    z_in = TOP - 0.12
    if not arch:
        zt = TOP + h
        dx, dy = bx - ax, by - ay
        ln = math.hypot(dx, dy)
        ux, uy = dx / ln, dy / ln
        c = 0.22
        pts = [(ax, ay, z_in), (ax, ay, zt - c), (ax + ux * c, ay + uy * c, zt),
               (bx - ux * c, by - uy * c, zt), (bx, by, zt - c), (bx, by, z_in)]
        o = L.curve_to_mesh(name, pts, radius=r, kind='POLY', bevel_resolution=1, material=mat, caps=False)
    else:
        mx, my = 0.5 * (ax + bx), 0.5 * (ay + by)
        pts = [(ax, ay, z_in), (ax, ay, TOP + 0.35), (mx, my, TOP + h), (bx, by, TOP + 0.35), (bx, by, z_in)]
        o = L.curve_to_mesh(name, pts, radius=r, resolution=3, bevel_resolution=1, material=mat, caps=False)
    return paint_const(o, color)


def display(mat):
    """Seven-segment lectern: housing, window and four unlit digits. Returns (objects, socket)."""
    objs = []
    z0, zf, zb = TOP, TOP + DISP_LIP, TOP + DISP_H
    x0, x1, y0, y1 = DISP_X0, DISP_X1, DISP_Y0, DISP_Y1
    ym = y0 + DISP_RUN                            # where the window face meets the flat top
    # pentagon section in the y-z plane (front lip, window face, flat top, back, floor), CCW seen
    # from +X so the outline extrudes outward along +X
    sec = [(y0, z0), (y1, z0), (y1, zb), (ym, zb), (y0, zf)]
    hous = U.extrude('housing', sec, x0, x1, material=mat, plane='YZ')
    U.recalc_normals(hous)
    L.bevel(hous, width=0.09, segments=1, angle=30.0)
    # its bevelled edges sit at 13.5, 19.1, 29.8, 32.9, 35.3 and 45 deg: 16 keeps every chamfer crisp
    L.shade_smooth(hous, angle=16.0, weighted=True)
    paint_const(hous, CHIP)
    objs.append(hous)
    # slanted face frame: origin at the face centre, eu across (x), ev up the slant
    from mathutils import Vector
    p0 = Vector((0.5 * (x0 + x1), y0, zf))
    p1 = Vector((0.5 * (x0 + x1), ym, zb))
    ev = (p1 - p0).normalized()
    eu = Vector((1.0, 0.0, 0.0))                  # viewer's right when facing the window (from -Y)
    nrm = eu.cross(ev).normalized()               # out of the face: toward -Y and a little up
    assert nrm.z > 0 and nrm.y < 0
    centre = (p0 + p1) * 0.5
    win_w, win_h = 1.9, 1.5
    wc = centre + nrm * 0.03

    def quad(name, cu, cv, w, h, off, color):
        c = wc + eu * cu + ev * cv + nrm * off
        a = [c + eu * (-w / 2) + ev * (-h / 2), c + eu * (w / 2) + ev * (-h / 2),
             c + eu * (w / 2) + ev * (h / 2), c + eu * (-w / 2) + ev * (h / 2)]
        o = L.mesh_object(name, [tuple(v) for v in a], [(0, 1, 2, 3)], material=mat)
        L.shade_flat(o)
        paint_const(o, color)
        return o
    objs.append(quad('window', 0, 0, win_w, win_h, 0.0, U.mix(CHIP, '#000000', 0.25)))
    # four seven-segment digits (unlit), slanted like real ones: 0.96 m tall, 0.4 m wide
    dw, dh, t = 0.3, 0.86, 0.1
    for d in range(4):
        cu = -0.66 + 0.44 * d
        segs = [(0, dh / 2, dw, t), (0, 0, dw, t), (0, -dh / 2, dw, t),
                (-dw / 2, dh / 4, t, dh / 2 - t), (dw / 2, dh / 4, t, dh / 2 - t),
                (-dw / 2, -dh / 4, t, dh / 2 - t), (dw / 2, -dh / 4, t, dh / 2 - t)]
        for si, (su, sv, w, h) in enumerate(segs):
            objs.append(quad('seg', cu + su + sv * 0.1, sv, w, h, 0.012, UNLIT))
    return objs, (tuple(wc + nrm * 0.02), tuple(nrm), tuple(ev))


def components(mat, inner, outer):
    """Passive parts in the free lanes: a resistor with colour bands, an electrolytic capacitor,
    a crystal can and a tactile reset button. All on the board material (vertex colours)."""
    objs = []
    # resistor lying along the road in the right inner lane, legs into rows 14 and 17
    y0, y1 = row_y(14), row_y(17)
    zc = TOP + 0.62
    body = L.lathe('res', [(0.0, -0.95), (0.3, -0.95), (0.36, -0.8), (0.36, -0.45), (0.3, -0.35),
                           (0.3, 0.35), (0.36, 0.45), (0.36, 0.8), (0.3, 0.95), (0.0, 0.95)],
                   segments=8, material=mat, smooth=True, angle=50.0, cap=False)
    body.rotation_euler = (math.radians(-90), 0, 0)
    body.location = (inner, 0.5 * (y0 + y1), zc)
    L._sync()
    bands = [(-0.6, RED), (-0.3, YELLOW), (0.0, BLUE), (0.55, '#c9a25a')]

    def rshade(p, n, m, c):
        ly = p.y - 0.5 * (y0 + y1)
        for by, col in bands:
            if abs(ly - by) < 0.1:
                return vc(col)
        return vc('#d9b98c')
    U.paint(body, rshade)
    objs.append(body)
    for y in (y0, y1):
        leg = U.beam('rleg', (inner, y, TOP - 0.2), (inner, y, zc), 0.09, 0.09, up=(1, 0, 0), material=mat,
                     caps=False)
        objs.append(paint_const(leg, PIN))
        objs.append(paint_const(U.beam('rleg2', (inner, y, zc), (inner, 0.5 * (y0 + y1) + (0.9 if y > y0 else -0.9), zc),
                                       0.09, 0.09, material=mat, caps=False), PIN))
    # electrolytic capacitor standing in the left inner lane (rows 17-18)
    cy = 0.5 * (row_y(17) + row_y(18))
    cap = L.lathe('cap', [(0.0, TOP + 0.35), (0.52, TOP + 0.35), (0.55, TOP + 0.45), (0.55, TOP + 1.55),
                          (0.5, TOP + 1.65), (0.0, TOP + 1.68)],
                  segments=14, location=(-inner, cy, 0), material=mat, smooth=True, angle=50.0, cap=False)

    def cshade(p, n, m, c):
        if p.z > TOP + 1.6:
            return vc('#b9c2cc')                       # the scored aluminium top
        ang = math.atan2(p.y - cy, p.x + inner)
        return vc('#e9e5da' if abs(ang - math.pi / 2) < 0.5 else BLUE)   # polarity stripe
    U.paint(cap, cshade)
    objs.append(cap)
    for y in (row_y(17), row_y(18)):
        objs.append(paint_const(U.beam('cleg', (-inner, y, TOP - 0.2), (-inner, y, TOP + 0.4), 0.09, 0.09,
                                       up=(1, 0, 0), material=mat, caps=False), PIN))
    # crystal can on the left outer column (rows 13-14)
    xy = (-outer, 0.5 * (row_y(13) + row_y(14)))
    xtal = U.extrude('xtal', U.rrect(0.5, 1.25, 0.24, 3), TOP + 0.3, TOP + 1.25, material=mat, plane='XY',
                     at=(xy[0], xy[1], 0))
    L.bevel(xtal, width=0.05, segments=1, angle=50.0)
    L.shade_smooth(xtal, angle=40.0, weighted=True)
    objs.append(paint_const(xtal, '#b9c2cc'))
    for y in (row_y(13), row_y(14)):
        objs.append(paint_const(U.beam('xleg', (-outer, y, TOP - 0.2), (-outer, y, TOP + 0.35), 0.09, 0.09,
                                       up=(1, 0, 0), material=mat, caps=False), PIN))
    # tactile reset button near the back on the left outer column (rows 1-2)
    by = 0.5 * (row_y(1) + row_y(2))
    base = L.bevel_box('btn', (1.2, 1.2, 0.45), location=(-outer + 0.2, by, TOP + 0.05), origin='bottom',
                       bevel_width=0.06, segments=1, material=mat)
    objs.append(paint_const(base, CHIP))
    knob = L.cylinder('knob', radius=0.36, depth=0.32, segments=12, location=(-outer + 0.2, by, TOP + 0.48),
                      material=mat, bevel_width=0.06, bevel_segments=1)
    objs.append(paint_const(knob, RED))
    return objs


# ----------------------------------------------------------------------------------- chips

def notch(body, at, radius, depth=0.32):
    """Cut the pin-1 notch: a half-round pocket `depth` deep at the chip's front top edge.
    The box's own Bevel runs first, the Weighted Normal modifier last."""
    x, y, z = at
    cut = L.cylinder('notch_cut', radius=radius, depth=depth + 1.0, segments=16, location=(x, y, z - depth),
                     material=body.data.materials[0])
    m = body.modifiers.new('Notch', 'BOOLEAN')
    m.operation = 'DIFFERENCE'
    m.object = cut
    m.solver = 'EXACT'
    m.material_mode = 'TRANSFER'
    L._sort_modifiers(body)
    L.apply_modifiers(body)
    L.delete(cut)
    n = len(body.data.materials)
    for poly in body.data.polygons:          # the cut faces must use the body's material
        if not 0 <= poly.material_index < n:
            poly.material_index = 0
    return body


def dip(name, n_side, width, height, lift, row_off, pin_x, chip_mat, pin_mat, cx, cy, window=False):
    """A DIP chip centred at (cx, cy) on the board top. n_side pins per side at the hole pitch,
    body `width` x (n_side * PITCH) x `height`, raised `lift` above the board; its pins go into the
    hole column at +-pin_x. Returns (body, pins) objects in world space."""
    length = n_side * PITCH
    zb = TOP + lift
    body = L.bevel_box(name + '_body', (width, length, height), location=(cx, cy, zb), origin='bottom',
                       bevel_width=0.16, segments=2, material=chip_mat)
    notch(body, (cx, cy + length / 2, zb + height), 0.5)
    extras = []
    if window:
        ring = L.lathe(name + '_win', [(0.95, zb + height - 0.02), (1.02, zb + height + 0.08), (0.92, zb + height + 0.14),
                                       (0.78, zb + height + 0.14), (0.72, zb + height - 0.02)],
                       segments=20, location=(cx, cy - 0.4, 0), material=pin_mat, smooth=True, angle=40.0, cap=False)
        extras.append(ring)
    pins = []
    for side in (-1, 1):
        for i in range(n_side):
            y = cy - length / 2 + PITCH * (i + 0.5)
            xs = cx + side * (width / 2 - 0.12)
            xe = cx + side * pin_x
            zs = zb + 0.42
            # shoulder: out of the body, then the lead down into the hole
            pins.append(U.beam('sh', (xs, y, zs), (xe + side * 0.045, y, zs), 0.34, 0.1, up=(0, 0, 1),
                               material=pin_mat, caps=(False, True)))
            pins.append(U.beam('ld', (xe, y, zs + 0.03), (xe, y, TOP - 0.25), 0.17, 0.09, w1=0.12,
                               up=(1, 0, 0), material=pin_mat, caps=False))
    pins_obj = L.join(pins + extras, name + '_pins_tmp')
    return body, pins_obj


def build():
    L.reset_scene(seed=55)
    board_m = L.pbr_material('board', BOARD_COL, metallic=0.0, roughness=0.8, vertex_colors=True)
    chip_m = L.pbr_material('chip', CHIP, metallic=0.0, roughness=0.45)
    pins_m = L.pbr_material('pins', PIN, metallic=0.5, roughness=0.35)
    glow_m = L.pbr_material('glow', '#ff6a5a', metallic=0.0, roughness=0.35,
                            emissive='#ff6a5a', emissive_strength=1.0)

    # ------------------------------------------------------------------ board node
    parts = [board_slab(board_m)]

    def under_display(x, y):
        return DISP_X0 - 0.25 < x < DISP_X1 + 0.25 and DISP_Y0 - 0.25 < y < DISP_Y1 + 0.25
    parts.append(holes(board_m, under_display))
    for sx in (-1, 1):
        parts.append(stripe('blue', sx * BLUE_X, BLUE, board_m))
        parts.append(stripe('red', sx * RED_X, RED, board_m))

    # jumper wires: rails to the outer strip columns, long runs in the free lanes
    outer = 5.0 + COLS[2]       # 7.25
    inner = 5.0 - COLS[2]       # 2.75
    W = []
    for sx, ks in ((1, (2, 9, 15, 21)), (-1, (4, 10, 18, 25, 30))):
        for j, k in enumerate(ks):
            y = row_y(k)
            if sx > 0 and DISP_Y0 - 1.0 < y < DISP_Y1 + 0.6:
                continue
            col = RED if j % 2 == 0 else BLUE
            rx = RAIL_X[1] if col == RED else RAIL_X[0]
            W.append(wire('jw', (sx * rx, y), (sx * outer, y + (PITCH if col == RED else 0.0)), col, board_m))
    # long yellow bus lines in the lanes between the strips, with a hop in the middle
    W.append(wire('bus_r1', (inner, row_y(1)), (inner, row_y(11)), YELLOW, board_m))
    W.append(wire('bus_r2', (inner, row_y(20)), (inner, row_y(32)), YELLOW, board_m))
    W.append(wire('bus_l1', (-inner, row_y(2)), (-inner, row_y(13)), YELLOW, board_m))
    W.append(wire('bus_l2', (-inner, row_y(22)), (-inner, row_y(31)), YELLOW, board_m))
    W.append(wire('hop_r', (inner, row_y(11)), (inner, row_y(13)), RED, board_m, h=1.1, arch=True))
    W.append(wire('hop_l', (-inner, row_y(13)), (-inner, row_y(15)), BLUE, board_m, h=1.1, arch=True))
    W.append(wire('hop_l2', (-inner, row_y(20)), (-inner, row_y(22)), YELLOW, board_m, h=0.9, arch=True))
    W.append(wire('hop_r2', (inner, row_y(18)), (inner, row_y(20)), BLUE, board_m, h=0.9, arch=True))
    parts += components(board_m, inner, outer)
    parts += W

    # display lectern and its socket
    dobjs, (s_at, s_dir, s_up) = display(board_m)
    parts += dobjs
    # LED legs into the rail and the strip's outer column
    lx, ly = LED_AT
    for x in (-outer, -RAIL_X[0]):
        leg = U.beam('leg', (x, ly, TOP - 0.25), (lx + (x - lx) * 0.35, ly, TOP + 0.5), 0.09, 0.09,
                     up=(0, 1, 0), material=board_m)
        parts.append(paint_const(leg, PIN))
    board = L.join(parts, 'board')

    # ------------------------------------------------------------------ LED
    led_z = TOP + 0.45
    led = L.lathe('glow_led', [(0.0, led_z), (0.42, led_z), (0.42, led_z + 0.12), (0.35, led_z + 0.16),
                               (0.35, led_z + 0.6), (0.3, led_z + 0.82), (0.17, led_z + 0.95), (0.0, led_z + 1.0)],
                  segments=14, location=(lx, ly, 0), material=glow_m, smooth=True, angle=50.0, cap=False)
    L.part(led, 'glow_led', pivot=(lx, ly, led_z + 0.5))

    # ------------------------------------------------------------------ chips
    cpu_b, cpu_p = dip('cpu', 20, 3.9, 1.85, 0.75, 0, COLS[2], chip_m, pins_m, 0.0, CPU_Y)
    cpu = L.join([cpu_b, cpu_p], 'chip_cpu')
    L.part(cpu, 'chip_cpu', pivot=(0.0, CPU_Y, TOP))

    for name, cx, cy in (('chip_bank_a', -5.0, BANK_A_Y), ('chip_bank_b', 5.0, BANK_B_Y)):
        b, p = dip(name, 14, 2.6, 1.55, 0.65, 0, COLS[1], chip_m, pins_m, cx, cy)
        L.part(b, name, pivot=(cx, cy, TOP))
        L.part(p, name + '_pins', pivot=(cx, cy, TOP))
        L.parent(p, b)

    sg_b, sg_p = dip('signer', 8, 2.6, 1.75, 0.65, 0, COLS[1], chip_m, pins_m, 0.0, SIGNER_Y, window=True)
    signer = L.join([sg_b, sg_p], 'chip_signer')
    L.part(signer, 'chip_signer', pivot=(0.0, SIGNER_Y, TOP))

    # ------------------------------------------------------------------ socket
    L.socket('socket_display', s_at, direction=s_dir, up=s_up)

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('breadboard'), budget='hero')
