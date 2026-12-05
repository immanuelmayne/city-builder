// Citizens: named people generated deterministically per home tile (name, face, age, job, mood, thought).
// - Inspect a home -> its residents appear in the Inspect panel.
// - Inspect-click a moving car or a walking person -> a citizen card with a 🎥 Follow button (Esc / ✕ stops).
// - 💬 top-bar button -> "City Chatter": what people think of the city, most common complaints first.
// - Pedestrians stroll the sidewalks of busy shopping streets in the daytime.
// API: G.citizens = { person(home, k), chatter(), walkers, log, follow(getPos, name), stopFollow() }
(() => {
'use strict';
const HW = G.HW, HH = G.HH;
const GIRLS = ['Mia', 'Ava', 'Zoe', 'Lily', 'Ruby', 'Ivy', 'Nina', 'Luna', 'Rosa', 'Maya', 'Aria', 'Ella', 'Sofia', 'Iris', 'Amara', 'Yuki',
  'Leila', 'Nora', 'Jade', 'Hana', 'Grace', 'Tara', 'Mei', 'Esther', 'Anya'];
const BOYS = ['Leo', 'Noah', 'Sam', 'Max', 'Omar', 'Kai', 'Theo', 'Eli', 'Finn', 'Ben', 'Hugo', 'Jay', 'Milo', 'Raj', 'Tom', 'Oscar',
  'Ezra', 'Felix', 'Ali', 'Remy', 'Jonah', 'Pablo', 'Kofi', 'Arjun', 'Diego'];
const LAST = 'ABCDEFGHJKLMNOPRSTVWZ';
const T = {
  smoke: { bad: 1, txt: ['😠 Too much smoke from the factory!', '😷 The air smells funny around here.'], tip: 'Keep 🏭 factories away from homes, and plant 🌳 parks and trees between them.', name: 'Smoky air' },
  power: { bad: 1, txt: ['😩 Our lights keep going out!', '🔌 We have no electricity!'], tip: 'Build another ⚡ Power Plant.', name: 'No power' },
  water: { bad: 1, txt: ['🚱 No water comes out of the tap!', '😓 We really need water here.'], tip: 'Build another 💧 Water Tower.', name: 'No water' },
  police: { bad: 1, txt: ['😟 I don\'t feel safe at night.', '🚓 We need police around here.'], tip: 'Build a 🚓 Police Station nearby.', name: 'Feeling unsafe' },
  fire: { bad: 1, txt: ['🔥 What if there\'s a fire? No fire station near!'], tip: 'Build a 🚒 Fire Station nearby.', name: 'No fire station' },
  school: { bad: 1, txt: ['🎒 Our kids need a school!', '📚 I wish I could go to school nearby.'], tip: 'Build a 🏫 School close to homes.', name: 'No school' },
  tax: { bad: 1, txt: ['💸 Taxes are too high!', '😒 I pay so much tax!'], tip: 'Lower the tax a little.', name: 'High taxes' },
  traffic: { bad: 1, txt: ['😤 Stuck in traffic again!', '🚗 My drive to work takes forever.'], tip: 'Add more roads, 🚏 Bus Stops or a 🚇 Subway.', name: 'Traffic jams' },
  noise: { bad: 1, txt: ['🙉 The road outside is so noisy!'], tip: 'Give cars other routes, or add 🚏 transit.', name: 'Noisy roads' },
  nowork: { bad: 1, txt: ['😢 I can\'t get to work, no road goes there!'], tip: 'Connect homes to shops and factories with 🛣️ roads.', name: "Can't reach work" },
  jobless: { bad: 1, txt: ['💼 I need a job!', '😕 Nobody is hiring.'], tip: 'Zone more 🏪 Shops and 🏭 Factories.', name: 'No jobs' },
  park: { txt: ['😃 I love the park next door!', '🌳 So many trees, it\'s lovely!'], name: 'Parks and trees' },
  nice: { txt: ['🏡 Our neighbourhood is the best!', '😊 I love living here.'], name: 'Nice neighbourhood' },
  transit: { txt: ['🚌 The bus stop is so handy!', '🚇 I take the subway everywhere!'], name: 'Handy transit' },
  quick: { txt: ['🚗 My trip to work is nice and quick!'], name: 'Quick commute' },
  safe: { txt: ['👮 It feels safe and friendly here.'], name: 'Safe streets' },
  learn: { txt: ['🏫 I love my school!'], name: 'Good school' },
  happy: { txt: ['🙂 Life is pretty good!', '☀️ What a nice day in the city!'], name: 'Just happy' },
};
const MOODS = [[78, '😄', 'Very happy'], [60, '🙂', 'Happy'], [42, '😐', 'Okay'], [26, '😟', 'Unhappy'], [-1, '😠', 'Upset']];
const moodOf = s => MOODS.find(m => s > m[0]);

function tileIssues(h) {
  const t = G.map[h], S = G.S, out = [];
  const add = (key, w) => out.push({ key, w });
  const pol = G.pol[h];
  if (pol > 2.5) add('smoke', Math.min(3, pol / 2.5));
  if (!t.pow) add('power', 3);
  if (!t.wat && (t.lvl >= 2 || S.pop > 40)) add('water', t.lvl >= 2 ? 2 : 1);
  if (!G.cov.police[h] && S.pop > 400) add('police', 1);
  if (!G.cov.fire[h] && S.pop > 300) add('fire', .7);
  if (G.tax >= 12) add('tax', (G.tax - 11) * .6);
  const tr = G.traffic, r = tr ? tr.accessRoad(h) : -1;
  if (tr && r >= 0 && tr.cong[r] > 1.1) add('noise', .8);
  if (G.green[h] > 1) add('park', Math.min(2, G.green[h] / 1.2));
  if (G.des[h] > .66) add('nice', 1);
  if (tr && r >= 0 && tr.relief[r] > .1) add('transit', 1 + tr.relief[r]);
  if (G.cov.police[h]) add('safe', .4);
  return out;
}
const pick = (list, u) => { let s = 0; for (const x of list) s += x.w; let v = u * s; for (const x of list) { v -= x.w; if (v <= 0) return x; } return list[list.length - 1]; };

// resident k of home tile h (deterministic)
function person(h, k = 0) {
  const t = G.map[h], hs = (a) => G.hsh(h * .713 + 1.3, k * 1.7 + 2.1, a);
  const girl = hs(4) < .5, names = girl ? GIRLS : BOYS;
  const name = names[(hs(1) * names.length) | 0] + ' ' + LAST[(hs(2) * LAST.length) | 0] + '.';
  const ar = hs(3), age = ar < .2 ? 5 + ((ar / .2) * 12 | 0) : ar < .85 ? 18 + (((ar - .2) / .65) * 47 | 0) : 65 + (((ar - .85) / .15) * 30 | 0);
  const face = age < 18 ? (girl ? '👧' : '👦') : age >= 65 ? (girl ? '👵' : '👴') : (girl ? '👩' : '👨');
  const issues = (t && t.b === 'R') ? tileIssues(h) : [];
  let job = -1, role, commute = null;
  if (age < 18) { role = 'student'; if (!G.cov.school[h] && G.S.pop > 400) issues.push({ key: 'school', w: 1.2 }); else if (G.cov.school[h]) issues.push({ key: 'learn', w: .6 }); }
  else if (age >= 65) role = 'retired';
  else if (hs(5) < (G.S.unemp || 0)) { role = 'jobless'; issues.push({ key: 'jobless', w: 2.5 }); }
  else {
    role = 'worker';
    commute = G.traffic ? G.traffic.commute(h, k) : null;
    if (commute) {
      if (!commute.reachable && !commute.noJobs) { role = 'stuck'; issues.push({ key: 'nowork', w: 3 }); }
      else if (commute.reachable) { job = commute.job; if (commute.cong > .85) issues.push({ key: 'traffic', w: Math.min(3, commute.cong * 1.5) }); else if (commute.len < 14) issues.push({ key: 'quick', w: .6 }); }
    }
  }
  const bads = issues.filter(x => T[x.key].bad), goods = issues.filter(x => !T[x.key].bad);
  let score = 58 + ((G.des[h] || .4) - .5) * 50 + (hs(6) - .5) * 12;
  for (const x of bads) score -= x.w * 9; for (const x of goods) score += x.w * 4;
  score = G.clamp(score, 0, 100);
  let th;
  if (bads.length && (hs(7) < .85 || !goods.length)) th = pick(bads.map(x => ({ key: x.key, w: x.w * x.w })), hs(8));
  else th = goods.length ? pick(goods, hs(8)) : { key: 'happy' };
  const tx = T[th.key].txt;
  return { home: h, k, name, face, age, role, job, commute, score, mood: moodOf(score), key: th.key, thought: tx[(hs(9) * tx.length) | 0] };
}
function jobText(p) {
  if (p.role === 'student') return '🎒 Student';
  if (p.role === 'retired') return '🌻 Retired';
  if (p.role === 'jobless') return '💼 Looking for work';
  if (p.role === 'stuck') return "🚧 Can't reach work";
  if (p.job >= 0 && G.map[p.job] && G.isZone(G.map[p.job].b)) { const t = G.map[p.job]; return `${t.b === 'C' ? '🏪' : '🏭'} ${G.LVNAMES[t.b][t.lvl] || 'Work'}`; }
  return '💼 Worker';
}
const homeText = h => { const t = G.map[h], [x, y] = G.xy(h); return `${t && t.b === 'R' ? G.LVNAMES.R[t.lvl] : 'Home'} (${x}, ${y})`; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- Inspect panel: residents of a home ----------
G.on('infoRows', (rows, i) => {
  const t = G.map[i];
  if (!t || t.b !== 'R' || !t.lvl) return rows;
  const n = G.residents(t), show = Math.min(4, n);
  rows.push(['👪 Residents', `${n} people`]);
  for (let k = 0; k < show; k++) {
    const p = person(i, k);
    rows.push([`${p.face} ${esc(p.name)} ${p.age}`, `${jobText(p)} ${p.mood[1]}`]);
    if (k < 2) rows.push([`💭`, `<i style="font-weight:400">${esc(p.thought)}</i>`]);
  }
  return rows;
});

// ---------- pedestrians on busy shopping streets ----------
let walkers = [], streets = [];
function findStreets() {
  const m = G.map, N = G.N; streets = [];
  for (const r of G.S.roadList || []) {
    const x = r % N, y = (r / N) | 0;
    let shop = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (G.inb(xx, yy)) { const t = m[yy * N + xx]; if (t.b === 'C' && t.lvl) shop = true; } }
    if (shop || (G.traffic && G.traffic.cong[r] > .7)) streets.push(r);
  }
}
G.on('day', d => { if (d % 2 === 0) findStreets(); });
G.on('begin', () => { walkers = []; findStreets(); });
const SHIRTS = [[230, 80, 80], [80, 140, 230], [250, 200, 60], [120, 200, 120], [200, 120, 220], [250, 150, 80], [245, 245, 245], [60, 62, 70], [40, 110, 120], [170, 40, 60]];
// people look different: skin, trousers / skirt and hair colours
const SKIN = [[248, 216, 188], [236, 194, 152], [208, 154, 112], [164, 112, 78], [112, 74, 52]];
const PANTS = [[52, 62, 94], [40, 42, 50], [96, 84, 70], [64, 96, 146], [128, 116, 104], [150, 60, 80]];
const HAIR = [[32, 26, 22], [74, 48, 32], [150, 110, 62], [222, 192, 124], [128, 128, 132], [160, 70, 40]];
const pickOf = a => a[(Math.random() * a.length) | 0];
const PGAP = .14; // room between two people walking one behind the other
const KEEP = 2.5; // people keep to the right of the pavement, so two walking towards each other pass side by side
function updateWalkers(dt) {
  if (!G.playing) return;
  const day = G.light.f > .35, target = day ? Math.min(60, (streets.length / 2) | 0) : Math.min(8, streets.length >> 3);
  const homes = G.traffic ? G.traffic.homes() : [];
  for (let n = 0; n < 3 && walkers.length < target && streets.length && homes.length; n++) {
    const a = streets[(Math.random() * streets.length) | 0], nb = G.roadNbrs(a); if (!nb.length) continue;
    const home = homes[(Math.random() * homes.length) | 0];
    walkers.push({ a, b: nb[(Math.random() * nb.length) | 0], p: Math.random(), sp: .35 + Math.random() * .2, side: Math.random() < .5 ? 1 : -1,
      life: 25 + Math.random() * 30, home, k: (Math.random() * Math.max(1, G.residents(G.map[home]))) | 0, c: SHIRTS[(Math.random() * SHIRTS.length) | 0], skin: pickOf(SKIN), pants: pickOf(PANTS), hair: pickOf(HAIR), gone: false });
    const nw = walkers[walkers.length - 1]; // don't appear right on top of someone
    if (walkers.some(o => o !== nw && o.a === nw.a && o.b === nw.b && o.side === nw.side && Math.abs(o.p - nw.p) < PGAP)) walkers.pop();
  }
  const mult = G.speed ? Math.min(2.2, G.SPEEDS[G.speed]) : 0;
  // people on the same bit of pavement going the same way don't walk through each other: the one behind slows down
  const lanes = new Map(), NN = G.N * G.N;
  for (const w of walkers) { const key = (w.a * NN + w.b) * 2 + (w.side > 0 ? 1 : 0); let l = lanes.get(key); if (!l) lanes.set(key, l = []); l.push(w); }
  for (const l of lanes.values()) if (l.length > 1) { l.sort((x, y) => y.p - x.p); for (let k = 1; k < l.length; k++) l[k].lim = l[k - 1].p - PGAP; }
  walkers = walkers.filter(w => {
    if (G.map[w.a].b !== 'road' || G.map[w.b].b !== 'road') { w.gone = true; return false; }
    w.life -= dt * mult; if (w.life <= 0 || walkers.length > target + 10) { w.gone = true; return false; }
    const lim = w.lim; w.lim = undefined;
    w.p = lim === undefined ? w.p + dt * w.sp * mult : Math.max(w.p, Math.min(w.p + dt * w.sp * mult, lim));
    while (w.p >= 1) {
      w.p -= 1; const nb = G.roadNbrs(w.b); if (!nb.length) { w.gone = true; return false; }
      const fwd = nb.filter(n => n !== w.a), ch = fwd.length ? fwd : nb;
      w.a = w.b; w.b = ch[(Math.random() * ch.length) | 0];
    }
    return true;
  });
}
function walkerWorld(w) {
  const N = G.N, ax = w.a % N, ay = (w.a / N) | 0, bx = w.b % N, by = (w.b / N) | 0, p = w.p;
  const gx = ax + (bx - ax) * p, gy = ay + (by - ay) * p, h = G.map[w.a].h + (G.map[w.b].h - G.map[w.a].h) * p;
  const x = (gx - gy) * HW, y = (gx + gy) * HH - h * G.EL;
  const dx = (bx - ax - (by - ay)) * HW, dy = (bx - ax + by - ay) * HH, len = Math.hypot(dx, dy) || 1, lane = 11.5 * w.side - KEEP;
  return [x - dy / len * lane, y + dx / len * lane * .5];
}
G.on('sprites', list => {
  if (!walkers.length || G.cam.z < .45) return;
  const N = G.N, { ctx, sh, blob } = G.gfx;
  for (const w of walkers) {
    const ax = w.a % N, ay = (w.a / N) | 0, bx = w.b % N, by = (w.b / N) | 0;
    list.push({ gx: ax + (bx - ax) * w.p, gy: ay + (by - ay) * w.p, draw: () => drawPerson(ctx, sh, blob, w) });
  }
});
// a person: legs that step while walking, a body with swinging arms, a head and hair (fewer parts when zoomed out)
function drawPerson(ctx, sh, blob, w) {
  const [x, y] = walkerWorld(w), st = G.speed ? Math.sin(G.time * 9 + w.life) : 0, skin = w.skin || [240, 200, 170];
  blob(x, y, 1.7, 8);
  ctx.beginPath(); // legs
  for (const s of [-1, 1]) { const fx = x + s * .65 + s * st * .9; ctx.moveTo(x + s * .65 - .55, y - 4.2); ctx.lineTo(x + s * .65 + .55, y - 4.2); ctx.lineTo(fx + .55, y); ctx.lineTo(fx - .55, y); ctx.closePath(); }
  ctx.fillStyle = sh(w.pants || [50, 50, 70]); ctx.fill();
  ctx.beginPath(); // body, and arms swinging the other way to the legs
  ctx.moveTo(x - 1.5, y - 4); ctx.lineTo(x - 1.8, y - 7.4); ctx.quadraticCurveTo(x, y - 8.3, x + 1.8, y - 7.4); ctx.lineTo(x + 1.5, y - 4); ctx.closePath();
  if (G.cam.z >= .8) for (const s of [-1, 1]) { const hx = x + s * 2.1 - s * st * .8; ctx.moveTo(x + s * 1.5, y - 7.4); ctx.lineTo(x + s * 2.3, y - 7.2); ctx.lineTo(hx + s * .4, y - 4.4); ctx.lineTo(hx - s * .4, y - 4.6); ctx.closePath(); }
  ctx.fillStyle = sh(w.c); ctx.fill();
  ctx.fillStyle = sh(skin); ctx.beginPath(); ctx.arc(x, y - 9.3, 1.45, 0, 6.2832); ctx.fill();
  if (G.cam.z >= 1 && w.hair) { ctx.fillStyle = sh(w.hair); ctx.beginPath(); ctx.arc(x, y - 9.5, 1.55, Math.PI * .95, Math.PI * 2.05); ctx.fill(); }
}

// ---------- clicking on cars / people, citizen card, follow ----------
let follow = null, bar = null;
function stopFollow() { if (bar) { bar.hidden = true; bar.style.display = 'none'; } follow = null; }
function startFollow(getPos, name, done) {
  follow = { getPos, name, done };
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'citFollowBar';
    Object.assign(bar.style, { position: 'fixed', left: '50%', top: '96px', transform: 'translateX(-50%)', zIndex: 8, background: 'rgba(22,29,46,.92)',
      border: '1px solid rgba(255,255,255,.2)', borderRadius: '14px', padding: '6px 8px 6px 14px', color: '#fff', font: '14px system-ui,sans-serif',
      display: 'flex', alignItems: 'center', gap: '10px', maxWidth: '92vw' });
    document.body.appendChild(bar);
  }
  bar.innerHTML = '';
  const s = document.createElement('span'); s.textContent = `🎥 Following ${name}`;
  const x = document.createElement('button'); x.textContent = '✕ Stop'; x.style.minHeight = '36px'; x.onclick = stopFollow;
  bar.appendChild(s); bar.appendChild(x); bar.hidden = false; bar.style.display = 'flex';
}
G.on('frame', dt => {
  updateWalkers(dt);
  if (!follow) return;
  const p = follow.getPos();
  if (!p) { G.toast(follow.done || `🏁 ${follow.name} got where they were going!`, 'good'); stopFollow(); return; }
  const k = Math.min(1, dt * 6); G.cam.x += (p[0] - G.cam.x) * k; G.cam.y += (p[1] - G.cam.y) * k; G.clampCam();
});
G.on('key', e => { if (e.key === 'Escape' && follow) stopFollow(); return false; });
G.on('newCity', () => { stopFollow(); walkers = []; log.length = 0; G.ext.citizens = { v: 1 }; });
G.on('load', () => { stopFollow(); walkers = []; log.length = 0; if (!G.ext.citizens) G.ext.citizens = { v: 1 }; });

function openCard(p, getPos, doing, done) {
  const t = G.map[p.home];
  const html = `<div style="font-size:42px;text-align:center;line-height:1.1">${p.face}</div>
    <div class="row"><span>🏠 Home</span><b>${esc(homeText(p.home))}</b></div>
    <div class="row"><span>🎂 Age</span><b>${p.age}</b></div>
    <div class="row"><span>💼 Job</span><b>${esc(jobText(p))}</b></div>
    ${doing ? `<div class="row"><span>📍 Now</span><b>${esc(doing)}</b></div>` : ''}
    <div class="row"><span>Mood</span><b>${p.mood[1]} ${p.mood[2]}</b></div>
    <p style="font-size:16px;margin:12px 0;color:#fff">💭 “${esc(p.thought)}”</p>
    <button class="big primary" id="citFollow">🎥 Follow</button>
    <button class="big" id="citHome">🏠 Show home</button>`;
  G.ui.modal('citizen', p.name, html);
  const f = G.$('citFollow'), hb = G.$('citHome');
  if (f) f.onclick = () => { G.ui.closeModal('citizen'); startFollow(getPos, p.name, done); };
  if (hb) hb.onclick = () => { G.ui.closeModal('citizen'); stopFollow(); if (t) { G.centerOn(p.home); G.setTool('inspect'); G.sel = p.home; G.renderInfo(); } };
  return true;
}
G.citizens = { person, jobText, tileIssues, THOUGHTS: T, walkers: () => walkers, log: [], follow: startFollow, stopFollow,
  following: () => follow, openCard };
const log = G.citizens.log;

G.on('inspectClick', (i, sx, sy) => {
  const z = G.cam.z, R = Math.max(9, 9 * z);
  let best = null, bd = R * R;
  const test = (wp, o, kind) => { const s = G.w2s(wp[0], wp[1] - 3); const d = (s.x - sx) ** 2 + (s.y - sy) ** 2; if (d < bd) { bd = d; best = { o, kind }; } };
  if (G.traffic) for (const c of G.traffic.cars) test(G.traffic.carWorld(c), c, 'car');
  for (const w of walkers) test(walkerWorld(w), w, 'walk');
  if (!best) return false;
  const o = best.o;
  if (!G.map[o.home] || G.map[o.home].b !== 'R') return false;
  const p = person(o.home, o.k !== undefined ? o.k : o.who);
  if (best.kind === 'car') {
    return openCard(p, () => o.gone ? null : G.traffic.carWorld(o), o.toWork ? '🚗 Driving to work' : '🚗 Driving home',
      `🏁 ${p.name} arrived ${o.toWork ? 'at work' : 'home'}!`);
  }
  return openCard(p, () => o.gone ? null : walkerWorld(o), '🚶 Out for a walk', `🏠 ${p.name} went inside.`);
});

// ---------- City Chatter ----------
function chatter() {
  const tally = {}, m = G.map; let total = 0;
  for (let h = 0; h < m.length; h++) {
    const t = m[h]; if (t.b !== 'R' || !t.lvl) continue;
    const n = G.residents(t), s = Math.min(3, n);
    for (let k = 0; k < s; k++) { const p = person(h, k); tally[p.key] = (tally[p.key] || 0) + n / s; }
    total += n;
  }
  const rows = Object.entries(tally).map(([key, n]) => ({ key, n, share: total ? n / total : 0, bad: !!T[key].bad }));
  rows.sort((a, b) => (b.bad - a.bad) || (b.n - a.n));
  return { rows, total };
}
G.citizens.chatter = chatter;
function addLog() {
  const homes = G.traffic ? G.traffic.homes() : [];
  if (!homes.length) return;
  const h = homes[(Math.random() * homes.length) | 0], t = G.map[h]; if (!t || t.b !== 'R' || !t.lvl) return;
  const p = person(h, (Math.random() * Math.min(8, G.residents(t))) | 0);
  log.unshift({ face: p.face, name: p.name, thought: p.thought, date: G.dateText() });
  if (log.length > 15) log.length = 15;
}
G.on('day', d => { if (d % 3 === 0) addLog(); });
function openChatter() {
  if (log.length < 5) for (let k = 0; k < 6; k++) addLog();
  const { rows, total } = chatter();
  let html = '';
  if (!total) html = '<p>Nobody lives here yet! Zone some 🏠 Homes and they will tell you what they think.</p>';
  else {
    const bad = rows.filter(r => r.bad), good = rows.filter(r => !r.bad);
    html += `<p>What ${G.fmt(total)} people are saying about ${esc(G.cityName)}:</p>`;
    const bar = (r, col) => `<div style="background:rgba(255,255,255,.08);border-radius:6px;height:8px;margin:3px 0 2px"><div style="width:${Math.max(3, Math.round(r.share * 100))}%;height:8px;border-radius:6px;background:${col}"></div></div>`;
    if (bad.length) {
      html += '<h3 style="margin:10px 0 4px">😠 Top complaints</h3>';
      for (const r of bad.slice(0, 6)) html += `<div style="margin:6px 0"><div class="row" style="border:0;padding:0"><span>${esc(T[r.key].txt[0])}</span><b>${Math.round(r.share * 100)}%</b></div>${bar(r, '#ff7a6b')}<div style="font-size:13px;color:#9fb0c8">💡 ${esc(T[r.key].tip)}</div></div>`;
    } else html += '<p>🎉 Nobody is complaining. Great job, Mayor!</p>';
    if (good.length) {
      html += '<h3 style="margin:12px 0 4px">😃 What people love</h3>';
      for (const r of good.slice(0, 5)) html += `<div style="margin:6px 0"><div class="row" style="border:0;padding:0"><span>${esc(T[r.key].txt[0])}</span><b>${Math.round(r.share * 100)}%</b></div>${bar(r, '#5fdc79')}</div>`;
    }
    if (log.length) {
      html += '<h3 style="margin:12px 0 4px">💬 Overheard lately</h3>';
      for (const l of log.slice(0, 8)) html += `<div class="row"><span>${l.face} ${esc(l.name)}</span><b style="font-weight:400;text-align:right">${esc(l.thought)}</b></div>`;
    }
  }
  G.ui.modal('chatter', '💬 City Chatter', html);
}
G.citizens.openChatter = openChatter;
G.on('ready', () => { G.ui.topButton('💬', 'City Chatter: what your citizens think', openChatter); });
})();
