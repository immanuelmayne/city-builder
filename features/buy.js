// Buying things 🛍️ and owning them 🎒.
// In 3D walk mode, go into a shop (the Stores 🏪), the Pet Store 🐶 or the Car Shop 🚗, walk up to the counter and press E (or ✋):
// a little shop opens with things to buy, each with a price. You only ever spend money when YOU press Buy,
// and only if you can afford it ("Not enough money" otherwise: your money never goes below $0).
//   Shop: cookies, ice cream, a balloon, a teddy bear, a hat, sunglasses.
//   Pet Store: a puppy, kitten, bunny, goldfish or parrot. The pet you pick follows you around when you walk in 3D.
//   Car Shop: five kinds of car in lots of colours. It is parked on a road near your nearest home.
//     In 3D walk mode, press E next to your car (or the 🚗 button) to drive it along the roads: W/S go and stop, A/D steer, E to get out.
// Everything you own is in the 🎒 My stuff panel (top bar) and is saved with the city (G.ext.buy).
// API: G.buy = { CATALOG, STORES, inv(), buy(id, opt), openShop(kind), closeShop(), setPet(k), wear(id), eat(id), parkSpot(near),
//                carNear(), driving(), startDrive(k), stopDrive(), pet() }
(() => {
'use strict';
const V = () => G.view3d, W = () => G.view3d && G.view3d.walk, room = () => G.interiors && G.interiors.inside();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- what is for sale ----------
const COLORS = { red: [220, 50, 50], blue: [50, 110, 220], yellow: [250, 205, 40], green: [70, 180, 90], orange: [250, 140, 40], pink: [255, 130, 180], white: [240, 240, 245], black: [40, 40, 48] };
const CARS = { // len / width / body height / cabin height (in tiles)
  mini: { title: 'Mini', price: 2000, len: .17, wid: .1, h: .045, cab: .035 },
  family: { title: 'Family car', price: 5000, len: .22, wid: .12, h: .05, cab: .045 },
  sports: { title: 'Sports car', price: 9000, len: .25, wid: .125, h: .038, cab: .03 },
  jeep: { title: 'Jeep', price: 13000, len: .22, wid: .125, h: .07, cab: .04 },
  limo: { title: 'Limo', price: 20000, len: .36, wid: .12, h: .05, cab: .04 },
};
const CATALOG = {
  cookie: { kind: 'item', icon: '🍪', title: 'Cookie', name: 'a cookie', price: 5, eat: 1 },
  icecream: { kind: 'item', icon: '🍦', title: 'Ice cream', name: 'an ice cream', price: 8, eat: 1 },
  balloon: { kind: 'item', icon: '🎈', title: 'Balloon', name: 'a balloon', price: 10, wear: 1 },
  toy: { kind: 'item', icon: '🧸', title: 'Teddy bear', name: 'a teddy bear', price: 30 },
  hat: { kind: 'item', icon: '🎩', title: 'Top hat', name: 'a hat', price: 60, wear: 1 },
  sunglasses: { kind: 'item', icon: '🕶️', title: 'Sunglasses', name: 'sunglasses', price: 100, wear: 1 },
  fish: { kind: 'pet', icon: '🐠', title: 'Goldfish', name: 'a goldfish', price: 200 },
  bunny: { kind: 'pet', icon: '🐰', title: 'Bunny', name: 'a bunny', price: 300 },
  kitten: { kind: 'pet', icon: '🐱', title: 'Kitten', name: 'a kitten', price: 450 },
  puppy: { kind: 'pet', icon: '🐶', title: 'Puppy', name: 'a puppy', price: 500 },
  parrot: { kind: 'pet', icon: '🦜', title: 'Parrot', name: 'a parrot', price: 800 },
};
for (const [k, c] of Object.entries(CARS)) CATALOG[k] = { kind: 'car', icon: '🚗', title: c.title, price: c.price, car: c };
const STORES = {
  shop: { title: '🏪 Shop', ids: ['cookie', 'icecream', 'balloon', 'toy', 'hat', 'sunglasses'] },
  petstore: { title: '🐶 Pet Store', ids: ['fish', 'bunny', 'kitten', 'puppy', 'parrot'] },
  carshop: { title: '🚗 Car Shop', ids: ['mini', 'family', 'sports', 'jeep', 'limo'] },
};
const MAX_PETS = 8, MAX_CARS = 6;

// ---------- what you own (saved: G.ext.buy) ----------
const fresh = () => ({ v: 1, items: {}, worn: {}, pets: [], pet: -1, cars: [], color: 'red' });
const E = () => { const e = G.ext.buy || (G.ext.buy = fresh()); e.items = e.items || {}; e.worn = e.worn || {}; e.pets = e.pets || []; e.cars = e.cars || []; if (e.pet === undefined) e.pet = -1; return e; };
G.on('newCity', () => { G.ext.buy = fresh(); closeShop(); stopDrive(true); pp = null; });
G.on('load', () => { E(); closeShop(); stopDrive(true); pp = null; });
G.on('expandMap', (d, remap) => { const b = d.ext && d.ext.buy; if (!b || !b.cars) return; for (const c of b.cars) { const n = remap(c.t); if (n >= 0) c.t = n; } });
const carXZ = c => [c.t % G.N + c.fx, ((c.t / G.N) | 0) + c.fz];

// ---------- buying ----------
function buy(id, opt = {}) {
  const d = CATALOG[id], e = E(); if (!d) return false;
  if (d.kind === 'pet' && e.pets.length >= MAX_PETS) { msg(`🐾 You already have ${MAX_PETS} pets. That is plenty!`); return false; }
  if (d.kind === 'car' && e.cars.length >= MAX_CARS) { msg(`🚗 You already have ${MAX_CARS} cars. Where would you park another?`); return false; }
  if (G.money < d.price) { msg('Not enough money'); if (G.fail) G.fail('Not enough money!'); return false; }
  let name = d.name, extra = '';
  if (d.kind === 'car') {
    const col = COLORS[opt.color] ? opt.color : (COLORS[e.color] ? e.color : 'red');
    name = `a ${col} ${d.title.toLowerCase()}`;
    const sp = parkSpot(opt.near);
    if (!sp) { msg('🚧 There is no road to park on! Build a road first.'); return false; }
    G.money -= d.price; // the one and only money deduction
    e.cars.push({ k: id, col, c: COLORS[col], n: `${col[0].toUpperCase() + col.slice(1)} ${d.title}`, t: sp.t, fx: sp.fx, fz: sp.fz, an: sp.an });
    extra = ' It is parked on a road near your home.';
  } else {
    G.money -= d.price; // the one and only money deduction
    if (d.kind === 'pet') { e.pets.push({ k: id, n: d.title }); e.pet = e.pets.length - 1; pp = null; extra = ' It follows you when you walk in 3D!'; }
    else { e.items[id] = (e.items[id] || 0) + 1; if (d.wear && !e.worn[id]) e.worn[id] = 1; }
  }
  G.updateUI && G.updateUI();
  G.toast(`🛍️ Bought ${name}! -$${G.fmt(d.price)}`, 'good');
  if (extra && G.toast) setTimeout(() => G.toast('🎒' + extra, 'good'), 600);
  if (G.sfx) G.sfx('ding');
  G.emit('bought', id, d.price);
  refreshShop(); refreshStuff();
  if (G.save) try { G.save(); } catch (err) { /* saving is best effort */ }
  return true;
}
function msg(t) { if (ui && ui.shop) { ui.note.textContent = t; ui.note.hidden = !t; } }

// ---------- where a new car gets parked ----------
function parkSpot(near) {
  const N = G.N, m = G.map, e = E(), taken = new Set(e.cars.map(c => c.t));
  const rm = room(), w = W();
  let ref = near !== undefined ? near : rm ? rm.i : w && w.on ? Math.floor(w.z) * N + Math.floor(w.x) : (G.cam && G.cam.target) || (N / 2 | 0) * N + (N / 2 | 0);
  const rx = ref % N, ry = (ref / N) | 0;
  let home = -1, bh = 14;
  for (let k = 0; k < m.length; k++) { const t = m[k]; if (t.b !== 'R' || !(t.lvl > 0)) continue; const d = Math.hypot(k % N - rx, ((k / N) | 0) - ry); if (d < bh) { bh = d; home = k; } }
  if (home >= 0) ref = home;
  const hx = ref % N, hy = (ref / N) | 0;
  let best = -1, bd = 1e9;
  for (let k = 0; k < m.length; k++) {
    if (m[k].b !== 'road' || taken.has(k) || m[k].water) continue;
    const d = Math.hypot(k % N - hx, ((k / N) | 0) - hy); if (d < bd) { bd = d; best = k; }
  }
  if (best < 0) return null;
  const x = best % N, y = (best / N) | 0, isRoad = (a, b) => a >= 0 && b >= 0 && a < N && b < N && m[b * N + a].b === 'road';
  const alongX = isRoad(x - 1, y) || isRoad(x + 1, y), alongZ = isRoad(x, y - 1) || isRoad(x, y + 1);
  if (alongX || !alongZ) return { t: best, fx: .5, fz: .5 + .26, an: 0 };   // along x, parked on the lower side of the road
  return { t: best, fx: .5 + .26, fz: .5, an: Math.PI / 2 };                 // along z, on the right side
}

// ---------- a thing turned by angle an around the up axis (like features/indoorfun.js) ----------
function obox(P, cx, cz, w, d, y0, h, an, c) {
  const col = P.C(c), ca = Math.cos(an), sa = Math.sin(an), y1 = y0 + h, ctr = [cx, y0 + h / 2, cz];
  const p = (u, v, y) => [cx + u * ca - v * sa, y, cz + u * sa + v * ca], hw = w / 2, hd = d / 2;
  const A = [-hw, -hd], B = [hw, -hd], Cc = [hw, hd], D = [-hw, hd];
  P.quad(p(...A, y1), p(...B, y1), p(...Cc, y1), p(...D, y1), col, ctr);
  for (const [s, en] of [[A, B], [B, Cc], [Cc, D], [D, A]]) P.quad(p(...s, y0), p(...en, y0), p(...en, y1), p(...s, y1), col, ctr);
}
// a part of something at (x, z) facing `an`: du along the way it faces, dv across
const part = (P, x, z, an, du, dv, y0, w, d, h, c) => obox(P, x + du * Math.cos(an) - dv * Math.sin(an), z + du * Math.sin(an) + dv * Math.cos(an), w, d, y0, h, an, c);

function drawCar(P, x, z, y, an, k, col, driving) {
  const s = CARS[k] || CARS.mini, glass = [190, 225, 245], dark = [30, 30, 34];
  for (const [du, dv] of [[-.32, -1], [.32, -1], [-.32, 1], [.32, 1]]) part(P, x, z, an, du * s.len, dv * s.wid * .52, y, s.len * .17, s.wid * .12, s.h * .55, dark);
  part(P, x, z, an, 0, 0, y + s.h * .35, s.len, s.wid, s.h, col);
  if (!driving) { part(P, x, z, an, -s.len * .06, 0, y + s.h * 1.35, s.len * (k === 'limo' ? .7 : .5), s.wid * .86, s.cab, glass); part(P, x, z, an, -s.len * .06, 0, y + s.h * 1.35 + s.cab, s.len * (k === 'limo' ? .7 : .5) * .9, s.wid * .8, .006, col); }
  else part(P, x, z, an, s.len * .28, 0, y + s.h * 1.35, s.len * .08, s.wid * .8, .02, glass); // just the windscreen frame, so you can see out
  part(P, x, z, an, s.len * .5, -s.wid * .3, y + s.h * .5, .008, .02, .015, [255, 240, 170]); part(P, x, z, an, s.len * .5, s.wid * .3, y + s.h * .5, .008, .02, .015, [255, 240, 170]);
}
function drawPet(P, p, y, k, tm) {
  const PS = 2.2, sp = (P, x, z, an, du, dv, y0, w, d, h, c) => part(P, x, z, an, du * PS, dv * PS, y + (y0 - y) * PS, w * PS, d * PS, h * PS, c); // pets are drawn bigger so you can see them
  const { x, z, an } = p, bob = Math.abs(Math.sin(tm * 12 + p.ph)) * (p.moving ? .012 : 0);
  if (k === 'puppy' || k === 'kitten') {
    const s = k === 'kitten' ? .78 : 1, c = k === 'kitten' ? [150, 150, 158] : [205, 150, 90], dk = k === 'kitten' ? [100, 100, 108] : [150, 100, 55];
    for (const [du, dv] of [[-.035, -.014], [-.035, .014], [.035, -.014], [.035, .014]]) sp(P, x, z, an, du * s, dv * s, y, .014 * s, .012 * s, .03 * s + bob * .3, dk);
    sp(P, x, z, an, 0, 0, y + .026 * s + bob, .11 * s, .05 * s, .042 * s, c);
    sp(P, x, z, an, .065 * s, 0, y + .04 * s + bob, .045 * s, .04 * s, .04 * s, c);
    sp(P, x, z, an, .088 * s, 0, y + .046 * s + bob, .014 * s, .022 * s, .014 * s, [40, 30, 30]);
    sp(P, x, z, an, .055 * s, -.016 * s, y + .078 * s + bob, .012 * s, .01 * s, (k === 'kitten' ? .022 : .016) * s, dk); sp(P, x, z, an, .055 * s, .016 * s, y + .078 * s + bob, .012 * s, .01 * s, (k === 'kitten' ? .022 : .016) * s, dk);
    sp(P, x, z, an, -.07 * s, Math.sin(tm * (k === 'kitten' ? 3 : 14)) * .012, y + .05 * s + bob, .04 * s, .01 * s, .01 * s, c);
  } else if (k === 'bunny') {
    const hop = Math.abs(Math.sin(tm * 9 + p.ph)) * (p.moving ? .03 : 0), c = [245, 245, 245];
    sp(P, x, z, an, 0, 0, y + .012 + hop, .07, .045, .045, c); sp(P, x, z, an, .04, 0, y + .035 + hop, .034, .034, .034, c);
    sp(P, x, z, an, .04, -.008, y + .068 + hop, .01, .008, .045, [255, 200, 210]); sp(P, x, z, an, .04, .008, y + .068 + hop, .01, .008, .045, c);
    sp(P, x, z, an, -.04, 0, y + .03 + hop, .022, .022, .022, [255, 255, 255]);
  } else if (k === 'fish') { // a goldfish in a little floating bowl
    const fy = y + .14 + Math.sin(tm * 2 + p.ph) * .008;
    const fb = y + (fy - y) * PS; P.cyl(x, z, fb, .034 * PS, .045 * PS, [190, 225, 245], 10, .04 * PS); P.cyl(x, z, fb, .03 * PS, .02 * PS, [90, 170, 230], 10, .03 * PS);
    sp(P, x, z, an, Math.sin(tm * 3) * .01, 0, fy + .02, .03, .012, .015, [255, 140, 30]); sp(P, x, z, an, Math.sin(tm * 3) * .01 - .02, 0, fy + .02, .012, .004, .014, [255, 100, 20]);
  } else if (k === 'parrot') { // flies at your shoulder
    const fy = y + .14 + Math.sin(tm * 3 + p.ph) * .01, fl = Math.sin(tm * 18 + p.ph) * .018;
    sp(P, x, z, an, 0, 0, fy, .05, .028, .028, [60, 190, 90]); sp(P, x, z, an, .03, 0, fy + .012, .024, .024, .024, [230, 50, 50]);
    sp(P, x, z, an, .047, 0, fy + .015, .012, .01, .01, [250, 200, 40]); sp(P, x, z, an, -.045, 0, fy + .004, .04, .012, .008, [60, 120, 230]);
    sp(P, x, z, an, 0, .026, fy + .012 + fl, .028, .03, .004, [60, 120, 230]); sp(P, x, z, an, 0, -.026, fy + .012 - fl, .028, .03, .004, [60, 120, 230]);
  }
}

// ---------- your pet follows you ----------
let pp = null, lastFrame = 0;
const walking = () => { const w = W(), v = V(); return !!(w && w.on && v && v.active && !room()); };
function petStep(dt) {
  const e = E(), w = W();
  if (!walking() || e.pet < 0 || !e.pets[e.pet] || drv) { if (!walking()) pp = null; return; }
  const sx = Math.sin(w.yaw), cz = Math.cos(w.yaw), fx = -sx, fz = -cz, rx = cz, rz = -sx;
  const tx = w.x + fx * .32 + rx * .17, tz = w.z + fz * .32 + rz * .17; // a little ahead and to your right so it is in view (behind you is behind the camera)
  if (!pp || Math.hypot(pp.x - w.x, pp.z - w.z) > 8) pp = { x: tx, z: tz, an: Math.atan2(fz, fx), ph: Math.random() * 6, moving: false, stuck: 0 };
  const dx = tx - pp.x, dz = tz - pp.z, d = Math.hypot(dx, dz);
  pp.moving = d > .1;
  if (pp.moving) {
    const sp = Math.min(2.6, d * 3 + .3) * dt, nx = pp.x + dx / d * sp, nz = pp.z + dz / d * sp, bl = V().walkBlocked;
    if (!bl || !bl(nx, nz)) { pp.x = nx; pp.z = nz; pp.stuck = 0; }
    else if (!bl(nx, pp.z)) { pp.x = nx; } else if (!bl(pp.x, nz)) { pp.z = nz; }
    else if ((pp.stuck += dt) > 1.5) { pp.x = w.x; pp.z = w.z; pp.stuck = 0; }
    pp.an = Math.atan2(dz, dx);
  }
}
G.on('frame', dt => { lastFrame = dt; petStep(dt); updateDriveBtn(); updateWear(); });
// what you wear, seen from your own eyes while walking: the top hat's brim at the top of the view, sunglasses tint it
let wearFx = null;
function updateWear() {
  const e = G.ext && G.ext.buy, on = walking() && e && e.worn, hat = !!(on && e.worn.hat), sun = !!(on && e.worn.sunglasses);
  if (!wearFx) {
    if (!hat && !sun) return;
    const css = document.createElement('style');
    css.textContent = '#wearFx { position: fixed; inset: 0; pointer-events: none; overflow: hidden; }' +
      '#wearFx .brim { position: absolute; left: -15%; right: -15%; top: -16vh; height: 24vh; border-radius: 0 0 50% 50%; background: #18181d; box-shadow: 0 2px 10px rgba(0,0,0,.4); }' +
      '#wearFx .shades { position: absolute; inset: 0; background: rgba(15,25,45,.3); box-shadow: inset 0 0 12vmin rgba(0,0,0,.55); }' +
      '#wearFx [hidden] { display: none; }';
    document.head.appendChild(css);
    wearFx = document.createElement('div'); wearFx.id = 'wearFx';
    wearFx.innerHTML = '<div class="shades"></div><div class="brim"></div>';
    const cv = document.getElementById('c'); // right over the game picture, under every button and panel
    if (cv && cv.insertAdjacentElement) cv.insertAdjacentElement('afterend', wearFx); else document.body.appendChild(wearFx);
    wearFx.brimEl = wearFx.querySelector('.brim'); wearFx.shadesEl = wearFx.querySelector('.shades');
  }
  wearFx.hidden = !hat && !sun; wearFx.brimEl.hidden = !hat; wearFx.shadesEl.hidden = !sun;
}

// ---------- drawing in 3D ----------
G.on('mesh3d', (P, kind) => {
  if (kind !== 'dynamic' || room()) return;
  const N = G.N, e = E(), gy = (x, z) => { const i = Math.floor(z) * N + Math.floor(x), t = G.map[i]; return t ? P.groundY(i) + (t.b === 'road' ? .006 : 0) : 0; };
  e.cars.forEach((c, k) => {
    if (drv === c) return;
    const [x, z] = carXZ(c); drawCar(P, x, z, gy(x, z) + .004, c.an, c.k, c.c, false);
  });
  if (!walking()) return;
  const w = W();
  if (drv) { const s = CARS[drv.k] || CARS.mini; drawCar(P, w.x, w.z, gy(w.x, w.z) + .004, drv.an, drv.k, drv.c, true); void s; }
  else if (pp && e.pets[e.pet]) drawPet(P, pp, gy(pp.x, pp.z), e.pets[e.pet].k, G.time);
  if (e.worn.balloon && !drv) { // a balloon on a string in your hand
    const sx = Math.sin(w.yaw), cz = Math.cos(w.yaw), bx = w.x - sx * .2 + cz * .1, bz = w.z - cz * .2 - sx * .1, by = gy(w.x, w.z);
    P.box(bx, bz, .004, .004, by + .05, .13, [90, 90, 90]); P.cyl(bx, bz, by + .17 + Math.sin(G.time * 2) * .006, .03, .045, [240, 70, 90], 9, .02);
  }
});

// ---------- driving ----------
let drv = null, speed = 0, driveBtn = null, bumped = 0;
const driving = () => drv;
function carNear(R = 1.3) {
  const w = W(); if (!w || !w.on) return null;
  let best = null, bd = R;
  for (const c of E().cars) { const [x, z] = carXZ(c), d = Math.hypot(x - w.x, z - w.z); if (d < bd) { bd = d; best = c; } }
  return best;
}
function startDrive(c) {
  if (!walking() || !c || drv) return false;
  const w = W(), [x, z] = carXZ(c), hx = Math.cos(c.an), hz = Math.sin(c.an);
  const fx = -Math.sin(w.yaw), fz = -Math.cos(w.yaw), flip = (hx * fx + hz * fz) < 0;
  drv = c; speed = 0; w.x = x; w.z = z; w.jx = w.jy = 0;
  const an = flip ? c.an + Math.PI : c.an;
  w.yaw = Math.atan2(-Math.cos(an), -Math.sin(an)); // look the way the car points (heading (-sin yaw, -cos yaw) = (cos an, sin an))
  c.an = an;
  G.toast('🚗 Vroom! W / S to go and stop, A / D to steer. Stay on the road. Press E to get out.', 'good');
  if (G.sfx) G.sfx('honk');
  return true;
}
function stopDrive(quiet) {
  if (!drv) return false;
  const c = drv; drv = null; speed = 0;
  const w = W(), N = G.N;
  if (w && Number.isFinite(w.x) && Number.isFinite(w.z)) { // park it where you are, on the road, then step out beside it
    // (also when walking already stopped - G, Esc or V - where you were is still kept in w)
    const x = clamp(w.x, .01, N - .01), z = clamp(w.z, .01, N - .01), t = Math.floor(z) * N + Math.floor(x);
    c.t = t; c.fx = x - Math.floor(x); c.fz = z - Math.floor(z); c.an = Math.atan2(-Math.cos(w.yaw), -Math.sin(w.yaw));
    if (w.on) { w.x += Math.cos(c.an + Math.PI / 2) * .22; w.z += Math.sin(c.an + Math.PI / 2) * .22; }
  }
  if (!quiet) G.toast('🅿️ You parked your car.', 'good');
  refreshStuff();
  return true;
}
function driveStep(dt) {
  const w = W(), k = G.keys, N = G.N;
  let thr = -w.jy + ((k.has('w') || k.has('arrowup')) ? 1 : 0) - ((k.has('s') || k.has('arrowdown')) ? 1 : 0);
  let str = w.jx * 0 + ((k.has('a') ? 1 : 0) - (k.has('d') ? 1 : 0)) - w.jx;
  thr = clamp(thr, -1, 1); str = clamp(str, -1, 1);
  const top = (drv.k === 'sports' ? 6 : drv.k === 'mini' ? 4.4 : 5), rev = -1.8;
  if (thr > 0) speed = Math.min(top, speed + (speed < 0 ? 9 : 4) * dt); else if (thr < 0) speed = Math.max(rev, speed - (speed > 0 ? 9 : 3) * dt);
  else speed -= Math.sign(speed) * Math.min(Math.abs(speed), 3 * dt);
  w.yaw += str * 1.7 * dt * clamp(speed / 1.5, -1, 1);
  const nx = w.x - Math.sin(w.yaw) * speed * dt, nz = w.z - Math.cos(w.yaw) * speed * dt;
  const ok = (x, z) => { const t = G.map[Math.floor(z) * N + Math.floor(x)]; return !!t && t.b === 'road' && x > 0 && z > 0 && x < N && z < N; };
  if (ok(nx, nz)) { w.x = nx; w.z = nz; }
  else if (ok(nx, w.z)) { w.x = nx; speed *= .6; } else if (ok(w.x, nz)) { w.z = nz; speed *= .6; }
  else { if (Math.abs(speed) > 1 && G.time - bumped > 2) { bumped = G.time; G.toast('🚧 Bump! Stay on the road.', 'bad'); } speed = 0; }
}
G.on('ready', () => {
  const V3 = V(); if (!V3) return;
  const prev = G.keyPan;
  G.keyPan = dt => {
    if (!drv) return prev(dt);
    const w = W();
    if (!walking()) { stopDrive(true); return prev(dt); }
    driveStep(dt);
    const k = G.keys, held = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown'].filter(x => k.has(x)), jx = w.jx, jy = w.jy, x0 = w.x, z0 = w.z;
    held.forEach(x => k.delete(x)); w.jx = w.jy = 0;
    prev(dt); // (lets the usual code settle your height; the movement keys are held back)
    w.x = x0; w.z = z0; held.forEach(x => k.add(x)); w.jx = jx; w.jy = jy;
  };
});
G.on('key', e => {
  const w = W(); if (!w || !w.on || !V().active || e.repeat || room()) return false;
  if (e.key.toLowerCase() !== 'e' || e.ctrlKey || e.metaKey) return false;
  if (drv) { stopDrive(); if (G.keys) G.keys.delete('e'); return true; }
  const c = carNear(.9); if (!c) return false;
  const ok = startDrive(c); if (ok && G.keys) G.keys.delete('e'); return ok;
});
function updateDriveBtn() {
  const show = walking() && (drv || carNear(1.3));
  if (!driveBtn && !show) return;
  if (!driveBtn) {
    driveBtn = document.createElement('button'); driveBtn.id = 'v3drive'; driveBtn.hidden = true; driveBtn.title = 'Drive your car (E)';
    const st = document.createElement('style');
    st.textContent = `#v3drive { position: fixed; right: calc(316px + env(safe-area-inset-right, 0px)); bottom: calc(130px + env(safe-area-inset-bottom, 0px)); width: 72px; height: 72px;
      border-radius: 50%; font-size: 13px; line-height: 1.1; font-weight: 700; padding: 0; background: rgba(18,24,38,.7); border: 2px solid rgba(90,180,255,.9); z-index: 3; touch-action: none; }
      @media (max-width: 600px) { #v3drive { right: calc(152px + env(safe-area-inset-right, 0px)); bottom: calc(214px + env(safe-area-inset-bottom, 0px)); } }
      #v3drive b { display: block; font-size: 26px; } #v3drive[hidden] { display: none; } #v3drive:active { background: rgba(90,180,255,.9); color: #1b1b1b; }`;
    document.head.appendChild(st); document.body.appendChild(driveBtn);
    driveBtn.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); if (drv) stopDrive(); else startDrive(carNear(1.3)); });
  }
  driveBtn.hidden = !show;
  const lab = drv ? 'out' : 'in'; if (driveBtn.dataset.lab !== lab) { driveBtn.dataset.lab = lab; driveBtn.innerHTML = drv ? '<b>🅿️</b>Get out' : '<b>🚗</b>Drive'; }
}

// ---------- the shop pop-up ----------
let ui = null, shopKind = null;
function css() {
  const st = document.createElement('style');
  st.textContent = `#buyshop, #mystuff { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(92vw, 400px); max-height: min(78vh, 560px); display: flex; flex-direction: column; z-index: 6; padding: 12px; }
    #buyshop[hidden], #mystuff[hidden] { display: none; }
    .bsHead { display: flex; align-items: center; gap: 8px; font-size: 18px; font-weight: 800; color: var(--acc, #ffd23f); }
    .bsHead span { flex: 1; } .bsHead small { font-size: 14px; color: #9bff9b; } .bsHead button { padding: 2px 10px; }
    .bsNote { margin: 6px 0 0; color: #ff9b9b; font-weight: 700; } .bsNote[hidden] { display: none; }
    .bsList { overflow-y: auto; margin-top: 8px; padding-right: 4px; display: flex; flex-direction: column; gap: 6px; }
    .bsRow { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 10px; background: rgba(255,255,255,.07); }
    .bsRow .ic { font-size: 28px; width: 36px; text-align: center; } .bsRow .nm { flex: 1; font-weight: 700; } .bsRow .nm small { display: block; font-weight: 400; opacity: .75; }
    .bsRow button { white-space: nowrap; } .bsRow button.no { opacity: .5; }
    .bsSw { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-top: 8px; } .bsSw i { width: 22px; height: 22px; border-radius: 50%; border: 2px solid rgba(255,255,255,.4); cursor: pointer; display: inline-block; }
    .bsSw i.on { border-color: var(--acc, #ffd23f); box-shadow: 0 0 0 2px var(--acc, #ffd23f); }
    #mystuff h4 { margin: 8px 0 2px; color: var(--acc, #ffd23f); }`;
  document.head.appendChild(st);
}
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function build() {
  if (ui) return; css();
  const shop = el('div'); shop.id = 'buyshop'; shop.className = 'panel'; shop.hidden = true;
  const head = el('div', 'bsHead'), title = el('span'), money = el('small'), close = el('button', '', '✖');
  close.addEventListener('click', () => closeShop()); head.append(title, money, close);
  const note = el('div', 'bsNote'); note.hidden = true;
  const sw = el('div', 'bsSw'), list = el('div', 'bsList');
  shop.append(head, note, sw, list); document.body.appendChild(shop);
  const stuff = el('div'); stuff.id = 'mystuff'; stuff.className = 'panel'; stuff.hidden = true; document.body.appendChild(stuff);
  ui = { shop, title, money, note, sw, list, stuff };
  shop.addEventListener('pointerdown', ev => ev.stopPropagation()); stuff.addEventListener('pointerdown', ev => ev.stopPropagation());
}
function openShop(kind) {
  if (!STORES[kind]) return false; build();
  shopKind = kind; ui.shop.hidden = false; ui.stuff.hidden = true; ui.note.hidden = true; refreshShop();
  if (G.sfx) G.sfx('ding');
  return true;
}
function closeShop() { shopKind = null; if (ui) ui.shop.hidden = true; }
function refreshShop() {
  if (!ui || !shopKind) return;
  const S = STORES[shopKind], e = E();
  ui.title.textContent = S.title; ui.money.textContent = '💰 $' + G.fmt(G.money);
  ui.sw.replaceChildren();
  if (shopKind === 'carshop') {
    ui.sw.append(el('span', '', 'Colour:'));
    for (const [n, c] of Object.entries(COLORS)) { const i = el('i', e.color === n ? 'on' : ''); i.style.background = `rgb(${c})`; i.title = n; i.addEventListener('click', () => { e.color = n; refreshShop(); }); ui.sw.append(i); }
  }
  ui.list.replaceChildren();
  for (const id of S.ids) {
    const d = CATALOG[id], row = el('div', 'bsRow'), nm = el('div', 'nm', d.title), b = el('button', G.money < d.price ? 'no' : '', `Buy $${G.fmt(d.price)}`);
    const own = d.kind === 'item' ? e.items[id] : d.kind === 'pet' ? e.pets.filter(p => p.k === id).length : e.cars.filter(c => c.k === id).length;
    nm.append(el('small', '', own ? `You have ${own}` : d.kind === 'pet' ? 'Follows you around in 3D' : d.kind === 'car' ? 'Parked near your home' : ''));
    b.addEventListener('click', () => buy(id)); row.append(el('div', 'ic', d.icon), nm, b); ui.list.append(row);
  }
}

// ---------- 🎒 My stuff ----------
function toggleStuff() { build(); const on = ui.stuff.hidden; ui.stuff.hidden = !on; if (on) { closeShop(); refreshStuff(); } }
function refreshStuff() {
  if (!ui || ui.stuff.hidden) return;
  const e = E(), s = ui.stuff; s.replaceChildren();
  const head = el('div', 'bsHead'), t = el('span', '', '🎒 My stuff'), x = el('button', '', '✖'); x.addEventListener('click', () => { s.hidden = true; }); head.append(t, x); s.append(head);
  const list = el('div', 'bsList'); s.append(list);
  const sec = n => list.append(el('h4', '', n)), row = (icon, name, sub, ...btns) => { const r = el('div', 'bsRow'), nm = el('div', 'nm', name); if (sub) nm.append(el('small', '', sub)); r.append(el('div', 'ic', icon), nm, ...btns); list.append(r); };
  const btn = (txt, fn) => { const b = el('button', '', txt); b.addEventListener('click', fn); return b; };
  const items = Object.keys(e.items).filter(k => e.items[k] > 0);
  if (!items.length && !e.pets.length && !e.cars.length) list.append(el('p', '', 'Nothing yet! Walk into a 🏪 shop, the 🐶 Pet Store or the 🚗 Car Shop in 3D (press V, then G) and press E at the counter.'));
  if (items.length) sec('Things');
  for (const id of items) { const d = CATALOG[id], n = e.items[id];
    row(d.icon, d.title + (n > 1 ? ` x${n}` : ''), d.wear ? (e.worn[id] ? 'Wearing it' : '') : '', ...(d.wear ? [btn(e.worn[id] ? 'Take off' : 'Wear', () => wear(id))] : []), ...(d.eat ? [btn('Eat 😋', () => eat(id))] : [])); }
  if (e.pets.length) sec('Pets');
  e.pets.forEach((p, k) => row(CATALOG[p.k].icon, p.n, e.pet === k ? 'Following you in 3D' : '', btn(e.pet === k ? 'Send home' : 'Follow me', () => setPet(e.pet === k ? -1 : k))));
  if (e.cars.length) sec('Cars');
  e.cars.forEach(c => row('🚗', c.n, 'In 3D, press E next to it to drive', btn('Where? 📍', () => { s.hidden = true; G.centerOn && G.centerOn(c.t); })));
}
function wear(id) { const e = E(); if (!e.items[id] || !CATALOG[id].wear) return false; e.worn[id] = e.worn[id] ? 0 : 1; if (G.sfx) G.sfx('click'); refreshStuff(); updateWear(); return true; }
function eat(id) { const e = E(); if (!(e.items[id] > 0) || !CATALOG[id].eat) return false; e.items[id]--; if (G.sfx) G.sfx('munch'); G.toast(`😋 Yum! You ate ${CATALOG[id].name}.`, 'good'); refreshStuff(); return true; }
function setPet(k) { const e = E(); if (k >= 0 && !e.pets[k]) return false; e.pet = k; pp = null; if (k >= 0) G.toast(`${CATALOG[e.pets[k].k].icon} ${e.pets[k].n} will follow you when you walk in 3D!`, 'good'); refreshStuff(); return true; }
G.on('ready', () => { if (G.ui && G.ui.topButton) G.ui.topButton('🎒', 'My stuff', toggleStuff); });

// ---------- the counters in the shops ----------
const shopOf = rm => rm.type === 'carshop' ? 'carshop' : rm.type === 'petstore' ? 'petstore' : rm.kind === 'shop' ? 'shop' : null;
G.on('roomMade', (rm, H) => {
  if (rm.type === 'petstore') { H.counter(rm.w * .72, rm.d - .2, .34, .09, [230, 140, 70]); H.bx(rm.w * .72 - .08, rm.d - .2, .06, .05, .05, .05, [255, 200, 90]); }
  if (rm.type === 'carshop') H.bx(rm.w * .72, .2, .04, .04, .05, .05, [255, 220, 90]); // a sign on the desk
});
G.on('indoorThings', (T, rm, add) => {
  const kind = shopOf(rm); if (!kind) return;
  const open = () => openShop(kind);
  if (kind === 'shop') { const c = T.find(t => t.id === 'counter'); if (c) { c.label = () => 'Buy things 🛍️'; c.act = open; c.reach = .25; } return; }
  if (kind === 'petstore') add({ id: 'buy', x: rm.w * .72, z: rm.d - .2, hw: .17, hd: .045, reach: .22, label: () => 'Buy a pet 🐾', act: open });
  else add({ id: 'buy', x: rm.w * .72, z: .15, hw: .1, hd: .06, reach: .25, label: () => 'Buy a car 🚗', act: open });
});
for (const ev of ['leftBuilding', 'newCity', 'load']) G.on(ev, () => closeShop());
G.on('key', e => {
  if (e.key !== 'Escape') return false;
  if (shopKind) { closeShop(); return true; }
  if (ui && !ui.stuff.hidden) { ui.stuff.hidden = true; return true; }
  return false;
});

G.buy = { CATALOG, STORES, CARS, COLORS, inv: E, buy, openShop, closeShop, shopOpen: () => shopKind, setPet, wear, eat, parkSpot, carNear, driving, startDrive, stopDrive, pet: () => pp, carXZ, toggleStuff };
})();
