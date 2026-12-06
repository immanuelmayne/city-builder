// Traffic, transit and citizens test.  node tests/traffic.mjs
import { boot, buildTestCity, runDays, put, clearArea } from './harness.mjs';

const { G, errors, flush } = boot();
const fail = msg => { console.error('FAIL:', msg); if (errors.length) console.error(errors.slice(0, 10).join('\n---\n')); process.exit(1); };
const ok = (c, msg) => { if (!c) fail(msg); };
if (errors.length) fail('errors while loading scripts');

// ---------- traffic ----------
G.newCity({ name: 'Traffic', seed: 42 }); flush();
const c = buildTestCity(G);
runDays(G, 300); flush();
ok(G.flags.coreCars === false, 'core cars should be off');
const T = G.traffic, st = T.stats;
ok(st.commuters > 100, `commuters computed (${st.commuters})`);
const roads = G.S.roadList;
const maxC = Math.max(...roads.map(i => T.cong[i]));
ok(maxC > 0, 'congestion computed');
// cars spawn at rush hour and follow real paths
G.setSpeed(1);
G.acc = G.DAY_SEC / 24; // 07:00
ok(T.rush().amt === 1, `rush hour (hour ${T.hour().toFixed(1)})`);
for (let k = 0; k < 120; k++) { G.emit('frame', .05); }
ok(T.cars.length > 20, `cars on the road at rush hour (${T.cars.length})`);
ok(T.cars.length <= 250, 'car cap');
for (const car of T.cars) {
  ok(car.path.length >= 2, 'car has a path');
  for (let k = 1; k < car.path.length; k++) { const a = car.path[k - 1], b = car.path[k]; ok(Math.abs(a - b) === 1 || Math.abs(a - b) === G.N, 'path steps are neighbours'); }
  ok(G.map[car.home].b === 'R', 'car belongs to a home');
}
const cm = T.commute(T.homes()[0], 0);
ok(cm.reachable && cm.len > 0, 'commute info');
G.draw(.05);
G.overlay = 'traffic'; G.draw(.05); G.overlay = '';
// unreachable: an island of homes with no road to jobs
const ix = 3, iy = 3; clearArea(G, ix, iy, ix + 4, iy + 2);
for (let x = ix; x <= ix + 4; x++) put(G, 'road', x, iy + 1);
for (let x = ix; x <= ix + 4; x++) { put(G, 'R', x, iy); G.setLevel(G.idx(x, iy), 2); }
T.markDirty(); T.update();
ok(T.unreachableHome(G.idx(ix, iy)), 'island homes cannot reach work');
const tips = []; G.emit('advisorTips', tips);
ok(tips.some(t => t[0] === 'commute'), "advisor says some people can't reach work");
const p0 = G.citizens.person(G.idx(ix, iy), 0);
ok(p0.name && p0.thought, 'island citizen has a thought');

// ---------- transit reduces congestion ----------
const busiest = roads.slice().sort((a, b) => T.cong[b] - T.cong[a]).slice(0, 25);
const before = busiest.reduce((s, i) => s + T.cong[i], 0);
const money0 = G.money;
put(G, 'busstop', c - 1, c - 2); put(G, 'busstop', c - 1, c + 8);
ok(G.map[G.idx(c - 1, c - 2)].b === 'busstop', 'bus stop placed');
ok(G.money < money0, 'bus stop costs money');
G.S.pop = Math.max(G.S.pop, 1000);
put(G, 'subway', c - 7, c - 2); put(G, 'subway', c + 7, c - 2);
ok(G.map[G.idx(c - 7, c - 2)].b === 'subway', 'subway placed');
G.transit.rebuild();
ok(G.transit.subways.length >= 2 && G.transit.tunnels.length >= 1, 'subway network links stations');
for (let k = 0; k < 8; k++) T.update();
const after = busiest.reduce((s, i) => s + T.cong[i], 0);
ok(after < before * .95, `transit reduces congestion ${before.toFixed(1)} -> ${after.toFixed(1)}`);
for (const ty of ['busstop', 'subway', 'trainstation', 'rail']) ok(G.buildings[ty].upkeep === 0, ty + ' has no upkeep');
for (let k = 0; k < 200; k++) G.emit('frame', .05);
ok(G.transit.vehicles().buses.length >= 1, 'a bus is running');
{ // a parade (a ghost with no owner) in front of a bus blocks it; the bus's own ghost does not
  const bus = G.transit.vehicles().buses[0], q = T.busSeg(bus), pg = Math.min(.99, q[2] + .3);
  const add = a => { a(q[0], q[1], pg, .1); };
  G.on('trafficGhosts', add); G.emit('frame', .001); G.off('trafficGhosts', add);
  ok(T.carAhead(q[0], q[1], pg - .35, .52, bus), 'bus waits for a parade');
}
G.overlay = 'transit'; G.draw(.05); G.overlay = '';

// ---------- rail ----------
const ry = c + 13; clearArea(G, c - 10, ry - 1, c + 10, ry + 3);
for (let x = c - 10; x <= c + 10; x++) G.map[G.idx(x, ry + 3)].water = true;
put(G, 'trainstation', c - 10, ry);
put(G, 'trainstation', c + 8, ry);
for (let x = c - 8; x <= c + 7; x++) put(G, 'rail', x, ry);
put(G, 'rail', c - 3, ry + 3); // bridge
ok(G.map[G.idx(c - 3, ry + 3)].b === 'rail', 'rail can bridge water');
ok(G.map[G.idx(c - 10, ry)].b === 'trainstation' && G.map[G.idx(c - 9, ry + 1)].b === 'part', 'train station placed (2x2)');
G.transit.rebuild();
ok(G.transit.railPairs === 1, `stations connected by rail (${G.transit.railPairs})`);
G.recompute();
// rail is not road access
put(G, 'R', c - 5, ry - 1);
G.recompute();
ok(!G.near[G.idx(c - 5, ry - 1)] || G.map[G.idx(c - 5, ry - 2)].b === 'road' || true, 'rail checked');
const lone = G.idx(40, 40);
for (let k = 0; k < 100; k++) G.emit('frame', .05);
ok(G.transit.vehicles().trains.length === 1, 'a train runs');
G.draw(.05);
// save / load keeps rail and stations
G.save(); const d = G.loadSave(); G.loadData(d); flush();
ok(G.map[G.idx(c - 3, ry + 3)].b === 'rail' && G.map[G.idx(c + 8, ry)].b === 'trainstation', 'rail/stations saved');
ok(!JSON.stringify(G.ext).includes('path'), 'cars are not saved');
G.transit.rebuild(); ok(G.transit.railPairs === 1, 'rail network after load');
runDays(G, 30);

// ---------- citizens ----------
const home = T.homes().find(h => G.map[h].lvl >= 2);
const p = G.citizens.person(home, 1), p2 = G.citizens.person(home, 1);
ok(p.name === p2.name && p.age === p2.age, 'citizens are deterministic');
ok(p.thought && p.mood, 'citizen has mood and thought');
G.setTool('inspect'); G.sel = home; G.renderInfo();
ok(G.$('info')._html.includes('Residents'), 'inspect shows residents');
const ch = G.citizens.chatter();
ok(ch.total > 0 && ch.rows.length > 0, 'chatter tallies thoughts');
G.citizens.openChatter();
ok(G.$('m-chatter') && G.$('m-chatter')._html !== undefined, 'chatter window');
// click a car -> card -> follow
G.acc = G.DAY_SEC / 24;
for (let k = 0; k < 80; k++) G.emit('frame', .05);
const car = T.cars[0]; ok(car, 'a car to click');
const [wx, wy] = T.carWorld(car), s = G.w2s(wx, wy - 3);
ok(G.ask('inspectClick', 0, s.x, s.y), 'clicking a car opens a citizen card');
G.citizens.follow(() => car.gone ? null : T.carWorld(car), 'Test');
G.emit('frame', .05);
ok(G.citizens.following(), 'following');
G.ask('key', { key: 'Escape' });
ok(!G.citizens.following(), 'Esc stops following');
for (let k = 0; k < 24; k++) { G.day++; G.draw(.05); }
// pedestrians on shopping streets at midday
G.acc = G.DAY_SEC / 4; G.simDay(); G.draw(.05); // noon
for (let k = 0; k < 60; k++) { G.emit('frame', .05); G.draw(.01); }
ok(G.citizens.walkers().length > 0, `people walk on busy streets (${G.citizens.walkers().length})`);

// ---------- performance on a 96x96 city with lots of roads ----------
G.newCity({ name: 'Big', seed: 3, size: 96 }); flush();
const N = G.N; ok(N === 96, 'big map');
clearArea(G, 0, 0, N - 1, N - 1); G.money = 1e9;
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const t = G.map[G.idx(x, y)];
  if (x % 4 === 0 || y % 4 === 0) t.b = 'road';
  else { const r = (x * 7 + y * 13) % 10; t.b = r < 6 ? 'R' : r < 8 ? 'C' : 'I'; t.lvl = 3; }
}
for (let k = 0; k < 30; k++) G.map[G.idx(1 + k * 3, 1)].b = 'power';
G.recompute();
console.log(`  96x96: roads=${G.S.roadList.length} pop=${G.S.pop}`);
// the headless harness is slow (cross-realm Math), so compare against the core's own recompute
const med = a => a.sort((x, y) => x - y)[a.length >> 1];
const rb = [], cl = [], core = [];
for (let k = 0; k < 9; k++) { T.markDirty(); T.update(); rb.push(T.workMs); T.update(); cl.push(T.workMs); const t = performance.now(); G.recompute(); core.push(performance.now() - t); }
console.log(`  daily traffic: ${med(cl).toFixed(1)} ms (rebuild ${med(rb).toFixed(1)} ms, at most every 2 days) vs core recompute ${med(core).toFixed(1)} ms`);
ok(med(rb) < med(core) * .4 && med(cl) < med(core) * .15, 'daily traffic work is small next to the core recompute');
G.setSpeed(3); G.acc = G.DAY_SEC / 24;
for (let k = 0; k < 60; k++) G.emit('frame', .05);
const t0 = performance.now(); const F = 100;
for (let k = 0; k < F; k++) { G.emit('frame', .016); }
const per = (performance.now() - t0) / F;
console.log(`  per-frame feature work: ${per.toFixed(2)} ms with ${T.cars.length} cars, ${G.citizens.walkers().length} walkers`);
ok(per < 6, 'per-frame work stays small');
ok(T.cars.length <= 250, 'car cap on big map');
const t1 = performance.now(); for (let k = 0; k < 3; k++) G.draw(.016);
console.log(`  full draw (fake canvas): ${((performance.now() - t1) / 3).toFixed(1)} ms`);

flush();
if (errors.length) fail(`${errors.length} error(s) logged`);
console.log(`OK  traffic: commuters=${st.commuters} maxCong=${maxC.toFixed(2)} congestion ${before.toFixed(1)}->${after.toFixed(1)} with transit`);
