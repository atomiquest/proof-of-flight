"""crest_crystal: function crest of the proofs (lean-svm, svm-antt, open-math-agents, 3sat).

One bold faceted jewel, 1.08 m across and 1.45 m tall, standing point-down in a flared
collar whose rim rises in five solid crown teeth that lean out and grip the gem's lower
facets, like a jewel setting, on a short neck and a wide foot. The gem's facets zig-zag
between tiers like a cut stone and carry hand-painted tones in their vertex colours, so
the cut and the proof-teal hue read even under flat Lambert light while the whole gem glows.

Kind: prop (crest; ASSETS.md range 300-500 tris). Units: meters.
Origin: base centre (the mount point on a landmark's socket_crest), lowest point at y = 0.
Front: glTF -Z (Blender +Y). Mirror-symmetric in the front view: a gem vertex, a collar
edge and one crown tooth face the front. Size 1.03 x 1.75 x 1.08 m (gem 1.08 m across).
Shading in the game: lambert (MeshLambertMaterial keeps colour, vertex colours, emissive).

Nodes (names the game can rely on):
  body   root, static: foot, neck and the toothed collar; one material `body`.
  glow   the gem, one mesh with one material `glow`, child of body. Origin = the gem's
         centre (middle of its girdle), glTF (0, 0.89, 0). Pulse its material's
         emissiveIntensity (k 0.7 in the file); a scale pulse of a few percent about the
         origin also works (the teeth grip the gem only 1.5 cm deep).
Materials (2 -> 2 draw calls, one InstancedMesh each):
  body   '#ffffff', vertex colours = two-stop gradient #b8b8b8 (foot) to #ffffff (tooth
         tips), roughness 0.55. Tint: the crest colour '#7cc9cc'.
  glow   base '#4fb3bf' (proof teal) with vertex-colour facet tones (18-100 %), emissive
         '#7cc9cc' k 0.7. Not tinted.
Triangles: 338 (gem 100, collar 238).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/crest_crystal.py -- [out.gltf]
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

SEG = 10                 # facets around the gem and sides of the collar
Z_RIM = 0.48             # collar rim height
GEM_Z0 = Z_RIM - 0.18    # the gem's bottom point (inside the collar)
# gem profile from the bottom point up: (radius, height above GEM_Z0, turned half a step?);
# straight pavilion (45 deg) and crown cones, alternate rings turned so the facets zig-zag
GEM = [(0.0, 0.00, 0), (0.27, 0.27, 1), (0.54, 0.54, 0), (0.54, 0.645, 0),
       (0.36, 0.915, 1), (0.185, 1.18, 0), (0.0, 1.45, 0)]
GIRDLE = 0.5 * (0.54 + 0.645)
TOOTH_H = 0.24           # crown teeth rise this much above the rim
TOOTH_GRIP = 0.015       # the teeth's inner faces sink this deep into the gem
TOOTH_T = 0.08           # tooth thickness (radial) at the tip
PAINT_LIGHT = (0.45, 0.55, 0.70)   # painter's light for the facet tones (front, up, viewer's left)
FACET_MIN = 0.18         # darkest facet tone


def gem(name, material):
    """Faceted gem: rings of SEG vertices, each ring turned 0 or half a step. Rings with the
    same turn are joined by quads, rings half a step apart by a zig-zag of triangles (the
    cut-stone look), poles by fans. Flat shaded."""
    bm = bmesh.new()
    rings = []
    step = 2.0 * math.pi / SEG
    for r, z, half in GEM:
        if r <= 1e-9:
            rings.append(([bm.verts.new((0.0, 0.0, GEM_Z0 + z))], half))
            continue
        ph = math.pi / 2 + half * step / 2          # phase 0: a vertex faces the front (+Y)
        rings.append(([bm.verts.new((r * math.cos(ph + k * step), r * math.sin(ph + k * step),
                                     GEM_Z0 + z)) for k in range(SEG)], half))
    for (a, ha), (b, hb) in zip(rings, rings[1:]):
        for k in range(SEG):
            k1 = (k + 1) % SEG
            if len(a) == 1:
                bm.faces.new((a[0], b[k1], b[k]))
            elif len(b) == 1:
                bm.faces.new((a[k], a[k1], b[0]))
            elif ha == hb:
                bm.faces.new((a[k], a[k1], b[k1], b[k]))
            elif hb > ha:                            # b is turned half a step ahead of a
                bm.faces.new((a[k], a[k1], b[k]))
                bm.faces.new((a[k1], b[k1], b[k]))
            else:                                    # a is turned half a step ahead of b
                bm.faces.new((a[k], b[k1], b[k]))
                bm.faces.new((a[k], a[k1], b[k1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = L.link(bpy.data.objects.new(name, me))
    L.set_material(obj, material)
    L.shade_flat(obj)
    return obj


def paint_facets(obj):
    """Hand-painted facet tones in the gem's vertex colours (multiplies its base colour,
    not the glow): facets facing the painter's light are bright, the others step down to
    FACET_MIN, so the cut and the teal hue survive the game's flat Lambert light and ACES."""
    from mathutils import Vector
    ld = Vector(PAINT_LIGHT).normalized()

    def tone(pos, n):
        t = FACET_MIN + (1.0 - FACET_MIN) * max(0.0, n.dot(ld))
        return (t, t, t, 1.0)
    L.paint_vertex_colors(obj, tone)


def gem_radius(z):
    """Radius of the gem's pavilion (a 45 degree cone) at world height z."""
    return max(0.0, z - GEM_Z0)


def teeth(obj, r_out, r_in):
    """Raise every other vertex pair of the collar's rim (outer ring at radius r_out, inner
    at r_in) by TOOTH_H and lean them out, so each tooth is a solid wedge whose inner face
    grips the gem's pavilion: five crown teeth, one at the front (the rings have a vertex
    at azimuth 90 deg, so the crown is mirror-symmetric in the front view)."""
    step = 360.0 / SEG
    for v in obj.data.vertices:
        r = v.co.xy.length
        outer = abs(v.co.z - Z_RIM) < 1e-5 and abs(r - r_out) < 1e-4
        inner = abs(v.co.z - (Z_RIM - 0.01)) < 1e-5 and abs(r - r_in) < 1e-4
        if not (outer or inner):
            continue
        k = round((math.degrees(math.atan2(v.co.y, v.co.x)) - 90.0) / step)
        if k % 2:
            continue
        z = v.co.z + TOOTH_H
        rr = gem_radius(z) - TOOTH_GRIP + (TOOTH_T if outer else 0.0)
        v.co.x, v.co.y, v.co.z = v.co.x * rr / r, v.co.y * rr / r, z
    obj.data.update()


def build():
    L.reset_scene(seed=5)
    body_m = U.body_material(roughness=0.55)
    glow_m = L.pbr_material('glow', '#4fb3bf', metallic=0.0, roughness=0.3,
                            emissive='#7cc9cc', emissive_strength=0.7, vertex_colors=True)

    # --- foot, neck and a flared collar (10-sided, an edge to the front) with a bowl inside,
    #     whose rim rises in five solid crown teeth around the gem, like a jewel setting
    r_out, r_in = 0.40, 0.33
    cup = L.lathe('cup', [(0.50, 0.0), (0.50, 0.06), (0.44, 0.10), (0.25, 0.12), (0.18, 0.15),
                          (0.18, 0.21), (0.25, 0.26), (0.34, Z_RIM - 0.09), (0.385, Z_RIM - 0.035),
                          (r_out, Z_RIM), (r_in, Z_RIM - 0.01), (0.27, Z_RIM - 0.10),
                          (0.0, Z_RIM - 0.12)],
                  segments=SEG, phase=18.0, material=body_m, smooth=False)
    teeth(cup, r_out, r_in)
    body = L.join([cup], 'body')

    # --- the gem
    stone = gem('glow', glow_m)
    L.part(stone, 'glow', pivot=(0.0, 0.0, GEM_Z0 + GIRDLE))
    L.parent(stone, body)

    L.triangulate()
    L.apply_all_transforms()
    U.paint_gradient(body)
    paint_facets(stone)


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('crest_crystal'), budget='prop')
