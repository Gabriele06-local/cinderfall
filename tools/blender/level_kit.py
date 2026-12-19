"""Modular level kit for CINDERFALL's procedural campaign.
Each node is exported with local geometry around its own origin (so Three.js can instance it).
Units: metres. Blender +Y maps to Three.js -Z, Blender +Z maps to Three.js +Y.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector
import common as C
from common import get_mat, box, cyl, ico, octa, join

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'models')
C.reset_scene()

MATS = {
    'floor': get_mat('Kit_Floor', '#8b93a8', 0.15, 0.72),
    'wall': get_mat('Kit_Wall', '#6d7488', 0.12, 0.78),
    'cover': get_mat('Kit_Cover', '#5a6076', 0.35, 0.55),
    'metal': get_mat('Kit_Metal', '#4d576c', 0.85, 0.34),
    'accent': get_mat('Kit_Accent', '#ffb057', 0.0, 0.3, '#ff7a2a', 7.0),
    'cyan': get_mat('Kit_Cyan', '#7deaff', 0.0, 0.3, '#20c8ff', 7.0),
    'portal': get_mat('Kit_Portal', '#ffb37a', 0.0, 0.3, '#ff7a2a', 7.0),
}


def crystal(r, scale_z, loc, rot=(0, 0, 0)):
    """Elongated bipyramid sitting exactly on its local floor."""
    h = r * scale_z
    return octa('Crystal', (loc[0], loc[1], loc[2] + h * 0.65), r, MATS['accent'],
                scale=(1.0, 1.0, scale_z), rot=rot)


def finalize(parts, name, layout_pos, uv_scale=0.34, recalc=True):
    obj = join(parts, name)
    C.set_origin(obj, (0, 0, 0))
    mesh = obj.data
    if recalc:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
    mesh.update()
    # Cube-projected UVs (for runtime stone/metal textures and normal/bump maps).
    if not mesh.uv_layers:
        mesh.uv_layers.new(name='UVMap')
    uv = mesh.uv_layers.active.data
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                u, w = v.x, v.y
            elif ax >= ay:
                u, w = v.y, v.z
            else:
                u, w = v.x, v.z
            uv[li].uv = (u * uv_scale, w * uv_scale)
    obj.location = layout_pos
    return obj


mods = []

# ---------------------------------------------------------------- FLOORS (3 m cells)
def make_floor_a(pos):
    p = []
    p.append(box('Base', (0, 0, -0.17), (2.94, 2.94, 0.26), MATS['floor'], bevel=0.05, segments=1))
    p.append(box('Plate', (0, 0, -0.02), (2.18, 2.18, 0.04), MATS['floor'], bevel=0.045, segments=1))
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.append(cyl('Stud', (sx * 1.12, sy * 1.12, -0.005), 0.095, 0.05, MATS['floor'], verts=6))
    return finalize(p, 'Kit_FloorA', pos)


def make_floor_b(pos):
    p = []
    p.append(box('Base', (0, 0, -0.17), (2.94, 2.94, 0.26), MATS['floor'], bevel=0.05))
    p.append(box('HalfA', (0, 0.59, -0.02), (2.24, 1.04, 0.04), MATS['floor'], bevel=0.04))
    p.append(box('HalfB', (0, -0.59, -0.02), (2.24, 1.04, 0.04), MATS['floor'], bevel=0.04))
    p.append(box('CenterSplit', (0, 0, -0.035), (2.3, 0.1, 0.035), MATS['floor']))
    for sx in (-1, 1):
        p.append(cyl('Stud', (sx * 1.2, 0, -0.005), 0.08, 0.05, MATS['floor'], verts=6))
    return finalize(p, 'Kit_FloorB', pos)


def make_floor_c(pos):
    p = []
    p.append(box('Base', (0, 0, -0.17), (2.94, 2.94, 0.26), MATS['floor'], bevel=0.05))
    p.append(box('Plate', (0, 0, -0.02), (2.2, 2.2, 0.04), MATS['floor'], bevel=0.045))
    p.append(box('GrooveA', (0, 0.45, -0.012), (1.76, 0.075, 0.022), MATS['floor']))
    p.append(box('GrooveB', (0, -0.45, -0.012), (1.76, 0.075, 0.022), MATS['floor']))
    p.append(box('GrooveC', (0, 0, -0.012), (0.075, 0.9, 0.022), MATS['floor']))
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.append(box('CornerChock', (sx * 1.06, sy * 1.06, 0.0), (0.34, 0.34, 0.045), MATS['floor'], rot=(0, 0, math.pi / 4)))
    return finalize(p, 'Kit_FloorC', pos)


def make_floor_inlay(pos):
    p = []
    p.append(cyl('Disc', (0, 0, 0.012), 0.56, 0.03, MATS['accent'], verts=8))
    p.append(cyl('Hole', (0, 0, 0.03), 0.3, 0.02, MATS['accent'], verts=8))
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        p.append(box('Ray', (math.cos(a) * 0.9, math.sin(a) * 0.9, 0.012), (0.42, 0.12, 0.028), MATS['accent'], rot=(0, 0, a)))
    return finalize(p, 'Kit_FloorInlay', pos)


# ---------------------------------------------------------------- WALLS / POSTS
def make_wall(pos):
    p = []
    p.append(box('Plinth', (0, 0, 0.24), (3.04, 0.5, 0.48), MATS['wall'], bevel=0.055))
    p.append(box('Body', (0, 0, 1.64), (3.02, 0.34, 2.4), MATS['wall'], bevel=0.035))
    p.append(box('Band', (0, 0, 1.25), (3.035, 0.43, 0.16), MATS['wall'], bevel=0.03))
    for sx in (-1, 1):
        p.append(box('Pilaster', (sx * 1.27, 0, 1.68), (0.28, 0.5, 2.48), MATS['wall'], bevel=0.045))
        p.append(box('PilasterCap', (sx * 1.27, 0, 2.96), (0.36, 0.56, 0.18), MATS['wall'], bevel=0.03))
    p.append(box('Cornice', (0, 0, 3.03), (3.06, 0.52, 0.28), MATS['wall'], bevel=0.055))
    # small merlon blocks on top for a strong, readable silhouette
    p.append(box('MerlonA', (-0.92, 0, 3.27), (0.5, 0.42, 0.22), MATS['wall'], bevel=0.04))
    p.append(box('MerlonB', (0.0, 0, 3.24), (0.72, 0.44, 0.18), MATS['wall'], bevel=0.04))
    p.append(box('MerlonC', (0.92, 0, 3.27), (0.5, 0.42, 0.22), MATS['wall'], bevel=0.04))
    return finalize(p, 'Kit_Wall', pos)


def make_wall_glow(pos):
    p = []
    # Sits on the local -Y face in Blender, i.e. local +Z in Three.js (facing the walkable cell).
    p.append(box('Bar', (0, -0.205, 1.9), (0.92, 0.06, 0.2), MATS['accent'], bevel=0.02))
    p.append(octa('Gem', (-0.42, -0.225, 1.9), 0.11, MATS['accent'], scale=(0.7, 0.4, 1.7)))
    p.append(octa('Gem2', (0.42, -0.225, 1.9), 0.11, MATS['accent'], scale=(0.7, 0.4, 1.7)))
    p.append(box('BaseBar', (0, -0.24, 0.49), (1.5, 0.05, 0.06), MATS['accent']))
    return finalize(p, 'Kit_WallGlow', pos, recalc=False)


def make_post(pos):
    p = []
    p.append(box('Base', (0, 0, 0.2), (0.86, 0.86, 0.4), MATS['metal'], bevel=0.07))
    p.append(cyl('Shaft', (0, 0, 1.62), 0.37, 2.44, MATS['metal'], verts=8, radius2=0.29, rot=(0, 0, math.pi / 8), bevel=0.04))
    p.append(cyl('Collar', (0, 0, 1.05), 0.4, 0.14, MATS['metal'], verts=8, rot=(0, 0, math.pi / 8)))
    p.append(box('Cap', (0, 0, 2.96), (0.76, 0.76, 0.26), MATS['metal'], bevel=0.06))
    p.append(octa('Finial', (0, 0, 3.32), 0.18, MATS['metal'], scale=(0.9, 0.9, 2.0)))
    return finalize(p, 'Kit_Post', pos)


# ---------------------------------------------------------------- COVERS
def make_cover_low(pos):
    p = []
    p.append(box('Plinth', (0, 0, 0.1), (1.46, 1.46, 0.2), MATS['cover'], bevel=0.06))
    p.append(box('Block', (0, 0, 0.55), (1.26, 1.26, 0.82), MATS['cover'], bevel=0.1))
    p.append(box('Top', (0, 0, 1.0), (1.06, 1.06, 0.18), MATS['cover'], bevel=0.07))
    for sx in (-1, 1):
        p.append(box('Rib', (sx * 0.64, 0, 0.58), (0.1, 0.9, 0.62), MATS['cover'], bevel=0.035))
        p.append(box('RibSide', (0, sx * 0.64, 0.58), (0.9, 0.1, 0.62), MATS['cover'], bevel=0.035))
    return finalize(p, 'Kit_CoverLow', pos)


def make_cover_accent(pos):
    p = []
    p.append(box('Strip', (0, 0, 1.105), (0.74, 0.17, 0.045), MATS['accent'], bevel=0.02))
    p.append(octa('Gem', (0, 0, 1.15), 0.1, MATS['accent'], scale=(1.0, 0.9, 0.75)))
    p.append(box('SideGlowA', (-0.675, 0, 0.62), (0.035, 0.34, 0.12), MATS['accent']))
    p.append(box('SideGlowB', (0.675, 0, 0.62), (0.035, 0.34, 0.12), MATS['accent']))
    return finalize(p, 'Kit_CoverAccent', pos, recalc=False)


def make_cover_tall(pos):
    p = []
    p.append(box('Plinth', (0, 0, 0.11), (1.48, 1.48, 0.22), MATS['cover'], bevel=0.06))
    p.append(box('Main', (0, 0, 1.16), (1.14, 1.14, 1.9), MATS['cover'], bevel=0.09))
    p.append(box('Band', (0, 0, 2.12), (1.28, 1.28, 0.2), MATS['cover'], bevel=0.06))
    p.append(cyl('Roof', (0, 0, 2.48), 0.76, 0.52, MATS['cover'], verts=4, radius2=0.18, rot=(0, 0, math.pi / 4)))
    for s in (-1, 1):
        p.append(box('ButtressX', (s * 0.6, 0, 0.85), (0.2, 0.86, 1.25), MATS['cover'], bevel=0.05))
        p.append(box('ButtressY', (0, s * 0.6, 0.85), (0.86, 0.2, 1.25), MATS['cover'], bevel=0.05))
    return finalize(p, 'Kit_CoverTall', pos)


def make_cover_tall_accent(pos):
    p = []
    for s in (-1, 1):
        p.append(box('SlitX', (s * 0.716, 0, 1.38), (0.05, 0.16, 0.86), MATS['accent'], bevel=0.02))
        p.append(box('SlitY', (0, s * 0.716, 1.38), (0.16, 0.05, 0.86), MATS['accent'], bevel=0.02))
    p.append(octa('Crest', (0, 0, 2.86), 0.17, MATS['accent'], scale=(0.9, 0.9, 1.7)))
    return finalize(p, 'Kit_CoverTallAccent', pos, recalc=False)


# ---------------------------------------------------------------- PORTAL GATE
def make_gate_frame(pos):
    p = []
    # Frame lies in XZ plane; local +Z (Three) is the front (Blender -Y).
    for s in (-1, 1):
        p.append(box('Plinth', (s * 1.27, 0, 0.2), (0.66, 0.86, 0.4), MATS['metal'], bevel=0.07))
        p.append(box('Pillar', (s * 1.27, 0, 1.9), (0.44, 0.64, 3.4), MATS['metal'], bevel=0.07))
        p.append(cyl('Collar', (s * 1.27, 0, 2.65), 0.42, 0.18, MATS['metal'], verts=4, rot=(0, 0, math.pi / 4)))
        p.append(box('Crown', (s * 1.27, 0, 3.62), (0.62, 0.76, 0.22), MATS['metal'], bevel=0.05))
        p.append(octa('Horn', (s * 1.55, 0, 4.1), 0.22, MATS['metal'], scale=(0.7, 0.8, 2.3), rot=(0, s * 0.35, 0)))
    p.append(box('Lintel', (0, 0, 3.62), (3.08, 0.72, 0.5), MATS['metal'], bevel=0.08))
    p.append(box('CrestA', (-0.45, 0, 4.02), (0.8, 0.6, 0.24), MATS['metal'], rot=(0, -0.28, 0), bevel=0.05))
    p.append(box('CrestB', (0.45, 0, 4.02), (0.8, 0.6, 0.24), MATS['metal'], rot=(0, 0.28, 0), bevel=0.05))
    p.append(cyl('Keystone', (0, 0, 4.22), 0.3, 0.62, MATS['metal'], verts=4, radius2=0.08, rot=(0, 0, math.pi / 4)))
    return finalize(p, 'Kit_GateFrame', pos)


def make_gate_glow(pos):
    p = []
    for s in (-1, 1):
        p.append(box('PillarBar', (s * 1.05, -0.35, 1.95), (0.09, 0.06, 1.7), MATS['accent'], bevel=0.02))
        p.append(octa('PillarGem', (s * 1.05, -0.36, 3.02), 0.12, MATS['accent'], scale=(0.7, 0.5, 1.5)))
    p.append(box('LintelBar', (0, -0.385, 3.62), (1.45, 0.06, 0.16), MATS['accent'], bevel=0.02))
    p.append(octa('KeystoneGem', (0, -0.44, 4.16), 0.18, MATS['accent'], scale=(0.85, 0.6, 1.5)))
    return finalize(p, 'Kit_GateGlow', pos, recalc=False)


# ---------------------------------------------------------------- PADS
def make_pad_base(pos):
    p = []
    p.append(cyl('Slab', (0, 0, 0.025), 1.16, 0.05, MATS['metal'], verts=8, rot=(0, 0, math.pi / 8), bevel=0.02))
    p.append(cyl('Inner', (0, 0, 0.052), 0.88, 0.02, MATS['metal'], verts=8, rot=(0, 0, math.pi / 8)))
    return finalize(p, 'Kit_PadBase', pos)


def make_start_pad(pos):
    p = []
    p.append(cyl('Core', (0, 0, 0.068), 0.34, 0.03, MATS['cyan'], verts=8, rot=(0, 0, math.pi / 8)))
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        p.append(box('Ray', (math.cos(a) * 0.62, math.sin(a) * 0.62, 0.066), (0.36, 0.11, 0.025), MATS['cyan'], rot=(0, 0, a)))
    for k in range(4):
        a = k * math.pi / 2
        p.append(octa('Chevron', (math.cos(a) * 0.98, math.sin(a) * 0.98, 0.07), 0.1, MATS['cyan'], scale=(0.8, 0.8, 0.5), rot=(0, 0, a)))
    return finalize(p, 'Kit_StartPad', pos, recalc=False)


def make_exit_pad(pos):
    p = []
    for k in range(8):
        a = k * math.tau / 8
        p.append(box('Arc', (math.cos(a) * 0.66, math.sin(a) * 0.66, 0.066), (0.36, 0.14, 0.028), MATS['portal'], rot=(0, 0, a)))
    p.append(cyl('Core', (0, 0, 0.07), 0.26, 0.03, MATS['portal'], verts=6))
    for k in range(4):
        a = k * math.tau / 4 + math.tau / 8
        p.append(box('Spoke', (math.cos(a) * 0.99, math.sin(a) * 0.99, 0.065), (0.2, 0.09, 0.026), MATS['portal'], rot=(0, 0, a)))
    return finalize(p, 'Kit_ExitPad', pos, recalc=False)


# ---------------------------------------------------------------- PROPS
def make_crystal(pos):
    p = []
    p.append(crystal(0.28, 3.4, (0, 0, 0), rot=(0.08, 0.05, 0.2)))
    p.append(crystal(0.18, 2.8, (0.3, 0.08, 0), rot=(0.15, 0.3, 0.6)))
    p.append(crystal(0.16, 2.5, (-0.24, 0.18, 0), rot=(-0.2, -0.25, 1.1)))
    p.append(crystal(0.1, 2.1, (0.06, -0.28, 0), rot=(0.3, 0.1, 0.3)))
    return finalize(p, 'Kit_Crystal', pos)


def make_brazier(pos):
    p = []
    p.append(cyl('Foot', (0, 0, 0.1), 0.56, 0.2, MATS['metal'], verts=8, bevel=0.035, rot=(0, 0, math.pi / 8)))
    p.append(cyl('Stem', (0, 0, 0.6), 0.3, 0.82, MATS['metal'], verts=8, radius2=0.21, rot=(0, 0, math.pi / 8)))
    p.append(cyl('Collar', (0, 0, 0.55), 0.36, 0.12, MATS['metal'], verts=8, rot=(0, 0, math.pi / 8)))
    p.append(cyl('Bowl', (0, 0, 1.12), 0.22, 0.42, MATS['metal'], verts=8, radius2=0.62, rot=(0, 0, math.pi / 8)))
    p.append(cyl('Rim', (0, 0, 1.36), 0.7, 0.1, MATS['metal'], verts=8, radius2=0.66, rot=(0, 0, math.pi / 8)))
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        p.append(box('Claw', (math.cos(a) * 0.58, math.sin(a) * 0.58, 1.42), (0.14, 0.18, 0.38), MATS['metal'], rot=(0, 0, a), bevel=0.03))
    return finalize(p, 'Kit_Brazier', pos)


def make_brazier_glow(pos):
    p = []
    p.append(ico('Coals', (0, 0, 1.37), 0.42, MATS['accent'], subdiv=1, scale=(1, 1, 0.42)))
    p.append(crystal(0.17, 2.4, (0.04, 0.02, 0.06), rot=(0.1, 0.1, 0.4)))
    p.append(crystal(0.1, 2.0, (-0.24, 0.14, 0.06), rot=(-0.2, 0.3, 0.8)))
    return finalize(p, 'Kit_BrazierGlow', pos)


def make_rubble(pos):
    p = []
    p.append(ico('RockA', (0, 0, 0.16), 0.3, MATS['wall'], subdiv=0, scale=(1.2, 0.9, 0.65), rot=(0.3, 0.2, 0.4)))
    p.append(ico('RockB', (0.35, 0.18, 0.1), 0.19, MATS['wall'], subdiv=0, scale=(1.0, 1.3, 0.6), rot=(0.2, 0.5, 0.1)))
    p.append(ico('RockC', (-0.26, -0.22, 0.09), 0.16, MATS['wall'], subdiv=0, scale=(1.1, 0.8, 0.7), rot=(0.1, 0.2, 0.9)))
    return finalize(p, 'Kit_Rubble', pos)


builders = [
    make_floor_a, make_floor_b, make_floor_c, make_floor_inlay,
    make_wall, make_wall_glow, make_post,
    make_cover_low, make_cover_accent, make_cover_tall, make_cover_tall_accent,
    make_gate_frame, make_gate_glow, make_pad_base, make_start_pad, make_exit_pad,
    make_crystal, make_brazier, make_brazier_glow, make_rubble,
]
# Spread modules over a grid in the editable .blend; glTF keeps local vertex data intact.
for i, fn in enumerate(builders):
    col = i % 5
    row = i // 5
    mods.append(fn((col * 5.0, row * 5.0, 0.0)))

total_tris = 0
for m in mods:
    m.data.calc_loop_triangles()
    total_tris += len(m.data.loop_triangles)
    print('MODULE', m.name, len(m.data.loop_triangles), 'tris', [mt.name for mt in m.data.materials])
print('KIT TOTAL TRIS (unique)', total_tris)
C.save_blend(os.path.join(ROOT, 'tools', 'blender', 'source', 'level_kit.blend'))
C.export_glb(os.path.join(OUT, 'level_kit.glb'), mods)
