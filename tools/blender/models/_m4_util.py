"""Private helpers for batch M4 (family_go, family_rust, family_cuda, family_tex, family_lean).

Import from a model script after lib is importable:

    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import _m4_util as U

Everything here builds plain mesh objects with lib (L.mesh_object, L.shade_smooth, ...);
nothing touches export. Coordinates are Blender world space: Z up, front +Y.
"""
import math

import bmesh
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

import lib as L

GRAD_LO = '#b8b8b8'     # tint gradient, lowest point (ASSETS.md section 1)
GRAD_HI = '#ffffff'     # tint gradient, top


# --------------------------------------------------------------------------
# colours
# --------------------------------------------------------------------------

def _hex_rgb(h):
    h = h.lstrip('#')
    return [int(h[i:i + 2], 16) for i in (0, 2, 4)]


def mix_hex(a, b, t):
    """sRGB hex between a and b (t clamped to 0..1), mixed in sRGB like a colour picker."""
    t = max(0.0, min(1.0, t))
    ca, cb = _hex_rgb(a), _hex_rgb(b)
    return '#%02x%02x%02x' % tuple(int(round(x + (y - x) * t)) for x, y in zip(ca, cb))


def grad(t, lo=GRAD_LO, hi=GRAD_HI):
    """The two-stop tint gradient at t (0 = lowest point, 1 = top)."""
    return mix_hex(lo, hi, t)


def scale_hex(h, k):
    """Darken (k < 1) an sRGB hex colour."""
    return '#%02x%02x%02x' % tuple(max(0, min(255, int(round(c * k)))) for c in _hex_rgb(h))


def paint(obj, fn, face_fn=None):
    """Fill the 'Col' attribute (what pbr_material(vertex_colors=True) reads) per face corner.
    fn(world_pos, world_normal, local_pos, material_name) -> colour (hex or linear tuple).
    face_fn(local_positions_of_the_face) -> factor (optional): multiplies every corner of
    that face (darken whole faces, e.g. grooves). World coordinates come from
    obj.matrix_world, so it works on placed or parented objects."""
    L._sync()
    me = obj.data
    attr = me.color_attributes.get(L.VC_LAYER)
    if attr is None:
        attr = me.color_attributes.new(L.VC_LAYER, 'BYTE_COLOR', 'CORNER')
    names = [a.name for a in me.color_attributes]
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = names.index(L.VC_LAYER)
    mw = obj.matrix_world.copy()
    nm = mw.to_3x3().inverted().transposed()
    mats = [m.name if m else '' for m in me.materials]
    for poly in me.polygons:
        mname = mats[poly.material_index] if poly.material_index < len(mats) else ''
        wn = (nm @ poly.normal).normalized()
        k = 1.0
        if face_fn is not None:
            k = face_fn([me.vertices[i].co.copy() for i in poly.vertices])
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            c = L.lin(fn(mw @ co, wn, co.copy(), mname))
            if k != 1.0:
                c = (c[0] * k, c[1] * k, c[2] * k, c[3])
            attr.data[li].color = c
    return attr


# --------------------------------------------------------------------------
# mesh construction
# --------------------------------------------------------------------------

def mesh(name, verts, faces, material=None, recalc=True):
    """Mesh object from lists; recalc=True makes the normals of closed parts point outward."""
    obj = L.mesh_object(name, verts, faces, material)
    if recalc:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()
    return obj


def weld(obj, dist=1e-5):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=dist)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def flip(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def revolve(name, loop, segments, center=(0, 0, 0), axis='Y', closed=True, phase=0.0,
            material=None):
    """Revolve a cross-section `loop` of (r, h) points around a world axis through `center`
    (axis 'Y': h runs along Y and the circle lies in XZ; axis 'Z': h along Z). closed=True
    joins the last point back to the first (a torus-like solid); False leaves the ends open."""
    cx, cy, cz = center
    n = len(loop)
    verts = []
    for j in range(segments):
        a = math.radians(phase) + 2.0 * math.pi * j / segments
        ca, sa = math.cos(a), math.sin(a)
        for (r, h) in loop:
            if axis == 'Y':
                verts.append((cx + r * ca, cy + h, cz + r * sa))
            else:
                verts.append((cx + r * ca, cy + r * sa, cz + h))
    faces = []
    last = n if closed else n - 1
    for j in range(segments):
        k = (j + 1) % segments
        for i in range(last):
            i2 = (i + 1) % n
            faces.append((j * n + i, j * n + i2, k * n + i2, k * n + i))
    return mesh(name, verts, faces, material, recalc=closed)


def signed_area(pts):
    return 0.5 * sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(pts, pts[1:] + pts[:1]))


def ccw(pts):
    pts = [tuple(p) for p in pts]
    return pts if signed_area(pts) > 0 else list(reversed(pts))


def offset(pts, d):
    """Miter offset of a counter-clockwise 2D polygon: d > 0 moves it inward."""
    n = len(pts)
    out = []
    for i in range(n):
        p0, p1, p2 = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[(i + 1) % n])
        e1 = (p1 - p0).normalized()
        e2 = (p2 - p1).normalized()
        n1 = Vector((-e1.y, e1.x))      # left normal = inward for a CCW polygon
        n2 = Vector((-e2.y, e2.x))
        k = 1.0 + n1.dot(n2)
        m = (n1 + n2) / k if k > 1e-6 else n1
        q = p1 + m * d
        out.append((q.x, q.y))
    return out


def extrude_xz(name, outline, holes=(), y0=-0.5, y1=0.5, chamfer=0.0, chamfer_back=None,
               hole_chamfer=None, material=None):
    """Solid from a 2D outline in the XZ plane (x, z) with optional holes, extruded from
    y0 (back) to y1 (front). `chamfer` cuts a 45-degree chamfer around the front cap,
    `chamfer_back` around the back cap (default: same), `hole_chamfer` around the holes
    (default: same as the cap's). Caps are tessellated (holes stay open)."""
    return _extrude(name, outline, holes, y0, y1, chamfer, chamfer_back, hole_chamfer, material,
                    lambda u, v, w: (u, w, v))


def extrude_xy(name, outline, holes=(), z0=0.0, z1=1.0, chamfer=0.0, chamfer_back=None,
               hole_chamfer=None, material=None):
    """Like extrude_xz for a top-view outline (x, y) extruded along Z from z0 to z1;
    `chamfer` is the top cap's, `chamfer_back` the bottom's."""
    return _extrude(name, outline, holes, z0, z1, chamfer, chamfer_back, hole_chamfer, material,
                    lambda u, v, w: (u, v, w))


def _extrude(name, outline, holes, y0, y1, chamfer, chamfer_back, hole_chamfer, material, place):
    cb = chamfer if chamfer_back is None else chamfer_back
    loops = [(ccw(outline), False)] + [(ccw(h), True) for h in holes]
    verts, faces = [], []
    caps_front, caps_back = [], []
    flat2d = []

    def ring(pts, y):
        base = len(verts)
        for (x, z) in pts:
            verts.append(place(x, z, y))
            flat2d.append((x, z))
        return list(range(base, base + len(pts)))

    for pts, is_hole in loops:
        cf = chamfer if (not is_hole or hole_chamfer is None) else hole_chamfer
        cbk = cb if (not is_hole or hole_chamfer is None) else hole_chamfer
        sgn = -1.0 if is_hole else 1.0          # holes: offset into the solid (outward)
        rows = []
        if cf > 0:
            rows.append(ring(offset(pts, sgn * cf), y1))
            rows.append(ring(pts, y1 - cf))
        else:
            rows.append(ring(pts, y1))
        if cbk > 0:
            rows.append(ring(pts, y0 + cbk))
            rows.append(ring(offset(pts, sgn * cbk), y0))
        else:
            rows.append(ring(pts, y0))
        n = len(pts)
        for ra, rb in zip(rows, rows[1:]):
            for i in range(n):
                k = (i + 1) % n
                faces.append((ra[i], ra[k], rb[k], rb[i]))
        caps_front.append(rows[0])
        caps_back.append(rows[-1])
    for caps in (caps_front, caps_back):
        flat = [i for idx in caps for i in idx]
        polys = [[Vector((flat2d[i][0], flat2d[i][1], 0.0)) for i in idx] for idx in caps]
        for t in tessellate_polygon(polys):
            faces.append(tuple(flat[i] for i in t))
    return mesh(name, verts, faces, material, recalc=True)


def zip_rows(a, b, pa, pb):
    """Faces between two vertex rows `a` and `b` (index lists) whose vertices sit at
    parameters pa and pb (increasing): quads when the counts match, else a zipper of
    triangles. Winding: a[i] -> a[i+1] -> b[...]."""
    if len(a) == len(b):
        return [(a[i], a[i + 1], b[i + 1], b[i]) for i in range(len(a) - 1)]
    faces = []
    i = j = 0
    while i < len(a) - 1 or j < len(b) - 1:
        adv_a = j >= len(b) - 1 or (i < len(a) - 1 and pa[i + 1] <= pb[j + 1])
        if adv_a:
            faces.append((a[i], a[i + 1], b[j]))
            i += 1
        else:
            faces.append((a[i], b[j + 1], b[j]))
            j += 1
    return faces
