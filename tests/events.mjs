// Tests for features/events.js (parades, park festivals, fireworks, the Celebrate! menu).
//   node tests/events.mjs        (small 32x32 map, bounded loops, hard 55 s deadline)
import { boot, buildTestCity, put } from './harness.mjs';

const T0 = Date.now(), LIMIT = 55000;
const { G, errors, flush } = boot();
let failed = 0;
const guard = () => { if (Date.now() - T0 > LIMIT) { console.error('FAIL: test took too long'); process.exit(1); } };
const ok = (cond, msg) => { guard(); if (!cond) { failed++; console.error('FAIL:', msg); } else console.log('ok  ', msg); };
const frames = (n, dt = .1) => { for (let k = 0; k < n; k++) { G.step(dt); if (k % 20 === 0) { G.draw(dt); guard(); } } };
const days = (n, drawEvery = 10) => { for (let d = 0; d < n; d++) { G.simDay(); if (d % drawEvery === 0) { G.emit('frame', .1); G.draw(.1); guard(); } } };
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }

G.newCity({ name: 'Party Town', seed: 5, size: 32, mapType: 'classic' }); flush();
ok(G.ext.events && G.ext.events.fwDay === -1, 'events state set up');
ok(!G.events.parade(), 'no parade without roads');
ok(!G.events.festival(), 'no festival without a park');
const c = buildTestCity(G);
days(60); flush();
G.money = 1e6;
const money0 = G.money;

// ---- parade ----
ok(G.events.parade(), 'parade starts');
const p = G.events.state().parade;
ok(p && p.path.length >= 8 && p.path.every(i => G.map[i].b === 'road'), `parade follows a road (${p && p.path.length} tiles)`);
ok(p.units.length >= 12, `parade has marchers, a band and floats (${p.units.length})`);
const s0 = p.s; G.setSpeed(1);
frames(20);
ok(G.events.state().parade === p && p.s > s0, 'parade marches forward');
let k = 0; while (G.events.state().parade && k++ < 3000) G.emit('frame', .1);
ok(!G.events.state().parade, `parade finishes (${k} frames)`);
// parade stops politely if its road is removed
G.events.parade(); { const q = G.events.state().parade; G.map[q.path[3]].b = ''; G.emit('frame', .1); G.map[q.path[3]].b = 'road'; }
ok(!G.events.state().parade, 'parade ends if its road disappears');

// ---- festival ----
ok(G.events.festival(), 'festival starts in a park');
const f = G.events.state().fest;
ok(f && G.map[f.i].b === 'park', 'festival is in a park');
G.recompute(); const hf = G.S.happy;
const rows = G.filter('infoRows', [], f.i);
ok(rows.some(r => r[0] === 'Event'), 'Inspect on the park shows the festival');
G.draw(.05);
days(12, 3);
ok(!G.events.state().fest && !G.ext.events.fest, 'festival ends after about a week');
G.recompute();
ok(hf > G.S.happy - 1, 'festival made people a bit happier');

// ---- fireworks ----
G.events.fireworks(); frames(30, .05);
ok(G.events.state().particles > 0, `fireworks fly (${G.events.state().particles} sparks)`);
for (let n = 0; n < 400; n++) G.emit('frame', .05);
ok(G.events.state().particles === 0 && G.events.state().show <= 0, 'fireworks fade away');
// milestone: waits for night, then shows
G.dayCycle = true;
G.emit('milestone', 3);
ok(G.ext.events.fwDay === G.day, 'milestone queues fireworks');
G.light.night = false; G.emit('frame', .05);
ok(G.events.state().show <= 0, 'no fireworks in daylight');
G.light.night = true; G.emit('frame', .05);
ok(G.events.state().show > 0 && G.ext.events.fwDay === -1, 'milestone fireworks at night');
for (let n = 0; n < 400; n++) G.emit('frame', .05);
// New Year
G.day = Math.ceil(G.day / 360) * 360 - 1; G.simDay();
ok(G.day % 360 === 0 && G.ext.events.fwDay === G.day, 'New Year queues fireworks');
G.ext.events.fwDay = -1;

// ---- automatic events (month hook; retried so the random chance can't make the test flaky) ----
ok(G.S.pop >= 1000, `city is big enough for parades (pop ${G.S.pop})`);
{ let fests = 0; for (let k = 0; k < 30; k++) { G.ext.events.fest = null; G.ext.events.lastFest = -999; G.ext.events.lastParade = G.day; G.emit('month', 5); if (G.ext.events.fest) fests++; }
  ok(fests > 0, `park festivals start by themselves in summer (${fests}/30 tries)`); }
{ let fests = 0; for (let k = 0; k < 30; k++) { G.ext.events.fest = null; G.ext.events.lastFest = -999; G.ext.events.lastParade = G.day; G.emit('month', 1); if (G.ext.events.fest) fests++; }
  ok(fests === 0, 'no park festivals in winter'); }
{ let pr = 0; for (let k = 0; k < 30; k++) { G.ext.events.lastParade = -999; G.emit('month', 1); if (G.events.state().parade) pr++; for (let q = 0; q < 500 && G.events.state().parade; q++) G.emit('frame', 5); }
  ok(pr > 0, `parades happen every few months (${pr}/30 tries)`); }
G.ext.events.fest = null;
days(30);

// ---- menu ----
const menuBtn = G.$('menuExtra').children.find(b => b.textContent === '🎉 Celebrate!');
ok(menuBtn, '☰ menu has "🎉 Celebrate!"');
menuBtn.click();
for (const id of ['evParade', 'evFest', 'evFw']) ok(G.$(id) && G.$(id).textContent, `Celebrate window has ${id}`);
G.$('evFw').click(); ok(G.events.state().show > 0, 'Celebrate → fireworks starts a show');
menuBtn.click(); G.$('evParade').click(); ok(G.events.state().parade, 'Celebrate → parade starts a parade');
menuBtn.click(); G.$('evFest').click(); ok(G.events.state().fest, 'Celebrate → festival starts a festival');
frames(10);
ok(G.money >= money0, 'celebrations never cost money');

// save / load
G.save(); const d = G.loadSave(); G.loadData(d); flush();
ok(G.ext.events && !G.events.state().parade, 'events state survives save/load');
delete G.ext.events; G.emit('load', {}); ok(G.ext.events, 'old saves get events state');
days(10);

ok(errors.length === 0, `no errors logged${errors.length ? ':\n' + errors.slice(0, 5).join('\n') : ''}`);
console.log(`(${((Date.now() - T0) / 1000).toFixed(1)} s)`);
if (failed) { console.error(`${failed} check(s) failed`); process.exit(1); }
console.log('ALL OK');
