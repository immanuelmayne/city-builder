// Challenges and cities are kept apart: starting a challenge never touches your cities, challenge runs live in their
// own list (per account), you can leave and continue a challenge, and old saves with challenges in the city list move over.
//   node tests/separate.mjs
import { boot, runDays, put } from './harness.mjs';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error('FAIL:', msg); } else console.log('ok  ', msg); };

const { G, errors, flush, store } = boot();
flush();
const SC = G.scenarios;
// land value is kept as 0..99 when a city loads, so compare tiles the way the game reads them back
const norm = tiles => JSON.stringify(tiles.map(a => a.map((v, k) => k === 4 ? Math.min(99, v) : v)));
const tilesOf = id => norm(JSON.parse(store.get(G.cityKey(id))).tiles);

// ---------- your city, then a challenge ----------
G.newCity({ name: 'Mytown', seed: 3, size: 32 }); flush();
const myId = G.cityId, c = 16;
G.money += 5000;
for (let x = c - 4; x <= c + 4; x++) put(G, 'road', x, c);
runDays(G, 10);
const myMoney = G.money, myDay = G.day, myTiles = norm(G.serialize().tiles);
ok(G.cities().length === 1 && G.runs().length === 0, 'one city, no challenge runs');

SC.start('parks'); flush();
ok(G.ext.scenario && G.ext.scenario.id === 'parks', 'challenge started');
const runId = G.cityId;
ok(runId !== myId, 'challenge has its own id');
runDays(G, 20); G.save();
ok(G.cities().length === 1 && G.cities()[0].id === myId, 'city list still has only my city');
ok(!G.cities().some(x => x.id === runId || x.scn), 'challenge is not in the city list');
ok(G.runs().length === 1 && G.runs()[0].id === runId && G.runs()[0].scn === 'parks', 'challenge is in the challenge list');
ok(tilesOf(myId) === myTiles, 'my city slot is unchanged by the challenge');
ok(!store.has(G.cityKey(runId)) && store.has(G.runKey(runId)), 'challenge saved in its own slot, not a city slot');
const cl = JSON.parse(store.get(G.cityKey(myId)));
ok(cl.money === myMoney && cl.day === myDay, 'my city money and day unchanged');
ok(G.cities()[0].id !== runId && G.loadSave().id === runId, 'loadSave() with no id gives the challenge being played');

// ---------- back to my city, exactly as it was ----------
const scnDay = G.day;
SC.back(); flush();
ok(G.cityId === myId && !G.ext.scenario, 'back to my city');
ok(G.money === myMoney && G.day === myDay && norm(G.serialize().tiles) === myTiles, 'my city is exactly as I left it');
ok(G.runs().length === 1, 'challenge still saved after leaving');

// ---------- continue the challenge ----------
SC.resume('parks'); flush();
ok(G.cityId === runId && G.ext.scenario && G.ext.scenario.id === 'parks' && G.day === scnDay, 'continue picks up the challenge where I left it');
runDays(G, 5);
ok(G.cities().length === 1, 'still only one city after playing on');
// restart: a fresh run replaces it, my city stays
SC.start('parks'); flush();
ok(G.cityId !== runId && G.runs().length === 1 && G.ext.scenario.start === G.day, 'restart makes one fresh run');
ok(!store.has(G.runKey(runId)), 'old run slot removed on restart');
ok(G.cities().length === 1 && tilesOf(myId) === myTiles, 'restart leaves my city alone');
// a second challenge from inside the first: both kept, cities untouched
SC.start('money'); flush();
ok(G.runs().length === 2 && G.cities().length === 1, 'two challenge runs, still one city');
SC.back(); flush();
ok(G.cityId === myId, 'back from a challenge started inside another challenge goes to my city');

// ---------- the drawer: two tabs that never mix ----------
G.save(); G.playing = false; G.showStart();
G.ui.openCities('cities');
const cityHtml = G.$('cityList').innerHTML;
ok(cityHtml.includes('Mytown') && !cityHtml.includes('Leafytown') && !cityHtml.includes('Coinville'), 'My Cities tab lists only cities');
G.ui.drawerTab('chal');
const chalHtml = G.$('chalList').innerHTML;
ok(!chalHtml.includes('Mytown') && chalHtml.includes('Continue') && chalHtml.includes('Restart') && chalHtml.includes('Start'), 'Challenges tab lists challenges with Continue / Restart / Start');
ok(G.$('cityList').hidden && !G.$('chalList').hidden, 'only one tab shown at a time');
ok(/stars/.test(G.$('chalCount').textContent) && /1 city/.test(G.$('citiesCount').textContent), 'start screen shows both sections');
G.ui.closeCities();

// ---------- a shared city never saves ----------
const snap = JSON.stringify([...store.entries()]);
G.viewOnly = true;
ok(SC.start('green') === false && G.save() === false, 'no challenge or save while looking at a shared city');
G.viewOnly = false;
ok(JSON.stringify([...store.entries()]) === snap, 'nothing written in view-only mode');

// ---------- migration: an old save with challenge runs in the city list ----------
{
  const B = boot(); B.flush(); const H = B.G, st = B.store;
  H.newCity({ name: 'Realville', seed: 1, size: 32 }); B.flush(); const real = H.cityId;
  H.scenarios.start('island'); B.flush(); const r1 = H.cityId; const r1Data = st.get(H.runKey(r1));
  H.scenarios.start('traffic'); B.flush(); const r2 = H.cityId; const r2Data = st.get(H.runKey(r2));
  H.playing = false; H.cityId = null;
  // turn it back into an old-style save: challenge slots in the city list (one marked scn, one not, like very old saves)
  const list = JSON.parse(st.get(H.CITIES_KEY));
  for (const [id, data, scn] of [[r1, r1Data, true], [r2, r2Data, false]]) {
    st.set(H.cityKey(id), data); st.delete(H.runKey(id));
    list.push({ id, name: JSON.parse(data).cityName, pop: 10, day: 100, money: 1, N: 48, scn, t: Date.now() });
  }
  // and an extra old try of the same challenge
  const r3 = 'oldtry1'; st.set(H.cityKey(r3), r1Data); list.push({ id: r3, name: 'Sandy Shores', pop: 5, day: 95, money: 1, N: 48, scn: true, t: 1 });
  st.set(H.CITIES_KEY, JSON.stringify(list)); st.delete(H.RUNS_KEY); st.delete(H.RUNS_MOVED_KEY);
  ok(JSON.parse(st.get(H.CITIES_KEY)).length === 4, 'old save has 4 entries in the city list');
  const cities = H.cities(), runs = H.runs();
  ok(cities.length === 1 && cities[0].id === real, 'after moving: only the real city is in the city list');
  ok(runs.length === 3 && runs.some(r => r.id === r1 && r.scn === 'island') && runs.some(r => r.id === r2 && r.scn === 'traffic') && runs.some(r => r.id === r3),
    'all three challenge runs moved to the challenge list (unmarked one too)');
  ok(st.get(H.runKey(r1)) === r1Data && st.get(H.runKey(r2)) === r2Data && !st.has(H.cityKey(r1)) && !st.has(H.cityKey(r2)), 'run data moved intact');
  ok(st.get(H.RUNS_MOVED_KEY) === '1', 'full check done once');
  ok(H.scenarios.runOf('island').id === r1 && H.scenarios.olderRuns('island').length === 1, 'newest island run is the one to continue, old try kept');
  ok(H.scenarios.resume('island') && H.cityId === r1 && H.ext.scenario.id === 'island', 'moved run opens and continues');
  ok(H.scenarios.openRun(r3) && H.cityId === r3, 'older try opens too');
  ok(H.cities().length === 1, 'opening runs adds nothing to the city list');
  if (B.errors.length) { fails++; console.error(B.errors.slice(0, 3).join('\n')); }
}

// ---------- a full device: the challenge list can't be written -> nothing is stranded, it tries again later ----------
{
  const B = boot(); B.flush(); const H = B.G, st = B.store, lsx = B.window.localStorage, set = lsx.setItem;
  H.newCity({ name: 'Realville', seed: 1, size: 32 }); B.flush(); const real = H.cityId;
  H.scenarios.start('island'); B.flush(); const r1 = H.cityId, r1Data = st.get(H.runKey(r1));
  H.playing = false; H.cityId = null;
  const list = JSON.parse(st.get(H.CITIES_KEY));
  st.set(H.cityKey(r1), r1Data); st.delete(H.runKey(r1)); list.push({ id: r1, name: 'Island', pop: 10, day: 100, money: 1, N: 48, scn: true, t: Date.now() });
  st.set(H.CITIES_KEY, JSON.stringify(list)); st.delete(H.RUNS_KEY); st.delete(H.RUNS_MOVED_KEY);
  lsx.setItem = (k, v) => { if (k === H.RUNS_KEY) throw new Error('QuotaExceededError'); return set(k, v); };
  H.cities();
  ok(st.get(H.cityKey(r1)) === r1Data && !st.has(H.runKey(r1)) && JSON.parse(st.get(H.CITIES_KEY)).some(c => c.id === r1) && !st.get(H.RUNS_MOVED_KEY),
    'no room for the challenge list: the run stays in the city list with its data');
  // saving a challenge whose list entry can't be written says so
  H.scenarios.openRun(r1); B.flush(); ok(H.isRun(), 'a challenge is open');
  H.cityId = 'newrun1'; ok(H.save() === false, 'a challenge save that could not be listed reports failure');
  lsx.setItem = set; H.playing = false; H.cityId = null; st.delete(H.runKey('newrun1'));
  ok(H.cities().length === 1 && H.cities()[0].id === real && H.runs().some(r => r.id === r1) && st.get(H.runKey(r1)) && !st.has(H.cityKey(r1)),
    'with room again the run moves to the challenge list');
  if (B.errors.length) { fails++; console.error(B.errors.slice(0, 3).join('\n')); }
}

// ---------- per account ----------
{
  const B = boot(); B.flush(); const H = B.G, A = H.accounts;
  let r = await A.create({ name: 'Ava', avatar: '🦊', color: '#7dff9b' }); const ava = r.acct; await A.signIn(ava.id);
  H.newCity({ name: 'Avaville', seed: 2, size: 32 }); B.flush();
  H.scenarios.start('parks'); B.flush(); const avaRun = H.cityId;
  A.signOut();
  r = await A.create({ name: 'Ben', avatar: '🐶', color: '#5ec8ff' }); await A.signIn(r.acct.id);
  ok(H.runs().length === 0 && H.cities().length === 0, 'Ben sees none of Ava\'s cities or challenges');
  H.scenarios.start('money'); B.flush();
  ok(H.runs().length === 1 && H.runs()[0].scn === 'money' && H.cities().length === 0, 'Ben\'s challenge is his own and is not a city');
  ok([...B.store.keys()].some(k => k.startsWith('city-builder-acct-' + r.acct.id + ':city-builder-run-')), 'runs saved under the account\'s keys');
  A.signOut(); await A.signIn(ava.id);
  ok(H.runs().length === 1 && H.runs()[0].id === avaRun && H.cities().length === 1 && H.cities()[0].name === 'Avaville', 'Ava still has her city and her challenge');
  if (B.errors.length) { fails++; console.error(B.errors.slice(0, 3).join('\n')); }
}

// money rules: leaving and coming back never changes money
ok(G.money >= 0, 'money never below $0');
if (errors.length) { fails++; console.error(errors.slice(0, 5).join('\n---\n')); }
if (fails) { console.error(fails + ' failed'); process.exit(1); }
console.log('OK  separate: challenges and cities never mix');
