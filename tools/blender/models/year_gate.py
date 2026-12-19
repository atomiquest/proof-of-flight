"""year_gate: the gantry over the road at every new year (and, paper-tinted, the 8 bio word gates).

Kind: prop (budget 1,000-1,800 tris, ASSETS.md section 5). Units: meters.
Size: 22 m wide (X) x 15 m tall x 1.6 m deep. The opening is 18 x 12.5 m (x +-9, y 0 to 12.5),
clearing the corridor (x +-8, y 1 to 11); only the thin glow strip hangs 0.26 m under the lintel
(its underside at y 12.24).
Origin: base centre on the road (y = 0 is the road surface). Front: -Z (Blender +Y), the side
the player approaches; the screen faces it.
Placement: the gate is not symmetric front to back (the screen, the studs and the leg insets are
on the front only), so place it with PF.path.matrixAt(s, x, y, m, {facing: 'back'}), which turns
its -Z front toward the approaching player; the default facing shows players its back.

Look: dts02-6502-signer's seven-segment display scaled up to a gantry. The frame is the top half
of a giant digit: one horizontal segment (the lintel) and two stacked vertical segments per leg,
elongated hexagons with 45-degree tips that all point at the digit's corner points, so the top
corners are true seven-segment mitres (one clean 45-degree chamfer with a diagonal seam through
it) and each leg has the bow-tie junction of a digit's side. Every segment has the same 0.12 m
round bevel, and each leg segment carries an LED-diffuser inset like a real display cell: an
inner hexagon 0.18 m in from its outline, recessed 0.04 m and painted darker. They sit on a dark
spine (the display's face, 8 cm behind them) that shows in every seam. Each leg's bottom tip
nests in a V-cradle on a chunky plinth. The lintel holds a recessed screen; an LED-segment strip
glows under it.

Nodes:
  body            static, 2 materials (arrives as a Group of 2 meshes): the segments, plinths
                  and studs ('frame'), and the spine plus the screen floor ('panel').
  glow            the strip under the lintel, one material ('glow'): a hexagonal LED-segment
                  bar 17 m long x 0.32 m tall x 0.45 m deep, tucked under the lintel with its
                  front face 0.15 m behind the lintel's front plane (never coplanar with the
                  screen). Origin (pivot) = its centre, (0, 12.40, -0.425) in game axes.
  socket_display  the screen centre, (0, 13.75, -0.70) in game axes: 0.05 m in front of the
                  recessed screen floor and 0.10 m behind the bezel's front plane, child of the
                  root. Its local -Z points at the viewer (front) and its local +X is the asset's
                  right, which is the viewer's LEFT: a PlaneGeometry added at the socket needs
                  rotation.y = PI to face the viewer and read left to right.
                  The screen window is 13.0 m wide x 2.1 m tall (game y 12.7 to 14.8), recessed
                  0.15 m into the 2.5 m lintel. Draw the digits or the word on a plane of AT MOST
                  13.0 x 2.1 m centred on the socket: 12.8 x 2.1 m is recommended (a canvas of
                  about 6:1, e.g. 1220 x 200 px). Nothing crops a bigger plane: the 12 x 3 m of
                  ASSETS.md would stick out 0.25 m above the gate and reach down over the glow
                  strip. Keep glyphs about 1.8 m tall (seven-segment digits about 1.2 m wide on
                  a 1.6 m pitch); "formally", the longest word, fits at about 1.2 m per letter.
Materials (3):
  frame  #ffffff, metal 0, rough 0.6, vertex colours: two-stop vertical gradient #b8b8b8
         (y = 0) to #ffffff (y = 15), darkened to 85 % on the leg insets' floors and walls
         (the diffuser cells; 90 % all but vanished at 50 m). Tinted by the game: the era's road rail colour, or paper
         #f5f3ee for the word gates.
  panel  #2b2826, rough 0.7 (the spine and the screen floor; not tinted).
  glow   #fff3cf, emissive #fff3cf, k 0.6. k <= 1, so the file holds emissiveFactor = colour x
         0.6 (loads as emissive #cbc2a5, emissiveIntensity 1).
Triangles: 1,756 (body 1,736, glow 20). Draw calls: 3 (body x2, glow).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/year_gate.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import bpy  # noqa: E402
import lib as L  # noqa: E402

W2 = 11.0          # half width
H = 15.0           # height
OPEN2 = 9.0        # half width of the opening
LINTEL_Z = 12.5    # underside of the lintel = top of the opening
XC = 10.0          # leg centre line (x = +-10)
ZC = 13.75         # lintel centre line; (+-XC, ZC) are the digit's corner points
HW = 1.0           # half width of a leg segment
HL = 1.25          # half height of the lintel
GAP = 0.25         # gap between segments, measured across a seam
DG = GAP / math.sqrt(2.0)   # the same gap along x or z at a 45-degree seam
CRADLE = 1.6       # bottom of the plinth's V-cradle (the plinth is 2.6 m tall at its edges)
SEG_D = 0.70       # half depth of the leg segments
LIN_D = 0.80       # half depth of the lintel
PLINTH_D = 0.72    # half depth of the plinths (their studs reach 0.80)
SPINE_D = 0.62     # half depth of the dark spine (8 cm behind the segments' faces)
WIN = (6.5, 12.7, 14.8)     # screen window: half width, bottom, top
RECESS = 0.15
BEVEL = 0.12       # round bevel of every segment's outline (lintel, legs) and of the plinths
WIN_BEVEL = 0.06   # the screen window's rim and floor (a 0.12 bevel would not fit its 0.15 walls)
INSET, INSET_D, INSET_K = 0.18, 0.04, 0.85   # leg cells: inset from the outline, depth, shade


def gradient(z, lo=0.0, hi=H, c0=0xb8, c1=0xff):
    """Two-stop vertical gradient #b8b8b8 (lowest point) -> #ffffff (top), interpolated in sRGB."""
    t = min(1.0, max(0.0, (z - lo) / (hi - lo)))
    v = int(round(c0 + (c1 - c0) * t))
    return '#%02x%02x%02x' % (v, v, v)


def shade(hex_color, k):
    """Darken a grey hex colour by factor k (in sRGB): painted occlusion in the diffuser cells."""
    v = int(round(int(hex_color[1:3], 16) * k))
    return '#%02x%02x%02x' % (v, v, v)


def prism(name, outline, y0, y1, material):
    """Extrude a simple polygon outline [(x, z), ...], counterclockwise with x right and z up,
    between Blender y0 (back) and y1 (front). Closed, faces outward."""
    n = len(outline)
    verts = [(x, y1, z) for (x, z) in outline] + [(x, y0, z) for (x, z) in outline]
    faces = [tuple(range(n))[::-1], tuple(n + i for i in range(n))]     # front (+Y), back (-Y)
    for i in range(n):
        k = (i + 1) % n
        faces.append((i, k, n + k, n + i))
    return L.mesh_object(name, verts, faces, material)


def soften(obj, width, segments=2):
    """Round bevel on every hard edge plus weighted normals: big planes stay flat, bevels blend."""
    L.bevel(obj, width=width, segments=segments, angle=30.0)
    L.shade_smooth(obj, angle=67.5, weighted=True)     # bevel steps are 22.5 or 45 deg: soft
    return obj


def weighted_bevel(obj, width, weight, segments=2):
    """Round bevel only where weight(i, j) > 0 for an edge between vertices i and j (Blender's
    bevel_weight_edge attribute, limit WEIGHT): width x weight. Lets the outline of a segment
    take the full bevel while a recess stays crisp or takes a smaller one (an angle-limited
    bevel is clamped as a whole by its tightest spot). Weighted normals as in soften()."""
    me = obj.data
    att = me.attributes.get('bevel_weight_edge') or me.attributes.new('bevel_weight_edge', 'FLOAT', 'EDGE')
    for e in me.edges:
        att.data[e.index].value = weight(*e.vertices)
    m = obj.modifiers.new('Bevel', 'BEVEL')
    m.width = width
    m.segments = segments
    m.limit_method = 'WEIGHT'
    m.profile = 0.5
    m.use_clamp_overlap = True
    m.miter_outer = 'MITER_ARC' if segments > 1 else 'MITER_SHARP'
    L.shade_smooth(obj, angle=67.5, weighted=True)
    return obj


def offset_polygon(pts, d):
    """The convex counterclockwise polygon pts [(x, z), ...] moved d inward on every side;
    vertex i of the result faces vertex i of pts."""
    n = len(pts)
    lines = []
    for i in range(n):
        (x0, z0), (x1, z1) = pts[i], pts[(i + 1) % n]
        ex, ez = x1 - x0, z1 - z0
        ln = math.hypot(ex, ez)
        lines.append(((x0 - ez / ln * d, z0 + ex / ln * d), (ex, ez)))   # left normal = inward
    out = []
    for i in range(n):
        (p, u), (q, v) = lines[i - 1], lines[i]
        det = u[0] * v[1] - u[1] * v[0]
        t = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / det
        out.append((p[0] + t * u[0], p[1] + t * u[1]))
    return out


def cell_prism(name, outline, y0, y1, material):
    """A display segment: the outline (convex, counterclockwise with x right and z up) extruded
    between Blender y0 (back) and y1 (front), with an LED-diffuser inset in its front face (an
    inner copy of the outline INSET in, sunk INSET_D, crisp walls). Its outline edges get the
    full BEVEL, the inset none. Returns (object, set of the inset's face indices)."""
    n = len(outline)
    inner = offset_polygon(outline, INSET)
    verts = ([(x, y1, z) for (x, z) in outline] + [(x, y0, z) for (x, z) in outline] +
             [(x, y1, z) for (x, z) in inner] + [(x, y1 - INSET_D, z) for (x, z) in inner])
    of, ob, hf, hd = 0, n, 2 * n, 3 * n
    faces, recess = [], set()
    for i in range(n):
        k = (i + 1) % n
        faces.append((hf + i, hf + k, of + k, of + i))      # front lip around the inset (+Y)
        faces.append((of + i, of + k, ob + k, ob + i))      # outer side, outward
    faces.append(tuple(ob + i for i in range(n)))           # back (-Y)
    for i in range(n):
        k = (i + 1) % n
        recess.add(len(faces))
        faces.append((hf + k, hf + i, hd + i, hd + k))      # inset wall, facing into the cell
    recess.add(len(faces))
    faces.append(tuple(hd + i for i in range(n))[::-1])     # inset floor (+Y)
    obj = L.mesh_object(name, verts, faces, material)
    weighted_bevel(obj, BEVEL, lambda i, j: 1.0 if i < hf and j < hf else 0.0)
    return obj, recess


def vertical_segment(name, xc, z_bot, z_top, material):
    """An upright display segment: an elongated hexagon with 45-degree tips at (xc, z_bot) and
    (xc, z_top), with its diffuser inset. Returns (object, inset face indices)."""
    pts = [(xc, z_bot), (xc + HW, z_bot + HW), (xc + HW, z_top - HW),
           (xc, z_top), (xc - HW, z_top - HW), (xc - HW, z_bot + HW)]
    return cell_prism(name, pts, -SEG_D, SEG_D, material)


def paint(obj, colour):
    """Vertex colours from colour(world position, polygon index) -> hex."""
    L.paint_vertex_colors(obj, '#ffffff')                   # makes the 'Col' attribute
    me = obj.data
    attr = me.color_attributes.get(L.VC_LAYER)
    mw = obj.matrix_world
    for poly in me.polygons:
        for li in poly.loop_indices:
            attr.data[li].color = L.lin(colour(mw @ me.vertices[me.loops[li].vertex_index].co,
                                               poly.index))


def lintel(name, frame, panel):
    """The top segment: an elongated hexagon whose tips sit DG short of the corner points, with a
    recessed screen window in its front face (floor = panel material)."""
    xt = XC - DG                    # tip
    xa = xt - HL                    # where the slants meet the top and bottom edges
    wx, wz0, wz1 = WIN
    yf, yb, yr = LIN_D, -LIN_D, LIN_D - RECESS
    out = [(-xt, ZC), (-xa, LINTEL_Z), (xa, LINTEL_Z), (xt, ZC), (xa, H), (-xa, H)]   # F E D C B A
    win = [(-wx, wz0), (wx, wz0), (wx, wz1), (-wx, wz1)]                               # d c b a
    verts = [(x, yf, z) for (x, z) in out]           # 0-5 front outline
    verts += [(x, yb, z) for (x, z) in out]          # 6-11 back outline
    verts += [(x, yf, z) for (x, z) in win]          # 12-15 window rim (front plane)
    verts += [(x, yr, z) for (x, z) in win]          # 16-19 window floor
    F, E, D, C, B, A = range(6)
    d, c, b, a = 12, 13, 14, 15
    faces = [
        (d, c, D, E),                 # front: strip under the window
        (c, b, B, C, D),              # front: right of the window
        (b, a, A, B),                 # front: strip over the window
        (a, d, E, F, A),              # front: left of the window
        tuple(6 + i for i in range(6)),               # back (-Y)
    ]
    for i in range(6):                                # outer sides
        k = (i + 1) % 6
        faces.append((i, k, 6 + k, 6 + i))
    for i in range(4):                                # window walls, facing into the window
        k = (i + 1) % 4
        faces.append((12 + k, 12 + i, 16 + i, 16 + k))
    faces.append((19, 18, 17, 16))                    # window floor (+Y)
    obj = L.mesh_object(name, verts, faces, frame)
    idx = L.add_material(obj, panel)
    obj.data.polygons[len(faces) - 1].material_index = idx

    def weight(i, j):
        if i < 12 and j < 12:
            return 1.0                                # the hexagon's outline: full bevel
        if i >= 12 and j >= 12:
            return WIN_BEVEL / BEVEL                  # the window's rim, walls and floor
        return 0.0                                    # flat edges of the front face
    weighted_bevel(obj, BEVEL, weight)
    return obj


def build():
    L.reset_scene(seed=2014)
    frame = L.pbr_material('frame', '#ffffff', metallic=0.0, roughness=0.6, vertex_colors=True)
    panel = L.pbr_material('panel', '#2b2826', metallic=0.0, roughness=0.7)
    glow_m = L.pbr_material('glow', '#fff3cf', emissive='#fff3cf', emissive_strength=0.6)

    frame_parts = []                    # (object, face indices painted at INSET_K)
    frame_parts.append((lintel('lintel', frame, panel), set()))

    # --- legs: the upper tip sits DG under the corner point, so its inner slant faces the
    #     lintel's lower slant across the diagonal seam and its outer slant continues the
    #     lintel's upper slant (one 45-degree chamfer). The bottom tip nests in the plinth's
    #     V-cradle, GAP away from it; the middle junction is a digit's bow-tie.
    zt = ZC - DG
    zb = CRADLE + GAP * math.sqrt(2.0)
    zm = 0.5 * (zb + zt)
    for side, sx in (('r', 1.0), ('l', -1.0)):
        xc = sx * XC
        frame_parts.append(vertical_segment('leg_lo_' + side, xc, zb, zm - 0.5 * GAP, frame))
        frame_parts.append(vertical_segment('leg_hi_' + side, xc, zm + 0.5 * GAP, zt, frame))
        # plinth: x 9..11, a V-cradle on top (edges 2.6 m, centre 1.6 m), two studs in front
        plinth = prism('plinth_' + side, [(xc - HW, 0.0), (xc + HW, 0.0), (xc + HW, CRADLE + HW),
                                          (xc, CRADLE), (xc - HW, CRADLE + HW)],
                       -PLINTH_D, PLINTH_D, frame)
        soften(plinth, BEVEL)
        frame_parts.append((plinth, set()))
        for k, bx in enumerate((-0.55, 0.55)):
            frame_parts.append((L.cylinder('stud_%s%d' % (side, k), radius=0.17, depth=0.12, segments=8,
                                           location=(xc + bx, PLINTH_D - 0.04, 0.85),
                                           rotation=(-90, 0, 0), material=frame, bevel_width=0.03,
                                           bevel_segments=1), set()))
    bpy.context.view_layer.update()     # matrix_world of the studs
    for o, cells in frame_parts:
        paint(o, lambda w, i, cells=cells: shade(gradient(w.z), INSET_K if i in cells else 1.0))

    # --- dark spine: the digit's outline (legs, lintel, the corner chamfers), inset a little
    #     everywhere so no face is coplanar with a segment's; it fills every seam.
    e = 0.05
    ch = XC + HW + ZC - HW          # the corner chamfer line x + z = 23.75 (minus the seam)
    ch -= DG + 0.07
    zp = CRADLE - 0.2
    spine = prism('spine', [(-W2 + e, zp), (-OPEN2 - e, zp),
                            (-OPEN2 - e, LINTEL_Z + e), (OPEN2 + e, LINTEL_Z + e),
                            (OPEN2 + e, zp), (W2 - e, zp),
                            (W2 - e, ch - (W2 - e)), (ch - (H - e), H - e),
                            (-(ch - (H - e)), H - e), (-W2 + e, ch - (W2 - e))],
                  -SPINE_D, SPINE_D, panel)
    L.shade_flat(spine)

    L.join([o for o, _ in frame_parts] + [spine], 'body')

    # --- glow: an LED-segment bar hanging under the lintel, its front face 0.15 m behind the
    #     lintel's front plane (0.05 m behind the screen socket's plane, so nothing drawn at the
    #     socket can share a plane with it)
    gh2, gx = 0.16, 8.5
    gz = LINTEL_Z + 0.06 - gh2                            # sunk 6 cm into the lintel's underside
    glow = prism('glow', [(-gx, gz), (-gx + gh2, gz - gh2), (gx - gh2, gz - gh2), (gx, gz),
                          (gx - gh2, gz + gh2), (-gx + gh2, gz + gh2)], 0.20, 0.65, glow_m)
    L.shade_flat(glow)
    L.part(glow, 'glow', pivot=(0.0, 0.425, gz))

    L.socket('socket_display', (0.0, LIN_D - RECESS + 0.05, 0.5 * (WIN[1] + WIN[2])),
             direction=(0, 1, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('year_gate'), budget='prop')
