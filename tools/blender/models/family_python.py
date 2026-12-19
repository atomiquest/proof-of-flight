"""family_python: language family landmark for Python, a standing coil spring on a round base
(a coil, not snakes).

Kind: prop (ASSETS.md section 6: 500-1,200 tris; export budget 'prop'). Units: meters.
Instanced in the game (max 8), shading 'lambert'. Size 7.90 x 10.05 x 7.90 m (w x h x d).
Origin: base centre on the ground (lowest point at z = 0; glTF y = 0).
Front: glTF -Z (Blender +Y): the wire starts and ends at the front.

Shape: a right-handed coil spring of 5 turns, radius 3.0 m to the wire's centre line, wire
0.9 m thick (smooth 6-sided tube, 16 samples per turn), closed end turns (about one turn each
end with a pitch just over the wire's thickness) blending into open middle turns (pitch about
2.0 m), from the base top (0.9 m) to 9.6 m. Each wire end is closed by a short hexagonal cone
(its point 0.25 m past the end), so the spinning coil shows a blunt tip, not a cut face, from
every side. It turns round a slim dark guide post with a cap on top, on a stepped round base
(r 3.95 m, 16 sides).

Nodes:
  body          static: round base (`body`), guide post and cap (`dark`), one mesh with 2
                materials, so Three.js r128 loads it as a Group (body_1, body_2); 220 tris.
  coil          ANIMATED: the spring, one mesh, one material (`body`), 972 tris, so it arrives as
                a Mesh. Origin = on the axis at the base top, glTF (0, 0.9, 0); rest rotation is
                identity (part() with keep_rotation off). Spin it about local +Y at 10 deg/s:
                coil.rotation.y -= 0.1745 * dt. It is a right-handed helix, so turning it this
                way (clockwise seen from above) makes the coil look like it screws upward;
                += looks like it screws down. The vertical gradient is unaffected by the spin.
  socket_crest  glTF (0, 10.05, 0): on the guide post's cap, above the spring. Static.
                Identity rotation: local -Z front, +Y up. Top-level.
  socket_ring   glTF (4.00, 0.30, 0): 5 cm off the +X rim of the round base, outside the coil's
                reach (3.45 m), so a tether from it never crosses the spinning wire; local -Z
                points +X (glTF), the road side when the landmark stands on the player's right.
                The base is round, so for a landmark on the left use (-4.00, 0.30, 0).
                Top-level. Note: it sits at the foot (0.3 m), lower than most families' sockets.
Materials (2):
  body  #ffffff, metallic 0, roughness 0.65, vertex colours: the spring and the base. Tinted
        by the game (language colour, or glass on mirror forks).
  dark  #2b2826, roughness 0.8: the guide post and its cap. Not tinted.
Vertex colours (COLOR_0 on every primitive): `body` gets the two-stop vertical gradient,
#b8b8b8 at z = 0 to #ffffff at the top (10.05 m), painted in the rest pose; `dark` is painted
constant #ffffff, so it renders at the authored #2b2826 (the M4 convention).
Triangles: 1,192 (coil 972, body 220). Draw calls: 3 (coil, body x 2 materials).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/family_python.py -- [out.gltf]
"""
import math
import os
import sys

import bmesh

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m3_util as U  # noqa: E402
from mathutils import Vector  # noqa: E402

BASE_TOP = 0.9        # top of the round base, where the spring stands
HELIX_R = 3.0         # coil radius (to the wire's centre line)
WIRE_R = 0.45         # wire radius
TURNS = 5
COIL_TOP = 9.6        # top of the wire on the last turn
PER_TURN = 16         # samples per turn
SIDES = 6             # wire cross-section (smooth shaded)
END_TURNS = 1.0       # closed end turns, with a pitch just over the wire's diameter
END_TIP = 0.25        # each wire end is closed by a short hex cone, its point this far past the end


def pitch_profile():
    """Heights of the wire's centre line at TURNS * PER_TURN + 1 samples: tight (closed) end
    turns blending smoothly into an open middle, like a real compression spring."""
    n = TURNS * PER_TURN
    z0 = BASE_TOP + WIRE_R
    z1 = COIL_TOP - WIRE_R
    p_end = 2.0 * WIRE_R + 0.04

    def weight(t):                    # 0 on the end turns, 1 in the middle, smooth between
        a = min(1.0, max(0.0, (t - END_TURNS * 0.5) / END_TURNS))
        b = min(1.0, max(0.0, (TURNS - END_TURNS * 0.5 - t) / END_TURNS))
        s = lambda x: x * x * (3.0 - 2.0 * x)  # noqa: E731
        return s(a) * s(b)

    ts = [k / float(PER_TURN) for k in range(n + 1)]
    w = [weight(t) for t in ts]
    # dz/dt = p_end + (p_mid - p_end) * w; solve p_mid so the spring ends at z1
    dt = 1.0 / PER_TURN
    integ_w = sum(0.5 * (w[k] + w[k + 1]) * dt for k in range(n))
    p_mid = p_end + ((z1 - z0) - p_end * TURNS) / integ_w
    zs = [z0]
    for k in range(n):
        zs.append(zs[-1] + (p_end + (p_mid - p_end) * 0.5 * (w[k] + w[k + 1])) * dt)
    return ts, zs, p_mid


def coil(name, mat):
    """Tube along the helix; the cross-section frame points at the axis, so it never twists.
    The coil spins, so its ends face the camera from every side: each is closed by a short
    hexagonal cone (a point END_TIP past the last ring, along the wire), which the smooth
    shading rounds into a blunt tip."""
    ts, zs, _ = pitch_profile()
    bm = bmesh.new()
    rings, centres, tangents = [], [], []
    for k, (t, z) in enumerate(zip(ts, zs)):
        th = 2.0 * math.pi * t + math.radians(90.0)        # start and end at the front (+Y)
        c = Vector((HELIX_R * math.cos(th), HELIX_R * math.sin(th), z))
        inward = Vector((-math.cos(th), -math.sin(th), 0.0))
        tangent = Vector((-math.sin(th) * 2.0 * math.pi * HELIX_R, math.cos(th) * 2.0 * math.pi * HELIX_R,
                          0.0))
        dz = (zs[min(k + 1, len(zs) - 1)] - zs[max(k - 1, 0)]) / (ts[min(k + 1, len(ts) - 1)] - ts[max(k - 1, 0)])
        tangent.z = dz
        tangent.normalize()
        binormal = tangent.cross(inward).normalized()
        ring = []
        for j in range(SIDES):
            a = 2.0 * math.pi * (j + 0.5) / SIDES          # a vertex (not a flat) on top
            ring.append(bm.verts.new(c + WIRE_R * (math.cos(a) * inward + math.sin(a) * binormal)))
        rings.append(ring)
        centres.append(c)
        tangents.append(tangent)
    for r0, r1 in zip(rings, rings[1:]):
        for j in range(SIDES):
            k = (j + 1) % SIDES
            bm.faces.new((r0[j], r0[k], r1[k], r1[j]))
    tip0 = bm.verts.new(centres[0] - tangents[0] * END_TIP)
    tip1 = bm.verts.new(centres[-1] + tangents[-1] * END_TIP)
    for j in range(SIDES):
        k = (j + 1) % SIDES
        bm.faces.new((rings[0][k], rings[0][j], tip0))
        bm.faces.new((rings[-1][j], rings[-1][k], tip1))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = L._bm_object(name, bm, mat)
    L.shade_smooth(obj, angle=70.0)
    return obj


def build():
    L.reset_scene(seed=4)
    mats = U.materials(dark=True)
    body_mat, dark_mat = mats['body'], mats['dark']

    # the round base stays 16-sided (it is wide); its bottom edge sits on the islet, so it has
    # no chamfer there
    base = L.lathe('base', [(3.95, 0.0), (3.95, 0.42), (3.62, 0.56), (3.56, BASE_TOP - 0.05),
                            (3.46, BASE_TOP), (0.0, BASE_TOP)],
                   segments=16, material=body_mat, smooth=True, angle=44.0, cap=False)
    post = L.cylinder('post', radius=0.3, depth=COIL_TOP + 0.3 - BASE_TOP, segments=8,
                      location=(0, 0, BASE_TOP - 0.05), material=dark_mat, smooth=True)
    cap = L.lathe('cap', [(0.0, COIL_TOP + 0.2), (0.62, COIL_TOP + 0.2), (0.62, COIL_TOP + 0.36),
                          (0.5, COIL_TOP + 0.45), (0.0, COIL_TOP + 0.45)],
                  segments=8, material=dark_mat, smooth=True, angle=50.0)
    body = L.join([base, post, cap], 'body')
    spring = coil('coil', body_mat)

    _, z1 = U.world_z_range([body, spring])
    U.paint_family([body, spring], 0.0, z1)

    L.part(spring, 'coil', pivot=(0.0, 0.0, BASE_TOP))
    L.socket('socket_crest', (0.0, 0.0, z1), direction=(0, 1, 0))
    L.socket('socket_ring', (4.0, 0.0, 0.3), direction=(1, 0, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('family_python'), budget='prop')
