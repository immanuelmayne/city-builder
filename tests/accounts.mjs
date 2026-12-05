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

// ---------- 🔑 sign in by typing a name ----------
r = await A.create({ name: 'Dex', avatar: '🤖', color: '#5ec8ff', code: '5555' });
const dex = r.acct;
A.signOut();
r = await A.signInByName('', '');
ok(r.error === 'name', 'sign in needs a name');
r = await A.signInByName('Nobody Here', '1234');
ok(r.error === 'missing' && /isn't on this device yet/.test(r.msg) && /Move to another device/.test(r.msg), 'unknown name: not-on-this-device message');
r = await A.signInByName('dex', '');
ok(r.error === 'code' && G.acct === null, 'account with a code asks for the code');
r = await A.signInByName('  DEX ', '0000');
ok(r.error === 'wrong' && G.acct === null, 'wrong code refused when signing in by name');
r = await A.signInByName('Dex', '5555');
ok(r.acct && G.acct && G.acct.id === dex.id, 'sign in by name (any case, spaces) + code works');
A.signOut();
r = await A.signInByName('cleo');
ok(r.acct && G.acct.name === 'Cleo', 'sign in by name with no code');
A.signOut();

// ---------- 📲 move an account to another device ----------
const web = W => Object.assign(W, { TextEncoder, TextDecoder, CompressionStream, DecompressionStream });
const src = boot(); web(src.window); src.flush();
const SA = src.G.accounts;
r = await SA.create({ name: 'Mia', avatar: '🦄', color: '#ff6fb5', code: '2580' });
const mia = r.acct;
await SA.signIn(mia.id, '2580');
src.G.newCity({ name: 'Miatown', seed: 3, size: 32 }); src.flush(); src.G.save();
const miaCity = src.G.cityId;
src.store.set(src.G.key('city-builder-challenges'), JSON.stringify({ green: 2, river: 1 }));
src.store.set(src.G.key('city-builder-sound'), 'fx');
r = await SA.pack(mia.id, '1111');
ok(r.error && !r.data, 'moving needs the secret code');
r = await SA.pack(mia.id, '2580');
ok(r.data && /^[zgj][A-Za-z0-9_-]+$/.test(r.data), 'account packed into link data');
const packed = r.data, link = SA.moveLink(packed);
ok(link.includes('#acct=' + packed), 'move link uses #acct=');
const unpacked = await SA.readMove(link);
ok(!JSON.stringify(unpacked).includes('2580'), 'the plain secret code is not in the link');
ok(unpacked.acct.hash === mia.hash && unpacked.acct.salt === mia.salt, 'salt + hash travel');
ok(Object.keys(unpacked.keys).every(k => !k.startsWith('city-builder-acct')), 'keys travel without the device prefix');
SA.signOut();

// a fresh device (its own storage) with someone else on it
const dst = boot(); web(dst.window); dst.flush();
const DA = dst.G.accounts;
r = await DA.create({ name: 'Zed', avatar: '🐸', color: '#7dff9b' });
const zed = r.acct;
await DA.signIn(zed.id); dst.G.newCity({ name: 'Zedburg', seed: 4, size: 32 }); dst.flush(); dst.G.save(); DA.signOut();
const zedKeysBefore = [...dst.store.entries()].filter(([k]) => k.startsWith('city-builder-acct-' + zed.id)).map(e => e.join('=')).sort().join('|');
r = await DA.signInByName('Mia', '2580');
ok(r.error === 'missing', 'before moving, Mia is not on the new device');
const m = await DA.readMove(packed);
r = await DA.addMoved(m, '');
ok(r.error && DA.list().length === 1, 'adding a moved account still needs its code');
r = await DA.addMoved(m, '9999');
ok(r.error && !DA.find(mia.id), 'wrong code: not added');
r = await DA.addMoved(m, '2580');
ok(r.acct && r.acct.id === mia.id && !r.merged && !r.renamed && dst.G.acct.id === mia.id, 'moved account added and signed in');
ok(dst.G.cities().some(c => c.id === miaCity && c.name === 'Miatown'), "Mia's city arrived");
ok(dst.G.loadSave(miaCity) && dst.G.loadSave(miaCity).cityName === 'Miatown', "Mia's city opens on the new device");
ok(JSON.parse(dst.store.get(dst.G.key('city-builder-challenges'))).green === 2, "Mia's stars arrived");
ok(dst.store.get(dst.G.key('city-builder-sound')) === 'fx', "Mia's settings arrived");
DA.signOut();
ok(!(await DA.signIn(mia.id, '0000')) && (await DA.signIn(mia.id, '2580')), 'code still required on the new device');
DA.signOut();
r = await DA.signInByName('mia', '2580');
ok(r.acct, 'sign in by name works after moving');
DA.signOut();
const zedKeysAfter = [...dst.store.entries()].filter(([k]) => k.startsWith('city-builder-acct-' + zed.id)).map(e => e.join('=')).sort().join('|');
ok(zedKeysAfter === zedKeysBefore, "other accounts' data untouched");

// ---------- merge: the same account comes again ----------
// on the new device Mia plays Miatown later (newer) and starts a second city
await DA.signIn(mia.id, '2580');
const dd = dst.G.loadSave(miaCity); dst.G.loadData(dd); dst.flush(); dst.G.money = 777; dst.G.save();
dst.G.newCity({ name: 'Newplace', seed: 6, size: 32 }); dst.flush(); dst.G.save();
const newplace = dst.G.cityId;
dst.store.set(dst.G.key('city-builder-challenges'), JSON.stringify({ green: 1, sky: 3 }));
dst.store.set(dst.G.key('city-builder-sound'), 'off');
DA.signOut();
// on the old device Mia makes another city; the old Miatown copy there is older
await new Promise(res => setTimeout(res, 5));
await SA.signIn(mia.id, '2580');
src.G.newCity({ name: 'Oldplace', seed: 9, size: 32 }); src.flush(); src.G.save();
const oldplace = src.G.cityId;
r = await SA.pack(mia.id, '2580');
r = await DA.addMoved(await DA.readMove(r.data), '2580');
ok(r.acct && r.merged && DA.list().filter(a => a.id === mia.id).length === 1, 'same account merged, not doubled');
const names = dst.G.cities().map(c => c.name).sort().join();
ok(names === 'Miatown,Newplace,Oldplace', `merged city list (${names})`);
ok(dst.G.loadSave(miaCity).money === 777, 'the newer copy of Miatown was kept');
ok(dst.G.loadSave(newplace) && dst.G.loadSave(oldplace), 'cities from both devices open');
const stars = JSON.parse(dst.store.get(dst.G.key('city-builder-challenges')));
ok(stars.green === 2 && stars.sky === 3 && stars.river === 1, 'best stars of both kept');
ok(dst.store.get(dst.G.key('city-builder-sound')) === 'off', "this device's settings kept on merge");
DA.signOut();

// ---------- same name, different account -> "Name 2" ----------
const src2 = boot(); web(src2.window); src2.flush();
r = await src2.G.accounts.create({ name: 'Zed', avatar: '🐲', color: '#ff7a7a' });
r = await src2.G.accounts.pack(r.acct.id);
r = await DA.addMoved(await DA.readMove(r.data));
ok(r.acct && r.renamed && r.acct.name === 'Zed 2', `same name, other account renamed (${r.acct && r.acct.name})`);
ok(DA.find(zed.id).name === 'Zed' && DA.list().length === 3, 'the Zed already here is untouched');
DA.signOut();

// ---------- broken links ----------
for (const bad of ['', 'zAAAA', 'j!!', 'hello', packed.slice(0, packed.length >> 1)]) {
  let fine = false; try { await DA.readMove(bad); fine = true; } catch (e) { }
  ok(!fine, 'broken link refused: ' + JSON.stringify(bad.slice(0, 12)));
}
const enc = d => src.G.share.encode(d);
const evilAcct = { id: 'abcd1234', name: '<b>Eve</b>', avatar: '😀', color: '#ffd23f', salt: '0'.repeat(32), hash: null, t: 1 };
let thrown = false;
try { await DA.readMove(await enc({ k: 'city-builder-account', v: 1, acct: evilAcct, keys: { 'city-builder-acct-x:evil': '1' } })); } catch (e) { thrown = true; }
ok(thrown, 'a link that writes into other accounts is refused');
thrown = false; try { await DA.readMove(await enc({ k: 'city-builder-account', v: 1, acct: Object.assign({}, evilAcct, { id: '../x' }), keys: {} })); } catch (e) { thrown = true; }
ok(thrown, 'a link with a strange id is refused');
thrown = false; try { await DA.readMove(await enc({ v: 2, N: 8, tiles: [] })); } catch (e) { thrown = true; }
ok(thrown, 'a city link is not an account link');
const ev = await DA.readMove(await enc({ k: 'city-builder-account', v: 1, acct: evilAcct, keys: JSON.parse('{"city-builder-sound":"fx","__proto__":{"polluted":1}}') }));
ok(ev.acct.name === 'bEve/b' && !/[<>]/.test(ev.acct.name), 'HTML stripped from names');
ok(Object.keys(ev.keys).join() === 'city-builder-sound' && !({}).polluted, '__proto__ keys stripped');
r = await DA.addMoved({ k: 'nope' });
ok(r.error === '😕 That account link is broken', 'bad data -> broken message');
ok(src.errors.length === 0 && dst.errors.length === 0 && src2.errors.length === 0, 'no errors on either device' +
  [...src.errors, ...dst.errors, ...src2.errors].join('\n'));

// ---------- a crafted file can't change an account that is already here without its code ----------
{
  const here = DA.find(mia.id), hashBefore = here.hash;
  const craft = { k: 'city-builder-account', v: 1, keys: {},
    acct: { id: mia.id, name: here.name, avatar: here.avatar, color: here.color, salt: '1'.repeat(32), hash: null, t: 1, e: Date.now() + 1e9 } };
  r = await DA.addMoved(await DA.readMove(await enc(craft)), '');
  ok(r.error && DA.find(mia.id).hash === hashBefore, 'a file with no code cannot take over an account that has one');
  r = await DA.addMoved(await DA.readMove(await enc(craft)), '2580');
  ok(r.acct && r.merged, "with the account's own code the file can be added");
  DA.signOut();
}

// ---------- wrong codes on edit / delete count toward the 30-second wait; failed saves are reported ----------
{
  const L = boot(); web(L.window); L.flush();
  const LA = L.G.accounts;
  const kim = (await LA.create({ name: 'Kim', code: '1357' })).acct;
  for (let k = 0; k < 3; k++) await LA.update(kim.id, { name: 'Kimmy' }, '0000');
  for (let k = 0; k < 2; k++) await LA.remove(kim.id, '0000');
  ok(LA.locked() > 0, 'five wrong codes on edit/delete -> wait');
  r = await LA.update(kim.id, { name: 'Kimmy' }, '1357');
  ok(r.error && /Wait/.test(r.error) && LA.find(kim.id).name === 'Kim', 'even the right code waits while locked');
  const jo = (await LA.create({ name: 'Jo' })).acct, lsx = L.window.localStorage, set = lsx.setItem;
  lsx.setItem = (k, v) => { if (k === 'city-builder-accounts') throw new Error('QuotaExceededError'); return set(k, v); };
  r = await LA.update(jo.id, { name: 'Joanna' });
  lsx.setItem = set;
  ok(r.error && LA.find(jo.id).name === 'Jo', 'an edit that could not be saved says so');
  ok(L.errors.length === 0, 'no errors (lockout device)');
}

// ---------- moving old saves into the first account survives a full device ----------
{
  const F = boot(); F.flush();
  F.G.newCity({ name: 'Fulltown', seed: 4, size: 32 }); F.flush(); F.G.save();
  F.G.playing = false; F.G.cityId = null;
  const oldKeys = [...F.store.keys()].filter(k => k.startsWith('city-builder-') && !k.startsWith('city-builder-acc')).sort();
  const lsx = F.window.localStorage, set = lsx.setItem;
  let room = 1; // only one more key fits
  lsx.setItem = (k, v) => { if (k.startsWith('city-builder-acct-') && room-- <= 0) throw new Error('QuotaExceededError'); return set(k, v); };
  const fa = (await F.G.accounts.create({ name: 'Fay' })).acct;
  ok(!fa.moved && oldKeys.every(k => F.store.has(k)) && ![...F.store.keys()].some(k => k.startsWith('city-builder-acct-')),
    'device full: nothing half-moved, old saves stay as they were');
  F.G.accounts.signInGuest();
  ok(F.G.cities().some(c => c.name === 'Fulltown'), 'guest can still open the old city');
  lsx.setItem = set;
  ok(await F.G.accounts.signIn(fa.id), 'first account signs in');
  ok(F.G.cities().some(c => c.name === 'Fulltown') && !oldKeys.some(k => F.store.has(k)), 'with room again the old saves move on sign-in');
  ok(F.errors.length === 0, 'no errors (full device)');
}

ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join('\n') : ''));
console.log(fails ? `\n${fails} FAILED` : '\nall accounts tests passed');
process.exit(fails ? 1 : 0);
