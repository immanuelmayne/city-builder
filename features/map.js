// 🗺️ City map: everything you can put in your city shows up on the map, seen from above.
//  - Every building / tool type gets its own colour, special buildings get their icon (when there is room),
//    roads, railways and sky track are drawn as lines, land you don't own yet is darker.
//  - The colours and icons are made from the game's own tools and buildings (G.TOOL / G.buildings),
//    so new buildings show up on the map by themselves.
//  - Used by: the small corner minimap (🗺️ top button, flat and 3D view), the big map (tap the minimap or press M)
//    where tapping something shows its name, and the 3D walk minimap / "where do you want to go?" map (features/view3d.js).
//  - Cheap: the picture is only redrawn when the city changes (a quick checksum of the map), not every frame.
// API: G.cityMap = { styles(), style(key), keyOf(i), skyKey(i), toolKey(id), nameAt(i), sig(), render(scale, icons) -> canvas,
//   legend() -> [{ group, items: [{ key, name, icon, color, count }] }], openBig({ title, hint, pick(i) -> true | string, marker }), closeBig(), isOpen(),
//   drawArrow(ctx, x, y, angle, r), NOT_THINGS }
(() => {
'use strict';
const M = G.cityMap = {};

// tools that change the land but don't put a thing on it (they have nothing to show on the map)
const NOT_THINGS = M.NOT_THINGS = new Set(['inspect', 'bulldoze', 'pan', 'explore', 'raise', 'lower', 'level', 'fill']);
// tools that make one of the basic map kinds
const TOOL_KEY = { road: 'road', R: 'R', C: 'C', I: 'I', tree: 'tree', dig: 'water', buyland: 'owned' };
// hand-picked colours so things look right and are easy to tell apart; anything new gets a colour of its own from its name
const COLORS = {
  grass: [118, 170, 88], owned: [118, 170, 88], water: [55, 125, 200], tree: [30, 96, 42], unowned: [65, 75, 60], rubble: [125, 112, 100],
  road: [62, 64, 74], R: [96, 196, 96], C: [86, 140, 230], I: [222, 180, 60], mansion: [176, 232, 120], tech: [100, 220, 220],
  power: [240, 120, 40], water_tower: [70, 200, 235], park: [40, 150, 110], police: [45, 75, 200], fire: [225, 55, 55], school: [250, 150, 180],
  hospital: [250, 250, 250], university: [150, 95, 210], statue: [205, 190, 120], ferris: [255, 140, 205], museum: [190, 150, 110],
  stadium: [130, 210, 170], airport: [170, 180, 200], spacetower: [110, 60, 160], busstop: [255, 200, 0], subway: [0, 170, 90],
  rail: [150, 110, 80], trainstation: [200, 110, 70], skytrack: [230, 70, 170], skystation: [255, 120, 225], carshop: [255, 80, 110], petstore: [255, 170, 90],
};
// the water tower's building type is 'water', which is also the map kind for lakes, so it gets its own key
const KEY_OF_TYPE = { water: 'water_tower' };
const ICONS = { skystation: '🚝' };
const BASE = [ // key, name, icon, group
  ['grass', 'Grass and empty land', '', 'Land'], ['water', 'Water', '🌊', 'Land'], ['tree', 'Trees', '🌲', 'Land'],
  ['unowned', "Land you don't own yet", '🔒', 'Land'], ['rubble', 'Rubble', '🧱', 'Land'],
  ['road', 'Roads and bridges', '🛣️', 'Roads and tracks'],
  ['R', 'Homes', '🏠', 'Zones'], ['C', 'Shops', '🏪', 'Zones'], ['I', 'Factories', '🏭', 'Zones'],
  ['mansion', 'Mansions', '🏰', 'Zones'], ['tech', 'High-Tech labs', '🔬', 'Zones'],
];
const GROUP_ORDER = ['Land', 'Roads and tracks', 'Zones'];
const LINES = new Set(['road', 'rail', 'skytrack']);

const hashColor = s => { // a bright colour made from a name
  let h = 0; for (const ch of String(s)) h = (Math.imul(h, 31) + ch.codePointAt(0)) | 0;
  const hue = ((h >>> 0) % 360) / 360, sat = .65, l = .55;
  const f = n => { const k = (n + hue * 12) % 12, a = sat * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4)];
};
const css = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const mix = (c, d, k) => [c[0] + (d[0] - c[0]) * k, c[1] + (d[1] - c[1]) * k, c[2] + (d[2] - c[2]) * k];

// ---------- styles: one per kind of thing ----------
let S = null;
const keyOfType = type => KEY_OF_TYPE[type] || type;
M.toolKey = id => TOOL_KEY[id] || (G.buildings[id] ? keyOfType(id) : id);
function makeStyles() {
  S = {};
  for (const [key, name, icon, group] of BASE) S[key] = { key, name, icon, group, color: COLORS[key], line: LINES.has(key) };
  S.owned = Object.assign({}, S.grass, { key: 'owned', name: 'Your land', icon: '🗺️', hidden: true });
  const groupOf = cat => cat ? (G.CATS[cat] ? G.CATS[cat].name : cat) : 'Buildings';
  for (const type in G.buildings) {
    const d = G.buildings[type], key = keyOfType(type), tl = G.TOOL[type];
    const line = LINES.has(key);
    S[key] = { key, type, name: d.name, icon: ICONS[key] || d.icon || '', group: line ? 'Roads and tracks' : groupOf(tl ? tl.cat : 'service'),
      color: d.mapColor || COLORS[key] || hashColor(type), line, special: !line, size: d.size || 1 };
  }
  for (const t of G.tools) { // tools that are not buildings but still put something down (like 🚝 sky track)
    if (NOT_THINGS.has(t.id) || TOOL_KEY[t.id] || G.buildings[t.id] || S[t.id]) continue;
    const line = LINES.has(t.id);
    S[t.id] = { key: t.id, name: t.name, icon: ICONS[t.id] || t.icon || '', group: line ? 'Roads and tracks' : groupOf(t.cat),
      color: t.mapColor || COLORS[t.id] || hashColor(t.id), line, special: !line, size: t.size || 1 };
  }
}
G.on('toolsChanged', () => { S = null; dirty = true; });
M.styles = () => { if (!S) makeStyles(); return S; };
M.style = key => {
  const st = M.styles();
  if (!st[key]) st[key] = { key, name: G.buildings[key] ? G.buildings[key].name : key, icon: G.buildings[key] ? G.buildings[key].icon : '', group: 'Buildings',
    color: hashColor(key), special: true, size: G.buildings[key] ? G.buildings[key].size || 1 : 1 };
  return st[key];
};

// what is on tile i (the ground layer), and what is up in the sky over it
M.keyOf = i => {
  const t = G.map[i]; if (!t) return 'grass';
  let a = t, b = t.b;
  if (b === 'part') { a = G.map[t.p] || t; b = a.b; }
  if (b === 'road') return 'road';
  if (b === 'R') return G.isMansion && G.isMansion(a) ? 'mansion' : 'R';
  if (b === 'I') return G.isTech && G.isTech(a) ? 'tech' : 'I';
  if (b) return keyOfType(b);
  if (t.water) return 'water';
  if (t.tree) return 'tree';
  return 'grass';
};
M.skyKey = i => { const s = G.sky && G.sky.length === G.N * G.N ? G.sky[i] : 0; return s === 2 ? 'skystation' : s ? 'skytrack' : ''; };
M.nameAt = i => {
  if (!G.map[i]) return '';
  const a = G.map[G.anchorOf(i)], k = M.keyOf(i), st = M.style(k), sk = M.skyKey(i);
  let name = k === 'mansion' ? 'Mansion (Homes)' : k === 'tech' ? 'High-Tech lab (Factories)' : G.nameOf(a);
  if (k === 'grass') name = 'Grass';
  let s = (st.icon ? st.icon + ' ' : '') + name;
  if (sk) { const ss = M.style(sk); s = `${ss.icon} ${ss.name} over ${k === 'grass' ? 'grass' : name}`; }
  if (!G.owned[i]) s += " (not your land yet)";
  return s;
};

// ---------- when to redraw: a quick checksum of everything the map shows ----------
let dirty = true, lastSig = 0, lastT = -1e9;
for (const ev of ['placed', 'built', 'cleared', 'destroyed', 'levelChanged', 'load', 'newCity', 'mapExpanded', 'day', 'recompute']) G.on(ev, () => { dirty = true; });
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
M.sig = () => {
  const t = now();
  if (!dirty && t - lastT < 500) return lastSig;
  dirty = false; lastT = t;
  const m = G.map, o = G.owned, sky = G.sky && G.sky.length === m.length ? G.sky : null;
  let s = G.N * 7;
  for (let i = 0; i < m.length; i++) {
    const u = m[i], b = u.b;
    s = (Math.imul(s, 31) + (b ? b.charCodeAt(0) * 7 + (b.charCodeAt(1) | 0) * 3 + b.length : 0) + u.lvl * 131 + (u.water ? 3 : 0) + (u.tree ? 5 : 0)
      + (o && o[i] ? 11 : 0) + (u.wk ? u.wk.charCodeAt(0) : 0) + (sky ? sky[i] * 97 : 0)) | 0;
  }
  return (lastSig = s);
};
M.touch = () => { dirty = true; };

// ---------- drawing ----------
const tmp = document.createElement('canvas');
function tileRGB(i, k, lines) {
  const t = G.map[i], st = M.style(k);
  let c;
  if (k === 'grass') c = G.filter('groundColor', [118, 170, 88], t, i);
  else if (lines && st.line) c = t.water ? COLORS.water : G.filter('groundColor', [118, 170, 88], t, i); // the line is drawn on top
  else c = st.color;
  if ((k === 'R' || k === 'C' || k === 'I') && !G.map[G.anchorOf(i)].lvl) c = mix(c, [255, 255, 255], .45); // empty zoned lot
  if (G.owned && !G.owned[i]) c = mix(c, COLORS.unowned, .62);
  return c;
}
// line kinds: which neighbours they join to
const joins = {
  road: j => M.keyOf(j) === 'road',
  rail: j => { const k = M.keyOf(j); return k === 'rail' || k === 'trainstation'; },
  skytrack: j => !!M.skyKey(j),
};
function drawLines(c, s, kind, test, color, w, edge) {
  const N = G.N; c.lineCap = 'round'; c.lineJoin = 'round';
  const dots = [];
  c.beginPath();
  for (let i = 0; i < N * N; i++) {
    if (!test(i)) continue;
    const x = i % N, y = (i / N) | 0, cx = (x + .5) * s, cy = (y + .5) * s;
    let n = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!G.inb(x + dx, y + dy)) continue;
      const j = (y + dy) * N + x + dx;
      if (!joins[kind](j)) continue;
      n++;
      if (dx > 0 || dy > 0 || !test(j)) { // each shared edge once; half a line into a station
        const f = test(j) ? 1 : .5;
        c.moveTo(cx, cy); c.lineTo(cx + dx * s * f, cy + dy * s * f);
      }
    }
    if (!n) dots.push([cx, cy]);
  }
  if (edge) { c.strokeStyle = edge; c.lineWidth = w * s + Math.max(1, s * .12); c.stroke(); }
  c.strokeStyle = color; c.lineWidth = w * s; c.stroke();
  c.fillStyle = color;
  for (const [x, y] of dots) { c.beginPath(); c.arc(x, y, w * s / 2, 0, 7); c.fill(); }
}
function drawMap(cv, s, icons) {
  const N = G.N, W = N * s;
  if (cv.width !== W) { cv.width = W; cv.height = W; }
  if (tmp.width !== N) { tmp.width = N; tmp.height = N; }
  const lines = s >= 4, keys = new Array(N * N);
  const tc = tmp.getContext('2d'), img = tc.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const k = keys[i] = M.keyOf(i), col = tileRGB(i, k, lines);
    img.data[i * 4] = col[0]; img.data[i * 4 + 1] = col[1]; img.data[i * 4 + 2] = col[2]; img.data[i * 4 + 3] = 255;
  }
  tc.putImageData(img, 0, 0);
  const c = cv.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingEnabled = false; c.clearRect(0, 0, W, W);
  c.drawImage(tmp, 0, 0, W, W);
  if (lines) {
    // a thin dark edge around each building so neighbours don't melt together
    c.strokeStyle = 'rgba(0,0,0,.28)'; c.lineWidth = Math.max(1, s * .08);
    for (let i = 0; i < N * N; i++) {
      const t = G.map[i], st = M.style(keys[i]);
      if (!t.b || t.b === 'part' || st.line || keys[i] === 'rubble') continue;
      const sz = G.isZone(t.b) ? 1 : st.size || 1, x = i % N, y = (i / N) | 0, p = c.lineWidth / 2;
      c.strokeRect(x * s + p, y * s + p, sz * s - 2 * p, sz * s - 2 * p);
    }
    drawLines(c, s, 'road', i => keys[i] === 'road', css(COLORS.road), .62, 'rgba(255,255,255,.35)');
    const rc = css(M.style('rail').color);
    drawLines(c, s, 'rail', i => keys[i] === 'rail', rc, .42, 'rgba(40,25,15,.7)');
    const sky = M.style('skytrack');
    drawLines(c, s, 'skytrack', i => !!M.skyKey(i), css(sky.color), .3, 'rgba(255,255,255,.85)');
  }
  if (icons) {
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const put = (x, y, sz, st) => {
      const px = sz * s; if (px < 9 || !st.icon) return;
      const r = Math.min(px * .46, 22), cx = (x + sz / 2) * s, cy = (y + sz / 2) * s;
      c.fillStyle = 'rgba(14,19,34,.55)'; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill();
      c.lineWidth = Math.max(1, r * .14); c.strokeStyle = css(st.color); c.stroke();
      c.font = `${Math.round(r * 1.25)}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
      c.fillText(st.icon, cx, cy + r * .06);
    };
    for (let i = 0; i < N * N; i++) {
      const t = G.map[i], st = M.style(keys[i]);
      if (t.b && t.b !== 'part' && st.special) put(i % N, (i / N) | 0, st.size || 1, st);
      if (M.skyKey(i) === 'skystation') put(i % N, (i / N) | 0, 1, M.style('skystation'));
    }
  }
}
const cache = new Map(); // `${scale}|${icons}` -> { cv, sig, n }
M.render = (scale, icons = true) => {
  scale = Math.max(1, Math.min(Math.round(scale), Math.floor(4096 / G.N)));
  const id = scale + '|' + (icons ? 1 : 0), s = M.sig() + G.N * 1e6;
  let e = cache.get(id);
  if (!e) {
    if (cache.size >= 4) cache.delete(cache.keys().next().value);
    e = { cv: document.createElement('canvas'), sig: null }; cache.set(id, e);
  }
  if (e.sig !== s) { drawMap(e.cv, scale, icons); e.sig = s; M.draws = (M.draws || 0) + 1; }
  return e.cv;
};

// what is in the city, for the legend
M.legend = () => {
  const count = {}, N = G.N;
  const add = k => { count[k] = (count[k] || 0) + 1; };
  let unowned = 0;
  for (let i = 0; i < N * N; i++) {
    const t = G.map[i], k = M.keyOf(i);
    if (t.b !== 'part') add(k);
    const sk = M.skyKey(i); if (sk) add(sk);
    if (G.owned && !G.owned[i]) unowned++;
  }
  if (unowned) count.unowned = unowned;
  const groups = new Map(GROUP_ORDER.map(g => [g, []]));
  for (const k in count) {
    const s = M.style(k); if (s.hidden) continue;
    if (!groups.has(s.group)) groups.set(s.group, []);
    groups.get(s.group).push({ key: k, name: s.name, icon: s.icon, color: css(s.color), count: count[k], line: !!s.line, special: !!s.special });
  }
  return [...groups].filter(([, items]) => items.length).map(([group, items]) => ({ group, items }));
};

M.drawArrow = (c, x, y, ang, r) => {
  c.save(); c.translate(x, y); c.rotate(ang);
  c.fillStyle = '#ffd23f'; c.strokeStyle = '#1b1b1b'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(r, 0); c.lineTo(-r * .7, r * .65); c.lineTo(-r * .35, 0); c.lineTo(-r * .7, -r * .65); c.closePath(); c.fill(); c.stroke();
  c.restore();
};
const V3 = () => G.view3d || {};
// where you are: walking person, the 3D camera, or the middle of the flat view (grid units, x right, z down)
M.you = () => {
  const V = V3();
  if (V.active && V.walk && V.walk.on) return { x: V.walk.x, z: V.walk.z, ang: Math.atan2(-Math.cos(V.walk.yaw), -Math.sin(V.walk.yaw)), walk: true };
  if (V.active && V.cam) return { x: V.cam.tx, z: V.cam.tz, ang: Math.atan2(-Math.cos(V.cam.yaw), -Math.sin(V.cam.yaw)) };
  const c = G.cam; return { x: (c.x / G.HW + c.y / G.HH) / 2 + .5, z: (c.y / G.HH - c.x / G.HW) / 2 + .5 };
};
// jump the view to a tile (flat view or 3D sky view)
M.goTo = i => {
  const V = V3(), N = G.N;
  if (V.active && V.cam) { V.cam.tx = i % N + .5; V.cam.tz = ((i / N) | 0) + .5; } else G.centerOn(i);
};

// ---------- styles for the map windows ----------
const st = document.createElement('style');
st.textContent = `#cmapBig { z-index: 14; }
  #cmapBig .card { width: auto; max-width: 97vw; max-height: 94vh; padding: 14px 16px; display: flex; flex-direction: column; }
  #cmapBig h2 { margin: 0 0 2px; font-size: 19px; } #cmapBig p { margin: 0; font-size: 13px; }
  #cmapBig .cmbody { display: flex; gap: 12px; align-items: flex-start; justify-content: center; min-height: 0; }
  #cmapBig .cmside { display: flex; flex-direction: column; min-height: 0; max-height: 560px; width: 210px; }
  #cmapBig canvas { position: static; inset: auto; display: block; margin: 8px 0 0; border-radius: 10px; cursor: crosshair; touch-action: none; flex: 0 0 auto; }
  #cmapBig .cmname { margin: 8px 0 6px; min-height: 36px; padding: 6px 8px; border-radius: 9px; background: #0f1524; font-size: 13px; font-weight: 700; text-align: left; }
  #cmapBig .cmleg { overflow-y: auto; text-align: left; font-size: 12.5px; padding-right: 4px; min-height: 0; flex: 1 1 auto; }
  #cmapBig .cmleg h4 { margin: 8px 0 3px; font-size: 11.5px; color: var(--acc); text-transform: uppercase; letter-spacing: .4px; }
  #cmapBig .cmleg div { display: flex; align-items: center; gap: 6px; padding: 2px 4px; border-radius: 6px; cursor: pointer; color: var(--txt); }
  #cmapBig .cmleg div:hover, #cmapBig .cmleg div.on { background: rgba(255,210,63,.18); }
  #cmapBig .cmleg i { flex: 0 0 auto; width: 13px; height: 13px; border-radius: 4px; border: 1px solid rgba(255,255,255,.25); }
  #cmapBig .cmleg i.ln { height: 5px; border-radius: 3px; }
  #cmapBig .cmleg span { flex: 1; } #cmapBig .cmleg small { color: var(--mut); }
  @media (max-width: 720px), (max-height: 520px) and (orientation: portrait) { #cmapBig .cmbody { flex-direction: column; align-items: center; } #cmapBig .cmside { width: 100%; max-height: 30vh !important; } }
  #cmapMini { left: calc(8px + env(safe-area-inset-left, 0px)); bottom: calc(92px + env(safe-area-inset-bottom, 0px)); padding: 5px; z-index: 2; }
  #cmapMini[hidden] { display: none; }
  #cmapMini canvas { position: static; inset: auto; display: block; cursor: pointer; touch-action: none; }
  #cmapMini .mb { position: absolute; right: 4px; top: 4px; display: flex; gap: 3px; }
  #cmapMini .mb button { width: 28px; height: 26px; padding: 0; font-size: 13px; background: rgba(18,24,38,.8); }`;
document.head.appendChild(st);

// ---------- the big map ----------
let big = null, bigCv = null, bigOpts = null, bigScale = 1, mark = '', bigK = 1;
function buildBig() {
  big = document.createElement('div'); big.id = 'cmapBig'; big.className = 'modal'; big.hidden = true;
  big.innerHTML = `<div class="card"><button class="x" title="Close">✕</button><h2></h2><p></p>
    <div class="cmbody"><canvas></canvas><div class="cmside"><div class="cmname"></div><div class="cmleg"></div></div></div></div>`;
  document.body.appendChild(big);
  bigCv = big.querySelector('canvas');
  big.querySelector('.x').onclick = () => M.closeBig();
  big.addEventListener('pointerdown', e => { if (e.target === big) M.closeBig(); });
  const at = e => {
    const r = bigCv.getBoundingClientRect(), gx = Math.floor((e.clientX - r.left) / bigScale), gz = Math.floor((e.clientY - r.top) / bigScale);
    return G.inb(gx, gz) ? gz * G.N + gx : -1;
  };
  bigCv.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { const i = at(e); if (i >= 0) showName(M.nameAt(i)); } });
  bigCv.addEventListener('pointerdown', e => {
    const i = at(e); if (i < 0) return;
    showName(M.nameAt(i));
    if (!bigOpts || !bigOpts.pick) return;
    const r = bigOpts.pick(i);
    if (r === true) M.closeBig(); else if (typeof r === 'string') showName(r, true);
  });
  big.querySelector('.cmleg').onclick = e => {
    const d = e.target.closest('[data-k]'); if (!d) return;
    mark = mark === d.dataset.k ? '' : d.dataset.k; paintBig(); fillLegend();
  };
}
function showName(s, bad) { const n = big.querySelector('.cmname'); n.textContent = s; n.style.color = bad ? '#ff9a9a' : ''; }
function fillLegend() {
  const box = big.querySelector('.cmleg'), esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  box.innerHTML = M.legend().map(g => `<h4>${esc(g.group)}</h4>` + g.items.map(it =>
    `<div data-k="${esc(it.key)}" class="${mark === it.key ? 'on' : ''}" title="Show where they are"><i class="${it.line ? 'ln' : ''}" style="background:${it.color}"></i><span>${it.icon ? esc(it.icon) + ' ' : ''}${esc(it.name)}</span>${it.special ? `<small>${it.count}</small>` : ''}</div>`).join('')).join('');
}
function paintBig() {
  const N = G.N, W = Math.round(N * bigScale), k = bigK;
  const c = bigCv.getContext('2d'); c.setTransform(k, 0, 0, k, 0, 0); c.imageSmoothingEnabled = true;
  c.clearRect(0, 0, W, W);
  const sc = bigScale * k, cv = M.render(sc, true);
  c.drawImage(cv, 0, 0, W, W);
  if (mark) { // rings around every one of the chosen kind
    c.strokeStyle = '#ffd23f'; c.lineWidth = 2.5;
    for (let i = 0; i < N * N; i++) {
      const t = G.map[i];
      const hit = mark === 'skytrack' || mark === 'skystation' ? M.skyKey(i) === mark : (t.b !== 'part' && M.keyOf(i) === mark) || (mark === 'unowned' && !G.owned[i]);
      if (!hit) continue;
      const sz = M.style(mark).size || 1, x = (i % N + sz / 2) * bigScale, y = (((i / N) | 0) + sz / 2) * bigScale;
      c.beginPath(); c.arc(x, y, Math.max(5, sz * bigScale * .75), 0, 7); c.stroke();
    }
  }
  const you = bigOpts && bigOpts.marker !== false ? M.you() : null;
  if (you) {
    if (you.ang !== undefined) M.drawArrow(c, you.x * bigScale, you.z * bigScale, you.ang, 10);
    else { c.fillStyle = '#ffd23f'; c.strokeStyle = '#1b1b1b'; c.lineWidth = 2; c.beginPath(); c.arc(you.x * bigScale, you.z * bigScale, 6, 0, 7); c.fill(); c.stroke(); }
  }
}
M.openBig = (opts = {}) => {
  if (!big) buildBig();
  bigOpts = opts;
  const N = G.N, wide = innerWidth > 720, size = Math.min(wide ? innerWidth - 290 : innerWidth * .88, innerHeight * (wide ? .78 : .55), 640);
  bigScale = Math.max(1, size / N); bigK = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.round(N * bigScale);
  bigCv.style.width = bigCv.style.height = W + 'px'; bigCv.width = bigCv.height = Math.round(W * bigK);
  big.querySelector('.cmside').style.maxHeight = wide ? (W + 8) + 'px' : '';
  big.querySelector('h2').textContent = opts.title || '🗺️ Map of ' + (G.cityName || 'your city');
  big.querySelector('p').textContent = opts.hint || 'Tap anything to see what it is. Tap a name in the list to find it on the map.';
  showName('👆 Tap the map to see what is there.');
  paintBig(); fillLegend();
  big.hidden = false;
  return big;
};
M.closeBig = () => { if (big && !big.hidden) { big.hidden = true; mark = ''; if (bigOpts && bigOpts.onClose) bigOpts.onClose(); } };
M.isOpen = () => !!(big && !big.hidden);
// the big map for looking around: tap to fly the view there
M.openLook = () => M.openBig({ hint: 'Tap anything to see what it is, tap it again to go there. Tap a name in the list to find it.',
  pick: (() => { let last = -1; return i => { if (G.anchorOf(i) === last) { M.goTo(i); return true; } last = G.anchorOf(i); return false; }; })() });

// ---------- the small corner minimap (flat view and 3D sky view) ----------
let mini = null, miniCv = null, miniT = 0, miniOn = null, miniDrag = false;
const MW = 184; // css width; the city is a diamond like the flat view
const prefKey = () => (G.key ? G.key('cityBuilder.minimap') : 'cityBuilder.minimap'); // each account has its own choice
function wantMini() {
  if (miniOn === null) { let v = null; try { v = localStorage.getItem(prefKey()); } catch (e) { /* private mode */ } miniOn = v === null ? innerWidth >= 900 : v === '1'; }
  return miniOn;
}
function buildMini() {
  mini = document.createElement('div'); mini.id = 'cmapMini'; mini.className = 'panel'; mini.hidden = true;
  mini.innerHTML = '<canvas title="Tap to go there"></canvas><div class="mb"><button data-m="big" title="Big map (M)">⤢</button><button data-m="x" title="Hide the minimap">✕</button></div>';
  document.body.appendChild(mini);
  miniCv = mini.querySelector('canvas');
  mini.querySelector('.mb').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m === 'big') M.openLook(); else M.toggleMini(false);
  };
  const go = e => {
    const r = miniCv.getBoundingClientRect(), u = (e.clientX - r.left) / MW * 2 - 1, v = (e.clientY - r.top) / (MW / 2) * 2; // diamond -> grid
    const gx = Math.floor((v + u) / 2 * G.N), gy = Math.floor((v - u) / 2 * G.N);
    if (G.inb(gx, gy)) { M.goTo(gy * G.N + gx); miniT = 0; drawMini2(); }
  };
  miniCv.addEventListener('pointerdown', e => { miniDrag = true; try { miniCv.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ } go(e); e.preventDefault(); });
  miniCv.addEventListener('pointermove', e => { if (miniDrag) go(e); });
  const up = () => { miniDrag = false; }; miniCv.addEventListener('pointerup', up); miniCv.addEventListener('pointercancel', up);
}
M.toggleMini = on => {
  miniOn = on === undefined ? !wantMini() : !!on;
  try { localStorage.setItem(prefKey(), miniOn ? '1' : '0'); } catch (e) { /* private mode */ }
  if (miniBtn) miniBtn.classList.toggle('on', miniOn);
  updateMini();
};
function miniShouldShow() {
  const V = V3();
  return G.playing && wantMini() && !(V.walk && V.walk.on) && !V.room && !photo;
}
function updateMini() {
  const show = miniShouldShow();
  if (show && !mini) buildMini();
  if (mini) mini.hidden = !show;
  if (show) { miniT = 0; drawMini2(); }
}
function drawMini2() {
  if (!miniCv) return;
  const N = G.N, H = MW / 2, k = Math.min(2, window.devicePixelRatio || 1);
  if (miniCv.width !== Math.round(MW * k)) { miniCv.width = Math.round(MW * k); miniCv.height = Math.round(H * k); miniCv.style.width = MW + 'px'; miniCv.style.height = H + 'px'; }
  const c = miniCv.getContext('2d'), s = Math.max(4, Math.min(8, Math.ceil(MW * k / N))), img = M.render(s, false);
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, miniCv.width, miniCv.height);
  // grid (gx, gy) -> diamond: x = W/2 + (gx - gy) * W / 2N, y = (gx + gy) * W / 4N
  const a = MW * k / (2 * N), b = MW * k / (4 * N);
  c.setTransform(a / s, b / s, -a / s, b / s, MW * k / 2, 0); c.imageSmoothingEnabled = true;
  c.drawImage(img, 0, 0);
  c.setTransform(k, 0, 0, k, 0, 0);
  const P = (gx, gy) => [MW / 2 + (gx - gy) * MW / (2 * N), (gx + gy) * MW / (4 * N)];
  const V = V3(), you = M.you();
  c.lineWidth = 1.6; c.strokeStyle = '#ffd23f';
  if (!V.active) { // the part of the city you can see
    const pts = [[0, 0], [G.W, 0], [G.W, G.H], [0, G.H]].map(([x, y]) => { const w = G.s2w(x, y); return P((w.x / G.HW + w.y / G.HH) / 2 + .5, (w.y / G.HH - w.x / G.HW) / 2 + .5); });
    c.beginPath(); pts.forEach((p, n) => n ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.stroke();
  } else {
    const [x, y] = P(you.x, you.z), d = 3, [x2, y2] = P(you.x + Math.cos(you.ang) * d, you.z + Math.sin(you.ang) * d);
    M.drawArrow(c, x, y, Math.atan2(y2 - y, x2 - x), 7);
  }
}
let miniBtn = null, photo = false;
G.on('ready', () => { miniBtn = G.ui.topButton('🗺️', 'Minimap: see everything in your city (M for the big map)', () => M.toggleMini()); miniBtn.classList.toggle('on', wantMini()); });
// another player signed in: read their own minimap choice
G.on('account', () => { miniOn = null; if (miniBtn) miniBtn.classList.toggle('on', wantMini()); updateMini(); });
G.on('frame', dt => {
  const show = miniShouldShow();
  if (!mini ? show : mini.hidden === show) updateMini();
  if (show && (miniT -= dt) <= 0) { miniT = .15; drawMini2(); }
});
G.on('photoMode', on => { photo = !!on; updateMini(); });
G.on('showStart', () => { M.closeBig(); updateMini(); });
G.on('key', e => {
  if (M.isOpen() && e.key === 'Escape') { M.closeBig(); return true; }
  const V = V3();
  if (e.key && e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && G.playing && !(V.walk && V.walk.on)) {
    if (M.isOpen()) M.closeBig(); else M.openLook(); return true;
  }
  return false;
});
})();
