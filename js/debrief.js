// Ghost Tracker - debrief: after an arrest, replays the real chase on the map next to what the operator did,
// and shows how the grade was worked out.
import { W, H, GRADES, GRADE_AT } from './sim.js';
import { staticMap, UI } from './laptop.js';
const MONO = "'Share Tech Mono', monospace";
const MARK = { hack: [UI.cyan, 'HACK'], tag: [UI.green, 'TAG'], miss: [UI.amber, 'WRONG'], double: ['#c9c2ac', 'DOUBLE'], order: [UI.blue, 'ORDER'], spot: ['#e6c46a', 'SPOTTED'], break: ['#e08a5a', 'BROKE AWAY'], trace: [UI.red, 'TRACED'], arrest: [UI.red, 'ARREST'] };

export function playReplay(cv, G) {
  const g = cv.getContext('2d'), s = cv.width / W, map = staticMap(s), T = G.trail, end = G.result.time, dur = Math.min(9, 4 + end / 30), t0 = performance.now(), mine = cv.dataset.run = String(t0);
  const at = t => { let i = 0; while (i < T.length - 1 && T[i + 1][3] <= t) i++; return i };
  (function frame() {
    if (cv.dataset.run !== mine || !cv.offsetParent && performance.now() - t0 > 1500) return;
    const u = Math.min(1, ((performance.now() - t0) / 1000 % (dur + 3)) / dur), t = u * end, i = at(t);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.drawImage(map, 0, 0); g.fillStyle = 'rgba(8,11,14,.45)'; g.fillRect(0, 0, cv.width, cv.height);
    g.lineCap = g.lineJoin = 'round';
    for (const p of G.police) { g.strokeStyle = 'rgba(127,159,200,.55)'; g.lineWidth = 2; g.beginPath(); for (let k = 0; k <= Math.min(i, p.trail.length - 1); k++) { const [x, y] = p.trail[k]; k ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s) } g.stroke(); const q = p.trail[Math.min(i, p.trail.length - 1)]; if (q) { g.fillStyle = UI.blue; g.beginPath(); g.arc(q[0] * s, q[1] * s, 4.5, 0, 7); g.fill() } }
    for (let k = 1; k <= i; k++) { const a = T[k - 1], b = T[k]; g.strokeStyle = G.P.color; g.lineWidth = 3.5; g.globalAlpha = b[2] ? .35 : .95; g.setLineDash(b[2] ? [4, 6] : []); g.beginPath(); g.moveTo(a[0] * s, a[1] * s); g.lineTo(b[0] * s, b[1] * s); g.stroke() }
    g.setLineDash([]); g.globalAlpha = 1;
    { const [x, y] = T[0]; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x * s, y * s, 6, 0, 7); g.stroke() }
    for (const e of G.events) {
      if (e.t > t + .01) continue; const [c, name] = MARK[e.type], fresh = t - e.t < end * .07 || e.type === 'arrest', x = e.x * s, y = e.y * s;
      g.strokeStyle = g.fillStyle = c; g.lineWidth = 2; g.beginPath(); if (e.type === 'order') g.strokeRect(x - 5, y - 5, 10, 10); else { g.arc(x, y, e.type === 'arrest' ? 9 : 5, 0, 7); e.type === 'tag' || e.type === 'arrest' ? g.fill() : g.stroke() }
      if (fresh) { g.font = '700 12px ' + MONO; const lb = name, tw = g.measureText(lb).width + 10, lx = Math.min(cv.width - tw - 2, x + 9); g.fillStyle = 'rgba(8,11,14,.88)'; g.fillRect(lx, y - 21, tw, 17); g.fillStyle = c; g.textAlign = 'left'; g.fillText(lb, lx + 5, y - 8) }
    }
    const [x, y, under] = T[i]; g.fillStyle = under ? 'rgba(255,255,255,.35)' : '#fff'; g.beginPath(); g.arc(x * s, y * s, 5, 0, 7); g.fill(); g.strokeStyle = G.P.color; g.lineWidth = 2.5; g.stroke();
    // timeline
    const by = cv.height - 12; g.fillStyle = 'rgba(8,11,14,.85)'; g.fillRect(0, by - 8, cv.width, 20); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(10, by, cv.width - 20, 3); g.fillStyle = G.P.color; g.fillRect(10, by, (cv.width - 20) * u, 3);
    for (const e of G.events) { g.fillStyle = MARK[e.type][0]; g.fillRect(10 + (cv.width - 20) * e.t / end - 1, by - 4, 2, 11) }
    requestAnimationFrame(frame);
  })();
}

const mmss = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
// a bar split into grade zones, with the adjusted time as a needle
export function gradeBar(r) {
  const max = 2, zones = [...GRADE_AT, max], pos = Math.min(1, r.score / r.par / max) * 100, i = GRADES.indexOf(r.grade);
  let from = 0; const segs = zones.map((z, k) => { const w = (z - from) / max * 100; from = z; return `<i class="${GRADES[k]}${k === i ? ' on' : ''}" style="width:${w}%">${GRADES[k]}<small>${k < 4 ? '&lt; ' + mmss(z * r.par) : ''}</small></i>` }).join('');
  const parts = ['CATCH ' + mmss(r.time)]; if (r.penalty) parts.push('<b class="bad">+' + mmss(r.penalty) + ' PENALTY</b>'); if (r.bonus) parts.push('<b class="good">-' + mmss(r.bonus) + ' MEDALS</b>');
  const next = i > 0 ? Math.ceil(r.score - GRADE_AT[i - 1] * r.par) + 's FASTER FOR ' + GRADES[i - 1] : 'TOP GRADE';
  return `<div class="zones">${segs}<em style="--p:${pos}%"></em></div><div class="sum">${parts.join(' ')} = <b>${mmss(r.score)}</b><span>${next}</span></div>`;
}
