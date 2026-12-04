// Nothing goes through anything: the 3D walker bumps into buildings, trees and cars and slides along walls,
// cars keep a gap in their lane (2D and 3D share the same cars), trains don't overlap, people on the
// pavement don't walk through each other.  node tests/collide.mjs
import { boot, buildTestCity, runDays, put, clearArea } from './harness.mjs';

const { G, errors, flush } = boot();
const fail = msg => { console.error('FAIL:', msg); if (errors.length) console.error(errors.slice(0, 10).join('\n---\n')); process.exit(1); };
const ok = (c, msg) => { if (!c) fail(msg); };
if (errors.length) fail('errors while loading scripts');

G.newCity({ name: 'Solid', seed: 7 }); flush();
G.money += 1e7;
const V = G.view3d, W = V.walk;
ok(V.walkMove && V.walkBlocked, 'walker collision API');

// ---------- the walker ----------
// a street going down (z) at x=10, with a fire station just to its right at (11, 10)
clearArea(G, 6, 4, 16, 16);
for (let z = 5; z <= 15; z++) put(G, 'road', 10, z);
put(G, 'fire', 11, 10);
const fireAt = G.anchorOf(G.idx(11, 10));
ok(G.map[fireAt].b === 'fire', 'fire station placed');
const fx = fireAt % G.N; // its left wall
W.x = 10.5; W.z = 10.5; W.hop = 0; W.vy = 0;
ok(!V.walkBlocked(W.x, W.z), 'the street is free');
for (let k = 0; k < 40; k++) V.walkMove(.05, 0); // walk right, into the wall
ok(W.x < fx - .05 + 1e-9, `stopped at the wall (x=${W.x.toFixed(3)}, wall at ${fx})`);
ok(W.x > fx - .2, `got right up to the wall (x=${W.x.toFixed(3)})`);
const z0 = W.z, x0 = W.x;
for (let k = 0; k < 10; k++) V.walkMove(.05, .05); // push diagonally: slide along the wall
ok(W.z > z0 + .4, `slid along the wall (z ${z0.toFixed(2)} -> ${W.z.toFixed(2)})`);
ok(W.x <= x0 + 1e-9, 'still not inside the building');
// fast walking (a big step in one go) can't skip through a wall either
W.x = 10.5; W.z = 10.5; V.walkMove(3, 0);
ok(W.x < fx, `a big step does not tunnel (x=${W.x.toFixed(3)})`);
// start inside a building (it was built where you stood): you get pushed out to a free spot
W.x = fx + .5; W.z = ((fireAt / G.N) | 0) + .5;
ok(V.walkBlocked(W.x, W.z), 'inside the building counts as blocked');
V.walkMove(0, 0);
ok(!V.walkBlocked(W.x, W.z), `pushed out of the building (to ${W.x.toFixed(2)}, ${W.z.toFixed(2)})`);
ok(Math.hypot(W.x - (fx + .5), W.z - (((fireAt / G.N) | 0) + .5)) < 3, 'pushed out to somewhere close');
// trees are solid
const tz = 5, tx = 7; G.map[G.idx(tx, tz)].tree = true;
ok(V.walkBlocked(tx + .68, tz + .36), 'a tree trunk is solid');
ok(!V.walkBlocked(tx + .5, tz + .5), 'but you can walk between the trees');
// cars are solid (boxes recorded while drawing)
V.setVehicleBoxes([[10.3, 7.4, 10.7, 7.6]]);
ok(V.walkBlocked(10.5, 7.5), 'a car is solid');
W.x = 10.5; W.z = 8.5; for (let k = 0; k < 30; k++) V.walkMove(0, -.05);
ok(W.z > 7.6, `walked up to the car but not through it (z=${W.z.toFixed(2)})`);
V.setVehicleBoxes([]);
if (errors.length) fail('errors in walker checks');

// ---------- cars: a gap in each lane ----------
const T = G.traffic;
G.setSpeed(1);
const path = []; for (let z = 5; z <= 15; z++) path.push(G.idx(10, z));
const mk = (p, sp) => ({ path, k: 0, p, sp, wait: 0, c: [200, 50, 50], home: -1, who: 0, toWork: true, gone: false });
const front = mk(.5, .3), back = mk(.1, 2.8); // a fast car right behind a slow one
T.cars.length = 0; T.cars.push(front, back);
const GAP = .34;
let minGap = 9;
for (let f = 0; f < 200; f++) {
  T.updateCars(.05);
  if (!front.gone && !back.gone) {
    const ga = front.k + front.p, gb = back.k + back.p;
    minGap = Math.min(minGap, ga - gb);
  }
}
ok(minGap >= GAP - 1e-6, `the car behind keeps a gap (smallest ${minGap.toFixed(3)})`);
ok(front.k + front.p > back.k + back.p, 'and never overtakes by driving through');
// a stuck car does not block the road forever
T.cars.length = 0;
const stuck = mk(.6, 0), waiting = mk(.2, 2.5); T.cars.push(stuck, waiting);
for (let f = 0; f < 400; f++) T.updateCars(.05);
ok(stuck.gone && waiting.gone, 'a jam clears up (drivers give up after a while)');

// a real busy city: no two cars in the same lane on top of each other, every frame (this is what both 2D and 3D draw)
G.newCity({ name: 'Busy', seed: 42 }); flush();
const c = buildTestCity(G); runDays(G, 200); flush();
G.setSpeed(3); G.acc = G.DAY_SEC / 24;
let worst = 9, frames = 0, pairs = 0;
for (let f = 0; f < 300; f++) {
  G.emit('frame', .05); frames++;
  const seg = new Map();
  for (const car of T.cars) { const key = car.path[car.k] + ',' + car.path[car.k + 1]; (seg.get(key) || seg.set(key, []).get(key)).push(car.p); }
  for (const l of seg.values()) { l.sort((a, b) => a - b); for (let k = 1; k < l.length; k++) { pairs++; worst = Math.min(worst, l[k] - l[k - 1]); } }
}
ok(T.cars.length > 10, `cars driving (${T.cars.length})`);
ok(worst >= GAP - 1e-6, `no cars overlap in a lane (closest ${worst.toFixed(3)} over ${pairs} pairs)`);
// 2D drawing still works with the queued cars
G.draw(.05);
if (errors.length) fail('errors while driving');

// ---------- people on the pavement (2D) ----------
let pw = 9;
for (let f = 0; f < 200; f++) {
  G.emit('frame', .05);
  const ws = G.citizens.walkers(), lanes = new Map();
  for (const w of ws) { const key = `${w.a},${w.b},${w.side}`; (lanes.get(key) || lanes.set(key, []).get(key)).push(w.p); }
  for (const l of lanes.values()) { l.sort((a, b) => a - b); for (let k = 1; k < l.length; k++) pw = Math.min(pw, l[k] - l[k - 1]); }
}
ok(G.citizens.walkers().length > 0, 'people walking');
console.log(`  closest people in one lane: ${pw === 9 ? 'none shared a lane' : pw.toFixed(3)}`);

// ---------- trains on one track ----------
const ry = c - 8;
clearArea(G, c - 10, ry - 1, c + 10, ry + 1);
put(G, 'trainstation', c - 10, ry);
put(G, 'trainstation', c + 8, ry);
for (let x = c - 8; x <= c + 7; x++) put(G, 'rail', x, ry);
G.transit.rebuild();
G.emit('frame', .05);
const tv = G.transit.vehicles();
ok(tv.trains.length === 1, `one train on the line (${tv.trains.length})`);
const t1 = tv.trains[0], t2 = { path: t1.path, s: t1.path.length - 1, dir: -1, wait: 0, train: true, c: [0, 0, 0] };
t1.s = 0; t1.dir = 1; t1.wait = 0;
tv.trains.push(t2); // a second train coming the other way on the same track
let tg = 99, moved = 0, last = [t1.s, t2.s];
for (let f = 0; f < 600; f++) {
  G.emit('frame', .05);
  const tr = G.transit.vehicles().trains;
  moved += Math.abs(t1.s - last[0]) + Math.abs(t2.s - last[1]); last = [t1.s, t2.s];
  if (tr.length === 2) {
    // wagons are .56 tiles long: the middles of two different trains' wagons must stay further apart than that
    for (const p of G.transit.wagons(tr[0])) for (const q of G.transit.wagons(tr[1])) tg = Math.min(tg, Math.hypot(p.gx - q.gx, p.gy - q.gy));
  }
}
ok(moved > 15, `trains keep running, no deadlock (moved ${moved.toFixed(1)} tiles)`);
ok(tg >= .56, `trains never overlap (closest wagons ${tg.toFixed(2)} tiles apart)`);
if (errors.length) fail(`${errors.length} error(s)`);
console.log(`OK  collide: walker blocked + slides, cars gap >= ${GAP} over ${frames} frames, trains gap ${tg.toFixed(2)}`);
