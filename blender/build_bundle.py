"""Ghost Tracker - low-poly object bundle.
Builds every 3D prop with bpy, groups each in its own collection
(the "object bundle"), saves a .blend and exports one GLB for the web.
Run:  python build_bundle.py  (needs `pip install bpy`)
"""
import bpy, bmesh, math, random, os
from mathutils import Vector, Matrix

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------- shared palette (matches the web UI) ----------
PAL = {
    'wall': (0.055, 0.075, 0.115), 'wall2': (0.07, 0.095, 0.14), 'floorA': (0.20, 0.13, 0.085),
    'floorB': (0.16, 0.10, 0.065), 'wood': (0.36, 0.22, 0.13), 'woodDark': (0.20, 0.12, 0.07),
    'metal': (0.10, 0.11, 0.13), 'alu': (0.42, 0.45, 0.50), 'plastic': (0.04, 0.045, 0.05),
    'mug': (0.55, 0.55, 0.53), 'coffee': (0.12, 0.06, 0.025), 'manila': (0.72, 0.58, 0.36),
    'paper': (0.92, 0.91, 0.86), 'leaf': (0.10, 0.35, 0.20), 'pot': (0.55, 0.28, 0.18),
    'city': (0.03, 0.045, 0.08), 'frame': (0.08, 0.085, 0.10),
}
CYAN, MAG, AMBER, RED = (0, 0.94, 1), (1, 0.17, 0.84), (1, 0.70, 0.28), (1, 0.2, 0.33)
_mats = {}

def mat(name, color, rough=0.8, metal=0.0, emit=None, strength=0.0, alpha=1.0):
    if name in _mats: return _mats[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        try: m.surface_render_method = 'BLENDED'
        except Exception: m.blend_method = 'BLEND'
    _mats[name] = m; return m

# ---------- collections = the bundle ----------
def coll(name):
    c = bpy.data.collections.new(name); scene.collection.children.link(c); return c

def link(obj, c):
    c.objects.link(obj); return obj

def empty(name, loc, c, parent=None, rot=(0, 0, 0)):
    e = bpy.data.objects.new(name, None); e.location = loc; e.rotation_euler = rot
    if parent: e.parent = parent
    return link(e, c)

def from_bm(name, bm, m, c, loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = False
    me.materials.append(m)
    o = bpy.data.objects.new(name, me); o.location = loc; o.rotation_euler = rot
    if parent: o.parent = parent
    return link(o, c)

def box(name, size, loc, m, c, rot=(0, 0, 0), parent=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    return from_bm(name, bm, m, c, loc, rot, parent)

def cyl(name, r, h, loc, m, c, seg=10, r2=None, rot=(0, 0, 0), parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    return from_bm(name, bm, m, c, loc, rot, parent)

def ico(name, r, loc, m, c, sub=1, parent=None, squash=(1, 1, 1)):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    for v in bm.verts: v.co = Vector((v.co.x * squash[0], v.co.y * squash[1], v.co.z * squash[2]))
    return from_bm(name, bm, m, c, loc, parent=parent)

def torus(name, R, r, loc, m, c, seg=10, ring=5, rot=(0, 0, 0), parent=None):
    bm = bmesh.new(); grid = []
    for i in range(seg):
        a = 2 * math.pi * i / seg; row = []
        for j in range(ring):
            b = 2 * math.pi * j / ring
            row.append(bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b))))
        grid.append(row)
    for i in range(seg):
        for j in range(ring):
            bm.faces.new((grid[i][j], grid[(i + 1) % seg][j], grid[(i + 1) % seg][(j + 1) % ring], grid[i][(j + 1) % ring]))
    return from_bm(name, bm, m, c, loc, rot, parent)

def uv_plane(name, w, h, loc, m, c, rot=(0, 0, 0), parent=None, facing='-Y'):
    """Plane with clean 0..1 UVs (u = right, v = up) so the web app can paint a canvas on it."""
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap')
    if facing == '-Y':   # vertical, faces the viewer (-Y)
        pts = [(-w/2, 0, -h/2), (w/2, 0, -h/2), (w/2, 0, h/2), (-w/2, 0, h/2)]
    else:                # horizontal, faces up (+Z); v runs toward +Y
        pts = [(-w/2, -h/2, 0), (w/2, -h/2, 0), (w/2, h/2, 0), (-w/2, h/2, 0)]
    vs = [bm.verts.new(p) for p in pts]
    f = bm.faces.new(vs)
    for loop, co in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]): loop[uv].uv = co
    bm.normal_update()
    if facing == '-Y' and f.normal.y > 0: f.normal_flip()
    o = from_bm(name, bm, m, c, loc, rot, parent)
    return o

# ================= ROOM =================
C_room = coll('Room')
for i in range(12):   # floor planks
    box(f'FloorPlank{i}', (0.4, 5.0, 0.05), (-2.2 + i * 0.4, 0.3, -0.025), mat(f'M_Floor{i%2}', PAL['floorA'] if i % 2 else PAL['floorB']), C_room)
box('WallBackL', (1.6, 0.15, 3.0), (-1.8, 1.9, 1.5), mat('M_Wall', PAL['wall']), C_room)
box('WallBackR', (1.6, 0.15, 3.0), (1.8, 1.9, 1.5), mat('M_Wall', PAL['wall']), C_room)
box('WallBackBottom', (2.0, 0.15, 0.95), (0, 1.9, 0.475), mat('M_Wall', PAL['wall']), C_room)
box('WallBackTop', (2.0, 0.15, 0.6), (0, 1.9, 2.7), mat('M_Wall', PAL['wall']), C_room)
box('WallLeft', (0.15, 5.0, 3.0), (-2.4, 0.3, 1.5), mat('M_Wall2', PAL['wall2']), C_room)
box('WallRight', (0.15, 5.0, 3.0), (2.4, 0.3, 1.5), mat('M_Wall2', PAL['wall2']), C_room)
box('Ceiling', (5.0, 5.0, 0.1), (0, 0.3, 3.0), mat('M_Wall', PAL['wall']), C_room)
box('Wainscot', (4.8, 0.05, 0.08), (0, 1.81, 0.9), mat('M_WoodDark', PAL['woodDark']), C_room)
# window frame + glass
fm = mat('M_Frame', PAL['frame'], 0.5, 0.6)
box('WinSill', (2.1, 0.3, 0.06), (0, 1.78, 0.95), fm, C_room)
box('WinTop', (2.1, 0.2, 0.06), (0, 1.9, 2.4), fm, C_room)
box('WinL', (0.06, 0.2, 1.45), (-1.0, 1.9, 1.675), fm, C_room)
box('WinR', (0.06, 0.2, 1.45), (1.0, 1.9, 1.675), fm, C_room)
box('WinMullion', (0.04, 0.12, 1.45), (0, 1.9, 1.675), fm, C_room)
box('WinTransom', (2.0, 0.12, 0.04), (0, 1.9, 1.95), fm, C_room)
box('WinGlass', (2.0, 0.01, 1.45), (0, 1.88, 1.675), mat('M_Glass', (0.05, 0.12, 0.2), 0.05, alpha=0.18), C_room)
# neon sign on left wall (cyan ring = "eye", magenta bar)
torus('NeonRing', 0.32, 0.018, (-2.3, 0.5, 1.9), mat('M_NeonCyan', CYAN, emit=CYAN, strength=6), C_room, seg=16, ring=5, rot=(0, math.pi/2, 0))
ico('NeonPupil', 0.07, (-2.3, 0.5, 1.9), mat('M_NeonMag', MAG, emit=MAG, strength=6), C_room, sub=1)
box('NeonBar', (0.02, 1.2, 0.025), (-2.3, 0.5, 1.4), mat('M_NeonMag', MAG), C_room)
# bookshelf on left wall
shelf = mat('M_WoodDark', PAL['woodDark'])
for k, z in enumerate((0.9, 1.3)):
    box(f'Shelf{k}', (0.28, 1.0, 0.03), (-2.18, -0.2, z), shelf, C_room)
    x = -0.65
    while x < 0.25:
        w = random.uniform(0.04, 0.08); hgt = random.uniform(0.18, 0.28)
        col = random.choice([(0.35, 0.1, 0.12), (0.08, 0.2, 0.3), (0.25, 0.22, 0.15), (0.12, 0.12, 0.14)])
        box(f'Book{k}_{int(x*100)}', (0.2, w, hgt), (-2.16, x, z + 0.015 + hgt/2), mat(f'M_Book{col}', col), C_room)
        x += w + 0.01

# ================= CITY (seen through window) =================
C_city = coll('CitySkyline')
cm = mat('M_City', PAL['city'], 0.9)
wins = [mat('M_WinCyan', CYAN, emit=CYAN, strength=2.2), mat('M_WinAmber', AMBER, emit=AMBER, strength=2.2), mat('M_WinMag', MAG, emit=MAG, strength=2.2)]
x = -9
while x < 9:
    w = random.uniform(0.8, 2.0); h = random.uniform(2, 9); y = random.uniform(9, 16)
    box(f'Bldg{int(x*10)}', (w, 1.5, h), (x, y, h/2 - 1.5), cm, C_city)
    for _ in range(int(h * 1.6)):
        if random.random() < 0.55:
            box(f'Lit{int(x*10)}_{_}', (0.12, 0.02, 0.09), (x + random.uniform(-w/2.4, w/2.4), y - 0.76, random.uniform(-1, h - 1.7)), random.choice(wins), C_city)
    x += w + random.uniform(0.1, 0.6)
ico('Moon', 0.6, (5, 20, 6.5), mat('M_Moon', (0.8, 0.85, 1), emit=(0.7, 0.8, 1), strength=3), C_city, sub=1)

# ================= DESK =================
C_desk = coll('Desk')
wd = mat('M_Wood', PAL['wood'], 0.7)
box('DeskTop', (1.5, 0.85, 0.05), (0, 0.15, 0.725), wd, C_desk)
for i, (x, y) in enumerate([(-0.68, -0.22), (0.68, -0.22), (-0.68, 0.52), (0.68, 0.52)]):
    box(f'DeskLeg{i}', (0.05, 0.05, 0.7), (x, y, 0.35), mat('M_Metal', PAL['metal'], 0.4, 0.7), C_desk)
# desk lamp
lamp = empty('GRP_Lamp', (0.58, 0.42, 0.75), C_desk)
cyl('LampBase', 0.07, 0.02, (0, 0, 0.01), mat('M_Metal', PAL['metal']), C_desk, seg=8, parent=lamp)
box('LampArm1', (0.015, 0.015, 0.32), (0, -0.04, 0.16), mat('M_Metal', PAL['metal']), C_desk, rot=(0.25, 0, 0), parent=lamp)
box('LampArm2', (0.015, 0.015, 0.25), (0, -0.16, 0.36), mat('M_Metal', PAL['metal']), C_desk, rot=(1.1, 0, 0), parent=lamp)
cyl('LampShade', 0.035, 0.1, (0, -0.27, 0.38), mat('M_LampShade', (0.6, 0.12, 0.5), 0.5, 0.3), C_desk, seg=8, r2=0.08, rot=(2.6, 0, 0), parent=lamp)
ico('LampBulb', 0.025, (0, -0.29, 0.35), mat('M_Bulb', AMBER, emit=AMBER, strength=8), C_desk, sub=1, parent=lamp)
# plant
plant = empty('GRP_Plant', (-0.62, 0.45, 0.75), C_desk)
cyl('PlantPot', 0.06, 0.1, (0, 0, 0.05), mat('M_Pot', PAL['pot']), C_desk, seg=8, r2=0.075, parent=plant)
for i in range(5):
    a = i * 1.26
    ico(f'Leaf{i}', 0.05, (math.cos(a) * 0.04, math.sin(a) * 0.04, 0.14 + (i % 2) * 0.05), mat('M_Leaf', PAL['leaf']), C_desk, sub=1, parent=plant, squash=(1, 1, 1.6))
# book stack
for i in range(3):
    col = [(0.3, 0.08, 0.1), (0.08, 0.18, 0.28), (0.2, 0.2, 0.22)][i]
    box(f'DeskBook{i}', (0.2, 0.28, 0.035), (-0.4, 0.45, 0.77 + i * 0.036), mat(f'M_Book{col}', col), C_desk, rot=(0, 0, 0.1 * i - 0.1))

# ================= LAPTOP =================
C_lap = coll('Laptop')
lap = empty('GRP_Laptop', (0, 0.12, 0.75), C_lap)
alu = mat('M_Alu', PAL['alu'], 0.35, 0.8)
box('LaptopBase', (0.36, 0.25, 0.016), (0, 0, 0.008), alu, C_lap, parent=lap)
box('LaptopKeys', (0.31, 0.11, 0.002), (0, 0.045, 0.017), mat('M_Keys', PAL['plastic'], 0.6), C_lap, parent=lap)
box('LaptopPad', (0.11, 0.065, 0.002), (0, -0.075, 0.017), mat('M_Pad', (0.3, 0.32, 0.36), 0.4, 0.6), C_lap, parent=lap)
hinge = empty('LaptopHinge', (0, 0.125, 0.016), C_lap, parent=lap, rot=(-0.26, 0, 0))
box('LaptopLid', (0.36, 0.012, 0.235), (0, 0.006, 0.1175), alu, C_lap, parent=hinge)
box('LaptopBezel', (0.35, 0.002, 0.225), (0, -0.0005, 0.1175), mat('M_Bezel', PAL['plastic'], 0.5), C_lap, parent=hinge)
uv_plane('LaptopScreen', 0.32, 0.2, (0, -0.0025, 0.1175), mat('M_Screen', (0, 0, 0), 0.3, emit=(1, 1, 1), strength=1), C_lap, parent=hinge)
box('LaptopLogo', (0.03, 0.001, 0.03), (0, 0.0125, 0.12), mat('M_NeonCyan', CYAN), C_lap, parent=hinge)

# ================= COFFEE =================
C_cof = coll('Coffee')
mug = empty('GRP_Mug', (0.32, -0.05, 0.75), C_cof)
cyl('Saucer', 0.075, 0.01, (0, 0, 0.005), mat('M_Mug', PAL['mug'], 0.3), C_cof, seg=12, r2=0.06, parent=mug)
cyl('MugBody', 0.042, 0.095, (0, 0, 0.0575), mat('M_Mug', PAL['mug']), C_cof, seg=10, parent=mug)
cyl('MugStripe', 0.0425, 0.012, (0, 0, 0.08), mat('M_NeonMag', MAG), C_cof, seg=10, parent=mug)
torus('MugHandle', 0.024, 0.007, (0.048, 0, 0.06), mat('M_Mug', PAL['mug']), C_cof, seg=8, ring=4, rot=(math.pi/2, 0, 0), parent=mug)
cyl('Coffee', 0.038, 0.004, (0, 0, 0.098), mat('M_Coffee', PAL['coffee'], 0.15), C_cof, seg=10, parent=mug)

# ================= RADIO (walkie-talkie) =================
C_rad = coll('Radio')
rad = empty('GRP_Radio', (0.5, -0.12, 0.75), C_rad, rot=(0, 0, -0.35))
pm = mat('M_RadioBody', (0.06, 0.065, 0.07), 0.55)
box('RadioBody', (0.065, 0.038, 0.14), (0, 0, 0.07), pm, C_rad, parent=rad)
box('RadioGrip', (0.068, 0.04, 0.05), (0, 0, 0.03), mat('M_Rubber', (0.02, 0.02, 0.025), 0.9), C_rad, parent=rad)
cyl('RadioAntenna', 0.007, 0.1, (-0.018, 0, 0.19), mat('M_Rubber', (0.02, 0.02, 0.025)), C_rad, seg=6, r2=0.005, parent=rad)
cyl('RadioKnob', 0.009, 0.016, (0.017, 0, 0.148), mat('M_Alu', PAL['alu']), C_rad, seg=8, parent=rad)
box('RadioLED', (0.008, 0.008, 0.006), (0.006, 0, 0.143), mat('M_RadioLED', RED, emit=RED, strength=0.2), C_rad, parent=rad)
uv_plane('RadioLCD', 0.046, 0.028, (0, -0.0195, 0.112), mat('M_RadioLCD', (0, 0, 0), emit=(1, 1, 1), strength=1), C_rad, parent=rad)
for i in range(4):
    box(f'RadioGrille{i}', (0.044, 0.002, 0.003), (0, -0.0195, 0.07 - i * 0.008), mat('M_Rubber', (0.02, 0.02, 0.025)), C_rad, parent=rad)
box('RadioPTT', (0.006, 0.02, 0.035), (-0.035, 0, 0.09), mat('M_NeonCyan', CYAN), C_rad, parent=rad)

# ================= CASE FILE =================
C_file = coll('CaseFile')
cf = empty('GRP_CaseFile', (-0.36, 0.0, 0.75), C_file, rot=(0, 0, 0.16))
box('Folder', (0.24, 0.32, 0.006), (0, 0, 0.003), mat('M_Manila', PAL['manila'], 0.9), C_file, parent=cf)
uv_plane('CaseFilePaper', 0.21, 0.294, (0.005, 0.0, 0.0065), mat('M_Paper', (0, 0, 0), 0.9, emit=(1, 1, 1), strength=1), C_file, parent=cf, facing='+Z')
box('PaperClip', (0.02, 0.05, 0.003), (0.095, 0.15, 0.009), mat('M_Alu', PAL['alu']), C_file, parent=cf)

# ================= PENDANT LAMP =================
C_pen = coll('Pendant')
cyl('PendantCord', 0.004, 1.2, (0, 0.25, 2.4), mat('M_Rubber', (0.02, 0.02, 0.025)), C_pen, seg=5)
cyl('PendantShade', 0.03, 0.16, (0, 0.25, 1.75), mat('M_LampShade', (0.6, 0.12, 0.5)), C_pen, seg=8, r2=0.17)
ico('PendantBulb', 0.04, (0, 0.25, 1.69), mat('M_Bulb', AMBER, emit=AMBER, strength=8), C_pen, sub=1)

# ---------- save bundle + export ----------
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'ghost_tracker_bundle.blend'))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'room.glb'), export_format='GLB', export_yup=True,
                          export_apply=True, export_lights=False, export_cameras=False)
print('collections:', [c.name for c in bpy.data.collections], 'objects:', len(bpy.data.objects))

# web copy: the artifact host serves JSON, not .glb -> wrap the GLB bytes as base64 in a JSON file
import base64, json
with open(os.path.join(OUT, 'room.glb'), 'rb') as fh:
    json.dump({'format': 'glb-base64', 'source': 'ghost_tracker_bundle.blend', 'glb': base64.b64encode(fh.read()).decode()}, open(os.path.join(OUT, 'room.json'), 'w'))
