// Ghost Tracker - laptop OS ("GHOST_OS") drawn to a canvas that becomes the 3D screen texture.
import { W, H, nodes, edges, blocks, DISTRICTS, TOOLS, TIME_LIMIT, CAM, camBasis, nearestNode, district } from './sim.js';

export const SW = 1600, SH = 1000;
export const UI = { cyan: '#00f0ff', mag: '#ff2bd6', red: '#ff3355', amber: '#ffb347', green: '#39ff88', blue: '#4da6ff', dim: '#6f8da0', txt: '#d6f4ff', bg: '#050a11', panel: '#08111b', line: 'rgba(0,240,255,.28)' };
const MONO = "'Share Tech Mono', monospace", SANS = "'Rajdhani', sans-serif";
const MX = 12, MY = 56;                      // map origin on screen
const FX = 1024, FY = 56, TW = 277, TH = 200, GAP = 10;   // feed grid

let staticMap = null;
function buildStaticMap() {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#071420'); bg.addColorStop(1, '#050c14'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(0,240,255,.05)'; g.lineWidth = 1;
  for (let x = 0; x < W; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke() }
  for (let y = 0; y < H; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke() }
  blocks.forEach(b => { g.fillStyle = `rgba(60,110,140,${b.shade})`; g.beginPath(); b.pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill() });
  const rv = x => 310 + 16 * Math.sin(x / 110) + 8 * Math.sin(x / 47);
  g.beginPath(); g.moveTo(0, rv(0) - 24); for (let x = 0; x <= W; x += 10) g.lineTo(x, rv(x) - 24); for (let x = W; x >= 0; x -= 10) g.lineTo(x, rv(x) + 24); g.closePath();
  g.fillStyle = 'rgba(10,50,90,.8)'; g.fill(); g.strokeStyle = 'rgba(60,160,255,.35)'; g.lineWidth = 1.5; g.stroke();
  g.fillStyle = 'rgba(120,190,255,.3)'; g.font = '600 13px ' + SANS; g.textAlign = 'center';
  for (let x = 120; x < W; x += 260) g.fillText('H A N   R I V E R', x, rv(x) + 4);
  const line = (e, w, col, dash) => { const A = nodes[e.a], B = nodes[e.b]; g.lineWidth = w; g.strokeStyle = col; g.setLineDash(dash || []); g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke(); g.setLineDash([]) };
  edges.forEach(e => { if (e.type === 'alley') line(e, 1, 'rgba(120,175,195,.45)') });
  edges.forEach(e => { if (e.type === 'road') line(e, 2.4, 'rgba(185,225,240,.65)') });
  edges.forEach(e => { if (e.type === 'hwy') { line(e, 5, 'rgba(255,179,71,.6)'); line(e, 1, 'rgba(40,20,0,.8)', [6, 6]) } });
  edges.forEach(e => { if (e.type === 'subway') line(e, 1.6, 'rgba(255,43,214,.45)', [7, 5]); if (e.type === 'tunnel') line(e, 1.6, 'rgba(182,255,77,.4)', [2, 5]) });
  g.textAlign = 'center'; g.fillStyle = 'rgba(180,220,240,.1)'; g.font = '700 40px ' + SANS;
  DISTRICTS.forEach(d => g.fillText(d[0].split('').join(' '), d[1], d[2]));
  nodes.forEach(n => {
    g.fillStyle = 'rgba(200,235,250,.7)'; g.beginPath(); g.arc(n.x, n.y, 1.8, 0, 7); g.fill();
    if (n.cam) {
      g.strokeStyle = 'rgba(0,240,255,.85)'; g.lineWidth = 1.2; g.beginPath(); g.arc(n.x, n.y, 4.5, 0, 7); g.stroke();
      g.beginPath(); g.moveTo(n.x, n.y); g.lineTo(n.x + Math.cos(n.heading) * 11, n.y + Math.sin(n.heading) * 11); g.stroke();
    }
    if (n.st) { g.strokeStyle = UI.mag; g.lineWidth = 2; g.beginPath(); g.arc(n.x, n.y, 8.5, 0, 7); g.stroke(); g.fillStyle = UI.mag; g.font = '700 11px ' + SANS; g.textAlign = 'center'; g.fillText('M', n.x, n.y + 4) }
    if (n.mall) { g.strokeStyle = UI.amber; g.lineWidth = 1.5; g.strokeRect(n.x - 12, n.y - 12, 24, 24) }
    if (n.tun) { g.strokeStyle = '#b6ff4d'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(n.x, n.y - 9); g.lineTo(n.x + 9, n.y); g.lineTo(n.x, n.y + 9); g.lineTo(n.x - 9, n.y); g.closePath(); g.stroke() }
    if (n.sc) { g.fillStyle = 'rgba(57,255,136,.9)'; g.fillRect(n.x - 15, n.y + 4, 10, 10); g.fillStyle = '#04120a'; g.font = '700 10px ' + SANS; g.textAlign = 'center'; g.fillText('S', n.x - 10, n.y + 13) }
    if (n.ex) { g.strokeStyle = UI.green; g.lineWidth = 2; g.strokeRect(n.x - 10, n.y - 10, 20, 20); g.fillStyle = UI.green; g.font = '700 10px ' + SANS; g.textAlign = 'center'; g.fillText('EXIT', n.x, n.y + 3) }
    if (n.name) { g.fillStyle = 'rgba(214,244,255,.85)'; g.font = '600 12px ' + SANS; g.textAlign = 'center'; g.fillText(n.name.toUpperCase(), n.x, n.y + (n.ex ? (n.r === 0 ? 24 : -15) : -14)) }
  });
  staticMap = c;
}
export function resetStatic() { staticMap = null }

const fmt = s => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0') };
function rrect(g, x, y, w, h, fill, stroke) { g.fillStyle = fill; g.fillRect(x, y, w, h); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1.5; g.strokeRect(x + .5, y + .5, w - 1, h - 1) } }

/* ---------------- CCTV feed renderer ---------------- */
function drawFeed(g, G, f, x0, y0, w, h) {
  const cam = nodes[f.node], B = camBasis(cam), F = w * .62, CH = 20, HZ = h * .16;
  const loc = (x, y) => { const dx = x - B.x, dy = y - B.y; return [dx * B.f[0] + dy * B.f[1], dx * B.r[0] + dy * B.r[1]] };
  const pr = (d, l, z) => [x0 + w / 2 + F * l / d, y0 + HZ + F * (CH - z) / d];
  g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  const sky = g.createLinearGradient(0, y0, 0, y0 + h); sky.addColorStop(0, '#0c1a24'); sky.addColorStop(.17, '#10222c'); sky.addColorStop(.18, '#141c1f'); sky.addColorStop(1, '#1d2526');
  g.fillStyle = sky; g.fillRect(x0, y0, w, h);
  // roads (ground)
  for (const e of edges) {
    if (e.type === 'subway' || e.type === 'tunnel') continue;
    const A = nodes[e.a], Bn = nodes[e.b];
    if (Math.min(Math.hypot(A.x - cam.x, A.y - cam.y), Math.hypot(Bn.x - cam.x, Bn.y - cam.y)) > CAM.far + 120) continue;
    const wd = e.type === 'alley' ? 5 : e.type === 'road' ? 10 : 15, nx = -(Bn.y - A.y) / e.len * wd / 2, ny = (Bn.x - A.x) / e.len * wd / 2;
    g.fillStyle = e.type === 'alley' ? '#2a3236' : e.type === 'road' ? '#323c42' : '#3d3a33';
    const S = 12;
    for (let i = 0; i < S; i++) {
      const t0 = i / S, t1 = (i + 1) / S, ax = A.x + (Bn.x - A.x) * t0, ay = A.y + (Bn.y - A.y) * t0, bx = A.x + (Bn.x - A.x) * t1, by = A.y + (Bn.y - A.y) * t1;
      const q = [loc(ax + nx, ay + ny), loc(bx + nx, by + ny), loc(bx - nx, by - ny), loc(ax - nx, ay - ny)];
      if (q.some(p => p[0] < CAM.near) || q.every(p => p[0] > CAM.far + 60)) continue;
      g.beginPath(); q.forEach((p, k) => { const s = pr(p[0], p[1], 0); k ? g.lineTo(s[0], s[1]) : g.moveTo(s[0], s[1]) }); g.closePath(); g.fill();
    }
  }
  // depth-sorted buildings + figures
  const items = [];
  for (const b of blocks) {
    const L = b.pts.map(p => loc(p[0], p[1]));
    if (L.some(p => p[0] < CAM.near + 2)) continue;
    const cd = L.reduce((s, p) => s + p[0], 0) / 4; if (cd > CAM.far + 80) continue;
    if (L.every(p => Math.abs(p[1]) > p[0] * 1.1)) continue;
    items.push({ d: cd, kind: 'b', L, b });
  }
  const fig = (x, y, kind, col, extra) => { const [d, l] = loc(x, y); if (d < 24 || d > CAM.far + 40 || Math.abs(l) > d * 1.05) return; items.push({ d, l, kind, col, extra }) };
  for (const n of G.npcs) fig(n.x, n.y, n.car ? 'car' : 'ped', n.col, { npc: n });
  for (const p of G.police) fig(p.mv.x, p.mv.y, 'cop', UI.blue, {});
  const seen = G.feedVisible(f);
  if (seen) {
    const v = G.v.mv, P = G.P, dis = G.disguised();
    fig(v.x, v.y, P.mode === 'car' ? 'car' : 'ped', dis ? '#857a8c' : P.color, { villain: true, mounted: G.v.mounted, scan: G.v.scan > G.now });
  }
  items.sort((a, b) => b.d - a.d);
  f.hits = [];
  for (const it of items) {
    if (it.kind === 'b') {
      const { L, b } = it, base = L.map(p => pr(p[0], p[1], 0)), top = L.map(p => pr(p[0], p[1], b.h));
      const faces = [0, 1, 2, 3].map(i => ({ i, d: (L[i][0] + L[(i + 1) % 4][0]) / 2 })).sort((a, c) => c.d - a.d);
      for (const { i } of faces) {
        const j = (i + 1) % 4, sh = 30 + (i % 2) * 12 + b.shade * 60;
        g.fillStyle = `rgb(${sh * .7 | 0},${sh * .85 | 0},${sh | 0})`;
        g.beginPath(); g.moveTo(base[i][0], base[i][1]); g.lineTo(base[j][0], base[j][1]); g.lineTo(top[j][0], top[j][1]); g.lineTo(top[i][0], top[i][1]); g.closePath(); g.fill();
        if (b.lit > .35) { // a couple of lit windows
          g.fillStyle = b.lit > .75 ? 'rgba(255,179,71,.75)' : 'rgba(0,240,255,.5)';
          for (let k = 1; k <= 2; k++) { const t = k / 3, mx = base[i][0] + (base[j][0] - base[i][0]) * t, my1 = base[i][1] + (base[j][1] - base[i][1]) * t, my2 = top[i][1] + (top[j][1] - top[i][1]) * t; const sz = Math.max(1, (my1 - my2) * .12); g.fillRect(mx - sz / 2, my2 + (my1 - my2) * .3, sz, sz * 1.4) }
        }
      }
      g.fillStyle = `rgb(${50 + b.shade * 80 | 0},${60 + b.shade * 90 | 0},${70 + b.shade * 100 | 0})`;
      g.beginPath(); top.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
      continue;
    }
    const s = F / it.d, [sx, sy] = pr(it.d, it.l, 0);
    let rect;
    if (it.kind === 'ped') {
      const hh = 10 * s, ww = hh * .36;
      if (it.extra.mounted) { g.strokeStyle = UI.green; g.lineWidth = Math.max(1, s * .5); g.beginPath(); g.moveTo(sx - ww, sy); g.lineTo(sx + ww, sy); g.lineTo(sx + ww * .8, sy - hh * .6); g.stroke() }
      g.fillStyle = '#1c2126'; g.fillRect(sx - ww * .4, sy - hh * .42, ww * .8, hh * .42);          // legs
      g.fillStyle = it.col; g.fillRect(sx - ww / 2, sy - hh * .82, ww, hh * .44);                 // jacket
      g.fillStyle = '#c9a98c'; g.beginPath(); g.arc(sx, sy - hh * .9, ww * .38, 0, 7); g.fill();    // head
      rect = [sx - ww / 2 - 2, sy - hh - 2, ww + 4, hh + 4];
    } else {
      const cw = 13 * s, ch = 6.5 * s;
      g.fillStyle = it.kind === 'cop' ? '#e8eef4' : it.col; g.fillRect(sx - cw / 2, sy - ch, cw, ch * .62);
      g.fillStyle = 'rgba(20,30,40,.9)'; g.fillRect(sx - cw * .3, sy - ch * 1.25, cw * .6, ch * .35);
      g.fillStyle = it.kind === 'cop' ? '#e8eef4' : it.col; g.fillRect(sx - cw * .34, sy - ch * 1.32, cw * .68, ch * .1);
      if (it.kind === 'cop') { g.fillStyle = (G.now * 4 | 0) % 2 ? UI.red : UI.blue; g.fillRect(sx - cw * .15, sy - ch * 1.5, cw * .3, ch * .2) }
      g.fillStyle = 'rgba(255,240,200,.85)'; g.fillRect(sx - cw / 2, sy - ch * .62, cw * .08, ch * .14); g.fillRect(sx + cw * .42, sy - ch * .62, cw * .08, ch * .14);
      rect = [sx - cw / 2 - 2, sy - ch * 1.4 - 2, cw + 4, ch * 1.4 + 4];
    }
    if (it.extra.villain && it.extra.scan) { g.strokeStyle = UI.mag; g.lineWidth = 2; g.strokeRect(rect[0] - 3, rect[1] - 3, rect[2] + 6, rect[3] + 6); g.fillStyle = UI.mag; g.font = '700 12px ' + MONO; g.textAlign = 'left'; g.fillText('MATCH 97%', rect[0], rect[1] - 7) }
    if (it.kind !== 'cop') f.hits.push({ rect, kind: it.extra.villain ? 'v' : 'npc', d: it.d });
  }
  // CCTV look: tint, scanlines, noise, text
  g.fillStyle = 'rgba(0,255,190,.07)'; g.fillRect(x0, y0, w, h);
  g.fillStyle = 'rgba(0,0,0,.22)'; for (let yy = y0; yy < y0 + h; yy += 3) g.fillRect(x0, yy, w, 1);
  const age = G.now - f.start;
  if (age < .45) { for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * .5})`; g.fillRect(x0 + Math.random() * w, y0 + Math.random() * h, 2, 2) } }
  const by = y0 + ((G.now * 40) % h); g.fillStyle = 'rgba(255,255,255,.04)'; g.fillRect(x0, by, w, 6);
  const vg = g.createRadialGradient(x0 + w / 2, y0 + h / 2, h * .3, x0 + w / 2, y0 + h / 2, w * .7); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); g.fillStyle = vg; g.fillRect(x0, y0, w, h);
  g.font = '700 13px ' + MONO; g.textAlign = 'left'; g.fillStyle = '#e6fff8'; g.fillText(cam.camId + '  ' + (cam.name || district(cam.x, cam.y)).toUpperCase(), x0 + 8, y0 + 17);
  g.fillStyle = (G.now * 2 | 0) % 2 ? UI.red : 'rgba(255,51,85,.3)'; g.beginPath(); g.arc(x0 + w - 44, y0 + 12, 4, 0, 7); g.fill();
  g.fillStyle = '#e6fff8'; g.textAlign = 'right'; g.fillText('REC', x0 + w - 8, y0 + 17);
  g.textAlign = 'left'; g.font = '12px ' + MONO; g.fillStyle = 'rgba(230,255,248,.8)'; g.fillText('23:4' + (Math.floor(G.now / 60) % 10) + ':' + String(Math.floor(G.now) % 60).padStart(2, '0') + '  ' + Math.ceil(f.until - G.now) + 's LEFT', x0 + 8, y0 + h - 8);
  const life = Math.max(0, (f.until - G.now) / 15); g.fillStyle = UI.cyan; g.fillRect(x0, y0 + h - 3, w * Math.min(1, life), 3);
  g.restore();
  g.strokeStyle = f.flash && G.now - f.flash.t < .6 ? (f.flash.ok ? UI.green : UI.red) : UI.line; g.lineWidth = 2; g.strokeRect(x0 + 1, y0 + 1, w - 2, h - 2);
}

/* ---------------- laptop ---------------- */
export function createLaptop(onAction) {
  const cv = document.createElement('canvas'); cv.width = SW; cv.height = SH;
  const g = cv.getContext('2d');
  const st = { px: -1, py: -1, buttons: [], hoverNode: null };

  function buttonsFor(G) {
    const C = G.P.counter, list = TOOLS.map((t, i) => ({ key: t.key, label: t.name, sub: 'cost ' + t.cost + ' / ' + t.desc, hot: String(i + 1), cost: t.cost }));
    list.push({ key: 'counter', label: C.name + '  x' + G.charges, sub: 'cost ' + C.cost + ' / ' + C.desc, hot: '4', cost: C.cost, counter: true });
    list.push({ key: 'radio', label: G.radioArmed ? 'RADIO: ARMED' : 'RADIO DISPATCH', sub: 'send nearest patrol to a node', hot: 'R', cost: 0 });
    const bw = (SW - 24 - GAP * (list.length - 1)) / list.length;
    list.forEach((b, i) => { b.x = 12 + i * (bw + GAP); b.y = 690; b.w = bw; b.h = 82 });
    return list;
  }

  function draw(G, sel) {
    if (!staticMap) buildStaticMap();
    g.fillStyle = UI.bg; g.fillRect(0, 0, SW, SH);
    // top bar
    g.fillStyle = '#060d16'; g.fillRect(0, 0, SW, 46); g.fillStyle = UI.line; g.fillRect(0, 46, SW, 1);
    g.font = '700 26px ' + SANS; g.textAlign = 'left'; g.fillStyle = UI.cyan; g.fillText('GHOST', 16, 32); let bx = 16 + g.measureText('GHOST').width; g.fillStyle = UI.mag; g.fillText('_', bx, 32); bx += g.measureText('_').width; g.fillStyle = UI.cyan; g.fillText('OS', bx, 32);
    g.font = '15px ' + MONO; g.fillStyle = UI.dim; g.fillText('SEOUL CITY GRID  //  OPERATOR LINK SECURE  //  CASE: ' + (G ? G.P.name.toUpperCase() : '---'), 160, 30);
    if (!G) { g.fillStyle = UI.dim; g.font = '24px ' + MONO; g.textAlign = 'center'; g.fillText('AWAITING OPERATION...', SW / 2, SH / 2); return cv }
    const left = TIME_LIMIT - G.now;
    g.textAlign = 'right'; g.font = '700 30px ' + MONO; g.fillStyle = left < 25 && (G.now * 2 | 0) % 2 ? UI.red : UI.amber; g.fillText(fmt(left), SW - 16, 34);

    /* ---- map ---- */
    g.save(); g.translate(MX, MY); g.drawImage(staticMap, 0, 0);
    g.beginPath(); g.rect(0, 0, W, H); g.clip();
    for (const z of G.zones) {
      const col = z.kind === 'traffic' ? '255,179,71' : '57,255,136', life = z.until - G.now;
      g.fillStyle = `rgba(${col},.12)`; g.strokeStyle = `rgba(${col},.85)`; g.setLineDash([6, 5]); g.lineDashOffset = -G.now * 14; g.lineWidth = 1.5;
      g.beginPath(); g.arc(z.x, z.y, z.r, 0, 7); g.fill(); g.stroke(); g.setLineDash([]);
      g.fillStyle = `rgba(${col},1)`; g.font = '600 12px ' + MONO; g.textAlign = 'center'; g.fillText((z.kind === 'traffic' ? 'LIGHTS RED ' : 'DRONE NET ') + Math.ceil(life) + 's', z.x, z.y - z.r - 4);
    }
    for (const f of G.feeds) {   // camera wedges = what each live feed can see
      const n = nodes[f.node], B = camBasis(n), a = Math.atan(CAM.spread), h0 = n.heading;
      g.fillStyle = 'rgba(0,240,255,.13)'; g.strokeStyle = 'rgba(0,240,255,.8)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(B.x, B.y); g.arc(B.x, B.y, CAM.far / Math.cos(a) * .92, h0 - a, h0 + a); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = UI.cyan; g.font = '700 12px ' + MONO; g.textAlign = 'center'; g.fillText(n.camId, n.x, n.y + 22);
    }
    for (const t of G.tips) {
      const a = 1 - (G.now - t.t) / 25; g.strokeStyle = `rgba(255,179,71,${a})`; g.setLineDash([3, 6]); g.lineWidth = 1.5; g.beginPath(); g.arc(t.x, t.y, t.r, 0, 7); g.stroke(); g.setLineDash([]);
      g.fillStyle = `rgba(255,179,71,${a})`; g.font = '600 12px ' + MONO; g.textAlign = 'center'; g.fillText('CITIZEN TIP ' + Math.floor(G.now - t.t) + 's', t.x, t.y - t.r - 4);
    }
    for (const k in G.locks) if (G.locks[k] > G.now) { const n = nodes[k]; g.strokeStyle = UI.red; g.lineWidth = 3; g.beginPath(); g.arc(n.x, n.y, 13, 0, 7); g.moveTo(n.x - 9, n.y - 9); g.lineTo(n.x + 9, n.y + 9); g.moveTo(n.x + 9, n.y - 9); g.lineTo(n.x - 9, n.y + 9); g.stroke(); g.fillStyle = UI.red; g.font = '600 12px ' + MONO; g.textAlign = 'center'; g.fillText('CLOSED ' + Math.ceil(G.locks[k] - G.now) + 's', n.x, n.y + 27) }
    for (const s of G.spikes) { const n = nodes[s.node]; g.fillStyle = UI.red; g.beginPath(); g.moveTo(n.x - 10, n.y + 6); g.lineTo(n.x - 5, n.y - 6); g.lineTo(n.x, n.y + 6); g.lineTo(n.x + 5, n.y - 6); g.lineTo(n.x + 10, n.y + 6); g.fill() }
    if (G.lastKnown) {
      const lk = G.lastKnown, age = G.now - lk.t, rad = Math.min(260, 10 + age * 14);
      g.strokeStyle = 'rgba(255,51,85,.55)'; g.setLineDash([5, 6]); g.lineWidth = 1.3; g.beginPath(); g.arc(lk.x, lk.y, rad, 0, 7); g.stroke(); g.setLineDash([]);
      g.strokeStyle = UI.red; g.lineWidth = 2; g.beginPath(); g.moveTo(lk.x - 7, lk.y - 7); g.lineTo(lk.x + 7, lk.y + 7); g.moveTo(lk.x + 7, lk.y - 7); g.lineTo(lk.x - 7, lk.y + 7); g.stroke();
      g.fillStyle = '#ff8b9c'; g.font = '600 12px ' + MONO; g.textAlign = 'center';
      g.fillText('LAST FIX (' + { tag: 'TAG', police: 'PATROL', scan: 'SCAN', spike: 'SPIKE' }[lk.src] + ') ' + Math.floor(age) + 's', lk.x, lk.y - 12);
    }
    for (const p of G.police) {
      if (p.order != null) { const n = nodes[p.order]; g.strokeStyle = 'rgba(77,166,255,.7)'; g.setLineDash([4, 4]); g.lineWidth = 1.2; g.beginPath(); g.moveTo(p.mv.x, p.mv.y); g.lineTo(n.x, n.y); g.stroke(); g.setLineDash([]); g.strokeRect(n.x - 7, n.y - 7, 14, 14) }
      g.save(); g.translate(p.mv.x, p.mv.y); g.shadowColor = UI.blue; g.shadowBlur = 10; g.fillStyle = UI.blue; g.beginPath(); g.moveTo(0, -9); g.lineTo(8, 7); g.lineTo(-8, 7); g.closePath(); g.fill(); g.restore();
      g.fillStyle = '#cfe6ff'; g.font = '700 13px ' + SANS; g.textAlign = 'center'; g.fillText('P' + p.id, p.mv.x, p.mv.y + 21);
    }
    const mode = G.radioArmed ? 'dispatch' : sel;
    if (st.hoverNode && mode) {
      const n = st.hoverNode; let ok = true;
      if (mode === 'lock') ok = n.st; if (mode === 'cctv') ok = n.cam; if (mode === 'counter' && G.P.counter.key === 'spike') ok = n.road;
      g.strokeStyle = ok ? (mode === 'dispatch' ? UI.blue : UI.mag) : '#555'; g.lineWidth = 2.5; g.beginPath(); g.arc(n.x, n.y, 17, 0, 7); g.stroke();
      const r = mode === 'traffic' ? 95 : (mode === 'counter' && G.P.counter.key === 'net') ? 120 : 0;
      if (r) { g.setLineDash([3, 4]); g.lineWidth = 1; g.beginPath(); g.arc(n.x, n.y, r, 0, 7); g.stroke(); g.setLineDash([]) }
      if (mode === 'cctv' && ok) { const B = camBasis(n), a = Math.atan(CAM.spread); g.fillStyle = 'rgba(255,43,214,.12)'; g.beginPath(); g.moveTo(B.x, B.y); g.arc(B.x, B.y, CAM.far * 1.15, n.heading - a, n.heading + a); g.closePath(); g.fill() }
    }
    g.restore();
    g.strokeStyle = UI.line; g.lineWidth = 1.5; g.strokeRect(MX - .5, MY - .5, W + 1, H + 1);
    g.font = '700 14px ' + MONO; g.textAlign = 'left'; g.fillStyle = UI.cyan; g.fillText('CITY GRID', MX + 8, MY + 18);
    if (mode) { g.fillStyle = mode === 'dispatch' ? UI.blue : UI.mag; g.textAlign = 'right'; g.fillText(mode === 'dispatch' ? 'RADIO ARMED: CLICK A NODE TO SEND THE NEAREST PATROL' : 'TOOL ARMED: CLICK A NODE  (ESC / RIGHT-CLICK CANCEL)', MX + W - 8, MY + 18) }

    /* ---- feeds ---- */
    g.font = '700 14px ' + MONO; g.textAlign = 'left'; g.fillStyle = UI.cyan; g.fillText('CCTV FEEDS  ' + G.feeds.length + '/4', FX, FY - 6 + 0);
    for (let i = 0; i < 4; i++) {
      const x = FX + (i % 2) * (TW + GAP), y = FY + 8 + Math.floor(i / 2) * (TH + GAP), f = G.feeds[i];
      if (f) { f.box = [x, y, TW, TH]; drawFeed(g, G, f, x, y, TW, TH) }
      else { rrect(g, x, y, TW, TH, '#060b10', UI.line); g.fillStyle = 'rgba(255,255,255,.05)'; for (let k = 0; k < 60; k++) g.fillRect(x + Math.random() * TW, y + Math.random() * TH, 2, 2); g.fillStyle = UI.dim; g.font = '14px ' + MONO; g.textAlign = 'center'; g.fillText('NO SIGNAL', x + TW / 2, y + TH / 2 - 4); g.font = '12px ' + MONO; g.fillText('CCTV HACK a camera node', x + TW / 2, y + TH / 2 + 16) }
    }
    /* ---- radio log ---- */
    const LY = FY + 8 + 2 * (TH + GAP);
    rrect(g, FX, LY, 2 * TW + GAP, 676 - LY, UI.panel, UI.line);
    g.fillStyle = UI.dim; g.font = '700 13px ' + MONO; g.textAlign = 'left'; g.fillText('RADIO / INTEL LOG', FX + 10, LY + 18);
    g.font = '13px ' + MONO; let yy = LY + 38;
    for (const l of G.log) {
      const col = { w: UI.amber, b: UI.red, g: UI.green, c: UI.cyan }[l.cls] || '#b9d6e4';
      const words = ('[' + fmt(l.t) + '] ' + l.who + ': ' + l.msg).split(' '); let line = '';
      const lines = []; for (const wd of words) { if (g.measureText(line + wd).width > 2 * TW - 14) { lines.push(line); line = '' } line += wd + ' ' } lines.push(line);
      g.fillStyle = col; for (const ln of lines) { if (yy > 668) break; g.fillText(ln, FX + 10, yy); yy += 16 }
      if (yy > 668) break; yy += 3;
    }
    /* ---- tool buttons ---- */
    st.buttons = buttonsFor(G);
    for (const b of st.buttons) {
      const active = b.key === 'radio' ? G.radioArmed : sel === b.key, off = G.energy < b.cost || (b.counter && G.charges <= 0);
      const hov = st.px >= b.x && st.px <= b.x + b.w && st.py >= b.y && st.py <= b.y + b.h;
      const accent = b.key === 'radio' ? UI.blue : UI.mag;
      rrect(g, b.x, b.y, b.w, b.h, active ? (b.key === 'radio' ? 'rgba(77,166,255,.2)' : 'rgba(255,43,214,.16)') : hov ? 'rgba(0,240,255,.12)' : 'rgba(0,240,255,.04)', active ? accent : UI.line);
      g.globalAlpha = off ? .4 : 1;
      g.fillStyle = active ? accent : UI.cyan; g.font = '700 22px ' + SANS; g.textAlign = 'left'; g.fillText(b.label, b.x + 14, b.y + 34);
      g.fillStyle = UI.dim; g.font = '13px ' + MONO; let sub = b.sub; while (g.measureText(sub).width > b.w - 24 && sub.length > 4) sub = sub.slice(0, -2); if (sub !== b.sub) sub = sub.slice(0, -1) + '…'; g.fillText(sub, b.x + 14, b.y + 60);
      g.textAlign = 'right'; g.fillText('[' + b.hot + ']', b.x + b.w - 10, b.y + 22); g.globalAlpha = 1;
    }
    /* ---- status strip ---- */
    rrect(g, 12, 786, SW - 24, 200, UI.panel, UI.line);
    g.textAlign = 'left'; g.fillStyle = UI.dim; g.font = '700 14px ' + MONO; g.fillText('BANDWIDTH', 32, 818);
    g.strokeStyle = UI.line; g.strokeRect(32, 828, 420, 22);
    const eg = g.createLinearGradient(32, 0, 452, 0); eg.addColorStop(0, UI.cyan); eg.addColorStop(1, UI.green); g.fillStyle = eg; g.fillRect(34, 830, 416 * G.energy / 100, 18);
    g.fillStyle = UI.cyan; g.font = '700 18px ' + MONO; g.fillText(Math.floor(G.energy) + ' / 100', 32, 876);
    g.fillStyle = UI.dim; g.font = '14px ' + MONO; g.fillText('COFFEE  ' + '■ '.repeat(G.coffee) + '□ '.repeat(3 - G.coffee) + '  (+35 per sip, C)', 32, 906);
    g.fillText('Tag the suspect by clicking him on a feed.', 32, 940); g.fillText('Wrong tag costs 8 bandwidth.', 32, 962);
    const lk = G.lastKnown, cold = lk ? G.now - lk.t : 999;
    g.fillStyle = UI.dim; g.font = '700 14px ' + MONO; g.fillText('TARGET STATUS', 520, 818);
    g.font = '700 34px ' + SANS; g.fillStyle = cold < 6 ? UI.red : UI.amber;
    g.fillText(cold < 6 ? 'FIX ACQUIRED' : 'NO FIX  ' + (lk ? Math.floor(cold) + 's' : ''), 520, 856);
    g.font = '15px ' + MONO; g.fillStyle = '#b9d6e4';
    g.fillText('Last fix: ' + (lk ? district(lk.x, lk.y) + ' via ' + { tag: 'your tag', police: 'patrol eyes', scan: 'scanner', spike: 'spike strip' }[lk.src] : 'none'), 520, 886);
    g.fillText('Patrols chase the last fix. Radio orders override.', 520, 910);
    g.fillText('Suspect profile is on the case file next to the laptop (F).', 520, 934);
    g.fillText('Escape gates: GIMPO / NAMYANGJU / INCHEON / HANAM', 520, 958);
    g.textAlign = 'right'; g.fillStyle = UI.dim; g.font = '700 14px ' + MONO; g.fillText('TIME TO LOSE HIM', SW - 32, 818);
    g.font = '700 74px ' + MONO; g.fillStyle = left < 25 ? UI.red : UI.amber; g.fillText(fmt(left), SW - 32, 890);
    g.font = '14px ' + MONO; g.fillStyle = UI.dim; g.fillText('ESC: lean back   P: pause', SW - 32, 940);
    if (G.paused) { g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, 0, SW, SH); g.fillStyle = UI.amber; g.font = '700 60px ' + SANS; g.textAlign = 'center'; g.fillText('P A U S E D', SW / 2, SH / 2) }
    return cv;
  }

  function pointer(px, py) {
    st.px = px; st.py = py;
    if (px >= MX && px <= MX + W && py >= MY && py <= MY + H) st.hoverNode = nearestNode(px - MX, py - MY, null, 40); else st.hoverNode = null;
  }
  function click(G, px, py) {
    if (!G || !G.running) return;
    for (const b of st.buttons) if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return onAction({ type: 'tool', key: b.key });
    if (px >= MX && px <= MX + W && py >= MY && py <= MY + H) { const n = nearestNode(px - MX, py - MY, null, 40); if (n) onAction({ type: 'node', node: n }); return }
    for (const f of G.feeds) {
      if (!f.box) continue; const [x, y, w, h] = f.box;
      if (px < x || px > x + w || py < y || py > y + h) continue;
      let hit = null; for (let i = f.hits.length - 1; i >= 0; i--) { const r = f.hits[i].rect; if (px >= r[0] - 3 && px <= r[0] + r[2] + 3 && py >= r[1] - 3 && py <= r[1] + r[3] + 3) { hit = f.hits[i]; break } }
      if (hit) { f.flash = { t: G.now, ok: hit.kind === 'v' }; onAction({ type: 'tag', feed: f, hit }) }
      return;
    }
  }
  return { canvas: cv, draw, pointer, click, get hoverNode() { return st.hoverNode } };
}
