"""glider_compact: the glider after lean-svm compiles it to 352 B, a chip-like paper dart.

Kind: prop (ASSETS.md range 600-1,200 tris). 1,168 triangles, 4 draw calls, 3 materials.
Size 1.50 (span, X) x 0.40 (height, Y; 0.35 before the mini winglets) x 1.30 (length, Z) m,
glTF/Three.js axes.
Origin: centre of mass (area-weighted centroid of paper and chip, snapped to 0.01 mm).
Front: the teal cursor nose points -Z in the game (+Y in Blender). Extent: x +-0.749,
y -0.227 (keel) to +0.171 (winglet tips), z -0.738 (cursor front) to +0.563 (tail corners).

Look: the same paper language as the glider, minified. A chevron (arrowhead) dart folded from
one thick page: inner panels at 5 deg and outer panels at 14 deg dihedral with crisp creases
(spine and fold lines marked sharp), and the last 0.08 m of each clipped tip folded up into a
mini winglet at 72 deg (the glider's signature upturned tips, so the 0.4 s swap reads as the
same aircraft compiled). A small keel underneath. The dark chip package is sunk into the spine
with softly rounded top edges, the dart's dense compiled core, with four chunky flat leads per
side (a comb, deliberately not insect legs: the bug is the enemy). A teal 'bytecode' stripe of
six segments runs along the chip; two more segments on the paper spine lead to a small teal
cursor at the nose, echoing the glider's cursor. Every glow block has a 6 mm chamfer.

Nodes (Three.js names; positions relative to the root):
  body          static, 3 materials (paper + chip + glow) -> arrives as a Group of 3 meshes:
                wing sheet with its winglets, keel, chip package and its leads, and the static
                part of the bytecode line (the two nose segments and the nose cursor).
  glow_core     the chip stripe: 6 segments, one material 'glow'; origin at the stripe's centre
                (0, 0.041, -0.091). Pulse material.emissiveIntensity (start value 1, see
                below) and/or its scale: a +-10 % scale pulse keeps the whole stripe on the
                chip's flat top with its feet inside the chip, and nothing else moves with it.
  socket_trail  just behind the chip's back face (0, 0.004, 0.264); local -Z points back.

Materials (3):
  paper  '#f5f3ee', metal 0, rough 0.55, vertex colours (COLOR_0) '#e2ddd2' underside to
         '#ffffff' top, as the glider.
  chip   '#2f3437', metal 0.35, rough 0.4. Shares body's COLOR_0, painted white.
  glow   proof teal: dark teal base '#143a3f' with emissive '#4fb3bf' at strength 0.8, so the
         emission carries the hue and the lit diffuse adds little (a base equal to the emissive
         washed the stripe out to pale mint under ACES). 0.8 is under 1, so it is folded into
         the emissive colour and arrives as emissiveIntensity 1.

Notes for the WORLD owner:
  * body's glow primitive carries body's COLOR_0 (painted white), so GLTFLoader gives it its
    own clone of 'glow' (vertexColors on); glow_core has the original. To pulse the whole
    bytecode line, set emissiveIntensity on every material named 'glow' (traverse); to pulse
    only the chip stripe, use glow_core.material.
  * Companions: PF.assets.instanced('glider_compact', 32) gives 4 InstancedMeshes (body x3,
    glow_core), so all 32 companions cost 4 draw calls. Pulsing a shared glow material pulses
    every companion and the player clone together; clone it for the player if needed.
  * The 0.4 s swap from the glider: both share origin and front, so scale-crossfading the two
    roots about the origin keeps the craft in place.

Run: blender -b --factory-startup --python-exit-code 1 \\
       --python tools/blender/models/glider_compact.py -- [out.gltf]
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
from mathutils import Vector  # noqa: E402

T = 0.04                       # paper thickness (denser than the glider's page)
DIH = math.radians(5.0)        # dihedral of the inner wing panels
DIH2 = math.radians(14.0)      # dihedral of the outer panels, past the fold
DIH3 = math.radians(72.0)      # the mini winglets, folded up 58 deg from the outer panel (as the glider's)
S_FOLD = 0.36                  # developed half-span of the fold line (parallel to the spine)
L_WL = 0.08                    # developed length of each mini winglet
X_TIP = 0.7335                 # mid-surface half-span at the winglet tip: the span stays 1.50 m
X_WL = X_TIP - L_WL * math.cos(DIH3)
S_WL = S_FOLD + (X_WL - S_FOLD * math.cos(DIH)) / math.cos(DIH2)   # developed half-span of the winglet fold
S_TIP = S_WL + L_WL            # developed half-span to the clipped tip
Y_NOSE = 0.642
TIP_F, TIP_B = -0.24, -0.35    # clipped tip, front and back
TAIL_S, TAIL_Y = 0.40, -0.642  # tail corner
NOTCH_Y = -0.43                # tail notch on the centre line
CHIP_W, CHIP_Y0, CHIP_Y1 = 0.36, -0.33, 0.36   # chip width and its back / front ends
CHIP_Z0, CHIP_Z1 = 0.0, 0.062  # sunk into the spine: it stands 0.042 m proud of the paper
CHIP_BEVEL = 0.02
GLOW_BEVEL = 0.006

PAPER_LO, PAPER_HI = '#e2ddd2', '#ffffff'


def y_hi(s):
    return Y_NOSE + (TIP_F - Y_NOSE) * abs(s) / S_TIP


def y_lo(s):
    a = abs(s)
    if a <= TAIL_S:
        return NOTCH_Y + (TAIL_Y - NOTCH_Y) * a / TAIL_S
    return TAIL_Y + (TIP_B - TAIL_Y) * (a - TAIL_S) / (S_TIP - TAIL_S)


def fold(s, y, off=0.0):
    """Point of the folded sheet at developed half-span s, pushed `off` along its normal."""
    a = abs(s)
    sg = 1.0 if s >= 0 else -1.0
    if a <= S_FOLD:
        x, z, ang = a * math.cos(DIH), a * math.sin(DIH), DIH
    elif a <= S_WL:
        d = a - S_FOLD
        x = S_FOLD * math.cos(DIH) + d * math.cos(DIH2)
        z = S_FOLD * math.sin(DIH) + d * math.sin(DIH2)
        ang = DIH2
    else:
        d = a - S_WL
        x = X_WL + d * math.cos(DIH3)
        z = S_FOLD * math.sin(DIH) + (S_WL - S_FOLD) * math.sin(DIH2) + d * math.sin(DIH3)
        ang = DIH3
    p = Vector((sg * x, y, z))
    n = Vector((-sg * math.sin(ang), 0.0, math.cos(ang)))
    return p + n * off


def mitre(a0, a1):
    """Thickness direction on a crease between panels at angles a0 and a1 (right half)."""
    half = 0.5 * (a0 + a1)
    return Vector((-math.sin(half), 0.0, math.cos(half))) / math.cos(0.5 * (a1 - a0))


def offset_dir(s):
    """Thickness direction of the sheet at s, mitred on the creases (spine, fold line, winglet)."""
    if s == 0:
        return Vector((0.0, 0.0, 1.0 / math.cos(DIH)))
    if abs(s - S_FOLD) < 1e-9:
        return mitre(DIH, DIH2)
    if abs(s - S_WL) < 1e-9:
        return mitre(DIH2, DIH3)
    return fold(s, 0, 1.0) - fold(s, 0)


def surface_z(x):
    """Top surface height of the paper at lateral position x (inner panels)."""
    return abs(x) * math.tan(DIH) + T / 2 / math.cos(DIH)


def paper_color(p, n):
    t = 0.5 + 0.5 * n.z + 0.2 * p.z / 0.2
    return U.mix(PAPER_LO, PAPER_HI, t)


def glow_block(name, size, location, material):
    """A bytecode block: chamfered (6 mm, one segment) so it reads as a made thing."""
    return L.bevel_box(name, size, location=location, bevel_width=GLOW_BEVEL, segments=1, material=material)


def build():
    L.reset_scene(seed=2)
    paper = L.pbr_material('paper', '#f5f3ee', metallic=0.0, roughness=0.55, vertex_colors=True)
    chip = L.pbr_material('chip', '#2f3437', metallic=0.35, roughness=0.4)
    glow = L.pbr_material('glow', '#143a3f', roughness=0.4, emissive='#4fb3bf', emissive_strength=0.8)

    # ---- wings: one creased sheet, inner panels at 5 deg and outer panels at 14 deg dihedral,
    #      the tips folded up into mini winglets; crisp chamfered edges, crisp creases on the
    #      spine and fold lines, a rounded fold at each winglet root
    s_vals = [0.0, S_FOLD, TAIL_S, S_WL, S_TIP]     # creases and outline kinks; flat panels between
    pts = [[fold(s, y_lo(s)), fold(s, y_hi(s))] for s in s_vals]
    nrm = [[offset_dir(s)] * 2 for s in s_vals]
    wing = U.sheet('wing', pts, nrm, T, paper, open_sides=('u0',))
    L.mirror(wing, 'X', about=(0, 0, 0))
    x_fold = S_FOLD * math.cos(DIH)          # crisp creases: the spine and both fold lines
    n_sharp = U.mark_sharp(wing, lambda a, b: abs(b.y - a.y) > abs(b.x - a.x) and (
        (abs(a.x) < 1e-4 and abs(b.x) < 1e-4) or
        (abs(abs(a.x) - x_fold) < 0.008 and abs(abs(b.x) - x_fold) < 0.008)))
    L.log('glider_compact: %d crease edges marked sharp' % n_sharp)
    L.bevel(wing, width=0.012, segments=2, angle=35.0)
    U.smooth_gap(wing, 55.0, 80.0)
    U.paint(wing, paper_color)

    # ---- keel under the centre line
    secs = []
    for y, d, w in [(0.50, 0.02, 0.02), (0.36, 0.12, 0.07), (0.14, 0.19, 0.08), (-0.10, 0.20, 0.08),
                    (-0.28, 0.15, 0.08), (-0.38, 0.06, 0.05)]:
        secs.append([(w / 2, y, 0.0), (w * 0.3, y, -d * 0.6), (0.008, y, -d), (-0.008, y, -d),
                     (-w * 0.3, y, -d * 0.6), (-w / 2, y, 0.0)])
    keel = U.loft('keel', secs, paper)
    L.bevel(keel, width=0.01, segments=1, angle=35.0)
    U.smooth_gap(keel, 8.0, 40.0)
    U.paint(keel, paper_color)

    # ---- the chip core: a dark package sunk into the spine, softly rounded on top, with four
    #      chunky flat leads per side lying on the paper (a comb, not legs)
    cz = 0.5 * (CHIP_Z0 + CHIP_Z1)
    core = L.bevel_box('core', (CHIP_W, CHIP_Y1 - CHIP_Y0, CHIP_Z1 - CHIP_Z0),
                       location=(0.0, 0.5 * (CHIP_Y0 + CHIP_Y1), cz), bevel_width=CHIP_BEVEL, segments=2,
                       material=chip)
    U.paint(core, '#ffffff')
    leads = []
    yc = 0.5 * (CHIP_Y0 + CHIP_Y1)
    for k in range(4):
        y = yc + (k - 1.5) * 0.15
        x = CHIP_W / 2 + 0.022
        lead = L.bevel_box('lead%d' % k, (0.07, 0.07, 0.018), location=(x, y, surface_z(x) + 0.004),
                           rotation=(0.0, -math.degrees(DIH), 0.0), bevel_width=0.0, material=chip)
        L.shade_flat(lead)
        L.mirror(lead, 'X', about=(0, 0, 0))
        U.paint(lead, '#ffffff')
        leads.append(lead)

    # ---- bytecode stripe: six teal segments on the chip's flat top (glow_core), then two on the
    #      paper spine and a cursor at the nose (static, joined into body)
    zs = CHIP_Z1 + 0.006
    segs = [(-0.27, -0.215), (-0.19, -0.11), (-0.085, -0.055), (-0.03, 0.075), (0.10, 0.14), (0.165, 0.30)]
    stripe = [glow_block('seg%d' % i, (0.07, b - a, 0.026), (0.0, 0.5 * (a + b), zs), glow)
              for i, (a, b) in enumerate(segs)]
    nose = [glow_block('nseg%d' % i, (0.05, b - a, 0.022), (0.0, 0.5 * (a + b), surface_z(0) + 0.008), glow)
            for i, (a, b) in enumerate([(0.40, 0.45), (0.48, 0.52)])]
    nose.append(glow_block('cursor', (0.05, 0.03, 0.10), (0.0, Y_NOSE + 0.005, 0.035), glow))
    for o in nose:
        U.paint(o, '#ffffff')                # body's COLOR_0 is on every primitive: keep the glow's colour
    stripe = L.join(stripe, 'stripe')

    # ---- centre of mass -> origin
    solids = [wing, keel, core] + leads
    c = U.area_centroid(solids)
    com = Vector((0.0, round(c.y, 5), round(c.z, 5)))      # x is 0 by symmetry; no float noise
    L.log('centre of mass before shift: (%.5f, %.5f, %.5f)' % tuple(com))
    for o in solids + nose + [stripe]:
        o.location = o.location - com
    U.sync()

    L.join([wing, keel, core] + leads + nose, 'body')
    lo, hi = U.bounds([stripe])
    L.part(stripe, 'glow_core', pivot=(lo + hi) * 0.5)
    L.socket('socket_trail', Vector((0.0, CHIP_Y0 - 0.01, cz)) - com, direction=(0, -1, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('glider_compact'), budget='prop')
