"""Private helpers for the M7 batch scripts (bunker_mast, percolator_slab, breadboard,
keypad_gate, vote_tower, wall_a). Not a model: it exports nothing.

Import from a model script with:

    HERE = os.path.dirname(os.path.abspath(__file__))
    sys.path.insert(0, HERE)
    import _m7_util as U

Everything works in Blender world space (Z up, front +Y), like lib.py.
"""
import math
import sys

if __name__ == '__main__':      # e.g. build.sh --all: this file is not a model
    print('[m7] _m7_util.py is a helper module for the M7 scripts, not a model: nothing to build')
    sys.exit(0)

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import lib as L  # noqa: E402


# --------------------------------------------------------------------------
# colours
# --------------------------------------------------------------------------

def _hex_rgb(c):
    h = c.lstrip('#')
    return [int(h[i:i + 2], 16) for i in (0, 2, 4)]


def mix(c0, c1, t):
    """sRGB hex lerp (what a painter's gradient between two swatches looks like)."""
    t = max(0.0, min(1.0, t))
    a, b = _hex_rgb(c0), _hex_rgb(c1)
    return '#%02x%02x%02x' % tuple(int(round(x + (y - x) * t)) for x, y in zip(a, b))


def ratio(target, base):
    """Linear vertex colour that turns material colour `base` into `target` (both sRGB hex),
    clamped to 1 (vertex colours only darken)."""
    lt, lb = L.lin(target), L.lin(base)
    return tuple(min(1.0, lt[i] / max(lb[i], 1e-6)) for i in range(3)) + (1.0,)


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0))) if e1 != e0 else (1.0 if x >= e1 else 0.0)
    return t * t * (3.0 - 2.0 * t)


def paint(obj, fn):
    """Fill the 'Col' attribute per face corner with fn(p, n, mat, c) -> colour, where p is the
    corner's WORLD position, n the face's world normal, mat the face's material name ('' if
    none) and c the face centre (world). Colours: hex (sRGB) or linear tuple."""
    me = obj.data
    attr = me.color_attributes.get(L.VC_LAYER)
    if attr is None:
        attr = me.color_attributes.new(L.VC_LAYER, 'BYTE_COLOR', 'CORNER')
    names = [a.name for a in me.color_attributes]
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = names.index(L.VC_LAYER)
    L._sync()
    mw = obj.matrix_world
    rot = mw.to_3x3().normalized()
    mats = [m.name if m else '' for m in me.materials]
    cache = {}
    for poly in me.polygons:
        n = (rot @ poly.normal).normalized()
        c = mw @ poly.center
        mat = mats[poly.material_index] if poly.material_index < len(mats) else ''
        for li in poly.loop_indices:
            p = mw @ me.vertices[me.loops[li].vertex_index].co
            col = fn(p, n, mat, c)
            if isinstance(col, str):
                if col not in cache:
                    cache[col] = L.lin(col)
                col = cache[col]
            attr.data[li].color = col
    return attr


# --------------------------------------------------------------------------
# geometry
# --------------------------------------------------------------------------

def loft(name, rings, material=None, cap_start=True, cap_end=True, smooth=False, angle=30.0,
         closed=True):
    """Skin consecutive point rings (lists of world points, same length) with quads.
    Rings run counter-clockwise seen from the direction the loft advances toward (like
    lathe(): a ring CCW seen from +Z, stacked bottom to top, faces outward). Caps are n-gons
    (start reversed). closed=False leaves each ring open (a ribbon/strip)."""
    bm = bmesh.new()
    vr = [[bm.verts.new(Vector(p)) for p in ring] for ring in rings]
    n = len(rings[0])
    span = n if closed else n - 1
    for lo, hi in zip(vr, vr[1:]):
        for j in range(span):
            k = (j + 1) % n
            bm.faces.new((lo[j], lo[k], hi[k], hi[j]))
    if closed and cap_start:
        bm.faces.new(list(reversed(vr[0])))
    if closed and cap_end:
        bm.faces.new(vr[-1])
    obj = L._bm_object(name, bm, material)
    if smooth:
        L.shade_smooth(obj, angle=angle)
    else:
        L.shade_flat(obj)
    return obj


def frame_axes(p0, p1, up=(0, 0, 1)):
    """Right-handed orthonormal (u, v, w), u x v = w, with w along p0->p1 and v as close to
    `up` as possible. Points (cos a, sin a) in (u, v) with a increasing run CCW seen from +w."""
    w = (Vector(p1) - Vector(p0)).normalized()
    upv = Vector(up).normalized()
    if abs(w.dot(upv)) > 0.999:
        upv = Vector((1, 0, 0)) if abs(w.x) < 0.9 else Vector((0, 1, 0))
    u = upv.cross(w).normalized()
    v = w.cross(u).normalized()
    return u, v, w


def beam(name, p0, p1, w0, h0=None, w1=None, h1=None, up=(0, 0, 1), material=None,
         caps=True, roll=0.0):
    """Box beam (rectangular section w x h, optionally tapering to w1 x h1) from p0 to p1.
    The section's h side is aligned with `up` (projected); roll rotates it about the axis.
    caps: bool, or (cap_at_p0, cap_at_p1)."""
    h0 = w0 if h0 is None else h0
    w1 = w0 if w1 is None else w1
    h1 = h0 if h1 is None else h1
    u, v, _w = frame_axes(p0, p1, up)
    if roll:
        r = Matrix.Rotation(math.radians(roll), 3, _w)
        u, v = r @ u, r @ v
    rings = []
    for p, ww, hh in ((p0, w0, h0), (p1, w1, h1)):
        P = Vector(p)
        rings.append([P + u * (sx * ww * 0.5) + v * (sy * hh * 0.5)
                      for sx, sy in ((1, -1), (1, 1), (-1, 1), (-1, -1))])
    # orientation: ring order must be CCW seen from p1 (looking back toward p0)
    cs, ce = (caps, caps) if isinstance(caps, bool) else caps
    return loft(name, rings, material, cap_start=cs, cap_end=ce)


def prism(name, p0, p1, r0, r1=None, sides=6, up=(0, 0, 1), material=None, caps=True,
          phase=0.0, smooth=False):
    """n-sided (tapered) prism from p0 to p1 (posts, pipes, struts)."""
    r1 = r0 if r1 is None else r1
    u, v, _w = frame_axes(p0, p1, up)
    rings = []
    for p, r in ((p0, r0), (p1, r1)):
        P = Vector(p)
        ring = []
        for j in range(sides):
            a = math.radians(phase) + 2 * math.pi * j / sides
            ring.append(P + u * (r * math.cos(a)) + v * (r * math.sin(a)))
        rings.append(ring)
    angle = 0.5 * (360.0 / sides + 90.0)
    return loft(name, rings, material, cap_start=caps, cap_end=caps, smooth=smooth, angle=angle)


def rrect(w, h, r, seg=3):
    """Rounded rectangle (w x h, corner radius r, `seg` segments per corner) as 2D points,
    counter-clockwise starting on the +u side. seg=0 gives a plain rectangle."""
    r = min(r, 0.5 * w - 1e-4, 0.5 * h - 1e-4)
    pts = []
    corners = ((0.5 * w - r, 0.5 * h - r, 0), (-0.5 * w + r, 0.5 * h - r, 90),
               (-0.5 * w + r, -0.5 * h + r, 180), (0.5 * w - r, -0.5 * h + r, 270))
    if seg <= 0 or r <= 0:
        return [(0.5 * w, 0.5 * h), (-0.5 * w, 0.5 * h), (-0.5 * w, -0.5 * h), (0.5 * w, -0.5 * h)]
    for cx, cy, a0 in corners:
        for k in range(seg + 1):
            a = math.radians(a0 + 90.0 * k / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def chamfer_rect(w, h, c):
    """Rectangle with 45-degree chamfered corners (octagon), CCW from +u."""
    c = min(c, 0.49 * w, 0.49 * h)
    x, y = 0.5 * w, 0.5 * h
    return [(x, y - c), (x - c, y), (-x + c, y), (-x, y - c), (-x, -y + c), (-x + c, -y),
            (x - c, -y), (x, -y + c)]


def to3d(pts, origin, eu, ev):
    """Map 2D points into the plane through `origin` spanned by eu, ev (world vectors)."""
    o, a, b = Vector(origin), Vector(eu), Vector(ev)
    return [o + a * p[0] + b * p[1] for p in pts]


def extrude(name, pts, z0, z1, material=None, smooth=False, angle=30.0, plane='XY', at=(0, 0, 0),
            cap_start=True, cap_end=True):
    """Prism from a CCW 2D outline. plane 'XY': outline in X/Y, extruded along +Z from z0 to z1.
    plane 'XZ': outline in X (u) / Z (v), extruded along -Y... (front to back) from y=z1 to y=z0
    so the outline is CCW seen from the front (+Y). plane 'YZ': outline in Y (u) / Z (v),
    extruded along +X from x=z0 to x=z1."""
    ax, ay, az = at
    if plane == 'XY':
        rings = [[(ax + u, ay + v, az + z) for u, v in pts] for z in (z0, z1)]
    elif plane == 'XZ':
        # advance toward +Y: ring must be CCW seen from +Y: (u=x, v=z) CCW seen from +Y means
        # x to the left... seen from +Y looking -Y, screen right = -X; so mirror u.
        rings = [[(ax - u, ay + y, az + v) for u, v in pts] for y in (z0, z1)]
    elif plane == 'YZ':
        rings = [[(ax + x, ay + u, az + v) for u, v in pts] for x in (z0, z1)]
    else:
        raise ValueError(plane)
    return loft(name, rings, material, cap_start=cap_start, cap_end=cap_end, smooth=smooth, angle=angle)


def recalc_normals(obj):
    """Make face normals point outward (closed meshes)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def place(obj, location=(0, 0, 0), rotation=(0, 0, 0)):
    obj.location = location
    obj.rotation_euler = [math.radians(a) for a in rotation]
    L._sync()
    return obj


def tris(objs=None):
    return L.stats(objs)['tris']
