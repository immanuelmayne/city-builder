// City Rules (policies): a 📜 top-bar window with toggleable ordinances.
// No monthly costs: each rule is free, or has a one-time price the first time you switch it on (then it's yours forever).
// Trade-offs are effects only (demand, pollution, land value, happiness). State: G.ext.policies = { on: {id: true}, paid: {id: true} }.
// API: G.policies.list, .isOn(id), .unlocked(p), .toggle(id) -> bool, .open(), .tourismIncome()
(() => {
'use strict';

const cat = c => Object.values(G.buildings).filter(d => G.TOOL[d.type] && G.TOOL[d.type].cat === c).map(d => d.type);
const countCat = c => { const k = (G.S && G.S.counts) || {}; return cat(c).reduce((s, t) => s + (k[t] || 0), 0); };
const landmarks = () => countCat('landmark');
const transit = () => countCat('transit');
const parks = () => { const k = (G.S && G.S.counts) || {}; return Object.values(G.buildings).filter(d => d.green).reduce((s, d) => s + (k[d.type] || 0), 0); };

// ms = milestone index needed (1 Hamlet, 2 Village, 3 Town, 4 City)
const LIST = [
  { id: 'fourday', icon: '📅', name: '4-Day Work Week', ms: 0, price: 0,
    desc: 'Everyone gets a long weekend!', good: '😊 Happier people', bad: '🏪 Shops want to grow a bit less' },
  { id: 'recycle', icon: '♻️', name: 'Recycling', ms: 1, price: 500,
    desc: 'Sort the rubbish and reuse it.', good: '🏭 Factory smog −20%, 😊 a little happier', bad: '' },
  { id: 'parksweek', icon: '🌷', name: 'Parks Week', ms: 1, price: 300,
    desc: 'Flowers and picnics in every park.', good: '💎 Land near parks and trees is worth more', bad: '' },
  { id: 'festival', icon: '🎉', name: 'Street Festivals', ms: 1, price: 0,
    desc: 'Music and food stalls every weekend.', good: '😊 Happier, 🏪 shops sell more', bad: '🏭 Factories want to grow a bit less' },
  { id: 'smallbiz', icon: '🛍️', name: 'Small Business Tax Break', ms: 2, price: 0,
    desc: 'Lower taxes for little shops.', good: '🏪 Shops want to grow more', bad: '💵 Less tax money from shops' },
  { id: 'watch', icon: '👀', name: 'Neighbourhood Watch', ms: 2, price: 400,
    desc: 'Neighbours look out for each other.', good: '🛡️ Streets without police feel safer', bad: '' },
  { id: 'bikes', icon: '🚲', name: 'Bike Lanes', ms: 2, price: 600,
    desc: 'Paint bike lanes on every road.', good: '💎 Land near roads is nicer, 😊 happier', bad: '' },
  { id: 'bus', icon: '🚌', name: 'Free Bus Rides', ms: 2, price: 800,
    desc: 'Hop on for free!', good: '😊 Happier and more people move in (needs transit)', bad: '', note: () => transit() ? '' : 'No buses or trains yet, so nothing happens.' },
  { id: 'tourism', icon: '📣', name: 'Tourism Ads', ms: 3, price: 1500,
    desc: 'Tell the world how great your city is.', good: '💵 Visitors bring money every month (more with landmarks)', bad: '',
    note: () => landmarks() ? `${landmarks()} landmark(s) attract visitors: about +$${G.fmt(tourismIncome())}/mo` : `About +$${G.fmt(tourismIncome())}/mo. Build 🗿 landmarks for lots more!` },
  { id: 'cleanair', icon: '🌬️', name: 'Clean Air Act', ms: 3, price: 0,
    desc: 'Factories must use clean filters.', good: '🏭 Factory smog −45%, 😊 happier', bad: '🏭 Factories want to grow less' },
];
const BY = {}; LIST.forEach(p => { BY[p.id] = p; });

const st = () => (G.ext.policies ||= { on: {}, paid: {} });
const isOn = id => !!st().on[id];
const unlocked = p => G.msIdx >= p.ms;
function tourismIncome() { return Math.round(landmarks() * 180 + (G.S.pop || 0) * .04 + 20); }

G.on('newCity', () => { G.ext.policies = { on: {}, paid: {} }; });
G.on('load', () => { const s = st(); s.on ||= {}; s.paid ||= {}; });

// ---------- effects ----------
G.on('income', v => {
  if (isOn('smallbiz')) v -= (G.S.cj || 0) * 3 * (G.budget ? G.budget.rate('C') : G.tax) / 100 * .3;
  if (isOn('tourism')) v += tourismIncome();
  return v;
});
G.on('industryPollution', v => v * (isOn('recycle') ? .8 : 1) * (isOn('cleanair') ? .55 : 1));
G.on('landValue', des => {
  const pw = isOn('parksweek'), w = isOn('watch'), bk = isOn('bikes');
  if (!pw && !w && !bk) return;
  const n = G.N * G.N, green = G.green, cp = G.cov.police, near = G.near;
  for (let i = 0; i < n; i++) {
    let d = des[i];
    if (pw && green[i] > 0) d += Math.min(.08, green[i] * .04);
    if (w && !cp[i]) d += .03;
    if (bk && near[i]) d += .02;
    des[i] = d > 1 ? 1 : d;
  }
});
G.on('recompute', S => {
  if (isOn('fourday')) { S.happy += 5; S.demC -= .12; }
  if (isOn('recycle')) S.happy += 2;
  if (isOn('festival')) { S.happy += 4; S.demC += .05; S.demI -= .08; }
  if (isOn('smallbiz')) S.demC += .25;
  if (isOn('watch')) S.happy += 1;
  if (isOn('bikes')) S.happy += 2;
  if (isOn('bus') && transit()) { S.happy += 4; S.demR += .05; }
  if (isOn('cleanair')) { S.demI -= .2; S.happy += 2; }
});

// ---------- actions ----------
function toggle(id) {
  const p = BY[id], s = st(); if (!p) return false;
  if (s.on[id]) { delete s.on[id]; G.toast(`${p.icon} ${p.name} switched off.`); }
  else {
    if (!unlocked(p)) { G.toast(`🔒 ${p.name} unlocks when your city is a ${G.MILESTONES[p.ms][1]}.`); return false; }
    if (p.price && !s.paid[id]) {
      if (!G.spend(p.price, 'City rules')) return false;
      s.paid[id] = true;
    }
    s.on[id] = true; G.toast(`${p.icon} ${p.name} is now a city rule!`, 'good'); G.beep(700, .08, 'triangle', .04);
  }
  G.recompute(); G.updateUI();
  if (open) render();
  return true;
}

// ---------- window ----------
let open = false;
const css = document.createElement('style');
css.textContent = `
.pol-row { display: flex; gap: 8px; align-items: center; padding: 7px 0; border-bottom: 1px dashed rgba(255,255,255,.08); }
.pol-ic { font-size: 26px; width: 34px; text-align: center; flex: 0 0 auto; }
.pol-t { flex: 1; min-width: 0; font-size: 13px; }
.pol-t b { color: var(--txt); } .pol-t small { display: block; color: var(--mut); }
.pol-t .g { color: #7dff9b; } .pol-t .b { color: #ffb86b; } .pol-t .n { color: #9fd3ff; }
.pol-row button { min-width: 70px; min-height: 38px; flex: 0 0 auto; font-weight: 700; }
.pol-row.locked { opacity: .5; }
.pol-head { color: var(--mut); font-size: 13px; margin: 0 0 6px; }`;
document.head.appendChild(css);

function rowHtml(p) {
  const on = isOn(p.id), un = unlocked(p), paid = st().paid[p.id];
  const note = p.note ? p.note() : '';
  const btn = !un ? `<button data-pol="${p.id}">🔒</button>`
    : on ? `<button class="on" data-pol="${p.id}">ON</button>`
    : `<button data-pol="${p.id}">${p.price && !paid ? '$' + G.fmt(p.price) : 'OFF'}</button>`;
  return `<div class="pol-row${un ? '' : ' locked'}"><div class="pol-ic">${p.icon}</div><div class="pol-t"><b>${p.name}</b>
    <small>${p.desc}</small><small class="g">✔ ${p.good}</small>${p.bad ? `<small class="b">✖ ${p.bad}</small>` : ''}
    ${note ? `<small class="n">ℹ️ ${note}</small>` : ''}${!un ? `<small>🔒 Unlocks at ${G.MILESTONES[p.ms][1]}</small>` : ''}</div>${btn}</div>`;
}
function render() {
  open = true;
  const n = LIST.filter(p => isOn(p.id)).length;
  const card = G.ui.modal('policies', '📜 City Rules',
    `<p class="pol-head">Pick the rules for your city. Rules are free to switch, or cost a one-time price the first time. (${n} on)</p>` +
    LIST.map(rowHtml).join('') + `<button class="big primary" data-close="1">Done</button>`, { onClose: () => { open = false; } });
  card.onclick = e => {
    const b = e.target && e.target.closest && e.target.closest('button'); if (!b) return;
    if (b.dataset.pol) toggle(b.dataset.pol);
    else if (b.dataset.close) G.ui.closeModal('policies');
  };
}
G.on('ready', () => G.ui.topButton('📜', 'City Rules', render));
G.on('milestone', idx => {
  const fresh = LIST.filter(p => p.ms === idx);
  if (fresh.length) G.toast(`📜 New city rule${fresh.length > 1 ? 's' : ''}: ${fresh.map(p => p.icon + ' ' + p.name).join(', ')}`, 'good');
});

G.policies = { list: LIST, isOn, unlocked, toggle, open: render, tourismIncome };
})();
