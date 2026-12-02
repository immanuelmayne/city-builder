// Challenges test:  node tests/scenarios.mjs
import { boot, runDays } from './harness.mjs';
const { G, errors, flush } = boot();
const fail = m => { console.error('FAIL:', m); if (errors.length) console.error(errors.slice(0, 5).join('\n---\n')); process.exit(1); };
let done = [];
G.on('scenarioDone', (id, stars, won) => done.push({ id, stars, won }));
G.scenarios.openList();
for (const d of G.scenarios.list) {
  G.scenarios.start(d.id); flush();
  const s = G.ext.scenario;
  if (!s || s.id !== d.id || G.money !== d.money) fail('start ' + d.id);
  if (d.build && G.S.pop < 200) fail(d.id + ' pre-built town too small: ' + G.S.pop);
  if (d.build && (G.S.noPow || G.S.noWat)) fail(d.id + ' pre-built town lacks power/water');
  if (G.scenarios.goals().every(x => x.ok)) fail(d.id + ' already won at start');
  runDays(G, 30, 10);
  if (s.done) fail(d.id + ' finished too early');
  // win: pretend the goals are met
  const saved = d.goals.map(g => g.cur);
  d.goals.forEach(g => { g.cur = () => g.max ? g.target : g.target + 1; });
  done = []; runDays(G, 1);
  d.goals.forEach((g, k) => { g.cur = saved[k]; });
  if (!done.length || !done[0].won || done[0].stars !== 3) fail(d.id + ' win did not fire: ' + JSON.stringify(done));
  // time's up: gentle, 1 star
  G.scenarios.start(d.id); flush();
  G.ext.scenario.start = G.day - G.ext.scenario.limit + 2;
  done = []; runDays(G, 3);
  if (!done.length || done[0].won || done[0].stars !== 1) fail(d.id + ' time-up did not fire: ' + JSON.stringify(done));
  runDays(G, 5); // keep playing
  if (done.length !== 1) fail('finished twice');
}
// save / load keeps progress
G.scenarios.start('parks'); flush(); runDays(G, 40);
const day = G.ext.scenario.start; G.save(); G.loadData(G.loadSave()); flush();
if (!G.ext.scenario || G.ext.scenario.id !== 'parks' || G.ext.scenario.start !== day) fail('scenario not saved');
// a normal city has no scenario
G.newCity({ name: 'Plain', seed: 1 }); flush(); runDays(G, 20);
if (G.ext.scenario) fail('plain city has a scenario');
if (errors.length) fail(errors.length + ' errors');
console.log(`OK  scenarios: ${G.scenarios.list.map(d => d.icon + ' ' + d.name).join(', ')}: start / win / time-up / save`);
