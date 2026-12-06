// 🚝 Sky Train: an elevated railway that goes over everything.
// 🚝 Sky track is dragged like roads, but it is a separate layer up in the air (G.sky, one byte per tile:
// 0 nothing, 1 track, 2 station), so roads, zones, buildings, parks and water underneath all stay.
// Concrete pillars stand every tile or two where there is room (never on a building: the span just gets longer).
// 🚉 Sky stations go on sky track; sleek white and blue trains run between stations on connected track,
// take cars off the roads nearby and make people happier. One-time build cost only, no upkeep (like transit.js).
// 🚜 Bulldoze on a sky tile removes the sky things first (station, then track), then what is on the ground.
// Saved in G.ext.skytrain = { v, t: [track tiles], st: [station tiles] }; moved along when the map grows.
// 3D: features/view3d.js calls G.on('mesh3d', (P, kind)) for the guideway / trains and G.ask('walkBlocked') for pillars.
(() => {
'use strict';
const HW = G.HW, HH = G.HH;
const SKY = 40;                 // lowest deck height above the ground, in 2D pixels (about 2-3 storeys)
const CLEAR = 9;                // the deck passes this far above the tallest roof, mast or chimney under it
const SLOPE = 12;               // the deck climbs or drops at most this many pixels per tile (a gentle ramp)
const TRACK_COST = 40, STATION_COST = 1500;
const CAR_GAP = .62, TRAIN_ROOM = .75, CARS = 3;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// ---------- the sky layer ----------
G.sky = new Uint8Array(0);
const layer = () => { if (G.sky.length !== G.N * G.N) G.sky = new Uint8Array(G.N * G.N); return G.sky; };
const skyAt = i => i >= 0 && i < G.sky.length ? G.sky[i] : 0;
const net = { tiles: [], stations: [], connected: new Set(), pillars: new Set(), routes: 0, riders: 0, dirty: true, H: new Float32Array(0), sig: 0 };
G.skytrain = net;
let trains = [];
function changed() { net.dirty = true; if (G.view3d && G.view3d.invalidate) G.view3d.invalidate(); }
net.changed = changed;

function fromExt() {
  const sky = G.sky = new Uint8Array(G.N * G.N), e = G.ext.skytrain;
  if (e) {
    for (const i of e.t || []) if (i >= 0 && i < sky.length) sky[i] = 1;
    for (const i of e.st || []) if (i >= 0 && i < sky.length) sky[i] = 2;
  }
  trains = []; changed();
}
G.on('newCity', () => { G.ext.skytrain = { v: 1, t: [], st: [] }; fromExt(); });
G.on('load', fromExt);
G.on('save', d => { // every sky tile, and which of them are stations
  const sky = layer(), t = [], st = [];
  for (let i = 0; i < sky.length; i++) if (sky[i]) { t.push(i); if (sky[i] === 2) st.push(i); }
  d.ext = d.ext || {}; d.ext.skytrain = G.ext.skytrain = { v: 1, t, st };
});
G.on('expandMap', (d, remap) => { // the map grew: every tile index moved
  const s = d.ext && d.ext.skytrain; if (!s) return;
  s.t = (s.t || []).map(remap); s.st = (s.st || []).map(remap);
});

// ---------- tools ----------
G.registerTool({ id: 'skytrack', icon: '🚝', name: 'Sky track', cost: TRACK_COST, drag: 1, cat: 'transit',
  tip: `Drag to build a sky train track high up in the air ($${TRACK_COST} a tile). It goes over roads, houses, parks and water, and keeps them! Then add 🚉 Sky stations.`,
  canPlace: i => {
    if (!G.owned[i]) return { ok: false, reason: "You don't own this land yet." };
    if (layer()[i]) return { ok: false, reason: '', quiet: true };
    return { ok: true, cost: TRACK_COST };
  },
  apply: i => { layer()[i] = 1; changed(); return true; } });
G.registerTool({ id: 'skystation', icon: '🚉', name: 'Sky station', cost: STATION_COST, cat: 'transit',
  tip: `A raised platform with stairs, built on 🚝 Sky track ($${STATION_COST}). Build 2 or more on connected track and sky trains run between them!`,
  canPlace: i => {
    if (!G.owned[i]) return { ok: false, reason: "You don't own this land yet." };
    const s = layer()[i];
    if (s === 2) return { ok: false, reason: '', quiet: true };
    if (s !== 1) return { ok: false, reason: '🚉 Sky stations go on 🚝 Sky track. Build the track first!' };
    return { ok: true, cost: STATION_COST };
  },
  apply: i => { layer()[i] = 2; changed(); return true; } });
// the bulldozer takes the sky things away first (station -> track -> nothing), then what is on the ground
G.on('canPlace', (r, i, toolId) => {
  if (toolId === 'bulldoze' && skyAt(i) && G.owned[i]) return { ok: true, cost: (G.TOOL.bulldoze && G.TOOL.bulldoze.cost) || 5 };
  return r;
});
{
  const bz = G.TOOL.bulldoze, prev = bz && bz.apply;
  if (bz) bz.apply = (i, dragging, cost) => {
    const sky = layer();
    if (sky[i]) { sky[i] = sky[i] === 2 ? 1 : 0; changed(); return true; }
    if (prev) return prev(i, dragging, cost);
    const t = G.map[i]; if (t.b) G.clearBuilding(i); else t.tree = false; // the normal bulldozer
    return true;
  };
}

// ---------- how high must the track be? ----------
// the height of what stands on a tile, in 2D pixels (the sizes js/render.js and features/view3d.js draw, roofs and masts included)
const OTHER = { fire: 30, school: 28, hospital: 34, busstop: 14, subway: 12, trainstation: 34, university: 68, rubble: 5,
  statue: 50, ferris: 62, museum: 42, stadium: 42, airport: 40, spacetower: 162 };
function bldPx(i) {
  const t = G.map[i]; if (!t) return 0;
  const ai = t.b === 'part' ? G.anchorOf(i) : i, a = G.map[ai], b = a.b;
  if (!b || b === 'road' || b === 'rail' || b === 'part') return 0;
  if (G.isZone(b)) {
    const L = a.lvl; if (!L) return 0;
    if (G.isMansion && G.isMansion(a)) return 30;
    if (G.isTech && G.isTech(a)) return (L >= 3 ? 44 : 22) + 6;
    if (b === 'R') return L === 1 ? 24 : L === 2 ? 36 : 68;
    if (b === 'C') return L === 1 ? 24 : L === 2 ? 46 : 52 + (((G.des ? G.des[ai] || 0 : .5) * 30 + 10) | 0) + 32;
    return L === 1 ? 19 : L === 2 ? 36 : 44;
  }
  if (b === 'park') return 0;
  return OTHER[b] || (G.buildings && G.buildings[b] ? 30 : 0);
}
// absolute deck height (2D pixels, terrain included) of every sky tile: the base height, up over what stands below, then smoothed into ramps
function computeHeights(tiles, sky) {
  const N = G.N, H = net.H = new Float32Array(N * N), q = [];
  net.px = tiles.map(bldPx); // what stood below when the heights were worked out (see 'recompute': towers grow with land value)
  tiles.forEach((i, k) => { H[i] = G.map[i].h * G.EL + Math.max(SKY, net.px[k] + CLEAR); q.push(i); });
  for (let k = 0; k < q.length; k++) { // ramp up before a tower and down after it: no neighbour is more than SLOPE lower
    const i = q[k];
    for (const j of nbrs4(i)) if (sky[j] && H[j] < H[i] - SLOPE) { H[j] = H[i] - SLOPE; q.push(j); }
  }
}
// absolute height of the deck on a tile, in 2D pixels (a tile with no track: the base height)
const deckAt = i => (G.sky[i] && net.H[i]) || G.map[i].h * G.EL + SKY;
net.deckAt = deckAt;

// ---------- the network ----------
function nbrs4(i) {
  const N = G.N, x = i % N, y = (i / N) | 0, out = [];
  if (x < N - 1) out.push(i + 1); if (x > 0) out.push(i - 1); if (y < N - 1) out.push(i + N); if (y > 0) out.push(i - N);
  return out;
}
// may a pillar stand on this tile? Not on a building (zones that grew, landmarks, stations...); roads, parks, water, grass yes
function pillarRoom(i) {
  const t = G.map[i]; if (!t) return false;
  const b = t.b === 'part' ? G.map[G.anchorOf(i)].b : t.b;
  if (!b || b === 'road' || b === 'park' || b === 'rubble') return true;
  if (G.isZone(b)) return !(t.b === 'part' ? G.map[G.anchorOf(i)].lvl : t.lvl);
  return false;
}
function bfsPath(from, to) {
  const sky = G.sky, n = sky.length, prev = new Int32Array(n).fill(-2), q = [from]; prev[from] = -1;
  for (let h = 0; h < q.length; h++) {
    const c = q[h];
    if (c === to) { const p = [c]; let k = c; while (prev[k] >= 0) { k = prev[k]; p.push(k); } return p.reverse(); }
    for (const j of nbrs4(c)) if (prev[j] === -2 && sky[j]) { prev[j] = c; q.push(j); }
  }
  return null;
}
function rebuild() {
  net.dirty = false;
  const sky = layer(), N = G.N, tiles = [], stations = [];
  for (let i = 0; i < sky.length; i++) if (sky[i]) { tiles.push(i); if (sky[i] === 2) stations.push(i); }
  net.tiles = tiles; net.stations = stations;
  computeHeights(tiles, sky);
  let sg = tiles.length; for (const i of tiles) sg = (Math.imul(sg, 31) + (net.H[i] | 0) + i) | 0;
  if (sg !== net.sig) { net.sig = sg; if (G.view3d && G.view3d.invalidate) G.view3d.invalidate(); } // the track went up or down: rebuild the 3D mesh
  // pillars: every other tile (and every station and track end) where there is room on the ground
  const pil = new Set();
  for (const i of tiles) {
    if (!pillarRoom(i)) continue;
    const x = i % N, y = (i / N) | 0, nb = nbrs4(i).filter(j => sky[j]);
    if (sky[i] === 2 || (x + y) % 2 === 0 || nb.length < 2 || !nb.some(pillarRoom)) pil.add(i);
  }
  net.pillars = pil;
  // stations joined by track: one train for each hop from a station to the next one
  const seen = new Set(), paths = []; net.connected = new Set();
  for (const s of stations) {
    if (seen.has(s)) continue;
    const comp = [s], vis = new Set([s]), q = [s]; seen.add(s);
    for (let h = 0; h < q.length; h++) for (const j of nbrs4(q[h])) {
      if (vis.has(j) || !sky[j]) continue;
      vis.add(j); q.push(j);
      if (sky[j] === 2 && !seen.has(j)) { seen.add(j); comp.push(j); }
    }
    for (let k = 0; k + 1 < comp.length && paths.length < 10; k++) {
      const p = bfsPath(comp[k], comp[k + 1]);
      if (p && p.length > 1) { paths.push(p); net.connected.add(comp[k]); net.connected.add(comp[k + 1]); }
    }
  }
  net.routes = paths.length;
  // keep the trains that still have the same route (so building more track doesn't reset them)
  const old = new Map(trains.map(t => [t.key, t]));
  trains = paths.map((path, k) => {
    const key = path.join(','), o = old.get(key);
    return o || { key, path, s: Math.min(path.length - 1, CAR_GAP * (CARS - 1)), dir: 1, wait: 1 + k * .8, train: true, riders: 0 }; // all 3 cars on the track
  });
}
const ensure = () => { if (net.dirty && G.map.length) rebuild(); };
// what stands below changes where pillars can go
for (const ev of ['placed', 'cleared', 'destroyed', 'levelChanged', 'begin']) G.on(ev, () => { net.dirty = true; });
net.rebuild = () => { net.dirty = true; ensure(); };
net.trains = () => { ensure(); return trains; };

// position along a path at float s: grid x, y, height (elevation steps, the sky included), direction
function posAlong(path, s) {
  const N = G.N, L = path.length;
  s = G.clamp(s, 0, L - 1);
  let k = Math.min(L - 2, Math.floor(s)); if (k < 0) k = 0;
  const f = L < 2 ? 0 : s - k, a = path[k], b = path[Math.min(L - 1, k + 1)];
  const ax = a % N, ay = (a / N) | 0, bx = b % N, by = (b / N) | 0;
  let dx = bx - ax, dy = by - ay; if (!dx && !dy) dx = 1;
  const ha = deckAt(a) / G.EL, hb = deckAt(b) / G.EL, ga = G.map[a].h, gb = G.map[b].h; // elevation steps; the train follows the sloped deck
  return { gx: ax + (bx - ax) * f, gy: ay + (by - ay) * f, h: ha + (hb - ha) * f, gh: ga + (gb - ga) * f, dx, dy, pitch: (hb - ha) * G.EL };
}
const cars = (t, s) => { const out = []; for (let w = 0; w < CARS; w++) out.push(posAlong(t.path, s - t.dir * w * CAR_GAP)); return out; };
net.cars = t => cars(t, t.s);

// ---------- running the trains ----------
G.on('frame', dt => {
  if (!G.playing) return;
  ensure();
  const mult = G.speed ? Math.min(2.2, G.SPEEDS[G.speed]) : 0;
  if (!mult || !trains.length) return;
  // trains don't run into each other where they share track (same idea as features/transit.js)
  const all = [];
  for (const t of trains) for (const q of cars(t, t.s)) all.push([q.gx, q.gy, t]);
  const inWay = (t, ns) => {
    const a = posAlong(t.path, ns), b = posAlong(t.path, t.s);
    for (const [x, y, o] of all) {
      if (o === t) continue;
      const dn = Math.hypot(a.gx - x, a.gy - y);
      if (dn < TRAIN_ROOM + Math.abs(ns - t.s) && dn < Math.hypot(b.gx - x, b.gy - y)) return true;
    }
    return false;
  };
  for (const t of trains) {
    if (t.wait > 0) { t.wait -= dt * mult; continue; }
    if (t.turn) { // leaving a station: the last car leads now, so all 3 cars stayed on the track during the stop
      t.turn = false;
      const tail = t.s - t.dir * CAR_GAP * (CARS - 1);
      if (tail >= 0 && tail <= t.path.length - 1) t.s = tail;
      t.dir = -t.dir;
    }
    const step = t.dir * dt * 3.4 * mult;
    if (inWay(t, t.s + step)) { // wait; if it never clears, back out the way it came
      t.block = (t.block || 0) + dt * mult;
      const tail = t.s - t.dir * CAR_GAP * (CARS - 1);
      if (t.block > (t.patience || (t.patience = 3 + Math.random() * 3)) && tail >= 0 && tail <= t.path.length - 1) {
        t.s = tail; t.dir = -t.dir; t.block = 0; t.patience = 0;
      }
      continue;
    }
    t.block = 0; t.s += step;
    if (t.s >= t.path.length - 1 && t.dir > 0) { t.s = t.path.length - 1; t.turn = true; t.wait = 2; t.riders = (t.riders || 0) + 1; }
    else if (t.s <= 0 && t.dir < 0) { t.s = 0; t.turn = true; t.wait = 2; t.riders = (t.riders || 0) + 1; }
  }
});

// ---------- effects: fewer cars, happier people ----------
G.on('trafficRelief', rel => {
  ensure();
  for (const s of net.connected) { const [x, y] = G.xy(s); G.spread(rel, x, y, 6, .35); }
});
G.on('landValue', des => {
  ensure();
  for (const s of net.connected) { const [x, y] = G.xy(s); G.spread(des, x, y, 4, .05); }
});
G.on('recompute', S => {
  // a big shop tower grows with land value (taxes, rules) without any building event: lift the track when it does
  if (!net.dirty && net.tiles && net.px && net.tiles.some((i, k) => bldPx(i) !== net.px[k])) net.dirty = true;
  ensure();
  if (!net.connected.size) { net.riders = 0; return; }
  S.happy += Math.min(4, net.connected.size * .7);
  // riders: people living near a connected sky station
  let people = 0; const seen = new Set();
  for (const s of net.connected) {
    const [x, y] = G.xy(s);
    for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
      if (!G.inb(x + dx, y + dy)) continue; const j = G.idx(x + dx, y + dy);
      if (seen.has(j)) continue; seen.add(j);
      const t = G.map[j]; if (t.b === 'R') people += G.residents(t);
    }
  }
  net.riders = Math.round(people * .3);
});
G.on('advisorTips', tips => {
  ensure();
  if (net.stations.length === 1) tips.push(['sky1', '🚝 Build a second 🚉 Sky station on the same sky track so sky trains can run!']);
  else if (net.stations.length > 1 && !net.routes) tips.push(['sky2', '🚝 Join your 🚉 Sky stations with 🚝 Sky track so the trains can run.']);
  else if (net.tiles.length && !net.stations.length) tips.push(['sky0', '🚝 Put 🚉 Sky stations on your sky track so trains can run.']);
});
G.on('infoRows', (rows, i) => {
  const s = skyAt(i); if (!s) return rows;
  ensure();
  rows.push(['🚝 Up above', s === 2 ? 'Sky station' : 'Sky track']);
  if (s === 2) rows.push(['Sky trains', net.connected.has(i) ? `✅ Running · ${G.fmt(net.riders)} riders` : '❌ Build another 🚉 on the same track']);
  return rows;
});
{ // sky track shows up in the 🚇 Transit view
  const o = G.overlays.find(o => o.id === 'transit');
  if (o) { const c0 = o.color; o.color = i => { const s = skyAt(i); return s === 2 ? 'rgba(80,220,255,.9)' : s ? 'rgba(130,200,255,.7)' : c0(i); }; }
}

// ---------- 2D drawing: up in the air, in depth order with everything else ----------
const links = i => { const N = G.N, x = i % N, y = (i / N) | 0; return DIRS.filter(([dx, dy]) => G.inb(x + dx, y + dy) && G.sky[G.idx(x + dx, y + dy)]); };
// the deck's shadow on the ground (not on top of buildings)
G.on('drawTileAfter', (t, x, y, gx, gy, i) => {
  if (!skyAt(i) || (G.view3d && G.view3d.active) || !pillarRoom(i)) return;
  const { ctx, poly } = G.gfx, P = (u, v) => [x + (u - v) * HW + 6, y + (u + v) * HH + 2];
  ctx.globalAlpha = .2;
  const W = skyAt(i) === 2 ? .42 : .22;
  poly([...P(-W, -W), ...P(W, -W), ...P(W, W), ...P(-W, W)], '#000');
  for (const [dx, dy] of links(i)) {
    const ex = -dy * W, ey = dx * W;
    poly([...P(ex, ey), ...P(-ex, -ey), ...P(dx * .5 - ex, dy * .5 - ey), ...P(dx * .5 + ex, dy * .5 + ey)], '#000');
  }
  ctx.globalAlpha = 1;
});
const CONCRETE = [214, 214, 218], DECK = [236, 238, 242], STRIPE = [60, 130, 220];
function drawSky(i) {
  const { ctx, sh, poly, box } = G.gfx, N = G.N, gx = i % N, gy = (i / N) | 0, t = G.map[i], st = G.sky[i] === 2;
  const gz = t.h * G.EL, zc = deckAt(i), ox = (gx - gy) * HW, oy = (gx + gy) * HH;
  const P = (u, v, z) => [ox + (u - v) * HW, oy + (u + v) * HH - z];
  const Q = (u, v, z) => P(u, v, z); // (for readability below)
  const TH = 4;
  if (net.pillars.has(i)) { // a concrete pillar with a little cap
    const [px, py] = P(0, 0, gz);
    box(px, py, .08, zc - gz - TH - 2, CONCRETE);
    box(px, py - (zc - gz - TH - 3), .16, 2, [196, 196, 202]);
  }
  const W = st ? .44 : .24, L = links(i);
  const seg = (dx, dy) => { // deck from the middle of the tile to the edge, sloping to meet the neighbour's height
    const j = G.idx(gx + dx, gy + dy), ze = (zc + deckAt(j)) / 2, ex = -dy * W, ey = dx * W;
    const A = [ex, ey, zc], Bq = [-ex, -ey, zc], Cq = [dx * .5 - ex, dy * .5 - ey, ze], D = [dx * .5 + ex, dy * .5 + ey, ze];
    const [s0, s1] = dx - dy > 0 ? [A, D] : [Bq, Cq]; // the side you can see
    poly([...Q(...s0), ...Q(...s1), ...Q(s1[0], s1[1], s1[2] - TH), ...Q(s0[0], s0[1], s0[2] - TH)], sh(CONCRETE, .78));
    poly([...Q(...A), ...Q(...Bq), ...Q(...Cq), ...Q(...D)], sh(DECK));
    // two blue rails
    ctx.lineWidth = 1.2; ctx.strokeStyle = sh(STRIPE); ctx.beginPath();
    for (const o of [-.1, .1]) { const a = Q(-dy * o, dx * o, zc + .5), b = Q(dx * .5 - dy * o, dy * .5 + dx * o, ze + .5); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    ctx.stroke();
  };
  for (const [dx, dy] of L) if (dx + dy < 0) seg(dx, dy); // the back half first
  // the middle square (a platform at stations)
  poly([...Q(W, -W, zc), ...Q(W, W, zc), ...Q(W, W, zc - TH), ...Q(W, -W, zc - TH)], sh(CONCRETE, .86));
  poly([...Q(-W, W, zc), ...Q(W, W, zc), ...Q(W, W, zc - TH), ...Q(-W, W, zc - TH)], sh(CONCRETE, .7));
  poly([...Q(-W, -W, zc), ...Q(W, -W, zc), ...Q(W, W, zc), ...Q(-W, W, zc)], sh(st ? [205, 210, 220] : DECK));
  if (!L.length) { // a lonely piece: show its rails anyway
    ctx.lineWidth = 1.2; ctx.strokeStyle = sh(STRIPE); ctx.beginPath();
    for (const o of [-.1, .1]) { const a = Q(-W, o, zc + .5), b = Q(W, o, zc + .5); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    ctx.stroke();
  }
  for (const [dx, dy] of L) if (dx + dy > 0) seg(dx, dy);
  if (st) drawStation(i, P, gz, zc, L);
}
function drawStation(i, P, gz, zc, L) {
  const { ctx, sh, poly } = G.gfx;
  const alongX = !L.length || L.some(([dx]) => dx), side = (u, v) => alongX ? [u, v] : [v, u];
  // stairs down to the ground at the front edge
  const steps = 8;
  for (let k = 0; k < steps; k++) {
    const u0 = -.4 + k * .1, z = gz + (zc - gz) * (k + 1) / steps;
    const [a, b] = side(u0, .46), [c, d] = side(u0 + .1, .46), [e, f] = side(u0 + .1, .3), [g, h] = side(u0, .3);
    poly([...P(a, b, z), ...P(c, d, z), ...P(e, f, z), ...P(g, h, z)], sh([200, 200, 205]));
    poly([...P(a, b, z), ...P(c, d, z), ...P(c, d, gz), ...P(a, b, gz)], sh([180, 180, 186], .8));
  }
  // canopy on four posts
  ctx.fillStyle = sh([90, 95, 110]);
  for (const [u, v] of [[-.38, -.38], [.38, -.38], [-.38, .38], [.38, .38]]) { const [x, y] = P(u, v, zc); ctx.fillRect(x - .7, y - 15, 1.4, 15); }
  const r = .48, zr = zc + 15;
  poly([...P(-r, -r, zr), ...P(r, -r, zr), ...P(r, r, zr), ...P(-r, r, zr)], sh(STRIPE));
  poly([...P(-r, r, zr), ...P(r, r, zr), ...P(r, r, zr - 2), ...P(-r, r, zr - 2)], sh(STRIPE, .7));
  poly([...P(r, -r, zr), ...P(r, r, zr), ...P(r, r, zr - 2), ...P(r, -r, zr - 2)], sh(STRIPE, .85));
  if (G.light.night) { ctx.fillStyle = 'rgba(255,230,150,.35)'; const [x, y] = P(0, 0, zc); ctx.beginPath(); ctx.ellipse(x, y, 18, 9, 0, 0, 7); ctx.fill(); }
}
G.on('sprites', list => {
  if (G.view3d && G.view3d.active) return; // 3D draws its own (see mesh3d below)
  ensure();
  const z = G.cam.z, x0 = G.cam.x - G.W / 2 / z - 80, x1 = G.cam.x + G.W / 2 / z + 80, y0 = G.cam.y - G.H / 2 / z - 40, y1 = G.cam.y + G.H / 2 / z + 140;
  const vis = (gx, gy) => { const wx = (gx - gy) * HW, wy = (gx + gy) * HH; return wx > x0 && wx < x1 && wy > y0 && wy < y1; };
  const N = G.N;
  for (const i of net.tiles) { const gx = i % N, gy = (i / N) | 0; if (vis(gx, gy)) list.push({ gx, gy, draw: () => drawSky(i) }); }
  for (const t of trains) cars(t, t.s).forEach((q, w) => {
    if (!vis(q.gx, q.gy)) return;
    const dx = q.dx * t.dir, dy = q.dy * t.dir, body = w === 0 || w === CARS - 1 ? [228, 236, 248] : [242, 244, 248];
    list.push({ gx: q.gx + .2, gy: q.gy + .2, draw: () => {
      const gi = G.idx(Math.round(q.gx), Math.round(q.gy));
      if (pillarRoom(gi)) { // a soft shadow on the ground
        const { ctx } = G.gfx, gz = q.gh * G.EL, sx = (q.gx - q.gy) * HW + 6, sy = (q.gx + q.gy) * HH - gz + 2;
        ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.beginPath(); ctx.ellipse(sx, sy, 10, 5, 0, 0, 7); ctx.fill();
      }
      G.drawVehicle(q.gx, q.gy, q.h, dx, dy, .29, .13, w === 0 ? 8.5 : 7.5, body, [60, 130, 220]);
    } });
  });
});

// ---------- 3D: guideway, pillars, stations and trains (features/view3d.js) ----------
G.on('mesh3d', (P, kind) => {
  ensure();
  const N = G.N, PX = P.PX, base = i => G.map[i].h * G.EL * PX, top = i => deckAt(i) * PX, C3 = P.C;
  if (kind === 'static') {
    for (const i of net.tiles) {
      const gx = i % N, gz = (i / N) | 0, x = gx + .5, z = gz + .5, g = base(i), y = top(i), up = y - g, st = G.sky[i] === 2, L = links(i);
      const W = st ? .9 : .46, T = .08;
      P.box(x, z, W, W, y - T, T, DECK);
      for (const [dx, dz] of L) { // deck towards each neighbour, and its rails
        const ye = (y + top(G.idx(gx + dx, gz + dz))) / 2, K = 3; // the half-deck slopes: a few short slices, each at its own height
        for (let k = 0; k < K; k++) {
          const yy = y + (ye - y) * (k + .5) / K, c = (k + .5) / (2 * K), l = .5 / K + .01;
          if (dx) { P.box(x + dx * c, z, l, .46, yy - T, T, DECK); for (const o of [-.1, .1]) P.box(x + dx * c, z + o, l, .03, yy, .02, STRIPE); }
          else { P.box(x, z + dz * c, .46, l, yy - T, T, DECK); for (const o of [-.1, .1]) P.box(x + o, z + dz * c, .03, l, yy, .02, STRIPE); }
        }
      }
      if (net.pillars.has(i)) { P.box(x, z, .14, .14, g, up - T, CONCRETE); P.box(x, z, .3, .3, y - T - .05, .05, [196, 196, 202]); }
      if (st) { // canopy on posts, and stairs down to the ground
        const alongX = !L.length || L.some(([dx]) => dx);
        for (const [a, b] of [[-.4, -.4], [.4, -.4], [-.4, .4], [.4, .4]]) P.box(x + a, z + b, .03, .03, y, .42, [90, 95, 110]);
        P.box(x, z, 1, 1, y + .42, .04, STRIPE);
        for (let k = 0; k < 8; k++) {
          const u = -.4 + k * .1 + .05, h = (y - g) * (k + 1) / 8;
          if (alongX) P.box(x + u, z + .38, .1, .16, g, h, [200, 200, 205]); else P.box(x + .38, z + u, .16, .1, g, h, [200, 200, 205]);
        }
      }
    }
  } else if (kind === 'dynamic') {
    for (const t of trains) cars(t, t.s).forEach((q, w) => {
      if (t.rider && w === 1) return; // the car you ride in is drawn from inside (features/walkmore.js)
      const x = q.gx + .5, z = q.gy + .5, y = q.h * G.EL * PX + .02, along = Math.abs(q.dx) > 0;
      const len = .58, wid = .26, hh = (w === 0 ? 8.5 : 7.5) * PX * 1.4, body = w === 0 || w === CARS - 1 ? [228, 236, 248] : [242, 244, 248];
      P.box(x, z, along ? len : wid, along ? wid : len, y, hh, body);
      P.box(x, z, (along ? len : wid) * 1.02, (along ? wid : len) * 1.02, y + hh * .45, hh * .32, G.light.night ? [255, 216, 119] : [60, 130, 220]);
      P.box(x, z, (along ? len : wid) * .9, (along ? wid : len) * .9, y + hh, .02, STRIPE);
    });
  }
});
// the 3D walker bumps into pillars (but walks right under the track)
G.on('walkBlocked', (x, z, body) => {
  if (!net.pillars.size) return false;
  const N = G.N, R = .07 + body;
  for (let gz = Math.floor(z - R - .5); gz <= Math.floor(z + R + .5); gz++) for (let gx = Math.floor(x - R - .5); gx <= Math.floor(x + R + .5); gx++) {
    if (gx < 0 || gz < 0 || gx >= N || gz >= N || !net.pillars.has(gz * N + gx)) continue;
    if (Math.abs(x - gx - .5) < R && Math.abs(z - gz - .5) < R) return true;
  }
  return false;
});
})();
