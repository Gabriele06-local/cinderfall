"""First-person weapon viewmodels. Barrel points along Blender +Y -> Three.js -Z."""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import common as C
from common import get_mat, box, cyl, ico, octa, create_mesh, join

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'models')


def mats_pulse():
    return {
        'dark': get_mat('Gun_Dark', '#131a26', 0.72, 0.34),
        'metal': get_mat('Gun_Metal', '#58667d', 0.92, 0.26),
        'bronze': get_mat('Gun_Bronze', '#b97a3d', 0.88, 0.3),
        'grip': get_mat('Gun_Grip', '#241b1c', 0.1, 0.84),
        'accent': get_mat('Gun_Cyan', '#76ecff', 0.0, 0.25, '#13c9ff', 8.0),
        'armor': get_mat('Arm_Armor', '#1b2432', 0.5, 0.42),
        'armorTrim': get_mat('Arm_Trim', '#73839b', 0.85, 0.3),
        'glove': get_mat('Arm_Glove', '#17171d', 0.08, 0.86),
    }


def mats_scatter():
    return {
        'dark': get_mat('Scatter_Dark', '#1b1417', 0.66, 0.4),
        'metal': get_mat('Scatter_Metal', '#6a5a52', 0.9, 0.3),
        'bronze': get_mat('Scatter_Bronze', '#c48343', 0.86, 0.3),
        'grip': get_mat('Scatter_Grip', '#261a19', 0.1, 0.86),
        'accent': get_mat('Scatter_Ember', '#ffd089', 0.0, 0.25, '#ff6a1a', 9.0),
        'armor': get_mat('Arm_Armor2', '#231d22', 0.5, 0.44),
        'armorTrim': get_mat('Arm_Trim2', '#c08145', 0.85, 0.32),
        'glove': get_mat('Arm_Glove2', '#16151b', 0.08, 0.86),
    }


def make_arm(M, scale=1.0):
    """Right forearm + armored gauntlet rising from bottom-right of frame."""
    parts = []
    # forearm core (angled up toward the grip)
    parts.append(box('ForearmCore', (0.085, -0.25, -0.175), (0.15, 0.46, 0.145), M['armor'],
                     rot=(0.36, -0.16, 0.0), bevel=0.035))
    # top armor plate
    parts.append(box('ForearmPlate', (0.07, -0.205, -0.088), (0.135, 0.27, 0.055), M['armorTrim'],
                     rot=(0.36, -0.16, 0.0), bevel=0.022))
    parts.append(box('ForearmPlate2', (0.11, -0.29, -0.155), (0.16, 0.13, 0.115), M['armor'],
                     rot=(0.36, -0.16, 0.0), bevel=0.03))
    # glowing strip in gauntlet
    parts.append(box('ArmGlow', (0.035, -0.185, -0.058), (0.022, 0.18, 0.018), M['accent'],
                     rot=(0.36, -0.16, 0.0)))
    # wrist cuff / gauntlet
    parts.append(box('Cuff', (0.032, -0.015, -0.055), (0.115, 0.14, 0.12), M['metal'],
                     rot=(0.18, -0.08, 0.0), bevel=0.025))
    parts.append(box('CuffInset', (0.03, -0.03, 0.006), (0.05, 0.085, 0.018), M['accent'],
                     rot=(0.18, -0.08, 0.0)))
    # gloved hand wrapped around grip
    parts.append(box('Glove', (0.015, 0.012, -0.06), (0.098, 0.105, 0.11), M['glove'],
                     rot=(-0.2, 0, 0), bevel=0.032))
    # knuckle guards
    for k in range(3):
        parts.append(box(f'Knuckle{k}', (0.013, 0.055 + k * 0.001, -0.02 - k * 0.036),
                         (0.106, 0.055, 0.028), M['metal'], rot=(-0.2, 0, 0), bevel=0.01))
    # finger wrap
    parts.append(box('Fingers', (-0.012, 0.035, -0.085), (0.09, 0.075, 0.09), M['glove'],
                     rot=(-0.35, 0, 0), bevel=0.028))
    return parts


def star_pts(r, n, rot=0.0):
    return [(r * math.cos(rot + i * math.pi / n * 2), r * math.sin(rot + i * math.pi / n * 2)) for i in range(n)]


def build_pulse():
    C.reset_scene()
    M = mats_pulse()
    p = []
    # receiver core
    p.append(box('Receiver', (0, 0.17, 0.035), (0.118, 0.46, 0.155), M['dark'], bevel=0.028))
    p.append(box('ReceiverTop', (0, 0.13, 0.122), (0.088, 0.34, 0.05), M['dark'], bevel=0.018))
    p.append(box('SidePlateL', (-0.061, 0.21, 0.04), (0.018, 0.27, 0.095), M['metal'], bevel=0.015))
    p.append(box('SidePlateLite', (-0.072, 0.24, 0.065), (0.012, 0.10, 0.024), M['accent']))
    # forward barrel shroud
    p.append(box('Shroud', (0, 0.50, 0.045), (0.092, 0.27, 0.102), M['dark'], bevel=0.024))
    p.append(box('ShroudTop', (0, 0.50, 0.105), (0.052, 0.22, 0.025), M['metal'], bevel=0.01))
    for side in (-1, 1):
        p.append(box('ShroudRail', (side * 0.052, 0.51, 0.045), (0.022, 0.2, 0.035), M['metal'], bevel=0.01))
        for k in range(4):
            p.append(box(f'Vent{side}{k}', (side * 0.05, 0.43 + k * 0.05, 0.083), (0.02, 0.026, 0.028), M['accent']))
        p.append(box('MuzzleProng', (side * 0.052, 0.68, 0.045), (0.024, 0.14, 0.068), M['metal'],
                     rot=(0, 0, 0), bevel=0.012))
    # barrel + muzzle ring
    p.append(cyl('Barrel', (0, 0.655, 0.045), 0.04, 0.17, M['metal'], verts=10, rot=(math.pi / 2, 0, 0)))
    p.append(cyl('MuzzleRing', (0, 0.735, 0.045), 0.052, 0.07, M['dark'], verts=10, rot=(math.pi / 2, 0, 0), bevel=0.01))
    p.append(cyl('MuzzleGlow', (0, 0.773, 0.045), 0.031, 0.018, M['accent'], verts=10, rot=(math.pi / 2, 0, 0)))
    # top scope + energy cell
    p.append(box('SightBase', (0, 0.19, 0.163), (0.052, 0.15, 0.032), M['metal'], bevel=0.012))
    for side in (-1, 1):
        p.append(box('SightArm', (side * 0.038, 0.165, 0.208), (0.018, 0.03, 0.075), M['metal'], bevel=0.007))
    p.append(box('SightBridge', (0, 0.165, 0.25), (0.094, 0.03, 0.018), M['metal'], bevel=0.007))
    p.append(cyl('SightCell', (0, 0.20, 0.205), 0.024, 0.11, M['accent'], verts=8, rot=(math.pi / 2, 0, 0)))
    # back rail and fins
    p.append(box('RearRail', (0, 0.01, 0.125), (0.06, 0.16, 0.035), M['metal'], bevel=0.012))
    for k in range(3):
        p.append(box(f'Fin{k}', (0, 0.29 + k * 0.055, 0.132), (0.08, 0.028, 0.042), M['metal'], rot=(0.22, 0, 0)))
    # amber charge indicator left side
    p.append(box('AmberCell', (-0.071, 0.14, 0.075), (0.014, 0.055, 0.03), M['bronze']))
    # grip
    p.append(box('Grip', (0, -0.035, -0.065), (0.08, 0.095, 0.205), M['grip'], rot=(-0.26, 0, 0), bevel=0.025))
    p.append(box('TriggerGuard', (0, 0.045, -0.09), (0.035, 0.035, 0.13), M['metal'], rot=(-0.15, 0, 0), bevel=0.01))
    # magazine cell
    p.append(box('Mag', (0, 0.115, -0.075), (0.072, 0.13, 0.235), M['dark'], rot=(-0.18, 0, 0), bevel=0.018))
    p.append(box('MagGlow', (-0.038, 0.118, -0.08), (0.01, 0.07, 0.13), M['accent'], rot=(-0.18, 0, 0)))
    p.append(box('MagBase', (0, 0.095, -0.19), (0.09, 0.15, 0.035), M['metal'], rot=(-0.18, 0, 0), bevel=0.012))
    # stock
    p.append(box('Stock', (0, -0.155, 0.04), (0.072, 0.21, 0.105), M['dark'], bevel=0.022))
    p.append(box('StockPad', (0, -0.265, 0.035), (0.086, 0.045, 0.125), M['grip'], bevel=0.018))
    p.append(box('StockRail', (0, -0.145, 0.098), (0.056, 0.14, 0.02), M['metal'], bevel=0.006))
    # shroud armored cheek plates (left & right, angular)
    p.append(box('CheekL', (-0.063, 0.11, 0.05), (0.02, 0.12, 0.08), M['bronze'], rot=(0, 0, 0), bevel=0.012))
    p.append(box('CheekR', (0.063, 0.11, 0.05), (0.02, 0.12, 0.08), M['bronze'], rot=(0, 0, 0), bevel=0.012))
    # arm
    p += make_arm(M)
    obj = join(p, 'PulseRifle')
    C.set_origin(obj, (0, 0, 0))
    muzzle = bpy.data.objects.new('Muzzle', None)
    muzzle.empty_display_size = 0.05
    bpy.context.scene.collection.objects.link(muzzle)
    muzzle.location = (0, 0.80, 0.045)
    muzzle2 = bpy.data.objects.new('MuzzleSide', None)
    bpy.context.scene.collection.objects.link(muzzle2)
    muzzle2.location = (-0.07, 0.32, 0.06)
    C.export_glb(os.path.join(OUT, 'weapon_pulse.glb'), [obj, muzzle, muzzle2])


def build_scatter():
    C.reset_scene()
    M = mats_scatter()
    p = []
    # chunky receiver
    p.append(box('Receiver', (0, 0.13, 0.03), (0.16, 0.36, 0.18), M['dark'], bevel=0.035))
    p.append(box('ReceiverTop', (0, 0.11, 0.13), (0.115, 0.27, 0.055), M['dark'], bevel=0.02))
    p.append(box('SidePlateL', (-0.083, 0.16, 0.035), (0.022, 0.22, 0.11), M['metal'], bevel=0.018))
    p.append(box('SidePlateLite', (-0.096, 0.18, 0.06), (0.014, 0.09, 0.03), M['accent']))
    p.append(box('SidePlateR', (0.083, 0.16, 0.035), (0.022, 0.22, 0.11), M['bronze'], bevel=0.018))
    # thick forward housing
    p.append(box('Housing', (0, 0.40, 0.045), (0.185, 0.25, 0.145), M['dark'], bevel=0.032))
    p.append(box('HousingTop', (0, 0.40, 0.125), (0.12, 0.2, 0.032), M['bronze'], bevel=0.012))
    p.append(box('HousingUnder', (0, 0.37, -0.035), (0.11, 0.23, 0.03), M['metal'], bevel=0.012))
    for side in (-1, 1):
        p.append(box('SideFin', (side * 0.096, 0.38, 0.045), (0.024, 0.17, 0.085), M['metal'], bevel=0.016))
        p.append(box('SideGlow', (side * 0.11, 0.39, 0.05), (0.012, 0.095, 0.035), M['accent']))
    # triple barrels in triangle
    for bx, bz in ((-0.055, 0.012), (0.055, 0.012), (0.0, 0.082)):
        p.append(cyl('ScBarrel', (bx, 0.61, bz), 0.042, 0.23, M['metal'], verts=10, rot=(math.pi / 2, 0, 0)))
        p.append(cyl('ScMuzzle', (bx, 0.69, bz), 0.052, 0.075, M['dark'], verts=10, rot=(math.pi / 2, 0, 0), bevel=0.01))
        p.append(cyl('ScBore', (bx, 0.731, bz), 0.029, 0.016, M['accent'], verts=10, rot=(math.pi / 2, 0, 0)))
    # muzzle brace
    p.append(box('BraceTop', (0, 0.63, 0.135), (0.17, 0.055, 0.036), M['dark'], bevel=0.014))
    p.append(box('BraceBottom', (0, 0.63, -0.043), (0.17, 0.055, 0.04), M['dark'], bevel=0.014))
    # top drum cell
    p.append(cyl('Drum', (0, 0.19, 0.19), 0.078, 0.15, M['dark'], verts=12, rot=(0, math.pi / 2, 0), bevel=0.012))
    p.append(cyl('DrumCore', (0, 0.19, 0.19), 0.083, 0.047, M['accent'], verts=12, rot=(0, math.pi / 2, 0)))
    p.append(cyl('DrumCapL', (-0.082, 0.19, 0.19), 0.088, 0.025, M['bronze'], verts=12, rot=(0, math.pi / 2, 0)))
    p.append(cyl('DrumCapR', (0.082, 0.19, 0.19), 0.088, 0.025, M['bronze'], verts=12, rot=(0, math.pi / 2, 0)))
    # drum bracket
    p.append(box('DrumBracket', (0, 0.19, 0.132), (0.075, 0.15, 0.04), M['metal'], bevel=0.012))
    # grip and trigger guard
    p.append(box('Grip', (0, -0.035, -0.075), (0.09, 0.105, 0.21), M['grip'], rot=(-0.27, 0, 0), bevel=0.028))
    p.append(box('TriggerGuard', (0, 0.04, -0.105), (0.04, 0.04, 0.13), M['metal'], rot=(-0.15, 0, 0), bevel=0.012))
    # extra shells on side (three glowing cells)
    for k in range(3):
        p.append(cyl('Shell', (-0.1, 0.105 + k * 0.045, -0.02), 0.02, 0.075, M['accent'], verts=8, rot=(0.15, 0, 0)))
    # stock
    p.append(box('Stock', (0, -0.17, 0.035), (0.095, 0.23, 0.125), M['dark'], rot=(0.06, 0, 0), bevel=0.03))
    p.append(box('StockPad', (0, -0.29, 0.025), (0.11, 0.05, 0.15), M['grip'], bevel=0.02))
    p.append(box('StockTrim', (0, -0.15, 0.095), (0.07, 0.14, 0.026), M['bronze'], bevel=0.008))
    # arm
    p += make_arm(M, 1.05)
    obj = join(p, 'ScatterBlaster')
    C.set_origin(obj, (0, 0, 0))
    muzzle = bpy.data.objects.new('Muzzle', None)
    bpy.context.scene.collection.objects.link(muzzle)
    muzzle.location = (0, 0.78, 0.045)
    muzzle2 = bpy.data.objects.new('MuzzleSide', None)
    bpy.context.scene.collection.objects.link(muzzle2)
    muzzle2.location = (-0.09, 0.27, 0.03)
    C.export_glb(os.path.join(OUT, 'weapon_scatter.glb'), [obj, muzzle, muzzle2])


if __name__ == '__main__':
    build_pulse()
    build_scatter()
    C.save_blend(os.path.join(ROOT, 'tools', 'blender', 'source', 'weapons.blend'))
