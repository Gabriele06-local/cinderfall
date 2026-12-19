"""Shared helpers for CINDERFALL's Blender asset pipeline (Blender 5.x)."""
import bpy
import bmesh
import math
import os
import random
from mathutils import Vector, Matrix, Euler


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def col(hexstr, alpha=1.0):
    h = hexstr.strip('#')
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), alpha)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)


def get_mat(name, base='#808080', metallic=0.0, roughness=0.6, emission=None,
            emission_strength=0.0, alpha=1.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = col(base, alpha)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Alpha'].default_value = alpha
    if emission:
        bsdf.inputs['Emission Color'].default_value = col(emission)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    if alpha < 1.0:
        try:
            mat.surface_render_method = 'DITHERED'
        except Exception:
            pass
        try:
            mat.blend_method = 'BLEND'
        except Exception:
            pass
    return mat


def link_obj(obj, coll=None):
    (coll or bpy.context.scene.collection).objects.link(obj)
    return obj


def create_mesh(name, verts, faces, mat, smooth=False, uv_scale=None, coll=None):
    mesh = bpy.data.meshes.new(name + '_mesh')
    mesh.from_pydata(verts, [], faces)
    mesh.update(calc_edges=True)
    obj = bpy.data.objects.new(name, mesh)
    link_obj(obj, coll)
    if mat is not None:
        if isinstance(mat, (list, tuple)):
            for m in mat:
                mesh.materials.append(m)
        else:
            mesh.materials.append(mat)
    if uv_scale is not None:
        uv = mesh.uv_layers.new(name='UVMap')
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                v = mesh.vertices[mesh.loops[li].vertex_index].co
                if abs(poly.normal.z) > 0.65:
                    uv.data[li].uv = (v.x * uv_scale, v.y * uv_scale)
                else:
                    uv.data[li].uv = ((v.x + v.y) * uv_scale, v.z * uv_scale)
    for p in mesh.polygons:
        p.use_smooth = smooth
    return obj


def _finish_bm(bm, name, mat, loc=(0, 0, 0), rot=(0, 0, 0), smooth=False, coll=None, uv_scale=None):
    mesh = bpy.data.meshes.new(name + '_mesh')
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    link_obj(obj, coll)
    if mat is not None:
        mesh.materials.append(mat)
    obj.location = loc
    obj.rotation_euler = Euler(rot, 'XYZ')
    for p in mesh.polygons:
        p.use_smooth = smooth
    return obj


def box(name, loc, size, mat, rot=(0, 0, 0), bevel=0.0, segments=1, smooth=False, coll=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    mat_scale = Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    bmesh.ops.transform(bm, matrix=mat_scale, verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segments,
                        affect='EDGES', profile=0.5, clamp_overlap=True)
    obj = _finish_bm(bm, name, mat, loc, rot, smooth, coll)
    return obj


def cyl(name, loc, radius, depth, mat, verts=8, radius2=None, rot=(0, 0, 0),
        bevel=0.0, smooth=False, coll=None, segments=1):
    bm = bmesh.new()
    r2 = radius if radius2 is None else radius2
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts,
                          radius1=radius, radius2=r2, depth=depth)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segments,
                        affect='EDGES', profile=0.5, clamp_overlap=True)
    return _finish_bm(bm, name, mat, loc, rot, smooth, coll)


def ico(name, loc, radius, mat, subdiv=1, scale=(1, 1, 1), rot=(0, 0, 0), smooth=False, coll=None):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=radius)
    bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    return _finish_bm(bm, name, mat, loc, rot, smooth, coll)


def octa(name, loc, radius, mat, scale=(1, 1, 1), rot=(0, 0, 0), coll=None):
    """Elongated faceted crystal (bipyramid) aligned to Z."""
    r = radius
    h = radius * scale[2]
    sx, sy = scale[0], scale[1]
    verts = [(r * sx, 0, 0), (0, r * sy, 0), (-r * sx, 0, 0), (0, -r * sy, 0),
             (0, 0, h), (0, 0, -h * 0.65)]
    faces = [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4),
             (1, 0, 5), (2, 1, 5), (3, 2, 5), (0, 3, 5)]
    return create_mesh(name, verts, faces, mat, coll=coll) if not (loc != (0, 0, 0) or rot != (0, 0, 0)) else _place(create_mesh(name, verts, faces, mat, coll=coll), loc, rot)


def _place(obj, loc, rot):
    obj.location = loc
    obj.rotation_euler = Euler(rot, 'XYZ')
    return obj


def poly_extrude(name, pts, z0, z1, mat, coll=None, smooth=False, uv_scale=None):
    """Extrude an XY polygon (CCW) between z0 and z1."""
    n = len(pts)
    verts = [(x, y, z0) for x, y in pts] + [(x, y, z1) for x, y in pts]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    return create_mesh(name, verts, faces, mat, smooth=smooth, uv_scale=uv_scale, coll=coll)


def set_smooth(obj, smooth=True):
    for p in obj.data.polygons:
        p.use_smooth = smooth
    return obj


def apply_all(obj):
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def join(objs, name, origin=None):
    objs = [o for o in objs if o is not None]
    if not objs:
        return None
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name + '_mesh'
    if origin is not None:
        set_origin(obj, origin)
    return obj


def set_origin(obj, loc):
    """Move object origin to world loc without moving geometry."""
    bpy.context.view_layer.update()
    world = obj.matrix_world.copy()
    target = Vector(loc)
    obj.data.transform(Matrix.Translation(-target) @ world)
    obj.matrix_world = Matrix.Translation(target)
    return obj


def parent(child, par):
    child.parent = par
    child.matrix_parent_inverse = par.matrix_world.inverted()
    return child


def rot_z_pts(pts, deg):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    return [(x * c - y * s, x * s + y * c) for x, y in pts]


def ring_pts(r, n, start=0.0, jitter=0.0, rng=None):
    out = []
    for i in range(n):
        a = start + i * 2 * math.pi / n
        rr = r + (rng.uniform(-jitter, jitter) if (rng and jitter) else 0.0)
        out.append((math.cos(a) * rr, math.sin(a) * rr))
    return out


def export_glb(path, objs=None, animations=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    # Make sure generated meshes are valid before glTF extraction.
    bpy.ops.object.select_all(action='DESELECT')
    to_check = []
    if objs is None:
        to_check = [o for o in bpy.context.scene.objects if o.type == 'MESH']
        for o in bpy.context.scene.objects:
            o.select_set(True)
    else:
        def select_rec(o):
            o.select_set(True)
            if o.type == 'MESH':
                to_check.append(o)
            for c in o.children:
                select_rec(c)
        for o in objs:
            select_rec(o)
    for o in to_check:
        o.data.validate(clean_customdata=False)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_cameras=False,
        export_lights=False,
        export_animations=animations,
        export_extras=True,
    )
    print('EXPORTED', path, os.path.getsize(path), 'bytes', 'objects', len(bpy.context.scene.objects))


def save_blend(path):
    """Save the current Blender scene as an editable .blend source file."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=path)
    print('SAVED BLEND', path, os.path.getsize(path), 'bytes')
