"""family_rust: Rust language family landmark, a chunky 12-tooth gear turning on a low plinth.

Kind: prop (family landmark, budget 500-1,200 tris). Units: meters. Origin: base centre
on the ground (the islet top). Front: glTF -Z (Blender +Y): the gear's face with its cast
hub boss faces the approaching player. No letter or mark in the hub.

Size: gear 9 m across the teeth, 1.6 m thick (hub boss 2.4 m), standing on edge with its
bottom teeth in a dark slot pit in a two-tier plinth (sole 7.8 x 4.5 m); overall 9.7 m
tall, 9 m wide, 4.5 m deep.

Nodes (Three.js names; all are root-level siblings, so a node's rest matrix is its own):
  body          static: the two-tier plinth with its slot pit, the rounded axle post behind
                the gear (seen through the spoke windows, so it reads as a dark recess) and
                the axle stub. Materials `body` and `dark`, so it arrives as a Group of 2
                meshes (body_1, body_2).
  gear          ANIMATED: the gear (12 teeth with rounded shoulders, 4 open spokes, hub boss
                with a domed centre), one material (`body`), so it arrives as a Mesh. Origin =
                hub centre (0, 5.2, 0); rotate about local Z at 12 deg/s
                (gear.rotation.z += 0.2094 * dt). Teeth sweep a 4.5 m radius, down to y 0.70:
                0.55 m into the 0.63 m deep slot pit, 0.08 m above the pit floor (top y 0.62),
                and clear of the pit's end walls.
  glow          static lit seam between the two plinth tiers (a slab set back under the upper
                tier, so a 0.16 m band of light shows all the way round), one material
                (`glow`); origin = its centre (0, 0.48, 0.05). Pulse emissiveIntensity.
  socket_crest  above the top tooth's sweep, (0, 10.0, 0); local -Z = front, +Y up.
  socket_ring   the landmark's +X side at hub height, (4.85, 5.2, 0), local -Z pointing +X.
                +X faces the road when the landmark stands on the road's right; for a
                landmark on the road's left use (-x, y, z) and point -X (do not mirror
                instances with a negative scale: InstancedMesh culling).
Materials (3):
  body  #ffffff, rough 0.65, vertex colours (tint `language` or `glass` multiplies them):
        plinth = vertical gradient #b8b8b8 (y 0) to #ffffff (y 9.7, the gear top);
        gear = the same stops laid out by depth along the axle (back face #e2e2e2, front
        face #f8f8f8, hub dome #ffffff): linear, so the big faces interpolate it cleanly, and
        unchanged as the gear spins (a vertical gradient would turn upside down).
  dark  #2b2826, rough 0.8: the slot pit (walls and floor), the axle post and the axle stub
        (they stay opaque under the glass variant of mirror forks).
  glow  #ffffff, emissive #ffffff k 0.5 (accent light, tinted like the body).
Triangles: 1,126 (gear 866, body 248, glow 12). Draw calls: 4 (body x2, gear, glow).
Note for WORLD: the gear spins, so a non-uniform y-stretch (0.8 + 0.06 log2(1 + c)) turns it
into an ellipse whose teeth change shape as they go round; scale this family uniformly.

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/family_rust.py -- [out.gltf]
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import lib as L  # noqa: E402
import _m4_util as U  # noqa: E402

ZC = 5.2          # hub height: the teeth sweep down to y 0.70, above the pit floor (0.62)
R_TIP = 4.5       # 9 m across the teeth
R_ROOT = 3.7      # tooth root radius
R_RIM = 2.8       # inner edge of the rim (outer edge of the spoke windows)
R_WIN = 1.72      # inner edge of the spoke windows
SPOKE = 1.25      # spoke width
HALF = 0.8        # half thickness: 1.6 m
TEETH = 12
TOP = ZC + R_TIP  # gradient 1.0
SOLE_H = 0.4      # lower plinth tier
SEAM = 0.16       # lit seam between the tiers
PLINTH_H = 1.25   # top of the upper tier
PIT = (2.5, 0.95)  # half sizes of the slot pit (x, y)


def gear_outline():
    """Counter-clockwise outline in the XZ plane: 12 teeth with rounded shoulders and a
    flat top, one tooth pointing straight up at rest."""
    pts = []
    for k in range(TEETH):
        c = 90.0 + 360.0 / TEETH * k
        for r, da in ((R_ROOT, -9.6), (R_TIP - 0.24, -7.0), (R_TIP, -3.4), (R_TIP, 3.4),
                      (R_TIP - 0.24, 7.0), (R_ROOT, 9.6)):
            a = math.radians(c + da)
            pts.append((r * math.cos(a), ZC + r * math.sin(a)))
    return pts


def windows():
    """Four spoke windows: annular sectors between straight spoke edges, corners cut."""
    h = SPOKE * 0.5
    out = []
    for psi in (0.0, 90.0, 180.0, 270.0):
        s1, s2 = math.radians(psi - 45.0), math.radians(psi + 45.0)

        def edge(s, r, side):   # point on a spoke edge line at radius r
            a = s + side * math.asin(h / r)
            return (r * math.cos(a), ZC + r * math.sin(a))

        def arc(r, a):
            return (r * math.cos(a), ZC + r * math.sin(a))
        cut = 0.26
        o1 = s1 + math.asin(h / R_RIM)
        o2 = s2 - math.asin(h / R_RIM)
        i1 = s1 + math.asin(h / R_WIN)
        i2 = s2 - math.asin(h / R_WIN)
        da_o = cut / R_RIM
        da_i = cut / R_WIN
        loop = [edge(s1, R_WIN + cut, 1), edge(s1, R_RIM - cut, 1),
                arc(R_RIM, o1 + da_o)]
        for t in (1.0 / 3.0, 2.0 / 3.0):
            loop.append(arc(R_RIM, o1 + (o2 - o1) * t))
        loop += [arc(R_RIM, o2 - da_o), edge(s2, R_RIM - cut, -1), edge(s2, R_WIN + cut, -1),
                 arc(R_WIN, i2 - da_i), arc(R_WIN, i1 + da_i)]
        out.append(loop)
    return out


def gear_part(body_m):
    disc = U.extrude_xz('gear_disc', gear_outline(), windows(), y0=-HALF, y1=HALF,
                        chamfer=0.16, chamfer_back=0.16, hole_chamfer=0.0, material=body_m)
    L.shade_smooth(disc, angle=33.0)
    hub = L.lathe('hub', [(1.42, -1.05), (1.42, 0.9), (1.24, 1.08), (0.74, 1.08), (0.52, 1.3),
                          (0.0, 1.36)], segments=12, phase=15.0, material=body_m, smooth=True,
                  angle=33.0)
    hub.location = (0.0, 0.0, ZC)
    hub.rotation_euler = (math.radians(-90.0), 0.0, 0.0)
    gear = L.join([disc, hub], 'gear')

    # the two stops run with depth along the axle (front face light, back face darker):
    # linear in position, so the big tessellated faces interpolate it exactly, and the
    # same whatever the gear's angle
    y_back, y_front = -1.05, 1.36

    def colour(w, n, co, mname):
        return U.grad(0.55 + 0.45 * (w.y - y_back) / (y_front - y_back))
    U.paint(gear, colour)
    return L.part(gear, 'gear', pivot=(0.0, 0.0, ZC))


def body_part(body_m, dark_m):
    """Two-tier plinth (a wide sole, then the block with the slot pit), the rounded axle
    post behind the gear and the axle stub (both dark: a recess behind the spoke windows)."""
    sole = L.bevel_box('sole', (7.8, 4.5, SOLE_H), location=(0, -0.05, 0), bevel_width=0.12,
                       segments=1, material=body_m, origin='bottom')
    px, py0, py1, cc = 3.45, -2.05, 1.95, 0.35
    outline = [(-px + cc, py0), (px - cc, py0), (px, py0 + cc), (px, py1 - cc), (px - cc, py1),
               (-px + cc, py1), (-px, py1 - cc), (-px, py0 + cc)]
    pit = [(-PIT[0], -PIT[1]), (PIT[0], -PIT[1]), (PIT[0], PIT[1]), (-PIT[0], PIT[1])]
    z0 = SOLE_H + SEAM
    block = U.extrude_xy('block', outline, [pit], z0=z0, z1=PLINTH_H, chamfer=0.16,
                         chamfer_back=0.06, hole_chamfer=0.1, material=body_m)
    L.shade_smooth(block, angle=33.0)
    L.assign_faces(block, dark_m, lambda c, n: abs(c.x) < PIT[0] + 0.01 and abs(c.y) < PIT[1] + 0.01
                   and abs(n.z) < 0.5)
    floor = L.bevel_box('pit_floor', (2 * PIT[0], 2 * PIT[1], 0.1), location=(0, 0, z0 - 0.04),
                        bevel_width=0.0, material=dark_m, origin='bottom')
    # rounded axle post behind the gear (a tombstone outline), and the axle stub
    post_out = [(-0.95, PLINTH_H - 0.05), (0.95, PLINTH_H - 0.05), (0.66, ZC)]
    for i in range(1, 6):
        a = math.radians(180.0 * i / 6)
        post_out.append((0.66 * math.cos(a), ZC + 0.66 * math.sin(a)))
    post_out.append((-0.66, ZC))
    post = U.extrude_xz('post', post_out, y0=-1.95, y1=-1.22, chamfer=0.12, material=dark_m)
    L.shade_smooth(post, angle=33.0)
    stub = L.cylinder('stub', radius=0.42, depth=0.34, segments=8, location=(0, -1.1, ZC),
                      rotation=(90, 0, 0), material=dark_m, origin='center', smooth=True)
    body = L.join([sole, block, floor, post, stub], 'body')
    U.paint(body, lambda w, n, co, m: U.grad(w.z / TOP) if m == 'body' else '#ffffff')
    return body


def glow_part(glow_m):
    """The lit seam between the plinth tiers: a slab set back under the upper tier, so
    only its edge band shows, all the way round."""
    seam = L.bevel_box('glow', (6.75, 3.85, SEAM + 0.04), location=(0, -0.05, SOLE_H - 0.02),
                       bevel_width=0.0, material=glow_m, origin='bottom')
    U.paint(seam, lambda w, n, co, m: '#ffffff')
    return L.part(seam, 'glow', pivot=(0.0, -0.05, SOLE_H + SEAM * 0.5))


def build():
    L.reset_scene(seed=25)
    body_m = L.pbr_material('body', '#ffffff', roughness=0.65, vertex_colors=True)
    dark_m = L.pbr_material('dark', '#2b2826', roughness=0.8)
    glow_m = L.pbr_material('glow', '#ffffff', roughness=0.5, emissive='#ffffff', emissive_strength=0.5)

    body_part(body_m, dark_m)
    gear_part(body_m)
    glow_part(glow_m)
    L.socket('socket_crest', (0.0, 0.0, ZC + R_TIP + 0.3))
    L.socket('socket_ring', (R_TIP + 0.35, 0.0, ZC), direction=(1, 0, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('family_rust'), budget='prop')
