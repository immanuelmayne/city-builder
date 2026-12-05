// Share city: a link that lets anyone LOOK at your city (they can't change it).
// The whole city is packed into the link after "#see=" (squeezed with CompressionStream when the browser has it),
// so it never goes to a server: the part after # stays in the browser.
// Opening a #see= link starts view-only mode: G.viewOnly = true, which
//   - stops every save (G.save in js/core.js), new cities and building (G.applyTool) - the viewer's own cities stay untouched
//   - leaves only 🔍 Inspect and ✋ Move in the toolbar (js/ui.js) and hides tax, menu, budget, rules and trade
// The viewer can still pan, zoom, use 3D / walk mode and let time run. "🏙️ Build my own city" goes back to the normal game.
// API (also used by tests/share.mjs):
//   G.share.encode(data) -> Promise<string>    G.share.decode(str) -> Promise<city data> (throws on a broken link)
//   G.share.link() -> Promise<url>             G.share.open()  (the menu button)
(() => {
'use strict';
const S = G.share = {};
const W = window;
const LONG = 60000; // links longer than this may be cut off by some chat apps

// ---------- packing ----------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function toB64(bytes) { // base64url without "=" padding
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    s += B64[a >> 2] + B64[((a & 3) << 4) | ((b || 0) >> 4)];
    if (b !== undefined) s += B64[((b & 15) << 2) | ((c || 0) >> 6)];
    if (c !== undefined) s += B64[c & 63];
  }
  return s;
}
function fromB64(s) {
  const out = new Uint8Array(Math.floor(s.length * 3 / 4));
  let bits = 0, n = 0, k = 0;
  for (let i = 0; i < s.length; i++) {
    const v = B64.indexOf(s[i]); if (v < 0) throw new Error('bad character');
    bits = (bits << 6) | v; n += 6;
    if (n >= 8) { n -= 8; out[k++] = (bits >> n) & 255; }
  }
  return out.subarray(0, k);
}
async function pump(bytes, stream) { // push bytes through a (De)CompressionStream and collect the result
  const w = stream.writable.getWriter();
  w.write(bytes).catch(() => {}); w.close().catch(() => {});
  const r = stream.readable.getReader(), parts = []; let len = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; parts.push(value); len += value.length; }
  const out = new Uint8Array(len); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
function bestFormat() { // first letter of the link data says how it was packed: z = deflate-raw, g = gzip, j = plain
  const CS = W.CompressionStream; if (!CS) return null;
  for (const [ch, f] of [['z', 'deflate-raw'], ['g', 'gzip']]) { try { new CS(f); return [ch, f]; } catch (e) { } }
  return null;
}
const FORMATS = { z: 'deflate-raw', g: 'gzip' };

S.encode = async data => {
  const bytes = new W.TextEncoder().encode(JSON.stringify(data));
  const f = bestFormat();
  if (f) { try { return f[0] + toB64(await pump(bytes, new W.CompressionStream(f[1]))); } catch (e) { } }
  return 'j' + toB64(bytes);
};

// Shared links come from other people, so clean everything: no HTML in any text, no sneaky keys.
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function clean(v, depth = 0) {
  if (depth > 40) throw new Error('too deep');
  if (typeof v === 'string') return v.replace(/[<>]/g, '');
  if (Array.isArray(v)) return v.map(x => clean(x, depth + 1));
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v)) if (!BAD_KEYS.has(k)) o[k] = clean(v[k], depth + 1);
    return o;
  }
  return v;
}
// unpack any data packed with S.encode (cleaned: no HTML, no sneaky keys). Throws on broken data.
// Also used by features/accounts.js to move an account to another device (#acct= links and .citybuilder files).
S.unpack = async str => {
  str = String(str || '').trim();
  const kind = str[0], body = str.slice(1);
  if (!body || !(kind === 'j' || FORMATS[kind])) throw new Error('unknown link');
  let bytes = fromB64(body);
  if (kind !== 'j') {
    if (!W.DecompressionStream) throw new Error('this browser cannot unpack the link');
    bytes = await pump(bytes, new W.DecompressionStream(FORMATS[kind]));
  }
  return clean(JSON.parse(new W.TextDecoder().decode(bytes)));
};
S.decode = async str => {
  const d = await S.unpack(str);
  const N = d && d.N;
  if (!d || d.v !== 2 || !Number.isInteger(N) || N < 8 || N > 200 || !Array.isArray(d.tiles) || d.tiles.length !== N * N ||
    !d.tiles.every(Array.isArray) || (d.owned != null && (typeof d.owned !== 'string' || d.owned.length !== N * N))) throw new Error('not a city');
  d.cityName = String(d.cityName || 'City').slice(0, 24);
  d.id = null; // never the id of one of the viewer's own cities
  return d;
};

S.link = async () => {
  const d = G.serialize();
  delete d.id; // the sharer's save slot id means nothing to a friend
  const loc = W.location || { origin: '', pathname: '/' };
  return loc.origin + loc.pathname + '#see=' + await S.encode(d);
};

// ---------- styles ----------
const css = document.createElement('style');
css.textContent = `
body.viewOnly #catpop, body.viewOnly #tip, body.viewOnly #taxGrp, body.viewOnly #menuBtn,
body.viewOnly #topExtra button[title="Budget"], body.viewOnly #topExtra button[title="City Rules"],
body.viewOnly #topExtra button[title="Neighbours & Trade"] { display: none !important; }
#seeBanner { left: 50%; transform: translateX(-50%); bottom: calc(86px + env(safe-area-inset-bottom, 0px)); z-index: 4; display: flex; align-items: center;
  gap: 10px; padding: 6px 6px 6px 14px; max-width: calc(100% - 16px); font-weight: 600; white-space: nowrap; }
#seeBanner[hidden] { display: none; }
#seeBanner .nm { color: var(--acc); overflow: hidden; text-overflow: ellipsis; max-width: 38vw; display: inline-block; vertical-align: bottom; }
#seeBanner button { background: var(--acc); color: #1b1b1b; border-color: var(--acc); font-weight: 700; padding: 7px 12px; }
#shareTxt { width: 100%; height: 78px; resize: none; font: 12px/1.35 ui-monospace, Consolas, monospace; color: var(--txt); background: #0f1524;
  border: 1px solid var(--line); border-radius: 10px; padding: 8px; word-break: break-all; user-select: text; -webkit-user-select: text;
  scrollbar-width: thin; scrollbar-color: rgba(255,210,63,.45) transparent; }
#shareTxt::-webkit-scrollbar { width: 4px; } #shareTxt::-webkit-scrollbar-thumb { background: rgba(255,210,63,.45); border-radius: 4px; }
.shareWarn { color: #ffcf6e !important; font-size: 13px; }`;
document.head.appendChild(css);

// ---------- sharing (the ☰ menu button) ----------
async function copy(url, box) {
  try { await W.navigator.clipboard.writeText(url); G.toast('🔗 Link copied! Send it to a friend so they can see your city.', 'good'); return true; } catch (e) { }
  try { if (box) { box.focus(); box.select(); if (document.execCommand('copy')) { G.toast('🔗 Link copied! Send it to a friend so they can see your city.', 'good'); return true; } } } catch (e) { }
  G.toast('✋ Copying is blocked here: select the link in the box and copy it yourself.');
  return false;
}
function popup(url) {
  const card = G.ui.modal('share', '📤 Share city',
    `<p>Anyone with this link can <b>look at ${G.cityName.replace(/[&<>"']/g, '')}</b>, walk around and watch the cars, but they can't change anything.</p>
    <textarea id="shareTxt" readonly></textarea>
    ${url.length > LONG ? `<p class="shareWarn">⚠️ Your city is big, so this link is very long (${G.fmt(url.length)} letters). Some chat apps may cut it off.</p>` : ''}
    <button class="big primary" data-sh="copy">📋 Copy link</button>
    ${W.navigator && W.navigator.share ? '<button class="big" data-sh="send">📲 Send with…</button>' : ''}`);
  const box = card.querySelector('#shareTxt'); if (box) box.value = url;
  card.onclick = e => {
    const b = e.target && e.target.closest && e.target.closest('button'); if (!b || !b.dataset.sh) return;
    if (b.dataset.sh === 'copy') copy(url, box);
    else W.navigator.share({ title: G.cityName + ' · City Builder', text: `👀 Come and see my city ${G.cityName}!`, url }).catch(() => {});
  };
  return card;
}
S.open = async () => {
  if (!G.playing || G.viewOnly) return;
  let url;
  try { url = await S.link(); } catch (e) { G.toast('😕 Could not make a link, sorry!', 'bad'); return; }
  const nav = W.navigator || {};
  const phone = W.matchMedia && W.matchMedia('(pointer: coarse)').matches;
  if (nav.share && phone) { // phones and tablets: the normal "share to..." sheet
    try { await nav.share({ title: G.cityName + ' · City Builder', text: `👀 Come and see my city ${G.cityName}!`, url }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const card = popup(url);
  copy(url, card.querySelector('#shareTxt'));
};
G.ui.menuButton('📤 Share city', () => S.open());

// ---------- view-only mode ----------
const seeData = () => { const h = (W.location && W.location.hash) || ''; return h.startsWith('#see=') ? h.slice(5) : null; };
const clearHash = () => { try { W.history.replaceState(null, '', W.location.pathname + W.location.search); } catch (e) { try { W.location.hash = ''; } catch (e2) { } } };
const BROKEN = 'city-builder-broken-link';
let banner = null;
function showBanner() {
  if (!banner) {
    banner = document.createElement('div'); banner.id = 'seeBanner'; banner.className = 'panel';
    banner.innerHTML = `<span>👀 You're looking at <span class="nm"></span></span><button title="Go back to your own cities">🏙️ Build my own city</button>`;
    document.body.appendChild(banner);
    banner.querySelector('button').onclick = () => S.leave();
  }
  banner.querySelector('.nm').textContent = G.cityName;
  banner.hidden = false;
}
function broken(reload) {
  G.viewOnly = false; document.body.classList.remove('viewOnly'); clearHash();
  if (reload) { try { W.sessionStorage.setItem(BROKEN, '1'); } catch (e) { } W.location.reload(); return; }
  G.buildToolbar(); G.showStart();
  G.toast('😕 That city link is broken', 'bad');
}
S.view = async str => {
  G.viewOnly = true; document.body.classList.add('viewOnly');
  G.$('start').hidden = true; G.buildToolbar();
  let d;
  try { d = await S.decode(str); } catch (e) { broken(false); return false; }
  try { G.loadData(d); } catch (e) { console.warn('shared city failed to open', e); G.playing = false; broken(true); return false; }
  G.cityId = null;
  G.setTool('inspect');
  showBanner();
  G.toast(`👀 You're visiting ${G.cityName}. Look around, but you can't change anything.`, 'good');
  return true;
};
S.leave = () => { // back to the normal game; the viewer's own cities were never touched
  clearHash(); G.viewOnly = false; G.playing = false;
  W.location.reload();
};
G.on('startup', () => {
  try { if (W.sessionStorage && W.sessionStorage.getItem(BROKEN)) { W.sessionStorage.removeItem(BROKEN); setTimeout(() => G.toast('😕 That city link is broken', 'bad'), 300); } } catch (e) { }
  const s = seeData(); if (s == null) return false;
  S.view(s);
  return true;
});
// pasting a #see= link into a tab that is already open (the city being played is saved on the way out)
addEventListener('hashchange', () => { if (G.viewOnly || seeData() != null) W.location.reload(); });
})();
