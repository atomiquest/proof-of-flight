"""dress_canyon: Cluster Canyon dressing, a rack cliff (batch M8).

A red-rock hoodoo built like a server rack, on a sloped talus apron:
  - Six stacked rack-unit strata, flat-faced and chamfered-square, each a little shifted
    and turned. They alternate clearly wide and narrow (corner radii 8.4, 6.4, 7.9, 5.7,
    6.5, 4.6 m), so at 600 m the silhouette is a beaded hoodoo, not a straight stack.
  - Deep horizontal grooves between the units. The groove walls are painted at 0.6 of the
    gradient value, so the strata stay dark lines without a shadow map.
  - A wide overhanging caprock with a tilted top.
  - Rows of 3 or 4 yellow status-LED dots, 0.8 m square and 1.4 m apart, centred on the
    units' broad faces, so each row reads as dotted lights out to about 250 m.
  - One rack unit has slid off onto the apron (front-right), two of its lights still on.
Seen 200 to 600 m out.

Kind: prop (ASSETS.md 9 range 300-700 tris). Units: meters.
Origin: base centre on the ground: the talus bottom is y = 0, nothing below it.
Front: glTF -Z (Blender +Y); every side is a rack face, so any yaw works.
Size: 20 m (X) x 60 m tall (Y) x 20 m (Z).

Nodes:
  body   the rock column, static, one material `rock` (arrives as a Mesh).
  glow   the 70 LED dots (flat quads 0.12 m proud of the unit faces, about one broad face
         in five left dark), one material `glow` (a Mesh). Origin = the centre of the LED
         cloud, glTF (0.31, 26.42, -0.22). Pulse or blink glow.material.emissiveIntensity
         only, never its scale: the dots are spread over the whole 60 m column, so a scale
         pulse would slide them off the rock.
No sockets.

Materials (2):
  rock   #ffffff, metal 0, rough 0.9, vertex colours: two-stop vertical gradient #b8b8b8
         at y = 0 to #ffffff at the top (y = 60), the recessed groove walls at 0.6 times that
         value, flat shaded. Tinted per era through the instance colour (Canyon #a9573f).
  glow   #ffd24a, emissive #ffd24a at k 0.5. The exporter folds k into the factor, so it
         arrives as emissive #bc9a34 with emissiveIntensity 1 (the same light); read the
         start value from the material. Not tinted.
Both Lambert in the game.
Draw calls: 2 (instanced: 2 InstancedMeshes for up to 30). Triangles: 666 (body 526, glow 140).
Fallback: a grooved box.

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/dress_canyon.py -- [out.gltf]
"""
import math
import os
import random
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Euler, Vector  # noqa: E402

import lib as L  # noqa: E402
import _m8_util as U  # noqa: E402

HALF = 10.0          # half footprint (20 x 20 m)
HEIGHT = 60.0
TALUS_TOP = 6.5
INSET = 0.84         # groove depth: the groove wall is the unit outline scaled by this
TAPER = 0.92         # each unit's top outline vs its bottom: faces lean in, and stay planar
# chamfered square: broad faces centred on 0/90/180/270 deg, short corner faces between
CORNERS = [30.0, 60.0, 120.0, 150.0, 210.0, 240.0, 300.0, 330.0]
BROAD = [(7, 0), (1, 2), (3, 4), (5, 6)]   # vertex index pairs of the four broad faces
# rack units bottom to top: (height, radius to the corners, groove above it). Uneven strata
# in a hoodoo profile: a broad base, a bulging middle stratum and a narrow neck under the cap
UNITS = [(7.8, 8.4, 1.3), (6.2, 6.4, 1.6), (8.2, 7.9, 1.2), (5.6, 5.7, 1.5), (6.2, 6.5, 1.3),
         (5.0, 4.6, 1.2)]
CAP_R = 8.4          # caprock radius (wider than the neck: the overhang)
LED = 0.8            # LED dot size (square, m)
LED_STEP = 1.4       # LED centre spacing along a row (m)
GROOVE_SHADE = 0.6   # groove walls are painted at this fraction of the gradient value


def outline(rng, radius, turn, centre, jitter=0.05, wobble=7.0):
    """Chamfered-square octagon (x, y) points, counter-clockwise from above, each corner
    pushed by +-jitter in radius and +-wobble degrees around."""
    pts = []
    for a in CORNERS:
        r = radius * (1.0 + rng.uniform(-jitter, jitter))
        t = math.radians(a + turn + rng.uniform(-wobble, wobble))
        pts.append((centre[0] + r * math.cos(t), centre[1] + r * math.sin(t)))
    return pts


def scaled(pts, k, centre):
    return [(centre[0] + (x - centre[0]) * k, centre[1] + (y - centre[1]) * k) for x, y in pts]


def paint_faces(obj, fn):
    """Vertex colours per face corner: fn(face vertex indices, position) -> colour, so a
    whole face can take one colour (the darkened groove walls)."""
    me = obj.data
    attr = L.paint_vertex_colors(obj, '#ffffff')
    for poly in me.polygons:
        vs = set(poly.vertices)
        for li in poly.loop_indices:
            attr.data[li].color = L.lin(fn(vs, me.vertices[me.loops[li].vertex_index].co.copy()))


def build():
    L.reset_scene(seed=31)
    rng = random.Random(31)
    rock = L.pbr_material('rock', '#ffffff', metallic=0.0, roughness=0.9, vertex_colors=True)
    glow = L.pbr_material('glow', '#ffd24a', metallic=0.0, roughness=0.6,
                          emissive='#ffd24a', emissive_strength=0.5)

    # --- talus apron: a wide, steep, two-tier irregular base, exactly 20 x 20 m
    n = 10
    ph = rng.uniform(0.0, 36.0)
    base = []
    for j in range(n):
        a = math.radians(ph + 36.0 * j)
        r = 9.0 * (1.0 + rng.uniform(-0.1, 0.1))
        base.append((r * math.cos(a), r * math.sin(a)))
    xmax, xmin = max(x for x, _ in base), min(x for x, _ in base)
    ymax, ymin = max(y for _, y in base), min(y for _, y in base)
    base = [(x * (HALF / xmax if x > 0 else HALF / -xmin), y * (HALF / ymax if y > 0 else HALF / -ymin))
            for x, y in base]
    talus = U.loft('talus', [[(x, y, 0.0) for x, y in base],
                             [(x * 0.92, y * 0.92, 2.4 + rng.uniform(-0.4, 0.4)) for x, y in base],
                             [(x * 0.84, y * 0.84, 3.0 + rng.uniform(-0.3, 0.3)) for x, y in base],
                             [(x * 0.76, y * 0.76, TALUS_TOP + rng.uniform(-0.4, 0.2)) for x, y in base]],
                   rock, cap_bottom=True, cap_top=True)

    # --- the rack: units stacked with grooves, one continuous faceted surface
    rings = []
    faces = []            # per unit: (bottom outline, top outline, z0, z1, centre)
    z = TALUS_TOP - 0.6   # the first unit is rooted in the apron
    for k, (h, radius, groove_h) in enumerate(UNITS):
        sway = 0.9 * math.sin(math.pi * z / HEIGHT * 1.6)       # a gentle S-shaped lean
        c = (sway + rng.uniform(-0.35, 0.35), -0.4 * sway + rng.uniform(-0.35, 0.35))
        bot = outline(rng, radius, rng.uniform(-11.0, 11.0), c, jitter=0.09)
        top = scaled(bot, TAPER, c)
        rings.append([(x, y, z) for x, y in bot])
        rings.append([(x, y, z + h) for x, y in top])
        faces.append((bot, top, z, z + h, c))
        groove = scaled(top, INSET + rng.uniform(-0.04, 0.04), c)
        rings.append([(x, y, z + h) for x, y in groove])
        rings.append([(x, y, z + h + groove_h) for x, y in groove])
        z += h + groove_h
    # caprock: a heavy, rough slab wider than the neck below it (the overhang), its top
    # tilted; the highest point is exactly HEIGHT
    c = (0.9 * math.sin(math.pi * 1.6 * z / HEIGHT), 0.0)
    cap = outline(rng, CAP_R, rng.uniform(-12.0, 12.0), c, jitter=0.12, wobble=9.0)
    slope = lambda x, y: 0.09 * (x - c[0]) - 0.05 * (y - c[1])
    rough = [rng.uniform(-0.4, 0.4) for _ in cap]
    side = scaled(cap, 0.97, c)
    chamfer = scaled(cap, 0.84, c)
    lift = max(slope(x, y) for x, y in chamfer)
    rings.append([(x, y, z + 0.9) for x, y in scaled(cap, 0.88, c)])         # underside
    rings.append([(x, y, z + 1.8 + rng.uniform(-0.3, 0.3)) for x, y in cap])
    rings.append([(x, y, HEIGHT - 1.3 - lift + slope(x, y) + r) for (x, y), r in zip(side, rough)])
    rings.append([(x, y, HEIGHT - lift + slope(x, y)) for x, y in chamfer])   # chamfer, top
    shaft = U.loft('shaft', rings, rock, cap_bottom=False, cap_top=True)

    rocks = [talus, shaft]
    grad = U.vgrad(0.0, HEIGHT)
    for o in rocks:
        L.shade_flat(o)
    L.paint_vertex_colors(talus, grad)
    # the recessed groove walls (between the two groove rings of each unit) are painted
    # darker: the game has no shadow map, so the strata must stay dark lines through
    # vertex colour as well as facing (loft makes ring i's vertices i*8 .. i*8+7)
    n = len(CORNERS)
    groove = {i * n + j for k in range(len(UNITS)) for i in (4 * k + 2, 4 * k + 3) for j in range(n)}
    paint_faces(shaft, lambda vs, pos: U.mix('#000000', grad(pos, None), GROOVE_SHADE)
                if vs <= groove else grad(pos, None))
    body = L.join(rocks, 'body')

    # --- LED dots: a short row of status lights high (or low) on the broad faces of every
    #     unit; about one face in five is dark, so the pattern does not look stamped
    bm = bmesh.new()

    def led_row(ba, bb, ta, tb, centre_xy, v, count=None):
        """A row of square LED dots (LED m, LED_STEP m apart) centred across the face
        ba-bb (bottom edge) / ta-tb (top edge) at height fraction v, 0.12 m proud of it;
        4 dots on faces at least 7 m wide, else 3. Returns the number of dots."""
        eh = (bb - ba).normalized()
        nrm = eh.cross(ta - ba).normalized()
        mid = (ba + bb + ta + tb) * 0.25
        if nrm.dot(mid - Vector((centre_xy[0], centre_xy[1], mid.z))) < 0.0:
            nrm = -nrm
            eh = -eh
        ev = nrm.cross(eh).normalized()
        width = (ba.lerp(ta, v) - bb.lerp(tb, v)).length
        if count is None:
            count = 4 if width >= 7.0 else 3
        if (count - 1) * LED_STEP + LED > width - 0.4:      # keep every dot on its face
            raise RuntimeError('a %d-dot LED row does not fit a %.2f m face' % (count, width))
        h = 0.5 * LED
        for d in range(count):
            u = 0.5 + (d - 0.5 * (count - 1)) * LED_STEP / width
            p = (ba.lerp(bb, u)).lerp(ta.lerp(tb, u), v) + nrm * 0.12
            quad = [bm.verts.new(p - eh * h - ev * h), bm.verts.new(p + eh * h - ev * h),
                    bm.verts.new(p + eh * h + ev * h), bm.verts.new(p - eh * h + ev * h)]
            bm.faces.new(quad)
        return count

    dots = 0
    for k, (bot, top, z0, z1, c) in enumerate(faces):
        for fi, (ia, ib) in enumerate(BROAD):
            if rng.random() < 0.2:
                continue
            dots += led_row(Vector((*bot[ia], z0)), Vector((*bot[ib], z0)), Vector((*top[ia], z1)),
                            Vector((*top[ib], z1)), c, 0.74 if k % 2 == 0 else 0.30)

    # --- a rack unit that slid off: a tilted block lying on the apron against the base
    #     unit, two of its lights still on
    rot = (16.0, -12.0, -40.0)
    ang = math.radians(48.0)
    fallen = L.bevel_box('fallen', (4.6, 2.7, 2.3), location=(7.9 * math.cos(ang), 7.9 * math.sin(ang), 0.0),
                         rotation=rot, bevel_width=0.0, material=rock)
    L.apply_all_transforms([fallen])
    low = min(v.co.z for v in fallen.data.vertices)
    # it lies in the +X/+Y (front-right) quarter: pull it in if it pokes past the footprint
    out_x = max(0.0, max(v.co.x for v in fallen.data.vertices) - (HALF - 0.3))
    out_y = max(0.0, max(v.co.y for v in fallen.data.vertices) - (HALF - 0.3))
    for v in fallen.data.vertices:          # lowest corner on the apron at y = 2.2
        v.co.x -= out_x
        v.co.y -= out_y
        v.co.z += 2.2 - low
    fallen.data.update()
    ry = Euler([math.radians(a) for a in rot]).to_matrix() @ Vector((0, 1, 0))
    side = ry.cross(Vector((0, 0, 1)))
    front = sorted(fallen.data.vertices, key=lambda v: v.co.dot(ry))[-4:]
    lo = sorted(front, key=lambda v: v.co.z)
    b0, b1 = sorted(lo[:2], key=lambda v: v.co.dot(side))
    t0, t1 = sorted(lo[2:], key=lambda v: v.co.dot(side))
    centre = sum((v.co for v in fallen.data.vertices), Vector()) / len(fallen.data.vertices)
    dots += led_row(b0.co.copy(), b1.co.copy(), t0.co.copy(), t1.co.copy(), (centre.x, centre.y),
                    0.6, count=2)
    L.log('%d LED dots' % dots)
    L.shade_flat(fallen)
    L.paint_vertex_colors(fallen, U.vgrad(0.0, HEIGHT))
    body = L.join([body, fallen], 'body')

    me = bpy.data.meshes.new('glow')
    bm.to_mesh(me)
    bm.free()
    leds = L.link(bpy.data.objects.new('glow', me))
    L.set_material(leds, glow)
    L.shade_flat(leds)
    # origin at the centre of the LED cloud (its bounding box)
    lo = [min(v.co[i] for v in me.vertices) for i in range(3)]
    hi = [max(v.co[i] for v in me.vertices) for i in range(3)]
    pivot = tuple(round(0.5 * (a + b), 2) for a, b in zip(lo, hi))
    L.part(leds, 'glow', pivot=pivot)
    L.log('glow pivot (glTF): (%.2f, %.2f, %.2f)' % (pivot[0], pivot[2], -pivot[1]))

    L.triangulate()
    L.apply_all_transforms()
    U.check_tris(300, 700)


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('dress_canyon'), budget='prop')
