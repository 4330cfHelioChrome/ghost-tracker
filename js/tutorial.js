// Ghost Tracker - the training case. An officer plays the suspect on a fixed route (Gangnam E5 to E6), so every
// step can be taught in the same order. Once the last lesson is done the normal suspect AI takes over for the arrest.
import { nodes, edges } from './sim.js';
import { advise } from './guide.js';

export const TRAINING = { id: 'training', training: true, par: 180, name: 'Han Sol', age: 29, tag: 'FIELD EXERCISE', color: '#a64dff', start: [4, 4], look: 'Purple track jacket',
  trait: 'A colleague playing the suspect. Walks from Gangnam E5 to E6.', mode: 'foot', stars: 1,
  counter: { key: 'net', name: 'DRONE NET', cost: 35, desc: 'Slow alleys in an area 12s', node: true } };

const A = 44, EAST = 45, B = 54;   // CAM-24 looks from A toward EAST, CAM-28 looks from B toward A
const PATROLS = [41, 47, 14];
const edge = (a, b) => edges.find(e => e.type === 'road' && ((e.a === a && e.b === b) || (e.a === b && e.b === a)));
// legs of his walk: from, to, start, end (share of the street), metres per second.
// The slow legs are where no tree, pole or railing hides him from the lesson's camera
const LEGS = [[EAST, A, .8, .93, .8], [EAST, A, .93, 1, 6], [A, B, 0, .76, 6], [A, B, .76, .87, .7]];

// ui() -> { mode, app, dash }: which view the player is in, and whether a patrol dashcam is on the main screen
export function createTraining(G, ui) {
  const S = G.stats; let i = -1, leg = 0, t = LEGS[0][2], go = false, base = {}, since = 0;
  const cam = n => nodes[n].camId, last = LEGS[3], spot = { x: nodes[A].x + (nodes[B].x - nodes[A].x) * last[3], y: nodes[A].y + (nodes[B].y - nodes[A].y) * last[3] };
  const STEPS = [
    { key: 'F', step: 0, title: 'Know who you are looking for', short: 'Press F to read the case file.', why: 'The case file shows his face, his clothes and how he likes to escape. The color of his clothes is what you look for on camera.',
      done: () => ui().mode === 'file' },
    { key: 'SPACE', step: 0, app: 'cctv', title: 'Open the laptop', short: 'Press SPACE, then open CCTV with 2.', why: 'Every tool is an app in the left dock. Keys 1-6 open them from anywhere. The strip on top always shows which step of the hunt you are in.',
      done: () => ui().mode === 'laptop' && ui().app === 'cctv' },
    { step: 1, app: 'cctv', title: 'Tag him', short: 'Click the person in the purple track jacket on the main feed.', why: 'The small window zooms in where you point. A correct tag gives you a fix. A wrong one costs 8 bandwidth and raises TRACE.', show: 7,
      start: () => { keep(A) }, tick: () => keep(A), done: () => S.tags > base.tags },
    { key: 'R', step: 2, app: 'map', nodes: [B], title: 'Send a patrol ahead', short: 'Press R, then click the ringed junction E6.', why: 'All free patrols drive to your fix, but he keeps walking. The dashed lines are their routes with seconds to go. An order puts one patrol where he is heading.',
      start: () => { go = true }, done: () => S.dispatch > base.dispatch },
    { key: 'V', step: 2, title: 'Look through the patrol', short: 'Press V to open the dashcam of the patrol you sent.', why: 'Every patrol car has a dashcam. It is free, makes no TRACE and works while CCTV is locked, but it only sees what the car is facing. You can tag him on it too. V again shows the next patrol.',
      done: () => ui().mode === 'laptop' && ui().app === 'cctv' && ui().dash },
    { step: 0, app: 'cctv', nodes: [B], title: 'Find him again', short: 'He left ' + cam(A) + '. Open CCTV with 2 and click the ringed camera ' + cam(B) + '.', why: 'He is never on your map, so follow him from camera to camera. A hack costs 15 bandwidth and adds 22 TRACE. At 100 TRACE every camera is locked for 20 seconds.',
      done: () => G.feeds.some(f => f.node === B && f.ready <= G.now) },
    { step: 1, app: 'cctv', title: 'Refresh the fix', short: 'Tag him on ' + cam(B) + '.', why: 'A fix gets old while he walks. A new tag sends the patrols to the right place, and pays back 6 bandwidth and 8 TRACE.', show: 7,
      tick: () => keep(B), done: () => S.tags > base.tags },
    { key: 'C', step: 2, title: 'Refill your bandwidth', short: 'Press C to drink some coffee.', why: 'The exercise just used up most of your bandwidth. It refills slowly by itself. A sip gives 35 at once, but there are only three per case.',
      start: () => { G.energy = Math.min(G.energy, 12); base.coffee = G.coffee = Math.max(1, G.coffee) }, done: () => G.coffee < base.coffee },
    { step: 2, app: 'traffic', nodes: [B], title: 'Slow him down', short: 'Open TRAFFIC with 3 and click the ringed junction E6.', why: 'Red lights slow him on roads, and the crossing sensors report him. This makes no TRACE, so it also helps you find him when the trail is cold.',
      done: () => G.zones.some(z => z.kind === 'traffic' && Math.hypot(z.x - spot.x, z.y - spot.y) < z.r) },
    { step: 3, app: 'map', nodes: [], title: 'Make the arrest', why: 'A patrol that gets close enough starts a pursuit. In a real case he may break away, so keep a camera on him until it is over.',
      start: release, live: true, done: () => !G.running }
  ];
  function keep(id) {   // the lesson's camera stays on for as long as the lesson needs it
    let f = G.feeds.find(q => q.node === id); if (!f) { f = { node: id, start: G.now, ready: G.now, until: 0, hits: [] }; G.feeds.push(f); G.lastOpened = f }
    f.until = Math.max(f.until, G.now + 12);
  }
  function release() {   // the exercise ends here: patrols may close in and he starts running for real
    const v = G.v; v.mv.e = edge(A, B); v.wait = 0; v.goal = null; G.drive = null; G.spotT = G.now; G.tipT = 20; G.tapT = 60;
    G.police.forEach(p => { p.stun = 0 }); keep(B);
  }
  function drive(dt) {
    let [from, to, , end, speed] = LEGS[leg]; const e = edge(from, to), mv = G.v.mv;
    t = Math.min(end, t + speed * dt / e.len);
    if (t >= end && leg < 3 && (go || leg > 0)) { leg++; [from, to, t] = LEGS[leg] }
    const P = nodes[from], Q = nodes[to]; Object.assign(mv, { from, to, e: edge(from, to), t, x: P.x + (Q.x - P.x) * t, y: P.y + (Q.y - P.y) * t });
    for (const p of G.police) if (Math.min(Math.hypot(p.mv.x - mv.x, p.mv.y - mv.y), Math.hypot(p.mv.x - spot.x, p.mv.y - spot.y)) < 95) p.stun = G.now + .3;   // patrols wait round the corner until the last lesson
    G.spotT = 1e9; G.tipT = G.tapT = 1e9; G.trace = Math.min(G.trace, 70); if (STEPS[i] && STEPS[i].key !== 'C') G.energy = Math.max(G.energy, 40);   // no dead ends while learning
  }
  function next() { i++; since = G.now; base = { tags: S.tags, dispatch: S.dispatch, coffee: G.coffee }; const s = STEPS[i]; if (s && s.start) s.start() }

  G.drive = drive; drive(0);
  G.police.forEach((p, k) => { const n = nodes[PATROLS[k]]; Object.assign(p.mv, { from: n.id, to: n.id, e: null, t: 1, x: n.x, y: n.y }) });
  const coach = {
    get index() { return i }, total: STEPS.length, get step() { return STEPS[i] },
    // called every frame; true when a lesson was just completed
    update() {
      const s = STEPS[i]; if (!s || !G.running) return false;
      if (s.tick) s.tick(); if (!s.done()) return false; next(); return true;
    },
    advice() {
      const s = STEPS[i]; if (!s.live) return { step: s.step, text: s.short, nodes: s.nodes || [], app: s.app, key: s.key };
      if (G.chase || !G.lastKnown || G.now - G.lastKnown.t > 15) return advise(G, true);   // from here on it is the normal hunt
      return { step: 3, text: 'Patrols are closing in. Watch them on the map or on ' + cam(B) + '.', nodes: [], app: null };
    },
    // the feed where he should be pointed out, if the player has been looking for a while
    get point() { const s = STEPS[i]; return !!(s && s.show && G.now - since > s.show) }
  };
  G.coach = coach; next(); return coach;
}
