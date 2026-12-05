// More landmarks 🗼: Clock Tower, Lighthouse, Cinema, Giant Tree, Observatory, Castle, Zoo, Aquarium,
// Pyramid, Water Park, Roller Coaster and Volcano. They use the same rules as the first six (features/landmarks.js):
// one per city, unlocked by population, no upkeep, happier and nicer land around them and monthly tourism money.
// Each one has a 2D picture, a 3D look (V.ART), a room you can walk into in 3D with something to do in it.
// Shared: nothing new (they are added with G.addLandmark).
(() => {
'use strict';
if (!G.addLandmark || !G.lmKit) return;
const g = G.gfx, ctx = g.ctx, sh = g.sh, { HW, HH } = G;
const { P, quad, rbox, rwins, cyl, ell, glow, line, nightK } = G.lmKit;
const poly = (pts, fill) => g.poly(pts.flat(), fill);
const ground = (x, y, s, c) => quad(x, y, -s, s, -s, s, 0, sh(c));
const wobble = (a, f = 1) => Math.sin(G.time * f + a);
function waterNear(i, R) { // is there water within R tiles of the building?
  const N = G.N, ax = i % N, ay = (i / N) | 0;
  for (let dy = -R; dy <= R + 1; dy++) for (let dx = -R; dx <= R + 1; dx++) {
    const x = ax + dx, y = ay + dy; if (x < 0 || y < 0 || x >= N || y >= N) continue;
    const t = G.map[y * N + x]; if (t && t.water && t.b !== 'road') return true;
  }
  return false;
}

// ---------- Clock Tower (2x2) ----------
function drawClock(t, x, y, ax, ay) {
  const nk = nightK();
  ground(x, y, .95, [190, 190, 180]);
  rbox(x, y, -.5, .5, -.5, .5, 7, [205, 200, 190]);
  rbox(x, y, -.32, .32, -.32, .32, 78, [196, 150, 112], 7);
  rwins(x, y, -.32, .32, -.32, .32, 78, 7, 14, 1.4, ax + ay, [90, 130, 170], .5);
  rbox(x, y, -.4, .4, -.4, .4, 5, [150, 100, 80], 85);
  rbox(x, y, -.3, .3, -.3, .3, 20, [215, 175, 130], 90);
  const top = P(x, y, 0, 0, 128), a = P(x, y, -.38, .38, 110), b = P(x, y, .38, .38, 110), c = P(x, y, .38, -.38, 110);
  poly([a, b, top], sh([170, 60, 60], .75)); poly([b, c, top], sh([170, 60, 60], 1));
  line(top[0], top[1], top[0], top[1] - 12, sh([230, 200, 90]), 1.5);
  const [cx, cy] = P(x, y, .32, .32, 98);
  ell(cx, cy, 11, 11, sh([120, 90, 60])); ell(cx, cy, 9, 9, nk > .1 ? '#fff3c0' : sh([248, 248, 240]));
  ctx.fillStyle = sh([60, 50, 40]); for (let k = 0; k < 12; k++) { const an = k / 12 * Math.PI * 2; ctx.fillRect(cx + Math.cos(an) * 7.5 - .5, cy + Math.sin(an) * 7.5 - .5, 1, 1); }
  const ma = G.time * .6 - Math.PI / 2, ha = G.time * .05 - Math.PI / 2;
  line(cx, cy, cx + Math.cos(ma) * 8, cy + Math.sin(ma) * 8, '#222', 1.1); line(cx, cy, cx + Math.cos(ha) * 5, cy + Math.sin(ha) * 5, '#222', 1.6);
  if (nk > 0) glow(cx, cy, 22, '255,230,150', .5 * nk);
  // little bell swings
  const [bx, by] = P(x, y, 0, 0, 100); ell(bx + wobble(0, 3) * 2, by, 3, 3, sh([235, 200, 80]));
}

// ---------- Lighthouse (2x2) ----------
function drawLighthouse(t, x, y) {
  const nk = nightK();
  ell(x, y + 2, 54, 27, sh([115, 115, 122])); ell(x, y, 46, 22, sh([150, 150, 156]));
  ell(x - 22, y + 8, 10, 5, sh([95, 95, 100])); ell(x + 24, y + 5, 12, 6, sh([95, 95, 100]));
  ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1.4;
  for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.ellipse(x, y + 3, 50 + k * 4 + wobble(k, 1.5) * 2, 25 + k * 2, 0, .2, Math.PI - .2); ctx.stroke(); }
  const h = 92;
  for (let k = 0; k < 4; k++) {
    const y0 = y - 4 - k * h / 4, y1 = y0 - h / 4, w0 = 15 - k * 2, w1 = 15 - (k + 1) * 2, red = k % 2 === 0;
    poly([[x - w0, y0], [x + w0, y0], [x + w1, y1], [x - w1, y1]], sh(red ? [220, 60, 60] : [245, 245, 248], .95));
    poly([[x + w0 * .35, y0], [x + w0, y0], [x + w1, y1], [x + w1 * .35, y1]], sh(red ? [160, 40, 40] : [200, 200, 210], 1));
  }
  const ty = y - 4 - h;
  line(x - 13, ty, x + 13, ty, sh([60, 60, 70]), 2.4);
  ctx.fillStyle = nk > .1 ? '#fff3b0' : sh([175, 220, 240]); ctx.fillRect(x - 8, ty - 14, 16, 14);
  poly([[x - 11, ty - 14], [x + 11, ty - 14], [x, ty - 27]], sh([60, 60, 70]));
  if (nk > 0) {
    const a = G.time * 1.2, dx = Math.cos(a), dy = Math.sin(a) * .35;
    ctx.fillStyle = `rgba(255,250,200,${.3 * nk})`; ctx.beginPath(); ctx.moveTo(x, ty - 7); ctx.lineTo(x + dx * 170 - dy * 14, ty - 7 + dy * 170 * .35 - 14); ctx.lineTo(x + dx * 170 + dy * 14, ty - 7 + dy * 170 * .35 + 14); ctx.fill();
    glow(x, ty - 7, 28, '255,245,190', .8 * nk);
  }
}

// ---------- Cinema (2x2) ----------
function drawCinema(t, x, y, ax, ay) {
  const nk = nightK(), lit = nk > .1;
  ground(x, y, .95, [120, 120, 130]);
  rbox(x, y, -.7, .7, -.7, .7, 30, [150, 40, 55]);
  rwins(x, y, -.7, .7, -.7, .7, 30, 0, 15, 1.2, ax + ay, [230, 190, 100], .8);
  rbox(x, y, -.75, .75, -.75, .75, 3, [235, 200, 70], 30);
  // marquee with bulbs
  const a = P(x, y, -.7, .7, 22), b = P(x, y, .7, .7, 22);
  ctx.fillStyle = lit ? '#fff0b0' : sh([250, 250, 245]); g.faceQuad(a[0], a[1], b[0], b[1], .15, .85, 0, 10);
  ctx.fillStyle = '#d02a40'; ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('CINEMA', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 3);
  for (let k = 0; k < 9; k++) { const u = a[0] + (b[0] - a[0]) * (k / 8), v = a[1] + (b[1] - a[1]) * (k / 8); ctx.fillStyle = (k + Math.floor(G.time * 4)) % 2 ? '#fff' : '#ffd23f'; ctx.fillRect(u - 1, v + 2, 2, 2); }
  // film reel on the roof
  const [rx, ry] = P(x, y, 0, 0, 52);
  ell(rx, ry, 15, 15, sh([40, 40, 48])); ell(rx, ry, 4, 4, sh([200, 200, 205]));
  for (let k = 0; k < 6; k++) { const an = k / 6 * Math.PI * 2 + G.time * .8; ell(rx + Math.cos(an) * 9, ry + Math.sin(an) * 9, 2.6, 2.6, sh([200, 200, 205])); }
  if (lit) glow(rx, ry, 30, '255,200,120', .35 * nk);
  // search lights
  if (nk > 0) for (const s of [-1, 1]) { ctx.fillStyle = `rgba(255,255,230,${.14 * nk})`; const sx = rx + s * 8, w = Math.sin(G.time * .8 + s) * 40; ctx.beginPath(); ctx.moveTo(sx - 3, ry); ctx.lineTo(sx + w - 10, ry - 90); ctx.lineTo(sx + w + 10, ry - 90); ctx.lineTo(sx + 3, ry); ctx.fill(); }
}

// ---------- Giant Tree (2x2) ----------
function drawGiantTree(t, x, y) {
  const nk = nightK();
  ell(x, y + 2, 56, 28, sh([105, 165, 85]));
  ell(x + 6, y + 6, 40, 14, sh([70, 130, 60], .8));
  poly([[x - 16, y + 4], [x + 18, y + 4], [x + 9, y - 52], [x - 7, y - 52]], sh([120, 85, 55], .9));
  poly([[x + 2, y + 4], [x + 18, y + 4], [x + 9, y - 52], [x + 3, y - 52]], sh([95, 65, 42]));
  line(x - 18, y + 4, x - 30, y + 9, sh([110, 78, 50]), 5); line(x + 20, y + 4, x + 32, y + 9, sh([100, 70, 45]), 5);
  const cs = [[0, -108, 62, 40, [60, 140, 60]], [-40, -86, 44, 30, [70, 155, 65]], [42, -88, 46, 30, [58, 135, 58]], [-18, -122, 40, 28, [85, 170, 75]], [24, -120, 40, 26, [75, 160, 70]], [0, -70, 56, 24, [55, 125, 55]]];
  for (const [dx, dy, rx, ry, c] of cs) { ell(x + dx, y + dy, rx, ry, sh(c)); ell(x + dx - rx * .2, y + dy - ry * .25, rx * .6, ry * .55, sh(c, 1.12)); }
  // fruit and swing
  ctx.fillStyle = sh([230, 60, 60]); for (let k = 0; k < 9; k++) ctx.fillRect(x - 50 + G.hsh(k, 1, 2) * 100, y - 135 + G.hsh(k, 2, 3) * 70, 3, 3);
  const sw = wobble(1, 1.6) * 5; line(x - 40, y - 78, x - 40 + sw, y - 40, sh([90, 70, 50]), 1); ctx.fillStyle = sh([200, 150, 90]); ctx.fillRect(x - 44 + sw, y - 40, 8, 2);
  if (nk > 0) for (let k = 0; k < 14; k++) { const a = G.time * .7 + k * 1.7; ctx.fillStyle = `rgba(255,250,150,${(.4 + .6 * Math.abs(Math.sin(a * 2))) * nk})`; ctx.fillRect(x + Math.cos(a + k) * 55, y - 90 + Math.sin(a * 1.3 + k * 2) * 35, 2, 2); }
}

// ---------- Observatory (2x2) ----------
function drawObservatory(t, x, y, ax, ay) {
  const nk = nightK();
  ground(x, y, .95, [150, 175, 130]);
  rbox(x, y, -.6, .6, -.6, .6, 30, [225, 225, 235]);
  rwins(x, y, -.6, .6, -.6, .6, 30, 0, 15, 1.4, ax * 3 + ay, [90, 120, 180], .7);
  rbox(x, y, -.66, .66, -.66, .66, 3, [120, 130, 160], 30);
  const [cx, cy] = P(x, y, 0, 0, 33);
  ctx.fillStyle = sh([240, 242, 250]); ctx.beginPath(); ctx.ellipse(cx, cy, 36, 18, 0, 0, Math.PI); ctx.ellipse(cx, cy, 36, 40, 0, Math.PI, 0); ctx.fill();
  ctx.fillStyle = sh([205, 210, 225]); ctx.beginPath(); ctx.ellipse(cx, cy, 36, 40, 0, Math.PI * 1.45, Math.PI * 2); ctx.lineTo(cx, cy); ctx.fill();
  // the slit with a telescope poking out, turning slowly
  const a = G.time * .15, tx = cx + Math.cos(a) * 16;
  ctx.fillStyle = sh([30, 40, 70]); ctx.fillRect(tx - 5, cy - 38, 10, 36);
  ctx.strokeStyle = sh([200, 205, 215]); ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(tx - 2, cy - 14); ctx.lineTo(tx + 8, cy - 34); ctx.stroke(); ctx.lineCap = 'butt';
  if (nk > 0) { ctx.fillStyle = `rgba(140,220,255,${.5 * nk})`; ctx.fillRect(tx + 7, cy - 60, 2, 28); glow(tx + 8, cy - 62, 14, '140,220,255', .6 * nk);
    for (let k = 0; k < 10; k++) { ctx.fillStyle = `rgba(255,255,255,${(.4 + .6 * Math.abs(Math.sin(G.time * 2 + k * 2))) * nk})`; ctx.fillRect(cx - 40 + G.hsh(k, 3, 1) * 80, cy - 95 + G.hsh(k, 4, 2) * 40, 1.6, 1.6); } }
}

// ---------- Castle (3x3) ----------
function drawCastle(t, x, y, ax, ay) {
  const stone = [196, 192, 184];
  quad(x, y, -1.45, 1.45, -1.45, 1.45, 0, sh([110, 170, 90]));
  quad(x, y, -1.2, 1.2, -1.2, 1.2, 0, sh([70, 140, 190], .9)); // moat
  quad(x, y, -1.0, 1.0, -1.0, 1.0, 0, sh([105, 165, 85]));
  rbox(x, y, -.8, .8, -.8, .8, 34, stone);
  rwins(x, y, -.8, .8, -.8, .8, 34, 0, 17, 1.2, ax + ay, [70, 80, 110], .6);
  for (let k = 0; k < 8; k++) { rbox(x, y, -.8 + k * .2, -.7 + k * .2, .74, .8, 6, stone, 34); rbox(x, y, .74, .8, -.8 + k * .2, -.7 + k * .2, 6, stone, 34); }
  // keep in the middle
  rbox(x, y, -.25, .25, -.25, .25, 62, [210, 205, 195], 0);
  poly([P(x, y, -.3, .3, 62), P(x, y, .3, .3, 62), P(x, y, 0, 0, 100)], sh([170, 60, 70], .8)); poly([P(x, y, .3, .3, 62), P(x, y, .3, -.3, 62), P(x, y, 0, 0, 100)], sh([170, 60, 70], 1.05));
  const f = P(x, y, 0, 0, 100); line(f[0], f[1], f[0], f[1] - 14, '#555', 1); poly([[f[0], f[1] - 14], [f[0] + 10, f[1] - 11 + wobble(0, 4)], [f[0], f[1] - 8]], '#ffd23f');
  // four round towers
  for (const [u, v] of [[-.8, -.8], [.8, -.8], [-.8, .8], [.8, .8]]) {
    const [tx, ty] = P(x, y, u, v);
    cyl(tx, ty, 11, 5.5, 52, [208, 203, 194]); poly([[tx - 14, ty - 52], [tx + 14, ty - 52], [tx, ty - 84]], sh([60, 110, 190], v > 0 ? 1 : .8));
    ctx.fillStyle = sh([60, 60, 80]); ctx.fillRect(tx - 1.5, ty - 38, 3, 7);
  }
  // gate and drawbridge
  const a = P(x, y, -.2, .8), b = P(x, y, .2, .8); ctx.fillStyle = sh([70, 45, 30]); g.faceQuad(a[0], a[1], b[0], b[1], 0, 1, 0, 18);
  quad(x, y, -.18, .18, .8, 1.25, 0, sh([140, 100, 60]));
}

// ---------- Zoo (3x3) ----------
function drawZoo(t, x, y) {
  quad(x, y, -1.45, 1.45, -1.45, 1.45, 0, sh([120, 175, 90]));
  quad(x, y, -1.4, -.1, -1.4, -.1, 0, sh([210, 190, 120]));
  ell(x + 38, y + 22, 26, 12, sh([80, 160, 215])); // pond with a flamingo
  const fx = x + 38, fy = y + 20; line(fx, fy, fx, fy - 12, '#ff8fb0', 1.3); ell(fx, fy - 14, 3.5, 3, '#ff8fb0'); line(fx + 2, fy - 14, fx + 6, fy - 12, '#f5a03a', 1);
  // fences around the paddocks
  ctx.strokeStyle = sh([140, 100, 60]); ctx.lineWidth = 1.4;
  for (const [u0, v0, u1, v1] of [[-1.4, -1.4, 1.4, -1.4], [1.4, -1.4, 1.4, 1.4], [-1.4, -1.4, -1.4, .9]]) { const a = P(x, y, u0, v0), b = P(x, y, u1, v1); ctx.beginPath(); ctx.moveTo(a[0], a[1] - 6); ctx.lineTo(b[0], b[1] - 6); ctx.moveTo(a[0], a[1] - 3); ctx.lineTo(b[0], b[1] - 3); ctx.stroke(); }
  // giraffe
  const [gx, gy] = P(x, y, -.55, -.5), gc = sh([235, 190, 70]), sp = sh([150, 90, 40]), nod = wobble(0, 1.4) * 2;
  ctx.fillStyle = gc; ctx.fillRect(gx - 8, gy - 18, 14, 9); for (const dx of [-7, -3, 2, 5]) ctx.fillRect(gx + dx, gy - 10, 1.8, 10);
  poly([[gx + 3, gy - 18], [gx + 7, gy - 18], [gx + 11 + nod, gy - 46], [gx + 8 + nod, gy - 46]], gc); ell(gx + 11 + nod, gy - 47, 4, 2.6, gc);
  ctx.fillStyle = sp; for (const [a, b] of [[-5, -16], [0, -13], [9, -34], [8, -26], [3, -15]]) ctx.fillRect(gx + a, gy + b, 2.4, 2.4);
  // elephant
  const [ex, ey] = P(x, y, .5, -.4), ec = sh([150, 155, 165]), tr = wobble(1, 2) * 2;
  ell(ex, ey - 14, 15, 10, ec); ell(ex + 14, ey - 18, 7, 7, ec); ctx.fillStyle = ec; for (const dx of [-9, -4, 4, 9]) ctx.fillRect(ex + dx - 1.5, ey - 10, 3.5, 10);
  line(ex + 19, ey - 16, ex + 22 + tr, ey - 5, ec, 3); ell(ex + 11, ey - 20, 4, 5, sh([135, 140, 150]));
  // entrance arch with a sign
  const [ax2, ay2] = P(x, y, .1, 1.2);
  ctx.fillStyle = sh([150, 100, 60]); ctx.fillRect(ax2 - 22, ay2 - 30, 4, 30); ctx.fillRect(ax2 + 18, ay2 - 30, 4, 30);
  ctx.fillStyle = sh([70, 150, 80]); ctx.fillRect(ax2 - 24, ay2 - 38, 48, 11); ctx.fillStyle = '#fff'; ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🦁 ZOO', ax2, ay2 - 29);
}

// ---------- Aquarium (2x2) ----------
function drawAquarium(t, x, y, ax, ay) {
  const nk = nightK();
  ground(x, y, .95, [170, 190, 200]);
  rbox(x, y, -.7, .7, -.7, .7, 22, [90, 170, 215]);
  rwins(x, y, -.7, .7, -.7, .7, 22, 0, 11, 1.5, ax + ay, [200, 240, 255], .8);
  const [cx, cy] = P(x, y, 0, 0, 24);
  ctx.fillStyle = sh([140, 215, 240], .9); ctx.beginPath(); ctx.ellipse(cx, cy, 44, 22, 0, Math.PI, 0); ctx.ellipse(cx, cy, 44, 22, 0, 0, Math.PI); ctx.fill();
  ctx.fillStyle = sh([60, 150, 215], .85); ctx.beginPath(); ctx.ellipse(cx, cy, 44, 44, 0, Math.PI, 0); ctx.ellipse(cx, cy, 44, 22, 0, 0, Math.PI, true); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(cx, cy, 44, 44, 0, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
  // fish and a jumping dolphin
  for (let k = 0; k < 5; k++) { const fx = cx - 30 + ((G.time * (8 + k * 3) + k * 40) % 60), fy = cy - 6 - k * 4 + Math.sin(G.time * 2 + k) * 2; ctx.fillStyle = ['#ff9f43', '#ffd23f', '#ff6b8a', '#fff', '#8ae0ff'][k]; ctx.fillRect(fx, fy, 4, 2); ctx.fillRect(fx - 2, fy - 1, 2, 4); }
  const ph = (G.time % 5) / 5;
  if (ph < .5) { const s = ph * 2, dx = cx - 26 + s * 70, dy = cy + 24 - Math.sin(s * Math.PI) * 52;
    ctx.fillStyle = sh([110, 135, 170]); ctx.save(); ctx.translate(dx, dy); ctx.rotate(-.9 + s * 1.8); ctx.beginPath(); ctx.ellipse(0, 0, 9, 3.4, 0, 0, 7); ctx.fill(); ctx.fillRect(-12, -2, 4, 4); ctx.restore(); }
  if (nk > 0) glow(cx, cy - 6, 50, '90,200,255', .3 * nk);
}

// ---------- Pyramid (3x3) ----------
function drawPyramid(t, x, y) {
  const nk = nightK();
  quad(x, y, -1.45, 1.45, -1.45, 1.45, 0, sh([226, 202, 140]));
  const b = [P(x, y, -1.05, 1.05), P(x, y, 1.05, 1.05), P(x, y, 1.05, -1.05)], top = P(x, y, 0, 0, 108);
  poly([b[0], b[1], top], sh([226, 190, 110], .8)); poly([b[1], b[2], top], sh([240, 208, 130], 1));
  ctx.strokeStyle = 'rgba(150,110,50,.35)'; ctx.lineWidth = .8;
  for (let k = 1; k < 8; k++) { const f = k / 8, l1 = [b[0][0] + (top[0] - b[0][0]) * f, b[0][1] + (top[1] - b[0][1]) * f], l2 = [b[1][0] + (top[0] - b[1][0]) * f, b[1][1] + (top[1] - b[1][1]) * f], l3 = [b[2][0] + (top[0] - b[2][0]) * f, b[2][1] + (top[1] - b[2][1]) * f];
    ctx.beginPath(); ctx.moveTo(l1[0], l1[1]); ctx.lineTo(l2[0], l2[1]); ctx.lineTo(l3[0], l3[1]); ctx.stroke(); }
  poly([[top[0] - 5, top[1] + 7], [top[0] + 5, top[1] + 7], [top[0], top[1]]], sh([255, 215, 80]));
  if (nk > 0) glow(top[0], top[1] + 3, 22, '255,215,90', .6 * nk);
  // entrance
  const e = P(x, y, .3, 1.05); ctx.fillStyle = sh([60, 40, 30]); ctx.fillRect(e[0] - 4, e[1] - 10, 8, 10);
  // palm trees and a camel
  for (const [u, v] of [[-1.2, .3], [1.2, 1.1], [-.2, 1.25]]) { const [px, py] = P(x, y, u, v); line(px, py, px + 2, py - 20, sh([130, 95, 60]), 2);
    ctx.strokeStyle = sh([60, 150, 70]); ctx.lineWidth = 2; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(px + 2, py - 20); ctx.quadraticCurveTo(px + 2 + k * 5, py - 27, px + 2 + k * 8, py - 15 + Math.abs(k) * 2); ctx.stroke(); } }
  const [cx, cy] = P(x, y, 1.0, -.4), cc = sh([210, 165, 100]); ell(cx, cy - 10, 9, 5, cc); ell(cx - 3, cy - 16, 3, 4, cc); ell(cx + 3, cy - 16, 3, 4, cc); line(cx + 8, cy - 11, cx + 12, cy - 19, cc, 2.4); ctx.fillStyle = cc; for (const dx of [-6, -2, 3, 7]) ctx.fillRect(cx + dx, cy - 8, 1.8, 8);
}

// ---------- Water Park (3x3) ----------
function drawWaterPark(t, x, y) {
  quad(x, y, -1.45, 1.45, -1.45, 1.45, 0, sh([225, 215, 170]));
  ell(x + 10, y + 16, 62, 30, sh([60, 170, 225])); ell(x + 10, y + 16, 54, 25, sh([90, 200, 240]));
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.ellipse(x + 10, y + 16, 20 + k * 11 + wobble(k, 2) * 2, 9 + k * 5, 0, .3, 2.6); ctx.stroke(); }
  // swimmers
  for (let k = 0; k < 6; k++) { const a = G.time * .5 + k * 1.1; ctx.fillStyle = ['#ff6b6b', '#ffd23f', '#6ee07a', '#fff', '#b07aff', '#ff9f43'][k]; ctx.fillRect(x + 10 + Math.cos(a) * (28 + k * 3), y + 16 + Math.sin(a) * (13 + k) - 2, 3, 3); }
  // tower and curly slides
  const [tx, ty] = P(x, y, -.9, -.9);
  rbox(x, y, -1.05, -.75, -1.05, -.75, 70, [240, 240, 245]);
  const top = [tx, ty - 72];
  [['#ff4d6d', 0], ['#ffd23f', 1], ['#3ac0ff', 2]].forEach(([c, k]) => {
    ctx.strokeStyle = c; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(top[0], top[1] + k * 3);
    const ex = x - 20 + k * 36, ey = y + 28 + k * 4;
    ctx.bezierCurveTo(top[0] + 60 + k * 10, top[1] - 6, top[0] - 30 + k * 40, top[1] + 90, ex, ey); ctx.stroke(); ctx.lineCap = 'butt'; });
  // splash
  for (let k = 0; k < 8; k++) { const p = (G.time * 1.5 + k / 8) % 1; ctx.fillStyle = `rgba(255,255,255,${1 - p})`; ctx.fillRect(x - 22 + (k % 3) * 36 + Math.sin(k * 7) * 6, y + 28 - p * 22, 2, 2); }
  // parasols
  for (const [u, v, c] of [[1.0, -.6, '#ff6b6b'], [.55, -1.0, '#ffd23f']]) { const [px, py] = P(x, y, u, v); line(px, py, px, py - 18, '#777', 1); poly([[px - 11, py - 18], [px + 11, py - 18], [px, py - 26]], c); }
}

// ---------- Roller Coaster (3x3) ----------
const trackPt = s => { const a = s * Math.PI * 2; return [Math.cos(a) * 1.0, Math.sin(a) * .75, 28 + 26 * Math.sin(a * 3) + 16 * Math.sin(a * 2 + 1)]; };
function drawCoaster(t, x, y) {
  quad(x, y, -1.45, 1.45, -1.45, 1.45, 0, sh([140, 190, 100]));
  quad(x, y, -1.3, 1.3, -1.3, 1.3, 0, sh([210, 195, 160], .8));
  const pts = []; for (let k = 0; k < 90; k++) { const [u, v, h] = trackPt(k / 90); pts.push([...P(x, y, u, v, h), u, v, h]); }
  ctx.strokeStyle = sh([120, 100, 90]); ctx.lineWidth = 1.4;
  for (let k = 0; k < 90; k += 3) { const [px, py, u, v] = pts[k], [gx, gy] = P(x, y, u, v); ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(gx, gy); ctx.stroke(); }
  ctx.strokeStyle = sh([220, 50, 60]); ctx.lineWidth = 3; ctx.beginPath(); pts.forEach(([px, py], k) => k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)); ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = sh([245, 245, 250]); ctx.lineWidth = 1; ctx.beginPath(); pts.forEach(([px, py], k) => k ? ctx.lineTo(px, py - 3) : ctx.moveTo(px, py - 3)); ctx.closePath(); ctx.stroke();
  // the train of cars
  for (let c = 0; c < 4; c++) { const [u, v, h] = trackPt(((G.time * .06) - c * .014 + 1) % 1), [px, py] = P(x, y, u, v, h);
    ctx.fillStyle = ['#ffd23f', '#3ac0ff', '#6ee07a', '#ff9f43'][c]; ctx.fillRect(px - 4, py - 7, 8, 6); ctx.fillStyle = '#fff'; ctx.fillRect(px - 2, py - 9, 2, 2); ctx.fillRect(px + 1, py - 9, 2, 2); }
  const [bx, by] = P(x, y, 1.05, 1.05); g.box(bx, by, .3, 12, [255, 245, 230]); g.roof(bx, by, .3, 12, 9, [255, 90, 120]);
}

// ---------- Volcano Park (3x3) ----------
function drawVolcano(t, x, y) {
  const nk = nightK();
  quad(x, y, -1.45, 1.45, -1.45, 1.45, 0, sh([105, 150, 80]));
  ell(x, y + 6, 92, 44, sh([95, 80, 70]));
  poly([[x - 84, y + 4], [x + 84, y + 4], [x + 22, y - 84], [x - 22, y - 84]], sh([115, 88, 70], .85));
  poly([[x + 8, y + 4], [x + 84, y + 4], [x + 22, y - 84], [x + 6, y - 84]], sh([95, 70, 56], 1));
  ell(x, y - 84, 22, 8, sh([60, 45, 40]));
  const er = (G.time % 14) / 14, lava = er > .55 && er < .9 ? Math.sin((er - .55) / .35 * Math.PI) : .25;
  ell(x, y - 85, 15, 5, `rgb(255,${(110 + 90 * lava) | 0},30)`);
  // lava rivers
  ctx.strokeStyle = `rgba(255,${(90 + 80 * lava) | 0},30,${.6 + .4 * lava})`; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (const [dx, k] of [[-8, 0], [10, 1]]) { ctx.beginPath(); ctx.moveTo(x + dx, y - 82); ctx.quadraticCurveTo(x + dx * 2.5 + wobble(k, 2) * 2, y - 40, x + dx * 4, y - 8 + lava * 6); ctx.stroke(); } ctx.lineCap = 'butt';
  // smoke and flying sparks
  for (let k = 0; k < 8; k++) { const p = (G.time * .25 + k / 8) % 1; ctx.globalAlpha = .5 * (1 - p); ell(x + Math.sin(k * 2 + G.time) * 6 * p + p * 14, y - 92 - p * 70, 7 + p * 14, 5 + p * 9, nk > .1 ? '#555a66' : '#9a9a9a'); }
  ctx.globalAlpha = 1;
  if (lava > .5) for (let k = 0; k < 12; k++) { const a = (k / 12 - .5) * 2.4, p = ((G.time * 1.2 + k * .13) % 1); ctx.fillStyle = '#ffb02e'; ctx.fillRect(x + a * 40 * p, y - 90 - Math.sin(p * Math.PI) * 60 + p * 30, 2.4, 2.4); }
  glow(x, y - 86, 36 + 20 * lava, '255,110,30', (.25 + .35 * lava) * (.6 + .6 * nk));
  // park trees
  for (const [u, v] of [[-1.1, 1.0], [1.15, .9], [.3, 1.3]]) { const [px, py] = P(x, y, u, v); ctx.fillStyle = sh([110, 80, 50]); ctx.fillRect(px - 1, py - 8, 2, 8); ell(px, py - 13, 7, 8, sh([60, 140, 60])); }
}

// ---------- the list ----------
const L2 = {
  clocktower: { name: 'Big Clock Tower', icon: '🕰️', size: 2, cost: 6000, ms: 2, tour: 250, happy: 2, r: 9, boost: .08, draw: drawClock, ground: [190, 190, 180],
    tip: 'A tall tower with a big clock that bongs on the hour. Everybody is on time now!' },
  lighthouse: { name: 'Lighthouse', icon: '🗼', size: 2, cost: 7000, ms: 2, tour: 280, happy: 2, r: 9, boost: .07, draw: drawLighthouse, ground: [150, 150, 156],
    tip: 'A red and white lighthouse with a turning light. Tourists love it even more near the water!', bonus: i => waterNear(i, 5) ? 1.5 : 1 },
  cinema: { name: 'Movie Theatre', icon: '🎬', size: 2, cost: 10000, ms: 3, tour: 450, happy: 3, r: 10, boost: .09, draw: drawCinema, ground: [120, 120, 130],
    tip: 'Popcorn, giant screens and flashing lights. Movie night every night!' },
  gianttree: { name: 'Giant Tree', icon: '🌳', size: 2, cost: 9000, ms: 3, tour: 400, happy: 3, r: 11, boost: .1, draw: drawGiantTree, ground: [105, 165, 85],
    tip: 'A gigantic old tree with a treehouse and a swing. Fireflies at night!' },
  observatory: { name: 'Observatory', icon: '🔭', size: 2, cost: 14000, ms: 3, tour: 600, happy: 3, r: 10, boost: .08, draw: drawObservatory, ground: [150, 175, 130],
    tip: 'A big telescope in a white dome. Look at the stars and the planets!' },
  castle: { name: 'Castle', icon: '🏰', size: 3, cost: 22000, ms: 4, tour: 950, happy: 4, r: 12, boost: .12, draw: drawCastle, ground: [110, 170, 90],
    tip: 'A real castle with towers, flags, a moat and a drawbridge.' },
  zoo: { name: 'Zoo', icon: '🦒', size: 3, cost: 20000, ms: 4, tour: 900, happy: 4, r: 12, boost: .1, draw: drawZoo, ground: [120, 175, 90],
    tip: 'Giraffes, elephants and flamingos! Go in and pet the animals.' },
  aquarium: { name: 'Aquarium', icon: '🐠', size: 2, cost: 24000, ms: 4, tour: 800, happy: 3, r: 10, boost: .08, draw: drawAquarium, ground: [170, 190, 200],
    tip: 'A giant glass tank with fish and a jumping dolphin. Feed the fish inside!' },
  pyramid: { name: 'Pyramid', icon: '🔺', size: 3, cost: 35000, ms: 5, tour: 1300, happy: 4, r: 13, boost: .1, draw: drawPyramid, ground: [226, 202, 140],
    tip: 'A golden pyramid with palm trees and a camel. What treasure is inside?' },
  waterpark: { name: 'Water Park', icon: '🌊', size: 3, cost: 30000, ms: 5, tour: 1200, happy: 5, r: 12, boost: .09, draw: drawWaterPark, ground: [225, 215, 170],
    tip: 'Giant twisty slides and a splashy pool. Whee!' },
  coaster: { name: 'Roller Coaster', icon: '🎢', size: 3, cost: 38000, ms: 5, tour: 1500, happy: 5, r: 13, boost: .09, draw: drawCoaster, ground: [140, 190, 100],
    tip: 'Loops, hills and a speedy train of cars. Hold on tight!' },
  volcano: { name: 'Volcano Park', icon: '🌋', size: 3, cost: 55000, ms: 6, tour: 2000, happy: 5, r: 14, boost: .12, draw: drawVolcano, ground: [105, 150, 80],
    tip: 'A friendly volcano that puffs smoke and glows with lava. (It never hurts anybody!)' },
};
const MAPCOL = { clocktower: [190, 140, 100], lighthouse: [235, 90, 90], cinema: [160, 40, 70], gianttree: [60, 160, 70], observatory: [90, 110, 190], castle: [150, 150, 160], zoo: [230, 180, 60], aquarium: [60, 190, 230], pyramid: [230, 200, 110], waterpark: [70, 160, 255], coaster: [235, 60, 90], volcano: [230, 90, 30] };
for (const [type, L] of Object.entries(L2)) { L.map = MAPCOL[type]; G.addLandmark(type, L); }

// ---------- rooms you can walk into (3D) ----------
// each borrows a room kind from features/interiors.js; the ones without animals get a prop with something to do
G.INTERIOR_KIND = Object.assign(G.INTERIOR_KIND || {}, { zoo: 'petstore', aquarium: 'petstore',
  clocktower: 'hall', lighthouse: 'hall', cinema: 'hall', gianttree: 'hall', observatory: 'hall', castle: 'hall', pyramid: 'hall', waterpark: 'hall', coaster: 'hall', volcano: 'hall' });
const pick = a => a[(Math.random() * a.length) | 0];
const PROPS = {
  clocktower: { label: 'Pull the bell rope 🔔', msg: () => '🔔 BONG! BONG! BONG! The whole city can hear it.', fx: '🔔' },
  lighthouse: { label: 'Switch on the big lamp 💡', msg: () => '💡 The great lamp is turning! Ships can see you from far away.', fx: '💡' },
  cinema: { label: 'Watch a movie 🎬', msg: () => pick(['🎬 A cartoon about a talking car!', '🎬 A space adventure with robots!', '🎬 A funny movie about penguins. 🍿', '🎬 A dinosaur movie. ROAR!']), fx: '🍿' },
  gianttree: { label: 'Pick an apple 🍎', msg: () => pick(['🍎 Crunch! The sweetest apple ever.', '🐿️ A squirrel waves at you.', '🍎 You found a golden apple!']), fx: '🍎' },
  observatory: { label: 'Look through the telescope 🔭', msg: () => pick(['🪐 You can see the rings of Saturn!', '🌙 The Moon has so many craters!', '⭐ A shooting star zooms by!', '🔴 Mars looks very red tonight.']), fx: '🔭' },
  castle: { label: 'Sit on the throne 👑', msg: () => '👑 You are the king (or queen) of the castle! Everyone bows.', fx: '👑' },
  pyramid: { label: 'Open the treasure chest 💎', msg: () => pick(['💎 Sparkly diamonds!', '🪙 A chest full of gold coins! (They are just for looking at.)', '🏺 A very old golden cup.']), fx: '💎' },
  waterpark: { label: 'Jump in the pool 💦', msg: () => '💦 SPLASH! Cool and wet!', fx: '💦' },
  coaster: { label: 'Ride the roller coaster 🎢', msg: () => '🎢 Wheeeeee! Up, down, round and round!', fx: '🎢' },
  volcano: { label: 'Peek at the lava 🌋', msg: () => '🌋 Rumble rumble! Warm, orange and glowy. Do not touch!', fx: '🌋' },
};
G.on('roomMade', (rm, H) => {
  const P2 = PROPS[rm.type]; if (!P2) return;
  const x = rm.w / 2, z = rm.d * .42, col = { clocktower: [150, 100, 70], lighthouse: [255, 230, 120], cinema: [245, 245, 250], gianttree: [110, 80, 50], observatory: [200, 205, 215],
    castle: [235, 190, 60], pyramid: [235, 190, 60], waterpark: [90, 190, 235], coaster: [230, 60, 70], volcano: [230, 90, 30] }[rm.type];
  const T = rm.type;
  if (T === 'clocktower') { H.bx(x, z, .16, .1, 0, .3, col, true); H.bx(x, z + .052, .1, .006, .12, .1, [250, 250, 245]); H.bx(x, z, .02, .02, .3, .02, [230, 200, 80]); }
  else if (T === 'lighthouse') { H.cy(x, z, 0, .1, .14, [230, 60, 60], 10, true); H.cy(x, z, .14, .07, .1, col, 10); }
  else if (T === 'cinema') { H.bx(x, .012, 1.3, .012, .06, .22, col); for (let r = 0; r < 2; r++) for (let c = 0; c < 5; c++) H.bx(.45 + c * .28, z + .15 + r * .22, .1, .08, 0, .05, [170, 40, 55], true); }
  else if (T === 'gianttree') { H.cy(x, z, 0, .11, rm.h, col, 10, true); H.cy(x, z, rm.h - .02, .4, .02, [70, 150, 70], 10); }
  else if (T === 'observatory') { H.cy(x, z, 0, .09, .12, [90, 90, 100], 8, true); H.bx(x, z, .04, .24, .12, .04, col); }
  else if (T === 'castle') { H.bx(x, z, .16, .14, 0, .05, [150, 40, 55], true); H.bx(x, z - .06, .16, .03, .05, .2, [150, 40, 55]); H.bx(x, z, .1, .1, .05, .03, col); }
  else if (T === 'pyramid') { H.bx(x, z, .22, .14, 0, .08, [120, 80, 40], true); H.bx(x, z, .22, .14, .08, .02, col); H.bx(x, z, .04, .02, .06, .04, [255, 230, 90]); }
  else if (T === 'waterpark') { H.fl(x - .4, z - .25, x + .4, z + .25, .004, col); }
  else if (T === 'coaster') { H.bx(x, z, .3, .12, 0, .05, col, true); H.bx(x - .05, z, .1, .1, .05, .05, [250, 210, 40]); H.bx(x + .1, z, .1, .1, .05, .05, [60, 150, 230]); }
  else if (T === 'volcano') { H.cy(x, z, 0, .15, .16, [110, 80, 65], 10, true); H.cy(x, z, .16, .08, .01, col, 10); }
  rm.landProp = { id: 'prop', x, z, hw: T === 'waterpark' ? .4 : .2, hd: T === 'waterpark' ? .25 : .16, label: P2.label, msg: P2.msg, fx: P2.fx };
});
G.on('indoorThings', (T, rm, add) => {
  const p = rm.landProp; if (!p) return;
  add({ id: p.id, x: p.x, z: p.z, hw: p.hw, hd: p.hd, reach: .3, label: () => p.label,
    act: () => { if (G.sfx) G.sfx('ding'); G.toast(p.msg(), 'good'); const el = document.createElement('div'); el.className = 'v3pop'; el.textContent = p.fx; document.body.appendChild(el); setTimeout(() => el.remove(), 1800); } });
});

// ---------- 3D looks ----------
G.on('ready', () => {
  const V = G.view3d; if (!V || !V.ART || !V.mesh) return;
  const { box, flat, cyl: cy3, C, PX } = V.mesh;
  const A = V.ART;
  const pad = (x, z, y, s, c) => flat(x - s, z - s, x + s, z + s, y + .004, C(c));
  A.clocktower = (t, x, z, y) => { pad(x, z, y, .95, [190, 190, 180]); box(x, z, 1.1, 1.1, y, .1, [205, 200, 190]);
    const top = box(x, z, .66, .66, y + .1, 1.7, [196, 150, 112], true), cl = G.light.night ? [255, 240, 190] : [248, 248, 240];
    for (const [dx, dz, w, d] of [[0, .34, .36, .02], [.34, 0, .02, .36]]) box(x + dx, z + dz, w, d, top - .45, .36, cl);
    box(x, z, .8, .8, top, .1, [150, 100, 80]); const t2 = box(x, z, .6, .6, top + .1, .45, [215, 175, 130]);
    cy3(x, z, t2, .5, .6, [170, 60, 60], 4, .02); return t2 + .65; };
  A.lighthouse = (t, x, z, y) => { cy3(x, z, y, 1.0, .1, [150, 150, 156], 14, .85); cy3(x + .6, z + .5, y, .2, .12, [95, 95, 100], 7);
    let yy = y + .1; for (let k = 0; k < 4; k++) { const r0 = .3 - k * .04, r1 = .3 - (k + 1) * .04; yy = cy3(x, z, yy, r0, .5, k % 2 ? [245, 245, 248] : [220, 60, 60], 10, r1); }
    cy3(x, z, yy, .24, .06, [60, 60, 70], 10); const lamp = cy3(x, z, yy + .06, .16, .22, G.light.night ? [255, 245, 180] : [175, 220, 240], 8);
    return cy3(x, z, lamp, .22, .2, [60, 60, 70], 8, .01); };
  A.cinema = (t, x, z, y) => { pad(x, z, y, .95, [120, 120, 130]); const top = box(x, z, 1.4, 1.4, y, .7, [150, 40, 55], true); box(x, z, 1.5, 1.5, y + .66, .06, [235, 200, 70]);
    box(x, z + .74, 1.0, .1, y + .45, .12, G.light.night ? [255, 240, 170] : [250, 250, 245]); cy3(x, z, top, .3, .08, [40, 40, 48], 12); return top + .1; };
  A.gianttree = (t, x, z, y) => { pad(x, z, y, .95, [105, 165, 85]); const tr = cy3(x, z, y, .22, 1.3, [120, 85, 55], 8, .14);
    box(x + .2, z, .4, .4, y + .8, .28, [190, 130, 80], true);
    for (const [dx, dy, dz, r, c] of [[0, 0, 0, .75, [60, 140, 60]], [-.45, -.15, .1, .5, [70, 155, 65]], [.45, -.12, -.1, .5, [58, 135, 58]], [0, .4, 0, .5, [85, 170, 75]]])
      cy3(x + dx, z + dz, tr + dy - .2, r, .55, c, 9, r * .45);
    return tr + .9; };
  A.observatory = (t, x, z, y) => { pad(x, z, y, .95, [150, 175, 130]); const top = box(x, z, 1.1, 1.1, y, .6, [225, 225, 235], true);
    const d1 = cy3(x, z, top, .5, .15, [240, 242, 250], 14, .45); cy3(x, z, d1, .45, .2, [240, 242, 250], 14, .25); box(x + .1, z, .1, .36, d1 - .02, .22, [30, 40, 70]);
    return box(x + .22, z, .05, .05, d1 + .1, .32, [200, 205, 215]); };
  A.castle = (t, x, z, y) => { flat(x - 1.45, z - 1.45, x + 1.45, z + 1.45, y + .003, C([70, 140, 190])); flat(x - 1.05, z - 1.05, x + 1.05, z + 1.05, y + .006, C([105, 165, 85]));
    const w = box(x, z, 1.6, 1.6, y, .7, [196, 192, 184], true);
    for (let k = 0; k < 5; k++) for (const [dx, dz] of [[-.8 + k * .4, -.8], [-.8 + k * .4, .8], [-.8, -.8 + k * .4], [.8, -.8 + k * .4]]) box(x + dx, z + dz, .15, .15, w, .1, [196, 192, 184]);
    const kp = box(x, z, .55, .55, y, 1.15, [210, 205, 195], true); cy3(x, z, kp, .5, .35, [170, 60, 70], 4, .01);
    for (const [dx, dz] of [[-.8, -.8], [.8, -.8], [-.8, .8], [.8, .8]]) { const tt = cy3(x + dx, z + dz, y, .2, .95, [208, 203, 194], 10); cy3(x + dx, z + dz, tt, .26, .35, [60, 110, 190], 10, .01); }
    box(x, z + .81, .36, .04, y, .3, [70, 45, 30]); return kp + .5; };
  A.zoo = (t, x, z, y) => { pad(x, z, y, 1.4, [120, 175, 90]); flat(x + .3, z + .3, x + 1.0, z + .85, y + .008, C([80, 160, 215]));
    for (let k = 0; k < 8; k++) { box(x - 1.4 + k * .4, z - 1.4, .04, .04, y, .12, [140, 100, 60]); box(x + 1.4, z - 1.4 + k * .4, .04, .04, y, .12, [140, 100, 60]); }
    box(x - .8, z - .6, .4, .15, y + .14, .12, [235, 190, 70]); for (const dx of [-.15, .15]) box(x - .8 + dx, z - .6, .04, .04, y, .14, [235, 190, 70]);
    box(x - .6, z - .6, .06, .06, y + .26, .4, [235, 190, 70]); box(x - .57, z - .6, .12, .06, y + .66, .06, [235, 190, 70]);
    box(x + .7, z - .5, .4, .22, y + .08, .22, [150, 155, 165]); box(x + .95, z - .5, .16, .16, y + .12, .18, [150, 155, 165]);
    box(x - .1, z + 1.2, .08, .08, y, .5, [150, 100, 60]); box(x + 1.0, z + 1.2, .08, .08, y, .5, [150, 100, 60]); return box(x + .45, z + 1.2, 1.2, .1, y + .5, .16, [70, 150, 80]); };
  A.aquarium = (t, x, z, y) => { pad(x, z, y, .95, [170, 190, 200]); const top = box(x, z, 1.4, 1.4, y, .45, [90, 170, 215], true);
    const d = cy3(x, z, top, .65, .3, [140, 215, 240], 16, .5); return cy3(x, z, d, .5, .15, [140, 215, 240], 16, .1); };
  A.pyramid = (t, x, z, y) => { flat(x - 1.45, z - 1.45, x + 1.45, z + 1.45, y + .003, C([226, 202, 140]));
    let yy = y; for (let k = 0; k < 8; k++) yy = box(x, z, 2.3 - k * .28, 2.3 - k * .28, yy, .22, k % 2 ? [226, 190, 110] : [240, 208, 130]);
    box(x, z, .1, .1, yy, .1, [255, 215, 80]); box(x + 1.2, z + .8, .05, .05, y, .3, [130, 95, 60]); cy3(x + 1.2, z + .8, y + .3, .18, .03, [60, 150, 70], 6, .02); return yy + .1; };
  A.waterpark = (t, x, z, y) => { flat(x - 1.45, z - 1.45, x + 1.45, z + 1.45, y + .003, C([225, 215, 170])); flat(x - .4, z - .3, x + 1.2, z + 1.2, y + .01, C([90, 200, 240]));
    const tw = box(x - .9, z - .9, .3, .3, y, 1.4, [240, 240, 245], true);
    for (const [k, c] of [[0, [255, 77, 109]], [1, [255, 210, 63]], [2, [58, 192, 255]]]) for (let s = 0; s < 8; s++) box(x - .75 + s * .12 + k * .1, z - .6 + s * .17 + k * .2, .1, .1, y + 1.3 - s * .15, .04, c);
    return tw; };
  A.coaster = (t, x, z, y) => { flat(x - 1.45, z - 1.45, x + 1.45, z + 1.45, y + .003, C([140, 190, 100]));
    const pt = s => { const [u, v, h] = trackPt(s); return [x + u * 1.0, z + v * 1.0, y + h * PX * .9 + .1]; };
    for (let k = 0; k < 60; k++) { const [px, pz, py] = pt(k / 60); box(px, pz, .1, .1, py, .05, [220, 50, 60]); if (k % 3 === 0) box(px, pz, .04, .04, y, py - y, [120, 100, 90]); }
    for (let c = 0; c < 3; c++) { const [px, pz, py] = pt(((G.time * .06) - c * .016 + 1) % 1); box(px, pz, .14, .1, py + .05, .08, [[255, 210, 60], [60, 190, 255], [110, 225, 120]][c]); }
    return y + 1.1; };
  A.volcano = (t, x, z, y) => { flat(x - 1.45, z - 1.45, x + 1.45, z + 1.45, y + .003, C([105, 150, 80]));
    const top = cy3(x, z, y, 1.5, 1.5, [115, 88, 70], 14, .35); const er = (G.time % 14) / 14, lava = er > .55 && er < .9 ? 1 : .35;
    cy3(x, z, top - .02, .32, .05, [255, 100 + 90 * lava | 0, 30], 12);
    for (let k = 0; k < 4; k++) { const p = (G.time * .25 + k / 4) % 1; cy3(x + p * .3, z, top + .1 + p * .8, .1 + p * .2, .12, G.light.night ? [85, 90, 100] : [160, 160, 160], 6); }
    return top + .5; };
});
})();
