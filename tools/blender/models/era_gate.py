"""era_gate: the checkpoint between eras, a loom's warp frame (batch M2).

Kind: hero (budget 3,000-4,000 tris, ASSETS.md section 5). Units: meters.
Size: 30 m wide (X) x 22 m tall x 4 m deep. The opening is 20 x 14 m (x +-10, y 0 to 14): the
inner stiles are plumb at x +-10 and the breast beam's underside is at y 14.
Origin: base centre on the road (y = 0). Front: -Z (Blender +Y), facing the incoming player.
Placement: the front (light bars, banner, shuttle) faces -Z only, so place the gate with
PF.path.matrixAt(s, x, y, m, {facing: 'back'}), which turns its -Z front toward the approaching
player; the default facing shows players its back.

Look: a loom seen from the weaver's bench, which is also a torii (warp beam = kasagi, breast
beam = nuki, woven cloth = the plaque), so every era gate reads as the same structure. Two
frame-and-panel side frames (a plumb inner stile, an A-frame-leaning outer stile, a recessed
infill panel, three rungs whose through-tenons poke out of the outer stile with walnut pegs) on
stepped plinths. The walnut breast beam rolls across the top of the opening with a sawtooth
ratchet wheel at each end; the woven cloth rises from behind it as the banner, a flat text
field inside a woven border band of check blocks, up to the walnut beater at the fell line; the
warp threads (13, on a 1.5 m pitch) run on up to the walnut warp beam (flanged ends) on top,
with 1.1 m of bare warp showing between beater and beam, and run the whole height beside the
cloth (its unwoven edges); a walnut shuttle with a cream bobbin passes through the warp right
of centre (game +X). Two light bars stand at the front inner corners of the inner stiles,
framing the opening, each seated full length in a walnut tray (back plate, 0.15 m cheeks and
end walls, chamfered rims), so they read light-on-dark whatever cream the era tints the frame.

Nodes:
  body           static, 2 materials (arrives as a Group of 2 meshes): plinths, stiles, panels,
                 rungs, cloth, border, threads and bobbin ('frame'); breast beam, warp beam,
                 ratchets, flanges, pegs, beater, shuttle and the two light-bar trays ('beam').
  glow_l         the light bar on the -X side (the asset's left = the viewer's right), one
                 material ('glow'): 0.92 x 11.02 x 0.35 m, seated in its walnut tray (its sides
                 and ends 1 cm into the tray's walls, its face 5 cm below the tray's front), so
                 0.90 m of it shows from y 2.4 to 13.4. Origin (pivot) = its centre,
                 (-10.58, 7.9, -1.325) in game axes. Pulses during the 3 s gate: pulse
                 emissiveIntensity; a scale pulse also works, the bar slides into its tray.
  glow_r         the same on the +X side, pivot (10.58, 7.9, -1.325). Both share the 'glow'
                 material: pulsing it pulses both (clone it to pulse them apart).
  socket_banner  the centre of the banner field: (0, 17.0, -0.40) in game axes, 0.10 m in front
                 of the cloth and 0.04 m in front of its border band; child of the root. Local
                 -Z points at the viewer; local +X is the asset's right = the viewer's LEFT, so
                 a PlaneGeometry there needs rotation.y = PI to face the viewer and read left to
                 right. The banner field (inside the woven border) is 16.5 m wide x 2.7 m tall
                 (game y 15.65 to 18.35): draw the label on a plane of at most 16.5 x 2.7 m
                 centred on the socket (nothing crosses that plane). Text height for a
                 22-character label such as "Lambda Reef, 2013-2016": one line at a font size of
                 about 1.1 m (cap height about 0.8 m) fills 16 m; two lines read better, the era
                 name at about 1.3 m over the years at about 0.9 m (2.5 m in all). The breast
                 beam hides the cloth below y 15.3; the beater covers it above y 18.7.
Materials (3):
  frame  #ffffff, metal 0, rough 0.6, vertex colours: two-stop vertical gradient #b8b8b8
         (y = 0) to #ffffff (y = 22), darkened to 72 % in the recessed panels and 90 % on the
         rungs (painted occlusion); the cloth's border band alternates blocks at 86 % and 72 %
         (27 blocks of 0.61 m along the top and bottom, 5 of 0.54 m up each side, 86 % corner
         squares), the text field stays at 100 %. Tinted by the game to the incoming era's rail
         colour.
  beam   #6b4a35 walnut, rough 0.7 (not tinted).
  glow   #fff3cf, emissive #fff3cf, k 0.8. k <= 1, so the file holds emissiveFactor = colour x
         0.8 (loads as emissive #e7dcbb, emissiveIntensity 1).
Triangles: 3,752 (body 3,664, glow_l 44, glow_r 44). Draw calls: 4 (body x2, glow_l, glow_r).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/era_gate.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import bpy  # noqa: E402
import lib as L  # noqa: E402

H = 22.0                    # overall height (top of the warp beam)
OPEN2, OPEN_Z = 10.0, 14.0  # half width / height of the opening
BEAM_END = 15.0             # beams reach x = +-15 (30 m)
PLINTH_Z = 1.8
STILE_W, STILE_D = 1.3, 1.1           # stile width (x) and half depth (y)
X_IN, X_OUT = 10.0, 14.0              # upright spans x 10..14
TOP_STILE = 21.05                     # stiles reach the warp beam's axis
BREAST = (0.35, 14.65, 0.65)          # breast beam axis y, z and radius (bottom 14.0, top 15.3)
WARP = (-0.1, 21.05, 0.75)            # warp beam axis y, z and radius (its flanges top at 22.0)
FLANGE_R = 0.95
CLOTH = (8.6, 15.0, 18.8, 0.0, 0.3)   # cloth half width, bottom, top, back y, front y
FIELD = (8.25, 15.65, 18.35)          # banner field inside the woven border: half width, bottom, top
BORDER = (0.3, 0.06, 0.6)             # border band width, how far it stands off the cloth, block length
BEATER = (18.7, 19.2)                 # the walnut beater bar along the fell line (z)
TRAY = (9.98, 11.18, 1.05, 1.55, 2.25, 13.55)   # walnut light-bar tray x0, x1, y0, y1, z0, z1 (right)
POCKET = (10.13, 11.03, 1.2, 2.4, 13.4)         # its pocket: x0, x1, floor y, z0, z1
GLOW = (10.12, 11.04, 1.15, 1.50, 2.39, 13.41)  # glow bar x0, x1, y0, y1, z0, z1 (right side): its
                                                # sides and ends sit 1 cm into the tray's walls


def gradient(z, lo=0.0, hi=H, c0=0xb8, c1=0xff):
    """Two-stop vertical gradient #b8b8b8 (lowest point) -> #ffffff (top), interpolated in sRGB."""
    t = min(1.0, max(0.0, (z - lo) / (hi - lo)))
    v = int(round(c0 + (c1 - c0) * t))
    return '#%02x%02x%02x' % (v, v, v)


def shade(hex_color, k):
    """Darken a grey hex colour by factor k (in sRGB), for occluded recesses."""
    v = int(hex_color[1:3], 16)
    v = int(round(v * k))
    return '#%02x%02x%02x' % (v, v, v)


def box(name, x0, x1, y0, y1, z0, z1, material, bevel=0.12, segments=2):
    """Bevelled box from its bounds (Blender axes)."""
    return L.bevel_box(name, (x1 - x0, y1 - y0, z1 - z0),
                       (0.5 * (x0 + x1), 0.5 * (y0 + y1), 0.5 * (z0 + z1)),
                       bevel_width=bevel, segments=segments, material=material)


def prism_x(name, outline_yz, x0, x1, material):
    """Extrude a simple polygon [(y, z), ...] (counterclockwise with y right, z up) along X
    from x0 to x1 (x0 < x1). Closed, faces outward."""
    n = len(outline_yz)
    verts = [(x1, y, z) for (y, z) in outline_yz] + [(x0, y, z) for (y, z) in outline_yz]
    faces = [tuple(range(n)), tuple(n + i for i in range(n))[::-1]]   # +X cap, -X cap
    for i in range(n):
        k = (i + 1) % n
        faces.append((i, n + i, n + k, k))
    return L.mesh_object(name, verts, faces, material)


def ratchet(name, xc, thick, yc, zc, r_root, r_tip, teeth, material):
    """A sawtooth ratchet wheel on the X axis: slow ramps, steep drops."""
    pts = []
    for k in range(teeth):
        a0 = 2.0 * math.pi * k / teeth
        a1 = 2.0 * math.pi * (k + 0.82) / teeth
        pts.append((yc + r_root * math.cos(a0), zc + r_root * math.sin(a0)))
        pts.append((yc + r_tip * math.cos(a1), zc + r_tip * math.sin(a1)))
    obj = prism_x(name, pts, xc - 0.5 * thick, xc + 0.5 * thick, material)
    L.bevel(obj, width=0.04, segments=1, angle=30.0)
    L.shade_flat(obj)                    # crisp faceted teeth
    return obj


def roller(name, yc, zc, r, x_end, material, segments=20):
    """A walnut beam along X with softly bevelled ends."""
    obj = L.cylinder(name, radius=r, depth=2.0 * x_end, segments=segments, location=(0.0, yc, zc),
                     rotation=(0, 90, 0), material=material, bevel_width=0.08, bevel_segments=2,
                     origin='center')
    return obj


def prism_y(name, outline_xz, y0, y1, material):
    """Extrude a simple polygon [(x, z), ...] (counterclockwise with x right, z up) along Y from
    y0 (back) to y1 (front). Closed, faces outward."""
    n = len(outline_xz)
    verts = [(x, y1, z) for (x, z) in outline_xz] + [(x, y0, z) for (x, z) in outline_xz]
    faces = [tuple(range(n))[::-1], tuple(n + i for i in range(n))]     # front (+Y), back (-Y)
    for i in range(n):
        k = (i + 1) % n
        faces.append((i, k, n + k, n + i))
    return L.mesh_object(name, verts, faces, material)


def soften(obj, width, segments=2):
    """Round bevel on every hard edge plus weighted normals: big planes stay flat, bevels blend."""
    L.bevel(obj, width=width, segments=segments, angle=30.0)
    L.shade_smooth(obj, angle=67.5, weighted=True)
    return obj


def border_ring(name, fw, fz0, fz1, bw, y0, y1, n, m, material):
    """The woven border band round the banner field (x +-fw, z fz0..fz1): a flat frame bw wide
    standing from y0 (buried in the cloth) to y1, cut into blocks: n along the bottom and the
    top, m up each side and a square in every corner. One connected mesh: the front and both
    walls are split at every block edge (no T-junctions); the buried back is left open.
    Shades alternate 72 % / 86 % along every run (n and m odd, so each run starts and ends
    dark) with 86 % corners, so the check rhythm runs unbroken round the frame.
    Returns (object, shade factor of every face)."""
    xs = [-fw - bw] + [-fw + 2.0 * fw * i / n for i in range(n + 1)] + [fw + bw]
    zs = [fz0 - bw] + [fz0 + (fz1 - fz0) * j / m for j in range(m + 1)] + [fz1 + bw]
    cells = []                                       # (x0, x1, z0, z1, shade)
    for col in range(len(xs) - 1):
        for row in range(len(zs) - 1):
            on_x_edge = col in (0, len(xs) - 2)
            on_z_edge = row in (0, len(zs) - 2)
            if on_x_edge and on_z_edge:
                k = 0.86                                             # corner square
            elif on_z_edge:
                k = 0.72 if (col - 1) % 2 == 0 else 0.86             # bottom / top run
            elif on_x_edge:
                k = 0.72 if (row - 1) % 2 == 0 else 0.86             # side runs
            else:
                continue                                             # the field: no band
            cells.append((xs[col], xs[col + 1], zs[row], zs[row + 1], k))
    index = {}
    verts = []

    def vid(x, z, y):
        key = (round(x, 6), round(z, 6), y)
        if key not in index:
            index[key] = len(verts)
            verts.append((x, y, z))
        return index[key]
    quads = [[(x0, z0), (x1, z0), (x1, z1), (x0, z1)] for (x0, x1, z0, z1, _) in cells]  # ccw x, z
    edges = set()
    for q in quads:
        for a, b in zip(q, q[1:] + q[:1]):
            edges.add((round(a[0], 6), round(a[1], 6), round(b[0], 6), round(b[1], 6)))
    faces, shades = [], []
    for q, cell in zip(quads, cells):
        faces.append(tuple(vid(x, z, y1) for (x, z) in q)[::-1])   # front (+Y)
        shades.append(cell[4])
        for a, b in zip(q, q[1:] + q[:1]):
            if (round(b[0], 6), round(b[1], 6), round(a[0], 6), round(a[1], 6)) in edges:
                continue                                         # shared with the next block
            faces.append((vid(a[0], a[1], y1), vid(b[0], b[1], y1),
                          vid(b[0], b[1], y0), vid(a[0], a[1], y0)))   # wall, outward
            shades.append(cell[4])
    obj = L.mesh_object(name, verts, faces, material)
    L.shade_flat(obj)
    return obj, shades


def tray(name, sx, material, chamfer=0.04, rim=0.03):
    """The walnut channel a light bar sits in (TRAY / POCKET, mirrored for sx = -1): a back plate
    with cheeks and end walls round a pocket, chamfered on its front edges and round the
    pocket's rim. One closed mesh of 22 quads."""
    x0, x1 = sorted((sx * TRAY[0], sx * TRAY[1]))
    _, _, ty0, ty1, tz0, tz1 = TRAY
    px0, px1 = sorted((sx * POCKET[0], sx * POCKET[1]))
    _, _, pf, pz0, pz1 = POCKET

    def rect(xa, xb, za, zb, y):
        return [(xa, y, za), (xb, y, za), (xb, y, zb), (xa, y, zb)]   # counterclockwise in x, z
    c, r = chamfer, rim
    rings = [rect(x0, x1, tz0, tz1, ty0),                        # back outline
             rect(x0, x1, tz0, tz1, ty1 - c),                    # sides up to the chamfer
             rect(x0 + c, x1 - c, tz0 + c, tz1 - c, ty1),        # front outer edge
             rect(px0 - r, px1 + r, pz0 - r, pz1 + r, ty1),      # pocket rim (front ring between)
             rect(px0, px1, pz0, pz1, ty1 - r),                  # rim chamfer into the pocket
             rect(px0, px1, pz0, pz1, pf)]                       # pocket floor
    verts = [p for ring in rings for p in ring]
    faces = [(0, 1, 2, 3)]                                       # back plate (-Y)
    for k in range(len(rings) - 1):
        A, B = 4 * k, 4 * (k + 1)
        for j in range(4):
            i = (j + 1) % 4
            faces.append((B + j, B + i, A + i, A + j))           # walking back -> front -> pocket
    faces.append((23, 22, 21, 20))                               # pocket floor (+Y)
    obj = L.mesh_object(name, verts, faces, material)
    L.shade_smooth(obj, angle=30.0)          # chamfers at 45 deg and the 90 deg walls stay crisp
    return obj


def build():
    L.reset_scene(seed=2017)
    frame = L.pbr_material('frame', '#ffffff', metallic=0.0, roughness=0.6, vertex_colors=True)
    beam = L.pbr_material('beam', '#6b4a35', metallic=0.0, roughness=0.7)
    glow_m = L.pbr_material('glow', '#fff3cf', emissive='#fff3cf', emissive_strength=0.8)

    frame_parts, beam_parts = [], []     # frame parts as (object, shade): shade darkens the
                                         # gradient (fake occlusion in recesses)
    z_lo, z_hi = PLINTH_Z - 0.05, TOP_STILE
    out_lo, out_hi = 14.35, 13.75        # outer face of the leaning outer stile, bottom / top
    w_lo, w_hi = 1.45, 1.3               # its width, bottom / top

    def x_out(z):
        return out_lo + (out_hi - out_lo) * (z - z_lo) / (z_hi - z_lo)

    for side, sx in (('r', 1.0), ('l', -1.0)):
        def bx(name, x0, x1, *rest, **kw):
            a, b = sorted((sx * x0, sx * x1))
            return box(name + '_' + side, a, b, *rest, **kw)

        def outline(pts):
            pts = [(sx * x, z) for (x, z) in pts]
            return pts if sx > 0 else pts[::-1]          # keep it counterclockwise
        # stepped plinth
        frame_parts.append((bx('plinth_lo', X_IN, X_OUT + 0.7, -2.0, 2.0, 0.0, 0.8, frame,
                               bevel=0.18), 1.0))
        frame_parts.append((bx('plinth_hi', X_IN, X_OUT + 0.4, -1.6, 1.6, 0.78, PLINTH_Z, frame,
                               bevel=0.25, segments=1), 1.0))      # a crisp 45-degree moulding
        # frame-and-panel side frame: a plumb inner stile (the opening), an outer stile that
        # leans in like an A-frame, a recessed infill panel and three through-tenoned rungs
        frame_parts.append((bx('stile_in', X_IN, X_IN + STILE_W, -STILE_D, STILE_D, z_lo, z_hi,
                               frame), 1.0))
        o = prism_y('stile_out_' + side, outline([(out_lo - w_lo, z_lo), (out_lo, z_lo),
                                                  (out_hi, z_hi), (out_hi - w_hi, z_hi)]),
                    -STILE_D, STILE_D, frame)
        frame_parts.append((soften(o, 0.12), 1.0))
        o = prism_y('panel_' + side, outline([(X_IN + STILE_W - 0.1, z_lo), (out_lo - w_lo + 0.05, z_lo),
                                              (out_hi - w_hi + 0.05, z_hi - 0.1),
                                              (X_IN + STILE_W - 0.1, z_hi - 0.1)]),
                    -0.45, 0.45, frame)
        L.shade_flat(o)
        frame_parts.append((o, 0.72))
        for k, (z0, z1) in enumerate(((5.2, 6.2), (9.6, 10.6), (17.4, 18.4))):
            tip = x_out(0.5 * (z0 + z1)) + 0.38
            frame_parts.append((bx('rung%d' % k, X_IN + STILE_W - 0.1, tip, -0.85, 0.85, z0, z1,
                                   frame, bevel=0.1, segments=1), 0.9))
            beam_parts.append(bx('peg%d' % k, tip - 0.27, tip - 0.11, -0.6, 0.6, z0 - 0.22, z1 + 0.22,
                                 beam, bevel=0.03, segments=1))
        # the walnut tray the light bar sits in, full length on the inner stile's front, so the
        # bar reads light-on-dark against any cream era tint
        beam_parts.append(tray('tray_' + side, sx, beam))
        # ratchet wheel on the breast beam, flange on the warp beam, against the outer stile
        beam_parts.append(ratchet('ratchet_' + side, sx * (x_out(BREAST[1]) + 0.28), 0.4, BREAST[0],
                                  BREAST[1], 0.9, 1.2, 12, beam))
        beam_parts.append(L.cylinder('flange_' + side, radius=FLANGE_R, depth=0.35, segments=16,
                                     location=(sx * (out_hi + 0.3), WARP[0], WARP[1]),
                                     rotation=(0, 90, 0), material=beam, bevel_width=0.06,
                                     bevel_segments=2, origin='center'))

    # the two rollers
    beam_parts.append(roller('breast_beam', BREAST[0], BREAST[1], BREAST[2], BEAM_END, beam))
    beam_parts.append(roller('warp_beam', WARP[0], WARP[1], WARP[2], BEAM_END, beam))

    # woven cloth rising from behind the breast beam (the banner), up to the walnut beater at the
    # fell line, with a woven border band: blocks alternating 86 % and 72 % (a check rhythm)
    # round a flat text field
    cw, cz0, cz1, cy0, cy1 = CLOTH
    fw, fz0, fz1 = FIELD
    bw, boff, blen = BORDER
    frame_parts.append((box('cloth', -cw, cw, cy0, cy1, cz0, cz1, frame, bevel=0.08), 1.0))
    def odd(length):                     # the odd block count nearest to blocks of blen
        return 2 * int(round((length / blen - 1.0) / 2.0)) + 1
    border = border_ring('border', fw, fz0, fz1, bw, cy1 - 0.04, cy1 + boff, odd(2.0 * fw),
                         odd(fz1 - fz0), frame)       # 27 blocks of 0.61 m, 5 of 0.54 m
    beam_parts.append(box('beater', -X_IN - 0.15, X_IN + 0.15, -0.2, 0.6, BEATER[0], BEATER[1], beam,
                          bevel=0.12))
    # warp threads: over the cloth they run from the beater to the warp beam; beside it they
    # run the whole way from the breast beam (the unwoven edges). Their ends are buried.
    for k in range(13):
        x = -9.0 + 1.5 * k
        z0 = BEATER[1] - 0.2 if abs(x) < cw else BREAST[1]
        frame_parts.append((L.cylinder('thread%02d' % k, radius=0.17, depth=WARP[1] - z0, segments=6,
                                       location=(x, 0.0, z0), material=frame, smooth=False, cap=False),
                            1.0))
    # a walnut shuttle passing through the warp, in front of the threads, right of centre
    shuttle = L.lathe('shuttle', [(0.0, -1.9), (0.2, -1.35), (0.34, -0.7), (0.34, 0.7), (0.2, 1.35),
                                  (0.0, 1.9)], segments=8, material=beam, smooth=True, angle=50.0)
    shuttle.rotation_euler = (0.0, math.radians(90.0), 0.0)
    shuttle.location = (5.6, 0.42, 19.75)
    beam_parts.append(shuttle)
    frame_parts.append((L.cylinder('bobbin', radius=0.2, depth=1.3, segments=8, location=(5.6, 0.62, 19.87),
                                   rotation=(0, 90, 0), material=frame, origin='center'), 1.0))

    bpy.context.view_layer.update()      # matrix_world of the new objects
    for o, k in frame_parts:
        L.paint_vertex_colors(o, lambda p, n, o=o, k=k: shade(gradient((o.matrix_world @ p).z), k))
    ring, ring_shades = border           # per face: each block keeps its own flat shade
    L.paint_vertex_colors(ring, '#ffffff')
    me = ring.data
    attr = me.color_attributes.get(L.VC_LAYER)
    for poly in me.polygons:
        for li in poly.loop_indices:
            z = (ring.matrix_world @ me.vertices[me.loops[li].vertex_index].co).z
            attr.data[li].color = L.lin(shade(gradient(z), ring_shades[poly.index]))
    L.join([o for o, _ in frame_parts] + [ring] + beam_parts, 'body')

    # light bars seated in their walnut trays at the front inner corners of the uprights
    gx0, gx1, gy0, gy1, gz0, gz1 = GLOW
    for name, sx in (('glow_r', 1.0), ('glow_l', -1.0)):
        a, b = sorted((sx * gx0, sx * gx1))
        g = box(name, a, b, gy0, gy1, gz0, gz1, glow_m, bevel=0.05, segments=1)
        L.part(g, name, pivot=(0.5 * (a + b), 0.5 * (gy0 + gy1), 0.5 * (gz0 + gz1)))

    L.socket('socket_banner', (0.0, cy1 + 0.1, 0.5 * (fz0 + fz1)), direction=(0, 1, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('era_gate'), budget='hero')
