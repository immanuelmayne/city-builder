// Neighbours & trade test:  node tests/trade.mjs
import { boot, buildTestCity, runDays, put } from './harness.mjs';
const { G, errors, flush } = boot();
const fail = m => { console.error('FAIL:', m); if (errors.length) console.error(errors.slice(0, 5).join('\n---\n')); process.exit(1); };
G.newCity({ name: 'Trade', seed: 9 }); flush();
const c = buildTestCity(G); runDays(G, 150); flush();
const T = G.trade, towns = G.ext.trade.towns;
if (towns.length !== 3 || new Set(towns.map(t => t.name)).size !== 3) fail('towns');
// lots of spare power and water
G.money += 1e6;
for (let k = 0; k < 4; k++) { put(G, 'power', c - 9 + k, c + 9); put(G, 'water', c + 9 - k, c + 9); }
G.recompute();
const sp = T.spare('power'); if (sp < 200) fail('spare power ' + sp);
const pSup = G.S.pSup;
if (!T.sign(towns[0].name, 'sell', 'power', 100)) fail('sell power');
if (G.S.pSup !== pSup - 100) fail('selling did not lower supply');
if (!T.sign(towns[1].name, 'sell', 'water', 50)) fail('sell water');
if (T.sign(towns[2].name, 'sell', 'power', 100000)) fail('oversold');
const mi = T.monthlyIncome(); if (mi <= 0) fail('no monthly income');
// buying is a one-time payment and lasts a year
G.money = 50000; const price = T.buyPrice(towns[2], 'power', 200);
if (!T.sign(towns[2].name, 'buy', 'power', 200)) fail('buy');
if (G.money !== 50000 - price) fail('buy price not paid once');
G.recompute(); if (G.S.pSup !== pSup - 100 + 200) fail('buying did not add supply');
if (G.filter('expenses', 0) !== 0) fail('trade added monthly expenses');
// offers
G.ext.trade.offer = null; const o = T.makeOffer(true); if (!o) fail('no offer made');
const n = G.ext.trade.deals.length; T.accept(); if (G.ext.trade.deals.length !== n + 1) fail('offer not accepted');
if (T.makeOffer(true)) { T.decline(); if (G.ext.trade.offer) fail('decline'); }
const sid = G.ext.trade.deals.find(d => d.kind === 'sell').id; if (!T.cancel(sid)) fail('cancel');
T.open();
G.save(); G.loadData(G.loadSave()); flush();
if (!G.ext.trade.deals.length) fail('deals not saved');
const m1 = G.money;
runDays(G, 400); flush(); // the bought year runs out
if (G.ext.trade.deals.some(d => d.kind === 'buy')) fail('buy deal did not expire');
if (G.money < m1) fail('money went down by itself');
T.open();
if (errors.length) fail(errors.length + ' errors');
console.log(`OK  trade: ${towns.map(t => t.flag + ' ' + t.name).join(', ')}; sold for $${mi}/mo, bought 200 power for $${price}`);
