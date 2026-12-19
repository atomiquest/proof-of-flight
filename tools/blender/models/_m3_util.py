"""_m3_util: private helpers shared by the batch M3 model scripts (family_haskell,
family_scala, family_erlang, family_cfam, family_python, family_web).

Not a model script (build.sh only builds the ids it is given). A model script imports it with

    HERE = os.path.dirname(os.path.abspath(__file__))
    sys.path.insert(0, os.path.join(HERE, '..'))   # lib
    sys.path.insert(0, HERE)                       # this module
    import lib as L
    import _m3_util as U

Everything here uses lib's conventions: meters, Blender world space (Z up, front +Y).
"""
import math

import bmesh
import bpy
from mathutils import Vector

import lib as L

GRAD_LO = 0xb8   # sRGB byte of the gradient at the lowest point (#b8b8b8)
GRAD_HI = 0xff   # ... and at the top (#ffffff)


# --------------------------------------------------------------------------
# materials (ASSETS.md section 6: body, optional glow, optional dark; at most 3)
# --------------------------------------------------------------------------

def materials(glow=False, dark=False):
    """The family materials. `body` and `glow` are tinted by the game (instance colour =
    the lifted language colour), so they are white with vertex colours; `dark` is not."""
    mats = {'body': L.pbr_material('body', '#ffffff', metallic=0.0, roughness=0.65,
                                   vertex_colors=True)}
    if glow:
        mats['glow'] = L.pbr_material('glow', '#ffffff', metallic=0.0, roughness=0.65,
                                      emissive='#ffffff', emissive_strength=0.5,
                                      vertex_colors=True)
    if dark:
        mats['dark'] = L.pbr_material('dark', '#2b2826', metallic=0.0, roughness=0.8)
    return mats


# --------------------------------------------------------------------------
# the two-stop vertical tint gradient
# --------------------------------------------------------------------------

def world_z_range(objs=None):
    """Lowest and highest WORLD z of the evaluated meshes (modifiers applied)."""
    dg = bpy.context.evaluated_depsgraph_get()
    objs = list(objs) if objs is not None else [o for o in bpy.context.scene.objects
                                                if o.type == 'MESH']
    lo, hi = math.inf, -math.inf
    for o in objs:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        mw = ev.matrix_world
        for v in me.vertices:
            z = (mw @ v.co).z
            lo, hi = min(lo, z), max(hi, z)
        ev.to_mesh_clear()
    return lo, hi


def grad_hex(z, z0, z1):
    """sRGB hex of the gradient at world height z: #b8b8b8 at z0 to #ffffff at z1."""
    t = 0.0 if z1 <= z0 else min(1.0, max(0.0, (z - z0) / (z1 - z0)))
    c = int(round(GRAD_LO + (GRAD_HI - GRAD_LO) * t))
    return '#%02x%02x%02x' % (c, c, c)


def paint_gradient(objs, z0, z1):
    """Paint every corner of objs with the vertical gradient in WORLD z (L.paint_vertex_colors).
    Bakes each object's modifiers first, so bevel vertices get their own colour."""
    for o in objs:
        L.apply_modifiers(o)
        mw = o.matrix_world.copy()
        L.paint_vertex_colors(o, lambda p, n, mw=mw: grad_hex((mw @ p).z, z0, z1))


def paint_family(objs, z0, z1, graded=('body',)):
    """Paint every face corner of objs (the 'Col' layer, glTF COLOR_0): faces whose material is in
    `graded` (the tinted `body`) get the vertical gradient in WORLD z, #b8b8b8 at z0 to #ffffff at
    z1; every other face (`dark`, `glow`) gets constant #ffffff, so those materials render at their
    authored colour instead of being darkened toward the foot (the M4 convention). Bakes each
    object's modifiers first, so bevel vertices get their own colour."""
    for o in objs:
        L.apply_modifiers(o)
        mw = o.matrix_world.copy()
        me = o.data
        mats = [m.name if m else '' for m in me.materials]
        attr = L.paint_vertex_colors(o, '#ffffff')
        for poly in me.polygons:
            name = mats[poly.material_index] if poly.material_index < len(mats) else ''
            if name not in graded:
                continue
            for li in poly.loop_indices:
                v = me.vertices[me.loops[li].vertex_index]
                attr.data[li].color = L.lin(grad_hex((mw @ v.co).z, z0, z1))


# --------------------------------------------------------------------------
# shape builders
# --------------------------------------------------------------------------

def bezier(p0, p1, p2, p3, t):
    u = 1.0 - t
    return tuple(u * u * u * a + 3.0 * u * u * t * b + 3.0 * u * t * t * c + t * t * t * d
                 for a, b, c, d in zip(p0, p1, p2, p3))


def bezier_points(ctrl, n):
    """n+1 points of a cubic Bezier given as 4 control points (any dimension)."""
    return [bezier(*ctrl, t=i / float(n)) for i in range(n + 1)]


def prism(name, outline, depth, material=None, y=0.0):
    """Closed prism from a 2D outline in the XZ plane (list of (x, z), either winding),
    extruded `depth` along Y and centred on y."""
    bm = bmesh.new()
    back = [bm.verts.new((x, y - depth * 0.5, z)) for x, z in outline]
    front = [bm.verts.new((x, y + depth * 0.5, z)) for x, z in outline]
    n = len(outline)
    bm.faces.new(back)
    bm.faces.new(list(reversed(front)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((back[i], back[j], front[j], front[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return L._bm_object(name, bm, material)


def quad_sphere(name, radius, cuts, location=(0, 0, 0), material=None, smooth_angle=80.0):
    """Smooth sphere from a cube with `cuts` x `cuts` quads per face, spherified (even cells,
    no poles): rounder silhouettes per triangle than a UV sphere. 12 * cuts^2 triangles."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    if cuts > 1:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts - 1, use_grid_fill=True)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        p = Vector((x * math.sqrt(max(0.0, 1.0 - y * y / 2.0 - z * z / 2.0 + y * y * z * z / 3.0)),
                    y * math.sqrt(max(0.0, 1.0 - z * z / 2.0 - x * x / 2.0 + z * z * x * x / 3.0)),
                    z * math.sqrt(max(0.0, 1.0 - x * x / 2.0 - y * y / 2.0 + x * x * y * y / 3.0))))
        v.co = p.normalized() * radius
    obj = L._bm_object(name, bm, material, location)
    L.shade_smooth(obj, angle=smooth_angle)
    return obj


def rock(name, radius, height, segments, rng, material=None, location=(0, 0, 0),
         squash_y=1.0, profile=None, jitter=0.08, jitter_xy=0.0):
    """Faceted low-poly rock: a lathe with random column scales and a jittered top,
    flat-shaded (big painterly facets). Base ring at the object's z = 0.
    jitter: vertical nudge of every vertex above the base, as a fraction of `height`;
    jitter_xy: horizontal nudge as a fraction of `radius` (0 draws no extra random numbers)."""
    prof = profile or [(1.0, 0.0), (1.05, 0.3), (0.93, 0.68), (0.6, 0.95), (0.0, 1.0)]
    prof = [(r * radius, z * height) for r, z in prof]
    scales = [rng.uniform(0.86, 1.12) for _ in range(segments)]
    obj = L.lathe(name, prof, segments=segments, material=material, smooth=False,
                  phase=rng.uniform(0.0, 360.0 / segments), column_scale=scales, location=location)
    me = obj.data
    for v in me.vertices:
        if v.co.z > 1e-6:
            v.co.z += rng.uniform(-jitter, jitter) * height
            if jitter_xy:
                v.co.x += rng.uniform(-jitter_xy, jitter_xy) * radius
                v.co.y += rng.uniform(-jitter_xy, jitter_xy) * radius
        v.co.y *= squash_y
    me.update()
    L.shade_flat(obj)
    return obj
