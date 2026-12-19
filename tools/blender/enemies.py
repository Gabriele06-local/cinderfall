"""Enemy models: Cinder Hound (stalker), Ember Warden (ranged), Magma Colossus (brute).
All enemies face Blender -Y, which becomes +Z in glTF / Three.js (Object3D.lookAt)."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector
import common as C
from common import get_mat, box, cyl, ico, octa, create_mesh, join

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'models')
rng = random.Random(42)


def mats():
    return {
        'obsidian': get_mat('Enemy_Obsidian', '#14121b', 0.42, 0.46),
        'plate': get_mat('Enemy_Plate', '#2c2637', 0.5, 0.42),
        'brass': get_mat('Enemy_Brass', '#9c6b3e', 0.86, 0.3),
        'ember': get_mat('Enemy_Ember', '#ff7a2b', 0.0, 0.3, '#ff4b0b', 7.5),
        'hot': get_mat('Enemy_EmberHot', '#ffd68a', 0.0, 0.25, '#ff8c22', 12.0),
        'ash': get_mat('Enemy_Ash', '#342c33', 0.08, 0.86),
    }


def limb(name, p0, p1, r0, r1, mat, sides=4, twist=0.0):
    """A tapered low-poly limb between two points."""
    a, b = Vector(p0), Vector(p1)
    v = b - a
    length = v.length
    obj = cyl(name, (0, 0, 0), r0, length, mat, verts=sides, radius2=r1)
    obj.location = (a + b) * 0.5
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(v.normalized())
    return obj


def empty(name):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    return e


def attach(child, root):
    child.parent = root
    return child


# =================================================================== STALKER
def build_stalker():
    C.reset_scene()
    M = mats()
    parts = []
    # core body
    parts.append(ico('Torso', (0, 0.02, 1.03), 0.5, M['obsidian'], subdiv=1, scale=(0.72, 1.18, 0.68)))
    parts.append(ico('Chest', (0, -0.42, 1.02), 0.4, M['plate'], subdiv=1, scale=(1.02, 0.95, 1.0)))
    parts.append(ico('Hips', (0, 0.46, 0.99), 0.34, M['obsidian'], subdiv=1, scale=(0.94, 1.05, 0.95)))
    # shoulder shards
    for s in (-1, 1):
        parts.append(octa('ShoulderShard', (s * 0.35, -0.34, 1.2), 0.28, M['plate'],
                          scale=(0.62, 0.72, 1.55), rot=(1.82, 0.18 * s, 0.25 * s)))
        parts.append(octa('ShoulderEdge', (s * 0.43, -0.12, 1.15), 0.14, M['obsidian'],
                          scale=(0.55, 0.55, 1.5), rot=(1.5, 0.35 * s, 0.2 * s)))
    # head
    parts.append(ico('Head', (0, -0.96, 1.22), 0.27, M['plate'], subdiv=1, scale=(1.05, 1.16, 0.86)))
    parts.append(octa('Snout', (0, -1.17, 1.14), 0.2, M['obsidian'], scale=(0.92, 0.72, 1.45), rot=(1.57, 0, 0)))
    parts.append(ico('Jaw', (0, -1.13, 1.01), 0.17, M['ash'], subdiv=1, scale=(1.1, 1.15, 0.52)))
    for s in (-1, 1):
        # mandibles
        parts.append(limb('Mandible', (s * 0.13, -1.05, 1.05), (s * 0.24, -1.33, 0.91), 0.06, 0.02, M['obsidian'], 4))
        # eyes
        parts.append(octa('Eye', (s * 0.145, -1.2, 1.25), 0.07, M['hot'], scale=(1.25, 0.65, 0.78), rot=(0.12, 0, s * 0.25)))
        # brows
        parts.append(box('Brow', (s * 0.15, -1.14, 1.34), (0.24, 0.1, 0.075), M['obsidian'],
                         rot=(0.25, s * -0.25, s * -0.25), bevel=0.02))
        # curved horns
        parts.append(limb('Horn', (s * 0.19, -0.9, 1.38), (s * 0.27, -0.72, 1.7), 0.1, 0.025, M['obsidian'], 4))
        parts.append(octa('HornTip', (s * 0.28, -0.69, 1.77), 0.055, M['ember'], scale=(0.8, 0.8, 1.5), rot=(-0.55, 0.2 * s, 0)))
        # cheek plate
        parts.append(box('Cheek', (s * 0.22, -1.0, 1.14), (0.075, 0.24, 0.16), M['plate'],
                         rot=(0.3, 0, s * 0.25), bevel=0.02))
    # dorsal crystal ridge
    ridge = [(-0.64, 1.42, 0.16, 0.62, 'hot'), (-0.38, 1.45, 0.2, 0.8, 'ember'), (-0.08, 1.45, 0.18, 0.74, 'hot'),
             (0.22, 1.41, 0.15, 0.62, 'ember'), (0.48, 1.34, 0.13, 0.5, 'hot')]
    for i, (y, z, r, h, m) in enumerate(ridge):
        parts.append(octa(f'Spike_{i}', (0, y, z), r, M[m], scale=(0.8, 0.8, h / (r * 2)), rot=(-0.35, 0, 0)))
        if i < 4:
            for s in (-1, 1):
                parts.append(octa(f'SpikeSide_{i}_{s}', (s * 0.17, y + 0.08, z - 0.08), 0.1, M['obsidian'],
                                  scale=(0.7, 0.7, 1.9), rot=(-0.45, s * 0.35, 0)))
    # molten flank fissures
    for s in (-1, 1):
        for i, (y, z, l, rz) in enumerate([(-0.36, 1.07, 0.27, 0.45), (-0.08, 1.02, 0.23, -0.2), (0.22, 1.02, 0.2, 0.3)]):
            parts.append(box(f'Fissure_{s}_{i}', (s * 0.335, y, z), (0.055, l, 0.075), M['hot'] if i != 1 else M['ember'],
                             rot=(0.1, 0, rz)))
    # throat ember
    parts.append(box('Throat', (0, -0.79, 0.98), (0.13, 0.12, 0.16), M['ember'], rot=(0.25, 0, 0)))
    # tail shards
    parts.append(octa('Tail1', (0, 0.8, 1.1), 0.17, M['obsidian'], scale=(0.6, 0.6, 1.35), rot=(-1.05, 0, 0)))
    parts.append(octa('Tail2', (0, 1.06, 1.27), 0.12, M['plate'], scale=(0.6, 0.6, 1.3), rot=(-1.25, 0, 0)))
    parts.append(octa('TailTip', (0, 1.28, 1.42), 0.085, M['hot'], scale=(0.65, 0.65, 1.45), rot=(-1.35, 0, 0)))
    # belly ember strip
    parts.append(box('BellyGlow', (0, 0.06, 0.73), (0.13, 0.52, 0.06), M['ember'], rot=(0.05, 0, 0)))

    root = empty('Stalker')
    body = join(parts, 'Hound_Body')
    C.set_origin(body, (0, 0, 0))
    attach(body, root)

    # animated legs (pivot at hips)
    legs = [('Leg_FL', -1, True), ('Leg_FR', 1, True), ('Leg_BL', -1, False), ('Leg_BR', 1, False)]
    for name, s, front in legs:
        hip = Vector((s * 0.33, -0.42 if front else 0.44, 1.0))
        lp = []
        knee = Vector((s * 0.12, -0.12 if front else 0.1, -0.38))
        foot = Vector((s * 0.08, -0.27 if front else 0.2, -0.97))
        lp.append(limb('Thigh', (0, 0, 0), knee, 0.15, 0.085, M['obsidian'], 4, 0.3))
        lp.append(ico('Knee', knee, 0.125, M['plate'], subdiv=0, scale=(0.9, 1.05, 0.95)))
        lp.append(limb('Shin', knee, foot, 0.085, 0.035, M['obsidian'], 4, 0.3))
        # split claw toes
        lp.append(limb('ClawA', foot, foot + Vector((s * 0.06, -0.17, -0.015)), 0.045, 0.012, M['obsidian'], 3))
        lp.append(limb('ClawB', foot, foot + Vector((-s * 0.045, -0.15, -0.015)), 0.04, 0.012, M['obsidian'], 3))
        leg = join(lp, name)
        C.set_origin(leg, (0, 0, 0))
        leg.location = hip
        attach(leg, root)

    C.export_glb(os.path.join(OUT, 'enemy_stalker.glb'), [root])


# =================================================================== WARDEN
def build_warden():
    C.reset_scene()
    M = mats()
    parts = []
    # floating tapered body
    parts.append(cyl('CoreBody', (0, 0, 2.14), 0.1, 2.36, M['obsidian'], verts=6, radius2=0.86, rot=(0, 0, math.pi / 6)))
    # hood
    parts.append(ico('Hood', (0, 0.02, 2.78), 0.72, M['plate'], subdiv=1, scale=(1.08, 1.0, 0.8)))
    parts.append(ico('Mantle', (0, 0.05, 2.3), 0.66, M['obsidian'], subdiv=1, scale=(1.05, 0.88, 0.58)))
    # shoulder shards + ember tips
    for s in (-1, 1):
        parts.append(octa('Pauldron', (s * 0.82, 0.06, 2.62), 0.24, M['plate'], scale=(0.75, 0.85, 1.9), rot=(0.05, s * 0.62, 0.1)))
        parts.append(octa('PauldronGlow', (s * 1.03, 0.04, 3.12), 0.085, M['ember'], scale=(0.7, 0.7, 1.6), rot=(0.0, s * 0.62, 0)))
        parts.append(box('PauldronTrim', (s * 0.73, 0.04, 2.45), (0.16, 0.65, 0.22), M['brass'],
                         rot=(0, s * 0.4, 0), bevel=0.04))
    # mask plate + giant ember eye
    parts.append(cyl('MaskPlate', (0, -0.62, 2.58), 0.47, 0.2, M['plate'], verts=6, radius2=0.35, rot=(math.pi / 2, 0, 0)))
    parts.append(cyl('MaskEyeRing', (0, -0.76, 2.58), 0.26, 0.12, M['brass'], verts=8, rot=(math.pi / 2, 0, 0)))
    parts.append(octa('MaskEye', (0, -0.84, 2.58), 0.17, M['hot'], scale=(1.0, 0.55, 1.65), rot=(0, 0, 0)))
    for s in (-1, 1):
        parts.append(box('BrowSlit', (s * 0.27, -0.73, 2.85), (0.25, 0.07, 0.055), M['ember'],
                         rot=(0, s * 0.38, 0), bevel=0.015))
        parts.append(box('CheekRune', (s * 0.31, -0.6, 2.35), (0.055, 0.09, 0.26), M['ember'],
                         rot=(0.2, 0, s * -0.35)))
    # lower jaw / mask point
    parts.append(octa('MaskChin', (0, -0.66, 2.2), 0.18, M['obsidian'], scale=(0.78, 0.65, 1.25)))
    # crown blades
    crown = [(-0.58, 0.03, 3.16, 0.66, 0.42), (-0.3, 0.1, 3.32, 0.84, 0.18), (0.0, 0.12, 3.38, 1.02, 0.0),
             (0.3, 0.1, 3.32, 0.84, -0.18), (0.58, 0.03, 3.16, 0.66, -0.42)]
    for i, (x, y, z, h, ry) in enumerate(crown):
        parts.append(octa(f'Crown_{i}', (x, y, z + h * 0.35), 0.12, M['plate'] if i % 2 == 0 else M['obsidian'],
                          scale=(0.78, 0.78, h / 0.24), rot=(-0.16, ry * 0.6, 0)))
        parts.append(octa(f'CrownTip_{i}', (x + ry * 0.35, y + 0.12, z + h * 0.92), 0.052, M['hot'],
                          scale=(0.75, 0.75, 1.55), rot=(-0.16, ry * 0.6, 0)))
    # brass waist bands
    parts.append(cyl('BandUpper', (0, 0, 2.02), 0.58, 0.13, M['brass'], verts=6, rot=(0, 0, math.pi / 6)))
    parts.append(cyl('BandLower', (0, 0, 1.62), 0.38, 0.11, M['brass'], verts=6, rot=(0, 0, math.pi / 6)))
    # hanging tail shards
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        parts.append(octa(f'Rain_{i}', (math.cos(a) * 0.36, math.sin(a) * 0.36, 1.18), 0.1,
                          M['obsidian'] if i % 2 else M['ember'], scale=(0.7, 0.7, 2.1),
                          rot=(math.sin(a) * 0.25, -math.cos(a) * 0.25, 0)))
    # front body runes
    for i, (z, w) in enumerate([(1.95, 0.16), (1.8, 0.09), (1.68, 0.13)]):
        parts.append(box(f'Rune_{i}', (0, -0.395 + (1.95 - z) * 0.3, z), (w, 0.07, 0.075), M['ember'], rot=(0.28, 0, 0)))
    # back spine
    for i, z in enumerate([2.1, 2.38, 2.66, 2.95]):
        parts.append(octa(f'BackSpike_{i}', (0, 0.52 - i * 0.05, z), 0.17 - i * 0.02, M['obsidian'] if i % 2 else M['ember'],
                          scale=(0.65, 0.65, 2.1), rot=(-0.5, 0, 0)))

    root = empty('Warden')
    body = join(parts, 'Warden_Body')
    C.set_origin(body, (0, 0, 0))
    attach(body, root)

    # orbiting halo ring, pivot = body centre (0,0,2.25)
    rp = []
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        x, y = math.cos(a) * 1.15, math.sin(a) * 1.15
        rp.append(octa(f'RingBlade_{i}', (x, y, 0.0), 0.14, M['hot'], scale=(0.55, 0.55, 2.5), rot=(0, 0, a)))
        rp.append(box(f'RingArm_{i}', (math.cos(a) * 0.82, math.sin(a) * 0.82, 0.0), (0.62, 0.13, 0.07), M['brass'],
                      rot=(0, 0, a), bevel=0.025))
        rp.append(box(f'RingRune_{i}', (math.cos(a) * 0.68, math.sin(a) * 0.68, 0.065), (0.2, 0.07, 0.03), M['ember'],
                      rot=(0, 0, a)))
    ring = join(rp, 'Warden_Ring')
    C.set_origin(ring, (0, 0, 0))
    ring.location = (0, 0, 2.3)
    attach(ring, root)

    C.export_glb(os.path.join(OUT, 'enemy_warden.glb'), [root])


# =================================================================== COLOSSUS
def build_colossus():
    C.reset_scene()
    M = mats()
    parts = []
    # legs / feet (baked)
    for s in (-1, 1):
        parts.append(ico('Thigh', (s * 0.52, 0.02, 1.02), 0.46, M['obsidian'], subdiv=1, scale=(0.86, 1.0, 1.12)))
        parts.append(ico('Shin', (s * 0.58, -0.06, 0.54), 0.36, M['plate'], subdiv=1, scale=(0.9, 0.96, 0.96)))
        parts.append(ico('Foot', (s * 0.63, -0.2, 0.17), 0.34, M['obsidian'], subdiv=1, scale=(1.0, 1.45, 0.55)))
        parts.append(box('ToeCap', (s * 0.63, -0.52, 0.17), (0.48, 0.25, 0.22), M['brass'], bevel=0.06))
        parts.append(box('KneeTrim', (s * 0.6, -0.38, 0.62), (0.34, 0.12, 0.2), M['brass'], bevel=0.04))
        # thigh cracks
        parts.append(box('LegCrack', (s * 0.75, -0.22, 1.06), (0.035, 0.09, 0.34), M['ember'], rot=(0.05, 0.1 * s, 0.15 * s)))
    # waist and torso
    parts.append(ico('Waist', (0, 0, 1.35), 0.56, M['obsidian'], subdiv=1, scale=(1.06, 0.86, 0.82)))
    parts.append(ico('Torso', (0, 0.02, 2.25), 0.95, M['obsidian'], subdiv=1, scale=(1.16, 0.78, 0.94)))
    parts.append(ico('ChestPlate', (0, -0.48, 2.42), 0.67, M['plate'], subdiv=1, scale=(1.13, 0.5, 0.84)))
    parts.append(ico('Belly', (0, -0.22, 1.62), 0.42, M['plate'], subdiv=1, scale=(0.92, 0.62, 0.78)))
    # brass belt
    parts.append(cyl('Belt', (0, 0.0, 1.28), 0.62, 0.17, M['brass'], verts=10))
    parts.append(octa('Buckle', (0, -0.57, 1.28), 0.17, M['ember'], scale=(1.2, 0.6, 1.0)))
    # chest forge cavity: brass ring + molten core
    parts.append(cyl('CoreFrame', (0, -0.76, 2.34), 0.52, 0.2, M['brass'], verts=8, rot=(math.pi / 2, 0, 0)))
    parts.append(ico('CoreSocket', (0, -0.83, 2.34), 0.44, M['obsidian'], subdiv=1, scale=(1, 0.45, 1)))
    parts.append(octa('Core', (0, -0.96, 2.34), 0.32, M['hot'], scale=(1.05, 0.55, 1.35)))
    for i in range(8):
        a = i * math.pi / 4
        parts.append(box('CoreRib', (math.cos(a) * 0.48, -0.88, 2.34 + math.sin(a) * 0.48), (0.16, 0.12, 0.15), M['brass'],
                         rot=(0, -a + math.pi / 2, 0), bevel=0.03))
    # glowing fractures radiating from core
    for (x, z, l, rz) in [(-0.88, 2.55, 0.5, 0.9), (0.86, 2.6, 0.45, -0.8), (-0.74, 1.95, 0.38, -0.5),
                           (0.78, 1.92, 0.44, 0.55), (0.38, 2.86, 0.3, 1.1), (-0.32, 2.88, 0.26, -1.0)]:
        parts.append(box('ChestCrack', (x, -0.66, z), (l, 0.09, 0.085), M['ember'], rot=(0, rz, 0), bevel=0.015))
    # tassets / hanging plates
    for s in (-1, 1):
        parts.append(box('TassetFront', (s * 0.43, -0.4, 0.92), (0.32, 0.18, 0.64), M['plate'],
                         rot=(0.12, s * 0.12, 0), bevel=0.045))
        parts.append(box('TassetTrim', (s * 0.43, -0.5, 0.66), (0.27, 0.06, 0.13), M['brass'],
                         rot=(0.12, s * 0.12, 0), bevel=0.02))
        parts.append(box('TassetSide', (s * 0.7, 0.08, 0.96), (0.16, 0.46, 0.58), M['obsidian'],
                         rot=(0, s * 0.16, 0), bevel=0.04))
    parts.append(box('LoinPlate', (0, -0.43, 0.84), (0.28, 0.15, 0.55), M['obsidian'], rot=(0.14, 0, 0), bevel=0.04))
    # shoulders
    for s in (-1, 1):
        parts.append(ico('Pauldron', (s * 1.03, 0.02, 2.74), 0.63, M['plate'], subdiv=1, scale=(1.02, 1.02, 0.92)))
        parts.append(cyl('PauldronRing', (s * 1.03, 0.0, 2.43), 0.55, 0.15, M['brass'], verts=8, rot=(0, 0, math.pi / 8)))
        parts.append(octa('ShoulderSpike', (s * 1.14, 0.08, 3.28), 0.24, M['obsidian'], scale=(0.8, 0.8, 1.95), rot=(-0.06, s * 0.28, 0)))
        parts.append(octa('ShoulderSpikeGlow', (s * 1.26, 0.1, 3.78), 0.08, M['ember'], scale=(0.7, 0.7, 1.5), rot=(-0.06, s * 0.28, 0)))
        parts.append(octa('ShoulderSpike2', (s * 0.7, 0.3, 3.22), 0.15, M['plate'], scale=(0.75, 0.75, 1.85), rot=(-0.3, s * 0.15, 0)))
        parts.append(box('ShoulderGlow', (s * 1.18, -0.5, 2.66), (0.36, 0.09, 0.1), M['ember'], rot=(0, s * 0.5, 0.15 * s), bevel=0.02))
    # back crystals
    for (x, y, z, r, h, m) in [(0, 0.62, 2.95, 0.26, 1.7, 'obsidian'), (-0.4, 0.55, 2.7, 0.2, 1.5, 'ember'),
                                (0.4, 0.55, 2.7, 0.2, 1.5, 'obsidian'), (0, 0.72, 2.35, 0.22, 1.6, 'ember')]:
        parts.append(octa('BackCrystal', (x, y, z + h * 0.3), r, M[m], scale=(0.75, 0.75, h / (r * 2)), rot=(-0.48, 0, 0)))
    # head
    parts.append(ico('Head', (0, -0.34, 3.14), 0.37, M['obsidian'], subdiv=1, scale=(1.0, 0.98, 0.92)))
    parts.append(box('FacePlate', (0, -0.63, 3.12), (0.48, 0.16, 0.3), M['plate'], rot=(0.1, 0, 0), bevel=0.055))
    parts.append(box('Jaw', (0, -0.56, 2.93), (0.5, 0.3, 0.16), M['brass'], bevel=0.045))
    for s in (-1, 1):
        parts.append(octa('HeadEye', (s * 0.14, -0.72, 3.17), 0.075, M['hot'], scale=(1.35, 0.55, 0.7), rot=(0, 0, -s * 0.18)))
        parts.append(limb('HeadHorn', (s * 0.25, -0.24, 3.38), (s * 0.42, 0.02, 3.82), 0.12, 0.03, M['obsidian'], 4))
        parts.append(octa('HeadHornTip', (s * 0.43, 0.04, 3.88), 0.055, M['ember'], scale=(0.7, 0.7, 1.4)))
    parts.append(box('HeadCrest', (0, -0.28, 3.52), (0.16, 0.32, 0.26), M['ember'], rot=(-0.25, 0, 0), bevel=0.035))

    root = empty('Colossus')
    body = join(parts, 'Colossus_Body')
    C.set_origin(body, (0, 0, 0))
    attach(body, root)

    # arms (pivot at shoulders)
    for name, s in [('Arm_L', -1), ('Arm_R', 1)]:
        ap = []
        shoulder = Vector((s * 1.04, 0.0, 2.58))
        # relative to shoulder pivot; extends down
        ap.append(ico('ArmUpper', (s * 0.18, 0.0, -0.52), 0.43, M['obsidian'], subdiv=1, scale=(0.92, 0.96, 1.34)))
        ap.append(ico('ArmElbow', (s * 0.2, -0.06, -1.04), 0.32, M['plate'], subdiv=1, scale=(0.95, 1.0, 0.9)))
        ap.append(ico('ArmFore', (s * 0.14, -0.12, -1.46), 0.48, M['plate'], subdiv=1, scale=(1.0, 1.05, 1.24)))
        ap.append(ico('ArmFist', (s * 0.08, -0.2, -2.0), 0.5, M['obsidian'], subdiv=1, scale=(1.02, 1.08, 0.9)))
        ap.append(cyl('Bracer', (s * 0.16, -0.12, -1.62), 0.46, 0.17, M['brass'], verts=8, rot=(0, 0, math.pi / 8)))
        # glowing cracks / knuckle forge
        ap.append(octa('FistCore', (s * 0.08, -0.64, -2.0), 0.16, M['hot'], scale=(1.3, 0.55, 0.85)))
        ap.append(box('ForeCrack1', (s * 0.5, -0.42, -1.42), (0.1, 0.1, 0.42), M['ember'], rot=(0, s * -0.12, 0.2 * s)))
        ap.append(box('ForeCrack2', (s * 0.36, -0.56, -1.7), (0.09, 0.1, 0.28), M['ember'], rot=(0, s * 0.4, 0.2 * s)))
        ap.append(box('UpperCrack', (s * 0.54, -0.26, -0.5), (0.08, 0.1, 0.34), M['ember'], rot=(0.1, s * 0.18, 0)))
        # knuckle studs
        for k in range(3):
            ap.append(octa('Knuckle', (s * 0.08 + (k - 1) * 0.24, -0.55, -2.25), 0.09, M['brass'],
                           scale=(0.9, 0.7, 1.0)))
        arm = join(ap, name)
        C.set_origin(arm, (0, 0, 0))
        arm.location = shoulder
        attach(arm, root)

    C.export_glb(os.path.join(OUT, 'enemy_colossus.glb'), [root])


if __name__ == '__main__':
    build_stalker()
    build_warden()
    build_colossus()
    C.save_blend(os.path.join(ROOT, 'tools', 'blender', 'source', 'enemies.blend'))
