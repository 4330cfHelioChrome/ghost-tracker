"""Ghost Tracker - street kit (object bundle for the CCTV city).
Builds low-poly street props with bpy: cars, taxi, police car, bus, scooter, pedestrian parts,
street lamp, traffic light, utility pole, tree, bus stop, vending machine, rooftop and wall units.
Each prop is one collection with a root empty named P_<Name>. The web page instances every
material of a prop separately, so materials named *_Tint are recolored per instance.
Axes: Blender -Y is the prop's forward (becomes +Z in three.js), +X is its left, Z is up.
Run:  python build_street.py  (needs `pip install bpy`)
"""
import bpy, bmesh, math, os, base64, json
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
    'rim': mat('Rim', (0.55, 0.57, 0.6), 0.3, 0.8),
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
    for p in me.polygons: p.use_smooth = False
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

pr = Prop('Car_Sedan'); sedan_body(pr, M['paint'])

pr = Prop('Car_Taxi'); sedan_body(pr, M['paint'])
pr.box('Sign', (.5, .18, .2), (0, .1, 1.57), M['taxi'])

pr = Prop('Car_Police'); sedan_body(pr, M['pwhite'])
pr.prism('Stripe', [(-2.2, .58), (2.2, .58), (2.2, .7), (-2.2, .7)], 1.86, 1.86, M['pstripe'])
pr.box('Bar', (1.1, .28, .08), (0, .05, 1.5), M['trim'])
pr.box('Red', (.48, .24, .12), (-.27, .05, 1.59), M['pred']); pr.box('Blue', (.48, .24, .12), (.27, .05, 1.59), M['pblue'])

pr = Prop('Car_SUV')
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

pr = Prop('Bus')
pr.prism('Body', [(-5.6, .35), (5.6, .35), (5.62, 3.0), (-5.45, 3.05), (-5.62, 2.5)], 2.5, 2.42, M['paint'], bevel=.06)
pr.prism('Windows', [(-4.6, 1.35), (5.3, 1.35), (5.3, 2.55), (-4.6, 2.55)], 2.53, 2.53, M['buswin'])
pr.prism('Windshield', [(-5.64, 1.0), (-5.5, 1.0), (-5.47, 2.55), (-5.61, 2.45)], 2.3, 2.3, M['glass'])
pr.box('Dest', (1.6, .06, .26), (0, -5.6, 2.75), M['busled'])
pr.box('Skirt', (2.52, 11.1, .25), (0, 0, .42), M['trim'])
for y in [-3.4 + k * 1.45 for k in range(7)]: pr.box('Pillar', (2.57, .14, 1.22), (0, y, 1.95), M['trim'])   # window pillars
for y in (-4.75, .35): pr.box('Door', (.05, 1.1, 2.2), (-1.26, y, 1.45), M['glass'])   # doors on the kerb side
pr.box('RearWin', (2.0, .05, .85), (0, 5.62, 2.25), M['buswin'])
pr.box('RearNo', (.7, .05, .22), (0, 5.63, 2.85), M['busled'])
pr.box('RearAd', (2.1, .04, .7), (0, 5.62, 1.15), M['ad'])
pr.box('RoofPod', (1.7, 2.6, .32), (0, .8, 3.2), M['acbody'])
pr.box('Plate', (.52, .03, .11), (0, 5.64, .55), M['plate'])
for s in (-1, 1):
    pr.box('MirrorArm', (.5, .05, .05), (s * 1.45, -5.4, 2.4), M['trim']); pr.box('Mirror', (.06, .2, .4), (s * 1.7, -5.4, 2.2), M['trim'])
    pr.box('Head', (.36, .06, .16), (s * .9, -5.63, .75), M['head'])
    pr.box('Tail', (.2, .06, .5), (s * 1.05, 5.63, 1.1), M['tail'])
    pr.wheel(s * 1.05, -3.6, .5, .32); pr.wheel(s * 1.05, 3.3, .5, .32)

pr = Prop('Scooter')
pr.box('Deck', (.18, .9, .06), (0, 0, .14), M['scoot'])
pr.cyl('Stem', .025, 1.0, (0, -.42, .62), M['steel'], seg=6, rot=(-.18, 0, 0))
pr.box('Bar', (.5, .04, .04), (0, -.51, 1.1), M['steel'])
for y in (-.45, .45): pr.cyl('Tire', .1, .06, (0, y, .1), M['tire'], seg=10, rot=(0, math.pi / 2, 0))

# ---------------- people (parts placed and animated by the web page) ----------------
pr = Prop('Person_Torso')      # origin = hip joint (0.92 m above ground)
pr.cyl('Hips', .15, .16, (0, 0, .04), M['pants'], seg=8, scale=(1, .7, 1))
pr.cyl('Chest', .155, .42, (0, 0, .29), M['shirt'], seg=8, r2=.2, scale=(1, .62, 1))
pr.cyl('Shoulders', .2, .1, (0, 0, .55), M['shirt'], seg=8, r2=.1, scale=(1, .62, 1))
pr = Prop('Person_Head')       # origin = base of the neck (1.52 m)
pr.cyl('Neck', .05, .1, (0, 0, .03), M['skin'], seg=6)
pr.ico('Head', .105, (0, 0, .17), M['skin'], sub=1, squash=(.9, 1, 1.12))
pr.ico('Hair', .113, (0, .014, .2), M['hair'], sub=1, squash=(.93, 1.02, .95))
pr.box('Nose', (.03, .04, .045), (0, -.1, .16), M['skin'])
pr = Prop('Person_Leg')        # origin = hip joint, hangs down
pr.cyl('Thigh', .082, .46, (0, 0, -.23), M['pants'], seg=7, r2=.07)
pr.cyl('Shin', .066, .42, (0, 0, -.65), M['pants'], seg=7, r2=.052)
pr.box('Shoe', (.1, .26, .08), (0, -.05, -.88), M['shoe'])
pr = Prop('Person_Arm')        # origin = shoulder joint, hangs down
pr.cyl('Sleeve', .058, .56, (0, 0, -.28), M['shirt'], seg=6, r2=.046)
pr.ico('Hand', .046, (0, 0, -.6), M['skin'], sub=1, squash=(.8, 1, 1.2))
pr = Prop('Person_Bag')        # backpack, origin = hip joint
pr.box('Pack', (.3, .14, .38), (0, .16, .32), M['bag'])
pr = Prop('Umbrella')          # origin = ground under the person
pr.cyl('Canopy', .56, .26, (0, 0, 2.12), M['umb'], seg=8, r2=.02)
pr.cyl('Shaft', .012, .95, (.0, 0, 1.6), M['steel'], seg=4)

# ---------------- street furniture ----------------
pr = Prop('StreetLamp')        # arm reaches toward +X (the road)
pr.box('Base', (.36, .36, .5), (0, 0, .25), M['steel'])
pr.cyl('Pole', .1, 8.2, (0, 0, 4.1), M['steel'], seg=8, r2=.065)
pr.box('Arm', (2.0, .09, .09), (.95, 0, 8.05), M['steel'], rot=(0, -.12, 0))
pr.box('Head', (.8, .34, .16), (1.95, 0, 8.12), M['steel'])
pr.box('Lens', (.66, .26, .04), (1.95, 0, 8.02), M['lamp'])

pr = Prop('TrafficLight')      # stands on the right curb, arm over the lanes (+X), lenses face +Y (oncoming)
pr.cyl('Pole', .13, 6.2, (0, 0, 3.1), M['steelL'], seg=8, r2=.1)
pr.box('Arm', (5.2, .12, .14), (2.6, 0, 5.9), M['steelL'])
pr.box('Housing', (1.3, .32, .36), (4.6, 0, 5.62), M['steel'])
pr.box('Visor', (1.3, .26, .04), (4.6, .26, 5.82), M['steel'])
for k, key in enumerate(('sigR', 'sigA', 'sigG')):
    pr.cyl('Lens' + key, .12, .06, (4.2 + k * .4, .17, 5.62), M[key], seg=10, rot=(math.pi / 2, 0, 0))
pr.box('PedBox', (.3, .22, .55), (0, .2, 2.7), M['steel'])
pr.box('PedLens', (.22, .03, .2), (0, .32, 2.82), M['sigR'])
pr.box('PedLensG', (.22, .03, .2), (0, .32, 2.58), M['sigG'])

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

pr = Prop('Tree')
pr.cyl('Trunk', .15, 3.4, (0, 0, 1.7), M['bark'], seg=6, r2=.08)
pr.ico('Leaves', 1.5, (0, 0, 3.8), M['leaf'], sub=1, squash=(1, 1, 1.15))
pr.ico('Leaves', 1.15, (.6, .3, 4.9), M['leaf'], sub=1)
pr.ico('Leaves', 1.05, (-.55, -.4, 4.5), M['leaf'], sub=1)
pr.box('Grate', (1.3, 1.3, .06), (0, 0, .03), M['steel'])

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

pr = Prop('VendingMachine')    # front faces +X
pr.box('Body', (.75, .95, 1.85), (0, 0, .93), M['vend'])
pr.box('Front', (.04, .8, 1.05), (.38, 0, 1.2), M['vendF'])
pr.box('Slot', (.05, .6, .18), (.38, 0, .35), M['trim'])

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
pr.cyl('Fan', .2, .03, (.33, -.08, 0), M['fan'], seg=10, rot=(0, math.pi / 2, 0))
pr.box('Bracket', (.34, .05, .05), (.17, -.35, -.31), M['steel']); pr.box('Bracket', (.34, .05, .05), (.17, .35, -.31), M['steel'])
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
pr.box('Body', (.34, 1.1, .4), (0, 0, .55), M['paint'])
pr.box('Seat', (.3, .6, .1), (0, .2, .8), M['trim'])
pr.box('Box', (.48, .48, .45), (0, .55, 1.05), M['box'])
pr.cyl('Fork', .03, .8, (0, -.62, .65), M['steel'], seg=6, rot=(.35, 0, 0))
pr.box('Bar', (.62, .05, .05), (0, -.72, 1.0), M['steel'])
pr.box('Head', (.16, .05, .1), (0, -.76, .85), M['head'])
for y in (-.62, .5): pr.cyl('Tire', .26, .1, (0, y, .26), M['tire'], seg=12, rot=(0, math.pi / 2, 0))

pr = Prop('GuardRail')         # 2.5 m pedestrian fence along the kerb (runs along Y)
for y in (-1.2, 1.2): pr.box('Post', (.07, .07, 1.0), (0, y, .5), M['rail'])
pr.box('Top', (.06, 2.5, .07), (0, 0, .98), M['rail'])
pr.box('Mid', (.04, 2.5, .05), (0, 0, .25), M['rail'])
for k in range(-5, 6): pr.box('Bar', (.025, .025, .7), (0, k * .2, .6), M['rail'])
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

# ---------------- save + export ----------------
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'street_bundle.blend'))
glb = os.path.join(OUT, 'street.glb')
bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_yup=True, export_apply=True,
                          export_lights=False, export_cameras=False)
with open(glb, 'rb') as fh:
    json.dump({'format': 'glb-base64', 'source': 'street_bundle.blend', 'glb': base64.b64encode(fh.read()).decode()},
              open(os.path.join(OUT, 'street.json'), 'w'))
print('props:', [c.name for c in bpy.data.collections], 'objects:', len(bpy.data.objects), 'glb bytes:', os.path.getsize(glb))
