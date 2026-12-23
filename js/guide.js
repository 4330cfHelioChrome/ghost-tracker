// Ghost Tracker - the operator's assistant: works out which step of the hunt the player is in and what to try next.
// It only uses what the player can already see (feeds, tips, fixes), never the suspect's real position.
import { nodes, nearestNode, district, place, title } from './sim.js';

export const STEPS = [['find', 'FIND'], ['tag', 'TAG'], ['close', 'CLOSE IN'], ['arrest', 'ARREST']];

const camsNear = (G, x, y, n = 2) => nodes.filter(q => q.cam && !G.feeds.some(f => f.node === q.id)).map(q => [Math.hypot(q.x - x, q.y - y), q]).sort((a, b) => a[0] - b[0]).slice(0, n).map(q => q[1].id);

// -> { step, text, app: dock icon to point at, key: other key to press, nodes: map nodes to ring }
export function advise(G, plain) {
  if (G.coach && !plain) return G.coach.advice();   // training case: the lesson decides
  const lk = G.lastKnown, age = lk ? G.now - lk.t : 999, live = G.feeds.filter(f => f.ready <= G.now), tap = G.tips.find(t => t.kind === 'tap'), tip = G.tips.find(t => t.kind !== 'tap');
  const step = G.chase ? 3 : age < 15 ? 2 : live.length ? 1 : 0, out = (text, o = {}) => ({ step, text, nodes: [], ...o });
  if (G.radioArmed) return out('Click a junction ahead of him. The nearest patrol drives there and waits.', { app: 'map' });
  if (G.chase) {
    if (G.now - G.chase.seen > .5) return out('He slipped away from P' + G.chase.p.id + '. Open a camera next to the last fix before he gets far.', { app: 'cctv', nodes: camsNear(G, lk.x, lk.y) });
    if (G.P.counter.node && G.charges > 0 && G.energy >= G.P.counter.cost) return out('P' + G.chase.p.id + ' is on him. Slow him down: ' + G.P.counter.name + ' ahead of him.', { app: 'ops', nodes: [lk.node] });
    return out('P' + G.chase.p.id + ' is on him. Freeze the lights around him, or radio another patrol to cut him off.', { app: 'traffic', key: 'R', nodes: [lk.node] });
  }
  if (G.energy < 20 && G.coffee > 0) return out('Bandwidth is nearly gone. Drink some coffee: every sip gives 35.', { key: 'C' });
  if (G.traceLock > G.now) return out('Cameras are locked. Patrol dashcams still work (V), and so do red-light sensors and closed stations.', { app: 'traffic', key: 'V', nodes: lk ? [lk.node] : [] });
  if (age < 15) return out(age < 5 ? 'Fix confirmed. All free patrols are driving to it. Keep him in sight.' : 'The fix is getting old. Tag him again, or radio a patrol to where he is heading.', { key: 'R', nodes: lk ? [lk.node] : [] });
  if (G.trace > 70) return out('TRACE is high. Close in with patrols and sensors, let the cameras cool down.', { app: 'traffic' });
  if (live.length && live.every(f => G.now - f.ready > 7)) {
    const at = tap || tip || lk || nodes[live[0].node];
    return out('Not on this feed? He looks like: ' + G.P.look.toLowerCase() + '. Try a camera nearby.', { app: 'cctv', nodes: camsNear(G, at.x, at.y) });
  }
  if (live.length && G.P.doubles) return out(G.stats.miss && G.charges > 0 && G.energy >= G.P.counter.cost ? 'Too many white coats? ' + G.P.counter.name + ' marks the real one on every feed.' : 'White coats without a red case are doubles. Zoom in, then click the one with the case.', { app: G.stats.miss && G.charges > 0 ? 'ops' : 'cctv' });
  if (live.length) return out('Look for: ' + G.P.look.toLowerCase() + '. Click him on the feed to tag him.', { app: 'cctv' });
  if (G.feeds.length) return out('Connecting to the camera...', { app: 'cctv' });
  if (tap) return out('Phone tap: he is heading for ' + title(district(tap.x, tap.y)) + '. Watch a camera there or send a patrol ahead.', { app: 'cctv', key: 'R', nodes: camsNear(G, tap.x, tap.y) });
  if (tip) return out('A citizen saw him inside the dashed circle. Hack a camera in it.', { app: 'cctv', nodes: camsNear(G, tip.x, tip.y) });
  if (lk && age < 60) return out('Trail is ' + Math.floor(age) + 's old. Hack a camera around ' + place(nodes[lk.node]) + '.', { app: 'cctv', nodes: camsNear(G, lk.x, lk.y) });
  return out('No trail. Set a red-light sensor on a busy junction, or wait for the next tip.', { app: 'traffic' });
}
