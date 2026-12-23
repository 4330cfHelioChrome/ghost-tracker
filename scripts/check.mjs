// CI check: the simulation runs for every suspect without throwing, and the web model is intact.
import { readFileSync } from 'node:fs';
import * as S from '../js/sim.js';
import { TRAINING, createTraining } from '../js/tutorial.js';
import { advise } from '../js/guide.js';
import { notesFor, BPM } from '../js/audio.js';

const hooks = { toast() {}, onRadio() {}, onTag() {}, onEnd() {} };
let failures = 0;
for (let v = 0; v < S.VILLAINS.length; v++) {
  for (let d = 0; d < S.DIFFS.length; d++) {
    const G = S.createGame(v, d, hooks);
    let i = 0;
    try {
      while (G.running && i < 20 * 900) {
        G.step(0.05); i++;
        if (i % 40 === 0) {   // poke every tool so their code paths run
          const n = S.nodes[(i / 40) % S.nodes.length | 0];
          ['cctv', 'traffic', 'lock', 'dispatch', 'counter'].forEach(k => G.useTool(k, n));
          if (G.feeds[0]) G.tag(G.feeds[0], { kind: i % 80 ? 'npc' : 'v' });
          G.drinkCoffee();
        }
      }
      console.log(`ok   ${S.VILLAINS[v].id.padEnd(8)} ${S.DIFFS[d].n.padEnd(9)} ${G.result ? (G.result.win ? 'caught' : 'escaped') : 'running'} at ${G.now.toFixed(1)}s`);
    } catch (e) { failures++; console.error(`FAIL ${S.VILLAINS[v].id} ${S.DIFFS[d].n}: ${e.stack}`) }
  }
}
// body doubles: a wrong pick unmasks one, he comes back later, and none of them can be arrested as the suspect
{
  const G = S.createGame(S.VILLAINS.findIndex(v => v.doubles), 0, hooks), bad = m => { failures++; console.error('FAIL doubles: ' + m) };
  G.police.forEach(p => { p.stun = 1e9 }); G.feeds[0].until = 1e9; const f = G.feeds[0], e0 = G.energy;
  if (G.doubles.length !== 3) bad('expected three'); G.tag(f, { kind: 'd', i: 1 });
  if (!G.doubles[1].exposed || G.stats.miss !== 1 || G.lastKnown || G.energy >= e0) bad('a wrong pick must unmask him, cost bandwidth and give no fix');
  let back = false; for (let i = 0; i < 20 * 300 && G.running; i++) { G.step(.05); back = back || !G.doubles[1].exposed; if (G.doubles.some(d => !Number.isFinite(d.mv.x))) { bad('lost position'); break } }
  if (!back) bad('never came back'); if (!G.running) bad('ended without a patrol'); else console.log('ok   doubles unmasked and replaced');
}
// the training case must be finishable every time, by a quick player and by a slow one
for (const wait of [0.5, 4, 15]) for (let k = 0; k < 10; k++) {
  const G = S.createGame(TRAINING, 0, hooks), view = { mode: 'room', app: 'map' }, coach = createTraining(G, () => view);
  let at = 0, unseen = 0;
  try {
    const does = [() => { view.mode = 'file' }, () => { view.mode = 'laptop'; view.app = 'cctv' }, () => tag(), () => G.useTool('dispatch', S.nodes[54]), () => { view.dash = true }, () => G.useTool('cctv', S.nodes[54]), () => tag(), () => G.drinkCoffee(), () => G.useTool('traffic', S.nodes[54])];
    const tag = () => { const f = G.feeds.find(f => G.feedVisible(f)); if (f) G.tag(f, { kind: 'v' }); else unseen++ };
    while (G.running && G.now < 900) {
      G.step(.05); advise(G); if (coach.update()) at = G.now;
      if (G.now - at > wait) { at = G.now; if (does[coach.index]) does[coach.index](); else tag() }
    }
    if (!G.result || !G.result.win) throw new Error('stuck at lesson ' + (coach.index + 1));
    if (!k) console.log(`ok   training, ${wait}s per lesson: caught at ${G.now.toFixed(1)}s, ${unseen} tries without a view`);
  } catch (e) { failures++; console.error(`FAIL training (${wait}s): ${e.stack}`) }
}
// dashcams: free, open during a TRACE lock, looking down a street, and good for a tag
{
  const G = S.createGame(0, 0, hooks), bad = m => { failures++; console.error('FAIL dashcam: ' + m) }; let off = 0, seen = 0;
  for (let i = 0; i < 20 * 120; i++) {
    G.running = true; G.step(.05);
    for (const p of G.police) {
      if (i % 200 === 0) p.order = Math.floor(Math.random() * S.nodes.length);
      const n = G.cam(p.dash.node), b = S.camBasis(n); if (![n.heading, b.x, b.y].every(Number.isFinite) || Math.hypot(b.x - p.mv.x, b.y - p.mv.y) > .01) off++;
      if (!p.mv.e && !S.adj[p.mv.from].some(a => { const m = S.nodes[a.to], q = S.nodes[p.mv.from]; return Math.abs(Math.atan2(m.y - q.y, m.x - q.x) - n.heading) < .01 })) off++;
      seen += G.feedVisible(p.dash);
    }
  }
  {   // the pursuit marker: ahead, left, right, behind, and nothing without eyes on him
    const p = G.police[0], a = S.adj[44].find(a => a.e.type === 'road'), P = S.nodes[44], Q = S.nodes[a.to], f = [(Q.x - P.x) / Math.hypot(Q.x - P.x, Q.y - P.y), (Q.y - P.y) / Math.hypot(Q.x - P.x, Q.y - P.y)];
    G.feeds.length = 0; Object.assign(p.mv, { from: 44, to: a.to, e: a.e, t: 0, x: P.x, y: P.y }); p.stun = 0; G.v.disguise = 0; G.chase = { p, seen: G.now, start: G.now, broke: true, fixT: G.now };
    const at = (u, s) => { Object.assign(G.v.mv, { from: 44, to: a.to, e: a.e, x: P.x + f[0] * u - f[1] * s, y: P.y + f[1] * u + f[0] * s }); return G.sightline(p) };
    if (!at(30, 3).clear || at(30, 3).side < 0 || at(5, -25).clear || at(5, -25).side > 0 || at(-20, 0).clear || at(-20, 0).ahead > 0) bad('pursuit marker on the wrong side'); G.chase.seen -= 2; if (at(30, 0)) bad('marker without eyes on him'); G.chase = null;
  }
  if (off) bad(off + ' frames off the car or facing no street');
  G.running = true; G.traceLock = G.now + 20; const e = G.energy, t = G.trace, v = G.v.mv; G.lastTag = null; G.tag(G.police[1].dash, { kind: 'v' });
  if (!G.lastKnown || G.lastKnown.x !== v.x || G.energy < e || G.trace > t) bad('a tag must give a fix and cost nothing'); else console.log('ok   dashcams, suspect in view for ' + (seen / 20).toFixed(0) + 's of 120s');
}
// traffic: nobody is run over, cars do not drive through each other, and nothing gets stuck
{
  const G = S.createGame(0, 0, hooks), cars = G.npcs.filter(n => n.car), people = G.npcs.filter(n => !n.car); let hit = 0, crash = 0, waited = 0, longest = 0; const still = new Map();
  for (let i = 0; i < 20 * 180; i++) {
    G.running = true; G.step(.05);
    for (const c of cars) { const w = c.v < .1 ? (still.get(c) || 0) + .05 : 0; still.set(c, w); longest = Math.max(longest, w) }
    if (i % 4) continue;
    for (const p of people) if (p.path) for (const c of cars) { const dx = p.x - c.x, dz = p.y - c.y, s = Math.sin(c.yaw), k = Math.cos(c.yaw); if (Math.abs(dx * s + dz * k) < c.hl && Math.abs(dx * k - dz * s) < .9) hit++ }
    for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) if (Math.hypot(cars[a].x - cars[b].x, cars[a].y - cars[b].y) < 1.6) crash++;
  }
  if (hit > 3 || crash > 3 || longest > 170) { failures++; console.error(`FAIL traffic: ${hit} people in cars, ${crash} cars in cars, longest wait ${longest.toFixed(0)}s`) }
  else console.log(`ok   traffic: ${cars.length} cars, ${people.length} people, longest wait ${longest.toFixed(0)}s`);
}
// sound: every bar of the score is playable, and every effect the game asks for exists
{
  let n = 0, wrong = 0; for (const st of Object.keys(BPM)) for (let i = 0; i < 128; i++) for (const e of notesFor(st, i)) { n++; if (!Number.isFinite(e.note) || !(e.vol > 0 && e.vol <= 1) || !(e.len > 0)) wrong++ }
  const src = f => readFileSync(new URL('../js/' + f, import.meta.url), 'utf8'), audio = src('audio.js'), have = new Set([...audio.slice(audio.indexOf('const SFX = {')).matchAll(/^    (\w+)\(t/gm)].map(m => m[1]));
  const asked = [...(src('main.js') + audio).matchAll(/(?:audio|A)\.play\(([^)]*)/g)].flatMap(m => [...m[1].split(' : ').join('? ').matchAll(/(?:^|\? )'(\w+)'/g)].map(q => q[1])).concat(['hack', 'lights', 'shutter', 'drone', 'lockall', 'spike', 'scan', 'ok', 'deny']);
  const missing = asked.filter(k => !have.has(k)); if (wrong || missing.length || !n) { failures++; console.error('FAIL sound: ' + wrong + ' bad notes, missing effects: ' + missing) } else console.log(`ok   sound (${n} notes, ${have.size} effects)`);
}
for (const f of ['room.json', 'street.json']) {
  const model = JSON.parse(readFileSync(new URL('../assets/' + f, import.meta.url)));
  const glb = Buffer.from(model.glb, 'base64');
  if (glb.toString('ascii', 0, 4) !== 'glTF') { failures++; console.error(`FAIL assets/${f} does not hold a GLB`) }
  else console.log(`ok   assets/${f} (${glb.length} byte GLB)`);
}
if (failures) { console.error(failures + ' failure(s)'); process.exit(1) }
