"""Ghost Tracker - street kit (object bundle for the CCTV city).
Builds low-poly street props with bpy: cars, taxi, police car, bus, scooter, pedestrian parts,
street lamp, traffic light, utility pole, tree, bus stop, vending machine, rooftop and wall units.
Each prop is one collection with a root empty named P_<Name>. The web page instances every
material of a prop separately, so materials named *_Tint are recolored per instance.
Axes: Blender -Y is the prop's forward (becomes +Z in three.js), +X is its left, Z is up.
Run:  python build_street.py  (needs `pip install bpy`)
"""
import bpy, bmesh, math, os, base64, json, random
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
_mats = {}

def mat(name, color, rough=0.7, metal=0.0, emit=None, strength=0.0):
    if name in _mats: return _mats[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    _mats[name] = m; return m

WHITE = (1, 1, 1)
M = {
    'paint': mat('Paint_Tint', WHITE, 0.3, 0.4),
    'glass': mat('CarGlass', (0.02, 0.025, 0.035), 0.08, 0.6),
    'trim': mat('CarTrim', (0.03, 0.03, 0.035), 0.6),
    'tire': mat('Tire', (0.025, 0.025, 0.025), 0.9),
    'rim': mat('Rim', (0.62, 0.64, 0.67), 0.35, 0.35),
    'head': mat('HeadLight', (1, 0.97, 0.88), 0.2, 0, (1, 0.95, 0.82), 6),
    'tail': mat('TailLight', (0.8, 0.05, 0.08), 0.3, 0, (1, 0.05, 0.1), 5),
    'taxi': mat('TaxiSign', (1, 0.75, 0.3), 0.4, 0, (1, 0.62, 0.2), 4),
    'pwhite': mat('PolicePaint', (0.85, 0.87, 0.9), 0.3, 0.3),
    'pstripe': mat('PoliceStripe', (0.05, 0.2, 0.75), 0.4),
    'pred': mat('PoliceRed', (1, 0.1, 0.15), 0.3, 0, (1, 0.1, 0.15), 6),
    'pblue': mat('PoliceBlue', (0.1, 0.35, 1), 0.3, 0, (0.1, 0.35, 1), 6),
    'buswin': mat('BusWindow', (0.5, 0.45, 0.36), 0.2, 0, (1, 0.85, 0.62), 0.55),
    'busled': mat('BusLED', (1, 0.6, 0.1), 0.4, 0, (1, 0.55, 0.1), 5),
    'scoot': mat('ScooterGreen', (0.15, 0.85, 0.45), 0.5, 0, (0.05, 0.4, 0.15), 0.6),
    'steel': mat('Steel', (0.12, 0.13, 0.14), 0.5, 0.6),
    'steelL': mat('SteelLight', (0.42, 0.44, 0.46), 0.45, 0.6),
    'concrete': mat('Concrete', (0.42, 0.41, 0.39), 0.95),
    'skin': mat('Skin_Tint', WHITE, 0.75),
    'hair': mat('Hair_Tint', WHITE, 0.6),
    'shirt': mat('Shirt_Tint', WHITE, 0.85),
    'pants': mat('Pants_Tint', WHITE, 0.85),
    'shoe': mat('Shoe', (0.03, 0.03, 0.035), 0.6),
    'bag': mat('Bag', (0.05, 0.05, 0.06), 0.7),
    'umb': mat('Umbrella_Tint', WHITE, 0.5),
    'lamp': mat('LampLens', (1, 0.86, 0.62), 0.3, 0, (1, 0.78, 0.5), 10),
    'sigR': mat('SigRed', (1, 0.1, 0.1), 0.3),
    'sigA': mat('SigAmber', (1, 0.65, 0.1), 0.3),
    'sigG': mat('SigGreen', (0.1, 1, 0.6), 0.3),
    'sigPR': mat('SigPedRed', (1, 0.1, 0.1), 0.3),
    'sigPG': mat('SigPedGreen', (0.1, 1, 0.6), 0.3),
    'sigPT': mat('SigPedTime', (0.1, 1, 0.6), 0.3),
    'insul': mat('Insulator', (0.75, 0.75, 0.72), 0.4),
    'bark': mat('Bark', (0.12, 0.09, 0.07), 0.95),
    'leaf': mat('Leaf_Tint', WHITE, 0.9),
    'ad': mat('AdPanel', (0.85, 0.92, 1), 0.3, 0, (0.75, 0.88, 1), 3),
    'route': mat('RouteBoard', (0.2, 0.6, 1), 0.3, 0, (0.15, 0.5, 1), 3),
    'vend': mat('VendBody_Tint', WHITE, 0.4, 0.2),
    'vendF': mat('VendFront', (0.95, 0.95, 0.9), 0.3, 0, (0.95, 0.95, 0.88), 3),
    'trash': mat('TrashBag', (0.04, 0.04, 0.045), 0.35),
    'trashW': mat('TrashBagWhite', (0.6, 0.6, 0.58), 0.4),
    'cone': mat('ConeOrange', (1, 0.32, 0.05), 0.5, 0, (0.4, 0.1, 0), 0.6),
    'refl': mat('Reflective', (0.9, 0.9, 0.9), 0.3, 0, (0.3, 0.3, 0.3), 0.6),
    'acbody': mat('ACBody', (0.62, 0.63, 0.6), 0.6),
    'fan': mat('FanGrille', (0.08, 0.08, 0.09), 0.7),
    'tank': mat('WaterTank', (0.15, 0.32, 0.5), 0.5),
    'red': mat('AntennaLight', (1, 0.1, 0.1), 0.3, 0, (1, 0.05, 0.05), 8),
    'manhole': mat('Manhole', (0.09, 0.09, 0.095), 0.5, 0.7),
    'plate': mat('Plate', (0.85, 0.87, 0.85), 0.4, 0, (0.35, 0.36, 0.35), 0.8),
    'tarp': mat('TarpGlow', (1, 0.42, 0.12), 0.8, 0, (1, 0.38, 0.1), 1.4),
    'tarpD': mat('TarpDark', (0.55, 0.2, 0.06), 0.85),
    'well': mat('StairWell', (0.01, 0.01, 0.012), 1.0),
    'stepL': mat('StepEdge', (0.6, 0.6, 0.58), 0.5, 0, (0.25, 0.25, 0.24), 1.0),
    'granite': mat('Granite', (0.28, 0.27, 0.26), 0.6),
    'metro': mat('MetroSign', (0.95, 0.95, 1), 0.3, 0, (0.85, 0.88, 1), 3.5),
    'metroL': mat('MetroLine', (0.55, 0.35, 0.85), 0.3, 0, (0.5, 0.3, 0.9), 3.5),
    'signL': mat('SignLit', (0.35, 0.3, 0.26), 0.5, 0, (0.9, 0.55, 0.3), 0.6),
    'table': mat('Table_Tint', WHITE, 0.5),
    'box': mat('DeliveryBox', (0.88, 0.88, 0.86), 0.5),
    'rail': mat('RailWhite', (0.8, 0.82, 0.8), 0.5, 0.3),
    'railY': mat('RailYellow', (0.95, 0.75, 0.1), 0.5),
    'ir': mat('IRLed', (1, 0.1, 0.1), 0.3, 0, (1, 0.05, 0.05), 6),
    'cctvY': mat('CCTVSign', (1, 0.82, 0.1), 0.4, 0, (0.5, 0.4, 0.05), 0.8),
    'wood': mat('BenchWood', (0.32, 0.2, 0.12), 0.8),
    'hull': mat('HullWhite', (0.82, 0.84, 0.86), 0.35, 0.1),
    'hullB': mat('HullBand', (0.08, 0.2, 0.45), 0.4),
    'cabin': mat('CabinWindow', (1, 0.85, 0.6), 0.2, 0, (1, 0.8, 0.5), 3),
    'bulb': mat('StringBulb', (1, 0.9, 0.6), 0.3, 0, (1, 0.85, 0.5), 8),
}

def coll(name):
    c = bpy.data.collections.new(name); scene.collection.children.link(c); return c

def obj_from_bm(name, bm, m, parent, c, loc=(0, 0, 0), rot=(0, 0, 0)):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(38))   # round bodies shade smoothly, real corners stay crisp
    me.materials.append(m)
    o = bpy.data.objects.new(name, me); o.location = loc; o.rotation_euler = rot; o.parent = parent
    c.objects.link(o); return o

class Prop:
    """One prop = collection + root empty; parts are parented to the root."""
    slot = 0
    def __init__(self, name):
        self.name = name; self.c = coll(name)
        self.root = bpy.data.objects.new('P_' + name, None)
        # lay props out in a row so the .blend is easy to browse; the web page ignores root offsets
        self.root.location = (Prop.slot * 14, 0, 0); Prop.slot += 1
        self.c.objects.link(self.root); self.n = 0
    def _nm(self, part): self.n += 1; return f'{self.name}_{part}_{self.n}'
    def box(self, part, size, loc, m, rot=(0, 0, 0)):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts: v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        return obj_from_bm(self._nm(part), bm, m, self.root, self.c, loc, rot)
    def cyl(self, part, r, h, loc, m, seg=10, r2=None, rot=(0, 0, 0), scale=(1, 1, 1)):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
        for v in bm.verts: v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
        return obj_from_bm(self._nm(part), bm, m, self.root, self.c, loc, rot)
    def ico(self, part, r, loc, m, sub=1, squash=(1, 1, 1)):
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
        for v in bm.verts: v.co = Vector((v.co.x * squash[0], v.co.y * squash[1], v.co.z * squash[2]))
        return obj_from_bm(self._nm(part), bm, m, self.root, self.c, loc)
    def prism(self, part, prof, w0, w1, m, loc=(0, 0, 0), bevel=0.0):
        """Extrude a side profile [(y, z), ...] across X. Width goes from w0 at the lowest z to w1 at the highest
        (tumblehome), which makes car cabins lean in like real ones."""
        zs = [p[1] for p in prof]; z0, z1 = min(zs), max(zs)
        hw = lambda z: (w0 + (w1 - w0) * ((z - z0) / ((z1 - z0) or 1))) / 2
        bm = bmesh.new()
        L = [bm.verts.new((-hw(z), y, z)) for y, z in prof]
        R = [bm.verts.new((hw(z), y, z)) for y, z in prof]
        bm.faces.new(R); bm.faces.new(list(reversed(L)))
        n = len(prof)
        for i in range(n):
            j = (i + 1) % n; bm.faces.new((L[i], L[j], R[j], R[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if bevel:
            try: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
            except Exception as e: print('bevel skipped', part, e)
        bmesh.ops.triangulate(bm, faces=bm.faces, quad_method='BEAUTY', ngon_method='EAR_CLIP')
        return obj_from_bm(self._nm(part), bm, m, self.root, self.c, loc)
    def wheel(self, x, y, r, w):
        rot = (0, math.pi / 2, 0)
        self.cyl('Tire', r, w, (x, y, r), M['tire'], seg=14, rot=rot)
        self.cyl('Rim', r * 0.6, w + 0.02, (x, y, r), M['rim'], seg=10, rot=rot)
    # --- detailed parts, used by the models seen close to a camera ---
    def bbox(self, part, size, loc, m, b=.03, rot=(0, 0, 0), seg=1):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts: v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(b, min(size) * .49), segments=seg, affect='EDGES', profile=.5, clamp_overlap=True)
        return obj_from_bm(self._nm(part), bm, m, self.root, self.c, loc, rot)
    def rings(self, part, rows, m, loc=(0, 0, 0), rot=(0, 0, 0), cap=True):
        """Skin a stack of equal-length point rings (lofted car bodies, torsos, sleeves)."""
        bm = bmesh.new(); R = [[bm.verts.new(q) for q in r] for r in rows]; n = len(R[0])
        for a, b in zip(R, R[1:]):
            for k in range(n): bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
        if cap: bm.faces.new(R[0]); bm.faces.new(R[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return obj_from_bm(self._nm(part), bm, m, self.root, self.c, loc, rot)
    def body(self, part, prof, m, seg=14, loc=(0, 0, 0), rot=(0, 0, 0)):
        """Upright limb or torso: [(z, half width, half depth, y offset), ...]"""
        return self.rings(part, [[(rx * math.cos(2 * math.pi * k / seg), yo + ry * math.sin(2 * math.pi * k / seg), z) for k in range(seg)] for z, rx, ry, yo in prof], m, loc, rot)
    def strut(self, part, a, b, w, d, m):
        a, b = Vector(a), Vector(b); q = (b - a).to_track_quat('Z', 'Y')
        return self.box(part, (w, d, (b - a).length), (a + b) / 2, m, rot=q.to_euler())
    def tubeline(self, part, pts, r, m, seg=8):
        P = [Vector(q) for q in pts]; rows = []; side = None
        for i, q in enumerate(P):
            t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
            side = (t.cross(Vector((0, 1, 0)) if abs(t.y) < .9 else Vector((1, 0, 0))) if side is None else side - t * side.dot(t)).normalized(); up = t.cross(side)
            rr = r[i] if isinstance(r, (list, tuple)) else r
            rows.append([tuple(q + side * rr * math.cos(2 * math.pi * k / seg) + up * rr * math.sin(2 * math.pi * k / seg)) for k in range(seg)])
        return self.rings(part, rows, m)
    def alloy(self, x, y, r, w):
        """Tyre with a rounded shoulder, dished rim, five spokes and a hub."""
        s = 1 if x > 0 else -1; rot = (0, s * math.pi / 2, 0); N = 18
        prof = [(r * .66, -w / 2), (r * .93, -w / 2), (r, -w / 2 + .035), (r, w / 2 - .035), (r * .93, w / 2), (r * .68, w / 2)]
        self.rings('Tire', [[(q * math.cos(2 * math.pi * k / N), q * math.sin(2 * math.pi * k / N), z) for k in range(N)] for q, z in prof], M['tire'], (x, y, r), rot, cap=False)   # open ends: a capped tyre hides the rim
        lip = [(r * .69, w / 2 + .004), (r * .62, w / 2 - .012), (r * .6, w / 2 - .06)]
        self.rings('Lip', [[(q * math.cos(2 * math.pi * k / N), q * math.sin(2 * math.pi * k / N), z) for k in range(N)] for q, z in lip], M['rim'], (x, y, r), rot, cap=False)
        self.cyl('Disc', r * .6, .02, (x + s * (w / 2 - .07), y, r), M['trim'], seg=N, rot=rot)
        for k in range(5):
            a = k * 2 * math.pi / 5; self.box('Spoke', (.03, r * .56, r * .17), (x + s * (w / 2 - .03), y + math.cos(a) * r * .33, r + math.sin(a) * r * .33), M['rim'], rot=(a, 0, 0))
        self.cyl('Hub', r * .16, .05, (x + s * (w / 2 - .02), y, r), M['rim'], seg=10, rot=rot)

# ---------------- vehicles ----------------
def sedan_body(p, paint):
    body = [(-2.3, .3), (-1.85, .3), (-1.8, .6), (-1.42, .7), (-1.04, .6), (-.99, .3), (.99, .3), (1.04, .6), (1.42, .7), (1.8, .6),
            (1.85, .3), (2.3, .3), (2.35, .6), (2.28, .86), (2.0, .95), (1.2, .98), (-.95, .96), (-2.1, .82), (-2.33, .62)]
    p.prism('Body', body, 1.84, 1.76, paint, bevel=.03)
    p.prism('Cabin', [(1.18, .96), (.55, 1.42), (-.35, 1.46), (-.97, .95)], 1.7, 1.24, M['glass'])
    p.prism('Roof', [(.62, 1.37), (.5, 1.445), (-.3, 1.475), (-.42, 1.41)], 1.32, 1.26, paint)
    p.box('Bumper', (1.86, .18, .2), (0, -2.3, .4), M['trim']); p.box('Bumper', (1.86, .16, .2), (0, 2.32, .4), M['trim'])
    p.box('Grille', (.9, .05, .14), (0, -2.33, .6), M['trim'])
    for s in (-1, 1):
        p.box('Head', (.42, .06, .11), (s * .6, -2.31, .7), M['head'])
        p.box('Tail', (.46, .06, .12), (s * .6, 2.33, .76), M['tail'])
        p.box('Mirror', (.18, .1, .1), (s * .95, -.82, 1.0), M['trim'])
        p.wheel(s * .8, -1.42, .33, .24); p.wheel(s * .8, 1.42, .33, .24)
    p.box('Plate', (.52, .03, .11), (0, -2.4, .42), M['plate']); p.box('Plate', (.52, .03, .11), (0, 2.42, .6), M['plate'])

pr = Prop('Car_Sedan_Lo'); sedan_body(pr, M['paint'])

pr = Prop('Car_Taxi_Lo'); sedan_body(pr, M['paint'])
pr.box('Sign', (.5, .18, .2), (0, .1, 1.57), M['taxi'])

pr = Prop('Car_SUV_Lo')
pr.prism('Body', [(-2.35, .38), (-1.9, .38), (-1.85, .72), (-1.45, .82), (-1.05, .72), (-1.0, .38), (1.0, .38), (1.05, .72), (1.45, .82),
                  (1.85, .72), (1.9, .38), (2.35, .38), (2.38, .9), (2.3, 1.12), (-1.05, 1.12), (-2.2, .98), (-2.38, .75)], 1.92, 1.86, M['paint'], bevel=.04)
pr.prism('Cabin', [(2.28, 1.1), (2.18, 1.72), (-.4, 1.76), (-1.08, 1.1)], 1.8, 1.5, M['glass'])
pr.prism('Roof', [(2.2, 1.68), (2.16, 1.8), (-.35, 1.82), (-.5, 1.72)], 1.56, 1.5, M['paint'])
for s in (-1, 1):
    pr.box('Head', (.44, .06, .12), (s * .62, -2.37, .86), M['head'])
    pr.box('Tail', (.12, .06, .4), (s * .86, 2.37, 1.05), M['tail'])
    pr.box('Rail', (.05, 1.8, .05), (s * .62, .9, 1.85), M['trim'])
    pr.wheel(s * .82, -1.45, .38, .26); pr.wheel(s * .82, 1.45, .38, .26)
pr.box('Bumper', (1.9, .2, .25), (0, -2.38, .48), M['trim']); pr.box('Bumper', (1.9, .2, .25), (0, 2.4, .48), M['trim'])
pr.box('Plate', (.52, .03, .11), (0, -2.5, .5), M['plate']); pr.box('Plate', (.52, .03, .11), (0, 2.52, .7), M['plate'])

pr = Prop('Scooter')
pr.box('Deck', (.18, .9, .06), (0, 0, .14), M['scoot'])
pr.cyl('Stem', .025, 1.0, (0, -.42, .62), M['steel'], seg=6, rot=(-.18, 0, 0))
pr.box('Bar', (.5, .04, .04), (0, -.51, 1.1), M['steel'])
for y in (-.45, .45): pr.cyl('Tire', .1, .06, (0, y, .1), M['tire'], seg=10, rot=(0, math.pi / 2, 0))

# ---------------- people (parts placed and animated by the web page) ----------------
pr = Prop('Person_Torso_Lo')      # origin = hip joint (0.92 m above ground)
pr.cyl('Hips', .15, .16, (0, 0, .04), M['pants'], seg=8, scale=(1, .7, 1))
pr.cyl('Chest', .155, .42, (0, 0, .29), M['shirt'], seg=8, r2=.2, scale=(1, .62, 1))
pr.cyl('Shoulders', .2, .1, (0, 0, .55), M['shirt'], seg=8, r2=.1, scale=(1, .62, 1))
pr = Prop('Person_Head_Lo')       # origin = base of the neck (1.52 m)
pr.cyl('Neck', .05, .1, (0, 0, .03), M['skin'], seg=6)
pr.ico('Head', .105, (0, 0, .17), M['skin'], sub=1, squash=(.9, 1, 1.12))
pr.ico('Hair', .113, (0, .014, .2), M['hair'], sub=1, squash=(.93, 1.02, .95))
pr.box('Nose', (.03, .04, .045), (0, -.1, .16), M['skin'])
pr = Prop('Person_Leg_Lo')        # origin = hip joint, hangs down
pr.cyl('Thigh', .082, .46, (0, 0, -.23), M['pants'], seg=7, r2=.07)
pr.cyl('Shin', .066, .42, (0, 0, -.65), M['pants'], seg=7, r2=.052)
pr.box('Shoe', (.1, .26, .08), (0, -.05, -.88), M['shoe'])
pr = Prop('Person_Arm_Lo')        # origin = shoulder joint, hangs down
pr.cyl('Sleeve', .058, .56, (0, 0, -.28), M['shirt'], seg=6, r2=.046)
pr.ico('Hand', .046, (0, 0, -.6), M['skin'], sub=1, squash=(.8, 1, 1.2))
pr = Prop('Umbrella')          # origin = ground under the person
TOP = Vector((.07, -.16, 2.2)); GRIP = Vector((.2, -.4, 1.28)); UP = (TOP - GRIP).normalized(); SIDE = UP.cross(Vector((0, 1, 0))).normalized(); FWD = UP.cross(SIDE)
ring_ = lambda rad, drop, k0=1: [tuple(TOP - UP * (drop + (.035 if k % 2 else 0) * k0) + (SIDE * math.cos(k * math.pi / 8) + FWD * math.sin(k * math.pi / 8)) * rad * (1 if k % 2 == 0 else .955)) for k in range(16)]   # scalloped edge between eight ribs
pr.rings('Canopy', [ring_(.56, .34, -1), ring_(.43, .17, -.6), ring_(.24, .05, -.3), ring_(.02, 0, 0)], M['umb'], cap=False); pr.rings('Under', [ring_(.55, .345, -1), ring_(.3, .12, -.3), ring_(.02, .03, 0)], M['trim'], cap=False)
pr.tubeline('Shaft', [tuple(GRIP), tuple(TOP + UP * .05)], .009, M['steel'], seg=5); pr.tubeline('Grip', [tuple(GRIP - UP * .1), tuple(GRIP + UP * .05)], .016, M['trim'], seg=6)

# ---------------- street furniture ----------------
pr = Prop('UtilityPole')
pr.cyl('Pole', .17, 10.5, (0, 0, 5.25), M['concrete'], seg=8, r2=.12)
pr.box('Cross', (2.0, .12, .12), (0, 0, 9.6), M['steel']); pr.box('Cross', (1.5, .12, .12), (0, 0, 8.8), M['steel'])
for x in (-.9, -.3, .3, .9): pr.cyl('Ins', .045, .16, (x, 0, 9.74), M['insul'], seg=6)
pr.cyl('Transformer', .26, .8, (.32, 0, 7.6), M['steelL'], seg=8)
pr.cyl('Transformer', .22, .7, (-.3, 0, 7.6), M['steelL'], seg=8)
pr.box('Sign', (.04, .45, .9), (.18, 0, 3.0), M['refl'])
pr.box('Ad', (.03, .4, 1.2), (-.18, 0, 2.2), M['insul'])
pr.box('LampArm', (1.3, .07, .07), (.65, 0, 6.3), M['steel'], rot=(0, -.2, 0))
pr.box('LampHead', (.5, .24, .12), (1.3, 0, 6.45), M['steel'])
pr.box('LampLens', (.42, .18, .03), (1.3, 0, 6.38), M['lamp'])

pr = Prop('BusStop')           # open side faces +X (the road)
for y in (-1.9, 1.9):
    for x in (-.7, .7): pr.box('Post', (.08, .08, 2.6), (x, y, 1.3), M['steelL'])
pr.box('Roof', (1.7, 4.2, .12), (0, 0, 2.65), M['steel'])
pr.box('Back', (.04, 3.8, 1.9), (-.7, 0, 1.3), M['glass'])
pr.box('Ad', (.1, 1.2, 1.8), (-.7, 1.4, 1.25), M['ad'])
pr.box('Bench', (.45, 2.2, .08), (-.4, -.4, .48), M['steelL'])
pr.box('Route', (.06, 1.4, .3), (.7, 0, 2.4), M['route'])
pr.cyl('SignPole', .05, 3.0, (.85, -2.3, 1.5), M['steelL'], seg=6)
pr.box('SignBoard', (.05, .6, .5), (.85, -2.3, 2.8), M['route'])

pr = Prop('TrashBags')
pr.ico('Bag', .35, (0, 0, .28), M['trash'], sub=1, squash=(1, 1, .85))
pr.ico('Bag', .3, (.45, .2, .24), M['trashW'], sub=1, squash=(1, 1, .85))
pr.ico('Bag', .28, (.1, .5, .22), M['trash'], sub=1, squash=(1, 1, .85))

pr = Prop('Bollard')
pr.cyl('Post', .09, .85, (0, 0, .43), M['steel'], seg=8)
pr.cyl('Band', .095, .1, (0, 0, .72), M['refl'], seg=8)

pr = Prop('TrafficCone')
pr.cyl('Cone', .2, .72, (0, 0, .4), M['cone'], seg=8, r2=.03)
pr.cyl('Band', .13, .1, (0, 0, .48), M['refl'], seg=8, r2=.11)
pr.box('Foot', (.42, .42, .04), (0, 0, .02), M['cone'])

pr = Prop('Barricade')
pr.box('Panel', (2.0, .08, .9), (0, 0, .65), M['cone'])
pr.box('Stripe', (2.02, .1, .14), (0, 0, .75), M['refl'])
for x in (-.9, .9): pr.box('Foot', (.12, .6, .2), (x, 0, .1), M['steel'])

pr = Prop('RoofAC')
pr.box('Body', (1.2, .8, .9), (0, 0, .45), M['acbody'])
pr.cyl('Fan', .32, .03, (0, 0, .91), M['fan'], seg=10)
pr = Prop('WaterTank')
for x in (-.6, .6): pr.box('Leg', (.12, 1.4, .6), (x, 0, .3), M['steel'])
pr.cyl('Tank', .85, 1.6, (0, 0, 1.4), M['tank'], seg=12)
pr = Prop('Antenna')
pr.cyl('Mast', .05, 4.0, (0, 0, 2.0), M['steelL'], seg=5)
pr.ico('Light', .12, (0, 0, 4.05), M['red'], sub=1)
pr = Prop('WallAC')            # outdoor unit hung on a facade, front faces +X
pr.box('Body', (.32, .8, .58), (.16, 0, 0), M['acbody'])
pr.box('Fan', (.03, .36, .36), (.33, -.08, 0), M['fan'])   # a flat grille: 1600 of these hang on the facades
pr = Prop('Manhole')
pr.cyl('Lid', .38, .03, (0, 0, .015), M['manhole'], seg=12)

# ---------------- Seoul street life ----------------
pr = Prop('MetroEntrance')     # stairs go down toward +Y, the open end faces -Y
pr.box('Well', (2.6, 5.6, .02), (0, 0, .01), M['well'])
for k in range(9): pr.box('Step', (2.4, .05, .02), (0, -2.4 + k * .55, .03), M['stepL'])
for x in (-1.45, 1.45):
    pr.box('Wall', (.3, 6.0, 1.05), (x, .2, .52), M['granite'])
    pr.box('Glass', (.04, 5.4, 1.5), (x, .5, 1.8), M['glass'])
    pr.box('Rail', (.06, 5.6, .06), (x * .9, .2, .95), M['steelL'])
pr.box('BackWall', (3.2, .3, 2.6), (0, 3.15, 1.3), M['granite'])
pr.box('Canopy', (3.3, 6.3, .14), (0, .4, 2.62), M['glass'])
pr.box('CanopyEdge', (3.4, .16, .3), (0, -2.75, 2.55), M['steel'])
pr.box('EdgeSign', (2.2, .04, .2), (0, -2.85, 2.55), M['metro'])
pr.cyl('SignPole', .07, 3.3, (1.9, -2.9, 1.65), M['steel'], seg=8)
pr.box('SignBox', (.14, .9, .9), (1.9, -2.9, 3.5), M['metro'])
pr.box('SignLine', (.16, .55, .55), (1.9, -2.9, 3.5), M['metroL'])

pr = Prop('Pojangmacha')       # orange street-food tent, door flap faces -Y
pr.box('Wall', (2.6, 3.4, 1.9), (0, 0, .95), M['tarp'])
pr.prism('Roof', [(-1.85, 1.9), (1.85, 1.9), (1.85, 2.05), (0, 2.55), (-1.85, 2.05)], 2.8, 2.8, M['tarpD'])
pr.box('Flap', (1.2, .04, 1.4), (0, -1.72, 1.2), M['tarpD'])
for x in (-.9, .9): pr.cyl('Stool', .16, .42, (x, -2.2, .21), M['cone'], seg=8)

pr = Prop('Planter')
pr.box('Box', (1.6, .6, .5), (0, 0, .25), M['concrete'])
for x in (-.5, 0, .5): pr.ico('Shrub', .38, (x, 0, .7), M['leaf'], sub=1, squash=(1, .8, .8))

pr = Prop('AFrameSign')        # sandwich board, faces +X and -X
pr.box('Panel', (.06, .6, .9), (.18, 0, .45), M['signL'], rot=(0, -.2, 0))
pr.box('Panel', (.06, .6, .9), (-.18, 0, .45), M['signL'], rot=(0, .2, 0))
pr.box('Top', (.1, .62, .06), (0, 0, .92), M['steel'])

pr = Prop('TableSet')          # convenience-store plastic table with stools
pr.box('Top', (.8, .8, .04), (0, 0, .72), M['table'])
for x in (-.35, .35):
    for y in (-.35, .35): pr.cyl('Leg', .025, .7, (x, y, .35), M['table'], seg=5)
for x, y in ((-.75, 0), (.75, 0), (0, -.75), (0, .75)): pr.cyl('Stool', .17, .45, (x, y, .23), M['table'], seg=8)

pr = Prop('DeliveryBike')      # parked motorbike with a delivery box, nose toward -Y
pr.bbox('Body', (.3, .7, .34), (0, .2, .56), M['paint'], .06); pr.bbox('Shield', (.36, .1, .56), (0, -.42, .68), M['paint'], .04, rot=(-.2, 0, 0)); pr.box('Floor', (.3, .5, .06), (0, -.15, .36), M['trim'])
pr.bbox('Seat', (.28, .62, .1), (0, .2, .8), M['trim'], .04); pr.bbox('Box', (.48, .48, .45), (0, .55, 1.05), M['box'], .04); pr.box('BoxBand', (.49, .49, .09), (0, .55, 1.0), M['paint'])
pr.cyl('Fork', .03, .8, (0, -.62, .65), M['steel'], seg=6, rot=(.35, 0, 0)); pr.box('Bar', (.62, .05, .05), (0, -.5, 1.02), M['steel']); pr.bbox('Head', (.18, .06, .12), (0, -.5, .88), M['trim'], .03)
for y in (-.62, .5): pr.cyl('Tire', .27, .1, (0, y, .27), M['tire'], seg=16, rot=(0, math.pi / 2, 0)); pr.cyl('Rim', .16, .11, (0, y, .27), M['rim'], seg=10, rot=(0, math.pi / 2, 0))

pr = Prop('GuardRail')         # 2.5 m pedestrian fence along the kerb (runs along Y)
for y in (-1.2, 1.2): pr.box('Post', (.07, .07, 1.0), (0, y, .5), M['rail'])
pr.box('Top', (.06, 2.5, .07), (0, 0, .98), M['rail'])
pr.box('Mid', (.04, 2.5, .05), (0, 0, .25), M['rail'])
for k in (-.8, -.4, 0, .4, .8): pr.box('Bar', (.03, .03, .7), (0, k, .6), M['rail'])   # 5 bars keep it cheap: ~1000 of these line the kerbs
pr.box('Band', (.05, 2.4, .08), (0, 0, .85), M['railY'])

pr = Prop('CCTVPole')          # city camera mast, camera looks toward -Y
pr.cyl('Pole', .12, 6.6, (0, 0, 3.3), M['steelL'], seg=8, r2=.09)
pr.box('Arm', (.08, .9, .08), (0, -.4, 6.45), M['steelL'])
pr.box('Housing', (.28, .6, .28), (0, -.95, 6.3), M['rail'], rot=(-.35, 0, 0))
pr.cyl('Lens', .1, .06, (0, -1.27, 6.18), M['glass'], seg=10, rot=(math.pi / 2 - .35, 0, 0))
pr.ico('IR', .05, (0, -1.2, 6.5), M['ir'], sub=1)
pr.box('Sign', (.03, .55, .4), (.12, 0, 2.8), M['cctvY'])
pr.box('Cabinet', (.3, .5, .7), (-.2, 0, 1.4), M['steelL'])

pr = Prop('Bench')             # riverside bench, seat faces +X
pr.box('Seat', (.45, 1.8, .06), (0, 0, .45), M['wood'])
pr.box('Back', (.06, 1.8, .4), (-.22, 0, .7), M['wood'], rot=(0, -.15, 0))
for y in (-.75, .75): pr.box('Leg', (.45, .06, .45), (0, y, .22), M['steel'])

pr = Prop('CruiseBoat')        # Han River tour boat, bow toward -Y
pr.prism('Hull', [(-12, .2), (10, .2), (12.5, 1.6), (-12.2, 1.8)], 5.0, 5.6, M['hull'], bevel=.1)
pr.prism('Band', [(-12.1, 1.1), (12.2, 1.1), (12.3, 1.35), (-12.15, 1.35)], 5.66, 5.66, M['hullB'])
pr.box('Deck1', (4.6, 15, 2.2), (0, -.5, 2.9), M['hull'])
pr.box('Win1', (4.66, 13.6, .9), (0, -.5, 3.0), M['cabin'])
pr.box('Deck2', (4.0, 8, 1.8), (0, .8, 4.9), M['hull'])
pr.box('Win2', (4.06, 7, .7), (0, .8, 5.0), M['cabin'])
pr.box('Bridge', (2.6, 2.4, 1.2), (0, -3.8, 4.6), M['glass'])
for x in (-2.2, 2.2): pr.box('Rail', (.05, 15, .05), (x, -.5, 4.95), M['steelL'])
for k in range(13):
    pr.ico('Bulb', .1, (2.35, -7.5 + k * 1.2, 4.05), M['bulb'], sub=1); pr.ico('Bulb', .1, (-2.35, -7.5 + k * 1.2, 4.05), M['bulb'], sub=1)
pr.cyl('Mast', .06, 2.5, (0, -1.5, 7.0), M['steelL'], seg=5)
pr.ico('Top', .14, (0, -1.5, 8.3), M['red'], sub=1)

# ---------------- detailed models (drawn near the cameras; the *_Lo versions above take over in the distance) ----------------
random.seed(5)
M.update({
    'pillar': mat('PillarBlack', (0.012, 0.012, 0.014), 0.25, 0.2),
    'seam': mat('Seam', (0.006, 0.006, 0.007), 0.9),
    'chrome': mat('Chrome', (0.7, 0.72, 0.75), 0.15, 0.95),
    'drl': mat('DayLight', (0.9, 0.95, 1), 0.2, 0, (0.85, 0.93, 1), 5),
    'ind': mat('Indicator', (1, 0.45, 0.05), 0.3, 0, (1, 0.35, 0.02), 1.2),
    'shirtD': mat('Trouser_Seam', (0.03, 0.03, 0.035), 0.9),
    'zip': mat('Zipper', (0.5, 0.52, 0.55), 0.35, 0.7),
    'sole': mat('Sole', (0.55, 0.55, 0.52), 0.8),
    'eye': mat('Eye', (0.015, 0.012, 0.01), 0.3),
    'white': mat('ClothWhite', (0.85, 0.86, 0.88), 0.8),
    'navy': mat('PoliceNavy', (0.02, 0.035, 0.09), 0.7),
    'caseR': mat('CaseRed', (0.85, 0.03, 0.04), 0.4),
    'hatY': mat('HardHat', (0.95, 0.62, 0.05), 0.35),
    'helmet': mat('HelmetShell', (0.05, 0.05, 0.06), 0.18, 0.2),
    'visor': mat('VisorGlass', (0.02, 0.025, 0.035), 0.05, 0.7),
    'canvasT': mat('HatCanvas', (0.42, 0.36, 0.22), 0.95),
    'jianH': mat('LongHair', (0.03, 0.018, 0.014), 0.45),
    'droneB': mat('DroneBody', (0.09, 0.1, 0.115), 0.4, 0.4),
    'rotor': mat('RotorDisc', (0.2, 0.22, 0.25), 0.6),
    'droneL': mat('DroneLight', (0.3, 0.75, 1), 0.3, 0, (0.25, 0.65, 1), 7),
    'spike': mat('SpikeSteel', (0.75, 0.77, 0.8), 0.25, 0.9),
    'shut': mat('Shutter', (0.4, 0.42, 0.44), 0.45, 0.6),
    'closed': mat('ClosedSign', (1, 0.12, 0.1), 0.3, 0, (1, 0.08, 0.06), 4),
    'tack': mat('TactileYellow', (0.85, 0.62, 0.08), 0.8),
})
def section(hw, zb, zt, y, crown=.02):
    """Half-rounded car cross-section at one station along the body: sill, door, shoulder line, deck."""
    m_ = zb + (zt - zb) * .55
    R = [(hw * .93, zb), (hw * .99, zb + (zt - zb) * .22), (hw, m_), (hw * .965, zt - (zt - zb) * .1), (hw * .86, zt), (hw * .45, zt + crown)]
    return [(x, y, z) for x, z in R] + [(-x, y, z) for x, z in reversed(R)]

def car_body(p, st, paint): p.rings('Body', [section(hw, zb, zt, y) for y, zb, zt, hw in st], paint)

def greenhouse(p, y, zb, zt, wb, wt, paint, post):
    """y = (windscreen base, roof front, roof rear, rear base). Glass cabin with body-colour roof and pillars."""
    y0, y1, y2, y3 = y
    q = lambda w, yy, z: ((-w, yy, z), (w, yy, z))
    bm = bmesh.new(); a = [bm.verts.new(v) for v in (*q(wb, y0, zb), *q(wb, y3, zb), *q(wt, y1, zt), *q(wt, y2, zt))]
    for f in ((0, 1, 5, 4), (1, 3, 7, 5), (3, 2, 6, 7), (2, 0, 4, 6)): bm.faces.new([a[k] for k in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); obj_from_bm(p._nm('Glass'), bm, M['glass'], p.root, p.c)
    rows = []   # crowned roof skin
    for t in (0, .12, .5, .88, 1):
        yy = y1 - .03 + (y2 - y1 + .06) * t; c = .045 * math.sin(math.pi * (.12 + t * .76)); e = wt + .02
        rows.append([(-e, yy, zt - .015), (-e * .9, yy, zt + c * .6), (-e * .4, yy, zt + c), (e * .4, yy, zt + c), (e * .9, yy, zt + c * .6), (e, yy, zt - .015)])
    p.rings('Roof', rows, paint)
    for s in (-1, 1):
        o = .012 * s
        p.strut('PillarA', (s * wb + o, y0, zb), (s * wt + o, y1, zt), .07, .05, paint); p.strut('PillarC', (s * wb + o, y3, zb), (s * wt + o, y2, zt), .16, .05, paint)
        for yy in post: p.strut('PillarB', (s * wb + o, yy, zb), (s * wt + o, yy, zt), .09, .03, M['pillar'])

def car_trim(p, hw, front, rear, sill, belt, seams, handles, wheel, wy):
    for s in (-1, 1):
        for yy in seams: p.box('Seam', (.012, .014, belt - sill - .12), (s * (hw + .001), yy, (belt + sill) / 2 + .02), M['seam'])
        for yy in handles: p.box('Handle', (.03, .17, .028), (s * (hw + .005), yy, belt - .13), M['chrome'])
        p.box('SideSkirt', (.03, abs(wy[1] - wy[0]) - .9, .08), (s * hw * .97, (wy[0] + wy[1]) / 2, sill + .03), M['trim'])
        p.box('BeltTrim', (.015, 2.0, .02), (s * hw * .985, .1, belt - .015), M['chrome'])
        for yy in wy: p.cyl('Arch', wheel[0] * 1.02, .3, (s * (hw - wheel[1] - .13), yy, wheel[0] + .03), M['seam'], seg=16, rot=(0, math.pi / 2, 0))   # housing behind the wheel

def sedan_hi(p, paint):
    a = lambda c: [(c - .43, .30, 0), (c - .37, .5, 0), (c - .22, .66, 0), (c, .72, 0), (c + .22, .66, 0), (c + .37, .5, 0), (c + .43, .30, 0)]
    top = lambda y: .78 + .17 * min(1, max(0, (y + 2.3) / 1.2)) if y < 0 else .97 - .06 * max(0, (y - 1.4) / .9)
    ys = [(-2.37, .44, .6), (-2.33, .34, .70), (-2.2, .28, .78), (-2.0, .28, 0)] + a(-1.42) + [(-.8, .27, 0), (0, .27, 0), (.8, .27, 0)] + a(1.42) + [(2.05, .3, 0), (2.25, .34, 0), (2.34, .42, .86), (2.37, .52, .76)]
    wid = lambda y: .92 - .13 * max(0, (abs(y) - 1.75) / .6) ** 2
    car_body(p, [(y, zb, zt or top(y), wid(y)) for y, zb, zt in ys], paint)
    greenhouse(p, (-1.06, -.38, .62, 1.42), .94, 1.43, .80, .62, paint, (.14,))
    car_trim(p, .92, -2.37, 2.37, .28, .94, (-.92, .12, 1.0), (-.02, .9), (.335, .22), (-1.42, 1.42))
    p.box('Grille', (.86, .03, .16), (0, -2.37, .58), M['pillar'])
    for k in range(4): p.box('Slat', (.82, .012, .012), (0, -2.39, .525 + k * .036), M['chrome'])
    p.box('Intake', (1.3, .04, .11), (0, -2.32, .38), M['pillar']); p.box('Diffuser', (1.3, .04, .12), (0, 2.35, .42), M['pillar'])
    for s in (-1, 1):
        p.bbox('Head', (.36, .1, .1), (s * .63, -2.29, .69), M['head'], .03, rot=(0, 0, s * .22)); p.box('DRL', (.38, .02, .018), (s * .63, -2.345, .625), M['drl'], rot=(0, 0, s * .22))
        p.bbox('Tail', (.42, .08, .1), (s * .6, 2.325, .78), M['tail'], .02, rot=(0, 0, -s * .14)); p.box('Ind', (.1, .05, .05), (s * .78, 2.31, .69), M['ind'])
        p.bbox('Mirror', (.2, .13, .13), (s * .98, -.78, 1.02), paint, .035); p.box('MirrorGlass', (.15, .01, .09), (s * .99, -.712, 1.02), M['chrome'])
        p.strut('Wiper', (s * .12, -1.03, .985), (s * .12 - .3, -.82, 1.13), .012, .012, M['seam'])
        p.cyl('Exhaust', .035, .08, (s * .55, 2.36, .36), M['chrome'], seg=10, rot=(math.pi / 2, 0, 0))
    p.box('TailBar', (.8, .03, .02), (0, 2.372, .8), M['tail'])
    p.box('Plate', (.52, .02, .11), (0, -2.4, .44), M['plate']); p.box('Plate', (.52, .02, .11), (0, 2.38, .6), M['plate'])
    p.tubeline('Antenna', [(0, .55, 1.46), (0, .7, 1.6)], .008, M['seam'], seg=5)

pr = Prop('Car_Sedan'); sedan_hi(pr, M['paint'])
pr = Prop('Car_Taxi'); sedan_hi(pr, M['paint'])
pr.bbox('SignBase', (.6, .2, .05), (0, .1, 1.5), M['trim'], .02); pr.bbox('Sign', (.54, .16, .17), (0, .1, 1.6), M['taxi'], .05, seg=2)
for s in (-1, 1): pr.box('DoorBand', (.01, 1.7, .16), (s * .926, .05, .62), M['white'])

pr = Prop('Car_Police'); sedan_hi(pr, M['pwhite'])
for s in (-1, 1):
    pr.box('Stripe', (.012, 1.75, .17), (s * .925, 0, .62), M['pstripe']); pr.box('Stripe2', (.013, 1.75, .035), (s * .926, 0, .755), M['pred'])
    pr.box('PushBar', (.05, .06, .42), (s * .34, -2.46, .55), M['trim'])
pr.box('PushBar', (1.1, .05, .05), (0, -2.47, .72), M['trim']); pr.box('PushBar', (1.1, .05, .05), (0, -2.47, .44), M['trim'])
pr.box('HoodStripe', (.5, .5, .01), (0, -1.75, .91), M['pstripe'], rot=(-.08, 0, 0))
pr.bbox('Bar', (1.2, .3, .06), (0, .05, 1.52), M['trim'], .02); pr.bbox('BarMid', (.2, .26, .12), (0, .05, 1.6), M['white'], .03)
pr.bbox('Red', (.46, .27, .13), (-.35, .05, 1.61), M['pred'], .05, seg=2); pr.bbox('Blue', (.46, .27, .13), (.35, .05, 1.61), M['pblue'], .05, seg=2)

pr = Prop('Car_SUV')
arch = lambda c: [(c - .49, .38, 0), (c - .42, .62, 0), (c - .25, .8, 0), (c, .86, 0), (c + .25, .8, 0), (c + .42, .62, 0), (c + .49, .38, 0)]
suv = [(-2.42, .5, .78), (-2.38, .42, .92), (-2.2, .38, 1.0), (-2.02, .38, 0)] + arch(-1.45) + [(-.8, .36, 0), (0, .36, 0), (.8, .36, 0)] + arch(1.45) + [(2.1, .38, 0), (2.34, .42, 1.12), (2.42, .5, 1.05)]
car_body(pr, [(y, zb, zt or 1.03 + .1 * min(1, max(0, (y + 2) / 1.2)), .97 - .1 * max(0, (abs(y) - 1.95) / .47) ** 2) for y, zb, zt in suv], M['paint'])
greenhouse(pr, (-1.08, -.42, 2.0, 2.32), 1.1, 1.72, .86, .70, M['paint'], (.12, 1.18))
car_trim(pr, .97, -2.42, 2.42, .38, 1.12, (-.94, .12, 1.12), (-.04, .96), (.385, .25), (-1.45, 1.45))
pr.box('Grille', (1.0, .03, .26), (0, -2.41, .74), M['pillar'])
for k in range(5): pr.box('Slat', (.94, .012, .014), (0, -2.43, .64 + k * .05), M['chrome'])
for s in (-1, 1):
    pr.bbox('Head', (.36, .1, .13), (s * .67, -2.35, .88), M['head'], .03, rot=(0, 0, s * .2)); pr.box('Fog', (.16, .03, .06), (s * .68, -2.42, .56), M['drl'])
    pr.bbox('Tail', (.12, .1, .42), (s * .82, 2.38, 1.0), M['tail'], .03); pr.bbox('Mirror', (.2, .14, .16), (s * 1.03, -.8, 1.2), M['paint'], .035)
    pr.bbox('RoofRail', (.045, 2.1, .045), (s * .62, .8, 1.82), M['chrome'], .015)
    pr.box('Cladding', (.03, 1.9, .1), (s * .965, 0, .46), M['trim'])
pr.bbox('Spoiler', (1.3, .3, .05), (0, 2.1, 1.76), M['paint'], .02)
pr.box('Bumper', (1.6, .06, .14), (0, -2.42, .5), M['trim']); pr.box('Bumper', (1.6, .06, .16), (0, 2.42, .54), M['trim'])
pr.box('Plate', (.52, .02, .11), (0, -2.46, .52), M['plate']); pr.box('Plate', (.52, .02, .11), (0, 2.46, .74), M['plate'])

pr = Prop('Bus')
sec = lambda y, k=1.0, dz=0: [(x * k, y, z + dz) for x, z in ((1.24, .36), (1.26, .8), (1.26, 2.7), (1.2, 2.92), (1.02, 3.04), (-1.02, 3.04), (-1.2, 2.92), (-1.26, 2.7), (-1.26, .8), (-1.24, .36))]
pr.rings('Body', [sec(-5.66, .9), sec(-5.58, .97), sec(-5.4), sec(5.45), sec(5.6, .98), sec(5.66, .92)], M['paint'])
for s in (-1, 1):
    pr.box('Band', (.012, 10.0, 1.24), (s * 1.262, .28, 1.95), M['pillar'])   # dark glass band with lit panes inside it
    for k in range(7):
        if s < 0 and k in (0, 4): continue
        pr.bbox('Pane', (.014, 1.28, 1.0), (s * 1.268, -4.1 + k * 1.45, 1.98), M['buswin'], .006); pr.box('Sash', (.02, 1.28, .03), (s * 1.27, -4.1 + k * 1.45, 2.22), M['pillar'])
    pr.box('Skirt', (.02, 10.8, .2), (s * 1.255, 0, .47), M['trim']); pr.box('Stripe', (.014, 10.9, .1), (s * 1.263, 0, 1.12), M['white'])
    pr.box('MirrorArm', (.4, .05, .05), (s * 1.4, -5.55, 2.6), M['trim']); pr.bbox('Mirror', (.1, .16, .42), (s * 1.6, -5.58, 2.36), M['trim'], .03)
    pr.bbox('Head', (.4, .06, .18), (s * .84, -5.655, .78), M['head'], .03); pr.box('DRL', (.42, .03, .03), (s * .84, -5.66, .64), M['drl'])
    pr.bbox('Tail', (.18, .06, .5), (s * 1.0, 5.65, 1.15), M['tail'], .03); pr.box('Ind', (.16, .05, .12), (s * 1.0, 5.65, 1.52), M['ind'])
    for yy in (-3.5, 3.2): pr.cyl('Arch', .6, .5, (s * 1.014, yy, .62), M['seam'], seg=20, rot=(0, math.pi / 2, 0))
for yy in (-4.75, 1.7):   # folding doors on the kerb side
    for d_ in (-.3, .3): pr.bbox('Door', (.03, .56, 2.15), (-1.27, yy + d_, 1.5), M['glass'], .01); pr.box('DoorFrame', (.035, .04, 2.2), (-1.275, yy + d_ * 2.05, 1.5), M['chrome'])
pr.bbox('Windshield', (2.1, .05, 1.35), (0, -5.655, 1.85), M['visor'], .02); pr.box('WindPost', (.04, .06, 1.35), (0, -5.66, 1.85), M['pillar'])
pr.box('DestBox', (1.9, .05, .34), (0, -5.655, 2.76), M['pillar']); pr.box('Dest', (1.6, .06, .22), (0, -5.665, 2.76), M['busled']); pr.box('SideDest', (.03, 1.1, .2), (-1.275, -3.0, 2.68), M['busled'])
pr.box('RearWin', (1.8, .04, .8), (0, 5.655, 2.25), M['buswin']); pr.box('RearNo', (.7, .05, .22), (0, 5.66, 2.82), M['busled']); pr.box('RearAd', (1.7, .04, .62), (0, 5.66, 1.35), M['ad'])
for k in range(5): pr.box('Vent', (1.3, .03, .03), (0, 5.665, .66 + k * .06), M['pillar'])
for yy, L in ((-2.6, 2.3), (2.2, 2.8)):
    pr.bbox('RoofPod', (1.7, L, .28), (0, yy, 3.16), M['acbody'], .08)
    for k in range(3): pr.cyl('RoofFan', .28, .03, (0, yy - L * .3 + k * L * .3, 3.31), M['fan'], seg=16)
for yy in (-4.6, -.2, 4.6): pr.bbox('Hatch', (.8, .7, .08), (0, yy, 3.07), M['white'], .03)
pr.box('Plate', (.52, .02, .11), (0, 5.67, .5), M['plate']); pr.box('Plate', (.52, .02, .11), (0, -5.67, .5), M['plate'])

pr = Prop('Wheel')             # origin = hub, outer face toward +X; scaled to fit each vehicle (.335 m radius, .22 m wide)
pr.alloy(1e-6, 0, .335, .22)
for o_ in pr.root.children: o_.location.z -= .335

def lamps(p, x, z, y0, y1, h=(.3, .08, .14), t=(.12, .06, .34), tz=None):
    for s in (-1, 1): p.bbox('Head', h, (s * x, y0, z), M['head'], .03); p.bbox('Tail', t, (s * x, y1, tz or z), M['tail'], .02)
def plates(p, y0, y1, z0, z1): p.box('Plate', (.52, .02, .11), (0, y0, z0), M['plate']); p.box('Plate', (.52, .02, .11), (0, y1, z1), M['plate'])

# one-tonne delivery truck with a box body, the one seen on every Korean street
def truck(p, hi):
    p.prism('Cab', [(-2.5, .42), (-2.56, .8), (-2.5, 1.12), (-2.12, 1.92), (-1.95, 1.99), (-1.02, 1.99), (-1.0, .42)], 1.72, 1.5, M['paint'], bevel=.04 if hi else 0)
    p.prism('Windscreen', [(-2.53, 1.14), (-2.17, 1.86), (-2.1, 1.86), (-2.4, 1.14)], 1.5, 1.36, M['glass'])
    for s in (-1, 1): p.prism('SideGlass', [(-2.28, 1.16), (-1.98, 1.82), (-1.22, 1.82), (-1.22, 1.16)], .03, .03, M['glass'], loc=(s * .775, 0, 0))
    p.box('Frame', (.9, 4.0, .16), (0, .45, .52), M['trim']); (p.bbox if hi else p.box)('Cargo', (1.76, 3.45, 1.72), (0, .82, 1.56), M['box'])
    lamps(p, .62, .84, -2.55, 2.56, (.34, .08, .18), (.2, .05, .12), .56); plates(p, -2.6, 2.58, .56, .72); p.box('Bumper', (1.7, .14, .2), (0, -2.5, .48), M['trim'])
    if not hi: return
    p.box('Grille', (.8, .03, .1), (0, -2.565, .98), M['pillar'])
    for s in (-1, 1):
        p.box('Rail', (.03, 3.46, .07), (s * .885, .82, .74), M['chrome']); p.box('Rail', (.03, 3.46, .05), (s * .885, .82, 2.4), M['chrome']); p.box('RearPost', (.06, .03, 1.7), (s * .85, 2.55, 1.56), M['chrome'])
        p.box('Seam', (.012, .014, .9), (s * .845, -1.12, 1.0), M['seam']); p.box('Handle', (.03, .16, .03), (s * .855, -1.3, 1.06), M['trim']); p.strut('MirrorArm', (s * .8, -2.25, 1.5), (s * 1.0, -2.35, 1.5), .03, .03, M['trim']); p.bbox('Mirror', (.13, .07, .3), (s * 1.02, -2.36, 1.38), M['trim'], .03)
        p.box('Guard', (.03, 1.5, .05), (s * .8, .1, .56), M['steelL']); p.box('Guard', (.03, 1.5, .05), (s * .8, .1, .4), M['steelL']); p.box('Hinge', (.02, .04, 1.5), (s * .78, 2.56, 1.56), M['steelL']); p.box('Ind', (.12, .05, .1), (s * .42, 2.55, .56), M['ind'])
        p.box('SideBand', (.012, 3.0, .3), (s * .886, .82, 1.9), M['paint']); p.strut('Wiper', (s * .1, -2.545, 1.15), (s * .1 - .42, -2.42, 1.35), .014, .014, M['seam'])
        for yy in (-1.72, 1.5): p.cyl('Arch', .36, .3, (s * .52, yy, .36), M['seam'], seg=14, rot=(0, math.pi / 2, 0))
    p.box('DoorSeam', (.02, .02, 1.66), (0, 2.556, 1.56), M['seam']); p.box('Latch', (.03, .04, 1.2), (.08, 2.57, 1.5), M['steel']); p.box('Underride', (1.6, .06, .1), (0, 2.5, .38), M['steelL']); p.bbox('Fairing', (1.4, .5, .3), (0, -1.45, 2.1), M['paint'], .1)
def low_wheels(p, x, ys, r_, w_):
    for s in (-1, 1):
        for yy in ys: p.wheel(s * x, yy, r_, w_)
pr = Prop('Car_Truck'); truck(pr, True)
pr = Prop('Car_Truck_Lo'); truck(pr, False); low_wheels(pr, .74, (-1.72, 1.5), .33, .22)

pr = Prop('Car_Van')           # nine-seat people carrier
varch = lambda c: [(c - .46, .34, 0), (c - .4, .58, 0), (c - .23, .74, 0), (c, .8, 0), (c + .23, .74, 0), (c + .4, .58, 0), (c + .46, .34, 0)]
van = [(-2.56, .46, .74), (-2.5, .38, .88), (-2.32, .34, 1.0)] + varch(-1.62) + [(-.9, .32, 0), (0, .32, 0), (.9, .32, 0)] + varch(1.6) + [(2.3, .36, 0), (2.5, .42, 0), (2.56, .52, 1.08)]
car_body(pr, [(y, zb, zt or 1.06 + .1 * min(1, max(0, (y + 2.3) / .8)), .97 - .1 * max(0, (abs(y) - 2.1) / .46) ** 2) for y, zb, zt in van], M['paint'])
greenhouse(pr, (-2.02, -1.2, 2.36, 2.5), 1.13, 1.92, .88, .76, M['paint'], (-.62, .5, 1.55))
car_trim(pr, .97, -2.56, 2.56, .34, 1.15, (-.98, .1, 1.2), (-.1, .3), (.35, .23), (-1.62, 1.6))
for s in (-1, 1): pr.box('Track', (.012, 1.5, .02), (s * .972, 1.35, .98), M['seam']); pr.bbox('Mirror', (.2, .13, .18), (s * 1.03, -1.5, 1.22), M['paint'], .03); pr.box('Fog', (.18, .03, .06), (s * .7, -2.545, .52), M['drl'])
pr.box('LightBar', (1.5, .03, .03), (0, -2.52, .93), M['drl']); lamps(pr, .68, .76, -2.5, 2.5, (.3, .1, .16), (.12, .08, .62), 1.2); plates(pr, -2.59, 2.57, .5, .82); pr.box('Grille', (1.0, .03, .2), (0, -2.55, .64), M['pillar']); pr.box('Bumper', (1.7, .06, .14), (0, 2.54, .48), M['trim'])
pr = Prop('Car_Van_Lo')
pr.prism('Body', [(-2.55, .36), (2.55, .36), (2.55, 1.15), (-2.1, 1.12), (-2.52, .9)], 1.94, 1.88, M['paint'], bevel=.04); pr.prism('Cabin', [(-2.05, 1.12), (-1.25, 1.9), (2.38, 1.9), (2.5, 1.12)], 1.78, 1.52, M['glass']); pr.prism('Roof', [(-1.3, 1.87), (-1.2, 1.97), (2.3, 1.97), (2.4, 1.87)], 1.56, 1.46, M['paint'])
lamps(pr, .68, .76, -2.55, 2.55, (.3, .05, .14), (.12, .05, .5), 1.2); plates(pr, -2.57, 2.57, .5, .82); low_wheels(pr, .85, (-1.62, 1.6), .35, .23)

pr = Prop('Car_Compact')       # city car
carch = lambda c: [(c - .38, .28, 0), (c - .33, .46, 0), (c - .19, .6, 0), (c, .65, 0), (c + .19, .6, 0), (c + .33, .46, 0), (c + .38, .28, 0)]
com = [(-1.8, .42, .62), (-1.75, .32, .74), (-1.62, .28, .82)] + carch(-1.17) + [(-.6, .26, 0), (0, .26, 0), (.6, .26, 0)] + carch(1.2) + [(1.66, .3, 0), (1.77, .4, .9)]
car_body(pr, [(y, zb, zt or .84 + .12 * min(1, max(0, (y + 1.6) / .9)), .8 - .1 * max(0, (abs(y) - 1.35) / .45) ** 2) for y, zb, zt in com], M['paint'])
greenhouse(pr, (-1.0, -.42, 1.42, 1.68), .95, 1.48, .72, .58, M['paint'], (.25,))
car_trim(pr, .8, -1.8, 1.77, .26, .95, (-.72, .26, .92), (.08,), (.29, .18), (-1.17, 1.2))
for s in (-1, 1): pr.bbox('Head', (.24, .16, .17), (s * .53, -1.72, .72), M['head'], .05, seg=2); pr.box('Fog', (.12, .03, .05), (s * .52, -1.79, .44), M['drl']); pr.bbox('Tail', (.14, .08, .28), (s * .58, 1.72, .84), M['tail'], .03); pr.bbox('Mirror', (.16, .12, .12), (s * .86, -.74, 1.0), M['paint'], .03)
pr.box('Grille', (.6, .03, .09), (0, -1.79, .5), M['pillar']); plates(pr, -1.82, 1.79, .4, .64); pr.bbox('Spoiler', (1.0, .18, .04), (0, 1.5, 1.5), M['paint'], .015)
pr = Prop('Car_Compact_Lo')
pr.prism('Body', [(-1.78, .3), (1.75, .3), (1.77, .95), (-1.0, .93), (-1.7, .8)], 1.6, 1.54, M['paint'], bevel=.04); pr.prism('Cabin', [(-1.02, .93), (-.42, 1.46), (1.42, 1.46), (1.68, .94)], 1.46, 1.16, M['glass']); pr.prism('Roof', [(-.46, 1.44), (-.36, 1.52), (1.36, 1.52), (1.46, 1.44)], 1.2, 1.12, M['paint'])
lamps(pr, .52, .68, -1.75, 1.76, (.26, .06, .14), (.14, .05, .24), .84); plates(pr, -1.8, 1.79, .4, .64); low_wheels(pr, .7, (-1.17, 1.2), .29, .18)

pr = Prop('Moto')              # delivery rider under way
tube = lambda part, pts, r_, m_: pr.tubeline(part, pts, r_, m_, seg=7)
for yy in (-.66, .58):
    pr.rings('Tire', [[(x_, yy + q_ * math.cos(k * math.pi / 9), .28 + q_ * math.sin(k * math.pi / 9)) for k in range(18)] for x_, q_ in ((-.05, .2), (-.05, .26), (0, .285), (.05, .26), (.05, .2))], M['tire'], cap=False); pr.cyl('Rim', .2, .09, (0, yy, .28), M['rim'], seg=14, rot=(0, math.pi / 2, 0))
pr.rings('Fairing', [[(-w_, y, z0), (w_, y, z0), (w_ * .9, y, z1), (-w_ * .9, y, z1)] for y, w_, z0, z1 in ((-.5, .1, .55, .95), (-.42, .19, .32, 1.02), (-.3, .19, .28, .62), (.0, .17, .28, .42), (.12, .17, .3, .72), (.5, .16, .42, .78), (.74, .08, .6, .76))], M['paint'])
pr.bbox('Seat', (.26, .66, .09), (0, .34, .81), M['trim'], .035); tube('Fork', [(0, -.66, .28), (0, -.5, .92)], .035, M['steel']); tube('Bar', [(-.33, -.36, 1.07), (0, -.46, 1.03), (.33, -.36, 1.07)], .016, M['steel'])
pr.bbox('Head', (.2, .06, .13), (0, -.53, .86), M['head'], .03); pr.bbox('Tail', (.18, .05, .07), (0, .78, .72), M['tail'], .02); pr.bbox('Box', (.46, .46, .44), (0, .72, 1.12), M['box'], .04); pr.box('BoxBand', (.47, .47, .1), (0, .72, 1.08), M['paint']); pr.box('Plate', (.2, .02, .14), (0, .84, .55), M['plate']); pr.cyl('Pipe', .045, .5, (.17, .5, .34), M['chrome'], seg=10, rot=(math.pi / 2 - .15, 0, 0))
pr.body('Jacket', [(.84, .15, .12, .22), (.95, .16, .125, .2), (1.15, .18, .13, .13), (1.3, .195, .125, .09), (1.38, .15, .1, .08), (1.43, .07, .07, .07)], M['shirt']); pr.body('ReflB', [(1.1, .1765, .1325, .146), (1.14, .181, .134, .134)], M['refl'])
for s in (-1, 1):
    tube('Thigh', [(s * .1, .22, .87), (s * .17, -.06, .84), (s * .18, -.2, .78)], [.085, .075, .062], M['pants']); tube('Shin', [(s * .18, -.2, .79), (s * .17, -.08, .5), (s * .16, -.1, .38)], [.062, .056, .05], M['pants']); pr.bbox('Shoe', (.1, .27, .1), (s * .16, -.14, .37), M['shoe'], .03)
    tube('Sleeve', [(s * .19, .08, 1.34), (s * .29, -.06, 1.18), (s * .3, -.3, 1.1)], [.058, .05, .042], M['shirt']); pr.ico('Glove', .045, (s * .3, -.36, 1.09), M['trim'], sub=1)
pr.body('Helmet', [(1.42, .09, .1, .03), (1.48, .118, .135, .025), (1.57, .125, .145, .022), (1.65, .11, .125, .025), (1.7, .07, .08, .03), (1.72, .02, .03, .03)], M['helmet'], seg=16); pr.bbox('Visor', (.2, .05, .1), (0, -.105, 1.565), M['visor'], .02)

# --- people: rounded bodies with clothes, joints and faces ---
def torso_hi(p, shirt):
    p.body('Hips', [(-.07, .1, .085, 0), (-.03, .148, .105, 0), (.05, .152, .108, 0), (.12, .143, .1, 0)], M['pants'])
    p.body('Jacket', [(.045, .164, .12, 0), (.055, .17, .126, 0), (.12, .158, .118, 0), (.22, .16, .115, 0), (.36, .184, .126, 0), (.47, .198, .124, .004), (.54, .188, .108, .008), (.585, .13, .085, .01), (.61, .075, .066, .012)], shirt)
    p.body('Collar', [(.585, .078, .07, .008), (.635, .068, .062, .012), (.64, .06, .054, .012)], shirt, seg=12)
    p.box('Zip', (.012, .006, .42), (0, -.124, .33), M['zip'], rot=(-.012, 0, 0))
    for s in (-1, 1): p.box('Pocket', (.07, .006, .012), (s * .09, -.113, .17), M['shirtD'], rot=(0, s * .5, 0))
def head_hi(p):
    p.body('Neck', [(-.03, .054, .052, .01), (.07, .048, .05, .004)], M['skin'], seg=10)
    p.body('Head', [(.052, .03, .032, -.03), (.062, .05, .058, -.018), (.095, .07, .082, -.008), (.14, .079, .094, 0), (.19, .083, .1, .003), (.235, .078, .096, .006), (.275, .058, .074, .01), (.298, .025, .034, .012)], M['skin'], seg=14)
    for s in (-1, 1): p.ico('Ear', .02, (s * .083, .008, .165), M['skin'], sub=1, squash=(.45, .8, 1.2)); p.box('Eye', (.02, .006, .008), (s * .032, -.0935, .18), M['eye']); p.box('Brow', (.03, .006, .005), (s * .033, -.094, .2), M['eye'])
    p.prism('Nose', [(-.092, .185), (-.118, .145), (-.09, .14)], .03, .014, M['skin']); p.box('Mouth', (.034, .005, .005), (0, -.0885, .112), M['shirtD'])
    p.body('Hair', [(.15, .083, .05, .055), (.18, .088, .078, .032), (.21, .089, .101, .008), (.25, .083, .101, .007), (.285, .064, .08, .01), (.308, .028, .036, .012)], M['hair'], seg=14)
    p.box('Fringe', (.12, .03, .03), (0, -.083, .243), M['hair'], rot=(.4, 0, 0))
def thigh_hi(p):    # origin = hip joint
    p.body('Thigh', [(.03, .07, .085, 0), (-.08, .083, .092, 0), (-.25, .073, .08, -.004), (-.4, .062, .068, -.01), (-.46, .056, .062, -.01), (-.5, .034, .04, -.01)], M['pants'], seg=12)
def shin_hi(p):     # origin = knee joint
    p.body('Shin', [(.045, .036, .044, -.012), (0, .058, .065, -.012), (-.09, .057, .068, .002), (-.2, .057, .067, .008), (-.35, .053, .06, .004), (-.385, .058, .068, .002)], M['pants'], seg=12)
    p.body('Shoe', [(-.47, .046, .13, -.045), (-.45, .05, .136, -.045), (-.42, .046, .11, -.03), (-.385, .04, .056, 0), (-.35, .038, .045, 0)], M['shoe'], seg=12); p.body('Sole', [(-.482, .05, .138, -.045), (-.462, .052, .14, -.045)], M['sole'], seg=12)
def upper_arm_hi(p, shirt):   # origin = shoulder joint
    p.body('Sleeve', [(.05, .022, .03, .004), (.03, .046, .052, .004), (-.02, .056, .06, .002), (-.1, .054, .058, 0), (-.2, .049, .052, 0), (-.28, .046, .049, 0), (-.32, .028, .032, 0)], shirt, seg=10)
def forearm_hi(p, shirt):     # origin = elbow joint
    p.body('Sleeve', [(.035, .028, .032, 0), (0, .046, .049, 0), (-.11, .044, .046, 0), (-.21, .039, .04, 0), (-.245, .043, .044, 0)], shirt, seg=10)
    p.body('Hand', [(-.24, .024, .03, 0), (-.28, .026, .042, -.004), (-.32, .022, .04, -.01), (-.365, .014, .026, -.016)], M['skin'], seg=8); p.box('Thumb', (.018, .022, .05), (0, -.044, -.285), M['skin'], rot=(-.4, 0, 0))
pr = Prop('Person_Torso'); torso_hi(pr, M['shirt'])
pr = Prop('Person_Head'); head_hi(pr)
pr = Prop('Person_Thigh'); thigh_hi(pr)
pr = Prop('Person_Shin'); shin_hi(pr)
pr = Prop('Person_UpperArm'); upper_arm_hi(pr, M['shirt'])
pr = Prop('Person_Forearm'); forearm_hi(pr, M['shirt'])
# --- what passers-by wear, so a crowd is not one man copied (torso parts: origin = hip joint, head parts: origin = neck) ---
pr = Prop('Ped_Puffer')        # padded winter jacket: stitched rolls
pr.body('Hips', [(-.07, .1, .085, 0), (-.03, .148, .105, 0), (.05, .152, .108, 0)], M['pants'])
rolls = [(.0, .16, .12)]
for k in range(6):
    z0 = .01 + k * .085; w_ = .186 + .02 * math.sin((k + .5) / 6 * math.pi); rolls += [(z0, w_ - .014, .128), (z0 + .02, w_ + .004, .148), (z0 + .062, w_ + .004, .148)]
pr.body('Jacket', [(z, a, b, .004) for z, a, b in rolls] + [(.525, .19, .13, .006), (.57, .14, .1, .01), (.595, .09, .08, .012)], M['shirt'], seg=14)
pr.body('Collar', [(.57, .092, .086, .008), (.63, .088, .084, .012), (.655, .07, .068, .012)], M['shirt'], seg=12); pr.box('Zip', (.014, .008, .5), (0, -.147, .3), M['zip'])
pr = Prop('Ped_Suit')          # office worker: open jacket, white shirt, dark tie
torso_hi(pr, M['shirt'])
pr.prism('ShirtV', [(-.128, .33), (-.122, .575), (-.09, .585), (-.1, .33)], .02, .12, M['white']); pr.box('Tie', (.026, .008, .2), (0, -.13, .46), M['navy'], rot=(.02, 0, 0))
for s in (-1, 1): pr.strut('Lapel', (s * .02, -.13, .32), (s * .075, -.118, .56), .04, .012, M['shirt'])
pr = Prop('Ped_Coat')          # knee-length coat, open at the front
for s in (-1, 1): pr.rings('Panel', [[(s * a_ * math.cos(t), b_ * math.sin(t) + .01, z) for t in (-1.35, -.8, -.2, .5, 1.1, 1.57)] + [(s * (a_ - .02) * math.cos(t), (b_ - .02) * math.sin(t) + .01, z) for t in (1.57, 1.1, .5, -.2, -.8, -1.35)] for z, a_, b_ in ((.1, .17, .128), (-.1, .19, .15), (-.3, .205, .18), (-.4, .21, .19))], M['shirt'])
pr = Prop('Ped_Skirt')
pr.body('Skirt', [(.08, .156, .112, 0), (-.05, .172, .13, 0), (-.25, .2, .175, 0), (-.36, .215, .195, 0), (-.37, .2, .18, 0)], M['pants'], seg=16)
pr = Prop('Ped_LongHair')
pr.body('Hair', [(-.13, .06, .022, .092), (-.08, .092, .036, .092), (.02, .098, .046, .078), (.12, .094, .062, .052), (.2, .095, .088, .022), (.26, .088, .1, .01), (.3, .064, .076, .01), (.32, .02, .03, .01)], M['hair'], seg=14)
M['cap'] = mat('Cap_Tint', WHITE, .85); M['tote'] = mat('Tote_Tint', WHITE, .8); M['screen'] = mat('PhoneScreen', (.6, .75, 1), .3, 0, (.55, .72, 1), 3); M['mask'] = mat('FaceMask', (.8, .84, .88), .9)
pr = Prop('Ped_Cap')
pr.body('Crown', [(.212, .095, .112, .006), (.25, .096, .113, .007), (.29, .08, .094, .009), (.318, .04, .048, .01), (.322, .01, .012, .01)], M['cap'], seg=14); pr.bbox('Peak', (.13, .1, .012), (0, -.145, .218), M['cap'], .005, rot=(.2, 0, 0))
pr = Prop('Ped_Beanie')
pr.body('Knit', [(.2, .096, .113, .006), (.235, .098, .115, .006), (.24, .093, .11, .007), (.29, .083, .098, .01), (.325, .045, .055, .012), (.335, .012, .014, .012)], M['cap'], seg=14)
pr = Prop('Ped_Mask')
pr.rings('Mask', [[(.074 * math.sin(t), -.098 * math.cos(t) - .004 - k, z) for t in (-1.2, -.6, 0, .6, 1.2)] + [(.066 * math.sin(t), -.088 * math.cos(t), z) for t in (1.2, .6, 0, -.6, -1.2)] for z, k in ((.085, -.012), (.115, .012), (.155, .012), (.165, 0))], M['mask'])
pr = Prop('Ped_Tote')          # shoulder bag on the left hip
pr.bbox('Bag', (.1, .32, .28), (-.25, .02, -.02), M['tote'], .03); pr.strut('Strap', (-.235, -.1, .11), (-.15, -.03, .57), .02, .008, M['tote']); pr.strut('Strap', (-.235, .13, .11), (-.15, .05, .57), .02, .008, M['tote'])
pr = Prop('Ped_Phone')         # origin = elbow, held in the hand, screen toward the face
pr.box('Phone', (.075, .012, .15), (0, -.05, -.34), M['trim']); pr.box('Screen', (.066, .004, .135), (0, -.043, -.34), M['screen'])
pr = Prop('Person_Bag')        # backpack, origin = hip joint
pr.bbox('Pack', (.29, .16, .42), (0, .2, .33), M['bag'], .05, seg=2); pr.bbox('Pocket', (.22, .05, .18), (0, .29, .24), M['bag'], .02); pr.box('ZipB', (.2, .006, .012), (0, .318, .33), M['zip'])
for s in (-1, 1): pr.strut('Strap', (s * .1, -.118, .2), (s * .1, -.1, .53), .035, .012, M['bag']); pr.strut('Strap', (s * .1, -.1, .53), (s * .09, .13, .56), .035, .012, M['bag'])
# outfit parts that give every suspect his own silhouette (torso parts: origin = hip joint, head parts: origin = neck)
pr = Prop('Wear_Hood')         # windbreaker hood hanging behind the neck, white chest and sleeve bands
pr.body('Hood', [(.5, .1, .03, .12), (.56, .13, .06, .1), (.62, .12, .065, .075), (.66, .085, .05, .055)], M['shirt'], seg=12)
pr.body('Stripe', [(.355, .1865, .1285, 0), (.4, .1925, .1285, .001)], M['white']); pr.body('Stripe', [(.3, .1775, .1235, 0), (.32, .18, .125, 0)], M['white'])
pr = Prop('Wear_Vest')         # rider jacket panels: reflective bands, dark shoulders
for z_ in (.16, .3): pr.body('Refl', [(z_, .172 + z_ * .05, .1275, 0), (z_ + .035, .173 + z_ * .055, .1285, 0)], M['refl'])
for s in (-1, 1): pr.bbox('Pad', (.11, .15, .06), (s * .155, .008, .55), M['trim'], .025, rot=(0, s * .5, 0))
pr = Prop('Wear_CoatSkirt')    # long designer coat, belt
pr.body('Skirt', [(.1, .164, .122, 0), (-.05, .19, .145, 0), (-.3, .215, .18, .01), (-.48, .232, .2, .015), (-.5, .222, .19, .015)], M['shirt'], seg=18); pr.body('Belt', [(.095, .167, .126, 0), (.14, .166, .125, 0)], M['trim']); pr.box('Buckle', (.05, .012, .045), (0, -.128, .117), M['chrome'])
pr = Prop('Wear_LongHair')
pr.body('Hair', [(-.17, .07, .024, .1), (-.1, .1, .038, .098), (.02, .1, .045, .082), (.12, .096, .062, .055), (.2, .097, .088, .024), (.26, .09, .102, .01), (.3, .066, .078, .01), (.322, .02, .03, .01)], M['jianH'])
pr = Prop('Wear_BucketHat')
pr.body('Crown', [(.24, .1, .115, .006), (.3, .092, .106, .008), (.335, .07, .082, .01), (.34, .02, .03, .01)], M['canvasT'], seg=16); pr.body('Brim', [(.205, .155, .17, .004), (.21, .158, .173, .004), (.25, .1, .115, .006)], M['canvasT'], seg=16)
pr = Prop('Wear_HardHat')
pr.body('Shell', [(.225, .108, .125, .004), (.27, .106, .122, .006), (.315, .08, .092, .008), (.338, .03, .036, .01)], M['hatY'], seg=16); pr.body('Brim', [(.22, .118, .145, -.01), (.232, .118, .145, -.01)], M['hatY'], seg=16); pr.box('Ridge', (.026, .19, .02), (0, .008, .335), M['hatY'])
pr.body('Lamp', [(.262, .022, .012, -.128), (.3, .022, .012, -.122)], M['drl'], seg=8)
pr = Prop('Wear_Straps')       # overall straps and a tool belt
for s in (-1, 1): pr.strut('Strap', (s * .07, -.128, .2), (s * .09, -.09, .575), .035, .008, M['trim']); pr.strut('Strap', (s * .07, .128, .2), (s * .09, .115, .56), .035, .008, M['trim'])
pr.body('ToolBelt', [(.07, .174, .13, 0), (.115, .17, .128, 0)], M['bag']); pr.bbox('Pouch', (.05, .09, .12), (.18, 0, .05), M['bag'], .015)
pr = Prop('Wear_Helmet')
pr.body('Shell', [(.06, .09, .105, .01), (.1, .112, .13, .004), (.18, .122, .142, .004), (.25, .113, .13, .008), (.31, .075, .085, .01), (.33, .025, .03, .01)], M['helmet'], seg=18); pr.bbox('Visor', (.19, .05, .1), (0, -.122, .185), M['visor'], .02, seg=2); pr.box('HelmStripe', (.03, .2, .01), (0, .01, .328), M['white'])
pr = Prop('Wear_Case')         # red briefcase, origin = ground under the hand; the one thing his doubles do not carry
pr.bbox('Case', (.13, .5, .36), (0, 0, .32), M['caseR'], .02); pr.box('Trim', (.136, .02, .36), (0, -.17, .32), M['trim']); pr.box('Trim', (.136, .02, .36), (0, .17, .32), M['trim'])
pr.box('Handle', (.03, .16, .025), (0, 0, .555), M['trim'])
for s in (-1, 1): pr.box('Handle', (.03, .025, .06), (0, s * .07, .525), M['trim'])
pr = Prop('Wear_PoliceCap')
pr.body('Crown', [(.215, .092, .108, .006), (.25, .098, .114, .004), (.29, .118, .134, .002), (.31, .105, .12, .004)], M['navy'], seg=18); pr.body('Band', [(.215, .0935, .1095, .006), (.24, .0975, .1135, .005)], M['white'], seg=18); pr.bbox('Peak', (.14, .08, .012), (0, -.135, .218), M['pillar'], .005, rot=(.35, 0, 0)); pr.box('Badge', (.035, .008, .035), (0, -.127, .267), M['zip'])
pr = Prop('Wear_PoliceVest')
pr.body('Vest', [(.12, .17, .13, 0), (.36, .194, .138, 0), (.5, .19, .13, .004), (.53, .17, .115, .008)], M['navy']); pr.body('Hi', [(.24, .183, .1375, 0), (.29, .189, .14, 0)], M['refl']); pr.box('Radio', (.045, .03, .08), (.1, -.145, .42), M['trim'])

# --- street furniture seen up close ---
pr = Prop('StreetLamp')        # arm reaches toward +X (the road)
pr.bbox('Base', (.42, .42, .16), (0, 0, .08), M['concrete'], .04); pr.cyl('Shoe', .15, .7, (0, 0, .5), M['steel'], seg=8, r2=.11); pr.box('Hatch', (.02, .11, .26), (-.135, 0, .52), M['steelL'])
pr.tubeline('Pole', [(0, 0, .3), (0, 0, 6.6), (.05, 0, 7.4), (.28, 0, 7.95), (.75, 0, 8.18), (1.5, 0, 8.24)], [.1, .072, .066, .056, .05, .046], M['steel'], seg=7)
pr.bbox('Head', (.9, .32, .12), (1.95, 0, 8.2), M['steel'], .05); pr.box('Lens', (.72, .24, .03), (1.97, 0, 8.13), M['lamp'])
pr.box('Banner', (.02, .55, 1.4), (0, .36, 4.6), M['pstripe']); pr.box('BannerArm', (.03, .6, .03), (0, .33, 5.32), M['steelL']); pr.box('BannerArm', (.03, .6, .03), (0, .33, 3.88), M['steelL'])

pr = Prop('TrafficLight')      # stands on the right curb, arm over the lanes (+X), lenses face +Y (oncoming)
pr.bbox('Base', (.5, .5, .14), (0, 0, .07), M['concrete'], .04)
pr.tubeline('Pole', [(0, 0, .1), (0, 0, 5.2), (.12, 0, 5.7), (.5, 0, 5.92), (1.2, 0, 5.98), (5.3, 0, 6.0)], [.14, .115, .11, .1, .09, .06], M['steelL'], seg=8)
pr.bbox('Back', (1.56, .05, .62), (4.6, -.02, 5.62), M['pillar'], .02); pr.bbox('Housing', (1.36, .24, .42), (4.6, .06, 5.62), M['steel'], .06)
for k, key_ in enumerate(('sigR', 'sigA', 'sigG')):
    x_ = 4.18 + k * .42; pr.cyl('Lens' + key_, .135, .04, (x_, .19, 5.62), M[key_], seg=18, rot=(math.pi / 2, 0, 0))
    pr.rings('Hood', [[(x_ + math.cos(a_) * .16, y_, 5.62 + math.sin(a_) * .16) for a_ in [math.radians(-15 + g * 210 / 6) for g in range(7)]] + [(x_ + math.cos(a_) * .147, y_, 5.62 + math.sin(a_) * .147) for a_ in [math.radians(195 - g * 210 / 6) for g in range(7)]] for y_ in (.17, .4)], M['pillar'])
pr.bbox('Button', (.12, .09, .2), (0, .17, 1.15), M['tack'], .02); pr.box('Cabinet', (.36, .26, .6), (0, -.22, 1.5), M['steelL'])
pr.bbox('NameSign', (1.5, .04, .34), (2.1, .06, 5.62), M['route'], .02)

pr = Prop('PedSignal')         # stands at a zebra crossing, faces +X (across the road): red man, green man, bar that runs down
pr.bbox('Base', (.3, .3, .1), (0, 0, .05), M['concrete'], .03); pr.cyl('Pole', .055, 3.2, (0, 0, 1.6), M['steelL'], seg=8)
pr.bbox('Head', (.18, .5, 1.06), (.12, 0, 2.72), M['steel'], .04); pr.bbox('TimeBox', (.16, .2, 1.06), (.12, .36, 2.72), M['steel'], .03)
for z_ in (2.97, 2.47): pr.box('Black', (.02, .42, .44), (.215, 0, z_), M['trim']); pr.box('Visor', (.2, .46, .02), (.31, 0, z_ + .235), M['trim'])
pr.box('TimeBlack', (.02, .14, .96), (.205, .36, 2.72), M['trim'])
def man(part, z, m, legs, arms):     # little figure on the lens, seen from +X
    pr.cyl(part, .042, .02, (.232, 0, z + .145), m, seg=10, rot=(0, math.pi / 2, 0)); pr.box(part, (.02, .1, .15), (.232, 0, z + .02), m)
    for y0, y1 in legs: pr.strut(part, (.232, y0, z - .04), (.232, y1, z - .18), .02, .042, m)
    for y0, y1, z1 in arms: pr.strut(part, (.232, y0, z + .075), (.232, y1, z + z1), .02, .032, m)
man('Red', 2.97, M['sigPR'], ((.026, .03), (-.026, -.03)), ((.062, .08, -.05), (-.062, -.08, -.05)))
man('Green', 2.47, M['sigPG'], ((.02, .1), (-.02, -.09)), ((.05, .13, -.01), (-.05, -.13, 0)))
pr.box('Time', (.02, .09, .88), (.222, .36, 2.72), M['sigPT'])

pr = Prop('Tree')              # ginkgo-like street tree: forked trunk, layered irregular crowns
pr.tubeline('Trunk', [(0, 0, 0), (.03, .02, 1.2), (-.03, .03, 2.4), (.02, 0, 3.6), (.05, .05, 4.8)], [.17, .13, .115, .08, .035], M['bark'], seg=6)
for a_, z0, L in ((.4, 2.2, 1.3), (2.6, 2.5, 1.25), (4.5, 2.35, 1.3), (1.5, 3.1, 1.0)): pr.tubeline('Branch', [(0, 0, z0), (math.cos(a_) * L * .5, math.sin(a_) * L * .5, z0 + .55), (math.cos(a_) * L, math.sin(a_) * L, z0 + 1.35)], [.06, .045, .02], M['bark'], seg=4)
def crown(r, loc, sq):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
    for v in bm.verts: v.co = Vector((v.co.x, v.co.y, v.co.z * sq)) * random.uniform(.84, 1.13)
    o = obj_from_bm(pr._nm('Leaves'), bm, M['leaf'], pr.root, pr.c, loc)
    for q in o.data.polygons: q.use_smooth = False   # leaf clumps keep their facets
for r, loc, sq in ((1.15, (0, 0, 5.1), .85), (.95, (.95, .4, 3.9), .75), (.95, (-.95, .5, 4.0), .75), (.95, (-.25, -1.05, 3.85), .75), (.75, (.5, .8, 4.75), .8), (.7, (-.5, -.4, 5.75), .8)): crown(r, loc, sq)
pr.bbox('Grate', (1.4, 1.4, .05), (0, 0, .025), M['steel'], .015)
for a_ in range(3): pr.strut('Stake', (math.cos(a_ * 2.1) * .5, math.sin(a_ * 2.1) * .5, 0), (math.cos(a_ * 2.1) * .13, math.sin(a_ * 2.1) * .13, 1.5), .05, .05, M['wood'])

pr = Prop('VendingMachine')    # front faces +X
pr.bbox('Body', (.75, .95, 1.88), (0, 0, .95), M['vend'], .04); pr.bbox('Window', (.03, .82, .98), (.375, 0, 1.3), M['pillar'], .01)
for r in range(3):
    pr.box('ShelfLight', (.012, .76, .025), (.392, 0, 1.095 + r * .31), M['vendF'])
    for k in range(7): pr.cyl('Can', .036, .16, (.385, -.32 + k * .107, 1.19 + r * .31), M[('cone', 'route', 'scoot', 'vendF', 'railY')[(k * 3 + r) % 5]], seg=8)
pr.bbox('Panel', (.02, .3, .26), (.38, .2, .66), M['steelL'], .01); pr.box('Slot', (.03, .55, .16), (.375, -.08, .32), M['pillar']); pr.box('Brand', (.012, .7, .1), (.382, 0, 1.83), M['ad'])

# --- operator tools in the world: what the player sees when a tool is active ---
pr = Prop('Drone')             # police net drone, belly light
pr.bbox('Body', (.34, .5, .14), (0, 0, 0), M['droneB'], .05, seg=2); pr.ico('Gimbal', .075, (0, -.2, -.1), M['visor'], sub=2); pr.bbox('NetPod', (.2, .24, .12), (0, .06, -.12), M['hatY'], .03)
for sx in (-1, 1):
    for sy in (-1, 1):
        pr.strut('Arm', (sx * .1, sy * .14, .02), (sx * .46, sy * .42, .06), .04, .03, M['droneB']); pr.cyl('Motor', .045, .08, (sx * .46, sy * .42, .08), M['droneB'], seg=10); pr.cyl('Rotor', .27, .008, (sx * .46, sy * .42, .13), M['rotor'], seg=18); pr.ico('NavLight', .035, (sx * .46, sy * .42, .02), M['droneL'] if sy < 0 else M['red'], sub=1)
    pr.tubeline('Skid', [(sx * .2, -.22, -.24), (sx * .2, .22, -.24)], .012, M['droneB'], seg=5); pr.strut('SkidLeg', (sx * .1, 0, -.05), (sx * .2, 0, -.24), .02, .02, M['droneB'])
pr = Prop('SpikeStrip')        # laid across the lanes (along X)
for k in range(24): pr.box('Link', (.27, .2, .03), (-3.3 + k * .287, 0, .02), M['pillar'] if k % 2 else M['tack'], rot=(0, 0, .18 if k % 2 else -.18)); pr.cyl('Spike', .016, .12, (-3.3 + k * .287, .04, .09), M['spike'], seg=5, r2=.001); pr.cyl('Spike', .016, .12, (-3.2 + k * .287, -.05, .09), M['spike'], seg=5, r2=.001)
for x_ in (-3.6, 3.6): pr.cyl('Beacon', .08, .1, (x_, 0, .06), M['closed'], seg=12)
pr = Prop('MetroShutter')      # drops over the open end (-Y) of P_MetroEntrance while a station is closed
for k in range(15): pr.box('Slat', (2.62, .05, .135), (0, -2.78, .08 + k * .155), M['shut'], rot=(.18, 0, 0))
pr.bbox('Sign', (1.7, .05, .46), (0, -2.86, 1.45), M['closed'], .03); pr.box('SignBar', (1.15, .06, .1), (0, -2.87, 1.45), M['white'])

# ---------------- save + export ----------------
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'street_bundle.blend'))
glb = os.path.join(OUT, 'street.glb')
bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_yup=True, export_apply=True,
                          export_lights=False, export_cameras=False)
with open(glb, 'rb') as fh:
    json.dump({'format': 'glb-base64', 'source': 'street_bundle.blend', 'glb': base64.b64encode(fh.read()).decode()},
              open(os.path.join(OUT, 'street.json'), 'w'))
for r_ in sorted((o for o in bpy.data.objects if o.name.startswith('P_')), key=lambda o: o.name):
    n_ = 0
    for o in r_.children: o.data.calc_loop_triangles(); n_ += len(o.data.loop_triangles)
    print(f'{r_.name:22}{n_:6} tris')
print('props:', [c.name for c in bpy.data.collections], 'objects:', len(bpy.data.objects), 'glb bytes:', os.path.getsize(glb))
