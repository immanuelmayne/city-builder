// Education and wealth.
//  - Education per tile = School coverage (1) + University coverage (2): 0 none .. 3 top.
//  - University: 2x2 service building, unlocked at City size, covers a big radius ('university').
//  - Educated Factories become clean High-Tech labs (more jobs, almost no pollution).
//  - Rich, schooled neighbourhoods turn small Homes into Mansions (fewer people, extra wealth tax).
// Per-tile kind is kept in G.ext.wealth.k = { index: 't' | 'm' } and mirrored on the tile as t.wk.
(() => {
'use strict';
const g = G.gfx, ctx = g.ctx, { HW, HH } = G, sh = g.sh;
const MANSION_DES = .78, MANSION_KEEP = .7, MANSION_TAX = 30, TECH_JOBS = 1.4;

G.registerBuilding('university', {
  name: 'University', icon: '🎓', size: 2, cost: 6000, upkeep: 0, power: 20, water: 8, cover: 'university', radius: 16,
  ground: [112, 176, 92], desc: 'Big-brain education for a huge area.',
  tool: { cat: 'service', tip: 'Educates a huge area. Educated factories turn into clean High-Tech labs!',
    unlock: () => G.msIdx >= 4, lockedReason: `Reach City (${G.fmt(G.MILESTONES[4][0])} people)` },
  draw: drawUniversity,
});

G.education = i => (G.cov.school[i] ? 1 : 0) + (G.cov.university && G.cov.university[i] ? 2 : 0);
const EDU = ['None', 'Basic 🏫', 'College 🎓', 'Top 🏫🎓'];

// ---------- state ----------
const st = () => G.ext.wealth || (G.ext.wealth = { k: {}, mansions: 0, tech: 0 });
function applyKinds() { const k = st().k; for (const key in k) { const t = G.map[+key]; if (t) t.wk = k[key]; } }
G.on('newCity', () => { G.ext.wealth = { k: {}, mansions: 0, tech: 0 }; });
G.on('load', () => { st(); for (const t of G.map) delete t.wk; applyKinds(); });
G.on('expandMap', (d, remap) => { // the map grew: every tile index moved
  const w = d.ext.wealth; if (!w || !w.k) return;
  const k = {}; for (const key in w.k) k[remap(+key)] = w.k[key]; w.k = k;
});
const isMansion = t => t.wk === 'm' && t.b === 'R' && t.lvl >= 1 && t.lvl <= 2;
const isTech = t => t.wk === 't' && t.b === 'I' && t.lvl >= 1;
G.isMansion = isMansion; G.isTech = isTech;
function setKind(i, kind) {
  const t = G.map[i], k = st().k;
  if (kind) { t.wk = kind; k[i] = kind; } else { delete t.wk; delete k[i]; }
}
G.on('cleared', i => { if (G.map[i] && G.map[i].wk) setKind(i, ''); });

// daily: convert (gradually) and revert
let counted = { m: 0, t: 0 };
G.on('day', () => {
  const N = G.N, map = G.map, des = G.des, cs = G.cov.school, cu = G.cov.university, S = G.S;
  let newM = 0, newT = 0;
  for (let i = 0; i < N * N; i++) {
    const t = map[i];
    if (t.b === 'R') {
      if (t.wk === 'm') { if (!(t.lvl >= 1 && t.lvl <= 2 && des[i] >= MANSION_KEEP && cs[i])) setKind(i, ''); }
      else if (t.lvl >= 1 && t.lvl <= 2 && des[i] >= MANSION_DES && cs[i] && S.pop >= 300 && G.hsh(i, 7, 3) < .45 && Math.random() < .06) { setKind(i, 'm'); newM++; }
    } else if (t.b === 'I') {
      const edu = (cs[i] ? 1 : 0) + (cu[i] ? 2 : 0);
      if (t.wk === 't') { if (!(t.lvl >= 1 && edu >= 1 && (edu >= 2 || t.lvl >= 3))) setKind(i, ''); }
      else if (t.lvl >= 1 && (edu >= 2 || (edu >= 1 && t.lvl >= 3)) && Math.random() < .05) { setKind(i, 't'); newT++; }
    } else if (t.wk) setKind(i, '');
  }
  const w = st();
  if (newM && !w.mansions) G.toast('🏡 Your first Mansion! Rich families pay extra taxes.', 'good');
  if (newT && !w.tech) G.toast('🔬 A factory became a clean High-Tech lab thanks to education!', 'good');
  if (newM) w.mansions = (w.mansions || 0) + newM;
  if (newT) w.tech = (w.tech || 0) + newT;
});
// count current mansions / labs (only flagged tiles are visited)
G.on('recompute', () => {
  let m = 0, t = 0; const k = st().k;
  for (const key in k) { const u = G.map[+key]; if (!u) continue; if (isMansion(u)) m++; else if (isTech(u)) t++; }
  counted = { m, t };
  G.S.mansions = m; G.S.techLabs = t;
});

// ---------- simulation effects ----------
G.on('residents', (v, t) => isMansion(t) ? (t.lvl === 1 ? 8 : 12) : v);
G.on('jobs', (v, t) => isTech(t) ? Math.round(v * TECH_JOBS) : v);
G.on('industryPollution', (v, t) => isTech(t) ? v * .08 : v);
G.on('levelCap', (cap, t) => isMansion(t) ? Math.min(cap, t.lvl) : cap);
G.on('landValue', des => { const cu = G.cov.university; if (cu) for (let i = 0; i < des.length; i++) if (cu[i]) des[i] = Math.min(1, des[i] + .05); });
const wealthTax = () => Math.round(counted.m * MANSION_TAX * G.tax / 9);
G.on('income', v => v + wealthTax());
const origName = G.nameOf;
G.nameOf = t => isMansion(t) ? 'Mansion (Homes)' : isTech(t) ? `High-Tech ${t.lvl >= 3 ? 'Campus' : 'Lab'} (Factories)` : origName(t);

G.on('infoRows', (rows, i) => {
  const t = G.map[i];
  if (t.water && !t.b) return rows;
  rows.push(['🎓 Education', EDU[G.education(i)]]);
  if (isMansion(t)) rows.push(['💰 Wealth tax', `+$${MANSION_TAX * G.tax / 9 | 0}/mo`]);
  else if (isTech(t)) rows.push(['🔬 High-tech', `clean, +${Math.round((TECH_JOBS - 1) * 100)}% jobs`]);
  else if (t.b === 'R' && t.lvl && t.lvl <= 2 && G.des[i] >= MANSION_DES && !G.cov.school[i]) rows.push(['🏡 Tip', 'Add a 🏫 School for Mansions']);
  else if (t.b === 'I' && t.lvl && !G.education(i)) rows.push(['🔬 Tip', 'Educate the area for High-Tech']);
  return rows;
});
G.on('advisorTips', tips => {
  if (G.S.pop > 1500 && G.S.ij > 200 && !counted.t) tips.push(['tech', '🔬 Schools and a University turn dirty factories into clean High-Tech labs.']);
});
G.registerOverlay({ id: 'edu', label: '🎓 Education', color: i => {
  if (G.map[i].water) return null;
  const e = G.education(i);
  return e === 3 ? 'rgba(190,90,255,.6)' : e === 2 ? 'rgba(150,100,255,.45)' : e === 1 ? 'rgba(90,150,255,.4)' : 'rgba(80,80,90,.25)';
} });

// ---------- art ----------
G.on('drawZone', (t, x, y, gx, gy) => {
  if (isMansion(t)) { drawMansion(t, x, y, gx * 131 + gy); return true; }
  if (isTech(t)) { drawTech(t, x, y, gx * 131 + gy); return true; }
  return false;
});
const P = (x, y, u, v, h = 0) => [x + (u - v) * HW, y + (u + v) * HH - h];
function drawMansion(t, x, y, seed) {
  const night = G.light.night, big = t.lvl >= 2;
  // lawn with stripes
  g.poly(g.diamond(x, y, .9), sh([92, 176, 80]));
  g.poly(g.diamond(x, y, .7), sh([104, 190, 88]));
  // pool (front)
  const [px, py] = P(x, y, .4, .25);
  ctx.fillStyle = sh([240, 240, 235]); ctx.beginPath(); ctx.ellipse(px, py, 10, 5, 0, 0, 7); ctx.fill();
  ctx.fillStyle = night ? '#5ff0ff' : sh([70, 190, 235]); ctx.beginPath(); ctx.ellipse(px, py, 8, 3.8, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = .8; ctx.beginPath(); ctx.ellipse(px + Math.sin(G.time * 2) * 2, py, 3, 1, 0, 0, 7); ctx.stroke();
  if (night) { ctx.fillStyle = 'rgba(90,240,255,.25)'; ctx.beginPath(); ctx.ellipse(px, py, 13, 6.5, 0, 0, 7); ctx.fill(); }
  // house
  const W = [[250, 246, 235], [245, 232, 210], [232, 238, 245]][(t.v * 3) | 0], R = [[70, 80, 100], [150, 70, 55], [60, 110, 90]][(t.v * 2.99) | 0];
  const hx = x - 5, hy = y - 3;
  g.box(hx, hy, .52, big ? 18 : 13, W); g.wins(hx, hy, .52, big ? 18 : 13, 0, big ? 9 : 13, 3, seed, [90, 130, 170]);
  g.roof(hx, hy, .52, big ? 18 : 13, 10, R);
  g.box(hx + 13, hy + 2, .3, 10, W); g.roof(hx + 13, hy + 2, .3, 10, 7, R);
  // columns + door
  ctx.fillStyle = sh([255, 255, 255]); for (const dx of [-11, -7]) ctx.fillRect(hx + dx, hy + 2 + (dx + 11) * .5, 1.5, 9);
  ctx.fillStyle = sh([120, 70, 40]); ctx.fillRect(hx - 5, hy + 4.5, 3, 6);
  // round tree and hedge
  g.tree(x - 20, y + 2, .75, seed + 3);
  ctx.fillStyle = sh([60, 130, 60]); for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc(x - 26 + k * 6.5, y + 4 + k * 3.2, 2.6, 0, 7); ctx.fill(); }
  // white picket fence along the two front edges
  if (G.cam.z > .5) {
    ctx.strokeStyle = sh([250, 250, 250]); ctx.lineWidth = 1;
    const L = [x - HW * .92, y], B = [x, y + HH * .92], Rr = [x + HW * .92, y];
    ctx.beginPath(); ctx.moveTo(L[0], L[1] - 3); ctx.lineTo(B[0], B[1] - 3); ctx.lineTo(Rr[0], Rr[1] - 3); ctx.stroke();
    for (let k = 0; k <= 8; k++) { const f = k / 8, ax = L[0] + (B[0] - L[0]) * f, ay = L[1] + (B[1] - L[1]) * f, bx = B[0] + (Rr[0] - B[0]) * f, by = B[1] + (Rr[1] - B[1]) * f;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax, ay - 4.5); ctx.moveTo(bx, by); ctx.lineTo(bx, by - 4.5); ctx.stroke(); }
  }
}
function drawTech(t, x, y, seed) {
  const night = G.light.night, L = t.lvl;
  g.poly(g.diamond(x, y, .92), sh([110, 185, 100]));
  g.poly(g.diamond(x, y + 6, .34), sh([200, 205, 210]));
  const glass = [[150, 215, 240], [170, 225, 220], [180, 200, 245]][(t.v * 3) | 0];
  const h = L >= 3 ? 34 : L === 2 ? 22 : 14;
  g.box(x - 3, y - 2, .66, h, [225, 235, 242]);
  g.wins(x - 3, y - 2, .66, h, 0, 5.5, 4, seed, glass);
  // solar panels on the roof
  const top = y - 2 - h;
  for (let k = 0; k < 3; k++) g.poly([x - 16 + k * 7, top - 1 + k * 1, x - 10 + k * 7, top - 4 + k * 1, x - 6 + k * 7, top - 2 + k * 1, x - 12 + k * 7, top + 1 + k * 1], sh([40, 70, 140], 1.1));
  if (L >= 3) { g.box(x + 12, y + 2, .28, 46, [210, 225, 240]); g.wins(x + 12, y + 2, .28, 46, 0, 5, 2, seed + 5, glass); }
  // satellite dish
  const dx = x + (L >= 3 ? -14 : 12), dy = (L >= 3 ? top + 2 : y - 6);
  ctx.strokeStyle = sh([150, 150, 160]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(dx, dy - 9); ctx.stroke();
  ctx.save(); ctx.translate(dx, dy - 12); ctx.rotate(-.5 + Math.sin(G.time * .4 + seed) * .25);
  ctx.fillStyle = sh([245, 245, 250]); ctx.beginPath(); ctx.ellipse(0, 0, 6.5, 3.2, 0, 0, Math.PI); ctx.fill();
  ctx.strokeStyle = sh([180, 180, 190]); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -5); ctx.stroke(); ctx.restore();
  // blinking light and tree
  const on = (G.time + seed % 7 * .13) % 1.6 < .5;
  ctx.fillStyle = on ? '#4ad8ff' : '#2a5a70'; ctx.beginPath(); ctx.arc(x - 3, top - 6, 1.6, 0, 7); ctx.fill();
  if (night && on) { ctx.fillStyle = 'rgba(80,220,255,.3)'; ctx.beginPath(); ctx.arc(x - 3, top - 6, 6, 0, 7); ctx.fill(); }
  g.tree(x + 17, y + 3, .6, seed + 1);
}
function drawUniversity(t, x, y, ax, ay) {
  const seed = ax * 131 + ay, brick = [178, 86, 62], stone = [230, 222, 200], glass = [150, 190, 225];
  const quad = (u0, u1, v0, v1, c) => { const a = P(x, y, u0, v0), b = P(x, y, u1, v0), cc = P(x, y, u1, v1), d = P(x, y, u0, v1); g.poly([...a, ...b, ...cc, ...d], c); };
  quad(-.95, .95, -.95, .95, sh([104, 182, 88]));
  // paths
  quad(-.1, .1, -.95, .95, sh([215, 205, 180])); quad(-.95, .95, -.1, .1, sh([215, 205, 180]));
  const rb = (u0, u1, v0, v1, h, c, z0 = 0) => {
    const p = (u, v, z) => P(x, y, u, v, z);
    g.poly([...p(u0, v1, z0), ...p(u1, v1, z0), ...p(u1, v1, z0 + h), ...p(u0, v1, z0 + h)], sh(c, .7));
    g.poly([...p(u1, v1, z0), ...p(u1, v0, z0), ...p(u1, v0, z0 + h), ...p(u1, v1, z0 + h)], sh(c, .86));
    const a = p(u0, v0, z0 + h), b = p(u1, v0, z0 + h), cc = p(u1, v1, z0 + h), d = p(u0, v1, z0 + h); g.poly([...a, ...b, ...cc, ...d], sh(c, 1.04));
    // windows
    if (G.cam.z > .45) for (const [A, B, len, m] of [[p(u0, v1, z0), p(u1, v1, z0), u1 - u0, .7], [p(u1, v1, z0), p(u1, v0, z0), v1 - v0, .86]]) {
      const cols = Math.max(1, Math.round(len * 5));
      for (let fl = 0; (fl + 1) * 8 <= h - 1; fl++) for (let j = 0; j < cols; j++) {
        ctx.fillStyle = G.light.night && G.hsh(seed, fl, j + m * 10) < .6 ? '#ffd877' : sh(glass, m);
        g.faceQuad(A[0], A[1], B[0], B[1], (j + .25) / cols, (j + .75) / cols, fl * 8 + 2.5, fl * 8 + 6.5);
      }
    }
  };
  // back wing (along v) and right wing (along u)
  rb(-.9, -.35, -.9, .85, 22, brick);
  rb(-.35, .85, -.9, -.4, 22, brick);
  // clock tower at the corner
  const [tx, ty] = P(x, y, -.62, -.65);
  g.box(tx, ty - 22, .3, 30, stone);
  g.roof(tx, ty - 22, .3, 30, 18, [80, 90, 110]);
  ctx.fillStyle = sh([255, 255, 255]); ctx.beginPath(); ctx.arc(tx - 5, ty - 40, 3.4, 0, 7); ctx.fill();
  ctx.strokeStyle = '#333'; ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(tx - 5, ty - 40); ctx.lineTo(tx - 5 + Math.cos(G.time) * 2.4, ty - 40 + Math.sin(G.time) * 2.4);
  ctx.moveTo(tx - 5, ty - 40); ctx.lineTo(tx - 5, ty - 42.2); ctx.stroke();
  // trees on the quad and a few students strolling
  g.tree(x + 20, y + 14, .8, seed); g.tree(x - 18, y + 16, .75, seed + 2); g.tree(x + 36, y + 2, .7, seed + 4);
  const COLS = ['#ff6b6b', '#6aa8ff', '#ffd23f', '#6ee07a'];
  for (let k = 0; k < 4; k++) {
    const p = (G.time * .08 + k / 4) % 1, along = -.9 + p * 1.8, [sx, sy] = k % 2 ? P(x, y, along, 0) : P(x, y, 0, along);
    ctx.fillStyle = COLS[k]; ctx.fillRect(sx - 1, sy - 4, 2, 3); ctx.fillStyle = '#f1c9a0'; ctx.fillRect(sx - .8, sy - 5.6, 1.6, 1.6);
  }
  // pennant flag
  const [fx, fy] = P(x, y, .8, .8);
  ctx.strokeStyle = sh([120, 120, 120]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 26); ctx.stroke();
  g.poly([fx, fy - 26, fx + 11, fy - 23 + Math.sin(G.time * 3), fx, fy - 20], '#7a4aff');
}
})();
