// People give way to each other: whoever is about to meet on the same line steps aside early, by half each,
// without stepping into street furniture (paths.js) or off the pavement.
const ROOM = .72, TOUCH = .55, SIDESTEP = 2.4;

export function createCrowd(paths) {
  const byEdge = new Map();
  // may somebody at `along` stand `lat` from the centre line, now and over the next steps?
  function free(b, lat) {
    const out = Math.abs(lat); if (b.alley ? out > 2.1 : out < b.w / 2 + .7 || out > b.w / 2 + 6.1) return false;
    for (const s of b.v ? [0, 1, 2] : [0]) { const a = s * Math.sign(b.v), k = b.dir; if (paths.hit(b.x + (b.dx * k * a) + b.rx * k * (lat - b.lat), b.z + (b.dz * k * a) + b.rz * k * (lat - b.lat), .27)) return false }
    return true;
  }
  /* bodies: { e, w, alley, dir (+1 when walking a->b), along, lat, want (both from the centre line, + = right of a->b), v (signed), x, z,
     dx, dz, rx, rz (his own forward and right), fixed, mem (kept between frames) }. Writes mem.dodge, metres to the right of a->b */
  function giveWay(bodies, dt) {
    for (const l of byEdge.values()) l.length = 0;
    for (const b of bodies) { b.goal = 0; let l = byEdge.get(b.e); if (!l) byEdge.set(b.e, l = []); l.push(b) }
    for (const l of byEdge.values()) {
      if (l.length < 2) continue;
      l.sort((p, q) => p.along - q.along); const pairs = [];
      for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length && l[j].along - l[i].along < 20; j++) {
        const p = l[i], q = l[j]; if (p.fixed && q.fixed || Math.abs(p.lat - q.lat) > 3) continue;
        const gap = q.along - p.along, closing = Math.max(0, p.v - q.v), k = 1 - Math.max(0, gap - (p.wide || q.wide ? 4 : 1)) / (closing * .7 + .4); if (k <= 0) continue;
        const d = p.want - q.want, sg = Math.abs(d) > .01 ? Math.sign(d) : p.id < q.id ? 1 : -1; pairs.push([p, q, sg, (p.wide || q.wide ? 1.55 : ROOM) * k * k * (3 - 2 * k)]);
      }
      for (let n = 0; n < 5 && pairs.length; n++) for (const [p, q, sg, room] of pairs) {
        let miss = room - sg * (p.lat + p.goal - q.lat - q.goal); if (miss <= .01) continue;
        const a = p.fixed ? 0 : q.fixed ? miss : miss / 2, go = (b, s) => { if (!b.fixed && s > 0 && free(b, b.lat + b.goal + (b === p ? sg : -sg) * s)) { b.goal += (b === p ? sg : -sg) * s; miss -= s } };
        go(p, a); go(q, miss); if (miss > .01) go(p, miss);   // no room on one side: the other one takes the rest
      }
    }
    for (const b of bodies) if (b.mem) { const m = b.mem, was = m.dodge || 0, s = SIDESTEP * dt; m.dodge = was + Math.max(-s, Math.min(s, b.goal - was)); m.turn = dt > 0 ? (m.dodge - was) / dt : 0; if (m.dodge && !b.fixed && paths.hit(b.x + b.rx * b.dir * m.dodge, b.z + b.rz * b.dir * m.dodge, .22)) m.dodge = was * .8 }
  }
  // last word, for corners where streets meet: nobody ends up inside somebody else
  const cells = new Map();
  function apart(list) {
    cells.clear(); const put = (p, i) => { const k = Math.floor(p.x / 2) * 100003 + Math.floor(p.z / 2); const c = cells.get(k); if (c) c.push(i); else cells.set(k, [i]) }; list.forEach(put);
    const move = (p, x, z) => { if (p.fixed || paths.hit(x, z, .22)) return false; p.x = x; p.z = z; return true };
    for (let n = 0; n < 5; n++) list.forEach((p, i) => {
      const cx = Math.floor(p.x / 2), cz = Math.floor(p.z / 2);
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const j of cells.get((cx + a) * 100003 + cz + b) || []) {
        if (j <= i) continue; const q = list[j]; let dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz); if (d >= TOUCH) continue;
        if (d < .01) { dx = Math.cos(i); dz = Math.sin(i); d = 1; } const m = TOUCH - Math.hypot(p.x - q.x, p.z - q.z), ux = dx / d, uz = dz / d, h = p.fixed || q.fixed ? m : m / 2;
        const A = move(p, p.x + ux * h, p.z + uz * h), B = move(q, q.x - ux * (A ? h : m), q.z - uz * (A ? h : m)); if (A && !B) move(p, p.x + ux * (m - h), p.z + uz * (m - h)); if (!A && !B) move(q, q.x + uz * m, q.z - ux * m) || move(p, p.x + uz * m, p.z - ux * m);   // both against something: slip sideways
      }
    });
  }
  return { giveWay, apart };
}
