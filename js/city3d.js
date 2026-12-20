// Ghost Tracker - low-poly 3D city used for the CCTV feeds.
// Built procedurally from the same graph as the map, in the same flat-shaded neon style as the room.
// 1 map unit = 1 world unit (about 1 m). World x = map x, world z = map y.
import * as THREE from 'three';
import { nodes, edges, blocks, camBasis, riverY } from './sim.js';

const ROAD_W = { alley: 5, road: 10, hwy: 14 };
const NEON = [0x00f0ff, 0xff2bd6, 0xffb347, 0x39ff88];
const SKIN = [0xc49a7a, 0xa87a5c, 0xe0b896, 0x8a5e44];
const PANTS = [0x1c2330, 0x2a3346, 0x15181c, 0x3a3428, 0x26303a];

function seeded(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

/* ---------- small geometry builder ---------- */
class Builder {
  constructor() { this.p = []; this.uv = []; }
  tri(a, b, c, ua = [0, 0], ub = [1, 0], uc = [1, 1]) { this.p.push(...a, ...b, ...c); this.uv.push(...ua, ...ub, ...uc) }
  quad(a, b, c, d, u = [[0, 0], [1, 0], [1, 1], [0, 1]]) { this.tri(a, b, c, u[0], u[1], u[2]); this.tri(a, c, d, u[0], u[2], u[3]) }
  // flat quad on the ground from a segment, width w, at height y
  strip(ax, az, bx, bz, w, y) {
    const L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L * w / 2, nz = (bx - ax) / L * w / 2;
    this.quad([ax + nx, y, az + nz], [ax - nx, y, az - nz], [bx - nx, y, bz - nz], [bx + nx, y, bz + nz]);
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.computeVertexNormals(); return g }
}
const at = (o, p) => (o.position.copy(p), o);
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, flatShading: true, ...o });

/* ---------- facade textures (windows) ---------- */
function facadeTex(seed, base, frame, lit) {
  const r = seeded(seed), S = 512, cells = 8, c = document.createElement('canvas'), e = document.createElement('canvas');
  c.width = e.width = S; c.height = e.height = S;
  const g = c.getContext('2d'), h = e.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, S, S); h.fillStyle = '#000'; h.fillRect(0, 0, S, S);
  const cw = S / cells;
  for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) {
    const px = x * cw + cw * .18, py = y * cw + cw * .2, w = cw * .64, hh = cw * .56;
    g.fillStyle = frame; g.fillRect(px - 3, py - 3, w + 6, hh + 6);
    const on = r() < .32;
    g.fillStyle = on ? lit : '#0b1016'; g.fillRect(px, py, w, hh);
    if (on) { h.fillStyle = lit; h.globalAlpha = .55 + r() * .45; h.fillRect(px, py, w, hh); h.globalAlpha = 1; if (r() < .4) { h.fillStyle = 'rgba(0,0,0,.6)'; h.fillRect(px, py + hh * .5, w, hh * .5) } }
  }
  const mk = cv => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t };
  return { map: mk(c), emissiveMap: mk(e) };
}
function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,190,120,.55)'); gr.addColorStop(.5, 'rgba(255,160,90,.18)'); gr.addColorStop(1, 'rgba(255,150,80,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createCity() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#070c14'); scene.fog = new THREE.FogExp2('#0a121c', .0065);
  scene.add(new THREE.HemisphereLight(0x7a98d0, 0x2a2018, 1.5));
  const moon = new THREE.DirectionalLight(0x8aa4ff, .7); moon.position.set(300, 260, -200); scene.add(moon);
  const R = seeded(21);

  /* ---- land + river ---- */
  const top = x => riverY(x) - 24, bot = x => riverY(x) + 24, X0 = -400, X1 = 1400;
  const land = new Builder();
  for (let x = X0; x < X1; x += 10) {
    land.quad([x, 0, -400], [x, 0, top(x)], [x + 10, 0, top(x + 10)], [x + 10, 0, -400]);
    land.quad([x, 0, bot(x)], [x, 0, 1000], [x + 10, 0, 1000], [x + 10, 0, bot(x + 10)]);
  }
  scene.add(new THREE.Mesh(land.geo(), mat(0x1b2126)));
  const bank = new Builder();
  for (let x = X0; x < X1; x += 10) {
    bank.quad([x, 0, top(x)], [x, -2, top(x)], [x + 10, -2, top(x + 10)], [x + 10, 0, top(x + 10)]);
    bank.quad([x + 10, 0, bot(x + 10)], [x + 10, -2, bot(x + 10)], [x, -2, bot(x)], [x, 0, bot(x)]);
  }
  scene.add(new THREE.Mesh(bank.geo(), mat(0x39424a, { side: THREE.DoubleSide })));
  const water = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, 140).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0b2a44, roughness: .15, metalness: .5, emissive: 0x041424 }));
  water.position.set((X0 + X1) / 2, -1.6, 310); scene.add(water);
  // riverside parks
  const park = new Builder();
  for (let x = X0; x < X1; x += 10) { park.quad([x, .04, top(x) - 16], [x, .04, top(x) - 1], [x + 10, .04, top(x + 10) - 1], [x + 10, .04, top(x + 10) - 16]); park.quad([x, .04, bot(x) + 1], [x, .04, bot(x) + 14], [x + 10, .04, bot(x + 10) + 14], [x + 10, .04, bot(x + 10) + 1]) }
  scene.add(new THREE.Mesh(park.geo(), mat(0x17301f)));

  /* ---- roads ---- */
  const surf = edges.filter(e => e.type === 'alley' || e.type === 'road' || e.type === 'hwy');
  const B = { side: new Builder(), alley: new Builder(), road: new Builder(), hwy: new Builder(), line: new Builder(), white: new Builder() };
  for (const e of surf) {
    const A = nodes[e.a], Bn = nodes[e.b], w = ROAD_W[e.type];
    if (e.type === 'road') B.side.strip(A.x, A.y, Bn.x, Bn.y, w + 6, .1);
    B[e.type].strip(A.x, A.y, Bn.x, Bn.y, w, .14);
    const L = e.len, dx = (Bn.x - A.x) / L, dz = (Bn.y - A.y) / L, nx = -dz, nz = dx;
    if (e.type !== 'alley') {   // dashed lane lines
      const offs = e.type === 'road' ? [0] : [-3.5, 3.5];
      for (const o of offs) for (let s = 10; s < L - 10; s += 7) B[e.type === 'road' ? 'line' : 'white'].strip(A.x + dx * s + nx * o, A.y + dz * s + nz * o, A.x + dx * (s + 3.5) + nx * o, A.y + dz * (s + 3.5) + nz * o, .25, .17);
      if (e.type === 'hwy') for (const o of [-6.6, 6.6]) B.white.strip(A.x + nx * o, A.y + nz * o, Bn.x + nx * o, Bn.y + nz * o, .2, .17);
      // crosswalks near both ends
      for (const s of [8, L - 10]) for (let k = -w / 2 + 1; k < w / 2 - .5; k += 1.4) B.white.strip(A.x + dx * s + nx * k, A.y + dz * s + nz * k, A.x + dx * (s + 2.4) + nx * k, A.y + dz * (s + 2.4) + nz * k, .7, .165);
    }
  }
  scene.add(new THREE.Mesh(B.side.geo(), mat(0x3a4148)), new THREE.Mesh(B.alley.geo(), mat(0x262d33)), new THREE.Mesh(B.road.geo(), mat(0x20262c)), new THREE.Mesh(B.hwy.geo(), mat(0x23282c)));
  scene.add(new THREE.Mesh(B.line.geo(), mat(0xd8c070, { emissive: 0x3a3010 })), new THREE.Mesh(B.white.geo(), mat(0xc8d0d6, { emissive: 0x202428 })));
  // junction pads
  const pad = new THREE.CylinderGeometry(1, 1, .1, 12);
  for (const n of nodes) {
    const w = Math.max(...surf.filter(e => e.a === n.id || e.b === n.id).map(e => ROAD_W[e.type]), 4);
    const m = new THREE.Mesh(pad, mat(0x22282e)); m.scale.set(w / 2 + .6, 1, w / 2 + .6); m.position.set(n.x, .14, n.y); scene.add(m);
  }
  // highway barriers + bridge rails
  const rails = new Builder();
  for (const e of surf) {
    const A = nodes[e.a], Bn = nodes[e.b], bridge = A.r === 2 && Bn.r === 3 || A.r === 3 && Bn.r === 2;
    if (e.type !== 'hwy' && !bridge) continue;
    const L = e.len, nx = -(Bn.y - A.y) / L, nz = (Bn.x - A.x) / L, o = ROAD_W[e.type] / 2 + .3;
    for (const sgn of [-1, 1]) { const ax = A.x + nx * o * sgn, az = A.y + nz * o * sgn, bx = Bn.x + nx * o * sgn, bz = Bn.y + nz * o * sgn; rails.quad([ax, .1, az], [bx, .1, bz], [bx, 1.1, bz], [ax, 1.1, az]) }
  }
  scene.add(new THREE.Mesh(rails.geo(), mat(0x59636c, { side: THREE.DoubleSide })));

  /* ---- buildings ---- */
  const variants = [facadeTex(3, '#2a323c', '#1a2028', '#ffc070'), facadeTex(7, '#323036', '#1f1d22', '#8ff7ff'), facadeTex(11, '#24343a', '#162228', '#fff0d8')];
  const vb = variants.map(() => ({ walls: new Builder(), roofs: new Builder() }));
  const signs = NEON.map(() => []);
  blocks.forEach((b, i) => {
    const v = vb[i % 3], h = b.h, P = b.pts.map(p => [p[0], p[1]]);
    let acc = 0;
    for (let k = 0; k < 4; k++) {
      const a = P[k], c = P[(k + 1) % 4], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      v.walls.quad([a[0], 0, a[1]], [c[0], 0, c[1]], [c[0], h, c[1]], [a[0], h, a[1]], [[acc / 32, 0], [(acc + L) / 32, 0], [(acc + L) / 32, h / 28], [acc / 32, h / 28]]);
      // neon shop signs on some walls (outward normal: walls wind clockwise in map space)
      if (R() < .35 && L > 8) { const nx = (c[1] - a[1]) / L, nz = -(c[0] - a[0]) / L; signs[Math.floor(R() * NEON.length)].push({ x: (a[0] + c[0]) / 2 + nx * .35, z: (a[1] + c[1]) / 2 + nz * .35, y: 3.6 + R() * 2, rot: Math.atan2(c[0] - a[0], c[1] - a[1]), w: 3 + R() * 4 }) }
      acc += L;
    }
    v.roofs.quad([P[0][0], h, P[0][1]], [P[3][0], h, P[3][1]], [P[2][0], h, P[2][1]], [P[1][0], h, P[1][1]]);
  });
  vb.forEach((v, i) => {
    const m = new THREE.MeshStandardMaterial({ map: variants[i].map, emissiveMap: variants[i].emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.3, roughness: .8, side: THREE.DoubleSide });
    scene.add(new THREE.Mesh(v.walls.geo(), m), new THREE.Mesh(v.roofs.geo(), mat(0x161b20, { side: THREE.DoubleSide })));
  });
  const signGeo = new THREE.BoxGeometry(1, 1, .3);
  signs.forEach((list, ci) => {
    const im = new THREE.InstancedMesh(signGeo, new THREE.MeshStandardMaterial({ color: NEON[ci], emissive: NEON[ci], emissiveIntensity: 2.2 }), list.length), o = new THREE.Object3D();
    list.forEach((s, k) => { o.position.set(s.x, s.y, s.z); o.rotation.set(0, s.rot, 0); o.scale.set(s.w, .9, 1); o.updateMatrix(); im.setMatrixAt(k, o.matrix) });
    scene.add(im);
  });

  /* ---- street lamps with light pools ---- */
  const lamps = [];
  for (const e of surf) {
    if (e.type === 'hwy') continue;
    const A = nodes[e.a], Bn = nodes[e.b], L = e.len, dx = (Bn.x - A.x) / L, dz = (Bn.y - A.y) / L, o = e.type === 'road' ? ROAD_W.road / 2 + 2 : ROAD_W.alley / 2 + .6;
    for (let s = 12, k = 0; s < L - 8; s += 24, k++) { const sg = k % 2 ? 1 : -1; lamps.push([A.x + dx * s - dz * o * sg, A.y + dz * s + dx * o * sg]) }
  }
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(.09, .12, 6, 5), mat(0x2a3036), lamps.length);
  const head = new THREE.InstancedMesh(new THREE.BoxGeometry(.6, .25, .6), new THREE.MeshStandardMaterial({ color: 0xffc080, emissive: 0xffb060, emissiveIntensity: 3 }), lamps.length);
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), lamps.length);
  const o3 = new THREE.Object3D();
  lamps.forEach((l, k) => {
    o3.position.set(l[0], 3, l[1]); o3.updateMatrix(); pole.setMatrixAt(k, o3.matrix);
    o3.position.set(l[0], 6, l[1]); o3.updateMatrix(); head.setMatrixAt(k, o3.matrix);
    o3.position.set(l[0], .2, l[1]); o3.updateMatrix(); pool.setMatrixAt(k, o3.matrix);
  });
  scene.add(pole, head, pool);

  /* ---- landmarks: stations, malls, gates, construction ---- */
  for (const n of nodes) {
    if (n.st) { const g = new THREE.Group(); g.position.set(n.x + 8, 0, n.y + 8);
      g.add(at(new THREE.Mesh(new THREE.BoxGeometry(4, .25, 3), mat(0x2a3036)), new THREE.Vector3(0, 2.6, 0)));
      for (const sx of [-1.8, 1.8]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.15, 2.6, .15), mat(0x2a3036)), new THREE.Vector3(sx, 1.3, 1.3)));
      g.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, .25), new THREE.MeshStandardMaterial({ color: 0xff2bd6, emissive: 0xff2bd6, emissiveIntensity: 2.5 })), new THREE.Vector3(0, 4, 0)));
      scene.add(g) }
    if (n.mall) { const s = new THREE.Mesh(new THREE.BoxGeometry(16, 7, .4), new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff8a3d, emissiveIntensity: 1.6 })); s.position.set(n.x - 10, 14, n.y - 13); scene.add(s) }
    if (n.ex) { const g = new THREE.Group(); g.position.set(n.x, 0, n.y); const gm = new THREE.MeshStandardMaterial({ color: 0x39ff88, emissive: 0x39ff88, emissiveIntensity: 1.8 });
      for (const sx of [-7, 7]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.6, 7, .6), gm), new THREE.Vector3(sx, 3.5, 0)));
      g.add(at(new THREE.Mesh(new THREE.BoxGeometry(15, .8, .6), gm), new THREE.Vector3(0, 7, 0))); scene.add(g) }
    if (n.tun) for (let k = 0; k < 6; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1, .4), mat(k % 2 ? 0xff8a3d : 0xe8e8e8)); b.position.set(n.x - 6 + k * 2.3, .5, n.y + 7); scene.add(b) }
  }

  /* ---- people (instanced, animated) ---- */
  const MAXP = 460;
  const geos = { torso: new THREE.BoxGeometry(.52, .66, .3), head: new THREE.IcosahedronGeometry(.17, 0), leg: new THREE.BoxGeometry(.19, .82, .2), arm: new THREE.BoxGeometry(.14, .62, .14) };
  const P = {
    torso: new THREE.InstancedMesh(geos.torso, mat(0xffffff), MAXP), head: new THREE.InstancedMesh(geos.head, mat(0xffffff), MAXP),
    leg: new THREE.InstancedMesh(geos.leg, mat(0xffffff), MAXP * 2), arm: new THREE.InstancedMesh(geos.arm, mat(0xffffff), MAXP * 2)
  };
  Object.values(P).forEach(m => { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; scene.add(m) });
  const MAXC = 110;
  const C = {
    body: new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, .7, 4.3), mat(0xffffff, { roughness: .4, metalness: .3 }), MAXC),
    cab: new THREE.InstancedMesh(new THREE.BoxGeometry(1.65, .6, 2.2), mat(0x10161c, { roughness: .2, metalness: .5 }), MAXC),
    head: new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, .18, .1), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d0, emissiveIntensity: 3 }), MAXC),
    tail: new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, .18, .1), new THREE.MeshStandardMaterial({ color: 0xff3355, emissive: 0xff2040, emissiveIntensity: 2.5 }), MAXC),
  };
  Object.values(C).forEach(m => { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; scene.add(m) });
  const looks = [];   // per-npc colors
  const col = new THREE.Color();
  for (let i = 0; i < MAXP; i++) {
    const r = seeded(i * 31 + 5); looks.push({ skin: SKIN[Math.floor(r() * 4)], pants: PANTS[Math.floor(r() * PANTS.length)], scale: .92 + r() * .16, phase: r() * 6.28 });
    P.head.setColorAt(i, col.set(looks[i].skin)); P.leg.setColorAt(i * 2, col.set(looks[i].pants)); P.leg.setColorAt(i * 2 + 1, col);
  }

  // suspect + police (individual meshes so they can be styled)
  const suspect = new THREE.Group();
  const sMat = mat(0xff3355), sTorso = new THREE.Mesh(geos.torso, sMat), sHead = new THREE.Mesh(geos.head, mat(0xc49a7a)), sLegGeo = geos.leg.clone().translate(0, -.41, 0), sArmGeo = geos.arm.clone().translate(0, -.31, 0), sLegs = [-.13, .13].map(x => at(new THREE.Mesh(sLegGeo, mat(0x1c2330)), new THREE.Vector3(x, .82, 0))), sArms = [-.34, .34].map(x => at(new THREE.Mesh(sArmGeo, sMat), new THREE.Vector3(x, 1.45, 0)));
  const sPerson = new THREE.Group(); sPerson.add(sTorso, sHead, ...sLegs, ...sArms); sTorso.position.y = 1.16; sHead.position.y = 1.66;
  const scooter = new THREE.Group(); scooter.add(at(new THREE.Mesh(new THREE.BoxGeometry(.25, .08, 1.1), mat(0x39ff88, { emissive: 0x0a3a1c })), new THREE.Vector3(0, .15, 0)), at(new THREE.Mesh(new THREE.BoxGeometry(.06, 1, .06), mat(0x2a3036)), new THREE.Vector3(0, .65, .5)));
  const sCar = new THREE.Group(), sCarMat = mat(0x4dd2ff, { roughness: .35, metalness: .4 });
  sCar.add(at(new THREE.Mesh(C.body.geometry, sCarMat), new THREE.Vector3(0, .55, 0)), at(new THREE.Mesh(C.cab.geometry, C.cab.material), new THREE.Vector3(0, 1.15, -.2)));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.7, .06, 6, 16).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff2bd6 })); ring.position.y = 2.3;
  suspect.add(sPerson, scooter, sCar, ring); scene.add(suspect);
  const cops = [0, 1, 2].map(() => {
    const g = new THREE.Group();
    g.add(at(new THREE.Mesh(C.body.geometry, mat(0xe8eef4, { roughness: .4 })), new THREE.Vector3(0, .55, 0)), at(new THREE.Mesh(C.cab.geometry, mat(0x101820)), new THREE.Vector3(0, 1.15, -.2)));
    const red = new THREE.Mesh(new THREE.BoxGeometry(.6, .18, .3), new THREE.MeshStandardMaterial({ color: 0xff3355, emissive: 0xff2040, emissiveIntensity: 3 })), blue = new THREE.Mesh(red.geometry, new THREE.MeshStandardMaterial({ color: 0x4da6ff, emissive: 0x2080ff, emissiveIntensity: 3 }));
    red.position.set(-.35, 1.54, -.2); blue.position.set(.35, 1.54, -.2); g.add(red, blue); g.userData = { red, blue, yaw: 0 }; scene.add(g); return g;
  });

  /* ---- per-frame sync from the simulation ---- */
  const m4 = new THREE.Matrix4(), base = new THREE.Matrix4(), tmp = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);
  const pedPos = [], carPos = [];
  let suspectPos = null;
  function edgeFrame(e, from, to, t) {
    const A = nodes[from], Bn = nodes[to], L = e.len, dx = (Bn.x - A.x) / L, dz = (Bn.y - A.y) / L;
    return { x: A.x + (Bn.x - A.x) * t, z: A.y + (Bn.y - A.y) * t, dx, dz, rx: -dz, rz: dx, yaw: Math.atan2(dx, dz) };
  }
  function limb(im, idx, swing, x, y, half) {
    tmp.makeTranslation(x, y, 0); m4.copy(base).multiply(tmp); tmp.makeRotationX(swing); m4.multiply(tmp); tmp.makeTranslation(0, -half, 0); m4.multiply(tmp); im.setMatrixAt(idx, m4);
  }
  function update(G, time) {
    pedPos.length = 0; carPos.length = 0;
    let pi = 0, ci = 0;
    for (let i = 0; i < G.npcs.length; i++) {
      const n = G.npcs[i], f = edgeFrame(n.e, n.from, n.to, Math.min(1, n.t));
      if (n.car) {
        if (ci >= MAXC) continue;
        const lane = n.e.type === 'hwy' ? (n.side > 0 ? 5 : 2) : 2.6, x = f.x + f.rx * lane, z = f.z + f.rz * lane;
        q.setFromAxisAngle(Y, f.yaw);
        base.compose(v3.set(x, .55, z), q, one); C.body.setMatrixAt(ci, base); C.body.setColorAt(ci, col.set(n.col).multiplyScalar(1.3));
        tmp.makeTranslation(0, .6, -.2); m4.copy(base).multiply(tmp); C.cab.setMatrixAt(ci, m4);
        tmp.makeTranslation(0, .05, 2.16); m4.copy(base).multiply(tmp); C.head.setMatrixAt(ci, m4);
        tmp.makeTranslation(0, .1, -2.16); m4.copy(base).multiply(tmp); C.tail.setMatrixAt(ci, m4);
        carPos.push({ x, z, y: .9 }); ci++;
      } else {
        if (pi >= MAXP) continue;
        const L = looks[pi], off = n.e.type === 'road' ? (n.side > 0 ? 1 : -1) * (ROAD_W.road / 2 + 1.6) : n.side * .3, x = f.x + f.rx * off, z = f.z + f.rz * off;
        const walking = G.now >= n.wait, sw = walking ? Math.sin(time * 6 * (n.spd / 4) + L.phase) * .55 : 0, s = L.scale;
        q.setFromAxisAngle(Y, f.yaw); base.compose(v3.set(x, 0, z), q, v3.clone().setScalar(s));
        tmp.makeTranslation(0, 1.16, 0); m4.copy(base).multiply(tmp); P.torso.setMatrixAt(pi, m4); P.torso.setColorAt(pi, col.set(n.col).multiplyScalar(1.25));
        tmp.makeTranslation(0, 1.66, 0); m4.copy(base).multiply(tmp); P.head.setMatrixAt(pi, m4);
        limb(P.leg, pi * 2, sw, -.13, .82, .41); limb(P.leg, pi * 2 + 1, -sw, .13, .82, .41);
        limb(P.arm, pi * 2, -sw * .8, -.34, 1.45, .31); limb(P.arm, pi * 2 + 1, sw * .8, .34, 1.45, .31);
        P.arm.setColorAt(pi * 2, col.set(n.col).multiplyScalar(1.25)); P.arm.setColorAt(pi * 2 + 1, col);
        pedPos.push({ x, z, y: 1.1 * s }); pi++;
      }
    }
    for (const m of Object.values(P)) { m.count = m === P.leg || m === P.arm ? pi * 2 : pi; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true }
    for (const m of Object.values(C)) { m.count = ci; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true }
    // police
    G.police.forEach((p, i) => {
      const c = cops[i], mv = p.mv; if (mv.e) c.userData.yaw = edgeFrame(mv.e, mv.from, mv.to, 0).yaw;
      const f = mv.e ? edgeFrame(mv.e, mv.from, mv.to, 0) : null;
      c.position.set(mv.x + (f ? f.rx * 2.6 : 0), 0, mv.y + (f ? f.rz * 2.6 : 0)); c.rotation.y = c.userData.yaw;
      const blink = Math.floor(time * 6) % 2; c.userData.red.material.emissiveIntensity = blink ? 4 : .3; c.userData.blue.material.emissiveIntensity = blink ? .3 : 4;
    });
    // suspect
    const v = G.v, mv = v.mv, under = G.underground();
    suspect.visible = !under;
    if (suspect.visible) {
      const f = mv.e ? edgeFrame(mv.e, mv.from, mv.to, 0) : null; if (f) suspect.userData.yaw = f.yaw;
      const car = G.P.mode === 'car', lane = car && f ? 2.6 : 0;
      suspect.position.set(mv.x + (f ? f.rx * lane : 0), 0, mv.y + (f ? f.rz * lane : 0)); suspect.rotation.y = suspect.userData.yaw || 0;
      sPerson.visible = !car; sCar.visible = car; scooter.visible = !car && v.mounted;
      const look = G.disguised() ? 0x8a8090 : new THREE.Color(G.P.color).getHex();
      sMat.color.setHex(look); sCarMat.color.setHex(look);
      const moving = mv.e && G.now >= v.wait && G.now >= v.stun && !v.mounted, sw = moving ? Math.sin(time * 11) * .8 : 0;
      sLegs.forEach((l, k) => { l.rotation.x = k ? -sw : sw }); sArms.forEach((a, k) => { a.rotation.x = k ? sw * .8 : -sw * .8 });
      sPerson.position.y = v.mounted ? .2 : 0;
      ring.visible = v.scan > G.now; ring.rotation.y = time * 3;
      suspectPos = { x: suspect.position.x, z: suspect.position.z, y: car ? .9 : 1.1 };
    } else suspectPos = null;
  }

  /* ---- CCTV cameras ---- */
  const cam = new THREE.PerspectiveCamera(46, 16 / 9, .3, 420);
  function poseCam(node) {
    const b = camBasis(node), side = 3.5;
    cam.position.set(b.x + b.r[0] * side, 7, b.y + b.r[1] * side);
    cam.lookAt(b.x + b.f[0] * 34, 0, b.y + b.f[1] * 34); cam.updateMatrixWorld();
  }
  function render(renderer, node, rt) {
    poseCam(node); renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null);
  }
  // pick the person/car under a feed click (fx, fy in 0..1). Generous radius: feeds are small on a laptop.
  function pick(node, fx, fy) {
    poseCam(node); const cands = [];
    const add = (p, kind) => { v3.set(p.x, p.y, p.z).project(cam); if (v3.z > 1 || v3.z < -1) return; const dx = ((v3.x + 1) / 2 - fx) * 1024, dy = ((1 - v3.y) / 2 - fy) * 576, d = Math.hypot(dx, dy); const dist = cam.position.distanceTo(new THREE.Vector3(p.x, p.y, p.z)); cands.push({ kind, d, dist }) };
    pedPos.forEach(p => add(p, 'npc')); carPos.forEach(p => add(p, 'npc')); if (suspectPos) add(suspectPos, 'v');
    const ok = cands.filter(c => c.d < Math.max(14, 520 / c.dist)).sort((a, b) => a.d - b.d);
    return ok[0] || null;
  }
  return { scene, update, render, pick };
}
