// Ghost Tracker - the 3D city seen through the CCTV feeds.
// Street props (cars, buses, people, lamps, traffic lights, poles, trees...) come from the Blender street kit
// (assets/street.json, built by blender/build_street.py) and are drawn with instancing.
// Roads, buildings and their textures are generated here from the same graph as the map.
// 1 map unit = 1 m. World x = map x, world z = map y. Props face +Z; their +X is their left.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { nodes, edges, camBasis, riverY, rng, nid, COLS, ROWS } from './sim.js';
import { createPaths } from './paths.js';
import { createCrowd } from './crowd.js';
import { ROAD_W, signal, walkSignal, pedLat } from './traffic.js';

const SKIN = [0xd9b08c, 0xc69774, 0xe8c4a2, 0xb5835f, 0xa0704f];
const HAIR = [0x141210, 0x1d1714, 0x2a1f18, 0x3b2a1e, 0x0e0d0d, 0x5a4636, 0x8b8b8b];
const PANTS = [0x1c2330, 0x2a3346, 0x15181c, 0x3a3428, 0x26303a, 0x4a4a4e, 0x1d2a3d];
const CAR_COL = [0xe9ecef, 0xe9ecef, 0xb8bcc2, 0xb8bcc2, 0x1a1c20, 0x1a1c20, 0x4a4f57, 0x2a3a5c, 0x6e1c22, 0x8a8f96];
const UMB = [0x111316, 0x1d2a44, 0x7a1d2a, 0xd8d8d8, 0x2d5a3a, 0x111316];
const SHOPS = ['CAFE 24', 'GS MART', 'PHARMACY', 'NOODLE HOUSE', 'CHICKEN & BEER', 'PC ROOM', 'KARAOKE', 'BAKERY',
  'PHONE PLAZA', 'OPTICAL', 'BBQ GRILL', 'BOOKS', 'HAIR SALON', 'LAUNDRY', 'DUMPLINGS', 'FLOWERS'];
const BLADES = ['HOTEL', 'KARAOKE', 'PC BANG', 'BAR', 'CLINIC', 'ACADEMY', 'MOTEL', 'BILLIARDS'];
const NEON = ['#ff2bd6', '#00e5ff', '#ffb347', '#39ff88', '#ff4757', '#a970ff', '#fff3b0', '#4da6ff'];

function seeded(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
const R = seeded(21), pick = a => a[Math.floor(R() * a.length)];

/* ---------- geometry builder ---------- */
class Builder {
  constructor() { this.p = []; this.uv = []; this.c = null }   // c: vertex colours, only for builders that call paint()
  paint(cols) { this.c = this.c || []; for (const k of [0, 1, 2, 0, 2, 3]) this.c.push(...cols[k]) }   // one call after each quad
  tri(a, b, c, ua = [0, 0], ub = [1, 0], uc = [1, 1]) { this.p.push(...a, ...b, ...c); this.uv.push(...ua, ...ub, ...uc) }
  quad(a, b, c, d, u = [[0, 0], [1, 0], [1, 1], [0, 1]]) { this.tri(a, b, c, u[0], u[1], u[2]); this.tri(a, c, d, u[0], u[2], u[3]) }
  strip(ax, az, bx, bz, w, y) {   // flat ribbon on the ground
    const L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L * w / 2, nz = (bx - ax) / L * w / 2;
    this.quad([ax + nx, y, az + nz], [ax - nx, y, az - nz], [bx - nx, y, bz - nz], [bx + nx, y, bz + nz]);
  }
  // world = metres per texture tile: planar UVs from x/z, so overlapping pieces line up.
  // up = flat ground pieces: flip any triangle wound downward so none get back-face culled.
  geo(world, up) {
    if (up) { const p = this.p, u = this.uv; for (let i = 0; i < p.length; i += 9) {
      const ax = p[i + 3] - p[i], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], bz = p[i + 8] - p[i + 2];
      if (az * bx - ax * bz < 0) { for (let k = 0; k < 3; k++) [p[i + 3 + k], p[i + 6 + k]] = [p[i + 6 + k], p[i + 3 + k]]; const j = i / 9 * 6; [u[j + 2], u[j + 4]] = [u[j + 4], u[j + 2]]; [u[j + 3], u[j + 5]] = [u[j + 5], u[j + 3]] } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    let uv = this.uv; if (world) { uv = []; for (let i = 0; i < this.p.length; i += 3) uv.push(this.p[i] / world, this.p[i + 2] / world) }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); return g;
  }
}
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, ...o });

/* ---------- canvas textures ---------- */
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')] }
function tex(c, repeat = true) { const t = new THREE.CanvasTexture(c); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t }
function speckle(g, w, h, n, cols, size = 2) { for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; g.globalAlpha = .15 + R() * .4; const s = R() * size + .5; g.fillRect(R() * w, R() * h, s, s) } g.globalAlpha = 1 }
function asphaltTex(base) {
  const [c, g] = canvas(512, 512); g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  speckle(g, 512, 512, 9000, ['#3a3f45', '#15181b', '#4a4f55', '#0c0e10']);
  for (let i = 0; i < 7; i++) { g.fillStyle = R() < .5 ? 'rgba(10,12,14,.35)' : 'rgba(70,74,80,.18)'; g.beginPath(); g.ellipse(R() * 512, R() * 512, 20 + R() * 60, 10 + R() * 30, R() * 3, 0, 7); g.fill() }   // patches, oil
  g.strokeStyle = 'rgba(8,9,10,.6)'; g.lineWidth = 1.2;
  for (let i = 0; i < 6; i++) { let x = R() * 512, y = R() * 512; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (R() - .5) * 40; y += (R() - .5) * 40; g.lineTo(x, y) } g.stroke() }   // cracks
  return tex(c);
}
function pavingTex(a, b, tile) {
  const [c, g] = canvas(512, 512); g.fillStyle = a; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += tile) for (let x = 0; x < 512; x += tile * 2) {
    const off = (y / tile) % 2 ? tile : 0; g.fillStyle = R() < .5 ? a : b; g.globalAlpha = .6 + R() * .4; g.fillRect((x + off) % 512 + 1, y + 1, tile * 2 - 2, tile - 2);
  }
  g.globalAlpha = 1; speckle(g, 512, 512, 4000, ['#202428', '#5a5e62']); return tex(c);
}
// upper floors: 16 m wide x 14 m tall (4 bays x 4 floors). Returns {map, emissiveMap}
// 6 styles: 0 office ribbon, 1 brick villa, 2 glass curtain wall, 3 white apartment, 4 tiled shop block, 5 concrete with fins
function facadeTex(style, seed) {
  const r = seeded(seed), S = 1024, [c, g] = canvas(S, S), [e, h] = canvas(S, S);
  const base = ['#62666c', '#7a4e3e', '#384858', '#a4a49e', '#8c7f6b', '#5c6066'][style];
  g.fillStyle = base; g.fillRect(0, 0, S, S); h.fillStyle = '#000'; h.fillRect(0, 0, S, S);
  const bay = S / 4, fl = S / 4;
  if (style === 1) { g.fillStyle = 'rgba(0,0,0,.22)'; for (let y = 0; y < S; y += 10) { g.fillRect(0, y, S, 2); for (let x = (y / 10 % 2) * 12; x < S; x += 24) g.fillRect(x, y, 2, 10) } }   // brick courses
  if (style === 4) { g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2; for (let y = 0; y < S; y += 22) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke() } for (let x = 0; x < S; x += 44) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke() } }   // ceramic tiles
  if (style === 5 || style === 0) { g.strokeStyle = 'rgba(0,0,0,.2)'; g.lineWidth = 2; for (let x = 0; x < S; x += bay / 2) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke() } }   // panel joints
  speckle(g, S, S, 9000, ['rgba(0,0,0,.45)', 'rgba(255,255,255,.18)'], 2);
  for (let i = 0; i < 16; i++) { const x = r() * S, gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, 'rgba(0,0,0,.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x, 0, 6 + r() * 16, S) }   // rain streaks
  // spandrel bands between floors
  for (let f = 0; f < 4; f++) { const y = f * fl; g.fillStyle = style === 2 ? '#1b2632' : 'rgba(0,0,0,.18)'; g.fillRect(0, y, S, fl * .14); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, y + fl * .14, S, 3) }
  const warm = ['#ffd9a0', '#ffc77a', '#ffe9c8', '#fff4dc', '#ffcf9a'], cool = ['#d8ecff', '#bfe0ff', '#e8f4ff'], tv = '#7fb4ff';
  for (let f = 0; f < 4; f++) for (let b = 0; b < 4; b++) {
    const x0 = b * bay, y0 = f * fl;
    let wx, wy, ww, wh;
    if (style === 0) { wx = x0; wy = y0 + fl * .3; ww = bay; wh = fl * .5 }
    else if (style === 2) { wx = x0 + 6; wy = y0 + fl * .16; ww = bay - 12; wh = fl * .8 }
    else if (style === 5) { wx = x0 + bay * .3; wy = y0 + fl * .2; ww = bay * .4; wh = fl * .66 }
    else if (style === 3) { wx = x0 + bay * .12; wy = y0 + fl * .22; ww = bay * .76; wh = fl * .6 }
    else { wx = x0 + bay * .2; wy = y0 + fl * .25; ww = bay * .6; wh = fl * .52 }
    const on = r() < (style === 2 ? .42 : style === 5 ? .22 : .38), light = r() < .12 ? tv : style === 0 || style === 2 ? pick(cool) : pick(warm);
    // dark glass with a faint sky reflection
    const gl = g.createLinearGradient(wx, wy, wx + ww, wy + wh); gl.addColorStop(0, style === 2 ? '#22344a' : '#1a222c'); gl.addColorStop(.5, '#0a0e14'); gl.addColorStop(1, '#141b24'); g.fillStyle = gl; g.fillRect(wx, wy, ww, wh);
    if (on) {
      const gr = g.createLinearGradient(0, wy, 0, wy + wh); gr.addColorStop(0, light); gr.addColorStop(1, '#4a3420'); g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
      h.fillStyle = light; h.globalAlpha = .45 + r() * .5; h.fillRect(wx, wy, ww, wh); h.globalAlpha = 1;
      const deco = r();
      if (deco < .3) { g.fillStyle = h.fillStyle = 'rgba(0,0,0,.32)'; for (let y = wy + 6; y < wy + wh * (.4 + r() * .6); y += 8) { g.fillRect(wx, y, ww, 3); h.fillRect(wx, y, ww, 3) } }   // half-drawn blinds
      else if (deco < .6) { const cc = r() < .5 ? 'rgba(70,35,20,.7)' : 'rgba(25,35,55,.6)'; g.fillStyle = h.fillStyle = cc; const cw = ww * (.18 + r() * .25); g.fillRect(wx, wy, cw, wh); h.fillRect(wx, wy, cw, wh); g.fillRect(wx + ww - cw * .8, wy, cw * .8, wh); h.fillRect(wx + ww - cw * .8, wy, cw * .8, wh) }   // curtains
      if (r() < .2) { g.fillStyle = h.fillStyle = 'rgba(0,0,0,.75)'; const px = wx + ww * (.2 + r() * .6); g.fillRect(px, wy + wh * .42, ww * .1, wh * .58); h.fillRect(px, wy + wh * .42, ww * .1, wh * .58); g.beginPath(); g.arc(px + ww * .05, wy + wh * .36, ww * .045, 0, 7); g.fill(); h.beginPath(); h.arc(px + ww * .05, wy + wh * .36, ww * .045, 0, 7); h.fill() }   // someone inside
      if (r() < .15) { g.fillStyle = h.fillStyle = 'rgba(20,30,20,.8)'; g.fillRect(wx + ww * .05, wy + wh * .7, ww * .18, wh * .3); h.fillRect(wx + ww * .05, wy + wh * .7, ww * .18, wh * .3) }   // pot plant on the sill
    } else { g.fillStyle = 'rgba(150,175,205,.10)'; g.beginPath(); g.moveTo(wx, wy + wh); g.lineTo(wx + ww * .55, wy); g.lineTo(wx + ww * .8, wy); g.lineTo(wx + ww * .25, wy + wh); g.fill() }   // diagonal glint
    // reveal: the wall casts a shadow into the window on top and left, so it reads as set back
    if (style !== 2) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(wx, wy, ww, 7); g.fillRect(wx, wy, 6, wh); h.fillStyle = 'rgba(0,0,0,.6)'; h.fillRect(wx, wy, ww, 7); h.fillRect(wx, wy, 6, wh) }
    // frames / mullions
    const fc = style === 2 ? '#3b4a58' : style === 3 ? '#d8d8d2' : style === 1 ? '#e0ddd4' : '#14171b';
    g.strokeStyle = fc; g.lineWidth = style === 2 ? 5 : 6; g.strokeRect(wx, wy, ww, wh);
    g.beginPath(); g.moveTo(wx + ww / 2, wy); g.lineTo(wx + ww / 2, wy + wh); if (style !== 2) { g.moveTo(wx, wy + wh * .3); g.lineTo(wx + ww, wy + wh * .3) } g.lineWidth = 3; g.stroke();
    if (style === 1 || style === 4) { g.fillStyle = 'rgba(205,205,198,.85)'; g.fillRect(wx - 10, wy + wh, ww + 20, 9); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(wx - 10, wy + wh + 9, ww + 20, 8) }   // stone sills
    if (style === 1 || style === 5) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(wx + ww + 8, wy + wh * .2, 14, 10) }   // vent grille
    if (style === 4 && on && r() < .5) {   // upper-floor window lettering, very Seoul
      const col = pick(NEON); h.fillStyle = g.fillStyle = col; h.font = g.font = `700 ${Math.floor(wh * .3)}px Rajdhani, Arial, sans-serif`; g.textAlign = h.textAlign = 'center';
      const word = pick(['DENTAL', 'ACADEMY', 'PILATES', 'LAW', 'ENGLISH', 'MATH', 'CLINIC', 'TAX']);
      g.fillText(word, wx + ww / 2, wy + wh * .62); h.fillText(word, wx + ww / 2, wy + wh * .62);
    }
  }
  if (style === 5) { for (let x = 0; x < S; x += bay / 2) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, 0, 10, S); g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x + 10, 0, 3, S) } }   // fins
  if (style === 2) { g.fillStyle = '#4a5a68'; for (let x = 0; x < S; x += bay) g.fillRect(x, 0, 6, S) }   // curtain-wall mullions
  return { map: tex(c), emissiveMap: tex(e) };
}
// 2nd/3rd floor signboards: 12 lit boxes, each 512 x 96 px (8 m x 1.5 m)
const UPPER_SIGNS = ['DENTAL CLINIC', 'ENGLISH ACADEMY', 'TAEKWONDO', 'PILATES', 'REAL ESTATE', 'STUDY CAFE', 'ORIENTAL CLINIC', 'LAW OFFICE', 'PC ROOM 24H', 'KARAOKE', 'MATH ACADEMY', 'EYE CLINIC'];
function signAtlas() {
  const [c, g] = canvas(1024, 576);
  UPPER_SIGNS.forEach((t, i) => {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 96, pal = [['#f4f2ea', '#1f4fa8'], ['#1f4fa8', '#ffffff'], ['#c8202a', '#ffffff'], ['#f4f2ea', '#c8202a'], ['#123c2a', '#e8f0d8'], ['#2a2a2e', '#ffd23d']][i % 6];
    g.fillStyle = pal[0]; g.fillRect(x + 2, y + 4, 508, 88); g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 4; g.strokeRect(x + 4, y + 6, 504, 84);
    g.fillStyle = pal[1]; g.font = '700 54px Rajdhani, Arial Narrow, Arial, sans-serif'; g.textAlign = 'center'; g.fillText(t, x + 256, y + 66);
    g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x + 2, y + 70, 508, 22);
  });
  return tex(c, false);
}
function railTex() {   // balcony railing: bars with see-through gaps (alpha)
  const [c, g] = canvas(64, 64); g.clearRect(0, 0, 64, 64); g.fillStyle = '#3a3e44';
  g.fillRect(0, 0, 64, 7); g.fillRect(0, 58, 64, 6); for (let x = 2; x < 64; x += 8) g.fillRect(x, 0, 3, 64);
  return tex(c);
}
// ground floors: 8 rows, each 16 m wide (2 shops) x 4 m tall, 64 px per metre
function shopAtlas() {
  const W = 1024, RH = 256, [c, g] = canvas(W, RH * 8), [e, h] = canvas(W, RH * 8);
  g.fillStyle = '#16191d'; g.fillRect(0, 0, W, RH * 8); h.fillStyle = '#000'; h.fillRect(0, 0, W, RH * 8);
  const both = fn => { fn(g, false); fn(h, true) }, glow = [];
  for (let i = 0; i < 16; i++) {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * RH, name = SHOPS[i], open = R() < .82, sc = NEON[i % NEON.length];
    const inside = pick(['#ffe2b0', '#fff2d8', '#d8f0ff', '#ffd0a0', '#f4f8ff']);
    // wall pillars
    g.fillStyle = '#2a2d31'; g.fillRect(x, y, 512, RH); g.fillStyle = '#1b1d20'; g.fillRect(x, y, 14, RH); g.fillRect(x + 498, y, 14, RH);
    // sign band
    const lightBox = R() < .5;
    both((k, em) => {
      k.fillStyle = em ? (open ? (lightBox ? '#c8c8c8' : '#000') : '#000') : lightBox ? '#e8e6df' : '#0c0e12'; k.fillRect(x + 14, y + 6, 484, 58);
      k.font = '700 44px Rajdhani, Arial Narrow, Arial, sans-serif'; k.textAlign = 'center'; k.fillStyle = lightBox ? (em ? '#000' : sc) : (em ? (open ? sc : '#000') : sc);
      if (!lightBox && em && open) { k.shadowColor = sc; k.shadowBlur = 14 }
      k.fillText(name, x + 256, y + 50); k.shadowBlur = 0;
    });
    if (lightBox && open) { h.globalCompositeOperation = 'source-over'; h.fillStyle = 'rgba(255,255,255,.9)'; h.fillRect(x + 14, y + 6, 484, 58); h.fillStyle = '#000'; h.font = '700 44px Rajdhani, Arial Narrow, Arial, sans-serif'; h.textAlign = 'center'; h.fillText(name, x + 256, y + 50) }
    g.fillStyle = '#0a0b0d'; g.fillRect(x + 14, y + 64, 484, 8);
    if (open) {   // glass shop front, lit interior
      const gy = y + 76, gh = RH - 80;
      const gr = g.createLinearGradient(0, gy, 0, gy + gh); gr.addColorStop(0, inside); gr.addColorStop(1, '#6a5a48'); g.fillStyle = gr; g.fillRect(x + 22, gy, 468, gh);
      h.fillStyle = inside; h.globalAlpha = .85; h.fillRect(x + 22, gy, 468, gh); h.globalAlpha = 1;
      // interior: shelves or tables, people
      g.fillStyle = 'rgba(40,30,25,.55)'; h.fillStyle = 'rgba(0,0,0,.5)';
      if (/MART|PHARM|BOOK|PHONE|OPTIC|FLOW/.test(name)) for (let s = 0; s < 3; s++) { g.fillRect(x + 40, gy + 40 + s * 45, 430, 6); for (let p = 0; p < 26; p++) { const pc = NEON[(p + s) % 8]; g.fillStyle = pc; g.globalAlpha = .5; g.fillRect(x + 44 + p * 16, gy + 22 + s * 45, 10, 18); g.globalAlpha = 1 } g.fillStyle = 'rgba(40,30,25,.55)' }
      else for (let t = 0; t < 4; t++) { g.fillRect(x + 50 + t * 110, gy + gh - 60, 70, 8); h.fillRect(x + 50 + t * 110, gy + gh - 60, 70, 8) }
      for (let p = 0; p < 2 + R() * 3; p++) { const px = x + 40 + R() * 420, ph = 70 + R() * 30; g.fillStyle = h.fillStyle = 'rgba(15,12,10,.8)'; g.beginPath(); g.ellipse(px, gy + gh - ph - 10, 9, 11, 0, 0, 7); g.fill(); g.fillRect(px - 13, gy + gh - ph, 26, ph); h.fillRect(px - 13, gy + gh - ph, 26, ph) }
      // mullions + door
      g.fillStyle = '#121417'; for (const mx of [22, 150, 362, 486]) g.fillRect(x + mx, gy, 5, gh); g.fillRect(x + 22, gy, 468, 4);
      g.fillStyle = 'rgba(10,10,12,.35)'; g.fillRect(x + 200, gy + 4, 110, gh - 4); g.fillStyle = '#c8c8c8'; g.fillRect(x + 300, gy + gh * .45, 4, 30);
      g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(x + 60, gy); g.lineTo(x + 120, gy); g.lineTo(x + 40, gy + gh); g.lineTo(x + 22, gy + gh); g.fill();   // glass glint
      glow.push(inside);
    } else {   // rolling shutter
      g.fillStyle = '#4a4d50'; g.fillRect(x + 22, y + 76, 468, RH - 80); g.fillStyle = 'rgba(0,0,0,.35)'; for (let s = y + 80; s < y + RH; s += 7) g.fillRect(x + 22, s, 468, 2);
      g.strokeStyle = pick(['#ff2bd6', '#39ff88', '#4da6ff']); g.lineWidth = 5; g.globalAlpha = .6; g.beginPath(); g.moveTo(x + 80, y + 200); for (let k = 0; k < 6; k++) g.lineTo(x + 100 + k * 40, y + 150 + R() * 60); g.stroke(); g.globalAlpha = 1;
      glow.push(null);
    }
  }
  const map = tex(c), em = tex(e); return { map, emissiveMap: em, glow };
}
// what is behind the shop windows. 16 tiles of 512 x 256: back wall on top (512 x 160), floor, ceiling and side wall below it
const shopKind = name => /MART|PHARM|BOOK|PHONE|OPTIC|FLOW/.test(name) ? 'goods' : /CAFE|NOODLE|CHICKEN|BAKERY|BBQ|GRILL|DUMPL|BAR|TEA|SOUP|KIMBAP/.test(name) ? 'food' : 'service';
function roomAtlas(glow) {
  const r = seeded(404), pk = a => a[Math.floor(r() * a.length)], [c, g] = canvas(1024, 2048), GOODS = ['#b8574a', '#5b86a8', '#c9a25a', '#6f9a6a', '#8a6aa0', '#d8d0c0', '#4e6f7a', '#b07a90'];
  for (let i = 0; i < 16; i++) {
    const x = (i % 2) * 512, y = (i >> 1) * 256, light = glow[i] || '#ffe2b0', kind = shopKind(SHOPS[i]), wall = { goods: '#cfcdc6', food: pk(['#8a5f3e', '#6d4a38', '#a58a68']), service: pk(['#9aa6ae', '#b0a490', '#7f8f98']) }[kind];
    g.fillStyle = wall; g.fillRect(x, y, 512, 256);
    if (kind === 'food') { g.fillStyle = 'rgba(0,0,0,.14)'; for (let k = 0; k < 512; k += 26) g.fillRect(x + k, y, 2, 160) }   // wood panels
    if (kind === 'goods') for (let s = 0; s < 4; s++) {   // full shelves
      g.fillStyle = '#5a5650'; g.fillRect(x, y + 34 + s * 33, 512, 5);
      for (let k = 4; k < 506;) { const w = 6 + r() * 12, n = 1 + Math.floor(r() * 4), h = 14 + r() * 12; g.fillStyle = pk(GOODS); for (let j = 0; j < n && k < 506; j++) { g.fillRect(x + k, y + 34 + s * 33 - h, w - 1.5, h); k += w } k += 2 }
    }
    if (kind === 'food') {
      for (let k = 0; k < 4; k++) { g.fillStyle = '#1d1a18'; g.fillRect(x + 24 + k * 122, y + 18, 104, 46); g.fillStyle = '#e8d8b0'; for (let j = 0; j < 4; j++) { g.fillRect(x + 32 + k * 122, y + 25 + j * 9, 34 + r() * 28, 3); g.fillRect(x + 108 + k * 122, y + 25 + j * 9, 12, 3) } }   // menu boards
      g.fillStyle = '#3a2a20'; g.fillRect(x, y + 104, 512, 56); g.fillStyle = '#c8b090'; g.fillRect(x, y + 100, 512, 6);
      for (let k = 0; k < 14; k++) { g.fillStyle = pk(['#d8d8d0', '#8a9a90', '#a06a40', '#30343a']); const h = 8 + r() * 16; g.fillRect(x + 12 + k * 36, y + 100 - h, 9 + r() * 12, h) }   // counter with bottles and machines
    }
    if (kind === 'service') {
      for (let k = 0; k < 5; k++) { g.fillStyle = pk(['#2c4a62', '#6a3040', '#33503c', '#d8d0c0', '#403a58']); g.fillRect(x + 20 + k * 98, y + 20 + r() * 8, 66, 56 + r() * 20); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x + 28 + k * 98, y + 40, 40, 4); g.fillRect(x + 28 + k * 98, y + 48, 26, 3) }   // posters
      g.fillStyle = '#5d4b3b'; g.fillRect(x, y + 112, 512, 48); g.fillStyle = 'rgba(0,0,0,.3)'; for (let k = 0; k < 512; k += 64) g.fillRect(x + k, y + 112, 3, 48);
    }
    let gr = g.createLinearGradient(0, y, 0, y + 160); gr.addColorStop(0, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(0,0,0,.4)'); g.fillStyle = gr; g.fillRect(x, y, 512, 160);
    g.fillStyle = { goods: '#8f8d88', food: '#5a4232', service: '#6c665e' }[kind]; g.fillRect(x, y + 160, 256, 96);
    g.fillStyle = 'rgba(0,0,0,.16)'; for (let a = 0; a < 8; a++) for (let b = 0; b < 3; b++) if ((a + b) % 2) g.fillRect(x + a * 32, y + 160 + b * 32, 32, 32);   // floor tiles
    g.fillStyle = '#b8b4aa'; g.fillRect(x + 256, y + 160, 128, 96); g.fillStyle = '#ffffff'; for (let k = 0; k < 3; k++) g.fillRect(x + 270 + k * 40, y + 172, 16, 72);   // ceiling lights
    g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x + 384, y + 160, 128, 96);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = light; g.fillRect(x, y, 512, 256); g.globalCompositeOperation = 'source-over';
  }
  return tex(c, false);
}
// furniture and people standing inside, cut out with alpha. 12 tiles of 512 x 170: rows 0-1 food, 2-3 goods, 4-5 service
function insideAtlas() {
  const r = seeded(77), pk = a => a[Math.floor(r() * a.length)], [c, g] = canvas(1024, 1024), TOP = ['#4a5058', '#5c4a40', '#3c4a44', '#6a6660', '#444054', '#585c50'];
  const person = (x, base, sit) => {
    const t = pk(TOP), H = sit ? 78 : 118, w = 30;
    if (!sit) { g.fillStyle = '#23262c'; g.fillRect(x - 11, base - 56, 9, 56); g.fillRect(x + 2, base - 56, 9, 56) }
    g.fillStyle = t; g.beginPath(); g.roundRect(x - w / 2, base - H + 22, w, sit ? 48 : 46, 8); g.fill(); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + 6, base - H + 26, 8, 38);
    g.fillStyle = pk(['#d8ab88', '#c8987a', '#e0b898']); g.beginPath(); g.arc(x, base - H + 10, 10, 0, 7); g.fill(); g.fillStyle = pk(['#1c1614', '#2c201a', '#3a2a20']); g.beginPath(); g.arc(x, base - H + 7, 11, 3.1, 6.4); g.fill();
  };
  for (let i = 0; i < 12; i++) {
    const x = (i % 2) * 512, y = (i >> 1) * 170, b = y + 170; g.save(); g.beginPath(); g.rect(x + 1, y + 1, 510, 168); g.clip();
    if (i < 4) for (let k = 0; k < 3; k++) {   // tables with guests
      const tx = x + 90 + k * 165; if (r() < .8) person(tx - 46, b - 12, true); if (r() < .7) person(tx + 46, b - 12, true);
      g.fillStyle = '#3b2c22'; g.fillRect(tx - 4, b - 46, 8, 46); g.fillStyle = '#a07a54'; g.fillRect(tx - 40, b - 52, 80, 7); g.fillStyle = '#e8e4da'; g.fillRect(tx - 22, b - 60, 10, 8); g.fillRect(tx + 12, b - 58, 14, 6); g.fillStyle = '#2a201a'; g.fillRect(tx - 62, b - 34, 26, 34); g.fillRect(tx + 36, b - 34, 26, 34);
    } else if (i < 8) {   // low shelves with shoppers behind
      person(x + 90 + r() * 120, b - 4); if (r() < .7) person(x + 330 + r() * 120, b - 4);
      for (let k = 0; k < 2; k++) { const sx = x + 24 + k * 250; g.fillStyle = '#77736b'; g.fillRect(sx, b - 70, 210, 70); for (let s = 0; s < 3; s++) for (let q = 0; q < 15; q++) { g.fillStyle = pk(['#b8574a', '#5b86a8', '#c9a25a', '#6f9a6a', '#8a6aa0', '#d8d0c0']); g.fillRect(sx + 4 + q * 13.6, b - 66 + s * 22, 11, 16) } }
    } else {   // counter, clerk and people waiting
      person(x + 120, b - 26); g.fillStyle = '#5f4c3c'; g.fillRect(x + 40, b - 58, 190, 58); g.fillStyle = '#c8bca8'; g.fillRect(x + 34, b - 62, 202, 6); g.fillStyle = '#22262c'; g.fillRect(x + 160, b - 86, 34, 24);
      person(x + 300 + r() * 40, b - 2); if (r() < .6) person(x + 410 + r() * 50, b - 2);
    }
    g.restore();
  }
  return tex(c, false);
}
// the glass itself: frames, a door, stickers and a faint reflection. 4 tiles of 512 x 180
function glassAtlas() {
  const r = seeded(9), [c, g] = canvas(1024, 512);
  for (let i = 0; i < 4; i++) {
    const x = (i % 2) * 512, y = (i >> 1) * 256, H = 256, d = [70, 200, 330, 200][i];
    const gr = g.createLinearGradient(x, y, x, y + H); gr.addColorStop(0, 'rgba(120,150,190,.16)'); gr.addColorStop(.5, 'rgba(60,80,110,.05)'); gr.addColorStop(1, 'rgba(20,26,40,.25)'); g.fillStyle = gr; g.fillRect(x, y, 512, H);
    g.fillStyle = 'rgba(190,215,245,.12)'; for (const k of [40, 95, 380]) { g.beginPath(); g.moveTo(x + k + 60, y); g.lineTo(x + k + 60 + (k === 95 ? 14 : 38), y); g.lineTo(x + k + (k === 95 ? 14 : 38), y + H); g.lineTo(x + k, y + H); g.fill() }
    g.fillStyle = '#15181c'; g.fillRect(x, y, 512, 8); g.fillRect(x, y + H - 18, 512, 18); for (const k of [0, d - 5, d + 113, 506]) g.fillRect(x + k, y, 7, H); g.fillRect(x + d, y + 44, 116, 6);
    g.fillStyle = '#15181c'; g.fillRect(x + (d < 200 ? 330 : 100), y, 5, H);
    g.fillStyle = '#c9ccd0'; g.fillRect(x + d + 98, y + 116, 5, 52);   // door handle
    g.fillStyle = ['rgba(240,240,235,.75)', 'rgba(230,205,120,.75)', 'rgba(200,225,240,.7)', 'rgba(240,240,235,.75)'][i]; g.font = '700 19px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('OPEN', x + d + 58, y + 104);
    for (let k = 0; k < 3; k++) { const px = x + (d < 200 ? 220 : 30) + k * 52; if (r() < .75) { g.fillStyle = ['rgba(225,220,205,.9)', 'rgba(150,60,55,.85)', 'rgba(60,95,130,.85)'][Math.floor(r() * 3)]; g.fillRect(px, y + 130, 34, 46); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(px + 5, y + 138, 24, 3); g.fillRect(px + 5, y + 146, 18, 3) } }   // posters on the glass
  }
  return tex(c, false);
}
// street entrance of the upper floors: lit stairwell, name plates, intercom. 2 tiles of 256 x 384
function entranceTex() {
  const [c, g] = canvas(512, 384);
  for (let i = 0; i < 2; i++) {
    const x = i * 256, lit = i ? '#dfe8ea' : '#ffd9a0';
    g.fillStyle = i ? '#4b4640' : '#38302c'; g.fillRect(x, 0, 256, 384); g.fillStyle = 'rgba(255,255,255,.06)'; for (let y = 0; y < 384; y += 32) g.fillRect(x, y, 256, 2);
    const gr = g.createLinearGradient(0, 90, 0, 384); gr.addColorStop(0, lit); gr.addColorStop(1, '#5a4a3a'); g.fillStyle = gr; g.fillRect(x + 62, 96, 132, 288);
    for (let k = 0; k < 9; k++) { g.fillStyle = `rgba(30,24,20,${.18 + k * .05})`; const w = 100 - k * 5; g.fillRect(x + 128 - w / 2, 340 - k * 17, w, 8) }   // stairs going up
    g.fillStyle = '#1b1d20'; g.fillRect(x + 56, 90, 144, 8); g.fillRect(x + 56, 90, 8, 294); g.fillRect(x + 192, 90, 8, 294); g.fillRect(x + 125, 98, 6, 286);
    g.fillStyle = '#d8d4c8'; g.fillRect(x + 206, 150, 40, 110); g.fillStyle = '#2a3038'; for (let k = 0; k < 6; k++) g.fillRect(x + 211, 157 + k * 17, 30, 9);   // floor directory
    g.fillStyle = '#9aa0a6'; g.fillRect(x + 22, 190, 20, 32); g.fillStyle = '#101214'; g.fillRect(x + 26, 195, 12, 9);
    g.fillStyle = '#e9e4d6'; g.font = '700 27px Arial, sans-serif'; g.textAlign = 'center'; g.fillText(i ? 'SEORIM BLDG' : 'HANA VILLA', x + 128, 58);
  }
  return tex(c, false);
}
function bladeAtlas() {   // 8 vertical signs, each 64 x 512 px
  const [c, g] = canvas(512, 512);
  BLADES.forEach((w, i) => {
    const x = i * 64, col = NEON[(i * 3) % 8];
    g.fillStyle = '#0b0c10'; g.fillRect(x, 0, 64, 512); g.strokeStyle = col; g.lineWidth = 4; g.strokeRect(x + 4, 4, 56, 504);
    g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 10; g.font = '700 46px Rajdhani, Arial Narrow, Arial, sans-serif'; g.textAlign = 'center';
    const L = w.replace(' ', '').split(''), step = Math.min(60, 470 / L.length);
    L.forEach((ch, k) => g.fillText(ch, x + 32, 50 + k * step + (470 - step * L.length) / 2)); g.shadowBlur = 0;
  });
  return tex(c, false);
}
function billboardTex() {   // 2 x 2 rooftop LED ads
  const [c, g] = canvas(1024, 512), ads = [['NEON COLA', '#ff2bd6', '#2a0a2a'], ['SKY TELECOM 6G', '#00e5ff', '#041a2a'], ['HAN RIVER BANK', '#ffb347', '#2a1a04'], ['K-POP LIVE TONIGHT', '#39ff88', '#05210f']];
  ads.forEach(([t, a, b], i) => {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 256, gr = g.createLinearGradient(x, y, x + 512, y + 256); gr.addColorStop(0, b); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(x, y, 512, 256);
    g.fillStyle = a; g.globalAlpha = .25; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(x + 380 + k * 8, y + 128, 120 - k * 18, 0, 7); g.fill() } g.globalAlpha = 1;
    g.font = '700 56px Rajdhani, Arial, sans-serif'; g.fillStyle = '#fff'; g.shadowColor = a; g.shadowBlur = 20; g.fillText(t, x + 30, y + 150); g.shadowBlur = 0;
    g.fillStyle = a; g.fillRect(x + 30, y + 170, 200, 6);
  });
  return tex(c, false);
}
// far skyline: mostly dark glass, a few small lit windows (24 m per tile)
function awningTex() {   // 4 striped canvas awnings stacked in rows
  const [c, g] = canvas(128, 256), cols = [['#7a1d22', '#d8d4cc'], ['#1d4a3a', '#d8d4cc'], ['#22355e', '#c8c4bc'], ['#b0601a', '#e0d8c8']];
  cols.forEach((p, i) => { for (let x = 0; x < 128; x += 16) { g.fillStyle = p[(x / 16) % 2]; g.fillRect(x, i * 64, 16, 64) } g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, i * 64 + 54, 128, 10) });
  speckle(g, 128, 256, 600, ['rgba(0,0,0,.4)', 'rgba(255,255,255,.15)'], 1); return tex(c, false);
}
function farTex() {
  const [c, g] = canvas(256, 256), [e, h] = canvas(256, 256); g.fillStyle = '#20262e'; g.fillRect(0, 0, 256, 256); h.fillStyle = '#000'; h.fillRect(0, 0, 256, 256);
  for (let y = 4; y < 256; y += 32) for (let x = 4; x < 256; x += 32) { const on = R() < .2, cc = R() < .6 ? '#ffd9a0' : '#cfe6ff'; g.fillStyle = on ? cc : '#151a20'; g.fillRect(x, y, 22, 18); if (on) { h.fillStyle = cc; h.globalAlpha = .3 + R() * .5; h.fillRect(x, y, 22, 18); h.globalAlpha = 1 } }
  farTex.e = tex(e); return tex(c);
}
function glowTex(inner = 'rgba(255,255,255,.9)', mid = 'rgba(255,255,255,.25)') {
  const [c, g] = canvas(128, 128), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, inner); gr.addColorStop(.45, mid); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return tex(c, false);
}

/* ---------- Blender kit -> instanced meshes ---------- */
function makeKit(root) {
  root.updateMatrixWorld(true);
  const props = {}; root.traverse(o => { if (o.name.startsWith('P_')) props[o.name.slice(2)] = o });
  const cache = {};
  return name => cache[name] || (cache[name] = (() => {
    const r = props[name]; if (!r) throw new Error('street kit is missing ' + name);
    const inv = r.matrixWorld.clone().invert(), by = new Map();
    r.traverse(o => {
      if (!o.isMesh) return;
      const g = o.geometry.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld));
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      const g2 = g.index ? g.toNonIndexed() : g, mt = o.material;
      // plain matte parts share one vertex-coloured mesh: fewer draw calls per prop
      const matte = !/_Tint$|^Sig/.test(mt.name) && mt.roughness >= .5 && mt.metalness <= .3 && !(mt.emissive.r + mt.emissive.g + mt.emissive.b), key = matte ? 'Matte' : mt.name;
      if (matte) { const n = g2.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) mt.color.toArray(c, i * 3); g2.setAttribute('color', new THREE.BufferAttribute(c, 3)) }
      if (!by.has(key)) by.set(key, { src: matte ? MATTE : mt, geos: [] }); by.get(key).geos.push(g2);
    });
    return [...by.entries()].map(([key, v]) => ({ name: key, geo: mergeGeometries(v.geos), mat: fixMat(v.src) }));
  })());
}
const MATTE = new THREE.MeshStandardMaterial({ name: 'Matte', roughness: .8, vertexColors: true });
function fixMat(src) {
  if (src === MATTE) return MATTE.clone();
  if (/^Sig/.test(src.name)) return new THREE.MeshBasicMaterial({ color: 0xffffff, name: src.name });   // signal lenses: colour set per instance
  const m = new THREE.MeshStandardMaterial({ name: src.name, color: src.color, roughness: src.roughness, metalness: src.metalness, emissive: src.emissive, emissiveIntensity: src.emissiveIntensity });
  if (/_Tint$/.test(src.name)) m.color.set(0xffffff);
  if (/Glass/.test(src.name)) { m.envMapIntensity = 1.6 }
  return m;
}
// Instanced props. Dynamic ones (cars, people, signals) are one InstancedMesh per material, refilled every frame.
// Static ones are split into map cells, so a CCTV camera only draws the cells in its view; `small` props
// (bollards, AC units, rails...) are also dropped beyond SMALL_DIST, where they would be a pixel or less.
const CELL = 330, SMALL_DIST = 240;
class Inst {
  constructor(scene, parts, max, dynamic, small) {
    this.scene = scene; this.parts = parts; this.max = max; this.n = 0; this.dynamic = dynamic; this.small = small;
    if (dynamic) {
      this.meshes = parts.map(p => { const m = new THREE.InstancedMesh(p.geo, p.mat, max); m.name = p.name; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; scene.add(m); return m });
      this.by = Object.fromEntries(this.meshes.map(m => [m.name, m]));
    } else this.entries = [];
  }
  add(m4) {
    if (this.n >= this.max) return -1;
    if (this.dynamic) { for (const m of this.meshes) m.setMatrixAt(this.n, m4) } else this.entries.push({ m: m4.clone(), c: null });
    return this.n++;
  }
  tint(i, name, c) {
    if (i < 0) return;
    if (this.dynamic) { const m = this.by[name]; if (m) m.setColorAt(i, c) } else { const e = this.entries[i]; (e.c || (e.c = {}))[name] = c.clone() }
  }
  done() {
    if (this.dynamic) { for (const m of this.meshes) { m.count = this.n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true } return }
    const cells = new Map();
    const cellOf = this.max >= 150 ? (v => Math.floor(v / CELL)) : (() => 0);   // rare props stay one draw call
    for (const e of this.entries) { const k = cellOf(e.m.elements[12]) + ',' + cellOf(e.m.elements[14]); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(e) }
    const white = new THREE.Color(1, 1, 1);
    for (const [k, list] of cells) {
      const [cx, cz] = this.max >= 150 ? k.split(',').map(v => (+v + .5) * CELL) : [500, 300];
      for (const p of this.parts) {
        const m = new THREE.InstancedMesh(p.geo, p.mat, list.length); m.name = p.name;
        const tinted = list.some(e => e.c && e.c[p.name]);
        list.forEach((e, i) => { m.setMatrixAt(i, e.m); if (tinted) m.setColorAt(i, (e.c && e.c[p.name]) || white) });
        m.computeBoundingSphere(); this.scene.add(m); Inst.chunks.push({ mesh: m, x: cx, z: cz, small: this.small && this.max >= 150 });
      }
    }
    this.entries = null;
  }
}
Inst.chunks = [];
const O3 = new THREE.Object3D();
const place = (x, y, z, yaw = 0, s = 1) => { O3.position.set(x, y, z); O3.rotation.set(0, yaw, 0); O3.scale.setScalar(s); O3.updateMatrix(); return O3.matrix };
// plain (non-instanced) copy of a kit prop, with its own materials so it can be recoloured/animated
function clone(parts, tint) { const g = new THREE.Group(); for (const p of parts) { const m = new THREE.Mesh(p.geo, p.mat.clone()); m.name = p.name; if (tint && tint[p.name] != null) m.material.color.set(tint[p.name]); g.add(m) } return g }

/* ================================================================ */
export function createCity(kitRoot) {
  const kit = makeKit(kitRoot); Inst.chunks = [];
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b1018'); scene.fog = new THREE.FogExp2('#141a22', .0058);
  scene.add(new THREE.HemisphereLight(0x8a9ac0, 0x2a2018, 1.15));
  const moon = new THREE.DirectionalLight(0x9ab0ff, .55); moon.position.set(300, 260, -200); scene.add(moon);
  scene.environmentIntensity = .55;
  const col = new THREE.Color();

  /* ---- sky dome: light-polluted horizon ---- */
  const skyGeo = new THREE.SphereGeometry(560, 24, 12), sc = [];
  for (let i = 0; i < skyGeo.attributes.position.count; i++) { const y = skyGeo.attributes.position.getY(i) / 560, k = Math.max(0, y); col.set('#0a0f1a').lerp(new THREE.Color('#4a3428'), Math.pow(1 - k, 6)); sc.push(col.r, col.g, col.b) }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })); sky.renderOrder = -1; scene.add(sky);

  /* ---- ground, river, parks ---- */
  const paveMat = std(0xffffff, { map: pavingTex('#5a5c5e', '#4c4e52', 16), roughness: .7 });
  const walkMat = std(0xffffff, { map: pavingTex('#6a5a52', '#5a5048', 12), roughness: .6 });
  const top = x => riverY(x) - 24, bot = x => riverY(x) + 24, X0 = -500, X1 = 1500;
  const land = new Builder(), bank = new Builder(), park = new Builder();
  for (let x = X0; x < X1; x += 10) {
    land.quad([x, 0, -500], [x, 0, top(x) - 16], [x + 10, 0, top(x + 10) - 16], [x + 10, 0, -500]);
    land.quad([x, 0, bot(x) + 14], [x, 0, 1100], [x + 10, 0, 1100], [x + 10, 0, bot(x + 10) + 14]);
    // stepped concrete revetment down to the water, like the Han River banks
    for (const [y0, y1, d0, d1] of [[0, -.7, 0, 0], [-.7, -.7, 0, 1.4], [-.7, -1.5, 1.4, 1.4], [-1.5, -1.5, 1.4, 2.6], [-1.5, -2.6, 2.6, 2.6]]) {
      bank.quad([x, y0, top(x) + d0], [x, y1, top(x) + d1], [x + 10, y1, top(x + 10) + d1], [x + 10, y0, top(x + 10) + d0]);
      bank.quad([x + 10, y0, bot(x + 10) - d0], [x + 10, y1, bot(x + 10) - d1], [x, y1, bot(x) - d1], [x, y0, bot(x) - d0]);
    }
    park.quad([x, 0, top(x) - 16], [x, 0, top(x)], [x + 10, 0, top(x + 10)], [x + 10, 0, top(x + 10) - 16]);
    park.quad([x, 0, bot(x)], [x, 0, bot(x) + 14], [x + 10, 0, bot(x + 10) + 14], [x + 10, 0, bot(x + 10)]);
  }
  const bikeP = new Builder(), walkP = new Builder(), pathLine = new Builder();
  const bridgeX = edges.filter(e => e.type === 'road' && Math.abs(nodes[e.a].r - nodes[e.b].r) === 1 && Math.min(nodes[e.a].r, nodes[e.b].r) === 2).map(e => (nodes[e.a].x + nodes[e.b].x) / 2);
  for (let x = X0; x < X1; x += 10) for (const [f, sg] of [[top, -1], [bot, 1]]) {
    if (bridgeX.some(bx => x + 10 > bx - 9 && x < bx + 9)) continue;   // paths pass under the bridges
    const wd = sg < 0 ? 16 : 14, bc = sg * wd * .45, wc = sg * wd * .8, P2 = (xx, o) => [xx, f(xx) + o];
    for (const [B, o, w] of [[bikeP, bc, 3.2], [walkP, wc, 2.2]]) { const a = P2(x, o), b = P2(x + 10, o); B.strip(a[0], a[1], b[0], b[1], w, .04) }
    if ((x / 10) % 2 === 0) { const a = P2(x, bc), b = P2(x + 5, bc); pathLine.strip(a[0], a[1], b[0], b[1], .12, .05) }
  }
  scene.add(new THREE.Mesh(bikeP.geo(0, true), std(0x5a3a36, { roughness: .5 })), new THREE.Mesh(walkP.geo(4, true), walkMat), new THREE.Mesh(pathLine.geo(0, true), std(0xe0b440, { emissive: 0x201808 })));
  scene.add(new THREE.Mesh(land.geo(8, true), paveMat), new THREE.Mesh(bank.geo(), std(0x4a4e52, { side: THREE.DoubleSide })), new THREE.Mesh(park.geo(0, true), std(0x1c3322)));
  // water: rain-pocked ripples, a fresnel sheen of the orange city sky, and fog to match the scene
  const waterMat = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, fogC: { value: new THREE.Color('#141a22') } },
    vertexShader: 'varying vec3 vW; varying float vD; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vec4 mv = viewMatrix * w; vD = -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform float uT; uniform vec3 fogC; varying vec3 vW; varying float vD;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        vec2 p = vW.xz;
        float r = n(p * .35 + vec2(uT * .25, uT * .1)) * .6 + n(p * 1.3 - vec2(uT * .5, -uT * .3)) * .4;   // swell
        vec2 c = floor(p * .7); float ph = fract(h(c) + uT * .9); float ring = smoothstep(.06, .0, abs(length(fract(p * .7) - .5) - ph * .45)) * (1. - ph);   // rain rings
        vec3 V = normalize(cameraPosition - vW); float fr = pow(1. - max(V.y, 0.), 3.);
        vec3 col = mix(vec3(.003, .006, .011), vec3(.02, .016, .017), fr) + r * .005 + ring * .009;   // linear values
        float fog = 1. - exp(-pow(.0058 * vD, 2.)); gl_FragColor = vec4(mix(col, fogC, fog), 1.);
      }` });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, 140, 1, 1).rotateX(-Math.PI / 2), waterMat);
  water.position.set((X0 + X1) / 2, -1.3, 310); scene.add(water);
  // long wobbling reflections of the lights on both banks
  const refl = [], RC = ['#ffc880', '#ffc880', '#ffe0b0', '#ff2bd6', '#00e5ff', '#ffb347', '#a970ff', '#fff3b0'];
  for (let x = X0 + 300; x < X1 - 300; x += 5 + R() * 9) for (const sg of [-1, 1]) if (R() < .55) refl.push({ x, z: (sg < 0 ? top(x) + 2.8 : bot(x) - 2.8), sg, len: 10 + R() * 26, w: .8 + R() * 1.8, col: pick(RC) });
  // bridge rail lights shine on the water too
  const bridgeLights = [];
  for (const e of edges) { const A = nodes[e.a], B = nodes[e.b]; if (e.type !== 'road' || !(A.r === 2 && B.r === 3 || A.r === 3 && B.r === 2)) continue;
    const L = Math.hypot(B.x - A.x, B.y - A.y), dx = (B.x - A.x) / L, dz = (B.y - A.y) / L;
    for (let d = 0; d < L; d += 4) { const x = A.x + dx * d, z = A.y + dz * d; if (z < top(x) - 1 || z > bot(x) + 1) continue;
      for (const sg of [-1, 1]) { const lx = x - dz * sg * (ROAD_W.road / 2 + .35), lz = z + dx * sg * (ROAD_W.road / 2 + .35); bridgeLights.push([lx, lz]); if (z > top(x) + 2 && z < bot(x) - 2 && (d / 4) % 2 === 0) refl.push({ x: lx, z: lz, sg: -1, len: 6 + R() * 6, w: .5, col: '#ffe6b8' }) } } }
  const reflMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 } },
    vertexShader: `attribute vec3 aCol; attribute float aSeed; varying vec2 vUv; varying vec3 vC; varying float vS;
      void main(){ vUv = uv; vC = aCol; vS = aSeed;
        // a reflection always runs from the light toward whoever is looking: turn the streak to face this camera
        vec3 o = (modelMatrix * instanceMatrix[3]).xyz; float w = length(instanceMatrix[0].xyz), len = length(instanceMatrix[2].xyz);
        vec2 d = normalize(cameraPosition.xz - o.xz), pp = vec2(-d.y, d.x);
        vec2 xz = o.xz + pp * position.x * w + d * position.z * len;
        gl_Position = projectionMatrix * viewMatrix * vec4(xz.x, o.y, xz.y, 1.); }`,
    fragmentShader: 'uniform float uT; varying vec2 vUv; varying vec3 vC; varying float vS; void main(){ float x = abs(vUv.x - .5) * 2.; float band = .55 + .45 * sin(vUv.y * 46. + uT * 3. + vS * 20.) * sin(vUv.y * 13. - uT * 1.7 + vS * 7.); float a = (1. - x * x) * pow(vUv.y, 1.5) * band * .9; gl_FragColor = vec4(vC * a, 1.); }' });
  const reflGeo = new THREE.PlaneGeometry(1, 1).translate(0, -.5, 0).rotateX(-Math.PI / 2);
  const rcol = new Float32Array(refl.length * 3), rseed = new Float32Array(refl.length);
  const reflM = new THREE.InstancedMesh(reflGeo, reflMat, refl.length);
  refl.forEach((q, k) => { O3.position.set(q.x, -1.25, q.z); O3.rotation.set(0, q.sg < 0 ? 0 : Math.PI, 0); O3.scale.set(q.w, 1, q.len); O3.updateMatrix(); reflM.setMatrixAt(k, O3.matrix); col.set(q.col); rcol.set([col.r, col.g, col.b], k * 3); rseed[k] = R() });
  reflGeo.setAttribute('aCol', new THREE.InstancedBufferAttribute(rcol, 3)); reflGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(rseed, 1));
  reflM.computeBoundingSphere(); scene.add(reflM);

  /* ---- roads ---- */
  const surf = edges.filter(e => e.type === 'alley' || e.type === 'road' || e.type === 'hwy');
  const jr = n => Math.max(4, ...surf.filter(e => e.a === n.id || e.b === n.id).map(e => ROAD_W[e.type] / 2)) + 1.5;   // junction radius
  const asph = new Builder(), alleyB = new Builder(), walk = new Builder(), curb = new Builder(), yellow = new Builder(), white = new Builder(), bump = new Builder();
  const segs = [];   // per edge frames, reused for furniture
  for (const e of surf) {
    const A = nodes[e.a], Bn = nodes[e.b], w = ROAD_W[e.type], L = e.len, dx = (Bn.x - A.x) / L, dz = (Bn.y - A.y) / L, rx = -dz, rz = dx;
    const ra = jr(A), rb = jr(Bn), P = (s, o) => [A.x + dx * s + rx * o, A.y + dz * s + rz * o];
    segs.push({ e, A, Bn, w, L, dx, dz, rx, rz, ra, rb, P });
    (e.type === 'alley' ? alleyB : asph).strip(A.x, A.y, Bn.x, Bn.y, w, .03);
    const ln = (s0, s1, o, wd, b, y = .045) => { const p = P(s0, o), q = P(s1, o); b.strip(p[0], p[1], q[0], q[1], wd, y) };
    if (e.type === 'alley') {
      for (const o of [-w / 2 + .3, w / 2 - .3]) ln(ra, L - rb, o, .14, white);
      if (L > 50) { const s = L / 2; const p = P(s, -w / 2), q = P(s, w / 2); bump.strip(p[0], p[1], q[0], q[1], .9, .09) }
      continue;
    }
    // raised sidewalks with curbs on roads and highways
    const sw = e.type === 'hwy' ? 3 : 6.5;
    for (const sg of [-1, 1]) {
      const o0 = sg * w / 2, o1 = sg * (w / 2 + sw), a0 = P(ra, o0), b0 = P(L - rb, o0), a1 = P(ra, o1), b1 = P(L - rb, o1);
      const wq = sg > 0 ? [[a0[0], .16, a0[1]], [b0[0], .16, b0[1]], [b1[0], .16, b1[1]], [a1[0], .16, a1[1]]] : [[a1[0], .16, a1[1]], [b1[0], .16, b1[1]], [b0[0], .16, b0[1]], [a0[0], .16, a0[1]]];
      walk.quad(...wq);
      const c0 = P(ra, o0 + sg * .25), c1 = P(L - rb, o0 + sg * .25);
      curb.strip(c0[0], c0[1], c1[0], c1[1], .5, .17);
      if (sg > 0) curb.quad([b0[0], .03, b0[1]], [a0[0], .03, a0[1]], [a0[0], .17, a0[1]], [b0[0], .17, b0[1]]);
      else curb.quad([a0[0], .03, a0[1]], [b0[0], .03, b0[1]], [b0[0], .17, b0[1]], [a0[0], .17, a0[1]]);
    }
    // markings: double yellow centre, white edges, lane dashes, stop lines, zebra crossings
    for (const o of [-.18, .18]) ln(ra + 4, L - rb - 4, o, .14, yellow);
    for (const o of [-w / 2 + .35, w / 2 - .35]) ln(ra + 4, L - rb - 4, o, .14, white);
    if (e.type === 'hwy') for (const o of [-3.5, 3.5]) for (let s = ra + 6; s < L - rb - 6; s += 12) ln(s, s + 6, o, .14, white);
    for (const [s0, dir] of [[ra, 1], [L - rb, -1]]) {
      for (let k = -w / 2 + .6; k < w / 2 - .4; k += 1.2) ln(s0 + dir * .5, s0 + dir * 3.5, k, .6, white, .046);
      const sl = s0 + dir * 4.4, p1 = P(sl, dir > 0 ? -w / 2 : 0), q1 = P(sl, dir > 0 ? 0 : w / 2); white.strip(p1[0], p1[1], q1[0], q1[1], .45, .046);
    }
  }
  for (const n of nodes) { const r = jr(n), N = 16, B = surf.some(e => (e.a === n.id || e.b === n.id) && e.type !== 'alley') ? asph : alleyB; for (let i = 0; i < N; i++) { const a = i / N * 6.283, b = (i + 1) / N * 6.283; B.tri([n.x, .035, n.y], [n.x + Math.cos(b) * r, .035, n.y + Math.sin(b) * r], [n.x + Math.cos(a) * r, .035, n.y + Math.sin(a) * r]) } }
  const roadMat = std(0xffffff, { map: asphaltTex('#24272b'), roughness: .42, metalness: .15 });
  scene.add(new THREE.Mesh(asph.geo(9, true), roadMat), new THREE.Mesh(alleyB.geo(7, true), std(0xffffff, { map: asphaltTex('#30333a'), roughness: .5, metalness: .1 })));
  scene.add(new THREE.Mesh(walk.geo(5, true), walkMat), new THREE.Mesh(curb.geo(), std(0x8a8c8e, { side: THREE.DoubleSide })));
  scene.add(new THREE.Mesh(yellow.geo(0, true), std(0xe0b440, { emissive: 0x2a2008, roughness: .5 })), new THREE.Mesh(white.geo(0, true), std(0xd8dde0, { emissive: 0x1a1c1e, roughness: .5 })));
  scene.add(new THREE.Mesh(bump.geo(0, true), std(0xe0b440, { emissive: 0x201808 })));
  // puddles: glossy dark patches that pick up the neon from the environment map
  const puddle = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: .08, metalness: .9, envMapIntensity: 1.4 }), 900);
  let pn = 0;
  for (const s of segs) for (let k = 0; k < s.L / 30; k++) { const p = s.P(s.ra + R() * (s.L - s.ra - s.rb), (R() - .5) * s.w * .9); O3.position.set(p[0], .05, p[1]); O3.rotation.set(0, R() * 3, 0); O3.scale.set(.4 + R() * 1.1, 1, .25 + R() * .6); O3.updateMatrix(); if (pn < 900) puddle.setMatrixAt(pn++, O3.matrix) }
  puddle.count = pn; puddle.computeBoundingSphere(); scene.add(puddle);
  // bridge rails / highway barriers
  const rails = new Builder();
  for (const s of segs) {
    const bridge = s.A.r === 2 && s.Bn.r === 3 || s.A.r === 3 && s.Bn.r === 2; if (s.e.type !== 'hwy' && !bridge) continue;
    const o = s.w / 2 + (s.e.type === 'hwy' ? 3.2 : .3);
    for (const sg of [-1, 1]) { const a = s.P(s.ra, o * sg), b = s.P(s.L - s.rb, o * sg); rails.quad([a[0], .1, a[1]], [b[0], .1, b[1]], [b[0], 1.1, b[1]], [a[0], 1.1, a[1]]) }
  }
  scene.add(new THREE.Mesh(rails.geo(), std(0x8a9096, { side: THREE.DoubleSide, roughness: .5, metalness: .4 })));

  /* ---- buildings ----
     Same blocks, split and heights as the sim (same seed), but each side is set back by the street it faces:
     narrow alleys get buildings close to the kerb like real Seoul back streets. */
  const blocks = [];
  { const br = rng(5), etype = (u, v) => { const e = surf.find(e => e.a === u && e.b === v || e.a === v && e.b === u); return e ? e.type : null };
    const MG = { alley: 6.2, road: 12, hwy: 12 }, mg = (u, v) => MG[etype(u, v)] || 4;
    for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS - 1; c++) {
      if (r === 2) continue;
      const ia = nid(c, r), ib = nid(c + 1, r), id = nid(c, r + 1), ie = nid(c + 1, r + 1), a = nodes[ia], b = nodes[ib], d = nodes[id], e = nodes[ie];
      const mT = mg(ia, ib), mR = mg(ib, ie), mB = mg(id, ie), mL = mg(ia, id);
      split([[a.x + mL, a.y + mT], [b.x - mR, b.y + mT], [e.x - mR, e.y - mB], [d.x + mL, d.y - mB]], 2 + Math.floor(br() * 2), () => { const h = 10 + br() * 30; br(); br(); return h });
    }
    // outer ring of buildings so cameras on the city edge do not look into empty space
    const fr = rng(77), fh = () => 12 + fr() * 24, D = 34;
    for (let c = 0; c < COLS - 1; c++) for (const r of [0, ROWS - 1]) {
      const a = nodes[nid(c, r)], b = nodes[nid(c + 1, r)], m = mg(a.id, b.id) , sg = r ? 1 : -1;
      const near = [[a.x + 5, a.y + sg * m], [b.x - 5, b.y + sg * m]], far = [[a.x + 5, a.y + sg * (m + D)], [b.x - 5, b.y + sg * (m + D)]];
      split(r ? [near[0], near[1], far[1], far[0]] : [far[0], far[1], near[1], near[0]], 2 + Math.floor(fr() * 2), fh);
    }
    for (let r = 0; r < ROWS - 1; r++) for (const c of [0, COLS - 1]) {
      if (r === 2) continue;
      const a = nodes[nid(c, r)], d = nodes[nid(c, r + 1)], m = mg(a.id, d.id), sg = c ? 1 : -1;
      const TLn = [a.x + sg * m, a.y + 5], BLn = [d.x + sg * m, d.y - 5], TLf = [a.x + sg * (m + D), a.y + 5], BLf = [d.x + sg * (m + D), d.y - 5];
      // keep the same clockwise winding as the inner blocks, first edge along the street
      split(c ? [TLf, BLf, BLn, TLn] : [BLf, TLf, TLn, BLn], 2 + Math.floor(fr() * 2), fh);
    }
    function split(ring, parts, hf) {
      for (let i = 0; i < parts; i++) {
        const t0 = i / parts + .03, t1 = (i + 1) / parts - .03, L = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        blocks.push({ pts: [L(ring[0], ring[1], t0), L(ring[0], ring[1], t1), L(ring[3], ring[2], t1), L(ring[3], ring[2], t0)], h: hf(), gapL: i > 0, gapR: i < parts - 1 });
      }
    } }
  const styles = [0, 1, 2, 3, 4, 5].map(s => facadeTex(s, 3 + s * 7));
  const shops = shopAtlas(), blades = bladeAtlas(), boards = billboardTex();
  const SH = 4.2;   // shop band height
  const ledgeB = new Builder(), balcB = new Builder(), railB = new Builder(), usignB = new Builder(), pipeB = new Builder();
  // a box running along a wall from a to c, between heights y0..y1, sticking out o0..o1 metres
  const along = (B, a, c, nx, nz, y0, y1, o0, o1) => {
    const A0 = [a[0] + nx * o0, a[1] + nz * o0], A1 = [a[0] + nx * o1, a[1] + nz * o1], C0 = [c[0] + nx * o0, c[1] + nz * o0], C1 = [c[0] + nx * o1, c[1] + nz * o1];
    B.quad([A1[0], y0, A1[1]], [C1[0], y0, C1[1]], [C1[0], y1, C1[1]], [A1[0], y1, A1[1]]);
    B.quad([A0[0], y1, A0[1]], [C0[0], y1, C0[1]], [C1[0], y1, C1[1]], [A1[0], y1, A1[1]]);
    B.quad([A0[0], y0, A0[1]], [C0[0], y0, C0[1]], [C1[0], y0, C1[1]], [A1[0], y0, A1[1]]);
    B.quad([A0[0], y0, A0[1]], [A1[0], y0, A1[1]], [A1[0], y1, A1[1]], [A0[0], y1, A0[1]]);
    B.quad([C0[0], y0, C0[1]], [C1[0], y0, C1[1]], [C1[0], y1, C1[1]], [C0[0], y1, C0[1]]);
  };
  const upper = styles.map(() => new Builder()), awn = new Builder(), shopB = new Builder(), roofs = new Builder(), cornice = new Builder(), bladeB = new Builder(), boardB = new Builder();
  const wallAC = new Inst(scene, kit('WallAC'), 1600, false, true), roofAC = new Inst(scene, kit('RoofAC'), 400, false, true), tank = new Inst(scene, kit('WaterTank'), 160), mast = new Inst(scene, kit('Antenna'), 120);
  const spill = [];   // shop light on the pavement
  const roomB = new Builder(), standB = new Builder(), glassB = new Builder(), entB = new Builder(), pillarB = new Builder(), BR = seeded(1988); 
  blocks.forEach((b, i) => {
    const style = Math.floor(seeded(i * 13 + 1)() * 6), hTop = Math.max(SH + 6, b.h), P0 = b.pts.map(p => [p[0], p[1]]), U = upper[style];
    // walls are one-sided: every outline must run so that they face the street, with P0[0]-P0[1] still the same side
    let area = 0; for (let k = 0; k < 4; k++) { const p = P0[k], q = P0[(k + 1) % 4]; area += p[0] * q[1] - q[0] * p[1] }
    if (area > 0) { [P0[0], P0[1]] = [P0[1], P0[0]]; [P0[2], P0[3]] = [P0[3], P0[2]] }
    const gap = area > 0 ? [0, b.gapL, 0, b.gapR] : [0, b.gapR, 0, b.gapL];   // sides that face the next house a few metres away
    // every house gets its own paint, and its own part of the facade texture, so neighbours never repeat
    const tone = .8 + BR() * .55, warm = (BR() - .5) * .24, tint = [tone * (1 + warm), tone, tone * (1 - warm)], bayOff = Math.floor(BR() * 4) * 4, floorOff = Math.floor(BR() * 4) * .25;
    const shade = f => tint.map((v, k) => v * (1 + f * [1.5, 1.15, .8][k]));   // f: how much warm street light reaches this height
    // tall houses step back near the top, as Seoul's daylight rules force them to
    const stepped = hTop > 21 && BR() < .55, hLow = stepped ? SH + Math.round((hTop - SH) * .62 / 3.5) * 3.5 : hTop;
    const mx0 = P0.reduce((v, p) => v + p[0], 0) / 4, mz0 = P0.reduce((v, p) => v + p[1], 0) / 4;
    const tiers = [[P0, SH, hLow]]; if (stepped) tiers.push([P0.map(([x, z]) => { const d = Math.hypot(mx0 - x, mz0 - z) || 1, k = Math.min(.3, 4 / d); return [x + (mx0 - x) * k, z + (mz0 - z) * k] }), hLow, hTop]);
    tiers.forEach(([P, y0t, h], tier) => {
    let acc = bayOff;
    for (let k = 0; k < 4; k++) {
      const a = P[k], c = P[(k + 1) % 4], L = Math.hypot(c[0] - a[0], c[1] - a[1]), tx = (c[0] - a[0]) / L, tz = (c[1] - a[1]) / L;
      // outward normal, checked against the block centre (a few outlines wind the other way)
      const bcx = (P[0][0] + P[1][0] + P[2][0] + P[3][0]) / 4, bcz = (P[0][1] + P[1][1] + P[2][1] + P[3][1]) / 4, og = Math.sign(tz * ((a[0] + c[0]) / 2 - bcx) - tx * ((a[1] + c[1]) / 2 - bcz)) || 1, nx = tz * og, nz = -tx * og;
      const wallTo = (ya, yb, fa, fb) => { const va = floorOff + (ya - y0t) / 14, vb = floorOff + (yb - y0t) / 14;
        U.quad([a[0], ya, a[1]], [c[0], ya, c[1]], [c[0], yb, c[1]], [a[0], yb, a[1]], [[acc / 16, va], [(acc + L) / 16, va], [(acc + L) / 16, vb], [acc / 16, vb]]); U.paint([shade(fa), shade(fa), shade(fb), shade(fb)]) };
      const back = gap[k], base = tier ? y0t : back ? 0 : SH, glowTop = Math.min(h, SH + 10);
      if (tier) wallTo(y0t, h, 0, 0); else { wallTo(base, glowTop, back ? .3 : 1.1, .12); if (h > glowTop) wallTo(glowTop, h, .12, 0) }
      if (!tier && !back) {
        // ground floor: shops about 8 m wide, with the street door of the upper floors between two of them
        const door = L > 15 ? 2.6 : 0, n = Math.max(1, Math.round((L - door) / 8)), w = (L - door) / n, doorAt = door ? 1 + Math.floor(BR() * (n - 1)) : -1;
        const at = (t, o, y) => [a[0] + tx * t + nx * o, y, a[1] + tz * t + nz * o], box = (B, s0, s1, ya, yb, o1) => along(B, [a[0] + tx * s0, a[1] + tz * s0], [a[0] + tx * s1, a[1] + tz * s1], nx, nz, ya, yb, 0, o1);
        let s = 0, last = -1;
        for (let j = 0; j < n; j++) {
          if (j === doorAt) {
            const v = BR() < .5 ? 0 : .5; entB.quad(at(s, .02, 0), at(s + door, .02, 0), at(s + door, .02, SH), at(s, .02, SH), [[v, 0], [v + .5, 0], [v + .5, 1], [v, 1]]);
            box(ledgeB, s + .5, s + door - .5, SH - 1.05, SH - .9, .9); box(ledgeB, s + .4, s + door - .4, 0, .14, .5); s += door;   // canopy and step
          }
          let shop = Math.floor(BR() * 16); if (shop === last) shop = (shop + 5) % 16; last = shop;
          const e = s + w, row = shop >> 1, u0 = (shop & 1) * .5, u1 = u0 + .5, v0 = 1 - (row + 1) / 8, v1 = v0 + 1 / 8 * .985, gcol = shops.glow[shop], yS = 3, vS = v0 + (v1 - v0) * yS / SH;
          // signboard standing proud of the wall
          shopB.quad(at(s, .2, yS), at(e, .2, yS), at(e, .2, SH), at(s, .2, SH), [[u0, vS], [u1, vS], [u1, v1], [u0, v1]]); box(pipeB, s, e, yS - .08, yS, .22);
          box(pillarB, s - .02, s + .3, 0, j ? yS : SH, .22); if (j === n - 1 || j + 1 === doorAt) box(pillarB, e - .3, e + .02, 0, j === n - 1 ? SH : yS, .22);
          if (!gcol) shopB.quad(at(s, 0, 0), at(e, 0, 0), at(e, 0, yS), at(s, 0, yS), [[u0, v0], [u1, v0], [u1, vS], [u0, vS]]);   // shutter down
          else {
            // a real room behind the glass. At house corners the side walls run inwards so two rooms never cross
            const D = 3.2, iL = j === 0 ? D : 0, iR = j === n - 1 ? D : 0, bx = (shop & 1) * 512, by = row * 256, uv = (x, y, w, h) => { const l = (bx + x + 2) / 1024, r = (bx + x + w - 2) / 1024, t = 1 - (by + y + 2) / 2048, b = 1 - (by + y + h - 2) / 2048; return [[l, b], [r, b], [r, t], [l, t]] };
            const F0 = at(s, 0, .1), F1 = at(e, 0, .1), B0 = at(s + iL, -D, .1), B1 = at(e - iR, -D, .1), up = p => [p[0], yS, p[2]];
            roomB.quad(B0, B1, up(B1), up(B0), uv(0, 0, 512, 160)); roomB.quad(F0, F1, B1, B0, uv(0, 160, 256, 96)); roomB.quad(up(F0), up(F1), up(B1), up(B0), uv(256, 160, 128, 96));
            roomB.quad(F0, B0, up(B0), up(F0), uv(384, 160, 128, 96)); roomB.quad(F1, B1, up(B1), up(F1), uv(384, 160, 128, 96));
            const base = { food: 0, goods: 4, service: 8 }[shopKind(SHOPS[shop])];
            for (const [d, y1] of [[1, 2.05], [2.1, 2.05]]) { const t = base + Math.floor(BR() * 4), l = (t & 1) * .5, b = 1 - ((t >> 1) + 1) * 170 / 1024, q0 = s + iL * d / D + .3, q1 = e - iR * d / D - .3; standB.quad(at(q0, -d, .1), at(q1, -d, .1), at(q1, -d, y1), at(q0, -d, y1), [[l + .002, b + .002], [l + .498, b + .002], [l + .498, b + .164], [l + .002, b + .164]]) }
            const gt = Math.floor(BR() * 4), gl = (gt & 1) * .5, gb = gt < 2 ? .5 : 0; glassB.quad(at(s + .3, .04, 0), at(e - .3, .04, 0), at(e - .3, .04, yS), at(s + .3, .04, yS), [[gl, gb], [gl + .5, gb], [gl + .5, gb + .5], [gl, gb + .5]]);
            spill.push({ x: a[0] + tx * (s + w / 2) + nx * 2, z: a[1] + tz * (s + w / 2) + nz * 2, yaw: Math.atan2(tx, tz), w, col: gcol });
          }
          if (BR() < .22) {   // canvas awning under the signboard
            const ar = Math.floor(BR() * 4), v0 = 1 - (ar + 1) / 4, v1 = v0 + .2;
            awn.quad(at(s + .2, .2, yS - .05), at(e - .2, .2, yS - .05), at(e - .2, 1.5, yS - .6), at(s + .2, 1.5, yS - .6), [[0, v1], [w / 4, v1], [w / 4, v0], [0, v0]]);
          }
          s = e;
        }
        // cornice above the shops
        box(cornice, 0, L, SH, SH + .35, .34);
      }
      // parapet, in the colour of the house
      const pc = tint.map(v => v * .9), pcs = [pc, pc, pc, pc];
      const pi = .35, ai = [a[0] - nx * pi, a[1] - nz * pi], ci = [c[0] - nx * pi, c[1] - nz * pi];
      roofs.quad([a[0], h, a[1]], [c[0], h, c[1]], [c[0], h + 1, c[1]], [a[0], h + 1, a[1]]); roofs.paint(pcs);
      roofs.quad([ci[0], h, ci[1]], [ai[0], h, ai[1]], [ai[0], h + 1, ai[1]], [ci[0], h + 1, ci[1]]); roofs.paint(pcs);
      roofs.quad([a[0], h + 1, a[1]], [c[0], h + 1, c[1]], [ci[0], h + 1, ci[1]], [ai[0], h + 1, ai[1]]); roofs.paint(pcs);
      // lit signboards on the 2nd and 3rd floors: academies, clinics, PC rooms stacked over the shops
      const busy = [], free = (s0, s1, y0, y1) => !busy.some(b => s0 < b[1] && s1 > b[0] && y0 < b[3] && y1 > b[2]), so = [.3, .22, 0, .22, .3, .5][style];   // so: clear of the ribs
      if (!tier && !back && L > 9 && style !== 2) for (let s = 1; s + 7 < L; s += 8) for (const [y0, pr] of [[SH + .7, .38], [SH + 4.2, .18]]) {
        if (y0 + 1.6 > h - .5 || BR() > pr) continue;
        const i = Math.floor(BR() * 12), u0 = (i % 2) * .5, v1 = 1 - Math.floor(i / 2) / 6, v0 = v1 - 1 / 6, sw = 5.5 + BR() * 1.5; busy.push([s - .2, s + sw + .2, y0 - .2, y0 + 1.6]);
        // build it from the reader's point of view: front face outward, text running to the reader's right
        const mx = a[0] + tx * (s + sw / 2), mz = a[1] + tz * (s + sw / 2);
        const ox = nx, oz = nz, rx = oz, rz = -ox;
        const L0 = [mx + ox * so - rx * sw / 2, mz + oz * so - rz * sw / 2], R0 = [mx + ox * so + rx * sw / 2, mz + oz * so + rz * sw / 2];
        usignB.quad([L0[0], y0, L0[1]], [R0[0], y0, R0[1]], [R0[0], y0 + 1.4, R0[1]], [L0[0], y0 + 1.4, L0[1]], [[u0, v0], [u0 + .5, v0], [u0 + .5, v1], [u0, v1]]);
        along(pipeB, [a[0] + tx * s, a[1] + tz * s], [a[0] + tx * (s + sw), a[1] + tz * (s + sw)], nx, nz, y0 + 1.4, y0 + 1.5, 0, so + .02);   // box lid
      }
      // outdoor AC units hung under windows
      const yaw = Math.atan2(-nz, nx);
      for (let f = y0t + 1.2; f < h - 1; f += 3.5) for (let s = 2; s < L - 1.5; s += 4) if (BR() < .22 && free(s - .6, s + .6, f, f + .9)) wallAC.add(place(a[0] + tx * s + nx * .02, f, a[1] + tz * s + nz * .02, yaw));
      // vertical blade signs
      if (!tier && !back && L > 10 && BR() < .45) {
        const s = 2 + BR() * (L - 4), id = Math.floor(BR() * 8), y0 = SH + 1, y1 = Math.min(h - .5, y0 + 6.2), bx = a[0] + tx * s, bz = a[1] + tz * s;
        if (free(s - .3, s + .3, y0, y1)) {
        const p0 = [bx + nx * .3, bz + nz * .3], p1 = [bx + nx * 1.1, bz + nz * 1.1], u0 = id / 8, u1 = (id + 1) / 8, vv = (y1 - y0) / 6.2;
        bladeB.quad([p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]], [[u0, 1 - vv], [u1, 1 - vv], [u1, 1], [u0, 1]]);
        bladeB.quad([p1[0], y0, p1[1]], [p0[0], y0, p0[1]], [p0[0], y1, p0[1]], [p1[0], y1, p1[1]], [[u0, 1 - vv], [u1, 1 - vv], [u1, 1], [u0, 1]]); }
      }
      // floor ledges on offices, apartments and tiled blocks
      if (!back && (style === 0 || style === 3 || style === 4 || style === 5)) for (let f = y0t + 3.5; f < h - 1.5; f += 3.5) along(ledgeB, a, c, nx, nz, f - .12, f + .1, 0, .22);
      // relief: concrete fins, office columns, metal mullions, tiled pilasters
      const rib = back ? 0 : [4, 0, 4, 0, 8, 2][style]; if (rib) for (let s = (rib - acc % rib) % rib; s < L; s += rib) { const hw = [.22, 0, .06, 0, .3, .09][style], s0 = Math.max(0, s - hw), s1 = Math.min(L, s + hw);
        if (s1 - s0 > .05) along(style === 5 ? balcB : ledgeB, [a[0] + tx * s0, a[1] + tz * s0], [a[0] + tx * s1, a[1] + tz * s1], nx, nz, y0t + (tier ? 0 : .35), h, 0, [.16, 0, .14, 0, .14, .34][style]) }
      // balconies with railings on villas and apartments, lined up with the window bays of the texture
      if (!back && (style === 1 || style === 3)) for (let f = y0t + .02; f + 3 < h; f += 3.5) for (let s = (4 - acc % 4) % 4; s + 4 <= L - .3; s += 4) {
        if (BR() > (style === 3 ? .7 : .4) || !free(s, s + 4, f, f + 1.3)) continue;
        const p0 = [a[0] + tx * (s + .25), a[1] + tz * (s + .25)], p1 = [a[0] + tx * (s + 3.75), a[1] + tz * (s + 3.75)], D = style === 3 ? 1.1 : .8;
        along(balcB, p0, p1, nx, nz, f, f + .18, 0, D);
        const F0 = [p0[0] + nx * D, p0[1] + nz * D], F1 = [p1[0] + nx * D, p1[1] + nz * D];
        railB.quad([F0[0], f + .18, F0[1]], [F1[0], f + .18, F1[1]], [F1[0], f + 1.2, F1[1]], [F0[0], f + 1.2, F0[1]], [[0, 0], [3.5, 0], [3.5, 1], [0, 1]]);
        railB.quad([p0[0], f + .18, p0[1]], [F0[0], f + .18, F0[1]], [F0[0], f + 1.2, F0[1]], [p0[0], f + 1.2, p0[1]], [[0, 0], [D, 0], [D, 1], [0, 1]]);
        railB.quad([p1[0], f + .18, p1[1]], [F1[0], f + .18, F1[1]], [F1[0], f + 1.2, F1[1]], [p1[0], f + 1.2, p1[1]], [[0, 0], [D, 0], [D, 1], [0, 1]]);
      }
      // drain pipe down one corner
      if (!tier && (back || BR() < .5)) { const q0 = [a[0] + tx * .35, a[1] + tz * .35], q1 = [a[0] + tx * .5, a[1] + tz * .5]; along(pipeB, q0, q1, nx, nz, .3, h, .02, .17) }
      acc += L;
    }
    const green = style === 1 || style === 4 ? [.5, 1.3, .85] : [1, 1, 1];   // green waterproof paint on the older houses
    // penthouse / stair tower set back on taller roofs
    if (tier === tiers.length - 1 && h > 20 && BR() < .6) {
      const cxp = (P[0][0] + P[1][0] + P[2][0] + P[3][0]) / 4, czp = (P[0][1] + P[1][1] + P[2][1] + P[3][1]) / 4, k2 = .45 + BR() * .2, ph = 3.2 + BR() * 1.5;
      const Q = P.map(p => [cxp + (p[0] - cxp) * k2, czp + (p[1] - czp) * k2]); let ac = 0;
      for (let k = 0; k < 4; k++) { const a = Q[k], c = Q[(k + 1) % 4], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
        U.quad([a[0], h, a[1]], [c[0], h, c[1]], [c[0], h + ph, c[1]], [a[0], h + ph, a[1]], [[ac / 16, .5], [(ac + L) / 16, .5], [(ac + L) / 16, .5 + ph / 14], [ac / 16, .5 + ph / 14]]); U.paint([tint, tint, tint, tint]); ac += L }
      roofs.quad([Q[0][0], h + ph, Q[0][1]], [Q[3][0], h + ph, Q[3][1]], [Q[2][0], h + ph, Q[2][1]], [Q[1][0], h + ph, Q[1][1]]); roofs.paint([green, green, green, green]);
    }
    roofs.quad([P[0][0], h, P[0][1]], [P[3][0], h, P[3][1]], [P[2][0], h, P[2][1]], [P[1][0], h, P[1][1]]); roofs.paint([green, green, green, green]);
    if (tier < tiers.length - 1) return;
    // rooftop clutter
    const cx = (P[0][0] + P[2][0]) / 2, cz = (P[0][1] + P[2][1]) / 2;
    for (let k = 0; k < 3; k++) if (BR() < .7) roofAC.add(place(cx + (BR() - .5) * 10, h, cz + (BR() - .5) * 8, BR() * 3));
    if (BR() < .5) tank.add(place(cx + (BR() - .5) * 8, h, cz + (BR() - .5) * 6));
    if (h > 26 && BR() < .7) mast.add(place(cx + (BR() - .5) * 4, h, cz + (BR() - .5) * 4));
    // rooftop LED billboards on some buildings
    if (BR() < .22) {
      const a = P[0], c = P[1], ad = Math.floor(BR() * 4), u0 = (ad % 2) * .5, v0 = ad < 2 ? .5 : 0, mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2, L = Math.hypot(c[0] - a[0], c[1] - a[1]), tx = (c[0] - a[0]) / L, tz = (c[1] - a[1]) / L, bw = Math.min(14, L * .8);
      const bcx = (P[0][0] + P[1][0] + P[2][0] + P[3][0]) / 4, bcz = (P[0][1] + P[1][1] + P[2][1] + P[3][1]) / 4, og = Math.sign(tz * (mx - bcx) - tx * (mz - bcz)) || 1, rx = -tx * og, rz = -tz * og;   // reader's right
      const p = [mx - rx * bw / 2, mz - rz * bw / 2], q = [mx + rx * bw / 2, mz + rz * bw / 2];
      boardB.quad([p[0], h + 1.5, p[1]], [q[0], h + 1.5, q[1]], [q[0], h + 1.5 + bw / 2, q[1]], [p[0], h + 1.5 + bw / 2, p[1]], [[u0, v0], [u0 + .5, v0], [u0 + .5, v0 + .5], [u0, v0 + .5]]);
    }
    });
  });
  for (let k = 0; k < 67158; k++) R();   // the houses used to draw from R: keep the street furniture (and the training route's sight lines) where it is
  styles.forEach((t, i) => scene.add(new THREE.Mesh(upper[i].geo(), new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.25, vertexColors: true, roughness: .75, metalness: i === 2 ? .3 : 0 }))));
  scene.add(new THREE.Mesh(shopB.geo(), new THREE.MeshStandardMaterial({ map: shops.map, emissiveMap: shops.emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: .4, metalness: .1 })));
  scene.add(new THREE.Mesh(ledgeB.geo(), std(0x3c3f44, { side: THREE.DoubleSide })), new THREE.Mesh(balcB.geo(), std(0x6a6c6e, { side: THREE.DoubleSide })), new THREE.Mesh(pipeB.geo(), std(0x2a2d31, { side: THREE.DoubleSide, roughness: .6, metalness: .3 })));
  scene.add(new THREE.Mesh(railB.geo(), std(0xffffff, { map: railTex(), alphaTest: .5, side: THREE.DoubleSide, roughness: .5, metalness: .4 })));
  scene.add(new THREE.Mesh(usignB.geo(), new THREE.MeshBasicMaterial({ map: signAtlas(), color: 0xc8c8c8 })));
  { const aw = awningTex(); aw.wrapS = THREE.RepeatWrapping; scene.add(new THREE.Mesh(awn.geo(), std(0xffffff, { map: aw, side: THREE.DoubleSide, emissive: 0x2a1a10, roughness: .9 }))) }
  scene.add(new THREE.Mesh(roofs.geo(), std(0x2a2d31, { side: THREE.DoubleSide, vertexColors: true })), new THREE.Mesh(cornice.geo(), std(0x2e3135, { side: THREE.DoubleSide })));
  scene.add(new THREE.Mesh(bladeB.geo(), new THREE.MeshBasicMaterial({ map: blades })));   // two one-sided faces, so neither side reads mirrored
  scene.add(new THREE.Mesh(boardB.geo(), new THREE.MeshBasicMaterial({ map: boards, side: THREE.DoubleSide })));
  scene.add(new THREE.Mesh(roomB.geo(), new THREE.MeshBasicMaterial({ map: roomAtlas(shops.glow), side: THREE.DoubleSide })), new THREE.Mesh(standB.geo(), new THREE.MeshBasicMaterial({ map: insideAtlas(), alphaTest: .5, side: THREE.DoubleSide })));
  scene.add(new THREE.Mesh(entB.geo(), new THREE.MeshBasicMaterial({ map: entranceTex(), color: 0xb0b0b0 })), new THREE.Mesh(pillarB.geo(), std(0x4a4742, { side: THREE.DoubleSide })));
  { const gm = new THREE.Mesh(glassB.geo(), new THREE.MeshBasicMaterial({ map: glassAtlas(), transparent: true, depthWrite: false })); gm.renderOrder = -1; scene.add(gm) }
  // light spilling out of shop windows onto the pavement
  const gTex = glowTex(), spillM = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: gTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .28 }), spill.length);
  spill.forEach((s, k) => { O3.position.set(s.x, .2, s.z); O3.rotation.set(0, s.yaw, 0); O3.scale.set(5.5, 1, s.w * 1.3); O3.updateMatrix(); spillM.setMatrixAt(k, O3.matrix); spillM.setColorAt(k, col.set(s.col)) });
  spillM.computeBoundingSphere(); scene.add(spillM);
  // distant skyline beyond the playable city
  const far = new Builder(), fr = seeded(99);
  for (let k = 0; k < 70; k++) {
    const ang = k / 70 * 6.283, rad = 720 + fr() * 120, cx = 500 + Math.cos(ang) * rad * .95, cz = 310 + Math.sin(ang) * rad * .7, w = 24 + fr() * 30, h = 70 + fr() * 130;
    const pts = [[cx - w / 2, cz - w / 2], [cx + w / 2, cz - w / 2], [cx + w / 2, cz + w / 2], [cx - w / 2, cz + w / 2]];
    for (let q = 0; q < 4; q++) { const a = pts[q], c = pts[(q + 1) % 4]; far.quad([a[0], 0, a[1]], [c[0], 0, c[1]], [c[0], h, c[1]], [a[0], h, a[1]], [[0, 0], [w / 24, 0], [w / 24, h / 24], [0, h / 24]]) }
  }
  scene.add(new THREE.Mesh(far.geo(), new THREE.MeshStandardMaterial({ color: 0x1a1e24, map: farTex(), emissive: 0xffffff, emissiveMap: farTex.e, emissiveIntensity: .9, side: THREE.DoubleSide, fog: false })));

  /* ---- CCTV camera spots: nothing tall may stand right in front of a lens ---- */
  // each lens hangs off a mast on the kerb: wide streets put it further out
  for (const n of nodes) if (n.cam) {   // offset follows the street the lens stands on (the one behind the camera)
    const b = camBasis(n); let best = null, bd = -2;
    // streets only: a tunnel or subway line behind the lens is not a place to hang it
    for (const e of surf) { if (e.a !== n.id && e.b !== n.id) continue; const o = nodes[e.a === n.id ? e.b : e.a], L = Math.hypot(o.x - n.x, o.y - n.y), d = -((o.x - n.x) * b.f[0] + (o.y - n.y) * b.f[1]) / L; if (d > bd) { bd = d; best = e } }
    const behind = best && bd > .7;   // a street runs behind the lens; if not, hang it right at the corner
    n.camSide = behind ? (best.type === 'alley' ? 1.8 : 5.4) : 2.0; const back = behind ? 10 : 1.5;
    n.camPos = [n.x - b.f[0] * back + b.r[0] * n.camSide, n.y - b.f[1] * back + b.r[1] * n.camSide];
  }
  const camSpots = nodes.filter(n => n.cam).map(n => n.camPos);
  const clear = (x, z, r = 7) => !camSpots.some(c => Math.hypot(c[0] - x, c[1] - z) < r);

  /* ---- street furniture ---- */
  // solid(): the prop placed last takes up this much ground (half sizes across/along it, rounding), so people walk around it
  const paths = createPaths(segs), solid = (hx, hz, r = 0) => paths.add(O3.position.x, O3.position.z, O3.rotation.y, hx, hz, r);
  const lampI = new Inst(scene, kit('StreetLamp'), 400), poleI = new Inst(scene, kit('UtilityPole'), 400), treeI = new Inst(scene, kit('Tree'), 600);
  const sigI = new Inst(scene, kit('TrafficLight'), 200, true), stopI = new Inst(scene, kit('BusStop'), 40), vendI = new Inst(scene, kit('VendingMachine'), 120, false, true);   // signals change colour every frame
  const pedSigI = new Inst(scene, kit('PedSignal'), 260, true), pedSignals = [];
  const trashI = new Inst(scene, kit('TrashBags'), 300, false, true), bollI = new Inst(scene, kit('Bollard'), 600, false, true), coneI = new Inst(scene, kit('TrafficCone'), 120, false, true), barI = new Inst(scene, kit('Barricade'), 60, false, true), holeI = new Inst(scene, kit('Manhole'), 300, false, true);
  const parked = { scoot: new Inst(scene, kit('Scooter'), 60, false, true) }, parkedCars = [];   // parked cars are drawn with the traffic, so they share its detail levels
  const pools = [], signals = [], wires = [];
  const railI = new Inst(scene, kit('GuardRail'), 1400, false, true), tentI = new Inst(scene, kit('Pojangmacha'), 40), tableI = new Inst(scene, kit('TableSet'), 160, false, true), plantI = new Inst(scene, kit('Planter'), 300, false, true);
  const aframeI = new Inst(scene, kit('AFrameSign'), 200, false, true), bikeI = new Inst(scene, kit('DeliveryBike'), 120, false, true), cctvI = new Inst(scene, kit('CCTVPole'), 60), metroI = new Inst(scene, kit('MetroEntrance'), 12);
  const tentGlow = [];
  const metroSpots = nodes.filter(n => n.st).map(n => { const s = segs.find(q => (q.A === n || q.Bn === n) && q.e.type === 'road'); return s && { n, s, d: s.A === n ? s.ra + 11 : s.L - s.rb - 11 } }).filter(Boolean);
  const atMetro = (s, side, d) => side > 0 && metroSpots.some(m => m.s === s && Math.abs(m.d - d) < 5);   // no shop-front clutter inside a station entrance
  const at = (s, side, off, along) => { const p = s.P(along, side * off); return { x: p[0], z: p[1], yaw: Math.atan2(s.dx, s.dz) + (side > 0 ? 0 : Math.PI) } };   // side +1 = right of A->B, prop +X faces the road
  for (const s of segs) {
    const { w, L, ra, rb } = s, len = L - ra - rb;
    if (s.e.type === 'road') {
      for (let d = ra + 6, k = 0; d < L - rb - 4; d += 13, k++) {
        const sd = k % 2 ? 1 : -1;
        const t = at(s, sd, w / 2 + 1.2, d), id = !clear(t.x, t.z, 11) ? -1 : treeI.add(place(t.x, .16, t.z, R() * 6, .85 + R() * .35)); if (clear(t.x, t.z, 11)) solid(0, 0, .3); treeI.tint(id, 'Leaf_Tint', col.setHSL(.27 + R() * .08, .35 + R() * .2, .14 + R() * .08));
        const l = at(s, -sd, w / 2 + .6, d + 6.5); if (clear(l.x, l.z, 9)) { lampI.add(place(l.x, .16, l.z, l.yaw)); solid(0, 0, .21); const lp = s.P(d + 6.5, -sd * (w / 2 + .6 - 1.95)); pools.push([lp[0], lp[1], 1]) }
      }
      if (len > 40 && R() < .6) { const t = at(s, 1, w / 2 + 2.3, ra + len * (.35 + R() * .3)); stopI.add(place(t.x, .16, t.z, t.yaw)); solid(.85, 2.1) }
      for (let k = 0; k < 3; k++) if (R() < .5) { const t = at(s, R() < .5 ? 1 : -1, 11.1, ra + R() * len); const id = vendI.add(place(t.x, 0, t.z, t.yaw)); solid(.42, .47); vendI.tint(id, 'VendBody_Tint', col.set(pick([0xc8202a, 0x1f5fd0, 0xe8e8e8, 0x2a2a2a]))) }
      for (const sg of [-1, 1]) for (const d of [ra + 4.4, L - rb - 4.4]) for (let k = -1; k <= 1; k++) { const t = at(s, sg, w / 2 + .45, d + k * 1.3); bollI.add(place(t.x, .16, t.z)); solid(0, 0, .09) }
      // pedestrian guard rails in runs along the kerb, broken for crossings and bus stops
      for (const sg of [-1, 1]) { let d = ra + 8; while (d < L - rb - 8) { const run = 3 + Math.floor(R() * 6); if (R() < .55) for (let k = 0; k < run && d < L - rb - 8; k++, d += 2.55) { const t = at(s, sg, w / 2 + .35, d); railI.add(place(t.x, .16, t.z, t.yaw)); solid(.04, 1.25) } d += 5 + R() * 10 } }
      // shop-front life: convenience-store tables, planters, sandwich boards, parked delivery bikes
      for (let d = ra + 7; d < L - rb - 6; d += 4 + R() * 6) {
        const sg = R() < .5 ? 1 : -1, r = R(), ok = !atMetro(s, sg, d);
        if (r < .14) { const t = at(s, sg, w / 2 + 4.6, d); const m = place(t.x, .16, t.z, R() * 6), id = ok ? tableI.add(m) : -1; if (ok) solid(0, 0, .92); tableI.tint(id, 'Table_Tint', col.set(pick([0x2f7a3e, 0x2f7a3e, 0xe8e8e8, 0x2a5aa8]))) }
        else if (r < .3) { const t = at(s, sg, w / 2 + 5.6, d); const m = place(t.x, .16, t.z, t.yaw + Math.PI / 2), id = ok ? plantI.add(m) : -1; if (ok) solid(.84, .3); plantI.tint(id, 'Leaf_Tint', col.setHSL(.28 + R() * .06, .35, .16 + R() * .06)) }
        else if (r < .42) { const t = at(s, sg, w / 2 + 5.2, d); const m = place(t.x, .16, t.z, t.yaw + (R() - .5) * .6); if (ok) { aframeI.add(m); solid(.21, .31) } }
        else if (r < .52) { const t = at(s, sg, w / 2 + 1.4, d); const m = place(t.x, .16, t.z, t.yaw + (R() < .5 ? 0 : Math.PI) + (R() - .5) * .4), id = ok ? bikeI.add(m) : -1; if (ok) solid(.31, .89); bikeI.tint(id, 'Paint_Tint', col.set(pick([0xc8202a, 0xe8e8e8, 0x1a1c20, 0x2a6ad0]))) }
        else if (r < .555) { const t = at(s, sg, w / 2 + 3.4, d); if (ok && clear(t.x, t.z, 5)) { tentI.add(place(t.x, .16, t.z, t.yaw)); solid(1.4, 2.36); tentGlow.push([t.x, t.z]) } }
      }
    } else if (s.e.type === 'alley') {
      const sd = R() < .5 ? 1 : -1; let last = null;
      for (let d = ra + 4; d < L - rb - 2; d += 21) {
        const t = at(s, sd, w / 2 + .5, d); if (!clear(t.x, t.z, 5)) continue; poleI.add(place(t.x, 0, t.z, t.yaw)); solid(0, 0, .22);
        const lp = s.P(d, sd * (w / 2 + .5 - 1.3)); pools.push([lp[0], lp[1], .8]);
        const top = [t.x, 9.7, t.z];
        if (last) for (const dy of [0, -.8, -1.5]) wires.push([[last[0], last[1] + dy, last[2]], [top[0], top[1] + dy, top[2]]]);
        if (R() < .6) { const b = s.P(d + (R() - .5) * 8, -sd * 6.1); wires.push([top, [b[0], 5 + R() * 4, b[1]]]) }   // drop line to a building
        last = top;
        if (R() < .5) { const tb = at(s, sd, w / 2 + 1.2, d + 1); trashI.add(place(tb.x, 0, tb.z, R() * 6)); solid(.5, .6) }
      }
      for (let d = ra + 3; d < L - rb - 5; d += 6.2) if (R() < .32) {
        const side = R() < .5 ? 1 : -1, t = at(s, side, w / 2 + 1.35, d), flip = R() < .5 ? 0 : Math.PI, m = place(t.x, 0, t.z, Math.atan2(s.dx, s.dz) + flip);
        solid(1.05, 2.5);
        if (R() < .12) { parked.scoot.add(m); continue }
        const kr = R(), kind = kr < .16 ? 'suv' : kr < .28 ? 'van' : kr < .42 ? 'compact' : kr < .52 ? 'truck' : 'sedan'; parkedCars.push({ kind, m: m.clone(), x: m.elements[12], z: m.elements[14], c: new THREE.Color(pick(CAR_COL)) });
      }
      if (R() < .22) { const t = at(s, 1, w / 2 + 1.6, ra + 3 + R() * (len - 6)); if (clear(t.x, t.z, 5)) { tentI.add(place(t.x, 0, t.z, t.yaw)); solid(1.4, 2.36); tentGlow.push([t.x, t.z]) } }
      if (R() < .4) { const t = at(s, -1, w / 2 + 3.3, ra + R() * len); const id = vendI.add(place(t.x, 0, t.z, t.yaw)); solid(.42, .47); vendI.tint(id, 'VendBody_Tint', col.set(pick([0xc8202a, 0x1f5fd0, 0xe8e8e8]))) }
    } else {   // highway lights in the median-less style: lamps on both sides
      for (let d = ra + 10, k = 0; d < L - rb - 6; d += 30, k++) { const sd = k % 2 ? 1 : -1, t = at(s, sd, w / 2 + 1, d); lampI.add(place(t.x, .16, t.z, t.yaw)); const lp = s.P(d, sd * (w / 2 + 1 - 1.95)); pools.push([lp[0], lp[1], 1.2]) }
    }
    if (s.e.type !== 'alley') {   // traffic lights at both approaches + manholes
      for (const [node, other, dirSign] of [[s.Bn, s.A, 1], [s.A, s.Bn, -1]]) {
        const d = dirSign > 0 ? L - rb - 5 : ra + 5, side = dirSign;   // stand on the right of travel toward `node`
        const p = s.P(d, side * (w / 2 + .7)), yaw = Math.atan2(s.dx * dirSign, s.dz * dirSign);
        if (!clear(p[0], p[1], 9)) continue;
        const id = sigI.add(place(p[0], .16, p[1], yaw)); solid(0, 0, .3);
        signals.push({ id, node: node.id, axis: Math.abs(s.dx) > Math.abs(s.dz) ? 0 : 1 });
      }
      for (const [node, d] of [[s.A, ra + 3.9], [s.Bn, L - rb - 3.9]]) for (const sg of [-1, 1]) {   // people's lights on both kerbs of every zebra, facing across it
        const t = at(s, sg, w / 2 + .95, d); if (!clear(t.x, t.z, 3)) continue; const m = place(t.x, .16, t.z, t.yaw); solid(0, 0, .15); pedSignals.push({ id: pedSigI.add(m), node, m: m.clone() });
      }
      for (let k = 0; k < len / 25; k++) { const p = s.P(ra + R() * len, (R() - .5) * w * .7); holeI.add(place(p[0], .03, p[1])) }
    }
  }
  for (const n of nodes) {
    if (n.tun) for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; coneI.add(place(n.x + Math.cos(a) * 9, .04, n.y + Math.sin(a) * 9)); solid(0, 0, .21) }
    if (n.tun) for (let k = 0; k < 4; k++) { const a = k / 4 * 6.283 + .4; barI.add(place(n.x + Math.cos(a) * 11, .04, n.y + Math.sin(a) * 11, -a)); solid(1, .3) }
  }
  // the city's own camera masts: each camera is visible from the others
  for (const n of nodes) if (n.cam) {
    const b = camBasis(n), [px, pz] = n.camPos;   // mast stands just behind and outside its own lens
    cctvI.add(place(px + b.r[0] * .3 - b.f[0] * 1.6, .16, pz + b.r[1] * .3 - b.f[1] * 1.6, Math.atan2(b.f[0], b.f[1]))); solid(.2, .25);
  }
  const shutters = [];
  // Seoul metro entrances on the sidewalk next to each station junction
  for (const { n, s, d } of metroSpots) {
    const t = at(s, 1, s.w / 2 + 3.4, d); metroI.add(place(t.x, .16, t.z, t.yaw)); solid(1.7, 3.3);   // the sign pole on the kerb side
    { const c = Math.cos(t.yaw), n2 = Math.sin(t.yaw); paths.add(t.x + c * 1.9 + n2 * 2.9, t.z - n2 * 1.9 + c * 2.9, t.yaw, .07, .45) }
    const sh = clone(kit('MetroShutter')); sh.position.set(t.x, .16, t.z); sh.rotation.y = t.yaw; sh.visible = false; scene.add(sh); shutters.push({ node: n.id, g: sh, k: 0 });
    pools.push([t.x, t.z, .7]);
  }
  // Han River park: lamps and benches along the walking path, trees on the land side
  const benchI = new Inst(scene, kit('Bench'), 200, false, true);
  for (let x = -40; x < 1040; x += 6) for (const [f, sg, wd] of [[top, -1, 16], [bot, 1, 14]]) {
    const k = Math.round(x / 6), z = f(x), dz = (f(x + 1) - f(x - 1)) / 2, yawAlong = Math.atan2(1, dz);   // +Z of the prop along the bank
    const near = (o) => [x, z + sg * o], onRoad = segs.some(q => q.e.type !== 'alley' && Math.abs((x - q.A.x) * q.rx + (z - q.A.y) * q.rz) < q.w / 2 + 3 && ((x - q.A.x) * q.dx + (z - q.A.y) * q.dz) > -2 && ((x - q.A.x) * q.dx + (z - q.A.y) * q.dz) < q.L + 2);
    if (onRoad) continue;
    if (k % 5 === 0) { const [lx, lz] = near(wd * .62); if (clear(lx, lz, 9)) { lampI.add(place(lx, 0, lz, sg < 0 ? yawAlong + Math.PI : yawAlong)); pools.push([lx, lz - sg * 1.9, .9]) } }
    if (k % 4 === 2) { const [bx, bz] = near(wd * .62); benchI.add(place(bx, 0, bz, sg < 0 ? yawAlong + Math.PI : yawAlong)) }
    if (k % 2 === 1 && R() < .75) { const [tx2, tz2] = near(wd * .95); if (clear(tx2, tz2, 11)) { const id = treeI.add(place(tx2, 0, tz2, R() * 6, .8 + R() * .4)); treeI.tint(id, 'Leaf_Tint', col.setHSL(.26 + R() * .08, .3 + R() * .2, .12 + R() * .08)) } }
  }
  benchI.done();
  // bridges: girders under the deck edge, piers in the water, a row of lights on each rail
  const girder = new Builder(), piers = new Builder();
  for (const q of segs) { if (!(q.A.r === 2 && q.Bn.r === 3 || q.A.r === 3 && q.Bn.r === 2) || q.e.type !== 'road') continue;
    let d0 = null, d1 = null; for (let d = 0; d <= q.L; d += 1) { const p = q.P(d, 0); if (p[1] > top(p[0]) - .5 && p[1] < bot(p[0]) + .5) { if (d0 == null) d0 = d; d1 = d } }
    if (d0 == null) continue;
    for (const sg of [-1, 1]) { const a = q.P(d0, sg * (q.w / 2 + .5)), b = q.P(d1, sg * (q.w / 2 + .5)), a2 = q.P(d0, sg * (q.w / 2 - 1)), b2 = q.P(d1, sg * (q.w / 2 - 1));
      girder.quad([a[0], .05, a[1]], [b[0], .05, b[1]], [b[0], -1.1, b[1]], [a[0], -1.1, a[1]]); girder.quad([a[0], -1.1, a[1]], [b[0], -1.1, b[1]], [b2[0], -1.1, b2[1]], [a2[0], -1.1, a2[1]]) }
    { const a = q.P(d0, -q.w / 2), b = q.P(d1, -q.w / 2), c = q.P(d1, q.w / 2), d = q.P(d0, q.w / 2); girder.quad([a[0], -.4, a[1]], [b[0], -.4, b[1]], [c[0], -.4, c[1]], [d[0], -.4, d[1]]) }   // deck underside
    for (let d = d0 + 9; d < d1 - 5; d += 14) for (const o of [-q.w / 3, q.w / 3]) { const c = q.P(d, o); for (let k = 0; k < 4; k++) { const a1 = k / 4 * 6.283, a2 = (k + 1) / 4 * 6.283, r = 1.1; piers.quad([c[0] + Math.cos(a1) * r, -4, c[1] + Math.sin(a1) * r], [c[0] + Math.cos(a2) * r, -4, c[1] + Math.sin(a2) * r], [c[0] + Math.cos(a2) * r, -1.1, c[1] + Math.sin(a2) * r], [c[0] + Math.cos(a1) * r, -1.1, c[1] + Math.sin(a1) * r]) } }
  }
  scene.add(new THREE.Mesh(girder.geo(), std(0x3a3f46, { side: THREE.DoubleSide, metalness: .4, roughness: .5 })), new THREE.Mesh(piers.geo(), std(0x55585c, { side: THREE.DoubleSide })));
  { const bl = new THREE.InstancedMesh(new THREE.SphereGeometry(.12, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffe6b8 }), bridgeLights.length);
    bridgeLights.forEach((p, k) => { O3.position.set(p[0], 1.25, p[1]); O3.rotation.set(0, 0, 0); O3.scale.setScalar(1); O3.updateMatrix(); bl.setMatrixAt(k, O3.matrix) }); bl.computeBoundingSphere(); scene.add(bl) }
  [lampI, poleI, treeI, sigI, pedSigI, stopI, vendI, trashI, bollI, coneI, barI, holeI, wallAC, roofAC, tank, mast, railI, tentI, tableI, plantI, aframeI, bikeI, cctvI, metroI, ...Object.values(parked)].forEach(i => i.done());
  // warm glow on the pavement around street-food tents
  if (tentGlow.length) { const tg = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex('rgba(255,150,60,.5)', 'rgba(255,120,40,.12)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), tentGlow.length);
    tentGlow.forEach((p, k) => { O3.position.set(p[0], .21, p[1]); O3.rotation.set(0, 0, 0); O3.scale.set(9, 1, 9); O3.updateMatrix(); tg.setMatrixAt(k, O3.matrix) }); tg.computeBoundingSphere(); scene.add(tg) }
  // overhead wires with sag
  const wv = [];
  for (const [a, b] of wires) { const N = 8, sag = .25 + Math.hypot(b[0] - a[0], b[2] - a[2]) * .02; for (let k = 0; k < N; k++) { const t0 = k / N, t1 = (k + 1) / N, P = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t]; wv.push(...P(t0), ...P(t1)) } }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wv, 3));
  scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x07080a })));
  // lamp light pools
  const poolM = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex('rgba(255,200,140,.42)', 'rgba(255,170,100,.12)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), pools.length);
  pools.forEach((p, k) => { O3.position.set(p[0], .22, p[1]); O3.rotation.set(0, 0, 0); O3.scale.set(12 * p[2], 1, 12 * p[2]); O3.updateMatrix(); poolM.setMatrixAt(k, O3.matrix) });
  poolM.computeBoundingSphere(); scene.add(poolM);

  /* ---- landmarks: stations, malls, gates ---- */
  const at3 = (o, x, y, z) => (o.position.set(x, y, z), o);
  for (const n of nodes) {
    if (n.mall) { const s = new THREE.Mesh(new THREE.BoxGeometry(18, 6, .4), new THREE.MeshBasicMaterial({ map: boards })); s.position.set(n.x - 10, 16, n.y - 13); scene.add(s) }
    if (n.ex) { const g = new THREE.Group(); g.position.set(n.x, 0, n.y); const gm = std(0x2a3036, { metalness: .6, roughness: .4 }), lm = new THREE.MeshStandardMaterial({ color: 0x39ff88, emissive: 0x39ff88, emissiveIntensity: 1.8 });
      // city gate: tall enough that the CCTV camera on the same junction sees under it
      for (const sx of [-9, 9]) g.add(at3(new THREE.Mesh(new THREE.BoxGeometry(.7, 11, .7), gm), sx, 5.5, 0));
      g.add(at3(new THREE.Mesh(new THREE.BoxGeometry(19, .7, .7), gm), 0, 10.8, 0), at3(new THREE.Mesh(new THREE.BoxGeometry(12, .35, .15), lm), 0, 10.8, .4)); g.position.y = .03; scene.add(g) }
  }

  /* ---- moving traffic and pedestrians (instanced, fed from the simulation) ---- */
  const MAXC = 120, MAXP = 460;
  // two detail levels: full models near an open camera, light ones in the distance
  let NEAR_CAR = 75, NEAR_PED = 60, smallDist = SMALL_DIST;
  const setDetail = k => { NEAR_CAR = 75 * k; NEAR_PED = 60 * k; smallDist = SMALL_DIST * k };   // quality levels pull the switch distance in
  const two = (name, hi, lo) => ({ hi: new Inst(scene, kit(name), hi, true), lo: new Inst(scene, kit(name + '_Lo'), lo, true) });
  const cars = { sedan: two('Car_Sedan', 60, 260), suv: two('Car_SUV', 40, 160), taxi: two('Car_Taxi', 20, 40), van: two('Car_Van', 24, 90), truck: two('Car_Truck', 24, 90), compact: two('Car_Compact', 24, 90), moto: { hi: new Inst(scene, kit('Moto'), 30, true) }, bus: { hi: new Inst(scene, kit('Bus'), 20, true) } };
  // wheels are separate so they can roll: [half track, axle positions, radius, width]
  const WHEEL = { sedan: [.805, [1.42, -1.42], .335, .22], suv: [.84, [1.45, -1.45], .385, .25], van: [.85, [1.62, -1.6], .35, .23], truck: [.79, [1.72, -1.5], .33, .22], compact: [.705, [1.17, -1.2], .29, .18], bus: [1.12, [3.5, -3.2], .5, .3] }; WHEEL.taxi = WHEEL.sedan;
  const wheelI = new Inst(scene, kit('Wheel'), 900, true), wm = new THREE.Matrix4(), wq = new THREE.Quaternion(), we = new THREE.Euler(), wp = new THREE.Vector3(), ws = new THREE.Vector3();
  const addWheels = (kind, m, dist) => { const [x, zs, rad, w] = WHEEL[kind], k = rad / .335; for (const z of zs) for (const sd of [1, -1]) { we.set(sd * dist / rad, sd > 0 ? 0 : Math.PI, 0, 'YXZ'); wm.compose(wp.set(sd * x, rad, z), wq.setFromEuler(we), ws.set(w / .22, k, k)).premultiply(m); wheelI.add(wm) } };
  const ownWheels = g => { const [x, zs, rad] = WHEEL.sedan; g.userData.wheels = zs.flatMap(z => [1, -1].map(sd => { const w = clone(kit('Wheel')); w.rotation.order = 'YXZ'; w.position.set(sd * x, rad, z); w.rotation.y = sd > 0 ? 0 : Math.PI; w.userData.sd = sd; g.add(w); return w })); g.userData.roll = 0 };
  const rollWheels = (g, x, z) => { const u = g.userData, d = u.lx == null ? 0 : Math.hypot(x - u.lx, z - u.lz); u.lx = x; u.lz = z; if (d < 20) u.roll += d / .335; for (const w of u.wheels) w.rotation.x = w.userData.sd * u.roll };
  const beamM = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex('rgba(255,250,235,.32)', 'rgba(255,240,210,.08)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), MAXC + 10);
  const tailM = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex('rgba(255,40,50,.6)', 'rgba(255,20,30,.15)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), MAXC + 10);
  for (const m of [beamM, tailM]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m) }
  const PI = (name, max) => new Inst(scene, kit(name), max, true), NP = 130;
  const ppl = { hi: { torso: PI('Person_Torso', NP), puffer: PI('Ped_Puffer', NP), suit: PI('Ped_Suit', NP), head: PI('Person_Head', NP), leg: PI('Person_Thigh', NP * 2), shin: PI('Person_Shin', NP * 2), arm: PI('Person_UpperArm', NP * 2), fore: PI('Person_Forearm', NP * 2) },
    lo: { torso: PI('Person_Torso_Lo', MAXP), head: PI('Person_Head_Lo', MAXP), leg: PI('Person_Leg_Lo', MAXP * 2), arm: PI('Person_Arm_Lo', MAXP * 2) } };
  const extra = { bag: PI('Person_Bag', NP), umb: PI('Umbrella', MAXP), coat: PI('Ped_Coat', NP), skirt: PI('Ped_Skirt', NP), hair: PI('Ped_LongHair', NP), cap: PI('Ped_Cap', NP), beanie: PI('Ped_Beanie', NP), mask: PI('Ped_Mask', NP), tote: PI('Ped_Tote', NP), phone: PI('Ped_Phone', NP) };
  const pools2 = [...Object.values(cars).flatMap(c => Object.values(c)), wheelI, ...Object.values(ppl.hi), ...Object.values(ppl.lo), ...Object.values(extra)];
  // one step cycle: hips swing, the knee folds while its leg comes forward, elbows pump against the legs
  const HIP = .92, KNEE = -.45, ELBOW = -.28, SHO = .2, gaitOut = { hip: [0, 0], knee: [0, 0], arm: [0, 0], elbow: [0, 0], drop: 0 };
  function gait(ph, A, run) {
    const o = gaitOut;
    for (const k of [0, 1]) { const a = ph + k * Math.PI; o.hip[k] = -A * Math.sin(a) - A * .12; o.knee[k] = A * .22 + (run ? 1.7 : 1.35) * A * Math.max(0, Math.cos(a)); o.arm[k] = A * (run ? .95 : .7) * Math.sin(a); o.elbow[k] = run ? -1.35 : -.18 - A * .35 * (1 - Math.sin(a)) }
    // the body rides on whichever foot is lower
    let low = 9; for (const k of [0, 1]) low = Math.min(low, HIP - (.45 * Math.cos(o.hip[k]) + .47 * Math.cos(o.hip[k] + o.knee[k]))); o.drop = A ? low : 0; return o;
  }
  const stepRate = (spd, A, cap) => Math.min(cap, Math.PI * spd / (1.84 * Math.sin(A)));
  const looks = [], pickR = (r, a) => a[Math.floor(r() * a.length)];
  for (let i = 0; i < 600; i++) { const r = seeded(i * 31 + 5); looks.push({ skin: SKIN[Math.floor(r() * SKIN.length)], hair: HAIR[Math.floor(r() * HAIR.length)], pants: PANTS[Math.floor(r() * PANTS.length)], scale: .9 + r() * .12, phase: r() * 6.28, bag: r() < .3, umb: r() < .3 ? UMB[Math.floor(r() * UMB.length)] : 0, car: r(), carCol: CAR_COL[Math.floor(r() * CAR_COL.length)], lat: r(), ...((f, o) => ({ fem: f, scale: f ? .87 + r() * .08 : .93 + r() * .09, build: .93 + r() * .15, top: o < .42 ? 'torso' : o < .74 || f ? 'puffer' : 'suit', long: f && r() < .75, coat: o < .42 && r() < .45, skirt: f && r() < .4, hat: r() < .13 ? 'cap' : r() < .14 ? 'beanie' : '', hatCol: pickR(r, [0x16181c, 0x2a3140, 0x5a5348, 0x6b6f76, 0x3c2f2a]), mask: r() < .14, tote: f && r() < .4, toteCol: pickR(r, [0x8a7458, 0x24262b, 0xb9b0a0, 0x4d3a30]), phone: r() < .55, texting: r() < .1 }))(r() < .48, r()) }) }

  // suspect (own meshes so the outfit colour can change) and police cars
  const suspect = new THREE.Group(), sp = { shirt: new THREE.Color(), pants: 0x1c2330 };
  const part = (name, x, y) => { const g = clone(kit(name)); g.position.set(x, y, 0); return g };
  const sTorso = part('Person_Torso', 0, .92), sHead = part('Person_Head', 0, 1.52);
  // jointed limbs: the shin hangs from the thigh, the forearm from the upper arm (.low)
  const limbs = tint => { const two = (up, lo, x, y, d) => [-x, x].map(v => { const g = clone(kit(up), tint), l = clone(kit(lo), tint); g.position.set(v, y, 0); l.position.y = d; g.add(l); g.low = l; return g }); return { legs: two('Person_Thigh', 'Person_Shin', .09, HIP, KNEE), arms: two('Person_UpperArm', 'Person_Forearm', SHO, 1.46, ELBOW) } };
  const pose = (L, o) => { for (const k of [0, 1]) { L.legs[k].rotation.set(o ? o.hip[k] : 0, 0, 0); L.legs[k].low.rotation.x = o ? o.knee[k] : 0; L.arms[k].rotation.set(o ? o.arm[k] : 0, 0, 0); L.arms[k].low.rotation.x = o ? o.elbow[k] : -.12 } };
  const sLimb = limbs(), sLegs = sLimb.legs, sArms = sLimb.arms;
  const sPerson = new THREE.Group(); sPerson.add(sTorso, sHead, ...sLegs, ...sArms);
  const sMats = []; sPerson.traverse(m => { if (m.isMesh) { if (m.name === 'Shirt_Tint') sMats.push(m.material); if (m.name === 'Pants_Tint') m.material.color.set(0x1c2330); if (m.name === 'Skin_Tint') m.material.color.set(0xd9b08c); if (m.name === 'Hair_Tint') m.material.color.set(0x141210) } });
  // each suspect dresses differently, so the silhouette gives him away as much as the colour
  const WEAR = { woojin: [['Wear_Hood', 0]], minjun: [['Wear_Vest', 0], ['Wear_Helmet', 1]], jian: [['Wear_CoatSkirt', 0], ['Wear_LongHair', 1]], doyun: [['Wear_CoatSkirt', 0]], choi: [['Wear_BucketHat', 1], ['Person_Bag', 0]], taesik: [], changsu: [['Wear_Straps', 0], ['Wear_HardHat', 1]] };
  const wear = Object.fromEntries(Object.entries(WEAR).map(([id, list]) => [id, list.map(([k, head]) => { const g = part(k, 0, head ? 1.52 : .92); g.visible = false; g.traverse(m => { if (m.isMesh && m.name === 'Shirt_Tint') sMats.push(m.material) }); sPerson.add(g); return g })]));
  const redCase = part('Wear_Case', .25, 0); redCase.visible = false; sPerson.add(redCase);
  sPerson.scale.setScalar(.96);
  // his doubles: the same outfit without the red case. A double who was caught turns grey
  const doubles = [0, 1, 2].map(() => {
    const g = new THREE.Group(), dress = { Shirt_Tint: 0xffffff, Pants_Tint: 0x1c2330, Skin_Tint: 0xd9b08c, Hair_Tint: 0x141210 }, P = (k, x, y) => { const o = clone(kit(k), dress); o.position.set(x, y, 0); g.add(o); return o };
    P('Person_Torso', 0, .92); P('Person_Head', 0, 1.52); const skirt = P('Wear_CoatSkirt', 0, .92), limb2 = limbs(dress), shirts = []; g.add(...limb2.legs, ...limb2.arms);
    g.traverse(m => { if (m.isMesh && m.name === 'Shirt_Tint') shirts.push(m.material) }); g.scale.setScalar(.96); g.visible = false; scene.add(g); return { g, skirt, limb2, shirts, pos: null };
  });
  const scooter = clone(kit('Scooter')), sCar = clone(kit('Car_Sedan')); ownWheels(sCar);
  sCar.traverse(m => { if (m.isMesh && m.name === 'Paint_Tint') sMats.push(m.material) });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.7, .06, 6, 16).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff2bd6 })); ring.position.y = 2.4;
  // scan marker: a light column over the ring, visible above traffic
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.55, .7, 9, 20, 1, true).translate(0, 4.5, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float h; void main(){ h = position.y / 9.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float h; void main(){ gl_FragColor = vec4(vec3(.5, .1, .42) * (1. - h) * (1. - h), 1.); }' }));
  suspect.add(sPerson, scooter, sCar, ring, beam); scene.add(suspect);
  const cops = [0, 1, 2].map(() => { const g = clone(kit('Car_Police')); g.userData = { red: g.getObjectByName('PoliceRed'), blue: g.getObjectByName('PoliceBlue'), yaw: 0 }; ownWheels(g); scene.add(g); return g });
  const copGlow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: gTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 3); copGlow.frustumCulled = false; scene.add(copGlow);

  // two officers for the arrest shot
  const officers = [0, 1].map(() => {
    const g = new THREE.Group(), dress = { Shirt_Tint: 0x2c4468, Pants_Tint: 0x10151f, Skin_Tint: 0xd9b08c, Hair_Tint: 0x141210 }, P = (k, x, y) => { const o = clone(kit(k), dress); o.position.set(x, y, 0); g.add(o); return o };
    P('Person_Torso', 0, .92); P('Person_Head', 0, 1.52); P('Wear_PoliceCap', 0, 1.52); P('Wear_PoliceVest', 0, .92);
    const { legs, arms } = limbs(dress); g.add(...legs, ...arms);
    legs[0].rotation.x = .22; legs[1].rotation.x = -.26; legs[1].low.rotation.x = .2; arms[0].rotation.set(-1.45, 0, .22); arms[1].rotation.set(-1.45, 0, -.22); g.visible = false; scene.add(g); return g;
  });
  // the operator's tools as real objects: net drones, spike strips, station shutters
  const drones = [0, 1, 2, 3, 4, 5].map(k => { const g = clone(kit('Drone')); g.scale.setScalar(2.2); g.visible = false; scene.add(g);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(4.5, 14, 24, 1, true).translate(0, -7, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float h; void main(){ h = -position.y / 14.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float h; void main(){ gl_FragColor = vec4(vec3(.03, .09, .12) * (1. - h), 1.); }' })); cone.scale.setScalar(.45); g.add(cone); return g });
  const strips = [0, 1].map(() => { const g = clone(kit('SpikeStrip')); g.visible = false; scene.add(g); return g });

  /* ---- Han River tour boats: slow, lit, with a warm smear on the water ---- */
  const boats = [0, 1].map(k => { const g = clone(kit('CruiseBoat')); g.position.y = -1.3; scene.add(g);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(14, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex('rgba(255,190,110,.55)', 'rgba(255,160,80,.12)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.position.y = -1.22; scene.add(glow); return { g, glow, off: k * 640, dir: k ? -1 : 1, lane: k ? 7 : -7 } });

  /* ---- rain ---- */
  const RN = 3500, rp = [], re = [];
  for (let i = 0; i < RN; i++) { const x = (R() - .5) * 90, y = R() * 40, z = (R() - .5) * 90; rp.push(x, y, z, x + .05, y, z + .05); re.push(0, 1) }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('aEnd', new THREE.Float32BufferAttribute(re, 1));
  const rainMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } },
    vertexShader: 'attribute float aEnd; uniform float uT; varying float vA; void main(){ vec3 p = position; p.y = mod(p.y - uT * 18.0, 40.0) - aEnd * .9; p.x -= aEnd * .12; vA = 1.0 - aEnd * .6; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
    fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(.7, .78, .9, .16 * vA); }' });
  const rain = new THREE.LineSegments(rg, rainMat); rain.frustumCulled = false; scene.add(rain);

  // light on the ground is drawn after the ground but before anything that moves, so it never washes over shoes and tyres
  for (const m of [poolM, spillM, beamM, tailM, copGlow]) { m.material.transparent = false; m.renderOrder = 1 }
  for (const I of pools2) for (const m of I.meshes) m.renderOrder = 2;
  for (const g of [suspect, ...doubles.map(d => d.g), ...cops, ...officers]) g.traverse(m => { if (m.isMesh) m.renderOrder = 2 });

  /* ---- per-frame sync from the simulation ---- */
  const m4 = new THREE.Matrix4(), base = new THREE.Matrix4(), tmp = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), sv = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const pedPos = [], carPos = [];
  let suspectPos = null, lastT = null;
  // NPCs are smoothed in world space: when the sim moves one onto a new street (other lane, other sidewalk,
  // alley centre) it glides over instead of popping, so nobody blinks out of a feed.
  const vis = [];
  function glide(i, x, z, yaw, cap, dt) {
    let S = vis[i];
    if (!S || !(S.x === S.x) || dt <= 0) { vis[i] = Object.assign(S || {}, { x, z, yaw }); return vis[i] }
    const dx = x - S.x, dz = z - S.z, d = Math.hypot(dx, dz), m = cap * dt;
    if (d > 60) { S.x = x; S.z = z; S.yaw = yaw; return S }
    const k = d > m ? m / d : 1; S.x += dx * k; S.z += dz * k;
    const want = d > m && d > .3 ? Math.atan2(dx, dz) : yaw;   // face where it is actually going while it glides
    let da = want - S.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); S.yaw += da * Math.min(1, dt * 7);
    return S;
  }
  function edgeFrame(e, from, to, t) {
    const A = nodes[from], Bn = nodes[to], L = e.len, dx = (Bn.x - A.x) / L, dz = (Bn.y - A.y) / L;
    return { x: A.x + (Bn.x - A.x) * t, z: A.y + (Bn.y - A.y) * t, dx, dz, rx: -dz, rz: dx, yaw: Math.atan2(dx, dz) };
  }
  // same, for somebody on foot: `lat` to the right of the way he is going, bent around whatever stands there
  function footFrame(e, from, to, t, lat) {
    const f = edgeFrame(e, from, to, t), fwd = from === e.a, sg = (lat < 0 ? -1 : 1) * (fwd ? 1 : -1), alley = e.type === 'alley', side = alley ? 1 : sg;
    const w = paths.walk(e, side, alley ? sg * Math.abs(lat) : Math.abs(lat), (fwd ? t : 1 - t) * e.len), k = side * (fwd ? 1 : -1);
    f.lat = w.off * k; f.yaw += Math.atan(-w.slope * side); return f;
  }
  // where everybody on foot stands this frame. The suspect and his doubles keep their line; passers-by step around them
  const crowd = createCrowd(paths), body = (id, e, from, to, t, lat, v, mem) => {
    const f = footFrame(e, from, to, t, lat), dir = from === e.a ? 1 : -1;
    return { id, f, e, w: ROAD_W[e.type], alley: e.type === 'alley', dir, along: (dir > 0 ? t : 1 - t) * e.len, lat: f.lat * dir, want: lat * dir, v: v * dir, x: f.x + f.rx * f.lat, z: f.z + f.rz * f.lat, dx: f.dx, dz: f.dz, rx: f.rx, rz: f.rz, fixed: !mem, mem };
  };
  // patrols and the suspect's car do not queue: they take the centre line past other cars, and the middle of an alley
  function sirenLat(mem, G, mv, dt) {
    if (!mv.e) return mem.lat = 0;
    const busy = mv.e.type === 'alley' || mv.t * mv.e.len < 24 || (1 - mv.t) * mv.e.len < 24 || G.npcs.some(n => n.car && n.e === mv.e && Math.hypot(n.x - mv.x, n.y - mv.y) < 30), want = busy ? 0 : 2.5, was = mem.lat ?? want;
    return mem.lat = was + Math.max(-4 * dt, Math.min(4 * dt, want - was));
  }
  const footLat = type => type === 'alley' ? .6 : ROAD_W[type] / 2 + 3.4;
  const behind = (S, x, z) => Math.hypot(S.x - x, S.z - z) > 2.5;   // caught on something: let him through rather than leave him there
  function placeWalkers(G, dt) {
    const list = [], still = [];
    G.npcs.forEach((n, i) => { if (n.car || n.path) return; const lat = pedLat(n); list.push(body(i, n.e, n.from, n.to, Math.min(1, n.t), lat, n.idle ? 0 : n.spd, vis[i] || (vis[i] = { x: NaN }))) });
    const own = G.P.mode !== 'car' && !G.v.mounted && !G.underground() ? [G.v.mv] : []; for (const d of G.doubles) own.push(d.mv);
    own.forEach((mv, k) => { if (mv.e && ROAD_W[mv.e.type]) still.push(body(1000 + k, mv.e, mv.from, mv.to, Math.min(1, mv.t), footLat(mv.e.type), 5, null)); else still.push({ x: mv.x, z: mv.y, fixed: true }) });
    // people in an alley make way for a patrol car coming through
    const wide = G.police.map(p => p.mv).concat(G.P.mode === 'car' && !G.underground() ? [G.v.mv] : []).filter(mv => mv.e && mv.e.type === 'alley').map((mv, k) => Object.assign(body(2000 + k, mv.e, mv.from, mv.to, Math.min(1, mv.t), 0, 16, null), { lat: 0, want: 0, wide: 1 }));
    crowd.giveWay(list.concat(still.filter(b => b.e), wide), dt);
    for (const b of list) {
      const n = G.npcs[b.id], d = b.mem.dodge * b.dir; b.mem = null;
      const turn = vis[b.id].turn * b.dir, S = glide(b.id, b.x + b.rx * d, b.z + b.rz * d, b.f.yaw - Math.atan(turn / Math.max(2, n.spd)), n.spd * 1.8 + 2, dt); if (!behind(S, b.x + b.rx * d, b.z + b.rz * d)) paths.slide(S);
    }
    const all = list.map(b => vis[b.id]);
    G.npcs.forEach((n, i) => { if (!n.car && n.path) { const S = glide(i, n.x, n.y, n.yaw, n.spd * 1.8 + 2, dt); S.dodge = 0; if (!behind(S, n.x, n.y)) paths.slide(S); all.push(S) } });   // at a junction: corner, zebra, corner
    crowd.apart(all.concat(still));
    const rushing = cops.filter((c, k) => G.police[k] && G.police[k].mv.e && G.now >= G.police[k].stun); if (G.P.mode === 'car' && suspect.visible && G.v.mv.e && G.now >= Math.max(G.v.wait, G.v.stun)) rushing.push(suspect);
    for (const c of rushing) {   // jump clear of a car that does not wait
      const ax = Math.sin(c.rotation.y), az = Math.cos(c.rotation.y), X = c.position.x, Z = c.position.z;
      for (const S of all) { const dx = S.x - X, dz = S.z - Z, f = dx * ax + dz * az; if (f < -2.8 || f > 9) continue; const r = dx * az - dz * ax, need = 1.4 * Math.min(1, (9 - f) / 5); if (Math.abs(r) < need) { const m = (r < 0 ? -need : need) - r; S.x += az * m; S.z -= ax * m } }
    }
  }
  const limb = (I, swing, x, y) => { tmp.makeTranslation(x, y, 0); m4.copy(base).multiply(tmp); tmp.makeRotationX(swing); m4.multiply(tmp); return I.add(m4) };
  const joint = (I, up, x, y, d, bend) => { tmp.makeRotationX(up).setPosition(x, y, 0); m4.copy(base).multiply(tmp); tmp.makeRotationX(bend).setPosition(0, d, 0); m4.multiply(tmp); return I.add(m4) };   // lower half of a limb
  const glowAt = (M, k, x, z, yaw, sx, sz, fwd) => { O3.position.set(x + Math.sin(yaw) * fwd, .07, z + Math.cos(yaw) * fwd); O3.rotation.set(0, yaw, 0); O3.scale.set(sx, 1, sz); O3.updateMatrix(); M.setMatrixAt(k, O3.matrix) };
  // which way do the lights show: green for one axis, red for the other, all red inside a TRAFFIC CTRL zone
  const sigCols = { r: [new THREE.Color(1.6, .12, .1), new THREE.Color(.09, .02, .02)], a: [new THREE.Color(1.6, .9, .1), new THREE.Color(.08, .05, .01)], g: [new THREE.Color(.15, 1.6, .9), new THREE.Color(.02, .07, .05)] };
  // active = nodes whose feeds are open: NPCs far from all of them are still simulated but not drawn
  function update(G, time, active) {
    pedPos.length = 0; carPos.length = 0;
    const eyes = (active || []).map(n => n.camPos || [n.x, n.y]), seen = (x, z, r) => !eyes.length || eyes.some(e => (e[0] - x) * (e[0] - x) + (e[1] - z) * (e[1] - z) < r * r);
    for (const I of pools2) I.n = 0;
    const near = (x, z) => { let b = eyes.length ? 1e9 : 0; for (const e of eyes) b = Math.min(b, (e[0] - x) * (e[0] - x) + (e[1] - z) * (e[1] - z)); return b }, stage3 = G.result && G.result.win ? suspect.position : null, onStage = (x, z) => stage3 && Math.hypot(x - stage3.x, z - stage3.z) < 13;
    const drawCar = (kind, m, x, z, c, dist) => { const set = cars[kind]; let I = set.lo && near(x, z) > NEAR_CAR * NEAR_CAR ? set.lo : set.hi, id = I.add(m); if (id < 0 && set.lo && I === set.hi) { I = set.lo; id = I.add(m) } I.tint(id, 'Paint_Tint', c); if (id >= 0 && I === set.hi && WHEEL[kind]) addWheels(kind, m, dist || 0); return id };
    for (const p of parkedCars) if (seen(p.x, p.z, 420) && !onStage(p.x, p.z)) drawCar(p.kind, p.m, p.x, p.z, p.c);
    const dt = lastT == null ? 0 : Math.min(.25, Math.max(0, time - lastT)); lastT = time;
    let bn = 0; placeWalkers(G, dt);
    for (let i = 0; i < G.npcs.length; i++) {
      const n = G.npcs[i], L = looks[i % looks.length];
      if (n.car) {
        const x = n.x, z = n.y, yaw = n.yaw, kind = n.kind;
        if (!seen(x, z, 420) || onStage(x, z)) continue;
        q.setFromAxisAngle(Y, yaw); base.compose(v3.set(x, .03, z), q, sv.set(1, 1, 1));
        if (drawCar(kind, base, x, z, col.set(kind === 'bus' ? (L.lat < .5 ? 0x2f6fd8 : 0x3aa655) : kind === 'taxi' ? (L.lat < .6 ? 0xf08a24 : 0xd8dce0) : kind === 'truck' ? (L.lat < .55 ? 0xe4e6e8 : 0x27406e) : kind === 'moto' ? (L.lat < .5 ? 0x2c8f86 : 0x23262c) : kind === 'compact' && L.lat < .5 ? 0x8fb0ac : L.carCol), n.dist) < 0) continue;
        if (kind === 'moto') { cars.moto.hi.tint(cars.moto.hi.n - 1, 'Shirt_Tint', col.set(L.lat < .5 ? 0x2b7f78 : 0x33373f)); cars.moto.hi.tint(cars.moto.hi.n - 1, 'Pants_Tint', col.set(L.pants)) }
        const len = { bus: 5.6, truck: 2.5, van: 2.5, compact: 1.8, moto: .8 }[kind] || 2.3, gx = x, gz = z, thin = kind === 'moto' ? .5 : 1;
        if (bn < MAXC + 10) { glowAt(beamM, bn, gx, gz, yaw, 3.4 * thin, 9, len + 4.6); glowAt(tailM, bn, gx, gz, yaw, 2.6 * thin, 2.2 * thin, -len - .8); bn++ }
        carPos.push({ x: gx, z: gz, y: .9, kind, yaw });
      } else {
        if (pedPos.length >= MAXP) continue;
        const S = vis[i], x = S.x, z = S.z;
        if (!seen(x, z, 260) || onStage(x, z)) continue;
        const hi = ppl.hi.head.n < NP && near(x, z) < NEAR_PED * NEAR_PED, B = hi ? ppl.hi : ppl.lo, s = L.scale, walking = !n.idle;
        const run = n.spd > 5.2, A = walking ? .34 + n.spd * .06 : 0, g = gait(time * stepRate(n.spd, A || 1, run ? 11 : 8.5) + L.phase, A, run), text = hi && !L.umb && (walking ? L.texting : L.phone);
        q.setFromAxisAngle(Y, S.yaw); base.compose(v3.set(x, (n.e.type === 'alley' ? .03 : .16) - g.drop * s, z), q, sv.set(s * L.build, s, s * L.build));
        const at = (I, y, rx) => { tmp.makeRotationX(rx || 0).setPosition(0, y, 0); return I.add(m4.copy(base).multiply(tmp)) }, shirt = c => col.set(c).multiplyScalar(1.15), lean = run ? .12 : walking ? .035 : 0;
        const T = hi ? B[L.top] : B.torso, ti = at(T, HIP, lean); T.tint(ti, 'Shirt_Tint', shirt(n.col)); T.tint(ti, 'Pants_Tint', col.set(L.pants));
        const nod = text ? .38 : 0, hy = 1.52, hd = at(B.head, hy, nod); B.head.tint(hd, 'Skin_Tint', col.set(L.skin)); B.head.tint(hd, 'Hair_Tint', col.set(L.hair));
        const legCol = L.skirt && !L.coat ? 0x17181c : L.pants;
        for (const k of [0, 1]) {
          const sg = k ? 1 : -1; let ua = g.arm[k], el = g.elbow[k];
          if (k && L.umb) { ua = -.45; el = -1.55 } else if (k && text) { ua = -.5; el = -1.6 } else if (!walking) { ua = .04; el = -.16 }
          const li = limb(B.leg, g.hip[k], sg * .09, HIP); B.leg.tint(li, 'Pants_Tint', col.set(legCol));
          const ai = limb(B.arm, hi ? ua : ua + el * .5, sg * SHO, 1.46); B.arm.tint(ai, 'Shirt_Tint', shirt(n.col)); B.arm.tint(ai, 'Skin_Tint', col.set(L.skin));
          if (hi) {
            const si = joint(B.shin, g.hip[k], sg * .09, HIP, KNEE, g.knee[k]); B.shin.tint(si, 'Pants_Tint', col.set(legCol));
            const fi = joint(B.fore, ua, sg * SHO, 1.46, ELBOW, el); B.fore.tint(fi, 'Shirt_Tint', shirt(n.col)); B.fore.tint(fi, 'Skin_Tint', col.set(L.skin));
            if (k && text) extra.phone.add(m4);
          }
        }
        if (hi) {
          if (L.bag && !L.tote) at(extra.bag, HIP, lean); if (L.tote) { const e = at(extra.tote, HIP); extra.tote.tint(e, 'Tote_Tint', col.set(L.toteCol)) }
          if (L.coat) { const e = at(extra.coat, HIP); extra.coat.tint(e, 'Shirt_Tint', shirt(n.col)) } else if (L.skirt) { const e = at(extra.skirt, HIP); extra.skirt.tint(e, 'Pants_Tint', col.set(L.pants)) }
          if (L.long) { const e = at(extra.hair, hy, nod); extra.hair.tint(e, 'Hair_Tint', col.set(L.hair)) }
          if (L.hat) { const e = at(extra[L.hat], hy, nod); extra[L.hat].tint(e, 'Cap_Tint', col.set(L.hatCol)) }
          if (L.mask) at(extra.mask, hy, nod);
        }
        if (L.umb) { const ui = extra.umb.add(base); extra.umb.tint(ui, 'Umbrella_Tint', col.set(L.umb)) }
        pedPos.push({ x, z, y: 1.1 * s });
      }
    }
    for (const I of pools2) I.done();
    for (const M of [beamM, tailM]) { M.count = bn; M.instanceMatrix.needsUpdate = true }
    // traffic signals
    for (const sgl of signals) {
      const nd = nodes[sgl.node], frozen = G.zones.some(z => z.kind === 'traffic' && Math.hypot(z.x - nd.x, z.y - nd.y) < z.r);
      const state = frozen ? 'r' : signal(nd, sgl.axis, G.now);
      sigI.tint(sgl.id, 'SigRed', sigCols.r[state === 'r' ? 0 : 1]); sigI.tint(sgl.id, 'SigAmber', sigCols.a[state === 'a' ? 0 : 1]); sigI.tint(sgl.id, 'SigGreen', sigCols.g[state === 'g' ? 0 : 1]);
    }
    // people's lights: red man; green man with a bar that runs down, flashing for the last 4 seconds
    const bar = pedSigI.by.SigPedTime;
    for (const p of pedSignals) {
      const { left, share } = walkSignal(p.node, G.now), lit = left > 4 || left > 0 && left % .8 > .3;
      pedSigI.tint(p.id, 'SigPedRed', sigCols.r[left ? 1 : 0]); pedSigI.tint(p.id, 'SigPedGreen', sigCols.g[lit ? 0 : 1]); pedSigI.tint(p.id, 'SigPedTime', sigCols.g[0]);
      tmp.makeScale(1, Math.max(.001, share), 1).setPosition(0, 2.28 * (1 - share), 0); bar.setMatrixAt(p.id, m4.copy(p.m).multiply(tmp));   // shrinks towards its foot
    }
    bar.instanceMatrix.needsUpdate = true;
    for (const m of sigI.meshes.concat(pedSigI.meshes)) if (m.instanceColor) m.instanceColor.needsUpdate = true;
    // operator tools in the street
    const nets = G.zones.filter(z => z.kind === 'net');
    drones.forEach((d, k) => { const z = nets[k / 3 | 0]; d.visible = !!z; if (!z) return; const a = k * 2.094 + time * .35, r = 34 + 12 * Math.sin(time * .5 + k); d.position.set(z.x + Math.cos(a) * r, 11 + Math.sin(time * 1.7 + k) * .6, z.y + Math.sin(a) * r); d.rotation.set(.12, -a, 0) });
    strips.forEach((g, k) => { const sp3 = G.spikes[k]; g.visible = !!sp3; if (!sp3) return; const q3 = segs.find(q => (q.A.id === sp3.node || q.Bn.id === sp3.node) && q.e.type !== 'alley'); if (!q3) { g.visible = false; return } const d = q3.A.id === sp3.node ? q3.ra + 4 : q3.L - q3.rb - 4, c = q3.P(d, 0); g.position.set(c[0], .05, c[1]); g.rotation.y = Math.atan2(q3.dx, q3.dz); g.scale.x = q3.w / 7.4 });
    for (const sh of shutters) { const on = (G.locks[sh.node] || 0) > G.now; sh.k = Math.max(0, Math.min(1, sh.k + (on ? dt : -dt) * 1.6)); sh.g.visible = sh.k > .01; sh.g.scale.y = Math.max(.02, sh.k); sh.g.position.y = .16 + 2.4 * (1 - sh.k) }
    // police
    const blink = Math.floor(time * 7) % 2;
    G.police.forEach((p, i) => {
      const c = cops[i], mv = p.mv, h = G.heading(p), yaw = Math.atan2(h[0], h[1]), far = !(Math.hypot(c.position.x - mv.x, c.position.z - mv.y) < 15);
      { let d = yaw - c.userData.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); c.userData.yaw = far ? yaw : c.userData.yaw + d * (1 - Math.exp(-dt * (mv.e ? 7 : 2.5))) }   // steer round corners, no snapping
      const f = mv.e ? edgeFrame(mv.e, mv.from, mv.to, 0) : null, lat = sirenLat(c.userData, G, mv, dt);
      c.position.set(mv.x + (f ? f.rx * lat : 0), .03, mv.y + (f ? f.rz * lat : 0)); c.rotation.y = c.userData.yaw; rollWheels(c, c.position.x, c.position.z);
      c.userData.red.material.emissiveIntensity = blink ? 8 : .3; c.userData.blue.material.emissiveIntensity = blink ? .3 : 8;
      O3.position.set(c.position.x, .25, c.position.z); O3.rotation.set(0, 0, 0); O3.scale.setScalar(16); O3.updateMatrix(); copGlow.setMatrixAt(i, O3.matrix); copGlow.setColorAt(i, col.set(blink ? 0xff2030 : 0x2060ff));
    });
    copGlow.instanceMatrix.needsUpdate = true; if (copGlow.instanceColor) copGlow.instanceColor.needsUpdate = true;
    // suspect
    const v = G.v, mv = v.mv, under = G.underground();
    suspect.visible = !under; officers.hide();
    if (suspect.visible) {
      const car = G.P.mode === 'car', type = mv.e ? mv.e.type : 'alley';
      const f = !mv.e ? null : car || v.mounted ? edgeFrame(mv.e, mv.from, mv.to, 0) : footFrame(mv.e, mv.from, mv.to, Math.min(1, mv.t), footLat(type)); if (f) suspect.userData.yaw = f.yaw;
      const lat = car ? sirenLat(suspect.userData, G, mv, dt) : !f ? 0 : v.mounted ? (type === 'alley' ? .8 : ROAD_W[type] / 2 - 1) : f.lat;
      suspect.position.set(mv.x + (f ? f.rx * lat : 0), car || type === 'alley' || v.mounted ? .03 : .16, mv.y + (f ? f.rz * lat : 0)); suspect.rotation.y = suspect.userData.yaw || 0;
      for (const id in wear) for (const g of wear[id]) g.visible = id === G.P.id && !G.disguised();
      sPerson.position.set(0, 0, 0); sPerson.rotation.set(0, 0, 0); sPerson.visible = !car; sCar.visible = car; scooter.visible = !car && v.mounted;
      sp.shirt.set(G.disguised() ? 0x8a8090 : G.P.color); if (G.P.doubles) sp.shirt.multiplyScalar(1.5);   // white has to read as white under street lamps
      for (const m of sMats) m.color.copy(sp.shirt);
      const moving = mv.e && G.now >= v.wait && G.now >= v.stun && !v.mounted, g = gait(time * 10, moving ? .75 : 0, true);
      pose(sLimb, moving ? g : null); if (car) rollWheels(sCar, suspect.position.x, suspect.position.z);
      if (v.mounted) { sArms.forEach((a, k) => { a.rotation.set(-.55, 0, k ? -.1 : .1); a.low.rotation.x = -.75 }); sLegs.forEach((l, k) => { l.rotation.x = k ? -.2 : .12; l.low.rotation.x = .15 }) }   // hands on the bar
      sPerson.position.y = v.mounted ? .2 : moving ? -g.drop : 0;
      redCase.visible = !!G.P.doubles; redCase.position.set(.25, .24, 0); if (redCase.visible) { sArms[1].rotation.x = 0; sArms[1].low.rotation.x = 0 }   // the carrying arm hangs still
      ring.visible = beam.visible = v.scan > G.now; ring.position.y = 2.3 + Math.sin(time * 4) * .12;
      if (stage3) poseArrest(G, f, type, car);
      suspectPos = { x: suspect.position.x, z: suspect.position.z, y: car ? .9 : 1.1 };
    } else suspectPos = null;
    doubles.forEach((D, i) => {
      const d = G.doubles[i], g = D.g; D.pos = null; g.visible = !!d && !stage3 && seen(d.mv.x, d.mv.y, 260); if (!g.visible) return;
      const mv = d.mv, type = mv.e ? mv.e.type : 'alley', f = mv.e ? footFrame(mv.e, mv.from, mv.to, Math.min(1, mv.t), footLat(type)) : null, lat = f ? f.lat : 0; if (f) g.rotation.y = f.yaw;
      g.position.set(mv.x + (f ? f.rx * lat : 0), type === 'alley' ? .03 : .16, mv.y + (f ? f.rz * lat : 0));
      D.skirt.visible = !d.exposed; for (const m of D.shirts) m.color.set(d.exposed ? 0x59616b : G.P.color).multiplyScalar(d.exposed ? 1 : 1.5);
      const mov = mv.e && G.now >= d.wait, o = gait(time * 10 + i * 2, mov ? .75 : 0, true); pose(D.limb2, mov ? o : null); if (mov) g.position.y -= o.drop;
      D.pos = { x: g.position.x, z: g.position.z, y: 1.1, d: !d.exposed };
    });
    rainMat.uniforms.uT.value = time; waterMat.uniforms.uT.value = time; reflMat.uniforms.uT.value = time;
    for (const b of boats) {   // loop along the river between the city edges
      const span = 1300, u = ((time * 4.5 * b.dir + b.off) % span + span) % span, x = -150 + u, z = riverY(x) + b.lane, z2 = riverY(x + b.dir) + b.lane;
      b.g.position.x = x; b.g.position.z = z; b.g.rotation.y = Math.atan2(-(b.dir), -(z2 - z)) + Math.PI;   // bow (-Y in Blender = +Z here) points along travel
      b.glow.position.set(x, -1.22, z); b.glow.rotation.y = b.g.rotation.y;
    }
  }

  // the arrest, staged: he stands with his hands up, two officers cover him, the patrol car blocks the street behind
  const shot = { x: 0, z: 0, ax: 0, az: 1, sx: 0, sz: 0 };
  officers.hide = () => officers.forEach(o => { o.visible = false });
  function poseArrest(G, f, type, car) {
    const S = suspect.position, yaw = suspect.userData.yaw || 0, ax = Math.sin(yaw), az = Math.cos(yaw), rx = -az, rz = ax, road = type !== 'alley', off = car ? 2.5 : f && road ? ROAD_W[type] / 2 + 3.4 : 0;
    const out = car ? 1.7 : 0, sgn = car ? .8 : off ? -1 : .3;   // a driver stands beside the car: aim at him, with the car behind
    Object.assign(shot, { x: S.x + rx * out, z: S.z + rz * out, ax, az, sx: rx * sgn, sz: rz * sgn });
    scooter.visible = false; sPerson.visible = true;
    if (car) { sPerson.position.set(-1.9, 0, .6); }   // out of the car, on its left
    redCase.position.set(.42, -.14, 0);   // set down on the pavement
    sArms.forEach((a, k) => { a.rotation.set(-2.6, 0, k ? .42 : -.42); a.low.rotation.x = -.5 }); sLegs.forEach(l => { l.rotation.x = l.low.rotation.x = 0 }); sPerson.position.y = 0;
    officers.forEach((o, k) => { o.visible = true; const back = 2.9 + k * .5, sd = (k ? 1.25 : -1.25) + (car ? 1.9 : 0); const at = paths.open(S.x - ax * back + rx * sd, S.z - az * back + rz * sd); o.position.set(at[0], S.y, at[1]); const tx = S.x + (car ? rx * 1.9 : 0) - o.position.x, tz = S.z + (car ? rz * 1.9 : 0) - o.position.z; o.rotation.y = Math.atan2(tx, tz) });
    const c = cops[(G.result.by || 1) - 1], toRoad = off && !car ? off - 2.2 : 0;
    c.position.set(S.x - ax * 9 - rx * toRoad, .03, S.z - az * 9 - rz * toRoad); c.rotation.y = yaw + (road ? .55 : .12);
    cops.forEach(o => { if (o !== c && Math.hypot(o.position.x - S.x, o.position.z - S.z) < 13) o.position.y = -20 });
  }
  /* ---- CCTV cameras ---- */
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, .3, 900);
  let envReady = false;
  function buildEnv(renderer) {   // reflection probe: dark sky, warm horizon, neon blobs -> wet roads and car glass
    const es = new THREE.Scene(); es.background = new THREE.Color('#0a0e16');
    const dome = new THREE.Mesh(skyGeo, sky.material); es.add(dome);
    NEON.concat(['#ffc880', '#ffc880', '#ffffff']).forEach((c, i) => { const b = new THREE.Mesh(new THREE.BoxGeometry(60, 20 + (i % 3) * 15, 4), new THREE.MeshBasicMaterial({ color: c })); const a = i / 11 * 6.283; b.position.set(Math.cos(a) * 200, 20 + (i % 4) * 14, Math.sin(a) * 200); b.lookAt(0, 20, 0); es.add(b) });
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, .03).texture; pm.dispose(); envReady = true;
  }
  function poseCam(node) {
    const fov = node.dash ? 56 : 50; if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix() }
    if (node.dash) {   // behind the windscreen of a patrol car: low, wide, bonnet in the picture
      const c = cops[node.dash.id - 1], yaw = c.userData.yaw, s = Math.sin(yaw), k = Math.cos(yaw), hum = node.dash.mv.e ? Math.sin((lastT || 0) * 31) * .006 : 0;
      cam.position.set(c.position.x + s * .78, 1.33 + hum, c.position.z + k * .78); cam.lookAt(c.position.x + s * 30, -.4, c.position.z + k * 30); cam.updateMatrixWorld(); return;
    }
    const b = camBasis(node), p = node.camPos || [b.x + b.r[0] * 3.5, b.y + b.r[1] * 3.5];
    cam.position.set(p[0], 6.5, p[1]);
    cam.lookAt(b.x + b.f[0] * 36, 0, b.y + b.f[1] * 36); cam.updateMatrixWorld();
  }
  function render(renderer, node, rt, zoom) {
    if (!envReady) buildEnv(renderer);
    poseCam(node); sky.position.copy(cam.position);
    for (const c of Inst.chunks) if (c.small) c.mesh.visible = Math.hypot(c.x - cam.position.x, c.z - cam.position.z) < smallDist + CELL * .71; rain.position.set(cam.position.x + (cam.getWorldDirection(v3).x * 30), 0, cam.position.z + v3.z * 30);
    if (zoom) { const w = 1280 / zoom.k, h = 720 / zoom.k; cam.setViewOffset(1280, 720, zoom.cx * 1280 - w / 2, zoom.cy * 720 - h / 2, w, h) }
    // from the driver's seat the beacons would flash the whole picture red and blue: a faint, slow sweep instead
    const own = node.dash ? node.dash.id - 1 : -1; if (own >= 0) { const w = .5 + .5 * Math.sin((lastT || 0) * 5); copGlow.setColorAt(own, col.setRGB(.22 * w, .02, .22 * (1 - w))); copGlow.instanceColor.needsUpdate = true }
    renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null); if (zoom) cam.clearViewOffset();
    if (own >= 0) { copGlow.setColorAt(own, col.set(Math.floor((lastT || 0) * 7) % 2 ? 0xff2030 : 0x2060ff)); copGlow.instanceColor.needsUpdate = true }
  }
  // where the suspect sits in a feed right now (0..1), for the lock-on brackets after a tag
  function track(node) {
    if (!suspectPos) return null; poseCam(node);
    const a = v3.set(suspectPos.x, 0, suspectPos.z).project(cam), ay = a.y, z = a.z, b = sv.set(suspectPos.x, suspectPos.y * 1.75, suspectPos.z).project(cam);
    if (z > 1 || Math.abs(b.x) > 1.05 || Math.abs(b.y) > 1.05) return null;
    return { x: (b.x + 1) / 2, y: (1 - (ay + b.y) / 2) / 2, h: Math.max(.03, (b.y - ay) / 2), d: Math.hypot(cam.position.x - suspectPos.x, cam.position.z - suspectPos.z) };
  }
  // slow push-in on the arrest; k runs 0..1
  function renderShot(renderer, rt, k) {
    if (!envReady) buildEnv(renderer);
    const e = 1 - Math.pow(1 - k, 2), d = 8.5 - 3.2 * e, side = 1.6 + 1.5 * e, y = 1.25 + .75 * (1 - e);
    cam.fov = 38; cam.updateProjectionMatrix(); cam.position.set(shot.x + shot.ax * d + shot.sx * side, y, shot.z + shot.az * d + shot.sz * side);
    cam.lookAt(shot.x - shot.ax * 2.5 + shot.sx * .9, 1.25, shot.z - shot.az * 2.5 + shot.sz * .9); cam.updateMatrixWorld(); sky.position.copy(cam.position);
    for (const c of Inst.chunks) c.mesh.visible = true;
    rain.position.set(cam.position.x, 0, cam.position.z);
    renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null); cam.fov = 50; cam.updateProjectionMatrix();
  }
  // pick the person/car under a feed click (fx, fy in 0..1). Generous radius: feeds are small on a laptop.
  function pickAt(node, fx, fy) {
    poseCam(node); const cands = [];
    const add = (p, kind, i) => { v3.set(p.x, p.y, p.z).project(cam); if (v3.z > 1 || v3.z < -1) return; const dx = ((v3.x + 1) / 2 - fx) * 1024, dy = ((1 - v3.y) / 2 - fy) * 576, d = Math.hypot(dx, dy); const dist = cam.position.distanceTo(sv.set(p.x, p.y, p.z)); cands.push({ kind, d, dist, i }) };
    pedPos.forEach(p => add(p, 'npc')); carPos.forEach(p => add(p, 'npc')); doubles.forEach((D, i) => { if (D.pos) add(D.pos, D.pos.d ? 'd' : 'npc', i) }); if (suspectPos) add(suspectPos, 'v');
    const ok = cands.filter(c => c.d < Math.max(14, 520 / c.dist)).sort((a, b) => a.d - b.d);
    return ok[0] || null;
  }
  return { scene, update, render, renderShot, track, setDetail, pick: pickAt, cam, paths, actors: { ped: pedPos, car: carPos, cops, suspect: () => suspectPos } };
}
