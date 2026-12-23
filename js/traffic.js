// Street traffic: cars keep their distance and obey the lights, people cross on the walk signal.
// Every junction runs one cycle: first axis, second axis, then everybody on foot while all cars wait.
import { nodes, adj } from './sim.js';

export const ROAD_W = { alley: 5, road: 10, hwy: 14 };
const GREEN = 8, AMBER = 3, WALK0 = 23, CYCLE = 32;          // seconds: 8 + 3, 8 + 3, 1 all red, 9 walk
const ACC = 3.5, BRAKE = 5, STOP = 4.9, HEADWAY = 1.8;       // stop line: metres beyond the junction edge
const KINDS = [['bus', .06, 5.6], ['taxi', .18, 2.4], ['moto', .27, .9], ['truck', .38, 2.6], ['van', .47, 2.6], ['compact', .59, 1.8], ['suv', .76, 2.45], ['sedan', 1, 2.4]];   // kind, share, half length

const surf = a => a.e.type === 'alley' || a.e.type === 'road' || a.e.type === 'hwy', drivable = a => a.e.type === 'road' || a.e.type === 'hwy';
const phase = (n, now) => (now + n.id * 3.7) % CYCLE;
const axisOf = l => Math.abs(l.ux) > Math.abs(l.uz) ? 0 : 1;
export function signal(n, axis, now) { const p = phase(n, now) - axis * (GREEN + AMBER); return p < 0 || p >= GREEN + AMBER ? 'r' : p < GREEN ? 'g' : 'a' }
// the light for people on foot: seconds left to cross (0 = red), and the share of the walk time that is left
export function walkSignal(n, now) { const left = CYCLE - phase(n, now), go = left <= CYCLE - WALK0; return { left: go ? left : 0, share: go ? left / (CYCLE - WALK0) : 0 } }
// lateral place of somebody on foot, to the right of the way he is going
export const pedLat = n => n.e.type === 'alley' ? n.side * .3 : (n.side > 0 ? 1 : -1) * (ROAD_W[n.e.type] / 2 + 2.6 + Math.abs(n.side) / 4.5 * 2.6);

/* legs of a junction: every surface street as seen from the node, sorted by angle. u = away from the node, r = 90 degrees on */
const legCache = [];
function junction(id) {
  if (legCache[id]) return legCache[id];
  const n = nodes[id], legs = adj[id].filter(surf).map(a => { const o = nodes[a.to], L = Math.hypot(o.x - n.x, o.y - n.y), ux = (o.x - n.x) / L, uz = (o.y - n.y) / L; return { e: a.e, to: a.to, ux, uz, rx: -uz, rz: ux, w: ROAD_W[a.e.type], road: a.e.type !== 'alley' } }).sort((p, q) => Math.atan2(p.uz, p.ux) - Math.atan2(q.uz, q.ux));
  return legCache[id] = { n, legs, r: Math.max(4, ...legs.map(l => l.w / 2)) + 1.5 };
}
const on = (J, l, d, q) => ({ x: J.n.x + l.ux * d + l.rx * q, z: J.n.y + l.uz * d + l.rz * q });
// where the line q1 beside leg a meets the line q2 beside leg b: distances from the node along each
function meet(a, q1, b, q2) {
  const det = a.ux * b.uz - a.uz * b.ux; if (Math.abs(det) < .35) return null;
  const x = b.rx * q2 - a.rx * q1, z = b.rz * q2 - a.rz * q1; return [(x * b.uz - z * b.ux) / det, (x * a.uz - z * a.ux) / det];
}
function measure(pts) { let s = 0; pts[0].s = 0; for (let i = 1; i < pts.length; i++) pts[i].s = s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); return pts }

export function createTraffic(G, zoneF) {
  const lanes = new Map(), box = nodes.map(() => []), walkers = nodes.map(() => 0);
  const laneOf = (e, from, lane) => (from === e.a ? '' : '-') + e.a + '.' + e.b + (e.type === 'hwy' ? lane : '');
  const laneLat = (n, e) => e.type === 'hwy' ? (n.lane ? 5.4 : 2.3) : n.kind === 'moto' ? 3.3 : 2.5;
  const top = (n, e) => n.spd * (e.type === 'hwy' ? 1.8 : 1);
  const frozen = n => G.zones.some(z => z.kind === 'traffic' && z.until > G.now && Math.hypot(z.x - n.x, z.y - n.y) < z.r);

  /* ---- setting out ---- */
  function addCar(edges, i) {
    const r = Math.random(), k = KINDS.find(q => r < q[1]), n = { car: true, kind: k[0], hl: k[2], spd: 11 + Math.random() * 5, lane: Math.random() < .5 ? 1 : 0, v: 8, s: 0, dist: 0, x: 0, y: 0, yaw: 0, t: 0 };
    for (let q = 0; q < 60; q++) {   // a free stretch of road, away from the junctions
      const e = edges[Math.floor(Math.random() * edges.length)], fwd = Math.random() < .5, a = 20 + Math.random() * (e.len - 42);
      Object.assign(n, { e, from: fwd ? e.a : e.b, to: fwd ? e.b : e.a, t: a / e.len });
      const key = laneOf(e, n.from, n.lane); if (!G.npcs.some(o => o.car && laneOf(o.e, o.from, o.lane) === key && Math.abs(o.t * o.e.len - a) < o.hl + n.hl + 4)) break;
    }
    return n;
  }

  /* ---- cars ---- */
  function planCar(n, shut) {   // shut: a patrol is parked in the middle, only turning back is certain to work
    const J = junction(n.to), from = J.legs.find(l => l.e === n.e), opts = J.legs.filter(l => l.road && l !== from), to = opts.length && !(shut && Math.random() < .4) ? opts[Math.floor(Math.random() * opts.length)] : from;
    const q1 = -laneLat(n, n.e), q2 = laneLat(n, to.e), cut = J.r + 1.5, K = on(J, from, cut, q1), Q = on(J, to, cut, q2), h = Math.hypot(Q.x - K.x, Q.z - K.z) * .39, pts = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; pts.push({ x: a * K.x + b * (K.x - from.ux * h) + c * (Q.x - to.ux * h) + d * Q.x, z: a * K.z + b * (K.z - from.uz * h) + c * (Q.z - to.uz * h) + d * Q.z }) }
    measure(pts); const len = pts[12].s, dot = from.ux * to.ux + from.uz * to.uz, right = -(from.ux * to.uz - from.uz * to.ux), stop = J.r + STOP + n.hl, line = pts.slice();
    for (let d = 2; d < stop - cut + n.hl; d += 2) { const a = on(J, from, cut + d, q1), b = on(J, to, cut + d, q2); a.s = -d; b.s = len + d; line.unshift(a); line.push(b) }
    n.plan = { J, from, to, cut, pts, line, len, stop, straight: dot < -.7, left: dot >= -.7 && right < 0, key: laneOf(n.e, n.from, n.lane), exit: laneOf(to.e, n.to, n.lane) };
  }
  const near2 = (p, q) => (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
  function crosses(P, o, hl) { if (P.from === o.plan0.from && P.straight && o.plan0.straight) return false; const R = (2.6 + .2 * (hl + o.hl)) ** 2, l = o.plan0.line, from = o.prog - o.hl - 1; for (const b of l) if (b.s >= from) for (const a of P.line) if (near2(a, b) < R) return true; return false }
  function mayEnter(n, loud) {
    const P = n.plan, N = P.J.n, id = N.id, ax = axisOf(P.from), sg = signal(N, ax, G.now), ph = phase(N, G.now) - ax * (GREEN + AMBER);
    if (frozen(N) || walkers[id] || !(sg === 'g' || sg === 'a' && P.left && ph < GREEN + 1)) return false;
    for (const l of loud) if (l.foot ? Math.hypot(l.x - N.x, l.z - N.y) < 14 : l.nodes.includes(id) && Math.hypot(l.x - N.x, l.z - N.y) < 42) return false;
    for (const p of G.police) if (!p.mv.e && p.mv.from === id && P.line.some(a => (a.x - N.x) ** 2 + (a.z - N.y) ** 2 < 5)) { planCar(n, true); return false }   // a patrol is parked in the middle: go another way
    let room = P.J.r + STOP + 2 * n.hl + 1;
    for (const o of box[id]) { if (o.plan0.key === P.key) { if (o.plan0.exit === P.exit) room += 2 * o.hl + HEADWAY } else if (crosses(P, o, n.hl)) return false }
    const last = (lanes.get(P.exit) || [])[0]; if (last && last.v < 5 && last.t * last.e.len - last.hl < room) return false;
    if (P.left && sg === 'g') for (const l of lanes.values()) for (const o of l) if (o.to === id && !o.go && o.plan && !o.plan.left && o !== n && o.e !== n.e && axisOf(o.plan.from) === ax && (1 - o.t) * o.e.len < o.plan.stop + 22) return false;   // give way to oncoming traffic
    return true;
  }
  function stepCar(n, lead, dt, loud) {
    if (!n.plan && !n.turn) planCar(n);
    const L = n.e.len, P = n.turn ? n.plan0 : n.plan, a = n.t * L; let gap = 1e9, vl = 0, vmax = top(n, n.e) * zoneF(n.e, n.x, n.y);
    const see = (d, v) => { if (Math.sqrt(v * v + 2 * BRAKE * Math.max(0, d)) < Math.sqrt(vl * vl + 2 * BRAKE * Math.max(0, gap))) { gap = d; vl = v } };
    if (lead && !n.turn) see(lead.t * L - a - lead.hl - n.hl - HEADWAY, lead.v);
    if (!n.turn && (!n.go || n.leaving)) {
      const d = L - P.stop - a; if (d < n.v * n.v / (2 * BRAKE) + 4 && !n.leaving && !(lead && lead.to === n.to && !lead.go) && mayEnter(n, loud)) { n.go = true; n.plan0 = n.plan; n.prog = -(L - P.cut - a); box[P.J.n.id].push(n) } else see(d, 0);
    }
    if (n.turn || n.go && !n.leaving) {
      const T = n.plan0, at = n.turn ? n.s : -(L - T.cut - a), corner = T.straight ? 99 : 6.5; n.prog = at;
      for (const o of box[T.J.n.id]) if (o !== n && o.plan0.key === T.key && o.plan0.J === T.J && o.prog > at) see(o.prog - at - o.hl - n.hl - HEADWAY, o.v);
      const x = (lanes.get(T.exit) || [])[0]; if (x && x !== n) see(T.len - at + x.t * x.e.len - T.cut - x.hl - n.hl - HEADWAY, x.v);
      vmax = Math.min(vmax, Math.sqrt(corner * corner + 2 * BRAKE * Math.max(0, -at)));
    }
    n.v = Math.max(0, Math.min(n.v + ACC * dt, vmax < n.v ? Math.max(vmax, n.v - 9 * dt) : vmax, Math.sqrt(vl * vl + 2 * BRAKE * Math.max(0, gap)))); if (gap <= .05 && vl < .1) n.v = 0;
    let m = n.v * dt; if (vl < .1) m = Math.min(m, Math.max(0, gap)); n.dist += m;
    if (n.turn) {
      n.s += m; n.prog = n.s;
      if (n.s >= n.plan0.len) { const T = n.plan0; n.from = n.to; n.to = T.to.to; n.e = T.to.e; n.t = (T.cut + n.s - T.len) / n.e.len; n.turn = null; n.go = false; n.plan = null; n.leaving = true }
    } else {
      n.t += m / L; if (n.leaving) { const T = n.plan0; n.prog = T.len + n.t * L - T.cut; if (n.t * L > T.J.r + STOP + n.hl) { n.leaving = false; const b = box[T.J.n.id]; b.splice(b.indexOf(n), 1) } }
      if (n.go && !n.leaving && n.t * L >= L - n.plan0.cut) { n.s = n.t * L - (L - n.plan0.cut); n.turn = n.plan0; n.plan = null; n.prog = n.s }
    }
    locate(n);
  }
  function locate(n) {
    if (n.turn) { const p = n.turn.pts, i = Math.min(11, Math.max(0, p.findIndex(q => q.s > n.s) - 1)), a = p[i], b = p[i + 1], k = (n.s - a.s) / (b.s - a.s); n.x = a.x + (b.x - a.x) * k; n.y = a.z + (b.z - a.z) * k;
      const y0 = p[Math.max(0, i - 1)], y1 = p[Math.min(12, i + 2)], A = Math.atan2(b.x - y0.x, b.z - y0.z), B = Math.atan2(y1.x - a.x, y1.z - a.z); n.yaw = A + Math.atan2(Math.sin(B - A), Math.cos(B - A)) * k; return }
    const A = nodes[n.from], B = nodes[n.to], L = n.e.len, dx = (B.x - A.x) / L, dz = (B.y - A.y) / L, q = laneLat(n, n.e), a = n.t * L; n.x = A.x + dx * a - dz * q; n.y = A.y + dz * a + dx * q; n.yaw = Math.atan2(dx, dz);
  }

  /* ---- people on foot ---- */
  // pick the next street and the way round the junction with the fewest crossings
  function planPed(n) {
    const J = junction(n.to), N = J.legs.length, i = J.legs.findIndex(l => l.e === n.e), mod = k => (k + N * 4) % N, from = J.legs[i];
    const opts = J.legs.filter(l => l !== from && l.e.type !== 'hwy'), to = opts.length ? opts[Math.floor(Math.random() * opts.length)] : from, j = J.legs.indexOf(to);
    if (to === from) { n.next = { J, to, side: -n.side, cutIn: J.r + 3, cutOut: J.r + 3, legs: [], turnBack: true }; return }   // dead end: turn round and stay on this pavement
    // corner k lies between leg k and leg k + 1; pavements touch one corner, alleys both
    const starts = from.road ? [n.side < 0 ? i : mod(i - 1)] : [i, mod(i - 1)], ends = to.road ? [[j, 1], [mod(j - 1), -1]] : [[j, Math.sign(n.side) || 1], [mod(j - 1), Math.sign(n.side) || 1]];
    let best = null, bc = 1e9;
    for (const s of starts) for (const [t, side] of ends) for (const dir of [1, -1]) { const legs = []; let k = s, c = Math.random() * .5; while (k !== t) { const l = J.legs[dir > 0 ? mod(k + 1) : k]; c += l.road ? 10 : 1; if (l.road) legs.push([l, dir]); k = mod(k + dir) } if (c < bc) { bc = c; best = { legs, side, s, t } } }
    const side = best.side * Math.abs(n.side || .1), q1 = -pedLat(n), q2 = pedLat({ e: to.e, side }), P = n.next = { J, to, side, legs: [], cutIn: 0, cutOut: 0 };
    const cap = v => Math.max(0, Math.min(20, v));
    if (!best.legs.length && !from.road && !to.road && J.legs.some(l => l.road)) {   // alley to alley beside a road: keep to the corner, out of the turning cars
      const a = best.s === i ? 1 : -1, b = best.t === j ? 1 : -1, m = meet(from, a * 6, to, b * 6); P.legs.push(m ? on(J, from, m[0], a * 6) : on(J, from, 0, a * 2.2)); P.cutIn = P.cutOut = m ? 8 : 5; return;
    }
    if (!best.legs.length) { const m = meet(from, q1, to, q2); if (m) { P.cutIn = cap(m[0]); P.cutOut = cap(m[1]) }
      else if (!from.road) { P.legs.push(on(J, to, -4, q2)); P.cutIn = J.r + 1 } else if (!to.road) { P.legs.push(on(J, from, -4, q1)); P.cutOut = J.r + 1 }   // alley straight on into a street: round the corner on the pavement
      return }
    const band = J.r + .8 + Math.abs(n.side) / 4.5 * 2;   // his own line on the zebra
    for (const [l, dir] of best.legs) { const h = l.w / 2 + 1.1, A = on(J, l, band, -dir * (h + Math.random() * 2.4)), B = on(J, l, band, dir * h); P.legs.push(A, Object.assign(B, { walk: 1 })) }
    const dot = (p, l) => (p.x - J.n.x) * l.ux + (p.z - J.n.y) * l.uz, B = P.legs[P.legs.length - 1];
    P.cutIn = cap(dot(P.legs[0], from) + (best.legs[0][0] === from ? 0 : 1)); P.cutOut = cap(dot(B, to) + (best.legs[best.legs.length - 1][0] === to ? 0 : 1));
  }
  function mayWalk(n, P, dist, loud) {
    const N = P.J.n, { left } = walkSignal(N, G.now); if (!left || left < dist / n.spd + .4 || box[N.id].length) return false;
    return !loud.some(l => !l.foot && l.nodes.includes(N.id) && Math.hypot(l.x - N.x, l.z - N.y) < 60);
  }
  function stepPed(n, dt, loud) {
    n.idle = G.now < n.wait; if (n.idle) return;
    if (!n.next) planPed(n);
    const P = n.next, m = n.spd * dt;
    if (n.path) {
      const p = n.path[0], d = Math.hypot(p.x - n.x, p.z - n.y);
      if (p.walk && !n.crossing) { if (!mayWalk(n, P, d, loud)) { n.idle = true; n.yaw = Math.atan2(p.x - n.x, p.z - n.y); return } n.crossing = true; walkers[P.J.n.id]++ }
      if (d > .01) n.yaw = Math.atan2(p.x - n.x, p.z - n.y);
      if (d > m) { n.x += (p.x - n.x) / d * m; n.y += (p.z - n.y) / d * m; return }
      n.x = p.x; n.y = p.z; if (n.crossing) { n.crossing = false; walkers[P.J.n.id]-- }
      n.path.shift(); if (!n.path.length) { n.path = null; enter(n, P) } return;
    }
    const L = n.e.len; n.t += m / L;
    if (n.t * L >= L - P.cutIn) {
      if (P.legs.length) { const l = P.J.legs.find(q => q.e === n.e), at = on(P.J, l, P.cutIn, -pedLat(n)); n.x = at.x; n.y = at.z; n.path = P.legs.slice(); n.path.push(on(P.J, P.to, P.cutOut, pedLat({ e: P.to.e, side: P.side }))) }
      else enter(n, P);
    }
  }
  function enter(n, P) { n.from = P.J.n.id; n.to = P.to.to; n.e = P.to.e; n.side = P.side; n.t = P.cutOut / n.e.len; n.next = null; if (Math.random() < .15) n.wait = G.now + Math.random() * 3 }

  function step(dt) {
    // whoever does not stop for lights: patrols, the suspect's car or scooter; and people running across
    const loud = G.police.filter(p => p.mv.e && G.now >= p.stun).map(p => ({ x: p.mv.x, z: p.mv.y, nodes: [p.mv.to, p.mv.from] })), v = G.v;
    if (!G.underground()) loud.push(G.P.mode === 'car' || v.mounted ? { x: v.mv.x, z: v.mv.y, nodes: [v.mv.to, v.mv.from] } : { foot: true, x: v.mv.x, z: v.mv.y });
    for (const d of G.doubles) loud.push({ foot: true, x: d.mv.x, z: d.mv.y });
    for (const l of lanes.values()) l.length = 0;
    for (const n of G.npcs) if (n.car && !n.turn) { const k = laneOf(n.e, n.from, n.lane); let l = lanes.get(k); if (!l) lanes.set(k, l = []); l.push(n) }
    for (const l of lanes.values()) l.sort((a, b) => a.t - b.t);
    const ahead = new Map(); for (const l of lanes.values()) l.forEach((n, i) => ahead.set(n, l[i + 1]));
    for (const n of G.npcs) if (n.car) stepCar(n, ahead.get(n), dt, loud); else stepPed(n, dt, loud);
  }
  return { addCar, step, locate };
}
