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
ok(r.error === 'missing' && /isn't on this device yet/.test(r.msg) && /sign-in code/.test(r.msg), 'unknown name: not-on-this-device message');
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

// ---------- a full device, then the account gets its 📬 inbox and a setting before there is room again ----------
{
  const F = boot(); F.flush();
  F.G.newCity({ name: 'Waittown', seed: 6, size: 32 }); F.flush(); F.G.save();
  F.store.set('city-builder-sound', 'fx');
  F.G.playing = false; F.G.cityId = null;
  const lsx = F.window.localStorage, set = lsx.setItem;
  lsx.setItem = (k, v) => { if (k.startsWith('city-builder-acct-')) throw new Error('QuotaExceededError'); return set(k, v); };
  const wa = (await F.G.accounts.create({ name: 'Wes' })).acct;
  lsx.setItem = set;
  ok(!wa.moved, 'device full: nothing moved yet');
  const p = 'city-builder-acct-' + wa.id + ':';
  F.store.set(p + 'city-builder-inbox', '[]'); // the welcome message got saved once a little room came back
  F.store.set(p + 'city-builder-sound', 'off'); // and a setting picked while it waited
  ok(await F.G.accounts.signIn(wa.id), 'Wes signs in');
  ok(F.G.cities().some(c => c.name === 'Waittown'), 'old saves still move in when the account only has its inbox and settings');
  ok(F.store.get(p + 'city-builder-sound') === 'off', 'the setting the account picked is not written over');
  ok(F.errors.length === 0, 'no errors (inbox before the move)');
}

// ---------- Esc can't close the account page before someone signs in or picks guest ----------
{
  const E = boot(); E.flush();
  const scr = E.G.$('acctScreen');
  E.window.getComputedStyle = () => ({ zIndex: '15' });
  E.window.document.querySelectorAll = sel => (sel === '.modal:not(#start), #cityDrawer' ? [scr] : []);
  const esc = () => (E.listeners.keydown || []).forEach(f => f({ key: 'Escape', target: { tagName: 'BODY' }, preventDefault() {}, stopPropagation() {} }));
  ok(scr.hidden === false, 'account page is shown when the game opens');
  esc();
  ok(scr.hidden === false, 'Esc does not close the account page before a choice');
  E.G.accounts.signInGuest();
  scr.hidden = false; esc();
  ok(scr.hidden === true, 'after a choice, Esc closes the account page again');
  ok(E.errors.length === 0, 'no errors (Esc)');
}

// ---------- ✨ Sign up and 🔑 Sign in are different pages; Sign in is right under Sign up ----------
{
  const S = boot(); web(S.window); S.flush();
  const SA = S.G.accounts;
  let p = SA.page();
  ok(p.view === 'pick' && !p.hidden, 'start: Who\'s playing? page');
  const iUp = p.html.indexOf('data-act="new">✨ Sign up'), iIn = p.html.indexOf('data-act="signin">🔑 Sign in'), iGuest = p.html.indexOf('data-act="guest"');
  ok(iUp > 0 && iIn > iUp && iGuest > iIn, 'buttons in order: ✨ Sign up, then 🔑 Sign in under it, then guest');
  ok(!/Make an account/.test(p.html), '"Make an account" renamed to Sign up');
  await SA.press('new'); p = SA.page();
  ok(p.view === 'form' && /<h2>✨ Sign up<\/h2>/.test(p.html) && /data-act="save">✨ Sign up/.test(p.html), 'Sign up page has its own title');
  await SA.press('back');
  await SA.press('signin'); p = SA.page();
  ok(p.view === 'signin' && /<h2>🔑 Sign in<\/h2>/.test(p.html) && !/Sign up<\/h2>/.test(p.html), 'Sign in page has its own title');
  ok(/acSName/.test(p.html) && /id="acPaste"/.test(p.html) && /data-act="paste"/.test(p.html) && /Sign in from another device/.test(p.html),
    'Sign in page: type your name + paste a sign-in code from another device');
  await SA.press('back');
  const t1 = (await SA.create({ name: 'Tia', avatar: '🐼', color: '#3ee0c5' })).acct;
  await SA.create({ name: 'Leo', avatar: '🦁', color: '#ff9f43', code: '8642' });
  SA.show(); p = SA.page();
  ok(!/Tia|Leo/.test(p.html) && !/data-act="pick"/.test(p.html) && !/acGrid|acCard/.test(p.html), 'start page never lists the saved accounts');
  const jUp = p.html.indexOf('data-act="new">✨ Sign up'), jIn = p.html.indexOf('data-act="signin">🔑 Sign in'), jGuest = p.html.indexOf('data-act="guest">🎮 Play as guest');
  ok(jUp > 0 && jIn > jUp && jGuest > jIn, 'with accounts saved: still just Sign up, Sign in under it, then guest');
  await SA.press('signin'); p = SA.page();
  ok(!/Tia|Leo/.test(p.html) && !/data-act="pick"/.test(p.html) && !/acGrid|acCard/.test(p.html), 'Sign in page does not list the saved accounts');
  ok(/id="acSName"[^>]*autocomplete="off"/.test(p.html), 'name box: just typing, no autocomplete');
  r = await SA.signInByName('tia');
  ok(r.acct && S.G.acct.id === t1.id, 'sign in by typing the name');
  SA.signOut();
  r = await SA.signInByName('Leo', '');
  ok(r.error === 'code' && !S.G.acct, 'typed name with a secret code asks for the code');
  r = await SA.signInByName('Leo', '8642');
  ok(r.acct && S.G.acct.name === 'Leo', 'sign in by typing name + secret code');
  SA.signOut();
  ok(SA.inbox().length === 0 && SA.unread() === 0, 'guests have no inbox');

  // ---------- 📬 Inbox: account messages only (not game toasts); unread count on the corner badge ----------
  const u1 = (await SA.create({ name: 'Uma', avatar: '🦊', color: '#ff9f43', code: '2468' })).acct;
  const u2 = (await SA.create({ name: 'Vic', avatar: '🐶', color: '#5ec8ff' })).acct;
  await SA.signIn(u1.id, '2468');
  let n = SA.inbox();
  ok(n.length === 2 && n[0].s === '✨ Welcome to City Builder' && n[1].s === '🔑 Your sign-in code', `sign up sends welcome + sign-in code messages (${n.map(x => x.s)})`);
  ok(n.every(m => m.f === 'City Builder Team' && !m.r && m.t > 0), 'from the City Builder Team, unread, with a time');
  ok(/sign-in code/.test(n[0].b) && /Sign in/.test(n[0].b), 'welcome message explains the sign-in code');
  ok(!/#acct=/.test(S.store.get(S.G.key('city-builder-inbox'))), 'the stored code message holds no code (made fresh when opened)');
  S.G.toast('🏆 Badge unlocked: First road!', 'good');
  S.G.toast(`👋 Hi ${u1.avatar} Uma!`, 'good');
  S.G.fail('🚫 You can\'t build there');
  ok(SA.inbox().length === 2 && !SA.inbox().some(m => /Badge unlocked|build there|Hi 🦊/.test(m.s + m.b)), 'game toasts and greetings do not go into the inbox');
  ok(SA.unread() === 2, 'two unread');
  ok(/class="acDot"[^>]*>2</.test(S.G.$('acctBadge').innerHTML), 'unread count on the corner badge');
  ok(S.G.$('top').children[0].id === 'acctBadge', 'badge is the first thing in the top bar (top-left corner)');
  await SA.signIn(u2.id);
  ok(SA.inbox().length === 2 && SA.inbox().every(m => !/Uma/.test(m.b)), "Vic has his own inbox, not Uma's");
  for (let k = 0; k < 60; k++) await SA.sendCode();
  ok(SA.inbox().length === 50 && SA.inbox()[0].s === '🔑 Your sign-in code', 'inbox capped at 50, newest first');
  ok(SA.deleteMail(SA.inbox()[0].id) && SA.inbox().length === 49, 'a message can be deleted');
  SA.signOut();
  await SA.signIn(u1.id, '2468');
  ok(SA.inbox().length === 2 && SA.unread() === 2, "Uma's messages are still hers");
  r = await SA.update(u1.id, { name: 'Uma Star' }, '2468');
  ok(SA.inbox()[0].s === '✏️ Account changed' && /Uma Star/.test(SA.inbox()[0].b), 'editing the name sends "Account changed"');
  r = await SA.update(u1.id, { code: '1357' }, '2468');
  ok(SA.inbox()[0].s === '🔒 Secret code changed', 'changing the secret code sends "Secret code changed"');
  r = await SA.update(u1.id, { name: 'Uma', code: '2468' }, '1357');
  ok(SA.inbox().slice(0, 2).map(m => m.s).sort().join() === '✏️ Account changed,🔒 Secret code changed', 'both changes: both messages');
  for (const m of SA.inbox().slice(0, 4)) SA.deleteMail(m.id);
  ok(SA.inbox().length === 2, 'the change messages deleted');

  // ---------- 👤 My account: the inbox, and the sign-in code needs the secret code first ----------
  let shown = ''; const realModal = S.G.ui.modal;
  S.G.ui.modal = (id, title, html) => { if (id === 'acct') shown = title + html; return realModal(id, title, html); };
  SA.openMenu();
  ok(/👤 My account/.test(shown) && /📬 Inbox/.test(shown) && /Send me my sign-in code/.test(shown) && !/Notifications/.test(shown), 'My account shows the inbox and "Send me my sign-in code"');
  ok(/<li class="un">/.test(shown) && /Welcome to City Builder/.test(shown) && /City Builder Team/.test(shown) && /data-a="delmail"/.test(shown), 'inbox list: sender, subject, unread in bold, delete');
  ok(SA.unread() === 2, 'opening My account alone does not mark messages read');
  const welcome = SA.inbox().find(m => m.k === 'welcome'), codeMail = SA.inbox().find(m => m.k === 'code');
  SA.openMail(welcome.id);
  ok(/← Inbox/.test(shown) && /acBody/.test(shown) && /Hi Uma/.test(shown) && SA.unread() === 1, 'tapping a message opens it and marks it read');
  ok(/class="acDot"[^>]*>1</.test(S.G.$('acctBadge').innerHTML), 'badge count goes down');
  SA.openMail(codeMail.id); await new Promise(res => setTimeout(res, 20));
  ok(/acRevealCode/.test(shown) && !/acMoveTxt/.test(shown) && !/#acct=/.test(shown), 'account with a secret code: the code message asks for it first, code hidden');
  r = await SA.revealCode('1111');
  ok(r.error && !r.url && !/acMoveTxt/.test(shown), 'wrong secret code: sign-in code not shown');
  r = await SA.revealCode('2468');
  ok(r.url && r.url.includes('#acct=') && /acMoveTxt/.test(shown) && /data-a="copy"/.test(shown) && /data-a="email"/.test(shown),
    'right secret code: sign-in code shown in the message with Copy and Email');
  ok(/Sign in/.test(shown) && /Paste the code/.test(shown), 'says how to use it on the other device');
  const mail = SA.mailLink(u1, 'hi', r.url);
  ok(mail.startsWith('mailto:?subject=') && mail.includes(encodeURIComponent(r.url)), '✉️ email button opens a mailto: with the sign-in link (no address stored)');
  const umaCode = r.url;
  SA.openMenu();
  r = await SA.sendCode('0000');
  ok(r.error && SA.inbox().filter(m => m.k === 'code').length === 1, 'Send me my sign-in code: wrong secret code sends nothing');
  r = await SA.sendCodeUi('2468');
  ok(r.mail && SA.inbox()[0].k === 'code' && SA.inbox()[0].r && /acMoveTxt/.test(shown), 'Send me my sign-in code: with the secret code it arrives and opens');
  SA.signOut();
  await SA.signIn(u2.id);
  shown = ''; SA.openMenu(); SA.openMail(SA.inbox().find(m => m.k === 'code').id); await new Promise(res => setTimeout(res, 20));
  ok(/acMoveTxt/.test(shown) && !/acRevealCode/.test(shown), 'account with no secret code: the code message shows the code right away');
  SA.signOut();
  S.G.ui.modal = realModal;

  // ---------- 📲 paste the sign-in code on a fresh device (empty storage) ----------
  const F = boot(); web(F.window); F.flush();
  const FA = F.G.accounts;
  ok(FA.list().length === 0, 'fresh device has no accounts');
  r = await FA.signInWithCode('not a code', '2468');
  ok(r.error === '😕 That account link is broken' && !F.G.acct, 'a broken pasted code is refused');
  r = await FA.signInWithCode(umaCode, '0000');
  ok(r.error && !F.G.acct && FA.list().length === 0, 'pasted code + wrong secret code: not signed in');
  r = await FA.signInWithCode(umaCode, '2468');
  ok(r.acct && F.G.acct && F.G.acct.name === 'Uma' && FA.list().length === 1, 'pasted sign-in code + secret code signs in on the new device');
  ok(FA.inbox()[0].s === '🔐 New sign-in' && FA.inbox().some(m => m.k === 'welcome'), 'inbox came along + a "New sign-in" message');
  FA.signOut();
  await FA.press('signin'); F.G.accounts.page();
  await FA.bringIn(umaCode.slice(umaCode.indexOf('#acct=') + 6));
  ok(FA.page().view === 'bring' && /Bring Uma here/.test(FA.page().html) && /acCodeIn/.test(FA.page().html), 'paste on the Sign in page asks for the secret code');
  ok(S.errors.length === 0 && F.errors.length === 0, 'no errors (sign up / sign in / inbox)' + [...S.errors, ...F.errors].join('\n'));
}

ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join('\n') : ''));
console.log(fails ? `\n${fails} FAILED` : '\nall accounts tests passed');
process.exit(fails ? 1 : 0);
