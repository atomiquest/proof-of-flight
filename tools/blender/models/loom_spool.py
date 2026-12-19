"""loom_spool: a giant spool of copper thread (Loom era, loom-1's set piece and dressing).

The whitepaper's Loom and Spool roles and loom-1's woven Proof of History: a tall wooden
bobbin, two dark walnut flanges framing a fat copper winding that spins, and one glowing thread
end that leaves the winding, runs out under the top flange, round its rim and rises straight up
1 m above it: the start of the warp thread the game draws to a point far ahead.

Kind: prop, 1,674 tris (ASSETS range 1,000-1,800), 3 materials, 3 draw calls. Units: metres.
Shading in the game: lambert (metalness and roughness are dropped), so the look lives in the
base colours and the painted vertex colours: dark walnut (#6b4a35 x about #b0b0b0 to #f2f2f2)
against bright banded copper (#c98d62 x #ffffff / #c9b3a3), no copper on the flanges.
Size: 6.0 m diameter flanges, 9.0 m tall body (hub top 9.17 m; the thread end rises to 10.0 m,
its flat end cap at socket_thread); bounds 6.0 x 10.0 x 6.0 m.
Origin: base centre on the ground (the bottom flange stands on y = 0).
Front: symmetric (a surface of revolution, any yaw works); only the thread end has an
azimuth: it leaves at 30 degrees from +X toward the front (the Three.js +x, -z quadrant).

Nodes (Three.js names and positions, metres; every node is a child of the scene root):
  body          static: the two walnut flanges (rims included) and the top hub with its axle
                hole. One material (wood), so it arrives as a Mesh.
  rotor         the copper winding between the flanges, one material (thread). Origin on the
                axis at the winding's foot, (0, 0.99, 0); spin rotor.rotation.y (local +Y).
                18 profile rings alternate ridges (+0.05 m) and grooves (-0.03 m): 8 wound
                layers that read as horizontal bands (lit upper face #ffffff, shaded lower face
                #c9b3a3) and stay put while it spins. The mesh twists 110 degrees from foot to
                top and three crossover stripes (#7a6252, one column of faces each, painted per
                face so they stay crisp) follow the twisted columns, so the spin reads (the
                stripes travel). Contact bands (no shadow maps in the game): the foot darkens
                over 0.9 m and the top 0.5 m mixes 40 % toward #8a7a6e under the top flange.
  glow_thread   the thread end (tube radius 0.12 m): leaves the winding near the top, runs out
                under the top flange, round its rim and straight up to 1.0 m above the rim top.
                One material (glow). Origin = its top end, (2.771, 10.0, -1.6). Static: the
                winding turns under it, so it reads as unwinding. Pulse
                glow_thread.material.emissiveIntensity only, never its scale (the origin is the
                tip, so a scale pulse would pull the tube off the winding).
  socket_thread the thread's top end, (2.771, 10.0, -1.6), local -Z pointing up: start the
                warp-thread line here (it continues the glow_thread tube's straight rise).

Materials (3, no tint):
  wood    #6b4a35, roughness 0.7, vertex colours (multipliers of the base): rims #b4b4b4 to
          #d6d6d6, shadowed undersides, a radial occlusion toward the hub and the winding on
          the upper faces, a light hub, a dark axle hole.
  thread  #c98d62, metallic 0.45, roughness 0.4, vertex colours: the banded layers, the three
          crossover stripes and the contact bands described under rotor (only the winding uses
          it).
  glow    #dea584 with emissive #c47a45 at k 0.8: the era's warp-thread colours, so the game's
          thread line continues it seamlessly (written as emissiveFactor, emissiveIntensity 1).
Game use: instanced (12 in loom-1's set piece, up to 40 as Loom-era dressing at 0.5 scale):
body, rotor and glow_thread are 3 instanced meshes. Per-instance spin goes through
setNodeAt(i, 'rotor', rotationY).

Run: blender -b --factory-startup --python-exit-code 1 \\
       --python tools/blender/models/loom_spool.py -- [out.gltf]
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

SEG = 24                  # flange segments around
RSEG = 24                 # winding segments around
NRING = 18                # winding profile rings (alternate grooves and ridges)
RIDGE, GROOVE = 0.05, -0.03
TWIST = 110.0             # the winding's columns turn this much from foot to top (degrees)
STRIPE = 8                # every 8th column of faces is a crossover stripe (3 around)
WIND_Z0, WIND_Z1 = 0.99, 8.01
THREAD_AZ = 30.0          # azimuth of the thread end (degrees from +X toward +Y = front)
THREAD_R = 0.12
THREAD_TOP = 10.0         # the thread end: 1.0 m above the top flange (top face at 9.0 m)

LIT, SHADE, STRIPE_COL, CONTACT = '#ffffff', '#c9b3a3', '#7a6252', '#8a7a6e'


def ring_pts(r, z, n, phase=0.0):
    return U.place(U.circle(r, n, phase), U.at_z(z))


def flanges(wood):
    m = U.Mesh()
    # bottom flange: walk bottom -> rim -> top surface (outward normals)
    bottom = [(2.8, 0.0), (2.96, 0.08), (3.0, 0.24), (3.0, 0.64), (2.93, 0.84), (2.6, 0.97),
              (2.0, 1.02)]
    m.loft([m.ring(ring_pts(r, z, SEG)) for r, z in bottom])
    # top flange: underside -> rim -> top face -> hub -> axle hole
    top = [(2.0, 7.98), (2.6, 8.03), (2.93, 8.16), (3.0, 8.36), (3.0, 8.76), (2.96, 8.92),
           (2.8, 9.0), (1.0, 9.0), (0.9, 9.17), (0.45, 9.17), (0.42, 9.08)]
    rings = [m.ring(ring_pts(r, z, SEG)) for r, z in top]
    m.loft(rings)
    m.cap(rings[-1])
    obj = m.object('flanges', wood)
    L.shade_smooth(obj, angle=55.5)
    return obj


def bulge(z):
    """Base radius of the winding at height z: 2.05 m where it meets the flanges, 2.28 m at
    the middle (the wound drum swells)."""
    prof = [(WIND_Z0, 2.05), (1.12, 2.12), (1.7, 2.19), (2.4, 2.24), (3.2, 2.27), (4.0, 2.28),
            (5.0, 2.28), (5.8, 2.27), (6.6, 2.24), (7.3, 2.19), (7.88, 2.12), (WIND_Z1, 2.05)]
    for (z0, r0), (z1, r1) in zip(prof, prof[1:]):
        if z <= z1:
            return r0 + (r1 - r0) * (z - z0) / (z1 - z0)
    return prof[-1][1]


def winding(copper):
    """The copper winding: NRING rings alternating grooves (even) and ridges (odd) on a slightly
    bulged drum, the columns twisted TWIST degrees from foot to top. Band k (between rings k
    and k+1) faces down-out when k is even (groove -> ridge) and up-out when k is odd, so each
    wound layer is a shaded lower face and a lit upper face."""
    m = U.Mesh()
    rings = []
    for k in range(NRING):
        t = k / (NRING - 1)
        z = WIND_Z0 + (WIND_Z1 - WIND_Z0) * t
        r = bulge(z) + (RIDGE if k % 2 else GROOVE)
        rings.append(m.ring(ring_pts(r, z, RSEG, phase=TWIST * t)))
    m.loft(rings)                      # faces in order: band k, column j -> index k * RSEG + j
    obj = m.object('winding', copper)
    L.shade_smooth(obj, angle=40.0)

    def col(i, c, n, p, mat):
        band, column = divmod(i, RSEG)
        face = STRIPE_COL if column % STRIPE == 0 else (SHADE if band % 2 == 0 else LIT)
        t = (p.z - WIND_Z0) / (WIND_Z1 - WIND_Z0)
        shade = U.mix('#ece4de', '#ffffff', U.smoothstep(0.0, 0.6, t))         # gentle gradient
        foot = 0.45 * (1.0 - U.smoothstep(WIND_Z0 + 0.02, WIND_Z0 + 0.9, p.z))
        top = 0.40 * U.smoothstep(WIND_Z1 - 0.6, WIND_Z1 - 0.08, p.z)          # under the top flange
        shade = U.mix(shade, CONTACT, max(foot, top))
        return U.mul(face, shade)
    U.paint_corners(obj, col)
    return obj


def thread_end(glow):
    """The glowing thread end: a POLY tube from inside the winding, out under the top flange,
    round its rim (0.08 m clear of it) and straight up to THREAD_TOP."""
    a = math.radians(THREAD_AZ)
    c, s = math.cos(a), math.sin(a)
    path = [(1.95, 7.45), (2.45, 7.64), (2.85, 7.82), (3.1, 8.02), (3.2, 8.3), (3.2, THREAD_TOP)]
    pts = [(r * c, r * s, z) for r, z in path]
    obj = L.curve_to_mesh('thread', pts, radius=THREAD_R, kind='POLY', bevel_resolution=1,
                          material=glow)
    return obj, pts[-1]


def wood_fn(p, n, mat):
    """Walnut flanges, painted by face (n is the face normal): radial occlusion toward the hub
    and the winding on the upper faces, shadowed undersides, a light hub, a dark axle hole,
    and the rims a little darker toward the ground."""
    r = p.xy.length
    if p.z > 9.0 and r < 0.46:                            # the axle hole
        return '#4a4a4a'
    if p.z > 9.01:                                        # the hub
        return '#e6e6e6'
    if n.z > 0.9:                                         # faces looking up
        if p.z > 8.5:                                     # top flange: lit rim, shaded hub side
            return U.mix('#a4a4a4', '#f2f2f2', U.smoothstep(1.0, 2.8, r))
        return U.mix('#8a8a8a', '#e2e2e2', U.smoothstep(2.0, 2.95, r))   # under the winding
    if n.z < -0.5:                                        # undersides
        return '#6a6a6a'
    return U.mix('#b4b4b4', '#d6d6d6', p.z / 9.0)         # rims


def build():
    L.reset_scene(seed=30)
    wood = L.pbr_material('wood', '#6b4a35', metallic=0.0, roughness=0.7, vertex_colors=True)
    copper = L.pbr_material('thread', '#c98d62', metallic=0.45, roughness=0.4, vertex_colors=True)
    glow = L.pbr_material('glow', '#dea584', metallic=0.0, roughness=0.5,
                          emissive='#c47a45', emissive_strength=0.8)

    body = flanges(wood)
    U.paint(body, wood_fn)
    L.rename(body, 'body')

    rotor = winding(copper)
    L.part(rotor, 'rotor', pivot=(0.0, 0.0, WIND_Z0))

    thread, tip = thread_end(glow)
    L.part(thread, 'glow_thread', pivot=tip)

    L.socket('socket_thread', tip, direction=(0, 0, 1))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('loom_spool'), budget='prop')
