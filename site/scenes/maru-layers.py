import bpy, json, math, random, sys, os
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
OUT = sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else sys.argv[1]
SAMPLES = int(sys.argv[-1]) if sys.argv[-1].isdigit() else 64
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
random.seed(7)

def lin(h):
    c=[int(h[i:i+2],16)/255 for i in (1,3,5)]
    return tuple((x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for x in c)+(1,)
def mat(name, col, rough=.45, metal=0, emit=0, alpha=1, coat=0):
    m=bpy.data.materials.new(name)
    try: m.use_nodes=True
    except Exception: pass
    b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=lin(col)
    b.inputs['Roughness'].default_value=rough
    b.inputs['Metallic'].default_value=metal
    if emit:
        b.inputs['Emission Color'].default_value=lin(col); b.inputs['Emission Strength'].default_value=emit
    if alpha<1: b.inputs['Alpha'].default_value=alpha
    if coat: b.inputs['Coat Weight'].default_value=coat
    return m
TEAL=mat('teal','#2C8188',.5); TEAL_L=mat('teal_l','#6DB9BB',.5); TEAL_D=mat('teal_d','#17474D',.55)
INK=mat('ink','#10292C',.4); KEY=mat('key','#E9F1EF',.5); KEY_T=mat('key_t','#8CC7C8',.5)
GOLD=mat('gold','#F2B434',.28,.55); RED=mat('red','#D13B2E',.42); LIME=mat('lime','#A6D63A',.4,0,.6)
GLASS=mat('glass','#8FD6D6',.12,0,0,.34); LINE=mat('line','#BFE6E2',.5,0,.9); CUR=mat('cur','#F2B434',.4,0,2.2)

def box(x,y,z,sx,sy,sz,m,bev=.06,seg=4,name='box'):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z)); o=bpy.context.object
    o.scale=(sx,sy,sz); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bev:
        b=o.modifiers.new('b','BEVEL'); b.width=min(bev,min(sx,sy,sz)*.49); b.segments=seg; b.limit_method='NONE'
    for p in o.data.polygons: p.use_smooth=True
    o.data.materials.append(m); o.name=name; return o
def cyl(x,y,z,r,h,m,v=48,bev=.03):
    bpy.ops.mesh.primitive_cylinder_add(radius=r,depth=h,location=(x,y,z),vertices=v); o=bpy.context.object
    if bev:
        b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=3
    for p in o.data.polygons: p.use_smooth=True
    o.data.materials.append(m); return o
def ball(x,y,z,r,m):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r,location=(x,y,z),segments=32,ring_count=16); o=bpy.context.object
    for p in o.data.polygons: p.use_smooth=True
    o.data.materials.append(m); return o

W,D=4.4,3.0
Z=dict(host=0, runtime=1.25, core=2.45, snap=5.0, render=5.95, screen=7.1)
# 1. App Host = 키보드
box(0,0,Z['host'],W,D,.26,TEAL_D,.1)
rows=[(12,.0),(11,.12),(10,.2),(9,.3)]
for r,(n,off) in enumerate(rows):
    kw=(W-.5-off)/n
    for i in range(n):
        m=KEY
        if (r,i) in ((0,0),(3,8)): m=RED
        elif (r,i) in ((1,0),(2,0),(3,0),(1,10)): m=KEY_T
        box(-W/2+.25+off/2+kw*(i+.5), D/2-.42-r*.5, Z['host']+.2, kw*.84,.4,.17,m,.045,3)
box(-1.45,D/2-.42-4*.5,Z['host']+.2,.9,.4,.17,KEY_T,.045,3); box(.15,D/2-.42-4*.5,Z['host']+.2,2.0,.4,.17,KEY,.045,3); box(1.65,D/2-.42-4*.5,Z['host']+.2,.75,.4,.17,GOLD,.045,3)
# 2. SurfaceRuntime + PtySession (코어와 떨어진 별도 판)
box(-.75,0,Z['runtime'],2.9,D,.2,TEAL,.08)
for i in range(3): box(-1.6+i*.85,-.85,Z['runtime']+.17,.6,.5,.16,TEAL_L,.05)
box(-.75,.55,Z['runtime']+.15,2.3,.9,.1,TEAL_D,.04)
box(1.5,0,Z['runtime'],1.3,D,.2,TEAL_D,.08)
cyl(1.5,-.55,Z['runtime']+.42,.42,.62,RED); cyl(1.5,-.55,Z['runtime']+.76,.3,.08,INK)
cyl(1.5,.65,Z['runtime']+.3,.3,.4,RED); cyl(1.5,.65,Z['runtime']+.52,.2,.06,INK)
# 3. TerminalCore = 왕관 쓴 금색 큐브
box(0,0,Z['core'],W*.8,D*.86,.16,INK,.07)
box(0,0,Z['core']+.62,1.25,1.25,1.0,GOLD,.16,6)
for s in (-1,1):
    for a in range(3): box(s*(1.05+.0),-.7+a*.7,Z['core']+.17,.5,.42,.18,TEAL_L,.05)
cz=Z['core']+1.2
cyl(0,0,cz,.46,.16,GOLD,48,.03)
for i in range(7):
    a=i/7*math.tau; x,y=math.cos(a)*.4,math.sin(a)*.4
    bpy.ops.mesh.primitive_cone_add(radius1=.15,depth=.36,location=(x,y,cz+.22),vertices=24); o=bpy.context.object
    o.rotation_euler=(-math.sin(a)*.18,math.cos(a)*.18,0); o.data.materials.append(GOLD)
    ball(math.cos(a)*.44,math.sin(a)*.44,cz+.43,.065,RED if i%2 else TEAL_L)
ball(0,0,cz+.08,.3,RED)
# 4. RenderSnapshot = 유리판
box(0,0,Z['snap'],W*.92,D*.92,.06,GLASS,.028,3)
for r in range(6):
    for c in range(11):
        if random.random()<.55: box(-1.75+c*.35,1.0-r*.4,Z['snap']+.045,.24,.2,.02,LINE,0)
# 5. Renderer = 글리프 타일
box(0,0,Z['render'],W,D,.18,TEAL_D,.08)
for r in range(6):
    for c in range(10):
        h=.08+random.random()*.2
        box(-1.8+c*.4,1.1-r*.44,Z['render']+.09+h/2,.33,.36,h,random.choice([TEAL,TEAL,TEAL_L,TEAL_L,KEY]) if random.random()>.06 else LIME,.035,3)
# 6. 화면
box(0,0,Z['screen'],W,D,.2,INK,.1)
box(0,D/2-.24,Z['screen']+.11,W-.2,.32,.05,TEAL_D,.02)
for i,m in enumerate((RED,GOLD,LIME)): cyl(-W/2+.32+i*.22,D/2-.24,Z['screen']+.15,.065,.05,m,32,.01)
lens=[(.5,1.3),(.3,.9,1.1),(.8,.5),(.3,1.6,.6),(.5,.7),(.3,)]
y=D/2-.72
for r,ls in enumerate(lens):
    x=-W/2+.3
    for k,l in enumerate(ls):
        box(x+l/2,y,Z['screen']+.12,l,.13,.03,(LIME if k==0 else LINE if k==1 else GOLD),0); x+=l+.14
    if r==5: box(x+.09,y,Z['screen']+.13,.17,.24,.05,CUR,0)
    y-=.36
# 신호: 아래에서 위로
for z in [x*.17 for x in range(3,41)]:
    if all(abs(z-v)>.2 for v in Z.values()) and not (Z['core']<z<Z['core']+1.75): ball(-1.75,-1.12,z,.035,CUR)

mesh=[o for o in sc.objects if o.type=='MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in mesh: o.select_set(True)
bpy.context.view_layer.objects.active=mesh[0]
bpy.ops.object.convert(target='MESH')
bpy.ops.export_scene.gltf(filepath=OUT+'/maru-layers.glb',export_format='GLB',use_selection=True,export_yup=True,export_draco_mesh_compression_enable=True)

# 바닥 그림자, 조명, 카메라
def area(loc,e,size,col):
    d=bpy.data.lights.new('a','AREA'); d.energy=e; d.size=size; d.color=lin(col)[:3]
    o=bpy.data.objects.new('a',d); sc.collection.objects.link(o); o.location=loc
    o.rotation_euler=(Vector((0,0,3))-Vector(loc)).to_track_quat('-Z','Y').to_euler()
area((-6,-5,12),1500,5,'#FFF3DE'); area((9,-6,5),650,6,'#D6F2F2'); area((2,9,8),700,5,'#FFFFFF')
w=bpy.data.worlds.new('w'); sc.world=w
try: w.use_nodes=True
except Exception: pass
bg=next(n for n in w.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.75,.85,.88,1); bg.inputs[1].default_value=.55
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co
cam.type='ORTHO'; cam.ortho_scale=9.7; tgt=Vector((0,0,3.5)); d=Vector((-1,-1.35,.92)).normalized()
co.location=tgt+d*30; co.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler()
sc.render.resolution_x=1160; sc.render.resolution_y=1500; sc.render.film_transparent=True
sc.render.engine='CYCLES'; sc.cycles.samples=SAMPLES; sc.cycles.use_denoising=True
try:
    p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices()
    for dv in p.devices: dv.use=True
    sc.cycles.device='GPU'
except Exception as e: print('GPU off',e)
sc.view_settings.view_transform='AgX'
try: sc.view_settings.look='AgX - Medium High Contrast'
except Exception as e: print(e)
sc.render.image_settings.file_format='WEBP'; sc.render.image_settings.color_mode='RGBA'; sc.render.image_settings.quality=84
bpy.context.view_layer.update()
an={}
for k,z in Z.items():
    hw={'core':W*.4,'snap':W*.46}.get(k,W/2); hd={'core':D*.43,'snap':D*.46}.get(k,D/2)
    v=world_to_camera_view(sc,co,Vector((hw,-hd,z))); an[k]=[round(v.x,4),round(1-v.y,4)]
json.dump({'w':sc.render.resolution_x,'h':sc.render.resolution_y,'anchors':an},open(OUT+'/anchors.json','w'))
sc.render.filepath=OUT+'/maru-layers.webp'; bpy.ops.render.render(write_still=True)
print('DONE',an)
