// Challenge scenarios: "🏆 Play a challenge" on the start screen (and in the ☰ menu) lists cheerful challenges with
// goals and a time limit. Some start with a pre-built town. A small collapsible goal tracker shows ✅/⬜ and time left,
// and a finish window gives 1–3 stars (3 = fast win, 2 = win, 1 = time ran out) with a "Keep playing" button.
// State: G.ext.scenario = { id, start, limit, done, stars, min, briefed }. Best stars per challenge in localStorage.
// API: G.scenarios.list, .start(id), .check(), .goals(), .openList()
(() => {
'use strict';

const BEST_KEY = 'city-builder-challenges';
const S = () => G.S;
const count = type => (G.S.counts && G.S.counts[type]) || 0;
const smogHomes = () => { let n = 0; for (let i = 0; i < G.map.length; i++) { const t = G.map[i]; if (t.b === 'R' && t.lvl > 0 && G.pol[i] > 3.5) n++; } return n; };
const savings = () => Math.round(G.money);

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
    blurb: 'Coinville is a small town. Save up a huge pile of money!',
    goals: [{ icon: '💰', label: 'saved', cur: savings, target: 75000, money: true }] },
];
const BY = {}; LIST.forEach(d => { BY[d.id] = d; });
const st = () => G.ext.scenario;
const def = () => st() && BY[st().id];

const readBest = () => { try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch (e) { return {}; } };
const writeBest = (id, stars) => { try { const b = readBest(); if ((b[id] || 0) < stars) { b[id] = stars; localStorage.setItem(BEST_KEY, JSON.stringify(b)); } } catch (e) { } };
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
function start(id) {
  const d = BY[id]; if (!d) return false;
  const nameIn = G.$('nameIn'), nm = nameIn && nameIn.value && nameIn.value.trim();
  G.ui.closeModal('challenges');
  G.newCity({ name: nm || d.city, scenario: id, size: 48, mapType: d.mapType ? d.mapType() : 'classic' });
  return true;
}

// ---------- goals and finishing ----------
const goals = () => { const d = def(); return d ? d.goals.map(g => ({ g, v: g.cur(), ok: goalMet(g) })) : []; };
function check() {
  const s = st(), d = def(); if (!s || !d || s.done) return null;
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
    ${won ? '<button class="big" data-end="more">🏆 Try another challenge</button>' : '<button class="big" data-end="again">🔁 Try again</button>'}</div>`;
  const card = G.ui.modal('scnEnd', won ? '🏆 You did it!' : "⏰ Time's up!", body);
  card.onclick = e => {
    const b = e.target && e.target.closest && e.target.closest('button'); if (!b || !b.dataset.end) return;
    G.ui.closeModal('scnEnd');
    if (b.dataset.end === 'more') openList();
    else if (b.dataset.end === 'again') start(d.id);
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
.scn-list button { display: flex; gap: 10px; align-items: center; text-align: left; width: 100%; padding: 8px 10px; margin: 6px 0; min-height: 56px; border-radius: 12px; }
.scn-list .ic { font-size: 28px; flex: 0 0 auto; }
.scn-list .tx { flex: 1; min-width: 0; font-size: 12px; color: var(--mut); }
.scn-list .tx b { display: block; font-size: 15px; color: var(--txt); }
.scn-list .st { flex: 0 0 auto; font-size: 11px; }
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
    track.onclick = () => { const x = st(); if (x) { x.min = !x.min; renderTracker(); } }; }
  if (!s || !d || !G.playing) { track.hidden = true; return; }
  track.hidden = false;
  const left = s.limit - (G.day - s.start);
  const head = `<div class="hd"><span>🎯 ${d.name}</span><span>${s.done ? starStr(s.stars) : ''} ${s.min ? '▸' : '▾'}</span></div>`;
  track.innerHTML = s.min ? head : head + goals().map(x =>
    `<div class="g"><span>${x.ok ? '✅' : '⬜'} ${x.g.icon} ${x.g.label}</span><b>${fmtGoal(x.g, x.v)}/${fmtGoal(x.g, x.g.target)}</b></div>`).join('') +
    `<div class="tm">${s.done ? (s.won ? '🏆 Challenge complete!' : '⏰ Time is up, keep building!') : `⏳ ${timeTxt(left)} left`}</div>`;
  placeTracker();
}
G.on('updateUI', placeTracker);
G.on('begin', () => {
  renderTracker();
  const s = st(), d = def();
  if (s && d && !s.briefed) {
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
function openList() {
  const best = readBest();
  const card = G.ui.modal('challenges', '🏆 Challenges', `<div class="scn-list"><p>Pick a challenge. Reach the goals before time runs out!</p>` +
    LIST.map(d => `<button data-scn="${d.id}"><span class="ic">${d.icon}</span><span class="tx"><b>${d.name}</b>${d.blurb}<br>🎯 ${d.goals.map(goalTxt).join(', ')} · ⏳ ${d.years} yrs</span>` +
      `<span class="st">${best[d.id] ? starStr(best[d.id]) : ''}</span></button>`).join('') + '</div>');
  card.onclick = e => {
    const b = e.target && e.target.closest && e.target.closest('button'); if (!b || !b.dataset.scn) return;
    const saved = G.loadSave();
    const id = b.dataset.scn;
    if (saved && G.$('start').hidden === false) G.ui.confirm(`Start a challenge? "${saved.cityName}" will be replaced.`, () => start(id), '🏆 Start the challenge');
    else start(id);
  };
}
G.on('ready', () => {
  const b = document.createElement('button'); b.className = 'big'; b.textContent = '🏆 Play a challenge'; b.onclick = openList;
  G.ui.startOption(b);
  G.ui.menuButton('🏆 Challenges', () => G.ui.confirm('Start a challenge? Your current city will be replaced.', openList, '🏆 Pick a challenge'));
});

G.scenarios = { list: LIST, start, check, goals, openList, finish, smogHomes, savings };
})();
