// 🚝 Sky Train: elevated track over buildings (the buildings stay), sky stations, trains running between them
// without overlapping, 2D + 3D drawing, pillars solid for the walker, bulldozing, save/load, map growth, money.
//   node tests/skytrain.mjs
import { boot, buildTestCity, runDays, put, clearArea } from './harness.mjs';

const { G, errors, flush } = boot();
const fail = msg => { console.error('FAIL:', msg); if (errors.length) console.error(errors.slice(0, 10).join('\n---\n')); process.exit(1); };
const ok = (c, msg) => { if (!c) fail(msg); };
if (errors.length) fail('errors while loading scripts');
ok(G.TOOL.skytrack && G.TOOL.skystation && G.TOOL.skytrack.cat === 'transit', 'sky tools registered in Transit');

G.newCity({ name: 'Sky', seed: 42 }); flush();
const c = buildTestCity(G); runDays(G, 60); flush();
const S = G.skytrain;

// ---------- money: can't build without the money, never below $0 ----------
const y = c - 6; // a row of homes
G.money = 39;
ok(!G.canPlace(G.idx(c - 9, y), 'skytrack').ok, 'not enough money for one tile of sky track');
ok(!put(G, 'skytrack', c - 9, y) && G.money === 39 && !G.sky[G.idx(c - 9, y)], 'nothing built and no money taken');
G.money = 100000;

// ---------- track over buildings keeps the buildings ----------
for (let x = c - 9; x <= c + 9; x++) G.setLevel(G.idx(x, y), 2);
const before = [];
for (let x = c - 9; x <= c + 9; x++) before.push(JSON.stringify([G.map[G.idx(x, y)].b, G.map[G.idx(x, y)].lvl]));
const m0 = G.money;
for (let x = c - 9; x <= c + 9; x++) ok(put(G, 'skytrack', x, y), `sky track at ${x}`);
ok(m0 - G.money === 19 * 40, `sky track costs $40 a tile (paid ${m0 - G.money})`);
for (let x = c - 9; x <= c + 9; x++) {
  const i = G.idx(x, y);
  ok(G.sky[i] === 1, 'sky layer set');
  ok(JSON.stringify([G.map[i].b, G.map[i].lvl]) === before[x - (c - 9)], `the house under the track at ${x} is still there`);
}
ok(!put(G, 'skytrack', c, y), 'no double track');
// a second line over the main road (x = c) going down: pillars can stand on the road
for (let k = c - 5; k <= c + 5; k++) if (k !== y) put(G, 'skytrack', c, k);

// ---------- stations ----------
ok(!G.canPlace(G.idx(c + 3, c + 9), 'skystation').ok, 'a sky station needs sky track');
const s1 = G.idx(c - 9, y), s2 = G.idx(c + 9, y);
const m1 = G.money;
ok(put(G, 'skystation', c - 9, y) && put(G, 'skystation', c + 9, y), 'two sky stations built');
ok(m1 - G.money === 3000, 'stations cost $1500 each');
ok(G.sky[s1] === 2 && G.sky[s2] === 2, 'stations in the sky layer');
S.rebuild();
ok(S.routes === 1 && S.connected.has(s1) && S.connected.has(s2), 'the two stations are connected');
// pillars: never on a grown building, some on the road
ok(S.pillars.size > 0, 'there are pillars');
for (const p of S.pillars) { const t = G.map[p]; ok(!(G.isZone(t.b) && t.lvl > 0), 'no pillar on a house'); }
ok([...S.pillars].some(p => G.map[p].b === 'road'), 'pillars stand on the road');

// ---------- trains run ----------
G.setSpeed(1);
let t1 = S.trains()[0], far = 0;
for (let f = 0; f < 400; f++) { G.emit('frame', .05); far = Math.max(far, S.trains()[0].s); }
ok(S.trains().length === 1, 'one sky train');
ok(far >= S.trains()[0].path.length - 1 - 1e-6, `the train reached the far station (s=${far.toFixed(2)})`);
G.recompute();
ok(S.riders > 0, `people ride the sky train (${S.riders})`);
ok(G.traffic && G.traffic.relief, 'traffic relief map present');

// a third station in the middle: two trains share the middle station, and never overlap
ok(put(G, 'skystation', c - 1, y), 'middle station');
S.rebuild();
ok(S.trains().length === 2, `two trains (${S.trains().length})`);
// push both trains towards the shared station
let tg = 99, moved = 0;
const tr = S.trains(); tr[0].s = 0; tr[0].dir = 1; tr[0].wait = 0; tr[1].s = tr[1].path.length - 1; tr[1].dir = -1; tr[1].wait = 0;
let last = tr.map(t => t.s);
for (let f = 0; f < 800; f++) {
  G.emit('frame', .05);
  const T = S.trains(); moved += Math.abs(T[0].s - last[0]) + Math.abs(T[1].s - last[1]); last = T.map(t => t.s);
  for (const p of S.cars(T[0])) for (const q of S.cars(T[1])) tg = Math.min(tg, Math.hypot(p.gx - q.gx, p.gy - q.gy));
}
ok(moved > 15, `sky trains keep running (moved ${moved.toFixed(1)} tiles)`);
ok(tg >= .56, `sky trains never overlap (closest cars ${tg.toFixed(2)} apart)`);

// ---------- drawing ----------
G.centerOn(G.idx(c, y)); G.cam.z = 1;
G.draw(.05); G.overlay = 'transit'; G.draw(.05); G.overlay = '';
G.sel = s1; G.renderInfo(); G.sel = -1;
if (errors.length) fail('errors while drawing in 2D');
const V = G.view3d;
const nWith = V.buildMesh();
const saved = G.sky.slice(); G.sky.fill(0); S.rebuild(); const nWithout = V.buildMesh(); G.sky.set(saved); S.rebuild();
ok(nWith > nWithout + 500, `3D guideway adds shapes (${nWith} vs ${nWithout})`);
G.emit('mesh3d', V.parts, 'dynamic');
const buf = V.lastBuffer(); for (let k = 0; k < buf.length; k++) if (!Number.isFinite(buf[k])) fail('NaN in 3D mesh');
// the walker bumps into pillars but walks under the track
const pr = [...S.pillars].find(p => G.map[p].b === 'road'), px = pr % G.N + .5, pz = ((pr / G.N) | 0) + .5;
ok(V.walkBlocked(px, pz), 'a pillar is solid');
ok(!V.walkBlocked(px + .3, pz), 'but you can walk past it on the road');
const under = [...Array(11)].map((_, k) => G.idx(c, c - 5 + k)).find(i => G.sky[i] && !S.pillars.has(i) && G.map[i].b === 'road');
ok(under >= 0 && !V.walkBlocked(under % G.N + .5, ((under / G.N) | 0) + .5), 'you walk right under the track');
if (errors.length) fail('errors in 3D');

// ---------- bulldozing: the sky things first ----------
G.money = 100000;
const hb = G.map[s1].b;
G.tool = 'bulldoze';
ok(G.applyTool(s1, false) && G.sky[s1] === 1 && G.map[s1].b === hb, 'bulldozer takes the station away, keeps the track and house');
ok(G.applyTool(s1, false) && G.sky[s1] === 0 && G.map[s1].b === hb, 'then the track, the house stays');
ok(G.applyTool(s1, false) && G.map[s1].b !== hb, 'then the house');
put(G, 'skytrack', c - 9, y); put(G, 'skystation', c - 9, y);

// ---------- save / load ----------
const skyBefore = Array.from(G.sky).join('');
const d = JSON.parse(JSON.stringify(G.serialize()));
G.newCity({ name: 'Other', seed: 3 }); flush();
ok(G.sky.every(v => !v), 'a new city has no sky track');
G.loadData(d); flush();
ok(Array.from(G.sky).join('') === skyBefore, 'save/load keeps sky track and stations');
S.rebuild();
ok(S.routes === 2, `trains run again after loading (${S.routes} routes)`);

// ---------- the map grows: sky track moves with it ----------
const N0 = G.N, old = [];
for (let i = 0; i < G.sky.length; i++) if (G.sky[i]) old.push([i % N0, (i / N0) | 0, G.sky[i]]);
G.owned.fill(1); G.land.refresh();
ok(G.land.expand(), 'map expanded'); flush();
const g = (G.N - N0) / 2;
ok(g > 0, 'map grew');
for (const [x, yy, v] of old) ok(G.sky[G.idx(x + g, yy + g)] === v, `sky tile moved with the map (${x},${yy})`);
ok(G.sky.reduce((a, v) => a + (v ? 1 : 0), 0) === old.length, 'no extra sky tiles');
S.rebuild(); ok(S.routes === 2, 'trains still connected after growing');
runDays(G, 10);

// ---------- money never drops by itself ----------
G.money = 0; runDays(G, 60);
ok(G.money >= 0, 'money never below $0');
if (errors.length) fail(`${errors.length} error(s)`);
console.log(`OK  skytrain: ${S.tiles.length} sky tiles, ${S.stations.length} stations, ${S.pillars.size} pillars, trains gap ${tg.toFixed(2)}, 3D +${nWith - nWithout} vertices`);
