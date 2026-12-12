// Shared smoke test: every feature must keep this passing.  node tests/smoke.mjs
import { boot, buildTestCity, runDays } from './harness.mjs';
import fs from 'node:fs';

const { G, errors, flush, window: W } = boot();
const localStorage = W.localStorage;
const fail = msg => { console.error('FAIL:', msg); if (errors.length) console.error(errors.slice(0, 10).join('\n---\n')); process.exit(1); };
if (errors.length) fail('errors while loading scripts');

// every tool must be usable on an ordinary tile without throwing
G.newCity({ name: 'Smoke', seed: 42 });
flush();
const c = buildTestCity(G);
runDays(G, 420);
flush();
if (G.S.pop < 500) fail(`city did not grow (pop ${G.S.pop})`);

// all tools, all overlays, inspect on every kind of tile, all map types / sizes registered
G.money += 1e7;
for (const t of G.tools) {
  G.setTool(t.id);
  for (let k = 0; k < 8; k++) { const i = G.idx(c - 12 + k * 3, c + 12); G.canPlace(i); G.applyTool(i, false); }
  G.hover = G.idx(c, c); G.draw(.05);
}
for (const o of G.overlays) { G.overlay = o.id; G.draw(.05); }
G.overlay = '';
G.setTool('inspect');
for (let i = 0; i < G.N * G.N; i += 37) { G.sel = i; G.renderInfo(); }
runDays(G, 120);
flush();

// night and day
for (let k = 0; k < 24; k++) { G.day++; G.draw(.05); }

// save -> load keeps the city
const before = { pop: G.S.pop, money: G.money, day: G.day, N: G.N };
G.save();
const d = G.loadSave();
if (!d) fail('save could not be read back');
G.loadData(d); flush();
G.recompute();
if (G.N !== before.N || G.day !== before.day) fail('save/load lost the map or date');
if (Math.abs(G.S.pop - before.pop) > before.pop * .02 + 5) fail(`save/load changed population ${before.pop} -> ${G.S.pop}`);
// a save zoomed out past today's floor opens at the floor, not speck-small
G.loadData(Object.assign({}, d, { cam: { x: 0, y: 0, z: .01 } })); flush();
if (G.cam.z < G.minZoom() - 1e-9) fail(`old zoom not clamped on load: ${G.cam.z}`);
G.cam.z = .01; G.resize();
if (G.cam.z < G.minZoom() - 1e-9) fail('zoom not clamped on resize');
runDays(G, 60);

// many cities: a new city keeps the old one, and either can be opened again
const firstId = G.cityId, firstDay = G.day;
G.newCity({ name: 'Second', seed: 9 }); flush(); runDays(G, 30); G.save();
const list = G.cities();
if (list.length !== 2 || !list.some(c => c.id === firstId) || list[0].name !== 'Second') fail(`city list wrong: ${JSON.stringify(list.map(c => c.name))}`);
G.loadData(G.loadSave(firstId)); flush();
if (G.cityName !== 'Smoke' || G.day !== firstDay) fail('could not switch back to the first city');
G.deleteCity(list[0].id);
if (G.cities().length !== 1) fail('delete did not remove the city');
// the old one-city save is moved into the list
localStorage.setItem(G.SAVE_KEY, localStorage.getItem(G.cityKey(firstId)));
if (G.cities().length !== 2 || localStorage.getItem(G.SAVE_KEY)) fail('old save was not moved into My cities');

// every map type and size from the start options
for (const type of Object.keys(G.mapGenerators)) {
  G.newCity({ name: 'T ' + type, seed: 7, mapType: type }); flush();
  runDays(G, 40);
}
flush();
if (errors.length) fail(`${errors.length} error(s) logged`);
// rude city names are refused
for (const n of ['Poopy', 'p00py town', 'P.O.O.P', 'Fart City', 'pee land', 'f u c k', 'fu ck', 'Sh1t Town', 'Bullshit', 'sc unt', '5h!t', 'Fuuuck', 'Poo-Poo', 'Scunthorpefuck', 'N4zi', 'Twat'])
  if (!G.badName(n)) fail('name should be refused: ' + n);
// real names and places that only hide a rude part must still be allowed (kids could not sign up)
for (const n of ['New Immaniville', 'Pool Town', 'Buttonwood', 'Shell Beach', 'Essex', 'Dickens', 'Cassandra', 'Scunthorpe', 'Sussex', 'Hancock', 'Matsushita',
  'Assunta', 'Shitake', 'Shiitake', 'Harshit', 'Kshitij', 'Akshita', 'Yamashita', 'Fukuoka', 'Saltwater Bay', 'Fish It', 'Farthing', 'Scrapbook', 'Penistone', 'Nazir', 'Cockburn'])
  if (G.badName(n)) fail('name should be fine: ' + n);
// older iPad Safari (before 16.4) cannot read regex lookbehind: one in any script stops the whole game from starting
{
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) {
    const code = fs.readFileSync(new URL('../' + src, import.meta.url), 'utf8');
    if (/\(\?<[=!]/.test(code)) fail('regex lookbehind breaks older iPads: ' + src);
  }
}
console.log(`OK  pop=${before.pop} tools=${G.tools.length} buildings=${Object.keys(G.buildings).length} overlays=${G.overlays.length} maps=${Object.keys(G.mapGenerators).join(',')}`);
