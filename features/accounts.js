// Accounts that live on THIS device (there is no server): a "Who's playing?" sign-in page when the game opens,
// a make-account page (name, picture, colour, optional 4-digit secret code), and an account button in the top bar
// with Switch / Edit / Delete. Each account has its own cities, challenge stars and settings.
//   Storage: 'city-builder-accounts' = [{ id, name, avatar, color, salt, hash, t }]. A secret code is never stored:
//   only a SHA-256 hash of salt + code. Account data lives under 'city-builder-acct-<id>:<normal key>'.
//   Guest play uses the normal (un-prefixed) keys, just like before accounts existed.
//   The first account made takes over any cities saved before accounts existed (nothing is lost).
// For features: G.key(name) -> the localStorage key for the player signed in now (use it for anything saved per player).
//   G.acct = the signed-in account (null = guest). G.emit('account', acct) after signing in / out.
//   G.accounts = { list, create, signIn, signInGuest, signOut, update, remove, checkCode }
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
function moveOldSaves(id) {
  const s = ls(); if (!s || s.getItem(MOVED_KEY)) return 0;
  let n = 0;
  for (const k of allKeys()) {
    if (!k || !k.startsWith('city-builder-') || k.startsWith('city-builder-acct') || k.startsWith('city-builder-accounts')) continue;
    s.setItem(prefix(id) + k, s.getItem(k)); s.removeItem(k); n++;
  }
  s.setItem(MOVED_KEY, '1');
  return n;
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
const A = G.accounts = {
  AVATARS, COLOURS, list, find, canHash, nameError,
  async checkCode(acct, code) {
    if (!acct || !acct.hash) return true;
    if (!codeOk(code) || !canHash()) return false;
    return (await hashCode(acct.salt, code)) === acct.hash;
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
    const first = !list().length;
    if (!writeList([...list(), a])) return { error: '💾 There is no room to save on this device' };
    if (first) a.moved = moveOldSaves(a.id);
    return { acct: a };
  },
  // -> true when signed in (wrong code -> false)
  async signIn(id, code) {
    const a = find(id); if (!a) return false;
    if (a.hash) {
      if (Date.now() < lockUntil) return false;
      if (!(await A.checkCode(a, code))) { if (++tries >= 5) { tries = 0; lockUntil = Date.now() + 30000; } return false; }
      tries = 0;
    }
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
    if (!(await A.checkCode(a, oldCode))) return { error: '❌ Wrong secret code' };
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
    writeList(list().map(x => x.id === id ? n : x));
    if (G.acct && G.acct.id === id) { G.acct = n; G.emit('accountChanged', n); }
    return { acct: n };
  },
  // deletes the account and only that account's cities and settings
  async remove(id, oldCode) {
    const a = find(id); if (!a) return { error: '😕 That account is gone' };
    if (!(await A.checkCode(a, oldCode))) return { error: '❌ Wrong secret code' };
    if (G.acct && G.acct.id === id) { G.playing = false; G.cityId = null; setAcct(null); }
    const s = ls();
    for (const k of allKeys()) if (k && k.startsWith(prefix(id))) s.removeItem(k);
    writeList(list().filter(x => x.id !== id));
    return { ok: true };
  },
};
function setAcct(a) {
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
  card.addEventListener('keydown', e => { if (e.key === 'Enter') { const p = card.querySelector('.big.primary'); if (p) p.click(); } });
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
    `<button class="big primary" data-act="new">➕ Make an account</button>` +
    `<button class="big" data-act="guest">🎮 Play as guest</button>` +
    `<p class="acNote">📱 Accounts are saved on this device only. No email or passwords, just a name and a picture.<br>Each account keeps its own cities.</p>`);
}
function showCode(a, why) {
  ui.view = 'code'; ui.codeFor = { id: a.id, why };
  const left = A.locked();
  show(`<div class="acHead">${av(a, 'big')}<h2>${why === 'signin' ? 'Hi ' + esc(a.name) + '!' : why === 'edit' ? '✏️ Edit ' + esc(a.name) : '🗑️ Delete ' + esc(a.name)}</h2>` +
    `<p>Type your secret code</p></div>` +
    `<input id="acCodeIn" class="acCode" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="••••">` +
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
  } else if (act === 'new') {
    ui.after = null; showForm(null);
  } else if (act === 'back') {
    if (ui.after === 'game' && inGame()) { hide(); ui.after = null; } else showPick();
  } else if (act === 'code') {
    const code = ($c('#acCodeIn') || {}).value || '', c = ui.codeFor, a = find(c.id);
    if (!a) { showPick(); return; }
    if (A.locked()) { setErr(`⏳ Too many tries. Wait ${A.locked()} seconds.`); return; }
    if (c.why === 'signin') { if (!(await finishSignIn(a.id, code))) wrong(); return; }
    if (!(await A.checkCode(a, code))) { wrong(); return; }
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
    (a ? `<button class="big" data-a="edit">✏️ Edit account</button><button class="big" data-a="del">🗑️ Delete account</button>` : '') +
    `<p class="acNote">📱 Accounts are saved on this device only.</p>`);
  card.onclick = e => {
    const b = e.target && e.target.closest && e.target.closest('button'); if (!b || !b.dataset.a) return;
    G.ui.closeModal('acct'); G.$('menu').hidden = true;
    const me = G.acct && find(G.acct.id);
    if (b.dataset.a === 'switch') { switchAccount(); return; }
    if (!me) return;
    ui.after = 'game';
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
})();
