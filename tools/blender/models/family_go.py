"""family_go: Go language family landmark, a thick ring portal turning in a yoke cradle.

Kind: prop (family landmark, budget 500-1,200 tris). Units: meters. Origin: base centre
on the ground (the islet top). Front: glTF -Z (Blender +Y): the ring's collared face and
the front cheek of the cradle face the approaching player.

Size: ring outer diameter 10 m, 2.3 m deep with its front collar, in a 9.2 m wide cradle
on two chamfered foot blocks (1.4 x 4.4 x 0.5 m); overall 10.6 m tall and 10 m wide
(11.1 m across the pods' sweep, which tops out at 11.15 m), 4.4 m deep.

Nodes (Three.js names):
  body          static, root level: the yoke cradle (front and back cheek plates with sloped
                shoulders and a concave top that cups the ring, two chamfered foot blocks at
                x +-4.1). Material `body`.
  ring          ANIMATED, root level: the 10 m ring (raised collar round the bore on the front
                face) with its 4 relay pods on the rim at the diagonals (hex housings 1.9 m
                wide, 0.4 m proud of the rim, 0.55 m with the lens), and a darker relay
                panel painted on the front face and collar under each pod (two of the 32
                segments, x0.6), so the turn reads from the front. One material (`body`), so
                it arrives as a Mesh. Origin = ring centre (0, 5.6, 0); rotate about local Z
                at 15 deg/s (ring.rotation.z += 0.2618 * dt, or setNodeAt(i, 'ring', Rz)).
                The pods sweep a 5.55 m radius: down to y 0.05 between the cheeks (0.65 m
                clear of the foot blocks) and up to y 11.15; their depth is +-0.82 m, the
                cheeks start at +-1.12 m.
  glow          CHILD of `ring` (same pivot, identity local transform), so it turns with the
                ring: pose only `ring` (assets.js composes the parent chain for instanced
                sets; do not give `glow` its own Rz, or it turns twice as fast). The lit
                sleeve lining the bore (the "channel") plus, on each pod, a domed hex lens
                (0.8 m across) on its top and a lit window (0.7 x 0.3 m) on its front slope,
                the pod face that looks at the approaching player: four relay lights that
                orbit with the ring. One material (`glow`), so it arrives as a Mesh; origin
                = ring centre. Pulse the material (emissiveIntensity or the instance
                colour), not the scale (the lenses would slide along the pods).
  socket_crest  root level, above the pods' sweep, (0, 11.25, 0); local -Z = front, +Y up.
  socket_ring   root level, the landmark's +X side at ring-centre height, (5.75, 5.6, 0),
                local -Z pointing +X. +X faces the road when the landmark stands on the
                road's right; for a landmark on the road's left use (-x, y, z) and point -X
                (do not mirror instances with a negative scale: InstancedMesh culling).
Materials (2 of the allowed 3; no `dark`):
  body  #ffffff, rough 0.65, vertex colours (tint `language` or `glass` multiplies them):
        cradle = vertical gradient #b8b8b8 (y 0) to #ffffff (y 10.6, the ring top);
        ring   = the same two stops laid out radially (bore #cdcdcd to pod tops #fcfcfc),
                 so its shading does not turn upside down as it spins; relay panels x0.6
                 (linear) on top of that.
  glow  #ffffff, emissive #ffffff k 0.5 (accent light, tinted like the body).
Triangles: 1,184 (ring 768, body 272, glow 144). Draw calls: 3 (body, ring, glow).
Notes for WORLD: the only Go repo, websocket, is a mirror fork, so this landmark is shown
in the shared glass material, which ignores vertex colours: there the relay panels do not
show and the four opaque relay lights (lens and window per pod, with the bore sleeve)
carry the turn. The ring spins, so a non-uniform y-stretch would make it an ellipse whose
pods change shape as they go round; scale this family uniformly.

Run: blender -b --factory-startup --python-exit-code 1 \
       --python tools/blender/models/family_go.py -- [out.gltf]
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
from mathutils import Vector  # noqa: E402

ZC = 5.6          # ring centre height
R_O = 5.0         # ring outer radius (10 m diameter)
R_I = 3.3         # bore radius
HALF = 1.0        # half depth of the ring face (the collar adds 0.3 m in front)
SEG = 32          # segments around the ring (11.25 deg): the pod angles fall on segment boundaries
POD_R = 5.55      # pods (lens tips) reach this radius: the sweep bottoms at y 0.05
POD_A = (45.0, 135.0, 225.0, 315.0)   # pod angles round the ring (0 = +X, 90 = up)
POD_0 = R_O - 0.3  # pod foot radius: buried under the rim and its chamfers
PANEL = 0.6       # relay panels under the pods: linear shade of the ring's front face
TOP = ZC + R_O    # top of the ring: gradient 1.0


def pod_angle_of(c):
    """Angle (deg, 0..360) of a point round the ring axis (0 = +X, 90 = up)."""
    return math.degrees(math.atan2(c.z - ZC, c.x)) % 360.0


def ring_colour(w, n, co, mname):
    """The two gradient stops laid out radially (bore darkest, pod tips lightest)."""
    t = (math.hypot(w.x, w.z - ZC) - R_I) / (POD_R - R_I)
    return U.grad(0.3 + 0.7 * max(0.0, min(1.0, t)))


def pod_place(obj, th):
    """Stand a lathe (local +Z = its axis) on the rim at angle th (deg), axis pointing out."""
    a = math.radians(th)
    obj.location = (POD_0 * math.cos(a), 0.0, ZC + POD_0 * math.sin(a))
    obj.rotation_euler = (0.0, math.radians(90.0 - th), 0.0)
    return obj


def ring_part(body_m):
    """The spinning ring: chamfered section with a raised collar round the bore (front),
    four hex relay pods on the rim at the diagonals, and a darker relay panel (two
    segments of the front face and collar) under each pod, so the turn reads."""
    loop = [(R_I, -HALF + 0.25), (R_I + 0.3, -HALF), (R_O - 0.3, -HALF), (R_O, -HALF + 0.3),
            (R_O, HALF - 0.3), (R_O - 0.3, HALF), (4.25, HALF), (4.05, HALF + 0.3),
            (3.6, HALF + 0.3), (R_I, HALF + 0.05)]
    shell = U.revolve('ring_shell', loop, SEG, center=(0, 0, ZC), axis='Y', material=body_m)
    L.shade_smooth(shell, angle=33.0)
    half_seg = 180.0 / SEG + 1e-3          # the two segments either side of a pod angle

    def panel(cos):
        c = sum(cos, Vector()) / len(cos)
        if c.y < HALF - 0.25:              # front chamfer, front face and collar only
            return 1.0
        a = pod_angle_of(c)
        hit = any(abs((a - p + 180.0) % 360.0 - 180.0) < half_seg for p in POD_A)
        return PANEL if hit else 1.0
    U.paint(shell, ring_colour, face_fn=panel)

    pods = []
    for k, th in enumerate(POD_A):
        # hex housing: flats face front and back (depth +-0.82 m, clear of the cheeks at
        # 1.12 m), corners point along the turn (1.9 m wide); flat top under the lens
        pod = L.lathe('pod%d' % k, [(0.95, 0.0), (0.95, 0.38), (0.68, 0.70)], segments=6,
                      phase=0.0, material=body_m, smooth=False)
        pods.append(pod_place(pod, th))
        U.paint(pod, ring_colour)
    ring = L.join([shell] + pods, 'ring')
    return L.part(ring, 'ring', pivot=(0.0, 0.0, ZC))


def glow_part(glow_m, ring):
    """Lit sleeve just inside the bore (faces turned toward the ring's axis) plus, on each
    pod, a domed hex lens on its top and a lit window on its front slope. A child of the
    ring, so it turns with it."""
    sleeve = U.revolve('glow', [(R_I - 0.06, -HALF + 0.3), (R_I - 0.06, HALF)], SEG,
                       center=(0, 0, ZC), axis='Y', closed=False, phase=180.0 / SEG,
                       material=glow_m)
    p = sleeve.data.polygons[0]
    if p.normal.dot(Vector((0.0, p.center.y, ZC)) - p.center) < 0:
        U.flip(sleeve)
    L.shade_smooth(sleeve, angle=33.0)
    lenses = []
    for k, th in enumerate(POD_A):
        lens = L.lathe('lens%d' % k, [(0.42, 0.66), (0.36, 0.78), (0.0, 0.85)], segments=6,
                       phase=0.0, material=glow_m, smooth=True, angle=40.0, cap=False)
        lenses.append(pod_place(lens, th))
    # a lit window on each pod's front slope facet (the pod face that looks at the player):
    # the facet runs from the housing's wall top (r1, z1) to its flat top (r2, z2), between
    # the hex corners at 60 and 120 deg (pod local: +Y = front, +Z = out along the radius)
    r1, z1, r2, z2 = 0.95, 0.38, 0.68, 0.70
    c60 = math.cos(math.radians(60.0))
    s60 = math.sin(math.radians(60.0))

    def facet(s, t):        # s: 0 bottom .. 1 top of the facet; t: -1 .. 1 across it
        hw = (r1 + (r2 - r1) * s) * c60
        dep = (r1 + (r2 - r1) * s) * s60
        return Vector((t * hw, dep, z1 + (z2 - z1) * s))
    nrm = Vector((0.0, (z2 - z1), (r1 - r2) * s60)).normalized()
    corners = ((0.12, -0.84), (0.12, 0.84), (0.88, 0.84), (0.88, -0.84))
    for k, th in enumerate(POD_A):
        quad = [facet(s, t) + nrm * 0.02 for (s, t) in corners]      # 2 cm proud of the facet
        e = (quad[1] - quad[0]).cross(quad[2] - quad[0])
        order = (0, 1, 2, 3) if e.dot(nrm) > 0 else (3, 2, 1, 0)
        win = U.mesh('win%d' % k, [tuple(v) for v in quad], [order], glow_m, recalc=False)
        L.shade_flat(win)
        lenses.append(pod_place(win, th))
    glow = L.join([sleeve] + lenses, 'glow')
    U.paint(glow, lambda w, n, co, m: '#ffffff')
    L.part(glow, 'glow', pivot=(0.0, 0.0, ZC))
    return L.parent(glow, ring)


def cradle(body_m):
    """Two cheek plates (front and back of the ring) with sloped shoulders and a concave
    top that cups the ring; the pods pass between them. Two chamfered foot blocks tie the
    feet (inner edge at |x| 3.4 m: the pods' sweep clears them by 0.65 m)."""
    r_cup, xe, n_arc = 4.4, 3.5, 7
    a0 = math.acos(xe / r_cup)
    arc = []
    for i in range(n_arc + 1):
        a = -a0 - (math.pi - 2 * a0) * i / n_arc
        arc.append((r_cup * math.cos(a), ZC + r_cup * math.sin(a)))
    right = [(4.6, 0.0), (4.6, 0.5), (4.0, 0.85), (3.78, 2.72)]
    outline = [(-4.6, 0.0)] + right + arc + [(-x, z) for (x, z) in reversed(right[1:])]
    parts = []
    for name, y0, y1, cf, cb in (('cheek_f', HALF + 0.12, HALF + 1.0, 0.18, 0.0),
                                 ('cheek_b', -HALF - 1.0, -HALF - 0.12, 0.0, 0.18)):
        c = U.extrude_xz(name, outline, y0=y0, y1=y1, chamfer=cf, chamfer_back=cb, material=body_m)
        L.shade_smooth(c, angle=33.0)
        parts.append(c)
    for sx in (-1, 1):
        parts.append(L.bevel_box('foot%d' % (sx + 1), (1.4, 4.4, 0.5), location=(sx * 4.1, 0, 0),
                                 bevel_width=0.12, segments=1, material=body_m, origin='bottom'))
    body = L.join(parts, 'body')
    U.paint(body, lambda w, n, co, m: U.grad(w.z / TOP))
    return body


def build():
    L.reset_scene(seed=24)
    body_m = L.pbr_material('body', '#ffffff', roughness=0.65, vertex_colors=True)
    glow_m = L.pbr_material('glow', '#ffffff', roughness=0.5, emissive='#ffffff', emissive_strength=0.5)

    cradle(body_m)
    ring = ring_part(body_m)
    glow_part(glow_m, ring)
    L.socket('socket_crest', (0.0, 0.0, ZC + POD_R + 0.1))
    L.socket('socket_ring', (POD_R + 0.2, 0.0, ZC), direction=(1, 0, 0))

    L.triangulate()
    L.apply_all_transforms()


if __name__ == '__main__':
    build()
    L.export_gltf(L.output_path('family_go'), budget='prop')
