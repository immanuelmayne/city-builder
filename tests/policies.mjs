// City Rules test:  node tests/policies.mjs
import { boot, buildTestCity, runDays } from './harness.mjs';
const { G, errors, flush } = boot();
const fail = m => { console.error('FAIL:', m); if (errors.length) console.error(errors.slice(0, 5).join('\n---\n')); process.exit(1); };
G.newCity({ name: 'Rules', seed: 3 }); flush();
buildTestCity(G); runDays(G, 200); flush();
G.msIdx = 0;
if (G.policies.toggle('cleanair')) fail('locked rule switched on');
G.msIdx = 4; G.money = 1e6;
G.recompute();
const happy0 = G.S.happy;
for (const p of G.policies.list) {
  const m = G.money;
  if (!G.policies.toggle(p.id) || !G.policies.isOn(p.id)) fail('could not switch on ' + p.id);
  if (G.money !== m - p.price) fail(`${p.id} price not charged once`);
}
G.policies.open();
G.recompute();
if (G.S.happy <= happy0 && happy0 < 100) fail(`rules did not make people happier ${happy0} -> ${G.S.happy}`);
const inc = G.filter('income', 100);
runDays(G, 30);
// off and on again is free
for (const p of G.policies.list) { G.policies.toggle(p.id); if (G.policies.isOn(p.id)) fail('could not switch off ' + p.id); }
const m = G.money; G.policies.toggle('recycle'); if (G.money !== m) fail('re-enabling a paid rule cost money again');
if (G.filter('expenses', 0) !== 0) fail('rules added monthly expenses');
G.save(); G.loadData(G.loadSave()); flush();
if (!G.policies.isOn('recycle')) fail('rule not saved');
runDays(G, 40); flush();
if (errors.length) fail(errors.length + ' errors');
console.log(`OK  policies: ${G.policies.list.length} rules toggled, happy ${Math.round(happy0)} -> ${Math.round(G.S.happy)}, income incl. tourism ${Math.round(inc)}`);
