"""crest_neuron: function crest of ML (rbm, keras-rl, weight-loss).

A glowing round soma on a thick axon stalk that stands on three short splayed axon-terminal
toes, with three chunky dendrites sweeping up and out of its upper half: each flares out
of the soma, tapers gently and ends in a short, blunt Y-fork, every process capped flat
and at least 0.12 m thick, so it reads as soft organic arms, not antlers or thorns. Two
dendrites (and toes) reach to the front left and front right, the third rises (and stands)
behind, so the front view is symmetric.

Kind: prop (crest; ASSETS.md range 300-500 tris). Units: meters.
Origin: base centre (the mount point on a landmark's socket_crest): the axon's foot between
the three toes, lowest point at y = 0. Front: glTF -Z (Blender +Y). Size 1.67 x 1.99 x 1.31 m.
Shading in the game: lambert (MeshLambertMaterial keeps colour, vertex colours, emissive).

Nodes (names the game can rely on):
  body   root, static: axon, toes, the three dendrites and their forks; material `body`.
  glow   the soma, one mesh with one material `glow`, child of body. Origin = the soma's
         centre, glTF (0, 0.92, 0). Pulse its material's emissiveIntensity (k 0.6 in the
         file); a scale pulse about the origin also works (the dendrites and the axon start
         inside the soma).
Materials (2 -> 2 draw calls, one InstancedMesh each):
  body   '#ffffff', vertex colours = two-stop gradient #b8b8b8 (toes) to #ffffff (fork
         tips), roughness 0.5. Tint: the crest colour '#e2a8c8'.
  glow   base '#e2a8c8' with emissive '#e2a8c8' k 0.6, so the soma reads brighter than the
         tinted body. Not tinted.
Triangles: 456 (soma 120; body 336: dendrites 3 x 52, forks 6 x 16, axon 36, toes 3 x 16).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/crest_neuron.py -- [out.gltf]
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
from mathutils import Vector  # noqa: E402

SOMA_Z, SOMA_R = 0.92, 0.36          # soma centre height and radius
AZIMUTHS = (30.0, 150.0, 270.0)      # dendrites and toes: front left, front right (viewer), back
# dendrite path in its own radial plane, relative to the soma centre: (distance from the axis,
# height). The first point sits inside the soma with a wide ring: the flared join.
DEND_R = 0.16
PATH = [(0.18, 0.126), (0.32, 0.22), (0.50, 0.40), (0.64, 0.64), (0.74, 0.88)]
RADII = [1.3, 1.0, 0.85, 0.7, 0.5]  # flare inside the soma, then a gentle taper to 0.08 m
FORK_LEN, FORK_ANGLE = 0.22, 32.0    # each tip splits into two short blunt branches
FORK_R, FORK_RADII = 0.075, [1.0, 0.8]   # 0.075 -> 0.06 m, capped round ends
AXON_R = 0.14
TOE_R, TOE_RADII = 0.08, [1.0, 0.85]     # splayed axon-terminal toes, capped
TOE_FROM, TOE_TO = (0.0, 0.20), (0.44, 0.07)   # (distance from the axis, height)


def radial(r, h, az_deg, z0=0.0):
    a = math.radians(az_deg)
    return Vector((r * math.cos(a), r * math.sin(a), z0 + h))


def drop_caps(obj, inside):
    """Delete end-cap faces (curve caps come as triangle fans) whose centre satisfies
    inside(point): caps that are hidden inside the soma, a dendrite tip or the axon."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    dead = [f for f in bm.faces if len(f.verts) != 4 and inside(f.calc_center_median())]
    bmesh.ops.delete(bm, geom=dead, context='FACES_ONLY')
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def tube(name, points, radius, radii, material):
    """A capped 6-sided tube through `points`, one span between control points."""
    return L.curve_to_mesh(name, [tuple(p) for p in points], radius=radius, radii=radii,
                           resolution=1, bevel_resolution=1, material=material, caps=True)


def dendrite(i, az, material):
    """One dendrite with a blunt Y-fork at its tip. The fork opens in the plane of the tip
    direction and the X axis, so every fork shows as a Y from the front."""
    soma = Vector((0.0, 0.0, SOMA_Z))
    pts = [radial(r, h, az, SOMA_Z) for r, h in PATH]
    dend = tube('dendrite%d' % i, pts, DEND_R, RADII, material)
    drop_caps(dend, lambda c: (c - soma).length < SOMA_R)
    d = (pts[-1] - pts[-2]).normalized()
    x = Vector((1.0, 0.0, 0.0))
    s = (x - x.dot(d) * d).normalized()
    start = pts[-1] - d * 0.04
    parts = [dend]
    for k, sign in enumerate((1.0, -1.0)):
        b = (d * math.cos(math.radians(FORK_ANGLE)) + s * (sign * math.sin(math.radians(FORK_ANGLE))))
        fork = tube('fork%d_%d' % (i, k), [start, start + b * FORK_LEN], FORK_R, FORK_RADII, material)
        drop_caps(fork, lambda c: (c - start).length < FORK_R)
        parts.append(fork)
    return parts


def toe(i, az, material):
    a = radial(TOE_FROM[0], TOE_FROM[1], az)
    b = radial(TOE_TO[0], TOE_TO[1], az)
    obj = tube('toe%d' % i, [a, b], TOE_R, TOE_RADII, material)
    return drop_caps(obj, lambda c: (c - a).length < TOE_R)


def build():
    L.reset_scene(seed=12)
    body_m = U.body_material(roughness=0.5)
    glow_m = L.pbr_material('glow', '#e2a8c8', metallic=0.0, roughness=0.35,
                            emissive='#e2a8c8', emissive_strength=0.6)

    # the toes stand on the ground: lift them so their lowest point is exactly y = 0
    toes = [toe(i, az, body_m) for i, az in enumerate(AZIMUTHS)]
    low = min((t.matrix_world @ v.co).z for t in toes for v in t.data.vertices)
    for t in toes:
        for v in t.data.vertices:
            v.co.z -= low
        t.data.update()
    # the axon: a gently curved stalk from between the toes up into the soma (both ends hidden;
    # its first span is vertical, so its foot ring lies flat on the ground)
    axon = L.curve_to_mesh('axon', [(0.0, 0.0, 0.0), (0.0, 0.0, 0.2), (0.0, 0.03, 0.52),
                                    (0.0, 0.0, SOMA_Z)],
                           radius=AXON_R, radii=[1.15, 1.0, 0.9, 1.0], resolution=1, bevel_resolution=1,
                           material=body_m, caps=False)
    parts = toes + [axon]
    for i, az in enumerate(AZIMUTHS):
        parts += dendrite(i, az, body_m)
    body = L.join(parts, 'body')

    # the soma: a 12 x 6 sphere built as a lathe, with explicit face order (bmesh's
    # create_uvsphere orders its faces differently from one Blender run to the next), its
    # quads split on a fixed diagonal: both keep the rebuild byte-identical
    ring = [(SOMA_R * math.sin(math.radians(a)), -SOMA_R * math.cos(math.radians(a)))
            for a in range(0, 181, 30)]
    soma = L.lathe('glow', ring, segments=12, location=(0.0, 0.0, SOMA_Z), material=glow_m,
                   smooth=True, angle=60.0)
    bm = bmesh.new()
    bm.from_mesh(soma.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='FIXED', ngon_method='EAR_CLIP')
    bm.to_mesh(soma.data)
    bm.free()
    soma.data.update()
    L.part(soma, 'glow', pivot=(0.0, 0.0, SOMA_Z))
    L.parent(soma, body)

    L.triangulate()
    L.apply_all_transforms()
    U.paint_gradient(body)


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('crest_neuron'), budget='prop')
