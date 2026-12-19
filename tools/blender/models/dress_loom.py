"""dress_loom: The Loom dressing, a warp post with a bobbin and a glowing thread to the sky (batch M8).

A square walnut warp post (2 m wide) on a stepped plinth with a pyramid cap. A bobbin sits on
it between two thick flanges, on a square seat block. Its copper winding is a straight,
slightly bulged drum with two dark diagonal crossover stripes, like loom_spool's, so the pair
reads as one family. One glowing copper thread leaves the winding under the top flange, runs
out past the flange rim to x = +1.8 and rises straight up past a guide peg to the sky (the
top of the model, y = 40). Over its top 8 m it tapers to 30 %, so its end, always seen from
above, reads as thread vanishing upward. Seen 200 to 600 m out, alongside the 0.5-scale
loom_spool.

Kind: prop (ASSETS.md 9 range 300-600 tris). Units: meters.
Origin: base centre on the ground: the plinth bottom is y = 0, nothing below it.
Front: glTF -Z (Blender +Y); the thread rises on the asset's right side (+X), so it shows
from the front and from the right. Any yaw works.
Size: 3.86 m (X: -1.8 to +2.06, the thread side) x 40 m tall (Y) x 3.6 m (Z), inside the
4 x 4 x 40 m of ASSETS.md.
Landmarks for the WORLD owner (glTF axes, metres):
  - plinth steps 3.6 and 2.7 m wide, 0 to 2;
  - square post 2.0 m wide, 2 to 10.4, and 19.8 to 22.4 above the bobbin;
  - seat block 2.4 m wide, 10.2 to 10.8;
  - pyramid cap to 24;
  - bobbin 10.8 to 20: flanges radius 1.45 and 0.75 thick, winding radius 1.25;
  - the thread: radius 0.3; leaves the winding at (1.05, 18.7, 0), runs out under the top
    flange to x = 1.8 by y = 19.1, then rises at x = +1.8, z = 0 to y = 40, tapering from
    y = 32 to radius 0.09 at the top;
  - guide peg at y = 21.4, out to x = 1.7.

Nodes (required: body, glow_thread):
  body         the post, plinth, flanges, peg and the wound barrel. Static, two materials
               (wood + thread), so it arrives as a Group of two meshes.
  glow_thread  the glowing thread line. One material (glow), so it arrives as a Mesh.
               Origin = the thread's foot where it leaves the winding, glTF (1.05, 18.7, 0).
               Static. Pulse glow_thread.material.emissiveIntensity (it starts at 1: k is
               folded into the emissive colour). Read the start value from the loaded
               material. A scale pulse grows it from its foot, so it stays on the winding.
No sockets.

Materials (3), not tinted (ASSETS.md 11: tint none):
  wood    #6b4a35, metal 0, rough 0.85 (plinth, post, seat, cap, flanges, peg). Vertex
          colours: a soft two-stop vertical gradient, #c4c4c4 at y = 0 to #ffffff at the
          cap top (y = 24), multiplied with the colour. Flat shaded.
  thread  #c98d62, metal 0, rough 0.6 (the wound barrel), smooth shaded. Vertex colours:
          #b0a69e at the winding's foot to #ffffff at its top; alternate wound layers a
          shade darker; two dark crossover stripes (#6e5a4c at 72 %) painted on the face
          columns, which twist 115 degrees from foot to top.
  glow    #dea584, emissive #c47a45 at k 0.8 (the GAME_DESIGN era III thread values and
          loom_spool's glow), metal 0, rough 0.5, no vertex colours. The exporter folds k
          into the factor, so it arrives as emissive #b16e3e with emissiveIntensity 1.
All Lambert in the game.
Draw calls: 3 (instanced: 3 InstancedMeshes for up to 40).
Triangles: 590 (wood 414, thread 120, glow 56).
Fallback: a cylinder post and line.

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/dress_loom.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib as L  # noqa: E402
import _m8_util as U  # noqa: E402

HEIGHT = 40.0
POST_W = 2.0             # the square post
POST_TOP = 22.4          # top of the square post (the cap sits on it)
CAP_TOP = 24.0
BOB_LO, BOB_HI = 10.8, 20.0
FLANGE_R = 1.45          # bobbin flange radius
FLANGE_T = 0.75          # flange thickness
BARREL_R = 1.25          # wound thread radius at its fattest
THREAD_X = 1.8           # the glowing thread rises at x = +1.8, clear of the flange rim
THREAD_R = 0.3
THREAD_FOOT = (1.05, 0.0, 18.7)      # where the thread leaves the winding (inside its surface)
TAPER_FROM = 32.0        # the thread tapers from here to 30 % at the top
GRAD_LO = '#c4c4c4'      # soft gradient for the untinted materials
SEG = 10                 # barrel and flange segments around
TWIST = 115.0            # the winding's columns turn this much from foot to top (degrees)
STRIPES = (0, 5)         # face columns painted as dark crossover stripes


def paint_faces(obj, fn):
    """Vertex colours per face corner: fn(face_index, position) -> colour, so a whole face
    can take one colour (crisp painted stripes on a smooth-shaded drum)."""
    me = obj.data
    attr = L.paint_vertex_colors(obj, '#ffffff')
    for poly in me.polygons:
        for li in poly.loop_indices:
            attr.data[li].color = L.lin(fn(poly.index, me.vertices[me.loops[li].vertex_index].co.copy()))


def build():
    L.reset_scene(seed=41)
    wood = L.pbr_material('wood', '#6b4a35', metallic=0.0, roughness=0.85, vertex_colors=True)
    thread = L.pbr_material('thread', '#c98d62', metallic=0.0, roughness=0.6, vertex_colors=True)
    glow = L.pbr_material('glow', '#dea584', metallic=0.0, roughness=0.5,
                          emissive='#c47a45', emissive_strength=0.8)

    # --- plinth: two chamfered square steps
    step1 = L.bevel_box('step1', (3.6, 3.6, 1.2), location=(0, 0, 0), bevel_width=0.24, segments=1,
                        material=wood, origin='bottom')
    step2 = L.bevel_box('step2', (2.7, 2.7, 0.8), location=(0, 0, 1.2), bevel_width=0.18, segments=1,
                        material=wood, origin='bottom')
    # --- the square post, in two lengths (its corners would cut through the winding):
    #     below the bobbin on a square seat block, and above it up to the pyramid cap
    seat_z = BOB_LO - 0.6
    post_lo = L.bevel_box('post_lo', (POST_W, POST_W, seat_z + 0.2 - 2.0), location=(0, 0, 2.0),
                          bevel_width=0.16, segments=1, material=wood, origin='bottom')
    seat = L.bevel_box('seat', (2.4, 2.4, 0.6), location=(0, 0, seat_z), bevel_width=0.25, segments=1,
                       material=wood, origin='bottom')
    post_hi = L.bevel_box('post_hi', (POST_W, POST_W, POST_TOP - (BOB_HI - 0.2)), location=(0, 0, BOB_HI - 0.2),
                          bevel_width=0.16, segments=1, material=wood, origin='bottom')
    cap = L.lathe('cap', [(1.6, POST_TOP - 0.05), (1.6, POST_TOP + 0.4), (0.0, CAP_TOP)],
                  segments=4, phase=45.0, material=wood, smooth=False)

    # --- the bobbin: two thick chamfered flanges (wood) around the wound barrel (thread)
    def flange(name, z0, up):
        s = 1.0 if up else -1.0
        prof = [(0.0, z0), (FLANGE_R - 0.2, z0), (FLANGE_R, z0 + s * 0.2), (FLANGE_R, z0 + s * 0.55),
                (FLANGE_R - 0.25, z0 + s * FLANGE_T), (0.0, z0 + s * FLANGE_T)]
        if not up:
            prof = list(reversed(prof))
        return L.lathe(name, prof, segments=SEG, phase=18.0, material=wood, smooth=False)
    f_lo = flange('flange_lo', BOB_LO, True)
    f_hi = flange('flange_hi', BOB_HI, False)
    # guide peg near the post top, sticking out to the right to the rising thread
    peg = L.cylinder('peg', radius=0.28, depth=THREAD_X - 0.1 - (POST_W * 0.5 - 0.3), segments=6,
                     location=(POST_W * 0.5 - 0.3, 0.0, POST_TOP - 1.0), rotation=(0.0, 90.0, 0.0),
                     material=wood, origin='bottom', smooth=False)
    woods = [step1, step2, post_lo, seat, post_hi, cap, f_lo, f_hi, peg]
    for o in woods:
        if o in (cap, f_lo, f_hi, peg):
            L.shade_flat(o)
        L.paint_vertex_colors(o, U.vgrad(0.0, CAP_TOP, lo=GRAD_LO))

    # --- the wound thread: a straight, slightly bulged drum between the flanges (as on
    #     loom_spool) whose columns twist TWIST degrees from foot to top, with two dark
    #     crossover stripes painted along the twisted face columns and the wound layers
    #     painted a shade apart
    b0, b1 = BOB_LO + FLANGE_T, BOB_HI - FLANGE_T
    h = b1 - b0
    prof = [(0.95, b0 - 0.02), (BARREL_R - 0.12, b0 + 0.2), (BARREL_R - 0.03, b0 + 0.75),
            (BARREL_R, b0 + 0.5 * h), (BARREL_R - 0.03, b1 - 0.75), (BARREL_R - 0.12, b1 - 0.2),
            (0.95, b1 + 0.02)]
    rings = []
    for r, z in prof:
        ph = 18.0 + TWIST * (z - b0) / h
        rings.append([(r * math.cos(math.radians(ph + 360.0 * j / SEG)),
                       r * math.sin(math.radians(ph + 360.0 * j / SEG)), z) for j in range(SEG)])
    barrel = U.loft('barrel', rings, thread, cap_bottom=False, cap_top=False, tri_quads=False)
    L.shade_smooth(barrel, angle=52.0)

    def barrel_colour(face, pos):
        band, col = divmod(face, SEG)
        row = U.mix('#b0a69e', '#ffffff', (pos.z - b0) / h)      # darker at the foot
        if band % 2:                                             # wound layers
            row = U.mix(row, '#a8988c', 0.3)
        return U.mix(row, '#6e5a4c', 0.72) if col in STRIPES else row
    paint_faces(barrel, barrel_colour)
    body = L.join(woods + [barrel], 'body')

    # --- the glowing thread: leaves the winding under the top flange, runs out to x = 1.8
    #     below the flange rim, then rises straight up past the peg tip to the sky, tapering
    #     over its top 8 m to 30 % so its end reads as thread vanishing upward
    pts = [THREAD_FOOT, (1.6, 0.0, 18.85), (THREAD_X, 0.0, 19.1), (THREAD_X, 0.0, TAPER_FROM),
           (THREAD_X, 0.0, HEIGHT)]
    line = L.curve_to_mesh('glow_thread', pts, radius=THREAD_R, radii=[1.0, 1.0, 1.0, 1.0, 0.3],
                           kind='POLY', bevel_resolution=1, material=glow, caps=True)
    L.part(line, 'glow_thread', pivot=THREAD_FOOT)

    L.triangulate()
    L.apply_all_transforms()
    U.check_tris(300, 600)
    # the bounding box must stay inside 4 m across
    st = L.stats()
    if max(st['bounds']['size'][0], st['bounds']['size'][2]) > 4.0 + 1e-6:
        raise RuntimeError('wider than 4 m: %s' % st['bounds'])
    return body


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('dress_loom'), budget='prop')
