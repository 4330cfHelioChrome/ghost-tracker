// Ghost Tracker - sound. Everything is synthesised with the Web Audio API: no audio files to load.
//   ambience  rain on the cafe window and cafe murmur in the room; street, traffic and sirens through a CCTV microphone
//   music     a small step sequencer that follows the hunt: menu > hunt > fix > chase
//   effects   laptop, radio voices, desk props, tools, arrest
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rnd = (a, b) => a + Math.random() * (b - a);
const hz = m => 440 * Math.pow(2, (m - 69) / 12);

/* ---------- score: which notes fall on a step (16 steps per bar). Pure data, so the CI check can read it ---------- */
export const BPM = { menu: 66, hunt: 80, fix: 100, chase: 132 };
const CHORDS = [[50, 57, 62, 65], [46, 53, 58, 65], [43, 55, 58, 62], [45, 52, 57, 61]];   // Dm, Bb, Gm, A: two bars each
const SCALE = [74, 77, 79, 81, 84, 86];
const hash = n => { n = Math.imul(n ^ n >>> 15, 0x2c1b3c6d); n = Math.imul(n ^ n >>> 12, 0x297a2d39); return ((n ^ n >>> 15) >>> 0) / 4294967296 };
export function notesFor(state, step) {
  const bar = Math.floor(step / 16), s = step % 16, C = CHORDS[(bar >> 1) % 4], root = C[0] - 12, out = [], add = (inst, note, vol, len = 1) => out.push({ inst, note, vol, len });
  if (step % 32 === 0) for (const n of C) add('pad', n, state === 'chase' ? .5 : 1, 32);
  if (state === 'menu') { if (s % 4 === 0 && hash(step + 9) < .3) add('bell', SCALE[Math.floor(hash(step) * 6)], .5, 4) }
  if (state === 'hunt') {
    if (s === 0) add('bass', root, .8, 5); if (s === 6) add('bass', root, .45, 2); if (s === 10) add('bass', root + 7, .5, 3);
    if (s % 4 === 2) add('hat', 0, .3); if (s === 0 && bar % 2 === 0) add('kick', 0, .4);
    if (s % 2 === 0 && hash(step * 3) < .2) add('bell', C[1 + Math.floor(hash(step) * 3)] + 12, .4, 3);
  }
  if (state === 'fix') {
    if (s % 2 === 0) add('bass', root + (s === 14 ? 12 : 0), s % 4 ? .45 : .7, 1.6); if (s === 0 || s === 8 || s === 11) add('kick', 0, .7);
    if (s % 2 === 0) add('hat', 0, s % 4 === 2 ? .55 : .3); if (s === 4 || s === 12) add('snap', 0, .35);
    if ([0, 3, 6, 10].includes(s)) add('bell', C[1 + (step % 3)] + 12, .35, 2);
  }
  if (state === 'chase') {
    add('bass', root + (s % 8 === 6 ? 12 : s % 8 === 3 ? 7 : 0), s % 4 ? .55 : .85, .9); if (s % 4 === 0) add('kick', 0, .95);
    add('hat', 0, s % 4 === 2 ? .7 : .28); if (s === 4 || s === 12) add('snap', 0, .8);
    if ([0, 3, 6, 8, 11, 14].includes(s)) add('stab', C[1 + (s % 3)] + 12, .45, 1);
  }
  return out;
}

/* ---------- the mixer and every instrument, on any AudioContext (an offline one in tests) ---------- */
export function createSynth(ctx) {
  const out = ctx.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 5; out.attack.value = .004; out.release.value = .2; out.connect(ctx.destination);
  const bus = (to, v = 1) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g };
  const master = bus(out, .8), music = bus(master, .5), fx = bus(master, .8), duck = bus(music, 1), amb = bus(fx, 1);
  const noise = (() => { const L = ctx.sampleRate * 4, b = ctx.createBuffer(1, L, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < L; i++) d[i] = Math.random() * 2 - 1; return b })();
  // echo for the music, a short room for everything
  const echo = ctx.createDelay(1), fb = bus(echo, .38), echoIn = bus(echo, .3); echo.delayTime.value = .34; echo.connect(fb); echo.connect(duck);
  const verb = ctx.createConvolver(); { const L = ctx.sampleRate * 1.8, b = ctx.createBuffer(2, L, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < L; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / L, 3.2) } verb.buffer = b } verb.connect(bus(fx, .22));
  const filt = (type, f, q = .7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n };
  const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[0] };
  const env = (t, a, peak, d, to) => { const g = ctx.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); g.connect(to); return g };
  let gain = 1;   // loudness trim of the effect being built, see TRIM
  function tone(t, f, d, { type = 'sine', vol = .2, to = fx, a = .004, slide = 0, lp = 0, det = 0, wet = 0 } = {}) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + a + d); o.detune.value = det;
    const g = env(t, a, vol * gain, d, to); if (wet) g.connect(verb); if (lp) chain(o, filt('lowpass', lp), g); else o.connect(g); o.start(t); o.stop(t + a + d + .02); return o;
  }
  function hiss(t, d, { type = 'bandpass', f = 2000, q = 1, vol = .2, to = fx, a = .003, slide = 0, wet = 0 } = {}) {
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; const n = filt(type, f, q);
    n.frequency.setValueAtTime(f, t); if (slide) n.frequency.exponentialRampToValueAtTime(slide, t + a + d);
    const g = env(t, a, vol * gain, d, to); if (wet) g.connect(verb); chain(s, n, g); s.start(t, rnd(0, 3)); s.stop(t + a + d + .02);
  }
  const INST = {
    pad(t, m, v, d) { const g = ctx.createGain(), f = filt('lowpass', 420, .4); f.frequency.setValueAtTime(320, t); f.frequency.linearRampToValueAtTime(760, t + d * .5); f.frequency.linearRampToValueAtTime(320, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.045 * v, t + Math.min(1.6, d * .3)); g.gain.setValueAtTime(.045 * v, t + d * .8); g.gain.linearRampToValueAtTime(0, t + d + .5); f.connect(g); g.connect(duck); for (const c of [-7, 7]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = c; o.connect(f); o.start(t); o.stop(t + d + .55) } },
    bass(t, m, v, d) { tone(t, hz(m), d + .05, { type: 'sawtooth', vol: .2 * v, lp: 340, to: duck, a: .008 }); tone(t, hz(m), d + .05, { vol: .22 * v, to: duck, a: .008 }) },
    bell(t, m, v, d) { tone(t, hz(m), d + .5, { type: 'triangle', vol: .11 * v, to: duck }); tone(t, hz(m), d + .4, { type: 'triangle', vol: .1 * v, to: echoIn }) },
    stab(t, m, v, d) { tone(t, hz(m), d + .06, { type: 'square', vol: .09 * v, lp: 1700, to: duck }); tone(t, hz(m), d, { type: 'square', vol: .05 * v, lp: 1400, to: echoIn }) },
    kick(t, m, v) { tone(t, 125, .2, { slide: 42, vol: .5 * v, to: duck, a: .002 }) },
    hat(t, m, v) { hiss(t, .035, { type: 'highpass', f: 7500, vol: .09 * v, to: duck }) },
    snap(t, m, v) { hiss(t, .13, { f: 1700, q: .7, vol: .28 * v, to: duck }) }
  };
  const play = (state, step, t) => { const sd = 60 / BPM[state] / 4; for (const n of notesFor(state, step)) INST[n.inst](t, n.note, n.vol, n.len * sd); return sd };

  /* one-shot effects */
  const seq = (t, fs, step, d, o) => fs.forEach((f, i) => f && tone(t + i * step, f, d, o));
  const VOICES = { HQ: 175, CITIZEN: 215, INTERCEPT: 120, P1: 112, P2: 140, P3: 98, 'P-UNIT': 125 };
  const FORM = [[700, 1200], [400, 1900], [330, 2300], [520, 950], [360, 800], [600, 1600]];
  let speaking = null;
  const SFX = {
    ui(t) { hiss(t, .012, { f: 3200, q: 2, vol: .3 }); tone(t, 1900, .012, { vol: .04 }) },
    hover(t) { tone(t, 2400, .012, { vol: .025 }) },
    app(t) { hiss(t, .014, { f: 2600, q: 2, vol: .32 }); tone(t + .012, 620, .05, { type: 'triangle', vol: .1 }) },
    ok(t) { seq(t, [740, 1108], .06, .08, { type: 'triangle', vol: .13 }) },
    deny(t) { seq(t, [208, 196], .09, .09, { type: 'square', vol: .06, lp: 1100 }) },
    hack(t) { for (let i = 0; i < 22; i++) tone(t + i * .078, [980, 1180, 1650, 1850, 2100, 1270][Math.floor(Math.random() * 6)], .05, { type: 'square', vol: .022, lp: 3200 }); hiss(t + .2, 1.4, { f: 1500, q: 3, vol: .045, slide: 3000, a: .2 }) },
    feed(t) { hiss(t, .16, { f: 5000, q: .5, vol: .12, slide: 900 }); seq(t + .06, [880, 1320], .07, .1, { type: 'triangle', vol: .13 }) },
    feedEnd(t) { seq(t, [520, 390], .08, .09, { type: 'triangle', vol: .08 }); hiss(t, .1, { f: 2500, vol: .05 }) },
    tag(t) { seq(t, [1175, 1568, 2349], .065, .16, { type: 'triangle', vol: .17, wet: 1 }); tone(t, 98, .3, { slide: 55, vol: .3 }) },
    wrong(t) { seq(t, [233, 185], .13, .2, { type: 'sawtooth', vol: .1, lp: 900 }); hiss(t, .1, { f: 500, vol: .1 }) },
    chase(t) { tone(t, 73, .9, { slide: 45, vol: .5 }); for (let i = 0; i < 2; i++) { tone(t + i * .5, 640, .25, { type: 'sawtooth', slide: 1250, vol: .07, lp: 2200, a: .02, wet: 1 }); tone(t + i * .5 + .25, 1250, .25, { type: 'sawtooth', slide: 640, vol: .07, lp: 2200, a: .02, wet: 1 }) } },
    lost(t) { tone(t, 420, .6, { slide: 150, type: 'triangle', vol: .16, wet: 1 }) },
    traced(t) { for (let i = 0; i < 9; i++) hiss(t + i * .06 + rnd(0, .03), .04, { f: rnd(300, 5000), q: 2, vol: .3 }); for (let i = 0; i < 4; i++) tone(t + .15 + i * .28, i % 2 ? 466 : 622, .22, { type: 'square', vol: .09, lp: 1800 }); tone(t, 180, 1.3, { type: 'sawtooth', slide: 35, vol: .2, lp: 700 }) },
    warn(t) { seq(t, [622, 0, 622, 0, 622], .09, .07, { type: 'square', vol: .06, lp: 2400 }) },
    beat(t, v) { tone(t, 62, .13, { slide: 40, vol: .5 * v }); tone(t + .17, 55, .16, { slide: 36, vol: .36 * v }) },
    tap(t) { [[697, 1209], [770, 1336], [852, 1477], [697, 1477], [941, 1336]].forEach((p, i) => p.forEach(f => tone(t + i * .09, f, .055, { vol: .055 }))) },
    key(t, on) { hiss(t, .02, { f: 1800, q: 1, vol: .4 }); tone(t + .03, on ? 1050 : 700, .06, { type: 'triangle', vol: .11 }); hiss(t + .05, on ? .16 : .07, { f: 2200, q: .8, vol: .1 }) },
    sip(t) { hiss(t + .45, .34, { f: 900, q: 3, vol: .16, slide: 2600, a: .16 }); hiss(t + .86, .12, { f: 1500, q: 4, vol: .07, a: .05 }); tone(t + 1.0, 190, .1, { slide: 120, vol: .1 }); SFX.cup(t + 1.55) },
    cup(t) { tone(t, 2350, .09, { vol: .06, wet: 1 }); tone(t, 3720, .06, { vol: .035, wet: 1 }); tone(t, 170, .06, { slide: 90, vol: .22 }) },
    paper(t) { for (let i = 0; i < 5; i++) hiss(t + i * .05 + rnd(0, .02), .07, { type: 'highpass', f: rnd(2200, 4200), vol: .1, a: .02 }) },
    lean(t) { hiss(t, .24, { f: 260, q: .6, vol: .13, slide: 620, a: .12 }) },
    lights(t) { for (const o of [0, .09]) { tone(t + o, 210, .05, { slide: 90, vol: .28 }); hiss(t + o, .03, { f: 2400, vol: .18 }) } tone(t + .14, 1000, .3, { vol: .05 }) },
    shutter(t) { for (let i = 0; i < 16; i++) hiss(t + i * .05, .04, { f: 1100 + (i % 3) * 420, q: 4, vol: .17, wet: i % 4 === 0 }); tone(t + .85, 90, .22, { slide: 48, vol: .45 }) },
    drone(t) { for (const d of [0, 9, -13]) { const o = tone(t, 178, 1.9, { type: 'sawtooth', slide: 232, vol: .05, lp: 1300, det: d * 4, a: .35 }); o.frequency.setValueAtTime(178, t) } hiss(t, 1.8, { f: 900, q: .8, vol: .05, a: .4 }) },
    spike(t) { for (let i = 0; i < 9; i++) tone(t + i * .035, rnd(2600, 4600), .05, { type: 'triangle', vol: .05, wet: 1 }); hiss(t + .3, .1, { f: 1200, vol: .15 }) },
    burst(t) { hiss(t, .5, { f: 1400, q: .5, vol: .4, slide: 300 }); tone(t, 140, .25, { slide: 45, vol: .5 }) },
    scan(t) { tone(t, 420, 1.1, { slide: 2600, vol: .09, a: .3, wet: 1 }); tone(t + 1.15, 2093, .5, { vol: .1, wet: 1 }) },
    lockall(t) { for (let i = 0; i < 5; i++) { tone(t + i * .085, 1800, .035, { type: 'square', vol: .035, lp: 4000 }); hiss(t + i * .085 + .02, .02, { f: 2900, vol: .13 }) } },
    cuffs(t) { for (const o of [0, .34]) for (let i = 0; i < 6; i++) { hiss(t + o + i * .026, .016, { f: 4200, q: 4, vol: .32, wet: 1 }); tone(t + o + i * .026, 3100 + i * 60, .018, { type: 'triangle', vol: .06 }) } },
    step(t) { seq(t, [880, 1320], .08, .14, { type: 'triangle', vol: .12, wet: 1 }) },
    win(t) { [[62, 0], [66, .14], [69, .28], [74, .42], [78, .7], [81, .7], [74, .7]].forEach(([m, o]) => { tone(t + o, hz(m), o < .7 ? .4 : 1.9, { type: 'triangle', vol: .15, wet: 1, to: music }); tone(t + o, hz(m - 12), o < .7 ? .3 : 1.6, { type: 'sawtooth', vol: .05, lp: 900, to: music }) }); tone(t + .7, 73, 1.2, { slide: 60, vol: .3 }) },
    lose(t) { [62, 58, 55, 50].forEach((m, i) => tone(t + i * .3, hz(m), i === 3 ? 1.6 : .5, { type: 'triangle', vol: .17, wet: 1, to: music })) },
    stamp(t) { tone(t, 150, .16, { slide: 48, vol: .6 }); hiss(t, .05, { f: 1300, vol: .3, wet: 1 }) },
    thunder(t) { hiss(t, 5, { type: 'lowpass', f: 170, vol: .32, a: .5, slide: 55, to: amb }); hiss(t + 1.1, 3, { type: 'lowpass', f: 110, vol: .22, a: .3, to: amb }) },
    clink(t) { tone(t, rnd(2500, 3900), .1, { vol: .014, wet: 1, to: amb }) },
    // walkie-talkie speech: a buzzing throat through two moving vowel filters. The words are in the subtitles
    voice(t, who, msg) {
      if (speaking) { const s = speaking; s.g.gain.cancelScheduledValues(t); s.g.gain.setTargetAtTime(0, t, .015); s.src.forEach(o => { try { o.stop(t + .1) } catch (e) {} }) }
      const g = ctx.createGain(), hp = filt('highpass', 420), lp = filt('lowpass', 2700), src = []; chain(hp, lp, g); g.connect(fx); g.gain.setValueAtTime(1.8, t);
      hiss(t, .06, { f: 2400, q: .6, vol: .2, to: hp }); const f0 = VOICES[who];
      if (!f0) { for (let i = 0; i < 7; i++) tone(t + .07 + i * .055, [1300, 1700, 2100][Math.floor(Math.random() * 3)], .04, { type: 'square', vol: .05, to: hp }); speaking = { g, src }; return .5 }   // machines send data, not speech
      const n = clamp(Math.round(msg.split(' ').length * .8), 4, 11), T = .145, d = n * T, o = ctx.createOscillator(), v = ctx.createGain(); o.type = 'sawtooth'; v.gain.setValueAtTime(0, t); src.push(o);
      const F = [filt('bandpass', 600, 5), filt('bandpass', 1500, 7)]; o.connect(v); F.forEach((q, i) => { v.connect(q); const a = ctx.createGain(); a.gain.value = i ? .55 : .8; q.connect(a); a.connect(hp) });
      for (let i = 0; i < n; i++) { const s = t + .08 + i * T, V = FORM[Math.floor(Math.random() * 6)], gap = i % 4 === 3; o.frequency.setTargetAtTime(f0 * rnd(.9, 1.16) * (1 - i / n * .14), s, .03); F.forEach((q, k) => q.frequency.setTargetAtTime(V[k], s, .025)); v.gain.setTargetAtTime(gap ? .1 : .5, s, .015); v.gain.setTargetAtTime(.02, s + T * (gap ? .4 : .72), .018); if (Math.random() < .35) hiss(s, .035, { type: 'highpass', f: 2400, vol: .1, to: hp }) }
      const bed = ctx.createBufferSource(), bg = ctx.createGain(); bed.buffer = noise; bed.loop = true; bg.gain.value = .022; bed.connect(bg); bg.connect(hp); src.push(bed); bed.start(t); bed.stop(t + d + .16);
      o.start(t); o.stop(t + d + .12); hiss(t + d + .12, .05, { f: 2000, q: .7, vol: .16, to: hp }); tone(t + d + .13, 1450, .05, { vol: .06, to: hp });
      duck.gain.cancelScheduledValues(t); duck.gain.setTargetAtTime(.55, t, .06); duck.gain.setTargetAtTime(1, t + d + .2, .3); speaking = { g, src }; return d + .2;
    }
  };

  // measured so that clicks, tools and alerts sit clearly above the music and the rain
  const TRIM = { ui: 3, hover: 2.5, app: 3, ok: 2.2, deny: 2.6, hack: 3.2, feed: 1.8, feedEnd: 2, tag: 1.7, wrong: 2.2, lost: 1.8, traced: 1.8, warn: 2.4, tap: 2.2, key: 2.4, cup: 1.3, sip: 1.2, paper: 2, lean: 2, lights: 1.4, drone: 2, spike: 3, burst: 1.7, scan: 1.7, lockall: 2.2, cuffs: 2.8, step: 1.9, lose: 1.7, stamp: 1.5, thunder: 2.6, clink: 3, voice: 1.4 };
  for (const k of Object.keys(SFX)) { const f = SFX[k]; SFX[k] = (...a) => { const g = gain; gain = TRIM[k] || 1; try { return f(...a) } finally { gain = g } } }

  /* looping beds, faded by update() */
  const loop = (...nodes) => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = noise; s.loop = true; g.gain.value = 0; chain(s, ...nodes, g); s.start(0, rnd(0, 3)); return g };
  const mic = filt('highpass', 260), micL = filt('lowpass', 4200); mic.connect(micL); micL.connect(amb);
  const pan = () => ctx.createStereoPanner();
  const L = { rain: loop(filt('lowpass', 900, .3)), drops: loop(filt('bandpass', 3400, .6)), room: loop(filt('lowpass', 130, .5)), murmur: loop(filt('bandpass', 480, 1.4)), street: loop(filt('highpass', 900, .3)), traffic: loop(filt('lowpass', 420, .6)), hum: ctx.createGain(), siren: ctx.createGain(), tension: ctx.createGain() };
  for (const k of ['rain', 'drops', 'room', 'murmur']) L[k].connect(amb); L.street.connect(mic);
  const P = { traffic: pan(), siren: pan() }; L.traffic.connect(P.traffic); P.traffic.connect(amb); P.siren.connect(amb);
  L.hum.gain.value = L.siren.gain.value = L.tension.gain.value = 0; L.hum.connect(amb); L.tension.connect(duck);
  const osc = (type, f, to, v = 1) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.value = v; o.connect(g); g.connect(to); o.start(); return o };
  osc('sine', 60, L.hum, .5); osc('sine', 120, L.hum, .25); osc('triangle', 1180, L.hum, .012);
  osc('sawtooth', hz(62), L.tension, .3); osc('sawtooth', hz(63), L.tension, .3);
  const wailF = filt('lowpass', 1500, .8), wail = osc('sawtooth', 900, wailF, .5), lfo = osc('triangle', .42, wail.frequency, 330); wailF.connect(L.siren); L.siren.connect(P.siren);
  const set = (p, v, tc = .25) => p.setTargetAtTime(v, ctx.currentTime, tc);
  return { ctx, out, master, music, fx, SFX, play, L, P, set, wailF, lfo };
}

/* ---------- live side: volumes, what to play now ---------- */
export function createAudio() {
  let S = null, step = 0, next = 0, state = 'menu', want = 'menu', upd = 0, beat = 0, thunder = 25, clink = 4, seen = new Set(), lastHover = '';
  const vol = { master: .8, music: .5, effects: .8, muted: false }; try { Object.assign(vol, JSON.parse(localStorage.getItem('gt3d-sound') || '{}')) } catch (e) {}
  const apply = () => { if (S) { S.set(S.master.gain, vol.muted ? 0 : vol.master, .03); S.set(S.music.gain, vol.music, .05); S.set(S.fx.gain, vol.effects, .05) } };
  // browsers only allow sound after a click or key press
  function unlock() { try { if (!S) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; S = createSynth(new C()); next = S.ctx.currentTime + .1; apply() } if (S.ctx.state === 'suspended' && !document.hidden) S.ctx.resume() } catch (e) { S = null } }
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, unlock, true);
  document.addEventListener('visibilitychange', () => { if (S) document.hidden ? S.ctx.suspend() : S.ctx.resume() });
  const A = {
    vol, get synth() { return S }, get state() { return state },
    play(name, ...a) { if (!S || S.ctx.state !== 'running' || vol.muted) return; try { S.SFX[name](S.ctx.currentTime + .005, ...a) } catch (e) { console.warn('sound', name, e.message) } },
    setVol(k, v) { vol[k] = v; apply(); try { localStorage.setItem('gt3d-sound', JSON.stringify(vol)) } catch (e) {} },
    // called every frame. W: { G, mode, app, feed (camera node on the main screen), basis, cars, shot, over }
    update(dt, W) {
      if (!S || S.ctx.state !== 'running') return; const G = W.G, t = S.ctx.currentTime, on = G && G.running, quiet = G && G.paused;
      want = !G || W.over ? 'menu' : W.shot ? '' : G.chase ? 'chase' : G.lastKnown && G.now - G.lastKnown.t < 14 ? 'fix' : 'hunt';
      if (next < t - .3) next = t + .05;   // back from a frozen tab
      while (next < t + .25) {
        if (want !== state && (step % 4 === 0 || !state)) { state = want; step = 0 }   // change on a beat
        if (!state || quiet) { next += .1; continue } next += S.play(state, step++, next);
      }
      if ((upd -= dt) > 0) return; upd = .1; const { L, P, set } = S, k = quiet ? .25 : 1;
      const cam = on && W.mode === 'laptop' && W.app === 'cctv' && W.feed, street = cam || W.shot, desk = W.mode === 'laptop' ? .45 : 1;
      set(L.rain.gain, .2 * desk * k); set(L.drops.gain, .018 * desk * k); set(L.room.gain, .3 * k); set(L.murmur.gain, (.035 + .02 * Math.sin(t * .7) + .015 * Math.sin(t * 1.9)) * desk * k, .6); set(L.hum.gain, (W.mode === 'laptop' ? .035 : .012) * k);
      set(L.street.gain, street ? .1 * k : 0, .08);
      // traffic you hear is the traffic near this camera
      let tr = 0, px = 0; if (cam) for (const c of W.cars) { const dx = c.x - W.feed.camPos[0], dz = c.z - W.feed.camPos[1], q = 1 / (1 + (dx * dx + dz * dz) / 320); if (q > .02) { tr += q; px += q * (dx * W.basis.r[0] + dz * W.basis.r[1]) / 14 } }
      set(L.traffic.gain, street ? Math.min(.5, .04 + tr * .07) * k : 0, .15); set(P.traffic.pan, tr ? clamp(px / tr, -.8, .8) : 0, .15);
      // sirens: patrols near the open camera, or far away behind the cafe window during a pursuit
      let sv = 0, sp = 0; const hot = on && (G.chase || (G.lastKnown && G.now - G.lastKnown.t < 20));
      if (hot && cam) { let b = 0; for (const p of G.police) { const dx = p.mv.x - W.feed.camPos[0], dz = p.mv.y - W.feed.camPos[1], q = 1 / (1 + (dx * dx + dz * dz) / 2600); if (q > b) { b = q; sp = clamp((dx * W.basis.r[0] + dz * W.basis.r[1]) / 45, -.9, .9) } } sv = b < .04 ? 0 : .22 * b; if (G.chase) sv = Math.max(sv, .04) } else if (W.shot) sv = .08; else if (on && G.chase) sv = .045;
      set(L.siren.gain, sv * k, .2); set(P.siren.pan, sp, .2); set(S.wailF.frequency, (cam && sv > .045) || W.shot ? 1700 : 650);
      const tn = on ? clamp((G.trace - 60) / 40, 0, 1) : 0; set(L.tension.gain, tn * .035 * k, .4);
      if (tn > .35 && !quiet && t > beat) { beat = t + 1.15 - tn * .5; A.play('beat', tn) }
      // feeds that just connected or ran out
      if (on) { const now = new Set(); for (const f of G.feeds) if (f.ready <= G.now) { now.add(f); if (!seen.has(f)) A.play('feed') } for (const f of seen) if (!now.has(f) && !G.feeds.includes(f) && G.now >= f.until - .3) A.play('feedEnd'); seen = now } else seen = new Set();
      if ((thunder -= .1) < 0) { thunder = rnd(45, 95); A.play('thunder') } if ((clink -= .1) < 0) { clink = rnd(5, 16); if (W.mode !== 'laptop') A.play('clink') }
    },
    hover(id) { if (id && id !== lastHover) A.play('hover'); lastHover = id }
  };
  return A;
}
