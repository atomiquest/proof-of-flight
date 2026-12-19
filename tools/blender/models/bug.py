"""bug: the enemy, a googly-eyed beetle built for squash and stretch.

Kind: prop (ASSETS.md range 900-1,500 tris). 1,480 triangles, 6 draw calls, 4 materials.
Size 0.98 (width, X) x 0.80 (height, Y) x 1.21 (length, Z) m, glTF/Three.js axes.
Origin: centre of mass (area-weighted centroid of shell, chin-and-belly, wing cases and eyes,
snapped to 0.01 mm so float noise can never move it), so per-instance squash and stretch
(y 0.6 to 1.3, x and z at 1/sqrt(y)) and the pop squash (y 0.4) happen about the middle of the
body. Front: the eyes look -Z in the game (+Y in Blender). Extent: x +-0.492, y -0.434 (feet)
to +0.370 (eye tops), z -0.652 (pupil fronts) to +0.556 (wing-case tails).

Look: a chubby round beetle, friendly and readable at 60 m: two big domed wing cases (thick on
the spine, thinning to their front edge and outer rim) over an egg-shaped shell dome, one
smooth dark crimson chin-and-belly form under the eyes, 0.36 m googly eyes perched on the
front top with floating dark pupils, two antennae with round shell-coloured tips splayed
beside the eyes (they still read from the front), and six stubby legs tucked underneath.
Its rounds match the house level: 20-sided eyeballs, 16-sided pupils and chin, 10-sided
antenna balls.

Nodes (Three.js names; positions relative to their parent; rotations in Three.js local axes):
  body      static, 2 materials (shell + belly) -> arrives as a Group of 2 meshes: shell dome
            (pronotum collar and the back under the cases), antenna tips (shell); chin and
            belly, legs and antenna stalks (belly).
  wing_l, wing_r   the wing-case halves, one material each ('shell'). Pivot on the spine
            hinge at (0, 0.269, 0.224); flap about local Z. Rest pose = closed. Open is
            wing_r.rotation.z = +a and wing_l.rotation.z = -a, a from 0 up to 35 deg; drive
            a = 35 deg * |sin(2 pi 8 t)| (8 Hz) when flying. Never negative: the opposite sign
            sinks the cases into the dome.
  eyes      both eyeballs, one material ('eye'), static; origin between the eye centres at
            (0, 0.193, -0.428), so the pop can fling them off with a spin (the pupils go
            with them).
  pupils    both pupils as one mesh, one material ('pupil'), 0.02 m in front of the eye
            surfaces; a CHILD of eyes, origin on the pupils' back plane at (0, 0, -0.200)
            relative to eyes ((0, 0.193, -0.628) from the root at rest). Look at the player by
            moving the node within +-0.06 m in its local X and Y (rest = centred); a pose on
            eyes carries the pupils along (PF.assets composes root x eyes x pose x pupils x
            pose), so the pop needs no separate pupil pose.
  socket_tether  behind the tail at (0, -0.127, 0.567); local -Z points back (exploit tether).

Materials (4), all metalness 0 (the game converts the bug to Lambert):
  shell  '#ffffff', rough 0.35, vertex colours (COLOR_0) as a vertical gradient from
         '#b8b8b8' at the lowest shell point to '#ffffff' at the top of the wing cases.
         Tint per instance: '#ff3b5c' default, '#c2183a' exploit, '#d0304e' armoured. It is
         used by body (one primitive) and both wing cases: tint all three.
  belly  '#9b2236', rough 0.6 (shares body's COLOR_0, painted white, so it keeps its colour).
  eye    '#fbf7ee', rough 0.25.
  pupil  '#1d1a18', rough 0.3.

Notes for the WORLD/PLAY owner:
  * PF.assets.instanced('bug', 96): body x2, wing_l, wing_r, eyes, pupils = 6 InstancedMeshes,
    6 draw calls for all bugs. Wing flap and pupil look go through setNodeAt(); the pose is
    relative to the rest pose above.
  * Armoured bugs: scale the root 1.25. EvilMatcher: scale 2.4; procgen adds its plates.
  * Deterministic: no bmesh UV spheres (their vertices vary from run to run); the round forms
    are lathes, ring forms and tubes, and the centre of mass is snapped, so the same script
    and Blender give a byte-identical .gltf.

Run: blender -b --factory-startup --python-exit-code 1 \\
       --python tools/blender/models/bug.py -- [out.gltf]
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

# design coordinates: Blender axes, front +Y, z = 0 at the feet (shifted to the centre of mass)
DOME_C = Vector((0.0, -0.08, 0.30))      # shell dome ellipsoid centre and radii
DOME_R = Vector((0.45, 0.52, 0.36))
DOME_FRONT = 0.70                        # the dome's front half is 70 % as long as its back
CASE_GAP = 0.016                         # wing cases: gap over the dome
CASE_T0, CASE_T1 = 0.04, 0.02            # case thickness on the spine; at the front edge and outer rim
CASE_A = (88.5, 62.0, 35.0, 10.0, -12.0)  # case columns around the long axis, spine to rim (deg; 90 = spine)
CASE_BF = (20.0, 19.0, 16.0, 10.0, 4.0)   # front edge latitude of each column: rounded shoulders (deg; + front)
CASE_B = (0.0, -20.0, -40.0, -59.0, -76.0)  # the other rows, back to the tail (deg)
EYE_R = 0.18                             # 0.36 m eyeballs
EYE_C = Vector((0.172, 0.345, 0.62))     # right eye centre (mirrored for the left)
PUPIL_R, PUPIL_T, PUPIL_GAP = 0.082, 0.024, 0.02
SHELL_LO, SHELL_HI = '#b8b8b8', '#ffffff'

# the chin-and-belly: horizontal elliptical rings (z, half-width, half-length, centre y), bottom
# to top; the belly under the dome rises and narrows into a rounded chin under the eyes
CHIN_RINGS = [(0.065, 0.0, 0.0, -0.06),
              (0.09, 0.22, 0.27, -0.06),
              (0.15, 0.35, 0.44, -0.06),
              (0.23, 0.40, 0.50, -0.06),
              (0.31, 0.385, 0.4925, -0.0275),
              (0.40, 0.32, 0.4225, 0.0425),
              (0.48, 0.27, 0.325, 0.125),
              (0.555, 0.21, 0.215, 0.195),
              (0.605, 0.12, 0.125, 0.225),
              (0.625, 0.0, 0.0, 0.235)]
LEGS = [(0.20, 0.30), (-0.06, 0.37), (-0.30, 0.37)]   # (hip y, foot x): the front pair tucked under


def scaled(obj, sx, sy, sz, at):
    """Bake a non-uniform scale and a move into obj's mesh."""
    U.transform_mesh(obj, Matrix.Translation(at) @ Matrix.Diagonal((sx, sy, sz, 1.0)))
    return obj


def ball(name, radius, location, segments, rings, material):
    """Round ball from a lathe (poles on local Z): `rings` rings between the poles."""
    prof = [(radius * math.sin(math.pi * k / (rings + 1)), -radius * math.cos(math.pi * k / (rings + 1)))
            for k in range(rings + 2)]
    prof[0], prof[-1] = (0.0, -radius), (0.0, radius)
    return L.lathe(name, prof, segments=segments, location=location, material=material, smooth=True, angle=60.0)


def case_thick(i, a_deg, b_deg):
    """Wing-case thickness in column i: CASE_T0 on the spine, thinning to CASE_T1 at the outer rim
    and the front edge."""
    f = (a_deg - CASE_A[-1]) / (CASE_A[0] - CASE_A[-1])
    g = max(0.0, min(1.0, (CASE_BF[i] - b_deg) / 20.0))
    return CASE_T1 + (CASE_T0 - CASE_T1) * f * g


def case_point(alpha, beta, off):
    """Point on the wing-case ellipsoid: alpha = angle around the long axis (90 = spine,
    0 = side), beta = latitude along it (+ front, - back), off = extra radial offset."""
    r = DOME_R + Vector((CASE_GAP + CASE_T0 / 2 + off,) * 3)
    return Vector((r.x * math.cos(beta) * math.cos(alpha),
                   DOME_C.y + r.y * math.sin(beta),
                   DOME_C.z + r.z * math.cos(beta) * math.sin(alpha)))


def case_normal(alpha, beta):
    r = DOME_R + Vector((CASE_GAP + CASE_T0 / 2,) * 3)
    p = case_point(alpha, beta, 0.0) - DOME_C
    return Vector((p.x / r.x ** 2, p.y / r.y ** 2, p.z / r.z ** 2)).normalized()


def wing_case(name, material):
    """Right wing case (x > 0): a domed shell over the back of the dome, spine to rim, its front
    edge sweeping back toward the rim (rounded shoulders); its inner surface keeps CASE_GAP over
    the dome while the shell thins toward the front edge and rim."""
    grid = [(a, (bf,) + CASE_B) for a, bf in zip(CASE_A, CASE_BF)]
    thick = [[case_thick(i, a, b) for b in betas] for i, (a, betas) in enumerate(grid)]
    pts = [[case_point(math.radians(a), math.radians(b), 0.5 * (thick[i][j] - CASE_T0))
            for j, b in enumerate(betas)] for i, (a, betas) in enumerate(grid)]
    nrm = [[case_normal(math.radians(a), math.radians(b)) for b in betas] for a, betas in grid]
    obj = U.sheet(name, pts, nrm, thick, material)
    U.outward(obj)
    return obj


def build():
    L.reset_scene(seed=4)
    shell = L.pbr_material('shell', '#ffffff', metallic=0.0, roughness=0.35, vertex_colors=True)
    belly = L.pbr_material('belly', '#9b2236', metallic=0.0, roughness=0.6)
    eye = L.pbr_material('eye', '#fbf7ee', metallic=0.0, roughness=0.25)
    pupil = L.pbr_material('pupil', '#1d1a18', metallic=0.0, roughness=0.3)

    # ---- shell dome (the pronotum in front of the wing cases, and the back under them)
    prof = [(0.0, 0.0), (0.95, 0.0), (1.0, 0.04)]
    for k in range(1, 5):
        t = math.radians(90.0 * k / 4.0)
        prof.append((math.cos(t), 0.04 + DOME_R.z * math.sin(t)))
    prof[-1] = (0.0, 0.04 + DOME_R.z)
    dome = L.lathe('dome', prof, segments=12, material=shell, smooth=True, angle=50.0)
    scaled(dome, DOME_R.x, DOME_R.y, 1.0, Vector((0.0, DOME_C.y, DOME_C.z - 0.04)))
    for v in dome.data.vertices:          # egg-shaped: short in front, so the face leads
        if v.co.y > DOME_C.y:
            v.co.y = DOME_C.y + (v.co.y - DOME_C.y) * DOME_FRONT
    dome.data.update()

    # ---- one smooth chin-and-belly form (dark crimson): the belly under the dome rising into a
    #      rounded chin under the eyes; its poles hide under the belly and between the eyes
    chin = U.ring_form('chin', CHIN_RINGS, segments=12, material=belly)
    U.smooth_gap(chin, 50.0, 89.9, weighted=False)

    # ---- six stubby legs (one tapered segment each, the hip end buried in the belly) and two
    #      antennae with round shell-coloured tips
    legs = []
    for y, fx in LEGS:
        leg = U.tube('leg', (0.22, y, 0.20), (fx, y + 0.05, 0.012), 0.04, 0.03, sides=6, material=belly,
                     cap0=False, cap1=True, phase=30.0)
        L.shade_smooth(leg, angle=75.0)
        L.mirror(leg, 'X', about=(0, 0, 0))
        legs.append(leg)
    pts = [(0.06, 0.17, 0.58), (0.12, 0.155, 0.71), (0.30, 0.18, 0.76), (0.43, 0.26, 0.74)]
    stalk = L.curve_to_mesh('stalk', pts, radius=0.022, radii=[1.0, 0.9, 0.8, 0.75], kind='POLY',
                            resolution=1, bevel_resolution=1, material=belly)
    L.mirror(stalk, 'X', about=(0, 0, 0))
    tip = ball('tip', 0.055, (0.44, 0.27, 0.74), 10, 4, shell)
    L.mirror(tip, 'X', about=(0, 0, 0))

    # ---- wing cases (separate, hinged on the spine)
    # smooth (not face-weighted) normals: an organic dome, with the thin rim kept crisp
    case_r = wing_case('case_r', shell)
    U.smooth_gap(case_r, 40.0, 80.0, weighted=False)
    case_l = wing_case('case_l', shell)
    U.transform_mesh(case_l, Matrix.Diagonal((-1.0, 1.0, 1.0, 1.0)))
    U.outward(case_l)
    U.smooth_gap(case_l, 40.0, 80.0, weighted=False)

    # ---- googly eyes (poles toward the front, so they look round from the front)
    def eyeball(name, c):
        prof = [(0.0, -0.55 * EYE_R)]
        for k in range(0, 6):
            t = math.radians(-35.0 + 125.0 * k / 5.0)
            prof.append((EYE_R * math.cos(t), EYE_R * math.sin(t)))
        prof[-1] = (0.0, EYE_R)
        e = L.lathe(name, prof, segments=14, material=eye, smooth=True, angle=60.0)   # 14 (was 20): bugs come in dozens, Low's triangle budget
        U.transform_mesh(e, Matrix.Translation(c) @ Matrix.Rotation(math.radians(-90), 4, 'X'))
        return e
    eye_r = eyeball('eye_r', EYE_C)
    eye_l = eyeball('eye_l', Vector((-EYE_C.x, EYE_C.y, EYE_C.z)))

    def pupil_disc(name, c):
        h = PUPIL_T
        prof = [(0.0, 0.0), (PUPIL_R, 0.0), (PUPIL_R * 0.92, h * 0.7), (0.0, h)]
        p = L.lathe(name, prof, segments=10, material=pupil, smooth=True, angle=50.0)
        front = c + Vector((0.0, EYE_R + PUPIL_GAP, 0.0))
        U.transform_mesh(p, Matrix.Translation(front) @ Matrix.Rotation(math.radians(-90), 4, 'X'))
        return p
    pup_r = pupil_disc('pupil_r', EYE_C)
    pup_l = pupil_disc('pupil_l', Vector((-EYE_C.x, EYE_C.y, EYE_C.z)))

    # ---- shell gradient over every shell-material part: #b8b8b8 lowest -> #ffffff top
    shell_parts = [dome, case_r, case_l, tip]
    lo, hi = U.bounds(shell_parts)
    zlo, zhi = lo.z, hi.z
    grad = lambda p, n: U.mix(SHELL_LO, SHELL_HI, (p.z - zlo) / (zhi - zlo))  # noqa: E731
    for o in shell_parts:
        U.paint(o, grad)
    for o in [chin, stalk] + legs:
        U.paint(o, '#ffffff')

    # ---- centre of mass -> origin, snapped to 0.01 mm (x is 0 by symmetry)
    solids = [dome, chin, case_r, case_l, eye_r, eye_l]
    c = U.area_centroid(solids)
    com = Vector((0.0, round(c.y, 5), round(c.z, 5)))
    L.log('centre of mass before shift: (%.5f, %.5f, %.5f)' % tuple(com))
    everything = solids + legs + [stalk, tip, pup_r, pup_l]
    for o in everything:
        o.location = o.location - com
    U.sync()

    def at(v):
        return Vector(v) - com

    L.join([dome, chin, stalk, tip] + legs, 'body')
    spine_z = DOME_C.z + DOME_R.z + CASE_GAP + CASE_T0 / 2
    hinge_y = DOME_C.y + (DOME_R.y + CASE_GAP) * math.sin(math.radians(-25))
    L.part(case_l, 'wing_l', pivot=at((0.0, hinge_y, spine_z)))
    L.part(case_r, 'wing_r', pivot=at((0.0, hinge_y, spine_z)))
    eyes = L.join([eye_r, eye_l], 'eyes')
    L.part(eyes, 'eyes', pivot=at((0.0, EYE_C.y, EYE_C.z)))
    pupils = L.join([pup_r, pup_l], 'pupils')
    L.part(pupils, 'pupils', pivot=at((0.0, EYE_C.y + EYE_R + PUPIL_GAP, EYE_C.z)))
    L.parent(pupils, eyes)                # the pupils go wherever the eyes go
    L.socket('socket_tether', at((0.0, DOME_C.y - DOME_R.y - 0.05, 0.30)), direction=(0, -1, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('bug'), budget='prop')
