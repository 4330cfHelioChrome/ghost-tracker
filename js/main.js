// Ghost Tracker - 3D safehouse: loads the Blender bundle, wires the laptop, coffee, radio and case file.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { VILLAINS, DIFFS, GRADES, createGame, nodes, nearestNode, camBasis } from './sim.js';
import { createCity } from './city3d.js';
import { createLaptop, resetStatic, SW, SH, APPS } from './laptop.js';
import { createCaseFile, createRadioLCD } from './props.js';
import { playReplay, gradeBar } from './debrief.js';
import { TRAINING, createTraining } from './tutorial.js';
import { createAudio } from './audio.js';

const $ = id => document.getElementById(id);
const audio = createAudio();
let G = null, city = null, selV = 0, selD = 1, mode = 'room', radioMsg = { who: '', msg: '' };

/* ---------- renderer / scene ---------- */
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(1.5, devicePixelRatio)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .95; renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.prepend(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#04070c'); scene.fog = new THREE.Fog('#04070c', 9, 26);
const camera = new THREE.PerspectiveCamera(52, 1, .02, 60);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), .5, .45, .9); composer.addPass(bloom);
composer.addPass(new OutputPass());

scene.add(new THREE.HemisphereLight(0x3a4a70, 0x0a0806, .55));
const spot = new THREE.SpotLight(0xffb070, 3.2, 4, .95, .7, 1.6); spot.position.set(0, 1.66, -.25); spot.target.position.set(0, .75, -.12);
spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -.0015; scene.add(spot, spot.target);
const lampLight = new THREE.PointLight(0xffa050, .9, 2.2, 1.6); lampLight.position.set(.58, 1.08, -.14); scene.add(lampLight);
const screenGlow = new THREE.PointLight(0x55e0ff, .9, 1.6, 1.5); screenGlow.position.set(0, .9, .05); scene.add(screenGlow);
const neonM = new THREE.PointLight(0xff2bd6, 2.5, 3.5, 1.5); neonM.position.set(-2.0, 1.6, -.5); scene.add(neonM);
const neonC = new THREE.PointLight(0x00f0ff, 1.6, 3, 1.5); neonC.position.set(-2.0, 1.95, -.5); scene.add(neonC);
const moon = new THREE.DirectionalLight(0x6080c0, .45); moon.position.set(2, 4, -8); scene.add(moon);
// reflection probe of the cafe: warm lamp overhead, cool window behind, so metal, ceramic and glass have something to mirror
{ const es = new THREE.Scene(); es.background = new THREE.Color(0x05070b);
  const card = (c, k, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m) };
  card(0xffb070, 5, 2, 1.2, .5, 4, .5); card(0x5a7cb8, 1.4, 5, 2.4, 0, 1.5, -5); card(0xffa860, 3, .8, 1.8, 4, 1.2, -1); card(0x3a2c50, 1, 3, 3, -5, 1, 0); card(0x2a1c14, 1, 12, 12, 0, -4, 0);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, .02).texture; scene.environmentIntensity = .55; pm.dispose() }
const radioLight = new THREE.PointLight(0xff3355, 0, .6, 2); scene.add(radioLight);

/* ---------- canvases → textures ---------- */
let hintsOn = true; try { hintsOn = localStorage.getItem('gt3d-hints') !== '0' } catch (e) {}
const laptop = createLaptop(onLaptopAction, { track: id => city && city.track(G.cam(id)), hints: () => hintsOn }), caseFile = createCaseFile(), lcd = createRadioLCD();
const tex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t };
const laptopTex = tex(laptop.canvas), fileTex = tex(caseFile.canvas), lcdTex = tex(lcd.canvas);

/* ---------- laptop screen: OS canvas + live CCTV renders composited in a shader ---------- */
const zoomRT = new THREE.WebGLRenderTarget(495, 279, { samples: 2 });   // sharp inset, rendered through its own narrow lens
const feedRT = [[1280, 720], [480, 270], [480, 270], [480, 270]].map(([w, h]) => new THREE.WebGLRenderTarget(w, h, { samples: 4 }));

/* ---------- quality: steps down by itself when the frame rate stays low; ?q=high|med|low forces one, ?perf shows a meter ---------- */
const QUALITY = [
  { name: 'HIGH', pr: 1.5, main: [1280, 720], msaa: 4, mainEvery: 1, uiEvery: 1 },
  { name: 'MED', pr: 1.0, main: [1024, 576], msaa: 2, mainEvery: 2, uiEvery: 2 },
  { name: 'LOW', pr: .75, main: [800, 450], msaa: 0, mainEvery: 2, uiEvery: 3 },
];
const qs = new URLSearchParams(location.search), forcedQ = { high: 0, med: 1, low: 2 }[qs.get('q')];
let qLevel = forcedQ ?? 0, Q = QUALITY[qLevel];
function applyQuality(level) {
  qLevel = level; Q = QUALITY[level];
  renderer.setPixelRatio(Math.min(Q.pr, devicePixelRatio)); resize();
  if (city) city.setDetail([1, .7, .4][level]);
  feedRT[0].setSize(Q.main[0], Q.main[1]); for (const rt of feedRT) if (rt.samples !== Q.msaa) { rt.samples = Q.msaa; rt.dispose() }
}
const perf = { on: qs.has('perf'), el: null, frames: 0, t0: performance.now(), slow: 0, fps: 0, ms: 0, calls: 0, tris: 0 };
if (perf.on) { perf.el = document.createElement('div'); perf.el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;font:12px monospace;color:#eceae4;background:rgba(9,9,9,.85);padding:6px 8px;border:1px solid rgba(236,234,228,.17);white-space:pre;pointer-events:none'; document.body.appendChild(perf.el); renderer.info.autoReset = false }
function perfTick() {
  perf.frames++; const now = performance.now(), span = now - perf.t0;
  if (span < 2000) return;
  perf.fps = perf.frames * 1000 / span; perf.ms = span / perf.frames; perf.frames = 0; perf.t0 = now;
  // only judge while the CCTV city is being drawn (laptop open) and the tab is visible
  if (forcedQ == null && mode === 'laptop' && !document.hidden) { perf.slow = perf.fps < 42 ? perf.slow + 1 : 0; if (perf.slow >= 2 && qLevel < QUALITY.length - 1) { applyQuality(qLevel + 1); perf.slow = 0 } }
  if (perf.el) perf.el.textContent = `${perf.fps.toFixed(0)} FPS  ${perf.ms.toFixed(1)} ms\nQUALITY ${Q.name}  x${renderer.getPixelRatio()}\ncalls ${perf.calls}  tris ${(perf.tris / 1000).toFixed(0)}k`;
}
const screenMat = new THREE.ShaderMaterial({
  toneMapped: false,
  uniforms: { ui: { value: laptopTex }, f0: { value: feedRT[0].texture }, f1: { value: feedRT[1].texture }, f2: { value: feedRT[2].texture }, f3: { value: feedRT[3].texture },
    r0: { value: new THREE.Vector4(-1, -1, -1, -1) }, r1: { value: new THREE.Vector4(-1, -1, -1, -1) }, r2: { value: new THREE.Vector4(-1, -1, -1, -1) }, r3: { value: new THREE.Vector4(-1, -1, -1, -1) }, time: { value: 0 }, glitch: { value: 0 }, fz: { value: zoomRT.texture }, rz: { value: new THREE.Vector4(-1, -1, -1, -1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D fz; uniform vec4 rz; uniform sampler2D ui, f0, f1, f2, f3; uniform vec4 r0, r1, r2, r3; uniform float time, glitch; varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 grade(sampler2D t, vec2 q){
      vec2 c = q - .5; vec2 d = .5 + c * (1. + .07 * dot(c, c));                       // slight lens barrel
      vec3 col = texture2D(t, vec2(d.x, 1. - d.y)).rgb;
      col = col * 2.1; col = col / (1. + col * .45);                                     // soft tonemap
      float l = dot(col, vec3(.3, .59, .11)); col = mix(col, vec3(l) * vec3(.86, 1.05, 1.), .22);
      col *= .94 + .06 * sin(d.y * 1400. + time * 3.);                                       // scanlines
      col += (rnd(d * vec2(1300., 730.) + fract(time)) - .5) * .018;                       // sensor noise
      col *= mix(.45, 1., smoothstep(.85, .25, length(c)));                                // vignette
      return max(col, 0.);
    }
    bool inside(vec4 r, out vec2 q){ q = (vUv - r.xy) / (r.zw - r.xy); return r.x >= 0. && q.x >= 0. && q.x <= 1. && q.y >= 0. && q.y <= 1.; }
    void main(){
      vec2 w = vUv; float row = floor(vUv.y * 46.), tick = floor(time * 14.);           // TRACE hit: rows of the picture tear sideways
      if (glitch > .001) w.x = clamp(w.x + (rnd(vec2(row, tick)) - .5) * .09 * glitch * step(.55, rnd(vec2(tick, row + 3.))), 0., 1.);
      vec4 u = texture2D(ui, w); vec3 col = u.rgb; vec2 q;
      if (glitch > .001) { col.r = texture2D(ui, w + vec2(.006 * glitch, 0.)).r; col.b = texture2D(ui, w - vec2(.006 * glitch, 0.)).b; }
      if (inside(rz, q)) col = mix(grade(fz, q), u.rgb, u.a);
      else if (inside(r0, q)) col = mix(grade(f0, q), u.rgb, u.a);
      else if (inside(r1, q)) col = mix(grade(f1, q), u.rgb, u.a);
      else if (inside(r2, q)) col = mix(grade(f2, q), u.rgb, u.a);
      else if (inside(r3, q)) col = mix(grade(f3, q), u.rgb, u.a);
      gl_FragColor = vec4(col + (rnd(vUv * 700. + fract(time)) - .5) * .08 * glitch, 1.);
    }`
});

/* ---------- load the Blender object bundle ---------- */
const O = {}; const interact = [];
const hoverMats = new Map();
// both bundles are GLBs wrapped as base64 JSON: room.json (safehouse) and street.json (street kit for the CCTV city)
const loadGLB = url => fetch(url).then(r => r.json()).then(j => new Promise((ok, fail) => {
  const bin = atob(j.glb), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  new GLTFLoader().parse(buf.buffer, '', ok, fail);
}));
Promise.all([loadGLB('assets/room.json'), loadGLB('assets/street.json')]).then(([room, street]) => onModel(room, street))
  .catch(err => { console.error(err); $('loading').textContent = 'FAILED TO LOAD 3D SCENE: ' + err.message });
function onModel(gltf, street) {
  const root = gltf.scene; scene.add(root);
  root.traverse(o => {
    O[o.name] = o;
    if (o.isMesh) {
      const city = /^(Bldg|Lit|Moon)/.test(o.name);
      o.castShadow = !city && !/Glass|Neon|Ceiling|Wall|Floor/.test(o.name); o.receiveShadow = !city;
      if (o.material.name === 'M_Glass') { o.material.transparent = true; o.material.depthWrite = false; o.castShadow = false }
    }
  });
  O.LaptopScreen.material = screenMat;
  city = createCity(street.scene); city.setDetail([1, .7, .4][qLevel]);
  O.CaseFilePaper.material = new THREE.MeshStandardMaterial({ map: fileTex, color: 0xa8a8a8, roughness: 1, emissive: 0xffffff, emissiveMap: fileTex, emissiveIntensity: .12 });
  O.RadioLCD.material = new THREE.MeshBasicMaterial({ map: lcdTex, toneMapped: false });
  O.RadioLED.material = O.RadioLED.material.clone();
  for (const [grp, act, label] of [['GRP_Laptop', 'laptop', 'LAPTOP  ·  jack in (Space)'], ['GRP_Mug', 'coffee', 'COFFEE  ·  sip for bandwidth (C)'], ['GRP_Radio', 'radio', 'WALKIE-TALKIE  ·  dispatch a patrol (R)'], ['GRP_CaseFile', 'file', 'CASE FILE  ·  read the dossier (F)']]) {
    const g = O[grp]; g.userData = { act, label, home: g.position.clone(), homeQ: g.quaternion.clone() }; interact.push(g);
    g.traverse(m => { if (m.isMesh && m !== O.LaptopScreen && m !== O.RadioLCD && m !== O.CaseFilePaper) { m.material = m.material.clone(); hoverMats.set(m, grp) } });
  }
  O.coffeeY = O.Coffee.position.y;
  scene.updateMatrixWorld(true);
  computeViews(); setView('room', true);
  $('loading').classList.add('hide');
  caseFile.draw(null); fileTex.needsUpdate = true;
}

/* ---------- camera views ---------- */
const views = {};
function planeView(mesh, w, h, margin) {
  const pos = mesh.geometry.attributes.position, uv = mesh.geometry.attributes.uv, wp = [], wuv = [];
  for (let i = 0; i < pos.count; i++) { wp.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)); wuv.push([uv.getX(i), uv.getY(i)]) }
  const center = wp.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / wp.length);
  const iTop = wuv.findIndex(u => u[1] < .5 && u[0] < .5), iBot = wuv.findIndex(u => u[1] > .5 && u[0] < .5);   // glTF v=0 is the top edge
  const up = wp[iTop].clone().sub(wp[iBot]).normalize();
  const n = new THREE.Vector3().subVectors(wp[1], wp[0]).cross(new THREE.Vector3().subVectors(wp[2], wp[0])).normalize();
  if (n.dot(new THREE.Vector3(0, 1.2, .8).sub(center)) < 0) n.negate();
  return { center, up, n, w, h, margin };
}
function computeViews() {
  views.room = { pos: new THREE.Vector3(0, 1.22, .8), look: new THREE.Vector3(0, .86, -.12), up: new THREE.Vector3(0, 1, 0) };
  views.laptop = planeView(O.LaptopScreen, .32, .2, 1.03);
  views.file = planeView(O.CaseFilePaper, .21, .294, 1.08);
}
const tw = { t: 1, fromP: new THREE.Vector3(), fromQ: new THREE.Quaternion(), toP: new THREE.Vector3(), toQ: new THREE.Quaternion() };
function targetFor(name) {
  const v = views[name], m = new THREE.Matrix4();
  if (name === 'room') { m.lookAt(v.pos, v.look, v.up); return { p: v.pos.clone(), q: new THREE.Quaternion().setFromRotationMatrix(m) } }
  const fov = THREE.MathUtils.degToRad(camera.fov) / 2, d = Math.max((v.h / 2) / Math.tan(fov), (v.w / 2) / (Math.tan(fov) * camera.aspect)) * v.margin;
  const p = v.center.clone().addScaledVector(v.n, d); m.lookAt(p, v.center, v.up);
  return { p, q: new THREE.Quaternion().setFromRotationMatrix(m) };
}
function setView(name, instant) {
  if (!instant && name !== mode) audio.play(name === 'file' || mode === 'file' ? 'paper' : 'lean');
  mode = name; $('tip').style.display = 'none'; hoverGrp = null; const T = targetFor(name);
  tw.fromP.copy(camera.position); tw.fromQ.copy(camera.quaternion); tw.toP.copy(T.p); tw.toQ.copy(T.q); tw.t = instant ? 1 : 0;
  if (instant) { camera.position.copy(T.p); camera.quaternion.copy(T.q) }
  $('back').classList.toggle('hide', name === 'room'); if (name === 'laptop') $('subs').classList.remove('on'); $('hud').classList.toggle('hide', name !== 'room'); 
  bloom.strength = name === 'laptop' ? .15 : .5;
}

/* ---------- animations ---------- */
const anims = [];
function animate(obj, dur, fn, done) { anims.push({ obj, t: 0, dur, fn, done }) }
function sipCoffee() {
  if (!G || !G.running) return;
  const mug = O.GRP_Mug; if (mug.userData.busy) return;
  if (!G.drinkCoffee()) return;
  audio.play('sip');
  mug.userData.busy = true; const home = mug.userData.home.clone(), homeQ = mug.userData.homeQ.clone();
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), down = new THREE.Vector3(0, -1, 0).applyQuaternion(camera.quaternion);
  const near = camera.position.clone().addScaledVector(fwd, .3).addScaledVector(down, .1);
  const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(.55, 0, 0)).premultiply(homeQ);
  animate(mug, 1.6, k => {
    const a = k < .4 ? k / .4 : k > .7 ? (1 - k) / .3 : 1, e = a * a * (3 - 2 * a);
    mug.position.lerpVectors(home, near, e); mug.quaternion.slerpQuaternions(homeQ, tilt, e);
    if (k > .5) { const lvl = G.coffee; O.Coffee.position.y = O.coffeeY - (3 - lvl) * .024; O.Coffee.visible = lvl > 0 }
  }, () => { mug.userData.busy = false });
  say('YOU', '*sip* ... okay. Focus.', 'g');
}
function setRadio(on) {
  if (!G || !G.running) return;
  G.radioArmed = on; const r = O.GRP_Radio, home = r.userData.home.clone(), homeQ = r.userData.homeQ.clone();
  const up = home.clone().add(new THREE.Vector3(0, .05, .06)), upQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.5, .35, 0)).premultiply(homeQ);
  const s0 = r.position.clone(), q0 = r.quaternion.clone();
  animate(r, .35, k => { const e = k * k * (3 - 2 * k); r.position.lerpVectors(s0, on ? up : home, e); r.quaternion.slerpQuaternions(q0, on ? upQ : homeQ, e) });
  audio.play('key', on);
  if (on) { laptop.setApp('map'); if (mode !== 'laptop') setTimeout(() => G && G.radioArmed && setView('laptop'), 380) }
}

/* ---------- sound settings: button, sliders, M key ---------- */
function drawSound() { const v = audio.vol; $('snd').classList.toggle('off', v.muted); $('snd').title = v.muted ? 'Sound is off (M)' : 'Sound (M to mute)'; for (const i of $('sndBox').querySelectorAll('input')) i.value = v[i.dataset.v] * 100; $('sndMute').textContent = v.muted ? 'TURN ON (M)' : 'MUTE (M)' }
const mute = () => { audio.setVol('muted', !audio.vol.muted); drawSound(); if (G && G.running) toast(audio.vol.muted ? 'SOUND OFF' : 'SOUND ON') };
$('snd').onclick = () => $('sndBox').classList.toggle('hide'); $('sndMute').onclick = mute;
for (const i of $('sndBox').querySelectorAll('input')) { i.oninput = () => { audio.setVol(i.dataset.v, i.value / 100); if (audio.vol.muted) audio.setVol('muted', false); drawSound() }; i.onchange = () => { if (i.dataset.v !== 'music') audio.play('ok'); i.blur() } }
addEventListener('pointerdown', ev => { if (!$('sndBox').contains(ev.target) && !$('snd').contains(ev.target)) $('sndBox').classList.add('hide') });
addEventListener('keydown', ev => { if (ev.key.toLowerCase() === 'm' && !ev.repeat && !ev.ctrlKey && !ev.metaKey) mute() });
document.addEventListener('click', ev => { if (ev.target.closest && ev.target.closest('.btn, .card, #back, #coachExit')) audio.play('app') });
drawSound();

/* ---------- HUD helpers ---------- */
let toastT = 0, subT = 0, ledT = 0, glitch = 0;
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1500) }
function say(who, msg, cls) {
  if (mode === 'laptop') return;   // the laptop shows its own radio notification
  const s = $('subs'); s.innerHTML = '<b class="' + (cls || '') + '">' + who + '</b> ' + msg; s.classList.add('on');
  clearTimeout(subT); subT = setTimeout(() => s.classList.remove('on'), 5200);
}
const fmtTime = (t, tenths) => String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0') + (tenths ? '.' + Math.floor(t * 10 % 10) : '');
const hooks = {
  toast,
  onRadio(who, msg, cls) { radioMsg = { who, msg }; ledT = performance.now() + 900; if (who === 'YOU') audio.play('key', false); else audio.play('voice', who, msg); if (/Spike strip hit/.test(msg)) audio.play('burst'); say(who, msg, cls) },
  onTag(ok) { audio.play(ok ? 'tag' : 'wrong') },
  onChase(on) { if (on) { audio.play('chase'); if (mode !== 'laptop') toast('PURSUIT · PATROL ON HIM') } else { audio.play('lost'); toast('PATROL LOST SIGHT') } },
  onTraced() { glitch = 1; audio.play('traced') },
  onTap() { audio.play('tap') },
  onWarn() { audio.play('warn') },
  onEnd(r) {
    G.radioArmed = false; const training = G.P.training;
    // no time limit: the score is how fast you made the arrest. Best = fastest catch per suspect and difficulty.
    let best = 0, isBest = false; if (training) { try { localStorage.setItem('gt3d-trained', '1') } catch (e) {} } else try { const k = 'gt3d-besttime-' + G.P.id + '-' + selD; best = +localStorage.getItem(k) || 0; if (r.win && (!best || r.time < best)) { best = r.time; isBest = true; localStorage.setItem(k, best) } } catch (e) {}
    if (r.win && !training) { try { const k = 'gt3d-bestgrade-' + G.P.id + '-' + selD, o = localStorage.getItem(k); if (!o || GRADES.indexOf(r.grade) < GRADES.indexOf(o)) localStorage.setItem(k, r.grade) } catch (e) {} }
    const g = G; if (r.win) {   // cut to the arrest before the debrief
      const v = g.v.mv; $('subs').classList.remove('on'); $('tip').style.display = 'none'; setView('laptop'); laptop.startShot((g.nodeAt = nearestNode(v.x, v.y)).id); audio.play('cuffs'); setTimeout(() => audio.play('win'), 900);
      clearTimeout(endT); endT = setTimeout(() => debrief(g, r, best, isBest), 5200); endNow = () => { clearTimeout(endT); debrief(g, r, best, isBest) };
    } else endT = setTimeout(() => debrief(g, r, best, isBest), 1200);
  }
};
let endT = 0, endNow = null;
const MEDALS = { 'GHOST SIGNAL': 'never traced', 'SHARP EYE': 'no wrong tags', AMBUSH: 'he ran into a waiting patrol', 'HOT PURSUIT': 'he broke away, you still got him' };
function debrief(g, r, best, isBest) {
  endNow = null; if (g !== G) return;
  laptop.endShot(); setView('room'); if (!r.win) audio.play('lose'); else if (!g.P.training) setTimeout(() => audio.play('stamp'), 350);
  const h = $('endTitle'), S = g.stats; const head = t => { h.textContent = h.dataset.t = t }; head(r.win ? 'IN CUSTODY' : 'ESCAPED');
  $('endSub').innerHTML = r.why + '<br><span class="big">' + fmtTime(r.time, true) + '</span>' + (isBest ? ' <b class="rec">NEW RECORD</b>' : best ? ' BEST ' + fmtTime(best, true) : '') + '<br><span class="dimt">' + [[S.hacks, 'HACK'], [S.tags, 'TAG'], [S.miss, 'WRONG'], [S.traces, 'TRACED'], [S.dispatch, 'ORDER'], [S.chases, 'CHASE']].map(([n, w]) => n + ' ' + w + (n === 1 || /WRONG|TRACED/.test(w) ? '' : 'S')).join(' · ') + '</span>';
  $('retryBtn').textContent = g.P.training ? 'REPEAT TRAINING' : 'RETRY'; $('menuBtn').textContent = g.P.training ? 'PICK A REAL CASE' : 'CHOOSE SUSPECT';
  if (g.P.training) {   // no grade here: say what changes in a real case
    head('TRAINING DONE'); $('gradeBar').innerHTML = '';
    $('endSub').innerHTML = r.why + '<br><span class="big">' + fmtTime(r.time, true) + '</span>';
    $('grade').innerHTML = '<div class="learn"><b>IN A REAL CASE</b>' + ['He picks his own route and runs from patrols.', 'He may break away in a pursuit. Tag him again.', 'Tips and phone taps tell you where to look.', 'OPS (5) holds the tool made for each suspect.', 'Your catch time is graded from S to D.'].map((t, i) => '<span style="animation-delay:' + (.3 + i * .15) + 's">' + t + '</span>').join('') + '</div>';
  } else $('grade').innerHTML = r.win ? '<div class="g ' + r.grade + '">' + r.grade + '</div><div class="md">' + Object.entries(MEDALS).map(([m, why], i) => '<span class="' + (r.medals.includes(m) ? '' : 'off') + '" style="animation-delay:' + (.7 + i * .16) + 's">' + (r.medals.includes(m) ? '■ ' : '□ ') + m + '<small>' + why + '</small></span>').join('') + '</div>' : '';
  if (!g.P.training) $('gradeBar').innerHTML = r.win ? gradeBar(r) : '';
  $('end').classList.remove('hide'); $('tip').style.display = 'none'; playReplay($('replay'), g);
}

/* ---------- laptop actions ---------- */
function onLaptopAction(a) {
  if (!G || !G.running) return;
  const ok = (r, snd = 'ok') => audio.play(r ? snd : 'deny');
  switch (a.type) {
    case 'app': audio.play('app'); break;
    case 'hint': toast(a.msg); break;
    case 'dash': audio.play('feed'); break;
    case 'dispatch': G.useTool('dispatch', a.node); setRadio(false); break;
    case 'cam': ok(G.useTool('cctv', a.node), 'hack'); break;
    case 'traffic': ok(G.useTool('traffic', a.node), 'lights'); break;
    case 'lock': ok(G.useTool('lock', a.node), 'shutter'); break;
    case 'counter': ok(G.useTool('counter', a.node), { net: 'drone', lock: 'lockall', spike: 'spike' }[G.P.counter.key] || 'scan'); break;
    case 'feedClick': {
      const hit = city && city.pick(G.cam(a.feed.node), a.fx, a.fy);
      if (!hit) { toast('NOBODY THERE'); audio.play('ui'); break }
      G.tag(a.feed, hit); laptop.flash(a.feed.node, hit.kind === 'v', G.now, a.fx, a.fy, hit.kind); break;
    }
  }
}

/* ---------- input ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let hoverGrp = null;
function pick(ev) {
  const r = renderer.domElement.getBoundingClientRect(); ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera);
}
function grpOf(o) { while (o && !(o.userData && o.userData.act)) o = o.parent; return o }
renderer.domElement.addEventListener('pointermove', ev => {
  if (!O.LaptopScreen) return; pick(ev);
  const tip = $('tip'); let cursor = 'default', label = '';
  if (mode === 'laptop') {
    const h = ray.intersectObject(O.LaptopScreen)[0];
    if (h) { laptop.pointer(h.uv.x * SW, h.uv.y * SH); cursor = 'crosshair' } else laptop.pointer(-1, -1);
    hoverGrp = null;
  } else if (mode === 'room') {
    const h = ray.intersectObjects(interact, true)[0]; hoverGrp = h ? grpOf(h.object) : null;
    if (hoverGrp) { cursor = 'pointer'; label = hoverGrp.userData.label }
    if (G && G.running) audio.hover(hoverGrp ? hoverGrp.name : '');
  } else hoverGrp = null;
  renderer.domElement.style.cursor = cursor;
  if (!$('briefing').classList.contains('hide') || !$('end').classList.contains('hide')) label = '';   // no room hints over overlays
  tip.textContent = label; tip.style.display = label ? 'block' : 'none'; tip.style.left = ev.clientX + 16 + 'px'; tip.style.top = ev.clientY + 12 + 'px';
});
renderer.domElement.addEventListener('click', ev => {
  if (!O.LaptopScreen || !G) return; if (endNow) { endNow(); return } if (!G.running) return; pick(ev);
  if (mode === 'laptop') { const h = ray.intersectObject(O.LaptopScreen)[0]; if (h) laptop.click(G, h.uv.x * SW, h.uv.y * SH); else setView('room'); return }
  if (mode === 'file') { setView('room'); return }
  const h = ray.intersectObjects(interact, true)[0], g = h && grpOf(h.object); if (!g) return;
  act(g.userData.act);
});
renderer.domElement.addEventListener('contextmenu', ev => { ev.preventDefault(); if (G && G.radioArmed) setRadio(false); else if (mode !== 'room') setView('room') });
function act(a) { if (!G) return; if (a === 'laptop') setView('laptop'); if (a === 'coffee') sipCoffee(); if (a === 'radio') setRadio(!G.radioArmed); if (a === 'file') setView(mode === 'file' ? 'room' : 'file') }
addEventListener('keydown', ev => {
  if (!G || !$('briefing').classList.contains('hide') || !$('end').classList.contains('hide')) return;
  if (endNow) { if (ev.key === ' ' || ev.key === 'Escape' || ev.key === 'Enter') { ev.preventDefault(); endNow() } return }
  if (!G.running) return;
  const k = ev.key.toLowerCase();
  if (k >= '1' && k <= '6') { laptop.setApp(APPS[+k - 1].key); if (mode !== 'laptop') setView('laptop') }
  else if (k === 'v') { laptop.dash(G); if (mode !== 'laptop') setView('laptop') }
  else if (k === 'r') act('radio'); else if (k === 'c') act('coffee'); else if (k === 'f') act('file');
  else if (k === ' ' || k === 'l') { ev.preventDefault(); setView(mode === 'laptop' ? 'room' : 'laptop') }
  else if (k === 'escape') { if (G.radioArmed) setRadio(false); else setView('room') }
  else if (k === 'h') { hintsOn = !hintsOn; try { localStorage.setItem('gt3d-hints', hintsOn ? '1' : '0') } catch (e) {} toast(hintsOn ? 'HINTS ON' : 'HINTS OFF') }
  else if (k === 'p') { G.paused = !G.paused; toast(G.paused ? 'PAUSED' : 'RESUMED') }
});
$('back').onclick = () => { if (endNow) endNow(); else setView('room') };

/* ---------- briefing ---------- */
function buildCards() {
  const box = $('cards'); box.innerHTML = '';
  VILLAINS.forEach((P, i) => {
    let best = 0, bg = ''; try { best = +localStorage.getItem('gt3d-besttime-' + P.id + '-' + selD) || 0; bg = localStorage.getItem('gt3d-bestgrade-' + P.id + '-' + selD) || '' } catch (e) {}
    const b = document.createElement('button'); b.className = 'card' + (i === selV ? ' sel' : '');
    b.innerHTML = '<span class="n">0' + (i + 1) + '</span><span class="c"><b class="nm">' + P.name + '</b><span class="m">' + P.tag + ' · ' + P.look + '</span>' + (i === selV ? '<span class="d">' + P.trait + '</span>' : '') + '</span><span class="r"><b>' + (best ? fmtTime(best, true) : fmtTime(P.par * [1, 1.15, 1.3][selD])) + '</b><span class="m">' + (best ? 'BEST' + (bg ? ' · ' + bg : '') : 'PAR') + '<span class="st">' + '■'.repeat(P.stars) + '□'.repeat(3 - P.stars) + '</span></span>';
    b.onclick = () => { selV = i; buildCards() }; box.appendChild(b);
  });
  // the training case: one click starts it, and it says so until it was finished once
  let done = false; try { done = localStorage.getItem('gt3d-trained') === '1' } catch (e) {}
  const t = $('trainBtn'); t.classList.toggle('first', !done); $('trainNote').textContent = done ? 'ten short lessons' : 'new here? start with this';
  t.onclick = () => { inTraining = true; start() };
}
document.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { selD = +b.dataset.d; document.querySelectorAll('[data-d]').forEach(x => x.classList.toggle('sel', x === b)); buildCards() });
let inTraining = false, coach = null;
function start() {
  if (!O.LaptopScreen) return;
  $('briefing').classList.add('hide'); $('end').classList.add('hide'); clearTimeout(endT); endNow = null; glitch = 0; $('replay').dataset.run = '';
  G = createGame(inTraining ? TRAINING : selV, inTraining ? 0 : selD, hooks); laptop.reset(); coach = inTraining ? createTraining(G, () => ({ mode, app: laptop.app, dash: laptop.dashOn })) : null; coachStep = -1;
  O.Coffee.position.y = O.coffeeY; O.Coffee.visible = true;
  for (const g of interact) { g.position.copy(g.userData.home); g.quaternion.copy(g.userData.homeQ) }
  caseFile.draw(G.P); fileTex.needsUpdate = true;
  $('case').textContent = G.P.name.toUpperCase();
  setView('room');
}
$('startBtn').onclick = () => { inTraining = false; start() }; $('retryBtn').onclick = start;
$('coachExit').onclick = () => $('menuBtn').onclick();
// lesson card: what to do now and why. The laptop strip repeats the short version
let coachStep = -1;
function drawCoach() {
  const on = coach && G && G.running && $('briefing').classList.contains('hide'); $('coach').classList.toggle('hide', !on); if (!on) return;
  if (coach.update()) { audio.play('step'); if (mode === 'file') setTimeout(() => { if (coach && mode === 'file' && coach.index === 1) toast('SPACE OPENS THE LAPTOP') }, 5000) }
  $('coach').classList.toggle('low', mode === 'laptop' && laptop.app === 'cctv'); $('coach').classList.toggle('side', mode === 'file' || (mode === 'laptop' && laptop.app !== 'cctv')); if (coach.index === coachStep || !coach.step) return;
  coachStep = coach.index; const s = coach.step;
  $('coachN').textContent = 'TRAINING ' + (coachStep + 1) + '/' + coach.total; $('coachT').textContent = s.title; $('coachDo').textContent = s.short || 'Let the patrols close in on him.'; $('coachWhy').textContent = s.why;
  $('coachBar').style.width = coachStep / coach.total * 100 + '%'; const c = $('coach'); c.classList.remove('new'); void c.offsetWidth; c.classList.add('new');
}
$('menuBtn').onclick = () => { $('end').classList.add('hide'); G = null; coach = null; setView('room', true); $('subs').classList.remove('on'); $('replay').dataset.run = ''; $('briefing').classList.remove('hide'); $('tip').style.display = 'none'; buildCards() };
buildCards();

/* ---------- room markers: what each object does, which key it is, how much is left ---------- */
const MARKS = [['GRP_Laptop', 'laptop', .3], ['GRP_Mug', 'coffee', .15], ['GRP_Radio', 'radio', .33], ['GRP_CaseFile', 'file', .06]].map(([o, act_, up]) => { const el = document.createElement('div'); el.className = 'mark hide'; el.onclick = () => act(act_); $('stage').appendChild(el); return { o, a: act_, up, el, txt: '' } });
const mv3 = new THREE.Vector3();
function drawMarks() {
  const on = G && G.running && mode === 'room' && tw.t >= 1 && $('briefing').classList.contains('hide');
  for (const m of MARKS) {
    m.el.classList.toggle('hide', !on || (m.a === 'coffee' && !!O.GRP_Mug.userData.busy)); if (!on) continue;
    const g = O[m.o], home = g.userData.home; mv3.copy(home); mv3.y += m.up; mv3.project(camera); m.el.style.left = Math.max(70, Math.min(stage.clientWidth - 74, (mv3.x + 1) / 2 * stage.clientWidth)) + 'px'; m.el.style.top = (1 - mv3.y) / 2 * stage.clientHeight + 'px';
    const live = G.feeds.length, txt = { laptop: '<b>SPACE</b>LAPTOP<small>' + (live ? live + ' live feed' + (live > 1 ? 's' : '') : 'cameras, map, tools') + '</small>', coffee: '<b>C</b>COFFEE<small>' + (G.coffee ? '+35 bandwidth · ' + G.coffee + ' left' : 'empty') + '</small>', radio: '<b>R</b>RADIO<small>send a patrol</small>', file: '<b>F</b>CASE FILE<small>who he is</small>' }[m.a];
    if (txt !== m.txt) { m.el.innerHTML = txt; m.txt = txt } m.el.classList.toggle('go', coach ? coach.step && { laptop: 'SPACE', coffee: 'C', radio: 'R', file: 'F' }[m.a] === coach.step.key : m.a === 'laptop' || (m.a === 'coffee' && G.energy < 25 && G.coffee > 0));
  }
}

/* ---------- loop ---------- */
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (O.LaptopScreen && mode !== 'room') setView(mode, true);
}
addEventListener('resize', resize); resize();
if (forcedQ != null) applyQuality(forcedQ);
// canvases do not trigger font downloads by themselves
if (document.fonts) Promise.all(['400 16px "JetBrains Mono"', '700 16px "JetBrains Mono"', '800 40px Syne', '700 40px Rajdhani'].map(f => document.fonts.load(f))).catch(() => {}).then(() => { resetStatic(); if (G) { caseFile.draw(G.P); fileTex.needsUpdate = true } });
const clock = new THREE.Clock(); let frame = 0, mx = 0, my = 0;
addEventListener('pointermove', e => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5 });
function loop() {
  const dt = Math.min(.05, clock.getDelta()), t = clock.elapsedTime; frame++;
  if (G) G.step(dt);
  if (tw.t < 1) { tw.t = Math.min(1, tw.t + dt / .55); const e = 1 - Math.pow(1 - tw.t, 3); camera.position.lerpVectors(tw.fromP, tw.toP, e); camera.quaternion.slerpQuaternions(tw.fromQ, tw.toQ, e) }
  else if (mode === 'room' && views.room) {   // idle breathing + mouse parallax
    const T = targetFor('room'); camera.position.copy(T.p).add(new THREE.Vector3(mx * .06, Math.sin(t * 1.1) * .004 - my * .03, 0));
    camera.quaternion.copy(T.q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-my * .08, -mx * .12, 0)));
  }
  for (let i = anims.length - 1; i >= 0; i--) { const a = anims[i]; a.t += dt; const k = Math.min(1, a.t / a.dur); a.fn(k); if (k >= 1) { anims.splice(i, 1); a.done && a.done() } }
  // hover glow on props
  for (const [m, grp] of hoverMats) { const on = hoverGrp && hoverGrp.name === grp; m.material.emissive && m.material.emissive.setHex(on ? 0x2c2b29 : 0x000000) }
  if (O.LaptopScreen && (mode === 'laptop' || frame % 3 === 0)) {
    if (frame % Q.uiEvery === 0) { laptop.draw(G); laptopTex.needsUpdate = true }
    const rects = G ? laptop.feedRects() : [];
    const shot = laptop.shot;
    if (shot && city) { const v = G.v.mv; city.update(G, t, [{ camPos: [v.x, v.y] }]); city.renderShot(renderer, feedRT[0], Math.min(1, shot.u / 5)) }
    else if (rects.length && city) city.update(G, t, rects.map(r => G.cam(r.node)));
    for (let i = 0; i < 4; i++) {
      const r = rects[i], u = screenMat.uniforms['r' + i].value;
      if (!r) { u.set(-1, -1, -1, -1); continue }
      u.set(r.rect[0] / SW, r.rect[1] / SH, (r.rect[0] + r.rect[2]) / SW, (r.rect[1] + r.rect[3]) / SH);
      if (!shot && (i === 0 ? frame % Q.mainEvery === 0 : frame % 3 === i - 1)) city.render(renderer, G.cam(r.node), feedRT[i]);
    }
    const z = laptop.zoom, uz = screenMat.uniforms.rz.value;
    if (z && !shot && city) { uz.set(z.rect[0] / SW, z.rect[1] / SH, (z.rect[0] + z.rect[2]) / SW, (z.rect[1] + z.rect[3]) / SH); if (frame % (Q.mainEvery + 1) === 0) city.render(renderer, G.cam(z.node), zoomRT, z) } else uz.set(-1, -1, -1, -1);
    glitch = Math.max(0, glitch - dt * 1.5); screenMat.uniforms.time.value = t; screenMat.uniforms.glitch.value = glitch;
  }
  if (O.RadioLCD && frame % 4 === 0) { lcd.draw(G && G.radioArmed, radioMsg.who, radioMsg.msg, t); lcdTex.needsUpdate = true }
  if (O.RadioLED) {
    const live = (G && G.radioArmed) || performance.now() < ledT, k = live ? (G && G.radioArmed ? 1 : .5 + .5 * Math.sin(t * 30)) : 0;
    O.RadioLED.material.emissiveIntensity = k * 12; radioLight.intensity = k * .5; O.RadioLED.getWorldPosition(radioLight.position);
  }
  // the room answers to the game: the laptop throws patrol colours on the desk during a pursuit
  if (G && G.chase && G.running) { screenGlow.color.setHex(Math.sin(t * 9) > 0 ? 0xffffff : 0x55534f); screenGlow.intensity = mode === 'laptop' ? .8 : 1.7 }
  else { screenGlow.color.setHex(0xe8e6e0); screenGlow.intensity = .7 + Math.sin(t * 13) * .05 }
  drawMarks(); drawCoach();
  { const f = G && laptop.app === 'cctv' && laptop.feedRects()[0], n = f && G.cam(f.node); audio.update(dt, { G, mode, app: laptop.app, feed: n && n.camPos ? n : null, basis: n && camBasis(n), cars: city ? city.actors.car : [], shot: !!laptop.shot, over: !$('end').classList.contains('hide') }) }
  if (G) $('clock').textContent = fmtTime(G.now);
  composer.render();
  if (perf.on) { perf.calls = renderer.info.render.calls; perf.tris = renderer.info.render.triangles; renderer.info.reset() }
  perfTick(); requestAnimationFrame(loop);
}
loop();
window.__gt = { get G() { return G }, get city() { return city }, renderer, get quality() { return Q.name }, applyQuality, nodes, start, setView, act, get mode() { return mode }, laptop, audio, O, camera, setV: i => { selV = i } };
