// Buying things in shops, pets that follow you, cars you can park and drive, the 🎒 inventory (features/buy.js).  node tests/buy.mjs
import { boot, buildTestCity, runDays, clearArea, put } from './harness.mjs';

const { G, errors, flush, window } = boot();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error('FAIL:', msg); } else console.log('ok  ', msg); };

G.newCity({ name: 'Shoppington', seed: 5, size: 64 }); flush();
const c = buildTestCity(G);
runDays(G, 30); flush();
const B = G.buy, V = G.view3d, I = G.interiors, F = G.indoorFun, walk = V.walk;
ok(!!B && !!V && !!I && !!F, 'buy, 3D, rooms and room fun are there');
const toasts = []; const toast0 = G.toast; G.toast = (m, k) => { toasts.push(String(m)); return toast0(m, k); };
const lastToast = () => toasts.at(-1) || '';
V.active = true; // (pretend the 3D view is on: there is no GL here)
const tick = (n = 1, dt = .05) => { for (let k = 0; k < n; k++) { G.time += dt; G.emit('frame', dt); } };
const press = key => G.ask('key', { key, preventDefault() {} });
const noNaN = () => { const b = V.lastBuffer(); for (let k = 0; k < b.length; k++) if (!Number.isFinite(b[k])) return false; return true; };
const dyn = () => { V.mesh.begin(); G.emit('mesh3d', V.parts, 'dynamic'); return V.mesh.count(); };

// a street with a house, a pet store, a car shop and a corner shop
const y0 = c + 13; clearArea(G, c - 8, y0 - 2, c + 12, y0 + 5);
G.money += 1e5;
for (let x = c - 8; x <= c + 12; x++) put(G, 'road', x, y0 - 1);
for (let y = y0 - 1; y >= y0 - 6; y--) put(G, 'road', c + 12, y);
ok(put(G, 'petstore', c - 3, y0), 'placed a Pet Store');
ok(put(G, 'carshop', c + 3, y0), 'placed a Car Shop');
ok(put(G, 'R', c + 9, y0), 'placed a home');
G.map[G.idx(c + 9, y0)].lvl = 1;
G.recompute(); flush();
const e = B.inv();
ok(e && e.pets.length === 0 && e.cars.length === 0, 'starts with nothing');

// ---------- buying: exactly one deduction, never below $0 ----------
G.money = 1000; let m0 = G.money;
ok(B.buy('cookie'), 'bought a cookie');
ok(G.money === m0 - 5, `a cookie costs exactly $5 (money ${m0} -> ${G.money})`);
ok(/Bought a cookie! -\$5/.test(lastToast()), 'toast: ' + lastToast());
ok(e.items.cookie === 1, 'one cookie in the inventory');
m0 = G.money; ok(B.buy('hat') && G.money === m0 - 60 && e.worn.hat === 1, 'a hat costs $60 and you wear it');
m0 = G.money; ok(B.buy('sunglasses') && G.money === m0 - 100, 'sunglasses cost $100');
m0 = G.money; ok(B.buy('balloon') && G.money === m0 - 10 && B.buy('toy') && G.money === m0 - 40, 'balloon $10 and teddy bear $30');
G.money = 499; ok(!B.buy('puppy') && G.money === 499 && e.pets.length === 0, 'cannot buy a $500 puppy with $499: money unchanged');
G.money = 0; ok(!B.buy('cookie') && G.money === 0 && !e.items.cookie === false, 'with $0 you cannot buy anything and stay at $0');
B.openShop('petstore'); G.money = 100; B.buy('parrot'); ok(/Not enough money/.test(G.$('buyshop').children.find(ch => /bsNote/.test(ch.className)).textContent), 'the shop says "Not enough money"');
B.closeShop();
const quiet = G.money; tick(40); runDays(G, 0); ok(G.money === quiet, 'money does not change by itself while holding things');
G.money = 500; ok(B.buy('puppy') && G.money === 0, 'a puppy for exactly $500 leaves $0, not less');
ok(/Bought a puppy! -\$500/.test(lastToast()) || /Bought a puppy/.test(window.document.body.children.map(x => x.textContent).join('|')), 'toast says it bought a puppy');
ok(e.pets.length === 1 && e.pets[0].k === 'puppy' && e.pet === 0, 'the puppy is yours and follows you');
G.money = 5000; for (const [id, p] of [['fish', 200], ['bunny', 300], ['kitten', 450], ['parrot', 800]]) { m0 = G.money; ok(B.buy(id) && G.money === m0 - p, `${id} costs $${p}`); }
ok(e.pets.length === 5 && e.pet === 4, 'five pets, the newest follows');
ok(B.setPet(0) && e.pet === 0, 'pick which pet follows');

// ---------- the pet follows you in 3D walk mode ----------
V.walkAt(G.idx(c - 5, y0 - 1)); walk.x = c - 5.5; walk.z = y0 - .5; tick(2);
for (const k of [0, 1, 2, 3, 4]) { B.setPet(k); pp(); }
function pp() { tick(3); V.mesh.begin(); const n = dyn(); ok(n > 0 && noNaN(), `pet ${e.pets[e.pet].k} draws (${n} triangles)`); }
B.setPet(0); tick(5);
ok(!!B.pet(), 'the pet exists in walk mode');
walk.x += 4; tick(120);
const d1 = Math.hypot(B.pet().x - walk.x, B.pet().z - walk.z);
ok(d1 < 1, `the puppy caught up with you (${d1.toFixed(2)} tiles away)`);
walk.x -= 20; tick(10); ok(Math.hypot(B.pet().x - walk.x, B.pet().z - walk.z) < 1, 'and keeps up when you go far (it hurries over)');
{ const w = walk, pt = B.pet(), ahead = (pt.x - w.x) * -Math.sin(w.yaw) + (pt.z - w.z) * -Math.cos(w.yaw); ok(ahead > 0.1 && Math.hypot(pt.x - w.x, pt.z - w.z) < 1, `the pet is in front of you where the camera can see it (${ahead.toFixed(2)} ahead)`); }
B.setPet(-1); tick(2); const nNo = dyn(); B.setPet(0); tick(5); ok(dyn() > nNo, 'no pet is drawn when none is picked');

// ---------- cars: parked near home, saved, drivable ----------
G.money = 30000; m0 = G.money;
ok(B.buy('sports', { color: 'blue', near: G.idx(c + 9, y0) }), 'bought a sports car');
ok(G.money === m0 - 9000, `a sports car costs $9,000 (money ${m0} -> ${G.money})`);
const car = e.cars[0];
ok(car && car.col === 'blue' && G.map[car.t].b === 'road', `the blue car is parked on a road (tile ${car && car.t})`);
const [hx, hz] = [(c + 9), y0], [cx, cz] = B.carXZ(car);
ok(Math.hypot(cx - hx, cz - hz) < 6, `... near your home (${Math.hypot(cx - hx, cz - hz).toFixed(1)} tiles away)`);
G.money = 100; ok(!B.buy('mini') && e.cars.length === 1 && G.money === 100, 'cannot buy a car without money');
G.money = 50000; ok(B.buy('limo', { color: 'black', near: G.idx(c + 9, y0) }) && e.cars.length === 2 && e.cars[1].t !== car.t, 'a second car gets its own parking spot');

// ---------- everything is saved with the city ----------
G.save(); G.loadData(G.loadSave()); flush();
const e2 = B.inv();
ok(e2.pets.length === 5 && e2.pet === 0 && e2.pets[0].k === 'puppy', 'pets survive save/load, and which one follows');
ok(e2.cars.length === 2 && e2.cars[0].col === 'blue' && e2.cars[0].t === car.t, 'cars survive save/load, still parked');
ok(e2.items.cookie === 1 && e2.items.hat === 1 && e2.worn.hat === 1, 'things and what you wear survive save/load');
ok(dyn() > 0 && noNaN(), 'parked cars draw in 3D');

// ---------- driving ----------
V.walkAt(G.idx(...[Math.floor(cx), Math.floor(cz)])); walk.x = cx + .1; walk.z = cz - .3; tick(2);
ok(!!B.carNear(), 'standing next to your car');
const btn = G.$('v3drive'); ok(btn && !btn.hidden, 'the 🚗 Drive button shows up');
ok(press('e') && !!B.driving(), 'E gets you in the car');
const fromX = walk.x, fromZ = walk.z, m1 = G.money;
G.keys.add('w'); for (let k = 0; k < 40; k++) { G.time += .05; G.keyPan(.05); G.emit('frame', .05); }
ok(Math.hypot(walk.x - fromX, walk.z - fromZ) > .5, `W drives it (moved ${Math.hypot(walk.x - fromX, walk.z - fromZ).toFixed(1)} tiles)`);
ok(G.map[Math.floor(walk.z) * G.N + Math.floor(walk.x)].b === 'road', 'and it stays on the road');
G.keys.delete('w'); G.keys.add('d'); G.keys.add('w'); const yaw0 = walk.yaw; for (let k = 0; k < 20; k++) { G.time += .05; G.keyPan(.05); }
ok(walk.yaw !== yaw0, 'D steers'); G.keys.delete('d'); G.keys.delete('w');
G.keys.add('s'); for (let k = 0; k < 60; k++) { G.time += .05; G.keyPan(.05); } G.keys.delete('s');
ok(G.map[Math.floor(walk.z) * G.N + Math.floor(walk.x)].b === 'road', 'reversing stays on the road too');
ok(dyn() > 0 && noNaN(), 'the car you drive draws');
ok(press('e') && !B.driving(), 'E gets you out');
ok(G.map[car.t].b === 'road', 'the car is parked on a road again: tile ' + car.t);
ok(G.money === m1, 'driving costs nothing');
// stop walking while driving (G / Esc / V): the car stays where you drove it, it does not jump back
ok(press('e') && !!B.driving(), 'back in the car');
G.keys.add('w'); for (let k = 0; k < 20; k++) { G.time += .05; G.keyPan(.05); } G.keys.delete('w');
const myCar = B.inv().cars[0], endX = walk.x, endZ = walk.z, tBefore = myCar.t; // (car above is from before the save/load)
V.walkStop(); G.keyPan(.05);
ok(!B.driving() && myCar.t === Math.floor(endZ) * G.N + Math.floor(endX) && Math.abs(myCar.t % G.N + myCar.fx - endX) < 1e-6, `car parked where you stopped walking (tile ${tBefore} -> ${myCar.t})`);
V.walkAt(myCar.t); tick(2);

// ---------- the shop pop-up inside the shops ----------
const bPet = G.idx(c - 3, y0), bCar = G.idx(c + 3, y0);
G.money = 2000;
function enter(i) { if (I.inside()) I.leave(true); tick(12); V.walkAt(G.idx(i % G.N, ((i / G.N) | 0) - 1)); walk.z = ((i / G.N) | 0) - .2; walk.x = i % G.N + .5; I.enter(i); tick(2); return I.inside(); }
let rm = enter(bPet);
ok(rm && rm.type === 'petstore', 'inside the Pet Store');
let things = F.things(rm).map(t => t.id); ok(things.includes('buy'), 'the Pet Store has a counter to buy at: ' + things.join(', '));
const buyThing = F.things(rm).find(t => t.id === 'buy');
buyThing.act(rm.fun);
ok(B.shopOpen() === 'petstore' && !G.$('buyshop').hidden, 'the pet shop pop-up opens');
const rows = G.$('buyshop').children.find(ch => /bsList/.test(ch.className)).children;
ok(rows.length === 5, 'five pets for sale, ' + rows.length + ' rows');
m0 = G.money; B.buy('bunny'); ok(G.money === m0 - 300, 'buying from the pop-up takes the money once');
I.leave(true); ok(!B.shopOpen() && G.$('buyshop').hidden, 'walking out closes the shop');
rm = enter(bCar); ok(rm && rm.type === 'carshop' && F.things(rm).some(t => t.id === 'buy'), 'the Car Shop has a counter too');
F.things(rm).find(t => t.id === 'buy').act(rm.fun); ok(B.shopOpen() === 'carshop', 'the car shop pop-up opens');
I.leave(true);
// a corner shop (commercial)
const bC = G.idx(c + 7, y0); put(G, 'C', c + 7, y0); G.map[bC].lvl = 1; G.recompute();
rm = enter(bC);
ok(rm && rm.kind === 'shop' && F.things(rm).some(t => t.id === 'counter'), 'the corner shop room');
F.things(rm).find(t => t.id === 'counter').act(rm.fun); ok(B.shopOpen() === 'shop', 'the corner shop opens its pop-up at the counter');
I.leave(true);

// ---------- 🎒 My stuff ----------
B.toggleStuff(); ok(!G.$('mystuff').hidden, 'the My stuff panel opens'); B.toggleStuff();
ok(B.wear('hat') && e2.worn.hat === 0 && B.wear('hat') && B.inv().worn.hat === 1, 'take off and put on the hat');
// what you wear shows while walking: the hat brim at the top of your view, sunglasses tint it
G.money += 200; if (!B.inv().items.sunglasses) B.buy('sunglasses'); B.inv().worn.sunglasses = 1; B.inv().worn.hat = 1;
if (!walk.on) V.walkAt(myCar.t); tick(1);
let fx = G.$('wearFx'); ok(fx && !fx.hidden && !fx.brimEl.hidden && !fx.shadesEl.hidden, 'hat and sunglasses show while walking');
B.wear('hat'); tick(1); ok(fx.brimEl.hidden && !fx.shadesEl.hidden, 'taking the hat off hides the brim');
V.walkStop(); tick(1); ok(fx.hidden, 'nothing over the view from the sky');
B.wear('hat');
const cookies = B.inv().items.cookie; ok(B.eat('cookie') && B.inv().items.cookie === cookies - 1, 'eat a cookie');
ok(!B.eat('cookie'), 'cannot eat what you do not have');

ok(errors.length === 0, 'no errors: ' + errors.slice(0, 3).join(' | '));
console.log(fails ? `\n${fails} FAILED` : '\nAll buy tests passed');
process.exit(fails ? 1 : 0);
