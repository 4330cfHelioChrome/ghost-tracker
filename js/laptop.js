// Ghost Tracker - GHOST_OS: the laptop operating system drawn on a canvas that becomes the 3D screen.
// One app at a time (City Map, CCTV, Traffic, Metro, Ops, Intel), switched from the dock on the left.
// CCTV pictures are not drawn here: the canvas leaves those rectangles transparent and the
// screen shader fills them with live renders of the 3D city (see feedRects()).
import { W, H, nodes, edges, blocks, DISTRICTS, CAM, camBasis, nearestNode, district, place, riverY, FEED_TIME, TRACE } from './sim.js';
import { STEPS, advise } from './guide.js';

export const SW = 1600, SH = 1000;
// monochrome: one ink on one paper, no hue. Emphasis is inversion (ink block, paper text), a warning is hatched,
// kinds of things differ by shape. The only colour left on the screen is the suspect's outfit and the camera picture.
const INK = '236,234,228', PAPER = '9,9,9';
export const ink = (a = 1) => `rgba(${INK},${a})`, paper = (a = 1) => `rgba(${PAPER},${a})`;
export const UI = { ink: '#eceae4', mid: '#cbc9c3', dim: '#a09d97', off: '#6e6b67', bg: '#090909', panel: '#0d0d0d', line: ink(.24) };
// JetBrains Mono for labels, numbers and text, Syne for headlines
export const mono = (s, w = 400) => `${w} ${+(s * .9).toFixed(2)}px "JetBrains Mono", ui-monospace, monospace`, strong = s => mono(s * .94, 700), disp = s => `800 ${+(s * .76).toFixed(2)}px "Syne", "Helvetica Neue", Arial, sans-serif`;
export function hatch(g, x, y, w, h, col = UI.ink, step = 6, lw = 1.5) { if (w <= 0) return; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); for (let q = -h; q < w; q += step) { g.moveTo(x + q, y + h); g.lineTo(x + q + h, y) } g.stroke(); g.restore() }
// solid corner brackets on a hairline box
export function corners(g, x, y, w, h, c = 12, col = UI.ink) { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); for (const [a, b, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { g.moveTo(a + dx * c, b + dy); g.lineTo(a + dx, b + dy); g.lineTo(a + dx, b + dy * c) } g.stroke() }
const AX = 112, AY = 100, AW = SW - AX - 14, AH = SH - AY - 14;
export const APPS = [
  { key: 'map', name: 'CITY MAP', hot: '1' }, { key: 'cctv', name: 'CCTV', hot: '2' }, { key: 'traffic', name: 'TRAFFIC', hot: '3' },
  { key: 'metro', name: 'METRO', hot: '4' }, { key: 'ops', name: 'OPS', hot: '5' }, { key: 'intel', name: 'INTEL', hot: '6' }
];
const fmt = s => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0') };
const SUBLINE_B = new Set([nodes.find(n => n.name === 'Sillim').id]);

/* ======================= map rendering ======================= */
const cache = new Map();
export function staticMap(s, bare) {
  bare = bare || s < .6; const k = s.toFixed(3) + (bare ? 'b' : ''); if (cache.has(k)) return cache.get(k);
  const c = document.createElement('canvas'); c.width = Math.ceil(W * s); c.height = Math.ceil(H * s);
  const g = c.getContext('2d'); g.scale(s, s); drawStatic(g, s, bare); cache.set(k, c); return c;
}
export function resetStatic() { cache.clear() }
function drawStatic(g, s, bare) {
  const px = v => v / s;   // constant screen-pixel sizes
  g.fillStyle = '#0f0f0e'; g.fillRect(0, 0, W, H);
  g.strokeStyle = ink(.04); g.lineWidth = px(1);
  for (let x = 0; x <= W; x += 50) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke() }
  for (let y = 0; y <= H; y += 50) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke() }
  // river + riverside parks
  const top = x => riverY(x) - 24, bot = x => riverY(x) + 24;
  const band = (f1, f2, fill) => { g.beginPath(); g.moveTo(0, f1(0)); for (let x = 0; x <= W; x += 8) g.lineTo(x, f1(x)); for (let x = W; x >= 0; x -= 8) g.lineTo(x, f2(x)); g.closePath(); g.fillStyle = fill; g.fill() };
  band(x => top(x) - 16, x => top(x) - 1, '#181817'); band(x => bot(x) + 1, x => bot(x) + 14, '#181817');
  const wg = g.createLinearGradient(0, 280, 0, 340); wg.addColorStop(0, '#1f1f1e'); wg.addColorStop(.5, '#1b1b1a'); wg.addColorStop(1, '#1f1f1e');
  band(top, bot, wg);
  g.strokeStyle = ink(.45); g.lineWidth = px(1.4);
  for (const f of [top, bot]) { g.beginPath(); for (let x = 0; x <= W; x += 8) x ? g.lineTo(x, f(x)) : g.moveTo(x, f(x)); g.stroke() }
  g.strokeStyle = ink(.12); g.lineWidth = px(1);
  for (let k = -12; k <= 12; k += 8) { g.beginPath(); for (let x = 0; x <= W; x += 8) { const y = riverY(x) + k + Math.sin(x / 13 + k) * 1.2; x ? g.lineTo(x, y) : g.moveTo(x, y) } g.stroke() }
  // tree dots in parks
  g.fillStyle = ink(.18);
  for (let x = 6; x < W; x += 11) { g.beginPath(); g.arc(x, top(x) - 8 + Math.sin(x) * 4, px(2), 0, 7); g.fill(); g.beginPath(); g.arc(x + 5, bot(x) + 7 + Math.cos(x) * 3, px(2), 0, 7); g.fill() }
  // buildings with drop shadow
  for (const b of blocks) { g.fillStyle = paper(.45); g.beginPath(); b.pts.forEach((p, i) => i ? g.lineTo(p[0] + 2.2, p[1] + 2.2) : g.moveTo(p[0] + 2.2, p[1] + 2.2)); g.closePath(); g.fill() }
  for (const b of blocks) {
    const l = 12 + b.h / 40 * 12; g.fillStyle = `hsl(40,3%,${l - 2}%)`; g.beginPath(); b.pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
    g.strokeStyle = ink(.16); g.lineWidth = px(1); g.stroke();
  }
  // roads: casing then fill
  const seg = (e, w, col) => { const A = nodes[e.a], B = nodes[e.b]; g.lineWidth = w; g.strokeStyle = col; g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke() };
  g.lineCap = 'round'; g.lineJoin = 'round';
  const S = edges.filter(e => e.type === 'alley' || e.type === 'road' || e.type === 'hwy');
  S.forEach(e => { if (e.type !== 'alley') seg(e, { road: 9, hwy: 12 }[e.type], paper(.55)) });
  S.forEach(e => { if (e.type === 'alley') { seg(e, 4.2, UI.bg); seg(e, 2.6, '#414140') } });
  S.forEach(e => { if (e.type === 'road') { seg(e, 7, '#0d0d0c'); seg(e, 5.4, '#5e5c59') } });
  S.forEach(e => { if (e.type === 'hwy') { seg(e, 10, '#0c0c0b'); seg(e, 8, '#8b8984') } });
  g.setLineDash([px(6), px(6)]); S.forEach(e => { if (e.type === 'hwy') seg(e, px(1.2), paper(.9)); if (e.type === 'road') seg(e, px(.8), ink(.35)) }); g.setLineDash([]);
  // subway + tunnels (underground, faint)
  g.setLineDash([px(7), px(5)]); edges.forEach(e => { if (e.type === 'subway') seg(e, px(1.6), ink(.38)); if (e.type === 'tunnel') seg(e, px(1.6), ink(.35)) }); g.setLineDash([]);
  // district names
  g.textAlign = 'center'; g.fillStyle = ink(.08); g.font = disp(px(34));
  if (!bare) DISTRICTS.forEach(d => g.fillText(d[0].split('').join(' '), d[1], d[2]));
  // static icons
  for (const n of nodes) {
    if (n.mall) { g.fillStyle = ink(.18); g.strokeStyle = UI.ink; g.lineWidth = px(1.5); g.beginPath(); g.rect(n.x - px(10), n.y - px(10), px(20), px(20)); g.fill(); g.stroke(); g.fillStyle = UI.ink; g.fillRect(n.x - px(4), n.y - px(4), px(8), px(8)) }
    if (n.tun) { g.strokeStyle = UI.ink; g.lineWidth = px(1.6); g.beginPath(); g.moveTo(n.x, n.y - px(9)); g.lineTo(n.x + px(9), n.y); g.lineTo(n.x, n.y + px(9)); g.lineTo(n.x - px(9), n.y); g.closePath(); g.stroke() }
    if (n.sc) { g.fillStyle = ink(.9); g.fillRect(n.x - px(16), n.y + px(5), px(10), px(10)); g.fillStyle = UI.bg; g.font = strong(px(10)); g.textAlign = 'center'; g.fillText('S', n.x - px(11), n.y + px(14)) }
    if (n.ex) { g.fillStyle = ink(.15); g.strokeStyle = UI.ink; g.lineWidth = px(2); g.beginPath(); g.rect(n.x - px(11), n.y - px(11), px(22), px(22)); g.fill(); g.stroke(); g.fillStyle = UI.ink; g.font = strong(px(9)); g.fillText('EXIT', n.x, n.y + px(3)) }
    if (n.st) { g.fillStyle = '#0f0f0e'; g.strokeStyle = UI.ink; g.lineWidth = px(2.2); g.beginPath(); g.arc(n.x, n.y, px(8.5), 0, 7); g.fill(); g.stroke(); g.fillStyle = UI.ink; g.font = strong(px(11)); g.textAlign = 'center'; g.fillText('M', n.x, n.y + px(4)) }
  }
  if (!bare) for (const n of nodes) if (n.name) { const y = n.y + (n.ex ? (n.r === 0 ? px(25) : -px(16)) : -px(15)); g.font = strong(px(12)); g.textAlign = 'center'; g.lineWidth = px(3.5); g.strokeStyle = paper(.9); g.strokeText(n.name.toUpperCase(), n.x, y); g.fillStyle = UI.ink; g.fillText(n.name.toUpperCase(), n.x, y) }
  // grid refs, compass, scale bar
  g.fillStyle = ink(.7); g.font = mono(px(11)); g.textAlign = 'center';
  for (let i = 0; i < 10; i++) g.fillText('ABCDEFGHIJ'[i], 70 + i * 860 / 9, px(12));   // aligned with node columns
  g.textAlign = 'left'; for (let j = 0; j < 6; j++) g.fillText(String(j + 1), px(4), 64 + j * 100);
  const cx = W - px(28), cy = px(30); g.strokeStyle = ink(.6); g.lineWidth = px(1.2); g.beginPath(); g.arc(cx, cy, px(14), 0, 7); g.stroke();
  g.fillStyle = UI.ink; g.beginPath(); g.moveTo(cx, cy - px(12)); g.lineTo(cx + px(4), cy); g.lineTo(cx - px(4), cy); g.fill(); g.fillStyle = UI.ink; g.font = strong(px(10)); g.textAlign = 'center'; g.fillText('N', cx, cy - px(17));
  g.fillStyle = ink(.7); g.fillRect(px(14), H - px(14), 100, px(2)); g.fillRect(px(14), H - px(18), px(1.5), px(6)); g.fillRect(px(14) + 100, H - px(18), px(1.5), px(6));
  g.font = mono(px(10)); g.textAlign = 'left'; g.fillText('100 m', px(14), H - px(20));
}
function camGlyph(g, n, s, col, big) {
  const k = (big ? 1.25 : 1) / s; g.save(); g.translate(n.x, n.y); g.rotate(n.heading);
  g.fillStyle = col; g.fillRect(-5 * k, -3.5 * k, 8 * k, 7 * k); g.beginPath(); g.moveTo(3 * k, 0); g.lineTo(8 * k, -4 * k); g.lineTo(8 * k, 4 * k); g.closePath(); g.fill(); g.restore();
}
function drawRoute(g, px, pts, now, solid) {
  g.lineCap = 'round'; g.lineJoin = 'round'; const line = () => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke() };
  g.strokeStyle = ink(solid ? .3 : .14); g.lineWidth = px(5); line();
  g.strokeStyle = ink(solid ? 1 : .75); g.lineWidth = px(solid ? 3 : 1.6); g.setLineDash(solid ? [] : [px(7), px(9)]); g.lineDashOffset = -px((now * 34) % 16); line(); g.setLineDash([]);
}
// dynamic overlay, drawn in map units after translate/scale
function overlay(g, G, s, L) {
  const px = v => v / s, now = G.now;
  if (L.traffic) { g.fillStyle = ink(.75); for (const n of G.npcs) if (n.car) { g.beginPath(); g.arc(n.x, n.y, px(1.8), 0, 7); g.fill() } }
  if (L.zones) for (const z of G.zones) {
    g.fillStyle = ink(.08); g.strokeStyle = ink(.9); g.setLineDash([px(6), px(5)]); g.lineDashOffset = -now * 14; g.lineWidth = px(1.5);
    g.beginPath(); g.arc(z.x, z.y, z.r, 0, 7); g.fill(); g.stroke(); g.setLineDash([]);
    g.fillStyle = UI.ink; g.font = mono(px(12), 600); g.textAlign = 'center'; g.fillText((z.kind === 'traffic' ? 'LIGHTS RED ' : 'DRONE NET ') + Math.ceil(z.until - now) + 's', z.x, z.y - z.r - px(5));
  }
  if (L.cams) for (const n of nodes) if (n.cam) camGlyph(g, n, s, L.camHi ? UI.ink : ink(.55), L.camHi);
  if (L.feeds) for (const f of L.dash ? [...G.feeds, L.dash.dash] : G.feeds) {
    const n = G.cam(f.node), B = camBasis(n), a = Math.atan(CAM.spread);
    const gr = g.createRadialGradient(B.x, B.y, 0, B.x, B.y, CAM.far); gr.addColorStop(0, ink(.28)); gr.addColorStop(1, ink(.02));
    g.fillStyle = gr; g.strokeStyle = ink(.7); g.lineWidth = px(1.2);
    g.beginPath(); g.moveTo(B.x, B.y); g.arc(B.x, B.y, CAM.far, n.heading - a, n.heading + a); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = UI.ink; g.font = mono(px(12), 700); g.textAlign = 'center'; if (!n.dash) g.fillText(n.camId, n.x, n.y + px(22));
  }
  if (L.tips) for (const t of G.tips) { const tap = t.kind === 'tap', a = Math.max(0, 1 - (now - t.t) / (tap ? 40 : 25)); g.strokeStyle = ink(a); g.fillStyle = ink(a * .06); g.beginPath(); g.arc(t.x, t.y, t.r, 0, 7); g.fill(); g.setLineDash(tap ? [px(14), px(5)] : [px(3), px(6)]); g.lineWidth = px(1.5); g.beginPath(); g.arc(t.x, t.y, t.r, 0, 7); g.stroke(); g.setLineDash([]); g.fillStyle = ink(a); g.font = mono(px(12), 600); g.textAlign = 'center'; g.fillText(tap ? 'PHONE TAP · HEADING HERE?' : 'CITIZEN TIP · SEEN HERE', t.x, t.y - t.r - px(5)) }
  if (L.locks) for (const k in G.locks) if (G.locks[k] > now) { const n = nodes[k]; g.strokeStyle = UI.ink; g.lineWidth = px(3); g.beginPath(); g.arc(n.x, n.y, px(13), 0, 7); g.moveTo(n.x - px(8), n.y - px(8)); g.lineTo(n.x + px(8), n.y + px(8)); g.moveTo(n.x + px(8), n.y - px(8)); g.lineTo(n.x - px(8), n.y + px(8)); g.stroke(); g.fillStyle = UI.ink; g.font = mono(px(12), 700); g.textAlign = 'center'; g.fillText('CLOSED ' + Math.ceil(G.locks[k] - now) + 's', n.x, n.y + px(28)) }
  if (L.spikes) for (const sp of G.spikes) { const n = nodes[sp.node]; g.fillStyle = UI.ink; g.beginPath(); g.moveTo(n.x - px(10), n.y + px(6)); for (let i = 0; i < 4; i++) { g.lineTo(n.x - px(7.5) + i * px(5), n.y - px(6)); g.lineTo(n.x - px(5) + i * px(5), n.y + px(6)) } g.fill() }
  if (L.fix && G.lastKnown) {
    const lk = G.lastKnown, age = now - lk.t, rad = Math.min(260, 10 + age * 7);
    g.fillStyle = ink(.06); g.strokeStyle = ink(.6); g.setLineDash([px(5), px(6)]); g.lineWidth = px(1.3); g.beginPath(); g.arc(lk.x, lk.y, rad, 0, 7); g.fill(); g.stroke(); g.setLineDash([]);
    const pulse = 1 + .3 * Math.sin(now * 5); g.strokeStyle = UI.ink; g.lineWidth = px(2); g.beginPath(); g.arc(lk.x, lk.y, px(8) * pulse, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(lk.x - px(5), lk.y); g.lineTo(lk.x + px(5), lk.y); g.moveTo(lk.x, lk.y - px(5)); g.lineTo(lk.x, lk.y + px(5)); g.stroke();
    { const t = 'LAST FIX ' + Math.floor(age) + 's'; g.font = mono(px(12), 700); g.textAlign = 'center'; const w = g.measureText(t).width + px(12); g.fillStyle = UI.ink; g.fillRect(lk.x - w / 2, lk.y - px(32), w, px(17)); g.fillStyle = UI.bg; g.fillText(t, lk.x, lk.y - px(19.5)) } if (L.routes && age > 4 && age < 30) { g.fillStyle = ink(.75); g.font = mono(px(11)); g.fillText('he can be anywhere in this ring', lk.x, lk.y + rad + px(14)) }
  }
  if (L.fix && G.lastKnown && now - G.lastKnown.t < 1.6) for (let k = 0; k < 3; k++) {   // a new fix lands: rings run outwards
    const u = (now - G.lastKnown.t - k * .22) / 1; if (u <= 0 || u >= 1) continue;
    g.strokeStyle = ink((1 - u) * .9); g.lineWidth = px(3 * (1 - u) + .5); g.beginPath(); g.arc(G.lastKnown.x, G.lastKnown.y, px(10 + u * 90), 0, 7); g.stroke();
  }
  if (L.routes) for (const p of G.police) {   // where every patrol is driving, and when it gets there
    const r = L.routes[p.id]; if (!r || r.pts.length < 2) continue; const chasing = G.chase && G.chase.p === p;
    drawRoute(g, px, r.pts, now, chasing);
  }
  if (L.preview) drawRoute(g, px, L.preview.pts, now, true);
  if (L.hint) for (const id of L.hint) {   // the assistant's suggestion
    const n = nodes[id], k = .5 + .5 * Math.sin(now * 4); g.strokeStyle = ink(.45 + .5 * k); g.lineWidth = px(2); const r = px(15 + 4 * k);
    for (let q = 0; q < 4; q++) { g.beginPath(); g.arc(n.x, n.y, r, q * Math.PI / 2 + .3, q * Math.PI / 2 + 1.27); g.stroke() }
  }
  if (L.police && G.chase) { const p = G.chase.p, k = (now * 2) % 1; g.strokeStyle = ink(1 - k); g.lineWidth = px(2); g.beginPath(); g.arc(p.mv.x, p.mv.y, px(12 + k * 26), 0, 7); g.stroke() }
  if (L.police) for (const p of G.police) {
    if (p.order != null) { const n = nodes[p.order]; g.strokeStyle = ink(.75); g.lineWidth = px(1.3); g.strokeRect(n.x - px(7), n.y - px(7), px(14), px(14)) }
    const e = p.mv.e, ang = e ? Math.atan2(nodes[p.mv.to].y - nodes[p.mv.from].y, nodes[p.mv.to].x - nodes[p.mv.from].x) : -Math.PI / 2;
    g.save(); g.translate(p.mv.x, p.mv.y); g.rotate(ang + Math.PI / 2); g.fillStyle = UI.ink; g.beginPath(); g.moveTo(0, -px(10)); g.lineTo(px(8), px(7)); g.lineTo(0, px(3)); g.lineTo(-px(8), px(7)); g.closePath(); g.fill(); g.restore();
    g.fillStyle = UI.ink; g.font = strong(px(13)); g.textAlign = 'center'; g.lineWidth = px(3); g.strokeStyle = paper(.9); const R = L.routes && L.routes[p.id], tag = 'P' + p.id + (R && R.eta > 1.5 && !(G.chase && G.chase.p === p) ? ' · ' + Math.ceil(R.eta) + 's' : ''); g.strokeText(tag, p.mv.x, p.mv.y + px(22)); g.fillText(tag, p.mv.x, p.mv.y + px(22));
  }
  if (L.hover) {
    const { n, ok, r, col } = L.hover;
    g.strokeStyle = ok ? col : UI.off; g.lineWidth = px(2.5); g.beginPath(); g.arc(n.x, n.y, px(17), 0, 7); g.stroke();
    if (r && ok) { g.setLineDash([px(3), px(4)]); g.lineWidth = px(1.2); g.beginPath(); g.arc(n.x, n.y, r, 0, 7); g.stroke(); g.setLineDash([]) }
  }
}

/* ======================= OS ======================= */
export function createLaptop(onAction, eye = {}) {   // eye.track(node): where he sits in a feed, eye.hints(): assistant on or off
  const cv = document.createElement('canvas'); cv.width = SW; cv.height = SH;
  const g = cv.getContext('2d');
  const st = { app: 'map', px: -1, py: -1, hits: [], views: [], feeds: [], main: null, dash: null, dash0: null, auto: null, seenLog: 0, flash: null, lastOpened: null, G: null, floats: [], prev: null, ghostE: 100, ghostT: 0, pre: null, preNext: null, lock: null, shot: null, routes: null, routeT: -1, adv: null, advT: -1 };
  const clockS = () => performance.now() / 1000;

  /* --- primitives --- */
  const panel = (x, y, w, h, title) => {
    g.fillStyle = UI.panel; g.fillRect(x, y, w, h); g.strokeStyle = UI.line; g.lineWidth = 1; g.strokeRect(x + .5, y + .5, w - 1, h - 1);
    if (title) { g.fillStyle = UI.dim; g.font = mono(13, 500); g.textAlign = 'left'; g.letterSpacing = '2px'; g.fillText(title, x + 14, y + 21); g.letterSpacing = '0px' }
  };
  const hov = (x, y, w, h) => st.px >= x && st.px <= x + w && st.py >= y && st.py <= y + h;
  const button = (x, y, w, h, label, act, opt = {}) => {
    const on = hov(x, y, w, h) && !opt.disabled, dis = opt.disabled;
    g.fillStyle = on ? UI.ink : paper(); g.fillRect(x, y, w, h);
    g.strokeStyle = ink(dis ? .1 : .4); g.lineWidth = 1; g.strokeRect(x + .5, y + .5, w - 1, h - 1);
    g.fillStyle = dis ? UI.dim : on ? UI.bg : UI.ink; g.font = mono(opt.size || 20, 500); g.textAlign = 'center'; g.fillText(label, x + w / 2, y + h / 2 + (opt.size || 20) * .35);
    if (!dis) st.hits.push({ x, y, w, h, act }); if (on && !dis && opt.cost) st.preNext = { bw: opt.cost };
  };
  const wrapText = (t, x, y, maxW, lh, maxY) => { const ws = t.split(' '); let line = ''; for (const w of ws) { if (g.measureText(line + w).width > maxW && line) { if (y > maxY) return y; g.fillText(line, x, y); y += lh; line = '' } line += w + ' ' } if (y <= maxY) g.fillText(line, x, y); return y + lh };
  // map view registered for hover/click: filter decides which nodes are clickable
  const mapView = (G, x, y, s, layers, cfg) => {
    g.drawImage(staticMap(s), x, y);
    let hover = null;
    if (cfg && hov(x, y, W * s, H * s)) {
      const n = nearestNode((st.px - x) / s, (st.py - y) / s, null, 34 / s);
      if (n) hover = { n, ok: cfg.filter ? cfg.filter(n) : true, r: cfg.radius || 0, col: cfg.col || UI.ink };
    }
    if (hover && hover.ok && cfg.cost) st.preNext = cfg.cost(hover.n);
    if (hover && hover.ok && G.radioArmed && cfg.dispatch) { const p = G.nearestPatrol(hover.n), r = G.route(p, hover.n.id); if (r) { layers = { ...layers, preview: r }; hover.tip = 'SEND P' + p.id + ' · ARRIVES IN ' + Math.ceil(r.eta) + 's' } }
    else if (hover) hover.tip = hover.ok ? cfg.tip && cfg.tip(hover.n) : cfg.no;
    if (st.adv && layers.hints) layers = { ...layers, hint: st.adv.nodes.filter(id => !cfg || !cfg.filter || cfg.filter(nodes[id])) };
    g.save(); g.beginPath(); g.rect(x, y, W * s, H * s); g.clip(); g.translate(x, y); g.scale(s, s);
    overlay(g, G, s, { ...layers, hover }); g.restore();
    g.strokeStyle = UI.line; g.lineWidth = 1.5; g.strokeRect(x - .5, y - .5, W * s + 1, H * s + 1);
    if (cfg) st.views.push({ x, y, s, cfg });
    if (hover && hover.tip) st.tip = hover.tip;
  };

  function legend(x, y, w, items) {
    panel(x, y, w, 64, 'LEGEND'); let lx = x + 16; const ly = y + 46;
    g.font = mono(14); g.textAlign = 'left';
    for (const [kind, col, label] of items) {
      g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 2;
      if (kind === 'dot') { g.beginPath(); g.arc(lx + 6, ly - 5, 5, 0, 7); g.fill() }
      if (kind === 'ring') { g.beginPath(); g.arc(lx + 6, ly - 5, 7, 0, 7); g.stroke() }
      if (kind === 'dash') { g.setLineDash([3, 4]); g.beginPath(); g.arc(lx + 6, ly - 5, 7, 0, 7); g.stroke(); g.setLineDash([]) }
      if (kind === 'sq') g.fillRect(lx + 1, ly - 11, 11, 11); if (kind === 'box') g.strokeRect(lx + 2, ly - 10, 9, 9);
      if (kind === 'line') g.fillRect(lx, ly - 8, 24, 6); if (kind === 'line2') g.strokeRect(lx + 1, ly - 8, 22, 6);
      if (kind === 'tri') { g.beginPath(); g.moveTo(lx + 6, ly - 13); g.lineTo(lx + 13, ly + 1); g.lineTo(lx - 1, ly + 1); g.fill() }
      g.fillStyle = UI.mid; g.fillText(label, lx + (/^line/.test(kind) ? 32 : 20), ly); lx += (/^line/.test(kind) ? 32 : 20) + g.measureText(label).width + 28;
    }
  }

  /* --- chrome --- */
  function topBar(G) {
    g.fillStyle = '#0c0c0b'; g.fillRect(0, 0, SW, 50); g.fillStyle = UI.line; g.fillRect(0, 50, SW, 1);
    g.font = disp(26); g.textAlign = 'left'; let x = 18;
    for (const [t, c] of [['GHOST', UI.ink], ['_', UI.dim], ['OS', UI.ink]]) { g.fillStyle = c; g.fillText(t, x, 34); x += g.measureText(t).width }
    const app = APPS.find(a => a.key === st.app);
    g.fillStyle = UI.dim; g.font = mono(16); g.fillText('/  ' + app.name, x + 14, 32);
    if (!G) return;
    const lk = G.lastKnown, cold = lk ? G.now - lk.t : 999, fix = cold < 6;
    if (G.chase) {   // pursuit outranks everything else on the bar
      const c = G.chase, v = G.v.mv, d = Math.hypot(c.p.mv.x - v.x, c.p.mv.y - v.y), on = Math.sin(G.now * 8) > 0, pw = 320, pxx = SW / 2 - pw / 2;
      g.fillStyle = on ? UI.ink : UI.bg; g.fillRect(pxx, 9, pw, 32); g.strokeStyle = UI.ink; g.lineWidth = 1; g.strokeRect(pxx + .5, 9.5, pw - 1, 31);
      g.fillStyle = on ? UI.bg : UI.ink; g.font = strong(20); g.textAlign = 'center';
      g.fillText((G.now - c.seen > .5 ? '◌ PURSUIT · P' + c.p.id + ' LOST SIGHT' : '● PURSUIT · P' + c.p.id + ' · ' + Math.round(d) + 'm'), SW / 2, 32);
    } else {
    const pw = 300, pxx = SW / 2 - pw / 2; g.fillStyle = fix ? UI.ink : UI.bg; g.fillRect(pxx, 9, pw, 32); g.strokeStyle = UI.line; g.lineWidth = 1; g.strokeRect(pxx + .5, 9.5, pw - 1, 31);
    g.fillStyle = fix ? UI.bg : UI.mid; g.font = strong(20); g.textAlign = 'center'; g.fillText(fix ? '● FIX ACQUIRED' : 'NO FIX  ·  ' + (lk ? Math.floor(cold) + 's COLD' : 'NO DATA'), SW / 2, 32);
    }
    // gauges: a paler tail shows what an action just cost, a hatched part what the hovered action would cost
    const now = clockS(), dt = Math.min(.1, now - (st.gt || now)); st.gt = now;
    if (st.prev && st.prev.G === G) {
      const dE = G.energy - st.prev.e, dT = G.trace - st.prev.t;
      if (dE < -1.5 || dE > 1.5) st.floats.push({ x: SW - 430, txt: (dE > 0 ? '+' : '') + Math.round(dE) + ' BANDWIDTH', t: now });
      if (dT < -1.5 || dT > 1.5) st.floats.push({ x: 1000, txt: (dT > 0 ? '+' : '') + Math.round(dT) + ' TRACE', t: now });
    }
    st.prev = { G, e: G.energy, t: G.trace };
    st.ghostE = st.ghostE < G.energy ? G.energy : Math.max(G.energy, st.ghostE - dt * 26); st.ghostT = st.ghostT < G.trace ? Math.min(G.trace, st.ghostT + dt * 45) : G.trace;
    const tx = 962, locked = G.traceLock > G.now, hot = locked || G.trace >= 75, tc = UI.ink, pre = st.pre || {};
    g.font = mono(12); g.textAlign = 'left'; if (hot) { g.fillStyle = Math.sin(now * 6) > 0 ? UI.ink : UI.off; g.fillRect(tx - 4, 8, 46, 16) } g.fillStyle = hot ? UI.bg : UI.dim; g.fillText('TRACE', tx, 20);
    g.strokeStyle = UI.line; g.lineWidth = 1.5; g.strokeRect(tx, 26, 60, 12); g.fillStyle = tc; if (locked) hatch(g, tx + 1, 27, 58, 10); else g.fillRect(tx + 1, 27, 58 * G.trace / 100, 10);
    if (!locked) { g.fillStyle = UI.dim; g.fillRect(tx + 1 + 58 * st.ghostT / 100, 27, 58 * (G.trace - st.ghostT) / 100, 10) }
    if (pre.tr && !locked) { const w = Math.min(58 - 58 * G.trace / 100, 58 * pre.tr / 100); hatch(g, tx + 1 + 58 * G.trace / 100, 27, w, 10, G.trace + pre.tr >= 100 ? UI.ink : UI.mid, G.trace + pre.tr >= 100 ? 3 : 5) }
    g.font = mono(14, 700); g.fillStyle = tc; g.fillText(locked ? 'LOCK' : String(Math.floor(G.trace)).padStart(3, ' '), tx + 66, 37);
    // bandwidth, coffee, timer
    const bx = SW - 520, short = pre.bw && pre.bw > G.energy; g.fillStyle = short ? UI.ink : UI.dim; g.font = mono(12); g.textAlign = 'left'; g.fillText(short ? 'NOT ENOUGH BANDWIDTH' : 'BANDWIDTH', bx, 20);
    g.strokeStyle = short ? UI.ink : UI.line; g.strokeRect(bx, 26, 180, 12); g.fillStyle = UI.off; g.fillRect(bx + 1, 27, 178 * st.ghostE / 100, 10); g.fillStyle = UI.ink; if (G.energy < 20) hatch(g, bx + 1, 27, 178 * G.energy / 100, 10, UI.ink, 4); else g.fillRect(bx + 1, 27, 178 * G.energy / 100, 10);
    if (pre.bw && !short) { g.fillStyle = UI.bg; const w = 178 * pre.bw / 100, x0 = bx + 1 + 178 * G.energy / 100 - w; g.fillRect(x0, 27, w, 10); hatch(g, x0, 27, w, 10, UI.ink, 5) }
    g.fillStyle = UI.ink; g.font = mono(16, 700); g.fillText(String(Math.floor(G.energy)).padStart(3, ' '), bx + 188, 37);
    g.fillStyle = UI.dim; g.font = mono(12); g.fillText('COFFEE', bx + 236, 20);
    for (let i = 0; i < 3; i++) { g.strokeStyle = UI.ink; g.strokeRect(bx + 236 + i * 18, 26, 12, 12); if (i < G.coffee) { g.fillStyle = UI.ink; g.fillRect(bx + 238 + i * 18, 28, 8, 8) } }
    g.textAlign = 'right'; g.font = mono(30, 700); g.fillStyle = UI.ink; g.fillText(fmt(G.now), SW - 18, 36);
    g.font = mono(12); g.fillStyle = UI.dim; g.fillText('ELAPSED', SW - 112, 36);
  }
  // the hunt as four steps, with one line of advice for the current one
  function guideBar(G) {
    if (G.now - st.advT > .25 || st.advT > G.now || !st.adv) { st.adv = advise(G); st.advT = G.now }
    const A = st.adv, y = 51, h = 38, on = !eye.hints || eye.hints() || !!G.coach; g.fillStyle = '#0a0a09'; g.fillRect(101, y, SW - 101, h); g.fillStyle = UI.line; g.fillRect(101, y + h, SW - 101, 1);
    let x = AX;
    STEPS.forEach(([, label], i) => {   // the current step is inverted, finished ones are ticked
      g.font = mono(14, 500); const t = (i < A.step ? '✓ ' : '0' + (i + 1) + ' ') + label, w = g.measureText(t).width + 24, cur = i === A.step;
      if (cur) { g.fillStyle = ink(.86 + .14 * Math.sin(clockS() * 4)); g.fillRect(x, y + 7, w, h - 14) }
      g.fillStyle = cur ? UI.bg : i < A.step ? UI.mid : UI.dim; g.textAlign = 'left'; g.fillText(t, x + 12, y + 24); x += w + 6;
    });
    if (!on) { st.adv = { ...A, nodes: [], app: null, key: null }; return }
    g.font = mono(16); g.textAlign = 'left'; g.fillStyle = UI.mid; let t = A.text; while (g.measureText(t).width > SW - x - 40 && t.length > 10) t = t.slice(0, -2); if (t !== A.text) t += '…';
    g.fillText(t, x + 14, y + 25);
  }
  function floats() {   // small numbers that rise out of a gauge when it changes
    const now = clockS(); st.floats = st.floats.filter(f => now - f.t < 1.7);
    st.floats.forEach((f, i) => { const u = (now - f.t) / 1.7, stack = st.floats.slice(0, i).filter(q => q.x === f.x).length; g.globalAlpha = Math.min(1, (1 - u) * 2.2); g.font = strong(20); g.textAlign = 'center'; const w = g.measureText(f.txt).width + 20, y = 118 + stack * 32 - 8 * u;
      g.fillStyle = paper(.94); g.fillRect(f.x - w / 2, y - 20, w, 28); g.strokeStyle = UI.ink; g.lineWidth = 1.5; g.strokeRect(f.x - w / 2, y - 20, w, 28); g.fillStyle = UI.ink; g.fillText(f.txt, f.x, y); g.globalAlpha = 1 });
  }
  function glyph(key, x, y, col) {
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 2.5; g.lineJoin = 'round';
    if (key === 'map') { g.beginPath(); g.moveTo(x - 16, y - 10); g.lineTo(x - 5, y - 14); g.lineTo(x + 5, y - 10); g.lineTo(x + 16, y - 14); g.lineTo(x + 16, y + 10); g.lineTo(x + 5, y + 14); g.lineTo(x - 5, y + 10); g.lineTo(x - 16, y + 14); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(x - 5, y - 14); g.lineTo(x - 5, y + 10); g.moveTo(x + 5, y - 10); g.lineTo(x + 5, y + 14); g.stroke() }
    if (key === 'cctv') { g.save(); g.translate(x, y); g.rotate(-.3); g.strokeRect(-14, -7, 22, 13); g.beginPath(); g.moveTo(8, -3); g.lineTo(15, -7); g.lineTo(15, 7); g.lineTo(8, 3); g.stroke(); g.restore(); g.beginPath(); g.moveTo(x - 8, y + 5); g.lineTo(x - 8, y + 15); g.stroke(); g.beginPath(); g.arc(x - 4, y - 2, 2.5, 0, 7); g.fill() }
    if (key === 'traffic') { g.strokeRect(x - 8, y - 16, 16, 32); for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(x, y - 9 + i * 9, 3.5, 0, 7); i === 0 ? g.fill() : g.stroke() } }
    if (key === 'metro') { g.beginPath(); g.arc(x, y, 15, 0, 7); g.stroke(); g.font = strong(18); g.textAlign = 'center'; g.fillText('M', x, y + 6) }
    if (key === 'ops') { g.beginPath(); g.arc(x, y, 13, 0, 7); g.stroke(); g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); g.beginPath(); g.moveTo(x - 18, y); g.lineTo(x - 9, y); g.moveTo(x + 9, y); g.lineTo(x + 18, y); g.moveTo(x, y - 18); g.lineTo(x, y - 9); g.moveTo(x, y + 9); g.lineTo(x, y + 18); g.stroke() }
    if (key === 'intel') { g.beginPath(); g.arc(x - 8, y + 8, 3, 0, 7); g.fill(); for (const r of [9, 16]) { g.beginPath(); g.arc(x - 8, y + 8, r, -Math.PI / 2, 0); g.stroke() } g.strokeRect(x + 2, y - 14, 14, 10) }
  }
  function dock(G) {
    g.fillStyle = '#0c0c0b'; g.fillRect(0, 51, 100, SH - 51); g.fillStyle = UI.line; g.fillRect(100, 51, 1, SH - 51);
    APPS.forEach((a, i) => {
      const y = 66 + i * 132, on = st.app === a.key, h = hov(0, y, 100, 120);
      if (G && !on && st.adv && st.adv.app === a.key) { const k = .5 + .5 * Math.sin(clockS() * 4); corners(g, 8, y + 6, 84, 108, 12, ink(.25 + .75 * k)) }
      if (on) { g.fillStyle = UI.ink; g.fillRect(0, y, 100, 120) } else if (h) { g.fillStyle = ink(.06); g.fillRect(0, y, 100, 120) }
      const col = on ? UI.bg : h ? UI.ink : UI.dim; glyph(a.key, 52, y + 44, col);
      g.fillStyle = col; g.font = strong(15); g.textAlign = 'center'; g.fillText(a.key === 'ops' && G ? ({ 'METRO SCAN': 'SCAN', 'FACE-ID SCAN': 'FACE-ID' }[G.P.counter.name] || G.P.counter.name.split(' ')[0]) : a.name, 52, y + 92);
      g.font = mono(12); g.fillStyle = on ? '#55534f' : UI.dim; g.fillText(a.hot, 52, y + 110);
      let badge = 0; if (G && a.key === 'cctv') badge = G.feeds.length; if (G && a.key === 'intel') badge = Math.max(0, G.log.length - st.seenLog); if (G && a.key === 'ops') badge = G.charges;
      if (badge) { g.fillStyle = on ? UI.bg : a.key === 'intel' ? UI.ink : UI.bg; g.strokeStyle = on ? UI.bg : UI.dim; g.lineWidth = 1; g.beginPath(); g.rect(70, y + 8, 20, 20); g.fill(); g.stroke(); g.fillStyle = !on && a.key === 'intel' ? UI.bg : UI.ink; g.font = mono(14, 700); g.fillText(String(Math.min(badge, 9)), 80, y + 23) }
      st.hits.push({ x: 0, y, w: 100, h: 120, act: () => setApp(a.key) });
    });
  }
  // patrol dashcam on the main screen. V goes round all of them, starting with whoever is chasing or was sent out last, then back to the cameras
  function openDash(p) { st.dash = p || null; st.app = 'cctv'; onAction({ type: p ? 'dash' : 'app', key: 'cctv' }) }
  function nextDash(G) {
    if (st.app === 'cctv' && st.dash) { const n = G.police[(G.police.indexOf(st.dash) + 1) % G.police.length]; return openDash(n === st.dash0 ? null : n) }
    openDash(st.dash0 = G.chase ? G.chase.p : G.sent || G.police[0]);
  }
  // a pursuit puts the chasing patrol's dashcam on the main screen, once: whatever the player opens after that stays.
  // When it is over the view from before comes back. It never leaves the app the player is in.
  function followChase(G) {
    const a = st.auto; if ((a && a.chase) === G.chase) return;
    if (a && !G.chase && st.dash === a.chase.p && (a.back || G.feeds.length)) st.dash = a.back;
    st.auto = null; if (!G.chase) return;
    const p = G.chase.p; st.auto = { chase: G.chase, back: a ? a.back : st.dash, t: st.dash === p ? -9 : clockS() }; st.dash = st.dash0 = p;
  }
  const switched = () => st.auto ? clockS() - st.auto.t : 9;   // seconds since the picture changed by itself
  function setApp(k) { st.app = k; onAction({ type: 'app', key: k }) }

  /* --- apps --- */
  function appMap(G) {
    const s = Math.min(AW / W, AH / H), mw = W * s, mh = H * s, x = AX, y = AY + (AH - mh) / 2;
    mapView(G, x, y, s, { zones: 1, cams: 1, feeds: 1, tips: 1, locks: 1, spikes: 1, fix: 1, police: 1, hints: 1, routes: st.routes }, { filter: () => true, dispatch: 1, tip: n => place(n).toUpperCase() + (n.cam ? ' · ' + n.camId : '') + (n.st ? ' · STATION' : '') + (n.mall ? ' · MALL' : '') + (n.sc ? ' · SCOOTERS' : '') + (n.tun ? ' · TUNNEL' : ''), onClick: n => onAction(G.radioArmed ? { type: 'dispatch', node: n } : { type: 'hint', msg: 'KEY THE WALKIE-TALKIE (R) TO SEND A PATROL' }) });
    // floating cards
    const cx = x + mw - 330, cy = y + 16;
    g.fillStyle = paper(.88); g.fillRect(cx, cy, 314, 190); g.strokeStyle = UI.line; g.strokeRect(cx + .5, cy + .5, 313, 189);
    g.fillStyle = UI.dim; g.font = mono(13, 700); g.textAlign = 'left'; g.fillText('PATROL UNITS', cx + 14, cy + 22);
    G.police.forEach((p, i) => {
      const yy = cy + 52 + i * 44; if (hov(cx + 1, yy - 24, 312, 43)) { g.fillStyle = ink(.1); g.fillRect(cx + 1, yy - 24, 312, 43); st.tip = 'OPEN P' + p.id + ' DASHCAM · FREE' }
      st.hits.push({ x: cx, y: yy - 24, w: 314, h: 43, act: () => openDash(st.dash0 = p) }); g.fillStyle = UI.ink; g.font = strong(22); g.fillText('P' + p.id, cx + 14, yy);
      g.fillStyle = UI.mid; g.font = mono(14);
      const where = district(p.mv.x, p.mv.y), task = duty(G, p);
      g.fillText(where, cx + 60, yy - 6); g.fillStyle = p.order != null ? UI.ink : UI.dim; g.fillText(task.slice(0, 28), cx + 60, yy + 12);
    });
    if (G.radioArmed) { const t = 'RADIO KEYED  ·  CLICK WHERE A PATROL SHOULD GO'; g.font = strong(22); const w = g.measureText(t).width + 40, rx = x + 370 + (mw - 730) / 2 - w / 2; g.fillStyle = ink(.95); g.fillRect(rx, y + 14, w, 40); g.fillStyle = UI.bg; g.textAlign = 'left'; g.fillText(t, rx + 20, y + 41) }
    else { g.fillStyle = paper(.85); g.fillRect(x + 14, y + mh - 46, 580, 32); g.fillStyle = UI.dim; g.font = mono(14); g.textAlign = 'left'; g.fillText('He is never shown here. Lines: patrol routes and arrival times.', x + 26, y + mh - 25) }
  }

  function liveFeeds(G) {
    const alive = G.feeds;
    if (G.lastOpened && G.lastOpened !== st.lastOpened) { st.lastOpened = G.lastOpened; st.main = G.lastOpened.node; st.dash = null }
    let main = alive.find(f => f.node === st.main) || alive[alive.length - 1] || null;
    if (main) st.main = main.node;
    if (st.dash) return { main: st.dash.dash, others: alive };
    return { main, others: alive.filter(f => f !== main) };
  }
  function feedChrome(G, f, x, y, w, h, big) {
    const n = G.cam(f.node), fs = big ? 20 : 14;
    if (f.ready > G.now) {   // still breaching the camera: no picture yet
      const k = 1 - (f.ready - G.now) / TRACE.breach;
      g.fillStyle = UI.bg; g.fillRect(x, y, w, h); g.strokeStyle = UI.line; g.lineWidth = 1; g.strokeRect(x + .5, y + .5, w - 1, h - 1);
      g.fillStyle = UI.dim; g.font = mono(fs); g.textAlign = 'center'; g.fillText('CONNECTING TO ' + n.camId, x + w / 2, y + h / 2 - 10);
      g.fillStyle = ink(.06); g.fillRect(x + w * .3, y + h / 2 + 6, w * .4, 4); g.fillStyle = UI.ink; g.fillRect(x + w * .3, y + h / 2 + 6, w * .4 * k, 4);
      return;
    }
    g.clearRect(x, y, w, h);   // the shader paints the live 3D feed here
    st.feeds.push({ node: f.node, rect: [x, y, w, h] });
    g.fillStyle = paper(.45); g.fillRect(x, y, w, fs + 14);
    g.fillStyle = UI.ink; g.font = mono(fs, 700); g.textAlign = 'left'; g.fillText(n.camId + '  ' + place(n).toUpperCase(), x + 10, y + fs + 4);
    g.fillStyle = ink((G.now * 2 | 0) % 2 ? 1 : .25); g.beginPath(); g.arc(x + w - (big ? 64 : 48), y + (fs + 14) / 2, big ? 6 : 4, 0, 7); g.fill();
    g.fillStyle = UI.ink; g.textAlign = 'right'; g.fillText('REC', x + w - 10, y + fs + 4);
    g.fillStyle = paper(.45); g.fillRect(x, y + h - fs - 12, w, fs + 12);
    g.textAlign = 'left'; g.fillStyle = ink(.9); g.font = mono(fs - 2); g.fillText('23:4' + (Math.floor(G.now / 60) % 10) + ':' + String(Math.floor(G.now) % 60).padStart(2, '0') + '  ·  ' + (n.dash ? Math.round(G.speed(n.dash) * 3.6) + ' KM/H  ·  ' + duty(G, n.dash) : Math.ceil(f.until - G.now) + 's LEFT'), x + 10, y + h - 9);
    g.fillStyle = UI.ink; if (!n.dash) g.fillRect(x, y + h - 3, w * Math.max(0, Math.min(1, (f.until - G.now) / FEED_TIME)), 3);
    if (G.coach && G.coach.point) {   // training: point him out if the player has not found him yet
      const q = eye.track && eye.track(f.node);
      if (q) { const cx = x + q.x * w, cy = y + q.y * h, r = Math.max(26, q.h * h * .9) + 4 * Math.sin(clockS() * 5); g.strokeStyle = UI.ink; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); if (big) { g.font = strong(18); g.textAlign = 'center'; const lw = g.measureText('CLICK HIM').width + 16; g.fillStyle = UI.ink; g.fillRect(cx - lw / 2, cy - r - 32, lw, 25); g.fillStyle = UI.bg; g.fillText('CLICK HIM', cx, cy - r - 13) } }
    }
    if (st.lock && st.lock.node === f.node && G.now - st.lock.t < 4.5) {   // locked on: brackets snap to him and ride along
      const u = G.now - st.lock.t, q = eye.track && eye.track(f.node);
      if (q) {
        const cx = x + q.x * w, cy = y + q.y * h, k = 1 + 2.2 * Math.pow(Math.max(0, 1 - u / .35), 2), bh = Math.max(big ? 46 : 20, q.h * h * 1.35) * k, bw = G.P.mode === 'car' ? bh * 1.7 : bh * .62, L2 = bw * .3, a = Math.min(1, (4.5 - u) * 1.6);
        g.globalAlpha = a; g.strokeStyle = UI.ink; g.lineWidth = big ? 3 : 2; g.beginPath();
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(cx + sx * bw / 2, cy + sy * (bh / 2 - L2)); g.lineTo(cx + sx * bw / 2, cy + sy * bh / 2); g.lineTo(cx + sx * (bw / 2 - L2), cy + sy * bh / 2) } g.stroke();
        if (big && u > .3) { const right = cx + bw / 2 + 190 < x + w, lx = right ? cx + bw / 2 + 12 : cx - bw / 2 - 12; g.textAlign = right ? 'left' : 'right'; g.fillStyle = paper(.8); g.fillRect(right ? lx - 6 : lx - 172, cy - bh / 2, 178, 46); g.fillStyle = UI.ink; g.font = strong(18); g.fillText(G.P.name.toUpperCase(), lx, cy - bh / 2 + 19); g.font = mono(13); g.fillText('MATCH ' + (99.4 - q.d / 20).toFixed(1) + '% · ' + Math.round(q.d) + 'm', lx, cy - bh / 2 + 38) }
        g.globalAlpha = 1;
      }
    }
    if (n.dash && !(st.lock && st.lock.node === f.node && G.now - st.lock.t < 4.5)) {   // pursuit: the chasing patrol points him out
      const sl = G.sightline(n.dash), q = sl && sl.clear && eye.track && eye.track(f.node), m = sl && Math.round(sl.d) + 'm';
      if (q) {
        const bh = Math.max(52, q.h * h * 1.35), bw = G.P.mode === 'car' ? bh * 1.7 : bh * .7, cx = x + q.x * w, cy = Math.min(y + q.y * h, y + h - 40 - bh / 2), t = 'SUSPECT · ' + m;
        g.strokeStyle = paper(.7); g.lineWidth = 6; g.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh); g.strokeStyle = UI.ink; g.lineWidth = 2.5; g.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);
        g.font = strong(17); g.textAlign = 'center'; const lw = g.measureText(t).width + 16, lx = Math.max(x + lw / 2 + 4, Math.min(x + w - lw / 2 - 4, cx)), ly = Math.max(y + fs + 18, cy - bh / 2 - 30);
        g.fillStyle = UI.ink; g.fillRect(lx - lw / 2, ly, lw, 25); g.fillStyle = UI.bg; g.fillText(t, lx, ly + 18);
      } else if (sl) {   // not in the picture: which way to look
        const back = sl.ahead < 0 && Math.abs(sl.side) < 9, s = sl.side < 0 ? -1 : 1, t = back ? 'SUSPECT BEHIND · ' + m : s < 0 ? '◀ SUSPECT LEFT · ' + m : 'SUSPECT RIGHT · ' + m + ' ▶';
        g.font = strong(18); const lw = g.measureText(t).width + 24, lx = back ? x + w / 2 - lw / 2 : s < 0 ? x + 14 : x + w - lw - 14, ly = back ? y + h - 80 : y + h * .5;
        g.fillStyle = UI.ink; g.fillRect(lx, ly, lw, 32); g.fillStyle = UI.bg; g.textAlign = 'left'; g.fillText(t, lx + 12, ly + 22);
      }
    }
    if (big) {   // digital zoom: follows the cursor, or stays on him after a tag
      const lk = st.lock && st.lock.node === f.node && G.now - st.lock.t < 4.5 && eye.track && eye.track(f.node), over = hov(x, y, w, h - 30);
      if (lk || over) {
        const zw = 330, zh = 186, zx = (lk ? lk.x : (st.px - x) / w) > .62 ? x + 12 : x + w - zw - 12, zy = y + fs + 24; st.zoom = { node: f.node, cx: lk ? lk.x : (st.px - x) / w, cy: lk ? lk.y : (st.py - y) / h, rect: [zx, zy, zw, zh], k: lk ? Math.max(3.2, Math.min(9, .34 / lk.h)) : G.P.doubles ? 6 : 3.6 };
        g.clearRect(zx, zy, zw, zh); g.strokeStyle = ink(.5); g.lineWidth = 1; g.strokeRect(zx, zy, zw, zh); if (lk) corners(g, zx, zy, zw, zh); g.fillStyle = lk ? UI.ink : paper(.7); g.fillRect(zx, zy + zh - 22, zw, 22); g.fillStyle = lk ? UI.bg : UI.ink; g.font = mono(13); g.textAlign = 'left'; g.fillText((lk ? 'TRACKING ' + G.P.name.toUpperCase() : 'ZOOM') + ' · ' + st.zoom.k.toFixed(1) + 'x', zx + 8, zy + zh - 7);
      }
    }
    const fl = st.flash && st.flash.node === f.node && G.now - st.flash.t < (st.flash.ok ? .8 : 1.1) ? st.flash : null;
    g.strokeStyle = fl ? UI.ink : ink(.22); g.lineWidth = fl ? 4 : 1; g.strokeRect(x + 1, y + 1, w - 2, h - 2); if (big && !fl) corners(g, x, y, w, h, 16);
    if (fl) {
      const u = G.now - fl.t; g.textAlign = 'center';
      if (!fl.ok && fl.fx != null) { const cx = x + fl.fx * w, cy = y + fl.fy * h, r = (big ? 24 : 12) * (1 + Math.max(0, .15 - u) * 5); g.strokeStyle = UI.ink; g.lineWidth = 5; g.beginPath(); g.moveTo(cx - r, cy - r); g.lineTo(cx + r, cy + r); g.moveTo(cx + r, cy - r); g.lineTo(cx - r, cy + r); g.stroke() }
      const label = fl.ok ? 'TAG CONFIRMED · PATROLS ON THE WAY' : fl.kind === 'd' ? 'DOUBLE · NO RED CASE' : 'CIVILIAN · NO MATCH', fz = big ? 28 : 15; g.font = strong(fz); const lw = g.measureText(label).width + 30, ly = y + h - fz - (big ? 60 : 34); g.fillStyle = fl.ok ? UI.ink : UI.bg; g.fillRect(x + w / 2 - lw / 2, ly, lw, fz + 14); g.strokeStyle = UI.ink; g.lineWidth = 1.5; g.strokeRect(x + w / 2 - lw / 2, ly, lw, fz + 14); g.fillStyle = fl.ok ? UI.bg : UI.ink; g.fillText(label, x + w / 2, ly + fz + 3);
    }
  }
  const duty = (G, p) => G.chase && G.chase.p === p ? (G.now < p.stun ? 'SHAKEN OFF · RECOVERING' : 'IN PURSUIT') : p.order != null ? 'EN ROUTE ' + place(nodes[p.order]).toUpperCase() : G.lastKnown ? 'CHASING LAST FIX' : 'HOLDING';
  function dashRow(G, x, y, w) {   // one button per patrol car
    g.fillStyle = UI.dim; g.font = mono(14, 700); g.textAlign = 'left'; g.fillText('PATROL DASHCAMS', x + 4, y); g.textAlign = 'right'; g.font = mono(13); g.fillText('FREE · NO TRACE · KEY V', x + w - 2, y);
    const bw = (w - 16) / 3;
    G.police.forEach((p, i) => {
      const bx = x + i * (bw + 8), by = y + 10, on = st.dash === p, h = hov(bx, by, bw, 46), hot = G.chase && G.chase.p === p, ask = !st.dash && G.coach && G.coach.step && G.coach.step.key === 'V' && p === (G.sent || G.police[0]), k = .5 + .5 * Math.sin(clockS() * 6);
      g.fillStyle = on ? UI.ink : ink(h ? .1 : .02); g.fillRect(bx, by, bw, 46); g.strokeStyle = (hot || ask) && !on ? ink(.35 + .65 * k) : UI.line; g.lineWidth = hot || ask ? 2 : 1; g.strokeRect(bx + .5, by + .5, bw - 1, 45);
      g.textAlign = 'left'; g.fillStyle = on ? UI.bg : UI.ink; g.font = strong(18); g.fillText('P' + p.id, bx + 12, by + 20);
      g.fillStyle = on ? UI.bg : UI.dim; g.font = mono(12); g.fillText(hot ? 'ON HIM' : G.speed(p) ? 'DRIVING' : 'PARKED', bx + 12, by + 37);
      st.hits.push({ x: bx, y: by, w: bw, h: 46, act: () => openDash(on ? null : st.dash0 = p) });
    });
  }
  function appCctv(G) {
    const lw = 440;
    panel(AX, AY, lw, AH, 'CAMERA NETWORK');
    mapView(G, AX + 10, AY + 32, (lw - 20) / W, { cams: 1, camHi: 1, feeds: 1, dash: st.dash, fix: 1, tips: 1, police: 1, hints: 1 }, { filter: n => n.cam, col: UI.ink, radius: 0, no: 'NO CAMERA HERE', cost: n => ({ bw: 15, tr: G.feeds.some(f => f.node === n.id) ? TRACE.refresh : TRACE.hack }), tip: n => { const again = G.feeds.some(f => f.node === n.id); return (again ? 'EXTEND ' : 'HACK ') + n.camId + ' · -15 BANDWIDTH · +' + (again ? TRACE.refresh : TRACE.hack) + ' TRACE' }, onClick: n => onAction({ type: 'cam', node: n }) });
    let y = AY + 32 + H * (lw - 20) / W + 22;
    g.fillStyle = UI.dim; g.font = mono(14, 700); g.textAlign = 'left'; g.fillText('LIVE FEEDS  ' + G.feeds.length + '/4', AX + 14, y); y += 12;
    const { main, others } = liveFeeds(G);
    for (const f of G.feeds) {
      const n = nodes[f.node], on = main === f, h = hov(AX + 10, y, lw - 20, 52);
      g.fillStyle = on ? UI.ink : ink(h ? .08 : .02); g.fillRect(AX + 10, y, lw - 20, 52);
      g.fillStyle = on ? UI.bg : UI.mid; g.font = strong(18); g.fillText(n.camId + '  ' + place(n).toUpperCase(), AX + 24, y + 22);
      g.fillStyle = on ? paper(.15) : ink(.1); g.fillRect(AX + 24, y + 34, lw - 120, 3); g.fillStyle = on ? UI.bg : UI.ink; g.fillRect(AX + 24, y + 34, (lw - 120) * Math.max(0, (f.until - G.now) / FEED_TIME), 3);
      g.fillStyle = on ? UI.bg : UI.dim; g.font = mono(14); g.textAlign = 'right'; g.fillText(Math.ceil(f.until - G.now) + 's', AX + lw - 22, y + 40); g.textAlign = 'left';
      st.hits.push({ x: AX + 10, y, w: lw - 20, h: 52, act: () => { st.main = f.node; st.dash = null } }); y += 58;
    }
    g.fillStyle = UI.dim; g.font = mono(14); y = Math.max(y + 10, AY + AH - 120);
    dashRow(G, AX + 10, y - (G.traceLock > G.now ? 162 : 132), lw - 20);
    {   // who to look for on the feeds
      const ty = y - (G.traceLock > G.now ? 64 : 34);
      g.fillStyle = G.P.color; g.fillRect(AX + 14, ty - 14, 18, 18); g.strokeStyle = ink(.35); g.lineWidth = 1; g.strokeRect(AX + 14.5, ty - 13.5, 17, 17);
      g.fillStyle = UI.dim; g.font = mono(13, 700); g.fillText('TARGET', AX + 42, ty - 2); g.fillStyle = UI.ink; g.font = strong(15); g.fillText(G.P.look + (G.P.disguise ? ' (may change in malls)' : ''), AX + 104, ty - 2);
    }
    if (G.traceLock > G.now) { g.fillStyle = UI.ink; g.font = mono(16, 700); g.fillText('CCTV LOCKED BY TRACE · ' + Math.ceil(G.traceLock - G.now) + 's', AX + 14, y - 30) }
    g.fillStyle = UI.dim; g.font = mono(14);
    wrapText('Every hack raises TRACE, and so does each extra open feed. At 100 all feeds are cut and he is warned. Sensors and patrols make no trace.', AX + 14, y, lw - 28, 19, AY + AH - 8);
    // main feed + thumbnails
    const fx = AX + lw + 14, fw = AW - lw - 14, fh = Math.round(fw * 9 / 16), tw = Math.floor((fw - 24) / 3), th = Math.round(tw * 9 / 16);
    if (main) { feedChrome(G, main, fx, AY, fw, fh, true); st.hits.push({ x: fx, y: AY, w: fw, h: fh, act: (px, py) => switched() > .7 && onAction({ type: 'feedClick', feed: main, fx: (px - fx) / fw, fy: (py - AY) / fh }) }) }
    else { panel(fx, AY, fw, fh); g.fillStyle = ink(.05); for (let k = 0; k < 300; k++) g.fillRect(fx + Math.random() * fw, AY + Math.random() * fh, 2, 2); g.fillStyle = UI.dim; g.font = disp(30); g.textAlign = 'center'; g.fillText('NO SIGNAL', fx + fw / 2, AY + fh / 2 - 6); g.font = mono(16); g.fillText('Select a camera on the network map', fx + fw / 2, AY + fh / 2 + 24) }
    if (st.dash && st.auto && st.auto.chase.p === st.dash && switched() < 3) {   // say why the picture changed
      const t = 'P' + st.dash.id + ' IS ON HIM · DASHCAM', u = switched(); g.globalAlpha = Math.min(1, (3 - u) * 2); g.font = strong(24); const w = g.measureText(t).width + 36; g.fillStyle = UI.ink; g.fillRect(fx + fw / 2 - w / 2, AY + 48, w, 42); g.fillStyle = UI.bg; g.textAlign = 'center'; g.fillText(t, fx + fw / 2, AY + 77); g.globalAlpha = 1;
    }
    if (main && hov(fx, AY, fw, fh)) { g.strokeStyle = UI.ink; g.lineWidth = 2; const cx = st.px, cy = st.py; g.beginPath(); g.arc(cx, cy, 18, 0, 7); g.moveTo(cx - 28, cy); g.lineTo(cx - 10, cy); g.moveTo(cx + 10, cy); g.lineTo(cx + 28, cy); g.moveTo(cx, cy - 28); g.lineTo(cx, cy - 10); g.moveTo(cx, cy + 10); g.lineTo(cx, cy + 28); g.stroke() }
    for (let i = 0; i < 3; i++) {
      const x = fx + i * (tw + 12), y2 = AY + fh + 12, f = others[i];
      if (f) { feedChrome(G, f, x, y2, tw, th, false); st.hits.push({ x, y: y2, w: tw, h: th, act: () => { st.main = f.node; st.dash = null } }) }
      else { panel(x, y2, tw, th); g.fillStyle = UI.off; g.font = mono(14); g.textAlign = 'center'; g.fillText('EMPTY SLOT', x + tw / 2, y2 + th / 2 + 5) }
    }
    const by = AY + fh + 12 + th + 12; panel(fx, by, fw, AY + AH - by, 'TAG LOG');
    const tagLog = G.log.filter(l => /Tag confirmed|civilian|his doubles/i.test(l.msg)).slice(0, 2);
    g.font = mono(15); g.textAlign = 'left';
    tagLog.forEach((l, i) => { const ok = /confirmed/i.test(l.msg); g.fillStyle = ok ? UI.ink : UI.dim; g.fillText(fmt(l.t) + (ok ? '  ●  ' : '  ✕  ') + l.msg.slice(0, 104), fx + 14, by + 46 + i * 22) });
    if (!tagLog.length) { g.fillStyle = UI.dim; g.fillText('No tags yet. Wrong tags cost 8 bandwidth.', fx + 14, by + 46) }
  }
  function appTraffic(G) {
    const s = 1.08, mw = W * s;
    mapView(G, AX, AY, s, { traffic: 1, zones: 1, police: 1, fix: 1, tips: 1, hints: 1 }, { filter: n => n.road, col: UI.ink, radius: 95, no: 'NO SIGNALS HERE', cost: () => ({ bw: 20 }), tip: () => 'FREEZE THIS AREA 10s · -20 BANDWIDTH · NO TRACE', onClick: n => onAction({ type: 'traffic', node: n }) });
    // signal heads on road junctions
    g.save(); g.translate(AX, AY); g.scale(s, s);
    for (const n of nodes) if (n.road) { const red = G.zones.some(z => z.kind === 'traffic' && Math.hypot(z.x - n.x, z.y - n.y) < z.r); g.fillStyle = red ? UI.ink : UI.bg; g.strokeStyle = UI.ink; g.lineWidth = 1; const q = red ? 7 : 5; g.fillRect(n.x + 8 - q / 2, n.y - 8 - q / 2, q, q); g.strokeRect(n.x + 8 - q / 2, n.y - 8 - q / 2, q, q) }
    g.restore();
    legend(AX, AY + H * s + 14, mw, [['dot', UI.ink, 'Live traffic (every car, his too)'], ['box', UI.ink, 'Lights normal'], ['sq', UI.ink, 'Lights forced red'], ['dash', UI.ink, 'Freeze zone 95m'], ['tri', UI.ink, 'Patrol']]);
    const px = AX + mw + 14, pw = AW - mw - 14; panel(px, AY, pw, AH, 'SIGNAL CONTROL');
    g.textAlign = 'left'; g.fillStyle = UI.ink; g.font = disp(28); g.fillText('FREEZE LIGHTS', px + 16, AY + 62);
    g.fillStyle = UI.mid; g.font = mono(15); let y = wrapText('Click any road junction. Every light within 95m turns red for 10s. Cars and runners on roads and highways drop to 30% speed. Alleys are not affected.', px + 16, AY + 92, pw - 32, 20, AY + 300);
    g.fillStyle = UI.dim; g.fillText('COST 20 BANDWIDTH', px + 16, y + 6); y += 40;
    g.fillStyle = UI.dim; g.font = mono(14, 700); g.fillText('ACTIVE CONTROLS', px + 16, y); y += 24;
    const tz = G.zones.filter(z => z.kind === 'traffic');
    if (!tz.length) { g.fillStyle = UI.off; g.font = mono(15); g.fillText('none', px + 16, y); y += 24 }
    for (const z of tz) { g.fillStyle = UI.ink; g.font = strong(18); g.fillText(district(z.x, z.y), px + 16, y); g.fillStyle = ink(.1); g.fillRect(px + 16, y + 8, pw - 90, 5); g.fillStyle = UI.ink; g.fillRect(px + 16, y + 8, (pw - 90) * (z.until - G.now) / 10, 5); g.font = mono(14); g.textAlign = 'right'; g.fillText(Math.ceil(z.until - G.now) + 's', px + pw - 16, y + 14); g.textAlign = 'left'; y += 40 }
    y += 10; g.fillStyle = UI.dim; g.font = mono(14, 700); g.fillText('TRAFFIC DENSITY', px + 16, y); y += 18;
    const counts = {}; DISTRICTS.forEach(d => counts[d[0]] = 0); G.npcs.forEach(n => { if (n.car) counts[district(n.x, n.y)]++ });
    const mx = Math.max(1, ...Object.values(counts));
    for (const d of DISTRICTS) { g.fillStyle = UI.mid; g.font = mono(13); g.fillText(d[0], px + 16, y + 12); g.fillStyle = ink(.15); g.fillRect(px + 120, y + 2, pw - 150, 12); g.fillStyle = UI.ink; g.fillRect(px + 120, y + 2, (pw - 150) * counts[d[0]] / mx, 12); y += 22 }
  }
  function appMetro(G) {
    const s = 1.08, mw = W * s, mh = H * s;
    g.globalAlpha = .3; g.drawImage(staticMap(s, true), AX, AY); g.globalAlpha = 1;
    g.strokeStyle = UI.line; g.strokeRect(AX - .5, AY - .5, mw + 1, mh + 1);
    g.save(); g.translate(AX, AY); g.scale(s, s);
    const subs = edges.filter(e => e.type === 'subway');
    for (const e of subs) { const A = nodes[e.a], B = nodes[e.b], branch = SUBLINE_B.has(e.a) || SUBLINE_B.has(e.b); g.lineCap = 'round'; for (const [c, w] of branch ? [[UI.mid, 7], [UI.bg, 4]] : [[UI.mid, 6]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke() } }
    g.globalAlpha = 1;
    subs.forEach((e, i) => { const A = nodes[e.a], B = nodes[e.b], t = (G.now * .05 + i * .37) % 1; g.fillStyle = UI.bg; g.strokeStyle = UI.ink; g.lineWidth = 2; g.beginPath(); g.arc(A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t, 5, 0, 7); g.fill(); g.stroke() });
    let hover = null;
    if (hov(AX, AY, mw, mh)) { const n = nearestNode((st.px - AX) / s, (st.py - AY) / s, q => q.st, 40); if (n) { hover = n; if (!((G.locks[n.id] || 0) > G.now)) { st.preNext = { bw: 30 }; st.tip = 'CLOSE ' + n.name.toUpperCase() + ' 18s · -30 BANDWIDTH' } } }
    for (const n of nodes) if (n.st) {
      const locked = (G.locks[n.id] || 0) > G.now;
      g.fillStyle = locked || hover === n ? UI.ink : UI.bg; g.strokeStyle = UI.ink; g.lineWidth = 2.5; g.beginPath(); g.arc(n.x, n.y, 15, 0, 7); g.fill(); g.stroke();
      g.fillStyle = locked || hover === n ? UI.bg : UI.ink; g.font = strong(16); g.textAlign = 'center'; g.fillText(locked ? '✕' : 'M', n.x, n.y + 6);
      g.font = strong(15); g.lineWidth = 4; g.strokeStyle = UI.bg; g.strokeText(n.name.toUpperCase(), n.x, n.y - 24); g.fillStyle = UI.ink; g.fillText(n.name.toUpperCase(), n.x, n.y - 24);
      if (locked) { g.fillStyle = UI.ink; g.font = mono(13, 700); g.fillText('CLOSED ' + Math.ceil(G.locks[n.id] - G.now) + 's', n.x, n.y + 34) }
    }
    g.restore();
    st.views.push({ x: AX, y: AY, s, cfg: { filter: n => n.st, onClick: n => onAction({ type: 'lock', node: n }) } });
    legend(AX, AY + mh + 14, mw, [['line', UI.mid, 'Line A'], ['line2', UI.mid, 'Line B'], ['ring', UI.ink, 'Train'], ['dot', UI.ink, 'Closed station']]);
    const px = AX + mw + 14, pw = AW - mw - 14; panel(px, AY, pw, AH, 'STATION CONTROL');
    g.fillStyle = UI.ink; g.font = disp(28); g.textAlign = 'left'; g.fillText('CLOSE A STATION', px + 16, AY + 62);
    g.fillStyle = UI.mid; g.font = mono(15); let y = wrapText('Shutters down for 18s. Nobody can enter or leave. A passenger heading there turns back underground. Cost 30.', px + 16, AY + 92, pw - 32, 20, AY + 260) + 10;
    for (const n of nodes) if (n.st) {
      const locked = (G.locks[n.id] || 0) > G.now, bx = px + 16, bw = pw - 32;
      button(bx, y, bw, 44, (locked ? 'CLOSED ' + Math.ceil(G.locks[n.id] - G.now) + 's  ·  ' : '') + n.name.toUpperCase(), () => onAction({ type: 'lock', node: n }), { size: 17, disabled: locked, cost: 30 });
      y += 52;
    }
  }
  function appOps(G) {
    const C = G.P.counter, lw = 440;
    panel(AX, AY, lw, AH, 'SPECIAL OPS');
    g.fillStyle = UI.ink; g.font = disp(36); g.textAlign = 'left'; g.fillText(C.name, AX + 18, AY + 72);
    g.fillStyle = UI.mid; g.font = mono(16); let y = wrapText(C.desc + '. Built for ' + G.P.name + ': ' + G.P.trait, AX + 18, AY + 106, lw - 36, 22, AY + 260) + 10;
    g.fillStyle = UI.dim; g.font = mono(14, 700); g.fillText('CHARGES', AX + 18, y); for (let i = 0; i < 2; i++) { g.strokeStyle = UI.ink; g.lineWidth = 2; g.strokeRect(AX + 110 + i * 30, y - 15, 20, 20); if (i < G.charges) { g.fillStyle = UI.ink; g.fillRect(AX + 114 + i * 30, y - 11, 12, 12) } }
    g.fillStyle = UI.dim; g.fillText('COST ' + C.cost, AX + 190, y); y += 40;
    g.fillStyle = UI.dim; g.fillText('ACTIVE EFFECTS', AX + 18, y); y += 26; g.font = mono(16);
    const fx = []; if (G.v.scan > G.now) fx.push(['SCAN SWEEP', G.v.scan - G.now]); if (G.v.mountLock > G.now) fx.push(['SCOOTERS LOCKED', G.v.mountLock - G.now]);
    G.zones.filter(z => z.kind === 'net').forEach(z => fx.push(['NET ' + district(z.x, z.y), z.until - G.now])); G.spikes.forEach(s => fx.push(['SPIKES ' + place(nodes[s.node]).toUpperCase(), s.until - G.now]));
    if (!fx.length) { g.fillStyle = UI.off; g.fillText('none', AX + 18, y) }
    fx.forEach(([t, r]) => { g.fillStyle = UI.ink; g.fillText(t.slice(0, 26), AX + 18, y); g.textAlign = 'right'; g.fillText(Math.ceil(r) + 's', AX + lw - 18, y); g.textAlign = 'left'; y += 24 });
    const rx = AX + lw + 14, rw = AW - lw - 14;
    if (C.node) {
      const s = Math.min(rw / W, (AH - 40) / H);
      mapView(G, rx, AY, s, { zones: 1, spikes: 1, police: 1, fix: 1, tips: 1, hints: 1 }, { filter: n => C.key === 'spike' ? n.road : true, no: 'NEEDS A ROAD JUNCTION', cost: () => ({ bw: C.cost }), tip: () => C.name + ' HERE · -' + C.cost + ' BANDWIDTH · ' + G.charges + ' LEFT', col: UI.ink, radius: C.key === 'net' ? 120 : 0, onClick: n => onAction({ type: 'counter', node: n }) });
      g.fillStyle = UI.dim; g.font = mono(15); g.textAlign = 'left'; g.fillText(C.key === 'spike' ? 'Click a road junction ahead of the car to lay the strip.' : 'Click a node to drop the drone net over its alleys.', rx, AY + H * s + 28);
    } else {
      panel(rx, AY, rw, AH);
      const cx = rx + rw / 2, cy = AY + AH / 2 - 40;
      for (let r = 60; r < 260; r += 50) { g.strokeStyle = ink(.35 - r / 900); g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r + (G.now * 30) % 50, 0, 7); g.stroke() }
      glyph('ops', cx, cy, UI.ink);
      button(cx - 200, cy + 150, 400, 70, G.charges > 0 ? 'DEPLOY ' + C.name : 'NO CHARGES LEFT', () => onAction({ type: 'counter' }), { size: 24, cost: C.cost, disabled: G.charges <= 0 || G.energy < C.cost });
      g.fillStyle = UI.dim; g.font = mono(15); g.textAlign = 'center'; g.fillText(C.key === 'lock' ? 'Every shared scooter in the city refuses to unlock for 25s.' : G.P.doubles ? 'Use it when you see white coats on a feed and cannot tell which is him.' : 'Works citywide. Use it when he goes dark.', cx, cy + 260);
    }
  }
  // who is talking: urgent messages are inverted, warnings outlined
  function who(l, x, y) {
    g.font = strong(15); g.textAlign = 'left'; const w = g.measureText(l.who).width + 10;
    if (l.cls === 'b') { g.fillStyle = UI.ink; g.fillRect(x - 5, y - 14, w, 19) } else if (l.cls === 'w') { g.strokeStyle = UI.dim; g.lineWidth = 1; g.strokeRect(x - 4.5, y - 13.5, w - 1, 18) }
    g.fillStyle = l.cls === 'b' ? UI.bg : UI.ink; g.fillText(l.who, x, y);
  }
  function appIntel(G) {
    st.seenLog = G.log.length;
    const lw = 920; panel(AX, AY, lw, AH, 'RADIO & INTEL LOG');
    let y = AY + 54; g.textAlign = 'left';
    for (const l of G.log) {
      g.fillStyle = UI.dim; g.font = mono(15); g.fillText(fmt(l.t), AX + 16, y);
      who(l, AX + 80, y);
      g.fillStyle = UI.ink; g.font = mono(15); y = wrapText(l.msg, AX + 170, y, lw - 190, 20, AY + AH - 14) + 8;
      if (y > AY + AH - 14) break;
    }
    const rx = AX + lw + 14, rw = AW - lw - 14; panel(rx, AY, rw, 210, 'LAST FIX');
    const lk = G.lastKnown;
    g.fillStyle = lk ? UI.ink : UI.dim; g.font = disp(30); g.fillText(lk ? place(nodes[lk.node]).toUpperCase() : 'NONE', rx + 16, AY + 70);
    g.fillStyle = UI.mid; g.font = mono(15); if (lk) { g.fillText('source: ' + ({ tag: 'your CCTV tag', police: G.chase ? 'patrol in pursuit' : 'patrol eyes', scan: 'scanner', spike: 'spike strip', traffic: 'traffic sensor', metro: 'metro sensor' }[lk.src] || 'HQ'), rx + 16, AY + 102); g.fillText(Math.floor(G.now - lk.t) + 's ago', rx + 16, AY + 126) }
    g.fillText('Patrols drive to the last fix', rx + 16, AY + 170); g.fillText('unless you radio new orders.', rx + 16, AY + 192);
    panel(rx, AY + 224, rw, AH - 224, 'TIPS & PHONE TAPS');
    y = AY + 270; if (!G.tips.length) { g.fillStyle = UI.off; g.fillText('No fresh tips.', rx + 16, y) }
    for (const t of G.tips) { g.fillStyle = UI.ink; g.font = strong(20); g.fillText(district(t.x, t.y), rx + 16, y); g.fillStyle = UI.dim; g.font = mono(14); g.fillText(Math.floor(G.now - t.t) + 's ago · ' + (t.kind === 'tap' ? 'phone tap: where he is heading' : '±110m'), rx + 16, y + 20); y += 52 }
  }

  /* --- frame --- */
  function draw(G) {
    st.G = G; st.hits = []; st.views = []; st.feeds = []; st.zoom = null;
    g.globalAlpha = 1; g.fillStyle = UI.bg; g.fillRect(0, 0, SW, SH);
    if (st.shot && G) { shotFrame(G); return cv }
    followChase(G || { chase: null, feeds: [] }); st.pre = st.preNext; st.preNext = null; st.tip = null;
    if (G) { if (G.now - st.routeT > .3 || st.routeT > G.now) { st.routeT = G.now; st.routes = {}; for (const p of G.police) { const t = G.patrolTarget(p); if (t != null) st.routes[p.id] = G.route(p, t) } } guideBar(G) }
    topBar(G); dock(G);
    if (!G) { g.fillStyle = UI.dim; g.font = mono(24); g.textAlign = 'center'; g.fillText('AWAITING OPERATION...', SW / 2 + 50, SH / 2); return cv }
    ({ map: appMap, cctv: appCctv, traffic: appTraffic, metro: appMetro, ops: appOps, intel: appIntel })[st.app](G);
    const l = G.log[0];
    if (l && G.now - l.t < 5 && st.app !== 'intel') {   // radio notification
      const nw = 520, nx = SW - 14 - nw;
      g.font = mono(15); const lines = []; let line = ''; for (const w of l.msg.split(' ')) { if (g.measureText(line + w).width > nw - 32 && line) { lines.push(line); line = '' } line += w + ' ' } lines.push(line);
      const nh = 44 + Math.min(4, lines.length) * 20, ny = SH - nh - 14, a = Math.min(1, (5 - (G.now - l.t)) * 2);
      g.globalAlpha = a; g.fillStyle = paper(.94); g.fillRect(nx, ny, nw, nh); g.strokeStyle = UI.line; g.lineWidth = 1; g.strokeRect(nx + .5, ny + .5, nw - 1, nh - 1); corners(g, nx, ny, nw, nh, 10);
      who(l, nx + 21, ny + 25);
      g.fillStyle = UI.ink; g.font = mono(15); lines.slice(0, 4).forEach((t, i) => g.fillText(t, nx + 16, ny + 46 + i * 20)); g.globalAlpha = 1;
    }
    if (st.tip) {   // what a click here would do
      g.font = strong(17); const w = g.measureText(st.tip).width + 24, x = Math.min(SW - w - 8, Math.max(106, st.px + 20)), y = st.py > SH - 90 ? st.py - 44 : st.py + 22; const bad = /^(NO |NEEDS)/.test(st.tip);
      g.fillStyle = paper(.95); g.fillRect(x, y, w, 30); g.strokeStyle = bad ? UI.off : UI.ink; g.lineWidth = 1; if (bad) g.setLineDash([4, 4]); g.strokeRect(x + .5, y + .5, w - 1, 29); g.setLineDash([]); g.fillStyle = bad ? UI.dim : UI.ink; g.textAlign = 'left'; g.fillText(st.tip, x + 12, y + 21);
    }
    floats();
    if (G.chase || G.trace >= 75 || G.traceLock > G.now) {   // the frame of the screen carries the mood: beacons flashing left and right in a pursuit, both sides when nearly traced
      const k = .5 + .5 * Math.sin(clockS() * (G.chase ? 9 : 4)), edge = (x0, y0, x1, y1, r, c) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, c); gr.addColorStop(1, paper(0)); g.fillStyle = gr; g.fillRect(...r) };
      const L = ink(G.chase ? .04 + .24 * k : .04 + .12 * k), R2 = G.chase ? ink(.28 - .24 * k) : L;
      edge(0, 0, 70, 0, [0, 51, 70, SH], L); edge(SW, 0, SW - 70, 0, [SW - 70, 51, 70, SH], R2);
    }
    if (G.paused) { g.fillStyle = paper(.65); g.fillRect(0, 0, SW, SH); g.fillStyle = UI.ink; g.font = disp(76); g.textAlign = 'center'; g.fillText('PAUSED', SW / 2, SH / 2) }
    return cv;
  }
  // the arrest: the whole screen becomes one camera, then the verdict types itself out
  function shotFrame(G) {
    const u = clockS() - st.shot.t; g.clearRect(0, 0, SW, SH); g.fillStyle = UI.bg; g.fillRect(0, 0, SW, 50); g.fillRect(0, 950, SW, 50); st.feeds.push({ node: st.shot.node, rect: [0, 50, SW, 900] });
    g.fillStyle = UI.ink; g.font = mono(20, 700); g.textAlign = 'left'; g.fillText('BODYCAM · P' + (G.result.by || 1) + ' · ' + place(nodes[st.shot.node]).toUpperCase(), 24, 33); g.textAlign = 'right'; g.fillText(fmt(G.result.time), SW - 24, 33);
    const line = 'SUSPECT IN CUSTODY', n = Math.floor(Math.max(0, u - .7) * 26); if (n > 0) { g.font = disp(58); g.textAlign = 'left'; const t = line.slice(0, n), w = g.measureText(line).width; g.fillStyle = paper(.78); g.fillRect(60, 800, w + 60, 116); corners(g, 60, 800, w + 60, 116, 16); g.fillStyle = UI.ink; g.fillText(t, 90, 858); if (u > 1.6) { g.fillStyle = UI.ink; g.font = mono(22); g.fillText(G.P.name.toUpperCase(), 90, 896) } }
    if (u < .25) { g.fillStyle = ink(1 - u / .25); g.fillRect(0, 0, SW, SH) }   // camera flash
    g.fillStyle = UI.dim; g.font = mono(16); g.textAlign = 'right'; g.fillText('CLICK TO SKIP', SW - 24, 982);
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
    get dashOn() { return !!st.dash }, canvas: cv, draw, pointer, click, setApp, dash: nextDash, get app() { return st.app },
    feedRects: () => st.feeds, get zoom() { return st.zoom },
    flash: (node, ok, t, fx, fy, kind) => { st.flash = { node, ok, t, fx, fy, kind }; if (ok) st.lock = { node, t } },
    startShot: node => { st.shot = { node, t: clockS() } }, endShot: () => { st.shot = null }, get shot() { return st.shot && { node: st.shot.node, u: clockS() - st.shot.t } },
    reset: () => { st.app = 'cctv'; st.main = st.dash = st.auto = null; st.seenLog = 0; st.lastOpened = null; st.shot = st.lock = st.flash = st.adv = st.prev = null; st.routeT = st.advT = -1; st.floats = []; st.ghostE = 100; st.ghostT = 0 }
  };
}
