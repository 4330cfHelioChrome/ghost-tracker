// CI check: the simulation runs for every suspect without throwing, and the web model is intact.
import { readFileSync } from 'node:fs';
import * as S from '../js/sim.js';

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
for (const f of ['room.json', 'street.json']) {
  const model = JSON.parse(readFileSync(new URL('../assets/' + f, import.meta.url)));
  const glb = Buffer.from(model.glb, 'base64');
  if (glb.toString('ascii', 0, 4) !== 'glTF') { failures++; console.error(`FAIL assets/${f} does not hold a GLB`) }
  else console.log(`ok   assets/${f} (${glb.length} byte GLB)`);
}
if (failures) { console.error(failures + ' failure(s)'); process.exit(1) }
