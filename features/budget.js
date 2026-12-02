// Budget: a 💰 top-bar window with where money comes from, separate tax rates for Homes / Shops / Factories,
// a 12-month money chart, what you spent money on, and friendly loans (borrow now, repay whenever YOU choose:
// nothing is ever taken automatically). G.tax stays the average of the three rates so the core keeps working.
// State: G.ext.budget = { tax: {R,C,I}, avg, loans: [{amt, owe, day}], hist: [{m, money, tax, fees, bonus, spent}],
//   spent: {cat: $} (this month), lastSpent, fees, bonus }
// API: G.budget.rate(z), .setTax(z, v), .parts(), .borrow(amt), .repay(k), .debt(), .open(), .LOANS
(() => {
'use strict';

const ZONES = [['R', '🏠', 'Homes'], ['C', '🏪', 'Shops'], ['I', '🏭', 'Factories']];
const LOANS = [{ amt: 10000, owe: 11000, ms: 0 }, { amt: 25000, owe: 27500, ms: 2 }, { amt: 50000, owe: 55000, ms: 3 }];
const MAX_LOANS = 3;

const fresh = () => ({ tax: { R: G.tax, C: G.tax, I: G.tax }, avg: G.tax, loans: [], hist: [], spent: {}, lastSpent: {}, fees: 0, bonus: 0, lastFees: 0, lastBonus: 0 });
const st = () => (G.ext.budget ||= fresh());
G.on('newCity', () => { G.ext.budget = fresh(); });
G.on('load', () => { const b = st(), f = fresh(); for (const k in f) if (b[k] === undefined) b[k] = f[k]; });

const rate = z => { const b = st(); return b.tax && b.tax[z] !== undefined ? b.tax[z] : G.tax; };
// the core's tax buttons change G.tax: move all three rates by the same step
function syncTax() {
  const b = st();
  if (b.avg === G.tax) return;
  const d = G.tax - b.avg;
  for (const [z] of ZONES) b.tax[z] = G.clamp(b.tax[z] + d, 0, 20);
  G.tax = b.avg = Math.round((b.tax.R + b.tax.C + b.tax.I) / 3);
}
function setTax(z, v) {
  const b = st(); syncTax();
  b.tax[z] = G.clamp(Math.round(+v || 0), 0, 20);
  G.tax = b.avg = Math.round((b.tax.R + b.tax.C + b.tax.I) / 3);
  G.recompute(); G.updateUI();
}
// taxes split by zone (the core's formula, with each zone's own rate)
function parts() {
  const S = G.S;
  return { R: S.pop * 4 * rate('R') / 100, C: S.cj * 3 * rate('C') / 100, I: S.ij * 3 * rate('I') / 100 };
}
G.on('income', v => {
  const S = G.S, base = (S.pop * 4 + (S.cj + S.ij) * 3) * G.tax / 100, p = parts();
  return v - base + p.R + p.C + p.I;
});
G.on('recompute', S => {
  syncTax();
  S.demR -= (rate('R') - G.tax) * .045;
  S.demC -= (rate('C') - G.tax) * .045;
  S.demI -= (rate('I') - G.tax) * .045;
});

// ---------- what money was spent on ----------
function log(cat, amt) {
  if (!(amt > 0) || !G.playing) return;
  const s = st().spent; s[cat] = (s[cat] || 0) + amt;
}
function catOf(toolId) {
  if (toolId === 'road') return '🛣️ Roads';
  if (G.isZone(toolId)) return '🏘️ Zoning';
  if (toolId === 'bulldoze') return '🚜 Bulldozing';
  const T = G.TOOL[toolId], c = T && T.cat;
  if (c && G.CATS[c]) return `${G.CATS[c].icon} ${G.CATS[c].name}`;
  return T ? `${T.icon} ${T.name}` : '🧰 Other';
}
G.on('built', (i, toolId, cost) => log(catOf(toolId), cost));
const origSpend = G.spend;
G.spend = (cost, why) => {
  const ok = origSpend(cost, why);
  if (ok) log(why ? (/^\W/.test(why) ? why : '🧰 ' + why) : '🧰 Other', cost);
  return ok;
};
G.on('day', () => { st().fees = G.moveIns || 0; }); // 'day' fires just before the month's money is counted
G.on('milestone', idx => { st().bonus += idx * 1000; });

const debt = () => st().loans.reduce((s, l) => s + l.owe, 0);
G.on('month', m => {
  const b = st();
  const spent = Object.values(b.spent).reduce((s, v) => s + v, 0);
  b.hist.push({ m, money: Math.round(G.money), tax: G.lastIncome || 0, fees: b.fees, bonus: b.bonus, spent: Math.round(spent) });
  while (b.hist.length > 12) b.hist.shift();
  b.lastSpent = b.spent; b.spent = {}; b.lastFees = b.fees; b.lastBonus = b.bonus; b.fees = 0; b.bonus = 0;
  if (open) render();
});

// ---------- loans ----------
function borrow(amt) {
  const L = LOANS.find(l => l.amt === amt), b = st();
  if (!L) return false;
  if (b.loans.length >= MAX_LOANS) { G.toast('🏦 You already have 3 loans. Pay one back first!', 'bad'); return false; }
  if (G.msIdx < L.ms) { G.toast(`🏦 The bank lends $${G.fmt(amt)} once you are a ${G.MILESTONES[L.ms][1]}.`); return false; }
  b.loans.push({ amt, owe: L.owe, day: G.day });
  G.money += amt; G.updateUI();
  G.moneyPop(`🏦 Loan +$${G.fmt(amt)}`, true); G.toast(`🏦 You borrowed $${G.fmt(amt)}. Pay back $${G.fmt(L.owe)} whenever you are ready.`, 'good');
  if (open) render();
  return true;
}
function repay(k) {
  const b = st(), l = b.loans[k]; if (!l) return false;
  if (!G.spend(l.owe, '🏦 Paying back loans')) return false;
  b.loans.splice(k, 1);
  G.toast('🎉 Loan paid back! The bank thinks you are great.', 'good'); G.beep(880, .12, 'triangle', .05);
  if (open) render();
  return true;
}

// ---------- window ----------
let open = false;
const css = document.createElement('style');
css.textContent = `
.bud h3 { margin: 12px 0 4px; font-size: 15px; color: var(--acc); }
.bud .row { font-size: 13px; padding: 4px 0; }
.bud .row.tot { font-weight: 700; border-bottom: none; }
.bud .sl { display: grid; grid-template-columns: 92px 1fr 40px; align-items: center; gap: 6px; font-size: 13px; padding: 3px 0; }
.bud .sl input { height: 32px; }
.bud .loanbtns { display: flex; gap: 6px; flex-wrap: wrap; }
.bud .loanbtns button { flex: 1 1 90px; min-height: 40px; }
.bud .loan { display: flex; align-items: center; gap: 8px; font-size: 13px; padding: 4px 0; }
.bud .loan span { flex: 1; } .bud .loan button { min-height: 36px; }
.bud small { color: var(--mut); }
.bud svg { width: 100%; height: 90px; display: block; background: rgba(255,255,255,.04); border-radius: 10px; }`;
document.head.appendChild(css);

const money = v => `${v < 0 ? '−' : ''}$${G.fmt(Math.abs(v))}`;
const row = (a, b, cls = '') => `<div class="row ${cls}"><span>${a}</span><b>${b}</b></div>`;
function incomeHtml() {
  const p = parts(), taxes = Math.round(p.R) + Math.round(p.C) + Math.round(p.I);
  const total = Math.round(G.filter('income', (G.S.pop * 4 + (G.S.cj + G.S.ij) * 3) * G.tax / 100));
  const trade = G.trade && G.trade.monthlyIncome ? Math.round(G.trade.monthlyIncome()) : 0;
  const tour = G.policies && G.policies.isOn('tourism') ? G.policies.tourismIncome() : 0;
  const other = total - taxes - trade - tour;
  const b = st();
  return '<h3>💵 Money coming in each month</h3>' +
    row('🏠 Taxes from homes', '+' + money(p.R)) + row('🏪 Taxes from shops', '+' + money(p.C)) + row('🏭 Taxes from factories', '+' + money(p.I)) +
    (trade ? row('🤝 Selling to neighbours', '+' + money(trade)) : '') + (tour ? row('📣 Tourists', '+' + money(tour)) : '') +
    (Math.abs(other) >= 3 ? row('✨ Other', (other >= 0 ? '+' : '') + money(other)) : '') +
    row('Total every month', '+' + money(total), 'tot pos') +
    row('🚚 Move-in fees so far this month', '+' + money(G.moveIns || 0)) +
    (b.bonus ? row('🎁 Bonuses this month', '+' + money(b.bonus)) : '');
}
function taxHtml() {
  return '<h3>🧾 Tax rates</h3><small>Higher tax = more money, but fewer people want to build there.</small>' +
    ZONES.map(([z, ic, nm]) => `<div class="sl"><span>${ic} ${nm}</span><input type="range" min="0" max="20" step="1" value="${rate(z)}" data-tax="${z}"><b id="bud-t${z}">${rate(z)}%</b></div>`).join('');
}
function spentHtml() {
  const b = st();
  const list = (o) => { const e = Object.entries(o).sort((a, c) => c[1] - a[1]); return e.length ? e.map(([k, v]) => row(k, money(v))).join('') : '<small>Nothing yet.</small>'; };
  return '<h3>🛒 What you spent money on</h3><small>This month</small>' + list(b.spent) +
    (Object.keys(b.lastSpent).length ? '<small>Last month</small>' + list(b.lastSpent) : '');
}
function chartHtml() {
  const h = st().hist.slice(-11).map(e => e.money).concat([Math.round(G.money)]);
  if (h.length < 2) return '<h3>📈 Money over time</h3><small>The chart fills in as the months go by.</small>';
  const lo = Math.min(0, ...h), hi = Math.max(1, ...h), W = 300, H = 90, pad = 8;
  const X = k => pad + k * (W - pad * 2) / (h.length - 1), Y = v => H - pad - (v - lo) / (hi - lo) * (H - pad * 2);
  const pts = h.map((v, k) => `${X(k).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const up = h[h.length - 1] >= h[0];
  return `<h3>📈 Money over time</h3><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">` +
    (lo < 0 ? `<line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="rgba(255,255,255,.3)" stroke-dasharray="4 4"/>` : '') +
    `<polygon points="${X(0)},${H - pad} ${pts} ${X(h.length - 1)},${H - pad}" fill="${up ? 'rgba(125,255,155,.15)' : 'rgba(255,122,122,.15)'}"/>` +
    `<polyline points="${pts}" fill="none" stroke="${up ? '#7dff9b' : '#ff7a7a'}" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` +
    `</svg><small>Last ${h.length} months: ${money(h[0])} → ${money(h[h.length - 1])}</small>`;
}
function loanHtml() {
  const b = st();
  return '<h3>🏦 Bank loans</h3><small>Borrow money now. Nothing is taken automatically: pay it back (plus a little extra) whenever you like.</small>' +
    `<div class="loanbtns">${LOANS.map(L => `<button data-borrow="${L.amt}" ${b.loans.length >= MAX_LOANS || G.msIdx < L.ms ? 'disabled' : ''}>` +
      `+$${G.fmt(L.amt)}${G.msIdx < L.ms ? ' 🔒' : ''}</button>`).join('')}</div>` +
    (b.loans.length ? b.loans.map((l, k) => `<div class="loan"><span>🏦 Borrowed $${G.fmt(l.amt)} · owe <b>$${G.fmt(l.owe)}</b></span>` +
      `<button data-repay="${k}" ${G.money < l.owe ? 'disabled' : ''}>Pay back</button></div>`).join('') +
      row('Money minus what you owe', money(G.money - debt()), 'tot') : '');
}
function render() {
  open = true;
  const card = G.ui.modal('budget', '💰 Budget',
    `<div class="bud"><div id="bud-in">${incomeHtml()}</div>${taxHtml()}${chartHtml()}${spentHtml()}${loanHtml()}` +
    `<button class="big primary" data-close="1">Done</button></div>`, { onClose: () => { open = false; } });
  card.onclick = e => {
    const t = e.target && e.target.closest && e.target.closest('button'); if (!t || t.disabled) return;
    if (t.dataset.borrow) borrow(+t.dataset.borrow);
    else if (t.dataset.repay !== undefined) repay(+t.dataset.repay);
    else if (t.dataset.close) G.ui.closeModal('budget');
  };
  card.oninput = e => {
    const t = e.target; if (!t || !t.dataset || !t.dataset.tax) return;
    setTax(t.dataset.tax, t.value);
    const lab = G.$('bud-t' + t.dataset.tax); if (lab) lab.textContent = rate(t.dataset.tax) + '%';
    const box = G.$('bud-in'); if (box) box.innerHTML = incomeHtml();
  };
}
G.on('ready', () => G.ui.topButton('💰', 'Budget', render));
G.on('advisorTips', tips => {
  const b = st();
  if (b.loans.length && G.money > debt() * 2 + 5000) tips.push(['loanback', '🏦 You have lots of money now. Pay back your loan in the 💰 Budget window?']);
});

G.budget = { rate, setTax, parts, borrow, repay, debt, open: render, LOANS, spentThisMonth: () => st().spent };
})();
