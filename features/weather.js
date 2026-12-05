// Weather and seasons (gentle only: clear, cloudy, rain, snow, rainbow; no storms or lightning).
//   Seasons follow the month (Dec–Feb winter, Mar–May spring, Jun–Aug summer, Sep–Nov autumn) and blend smoothly:
//   grass via the groundColor filter, trees via treeColor (spring blossom, autumn gold/red, winter frost), snow caps on
//   trees, icy lakes in deep winter, wet roads after rain. Map types: 'desert' never snows and barely changes;
//   'snow' looks wintry most of the year.
//   Weather is planned a week ahead (so the forecast is honest). Rain falls as screen-space streaks, snow as flakes,
//   clouds dim the light a little and cast drifting shadows, and a rainbow appears after rain in daytime.
//   Top-bar button shows season + weather; click it for a forecast (and "weather wishes" to change it for fun).
//   Rain and snow make fires less likely.
// State: G.ext.weather = { q: [[kind, days], ...] (q[0] is now), rainbow: day the rainbow lasts until, wet }
// API: G.weather = { now(), season(), set(kind, days), forecast(n) }
(() => {
'use strict';
const { HW, HH } = G;
const KINDS = { clear: ['☀️', 'Sunny'], cloudy: ['⛅', 'Cloudy'], rain: ['🌧️', 'Rain'], snow: ['🌨️', 'Snow'] };
const SEASONS = [['❄️', 'Winter'], ['🌸', 'Spring'], ['🌻', 'Summer'], ['🍂', 'Autumn']];
const mapType = () => (G.opts && G.opts.mapType) || 'classic';

// ---------- seasons ----------
const monthOf = d => Math.floor(d / 30) % 12;
const seasonOf = d => [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 0][monthOf(d)];
// per-month look: [green tint weight, autumn weight, snow cover, blossom]
const LOOK = [
  [0, 0, .85, 0], [0, 0, .65, 0], [.15, 0, .15, .1], [.3, 0, 0, .35], [.3, 0, 0, .1], [.1, 0, 0, 0],
  [0, 0, 0, 0], [0, .05, 0, 0], [0, .3, 0, 0], [0, .75, 0, 0], [0, .55, .1, 0], [0, .1, .5, 0],
];
let P = null, pKey = '';
function params() { // cached per day / map type
  const key = G.day + mapType();
  if (P && pKey === key) return P;
  const d = G.day, m = monthOf(d), f = (d % 30) / 30, a = LOOK[m], b = LOOK[(m + 1) % 12], mt = mapType();
  const mix = k => a[k] + (b[k] - a[k]) * f;
  let green = mix(0), autumn = mix(1), snow = mix(2), bloom = mix(3), summer = [5, 6, 7].includes(m) ? .5 : 0;
  if (mt === 'desert') { green *= .15; autumn *= .15; snow = 0; bloom *= .3; summer *= .2; }
  else if (mt === 'snow') { snow = Math.max(snow, [5, 6, 7].includes(m) ? .3 : m === 4 || m === 8 ? .55 : .8); autumn *= .5; green *= .4; summer *= .3; }
  P = { green, autumn, snow, bloom, summer, season: seasonOf(d), month: m }; pKey = key;
  return P;
}
const blend = (c, t, w) => [c[0] + (t[0] - c[0]) * w, c[1] + (t[1] - c[1]) * w, c[2] + (t[2] - c[2]) * w];

G.on('groundColor', (g, t) => {
  const p = params();
  if (p.green) g = blend(g, [96, 186, 78], p.green * .5);
  if (p.summer) g = blend(g, [150, 172, 70], p.summer * .35);
  if (p.autumn) g = blend(g, [176, 160, 74], p.autumn * .75);
  // gentle, patchy snow: some tiles stay greener so every map keeps its character
  if (p.snow) { const w = G.clamp(p.snow * .9 - (t.v || 0) * .45, 0, .5); if (w > 0) g = blend(g, [226, 234, 244], w); }
  if (wetAmt > .05) g = blend(g, [g[0] * .85, g[1] * .9, g[2] * .95], wetAmt * .3);
  return g;
});
const AUT = [[226, 120, 40], [200, 60, 40], [236, 184, 50], [214, 150, 50]];
let capOK = true; // false when the World feature hid the round crown (cactus, palm, pine): no snow cap then
G.on('treeColor', (c, seed) => {
  const p = params();
  capOK = !G.ctx || G.ctx.globalAlpha !== 0;
  if (p.bloom && G.hsh(seed, 3, 4) < .3) c = blend(c, [246, 176, 206], p.bloom * 1.6);
  if (p.autumn) c = blend(c, AUT[(G.hsh(seed, 5, 6) * 4) | 0], Math.min(1, p.autumn * 1.1));
  if (p.snow) c = blend(c, [205, 220, 232], p.snow * .55);
  return c;
});
G.on('treeDrawn', (x, y, s, seed) => {
  const p = params(); if (p.snow < .35 || !capOK || G.hsh(seed, 7, 1) > p.snow) return; // only some trees get a cap
  const ctx = G.gfx.ctx; ctx.fillStyle = G.gfx.sh([245, 248, 255]);
  ctx.beginPath(); ctx.ellipse(x - .6 * s, y - 13.2 * s, 3.4 * s, 1.8 * s, 0, 0, 7); ctx.fill();
});
G.on('waterColor', c => { const p = params(); return p.snow > .5 ? blend(c, [175, 205, 228], (p.snow - .5) * .9) : undefined; });
G.on('roadColor', c => wetAmt > .05 ? blend(c, [62, 70, 96], wetAmt * .45) : undefined);

// ---------- weather plan ----------
const fresh = () => ({ q: [['clear', 3]], rainbow: -1, wet: 0 });
const W = () => G.ext.weather || (G.ext.weather = fresh());
G.on('newCity', () => { G.ext.weather = fresh(); fill(); snapVisuals(); });
G.on('load', () => { if (!G.ext.weather || !Array.isArray(G.ext.weather.q) || !G.ext.weather.q.length) G.ext.weather = fresh(); fill(); snapVisuals(); });

function canSnow(day) {
  const mt = mapType(); if (mt === 'desert') return false;
  const m = monthOf(day);
  return mt === 'snow' ? ![5, 6, 7].includes(m) : [11, 0, 1].includes(m) || (m === 2 && Math.random() < .3);
}
function rollKind(day) {
  const s = seasonOf(day), mt = mapType(), r = Math.random();
  let pRain = [.22, .3, .16, .3][s], pCloud = .25;
  if (mt === 'desert') { pRain = .05; pCloud = .15; }
  if (r < pRain) return canSnow(day) ? 'snow' : 'rain';
  if (r < pRain + pCloud) return 'cloudy';
  return 'clear';
}
function fill() { // keep at least 8 days planned
  const w = W(); let total = 0;
  for (const e of w.q) total += e[1];
  let d = G.day + total;
  while (total < 8) {
    const prev = w.q[w.q.length - 1][0];
    let k = rollKind(d); if (k === prev && Math.random() < .6) k = rollKind(d);
    const len = k === 'clear' ? 2 + ((Math.random() * 4) | 0) : 1 + ((Math.random() * 3) | 0);
    w.q.push([k, len]); total += len; d += len;
  }
}
G.on('day', () => {
  const w = W();
  w.q[0][1]--;
  if (w.q[0][1] <= 0) {
    const was = w.q.shift()[0]; fill();
    const now = w.q[0][0];
    if (now === 'snow' && !canSnow(G.day)) w.q[0][0] = mapType() === 'desert' ? 'clear' : 'rain'; // season changed since planned
    if (was === 'rain' && (w.q[0][0] === 'clear' || w.q[0][0] === 'cloudy')) w.rainbow = G.day + 1;
  }
  const k = w.q[0][0];
  w.wet = G.clamp((w.wet || 0) + (k === 'rain' ? .5 : -.25), 0, 1);
  updateButton();
});
G.on('fireChance', p => { const k = G.ext.weather && W().q[0][0]; return k === 'rain' || k === 'snow' ? p * .3 : undefined; });

function now() { return W().q[0][0]; }
function forecast(n = 5) {
  const out = [], w = W(); let d = G.day;
  for (const [k, len] of w.q) for (let j = 0; j < len && out.length < n; j++) out.push([d++, k]);
  return out;
}
function set(kind, days = 3) {
  if (!KINDS[kind]) return false;
  if (kind === 'snow' && !canSnow(G.day)) return false;
  const w = W(), was = w.q[0][0];
  w.q[0] = [kind, days];
  if (was === 'rain' && (kind === 'clear' || kind === 'cloudy')) w.rainbow = G.day + 1;
  updateButton();
  return true;
}
G.weather = { now, season: () => params().season, set, forecast, rainbowOn: () => G.day <= W().rainbow, params };

// ---------- visuals ----------
let rainAmt = 0, snowAmt = 0, cloudAmt = 0, rainbowAmt = 0, wetAmt = 0;
const drops = [], flakes = [];
function targets() {
  if (!G.ext.weather) return [0, 0, 0, 0, 0];
  const k = now(), w = W();
  return [k === 'rain' ? 1 : 0, k === 'snow' ? 1 : 0, k === 'clear' ? 0 : k === 'cloudy' ? .55 : .85,
    G.day <= w.rainbow && k !== 'rain' && k !== 'snow' ? 1 : 0, w.wet || 0];
}
function snapVisuals() { [rainAmt, snowAmt, cloudAmt, rainbowAmt, wetAmt] = targets(); drops.length = 0; flakes.length = 0; }
G.on('frame', dt => {
  const [r, s, c, rb, wt] = targets(), k = Math.min(1, dt * .6);
  rainAmt += (r - rainAmt) * k; snowAmt += (s - snowAmt) * k; cloudAmt += (c - cloudAmt) * k;
  rainbowAmt += (rb * (G.light.f > .45 ? 1 : 0) - rainbowAmt) * k; wetAmt += (wt - wetAmt) * Math.min(1, dt * .3);
});
const noWx = () => !!G.flags.photoNoWeather || !!G.indoors; // photo mode can hide the weather; no rain inside buildings
G.on('light', L => noWx() ? undefined : L * (1 - cloudAmt * .14));
G.on('skyColor', c => !noWx() && cloudAmt > .02 ? blend(c, [140, 148, 160].map(v => v * G.light.f + 20), cloudAmt * .6).map(v => v | 0) : undefined);

// cloud shadows drifting over the map (world coords, 7 soft ellipses)
G.on('drawWorld', ctx => {
  if (noWx()) return;
  const N = G.N, t = G.time;
  if (cloudAmt > .03) {
    ctx.fillStyle = `rgba(20,30,50,${.1 * cloudAmt})`;
    const span = N * HW * 2.6;
    for (let k = 0; k < 7; k++) {
      const x = ((t * 9 + G.hsh(k, 1, 1) * span) % span) - span / 2, y = G.hsh(k, 2, 2) * N * HH * 2;
      ctx.beginPath(); ctx.ellipse(x, y, 110 + k * 14, 46 + k * 5, 0, 0, 7); ctx.ellipse(x + 70, y + 12, 70, 30, 0, 0, 7); ctx.fill();
    }
  }
  if (rainbowAmt > .02) { // big arc over the middle of the city
    const cx = 0, cy = (N - 1) * HH + N * HH * .35, R = N * HW * .62;
    const RB = ['#ff4b4b', '#ff9f1c', '#ffe14b', '#5bd66b', '#3fa7ff', '#5a5cff', '#a35bff'];
    ctx.save(); ctx.globalAlpha = .38 * rainbowAmt; ctx.lineWidth = R * .022;
    RB.forEach((col, k) => { ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(cx, cy, R - k * R * .022, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); });
    ctx.restore(); ctx.globalAlpha = 1;
  }
});
// rain and snow in screen space
G.on('drawScreen', ctx => {
  if (noWx()) return;
  const Wd = G.W || 800, Hd = G.H || 600, dt = .016 * (G.speed ? 1 : .5);
  const area = Wd * Hd;
  const wantDrops = Math.min(320, (area / 3800) | 0) * rainAmt, wantFlakes = Math.min(260, (area / 4500) | 0) * snowAmt;
  while (drops.length < wantDrops) drops.push({ x: Math.random() * (Wd + 200), y: Math.random() * Hd, v: 500 + Math.random() * 300 });
  if (drops.length > wantDrops) drops.length = Math.max(0, wantDrops | 0);
  while (flakes.length < wantFlakes) flakes.push({ x: Math.random() * Wd, y: Math.random() * Hd, v: 30 + Math.random() * 40, r: 1 + Math.random() * 2, p: Math.random() * 7 });
  if (flakes.length > wantFlakes) flakes.length = Math.max(0, wantFlakes | 0);
  if (drops.length) {
    ctx.strokeStyle = `rgba(200,220,250,${.3 + .35 * rainAmt})`; ctx.lineWidth = 1.1; ctx.beginPath();
    for (const d of drops) {
      d.y += d.v * dt; d.x -= d.v * dt * .25;
      if (d.y > Hd) { d.y = -10; d.x = Math.random() * (Wd + 200); }
      ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + 4, d.y - 15);
    }
    ctx.stroke();
  }
  if (flakes.length) {
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath();
    for (const f of flakes) {
      f.y += f.v * dt; f.p += dt * 2; f.x += Math.sin(f.p) * .4;
      if (f.y > Hd) { f.y = -5; f.x = Math.random() * Wd; }
      ctx.moveTo(f.x + f.r, f.y); ctx.arc(f.x, f.y, f.r, 0, 7);
    }
    ctx.fill();
  }
});

// ---------- top-bar button + forecast ----------
let btn = null;
function iconText() { const k = now(); return (G.weather.rainbowOn() && k !== 'rain' && k !== 'snow' ? '🌈' : KINDS[k][0]); }
function updateButton() {
  if (!btn || !G.ext.weather) return;
  const p = params(), S = SEASONS[p.season];
  btn.textContent = S[0] + iconText();
  btn.title = `${S[1]} · ${KINDS[now()][1]}${G.weather.rainbowOn() ? ' · Rainbow!' : ''} (click for the forecast)`;
}
function openForecast() {
  const p = params(), S = SEASONS[p.season], box = document.createElement('div');
  const head = document.createElement('p');
  head.textContent = `${S[0]} It's ${S[1].toLowerCase()} in ${G.cityName}. Today: ${KINDS[now()][0]} ${KINDS[now()][1]}${G.weather.rainbowOn() ? ' and a 🌈 rainbow!' : '.'}`;
  box.appendChild(head);
  forecast(6).slice(1).forEach(([d, k]) => {
    const r = document.createElement('div'); r.className = 'row';
    r.innerHTML = `<span>${G.MONTHS[monthOf(d)]} ${d % 30 + 1}</span><b>${KINDS[k][0]} ${KINDS[k][1]}</b>`;
    box.appendChild(r);
  });
  const wish = document.createElement('p'); wish.textContent = '✨ Make a weather wish:'; box.appendChild(wish);
  for (const k of ['clear', 'cloudy', 'rain', 'snow']) {
    if (k === 'snow' && !canSnow(G.day)) continue;
    const b = document.createElement('button'); b.className = 'big'; b.id = 'wx-' + k; b.textContent = `${KINDS[k][0]} ${KINDS[k][1]}`;
    b.onclick = () => { set(k, 3); G.ui.closeModal('weather'); G.toast(`${KINDS[k][0]} Your weather wish came true!`, 'good'); };
    box.appendChild(b);
  }
  G.ui.modal('weather', '🌦️ Weather forecast', box);
}
G.weather.openForecast = openForecast;
G.on('ready', () => { btn = G.ui.topButton('☀️', 'Weather', openForecast); updateButton(); });
G.on('begin', updateButton);
})();
