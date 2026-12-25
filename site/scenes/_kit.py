# 장면 스크립트가 함께 쓰는 도구: 색, 도형, 카메라, 내보내기
import bpy, json, math, os, sys
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

OUT = sys.argv[1]
SAMPLES = int(sys.argv[2]) if len(sys.argv) > 2 else 72
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1,)


def mat(name, col, rough=.45, metal=0, emit=0):
    m = bpy.data.materials.new(name)
    if not m.node_tree:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = lin(col)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = lin(col)
        b.inputs['Emission Strength'].default_value = emit
    return m


TEAL = mat('teal', '#2C8188', .5)
TEAL_L = mat('teal_l', '#6DB9BB', .5)
TEAL_D = mat('teal_d', '#17474D', .55)
INK = mat('ink', '#10292C', .4)
KEY = mat('key', '#E9F1EF', .5)
GOLD = mat('gold', '#F2B434', .28, .55)
RED = mat('red', '#D13B2E', .42)
LIME = mat('lime', '#A6D63A', .4, 0, .25)


def _finish(o, m, bevel=0, seg=3):
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width, b.segments, b.limit_method = bevel, seg, 'NONE'
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.materials.append(m)
    return o


def box(x, y, z, sx, sy, sz, m, bev=.05, rot=0, seg=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z))
    o = bpy.context.object
    o.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.rotation_euler[2] = rot
    return _finish(o, m, min(bev, min(sx, sy, sz) * .49) if bev else 0, seg)


def cyl(x, y, z, r, h, m, bev=.03, v=40):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=(x, y, z), vertices=v)
    o = bpy.context.object
    if bev:
        b = o.modifiers.new('b', 'BEVEL')
        b.width, b.segments = bev, 3
    return _finish(o, m)


def cone(x, y, z, r, h, m):
    """끝이 아래를 향하는 원뿔"""
    bpy.ops.mesh.primitive_cone_add(radius1=r, depth=h, location=(x, y, z), rotation=(math.pi, 0, 0), vertices=40)
    return _finish(bpy.context.object, m)


def ball(x, y, z, r, m):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z), segments=24, ring_count=12)
    return _finish(bpy.context.object, m)


def rod(a, b, r, m):
    a, b = Vector(a), Vector(b)
    o = cyl(*((a + b) / 2), r, (b - a).length, m, 0, 16)
    o.rotation_euler = (b - a).to_track_quat('Z', 'Y').to_euler()
    return o


# 네 단계 그림의 공통 뼈대: 겹치지 않게 띄운 판 네 장과 왼쪽 모서리 사이의 화살표
W, D = 3.7, 2.7


def stack(*keys):
    """위에서 아래로 내려오는 단계 이름을 받아 판의 높이를 돌려준다"""
    z = {k: 2.8 * (len(keys) - 1 - i) for i, k in enumerate(keys)}
    for v in z.values():
        box(0, 0, v, W, D, .16, TEAL_D, .08)
    for a, b in zip(keys, keys[1:]):
        x, y, m = -W / 2 + .25, D / 2 - .1, (z[a] + z[b]) / 2
        rod((x, y, m + .65), (x, y, m - .3), .07, GOLD)
        cone(x, y, m - .5, .22, .42, GOLD)
    return z


def finish_stack(name, z):
    finish(name, {k: (W / 2, -D / 2, v) for k, v in z.items()}, 4.35, 11.2)


def lines(x, y, z, w, m, step=.2, rows=(.6, 1, .45), t=.075):
    """글줄 모양의 얇은 막대"""
    for r, frac in enumerate(rows):
        box(x - w * (1 - frac) / 2, y + step - r * step, z, w * frac, t, .03, m, 0)


def finish(name, corners, center_z, scale, size=(1160, 1500)):
    """corners: 라벨 키 → 라벨을 붙일 3D 좌표"""
    mesh = [o for o in sc.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in mesh:
        o.select_set(True)
    bpy.context.view_layer.objects.active = mesh[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{name}.glb', export_format='GLB', use_selection=True,
                              export_yup=True, export_draco_mesh_compression_enable=True)
    for loc, energy, wide, col in (((-6, -5, 12), 1500, 5, '#FFF3DE'), ((9, -6, 5), 650, 6, '#D6F2F2'),
                                   ((2, 9, 8), 700, 5, '#FFFFFF')):
        d = bpy.data.lights.new('area', 'AREA')
        d.energy, d.size, d.color = energy, wide, lin(col)[:3]
        o = bpy.data.objects.new('area', d)
        sc.collection.objects.link(o)
        o.location = loc
        o.rotation_euler = (Vector((0, 0, center_z)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    w = bpy.data.worlds.new('w')
    sc.world = w
    if not w.node_tree:
        w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (.75, .85, .88, 1)
    bg.inputs[1].default_value = .55
    cam = bpy.data.cameras.new('c')
    co = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    cam.type, cam.ortho_scale = 'ORTHO', scale
    d = Vector((-1, -1.35, .92)).normalized()
    co.location = Vector((0, 0, center_z)) + d * 30
    co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    r = sc.render
    r.resolution_x, r.resolution_y = size
    r.film_transparent, r.engine = True, 'CYCLES'
    sc.cycles.samples, sc.cycles.use_denoising = SAMPLES, True
    try:
        p = bpy.context.preferences.addons['cycles'].preferences
        p.compute_device_type = 'METAL'
        p.get_devices()
        for dv in p.devices:
            dv.use = True
        sc.cycles.device = 'GPU'
    except Exception as e:
        print('CPU로 렌더합니다:', e)
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    s = r.image_settings
    s.file_format, s.color_mode, s.quality = 'WEBP', 'RGBA', 84
    bpy.context.view_layer.update()
    pos = {k: world_to_camera_view(sc, co, Vector(v)) for k, v in corners.items()}
    with open(f'{OUT}/anchors.json', 'w') as f:
        json.dump({'w': size[0], 'h': size[1],
                   'anchors': {k: [round(v.x, 4), round(1 - v.y, 4)] for k, v in pos.items()}}, f)
    r.filepath = f'{OUT}/{name}.webp'
    bpy.ops.render.render(write_still=True)
