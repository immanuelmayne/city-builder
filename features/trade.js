// Neighbours and trade: a 🤝 window with 3 neighbour towns. Sell spare power / water for money every month,
// or buy power / water for a whole year with a one-time payment (never a monthly charge).
// Neighbours sometimes send offers by toast, and like you more the longer you trade with them.
// State: G.ext.trade = { towns: [{name, flag, mood}], deals: [{id, town, kind:'sell'|'buy', res, amt, price, until}], offer, nid, amt }
// API: G.trade.spare(res), .need(), .sellPrice(t,res,amt), .buyPrice(t,res,amt), .sign(town, kind, res, amt, price?),
//   .cancel(id), .accept(), .decline(), .makeOffer(force), .monthlyIncome(), .open()
(() => {
'use strict';

const A = ['Maple', 'Pine', 'Sunny', 'River', 'Willow', 'Cedar', 'Hazel', 'Coral', 'Misty', 'Golden', 'Clover', 'Otter', 'Berry', 'Puffin'];
const B = ['Bay', 'Hollow', 'Ridge', 'Falls', 'Creek', 'Harbor', 'Meadow', 'Springs', 'Grove', 'Hills', 'Point', 'Vale'];
const FLAGS = ['🍁', '🌲', '🌞', '🐟', '🌻', '⛵', '🦊', '🌈', '🍀', '🦉', '🐢', '🍓'];
const RES = { power: { icon: '⚡', sell: 2.5, buy: 12 }, water: { icon: '💧', sell: 2, buy: 10 } };
const AMTS = [50, 100, 200];
const MAX_DEALS = 6;

function makeTowns(seed) {
  const rnd = G.mulberry32((seed | 0) ^ 0x5eed), towns = [], used = new Set();
  while (towns.length < 3) {
    const name = A[(rnd() * A.length) | 0] + ' ' + B[(rnd() * B.length) | 0];
    if (used.has(name) || used.has(name.split(' ')[0])) continue;
    used.add(name); used.add(name.split(' ')[0]);
    towns.push({ name, flag: FLAGS[(rnd() * FLAGS.length) | 0], mood: 50 });
  }
  return towns;
}
const fresh = () => ({ towns: makeTowns(G.opts.seed || 1), deals: [], offer: null, nid: 1, amt: 100 });
const st = () => (G.ext.trade ||= fresh());
G.on('newCity', () => { G.ext.trade = fresh(); });
G.on('load', () => { const s = st(), f = fresh(); for (const k in f) if (s[k] === undefined) s[k] = f[k]; });

// ---------- supply and need ----------
const dealSum = (kind, res) => st().deals.reduce((s, d) => s + (d.kind === kind && d.res === res ? d.amt : 0), 0);
G.on('powerSupply', v => v + dealSum('buy', 'power') - dealSum('sell', 'power'));
G.on('waterSupply', v => v + dealSum('buy', 'water') - dealSum('sell', 'water'));
function need() { // what the city would use if everything had power and water (same rules as the core)
  let p = 0, w = 0;
  for (const t of G.map) {
    if (G.isZone(t.b)) { p += 1 + t.lvl * 2; w += Math.max(1, t.lvl * 2); continue; }
    const def = t.b && t.b !== 'part' ? G.buildings[t.b] : null;
    if (def) { p += def.power || 0; w += def.water || 0; }
  }
  return { power: p, water: w };
}
const spare = res => (res === 'power' ? G.S.pSup : G.S.wSup) - need()[res];

const town = n => st().towns.find(t => t.name === n);
const moodF = t => (t ? t.mood : 50) / 333;
const sellPrice = (t, res, amt) => Math.round(RES[res].sell * amt * (.85 + moodF(t)) / 5) * 5;
const buyPrice = (t, res, amt) => Math.round(RES[res].buy * amt * (1.15 - moodF(t)) / 10) * 10;
const monthlyIncome = () => st().deals.reduce((s, d) => s + (d.kind === 'sell' ? d.price : 0), 0);
G.on('income', v => v + monthlyIncome());

// ---------- deals ----------
function sign(townName, kind, res, amt, price) {
  const s = st(), t = town(townName);
  if (!t || !RES[res] || !(amt > 0)) return false;
  if (s.deals.length >= MAX_DEALS) { G.toast('🤝 You have lots of deals already. Stop one first!', 'bad'); return false; }
  if (kind === 'sell') {
    if (spare(res) < amt) { G.toast(`${RES[res].icon} You don't have ${amt} spare ${res} to sell. Build more first!`, 'bad'); return false; }
    price = price || sellPrice(t, res, amt);
    s.deals.push({ id: s.nid++, town: t.name, kind, res, amt, price });
    G.toast(`🤝 ${t.flag} ${t.name} buys ${amt} ${RES[res].icon} for $${G.fmt(price)} every month!`, 'good');
  } else {
    price = price || buyPrice(t, res, amt);
    if (!G.spend(price, '🤝 Buying from neighbours')) return false;
    s.deals.push({ id: s.nid++, town: t.name, kind, res, amt, price, until: G.day + 360 });
    G.toast(`🤝 ${t.flag} ${t.name} sends you ${amt} ${RES[res].icon} for a whole year!`, 'good');
  }
  t.mood = Math.min(100, t.mood + 4);
  G.beep(660, .1, 'triangle', .04);
  G.recompute(); G.updateUI();
  if (open) render();
  return true;
}
function cancel(id, quiet) {
  const s = st(), k = s.deals.findIndex(d => d.id === id); if (k < 0) return false;
  const d = s.deals[k], t = town(d.town);
  s.deals.splice(k, 1);
  if (t && !quiet) t.mood = Math.max(0, t.mood - 6);
  if (!quiet) G.toast(`🤝 Deal with ${d.town} stopped.`);
  G.recompute(); G.updateUI();
  if (open) render();
  return true;
}

// ---------- offers ----------
function makeOffer(force) {
  const s = st();
  if (s.offer && !force) return null;
  const t = s.towns[(Math.random() * s.towns.length) | 0];
  const sp = spare('power'), sw = spare('water');
  let o = null;
  if (sp >= 50 || sw >= 50) {
    const res = sp >= sw ? 'power' : 'water', amt = Math.min(200, Math.floor(Math.max(sp, sw) / 50) * 50);
    o = { town: t.name, kind: 'sell', res, amt, price: Math.round(sellPrice(t, res, amt) * 1.2 / 5) * 5 };
  } else if (G.S.noPow || G.S.noWat || sp < 0 || sw < 0) {
    const res = (G.S.noPow || sp < 0) ? 'power' : 'water';
    const amt = Math.min(200, Math.max(50, Math.ceil(-Math.min(sp, sw, 0) / 50) * 50));
    o = { town: t.name, kind: 'buy', res, amt, price: Math.round(buyPrice(t, res, amt) * .85 / 10) * 10 };
  }
  if (!o) return null;
  o.until = G.day + 60; s.offer = o;
  G.toast(o.kind === 'sell'
    ? `🤝 ${t.flag} ${t.name} wants to buy ${o.amt} ${RES[o.res].icon} for $${G.fmt(o.price)}/month. Open 🤝 Trade to accept!`
    : `🤝 ${t.flag} ${t.name} can send you ${o.amt} ${RES[o.res].icon} for a year for just $${G.fmt(o.price)}. Open 🤝 Trade!`, 'good');
  if (open) render();
  return o;
}
function accept() {
  const s = st(), o = s.offer; if (!o) return false;
  const ok = sign(o.town, o.kind, o.res, o.amt, o.price);
  if (ok) { s.offer = null; if (open) render(); }
  return ok;
}
function decline() {
  const s = st(), o = s.offer; if (!o) return false;
  const t = town(o.town); if (t) t.mood = Math.max(0, t.mood - 2);
  s.offer = null; if (open) render();
  return true;
}

// ---------- time passing ----------
G.on('day', day => {
  const s = st();
  for (const d of s.deals.slice()) if (d.kind === 'buy' && d.until <= day) {
    cancel(d.id, true);
    G.toast(`🤝 Your year of ${RES[d.res].icon} from ${d.town} is over. Buy more in 🤝 Trade if you need it.`);
  }
  if (s.offer && s.offer.until <= day) s.offer = null;
});
G.on('month', () => {
  const s = st(), S = G.S;
  // the city needs its own power / water first: pause sell deals when short
  for (const res of ['power', 'water']) {
    const short = res === 'power' ? S.noPow : S.noWat;
    if (!short) continue;
    for (const d of s.deals.slice()) if (d.kind === 'sell' && d.res === res) {
      cancel(d.id, true);
      G.toast(`${RES[res].icon} Your city needs its ${res} back, so the deal with ${d.town} was stopped.`);
    }
  }
  for (const d of s.deals) if (d.kind === 'buy' && d.until - G.day <= 30 && !d.warned) {
    d.warned = true; G.toast(`🤝 Your ${RES[d.res].icon} deal with ${d.town} ends next month.`);
  }
  for (const t of s.towns) {
    const n = s.deals.filter(d => d.town === t.name).length;
    t.mood = G.clamp(t.mood + (n ? n : t.mood > 50 ? -1 : t.mood < 50 ? 1 : 0), 0, 100);
  }
  if (!s.offer && S.pop > 40 && Math.random() < .3) makeOffer();
  if (open) render();
});

// ---------- window ----------
let open = false;
const css = document.createElement('style');
css.textContent = `
.trd .sum { display: flex; gap: 8px; flex-wrap: wrap; font-size: 13px; margin-bottom: 6px; }
.trd .sum span { background: rgba(255,255,255,.06); border-radius: 8px; padding: 4px 8px; }
.trd .amts { display: flex; gap: 6px; align-items: center; font-size: 13px; margin: 6px 0; }
.trd .amts button { min-width: 52px; min-height: 36px; }
.trd .town { border: 1px solid var(--line); border-radius: 12px; padding: 8px; margin: 8px 0; }
.trd .town h4 { margin: 0 0 6px; font-size: 15px; display: flex; justify-content: space-between; }
.trd .btns { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.trd .btns button { min-height: 40px; font-size: 12px; line-height: 1.2; }
.trd .offer { border: 2px solid var(--acc); border-radius: 12px; padding: 8px; margin: 6px 0; font-size: 13px; }
.trd .offer .btns { margin-top: 6px; }
.trd .deal { display: flex; gap: 8px; align-items: center; font-size: 13px; padding: 4px 0; border-bottom: 1px dashed rgba(255,255,255,.08); }
.trd .deal span { flex: 1; } .trd .deal button { min-height: 36px; }
.trd h3 { margin: 10px 0 4px; font-size: 15px; color: var(--acc); }
.trd small { color: var(--mut); }`;
document.head.appendChild(css);

const moodIcon = m => m >= 75 ? '😍' : m >= 55 ? '😀' : m >= 40 ? '🙂' : m >= 20 ? '😐' : '😕';
const spareTxt = res => { const v = spare(res); return v >= 0 ? `${RES[res].icon} Spare ${res}: <b class="pos">${G.fmt(v)}</b>` : `${RES[res].icon} Short of ${res}: <b class="neg">${G.fmt(-v)}</b>`; };
function render() {
  open = true;
  const s = st(), amt = s.amt || 100, o = s.offer;
  let h = `<div class="trd"><div class="sum"><span>${spareTxt('power')}</span><span>${spareTxt('water')}</span></div>`;
  if (o) {
    const t = town(o.town) || {};
    h += `<div class="offer">📬 <b>${t.flag || ''} ${o.town}</b> ${o.kind === 'sell'
      ? `wants to buy <b>${o.amt} ${RES[o.res].icon}</b> for <b class="pos">$${G.fmt(o.price)} every month</b>.`
      : `can send you <b>${o.amt} ${RES[o.res].icon}</b> for a year for <b>$${G.fmt(o.price)}</b> (one time).`}
      <div class="btns"><button class="on" data-act="accept">✅ Yes please!</button><button data-act="decline">No thanks</button></div></div>`;
  }
  h += `<div class="amts">How much? ${AMTS.map(a => `<button data-amt="${a}" class="${a === amt ? 'on' : ''}">${a}</button>`).join('')}</div>`;
  const sp = { power: spare('power'), water: spare('water') };
  for (const t of s.towns) {
    h += `<div class="town"><h4><span>${t.flag} ${t.name}</span><span title="How much they like you">${moodIcon(t.mood)}</span></h4><div class="btns">`;
    for (const res of ['power', 'water']) {
      const sellOk = sp[res] >= amt, bp = buyPrice(t, res, amt);
      h += `<button data-act="sell" data-town="${t.name}" data-res="${res}" ${sellOk ? '' : 'disabled'}>Sell ${amt} ${RES[res].icon}<br><span class="pos">+$${G.fmt(sellPrice(t, res, amt))}/month</span></button>`;
      h += `<button data-act="buy" data-town="${t.name}" data-res="${res}" ${G.money >= bp ? '' : 'disabled'}>Buy ${amt} ${RES[res].icon} for a year<br>$${G.fmt(bp)} once</button>`;
    }
    h += '</div></div>';
  }
  h += '<h3>📄 Your deals</h3>';
  h += s.deals.length ? s.deals.map(d => {
    const t = town(d.town) || {};
    return d.kind === 'sell'
      ? `<div class="deal"><span>${t.flag || ''} Selling ${d.amt} ${RES[d.res].icon} to ${d.town} · <b class="pos">+$${G.fmt(d.price)}/mo</b></span><button data-cancel="${d.id}">Stop</button></div>`
      : `<div class="deal"><span>${t.flag || ''} Getting ${d.amt} ${RES[d.res].icon} from ${d.town} · ${Math.max(0, Math.ceil((d.until - G.day) / 30))} months left</span></div>`;
  }).join('') : '<small>No deals yet. Make extra power or water and sell it to your neighbours!</small>';
  h += '<button class="big primary" data-close="1">Done</button></div>';
  const card = G.ui.modal('trade', '🤝 Neighbours & Trade', h, { onClose: () => { open = false; } });
  card.onclick = e => {
    const b = e.target && e.target.closest && e.target.closest('button'); if (!b || b.disabled) return;
    const ds = b.dataset;
    if (ds.amt) { st().amt = +ds.amt; render(); }
    else if (ds.act === 'sell' || ds.act === 'buy') sign(ds.town, ds.act, ds.res, st().amt || 100);
    else if (ds.act === 'accept') accept();
    else if (ds.act === 'decline') decline();
    else if (ds.cancel) cancel(+ds.cancel);
    else if (ds.close) G.ui.closeModal('trade');
  };
}
G.on('ready', () => G.ui.topButton('🤝', 'Neighbours & Trade', render));

G.trade = { spare, need, sellPrice, buyPrice, sign, cancel, accept, decline, makeOffer, monthlyIncome, open: render, town };
})();
