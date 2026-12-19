"""_m8_util: private helpers shared by the batch M8 scripts (islet, dress_reef, dress_canyon,
dress_loom, dress_coast). Not an asset: build the five ids by name (build.sh --all would
also try this file as an asset and report that it wrote no .gltf).

Import it from a model script after lib:

    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import _m8_util as U

Everything here works in Blender world space (Z up, front +Y) and builds meshes at the
world origin, so object space = world space until join()/part().
"""
import math
import os
import sys

import bmesh
import bpy

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import lib as L  # noqa: E402

GRAD_LO = '#b8b8b8'   # ASSETS.md 1: tintable materials, colour at the lowest point
GRAD_HI = '#ffffff'   # ... and at the top


# --------------------------------------------------------------------------
# colour
# --------------------------------------------------------------------------

def _rgb(hexstr):
    h = hexstr.lstrip('#')
    return [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]


def mix(c0, c1, t):
    """sRGB hex c0 -> c1 at t (clamped to 0..1), mixed in sRGB as a colour picker would;
    returns a hex string (paint_vertex_colors converts it to linear)."""
    t = min(1.0, max(0.0, t))
    a, b = _rgb(c0), _rgb(c1)
    return '#' + ''.join('%02x' % int(round(255.0 * (x + (y - x) * t))) for x, y in zip(a, b))


def vgrad(z0, z1, lo=GRAD_LO, hi=GRAD_HI):
    """fn(pos, normal) for L.paint_vertex_colors: two-stop vertical gradient, `lo` at
    z0 (the lowest point) to `hi` at z1 (the top)."""
    span = (z1 - z0) or 1.0

    def fn(pos, _normal):
        return mix(lo, hi, (pos.z - z0) / span)
    return fn


def z_range(objs):
    """(min z, max z) of the vertices of mesh objects (object space = world space here)."""
    zs = [v.co.z for o in objs for v in o.data.vertices]
    return min(zs), max(zs)


# --------------------------------------------------------------------------
# geometry
# --------------------------------------------------------------------------

def superellipse(n, rx, ry, power=2.0, phase=0.0, angles=None):
    """n (x, y) points counter-clockwise seen from above on |x/rx|^p + |y/ry|^p = 1,
    starting at angle `phase` (degrees, 0 = +X), or at the given `angles` (degrees,
    increasing) instead of n even steps."""
    if angles is None:
        angles = [phase + 360.0 * j / n for j in range(n)]
    pts = []
    for deg in angles:
        a = math.radians(deg)
        c, s = math.cos(a), math.sin(a)
        r = (abs(c / rx) ** power + abs(s / ry) ** power) ** (-1.0 / power)
        pts.append((r * c, r * s))
    return pts


def loft(name, rings, material=None, bottom=None, top=None, cap_bottom=True, cap_top=True,
         tri_quads=True):
    """Closed mesh through `rings` (bottom to top; each a list of N (x, y, z) points,
    counter-clockwise seen from above, the same N for every ring). The ends are closed by
    a triangle fan to a pole point (`bottom` / `top`) or by a flat n-gon (cap_*). Side
    quads are split into triangles here (beauty), so a faceted rock gets the facets its
    points describe rather than whatever the exporter picks."""
    bm = bmesh.new()
    vr = [[bm.verts.new(tuple(p)) for p in ring] for ring in rings]
    n = len(vr[0])
    side = []
    for lo, hi in zip(vr, vr[1:]):
        for j in range(n):
            k = (j + 1) % n
            side.append(bm.faces.new((lo[j], lo[k], hi[k], hi[j])))
    if bottom is not None:
        b = bm.verts.new(tuple(bottom))
        for j in range(n):
            bm.faces.new((vr[0][(j + 1) % n], vr[0][j], b))
    elif cap_bottom:
        bm.faces.new(list(reversed(vr[0])))
    if top is not None:
        t = bm.verts.new(tuple(top))
        for j in range(n):
            bm.faces.new((vr[-1][j], vr[-1][(j + 1) % n], t))
    elif cap_top:
        bm.faces.new(vr[-1])
    if tri_quads and side:
        bmesh.ops.triangulate(bm, faces=side, quad_method='BEAUTY', ngon_method='BEAUTY')
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.validate()
    me.update()
    obj = L.link(bpy.data.objects.new(name, me))
    if material is not None:
        L.set_material(obj, material)
    return obj


def rock_chunk(name, centre, rx, ry, z_top, depth, rng, n=6, yaw=0.0, chamfer=0.3,
               power=2.0, jitter=0.12, mid=(0.62, 0.45), mid_dz=0.15, slope=(0.0, 0.0),
               tip_shift=(0.0, 0.0), material=None):
    """A small floating-rock shelf (a mini islet): a flat top at z_top with a chamfered rim,
    a faceted body tapering to a point `depth` below. `centre` (x, y) is the top's centre,
    rx/ry its half extents before `yaw` (degrees); local +Y is the chunk's own front.
    `mid` = (scale, depth fraction) of the one waist ring, roughened by +-mid_dz in z;
    `slope` (dz/dx, dz/dy in local axes) tilts the top; `tip_shift` moves the point
    (local x, y). Returns a mesh object (world space)."""
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    out = superellipse(n, rx, ry, power, phase=rng.uniform(0.0, 360.0 / n))
    out = [(x * rng.uniform(1.0 - jitter, 1.0), y * rng.uniform(1.0 - jitter, 1.0)) for x, y in out]

    def place(x, y, z):
        return (centre[0] + c * x - s * y, centre[1] + s * x + c * y,
                z + slope[0] * x + slope[1] * y)
    k = 1.0 - chamfer / max(rx, ry)
    rings = [[place(x * mid[0], y * mid[0], z_top - depth * mid[1] + rng.uniform(-mid_dz, mid_dz))
              for x, y in out],
             [place(x, y, z_top - chamfer) for x, y in out],
             [place(x * k, y * k, z_top) for x, y in out]]
    tip = place(tip_shift[0], tip_shift[1], z_top - depth)
    return loft(name, rings, material, bottom=tip, cap_top=True)


def rock_lathe(name, centre, profile, n, rng, jitter=0.08, twist=0.25, dz=0.0, lean=(0.0, 0.0),
               sx=1.0, sy=1.0, phase=None, cap_top=True, cap_bottom=True, top=None, bottom=None,
               material=None, offsets=None, tilt=(0.0, 0.0)):
    """A faceted, roughened solid of revolution about a vertical axis through `centre`
    (x, y, z0): profile [(r, z), ...] bottom to top in metres (z relative to z0), n points per
    ring; every point's radius is scaled by 1 +- jitter and its height moved by +-dz, every
    ring is turned by +-twist of an angular step (so facets zigzag instead of forming
    columns), squashed by sx/sy and its centre moved by lean * z (plus offsets[i], an
    optional (dx, dy) per profile point, for a swaying axis). `tilt` (dz/dx, dz/dy) dips
    every ring but the first and last (strata with a geological dip; the base and the top
    stay level). `top`/`bottom`: optional pole heights (relative to z0) closing that end
    with a point, else a flat cap if cap_*."""
    x0, y0, z0 = centre
    ph = rng.uniform(0.0, 360.0) if phase is None else phase
    step = 360.0 / n
    rings = []
    for i, (r, z) in enumerate(profile):
        turn = ph + rng.uniform(-twist, twist) * step
        ox, oy = offsets[i] if offsets else (0.0, 0.0)
        ring = []
        for j in range(n):
            a = math.radians(turn + step * j)
            rr = r * (1.0 + rng.uniform(-jitter, jitter))
            dx, dy = rr * sx * math.cos(a), rr * sy * math.sin(a)
            inner = 0 < i < len(profile) - 1
            ring.append((x0 + ox + lean[0] * z + dx,
                         y0 + oy + lean[1] * z + dy,
                         z0 + z + ((rng.uniform(-dz, dz) + tilt[0] * dx + tilt[1] * dy) if inner
                                   else 0.0)))
        rings.append(ring)
    zt = profile[-1][1] if top is None else top
    zb = profile[0][1] if bottom is None else bottom
    return loft(name, rings, material,
                bottom=None if bottom is None else (x0 + lean[0] * zb, y0 + lean[1] * zb, z0 + zb),
                top=None if top is None else (x0 + lean[0] * zt, y0 + lean[1] * zt, z0 + zt),
                cap_bottom=cap_bottom, cap_top=cap_top)


# --------------------------------------------------------------------------
# QA
# --------------------------------------------------------------------------

def check_tris(lo, hi):
    """Fail the build (Blender exits 1) unless the scene's triangles are inside the
    ASSETS.md range for this model (L.export_gltf only knows the wider 'prop' range)."""
    st = L.stats()
    if not lo <= st['tris'] <= hi:
        raise RuntimeError('%d triangles; ASSETS.md range for this model is %d-%d'
                           % (st['tris'], lo, hi))
    L.log('ASSETS.md range %d-%d: %d tris ok' % (lo, hi, st['tris']))
    return st
