"""badge_plaque: the commit badge on patched forks, showing his commit count ("409/436").

A cast copper plaque, 3.2 x 1.4 x 0.244 m (a 0.23 m body; the bosses rise 1.4 cm past the
lip), with rounded corners: a wide copper border (0.26 m) in two tiers, an outer lip
0.06 m wide standing 0.02 m proud of the main band on a drafted step, so it reads as cast
metal rather than a picture frame, around a recessed dark face (7.5 cm below the band),
with a round 0.2 m boss on the band in each corner. The game draws the text on the face at
socket_display.

Kind: prop (ASSETS.md range 300-400 tris). Units: meters.
Origin: base centre: the middle of the plaque's bottom edge, lowest point at y = 0.
Front: glTF -Z (Blender +Y): the face that carries the text.
Shading in the game: lambert (MeshLambertMaterial keeps colour and vertex colours; the
copper's shine is carried by a vertical vertex gradient instead of metalness).

Nodes (names the game can rely on):
  body            root, static: border, face panel and bosses. Two materials, so Three.js
                  loads it as a Group of two meshes (body_1, body_2). Nothing animates.
  socket_display  empty, child of body, at the face centre 5 mm in front of the face,
                  glTF (0, 0.70, -0.025); its local -Z points out of the face (toward the
                  viewer), +Y up. The face is 2.68 x 0.88 m (corner radius 0.12 m): lay the
                  canvas text inside about 2.5 x 0.75 m.
Materials (2 -> 2 draw calls):
  copper  '#c98d62', metallic 0.55, roughness 0.35, vertex colours = two-stop gradient
          #b8b8b8 (bottom edge) to #ffffff (top edge). Not tinted.
  face    '#3a2a20', roughness 0.6 (the recessed text field; white vertex colour). Not tinted.
Triangles: 372 (border 256, face panel 28, bosses 4 x 22).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/badge_plaque.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import bmesh  # noqa: E402
import lib as L  # noqa: E402
import _m5_util as U  # noqa: E402

W, H, D = 3.2, 1.4, 0.23         # plaque body (X, Z, Y); the bosses add 0.03 in front of the band
R = 0.28                         # outer corner radius
BORDER = 0.26                    # border width (lip + band + inner chamfer)
IR = 0.12                        # face corner radius
LIP, LIP_UP, LIP_CHAM = 0.06, 0.02, 0.02   # outer lip: width, how proud of the band, chamfer
STEP = LIP + LIP_UP              # the lip's drafted step meets the band here (from the outer edge)
CHAM = 0.04                      # chamfer from the band down into the face
FACE_Y = 0.02                    # face surface (the lip front is at D / 2 = 0.115)
BAND_Y = D * 0.5 - LIP_UP        # the band's front
BOSS_R, BOSS_TOP, BOSS_H = 0.10, 0.068, 0.034   # round bosses on the band: radius at the band,
                                                # top radius, height (one per corner)


def boss_spot(sx, sz, cz):
    """Centre of the band (between the inner chamfer and the foot of the lip's step) on
    the corner's diagonal, for the corner at (sign x, sign z)."""
    ic = (sx * (W * 0.5 - BORDER - IR), cz + sz * (H * 0.5 - BORDER - IR))   # face corner arc centre
    oc = (sx * (W * 0.5 - R), cz + sz * (H * 0.5 - R))                       # outer corner arc centre
    d = (sx / math.sqrt(2.0), sz / math.sqrt(2.0))
    t_in = IR + CHAM
    lo, hi = t_in, 2.0                                    # step foot: |p - oc| = R - STEP
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        p = (ic[0] + d[0] * mid, ic[1] + d[1] * mid)
        if math.hypot(p[0] - oc[0], p[1] - oc[1]) < R - STEP:
            lo = mid
        else:
            hi = mid
    t = 0.5 * (t_in + lo)
    return ic[0] + d[0] * t, ic[1] + d[1] * t


def boss(name, x, z, material):
    """A round cast boss (22 tris): an 8-sided frustum with a flat top, 0.2 m across where it
    leaves the band, its skirt sunk 2 cm into it; sides shaded soft, top edge hard. The
    hidden bottom cap is removed."""
    flare = BOSS_R + (BOSS_R - BOSS_TOP) * 0.02 / BOSS_H       # radius of the sunk skirt
    obj = L.lathe(name, [(flare, -0.02), (BOSS_TOP, BOSS_H)], segments=8, phase=22.5,
                  material=material, smooth=True, angle=50.0, cap=True)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.99], context='FACES_ONLY')
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    obj.rotation_euler = (-math.pi * 0.5, 0.0, 0.0)       # boss axis to +Y (the front)
    obj.location = (x, BAND_Y, z)
    return obj


def build():
    L.reset_scene(seed=10)
    copper = L.pbr_material('copper', '#c98d62', metallic=0.55, roughness=0.35, vertex_colors=True)
    face_m = L.pbr_material('face', '#3a2a20', metallic=0.0, roughness=0.6)

    cz = H * 0.5
    iw, ih = W - 2 * BORDER, H - 2 * BORDER
    rr = U.rounded_rect
    # border profile: outer wall, lip chamfer, lip, drafted (45 deg) step down, band, chamfer
    # into the face, face wall, back
    loops = [
        (rr(W, H, R, 3, cz=cz), -D * 0.5),
        (rr(W, H, R, 3, cz=cz), D * 0.5 - LIP_CHAM),
        (rr(W - 2 * LIP_CHAM, H - 2 * LIP_CHAM, R - LIP_CHAM, 3, cz=cz), D * 0.5),
        (rr(W - 2 * LIP, H - 2 * LIP, R - LIP, 3, cz=cz), D * 0.5),
        (rr(W - 2 * STEP, H - 2 * STEP, R - STEP, 3, cz=cz), BAND_Y),
        (rr(iw + 2 * CHAM, ih + 2 * CHAM, IR + CHAM, 3, cz=cz), BAND_Y),
        (rr(iw, ih, IR, 3, cz=cz), BAND_Y - CHAM),
        (rr(iw, ih, IR, 3, cz=cz), -D * 0.5),
    ]
    border = U.loft_ring('border', loops, copper)
    # the face panel: front and back caps only, their edges tucked into the border's walls
    cap = rr(iw + 0.02, ih + 0.02, IR + 0.01, 3, cz=cz)
    n = len(cap)
    verts = [(x, FACE_Y, z) for x, z in cap] + [(x, -D * 0.5 + 0.025, z) for x, z in cap]
    panel = L.mesh_object('panel', verts, [tuple(range(n)), tuple(range(n, 2 * n))], copper)
    bm = bmesh.new()                       # front cap faces +Y, back cap -Y
    bm.from_mesh(panel.data)
    for f in bm.faces:
        if (f.normal.y > 0) != (f.calc_center_median().y > -0.05):
            f.normal_flip()
    bm.to_mesh(panel.data)
    bm.free()
    panel.data.update()
    L.assign_faces(panel, face_m, lambda c, nn: nn.y > 0.9)
    L.shade_flat(panel)
    bosses = []
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = boss_spot(sx, sz, cz)
            bosses.append(boss('boss%d' % len(bosses), x, z, copper))
    body = L.join([border, panel] + bosses, 'body')
    L.socket('socket_display', (0.0, FACE_Y + 0.005, cz), direction=(0.0, 1.0, 0.0), parent=body)

    L.triangulate()
    L.apply_all_transforms()
    U.paint_gradient(body, tinted=('copper',))


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('badge_plaque'), budget='prop')
