// Landmarks and wonders: giant multi-tile buildings unlocked by population milestones.
// Each one is a one-time purchase (no upkeep), only one of each per city, boosts happiness and land value
// in a big radius and brings in monthly tourism money (added through the 'income' filter).
// Shared: G.LANDMARK_TYPES (list of types), G.landmarkTourism() -> { total, per: {type: $} }.
(() => {
'use strict';
const g = G.gfx, ctx = g.ctx, { HW, HH } = G, sh = g.sh;

// ---------- small drawing helpers (u, v are tile units from the footprint centre) ----------
const P = (x, y, u, v, h = 0) => [x + (u - v) * HW, y + (u + v) * HH - h];
function quad(x, y, u0, u1, v0, v1, h, fill) {
  const a = P(x, y, u0, v0, h), b = P(x, y, u1, v0, h), c = P(x, y, u1, v1, h), d = P(x, y, u0, v1, h);
  g.poly([...a, ...b, ...c, ...d], fill);
}
// rectangular box: u0..u1 along gx, v0..v1 along gy, from height z0 up h
function rbox(x, y, u0, u1, v0, v1, h, c, z0 = 0) {
  const p = (u, v, z) => P(x, y, u, v, z);
  g.poly([...p(u0, v1, z0), ...p(u1, v1, z0), ...p(u1, v1, z0 + h), ...p(u0, v1, z0 + h)], sh(c, .7));
  g.poly([...p(u1, v1, z0), ...p(u1, v0, z0), ...p(u1, v0, z0 + h), ...p(u1, v1, z0 + h)], sh(c, .86));
  quad(x, y, u0, u1, v0, v1, z0 + h, sh(c, 1.04));
}
// windows on the two front faces of an rbox
function rwins(x, y, u0, u1, v0, v1, h, z0, fh, perTile, seed, glass, litP = .55) {
  if (G.cam.z < .45) return;
  const faces = [[P(x, y, u0, v1, z0), P(x, y, u1, v1, z0), u1 - u0, .7], [P(x, y, u1, v1, z0), P(x, y, u1, v0, z0), v1 - v0, .86]];
  faces.forEach(([a, b, len, m], fi) => {
    const cols = Math.max(1, Math.round(len * perTile));
    for (let fl = 0; (fl + 1) * fh <= h - 1; fl++) {
      const h1 = fl * fh + fh * .3, h2 = fl * fh + fh * .8;
      for (let j = 0; j < cols; j++) {
        const lit = G.light.night && G.hsh(seed * 31 + fi, fl, j) < litP;
        ctx.fillStyle = lit ? '#ffd877' : sh(glass, m);
        g.faceQuad(a[0], a[1], b[0], b[1], (j + .2) / cols, (j + .8) / cols, h1, h2);
      }
    }
  });
}
// upright cylinder
function cyl(cx, cy, rx, ry, h, c, z0 = 0) {
  const b = cy - z0, t = b - h;
  const gr = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
  gr.addColorStop(0, sh(c, .6)); gr.addColorStop(.65, sh(c, .95)); gr.addColorStop(1, sh(c, .78));
  ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(cx - rx, t); ctx.lineTo(cx - rx, b);
  ctx.ellipse(cx, b, rx, ry, 0, Math.PI, 0, true); ctx.lineTo(cx + rx, t); ctx.closePath(); ctx.fill();
  ctx.fillStyle = sh(c, 1.06); ctx.beginPath(); ctx.ellipse(cx, t, rx, ry, 0, 0, 7); ctx.fill();
}
function ell(cx, cy, rx, ry, fill) { ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(cx, cy, Math.max(.1, rx), Math.max(.1, ry), 0, 0, 7); ctx.fill(); }
function glow(cx, cy, r, rgb, a = .6) {
  const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
}
function line(x1, y1, x2, y2, c, w) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
const nightK = () => G.clamp((1 - G.light.f) * 1.6 - .3, 0, 1);

// ---------- Stadium (3x3) ----------
function drawStadium(t, x, y, ax, ay) {
  const nk = nightK();
  const mast = (u, v) => {
    const [mx, my] = P(x, y, u, v);
    line(mx, my, mx, my - 92, sh([150, 155, 165]), 2.2);
    line(mx - 3, my, mx, my - 30, sh([130, 135, 145]), 1.2); line(mx + 3, my, mx, my - 30, sh([130, 135, 145]), 1.2);
    ctx.fillStyle = sh([90, 95, 105]); ctx.fillRect(mx - 7, my - 100, 14, 9);
    for (let k = 0; k < 3; k++) for (let r = 0; r < 2; r++) {
      ctx.fillStyle = nk > .1 ? '#fffbe0' : sh([220, 225, 230]); ctx.fillRect(mx - 6 + k * 4.4, my - 99 + r * 4, 3.2, 3);
    }
    return [mx, my - 95];
  };
  // parking lot & plaza
  quad(x, y, -1.45, 1.45, -1.45, 1.45, 0, sh([150, 150, 150], .9));
  const lamps = [mast(-1.35, -1.35), mast(1.35, -1.35), mast(-1.35, 1.35)];
  // outer wall
  cyl(x, y, 80, 40, 26, [222, 224, 230]);
  ctx.strokeStyle = sh([215, 60, 60]); ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(x, y - 19, 80, 40, 0, 0.05, Math.PI - .05); ctx.stroke();
  ctx.fillStyle = sh([70, 70, 85]);
  for (let a = .2; a < Math.PI - .1; a += .24) { const px = x + Math.cos(a) * 79, py = y + Math.sin(a) * 39; ctx.fillRect(px - 2.5, py - 12, 5, 9); }
  // tiers of seats, going down into the bowl
  const seat = [[200, 60, 60], [60, 110, 210], [235, 235, 240], [60, 110, 210], [200, 60, 60]];
  for (let k = 0; k < 5; k++) ell(x, y - 26 + 3 * k, 80 - 7 * k, 40 - 3.5 * k, sh(seat[k], k % 2 ? .9 : 1));
  // crowd doing the wave
  if (G.cam.z > .4) {
    const step = Math.floor(G.time * 3), wave = (G.time * 1.3) % (Math.PI * 2);
    const COLS = ['#ffd23f', '#ff6b6b', '#6ee07a', '#6aa8ff', '#ffffff', '#ff9f43'];
    for (let k = 0; k < 4; k++) {
      const rx = 76 - 7 * k, ry = 38 - 3.5 * k, hz = 25 - 3 * k;
      for (let a = 0; a < Math.PI * 2; a += .19) {
        const up = Math.abs(((a - wave + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < .35 ? 2.5 : 0;
        ctx.fillStyle = COLS[(G.hsh(k, a * 10 | 0, step % 7) * 6) | 0];
        ctx.fillRect(x + Math.cos(a) * rx - 1, y - hz + Math.sin(a) * ry - 1.5 - up, 2, 2);
      }
    }
  }
  // pitch with mowing stripes
  ctx.save(); ctx.beginPath(); ctx.ellipse(x, y - 12, 44, 22, 0, 0, 7); ctx.clip();
  ctx.fillStyle = sh([70, 160, 70]); ctx.fillRect(x - 46, y - 36, 92, 48);
  ctx.fillStyle = sh([90, 180, 85]); for (let k = -4; k < 5; k += 2) ctx.fillRect(x + k * 10, y - 36, 10, 48);
  if (nk > 0) { ctx.fillStyle = `rgba(255,255,230,${.25 * nk})`; ctx.fillRect(x - 46, y - 36, 92, 48); }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x, y - 12, 30, 13, 0, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y - 25); ctx.lineTo(x, y + 1); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(x, y - 12, 6, 3, 0, 0, 7); ctx.stroke();
  // ball rolling about
  const bx = x + Math.sin(G.time * .9) * 18, by = y - 12 + Math.sin(G.time * 1.3) * 6;
  ell(bx, by, 1.6, 1.6, '#fff');
  lamps.push(mast(1.35, 1.35));
  // scoreboard
  rbox(x, y, -1.1, -.75, -1.25, -1.15, 14, [40, 40, 50], 22);
  // light beams at night
  if (nk > 0) for (const [lx, ly] of lamps) {
    ctx.fillStyle = `rgba(255,250,210,${.14 * nk})`; ctx.beginPath(); ctx.moveTo(lx - 6, ly); ctx.lineTo(x - 30, y - 10); ctx.lineTo(x + 30, y - 14); ctx.lineTo(lx + 6, ly); ctx.fill();
    glow(lx, ly - 2, 26, '255,250,220', .7 * nk);
  }
}

// ---------- Airport (3x3) ----------
const RW_V = -.95;
// plane: position along the runway (u), altitude, heading +1/-1 along u
function drawPlane(x, y, u, alt, dir, alpha = 1, small = false) {
  const s = small ? .6 : 1, v = RW_V;
  const pt = (du, dv, h) => P(x, y, u + du * dir * s, v + dv * s, alt + h * s);
  ctx.save(); ctx.globalAlpha = alpha;
  // shadow on the ground
  if (!small) {
    const sh0 = (du, dv) => P(x, y, u + du * dir + alt * .004, v + dv, 0);
    ctx.globalAlpha = alpha * Math.max(.1, .35 - alt / 400);
    g.poly([...sh0(.34, 0), ...sh0(.05, .36), ...sh0(-.08, .36), ...sh0(-.32, 0), ...sh0(-.08, -.36), ...sh0(.05, -.36)], '#000');
    ctx.globalAlpha = alpha;
  }
  // wings
  g.poly([...pt(.08, 0, 3), ...pt(-.1, .38, 3), ...pt(-.17, .38, 3), ...pt(-.1, 0, 3)], sh([170, 178, 190]));
  g.poly([...pt(.08, 0, 3), ...pt(-.1, -.38, 3), ...pt(-.17, -.38, 3), ...pt(-.1, 0, 3)], sh([200, 206, 215]));
  // fuselage
  const n = pt(.36, 0, 4), tl = pt(-.34, 0, 5);
  ctx.lineCap = 'round';
  line(tl[0], tl[1], n[0], n[1], sh([245, 245, 250]), 6.5 * s);
  line(tl[0], tl[1] + 1, n[0], n[1] + 1, sh([60, 120, 220]), 1.6 * s);
  ctx.lineCap = 'butt';
  // tail
  g.poly([...pt(-.25, 0, 5), ...pt(-.36, 0, 5), ...pt(-.38, 0, 16), ...pt(-.32, 0, 16)], sh([230, 70, 70]));
  g.poly([...pt(-.3, 0, 5), ...pt(-.38, .13, 5), ...pt(-.38, -.13, 5)], sh([200, 206, 215]));
  // windows
  ctx.fillStyle = G.light.night ? '#ffe9a0' : '#3a4a66';
  for (let k = 0; k < 6; k++) { const w = pt(.25 - k * .09, 0, 5.5); ctx.fillRect(w[0] - .6, w[1] - .8, 1.3, 1.3); }
  if (G.light.night || alt > 2) {
    const blink = (G.time % 1) < .5;
    const l1 = pt(-.15, .38, 3), l2 = pt(-.15, -.38, 3);
    ctx.fillStyle = blink ? '#ff4040' : '#802020'; ctx.fillRect(l1[0] - 1, l1[1] - 1, 2, 2);
    ctx.fillStyle = blink ? '#40ff60' : '#208030'; ctx.fillRect(l2[0] - 1, l2[1] - 1, 2, 2);
  }
  ctx.restore();
}
const PLANE_CYCLE = 34;
function planeState() {
  const ph = G.time % PLANE_CYCLE;
  if (ph < 5) return { u: -1.25, alt: 0, dir: 1, a: 1 };
  if (ph < 11) { const s = (ph - 5) / 6; return { u: -1.25 + 2.6 * s * s, alt: s > .6 ? ((s - .6) / .4) ** 2 * 12 : 0, dir: 1, a: 1 }; }
  if (ph < 15.5) { const s = (ph - 11) / 4.5; return { u: 1.35 + s * 5, alt: 12 + s * s * 140, dir: 1, a: 1 - Math.max(0, s - .7) / .3 }; }
  if (ph < 19) return null;
  if (ph < 25) { const s = (ph - 19) / 6; return { u: 6 - 4.7 * s, alt: 120 * (1 - s) ** 1.4, dir: -1, a: Math.min(1, s * 4) }; }
  if (ph < 31) { const s = (ph - 25) / 6; return { u: 1.3 - 2.55 * (1 - (1 - s) ** 2), alt: 0, dir: -1, a: 1 }; }
  return { u: -1.25, alt: 0, dir: ph < 32.5 ? -1 : 1, a: 1 };
}
function drawAirport(t, x, y, ax, ay, i) {
  const nk = nightK();
  quad(x, y, -1.45, 1.45, -1.45, 1.45, 0, sh([118, 168, 92]));
  // apron
  quad(x, y, -1.42, 1.42, -.55, 1.42, 0, sh([150, 152, 158]));
  // runway
  quad(x, y, -1.48, 1.48, RW_V - .33, RW_V + .33, 0, sh([62, 64, 72]));
  ctx.fillStyle = sh([240, 240, 240]);
  for (let u = -1.1; u < 1.1; u += .3) { const a = P(x, y, u, RW_V), b = P(x, y, u + .14, RW_V); line(a[0], a[1], b[0], b[1], sh([240, 240, 240]), 1.4); }
  for (const e of [-1.4, 1.27]) for (let k = -2; k <= 2; k++) quad(x, y, e, e + .12, RW_V + k * .1 - .03, RW_V + k * .1 + .03, 0, sh([240, 240, 240]));
  // runway edge lights (running "rabbit" at night)
  if (nk > 0) for (let k = 0; k <= 14; k++) {
    const u = -1.45 + k * .207, on = Math.floor(G.time * 10) % 15 === k;
    for (const dv of [-.33, .33]) { const p = P(x, y, u, RW_V + dv); ctx.fillStyle = on ? '#ffffff' : dv < 0 ? '#ffd23f' : '#6ee07a'; ctx.fillRect(p[0] - 1, p[1] - 1, 2, 2); }
  }
  // taxi line
  ctx.setLineDash([3, 3]); { const a = P(x, y, -1.2, -.4), b = P(x, y, 1.2, -.4); line(a[0], a[1], b[0], b[1], sh([240, 210, 60]), 1); } ctx.setLineDash([]);
  // the big plane on the ground
  const st = planeState();
  if (st && st.alt < 2) drawPlane(x, y, st.u, st.alt, st.dir, st.a);
  // small plane parked at the gate
  drawPlane(x, y + 0, -.3, 0, 1, 1, true);
  // jet bridges
  rbox(x, y, -.75, -.65, .1, .6, 7, [200, 200, 205], 2);
  rbox(x, y, .05, .15, .1, .6, 7, [200, 200, 205], 2);
  // terminal with a wavy blue roof
  rbox(x, y, -1.3, .7, .6, 1.35, 16, [232, 234, 240]);
  rwins(x, y, -1.3, .7, .6, 1.35, 16, 0, 8, 5, ax * 7 + ay, [120, 190, 235], .8);
  rbox(x, y, -1.38, .78, .54, 1.4, 3, [80, 150, 220], 16);
  for (let k = 0; k < 4; k++) { const c = P(x, y, -1.05 + k * .5, .97, 19); ell(c[0], c[1], 12, 5, sh([110, 175, 235], 1.05)); }
  // control tower
  const [tx, ty] = P(x, y, 1.1, 1.05);
  cyl(tx, ty, 5, 2.5, 50, [235, 235, 240]);
  cyl(tx, ty, 10, 5, 10, [80, 170, 160], 50);
  ctx.fillStyle = nk > .1 ? '#c8fff2' : sh([150, 220, 230]); ctx.fillRect(tx - 9, ty - 58, 18, 5);
  cyl(tx, ty, 11, 5.5, 2, [220, 220, 225], 60);
  line(tx, ty - 62, tx, ty - 72, sh([120, 120, 120]), 1);
  const bl = (G.time % 1.6) < .8;
  ctx.fillStyle = bl ? '#3cff7a' : '#ffffff'; ctx.beginPath(); ctx.arc(tx, ty - 73, 2, 0, 7); ctx.fill();
  if (nk > 0) glow(tx, ty - 73, 14, bl ? '60,255,120' : '255,255,255', .6 * nk);
  // windsock
  const [wx, wy] = P(x, y, 1.3, -.3);
  line(wx, wy, wx, wy - 14, sh([200, 200, 200]), 1);
  g.poly([wx, wy - 14, wx + 9, wy - 13 + Math.sin(G.time * 3), wx + 9, wy - 10 + Math.sin(G.time * 3), wx, wy - 11], '#ff7a2a');
}
// airborne plane: drawn on top of the world so it can fly over the city
G.on('drawWorld', () => {
  const a = lmList.find(l => l.type === 'airport');
  if (!a || G.map[a.i].b !== 'airport') return;
  const st = planeState(); if (!st || st.alt < 2) return;
  const [x, y] = centre(a.i, 3);
  drawPlane(x, y, st.u, st.alt, st.dir, st.a);
});

// ---------- Space Tower (2x2) ----------
function drawSpaceTower(t, x, y, ax, ay) {
  const nk = nightK();
  quad(x, y, -.95, .95, -.95, .95, 0, sh([175, 180, 195]));
  ell(x, y, 34, 17, sh([200, 205, 220]));
  // rocket pad (right corner)
  const [rx, ry] = P(x, y, .62, -.62);
  rbox(x, y, .35, .9, -.9, -.35, 3, [120, 120, 130]);
  line(rx + 9, ry - 3, rx + 9, ry - 40, sh([220, 80, 60]), 2.2);
  for (let k = 1; k < 5; k++) line(rx + 9, ry - 3 - k * 8, rx + 4, ry - 3 - k * 8, sh([220, 80, 60]), 1);
  const ph = G.time % 45;
  let alt = 0, show = true;
  if (ph >= 36 && ph < 44) alt = 420 * ((ph - 36) / 8) ** 2.2; else if (ph >= 44) show = false;
  if (ph > 31 && ph < 36) { ctx.save(); for (let k = 0; k < 3; k++) g.smoke(rx - 6 + k * 6, ry, k * .3, 2); ctx.restore(); }
  if (show) {
    const by = ry - 3 - alt;
    if (alt > 0) {
      for (let k = 0; k < 10; k++) { // smoke trail
        const p = (G.time * 2 + k / 10) % 1, sy = by + 6 + p * Math.min(alt, 140);
        ctx.globalAlpha = .45 * (1 - p); ell(rx + Math.sin(k * 3 + G.time) * 3 * p, sy, 3 + p * 9, 3 + p * 7, G.light.night ? '#9aa0b0' : '#f2f2f2');
      }
      ctx.globalAlpha = 1;
      const fl = 8 + Math.sin(G.time * 40) * 3;
      g.poly([rx - 3, by, rx + 3, by, rx, by + fl + 6], '#ffcf3a'); g.poly([rx - 1.6, by, rx + 1.6, by, rx, by + fl], '#ff5a1f');
      glow(rx, by + 4, 18, '255,180,60', .6);
    }
    g.poly([rx - 3, by, rx - 6, by + 3, rx - 3, by - 6], sh([220, 60, 60]));
    g.poly([rx + 3, by, rx + 6, by + 3, rx + 3, by - 6], sh([220, 60, 60]));
    ctx.fillStyle = sh([245, 245, 250]); ctx.fillRect(rx - 3, by - 24, 6, 24);
    ctx.fillStyle = sh([200, 205, 215]); ctx.fillRect(rx + 1, by - 24, 2, 24);
    g.poly([rx - 3, by - 24, rx + 3, by - 24, rx, by - 33], sh([220, 60, 60]));
    ctx.fillStyle = '#4aa8ff'; ctx.beginPath(); ctx.arc(rx, by - 17, 1.4, 0, 7); ctx.fill();
  }
  // base building
  rbox(x, y, -.55, .55, -.55, .55, 14, [200, 210, 228]);
  rwins(x, y, -.55, .55, -.55, .55, 14, 0, 7, 4, ax + ay * 3, [120, 180, 230], .8);
  // three curved legs
  const top = y - 112, steel = [228, 232, 240];
  const leg = (bx1, bx2, byy, tx1, tx2, m) => g.poly([bx1, byy, bx2, byy, tx2, top, tx1, top], sh(steel, m));
  leg(x - 34, x - 24, y - 12, x - 5, x - 2, .72);
  leg(x + 24, x + 34, y - 12, x + 2, x + 5, .9);
  leg(x - 4, x + 4, y + 4, x - 1.5, x + 1.5, 1);
  ctx.strokeStyle = sh([180, 190, 205]); ctx.lineWidth = 1.5;
  for (const hz of [45, 78]) { const w = 30 * (1 - hz / 115); ctx.beginPath(); ctx.ellipse(x, y - hz, w, w * .45, 0, 0, 7); ctx.stroke(); }
  // observation pod
  ell(x, top + 6, 30, 9, sh([150, 160, 180], .8));
  cyl(x, top + 4, 27, 8, 12, [235, 240, 250]);
  ctx.fillStyle = sh([60, 90, 140]); ctx.beginPath(); ctx.ellipse(x, top - 2, 27.2, 8.2, 0, .05, Math.PI - .05); ctx.lineTo(x - 26, top - 5); ctx.ellipse(x, top - 5, 26, 7.5, 0, Math.PI, 0, true); ctx.fill();
  for (let k = 0; k < 14; k++) { // rotating restaurant windows
    const a = (k / 14) * Math.PI * 2 + G.time * .3, s = Math.sin(a); if (s < .05) continue;
    ctx.fillStyle = nk > .1 ? (k % 3 ? '#ffe28a' : '#ff9ad5') : sh([170, 215, 245]);
    ctx.fillRect(x + Math.cos(a) * 25 - 1.3, top - 6 + s * 7.5, 2.6, 2.6);
  }
  ell(x, top - 8, 22, 6.5, sh([210, 220, 235], 1.08));
  ell(x, top - 12, 12, 5, sh([170, 220, 250]));
  // needle
  g.poly([x - 3, top - 12, x + 3, top - 12, x + .8, top - 90, x - .8, top - 90], sh([235, 238, 245]));
  for (const hz of [30, 55]) ell(x, top - 12 - hz, 3, 1.5, sh([200, 60, 60]));
  const on = (G.time % 1.4) < .6;
  ctx.fillStyle = on ? '#ff2a2a' : '#7a1a1a'; ctx.beginPath(); ctx.arc(x, top - 92, 2.6, 0, 7); ctx.fill();
  if (on) glow(x, top - 92, 16 + 10 * nk, '255,60,60', .55 + .35 * nk);
  if (nk > 0) glow(x, top + 2, 40, '120,180,255', .2 * nk);
}

// ---------- Giant Mayor Statue (2x2) ----------
function drawStatue(t, x, y, ax, ay) {
  const nk = nightK();
  ell(x, y, 54, 27, sh([215, 205, 185]));
  ell(x, y, 46, 23, sh([110, 175, 90]));
  const FL = ['#ff6b8a', '#ffd23f', '#b07aff', '#ff9f43', '#ffffff'];
  for (let k = 0; k < 26; k++) { const a = k / 26 * Math.PI * 2; ctx.fillStyle = FL[k % 5]; ctx.fillRect(x + Math.cos(a) * 41 - 1.2, y + Math.sin(a) * 20.5 - 1.2, 2.6, 2.6); }
  // plinth
  rbox(x, y, -.6, .6, -.6, .6, 6, [200, 195, 185]);
  rbox(x, y, -.42, .42, -.42, .42, 28, [150, 145, 150], 6);
  rbox(x, y, -.5, .5, -.5, .5, 3, [190, 185, 180], 34);
  { const a = P(x, y, -.42, .42), b = P(x, y, .42, .42); ctx.fillStyle = sh([230, 190, 80]); g.faceQuad(a[0], a[1] - 6, b[0], b[1] - 6, .25, .75, 9, 17); }
  { const a = P(x, y, .42, .42), b = P(x, y, .42, -.42); ctx.fillStyle = sh([120, 115, 120]); g.faceQuad(a[0], a[1] - 6, b[0], b[1] - 6, .3, .7, 8, 18); }
  // night spotlights
  if (nk > 0) {
    ctx.fillStyle = `rgba(255,240,180,${.16 * nk})`;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + s * 30, y + 8); ctx.lineTo(x + s * 4 - 14, y - 125); ctx.lineTo(x + s * 4 + 14, y - 125); ctx.fill(); }
  }
  // the mayor (golden)
  const fx = x, fy = y - 37, G1 = [222, 172, 60], dark = sh(G1, .7), mid = sh(G1, .9), lite = sh(G1, 1.15);
  ell(fx - 6, fy - 1, 6, 2.6, dark); ell(fx + 6, fy - 1, 6, 2.6, mid);           // shoes
  g.poly([fx - 9, fy - 2, fx - 2, fy - 2, fx - 1, fy - 24, fx - 9, fy - 24], dark); // legs
  g.poly([fx + 2, fy - 2, fx + 9, fy - 2, fx + 9, fy - 24, fx + 1, fy - 24], mid);
  g.poly([fx - 15, fy - 14, fx, fy - 12, fx, fy - 52, fx - 11, fy - 52], mid);     // long coat
  g.poly([fx, fy - 12, fx + 15, fy - 14, fx + 11, fy - 52, fx, fy - 52], lite);
  g.poly([fx - 2, fy - 50, fx + 2, fy - 50, fx + 1, fy - 20, fx - 1, fy - 20], dark); // coat opening
  for (let k = 0; k < 3; k++) ell(fx + 3.5, fy - 42 + k * 8, 1.2, 1.2, sh([255, 235, 150]));
  g.poly([fx - 10, fy - 50, fx + 6, fy - 24, fx + 9, fy - 27, fx - 6, fy - 52], sh([210, 60, 70]));   // red sash
  // left arm holding the giant key to the city
  ctx.lineCap = 'round';
  line(fx - 10, fy - 49, fx - 17, fy - 30, mid, 5.5);
  line(fx - 17, fy - 29, fx - 17, fy - 8, sh([255, 220, 90]), 2.5);
  ctx.strokeStyle = sh([255, 220, 90]); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(fx - 17, fy - 33, 4, 0, 7); ctx.stroke();
  line(fx - 17, fy - 10, fx - 13, fy - 10, sh([255, 220, 90]), 2); line(fx - 17, fy - 14, fx - 14, fy - 14, sh([255, 220, 90]), 2);
  // right arm waving to everyone
  const wave = Math.sin(G.time * 1.2) * 1.5;
  line(fx + 10, fy - 49, fx + 20 + wave, fy - 72, lite, 5.5);
  ctx.lineCap = 'butt';
  ell(fx + 20.5 + wave, fy - 75, 4, 4, lite);
  // head, bow tie, hat
  g.poly([fx - 4, fy - 55, fx, fy - 52.5, fx - 4, fy - 50], sh([210, 60, 70])); g.poly([fx + 4, fy - 55, fx, fy - 52.5, fx + 4, fy - 50], sh([210, 60, 70]));
  ell(fx, fy - 62, 8, 8.5, mid); ell(fx + 2, fy - 63, 5.5, 6.5, lite);
  ctx.fillStyle = sh([120, 85, 30]); ctx.fillRect(fx - 3.5, fy - 64, 1.6, 1.6); ctx.fillRect(fx + 2, fy - 64, 1.6, 1.6);
  ctx.strokeStyle = sh([120, 85, 30]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(fx, fy - 60, 3.5, .3, Math.PI - .3); ctx.stroke();
  g.poly([fx - 5, fy - 58.5, fx, fy - 59.5, fx + 5, fy - 58.5, fx, fy - 57.5], sh([150, 105, 40])); // moustache
  ell(fx, fy - 69, 13, 3.2, dark);
  g.poly([fx - 7, fy - 69, fx + 7, fy - 69, fx + 6.5, fy - 86, fx - 6.5, fy - 86], mid);
  ctx.fillStyle = sh([210, 60, 70]); ctx.fillRect(fx - 7, fy - 74, 14, 3);
  ell(fx, fy - 86, 6.5, 2, lite);
  // twinkle
  const tw = (G.time * .7) % 3;
  if (tw < .5) { const s = Math.sin(tw / .5 * Math.PI) * 5; ctx.fillStyle = '#fffbe6'; g.poly([fx + 9, fy - 84 - s, fx + 10, fy - 84, fx + 9, fy - 84 + s, fx + 8, fy - 84], '#fffbe6'); g.poly([fx + 9 - s, fy - 84, fx + 9, fy - 83, fx + 9 + s, fy - 84, fx + 9, fy - 85], '#fffbe6'); }
  // pigeons circling the hat
  for (let k = 0; k < 2; k++) {
    const a = G.time * 1.4 + k * Math.PI, bx = fx + Math.cos(a) * 24, by = fy - 95 + Math.sin(a) * 7, f = Math.sin(G.time * 12 + k) * 2;
    ctx.strokeStyle = sh([90, 95, 110]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(bx - 3, by - f); ctx.lineTo(bx, by); ctx.lineTo(bx + 3, by - f); ctx.stroke();
  }
}

// ---------- Grand Museum (3x3) ----------
function drawMuseum(t, x, y, ax, ay) {
  const nk = nightK(), M = [238, 232, 216];
  quad(x, y, -1.45, 1.45, -1.45, 1.45, 0, sh([116, 176, 96]));
  // dinosaur topiary on the lawn (right corner)
  { const [dx, dy] = P(x, y, 1.05, -1.05), c = sh([60, 140, 60]);
    ell(dx, dy - 8, 9, 6, c); ell(dx + 9, dy - 20, 3.5, 3, c); g.poly([dx + 3, dy - 11, dx + 8, dy - 21, dx + 11, dy - 19, dx + 7, dy - 9], c);
    g.poly([dx - 8, dy - 8, dx - 18, dy - 4, dx - 8, dy - 5], c); ctx.fillStyle = c; ctx.fillRect(dx - 5, dy - 4, 2.5, 5); ctx.fillRect(dx + 3, dy - 4, 2.5, 5);
    for (let k = 0; k < 4; k++) g.poly([dx - 6 + k * 4, dy - 13 + k * -1, dx - 4 + k * 4, dy - 17 - k, dx - 2 + k * 4, dy - 13 - k], sh([80, 160, 70])); }
  // steps
  rbox(x, y, -1.3, 1.1, -1.3, 1.3, 4, [215, 210, 200]);
  rbox(x, y, -1.2, 1.02, -1.2, 1.2, 4, [225, 220, 208], 4);
  // hall
  const u0 = -1.05, u1 = .95, v0 = -1.05, v1 = 1.05, z0 = 8, h = 32;
  rbox(x, y, u0, u1, v0, v1, h, M, z0);
  const faces = [[P(x, y, u0, v1, z0), P(x, y, u1, v1, z0), .7], [P(x, y, u1, v1, z0), P(x, y, u1, v0, z0), .86]];
  for (const [a, b, m] of faces) {
    ctx.fillStyle = nk > .1 ? `rgb(${255 * nk | 0},${200 * nk | 0},${110 * nk | 0})` : sh([150, 140, 120], m);
    g.faceQuad(a[0], a[1], b[0], b[1], .02, .98, 2, 25);
    const n = 9;
    for (let k = 0; k <= n; k++) {
      const c = .03 + k * .94 / n;
      ctx.fillStyle = sh(M, m * 1.08); g.faceQuad(a[0], a[1], b[0], b[1], c - .022, c + .022, 1, 26);
      ctx.fillStyle = sh(M, m * .85); g.faceQuad(a[0], a[1], b[0], b[1], c - .032, c + .032, 24, 26);
    }
    ctx.fillStyle = sh([200, 170, 90], m); g.faceQuad(a[0], a[1], b[0], b[1], 0, 1, 27, 29);
  }
  // banners
  { const [a, b] = faces[0]; ctx.fillStyle = sh([200, 50, 60]); g.faceQuad(a[0], a[1] - z0, b[0], b[1] - z0, .2, .27, 8, 22); ctx.fillStyle = sh([50, 90, 200]); g.faceQuad(a[0], a[1] - z0, b[0], b[1] - z0, .73, .8, 8, 22); }
  // dome on a drum
  const dz = z0 + h, [cx, cy] = [x - 2, y];
  cyl(cx, cy, 30, 15, 12, M, dz);
  ctx.fillStyle = sh([150, 140, 120]); for (let k = 0; k < 9; k++) { const a = .2 + k * .34; ctx.fillRect(cx + Math.cos(a) * 28 - 1.2, cy - dz - 9 + Math.sin(a) * 14, 2.4, 6); }
  const db = cy - dz - 12, grd = ctx.createLinearGradient(cx - 30, 0, cx + 30, 0);
  grd.addColorStop(0, sh([70, 140, 125])); grd.addColorStop(.6, sh([120, 200, 175])); grd.addColorStop(1, sh([90, 165, 145]));
  ctx.fillStyle = grd; ctx.beginPath(); ctx.ellipse(cx, db, 30, 34, 0, Math.PI, 0); ctx.ellipse(cx, db, 30, 15, 0, 0, Math.PI); ctx.fill();
  ctx.strokeStyle = sh([60, 120, 105]); ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(cx, db, 15, 34, 0, Math.PI, 0); ctx.moveTo(cx, db + 15); ctx.lineTo(cx, db - 34);
  ctx.moveTo(cx + 26, db - 14); ctx.ellipse(cx, db - 14, 26, 11, 0, 0, Math.PI); ctx.stroke();
  line(cx, db - 34, cx, db - 46, sh([240, 200, 70]), 2); ell(cx, db - 47, 3, 3, sh([255, 215, 80]));
  if (nk > 0) glow(cx, db - 47, 14, '255,215,80', .5 * nk);
  // flags
  for (const [u, v] of [[-1, 1], [.9, -1]]) {
    const [fx, fy] = P(x, y, u, v, dz); line(fx, fy, fx, fy - 18, sh([120, 120, 120]), 1);
    g.poly([fx, fy - 18, fx + 9, fy - 16 + Math.sin(G.time * 4 + u) * 1.2, fx, fy - 13], u < 0 ? '#ff5a5a' : '#ffd23f');
  }
}

// ---------- Rainbow Ferris Wheel (2x2) ----------
function drawWheel(t, x, y, ax, ay) {
  const nk = nightK();
  quad(x, y, -.95, .95, -.95, .95, 0, sh([200, 190, 170]));
  rbox(x, y, -.75, .75, -.3, .3, 4, [180, 140, 220]);
  const cx = x, cy = y - 66, R = 54, rot = G.time * .22;
  // back legs
  ctx.lineCap = 'round';
  line(x - 30, y + 2, cx - 2, cy, sh([150, 160, 180], .8), 4); line(x + 30, y - 6, cx + 2, cy, sh([150, 160, 180], .8), 4);
  // rim and spokes
  ctx.strokeStyle = sh([245, 245, 255]); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
  ctx.strokeStyle = sh([255, 140, 200]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, R - 5, 0, 7); ctx.stroke();
  ctx.strokeStyle = sh([220, 225, 240]); ctx.lineWidth = 1;
  for (let k = 0; k < 12; k++) { const a = rot + k * Math.PI / 6; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke(); }
  // front legs
  line(x - 26, y + 14, cx, cy, sh([170, 180, 200]), 4); line(x + 26, y + 6, cx, cy, sh([170, 180, 200], 1.1), 4);
  ctx.lineCap = 'butt';
  ell(cx, cy, 6, 6, sh([255, 210, 80])); ell(cx, cy, 2.5, 2.5, sh([200, 120, 40]));
  // rim lights
  if (G.cam.z > .4) for (let k = 0; k < 36; k++) {
    const a = rot + k * Math.PI / 18, on = nk > .05 ? (k + Math.floor(G.time * 6)) % 4 !== 0 : false;
    ctx.fillStyle = on ? `hsl(${(k * 10 + G.time * 60) % 360},100%,70%)` : sh([255, 255, 255], .9);
    ctx.fillRect(cx + Math.cos(a) * R - 1, cy + Math.sin(a) * R - 1, 2, 2);
  }
  // gondolas (always hang down)
  for (let k = 0; k < 12; k++) {
    const a = rot + k * Math.PI / 6, gx = cx + Math.cos(a) * R, gy = cy + Math.sin(a) * R, sw = Math.sin(G.time * 2 + k) * 1;
    line(gx, gy, gx + sw, gy + 5, sh([90, 90, 100]), 1);
    const col = `hsl(${k * 30},85%,${nk > .1 ? 62 : 55}%)`;
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(gx + sw - 5.5, gy + 5, 11, 9, 3) : ctx.rect(gx + sw - 5.5, gy + 5, 11, 9); ctx.fill();
    ctx.fillStyle = nk > .1 ? '#fff6c0' : 'rgba(255,255,255,.7)'; ctx.fillRect(gx + sw - 3.5, gy + 7, 7, 3);
  }
  if (nk > 0) glow(cx, cy, R + 20, '255,120,220', .18 * nk);
  // ticket booth with candy stripes
  const [bx, by] = P(x, y, .6, .6);
  g.box(bx, by, .3, 12, [255, 245, 230]);
  for (let k = 0; k < 4; k++) { ctx.fillStyle = k % 2 ? '#ff5a7a' : '#ffffff'; g.poly([bx - 11 + k * 5.5, by - 12, bx - 5.5 + k * 5.5, by - 12, bx, by - 21], ctx.fillStyle); }
  g.roof(bx, by, .3, 12, 9, [255, 90, 120]);
}

// ---------- registry ----------
const LM = {
  statue:     { name: 'Giant Mayor Statue', icon: '🗽', size: 2, cost: 8000,  ms: 2, tour: 300,  happy: 2, r: 10, boost: .10, draw: drawStatue, ground: [110, 170, 90],
    tip: 'A shiny golden statue of YOU, the mayor! Tourists love selfies here.' },
  ferris:     { name: 'Rainbow Ferris Wheel', icon: '🎡', size: 2, cost: 12000, ms: 3, tour: 500,  happy: 3, r: 10, boost: .10, draw: drawWheel, ground: [200, 190, 170],
    tip: 'A giant spinning wheel with rainbow cabins and twinkly lights at night.' },
  museum:     { name: 'Grand Museum',       icon: '🏛️', size: 3, cost: 18000, ms: 3, tour: 750,  happy: 3, r: 12, boost: .14, draw: drawMuseum, ground: [116, 176, 96],
    tip: 'Dinosaurs, paintings and a big green dome. Makes the whole area fancy.' },
  stadium:    { name: 'Stadium',            icon: '🏟️', size: 3, cost: 25000, ms: 4, tour: 1000, happy: 4, r: 12, boost: .10, draw: drawStadium, ground: [150, 150, 150],
    tip: 'Big games, cheering crowds and huge floodlights at night!' },
  airport:    { name: 'Airport',            icon: '✈️', size: 3, cost: 40000, ms: 4, tour: 1600, happy: 3, r: 14, boost: .08, draw: drawAirport, ground: [118, 168, 92],
    tip: 'Planes take off and land all day, bringing lots of visitors.' },
  spacetower: { name: 'Space Tower',        icon: '🚀', size: 2, cost: 60000, ms: 5, tour: 2200, happy: 5, r: 16, boost: .16, draw: drawSpaceTower, ground: [175, 180, 195],
    tip: 'The tallest tower ever, with a spinning restaurant and real rocket launches!' },
};
G.LANDMARK_TYPES = Object.keys(LM);
G.LANDMARKS = LM;
const msName = k => `Reach ${G.MILESTONES[k][1]} (${G.fmt(G.MILESTONES[k][0])} people)`;
function addLandmark(type, L) {
  LM[type] = L;
  if (!G.LANDMARK_TYPES.includes(type)) G.LANDMARK_TYPES.push(type);
  G.registerBuilding(type, {
    name: L.name, icon: L.icon, size: L.size, cost: L.cost, upkeep: 0, power: 30, water: 10, burnable: false,
    ground: L.ground, draw: L.draw, desc: L.tip, mapColor: L.map, // (mapColor: the colour on the map, features/map.js)
    tool: { cat: 'landmark', tip: `${L.tip} One per city. +$${G.fmt(L.tour)}/month from tourists. Needs power.`,
      unlock: () => G.msIdx >= L.ms, lockedReason: msName(L.ms) },
  });
}
for (const [type, L] of Object.entries(LM)) addLandmark(type, L);
// more landmarks live in features/landmarks2.js: G.addLandmark(type, def) and the drawing helpers
G.addLandmark = addLandmark;
G.lmKit = { P, quad, rbox, rwins, cyl, ell, glow, line, nightK };

// where the landmarks are (refreshed every recompute)
let lmList = [], pending = [];
G.on('recomputeBuilding', (t, i) => { if (LM[t.b]) pending.push({ type: t.b, i }); });
G.on('landValue', des => {
  lmList = pending; pending = [];
  const N = G.N;
  for (const l of lmList) {
    const L = LM[l.type], [ax, ay] = G.xy(l.i), c = (L.size - 1) / 2, cx = ax + c, cy = ay + c, R = L.r;
    for (let dy = -R; dy <= R; dy++) { const yy = Math.round(cy + dy); if (yy < 0 || yy >= N) continue;
      for (let dx = -R; dx <= R; dx++) { const xx = Math.round(cx + dx); if (xx < 0 || xx >= N) continue;
        const d = Math.hypot(dx, dy); if (d > R) continue;
        const k = yy * N + xx; des[k] = Math.min(1, des[k] + L.boost * (1 - d / (R + 1)));
      } }
  }
});
G.on('recompute', S => { for (const l of lmList) S.happy += LM[l.type].happy * (G.map[l.i].pow ? 1 : .5); });
function centre(i, s) {
  const [ax, ay] = G.xy(i), c = (s - 1) / 2, cgx = ax + c, cgy = ay + c;
  return [(cgx - cgy) * HW, (cgx + cgy) * HH - G.map[i].h * G.EL];
}

// ---------- tourism ----------
function tourOf(l) {
  const t = G.map[l.i]; if (!t || t.b !== l.type) return 0;
  const S = G.S, happyK = .7 + G.clamp(S.happy, 0, 100) / 200, popK = 1 + Math.min(1, S.pop / 40000);
  return Math.round(LM[l.type].tour * (t.pow ? 1 : .3) * happyK * popK * (LM[l.type].bonus ? LM[l.type].bonus(l.i) : 1));
}
G.landmarkTourism = () => { const per = {}; let total = 0; for (const l of lmList) { const v = tourOf(l); per[l.type] = v; total += v; } return { total, per }; };
let lastTour = 0;
G.on('income', v => { lastTour = G.landmarkTourism().total; return v + lastTour; });
const origPop = G.moneyPop;
G.moneyPop = (text, good) => origPop(lastTour > 0 && /^💲/.test(text) ? `${text} · 🎡 Tourists +$${G.fmt(lastTour)}` : text, good);

// only one of each per city
G.on('canPlace', (r, i, toolId) => {
  if (!LM[toolId] || !r || !r.ok) return r;
  if ((G.S.counts[toolId] || 0) > 0) return { ok: false, reason: `${LM[toolId].icon} You already have a ${LM[toolId].name}! Only one per city.` };
  return r;
});

// inspect panel
G.on('infoRows', (rows, i) => {
  const a = G.anchorOf(i), t = G.map[a], L = LM[t.b];
  if (L) {
    const l = { type: t.b, i: a };
    rows.push(['🎟️ Tourism', `+$${G.fmt(tourOf(l))}/month${t.pow ? '' : ' (needs ⚡!)'}`], ['✨ Effect', `Happier, nicer land within ${L.r} tiles`], ['😊 Happiness', `+${L.happy}`]);
    return rows;
  }
  const [x, y] = G.xy(i);
  for (const l of lmList) {
    const M = LM[l.type], [ax, ay] = G.xy(l.i), c = (M.size - 1) / 2;
    if (Math.hypot(x - ax - c, y - ay - c) <= M.r) { rows.push(['✨ Near', `${M.icon} ${M.name}`]); break; }
  }
  return rows;
});
G.on('advisorTips', tips => {
  for (const [type, L] of Object.entries(LM))
    if (G.msIdx >= L.ms && !(G.S.counts[type]) && G.money > L.cost * 1.3) { tips.push(['lm-' + type, `🗿 You can afford a ${L.icon} ${L.name}! Find it in the Landmarks menu.`]); break; }
});

// ---------- celebration: sparkles and fireworks ----------
let parts = [], bursts = [], lastT = 0;
G.on('newCity', () => { parts = []; bursts = []; });
G.on('built', (i, toolId) => {
  const L = LM[toolId]; if (!L) return;
  const [x, y] = centre(i, L.size), now = G.time;
  for (let k = 0; k < 7; k++) bursts.push({ t: now + k * .45, x: x + (Math.random() - .5) * 120, y: y - 90 - Math.random() * 80 });
  for (let k = 0; k < 40; k++) parts.push({ x: x + (Math.random() - .5) * 60, y, vx: (Math.random() - .5) * 40, vy: -60 - Math.random() * 80, life: 1.6, max: 1.6, c: `hsl(${Math.random() * 360},100%,70%)`, star: 1 });
  G.toast(`🎉 ${L.icon} The ${L.name} is open! Tourists are coming! +$${G.fmt(L.tour)}/month`, 'good');
  [523, 659, 784, 1047].forEach((f, k) => setTimeout(() => G.beep(f, .2, 'triangle', .05), k * 130));
  setTimeout(() => G.beep(1319, .35, 'triangle', .05), 560);
  G.emit('landmarkBuilt', toolId, i);
});
G.on('drawWorld', () => {
  const now = G.time, dt = G.clamp(now - lastT, 0, .1); lastT = now;
  if (!parts.length && !bursts.length) return;
  bursts = bursts.filter(b => {
    if (now < b.t) return true;
    const hue = Math.random() * 360;
    for (let k = 0; k < 36; k++) { const a = k / 36 * Math.PI * 2, s = 50 + Math.random() * 30; parts.push({ x: b.x, y: b.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * .8, life: 1.3, max: 1.3, c: `hsl(${hue + Math.random() * 40},100%,65%)` }); }
    G.beep(200 + Math.random() * 200, .12, 'sine', .03);
    return false;
  });
  if (parts.length > 600) parts.splice(0, parts.length - 600);
  ctx.save();
  parts = parts.filter(p => {
    p.life -= dt; if (p.life <= 0) return false;
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 40 * dt; p.vx *= .99;
    ctx.globalAlpha = Math.min(1, p.life / p.max * 1.5); ctx.fillStyle = p.c;
    if (p.star) { const s = 3; g.poly([p.x, p.y - s, p.x + 1, p.y, p.x, p.y + s, p.x - 1, p.y], p.c); g.poly([p.x - s, p.y, p.x, p.y + 1, p.x + s, p.y, p.x, p.y - 1], p.c); }
    else ctx.fillRect(p.x - 1.2, p.y - 1.2, 2.4, 2.4);
    return true;
  });
  ctx.restore();
});
})();
