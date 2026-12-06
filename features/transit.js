// Transit: Bus Stops (buses drive between stops), Subway Stations (connected underground automatically),
// Railway track (drag like roads, can bridge water) and Train Stations (little trains run between them).
// Transit takes cars off nearby roads through G.emit('trafficRelief', relief) from features/traffic.js,
// gives a small happiness / land value boost, and connected train stations boost shop + factory demand.
// No monthly upkeep: everything has a one-time build cost only. Overlay 'transit' shows coverage + tunnels.
(() => {
'use strict';
const HW = G.HW, HH = G.HH;
const TYPES = { busstop: 1, subway: 1, trainstation: 1 };
const isRoad = i => i >= 0 && G.map[i] && G.map[i].b === 'road';
function nbrs4(i) {
  const N = G.N, x = i % N, y = (i / N) | 0, out = [];
  if (x < N - 1) out.push(i + 1); if (x > 0) out.push(i - 1); if (y < N - 1) out.push(i + N); if (y > 0) out.push(i - N);
  return out;
}
const adjRoad = i => nbrs4(i).find(isRoad) ?? -1;
const anchorType = i => G.map[G.anchorOf(i)].b;
const isRailish = i => { const t = G.map[i]; return t && (t.b === 'rail' || ((t.b === 'trainstation' || t.b === 'part') && anchorType(i) === 'trainstation')); };

// ---------- drawing helpers ----------
// an oriented box (bus, train wagon) at grid position gx,gy, pointing along grid direction dx,dy
function vehicle(gx, gy, h, dx, dy, L, Wd, H, rgb, glass) {
  const { ctx, sh, poly } = G.gfx, ex = -dy, ey = dx, base = h * G.EL;
  const P = (u, v, z) => [(u - v) * HW, (u + v) * HH - base - z];
  const c = [[gx + dx * L + ex * Wd, gy + dy * L + ey * Wd], [gx + dx * L - ex * Wd, gy + dy * L - ey * Wd],
    [gx - dx * L - ex * Wd, gy - dy * L - ey * Wd], [gx - dx * L + ex * Wd, gy - dy * L + ey * Wd]];
  const flat = z => c.flatMap(q => P(q[0], q[1], z));
  ctx.globalAlpha = .25; poly(flat(-1), '#000'); ctx.globalAlpha = 1;
  const det = G.cam.z > .6 && !G.far, night = G.light.night;
  const quad = (a, b, u1, u2, z1, z2) => { // a window / door on the wall from corner a to corner b
    const l = (u, w) => P(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, w), p = [l(u1, z1), l(u2, z1), l(u2, z2), l(u1, z2)];
    ctx.moveTo(p[0][0], p[0][1]); for (let k = 1; k < 4; k++) ctx.lineTo(p[k][0], p[k][1]); ctx.closePath();
  };
  for (let k = 0; k < 4; k++) {
    const a = c[k], b = c[(k + 1) % 4], nx = (a[0] + b[0]) / 2 - gx, ny = (a[1] + b[1]) / 2 - gy;
    if (nx + ny <= 1e-3) continue;
    const m = ny > nx ? .7 : .86, fw = nx * dx + ny * dy; // fw > 0: the front, < 0: the back, 0: a long side
    poly([...P(a[0], a[1], 0), ...P(b[0], b[1], 0), ...P(b[0], b[1], H), ...P(a[0], a[1], H)], sh(rgb, m));
    if (!glass || G.cam.z <= .4) continue;
    ctx.beginPath();
    if (Math.abs(fw) > 1e-3 || !det) quad(a, b, .12, .88, H * (fw > 0 ? .4 : .5), H * .86); // windscreen / back window (or one band, far out)
    else { // a row of windows along the side
      const n = Math.max(2, Math.round(L * 2 / .085));
      for (let j = 0; j < n; j++) quad(a, b, (j + .14) / n, (j + .86) / n, H * .5, H * .86);
    }
    ctx.fillStyle = night ? '#ffd877' : sh(glass, m); ctx.fill();
    if (det && Math.abs(fw) < 1e-3) { // a door near the front, and the wheels
      const toB = (b[0] - a[0]) * dx + (b[1] - a[1]) * dy > 0, du = toB ? .78 : .1, U = u => a[0] + (b[0] - a[0]) * u, V = u => a[1] + (b[1] - a[1]) * u;
      ctx.beginPath(); quad(a, b, du, du + .12, .6, H * .86);
      for (const u of [.18, .82]) { const [wx, wy] = P(U(u), V(u), 1.3); ctx.moveTo(wx + 1.7, wy); ctx.arc(wx, wy, 1.7, 0, 6.2832); }
      ctx.fillStyle = sh([40, 42, 48]); ctx.fill();
    }
    if (night && fw > 1e-3) { // headlights
      ctx.beginPath(); for (const u of [.2, .8]) { const [hx, hy] = P(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, H * .2); ctx.moveTo(hx + 1.1, hy); ctx.arc(hx, hy, 1.1, 0, 6.2832); }
      ctx.fillStyle = '#fff6d0'; ctx.fill();
    }
  }
  poly(flat(H), sh(rgb, 1.05));
}
G.drawVehicle = vehicle;
// position along a path of tile indices at float s: { gx, gy, h, dx, dy }
function posAlong(path, s) {
  const N = G.N, L = path.length;
  s = G.clamp(s, 0, L - 1);
  let k = Math.min(L - 2, Math.floor(s)); if (k < 0) k = 0;
  const f = L < 2 ? 0 : s - k, a = path[k], b = path[Math.min(L - 1, k + 1)];
  const ax = a % N, ay = (a / N) | 0, bx = b % N, by = (b / N) | 0;
  let dx = bx - ax, dy = by - ay; if (!dx && !dy) { dx = 1; }
  return { gx: ax + (bx - ax) * f, gy: ay + (by - ay) * f, h: G.map[a].h + (G.map[b].h - G.map[a].h) * f, dx, dy };
}

// ---------- buildings ----------
function basicCheck(i, size = 1, allowWater = false) {
  const [x, y] = G.xy(i);
  for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
    if (!G.inb(x + dx, y + dy)) return { ok: false, reason: "It doesn't fit here." };
    const j = G.idx(x + dx, y + dy), u = G.map[j];
    if (!G.owned[j]) return { ok: false, reason: "You don't own this land yet." };
    if (u.b) return { ok: false, reason: 'Something is in the way. Bulldoze 🚜 it first.', quiet: u.b === 'rail' && size === 1 && allowWater };
    if (u.water && !allowWater) return { ok: false, reason: "You can't build on water." };
  }
  return { ok: true };
}

G.registerBuilding('busstop', {
  name: 'Bus Stop', icon: '🚏', cost: 150, upkeep: 0, power: 0, water: 0, burnable: false,
  desc: 'Put it next to a road. Buses drive between your stops, so fewer cars clog the roads nearby. Build 2 or more!',
  tool: { cat: 'transit', canPlace: i => {
    const r = basicCheck(i); if (!r.ok) return r;
    if (adjRoad(i) < 0) return { ok: false, reason: '🚏 Bus Stops must be right next to a road.' };
    return { ok: true, cost: 150 };
  } },
  draw(t, x, y) {
    const { ctx, sh, box, poly } = G.gfx;
    poly([x - 14, y + 1, x + 2, y + 9, x + 14, y + 3, x - 2, y - 5], sh([190, 190, 185]));
    box(x - 2, y - 1, .3, 1, [150, 150, 150]);
    ctx.fillStyle = sh([90, 90, 100]); ctx.fillRect(x - 9, y - 14, 1.4, 14); ctx.fillRect(x + 5, y - 10, 1.4, 12);
    poly([x - 11, y - 14, x + 7, y - 10, x + 9, y - 13, x - 9, y - 17], sh([60, 140, 220]));
    ctx.fillStyle = 'rgba(190,225,255,.5)'; poly([x - 8, y - 2, x + 5, y + 1, x + 5, y - 9, x - 8, y - 12], 'rgba(190,225,255,.45)');
    ctx.fillStyle = sh([110, 110, 120]); ctx.fillRect(x + 11, y - 22, 1.4, 24);
    ctx.fillStyle = '#2a7de1'; ctx.beginPath(); ctx.arc(x + 11.7, y - 23, 4.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 6px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('BUS', x + 11.7, y - 21);
  },
});
G.registerBuilding('subway', {
  name: 'Subway Station', icon: '🚇', cost: 1200, upkeep: 0, power: 4, water: 0, burnable: false,
  desc: 'Underground trains link all your subway stations automatically. Takes lots of cars off the roads nearby.',
  tool: { cat: 'transit', unlock: () => G.S.pop >= 400 || (G.S.counts.subway || 0) > 0, lockedReason: 'Reach 400 people to dig a subway.',
    canPlace: i => { const r = basicCheck(i); return r.ok ? { ok: true, cost: 1200 } : r; } },
  draw(t, x, y) {
    const { ctx, sh, box, poly, roof } = G.gfx;
    poly(G.gfx.diamond(x, y, .9), sh([170, 170, 175]));
    poly([x - 12, y, x, y + 6, x + 12, y, x, y - 6], sh([40, 40, 50]));
    for (let k = 0; k < 4; k++) poly([x - 9 + k * 2, y + 1 - k, x + 3 + k * 2, y + 7 - k, x + 4 + k * 2, y + 6 - k, x - 8 + k * 2, y - k], sh([120, 120, 125]));
    box(x + 10, y - 6, .22, 12, [50, 160, 90]); roof(x + 10, y - 6, .22, 12, 4, [40, 120, 70]);
    ctx.fillStyle = sh([80, 80, 90]); ctx.fillRect(x - 14, y - 22, 1.5, 22);
    ctx.fillStyle = '#2fae62'; ctx.fillRect(x - 21, y - 31, 16, 10);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('M', x - 13, y - 23);
    if (G.light.night) { ctx.fillStyle = 'rgba(255,230,140,.35)'; ctx.beginPath(); ctx.ellipse(x, y, 13, 6, 0, 0, 7); ctx.fill(); }
  },
});
G.registerBuilding('rail', {
  name: 'Railway', icon: '🛤️', cost: 25, upkeep: 0, power: 0, water: 0, burnable: false, onWater: true, ground: [158, 146, 124],
  desc: 'Drag to lay train tracks between Train Stations. Can bridge water ($60). Not a road!',
  tool: { cat: 'transit', drag: 1, name: 'Railway', tip: 'Drag to lay train tracks. Connect two 🚉 Train Stations. Bridges over water cost $60.',
    canPlace: i => { const r = basicCheck(i, 1, true); return r.ok ? { ok: true, cost: G.map[i].water ? 60 : 25 } : r; } },
  draw(t, x, y, gx, gy, i) { drawRail(t, x, y, i); },
});
G.registerBuilding('trainstation', {
  name: 'Train Station', icon: '🚉', size: 2, cost: 2000, upkeep: 0, power: 6, water: 2, burnable: false,
  desc: 'Connect two stations with 🛤️ Railway and trains bring trade: shops and factories want to grow.',
  tool: { cat: 'transit', unlock: () => G.S.pop >= 250 || (G.S.counts.trainstation || 0) > 0, lockedReason: 'Reach 250 people to open a train station.',
    canPlace: i => { const r = basicCheck(i, 2); return r.ok ? { ok: true, cost: 2000 } : r; } },
  draw(t, x, y, gx, gy, i) {
    const { ctx, sh, box, roof, wins, poly, diamond } = G.gfx;
    poly(diamond(x, y, 1.9), sh([175, 172, 165]));
    // track through the middle along the grid x axis
    const P = (u, v) => [x + (u - v) * HW, y + (u + v) * HH];
    ctx.lineWidth = 2; ctx.strokeStyle = sh([110, 80, 55]);
    ctx.beginPath(); for (let u = -1; u <= 1.001; u += .2) { const a = P(u, -.25), b = P(u, .25); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); } ctx.stroke();
    ctx.lineWidth = 1.3; ctx.strokeStyle = sh([200, 205, 215]); ctx.beginPath();
    for (const v of [-.13, .13]) { const a = P(-1, v), b = P(1, v); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); } ctx.stroke();
    // building at the back, canopy at the front
    const [bx, by] = P(0, -.7);
    box(bx, by, .7, 18, [200, 120, 80]); wins(bx, by, .7, 18, 0, 9, 3, gx * 31 + gy, [210, 230, 250]); roof(bx, by, .7, 18, 10, [90, 70, 60]);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(bx, by - 31, 3.4, 0, 7); ctx.fill();
    ctx.strokeStyle = '#333'; ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(bx, by - 31); ctx.lineTo(bx, by - 33.5); ctx.moveTo(bx, by - 31); ctx.lineTo(bx + 2, by - 31); ctx.stroke();
    const [cx, cy] = P(0, .62);
    ctx.fillStyle = sh([90, 90, 100]); ctx.fillRect(cx - 18, cy - 12, 1.4, 12); ctx.fillRect(cx + 17, cy - 12, 1.4, 12);
    poly([cx - 24, cy - 14, cx - 4, cy - 4, cx + 24, cy - 16, cx + 4, cy - 26], sh([60, 130, 200]));
  },
});

function drawRail(t, x, y, i) {
  const { ctx, sh, poly, diamond } = G.gfx, N = G.N, gx = i % N, gy = (i / N) | 0;
  if (t.water) {
    poly(diamond(x, y + 3, .9), sh([90, 70, 55]));
    poly(diamond(x, y, .55), sh([120, 95, 70]));
    ctx.fillStyle = sh([110, 100, 95]); ctx.fillRect(x - 2, y, 4, 9);
  }
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let con = dirs.filter(([dx, dy]) => G.inb(gx + dx, gy + dy) && isRailish(G.idx(gx + dx, gy + dy)));
  if (con.length === 0) con = [[1, 0], [-1, 0]];
  else if (con.length === 1) con.push([-con[0][0], -con[0][1]]);
  const P = (u, v) => [x + (u - v) * HW, y + (u + v) * HH];
  ctx.lineWidth = 2.4; ctx.strokeStyle = sh([112, 80, 52]); ctx.beginPath();
  for (const [dx, dy] of con) for (let s = .06; s < .5; s += .14) {
    const ex = -dy, ey = dx, a = P(dx * s + ex * .22, dy * s + ey * .22), b = P(dx * s - ex * .22, dy * s - ey * .22);
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
  }
  ctx.stroke();
  ctx.lineWidth = 1.3; ctx.strokeStyle = sh([205, 210, 220]); ctx.beginPath();
  for (const [dx, dy] of con) for (const o of [-.12, .12]) {
    const ex = -dy * o, ey = dx * o, a = P(ex, ey), b = P(dx * .5 + ex, dy * .5 + ey);
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
  }
  ctx.stroke();
}

// ---------- networks ----------
const net = { stops: [], subways: [], stations: [], tunnels: [], railPairs: 0, connected: new Set(), dirty: true };
G.transit = net;
function bfsPath(starts, isGoal, pass) {
  const n = G.N * G.N, prev = new Int32Array(n).fill(-2), q = [];
  for (const s of starts) if (prev[s] === -2) { prev[s] = -1; q.push(s); }
  for (let h = 0; h < q.length; h++) {
    const c = q[h];
    if (isGoal(c)) { const p = [c]; let k = c; while (prev[k] >= 0) { k = prev[k]; p.push(k); } return p.reverse(); }
    for (const j of nbrs4(c)) if (prev[j] === -2 && pass(j)) { prev[j] = c; q.push(j); }
  }
  return null;
}
function rebuild() {
  net.dirty = false;
  const m = G.map, stops = [], subways = [], stations = [];
  for (let i = 0; i < m.length; i++) {
    const b = m[i].b;
    if (b === 'busstop') stops.push(i); else if (b === 'subway') subways.push(i); else if (b === 'trainstation') stations.push(i);
  }
  net.stops = stops; net.subways = subways; net.stations = stations;
  // subway: minimum spanning tree (Prim) - every station joins the network
  const tun = [];
  if (subways.length > 1) {
    const inT = [subways[0]], rest = subways.slice(1);
    while (rest.length) {
      let best = 1e9, bi = 0, bj = 0;
      for (let a = 0; a < inT.length; a++) for (let b = 0; b < rest.length; b++) {
        const [ax, ay] = G.xy(inT[a]), [bx, by] = G.xy(rest[b]), d = (ax - bx) ** 2 + (ay - by) ** 2;
        if (d < best) { best = d; bi = a; bj = b; }
      }
      tun.push([inT[bi], rest[bj]]); inT.push(rest[bj]); rest.splice(bj, 1);
    }
  }
  net.tunnels = tun;
  // rail: which stations are joined by track, and train routes between them
  const seen = new Set(), routes = [];
  net.connected = new Set();
  for (const s of stations) {
    if (seen.has(s)) continue;
    const comp = [s]; seen.add(s);
    const visited = new Set(G.footprint(s)), q = [...visited];
    for (let h = 0; h < q.length; h++) for (const j of nbrs4(q[h])) {
      if (visited.has(j) || !isRailish(j)) continue;
      visited.add(j); q.push(j);
      const a = G.anchorOf(j);
      if (m[a].b === 'trainstation' && !seen.has(a)) { seen.add(a); comp.push(a); }
    }
    for (let k = 0; k + 1 < comp.length && routes.length < 8; k++) {
      const goal = new Set(G.footprint(comp[k + 1]));
      const p = bfsPath(G.footprint(comp[k]), j => goal.has(j), isRailish);
      if (p && p.length > 1) { routes.push(p); net.connected.add(comp[k]); net.connected.add(comp[k + 1]); }
    }
  }
  net.railPairs = routes.length;
  trains = routes.map((path, k) => ({ path, s: 0, dir: 1, wait: k * .7, train: true, c: [[210, 60, 50], [40, 120, 210], [240, 170, 40]][k % 3] }));
  buses = []; busQueue = [];
  if (stops.length > 1) {
    // chain stops nearest-neighbour, one bus per hop (max 12)
    const order = [stops[0]], left = stops.slice(1);
    while (left.length) {
      const [lx, ly] = G.xy(order[order.length - 1]);
      let bi = 0, bd = 1e9; left.forEach((s, k) => { const [x, y] = G.xy(s), d = (x - lx) ** 2 + (y - ly) ** 2; if (d < bd) { bd = d; bi = k; } });
      order.push(left.splice(bi, 1)[0]);
    }
    for (let k = 0; k + 1 < order.length && k < 12; k++) busQueue.push([order[k], order[k + 1]]);
  }
}
const ensure = () => { if (net.dirty && G.map.length) rebuild(); };
let trains = [], buses = [], busQueue = [];
for (const ev of ['built', 'placed', 'cleared', 'destroyed', 'load', 'newCity', 'begin']) G.on(ev, () => { net.dirty = true; });

// cars wait behind buses (a bus is longer than a car)
G.on('trafficGhosts', add => {
  const T = G.traffic; if (!T || !T.busSeg) return;
  for (const b of buses) { const q = T.busSeg(b); if (q) add(q[0], q[1], q[2], .17, b); }
});
// where a train's 3 wagons are (the engine at s, the others behind it), as on screen
const TRAIN_ROOM = .75; // wagon middles closer than this would touch
function wagons(t, s) { const out = []; for (let w = 0; w < 3; w++) out.push(posAlong(t.path, s - t.dir * w * .62)); return out; }
G.transit.wagons = t => wagons(t, t.s);
function updateTransit(dt) {
  if (!G.playing) return;
  ensure();
  // one bus route search per frame (amortised)
  if (busQueue.length) {
    const [a, b] = busQueue.shift(), ra = adjRoad(a), rb = adjRoad(b);
    if (ra >= 0 && rb >= 0) {
      const p = bfsPath([ra], j => j === rb, isRoad);
      if (p && p.length > 1) buses.push({ path: p, s: 0, dir: 1, wait: Math.random() * 2, c: buses.length % 2 ? [60, 150, 230] : [245, 180, 40], from: a, to: b }); // from / to: the bus stops at each end
    }
  }
  const mult = G.speed ? Math.min(2.2, G.SPEEDS[G.speed]) : 0;
  if (!mult) return;
  const move = (v, sp, ok, inWay) => {
    if (v.wait > 0) { v.wait -= dt * mult; return true; }
    const k = Math.floor(v.s), cur = v.path[G.clamp(k, 0, v.path.length - 1)];
    if (!ok(cur)) return false;
    const step = v.dir * dt * sp * mult;
    if (inWay && inWay(v, v.s + step)) { // something in front: wait, and if it never clears, turn round
      v.block = (v.block || 0) + dt * mult;
      // a train that waited too long backs out the way it came (the last wagon leads now) - unless it is
      // still squeezed into its station, then the other train has to give way
      const tail = v.s - v.dir * 1.24;
      if (v.train && v.block > (v.patience || (v.patience = 3 + Math.random() * 3)) && tail >= 0 && tail <= v.path.length - 1) {
        v.s = tail; v.dir = -v.dir; v.block = 0; v.patience = 0;
      }
      return true;
    }
    v.block = 0;
    v.s += step;
    if (v.s >= v.path.length - 1) { v.s = v.path.length - 1; v.dir = -1; v.wait = 2; }
    else if (v.s <= 0) { v.s = 0; v.dir = 1; v.wait = 2; }
    return true;
  };
  const cong = G.traffic && G.traffic.cong;
  // buses don't drive into the car in front of them (cars already wait behind buses)
  const T = G.traffic, busInWay = (b, ns) => {
    if (!T || !T.busSeg || !T.carAhead) return false;
    // look from where the bus is now to past where it would end up, so a fast step can't jump over a slow car
    const s = G.clamp(b.s, 0, b.path.length - 1), gap = .52 + Math.abs(G.clamp(ns, 0, b.path.length - 1) - s), q = T.busSeg(b);
    if (!q) return false;
    if (T.carAhead(q[0], q[1], q[2] - .05, gap, b)) return true;
    // and not into someone just round the corner on the next piece of road (a person standing in the road, a car)
    const k = G.clamp(Math.floor(s), 0, b.path.length - 2), nx = b.dir > 0 ? b.path[k + 2] : b.path[k - 1];
    return nx !== undefined && T.carAhead(q[1], nx, q[2] - 1.05, gap, b);
  };
  buses = buses.filter(b => move(b, 1.6 / (1 + Math.max(0, ((cong && cong[b.path[Math.floor(b.s)]]) || 0) - .6)), isRoad, busInWay));
  // trains don't run into each other where their tracks are shared
  const all = []; // every wagon: [x, y, train]
  for (const t of trains) for (const q of wagons(t, t.s)) all.push([q.gx, q.gy, t]);
  const trainInWay = (t, ns) => { // the engine would get too close to another train's wagon (and closer than now)
    const a = posAlong(t.path, ns), b = posAlong(t.path, t.s);
    for (const [x, y, o] of all) {
      if (o === t) continue;
      const dn = Math.hypot(a.gx - x, a.gy - y);
      if (dn < TRAIN_ROOM + Math.abs(ns - t.s) && dn < Math.hypot(b.gx - x, b.gy - y)) return true; // (the other train may move this frame too)
    }
    return false;
  };
  trains = trains.filter(t => move(t, 3, isRailish, trainInWay));
}
G.on('frame', updateTransit);

G.on('sprites', list => {
  const z = G.cam.z, x0 = G.cam.x - G.W / 2 / z - 60, x1 = G.cam.x + G.W / 2 / z + 60;
  const vis = q => { if (G.view3d && G.view3d.active) return true; const wx = (q.gx - q.gy) * HW; return wx > x0 && wx < x1; };
  for (const b of buses) {
    if (b.rider) continue; // you are sitting inside it: features/walkmore.js draws its inside instead
    const q = posAlong(b.path, b.s), dx = q.dx * b.dir, dy = q.dy * b.dir, gx = q.gx - dy * .16, gy = q.gy + dx * .16;
    if (vis(q)) list.push({ gx, gy, draw: () => G.drawVehicle(gx, gy, q.h, dx, dy, .3, .1, 7, b.c, [150, 200, 240]) });
  }
  for (const t of trains) for (let w = 0; w < 3; w++) {
    const q = posAlong(t.path, t.s - t.dir * w * .62), dx = q.dx * t.dir, dy = q.dy * t.dir;
    if (vis(q)) list.push({ gx: q.gx, gy: q.gy, draw: () => G.drawVehicle(q.gx, q.gy, q.h, dx, dy, .28, .12, w ? 7 : 8.5, w ? [70, 130, 190] : t.c, [220, 235, 250]) });
  }
});

// tunnel lines + little underground trains in the Transit view
G.on('drawWorld', ctx => {
  if (G.overlay !== 'transit' || !net.tunnels.length) return;
  ctx.save(); ctx.lineWidth = 2.5 / G.cam.z; ctx.setLineDash([7, 5]); ctx.strokeStyle = 'rgba(90,200,255,.95)';
  ctx.beginPath();
  for (const [a, b] of net.tunnels) { const [ax, ay] = G.tileXY(a), [bx, by] = G.tileXY(b); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); }
  ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#eaf7ff';
  net.tunnels.forEach(([a, b], k) => {
    const [ax, ay] = G.tileXY(a), [bx, by] = G.tileXY(b), p = .5 + .5 * Math.sin(G.time * .8 + k);
    ctx.beginPath(); ctx.arc(ax + (bx - ax) * p, ay + (by - ay) * p, 3.5, 0, 7); ctx.fill();
  });
  ctx.restore();
});

// ---------- effects ----------
function addRelief(rel, i, size, r, s) {
  const N = G.N, [x, y] = G.xy(i), c = (size - 1) / 2;
  G.spread(rel, Math.round(x + c), Math.round(y + c), r, s);
}
G.on('trafficRelief', rel => {
  ensure();
  if (net.stops.length > 1) for (const s of net.stops) addRelief(rel, s, 1, 4, .22);
  if (net.subways.length > 1) for (const s of net.subways) addRelief(rel, s, 1, 7, .45);
  for (const s of net.connected) addRelief(rel, s, 2, 5, .25);
});
G.on('landValue', des => {
  ensure();
  if (net.stops.length > 1) for (const s of net.stops) addRelief(des, s, 1, 3, .03);
  if (net.subways.length > 1) for (const s of net.subways) addRelief(des, s, 1, 5, .05);
});
G.on('recompute', S => {
  ensure();
  S.happy += Math.min(5, (net.stops.length > 1 ? net.stops.length * .3 : 0) + (net.subways.length > 1 ? net.subways.length * .8 : 0));
  if (net.railPairs) { S.demC += Math.min(.15, .05 * net.railPairs); S.demI += Math.min(.2, .07 * net.railPairs); }
});
G.on('advisorTips', tips => {
  ensure();
  if (net.stops.length === 1) tips.push(['bus1', '🚏 Build a second Bus Stop so the bus has somewhere to go!']);
  if (net.subways.length === 1) tips.push(['sub1', '🚇 Build another Subway Station, they link up underground by themselves.']);
  if (net.stations.length && !net.railPairs) tips.push(['rail1', '🚉 Lay 🛤️ Railway between two Train Stations so trains can run.']);
});
G.on('infoRows', (rows, i) => {
  const a = G.anchorOf(i), b = G.map[a].b;
  if (!TYPES[b] && b !== 'rail') return rows;
  ensure();
  const rel = G.traffic && G.traffic.relief ? Math.round((G.traffic.relief[i] || 0) * 100) : 0;
  if (b === 'busstop') rows.push(['Bus line', net.stops.length > 1 ? `✅ ${net.stops.length} stops` : '❌ Build another stop']);
  if (b === 'subway') rows.push(['Subway network', net.subways.length > 1 ? `✅ ${net.subways.length} stations` : '❌ Build another station']);
  if (b === 'trainstation') rows.push(['Trains', net.connected.has(a) ? '✅ Running · trade boost' : '❌ Connect with 🛤️ Railway']);
  if (b !== 'rail') rows.push(['Cars taken off roads', rel ? `−${rel}%` : '—']);
  return rows;
});
G.registerOverlay({ id: 'transit', label: '🚇 Transit', color: i => {
  const t = G.map[i], a = G.map[G.anchorOf(i)];
  if (TYPES[a.b]) return 'rgba(80,170,255,.9)';
  if (t.b === 'rail') return 'rgba(220,150,70,.75)';
  const r = G.traffic && G.traffic.relief ? G.traffic.relief[i] : 0;
  return r > .04 ? `rgba(60,140,255,${Math.min(.55, .1 + r * .6).toFixed(2)})` : null;
} });
G.on('newCity', () => { G.ext.transit = { v: 1 }; });
G.on('load', () => { if (!G.ext.transit) G.ext.transit = { v: 1 }; });
G.transit.rebuild = () => { net.dirty = true; ensure(); };
G.transit.vehicles = () => ({ buses, trains });
G.transit.posAlong = posAlong;
G.transit.adjRoad = adjRoad;
})();
