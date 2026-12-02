// Achievements: badge list, unlocking, feature badges (transit / trade / challenges), saving.  node tests/achievements.mjs
import { boot, clearArea, put, runDays } from './harness.mjs';

const { G, errors, flush } = boot();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error('FAIL:', msg); } else console.log('ok  ', msg); };

G.newCity({ name: 'Badges', seed: 3, size: 32 }); flush();
ok(G.badges.length >= 20, `${G.badges.length} badges`);
ok(!G.badges.some(b => /disaster|fire|quake|flood|storm/i.test(b.id + ' ' + b.name)), 'no disaster or fire badges');
ok(Object.keys(G.ext.achievements.got).length === 0, 'fresh city has no badges');
ok(G.ext.achievements.start === G.START_DAY, `founding day remembered (${G.ext.achievements.start})`);
if (G.transit) ok(G.badges.some(b => b.id === 'bus'), 'bus badge added because transit exists');
if (G.trade) ok(G.badges.some(b => b.id === 'trader'), 'trader badge added because trade exists');
if (G.scenarios) ok(G.badges.some(b => b.id === 'star'), 'challenge badge added because challenges exist');

// first road: toast + reward
clearArea(G, 2, 2, 20, 20);
const m0 = G.money;
put(G, 'road', 5, 5); flush();
ok(G.ext.achievements.got.road != null, 'First Road unlocked right after building');
ok(G.money === m0 - 10 + G.badges.find(b => b.id === 'road').reward, `road badge gave its reward (money ${m0} -> ${G.money})`);

// seasons: counted from the founding day, not day 0
G.day = G.START_DAY + 300; runDays(G, 1); flush();
ok(G.ext.achievements.got.seasons == null, 'All Four Seasons not yet after 300 days');
G.day = G.START_DAY + 365; runDays(G, 1); flush();
ok(G.ext.achievements.got.seasons != null, 'All Four Seasons after a whole year');

// feature badges
if (G.transit && G.buildings.busstop) {
  for (let x = 4; x < 16; x++) put(G, 'road', x, 8);
  put(G, 'busstop', 6, 9); put(G, 'busstop', 13, 9); flush(); runDays(G, 1); flush();
  ok(G.ext.achievements.got.bus != null, 'First Bus Route unlocked with two stops');
}
if (G.trade) {
  G.ext.trade.deals.push({ id: 99, town: 'Test', kind: 'sell', res: 'power', amt: 1, price: 0 });
  runDays(G, 1); flush();
  ok(G.ext.achievements.got.trader != null, 'Trader unlocked with a deal');
  G.ext.trade.deals.pop();
}
if (G.scenarios) {
  G.emit('scenarioDone', 'parks', 3, true); flush();
  ok(G.ext.achievements.got.star != null && G.ext.achievements.got.stars3 != null, 'Challenge Star + Super Star from scenarioDone');
}

// the window
G.openBadges(); const html = G.$('m-badges').querySelector ? G.$('m-badges') : null;
ok(!!html, 'badge window opens');

// money never goes down by itself while the game runs
let dropped = 0, last = G.money;
for (let d = 0; d < 40; d++) { runDays(G, 1, 99); if (G.money < last) dropped++; last = G.money; }
ok(dropped === 0, 'money never goes down automatically');

// save / load
const n = Object.keys(G.ext.achievements.got).length;
G.save(); G.loadData(G.loadSave()); flush();
ok(Object.keys(G.ext.achievements.got).length === n && G.ext.achievements.start === G.START_DAY, 'badges and founding day saved');
const m1 = G.money; ok(!G.unlockBadge('road') && G.money === m1, 'no badge twice');

flush();
if (errors.length) { fails++; console.error(errors.slice(0, 8).join('\n---\n')); }
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
