// Ghost Tracker - canvas textures for the physical props: case file paper and the walkie-talkie LCD.
import { UI, ink, mono, strong, disp } from './laptop.js';

/* ---------- case file (paper on the desk) ---------- */
export function createCaseFile() {
  const cv = document.createElement('canvas'); cv.width = 600; cv.height = 840; const g = cv.getContext('2d');
  function wrap(text, x, y, maxW, lh) { const ws = text.split(' '); let line = ''; for (const w of ws) { if (g.measureText(line + w).width > maxW) { g.fillText(line, x, y); y += lh; line = '' } line += w + ' ' } g.fillText(line, x, y); return y + lh }
  const fit = (t, x, y, maxW, size) => { g.font = disp(size); const w = g.measureText(t).width; if (w > maxW) g.font = disp(size * maxW / w); g.fillText(t, x, y) };
  function portrait(P, x, y, w, h) {
    // low-poly mugshot printed in greys: only the outfit keeps its colour, because that is what to look for
    g.fillStyle = '#cfcdc7'; g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(0,0,0,.12)'; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(x, y + i * h / 6); g.lineTo(x + w, y + i * h / 6); g.stroke() }
    const cx = x + w / 2, top = y + h * .18, poly = (pts, col) => { g.fillStyle = col; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(cx + p[0] * w, y + p[1] * h) : g.moveTo(cx + p[0] * w, y + p[1] * h)); g.closePath(); g.fill() };
    poly([[-.42, 1], [-.36, .78], [-.12, .7], [.12, .7], [.36, .78], [.42, 1]], P.color);                 // jacket
    poly([[-.12, .7], [0, .86], [.12, .7]], 'rgba(0,0,0,.25)');                                          // collar shadow
    poly([[-.07, .6], [.07, .6], [.08, .72], [-.08, .72]], '#8f8d88');                                  // neck
    poly([[-.2, .3], [-.18, .5], [-.1, .62], [0, .66], [.1, .62], [.18, .5], [.2, .3], [.14, .2], [-.14, .2]], '#b0aea8'); // face
    poly([[.2, .3], [.18, .5], [.1, .62], [0, .66], [0, .2], [.14, .2]], 'rgba(0,0,0,.12)');           // face shade
    const hair = P.age > 50 ? '#9a9a9a' : P.id === 'jian' ? '#1c1c1b' : '#1c1c1b';
    if (P.id === 'jian') poly([[-.24, .55], [-.24, .26], [-.12, .13], [.12, .13], [.24, .26], [.24, .55], [.19, .3], [-.19, .3]], hair);
    else poly([[-.21, .34], [-.2, .22], [-.1, .14], [.1, .14], [.2, .22], [.21, .34], [.15, .24], [-.15, .24]], hair);
    poly([[-.12, .4], [-.05, .4], [-.05, .43], [-.12, .43]], '#1c1c1b'); poly([[.05, .4], [.12, .4], [.12, .43], [.05, .43]], '#1c1c1b');
    poly([[-.06, .55], [.06, .55], [.05, .57], [-.05, .57]], '#5a5956');
    if (P.id === 'choi') poly([[-.3, .78], [-.22, .74], [-.16, 1], [-.26, 1]], '#3b3a38');               // bag strap
    g.fillStyle = '#131312'; g.fillRect(x, y + h - 26, w, 26); g.fillStyle = '#eceae4'; g.font = mono(15, 700); g.textAlign = 'center'; g.fillText('GU-' + (P.age * 137 % 9000 + 1000), cx, y + h - 8);
  }
  function draw(P) {
    g.fillStyle = '#eceae4'; g.fillRect(0, 0, 600, 840);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(90,89,86,${Math.random() * .05})`; g.fillRect(Math.random() * 600, Math.random() * 840, 2, 2) }
    g.fillStyle = '#131312'; g.fillRect(0, 0, 600, 70);
    g.fillStyle = '#eceae4'; g.font = disp(30); g.textAlign = 'left'; g.fillText('CASE FILE', 28, 46);
    if (!P) { g.fillStyle = '#555'; g.font = mono(24); g.fillText('NO ACTIVE CASE', 28, 140); return cv }
    portrait(P, 28, 96, 230, 290);
    g.fillStyle = '#131312'; g.textAlign = 'left'; g.font = mono(16, 700); g.fillText('SUBJECT', 282, 116);
    g.font = disp(40); fit(P.name.toUpperCase(), 282, 156, 290, 40);
    g.font = mono(20); g.fillText('AGE ' + P.age, 282, 190); g.fillText(P.tag, 282, 218);
    g.fillStyle = '#131312'; g.font = mono(16, 700); g.fillText('THREAT ' + '#'.repeat(P.stars) + '-'.repeat(3 - P.stars), 282, 248);
    g.save(); g.translate(420, 330); g.rotate(-.18); g.strokeStyle = 'rgba(19,19,18,.8)'; g.lineWidth = 5; g.strokeRect(-110, -36, 220, 64);
    g.fillStyle = 'rgba(19,19,18,.85)'; g.font = disp(37); g.textAlign = 'center'; g.fillText('WANTED', 0, 12); g.restore();
    g.textAlign = 'left'; g.fillStyle = '#131312';
    let y = 430; g.font = mono(16, 700); g.fillText('LAST SEEN WEARING', 28, y); g.font = mono(24, 500); y = wrap(P.look, 28, y + 30, 540, 28);
    g.fillStyle = P.color; g.fillRect(28, y - 12, 120, 16); g.strokeStyle = '#131312'; g.lineWidth = 1; g.strokeRect(28, y - 12, 120, 16);
    g.fillStyle = '#131312'; g.font = mono(16, 700); g.fillText('<- match this color on the feeds', 160, y + 1); y += 40;
    g.font = mono(16, 700); g.fillText('ESCAPE PATTERN', 28, y); g.font = mono(24, 500); y = wrap(P.trait, 28, y + 30, 540, 28) + 8;
    g.font = mono(16, 700); g.fillText('RECOMMENDED COUNTER', 28, y); g.fillStyle = '#131312'; g.font = disp(26); g.fillText(P.counter.name, 28, y + 30); g.font = mono(19); g.fillText(P.counter.desc, 28, y + 54); y += 84;
    g.fillStyle = '#131312'; g.font = mono(16, 700); g.fillText('OPERATOR NOTES', 28, y); g.font = mono(19); g.fillStyle = '#3b3a38';
    ['- Map never shows him. Only cameras do.', '- Click him on a CCTV feed to tag.', '- Patrols chase your last fix.', '- Walkie-talkie: send a patrol ahead.', '- Coffee restores bandwidth (3 sips).'].forEach((t, i) => g.fillText(t, 28, y + 25 + i * 23));
    return cv;
  }
  return { canvas: cv, draw };
}

/* ---------- walkie-talkie LCD ---------- */
export function createRadioLCD() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 156; const g = cv.getContext('2d');
  function draw(armed, who, msg, t) {
    g.fillStyle = armed ? UI.ink : UI.bg;   // keyed = inverted
    g.fillRect(0, 0, 256, 156);
    const col = armed ? UI.bg : UI.ink;
    g.fillStyle = col; g.font = mono(26, 700); g.textAlign = 'left'; g.fillText('CH-07', 12, 34);
    g.textAlign = 'right'; g.font = mono(20, 700); g.fillText(armed ? 'TX' : 'RX', 244, 32);
    for (let i = 0; i < 5; i++) { g.fillStyle = i < 3 + ((t * 3 | 0) % 3) ? col : armed ? 'rgba(9,9,9,.2)' : ink(.15); g.fillRect(150 + i * 12, 40 - i * 5, 8, 6 + i * 5) }
    g.fillStyle = col; g.textAlign = 'left'; g.font = mono(22, 700);
    g.fillText(armed ? 'PICK A NODE' : (who || 'STANDBY'), 12, 86);
    g.font = mono(18); g.fillStyle = armed ? UI.bg : UI.mid;
    const s = armed ? 'ON THE CITY MAP' : (msg || '...'); const off = Math.max(0, Math.floor(t * 6) % (s.length + 10) - 10);
    g.fillText(s.slice(off, off + 20), 12, 122);
    return cv;
  }
  return { canvas: cv, draw };
}
