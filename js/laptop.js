// Ghost Tracker - GHOST_OS: the laptop operating system drawn on a canvas that becomes the 3D screen.
// One app at a time (City Map, CCTV, Traffic, Metro, Ops, Intel), switched from the dock on the left.
// CCTV pictures are not drawn here: the canvas leaves those rectangles transparent and the
// screen shader fills them with live renders of the 3D city (see feedRects()).
import { W, H, nodes, edges, blocks, DISTRICTS, CAM, camBasis, nearestNode, district, place, riverY, FEED_TIME, TRACE } from './sim.js';

export const SW = 1600, SH = 1000;
// muted, flat palette: one cool accent, soft status colours, no glow
export const UI = { cyan: '#8fb3cc', mag: '#a99ac0', red: '#cf6f6f', amber: '#d2a96a', green: '#86bf98', blue: '#7f9fc8', dim: '#77838d', txt: '#d3d9de', bg: '#0d1013', panel: '#13171b', panel2: '#191e23', line: 'rgba(170,185,200,.16)' };
const MONO = "'Share Tech Mono', monospace", SANS = "'Rajdhani', sans-serif";
const AX = 112, AY = 62, AW = SW - AX - 14, AH = SH - AY - 14;
export const APPS = [
  { key: 'map', name: 'CITY MAP', hot: '1' }, { key: 'cctv', name: 'CCTV', hot: '2' }, { key: 'traffic', name: 'TRAFFIC', hot: '3' },
  { key: 'metro', name: 'METRO', hot: '4' }, { key: 'ops', name: 'OPS', hot: '5' }, { key: 'intel', name: 'INTEL', hot: '6' }
];
const fmt = s => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0') };
const SUBLINE_B = new Set([nodes.find(n => n.name === 'Sillim').id]);

/* ======================= map rendering ======================= */
const cache = new Map();
function staticMap(s, bare) {
  bare = bare || s < .6; const k = s.toFixed(3) + (bare ? 'b' : ''); if (cache.has(k)) return cache.get(k);
  const c = document.createElement('canvas'); c.width = Math.ceil(W * s); c.height = Math.ceil(H * s);
  const g = c.getContext('2d'); g.scale(s, s); drawStatic(g, s, bare); cache.set(k, c); return c;
}
export function resetStatic() { cache.clear() }
function drawStatic(g, s, bare) {
  const px = v => v / s;   // constant screen-pixel sizes
  g.fillStyle = '#14181d'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(143,179,204,.04)'; g.lineWidth = px(1);
  for (let x = 0; x <= W; x += 50) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke() }
  for (let y = 0; y <= H; y += 50) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke() }
  // river + riverside parks
  const top = x => riverY(x) - 24, bot = x => riverY(x) + 24;
  const band = (f1, f2, fill) => { g.beginPath(); g.moveTo(0, f1(0)); for (let x = 0; x <= W; x += 8) g.lineTo(x, f1(x)); for (let x = W; x >= 0; x -= 8) g.lineTo(x, f2(x)); g.closePath(); g.fillStyle = fill; g.fill() };
  band(x => top(x) - 16, x => top(x) - 1, '#18241d'); band(x => bot(x) + 1, x => bot(x) + 14, '#18241d');
  const wg = g.createLinearGradient(0, 280, 0, 340); wg.addColorStop(0, '#1d2a35'); wg.addColorStop(.5, '#1a2530'); wg.addColorStop(1, '#1d2a35');
  band(top, bot, wg);
  g.strokeStyle = 'rgba(120,160,190,.45)'; g.lineWidth = px(1.4);
  for (const f of [top, bot]) { g.beginPath(); for (let x = 0; x <= W; x += 8) x ? g.lineTo(x, f(x)) : g.moveTo(x, f(x)); g.stroke() }
  g.strokeStyle = 'rgba(140,170,195,.12)'; g.lineWidth = px(1);
  for (let k = -12; k <= 12; k += 8) { g.beginPath(); for (let x = 0; x <= W; x += 8) { const y = riverY(x) + k + Math.sin(x / 13 + k) * 1.2; x ? g.lineTo(x, y) : g.moveTo(x, y) } g.stroke() }
  // tree dots in parks
  g.fillStyle = 'rgba(134,191,152,.18)';
  for (let x = 6; x < W; x += 11) { g.beginPath(); g.arc(x, top(x) - 8 + Math.sin(x) * 4, px(2), 0, 7); g.fill(); g.beginPath(); g.arc(x + 5, bot(x) + 7 + Math.cos(x) * 3, px(2), 0, 7); g.fill() }
  // buildings with drop shadow
  for (const b of blocks) { g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); b.pts.forEach((p, i) => i ? g.lineTo(p[0] + 2.2, p[1] + 2.2) : g.moveTo(p[0] + 2.2, p[1] + 2.2)); g.closePath(); g.fill() }
  for (const b of blocks) {
    const l = 12 + b.h / 40 * 12; g.fillStyle = `hsl(210,9%,${l}%)`; g.beginPath(); b.pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(150,175,195,.16)'; g.lineWidth = px(1); g.stroke();
  }
  // roads: casing then fill
  const seg = (e, w, col) => { const A = nodes[e.a], B = nodes[e.b]; g.lineWidth = w; g.strokeStyle = col; g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke() };
  g.lineCap = 'round'; g.lineJoin = 'round';
  const S = edges.filter(e => e.type === 'alley' || e.type === 'road' || e.type === 'hwy');
  S.forEach(e => { if (e.type !== 'alley') seg(e, { road: 9, hwy: 12 }[e.type], 'rgba(0,0,0,.55)') });
  S.forEach(e => { if (e.type === 'alley') { seg(e, 4.2, '#040a10'); seg(e, 2.6, '#3a434b') } });
  S.forEach(e => { if (e.type === 'road') { seg(e, 7, '#0c1722'); seg(e, 5.4, '#5f6a74') } });
  S.forEach(e => { if (e.type === 'hwy') { seg(e, 10, '#16140f'); seg(e, 8, '#6f6450') } });
  g.setLineDash([px(6), px(6)]); S.forEach(e => { if (e.type === 'hwy') seg(e, px(1.2), 'rgba(30,26,20,.9)'); if (e.type === 'road') seg(e, px(.8), 'rgba(200,210,220,.35)') }); g.setLineDash([]);
  // subway + tunnels (underground, faint)
  g.setLineDash([px(7), px(5)]); edges.forEach(e => { if (e.type === 'subway') seg(e, px(1.6), 'rgba(169,154,192,.38)'); if (e.type === 'tunnel') seg(e, px(1.6), 'rgba(170,195,130,.35)') }); g.setLineDash([]);
  // district names
  g.textAlign = 'center'; g.fillStyle = 'rgba(200,210,220,.08)'; g.font = `700 ${px(34)}px ${SANS}`;
  if (!bare) DISTRICTS.forEach(d => g.fillText(d[0].split('').join(' '), d[1], d[2]));
  // static icons
  for (const n of nodes) {
    if (n.mall) { g.fillStyle = 'rgba(210,169,106,.18)'; g.strokeStyle = UI.amber; g.lineWidth = px(1.5); g.beginPath(); g.rect(n.x - px(11), n.y - px(11), px(22), px(22)); g.fill(); g.stroke() }
    if (n.tun) { g.strokeStyle = '#b6ff4d'; g.lineWidth = px(1.6); g.beginPath(); g.moveTo(n.x, n.y - px(9)); g.lineTo(n.x + px(9), n.y); g.lineTo(n.x, n.y + px(9)); g.lineTo(n.x - px(9), n.y); g.closePath(); g.stroke() }
    if (n.sc) { g.fillStyle = 'rgba(134,191,152,.9)'; g.fillRect(n.x - px(16), n.y + px(5), px(10), px(10)); g.fillStyle = '#04120a'; g.font = `700 ${px(10)}px ${SANS}`; g.textAlign = 'center'; g.fillText('S', n.x - px(11), n.y + px(14)) }
    if (n.ex) { g.fillStyle = 'rgba(134,191,152,.15)'; g.strokeStyle = UI.green; g.lineWidth = px(2); g.beginPath(); g.rect(n.x - px(11), n.y - px(11), px(22), px(22)); g.fill(); g.stroke(); g.fillStyle = UI.green; g.font = `700 ${px(9)}px ${SANS}`; g.fillText('EXIT', n.x, n.y + px(3)) }
    if (n.st) { g.fillStyle = '#14181d'; g.strokeStyle = UI.mag; g.lineWidth = px(2.2); g.beginPath(); g.arc(n.x, n.y, px(8.5), 0, 7); g.fill(); g.stroke(); g.fillStyle = UI.mag; g.font = `700 ${px(11)}px ${SANS}`; g.textAlign = 'center'; g.fillText('M', n.x, n.y + px(4)) }
  }
  if (!bare) for (const n of nodes) if (n.name) { const y = n.y + (n.ex ? (n.r === 0 ? px(25) : -px(16)) : -px(15)); g.font = `600 ${px(12)}px ${SANS}`; g.textAlign = 'center'; g.lineWidth = px(3.5); g.strokeStyle = 'rgba(4,10,16,.9)'; g.strokeText(n.name.toUpperCase(), n.x, y); g.fillStyle = '#d3d9de'; g.fillText(n.name.toUpperCase(), n.x, y) }
  // grid refs, compass, scale bar
  g.fillStyle = 'rgba(111,141,160,.7)'; g.font = `${px(11)}px ${MONO}`; g.textAlign = 'center';
  for (let i = 0; i < 10; i++) g.fillText('ABCDEFGHIJ'[i], 70 + i * 860 / 9, px(12));   // aligned with node columns
  g.textAlign = 'left'; for (let j = 0; j < 6; j++) g.fillText(String(j + 1), px(4), 64 + j * 100);
  const cx = W - px(28), cy = px(30); g.strokeStyle = 'rgba(211,217,222,.6)'; g.lineWidth = px(1.2); g.beginPath(); g.arc(cx, cy, px(14), 0, 7); g.stroke();
  g.fillStyle = UI.red; g.beginPath(); g.moveTo(cx, cy - px(12)); g.lineTo(cx + px(4), cy); g.lineTo(cx - px(4), cy); g.fill(); g.fillStyle = '#d3d9de'; g.font = `700 ${px(10)}px ${SANS}`; g.textAlign = 'center'; g.fillText('N', cx, cy - px(17));
  g.fillStyle = 'rgba(211,217,222,.7)'; g.fillRect(px(14), H - px(14), 100, px(2)); g.fillRect(px(14), H - px(18), px(1.5), px(6)); g.fillRect(px(14) + 100, H - px(18), px(1.5), px(6));
  g.font = `${px(10)}px ${MONO}`; g.textAlign = 'left'; g.fillText('100 m', px(14), H - px(20));
}
function camGlyph(g, n, s, col, big) {
  const k = (big ? 1.25 : 1) / s; g.save(); g.translate(n.x, n.y); g.rotate(n.heading);
  g.fillStyle = col; g.fillRect(-5 * k, -3.5 * k, 8 * k, 7 * k); g.beginPath(); g.moveTo(3 * k, 0); g.lineTo(8 * k, -4 * k); g.lineTo(8 * k, 4 * k); g.closePath(); g.fill(); g.restore();
}
// dynamic overlay, drawn in map units after translate/scale
function overlay(g, G, s, L) {
  const px = v => v / s, now = G.now;
  if (L.traffic) { g.fillStyle = 'rgba(143,179,204,.75)'; for (const n of G.npcs) if (n.car) { g.beginPath(); g.arc(n.x, n.y, px(1.8), 0, 7); g.fill() } }
  if (L.zones) for (const z of G.zones) {
    const col = z.kind === 'traffic' ? '255,179,71' : '57,255,136';
    g.fillStyle = `rgba(${col},.1)`; g.strokeStyle = `rgba(${col},.9)`; g.setLineDash([px(6), px(5)]); g.lineDashOffset = -now * 14; g.lineWidth = px(1.5);
    g.beginPath(); g.arc(z.x, z.y, z.r, 0, 7); g.fill(); g.stroke(); g.setLineDash([]);
    g.fillStyle = `rgb(${col})`; g.font = `600 ${px(12)}px ${MONO}`; g.textAlign = 'center'; g.fillText((z.kind === 'traffic' ? 'LIGHTS RED ' : 'DRONE NET ') + Math.ceil(z.until - now) + 's', z.x, z.y - z.r - px(5));
  }
  if (L.cams) for (const n of nodes) if (n.cam) camGlyph(g, n, s, L.camHi ? UI.cyan : 'rgba(143,179,204,.55)', L.camHi);
  if (L.feeds) for (const f of G.feeds) {
    const n = nodes[f.node], B = camBasis(n), a = Math.atan(CAM.spread);
    const gr = g.createRadialGradient(B.x, B.y, 0, B.x, B.y, CAM.far); gr.addColorStop(0, 'rgba(143,179,204,.28)'); gr.addColorStop(1, 'rgba(143,179,204,.02)');
    g.fillStyle = gr; g.strokeStyle = 'rgba(143,179,204,.7)'; g.lineWidth = px(1.2);
    g.beginPath(); g.moveTo(B.x, B.y); g.arc(B.x, B.y, CAM.far, n.heading - a, n.heading + a); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = UI.cyan; g.font = `700 ${px(12)}px ${MONO}`; g.textAlign = 'center'; g.fillText(n.camId, n.x, n.y + px(22));
  }
  if (L.tips) for (const t of G.tips) { const a = Math.max(0, 1 - (now - t.t) / (t.kind === 'tap' ? 40 : 25)); g.strokeStyle = `rgba(210,169,106,${a})`; g.setLineDash([px(3), px(6)]); g.lineWidth = px(1.5); g.beginPath(); g.arc(t.x, t.y, t.r, 0, 7); g.stroke(); g.setLineDash([]); g.fillStyle = `rgba(210,169,106,${a})`; g.font = `600 ${px(12)}px ${MONO}`; g.textAlign = 'center'; g.fillText(t.kind === 'tap' ? 'PHONE TAP · HEADING HERE?' : 'CITIZEN TIP', t.x, t.y - t.r - px(5)) }
  if (L.locks) for (const k in G.locks) if (G.locks[k] > now) { const n = nodes[k]; g.strokeStyle = UI.red; g.lineWidth = px(3); g.beginPath(); g.arc(n.x, n.y, px(13), 0, 7); g.moveTo(n.x - px(8), n.y - px(8)); g.lineTo(n.x + px(8), n.y + px(8)); g.moveTo(n.x + px(8), n.y - px(8)); g.lineTo(n.x - px(8), n.y + px(8)); g.stroke(); g.fillStyle = UI.red; g.font = `700 ${px(12)}px ${MONO}`; g.textAlign = 'center'; g.fillText('CLOSED ' + Math.ceil(G.locks[k] - now) + 's', n.x, n.y + px(28)) }
  if (L.spikes) for (const sp of G.spikes) { const n = nodes[sp.node]; g.fillStyle = UI.red; g.beginPath(); g.moveTo(n.x - px(10), n.y + px(6)); for (let i = 0; i < 4; i++) { g.lineTo(n.x - px(7.5) + i * px(5), n.y - px(6)); g.lineTo(n.x - px(5) + i * px(5), n.y + px(6)) } g.fill() }
  if (L.fix && G.lastKnown) {
    const lk = G.lastKnown, age = now - lk.t, rad = Math.min(260, 10 + age * 7);
    g.fillStyle = 'rgba(207,111,111,.06)'; g.strokeStyle = 'rgba(207,111,111,.6)'; g.setLineDash([px(5), px(6)]); g.lineWidth = px(1.3); g.beginPath(); g.arc(lk.x, lk.y, rad, 0, 7); g.fill(); g.stroke(); g.setLineDash([]);
    const pulse = 1 + .3 * Math.sin(now * 5); g.strokeStyle = UI.red; g.lineWidth = px(2); g.beginPath(); g.arc(lk.x, lk.y, px(8) * pulse, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(lk.x - px(5), lk.y); g.lineTo(lk.x + px(5), lk.y); g.moveTo(lk.x, lk.y - px(5)); g.lineTo(lk.x, lk.y + px(5)); g.stroke();
    g.fillStyle = '#ff8b9c'; g.font = `600 ${px(12)}px ${MONO}`; g.textAlign = 'center'; g.fillText('LAST FIX ' + Math.floor(age) + 's', lk.x, lk.y - px(14));
  }
  if (L.police && G.chase) { const p = G.chase.p, k = (now * 2) % 1; g.strokeStyle = `rgba(207,111,111,${1 - k})`; g.lineWidth = px(2); g.beginPath(); g.arc(p.mv.x, p.mv.y, px(12 + k * 26), 0, 7); g.stroke() }
  if (L.police) for (const p of G.police) {
    if (p.order != null) { const n = nodes[p.order]; g.strokeStyle = 'rgba(127,159,200,.75)'; g.setLineDash([px(4), px(4)]); g.lineWidth = px(1.3); g.beginPath(); g.moveTo(p.mv.x, p.mv.y); g.lineTo(n.x, n.y); g.stroke(); g.setLineDash([]); g.strokeRect(n.x - px(7), n.y - px(7), px(14), px(14)) }
    const e = p.mv.e, ang = e ? Math.atan2(nodes[p.mv.to].y - nodes[p.mv.from].y, nodes[p.mv.to].x - nodes[p.mv.from].x) : -Math.PI / 2;
    g.save(); g.translate(p.mv.x, p.mv.y); g.rotate(ang + Math.PI / 2); g.shadowColor = UI.blue; g.shadowBlur = 0; g.fillStyle = UI.blue; g.beginPath(); g.moveTo(0, -px(10)); g.lineTo(px(8), px(7)); g.lineTo(0, px(3)); g.lineTo(-px(8), px(7)); g.closePath(); g.fill(); g.restore();
    g.fillStyle = '#cfe6ff'; g.font = `700 ${px(13)}px ${SANS}`; g.textAlign = 'center'; g.lineWidth = px(3); g.strokeStyle = 'rgba(4,10,16,.9)'; g.strokeText('P' + p.id, p.mv.x, p.mv.y + px(22)); g.fillText('P' + p.id, p.mv.x, p.mv.y + px(22));
  }
  if (L.hover) {
    const { n, ok, r, col } = L.hover;
    g.strokeStyle = ok ? col : '#556'; g.lineWidth = px(2.5); g.beginPath(); g.arc(n.x, n.y, px(17), 0, 7); g.stroke();
    if (r && ok) { g.setLineDash([px(3), px(4)]); g.lineWidth = px(1.2); g.beginPath(); g.arc(n.x, n.y, r, 0, 7); g.stroke(); g.setLineDash([]) }
  }
}

/* ======================= OS ======================= */
export function createLaptop(onAction) {
  const cv = document.createElement('canvas'); cv.width = SW; cv.height = SH;
  const g = cv.getContext('2d');
  const st = { app: 'map', px: -1, py: -1, hits: [], views: [], feeds: [], main: null, seenLog: 0, flash: null, lastOpened: null, G: null };

  /* --- primitives --- */
  const panel = (x, y, w, h, title) => {
    g.fillStyle = UI.panel; g.fillRect(x, y, w, h); g.strokeStyle = UI.line; g.lineWidth = 1.5; g.strokeRect(x + .5, y + .5, w - 1, h - 1);
    g.fillStyle = UI.cyan; g.fillRect(x, y, 3, 18);
    if (title) { g.fillStyle = UI.dim; g.font = '700 14px ' + MONO; g.textAlign = 'left'; g.fillText(title, x + 14, y + 20) }
  };
  const hov = (x, y, w, h) => st.px >= x && st.px <= x + w && st.py >= y && st.py <= y + h;
  const button = (x, y, w, h, label, act, opt = {}) => {
    const on = hov(x, y, w, h), col = opt.col || UI.cyan, dis = opt.disabled;
    g.fillStyle = dis ? 'rgba(255,255,255,.03)' : on ? 'rgba(143,179,204,.18)' : 'rgba(143,179,204,.06)'; g.fillRect(x, y, w, h);
    g.strokeStyle = dis ? 'rgba(255,255,255,.12)' : col; g.lineWidth = 1.5; g.strokeRect(x + .5, y + .5, w - 1, h - 1);
    g.fillStyle = dis ? '#4a5560' : col; g.font = `700 ${opt.size || 20}px ${SANS}`; g.textAlign = 'center'; g.fillText(label, x + w / 2, y + h / 2 + (opt.size || 20) * .35);
    if (!dis) st.hits.push({ x, y, w, h, act });
  };
  const wrapText = (t, x, y, maxW, lh, maxY) => { const ws = t.split(' '); let line = ''; for (const w of ws) { if (g.measureText(line + w).width > maxW && line) { if (y > maxY) return y; g.fillText(line, x, y); y += lh; line = '' } line += w + ' ' } if (y <= maxY) g.fillText(line, x, y); return y + lh };
  // map view registered for hover/click: filter decides which nodes are clickable
  const mapView = (G, x, y, s, layers, cfg) => {
    g.drawImage(staticMap(s), x, y);
    let hover = null;
    if (cfg && hov(x, y, W * s, H * s)) {
      const n = nearestNode((st.px - x) / s, (st.py - y) / s, null, 34 / s);
      if (n) hover = { n, ok: cfg.filter ? cfg.filter(n) : true, r: cfg.radius || 0, col: cfg.col || UI.mag };
    }
    g.save(); g.beginPath(); g.rect(x, y, W * s, H * s); g.clip(); g.translate(x, y); g.scale(s, s);
    overlay(g, G, s, { ...layers, hover }); g.restore();
    g.strokeStyle = UI.line; g.lineWidth = 1.5; g.strokeRect(x - .5, y - .5, W * s + 1, H * s + 1);
    if (cfg) st.views.push({ x, y, s, cfg });
  };

  function legend(x, y, w, items) {
    panel(x, y, w, 64, 'LEGEND'); let lx = x + 16; const ly = y + 46;
    g.font = '14px ' + MONO; g.textAlign = 'left';
    for (const [kind, col, label] of items) {
      g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 2;
      if (kind === 'dot') { g.beginPath(); g.arc(lx + 6, ly - 5, 5, 0, 7); g.fill() }
      if (kind === 'ring') { g.beginPath(); g.arc(lx + 6, ly - 5, 7, 0, 7); g.stroke() }
      if (kind === 'line') g.fillRect(lx, ly - 8, 24, 6);
      if (kind === 'tri') { g.beginPath(); g.moveTo(lx + 6, ly - 13); g.lineTo(lx + 13, ly + 1); g.lineTo(lx - 1, ly + 1); g.fill() }
      g.fillStyle = '#b3bcc4'; g.fillText(label, lx + (kind === 'line' ? 32 : 20), ly); lx += (kind === 'line' ? 32 : 20) + g.measureText(label).width + 28;
    }
  }

  /* --- chrome --- */
  function topBar(G) {
    g.fillStyle = '#111418'; g.fillRect(0, 0, SW, 50); g.fillStyle = UI.line; g.fillRect(0, 50, SW, 1);
    g.font = '700 26px ' + SANS; g.textAlign = 'left'; let x = 18;
    for (const [t, c] of [['GHOST', UI.txt], ['_', UI.dim], ['OS', UI.txt]]) { g.fillStyle = c; g.fillText(t, x, 34); x += g.measureText(t).width }
    const app = APPS.find(a => a.key === st.app);
    g.fillStyle = UI.dim; g.font = '16px ' + MONO; g.fillText('/  ' + app.name, x + 14, 32);
    if (!G) return;
    const lk = G.lastKnown, cold = lk ? G.now - lk.t : 999, fix = cold < 6;
    if (G.chase) {   // pursuit outranks everything else on the bar
      const c = G.chase, v = G.v.mv, d = Math.hypot(c.p.mv.x - v.x, c.p.mv.y - v.y), on = Math.sin(G.now * 8) > 0, pw = 360, pxx = SW / 2 - pw / 2;
      g.fillStyle = on ? 'rgba(207,111,111,.32)' : 'rgba(207,111,111,.14)'; g.fillRect(pxx, 9, pw, 32); g.strokeStyle = UI.red; g.strokeRect(pxx + .5, 9.5, pw - 1, 31);
      g.fillStyle = UI.red; g.font = '700 20px ' + SANS; g.textAlign = 'center';
      g.fillText((G.now - c.seen > .5 ? '◌ PURSUIT · P' + c.p.id + ' LOST SIGHT' : '● PURSUIT · P' + c.p.id + ' · ' + Math.round(d) + 'm'), SW / 2, 32);
    } else {
    const pw = 300, pxx = SW / 2 - pw / 2; g.fillStyle = fix ? 'rgba(207,111,111,.16)' : 'rgba(210,169,106,.1)'; g.fillRect(pxx, 9, pw, 32); g.strokeStyle = fix ? UI.red : UI.amber; g.strokeRect(pxx + .5, 9.5, pw - 1, 31);
    g.fillStyle = fix ? UI.red : UI.amber; g.font = '700 20px ' + SANS; g.textAlign = 'center'; g.fillText(fix ? '● FIX ACQUIRED' : 'NO FIX  ·  ' + (lk ? Math.floor(cold) + 's COLD' : 'NO DATA'), SW / 2, 32);
    }
    // network trace: rises with every hack, cools down when you stop
    const tx = 962, locked = G.traceLock > G.now, tc = locked || G.trace >= 75 ? UI.red : G.trace >= 50 ? UI.amber : UI.cyan;
    g.fillStyle = UI.dim; g.font = '12px ' + MONO; g.textAlign = 'left'; g.fillText('TRACE', tx, 20);
    g.strokeStyle = UI.line; g.strokeRect(tx, 26, 60, 12); g.fillStyle = tc; g.fillRect(tx + 1, 27, 58 * (locked ? 1 : G.trace / 100), 10);
    g.font = '700 14px ' + MONO; g.fillStyle = tc; g.fillText(locked ? 'LOCK' : String(Math.floor(G.trace)).padStart(3, ' '), tx + 66, 37);
    // bandwidth, coffee, timer
    const bx = SW - 520; g.fillStyle = UI.dim; g.font = '12px ' + MONO; g.textAlign = 'left'; g.fillText('BANDWIDTH', bx, 20);
    g.strokeStyle = UI.line; g.strokeRect(bx, 26, 180, 12); g.fillStyle = UI.cyan; g.fillRect(bx + 1, 27, 178 * G.energy / 100, 10);
    g.fillStyle = UI.cyan; g.font = '700 16px ' + MONO; g.fillText(String(Math.floor(G.energy)).padStart(3, ' '), bx + 188, 37);
    g.fillStyle = UI.dim; g.font = '12px ' + MONO; g.fillText('COFFEE', bx + 236, 20);
    for (let i = 0; i < 3; i++) { g.strokeStyle = UI.amber; g.strokeRect(bx + 236 + i * 18, 26, 12, 12); if (i < G.coffee) { g.fillStyle = UI.amber; g.fillRect(bx + 238 + i * 18, 28, 8, 8) } }
    g.textAlign = 'right'; g.font = '700 30px ' + MONO; g.fillStyle = UI.amber; g.fillText(fmt(G.now), SW - 18, 36);
    g.font = '12px ' + MONO; g.fillStyle = UI.dim; g.fillText('ELAPSED', SW - 112, 36);
  }
  function glyph(key, x, y, col) {
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 2.5; g.lineJoin = 'round';
    if (key === 'map') { g.beginPath(); g.moveTo(x - 16, y - 10); g.lineTo(x - 5, y - 14); g.lineTo(x + 5, y - 10); g.lineTo(x + 16, y - 14); g.lineTo(x + 16, y + 10); g.lineTo(x + 5, y + 14); g.lineTo(x - 5, y + 10); g.lineTo(x - 16, y + 14); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(x - 5, y - 14); g.lineTo(x - 5, y + 10); g.moveTo(x + 5, y - 10); g.lineTo(x + 5, y + 14); g.stroke() }
    if (key === 'cctv') { g.save(); g.translate(x, y); g.rotate(-.3); g.strokeRect(-14, -7, 22, 13); g.beginPath(); g.moveTo(8, -3); g.lineTo(15, -7); g.lineTo(15, 7); g.lineTo(8, 3); g.stroke(); g.restore(); g.beginPath(); g.moveTo(x - 8, y + 5); g.lineTo(x - 8, y + 15); g.stroke(); g.beginPath(); g.arc(x - 4, y - 2, 2.5, 0, 7); g.fill() }
    if (key === 'traffic') { g.strokeRect(x - 8, y - 16, 16, 32); for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(x, y - 9 + i * 9, 3.5, 0, 7); i === 0 ? g.fill() : g.stroke() } }
    if (key === 'metro') { g.beginPath(); g.arc(x, y, 15, 0, 7); g.stroke(); g.font = '700 18px ' + SANS; g.textAlign = 'center'; g.fillText('M', x, y + 6) }
    if (key === 'ops') { g.beginPath(); g.arc(x, y, 13, 0, 7); g.stroke(); g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); g.beginPath(); g.moveTo(x - 18, y); g.lineTo(x - 9, y); g.moveTo(x + 9, y); g.lineTo(x + 18, y); g.moveTo(x, y - 18); g.lineTo(x, y - 9); g.moveTo(x, y + 9); g.lineTo(x, y + 18); g.stroke() }
    if (key === 'intel') { g.beginPath(); g.arc(x - 8, y + 8, 3, 0, 7); g.fill(); for (const r of [9, 16]) { g.beginPath(); g.arc(x - 8, y + 8, r, -Math.PI / 2, 0); g.stroke() } g.strokeRect(x + 2, y - 14, 14, 10) }
  }
  function dock(G) {
    g.fillStyle = '#111418'; g.fillRect(0, 51, 100, SH - 51); g.fillStyle = UI.line; g.fillRect(100, 51, 1, SH - 51);
    APPS.forEach((a, i) => {
      const y = 66 + i * 132, on = st.app === a.key, h = hov(0, y, 100, 120);
      if (on) { g.fillStyle = 'rgba(143,179,204,.1)'; g.fillRect(0, y, 100, 120); g.fillStyle = UI.cyan; g.fillRect(0, y, 4, 120) } else if (h) { g.fillStyle = 'rgba(143,179,204,.05)'; g.fillRect(0, y, 100, 120) }
      const col = on ? UI.cyan : h ? '#c2cad1' : UI.dim; glyph(a.key, 52, y + 44, col);
      g.fillStyle = col; g.font = '700 15px ' + SANS; g.textAlign = 'center'; g.fillText(a.key === 'ops' && G ? ({ 'METRO SCAN': 'SCAN', 'FACE-ID SCAN': 'FACE-ID' }[G.P.counter.name] || G.P.counter.name.split(' ')[0]) : a.name, 52, y + 92);
      g.font = '12px ' + MONO; g.fillStyle = UI.dim; g.fillText('[' + a.hot + ']', 52, y + 110);
      let badge = 0; if (G && a.key === 'cctv') badge = G.feeds.length; if (G && a.key === 'intel') badge = Math.max(0, G.log.length - st.seenLog); if (G && a.key === 'ops') badge = G.charges;
      if (badge) { g.fillStyle = a.key === 'intel' ? UI.red : a.key === 'ops' ? UI.mag : UI.cyan; g.beginPath(); g.arc(80, y + 18, 11, 0, 7); g.fill(); g.fillStyle = '#0c0e11'; g.font = '700 14px ' + MONO; g.fillText(String(Math.min(badge, 9)), 80, y + 23) }
      st.hits.push({ x: 0, y, w: 100, h: 120, act: () => setApp(a.key) });
    });
  }
  function setApp(k) { st.app = k; onAction({ type: 'app', key: k }) }

  /* --- apps --- */
  function appMap(G) {
    const s = Math.min(AW / W, AH / H), mw = W * s, mh = H * s, x = AX, y = AY + (AH - mh) / 2;
    mapView(G, x, y, s, { zones: 1, cams: 1, feeds: 1, tips: 1, locks: 1, spikes: 1, fix: 1, police: 1 }, { filter: () => true, col: G.radioArmed ? UI.blue : UI.cyan, onClick: n => onAction(G.radioArmed ? { type: 'dispatch', node: n } : { type: 'hint', msg: 'KEY THE WALKIE-TALKIE (R) TO SEND A PATROL' }) });
    // floating cards
    const cx = x + mw - 330, cy = y + 16;
    g.fillStyle = 'rgba(6,14,22,.88)'; g.fillRect(cx, cy, 314, 190); g.strokeStyle = UI.line; g.strokeRect(cx + .5, cy + .5, 313, 189);
    g.fillStyle = UI.dim; g.font = '700 13px ' + MONO; g.textAlign = 'left'; g.fillText('PATROL UNITS', cx + 14, cy + 22);
    G.police.forEach((p, i) => {
      const yy = cy + 52 + i * 44; g.fillStyle = UI.blue; g.font = '700 22px ' + SANS; g.fillText('P' + p.id, cx + 14, yy);
      g.fillStyle = '#b3bcc4'; g.font = '14px ' + MONO;
      const where = district(p.mv.x, p.mv.y), task = G.chase && G.chase.p === p ? (G.now < p.stun ? 'SHAKEN OFF · RECOVERING' : 'IN PURSUIT') : p.order != null ? 'EN ROUTE ' + place(nodes[p.order]).toUpperCase() : G.lastKnown ? 'CHASING LAST FIX' : 'HOLDING';
      g.fillText(where, cx + 60, yy - 6); g.fillStyle = p.order != null ? UI.blue : UI.dim; g.fillText(task.slice(0, 28), cx + 60, yy + 12);
    });
    if (G.radioArmed) { g.fillStyle = 'rgba(127,159,200,.92)'; g.fillRect(x + mw / 2 - 300, y + 14, 600, 40); g.fillStyle = '#0c0e11'; g.font = '700 22px ' + SANS; g.textAlign = 'center'; g.fillText('RADIO KEYED  ·  CLICK A NODE TO SEND THE NEAREST PATROL', x + mw / 2, y + 41) }
    else { g.fillStyle = 'rgba(6,14,22,.85)'; g.fillRect(x + 14, y + mh - 46, 520, 32); g.fillStyle = UI.dim; g.font = '14px ' + MONO; g.textAlign = 'left'; g.fillText('The suspect is never shown here. Find him in CCTV [2].', x + 26, y + mh - 25) }
  }

  function liveFeeds(G) {
    const alive = G.feeds;
    if (G.lastOpened && G.lastOpened !== st.lastOpened) { st.lastOpened = G.lastOpened; st.main = G.lastOpened.node }
    let main = alive.find(f => f.node === st.main) || alive[alive.length - 1] || null;
    if (main) st.main = main.node;
    return { main, others: alive.filter(f => f !== main) };
  }
  function feedChrome(G, f, x, y, w, h, big) {
    const n = nodes[f.node], fs = big ? 20 : 14;
    if (f.ready > G.now) {   // still breaching the camera: no picture yet
      const k = 1 - (f.ready - G.now) / TRACE.breach;
      g.fillStyle = '#0f1215'; g.fillRect(x, y, w, h); g.strokeStyle = UI.line; g.lineWidth = 1; g.strokeRect(x + .5, y + .5, w - 1, h - 1);
      g.fillStyle = UI.dim; g.font = `${fs}px ${MONO}`; g.textAlign = 'center'; g.fillText('CONNECTING TO ' + n.camId, x + w / 2, y + h / 2 - 10);
      g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(x + w * .3, y + h / 2 + 6, w * .4, 4); g.fillStyle = UI.cyan; g.fillRect(x + w * .3, y + h / 2 + 6, w * .4 * k, 4);
      return;
    }
    g.clearRect(x, y, w, h);   // the shader paints the live 3D feed here
    st.feeds.push({ node: f.node, rect: [x, y, w, h] });
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, y, w, fs + 14);
    g.fillStyle = '#e3e6e8'; g.font = `700 ${fs}px ${MONO}`; g.textAlign = 'left'; g.fillText(n.camId + '  ' + place(n).toUpperCase(), x + 10, y + fs + 4);
    g.fillStyle = (G.now * 2 | 0) % 2 ? UI.red : 'rgba(207,111,111,.3)'; g.beginPath(); g.arc(x + w - (big ? 64 : 48), y + (fs + 14) / 2, big ? 6 : 4, 0, 7); g.fill();
    g.fillStyle = '#e3e6e8'; g.textAlign = 'right'; g.fillText('REC', x + w - 10, y + fs + 4);
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, y + h - fs - 12, w, fs + 12);
    g.textAlign = 'left'; g.fillStyle = 'rgba(227,230,232,.9)'; g.font = `${fs - 2}px ${MONO}`; g.fillText('23:4' + (Math.floor(G.now / 60) % 10) + ':' + String(Math.floor(G.now) % 60).padStart(2, '0') + '  ·  ' + Math.ceil(f.until - G.now) + 's LEFT', x + 10, y + h - 9);
    g.fillStyle = UI.cyan; g.fillRect(x, y + h - 3, w * Math.max(0, Math.min(1, (f.until - G.now) / FEED_TIME)), 3);
    const fl = st.flash && st.flash.node === f.node && G.now - st.flash.t < .8 ? st.flash : null;
    g.strokeStyle = fl ? (fl.ok ? UI.green : UI.red) : 'rgba(143,179,204,.45)'; g.lineWidth = fl ? 4 : 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
    if (fl) { g.fillStyle = fl.ok ? UI.green : UI.red; g.font = `700 ${big ? 34 : 18}px ${SANS}`; g.textAlign = 'center'; g.fillText(fl.ok ? 'TAG CONFIRMED' : 'CIVILIAN · NO MATCH', x + w / 2, y + h / 2) }
  }
  function appCctv(G) {
    const lw = 440;
    panel(AX, AY, lw, AH, 'CAMERA NETWORK');
    mapView(G, AX + 10, AY + 32, (lw - 20) / W, { cams: 1, camHi: 1, feeds: 1, fix: 1, tips: 1, police: 1 }, { filter: n => n.cam, col: UI.mag, radius: 0, onClick: n => onAction({ type: 'cam', node: n }) });
    let y = AY + 32 + H * (lw - 20) / W + 22;
    g.fillStyle = UI.dim; g.font = '700 14px ' + MONO; g.textAlign = 'left'; g.fillText('LIVE FEEDS  ' + G.feeds.length + '/4', AX + 14, y); y += 12;
    const { main, others } = liveFeeds(G);
    for (const f of G.feeds) {
      const n = nodes[f.node], on = main === f, h = hov(AX + 10, y, lw - 20, 52);
      g.fillStyle = on ? 'rgba(143,179,204,.14)' : h ? 'rgba(143,179,204,.07)' : 'rgba(255,255,255,.02)'; g.fillRect(AX + 10, y, lw - 20, 52);
      if (on) { g.fillStyle = UI.cyan; g.fillRect(AX + 10, y, 3, 52) }
      g.fillStyle = on ? UI.cyan : '#b3bcc4'; g.font = '700 18px ' + SANS; g.fillText(n.camId + '  ' + place(n).toUpperCase(), AX + 24, y + 22);
      g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(AX + 24, y + 34, lw - 120, 5); g.fillStyle = UI.cyan; g.fillRect(AX + 24, y + 34, (lw - 120) * Math.max(0, (f.until - G.now) / FEED_TIME), 5);
      g.fillStyle = UI.dim; g.font = '14px ' + MONO; g.textAlign = 'right'; g.fillText(Math.ceil(f.until - G.now) + 's', AX + lw - 22, y + 40); g.textAlign = 'left';
      st.hits.push({ x: AX + 10, y, w: lw - 20, h: 52, act: () => { st.main = f.node } }); y += 58;
    }
    g.fillStyle = UI.dim; g.font = '14px ' + MONO; y = Math.max(y + 10, AY + AH - 120);
    {   // who to look for on the feeds
      const ty = y - (G.traceLock > G.now ? 64 : 34);
      g.fillStyle = G.P.color; g.fillRect(AX + 14, ty - 14, 18, 18); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.strokeRect(AX + 14.5, ty - 13.5, 17, 17);
      g.fillStyle = UI.dim; g.font = '700 13px ' + MONO; g.fillText('TARGET', AX + 42, ty - 2); g.fillStyle = '#d3d9de'; g.font = '15px ' + SANS; g.fillText(G.P.look + (G.P.disguise ? ' (may change in malls)' : ''), AX + 104, ty - 2);
    }
    if (G.traceLock > G.now) { g.fillStyle = UI.red; g.font = '700 16px ' + MONO; g.fillText('CCTV LOCKED BY TRACE · ' + Math.ceil(G.traceLock - G.now) + 's', AX + 14, y - 30) }
    g.fillStyle = UI.dim; g.font = '14px ' + MONO;
    wrapText('Click a camera to hack it (15 bandwidth, 20s, +' + TRACE.hack + ' TRACE). Each extra open feed keeps TRACE rising; at 100 every feed is cut and he is tipped off. Use Traffic and Metro sensors and patrols to narrow the area first.', AX + 14, y, lw - 28, 19, AY + AH - 8);
    // main feed + thumbnails
    const fx = AX + lw + 14, fw = AW - lw - 14, fh = Math.round(fw * 9 / 16), tw = Math.floor((fw - 24) / 3), th = Math.round(tw * 9 / 16);
    if (main) { feedChrome(G, main, fx, AY, fw, fh, true); st.hits.push({ x: fx, y: AY, w: fw, h: fh, act: (px, py) => onAction({ type: 'feedClick', feed: main, fx: (px - fx) / fw, fy: (py - AY) / fh }) }) }
    else { panel(fx, AY, fw, fh); g.fillStyle = 'rgba(255,255,255,.05)'; for (let k = 0; k < 300; k++) g.fillRect(fx + Math.random() * fw, AY + Math.random() * fh, 2, 2); g.fillStyle = UI.dim; g.font = '700 30px ' + SANS; g.textAlign = 'center'; g.fillText('NO SIGNAL', fx + fw / 2, AY + fh / 2 - 6); g.font = '16px ' + MONO; g.fillText('Select a camera on the network map', fx + fw / 2, AY + fh / 2 + 24) }
    if (main && hov(fx, AY, fw, fh)) { g.strokeStyle = UI.mag; g.lineWidth = 2; const cx = st.px, cy = st.py; g.beginPath(); g.arc(cx, cy, 18, 0, 7); g.moveTo(cx - 28, cy); g.lineTo(cx - 10, cy); g.moveTo(cx + 10, cy); g.lineTo(cx + 28, cy); g.moveTo(cx, cy - 28); g.lineTo(cx, cy - 10); g.moveTo(cx, cy + 10); g.lineTo(cx, cy + 28); g.stroke() }
    for (let i = 0; i < 3; i++) {
      const x = fx + i * (tw + 12), y2 = AY + fh + 12, f = others[i];
      if (f) { feedChrome(G, f, x, y2, tw, th, false); st.hits.push({ x, y: y2, w: tw, h: th, act: () => { st.main = f.node } }) }
      else { panel(x, y2, tw, th); g.fillStyle = '#3a4a56'; g.font = '14px ' + MONO; g.textAlign = 'center'; g.fillText('EMPTY SLOT', x + tw / 2, y2 + th / 2 + 5) }
    }
    const by = AY + fh + 12 + th + 12; panel(fx, by, fw, AY + AH - by, 'TAG LOG');
    const tagLog = G.log.filter(l => /Tag confirmed|civilian/i.test(l.msg)).slice(0, 3);
    g.font = '15px ' + MONO; g.textAlign = 'left';
    tagLog.forEach((l, i) => { g.fillStyle = /civilian/i.test(l.msg) ? UI.amber : UI.green; g.fillText('[' + fmt(l.t) + '] ' + l.msg.slice(0, 110), fx + 14, by + 46 + i * 22) });
    if (!tagLog.length) { g.fillStyle = UI.dim; g.fillText('No tags yet. Wrong tags cost 8 bandwidth.', fx + 14, by + 46) }
  }
  function appTraffic(G) {
    const s = 1.08, mw = W * s;
    mapView(G, AX, AY, s, { traffic: 1, zones: 1, police: 1, fix: 1 }, { filter: n => n.road, col: UI.amber, radius: 95, onClick: n => onAction({ type: 'traffic', node: n }) });
    // signal heads on road junctions
    g.save(); g.translate(AX, AY); g.scale(s, s);
    for (const n of nodes) if (n.road) { const red = G.zones.some(z => z.kind === 'traffic' && Math.hypot(z.x - n.x, z.y - n.y) < z.r); g.fillStyle = red ? UI.red : 'rgba(134,191,152,.8)'; g.beginPath(); g.arc(n.x + 7, n.y - 7, red ? 3.4 : 2.4, 0, 7); g.fill() }
    g.restore();
    legend(AX, AY + H * s + 14, mw, [['dot', UI.cyan, 'Live traffic (every car, his too)'], ['dot', UI.green, 'Signal green'], ['dot', UI.red, 'Signal forced red'], ['ring', UI.amber, 'Freeze zone 95m'], ['tri', UI.blue, 'Patrol']]);
    const px = AX + mw + 14, pw = AW - mw - 14; panel(px, AY, pw, AH, 'SIGNAL CONTROL');
    g.textAlign = 'left'; g.fillStyle = UI.amber; g.font = '700 28px ' + SANS; g.fillText('FREEZE LIGHTS', px + 16, AY + 62);
    g.fillStyle = '#b3bcc4'; g.font = '15px ' + MONO; let y = wrapText('Click any road junction. Every light within 95m turns red for 10s. Cars and runners on roads and highways drop to 30% speed. Alleys are not affected.', px + 16, AY + 92, pw - 32, 20, AY + 300);
    g.fillStyle = UI.dim; g.fillText('COST 20 BANDWIDTH', px + 16, y + 6); y += 40;
    g.fillStyle = UI.dim; g.font = '700 14px ' + MONO; g.fillText('ACTIVE CONTROLS', px + 16, y); y += 24;
    const tz = G.zones.filter(z => z.kind === 'traffic');
    if (!tz.length) { g.fillStyle = '#4a5a66'; g.font = '15px ' + MONO; g.fillText('none', px + 16, y); y += 24 }
    for (const z of tz) { g.fillStyle = UI.amber; g.font = '700 18px ' + SANS; g.fillText(district(z.x, z.y), px + 16, y); g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(px + 16, y + 8, pw - 90, 5); g.fillStyle = UI.amber; g.fillRect(px + 16, y + 8, (pw - 90) * (z.until - G.now) / 10, 5); g.font = '14px ' + MONO; g.textAlign = 'right'; g.fillText(Math.ceil(z.until - G.now) + 's', px + pw - 16, y + 14); g.textAlign = 'left'; y += 40 }
    y += 10; g.fillStyle = UI.dim; g.font = '700 14px ' + MONO; g.fillText('TRAFFIC DENSITY', px + 16, y); y += 18;
    const counts = {}; DISTRICTS.forEach(d => counts[d[0]] = 0); G.npcs.forEach(n => { if (n.car) counts[district(n.x, n.y)]++ });
    const mx = Math.max(1, ...Object.values(counts));
    for (const d of DISTRICTS) { g.fillStyle = '#b3bcc4'; g.font = '13px ' + MONO; g.fillText(d[0], px + 16, y + 12); g.fillStyle = 'rgba(143,179,204,.15)'; g.fillRect(px + 120, y + 2, pw - 150, 12); g.fillStyle = UI.cyan; g.fillRect(px + 120, y + 2, (pw - 150) * counts[d[0]] / mx, 12); y += 22 }
  }
  function appMetro(G) {
    const s = 1.08, mw = W * s, mh = H * s;
    g.globalAlpha = .3; g.drawImage(staticMap(s, true), AX, AY); g.globalAlpha = 1;
    g.strokeStyle = UI.line; g.strokeRect(AX - .5, AY - .5, mw + 1, mh + 1);
    g.save(); g.translate(AX, AY); g.scale(s, s);
    const subs = edges.filter(e => e.type === 'subway');
    for (const e of subs) { const A = nodes[e.a], B = nodes[e.b], branch = SUBLINE_B.has(e.a) || SUBLINE_B.has(e.b); g.strokeStyle = branch ? UI.cyan : UI.mag; g.lineWidth = 7; g.lineCap = 'round'; g.globalAlpha = .9; g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke() }
    g.globalAlpha = 1;
    subs.forEach((e, i) => { const A = nodes[e.a], B = nodes[e.b], t = (G.now * .05 + i * .37) % 1; g.fillStyle = '#ffffff'; g.beginPath(); g.arc(A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t, 4, 0, 7); g.fill() });
    let hover = null;
    if (hov(AX, AY, mw, mh)) { const n = nearestNode((st.px - AX) / s, (st.py - AY) / s, q => q.st, 40); if (n) hover = n }
    for (const n of nodes) if (n.st) {
      const locked = (G.locks[n.id] || 0) > G.now;
      g.fillStyle = '#14181d'; g.strokeStyle = locked ? UI.red : hover === n ? UI.amber : '#ffffff'; g.lineWidth = 4; g.beginPath(); g.arc(n.x, n.y, 15, 0, 7); g.fill(); g.stroke();
      g.fillStyle = locked ? UI.red : UI.mag; g.font = '700 16px ' + SANS; g.textAlign = 'center'; g.fillText(locked ? '✕' : 'M', n.x, n.y + 6);
      g.font = '700 15px ' + SANS; g.lineWidth = 4; g.strokeStyle = '#0c0e11'; g.strokeText(n.name.toUpperCase(), n.x, n.y - 24); g.fillStyle = '#ffffff'; g.fillText(n.name.toUpperCase(), n.x, n.y - 24);
      if (locked) { g.fillStyle = UI.red; g.font = '700 13px ' + MONO; g.fillText('CLOSED ' + Math.ceil(G.locks[n.id] - G.now) + 's', n.x, n.y + 34) }
    }
    g.restore();
    st.views.push({ x: AX, y: AY, s, cfg: { filter: n => n.st, onClick: n => onAction({ type: 'lock', node: n }) } });
    legend(AX, AY + mh + 14, mw, [['line', UI.mag, 'Line A'], ['line', UI.cyan, 'Line B'], ['dot', '#ffffff', 'Train'], ['ring', UI.red, 'Closed station']]);
    const px = AX + mw + 14, pw = AW - mw - 14; panel(px, AY, pw, AH, 'STATION CONTROL');
    g.fillStyle = UI.mag; g.font = '700 28px ' + SANS; g.textAlign = 'left'; g.fillText('CLOSE A STATION', px + 16, AY + 62);
    g.fillStyle = '#b3bcc4'; g.font = '15px ' + MONO; let y = wrapText('Shutters down for 18s. Nobody can enter or leave. A passenger heading there turns back underground. Cost 30.', px + 16, AY + 92, pw - 32, 20, AY + 260) + 10;
    for (const n of nodes) if (n.st) {
      const locked = (G.locks[n.id] || 0) > G.now, bx = px + 16, bw = pw - 32;
      button(bx, y, bw, 44, (locked ? 'CLOSED ' + Math.ceil(G.locks[n.id] - G.now) + 's  ·  ' : '') + n.name.toUpperCase(), () => onAction({ type: 'lock', node: n }), { col: locked ? UI.red : UI.mag, size: 18, disabled: locked });
      y += 52;
    }
  }
  function appOps(G) {
    const C = G.P.counter, lw = 440;
    panel(AX, AY, lw, AH, 'SPECIAL OPS');
    g.fillStyle = UI.mag; g.font = '700 36px ' + SANS; g.textAlign = 'left'; g.fillText(C.name, AX + 18, AY + 72);
    g.fillStyle = '#b3bcc4'; g.font = '16px ' + MONO; let y = wrapText(C.desc + '. Built for ' + G.P.name + ': ' + G.P.trait, AX + 18, AY + 106, lw - 36, 22, AY + 260) + 10;
    g.fillStyle = UI.dim; g.font = '700 14px ' + MONO; g.fillText('CHARGES', AX + 18, y); for (let i = 0; i < 2; i++) { g.strokeStyle = UI.mag; g.lineWidth = 2; g.strokeRect(AX + 110 + i * 30, y - 15, 20, 20); if (i < G.charges) { g.fillStyle = UI.mag; g.fillRect(AX + 114 + i * 30, y - 11, 12, 12) } }
    g.fillStyle = UI.dim; g.fillText('COST ' + C.cost, AX + 190, y); y += 40;
    g.fillStyle = UI.dim; g.fillText('ACTIVE EFFECTS', AX + 18, y); y += 26; g.font = '16px ' + MONO;
    const fx = []; if (G.v.scan > G.now) fx.push(['SCAN SWEEP', G.v.scan - G.now]); if (G.v.mountLock > G.now) fx.push(['SCOOTERS LOCKED', G.v.mountLock - G.now]);
    G.zones.filter(z => z.kind === 'net').forEach(z => fx.push(['NET ' + district(z.x, z.y), z.until - G.now])); G.spikes.forEach(s => fx.push(['SPIKES ' + place(nodes[s.node]).toUpperCase(), s.until - G.now]));
    if (!fx.length) { g.fillStyle = '#4a5a66'; g.fillText('none', AX + 18, y) }
    fx.forEach(([t, r]) => { g.fillStyle = UI.green; g.fillText(t.slice(0, 26), AX + 18, y); g.textAlign = 'right'; g.fillText(Math.ceil(r) + 's', AX + lw - 18, y); g.textAlign = 'left'; y += 24 });
    const rx = AX + lw + 14, rw = AW - lw - 14;
    if (C.node) {
      const s = Math.min(rw / W, (AH - 40) / H);
      mapView(G, rx, AY, s, { zones: 1, spikes: 1, police: 1, fix: 1, tips: 1 }, { filter: n => C.key === 'spike' ? n.road : true, col: UI.mag, radius: C.key === 'net' ? 120 : 0, onClick: n => onAction({ type: 'counter', node: n }) });
      g.fillStyle = UI.dim; g.font = '15px ' + MONO; g.textAlign = 'left'; g.fillText(C.key === 'spike' ? 'Click a road junction ahead of the car to lay the strip.' : 'Click a node to drop the drone net over its alleys.', rx, AY + H * s + 28);
    } else {
      panel(rx, AY, rw, AH);
      const cx = rx + rw / 2, cy = AY + AH / 2 - 40;
      for (let r = 60; r < 260; r += 50) { g.strokeStyle = `rgba(169,154,192,${.35 - r / 900})`; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r + (G.now * 30) % 50, 0, 7); g.stroke() }
      glyph('ops', cx, cy, UI.mag);
      button(cx - 200, cy + 150, 400, 70, G.charges > 0 ? 'DEPLOY ' + C.name : 'NO CHARGES LEFT', () => onAction({ type: 'counter' }), { col: UI.mag, size: 28, disabled: G.charges <= 0 || G.energy < C.cost });
      g.fillStyle = UI.dim; g.font = '15px ' + MONO; g.textAlign = 'center'; g.fillText(C.key === 'lock' ? 'Every shared scooter in the city refuses to unlock for 25s.' : 'Works citywide. Use it when he goes dark.', cx, cy + 260);
    }
  }
  function appIntel(G) {
    st.seenLog = G.log.length;
    const lw = 920; panel(AX, AY, lw, AH, 'RADIO & INTEL LOG');
    let y = AY + 54; g.textAlign = 'left';
    for (const l of G.log) {
      const col = { w: UI.amber, b: UI.red, g: UI.green, c: UI.cyan }[l.cls] || '#b3bcc4';
      g.fillStyle = UI.dim; g.font = '15px ' + MONO; g.fillText(fmt(l.t), AX + 16, y);
      g.fillStyle = col; g.font = '700 17px ' + SANS; g.fillText(l.who, AX + 80, y);
      g.fillStyle = '#d3d9de'; g.font = '15px ' + MONO; y = wrapText(l.msg, AX + 170, y, lw - 190, 20, AY + AH - 14) + 8;
      if (y > AY + AH - 14) break;
    }
    const rx = AX + lw + 14, rw = AW - lw - 14; panel(rx, AY, rw, 210, 'LAST FIX');
    const lk = G.lastKnown;
    g.fillStyle = lk ? UI.red : UI.dim; g.font = '700 30px ' + SANS; g.fillText(lk ? place(nodes[lk.node]).toUpperCase() : 'NONE', rx + 16, AY + 70);
    g.fillStyle = '#b3bcc4'; g.font = '15px ' + MONO; if (lk) { g.fillText('source: ' + ({ tag: 'your CCTV tag', police: G.chase ? 'patrol in pursuit' : 'patrol eyes', scan: 'scanner', spike: 'spike strip', traffic: 'traffic sensor', metro: 'metro sensor' }[lk.src] || 'HQ'), rx + 16, AY + 102); g.fillText(Math.floor(G.now - lk.t) + 's ago', rx + 16, AY + 126) }
    g.fillText('Patrols drive to the last fix', rx + 16, AY + 170); g.fillText('unless you radio new orders.', rx + 16, AY + 192);
    panel(rx, AY + 224, rw, AH - 224, 'TIPS & PHONE TAPS');
    y = AY + 270; if (!G.tips.length) { g.fillStyle = '#4a5a66'; g.fillText('No fresh tips.', rx + 16, y) }
    for (const t of G.tips) { g.fillStyle = UI.amber; g.font = '700 20px ' + SANS; g.fillText(district(t.x, t.y), rx + 16, y); g.fillStyle = UI.dim; g.font = '14px ' + MONO; g.fillText(Math.floor(G.now - t.t) + 's ago · ' + (t.kind === 'tap' ? 'phone tap: where he is heading' : '±110m'), rx + 16, y + 20); y += 52 }
  }

  /* --- frame --- */
  function draw(G) {
    st.G = G; st.hits = []; st.views = []; st.feeds = [];
    g.globalAlpha = 1; g.fillStyle = UI.bg; g.fillRect(0, 0, SW, SH);
    topBar(G); dock(G);
    if (!G) { g.fillStyle = UI.dim; g.font = '24px ' + MONO; g.textAlign = 'center'; g.fillText('AWAITING OPERATION...', SW / 2 + 50, SH / 2); return cv }
    ({ map: appMap, cctv: appCctv, traffic: appTraffic, metro: appMetro, ops: appOps, intel: appIntel })[st.app](G);
    const l = G.log[0];
    if (l && G.now - l.t < 5 && st.app !== 'intel') {   // radio notification
      const col = { w: UI.amber, b: UI.red, g: UI.green, c: UI.cyan }[l.cls] || UI.blue, nw = 520, nx = SW - 14 - nw;
      g.font = '15px ' + MONO; const lines = []; let line = ''; for (const w of l.msg.split(' ')) { if (g.measureText(line + w).width > nw - 32 && line) { lines.push(line); line = '' } line += w + ' ' } lines.push(line);
      const nh = 44 + Math.min(4, lines.length) * 20, ny = SH - nh - 14, a = Math.min(1, (5 - (G.now - l.t)) * 2);
      g.globalAlpha = a; g.fillStyle = 'rgba(4,10,16,.94)'; g.fillRect(nx, ny, nw, nh); g.fillStyle = col; g.fillRect(nx, ny, 4, nh); g.strokeStyle = col; g.lineWidth = 1; g.strokeRect(nx + .5, ny + .5, nw - 1, nh - 1);
      g.fillStyle = col; g.font = '700 17px ' + SANS; g.textAlign = 'left'; g.fillText('RADIO · ' + l.who, nx + 16, ny + 24);
      g.fillStyle = '#d3d9de'; g.font = '15px ' + MONO; lines.slice(0, 4).forEach((t, i) => g.fillText(t, nx + 16, ny + 46 + i * 20)); g.globalAlpha = 1;
    }
    if (G.paused) { g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(0, 0, SW, SH); g.fillStyle = UI.amber; g.font = '700 60px ' + SANS; g.textAlign = 'center'; g.fillText('P A U S E D', SW / 2, SH / 2) }
    return cv;
  }
  function pointer(px, py) { st.px = px; st.py = py }
  function click(G, px, py) {
    if (!G || !G.running) return;
    for (const h of st.hits) if (px >= h.x && px <= h.x + h.w && py >= h.y && py <= h.y + h.h) return h.act(px, py);
    for (const v of st.views) {
      if (px < v.x || px > v.x + W * v.s || py < v.y || py > v.y + H * v.s) continue;
      const n = nearestNode((px - v.x) / v.s, (py - v.y) / v.s, null, 34 / v.s);
      if (!n) return;
      if (v.cfg.filter && !v.cfg.filter(n)) return onAction({ type: 'hint', msg: 'NOT A VALID TARGET FOR THIS APP' });
      return v.cfg.onClick(n);
    }
  }
  return {
    canvas: cv, draw, pointer, click, setApp, get app() { return st.app },
    feedRects: () => st.feeds,
    flash: (node, ok, t) => { st.flash = { node, ok, t } },
    reset: () => { st.app = 'cctv'; st.main = null; st.seenLog = 0; st.lastOpened = null }
  };
}
