// World feature: map sizes and map types (Classic, Island, Mountains, Desert, Snow), their colours,
// nicer-looking raised land, and the "too steep" building rule.
// Start screen: chips for map type and size (read through the newCityOpts filter).
// Desert cacti / oasis palms and snowy pines are drawn by hiding the core round tree crown
// (treeColor filter sets globalAlpha 0) and drawing our own tree in the 'treeDrawn' event. Callers that draw
// no 2D tree (the 3D mesh) send 'treeColorDone' so the alpha comes back.
(() => {
'use strict';

const TYPES = [
  ['classic', '🌳', 'Classic'], ['island', '🏝️', 'Island'], ['mountains', '⛰️', 'Mountains'],
  ['desert', '🏜️', 'Desert'], ['snow', '❄️', 'Snow'],
];
const SIZES = [[32, 'Small'], [48, 'Medium'], [64, 'Large'], [96, 'Huge']];
G.MAP_TYPES = TYPES; G.MAP_SIZES = SIZES;
let chosen = { size: 48, mapType: 'classic' };
let explicit = {};

// ---------- start screen ----------
const css = document.createElement('style');
css.textContent = `
  .wopt { display: flex; flex-direction: column; gap: 4px; }
  .wopt .wl { font-size: 12px; color: var(--mut); }
  .wopt .wchips { display: flex; flex-wrap: wrap; gap: 5px; }
  .wopt .wchips button { min-height: 36px; padding: 4px 9px; font-size: 13px; flex: 1 1 auto; }
`;
document.head.appendChild(css);
const box = document.createElement('div');
function renderOpts() {
  box.innerHTML =
    `<div class="wopt"><span class="wl">🗺️ Map type</span><div class="wchips">` +
    TYPES.map(([id, ic, nm]) => `<button type="button" data-wt="${id}" class="${chosen.mapType === id ? 'on' : ''}">${ic} ${nm}</button>`).join('') +
    `</div></div><div class="wopt"><span class="wl">📏 Map size</span><div class="wchips">` +
    SIZES.map(([n, nm]) => `<button type="button" data-ws="${n}" class="${chosen.size === n ? 'on' : ''}">${nm} <small>${n}×${n}</small></button>`).join('') +
    `</div></div>`;
}
box.className = 'wopts'; box.style.display = 'grid'; box.style.gap = '8px';
box.addEventListener('click', e => {
  const b = e.target && e.target.closest && e.target.closest('button'); if (!b) return;
  if (b.dataset.wt) chosen.mapType = b.dataset.wt;
  if (b.dataset.ws) chosen.size = +b.dataset.ws;
  try { localStorage.setItem(G.key('city-builder-world'), JSON.stringify(chosen)); } catch (err) { }
  renderOpts();
});
const DEFAULT = Object.assign({}, chosen);
function readChosen() { // remembered per account
  chosen = Object.assign({}, DEFAULT);
  try { const s = JSON.parse(localStorage.getItem(G.key('city-builder-world'))); if (s && SIZES.some(z => z[0] === s.size) && TYPES.some(t => t[0] === s.mapType)) chosen = s; } catch (err) { }
  renderOpts();
}
readChosen();
G.on('account', readChosen);
G.ui.startOption(box);

// remember which options the caller passed, so the start-screen choice only fills the gaps
const origNew = G.newCity;
G.newCity = (opts = {}) => { explicit = opts || {}; return origNew(opts); };
G.on('newCityOpts', opts => {
  if (!('size' in explicit)) opts.size = chosen.size;
  if (!('mapType' in explicit)) opts.mapType = chosen.mapType;
  opts.size = G.clamp(Math.round(+opts.size || 48), 16, 128);
  if (!G.mapGenerators[opts.mapType]) opts.mapType = 'classic';
  explicit = {};
  return opts;
});

// ---------- noise ----------
function makeNoise(rnd, cell) {
  const N = G.N, gw = Math.ceil(N / cell) + 2, g = new Float32Array(gw * gw);
  for (let k = 0; k < g.length; k++) g[k] = rnd();
  const ss = v => v * v * (3 - 2 * v);
  return (x, y) => {
    const fx = x / cell, fy = y / cell, x0 = fx | 0, y0 = fy | 0, tx = ss(fx - x0), ty = ss(fy - y0);
    const a = g[y0 * gw + x0], b = g[y0 * gw + x0 + 1], c = g[(y0 + 1) * gw + x0], d = g[(y0 + 1) * gw + x0 + 1];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  };
}
function fbm(rnd, cells) {
  const ns = cells.map(c => makeNoise(rnd, c));
  return (x, y) => { let v = 0, w = 0, a = 1; for (const n of ns) { v += n(x, y) * a; w += a; a *= .5; } return v / w; };
}
// keep |Δh| between 4-neighbours <= 2 (lowers the higher tile)
function smoothHeights(maxStep = 2) {
  const N = G.N, m = G.map;
  for (let pass = 0; pass < 12; pass++) {
    let changed = false;
    for (let i = 0; i < N * N; i++) {
      const t = m[i], x = i % N;
      const nb = [x < N - 1 ? i + 1 : -1, x > 0 ? i - 1 : -1, i + N < N * N ? i + N : -1, i - N];
      for (const j of nb) {
        if (j < 0) continue;
        const u = m[j];
        if (t.h - u.h > maxStep) { t.h = u.h + maxStep; changed = true; }
      }
    }
    if (!changed) break;
  }
}
G.smoothHeights = smoothHeights;
function scatterTrees(rnd, pred) { for (let i = 0; i < G.map.length; i++) { const t = G.map[i]; if (!t.water && pred(t, i % G.N, (i / G.N) | 0)) t.tree = true; } }

// ---------- generators ----------
G.mapGenerators.island = rnd => {
  const N = G.N, m = G.map, n = fbm(rnd, [N / 4, N / 8, 3]), hn = fbm(rnd, [N / 5, 4]), f = fbm(rnd, [6, 3]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = m[y * N + x], dx = (x - N / 2 + .5) / (N / 2), dy = (y - N / 2 + .5) / (N / 2);
    const d = Math.sqrt(dx * dx + dy * dy) + (n(x, y) - .5) * .55;
    if (d > .86 || x < 2 || y < 2 || x > N - 3 || y > N - 3) { t.water = true; continue; }
    const inland = G.clamp((.8 - d) * 3, 0, 1);
    t.h = Math.max(0, Math.round((hn(x, y) - .55) * 7 * inland));
    if (f(x, y) > .62 && rnd() < .7) t.tree = true; else if (rnd() < .02) t.tree = true;
  }
  // a little lagoon or two
  for (let l = 0; l < 1 + (N > 60 ? 1 : 0); l++) {
    const cx = N * (.3 + rnd() * .4), cy = N * (.3 + rnd() * .4), r = 1.5 + rnd() * 2;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.hypot(x - cx, y - cy) < r) { const t = m[y * N + x]; t.water = true; t.h = 0; }
  }
  for (const t of m) if (t.water) t.h = 0;
  smoothHeights();
};

G.mapGenerators.mountains = rnd => {
  const N = G.N, m = G.map, n = fbm(rnd, [N / 3, N / 6, N / 12, 3]), r = fbm(rnd, [N / 5, 5]), f = fbm(rnd, [7, 3]);
  const hs = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (x - N / 2 + .5) / (N / 2), dy = (y - N / 2 + .5) / (N / 2), dc = Math.sqrt(dx * dx + dy * dy);
    const ridge = 1 - Math.abs(r(x, y) - .5) * 2; // sharp ridges
    let e = n(x, y) * .65 + ridge * .45 - .55;
    e *= .35 + .85 * G.clamp((dc - .18) / .5, 0, 1); // flatter valley in the middle for the start
    hs[y * N + x] = e;
  }
  // the lowest ~5% of the valleys become lakes
  const lakeAt = Float32Array.from(hs).sort()[Math.floor(N * N * .05)];
  let lakes = 0;
  for (let i = 0; i < N * N; i++) {
    const t = m[i], e = hs[i];
    if (e <= lakeAt && e < -.05) { t.water = true; lakes++; continue; }
    t.h = G.clamp(Math.round(Math.max(0, e) * 24), 0, 6);
  }
  // make sure there are a couple of valley lakes
  if (lakes < 6) for (let l = 0; l < 2; l++) {
    const cx = N * (.25 + rnd() * .5), cy = N * (.25 + rnd() * .5), rr = 2 + rnd() * 1.5;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.hypot(x - cx, y - cy) < rr) { const t = m[y * N + x]; t.water = true; t.h = 0; }
  }
  for (const t of m) if (t.water) t.h = 0;
  smoothHeights();
  scatterTrees(rnd, (t, x, y) => (f(x, y) > .58 && rnd() < .75 && t.h < 5) || (t.h >= 1 && t.h <= 3 && rnd() < .12) || rnd() < .02);
};

G.mapGenerators.desert = rnd => {
  const N = G.N, m = G.map, dn = fbm(rnd, [N / 4, 6]);
  // dunes: gentle low hills
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = dn(x, y); m[y * N + x].h = v > .64 ? (v > .74 ? 2 : 1) : 0;
  }
  // oases
  const oases = 2 + (rnd() * 2 | 0) + (N > 60 ? 2 : 0);
  for (let o = 0; o < oases; o++) {
    const cx = 4 + rnd() * (N - 8), cy = 4 + rnd() * (N - 8), r = 1.6 + rnd() * 2;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const t = m[y * N + x], d = Math.hypot(x - cx, y - cy) + (rnd() - .5) * .8;
      if (d < r) { t.water = true; t.h = 0; } else if (d < r + 2.2) { t.h = 0; if (rnd() < .55) t.tree = true; }
    }
  }
  scatterTrees(rnd, () => rnd() < .025);
  smoothHeights();
};

G.mapGenerators.snow = (rnd, opts) => {
  G.mapGenerators.classic(rnd, opts);
  const N = G.N, n = fbm(rnd, [N / 4, N / 8]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = G.map[y * N + x]; if (t.water) continue;
    const v = n(x, y); t.h = v > .6 ? Math.min(3, Math.round((v - .55) * 12)) : 0;
  }
  smoothHeights();
};

// ---------- derived terrain info (recomputed on begin and after terraforming) ----------
let steep = new Uint8Array(0), shore = new Uint8Array(0), oasis = new Uint8Array(0);
G.world = {};
G.world.isSteep = i => steep[i] > 1;
G.world.refresh = () => {
  const N = G.N, m = G.map, len = N * N;
  if (steep.length !== len) { steep = new Uint8Array(len); shore = new Uint8Array(len); oasis = new Uint8Array(len); }
  steep.fill(0); shore.fill(0); oasis.fill(0);
  for (let i = 0; i < len; i++) {
    const t = m[i], x = i % N, y = (i / N) | 0;
    let d = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy; if (!G.inb(xx, yy)) continue;
      const u = m[yy * N + xx]; d = Math.max(d, Math.abs(u.h - t.h));
    }
    steep[i] = d;
    if (t.water) {
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx, yy = y + dy; if (!G.inb(xx, yy)) continue;
        const j = yy * N + xx; if (m[j].water) continue;
        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) shore[j] = 1;
        oasis[j] = 1;
      }
    }
  }
};
G.on('begin', G.world.refresh);
G.on('allocMaps', () => { steep = new Uint8Array(0); });
G.on('built', (i, id) => { if (G.TOOL[id] && G.TOOL[id].cat === 'land') G.world.refresh(); });

// ---------- colours ----------
const type = () => (G.opts && G.opts.mapType) || 'classic';
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
G.on('groundColor', (g, t, i) => {
  const ty = type(), v = t.v || 0;
  if (ty === 'desert') g = [222 + v * 14, 192 + v * 12, 128 + v * 8];
  else if (ty === 'snow') g = [228 + v * 12, 234 + v * 10, 244 + v * 6];
  else if (ty === 'island' && shore[i] && !t.h) g = [234, 214, 160];
  else if (shore[i] && !t.h && ty === 'classic' && v > .75) g = [214, 200, 150];
  if (t.h) {
    // altitude ramp: higher = lighter, then olive, rock and finally snowy peaks
    const h = t.h;
    g = mix(g, [255, 255, 255], Math.min(.2, h * .04));
    if (ty !== 'desert' && ty !== 'snow') {
      if (h >= 3) g = mix(g, [150, 152, 104], h === 3 ? .3 : .45);
      if (h >= 4) g = mix(g, [156, 146, 132], h === 4 ? .45 : .2);
    }
    if (steep[i] >= 2) g = mix(g, ty === 'desert' ? [190, 140, 100] : [146, 140, 132], .55);
    if (h >= 6 && ty !== 'desert') g = mix(g, [246, 249, 255], .9);
    else if (h === 5 && ty !== 'desert') g = mix(g, [210, 212, 214], .4);
  }
  return g;
});
G.on('cliffColor', (c, t) => {
  const ty = type();
  if (ty === 'desert') return [196, 150, 96];
  if (ty === 'snow') return [150, 160, 175];
  if (t && (t.h >= 3 || ty === 'mountains')) return t.h >= 3 ? [124, 116, 108] : [138, 112, 84];
  return c;
});
G.on('waterColor', (c, t, i) => {
  const ty = type();
  if (ty === 'snow') return [172, 210, 235];
  if (ty === 'desert') return [60, 178, 190];
  if (ty === 'island') return [40, 150, 205];
  return c;
});
G.on('skyColor', s => type() === 'snow' ? [Math.min(255, s[0] + 18), Math.min(255, s[1] + 14), Math.min(255, s[2] + 10)] : undefined);

// ---------- special trees: cacti, palms, pines ----------
// tree(x,y,s,seed): tile gx = floor(seed/131), gy ≈ seed % 131 (approximate is fine for picking a style)
let hidden = false, style = '', alphaBefore = 1;
// Put the 2D alpha back if a tree was hidden but never drawn (the 3D mesh asks for tree colours without drawing).
function unhide() { if (hidden) { hidden = false; G.ctx.globalAlpha = alphaBefore; } }
function treeStyle(seed) {
  const ty = type();
  if (ty === 'snow') return 'snowpine';
  if (ty === 'desert') {
    const gx = Math.floor(seed / 131), gy = seed - gx * 131;
    return G.inb(gx, gy) && oasis[gy * G.N + gx] ? 'palm' : 'cactus';
  }
  if (ty === 'mountains') {
    const gx = Math.floor(seed / 131), gy = seed - gx * 131;
    const t = G.inb(gx, gy) && G.map[gy * G.N + gx];
    if (t && t.h >= 4) return 'snowpine';
    return G.hsh(seed, 3, 9) < .55 ? 'pine' : '';
  }
  return '';
}
G.on('treeColor', (c, seed) => {
  unhide();
  style = treeStyle(seed);
  if (style) { hidden = true; alphaBefore = G.ctx.globalAlpha; G.ctx.globalAlpha = 0; }
  return c;
});
G.on('treeColorDone', unhide); // sent by callers that took the colour but draw no 2D tree
G.on('treeDrawn', (x, y, s, seed) => {
  if (!hidden) return;
  hidden = false; G.ctx.globalAlpha = alphaBefore;
  const { ctx, sh } = G.gfx;
  if (style === 'cactus') {
    const g = [70, 140, 70];
    ctx.fillStyle = sh(g, .9); rr(ctx, x - 1.8 * s, y - 13 * s, 3.6 * s, 13 * s, 1.8 * s);
    ctx.fillStyle = sh(g, .8); rr(ctx, x - 6 * s, y - 10 * s, 2.6 * s, 6 * s, 1.3 * s); rr(ctx, x - 6 * s, y - 5.5 * s, 5 * s, 2.4 * s, 1.2 * s);
    ctx.fillStyle = sh(g, 1); rr(ctx, x + 3.4 * s, y - 12 * s, 2.6 * s, 6 * s, 1.3 * s); rr(ctx, x + 1, y - 7.5 * s, 5 * s, 2.4 * s, 1.2 * s);
    if (G.hsh(seed, 5, 1) < .3) { ctx.fillStyle = '#ff7ab8'; ctx.beginPath(); ctx.arc(x, y - 13.5 * s, 1.3 * s, 0, 7); ctx.fill(); }
  } else if (style === 'palm') {
    ctx.strokeStyle = sh([140, 100, 60]); ctx.lineWidth = 1.8 * s; ctx.beginPath();
    ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 3 * s, y - 8 * s, x + 2 * s, y - 15 * s); ctx.stroke();
    const tx = x + 2 * s, ty = y - 15 * s;
    ctx.fillStyle = sh([60, 160, 70]);
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * Math.PI * 2 + seed;
      ctx.beginPath(); ctx.ellipse(tx + Math.cos(a) * 4 * s, ty + Math.sin(a) * 2 * s + 1, 5 * s, 1.6 * s, a, 0, 7); ctx.fill();
    }
  } else { // pine / snowpine
    const snow = style === 'snowpine', g = snow ? [52, 100, 78] : [44, 110, 64];
    for (let k = 0; k < 3; k++) {
      const by = y - 3 * s - k * 4.5 * s, w = (6 - k * 1.5) * s;
      ctx.fillStyle = sh(g, .85 + k * .08);
      ctx.beginPath(); ctx.moveTo(x - w, by); ctx.lineTo(x + w, by); ctx.lineTo(x, by - 7 * s); ctx.closePath(); ctx.fill();
      if (snow) {
        ctx.fillStyle = sh([245, 248, 255]);
        ctx.beginPath(); ctx.moveTo(x - w * .45, by - 3.9 * s); ctx.lineTo(x + w * .45, by - 3.9 * s); ctx.lineTo(x, by - 7 * s); ctx.closePath(); ctx.fill();
      }
    }
  }
});
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.fill();
}

// ---------- building rules on hills ----------
G.on('canPlace', (r, i, toolId) => {
  if (!r || !r.ok || i < 0) return r;
  if ((toolId === 'road' || G.isZone(toolId)) && steep[i] > 1 && !G.map[i].water)
    return { ok: false, reason: '⛰️ Too steep to build here! Use the Level tool in ⛰️ Land to flatten it first.' };
  return r;
});
G.on('infoRows', (rows, i) => { if (steep[i] > 1 && !G.map[i].water) rows.push(['Slope', '⛰️ Steep']); return rows; });
G.on('welcomeText', s => {
  const ty = type();
  const extra = { island: ' 🏝️ An island paradise!', mountains: ' ⛰️ Mountains all around — build in the valleys.', desert: ' 🏜️ Sunny desert with cool oases.', snow: ' ❄️ A snowy wonderland!' }[ty];
  return extra ? s + extra : s;
});
})();
