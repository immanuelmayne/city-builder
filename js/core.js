// City Builder core: game state, hooks, registries, map, simulation and saving.
// Everything shared lives on the global `G`. Feature files (features/*.js) plug in through
// G.on / G.filter / G.ask hooks and the register* functions, and never declare globals.
(() => {
'use strict';

const G = window.G = {
  N: 48, TW: 64, TH: 32, HW: 32, HH: 16, EL: 8, // EL: pixels per elevation step
  map: [], cityName: 'City', day: 0, tax: 9, msIdx: 0, speed: 1, acc: 0,
  playing: false, sel: -1, tool: 'road', overlay: '', dayCycle: true, sound: true,
  opts: {},     // options the city was created with: { name, seed, size, mapType, scenario, ... }
  ext: {},      // per-feature saved state: G.ext.<feature> = { ... } (saved and loaded automatically)
  flags: { coreCars: true },
  lastIncome: 0, lastExp: 0, moveIns: 0,
  cov: {},      // coverage maps by name: police, fire, school, plus any a feature registers
};

// Money can never go below $0: purchases check first, and this guard catches anything else.
{
  let money = 25000;
  Object.defineProperty(G, 'money', { enumerable: true,
    get: () => money,
    set: v => { v = Number(v); money = Number.isFinite(v) ? Math.max(0, Math.round(v)) : money; } });
}

// ---------- hooks ----------
// G.on(name, fn)            event listener          G.emit(name, ...args)
// G.filter(name, value, ..) each listener may return a new value (undefined keeps it)
// G.ask(name, ...args)      true as soon as one listener returns true (lets a feature take over)
// Hooks run thousands of times per frame (per tile), so they take fixed arguments (up to 7) instead of
// building argument arrays: fewer throwaway objects means fewer garbage-collection pauses.
const hooks = {}, broken = new Set();
function report(fn, name, e) {
  if (!broken.has(fn)) { broken.add(fn); console.error(`City Builder hook "${name}" failed:`, e); }
}
// G.sfx(name): ask the sound pack (features/sounds.js) to play a named sound effect
G.sfx = name => G.emit('sfx', name);
G.on = (name, fn) => { hooks[name] = (hooks[name] || []).concat(fn); return fn; };
G.off = (name, fn) => { const l = hooks[name]; if (l) hooks[name] = l.filter(f => f !== fn); };
// (on/off replace the array, so a listener list never changes while it is being run)
G.emit = (name, a, b, c, d, e, f, g) => {
  const l = hooks[name]; if (!l) return;
  for (let k = 0; k < l.length; k++) { try { l[k](a, b, c, d, e, f, g); } catch (err) { report(l[k], name, err); } }
};
G.filter = (name, v, a, b, c, d, e, f) => {
  const l = hooks[name]; if (!l) return v;
  for (let k = 0; k < l.length; k++) { try { const r = l[k](v, a, b, c, d, e, f); if (r !== undefined) v = r; } catch (err) { report(l[k], name, err); } }
  return v;
};
G.ask = (name, a, b, c, d, e, f, g) => {
  const l = hooks[name]; if (!l) return false;
  for (let k = 0; k < l.length; k++) { try { if (l[k](a, b, c, d, e, f, g)) return true; } catch (err) { report(l[k], name, err); } }
  return false;
};

// ---------- helpers ----------
G.mulberry32 = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
G.hsh = (a, b, c) => { const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return s - Math.floor(s); };
G.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
G.fmt = n => Math.round(n).toLocaleString();
G.idx = (x, y) => y * G.N + x;
G.inb = (x, y) => x >= 0 && y >= 0 && x < G.N && y < G.N;
G.xy = i => [i % G.N, (i / G.N) | 0];
G.isZone = b => b === 'R' || b === 'C' || b === 'I';
G.anchorOf = i => { const t = G.map[i]; return t && t.b === 'part' ? t.p : i; };
// city names: no rude or potty words (also catches p00py, p.o.o.p, poooop)
const RUDE_PART = ['poop', 'fart', 'butth', 'fuck', 'fuk', 'shit', 'bitch', 'cunt', 'asshole', 'bastard', 'damn', 'crap', 'piss', 'wank', 'twat',
  'slut', 'whore', 'porn', 'nazi', 'penis', 'vagina', 'boob', 'nigg', 'fag', 'retard', 'dildo', 'stupid', 'idiot', 'diarrh', 'vomit', 'barf', 'booger', 'snot'];
const RUDE_WORD = ['poo', 'poos', 'pee', 'pees', 'peepee', 'wee', 'weewee', 'butt', 'butts', 'bum', 'bums', 'ass', 'arse', 'dick', 'cock', 'sex', 'sexy', 'tit', 'tits',
  'turd', 'turds', 'dumb', 'hell', 'suck', 'sucks', 'loser', 'puke', 'pooh', 'toot', 'stinky', 'smelly', 'dork', 'nerd'];
// real names and places that happen to hide a rude part (Scunthorpe, Matsushita, Harshit, Saltwater...) - cut out before checking
// no lookbehind here: older iPad Safari (before 16.4) cannot read it and the whole game would fail to start
const SAFE_PART = /scunthorp|([aeiou])shita|s+h+i+t+a+k+e|[kr]shit|fuku|farthing|twater|scrap|peniston|nazi[ramh]|fag[ai]n|barf(?:ord|ield)/g;
const rx = w => new RegExp(w.split('').map(c => c + '+').join(''));
const RUDE_P = RUDE_PART.map(rx), RUDE_W = RUDE_WORD.map(w => new RegExp('^' + rx(w).source + '$'));
G.badName = name => {
  const s = String(name || '').toLowerCase().replace(/[0@4]/g, c => ({ 0: 'o', '@': 'a', 4: 'a' })[c]).replace(/[1!|]/g, 'i').replace(/3/g, 'e').replace(/[5$]/g, 's').replace(/7/g, 't');
  const words = s.split(/[^a-z]+/).filter(Boolean);
  // rude parts only count inside one word, but tiny pieces stick together (p.o.o.p, fu ck, shi t, sc unt)
  const groups = [];
  let glue = false;
  for (const w of words) { if (groups.length && (glue || w.length === 1)) groups[groups.length - 1] += w; else groups.push(w); glue = w.length <= 2; }
  const rudePart = g => { const cut = g.replace(SAFE_PART, (m, v) => (v || '') + '-'); return RUDE_P.some(r => r.test(cut)); };
  return groups.some(rudePart) || words.concat(groups).some(w => RUDE_W.some(r => r.test(w)));
};
G.dateText = () => `${G.MONTHS[Math.floor(G.day / 30) % 12]} ${G.day % 30 + 1}, Year ${Math.floor(G.day / 360) + 1}`;

G.RES = [0, 12, 40, 110]; G.CJOB = [0, 8, 25, 60]; G.IJOB = [0, 12, 30, 70];
G.MAXLVL = 3;
G.MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
G.SPEEDS = [0, 1, 3, 8]; G.DAY_SEC = 6; // one day = one full day/night cycle (6 seconds at normal speed)
// time of day 0..24: each new day starts at sunrise (6 AM)
G.hour = () => (6 + Math.min(1, Math.max(0, G.acc / G.DAY_SEC)) * 24) % 24;
G.MOVE_IN_FEE = 5;
G.START_DAY = 90; // new cities start on Apr 1 (spring), Year 1
G.LVNAMES = { R: ['Zoned lot', 'Cottage', 'Townhouse', 'Apartment Tower'], C: ['Zoned lot', 'Corner Shop', 'Office Block', 'Skyscraper'],
  I: ['Zoned lot', 'Workshop', 'Factory', 'Heavy Industry'] };
G.ZONE_NAMES = { R: 'Homes', C: 'Shops', I: 'Factories' };
G.MILESTONES = [[0, 'Empty land'], [30, 'Hamlet'], [200, 'Village'], [1000, 'Town'], [4000, 'City'], [12000, 'Big City'], [30000, 'Metropolis'], [70000, 'Megalopolis']];

// residents / jobs a zone tile provides (features may change these through filters)
G.residents = t => G.filter('residents', G.RES[t.lvl] || 0, t);
G.jobsOf = t => t.b === 'C' ? G.filter('jobs', G.CJOB[t.lvl] || 0, t) : t.b === 'I' ? G.filter('jobs', G.IJOB[t.lvl] || 0, t) : 0;

// ---------- registries ----------
// Tools: { id, icon, name, cost, drag, tip, cat, key, unlock(): bool, canPlace(i): {ok, reason, cost} | null, apply(i, dragging): bool }
//  cat '' shows on the main bar; any other cat ('util', 'service', 'transit', 'landmark', 'land', ...) shows in that category's pop-up.
G.tools = []; G.TOOL = {};
G.CATS = { util: { icon: '⚡', name: 'Utilities' }, service: { icon: '🏛️', name: 'Services' }, transit: { icon: '🚌', name: 'Transit' },
  landmark: { icon: '🗿', name: 'Landmarks' }, land: { icon: '⛰️', name: 'Land' } };
G.registerCategory = (id, icon, name) => { G.CATS[id] = { icon, name }; G.emit('toolsChanged'); };
G.registerTool = t => {
  t = Object.assign({ cost: 0, cat: '', tip: '' }, t);
  if (G.TOOL[t.id]) G.tools[G.tools.indexOf(G.TOOL[t.id])] = t; else G.tools.push(t);
  G.TOOL[t.id] = t; G.emit('toolsChanged'); return t;
};
G.toolUnlocked = t => !t.unlock || !!t.unlock();

// Buildings: G.registerBuilding(type, {
//   name, icon, size: 1 (or 2, 3 for N×N), cost, upkeep (per month), power: need (default 4), water: need (default 2),
//   supplies: { power: n, water: n }, cover: 'police' (coverage map name), radius,
//   pollution: [strength, radius], green: [strength, radius], burnable (default true), onWater (default false),
//   draw(t, x, y, gx, gy, i) -> drawn at the front tile of the footprint; x,y is the footprint's centre on screen
//   desc, tool: false | { cat, tip, key, unlock } (a matching tool is registered unless tool === false) })
G.buildings = {};
G.registerBuilding = (type, def) => {
  def = Object.assign({ name: type, icon: '🏢', size: 1, cost: 100, upkeep: 0, power: 4, water: 2, burnable: true }, def);
  def.type = type; G.buildings[type] = def;
  if (def.cover && !G.cov[def.cover]) G.cov[def.cover] = new Uint8Array(G.N * G.N);
  if (def.tool !== false) {
    const tt = def.tool || {};
    G.registerTool(Object.assign({ id: type, icon: def.icon, name: def.name, cost: def.cost, cat: 'service',
      tip: def.desc || '', radius: def.radius, size: def.size }, tt));
  }
  return def;
};

// Map overlays: { id, label, color(i): css color | null }
G.overlays = [];
G.registerOverlay = o => { G.overlays.push(o); G.emit('overlaysChanged'); };

// Map generators: G.mapGenerators[type] = (rnd, opts) => fills G.map (already sized, all grass)
G.mapGenerators = {};

// ---------- map ----------
G.newTile = v => ({ water: false, tree: false, b: '', lvl: 0, v, fire: 0, pow: false, wat: false, bad: 0, h: 0, p: -1 });
const MAPS = ['pol', 'green', 'des', 'near', 'owned'];
G.allocMaps = n => {
  G.N = n;
  G.pol = new Float32Array(n * n); G.green = new Float32Array(n * n); G.des = new Float32Array(n * n);
  G.near = new Uint8Array(n * n); G.owned = new Uint8Array(n * n).fill(1);
  for (const k in G.cov) G.cov[k] = new Uint8Array(n * n);
  G.emit('allocMaps', n);
};
G.allocMaps(48);

G.mapGenerators.classic = (rnd) => {
  const N = G.N, map = G.map;
  const lakes = 2 + (rnd() * 2 | 0) + (N > 60 ? 2 : 0);
  for (let l = 0; l < lakes; l++) {
    const cx = rnd() * N, cy = rnd() * N, r = 2.5 + rnd() * 4;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = Math.hypot(x - cx, y - cy) + (rnd() - .5) * 1.4;
      if (d < r) map[y * N + x].water = true;
    }
  }
  let ry = 6 + rnd() * (N - 12);
  const side = rnd() < .5;
  for (let k = 0; k < N; k++) {
    ry = G.clamp(ry + (rnd() - .5) * 1.3, 2, N - 3);
    for (let w = 0; w < 2; w++) { const a = k, b = Math.round(ry) + w; map[side ? b * N + a : a * N + b].water = true; }
  }
  const forests = Math.round(9 * N * N / 2304);
  for (let f = 0; f < forests; f++) {
    const cx = rnd() * N, cy = rnd() * N, r = 2 + rnd() * 5;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = Math.hypot(x - cx, y - cy), t = map[y * N + x];
      if (d < r && !t.water && rnd() < .8 * (1 - d / r) + .1) t.tree = true;
    }
  }
  for (const t of map) if (!t.water && rnd() < .03) t.tree = true;
};

G.genMap = (seed, opts = {}) => {
  const rnd = G.mulberry32(seed);
  G.map = []; for (let i = 0; i < G.N * G.N; i++) G.map.push(G.newTile(rnd()));
  const gen = G.mapGenerators[opts.mapType] || G.mapGenerators.classic;
  gen(rnd, opts);
  for (const t of G.map) if (t.water) { t.tree = false; t.h = 0; }
};

// ---------- simulation ----------
function spread(arr, x, y, r, s) {
  const N = G.N;
  for (let dy = -r; dy <= r; dy++) { const yy = y + dy; if (yy < 0 || yy >= N) continue;
    for (let dx = -r; dx <= r; dx++) { const xx = x + dx; if (xx < 0 || xx >= N) continue;
      const d = Math.hypot(dx, dy); if (d <= r) arr[yy * N + xx] += s * (1 - d / (r + 1)); } }
}
function cover(arr, x, y, r) {
  const N = G.N;
  for (let dy = -r; dy <= r; dy++) { const yy = y + dy; if (yy < 0 || yy >= N) continue;
    for (let dx = -r; dx <= r; dx++) { const xx = x + dx; if (xx < 0 || xx >= N) continue;
      if (dx * dx + dy * dy <= r * r) arr[yy * N + xx] = 1; } }
}
G.spread = spread; G.cover = cover;

G.S = { pop: 0, cj: 0, ij: 0, roads: 0, upkeep: 0, pSup: 0, pUse: 0, wSup: 0, wUse: 0, happy: 50, demR: 1, demC: .5, demI: 1,
  zones: 0, noPow: 0, noWat: 0, noRoad: 0, counts: {}, roadList: [], workers: 0, unemp: 0 };

G.recompute = () => {
  const N = G.N, map = G.map, S = G.S, pol = G.pol, green = G.green, des = G.des, near = G.near;
  pol.fill(0); green.fill(0); near.fill(0);
  for (const k in G.cov) G.cov[k].fill(0);
  let pop = 0, cj = 0, ij = 0, roads = 0, upkeep = 0, pSup = 0, wSup = 0;
  const counts = {}, roadList = [];
  for (let i = 0; i < N * N; i++) {
    const t = map[i], x = i % N, y = (i / N) | 0;
    if (t.water) spread(green, x, y, 2, .25);
    if (t.tree && !t.b) { spread(green, x, y, 1, .2); spread(pol, x, y, 1, -.4); }
    if (!t.b || t.b === 'part') continue;
    counts[t.b] = (counts[t.b] || 0) + 1;
    if (t.b === 'road') {
      roads++; roadList.push(i); spread(pol, x, y, 1, .12);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > 2) continue;
        const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < N && yy < N) near[yy * N + xx] = 1;
      }
      continue;
    }
    if (t.b === 'R') { pop += G.residents(t); continue; }
    if (t.b === 'C') { cj += G.jobsOf(t); continue; }
    if (t.b === 'I') { ij += G.jobsOf(t); if (t.lvl) spread(pol, x, y, 4, G.filter('industryPollution', t.lvl * 2.2, t, i)); continue; }
    const def = G.buildings[t.b]; if (!def) continue;
    const s = def.size, cx = x + (s - 1) / 2, cy = y + (s - 1) / 2, rx = Math.round(cx), ry = Math.round(cy);
    upkeep += G.filter('upkeep', def.upkeep || 0, t.b, i);
    if (def.supplies) { if (def.supplies.power) pSup += def.supplies.power; if (def.supplies.water) wSup += def.supplies.water; }
    if (def.pollution) spread(pol, rx, ry, def.pollution[1] + (s - 1), def.pollution[0]);
    if (def.green) { spread(green, rx, ry, def.green[1] + (s - 1), def.green[0]); spread(pol, rx, ry, def.green[1] + (s - 1), -def.green[0] * 2.5); }
    if (def.cover) cover(G.cov[def.cover], rx, ry, G.filter('serviceRadius', def.radius || 8, t.b, i));
    G.emit('recomputeBuilding', t, i, def);
  }
  pSup = G.filter('powerSupply', pSup); wSup = G.filter('waterSupply', wSup);
  // share out power and water (zones in map order, buildings too)
  let pUse = 0, wUse = 0, zones = 0, noPow = 0, noWat = 0, noRoad = 0;
  for (let i = 0; i < N * N; i++) {
    const t = map[i], z = G.isZone(t.b), def = !z && t.b && t.b !== 'part' ? G.buildings[t.b] : null;
    if (!z && !(def && (def.power || def.water))) { t.pow = !!(def && def.supplies && def.supplies.power); t.wat = false; continue; }
    const pn = z ? 1 + t.lvl * 2 : def.power, wn = z ? Math.max(1, t.lvl * 2) : def.water;
    t.pow = !pn || pUse + pn <= pSup; if (t.pow) pUse += pn;
    t.wat = !wn || wUse + wn <= wSup; if (t.wat) wUse += wn;
    if (z) { zones++; if (!t.pow) noPow++; if (!t.wat && t.lvl >= 1) noWat++; if (!near[i]) noRoad++; }
  }
  // land value
  const cp = G.cov.police, cf = G.cov.fire, cs = G.cov.school;
  let hs = 0, hw = 0;
  for (let i = 0; i < N * N; i++) {
    const d = .42 + Math.min(.28, green[i] * .12) + (cp[i] ? .08 : 0) + (cf[i] ? .05 : 0) + (cs[i] ? .1 : 0)
      - Math.max(0, pol[i]) * .035 - (G.tax - 9) * .012;
    des[i] = G.clamp(d, 0, 1);
  }
  Object.assign(S, { pop, cj, ij, roads, upkeep, pSup, pUse, wSup, wUse, zones, noPow, noWat, noRoad, counts, roadList });
  G.emit('landValue', des); // features add their own land value effects here
  for (let i = 0; i < N * N; i++) { const t = map[i]; if (t.b === 'R' && t.lvl) { const r = G.residents(t); hs += des[i] * r; hw += r; } }
  const workers = pop * .55, jobs = cj + ij;
  const unemp = workers > 0 ? Math.max(0, workers - jobs) / workers : 0;
  S.workers = workers; S.unemp = unemp;
  S.happy = hw ? G.clamp(hs / hw * 100 + 12 - unemp * 35, 0, 100) : 50;
  const taxP = (G.tax - 9) * .045;
  S.demR = G.clamp((jobs - workers + 45) / (45 + pop * .08) - taxP, -1, 1);
  S.demC = G.clamp((pop * .2 - cj + 12) / (20 + pop * .04) - taxP, -1, 1);
  S.demI = G.clamp((pop * .3 - ij + 30) / (25 + pop * .05) - taxP, -1, 1);
  G.emit('recompute', S); // features may adjust S.happy, S.demR/C/I, etc.
  S.happy = G.clamp(S.happy, 0, 100);
  S.demR = G.clamp(S.demR, -1, 1); S.demC = G.clamp(S.demC, -1, 1); S.demI = G.clamp(S.demI, -1, 1);
};

G.levelCap = (t, i) => {
  const d = G.des[i], p = G.S.pop;
  let cap;
  if (t.b === 'R') cap = d >= .68 && p >= 400 ? 3 : d >= .45 ? 2 : 1;
  else if (t.b === 'C') cap = p >= 1200 && d >= .5 ? 3 : p >= 150 ? 2 : 1;
  else cap = p >= 900 ? 3 : p >= 120 ? 2 : 1;
  return G.filter('levelCap', cap, t, i);
};

// buildings grow 24 times a day (once every game hour), so cities build fast
G.GROW_PER_DAY = 24;
G.growTick = () => { G.recompute(); G.grow(); G.recompute(); };
G.simDay = () => {
  G.day++;
  G.recompute();
  G.grow();
  G.fires();
  G.emit('day', G.day);
  if (G.day % 30 === 0) G.monthEnd();
  G.recompute();
  G.emit('afterDay', G.day);
};
G.grow = () => {
  const S = G.S, map = G.map, near = G.near;
  const dem = { R: S.demR, C: S.demC, I: S.demI };
  for (let i = 0; i < G.N * G.N; i++) {
    const t = map[i];
    if (!G.isZone(t.b) || t.fire) continue;
    const d = dem[t.b];
    if (!near[i] || !t.pow) {
      t.bad++;
      if (t.bad > 15 && t.lvl > 0 && Math.random() < .08) G.setLevel(i, t.lvl - 1);
      continue;
    }
    t.bad = 0;
    const cap = G.levelCap(t, i);
    const p = G.filter('growChance', .012 + .05 * d, t, i);
    if (t.lvl < G.MAXLVL && t.lvl < cap && d > 0 && (t.lvl < 1 || t.wat) && Math.random() < p) {
      G.setLevel(i, t.lvl + 1);
    } else if (t.lvl > 0 && ((t.lvl > cap && Math.random() < .01) || (d < -.5 && Math.random() < .006) || (t.lvl >= 2 && !t.wat && Math.random() < .03))) {
      G.setLevel(i, t.lvl - 1);
    }
  }
};

// change a zone's level (pays the move-in fee for new residents)
G.setLevel = (i, lvl) => {
  const t = G.map[i], old = t.lvl;
  if (lvl === old) return;
  const before = t.b === 'R' ? G.residents(t) : 0;
  t.lvl = lvl;
  if (lvl > old) t.v = Math.random();
  if (t.b === 'R' && lvl > old) {
    const gain = Math.round(G.filter('moveInFee', Math.max(0, G.residents(t) - before) * G.MOVE_IN_FEE, t, i));
    if (gain > 0) { G.money += gain; G.moveIns += gain; G.floatText(i, `+$${G.fmt(gain)}`, '#7dff9b'); }
  }
  G.emit('levelChanged', i, old, lvl);
};

G.burnable = t => (G.isZone(t.b) && t.lvl > 0) || (t.b && t.b !== 'road' && t.b !== 'part' && t.b !== 'rubble' && (G.buildings[t.b] ? G.buildings[t.b].burnable !== false : true));
G.fires = () => {
  const N = G.N, map = G.map, cf = G.cov.fire, list = [];
  for (let i = 0; i < N * N; i++) if (map[i].fire) list.push(i);
  for (const i of list) {
    const t = map[i], x = i % N, y = (i / N) | 0;
    t.fire--;
    if (!cf[i]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy; if (!G.inb(xx, yy)) continue;
      const n = map[G.anchorOf(yy * N + xx)];
      if (!n.fire && G.burnable(n) && Math.random() < .07) n.fire = 12;
    }
    if (t.fire <= 0) {
      t.fire = 0;
      if (cf[i] && Math.random() < .6) continue; // firefighters saved it
      G.destroy(i, 'fire');
    }
  }
};
G.startFire = (i, quiet) => {
  i = G.anchorOf(i); const t = G.map[i], cf = G.cov.fire;
  if (t.fire || !G.burnable(t)) return false;
  t.fire = cf[i] ? 3 : 12;
  if (!quiet) G.toast(`🔥 Fire at a ${G.isZone(t.b) ? G.LVNAMES[t.b][t.lvl] : G.nameOf(t)}!${cf[i] ? ' Firefighters are on the way.' : ' Build a 🚒 Fire Station nearby.'}`, 'bad');
  G.emit('fireStarted', i);
  return true;
};
G.nameOf = t => t.water && !t.b ? 'Water' : t.tree && !t.b ? 'Forest' : G.isZone(t.b) ? `${G.LVNAMES[t.b][t.lvl]} (${G.ZONE_NAMES[t.b]})`
  : t.b === 'road' ? (t.water ? 'Bridge' : 'Road') : t.b === 'rubble' ? 'Rubble' : t.b === '' ? 'Empty land' : (G.buildings[t.b] ? G.buildings[t.b].name : t.b);

// destroy whatever is on a tile (fire, disasters...). Zones go back to empty lots, buildings and roads become rubble.
G.destroy = (i, cause = 'fire') => {
  i = G.anchorOf(i); const t = G.map[i];
  if (!t.b || t.b === 'rubble') { t.tree = false; return; }
  t.fire = 0;
  if (G.isZone(t.b)) { G.setLevel(i, 0); }
  else {
    const fp = G.footprint(i);
    for (const j of fp) { const u = G.map[j]; u.b = 'rubble'; u.lvl = 0; u.p = -1; u.fire = 0; }
  }
  G.emit('destroyed', i, cause);
};

G.monthEnd = () => {
  const S = G.S;
  const income = Math.max(0, Math.round(G.filter('income', (S.pop * 4 + (S.cj + S.ij) * 3) * G.tax / 100))); // taxes only ever add money
  // No monthly bills: money only ever goes down when the player buys something.
  G.lastIncome = income; G.lastExp = 0;
  G.money += income;
  if (income || G.moveIns) G.moneyPop(`💲 You collected $${G.fmt(income)} in taxes!${G.moveIns ? ` · Move-ins +$${G.fmt(G.moveIns)}` : ''}`, true);
  if (income > 0) collectTaxes(income);
  G.moveIns = 0;
  while (G.msIdx + 1 < G.MILESTONES.length && S.pop >= G.MILESTONES[G.msIdx + 1][0]) {
    G.msIdx++;
    const bonus = G.msIdx * 1000;
    G.money += bonus;
    G.toast(`🎉 ${G.cityName} is now a ${G.MILESTONES[G.msIdx][1]}! Bonus +$${G.fmt(bonus)}`, 'good');
    G.sfx('milestone');
    G.emit('milestone', G.msIdx);
  }
  G.emit('month', Math.floor(G.day / 30));
  if (G.day % 360 === 0) G.emit('year', G.day / 360);
  G.advisor();
  G.save();
};

// Show the mayor where the tax money comes from: "+$" over taxpayers and coins flying into the money counter.
function collectTaxes(income) {
  const payers = [];
  for (let i = 0; i < G.N * G.N; i++) { const t = G.map[i]; if (G.isZone(t.b) && t.lvl) payers.push(i); }
  if (!payers.length) return;
  const share = income / payers.length;
  for (let k = payers.length - 1; k > 0; k--) { const j = (Math.random() * (k + 1)) | 0; [payers[k], payers[j]] = [payers[j], payers[k]]; }
  for (const i of payers.slice(0, 30)) {
    const amt = Math.max(1, Math.round(share * (G.map[i].lvl / 2 + .5)));
    G.floatText(i, `+$${G.fmt(amt)}`, '#ffd23f');
    if (G.coinTo) G.coinTo(i);
  }
  G.sfx('taxes');
}

let lastTipKey = '', lastTipDay = -999;
G.advisor = () => {
  const S = G.S, c = S.counts, tips = [];
  if (!S.roads) tips.push(['road', '🛣️ Start by drawing some roads.']);
  if (S.zones && !c.power) tips.push(['nopow', '⚡ Your zones need electricity! Build a Power Plant.']);
  else if (S.noPow) tips.push(['lowpow', `⚡ Power shortage! ${S.noPow} lots have no power. Build another Power Plant.`]);
  if (S.pop > 40 && !c.water) tips.push(['nowat', "💧 Buildings can't grow past level 1 without water. Build a Water Tower."]);
  else if (S.noWat) tips.push(['lowwat', '💧 Water shortage! Build another Water Tower.']);
  if (S.noRoad) tips.push(['noroad', `🛣️ ${S.noRoad} zoned lots are too far from a road.`]);
  if (S.demR < -.3) tips.push(['jobs', '💼 People need jobs! Zone more Shops 🏪 and Factories 🏭.']);
  if (S.demR > .5 && S.pop > 50) tips.push(['homes', '🏠 Lots of people want to move here. Zone more Homes!']);
  if (S.pop > 600 && !c.police) tips.push(['police', '🚓 People feel unsafe. Build a Police Station.']);
  if (S.pop > 300 && !c.fire) tips.push(['fire', '🚒 A Fire Station makes families feel safe.']);
  if (S.pop > 900 && !c.school) tips.push(['school', '🏫 Families want a School nearby.']);
  if (S.happy < 40 && S.pop > 100) tips.push(['sad', '😟 People are unhappy. Add parks, trees and services, and keep factories away from homes.']);
  G.emit('advisorTips', tips); // features push [key, text]
  const pick = tips.find(t => t[0] !== lastTipKey || G.day - lastTipDay > 90);
  if (pick) { G.toast(pick[1]); lastTipKey = pick[0]; lastTipDay = G.day; }
};

// ---------- building ----------
G.footprint = i => {
  i = G.anchorOf(i); const t = G.map[i], def = G.buildings[t.b], s = def ? def.size : 1;
  if (s === 1) return [i];
  const [x, y] = G.xy(i), out = [];
  for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) if (G.inb(x + dx, y + dy)) out.push(G.idx(x + dx, y + dy));
  return out;
};
// footprint a tool would cover if placed with its anchor (top corner) at i
G.toolFootprint = (i, tool) => {
  const s = (tool && tool.size) || 1, [x, y] = G.xy(i), out = [];
  for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) out.push(G.inb(x + dx, y + dy) ? G.idx(x + dx, y + dy) : -1);
  return out;
};

// Can the current tool be used on tile i? -> { ok, reason, cost }
G.canPlace = (i, toolId = G.tool) => {
  if (i < 0) return { ok: false, reason: '' };
  const T = G.TOOL[toolId], t = G.map[i];
  if (!T) return { ok: false, reason: '' };
  if (toolId === 'inspect') return { ok: true, cost: 0 };
  if (toolId === 'pan') return { ok: false, reason: '' };
  if (!G.toolUnlocked(T)) return { ok: false, reason: T.lockedReason || 'Not unlocked yet.' };
  let r = T.canPlace ? T.canPlace(i) : null;
  if (!r) r = defaultCanPlace(i, T, t);
  r = G.filter('canPlace', r, i, toolId);
  if (r.ok && G.money < r.cost) return { ok: false, reason: 'Not enough money!', cost: r.cost };
  return r;
};
function defaultCanPlace(i, T, t) {
  const id = T.id;
  if (!G.owned[i] && id !== 'buyland') return { ok: false, reason: "You don't own this land yet." };
  if (id === 'bulldoze') return (t.b || t.tree) ? { ok: true, cost: T.cost * (t.b === 'part' || G.buildings[t.b] ? (G.buildings[G.map[G.anchorOf(i)].b] || { size: 1 }).size ** 2 : 1) } : { ok: false, reason: '', quiet: true };
  if (id === 'tree') return !t.water && !t.b && !t.tree ? { ok: true, cost: T.cost } : { ok: false, reason: '', quiet: true };
  if (id === 'road' || G.isZone(id)) {
    if (t.b === id) return { ok: false, reason: '', quiet: true };
    if (t.b) return { ok: false, reason: 'Something is already here. Bulldoze 🚜 it first.' };
    if (t.water && id !== 'road') return { ok: false, reason: "You can't build on water. Roads can bridge it." };
    return { ok: true, cost: id === 'road' && t.water ? 50 : T.cost };
  }
  const def = G.buildings[id];
  if (def) {
    for (const j of G.toolFootprint(i, T)) {
      if (j < 0) return { ok: false, reason: "It doesn't fit here." };
      const u = G.map[j];
      if (!G.owned[j]) return { ok: false, reason: "You don't own all of this land." };
      if (u.b) return { ok: false, reason: 'Something is in the way. Bulldoze 🚜 it first.' };
      if (u.water && !def.onWater) return { ok: false, reason: "You can't build on water." };
    }
    return { ok: true, cost: T.cost };
  }
  return { ok: true, cost: T.cost };
}

let lastFail = 0;
G.fail = (msg, quiet) => {
  if (quiet || !msg) return false;
  if (performance.now() - lastFail > 900) { G.toast(msg, 'bad'); lastFail = performance.now(); G.sfx('error'); }
  return false;
};
G.applyTool = (i, dragging) => {
  if (i < 0) return false;
  if (G.viewOnly && G.tool !== 'inspect') return false; // a shared city is only for looking (features/share.js)
  const T = G.TOOL[G.tool];
  if (!T || G.tool === 'pan') return false;
  if (G.tool === 'inspect') { G.sel = G.anchorOf(i); G.renderInfo(); return true; }
  const r = G.canPlace(i);
  if (!r.ok) return G.fail(r.reason, r.quiet || (dragging && r.reason !== 'Not enough money!'));
  let done;
  if (T.apply) done = T.apply(i, dragging, r.cost);
  else done = defaultApply(i, T);
  if (done === false) return false;
  G.money -= r.cost;
  G.recompute(); G.updateUI();
  if (G.sel >= 0) G.renderInfo();
  G.click();
  G.emit('built', i, T.id, r.cost);
  return true;
};
function defaultApply(i, T) {
  const t = G.map[i], id = T.id;
  if (id === 'bulldoze') {
    if (t.b) G.clearBuilding(i); else t.tree = false;
    return true;
  }
  if (id === 'tree') { t.tree = true; return true; }
  if (G.buildings[id]) { G.placeBuilding(i, id); return true; }
  t.b = id; t.lvl = 0; t.tree = false; t.bad = 0;
  return true;
}
// put building `type` with its anchor (top corner) at i (no checks, no cost)
G.placeBuilding = (i, type) => {
  const def = G.buildings[type], s = def ? def.size : 1, [x, y] = G.xy(i);
  for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) {
    if (!G.inb(x + dx, y + dy)) continue;
    const u = G.map[G.idx(x + dx, y + dy)];
    u.b = (dx || dy) ? 'part' : type; u.p = (dx || dy) ? i : -1; u.lvl = 0; u.tree = false; u.fire = 0; u.bad = 0;
  }
  G.emit('placed', i, type);
};
// remove whatever building stands on i (the whole footprint)
G.clearBuilding = i => {
  i = G.anchorOf(i);
  const type = G.map[i].b;
  for (const j of G.footprint(i)) { const u = G.map[j]; u.b = ''; u.lvl = 0; u.fire = 0; u.p = -1; u.bad = 0; }
  if (G.sel === i) G.sel = -1;
  G.emit('cleared', i, type);
};

// ---------- money ----------
G.spend = (cost, why) => { if (G.money < cost) { G.fail('Not enough money!'); return false; } G.money -= cost; G.updateUI(); return true; };
G.earn = (amount, i = -1, label) => {
  G.money += amount;
  if (i >= 0) G.floatText(i, label || `${amount >= 0 ? '+' : '−'}$${G.fmt(Math.abs(amount))}`, amount >= 0 ? '#7dff9b' : '#ff7a7a');
  G.updateUI();
};

// ---------- save / load ----------
// Many cities: each city has its own slot (city-builder-city-<id>) and a small list (city-builder-cities)
// with the name, people, date and money shown on the start screen. G.cityId is the city being played.
G.SAVE_KEY = 'city-builder-save-v1'; // the old one-city save; moved into a slot the first time the game opens
G.CITIES_KEY = 'city-builder-cities';
G.cityKey = id => 'city-builder-city-' + id;
// Challenge runs (features/scenarios.js) are kept apart from your own cities: their own slots (city-builder-run-<id>)
// and their own list (city-builder-runs, each entry has scn = the challenge id). A city with G.ext.scenario saves there,
// so challenges never show up in 🏙️ My cities and never overwrite one of your cities.
G.RUNS_KEY = 'city-builder-runs';
G.runKey = id => 'city-builder-run-' + id;
G.RUNS_MOVED_KEY = 'city-builder-runs-moved'; // set once old saves were checked for challenge runs
G.cityId = null;
G.lastCityId = null; // the last one of your own cities (not a challenge) that was played
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const readList = () => { try { const l = JSON.parse(localStorage.getItem(G.CITIES_KEY)); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
const writeList = l => { try { localStorage.setItem(G.CITIES_KEY, JSON.stringify(l)); return true; } catch (e) { return false; } };
const readRuns = () => { try { const l = JSON.parse(localStorage.getItem(G.RUNS_KEY)); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
const writeRuns = l => { try { localStorage.setItem(G.RUNS_KEY, JSON.stringify(l)); return true; } catch (e) { return false; } };
G.isRun = () => !!(G.ext && G.ext.scenario && G.ext.scenario.id); // is the city being played a challenge?
// Older versions saved challenge runs in the normal city list. Move them (slot and all) into the challenge list.
// Entries marked scn are always checked; every slot is looked at once (then RUNS_MOVED_KEY is set). Nothing is deleted
// unless its copy AND the challenge list that points to it were written first.
function moveRuns() {
  const cities = readList(); let full = false;
  try { full = !localStorage.getItem(G.RUNS_MOVED_KEY); } catch (e) { return 0; }
  if (!cities.length) { if (full) try { localStorage.setItem(G.RUNS_MOVED_KEY, '1'); } catch (e) { } return 0; }
  const runs = readRuns(), keep = [], copied = []; let moved = 0, ok = true;
  for (const c of cities) {
    if (!c || !(c.scn || full)) { keep.push(c); continue; }
    let raw = null, scn = null;
    try { raw = localStorage.getItem(G.cityKey(c.id)); const d = raw && JSON.parse(raw); scn = d && d.ext && d.ext.scenario && d.ext.scenario.id; } catch (e) { }
    if (!scn) { keep.push(c); continue; }
    try { localStorage.setItem(G.runKey(c.id), raw); } catch (e) { ok = false; keep.push(c); continue; }
    copied.push(c.id);
    const r = Object.assign({}, c, { scn: String(scn) });
    for (let k = runs.length - 1; k >= 0; k--) if (runs[k].id === c.id) runs.splice(k, 1);
    runs.push(r); moved++;
  }
  if (moved) {
    if (!writeRuns(runs)) { // no room for the challenge list: take the copies back, everything stays where it was
      for (const id of copied) try { localStorage.removeItem(G.runKey(id)); } catch (e) { }
      return 0;
    }
    // the old slots go only once the city list no longer shows them (if that fails they stay in both lists: nothing lost)
    if (writeList(keep)) for (const id of copied) try { localStorage.removeItem(G.cityKey(id)); } catch (e) { }
    else ok = false;
  }
  if (full && ok) try { localStorage.setItem(G.RUNS_MOVED_KEY, '1'); } catch (e) { }
  if (moved && G.lastCityId && !keep.some(c => c && c.id === G.lastCityId)) G.lastCityId = null;
  return moved;
}
G.moveRuns = moveRuns;
// challenge runs, newest first: [{ id, scn, name, pop, day, money, N, stars, done, t }]
G.runs = () => { G.cities(); return readRuns().sort((a, b) => b.t - a.t); };
G.deleteRun = id => {
  try { localStorage.removeItem(G.runKey(id)); } catch (e) { }
  writeRuns(readRuns().filter(c => c.id !== id));
  if (G.cityId === id) { G.cityId = null; G.playing = false; }
};
G.cities = () => {
  try { // move the old one-city save into the list
    const old = localStorage.getItem(G.SAVE_KEY);
    if (old) {
      const d = JSON.parse(old), id = newId();
      if (d && d.tiles) {
        localStorage.setItem(G.cityKey(id), old);
        // no room for the list: undo the copy and keep the old save for next time
        if (!writeList([...readList(), { id, name: d.cityName, pop: 0, day: d.day, money: d.money, N: d.N || 48, t: Date.now() }])) { localStorage.removeItem(G.cityKey(id)); throw new Error('full'); }
      }
      localStorage.removeItem(G.SAVE_KEY);
    }
  } catch (e) { }
  moveRuns();
  return readList().sort((a, b) => b.t - a.t);
};
G.deleteCity = id => {
  try { localStorage.removeItem(G.cityKey(id)); } catch (e) { }
  writeList(readList().filter(c => c.id !== id));
  if (G.cityId === id) { G.cityId = null; G.playing = false; }
};
const TYPES_V1 = ['', 'road', 'R', 'C', 'I', 'park', 'power', 'water', 'police', 'fire', 'school', 'rubble'];
G.serialize = () => {
  const d = { v: 2, id: G.cityId, cityName: G.cityName, money: G.money, day: G.day, tax: G.tax, msIdx: G.msIdx, cam: G.cam, N: G.N, opts: G.opts,
    tiles: G.map.map(t => [t.water ? 1 : 0, t.tree ? 1 : 0, t.b, t.lvl, Math.round(t.v * 100), t.fire, t.h || 0, t.p]),
    owned: G.owned.every(v => v) ? null : Array.from(G.owned).join(''), ext: G.ext };
  G.emit('save', d);
  return d;
};
G.save = () => {
  if (!G.playing || G.viewOnly) return false; // never save someone else's shared city over your own
  if (!G.cityId) G.cityId = newId();
  const id = G.cityId, run = G.isRun();
  try { localStorage.setItem(run ? G.runKey(id) : G.cityKey(id), JSON.stringify(G.serialize())); }
  catch (e) {
    console.warn('save failed', e);
    G.toast('💾 There is no room to save. Delete an old city from 🏙️ My cities.', 'bad');
    return false;
  }
  const meta = { id, name: G.cityName, pop: G.S.pop, day: G.day, money: G.money, N: G.N, t: Date.now() };
  let listed;
  if (run) {
    const s = G.ext.scenario;
    listed = writeRuns(readRuns().filter(c => c.id !== id).concat(Object.assign(meta, { scn: s.id, stars: s.stars || 0, done: !!s.done })));
  } else {
    listed = writeList(readList().filter(c => c.id !== id).concat(meta));
    if (listed) G.lastCityId = id;
  }
  if (!listed) { // the city is saved but the list that finds it is not: it would vanish after a reload
    G.toast('💾 There is no room to save. Delete an old city from 🏙️ My cities.', 'bad');
    return false;
  }
  return true;
};
G.loadSave = id => { // the city or challenge run with this id, or the one being played, or your most recent city
  try {
    id = id || G.cityId || (G.cities()[0] || {}).id;
    if (!id) return null;
    const run = readRuns().some(c => c.id === id);
    const d = JSON.parse(localStorage.getItem(run ? G.runKey(id) : G.cityKey(id)));
    if (!d || !d.tiles) return null;
    d.id = id;
    if (d.v === 1) { d.N = 48; d.tiles = d.tiles.map(a => [a[0], a[1], TYPES_V1[a[2]] || '', a[3], a[4], a[5], 0, -1]); d.v = 2; }
    return d.v === 2 && d.tiles.length === d.N * d.N ? d : null;
  } catch (e) { return null; }
};
G.loadData = d => {
  if (G.playing && G.cityId && G.cityId !== d.id) G.save(); // keep the city you were playing
  G.allocMaps(d.N);
  G.cityId = d.id || newId();
  G.cityName = d.cityName; G.money = d.money; G.day = d.day; G.tax = d.tax; G.msIdx = d.msIdx || 0; G.opts = d.opts || {};
  G.map = d.tiles.map(a => Object.assign(G.newTile(Math.min(99, a[4]) / 100), { water: !!a[0], tree: !!a[1], b: a[2] || '', lvl: a[3], fire: a[5] || 0, h: a[6] || 0, p: a[7] ?? -1 }));
  if (d.owned) for (let i = 0; i < G.N * G.N; i++) G.owned[i] = d.owned.charCodeAt(i) === 49 ? 1 : 0;
  G.ext = d.ext || {};
  if (!G.viewOnly && !G.isRun()) G.lastCityId = G.cityId;
  if (d.cam) Object.assign(G.cam, d.cam);
  if (G.fitCam) G.fitCam();
  G.emit('load', d);
  G.begin();
};
G.newCity = (opts = {}) => {
  if (G.viewOnly) return false;
  opts = Object.assign({ name: 'New Immaniville', seed: (Math.random() * 1e9) | 0, size: 48, mapType: 'classic' }, opts);
  opts = G.filter('newCityOpts', opts);
  if (G.playing) G.save(); // keep the city you were playing
  G.cityId = newId();
  G.opts = opts; G.ext = {};
  G.allocMaps(opts.size);
  G.cityName = opts.name.slice(0, 24); G.money = 25000; G.day = G.START_DAY; G.tax = 9; G.msIdx = 0; G.acc = 0; G.moveIns = 0;
  G.genMap(opts.seed, opts);
  G.cam.x = 0; G.cam.y = (G.N - 1) * G.HH; G.cam.z = Math.min(1.1, Math.max(.6, (G.W || 1200) / 1400));
  if (G.fitCam) G.fitCam();
  G.emit('newCity', opts); // features set up G.ext.<feature>, ownership, scenario goals...
  G.begin();
  G.toast(G.filter('welcomeText', `🏗️ Welcome to ${G.cityName}! Draw a road 🛣️, zone Homes 🏠 next to it, then build a ⚡ Power Plant.`));
  G.save();
};
G.begin = () => {
  G.sel = -1; G.playing = true; G.acc = 0;
  G.recompute();
  G.emit('begin');
  G.updateUI(); G.setSpeed(1); G.setTool('road'); G.renderInfo();
};

// ---------- built-in buildings ----------
G.registerBuilding('power', { name: 'Power Plant', icon: '⚡', cost: 1500, upkeep: 0, power: 0, water: 0, supplies: { power: 250 },
  pollution: [8, 6], tool: { cat: 'util', tip: 'Makes 250 power for the whole city. Pollutes.' } });
G.registerBuilding('water', { name: 'Water Tower', icon: '💧', cost: 700, upkeep: 0, power: 4, water: 0, supplies: { water: 200 },
  tool: { cat: 'util', tip: 'Makes 200 water. Buildings need it to grow past level 1.' } });
G.registerBuilding('park', { name: 'Park', icon: '🌳', cost: 120, upkeep: 0, power: 0, water: 0, green: [1, 3], burnable: false,
  tool: { cat: 'service', tip: 'Makes nearby land nicer and cleans pollution.' } });
G.registerBuilding('police', { name: 'Police Station', icon: '🚓', cost: 600, upkeep: 0, cover: 'police', radius: 9,
  tool: { cat: 'service', name: 'Police', tip: 'Makes nearby people feel safe.' } });
G.registerBuilding('fire', { name: 'Fire Station', icon: '🚒', cost: 600, upkeep: 0, cover: 'fire', radius: 9,
  tool: { cat: 'service', tip: 'Keeps neighbourhoods safe and happy.' } });
G.registerBuilding('school', { name: 'School', icon: '🏫', cost: 900, upkeep: 0, cover: 'school', radius: 10,
  tool: { cat: 'service', tip: 'Educated, happier neighbourhoods.' } });

// core tools (main bar), in toolbar order
G.registerTool({ id: 'inspect', icon: '🔍', name: 'Inspect', tip: 'Click any tile to see what is going on there.' });
G.registerTool({ id: 'road', icon: '🛣️', name: 'Road', cost: 10, drag: 1, tip: 'Drag to draw roads. Bridges over water cost $50.' });
G.registerTool({ id: 'R', icon: '🏠', name: 'Homes', cost: 40, drag: 1, tip: 'Residential zone. Drag to zone. New residents pay $5 each when they move in.' });
G.registerTool({ id: 'C', icon: '🏪', name: 'Shops', cost: 50, drag: 1, tip: 'Commercial zone. Shops and offices give jobs.' });
G.registerTool({ id: 'I', icon: '🏭', name: 'Factories', cost: 60, drag: 1, tip: 'Industrial zone. Lots of jobs, but polluting.' });
G.registerTool({ id: 'tree', icon: '🌲', name: 'Tree', cost: 5, drag: 1, cat: 'land', tip: 'Plant trees. They make land a little nicer.' });
G.registerTool({ id: 'bulldoze', icon: '🚜', name: 'Bulldoze', cost: 5, drag: 1, tip: 'Clear anything. Drag to clear lots.' });
G.registerTool({ id: 'pan', icon: '✋', name: 'Move', tip: 'Drag to move around the map.' });

// core overlays
G.registerOverlay({ id: 'value', label: '💎 Land value', color: i => G.map[i].water ? null : `hsla(${G.des[i] * 120},85%,50%,.5)` });
G.registerOverlay({ id: 'pol', label: '🏭 Pollution', color: i => { const p = Math.max(0, G.pol[i]); return p > .3 ? `rgba(200,40,30,${Math.min(.75, p / 10)})` : null; } });
G.registerOverlay({ id: 'util', label: '⚡ Power & water', color: i => {
  const t = G.map[G.anchorOf(i)], def = G.buildings[t.b];
  if (!(G.isZone(t.b) || def)) return null;
  if (def && def.supplies) return 'rgba(255,220,0,.7)';
  if (def && !def.power && !def.water) return null;
  if (!t.pow) return 'rgba(255,40,40,.65)';
  return t.wat || (G.isZone(t.b) && t.lvl === 0) ? 'rgba(60,170,255,.55)' : 'rgba(255,200,0,.55)';
} });
G.registerOverlay({ id: 'serv', label: '🚓 Services', color: i => {
  const p = G.cov.police[i], f = G.cov.fire[i], s = G.cov.school[i], n = p + f + s; if (!n) return null;
  return `rgba(${f ? 230 : 60},${s ? 200 : 90},${p ? 255 : 80},${.15 + n * .15})`;
} });
})();
