"""_m1_util: private helpers for the M1 batch scripts (glider, glider_compact, bug).

Not a model (build.sh only builds the ids it is given). Import from a model script with
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import _m1_util as U
after lib is importable. Everything here builds on tools/blender/lib.py.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import lib as L  # noqa: E402


def sync():
    bpy.context.view_layer.update()


# --------------------------------------------------------------------------
# colour
# --------------------------------------------------------------------------

def _srgb(h):
    h = h.lstrip('#')
    return [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]


def mix(c0, c1, t):
    """Mix two sRGB hex colours (t clamped to 0..1); returns a hex string."""
    t = max(0.0, min(1.0, t))
    a, b = _srgb(c0), _srgb(c1)
    return '#%02x%02x%02x' % tuple(int(round((x + (y - x) * t) * 255.0)) for x, y in zip(a, b))


def paint(obj, fn):
    """Fill the 'Col' colour attribute (COLOR_0) per face corner with fn(world_pos,
    world_normal) -> colour, where the normal is the corner's shading (split) normal, so
    smooth surfaces get smooth colour. Bakes obj's modifiers first. A constant colour is
    accepted too (paint joined parts white so a multi-material node keeps its colours)."""
    L.apply_modifiers(obj)
    sync()
    me = obj.data
    mw = obj.matrix_world.copy()
    nm = mw.to_3x3().inverted().transposed()
    me.calc_normals_split()
    attr = me.color_attributes.get(L.VC_LAYER)
    if attr is None:
        attr = me.color_attributes.new(L.VC_LAYER, 'BYTE_COLOR', 'CORNER')
    names = [a.name for a in me.color_attributes]
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = names.index(L.VC_LAYER)
    const = None if callable(fn) else L.lin(fn)
    for loop in me.loops:
        if const is not None:
            attr.data[loop.index].color = const
            continue
        p = mw @ me.vertices[loop.vertex_index].co
        n = (nm @ loop.normal).normalized()
        attr.data[loop.index].color = L.lin(fn(p, n))
    return attr


# --------------------------------------------------------------------------
# geometry builders
# --------------------------------------------------------------------------

def sheet(name, pts, nrm, thickness, material=None, open_sides=(), flip_x=False):
    """Closed thick sheet from a grid of mid-surface points pts[i][j] (i along u, j along v)
    and unit offset directions nrm[i][j]. The top side (pts + nrm * t/2) faces along nrm,
    which must agree with dP/du x dP/dv. thickness: a number, or a grid t[i][j] of per-point
    thicknesses (a tapered shell). open_sides: any of 'u0', 'u1', 'v0', 'v1' left open
    (e.g. the root edge 'u0' on the mirror plane, welded by L.mirror). flip_x builds the
    mirror image (x negated, winding reversed)."""
    nu, nv = len(pts), len(pts[0])
    verts = []
    for sgn in (1.0, -1.0):
        for i in range(nu):
            for j in range(nv):
                h = 0.5 * (thickness[i][j] if isinstance(thickness, (list, tuple)) else thickness)
                p = Vector(pts[i][j]) + Vector(nrm[i][j]) * (sgn * h)
                verts.append((-p.x if flip_x else p.x, p.y, p.z))

    def T(i, j):
        return i * nv + j

    def B(i, j):
        return nu * nv + i * nv + j
    faces = []
    for i in range(nu - 1):
        for j in range(nv - 1):
            faces.append((T(i, j), T(i + 1, j), T(i + 1, j + 1), T(i, j + 1)))
            faces.append((B(i, j), B(i, j + 1), B(i + 1, j + 1), B(i + 1, j)))
    if 'v0' not in open_sides:
        for i in range(nu - 1):
            faces.append((B(i, 0), B(i + 1, 0), T(i + 1, 0), T(i, 0)))
    if 'v1' not in open_sides:
        j = nv - 1
        for i in range(nu - 1):
            faces.append((T(i, j), T(i + 1, j), B(i + 1, j), B(i, j)))
    if 'u0' not in open_sides:
        for j in range(nv - 1):
            faces.append((B(0, j + 1), B(0, j), T(0, j), T(0, j + 1)))
    if 'u1' not in open_sides:
        i = nu - 1
        for j in range(nv - 1):
            faces.append((B(i, j), B(i, j + 1), T(i, j + 1), T(i, j)))
    if flip_x:
        faces = [tuple(reversed(f)) for f in faces]
    return L.mesh_object(name, verts, faces, material)


def loft(name, sections, material=None, cap_start=True, cap_end=True):
    """Solid through closed cross-section loops (same point count each), in order.
    End loops are capped with n-gons; face normals are made consistent and outward."""
    n = len(sections[0])
    verts = [tuple(p) for sec in sections for p in sec]
    faces = []
    for k in range(len(sections) - 1):
        for i in range(n):
            a, b = k * n + i, k * n + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    if cap_start:
        faces.append(tuple(range(n)))
    if cap_end:
        base = (len(sections) - 1) * n
        faces.append(tuple(base + i for i in range(n)))
    obj = L.mesh_object(name, verts, faces, material)
    outward(obj)
    return obj


def prism(name, outline, z0, z1, material=None):
    """Vertical prism from a plan outline [(x, y), ...] between heights z0 < z1."""
    n = len(outline)
    verts = [(x, y, z0) for x, y in outline] + [(x, y, z1) for x, y in outline]
    faces = [tuple(range(n)), tuple(n + i for i in range(n))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    obj = L.mesh_object(name, verts, faces, material)
    outward(obj)
    return obj


def ring_form(name, rings, segments=16, material=None, phase=90.0):
    """Closed smooth form from horizontal elliptical rings, bottom to top. rings: [(z, ax, by, yc),
    ...], each the ellipse x = ax cos t, y = yc + by sin t at height z; ax = by = 0 makes a pole
    at (0, yc, z) (use one at each end). With phase 90 every ring has a vertex on the front and
    the back, so the form is symmetric about x = 0. Built from plain lists: deterministic."""
    verts, idx = [], []
    for z, ax, by, yc in rings:
        if ax <= 1e-9:
            idx.append([len(verts)])
            verts.append((0.0, yc, z))
            continue
        ring = []
        for k in range(segments):
            t = math.radians(phase) + 2.0 * math.pi * k / segments
            ring.append(len(verts))
            verts.append((ax * math.cos(t), yc + by * math.sin(t), z))
        idx.append(ring)
    faces = []
    for lo, hi in zip(idx, idx[1:]):
        for k in range(segments):
            k1 = (k + 1) % segments
            if len(lo) == 1:
                faces.append((lo[0], hi[k1], hi[k]))
            elif len(hi) == 1:
                faces.append((lo[k], lo[k1], hi[0]))
            else:
                faces.append((lo[k], lo[k1], hi[k1], hi[k]))
    obj = L.mesh_object(name, verts, faces, material)
    outward(obj)
    return obj


def tube(name, p0, p1, r0, r1, sides=6, material=None, cap0=True, cap1=True, phase=0.0):
    """Straight tube from p0 (radius r0) to p1 (radius r1) with `sides` flat sides, each end
    capped with an n-gon or left open (cap0=False for an end buried inside a body). Sides are
    wound outward (no normal recalculation needed on the open tube)."""
    p0, p1 = Vector(p0), Vector(p1)
    ax = (p1 - p0).normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(ax.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    u = ax.cross(ref).normalized()
    v = ax.cross(u).normalized()              # (u, v, ax) is right-handed
    verts = []
    for p, r in ((p0, r0), (p1, r1)):
        for k in range(sides):
            t = math.radians(phase) + 2.0 * math.pi * k / sides
            verts.append(tuple(p + (u * math.cos(t) + v * math.sin(t)) * r))
    faces = [(k, (k + 1) % sides, sides + (k + 1) % sides, sides + k) for k in range(sides)]
    if cap0:
        faces.append(tuple(reversed(range(sides))))
    if cap1:
        faces.append(tuple(sides + k for k in range(sides)))
    return L.mesh_object(name, verts, faces, material)


def tapered_plate(name, outline, hinge_y, t_front, t_back, material=None, tol=1e-6):
    """Plate from a plan outline [(x, y), ...] centred on z = 0 that tapers from its hinge to its
    trailing edge: outline vertices on the hinge line y = hinge_y are t_front thick, all the others
    t_back. Top and bottom are single n-gons (one weighted normal each, so the slight twist of a
    non-planar taper never shows as a fold)."""
    n = len(outline)
    th = [t_front if abs(y - hinge_y) < tol else t_back for x, y in outline]
    verts = ([(x, y, -0.5 * t) for (x, y), t in zip(outline, th)] +
             [(x, y, 0.5 * t) for (x, y), t in zip(outline, th)])
    faces = [tuple(range(n)), tuple(n + i for i in range(n))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    obj = L.mesh_object(name, verts, faces, material)
    outward(obj)
    return obj


def outward(obj):
    """Make face winding consistent and pointing out of each closed part."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def transform_mesh(obj, matrix):
    """Bake a matrix into obj's mesh data (object transform untouched)."""
    obj.data.transform(matrix)
    obj.data.update()
    return obj


def mark_sharp(obj, pred):
    """Mark the edges for which pred(co_a, co_b) (object space) is true as sharp, so a crisp
    paper crease stays hard whatever the auto smooth angle. Returns how many were marked."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    n = 0
    for e in bm.edges:
        if pred(e.verts[0].co.copy(), e.verts[1].co.copy()):
            e.smooth = False
            n += 1
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return n


def smooth_gap(obj, lo, hi, weighted=True):
    """Auto smooth at the middle of the widest gap between the evaluated mesh's edge angles
    inside [lo, hi] degrees, so no edge sits near the smoothing angle (float noise never
    decides hard vs soft). Returns the angle used."""
    sync()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    me = ev.to_mesh()
    bm = bmesh.new()
    bm.from_mesh(me)
    angles = sorted(math.degrees(e.calc_face_angle(0.0)) for e in bm.edges if len(e.link_faces) == 2)
    bm.free()
    ev.to_mesh_clear()
    pts = [lo] + [a for a in angles if lo < a < hi] + [hi]
    a, b = max(zip(pts, pts[1:]), key=lambda ab: ab[1] - ab[0])
    angle = 0.5 * (a + b)
    L.shade_smooth(obj, angle=angle, weighted=weighted)
    return angle


# --------------------------------------------------------------------------
# inspection
# --------------------------------------------------------------------------

def area_centroid(objs):
    """Surface-area-weighted centroid (world space) of the evaluated meshes: the centre of
    mass of a thin-shelled (paper) object."""
    dg = bpy.context.evaluated_depsgraph_get()
    acc = Vector((0.0, 0.0, 0.0))
    total = 0.0
    for o in objs:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        mw = ev.matrix_world
        for tri in me.loop_triangles:
            a, b, c = (mw @ me.vertices[i].co for i in tri.vertices)
            area = (b - a).cross(c - a).length * 0.5
            acc += (a + b + c) / 3.0 * area
            total += area
        ev.to_mesh_clear()
    return acc / total if total > 0 else acc


def bounds(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    lo = Vector((math.inf,) * 3)
    hi = Vector((-math.inf,) * 3)
    for o in objs:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        for v in me.vertices:
            w = ev.matrix_world @ v.co
            for k in range(3):
                lo[k] = min(lo[k], w[k])
                hi[k] = max(hi[k], w[k])
        ev.to_mesh_clear()
    return lo, hi
