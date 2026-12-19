"""crest_chip: function crest of the VMs, JITs and GPUs (sbpf, lean-svm-jit, sputnikvm,
solana-perf-libs, loom-1, solana).

A DIP chip, 1.8 m long (X) x 1.0 m deep x 0.3 m thick, standing on its 16 legs (8 a side)
on a plain wedge stand that tilts it 35 degrees back (front edge low), so its top face, not
its edge, faces the approaching player, who sees it from about the crest's own height. The
top face carries the half-moon pin-1 notch on its upper long edge and a round pin-1 dimple
(0.2 m) near its lower-left corner, painted darker. Each leg leaves the body side, bends
down and runs parallel-sided (0.09 m) to a square end on the stand. Wide chamfers catch a
highlight band around the near-black body. No markings, no part number.

Kind: prop (crest; ASSETS.md range 300-500 tris). Units: meters.
Origin: base centre (the mount point on a landmark's socket_crest): the centre of the
wedge's footprint, lowest point at y = 0. Size 1.80 x 1.08 x 1.23 m (W x H x D; the wedge is
1.66 wide, 1.08 deep and 0.76 tall at the back; the front legs reach 0.69 m in front of the
origin).
Front: glTF -Z (Blender +Y): the chip's top face, tilted toward the front; the notch is on
its upper edge and the dimple at the viewer's lower left. Mirror-symmetric apart from the
dimple.
Shading in the game: lambert (MeshLambertMaterial keeps colour and vertex colours).

Nodes (names the game can rely on):
  body   root, static, the whole crest: chip body and wedge (material `body`) and the 16
         legs (material `accent`). Two materials, so Three.js loads it as a Group of two
         meshes (body_1, body_2); InstancedMesh sets get one primitive each. Nothing animates.
Materials (2 -> 2 draw calls):
  body    '#ffffff', vertex colours = two-stop gradient #b8b8b8 (foot of the wedge) to
          #ffffff (upper edge of the chip), the dimple painted at half that, roughness 0.45.
          Tint: the crest colour '#2f3437'.
  accent  '#d8c9a8' pins, metallic 0.5, roughness 0.35 (metalness is dropped by Lambert;
          the legs carry a light vertex shade, darker toward their ends). Not tinted.
Triangles: 392 (chip body with notch and dimple 128, wedge 8, legs 16 x 16).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/crest_chip.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import bmesh  # noqa: E402
import bpy  # noqa: E402
import lib as L  # noqa: E402
import _m5_util as U  # noqa: E402
from mathutils import Vector  # noqa: E402

# chip frame: the chip as if it stood on the ground on its legs (leg ends at z = 0), front +Y
LEN, DEP, THK = 1.8, 1.0, 0.3       # chip body: X, Y, Z
Z_BODY = 0.24                       # underside of the body (the legs reach down to 0)
PITCH = 0.2                         # 8 legs a side, centred
LEG_W, LEG_T = 0.09, 0.04           # parallel-sided legs: width, strip thickness
CHAMFER = 0.08                      # body chamfer: a highlight band under Lambert
NOTCH_R, NOTCH_D = 0.22, 0.18       # pin-1 half-moon notch on the BACK long edge (upper, once tilted)
DIMPLE_R, DIMPLE_D = 0.10, 0.045    # pin-1 dimple (a shallow cone) near the front-left corner
DIMPLE_AT = (LEN * 0.5 - 0.27, DEP * 0.5 - 0.26)   # +X = the viewer's left, +Y = front (lower) edge
DIMPLE_SHADE = 0.5                  # vertex colour of the dimple, relative to the gradient
# stand
TILT = 35.0                         # the chip leans back this much (front edge low)
SLOPE = 0.66                        # the wedge's slope reaches +-SLOPE along the chip's depth axis
WEDGE_W = 1.66                      # wedge width (X): the 8-leg rows plus a small margin
TIP_Z = -0.008                      # leg ends sink this far into the stand
SIN, COS = math.sin(math.radians(TILT)), math.cos(math.radians(TILT))
Z_OFF = SLOPE * SIN                 # chip-frame origin height: the slope's front end is on the ground


def chip_z(p):
    """World point (after the tilt) -> height above the leg-end plane in the chip frame."""
    return p.y * SIN + (p.z - Z_OFF) * COS


def leg(name, x, side, material):
    """One DIP leg as a swept rectangle (16 tris): out of the body side, a mitred bend, then
    parallel-sided straight down to a square end on the stand. side = +1 front (+Y), -1 back.
    No end caps (one end is inside the body, the other inside the stand)."""
    y0 = side * (DEP * 0.5 - 0.06)              # starts inside the body
    y1 = side * (DEP * 0.5 + 0.07)              # bend line, outside the body
    zs = Z_BODY + 0.09                          # shoulder height (where it leaves the body)
    path = [(y0, zs), (y1, zs), (y1 + side * 0.02, TIP_Z)]
    verts, faces = [], []
    for i, (py, pz) in enumerate(path):
        # tangent from the neighbours, thickness offset perpendicular to it (mitred)
        a = Vector(path[max(i - 1, 0)])
        b = Vector(path[min(i + 1, len(path) - 1)])
        tan = (b - a).normalized()
        nrm = Vector((-tan.y, tan.x))
        if 0 < i < len(path) - 1:
            d_in = (Vector(path[i]) - a).normalized()
            d_out = (b - Vector(path[i])).normalized()
            nrm /= max(math.cos(0.5 * d_in.angle(d_out, 0.0)), 0.5)
        for sx, sn in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            off = nrm * (sn * LEG_T * 0.5)
            z = TIP_Z if i == len(path) - 1 else pz + off.y      # square end, flat on the stand
            verts.append((x + sx * LEG_W * 0.5, py + off.x, z))
    for i in range(len(path) - 1):
        b0, b1 = 4 * i, 4 * (i + 1)
        for k in range(4):
            j = (k + 1) % 4
            faces.append((b0 + k, b0 + j, b1 + j, b1 + k))
    obj = L.mesh_object(name, verts, faces, material)
    _point_out(obj, x, path)
    L.shade_flat(obj)
    return obj


def _point_out(obj, x, path):
    """Flip strip faces that point into the strip (toward its centre line)."""
    me = obj.data
    pts = [Vector((x, p[0], p[1])) for p in path]
    for poly in me.polygons:
        seg = min(range(len(pts) - 1),
                  key=lambda i: _dist_to_segment(poly.center, pts[i], pts[i + 1]))
        a, b = pts[seg], pts[seg + 1]
        ab = b - a
        foot = a + ab * max(0.0, min(1.0, (poly.center - a).dot(ab) / ab.length_squared))
        if poly.normal.dot(poly.center - foot) < 0:
            poly.flip()
    me.update()


def _dist_to_segment(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (a + ab * t - p).length


def _boolean(obj, cutter, transfer=False):
    mod = obj.modifiers.new('Cut', 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.solver = 'EXACT'
    if transfer:
        mod.material_mode = 'TRANSFER'
    mod.object = cutter
    L.apply_modifiers(obj)
    L.delete(cutter)


def chip_body(material, dimple_m):
    """Body box with the half-moon notch cut out of its top at the back edge, chamfered, then
    the pin-1 dimple (a shallow 10-sided cone) pressed into the top near the front-left
    corner. The dimple's faces get the marker material `dimple_m` (painted darker later)
    and its rim stays a hard edge, so its inside shades like a little bowl."""
    box = L.bevel_box('chip', (LEN, DEP, THK), location=(0.0, 0.0, Z_BODY), bevel_width=0.0,
                      material=material, origin='bottom')
    for m in list(box.modifiers):
        box.modifiers.remove(m)
    # notch: a 10-sided cylinder turned half a step, so no corner lies on the back face plane
    cut = L.cylinder('notch_cut', radius=NOTCH_R, depth=0.4, segments=10,
                     location=(0.0, -DEP * 0.5, Z_BODY + THK - NOTCH_D), rotation=(0.0, 0.0, 18.0),
                     material=material)
    _boolean(box, cut)
    L.bevel(box, width=CHAMFER, segments=1, angle=40.0)
    L.apply_modifiers(box)
    top = Z_BODY + THK
    cone = L.lathe('dimple_cut', [(0.0, top - DIMPLE_D), (DIMPLE_R, top), (DIMPLE_R, top + 0.2)],
                   segments=10, phase=18.0, material=dimple_m, smooth=False)
    cone.location = (DIMPLE_AT[0], DIMPLE_AT[1], 0.0)
    _boolean(box, cone, transfer=True)
    L.shade_smooth(box, angle=41.0, weighted=True)
    # the dimple's rim: hard, so the bowl does not blend into the top face
    me = box.data
    bm = bmesh.new()
    bm.from_mesh(me)
    dimple_idx = {i for i, m in enumerate(me.materials) if m is not None and m.name == dimple_m.name}
    for e in bm.edges:
        mats = {f.material_index in dimple_idx for f in e.link_faces}
        if len(mats) == 2:
            e.smooth = False
    bm.to_mesh(me)
    bm.free()
    me.update()
    return box


def wedge(name, material):
    """The stand: a chamfer-less right-triangle prism (8 tris) whose slope is the chip's
    leg-end plane, its foot on the ground, its back vertical."""
    yf, yb, h = SLOPE * COS, -SLOPE * COS, 2.0 * SLOPE * SIN
    verts = []
    for x in (-WEDGE_W * 0.5, WEDGE_W * 0.5):
        verts += [(x, yf, 0.0), (x, yb, h), (x, yb, 0.0)]
    faces = [(0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)]
    obj = L.mesh_object(name, verts, faces, material)
    bm = bmesh.new()                    # closed: let bmesh point every face outward
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    L.shade_flat(obj)
    return obj


def build():
    L.reset_scene(seed=3)
    body_m = U.body_material(roughness=0.45)
    pins_m = L.pbr_material('accent', '#d8c9a8', metallic=0.5, roughness=0.35)
    dimple_m = U.marker('dimple')

    parts = [chip_body(body_m, dimple_m)]
    for side in (1, -1):
        for i in range(8):
            x = (i - 3.5) * PITCH
            parts.append(leg('leg_%d_%d' % (side > 0, i), x, side, pins_m))
    chip = L.join(parts, 'chip')
    L.set_origin(chip, (0.0, 0.0, 0.0))                       # tilt about the leg-end plane centre
    chip.rotation_euler = (math.radians(-TILT), 0.0, 0.0)     # front edge down
    chip.location = (0.0, 0.0, Z_OFF)
    bpy.context.view_layer.update()                           # join() reads matrix_world
    body = L.join([chip, wedge('wedge', body_m)], 'body')

    L.triangulate()
    L.apply_all_transforms()
    U.paint_gradient(body, tinted=('body', '_dimple'),
                     other=lambda pos, n: U.grey(0.45 + 0.55 * chip_z(pos) / (Z_BODY + 0.1)))
    U.shade_marked(body, {'dimple': DIMPLE_SHADE})


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('crest_chip'), budget='prop')
