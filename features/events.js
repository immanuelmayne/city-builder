// City events: parades, park festivals and fireworks. Always cheerful, always free.
//   🎉 Parades: every few months once the city has ~1000 people, a band, dancers and floats march along a road.
//   🎪 Festivals: in spring and summer a park gets bunting, stalls and balloons for a week (small happiness boost).
//   🎆 Fireworks: burst over the city at night when a milestone is reached and on New Year.
//   ☰ menu "🎉 Celebrate!" starts any of them right away.
// State: G.ext.events = { lastParade, lastFest, fest: { i, until } | null, fwDay: day a show is waiting for night | -1 }
// Test API: G.events = { parade(), festival(), fireworks(force), state() }
(() => {
'use strict';
const { HW, HH } = G;
const fresh = () => ({ lastParade: -999, lastFest: -999, fest: null, fwDay: -1 });
G.on('newCity', () => { G.ext.events = fresh(); parade = null; fw.length = 0; show = 0; });
G.on('load', () => { if (!G.ext.events) G.ext.events = fresh(); parade = null; fw.length = 0; show = 0; });
const st = () => G.ext.events || (G.ext.events = fresh());
G.on('expandMap', (d, remap) => { const f = d.ext.events && d.ext.events.fest; if (f) f.i = remap(f.i); }); // the map grew: move the festival park
const pick = a => a[(Math.random() * a.length) | 0];
const COLS = [[255, 90, 95], [255, 180, 0], [62, 193, 211], [143, 107, 255], [82, 210, 115], [255, 122, 198], [255, 255, 255]];
const css = c => `rgb(${c[0]},${c[1]},${c[2]})`;

// ---------------- parade ----------------
let parade = null; // { path: [tile...], s: head position in tiles, units: [{kind, col}], name }
const STREET_A = ['Maple', 'Sunny', 'Rainbow', 'Cherry', 'Oak', 'Lemon', 'Star', 'Bubble', 'Honey', 'Daisy'];
const STREET_B = ['Street', 'Avenue', 'Road', 'Lane', 'Boulevard'];
function streetName(i) { return `${STREET_A[(G.hsh(i, 1, 9) * STREET_A.length) | 0]} ${STREET_B[(G.hsh(i, 2, 9) * STREET_B.length) | 0]}`; }

function roadPath() {
  const list = G.S.roadList; if (!list || list.length < 8) return null;
  let best = null;
  for (let tries = 0; tries < 12; tries++) {
    let a = list[(Math.random() * list.length) | 0], prev = -1, dir = 0;
    const path = [a], seen = new Set([a]);
    while (path.length < 40) {
      const nb = G.roadNbrs(a).filter(n => !seen.has(n)); if (!nb.length) break;
      const straight = nb.find(n => n - a === dir);
      const nx = straight !== undefined && Math.random() < .8 ? straight : pick(nb);
      dir = nx - a; prev = a; a = nx; path.push(a); seen.add(a);
    }
    if (!best || path.length > best.length) best = path;
    if (best.length >= 25) break;
  }
  return best && best.length >= 8 ? best : null;
}
function startParade() {
  const path = roadPath(); if (!path) return false;
  const units = [{ kind: 'leader', col: COLS[0] }];
  const n = 12 + Math.min(10, (G.S.pop / 1500) | 0);
  for (let k = 1; k < n; k++) {
    const r = k % 5;
    units.push({ kind: r === 2 ? 'float' : r === 4 ? 'band' : 'dancer', col: COLS[(k * 3) % COLS.length], col2: COLS[(k * 5 + 1) % COLS.length] });
  }
  parade = { path, s: Math.min(path.length - 2, units.length * GAP), units, name: streetName(path[0]) };
  st().lastParade = G.day;
  G.toast(`🎉 Parade on ${parade.name}! Look at the floats and the marching band!`, 'good');
  [392, 523, 659, 784, 659, 784].forEach((f, k) => setTimeout(() => G.beep(f, .12, 'triangle', .04), k * 140));
  return true;
}
const GAP = .55; // tiles between parade units
function posAt(s) { // world position along the parade path
  const p = parade.path, k = Math.floor(s); if (k < 0 || k >= p.length - 1) return null;
  const f = s - k, a = p[k], b = p[k + 1], N = G.N;
  const gx = (a % N) + ((b % N) - (a % N)) * f, gy = ((a / N) | 0) + (((b / N) | 0) - ((a / N) | 0)) * f;
  const h = G.map[a].h + (G.map[b].h - G.map[a].h) * f;
  return { gx, gy, x: (gx - gy) * HW, y: (gx + gy) * HH - h * G.EL };
}
function drawUnit(u, x, y, k) {
  const g = G.gfx, ctx = g.ctx, bob = Math.abs(Math.sin(G.time * 8 + k)) * 2;
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x, y + 1, 5, 2.2, 0, 0, 7); ctx.fill();
  if (u.kind === 'float') {
    g.box(x, y, .3, 7, u.col); g.stripe(x, y, .3, 5, 7, u.col2);
    ctx.fillStyle = css(u.col2); ctx.beginPath(); ctx.arc(x, y - 12 - bob, 4, 0, 7); ctx.fill(); // a big round mascot
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x - 1.4, y - 13 - bob, 1, 0, 7); ctx.arc(x + 1.4, y - 13 - bob, 1, 0, 7); ctx.fill();
    for (let q = 0; q < 3; q++) { // balloons tied to the float
      const bx = x - 6 + q * 6, by = y - 24 - q % 2 * 4 + Math.sin(G.time * 2 + q + k) * 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = .5; ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(bx, by + 3); ctx.stroke();
      ctx.fillStyle = css(COLS[(k + q) % COLS.length]); ctx.beginPath(); ctx.ellipse(bx, by, 2.4, 3, 0, 0, 7); ctx.fill();
    }
    return;
  }
  // a little person
  ctx.fillStyle = css(u.col); ctx.fillRect(x - 1.6, y - 7 - bob, 3.2, 5);
  ctx.fillStyle = '#3a3a48'; ctx.fillRect(x - 1.4, y - 2 - bob, 1.1, 2 + bob); ctx.fillRect(x + .3, y - 2 - bob, 1.1, 2 + bob);
  ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(x, y - 9 - bob, 1.8, 0, 7); ctx.fill();
  if (u.kind === 'leader') { // tall hat and baton
    ctx.fillStyle = '#222'; ctx.fillRect(x - 1.4, y - 14 - bob, 2.8, 4);
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(x + 2, y - 7 - bob); ctx.lineTo(x + 4 + Math.sin(G.time * 6) * 2, y - 13 - bob); ctx.stroke();
  } else if (u.kind === 'band') { // shiny tuba
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(x + 2.5, y - 8 - bob, 2.2, 0, 7); ctx.fill();
  } else { // dancer with a flag
    ctx.strokeStyle = '#ddd'; ctx.lineWidth = .5; ctx.beginPath(); ctx.moveTo(x + 2, y - 5 - bob); ctx.lineTo(x + 2, y - 15 - bob); ctx.stroke();
    ctx.fillStyle = css(u.col2); ctx.beginPath(); ctx.moveTo(x + 2, y - 15 - bob); ctx.lineTo(x + 6 + Math.sin(G.time * 7 + k), y - 13.5 - bob); ctx.lineTo(x + 2, y - 12 - bob); ctx.fill();
  }
}
G.on('sprites', list => {
  if (!parade) return;
  parade.units.forEach((u, k) => {
    const p = posAt(parade.s - k * GAP); if (!p) return;
    list.push({ gx: p.gx, gy: p.gy, draw: () => drawUnit(u, p.x, p.y, k) });
  });
  // confetti over the leader
  const head = posAt(Math.min(parade.s, parade.path.length - 1.01));
  if (head) list.push({ gx: head.gx, gy: head.gy, draw: () => {
    const ctx = G.gfx.ctx;
    for (let q = 0; q < 14; q++) {
      const ph = (G.time * .6 + q / 14) % 1;
      ctx.fillStyle = css(COLS[q % COLS.length]);
      ctx.fillRect(head.x + (G.hsh(q, 1, 3) - .5) * 40 + Math.sin(G.time * 3 + q) * 3, head.y - 40 + ph * 36, 2, 2);
    }
  } });
});
// cars wait for the parade to go by (it fills the whole street, both ways)
G.on('trafficGhosts', add => {
  if (!parade) return;
  const p = parade.path;
  for (let k = 0; k < parade.units.length; k++) {
    const s = parade.s - k * GAP, j = Math.floor(s); if (j < 0 || j >= p.length - 1) continue;
    add(p[j], p[j + 1], s - j, .1); add(p[j + 1], p[j], 1 - (s - j), .1);
  }
});
G.on('frame', dt => {
  if (!parade) return;
  const mult = G.speed ? Math.min(2, .6 + G.SPEEDS[G.speed] * .4) : 0;
  parade.s += dt * .9 * mult;
  if (parade.s - parade.units.length * GAP > parade.path.length) parade = null;
  else if (parade.path.some(i => !G.map[i] || G.map[i].b !== 'road')) parade = null; // road was removed
});
G.on('month', () => {
  const s = st();
  if (G.S.pop >= 1000 && !parade && G.day - s.lastParade >= 90 && Math.random() < .4) startParade();
});

// ---------------- festival ----------------
function festOn() { const f = st().fest; return f && G.day <= f.until && G.map[f.i] && G.map[f.i].b === 'park' ? f : null; }
function startFestival() {
  const parks = [];
  for (let i = 0; i < G.N * G.N; i++) if (G.map[i].b === 'park') parks.push(i);
  if (!parks.length) return false;
  const i = pick(parks), s = st();
  s.fest = { i, until: G.day + 6 + ((Math.random() * 3) | 0) }; s.lastFest = G.day;
  G.toast(`🎪 Festival in the park! Stalls, music and balloons all week. People are extra happy!`, 'good');
  G.beep(660, .1, 'triangle', .04); setTimeout(() => G.beep(990, .14, 'triangle', .04), 120);
  G.recompute(); G.updateUI();
  return true;
}
G.on('recompute', S => { if (G.ext.events && festOn()) S.happy += 4; });
G.on('month', m => {
  const s = st(), mo = m % 12;
  if (mo >= 3 && mo <= 8 && G.S.pop >= 200 && !festOn() && G.day - s.lastFest >= 60 && Math.random() < .35) startFestival();
});
G.on('day', () => { const s = G.ext.events; if (s && s.fest && !festOn()) s.fest = null; });
function drawFestival(f) {
  const g = G.gfx, ctx = g.ctx, [x, y] = G.tileXY(f.i), t = G.time;
  // bunting around the park
  const pts = [[x, y - HH - 14], [x + HW, y - 14], [x, y + HH - 14], [x - HW, y - 14]];
  for (const [px, py] of pts) { ctx.fillStyle = g.sh([120, 90, 60]); ctx.fillRect(px - .7, py, 1.4, 14); }
  for (let e = 0; e < 4; e++) {
    const [ax, ay] = pts[e], [bx, by] = pts[(e + 1) % 4];
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = .6; ctx.beginPath(); ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + 5, bx, by); ctx.stroke();
    for (let q = 1; q < 7; q++) {
      const u = q / 7, mx = ax + (bx - ax) * u, my = ay + (by - ay) * u + Math.sin(u * Math.PI) * 4.5;
      ctx.fillStyle = css(COLS[(q + e) % COLS.length]);
      ctx.beginPath(); ctx.moveTo(mx - 2, my); ctx.lineTo(mx + 2, my); ctx.lineTo(mx, my + 4); ctx.fill();
    }
  }
  // two stalls with striped roofs
  for (const [sx, sy, c] of [[x - 13, y + 3, COLS[0]], [x + 11, y + 5, COLS[2]]]) {
    g.box(sx, sy, .22, 5, [240, 230, 210]);
    ctx.fillStyle = css(c); ctx.beginPath(); ctx.moveTo(sx - 8, sy - 5); ctx.lineTo(sx, sy - 12); ctx.lineTo(sx + 8, sy - 5); ctx.lineTo(sx, sy - 1); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(sx - 3, sy - 7.5); ctx.lineTo(sx, sy - 12); ctx.lineTo(sx + 3, sy - 7.5); ctx.fill();
  }
  // balloons bobbing above
  for (let q = 0; q < 5; q++) {
    const bx = x - 10 + q * 5, by = y - 30 - (q % 2) * 6 + Math.sin(t * 2 + q) * 2;
    ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = .5; ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(bx, by + 3); ctx.stroke();
    ctx.fillStyle = css(COLS[q % COLS.length]); ctx.beginPath(); ctx.ellipse(bx, by, 3, 3.8, 0, 0, 7); ctx.fill();
  }
  if (G.light.night) { ctx.fillStyle = 'rgba(255,220,120,.18)'; ctx.beginPath(); ctx.ellipse(x, y, 30, 15, 0, 0, 7); ctx.fill(); }
}
G.on('sprites', list => {
  if (!G.ext.events) return; const f = festOn(); if (!f) return;
  const [gx, gy] = G.xy(f.i);
  list.push({ gx: gx + .49, gy: gy + .49, draw: () => drawFestival(f) });
});
G.on('infoRows', (rows, i) => { if (G.ext.events) { const f = festOn(); if (f && f.i === i) { rows.push(['Event', '🎪 Festival!']); return rows; } } });

// ---------------- fireworks ----------------
const fw = []; // particles { x, y, vx, vy, life, max, col, rocket }
let show = 0, launchT = 0; // seconds of show left
const MAXP = 700;
function fireworks() { show = Math.max(show, 9); launchT = 0; }
function queueFireworks() { st().fwDay = G.day; }
G.on('milestone', () => queueFireworks());
G.on('day', d => { if (d % 360 === 0 && d > 0) { queueFireworks(); G.toast('🎆 Happy New Year! Fireworks tonight!', 'good'); } });
function launch() {
  const list = G.S.roadList, N = G.N;
  const i = list && list.length ? list[(Math.random() * list.length) | 0] : G.idx((Math.random() * N) | 0, (Math.random() * N) | 0);
  const [x, y] = G.tileXY(i);
  if (fw.length < MAXP) fw.push({ x, y, vx: (Math.random() - .5) * 20, vy: -190 - Math.random() * 80, life: 0, max: .9 + Math.random() * .4, col: pick(COLS), rocket: true });
  G.beep(900 + Math.random() * 300, .25, 'sine', .012);
}
function burst(p) {
  const n = 36 + ((Math.random() * 20) | 0), col2 = pick(COLS), ring = Math.random() < .4;
  for (let k = 0; k < n && fw.length < MAXP; k++) {
    const a = k / n * Math.PI * 2, sp = ring ? 70 : 25 + Math.random() * 60;
    fw.push({ x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * .8, life: 0, max: 1.6 + Math.random() * 1.2, col: k % 3 ? p.col : col2 });
  }
  G.beep(120 + Math.random() * 60, .3, 'triangle', .05);
}
G.on('frame', dt => {
  const s = G.ext.events;
  if (s && s.fwDay >= 0) {
    if (G.day - s.fwDay > 2) s.fwDay = -1; // missed the night
    else if (G.light.night || !G.dayCycle) { s.fwDay = -1; fireworks(); }
  }
  if (show > 0) {
    show -= dt; launchT -= dt;
    if (launchT <= 0) { launch(); if (Math.random() < .35) launch(); launchT = .25 + Math.random() * .45; }
  }
  for (let k = fw.length - 1; k >= 0; k--) {
    const p = fw[k]; p.life += dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.rocket ? 60 : 45) * dt; p.vx *= 1 - dt * .8;
    if (p.life >= p.max) { if (p.rocket) burst(p); fw[k] = fw[fw.length - 1]; fw.pop(); }
  }
});
G.on('drawWorld', ctx => {
  if (!fw.length) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const p of fw) {
    const a = p.rocket ? 1 : Math.max(0, 1 - p.life / p.max);
    ctx.globalAlpha = a; ctx.fillStyle = css(p.col);
    if (p.rocket) { ctx.fillRect(p.x - 1, p.y - 1, 2, 5); continue; }
    ctx.beginPath(); ctx.arc(p.x, p.y, 1.2 + a * 1.4, 0, 7); ctx.fill();
  }
  ctx.restore(); ctx.globalAlpha = 1;
});

G.events = { parade: startParade, festival: startFestival, fireworks, state: () => ({ parade, show, particles: fw.length, fest: festOn() }) };

// ☰ menu: start any event now
G.ui.menuButton('🎉 Celebrate!', () => {
  const box = document.createElement('div');
  const p = document.createElement('p'); p.textContent = 'Throw a party for your city! Celebrations are free.'; box.appendChild(p);
  for (const [id, txt, fn, fail] of [
    ['evParade', '🎉 Start a parade', startParade, 'You need a longer road for a parade (at least 8 road tiles in a row).'],
    ['evFest', '🎪 Hold a park festival', startFestival, 'Build a 🌳 Park first!'],
    ['evFw', '🎆 Fireworks show', () => { fireworks(); return true; }, ''],
  ]) {
    const b = document.createElement('button'); b.className = 'big'; b.id = id; b.textContent = txt;
    b.onclick = () => { G.ui.closeModal('events'); if (!fn() && fail) G.toast(fail); };
    box.appendChild(b);
  }
  G.ui.modal('events', '🎉 Celebrate!', box);
});
})();
