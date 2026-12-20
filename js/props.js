// Ghost Tracker - canvas textures for the physical props: case file paper and the walkie-talkie LCD.
import { UI } from './laptop.js';
const MONO = "'Share Tech Mono', monospace", SANS = "'Rajdhani', sans-serif";

/* ---------- case file (paper on the desk) ---------- */
export function createCaseFile() {
  const cv = document.createElement('canvas'); cv.width = 600; cv.height = 840; const g = cv.getContext('2d');
  function wrap(text, x, y, maxW, lh) { const ws = text.split(' '); let line = ''; for (const w of ws) { if (g.measureText(line + w).width > maxW) { g.fillText(line, x, y); y += lh; line = '' } line += w + ' ' } g.fillText(line, x, y); return y + lh }
  function portrait(P, x, y, w, h) {
    // low-poly mugshot, same flat style as the 3D props
    g.fillStyle = '#c9cfd4'; g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(0,0,0,.12)'; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(x, y + i * h / 6); g.lineTo(x + w, y + i * h / 6); g.stroke() }
    const cx = x + w / 2, top = y + h * .18, poly = (pts, col) => { g.fillStyle = col; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(cx + p[0] * w, y + p[1] * h) : g.moveTo(cx + p[0] * w, y + p[1] * h)); g.closePath(); g.fill() };
    poly([[-.42, 1], [-.36, .78], [-.12, .7], [.12, .7], [.36, .78], [.42, 1]], P.color);                 // jacket
    poly([[-.12, .7], [0, .86], [.12, .7]], 'rgba(0,0,0,.25)');                                          // collar shadow
    poly([[-.07, .6], [.07, .6], [.08, .72], [-.08, .72]], '#b08a6e');                                  // neck
    poly([[-.2, .3], [-.18, .5], [-.1, .62], [0, .66], [.1, .62], [.18, .5], [.2, .3], [.14, .2], [-.14, .2]], '#c49a7a'); // face
    poly([[.2, .3], [.18, .5], [.1, .62], [0, .66], [0, .2], [.14, .2]], 'rgba(0,0,0,.12)');           // face shade
    const hair = P.age > 50 ? '#9a9a9a' : P.id === 'jian' ? '#2b1a14' : '#1b1714';
    if (P.id === 'jian') poly([[-.24, .55], [-.24, .26], [-.12, .13], [.12, .13], [.24, .26], [.24, .55], [.19, .3], [-.19, .3]], hair);
    else poly([[-.21, .34], [-.2, .22], [-.1, .14], [.1, .14], [.2, .22], [.21, .34], [.15, .24], [-.15, .24]], hair);
    poly([[-.12, .4], [-.05, .4], [-.05, .43], [-.12, .43]], '#2a2220'); poly([[.05, .4], [.12, .4], [.12, .43], [.05, .43]], '#2a2220');
    poly([[-.06, .55], [.06, .55], [.05, .57], [-.05, .57]], '#7a4a3e');
    if (P.id === 'choi') poly([[-.3, .78], [-.22, .74], [-.16, 1], [-.26, 1]], '#5a3d22');               // bag strap
    g.fillStyle = '#20242a'; g.fillRect(x, y + h - 26, w, 26); g.fillStyle = '#e8ecef'; g.font = '700 15px ' + MONO; g.textAlign = 'center'; g.fillText('GU-' + (P.age * 137 % 9000 + 1000), cx, y + h - 8);
  }
  function draw(P) {
    g.fillStyle = '#efece3'; g.fillRect(0, 0, 600, 840);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(120,100,70,${Math.random() * .05})`; g.fillRect(Math.random() * 600, Math.random() * 840, 2, 2) }
    g.fillStyle = '#20242a'; g.fillRect(0, 0, 600, 70);
    g.fillStyle = '#e8ecef'; g.font = '700 30px ' + SANS; g.textAlign = 'left'; g.fillText('GHOST UNIT  //  CASE FILE', 28, 46);
    if (!P) { g.fillStyle = '#555'; g.font = '24px ' + MONO; g.fillText('NO ACTIVE CASE', 28, 140); return cv }
    portrait(P, 28, 96, 230, 290);
    g.fillStyle = '#20242a'; g.textAlign = 'left'; g.font = '700 16px ' + MONO; g.fillText('SUBJECT', 282, 116);
    g.font = '700 40px ' + SANS; g.fillText(P.name.toUpperCase(), 282, 156);
    g.font = '20px ' + MONO; g.fillText('AGE ' + P.age, 282, 190); g.fillText(P.tag, 282, 218);
    g.fillStyle = '#7a1020'; g.font = '700 16px ' + MONO; g.fillText('THREAT ' + '#'.repeat(P.stars) + '-'.repeat(3 - P.stars), 282, 248);
    g.save(); g.translate(420, 330); g.rotate(-.18); g.strokeStyle = 'rgba(200,20,40,.8)'; g.lineWidth = 5; g.strokeRect(-110, -36, 220, 64);
    g.fillStyle = 'rgba(200,20,40,.85)'; g.font = '700 46px ' + SANS; g.textAlign = 'center'; g.fillText('WANTED', 0, 12); g.restore();
    g.textAlign = 'left'; g.fillStyle = '#20242a';
    let y = 430; g.font = '700 16px ' + MONO; g.fillText('LAST SEEN WEARING', 28, y); g.font = '24px ' + SANS; y = wrap(P.look, 28, y + 30, 540, 28);
    g.fillStyle = P.color; g.fillRect(28, y - 12, 120, 16); g.strokeStyle = '#20242a'; g.lineWidth = 1; g.strokeRect(28, y - 12, 120, 16);
    g.fillStyle = '#20242a'; g.font = '700 16px ' + MONO; g.fillText('<- match this color on the feeds', 160, y + 1); y += 40;
    g.font = '700 16px ' + MONO; g.fillText('ESCAPE PATTERN', 28, y); g.font = '24px ' + SANS; y = wrap(P.trait, 28, y + 30, 540, 28) + 8;
    g.font = '700 16px ' + MONO; g.fillText('RECOMMENDED COUNTER', 28, y); g.fillStyle = '#0a5c66'; g.font = '700 26px ' + SANS; g.fillText(P.counter.name + '  (' + P.counter.desc + ')', 28, y + 32); y += 70;
    g.fillStyle = '#20242a'; g.font = '700 16px ' + MONO; g.fillText('OPERATOR NOTES', 28, y); g.font = '19px ' + MONO; g.fillStyle = '#3a3f46';
    ['- Map never shows him. Only cameras do.', '- Click him on a CCTV feed to tag.', '- Patrols chase your last fix.', '- Walkie-talkie: send a patrol ahead.', '- Coffee restores bandwidth (3 sips).'].forEach((t, i) => g.fillText(t, 28, y + 28 + i * 26));
    return cv;
  }
  return { canvas: cv, draw };
}

/* ---------- walkie-talkie LCD ---------- */
export function createRadioLCD() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 156; const g = cv.getContext('2d');
  function draw(armed, who, msg, t) {
    g.fillStyle = armed ? '#2a0d14' : '#06231f'; g.fillRect(0, 0, 256, 156);
    const col = armed ? UI.red : UI.cyan;
    g.fillStyle = col; g.font = '700 26px ' + MONO; g.textAlign = 'left'; g.fillText('CH-07', 12, 34);
    g.textAlign = 'right'; g.font = '700 20px ' + MONO; g.fillText(armed ? 'TX' : 'RX', 244, 32);
    for (let i = 0; i < 5; i++) { g.fillStyle = i < 3 + ((t * 3 | 0) % 3) ? col : 'rgba(255,255,255,.12)'; g.fillRect(150 + i * 12, 40 - i * 5, 8, 6 + i * 5) }
    g.fillStyle = col; g.textAlign = 'left'; g.font = '700 22px ' + MONO;
    g.fillText(armed ? 'PICK A NODE' : (who || 'STANDBY'), 12, 86);
    g.font = '18px ' + MONO; g.fillStyle = armed ? '#ff9aa8' : '#8ff7ff';
    const s = armed ? 'ON THE CITY MAP' : (msg || '...'); const off = Math.max(0, Math.floor(t * 6) % (s.length + 10) - 10);
    g.fillText(s.slice(off, off + 20), 12, 122);
    g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < 156; y += 3) g.fillRect(0, y, 256, 1);
    return cv;
  }
  return { canvas: cv, draw };
}
