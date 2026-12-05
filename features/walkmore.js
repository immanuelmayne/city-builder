// More things to do while walking in 3D (🚶 in features/view3d.js):
// - Bus rides 🚌: walk up to a 🚏 Bus Stop and press E (or the 🚏 button) to wait. A real bus from features/transit.js
//   comes and waits for you: "🚌 Get on". You sit at a bus window and ride along the bus line, stopping at every stop;
//   "🚏 Get off here" (E) at any stop. Rides are free (money never changes). No buses yet? You are told to build a route.
// - Road safety 🚗: cars and buses treat you as something in their lane. They stop behind you and honk 📯 if you stay
//   in the road. Step right in front of a moving car and you get bumped over (cartoon style: 💫 "Ouch! Look both
//   ways!"), then wake up on the nearest sidewalk, safe from cars for a few seconds. No damage, no money lost.
// Bus stops and buses are marked on the walking map.
// API: G.walkmore = { state, action, nearStop, waitForBus, board, getOff, lanes, sidewalkSpot, busAt, busPos }
(() => {
'use strict';
const S = { mode: null, stop: -1, bus: null, at: -1, hold: 0, tumble: 0, inv: 0, honkT: 0, honkCool: 0, est: -1 };
const TUMBLE = 1.6, SAFE = 3; // seconds lying on the road, seconds cars can't bump you after waking up
const REACH = .75;            // how close to a bus stop you must be to wait there
const V = () => G.view3d, W = () => G.view3d && G.view3d.walk;
const walking = () => { const v = V(), w = W(); return !!(v && w && w.on && !v.room); };
const buses = () => (G.transit && G.transit.vehicles ? G.transit.vehicles().buses : []);
const mult = () => G.speed ? Math.min(2.2, G.SPEEDS[G.speed]) : 0;
const say = (msg, kind) => G.toast(msg, kind);

// ---------- buses ----------
// the bus stop this bus is standing at right now (it waits a moment at each end of its trip), or -1
function busAt(b) {
  const L = b.path.length - 1;
  if (!(b.wait > 0)) return -1;
  if (b.s <= 1e-6) return b.from ?? -1;
  if (b.s >= L - 1e-6) return b.to ?? -1;
  return -1;
}
const serves = (b, X) => b.from === X || b.to === X;
// where the bus is in 3D (same place features/view3d.js draws it): middle x, z, floor y, heading hx, hz
function busPos(b) {
  const q = G.transit.posAlong(b.path, b.s), hx = q.dx * b.dir, hz = q.dy * b.dir, gx = q.gx - hz * .16, gy = q.gy + hx * .16;
  const N = G.N, i = G.clamp(Math.round(gy), 0, N - 1) * N + G.clamp(Math.round(gx), 0, N - 1), t = G.map[i], gY = V().parts.groundY;
  const y = (t.water ? gY(i) + (t.b === 'road' ? .14 : 0) : gY(i)) + .02;
  return { x: gx + .5, z: gy + .5, y, hx, hz, gx, gy };
}
// the nearest bus stop you are standing at (or next to)
function nearStop() {
  const w = W(); if (!walking()) return -1;
  const N = G.N, gx = Math.floor(w.x), gz = Math.floor(w.z);
  let best = -1, bd = REACH;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const x = gx + dx, z = gz + dz; if (x < 0 || z < 0 || x >= N || z >= N) continue;
    const i = z * N + x; if (G.map[i].b !== 'busstop') continue;
    const d = Math.hypot(Math.max(x - w.x, 0, w.x - x - 1), Math.max(z - w.z, 0, w.z - z - 1));
    if (d <= bd) { bd = d; best = i; }
  }
  return best;
}
// about how many seconds until a bus gets to stop X (-1 = none come here, Infinity = time is paused)
function eta(X) {
  const m = mult(); let best = -1;
  for (const b of buses()) {
    if (!serves(b, X)) continue;
    if (!m) return Infinity;
    const L = b.path.length - 1, end = b.from === X ? 0 : L, toward = (end - b.s) * b.dir >= 0 || busAt(b) >= 0;
    const dist = toward ? Math.abs(end - b.s) : Math.abs((b.dir > 0 ? L : 0) - b.s) + L;
    const t = dist / (1.6 * m) + Math.max(0, b.wait) / m + (toward ? 0 : 2 / m);
    if (best < 0 || t < best) best = t;
  }
  return best;
}
function waitForBus(X = nearStop()) {
  if (X < 0) return false;
  const net = G.transit || {}, filling = (net.stops || []).length > 1 && buses().length < Math.min(12, net.stops.length - 1); // new bus lines start a moment after building
  if (!buses().some(b => serves(b, X)) && !filling) {
    say('🚏 No buses come here yet. Build a bus route: put another 🚏 Bus Stop by a road that joins this one!', 'bad');
    return false;
  }
  Object.assign(S, { mode: 'wait', stop: X, bus: null, hold: 0, noBus: 0 });
  say('🚏 Waiting for the bus... it will stop right here for you.', 'good');
  return true;
}
function board() {
  const w = W(); if (S.mode !== 'wait' || !walking()) return false;
  const b = buses().find(o => busAt(o) === S.stop); if (!b) return false;
  const p = busPos(b), yaw = Math.atan2(-p.hx, -p.hz);
  Object.assign(S, { mode: 'ride', bus: b, at: S.stop, byaw: yaw });
  b.rider = true; b.wait = Math.max(b.wait, 1.5);
  Object.assign(w, { riding: true, yaw: yaw - .5, pitch: 0, hop: 0, vy: 0, swim: false, jx: 0, jy: 0 });
  seat();
  if (G.sfx) G.sfx('ding');
  say('🚌 All aboard! The ride is free. The bus stops at every 🚏 stop: press E or 🚏 Get off here.', 'good');
  return true;
}
function release() { if (S.bus) S.bus.rider = false; const w = W(); if (w) w.riding = false; S.bus = null; S.mode = null; S.at = -1; }
function getOff(force) {
  const w = W(); if (S.mode !== 'ride') return false;
  const b = S.bus, X = b ? busAt(b) : -1;
  if (!force && X < 0) { say('🚌 Wait until the bus stops at a 🚏 stop, then you can get off.', 'bad'); return false; }
  release();
  if (X >= 0) { w.x = X % G.N + .5; w.z = ((X / G.N) | 0) + .5; }
  w.hop = 0; w.vy = 0; w.roll = 0;
  V().walkMove(0, 0); // step to a free spot if something is in the way
  if (G.sfx) G.sfx('close');
  if (!force) say('🚏 You got off the bus. Have fun exploring!', 'good');
  return true;
}
// put you on your seat by the window, moving with the bus (and turning with it round corners)
function seat() {
  const w = W(), b = S.bus, p = busPos(b), u = .02, v = .055;
  w.x = p.x + p.hx * u - p.hz * v; w.z = p.z + p.hz * u + p.hx * v; w.y = p.y + .115;
  const want = Math.atan2(-p.hx, -p.hz);
  let d = want - S.byaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  const turn = d * Math.min(1, (S.dt || 0) * 4); S.byaw += turn; w.yaw += turn;
}
// the bus reached stop X: keep going along the bus line (each bus normally only drives between two stops)
function arrive(b, X) {
  S.at = X;
  b.wait = Math.max(b.wait, 3);
  const prev = X === b.to ? b.from : b.to;
  const o = buses().find(o => o !== b && ((o.from === X && o.to !== prev) || (o.to === X && o.from !== prev)));
  if (o) {
    if (o.from === X) { b.path = o.path.slice(); b.to = o.to; } else { b.path = o.path.slice().reverse(); b.to = o.from; }
    b.from = X; b.s = 0; b.dir = 1;
  }
  if (G.sfx) G.sfx('ding');
  say('🚏 Bus stop! Press E or 🚏 Get off here, or stay on for the next stop.', 'good');
}

// ---------- you in the road ----------
// the lanes (road piece a -> b, how far along) you are standing in, the same lanes cars and buses drive in
function lanes(x, z) {
  const w = W(); if (x === undefined) { x = w.x; z = w.z; }
  const N = G.N, gx = Math.floor(x), gz = Math.floor(z), out = [];
  if (gx < 0 || gz < 0 || gx >= N || gz >= N) return out;
  const isRoad = i => G.map[i] && G.map[i].b === 'road', tiles = [];
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = gx + dx, zz = gz + dz; if (xx >= 0 && zz >= 0 && xx < N && zz < N && isRoad(zz * N + xx)) tiles.push(zz * N + xx); }
  for (const a of tiles) for (const b of G.roadNbrs(a)) {
    const ax = a % N + .5, az = ((a / N) | 0) + .5, dx = b % N - a % N, dz = ((b / N) | 0) - ((a / N) | 0);
    const along = (x - ax) * dx + (z - az) * dz, side = (x - ax) * -dz + (z - az) * dx; // cars keep to the side at +.2
    if (along >= 0 && along < 1 && side > -.01 && side < .36) out.push([a, b, along]);
  }
  return out;
}
const inRoad = () => walking() && S.mode !== 'ride' && !W().swim;
const ME = { walker: true }; // so buses wait for you too (they skip only themselves)
G.on('trafficGhosts', add => { if (inRoad()) for (const [a, b, p] of lanes()) add(a, b, p, 0, ME); });
// every car and bus near you: middle, heading, how long it is, and whether it moved since last frame
const last = new WeakMap();
function vehiclesNear() {
  const w = W(), N = G.N, out = [];
  const T = G.traffic;
  if (T) for (const c of T.cars) {
    if (c.gone) continue;
    const a = c.path[c.k], b = c.path[c.k + 1]; if (a === undefined || b === undefined) continue;
    const dx = b % N - a % N, dz = ((b / N) | 0) - ((a / N) | 0);
    const x = a % N + .5 + dx * c.p - dz * .2, z = ((a / N) | 0) + .5 + dz * c.p + dx * .2;
    if (Math.abs(x - w.x) < 2 && Math.abs(z - w.z) < 2) out.push({ v: c, x, z, hx: dx, hz: dz, half: .13 });
  }
  for (const b of buses()) {
    if (b.rider) continue;
    const p = busPos(b);
    if (Math.abs(p.x - w.x) < 2 && Math.abs(p.z - w.z) < 2) out.push({ v: b, x: p.x, z: p.z, hx: p.hx, hz: p.hz, half: .3 });
  }
  return out;
}
function roadSafety(dt) {
  const w = W(), list = vehiclesNear(), m = mult();
  let waiting = false, hit = null;
  for (const o of list) {
    const r = last.get(o.v), moved = !!r && Math.hypot(o.x - r.x, o.z - r.z) > 1e-4;
    const wasMoving = !!r && (moved || r.moved);
    last.set(o.v, { x: o.x, z: o.z, moved });
    if (!inRoad()) continue;
    const rx = w.x - o.x, rz = w.z - o.z, ahead = rx * o.hx + rz * o.hz, side = -rx * o.hz + rz * o.hx;
    if (Math.abs(side) > .16 || ahead <= 0) continue;
    const reach = o.half + .15; // its front bumper plus you
    if (ahead < reach && wasMoving && m && S.inv <= 0 && S.tumble <= 0 && (w.hop || 0) < .12) hit = o;
    else if (ahead < reach + .55 && !moved) waiting = true;
  }
  if (hit) { bumped(); return; }
  // a driver waiting behind you honks after a moment
  S.honkT = waiting && m ? S.honkT + dt : 0;
  if (S.honkT > 1.5 && S.honkCool <= 0) {
    S.honkCool = 5; S.honkT = 0;
    if (G.sfx) G.sfx('honk');
    say('📯 Beep beep! A driver is waiting for you. Get out of the road!', 'bad');
  }
}
function bumped() {
  const w = W();
  S.tumble = TUMBLE; S.honkT = 0; S.bumps = (S.bumps || 0) + 1;
  if (S.mode === 'wait') S.mode = null;
  w.hop = 0; w.vy = 0; w.jx = 0; w.jy = 0;
  if (G.sfx) G.sfx('bump');
  say('💫 Ouch! Look both ways!', 'bad');
}
// the nearest bit of sidewalk (the raised edges and corners of road tiles) where you are free and not in a lane
function sidewalkSpot(x, z) {
  const N = G.N, gx = Math.floor(x), gz = Math.floor(z), E = .415;
  let best = null, bd = 1e9;
  for (let r = 0; r <= 3 && !best; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    const xx = gx + dx, zz = gz + dz; if (xx < 0 || zz < 0 || xx >= N || zz >= N) continue;
    const i = zz * N + xx; if (G.map[i].b !== 'road' || (G.map[i].water)) continue;
    const c = G.roadLinks(i), cx = xx + .5, cz = zz + .5, spots = [[cx + E, cz + E], [cx - E, cz + E], [cx + E, cz - E], [cx - E, cz - E]];
    if (!c[0]) spots.push([cx + E, cz]); if (!c[1]) spots.push([cx - E, cz]); if (!c[2]) spots.push([cx, cz + E]); if (!c[3]) spots.push([cx, cz - E]);
    for (const [sx, sz] of spots) {
      const d = (sx - x) ** 2 + (sz - z) ** 2;
      if (d < bd && !V().walkBlocked(sx, sz) && !lanes(sx, sz).length) { bd = d; best = [sx, sz]; }
    }
  }
  return best;
}
function tumbleStep(dt) {
  const w = W();
  S.tumble -= dt;
  const p = 1 - Math.max(0, S.tumble) / TUMBLE, fall = Math.min(1, p * 4);
  w.roll = 1.35 * fall * (1 - Math.max(0, p - .85) / .15 * .3);
  w.pitch = .25 * fall;
  w.y += ((V().parts.groundY(Math.floor(w.z) * G.N + Math.floor(w.x)) + .03) - w.y) * Math.min(1, dt * 8);
  if (S.tumble > 0) return;
  // wake up on the sidewalk, safe for a moment
  S.tumble = 0; S.inv = SAFE; w.roll = 0; w.pitch = .05;
  const s = sidewalkSpot(w.x, w.z);
  if (s) { w.x = s[0]; w.z = s[1]; } else V().walkMove(0, 0);
  w.y = V().parts.groundY(Math.floor(w.z) * G.N + Math.floor(w.x)) + V().mesh.EYE + .012;
  say('😊 You woke up on the sidewalk. Cross carefully!', 'good');
}

// ---------- every frame (after cars and buses moved) ----------
G.on('frame', dt => {
  S.dt = dt;
  const w = W();
  if (!w || !w.on || (V() && V().room)) {
    if (S.mode) release();
    if (w && S.tumble > 0) { S.tumble = 0; w.roll = 0; }
    showUI(); return;
  }
  if (S.inv > 0) S.inv -= dt;
  if (S.honkCool > 0) S.honkCool -= dt;
  if (S.tumble > 0) { tumbleStep(dt); showUI(); return; }
  if (S.mode === 'ride') {
    const b = S.bus;
    if (!buses().includes(b)) { getOff(true); say('🚌 The bus line changed, so everybody got off here.', 'bad'); }
    else {
      const X = busAt(b);
      if (X >= 0 && X !== S.at) arrive(b, X); else if (X < 0) S.at = -1;
      seat();
    }
  } else {
    if (S.mode === 'wait') {
      const X = S.stop, d = G.map[X] && G.map[X].b === 'busstop' ? Math.hypot(X % G.N + .5 - w.x, ((X / G.N) | 0) + .5 - w.z) : 99;
      if (d > 1.6) { S.mode = null; say('🚶 You walked away from the bus stop.', 'good'); }
      else {
        const b = buses().find(o => busAt(o) === X);
        if (!b) S.hold = 0;
        else if (S.hold < 25) { S.hold += dt; b.wait = Math.max(b.wait, .3); } // the bus waits for you (but not forever)
        S.est = eta(X);
        S.noBus = S.est < 0 ? (S.noBus || 0) + dt : 0;
        if (S.noBus > 2) { S.mode = null; say('🚏 No buses come here any more. Build a bus route!', 'bad'); }
      }
    }
    roadSafety(dt);
  }
  showUI();
});
// moving keys while riding or lying on the road: only looking around works
G.on('ready', () => {
  const v = V(); if (!v) return;
  const keyPan = G.keyPan;
  G.keyPan = dt => {
    const w = W();
    if (!(v.active && w && w.on && !v.room && (S.mode === 'ride' || S.tumble > 0))) return keyPan(dt);
    if (S.tumble > 0) return;
    const k = G.keys, P = v.PITCH || 1.4;
    if (k.has('q') || k.has('arrowleft') || k.has('a')) w.yaw += dt * 1.8; if (k.has('arrowright') || k.has('d')) w.yaw -= dt * 1.8;
    if (k.has('r') || k.has('arrowup') || k.has('pageup') || k.has('w')) w.pitch = G.clamp(w.pitch + dt, -P, P);
    if (k.has('f') || k.has('arrowdown') || k.has('pagedown') || k.has('s')) w.pitch = G.clamp(w.pitch - dt, -P, P);
  };
  const jump = v.jump; v.jump = () => (S.mode === 'ride' || S.tumble > 0) ? false : jump();
  const walkAt = v.walkAt; v.walkAt = i => { const r = walkAt(i); if (r && S.mode) release(); if (r) S.mode = null; return r; };
});
// E: wait for the bus / get on / get off (comes before the 🚪 door key in features/interiors.js)
function action() {
  if (!walking() || S.tumble > 0) return false;
  if (S.mode === 'ride') { getOff(); return true; }
  if (S.mode === 'wait') {
    if (board()) return true;
    const t = eta(S.stop);
    say(t === Infinity ? '⏸️ Time is paused. Press ▶ so the bus can come!' : t < 0 ? '🚌 The bus line is starting up, a bus will come soon!' : `🚌 The bus is coming in about ${Math.max(1, Math.ceil(t))} seconds.`, 'good');
    return true;
  }
  const X = nearStop(); if (X < 0) return false;
  waitForBus(X); return true;
}
G.on('key', e => {
  const w = W(); if (!w || !w.on || e.repeat || e.ctrlKey || e.metaKey || e.key.toLowerCase() !== 'e') return false;
  const riding = S.mode === 'ride', ok = action() || riding;
  if (ok && G.keys) G.keys.delete('e'); // so it doesn't also turn you
  return ok;
});

// ---------- inside the bus (drawn instead of the bus you sit in) ----------
G.on('mesh3d', (P, kind) => {
  if (kind !== 'dynamic' || S.mode !== 'ride' || !S.bus || !walking()) return;
  const b = S.bus, p = busPos(b), H = 7 * P.PX, col = b.c, dark = col.map(c => c * .75), seatC = [60, 90, 170];
  const put = (u, v, lu, lv, y0, h, c) => { const along = Math.abs(p.hx) > 0;
    P.box(p.x + p.hx * u - p.hz * v, p.z + p.hz * u + p.hx * v, along ? lu : lv, along ? lv : lu, p.y + y0, h, c); };
  put(0, 0, .6, .2, 0, .01, [70, 72, 80]);                       // floor
  put(0, 0, .6, .2, H - .012, .012, col);                         // roof
  for (const v of [-.097, .097]) put(0, v, .6, .006, 0, H * .45, col); // sides under the windows
  put(-.297, 0, .006, .2, 0, H * .45, col); put(-.297, 0, .006, .2, H * .85, H * .15, col); // back
  put(.297, 0, .006, .2, 0, H * .4, [50, 52, 60]);                // dashboard
  for (const u of [-.29, -.15, 0, .15, .29]) for (const v of [-.095, .095]) put(u, v, .012, .01, .01, H - .02, dark); // window posts
  for (const u of [-.22, -.1, .02, .14]) for (const v of [-.055, .055]) { put(u, v, .05, .07, .01, .03, seatC); put(u - .025, v, .01, .07, .04, .04, seatC); }
  put(.24, -.05, .035, .035, .01, .06, [40, 40, 50]); put(.24, -.05, .022, .022, .07, .022, [235, 195, 160]); // the driver
  put(.27, -.05, .01, .05, .05, .03, [30, 30, 30]);               // steering wheel
  put(-.04, 0, .008, .008, .01, H - .02, [235, 200, 60]);         // yellow pole to hold on to
});

// ---------- bus stops and buses on the walking map ----------
G.on('walkMap', (c, at, sc) => {
  const N = G.N, net = G.transit; if (!net) return;
  const r = Math.max(2.5, sc * .55);
  for (const s of net.stops || []) {
    const [x, y] = at(s % N + .5, ((s / N) | 0) + .5);
    if (x < -10 || y < -10 || x > 2000 || y > 2000) continue;
    c.fillStyle = '#2a7de1'; c.strokeStyle = '#fff'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke();
    if (r >= 6) { c.fillStyle = '#fff'; c.font = `bold ${Math.round(r)}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('B', x, y + .5); }
  }
  for (const b of buses()) {
    const p = busPos(b), [x, y] = at(p.x, p.z);
    c.fillStyle = b.rider ? '#ff5a5a' : '#ffd23f'; c.fillRect(x - r * .5, y - r * .5, r, r);
  }
});

// ---------- the 🚏 button and the "bus coming" sign ----------
let ui = null;
function buildUI() {
  const st = document.createElement('style');
  st.textContent = `#v3bus { position: fixed; right: calc(152px + env(safe-area-inset-right, 0px)); bottom: calc(214px + env(safe-area-inset-bottom, 0px)); min-width: 72px; height: 72px;
    border-radius: 36px; font-size: 13px; line-height: 1.1; font-weight: 700; padding: 0 10px; background: rgba(18,24,38,.7); border: 2px solid rgba(80,170,255,.9); z-index: 3; touch-action: none; }
    @media (max-width: 600px) { #v3bus { right: calc(152px + env(safe-area-inset-right, 0px)); bottom: calc(298px + env(safe-area-inset-bottom, 0px)); } }
    #v3bus b { display: block; font-size: 26px; } #v3bus[hidden] { display: none; } #v3bus:active { background: rgba(80,170,255,.9); }
    #v3busmsg { position: fixed; left: 50%; bottom: calc(110px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 3; padding: 6px 16px; font-size: 16px; font-weight: 700;
      white-space: nowrap; max-width: 92vw; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
    #v3busmsg[hidden] { display: none; }`;
  document.head.appendChild(st);
  const btn = document.createElement('button'); btn.id = 'v3bus'; btn.hidden = true; btn.title = 'Bus (E)';
  document.body.appendChild(btn);
  btn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation();
    if (S.mode === 'wait' && !buses().some(o => busAt(o) === S.stop)) { S.mode = null; say('✋ You stopped waiting for the bus.', 'good'); } else action(); });
  const msg = document.createElement('div'); msg.id = 'v3busmsg'; msg.className = 'panel'; msg.hidden = true;
  document.body.appendChild(msg);
  ui = { btn, msg, label: '', text: '' };
}
function showUI() {
  const w = W(), on = walking() && S.tumble <= 0;
  if (!ui) { if (!on) return; buildUI(); }
  let label = '', text = '';
  if (on && S.mode === 'ride') {
    if (busAt(S.bus) >= 0) { label = '<b>🚏</b>Get off here'; text = '🚏 Bus stop! Get off here (E), or stay on.'; }
    else text = '🚌 Riding the bus... next stop coming up';
  } else if (on && S.mode === 'wait') {
    if (buses().some(o => busAt(o) === S.stop)) { label = '<b>🚌</b>Get on'; text = '🚌 The bus is here! Get on (E)'; }
    else { label = '<b>✋</b>Stop waiting'; text = S.est === Infinity ? '⏸️ Time is paused, press ▶ so the bus can come' : S.est < 0 ? '🚌 The bus line is starting up...' : `🚌 Bus coming... about ${Math.max(1, Math.ceil(S.est))}s`; }
  } else if (on && nearStop() >= 0) label = '<b>🚏</b>Wait for the bus';
  if (label !== ui.label) { ui.label = label; ui.btn.innerHTML = label; }
  ui.btn.hidden = !label;
  if (text !== ui.text) { ui.text = text; ui.msg.textContent = text; }
  ui.msg.hidden = !text;
  void w;
}

G.walkmore = { state: S, action, nearStop, waitForBus, board, getOff, lanes, sidewalkSpot, busAt, busPos, eta, TUMBLE, SAFE };
})();
