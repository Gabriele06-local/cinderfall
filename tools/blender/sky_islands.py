"""Distant floating islands that frame the arena skybox."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector
import common as C
from common import get_mat, box, cyl, ico, octa, create_mesh, poly_extrude, join

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'models', 'sky_islands.glb')
rng = random.Random(909)
C.reset_scene()

MATS = [
    get_mat('Sky_RockA', '#141a27', 0.05, 0.92),
    get_mat('Sky_RockB', '#1f2738', 0.05, 0.88),
    get_mat('Sky_RockC', '#2b2f42', 0.08, 0.86),
    get_mat('Sky_Edge', '#3a4258', 0.15, 0.8),
    get_mat('Sky_Ember', '#ff7a2a', 0.0, 0.3, '#ff4c0c', 8.0),
    get_mat('Sky_Cyan', '#63e7ff', 0.0, 0.3, '#13c5ff', 6.0),
    get_mat('Sky_Stone', '#283145', 0.12, 0.8),
    get_mat('Sky_Brass', '#a2703d', 0.82, 0.34),
]


def build_island(idx, radius, depth, style):
    verts, faces = [], []
    ns = 11
    layers = [(radius, 0.35, 0.06), (radius * 0.96, -0.9, 0.1), (radius * 0.78, -depth * 0.3, 0.18),
              (radius * 0.55, -depth * 0.58, 0.22), (radius * 0.3, -depth * 0.82, 0.25),
              (radius * 0.06 + 0.2, -depth, 0.2), (0.1, -depth * 1.08, 0.0)]
    for li, (rr, zz, jit) in enumerate(layers):
        for k in range(ns):
            a = math.tau * k / ns + li * 0.21
            r = rr * (1 + rng.uniform(-jit, jit)) if li > 0 else rr * (1 + rng.uniform(-jit, jit))
            verts.append((math.cos(a) * r, math.sin(a) * r, zz + rng.uniform(-0.35, 0.35) * (li > 0)))
    top_center = len(verts)
    verts.append((0, 0, 0.62))
    # top fan
    for k in range(ns):
        j = (k + 1) % ns
        faces.append((top_center, k, j))
    for li in range(len(layers) - 1):
        for k in range(ns):
            j = (k + 1) % ns
            a, b = li * ns + k, li * ns + j
            c, d = (li + 1) * ns + j, (li + 1) * ns + k
            if (k + li) % 2 == 0:
                faces += [(a, d, c), (a, c, b)]
            else:
                faces += [(a, d, b), (b, d, c)]
    rock = create_mesh(f'IslRock_{idx}', verts, faces, [MATS[0], MATS[1], MATS[2]])
    for p in rock.data.polygons:
        p.material_index = rng.choice([0, 0, 1, 1, 2])
    bm = bmesh.new()
    bm.from_mesh(rock.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(rock.data)
    bm.free()
    parts = [rock]
    # rim slab ring
    for k in range(7):
        a = rng.uniform(0, math.tau)
        rr = radius * rng.uniform(0.45, 0.85)
        parts.append(octa('IslBoulder', (math.cos(a) * rr, math.sin(a) * rr, 0.32), rng.uniform(0.4, 0.9),
                          rng.choice(MATS[:4]), scale=(1.2, 1.0, rng.uniform(0.5, 0.9)),
                          rot=(rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), rng.uniform(0, 3))))
    # hanging crystals
    for k in range(4):
        a = rng.uniform(0, math.tau)
        rr = radius * rng.uniform(0.25, 0.68)
        z = -depth * rng.uniform(0.25, 0.65)
        parts.append(octa('IslHangCrystal', (math.cos(a) * rr, math.sin(a) * rr, z), rng.uniform(0.32, 0.62),
                          MATS[4] if (k + idx) % 3 else MATS[5], scale=(0.7, 0.7, rng.uniform(1.6, 2.8)),
                          rot=(rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), rng.uniform(0, 3))))

    if style == 0:
        # broken arch ruin
        for s in (-1, 1):
            parts.append(box('RuinPillar', (s * 1.45, 0.1, 1.5), (0.85, 0.9, 3.0), MATS[6], bevel=0.12))
            parts.append(box('RuinBase', (s * 1.45, 0.1, 0.24), (1.2, 1.2, 0.45), MATS[7], bevel=0.08))
            parts.append(box('RuinCap', (s * 1.45, 0.1, 3.08), (1.05, 1.1, 0.3), MATS[7], bevel=0.06))
            parts.append(box('RuinRune', (s * 1.45, -0.38, 1.6), (0.13, 0.08, 1.5), MATS[5] if s < 0 else MATS[4]))
        parts.append(box('RuinLintel', (0.15, 0.1, 3.62), (3.7, 1.05, 0.72), MATS[6], rot=(0, 0.1, 0), bevel=0.12))
        parts.append(box('RuinLintelTrim', (0.15, 0.1, 4.02), (3.85, 1.15, 0.15), MATS[7], rot=(0, 0.1, 0), bevel=0.04))
        parts.append(octa('RuinGem', (0.15, 0.1, 3.58), 0.28, MATS[4], scale=(1.1, 0.8, 1.4)))
        # fallen slab
        parts.append(box('RuinFall', (2.9, -0.9, 0.55), (1.3, 0.8, 0.5), MATS[6], rot=(0.2, 0.45, 0.5), bevel=0.09))
    elif style == 1:
        # crystal cathedral
        specs = [(0, 0, 4.2, 0.66, 'e'), (-1.3, 0.4, 2.7, 0.46, 'c'), (1.25, -0.3, 3.1, 0.5, 'e'),
                 (0.6, 1.0, 2.0, 0.36, 'c'), (-0.5, -0.95, 1.9, 0.34, 'e')]
        for (x, y, h, r, kind) in specs:
            rot = (rng.uniform(-0.22, 0.22), rng.uniform(-0.22, 0.22), rng.uniform(0, 3))
            parts.append(octa('BigCrystal', (x, y, h * 0.46), r, MATS[1], scale=(1, 1, h / (r * 2)), rot=rot))
            parts.append(octa('BigCrystalGlow', (x, y, h * 0.88), r * 0.42, MATS[4] if kind == 'e' else MATS[5],
                              scale=(0.9, 0.9, (h * 0.36) / (r * 0.84)), rot=rot))
    elif style == 2:
        # crooked monolith + broken ring
        parts.append(octa('Monolith', (0, 0.2, 2.9), 1.0, MATS[6], scale=(0.82, 0.62, 2.9), rot=(0.06, 0.1, 0.4)))
        parts.append(box('MonoSlit', (-0.02, -0.38, 2.9), (0.16, 0.1, 2.6), MATS[4], rot=(0.06, 0.1, 0.4)))
        parts.append(box('MonoBand', (0, 0.1, 1.15), (1.8, 1.3, 0.24), MATS[7], rot=(0, 0, 0.4), bevel=0.05))
        for k in range(8):
            a = k * math.tau / 8
            if 0.2 < a < 2.8:
                parts.append(box('BrokenRing', (math.cos(a) * 2.3 + 0.5, math.sin(a) * 2.3 + 0.4, 1.9),
                                 (0.9, 0.34, 0.55), MATS[6], rot=(0.2, 0.3, a + math.pi / 2), bevel=0.08))
        for k in range(3):
            parts.append(octa('MonoShard', (rng.uniform(-1.5, 1.5), rng.uniform(-1.2, 1.2), 0.6),
                              rng.uniform(0.25, 0.45), MATS[4] if k % 2 else MATS[5], scale=(0.8, 0.8, 2.0),
                              rot=(rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), rng.uniform(0, 3))))
    else:
        # jagged spire cluster
        for k in range(5):
            a = k * 1.25 + 0.3
            rr = 0.8 + 0.5 * (k % 2)
            h = 3.8 - k * 0.55
            parts.append(octa('Spire', (math.cos(a) * rr, math.sin(a) * rr, h * 0.44), 0.55 - k * 0.04,
                              MATS[6] if k % 2 else MATS[1], scale=(0.9, 0.85, h / (0.9 - k * 0.08)),
                              rot=(rng.uniform(-0.25, 0.25), rng.uniform(-0.25, 0.25), a)))
            if k < 2:
                parts.append(octa('SpireTip', (math.cos(a) * rr, math.sin(a) * rr, h * 0.92), 0.14, MATS[4],
                                  scale=(0.8, 0.8, 2.0)))
    isl = join(parts, f'Island_{idx + 1}')
    C.set_origin(isl, (0, 0, 0))
    return isl


# positions in Blender coords: x, y (back is +Y -> Three -Z), z (up)
configs = [
    (1, 5.6, 11.0, 0, (-38, 34, 5.5)),
    (2, 4.4, 8.5, 1, (42, 22, 1.0)),
    (3, 5.2, 12.0, 2, (-27, -38, 9.5)),
    (4, 4.8, 9.5, 3, (27, 49, 14.0)),
    (5, 3.6, 7.5, 1, (57, -8, 7.0)),
    (6, 4.0, 9.0, 0, (-55, -6, 11.0)),
]
objs = []
for idx, rad, dep, style, pos in configs:
    o = build_island(idx, rad, dep, style)
    o.location = pos
    objs.append(o)
C.save_blend(os.path.join(ROOT, 'tools', 'blender', 'source', 'sky_islands.blend'))
C.export_glb(OUT, objs)
