// Exploring new land: once you own (nearly) all the map, 🌍 Explore new land adds a ring of wild land around it.
//   node tests/expand.mjs
import { boot, buildTestCity, runDays, clearArea, put } from './harness.mjs';

const { G, errors, flush } = boot();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error('FAIL:', msg); } else console.log('ok  ', msg); };
// no two neighbouring tiles differ by more than 2 height steps, and water is flat (checks pairs touching new land)
function cliffs(isNew) {
  const N = G.N, bad = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, t = G.map[i];
    if (isNew(x, y) && t.water && t.h) bad.push(`water at ${x},${y} h${t.h}`);
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const xx = x + dx, yy = y + dy; if (xx >= N || yy >= N) continue;
      if (!isNew(x, y) && !isNew(xx, yy)) continue;
      const u = G.map[yy * N + xx]; if (Math.abs(u.h - t.h) > 2) bad.push(`${x},${y} h${t.h} -> ${xx},${yy} h${u.h}`);
    }
  }
  return bad;
}

// ---------- a little city ----------
G.newCity({ name: 'Growville', seed: 11, size: 48 }); flush();
ok(!G.land.canExpand(), `can't explore while only ${Math.round(G.land.ownedShare() * 100)}% is owned`);
G.playing = true;
ok(!G.land.expand() && G.N === 48, 'exploring refused before the land is bought');
ok(!G.toolUnlocked(G.TOOL.explore) && /buy almost all/.test(G.TOOL.explore.lockedReason), 'Explore tool locked: ' + G.TOOL.explore.lockedReason);

const c = buildTestCity(G);
runDays(G, 60); flush();
G.msIdx = 6; G.money += 1e6;
clearArea(G, 2, 2, 14, 12);
ok(put(G, 'trainstation', 3, 3), 'train station A');
ok(put(G, 'trainstation', 12, 3), 'train station B');
for (let x = 5; x <= 11; x++) put(G, 'rail', x, 3);
ok(put(G, 'stadium', 4, 7), 'stadium (3x3 landmark)');
ok(put(G, 'park', 9, 8), 'park');
runDays(G, 5); flush();
G.recompute();
ok(G.S.pop > 100, `city has people (${G.S.pop})`);

// ---------- own everything ----------
G.owned.fill(1); G.land.refresh();
ok(G.land.canExpand(), 'all land owned: exploring is possible');
ok(G.toolUnlocked(G.TOOL.explore), 'Explore tool unlocked');
G.tool = 'buyland';
ok(/Explore new land/.test(G.canPlace(G.idx(20, 20), 'buyland').reason || ''), 'Buy Land on owned land points to Explore: ' + G.canPlace(G.idx(20, 20), 'buyland').reason);

const N0 = G.N, g = 8;
const before = [];
for (let i = 0; i < N0 * N0; i++) {
  const t = G.map[i]; if (!t.b && !t.tree && !t.water) continue;
  before.push({ x: i % N0, y: (i / N0) | 0, b: t.b, lvl: t.lvl, h: t.h, water: t.water, tree: t.tree,
    p: t.b === 'part' ? [t.p % N0, (t.p / N0) | 0] : null });
}
G.recompute();
const pop0 = G.S.pop, money0 = G.money, counts0 = JSON.stringify(G.S.counts), cam0 = { ...G.cam };
const day0 = G.day, id0 = G.cityId;
G.setSpeed(3);
G.setTool('explore'); flush();

// ---------- checks ----------
const N = G.N, inOld = (x, y) => x >= g && y >= g && x < N0 + g && y < N0 + g;
ok(N === N0 + 2 * g, `map grew from ${N0} to ${N}`);
ok(G.map.length === N * N && G.owned.length === N * N, 'map and ownership arrays resized');
ok(G.tool === 'buyland', 'switched to Buy Land afterwards');
ok(G.speed === 3, 'game speed kept');
ok(G.cityId === id0 && G.day === day0, 'same city, same day');
let moved = 0, wrong = [];
for (const o of before) {
  const t = G.map[G.idx(o.x + g, o.y + g)];
  if (t.b !== o.b || t.lvl !== o.lvl || t.h !== o.h || t.water !== o.water || t.tree !== o.tree) wrong.push(`${o.x},${o.y} ${o.b}`);
  else if (o.p && t.p !== G.idx(o.p[0] + g, o.p[1] + g)) wrong.push(`${o.x},${o.y} part -> ${t.p}`);
  else moved++;
}
ok(!wrong.length, `${moved} tiles moved together${wrong.length ? ': ' + wrong.slice(0, 5).join('; ') : ''}`);
const sa = G.idx(3 + g, 3 + g), sb = G.idx(12 + g, 3 + g), st = G.idx(4 + g, 7 + g);
ok(G.map[sa].b === 'trainstation' && G.map[sa + 1].b === 'part' && G.map[sa + 1].p === sa && G.map[sa + N + 1].p === sa, 'station A parts point at its anchor');
ok(G.map[sb].b === 'trainstation' && G.map[sb + N].p === sb, 'station B parts point at its anchor');
ok(G.map[st].b === 'stadium' && G.footprint(st + 2 * N + 2).length === 9 && G.anchorOf(st + 2 * N + 2) === st, 'stadium footprint intact');
ok([...Array(7)].every((_, k) => G.map[G.idx(5 + k + g, 3 + g)].b === 'rail'), 'rail still joins the stations');
let ringOwned = 0, oldUnowned = 0, ringBuilt = 0, ringTrees = 0, ring = 0;
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const i = y * N + x;
  if (inOld(x, y)) { if (!G.owned[i]) oldUnowned++; continue; }
  ring++; if (G.owned[i]) ringOwned++; if (G.map[i].b) ringBuilt++; if (G.map[i].tree) ringTrees++;
}
ok(ringOwned === 0 && ring === N * N - N0 * N0, `new ring (${ring} tiles) is unowned`);
ok(oldUnowned === 0, 'old land is still owned');
ok(ringBuilt === 0, 'new land is wild (nothing built)');
ok(ringTrees > 0, `new land has trees (${ringTrees})`);
const cl = cliffs((x, y) => !inOld(x, y));
ok(!cl.length, 'no cliffs where the new land joins' + (cl.length ? ': ' + cl.slice(0, 4).join('; ') : ''));
G.recompute();
ok(G.S.pop === pop0, `population unchanged (${pop0} -> ${G.S.pop})`);
ok(G.money === money0, `money unchanged ($${money0})`);
ok(JSON.stringify(G.S.counts) === counts0, 'building counts unchanged');
ok(G.cam.y === cam0.y + 2 * g * G.HH && G.cam.x === cam0.x, 'camera still looks at the same spot');
ok(G.ext.land.grown === 1, 'expansion counted');
ok(!G.land.canExpand(), 'cannot explore again until the new land is bought');

// buy a new plot on the edge
G.tool = 'buyland';
const pi = G.idx(3, N / 2), m1 = G.money;
ok(G.canPlace(pi, 'buyland').ok, 'new edge land can be bought: ' + (G.canPlace(pi, 'buyland').reason || ''));
ok(G.applyTool(pi) && G.owned[pi] && G.money < m1, `bought a new plot for $${m1 - G.money}`);

// still simulates and draws
const pop1 = G.S.pop;
runDays(G, 40); flush();
ok(G.S.pop > 0 && G.S.pop >= pop1 * .7, `city keeps simulating (pop ${G.S.pop})`);
for (let k = 0; k < 6; k++) { G.time = k; G.draw(.05); }
G.overlay = 'owned'; G.draw(.05); G.overlay = '';

// save and load keeps the bigger map
const ownedNow = Array.from(G.owned).join('');
G.save(); G.loadData(G.loadSave()); flush();
ok(G.N === N && G.map.length === N * N, `save/load keeps the ${N}x${N} map`);
ok(Array.from(G.owned).join('') === ownedNow, 'save/load keeps ownership');
ok(G.map[sa].b === 'trainstation' && G.map[sa + N + 1].p === sa, 'save/load keeps the station');
const list = G.cities().find(x => x.id === G.cityId);
ok(list && list.N === N, 'city list shows the new size');

// ---------- other map types join smoothly ----------
for (const mapType of ['mountains', 'island', 'desert', 'snow', 'classic']) {
  G.newCity({ name: 'Hills', seed: 77, size: 32, mapType, allLand: true }); flush();
  const m = G.money, h0 = G.map.map(t => t.h).join(), n0 = G.N;
  ok(G.land.expand(), `${mapType}: explored`);
  const n = G.N, isNew = (x, y) => !(x >= 8 && y >= 8 && x < n0 + 8 && y < n0 + 8);
  const hOld = []; for (let y = 0; y < n0; y++) for (let x = 0; x < n0; x++) hOld.push(G.map[G.idx(x + 8, y + 8)].h);
  ok(n === 48 && hOld.join() === h0, `${mapType}: old land unchanged`);
  const bad = cliffs(isNew);
  ok(!bad.length, `${mapType}: no cliffs` + (bad.length ? ': ' + bad.slice(0, 4).join('; ') : ''));
  ok(G.money === m, `${mapType}: free`);
  runDays(G, 3);
}

// ---------- map size cap ----------
G.newCity({ name: 'Big', seed: 5, size: 120, allLand: true }); flush();
ok(G.N === 120 && G.land.expand() && G.N === 128, 'grows to the 128 cap');
ok(!G.land.canExpand() && !G.land.expand() && G.N === 128, 'no more growing past 128');
ok(/as big as it can get/.test(G.TOOL.explore.lockedReason), 'locked reason at the cap: ' + G.TOOL.explore.lockedReason);

flush();
if (errors.length) { fails++; console.error(errors.slice(0, 8).join('\n---\n')); }
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
