"""crane: the scaffolding tower crane of dcos-erlang-bootstrap (hero, Cluster Canyon).

dcos-erlang-bootstrap is a one-commit build skeleton whose Makefile names tcp_metrics as
PACKAGE: scaffolding for a building that stays empty. A tower crane on a concrete footing:
square lattice mast (0.6 m chords, bold X-bracing in 6 panels), slewing turret with an operator
cab, a tower head with tie bars, a triangular lattice jib (0.42 m chords) with a gold-and-black
hazard-striped tip, a railed counter-jib with a winch and four concrete counterweights, a
trolley and a gold-banded hook block. A big sign board hangs on the jib's side, where the game
writes the PACKAGE label and "urilib". No logo or lettering is modelled. Painterly chunk: every
lattice member is 0.22 m or thicker (ASSETS 1), so the lattice reads at 50 m.

Kind: hero, 3,272 tris (ASSETS range 3,000-4,000), 3 materials, 6 draw calls. Units: metres.
Size: 24.75 m tall (tower-head lamp; the mast top is at 19.65 m), the jib reaches 18.0 m in
front of the mast axis and the counter-jib 8.2 m behind it; footing 5 x 5 m; mast 2.9 m square.
Origin: base centre on the ground (the footing stands on y = 0).
Front: -Z in the game (Blender +Y): at rest the jib points to the front.

Nodes (Three.js names; positions relative to the parent node, metres):
  base          static: concrete footing and anchors (dark), lattice mast and its top collar
                (steel). Two materials, so it arrives as a Group of two meshes.
  turret        the slewing top: slewing ring, platform, cab, tower head, jib, counter-jib,
                counterweights, winch, tie bars, sign board. One material (steel).
                Position (0, 19.65, 0): on the mast axis at the slewing ring. Yaw it with
                turret.rotation.y (local +Y). Children: trolley, glow_lamp, socket_banner.
  trolley       the carriage hanging under the jib's bottom chords, one material (dark): its
                cheeks run outside the chords and its wheels ride the chord tops. Origin = the
                bottom of its rope sheave (the top end of the hoist rope). Rest position
                (0, -0.03, -3) in turret space: slide trolley.position.z between -3 (mast end)
                and -16 (jib tip); the bottom chords are parallel, so it fits all along (checked
                every 0.5 m: the wheels clear the jib diagonals by 0.1 m). Child: hook.
  hook          the hook block (two star-gold bands on dark) and the hook (dark), one material
                (steel). Origin = the rope attach point on top of the block. Rest position
                (0, -1, 0) in trolley space: move hook.position.y between -1 (raised) and -14
                (lowered). The hoist rope is not modelled: draw it (one line, or two 0.3 m
                apart in x) from the trolley's origin to the hook's origin. Child: socket_hook.
  glow_lamp     the two warning lamps (tower-head top and jib tip), one mesh, one material
                (glow). Position (0, 4.9, 0) in turret space = the tower-head lamp's centre.
                Blink glow_lamp.material.emissiveIntensity (1 in the file, the k 0.8 is in the
                emissive colour; multiply it by 0..1).
  socket_hook   the bowl of the hook, (0, -2.53, -0.42) in hook space, oriented like the turret
                (local -Z along the jib, +Y up): hang the frame here.
  socket_banner 0.04 m in front of the centre of the sign board's +X face, (1.51, 1.4, -6.8) in
                turret space (the face is at x 1.47); its local -Z points out of the board
                (turret +X), +Y up. The board is 8.0 m (along the jib, z -2.8 to -10.8) x 2.4 m
                (y 0.2 to 2.6 in turret space) and double faced: for a crane on the other side
                of the road use the -X face, the point at x = 1.29 turned 180 degrees about Y.

Materials (3):
  steel  #ffffff, metallic 0.2, roughness 0.55, vertex colours: the two-stop gradient #b8b8b8
         (ground) to #ffffff (top); lattice bracing a shade darker than the chords; the jib
         tip's hazard bands dark #3e3e3e and star gold #ffd24a, the hook block's two light bands
         star gold (the tint multiplies them, so they stay gold: the accent of the crane);
         darker counterweights, slewing ring, winch, cab glazing and the hook's dark bands.
         Tinted by the game to the era rail colour (Canyon #f4e3d0).
  dark   #3a3632, roughness 0.6 (footing, anchors, trolley), vertex colours (darker at the
         ground).
  glow   base #7a5a14, emissive #ffd24a at k 0.8 (the warning lamps; written into
         emissiveFactor, no KHR_materials_emissive_strength).

Run: blender -b --factory-startup --python-exit-code 1 \\
       --python tools/blender/models/crane.py -- [out.gltf]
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

TOP = 24.5                 # gradient top (tower-head lamp)
FOOT_H = 0.7               # footing height
MH = 1.15                  # mast chord centre offset (x and y)
CHORD = 0.6                # mast chord section
MAST_Z0, MAST_Z1 = FOOT_H, 19.3
PANELS = 6                 # mast bracing panels
PIVOT_Z = 19.65            # turret pivot: top of the mast collar
PLAT_Z0, PLAT_Z1 = 19.95, 20.45
JIB_Y0, JIB_Y1 = 1.4, 18.0
JIB_BX, JIB_BZ = 0.8, 20.62           # bottom chords: x = -+JIB_BX, centre height
JIB_TOP0, JIB_TOP1 = 22.75, 21.62     # top chord height at the root and at the tip
JIB_PANELS = 8
JIB_CHORD = 0.42           # jib chord section
DIAG_X = 0.74              # jib diagonals leave the bottom chords here (inboard of the trolley wheels)
CJ_Y1 = -8.2               # counter-jib end
CJ_X = 1.0                 # counter-jib side beams at x = -+CJ_X
APEX_Z = 24.0              # tower head top
TROLLEY_Y = 3.0
TROLLEY_Z = 19.62          # trolley origin (sheave bottom)
HOOK_Z = TROLLEY_Z - 1.0   # hook origin (rope attach) at rest
LAMP_Z = APEX_Z + 0.55     # tower-head lamp centre
SIGN_X = 1.40              # sign board centre, outside the trolley's cheeks
SIGN_Y, SIGN_Z = 6.8, 21.05
SIGN_L, SIGN_H, SIGN_T = 8.0, 2.4, 0.14   # along the jib, tall, thick
GOLD = '#ffd24a'           # star gold accent: light hazard stripes on the jib tip, the hook block's bands


def grad(z):
    return U.mix('#b8b8b8', '#ffffff', z / TOP)


def top_z(y):
    """Height of the jib's top chord centre at y."""
    t = (y - JIB_Y0) / (JIB_Y1 - JIB_Y0)
    return JIB_TOP0 + (JIB_TOP1 - JIB_TOP0) * t


HAZARD = '#3e3e3e'         # dark bands (x the era tint) on the jib tip
STRIPE_Y, STRIPE_N = 15.6, 4


def bracing(z):
    """Secondary members a shade darker than the chords, so the lattice reads in depth."""
    return U.mix(grad(z), '#8a8a8a', 0.3)


def striped_chord(name, p0, p1, size, steel):
    """A jib chord from p0 (root) to p1 (tip): a chamfered square section lofted along its
    axis, the last stretch from STRIPE_Y cut into STRIPE_N bands, alternately dark and light
    (dark at the tip), painted per face so the bands stay crisp."""
    import bmesh
    from mathutils import Vector
    a, b = Vector(p0), Vector(p1)
    ax = (b - a).normalized()
    u = ax.cross(Vector((0, 0, 1))).normalized()
    v = u.cross(ax).normalized()
    t0 = (STRIPE_Y - a.y) / (b.y - a.y)
    stations = [0.0, t0] + [t0 + (1.0 - t0) * (k + 1) / STRIPE_N for k in range(STRIPE_N)]
    m = U.Mesh()
    rings = [m.ring([a + (b - a) * t + u * x + v * y for x, y in U.chamfer_square(size / 2, size * 0.22)])
             for t in stations]
    m.loft(rings)
    m.cap(rings[0])
    m.cap(rings[-1])
    bmesh.ops.recalc_face_normals(m.bm, faces=m.bm.faces[:])
    obj = m.object(name, steel)
    L.shade_smooth(obj, angle=50.0)

    def col(c, n, mm):
        t = (c - a).dot(ax) / (b - a).length
        if t <= t0:
            return grad(c.z)
        band = min(int((t - t0) / ((1.0 - t0) / STRIPE_N)), STRIPE_N - 1)
        return HAZARD if (STRIPE_N - 1 - band) % 2 == 0 else GOLD
    U.paint_faces(obj, col)
    return obj


def paint_all(obj, fn=None):
    U.paint(obj, (lambda p, n, m: grad(p.z)) if fn is None else fn)
    return obj


# ---------------------------------------------------------------------------
# base: footing and mast
# ---------------------------------------------------------------------------

def base_parts(steel, dark):
    parts = []
    foot = L.bevel_box('footing', (5.0, 5.0, FOOT_H), location=(0, 0, 0), bevel_width=0.12,
                       segments=1, material=dark, origin='bottom')
    parts.append(foot)
    for sx in (-1, 1):
        for sy in (-1, 1):
            a = L.bevel_box('anchor', (0.9, 0.9, 0.34), location=(sx * MH, sy * MH, FOOT_H),
                            bevel_width=0.05, segments=1, material=dark, origin='bottom')
            parts.append(a)
    for p in parts:
        paint_all(p, lambda p, n, m: U.mix('#9a9a9a', '#ffffff', p.z / 1.2))
    # mast chords
    for sx in (-1, 1):
        for sy in (-1, 1):
            c = L.bevel_box('chord', (CHORD, CHORD, MAST_Z1 - MAST_Z0), location=(sx * MH, sy * MH, MAST_Z0),
                            bevel_width=0.08, segments=1, material=steel, origin='bottom')
            parts.append(paint_all(c))
    # bracing: horizontals at every panel joint, one zigzag diagonal per face per panel
    m = U.Mesh()
    ph = (MAST_Z1 - MAST_Z0) / PANELS
    corners = [(MH, MH), (-MH, MH), (-MH, -MH), (MH, -MH)]
    for k in range(PANELS + 1):
        z = MAST_Z0 + 0.35 + k * (ph - 0.7 / PANELS)
        for i in range(4):
            a, b = corners[i], corners[(i + 1) % 4]
            m.beam((a[0], a[1], z), (b[0], b[1], z), 0.32, 0.32)
    for k in range(PANELS):
        z0 = MAST_Z0 + 0.35 + k * (ph - 0.7 / PANELS)
        z1 = z0 + (ph - 0.7 / PANELS)
        for i in range(4):
            a, b = corners[i], corners[(i + 1) % 4]
            if k % 2:
                a, b = b, a
            nrm = (a[0] + b[0], a[1] + b[1], 0.0)            # the face's outward direction
            m.beam((a[0], a[1], z0), (b[0], b[1], z1), 0.28, 0.28, up=nrm)
    brace = m.object('brace', steel)
    L.shade_flat(brace)
    parts.append(paint_all(brace, lambda p, n, mm: bracing(p.z)))
    collar = L.bevel_box('collar', (3.2, 3.2, 0.35), location=(0, 0, MAST_Z1), bevel_width=0.08,
                         segments=1, material=steel, origin='bottom')
    parts.append(paint_all(collar))
    return parts


# ---------------------------------------------------------------------------
# turret
# ---------------------------------------------------------------------------

def turret_parts(steel):
    parts = []
    ring = L.cylinder('slew', radius=1.3, depth=PLAT_Z0 - PIVOT_Z, segments=16,
                      location=(0, 0, PIVOT_Z), material=steel)
    parts.append(paint_all(ring, lambda p, n, m: '#9c9c9c'))
    plat = L.bevel_box('platform', (3.2, 3.2, PLAT_Z1 - PLAT_Z0), location=(0, 0, PLAT_Z0),
                       bevel_width=0.08, segments=1, material=steel, origin='bottom')
    parts.append(paint_all(plat))

    # --- jib: triangular truss, two bottom chords and a tapering top chord, hazard-striped tip
    jl = JIB_Y1 - JIB_Y0
    for sx in (-1, 1):
        parts.append(striped_chord('jib_chord', (sx * JIB_BX, JIB_Y0, JIB_BZ), (sx * JIB_BX, JIB_Y1, JIB_BZ),
                                   JIB_CHORD, steel))
    parts.append(striped_chord('jib_top', (0.0, JIB_Y0, JIB_TOP0), (0.0, JIB_Y1, JIB_TOP1), JIB_CHORD, steel))
    m = U.Mesh()
    pl = jl / JIB_PANELS
    for k in range(JIB_PANELS):
        y0, y1 = JIB_Y0 + k * pl, JIB_Y0 + (k + 1) * pl
        for sx in (-1, 1):
            lo0, hi1 = (sx * DIAG_X, y0, JIB_BZ), (0.0, y1, top_z(y1))
            if k % 2:
                lo0, hi1 = (sx * DIAG_X, y1, JIB_BZ), (0.0, y0, top_z(y0))
            m.beam(lo0, hi1, 0.24, 0.24, up=(sx, 0.0, 0.0))     # flat to the truss face
    for k in range(JIB_PANELS + 1):
        y = JIB_Y0 + k * pl
        m.beam((-JIB_BX, y, JIB_BZ), (JIB_BX, y, JIB_BZ), 0.24, 0.24)
        if k in (0, JIB_PANELS):                         # end frames: verticals to the top chord
            for sx in (-1, 1):
                m.beam((sx * JIB_BX, y, JIB_BZ), (0.0, y, top_z(y)), 0.24, 0.24, up=(sx, 0, 0.6))

    # --- counter-jib: two side beams, cross members, a deck
    for k in range(5):
        y = -1.2 - k * (CJ_Y1 + 1.6) / -4.0
        m.beam((-CJ_X, y, 20.62), (CJ_X, y, 20.62), 0.24, 0.24)
    for sx in (-1, 1):                                   # walkway railings: chunky posts and rail
        for y in (-1.7, -3.6, -5.5):
            m.beam((sx * CJ_X, y, 20.9), (sx * CJ_X, y, 22.0), 0.22, 0.22)
        m.beam((sx * CJ_X, -1.58, 21.9), (sx * CJ_X, -5.62, 21.9), 0.24, 0.24)
    truss = m.object('jib_truss', steel)
    L.shade_flat(truss)
    U.paint_faces(truss, lambda c, n, mm: HAZARD if c.y > JIB_Y1 - 0.2 else bracing(c.z))
    parts.append(truss)
    for sx in (-1, 1):
        b = L.bevel_box('cj_beam', (0.36, -CJ_Y1 - 1.2, 0.62), location=(sx * CJ_X, (CJ_Y1 - 1.2) / 2, 20.62),
                        bevel_width=0.08, segments=1, material=steel)
        parts.append(paint_all(b))
    deck = L.bevel_box('cj_deck', (2.0, -CJ_Y1 - 1.6, 0.08), location=(0, (CJ_Y1 - 1.2) / 2, 20.9),
                       bevel_width=0.02, segments=1, material=steel)
    parts.append(paint_all(deck, lambda p, n, m: '#cfcfcf'))
    for i in range(4):
        cw = L.bevel_box('counterweight', (2.7, 0.6, 2.6), location=(0, CJ_Y1 + 0.34 + 0.64 * i, 19.95),
                         bevel_width=0.08, segments=1, material=steel, origin='center')
        parts.append(paint_all(cw, lambda p, n, m: U.mix('#585858', '#7c7c7c', (p.z + 1.3) / 2.6)))
    winch = L.cylinder('winch', radius=0.48, depth=1.3, segments=12, location=(0, -3.6, 21.35),
                       rotation=(0, 90, 0), material=steel, origin='center')
    parts.append(paint_all(winch, lambda p, n, m: '#8c8c8c'))

    # --- tower head: four legs leaning in, braces, a cap with the lamp seat
    m = U.Mesh()
    legs = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            p0, p1 = (sx * 1.2, sy * 1.2, PLAT_Z1), (sx * 0.24, sy * 0.24, APEX_Z)
            m.beam(p0, p1, 0.36, 0.36, up=(sx, sy, 0.0))
            legs.append((p0, p1))

    def leg_at(i, t):
        (a, b) = legs[i]
        return tuple(a[j] + (b[j] - a[j]) * t for j in range(3))
    order = [0, 1, 3, 2]                                # (-,-), (-,+), (+,+), (+,-) around
    for t in (0.42,):
        for i in range(4):
            a, b = leg_at(order[i], t), leg_at(order[(i + 1) % 4], t)
            m.beam(a, b, 0.24, 0.24)
    for i in range(4):
        a, b = leg_at(order[i], 0.0), leg_at(order[(i + 1) % 4], 0.42)
        m.beam(a, b, 0.24, 0.24)
    # tie bars: tower head to the jib (two, to each side of the top chord) and to the
    # counter-jib end beams
    for sx in (-1, 1):
        m.beam((sx * 0.2, 0.25, APEX_Z - 0.05), (sx * 0.2, 11.5, top_z(11.5) + 0.16), 0.24, 0.24, up=(1, 0, 0))
        m.beam((sx * 0.2, -0.25, APEX_Z - 0.05), (sx * CJ_X, CJ_Y1 + 0.7, 20.9), 0.24, 0.24, up=(1, 0, 0))
    head = m.object('tower_head', steel)
    L.shade_flat(head)
    parts.append(paint_all(head))
    cap = L.bevel_box('head_cap', (0.85, 0.85, 0.3), location=(0, 0, APEX_Z - 0.05), bevel_width=0.06,
                      segments=1, material=steel, origin='bottom')
    parts.append(paint_all(cap))
    for (x, y, z) in ((0.0, 0.0, APEX_Z + 0.25), (0.0, JIB_Y1, top_z(JIB_Y1) + 0.2)):
        seat = L.cylinder('lamp_seat', radius=0.2, depth=0.12, segments=10, location=(x, y, z),
                          material=steel)
        parts.append(paint_all(seat, lambda p, n, m: '#a0a0a0'))

    # --- operator cab on the right of the jib root, glazed front and side
    cab = L.bevel_box('cab', (1.7, 2.0, 2.1), location=(2.3, 0.95, 19.3), bevel_width=0.14,
                      segments=2, material=steel, origin='bottom')
    parts.append(paint_all(cab))
    for size, loc in (((1.46, 0.06, 1.25), (2.3, 1.96, 20.55)), ((0.06, 1.72, 1.25), (3.16, 0.95, 20.55))):
        w = L.bevel_box('window', size, location=loc, bevel_width=0.025, segments=1, material=steel)
        parts.append(paint_all(w, lambda p, n, m: '#3c3c3c'))

    # --- sign board on the jib's right side (double faced)
    sign = L.bevel_box('sign', (SIGN_T, SIGN_L, SIGN_H), location=(SIGN_X, SIGN_Y, SIGN_Z), bevel_width=0.05,
                       segments=1, material=steel)
    parts.append(paint_all(sign, lambda p, n, m: '#ffffff' if abs(n.x) > 0.9 else '#8f8f8f'))
    m = U.Mesh()
    top = SIGN_Z + SIGN_H / 2
    for y in (SIGN_Y - 3.4, SIGN_Y, SIGN_Y + 3.4):   # hangers from the top chord (over the trolley's cheeks)
        m.beam((0.12, y, top_z(y)), (SIGN_X, y, top - 0.1), 0.22, 0.22)
        m.beam((0.35, y, top_z(y) - 0.45), (SIGN_X, y, top - 0.75), 0.22, 0.22)
    brackets = m.object('sign_brackets', steel)
    L.shade_flat(brackets)
    parts.append(paint_all(brackets, lambda p, n, m: '#a8a8a8'))
    return parts


def trolley_part(dark):
    """Carriage hanging under the jib's bottom chords: cheeks outside the chords, wheels on
    them, the rope sheave underneath (its bottom is the trolley origin)."""
    y, z = TROLLEY_Y, TROLLEY_Z
    chord_bottom = JIB_BZ - JIB_CHORD / 2
    chord_top = JIB_BZ + JIB_CHORD / 2
    parts = [L.bevel_box('carriage', (2.2, 1.5, 0.5), location=(0, y, chord_bottom - 0.52), bevel_width=0.07,
                         segments=1, material=dark, origin='bottom')]
    for sx in (-1, 1):
        parts.append(L.bevel_box('cheek', (0.12, 1.3, 1.0), location=(sx * 1.10, y, JIB_BZ - 0.02),
                                 bevel_width=0.035, segments=1, material=dark))
        for sy in (-1, 1):
            parts.append(L.cylinder('wheel', radius=0.18, depth=0.2, segments=8,
                                    location=(sx * 0.97, y + sy * 0.42, chord_top + 0.18),
                                    rotation=(0, 90, 0), material=dark, origin='center'))
    parts.append(L.cylinder('sheave', radius=0.26, depth=0.6, segments=12, location=(0, y, z + 0.26),
                            rotation=(0, 90, 0), material=dark, origin='center'))
    for p in parts:
        paint_all(p, lambda p, n, m: '#ffffff')
    return L.join(parts, 'trolley')


def hook_part(steel):
    """Hook block (banded light and dark) with a forged hook under it. Returns the object and
    the hook's bowl point (where the frame hangs)."""
    y, z = TROLLEY_Y, HOOK_Z
    hw, hd, hh = 0.58, 0.38, 1.45            # block half width, half depth, height
    m = U.Mesh()
    rings = []
    bands = [(0.72, z - hh), (1.0, z - hh + 0.16), (1.0, z - hh * 0.62), (1.0, z - hh * 0.6),
             (1.0, z - hh * 0.36), (1.0, z - hh * 0.34), (1.0, z - 0.16), (0.72, z)]   # bottom to top
    for k, zz in bands:
        rings.append(m.ring([(x, y + yy, zz) for (x, yy) in U.rrect(hw * k, hd * k, 0.12, seg=2)]))
    m.loft(rings)
    m.cap(rings[0], flip=True)
    m.cap(rings[-1])
    block = m.object('hook_block', steel)
    L.shade_smooth(block, angle=62.0)
    paint_all(block, lambda p, n, mm: GOLD if (z - hh * 0.35 > p.z > z - hh * 0.61) or p.z > z - 0.17
              else '#454545')
    zb = z - hh
    shank = L.cylinder('shank', radius=0.14, depth=0.42, segments=8, location=(0, y, zb - 0.36),
                       material=steel)
    hk = L.curve_to_mesh('hook', [(0, y, zb - 0.34), (0, y, zb - 0.75), (0, y + 0.16, zb - 1.16),
                                  (0, y + 0.55, zb - 1.26), (0, y + 0.8, zb - 0.98), (0, y + 0.75, zb - 0.66)],
                         radius=0.17, radii=[1.0, 1.0, 1.0, 0.95, 0.75, 0.45], resolution=2,
                         bevel_resolution=1, material=steel)
    for p in (shank, hk):
        paint_all(p, lambda p, n, mm: '#454545')
    obj = L.join([block, shank, hk], 'hook')
    return obj, (0.0, y + 0.42, zb - 1.08)


def lamps(glow):
    out = []
    for (x, y, z) in ((0.0, 0.0, LAMP_Z), (0.0, JIB_Y1, top_z(JIB_Y1) + 0.5)):
        out.append(L.lathe('lamp', [(0.0, z - 0.2), (0.2, z - 0.18), (0.22, z), (0.14, z + 0.16), (0.0, z + 0.2)],
                           segments=10, location=(x, y, 0.0), material=glow, smooth=True, angle=60.0))
    return L.join(out, 'lamps')


def build():
    L.reset_scene(seed=17)
    steel = L.pbr_material('steel', '#ffffff', metallic=0.2, roughness=0.55, vertex_colors=True)
    dark = L.pbr_material('dark', '#3a3632', metallic=0.0, roughness=0.6, vertex_colors=True)
    glow = L.pbr_material('glow', '#7a5a14', metallic=0.0, roughness=0.5,
                          emissive='#ffd24a', emissive_strength=0.8)

    base = L.join(base_parts(steel, dark), 'base')

    turret = L.join(turret_parts(steel), 'turret')
    L.part(turret, 'turret', pivot=(0.0, 0.0, PIVOT_Z))

    trolley = trolley_part(dark)
    L.part(trolley, 'trolley', pivot=(0.0, TROLLEY_Y, TROLLEY_Z))
    L.parent(trolley, turret)

    hook, bowl = hook_part(steel)
    L.part(hook, 'hook', pivot=(0.0, TROLLEY_Y, HOOK_Z))
    L.parent(hook, trolley)

    lamp = lamps(glow)
    L.part(lamp, 'glow_lamp', pivot=(0.0, 0.0, LAMP_Z))
    L.parent(lamp, turret)

    L.socket('socket_hook', bowl, direction=(0, 1, 0), parent=hook)
    L.socket('socket_banner', (SIGN_X + SIGN_T / 2 + 0.04, SIGN_Y, SIGN_Z), direction=(1, 0, 0), parent=turret)

    L.triangulate()
    L.apply_all_transforms()
    return base


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('crane'), budget='hero')
