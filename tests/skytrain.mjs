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
{ // stopping at a station keeps the 3 cars apart on the track (they used to squash into one)
  const t = S.trains()[0], end = t.path.length - 1; t.s = end - .01; t.dir = 1; t.wait = 0; t.turn = false;
  for (let f = 0; f < 5 && !(t.wait > 0); f++) G.emit('frame', .05);
  const q = S.cars(t), spread = Math.hypot(q[0].gx - q[2].gx, q[0].gy - q[2].gy);
  ok(t.wait > 0 && spread > 1, `cars stay apart at the stop (${spread.toFixed(2)})`);
  for (let f = 0; f < 60 && t.wait > 0; f++) G.emit('frame', .05);
  G.emit('frame', .05); const q2 = S.cars(t);
  ok(t.dir === -1 && Math.hypot(q2[0].gx - q2[2].gx, q2[0].gy - q2[2].gy) > 1, 'and it leaves the other way, last car first');
}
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

// ---------- the track goes up over tall buildings ----------
{
  const ti = G.idx(c - 5, y), tile = G.map[ti], EL = G.EL;
  const rel = i => S.deckAt(i) - G.map[i].h * EL;
  const base0 = rel(ti);
  ok(base0 >= 40 - 1e-6 && base0 < 60, `over a house the deck stays low (${base0})`);
  tile.b = 'C'; G.setLevel(ti, 3); G.emit('levelChanged', ti, 2, 3); S.rebuild();
  const hi = rel(ti);
  ok(G.map[ti].lvl === 3 && hi > 62 + 30, `the track is higher than the skyscraper (${hi})`);
  // ramps: the height never changes by more than 12 px between neighbouring track tiles, and it comes back down
  let maxStep = 0;
  for (const i of S.tiles) for (const j of [i + 1, i + G.N]) if (G.sky[j] && j % G.N !== 0) maxStep = Math.max(maxStep, Math.abs(S.deckAt(i) - S.deckAt(j) - (G.map[i].h - G.map[j].h) * EL));
  ok(maxStep <= 12 + 1e-6, `slope limited (${maxStep})`);
  const farI = G.idx(c - 5 - 8, y); ok(rel(farI) < hi - 30, 'the track comes back down away from the tower');
  ok(rel(G.idx(c - 4, y)) > base0 + 5 && rel(G.idx(c - 6, y)) > base0 + 5, 'the track ramps up before and after the tower');
  for (const i of S.tiles) { const t = G.map[i]; if (t.b === 'C' && t.lvl >= 3) ok(rel(i) > 60, 'deck clears every skyscraper'); }
  { // the shop tower grows with land value alone (no building event): the track goes up with it
    let lv = 0; const force = d => { d[ti] = lv; };
    G.on('landValue', force); G.recompute(); const lo = rel(ti);
    lv = 1; G.recompute(); const up = rel(ti);
    G.off('landValue', force); G.recompute();
    ok(up > lo + 20, `higher land value lifts the track (${lo} -> ${up})`);
  }
  // trains follow the sloped deck
  const T = S.trains().find(t => t.path.includes(ti)), p0 = T.path, k = p0.indexOf(ti);
  ok(k > 0 && k < p0.length - 1, 'the tower tile is on a train route');
  const A = S.cars({ path: p0, s: k, dir: 1 })[0], B = S.cars({ path: p0, s: k - 1, dir: 1 })[0], M = S.cars({ path: p0, s: k - .5, dir: 1 })[0];
  ok(Math.abs(A.h * EL - S.deckAt(ti)) < 1e-6, 'a train over the tower rides at the deck height');
  ok(Math.abs(A.h - B.h) > .5 && M.h > Math.min(A.h, B.h) && M.h < Math.max(A.h, B.h), `the train rides the slope smoothly (${B.h.toFixed(2)} -> ${M.h.toFixed(2)} -> ${A.h.toFixed(2)})`);
  G.draw(.05); V.buildMesh(); G.emit('mesh3d', V.parts, 'dynamic');
  const b3 = V.lastBuffer(); for (let q = 0; q < b3.length; q++) if (!Number.isFinite(b3[q])) fail('NaN in 3D mesh over the tower');
  // bulldoze the tower: the track drops again (the sky tile is lifted away first so the bulldozer reaches the building)
  G.money = 100000; G.tool = 'bulldoze';
  G.sky[ti] = 0; ok(G.applyTool(ti, false) && !G.map[ti].lvl, 'tower bulldozed'); G.sky[ti] = 1; S.changed();
  S.rebuild();
  ok(rel(ti) < 50, `the track drops after bulldozing the tower (${rel(ti)})`);
  ok(rel(farI) < 50 && rel(G.idx(c - 4, y)) < 50, 'neighbours drop back too');
  if (errors.length) fail('errors over the tower');
}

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
