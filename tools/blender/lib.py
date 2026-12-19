"""Helper library for headless Blender model scripts (written for Blender 4.0.x).

Model scripts live in tools/blender/models/<asset>.py and start with:

    import os, sys
    sys.dont_write_bytecode = True  # keep __pycache__ out of the repo
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
    import lib as L

Run one with:

    blender -b --factory-startup --python-exit-code 1 \
        --python tools/blender/models/<asset>.py -- [out.gltf]

Conventions (see README.md next to this file): meters, Blender authoring is
Z-up with the asset's FRONT facing Blender +Y, which the exporter turns into
glTF/Three.js +Y up and FRONT = -Z. Asset origin at the base center on the
ground (or the center of mass for flying things). Animated parts are separate
objects whose origin is their pivot (see part()).

Colors: a hex string ('#33ccff') is sRGB, what a color picker shows; a tuple
of floats is linear, Blender's native space. Both work everywhere a color is
accepted.
"""

import base64
import hashlib
import json
import math
import os
import random
import re
import shutil
import sys
import tempfile

import bmesh
import bpy
from mathutils import Matrix, Vector

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(TOOLS_DIR, '..', '..'))
MODELS_DIR = os.path.join(REPO_ROOT, 'models')

VC_LAYER = 'Col'          # name of the color attribute used by vertex_colors=True
MAX_MATERIALS = 4
BUDGETS = {               # triangle budgets per asset kind (see README.md)
    'hero': (3000, 12000),
    'prop': (300, 2000),
}
NAME_RE = re.compile(r'^[a-z0-9_]+$')
EXPORT_TYPES = {'MESH', 'CURVE', 'SURFACE', 'FONT', 'META'}
_LEGACY_AUTOSMOOTH = 'use_auto_smooth' in bpy.types.Mesh.bl_rna.properties  # <= 4.0
# Modifiers that do not depend on the object's frame (origin/rotation/scale); they stay live
# until export. Every other modifier (Mirror, Array, Bevel, ...) is baked before lib changes
# an object's frame, so the export always matches the scene as it was modelled.
_LATE_MODIFIERS = ('WEIGHTED_NORMAL', 'TRIANGULATE')
_WARNINGS = []            # warnings raised before export_gltf() (reported in its summary)


def log(*args):
    print('[lib]', *args, flush=True)


def _warn(msg):
    log('WARNING:', msg)
    if msg not in _WARNINGS:
        _WARNINGS.append(msg)


def _sync():
    """Refresh matrix_world after location/rotation/scale/parent changes
    (Blender only recomputes it on a depsgraph update)."""
    bpy.context.view_layer.update()


# --------------------------------------------------------------------------
# arguments and paths
# --------------------------------------------------------------------------

def script_args():
    """Arguments given after '--' on the blender command line."""
    argv = sys.argv
    return argv[argv.index('--') + 1:] if '--' in argv else []


def output_path(asset_name):
    """First argument after '--' if given, else <repo>/models/<asset_name>.gltf."""
    args = [a for a in script_args() if not a.startswith('-')]
    if args:
        return os.path.abspath(args[0])
    return os.path.join(MODELS_DIR, asset_name + '.gltf')


# --------------------------------------------------------------------------
# scene
# --------------------------------------------------------------------------

def reset_scene(seed=0):
    """Empty the file (objects, meshes, materials, curves, ...), set metric
    units at scale 1 and seed `random` so scripts are reproducible."""
    if bpy.context.object is not None and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    scene = bpy.context.scene
    for other in list(bpy.data.scenes):
        if other != scene:
            bpy.data.scenes.remove(other)
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.curves, bpy.data.cameras,
                 bpy.data.lights, bpy.data.images, bpy.data.textures, bpy.data.node_groups,
                 bpy.data.actions, bpy.data.armatures, bpy.data.collections):
        for block in list(coll):
            coll.remove(block)
    units = scene.unit_settings
    units.system = 'METRIC'
    units.length_unit = 'METERS'
    units.scale_length = 1.0
    scene.frame_set(1)
    random.seed(seed)
    del _WARNINGS[:]


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def rename(obj, name):
    """Give obj exactly `name` (Blender would silently append .001 on a clash)."""
    other = bpy.data.objects.get(name)
    if other is not None and other != obj:
        raise ValueError('object name %r is already used' % name)
    obj.name = name
    if obj.data is not None and getattr(obj.data, 'users', 2) == 1:
        obj.data.name = name
    return obj


def delete(obj):
    data = obj.data
    bpy.data.objects.remove(obj, do_unlink=True)
    if isinstance(data, bpy.types.Mesh) and data.users == 0:
        bpy.data.meshes.remove(data)


def duplicate(obj, name=None, linked=False):
    new = obj.copy()
    if obj.data is not None and not linked:
        new.data = obj.data.copy()
    link(new)
    if name:
        rename(new, name)
    return new


def mesh_object(name, verts, faces, material=None, location=(0, 0, 0)):
    """Make a mesh object from python lists (verts: [(x,y,z)], faces: [(i,j,k,...)])."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.validate()
    me.update()
    obj = link(bpy.data.objects.new(name, me))
    obj.location = location
    if material is not None:
        set_material(obj, material)
    return obj


def _bm_object(name, bm, material=None, location=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = link(bpy.data.objects.new(name, me))
    obj.location = location
    if material is not None:
        set_material(obj, material)
    return obj


# --------------------------------------------------------------------------
# colors and materials
# --------------------------------------------------------------------------

def _srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def lin(color):
    """Color -> linear (r, g, b, a). '#rgb', '#rrggbb', '#rrggbbaa' are sRGB;
    tuples/lists of 3 or 4 floats are taken as already linear."""
    if isinstance(color, str):
        h = color.lstrip('#')
        if len(h) == 3:
            h = ''.join(ch * 2 for ch in h)
        if len(h) not in (6, 8):
            raise ValueError('bad hex color %r' % color)
        rgb = [_srgb_to_linear(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4)]
        alpha = int(h[6:8], 16) / 255.0 if len(h) == 8 else 1.0
        return (rgb[0], rgb[1], rgb[2], alpha)
    vals = [float(v) for v in color]
    if len(vals) == 3:
        vals.append(1.0)
    return tuple(vals[:4])


def _socket(node, identifier):
    for s in list(node.inputs) + list(node.outputs):
        if s.identifier == identifier:
            return s
    raise KeyError(identifier)


def pbr_material(name, base_color='#cccccc', metallic=0.0, roughness=0.5,
                 emissive=None, emissive_strength=1.0, alpha=1.0,
                 vertex_colors=False, double_sided=False):
    """Metallic-roughness material that survives glTF export unchanged.

    emissive: color of the glow (None = no glow). emissive * strength above 1
      is written as emissiveFactor + KHR_materials_emissive_strength.
    alpha < 1 makes the material alphaMode BLEND (use sparingly).
    vertex_colors=True multiplies base_color by the mesh color attribute
      'Col' (see paint_vertex_colors()); glTF COLOR_0 does the same in Three.js.
    double_sided=False (default) keeps back-face culling on.
    Calling it again with an existing name rebuilds that material.
    """
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new('ShaderNodeOutputMaterial')
    out.location = (300, 0)
    bsdf = nodes.new('ShaderNodeBsdfPrincipled')
    links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    rgba = lin(base_color)
    a = float(alpha) * rgba[3]
    base = (rgba[0], rgba[1], rgba[2], 1.0)
    bsdf.inputs['Base Color'].default_value = base
    bsdf.inputs['Metallic'].default_value = float(metallic)
    bsdf.inputs['Roughness'].default_value = float(roughness)
    bsdf.inputs['IOR'].default_value = 1.5          # glTF default, no KHR_materials_ior
    bsdf.inputs['Alpha'].default_value = a
    if emissive is not None and emissive_strength > 0:
        bsdf.inputs['Emission Color'].default_value = lin(emissive)
        bsdf.inputs['Emission Strength'].default_value = float(emissive_strength)
    else:
        bsdf.inputs['Emission Color'].default_value = (0.0, 0.0, 0.0, 1.0)
        bsdf.inputs['Emission Strength'].default_value = 0.0
    if vertex_colors:
        # Color Attribute -> Mix(MULTIPLY, A=attribute, B=base color) -> Base Color.
        # The glTF exporter reads B as baseColorFactor and writes COLOR_0.
        vc = nodes.new('ShaderNodeVertexColor')
        vc.layer_name = VC_LAYER
        vc.location = (-500, 100)
        mix = nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.location = (-250, 100)
        _socket(mix, 'Factor_Float').default_value = 1.0
        links.new(vc.outputs['Color'], _socket(mix, 'A_Color'))
        _socket(mix, 'B_Color').default_value = base
        links.new(_socket(mix, 'Result_Color'), bsdf.inputs['Base Color'])
    mat.diffuse_color = (rgba[0], rgba[1], rgba[2], a)     # viewport color
    mat.metallic = float(metallic)
    mat.roughness = float(roughness)
    mat.use_backface_culling = not double_sided            # else glTF doubleSided
    mat.blend_method = 'BLEND' if a < 0.999 else 'OPAQUE'  # alphaMode BLEND / OPAQUE
    mat.shadow_method = 'HASHED' if a < 0.999 else 'OPAQUE'
    mat.show_transparent_back = False
    return mat


def set_material(obj, *materials):
    """Replace obj's material slots with `materials` (slot order = index order)."""
    obj.data.materials.clear()
    for m in materials:
        obj.data.materials.append(m)
    return obj


def add_material(obj, material):
    """Append a slot (or reuse an existing one) and return its index."""
    mats = obj.data.materials
    for i, m in enumerate(mats):
        if m == material:
            return i
    mats.append(material)
    return len(mats) - 1


def assign_faces(obj, material, predicate):
    """Give `material` to faces where predicate(center, normal) is true.
    center/normal are in object space (Blender axes: Z up, front +Y)."""
    idx = add_material(obj, material)
    for poly in obj.data.polygons:
        if predicate(poly.center.copy(), poly.normal.copy()):
            poly.material_index = idx
    return idx


def paint_vertex_colors(obj, color):
    """Fill the 'Col' color attribute. `color` is a color, or a function
    f(position, normal) -> color called per face corner (object space)."""
    me = obj.data
    attr = me.color_attributes.get(VC_LAYER)
    if attr is None:
        attr = me.color_attributes.new(VC_LAYER, 'BYTE_COLOR', 'CORNER')
    names = [a.name for a in me.color_attributes]
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = names.index(VC_LAYER)
    const = None if callable(color) else lin(color)
    for poly in me.polygons:
        for li in poly.loop_indices:
            if const is not None:
                attr.data[li].color = const
            else:
                v = me.vertices[me.loops[li].vertex_index]
                attr.data[li].color = lin(color(v.co.copy(), poly.normal.copy()))
    return attr


# --------------------------------------------------------------------------
# transforms, parts, modifiers
# --------------------------------------------------------------------------

def set_origin(obj, point=(0, 0, 0)):
    """Move obj's origin to a WORLD-space point without moving its geometry.
    Modifiers that depend on the origin (Mirror, Array, ...) are baked first, so the
    geometry stays exactly as it was."""
    if obj.type == 'MESH':
        _bake_shape_modifiers(obj)
    _sync()
    local = obj.matrix_world.inverted() @ Vector(point)
    if obj.type == 'MESH':
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        obj.data.transform(Matrix.Translation(-local))
    shift = Matrix.Translation(local)
    for child in obj.children:
        child.matrix_parent_inverse = Matrix.Translation(-local) @ child.matrix_parent_inverse
    obj.matrix_world = obj.matrix_world @ shift
    _sync()
    return obj


def parent(child, parent_obj):
    """Parent while keeping the child's world transform."""
    _sync()
    world = child.matrix_world.copy()
    child.parent = parent_obj
    child.matrix_parent_inverse = parent_obj.matrix_world.inverted()
    child.matrix_world = world
    _sync()
    return child


_set_parent = parent      # for functions whose `parent` argument hides parent()


def part(obj, name, pivot=None, keep_rotation=False):
    """Mark an animatable part: exact node name, origin at `pivot` (world point;
    default = keep current origin). apply_all_transforms() keeps a part's
    location (and rotation if keep_rotation) so the node pivots correctly."""
    rename(obj, name)
    if pivot is not None:
        set_origin(obj, pivot)
    obj['keep_location'] = True
    obj['keep_rotation'] = bool(keep_rotation)
    return obj


def _depsgraph():
    return bpy.context.evaluated_depsgraph_get()


def _bake(obj, mods):
    """Bake the modifiers `mods` of obj into its mesh, evaluated in stack order on the base
    mesh (as if they came first); obj's other modifiers stay live and run after them.
    Keeps materials, custom normals and the auto smooth setting."""
    mods = list(mods)
    if obj.type != 'MESH' or not mods:
        return obj
    others = [m for m in obj.modifiers if all(m != x for x in mods)]
    shown = [m.show_viewport for m in others]
    for m in others:
        m.show_viewport = False
    try:
        dg = _depsgraph()
        new = bpy.data.meshes.new_from_object(obj.evaluated_get(dg), preserve_all_data_layers=True,
                                              depsgraph=dg)
    finally:
        for m, s in zip(others, shown):
            m.show_viewport = s
    for m in mods:
        obj.modifiers.remove(m)
    old = obj.data
    obj.data = new
    if old.users == 0:
        name = old.name
        bpy.data.meshes.remove(old)
        new.name = name
    return obj


def apply_modifiers(obj):
    """Bake the whole modifier stack into the mesh (keeps materials, custom normals)."""
    return _bake(obj, obj.modifiers if obj.type == 'MESH' else [])


def _bake_shape_modifiers(obj):
    """Bake every modifier except the trailing Weighted Normal / Triangulate ones. Mirror,
    Array, Bevel, ... work in the object's local frame, so they are baked before lib changes
    that frame (set_origin(), part(), apply_all_transforms()); the export then matches the
    scene as it was modelled instead of depending on calls made later."""
    if obj.type != 'MESH':
        return obj
    mods = list(obj.modifiers)
    k = len(mods)
    while k and mods[k - 1].type in _LATE_MODIFIERS:
        k -= 1
    return _bake(obj, mods[:k])


def _flip_faces(me):
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()


def _depth(obj):
    d = 0
    while obj.parent is not None:
        obj, d = obj.parent, d + 1
    return d


def apply_all_transforms(objects=None):
    """Bake rotation/scale (and location) into mesh data so every node exports
    with an identity transform. Parts made with part() keep their location
    (their pivot), and their rotation if keep_rotation. Empties (sockets) and
    non-mesh objects (curves, text) keep their transform. Shape modifiers
    (Mirror, Array, Bevel, ...) are baked first, so nothing moves or changes.
    Children stay where they are; parent inverse matrices are reset."""
    _sync()
    scene_objs = list(bpy.context.scene.objects)
    objs = list(objects) if objects is not None else scene_objs
    for o in objs:
        _bake_shape_modifiers(o)
    _sync()
    world_all = {o: o.matrix_world.copy() for o in scene_objs}
    world = {o: world_all[o] for o in objs}
    target = {}
    for o in objs:
        w = world[o]
        if o.type != 'MESH':
            target[o] = w
            continue
        loc, rot, _scale = w.decompose()
        if o.get('keep_location'):
            t = Matrix.Translation(loc)
            if o.get('keep_rotation'):
                t = t @ rot.to_matrix().to_4x4()
        else:
            t = Matrix.Identity(4)
        target[o] = t
        if o.type == 'MESH':
            if o.data.users > 1:
                o.data = o.data.copy()
            m = t.inverted() @ w
            o.data.transform(m)
            if m.determinant() < 0:
                _flip_faces(o.data)
            o.data.update()
    for o in sorted(objs, key=_depth):
        o.matrix_parent_inverse = Matrix.Identity(4)
        o.matrix_world = target[o]
        _sync()
    # objects left out of `objects` keep their world transform even if a parent was baked
    chosen = set(objs)
    for o in sorted((o for o in scene_objs if o not in chosen), key=_depth):
        if not _same_matrix(o.matrix_world, world_all[o]):
            o.matrix_world = world_all[o]
            _sync()
    return objs


def _same_matrix(a, b, eps=1e-9):
    return all(abs(x - y) <= eps for ra, rb in zip(a, b) for x, y in zip(ra, rb))


def _readd_modifier(obj, mod):
    """Move `mod` to the end of the stack by re-creating it (4.0 has no move())."""
    new = obj.modifiers.new(mod.name + '_', mod.type)
    for p in mod.bl_rna.properties:
        if p.is_readonly or p.identifier in ('name', 'type', 'rna_type'):
            continue
        try:
            setattr(new, p.identifier, getattr(mod, p.identifier))
        except (AttributeError, TypeError):
            pass
    name = mod.name
    obj.modifiers.remove(mod)
    new.name = name


def _sort_modifiers(obj):
    """Keep WEIGHTED_NORMAL then TRIANGULATE at the end of the stack."""
    for kind in ('WEIGHTED_NORMAL', 'TRIANGULATE'):
        for m in [m for m in obj.modifiers if m.type == kind]:
            _readd_modifier(obj, m)


def _set_auto_smooth(me, angle_deg):
    if _LEGACY_AUTOSMOOTH:
        me.use_auto_smooth = True
        me.auto_smooth_angle = math.radians(angle_deg)
    else:  # Blender 4.1+: sharp edges from angle
        me.set_sharp_from_angle(angle=math.radians(angle_deg))


def _between(soft, sharp, top=90.0):
    """An auto-smooth / bevel-limit angle (deg) halfway between the largest edge angle that
    must stay soft and the smallest that must stay hard (default: a right angle stays hard).
    Never equal to an angle the geometry actually has, so float noise cannot pick sides."""
    lo = max(soft) if soft else 0.0
    hi = min(sharp) if sharp else top
    return 0.5 * (lo + hi)


def _bevelled_smooth_angle(sharp, soft, segments):
    """Auto-smooth angle after bevelling the edges of angle `sharp` with `segments`: one
    segment keeps crisp chamfers (each bevel step is half the edge angle); two or more round
    the bevel (steps up to edge angle / segments must all be soft). `soft` edges stay soft."""
    if segments <= 1:
        return _between(soft, [a * 0.5 for a in sharp])
    return _between(list(soft) + [a / segments for a in sharp], [])


def _ambiguous_edges(me, angle, tol_deg=0.25):
    """Edges between two smooth faces whose angle is within tol of the auto-smooth angle
    (radians): whether they come out hard or soft is decided by float noise."""
    bm = bmesh.new()
    bm.from_mesh(me)
    tol = math.radians(tol_deg)
    n = 0
    for e in bm.edges:
        if e.smooth and len(e.link_faces) == 2 and all(f.smooth for f in e.link_faces):
            if abs(e.calc_face_angle(0.0) - angle) < tol:
                n += 1
    bm.free()
    return n


def _check_smoothing(obj, me=None):
    me = me or obj.data
    if _LEGACY_AUTOSMOOTH and me.use_auto_smooth and me.auto_smooth_angle < math.pi - 1e-4:
        n = _ambiguous_edges(me, me.auto_smooth_angle)
        if n:
            _warn('%r: %d edges are within 0.25 deg of its smoothing angle %.1f deg, so float noise '
                  'decides hard vs soft (use an angle between the edge angles, e.g. not 360/segments)'
                  % (obj.name, n, math.degrees(me.auto_smooth_angle)))


def shade_smooth(obj, angle=30.0, weighted=False):
    """Smooth shading with edges sharper than `angle` degrees kept hard.
    weighted=True adds a Weighted Normal modifier (face-area, keep sharp):
    big flat faces stay flat and bevels blend - the usual hard-surface look."""
    me = obj.data
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    _set_auto_smooth(me, angle)
    if weighted and not any(m.type == 'WEIGHTED_NORMAL' for m in obj.modifiers):
        wn = obj.modifiers.new('WeightedNormal', 'WEIGHTED_NORMAL')
        wn.mode = 'FACE_AREA'
        wn.weight = 50
        wn.keep_sharp = True
        wn.thresh = 0.01
    _sort_modifiers(obj)
    me.update()
    return obj


def shade_flat(obj):
    me = obj.data
    me.polygons.foreach_set('use_smooth', [False] * len(me.polygons))
    me.update()
    return obj


def triangulate(obj=None):
    """Add a Triangulate modifier (beauty, keeps custom normals) at the end of
    the stack of obj, or of every mesh object when obj is None. Applied at
    export, so Blender's and the game's triangles are the same."""
    objs = [obj] if obj is not None else [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in objs:
        if not any(m.type == 'TRIANGULATE' for m in o.modifiers):
            t = o.modifiers.new('Triangulate', 'TRIANGULATE')
            t.quad_method = 'BEAUTY'
            t.ngon_method = 'BEAUTY'
            t.min_vertices = 4
            t.keep_custom_normals = True
        _sort_modifiers(o)
    return obj


def _freeze_shading(obj):
    """Store obj's current split normals as custom normals with explicit sharp
    edges and auto smooth 180 deg, so joining meshes keeps every part's shading."""
    me = obj.data
    if not _LEGACY_AUTOSMOOTH:
        return
    if not me.use_auto_smooth:
        me.use_auto_smooth = True
        me.auto_smooth_angle = math.pi
        return
    _check_smoothing(obj)
    me.calc_normals_split()
    normals = [tuple(l.normal) for l in me.loops]
    angle = me.auto_smooth_angle
    if angle < math.pi - 1e-4:
        bm = bmesh.new()
        bm.from_mesh(me)
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > angle + 1e-6:
                e.smooth = False
        bm.to_mesh(me)
        bm.free()
    me.auto_smooth_angle = math.pi
    me.normals_split_custom_set(normals)


def join(objects, name):
    """Join meshes into one object called `name` (modifiers applied first,
    shading preserved). Join static parts to save draw calls. Children of any
    joined object become children of the result (Blender would drop the link)."""
    objects = list(objects)
    for o in objects:
        apply_modifiers(o)
        if o.data.users > 1:
            o.data = o.data.copy()
        _freeze_shading(o)
    target = objects[0]
    orphans = [c for o in objects[1:] for c in o.children if all(c != x for x in objects)]
    with bpy.context.temp_override(active_object=target, object=target,
                                   selected_objects=objects, selected_editable_objects=objects):
        bpy.ops.object.join()
    for c in orphans:
        parent(c, target)
    return rename(target, name)


# --------------------------------------------------------------------------
# modelling helpers
# --------------------------------------------------------------------------

def bevel(obj, width=0.02, segments=2, angle=30.0, profile=0.5, harden=False, clamp=True):
    """Bevel edges sharper than `angle` degrees (modifier, baked before the object's frame
    changes, see apply_all_transforms()). With segments >= 2 the bevel is meant to look
    round: give shade_smooth() an angle above edge-angle/segments (60 for 90-degree edges
    and 2 segments), or the middle of the bevel shows a crease. bevel_box() and
    cylinder() do this for you."""
    m = obj.modifiers.new('Bevel', 'BEVEL')
    m.width = width
    m.segments = segments
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(angle)
    m.profile = profile
    m.use_clamp_overlap = clamp
    m.miter_outer = 'MITER_ARC' if segments > 1 else 'MITER_SHARP'
    m.harden_normals = harden
    if harden and _LEGACY_AUTOSMOOTH:
        obj.data.use_auto_smooth = True
    _sort_modifiers(obj)
    return m


def bevel_box(name, size=(1, 1, 1), location=(0, 0, 0), rotation=(0, 0, 0), bevel_width=0.02,
              segments=2, material=None, angle=30.0, origin='center'):
    """Box of `size` (x, y, z) with bevelled edges and weighted normals: segments=1 gives
    crisp chamfers, 2+ round bevels. The bevel is limited to 45% of the thinnest side
    (a wider one would collapse the box). origin='center' or 'bottom' (bottom face at
    the location)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size
    dz = sz * 0.5 if origin == 'bottom' else 0.0
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz + dz))
    obj = _bm_object(name, bm, material, location)
    obj.rotation_euler = [math.radians(a) for a in rotation]
    smooth_angle = angle
    if bevel_width > 0:
        limit = 0.45 * min(abs(s) for s in size)
        if bevel_width > limit:
            _warn('bevel_box %r: bevel_width %.4g is more than 45%% of its thinnest side, using %.4g'
                  % (name, bevel_width, limit))
            bevel_width = limit
        bevel(obj, bevel_width, segments, angle)
        if segments > 1:
            smooth_angle = max(angle, _bevelled_smooth_angle([90.0], [], segments))
    shade_smooth(obj, angle=smooth_angle, weighted=bevel_width > 0)
    return obj


def lathe(name, profile, segments=32, location=(0, 0, 0), material=None, smooth=True,
          angle=40.0, phase=0.0, cap=True, column_scale=None):
    """Revolve a profile around the local Z axis.

    profile: [(radius, z), ...] from bottom to top (radius 0 makes a pole).
    segments: around the axis (6-8 give faceted prisms, 24-48 look round).
    phase: start angle in degrees. column_scale: optional per-segment radius
    multipliers (keeps facets planar; good for irregular crystals).
    cap: close open bottom/top rings with n-gons.
    smooth: smooth shading with `angle` auto smooth, else flat facets."""
    bm = bmesh.new()
    rings = []
    for (r, z) in profile:
        if r <= 1e-9:
            rings.append([bm.verts.new((0.0, 0.0, z))])
            continue
        ring = []
        for j in range(segments):
            a = math.radians(phase) + 2.0 * math.pi * j / segments
            s = column_scale[j] if column_scale else 1.0
            ring.append(bm.verts.new((r * s * math.cos(a), r * s * math.sin(a), z)))
        rings.append(ring)
    for lo, hi in zip(rings, rings[1:]):
        if len(lo) == 1 and len(hi) == 1:
            continue
        for j in range(segments):
            k = (j + 1) % segments
            if len(lo) == 1:
                bm.faces.new((lo[0], hi[k], hi[j]))
            elif len(hi) == 1:
                bm.faces.new((lo[j], lo[k], hi[0]))
            else:
                bm.faces.new((lo[j], lo[k], hi[k], hi[j]))
    if cap and len(rings[0]) > 1:
        bm.faces.new(list(reversed(rings[0])))
    if cap and len(rings[-1]) > 1:
        bm.faces.new(rings[-1])
    obj = _bm_object(name, bm, material, location)
    if smooth:
        shade_smooth(obj, angle=angle)
    return obj


def cylinder(name, radius=0.5, depth=1.0, segments=24, location=(0, 0, 0), rotation=(0, 0, 0),
             material=None, bevel_width=0.0, bevel_segments=2, origin='bottom', cap=True, smooth=None):
    """Cylinder or prism along local Z with flat caps (optionally bevelled).
    smooth=True: round, smooth sides; False: flat-sided prism (hex tile, hex nut, octagonal
    post) whose side edges are bevelled too; None (default): smooth when segments > 8.
    Corners sit at phase 0 (+X), so with 6 segments a flat side faces front (+Y).
    origin='bottom' (default) or 'center'."""
    facet = 360.0 / segments          # angle between neighbouring side faces
    if smooth is None:
        smooth = segments > 8
    hard = [90.0] if smooth else [90.0, facet]
    soft = [facet] if smooth else []
    limit = _between(soft, hard)      # bevel these edges / keep them hard
    z0 = 0.0 if origin == 'bottom' else -depth * 0.5
    obj = lathe(name, [(radius, z0), (radius, z0 + depth)], segments, location, material,
                smooth=True, angle=limit, cap=cap)
    obj.rotation_euler = [math.radians(a) for a in rotation]
    if bevel_width > 0:
        bevel(obj, bevel_width, bevel_segments, angle=limit)
        shade_smooth(obj, angle=_bevelled_smooth_angle(hard, soft, bevel_segments), weighted=True)
    return obj


def ico_sphere(name, radius=0.5, subdivisions=2, location=(0, 0, 0), material=None, smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    obj = _bm_object(name, bm, material, location)
    if smooth:
        shade_smooth(obj, angle=80.0)
    return obj


def uv_sphere(name, radius=0.5, segments=24, rings=12, location=(0, 0, 0), material=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    obj = _bm_object(name, bm, material, location)
    shade_smooth(obj, angle=80.0)
    return obj


def curve_to_mesh(name, points, radius=0.02, radii=None, resolution=8, bevel_resolution=2,
                  cyclic=False, kind='BEZIER', material=None, caps=True, smooth=True, angle=None):
    """Tube along a curve through `points` (world space), converted to a mesh.
    kind='BEZIER' (smooth, auto handles) or 'POLY' (straight segments).
    radii: optional per-point multipliers of `radius` (tapering).
    Cross-section has 4 + 2*bevel_resolution sides. smooth=True shades the tube round
    with end caps kept hard; `angle` overrides the auto-smooth angle (default: halfway
    between the cross-section's side angle and 90 degrees, a square tube stays faceted)."""
    sides = 4 + 2 * bevel_resolution
    if angle is None:
        angle = 60.0 if sides <= 4 else _between([360.0 / sides], [90.0])
    cu = bpy.data.curves.new(name + '_curve', 'CURVE')
    cu.dimensions = '3D'
    cu.resolution_u = resolution
    cu.bevel_mode = 'ROUND'
    cu.bevel_depth = radius
    cu.bevel_resolution = bevel_resolution
    cu.use_fill_caps = caps
    cu.twist_mode = 'MINIMUM'
    if kind == 'BEZIER':
        sp = cu.splines.new('BEZIER')
        sp.bezier_points.add(len(points) - 1)
        for i, p in enumerate(points):
            bp = sp.bezier_points[i]
            bp.co = p
            bp.handle_left_type = bp.handle_right_type = 'AUTO'
            bp.radius = radii[i] if radii else 1.0
    else:
        sp = cu.splines.new('POLY')
        sp.points.add(len(points) - 1)
        for i, p in enumerate(points):
            sp.points[i].co = (p[0], p[1], p[2], 1.0)
            sp.points[i].radius = radii[i] if radii else 1.0
    sp.use_cyclic_u = cyclic
    tmp = link(bpy.data.objects.new(name + '_tmp', cu))
    dg = _depsgraph()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.curves.remove(cu)
    me.name = name
    obj = link(bpy.data.objects.new(name, me))
    if material is not None:
        set_material(obj, material)
    if smooth:
        shade_smooth(obj, angle=angle)
    return obj


def array(obj, count, offset=(1.0, 0.0, 0.0), relative=True, merge=False, apply=False):
    """Array modifier: `count` copies stepped by `offset` along the object's LOCAL axes
    (relative = in object sizes, else meters); rotate the object and the row rotates with
    it. Baked before the object's frame changes (set_origin/part/apply_all_transforms)."""
    m = obj.modifiers.new('Array', 'ARRAY')
    m.count = count
    m.use_relative_offset = relative
    m.use_constant_offset = not relative
    if relative:
        m.relative_offset_displace = offset
    else:
        m.constant_offset_displace = offset
    m.use_merge_vertices = merge
    _sort_modifiers(obj)
    if apply:
        apply_modifiers(obj)
    return obj


def radial_array(obj, count, axis='Z', center=(0, 0, 0), merge=False):
    """Bake `count` copies of obj rotated evenly around a WORLD axis through
    `center` (bolts on a ring, rotor blades, ...). Modifiers are applied first."""
    apply_modifiers(obj)
    _sync()
    axis_vec = {'X': Vector((1, 0, 0)), 'Y': Vector((0, 1, 0)), 'Z': Vector((0, 0, 1))}[axis.upper()]
    mw = obj.matrix_world.copy()
    mwi = mw.inverted()
    c = Matrix.Translation(Vector(center))
    ci = Matrix.Translation(-Vector(center))
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    for k in range(1, count):
        rot = Matrix.Rotation(2.0 * math.pi * k / count, 4, axis_vec)
        dup = bmesh.ops.duplicate(bm, geom=geom)
        verts = [g for g in dup['geom'] if isinstance(g, bmesh.types.BMVert)]
        bmesh.ops.transform(bm, matrix=mwi @ c @ rot @ ci @ mw, verts=verts)
    if merge:
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def mirror(obj, axis='X', bisect=False, merge=True, threshold=0.0005, about=None, apply=True):
    """Add the mirrored copy of obj's geometry NOW (baked at the call, so later calls cannot
    move the mirror plane). The plane(s) perpendicular to `axis` ('X', 'XY', ...) go through:
      about=None         the object's own origin, its LOCAL axes (Blender's Mirror modifier);
      about=<object>     that object's origin and local axes;
      about=(x, y, z)    that WORLD point, WORLD axes - about=(0, 0, 0) mirrors across the
                         asset's center plane: model the +X half anywhere, get both halves.
    bisect cuts away geometry on the far side first; merge welds vertices on the plane.
    Runs before obj's Bevel/Weighted Normal/Triangulate (seams get bevelled like the rest).
    `apply` is kept for old scripts and ignored."""
    helper = None
    if about is not None and not isinstance(about, bpy.types.Object):
        helper = link(bpy.data.objects.new(obj.name + '_mirror_plane', None))
        helper.location = Vector(about)
        _sync()
        about = helper
    m = obj.modifiers.new('Mirror', 'MIRROR')
    flags = [a in axis.upper() for a in 'XYZ']
    m.use_axis = flags
    m.use_bisect_axis = flags if bisect else [False, False, False]
    m.use_mirror_merge = merge
    m.merge_threshold = threshold
    if about is not None:
        m.mirror_object = about
    if not bisect:   # a copy mirrored onto the original (object straddles the plane) is a mistake
        _sync()
        frame = (about if about is not None else obj).matrix_world
        m.show_viewport = False                      # measure the geometry before mirroring
        ev = obj.evaluated_get(_depsgraph())
        pts = [ev.matrix_world @ v.co for v in ev.to_mesh().vertices]
        ev.to_mesh_clear()
        m.show_viewport = True
        for k, on in enumerate(flags):
            if not on or not pts:
                continue
            n = (frame.to_3x3() @ Vector([1.0 if i == k else 0.0 for i in range(3)])).normalized()
            p0 = frame.translation
            d = [(p - p0).dot(n) for p in pts]
            lo, hi = min(d), max(d)
            if min(hi, -lo) > max(threshold, 0.01 * (hi - lo)):
                _warn('mirror(%r, %r): the object spans the mirror plane (%.3f to %.3f m from it), so the '
                      'mirrored copy overlaps it; model one side only, use bisect=True, or about=(0, 0, 0) '
                      'for the asset center plane' % (obj.name, 'XYZ'[k], lo, hi))
    try:
        # bake shape modifiers up to and including the mirror; bevel/normals stay after it
        _bake(obj, [x for x in obj.modifiers if x.type not in ('BEVEL',) + _LATE_MODIFIERS])
    finally:
        if helper is not None:
            bpy.data.objects.remove(helper, do_unlink=True)
    return obj


def socket(name, location, direction=(0, 1, 0), up=(0, 0, 1), parent=None):
    """Empty marking an attachment / FX point (exported as a node without a mesh): name it
    socket_<what>. `location` is a world point; its local +Y (Blender) = local -Z in Three.js
    points along `direction` (world, Blender axes; default front), its local +Z (= Three.js
    +Y) as close to `up` as possible. parent: the part it moves with (turret, barrel, ...)."""
    obj = link(bpy.data.objects.new(name, None))
    rename(obj, name)
    obj.empty_display_type = 'ARROWS'
    obj.empty_display_size = 0.05
    fwd = Vector(direction).normalized()
    upv = Vector(up)
    if abs(fwd.dot(upv.normalized())) > 0.999:
        upv = Vector((1, 0, 0)) if abs(fwd.x) < 0.9 else Vector((0, 0, 1))
    right = fwd.cross(upv).normalized()
    upv = right.cross(fwd).normalized()
    rot = Matrix((right, fwd, upv)).transposed()       # columns = local X, Y, Z
    obj.matrix_world = Matrix.Translation(Vector(location)) @ rot.to_4x4()
    _sync()
    if parent is not None:
        _set_parent(obj, parent)
    return obj


# --------------------------------------------------------------------------
# inspection
# --------------------------------------------------------------------------

def exported_objects():
    """Objects the exporter will write as meshes (visible geometry objects)."""
    return [o for o in bpy.context.scene.objects if o.type in EXPORT_TYPES and o.visible_get()]


def _yup(v):
    return [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]


def stats(objects=None):
    """Triangles, vertices, materials and bounds of the evaluated (modifiers
    applied) scene. Bounds are given in glTF/Three.js axes (+Y up, -Z front)."""
    dg = _depsgraph()
    objs = list(objects) if objects is not None else exported_objects()
    tris = verts = 0
    mats = []
    per = []
    lo = [math.inf] * 3
    hi = [-math.inf] * 3
    for o in objs:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        t = len(me.loop_triangles)
        used = sorted({p.material_index for p in me.polygons})
        names = []
        for i in used:
            m = me.materials[i] if i < len(me.materials) else None
            names.append(m.name if m else '<none>')
        for n in names:
            if n not in mats:
                mats.append(n)
        mw = ev.matrix_world
        for v in me.vertices:
            w = mw @ v.co
            for k in range(3):
                lo[k] = min(lo[k], w[k])
                hi[k] = max(hi[k], w[k])
        per.append({'name': o.name, 'tris': t, 'verts': len(me.vertices), 'materials': names})
        tris += t
        verts += len(me.vertices)
        ev.to_mesh_clear()
    if tris == 0:
        lo = hi = [0.0, 0.0, 0.0]
    ymin, ymax = _yup(lo), _yup(hi)
    bmin = [min(a, b) for a, b in zip(ymin, ymax)]
    bmax = [max(a, b) for a, b in zip(ymin, ymax)]
    return {
        'tris': tris, 'verts': verts, 'materials': mats, 'objects': per,
        'bounds': {'min': bmin, 'max': bmax,
                   'size': [round(b - a, 5) for a, b in zip(bmin, bmax)]},
    }


def check_budget(st, kind):
    """Warnings for a stats() dict against BUDGETS[kind] and MAX_MATERIALS."""
    warns = []
    if kind in BUDGETS:
        lo, hi = BUDGETS[kind]
        if not lo <= st['tris'] <= hi:
            warns.append('%s budget is %d-%d tris, asset has %d' % (kind, lo, hi, st['tris']))
    if len(st['materials']) > MAX_MATERIALS:
        warns.append('%d materials (max %d): %s' % (len(st['materials']), MAX_MATERIALS,
                                                     ', '.join(st['materials'])))
    return warns


def _lint(objs, st):
    warns = []
    for o in bpy.context.scene.objects:
        if not o.visible_get():
            continue
        if not NAME_RE.match(o.name):
            warns.append('name %r is not lowercase snake_case [a-z0-9_]; Three.js sees %r'
                         % (o.name, re.sub(r'[\[\].:/]', '', re.sub(r'\s', '_', o.name))))
        if o.type == 'MESH' and (len(o.data.materials) == 0 or not any(o.data.materials)):
            warns.append('mesh %r has no material (exports as default white)' % o.name)
        if o.type in ('CAMERA', 'LIGHT'):
            warns.append('%s %r is not exported' % (o.type.lower(), o.name))
        if o.name.startswith('socket') and o.type != 'EMPTY':
            warns.append('%r is a %s; sockets are empties (L.socket()), geometry would be drawn'
                         % (o.name, o.type.lower()))
    for o in objs:
        for m in o.data.materials if hasattr(o.data, 'materials') else []:
            if m is not None and not m.use_backface_culling:
                warns.append('material %r is double sided (pbr_material(double_sided=True)?)' % m.name)
    for p in st['objects']:
        if re.match(r'^glow(_|$)', p['name']) and len(p['materials']) > 1:
            warns.append('%r has %d materials: Three.js r128 loads it as a Group of meshes %s_1, %s_2, ... '
                         'with no .material to pulse; give a glow part one material'
                         % (p['name'], len(p['materials']), p['name'], p['name']))
    # smoothing decided by float noise (an edge angle equal to the auto-smooth angle)
    if _LEGACY_AUTOSMOOTH:
        dg = _depsgraph()
        for o in objs:
            if o.type == 'MESH' and o.data.use_auto_smooth and o.data.auto_smooth_angle < math.pi - 1e-4:
                ev = o.evaluated_get(dg)
                me = ev.to_mesh()
                _check_smoothing(o, me)
                ev.to_mesh_clear()
    return sorted(set(warns + _WARNINGS))


# --------------------------------------------------------------------------
# export
# --------------------------------------------------------------------------

def _uses_textures():
    for m in bpy.data.materials:
        if m.use_nodes and any(n.type == 'TEX_IMAGE' for n in m.node_tree.nodes):
            return True
    return False


def gltf_summary(gltf):
    """Triangles/vertices/draw calls/nodes/materials of a parsed glTF dict."""
    acc = gltf.get('accessors', [])
    tris = verts = prims = 0
    for mesh in gltf.get('meshes', []):
        for p in mesh['primitives']:
            prims += 1
            n = acc[p['attributes']['POSITION']]['count']
            verts += n
            if p.get('mode', 4) == 4:
                tris += (acc[p['indices']]['count'] if 'indices' in p else n) // 3
    return {
        'tris': tris, 'verts': verts, 'draw_calls': prims,
        'nodes': [n.get('name', '') for n in gltf.get('nodes', [])],
        'materials': [m.get('name', '') for m in gltf.get('materials', [])],
        'extensions': gltf.get('extensionsUsed', []),
    }


def _geometry_problems(gltf, blobs):
    """Shading defects the glTF validator cannot see, per node (mesh space):
    triangles whose winding (the side Three.js draws) points against their vertex
    normals, closed parts that are inside out (negative volume), and triangles that
    exist twice with the same orientation (a copy laid onto the original)."""
    import numpy as np
    acc, views = gltf.get('accessors', []), gltf.get('bufferViews', [])
    kinds = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    sizes = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

    def read(i):
        a = acc[i]
        v = views[a['bufferView']]
        dt, n = np.dtype(kinds[a['componentType']]), sizes[a['type']]
        if v.get('byteStride', 0) not in (0, n * dt.itemsize):
            return None
        off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(blobs[v['buffer']], dt, a['count'] * n, off).reshape(a['count'], n)

    problems = []
    for node in gltf.get('nodes', []):
        if 'mesh' not in node:
            continue
        name = node.get('name', '?')
        P, T, against = [], [], 0
        for p in gltf['meshes'][node['mesh']]['primitives']:
            if p.get('mode', 4) != 4 or 'indices' not in p:
                continue
            pos = read(p['attributes']['POSITION'])
            idx = read(p['indices'])
            if pos is None or idx is None:
                continue
            t = idx.reshape(-1, 3).astype(np.int64)
            a, b, c = pos[t[:, 0]], pos[t[:, 1]], pos[t[:, 2]]
            fn = np.cross(b - a, c - a)
            real = np.linalg.norm(fn, axis=1) > 1e-12
            if 'NORMAL' in p['attributes']:
                nor = read(p['attributes']['NORMAL'])
                if nor is not None:
                    vn = nor[t[:, 0]] + nor[t[:, 1]] + nor[t[:, 2]]
                    against += int(((fn * vn).sum(axis=1) < 0)[real].sum())
            T.append(t[real] + sum(len(x) for x in P))
            P.append(pos)
        if not P:
            continue
        if against:
            problems.append('%r: %d triangles face against their own normals (inverted: they render '
                            'dark or vanish)' % (name, against))
        pos = np.concatenate(P).astype(np.float64)
        tri = np.concatenate(T) if T else np.zeros((0, 3), np.int64)
        _, weld = np.unique(np.round(pos / 1e-5).astype(np.int64), axis=0, return_inverse=True)
        tw = weld.reshape(-1)[tri]
        # same-orientation duplicates: rotate each triangle so its smallest index comes first
        r = np.argmin(tw, axis=1)
        canon = np.stack([tw[np.arange(len(tw)), (r + k) % 3] for k in range(3)], axis=1)
        _, counts = np.unique(canon, axis=0, return_counts=True)
        dup = int((counts - 1)[counts > 1].sum())
        if dup:
            problems.append('%r: %d duplicate triangles lie on top of others (a copy laid onto the '
                            'original, e.g. a mirror across a plane the part straddles)' % (name, dup))
        # inside-out closed parts: connected components (shared welded vertices), all edges used twice
        parent_of = list(range(int(tw.max()) + 1 if len(tw) else 0))

        def root(x):
            while parent_of[x] != x:
                parent_of[x] = parent_of[parent_of[x]]
                x = parent_of[x]
            return x
        for u, v, w in tw.tolist():
            ru, rv, rw = root(u), root(v), root(w)
            parent_of[rv] = ru
            parent_of[root(rw)] = ru
        comp = np.array([root(u) for u in tw[:, 0].tolist()], dtype=np.int64)
        edges = np.sort(np.concatenate([tw[:, [0, 1]], tw[:, [1, 2]], tw[:, [2, 0]]]), axis=1)
        ecomp = np.concatenate([comp, comp, comp])
        _, einv, ecount = np.unique(edges, axis=0, return_inverse=True, return_counts=True)
        open_comps = set(ecomp[ecount[einv.reshape(-1)] != 2].tolist())
        a, b, c = pos[tri[:, 0]], pos[tri[:, 1]], pos[tri[:, 2]]
        vol = np.einsum('ij,ij->i', a, np.cross(b, c)) / 6.0
        inside_out = 0
        for cid in np.unique(comp).tolist():
            if cid not in open_comps and vol[comp == cid].sum() < -1e-12:
                inside_out += 1
        if inside_out:
            problems.append('%r: %d closed parts are inside out (faces point inward; check the face '
                            'order of mesh_object() or a negative scale)' % (name, inside_out))
    return problems


def export_gltf(path, budget=None, animations=False, texcoords=None):
    """Write ONE self-contained .gltf (JSON text, buffers and images embedded
    as base64 data URIs): +Y up, modifiers applied, only visible objects, no
    cameras/lights/extras, materials kept (emission = color x strength; if a channel
    of that exceeds 1 it is normalized and the factor goes to
    KHR_materials_emissive_strength). Same scene -> byte-identical file.

    budget: 'hero' or 'prop' to print budget warnings.
    animations: also export actions (off by default; the game animates parts).
    texcoords: export UVs (default: only if a material uses an image texture).
    Returns a summary dict (also printed as one 'GLTF_EXPORT {...}' line)."""
    path = os.path.abspath(path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if bpy.context.object is not None and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    objs = exported_objects()
    st = stats(objs)
    warns = _lint(objs, st)
    if budget:
        warns += check_budget(st, budget)
    if texcoords is None:
        texcoords = _uses_textures()
    tmp = tempfile.mkdtemp(prefix='gltf_export_')
    try:
        tmp_file = os.path.join(tmp, 'asset.gltf')
        bpy.ops.export_scene.gltf(
            filepath=tmp_file, check_existing=False, export_format='GLTF_SEPARATE',
            export_yup=True, export_apply=True, export_cameras=False, export_lights=False,
            export_extras=False, export_animations=animations, export_texcoords=texcoords,
            export_normals=True, export_tangents=False, export_colors=True,
            export_attributes=False, export_materials='EXPORT', export_image_format='AUTO',
            use_selection=False, use_visible=True, use_renderable=False,
            use_active_collection=False, use_mesh_edges=False, use_mesh_vertices=False,
            export_morph=False, export_skins=False, export_gpu_instances=False,
            export_original_specular=False, will_save_settings=False)
        with open(tmp_file, encoding='utf-8') as f:
            gltf = json.load(f)
        blobs = []
        for buf in gltf.get('buffers', []):
            uri = buf.get('uri') or ''
            if uri.startswith('data:'):
                data = base64.b64decode(uri.split(',', 1)[1])
            else:
                with open(os.path.join(tmp, uri), 'rb') as f:
                    data = f.read()
                buf['uri'] = 'data:application/octet-stream;base64,' + base64.b64encode(data).decode('ascii')
            blobs.append(data)
        try:
            warns += _geometry_problems(gltf, blobs)
        except Exception as e:  # a checker bug must not stop the export
            warns.append('geometry check failed: %r' % (e,))
        for img in gltf.get('images', []):
            uri = img.get('uri')
            if uri and not uri.startswith('data:'):
                with open(os.path.join(tmp, uri), 'rb') as f:
                    data = f.read()
                mime = img.get('mimeType') or ('image/jpeg' if uri.lower().endswith(('.jpg', '.jpeg'))
                                               else 'image/webp' if uri.lower().endswith('.webp')
                                               else 'image/png')
                img['uri'] = 'data:%s;base64,%s' % (mime, base64.b64encode(data).decode('ascii'))
                img.pop('mimeType', None)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    # belt and braces: nothing but meshes/materials/nodes
    gltf.pop('cameras', None)
    if 'extensionsUsed' in gltf:
        gltf['extensionsUsed'] = [e for e in gltf['extensionsUsed'] if e != 'KHR_lights_punctual']
        if not gltf['extensionsUsed']:
            del gltf['extensionsUsed']
    if 'extensions' in gltf:
        gltf['extensions'].pop('KHR_lights_punctual', None)
        if not gltf['extensions']:
            del gltf['extensions']
    text = json.dumps(gltf, indent=1, separators=(',', ':'), ensure_ascii=True, allow_nan=False) + '\n'
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    summary = gltf_summary(gltf)
    summary.update({
        'file': os.path.relpath(path, REPO_ROOT) if path.startswith(REPO_ROOT + os.sep) else path,
        'bytes': len(text.encode('utf-8')),
        'sha256': hashlib.sha256(text.encode('utf-8')).hexdigest()[:16],
        'blender_tris': st['tris'], 'bounds': st['bounds'], 'objects': st['objects'],
        'warnings': warns,
    })
    for w in warns:
        if w not in _WARNINGS:          # those were printed when they were raised
            log('WARNING:', w)
    log('exported %s: %d tris, %d verts, %d draw calls, %d materials, size %s m'
        % (summary['file'], summary['tris'], summary['verts'], summary['draw_calls'],
           len(summary['materials']), 'x'.join('%.3f' % s for s in st['bounds']['size'])))
    print('GLTF_EXPORT ' + json.dumps(summary, separators=(',', ':')), flush=True)
    return summary
