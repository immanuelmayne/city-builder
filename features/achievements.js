// Achievements: cheerful badges with a 🏆 toast, a little fanfare and a small cash reward.
// State per city in G.ext.achievements = { got: { id: day }, trees, roads, night }.
// Other features can unlock a badge with G.unlockBadge(id) or add one with G.addBadge(def).
(() => {
'use strict';
// start = the day the city was founded (new cities begin on G.START_DAY, not 0)
const fresh = () => ({ got: {}, trees: 0, roads: 0, night: false, landmarks: 0, start: G.day });
const st = () => G.ext.achievements || (G.ext.achievements = fresh());
G.on('newCity', () => { G.ext.achievements = fresh(); G.lastIncome = 0; }); // (last city's income must not count in the new one)
G.on('load', () => { const s = st(); if (s.start == null) s.start = Math.min(G.day, G.START_DAY || 0); });
const played = () => G.day - (st().start ?? 0);

const LMT = () => G.LANDMARK_TYPES || [];
const cnt = k => G.S.counts[k] || 0;
const pop = () => G.S.pop;
// scan stats (computed lazily, once per check)
let scan = null;
function stats() {
  if (scan) return scan;
  const N = G.N, map = G.map; let r3 = 0, c3 = 0, i3 = 0, maxPol = 0;
  for (let i = 0; i < N * N; i++) {
    const t = map[i];
    if (t.lvl >= 3) { if (t.b === 'R') r3++; else if (t.b === 'C') c3++; else if (t.b === 'I') i3++; }
    if (G.pol[i] > maxPol && G.isZone(t.b)) maxPol = G.pol[i];
  }
  return (scan = { r3, c3, i3, maxPol });
}

// id, icon, name, how (hint), reward, test(), progress() -> [now, goal] (optional)
const BADGES = [
  ['road', '🛣️', 'First Road', 'Draw your first road.', 100, () => G.S.roads > 0],
  ['home', '🏠', 'Welcome Home', 'Get your first family to move in.', 100, () => pop() > 0],
  ['power', '⚡', 'Lights On!', 'Build a Power Plant.', 150, () => cnt('power') > 0],
  ['water', '💧', 'Splish Splash', 'Build a Water Tower.', 150, () => cnt('water') > 0],
  ['hamlet', '🏡', 'Hamlet', 'Reach 30 people.', 200, () => G.msIdx >= 1, () => [pop(), 30]],
  ['village', '🏘️', 'Village', 'Reach 200 people.', 300, () => G.msIdx >= 2, () => [pop(), 200]],
  ['town', '🏙️', 'Town', 'Reach 1,000 people.', 500, () => G.msIdx >= 3, () => [pop(), 1000]],
  ['city', '🌆', 'Real City', 'Reach 4,000 people.', 800, () => G.msIdx >= 4, () => [pop(), 4000]],
  ['pop10k', '🎊', '10,000 People', 'Reach 10,000 people.', 1200, () => pop() >= 10000, () => [pop(), 10000]],
  ['metro', '🌃', 'Metropolis', 'Reach 30,000 people.', 2000, () => G.msIdx >= 6, () => [pop(), 30000]],
  ['safe', '🦸', 'Safe and Smart', 'Build a Police Station, Fire Station and School.', 300, () => cnt('police') && cnt('fire') && cnt('school')],
  ['parks', '🌳', 'Park Lover', 'Build 10 parks.', 300, () => cnt('park') >= 10, () => [cnt('park'), 10]],
  ['trees', '🌲', 'Tree Hugger', 'Plant 100 trees.', 300, () => st().trees >= 100, () => [st().trees, 100]],
  ['roads', '🚗', 'Road Builder', 'Build 300 road tiles.', 300, () => st().roads >= 300, () => [st().roads, 300]],
  ['sky', '🏢', 'Sky High', 'Grow a Skyscraper.', 400, () => stats().c3 > 0],
  ['towers', '🏬', 'Tower Town', 'Grow 10 Apartment Towers.', 500, () => stats().r3 >= 10, () => [stats().r3, 10]],
  ['clean', '🍃', 'Fresh Air City', 'Have 1,000+ people and no polluted lots (pollution under 1).', 800, () => pop() >= 1000 && stats().maxPol <= 1],
  ['happy', '😄', 'Happy Place', 'Have 500+ people at 90% happiness.', 600, () => pop() >= 500 && G.S.happy >= 90],
  ['jobs', '💼', 'Jobs for All', 'Have 1,000+ people and almost no one looking for work.', 500, () => pop() >= 1000 && G.S.unemp < .02],
  ['piggy', '🐷', 'Piggy Bank', 'Save up $100,000.', 500, () => G.money >= 100000, () => [G.money, 100000]],
  ['million', '🤑', 'Millionaire', 'Save up $1,000,000.', 2000, () => G.money >= 1000000, () => [G.money, 1000000]],
  ['tycoon', '📈', 'Tax Tycoon', 'Earn $10,000 in one month.', 1000, () => G.lastIncome >= 10000, () => [G.lastIncome, 10000]],
  ['landmark', '🗿', 'Wonder Maker', 'Build any landmark.', 1000, () => LMT().some(cnt)],
  ['allLM', '🌟', 'Wonders of the World', 'Build every landmark.', 5000, () => LMT().length > 0 && LMT().every(cnt), () => [LMT().filter(cnt).length, LMT().length]],
  ['uni', '🎓', 'Big Brains', 'Build a University.', 500, () => cnt('university') > 0],
  ['mansion', '🏰', 'Fancy Neighbours', 'Get a Mansion (rich land + a school).', 500, () => (G.S.mansions || 0) > 0],
  ['tech', '🔬', 'High-Tech Hub', 'Turn a factory into a High-Tech lab with education.', 500, () => (G.S.techLabs || 0) > 0],
  ['night', '🦉', 'Night Owl', 'Watch your city at night.', 100, () => st().night],
  ['seasons', '🍂', 'All Four Seasons', 'Play through a whole year: spring, summer, autumn and winter.', 500, () => played() >= 360, () => [played(), 360]],
  ['decade', '🎂', 'Mayor for 10 Years', 'Play for 10 years.', 2000, () => played() >= 3600, () => [Math.floor(played() / 360), 10]],
].map(([id, icon, name, how, reward, test, prog]) => ({ id, icon, name, how, reward, test, prog }));
const BY = {}; for (const b of BADGES) BY[b.id] = b;
G.badges = BADGES;
G.addBadge = b => { if (!BY[b.id]) { BADGES.push(b); BY[b.id] = b; } };

// badges for other features, only if those features are loaded (they load after this file, so wait for 'ready')
const extList = (k, d) => (G.ext[k] && G.ext[k][d]) || [];
G.on('ready', () => {
  const add = (id, icon, name, how, reward, test, prog) => G.addBadge({ id, icon, name, how, reward, test, prog });
  if (G.transit) {
    add('bus', '🚌', 'First Bus Route', 'Build two Bus Stops so a bus can drive between them.', 300, () => cnt('busstop') >= 2);
    if (G.buildings.subway) add('subway', '🚇', 'Underground!', 'Build two Subway Stations.', 500, () => cnt('subway') >= 2);
    if (G.buildings.trainstation) add('train', '🚂', 'All Aboard!', 'Join two Train Stations with railway track.', 600, () => (G.transit.railPairs || 0) > 0);
  }
  if (G.trade) {
    add('trader', '🤝', 'Trader', 'Make a deal with a neighbour town.', 300, () => extList('trade', 'deals').length > 0);
    add('bigtrader', '🚚', 'Best Neighbours', 'Have 3 trade deals at the same time.', 600, () => extList('trade', 'deals').length >= 3, () => [extList('trade', 'deals').length, 3]);
  }
  if (G.scenarios) {
    add('star', '⭐', 'Challenge Star', 'Finish a Challenge.', 500, () => !!st().star);
    add('stars3', '🌠', 'Super Star', 'Win a Challenge with 3 stars.', 1500, () => !!st().star3);
  }
  if (G.policies) add('rules', '📜', 'Rule Maker', 'Switch on a City Rule.', 200, () => { const on = (G.ext.policies && G.ext.policies.on) || {}; return Object.keys(on).some(k => on[k]); });
});
G.on('scenarioDone', (id, stars, won) => {
  const s = st(); s.star = true; if (won && stars >= 3) s.star3 = true;
  setTimeout(check, 0);
});

function fanfare() { [784, 988, 1175, 1568].forEach((f, k) => setTimeout(() => G.beep(f, .14, 'triangle', .05), k * 90)); }
G.unlockBadge = (id, quiet) => {
  const b = BY[id], s = st(); if (!b || s.got[id] != null || !G.playing) return false;
  s.got[id] = G.day;
  G.money += b.reward;
  if (!quiet) { G.toast(`🏆 Badge unlocked: ${b.icon} ${b.name}! +$${G.fmt(b.reward)}`, 'good'); fanfare(); }
  G.emit('badge', id);
  return true;
};
function check() {
  if (!G.playing || !G.ext) return;
  scan = null;
  const s = st(), got = [];
  for (const b of BADGES) {
    if (s.got[b.id] != null) continue;
    let ok = false; try { ok = !!b.test(); } catch (e) { ok = false; }
    if (ok && G.unlockBadge(b.id, true)) got.push(b);
  }
  scan = null;
  if (!got.length) return;
  const cash = got.reduce((a, b) => a + b.reward, 0);
  G.toast(got.length === 1 ? `🏆 Badge unlocked: ${got[0].icon} ${got[0].name}! +$${G.fmt(cash)}` : `🏆 ${got.length} badges unlocked: ${got.map(b => b.icon).join(' ')} +$${G.fmt(cash)}`, 'good');
  fanfare(); G.updateUI();
  if (G.$('m-badges') && !G.$('m-badges').hidden) openWindow();
}
G.on('afterDay', check);
// A challenge's ready-made town already has roads, power, people...: count those badges as done quietly,
// with no cash, so a challenge starts with exactly its own starting money.
let freshCity = false;
G.on('newCity', () => { freshCity = true; });
G.on('begin', () => {
  if (!freshCity) return; freshCity = false;
  scan = null;
  const s = st();
  for (const b of BADGES) {
    if (s.got[b.id] != null) continue;
    let ok = false; try { ok = !!b.test(); } catch (e) { ok = false; }
    if (ok) s.got[b.id] = G.day;
  }
  scan = null;
});
G.on('built', (i, id) => {
  const s = st();
  if (id === 'tree') s.trees++;
  else if (id === 'road') s.roads++;
  if (id === 'road' || id === 'power' || id === 'water' || G.buildings[id]) setTimeout(check, 0);
});
let lastCheck = 0;
G.on('frame', () => {
  if (!G.playing) return;
  if (G.light.night && !st().night) { st().night = true; setTimeout(check, 0); }
  // also catch things done while paused (trade deals, city rules...) every few seconds
  const now = performance.now(); if (now - lastCheck > 3000) { lastCheck = now; check(); }
});

// ---------- window ----------
function openWindow() {
  const s = st(), n = BADGES.filter(b => s.got[b.id] != null).length;
  const pct = Math.round(n / BADGES.length * 100);
  const cards = BADGES.map(b => {
    const has = s.got[b.id] != null;
    let prog = '';
    if (!has && b.prog) { try { const [a, z] = b.prog(); const p = G.clamp(a / z, 0, 1); prog = `<div style="height:5px;background:rgba(255,255,255,.1);border-radius:3px;margin-top:4px"><div style="height:5px;width:${p * 100}%;background:#ffd23f;border-radius:3px"></div></div>`; } catch (e) { } }
    return `<div style="display:flex;gap:10px;align-items:center;padding:8px;border-radius:12px;margin:5px 0;background:${has ? 'rgba(255,210,63,.14)' : 'rgba(255,255,255,.04)'};border:1px solid ${has ? 'rgba(255,210,63,.5)' : 'rgba(255,255,255,.08)'};${has ? '' : 'opacity:.6'}">
      <div style="font-size:28px;min-width:38px;text-align:center;${has ? '' : 'filter:grayscale(1)'}">${has ? b.icon : '🔒'}</div>
      <div style="flex:1;min-width:0"><b>${b.icon} ${b.name}</b> <span style="float:right;color:${has ? '#7dff9b' : '#aab'};font-size:12px">${has ? '✅' : '+$' + G.fmt(b.reward)}</span>
      <div style="font-size:12.5px;color:#aab">${b.how}</div>${prog}</div></div>`;
  }).join('');
  G.ui.modal('badges', `🏆 Badges (${n}/${BADGES.length})`,
    `<div style="height:10px;background:rgba(255,255,255,.1);border-radius:6px;margin-bottom:8px"><div style="height:10px;width:${pct}%;background:linear-gradient(90deg,#ffd23f,#ff9f43);border-radius:6px"></div></div>
     <p style="margin:0 0 6px">${n === BADGES.length ? '🌟 You collected every badge! Amazing mayor!' : 'Collect badges by growing your city. Each one gives you a cash reward!'}</p>${cards}`);
}
G.openBadges = openWindow;
let btn = null;
G.on('ready', () => { btn = G.ui.topButton('🏆', 'Badges', openWindow); });
G.on('updateUI', () => { if (btn) { const s = st(); btn.title = `Badges: ${Object.keys(s.got).length}/${BADGES.length}`; } });
})();
