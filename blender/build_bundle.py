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

# ---------- detail helpers: bevelled boxes, lathed bodies, bent tubes ----------
def bbox(name, size, loc, m, c, b=0.004, seg=2, rot=(0, 0, 0), parent=None):
    """Box with rounded edges, so it catches a highlight instead of ending in a hard corner."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(b, min(size) * .49), segments=seg, affect='EDGES', profile=.5, clamp_overlap=True)
    return from_bm(name, bm, m, c, loc, rot, parent)

def lathe(name, prof, loc, m, c, seg=28, rot=(0, 0, 0), parent=None):
    """Spin a profile [(radius, z), ...] around Z. Radius 0 closes the end."""
    bm = bmesh.new(); rows = []
    for r, z in prof:
        rows.append([bm.verts.new((0, 0, z))] if r < 1e-6 else [bm.verts.new((r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), z)) for k in range(seg)])
    for a, b in zip(rows, rows[1:]):
        for k in range(seg):
            j = (k + 1) % seg
            if len(a) == 1 and len(b) == 1: continue
            if len(a) == 1: bm.faces.new((a[0], b[j], b[k]))
            elif len(b) == 1: bm.faces.new((a[k], a[j], b[0]))
            else: bm.faces.new((a[k], a[j], b[j], b[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bm(name, bm, m, c, loc, rot, parent)

def tube(name, pts, r, m, c, seg=8, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, closed=False):
    """Round tube along a list of points (cables, handles, neon)."""
    P = [Vector(p) for p in pts]; n = len(P); bm = bmesh.new(); rows = []; side = None
    for i, p in enumerate(P):
        a = P[(i - 1) % n] if closed or i else p; b = P[(i + 1) % n] if closed or i < n - 1 else p
        t = (b - a).normalized()
        if side is None: side = t.cross(Vector((0, 0, 1)) if abs(t.z) < .9 else Vector((0, 1, 0))).normalized()
        else: side = (side - t * side.dot(t)).normalized()
        up = t.cross(side)
        rows.append([bm.verts.new(p + side * r * math.cos(2 * math.pi * k / seg) + up * r * math.sin(2 * math.pi * k / seg)) for k in range(seg)])
    for i in range(n if closed else n - 1):
        a, b = rows[i], rows[(i + 1) % n]
        for k in range(seg): bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    if not closed: bm.faces.new(rows[0]); bm.faces.new(rows[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bm(name, bm, m, c, loc, rot, parent)

def leaf(name, L, w, loc, m, c, yaw=0, bend=1.0, lift=.9, parent=None):
    """One curved leaf blade: starts upright, arches over, creased along the middle rib."""
    bm = bmesh.new(); rows = []; N = 7; y = z = 0.0
    for i in range(N):
        t = i / (N - 1); a = lift - bend * t * 1.5
        half = w * math.sin(math.pi * min(1, t * .93 + .07)) ** .8 * .5
        rows.append([bm.verts.new((-half, y, z + half * .35)), bm.verts.new((0, y, z)), bm.verts.new((half, y, z + half * .35))])
        y += L / N * math.cos(a); z += L / N * math.sin(a)
    for a, b in zip(rows, rows[1:]):
        for k in range(2): bm.faces.new((a[k], a[k + 1], b[k + 1], b[k])); 
    under = bmesh.ops.duplicate(bm, geom=list(bm.faces))   # a second skin facing down, so no double-sided material is needed
    down = [f for f in under['geom'] if isinstance(f, bmesh.types.BMFace)]
    bmesh.ops.reverse_faces(bm, faces=down)
    return from_bm(name, bm, m, c, loc, (0, 0, yaw), parent)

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
# brick courses under the window, radiator, string lights and hanging plants
bm_ = mat('M_Brick', (0.16, 0.075, 0.055), 0.95)
for row in range(9):
    for k in range(24):
        bx = -2.3 + k * 0.2 + (row % 2) * 0.1
        if bx < 2.3: box(f'Brick{row}_{k}', (0.19, 0.03, 0.088), (bx, 1.815, 0.05 + row * 0.098), bm_, C_room)
for row in range(15):
    for sx in (-1, 1):
        for k in range(6): box(f'BrickS{row}_{k}{sx}', (0.19, 0.03, 0.088), (sx * (1.2 + k * 0.2 + (row % 2) * 0.1), 1.815, 1.0 + row * 0.098), bm_, C_room)
bpts = [(-1.15 + i * 0.115, 1.72, 2.36 - 0.16 * math.sin(math.pi * ((i % 7) / 7))) for i in range(21)]
tube('StringCord', bpts, 0.004, mat('M_Rubber', (0.02, 0.02, 0.025)), C_room, seg=4)
for i, p_ in enumerate(bpts):
    if i % 2: ico(f'StringBulb{i}', 0.022, (p_[0], p_[1], p_[2] - 0.03), mat('M_String', (1, 0.8, 0.5), emit=(1, 0.66, 0.32), strength=3), C_room, sub=2)
for hx in (-0.72, 0.8):
    lathe(f'HangPot{hx}', [(0, 0), (.07, .0), (.1, .06), (.105, .12), (.09, .12), (.088, .1), (0, .1)], (hx, 1.62, 1.93), mat('M_PotWhite', (0.5, 0.5, 0.47), 0.6), C_room, seg=18)
    tube(f'HangCord{hx}', [(hx, 1.62, 2.02), (hx, 1.62, 2.95)], 0.004, mat('M_Rubber', (0.02, 0.02, 0.025)), C_room, seg=4)
    for i in range(16): leaf(f'HangLeaf{hx}{i}', random.uniform(.18, .34), .045, (hx, 1.62, 2.04), mat('M_Leaf', PAL['leaf']), C_room, yaw=i * 2.4, bend=random.uniform(1.6, 2.2), lift=.9)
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
cm = mat('M_City', PAL['city'], 0.9); cm2 = mat('M_CityFar', (0.018, 0.026, 0.05), 0.95)
wins = [mat('M_WinAmber', (1, .74, .42), emit=(1, .66, .32), strength=1.5), mat('M_WinWhite', (.85, .92, 1), emit=(.72, .84, 1), strength=1.2), mat('M_WinCyan', CYAN, emit=(.2, .75, .9), strength=1.5)]
def window_grid(name, m, cells, c):   # every lit window of one colour is a quad in a single mesh
    bm = bmesh.new()
    for x, y, z, w, h in cells: bm.faces.new([bm.verts.new(p) for p in ((x - w / 2, y, z - h / 2), (x + w / 2, y, z - h / 2), (x + w / 2, y, z + h / 2), (x - w / 2, y, z + h / 2))])
    return from_bm(name, bm, m, c)
cells = [[], [], []]
for layer, (y0, y1, h0, h1, body) in enumerate(((17, 21, 5, 13, cm2), (9.5, 14, 2, 8.5, cm))):
    x = -12 - layer
    while x < 13:
        w = random.uniform(1.0, 2.3); h = random.uniform(h0, h1); y = random.uniform(y0, y1); top = h - 1.5
        box(f'Bldg{layer}_{int(x*10)}', (w, 1.5, h), (x, y, h / 2 - 1.5), body, C_city)
        if random.random() < .5: box(f'BldgTop{layer}_{int(x*10)}', (w * .4, .8, .5), (x + random.uniform(-.2, .2) * w, y, top + .25), body, C_city)
        nx = max(3, int(w / .2)); busy = random.uniform(.12, .5); tone = random.choices((0, 1, 2), (6, 4, 1))[0]
        for r in range(int((h - .6) / .26)):
            for k in range(nx):
                if random.random() < busy: cells[tone if random.random() < .85 else 0].append((x - w / 2 + (k + .5) * w / nx, y - .76, -1.2 + r * .26, w / nx * .55, .13))
        x += w + random.uniform(.05, .5)
for k, nm in enumerate(('Amber', 'White', 'Cyan')): window_grid('Lit' + nm, wins[k], cells[k], C_city)
# hilltop broadcast tower
cyl('BldgHill', 5, 2.2, (-3.2, 24, 1.5), cm2, C_city, seg=20, r2=2.2)
lathe('BldgTower', [(.16, 0), (.12, 2.4), (.42, 2.5), (.46, 2.9), (.3, 3.1), (.07, 3.2), (.03, 5.2), (0, 5.2)], (-3.2, 24, 2.6), cm, C_city, seg=14)
torus('LitTower', .46, .035, (-3.2, 24, 5.3), mat('M_WinAmber', AMBER), C_city, seg=18, ring=5)
ico('LitBeacon', .07, (-3.2, 24, 7.85), mat('M_Beacon', RED, emit=RED, strength=5), C_city)
ico('Moon', 0.6, (5, 20, 6.5), mat('M_Moon', (0.8, 0.85, 1), emit=(0.7, 0.8, 1), strength=1.6), C_city, sub=3)

# ================= DESK =================
C_desk = coll('Desk')
wd = mat('M_Wood', PAL['wood'], 0.55); wdd = mat('M_WoodDark', PAL['woodDark'])
metal = mat('M_Metal', PAL['metal'], 0.35, 0.8); rubber = mat('M_Rubber', (0.02, 0.02, 0.025), 0.9); brass = mat('M_Brass', (0.62, 0.42, 0.18), 0.28, 0.9)
for i in range(5):   # planks with a fine groove between them
    tone = mat(f'M_WoodPlank{i % 3}', [(0.36, 0.22, 0.13), (0.325, 0.195, 0.112), (0.385, 0.24, 0.145)][i % 3], 0.5)
    bbox(f'DeskPlank{i}', (1.5, 0.168, 0.05), (0, -0.19 + i * 0.17, 0.725), tone, C_desk, b=0.003)
bbox('DeskApron', (1.4, 0.03, 0.07), (0, -0.22, 0.665), wdd, C_desk)
for i, (x, y) in enumerate([(-0.68, -0.22), (0.68, -0.22), (-0.68, 0.52), (0.68, 0.52)]):
    bbox(f'DeskLeg{i}', (0.05, 0.05, 0.7), (x, y, 0.35), metal, C_desk)

# desk lamp: weighted base, two sprung arms, brass joints, spun shade
lamp = empty('GRP_Lamp', (0.58, 0.42, 0.75), C_desk)
lathe('LampBase', [(0, 0), (.078, 0), (.082, .006), (.08, .016), (.03, .024), (.014, .032), (.012, .05), (0, .05)], (0, 0, 0), metal, C_desk, seg=32, parent=lamp)
J = [Vector((0, 0, .05)), Vector((0, .07, .27)), Vector((0, -.17, .44))]
for a, b, nm in ((J[0], J[1], 'A'), (J[1], J[2], 'B')):
    for sx in (-.011, .011): tube(f'LampArm{nm}{sx}', [a + Vector((sx, 0, 0)), b + Vector((sx, 0, 0))], .0045, metal, C_desk, seg=10, parent=lamp)
    d = b - a; hel = []; u = d.normalized(); v = Vector((1, 0, 0)); w_ = u.cross(v)
    for k in range(73): t = k / 72; an = t * 12 * 2 * math.pi; hel.append(a + d * (.12 + t * .3) + v * .006 * math.cos(an) + w_ * .006 * math.sin(an))
    tube(f'LampSpring{nm}', hel, .0012, brass, C_desk, seg=4, parent=lamp)
for k, p_ in enumerate(J): cyl(f'LampJoint{k}', .014, .036, p_, brass, C_desk, seg=20, rot=(0, math.pi / 2, 0), parent=lamp)
shade = mat('M_LampShade', (0.10, 0.26, 0.24), 0.35, 0.3)
lathe('LampShade', [(.0, .085), (.022, .085), (.026, .07), (.034, .055), (.078, -.02), (.086, -.045), (.083, -.045), (.074, -.018), (.03, .05), (0, .05)], (0, -.2, .425), shade, C_desk, seg=36, rot=(-.35, 0, 0), parent=lamp)
lathe('LampInner', [(.0815, -.0435), (.073, -.018), (.03, .048), (0, .048)], (0, -.2, .425), mat('M_ShadeInner', (0.9, 0.82, 0.68), 0.5, emit=(1, .72, .4), strength=.12), C_desk, seg=36, rot=(-.35, 0, 0), parent=lamp)
ico('LampBulb', 0.026, (0, -0.205, 0.412), mat('M_Bulb', AMBER, emit=AMBER, strength=5), C_desk, sub=3, parent=lamp)
tube('LampCable', [(.05, .05, .006), (.1, .1, .005), (.12, .16, .005), (.1, .2, -.02), (.1, .2, -.3)], .003, rubber, C_desk, seg=6, parent=lamp)

# plant: glazed pot on a saucer, soil, arching leaves
plant = empty('GRP_Plant', (-0.62, 0.43, 0.75), C_desk)
lathe('PlantSaucer', [(0, 0), (.07, 0), (.082, .012), (.078, .012), (.068, .005), (0, .005)], (0, 0, 0), mat('M_Pot', PAL['pot'], .6), C_desk, seg=30, parent=plant)
lathe('PlantPot', [(0, .005), (.052, .005), (.06, .03), (.074, .1), (.08, .105), (.08, .122), (.072, .122), (.068, .108), (0, .108)], (0, 0, 0), mat('M_Pot', PAL['pot']), C_desk, seg=30, parent=plant)
lathe('PlantSoil', [(.069, .11), (.04, .116), (0, .118)], (0, 0, 0), mat('M_Soil', (0.05, 0.03, 0.02), 1), C_desk, seg=18, parent=plant)
leafs = [mat('M_Leaf', PAL['leaf']), mat('M_LeafLight', (0.18, 0.46, 0.2), 0.6), mat('M_LeafDark', (0.05, 0.24, 0.13), 0.6)]
for m_ in leafs: m_.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .5
for i in range(26):
    ring_ = i / 26; leaf(f'Leaf{i}', .13 + ring_ * .15 + random.uniform(-.02, .02), .036 + ring_ * .018, (math.cos(i * 2.4) * .012, math.sin(i * 2.4) * .012, .112), leafs[i % 3], C_desk, yaw=i * 2.4, bend=.35 + ring_ * .95, lift=1.5 - ring_ * .35, parent=plant)

# books with covers, spines and page blocks
page = mat('M_Pages', (0.78, 0.74, 0.62), 0.95); z = 0.75
for i, (w, d, h, col) in enumerate([(.215, .29, .034, (0.3, 0.08, 0.1)), (.2, .275, .028, (0.07, 0.17, 0.27)), (.185, .255, .04, (0.16, 0.2, 0.15)), (.15, .21, .018, (0.45, 0.33, 0.16))]):
    b_ = empty(f'BookRoot{i}', (-0.385, 0.44, z), C_desk, rot=(0, 0, [-.12, .05, -.04, .22][i])); cov = mat(f'M_Cover{i}', col, .7)
    bbox(f'BookCovB{i}', (w, d, .003), (0, 0, .0015), cov, C_desk, b=.001, seg=1, parent=b_); bbox(f'BookCovT{i}', (w, d, .003), (0, 0, h - .0015), cov, C_desk, b=.001, seg=1, parent=b_)
    bbox(f'BookPages{i}', (w - .012, d - .012, h - .006), (0, .0, h / 2), page, C_desk, b=.001, seg=1, parent=b_)
    bbox(f'BookSpine{i}', (w, .005, h), (0, -d / 2 + .0015, h / 2), cov, C_desk, b=.002, parent=b_)
    for q in (-.32, .32): box(f'BookBand{i}{q}', (.006, .0012, h * .8), (w * q, -d / 2 - .0014, h / 2), brass, C_desk, parent=b_)
    box(f'BookTitle{i}', (w * .38, .0012, h * .22), (0, -d / 2 - .0014, h / 2), brass, C_desk, parent=b_)
    z += h + .0005

# operator clutter: headphones, notebook with a pen, phone, cable
hp = empty('GRP_Phones', (0.3, 0.36, 0.75), C_desk, rot=(0, 0, .5)); foam = mat('M_Foam', (0.03, 0.03, 0.034), .95)
band = [(math.cos(math.pi * k / 18) * .078, .0, .055 + math.sin(math.pi * k / 18) * .085) for k in range(19)]
tube('PhonesBand', band, .0065, metal, C_desk, seg=8, parent=hp); tube('PhonesPad', [(x * .92, y, (z_ - .055) * .92 + .055) for x, y, z_ in band[4:15]], .009, foam, C_desk, seg=8, parent=hp)
for sx in (-1, 1):
    lathe(f'PhonesCup{sx}', [(0, .018), (.03, .018), (.037, .01), (.038, -.004), (.034, -.008), (0, -.008)], (sx * .083, 0, .045), metal, C_desk, seg=24, rot=(0, sx * math.pi / 2, 0), parent=hp)
    torus(f'PhonesCush{sx}', .026, .0105, (sx * .068, 0, .045), foam, C_desk, seg=24, ring=8, rot=(0, math.pi / 2, 0), parent=hp)
    torus(f'PhonesRing{sx}', .02, .0016, (sx * .1015, 0, .045), brass, C_desk, seg=24, ring=5, rot=(0, math.pi / 2, 0), parent=hp)
nb = empty('GRP_Note', (0.05, -0.15, 0.75), C_desk, rot=(0, 0, -.08))
bbox('NoteCover', (.105, .15, .008), (0, 0, .004), mat('M_NoteCover', (0.03, 0.05, 0.07), .7), C_desk, b=.002, parent=nb); box('NoteElastic', (.004, .151, .0088), (.04, 0, .0043), mat('M_NoteBand', (0.45, 0.12, 0.12)), C_desk, parent=nb)
cyl('PenBody', .0042, .12, (-.012, .0, .0125), metal, C_desk, seg=14, rot=(math.pi / 2, 0, .35), parent=nb); cyl('PenTip', .0042, .014, (.011, -.063, .0125), brass, C_desk, seg=14, r2=.0008, rot=(math.pi / 2, 0, .35 ), parent=nb)
ph = empty('GRP_Phone', (-0.6, 0.02, 0.75), C_desk, rot=(0, 0, .3))
bbox('PhoneBody', (.072, .148, .008), (0, 0, .004), metal, C_desk, b=.003, seg=3, parent=ph); bbox('PhoneGlass', (.067, .143, .001), (0, 0, .0082), mat('M_PhoneGlass', (0.01, 0.012, 0.016), .08, .2), C_desk, b=.0004, seg=1, parent=ph)

# ================= LAPTOP =================
C_lap = coll('Laptop')
lap = empty('GRP_Laptop', (0, 0.12, 0.75), C_lap)
alu = mat('M_Alu', PAL['alu'], 0.32, 0.85); key = mat('M_Keys', PAL['plastic'], 0.55); keyL = mat('M_KeyGlow', (0.3, 0.42, 0.5), .5, emit=(.35, .6, .75), strength=.5)
bbox('LaptopBase', (0.36, 0.25, 0.0145), (0, 0, 0.0092), alu, C_lap, b=.005, seg=3, parent=lap)
for x in (-.15, .15):
    for y in (-.1, .1): cyl(f'LaptopFoot{x}{y}', .008, .003, (x, y, .0015), rubber, C_lap, seg=14, parent=lap)
bbox('LaptopWell', (0.316, 0.116, 0.001), (0, 0.045, 0.0165), mat('M_Bezel', PAL['plastic'], 0.5), C_lap, b=.0004, seg=1, parent=lap)
widths = [[1] * 14, [1.5] + [1] * 11 + [1.5], [1.8] + [1] * 10 + [2.2], [2.3] + [1] * 9 + [2.7], [1.1, 1.1, 1.1, 1.3, 5.2, 1.3, 1, 1, .9]]
for r, row in enumerate(widths):
    tot = sum(row); x = -.154
    for k, w in enumerate(row):
        kw = w / tot * .308; bbox(f'Key{r}_{k}', (kw - .0032, .0186, .003), (x + kw / 2, .0905 - r * .0222, .0182), key, C_lap, b=.0008, seg=1, parent=lap)
        if kw < .06: box(f'KeyMark{r}_{k}', (.0045, .0045, .0002), (x + kw / 2, .0905 - r * .0222, .0198), keyL, C_lap, parent=lap)
        x += kw
bbox('LaptopPad', (0.12, 0.072, 0.0008), (0, -0.075, 0.0166), mat('M_Pad', (0.3, 0.32, 0.36), 0.25, 0.7), C_lap, b=.0003, seg=1, parent=lap)
for sx in (-1, 1):   # speaker perforation and side ports
    for a in range(16): cyl(f'Spk{sx}{a}', .0011, .0006, (sx * .1695, .098 - a * .0064, .0166), rubber, C_lap, seg=6, parent=lap)
    for a in range(3): bbox(f'Port{sx}{a}', (.001, .011, .004), (sx * .18, .085 - a * .02, .0092), rubber, C_lap, b=.0004, seg=1, parent=lap)
cyl('HingeBar', .0062, .3, (0, .1255, .016), mat('M_Bezel', PAL['plastic']), C_lap, seg=16, rot=(0, math.pi / 2, 0), parent=lap)
hinge = empty('LaptopHinge', (0, 0.125, 0.016), C_lap, parent=lap, rot=(-0.26, 0, 0))
bbox('LaptopLid', (0.36, 0.0085, 0.235), (0, 0.0045, 0.1175), alu, C_lap, b=.004, seg=3, parent=hinge)
bbox('LaptopBezel', (0.352, 0.0016, 0.227), (0, -0.0005, 0.1175), mat('M_Bezel', PAL['plastic'], 0.5), C_lap, b=.0007, seg=1, parent=hinge)
uv_plane('LaptopScreen', 0.32, 0.2, (0, -0.0025, 0.1175), mat('M_Screen', (0, 0, 0), 0.3, emit=(1, 1, 1), strength=1), C_lap, parent=hinge)
cyl('LaptopCam', .0018, .001, (0, -.0016, .2245), mat('M_CamLens', (0.02, 0.05, 0.09), .1, .5), C_lap, seg=12, rot=(math.pi / 2, 0, 0), parent=hinge)
bbox('CamTape', (.012, .0006, .007), (.004, -.0024, .2245), mat('M_Tape', (0.62, 0.55, 0.3), .9), C_lap, b=.0002, seg=1, rot=(0, .15, 0), parent=hinge)   # a careful operator covers the webcam
tube('LaptopCable', [(.178, .2, .008), (.23, .21, .004), (.27, .27, .004), (.24, .36, .004), (.2, .47, .0), (.2, .47, -.3)], .0028, rubber, C_lap, seg=6, parent=lap)

# ================= COFFEE =================
C_cof = coll('Coffee')
mug = empty('GRP_Mug', (0.32, -0.05, 0.75), C_cof); cer = mat('M_Mug', PAL['mug'], 0.22)
lathe('Saucer', [(0, .002), (.03, .0), (.04, .003), (.066, .009), (.08, .016), (.081, .018), (.078, .0185), (.062, .012), (.036, .0085), (0, .0085)], (0, 0, 0), cer, C_cof, seg=44, parent=mug)
lathe('MugBody', [(0, .009), (.028, .009), (.031, .012), (.036, .022), (.0415, .04), (.0425, .07), (.0432, .103), (.0424, .1055), (.0408, .1045), (.0398, .1), (.0392, .06), (.037, .032), (.03, .02), (0, .019)], (0, 0, 0), cer, C_cof, seg=44, parent=mug)
lathe('MugStripe', [(.0427, .078), (.0431, .079), (.0434, .088), (.043, .089)], (0, 0, 0), mat('M_MugBand', (0.12, 0.3, 0.32), .3), C_cof, seg=44, parent=mug)
tube('MugHandle', [(.04 + .031 * math.sin(math.pi * k / 14) ** .8, 0, .034 + .054 * k / 14) for k in range(15)], .0056, cer, C_cof, seg=10, parent=mug)
lathe('Coffee', [(.0392, 0), (.036, .0006), (0, .0006)], (0, 0, 0.0925), mat('M_Coffee', PAL['coffee'], 0.08), C_cof, seg=36, parent=mug)
sp_ = empty('Spoon', (-.012, -.057, .0178), C_cof, parent=mug, rot=(0, .06, .15)); steel = mat('M_Spoon', (0.6, 0.62, 0.65), .2, .9)
tube('SpoonStem', [(-.03, 0, .001), (0, 0, .0035), (.045, 0, .003)], .0014, steel, C_cof, seg=8, parent=sp_); ico('SpoonBowl', .009, (-.037, 0, .001), steel, C_cof, sub=2, parent=sp_, squash=(1.35, .85, .25))

# ================= RADIO (walkie-talkie) =================
C_rad = coll('Radio')
rad = empty('GRP_Radio', (0.5, -0.12, 0.75), C_rad, rot=(0, 0, -0.35))
pm = mat('M_RadioBody', (0.06, 0.065, 0.07), 0.5)
bbox('RadioBody', (0.065, 0.036, 0.14), (0, 0, 0.07), pm, C_rad, b=.007, seg=3, parent=rad)
bbox('RadioShoulder', (0.058, 0.03, 0.012), (0, 0, 0.142), pm, C_rad, b=.004, parent=rad)
bbox('RadioBatt', (.06, .012, .09), (0, .021, .052), rubber, C_rad, b=.004, parent=rad); bbox('RadioClip', (.018, .004, .06), (0, .031, .085), metal, C_rad, b=.0015, parent=rad)
for sx in (-1, 1):
    for i in range(6): bbox(f'RadioGrip{sx}{i}', (.003, .028, .0045), (sx * .0325, 0, .014 + i * .009), rubber, C_rad, b=.001, seg=1, parent=rad)
bbox('RadioFace', (.054, .002, .034), (0, -.0182, .112), mat('M_Bezel', PAL['plastic'], 0.5), C_rad, b=.0008, seg=1, parent=rad)
cyl('RadioAntBase', .0095, .014, (-.02, 0, .152), metal, C_rad, seg=18, parent=rad)
lathe('RadioAntenna', [(.0072, 0), (.0072, .02), (.0058, .024), (.0055, .108), (.0065, .112), (.0062, .12), (0, .123)], (-.02, 0, .158), rubber, C_rad, seg=16, parent=rad)
for kx, kr, kh in ((.004, .0065, .012), (.02, .0085, .016)):
    cyl(f'RadioKnob{kx}', kr, kh, (kx, 0, .147 + kh / 2), metal, C_rad, seg=18, r2=kr * .9, parent=rad)
    for a in range(12): box(f'RadioRidge{kx}{a}', (.0012, .0012, kh * .8), (kx + math.cos(a * .5236) * kr, math.sin(a * .5236) * kr, .147 + kh / 2), rubber, C_rad, rot=(0, 0, a * .5236), parent=rad)
    box(f'RadioTick{kx}', (.001, kr * .8, .0004), (kx, -kr * .45, .1472 + kh), mat('M_Tick', (.9, .9, .85)), C_rad, parent=rad)
bbox('RadioLED', (0.007, 0.004, 0.004), (0.022, -0.0175, 0.134), mat('M_RadioLED', RED, emit=RED, strength=0.2), C_rad, b=.001, seg=1, parent=rad)
uv_plane('RadioLCD', 0.046, 0.028, (0, -0.0195, 0.112), mat('M_RadioLCD', (0, 0, 0), emit=(1, 1, 1), strength=1), C_rad, parent=rad)
for r in range(5):
    for k in range(9): cyl(f'RadioHole{r}_{k}', .0014, .0008, (-.02 + k * .005, -.0181, .078 - r * .005), rubber, C_rad, seg=6, rot=(math.pi / 2, 0, 0), parent=rad)
for r in range(3):
    for k in range(3): bbox(f'RadioKey{r}_{k}', (.0125, .003, .0075), (-.0165 + k * .0165, -.0183, .044 - r * .0112), mat('M_RadioKey', (.2, .21, .22), .7), C_rad, b=.001, seg=1, parent=rad)
bbox('RadioPTT', (0.004, 0.018, 0.034), (-0.0335, 0, 0.092), mat('M_PTT', (0.75, 0.32, 0.08), .5), C_rad, b=.0018, parent=rad)

# ================= CASE FILE =================
C_file = coll('CaseFile')
cf = empty('GRP_CaseFile', (-0.36, 0.0, 0.75), C_file, rot=(0, 0, 0.16)); man = mat('M_Manila', PAL['manila'], 0.9)
bbox('Folder', (0.24, 0.32, 0.003), (0, 0, 0.0015), man, C_file, b=.001, seg=1, parent=cf); bbox('FolderTab', (.07, .02, .003), (-.06, .168, .0015), man, C_file, b=.001, seg=1, parent=cf)
for k, (dx, a) in enumerate(((.004, .02), (-.003, -.015), (.002, .008))): box(f'FileSheet{k}', (.21, .294, .0006), (.005 + dx, 0, (.0034 + k * .0005)), mat('M_Pages', PAL['paper']), C_file, rot=(0, 0, a), parent=cf)
uv_plane('CaseFilePaper', 0.21, 0.294, (0.005, 0.0, 0.0065), mat('M_Paper', (0, 0, 0), 0.9, emit=(1, 1, 1), strength=1), C_file, parent=cf, facing='+Z')
clip = [(-.005, 0), (-.005, .03), (0, .035), (.005, .03), (.005, -.006), (0, -.011), (-.0075, -.006), (-.0075, .036)]
tube('PaperClip', [(.09 + x, .125 + y, .0078) for x, y in clip], .0009, mat('M_Spoon', PAL['alu']), C_file, seg=6, parent=cf)

# ================= PENDANT LAMP =================
C_pen = coll('Pendant')
cyl('PendantCord', 0.004, 1.2, (0, 0.25, 2.4), rubber, C_pen, seg=8)
lathe('PendantShade', [(.02, .1), (.03, .08), (.05, .06), (.15, -.06), (.17, -.09), (.166, -.09), (.145, -.058), (.045, .055), (0, .06)], (0, .25, 1.76), shade, C_pen, seg=36)
ico('PendantBulb', 0.04, (0, 0.25, 1.7), mat('M_Bulb', AMBER, emit=AMBER, strength=5), C_pen, sub=2)

# ---------- merge: one mesh per parent and material keeps the draw calls low; parts the web page needs by name stay separate ----------
KEEP = {'LaptopScreen', 'Coffee', 'RadioLED', 'RadioLCD', 'CaseFilePaper'}
groups = {}
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    if o.name in KEEP: continue
    # small books etc. hang on their own empties: fold those into the collection root
    c = o.users_collection[0]; pre = 'Lit' if o.name.startswith('Lit') else 'Bldg' if o.name.startswith(('Bldg', 'Moon')) else 'Wall' if o.name.startswith(('Wall', 'Ceiling', 'Floor')) else 'Glass' if 'Glass' in o.name and c is C_room else ''
    groups.setdefault((c.name, o.parent.name if o.parent else '', o.data.materials[0].name, pre), []).append(o)
tris = 0
for (cn, par, mn, pre), objs in groups.items():
    bm = bmesh.new()
    for o in objs:
        t = o.data.copy(); t.transform(Matrix.LocRotScale(o.location, o.rotation_euler, o.scale)); bm.from_mesh(t); bpy.data.meshes.remove(t)
    me = bpy.data.meshes.new(f'{pre}{par or cn}_{mn}'); bm.to_mesh(me); bm.free(); me.materials.append(bpy.data.materials[mn])
    n = bpy.data.objects.new(me.name, me); n.parent = objs[0].parent; bpy.data.collections[cn].objects.link(n)
    for o in objs: bpy.data.objects.remove(o)
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    for p in o.data.polygons: p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(38)); o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
print('triangles:', tris, 'meshes:', sum(o.type == 'MESH' for o in bpy.data.objects))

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
