"""toaster: the failure-injection gauntlet's landmark (hero set piece for the repo toaster).

A giant retro two-slot chrome toaster, after the repo's name and its README's "Incremental
failure injection in C". Two slices of toast peek out of the slots, the heating coils glow
orange in the slots and behind a barred coil window on the front, a bakelite lever rides on
the right end and a bakelite browning dial sits on the left end; below the coil window a
framed dark panel is where the game draws the coverage meter. No logo or lettering.

Kind: hero, 4,146 tris (ASSETS range 3,000-4,500), 4 materials, 6 draw calls. Units: metres.
Size: 9.34 m wide (X; the chrome body is 8.1 m, the lever knob and the dial stick out),
7.35 m tall with the toast at rest (body top 6.2 m), 4.76 m deep.
Origin: base centre on the ground (the four feet stand on y = 0).
Front: -Z in the game (Blender +Y): the slots' long sides, the coil window and the display
panel face front. The two slots run along X side by side: toast_l on the model's left (-X),
toast_r on its right (+X). The lever end (+X) is the end that faces the road when the toaster
stands 18 m right of the road facing the approaching player.

Nodes (Three.js names and positions, metres; every node is a child of the scene root):
  body          static: chrome shell, top with two slot lips, coil-window frame with three
                chrome bars, display-panel frame and dark face, lever track, bakelite base,
                four feet, browning dial. Two materials (chrome, bakelite), so it arrives as a
                Group of two meshes (no tint, nothing to edit on it).
  lever         the bakelite lever knob on the right (+X) end, one material (bakelite).
                Origin = the top of the knob, (4.55, 5.42, 0). Slide it down along local -Y:
                position.y = rest - 0..1.2 m (the track runs 1.6 m below the stem's rest height).
  toast_l       left slice (-X), one material (toast). Origin = the slice's bottom centre at
  toast_r       rest: (-1.82, 4.5, 0) and (+1.82, 4.5, 0). Pop each along local +Y by up to
                2.5 m and drop it back. At rest the top 1.1 m of the slice shows above the slot; at +2.5 m
                the slice clears the slot lip by about 0.7 m (a cartoon leap), so its bottom is
                modelled too.
  glow_coils    the glowing coils: both slot interiors (walls and floor, seen from above and
                when the toast is up) and the back plate of the front coil window (seen from
                the front, behind the chrome bars). One mesh, one material `glow`. Origin = the
                top centre (0, 6.2, 0). Pulse glow_coils.material.emissiveIntensity (1.0 in the
                file; read it from the material) at every door. Pulse emissiveIntensity only,
                never the scale: the same mesh holds the coil-window plate 2.3 m in front of
                the origin, so a scale pulse would slide the plate out of its chrome frame.
  socket_display  in front of the display panel's centre, (0, 2.62, -2.385); its local -Z faces
                the viewer (front), +Y up. The dark face is 5.1 x 2.2 m (z 1.52 to 3.72),
                inside a chrome frame (outer edge 5.54 x 2.64 m) that stands 0.1 m proud of the
                body, 0.065 m proud of the face: draw the coverage meter there (a 4.6 x 2.3 m
                plane at the socket fits inside the frame).
  socket_crest  the top centre between the slots, (0, 6.2, 0), oriented like the model (local
                -Z = front, +Y up): where the function crest sits (the slot lips leave a 0.86 m
                chrome gap here; the toast crowns start 0.55 m to each side of the centre).

Materials (4; shading standard; tint none):
  chrome    #d9dde0, metallic 0.55, roughness 0.25, vertex colours: a painted, stylised chrome
            reflection (bright sky on top, a dark horizon line at 3.3 m, warm ground bounce near
            the base, warm coil light on the window bars and slot lips).
  bakelite  #7a3b2e, metallic 0, roughness 0.5, vertex colours (a little darker toward the
            ground; the display face is painted down to a deep #2a1410 to #4a2620).
  toast     #d9a05b, metallic 0, roughness 0.8, vertex colours: the crumb is #d9a05b, a toasted
            ring #c48a48, the crust #a8672f.
  glow      base #4a1e0c, emissive #ff8a3d at k 1.0 (no KHR_materials_emissive_strength needed).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/toaster.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m6_util as U  # noqa: E402

# ---- dimensions (Blender axes: X right, Y front, Z up) ----
A, B = 4.05, 2.3           # chrome body half extents
RC = 1.25                  # corner radius in plan
Z0 = 0.86                  # body bottom (on the bakelite base)
ZT = 6.2                   # body top
RT = 0.66                  # top fillet radius
SLOT_X = 1.82              # slot centres at x = -+SLOT_X
SL, SW, SR = 1.26, 0.5, 0.33    # slot half length, half width, end radius
LIP_IN = ZT + 0.05         # the chrome lip's inner edge: the glowing interior starts here
SLOT_BOTTOM = 4.3
TW, TT, TH = 1.14, 0.27, 2.85   # toast half width, half thickness, height
TOAST_TOP = 7.35           # toast top at rest
PZ, PA, PB = 2.62, 2.55, 1.1    # display panel centre height, half width, half height
WZ, WA, WB = 4.83, 2.5, 0.5     # coil window (above the panel) centre height, half extents
LEVER_TOP = 5.42
DIAL_Z = 3.35

# ---- colours ----
CHROME = '#d9dde0'
BAKELITE = '#7a3b2e'
TOAST = '#d9a05b'
CRUST = '#a8672f'


def multiplier(target, base):
    """sRGB hex m such that base x m (in linear, as the renderer multiplies) gives target."""
    t, b = L.lin(target), L.lin(base)
    m = [min(1.0, x / max(y, 1e-6)) for x, y in zip(t[:3], b[:3])]
    srgb = [12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055 for c in m]
    return U.rgb_hex(srgb)


def chrome_fn(z):
    """Painted chrome: warm ground bounce low, a dark horizon line, bright sky above."""
    return U.ramp([(0.0, '#b5aea6'), (1.0, '#c9c3bc'), (1.7, '#ddd9d4'), (2.7, '#d0d4d9'),
                   (3.32, '#949eab'), (3.4, '#e6ebf0'), (4.9, '#ffffff'), (9.0, '#ffffff')], z)


PANEL_TOP = multiplier('#4a2620', BAKELITE)
PANEL_LOW = multiplier('#2a1410', BAKELITE)


SPILL = '#ffb27a'        # warm light the coils throw on nearby chrome (painted)


def spill(p):
    """0..1: how much coil light falls on chrome at p (window frame inside, bars, slot lips)."""
    if p.y > B - 0.05 and abs(p.x) <= WA + 0.08 and abs(p.z - WZ) <= WB + 0.08:
        return 0.55
    if p.z > ZT - 0.01:
        for sx in (-SLOT_X, SLOT_X):
            # distance outside the slot's rounded rectangle
            qx = max(abs(p.x - sx) - (SL - SR), 0.0)
            qy = max(abs(p.y) - (SW - SR), 0.0)
            dist = math.hypot(qx, qy) - SR
            if dist < 0.1:
                return 0.6 * (1.0 - U.smoothstep(0.0, 0.1, dist))
    return 0.0


def paint_body(p, n, mat):
    if mat == 'bakelite':
        if n.y > 0.9 and p.y > B and abs(p.z - PZ) < PB + 0.01:     # the display face
            return U.mix(PANEL_LOW, PANEL_TOP, (p.z - PZ + PB) / (2 * PB))
        return U.mix('#a9a9a9', '#ffffff', p.z / 1.4)
    return U.mix(chrome_fn(p.z), SPILL, spill(p))


# ---------------------------------------------------------------------------
# parts
# ---------------------------------------------------------------------------

def shell(chrome):
    """Chrome body: lofted rounded-rectangle rings, flat top with two slot lips that turn
    down into the slots (the glowing interior below is glow_coils)."""
    prof = [(0.22, Z0), (0.08, Z0 + 0.06), (0.0, Z0 + 0.24)]
    prof += [(0.0, z) for z in (1.7, 2.7, 3.32, 3.4, 4.9)]
    zf = ZT - RT
    for k in range(7):
        th = math.radians(15.0 * k)
        prof.append((RT * (1.0 - math.cos(th)), zf + RT * math.sin(th)))
    prof.append((RT + 0.1, ZT))           # flat band: keeps the top's normals straight up
    m = U.Mesh()
    rings = [m.ring(U.place(U.rrect(A - d, B - d, RC - d, seg=6), U.at_z(z))) for d, z in prof]
    m.loft(rings)
    holes = []
    for sx in (-SLOT_X, SLOT_X):
        lip = []
        for off, z in ((0.13, ZT), (0.065, ZT + 0.075), (0.0, LIP_IN)):
            lip.append(m.ring(U.place(U.rrect(SL + off, SW + off, SR + off, seg=5), U.at_z(z, sx))))
        m.loft(lip)
        holes.append(lip[0])
    m.cap_holes(rings[-1], holes, (0, 0, 1))
    obj = m.object('shell', chrome)
    L.shade_smooth(obj, angle=46.0, weighted=True)
    return obj


def coils(glow):
    """The glowing coils: both slot interiors below the lips (walls and floor facing in) and
    the coil window's glowing back plate on the front, behind the chrome bars. One mesh."""
    m = U.Mesh()
    for sx in (-SLOT_X, SLOT_X):
        top = m.ring(U.place(U.rrect(SL, SW, SR, seg=5), U.at_z(LIP_IN, sx)))
        bot = m.ring(U.place(U.rrect(SL, SW, SR, seg=5), U.at_z(SLOT_BOTTOM, sx)))
        m.loft([top, bot])
        m.cap(bot)
    plate = m.ring(U.place(U.rrect(WA, WB, 0.2, seg=4, nx=2, ny=1),
                           lambda u, v: (-u, B + 0.015, WZ + v)))
    m.cap(plate)
    obj = m.object('coils', glow)
    L.shade_smooth(obj, angle=55.0)
    return obj


def plinth(bakelite):
    """Bakelite base band under the chrome body (slightly larger), closed at the bottom."""
    prof = [(0.16, 0.40), (0.05, 0.43), (0.0, 0.50), (0.0, 0.80), (0.07, 0.88), (0.25, 0.90)]
    m = U.Mesh()
    rings = [m.ring(U.place(U.rrect(A + 0.06 - d, B + 0.06 - d, RC + 0.06 - d, seg=6), U.at_z(z)))
             for d, z in prof]
    m.loft(rings)
    m.cap(rings[0], flip=True)
    obj = m.object('plinth', bakelite)
    L.shade_smooth(obj, angle=50.0, weighted=True)
    return obj


def feet(bakelite):
    import bmesh
    out = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            f = L.lathe('foot', [(0.30, 0.0), (0.40, 0.07), (0.42, 0.2), (0.36, 0.44)], segments=12,
                        location=(sx * 3.0, sy * 1.38, 0.0), material=bakelite, smooth=True,
                        angle=50.0, cap=False)
            # close the bottom only (the top hides inside the base)
            me = f.data
            bm = bmesh.new()
            bm.from_mesh(me)
            ring = sorted([v for v in bm.verts if abs(v.co.z) < 1e-6],
                          key=lambda v: math.atan2(v.co.y, v.co.x))
            bm.faces.new(list(reversed(ring)))
            bm.to_mesh(me)
            bm.free()
            L.rename(f, 'foot_%d_%d' % (sx + 1, sy + 1))
            out.append(f)
    return out


def panel(chrome, bakelite):
    """Front display: a raised chrome frame around a dark bakelite face."""
    m = U.Mesh()
    rings = []
    for off, h in ((0.22, -0.02), (0.17, 0.07), (0.08, 0.10), (0.0, 0.07), (0.0, 0.035)):
        pts = U.rrect(PA + off, PB + off, 0.22 + off, seg=4, nx=2, ny=1)
        rings.append(m.ring(U.place(pts, lambda u, v, h=h: (-u, B + h, PZ + v))))
    m.loft(rings)
    m.cap(rings[-1])
    obj = m.object('panel', chrome)
    face = len(obj.data.polygons) - 1
    U.set_face_material(obj, lambda i, c, n: i == face, bakelite)
    L.shade_smooth(obj, angle=50.0, weighted=True)
    return obj


def coil_window(chrome):
    """The coil window above the panel: a raised chrome frame and three chrome bars in
    front of the glowing back plate (that plate is part of glow_coils)."""
    m = U.Mesh()
    rings = []
    for off, h in ((0.2, -0.02), (0.14, 0.07), (0.06, 0.09), (0.0, 0.06), (0.0, -0.01)):
        pts = U.rrect(WA + off, WB + off, 0.2 + off, seg=4, nx=2, ny=1)
        rings.append(m.ring(U.place(pts, lambda u, v, h=h: (-u, B + h, WZ + v))))
    m.loft(rings)
    frame = m.object('coil_frame', chrome)
    L.shade_smooth(frame, angle=50.0, weighted=True)
    out = [frame]
    for i, z in enumerate((WZ - 0.3, WZ, WZ + 0.3)):
        xs = [-WA - 0.02, WA + 0.02]
        out.append(L.curve_to_mesh('bar%d' % i, [(x, B - 0.02, z) for x in xs], radius=0.1,
                                   kind='POLY', bevel_resolution=2, material=chrome))
    return out


def lever_track(chrome, bakelite):
    plate = L.bevel_box('track_plate', (0.12, 0.66, 2.3), location=(A + 0.02, 0.0, 4.43),
                        bevel_width=0.05, segments=2, material=chrome)
    strip = L.bevel_box('track_strip', (0.1, 0.26, 2.02), location=(A + 0.07, 0.0, 4.43),
                        bevel_width=0.04, segments=1, material=bakelite)
    return [plate, strip]


def lever_part(bakelite):
    stem = L.bevel_box('lever_stem', (0.4, 0.22, 0.22), location=(A + 0.24, 0.0, LEVER_TOP - 0.27),
                       bevel_width=0.04, segments=1, material=bakelite)
    knob = L.bevel_box('lever_knob', (0.46, 1.3, 0.54), location=(A + 0.5, 0.0, LEVER_TOP - 0.27),
                       bevel_width=0.17, segments=3, material=bakelite)
    lever = L.join([stem, knob], 'lever')
    L.part(lever, 'lever', pivot=(A + 0.5, 0.0, LEVER_TOP))
    U.paint(lever, lambda p, n, m: '#ffffff')
    return lever


def dial(chrome, bakelite):
    """Browning dial on the left (-X) end: chrome back plate, bakelite knob with a grip bar."""
    plate = L.lathe('dial_plate', [(0.80, -0.03), (0.80, 0.03), (0.72, 0.085), (0.0, 0.085)],
                    segments=24, material=chrome, smooth=True, angle=50.0, cap=False)
    knob = L.lathe('dial_knob', [(0.50, 0.0), (0.56, 0.05), (0.56, 0.2), (0.47, 0.29), (0.0, 0.31)],
                   segments=20, material=bakelite, smooth=True, angle=62.0, cap=False)
    knob.location.z = 0.06
    grip = L.bevel_box('dial_grip', (1.0, 0.24, 0.2), location=(0.0, 0.0, 0.41),
                       bevel_width=0.08, segments=2, material=bakelite)
    grip.rotation_euler.z = math.radians(90.0)
    d = L.join([plate, knob, grip], 'dial')
    d.rotation_euler = (0.0, math.radians(-90.0), 0.0)
    d.location = (-A, 0.0, DIAL_Z)
    return d


def toast_outline(d, n=5, p=2.6):
    """Bread-slice outline in (x, z), inset by d: square body, rounded bottom corners and a
    domed crown that overhangs the sides a little. Bottom centre at (0, 0), CCW in (x, z)."""
    w = TW - d
    rb = max(0.16 - 0.6 * d, 0.05)
    zc = 2.12
    hs = min(1.96 + 0.3 * d, zc - 0.07)      # top of the straight side (below the crown)
    wc = TW + 0.13 - d
    hc = TH - zc - d
    right = [(0.0, d)]
    for a in (-90.0, -45.0):
        right.append((w - rb + rb * math.cos(math.radians(a)), d + rb + rb * math.sin(math.radians(a))))
    right += [(w, d + rb), (w, hs), (wc - 0.035, min(hs + 0.05, zc - 0.012))]
    for i in range(n):
        t = math.radians(90.0 * i / n)
        right.append((wc * math.cos(t) ** (2.0 / p), zc + hc * math.sin(t) ** (2.0 / p)))
    left = [(-x, z) for (x, z) in reversed(right[1:])]
    return right + [(0.0, zc + hc)] + left


def toast(name, toast_mat, cx):
    """A slice of toast: crust band around a slightly sunken crumb face on both sides."""
    import bmesh
    m = U.Mesh()
    crust, toasted, face = multiplier(CRUST, TOAST), multiplier('#c48a48', TOAST), '#ffffff'
    prof = [(0.42, -TT + 0.012, face), (0.16, -TT - 0.01, toasted), (0.06, -TT + 0.02, crust),
            (0.0, -TT + 0.1, crust), (0.0, TT - 0.1, crust), (0.06, TT - 0.02, crust),
            (0.16, TT + 0.01, toasted), (0.42, TT - 0.012, face)]
    rings, cols = [], []
    for d, y, col in prof:
        rings.append(m.ring([(x, y, z) for (x, z) in toast_outline(d)]))
        cols.append(col)
    m.loft(rings)
    m.cap(rings[0])
    m.cap(rings[-1])
    bmesh.ops.recalc_face_normals(m.bm, faces=m.bm.faces[:])
    m.bm.verts.index_update()
    vcol = {v.index: col for ring, col in zip(rings, cols) for v in ring}
    obj = m.object(name, toast_mat)
    L.shade_smooth(obj, angle=50.0)
    U.paint_index(obj, vcol)
    obj.location = (cx, 0.0, TOAST_TOP - TH)
    return obj


# ---------------------------------------------------------------------------

def build():
    L.reset_scene(seed=19)
    chrome = L.pbr_material('chrome', CHROME, metallic=0.55, roughness=0.25, vertex_colors=True)
    bakelite = L.pbr_material('bakelite', BAKELITE, metallic=0.0, roughness=0.5, vertex_colors=True)
    toast_mat = L.pbr_material('toast', TOAST, metallic=0.0, roughness=0.8, vertex_colors=True)
    glow = L.pbr_material('glow', '#4a1e0c', metallic=0.0, roughness=0.6,
                          emissive='#ff8a3d', emissive_strength=1.0)

    parts = [shell(chrome), plinth(bakelite)] + feet(bakelite) + [panel(chrome, bakelite)]
    parts += coil_window(chrome) + lever_track(chrome, bakelite) + [dial(chrome, bakelite)]
    body = L.join(parts, 'body')
    U.paint(body, paint_body)

    lever = lever_part(bakelite)

    tl = toast('toast_l', toast_mat, -SLOT_X)
    L.part(tl, 'toast_l', pivot=(-SLOT_X, 0.0, TOAST_TOP - TH))
    tr = toast('toast_r', toast_mat, SLOT_X)
    L.part(tr, 'toast_r', pivot=(SLOT_X, 0.0, TOAST_TOP - TH))

    gl = coils(glow)
    L.part(gl, 'glow_coils', pivot=(0.0, 0.0, ZT))

    L.socket('socket_display', (0.0, B + 0.085, PZ), direction=(0, 1, 0))
    L.socket('socket_crest', (0.0, 0.0, ZT), direction=(0, 1, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('toaster'), budget='hero')
