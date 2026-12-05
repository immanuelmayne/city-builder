// Challenge scenarios: the "🏆 Challenges" tab (start screen, city drawer and ☰ menu) lists cheerful challenges with
// goals and a time limit. Some start with a pre-built town. A small collapsible goal tracker shows ✅/⬜ and time left,
// and a finish window gives 1–3 stars (3 = fast win, 2 = win, 1 = time ran out) with a "Keep playing" button.
// Challenges are kept apart from your own cities: a run is saved in its own slot and list (G.runs(), js/core.js), so it
// never shows up in 🏙️ My Cities and never overwrites one. Each challenge has one run you can Continue or Restart
// (older tries moved over from old saves are kept too). "🏙️ Back to my cities" goes back to the city you were building.
// State: G.ext.scenario = { id, start, limit, done, stars, min, briefed }. Best stars per challenge in localStorage.
// API: G.scenarios.list, .start(id) (a fresh run), .resume(id) (continue or start), .back(), .runOf(id), .check(), .goals(), .openList()
(() => {
'use strict';

const BEST_KEY = 'city-builder-challenges';
const S = () => G.S;
const count = type => (G.S.counts && G.S.counts[type]) || 0;
const smogHomes = () => { let n = 0; for (let i = 0; i < G.map.length; i++) { const t = G.map[i]; if (t.b === 'R' && t.lvl > 0 && G.pol[i] > 3.5) n++; } return n; };
const savings = () => Math.round(G.money - (G.budget && G.budget.debt ? G.budget.debt() : 0)); // borrowed money doesn't count

// goal: { icon, label, cur(), target, max (true = must stay at or below target) }
const LIST = [
  { id: 'traffic', icon: '🚗', name: 'Traffic Trouble', city: 'Busyburg', years: 5, money: 15000, build: 'packed',
    blurb: 'Busyburg squeezed lots of homes onto too few roads. Add streets and help it grow!',
    goals: [{ icon: '👥', label: 'people', cur: () => S().pop, target: 3000 }] },
  { id: 'parks', icon: '🌳', name: 'Park Paradise', city: 'Leafytown', years: 4, money: 25000,
    blurb: 'Build a city full of green parks for everyone to play in.',
    goals: [{ icon: '👥', label: 'people', cur: () => S().pop, target: 2000 }, { icon: '🌳', label: 'parks', cur: () => count('park'), target: 10 }] },
  { id: 'green', icon: '🌿', name: 'Green City', city: 'Fresh Air Falls', years: 5, money: 25000,
    blurb: 'Grow a big city where no home sits in factory smog.',
    goals: [{ icon: '👥', label: 'people', cur: () => S().pop, target: 2000 }, { icon: '🏠', label: 'homes in smog', cur: smogHomes, target: 0, max: true },
      { icon: '😊', label: 'happy', cur: () => Math.round(S().happy), target: 60, pct: true }] },
  { id: 'island', icon: '🏝️', name: 'Island Start', city: 'Sandy Shores', years: 3, money: 5000,
    mapType: () => G.mapGenerators.island ? 'island' : 'classic',
    blurb: 'Start with only $5,000 and grow a cosy town.',
    goals: [{ icon: '👥', label: 'people', cur: () => S().pop, target: 1000 }] },
  { id: 'money', icon: '💎', name: 'Money Mountain', city: 'Coinville', years: 3, money: 10000, build: 'town',
    blurb: 'Coinville is a small town. Save up a huge pile of money! (Loans don’t count.)',
    goals: [{ icon: '💰', label: 'saved', cur: savings, target: 75000, money: true }] },
];
const BY = {}; LIST.forEach(d => { BY[d.id] = d; });
const st = () => G.ext.scenario;
const def = () => st() && BY[st().id];

const readBest = () => { try { return JSON.parse(localStorage.getItem(G.key(BEST_KEY))) || {}; } catch (e) { return {}; } };
const writeBest = (id, stars) => { if (G.viewOnly) return; try { const b = readBest(); if ((b[id] || 0) < stars) { b[id] = stars; localStorage.setItem(G.key(BEST_KEY), JSON.stringify(b)); } } catch (e) { } };
const starStr = n => '⭐'.repeat(n) + '☆'.repeat(3 - n);
const fmtGoal = (g, v) => g.money ? '$' + G.fmt(v) : g.pct ? G.fmt(v) + '%' : G.fmt(v);
const goalTxt = g => g.max && !g.target ? `no ${g.label}` : `${g.max ? 'at most ' : ''}${fmtGoal(g, g.target)} ${g.label}`;
const goalMet = g => g.max ? g.cur() <= g.target : g.cur() >= g.target;
const timeTxt = days => { days = Math.max(0, days); const y = Math.floor(days / 360), m = Math.floor(days % 360 / 30); return y ? `${y}y ${m}m` : m ? `${m} months` : `${days} days`; };

// ---------- pre-built towns ----------
function clear(x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!G.inb(x, y)) continue;
    const i = G.idx(x, y), t = G.map[i];
    Object.assign(t, { water: false, tree: false, b: '', lvl: 0, fire: 0, bad: 0, h: 0, p: -1 }); G.owned[i] = 1;
  }
}
function buildTown(kind) {
  const N = G.N, c = (N / 2) | 0, r = 6, x0 = c - r, x1 = c + r, y0 = c - r, y1 = c + r;
  clear(x0 - 1, y0 - 1, x1 + 1, y1 + 4);
  const road = (x, y) => { const t = G.map[G.idx(x, y)]; t.b = 'road'; t.lvl = 0; };
  for (let y = y0; y <= y1; y++) if ((y - y0) % 5 === 2) for (let x = x0; x <= x1; x++) road(x, y);
  const vx = kind === 'packed' ? [c] : [x0 + 2, c, x1 - 2];
  for (const x of vx) for (let y = y0; y <= y1 + 2; y++) road(x, y);
  for (let x = x0; x <= x1; x++) road(x, y1 + 2); // service street along the bottom
  const span = y1 - y0 + 1;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = G.idx(x, y), t = G.map[i]; if (t.b) continue;
    const f = (y - y0) / span, z = f < .5 ? 'R' : f < .72 ? 'C' : 'I';
    t.b = z; t.lvl = 1 + (G.hsh(x, y, 3) < (kind === 'packed' ? .12 : .2) ? 1 : 0); t.v = G.hsh(x, y, 5);
  }
  // a few services in the shop band
  const svc = kind === 'packed' ? ['park', 'police', 'fire'] : ['park', 'park', 'police', 'fire', 'school'];
  let k = 0;
  for (let y = y0; y <= y1 && k < svc.length; y++) for (let x = x0; x <= x1 && k < svc.length; x += 4) {
    const t = G.map[G.idx(x, y)];
    if (t.b === 'C' && G.hsh(x, y, 9) < .5) { G.placeBuilding(G.idx(x, y), svc[k++]); }
  }
  // enough power and water along the bottom street (with some to spare)
  const need = { p: 0, w: 0 };
  for (const t of G.map) if (G.isZone(t.b)) { need.p += 1 + t.lvl * 2; need.w += Math.max(1, t.lvl * 2); }
  let x = x0, y = y1 + 3;
  const put = type => { if (x > x1) { x = x0; y++; } G.placeBuilding(G.idx(x++, y), type); };
  for (let p = 0; p < need.p * 1.25 + 40; p += 250) put('power');
  for (let w = 0; w < need.w * 1.25 + 40; w += 200) put('water');
}

// ---------- starting a challenge ----------
G.on('newCityOpts', opts => {
  const d = opts.scenario && BY[opts.scenario];
  if (d) { opts.size = 48; opts.mapType = d.mapType ? d.mapType() : 'classic'; }
  return opts;
});
G.on('newCity', opts => {
  const d = opts.scenario && BY[opts.scenario];
  if (!d) return;
  if (d.build) buildTown(d.build);
  G.money = d.money;
  G.ext.scenario = { id: d.id, start: G.day, limit: d.years * 360, done: false, stars: 0, min: false, briefed: false };
});
G.on('welcomeText', txt => def() ? `${def().icon} Challenge: ${def().name}! Check your goals in the 🎯 panel.` : txt);
const runOf = id => G.runs().find(r => r.scn === id) || null; // the run you Continue (the newest one)
const olderRuns = id => G.runs().filter(r => r.scn === id).slice(1);
const closeLists = () => { G.ui.closeModal('challenges'); if (G.ui.closeCities) G.ui.closeCities(); };
// a fresh run of this challenge. Your city is saved first (G.newCity does that); only this challenge's own run is replaced.
function start(id) {
  const d = BY[id]; if (!d || G.viewOnly) return false;
  const nameIn = G.$('nameIn'), nm = nameIn && !G.$('newSetup').hidden && nameIn.value && nameIn.value.trim();
  if (nm && G.ui.nameOk && !G.ui.nameOk()) return false;
  const old = runOf(id);
  if (G.playing) G.save(); // keep what you were playing (your city, or another challenge)
  if (old) G.deleteRun(old.id);
  closeLists();
  G.newCity({ name: nm || d.city, scenario: id, size: 48, mapType: d.mapType ? d.mapType() : 'classic' });
  return true;
}
function openRun(runId) {
  if (G.viewOnly) return false;
  if (G.playing && G.cityId === runId) { closeLists(); G.$('start').hidden = true; return true; }
  const data = G.loadSave(runId);
  if (!data || !(data.ext && data.ext.scenario)) { G.toast('😕 That challenge could not be opened.', 'bad'); return false; }
  closeLists(); G.$('start').hidden = true;
  G.loadData(data); // saves the city you were playing first
  G.toast(`🏆 Back to the ${def() ? def().name : ''} challenge!`, 'good');
  return true;
}
const resume = id => { const r = runOf(id); return r ? openRun(r.id) : start(id); };
// leave the challenge (it is saved, so you can continue it later) and go back to your own city, just as you left it
function back() {
  if (G.viewOnly) return false;
  if (G.playing) G.save();
  const cities = G.cities();
  const c = cities.find(x => x.id === G.lastCityId) || cities[0];
  const data = c && G.loadSave(c.id);
  if (data) {
    G.ui.closeModal('scnEnd'); closeLists();
    G.loadData(data); G.toast(`👋 Welcome back to ${G.cityName}!`, 'good');
    return true;
  }
  G.playing = false; G.cityId = null; G.showStart(); // no city yet: the start screen
  return true;
}

// ---------- goals and finishing ----------
const goals = () => { const d = def(); return d ? d.goals.map(g => ({ g, v: g.cur(), ok: goalMet(g) })) : []; };
function check() {
  const s = st(), d = def(); if (!s || !d || s.done || G.viewOnly) return null;
  const used = G.day - s.start;
  if (goals().every(x => x.ok)) return finish(used <= s.limit * .6 ? 3 : 2, true);
  if (used >= s.limit) return finish(1, false);
  return null;
}
function finish(stars, won) {
  const s = st(), d = def();
  s.done = true; s.stars = stars; s.won = won;
  writeBest(d.id, stars);
  G.emit('scenarioDone', d.id, stars, won);
  if (won) { G.beep(660, .12, 'triangle', .05); setTimeout(() => G.beep(990, .25, 'triangle', .05), 140); }
  const body = `<div class="scn-end"><div class="scn-stars">${starStr(stars)}</div>
    <p>${won ? `You finished <b>${d.icon} ${d.name}</b> in ${timeTxt(G.day - s.start)}! ${stars === 3 ? 'Super fast!' : 'Great job!'}`
      : `You earned a star for building ${G.cityName}. Want to keep going, or try again?`}</p>
    ${goals().map(x => `<div class="row"><span>${x.ok ? '✅' : '⬜'} ${x.g.icon} ${x.g.label}</span><b>${fmtGoal(x.g, x.v)} / ${fmtGoal(x.g, x.g.target)}</b></div>`).join('')}
    <button class="big primary" data-end="keep">▶ Keep playing</button>
    ${won ? '<button class="big" data-end="more">🏆 Try another challenge</button>' : '<button class="big" data-end="again">🔁 Try again</button>'}
    <button class="big" data-end="back">🏙️ Back to my cities</button></div>`;
  const card = G.ui.modal('scnEnd', won ? '🏆 You did it!' : "⏰ Time's up!", body);
  card.onclick = e => {
    const b = e.target && e.target.closest && e.target.closest('button'); if (!b || !b.dataset.end) return;
    G.ui.closeModal('scnEnd');
    if (b.dataset.end === 'more') openList();
    else if (b.dataset.end === 'again') start(d.id);
    else if (b.dataset.end === 'back') back();
  };
  renderTracker();
  return { stars, won };
}
G.on('afterDay', () => { check(); renderTracker(); });

// ---------- tracker panel ----------
const css = document.createElement('style');
css.textContent = `
#scnTrack { left: 8px; top: 200px; width: 196px; padding: 6px 10px; font-size: 12px; z-index: 2; }
#scnTrack .hd { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-weight: 700; font-size: 13px; color: var(--acc);
  cursor: pointer; min-height: 30px; }
#scnTrack .g { display: flex; justify-content: space-between; gap: 6px; padding: 2px 0; }
#scnTrack .g b { white-space: nowrap; }
#scnTrack .tm { color: var(--mut); margin-top: 3px; }
#scnTrack .bdg { background: var(--acc); color: #1b1b1b; font-weight: 800; font-size: 12px; border-radius: 9px; padding: 4px 8px; margin: 2px -4px 2px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#scnTrack .scnBack { width: 100%; margin-top: 6px; padding: 6px 8px; font-size: 12px; font-weight: 700; border-radius: 10px; }
body.viewOnly #scnTrack .scnBack { display: none; }
.chNote { color: var(--mut); font-size: 13px; margin: 2px 2px 6px; }
.chRow { border: 1px solid var(--line); border-radius: 14px; padding: 8px 10px; background: rgba(255,255,255,.04); margin-bottom: 4px; }
.chRow.on { border-color: var(--acc); }
.chTop { display: flex; gap: 10px; align-items: center; }
.chTop .ic { font-size: 28px; flex: 0 0 auto; }
.chTop .tx { flex: 1; min-width: 0; font-size: 12px; color: var(--mut); }
.chTop .tx b { display: block; font-size: 15px; color: var(--txt); }
.chTop .st { flex: 0 0 auto; font-size: 12px; white-space: nowrap; }
.chBtns { display: flex; gap: 6px; margin-top: 8px; }
.chBtns button { flex: 1; padding: 8px 6px; font-size: 14px; font-weight: 700; border-radius: 10px; }
.chBtns button.primary { background: var(--acc); color: #1b1b1b; border-color: var(--acc); flex: 1.6; }
.chBtns button small { display: block; font-weight: 400; font-size: 11px; opacity: .8; }
.chOld { margin-top: 6px; font-size: 12px; color: var(--mut); }
.chOld .r { display: flex; gap: 6px; margin-top: 4px; }
.chOld .r button { padding: 5px 8px; font-size: 12px; border-radius: 9px; }
.chOld .r button:first-child { flex: 1; text-align: left; }
.scn-stars { font-size: 40px; text-align: center; letter-spacing: 4px; margin: 4px 0; }
.scn-brief .row { font-size: 14px; }
@media (max-width: 720px) { #scnTrack { width: 170px; } }`;
document.head.appendChild(css);
let track = null;
function placeTracker() {
  if (!track || track.hidden) return;
  try {
    const top = G.$('top').getBoundingClientRect(), rci = G.$('rci').getBoundingClientRect();
    const y = rci.top < top.bottom + 40 && rci.height ? rci.bottom : top.bottom;
    track.style.top = Math.round(y + 8) + 'px';
  } catch (e) { }
}
function renderTracker() {
  const s = st(), d = def();
  if (!track) { track = document.createElement('div'); track.id = 'scnTrack'; track.className = 'panel'; document.body.appendChild(track);
    track.onclick = e => {
      const b = e && e.target && e.target.closest && e.target.closest('button');
      if (b && b.dataset.back) { back(); return; }
      const x = st(); if (x) { x.min = !x.min; renderTracker(); }
    }; }
  if (!s || !d || !G.playing) { track.hidden = true; return; }
  track.hidden = false;
  const left = s.limit - (G.day - s.start);
  const badge = `<div class="bdg">🏆 Challenge: ${d.name}</div>`;
  const head = `<div class="hd"><span>🎯 Goals</span><span>${s.done ? starStr(s.stars) : ''} ${s.min ? '▸' : '▾'}</span></div>`;
  const backBtn = G.viewOnly ? '' : '<button class="scnBack" data-back="1" title="This challenge is saved. Come back any time!">🏙️ Back to my cities</button>';
  track.innerHTML = badge + (s.min ? head : head + goals().map(x =>
    `<div class="g"><span>${x.ok ? '✅' : '⬜'} ${x.g.icon} ${x.g.label}</span><b>${fmtGoal(x.g, x.v)}/${fmtGoal(x.g, x.g.target)}</b></div>`).join('') +
    `<div class="tm">${s.done ? (s.won ? '🏆 Challenge complete!' : '⏰ Time is up, keep building!') : `⏳ ${timeTxt(left)} left`}</div>`) + backBtn;
  placeTracker();
}
G.on('updateUI', placeTracker);
G.on('begin', () => {
  renderTracker();
  const s = st(), d = def();
  if (s && d && !s.briefed && !G.viewOnly) {
    s.briefed = true;
    G.ui.modal('scnBrief', `${d.icon} ${d.name}`, `<div class="scn-brief"><p>${d.blurb}</p>
      ${d.goals.map(g => `<div class="row"><span>${g.icon} Goal</span><b>${goalTxt(g)}</b></div>`).join('')}
      <div class="row"><span>⏳ Time</span><b>${d.years} years</b></div><div class="row"><span>💰 Starting money</span><b>$${G.fmt(d.money)}</b></div>
      <p>Finish fast for ⭐⭐⭐! Tap the 🎯 panel to hide it.</p>
      <button class="big primary" onclick="G.ui.closeModal('scnBrief')">Let's go!</button></div>`);
  }
});
G.on('showStart', () => { if (track) track.hidden = true; });

// ---------- challenge list ----------
// lives in the 🏆 Challenges tab of the drawer (js/ui.js); 🏙️ My Cities is the other tab and never lists a challenge
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const yearOf = r => Math.floor((r.day || 0) / 360) + 1;
function renderList() {
  const box = G.$('chalList'); if (!box) return;
  const best = readBest(), runs = G.runs();
  box.innerHTML = `<p class="chNote">Challenges are saved apart from your cities. Reach the goals before time runs out!</p>` + LIST.map(d => {
    const mine = runs.filter(r => r.scn === d.id), r = mine[0], here = !!(r && G.playing && G.cityId === r.id);
    const btns = r
      ? `<button class="primary" data-act="go" data-run="${esc(r.id)}">▶ ${here ? 'Keep playing' : 'Continue'}<small>👥 ${G.fmt(r.pop || 0)} · Year ${yearOf(r)}${r.done ? ' · ' + starStr(r.stars || 0) : ''}</small></button>` +
        `<button data-act="restart" data-scn="${d.id}">🔁 Restart</button>`
      : `<button class="primary" data-act="start" data-scn="${d.id}">🚀 Start</button>`;
    const old = mine.length < 2 ? '' : '<div class="chOld">📂 Older tries:' + mine.slice(1).map(o =>
      `<div class="r"><button data-act="go" data-run="${esc(o.id)}">▶ ${esc(o.name)} · 👥 ${G.fmt(o.pop || 0)} · Year ${yearOf(o)}</button>` +
      `<button data-act="del" data-run="${esc(o.id)}" title="Delete this try">🗑️</button></div>`).join('') + '</div>';
    return `<div class="chRow${here ? ' on' : ''}"><div class="chTop"><span class="ic">${d.icon}</span><span class="tx"><b>${d.name}</b>${d.blurb}` +
      `<br>🎯 ${d.goals.map(goalTxt).join(', ')} · ⏳ ${d.years} yrs</span><span class="st" title="Best stars">${starStr(best[d.id] || 0)}</span></div>` +
      `<div class="chBtns">${btns}</div>${old}</div>`;
  }).join('');
}
function onListClick(e) {
  const b = e && e.target && e.target.closest && e.target.closest('button'); if (!b || !b.dataset.act) return;
  const act = b.dataset.act, d = BY[b.dataset.scn];
  if (act === 'go') openRun(b.dataset.run);
  else if (act === 'start' && d) start(d.id);
  else if (act === 'restart' && d) G.ui.confirm(`Start <b>${d.icon} ${d.name}</b> over? This try will be gone, but your best stars stay.`, () => start(d.id), '🔁 Start over');
  else if (act === 'del') {
    const r = G.runs().find(x => x.id === b.dataset.run); if (!r) return;
    G.ui.confirm(`Delete the older try "${esc(r.name)}"? This can't be undone.`, () => { G.deleteRun(r.id); renderList(); }, '🗑️ Delete it');
  }
}
const openList = () => G.ui.openCities('chal');
G.on('drawerTab', tab => { if (tab === 'chal') renderList(); });
G.on('showStart', () => {
  const el = G.$('chalCount'); if (!el) return;
  const best = readBest(), got = LIST.reduce((n, d) => n + (best[d.id] || 0), 0);
  el.textContent = `⭐ ${got} / ${LIST.length * 3} stars`;
  if (G.ui.tab === 'chal' && G.$('cityDrawer') && !G.$('cityDrawer').hidden) renderList();
});
G.on('ready', () => {
  const box = G.$('chalList'); if (box) box.onclick = onListClick;
  G.ui.menuButton('🏆 Challenges', openList);
});

G.scenarios = { list: LIST, start, resume, openRun, back, runOf, olderRuns, renderList, check, goals, openList, finish, smogHomes, savings };
})();
