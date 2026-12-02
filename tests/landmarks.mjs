// Landmarks, wealth (education / mansions / high-tech) and achievements.  node tests/landmarks.mjs
import { boot, buildTestCity, runDays, clearArea, put } from './harness.mjs';

const { G, errors, flush, window } = boot();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error('FAIL:', msg); } else console.log('ok  ', msg); };

G.newCity({ name: 'Wonders', seed: 5, size: 64 }); flush();
const c = buildTestCity(G);
runDays(G, 200); flush();
ok(G.S.pop > 300, `city grew (pop ${G.S.pop})`);

// ---------- landmarks ----------
const types = G.LANDMARK_TYPES;
ok(types.length >= 6, `${types.length} landmarks registered`);
G.msIdx = 0; G.setTool('airport');
ok(!G.canPlace(G.idx(5, 5), 'airport').ok, 'airport locked at the start: ' + G.canPlace(G.idx(5, 5), 'airport').reason);
G.msIdx = 6; G.money += 1e6;
const spots = { statue: [3, 3], ferris: [3, 8], museum: [3, 13], stadium: [8, 3], airport: [8, 8], spacetower: [8, 14] };
clearArea(G, 2, 2, 14, 18);
for (const ty of types) {
  const [x, y] = spots[ty] || [3, 20];
  const before = G.money;
  ok(put(G, ty, x, y), `placed ${ty}`);
  const s = G.buildings[ty].size, a = G.idx(x, y);
  ok(G.map[a].b === ty && G.map[G.idx(x + s - 1, y + s - 1)].b === 'part' && G.map[G.idx(x + s - 1, y + s - 1)].p === a, `${ty} covers ${s}x${s}`);
  ok(before - G.money >= G.buildings[ty].cost - 10, `${ty} cost $${before - G.money}`);
  ok(G.buildings[ty].upkeep === 0, `${ty} has no upkeep`);
}
clearArea(G, 2, 22, 6, 26); ok(/already/.test(G.canPlace(G.idx(3, 23), 'statue').reason || ''), 'second statue refused: ' + G.canPlace(G.idx(3, 23), 'statue').reason);
G.recompute();
const tour = G.landmarkTourism();
ok(tour.total > 0, `tourism $${tour.total}/month`);
const inc0 = G.lastIncome; runDays(G, 30); flush();
ok(G.lastIncome > 0, `monthly income incl. tourism $${G.lastIncome}`);
G.sel = G.idx(8, 8); G.renderInfo();
ok(G.$('info').innerHTML.includes('Tourism'), 'inspect panel shows tourism');
// draw every animation phase, day and night
for (let k = 0; k < 60; k++) { G.time = k * 1.1; G.day += k % 7 === 0 ? 12 : 0; G.cam.z = 1; G.cam.x = 0; G.cam.y = 10 * 32; G.draw(.05); }
G.emit('built', G.idx(3, 3), 'statue', 0); for (let k = 0; k < 40; k++) { G.time += .1; G.draw(.1); } flush();
ok(!G.shakeAmt, 'no screen shake when a landmark opens');
G.moneyPop('💲 You collected $10 in taxes!', true);
ok(/Tourists \+\$/.test(window.document.body.children.at(-1).textContent), 'tax message mentions tourists: ' + window.document.body.children.at(-1).textContent);

// save / load
G.save(); G.loadData(G.loadSave()); flush(); G.recompute();
ok(types.every(t => G.S.counts[t] === 1), 'landmarks survive save/load');
// bulldoze the stadium
G.money += 1e5; ok(put(G, 'bulldoze', 9, 4), 'bulldozed stadium via a part tile');
ok([0, 1, 2].every(dx => [0, 1, 2].every(dy => G.map[G.idx(8 + dx, 3 + dy)].b === '')), 'whole stadium footprint cleared');
ok(G.canPlace(G.idx(8, 3), 'stadium').ok, 'stadium can be built again after bulldozing');

// ---------- wealth ----------
const boost = G.on('landValue', des => { des.fill(.95); });
G.money += 1e6;
put(G, 'school', c - 6, c - 2); put(G, 'school', c + 6, c - 2);
ok(put(G, 'university', c + 3, c + 8) || put(G, 'university', c - 4, c + 8), 'university placed');
for (const t of G.map) if (t.b === 'R' && t.lvl > 2) t.lvl = 2;
for (const t of G.map) if (t.b === 'R' && t.lvl === 0) t.lvl = 1;
runDays(G, 90); flush();
ok(G.S.mansions > 0, `mansions appeared (${G.S.mansions})`);
ok(G.S.techLabs > 0, `high-tech labs appeared (${G.S.techLabs})`);
const mi = G.map.findIndex(t => G.isMansion(t)), ti = G.map.findIndex(t => G.isTech(t));
if (mi >= 0) { ok(G.residents(G.map[mi]) <= 12, 'mansions house fewer people'); ok(G.nameOf(G.map[mi]).includes('Mansion'), 'mansion name'); }
if (ti >= 0) { const t = G.map[ti]; ok(G.filter('industryPollution', 5, t, ti) < 1, 'high-tech is clean'); }
G.overlay = 'edu'; G.draw(.05); G.overlay = '';
for (let k = 0; k < 10; k++) { G.time = k; G.day += 5; G.draw(.05); }
G.save(); G.loadData(G.loadSave()); flush(); G.recompute();
ok(G.S.mansions > 0 && G.S.techLabs > 0, 'mansions and labs survive save/load');
G.off('landValue', boost);

// ---------- achievements ----------
runDays(G, 5); flush();
const got = Object.keys(G.ext.achievements.got);
ok(got.length >= 8, `${got.length} badges unlocked: ${got.join(', ')}`);
ok(G.badges.length >= 20, `${G.badges.length} badges total`);
ok(['road', 'landmark', 'allLM', 'uni', 'mansion', 'tech'].every(b => got.includes(b)), 'key badges unlocked');
ok(!G.badges.some(b => /disaster|fire/i.test(b.id + b.name)), 'no disaster badges');
G.openBadges(); ok(G.$('m-badges') && G.$('m-badges').innerHTML !== undefined, 'badge window opens');
const m0 = G.money; ok(!G.unlockBadge('road'), 'badges only unlock once'); ok(G.money === m0, 'no double reward');
G.save(); G.loadData(G.loadSave()); flush();
ok(Object.keys(G.ext.achievements.got).length === got.length, 'badges saved with the city');
G.newCity({ name: 'Fresh', seed: 9 }); flush();
ok(Object.keys(G.ext.achievements.got).length === 0, 'new city starts with no badges');

flush();
if (errors.length) { fails++; console.error(errors.slice(0, 8).join('\n---\n')); }
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
