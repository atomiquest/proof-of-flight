"""percolator_slab: the centrepiece of Proof Coast, a monolithic dark slab framed in brass whose
front face carries percolator's 826 proof cells, crowned by a glowing glass percolator knob.

Kind: hero (budget 3,000-6,000 tris). Units: meters. Shading in the game: standard. Tint: none.
Origin: base centre on the ground. Front: glTF -Z (Blender +Y): the cell face.
Size: 40 m wide (x), 70 m tall, 8 m deep (z) for the slab; the crown adds 9 m (top at 79.0 m).
Look: Art Deco monolith. Two-step plinth, a 37.2 m shaft with brass corner strips, the cell
face set 0.55 m deep in a niche with a brass lip, side ribs, a projecting cornice and two
stepped setbacks (31 m and 19 m wide) with brass bands and fins; the back has the same niche
with seven vertical flutes rising to brass capitals at 49 m and, above them, a stepped brass
chevron (three nested chevrons, 12 m wide, y 50-58) pointing at the crown: the back's focal
point while the helix circles behind. The crown: underlight ring, brass band and neck, a 7.2 m
glass knob with a 5.35 m glowing core (it fills about 75% of the glass), a brass button on top.

Nodes (all at the root):
  body            static: everything of the slab. Materials slab + trim (a Group: body_1, body_2).
  crown           static: underlight ring (glow), brass band and neck, glass shell, brass
                  button. Materials glow + trim + glass (a Group of 3).
  glow_knob       the glowing core inside the glass knob (5.35 m wide, 4.1 m tall), one material
                  (glow). Origin at the core centre (0, 75.4, 0), so scale pulses stay in place. It shares the glow material
                  with the crown's underlight, so pulsing glow_knob.material.emissiveIntensity
                  (file value 1.0) pulses both.
  socket_face_tl  the cell field's top-left corner AS SEEN BY A VIEWER facing the slab, which is
                  the slab's +X side: (15.6, 58.0, -3.2). Local -Z points out of the face.
  socket_face_br  the bottom-right corner, (-15.6, 6.0, -3.2). The field between them is
                  31.2 x 52.0 m on the face plane z = -3.2 (the niche opening is 32.6 x 53.4 m);
                  lay the 14 x 59 cells out 0.05 m in front (z = -3.25): column 0 at tl.x,
                  row 0 at tl.y, pitch 2.23 m x 0.88 m (cells about 1.9 x 0.67 m read well).
  socket_threads  the knob core centre (0, 75.4, 0): where the 190 fork threads start (they
                  shine out through the glass). The crown's glass is 7.2 m wide.
  socket_crest    the top of the knob's brass button (0, 79.0, 0), local +Y up, -Z front.

Materials (4):
  slab   base colour #6a5444 x vertex colours: a two-stop gradient giving #2a1d17 at the ground,
         #3b2a22 at mid-height and #4a3a30 at the top; undersides and the niches a little
         darker; the outward faces of the back flutes and the side ribs lifted 25% toward
         #6a5444 so their rhythm reads in era IV's blue hour. Rough 0.55.
  trim   #c9a25a, metal 0.5, rough 0.35 (bands, corner strips, niche lips, fins, crown band,
         button, the back's flute capitals and chevron).
  glass  #d9c7a8, alpha 0.6 (BLEND), rough 0.1 (the knob shell).
  glow   #ffd89a, emissive #ffd89a, k 1.0 (the knob core and the crown underlight).
Every primitive carries COLOR_0 (white where unpainted), so each material loads as ONE
Three.js material instance.

Triangles: 4,348 (body 2,684, crown 1,472, glow_knob 192). Draw calls: 6.

Run: blender -b --factory-startup --python-exit-code 1 \\
       --python tools/blender/models/percolator_slab.py -- [out.gltf]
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

W, D, H = 40.0, 8.0, 70.0          # slab footprint and height
SW, SD = 37.2, 6.4                 # shaft core (between plinth and cornice); surrounds add 0.8 front/back
FACE_Y = SD * 0.5                  # cell face plane (Blender +Y), at the back of the front niche
SURR_Y = 3.75                      # front of the niche surround (lip and corner strips reach 4.0)
CELL_X, CELL_Z0, CELL_Z1 = 15.6, 6.0, 58.0
NICHE_X, NICHE_Z0, NICHE_Z1 = 16.3, 5.3, 58.7
PLINTH_Z, SHAFT_Z0, SHAFT_Z1 = 2.4, 3.0, 61.6
CORN_Z0, CORN_Z1 = 62.4, 63.9      # cornice (full footprint)
TIER2 = (31.0, 7.2, 63.8, 66.7)    # Art Deco setbacks: width, depth, z0, z1
TIER3 = (19.0, 7.0, 66.6, H)
CORE_Z = 75.4
TOP_Z = 79.0
SLAB_BASE = '#6a5444'              # slab material colour; vertex colours scale it down to the gradient
LIFT = 0.25                        # outward faces of the back flutes and side ribs: mixed toward SLAB_BASE
FLUTE_TOP = 48.9                   # the back flutes stop under brass capitals ...
CHEVRON = (58.0, 6.0, 0.7, 1.1, 2.4)   # ... below a stepped brass chevron: apex z, half width, slope,
                                       # bar thickness, apex step between the three nested chevrons
KNOB_K = 2.5 / 2.15                # glow core radius scale: the core fills ~75% of the glass shell


def ring_frame(name, outer, inner, y_front, y_back, material, front=True):
    """Raised frame on a face: outer and inner outlines (2D, same point count, CCW seen from
    the viewer) as a ring standing from y_back to y_front. front=True: on the +Y face,
    else on the -Y face (mirrored)."""
    if front:
        def m(pts, y):
            return [(-u, y, v) for u, v in pts]
    else:
        def m(pts, y):
            return [(u, -y, v) for u, v in pts]
    return U.loft(name, [m(outer, y_back), m(outer, y_front), m(inner, y_front), m(inner, y_back)],
                  material, cap_start=False, cap_end=False)


def rect(x0, x1, z0, z1):
    """CCW (seen from the viewer) rectangle in (u, v) = (viewer right, up)."""
    return [(x1, z0), (x1, z1), (x0, z1), (x0, z0)]


def build():
    L.reset_scene(seed=48)
    slab = L.pbr_material('slab', SLAB_BASE, metallic=0.0, roughness=0.55, vertex_colors=True)
    trim = L.pbr_material('trim', '#c9a25a', metallic=0.5, roughness=0.35)
    glass = L.pbr_material('glass', '#d9c7a8', metallic=0.0, roughness=0.1, alpha=0.6)
    glow = L.pbr_material('glow', '#ffd89a', metallic=0.0, roughness=0.5,
                          emissive='#ffd89a', emissive_strength=1.0)

    parts = []

    def block(name, w, d, z0, z1, ch, mat, bevel=0.0, seg=1):
        o = U.extrude(name, U.chamfer_rect(w, d, ch), z0, z1, material=mat, plane='XY')
        if bevel > 0:
            L.bevel(o, width=bevel, segments=seg, angle=50.0)
            L.shade_smooth(o, angle=40.0 if seg > 1 else 30.0, weighted=True)
        return o

    # ------------------------------------------------------------------ plinth, shaft, cornice, setbacks
    parts.append(block('plinth', W, D, 0.0, 1.3, 1.2, slab, bevel=0.18, seg=2))
    parts.append(block('plinth2', W - 1.2, D - 0.3, 1.2, PLINTH_Z, 1.1, slab, bevel=0.15, seg=2))
    parts.append(block('baseband', SW + 0.5, D - 0.5, PLINTH_Z - 0.05, SHAFT_Z0, 1.0, trim, bevel=0.06))
    parts.append(block('shaft', SW, SD, SHAFT_Z0 - 0.05, SHAFT_Z1 + 0.05, 0.9, slab))
    parts.append(block('topband', SW + 0.5, D - 0.5, SHAFT_Z1, CORN_Z0, 1.0, trim, bevel=0.06))
    parts.append(block('cornice', W, D, CORN_Z0, CORN_Z1, 1.2, slab, bevel=0.2, seg=2))
    for name, (tw, td, z0, z1) in (('tier2', TIER2), ('tier3', TIER3)):
        parts.append(block(name, tw, td, z0, z1, 1.0, slab, bevel=0.16, seg=2))
        parts.append(block(name + 'band', tw + 0.3, td + 0.3, z1 - 0.75, z1 - 0.2, 1.05, trim, bevel=0.05))
        for sx in (-1, 1):
            for sy in (-1, 1):
                parts.append(L.bevel_box('fin', (0.7, 0.5, z1 - z0 - 0.9),
                                         location=(sx * (tw * 0.5 - 2.2), sy * (td * 0.5 + 0.05), z0 + 0.05),
                                         origin='bottom', bevel_width=0.1, segments=1, material=trim))

    # ------------------------------------------------------------------ niche surrounds (front and back)
    flat = SW * 0.5 - 0.9                      # half width of the shaft's flat front face
    for front in (True, False):
        so = rect(-flat, flat, SHAFT_Z0, SHAFT_Z1)
        si = rect(-NICHE_X, NICHE_X, NICHE_Z0, NICHE_Z1)
        s = ring_frame('surround', so, si, SURR_Y, FACE_Y - 0.1, slab, front=front)
        L.bevel(s, width=0.16, segments=1, angle=50.0)
        L.shade_smooth(s, angle=30.0, weighted=True)
        parts.append(s)
        # brass lip around the niche opening, standing a little proud of the surround
        lo = rect(-(NICHE_X + 0.55), NICHE_X + 0.55, NICHE_Z0 - 0.55, NICHE_Z1 + 0.55)
        lip = ring_frame('lip', lo, si, SURR_Y + 0.18, SURR_Y - 0.2, trim, front=front)
        L.bevel(lip, width=0.07, segments=1, angle=50.0)
        L.shade_smooth(lip, angle=30.0, weighted=True)
        parts.append(lip)
        # brass corner strips running the full height of the shaft
        sy = 1 if front else -1
        for sx in (-1, 1):
            parts.append(L.bevel_box('corner', (0.6, 0.6, SHAFT_Z1 - SHAFT_Z0 + 0.6),
                                     location=(sx * (flat - 0.05), sy * (SURR_Y - 0.05), SHAFT_Z0 - 0.3),
                                     origin='bottom', bevel_width=0.12, segments=1, material=trim))
    # back niche: seven vertical Art Deco flutes rising to brass capitals, and above them a stepped
    # brass chevron pointing at the crown: the back's focal point, echoing the front's brass
    nf = 7
    for k in range(nf):
        x = -NICHE_X + (2 * NICHE_X) * (k + 1) / (nf + 1)
        parts.append(L.bevel_box('flute', (1.1, 0.7, FLUTE_TOP - NICHE_Z0 + 0.1),
                                 location=(x, -FACE_Y - 0.3, NICHE_Z0 - 0.1), origin='bottom',
                                 bevel_width=0.18, segments=1, material=slab))
        parts.append(L.bevel_box('flute_cap', (1.6, 0.82, 0.9), location=(x, -FACE_Y - 0.37, FLUTE_TOP - 0.3),
                                 origin='bottom', bevel_width=0.14, segments=1, material=trim))
    za, hw, slope, t, step = CHEVRON
    for k in range(3):
        a, w = za - k * step, hw - k * 1.6
        e = a - w * slope                                  # z where the outer edge ends
        outline = [(-w, e), (0.0, a), (w, e), (w, e - t), (0.0, a - t), (-w, e - t)]
        rings = [[(x, y, z) for x, z in outline] for y in (-FACE_Y + 0.05, -FACE_Y - 0.5)]
        ch = U.loft('chevron%d' % k, rings, trim, cap_start=True, cap_end=True)
        U.recalc_normals(ch)
        L.bevel(ch, width=0.12, segments=1, angle=30.0)
        L.shade_smooth(ch, angle=20.0, weighted=True)
        parts.append(ch)

    # ------------------------------------------------------------------ sides: proud ribs
    for sx in (-1, 1):
        for y in (-1.65, -0.55, 0.55, 1.65):
            parts.append(L.bevel_box('rib', (0.5, 0.6, SHAFT_Z1 - SHAFT_Z0), location=(sx * (SW * 0.5 + 0.15), y, SHAFT_Z0),
                                     origin='bottom', bevel_width=0.12, segments=1, material=slab))

    body = L.join(parts, 'body')

    def shade(p, n, mat, c):
        if mat != 'slab':
            return '#ffffff'
        col = U.mix('#2a1d17', '#4a3a30', p.z / H)
        if n.z < -0.5:
            col = U.mix(col, '#000000', 0.35)
        # niche reveals and the face itself sit a little in shadow
        if abs(c.x) < NICHE_X + 0.05 and NICHE_Z0 - 0.05 < c.z < NICHE_Z1 + 0.05 and abs(c.y) < SURR_Y - 0.1:
            col = U.mix(col, '#000000', 0.18)
        # the outward faces of the back flutes and the side ribs catch more light, so their rhythm
        # reads against the dark field in era IV's blue hour
        flute = n.y < -0.9 and c.y < -SURR_Y - 0.05 and abs(c.x) < NICHE_X and NICHE_Z0 < c.z < FLUTE_TOP
        rib = abs(n.x) > 0.9 and abs(c.x) > SW * 0.5 + 0.3 and abs(c.y) < 2.0 and SHAFT_Z0 < c.z < SHAFT_Z1
        if flute or rib:
            col = U.mix(col, SLAB_BASE, LIFT)
        return U.ratio(col, SLAB_BASE)
    U.paint(body, shade)

    # ------------------------------------------------------------------ crown: band, lid, neck, glass knob
    cparts = []
    def scaled(profile, k):
        return [(r * k, z) for r, z in profile]

    cparts.append(L.cylinder('under', radius=3.42, depth=0.65, segments=32, location=(0, 0, H - 0.05),
                             material=glow, cap=False))
    band = L.lathe('band', scaled([(3.0, H + 0.55), (3.72, H + 0.57), (3.85, H + 0.72), (3.85, H + 1.5),
                                   (3.62, H + 1.62), (3.3, H + 2.05), (2.75, H + 2.42), (2.42, H + 2.55),
                                   (2.36, H + 2.62), (2.3, H + 3.05), (2.52, H + 3.18), (2.47, H + 3.3),
                                   (2.2, H + 3.3)], 1.03),
                   segments=32, material=trim, smooth=True, angle=30.0, cap=False)
    cparts.append(band)
    cparts.append(L.lathe('shell', scaled([(2.26, H + 3.22), (2.85, H + 3.5), (3.2, H + 4.15), (3.38, H + 5.05),
                                           (3.3, H + 6.05), (3.0, H + 6.95), (2.45, H + 7.75), (1.65, H + 8.32),
                                           (0.8, H + 8.6), (0.0, H + 8.67)], 1.07),
                          segments=32, material=glass, smooth=True, angle=60.0, cap=False))
    cparts.append(L.lathe('button', [(0.0, H + 8.5), (0.8, H + 8.5), (0.84, H + 8.7), (0.52, TOP_Z), (0.0, TOP_Z)],
                          segments=16, material=trim, smooth=True, angle=40.0, cap=False))
    crown = L.join(cparts, 'crown')
    U.paint(crown, lambda p, n, mat, c: '#ffffff')

    # ------------------------------------------------------------------ glowing core
    core = L.lathe('glow_knob', scaled([(r * KNOB_K, z) for r, z in
                                        [(0.0, H + 3.45), (1.2, H + 3.75), (1.95, H + 4.5), (2.15, H + 5.35),
                                         (1.92, H + 6.25), (1.28, H + 7.0), (0.5, H + 7.45), (0.0, H + 7.56)]], 1.07),
                   segments=16, material=glow, smooth=True, angle=60.0, cap=False)
    U.paint(core, lambda p, n, mat, c: '#ffffff')
    L.part(core, 'glow_knob', pivot=(0, 0, CORE_Z))

    # ------------------------------------------------------------------ sockets
    L.socket('socket_face_tl', (CELL_X, FACE_Y, CELL_Z1), direction=(0, 1, 0))
    L.socket('socket_face_br', (-CELL_X, FACE_Y, CELL_Z0), direction=(0, 1, 0))
    L.socket('socket_threads', (0, 0, CORE_Z), direction=(0, 1, 0))
    L.socket('socket_crest', (0, 0, TOP_Z), direction=(0, 1, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('percolator_slab'), budget='hero')
