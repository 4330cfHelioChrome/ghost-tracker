// Ghost Tracker - game simulation (city graph, suspects, police, pedestrians, tools).
// The suspect is never exposed to the map: only CCTV feeds, police eyes and tips reveal him.

export const W = 1000, H = 620, COLS = 10, ROWS = 6;
const BASE = 4.5, CAR = 11, HWY = 22, SUB = 17, TUN = 11, POLICE = 12.5, POLICE_HWY = 22, POLICE_ALLEY = 6.5, CAP = 12;   // patrol cars crawl in narrow alleys
export const CAM = { near: 6, far: 130, spread: 0.8, back: 10 };
export const riverY = x => 310 + 16 * Math.sin(x / 110) + 8 * Math.sin(x / 47);
export const FEED_TIME = 20;
// Test build: escaping through a city gate is switched off, the suspect roams and runs from patrols instead.
import { createTraffic } from './traffic.js';
export const ESCAPE_ENABLED = false;
// Network trace: hacking cameras is noisy. Too many hacks too fast and city security cuts every feed.
export const TRACE = { hack: 22, refresh: 8, miss: 10, perFeed: 1.2, decay: 2.5, lock: 20, breach: 2 };
export const nid = (c, r) => r * COLS + c;

export function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

/* ---------------- city graph ---------------- */
const R = rng(11);
const PLACES = {
  '1,1': { n: 'Hongdae', st: 1, sc: 1 }, '2,1': { n: 'Yeonnam', sc: 1 }, '8,1': { n: 'Seongsu', st: 1, sc: 1 }, '7,1': { n: 'Ttukseom', sc: 1 },
  '5,2': { n: 'Yeouido', st: 1 }, '2,3': { n: 'Sindorim', st: 1 }, '1,4': { n: 'Sillim', st: 1 }, '4,4': { n: 'Gangnam', st: 1, mall: 1 },
  '7,3': { n: 'Jamsil', st: 1, mall: 1 }, '5,1': { n: 'The Hyundai', mall: 1 },
  '0,3': { n: 'Redevelopment Zone', tun: 1 }, '5,5': { n: 'Sewer Works', tun: 1 }, '8,4': { n: 'Construction Site', tun: 1 }, '4,0': { n: 'Underpass Works', tun: 1 },
  '0,0': { n: 'Gimpo Gate', ex: 1 }, '9,0': { n: 'Namyangju Gate', ex: 1 }, '0,5': { n: 'Incheon Gate', ex: 1 }, '9,5': { n: 'Hanam Gate', ex: 1 }
};
export const DISTRICTS = [['HONGDAE', 130, 130], ['SEONGSU', 810, 130], ['YEOUIDO', 470, 205], ['SINDORIM', 200, 395], ['SILLIM', 90, 520], ['GANGNAM', 400, 530], ['JAMSIL', 760, 430], ['MAPO', 300, 60]];
export const nodes = [], edges = [], adj = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  const P = PLACES[c + ',' + r] || {}; const corner = !!P.ex;
  nodes.push({ id: nid(c, r), c, r, x: 70 + c * (860 / 9) + (corner ? 0 : (R() - .5) * 26), y: 60 + r * 100 + (corner ? 0 : (R() - .5) * 22),
    name: P.n || '', st: !!P.st, mall: !!P.mall, tun: !!P.tun, sc: !!P.sc, ex: !!P.ex, cam: false });
  adj.push([]);
}
nodes.forEach(n => { n.cam = n.st || n.mall || n.ex || R() < .42 });
const N = nodes.length;
export const EXITS = nodes.filter(n => n.ex).map(n => n.id);
const cand = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  if (c < COLS - 1) { const t = r === 2 ? 'hwy' : (r === 1 || r === 4) ? 'road' : 'alley'; cand.push([nid(c, r), nid(c + 1, r), t]) }
  if (r < ROWS - 1) { let t; if (r === 2) { if (![1, 4, 7].includes(c)) continue; t = 'road' } else t = (c % 3 === 1) ? 'road' : 'alley'; cand.push([nid(c, r), nid(c, r + 1), t]) }
}
cand.forEach(e => { if (nodes[e[0]].ex || nodes[e[1]].ex) e[2] = 'road' });
function connected(list) { const g = Array.from({ length: N }, () => []); list.forEach(e => { g[e[0]].push(e[1]); g[e[1]].push(e[0]) }); const s = new Set([0]), q = [0]; while (q.length) { const u = q.pop(); g[u].forEach(v => { if (!s.has(v)) { s.add(v); q.push(v) } }) } return s.size === N }
let kept = cand.slice();
cand.forEach(e => { if (e[2] === 'alley' && R() < .16) { const t = kept.filter(k => k !== e); if (connected(t)) kept = t } });
function addEdge(a, b, type) { const A = nodes[a], B = nodes[b]; const e = { a, b, type, len: Math.hypot(A.x - B.x, A.y - B.y) * (type === 'subway' || type === 'tunnel' ? 1.08 : 1) }; edges.push(e); adj[a].push({ to: b, e }); adj[b].push({ to: a, e }) }
kept.forEach(e => addEdge(e[0], e[1], e[2]));
[[[1, 1], [2, 3]], [[2, 3], [4, 4]], [[4, 4], [7, 3]], [[7, 3], [8, 1]], [[8, 1], [5, 2]], [[5, 2], [1, 1]], [[1, 4], [2, 3]], [[1, 4], [4, 4]]].forEach(l => addEdge(nid(...l[0]), nid(...l[1]), 'subway'));
[[[4, 0], [0, 3]], [[0, 3], [5, 5]], [[5, 5], [8, 4]]].forEach(l => addEdge(nid(...l[0]), nid(...l[1]), 'tunnel'));
const surface = e => e.type === 'alley' || e.type === 'road' || e.type === 'hwy';
nodes.forEach(n => { n.road = adj[n.id].some(a => a.e.type === 'road' || a.e.type === 'hwy') });
// each camera looks down one of its streets
let camNo = 1;
nodes.forEach(n => {
  if (!n.cam) return;
  const opts = adj[n.id].filter(a => surface(a.e));
  const t = nodes[opts[Math.floor(R() * opts.length)].to];
  n.heading = Math.atan2(t.y - n.y, t.x - n.x); n.camId = 'CAM-' + String(camNo++).padStart(2, '0');
});
// city blocks (shared with the map renderer and the CCTV renderer)
export const blocks = [];
{ const br = rng(5);
  for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS - 1; c++) {
    if (r === 2) continue;
    const a = nodes[nid(c, r)], b = nodes[nid(c + 1, r)], d = nodes[nid(c, r + 1)], e = nodes[nid(c + 1, r + 1)], m = 12;
    const ring = [[a.x + m, a.y + m], [b.x - m, b.y + m], [e.x - m, e.y - m], [d.x + m, d.y - m]];
    // split each block into 2-3 buildings
    const parts = 2 + Math.floor(br() * 2);
    for (let i = 0; i < parts; i++) {
      const t0 = i / parts + .03, t1 = (i + 1) / parts - .03;
      const L = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      blocks.push({ pts: [L(ring[0], ring[1], t0), L(ring[0], ring[1], t1), L(ring[3], ring[2], t1), L(ring[3], ring[2], t0)],
        h: 10 + br() * 30, shade: .1 + br() * .15, lit: br() });
    }
  }
}

export function dijkstra(src, cost) {
  const d = Array(N).fill(Infinity), prev = Array(N).fill(null), done = Array(N).fill(false); d[src] = 0;
  for (;;) {
    let u = -1, b = Infinity; for (let i = 0; i < N; i++) if (!done[i] && d[i] < b) { b = d[i]; u = i }
    if (u < 0) break; done[u] = true;
    for (const { to, e } of adj[u]) { const c = cost(e, u, to); if (c === Infinity) continue; if (d[u] + c < d[to]) { d[to] = d[u] + c; prev[to] = { u, e } } }
  }
  return { d, prev };
}
function firstStep(prev, src, dst) { let cur = dst, step = null; while (cur !== src) { const p = prev[cur]; if (!p) return null; step = { from: p.u, to: cur, e: p.e }; cur = p.u } return step }
export function nearestNode(x, y, filter, maxD) { let b = null, bd = maxD || 1e9; nodes.forEach(n => { if (filter && !filter(n)) return; const d = Math.hypot(n.x - x, n.y - y); if (d < bd) { bd = d; b = n } }); return b }
export function district(x, y) { let b = '', bd = 1e9; DISTRICTS.forEach(d => { const k = Math.hypot(d[1] - x, d[2] - y); if (k < bd) { bd = k; b = d[0] } }); return b }
export const area = (x, y) => place(nearestNode(x, y));
export const title = d => d[0] + d.slice(1).toLowerCase();
export const grid = n => 'ABCDEFGHIJ'[n.c] + (n.r + 1);   // map grid ref, matches the MAP app labels
export const place = n => n.name ? n.name + ' (' + grid(n) + ')' : title(district(n.x, n.y)) + ' ' + grid(n);

/* camera geometry */
export function camBasis(n) {
  const f = [Math.cos(n.heading), Math.sin(n.heading)];
  return { f, r: [-f[1], f[0]], x: n.x - f[0] * CAM.back, y: n.y - f[1] * CAM.back };
}
export function camSees(n, x, y) {
  const B = camBasis(n), dx = x - B.x, dy = y - B.y;
  const depth = dx * B.f[0] + dy * B.f[1], lat = dx * B.r[0] + dy * B.r[1];
  return depth > CAM.near + 8 && depth < CAM.far && Math.abs(lat) < depth * CAM.spread;
}

/* ---------------- suspects ---------------- */
export const VILLAINS = [
  { id: 'woojin', par: 150, name: 'Kim Woojin', age: 32, tag: 'ALLEY RUNNER', color: '#ff3355', start: [3, 4], look: 'Red sports windbreaker',
    trait: 'Slips through villa alleys. x1.5 speed in alleys.', alley: 1.5, mode: 'foot', stars: 2,
    counter: { key: 'net', name: 'DRONE NET', cost: 35, desc: 'Slow alleys in an area 12s', node: true } },
  { id: 'minjun', par: 120, name: 'Lee Minjun', age: 26, tag: 'SHARED MOBILITY', color: '#ff8a3d', start: [3, 1], look: 'Orange rider jacket',
    trait: 'Hijacks shared scooters (green S). x3 speed while riding.', mode: 'foot', mount: true, stars: 3,
    counter: { key: 'lock', name: 'SCOOTER LOCK', cost: 35, desc: 'Lock all scooters 25s', node: false } },
  { id: 'jian', par: 120, name: 'Jung Jian', age: 34, tag: 'CROWD HIDER', color: '#ff2bd6', start: [4, 3], look: 'Magenta designer coat',
    trait: 'Changes look inside malls: blends into crowds for 12s.', mode: 'foot', disguise: true, stars: 3,
    counter: { key: 'scan', name: 'FACE-ID SCAN', cost: 35, desc: 'Mark her on all feeds 10s', node: false } },
  { id: 'choi', par: 180, name: 'Choi Sungsu', age: 45, tag: 'TRANSIT HOPPER', color: '#ffd23d', start: [2, 3], look: 'Yellow hiking jacket, old bag',
    trait: 'Rides subway lines between stations, off every camera.', mode: 'foot', sub: true, stars: 2,
    counter: { key: 'scan', name: 'METRO SCAN', cost: 35, desc: 'Locate him underground 10s', node: false } },
  { id: 'taesik', par: 150, name: 'Oh Taesik', age: 52, tag: 'ROAD RACER', color: '#4dd2ff', start: [5, 2], look: 'Blue unregistered sedan',
    trait: 'Drives an untraceable car. 100km/h on highways.', mode: 'car', stars: 3,
    counter: { key: 'spike', name: 'SPIKE STRIP', cost: 35, desc: 'Road node: stops car 4s', node: true } },
  { id: 'changsu', par: 200, name: 'Park Changsu', age: 61, tag: 'UNDERGROUND', color: '#b6ff4d', start: [1, 3], look: 'Lime work overalls',
    trait: 'Moves through sewers and construction tunnels.', mode: 'foot', tun: true, stars: 2,
    counter: { key: 'scan', name: 'THERMAL SAT', cost: 35, desc: 'Locate him underground 10s', node: false } },
  { id: 'doyun', par: 180, name: 'Baek Doyun', age: 41, tag: 'BODY DOUBLES', color: '#f2eee2', start: [6, 1], look: 'White long coat, red case',
    trait: 'Three doubles wear his coat. Only he carries the red case.', mode: 'foot', doubles: 3, stars: 3,
    counter: { key: 'scan', name: 'GAIT SCAN', cost: 35, desc: 'Mark the real one 10s', node: false } }
];
// spd: suspect speed, regen: bandwidth/s, pol: patrol speed, spot: metres at which a patrol recognises him
export const DIFFS = [{ n: 'ROOKIE', spd: .85, regen: 4.2, pol: 1, spot: 40 }, { n: 'OPERATOR', spd: 1, regen: 3.4, pol: .92, spot: 34 }, { n: 'GHOST', spd: 1.18, regen: 2.8, pol: .85, spot: 28 }];
export const TOOLS = [
  { key: 'cctv', name: 'CCTV HACK', cost: 15, desc: 'Open a camera feed 20s. Raises TRACE' },
  { key: 'traffic', name: 'TRAFFIC CTRL', cost: 20, desc: 'Lights red 10s: slows cars, sensors flag him if he crosses' },
  { key: 'lock', name: 'STATION LOCK', cost: 30, desc: 'Close a station 18s: staff report him if he comes near' }
];
const NPC_COLS = ['#7b8794', '#5d6b78', '#8a7f72', '#6e6259', '#4f5a66', '#9aa3ab', '#5e5048', '#3f4a55', '#857a8c', '#6a7a6a'];

// grading: catch time against par for the suspect and difficulty; traces and wrong tags add time
export const GRADES = ['S', 'A', 'B', 'C', 'D'], GRADE_AT = [.5, .8, 1.15, 1.6];   // share of par each grade allows
const TAPS = ['...just get me to #, I will lie low there.', '...# by tonight. Do not call this number again.', '...meet me in #. Bring cash.'];
const BREAKS = [['He shoved a delivery cart into me! He is loose!', 'He vaulted a railing, I have to go around!', 'He cut through a crowd, I lost my grip on him!'],
  ['He rammed my bumper and swerved off! Still on him, barely!', 'He cut across oncoming traffic, I had to brake!', 'He mounted the kerb and squeezed past a bus!']];

/* ---------------- game ---------------- */
export function createGame(vIndex, dIndex, hooks) {
  const P = typeof vIndex === 'object' ? vIndex : VILLAINS[vIndex], D = P.training ? { ...DIFFS[0], spd: .7 } : DIFFS[dIndex];   // the training case passes its own suspect
  const sn = nid(P.start[0], P.start[1]);
  const G = { P, D, dIndex, now: 0, running: true, paused: false, energy: 100, log: [], zones: [], feeds: [], locks: {}, spikes: [],
    charges: 2, coffee: 3, radioArmed: false, later: [], stats: { hacks: 0, tags: 0, miss: 0, traces: 0, dispatch: 0, tools: 0, chases: 0, breaks: 0 }, chase: null, trail: [], events: [], recT: 0, tapT: 50 + Math.random() * 20, lastKnown: null, tips: [], tipT: 18, spotT: 0, result: null,
    trace: 0, traceLock: 0, traceWarn: false, lockSeen: {},
    v: { mv: mover(startAt()), mounted: false, mountedUntil: 0, mountLock: 0, disguise: 0, scan: 0, stun: 0, wait: 0, goal: null, alert: 0, fleeing: false, sprint: 0, duck: 0 },
    police: [], npcs: [], doubles: [] };
  function startAt() {   // one or two hops away from where he was reported, on streets he can use
    let n = sn; const ok = e => P.mode === 'car' ? (e.type === 'road' || e.type === 'hwy') : (e.type === 'road' || e.type === 'alley');
    for (let k = 1 + Math.floor(Math.random() * 2); k > 0; k--) { const o = adj[n].filter(a => ok(a.e) && !nodes[a.to].ex); if (o.length) n = o[Math.floor(Math.random() * o.length)].to }
    return n;
  }
  function mover(n) { return { from: n, to: n, e: null, t: 1, x: nodes[n].x, y: nodes[n].y } }
  const say = (who, msg, cls) => { G.log.unshift({ t: G.now, who, msg, cls: cls || '' }); if (G.log.length > 40) G.log.length = 40; hooks && hooks.onRadio && hooks.onRadio(who, msg, cls) };
  G.say = say;
  // everything the debrief replays: where he really was, and what the operator did about it
  const mark = (type, x, y, label) => G.events.push({ t: G.now, type, x, y, label });

  // police
  const cands = nodes.filter(n => !n.ex && Math.hypot(n.x - nodes[sn].x, n.y - nodes[sn].y) > 230 && Math.hypot(n.x - nodes[sn].x, n.y - nodes[sn].y) < 480);
  for (let i = 0; i < 3; i++) { const n = cands.splice(Math.floor(Math.random() * cands.length), 1)[0] || nodes[(i * 17 + 5) % N]; G.police.push({ id: i + 1, mv: mover(n.id), order: null, wait: 0, stun: 0, trail: [] }) }
  // pedestrians and traffic
  const traffic = createTraffic(G, zoneF);
  const walk = edges.filter(e => e.type === 'alley' || e.type === 'road'), drive = edges.filter(e => e.type === 'road' || e.type === 'hwy');
  for (let i = 0; i < 520; i++) {
    const car = i < 95; if (car) { const n = traffic.addCar(drive); n.col = NPC_COLS[i % NPC_COLS.length]; traffic.locate(n); G.npcs.push(n); continue }
    const e = walk[Math.floor(Math.random() * walk.length)], fwd = Math.random() < .5;
    G.npcs.push({ car, e, from: fwd ? e.a : e.b, to: fwd ? e.b : e.a, t: .15 + Math.random() * .7, x: 0, y: 0, spd: 2.5 + Math.random() * 3.5, col: NPC_COLS[i % NPC_COLS.length], side: (Math.random() - .5) * 9, wait: 0 });
  }
  // paid doubles: same coat, same walk, no red case. They wander the blocks around him
  for (let i = 0; i < (P.doubles || 0); i++) { G.doubles.push({ i, mv: mover(sn), wait: 0, exposed: false, back: 0 }); placeDouble(G.doubles[i], 200) }
  function placeDouble(d, r) {
    const v = G.v.mv, c = nodes.filter(n => !n.ex && adj[n.id].some(a => onFoot(a.e)) && Math.hypot(n.x - v.x, n.y - v.y) < r && Math.hypot(n.x - v.x, n.y - v.y) > 40 && !watched(n.x, n.y));
    if (!c.length) return false; d.mv = mover(c[Math.floor(Math.random() * c.length)].id); d.exposed = false; d.wait = 0; return true;
  }
  function onFoot(e) { return e.type === 'road' || e.type === 'alley' }
  // a double who is caught takes the coat off and walks on as nobody. Another one turns up later, out of sight
  function expose(d) { d.exposed = true; d.back = G.now + 25 + Math.random() * 15 }
  function updDoubles(dt) {
    for (const d of G.doubles) {
      const mv = d.mv, v = G.v.mv;
      if (d.exposed && G.now > d.back && !watched(mv.x, mv.y)) placeDouble(d, 260);
      if (G.now < d.wait) continue;
      if (!mv.e) {   // drifts along with him, never straight back
        const o = adj[mv.from].filter(a => onFoot(a.e) && !nodes[a.to].ex), far = Math.hypot(mv.x - v.x, mv.y - v.y) > 220;
        if (!o.length) continue;
        const pick = far ? o.reduce((a, b) => Math.hypot(nodes[a.to].x - v.x, nodes[a.to].y - v.y) < Math.hypot(nodes[b.to].x - v.x, nodes[b.to].y - v.y) ? a : b) : (o.filter(a => a.to !== d.prev).length ? o.filter(a => a.to !== d.prev) : o)[Math.floor(Math.random() * Math.max(1, o.filter(a => a.to !== d.prev).length))];
        d.prev = mv.from; mv.e = pick.e; mv.to = pick.to; mv.t = 0;
      }
      mv.t += BASE * D.spd * dt / mv.e.len; const A = nodes[mv.from], B = nodes[mv.to], t = Math.min(1, mv.t);
      mv.x = A.x + (B.x - A.x) * t; mv.y = A.y + (B.y - A.y) * t;
      if (mv.t >= 1) { mv.from = mv.to; mv.e = null; if (Math.random() < .2) d.wait = G.now + 1 + Math.random() * 2 }
      // a patrol passing by has to check him, which costs it a few seconds
      if (!d.exposed) for (const p of G.police) if (G.now > p.stun && !(G.chase && G.chase.p === p) && Math.hypot(p.mv.x - mv.x, p.mv.y - mv.y) < D.spot * .8) {
        expose(d); p.stun = G.now + 5; mark('double', mv.x, mv.y, 'DOUBLE'); say('P' + p.id, 'Stopped a man in a white coat near ' + area(mv.x, mv.y) + '. No red case. It is a double.', 'w'); break;
      }
    }
  }
  // free opening intel: the nearest camera already has him in view
  // the report is a minute old: he has already moved a block or two, so the free feed may or may not show him
  const firstCam = nearestNode(nodes[sn].x, nodes[sn].y, n => n.cam);
  G.lastOpened = openFeed(firstCam, 25, true);
  G.tips.push({ x: nodes[sn].x, y: nodes[sn].y, r: 140, t: 0 });
  if (P.training) say('HQ', 'Welcome to training, Ghost. ' + P.name + ' plays the suspect today. Follow the steps on screen.', 'c');
  else { say('HQ', 'Operation open. ' + P.name + ' was reported near ' + place(nodes[sn]) + ' about a minute ago. ' + firstCam.camId + ' is already patched to your laptop.', 'w');
  say('HQ', 'Find him on a feed and click him to tag. Patrols follow your tags.', 'c') }

  /* ---- suspect movement ---- */
  function vBase(e) {
    const v = G.v; let s = 0;
    switch (e.type) {
      case 'alley': if (P.mode === 'car') return 0; s = BASE * (P.alley || 1); if (v.mounted) s = BASE * 3; break;
      case 'road': s = P.mode === 'car' ? CAR : BASE; if (v.mounted) s = BASE * 3; break;
      case 'hwy': if (P.mode !== 'car') return 0; s = HWY; break;
      case 'subway': if (!P.sub) return 0; s = SUB; break;
      case 'tunnel': if (!P.tun) return 0; s = TUN; break;
    }
    return s * D.spd * (G.v.alert > G.now ? 1.15 : 1) * (G.v.sprint > G.now ? 1.3 : 1);   // sprints while a patrol is on him
  }
  function zoneF(e, x, y) {
    let f = 1; for (const z of G.zones) { if (G.now >= z.until || Math.hypot(z.x - x, z.y - y) > z.r) continue;
      if (z.kind === 'traffic' && (e.type === 'road' || e.type === 'hwy')) f *= .3;
      if (z.kind === 'net' && e.type === 'alley') f *= .4 } return f;
  }
  const isBlocked = n => (G.locks[n] || 0) > G.now;
  G.isBlocked = isBlocked;
  function vCost(e, u, to) {
    let sp = vBase(e); if (sp <= 0 || isBlocked(to)) return Infinity;
    const A = nodes[e.a], B = nodes[e.b]; sp *= zoneF(e, (A.x + B.x) / 2, (A.y + B.y) / 2);
    let c = e.len / sp;
    if (P.disguise && nodes[to].mall && G.v.disguise <= G.now) c *= .45;
    if (P.mount && nodes[to].sc && !G.v.mounted && G.v.mountLock <= G.now) c *= .5;
    if ((P.sub && e.type === 'subway') || (P.tun && e.type === 'tunnel')) c *= .8;
    for (const p of G.police) { const d = Math.hypot(p.mv.x - nodes[to].x, p.mv.y - nodes[to].y); if (d < 100) c += 60 * (1 - d / 100) }
    if (G.v.alert > G.now && nodes[to].cam) c += 25;   // tipped off: stays away from cameras
    return c * (1 + Math.random() * .3);
  }
  // roaming: a destination far from patrols and from where he was last seen, biased to his escape style
  const styleBonus = n => (P.sub && n.st) || (P.tun && n.tun) || (P.mount && n.sc) || (P.disguise && n.mall) ? 120 : 0;
  function pickGoal(d, flee) {
    const mv = G.v.mv, lk = G.lastKnown; let best = -1, bs = -Infinity;
    for (const n of nodes) {
      if (n.ex || n.id === mv.from || d[n.id] === Infinity || (!flee && d[n.id] < 8)) continue;
      const pd = Math.min(...G.police.map(p => Math.hypot(p.mv.x - n.x, p.mv.y - n.y))), kd = lk ? Math.hypot(n.x - lk.x, n.y - lk.y) : 0;
      const sc = flee ? pd * 2 + kd * .5 - d[n.id] * 2 : pd * .6 + kd * .4 + styleBonus(n) + Math.random() * 250 - d[n.id] * .5;
      if (sc > bs) { bs = sc; best = n.id }
    }
    return best;
  }
  function vPlan() {
    const v = G.v, mv = v.mv, { d, prev } = dijkstra(mv.from, vCost);
    let best = -1;
    if (ESCAPE_ENABLED) { let bd = Infinity; EXITS.forEach(x => { if (d[x] < bd) { bd = d[x]; best = x } }) }
    else {
      const flee = v.alert > G.now || G.police.some(p => Math.hypot(p.mv.x - mv.x, p.mv.y - mv.y) < 140);
      if (flee || v.goal == null || v.goal === mv.from || d[v.goal] === Infinity) v.goal = pickGoal(d, flee);
      v.fleeing = flee; best = v.goal;
    }
    const st = best < 0 ? null : firstStep(prev, mv.from, best);
    if (!st) { G.v.wait = G.now + 1; return }
    mv.e = st.e; mv.to = st.to; mv.t = 0; G.v.rev = false;
  }
  function vArrive(n) {
    const v = G.v, nd = nodes[n];
    if (nd.ex && ESCAPE_ENABLED) return end(false, 'He slipped out through ' + nd.name + '.');
    if (P.mount && nd.sc && v.mountLock <= G.now && !v.mounted) { v.mounted = true; v.mountedUntil = G.now + 9; say('CITIZEN', 'Some guy just ripped a shared scooter off the rack at ' + place(nd) + '!', 'w') }
    if (P.disguise && nd.mall) { v.disguise = G.now + 12 }
    // red-light sensors at junctions inside a TRAFFIC CTRL zone
    if (nd.road && !G.disguised()) for (const z of G.zones) if (z.kind === 'traffic' && !z.sensed && Math.hypot(z.x - nd.x, z.y - nd.y) < z.r) {
      z.sensed = true; setKnown(nd.x, nd.y, 'traffic');
      say('TRAFFIC', (P.mode === 'car' ? 'Red-light camera: a ' + P.look.toLowerCase() + ' just ran the red' : 'Crossing sensor: someone matching "' + P.look.toLowerCase() + '" crossed against the red') + ' at ' + place(nd) + '.', 'b');
    }
    const sp = G.spikes.find(s => s.node === n && s.until > G.now);
    if (sp) { v.stun = G.now + 4; G.spikes.splice(G.spikes.indexOf(sp), 1); say('P-UNIT', 'Spike strip hit at ' + place(nd) + '! Vehicle is crippled.', 'g'); setKnown(nd.x, nd.y, 'spike') }
    if (Math.random() < .2) v.wait = G.now + 1 + Math.random() * 2;   // stops to look around
  }
  function updVillain(dt) {
    const v = G.v, mv = v.mv;
    if (v.mounted && G.now > v.mountedUntil) v.mounted = false;
    if (G.now < v.stun || G.now < v.wait) return;
    if (!mv.e) { vPlan(); if (!mv.e) return }
    const e = mv.e;
    if (e.type === 'subway' && !v.rev && isBlocked(mv.to) && !isBlocked(mv.from)) { const t = mv.from; mv.from = mv.to; mv.to = t; mv.t = 1 - mv.t; v.rev = true; const sn2 = nodes[mv.from]; setKnown(sn2.x, sn2.y, 'metro'); say('METRO', 'Gates at ' + place(sn2) + ' are shut. A passenger matching the description turned back on the platform.', 'b') }
    mv.t += vBase(e) * zoneF(e, mv.x, mv.y) * dt / e.len;
    const A = nodes[mv.from], B = nodes[mv.to], t = Math.min(mv.t, 1);
    mv.x = A.x + (B.x - A.x) * t; mv.y = A.y + (B.y - A.y) * t;
    if (mv.t >= 1) { mv.from = mv.to; mv.e = null; mv.x = B.x; mv.y = B.y; vArrive(mv.from); if (G.running && !mv.e && G.now >= v.wait) vPlan() }
  }
  G.underground = () => { const e = G.v.mv.e; return !!e && (e.type === 'subway' || e.type === 'tunnel') };
  G.disguised = () => G.v.disguise > G.now && G.v.scan <= G.now;

  /* ---- police ---- */
  const pBase = e => (e.type === 'road' ? POLICE : e.type === 'alley' ? POLICE_ALLEY : e.type === 'hwy' ? POLICE_HWY : 0) * D.pol;
  const pCost = e => { const s = pBase(e); return s ? e.len / s : Infinity };
  // the patrol a radio order would go to, and the way any patrol will drive: drawn on the map so orders are predictable
  G.nearestPatrol = node => { let best = null, bd = 1e9; G.police.forEach(p => { const d = Math.hypot(p.mv.x - node.x, p.mv.y - node.y) + (p.order != null ? 150 : 0); if (d < bd) { bd = d; best = p } }); return best };
  // Dashcams. A patrol's camera is police property: no bandwidth, no TRACE, never locked, but it only sees what the car faces.
  // `dash` is the feed (same shape as a hacked one), G.cam(key) the camera behind any feed: a junction id, or 'P1' to 'P3'.
  G.heading = p => {   // unit vector the car points along; a parked car turns to the nearest street instead of facing a wall
    const mv = p.mv, dir = (a, b) => { const x = nodes[b].x - nodes[a].x, y = nodes[b].y - nodes[a].y, l = Math.hypot(x, y); return [x / l, y / l] };
    if (mv.e) return p.face = dir(mv.from, mv.to);
    const was = p.face || [(W / 2 - mv.x) / W, (H / 2 - mv.y) / H]; let best = was, bd = -9;
    for (const a of adj[mv.from]) if (nodes[mv.from].road ? a.e.type === 'road' || a.e.type === 'hwy' : a.e.type === 'alley') { const d = dir(mv.from, a.to), k = d[0] * was[0] + d[1] * was[1]; if (k > bd) { bd = k; best = d } }
    return best;
  };
  for (const p of G.police) p.dash = { node: 'P' + p.id, p, start: 0, ready: 0, until: Infinity, hits: [] };
  G.cam = key => {
    const p = typeof key === 'string' && G.police[key.slice(1) - 1]; if (!p) return nodes[key];
    const f = G.heading(p), { x, y } = p.mv, near = nearestNode(x, y);
    return { ...near, id: key, camId: key + ' DASHCAM', dash: p, camPos: [x, y], heading: Math.atan2(f[1], f[0]), x: x + f[0] * CAM.back, y: y + f[1] * CAM.back };
  };
  // where he is from the chasing patrol's seat, while its officers have eyes on him: `clear` when he is on the street ahead,
  // otherwise only the side he is on (a corner or a building may hide him). null when they do not see him
  G.sightline = p => {
    const C = G.chase; if (!C || C.p !== p || G.now - C.seen > .5 || G.now < p.stun || G.underground() || G.disguised()) return null;
    const f = G.heading(p), dx = G.v.mv.x - p.mv.x, dy = G.v.mv.y - p.mv.y, ahead = dx * f[0] + dy * f[1], side = dy * f[0] - dx * f[1];
    return { clear: ahead > 2 && Math.abs(side) < 9, side, ahead, d: Math.hypot(dx, dy) };
  };
  G.speed = p => p.mv.e && G.now >= p.stun ? pBase(p.mv.e) : 0;
  function watched(x, y) { return G.feeds.some(f => camSees(nodes[f.node], x, y)) || (G.cam ? G.police.some(p => camSees(G.cam(p.dash.node), x, y)) : false) }   // could the player be looking there right now?
  G.patrolTarget = p => G.chase && G.chase.p === p ? G.v.mv.to : p.order != null ? p.order : G.lastKnown ? G.lastKnown.node : null;
  G.route = (p, target) => {
    const mv = p.mv, from = mv.e ? mv.to : mv.from; let eta = mv.e ? (1 - Math.min(1, mv.t)) * pCost(mv.e) : 0; const pts = [[nodes[from].x, nodes[from].y]];
    if (target !== from) { const { d, prev } = dijkstra(from, pCost); if (d[target] === Infinity) return null; eta += d[target]; const back = []; for (let c = target; c !== from; c = prev[c].u) back.push([nodes[c].x, nodes[c].y]); pts.push(...back.reverse()) }
    return { pts: [[mv.x, mv.y], ...pts], eta };
  };
  function updPolice(dt) {
    for (const p of G.police) {
      if (G.now < p.stun) continue;   // knocked off his line by a breakaway
      const chasing = G.chase && G.chase.p === p && G.now - G.chase.seen < 1;   // eyes on him: drive at him, not at the old fix
      const mv = p.mv, target = chasing ? G.v.mv.to : p.order != null ? p.order : (G.lastKnown ? G.lastKnown.node : null);
      if (!mv.e) {
        if (G.now < p.wait) continue;
        if (target == null || target === mv.from) { if (p.order === mv.from) p.order = null; continue }
        const { prev, d } = dijkstra(mv.from, pCost); const st = d[target] === Infinity ? null : firstStep(prev, mv.from, target);
        if (!st) { p.wait = G.now + 1; continue }
        mv.e = st.e; mv.to = st.to; mv.t = 0;
      }
      mv.t += pBase(mv.e) * dt / mv.e.len;
      const A = nodes[mv.from], B = nodes[mv.to], t = Math.min(mv.t, 1); mv.x = A.x + (B.x - A.x) * t; mv.y = A.y + (B.y - A.y) * t;
      if (mv.t >= 1) { mv.from = mv.to; mv.e = null; mv.x = B.x; mv.y = B.y; if (p.order === mv.from) { p.order = null; say('P' + p.id, 'In position at ' + place(B) + '.', '') } }
    }
  }
  /* ---- intel ---- */
  function setKnown(x, y, src) { const nn = nearestNode(x, y); G.lastKnown = { x, y, t: G.now, node: nn.id, src } }
  function openFeed(n, dur, instant) {
    const ex = G.feeds.find(f => f.node === n.id);
    if (ex) { ex.until = G.now + dur; return ex }
    if (G.feeds.length >= 4) G.feeds.shift();
    const f = { node: n.id, until: G.now + dur + (instant ? 0 : TRACE.breach), start: G.now, ready: G.now + (instant ? 0 : TRACE.breach), hits: [] }; G.feeds.push(f); return f;
  }
  function addTrace(x) {
    G.trace = Math.min(100, G.trace + x);
    if (G.trace < 100) return;
    mark('trace', nodes[G.lastOpened.node].x, nodes[G.lastOpened.node].y, 'TRACED'); hooks.onTraced && hooks.onTraced(); G.stats.traces++; G.traceLock = G.now + TRACE.lock; G.feeds.length = 0; G.trace = 55; G.v.alert = G.now + 18;
    hooks.toast && hooks.toast('TRACED · CCTV LOCKED ' + TRACE.lock + 's');
    say('HQ', 'TRACE! City security caught the intrusion and cut every feed. CCTV is locked for ' + TRACE.lock + 's, and he may have been tipped off.', 'b');
  }
  G.feedVisible = (f) => {   // what a feed currently sees of the suspect
    if (G.underground() || f.ready > G.now) return false;
    const v = G.v.mv; return camSees(G.cam(f.node), v.x, v.y);
  };
  G.tag = (f, hit) => {
    if (!G.running || f.ready > G.now) return;
    if (hit && hit.kind === 'v') {
      G.stats.tags++; const v = G.v.mv; setKnown(v.x, v.y, 'tag');
      if (G.lastTag && G.lastTag.f === f && G.now - G.lastTag.t < 8) { G.lastTag.t = G.now; hooks && hooks.onTag && hooks.onTag(true); return }   // fix refreshed quietly
      G.lastTag = { f, t: G.now }; const from = G.cam(f.node).camId;
      G.energy = Math.min(100, G.energy + 6); G.trace = Math.max(0, G.trace - 8);   // a clean tag pays back: HQ masks the session
      mark('tag', v.x, v.y, from);
      say('HQ', 'Tag confirmed on ' + from + '. Patrols are moving to ' + place(nodes[G.lastKnown.node]) + '.', 'b');
      hooks && hooks.onTag && hooks.onTag(true);
    } else {
      const dbl = hit && hit.kind === 'd' ? G.doubles[hit.i] : null; if (dbl) expose(dbl);
      mark('miss', G.cam(f.node).x, G.cam(f.node).y, 'WRONG'); G.stats.miss++; G.energy = Math.max(0, G.energy - 8); addTrace(TRACE.miss);
      if (dbl) say('HQ', 'That is one of his doubles. He is taking the coat off. The real one carries a red case.', 'w');
      else say('HQ', 'Negative, that is a civilian. Facial match failed. Do not waste our bandwidth.', 'w');
      hooks && hooks.onTag && hooks.onTag(false);
    }
  };

  /* ---- tools ---- */
  function spend(c) { if (G.energy < c) { hooks.toast('INSUFFICIENT BANDWIDTH'); return false } G.energy -= c; return true }
  G.useTool = (key, node) => {
    if (!G.running) return false;
    if (key === 'counter') {
      const C = P.counter;
      if (G.charges <= 0) { hooks.toast('NO CHARGES LEFT'); return false }
      if (C.node && !node) return false;
      if (C.key === 'spike' && !node.road) { hooks.toast('SPIKE STRIPS NEED A ROAD NODE'); return false }
      if (!spend(C.cost)) return false; G.charges--;
      if (C.key === 'net') { G.zones.push({ kind: 'net', x: node.x, y: node.y, r: 120, until: G.now + 12 }); say('DRONE', 'Net drones hovering over the alleys around ' + place(node) + '.', 'c') }
      if (C.key === 'lock') { G.v.mountLock = G.now + 25; G.v.mounted = false; say('HQ', 'Every shared scooter in the city is now locked for 25s.', 'c') }
      if (C.key === 'scan') {
        G.v.scan = G.now + 10;
        if (G.underground() || G.v.disguise > G.now) { const v = G.v.mv; setKnown(v.x, v.y, 'scan'); say('HQ', C.name + ' hit: subject located near ' + area(v.x, v.y) + '. Updating patrols.', 'b') }
        else say('HQ', C.name + (P.doubles ? ' running for 10s. The real one has a light over his head on every feed.' : ' running for 10s. Subject is above ground with his normal look: check the feeds.'), 'c');
      }
      if (C.key === 'spike') { G.spikes.push({ node: node.id, until: G.now + 30 }); say('P-UNIT', 'Spike strip laid at ' + place(node) + '.', 'c') }
      return true;
    }
    if (key === 'dispatch') {
      const best = G.nearestPatrol(node); mark('order', node.x, node.y, 'P' + best.id);
      best.order = node.id; best.wait = 0; G.sent = best; say('YOU', 'P' + best.id + ', move to ' + place(node) + '. Over.', 'c');
      G.stats.dispatch++; const pid = best.id; G.later.push({ t: G.now + 1.2, f: () => say('P' + pid, 'Copy. Rolling to ' + place(node) + '.', '') });   // game time, not wall clock
      return true;
    }
    if (!node) return false;
    if (key === 'cctv') {
      const n = node.cam ? node : nearestNode(node.x, node.y, q => q.cam, 60);
      if (!n) { hooks.toast('NO CAMERA THERE'); return false }
      if (G.now < G.traceLock) { hooks.toast('CCTV LOCKED · TRACE ' + Math.ceil(G.traceLock - G.now) + 's'); return false }
      const again = G.feeds.some(f => f.node === n.id);
      if (!spend(15)) return false; const f = openFeed(n, FEED_TIME); G.lastOpened = f; G.stats.hacks++; mark('hack', n.x, n.y, n.camId); addTrace(again ? TRACE.refresh : TRACE.hack); return true;
    }
    if (key === 'traffic') { if (!spend(20)) return false; G.zones.push({ kind: 'traffic', x: node.x, y: node.y, r: 95, until: G.now + 10 }); say('TRAFFIC', 'All lights around ' + place(node) + ' forced red for 10s.', 'c'); return true }
    if (key === 'lock') { if (!node.st) { hooks.toast('STATIONS ONLY'); return false } if (!spend(30)) return false; G.locks[node.id] = G.now + 18; G.lockSeen[node.id] = false; say('METRO', place(node) + ' station closed. Shutters down for 18s.', 'c'); return true }
    return false;
  };
  G.drinkCoffee = () => { if (G.coffee <= 0) { hooks.toast('THE CUP IS EMPTY'); return false } G.coffee--; G.energy = Math.min(100, G.energy + 35); return true };

  /* ---- pursuit: a patrol on his heels. He sprints, may break away, and can lose them ---- */
  function startChase(p) {
    const v = G.v.mv;
    G.chase = { p, seen: G.now, start: G.now, broke: false, fixT: G.now };
    G.v.sprint = G.now + 8; G.v.alert = Math.max(G.v.alert, G.now + 14); G.v.wait = 0; G.stats.chases++; mark('spot', v.x, v.y, 'P' + p.id + ' SPOTTED HIM');
    setKnown(v.x, v.y, 'police');
    say('P' + p.id, 'Visual on the suspect near ' + area(v.x, v.y) + '. He is running! In pursuit!', 'b');
    hooks.onChase && hooks.onChase(true);
  }
  function updChase() {
    const c = G.chase, p = c.p, v = G.v.mv, d = Math.hypot(p.mv.x - v.x, p.mv.y - v.y);
    const sees = !G.underground() && !G.disguised() && G.v.duck <= G.now && d < D.spot * 1.4;
    if (sees) { c.seen = G.now; if (G.now - c.fixT > 1.5) { c.fixT = G.now; setKnown(v.x, v.y, 'police') } }
    // breakaway: once per chase, when the patrol is about to grab him
    if (sees && !c.broke && d < 24) {
      c.broke = true;
      if (!P.training && Math.random() < [.35, .5, .65][G.dIndex]) {
        p.stun = G.now + 4.5; G.v.sprint = G.now + 8; G.v.duck = G.now + 4; G.stats.breaks++; mark('break', v.x, v.y, 'BROKE AWAY');   // ducks out of sight for a moment
        say('P' + p.id, BREAKS[P.mode === 'car' ? 1 : 0][Math.floor(Math.random() * 3)], 'w');
      }
    }
    if (G.now - c.seen > 3) {
      G.chase = null; G.spotT = G.now + 3;
      say('P' + p.id, 'Lost visual near ' + area(G.lastKnown.x, G.lastKnown.y) + '. Need eyes on him, Ghost!', 'w');
      hooks.onChase && hooks.onChase(false);
    }
  }
  function grade() {
    const S = G.stats, par = P.par * [1, 1.15, 1.3][G.dIndex];
    const medals = [];
    if (!S.traces) medals.push('GHOST SIGNAL');   // never traced
    if (!S.miss && S.tags) medals.push('SHARP EYE');   // no wrong tags
    if (G.ambush) medals.push('AMBUSH');
    if (S.breaks) medals.push('HOT PURSUIT');
    const penalty = S.traces * 25 + S.miss * 6, bonus = medals.length * .05 * par, score = Math.max(0, G.now + penalty - bonus), at = GRADE_AT.findIndex(k => score / par < k);
    return { par, grade: GRADES[at < 0 ? 4 : at], medals, penalty, bonus, score };
  }
  G.grade = grade;
  function end(win, why) {
    if (!G.running) return; G.running = false;
    G.result = { win, why, time: G.now, by: G.arrestBy };   // no time limit: the catch time is the score
    if (win) Object.assign(G.result, grade());
    hooks && hooks.onEnd && hooks.onEnd(G.result);
  }

  const rec = () => { G.trail.push([G.v.mv.x, G.v.mv.y, G.underground() ? 1 : 0, G.now]); for (const p of G.police) p.trail.push([p.mv.x, p.mv.y]) };
  G.step = (dt) => {
    if (!G.running || G.paused) return;
    G.now += dt; G.energy = Math.min(100, G.energy + D.regen * dt);
    for (let i = G.later.length - 1; i >= 0; i--) if (G.later[i].t <= G.now) G.later.splice(i, 1)[0].f();
    if (G.now >= G.recT) { G.recT = G.now + .5; rec() }
    if (G.drive) G.drive(dt); else updVillain(dt);   // the training case walks him along a fixed route
    if (!G.running) return;
    updPolice(dt); traffic.step(dt); updDoubles(dt);
    const v = G.v.mv, under = G.underground();
    // police eyes
    if (!under && !G.chase && G.now > G.spotT) {
      for (const p of G.police) { if (Math.hypot(p.mv.x - v.x, p.mv.y - v.y) < D.spot && !G.disguised()) { startChase(p); break } }
    }
    if (G.chase) updChase();
    // citizen tips when the trail is cold
    G.tipT -= dt;
    if (G.tipT <= 0) {
      G.tipT = 22 + Math.random() * 8;
      const cold = !G.lastKnown || G.now - G.lastKnown.t > 15;
      if (cold && !under) {
        const ang = Math.random() * 6.28, off = 40 + Math.random() * 50, dz = G.doubles.filter(d => !d.exposed), who = dz.length && Math.random() < .35 ? dz[Math.floor(Math.random() * dz.length)].mv : v;   // witnesses cannot tell the doubles apart
        const tx = who.x + Math.cos(ang) * off, ty = who.y + Math.sin(ang) * off;
        G.tips.push({ x: tx, y: ty, r: 110, t: G.now });
        say('CITIZEN', 'I think I saw the guy from the news... ' + (G.disguised() ? 'someone acting nervous' : P.look.toLowerCase()) + ', somewhere around ' + title(district(tx, ty)) + '.', 'w');
      }
    }
    // phone tap: now and then HQ overhears where he is heading. The plan may change, so it is a lead, not a fix
    G.tapT -= dt;
    if (G.tapT <= 0) {
      G.tapT = 55 + Math.random() * 25;
      const g = nodes[G.v.goal];
      if (g && !G.chase && (!G.lastKnown || G.now - G.lastKnown.t > 12)) {
        G.tips.push({ x: g.x, y: g.y, r: 150, t: G.now, kind: 'tap' });
        say('INTERCEPT', 'Phone tap on a burner near his last cell: "' + TAPS[Math.floor(Math.random() * TAPS.length)].replace('#', title(district(g.x, g.y))) + '" He may change plans.', 'g');
        hooks.onTap && hooks.onTap();
      }
    }
    G.tips = G.tips.filter(t => G.now - t.t < (t.kind === 'tap' ? 40 : 25));
    // trace: every open feed past the first keeps it climbing, otherwise it cools down
    G.trace = Math.max(0, Math.min(99.9, G.trace + (Math.max(0, G.feeds.length - 1) * TRACE.perFeed - TRACE.decay) * dt));
    if (G.trace >= 75 && !G.traceWarn) { G.traceWarn = true; hooks.onWarn && hooks.onWarn(); say('HQ', 'Trace at 75%. Ease off the cameras or city security will find us.', 'w') }
    if (G.trace < 50) G.traceWarn = false;
    // sensors: frozen junctions and closed stations report him without any camera
    if (!under && !G.disguised()) {
      const e = G.v.mv.e;
      for (const id in G.locks) {
        const n = nodes[id]; if (G.locks[id] <= G.now || G.lockSeen[id] || Math.hypot(n.x - v.x, n.y - v.y) > 40) continue;
        G.lockSeen[id] = true; setKnown(v.x, v.y, 'metro'); say('METRO', 'Station staff at ' + place(n) + ': a man in a ' + P.look.toLowerCase() + ' turned away from the shutters.', 'b');
      }
    }
    G.zones = G.zones.filter(z => z.until > G.now); G.spikes = G.spikes.filter(s => s.until > G.now);
    G.feeds = G.feeds.filter(f => f.until > G.now);
    if (!under) for (const p of G.police) if (Math.hypot(p.mv.x - v.x, p.mv.y - v.y) < CAP) {
      G.arrestBy = p.id; mark('arrest', v.x, v.y, 'P' + p.id + ' ARREST'); rec();
      G.ambush = !p.mv.e && !(G.chase && G.chase.p === p);   // he walked into a patrol that was already waiting
      return end(true, G.ambush ? 'He ran straight into P' + p.id + ', waiting near ' + area(v.x, v.y) + '. Arrest made.' : 'Patrol P' + p.id + ' made the arrest near ' + area(v.x, v.y) + '.');
    }
  };
  return G;
}
