"""First-person weapon viewmodels for CINDERFALL.
Barrel points along Blender +Y, which becomes -Z in Three.js (camera forward).
Assets: Assault Rifle, Shotgun, Sniper Rifle. Each carries a Muzzle/MuzzleSide helper empty.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import common as C
from common import get_mat, box, cyl, ico, octa, create_mesh, join

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'models')


def mats_rifle():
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


def mats_shotgun():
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


def mats_sniper():
    return {
        'dark': get_mat('Gun_Dark', '#131a26', 0.72, 0.34),
        'metal': get_mat('Gun_Metal', '#58667d', 0.92, 0.26),
        'bronze': get_mat('Gun_Bronze', '#b97a3d', 0.88, 0.3),
        'grip': get_mat('Gun_Grip', '#241b1c', 0.1, 0.84),
        'accent': get_mat('Gun_Cyan', '#76ecff', 0.0, 0.25, '#13c9ff', 8.0),
        'lens': get_mat('Gun_Lens', '#d9fbff', 0.0, 0.15, '#71e8ff', 9.0),
        'armor': get_mat('Arm_Armor', '#1b2432', 0.5, 0.42),
        'armorTrim': get_mat('Arm_Trim', '#73839b', 0.85, 0.3),
        'glove': get_mat('Arm_Glove', '#17171d', 0.08, 0.86),
    }


def make_arm(M):
    """Right forearm + armored gauntlet rising from bottom-right of frame."""
    parts = []
    parts.append(box('ForearmCore', (0.085, -0.25, -0.175), (0.15, 0.46, 0.145), M['armor'],
                     rot=(0.36, -0.16, 0.0), bevel=0.035))
    parts.append(box('ForearmPlate', (0.07, -0.205, -0.088), (0.135, 0.27, 0.055), M['armorTrim'],
                     rot=(0.36, -0.16, 0.0), bevel=0.022))
    parts.append(box('ForearmPlate2', (0.11, -0.29, -0.155), (0.16, 0.13, 0.115), M['armor'],
                     rot=(0.36, -0.16, 0.0), bevel=0.03))
    parts.append(box('ArmGlow', (0.035, -0.185, -0.058), (0.022, 0.18, 0.018), M['accent'],
                     rot=(0.36, -0.16, 0.0)))
    parts.append(box('Cuff', (0.032, -0.015, -0.055), (0.115, 0.14, 0.12), M['metal'],
                     rot=(0.18, -0.08, 0.0), bevel=0.025))
    parts.append(box('CuffInset', (0.03, -0.03, 0.006), (0.05, 0.085, 0.018), M['accent'],
                     rot=(0.18, -0.08, 0.0)))
    parts.append(box('Glove', (0.015, 0.012, -0.06), (0.098, 0.105, 0.11), M['glove'],
                     rot=(-0.2, 0, 0), bevel=0.032))
    for k in range(3):
        parts.append(box(f'Knuckle{k}', (0.013, 0.055 + k * 0.001, -0.02 - k * 0.036),
                         (0.106, 0.055, 0.028), M['metal'], rot=(-0.2, 0, 0), bevel=0.01))
    parts.append(box('Fingers', (-0.012, 0.035, -0.085), (0.09, 0.075, 0.09), M['glove'],
                     rot=(-0.35, 0, 0), bevel=0.028))
    return parts


def _empty(name, loc):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.location = loc
    return e


# =================================================================== ASSAULT RIFLE
def build_assault():
    C.reset_scene()
    M = mats_rifle()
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
        p.append(box('MuzzleProng', (side * 0.052, 0.68, 0.045), (0.024, 0.14, 0.068), M['metal'], bevel=0.012))
    # barrel + muzzle ring
    p.append(cyl('Barrel', (0, 0.655, 0.045), 0.04, 0.17, M['metal'], verts=10, rot=(math.pi / 2, 0, 0)))
    p.append(cyl('MuzzleRing', (0, 0.735, 0.045), 0.052, 0.07, M['dark'], verts=10, rot=(math.pi / 2, 0, 0), bevel=0.01))
    p.append(cyl('MuzzleGlow', (0, 0.773, 0.045), 0.031, 0.018, M['accent'], verts=10, rot=(math.pi / 2, 0, 0)))
    # top sight + energy cell
    p.append(box('SightBase', (0, 0.19, 0.163), (0.052, 0.15, 0.032), M['metal'], bevel=0.012))
    for side in (-1, 1):
        p.append(box('SightArm', (side * 0.038, 0.165, 0.208), (0.018, 0.03, 0.075), M['metal'], bevel=0.007))
    p.append(box('SightBridge', (0, 0.165, 0.25), (0.094, 0.03, 0.018), M['metal'], bevel=0.007))
    p.append(cyl('SightCell', (0, 0.20, 0.205), 0.024, 0.11, M['accent'], verts=8, rot=(math.pi / 2, 0, 0)))
    # rear rail and fins
    p.append(box('RearRail', (0, 0.01, 0.125), (0.06, 0.16, 0.035), M['metal'], bevel=0.012))
    for k in range(3):
        p.append(box(f'Fin{k}', (0, 0.29 + k * 0.055, 0.132), (0.08, 0.028, 0.042), M['metal'], rot=(0.22, 0, 0)))
    p.append(box('AmberCell', (-0.071, 0.14, 0.075), (0.014, 0.055, 0.03), M['bronze']))
    # grip + trigger + magazine
    p.append(box('Grip', (0, -0.035, -0.065), (0.08, 0.095, 0.205), M['grip'], rot=(-0.26, 0, 0), bevel=0.025))
    p.append(box('TriggerGuard', (0, 0.045, -0.09), (0.035, 0.035, 0.13), M['metal'], rot=(-0.15, 0, 0), bevel=0.01))
    p.append(box('Mag', (0, 0.115, -0.075), (0.072, 0.13, 0.235), M['dark'], rot=(-0.18, 0, 0), bevel=0.018))
    p.append(box('MagGlow', (-0.038, 0.118, -0.08), (0.01, 0.07, 0.13), M['accent'], rot=(-0.18, 0, 0)))
    p.append(box('MagBase', (0, 0.095, -0.19), (0.09, 0.15, 0.035), M['metal'], rot=(-0.18, 0, 0), bevel=0.012))
    # stock
    p.append(box('Stock', (0, -0.155, 0.04), (0.072, 0.21, 0.105), M['dark'], bevel=0.022))
    p.append(box('StockPad', (0, -0.265, 0.035), (0.086, 0.045, 0.125), M['grip'], bevel=0.018))
    p.append(box('StockRail', (0, -0.145, 0.098), (0.056, 0.14, 0.02), M['metal'], bevel=0.006))
    p.append(box('CheekL', (-0.063, 0.11, 0.05), (0.02, 0.12, 0.08), M['bronze'], bevel=0.012))
    p.append(box('CheekR', (0.063, 0.11, 0.05), (0.02, 0.12, 0.08), M['bronze'], bevel=0.012))
    # underbarrel angular blade (distinct silhouette)
    p.append(box('UnderBlade', (0, 0.53, -0.02), (0.05, 0.22, 0.045), M['metal'], rot=(0.1, 0, 0), bevel=0.012))
    # arm
    p += make_arm(M)
    obj = join(p, 'AssaultRifle')
    C.set_origin(obj, (0, 0, 0))
    muzzle = _empty('Muzzle', (0, 0.80, 0.045))
    muzzle2 = _empty('MuzzleSide', (-0.07, 0.32, 0.06))
    C.export_glb(os.path.join(OUT, 'weapon_assault.glb'), [obj, muzzle, muzzle2])


# =================================================================== SHOTGUN
def build_shotgun():
    C.reset_scene()
    M = mats_shotgun()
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
    # triple barrels
    for bx, bz in ((-0.055, 0.012), (0.055, 0.012), (0.0, 0.082)):
        p.append(cyl('ScBarrel', (bx, 0.61, bz), 0.042, 0.23, M['metal'], verts=10, rot=(math.pi / 2, 0, 0)))
        p.append(cyl('ScMuzzle', (bx, 0.69, bz), 0.052, 0.075, M['dark'], verts=10, rot=(math.pi / 2, 0, 0), bevel=0.01))
        p.append(cyl('ScBore', (bx, 0.731, bz), 0.029, 0.016, M['accent'], verts=10, rot=(math.pi / 2, 0, 0)))
    p.append(box('BraceTop', (0, 0.63, 0.135), (0.17, 0.055, 0.036), M['dark'], bevel=0.014))
    p.append(box('BraceBottom', (0, 0.63, -0.043), (0.17, 0.055, 0.04), M['dark'], bevel=0.014))
    # top drum cell
    p.append(cyl('Drum', (0, 0.19, 0.19), 0.078, 0.15, M['dark'], verts=12, rot=(0, math.pi / 2, 0), bevel=0.012))
    p.append(cyl('DrumCore', (0, 0.19, 0.19), 0.083, 0.047, M['accent'], verts=12, rot=(0, math.pi / 2, 0)))
    p.append(cyl('DrumCapL', (-0.082, 0.19, 0.19), 0.088, 0.025, M['bronze'], verts=12, rot=(0, math.pi / 2, 0)))
    p.append(cyl('DrumCapR', (0.082, 0.19, 0.19), 0.088, 0.025, M['bronze'], verts=12, rot=(0, math.pi / 2, 0)))
    p.append(box('DrumBracket', (0, 0.19, 0.132), (0.075, 0.15, 0.04), M['metal'], bevel=0.012))
    # grip + trigger + shells
    p.append(box('Grip', (0, -0.035, -0.075), (0.09, 0.105, 0.21), M['grip'], rot=(-0.27, 0, 0), bevel=0.028))
    p.append(box('TriggerGuard', (0, 0.04, -0.105), (0.04, 0.04, 0.13), M['metal'], rot=(-0.15, 0, 0), bevel=0.012))
    for k in range(3):
        p.append(cyl('Shell', (-0.1, 0.105 + k * 0.045, -0.02), 0.02, 0.075, M['accent'], verts=8, rot=(0.15, 0, 0)))
    # stock
    p.append(box('Stock', (0, -0.17, 0.035), (0.095, 0.23, 0.125), M['dark'], rot=(0.06, 0, 0), bevel=0.03))
    p.append(box('StockPad', (0, -0.29, 0.025), (0.11, 0.05, 0.15), M['grip'], bevel=0.02))
    p.append(box('StockTrim', (0, -0.15, 0.095), (0.07, 0.14, 0.026), M['bronze'], bevel=0.008))
    # pump under housing (iconic shotgun silhouette)
    p.append(box('Pump', (0, 0.46, -0.075), (0.135, 0.25, 0.075), M['grip'], bevel=0.026))
    for k in range(4):
        p.append(box('PumpRib', (0, 0.37 + k * 0.058, -0.116), (0.14, 0.026, 0.022), M['metal'], bevel=0.006))
    p += make_arm(M)
    obj = join(p, 'Shotgun')
    C.set_origin(obj, (0, 0, 0))
    muzzle = _empty('Muzzle', (0, 0.78, 0.045))
    muzzle2 = _empty('MuzzleSide', (-0.09, 0.27, 0.03))
    C.export_glb(os.path.join(OUT, 'weapon_shotgun.glb'), [obj, muzzle, muzzle2])


# =================================================================== SNIPER RIFLE
def build_sniper():
    C.reset_scene()
    M = mats_sniper()
    p = []
    # precision receiver
    p.append(box('Receiver', (0, 0.17, 0.035), (0.1, 0.5, 0.15), M['dark'], bevel=0.03))
    p.append(box('ReceiverTop', (0, 0.12, 0.135), (0.072, 0.36, 0.05), M['dark'], bevel=0.018))
    p.append(box('SidePlateL', (-0.055, 0.2, 0.04), (0.018, 0.3, 0.1), M['metal'], bevel=0.016))
    p.append(box('SideInlay', (-0.066, 0.24, 0.065), (0.012, 0.14, 0.026), M['bronze'], bevel=0.008))
    p.append(box('SideGlow', (-0.066, 0.09, 0.045), (0.01, 0.07, 0.022), M['accent']))
    p.append(box('SidePlateR', (0.055, 0.2, 0.04), (0.018, 0.3, 0.1), M['metal'], bevel=0.016))
    # angular forend
    p.append(box('Forend', (0, 0.5, 0.03), (0.09, 0.3, 0.095), M['dark'], bevel=0.024))
    p.append(box('ForendTop', (0, 0.5, 0.09), (0.058, 0.25, 0.026), M['metal'], bevel=0.01))
    for side in (-1, 1):
        p.append(box('ForendPlate', (side * 0.052, 0.5, 0.03), (0.022, 0.21, 0.06), M['bronze'], bevel=0.012))
        for k in range(3):
            p.append(box(f'ForeVent{side}{k}', (side * 0.05, 0.42 + k * 0.065, 0.064), (0.018, 0.032, 0.02), M['accent']))
    # long precision barrel
    p.append(cyl('BarrelBase', (0, 0.72, 0.04), 0.038, 0.26, M['dark'], verts=10, rot=(math.pi / 2, 0, 0)))
    p.append(cyl('Barrel', (0, 0.93, 0.04), 0.026, 0.44, M['metal'], verts=10, rot=(math.pi / 2, 0, 0)))
    for k in range(3):
        p.append(cyl('BarrelBand', (0, 0.8 + k * 0.075, 0.04), 0.032, 0.024, M['bronze'], verts=10, rot=(math.pi / 2, 0, 0)))
    # large muzzle brake
    p.append(box('Brake', (0, 1.13, 0.04), (0.115, 0.16, 0.095), M['dark'], bevel=0.022))
    p.append(box('BrakeTop', (0, 1.13, 0.095), (0.07, 0.11, 0.025), M['metal'], bevel=0.01))
    for side in (-1, 1):
        for k in range(3):
            p.append(box(f'BrakePort{side}{k}', (side * 0.058, 1.08 + k * 0.048, 0.04), (0.016, 0.026, 0.05), M['bronze']))
    p.append(cyl('Bore', (0, 1.215, 0.04), 0.028, 0.02, M['accent'], verts=10, rot=(math.pi / 2, 0, 0)))
    # folded bipod under barrel
    for side in (-1, 1):
        p.append(box('BipodLeg', (side * 0.038, 0.86, -0.035), (0.022, 0.34, 0.028), M['metal'], rot=(-0.08, 0, 0), bevel=0.008))
        p.append(ico('BipodFoot', (side * 0.038, 1.02, -0.07), 0.026, M['grip'], subdiv=0, scale=(1, 1, 0.8)))
    p.append(box('BipodMount', (0, 0.7, -0.025), (0.1, 0.06, 0.045), M['metal'], bevel=0.012))
    # scope: long tube, bells, rings, turrets, glowing lenses
    p.append(cyl('ScopeTube', (0, 0.22, 0.225), 0.05, 0.36, M['dark'], verts=12, rot=(math.pi / 2, 0, 0)))
    p.append(cyl('ScopeFrontBell', (0, 0.45, 0.225), 0.066, 0.12, M['dark'], verts=12, radius2=0.056, rot=(math.pi / 2, 0, 0), bevel=0.008))
    p.append(cyl('ScopeFrontRing', (0, 0.512, 0.225), 0.072, 0.03, M['metal'], verts=12, rot=(math.pi / 2, 0, 0)))
    p.append(cyl('ScopeLensFront', (0, 0.516, 0.225), 0.057, 0.012, M['lens'], verts=12, rot=(math.pi / 2, 0, 0)))
    p.append(cyl('ScopeRearBell', (0, -0.02, 0.225), 0.058, 0.1, M['dark'], verts=12, radius2=0.046, rot=(math.pi / 2, 0, 0), bevel=0.008))
    p.append(cyl('ScopeLensRear', (0, -0.074, 0.225), 0.044, 0.012, M['lens'], verts=12, rot=(math.pi / 2, 0, 0)))
    p.append(cyl('ScopeEyeCup', (0, -0.07, 0.225), 0.056, 0.055, M['grip'], verts=12, rot=(math.pi / 2, 0, 0)))
    for y in (0.1, 0.33):
        p.append(box('ScopeRing', (0, y, 0.165), (0.075, 0.04, 0.09), M['metal'], bevel=0.012))
    p.append(cyl('ScopeTurretTop', (0, 0.22, 0.292), 0.028, 0.06, M['metal'], verts=8))
    p.append(cyl('ScopeTurretSide', (0.066, 0.22, 0.225), 0.022, 0.045, M['bronze'], verts=8, rot=(0, math.pi / 2, 0)))
    # receiver iron-sight stub + rail
    p.append(box('TopRail', (0, 0.13, 0.126), (0.052, 0.3, 0.024), M['metal'], bevel=0.008))
    # magazine, trigger guard, grip
    p.append(box('Grip', (0, -0.045, -0.07), (0.082, 0.1, 0.21), M['grip'], rot=(-0.28, 0, 0), bevel=0.026))
    p.append(box('TriggerGuard', (0, 0.045, -0.095), (0.036, 0.036, 0.135), M['metal'], rot=(-0.15, 0, 0), bevel=0.01))
    p.append(box('Mag', (0, 0.13, -0.07), (0.07, 0.16, 0.2), M['dark'], rot=(-0.12, 0, 0), bevel=0.018))
    p.append(box('MagStripe', (-0.036, 0.135, -0.075), (0.012, 0.1, 0.12), M['bronze'], rot=(-0.12, 0, 0)))
    p.append(box('MagBase', (0, 0.118, -0.175), (0.088, 0.18, 0.035), M['metal'], rot=(-0.12, 0, 0), bevel=0.012))
    # skeletal precision stock with adjustable cheek rest
    p.append(box('StockBeam', (0, -0.16, 0.1), (0.06, 0.34, 0.05), M['dark'], bevel=0.016))
    p.append(box('StockStrut', (0, -0.2, -0.02), (0.05, 0.28, 0.042), M['dark'], rot=(0.22, 0, 0), bevel=0.014))
    p.append(box('StockButt', (0, -0.345, 0.035), (0.074, 0.055, 0.2), M['grip'], bevel=0.02))
    p.append(box('StockPad', (0, -0.378, 0.035), (0.088, 0.022, 0.215), M['bronze'], bevel=0.01))
    p.append(box('CheekRest', (0, -0.14, 0.152), (0.07, 0.2, 0.058), M['grip'], bevel=0.02))
    p.append(box('CheekKnob', (0.044, -0.13, 0.105), (0.03, 0.03, 0.03), M['metal'], bevel=0.01))
    # carry handle nub / qd sling point
    p.append(box('SlingPoint', (-0.062, -0.3, 0.08), (0.026, 0.045, 0.045), M['metal'], bevel=0.012))
    # arm
    p += make_arm(M)
    obj = join(p, 'SniperRifle')
    C.set_origin(obj, (0, 0, 0))

    # Removable bolt handle (separate object so Three.js can animate the bolt cycle).
    bp = []
    bp.append(cyl('BoltShaft', (0.05, 0.0, 0.0), 0.02, 0.12, M['metal'], verts=8, rot=(0, math.pi / 2, 0)))
    bp.append(ico('BoltKnob', (0.115, 0.005, 0.0), 0.036, M['grip'], subdiv=1, scale=(1.0, 0.9, 0.9)))
    bp.append(cyl('BoltCollar', (0.0, 0.0, 0.0), 0.034, 0.05, M['bronze'], verts=8, rot=(0, math.pi / 2, 0)))
    bolt = join(bp, 'BoltHandle')
    bolt_loc = (0.05, 0.14, 0.082)
    C.set_origin(bolt, (0, 0, 0))
    bolt.location = bolt_loc
    bpy.context.view_layer.update()
    # Bake bolt origin at its pivot location while keeping geometry local to it.
    bolt.data.transform(bolt.matrix_world)
    bolt.matrix_world.identity()
    bolt.data.update()

    muzzle = _empty('Muzzle', (0, 1.23, 0.04))
    muzzle2 = _empty('MuzzleSide', (-0.06, 0.22, 0.09))
    C.export_glb(os.path.join(OUT, 'weapon_sniper.glb'), [obj, bolt, muzzle, muzzle2])


if __name__ == '__main__':
    build_assault()
    build_shotgun()
    build_sniper()
    C.save_blend(os.path.join(ROOT, 'tools', 'blender', 'source', 'weapons.blend'))
