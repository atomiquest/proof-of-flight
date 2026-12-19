"""bunker_mast: bunker_coin's shortwave station, a concrete bunker dome with a lattice radio
mast, a rotating log-periodic dipole array and a red beacon (Proof Coast, era IV).

Kind: hero (budget 3,000-4,000 tris). Units: meters. Shading in the game: standard. Tint: none.
Origin: base centre on the ground (the dome's centre). Front: glTF -Z (Blender +Y): the arched
bunker door and its blast walls face front.
Size: dome 10 m diameter, 5.0 m tall (5.4 m with its crown cap); the four mast legs splay onto
concrete pads on the dome shoulders (4.1 m apart) and taper to a deck at 23.8 m; the beacon cap
tops out at 30.0 m. The dipole array sits at 26.0 m and sweeps a 12.9 m circle.
Footprint at rest: 10.0 m (x) by 12.2 m (z; blast walls in front, the rotor boom behind).
Readability: the mast is on screen during bunker_coin's 0.35x pixel-ratio pass, so every steel
member is 0.22 m or more: legs 0.60 m tapering to 0.38 m, five panels of 0.26 m X-braces, a
0.5 m ring frame wrapping the legs at each panel level (each panel reads as a box section),
deck rail and posts 0.22 m, dipole elements 0.30 m tapering to 0.22 m on a 0.40 m boom.

Nodes (all at the root):
  base         static: dome (two pour ledges, footing ring, crown cap), arched entrance
               tunnel with keystone, recessed steel door, two blast walls, two vent hooks at the
               back, four concrete leg pads, the X-braced lattice mast with its ring frames, deck
               with rail, pole, beacon flange, a dark lamp core inside the lens, and the cap.
               Materials concrete + steel (a Group: base_1, base_2).
  rotor        the dipole array: hub sleeve, boom (front-back at rest), 6 graded elements and
               their insulators. One material (steel). Pivot on the mast axis at y = 26.0 m;
               spin it about local +Y (rotor.rotation.y += w * dt). The pole passes through
               its hub, so any angle is clean.
  glow_beacon  the red beacon lens at the mast tip, 1.4 m wide and 1.0 m tall (y 28.68-29.68),
               one material (glow). Origin at the lens centre (0, 29.18, 0), so scale pulses stay
               in place. Blink it at 1 Hz through material.emissiveIntensity (file value 1.0) or by
               hiding the node: the steel lamp core inside keeps the cap attached when it is hidden.
  socket_wave  the antenna tip at the beacon centre (0, 29.18, 0): where the shortwave sine
               starts. Local -Z points front (toward the approaching player).
  socket_crest the top of the beacon cap (0, 30.0, 0), the highest point: the crest stands
               there like a finial. Local -Z front, local +Y up.

Materials (3):
  concrete  #b9b2a6, rough 0.85, vertex colours (multiply): two-stop gradient x#9d9d9d at the
            ground to x#ffffff at the dome top, faint rain streaks under the pour ledges,
            darker footing ring, undersides and doorway (fake occlusion).
  steel     #5c6670, metal 0.45, rough 0.45 (mast, rotor, door, vents). In base its vertex
            colours are white (base and rotor both carry COLOR_0, so Three.js shares one
            steel material between them).
  glow      #ff6a5a, emissive #ff6a5a, k 1.0 (the beacon).

Triangles: 3,719 (base 3,299, rotor 304, glow_beacon 116). Draw calls: 4.

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/bunker_mast.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m7_util as U  # noqa: E402

# ---- key dimensions (Blender: Z up, front +Y)
FOOT_R = 5.0            # dome footing radius (10 m diameter)
LEG_BASE = 2.05         # mast leg half-spacing where the legs land on the dome shoulders
LEG_TOP = 0.58          # ... at the deck (wide enough that the 0.38 m legs leave the top panel open)
LEG_W0, LEG_W1 = 0.60, 0.38   # leg section at the foot / at the deck
BRACE_W = 0.26          # X-brace section
FRAME_H = 0.5           # height of the steel ring frame at each panel level
BRACE_Z0 = 6.35         # lowest bracing ring (above the dome crown)
DECK_Z = 23.8           # top of the lattice, underside of the deck
DECK_T = 0.36           # deck thickness
ROTOR_Z = 26.0          # dipole array height (rotor pivot)
FLANGE_Z = 28.45
LENS_Z0, LENS_Z1 = 28.68, 29.68   # beacon lens: 1.0 m tall, 1.4 m wide
LENS_R = 0.7
TOP_Z = 30.0
ENT_Y0, ENT_Y1 = 2.3, 6.15   # entrance tunnel: from inside the dome to its front face
ENT_HALF, ENT_SPRING = 2.25, 1.55   # tunnel half width, height where its vault starts
DOOR_HALF, DOOR_SPRING = 1.0, 2.0   # doorway half width, height where its arch starts
SILL = 0.3
DOOR_Y = ENT_Y1 - 0.8      # steel door plane, recessed in the entrance


def dome_profile():
    """(r, z) profile of the footing ring and the dome with two pour ledges, bottom to top."""
    pts = [(FOOT_R, 0.0), (FOOT_R, 0.42), (FOOT_R - 0.14, 0.56)]
    a, b, z0 = 4.84, 4.45, 0.56
    ledges = {24: 0.14, 48: 0.12}
    theta = 0
    while theta <= 80:
        t = math.radians(theta)
        r, z = a * math.cos(t), z0 + b * math.sin(t)
        if theta > 0:
            pts.append((r, z))
        if theta in ledges:
            # step inward: an up-facing ledge that catches light, then the dome continues
            r2 = r - ledges[theta]
            pts.append((r2, z + 0.02))
            a = r2 / math.cos(t)
        theta += 8
    pts.append((0.0, pts[-1][1] + 0.08))
    return pts


def dome_z(r, prof):
    """Height of the dome surface at radius r (profile is monotonic above the footing)."""
    for (r0, z0), (r1, z1) in zip(prof[2:], prof[3:]):
        if r1 <= r <= r0 and r0 > r1:
            return z0 + (z1 - z0) * (r0 - r) / (r0 - r1)
    return prof[-1][1]


def build():
    L.reset_scene(seed=11)
    concrete = L.pbr_material('concrete', '#b9b2a6', metallic=0.0, roughness=0.85, vertex_colors=True)
    steel = L.pbr_material('steel', '#5c6670', metallic=0.45, roughness=0.45)
    glow = L.pbr_material('glow', '#ff6a5a', metallic=0.0, roughness=0.4,
                          emissive='#ff6a5a', emissive_strength=1.0)

    parts = []
    # ------------------------------------------------------------------ dome
    prof = dome_profile()
    dome = L.lathe('dome', prof, segments=28, material=concrete, smooth=True, angle=34.0, cap=False)
    parts.append(dome)
    crown = L.cylinder('crown', radius=1.25, depth=0.75, segments=8, location=(0, 0, prof[-1][1] - 0.4),
                       material=concrete, bevel_width=0.1, bevel_segments=1)
    crown.rotation_euler[2] = math.radians(22.5)
    parts.append(crown)

    # ------------------------------------------------------------------ arched entrance (front, +Y)
    # a barrel-vault tunnel (tombstone section) runs out of the dome; its front face frames a
    # recessed arched doorway (sill 0.3 m) with the steel door 0.8 m inside
    def tomb(half, z_spring, z_bottom, n_arc=8):
        """Tombstone outline (u, v): CCW seen from the front, bottom-right first."""
        pts = [(half, z_bottom)]
        for k in range(n_arc + 1):
            t = math.pi * k / n_arc
            pts.append((half * math.cos(t), z_spring + half * math.sin(t)))
        pts.append((-half, z_bottom))
        return pts

    def xz(pts, y):
        return [(-u, y, v) for u, v in pts]          # u = viewer's right = world -X

    outer = tomb(ENT_HALF, ENT_SPRING, 0.0)
    inner = tomb(DOOR_HALF, DOOR_SPRING, SILL)
    ent = U.loft('entrance', [xz(outer, ENT_Y0), xz(outer, ENT_Y1), xz(inner, ENT_Y1), xz(inner, DOOR_Y)],
                 material=concrete, cap_start=False, cap_end=True)
    L.bevel(ent, width=0.12, segments=1, angle=50.0)
    L.shade_smooth(ent, angle=36.0, weighted=True)
    parts.append(ent)
    # keystone over the arch
    parts.append(L.bevel_box('keystone', (0.9, 0.5, 0.75), location=(0, ENT_Y1 + 0.1, ENT_SPRING + ENT_HALF - 0.28),
                             bevel_width=0.08, segments=1, material=concrete))
    # splayed blast walls: chunky wedges from the entrance corners out to the front
    for sx in (-1, 1):
        x0, y0 = sx * (ENT_HALF - 0.25), ENT_Y1 - 0.4
        x1, y1 = sx * (ENT_HALF + 0.35), ENT_Y1 + 0.95
        h0, h1 = 1.75, 0.55
        t = 0.85
        dx, dy = x1 - x0, y1 - y0
        ln = math.hypot(dx, dy)
        nx, ny = -dy / ln, dx / ln
        base = [(x0 - nx * t * 0.5, y0 - ny * t * 0.5), (x1 - nx * t * 0.5, y1 - ny * t * 0.5),
                (x1 + nx * t * 0.5, y1 + ny * t * 0.5), (x0 + nx * t * 0.5, y0 + ny * t * 0.5)]
        hs = [h0, h1, h1, h0]
        verts = [(x, y, 0.0) for x, y in base] + [(x, y, h) for (x, y), h in zip(base, hs)]
        faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        w = L.mesh_object('blast%d' % (sx > 0), verts, faces, material=concrete)
        U.recalc_normals(w)
        L.bevel(w, width=0.12, segments=1, angle=30.0)
        L.shade_smooth(w, angle=30.0, weighted=True)
        parts.append(w)

    # arched steel door with two straps and a bar handle
    door = U.extrude('door', tomb(DOOR_HALF - 0.08, DOOR_SPRING, SILL, n_arc=6), DOOR_Y - 0.1, DOOR_Y + 0.12,
                     material=steel, plane='XZ')
    L.bevel(door, width=0.04, segments=1, angle=50.0)
    L.shade_smooth(door, angle=38.0, weighted=True)
    parts.append(door)
    for z in (0.95, 1.85):
        parts.append(L.bevel_box('strap%d' % int(z * 100), (2 * DOOR_HALF - 0.3, 0.14, 0.24),
                                 location=(0, DOOR_Y + 0.17, z), bevel_width=0.04, segments=1, material=steel))
    parts.append(L.bevel_box('handle', (0.24, 0.22, 0.8), location=(0.5, DOOR_Y + 0.3, 1.4),
                             bevel_width=0.04, segments=1, material=steel))

    # ------------------------------------------------------------------ vents at the back
    for sx, size in ((-1, 1.0), (1, 0.8)):
        az = math.radians(270 + sx * 24)
        rr = 3.45
        x, y = rr * math.cos(az), rr * math.sin(az)
        zs = dome_z(rr, prof)
        ox, oy = 1.0 * math.cos(az) * size, 1.0 * math.sin(az) * size   # the hook bends outward
        top = zs + 1.75 * size
        pts = [(x, y, zs - 0.4), (x, y, top - 0.45 * size), (x + ox * 0.15, y + oy * 0.15, top - 0.08 * size),
               (x + ox * 0.5, y + oy * 0.5, top + 0.06 * size), (x + ox * 0.85, y + oy * 0.85, top - 0.08 * size),
               (x + ox, y + oy, top - 0.45 * size), (x + ox, y + oy, top - 0.8 * size)]
        v = L.curve_to_mesh('vent%d' % (sx > 0), pts, radius=0.25 * size, resolution=2,
                            bevel_resolution=1, material=steel)
        parts.append(v)
        parts.append(L.cylinder('ventcap%d' % (sx > 0), radius=0.34 * size, depth=0.3 * size, segments=6,
                                location=(x + ox, y + oy, top - 1.05 * size), material=steel,
                                bevel_width=0.04, bevel_segments=1))

    # ------------------------------------------------------------------ lattice mast
    # legs land on concrete pads on the dome shoulders, so dome and mast read as one shape
    rc = LEG_BASE * math.sqrt(2.0)
    pad_top = dome_z(rc - 0.75, prof) + 0.3
    leg_z0 = pad_top + 0.22

    def hw(z):
        t = (z - leg_z0) / (DECK_Z - leg_z0)
        return LEG_BASE + (LEG_TOP - LEG_BASE) * t

    corners = [(1, 1), (-1, 1), (-1, -1), (1, -1)]
    for k, (cx, cy) in enumerate(corners):
        pad = L.cylinder('pad%d' % k, radius=0.82, depth=pad_top - (dome_z(rc + 0.8, prof) - 0.4),
                         segments=8, location=(cx * LEG_BASE, cy * LEG_BASE, dome_z(rc + 0.8, prof) - 0.4),
                         material=concrete, bevel_width=0.1, bevel_segments=1)
        pad.rotation_euler[2] = math.radians(22.5)
        parts.append(pad)
        parts.append(L.bevel_box('plate%d' % k, (0.86, 0.86, 0.24), location=(cx * LEG_BASE, cy * LEG_BASE, pad_top),
                                 origin='bottom', bevel_width=0.05, segments=1, material=steel))
        p0 = (cx * LEG_BASE, cy * LEG_BASE, pad_top + 0.1)
        p1 = (cx * LEG_TOP, cy * LEG_TOP, DECK_Z + 0.05)
        parts.append(U.beam('leg%d' % k, p0, p1, LEG_W0, LEG_W0, w1=LEG_W1, h1=LEG_W1, up=(0, 1, 0),
                            material=steel))

    def lw(z):
        """Leg section at height z (the legs taper with the mast)."""
        t = (z - (pad_top + 0.1)) / (DECK_Z + 0.05 - (pad_top + 0.1))
        return LEG_W0 + (LEG_W1 - LEG_W0) * t

    # panel levels: geometric spacing, taller panels at the wide bottom. Five chunky panels: X-braces
    # 0.26 m, and a 0.5 m steel ring frame wrapping the legs at each level, so every panel reads as
    # a bold box section even at the 0.35x pixel ratio of bunker_coin's low-bandwidth pass.
    n_pan = 5
    q = 0.85
    h0 = (DECK_Z - BRACE_Z0) * (1 - q) / (1 - q ** n_pan)
    levels = [BRACE_Z0]
    for i in range(n_pan):
        levels.append(levels[-1] + h0 * q ** i)
    faces = [((1, 1), (-1, 1), (0, 1, 0)), ((-1, 1), (-1, -1), (-1, 0, 0)),
             ((-1, -1), (1, -1), (0, -1, 0)), ((1, -1), (1, 1), (1, 0, 0))]
    for i in range(n_pan):
        za, zb = levels[i], levels[i + 1]
        for fi, ((ax, ay), (bx, by), nrm) in enumerate(faces):
            A0 = (ax * hw(za), ay * hw(za), za)
            B0 = (bx * hw(za), by * hw(za), za)
            A1 = (ax * hw(zb), ay * hw(zb), zb)
            B1 = (bx * hw(zb), by * hw(zb), zb)
            parts.append(U.beam('dx%d_%d' % (i, fi), A0, B1, BRACE_W, BRACE_W, up=nrm, material=steel, caps=False))
            parts.append(U.beam('dy%d_%d' % (i, fi), B0, A1, BRACE_W, BRACE_W, up=nrm, material=steel, caps=False))
        # the ring frame: an octagon-cornered square band that wraps the four legs (0.06 m clear of
        # their faces inside and out), FRAME_H tall, centred on the panel level
        z = za
        ho = hw(z) + 0.5 * lw(z) + 0.06
        hi = hw(z) - 0.5 * lw(z) - 0.06
        outer = U.chamfer_rect(2 * ho, 2 * ho, 0.1)
        inner = U.chamfer_rect(2 * hi, 2 * hi, 0.1)
        z0, z1 = z - 0.5 * FRAME_H, z + 0.5 * FRAME_H
        parts.append(U.loft('frame%d' % i, [[(x, y, z0) for x, y in inner], [(x, y, z0) for x, y in outer],
                                             [(x, y, z1) for x, y in outer], [(x, y, z1) for x, y in inner]],
                            steel, cap_start=False, cap_end=False))

    # deck, rail, pole
    parts.append(L.bevel_box('deck', (2.5, 2.5, DECK_T), location=(0, 0, DECK_Z), origin='bottom',
                             bevel_width=0.06, segments=1, material=steel))
    rail_z = DECK_Z + 1.05
    e = 1.12
    rp = [(e, e), (-e, e), (-e, -e), (e, -e)]
    for k in range(4):
        (x0, y0), (x1, y1) = rp[k], rp[(k + 1) % 4]
        parts.append(U.beam('rail%d' % k, (x0, y0, rail_z), (x1, y1, rail_z), 0.22, 0.22, material=steel))
        parts.append(U.beam('post%d' % k, (x0, y0, DECK_Z + 0.3), (x0, y0, rail_z + 0.11), 0.22, 0.22,
                            up=(0, 1, 0), material=steel, caps=False))
    parts.append(U.prism('pole', (0, 0, DECK_Z + 0.2), (0, 0, FLANGE_Z + 0.05), 0.26, 0.2, sides=8,
                         material=steel, smooth=True))
    # beacon flange and cap, sized to the 1.4 m lens (the lens itself is glow_beacon)
    parts.append(L.cylinder('flange', radius=0.8, depth=LENS_Z0 - FLANGE_Z + 0.02, segments=10,
                            location=(0, 0, FLANGE_Z), material=steel, bevel_width=0.06, bevel_segments=1))
    # dark lamp core inside the lens (hidden while the lens shows): if the game blinks the beacon
    # by hiding glow_beacon, the cap still sits on a lamp instead of floating over a gap
    parts.append(L.cylinder('lamp', radius=0.5, depth=LENS_Z1 - LENS_Z0 + 0.04, segments=10,
                            location=(0, 0, LENS_Z0 - 0.02), material=steel, cap=False))
    cap = L.lathe('cap', [(0.0, LENS_Z1 - 0.02), (0.8, LENS_Z1 - 0.02), (0.8, LENS_Z1 + 0.09),
                          (0.46, TOP_Z), (0.0, TOP_Z)], segments=10, material=steel, smooth=True,
                  angle=30.0, cap=False)
    parts.append(cap)

    base = L.join(parts, 'base')

    # vertical gradient, rain streaks under the pour ledges, darker footing, fake occlusion
    ledge_z = [z for (r0, z0), (r, z) in zip(prof, prof[1:]) if abs(z - z0 - 0.02) < 1e-6]

    def streak(p):
        az = math.atan2(p.y, p.x)
        k = int(round(az / (2 * math.pi / 28))) % 28
        h = ((k * 7919) % 13) / 12.0                     # stable pseudo-random per column
        s = 0.0
        for lz in ledge_z:
            if lz - 1.6 < p.z <= lz + 0.01:
                s = max(s, h * U.smoothstep(lz - 1.6, lz, p.z))
        return s

    def shade(p, n, mat, c):
        if mat != 'concrete':
            return '#ffffff'
        t = U.smoothstep(0.0, 5.2, p.z)
        col = U.mix('#9d9d9d', '#ffffff', t)
        col = U.mix(col, '#6e6e6e', 0.32 * streak(p))
        if p.z < 0.5 and math.hypot(p.x, p.y) > FOOT_R - 0.2:
            col = U.mix(col, '#000000', 0.12)             # the footing ring
        if n.z < -0.5:                                    # undersides (roof, ledges)
            col = U.mix(col, '#000000', 0.3)
        if abs(c.x) < DOOR_HALF + 0.05 and DOOR_Y - 0.2 < c.y < ENT_Y1 - 0.05 and c.z < DOOR_SPRING + DOOR_HALF:
            col = U.mix(col, '#000000', 0.3)              # inside the doorway
        return col
    U.paint(base, shade)

    # ------------------------------------------------------------------ rotor (dipole array)
    rparts = []
    rparts.append(L.cylinder('hub', radius=0.42, depth=1.1, segments=10, location=(0, 0, ROTOR_Z - 0.55),
                             material=steel, bevel_width=0.06, bevel_segments=1))
    rparts.append(U.beam('boom', (0, -4.3, ROTOR_Z), (0, 3.9, ROTOR_Z), 0.4, 0.4, up=(0, 0, 1),
                         material=steel))
    ys = [-3.95, -2.45, -1.1, 0.85, 2.0, 3.1]
    half = 5.0
    for i, y in enumerate(ys):
        rparts.append(U.beam('ins%d' % i, (0, y - 0.25, ROTOR_Z), (0, y + 0.25, ROTOR_Z), 0.72, 0.56,
                             up=(0, 0, 1), material=steel))
        for sx in (-1, 1):
            rparts.append(U.beam('el%d_%d' % (i, sx > 0), (sx * 0.3, y, ROTOR_Z), (sx * half, y, ROTOR_Z),
                                 0.30, 0.30, w1=0.22, h1=0.22, up=(0, 0, 1), material=steel))
        half *= 0.8
    rotor = L.join(rparts, 'rotor')
    U.paint(rotor, lambda p, n, mat, c: '#ffffff')   # same COLOR_0 layout as base: one steel material
    L.part(rotor, 'rotor', pivot=(0, 0, ROTOR_Z))

    # ------------------------------------------------------------------ beacon lens
    lens = L.lathe('glow_beacon', [(0.6, LENS_Z0), (0.68, LENS_Z0 + 0.17), (LENS_R, 0.5 * (LENS_Z0 + LENS_Z1)),
                                   (0.68, LENS_Z1 - 0.17), (0.6, LENS_Z1)],
                   segments=12, material=glow, smooth=True, angle=40.0, cap=True)
    lens_c = 0.5 * (LENS_Z0 + LENS_Z1)
    L.part(lens, 'glow_beacon', pivot=(0, 0, lens_c))

    # ------------------------------------------------------------------ sockets
    L.socket('socket_wave', (0, 0, lens_c), direction=(0, 1, 0))
    L.socket('socket_crest', (0, 0, TOP_Z), direction=(0, 1, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('bunker_mast'), budget='hero')
