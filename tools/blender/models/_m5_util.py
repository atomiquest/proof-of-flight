"""Private helpers for batch M5 (function crests and the commit badge). Not an asset.

Imported by tools/blender/models/crest_*.py and badge_plaque.py after lib:

    HERE = os.path.dirname(os.path.abspath(__file__))
    sys.path.insert(0, os.path.join(HERE, '..'))
    sys.path.insert(0, HERE)
    import lib as L
    import _m5_util as U

Conventions shared by the batch (ASSETS.md sections 1 and 7):
  * `body` is the tintable material: '#ffffff' with vertex colours, painted as the two-stop
    vertical gradient #b8b8b8 (lowest point) -> #ffffff (top) with L.paint_vertex_colors().
    The game multiplies it by the crest colour (instance colour, Lambert shading).
  * Faces of other materials in the same node get white vertex colours (no change), because
    the glTF exporter writes COLOR_0 for every primitive of a mesh that has the attribute and
    GLTFLoader then turns vertexColors on for that primitive.
  * 2D outlines that must read correctly to the player are authored in SCREEN coordinates
    (sx to the viewer's right, z up, as the player sees the asset's front) and converted with
    screen_to_x(): the viewer facing the front (Blender +Y) has Blender +X on their LEFT.
  * The game renders crests without shadows and at about half the turntable's light, so
    recesses, slots, inked lines and dimples carry their darkness in vertex colour: give
    those parts a marker('<tag>') material, list '_<tag>' in paint_gradient(tinted=...),
    then shade_marked(obj, {'<tag>': factor}) multiplies their colour and folds them back
    into `body` (the marker never reaches the export).
"""
import math

import bmesh
import lib as L

GRAD_LO = 0xb8 / 255.0          # sRGB value of the gradient's low stop (#b8b8b8)
WHITE = (1.0, 1.0, 1.0, 1.0)


def s2l(c):
    """sRGB channel (0..1) -> linear."""
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def grey(t, lo=GRAD_LO):
    """Linear RGBA of the tint gradient at t in [0, 1] (0 = #b8b8b8, 1 = #ffffff),
    interpolated in sRGB so the ramp looks even."""
    t = min(1.0, max(0.0, t))
    v = s2l(lo + (1.0 - lo) * t)
    return (v, v, v, 1.0)


def body_material(roughness=0.6):
    """The tintable crest material: white, vertex colours on (ASSETS.md section 1)."""
    return L.pbr_material('body', '#ffffff', metallic=0.0, roughness=roughness, vertex_colors=True)


def paint_gradient(obj, tinted=('body',), other=None):
    """Paint obj's 'Col' attribute with L.paint_vertex_colors(): the two-stop gradient by WORLD
    height, from the lowest point of the faces using a material named in `tinted` (#b8b8b8) to
    their top (#ffffff). Faces of any other material are then set to other(world_pos, normal)
    (a colour), or white. Call after apply_all_transforms(). Returns (z_low, z_top)."""
    me = obj.data
    mw = obj.matrix_world.copy()
    idx = {i for i, m in enumerate(me.materials) if m is not None and m.name in tinted}
    zs = [(mw @ me.vertices[v].co).z for p in me.polygons if p.material_index in idx
          for v in p.vertices]
    if not zs:
        raise ValueError('%r has no faces of %r' % (obj.name, tinted))
    z0, z1 = min(zs), max(zs)
    span = max(z1 - z0, 1e-6)
    L.paint_vertex_colors(obj, lambda pos, n: grey(((mw @ pos).z - z0) / span))
    attr = me.color_attributes[L.VC_LAYER]
    for p in me.polygons:
        if p.material_index in idx:
            continue
        for li in p.loop_indices:
            if other is None:
                attr.data[li].color = WHITE
            else:
                v = me.vertices[me.loops[li].vertex_index]
                attr.data[li].color = L.lin(other(mw @ v.co, p.normal.copy()))
    return z0, z1


def marker(tag):
    """A temporary material that only marks faces for shade_marked() (named '_<tag>'). Give it
    to a part before joining, list it in paint_gradient(tinted=...) so the marked faces get the
    gradient too, then call shade_marked(): the marker never reaches the export."""
    return L.pbr_material('_' + tag, '#ff00ff', vertex_colors=True)


def shade_marked(obj, factors, into='body'):
    """After paint_gradient(): multiply the 'Col' colour of every face that uses a marker
    material '_<tag>' by factors[tag], move those faces to material `into` and drop the
    marker slots and materials. The factor applies to the colour as a picker shows it (sRGB,
    the stored byte value), so 0.5 looks half as bright: the game renders without shadows,
    so recesses, inked lines and dimples carry their darkness this way."""
    import bpy
    me = obj.data
    attr = me.color_attributes[L.VC_LAYER]
    names = [m.name if m is not None else '' for m in me.materials]
    target = names.index(into)
    for poly in me.polygons:
        name = names[poly.material_index]
        if not name.startswith('_'):
            continue
        f = factors[name[1:]]
        for li in poly.loop_indices:
            c = attr.data[li].color_srgb
            attr.data[li].color_srgb = (c[0] * f, c[1] * f, c[2] * f, c[3])
        poly.material_index = target
    for i in reversed(range(len(me.materials))):
        m = me.materials[i]
        if m is not None and m.name.startswith('_'):
            me.materials.pop(index=i)
            if m.users == 0:
                bpy.data.materials.remove(m)
    me.update()


def screen_to_x(pts):
    """[(sx, z)] as the player sees the front -> [(x, z)] in Blender X/Z (x = -sx)."""
    return [(-sx, z) for sx, z in pts]


def signed_area(pts):
    return 0.5 * sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1]
                     for i in range(len(pts)))


def prism(name, outline, y0, y1, material=None):
    """Closed prism from a simple polygon `outline` [(x, z), ...] in Blender X/Z (any winding,
    concave is fine), extruded along Y from y0 (back) to y1 (front, y1 > y0). The caps are
    n-gons (triangulated at export), the sides quads; all faces point outward."""
    pts = list(outline)
    if signed_area(pts) < 0:
        pts.reverse()                     # counter-clockwise in (x, z): its normal is -Y
    n = len(pts)
    verts = [(x, y0, z) for x, z in pts] + [(x, y1, z) for x, z in pts]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, n + i, n + j, j))
    return L.mesh_object(name, verts, faces, material)


def arc(cx, cz, r, a0, a1, seg, include_end=True):
    """Points on a circular arc in the X/Z (or screen) plane, angles in degrees."""
    k = seg + 1 if include_end else seg
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / seg)),
             cz + r * math.sin(math.radians(a0 + (a1 - a0) * i / seg))) for i in range(k)]


def rounded_rect(w, h, r, seg, cx=0.0, cz=0.0):
    """Counter-clockwise rounded rectangle outline (w x h, corner radius r, seg per corner)."""
    pts = []
    for sx, sz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        pts += arc(cx + sx * (w * 0.5 - r), cz + sz * (h * 0.5 - r), r, a0, a0 + 90, seg)
    return pts


def loft_ring(name, loops, material, smooth=37.5):
    """Closed ring lofted through `loops` [(outline [(x, z), ...], y), ...] (all outlines with
    the same vertex count and start), the last loop joined back to the first: a stepped
    frame profile, from the outer back edge round the front to the inner back edge. Faces
    point outward (bmesh); shaded smooth at `smooth` degrees."""
    n = len(loops[0][0])
    verts = [(x, y, z) for pts, y in loops for x, z in pts]
    faces = []
    for k in range(len(loops)):
        a0, a1 = k * n, ((k + 1) % len(loops)) * n
        for i in range(n):
            j = (i + 1) % n
            faces.append((a0 + i, a0 + j, a1 + j, a1 + i))
    obj = L.mesh_object(name, verts, faces, material)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    L.shade_smooth(obj, angle=smooth)
    return obj


def frame_ring(name, w, h, r, iw, ih, ir, icz, cz, y0, y1, cham, material, seg=3, smooth=37.5):
    """Closed frame (a raised border, a window frame), extruded from y0 (back) to y1 (front),
    with chamfers on the front edges only: outer wall, outer chamfer, front face, inner
    chamfer, inner wall, back face. Outer rounded rectangle w x h (radius r, centre height
    cz), hole iw x ih (radius ir, centre height icz); all loops have the same vertex count.
    Shaded smooth at `smooth` degrees: corner steps (90 / seg) soft, chamfers (45) hard."""
    loops = [
        (rounded_rect(w, h, r, seg, cz=cz), y0),
        (rounded_rect(w, h, r, seg, cz=cz), y1 - cham),
        (rounded_rect(w - 2 * cham, h - 2 * cham, r - cham, seg, cz=cz), y1),
        (rounded_rect(iw + 2 * cham, ih + 2 * cham, ir + cham, seg, cz=icz), y1),
        (rounded_rect(iw, ih, ir, seg, cz=icz), y1 - cham),
        (rounded_rect(iw, ih, ir, seg, cz=icz), y0),
    ]
    n = len(loops[0][0])
    verts = [(x, y, z) for pts, y in loops for x, z in pts]
    faces = []
    for k in range(len(loops)):
        a0, a1 = k * n, ((k + 1) % len(loops)) * n
        for i in range(n):
            j = (i + 1) % n
            faces.append((a0 + i, a0 + j, a1 + j, a1 + i))
    obj = L.mesh_object(name, verts, faces, material)
    bm = bmesh.new()                       # closed manifold: let bmesh point every face outward
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    L.shade_smooth(obj, angle=smooth)
    return obj
