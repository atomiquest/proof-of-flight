"""turbine_leader: the block leader of the repo turbine (hero, The Loom era).

turbine's leader fans 64 shreds down a two-tier tree of 200 relays. A turbine-like emitter, so the
repo name reads: a glowing core orb held between a copper top cap and a copper keel cone and
caged by three copper prongs (left, right, back) that grip it from the cap like a gem setting; a
copper iris on the core's front (the emitter face) hung from an elbow bracket; a 12-blade
turbine wheel (swept, steeply pitched blades, alternately light and dark so the spin strobes from
any angle) spinning horizontally just under the core; and a chunky rounded frame ring (a
superellipse, sides upright past the blade tips) standing across the front like an emblem,
studded with ten relay bosses, so the leader reads as facing the player. No logo or lettering.

Kind: hero, 3,780 tris (ASSETS range 3,000-4,000), 3 materials, 3 draw calls. Units: metres.
Size: rotor 10.0 m across (blade tips at r 5.0), 8.0 m tall (top of the crest mount), the frame
ring 12.95 m wide; overall 12.95 (X) x 8.0 (Y) x 9.72 (Z) m.
Origin: base centre: the keel tip and the keel mount's floor, the lowest points, are on y = 0.
The game floats it at y = 20.
Front: -Z in the game (Blender +Y): the iris and socket_emit face front; the frame ring
stands in the Three.js XY plane, framing the core for the approaching player.

Nodes (Three.js names; positions in metres; all are children of the scene root):
  base         static: keel cone, top cap, the three cage prongs (0.32 x 0.28 m, tapering to
               0.25 x 0.22 m), the frame ring (superellipse, section 0.75 m in its plane x
               0.8 m deep) with ten relay studs on its front face, the iris on its elbow bracket
               (0.28 m), crest mount, finial and keel mount. One material (body), so it is a
               Mesh.
  rotor        the turbine wheel: hub ring and 12 blades, one material (blade). Origin on the
               axis at the wheel's mid-plane, (0, 3.0, 0); spin rotor.rotation.y (local +Y).
               The blades pitch 50 degrees at the hub and 57-58 degrees from mid-span out, with
               a 1.5 m mid-span chord, so seen edge-on from the front they are a row of fins
               about 1.26 m tall; every other blade is painted darker (#9a9284), so the rotation
               strobes from the front as well as from below. Its swept envelope clears the frame
               ring by 0.47 m, the prongs by 0.28 m, the iris by 0.2 m and the keel by 0.42 m.
  glow_core    the core orb (r 1.45), one material (glow). Origin = its centre, (0, 4.45, 0).
               Pulse glow_core.material.emissiveIntensity (1 in the file; the k 0.9 is in the
               emissive colour) and/or glow_core.scale up to 1.13: the prongs, the iris and its
               bracket stay outside r 1.66 around the centre (the cap and keel hold the orb's
               top and bottom, so those may overlap it).
  socket_emit  in front of the core and its iris, (0, 4.45, -1.92); local -Z points front, out
               of the emitter, +Y up: spawn the shreds here (they fly toward the player).
  socket_crest the top of the crest mount, (0, 8.0, 0), oriented like the model.

Materials (3):
  body   #ffffff, metallic 0.35, roughness 0.45, vertex colours: the two-stop gradient #b8b8b8
         (keel tip) to #ffffff (top), darker where the copper hugs the core (painted occlusion
         that frames the glow) and in two grooves; the prongs darker where they leave the cap
         (contact shadow: the game has no shadow maps); relay studs #6f6f6f. Tinted by the game to
         copper #dea584 (tint key `body`).
  blade  #e9e2d2, metallic 0.1, roughness 0.45, vertex colours: dark at the hub (#8f887c,
         ramping to #ffffff from r 1.6 to 3.0 m, so the orb's outline separates from the fan)
         and every other blade x #9a9284.
  glow   base #3a342a (so the emission, not the lighting, defines the orb), emissive #fff3cf
         at k 0.9 (written into emissiveFactor, no KHR_materials_emissive_strength).

Run: blender -b --factory-startup --python-exit-code 1 \\
       --python tools/blender/models/turbine_leader.py -- [out.gltf]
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
import _m6_util as U  # noqa: E402
from mathutils import Vector  # noqa: E402

TOP = 8.0
ROTOR_Z = 3.0              # turbine mid-plane
CORE_Z, CORE_R = 4.45, 1.45
PULSE = 1.13               # glow_core.scale may pulse up to this
RING_AX, RING_AZ, RING_ZC = 6.1, 3.6, 3.98    # frame centre line: half width, half height, centre
RING_U, RING_V = 0.375, 0.4                   # frame section half extents: in its plane, depth
RING_P = 2.8                                  # superellipse exponent of the frame (2 = ellipse)
IRIS_Y, IRIS_R = 1.62, 0.8
CAGE_R = 1.84              # the prongs' centre line: radius around the core centre
# the prongs' inner faces (half width 0.16, flat faces sagging 0.014 between rings) clear the pulsed core
assert CAGE_R - 0.16 - 0.014 > CORE_R * PULSE + 0.02
SEG = 24


def grad(z):
    return U.mix('#b8b8b8', '#ffffff', z / TOP)


def base_fn(p, n, m):
    """Gradient, darkened where the copper hugs the core (painted occlusion that frames the
    glow) and in the grooves of the keel and cap."""
    col = grad(p.z)
    r = p.xy.length
    d = (p - Vector((0.0, 0.0, CORE_Z))).length - CORE_R
    if d < 0.9 and r < 1.35:
        col = U.mix(col, '#6f6f6f', 0.6 * (1.0 - U.smoothstep(0.0, 0.9, d)))
    if r < 1.4 and (1.7 < p.z < 2.0 or 6.38 < p.z < 6.62):
        col = U.mix(col, '#7a7a7a', 0.5)
    return col


def ring_pts(r, z, n=SEG, phase=0.0):
    return U.place(U.circle(r, n, phase), U.at_z(z))


def revolve(name, prof, material, n=SEG, closed_loop=False, top_pole=None, bottom_pole=None):
    """Surface of revolution from (r, z) points walked CCW in the (r, z) half plane (outward
    normals). Optional poles close the ends with fans; closed_loop joins the last ring to the
    first (a torus-like ring)."""
    m = U.Mesh()
    rings = [m.ring(ring_pts(r, z, n)) for r, z in prof]
    m.loft(rings + ([rings[0]] if closed_loop else []))
    if bottom_pole is not None:
        m.fan(rings[0], (0.0, 0.0, bottom_pole), flip=True)
    if top_pole is not None:
        m.fan(rings[-1], (0.0, 0.0, top_pole))
    return m.object(name, material)


# ---------------------------------------------------------------------------
# base (body)
# ---------------------------------------------------------------------------

def keel(body):
    prof = [(0.3, 0.22), (0.75, 0.95), (1.05, 1.72), (1.0, 1.82), (1.12, 1.92), (1.18, 2.35),
            (1.1, 2.75), (0.9, 3.0), (0.7, 3.15), (0.42, 3.3)]
    obj = revolve('keel', prof, body, bottom_pole=0.0, top_pole=3.34)
    L.shade_smooth(obj, angle=48.0)
    return obj


def cap(body):
    """The top cap; its crown stays under the frame ring's top bar (inner edge 7.205 m)."""
    prof = [(0.38, 5.62), (0.8, 5.76), (1.25, 6.15), (1.3, 6.42), (1.22, 6.52), (1.18, 6.6),
            (1.0, 6.84), (0.62, 7.02), (0.42, 7.08)]
    obj = revolve('cap', prof, body, bottom_pole=5.58, top_pole=7.1)
    L.shade_smooth(obj, angle=48.0)
    return obj


def ring_point(t):
    """Centre line of the frame ring at parameter t (radians): a superellipse (exponent RING_P)
    in the XZ plane, so its sides stay upright past the blade tips instead of pinching in."""
    c, s = math.cos(t), math.sin(t)
    return Vector((RING_AX * math.copysign(abs(c) ** (2.0 / RING_P), c), 0.0,
                   RING_ZC + RING_AZ * math.copysign(abs(s) ** (2.0 / RING_P), s)))


def frame_ring(body):
    """The frame in the XZ plane (facing front): a superellipse band, chamfered section 0.75
    (in its plane) x 0.8 m (deep)."""
    n = 44
    m = U.Mesh()
    rings = []
    sec = [(u * RING_U, v * RING_V) for (u, v) in [(1, -0.7), (1, 0.7), (0.7, 1), (-0.7, 1), (-1, 0.7),
                                                    (-1, -0.7), (-0.7, -1), (0.7, -1)]]
    for i in range(n):
        t = 2.0 * math.pi * i / n
        c = ring_point(t)
        tan = (ring_point(t + 1e-4) - ring_point(t - 1e-4)).normalized()
        nrm = tan.cross(Vector((0.0, 1.0, 0.0))).normalized()          # in its plane
        rings.append(m.ring([c + nrm * u + Vector((0.0, 1.0, 0.0)) * v for (u, v) in sec]))
    m.loft(rings + [rings[0]])
    bmesh.ops.recalc_face_normals(m.bm, faces=m.bm.faces[:])
    obj = m.object('frame', body)
    L.shade_smooth(obj, angle=50.0)
    return obj


def studs(body):
    """Ten relay studs on the frame ring's front face (hex bosses 0.4 m across, 0.14 m proud),
    echoing the ring of relay dots the game places around the leader."""
    m = U.Mesh()
    for k in range(10):
        c = ring_point(math.radians(36.0 * k))
        x, z = c.x, c.z
        hexa = U.circle(0.2, 6, 30.0)
        lo = m.ring([(x + u, RING_V - 0.04, z + v) for (u, v) in hexa])
        hi = m.ring([(x + u, RING_V + 0.14, z + v) for (u, v) in hexa])
        m.loft([lo, hi])
        m.cap(hi)
    bmesh.ops.recalc_face_normals(m.bm, faces=m.bm.faces[:])
    obj = m.object('studs', body)
    L.shade_flat(obj)
    U.paint(obj, lambda p, n, mm: '#6f6f6f')
    return obj


def prongs(body):
    """The cage: three copper prongs (left, right, back) that leave the cap's underside and
    grip the core like a gem setting, tapering to claw tips just above the rotor hub. Their
    centre line runs CAGE_R from the core centre, so the faces stay outside r 1.66 (glow_core
    pulsing to x1.13)."""
    m = U.Mesh()
    hexa = [(0.16, 0.0), (0.08, 0.14), (-0.08, 0.14), (-0.16, 0.0), (-0.08, -0.14), (0.08, -0.14)]
    thetas = [25.0 + 15.0 * k for k in range(7)]                  # polar angle from the top
    scales = [1.0 - 0.22 * k / 6 for k in range(7)]
    for az in (0.0, 180.0, 270.0):
        a = math.radians(az)
        c, s = math.cos(a), math.sin(a)
        pts = []
        for th in thetas:
            rho, z = CAGE_R * math.sin(math.radians(th)), CORE_Z + CAGE_R * math.cos(math.radians(th))
            pts.append((rho * c, rho * s, z))
        m.sweep(pts, hexa, up=(-s, c, 0.0), scales=scales, caps=(False, True))
    obj = m.object('prongs', body)
    L.shade_smooth(obj, angle=40.0)
    # contact shadow where they leave the cap's (occluded) underside; the claws below catch the light
    U.paint(obj, lambda p, n, mm: U.mix(grad(p.z), '#7a7a7a', 0.45 * U.smoothstep(5.3, 6.0, p.z)))
    return obj


def iris(body):
    """The emitter's copper iris: a flat ring standing in front of the core (outside the pulsed
    orb), hung from an elbow bracket that leaves the cap's underside. (No bracket from below:
    between the rotor hub's top and the pulsed orb there is no room for a 0.26 m bar.)"""
    m = U.Mesh()
    rings = []
    for r, dy in ((IRIS_R - 0.13, -0.05), (IRIS_R + 0.13, -0.05), (IRIS_R + 0.11, 0.07),
                  (IRIS_R - 0.11, 0.07)):
        rings.append(m.ring([(x, IRIS_Y + dy, CORE_Z + z) for (x, z) in U.circle(r, SEG)]))
    m.loft(rings + [rings[0]])
    bmesh.ops.recalc_face_normals(m.bm, faces=m.bm.faces[:])
    obj = m.object('iris', body)
    L.shade_smooth(obj, angle=50.0)
    br = U.Mesh()
    sq = [(0.14, 0.14), (-0.14, 0.14), (-0.14, -0.14), (0.14, -0.14)]
    br.sweep([(0.0, 0.9, 6.15), (0.0, 1.57, 5.95), (0.0, IRIS_Y, CORE_Z + IRIS_R + 0.02)], sq, up=(1, 0, 0))
    brackets = br.object('iris_bracket', body)
    L.shade_smooth(brackets, angle=40.0)
    return [obj, brackets]


def mounts(body):
    top = L.bevel_box('crest_mount', (1.05, 1.05, 0.6), location=(0.0, 0.0, TOP - 0.6), bevel_width=0.08,
                      segments=1, material=body, origin='bottom')
    post = L.cylinder('finial', radius=0.22, depth=0.45, segments=10, location=(0.0, 0.0, 6.98),
                      material=body)
    foot = L.bevel_box('keel_mount', (0.95, 0.95, 0.5), location=(0.0, 0.0, 0.0), bevel_width=0.06,
                       segments=1, material=body, origin='bottom')
    return [top, post, foot]


def core_orb(glow):
    """The core: a 22 x 12 sphere built from rings and two pole fans (the same deterministic
    construction as the other surfaces of revolution), tilted a little so that no normal
    component is exactly 0 (a +-0.0 sign flip would reorder the exported indices)."""
    prof = [(CORE_R * math.sin(math.pi * k / 12), -CORE_R * math.cos(math.pi * k / 12)) for k in range(1, 12)]
    obj = revolve('core', prof, glow, n=22, bottom_pole=-CORE_R, top_pole=CORE_R)
    L.shade_smooth(obj, angle=80.0)
    obj.location = (0.0, 0.0, CORE_Z)
    obj.rotation_euler = (math.radians(7.0), math.radians(5.0), math.radians(3.3))
    return obj


# ---------------------------------------------------------------------------
# rotor (blade)
# ---------------------------------------------------------------------------

def blade(i, mat):
    """One swept, twisted blade from the hub (r 1.85) to the shroud (r 4.86, tips at r 5.0),
    steeply pitched so its edge-on fin reads from the front."""
    th = math.radians(30.0 * i)
    radial = Vector((math.cos(th), math.sin(th), 0.0))
    tangent = Vector((-math.sin(th), math.cos(th), 0.0))
    up = Vector((0.0, 0.0, 1.0))
    stations = [(1.85, 0.95, 50.0, 0.0), (2.6, 1.25, 53.0, 0.15), (3.45, 1.5, 57.0, 0.4),
                (4.25, 1.4, 58.0, 0.68), (4.86, 1.05, 58.0, 0.9)]        # r, chord, pitch, sweep
    t = 0.16
    m = U.Mesh()
    rings = []
    for r, chord, pitch, sweep in stations:
        b = math.radians(pitch)
        cv = tangent * math.cos(b) + up * math.sin(b)            # chord direction
        tv = -tangent * math.sin(b) + up * math.cos(b)           # thickness direction
        centre = radial * r - tangent * sweep + up * ROTOR_Z
        sec = [(0.5, 0.0), (0.17, 0.5), (-0.33, 0.4), (-0.5, 0.0), (-0.33, -0.4), (0.17, -0.5)]
        rings.append(m.ring([centre + cv * (u * chord) + tv * (v * t) for (u, v) in sec]))
    m.loft(rings)
    m.cap(rings[0])
    m.cap(rings[-1])
    bmesh.ops.recalc_face_normals(m.bm, faces=m.bm.faces[:])
    obj = m.object('blade%d' % i, mat)
    L.shade_smooth(obj, angle=55.0)
    tone = '#ffffff' if i % 2 == 0 else '#9a9284'               # every other blade darker: strobe
    U.paint(obj, lambda p, n, mm: U.mul(tone, hub_shade(p)))
    return obj


def hub_shade(p):
    """Blade multiplier: dark at the hub, full colour from r 3.0 m out."""
    return U.mix('#8f887c', '#ffffff', U.smoothstep(1.6, 3.0, p.xy.length))


def rotor_parts(mat):
    hub_prof = [(1.55, ROTOR_Z - 0.3), (1.95, ROTOR_Z - 0.38), (2.07, ROTOR_Z - 0.22),
                (2.07, ROTOR_Z + 0.22), (1.95, ROTOR_Z + 0.38), (1.55, ROTOR_Z + 0.3)]
    hub = revolve('hub', hub_prof, mat, closed_loop=True)
    L.shade_smooth(hub, angle=50.0)
    U.paint(hub, lambda p, n, mm: hub_shade(p))
    return [hub] + [blade(i, mat) for i in range(12)]


def build():
    L.reset_scene(seed=5)
    body = L.pbr_material('body', '#ffffff', metallic=0.35, roughness=0.45, vertex_colors=True)
    blade_mat = L.pbr_material('blade', '#e9e2d2', metallic=0.1, roughness=0.45, vertex_colors=True)
    glow = L.pbr_material('glow', '#3a342a', metallic=0.0, roughness=0.6,
                          emissive='#fff3cf', emissive_strength=0.9)

    shell = [keel(body), cap(body), frame_ring(body)] + iris(body) + mounts(body)
    for part in shell:
        U.paint(part, base_fn)
    base = L.join(shell + [prongs(body), studs(body)], 'base')

    rotor = L.join(rotor_parts(blade_mat), 'rotor')
    L.part(rotor, 'rotor', pivot=(0.0, 0.0, ROTOR_Z))

    core = core_orb(glow)
    L.part(core, 'glow_core', pivot=(0.0, 0.0, CORE_Z))

    L.socket('socket_emit', (0.0, IRIS_Y + 0.3, CORE_Z), direction=(0, 1, 0))
    L.socket('socket_crest', (0.0, 0.0, TOP), direction=(0, 1, 0))

    L.triangulate()
    L.apply_all_transforms()
    return base


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('turbine_leader'), budget='hero')
