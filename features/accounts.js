// Accounts that live on THIS device (there is no server): a "Who's playing?" sign-in page when the game opens,
// a make-account page (name, picture, colour, optional 4-digit secret code), and an account button in the top bar
// with Switch / Edit / Delete. Each account has its own cities, challenge stars and settings.
//   Storage: 'city-builder-accounts' = [{ id, name, avatar, color, salt, hash, t }]. A secret code is never stored:
//   only a SHA-256 hash of salt + code. Account data lives under 'city-builder-acct-<id>:<normal key>'.
//   Guest play uses the normal (un-prefixed) keys, just like before accounts existed.
//   The first account made takes over any cities saved before accounts existed (nothing is lost).
// For features: G.key(name) -> the localStorage key for the player signed in now (use it for anything saved per player).
//   G.acct = the signed-in account (null = guest). G.emit('account', acct) after signing in / out.
//   G.accounts = { list, create, signIn, signInGuest, signOut, update, remove, checkCode, signInByName, pack, readMove, addMoved }
// 🔑 Sign in (type your name + code) works for any account on this device. Accounts made on another device get here with
// 📲 Move to another device: a '#acct=' link or a .citybuilder file (packed with features/share.js, code never included).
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
function moveOldSaves(id) {
  const s = ls(); if (!s || s.getItem(MOVED_KEY)) return 0;
  const keys = allKeys().filter(k => k && k.startsWith('city-builder-') && !k.startsWith('city-builder-acct') && !k.startsWith('city-builder-accounts'));
  const copied = [];
  try {
    for (const k of keys) {
      const to = prefix(id) + k;
      if (s.getItem(to) !== null) throw new Error('already there'); // never write over the account's own saves
      s.setItem(to, s.getItem(k)); copied.push(to);
    }
    s.setItem(MOVED_KEY, '1');
  } catch (e) {
    for (const k of copied) try { s.removeItem(k); } catch (e2) { }
    return 0;
  }
  for (const k of keys) s.removeItem(k);
  return keys.length;
}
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
    return { acct: a };
  },
  // -> true when signed in (wrong code -> false)
  async signIn(id, code) {
    const a = find(id); if (!a) return false;
    if (!(await A.tryCode(a, code))) return false;
    setAcct(a); return true;
  },
  locked: () => Math.max(0, Math.ceil((lockUntil - Date.now()) / 1000)),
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
    setAcct(rec);
    return { acct: rec, merged: !!old, renamed };
  },
};
const NOT_HERE = 'That account isn\'t on this device yet. Accounts live on the device where you made them. ' +
  'On that device, use 👤 Account → 📲 Move to another device.';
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
  if (a && list()[0] && list()[0].id === a.id && !allKeys().some(k => k && k.startsWith(prefix(a.id)))) moveOldSaves(a.id);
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
.acGrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 10px; margin-bottom: 8px; }
.acCard { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 14px 6px 10px; border-radius: 16px;
  border: 2px solid var(--c, var(--line)); background: rgba(255,255,255,.05); position: relative; min-width: 0; }
.acCard:hover { background: rgba(255,255,255,.12); transform: translateY(-2px); }
.acCard b { font-size: 15px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.acCard .lk { position: absolute; top: 6px; right: 8px; font-size: 13px; }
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
body.viewOnly #acctBadge { display: none !important; }
#acctBadge { display: flex; align-items: center; gap: 6px; padding: 3px 9px 3px 4px; border-radius: 20px; border: 2px solid var(--c, var(--line)); max-width: 150px; }
#acctBadge .nm { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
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
@media (max-width: 600px) { #acctBadge .nm { display: none; } #acctBadge { padding: 3px; } .acGrid { grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); } }
`;
  document.head.appendChild(css);

  // the top-bar badge (avatar + name) that opens the account window
  const badge = document.createElement('button'); badge.id = 'acctBadge'; badge.title = 'Account';
  badge.onclick = openAcctMenu;
  const top = G.$('top'); if (top && top.prepend) top.prepend(badge);
  G.ui.menuButton('👤 Account', openAcctMenu);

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
  const b = G.$('acctBadge'); if (!b) return;
  const a = G.acct;
  b.style.setProperty && b.style.setProperty('--c', a ? a.color : 'rgba(255,255,255,.12)');
  b.innerHTML = `<span class="acAv sm" style="--c:${a ? a.color : '#2a3550'}">${a ? a.avatar : '👤'}</span><span class="nm">${a ? esc(a.name) : 'Guest'}</span>`;
}

// ---------- pages ----------
const ui = { card: null, scr: null, view: 'pick', form: null, after: null };
const $c = sel => ui.card && ui.card.querySelector(sel);
function show(html) { ui.card.innerHTML = html; ui.scr.hidden = false; }
function hide() { ui.scr.hidden = true; }
const inGame = () => G.playing;
const av = (a, cls = '') => `<span class="acAv ${cls}" style="--c:${esc(a.color)}">${esc(a.avatar)}</span>`;

function showPick() {
  ui.view = 'pick';
  const accts = list().sort((a, b) => (b.used || b.t) - (a.used || a.t));
  show(`<div class="acHead"><h1>🏙️ City <span>Builder</span></h1><p>Who's playing?</p></div>` +
    (accts.length ? `<div class="acGrid">` + accts.map(a =>
      `<button class="acCard" data-act="pick" data-id="${esc(a.id)}" style="--c:${esc(a.color)}" title="Play as ${esc(a.name)}">` +
      `${a.hash ? '<span class="lk" title="Has a secret code">🔒</span>' : ''}${av(a)}<b>${esc(a.name)}</b></button>`).join('') + `</div>` : '') +
    `<button class="big primary" data-act="signin">🔑 Sign in</button>` +
    `<button class="big" data-act="new">➕ Make an account</button>` +
    `<button class="big" data-act="guest">🎮 Play as guest</button>` +
    `<p class="acNote">📱 Accounts are saved on this device. No email or passwords, just a name and a picture.<br>Each account keeps its own cities.` +
    `<br>Made your account on another device? Tap 🔑 Sign in.</p>`);
}
const CODE_IN = (id, ph) => `<input id="${id}" class="acCode" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" ` +
  `autocomplete="off" enterkeyhint="go" placeholder="${ph}">`;
function showSignIn(err = '', name = '') { // type your name (+ code). Works for any account on this device.
  ui.view = 'signin';
  show(`<div class="acHead"><h2>🔑 Sign in</h2><p>Type your account name</p></div>` +
    `<label class="acLbl" for="acSName">Your name</label>` +
    `<input id="acSName" maxlength="${NAME_MAX}" autocomplete="username" autocapitalize="words" enterkeyhint="next" placeholder="Your name" value="${esc(name)}">` +
    `<label class="acLbl" for="acCodeIn">Secret code <small style="color:var(--mut);font-weight:400">(only if your account has one)</small></label>` +
    CODE_IN('acCodeIn', '••••') +
    `<div class="acErr" id="acErr"></div><div class="acHelp" id="acHelp" hidden></div>` +
    `<button class="big primary" data-act="signinGo">🔓 Sign in</button>` +
    `<p class="acOr">Made your account on another device?</p>` +
    `<button class="big" data-act="file">📥 Bring my account here</button>` +
    `<input id="acFile" type="file" accept=".citybuilder,text/plain" hidden style="display:none">` +
    `<button class="big" data-act="back">← Back</button>`);
  if (err) signInMsg(err);
  const i = $c(name ? '#acCodeIn' : '#acSName'); if (i && i.focus) i.focus();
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
    if (ui.view === 'signin') signInMsg(BROKEN); else { showPick(); G.toast(BROKEN, 'bad'); }
    G.sfx && G.sfx('error');
    return false;
  }
  showBring(m); return true;
}
A.showSignIn = showSignIn; A.bringIn = bringIn;
function showCode(a, why) {
  ui.view = 'code'; ui.codeFor = { id: a.id, why };
  const left = A.locked();
  const title = { signin: 'Hi ' + esc(a.name) + '!', edit: '✏️ Edit ' + esc(a.name), move: '📲 Move ' + esc(a.name) }[why] || '🗑️ Delete ' + esc(a.name);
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
  show(`<div class="acHead">${av(f, 'big')}<h2>${editing ? '✏️ Edit account' : '➕ Make an account'}</h2></div>` +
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
    `<button class="big primary" data-act="save">${editing ? '✅ Save changes' : '✅ Make my account'}</button>` +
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
  if (act === 'pick') {
    const a = find(d.id); if (!a) { showPick(); return; }
    if (a.hash) showCode(a, 'signin'); else await finishSignIn(a.id);
  } else if (act === 'guest') {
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
    if (ui.after === 'game' && inGame()) { hide(); ui.after = null; } else showPick();
  } else if (act === 'code') {
    const code = ($c('#acCodeIn') || {}).value || '', c = ui.codeFor, a = find(c.id);
    if (!a) { showPick(); return; }
    if (A.locked()) { setErr(`⏳ Too many tries. Wait ${A.locked()} seconds.`); return; }
    if (c.why === 'signin') { if (!(await finishSignIn(a.id, code))) wrong(); return; }
    if (!(await A.tryCode(a, code))) { wrong(); return; }
    if (c.why === 'move') { await moveAccount(a, code); return; }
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
async function finishSignIn(id, code) {
  if (!(await A.signIn(id, code))) return false;
  writeList(list().map(x => x.id === id ? Object.assign(x, { used: Date.now() }) : x));
  done(`👋 Hi ${G.acct.avatar} ${G.acct.name}!`);
  return true;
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
    done(`🎉 Welcome, ${r.acct.avatar} ${r.acct.name}!` + (r.acct.moved ? ' Your saved cities are in your account.' : ''));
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

// ---------- the account window in the game ----------
function openAcctMenu() {
  const a = G.acct;
  const card = G.ui.modal('acct', '👤 Account',
    (a ? `<div class="acMe">${av(a, 'big')}<div><b>${esc(a.name)}</b><p style="margin:2px 0 0">${a.hash ? '🔒 Has a secret code' : '🔓 No secret code'}</p></div></div>`
      : `<div class="acMe"><span class="acAv big">👤</span><div><b>Guest</b><p style="margin:2px 0 0">Make an account to keep your own cities.</p></div></div>`) +
    `<button class="big primary" data-a="switch">🔄 Switch account / Sign out</button>` +
    (a ? `<button class="big" data-a="move">📲 Move to another device</button>` +
      `<button class="big" data-a="edit">✏️ Edit account</button><button class="big" data-a="del">🗑️ Delete account</button>` : '') +
    `<p class="acNote">📱 Accounts are saved on this device. Use 📲 Move to another device to play on a different phone, tablet or computer.</p>`);
  card.onclick = e => {
    const b = e.target && e.target.closest && e.target.closest('button'); if (!b || !b.dataset.a) return;
    G.ui.closeModal('acct'); G.$('menu').hidden = true;
    const me = G.acct && find(G.acct.id);
    if (b.dataset.a === 'switch') { switchAccount(); return; }
    if (!me) return;
    ui.after = 'game';
    if (b.dataset.a === 'move') { if (me.hash) showCode(me, 'move'); else moveAccount(me); return; }
    if (b.dataset.a === 'edit') { if (me.hash) showCode(me, 'edit'); else { ui.oldCode = undefined; showForm(me); } }
    else if (me.hash) showCode(me, 'del'); else { ui.oldCode = undefined; askDelete(me); }
  };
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

// ---------- 📲 Move to another device ----------
// The account (name, picture, colour, salt + hash of the code) and everything saved under it is packed into a link
// (#acct=...) and a .citybuilder file. On the other device: open the link, or 🔑 Sign in → 📥 Bring my account here.
const fileName = a => (String(a.name).replace(/[^A-Za-z0-9 _-]/g, '').trim() || 'MyAccount') + '.citybuilder';
async function moveAccount(a, code) {
  let r;
  try { r = await A.pack(a.id, code); } catch (e) { r = { error: '😕 Could not pack the account, sorry!' }; }
  if (r.error) { if (ui.view === 'code' && !ui.scr.hidden) { setErr(r.error); G.sfx && G.sfx('error'); } else G.toast(r.error, 'bad'); return false; }
  if (ui.scr) hide();
  ui.after = null;
  const url = A.moveLink(r.data), nav = window.navigator || {};
  const phone = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const text = `📲 Open this on your other device to bring ${a.name}'s City Builder account there.`;
  const card = movePopup(a, url, r.data);
  if (nav.share && phone) { // phones and tablets: the normal "share to..." sheet (the pop-up stays for the file)
    try { await nav.share({ title: a.name + ' · City Builder account', text, url }); return true; } catch (e) { }
  }
  copyLink(url, card && card.querySelector('#acMoveTxt'));
  return true;
}
async function copyLink(url, box) {
  const msg = '📋 Link copied! Open it on your other device.';
  try { await window.navigator.clipboard.writeText(url); G.toast(msg, 'good'); return true; } catch (e) { }
  try { if (box) { box.focus(); box.select(); if (document.execCommand('copy')) { G.toast(msg, 'good'); return true; } } } catch (e) { }
  return false;
}
function saveFile(a, data) {
  try {
    const blob = new Blob([data], { type: 'text/plain' }), u = URL.createObjectURL(blob), l = document.createElement('a');
    l.href = u; l.download = fileName(a); document.body.appendChild(l); l.click(); l.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
    G.toast(`💾 Saved ${fileName(a)}. Send it to your other device.`, 'good');
  } catch (e) { G.toast('😕 Could not save the file here. Use the link instead.', 'bad'); }
}
function movePopup(a, url, data) {
  const nav = window.navigator || {};
  const card = G.ui.modal('acctMove', '📲 Move to another device',
    `<div class="acMe">${av(a)}<div><b>${esc(a.name)}</b><p style="margin:2px 0 0">and all ${esc(a.name)}'s cities, challenges and stars</p></div></div>` +
    `<p><b>1.</b> Open this link on the other device:</p><textarea id="acMoveTxt" readonly></textarea>` +
    `<button class="big primary" data-mv="copy">📋 Copy link</button>` +
    (nav.share ? `<button class="big" data-mv="send">📲 Send with…</button>` : '') +
    `<p class="acOr">or, if the link is too long for your chat app:</p>` +
    `<button class="big" data-mv="file">💾 Save as a file (${esc(fileName(a))})</button>` +
    `<p style="font-size:13px">On the other device: open City Builder → 🔑 Sign in → 📥 Bring my account here, and pick the file.</p>` +
    (a.hash ? `<p class="acNote">🔒 Your secret code is not in the link. You'll type it on the other device.</p>`
      : `<p class="acNote">⚠️ This account has no secret code, so anyone with the link can use it. Only send it to yourself.</p>`) +
    `<p class="acNote">This copies the account. It stays on this device too.</p>`);
  const box = card.querySelector('#acMoveTxt'); if (box) box.value = url;
  card.onclick = e => {
    const b = e.target && e.target.closest && e.target.closest('button'); if (!b || !b.dataset.mv) return;
    if (b.dataset.mv === 'copy') copyLink(url, box).then(ok => { if (!ok) G.toast('✋ Copying is blocked here: select the link in the box and copy it yourself.'); });
    else if (b.dataset.mv === 'send') nav.share({ title: a.name + ' · City Builder account', url }).catch(() => {});
    else saveFile(a, data);
  };
  return card;
}
A.move = moveAccount;

// opening a "#acct=..." link (made by 📲 Move to another device) adds that account here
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
