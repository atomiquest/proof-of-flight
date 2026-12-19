"""vote_tower: one of tower_sim's ~56 vote towers dividing the 3 partition lanes. A stone plinth
and one vote block; the game stretches the block to full corridor height and lights seams.

Kind: prop (budget 300-500 tris for the whole model). Units: meters. Shading in the game:
lambert (colour, vertex colours and emissive only). Tint: stone is set per lane per instance.
Origin: base centre on the ground. Front: glTF -Z (Blender +Y): the number plate.
Size: base 3.0 x 1.0 x 3.0 m (x, y, z); the block 2.6 x 1.6 x 2.6 m on top of it (top at 2.6 m).

Nodes (all at the root):
  base          the stepped plinth (two chamfered tiers, a carved groove band), static. One
                material (stone).
  block         one unit vote block: origin at its bottom centre (0, 1.0, 0). Its sides carry only
                vertical detail (chamfered vertical edges, two flutes on each side and the back,
                a full-height stone pilaster 1.7 m wide on the front holding the plate, sharp top
                and bottom edges), so scaling it in y (to 11 m: scale.y = 6.875) keeps its look.
                Materials stone + plate (a Group of 2); instance it per primitive.
  glow          one seam light: a U-shaped band 0.30 m tall standing 0.10 m proud of the block,
                wrapping the sides and the back and ending against the pilaster's sides on the
                front (open for |x| < 0.85), so it never crosses the plate. It is never stretched:
                instance it once per lit vote and offset it in y. Origin at its centre
                (0, 1.16, 0); the first seam (k = 0) sits just above the base/block joint (y
                1.01-1.31), seam k at y = 1.16 + k * spacing (7 seams fit an 11 m block at 1.5 m).
                One material (glow).
  socket_plate  the plate centre on the unstretched block, (0, 1.8, -1.39), 0.02 m proud of the
                plate face (z = -1.37); local -Z points out of the plate. The plate is 1.2 m wide
                and spans y 1.2-2.4 (block-relative 0.2-1.4), recessed 0.03 m inside the
                pilaster's opening (its front at z = -1.40); for a block stretched by s, its centre
                is at y = 1.0 + 0.8 * s (s = 6.875 for 11 m: y 6.5). Draw the lockout number on a
                quad of up to 1.2 x 1.2 m at the socket: it sits inside the pilaster's opening.

Materials (3):
  stone  #ffffff, rough 0.6, vertex colours: the two-stop gradient #b8b8b8 at the ground to
         #ffffff at the block top (base #b8b8b8 -> #c9c9c9, block #c9c9c9 -> #ffffff, so a
         stretched block keeps one continuous gradient); flutes a touch darker. The game sets
         the instance colour per lane (#dea584 heavy, #b9b2a6 others, #6a3428 pruned).
  plate  #2b2826, rough 0.7 (the game draws the lockout number on it).
  glow   #fff3cf, emissive #fff3cf, k 0.6.
Note for instancing: Three.js r128 instanceColor multiplies the diffuse colour only, not the
emissive, so to dim unlit seams scale the emissive by the instance colour (onBeforeCompile) or
keep separate lit/unlit sets.

Triangles: 352 (base 140, block 136, glow 76). Draw calls: base 1 + block 2 + glow 1 = 4.

Run: blender -b --factory-startup --python-exit-code 1 \\
       --python tools/blender/models/vote_tower.py -- [out.gltf]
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

BASE_H = 1.0
BW, BH = 2.6, 1.6        # block width/depth and height
CH = 0.22                # block vertical-edge chamfer
SEAM_H = 0.30            # seam band height (instanced per vote, never stretched)
SEAM_OUT = 0.10          # how far the seam stands proud of the block faces
SEAM_Z = BASE_H + 0.01 + SEAM_H / 2   # the first seam sits just above the base/block joint
PLATE_W, PLATE_H = 1.2, 1.2           # number plate (unstretched block)
FRAME_BAR = 0.25                      # width of the frame's vertical bars beside the plate
FRAME_HW = PLATE_W / 2 + FRAME_BAR    # frame half width (0.85): the seams end at its sides
FRAME_Y = BW / 2 + 0.10               # frame front (Blender +Y)
PLATE_Y = BW / 2 + 0.07               # plate front, 0.03 m inside the frame opening


def block_outline(front_plate=True):
    """Block cross-section (CCW from above): chamfered square with two V-flutes on each side
    and the back; the front (+Y) face stays flat for the plate."""
    h = BW / 2
    fl = [-0.45, 0.45]               # flute centres along each face
    fw, fd = 0.16, 0.09              # flute half width and depth
    pts = []

    def face(p0, p1, inward, flutes):
        # p0 -> p1 along a face; flutes at offsets along the edge's own axis
        pts.append(p0)
        if flutes:
            ax = (p1[0] - p0[0], p1[1] - p0[1])
            ln = math.hypot(*ax)
            ux, uy = ax[0] / ln, ax[1] / ln
            mx, my = 0.5 * (p0[0] + p1[0]), 0.5 * (p0[1] + p1[1])
            for f in fl:
                cx, cy = mx + ux * f, my + uy * f
                pts.append((cx - ux * fw, cy - uy * fw))
                pts.append((cx + inward[0] * fd, cy + inward[1] * fd))
                pts.append((cx + ux * fw, cy + uy * fw))
        pts.append(p1)

    # walk CCW (seen from +Z): +X face (going +Y), front +Y face (going -X), -X face, back
    face((h, -h + CH), (h, h - CH), (-1, 0), True)
    face((h - CH, h), (-h + CH, h), (0, -1), not front_plate)
    face((-h, h - CH), (-h, -h + CH), (1, 0), True)
    face((-h + CH, -h), (h - CH, -h), (0, 1), True)
    return pts


def build():
    L.reset_scene(seed=16)
    stone = L.pbr_material('stone', '#ffffff', metallic=0.0, roughness=0.6, vertex_colors=True,
                          emissive='#9e9c97')   # a stone self-light: the towers face the low sun and read as dark monoliths without it
    plate_m = L.pbr_material('plate', '#2b2826', metallic=0.0, roughness=0.7)
    glow = L.pbr_material('glow', '#fff3cf', metallic=0.0, roughness=0.5,
                          emissive='#fff3cf', emissive_strength=0.6)

    # ------------------------------------------------------------------ base: two chamfered tiers
    # tier 1 carries a carved groove band; tier 2 steps in under the block
    def ring(size, ch, z):
        return [(x, y, z) for x, y in U.chamfer_rect(size, size, ch)]
    t1 = U.loft('tier1', [ring(3.0, 0.3, 0.0), ring(3.0, 0.3, 0.2), ring(2.9, 0.27, 0.23), ring(2.9, 0.27, 0.31),
                          ring(3.0, 0.3, 0.34), ring(3.0, 0.3, 0.5), ring(2.88, 0.26, 0.58)],
                material=stone, cap_start=False, cap_end=True)
    t2 = U.loft('tier2', [ring(2.8, 0.25, 0.54), ring(2.8, 0.25, BASE_H - 0.07), ring(2.72, 0.22, BASE_H)],
                material=stone, cap_start=False, cap_end=True)
    base = L.join([t1, t2], 'base')

    def base_shade(p, n, m, c):
        col = U.mix('#b8b8b8', '#c9c9c9', p.z / BASE_H)
        if n.z < -0.5:
            col = U.mix(col, '#000000', 0.3)
        return col
    U.paint(base, base_shade)

    # ------------------------------------------------------------------ block (stretch-safe)
    outline = block_outline()
    blk = U.extrude('block', outline, BASE_H, BASE_H + BH, material=stone, plane='XY')
    L.shade_flat(blk)
    # number plate: a thin dark slab on the flat front face, 1.2 m wide (0.01 m of it tucked into
    # the frame on each side, so no face of it lies on a frame face)
    plate = L.bevel_box('plate', (PLATE_W + 0.02, 0.08, PLATE_H + 0.02),
                        location=(0, PLATE_Y - 0.04, BASE_H + BH / 2 - PLATE_H / 2 - 0.01), origin='bottom',
                        bevel_width=0.0, material=plate_m)
    L.shade_flat(plate)
    # a raised stone frame: a full-height pilaster 1.7 m wide with 0.25 m bars beside the plate, so
    # the stretched block keeps most of its front in tinted stone and every seam ends against it
    def xz(pts, y):
        return [(-u, y, BASE_H + BH / 2 + v) for u, v in pts]
    fo, fi = U.rrect(2 * FRAME_HW, BH - 0.04, 0, 0), U.rrect(PLATE_W, PLATE_H, 0, 0)
    pframe = U.loft('pframe', [xz(fo, BW / 2 - 0.02), xz(fo, FRAME_Y), xz(fi, FRAME_Y), xz(fi, BW / 2 + 0.05)],
                    stone, cap_start=False, cap_end=False)

    def block_shade(p, n, m, c):
        if m != 'stone':
            return '#ffffff'
        col = U.mix('#c9c9c9', '#ffffff', (p.z - BASE_H) / BH)
        main = abs(abs(n.x) - 1.0) < 1e-3 or abs(abs(n.y) - 1.0) < 1e-3 or abs(n.z) > 0.99 \
            or abs(abs(n.x) - abs(n.y)) < 1e-3
        if not main:
            col = U.mix(col, '#000000', 0.16)                 # flute walls
        return col
    U.paint(blk, block_shade)
    U.paint(pframe, block_shade)
    U.paint(plate, lambda p, n, m, c: '#ffffff')
    block = L.join([blk, pframe, plate], 'block')
    L.part(block, 'block', pivot=(0, 0, BASE_H))

    # ------------------------------------------------------------------ one seam light
    # a U-shaped band that wraps the sides and the back and stops against the plate frame's sides
    # (|x| = 0.85), so it never crosses the plate: no face of it lies on the plate or the frame
    ho, hi = BW / 2 + SEAM_OUT, BW / 2 - 0.01
    co, ci = CH + 0.03, CH
    outer = [(-FRAME_HW, ho), (-(ho - co), ho), (-ho, ho - co), (-ho, -(ho - co)), (-(ho - co), -ho),
             (ho - co, -ho), (ho, -(ho - co)), (ho, ho - co), (ho - co, ho), (FRAME_HW, ho)]
    inner = [(FRAME_HW, hi), (hi - ci, hi), (hi, hi - ci), (hi, -(hi - ci)), (hi - ci, -hi),
             (-(hi - ci), -hi), (-hi, -(hi - ci)), (-hi, hi - ci), (-(hi - ci), hi), (-FRAME_HW, hi)]
    z0, z1 = SEAM_Z - SEAM_H / 2, SEAM_Z + SEAM_H / 2
    seam = U.extrude('glow', outer + inner, z0, z1, material=glow, plane='XY')
    U.recalc_normals(seam)
    L.shade_flat(seam)
    U.paint(seam, lambda p, n, m, c: '#ffffff')
    L.part(seam, 'glow', pivot=(0, 0, SEAM_Z))

    # ------------------------------------------------------------------ socket, 0.02 m proud of the plate
    L.socket('socket_plate', (0, PLATE_Y + 0.02, BASE_H + BH / 2), direction=(0, 1, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('vote_tower'), budget='prop')
