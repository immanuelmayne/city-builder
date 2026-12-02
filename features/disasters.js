// Hospital + Lucky Surprises.
// (This file was planned for disasters; by request it now only holds friendly things: nothing here ever
//  destroys anything or takes money away.)
//   🏥 Hospital: 2×2 service building, build cost only (no upkeep). Its 'health' coverage raises land value
//      and happiness a little and helps nearby zones grow back faster. Inspect shows a Health row.
//   🍀 Lucky Surprises: now and then something nice happens: a friendly visitor donates money, a neighbour
//      town sends a gift, a kite festival or hot-air balloons fill the sky and make people happier for a week.
//      ☰ menu "🍀 Lucky Surprises" toggles them (saved per city) and can launch kites / balloons for fun.
// State: G.ext.lucky = { on, last, kiteUntil, balloonUntil, n }
// Test API: G.lucky.surprise(kind)  kind: 'donation' | 'gift' | 'kites' | 'balloons'
(() => {
'use strict';
const { HW, HH } = G;

// ---------------- Hospital ----------------
G.registerBuilding('hospital', {
  name: 'Hospital', icon: '🏥', size: 2, cost: 800, upkeep: 0, power: 6, water: 4, cover: 'health', radius: 9,
  desc: 'Keeps people healthy: nearby homes are happier, land is worth more and neighbourhoods grow back faster. No monthly cost!',
  tool: { cat: 'service', tip: 'Keeps people healthy and happy nearby. Neighbourhoods grow faster. No monthly cost!' },
  ground: [170, 200, 170],
  draw(t, x, y, gx, gy) {
    const g = G.gfx, ctx = g.ctx, seed = gx * 131 + gy;
    // little lawn path + ambulance bay
    g.poly(g.diamond(x + 14, y + 12, .42), g.sh([150, 150, 155]));
    // back wing
    g.box(x - 6, y - 4, 1.05, 22, [236, 240, 246]);
    g.wins(x - 6, y - 4, 1.05, 22, 2, 6.5, 4, seed, [140, 190, 230]);
    // main tower
    g.box(x + 4, y + 2, .82, 40, [248, 250, 252]);
    g.stripe(x + 4, y + 2, .82, 2, 6, [70, 150, 210]);
    g.wins(x + 4, y + 2, .82, 40, 8, 7, 3, seed + 5, [140, 190, 230]);
    // roof helipad
    const ry = y + 2 - 40;
    ctx.fillStyle = g.sh([90, 160, 110]); ctx.beginPath(); ctx.ellipse(x + 4, ry, 15, 7.5, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = g.sh([255, 255, 255]); ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x + 4, ry, 10, 5, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = g.sh([255, 255, 255]); ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('H', x + 4, ry + 3);
    // big red cross sign on the front-left face
    const cx = x - 9, cy = y - 12, lit = G.light.night;
    ctx.fillStyle = lit ? '#ffffff' : g.sh([255, 255, 255]); ctx.fillRect(cx - 7, cy - 7, 14, 14);
    ctx.fillStyle = lit ? '#ff4b4b' : g.sh([225, 40, 45]);
    ctx.fillRect(cx - 2, cy - 5.5, 4, 11); ctx.fillRect(cx - 5.5, cy - 2, 11, 4);
    if (lit) { ctx.fillStyle = 'rgba(255,80,80,.18)'; ctx.beginPath(); ctx.arc(cx, cy, 14, 0, 7); ctx.fill(); }
    // ambulance (lights blink)
    const ax = x + 18, ay = y + 13;
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(ax, ay + 1, 7, 3, 0, 0, 7); ctx.fill();
    g.box(ax, ay, .2, 6, [250, 250, 250]); g.stripe(ax, ay, .2, 2, 3, [220, 50, 50]);
    ctx.fillStyle = (G.time * 3 % 1) < .5 ? '#ff3030' : '#3a7bff'; ctx.fillRect(ax - 1.5, ay - 10, 3, 2);
    // a small tree by the door
    g.tree(x - 22, y + 10, .7, seed + 9);
  },
});

G.on('landValue', des => {
  const h = G.cov.health; if (!h) return;
  for (let i = 0; i < des.length; i++) if (h[i]) des[i] = Math.min(1, des[i] + .06);
});
G.on('recompute', S => { if (S.counts.hospital) S.happy += Math.min(4, 2 * S.counts.hospital); });
G.on('growChance', (p, t, i) => G.cov.health && G.cov.health[i] ? p * 1.35 : undefined);
G.on('infoRows', (rows, i) => {
  if (!G.cov.health) return;
  rows.push(['Health', G.cov.health[i] ? '🏥 Hospital nearby' : '· no hospital']);
  return rows;
});
G.on('advisorTips', tips => {
  if (G.S.pop > 1500 && !G.S.counts.hospital) tips.push(['hospital', '🏥 A Hospital keeps people healthy and happy. It costs nothing each month!']);
});

// ---------------- Lucky Surprises ----------------
const st = () => G.ext.lucky;
const fresh = () => ({ on: true, last: G.day || 0, kiteUntil: -1, balloonUntil: -1, n: 0 });
G.on('newCity', () => { G.ext.lucky = fresh(); });
G.on('load', () => { if (!G.ext.lucky) G.ext.lucky = fresh(); });
const ensure = () => { if (!G.ext.lucky) G.ext.lucky = fresh(); return G.ext.lucky; };

const kiteOn = () => st() && G.day <= st().kiteUntil;
const balloonOn = () => st() && G.day <= st().balloonUntil;
G.on('recompute', S => {
  if (!st()) return;
  if (kiteOn()) S.happy += 5;
  if (balloonOn()) S.happy += 4;
});

function cityTile() { // a random built tile (to show a floating text there), or the map centre
  const list = G.S.roadList;
  if (list && list.length) return list[(Math.random() * list.length) | 0];
  return G.idx(G.N >> 1, G.N >> 1);
}
function chime() { [523, 659, 784, 1047].forEach((f, k) => setTimeout(() => G.beep(f, .14, 'triangle', .045), k * 110)); }

const VISITORS = ['A friendly traveller', 'A kind old sailor', 'A famous painter', 'A happy astronaut', 'A travelling circus', 'A big-hearted inventor'];
const TOWNS = ['Sunnyvale', 'Puddleton', 'Maple Hill', 'Bubbleford', 'Starfall', 'Honeybrook'];
const GIFTS = [['🍎', 'a cart of apples'], ['🎁', 'a big present'], ['🌷', 'a truck of tulips'], ['🧁', 'a mountain of cupcakes']];

function surprise(kind) {
  const s = ensure(), pop = G.S.pop;
  const pick = a => a[(Math.random() * a.length) | 0];
  s.last = G.day; s.n++;
  if (kind === 'donation') {
    const amt = Math.round(Math.min(3000, 400 + pop * .15) / 50) * 50;
    G.earn(amt, cityTile(), `+$${G.fmt(amt)} 💝`);
    G.toast(`💝 ${pick(VISITORS)} loved ${G.cityName} and donated $${G.fmt(amt)}!`, 'good');
  } else if (kind === 'gift') {
    const amt = Math.round(Math.min(2000, 250 + pop * .1) / 50) * 50, g = pick(GIFTS);
    G.earn(amt, cityTile(), `${g[0]} +$${G.fmt(amt)}`);
    G.toast(`${g[0]} Our neighbours in ${pick(TOWNS)} sent ${g[1]} and $${G.fmt(amt)}!`, 'good');
  } else if (kind === 'kites') {
    s.kiteUntil = G.day + 7;
    G.toast('🪁 Kite festival! Colourful kites fill the sky and everyone is happier this week.', 'good');
  } else if (kind === 'balloons') {
    s.balloonUntil = G.day + 6;
    G.toast('🎈 Hot-air balloons are floating over the city! People are smiling all week.', 'good');
  } else return false;
  chime(); G.recompute(); G.updateUI();
  return true;
}
G.lucky = { surprise, kiteOn, balloonOn };

G.on('month', () => {
  const s = st(); if (!s || !s.on || G.S.pop < 100) return;
  if (G.day - s.last < 90 || Math.random() > .3) return;
  const r = Math.random();
  surprise(r < .3 ? 'donation' : r < .55 ? 'gift' : r < .8 ? 'kites' : 'balloons');
});

// sky art: kites and balloons drift over the city (world coords, cheap: a handful of shapes)
const KCOL = ['#ff5a5f', '#ffb400', '#3ec1d3', '#8f6bff', '#52d273', '#ff7ac6'];
G.on('drawWorld', ctx => {
  if (!st()) return;
  const N = G.N, t = G.time;
  if (kiteOn()) {
    for (let k = 0; k < 9; k++) {
      const ax = (G.hsh(k, 1, 2) - .5) * N * HW * 1.3, ay = (G.hsh(k, 3, 4) * .9 + .05) * N * HH * 2;
      const kx = ax + Math.sin(t * .7 + k) * 14, ky = ay - 120 - Math.sin(t * 1.1 + k * 2) * 8;
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = .7; ctx.beginPath(); ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(ax + 20, ay - 60, kx, ky + 10); ctx.stroke();
      ctx.save(); ctx.translate(kx, ky); ctx.rotate(Math.sin(t * 1.3 + k) * .25);
      ctx.fillStyle = KCOL[k % KCOL.length];
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(8, 0); ctx.lineTo(0, 12); ctx.lineTo(-8, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(8, 0); ctx.lineTo(0, 0); ctx.fill();
      ctx.strokeStyle = KCOL[(k + 2) % KCOL.length]; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, 12);
      for (let q = 1; q <= 4; q++) ctx.lineTo(Math.sin(t * 4 + q + k) * 3, 12 + q * 5); ctx.stroke();
      ctx.restore();
    }
  }
  if (balloonOn()) {
    const W = N * HW * 2.4;
    for (let k = 0; k < 6; k++) {
      const bx = ((t * 6 + G.hsh(k, 5, 6) * W) % W) - W / 2, by = (G.hsh(k, 7, 8) * .8 + .1) * N * HH * 2 - 170 + Math.sin(t * .8 + k) * 6;
      const c1 = KCOL[k % KCOL.length], c2 = KCOL[(k + 3) % KCOL.length];
      ctx.fillStyle = c1; ctx.beginPath(); ctx.arc(bx, by, 14, 0, 7); ctx.fill();
      ctx.fillStyle = c2; ctx.beginPath(); ctx.ellipse(bx, by, 5, 14, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.beginPath(); ctx.arc(bx - 5, by - 5, 4, 0, 7); ctx.fill();
      ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = .8; ctx.beginPath();
      ctx.moveTo(bx - 9, by + 10); ctx.lineTo(bx - 3, by + 22); ctx.moveTo(bx + 9, by + 10); ctx.lineTo(bx + 3, by + 22); ctx.stroke();
      ctx.fillStyle = '#9b6b3b'; ctx.fillRect(bx - 4, by + 21, 8, 6);
    }
  }
});

// ☰ menu window
function openWin() {
  const s = ensure();
  const box = document.createElement('div');
  const p = document.createElement('p');
  p.textContent = 'Sometimes nice things happen to your city: visitors bring gifts, and kites or balloons fill the sky. Surprises are always good!';
  box.appendChild(p);
  const tog = document.createElement('button'); tog.className = 'big' + (s.on ? ' on' : ''); tog.id = 'luckyToggle';
  const label = () => { tog.textContent = s.on ? '🍀 Lucky Surprises: ON' : '🍀 Lucky Surprises: OFF'; tog.className = 'big' + (s.on ? ' on' : ''); };
  label();
  tog.onclick = () => { s.on = !s.on; label(); G.save(); };
  box.appendChild(tog);
  for (const [id, txt, kind] of [['luckyKites', '🪁 Fly kites now!', 'kites'], ['luckyBalloons', '🎈 Call the hot-air balloons!', 'balloons']]) {
    const b = document.createElement('button'); b.className = 'big'; b.id = id; b.textContent = txt;
    b.onclick = () => { G.ui.closeModal('lucky'); surprise(kind); };
    box.appendChild(b);
  }
  G.ui.modal('lucky', '🍀 Lucky Surprises', box);
}
G.ui.menuButton('🍀 Lucky Surprises', openWin);
G.lucky.openWin = openWin;
})();
