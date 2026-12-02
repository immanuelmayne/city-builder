// Tests for features/disasters.js (Hospital + Lucky Surprises: friendly things only).
//   node tests/disasters.mjs        (small 32x32 map, bounded loops, hard 55 s deadline; runs in a few seconds)
import { boot, buildTestCity, put } from './harness.mjs';

const T0 = Date.now(), LIMIT = 55000;
const { G, errors, flush } = boot();
let failed = 0;
const guard = () => { if (Date.now() - T0 > LIMIT) { console.error('FAIL: test took too long'); process.exit(1); } };
const ok = (cond, msg) => { guard(); if (!cond) { failed++; console.error('FAIL:', msg); } else console.log('ok  ', msg); };
const frames = (n, dt = .1) => { for (let k = 0; k < n; k++) { G.step(dt); if (k % 50 === 0) guard(); } };
const days = (n, drawEvery = 10) => { for (let d = 0; d < n; d++) { G.simDay(); if (d % drawEvery === 0) { G.emit('frame', .1); G.draw(.1); guard(); } } };
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }

G.newCity({ name: 'Fun Town', seed: 42, size: 32, mapType: 'classic' }); flush();
ok(G.N === 32 && G.day === G.START_DAY, 'small test city starts on START_DAY');
ok(G.ext.lucky && G.ext.lucky.on, 'lucky state set up');
const c = buildTestCity(G);
days(90); flush();
ok(G.S.pop > 100, `city grew (pop ${G.S.pop})`);

// ---- hospital ----
const H = G.buildings.hospital;
ok(H && H.upkeep === 0 && H.cost > 0 && H.cover === 'health', 'hospital: one-time cost, no upkeep, health cover');
const hx = c - 3, hy = c + 11; // just below the test city
for (let y = hy; y < hy + 2; y++) for (let x = hx; x < hx + 2; x++) { const t = G.map[G.idx(x, y)]; t.water = false; t.tree = false; t.b = ''; t.h = 0; G.owned[G.idx(x, y)] = 1; }
G.recompute();
const probe = G.idx(c - 3, c + 7), before = G.des[probe], happyBefore = G.S.happy, money0 = G.money;
ok(put(G, 'hospital', hx, hy), 'hospital placed');
ok(G.money < money0, 'building a hospital costs money once');
G.recompute();
ok(G.cov.health && G.cov.health[probe] === 1, 'hospital gives health coverage nearby');
ok(G.des[probe] > before, `land value rises near the hospital (${before.toFixed(2)} -> ${G.des[probe].toFixed(2)})`);
ok(G.S.happy >= happyBefore, 'happiness does not drop with a hospital');
const zt = G.map[probe];
ok(G.filter('growChance', .1, zt, probe) > .1, 'zones near the hospital grow faster');
const far = G.idx(1, 1);
ok(!G.cov.health[far] && G.filter('growChance', .1, G.map[far], far) === .1, 'far away zones are unchanged');
const rows = G.filter('infoRows', [], probe);
ok(rows.some(r => r[0] === 'Health' && /Hospital/.test(r[1])), 'Inspect shows a Health row');
G.setTool('inspect'); G.sel = probe; G.renderInfo(); G.draw(.05);
{ const m = G.money; days(31); ok(G.money >= m, 'no monthly cost for the hospital'); }

// ---- lucky surprises: only ever give ----
for (const kind of ['donation', 'gift', 'kites', 'balloons']) {
  const m = G.money;
  ok(G.lucky.surprise(kind), `surprise "${kind}" happens`);
  ok(G.money >= m, `surprise "${kind}" never takes money`);
  if (kind === 'donation' || kind === 'gift') ok(G.money > m, `surprise "${kind}" gives money (+${G.money - m})`);
  frames(3);
}
ok(!G.lucky.surprise('meteor'), 'unknown (scary) surprise kinds do nothing');
ok(G.lucky.kiteOn() && G.lucky.balloonOn(), 'kites and balloons are flying');
G.recompute(); const hk = G.S.happy;
G.draw(.05);
days(10, 3);
ok(!G.lucky.kiteOn() && !G.lucky.balloonOn(), 'kite festival and balloons end after about a week');
G.recompute();
ok(hk >= G.S.happy, 'kites made people happier while they flew');
G.lucky.openWin();
ok(G.$('luckyToggle') && G.$('luckyKites'), 'Lucky Surprises window has buttons');
G.$('luckyToggle').click(); ok(G.ext.lucky.on === false, 'toggle turns surprises off');
G.$('luckyToggle').click(); ok(G.ext.lucky.on === true, 'toggle turns surprises back on');

// ---- a long-ish run: nothing destroyed, money only goes down when the player spends ----
let shook = 0;
const origShake = G.shake; G.shake = (...a) => { shook++; return origShake(...a); };
let drops = 0;
for (let d = 0; d < 240; d++) {
  const m = G.money; G.simDay(); if (G.money < m) drops++;
  if (d % 20 === 0) { G.emit('frame', .1); G.draw(.1); guard(); }
}
flush();
ok(drops === 0, 'money never went down on its own over 8 months');
ok(shook === 0, 'no screen shakes');
ok(G.ext.lucky.n >= 4, `surprises counted (${G.ext.lucky.n})`);

// save / load
G.save(); const d = G.loadSave(); G.loadData(d); flush();
ok(G.ext.lucky && typeof G.ext.lucky.on === 'boolean', 'lucky state survives save/load');
delete G.ext.lucky; G.emit('load', {}); ok(G.ext.lucky, 'old saves get lucky state');
days(10);

ok(errors.length === 0, `no errors logged${errors.length ? ':\n' + errors.slice(0, 5).join('\n') : ''}`);
console.log(`(${((Date.now() - T0) / 1000).toFixed(1)} s)`);
if (failed) { console.error(`${failed} check(s) failed`); process.exit(1); }
console.log('ALL OK');
