// Where people can walk: every solid thing on the pavement is recorded here, and each walking line
// (a street, a side, a distance from the kerb) is bent around whatever stands on it.
const BODY = .35, STEP = .5, CELL = .2, HASH = 6;

export function createPaths(segs) {
  const solids = [], grid = new Map(), byEdge = new Map(segs.map(s => [s.e, s])), lines = new Map(), maps = new Map();
  // footprint: a box (half sizes hx, hz, turned by yaw) grown by r; hx = hz = 0 makes it a circle
  function add(x, z, yaw, hx, hz, r = 0) {
    const o = { x, z, c: Math.cos(yaw), s: Math.sin(yaw), hx, hz, r }, R = Math.hypot(hx, hz) + r + BODY; solids.push(o);
    for (let i = Math.floor((x - R) / HASH); i <= Math.floor((x + R) / HASH); i++) for (let j = Math.floor((z - R) / HASH); j <= Math.floor((z + R) / HASH); j++) { const k = i + ',' + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o) }
  }
  // does somebody `pad` wide standing here touch a solid?
  function hit(x, z, pad = BODY) {
    const near = grid.get(Math.floor(x / HASH) + ',' + Math.floor(z / HASH)); if (!near) return null;
    for (const o of near) {
      const dx = x - o.x, dz = z - o.z, a = Math.max(0, Math.abs(dx * o.c - dz * o.s) - o.hx), b = Math.max(0, Math.abs(dx * o.s + dz * o.c) - o.hz);
      if (Math.hypot(a, b) < o.r + pad) return o;
    }
    return null;
  }
  // which spots across the street are taken, sampled every STEP metres along it; worked out once per side
  function taken(seg, side, lo, n) {
    const key = seg.e.a + '-' + seg.e.b + seg.e.type + side; let M = maps.get(key); if (M) return M;
    const N = Math.ceil(seg.L / STEP) + 1; M = new Uint8Array(N * n);
    for (let i = 0; i < N; i++) for (let j = 0; j < n; j++) { const p = seg.P(i * STEP, side * (lo + j * CELL)); M[i * n + j] = hit(p[0], p[1]) ? 1 : 0 }
    maps.set(key, M); return M;
  }
  // cheapest line along the whole street that keeps close to `want`, turns gently and never enters a solid
  function trace(seg, side, want) {
    const alley = seg.e.type === 'alley', lo = alley ? -2 : seg.w / 2 + .8, n = Math.round((alley ? 4 : 5.2) / CELL) + 1, N = Math.ceil(seg.L / STEP) + 1, M = taken(seg, side, lo, n);
    let cost = new Float32Array(n), next = new Float32Array(n); const from = new Int8Array(N * n);
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < n; j++) {
        let b = i ? 1e9 : 0, d = 0;
        if (i) for (let k = -2; k <= 2; k++) { const c = cost[j + k] + k * k * .6; if (c < b) { b = c; d = k } }
        next[j] = b + Math.abs(lo + j * CELL - want) + M[i * n + j] * 500; from[i * n + j] = d;
      }
      [cost, next] = [next, cost];
    }
    let j = 0; for (let k = 1; k < n; k++) if (cost[k] < cost[j]) j = k;
    const out = new Float32Array(N); for (let i = N - 1; i >= 0; i--) { out[i] = lo + j * CELL; j += from[i * n + j] }
    return out;
  }
  // distance from the centre line for somebody `along` metres down street `e` who would like to be at `want`, and how fast it changes
  const res = { off: 0, slope: 0 };
  function walk(e, side, want, along) {
    const seg = byEdge.get(e); res.off = want; res.slope = 0; if (!seg || e.type === 'hwy') return res;
    const w = Math.round(want / CELL), key = side * (w + 1000); let L = lines.get(e); if (!L) lines.set(e, L = new Map());
    let l = L.get(key); if (!l) L.set(key, l = trace(seg, side, w * CELL));
    const u = Math.max(0, Math.min(l.length - 1.001, along / STEP)), i = Math.floor(u); res.slope = (l[i + 1] - l[i]) / STEP; res.off = l[i] + (l[i + 1] - l[i]) * (u - i);
    return res;
  }
  // nearest open spot, for people who stand still
  function open(x, z) {
    for (let r = 0; r < 4; r += .25) for (let k = 0; k < (r ? 12 : 1); k++) { const a = k / 12 * 6.283, p = [x + Math.cos(a) * r, z + Math.sin(a) * r]; if (!hit(p[0], p[1])) return p }
    return [x, z];
  }
  // off the walking lines (corners between two streets): slip around whatever is there, by the shortest way out
  function slide(p) {
    const o = hit(p.x, p.z, .25); if (!o) return;
    const dx = p.x - o.x, dz = p.z - o.z, a = dx * o.c - dz * o.s, b = dx * o.s + dz * o.c, ca = Math.max(-o.hx, Math.min(o.hx, a)), cb = Math.max(-o.hz, Math.min(o.hz, b)), d = Math.hypot(a - ca, b - cb), R = o.r + .25;
    let na, nb;
    if (d > .001) { na = ca + (a - ca) / d * R; nb = cb + (b - cb) / d * R }
    else if (o.hx - Math.abs(a) < o.hz - Math.abs(b)) { na = (a < 0 ? -1 : 1) * (o.hx + R); nb = b } else { na = a; nb = (b < 0 ? -1 : 1) * (o.hz + R) }
    p.x = o.x + na * o.c + nb * o.s; p.z = o.z - na * o.s + nb * o.c;
  }
  return { solids, add, hit, walk, open, slide };
}
