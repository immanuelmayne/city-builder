// Accounts on this device: making accounts, secret codes, separate cities per account, moving old saves, deleting.
//   node tests/accounts.mjs
import { boot, put, clearArea } from './harness.mjs';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error('FAIL:', msg); } else console.log('ok  ', msg); };

// ---------- an old save from before accounts moves into the first account ----------
const { G, errors, flush, store } = boot();
flush();
G.newCity({ name: 'Oldtown', seed: 5, size: 32 }); flush();
G.save(); const oldId = G.cityId;
store.set('city-builder-challenges', JSON.stringify({ green: 3 }));
store.set('city-builder-sound', 'fx');
store.set('city-builder-save-v1', JSON.stringify({ v: 2, cityName: 'Ancient', tiles: [[0]], N: 1, day: 1, money: 5 })); // very old one-city save
G.playing = false; G.cityId = null;
ok(G.acct === null && G.accounts.list().length === 0, 'starts as guest with no accounts');
ok(G.cities().some(c => c.name === 'Oldtown'), 'guest sees the old city');

const A = G.accounts;
const scr = G.$('acctScreen');
ok(scr && scr.hidden === false, 'sign-in page is shown when the game opens');
scr.hidden = true; G.viewOnly = true; G.showStart();
ok(scr.hidden === true, 'looking at a shared #see= city skips the sign-in page');
G.viewOnly = false; G.showStart();
ok(scr.hidden === false, 'sign-in page comes back for the normal start screen');
let r = await A.create({ name: 'Poopy McFart', avatar: '🦊', color: '#7dff9b' });
ok(r.error === '🚫 Invalid Name', `rude name refused (${r.error})`);
r = await A.create({ name: '   ' });
ok(!!r.error, 'empty name refused');
ok(A.list().length === 0, 'no account made by refused names');

r = await A.create({ name: 'Ava', avatar: '🦊', color: '#7dff9b', code: '1234' });
ok(r.acct && r.acct.name === 'Ava', 'Ava made');
const ava = r.acct;
ok(ava.moved > 0, `old saves moved into the first account (${ava.moved} keys)`);
ok(![...store.keys()].some(k => k.startsWith('city-builder-') && !k.startsWith('city-builder-acct') && !k.startsWith('city-builder-accounts')),
  'no old un-owned keys left behind');
const raw = store.get('city-builder-accounts');
ok(!raw.includes('1234'), 'secret code itself is never stored');
ok(/^[0-9a-f]{64}$/.test(ava.hash) && /^[0-9a-f]{32}$/.test(ava.salt), 'only a SHA-256 hash + salt stored');
r = await A.create({ name: 'ava' });
ok(!!r.error, 'duplicate name refused');
r = await A.create({ name: 'Ben', avatar: '🤖', color: '#5ec8ff', code: '12a4' });
ok(!!r.error, 'code that is not 4 numbers refused');
r = await A.create({ name: 'Ben', avatar: '🤖', color: '#5ec8ff' });
const ben = r.acct;
ok(ben && !ben.hash && !ben.moved, 'Ben made with no code, nothing moved to him');

// ---------- secret code ----------
ok(!(await A.signIn(ava.id, '9999')), 'wrong code refused');
ok(G.acct === null, 'still not signed in after wrong code');
ok(!(await A.signIn(ava.id)), 'no code refused');
ok(await A.signIn(ava.id, '1234'), 'right code signs in');
ok(G.acct && G.acct.id === ava.id, 'Ava is signed in');
let mine = G.cities();
ok(mine.some(c => c.name === 'Oldtown') && mine.some(c => c.id === oldId), "Ava owns the old city");
ok(mine.some(c => c.name === 'Ancient'), 'very old one-city save also moved to Ava');
const d = G.loadSave(oldId);
ok(d && d.cityName === 'Oldtown', 'old city still opens');
ok(G.key('city-builder-sound') !== 'city-builder-sound' && store.get(G.key('city-builder-sound')) === 'fx', 'old sound setting kept for Ava');
ok(JSON.parse(store.get(G.key('city-builder-challenges'))).green === 3, 'old challenge stars kept for Ava');

// ---------- each account saves its own city ----------
G.newCity({ name: 'Avaville', seed: 7, size: 32 }); flush();
clearArea(G, 2, 2, 6, 6); G.money += 1000; put(G, 'road', 3, 3); flush(); G.save();
const avaCity = G.cityId;
A.signOut();
ok(G.acct === null && !G.playing && G.cityId === null, 'sign out stops the game');
ok(G.cities().length === 0, 'guest has no cities now (they moved to Ava)');
ok(await A.signIn(ben.id), 'Ben signs in without a code');
ok(G.cities().length === 0, 'Ben starts with no cities');
G.newCity({ name: 'Benton', seed: 8, size: 32 }); flush(); G.save();
const benCity = G.cityId;
ok(G.cities().map(c => c.name).join() === 'Benton', 'Ben only sees Benton');
ok(G.loadSave(avaCity) === null, "Ben can't open Ava's city");
A.signOut();
ok(await A.signIn(ava.id, '1234'), 'back to Ava');
mine = G.cities().map(c => c.name);
ok(mine.includes('Avaville') && !mine.includes('Benton'), `Ava sees her cities, not Ben's (${mine})`);
const av = G.loadSave(avaCity); G.loadData(av); flush();
ok(G.cityName === 'Avaville' && G.map[G.idx(3, 3)].b === 'road', "Ava's road is still there");
A.signOut();
A.signInGuest();
G.newCity({ name: 'Guestburg', seed: 9, size: 32 }); flush(); G.save();
ok(G.cities().map(c => c.name).join() === 'Guestburg', 'guest play works and keeps its own city');
ok(G.CITIES_KEY === 'city-builder-cities', 'guest uses the normal save keys');
A.signOut();

// ---------- edit ----------
r = await A.update(ava.id, { name: 'Ava Star' }, '0000');
ok(r.error && A.find(ava.id).name === 'Ava', 'edit needs the old code');
r = await A.update(ava.id, { name: 'Ava Star', avatar: '🦄', code: '4321' }, '1234');
ok(r.acct && r.acct.name === 'Ava Star' && r.acct.avatar === '🦄', 'rename + new picture');
ok(!(await A.checkCode(A.find(ava.id), '1234')) && (await A.checkCode(A.find(ava.id), '4321')), 'code changed');
r = await A.update(ava.id, { name: 'Stinky' }, '4321');
ok(r.error === '🚫 Invalid Name', 'rude rename refused');
r = await A.update(ava.id, { code: null }, '4321');
ok(r.acct && !r.acct.hash && (await A.signIn(ava.id)), 'code removed: signs in with no code');
A.signOut();

// ---------- delete removes only that account ----------
r = await A.remove(ben.id, '1111');
ok(!r.error, 'Ben (no code) deleted');
ok(!A.find(ben.id) && A.list().length === 1, 'Ben gone from the list');
ok(![...store.keys()].some(k => k.includes(ben.id)), "all of Ben's keys removed");
ok(store.has(`city-builder-acct-${ava.id}:city-builder-city-${avaCity}`), "Ava's city untouched");
ok(store.has('city-builder-cities') && JSON.parse(store.get('city-builder-cities'))[0].name === 'Guestburg', "guest's city untouched");
await A.update(ava.id, { code: '2468' });
r = await A.remove(ava.id, '1357');
ok(r.error && A.find(ava.id), 'delete needs the right code');
await A.signIn(ava.id, '2468');
r = await A.remove(ava.id, '2468');
ok(!r.error && !A.find(ava.id) && G.acct === null, 'signed-in account deleted, back to guest');
ok(![...store.keys()].some(k => k.startsWith('city-builder-acct-')), 'no account data left');

// ---------- a second account made later does not steal the guest's cities ----------
r = await A.create({ name: 'Cleo', avatar: '🐱', color: '#ff6fb5' });
ok(!r.acct.moved, 'old saves only move once');
ok(JSON.parse(store.get('city-builder-cities')).length === 1, 'guest keeps Guestburg');
void benCity;

ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join('\n') : ''));
console.log(fails ? `\n${fails} FAILED` : '\nall accounts tests passed');
process.exit(fails ? 1 : 0);
