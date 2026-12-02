// Budget test:  node tests/budget.mjs
import { boot, buildTestCity, runDays } from './harness.mjs';
const { G, errors, flush } = boot();
const fail = m => { console.error('FAIL:', m); if (errors.length) console.error(errors.slice(0, 5).join('\n---\n')); process.exit(1); };
G.newCity({ name: 'Bud', seed: 5 }); flush();
buildTestCity(G); runDays(G, 240); flush();
const B = G.budget;
// tax split
B.setTax('R', 15); B.setTax('C', 3); B.setTax('I', 6);
if (G.tax !== 8) fail('G.tax is not the average: ' + G.tax);
const p = B.parts(), base = (G.S.pop * 4 + (G.S.cj + G.S.ij) * 3) * G.tax / 100;
const extra = (G.trade ? G.trade.monthlyIncome() : 0);
const inc = G.filter('income', base);
if (Math.abs(inc - extra - (p.R + p.C + p.I)) > 1) fail(`income split wrong ${inc} vs ${p.R + p.C + p.I}`);
// the core's tax buttons move all three
G.tax = 9; G.recompute();
if (B.rate('R') !== 16 || B.rate('C') !== 4 || B.rate('I') !== 7) fail('tax buttons did not shift rates ' + [B.rate('R'), B.rate('C'), B.rate('I')]);
// no loans, and money never goes down unless the player buys something
if (B.borrow || B.repay || B.LOANS) fail('loans still exist');
B.open();
let prev = G.money;
for (let d = 0; d < 180; d++) { G.simDay(); if (G.money < prev) fail('money went down without buying: ' + prev + ' -> ' + G.money); prev = G.money; }
// a purchase is logged as spending
G.money += 1e4; G.spend(500, '🧪 Test purchase');
if (!Object.keys(G.ext.budget.spent).length) fail('purchase not logged as spending');
B.open(); runDays(G, 400); B.open(); flush();
if (G.ext.budget.hist.length !== 12) fail('history length ' + G.ext.budget.hist.length);
G.save(); G.loadData(G.loadSave()); flush();
if (B.rate('R') !== G.ext.budget.tax.R || G.ext.budget.hist.length !== 12) fail('budget not saved');
if (errors.length) fail(errors.length + ' errors');
console.log('OK  budget: tax split, no loans, money never drops, spending log, 12-month history, save/load');
