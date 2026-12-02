// Land feature: you start owning the middle of the map and buy more land plot by plot (🗺️ Buy Land),
// plus terraforming tools (raise, lower, level, dig water, fill water) and an Ownership overlay.
// All prices are one-time; nothing here costs money every month.
// State: G.ext.land = { ps: plot size, o: plot grid offset, bought: plots bought }. Ownership itself is G.owned (saved by the core).
(() => {
'use strict';
const PS = 8, MAXH = 8;
const L = () => G.ext.land || (G.ext.land = defaults());
function defaults() {
  const N = G.N, k = Math.max(1, Math.round(N * .67 / PS)), S = Math.min(N, k * PS), start = Math.floor((N - S) / 2);
  return { ps: PS, o: start % PS, bought: 0, start, S };
}

// ---------- plots ----------
const plotX = x => { const l = L(); return Math.floor((x - l.o) / l.ps) + (l.o ? 1 : 0); };
function plotBounds(px, py) {
  const l = L(), sh = l.o ? 1 : 0, N = G.N;
  const x0 = Math.max(0, (px - sh) * l.ps + l.o), y0 = Math.max(0, (py - sh) * l.ps + l.o);
  const x1 = Math.min(N - 1, (px - sh + 1) * l.ps + l.o - 1), y1 = Math.min(N - 1, (py - sh + 1) * l.ps + l.o - 1);
  return { x0, y0, x1, y1 };
}
function plotAt(i) { const [x, y] = G.xy(i); return [plotX(x), plotX(y)]; }
function plotInfo(i) {
  const [px, py] = plotAt(i), b = plotBounds(px, py), N = G.N;
  let unowned = 0, water = 0, flat = 0, touches = false;
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) {
    const j = y * N + x; if (G.owned[j]) continue;
    unowned++; const t = G.map[j];
    if (t.water) water++; else if (!(G.world && G.world.isSteep(j))) flat++;
  }
  // touches owned land outside the plot (4-neighbours along the border)
  for (let y = b.y0; y <= b.y1 && !touches; y++) for (let x = b.x0; x <= b.x1; x++) {
    if (x !== b.x0 && x !== b.x1 && y !== b.y0 && y !== b.y1) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy;
      if (G.inb(xx, yy) && (xx < b.x0 || xx > b.x1 || yy < b.y0 || yy > b.y1) && G.owned[yy * N + xx]) { touches = true; break; }
    }
    if (touches) break;
  }
  const cnt = Math.max(1, unowned);
  const q = .6 + .6 * (flat / cnt) + (water ? .25 : 0);
  const price = Math.max(200, Math.round((1000 + 500 * L().bought) * q * (cnt / 64) / 50) * 50);
  return { px, py, b, unowned, touches, price };
}
G.land = { plotInfo, plotBounds, plotAt };

// which plots can be bought right now (for the overlay), rebuilt when ownership changes
let buyable = new Map(), full = true;
function refreshPlots() {
  buyable = new Map(); full = G.owned.every(v => v);
  if (full) return;
  const N = G.N, P = plotX(N - 1);
  for (let py = 0; py <= P; py++) for (let px = 0; px <= P; px++) {
    const b = plotBounds(px, py); if (b.x0 > b.x1 || b.y0 > b.y1) continue;
    const info = plotInfo(b.y0 * N + b.x0);
    if (info.unowned && info.touches) buyable.set(py * 1000 + px, info.price);
  }
}
G.land.refresh = refreshPlots;

// ---------- new cities / old saves ----------
G.on('newCity', opts => {
  G.ext.land = defaults();
  const l = G.ext.land, N = G.N;
  if ((opts.scenario && !opts.startLand) || opts.allLand || N < 24) return; // scenarios keep everything owned
  G.owned.fill(0);
  for (let y = l.start; y < l.start + l.S; y++) for (let x = l.start; x < l.start + l.S; x++) G.owned[y * N + x] = 1;
});
G.on('load', () => { if (!G.ext.land || !G.ext.land.ps) G.ext.land = defaults(); });
G.on('begin', refreshPlots);

// ---------- buy land tool ----------
let effects = [];
G.registerTool({
  id: 'buyland', icon: '🗺️', name: 'Buy Land', cat: 'land',
  tip: 'Buy a plot of land next to land you own. Prices go up a bit with every plot.',
  canPlace(i) {
    if (G.owned[i]) return { ok: false, reason: '', quiet: true };
    const p = plotInfo(i);
    if (!p.touches) return { ok: false, reason: '🗺️ You can only buy land next to land you already own.', cost: p.price };
    return { ok: true, cost: p.price };
  },
  apply(i, dragging, cost) {
    const p = plotInfo(i), N = G.N; let n = 0;
    for (let y = p.b.y0; y <= p.b.y1; y++) for (let x = p.b.x0; x <= p.b.x1; x++) if (!G.owned[y * N + x]) { G.owned[y * N + x] = 1; n++; }
    L().bought++;
    const cx = Math.round((p.b.x0 + p.b.x1) / 2), cy = Math.round((p.b.y0 + p.b.y1) / 2);
    G.floatText(cy * N + cx, `🗺️ +${n} tiles!`, '#ffe066');
    G.toast(`🎉 New land! ${n} more tiles for ${G.cityName} (−$${G.fmt(cost)})`, 'good');
    G.moneyPop(`🗺️ Land −$${G.fmt(cost)}`, false);
    [523, 659, 784, 1047].forEach((f, k) => setTimeout(() => G.beep(f, .14, 'triangle', .05), k * 90));
    effects.push({ b: p.b, t: 0 });
    refreshPlots();
    return true;
  },
});

// hover: whole plot outline + price
G.on('drawPreview', (ctx, i, ok) => {
  if (G.tool !== 'buyland' || G.owned[i]) return;
  const p = plotInfo(i), z = G.cam.z, { diamond, outline } = G.gfx;
  const N = G.N, col = p.touches ? (G.money >= p.price ? '255,224,90' : '255,150,80') : '255,90,90';
  for (let y = p.b.y0; y <= p.b.y1; y++) for (let x = p.b.x0; x <= p.b.x1; x++) {
    const j = y * N + x, [tx, ty] = G.tileXY(j);
    outline(diamond(tx, ty, 1), null, `rgba(${col},${G.owned[j] ? .05 : .22})`);
  }
  drawPlotBorder(ctx, p.b, `rgba(${col},.95)`, 2.5 / z);
  const cx = (p.b.x0 + p.b.x1) / 2, cy = (p.b.y0 + p.b.y1) / 2, wx = (cx - cy) * G.HW, wy = (cx + cy) * G.HH - 40;
  const label = p.touches ? `🗺️ $${G.fmt(p.price)}` : '🔒 Not next to your land';
  ctx.font = `bold ${Math.round(15 / Math.max(.5, z))}px system-ui, sans-serif`; ctx.textAlign = 'center';
  ctx.lineWidth = 4 / Math.max(.5, z); ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.strokeText(label, wx, wy);
  ctx.fillStyle = `rgb(${col})`; ctx.fillText(label, wx, wy);
});
function drawPlotBorder(ctx, b, stroke, lw) { // outer edges of the plot's border tiles, each at its own height
  const { HW, HH } = G, N = G.N;
  ctx.beginPath();
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) {
    if (x !== b.x0 && x !== b.x1 && y !== b.y0 && y !== b.y1) continue;
    const [cx, cy] = G.tileXY(y * N + x);
    if (x === b.x1) { ctx.moveTo(cx + HW, cy); ctx.lineTo(cx, cy + HH); }
    if (x === b.x0) { ctx.moveTo(cx - HW, cy); ctx.lineTo(cx, cy - HH); }
    if (y === b.y1) { ctx.moveTo(cx, cy + HH); ctx.lineTo(cx - HW, cy); }
    if (y === b.y0) { ctx.moveTo(cx, cy - HH); ctx.lineTo(cx + HW, cy); }
  }
  ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.stroke(); ctx.lineCap = 'butt';
}
// celebration glow after buying
G.on('drawWorld', ctx => {
  if (!effects.length) return;
  effects = effects.filter(e => {
    e.t += 1 / 60; if (e.t > 1.6) return false;
    const a = 1 - e.t / 1.6;
    drawPlotBorder(ctx, e.b, `rgba(255,236,120,${a})`, (3 + e.t * 6) / G.cam.z);
    return true;
  });
});

// a gentle golden line along the edge of your land
G.on('drawTileAfter', (t, x, y, gx, gy, i) => {
  if (full || !G.owned[i] || G.cam.z < .35 || (G.photo && G.photo.active)) return;
  const N = G.N, o = G.owned, { HW, HH } = G, ctx = G.ctx;
  const nx = gx < N - 1 && !o[i + 1], px = gx > 0 && !o[i - 1], ny = gy < N - 1 && !o[i + N], py = gy > 0 && !o[i - N];
  if (!(nx || px || ny || py)) return;
  ctx.strokeStyle = 'rgba(255,226,120,.75)'; ctx.lineWidth = 1.6 / G.cam.z; ctx.beginPath();
  if (nx) { ctx.moveTo(x + HW, y); ctx.lineTo(x, y + HH); }
  if (px) { ctx.moveTo(x - HW, y); ctx.lineTo(x, y - HH); }
  if (ny) { ctx.moveTo(x, y + HH); ctx.lineTo(x - HW, y); }
  if (py) { ctx.moveTo(x, y - HH); ctx.lineTo(x + HW, y); }
  ctx.stroke();
});

G.registerOverlay({ id: 'owned', label: '🗺️ Ownership', color: i => {
  if (G.owned[i]) return 'rgba(80,220,120,.22)';
  const [px, py] = plotAt(i);
  return buyable.has(py * 1000 + px) ? 'rgba(255,210,60,.45)' : 'rgba(255,80,80,.28)';
} });
G.on('infoRows', (rows, i) => {
  if (!G.owned[i]) { const p = plotInfo(i); rows.push(['Plot price', p.touches ? '$' + G.fmt(p.price) : 'Buy nearer land first']); }
  return rows;
});
G.on('advisorTips', tips => {
  if (full || G.money < 3000) return;
  let free = 0; for (let i = 0; i < G.N * G.N; i++) if (G.owned[i] && !G.map[i].b && !G.map[i].water) free++;
  if (free < 40) tips.push(['land', '🗺️ Running out of room? Use 🗺️ Buy Land in the ⛰️ Land tools to grow your city.']);
});

// ---------- terraforming ----------
// Change tile i to height `target`, nudging neighbours so no two neighbours differ by more than 2.
function editable(j) { const t = G.map[j]; return G.owned[j] && !t.b && !t.water; }
function why(j) {
  const t = G.map[j];
  if (!G.owned[j]) return "That would change land you don't own.";
  if (t.water) return 'Too close to water for that.';
  return 'A building or road is in the way. Bulldoze 🚜 it first.';
}
function terra(i, target) {
  const N = G.N, nh = new Map([[i, target]]), q = [i];
  while (q.length) {
    const j = q.shift(), hj = nh.get(j), x = j % N, y = (j / N) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy; if (!G.inb(xx, yy)) continue;
      const k = yy * N + xx, cur = nh.has(k) ? nh.get(k) : G.map[k].h;
      const want = G.clamp(cur, hj - 2, hj + 2);
      if (want === cur) continue;
      if (!editable(k)) return { ok: false, reason: why(k) };
      nh.set(k, want); q.push(k);
      if (nh.size > 40) return { ok: false, reason: 'That is too big a change in one go. Try smaller steps.' };
    }
  }
  return { ok: true, changes: [...nh] };
}
function base(i) {
  if (!G.owned[i]) return { ok: false, reason: "You don't own this land yet. Buy it with 🗺️ Buy Land." };
  const t = G.map[i];
  if (t.b) return { ok: false, reason: 'Something is built here. Bulldoze 🚜 it first.' };
  return null;
}
let levelTarget = 0, dragNow = false;
G.on('pointerTool', (i, sx, sy, dragging) => {
  dragNow = !!dragging;
  if (G.tool === 'level' && !dragging && i >= 0) levelTarget = G.map[i].h;
  return false;
});
function heightTool(id, icon, name, price, tip, targetOf) {
  G.registerTool({ id, icon, name, cat: 'land', drag: 1, cost: price, tip,
    canPlace(i) {
      const b = base(i); if (b) return b;
      const t = G.map[i]; if (t.water) return { ok: false, reason: '💧 Fill the water first.' };
      const tg = targetOf(t, i);
      if (tg === null || tg === t.h) return { ok: false, reason: '', quiet: true };
      const r = terra(i, tg);
      return r.ok ? { ok: true, cost: price * r.changes.length } : r;
    },
    apply(i) {
      const t = G.map[i], r = terra(i, targetOf(t, i)); if (!r.ok) return false;
      for (const [j, h] of r.changes) G.map[j].h = h;
      return true;
    } });
}
heightTool('raise', '⛰️', 'Raise land', 40, 'Make the ground higher. Drag to raise lots of tiles.', t => t.h < MAXH ? t.h + 1 : null);
heightTool('lower', '⛏️', 'Lower land', 40, 'Make the ground lower. Drag to dig down a hill.', t => t.h > 0 ? t.h - 1 : null);
heightTool('level', '🟫', 'Level land', 30, 'Flatten land to the height where you start dragging. Tap a bump to smooth it.', (t, i) => {
  if (dragNow || t.h !== levelTarget) return levelTarget;
  // a single tap: smooth towards the neighbours' average height
  const N = G.N, x = i % N, y = (i / N) | 0; let s = 0, n = 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (G.inb(x + dx, y + dy)) { s += G.map[(y + dy) * N + x + dx].h; n++; }
  return n ? Math.round(s / n) : null;
});
G.registerTool({ id: 'dig', icon: '💧', name: 'Dig water', cat: 'land', drag: 1, cost: 60, tip: 'Dig a pond or a canal on low, flat land.',
  canPlace(i) {
    const b = base(i); if (b) return b;
    const t = G.map[i]; if (t.water) return { ok: false, reason: '', quiet: true };
    if (t.h > 0) return { ok: false, reason: '⛏️ Lower the land to the bottom first, then dig water.' };
    return { ok: true, cost: 60 };
  },
  apply(i) { const t = G.map[i]; t.water = true; t.tree = false; t.h = 0; G.beep(300, .08, 'sine', .04); return true; } });
G.registerTool({ id: 'fill', icon: '🏝️', name: 'Fill water', cat: 'land', drag: 1, cost: 80, tip: 'Turn water into dry land you can build on.',
  canPlace(i) {
    const b = base(i); if (b) return b;
    if (!G.map[i].water) return { ok: false, reason: '', quiet: true };
    return { ok: true, cost: 80 };
  },
  apply(i) { const t = G.map[i]; t.water = false; t.h = 0; return true; } });
})();
