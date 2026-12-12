// City Builder UI: top stats, toolbar (with category pop-ups), info panel, toasts, windows, menu, start screen, sound.
// For features:
//   G.ui.modal(id, title, html | element, { wide, onClose }) -> the card element (re-uses one window per id)
//   G.ui.closeModal(id)
//   G.ui.menuButton(label, fn)          adds a button to the ☰ menu
//   G.ui.topButton(icon, title, fn)     adds a small button to the top bar, returns it
//   G.ui.startOption(html | element, where)  adds controls to the start screen: where 'setup' (default) = the new-city
//                                       choices shown after "Build a new city" (read them in G.filter('newCityOpts')),
//                                       'more' = extra buttons always on the start screen (like challenges)
//   G.toast(msg, 'good' | 'bad' | '')   G.moneyPop(text, good)
//   G.filter('infoRows', rows, i)       add [label, value] rows to the Inspect panel
//   G.emit('updateUI')                  after the top bar refreshes
(() => {
'use strict';
const $ = id => document.getElementById(id);
G.$ = $;
G.ui = {};

// ---------- toolbar ----------
let openCat = '';
G.buildToolbar = () => {
  const bar = $('tools'); bar.innerHTML = '';
  const main = G.tools.filter(t => !t.cat && G.toolUnlocked(t) && t.id !== 'pan' && (!G.viewOnly || t.id === 'inspect'));
  const cats = G.viewOnly ? [] : Object.keys(G.CATS).filter(c => G.tools.some(t => t.cat === c)); // looking at a shared city: Inspect + Move only
  if (G.viewOnly) openCat = '';
  const add = (el) => bar.appendChild(el);
  const btn = (icon, name, sub, on, fn, title, locked) => {
    const b = document.createElement('button'); b.className = 'tool' + (on ? ' on' : '') + (locked ? ' locked' : '');
    b.innerHTML = `<span class="ic">${icon}</span><span class="nm">${name}</span><span class="ct">${sub || '&nbsp;'}</span>`;
    b.title = title || name; b.onclick = fn; return b;
  };
  main.forEach(t => add(btn(t.icon, t.name, t.cost ? '$' + G.fmt(t.cost) : '', G.tool === t.id, () => G.setTool(t.id), t.name + (t.key ? ` (${t.key})` : ''))));
  for (const c of cats) {
    const C = G.CATS[c], active = G.TOOL[G.tool] && G.TOOL[G.tool].cat === c;
    const cur = active ? G.TOOL[G.tool] : null;
    add(btn(cur ? cur.icon : C.icon, C.name, cur ? cur.name : '▲', active || openCat === c, () => { openCat = openCat === c ? '' : c; G.buildToolbar(); }));
  }
  const pan = G.TOOL.pan; if (pan) add(btn(pan.icon, pan.name, '', G.tool === 'pan', () => G.setTool('pan')));
  const pop = $('catpop');
  if (openCat && G.CATS[openCat]) {
    pop.innerHTML = `<div class="cattitle">${G.CATS[openCat].icon} ${G.CATS[openCat].name}</div>`;
    const row = document.createElement('div'); row.className = 'catrow';
    for (const t of G.tools.filter(t => t.cat === openCat)) {
      const un = G.toolUnlocked(t);
      row.appendChild(btn(t.icon, t.name, un ? (t.cost ? '$' + G.fmt(t.cost) : '') : '🔒', G.tool === t.id,
        () => { if (!un) { G.toast(`🔒 ${t.name}: ${t.lockedReason || 'not unlocked yet.'}`); return; } openCat = ''; G.setTool(t.id); },
        un ? t.name : `${t.name} — ${t.lockedReason || 'locked'}`, !un));
    }
    pop.appendChild(row); pop.hidden = false;
  } else pop.hidden = true;
};
G.on('toolsChanged', () => { if ($('tools')) G.buildToolbar(); });
G.setTool = id => {
  if (!G.TOOL[id] || (G.viewOnly && id !== 'pan')) id = 'inspect';
  G.tool = id;
  G.buildToolbar();
  const T = G.TOOL[id];
  $('tip').innerHTML = `<b>${T.icon} ${T.name}</b>${T.cost ? ' · $' + G.fmt(T.cost) : ''} — ${T.tip || ''}`;
  G.canvas.style.cursor = id === 'pan' ? 'grab' : 'crosshair';
  if (id !== 'inspect') { G.sel = -1; G.renderInfo(); }
  G.emit('toolChanged', id);
};

G.setSpeed = s => { G.speed = s; document.querySelectorAll('#speeds button').forEach(b => b.classList.toggle('on', +b.dataset.s === s)); };
function setBar(el, d) {
  const h = Math.abs(d) * 50;
  el.style.height = h + '%'; el.style.top = d >= 0 ? (50 - h) + '%' : '50%';
  el.style.background = d >= 0 ? '#5fdc79' : '#ff6b6b';
}
G.flowEstimate = () => {
  const S = G.S;
  return Math.round(G.filter('income', (S.pop * 4 + (S.cj + S.ij) * 3) * G.tax / 100)); // there are no monthly bills
};
G.updateUI = () => {
  const S = G.S;
  $('cityName').textContent = G.cityName;
  $('cityTitle').textContent = G.MILESTONES[G.msIdx][1];
  $('money').textContent = '$' + G.fmt(G.money); $('money').className = G.money < 0 ? 'neg' : '';
  const flow = G.flowEstimate();
  $('flow').textContent = `${flow >= 0 ? '+' : '−'}$${G.fmt(Math.abs(flow))}/mo`; $('flow').className = flow >= 0 ? 'pos' : 'neg';
  $('pop').textContent = G.fmt(S.pop);
  $('happy').textContent = Math.round(S.happy) + '%';
  $('jobs').textContent = G.fmt(S.cj + S.ij);
  $('powerS').textContent = `${G.fmt(S.pUse)}/${G.fmt(S.pSup)}`; $('powerS').className = S.noPow ? 'neg' : '';
  $('waterS').textContent = `${G.fmt(S.wUse)}/${G.fmt(S.wSup)}`; $('waterS').className = S.noWat ? 'neg' : '';
  $('date').textContent = G.dateText();
  $('tax').textContent = G.tax + '%';
  setBar($('dR'), S.demR); setBar($('dC'), S.demC); setBar($('dI'), S.demI);
  G.emit('updateUI');
};
G.on('afterDay', () => { G.updateUI(); if (G.sel >= 0) G.renderInfo(); });

// ---------- inspect panel ----------
G.renderInfo = () => {
  const box = $('info');
  if (G.sel < 0 || G.sel >= G.N * G.N) { box.hidden = true; return; }
  const i = G.sel, t = G.map[i], [gx, gy] = G.xy(i), def = G.buildings[t.b];
  const yes = v => v ? '✅' : '❌';
  let rows = [];
  if (t.b === 'R') rows.push(['Residents', G.residents(t)]);
  if (t.b === 'C' || t.b === 'I') rows.push(['Jobs', G.jobsOf(t)]);
  if (G.isZone(t.b)) {
    rows.push(['Road nearby', yes(G.near[i])], ['Power', yes(t.pow)], ['Water', yes(t.wat)], ['Can grow to', `level ${G.levelCap(t, i)}`]);
  } else if (def) {
    if (def.supplies && def.supplies.power) rows.push(['Makes', def.supplies.power + ' power']); else if (def.power) rows.push(['Power', yes(t.pow)]);
    if (def.supplies && def.supplies.water) rows.push(['Makes', def.supplies.water + ' water']);
  }
  if (!t.water) rows.push(['Land value', Math.round(G.des[i] * 100) + '%'], ['Pollution', Math.max(0, G.pol[i]).toFixed(1)]);
  if (t.h) rows.push(['Height', t.h]);
  rows.push(['Police / Fire / School', `${G.cov.police[i] ? '🚓' : '·'} ${G.cov.fire[i] ? '🚒' : '·'} ${G.cov.school[i] ? '🏫' : '·'}`]);
  if (t.fire) rows.push(['Status', '🔥 On fire!']);
  if (!G.owned[i]) rows.push(['Owner', 'Not yours yet']);
  rows = G.filter('infoRows', rows, i);
  box.innerHTML = `<button class="x" id="infoX">✕</button><h3>${G.nameOf(t)}</h3>` + rows.map(r => `<div class="row"><span>${r[0]}</span><b>${r[1]}</b></div>`).join('') +
    `<div class="row"><span>Tile</span><b>${gx}, ${gy}</b></div>`;
  box.hidden = false;
  $('infoX').onclick = () => { G.sel = -1; G.renderInfo(); };
};

// ---------- toasts ----------
G.toast = (msg, kind = '') => {
  const el = document.createElement('div'); el.className = 'toast ' + kind; el.textContent = msg;
  const box = $('toasts'); box.appendChild(el); while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.remove(), 4500);
};
G.moneyPop = (text, good) => {
  const el = document.createElement('div'); el.className = 'mpop ' + (good ? 'pos' : 'neg'); el.textContent = text;
  const r = $('money').getBoundingClientRect(); el.style.left = r.left + 'px'; el.style.top = (r.bottom + 4) + 'px';
  document.body.appendChild(el); setTimeout(() => el.remove(), 3000);
};

// ---------- sound ----------
// One shared AudioContext (browsers only allow sound after the player has clicked or tapped).
let AC = null, master = null, lastClick = 0;
G.audio = () => {
  if (!AC) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    AC = new C(); master = AC.createGain(); master.gain.value = 1; master.connect(AC.destination);
  }
  if (AC.state === 'suspended' && AC.resume) AC.resume().catch(() => {});
  return { ctx: AC, out: master };
};
G.beep = (f = 440, d = .06, type = 'square', v = .04) => {
  if (!G.sound) return;
  try {
    const a = G.audio(); if (!a) return; const ac = a.ctx;
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(v, ac.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + d);
    o.connect(g).connect(a.out); o.start(); o.stop(ac.currentTime + d + .02);
  } catch (e) { }
};
G.click = () => { const n = performance.now(); if (n - lastClick > 70) { G.beep(520 + Math.random() * 120, .04, 'square', .025); lastClick = n; } };

// ---------- windows ----------
G.ui.modal = (id, title, content, o = {}) => {
  let m = $('m-' + id);
  if (!m) {
    m = document.createElement('div'); m.className = 'modal'; m.id = 'm-' + id;
    m.innerHTML = `<div class="card${o.wide ? ' wide' : ''}"><button class="x mx">✕</button><h2></h2><div class="body"></div></div>`;
    m.addEventListener('pointerdown', e => { if (e.target === m) G.ui.closeModal(id); });
    m.querySelector('.mx').onclick = () => G.ui.closeModal(id);
    document.body.appendChild(m);
  }
  m._onClose = o.onClose;
  m.querySelector('h2').textContent = title;
  const body = m.querySelector('.body');
  if (typeof content === 'string') body.innerHTML = content; else { body.innerHTML = ''; if (content) body.appendChild(content); }
  m.hidden = false;
  return m.querySelector('.card');
};
G.ui.closeModal = id => { const m = $('m-' + id); if (m && !m.hidden) { m.hidden = true; if (m._onClose) m._onClose(); } };
// An in-game "Are you sure?" window (the browser's confirm() is blocked in some places, like embedded pages).
G.ui.confirm = (text, onYes, yesLabel = 'Yes') => {
  const card = G.ui.modal('confirm', '🤔 Are you sure?',
    `<p>${text}</p><button class="big primary" data-yes="1">${yesLabel}</button><button class="big" data-no="1">No, go back</button>`);
  card.parentNode.style.zIndex = 20;
  card.onclick = e => {
    const b = e.target.closest && e.target.closest('button');
    if (!b) return;
    if (b.dataset.yes) { G.ui.closeModal('confirm'); onYes(); } else if (b.dataset.no) G.ui.closeModal('confirm');
  };
};
G.ui.menuButton = (label, fn) => {
  const b = document.createElement('button'); b.className = 'big'; b.textContent = label;
  b.onclick = () => { $('menu').hidden = true; fn(); };
  $('menuExtra').appendChild(b); return b;
};
G.ui.topButton = (icon, title, fn) => {
  const b = document.createElement('button'); b.textContent = icon; b.title = title; b.onclick = fn;
  $('topExtra').appendChild(b); return b;
};
G.ui.startOption = (content, where = 'setup') => {
  const box = $(where === 'more' ? 'startMore' : 'startExtra');
  if (typeof content === 'string') box.insertAdjacentHTML('beforeend', content); else box.appendChild(content);
};

// ---------- overlay select ----------
function buildOverlays() {
  const sel = $('overlay'); sel.innerHTML = '<option value="">🗺️ Normal view</option>' + G.overlays.map(o => `<option value="${o.id}">${o.label}</option>`).join('');
  sel.value = G.overlay;
}
G.on('overlaysChanged', () => { if ($('overlay')) buildOverlays(); });

// ---------- wiring ----------
G.initUI = () => {
  buildOverlays();
  document.querySelectorAll('#speeds button').forEach(b => b.onclick = () => G.setSpeed(+b.dataset.s));
  $('taxUp').onclick = () => { if (G.viewOnly) return; G.tax = Math.min(20, G.tax + 1); G.recompute(); G.updateUI(); };
  $('taxDn').onclick = () => { if (G.viewOnly) return; G.tax = Math.max(0, G.tax - 1); G.recompute(); G.updateUI(); };
  $('overlay').onchange = e => { G.overlay = e.target.value; e.target.blur(); };
  $('dayBtn').onclick = () => { G.dayCycle = !G.dayCycle; $('dayBtn').classList.toggle('on', !G.dayCycle); G.toast(G.dayCycle ? '🌗 Day and night on' : '☀️ Always daytime'); };
  $('sndBtn').onclick = () => { G.sound = !G.sound; $('sndBtn').textContent = G.sound ? '🔊' : '🔇'; };
  $('menuBtn').onclick = () => { $('menu').hidden = false; };
  $('mClose').onclick = () => { $('menu').hidden = true; };
  $('mSave').onclick = () => { G.save(); G.toast('💾 City saved!', 'good'); $('menu').hidden = true; };
  $('mHelp').onclick = () => { $('menu').hidden = true; $('help').hidden = false; };
  $('mNew').onclick = () => { $('menu').hidden = true; G.save(); G.playing = false; G.showStart(); G.ui.openCities(); };
  $('mX').onclick = () => { $('menu').hidden = true; };
  $('hX').onclick = () => { $('help').hidden = true; };
  $('menu').addEventListener('pointerdown', e => { if (e.target === $('menu')) $('menu').hidden = true; });
  $('help').addEventListener('pointerdown', e => { if (e.target === $('help')) $('help').hidden = true; });
  $('citiesBtn').onclick = () => G.ui.openCities('cities');
  $('chalBtn').onclick = () => G.ui.openCities('chal');
  $('tabCities').onclick = () => G.ui.drawerTab('cities');
  $('tabChal').onclick = () => G.ui.drawerTab('chal');
  $('dX').onclick = () => G.ui.closeCities();
  $('cityDrawer').addEventListener('pointerdown', e => { if (e.target === $('cityDrawer')) G.ui.closeCities(); });
  addEventListener('keydown', e => { // Esc closes the top-most window
    if (e.key !== 'Escape') return;
    // highest z-index wins; on a tie the later one in the page is drawn on top (the start screen can't be closed)
    let top = null, topZ = -Infinity;
    document.querySelectorAll('.modal:not(#start), #cityDrawer').forEach(m => {
      if (m.hidden) return;
      const z = +getComputedStyle(m).zIndex || 0;
      if (z >= topZ) { top = m; topZ = z; }
    });
    if (!top) return;
    // the account page can't be closed until someone signs in or picks 🎮 Play as guest (else new cities save as guest)
    if (top.id === 'acctScreen' && G.accounts && G.accounts.mustPick && G.accounts.mustPick()) return;
    if (top.id === 'cityDrawer') G.ui.closeCities(); else if (top.id.startsWith('m-')) G.ui.closeModal(top.id.slice(2)); else top.hidden = true;
  });
  $('hClose').onclick = () => { $('help').hidden = true; };
  document.querySelector('#help .htabs').onclick = e => { // How to play tabs
    const b = e.target.closest('button'); if (!b) return;
    document.querySelectorAll('#help .htabs button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('#help .hpage').forEach(p => { p.hidden = p.dataset.h !== b.dataset.h; });
  };
  $('sHelp').onclick = () => { $('help').hidden = false; };
  // first tap shows the name, map type and size; the second one builds
  $('newBtn').onclick = () => {
    if ($('newSetup').hidden) { setupOpen(true); return; }
    if (!G.ui.nameOk()) return;
    G.newCity({ name: $('nameIn').value.trim() || 'New Immaniville' }); $('nameIn').value = '';
  };
  $('setupBack').onclick = () => setupOpen(false);
  G.ui.nameOk = () => {
    const el = $('nameIn');
    const bad = G.badName(el.value); el.classList.toggle('badName', bad); $('nameErr').hidden = !bad;
    if (bad) { if ($('newSetup').hidden) G.toast('🚫 Invalid Name', 'bad'); el.focus(); }
    return !bad;
  };
  $('nameIn').addEventListener('input', () => { $('nameIn').classList.remove('badName'); $('nameErr').hidden = true; });
  $('nameIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('newBtn').click(); });
  $('cityList').onclick = e => {
    const b = e.target.closest && e.target.closest('button'); if (!b) return;
    const c = G.cities().find(x => x.id === b.dataset.id); if (!c) return;
    if (b.dataset.act === 'del') {
      G.ui.confirm(`Delete "${c.name}" forever? This can't be undone.`, () => { G.deleteCity(c.id); G.showStart(); }, '🗑️ Delete it');
      return;
    }
    const d = G.loadSave(c.id);
    if (!d) { G.toast(`😕 "${c.name}" could not be opened.`, 'bad'); return; }
    G.ui.closeCities(); $('start').hidden = true; G.loadData(d); G.toast(`👋 Welcome back to ${G.cityName}!`, 'good');
  };
};
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const SIZE_NAMES = { 32: 'Small', 48: 'Medium', 64: 'Large', 96: 'Huge' };
function setupOpen(on) {
  $('newSetup').hidden = !on; $('setupBack').hidden = !on; $('startMain').hidden = on;
  $('newBtn').textContent = on ? '✅ Start building' : G.cities().length ? '🏗️ Build another city' : '🏗️ Build a new city';
  if (on && window.matchMedia && matchMedia('(pointer: fine)').matches) $('nameIn').focus();
}
// The drawer has two tabs that never mix: 🏙️ My Cities (your own cities) and 🏆 Challenges (features/scenarios.js
// fills #chalList when G.emit('drawerTab', 'chal') fires). Challenge runs are saved apart from cities (js/core.js).
G.ui.tab = 'cities';
G.ui.drawerTab = tab => {
  G.ui.tab = tab === 'chal' ? 'chal' : 'cities';
  const chal = G.ui.tab === 'chal';
  $('tabCities').classList.toggle('on', !chal); $('tabChal').classList.toggle('on', chal);
  $('cityList').hidden = chal; $('chalList').hidden = !chal;
  if (!chal) renderCities();
  G.emit('drawerTab', G.ui.tab);
};
G.ui.openCities = (tab = 'cities') => { $('cityDrawer').hidden = false; G.ui.drawerTab(tab); };
G.ui.closeCities = () => { $('cityDrawer').hidden = true; };
G.showStart = () => {
  const list = G.cities(); $('start').hidden = false;
  $('citiesCount').textContent = list.length ? `${list.length} ${list.length === 1 ? 'city' : 'cities'}` : 'No cities yet';
  renderCities();
  setupOpen(false);
  G.emit('showStart');
};
function renderCities() {
  const list = G.cities();
  $('cityList').innerHTML = !list.length ? '<p class="empty">No cities yet. Tap 🏗️ Build a new city to start one!</p>' : list.map(c =>
    `<div class="cityRow"><button class="big cityGo" data-id="${esc(c.id)}"><b>${c.id === G.cityId ? '▶ ' : ''}${esc(c.name)}</b>` +
    `<small>👥 ${G.fmt(c.pop || 0)} · 💲${G.fmt(c.money || 0)} · Year ${Math.floor((c.day || 0) / 360) + 1}${SIZE_NAMES[c.N] ? ' · ' + SIZE_NAMES[c.N] : ''}</small></button>` +
    `<button class="big cityDel" data-id="${esc(c.id)}" data-act="del" title="Delete ${esc(c.name)}">🗑️</button></div>`).join('');
}
G.on('begin', () => { $('start').hidden = true; });
})();
