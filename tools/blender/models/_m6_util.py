"""_m6_util: private geometry helpers shared by the batch M6 model scripts
(toaster, loom_spool, crane, turbine_leader). Not a model: it builds nothing when run.

Import from a model script after lib:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import _m6_util as U
"""
import math

import bmesh
import bpy
from mathutils import Vector, geometry

import lib as L

# --------------------------------------------------------------------------
# outlines
# --------------------------------------------------------------------------


def rrect(a, b, r, seg=6, nx=1, ny=1):
    """2D points (x, y) of a rounded rectangle centred on the origin, half extents a (x) and
    b (y), corner radius r, CCW seen from +Z, starting at (+a, 0). `seg` segments per corner;
    the straight sides are split into 2*nx (top, bottom) and 2*ny (left, right) pieces.
    Same seg/nx/ny -> same point count, so rings of different sizes can be lofted."""
    r = max(1e-3, min(r, a - 2e-3, b - 2e-3))
    ia, ib = a - r, b - r

    def edge(p0, p1, n):
        return [(p0[0] + (p1[0] - p0[0]) * i / n, p0[1] + (p1[1] - p0[1]) * i / n) for i in range(n)]

    def arc(c, a0, n):
        return [(c[0] + r * math.cos(math.radians(a0 + 90.0 * i / n)),
                 c[1] + r * math.sin(math.radians(a0 + 90.0 * i / n))) for i in range(n)]

    pts = edge((a, 0.0), (a, ib), ny)
    pts += arc((ia, ib), 0.0, seg)
    pts += edge((ia, b), (-ia, b), 2 * nx)
    pts += arc((-ia, ib), 90.0, seg)
    pts += edge((-a, ib), (-a, -ib), 2 * ny)
    pts += arc((-ia, -ib), 180.0, seg)
    pts += edge((-ia, -b), (ia, -b), 2 * nx)
    pts += arc((ia, -ib), 270.0, seg)
    pts += edge((a, -ib), (a, 0.0), ny)
    return pts


def circle(r, n, phase=0.0):
    """2D points of a circle, CCW from angle `phase` (degrees)."""
    return [(r * math.cos(math.radians(phase) + 2 * math.pi * i / n),
             r * math.sin(math.radians(phase) + 2 * math.pi * i / n)) for i in range(n)]


def place(pts2, frame):
    """Map 2D points into 3D with frame(u, v) -> (x, y, z)."""
    return [tuple(frame(u, v)) for (u, v) in pts2]


def at_z(z, cx=0.0, cy=0.0):
    """Frame for horizontal rings: (u, v) -> (cx + u, cy + v, z)."""
    return lambda u, v: (cx + u, cy + v, z)


# --------------------------------------------------------------------------
# bmesh building
# --------------------------------------------------------------------------


class Mesh:
    """Small bmesh builder: rings of vertices, lofts between them and caps."""

    def __init__(self):
        self.bm = bmesh.new()

    def ring(self, pts):
        return [self.bm.verts.new(p) for p in pts]

    def loft(self, rings, closed=True):
        """Quads between consecutive rings (lists of BMVerts of equal length). The normal is
        tangent x (next ring - ring): CCW rings (seen from +Z) stepping up face outward."""
        faces = []
        for lo, hi in zip(rings, rings[1:]):
            n = len(lo)
            for j in range(n if closed else n - 1):
                k = (j + 1) % n
                faces.append(self.bm.faces.new((lo[j], lo[k], hi[k], hi[j])))
        return faces

    def cap(self, ring, flip=False):
        """One n-gon over a ring; its normal follows the ring order (CCW from +Z = up)."""
        return self.bm.faces.new(list(reversed(ring)) if flip else ring)

    def fan(self, ring, apex, flip=False):
        """Triangle fan from a ring to a new apex vertex."""
        c = self.bm.verts.new(apex)
        n = len(ring)
        out = []
        for j in range(n):
            k = (j + 1) % n
            tri = (ring[j], ring[k], c) if not flip else (ring[k], ring[j], c)
            out.append(self.bm.faces.new(tri))
        return out

    def cap_holes(self, outer, holes, normal):
        """Fill the region between the `outer` ring and the `holes` (rings of BMVerts, all
        roughly in one plane) with triangles facing `normal`."""
        loops = [outer] + list(holes)
        flat = [v for lp in loops for v in lp]
        tris = geometry.tessellate_polygon([[v.co.copy() for v in lp] for lp in loops])
        nrm = Vector(normal)
        out = []
        for (i, j, k) in tris:
            a, b, c = flat[i], flat[j], flat[k]
            fn = (b.co - a.co).cross(c.co - a.co)
            if fn.length < 1e-12:
                continue
            if fn.dot(nrm) < 0:
                b, c = c, b
            out.append(self.bm.faces.new((a, b, c)))
        return out

    def beam(self, p0, p1, w, h=None, up=(0.0, 0.0, 1.0), caps=False):
        """Box beam from p0 to p1 (world points), cross-section w x h; its h side follows
        `up` (projected off the beam axis). caps=False leaves the two ends open (for struts
        whose ends are buried in chords): 8 triangles instead of 12."""
        h = w if h is None else h
        p0, p1 = Vector(p0), Vector(p1)
        ax = (p1 - p0).normalized()
        upv = Vector(up)
        if abs(ax.dot(upv.normalized())) > 0.98:
            upv = Vector((1.0, 0.0, 0.0)) if abs(ax.x) < 0.9 else Vector((0.0, 1.0, 0.0))
        u = ax.cross(upv).normalized() * (w * 0.5)
        v = u.cross(ax).normalized() * (h * 0.5)
        corners = [(-u - v), (u - v), (u + v), (-u + v)]
        r0 = [self.bm.verts.new(p0 + c) for c in corners]
        r1 = [self.bm.verts.new(p1 + c) for c in corners]
        faces = []
        for j in range(4):
            k = (j + 1) % 4
            faces.append(self.bm.faces.new((r0[j], r0[k], r1[k], r1[j])))
        if caps:
            faces.append(self.bm.faces.new(list(reversed(r0))))
            faces.append(self.bm.faces.new(r1))
        # outward: the side faces must point away from the axis
        for f in faces:
            f.normal_update()
        for f in faces[:4]:
            c = f.calc_center_median()
            out = (c - p0) - ax * (c - p0).dot(ax)
            if f.normal.dot(out) < 0:
                f.normal_flip()
        if caps:
            if faces[4].normal.dot(-ax) < 0:
                faces[4].normal_flip()
            if faces[5].normal.dot(ax) < 0:
                faces[5].normal_flip()
        return faces

    def sweep(self, points, section, up=(0.0, 0.0, 1.0), scales=None, caps=(False, False)):
        """Loft a 2D `section` [(u, v), ...] along the polyline `points` (world). At each point
        the section lies in the plane that bisects the neighbouring segments (a mitred joint):
        u along tangent x `up`, v along the remaining axis (roughly `up`). scales: optional
        per-point multipliers of the section (taper). Side faces point away from the path;
        caps=(first, last) closes the end rings (facing back along / ahead of the path)."""
        pts = [Vector(p) for p in points]
        n, ns = len(pts), len(section)
        upv0 = Vector(up).normalized()
        rings = []
        for i in range(n):
            if i == 0:
                t = (pts[1] - pts[0]).normalized()
            elif i == n - 1:
                t = (pts[-1] - pts[-2]).normalized()
            else:
                t = ((pts[i] - pts[i - 1]).normalized() + (pts[i + 1] - pts[i]).normalized()).normalized()
            side = t.cross(upv0)
            side = (side if side.length > 1e-6 else t.orthogonal()).normalized()
            vv = side.cross(t).normalized()
            s = scales[i] if scales else 1.0
            rings.append(self.ring([pts[i] + side * (u * s) + vv * (v * s) for (u, v) in section]))
        faces = self.loft(rings)
        for idx, f in enumerate(faces):
            k = idx // ns                                      # segment k: pts[k] -> pts[k + 1]
            a, b = pts[k], pts[k + 1]
            ax = (b - a).normalized()
            f.normal_update()
            c = f.calc_center_median()
            out = (c - a) - ax * (c - a).dot(ax)
            if f.normal.dot(out) < 0:
                f.normal_flip()
        ends = []
        for flag, ring, i0, i1 in ((caps[0], rings[0], 1, 0), (caps[1], rings[-1], n - 2, n - 1)):
            if flag:
                f = self.bm.faces.new(ring)
                f.normal_update()
                if f.normal.dot(pts[i1] - pts[i0]) < 0:
                    f.normal_flip()
                ends.append(f)
        return faces + ends

    def object(self, name, *materials):
        """Turn the builder into a scene object (consumes the bmesh)."""
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        obj = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(obj)
        if materials:
            L.set_material(obj, *materials)
        return obj


def set_face_material(obj, faces_pred, material):
    """Give `material` to faces where faces_pred(index, center, normal) is true."""
    idx = L.add_material(obj, material)
    for p in obj.data.polygons:
        if faces_pred(p.index, p.center.copy(), p.normal.copy()):
            p.material_index = idx
    return idx


# --------------------------------------------------------------------------
# colour
# --------------------------------------------------------------------------


def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


def rgb_hex(c):
    return '#' + ''.join('%02x' % max(0, min(255, int(round(v * 255.0)))) for v in c)


def mix(c0, c1, t):
    """Mix two sRGB hex colours (t = 0 -> c0, 1 -> c1), returns hex."""
    t = max(0.0, min(1.0, t))
    a, b = hex_rgb(c0), hex_rgb(c1)
    return rgb_hex([x + (y - x) * t for x, y in zip(a, b)])


def ramp(stops, x):
    """Piecewise-linear colour ramp: stops = [(x0, hex0), (x1, hex1), ...] sorted by x."""
    if x <= stops[0][0]:
        return stops[0][1]
    for (x0, c0), (x1, c1) in zip(stops, stops[1:]):
        if x <= x1:
            return mix(c0, c1, (x - x0) / max(x1 - x0, 1e-9))
    return stops[-1][1]


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def paint(obj, fn, vertex_normals=False):
    """Fill the 'Col' colour attribute (the one lib's vertex_colors materials read) with
    fn(position, normal, material_name) per face corner (object space, Blender axes).
    normal is the face normal, or the smooth vertex normal with vertex_normals=True (no
    facet steps in normal-based shading on curved surfaces)."""
    me = obj.data
    attr = me.color_attributes.get(L.VC_LAYER)
    if attr is None:
        attr = me.color_attributes.new(L.VC_LAYER, 'BYTE_COLOR', 'CORNER')
    names = [a.name for a in me.color_attributes]
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = names.index(L.VC_LAYER)
    mats = [m.name if m else '' for m in me.materials]
    cache = {}
    for poly in me.polygons:
        mname = mats[poly.material_index] if poly.material_index < len(mats) else ''
        nrm = poly.normal.copy()
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index]
            col = fn(v.co.copy(), v.normal.copy() if vertex_normals else nrm, mname)
            if col not in cache:
                cache[col] = L.lin(col)
            attr.data[li].color = cache[col]
    return attr


def paint_faces(obj, fn):
    """One flat colour per face: fn(face_center, face_normal, material_name) -> hex (object
    space). Gives crisp colour edges along the mesh's own edges (stripes, bands)."""
    paint(obj, lambda p, n, m: '#ffffff')
    me = obj.data
    attr = me.color_attributes[L.VC_LAYER]
    mats = [m.name if m else '' for m in me.materials]
    cache = {}
    for poly in me.polygons:
        mname = mats[poly.material_index] if poly.material_index < len(mats) else ''
        col = fn(poly.center.copy(), poly.normal.copy(), mname)
        if col not in cache:
            cache[col] = L.lin(col)
        for li in poly.loop_indices:
            attr.data[li].color = cache[col]
    return attr


def paint_corners(obj, fn):
    """Per face corner: fn(face_index, face_center, face_normal, vertex_position, material_name)
    -> hex (object space). A colour that depends on the face (bands, stripes: crisp along the
    mesh's edges) can be modulated per vertex (contact shadows: smooth) in the same pass."""
    paint(obj, lambda p, n, m: '#ffffff')
    me = obj.data
    attr = me.color_attributes[L.VC_LAYER]
    mats = [m.name if m else '' for m in me.materials]
    cache = {}
    for poly in me.polygons:
        mname = mats[poly.material_index] if poly.material_index < len(mats) else ''
        c, nrm = poly.center.copy(), poly.normal.copy()
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index]
            col = fn(poly.index, c, nrm, v.co.copy(), mname)
            if col not in cache:
                cache[col] = L.lin(col)
            attr.data[li].color = cache[col]
    return attr


def mul(c0, c1):
    """Multiply two sRGB hex colours channel by channel (a multiplier applied to a colour)."""
    return rgb_hex([x * y for x, y in zip(hex_rgb(c0), hex_rgb(c1))])


def chamfer_square(a, c):
    """8 points (u, v) of a square of half size a with corners chamfered by c, CCW."""
    return [(a, -(a - c)), (a, a - c), (a - c, a), (-(a - c), a), (-a, a - c), (-a, -(a - c)),
            (-(a - c), -a), (a - c, -a)]


def paint_index(obj, colours):
    """Fill 'Col' from a per-vertex table {vertex index: hex colour} (indices as built)."""
    paint(obj, lambda p, n, m: '#ffffff')
    me = obj.data
    attr = me.color_attributes[L.VC_LAYER]
    cache = {}
    for poly in me.polygons:
        for li in poly.loop_indices:
            col = colours[me.loops[li].vertex_index]
            if col not in cache:
                cache[col] = L.lin(col)
            attr.data[li].color = cache[col]
    return attr


def gradient_fn(z0, z1, lo='#b8b8b8', hi='#ffffff'):
    """The house two-stop vertical gradient (lo at z0, hi at z1) as a paint() function."""
    return lambda p, n, m: mix(lo, hi, (p.z - z0) / max(z1 - z0, 1e-9))


if __name__ == '__main__':
    print('_m6_util is a helper module for the M6 model scripts; it builds nothing.')
