// Real traffic: commuters drive from their homes to jobs (and back) along the road network.
// - Once a day: every home/job finds its access road, K "flow fields" (multi-source BFS from job roads)
//   give every road tile a shortest route to a job. Commuter counts are pushed down those trees to get
//   trips per road tile -> congestion (smoothed). Transit features reduce it via G.emit('trafficRelief', relief).
// - Every frame: cars spawn at homes (more at rush hour), follow a cached path, keep their lane, slow down on
//   busy roads and queue behind each other. Max 250 cars.
// Shared API on G.traffic: cars, cong, trips, relief, stats, hour(), accessRoad(i), commute(home, k),
//   carWorld(car), homes(). Overlay 'traffic'. Saves only G.ext.traffic = { v }.
(() => {
'use strict';
const K = 4, CAP = 900, MAXCARS = 250, GAP = .34;
const HW = G.HW, HH = G.HH;
G.flags.coreCars = false;

const T = G.traffic = {
  cars: [], cong: new Float32Array(0), trips: new Float32Array(0), relief: new Float32Array(0),
  stats: { commuters: 0, unreachable: 0, jammed: 0, busy: 0, avg: 0, happyPen: 0, jobs: 0 },
  workMs: 0, // time of the last daily computation (for tests)
};

let N2 = 0, access, pen, fields = [], homes = [], jobAt = [], jobsCount = 0, dirty = true, haveCong = false;
let pathCache = new Map(), lastBuild = -99;

function alloc() {
  const n = G.N * G.N; if (n === N2 && fields.length) return;
  N2 = n;
  access = new Int32Array(n).fill(-1); pen = new Float32Array(n);
  T.trips = new Float32Array(n); T.relief = new Float32Array(n); T.cong = new Float32Array(n);
  fields = [];
  for (let g = 0; g < K; g++) fields.push({ dist: new Int32Array(n).fill(-1), par: new Int32Array(n).fill(-1), root: new Int32Array(n),
    order: new Int32Array(n), cnt: 0, pc: new Float32Array(n), flow: new Float32Array(n) });
  homes = []; jobAt = []; dirty = true; haveCong = false; pathCache.clear(); T.cars = [];
}

// nearest road within manhattan distance 2 (same rule as the core's "road nearby")
const OX = [1, -1, 0, 0, 2, -2, 0, 0, 1, 1, -1, -1], OY = [0, 0, 1, -1, 0, 0, 2, -2, 1, -1, 1, -1];
function accessRoad(i) {
  const N = G.N, x = i % N, y = (i / N) | 0, m = G.map;
  for (let k = 0; k < 12; k++) {
    const xx = x + OX[k], yy = y + OY[k];
    if (xx >= 0 && yy >= 0 && xx < N && yy < N && m[yy * N + xx].b === 'road') return yy * N + xx;
  }
  return -1;
}
// cheap integer hash -> 0..K-1
const ihash = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 13; return (h >>> 0) % K; };
T.accessRoad = i => (access && access[i] >= 0 && G.map[access[i]] && G.map[access[i]].b === 'road') ? access[i] : accessRoad(i);
const groupOf = (h, k) => ihash(h, k + 1);

function bfs(F, srcs) {
  const N = G.N, m = G.map, dist = F.dist, par = F.par, root = F.root, order = F.order;
  dist.fill(-1); par.fill(-1);
  let head = 0, tail = 0;
  for (const r of srcs) if (dist[r] < 0) { dist[r] = 0; root[r] = r; order[tail++] = r; }
  while (head < tail) {
    const n = order[head++], x = n % N, d = dist[n] + 1, rt = root[n];
    if (x < N - 1) { const j = n + 1; if (dist[j] < 0 && m[j].b === 'road') { dist[j] = d; par[j] = n; root[j] = rt; order[tail++] = j; } }
    if (x > 0) { const j = n - 1; if (dist[j] < 0 && m[j].b === 'road') { dist[j] = d; par[j] = n; root[j] = rt; order[tail++] = j; } }
    if (n + N < N2) { const j = n + N; if (dist[j] < 0 && m[j].b === 'road') { dist[j] = d; par[j] = n; root[j] = rt; order[tail++] = j; } }
    if (n - N >= 0) { const j = n - N; if (dist[j] < 0 && m[j].b === 'road') { dist[j] = d; par[j] = n; root[j] = rt; order[tail++] = j; } }
  }
  F.cnt = tail;
}

function buildFields() {
  const m = G.map, jobs = [], all = [];
  homes = []; jobAt = [];
  for (let g = 0; g < K; g++) { jobs.push([]); jobAt.push(new Map()); }
  for (let i = 0; i < N2; i++) {
    const t = m[i];
    if (!G.isZone(t.b) || !t.lvl) { access[i] = -1; continue; }
    const r = accessRoad(i); access[i] = r; if (r < 0) continue;
    if (t.b === 'R') homes.push(i);
    else {
      const g = ihash(i, 777);
      jobs[g].push(r); if (!jobAt[g].has(r)) jobAt[g].set(r, i); all.push(r, i);
    }
  }
  jobsCount = all.length / 2;
  for (let g = 0; g < K; g++) {
    if (!jobs[g].length) for (let a = 0; a < all.length; a += 2) { jobs[g].push(all[a]); if (!jobAt[g].has(all[a])) jobAt[g].set(all[a], all[a + 1]); }
    bfs(fields[g], jobs[g]);
  }
  pathCache.clear(); dirty = false;
}

// radius-2 falloff kernel [dx, dy, weight] (same shape as G.spread, precomputed)
const KER = [];
for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const d = Math.hypot(dx, dy); if (d <= 2) KER.push(dx, dy, 1 - d / 3); }
// the daily traffic count
function daily() {
  if (!G.map.length) return;
  const t0 = performance.now();
  alloc();
  if (dirty && (G.day - lastBuild >= 2 || !homes.length || G.day < lastBuild)) { buildFields(); lastBuild = G.day; }
  const m = G.map, trips = T.trips, relief = T.relief, cong = T.cong;
  trips.fill(0);
  for (let g = 0; g < K; g++) fields[g].flow.fill(0);
  let commuters = 0, unreach = 0;
  for (const h of homes) {
    const t = m[h]; if (t.b !== 'R' || !t.lvl) continue;
    const r = access[h]; if (r < 0 || m[r].b !== 'road') continue;
    const w = G.residents(t) * .55 / K;
    for (let g = 0; g < K; g++) {
      const F = fields[g];
      if (F.dist[r] >= 0) { F.flow[r] += w; commuters += w; } else if (jobsCount) unreach += w;
    }
  }
  for (let g = 0; g < K; g++) {
    const F = fields[g], flow = F.flow, par = F.par, order = F.order;
    for (let k = F.cnt - 1; k >= 0; k--) {
      const n = order[k], f = flow[n]; if (!f) continue;
      trips[n] += f; const p = par[n]; if (p >= 0) flow[p] += f;
    }
  }
  relief.fill(0);
  G.emit('trafficRelief', relief); // transit adds 0..1 "share of trips taken off the road" per tile
  let busy = 0, jammed = 0, roads = 0, over = 0, sum = 0, wsum = 0;
  for (let i = 0; i < N2; i++) {
    if (relief[i] > .8) relief[i] = .8;
    if (m[i].b !== 'road') { cong[i] = 0; continue; }
    const c = trips[i] * (1 - relief[i]) / CAP;
    cong[i] = haveCong ? cong[i] * .5 + c * .5 : c;
    roads++; if (cong[i] > .7) busy++; if (cong[i] > 1.1) jammed++;
    over += Math.max(0, cong[i] - .8); sum += cong[i] * trips[i]; wsum += trips[i];
  }
  haveCong = true;
  for (let g = 0; g < K; g++) {
    const F = fields[g], pc = F.pc, par = F.par, order = F.order;
    for (let k = 0; k < F.cnt; k++) { const n = order[k], p = par[n]; pc[n] = cong[n] + (p >= 0 ? pc[p] : 0); }
  }
  // land value: noisy, jammed roads make the land next to them a little less nice
  pen.fill(0);
  const N = G.N;
  for (let i = 0; i < N2; i++) {
    if (!(cong[i] > .7)) continue;
    const s = Math.min(.08, (cong[i] - .7) * .07), x = i % N, y = (i / N) | 0;
    for (let k = 0; k < KER.length; k += 3) {
      const xx = x + KER[k], yy = y + KER[k + 1];
      if (xx >= 0 && yy >= 0 && xx < N && yy < N) pen[yy * N + xx] += s * KER[k + 2];
    }
  }
  Object.assign(T.stats, { commuters: Math.round(commuters), unreachable: Math.round(unreach), jammed, busy, roads, jobs: jobsCount,
    avg: wsum ? sum / wsum : 0, happyPen: Math.min(8, roads ? over / roads * 40 : 0) });
  T.workMs = performance.now() - t0;
}
T.update = daily;
T.homes = () => homes;
T.markDirty = () => { dirty = true; lastBuild = -99; };

// commute info for resident k of home h: { reachable, job, len, cong (average congestion on the way) }
T.commute = (h, k) => {
  if (!N2 || !fields.length) return { reachable: false, job: -1, len: 0, cong: 0 };
  const r = access[h] >= 0 ? access[h] : accessRoad(h);
  if (r < 0) return { reachable: false, job: -1, len: 0, cong: 0, noRoad: true };
  const g = groupOf(h, k), F = fields[g], d = F.dist[r];
  if (d < 0) return { reachable: false, job: -1, len: 0, cong: 0, noJobs: !jobsCount };
  return { reachable: true, job: jobAt[g].get(F.root[r]) ?? -1, len: d + 1, cong: F.pc[r] / (d + 1) };
};
T.unreachableHome = h => {
  if (!jobsCount || !access || access[h] < 0) return false;
  const r = access[h]; for (let g = 0; g < K; g++) if (fields[g].dist[r] >= 0) return false; return true;
};

function pathFor(h, g) {
  const key = h * K + g;
  if (pathCache.has(key)) return pathCache.get(key);
  const r = access[h], F = fields[g];
  let path = null;
  if (r >= 0 && F.dist[r] >= 0) {
    path = [r]; let n = r, guard = 0;
    while (F.par[n] >= 0 && guard++ < N2) { n = F.par[n]; path.push(n); }
  }
  if (pathCache.size > 5000) pathCache.clear();
  pathCache.set(key, path);
  return path;
}

// time of day: hour 0..24 (each day starts at 6 AM)
T.hour = () => G.hour();
function rush() {
  const h = T.hour();
  if (h >= 6.5 && h < 9.5) return { amt: 1, work: .88 };
  if (h >= 16 && h < 19) return { amt: 1, work: .12 };
  if (h >= 22 || h < 5) return { amt: .15, work: .5 };
  return { amt: .5, work: .5 };
}
T.rush = rush;

function spawn(r) {
  const h = homes[(Math.random() * homes.length) | 0], t = G.map[h];
  if (!t || t.b !== 'R' || !t.lvl) return;
  const ar = access[h]; if (ar < 0 || G.map[ar].b !== 'road') return;
  if (Math.random() < T.relief[ar]) return; // this person took the bus / subway
  const k = (Math.random() * Math.max(1, Math.min(60, G.residents(t)))) | 0, g = groupOf(h, k);
  const path = pathFor(h, g); if (!path || path.length < 2) return;
  const toWork = Math.random() < r.work;
  const car = { path: toWork ? path : path.slice().reverse(), k: 0, p: 0, sp: 2.1 + Math.random() * .8, wait: 0,
    c: G.CAR_COLORS[(Math.random() * G.CAR_COLORS.length) | 0], kd: Math.random() < .07 ? 2 : Math.random() < .1 ? 1 : 0, // car, van or lorry
      home: h, who: k, toWork, gone: false };
  T.cars.push(car);
  return car;
}
function remove(c) { c.gone = true; return false; }

// who is on which road piece (a -> b, one lane each way): a tile-bucket lookup, so a car only looks at cars on
// its own piece of road and the next one, never at every other car. Buses are in it too (they are longer).
let occ = new Map(), stamp = 0;
const segKey = (a, b) => a * N2 + b;
function addOcc(key, v) { let l = occ.get(key); if (!l) occ.set(key, l = []); l.push(v); }
function buildOcc() {
  occ = new Map();
  for (const c of T.cars) if (!c.gone) addOcc(segKey(c.path[c.k], c.path[c.k + 1]), c);
  // other things on the road that cars must wait behind (buses, parades): add(from, to, howFar 0..1, extraLength)
  G.emit('trafficGhosts', (a, b, p, len = 0, who = null) => { if (G.map[a] && G.map[b]) addOcc(segKey(a, b), { ghost: true, p, len, who }); });
}
// the road piece a bus is on: [from, to, how far along 0..1]
T.busSeg = b => {
  const n = b.path.length; if (n < 2) return null;
  const k = G.clamp(Math.floor(b.s), 0, n - 2), f = G.clamp(b.s - k, 0, 1);
  return b.dir > 0 ? [b.path[k], b.path[k + 1], f] : [b.path[k + 1], b.path[k], 1 - f];
};
// is a car (or another bus, a parade, a walker) just in front of p on road piece a -> b? (buses wait for it; a bus skips only its own ghost)
T.carAhead = (a, b, p, gap, self) => {
  const l = occ.get(segKey(a, b)); if (!l) return false;
  for (const c of l) if (!c.gone && (!c.ghost || c.who !== self) && c.p > p && c.p - p - (c.len || 0) < gap) return true;
  return false;
};
// how far the car can drive without touching anyone in front (same piece of road, or the back of the next piece)
const onSeg = (o, a, b) => o.ghost || (o.path[o.k] === a && o.path[o.k + 1] === b);
function limitFor(c, l, idx) {
  const a = c.path[c.k], b = c.path[c.k + 1];
  let lim = 9;
  for (let j = 0; j < l.length; j++) {
    const o = l[j]; if (o === c || o.gone || !onSeg(o, a, b)) continue;
    if (o.p > c.p || (o.p === c.p && j < idx)) lim = Math.min(lim, o.p - GAP - (o.len || 0));
  }
  if (c.k + 2 < c.path.length) {
    const n2 = c.path[c.k + 2], nl = occ.get(segKey(b, n2));
    if (nl) for (const o of nl) if (o !== c && !o.gone && onSeg(o, b, n2)) lim = Math.min(lim, 1 + o.p - GAP - (o.len || 0));
  }
  return lim;
}
T.limitFor = c => limitFor(c, occ.get(segKey(c.path[c.k], c.path[c.k + 1])) || [], -1);

function updateCars(dt) {
  if (!G.playing || !N2) return;
  const S = G.S, r = rush();
  const target = Math.floor(Math.min(MAXCARS, S.pop / 14, S.roads * .7) * r.amt);
  buildOcc();
  for (let n = 0; n < 6 && T.cars.length < target && homes.length; n++) {
    const c = spawn(r); if (!c) continue;
    const key = segKey(c.path[0], c.path[1]), l = occ.get(key);
    if (l && l.some(o => o.p - (o.len || 0) < GAP + .05)) { T.cars.pop(); continue; } // no room to pull out yet
    addOcc(key, c);
  }
  const mult = G.speed ? Math.min(2.2, G.SPEEDS[G.speed]) : 0;
  if (!mult || !dt) return;
  const m = G.map, cong = T.cong, me = ++stamp;
  for (const l of [...occ.values()]) {
    if (l.length > 1) l.sort((a, b) => b.p - a.p); // front-most first
    for (let idx = 0; idx < l.length; idx++) {
      const c = l[idx];
      if (c.ghost || c.gone || c.moved === me) continue;
      c.moved = me;
      const a = c.path[c.k], b = c.path[c.k + 1];
      if (m[a].b !== 'road' || m[b].b !== 'road') { c.gone = true; continue; }
      const slow = 1 / (1 + Math.max(0, cong[a] - .5) * 1.3);
      const np = Math.min(c.p + dt * c.sp * mult * Math.max(.22, slow), limitFor(c, l, idx));
      // stuck for a long time (a jam that won't clear)? this driver gives up, so nobody waits forever
      if (np <= c.p + 1e-4) { c.wait += dt; if (c.wait > 7) c.gone = true; } else c.wait = 0;
      c.p = Math.max(c.p, np);
      if (c.p >= 1) {
        if (c.k + 2 >= c.path.length) c.gone = true; // arrived
        else { c.k++; c.p -= 1; if (c.p > .99) c.p = .99; addOcc(segKey(c.path[c.k], c.path[c.k + 1]), c); } // now on the next piece
      }
    }
  }
  T.cars = T.cars.filter(c => !c.gone);
}
T.updateCars = updateCars;

// world position of a car (same maths as G.drawCar, lane included)
T.carWorld = (c, lane = 4.5) => {
  const N = G.N, a = c.path[c.k], b = c.path[c.k + 1], p = c.p;
  const ax = a % N, ay = (a / N) | 0, bx = b % N, by = (b / N) | 0;
  const gx = ax + (bx - ax) * p, gy = ay + (by - ay) * p, h = G.map[a].h + (G.map[b].h - G.map[a].h) * p;
  let x = (gx - gy) * HW, y = (gx + gy) * HH - h * G.EL;
  const dx = (bx - ax - (by - ay)) * HW, dy = (bx - ax + by - ay) * HH, len = Math.hypot(dx, dy) || 1;
  return [x - dy / len * lane, y + dx / len * lane * .5];
};

// ---------- hooks ----------
G.on('allocMaps', () => { N2 = 0; fields = []; });
G.on('newCity', () => { G.ext.traffic = { v: 1 }; alloc(); dirty = true; haveCong = false; T.cars = []; });
G.on('load', () => { if (!G.ext.traffic) G.ext.traffic = { v: 1 }; alloc(); dirty = true; haveCong = false; T.cars = []; });
G.on('begin', () => { alloc(); dirty = true; lastBuild = -99; daily(); });
for (const ev of ['built', 'placed', 'cleared', 'destroyed']) G.on(ev, () => { dirty = true; });
G.on('levelChanged', (i, o, n) => { if (!o || !n) dirty = true; });
G.on('day', daily);
G.on('frame', dt => { G.flags.coreCars = false; updateCars(dt); });
G.on('landValue', des => {
  if (!pen || pen.length !== des.length) return;
  for (let i = 0; i < des.length; i++) if (pen[i] > 0) des[i] = Math.max(0, des[i] - Math.min(.15, pen[i]));
});
G.on('recompute', S => { S.happy -= T.stats.happyPen || 0; });
G.on('advisorTips', tips => {
  const s = T.stats;
  if (s.jobs && s.unreachable > 10 && s.unreachable > (s.commuters + s.unreachable) * .05)
    tips.push(['commute', "🚧 Some people can't reach work! Connect their homes to shops and factories with roads."]);
  if (s.jammed >= 6) tips.push(['traffic', '🚗 Traffic jams! Add more roads, 🚏 Bus Stops or a 🚇 Subway. Check the 🚗 Traffic view.']);
});

G.on('sprites', list => {
  const cars = T.cars; if (!cars.length) return;
  const N = G.N, z = G.cam.z, x0 = G.cam.x - G.W / 2 / z - 40, x1 = G.cam.x + G.W / 2 / z + 40;
  const y0 = G.cam.y - G.H / 2 / z - 60, y1 = G.cam.y + G.H / 2 / z + 60;
  for (const c of cars) {
    const a = c.path[c.k], b = c.path[c.k + 1];
    const ax = a % N, ay = (a / N) | 0, bx = b % N, by = (b / N) | 0;
    const gx = ax + (bx - ax) * c.p, gy = ay + (by - ay) * c.p, wx = (gx - gy) * HW, wy = (gx + gy) * HH;
    // 3D (and the walker's car colliders) needs every car, not only the ones in the old 2D view
    if (!(G.view3d && G.view3d.active) && (wx < x0 || wx > x1 || wy < y0 || wy > y1)) continue;
    list.push({ gx, gy, draw: () => G.drawCar(a, b, c.p, c.c, undefined, c.kd) });
  }
});

const level = c => c < .35 ? 0 : c < .7 ? 1 : c < 1.1 ? 2 : 3;
T.level = level;
T.label = c => ['🟢 Light', '🟡 Busy', '🟠 Very busy', '🔴 Jammed'][level(c)];
G.registerOverlay({ id: 'traffic', label: '🚗 Traffic', color: i => {
  const t = G.map[i];
  if (t.b === 'road') {
    const c = T.cong[i] || 0;
    return ['rgba(70,200,90,.45)', 'rgba(240,220,50,.6)', 'rgba(255,140,30,.7)', 'rgba(230,30,30,.75)'][level(c)];
  }
  if (t.b === 'R' && T.unreachableHome(i)) return 'rgba(170,60,210,.55)';
  return null;
} });

G.on('infoRows', (rows, i) => {
  const t = G.map[i]; if (!N2 || !t) return rows;
  if (t.b === 'road') rows.unshift(['Traffic', T.label(T.cong[i] || 0)], ['Commuters/day', G.fmt(T.trips[i] || 0)]);
  if (t.b === 'R' && t.lvl) {
    if (T.unreachableHome(i)) rows.push(['Commute', "🚧 Can't reach work"]);
    else { const c = T.commute(i, 0); if (c.reachable) rows.push(['Commute', `${c.len} tiles · ${T.label(c.cong).split(' ')[0]}`]); }
  }
  return rows;
});
})();
