"""crest_lattice: function crest of the percolator cluster (risk-engine lattice, slab cells).

A 3 x 3 x 3 node lattice cube, 1.6 m across: 27 glowing gold nodes joined by 27 dark
struts (0.15 m, so they still read at 50 m), raised on a square pillar with a square foot.
The 8 corner nodes are big round beads, the 19 inner ones smaller joints that swallow the
strut ends, so the cube outline stays crisp. From the front it reads as a clean 3 x 3 grid
of lights, from anywhere else as a cube of lights.

Kind: prop (crest; ASSETS.md range 300-500 tris). Units: meters.
Origin: base centre (the mount point that sits on a landmark's socket_crest), lowest point
at y = 0. Front: glTF -Z (Blender +Y). Mirror-symmetric in the front view; the pillar turns a
corner to the front, so its foot spans 0.72 m in the front view.
Shading in the game: lambert (MeshLambertMaterial keeps colour, vertex colours, emissive).

Nodes (names the game can rely on):
  body   root, static: the 27 struts and the pillar; one material `body`.
  glow   the 27 nodes as one mesh with one material `glow`, child of body. Origin = the
         lattice centre, glTF (0, 1.02, 0). Pulse its material's emissiveIntensity (k 0.6
         in the file). Do not scale it: the beads would slide off the strut crossings.
Materials (2 -> 2 draw calls, one InstancedMesh each):
  body   '#ffffff', vertex colours = two-stop gradient #b8b8b8 (pillar foot) to #ffffff (top
         struts), roughness 0.6. Tint: the crest colour '#3b2a22'.
  glow   base '#a8741f' with emissive '#f2c14e' k 0.6: the accent nodes. Not tinted (the
         dark amber base lets the glow carry the colour, so they read #f2c14e gold under
         ACES instead of washing to cream).
Triangles: 498 (8 icosahedral corner beads x 20, 19 octahedral joints x 8, 27 struts x 6,
pillar 24).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/crest_lattice.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m5_util as U  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

R_CORNER = 0.21          # corner bead: icosahedron circumradius (about 0.38 m across)
R_JOINT = 0.17           # the 19 inner nodes: octahedral joints, vertices along the struts
HALF = 0.60              # node centre offset from the lattice centre: 1.62 m outer size
STRUT = 0.15             # strut triangle side
POST_TOP = 0.42          # the pillar rises into the bottom-centre joint's centre
CENTER_Z = POST_TOP + HALF


def beads(name, centres, material):
    """The 27 nodes in one smooth-shaded mesh: the 8 corners are round icosahedra (20 tris),
    the edge, face and centre nodes smaller octahedral joints (8 tris) whose vertices meet
    the struts. Corners dominate, so the cube outline stays crisp and round-cornered."""
    import bmesh
    bm = bmesh.new()
    for (cx, cy, cz) in centres:
        dx, dy, dz = cx, cy, cz - CENTER_Z
        corner = abs(dx) > 1e-6 and abs(dy) > 1e-6 and abs(dz) > 1e-6
        if corner:
            # turn the icosahedron so an upper-ring vertex points at the front: each corner
            # bead (and so the emblem) is then mirror-symmetric in the front view
            tmp = bmesh.new()
            bmesh.ops.create_icosphere(tmp, subdivisions=1, radius=R_CORNER)
            v = max(tmp.verts, key=lambda q: (0.1 * R_CORNER < q.co.z < 0.9 * R_CORNER, q.co.y))
            spin = math.pi / 2 - math.atan2(v.co.y, v.co.x)
            bmesh.ops.create_icosphere(bm, subdivisions=1, radius=R_CORNER,
                                       matrix=Matrix.Translation((cx, cy, cz))
                                       @ Matrix.Rotation(spin, 4, 'Z'))
            tmp.free()
        else:
            r = R_JOINT
            vs = [bm.verts.new((cx + x * r, cy + y * r, cz + z * r))
                  for x, y, z in ((1, 0, 0), (0, 1, 0), (-1, 0, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]
            for k in range(4):
                a, c = vs[k], vs[(k + 1) % 4]
                bm.faces.new((a, c, vs[4]))
                bm.faces.new((c, a, vs[5]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = L.link(bpy.data.objects.new(name, me))
    L.set_material(obj, material)
    L.shade_smooth(obj, angle=180.0)
    return obj


def struts(name, lines, side, material):
    """Triangular struts (3 quads, no caps: the ends hide inside the end beads). Horizontal
    ones point their apex up, so their two lit faces look up-front and up-back; vertical ones
    turn a flat face to the front."""
    c = side / math.sqrt(3.0)                                   # corner distance from the axis
    verts, faces, axes = [], [], []
    for p0, p1, axis in lines:
        if axis == 2:      # vertical: cross axes (x, y), flat face toward +Y
            u, v, corners = 0, 1, [(0.0, -c), (0.866 * c, 0.5 * c), (-0.866 * c, 0.5 * c)]
        else:              # horizontal: cross axes (other horizontal, z), apex up
            u, v, corners = (1 if axis == 0 else 0), 2, [(0.0, c), (0.866 * c, -0.5 * c),
                                                         (-0.866 * c, -0.5 * c)]
        b = len(verts)
        for p in (p0, p1):
            for du, dv in corners:
                q = list(p)
                q[u] += du
                q[v] += dv
                verts.append(tuple(q))
        for k in range(3):
            j = (k + 1) % 3
            faces.append((b + k, b + j, b + 3 + j, b + 3 + k))
            axes.append((p0, axis))
    obj = L.mesh_object(name, verts, faces, material)
    me = obj.data
    for poly, (p0, axis) in zip(me.polygons, axes):            # point every quad away from its axis
        to_axis = Vector(p0) - poly.center
        to_axis[axis] = 0.0
        if poly.normal.dot(to_axis) > 0:
            poly.flip()
    me.update()
    L.shade_flat(obj)
    return obj


def build():
    L.reset_scene(seed=11)
    body_m = U.body_material(roughness=0.6)
    glow_m = L.pbr_material('glow', '#a8741f', metallic=0.0, roughness=0.45,
                            emissive='#f2c14e', emissive_strength=0.6)

    steps = (-HALF, 0.0, HALF)
    centres = [(x, y, CENTER_Z + z) for x in steps for y in steps for z in steps]

    # --- struts: 27 full-length lines, 9 along each axis, from end bead to end bead
    lines = []
    for axis in range(3):
        u, v = [(1, 2), (0, 2), (0, 1)][axis]
        for a in steps:
            for b in steps:
                p0, p1 = [0.0, 0.0, CENTER_Z], [0.0, 0.0, CENTER_Z]
                for p in (p0, p1):
                    p[u] += a
                    p[v] += b
                p0[axis] -= HALF
                p1[axis] += HALF
                lines.append((tuple(p0), tuple(p1), axis))
    bars = struts('struts', lines, STRUT, body_m)

    # --- pillar: a square foot, a short chamfer and a straight, slightly tapered shaft into
    #     the bottom-centre joint (a corner to the front: the widest stance in the front view);
    #     open at both ends: the foot sits on the landmark and the top is inside the joint
    post = L.lathe('post', [(0.36, 0.0), (0.36, 0.06), (0.13, 0.13), (0.10, POST_TOP)], segments=4,
                   phase=0.0, material=body_m, smooth=False, cap=False)
    body = L.join([bars, post], 'body')

    # --- glowing beads
    glow = beads('glow', centres, glow_m)
    L.part(glow, 'glow', pivot=(0.0, 0.0, CENTER_Z))
    L.parent(glow, body)

    L.triangulate()
    L.apply_all_transforms()
    U.paint_gradient(body)


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('crest_lattice'), budget='prop')
