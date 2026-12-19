"""family_cfam: language family landmark for C, C++ and Makefile, a grooved monolith
("C as bedrock").

Kind: prop (ASSETS.md section 6: 500-1,200 tris; export budget 'prop'). Units: meters.
Instanced in the game (max 8), shading 'lambert'. Size 5.60 x 12.00 x 3.60 m (w x h x d)
with its plinth; the slab itself is 4 x 2 m at the plinth and 12 m tall overall.
Origin: base centre on the ground (lowest point at z = 0; glTF y = 0).
Front: glTF -Z (Blender +Y): the grooved face (the back face is grooved the same way).

Shape: a two-step plinth, one closed slab 4 x 2 m that tapers 7 % toward the top, with six
deep grooves (0.7 m tall, 0.5 m deep) recessed into its front and back faces between solid
side walls, so its silhouette stays a clean monolith; a light strip (0.38 m tall) glows at the
back of each groove; a separate cap stone 1.5 m tall that overhangs the slab top by 0.15 m all
round (a shadow line under it) and has a 0.4 m 45-degree chamfer up to a broad flat top.
Chamfers: 0.1 m on the slab (both edges of the 0.32 m side walls and the 0.7 m grooves),
0.12 m on the cap stone and the plinths; every block's foot is sunk past its chamfer into the
block below, so the steps meet crisply.

Nodes:
  body          static: plinth, grooved slab and cap stone, one mesh with 2 materials, so Three.js
                r128 loads it as a Group (body_1 = `body`, body_2 = `dark`: the groove floors
                and walls); 1,008 tris.
  glow          ANIMATED (pulse): the six light strips, one mesh, one material (`glow`), 72 tris,
                so it arrives as a Mesh. Origin = the centre of the groove stack, glTF (0, 6.10, 0).
                Pulse glow.material.emissiveIntensity slowly (the file stores white x 0.5 in
                emissiveFactor, so emissiveIntensity starts at 1.0: e.g. 1.0 + 0.4 sin(1.2 t));
                read the start value from the loaded material.
  socket_crest  glTF (0, 12.00, 0): the centre of the cap stone's flat top, a level seat
                3.02 x 1.14 m (wider than crest_rack's 0.96 x 1.06 m and crest_lambda's
                1.56 x 0.84 m footprints). Identity rotation: local -Z front, +Y up. Top-level.
  socket_ring   glTF (1.98, 6.10, 0): 5 cm off the +X side wall at the middle of the groove
                stack; local -Z points +X (glTF), the road side when the landmark stands on the
                player's right. The slab is symmetric, so for a landmark on the left use
                (-1.98, 6.10, 0). Top-level. Do not mirror the mesh.
Materials (3):
  body  #ffffff, metallic 0, roughness 0.65, vertex colours: plinth, slab, cap stone. Tinted by
        the game (language colour, or glass on mirror forks).
  glow  #ffffff, emissive #ffffff at k 0.5 (emissiveFactor 0.5, no strength extension),
        roughness 0.65, vertex colours: the light strips. Tinted like `body` (accent lights);
        note that r128's instanceColor multiplies only the diffuse, so the white emission stays
        white unless WORLD tints the emissive itself.
  dark  #2b2826, roughness 0.8: the groove recesses. Not tinted.
Vertex colours (COLOR_0 on every primitive): `body` gets the two-stop vertical gradient,
#b8b8b8 at z = 0 to #ffffff at the top (12 m); `dark` and `glow` are painted constant #ffffff,
so they render at their authored colours (the M4 convention).
Mirror forks (distcc): only `body` goes glass; WORLD decides whether `dark` and `glow` go glass
too, or the dark groove floors and the strips show inside the glass slab.
Triangles: 1,080 (body 1,008, glow 72). Draw calls: 3 (body x 2 materials, glow).

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/family_cfam.py -- [out.gltf]
"""
import os
import sys

import bmesh

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m3_util as U  # noqa: E402

W, D = 4.0, 2.0          # monolith width (x) and depth (y)
TOP = 12.0               # overall height
PLINTH = 0.6             # plinth height
CROWN = 1.5              # height of the cap stone with the bevelled top
CHAMFER = 0.4            # the bevelled top (45 degrees), leaving a broad flat seat for the crest
OVERHANG = 0.15          # the cap stone overhangs the slab top all round (a shadow line)
BEVEL = 0.1              # chamfer on the slab (fits both edges of the 0.32 m side walls)
BEVEL_BIG = 0.12         # chamfer on the cap stone and the plinths
SIDE = 0.32              # solid side walls left and right of the slots
SLOT_H = 0.7             # groove height
SLOT_D = 0.5             # groove depth, front and back
N_SLOTS = 6
SLOT_LO, SLOT_HI = 2.3, TOP - CROWN - 0.6    # first groove bottom, last groove top
TAPER = 0.07             # the slab narrows by 7 % from the plinth to the top
STRIP_H = 0.38           # light strip height (inside the 0.7 m grooves)


def taper(z):
    """Horizontal scale of the slab at height z."""
    return 1.0 - TAPER * (z - PLINTH) / (TOP - PLINTH)


def slot_ranges():
    pitch = (SLOT_HI - SLOT_LO - SLOT_H) / (N_SLOTS - 1)
    return [(SLOT_LO + k * pitch, SLOT_LO + k * pitch + SLOT_H) for k in range(N_SLOTS)]


def slotted_slab(name, body_mat, dark_mat, z0, z1, slots):
    """One closed box W x D from z0 to z1 with the grooves recessed SLOT_D into its front and
    back faces (between solid side walls), so the silhouette stays a clean monolith."""
    bm = bmesh.new()
    hx, hy = W * 0.5, D * 0.5
    xs = [-hx, -hx + SIDE, hx - SIDE, hx]
    zs = [z0] + [z for lo, hi in slots for z in (lo, hi)] + [z1]
    front = [[bm.verts.new((x, hy, z)) for x in xs] for z in zs]
    back = [[bm.verts.new((x, -hy, z)) for x in xs] for z in zs]
    cells = []
    for grid in (front, back):
        for r in range(len(zs) - 1):
            for c in range(3):
                f = bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
                if c == 1 and r % 2 == 1:          # odd rows between the breakpoints are grooves
                    cells.append((f, 1.0 if grid is front else -1.0))
    for c in (0, 3):                                 # side walls (n-gons, no T-junctions)
        bm.faces.new([row[c] for row in front] + [row[c] for row in reversed(back)])
    bm.faces.new(front[0] + list(reversed(back[0])))     # bottom
    bm.faces.new(front[-1] + list(reversed(back[-1])))   # top
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f, side in cells:                            # push each groove cell in
        out = bmesh.ops.extrude_discrete_faces(bm, faces=[f])
        for nf in out['faces']:
            for v in nf.verts:
                v.co.y -= side * SLOT_D
    bmesh.ops.delete(bm, geom=[f for f, _ in cells if f.is_valid], context='FACES_ONLY')
    for v in bm.verts:
        k = taper(v.co.z)
        v.co.x *= k
        v.co.y *= k
    obj = L._bm_object(name, bm, body_mat)
    in_slot = lambda z: any(lo - 1e-4 <= z <= hi + 1e-4 for lo, hi in slots)  # noqa: E731
    L.assign_faces(obj, dark_mat, lambda c, n: abs(c.y) < hy * taper(c.z) - 1e-3
                   and abs(c.x) <= (hx - SIDE) * taper(c.z) + 1e-3 and in_slot(c.z))
    L.bevel(obj, width=BEVEL, segments=1, angle=30.0)
    L.shade_smooth(obj, angle=30.0, weighted=True)
    return obj


def crown(name, z0, z1, mat):
    """Cap stone: straight sides overhanging the slab top by OVERHANG all round, then a 45 degree
    chamfer to a flat top."""
    bm = bmesh.new()
    k = taper(z0)
    hx, hy, c = W * 0.5 * k + OVERHANG, D * 0.5 * k + OVERHANG, CHAMFER
    zm = z1 - c
    rect = lambda x, y, z: [bm.verts.new((sx * x, sy * y, z))  # noqa: E731
                            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    lo, mid, hi = rect(hx, hy, z0), rect(hx, hy, zm), rect(hx - c, hy - c, z1)
    bm.faces.new(list(reversed(lo)))
    bm.faces.new(hi)
    for a, b in ((lo, mid), (mid, hi)):
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = L._bm_object(name, bm, mat)
    L.bevel(obj, width=BEVEL_BIG, segments=1, angle=20.0)
    L.shade_smooth(obj, angle=20.0, weighted=True)
    return obj


def build():
    L.reset_scene(seed=2)
    mats = U.materials(glow=True, dark=True)
    body_mat, glow_mat, dark_mat = mats['body'], mats['glow'], mats['dark']
    slots = slot_ranges()

    # each block's foot sinks past its chamfer into the block below, so the steps meet crisply
    plinth = L.bevel_box('plinth', (W + 1.6, D + 1.6, 0.34), location=(0, 0, 0), bevel_width=BEVEL_BIG,
                         segments=1, material=body_mat, origin='bottom')
    plinth2 = L.bevel_box('plinth2', (W + 0.7, D + 0.7, PLINTH - 0.21), location=(0, 0, 0.21),
                          bevel_width=BEVEL_BIG, segments=1, material=body_mat, origin='bottom')
    slab = slotted_slab('slab', body_mat, dark_mat, PLINTH - 0.12, TOP - CROWN + 0.12, slots)
    cap = crown('crown', TOP - CROWN, TOP, body_mat)
    body = L.join([plinth, plinth2, slab, cap], 'body')

    # light strips: one bar per groove, through the slab, showing on the front and back floors
    strips = []
    for k, (lo, hi) in enumerate(slots):
        zm = 0.5 * (lo + hi)
        t = taper(zm)
        strips.append(L.bevel_box('strip%d' % k, ((W - 2 * SIDE) * t - 0.3, (D - 2 * SLOT_D) * t + 0.12, STRIP_H),
                                  location=(0, 0, zm), bevel_width=0.0, material=glow_mat))
        L.shade_flat(strips[-1])
    glow = L.join(strips, 'glow')

    _, z1 = U.world_z_range([body, glow])
    U.paint_family([body, glow], 0.0, z1)

    zc = 0.5 * (slots[0][0] + slots[-1][1])
    L.part(glow, 'glow', pivot=(0.0, 0.0, zc))
    L.socket('socket_crest', (0.0, 0.0, TOP), direction=(0, 1, 0))
    L.socket('socket_ring', (W * 0.5 * taper(zc) + 0.05, 0.0, zc), direction=(1, 0, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('family_cfam'), budget='prop')
