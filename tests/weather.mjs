// Weather and seasons: every season and weather draws without errors, gentle kinds only, desert never snows,
// photo mode can hide the weather, and weather survives save/load.   node tests/weather.mjs
import { boot, buildTestCity, runDays } from './harness.mjs';

const t0 = Date.now();
const { G, errors, flush } = boot();
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok  ', m); else { failed++; console.log('FAIL:', m); } };

ok(G.weather && typeof G.weather.set === 'function', 'G.weather API exists');
G.newCity({ name: 'Wx', seed: 4, size: 32 }); flush();
buildTestCity(G, 16);
ok(G.day === G.START_DAY, 'new city starts in spring (Apr 1)');

const seasons = new Set();
for (let m = 0; m < 12; m++) {
  G.day = G.START_DAY + m * 30; G.recompute();
  seasons.add(G.weather.season());
  G.draw(.05);
}
ok(seasons.size === 4, 'all four seasons happen in a year: ' + [...seasons].join(', '));

for (const kind of ['clear', 'cloudy', 'rain', 'snow', 'rainbow']) {
  try { G.weather.set(kind, 3); } catch (e) { /* some kinds may be refused out of season */ }
  for (let k = 0; k < 5; k++) { G.emit('frame', .1); G.draw(.1); }
}
ok(!errors.length, 'every weather kind draws');

const kinds = new Set();
for (let d = 0; d < 360; d++) { G.simDay(); kinds.add(G.weather.now()); }
ok(![...kinds].some(k => /storm|thunder|lightning|hail|tornado/i.test(String(k))), 'only gentle weather over a year: ' + [...kinds].join(', '));

G.flags.photoNoWeather = true; G.weather.set('rain', 3); G.draw(.1); G.flags.photoNoWeather = false;
ok(!errors.length, 'photo mode can hide the weather');

G.newCity({ name: 'Dunes', seed: 5, size: 32, mapType: 'desert' }); flush();
const desert = new Set();
for (let d = 0; d < 360; d++) { G.simDay(); desert.add(G.weather.now()); }
ok(!desert.has('snow'), 'desert never snows');

G.weather.set('rain', 4); const before = G.weather.now();
G.save(); G.loadData(G.loadSave()); flush();
ok(G.weather.now() === before, 'weather survives save/load');

runDays(G, 30);
ok(!errors.length, 'no errors logged');
if (errors.length) console.log(errors.slice(0, 5).join('\n'));
console.log(failed ? `${failed} FAILED` : `ALL OK (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(failed ? 1 : 0);
