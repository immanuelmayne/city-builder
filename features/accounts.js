// Accounts that live on THIS device (there is no server): a "Who's playing?" page when the game opens with only
// ✨ Sign up (a new account: name, picture, colour, optional 4-digit secret code), 🔑 Sign in right under it, and
// 🎮 Play as guest. No list of saved accounts is shown anywhere: to sign in you type your name (+ secret code), or paste
// a sign-in code from another device. The account badge in the top-left corner opens 👤 My account: the 📬 Inbox
// (Gmail-style messages from the City Builder Team: welcome, your sign-in code, new sign-in, account changed),
// 📨 Send me my sign-in code, and Sign out / Edit / Delete. Each account has its own cities, challenge stars and settings.
//   Storage: 'city-builder-accounts' = [{ id, name, avatar, color, salt, hash, t }]. A secret code is never stored:
//   only a SHA-256 hash of salt + code. Account data lives under 'city-builder-acct-<id>:<normal key>'.
//   Guest play uses the normal (un-prefixed) keys, just like before accounts existed.
//   The first account made takes over any cities saved before accounts existed (nothing is lost).
// For features: G.key(name) -> the localStorage key for the player signed in now (use it for anything saved per player).
//   G.acct = the signed-in account (null = guest). G.emit('account', acct) after signing in / out.
//   G.accounts = { list, create, signIn, signInGuest, signOut, update, remove, checkCode, signInByName, pack, readMove, addMoved,
//     inbox, unread, readMail, deleteMail, sendCode, openMail }
// An account from another device gets here by pasting its sign-in code (a '#acct=' link), opening that link, or a
// .citybuilder file (packed with features/share.js, the secret code is never in it).
// 📬 Inbox: per account under 'city-builder-acct-<id>:city-builder-inbox' = [{ id, t, k, s, b, r }] (newest first, max 50).
//   Only account messages go in it, never game toasts. The "🔑 Your sign-in code" message stores no code: the code is
//   made fresh when it is opened (after the secret code, if the account has one).
// Loaded right after core.js so every feature can use G.key while it loads.
(() => {
'use strict';
const ACC_KEY = 'city-builder-accounts', MOVED_KEY = 'city-builder-accounts-moved';
const prefix = id => 'city-builder-acct-' + id + ':';
const AVATARS = ['😀', '😎', '🤩', '🤖', '👽', '🦊', '🐱', '🐶', '🐼', '🦁', '🐯', '🐸', '🐵', '🦄', '🐲', '🦖', '🐙', '🐧', '🦉', '🐝',
  '🚀', '⚽', '🌟', '🌈', '🍕', '🎮', '🎨', '🏀', '🚒', '👑'];
const COLOURS = ['#ffd23f', '#ff7a7a', '#ff9f43', '#7dff9b', '#3ee0c5', '#5ec8ff', '#c08bff', '#ff6fb5'];
const NAME_MAX = 16;
const ls = () => { try { return window.localStorage || null; } catch (e) { return null; } };
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

G.acct = null;
let picked = false; // true once someone signed in or chose guest
G.key = k => G.acct ? prefix(G.acct.id) + k : k;
function useKeys() { // point the save code at the signed-in player's slots
  G.SAVE_KEY = G.key('city-builder-save-v1');
  G.CITIES_KEY = G.key('city-builder-cities');
  G.cityKey = id => G.key('city-builder-city-' + id);
  G.RUNS_KEY = G.key('city-builder-runs'); // challenge runs: kept apart from the cities (js/core.js)
  G.runKey = id => G.key('city-builder-run-' + id);
  G.RUNS_MOVED_KEY = G.key('city-builder-runs-moved');
  G.lastCityId = null;
}

// ---------- storage ----------
const list = () => { try { const l = JSON.parse(ls().getItem(ACC_KEY)); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
const writeList = l => { try { ls().setItem(ACC_KEY, JSON.stringify(l)); return true; } catch (e) { return false; } };
const find = id => list().find(a => a.id === id) || null;
const allKeys = () => { const s = ls(), out = []; if (!s) return out; for (let i = 0; i < s.length; i++) out.push(s.key(i)); return out; };
// before accounts: every 'city-builder-...' key belonged to the one player. Hand them to the first account.
// All or nothing: everything is copied first and the old keys are removed only when every copy worked. If the device is
// full, the copies are taken back (the old saves stay playable as guest) and it tries again when that account signs in.
// A key the account already has (a setting it saved while it waited) is never written over: that old key just stays
// as it was, so nothing is lost.
function moveOldSaves(id) {
  const s = ls(); if (!s || s.getItem(MOVED_KEY)) return 0;
  const keys = allKeys().filter(k => k && k.startsWith('city-builder-') && !k.startsWith('city-builder-acct') && !k.startsWith('city-builder-accounts'))
    .filter(k => s.getItem(prefix(id) + k) === null);
  const copied = [];
  try {
    for (const k of keys) { const to = prefix(id) + k; s.setItem(to, s.getItem(k)); copied.push(to); }
    s.setItem(MOVED_KEY, '1');
  } catch (e) {
    for (const k of copied) try { s.removeItem(k); } catch (e2) { }
    return 0;
  }
  for (const k of keys) s.removeItem(k);
  return keys.length;
}
// does this account have cities, challenge runs or a game save of its own? (its 📬 inbox and settings don't count)
const SAVE_PARTS = ['city-builder-cities', 'city-builder-city-', 'city-builder-runs', 'city-builder-run-', 'city-builder-save-v1'];
const hasOwnSaves = id => allKeys().some(k => k && k.startsWith(prefix(id)) && SAVE_PARTS.some(p => k.startsWith(prefix(id) + p)));
const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
const canHash = () => !!(window.crypto && crypto.subtle && window.TextEncoder);
async function hashCode(salt, code) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + code)));
}
const newSalt = () => {
  const b = new Uint8Array(16); if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.random() * 256;
  return hex(b);
};
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const codeOk = c => /^\d{4}$/.test(String(c || ''));
function nameError(name, skipId) {
  name = String(name || '').trim();
  if (!name) return '✏️ Type a name first';
  if (G.badName(name)) return '🚫 Invalid Name';
  if (list().some(a => a.id !== skipId && a.name.toLowerCase() === name.toLowerCase())) return '👯 Someone here already has that name';
  return '';
}

// ---------- the account API (also used by tests) ----------
let tries = 0, lockUntil = 0;
const LOCKED = () => `⏳ Too many tries. Wait ${A.locked()} seconds.`;
const A = G.accounts = {
  AVATARS, COLOURS, list, find, canHash, nameError,
  async checkCode(acct, code) {
    if (!acct || !acct.hash) return true;
    if (!codeOk(code) || !canHash()) return false;
    return (await hashCode(acct.salt, code)) === acct.hash;
  },
  // checkCode that counts wrong guesses: 5 wrong -> wait 30 seconds (every place that asks for a code uses this)
  async tryCode(acct, code) {
    if (!acct || !acct.hash) return true;
    if (Date.now() < lockUntil) return false;
    if (!(await A.checkCode(acct, code))) { if (++tries >= 5) { tries = 0; lockUntil = Date.now() + 30000; } return false; }
    tries = 0; return true;
  },
  // -> { acct } or { error }
  async create({ name, avatar, color, code } = {}) {
    name = String(name || '').trim().slice(0, NAME_MAX);
    const err = nameError(name); if (err) return { error: err };
    if (code && !codeOk(code)) return { error: '🔢 The secret code must be 4 numbers' };
    if (code && !canHash()) return { error: '🔒 Secret codes don\'t work on this page' };
    const a = { id: newId(), name, avatar: AVATARS.includes(avatar) ? avatar : AVATARS[0], color: COLOURS.includes(color) ? color : COLOURS[0],
      salt: newSalt(), hash: null, t: Date.now() };
    if (code) a.hash = await hashCode(a.salt, code);
    if (!writeList([...list(), a])) return { error: '💾 There is no room to save on this device' };
    const first = list()[0].id === a.id;
    if (first) a.moved = moveOldSaves(a.id);
    addMail(a, 'code'); addMail(a, 'welcome'); // 📬 welcome on top, the sign-in code under it
    return { acct: a };
  },
  // -> true when signed in (wrong code -> false)
  async signIn(id, code) {
    const a = find(id); if (!a) return false;
    if (!(await A.tryCode(a, code))) return false;
    setAcct(a); return true;
  },
  locked: () => Math.max(0, Math.ceil((lockUntil - Date.now()) / 1000)),
  // true while the "Who's playing?" choice is still owed: Esc must not close the account page then (js/ui.js)
  mustPick: () => !picked && !G.viewOnly,
  signInGuest() { setAcct(null); },
  signOut() {
    if (G.playing && !G.viewOnly) G.save();
    G.playing = false; G.cityId = null;
    setAcct(null);
  },
  // changes: { name, avatar, color, code } - code undefined = keep, null/'' = remove, '1234' = new. Needs the old code.
  async update(id, changes, oldCode) {
    const a = find(id); if (!a) return { error: '😕 That account is gone' };
    if (!(await A.tryCode(a, oldCode))) return { error: A.locked() ? LOCKED() : '❌ Wrong secret code' };
    const n = Object.assign({}, a);
    if (changes.name !== undefined) {
      n.name = String(changes.name).trim().slice(0, NAME_MAX);
      const err = nameError(n.name, id); if (err) return { error: err };
    }
    if (AVATARS.includes(changes.avatar)) n.avatar = changes.avatar;
    if (COLOURS.includes(changes.color)) n.color = changes.color;
    if (changes.code === null || changes.code === '') n.hash = null;
    else if (changes.code !== undefined) {
      if (!codeOk(changes.code)) return { error: '🔢 The secret code must be 4 numbers' };
      if (!canHash()) return { error: '🔒 Secret codes don\'t work on this page' };
      n.salt = newSalt(); n.hash = await hashCode(n.salt, changes.code);
    }
    n.e = Date.now(); // last edited: when an account is moved between devices, the newer copy wins
    if (!writeList(list().map(x => x.id === id ? n : x))) return { error: '💾 There is no room to save on this device' };
    const what = [];
    if (n.name !== a.name) what.push(`your name is now "${n.name}"`);
    if (n.avatar !== a.avatar) what.push(`new picture ${n.avatar}`);
    if (n.color !== a.color) what.push('new colour');
    if (what.length) addMail(n, 'changed', what);
    if (n.hash !== a.hash) addMail(n, 'secret', !n.hash ? 'removed' : a.hash ? 'changed' : 'added');
    if (G.acct && G.acct.id === id) { G.acct = n; G.emit('accountChanged', n); }
    return { acct: n };
  },
  // deletes the account and only that account's cities and settings
  async remove(id, oldCode) {
    const a = find(id); if (!a) return { error: '😕 That account is gone' };
    if (!(await A.tryCode(a, oldCode))) return { error: A.locked() ? LOCKED() : '❌ Wrong secret code' };
    if (G.acct && G.acct.id === id) { G.playing = false; G.cityId = null; setAcct(null); }
    const s = ls();
    for (const k of allKeys()) if (k && k.startsWith(prefix(id))) s.removeItem(k);
    writeList(list().filter(x => x.id !== id));
    return { ok: true };
  },
  findByName,
  // sign in by typing a name (+ code). -> { acct } or { error, msg }; error = 'name' | 'missing' | 'code' | 'locked' | 'wrong'
  async signInByName(name, code) {
    if (!String(name || '').trim()) return { error: 'name', msg: '✏️ Type your name first' };
    const a = findByName(name);
    if (!a) return { error: 'missing', msg: NOT_HERE };
    if (a.hash && !String(code || '').trim()) return { error: 'code', msg: '🔒 That account has a secret code. Type it in the code box too.' };
    if (a.hash && A.locked()) return { error: 'locked', msg: `⏳ Too many tries. Wait ${A.locked()} seconds.` };
    if (!(await A.signIn(a.id, code))) return { error: A.locked() ? 'locked' : 'wrong', msg: A.locked() ? `⏳ Too many tries. Wait ${A.locked()} seconds.` : '❌ That\'s not the code. Try again!' };
    return { acct: G.acct };
  },
  // ---- moving an account to another device (there is no server, so the account travels in a link or a file) ----
  // -> { data, acct } or { error }. data = packed text for '#acct=' links and .citybuilder files. Needs the code.
  async pack(id, code) {
    const a = find(id); if (!a) return { error: '😕 That account is gone' };
    if (!(await A.tryCode(a, code))) return { error: A.locked() ? LOCKED() : '❌ Wrong secret code' };
    if (!G.share || !G.share.encode) return { error: '😕 Moving accounts doesn\'t work on this page' };
    if (G.acct && G.acct.id === id && G.playing && !G.viewOnly) G.save(); // take the newest copy of the city being played
    const keys = {}, p = prefix(id), s = ls();
    for (const k of allKeys()) if (k && k.startsWith(p)) keys[k.slice(p.length)] = s.getItem(k);
    const acct = {}; for (const f of ACCT_FIELDS) if (a[f] !== undefined) acct[f] = a[f]; // salt + hash only: never the code itself
    return { data: await G.share.encode({ k: MOVE_KIND, v: 1, acct, keys }), acct: a };
  },
  moveLink(data) { const loc = window.location || { origin: '', pathname: '/' }; return loc.origin + loc.pathname + '#acct=' + data; },
  // a moved account from a link, the part after '#acct=' or a .citybuilder file -> the checked payload. Throws when broken.
  async readMove(str) {
    str = String(str || '').trim();
    const at = str.indexOf('#acct='); if (at >= 0) str = str.slice(at + 6);
    if (!G.share || !G.share.unpack) throw new Error('no unpacker');
    return checkMove(await G.share.unpack(str));
  },
  // adds a moved account to this device and signs in. Needs its code (if it has one).
  // -> { acct, merged, renamed } or { error }. Never touches other accounts' data.
  async addMoved(m, code) {
    try { m = checkMove(m); } catch (e) { return { error: BROKEN }; }
    const inc = m.acct, old = find(inc.id);
    // an account already on this device is checked with ITS code, not the one in the file (a file could leave the code out)
    if (!(await A.tryCode(old && old.hash ? old : inc, code))) return { error: A.locked() ? LOCKED() : '❌ That\'s not the code. Try again!' };
    const s = ls(); if (!s) return { error: '💾 There is no room to save on this device' };
    let rec, renamed = false;
    const written = [];
    try {
      if (old) { // the same account came back: keep the newer copy of each city, the newer name/picture/code
        mergeKeys(inc.id, m.keys, written);
        rec = Object.assign({}, old);
        if ((inc.e || inc.t || 0) > (old.e || old.t || 0)) {
          for (const f of ['avatar', 'color', 'salt', 'hash', 'e']) rec[f] = inc[f] === undefined ? null : inc[f];
          if (!nameError(inc.name, inc.id)) rec.name = inc.name;
        }
      } else {
        rec = Object.assign({}, inc);
        if (nameError(rec.name)) { rec.name = freeName(rec.name); renamed = true; }
        for (const [k, v] of Object.entries(m.keys)) { s.setItem(prefix(inc.id) + k, v); written.push(prefix(inc.id) + k); }
      }
      rec.used = Date.now();
      if (!writeList(old ? list().map(x => x.id === inc.id ? rec : x) : [...list(), rec])) throw new Error('full');
    } catch (e) {
      if (!old) for (const k of written) try { s.removeItem(k); } catch (e2) { }
      return { error: '💾 There is no room to save on this device' };
    }
    addMail(rec, 'signin');
    setAcct(rec);
    return { acct: rec, merged: !!old, renamed };
  },
  // 📲 sign in from another device: the pasted sign-in code (or the whole link) + the account's secret code
  async signInWithCode(text, code) {
    let m; try { m = await A.readMove(text); } catch (e) { return { error: BROKEN }; }
    return A.addMoved(m, code);
  },
  // ---- 📬 Inbox of the account signed in now (guests have none), newest first ----
  inbox: () => (G.acct ? readInbox(G.acct.id) : []),
  unread: () => A.inbox().filter(m => !m.r).length,
  readMail(id) { if (!G.acct) return; writeInbox(G.acct.id, A.inbox().map(m => m.id === id ? Object.assign(m, { r: 1 }) : m)); },
  deleteMail(id) { if (!G.acct) return false; const l = A.inbox(), k = l.filter(m => m.id !== id); writeInbox(G.acct.id, k); return k.length < l.length; },
  // 📨 Send me my sign-in code: needs the secret code first when the account has one. -> { mail } or { error }
  async sendCode(code) {
    const a = G.acct && find(G.acct.id); if (!a) return { error: '😕 Sign in first' };
    if (!(await A.tryCode(a, code))) return { error: A.locked() ? LOCKED() : '❌ That\'s not the code. Try again!' };
    const m = addMail(a, 'code'); return m ? { mail: m } : { error: '💾 There is no room to save on this device' };
  },
};
const INBOX_KEY = 'city-builder-inbox', INBOX_MAX = 50, FROM = 'City Builder Team';
function readInbox(id) {
  try { const l = JSON.parse(ls().getItem(prefix(id) + INBOX_KEY)); return Array.isArray(l) ? l.filter(m => m && typeof m.s === 'string' && typeof m.id === 'string') : []; }
  catch (e) { return []; }
}
function writeInbox(id, l) {
  try { ls().setItem(prefix(id) + INBOX_KEY, JSON.stringify(l.slice(0, INBOX_MAX))); } catch (e) { return false; }
  drawBadge(); return true;
}
// the messages the City Builder Team sends (only about the account: never game news)
const SIGN = '\n\n— The City Builder Team';
const HOW = '1. Open City Builder on the other phone, tablet or computer.\n2. Tap 🔑 Sign in.\n3. Paste the code under "📲 Sign in from another device".';
const MAILS = {
  welcome: a => ({ s: '✨ Welcome to City Builder', b: `Hi ${a.name}! 🎉\n\nYour account is ready. Your cities, challenge stars and settings are saved in it on this device.\n\n` +
    `🔑 Want to play on another device? You need your sign-in code. It's in the "🔑 Your sign-in code" message in this inbox. Copy it, then:\n${HOW}` +
    (a.hash ? '\n\n🔒 Keep your secret code to yourself. You\'ll type it on the other device too.' : '') + '\n\nHave fun building!' + SIGN }),
  code: a => ({ s: '🔑 Your sign-in code', b: `Here is the sign-in code for ${a.name}. Use it to sign in on another device:\n${HOW}\n\n` +
    'The code is made fresh each time you open this message, so it always brings your newest cities.' +
    (a.hash ? ' 🔒 Your secret code is not in it.' : '\n\n⚠️ Your account has no secret code, so anyone with this code can use it. Only send it to yourself.') + SIGN }),
  signin: a => ({ s: '🔐 New sign-in', b: `${a.name} was just signed in on this device with a sign-in code from another device.\n\n` +
    'If that was you, you\'re all set! If it wasn\'t, add or change your secret code in 👤 My account → ✏️ Edit account.' + SIGN }),
  changed: (a, what) => ({ s: '✏️ Account changed', b: `Your account was changed: ${what.join(', ')}.\n\nIf you didn't do this, check 👤 My account.` + SIGN }),
  secret: (a, how) => ({ s: '🔒 Secret code ' + how, b: { added: 'You added a secret code to your account. You\'ll need it to sign in, edit your account and see your sign-in code.',
    changed: 'Your secret code was changed. Use the new one from now on.',
    removed: 'Your secret code was removed. Anyone on this device can now sign in as ' + a.name + '.' }[how] + SIGN }),
};
function addMail(a, kind, extra) {
  if (!a || !MAILS[kind] || !ls()) return null;
  const m = Object.assign({ id: newId(), t: Date.now(), k: kind, f: FROM, r: 0 }, MAILS[kind](a, extra));
  return writeInbox(a.id, [m, ...readInbox(a.id)]) ? m : null;
}
const NOT_HERE = 'That account isn\'t on this device yet. On the device where you made it, tap your account in the corner ' +
  '→ 📬 Inbox → 🔑 Your sign-in code, copy it, then paste it in the box below.';
const BROKEN = '😕 That account link is broken';
const MOVE_KIND = 'city-builder-account';
const ACCT_FIELDS = ['id', 'name', 'avatar', 'color', 'salt', 'hash', 't', 'e'];
function findByName(name) {
  const n = String(name || '').trim().toLowerCase();
  return n ? list().find(a => String(a.name).toLowerCase() === n) || null : null;
}
function freeName(name) { // "Ava" -> "Ava 2" (or 3, 4, ...) so two different accounts never share a name
  const base = String(name).trim();
  for (let k = 2; k < 1000; k++) {
    const sfx = ' ' + k, n = base.slice(0, NAME_MAX - sfx.length) + sfx;
    if (!nameError(n)) return n;
  }
  return base.slice(0, 10) + ' ' + newId().slice(-4);
}
// moved accounts come from links, so check everything (share.js already removed HTML and __proto__ keys)
function checkMove(m) {
  const bad = () => { throw new Error('broken account'); };
  if (!m || typeof m !== 'object' || m.k !== MOVE_KIND || m.v !== 1) bad();
  const a = m.acct, keys = m.keys;
  if (!a || typeof a !== 'object' || !keys || typeof keys !== 'object' || Array.isArray(keys)) bad();
  if (typeof a.id !== 'string' || !/^[a-z0-9]{4,32}$/.test(a.id)) bad();
  const name = typeof a.name === 'string' ? a.name.trim().slice(0, NAME_MAX) : '';
  if (!name || G.badName(name)) bad();
  const hash = a.hash == null ? null : a.hash;
  if (hash !== null && (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash))) bad();
  if (typeof a.salt !== 'string' || !/^[0-9a-f]{32}$/.test(a.salt)) bad();
  const num = v => (typeof v === 'number' && isFinite(v) && v > 0 ? v : undefined);
  const acct = { id: a.id, name, avatar: AVATARS.includes(a.avatar) ? a.avatar : AVATARS[0], color: COLOURS.includes(a.color) ? a.color : COLOURS[0],
    salt: a.salt, hash, t: num(a.t) || Date.now() };
  if (num(a.e)) acct.e = num(a.e);
  const out = {};
  for (const [k, v] of Object.entries(keys)) {
    if (typeof v !== 'string' || !/^city-builder-[A-Za-z0-9_.-]{1,80}$/.test(k) || k.startsWith('city-builder-acct')) bad();
    out[k] = v;
  }
  return { k: MOVE_KIND, v: 1, acct, keys: out };
}
// the same account arrives again: keep the newer copy of every city and challenge run, the best stars, and this
// device's settings (settings only arrive when this device has none)
function mergeKeys(id, keys, written) {
  const s = ls(), p = prefix(id);
  const J = v => { try { return JSON.parse(v); } catch (e) { return null; } };
  const arr = v => (Array.isArray(v) ? v : []);
  const set = (k, v) => { s.setItem(p + k, v); written.push(p + k); };
  const handled = new Set();
  for (const [listKey, slot] of [['city-builder-cities', 'city-builder-city-'], ['city-builder-runs', 'city-builder-run-']]) {
    if (keys[listKey] == null) continue;
    handled.add(listKey);
    const mine = arr(J(s.getItem(p + listKey))).filter(c => c && typeof c.id === 'string');
    const byId = new Map(mine.map(c => [c.id, c]));
    for (const c of arr(J(keys[listKey]))) {
      if (!c || typeof c.id !== 'string') continue;
      const sk = slot + c.id; handled.add(sk);
      if (typeof keys[sk] !== 'string') continue; // no city data came with it
      const m = byId.get(c.id);
      if (!m || s.getItem(p + sk) == null || (+c.t || 0) > (+m.t || 0)) { set(sk, keys[sk]); byId.set(c.id, c); }
    }
    set(listKey, JSON.stringify([...byId.values()]));
  }
  const BEST = 'city-builder-challenges'; // challenge stars: keep the most stars of each
  if (keys[BEST] != null) {
    handled.add(BEST);
    const a = J(s.getItem(p + BEST)) || {}, b = J(keys[BEST]) || {}, o = {};
    for (const src of [a, b]) if (src && typeof src === 'object') for (const [k, v] of Object.entries(src)) if (typeof v === 'number') o[k] = Math.max(o[k] || 0, v);
    set(BEST, JSON.stringify(o));
  }
  for (const [k, v] of Object.entries(keys)) if (!handled.has(k) && s.getItem(p + k) == null) set(k, v);
}
function setAcct(a) {
  // old saves that could not move to the first account yet (device was full): try again while it has none of its own
  if (a && list()[0] && list()[0].id === a.id && !hasOwnSaves(a.id)) moveOldSaves(a.id);
  G.acct = a || null; picked = true;
  useKeys();
  G.emit('account', G.acct);
}
useKeys();

// ---------- look ----------
G.on('ready', () => {
  const css = document.createElement('style');
  css.textContent = `
#acctScreen { z-index: 15; background: radial-gradient(circle at 50% 20%, #1c2742, #0b1020 75%); }
#acctScreen .card { width: min(520px, 94vw); padding: 20px 20px 18px; }
#acctScreen .acHead { text-align: center; }
#acctScreen .acHead p { margin: 2px 0 14px; font-size: 17px; color: var(--txt); }
.acAv { display: inline-flex; align-items: center; justify-content: center; width: 58px; height: 58px; border-radius: 50%; font-size: 34px;
  background: var(--c, #2a3550); box-shadow: inset 0 0 0 3px rgba(0,0,0,.18); line-height: 1; }
.acAv.big { width: 84px; height: 84px; font-size: 50px; }
.acAv.sm { width: 24px; height: 24px; font-size: 15px; box-shadow: none; }
.acNote { text-align: center; font-size: 12px; margin: 12px 0 0; }
.acLbl { display: block; font-weight: 700; margin: 10px 0 2px; color: var(--txt); }
.acPick { display: grid; grid-template-columns: repeat(auto-fill, minmax(44px, 1fr)); gap: 6px; margin: 6px 0; }
.acPick button { font-size: 24px; padding: 5px 0; border-radius: 12px; }
.acPick.cols button { height: 38px; background: var(--c); border: 3px solid transparent; }
.acPick button.on { border-color: var(--acc); background-color: rgba(255,210,63,.22); }
.acPick.cols button.on { border-color: #fff; background: var(--c); box-shadow: 0 0 0 2px var(--acc); }
.acChips { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
.acChips button { padding: 7px 12px; border-radius: 20px; }
.acErr { color: #ff8a8a; font-weight: 700; font-size: 14px; margin: 2px 2px 6px; min-height: 0; }
.acCode { letter-spacing: 10px; text-align: center; font-size: 24px !important; }
.acRow2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.acRow2 input { margin-bottom: 4px !important; }
body.viewOnly #acctBadge, body.viewOnly #acctStart { display: none !important; }
#acctBadge, #acctStart { display: flex; align-items: center; gap: 6px; padding: 3px 9px 3px 4px; border-radius: 20px; border: 2px solid var(--c, var(--line));
  max-width: 150px; min-height: 36px; position: relative; flex: none; }
#acctBadge .nm, #acctStart .nm { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#acctBadge .acAv.sm, #acctStart .acAv.sm { width: 28px; height: 28px; font-size: 18px; }
#acctStart { margin: -6px 0 6px auto; }
.acDot { position: absolute; top: -5px; right: -5px; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 9px; background: #ff4d4d;
  color: #fff; font: 700 11px/18px system-ui, sans-serif; text-align: center; box-shadow: 0 0 0 2px #161d2e; }
.acSec { border-top: 1px solid var(--line); margin-top: 12px; padding-top: 4px; }
.acSec h3 { margin: 6px 0 6px; font-size: 16px; }
.acRow3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); gap: 6px; }
.acRow3 .big { margin: 0; }
#acPaste { width: 100%; height: 64px; resize: none; font: 12px/1.35 ui-monospace, Consolas, monospace; color: var(--txt); background: #0f1524;
  border: 1px solid var(--line); border-radius: 10px; padding: 8px; word-break: break-all; }
.acInbox { list-style: none; margin: 0 -4px; padding: 0; }
.acInbox li { display: flex; align-items: stretch; border-bottom: 1px solid rgba(255,255,255,.07); min-width: 0; }
.acMail { flex: 1 1 auto; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1px 8px; text-align: left;
  background: none; border: 0; border-radius: 10px; padding: 8px 6px; color: var(--mut); font-weight: 400; }
.acMail:hover { background: rgba(255,255,255,.07); }
.acMail > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.acMail .fr { font-size: 13px; } .acMail small { font-size: 12px; text-align: right; }
.acMail .sj { grid-column: 1 / -1; font-size: 14px; color: var(--txt); } .acMail .pv { grid-column: 1 / -1; font-size: 12px; }
.acInbox li.un .acMail { background: rgba(255,210,63,.07); } .acInbox li.un .fr, .acInbox li.un .sj, .acInbox li.un small { font-weight: 800; color: var(--txt); }
.acInbox li.un .fr::before { content: ''; display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--acc); margin-right: 6px; vertical-align: 1px; }
.acDel { flex: none; width: 40px; background: none; border: 0; font-size: 16px; opacity: .65; padding: 0; } .acDel:hover { opacity: 1; }
.acMsgTop { display: flex; gap: 8px; align-items: center; justify-content: space-between; margin-bottom: 6px; }
.acMsgTop button { padding: 6px 12px; border-radius: 18px; }
.acMsg h3 { margin: 4px 0 8px; font-size: 18px; overflow-wrap: anywhere; }
.acFromRow { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; font-size: 13px; color: var(--mut); min-width: 0; }
.acFromRow .lg { flex: none; width: 34px; height: 34px; border-radius: 50%; background: #2a3550; display: inline-flex; align-items: center; justify-content: center; font-size: 19px; }
.acFromRow b { color: var(--txt); }
.acBody { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 14px; line-height: 1.45; color: var(--txt); margin: 0 0 10px; }
#m-acct .card, #acPaste { scrollbar-width: thin; scrollbar-color: rgba(255,210,63,.45) transparent; }
#m-acct .card::-webkit-scrollbar, #acPaste::-webkit-scrollbar { width: 4px; }
#m-acct .card::-webkit-scrollbar-thumb, #acPaste::-webkit-scrollbar-thumb { background: rgba(255,210,63,.45); border-radius: 4px; }
#m-acct .card { max-height: calc(100vh - 24px); max-height: calc(100dvh - 24px); box-sizing: border-box; overflow-x: hidden; }
.acMe { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
.acMe b { font-size: 20px; }
.acHelp { background: rgba(94,200,255,.12); border: 1px solid rgba(94,200,255,.45); border-radius: 12px; padding: 9px 12px; margin: 4px 0 10px;
  font-size: 14px; line-height: 1.4; color: var(--txt); }
.acHelp[hidden] { display: none; }
.acOr { text-align: center; font-size: 12px; color: var(--mut); margin: 10px 0 2px; }
#acMoveTxt { width: 100%; height: 70px; resize: none; font: 12px/1.35 ui-monospace, Consolas, monospace; color: var(--txt); background: #0f1524;
  border: 1px solid var(--line); border-radius: 10px; padding: 8px; word-break: break-all; user-select: text; -webkit-user-select: text;
  scrollbar-width: thin; scrollbar-color: rgba(255,210,63,.45) transparent; }
#acMoveTxt::-webkit-scrollbar { width: 4px; } #acMoveTxt::-webkit-scrollbar-thumb { background: rgba(255,210,63,.45); border-radius: 4px; }
#acctScreen .card { scrollbar-width: thin; scrollbar-color: rgba(255,210,63,.45) transparent; }
#acctScreen .card::-webkit-scrollbar { width: 4px; } #acctScreen .card::-webkit-scrollbar-thumb { background: rgba(255,210,63,.45); border-radius: 4px; }
#acctScreen .card { box-sizing: border-box; max-height: calc(100vh - 16px); max-height: calc(100dvh - 16px); overflow-y: auto; overflow-x: hidden; }
@media (max-width: 600px) { #acctBadge .nm { display: none; } #acctBadge { padding: 3px; } #acctScreen .card { padding: 16px 14px 14px; }
  .acPick { grid-template-columns: repeat(auto-fill, minmax(40px, 1fr)); } }
`;
  document.head.appendChild(css);

  // the account badge (avatar + name + 🔔 unread count) in the top-left corner of the game, and in the top corner of the
  // start screen: tap it for 👤 My account (sign-in code for another device, notifications, ...)
  const badge = document.createElement('button'); badge.id = 'acctBadge'; badge.title = '👤 My account: sign-in code and notifications';
  badge.onclick = () => openAcctMenu();
  const top = G.$('top'); if (top && top.prepend) top.prepend(badge);
  const chip = document.createElement('button'); chip.id = 'acctStart'; chip.title = badge.title;
  chip.onclick = () => openAcctMenu();
  const sc = G.$('start') && G.$('start').querySelector('.card'); if (sc && sc.prepend) sc.prepend(chip);
  G.ui.menuButton('👤 My account', () => openAcctMenu());

  const scr = document.createElement('div'); scr.id = 'acctScreen'; scr.className = 'modal';
  scr.innerHTML = '<div class="card" id="acctCard"></div>'; scr.hidden = true;
  document.body.appendChild(scr);
  const card = scr.firstElementChild || scr.querySelector('.card');
  card.addEventListener('click', onClick);
  // Enter in a text/code box presses the main button (not on buttons: they already click themselves with Enter)
  card.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target || e.target.tagName !== 'INPUT') return;
    e.preventDefault(); const p = card.querySelector('.big.primary'); if (p) p.click();
  });
  card.addEventListener('input', e => { // code boxes: numbers only; 4 numbers typed on a code page = go
    const t = e.target; if (!t || !t.classList || !t.classList.contains('acCode')) return;
    const v = String(t.value || '').replace(/\D/g, '').slice(0, 4); if (v !== t.value) t.value = v;
    if (v.length === 4 && (ui.view === 'code' || ui.view === 'bring')) { const p = card.querySelector('.big.primary'); if (p) p.click(); }
  });
  card.addEventListener('change', e => { // 📥 Bring my account here: a .citybuilder file
    const t = e.target; if (!t || t.id !== 'acFile' || !t.files || !t.files[0]) return;
    const f = t.files[0]; t.value = '';
    if (f.size > 20e6) { setErr(BROKEN); return; }
    f.text().then(bringIn, () => setErr(BROKEN));
  });
  ui.card = card; ui.scr = scr;
  drawBadge();
});
// The sign-in page comes up with the start screen the first time. A "#see=" share link (features/share.js) opens a
// city to look at instead of the start screen, so it skips the sign-in page; a broken link falls back to it.

G.on('showStart', () => { if (!picked && !G.viewOnly && ui.card) showPick(); });
G.on('account', drawBadge);
G.on('accountChanged', drawBadge);
function drawBadge() {
  const a = G.acct, n = A.unread();
  for (const id of ['acctBadge', 'acctStart']) {
    const b = G.$(id); if (!b) continue;
    b.style.setProperty && b.style.setProperty('--c', a ? a.color : 'rgba(255,255,255,.12)');
    b.innerHTML = `<span class="acAv sm" style="--c:${a ? esc(a.color) : '#2a3550'}">${a ? esc(a.avatar) : '👤'}</span><span class="nm">${a ? esc(a.name) : 'Guest'}</span>` +
      (n ? `<span class="acDot" title="${n} new">${n > 9 ? '9+' : n}</span>` : '');
    if (b.setAttribute) b.setAttribute('aria-label', '👤 My account' + (n ? `, ${n} new message${n === 1 ? '' : 's'} in your inbox` : ''));
  }
}

// ---------- pages ----------
const ui = { card: null, scr: null, view: 'pick', form: null, after: null };
const $c = sel => ui.card && ui.card.querySelector(sel);
function show(html) { ui.card.innerHTML = html; ui.scr.hidden = false; }
function hide() { ui.scr.hidden = true; }
const inGame = () => G.playing;
const av = (a, cls = '') => `<span class="acAv ${cls}" style="--c:${esc(a.color)}">${esc(a.avatar)}</span>`;

function showPick() { // "Who's playing?": only ✨ Sign up / 🔑 Sign in (right under it) / 🎮 guest. No list of accounts.
  ui.view = 'pick'; ui.from = null;
  show(`<div class="acHead"><h1>🏙️ City <span>Builder</span></h1><p>Who's playing?</p></div>` +
    `<button class="big primary" data-act="new">✨ Sign up</button>` +
    `<button class="big" data-act="signin">🔑 Sign in</button>` +
    `<button class="big" data-act="guest">🎮 Play as guest</button>` +
    `<p class="acNote">✨ Sign up = make a new account. 🔑 Sign in = use an account you already have, even one from another device.` +
    `<br>📱 Accounts are saved on this device. No email or passwords, just a name, a picture and (if you want) a secret code. Each account keeps its own cities.</p>`);
}
const CODE_IN = (id, ph) => `<input id="${id}" class="acCode" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" ` +
  `autocomplete="off" enterkeyhint="go" placeholder="${ph}">`;
// 🔑 Sign in: type the name (+ code), or paste a sign-in code from another device. The saved accounts are never listed.
function showSignIn(err = '', name = '') {
  ui.view = 'signin'; ui.from = 'signin';
  show(`<div class="acHead"><h2>🔑 Sign in</h2><p>Welcome back! Type your name.</p></div>` +
    `<label class="acLbl" for="acSName">Your name</label>` +
    `<input id="acSName" maxlength="${NAME_MAX}" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="next" placeholder="Your name" value="${esc(name)}">` +
    `<label class="acLbl" for="acCodeIn">Secret code <small style="color:var(--mut);font-weight:400">(only if your account has one)</small></label>` +
    CODE_IN('acCodeIn', '••••') +
    `<div class="acErr" id="acErr"></div><div class="acHelp" id="acHelp" hidden></div>` +
    `<button class="big primary" data-act="signinGo">🔓 Sign in</button>` +
    `<div class="acSec"><h3>📲 Sign in from another device</h3>` +
    `<label class="acLbl" for="acPaste" style="font-weight:400;font-size:13px">Paste your sign-in code (on the other device: 👤 My account → 📬 Inbox → 🔑 Your sign-in code)</label>` +
    `<textarea id="acPaste" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste the code or link here"></textarea>` +
    `<div class="acErr" id="acPasteErr"></div>` +
    `<button class="big" data-act="paste">📲 Use this code</button>` +
    `<button class="big" data-act="file">📥 I have a file instead</button>` +
    `<input id="acFile" type="file" accept=".citybuilder,text/plain" hidden style="display:none"></div>` +
    `<button class="big" data-act="back">← Back</button>`);
  if (err) signInMsg(err);
  const i = $c(name ? '#acCodeIn' : '#acSName'); if (i && i.focus && window.matchMedia && matchMedia('(pointer: fine)').matches) i.focus();
}
function signInMsg(r) { // r = a message, or { error, msg } from signInByName
  const msg = typeof r === 'string' ? r : r.msg, help = $c('#acHelp');
  if (r && r.error === 'missing' && help) { setErr('🤔 No account called that here'); help.textContent = '📱 ' + msg; help.hidden = false; }
  else { setErr(msg); if (help) help.hidden = true; }
}
function showBring(m, err = '') { // a moved account arrived: confirm with its code, then add + sign in
  ui.view = 'bring'; ui.bring = m;
  const a = m.acct, here = find(a.id);
  show(`<div class="acHead">${av(a, 'big')}<h2>📲 Bring ${esc(a.name)} here?</h2>` +
    `<p>${here ? 'This account is already on this device. Its newest cities will be kept.' : 'This adds the account and its cities to this device.'}</p></div>` +
    (a.hash ? `<label class="acLbl" for="acCodeIn">Type the account's secret code</label>` + CODE_IN('acCodeIn', '••••') : '') +
    `<div class="acErr" id="acErr">${esc(err)}</div>` +
    `<button class="big primary" data-act="bringGo">✅ Add and sign in</button>` +
    `<button class="big" data-act="back">← Back</button>` +
    `<p class="acNote">Other accounts on this device are not changed.</p>`);
  const i = $c('#acCodeIn'); if (i && i.focus) i.focus();
}
async function bringIn(str) { // from an #acct= link or a .citybuilder file
  let m;
  try { m = await A.readMove(str); } catch (e) {
    if (ui.view === 'signin') { const pe = $c('#acPasteErr'); if (pe) pe.textContent = BROKEN + '. Copy the whole code and try again.'; }
    else { showPick(); G.toast(BROKEN, 'bad'); }
    G.sfx && G.sfx('error');
    return false;
  }
  showBring(m); return true;
}
A.showSignIn = showSignIn; A.bringIn = bringIn;
function showCode(a, why) {
  ui.view = 'code'; ui.codeFor = { id: a.id, why };
  const left = A.locked();
  const title = why === 'edit' ? '✏️ Edit ' + esc(a.name) : '🗑️ Delete ' + esc(a.name);
  show(`<div class="acHead">${av(a, 'big')}<h2>${title}</h2>` +
    `<p>Type your secret code</p></div>` + CODE_IN('acCodeIn', '••••') +
    `<div class="acErr" id="acErr">${left ? `⏳ Too many tries. Wait ${left} seconds.` : ''}</div>` +
    `<button class="big primary" data-act="code">🔓 Open</button><button class="big" data-act="back">← Back</button>`);
  const i = $c('#acCodeIn'); if (i && i.focus) i.focus();
}
function showForm(a) { // a = account to edit, or null to make a new one
  ui.view = 'form';
  ui.form = a ? { id: a.id, name: a.name, avatar: a.avatar, color: a.color, hasCode: !!a.hash, codeMode: 'keep', c1: '', c2: '' }
    : { id: null, name: '', avatar: AVATARS[Math.floor(Math.random() * 12)], color: COLOURS[Math.floor(Math.random() * COLOURS.length)], hasCode: false, codeMode: 'none', c1: '', c2: '' };
  drawForm();
  const i = $c('#acName'); if (i && i.focus && window.matchMedia && matchMedia('(pointer: fine)').matches) i.focus();
}
function grab() {
  const f = ui.form, n = $c('#acName'), c1 = $c('#acC1'), c2 = $c('#acC2');
  if (n && typeof n.value === 'string') f.name = n.value;
  if (c1) f.c1 = c1.value || ''; if (c2) f.c2 = c2.value || '';
}
function drawForm(err = '') {
  const f = ui.form, editing = !!f.id;
  const modes = f.hasCode ? [['keep', '🔒 Keep my code'], ['new', '🔁 New code'], ['none', '🔓 No code']] : [['none', '🔓 No code'], ['new', '🔒 Add a code']];
  if (!canHash()) modes.splice(0, modes.length, ['none', '🔓 No code']);
  show(`<div class="acHead">${av(f, 'big')}<h2>${editing ? '✏️ Edit account' : '✨ Sign up'}</h2>` +
    (editing ? '' : `<p>Make a new account. Already have one? <button type="button" data-act="signin" style="padding:2px 8px">🔑 Sign in</button></p>`) + `</div>` +
    `<label class="acLbl" for="acName">Your name</label>` +
    `<input id="acName" maxlength="${NAME_MAX}" autocomplete="off" placeholder="Your name" value="${esc(f.name)}">` +
    `<div class="acErr" id="acErr">${esc(err)}</div>` +
    `<span class="acLbl">Pick a picture</span><div class="acPick">` +
    AVATARS.map(x => `<button type="button" data-av="${x}" class="${x === f.avatar ? 'on' : ''}">${x}</button>`).join('') + `</div>` +
    `<span class="acLbl">Pick a colour</span><div class="acPick cols">` +
    COLOURS.map(c => `<button type="button" data-col="${c}" style="--c:${c}" class="${c === f.color ? 'on' : ''}" title="${c}"></button>`).join('') + `</div>` +
    `<span class="acLbl">Secret code <small style="color:var(--mut);font-weight:400">(optional, 4 numbers)</small></span>` +
    `<div class="acChips">` + modes.map(([m, l]) => `<button type="button" data-cm="${m}" class="${f.codeMode === m ? 'on' : ''}">${l}</button>`).join('') + `</div>` +
    (f.codeMode === 'new' ? `<div class="acRow2">` +
      `<input id="acC1" class="acCode" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="code" value="${esc(f.c1)}">` +
      `<input id="acC2" class="acCode" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="again" value="${esc(f.c2)}">` +
      `</div><p style="font-size:12px;margin:2px 0 6px">Pick something easy to remember. Only you should know it.</p>` : '') +
    `<button class="big primary" data-act="save">${editing ? '✅ Save changes' : '✨ Sign up'}</button>` +
    `<button class="big" data-act="back">← Back</button>`);
}
const setErr = t => { const e = $c('#acErr'); if (e) e.textContent = t; };

async function onClick(e) {
  const b = e.target && e.target.closest && e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (ui.view === 'form' && (d.av || d.col || d.cm)) {
    grab();
    if (d.av) ui.form.avatar = d.av; if (d.col) ui.form.color = d.col;
    if (d.cm) ui.form.codeMode = d.cm;
    drawForm(); return;
  }
  const act = d.act;
  if (act === 'guest') {
    A.signInGuest(); done('👋 Playing as a guest. Your cities are saved on this device.');
  } else if (act === 'signin') {
    ui.after = null; showSignIn();
  } else if (act === 'signinGo') {
    const name = ($c('#acSName') || {}).value || '', code = ($c('#acCodeIn') || {}).value || '';
    const r = await A.signInByName(name, code);
    if (r.error) {
      signInMsg(r);
      if (r.error === 'wrong' || r.error === 'locked') { const i = $c('#acCodeIn'); if (i) { i.value = ''; if (i.focus) i.focus(); } }
      else if (r.error === 'code') { const i = $c('#acCodeIn'); if (i && i.focus) i.focus(); }
      G.sfx && G.sfx('error');
      return;
    }
    writeList(list().map(x => x.id === r.acct.id ? Object.assign(x, { used: Date.now() }) : x));
    done(`👋 Hi ${G.acct.avatar} ${G.acct.name}!`);
  } else if (act === 'paste') { // 📲 a sign-in code pasted from another device -> "Bring X here?" (asks for its secret code)
    const txt = String(($c('#acPaste') || {}).value || '').trim(), pe = $c('#acPasteErr');
    if (!txt) { if (pe) pe.textContent = '📋 Paste your sign-in code in the box first'; G.sfx && G.sfx('error'); return; }
    await bringIn(txt);
  } else if (act === 'file') {
    const f = $c('#acFile'); if (f && f.click) f.click();
  } else if (act === 'bringGo') {
    const m = ui.bring; if (!m) { showPick(); return; }
    const r = await A.addMoved(m, ($c('#acCodeIn') || {}).value || '');
    if (r.error) {
      const i = $c('#acCodeIn'); if (i) { i.value = ''; if (i.focus) i.focus(); }
      setErr(r.error); G.sfx && G.sfx('error'); return;
    }
    ui.bring = null;
    done(`📲 ${r.acct.avatar} ${r.acct.name} is on this device now!` + (r.renamed ? ` (renamed: someone here already had that name)` : ''));
  } else if (act === 'new') {
    ui.after = null; showForm(null);
  } else if (act === 'back') {
    if (ui.after === 'game' && (inGame() || picked)) { hide(); ui.after = null; } // from 👤 My account: back to where you were
    else if (ui.from === 'signin' && ui.view !== 'signin') showSignIn(); else showPick();
  } else if (act === 'code') {
    const code = ($c('#acCodeIn') || {}).value || '', c = ui.codeFor, a = find(c.id);
    if (!a) { showPick(); return; }
    if (A.locked()) { setErr(`⏳ Too many tries. Wait ${A.locked()} seconds.`); return; }
    if (!(await A.tryCode(a, code))) { wrong(); return; }
    ui.oldCode = code;
    if (c.why === 'edit') showForm(a); else askDelete(a);
  } else if (act === 'save') {
    await saveForm();
  }
}
function wrong() {
  const i = $c('#acCodeIn'); if (i) { i.value = ''; if (i.focus) i.focus(); }
  setErr(A.locked() ? `⏳ Too many tries. Wait ${A.locked()} seconds.` : '❌ That\'s not the code. Try again!');
  G.sfx && G.sfx('error');
}
function done(msg) {
  hide(); ui.after = null; ui.oldCode = undefined;
  G.showStart();
  if (msg) G.toast(msg, 'good');
}
async function saveForm() {
  grab();
  const f = ui.form;
  let code;
  if (f.codeMode === 'new') {
    if (!codeOk(f.c1)) { drawForm('🔢 The secret code must be 4 numbers'); return; }
    if (f.c1 !== f.c2) { f.c2 = ''; drawForm('🔁 The two codes are different. Type it again.'); return; }
    code = f.c1;
  } else if (f.codeMode === 'none') code = f.id ? null : undefined;
  const fields = { name: f.name, avatar: f.avatar, color: f.color, code };
  if (!f.id) {
    const r = await A.create(fields);
    if (r.error) { drawForm(r.error); return; }
    await A.signIn(r.acct.id, code);
    done(`🎉 Welcome, ${r.acct.avatar} ${r.acct.name}!` + (r.acct.moved ? ' Your saved cities are in your account.' : '') + ' 📬 Check your inbox (tap your picture in the corner).');
  } else {
    const r = await A.update(f.id, fields, ui.oldCode);
    if (r.error) { drawForm(r.error); return; }
    hide(); ui.oldCode = undefined;
    if (ui.after !== 'game' || !inGame()) G.showStart();
    ui.after = null;
    G.toast('✅ Account saved!', 'good');
  }
}
function askDelete(a) {
  const n = cityCount(a.id);
  G.ui.confirm(`Delete the account <b>${esc(a.name)}</b>${n ? ` and its ${n} cit${n === 1 ? 'y' : 'ies'}` : ''} from this device forever? ` +
    `This can't be undone. Other accounts are not touched.`, async () => {
    const r = await A.remove(a.id, ui.oldCode); ui.oldCode = undefined;
    if (r.error) { G.toast(r.error, 'bad'); return; }
    G.toast(`🗑️ ${a.name}'s account was deleted.`);
    ui.after = null; G.showStart(); showPick();
  }, '🗑️ Delete account');
  if (ui.after === 'game' && inGame()) hide(); else showPick();
}
function cityCount(id) {
  try { const l = JSON.parse(ls().getItem(prefix(id) + 'city-builder-cities')); return Array.isArray(l) ? l.length : 0; } catch (e) { return 0; }
}

// ---------- 👤 My account (tap the badge in the corner) ----------
// Shows the 📬 Inbox (tap a message to open it, 🗑️ to delete it), 📨 Send me my sign-in code, and Sign out / Edit / Delete.
// The "🔑 Your sign-in code" message shows the '#acct=' link: the account and its cities packed up (never the secret
// code), made when the message is opened (after the secret code, when the account has one). It is only kept while
// this window is open.
const reveal = { id: null, url: '', data: '', err: '' };
const mailUi = { open: null, ask: false, err: '' }; // the message open now, the "type your code to send it" box
function when(t, full) {
  const d = new Date(t), now = new Date();
  try {
    if (full) return d.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === now.toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } catch (e) { return d.toISOString().slice(0, 16).replace('T', ' '); }
}
function openAcctMenu() {
  Object.assign(reveal, { id: null, url: '', data: '', err: '' });
  Object.assign(mailUi, { open: null, ask: false, err: '' });
  drawAcct();
}
// -> { url, data } or { error }. Needs the secret code when the account has one.
A.revealCode = async code => {
  const a = G.acct && find(G.acct.id); if (!a) return { error: '😕 Sign in first' };
  let r;
  try { r = await A.pack(a.id, code); } catch (e) { r = { error: '😕 Could not make the code, sorry!' }; }
  if (r.error) { reveal.err = r.error; if (isOpen()) { drawAcct(); G.sfx && G.sfx('error'); } return { error: r.error }; }
  Object.assign(reveal, { id: a.id, url: A.moveLink(r.data), data: r.data, err: '' });
  if (isOpen()) drawAcct();
  return { url: reveal.url, data: r.data };
};
// opens one message (marks it read). The sign-in code message of an account with no secret code makes the code right away.
A.openMail = id => {
  const m = A.inbox().find(x => x.id === id); if (!m) return false;
  A.readMail(id); mailUi.open = id; reveal.err = '';
  drawAcct();
  const a = G.acct && find(G.acct.id);
  if (m.k === 'code' && a && !a.hash && reveal.id !== a.id) A.revealCode();
  return true;
};
A.openMenu = openAcctMenu;
const isOpen = () => { const m = G.$('m-acct'); return !!(m && !m.hidden); };
function codeBlock(a) { // inside the "🔑 Your sign-in code" message
  const nav = window.navigator || {};
  if (reveal.id === a.id && reveal.url) {
    return `<textarea id="acMoveTxt" readonly aria-label="Your sign-in code"></textarea><div class="acRow3">` +
      `<button class="big primary" data-a="copy">📋 Copy</button>` +
      (nav.share ? `<button class="big" data-a="share">📲 Share</button>` : '') +
      `<button class="big" data-a="email">✉️ Email it to me</button></div>` +
      `<button class="big" data-a="file">💾 Save as a file instead</button>`;
  }
  if (a.hash) {
    return `<label class="acLbl" for="acRevealCode">🔒 Type your secret code to see the sign-in code</label>` + CODE_IN('acRevealCode', '••••') +
      `<div class="acErr">${esc(reveal.err)}</div><button class="big primary" data-a="reveal">🔓 Show my sign-in code</button>`;
  }
  return `<p class="acNote">${reveal.err ? esc(reveal.err) : '⏳ Making your code…'}</p>`;
}
function mailView(a, m) {
  return `<div class="acMsgTop"><button data-a="inbox">← Inbox</button><button data-a="delmail" data-id="${esc(m.id)}" title="Delete this message">🗑️ Delete</button></div>` +
    `<div class="acMsg"><h3>${esc(m.s)}</h3><div class="acFromRow"><span class="lg">🏙️</span><span><b>${esc(m.f || FROM)}</b><br>to ${esc(a.name)} · ${esc(when(m.t, true))}</span></div>` +
    `<p class="acBody">${esc(m.b || '')}</p>` + (m.k === 'code' ? codeBlock(a) : '') + `</div>`;
}
function inboxSection(a) {
  const l = A.inbox(), n = l.filter(m => !m.r).length;
  const preview = m => String(m.b || '').replace(/\s+/g, ' ').slice(0, 90);
  return `<div class="acSec"><h3>📬 Inbox${n ? ` <small style="color:var(--acc)">${n} new</small>` : ''}</h3>` + (l.length ? `<ul class="acInbox">` + l.map(m =>
    `<li class="${m.r ? '' : 'un'}"><button class="acMail" data-a="open" data-id="${esc(m.id)}" title="Open: ${esc(m.s)}">` +
    `<span class="fr">${esc(m.f || FROM)}</span><small>${esc(when(m.t))}</small><span class="sj">${esc(m.s)}</span><span class="pv">${esc(preview(m))}</span></button>` +
    `<button class="acDel" data-a="delmail" data-id="${esc(m.id)}" title="Delete" aria-label="Delete ${esc(m.s)}">🗑️</button></li>`).join('') + `</ul>`
    : `<p class="acNote">📭 No messages. Messages about your account (like your sign-in code) come here.</p>`) +
    (mailUi.ask && a.hash
      ? `<label class="acLbl" for="acSendCode">🔒 Type your secret code to get your sign-in code</label>` + CODE_IN('acSendCode', '••••') +
        `<div class="acErr">${esc(mailUi.err)}</div><button class="big primary" data-a="sendGo">📨 Send it</button>`
      : `<button class="big" data-a="send">📨 Send me my sign-in code</button>`) + `</div>`;
}
async function sendCodeUi(code) {
  const r = await A.sendCode(code);
  if (r.error) { mailUi.err = r.error; if (isOpen()) { drawAcct(); G.sfx && G.sfx('error'); } return r; }
  Object.assign(mailUi, { ask: false, err: '' });
  const a = G.acct && find(G.acct.id);
  if (a && a.hash) await A.revealCode(code); // just typed it: the message opens showing the code
  A.openMail(r.mail.id);
  G.toast('📨 Your sign-in code is in your inbox!', 'good');
  return r;
}
A.sendCodeUi = sendCodeUi;
function drawAcct() {
  const a = G.acct && find(G.acct.id);
  const m = a && mailUi.open ? A.inbox().find(x => x.id === mailUi.open) : null;
  if (!m) mailUi.open = null;
  const card = G.ui.modal('acct', m ? '📬 Inbox' : '👤 My account', m ? mailView(a, m) :
    (a ? `<div class="acMe">${av(a, 'big')}<div><b>${esc(a.name)}</b><p style="margin:2px 0 0">${a.hash ? '🔒 Has a secret code' : '🔓 No secret code'}</p></div></div>`
      : `<div class="acMe"><span class="acAv big">👤</span><div><b>Guest</b><p style="margin:2px 0 0">✨ Sign up to keep your own cities and get a 📬 inbox with your sign-in code.</p></div></div>`) +
    (a ? inboxSection(a) : '') +
    `<div class="acSec">` + (a ? `<button class="big" data-a="switch">🚪 Sign out</button>` +
      `<button class="big" data-a="edit">✏️ Edit account</button><button class="big" data-a="del">🗑️ Delete account</button>`
      : `<button class="big primary" data-a="signup">✨ Sign up</button><button class="big" data-a="signin">🔑 Sign in</button>`) +
    `</div><p class="acNote">📱 Accounts are saved on this device. Your 🔑 sign-in code takes it to another device.</p>`);
  if (!card) return;
  const box = card.querySelector && card.querySelector('#acMoveTxt'); if (box && reveal.url) box.value = reveal.url;
  const ci = card.querySelector && (card.querySelector('#acRevealCode') || card.querySelector('#acSendCode'));
  if (ci && ci.focus && window.matchMedia && matchMedia('(pointer: fine)').matches) ci.focus();
  const go = (t, v) => { if (t.id === 'acRevealCode') A.revealCode(v); else sendCodeUi(v); };
  card.oninput = e => { // secret code boxes: numbers only, 4 numbers = go
    const t = e.target; if (!t || (t.id !== 'acRevealCode' && t.id !== 'acSendCode')) return;
    const v = String(t.value || '').replace(/\D/g, '').slice(0, 4); if (v !== t.value) t.value = v;
    if (v.length === 4) go(t, v);
  };
  card.onkeydown = e => { const t = e.target; if (e.key === 'Enter' && t && (t.id === 'acRevealCode' || t.id === 'acSendCode')) { e.preventDefault(); go(t, t.value); } };
  card.onclick = e => {
    const b = e.target && e.target.closest && e.target.closest('button'); if (!b || !b.dataset.a) return;
    const act = b.dataset.a, me = G.acct && find(G.acct.id);
    if (act === 'reveal') { A.revealCode(String((card.querySelector('#acRevealCode') || {}).value || '')); return; }
    if (['copy', 'share', 'email', 'file'].includes(act)) { if (me && reveal.id === me.id) useCode(act, me, card.querySelector('#acMoveTxt')); return; }
    if (act === 'open') { A.openMail(b.dataset.id); return; }
    if (act === 'inbox') { mailUi.open = null; drawAcct(); return; }
    if (act === 'delmail') { A.deleteMail(b.dataset.id); if (mailUi.open === b.dataset.id) mailUi.open = null; drawAcct(); G.toast('🗑️ Message deleted'); return; }
    if (act === 'send') { if (me && me.hash) { Object.assign(mailUi, { ask: true, err: '' }); drawAcct(); } else sendCodeUi(); return; }
    if (act === 'sendGo') { sendCodeUi(String((card.querySelector('#acSendCode') || {}).value || '')); return; }
    G.ui.closeModal('acct'); const menu = G.$('menu'); if (menu) menu.hidden = true;
    if (act === 'switch') { switchAccount(); return; }
    if (act === 'signup' || act === 'signin') { switchAccount(); if (act === 'signup') showForm(null); else showSignIn(); return; }
    if (!me) return;
    ui.after = 'game';
    if (act === 'edit') { if (me.hash) showCode(me, 'edit'); else { ui.oldCode = undefined; showForm(me); } }
    else if (me.hash) showCode(me, 'del'); else { ui.oldCode = undefined; askDelete(me); }
  };
}
function useCode(act, a, box) {
  const nav = window.navigator || {}, url = reveal.url;
  const text = `🔑 My City Builder sign-in code for ${a.name}. On the other device open City Builder → 🔑 Sign in → paste it (or just open this link):`;
  if (act === 'copy') copyLink(url, box).then(ok => { if (!ok) G.toast('✋ Copying is blocked here: select the code in the box and copy it yourself.'); });
  else if (act === 'share') nav.share({ title: a.name + ' · City Builder sign-in code', text, url }).catch(() => {});
  else if (act === 'email') emailCode(a, text, url);
  else saveFile(a, reveal.data);
}
// ✉️ opens the player's own mail app with the code in it (nothing is sent by the game, no email is saved)
const MAIL_MAX = 30000;
const mailLink = A.mailLink = (a, text, url) => 'mailto:?subject=' + encodeURIComponent('My City Builder sign-in code (' + a.name + ')') +
  '&body=' + encodeURIComponent(text + '\n\n' + url + '\n');
function emailCode(a, text, url) {
  const href = mailLink(a, text, url);
  if (href.length > MAIL_MAX) { G.toast('✉️ This code is too big for an email. Use 📋 Copy or 💾 Save as a file.', 'bad'); return false; }
  try { const l = document.createElement('a'); l.href = href; l.rel = 'noopener'; document.body.appendChild(l); l.click(); l.remove(); } catch (e) { return false; }
  return true;
}
async function copyLink(url, box) {
  const msg = '📋 Sign-in code copied! Paste it on your other device: 🔑 Sign in → 📲 Sign in from another device.';
  try { await window.navigator.clipboard.writeText(url); G.toast(msg, 'good'); return true; } catch (e) { }
  try { if (box) { box.focus(); box.select(); if (document.execCommand('copy')) { G.toast(msg, 'good'); return true; } } } catch (e) { }
  return false;
}
const fileName = a => (String(a.name).replace(/[^A-Za-z0-9 _-]/g, '').trim() || 'MyAccount') + '.citybuilder';
function saveFile(a, data) {
  try {
    const blob = new Blob([data], { type: 'text/plain' }), u = URL.createObjectURL(blob), l = document.createElement('a');
    l.href = u; l.download = fileName(a); document.body.appendChild(l); l.click(); l.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
    G.toast(`💾 Saved ${fileName(a)}. On the other device: 🔑 Sign in → 📥 I have a file instead.`, 'good');
  } catch (e) { G.toast('😕 Could not save the file here. Use 📋 Copy instead.', 'bad'); }
}
function switchAccount() {
  const was = G.playing;
  A.signOut();
  if (was) { try { G.genMap(12345, {}); G.recompute(); } catch (e) { } } // don't leave the last player's city showing
  ['cityDrawer', 'menu', 'help'].forEach(id => { const el = G.$(id); if (el) el.hidden = true; });
  ui.after = null;
  G.showStart(); showPick();
}
A.show = showPick; // opens the "Who's playing?" page
// for tests: the page showing now, and pressing one of its buttons
A.page = () => ({ view: ui.view, html: ui.card ? ui.card.innerHTML : '', hidden: !ui.scr || ui.scr.hidden });
A.press = (act, data = {}) => onClick({ target: { closest: () => ({ dataset: Object.assign({ act }, data) }) } });

// opening a "#acct=..." link (the 🔑 sign-in code from 👤 My account) adds that account here
const acctData = () => { const h = (window.location && window.location.hash) || ''; return h.startsWith('#acct=') ? h.slice(6) : null; };
const clearHash = () => { try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) { try { window.location.hash = ''; } catch (e2) { } } };
G.on('startup', () => {
  const d = acctData(); if (d == null) return false;
  clearHash(); // so a reload doesn't bring it in again
  G.showStart();
  if (ui.card) bringIn(d);
  return true;
});
addEventListener('hashchange', () => { if (acctData() != null) { if (G.playing && !G.viewOnly) G.save(); window.location.reload(); } });
})();
