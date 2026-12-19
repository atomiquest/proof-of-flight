"""glider: the player, a paper glider folded from a page and nosed with a blinking text cursor.

Kind: hero (ASSETS.md range 3,500-5,000 tris). 3,968 triangles, 8 draw calls, 4 materials.
Size 2.60 (span, X) x 0.555 (height, Y) x 2.10 (length, Z) m, glTF/Three.js axes.
Origin: centre of mass (area-weighted centroid of the paper, trim and accent shells, snapped
to 0.01 mm), so the game can bank (rotation.z) and pitch (rotation.x) the root about it.
Front: the cursor nose points -Z in the game (+Y in Blender). Extent: x +-1.302, y -0.269
(keel) to +0.287 (winglet tips), z -1.141 (cursor front) to +0.958 (elevator tips).

Look: one folded page. A cambered delta sheet with upturned winglets, two stacked nose-fold
layers forming a chevron, a keel under the centre line with a dark fold spine, a rolled paper
engine tube hung low under the tail on the keel, a dark hinge spar along the whole trailing
edge, and a dark 'terminal' nose cap that the cursor blinks on. Behind the spar the three
control surfaces are cut from the same page: 0.04 m slits between them, each tapering from
0.036 m at the hinge to 0.014 m at its trailing edge, the ailerons' outer edges cut back at
the winglet's trailing-edge sweep.

Nodes (Three.js names; positions relative to the root; rotations in Three.js local axes):
  body            static, 2 materials (paper + trim) -> arrives as a Group (body_1, body_2):
                  wing sheet, nose folds, keel, engine tube, nose cap, spar, crease, spine.
  accent          static, one material 'accent': the leading-edge band on both wings that
                  sweeps into the whole upturned winglets. Tint this material to the gun colour.
  flap_l, flap_r  ailerons, one material (paper). Pivot on the hinge spar axis at
                  (-+0.77, -0.017, 0.558); rotate about local X, +-25 deg. Positive rotation.x
                  drops the trailing edge, so a right bank is flap_r.rotation.x = -a,
                  flap_l.rotation.x = +a. Their front edges stay inside the spar at any angle.
  tail            swallowtail elevator, one material (paper). Pivot on the same hinge axis at
                  (0, -0.017, 0.558); rotate about local X, +-20 deg (negative = trailing
                  edge up = pitch up; +20 = the full dive).
  glow_cursor     0.10 x 0.22 x 0.06 m block at the nose tip, one material 'glow'; origin at
                  its centre (0, 0.033, -1.111). Blinks at 1.6 Hz.
  thruster        a short blunt teardrop glow puff (0.20 m long, 0.05 m radius), one material
                  'glow'; origin at the nozzle (0, -0.152, 0.489), the puff extends toward +Z
                  (back): scale it 1 to 1.8 with boost (uniform, or longer in z). It clears the
                  elevator at every tail angle from 0 to +20 deg up to a uniform x1.8 (1.3 cm at
                  worst; 2.7 cm with the game's xy 1.24 / z 1.8 boost scale).
  socket_trail_l, socket_trail_r   winglet tips (-+1.284, 0.280, 0.614); local -Z points back.
  socket_muzzle   0.09 m ahead of the cursor (0, 0.033, -1.201); local -Z points forward.
  socket_badge    0.40 m above the origin (0, 0.40, 0), for the compact counter label;
                  local -Z points back toward the chase camera.

Materials (4):
  paper   '#f5f3ee', metal 0, rough 0.55, vertex colours (COLOR_0) from '#e2ddd2' on the
          underside to '#ffffff' on top (by face direction and height).
  trim    '#3a3632', metal 0.2, rough 0.45 (spar, crease, keel spine, nose cap, nozzle ring).
          It shares body's COLOR_0, painted white, so it keeps its colour.
  accent  '#ffffff', metal 0, rough 0.4, no vertex colours: the game sets it to the gun colour.
  glow    '#fff6d8', emissive '#fff6d8' at strength 0.9; that is under 1, so it is folded into
          the emissive colour and arrives as emissiveIntensity 1 (read the start value from the
          loaded material).

Notes for the WORLD owner:
  * glow_cursor and thruster share the 'glow' material: blink the cursor with .visible (or
    clone its material) so the thruster does not blink with it.
  * The ghost clone (opacity 0.35) shows the overlapping layers (accent over the wing edge,
    nose folds, keel inside the sheet) as slightly denser areas; a depth-only pre-pass of
    the ghost (colorWrite false) before the translucent pass hides them if that matters.
  * The hinge axes of the three flaps lie on the spar, so any deflection stays attached.

Run: blender -b --factory-startup --python-exit-code 1 \\
       --python tools/blender/models/glider.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m1_util as U  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

# ---- planform and section (Blender axes: +Y front, +Z up; metres; before the CoM shift)
T = 0.036                # paper thickness (a stiff, cardstock-like page)
EPS = 0.004              # clearance of the tape/cap layers over the paper
Y_NOSE = 1.04            # paper apex
SWEEP = 0.94             # the leading edge recedes 0.94 m per metre of half-span (43 deg)
Y_TE = -0.60             # wing trailing edge = front of the hinge spar
S1 = 1.136               # flat half-span before the winglet bend
RB = 0.07                # bend radius of the winglet fold
PHI = math.radians(72)   # winglet angle above horizontal
LW = 0.262               # straight winglet length
S_TOT = S1 + RB * PHI + LW
TE_SWEEP = 0.30          # the winglet's trailing edge sweeps back this much per metre
CAMBER = 0.035           # chordwise arch as a fraction of the local chord
SPAR_R = 0.024
HINGE_Y = Y_TE - 0.019   # hinge axis of the flaps (spar centre line), z = 0
FLAP_Y = HINGE_Y - 0.012  # front edge of the flaps: its corners stay inside the spar at any angle
FLAP_T0, FLAP_T1 = 0.036, 0.014   # control-surface thickness at the hinge and at the trailing edge
FLAP_X0, FLAP_X1 = 0.38, 1.10     # aileron inner and outer edge at the hinge (elevator half-span 0.34)
TAIL_X = 0.34

PAPER_LO, PAPER_HI = '#e2ddd2', '#ffffff'


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def section(s):
    """Spanwise fold of the developed sheet: arc length s from the centre line ->
    (x, z, phi) with phi the local slope (winglet bend)."""
    a, sg = abs(s), (1.0 if s >= 0 else -1.0)
    if a <= S1:
        x, z, ph = a, 0.0, 0.0
    elif a <= S1 + RB * PHI:
        th = (a - S1) / RB
        x, z, ph = S1 + RB * math.sin(th), RB * (1.0 - math.cos(th)), th
    else:
        d = a - S1 - RB * PHI
        x = S1 + RB * math.sin(PHI) + d * math.cos(PHI)
        z = RB * (1.0 - math.cos(PHI)) + d * math.sin(PHI)
        ph = PHI
    return sg * x, z, sg * ph


def normal(s):
    _, _, ph = section(s)
    return Vector((-math.sin(ph), 0.0, math.cos(ph)))


def y_le(s):
    return Y_NOSE - SWEEP * abs(s)


def y_te(s):
    a = abs(s)
    return Y_TE - TE_SWEEP * max(0.0, a - S1)


def camber(s, y):
    lo, hi = y_te(s), y_le(s)
    v = (y - lo) / (hi - lo)
    fade = 1.0 - smoothstep(S1 - 0.5, S1 - 0.15, abs(s))
    return CAMBER * (hi - lo) * math.sin(math.pi * v) * fade


def surf(s, y, off=0.0):
    """Mid-surface point of the sheet at (s, y), pushed `off` along the sheet normal."""
    x, z, _ = section(s)
    n = normal(s)
    return Vector((x, y, z)) + n * (camber(s, y) + off)


def grid(s_vals, y_lo, y_hi, nv, off=0.0):
    """Sheet grid over the developed planform: for each s, nv points from y_lo(s) to y_hi(s)."""
    pts, nrm = [], []
    for s in s_vals:
        lo, hi = y_lo(s), y_hi(s)
        pts.append([surf(s, lo + (hi - lo) * j / (nv - 1), off) for j in range(nv)])
        nrm.append([normal(s)] * nv)
    return pts, nrm


def lin(a, b, n):
    return [a + (b - a) * i / n for i in range(n + 1)]


def paper_color(p, n):
    t = 0.5 + 0.5 * n.z + 0.18 * p.z / 0.27
    return U.mix(PAPER_LO, PAPER_HI, t)


def rounded(obj, width, segments=2, angle=40.0, smooth=None):
    """Bevel (rounded with 2 segments, a crisp chamfer with 1) plus weighted normals; the
    smoothing angle sits in the widest gap of the bevelled mesh's edge angles."""
    L.bevel(obj, width=width, segments=segments, angle=angle)
    if smooth is None:
        smooth = (55.0, 80.0) if segments > 1 else (12.0, 40.0)
    U.smooth_gap(obj, *smooth)
    return obj


def bend_steps(k0, k1, n):
    """s values inside the winglet bend, fraction k0..k1 of the bend, n steps."""
    return [S1 + RB * PHI * (k0 + (k1 - k0) * i / n) for i in range(n + 1)]


def build():
    L.reset_scene(seed=1)
    paper = L.pbr_material('paper', '#f5f3ee', metallic=0.0, roughness=0.55, vertex_colors=True)
    trim = L.pbr_material('trim', '#3a3632', metallic=0.2, roughness=0.45)
    accent = L.pbr_material('accent', '#ffffff', metallic=0.0, roughness=0.4)
    glow = L.pbr_material('glow', '#fff6d8', roughness=0.5, emissive='#fff6d8', emissive_strength=0.9)
    cos_sweep = math.cos(math.atan(SWEEP))
    e_y = EPS / cos_sweep                       # EPS measured square to the leading edge
    W_BAND = 0.16 / cos_sweep                   # accent band width, square to the leading edge

    # ---- the page: both wings in one sheet, ending just inside the coloured winglet
    s_vals = lin(0.0, S1, 8) + [S1 + 0.035]
    pts, nrm = grid(s_vals, y_te, y_le, 9)
    wing = U.sheet('wing', pts, nrm, T, paper, open_sides=('u0',))
    L.mirror(wing, 'X', about=(0, 0, 0))
    rounded(wing, 0.012)
    U.paint(wing, paper_color)

    # ---- accent (tinted by the game): a band wrapped over each leading edge that sweeps
    #      into the whole upturned winglet
    sw0 = S1 - 0.16                             # the band starts to widen here

    def acc_lo(s):
        a = abs(s)
        band = y_le(s) - W_BAND
        if a <= sw0:
            return band
        k = smoothstep(sw0, S1, a)
        return band + (y_te(s) - e_y - band) * k
    s_acc = (lin(0.15, sw0, 4) + lin(sw0, S1, 2)[1:] + bend_steps(0, 1, 4)[1:]
             + lin(S1 + RB * PHI, S_TOT + EPS, 2)[1:])
    pts, nrm = grid(s_acc, acc_lo, lambda s: y_le(s) + e_y, 3)
    acc = U.sheet('accent', pts, nrm, T + 2 * EPS, accent)
    L.mirror(acc, 'X', about=(0, 0, 0))
    rounded(acc, 0.013)

    # ---- nose folds: two stacked paper layers forming a chevron behind the nose
    s_fold, y_fold = 0.50, 0.10                 # the fold edge runs from the leading edge at s_fold to (0, y_fold)

    def fold_lo(s):
        return y_fold + (y_le(s_fold) - W_BAND - y_fold) * abs(s) / s_fold
    s_f = lin(0.018, s_fold - 0.06, 3)
    pts, nrm = grid(s_f, fold_lo, lambda s: y_le(s) - W_BAND - 0.012, 3, off=0.92 * T)
    folds = U.sheet('folds', pts, nrm, T, paper)
    L.mirror(folds, 'X', about=(0, 0, 0))
    rounded(folds, 0.008, segments=1)
    U.paint(folds, paper_color)

    # ---- nose cap: the dark 'terminal' the cursor blinks on (an arrowhead over the apex)
    s_cap = lin(0.0, 0.115, 3)
    pts, nrm = grid(s_cap, lambda s: Y_NOSE - 0.18 + 0.25 * abs(s), lambda s: y_le(s) + 2 * e_y, 4, off=0.45 * T)
    cap = U.sheet('nose_cap', pts, nrm, 1.9 * T + 2 * EPS, trim, open_sides=('u0',))
    L.mirror(cap, 'X', about=(0, 0, 0))
    rounded(cap, 0.010, segments=1)

    # ---- keel: the folded body under the centre line
    stations = [(Y_NOSE - 0.06, 0.02, 0.02), (0.80, 0.10, 0.06), (0.55, 0.19, 0.09), (0.30, 0.255, 0.10),
                (0.05, 0.285, 0.10), (-0.20, 0.285, 0.10), (-0.38, 0.25, 0.10), (-0.50, 0.17, 0.09)]
    secs = []
    for y, d, w in stations:
        zt = camber(0.0, y)
        secs.append([(w / 2, y, zt), (w * 0.36, y, zt - d * 0.55), (0.012, y, zt - d), (-0.012, y, zt - d),
                     (-w * 0.36, y, zt - d * 0.55), (-w / 2, y, zt)])
    keel = U.loft('keel', secs, paper)
    rounded(keel, 0.012, angle=35.0)
    U.paint(keel, paper_color)

    # ---- engine: a rolled paper tube hung under the trailing edge on the keel, dark nozzle ring
    #      at the back; low enough that the elevator clears the boosted thruster in a full dive
    tube_front, tube_z = -0.18, -0.135
    tube = L.lathe('tube', [(0.0, 0.0), (0.035, 0.015), (0.056, 0.06), (0.062, 0.12), (0.062, 0.36),
                            (0.068, 0.385), (0.066, 0.40), (0.048, 0.40), (0.044, 0.37), (0.0, 0.37)],
                   segments=16, material=paper, smooth=True, angle=50.0)
    L.assign_faces(tube, trim, lambda c, n: c.z > 0.355)
    U.transform_mesh(tube, Matrix.Translation((0, tube_front, tube_z)) @ Matrix.Rotation(math.radians(90), 4, 'X'))
    U.paint(tube, lambda p, n: paper_color(p, n) if p.y > tube_front - 0.35 else '#ffffff')
    nozzle = Vector((0.0, tube_front - 0.37, tube_z))

    # ---- hinge spar along the trailing edge, centre crease and keel spine (fold lines)
    spar = L.cylinder('spar', radius=SPAR_R, depth=2 * 1.12, segments=10, location=(0, HINGE_Y, 0),
                      rotation=(0, 90, 0), material=trim, bevel_width=0.007, origin='center')
    crease = L.curve_to_mesh('crease', [(0.0, y, camber(0.0, y) + T / 2 - 0.004)
                                        for y in lin(Y_NOSE - 0.17, Y_TE - 0.01, 12)],
                             radius=0.011, resolution=1, bevel_resolution=1, kind='POLY', material=trim)
    spine = L.curve_to_mesh('spine', [(0.0, y, camber(0.0, y) - d + 0.006) for y, d, _ in stations],
                            radius=0.014, resolution=1, bevel_resolution=1, kind='POLY', material=trim)
    for o in (cap, spar, crease, spine):
        U.paint(o, '#ffffff')

    # ---- control surfaces behind the spar: ailerons and the swallowtail elevator, cut from the
    #      same page: thin slits between them, each tapering from the hinge to a thin trailing edge;
    #      the aileron's outer edge is cut back at the winglet's trailing-edge sweep
    yh = FLAP_Y

    def chord(x):                               # aileron chord along its straight trailing edge
        return 0.25 - (0.25 - 0.21) * (x - 0.44) / (1.10 - 0.44)
    c_out = chord(FLAP_X1) / (1.0 - TE_SWEEP * (0.25 - 0.21) / (1.10 - 0.44))
    x_out = FLAP_X1 - TE_SWEEP * c_out          # outer trailing corner, on the raked outer edge
    ail = [(FLAP_X0, yh), (FLAP_X1, yh), (x_out, yh - chord(x_out)), (FLAP_X0, yh - chord(FLAP_X0))]
    flap_r = U.tapered_plate('flap_r', ail, yh, FLAP_T0, FLAP_T1, paper)
    flap_l = U.tapered_plate('flap_l', [(-x, y) for x, y in ail], yh, FLAP_T0, FLAP_T1, paper)
    tail = U.tapered_plate('tail', [(-TAIL_X, yh), (TAIL_X, yh), (TAIL_X, yh - 0.39), (0.0, yh - 0.20),
                                    (-TAIL_X, yh - 0.39)], yh, FLAP_T0, FLAP_T1, paper)
    for o in (flap_r, flap_l, tail):
        rounded(o, 0.005)
        U.paint(o, paper_color)

    # ---- cursor and thruster glows
    cursor = L.bevel_box('glow_cursor', (0.10, 0.06, 0.22), location=(0.0, Y_NOSE + 0.01, 0.05),
                         bevel_width=0.012, segments=2, material=glow)
    # a short blunt teardrop puff (boost swells it), not a stinger; it swells right behind the
    # nozzle and tapers early, so even a uniform x1.8 clears the elevator at +20 deg
    thruster = L.lathe('thruster', [(0.0, -0.01), (0.042, 0.0), (0.050, 0.035), (0.042, 0.09), (0.024, 0.15),
                                    (0.0, 0.20)], segments=12, material=glow, smooth=True, angle=60.0)
    thruster.matrix_world = Matrix.Translation(nozzle) @ Matrix.Rotation(math.radians(90), 4, 'X')

    # ---- centre of mass: area-weighted centroid of everything but the glows -> origin
    solids = [wing, acc, folds, cap, keel, tube, spar, crease, spine, flap_r, flap_l, tail]
    c = U.area_centroid(solids)
    com = Vector((0.0, round(c.y, 5), round(c.z, 5)))      # x is 0 by symmetry; no float noise
    L.log('centre of mass before shift: (%.5f, %.5f, %.5f)' % tuple(com))
    for o in solids + [cursor, thruster]:
        o.location = o.location - com
    U.sync()

    def at(x, y, z):
        return Vector((x, y, z)) - com

    L.join([wing, folds, keel, tube, cap, spar, crease, spine], 'body')
    L.part(flap_l, 'flap_l', pivot=at(-0.77, HINGE_Y, 0.0))
    L.part(flap_r, 'flap_r', pivot=at(0.77, HINGE_Y, 0.0))
    L.part(tail, 'tail', pivot=at(0.0, HINGE_Y, 0.0))
    L.part(cursor, 'glow_cursor')
    L.part(thruster, 'thruster')

    # sockets: winglet tips (trail), nose (muzzle), above the centre of mass (badge label)
    tip = surf(S_TOT, y_te(S_TOT) + 0.03)
    L.socket('socket_trail_r', at(tip.x, tip.y, tip.z), direction=(0, -1, 0))
    L.socket('socket_trail_l', at(-tip.x, tip.y, tip.z), direction=(0, -1, 0))
    L.socket('socket_muzzle', at(0.0, Y_NOSE + 0.10, 0.05), direction=(0, 1, 0))
    L.socket('socket_badge', (0.0, 0.0, 0.40), direction=(0, -1, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('glider'), budget='hero')
