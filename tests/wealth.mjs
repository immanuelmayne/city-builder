// Education and wealth: University, High-Tech labs, Mansions, Education overlay.  node tests/wealth.mjs
import { boot, buildTestCity, runDays, put } from './harness.mjs';

const { G, errors, flush } = boot();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error('FAIL:', msg); } else console.log('ok  ', msg); };

G.newCity({ name: 'Brainy', seed: 11, size: 48 }); flush();
const c = buildTestCity(G);
runDays(G, 60); flush();
ok(G.buildings.university && G.buildings.university.size === 2 && G.buildings.university.upkeep === 0, 'University is 2x2 with no upkeep');
G.msIdx = 2;
ok(!G.canPlace(G.idx(c + 3, c + 8), 'university').ok, 'University locked before City size');
// no mansions without school + rich land
ok(!(G.S.mansions > 0), 'no mansions in an ordinary young town');
G.msIdx = 4; G.money += 1e5;
const m0 = G.money;
ok(put(G, 'university', c + 3, c + 8) || put(G, 'university', c - 4, c + 8), 'University placed');
ok(m0 - G.money === G.buildings.university.cost, 'University paid once');
const ua = G.map.findIndex(t => t.b === 'university');
G.recompute();
ok(G.education(ua) >= 2, `education next to the university is ${G.education(ua)}`);

const boost = G.on('landValue', des => { des.fill(.95); });
for (const t of G.map) if (t.b === 'R' && t.lvl > 2) t.lvl = 2;
for (const t of G.map) if (t.b === 'R' && t.lvl === 0) t.lvl = 1;
for (const t of G.map) if (t.b === 'I' && t.lvl === 0) t.lvl = 1;
let dropped = 0, last = G.money;
for (let d = 0; d < 60; d++) { runDays(G, 1, 4); if (G.money < last) dropped++; last = G.money; }
flush();
ok(dropped === 0, 'money never went down by itself');
ok(G.S.mansions > 0, `mansions appeared (${G.S.mansions})`);
ok(G.S.techLabs > 0, `high-tech labs appeared (${G.S.techLabs})`);
const mi = G.map.findIndex(t => G.isMansion(t)), ti = G.map.findIndex(t => G.isTech(t));
if (mi >= 0) {
  const t = G.map[mi];
  ok(G.residents(t) < G.RES[t.lvl], 'mansions house fewer people');
  G.sel = mi; G.renderInfo(); ok(/Wealth tax/.test(G.$('info').innerHTML) && /Education/.test(G.$('info').innerHTML), 'inspect shows education + wealth tax');
}
if (ti >= 0) {
  const t = G.map[ti];
  ok(G.filter('industryPollution', 5, t, ti) < 1, 'high-tech is clean');
  ok(G.jobsOf(t) > G.IJOB[t.lvl], 'high-tech has more jobs');
}
G.overlay = 'edu'; G.draw(.05); G.overlay = '';
for (let k = 0; k < 12; k++) { G.time = k; G.day += 5; G.draw(.05); }
G.save(); G.loadData(G.loadSave()); flush(); G.recompute();
ok(G.S.mansions > 0 && G.S.techLabs > 0, 'mansions and labs survive save/load');
G.off('landValue', boost);
// bulldoze the university: the education there goes away
G.money += 1e4; put(G, 'bulldoze', G.xy(ua)[0] + 1, G.xy(ua)[1] + 1);
ok(!G.map.some(t => t.b === 'university'), 'University bulldozed');

flush();
if (errors.length) { fails++; console.error(errors.slice(0, 8).join('\n---\n')); }
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
