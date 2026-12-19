"""vault_door: percolator-rattle's final vault, a round bank-vault door in proof paper and brass.

Kind: hero (budget 3,000-4,000 tris, ASSETS.md section 5). Units: meters.
Size: frame 20 m wide (X) x 16 m tall x 3 m deep (game z -1.5 to +1.5); door diameter 12 m.
Origin: base centre of the frame on the ground (y = 0). Front: -Z (Blender +Y), the door's face.
The door and the opening are centred 8 m up, (0, 8, 0) in game axes; the opening is 12.6 m
across at the front (y 1.7 to 14.3).
Placement (the one recommended): put the origin 2 m BELOW the road. The door's centre is then at
the corridor centre (6 m above the road) and, at x 0, the whole corridor height (1 to 11 m above
the road = model y 3 to 13) lies inside the opening. Face it with
PF.path.matrixAt(s, x, y, m, {facing: 'back'}), which turns its -Z front toward the approaching
player; the default facing shows players its back.

Look: the vault's frame is a giant proof-paper receipt, the withdrawal queue that "pays only the
receipt's owner, never twice": a paper slab with a serrated tear edge along the top, rising out
of the slot of a brass receipt-printer base (bullnose front, a dark V slot along the paper's
foot), printed with item names (aligned on the viewer's left) and prices (aligned on the
viewer's right). Set in it: an armoured collar with a brass lip and brass rivets, the round
steel door (stepped plug edge, raised rivet ring, a raised central boss round the wheel's hub,
12 locking bolts that show when it opens) and its brass four-spoke wheel. The gold seal glows in
the 0.3 m gap round the door, like light leaking out, and stays round the opening when the door
has swung away.

Nodes (pivots and positions in game axes, metres):
  body         static frame, 2 materials (arrives as a Group of 2 meshes): paper slab, tear
               edge, print lines, collar ('frame'); lip, rivets, printer base ('brass').
  swing        the door leaf, one material ('steel'). Pivot on its left (-X) vertical edge at
               its back face: (-6.0, 8.0, +0.5). rotation.y from 0 to -100 deg (-1.745 rad) opens
               it inward, away from the player, about that edge; fully open it stands behind the
               frame's -X half (checked on the turntable). Its 12 locking bolts reach r 6.6, into
               the frame, hidden while it is closed. Its face: the field (r < 3.3) behind the
               wheel carries a raised boss (r < 1.6, 0.09 m proud, chamfered) round the hub,
               2 cm clear of the spinning spokes.
  spinner      the vault wheel, one material ('brass'), child of swing. Pivot = the wheel's
               centre, (0, 8.0, -1.05) (local position (6, 0, -1.55) under swing). Spin it with
               rotation.z. 8.6 m across with its knobs.
  glow_seal    the seal ring, one material ('glow'): a front-facing annulus r 5.94 to 6.42 at
               z -0.72 with an inner lip; the visible ring is r 6.0 to 6.3 while the door is
               shut, r 5.94 to 6.3 once it is open. Pivot = ring centre (0, 8.0, -0.72).
               Recolour it per run: gold for a clean run, #fff1c1 for warnings.
  socket_print an empty on the door's axis, 2.5 m in front of the frame: (0, 8.0, -4.0). With
               the recommended placement it is at the corridor centre, the player's eye line.
               Local -Z points at the viewer, local +X is the asset's right (the viewer's left).
Materials (4):
  frame  #e9e2d2, metal 0, rough 0.6, vertex colours: a soft vertical gradient #cccccc (y 0)
         to #ffffff (y 16), the print lines at 60 %, the tunnel darkening to 60 % toward the
         back (painted occlusion). Not tinted.
  steel  #b9b2a6, metal 0.5, rough 0.35 (the door).
  brass  #c9a25a, metal 0.55, rough 0.3 (lip, rivets, base, wheel). It carries vertex colours:
         white everywhere (so the body and the wheel share one Three.js material) except the
         printer slot's faces, #2a2a2a, which make the slot read dark without adding a material
         to the body (a 6th draw call).
  glow   #ffd24a, emissive #ffd24a, k 0.8. k <= 1, so the file holds emissiveFactor = colour x
         0.8 (loads as emissive #e7be42, emissiveIntensity 1): to recolour, set
         emissive = new colour x 0.8, or set the colour and emissiveIntensity = 0.8.
Triangles: 3,720 (body 1,616, swing 1,296, spinner 648, glow_seal 160).
Draw calls: 5 (body x2, swing, spinner, glow_seal).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/vault_door.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import lib as L  # noqa: E402

SEG = 40                    # segments of every circle round the door (bolts every 30 degrees)
W2, H = 10.0, 16.0          # frame half width, height
YF, YB = 1.1, -1.5          # paper front face / the base's back; collar, lip and wheel reach +1.5
CZ = 8.0                    # door / opening centre height
R_OPEN = 6.3                # opening radius at the front; the tunnel flares toward the back
R_OPEN_BACK = 6.9
R_DOOR = 6.0
PIVOT = (-R_DOOR, -0.5, CZ)  # swing pivot: the door's left (-X) edge at its back face
YW = 1.05                   # the wheel's plane
PW2 = 9.6                   # the paper (frame slab) half width: narrower than the printer base
PZ0, PZ1 = 0.5, 15.2        # paper slab bottom (inside the base) and top (the tear teeth reach 16)
PYB = -1.3                  # paper back face (front face is YF)
BASE_Z = 0.9                # top of the brass printer base


def gradient(z, lo=0.0, hi=H, c0=0xcc, c1=0xff):
    """Soft two-stop vertical gradient in sRGB grey (the frame is not tinted)."""
    t = min(1.0, max(0.0, (z - lo) / (hi - lo)))
    v = int(round(c0 + (c1 - c0) * t))
    return '#%02x%02x%02x' % (v, v, v)


def shade(hex_color, k):
    v = min(255, int(round(int(hex_color[1:3], 16) * k)))
    return '#%02x%02x%02x' % (v, v, v)


def sweep(name, profile, material, closed, segments=SEG, cz=CZ):
    """Revolve a profile [(r, y), ...] round the door axis (Blender Y through z = cz). Walk it
    with the solid on the left: faces point to the right of the walking direction (for a closed
    profile that is counterclockwise with r right and y up). Points with r = 0 become poles."""
    bm = bmesh.new()
    rows = []
    for (r, y) in profile:
        if r <= 1e-9:
            rows.append([bm.verts.new((0.0, y, cz))] * segments)
            continue
        rows.append([bm.verts.new((r * math.cos(2 * math.pi * j / segments), y,
                                   cz + r * math.sin(2 * math.pi * j / segments)))
                     for j in range(segments)])
    n = len(profile)
    for i in range(n if closed else n - 1):
        A, B = rows[i], rows[(i + 1) % n]
        for j in range(segments):
            k = (j + 1) % segments
            quad = [A[j], B[j], B[k], A[k]]
            uniq = []
            for v in quad:
                if v not in uniq:
                    uniq.append(v)
            if len(uniq) >= 3:
                bm.faces.new(uniq)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = L.link(bpy.data.objects.new(name, me))
    return L.set_material(obj, material)


def slab_with_hole(name, material, w2=PW2, z0=PZ0, z1=PZ1, yb=PYB, yf=YF):
    """The paper slab: a box x +-w2, z z0..z1, y yb..yf with the round opening (r R_OPEN at the
    front, flaring to R_OPEN_BACK at the back). The rectangle outline is sampled on the hole's
    rays plus the four corners, so every face is a quad or a pentagon."""
    bm = bmesh.new()
    corners = [(w2, z1), (-w2, z1), (-w2, z0), (w2, z0)]
    corner_ang = [math.atan2(z - CZ, x) % (2 * math.pi) for x, z in corners]

    def ray(a):
        c, s = math.cos(a), math.sin(a)
        tz = (z1 - CZ) / s if s > 1e-9 else ((z0 - CZ) / s if s < -1e-9 else 1e9)
        return (min(w2 / abs(c) if abs(c) > 1e-9 else 1e9, tz) * c,
                CZ + min(w2 / abs(c) if abs(c) > 1e-9 else 1e9, tz) * s)

    ring = []                                         # outline: ('s', sample j) or ('c', corner k)
    for j in range(SEG):
        a0, a1 = 2 * math.pi * j / SEG, 2 * math.pi * (j + 1) / SEG
        ring.append(('s', j))
        ring += [('c', k) for k, ca in enumerate(corner_ang) if a0 < ca < a1]
    pts = [ray(2 * math.pi * i / SEG) if kind == 's' else corners[i] for kind, i in ring]
    vf = [bm.verts.new((x, yf, z)) for (x, z) in pts]
    vb = [bm.verts.new((x, yb, z)) for (x, z) in pts]
    hf, hb = [], []
    for j in range(SEG):
        a = 2 * math.pi * j / SEG
        hf.append(bm.verts.new((R_OPEN * math.cos(a), yf, CZ + R_OPEN * math.sin(a))))
        hb.append(bm.verts.new((R_OPEN_BACK * math.cos(a), yb, CZ + R_OPEN_BACK * math.sin(a))))
    pos = {i: idx for idx, (kind, i) in enumerate(ring) if kind == 's'}
    n = len(ring)
    for j in range(SEG):
        k = (j + 1) % SEG
        i0, i1 = pos[j], pos[k]
        span = [(i0 + d) % n for d in range(((i1 - i0) % n) + 1)]
        bm.faces.new([hf[k]] + [vf[i] for i in reversed(span)] + [hf[j]])     # front (+Y)
        bm.faces.new([hb[j]] + [vb[i] for i in span] + [hb[k]])               # back (-Y)
        bm.faces.new((hf[j], hb[j], hb[k], hf[k]))                            # tunnel (to the axis)
    for i in range(n):
        k = (i + 1) % n
        bm.faces.new((vf[i], vf[k], vb[k], vb[i]))                            # outer sides
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = L.link(bpy.data.objects.new(name, me))
    L.set_material(obj, material)
    L.shade_flat(obj)
    return obj


def prism(name, outline, y0, y1, material):
    """Extrude a simple polygon [(x, z), ...] (counterclockwise, x right, z up) along Y from y0
    (back) to y1 (front). Closed, faces outward, flat shaded."""
    n = len(outline)
    verts = [(x, y1, z) for (x, z) in outline] + [(x, y0, z) for (x, z) in outline]
    faces = [tuple(range(n))[::-1], tuple(n + i for i in range(n))]
    for i in range(n):
        k = (i + 1) % n
        faces.append((i, k, n + k, n + i))
    obj = L.mesh_object(name, verts, faces, material)
    L.shade_flat(obj)
    return obj


def box(name, x0, x1, y0, y1, z0, z1, material, bevel=0.06, segments=1):
    return L.bevel_box(name, (x1 - x0, y1 - y0, z1 - z0),
                       (0.5 * (x0 + x1), 0.5 * (y0 + y1), 0.5 * (z0 + z1)),
                       bevel_width=bevel, segments=segments, material=material)


def printer_base(name, material, nose=0.25):
    """The brass base the receipt rises from, extruded along X (x +-W2): 0.9 m tall, 3 m deep,
    a 3-step bullnose (radius `nose`) on its front top edge, and a V slot along the paper's
    foot: a slope from the bullnose down to y 1.0, z 0.6 that the paper (front y = YF) rises
    out of. The slot's faces are painted dark; the rest of the base carries white vertex
    colours, like the wheel."""
    yf = -YB
    arc = [(yf - nose + nose * math.cos(math.radians(a)), BASE_Z - nose + nose * math.sin(math.radians(a)))
           for a in (0.0, 30.0, 60.0, 90.0)]
    outline = [(YB, 0.0), (yf, 0.0)] + arc + [(1.0, 0.6), (1.0, BASE_Z), (YB, BASE_Z)]
    n = len(outline)
    verts = [(W2, y, z) for (y, z) in outline] + [(-W2, y, z) for (y, z) in outline]
    faces = [tuple(range(n)), tuple(n + i for i in range(n))[::-1]]   # +X cap, -X cap
    for i in range(n):
        k = (i + 1) % n
        faces.append((i, n + i, n + k, k))                             # side of outline edge i
    obj = L.mesh_object(name, verts, faces, material)
    L.shade_smooth(obj, angle=40.0)          # bullnose steps 15/30 deg soft, the slot and 90s hard
    slot = {2 + 2 + len(arc) - 1, 2 + 2 + len(arc)}                    # the slope and its back wall
    L.paint_vertex_colors(obj, '#ffffff')
    attr = obj.data.color_attributes.get(L.VC_LAYER)
    dark = L.lin('#2a2a2a')
    for poly in obj.data.polygons:
        if poly.index in slot:
            for li in poly.loop_indices:
                attr.data[li].color = dark
    return obj


def stud(name, x, z, y_face, radius, height, material, segments=6, bevel=0.0):
    """A round stud standing `height` out of a front-facing surface at y_face, at (x, z)."""
    return L.cylinder(name, radius=radius, depth=height + 0.05, segments=segments,
                      location=(x, y_face - 0.05, z), rotation=(-90, 0, 0), material=material,
                      bevel_width=bevel, bevel_segments=1, smooth=False if segments <= 8 else None)


def radial(obj, a, r, y, z0=CZ):
    """Point obj's local +Z along the radial direction at angle a (in the XZ plane round the door
    axis) and put its origin at radius r."""
    obj.rotation_euler = (0.0, math.radians(90.0) - a, 0.0)
    obj.location = (r * math.cos(a), y, z0 + r * math.sin(a))
    return obj


def build():
    L.reset_scene(seed=1218)
    frame = L.pbr_material('frame', '#e9e2d2', metallic=0.0, roughness=0.6, vertex_colors=True)
    steel = L.pbr_material('steel', '#b9b2a6', metallic=0.5, roughness=0.35)
    # metal 0.55, authored a hair under so float32 cannot store it above the 0.55 cap
    brass = L.pbr_material('brass', '#c9a25a', metallic=0.5499999, roughness=0.3)
    glow_m = L.pbr_material('glow', '#ffd24a', emissive='#ffd24a', emissive_strength=0.8)

    # ================================================================== body: the frame
    frame_parts, metal_parts = [], []                 # frame parts as (object, occlusion)
    # the paper: a slab with the round opening, standing in the printer base, torn off along the
    # top with the serrated edge of a receipt
    frame_parts.append((slab_with_hole('slab', frame), 1.0))
    teeth, pitch = 16, 2.0 * PW2 / 16
    tear = [(-PW2, PZ1), (PW2, PZ1)]
    for i in range(2 * teeth + 1):                    # right to left: tips at 16.0, valleys at 15.25
        tear.append((PW2 - 0.5 * pitch * i, H if i % 2 == 0 else PZ1 + 0.05))
    tear = tear[:2] + tear[2:]
    frame_parts.append((prism('tear', [tear[0], tear[1]] + tear[2:], PYB, YF, frame), 1.0))
    # printed lines, as a till receipt reads from the front: item names aligned on the viewer's
    # left margin (game +X), shorter prices aligned on the viewer's right margin (game -X)
    def collar_x(z):
        d = z - CZ
        return math.sqrt(max(0.0, 7.1 ** 2 - d * d))
    names = [0.92, 0.6, 0.78, 0.5, 0.86, 0.68, 0.95, 0.55, 0.8, 0.62, 0.9, 0.7, 0.84]
    prices = [0.75, 0.55, 0.9, 0.62, 0.8, 0.7, 0.85, 0.58, 0.78, 0.66, 0.88, 0.6, 0.72]
    for k in range(13):
        z = 1.75 + 1.0 * k
        room = PW2 - 0.5 - (collar_x(z) + 0.45)       # free paper between the margin and the collar
        if room < 0.6:
            continue
        xl = PW2 - 0.5                                # viewer's left margin (game +X)
        w = room * names[k]
        frame_parts.append((prism('name%02d' % k, [(xl - w, z), (xl, z), (xl, z + 0.3), (xl - w, z + 0.3)],
                                  YF - 0.05, YF + 0.05, frame), 0.6))
        xr = -PW2 + 0.5                               # viewer's right margin (game -X)
        w = min(room, 1.5) * prices[k]
        frame_parts.append((prism('price%02d' % k, [(xr, z), (xr + w, z), (xr + w, z + 0.3), (xr, z + 0.3)],
                                  YF - 0.05, YF + 0.05, frame), 0.6))
    # armoured collar round the opening (its inner side hides under the brass lip)
    collar = sweep('collar', [(7.1, YF - 0.15), (7.1, 1.12), (6.95, 1.3), (6.62, 1.3)], frame,
                   closed=False)
    L.shade_smooth(collar, angle=30.0)
    frame_parts.append((collar, 1.0))
    lip = sweep('lip', [(6.66, 1.25), (6.66, 1.42), (6.48, 1.5), (R_OPEN, 1.4), (R_OPEN, YF)], brass,
                closed=False)
    L.shade_smooth(lip, angle=30.0)
    metal_parts.append(lip)
    for k in range(12):                               # brass rivets on the collar's flat ring
        a = 2 * math.pi * (k + 0.5) / 12
        metal_parts.append(stud('rivet%02d' % k, 6.79 * math.cos(a), CZ + 6.79 * math.sin(a), 1.3,
                                0.13, 0.09, brass))
    # the brass printer base the receipt comes out of: a bullnose front and a dark V slot that
    # the paper rises from (painted, so no extra material)
    metal_parts.append(printer_base('base', brass))

    bpy.context.view_layer.update()
    for o, k in frame_parts:
        def col(p, n, o=o, k=k):
            w = o.matrix_world @ p
            occ = k
            if o.name == 'slab' and math.hypot(w.x, w.z - CZ) < R_OPEN_BACK + 0.01 and w.y < YF - 0.01:
                occ *= 0.6 + 0.4 * (w.y - PYB) / (YF - PYB)    # darker deep in the tunnel
            return shade(gradient(w.z), occ)
        L.paint_vertex_colors(o, col)
    body = L.join([o for o, _ in frame_parts] + metal_parts, 'body')

    # ================================================================== glow_seal
    glow = sweep('glow_seal', [(R_OPEN + 0.12, 0.72), (R_DOOR - 0.06, 0.72), (R_DOOR - 0.06, 0.55)],
                 glow_m, closed=False)
    L.shade_smooth(glow, angle=30.0)
    L.part(glow, 'glow_seal', pivot=(0.0, 0.72, CZ))

    # ================================================================== swing: the door leaf (steel)
    # profile: back face, stepped plug edge, the raised rivet ring (r 3.5 to 5.6), the field
    # (r < 3.3) and a raised central boss (r < 1.53, 0.09 proud, chamfered), round the hub and
    # 2 cm clear of the spinning spokes (their lowest point is y 0.911)
    leaf = sweep('leaf', [(0.0, -0.5), (5.7, -0.5), (5.7, 0.25), (R_DOOR, 0.25), (R_DOOR, 0.75),
                          (5.6, 1.0), (3.5, 1.0), (3.3, 0.8), (1.62, 0.8), (1.53, 0.89),
                          (0.0, 0.89)], steel, closed=False)
    L.shade_smooth(leaf, angle=30.0)
    door_parts = [leaf]
    for k in range(12):                               # rivets on the raised ring
        a = 2 * math.pi * (k + 0.5) / 12
        door_parts.append(stud('drivet%02d' % k, 4.55 * math.cos(a), CZ + 4.55 * math.sin(a), 1.0,
                               0.2, 0.12, steel))
    for k in range(12):                               # locking bolts round the edge
        b = L.cylinder('bolt%02d' % k, radius=0.3, depth=1.1, segments=8, material=steel,
                       origin='bottom', smooth=False)
        door_parts.append(radial(b, 2 * math.pi * k / 12, 5.5, -0.12))
    swing = L.join(door_parts, 'swing')
    L.part(swing, 'swing', pivot=PIVOT)

    # ================================================================== spinner: the brass wheel
    hub = L.cylinder('hub', radius=0.8, depth=0.5, segments=16, location=(0.0, 0.75, CZ),
                     rotation=(-90, 0, 0), material=brass, bevel_width=0.08, bevel_segments=1)
    cap = L.cylinder('hubcap', radius=0.45, depth=0.27, segments=12, location=(0.0, 1.18, CZ),
                     rotation=(-90, 0, 0), material=brass, bevel_width=0.07, bevel_segments=1)
    rim = sweep('wheel_rim', [(2.55, YW - 0.16), (2.75, YW), (2.55, YW + 0.16), (2.35, YW)], brass,
                closed=True, segments=24)
    L.shade_smooth(rim, angle=50.0)
    spin_parts = [hub, cap, rim]
    for k in range(4):
        a = math.radians(45.0 + 90.0 * k)
        sp = L.cylinder('spoke%d' % k, radius=0.16, depth=3.1, segments=6, material=brass,
                        origin='bottom', cap=False, smooth=False)
        knob = L.lathe('knob%d' % k, [(0.0, 0.0), (0.26, 0.12), (0.32, 0.38), (0.22, 0.62), (0.0, 0.7)],
                       segments=8, material=brass, smooth=True, angle=60.0)
        spin_parts += [radial(sp, a, 0.6, YW), radial(knob, a, 3.6, YW)]
    spinner = L.join(spin_parts, 'spinner')
    # neutral (white) vertex colours: the body's brass carries them too, so GLTFLoader gives both
    # one shared 'brass' material instead of a vertex-colour clone and a plain one
    L.paint_vertex_colors(spinner, '#ffffff')
    L.part(spinner, 'spinner', pivot=(0.0, YW, CZ))
    L.parent(spinner, swing)

    # ================================================================== socket_print
    L.socket('socket_print', (0.0, 1.5 + 2.5, CZ), direction=(0, 1, 0))   # on the door axis

    L.triangulate()
    L.apply_all_transforms()
    return body


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('vault_door'), budget='hero')
