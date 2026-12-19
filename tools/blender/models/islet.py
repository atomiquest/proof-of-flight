"""islet: the floating rock plinth every family landmark stands on (batch M8).

A flat, chamfered top slab over a faceted keel that tapers to an off-centre point, with three
rock shelves (big front-left, medium right, small back) and a second, smaller point.
  - A 0.5 m undercut that faces down runs round the keel 2.6 to 2.75 m below the top. It
    gives the slab a clear base line: with Lambert and no shadow map it stays a dark band,
    so the islet reads as a cap of rock over a keel in every era tint.
  - Three chips are bitten out of the rim, at about 120, 240 and 300 degrees
    counter-clockwise from +X seen from above, with 90 the front (front-left, back-left,
    back-right). They stay clear of the footprint corners. In each, two rim
    and top points are pulled in 0.65 to 0.9 m and the rim dropped 0.3 m, so the top reads
    as rock rather than a cushion.

Kind: prop (ASSETS.md 9 range 300-600 tris). Units: meters.
Origin: the TOP SURFACE CENTRE (not the base): the flat top is the plane y = 0 and
everything else hangs below it, down to the point at y = -12. Put the landmark's base
origin on the islet's origin. Front: glTF -Z (Blender +Y), the long side of the top.
Size: top 14 m (X) x 10 m (Z), 12 m deep (Y); the top is a rounded rectangle that holds
a 12 x 8 m landmark footprint (checked along its whole outline, with at least 0.15 m to
spare at the chips), and nothing is wider than the top (no ledge sticks out past x = +-7 m
or z = +-5 m), so it never pokes further toward the road than its top.
Yawed, the rounded-rectangle top reaches further sideways. At +-15 degrees (as the landmarks
are yawed toward the road) it reaches 7.10 m from its centre, and up to 7.29 m at 30
degrees; scaled by k, that is 7.10k. At a lateral offset of 10 + 6k its edge then comes to
10 - 1.10k m from the road centre: 8.9 m at k = 1, inside x +-9. Either do not yaw the
islet, or offset it by max(10 + 6k, 9 + 7.10k).

Nodes:
  body   the whole rock, static, one material (arrives as a Mesh).
No animated parts and no sockets.

Materials (1):
  rock   #ffffff, metal 0, rough 0.9, vertex colours: a two-stop vertical gradient
         #b8b8b8 at the point (y = -12) to #ffffff at the top (y = 0), flat shaded.
         Lambert in the game. Tint per era through the instance colour:
         Reef #c99a72, Canyon #a9573f, Loom #2b5049, Coast #8d7a6c.
Draw calls: 1. Triangles: 466.
Fallback: an octagonal cone.

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/islet.py -- [out.gltf]
"""
import math
import os
import random
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib as L  # noqa: E402
import _m8_util as U  # noqa: E402

HX, HY = 7.0, 5.0      # half extents of the top (14 x 10 m)
DEPTH = 12.0           # top to point
POWER = 4.0            # top outline: superellipse power (2 = ellipse, higher = squarer)
# rim chips: (nominal outline angle of the first of two neighbouring points, (pull in m of
# each)); front-left, back-left and back-right, clear of the footprint corner directions
CHIPS = [(109.0, (0.9, 0.65)), (231.5, (0.65, 0.85)), (289.0, (0.75, 0.9))]


def top_radius(angle_deg):
    """Distance from the centre to the (unjittered) top outline toward angle_deg."""
    a = math.radians(angle_deg)
    return (abs(math.cos(a) / HX) ** POWER + abs(math.sin(a) / HY) ** POWER) ** (-1.0 / POWER)


def build():
    L.reset_scene(seed=11)
    rng = random.Random(11)
    rock = L.pbr_material('rock', '#ffffff', metallic=0.0, roughness=0.9, vertex_colors=True)

    # --- top outline: a slightly irregular rounded rectangle, normalised to exactly 14 x 10 m
    # sampled at angles that include the four corner directions of a 12 x 8 m footprint
    # (kept unjittered), so the rim polygon always contains that footprint
    corner = math.degrees(math.atan2(4.0, 6.0))
    quarter = [16.5, corner, 51.5, 71.0]
    nominal = sorted(set([0.0, 90.0, 180.0, 270.0] + quarter + [180.0 - a for a in quarter]
                         + [180.0 + a for a in quarter] + [360.0 - a for a in quarter]))
    fixed = {i for i, a in enumerate(nominal) if abs((a - corner) % 90.0) < 1e-6
             or abs((a + corner) % 90.0) < 1e-6 or a % 90.0 == 0.0}
    angles = [a if i in fixed else a + rng.uniform(-2.5, 2.5) for i, a in enumerate(nominal)]
    base = U.superellipse(len(angles), HX, HY, power=POWER, angles=angles)
    base = [(x, y) if i in fixed else (x * rng.uniform(0.96, 1.0), y * rng.uniform(0.96, 1.0))
            for i, (x, y) in enumerate(base)]
    sx = HX / max(abs(x) for x, _ in base)
    sy = HY / max(abs(y) for _, y in base)
    top = [(x * sx, y * sy) for x, y in base]

    def ring(scale, z, jitter=0.0, dz=0.0, shift=(0.0, 0.0)):
        """The top outline scaled toward the centre (never past it), moved and roughened."""
        pts = []
        for x, y in top:
            s = min(1.0, scale * (1.0 + rng.uniform(-jitter, jitter)))
            pts.append((x * s + shift[0], y * s + shift[1], z + rng.uniform(-dz, dz)))
        return pts

    # --- main mass, bottom to top: a faceted keel; a 0.5 m undercut that faces down (with
    #     Lambert and no shadow map it stays a dark band, the top slab's base line: a cap of
    #     rock over a keel in every era tint); a cliff band, a lip and a chamfered rim
    tip = (-1.1, -0.6, -DEPTH)
    stack = [
        ring(0.17, -10.4, jitter=0.12, dz=0.4, shift=(-0.9, -0.5)),
        ring(0.40, -8.2, jitter=0.10, dz=0.4, shift=(-0.55, -0.3)),
        ring(0.68, -5.6, jitter=0.07, dz=0.35, shift=(-0.2, -0.1)),
        ring(0.86, -2.75, jitter=0.04, dz=0.05),                                 # undercut
        ring(0.97, -2.6, jitter=0.02, dz=0.05),                                  # slab base
        ring(0.99, -1.35, jitter=0.01),
        ring(1.0, -0.6),                                                         # rim (chamfer foot)
        [(x * (1.0 - 0.55 / HX), y * (1.0 - 0.55 / HY), 0.0) for x, y in top],   # flat top
    ]
    # --- three chips out of the rim, so the top reads as rock rather than a cushion: two
    #     neighbouring rim and top points pulled toward the centre by 0.6 to 0.9 m and the
    #     rim ones dropped 0.3 m. They sit where the rim has about 1 m to spare around the
    #     12 x 8 m footprint (never at its corner directions, where it has 0.09 m, nor at the
    #     four extreme points that make the top exactly 14 x 10 m); each pull leaves at
    #     least 0.15 m between the rim and the footprint.
    rim_ring, flat = stack[-2], stack[-1]

    def room(x, y):
        """Distance a rim point can move toward the centre before it meets the footprint."""
        d = math.hypot(x, y)
        reach = min(6.0 / abs(x / d) if abs(x) > 1e-9 else 1e9, 4.0 / abs(y / d) if abs(y) > 1e-9 else 1e9)
        return d - reach
    for first, pulls in CHIPS:
        i0 = nominal.index(first)
        for k, want in enumerate(pulls):
            i = i0 + k
            assert i not in fixed
            x, y, z = rim_ring[i]
            pull = min(want, room(x, y) - 0.15)
            for pts, drop in ((rim_ring, 0.3), (flat, 0.0)):
                px, py, pz = pts[i]
                f = 1.0 - pull / math.hypot(px, py)
                pts[i] = (px * f, py * f, pz - drop)
            L.log('rim chip at %.0f deg: pulled in %.2f m' % (angles[i], pull))
    main = U.loft('main', stack, rock, bottom=tip, cap_top=True)

    # --- the ledges: three rock shelves jutting from the keel at different heights, each a
    #     small plinth with a flat, lit top and a thick shoulder whose underside slopes back
    #     into the keel (a corbel); their outer edge stays inside the top outline
    parts = [main]

    def inside_top(obj, margin=0.97):
        lim = margin ** POWER
        return all(abs(v.co.x / HX) ** POWER + abs(v.co.y / HY) ** POWER <= lim
                   for v in obj.data.vertices)

    for i, (ang, z_top, rx, ry, depth) in enumerate([(140.0, -3.3, 2.9, 1.9, 3.8),   # big
                                                       (16.0, -5.3, 2.1, 1.5, 3.0),    # medium
                                                       (262.0, -6.7, 1.6, 1.2, 2.4)]): # small
        a = math.radians(ang)
        reach = top_radius(ang) - ry
        while True:     # pull the shelf in until it sits wholly under the top outline
            ledge = U.rock_chunk('ledge%d' % i, (reach * math.cos(a), reach * math.sin(a)), rx, ry,
                                 z_top, depth, random.Random(100 + i), n=7, yaw=ang - 90.0,
                                 chamfer=0.3, power=2.4, jitter=0.1, mid=(0.88, 0.4), mid_dz=0.4,
                                 slope=(0.0, -0.09),
                                 tip_shift=(0.3, -2.4), material=rock)
            if inside_top(ledge):
                break
            L.delete(ledge)
            reach -= 0.1
        L.log('ledge%d at %.0f deg: reach %.2f m' % (i, ang, reach))
        parts.append(ledge)
    # --- a second, smaller point hanging beside the main one
    spike = U.rock_chunk('spike', (2.5, 0.7), 1.25, 1.05, -7.1, 3.6, rng, n=5, chamfer=0.0,
                         jitter=0.12, mid=(0.55, 0.5), tip_shift=(0.3, 0.1), material=rock)
    parts.append(spike)

    # the landmark footprint (12 x 8 m) must fit inside the top's rim: every point of its
    # outline (sampled every 5 cm), not only its corners, since the chips make the rim concave
    rim = stack[-2]
    edge = [(-6.0 + 0.05 * k, 4.0) for k in range(241)] + [(-6.0 + 0.05 * k, -4.0) for k in range(241)]
    edge += [(6.0, -4.0 + 0.05 * k) for k in range(161)] + [(-6.0, -4.0 + 0.05 * k) for k in range(161)]
    for cx, cy in edge:
        inside = False
        for i in range(len(rim)):
            (x1, y1, _), (x2, y2, _) = rim[i], rim[(i + 1) % len(rim)]
            if (y1 > cy) != (y2 > cy) and cx < x1 + (cy - y1) * (x2 - x1) / (y2 - y1):
                inside = not inside
        if not inside:
            raise RuntimeError('footprint point (%g, %g) is outside the top' % (cx, cy))
    # nothing may stick out past the top (the road side is +-X)
    for o in parts:
        for v in o.data.vertices:
            if abs(v.co.x) > HX + 1e-6 or abs(v.co.y) > HY + 1e-6:
                raise RuntimeError('%s sticks out past the top at %s' % (o.name, tuple(v.co)))

    for o in parts:
        L.shade_flat(o)
        L.paint_vertex_colors(o, U.vgrad(-DEPTH, 0.0))
    L.join(parts, 'body')

    L.triangulate()
    L.apply_all_transforms()
    U.check_tris(300, 600)


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('islet'), budget='prop')
