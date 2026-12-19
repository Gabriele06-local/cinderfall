"""Builds the CINDERFALL arena in Blender and exports public/assets/models/arena.glb."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector, Euler
import common as C
from common import get_mat, box, cyl, ico, octa, create_mesh, poly_extrude, join

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'models', 'arena.glb')
rng = random.Random(117)
C.reset_scene()

# ------------------------------------------------------------------ materials
M = {
    'deep': get_mat('Arena_Deep', '#07090e', 0.2, 0.9),
    'basalt': get_mat('Arena_Basalt', '#171b25', 0.18, 0.76),
    'slate': get_mat('Arena_Slate', '#242b3a', 0.24, 0.68),
    'warm': get_mat('Arena_TileWarm', '#1e2029', 0.2, 0.74),
    'metal': get_mat('Arena_Metal', '#465063', 0.88, 0.32),
    'trim': get_mat('Arena_Trim', '#9a6532', 0.82, 0.3),
    'cliffA': get_mat('Arena_CliffA', '#0e121a', 0.05, 0.9),
    'cliffB': get_mat('Arena_CliffB', '#181c27', 0.05, 0.86),
    'cliffC': get_mat('Arena_CliffC', '#241f27', 0.04, 0.9),
    'ember': get_mat('Mat_Ember', '#ff6a25', 0.0, 0.35, '#ff4a0a', 7.0),
    'emberHot': get_mat('Mat_EmberHot', '#ffc56b', 0.0, 0.3, '#ff7b1c', 11.0),
    'cyan': get_mat('Mat_RuneCyan', '#6ceaff', 0.0, 0.3, '#12c8ff', 6.0),
    'portalDark': get_mat('Arena_PortalStone', '#12141c', 0.1, 0.8),
}

# ------------------------------------------------------------------ helpers
def annular(name, r0, r1, a0, a1, z0, z1, mat, segs=1, uv_scale=None):
    verts, faces = [], []
    for i in range(segs + 1):
        a = a0 + (a1 - a0) * i / segs
        ca, sa = math.cos(a), math.sin(a)
        verts += [(r0 * ca, r0 * sa, z0), (r1 * ca, r1 * sa, z0),
                  (r0 * ca, r0 * sa, z1), (r1 * ca, r1 * sa, z1)]
    for i in range(segs):
        b = i * 4
        faces += [(b, b + 1, b + 5, b + 4),        # top
                  (b + 1, b + 5, b + 7, b + 3),    # outer
                  (b, b + 2, b + 6, b + 4),        # inner
                  (b, b + 4, b + 5, b + 1),        # bottom
                  (b, b + 1, b + 3, b + 2),        # start cap
                  (b + 5, b + 7, b + 3, b + 1)]    # end cap
    return create_mesh(name, verts, faces, mat, uv_scale=uv_scale)


def tapered(name, loc, r_bottom, r_top, z0, z1, sides, mat, twist=0.0, start=0.0, jitter=0.0, smooth=False):
    verts = []
    for k in range(sides):
        a = start + k * 2 * math.pi / sides
        rr = r_bottom + rng.uniform(-jitter, jitter) * r_bottom
        verts.append((math.cos(a) * rr, math.sin(a) * rr, z0))
    for k in range(sides):
        a = start + twist + k * 2 * math.pi / sides
        rr = r_top + rng.uniform(-jitter, jitter) * r_top
        verts.append((math.cos(a) * rr, math.sin(a) * rr, z1))
    faces = []
    for k in range(sides):
        j = (k + 1) % sides
        faces.append((k, j, sides + j, sides + k))
    faces.append(tuple(range(sides - 1, -1, -1)))
    faces.append(tuple(range(sides, sides * 2)))
    obj = create_mesh(name, verts, faces, mat, smooth=smooth)
    obj.location = loc
    return obj


def sector_pts(r0, r1, a0, a1, steps=1):
    pts = []
    for i in range(steps + 1):
        a = a0 + (a1 - a0) * i / steps
        pts.append((r0 * math.cos(a), r0 * math.sin(a)))
    for i in range(steps, -1, -1):
        a = a0 + (a1 - a0) * i / steps
        pts.append((r1 * math.cos(a), r1 * math.sin(a)))
    return pts


# ================================================================== FLOOR
# Dark under-slab visible between tiles
slab = poly_extrude('Slab', C.ring_pts(21.15, 48), -0.9, -0.12, M['deep'], uv_scale=0.1)
floor_tiles, floor_trim, floor_glow = [], [], []

# Central medallion
center_disc = create_mesh('CenterDisc',
    [(x, y, -0.25) for x, y in C.ring_pts(5.62, 48)] + [(x, y, 0.035) for x, y in C.ring_pts(5.62, 48)],
    [tuple(range(47, -1, -1)), tuple(range(48, 96))] +
    [(i, (i + 1) % 48, 48 + (i + 1) % 48, 48 + i) for i in range(48)],
    M['basalt'], uv_scale=0.13)
floor_tiles.append(center_disc)
# inset slate disc
cd2 = cyl('CenterInset', (0, 0, 0.045), 4.5, 0.04, M['slate'], verts=48)
floor_tiles.append(cd2)
# Outer elevated trim ring around medallion
floor_trim.append(annular('CenterTrim', 4.55, 4.88, 0, math.tau, 0.035, 0.11, M['metal'], segs=32))
floor_glow.append(annular('CenterRuneRing', 4.93, 5.02, 0, math.tau, 0.02, 0.075, M['cyan'], segs=40))
floor_glow.append(annular('CenterRuneRing2', 2.1, 2.2, 0, math.tau, 0.04, 0.075, M['cyan'], segs=32))
# inner dark disc
floor_tiles.append(cyl('CenterWell', (0, 0, 0.06), 2.08, 0.02, M['warm'], verts=32))
floor_glow.append(annular('CoreRing', 0.52, 0.68, 0, math.tau, 0.06, 0.09, M['cyan'], segs=20))
# central forge sigil - 6 radial spokes + diamond in center
for k in range(6):
    a = k * math.tau / 6
    spoke = box('Spoke', (math.cos(a) * 1.3, math.sin(a) * 1.3, 0.077), (0.62, 0.07, 0.025), M['cyan'], rot=(0, 0, a))
    floor_glow.append(spoke)
floor_trim.append(ico('SigilCore', (0, 0, 0.095), 0.4, M['emberHot'], subdiv=1, scale=(1, 1, 0.45)))
# 8 rune monoliths around the center
for k in range(8):
    a = math.tau * k / 8 + math.tau / 16
    for j, (r, w) in enumerate(((2.75, 0.09), (3.1, 0.055), (3.45, 0.12), (3.86, 0.065))):
        floor_glow.append(annular(f'Rune_{k}_{j}', r, r + w, a - 0.11 + j * 0.012, a + 0.11 - j * 0.012,
                                  0.055, 0.082, M['cyan'] if k % 2 == 0 else M['ember'], segs=3))
# cardinal long ember inlays on the center disc
for k in range(4):
    a = k * math.tau / 4
    length = 1.25
    rr = 4.05
    floor_glow.append(box('CenterDash', (math.cos(a) * rr, math.sin(a) * rr, 0.068),
                          (length, 0.07, 0.022), M['ember'], rot=(0, 0, a)))
# corner trim bolts
for k in range(16):
    a = math.tau * k / 16 + math.tau / 32
    floor_trim.append(cyl(f'Bolt_{k}', (math.cos(a) * 4.72, math.sin(a) * 4.72, 0.115), 0.11, 0.05, M['trim'], verts=6))

# Concentric tiled rings
bounds = [5.66, 9.3, 13.2, 17.1, 20.95]
seg_counts = [24, 28, 32, 36]
tile_mats = [M['basalt'], M['slate'], M['warm'], M['basalt'], M['warm']]
for ri in range(4):
    r0, r1 = bounds[ri] + 0.035, bounds[ri + 1] - 0.035
    n = seg_counts[ri]
    for s in range(n):
        a0 = math.tau * s / n + 0.012
        a1 = math.tau * (s + 1) / n - 0.012
        # widen tile toward outer edge slightly, keep visible grout
        gap = 0.018 / r1
        pts = sector_pts(r0 + (0.02 if ri == 0 else 0), r1, a0 + gap, a1 - gap, steps=1)
        top = 0.012 + rng.uniform(-0.014, 0.018)
        mat = tile_mats[(s + ri * 2 + rng.randint(0, 1)) % len(tile_mats)]
        tile = poly_extrude(f'Tile_{ri}_{s}', pts, -0.16, top, mat, uv_scale=0.12)
        floor_tiles.append(tile)
    # glowing dashes inside the ring gaps
    rgap = (bounds[ri] + bounds[ri + 1]) * 0.5 if False else None

# Ember channels at selected boundaries
def dash_ring(r, count, period_deg, dash_deg, mat, z0=0.005, z1=0.055, offset=0.0, w=0.075):
    out = []
    for k in range(count):
        a = math.radians(k * period_deg + offset)
        out.append(annular(f'Dash_{r}_{k}', r - w, r + w, a, a + math.radians(dash_deg), z0, z1, mat, segs=2))
    return out

floor_glow += dash_ring(9.3, 32, 11.25, 6.2, M['ember'], 0.004, 0.042, w=0.055)
floor_glow += dash_ring(17.1, 24, 15.0, 8.0, M['ember'], 0.004, 0.042, w=0.05, offset=5)
# outer rim power conduit, continuous with small breaks
floor_glow += dash_ring(20.84, 36, 10.0, 7.6, M['ember'], 0.0, 0.06, w=0.07, offset=2.5)
# inner ring above 9.3: subtle bronze track
floor_trim += dash_ring(9.3, 16, 22.5, 18.0, M['metal'], 0.008, 0.036, w=0.11, offset=6)
# 8 radial ember spokes between medallion and first ring
for k in range(8):
    a = k * math.tau / 8 + math.tau / 16
    for rr in (6.15, 6.85, 7.55, 8.25):
        floor_glow.append(box('SpokeDash', (math.cos(a) * rr, math.sin(a) * rr, 0.04), (0.42, 0.055, 0.028),
                              M['ember'], rot=(0, 0, a)))
    # tiny brackets
    for rr in (6.5, 7.2, 7.9):
        a2 = a + 0.028
        floor_trim.append(box('SpokePip', (math.cos(a2) * rr, math.sin(a2) * rr, 0.052), (0.06, 0.12, 0.03),
                              M['metal'], rot=(0, 0, a2)))

# ================================================================== ISLAND UNDERSIDE
rings = [(22.1, -0.22, 0.0), (21.9, -1.5, 0.06), (20.4, -4.2, 0.12), (17.3, -7.6, 0.2),
         (12.9, -11.4, 0.26), (7.3, -15.0, 0.34), (2.6, -17.8, 0.42), (0.35, -19.2, 0.5)]
NS = 30
verts, faces = [], []
for li, (rr, zz, jit) in enumerate(rings):
    for k in range(NS):
        a = math.tau * k / NS + (li % 2) * math.tau / NS * 0.5
        r = rr * (1 + rng.uniform(-jit, jit))
        z = zz + rng.uniform(-0.55, 0.55) * (0.25 if li == 0 else 1.0)
        verts.append((math.cos(a) * r, math.sin(a) * r, z))
for li in range(len(rings) - 1):
    for k in range(NS):
        j = (k + 1) % NS
        a = li * NS + k
        b = li * NS + j
        c = (li + 1) * NS + j
        d = (li + 1) * NS + k
        if (k + li) % 2 == 0:
            faces += [(a, d, c), (a, c, b)]
        else:
            faces += [(a, d, b), (b, d, c)]
cliff = create_mesh('Cliff', verts, faces, [M['cliffA'], M['cliffB'], M['cliffC']])
for p in cliff.data.polygons:
    p.material_index = rng.choice([0, 0, 1, 1, 2])
bm = bmesh.new()
bm.from_mesh(cliff.data)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(cliff.data)
bm.free()
# second, broken lower spire kicked to one side
for k in range(3):
    pts = C.ring_pts(4.2 - k * 1.15, 7, rng.uniform(0, 1), 0.22, rng)
    zt = -13.4 - k * 2.0
    spire = poly_extrude(f'Spire_{k}', pts, zt - 2.2, zt, [M['cliffA'], M['cliffB']][k % 2])
    spire.location = (4.5 + k * 0.6, -3.5 - k * 0.6, 0)
    spire.rotation_euler = (0.12 * k, 0.08, k * 0.6)
    # merge into cliff via join
    cliff = join([cliff, spire], 'Arena_Cliff')

# glowing rim crystals embedded in the outer cliff face
rim_glow = []
for k in range(14):
    a = math.tau * k / 14 + rng.uniform(-0.12, 0.12)
    rr = 21.25 + rng.uniform(-0.15, 0.25)
    z = rng.uniform(-3.8, -1.2)
    cr = octa(f'CliffCrystal_{k}', (math.cos(a) * rr, math.sin(a) * rr, z), rng.uniform(0.35, 0.7),
              M['ember'] if k % 3 else M['emberHot'],
              scale=(0.6, 0.6, rng.uniform(1.6, 2.6)),
              rot=(rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), a))

# ================================================================== RIM WALL
rim_parts = []
gate_angles = [0, math.pi / 2, math.pi, 3 * math.pi / 2]
RIM_R = 21.52
for k in range(72):
    ang = math.tau * k / 72
    # leave extra space under gate arches
    skip = False
    for ga in gate_angles:
        diff = abs((ang - ga + math.pi) % math.tau - math.pi)
        if diff < math.radians(11.5):
            skip = True
    if skip:
        continue
    arc = math.tau * (RIM_R - 0.05) / 72
    h = rng.uniform(0.86, 1.12)
    if k % 2 == 0:
        h *= 1.18
    seg = box(f'Rim_{k}', (math.cos(ang) * RIM_R, math.sin(ang) * RIM_R, h * 0.5 - 0.02),
              (arc * 0.88, 0.7, h), rng.choice([M['basalt'], M['portalDark']]),
              rot=(0, 0, ang + math.pi / 2), bevel=0.06)
    rim_parts.append(seg)
    cap = box(f'RimCap_{k}', (math.cos(ang) * RIM_R, math.sin(ang) * RIM_R, h + 0.035),
              (arc * 0.78, 0.82, 0.09), M['metal'] if k % 4 else M['trim'],
              rot=(0, 0, ang + math.pi / 2), bevel=0.025)
    rim_parts.append(cap)
    if k % 6 == 3:
        # taller sentinel fin with bronze tip
        fin = tapered(f'Fin_{k}', (math.cos(ang) * (RIM_R + 0.08), math.sin(ang) * (RIM_R + 0.08), h),
                      0.42, 0.05, 0, 1.45, 4, M['portalDark'], start=ang + math.pi / 4, twist=0.0)
        rim_parts.append(fin)
        tip = tapered(f'FinTip_{k}', (math.cos(ang) * (RIM_R + 0.08), math.sin(ang) * (RIM_R + 0.08), h + 1.45),
                      0.14, 0.015, 0, 0.6, 4, M['ember'], start=ang + math.pi / 4)
        rim_parts.append(tip)
# corner spurs between cardinal gates: broken outward slabs for silhouette
for k in range(4):
    a = math.radians(45 + k * 90)
    cx, cy = math.cos(a) * 22.15, math.sin(a) * 22.15
    slab1 = box(f'Spur_{k}', (cx, cy, -0.25), (1.6, 4.6, 0.75), M['portalDark'], rot=(0, 0, a), bevel=0.12)
    rim_parts.append(slab1)
    slab2 = box(f'SpurTop_{k}', (math.cos(a) * 22.0, math.sin(a) * 22.0, 0.45), (1.25, 1.3, 0.9),
                M['metal'], rot=(0.16, 0, a), bevel=0.1)
    rim_parts.append(slab2)

# ================================================================== GATES
gate_batches = []
GATE_R = 22.25
for gi, ga in enumerate(gate_angles):
    parts = []
    for side in (-1, 1):
        x = side * 2.85
        # main pillar
        parts.append(box('GPillar', (x, 0, 2.4), (1.32, 1.75, 4.8), M['portalDark'], bevel=0.18))
        parts.append(box('GPlinth', (x, 0, 0.3), (1.85, 2.1, 0.6), M['basalt'], bevel=0.12))
        parts.append(box('GPlinthCap', (x, 0, 0.63), (1.72, 1.95, 0.12), M['trim'], bevel=0.04))
        parts.append(box('GCollar', (x, 0, 3.35), (1.46, 1.88, 0.22), M['metal'], bevel=0.05))
        parts.append(box('GCollar2', (x, 0, 1.55), (1.44, 1.86, 0.16), M['trim'], bevel=0.04))
        # glowing inset on the inward face
        parts.append(box('GInset', (side * 2.26, -0.87, 2.45), (0.11, 0.07, 2.3), M['ember']))
        parts.append(box('GInsetCap', (side * 2.26, -0.87, 3.68), (0.22, 0.09, 0.12), M['emberHot']))
        parts.append(box('GInsetFoot', (side * 2.26, -0.87, 1.22), (0.22, 0.09, 0.12), M['emberHot']))
        # angled side shoulders
        parts.append(box('GShoulder', (side * 3.48, 0.05, 4.35), (1.35, 1.55, 0.85), M['basalt'],
                         rot=(0, side * math.radians(28), 0), bevel=0.1))
        parts.append(box('GShoulderTrim', (side * 3.48, 0.05, 4.82), (1.05, 1.62, 0.14), M['metal'],
                         rot=(0, side * math.radians(28), 0), bevel=0.035))
        # tall horn blades
        parts.append(tapered('GHorn', (side * 3.05, 0.15, 4.95), 0.52, 0.08, 0, 1.65, 4, M['portalDark'],
                             start=math.pi / 4, twist=0.0))
        parts.append(tapered('GHornTip', (side * 3.05, 0.15, 6.6), 0.2, 0.025, 0, 0.55, 4, M['trim'],
                             start=math.pi / 4))
    # lintel
    parts.append(box('GLintel', (0, 0, 4.93), (7.25, 1.68, 1.02), M['portalDark'], bevel=0.2))
    parts.append(box('GLintelFace', (0, -0.88, 4.93), (5.0, 0.07, 0.62), M['basalt'], bevel=0.04))
    parts.append(box('GLintelTop', (0, 0, 5.49), (8.2, 1.25, 0.2), M['metal'], bevel=0.06))
    # glowing runes on lintel facing the arena
    for j, (rx, rw, rh) in enumerate([(-1.85, 0.5, 0.1), (-1.05, 0.16, 0.32), (-0.48, 0.34, 0.1),
                                      (0.05, 0.18, 0.36), (0.62, 0.42, 0.1), (1.42, 0.15, 0.3),
                                      (1.88, 0.3, 0.1)]):
        parts.append(box('GRune', (rx, -0.925, 4.95 + (0.0 if j % 2 == 0 else 0.0)),
                         (rw, 0.045, rh), M['cyan'] if j in (2, 4) else M['ember']))
    # crest
    parts.append(box('GCrest', (0, 0.05, 5.86), (2.4, 1.02, 0.56), M['portalDark'], bevel=0.1))
    parts.append(box('GCrestTrim', (0, 0.05, 6.18), (1.65, 0.88, 0.16), M['trim'], bevel=0.05))
    parts.append(octa('GCrestGem', (0, -0.5, 5.92), 0.3, M['cyan'], scale=(0.9, 0.5, 1.3)))
    # keystone crystal hanging in the arch
    parts.append(octa('GKey', (0, 0, 4.22), 0.36, M['emberHot'], scale=(0.8, 0.8, 1.75)))
    # add outer radial struts below (behind)
    for side in (-1, 1):
        parts.append(box('GStrut', (side * 2.85, 1.15, 1.45), (0.6, 1.35, 2.1), M['basalt'],
                         rot=(math.radians(-22), 0, 0), bevel=0.08))
    # place + rotate the whole gate
    ca, sa = math.cos(ga), math.sin(ga)
    for p in parts:
        p.rotation_euler = Euler((p.rotation_euler.x, p.rotation_euler.y, p.rotation_euler.z + ga), 'XYZ')
        lx, ly, lz = p.location
        # rotate local location around z, then translate
        p.location = (lx * ca - ly * sa + ca * GATE_R, lx * sa + ly * ca + sa * GATE_R, lz)
    gate_batches += parts

# ================================================================== OBELISKS
OB_R = 13.0
OB_ANGLES = [math.radians(45 + 90 * k) for k in range(4)]
obelisk_parts = []
shards = []
for oi, oa in enumerate(OB_ANGLES):
    ox, oy = math.cos(oa) * OB_R, math.sin(oa) * OB_R
    loc_parts = []
    loc_parts.append(cyl('ObBase', (0, 0, 0.28), 1.82, 0.56, M['portalDark'], verts=8, radius2=1.7, bevel=0.06, rot=(0, 0, math.pi / 8)))
    loc_parts.append(cyl('ObStep', (0, 0, 0.64), 1.45, 0.22, M['metal'], verts=8, radius2=1.3, bevel=0.04, rot=(0, 0, math.pi / 8)))
    loc_parts.append(cyl('ObStepGlow', (0, 0, 0.77), 1.12, 0.06, M['ember'], verts=8, radius2=1.08, rot=(0, 0, math.pi / 8)))
    # twisted octagonal spire
    loc_parts.append(tapered('ObSpire', (0, 0, 0), 1.15, 0.52, 0.8, 3.95, 8, M['basalt'], twist=math.radians(22.5), start=math.pi / 8))
    # glowing vertically inset fractures on 4 faces
    for f in range(4):
        fa = f * math.pi / 2 + math.pi / 4
        # pylon radius at z 2.4 approx interpolate
        t = (2.4 - 0.8) / 3.15
        rad = (1.15 * (1 - t) + 0.52 * t) * math.cos(math.pi / 8) + 0.01
        loc_parts.append(box('ObSlit', (math.cos(fa) * rad, math.sin(fa) * rad, 2.2),
                             (0.14, 0.07, 1.95), M['ember'], rot=(0, 0, fa + math.pi / 2)))
        t2 = (1.25 - 0.8) / 3.15
        rad2 = (1.15 * (1 - t2) + 0.52 * t2) * math.cos(math.pi / 8) + 0.04
        loc_parts.append(box('ObSlitDot', (math.cos(fa) * rad2, math.sin(fa) * rad2, 1.25),
                             (0.3, 0.08, 0.12), M['emberHot'], rot=(0, 0, fa + math.pi / 2)))
    # bronze bands
    loc_parts.append(cyl('ObBand1', (0, 0, 1.35), 1.1, 0.16, M['trim'], verts=8, radius2=1.04, rot=(0, 0, math.pi / 8)))
    loc_parts.append(cyl('ObBand2', (0, 0, 3.25), 0.82, 0.16, M['trim'], verts=8, radius2=0.76, rot=(0, 0, math.pi / 8)))
    # crown
    loc_parts.append(cyl('ObCap', (0, 0, 4.08), 0.68, 0.3, M['portalDark'], verts=8, radius2=0.5, rot=(0, 0, math.pi / 8)))
    loc_parts.append(octa('ObCrownGem', (0, 0, 4.42), 0.24, M['emberHot'], scale=(1, 1, 1.6)))
    # small orbiting rock chunks around base
    for c in range(3):
        ca2 = oa + c * 2.2 + oi
        loc_parts.append(octa('ObRock', (math.cos(ca2) * 1.95, math.sin(ca2) * 1.95, 0.24),
                              rng.uniform(0.2, 0.36), rng.choice([M['basalt'], M['portalDark']]),
                              scale=(1.2, 0.9, 0.8), rot=(rng.random(), rng.random(), rng.random())))
    for p in loc_parts:
        p.rotation_euler.z += oa + math.pi / 2
        # rotates loc around Z
        lx, ly, lz = p.location
        p.location = (lx * math.cos(oa + math.pi / 2) - ly * math.sin(oa + math.pi / 2) + ox,
                      lx * math.sin(oa + math.pi / 2) + ly * math.cos(oa + math.pi / 2) + oy, lz)
    obelisk_parts += loc_parts
    # floating crown shard, separate object for animation
    sh = join([
        octa('ShardMain', (ox, oy, 5.28), 0.42, M['emberHot'], scale=(0.9, 0.9, 1.85), rot=(0.1, 0.2, oa)),
        octa('ShardA', (ox + math.cos(oa + 1.4) * 0.55, oy + math.sin(oa + 1.4) * 0.55, 5.1), 0.17, M['ember'],
             scale=(0.8, 0.8, 1.6), rot=(0.3, 0.4, oa)),
        octa('ShardB', (ox + math.cos(oa - 1.6) * 0.52, oy + math.sin(oa - 1.6) * 0.52, 5.45), 0.14, M['ember'],
             scale=(0.8, 0.8, 1.5), rot=(0.6, 0.1, oa)),
    ], f'ObeliskShard_{oi + 1}')
    C.set_origin(sh, (ox, oy, 5.28))
    shards.append(sh)

# ================================================================== BRAZIERS
BR_R = 16.6
BR_ANGLES = [0, math.pi / 2, math.pi, 3 * math.pi / 2]
brazier_parts = []
for bi, ba in enumerate(BR_ANGLES):
    bx, by = math.cos(ba) * BR_R, math.sin(ba) * BR_R
    loc_parts = []
    loc_parts.append(cyl('BrBase', (0, 0, 0.14), 1.05, 0.28, M['portalDark'], verts=8, bevel=0.035, rot=(0, 0, math.pi / 8)))
    loc_parts.append(cyl('BrBaseTrim', (0, 0, 0.31), 0.92, 0.09, M['trim'], verts=8, rot=(0, 0, math.pi / 8)))
    loc_parts.append(tapered('BrStem', (0, 0, 0), 0.74, 0.46, 0.34, 1.02, 8, M['metal'], start=math.pi / 8))
    loc_parts.append(cyl('BrCollar', (0, 0, 0.84), 0.62, 0.14, M['trim'], verts=8, rot=(0, 0, math.pi / 8)))
    # bowl: inverted cone, open top
    loc_parts.append(cyl('BrBowl', (0, 0, 1.17), 0.42, 1.0, M['portalDark'], verts=8, radius2=0.42, rot=(0, 0, math.pi / 8)))
    # actual bowl walls: use cone with bigger top
    loc_parts.pop()
    loc_parts.append(cyl('BrBowl', (0, 0, 1.16), 0.44, 0.98, M['portalDark'], verts=8, radius2=0.96, rot=(0, 0, math.pi / 8)))
    loc_parts.append(cyl('BrBowlRim', (0, 0, 1.36), 1.02, 0.11, M['trim'], verts=8, radius2=1.06, rot=(0, 0, math.pi / 8)))
    loc_parts.append(cyl('BrCoalBed', (0, 0, 1.39), 0.82, 0.11, M['ember'], verts=8, radius2=0.88, rot=(0, 0, math.pi / 8)))
    # glowing coals
    for c in range(5):
        ca = math.tau * c / 5 + bi
        rr = 0.42 if c else 0.0
        loc_parts.append(ico('BrCoal', (math.cos(ca) * rr, math.sin(ca) * rr, 1.47 + rng.uniform(0, 0.05)),
                             rng.uniform(0.19, 0.28), M['emberHot'] if c % 2 == 0 else M['ember'], subdiv=0,
                             scale=(1, 1, 0.75), rot=(rng.random(), rng.random(), c)))
    # 8 claw prongs around bowl
    for c in range(4):
        ca = c * math.pi / 2 + math.pi / 4
        loc_parts.append(box('BrClaw', (math.cos(ca) * 0.9, math.sin(ca) * 0.9, 1.2),
                             (0.2, 0.26, 0.85), M['metal'], rot=(0, 0, ca), bevel=0.03))
    loc_parts.append(box('BrClawA', (0.52, 0, 1.55), (0.16, 0.2, 0.9), M['metal'],
                         rot=(0, math.radians(-28), 0), bevel=0.03))
    loc_parts.append(box('BrClawB', (-0.52, 0, 1.55), (0.16, 0.2, 0.9), M['metal'],
                         rot=(0, math.radians(28), 0), bevel=0.03))
    loc_parts.append(box('BrClawC', (0, 0.52, 1.55), (0.2, 0.16, 0.9), M['metal'],
                         rot=(math.radians(28), 0, 0), bevel=0.03))
    loc_parts.append(box('BrClawD', (0, -0.52, 1.55), (0.2, 0.16, 0.9), M['metal'],
                         rot=(math.radians(-28), 0, 0), bevel=0.03))
    # move to world
    ca2, sa2 = math.cos(ba), math.sin(ba)
    for p in loc_parts:
        p.rotation_euler.z += ba
        lx, ly, lz = p.location
        p.location = (lx * ca2 - ly * sa2 + bx, lx * sa2 + ly * ca2 + by, lz)
    brazier_parts += loc_parts

# ================================================================== FINAL JOINS + EXPORT
objs = []
floor_tiles += rim_glow
objs.append(join([slab] + floor_tiles, 'Arena_FloorTiles'))  # origin stays at 0
objs.append(join(floor_trim, 'Arena_FloorTrim'))
objs.append(join(floor_glow, 'Arena_FloorGlow'))
objs.append(cliff)
objs.append(join(rim_parts, 'Arena_Rim'))
objs.append(join(gate_batches, 'Arena_Gates'))
objs.append(join(obelisk_parts, 'Arena_Obelisks'))
objs.append(join(brazier_parts, 'Arena_Braziers'))
objs += shards

# flatten origins to world for static merged pieces (except shards)
for o in objs:
    if not o.name.startswith('ObeliskShard'):
        bpy.context.view_layer.update()
        o.data.transform(o.matrix_world)
        o.matrix_world.identity()

# Data sanity
total_tris = 0
for o in objs:
    if o.type == 'MESH':
        o.data.calc_loop_triangles()
        total_tris += len(o.data.loop_triangles)
        print('OBJ', o.name, len(o.data.loop_triangles), 'tris', [m.name for m in o.data.materials])
print('TOTAL TRIS', total_tris)
C.save_blend(os.path.join(ROOT, 'tools', 'blender', 'source', 'arena.blend'))
C.export_glb(OUT, objs)
