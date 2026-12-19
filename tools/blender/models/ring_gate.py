"""ring_gate: the commit ring every repo has (the hoop you thread), batch M2.

Kind: prop (budget 300-600 tris, ASSETS.md section 5). Units: meters, modelled at R = 1;
the game scales it uniformly to the ring radius R (1.6 to 4.5 m).
Origin: the ring centre (it floats). Front: the ring plane is game XY and faces -Z (Blender:
the ring lies in the XZ plane, axis along Y, front +Y). The rim's centre line is at r = 1.0
with a 0.07 m half-thickness (outer edge 1.07, inner edge 0.93), like the fallback
TorusGeometry(1, 0.07); the teeth reach r = 1.23, the padlock hangs from the top inside.
Bounds (game axes, unscaled): x and y -1.23 to +1.23 (tooth tips), z -0.07 to +0.07.

Placement: the ring is NOT symmetric front to back. Its glow strip is single-sided and the rim
has a ridge back, so place every ring with PF.path.matrixAt(s, x, y, m, {facing: 'back'}): that
basis (X = -B, Z = T) turns the -Z front toward the approaching player. With the default facing
(Z = -T) players fly at the ridge back and the glow is culled. The procgen fallback is a
symmetric torus, so testing with the fallback will not show a wrong facing.

Nodes (all top-level, one material each, so each arrives as a Mesh and instances as one
InstancedMesh per node):
  rim    the hoop: a gem-cut profile (a flat front face r 0.965 to 1.035, chamfers meeting at
         points on the inner and outer edge, and a ridge at the back, which play never shows),
         32 segments, smooth around the ring, hard along the profile. Origin = ring centre.
         Material 'rim'.
  glow   the inner thin band: a single bright strip that leaves the rim's front inner chamfer
         and stands 0.03 m inside the rim's inner edge (r 0.90 to 0.948), facing front
         and inward, so it reads face-on as a glowing inner line. Single-sided (seen from
         the front hemisphere, like every approach to a ring); from behind it is culled.
         Origin = ring centre (scale pulses stay centred). Material 'glow'.
         Glass rings hide this node; procgen ringDash() (radius 0.96) takes its place.
  notch  8 teeth on the outer edge every 45 degrees (one at 12 o'clock), the language ring's
         shape cue (GAME_DESIGN: language rings are notched): trapezoids seen from the front,
         0.20 m wide at the base and 0.13 m at the tip, standing 0.16 m (0.16 R) proud of the
         rim's outer edge to r = 1.23, as deep as the rim with their front 6 mm behind its front
         plane, roof-ridged on top. Their open bottoms are buried in the rim. Shown for language
         rings, hidden per instance for plain, copper and glass. Origin = ring centre.
         Material 'notch'.
  lock   a padlock 0.25 m tall (body 0.20 x 0.14 m with a keyhole cut through it, shackle on
         top) hanging inside the ring at 12 o'clock; its shackle hooks over the rim's inner
         edge. Shown while the player is stunned. Origin (pivot) = the hook point at the top of
         the shackle, (0, 0.93, 0) in game axes, so the game can pop-scale or swing it about
         local Z. Material 'lock'.
Materials (4):
  rim    #ffffff, metal 0.2, rough 0.35, vertex colours: two-stop vertical gradient #b8b8b8
         (bottom, y -1.23) to #ffffff (top, y +1.23). Tinted by the game: language colour,
         copper, white or glass.
  glow   #ffffff, emissive #ffffff, k 0.7 (the game sets its colour). k <= 1, so the file holds
         it as emissiveFactor 0.7 (sRGB #dadada) with emissiveIntensity 1: when the game sets
         the glow colour, scale it by 0.7 or read the loaded emissive first.
  notch  same as rim, same gradient (own material so it can be tinted with the rim and toggled).
  lock   #f5f3ee, rough 0.5.
Triangles: 588 (rim 320, glow 64, notch 112, lock 92). Draw calls: 4 (one per node).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/ring_gate.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import lib as L  # noqa: E402

SEG = 32               # segments around the ring (8 teeth -> every 4th vertex)
R_IN, R_OUT = 0.93, 1.07
HALF_D = 0.07          # half depth of the rim (front face at Blender y = +0.07)
GRAD_LO, GRAD_HI = -1.23, 1.23   # vertical extent used for the vertex gradient (tooth tips)


def gradient(z, lo=GRAD_LO, hi=GRAD_HI, c0=0xb8, c1=0xff):
    """Two-stop vertical gradient #b8b8b8 (lowest point) -> #ffffff (top), interpolated in sRGB."""
    t = min(1.0, max(0.0, (z - lo) / (hi - lo)))
    v = int(round(c0 + (c1 - c0) * t))
    return '#%02x%02x%02x' % (v, v, v)


def sweep(name, profile, material, closed=True, segments=SEG):
    """Revolve a profile [(r, d), ...] around the Blender Y axis (the ring axis); d is the
    depth along +Y (front). A closed profile must run counterclockwise in the (r right,
    d up) plane, an open one so that its left side (walking along it) is the visible side;
    faces then point outward. Vertices: (r cos a, d, r sin a), a = 0 at +X."""
    bm = bmesh.new()
    rings = []
    for j in range(segments):
        a = 2.0 * math.pi * j / segments
        ca, sa = math.cos(a), math.sin(a)
        rings.append([bm.verts.new((r * ca, d, r * sa)) for (r, d) in profile])
    n = len(profile)
    for j in range(segments):
        A, B = rings[j], rings[(j + 1) % segments]
        for i in range(n if closed else n - 1):
            k = (i + 1) % n
            bm.faces.new((A[i], A[k], B[k], B[i]))
    me = bpy_mesh(name, bm)
    return L.set_material(L.link(bpy.data.objects.new(name, me)), material)


def bpy_mesh(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.update()
    return me


def prism(name, outline, y0, y1, material):
    """Extrude a simple polygon outline [(x, z), ...] (counterclockwise seen from the front,
    +Y) between Blender y0 (back) and y1 (front). Closed, flat shaded."""
    n = len(outline)
    verts = [(x, y1, z) for (x, z) in outline] + [(x, y0, z) for (x, z) in outline]
    faces = [tuple(range(n))[::-1]]                       # front (normal +Y)
    faces.append(tuple(n + i for i in range(n)))          # back (normal -Y)
    for i in range(n):
        k = (i + 1) % n
        faces.append((i, k, n + k, n + i))                 # sides, outward
    obj = L.mesh_object(name, verts, faces, material)
    L.shade_flat(obj)
    return obj


def slab_with_hole(name, outline, hole, y0, y1, material):
    """Extrude an outline [(x, z), ...] with one through hole (both counterclockwise with x
    right and z up, the same vertex count, hole[i] facing outline[i] so each bridge quad
    (outline i, i+1, hole i+1, i) is convex) between Blender y0 (back) and y1 (front).
    Closed, faces outward (the hole's walls face into the hole), flat shaded."""
    n = len(outline)
    assert len(hole) == n
    verts = ([(x, y1, z) for (x, z) in outline] + [(x, y0, z) for (x, z) in outline] +
             [(x, y1, z) for (x, z) in hole] + [(x, y0, z) for (x, z) in hole])
    of, ob, hf, hb = 0, n, 2 * n, 3 * n
    faces = []
    for i in range(n):
        k = (i + 1) % n
        faces.append((hf + i, hf + k, of + k, of + i))     # front bridge (+Y)
        faces.append((ob + i, ob + k, hb + k, hb + i))     # back bridge (-Y)
        faces.append((of + i, of + k, ob + k, ob + i))     # outer side, outward
        faces.append((hf + k, hf + i, hb + i, hb + k))     # keyhole wall, into the hole
    obj = L.mesh_object(name, verts, faces, material)
    L.shade_flat(obj)
    return obj


def arc(cx, cz, r, a0, a1, steps):
    """Points on a circle arc in the XZ plane from angle a0 to a1 (degrees, 0 = +X, 90 = up)."""
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / steps)),
             cz + r * math.sin(math.radians(a0 + (a1 - a0) * i / steps))) for i in range(steps + 1)]


def build():
    L.reset_scene(seed=11)
    rim_m = L.pbr_material('rim', '#ffffff', metallic=0.2, roughness=0.35, vertex_colors=True)
    glow_m = L.pbr_material('glow', '#ffffff', emissive='#ffffff', emissive_strength=0.7)
    notch_m = L.pbr_material('notch', '#ffffff', metallic=0.2, roughness=0.35, vertex_colors=True)
    lock_m = L.pbr_material('lock', '#f5f3ee', metallic=0.0, roughness=0.5)

    # --- rim: gem-cut pentagon, counterclockwise in (r, d): outer point, front flat (r 0.965 to
    #     1.035, chamfers 0.035 x 0.07), inner point, and a back ridge at r = 1.0 (the back is
    #     never seen in play; its two slopes save a face per segment for the teeth).
    c = 0.035
    rim = sweep('rim', [(R_OUT, 0.0), (R_OUT - c, HALF_D), (R_IN + c, HALF_D),
                        (R_IN, 0.0), (1.0, -HALF_D)], rim_m)
    L.shade_smooth(rim, angle=30.0)        # profile edges (53 to 90 deg) hard, 11.25 deg soft
    L.paint_vertex_colors(rim, lambda p, n: gradient(p.z))

    # --- glow: one strip from the middle of the front inner chamfer to 0.035 m inside the rim,
    #     walking outward-in so its visible side faces front and inward.
    glow = sweep('glow', [(R_IN + 0.5 * c + 0.0005, 0.5 * HALF_D + 0.0012), (R_IN - 0.03, -0.01)],
                 glow_m, closed=False)
    L.shade_smooth(glow, angle=30.0)

    # --- notch: one tooth at 12 o'clock (+Z), radial copies every 45 degrees about Y. Trapezoid
    #     seen from the front (0.20 m wide at the base, 0.13 at the tip), standing 0.16 proud of
    #     the rim's outer edge (tip r 1.23) so the notched silhouette still reads at ring sizes of
    #     about 90 px; as deep as the rim, its front face 6 mm behind the rim's front plane (no
    #     coplanar overlap), and a roof ridge on top so the tip catches light like the rim's
    #     chamfers. The base is buried in the rim.
    zb, zs, zt, wb, wt, hd = R_OUT - 0.05, R_OUT + 0.125, R_OUT + 0.16, 0.10, 0.065, HALF_D - 0.006
    ws = wb + (wt - wb) * (zs - zb) / (zt - zb)          # half width where the roof starts
    tooth_v = [(-wb, hd, zb), (wb, hd, zb), (ws, hd, zs), (-ws, hd, zs),        # front 0-3
               (-wb, -hd, zb), (wb, -hd, zb), (ws, -hd, zs), (-ws, -hd, zs),    # back 4-7
               (-wt, 0.0, zt), (wt, 0.0, zt)]                                    # ridge 8-9
    tooth_f = [(3, 2, 1, 0),          # front (+Y)
               (6, 7, 4, 5),          # back (-Y)
               (8, 9, 2, 3),          # front roof slope
               (9, 8, 7, 6),          # back roof slope
               (2, 9, 6, 5, 1),       # right slant (+X)
               (7, 8, 3, 0, 4)]       # left slant (-X); the bottom is buried in the rim
    notch = L.mesh_object('notch', tooth_v, tooth_f, notch_m)
    L.shade_flat(notch)
    L.radial_array(notch, 8, axis='Y')
    L.paint_vertex_colors(notch, lambda p, n: gradient(p.z))

    # --- lock: padlock silhouette extruded, hanging at 12 o'clock inside the ring, with a
    #     keyhole cut through the body so it reads as a padlock against the sky.
    hook = R_IN                       # pivot: the rim's inner point at 12 o'clock
    body_top = hook - 0.11            # shackle shows 0.11 m above the body
    body_bot = hook - 0.25            # 0.25 m tall in all
    bw, ch = 0.10, 0.03               # body half width, corner chamfer
    kz = body_bot + 0.06              # keyhole centre, 0.06 m above the body's bottom
    body = slab_with_hole('lock_body',
                          [(-bw + ch, body_bot), (bw - ch, body_bot), (bw, body_bot + ch),
                           (bw, body_top), (-bw, body_top), (-bw, body_bot + ch)],
                          # keyhole: a 6-vertex loop, round head on a narrow slot, 0.044 m across
                          [(-0.009, kz - 0.04), (0.009, kz - 0.04), (0.022, kz + 0.008),
                           (0.011, kz + 0.032), (-0.011, kz + 0.032), (-0.022, kz + 0.008)],
                          -0.04, 0.04, lock_m)
    ro, ri = 0.068, 0.036             # shackle outer / inner radius
    # 3-step arcs give the shackle a flat top: put that flat 6 mm above the hook point, so it
    # sits over the rim's inner ridge (hidden in the rim at the centre plane, no gap)
    acz = hook + 0.006 - ro * math.sin(math.radians(60.0))
    outer = arc(0.0, acz, ro, 0.0, 180.0, 3)             # right to left over the top
    inner = arc(0.0, acz, ri, 180.0, 0.0, 3)             # left to right
    shackle = prism('lock_shackle', [(ro, body_top - 0.02)] + outer + [(-ro, body_top - 0.02),
                                     (-ri, body_top - 0.02)] + inner + [(ri, body_top - 0.02)],
                    -0.022, 0.022, lock_m)
    lock = L.join([body, shackle], 'lock')
    L.part(lock, 'lock', pivot=(0.0, 0.0, hook))

    L.part(rim, 'rim', pivot=(0.0, 0.0, 0.0))
    L.part(glow, 'glow', pivot=(0.0, 0.0, 0.0))
    L.part(notch, 'notch', pivot=(0.0, 0.0, 0.0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('ring_gate'), budget='prop')
