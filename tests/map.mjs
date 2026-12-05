// 🗺️ The map shows everything you can put in your city: every tool has a map colour (and buildings an icon),
// colours are all different, new buildings show up by themselves, placed things are found on the map and in the legend,
// the picture is only redrawn when the city changes, and the big map / minimap open without errors.
//   node tests/map.mjs
import { boot, buildTestCity, runDays, put, clearArea } from './harness.mjs';

const { G, errors, flush } = boot();
const fail = msg => { console.error('FAIL:', msg); if (errors.length) console.error(errors.slice(0, 10).join('\n---\n')); process.exit(1); };
const ok = (c, msg) => { if (!c) fail(msg); };
if (errors.length) fail('errors while loading scripts');
const M = G.cityMap;
ok(M && M.render && M.legend && M.openBig, 'G.cityMap is there');

// ---------- every tool that puts something down has a map style ----------
const isRGB = c => Array.isArray(c) && c.length === 3 && c.every(v => Number.isFinite(v) && v >= 0 && v <= 255);
for (const t of G.tools) {
  if (M.NOT_THINGS.has(t.id)) continue;
  const key = M.toolKey(t.id), st = M.styles()[key];
  ok(st, `tool ${t.id} has a map style (key ${key})`);
  ok(isRGB(st.color), `tool ${t.id} has a map colour`);
  ok(st.name, `tool ${t.id} has a name on the map`);
  if (G.buildings[t.id] || t.cat === 'transit' || t.cat === 'shop') ok(st.icon, `tool ${t.id} has a map icon`);
}
// NOT_THINGS really are only land-shaping / looking tools
for (const id of M.NOT_THINGS) ok(!G.buildings[id], `${id} is not a building`);
// every building type too (even ones without a tool)
for (const type in G.buildings) { const st = M.styles()[M.toolKey(type)]; ok(st && isRGB(st.color) && st.icon, `building ${type} has a map style and icon`); }

// ---------- all colours are different ----------
const seen = new Map();
for (const [k, st] of Object.entries(M.styles())) {
  if (st.hidden) continue;
  const c = st.color.map(v => Math.round(v)).join(',');
  ok(!seen.has(c), `${k} and ${seen.get(c)} have the same map colour (${c})`);
  seen.set(c, k);
}
ok(seen.size >= 30, `lots of kinds on the map (${seen.size})`);

// ---------- a new building shows up by itself ----------
G.registerBuilding('icecream', { name: 'Ice Cream Stand', icon: '🍦', cost: 10, tool: { cat: 'shop' } });
const ice = M.styles().icecream;
ok(ice && ice.icon === '🍦' && isRGB(ice.color) && ice.group === (G.CATS.shop ? G.CATS.shop.name : 'shop'), 'a newly registered building gets a map style');
ok(!seen.has(ice.color.join(',')), 'and its own colour');

// ---------- a city with lots of things: each one is found on the map ----------
G.newCity({ name: 'Mapville', seed: 7, size: 96 }); flush();
const c = buildTestCity(G); runDays(G, 30); flush();
G.money = 5e6; G.S.pop = Math.max(G.S.pop, 100000);
clearArea(G, c - 10, c + 11, c + 10, G.N - 2);
const want = {}; // key -> tile
const place = (tool, x, y) => {
  const r = put(G, tool, x, y);
  if (!r) { // forced, for things that need more people or another building first
    const def = G.buildings[tool]; ok(def, `could not place ${tool}: ${JSON.stringify(G.canPlace(G.idx(x, y), tool))}`);
    G.placeBuilding ? G.placeBuilding(G.idx(x, y), tool) : (G.map[G.idx(x, y)].b = tool);
  }
  return G.idx(x, y);
};
let x = c - 9; const y0 = c + 12;
for (const t of G.tools) {
  const def = G.buildings[t.id];
  if (!def || t.id === 'rail' || t.id === 'busstop' || t.id === 'icecream') continue;
  const s = def.size || 1;
  if (x + s > c + 10) { x = c - 9; }
  const yy = y0 + (want.__row || 0);
  want[M.toolKey(t.id)] = place(t.id, x, yy);
  x += s + 1;
  if (x > c + 6) { x = c - 9; want.__row = (want.__row || 0) + 4; }
}
delete want.__row;
// rail and a bus stop on the main road, sky track over the homes with two stations
for (let k = c - 9; k <= c - 2; k++) put(G, 'rail', k, G.N - 2);
want.rail = G.idx(c - 5, G.N - 2);
ok(put(G, 'busstop', c + 1, c + 9) || put(G, 'busstop', c - 1, c + 9), 'bus stop next to the road');
for (let k = c - 8; k <= c + 8; k++) put(G, 'skytrack', k, c - 6);
put(G, 'skystation', c - 8, c - 6); put(G, 'skystation', c + 8, c - 6);
put(G, 'tree', c + 9, c + 9); put(G, 'dig', c + 9, c + 8);
G.recompute(); M.touch();
for (const [key, i] of Object.entries(want)) ok(M.keyOf(i) === key, `${key} is on the map at ${i} (found ${M.keyOf(i)})`);
ok(M.skyKey(G.idx(c, c - 6)) === 'skytrack' && M.skyKey(G.idx(c - 8, c - 6)) === 'skystation', 'sky track and stations are on the map');
ok(M.keyOf(G.idx(c, c)) === 'road', 'roads');
ok(M.nameAt(G.idx(c, c - 6)).includes('Sky'), 'the name under the sky track says sky track');
ok(M.nameAt(want.carshop).includes('Car Shop') && M.nameAt(want.petstore).includes('Pet Store'), 'tapping the Car Shop / Pet Store shows its name');
const legend = M.legend(), inLegend = new Set(legend.flatMap(g => g.items.map(it => it.key)));
for (const key of [...Object.keys(want), 'road', 'R', 'C', 'I', 'skytrack', 'skystation', 'busstop', 'tree', 'water'])
  ok(inLegend.has(key), `${key} is in the legend`);
ok(legend.every(g => g.group && g.items.length), 'legend groups have names and items');
// land you don't own is shown
G.owned[0] = 0; M.touch();
ok(M.legend().some(g => g.items.some(it => it.key === 'unowned')), 'land you do not own is in the legend');
ok(M.nameAt(0).includes('not your land'), 'and says so');

// ---------- the picture is only redrawn when the city changes ----------
M.touch(); M.render(8, true);
const d0 = M.draws;
for (let k = 0; k < 20; k++) { M.render(8, true); G.emit('frame', .05); }
ok(M.draws === d0 || M.draws === d0 + 1, `no redraw while nothing changes (${M.draws - d0})`); // the minimap uses another scale
const d1 = M.draws; M.render(8, true); ok(M.draws === d1, 'cached');
put(G, 'road', c + 9, c + 10); M.render(8, true);
ok(M.draws === d1 + 1, 'redrawn after building a road');

// ---------- the big map and minimap ----------
G.playing = true;
M.openBig({ pick: i => i >= 0 }); ok(M.isOpen(), 'big map opens'); M.closeBig(); ok(!M.isOpen(), 'and closes');
M.openLook(); ok(M.isOpen(), 'look-around map opens'); M.closeBig();
M.toggleMini(true); G.emit('frame', .2);
const mini = G.$('cmapMini'); ok(mini && !mini.hidden, 'the corner minimap shows');
M.toggleMini(false); G.emit('frame', .2); ok(mini.hidden, 'and hides');
// each account keeps its own minimap choice (the guest just hid it)
{
  const A = G.accounts, saveCity = G.cityId, maya = (await A.create({ name: 'Maya' })).acct;
  await A.signIn(maya.id); G.playing = true; M.toggleMini(true); G.emit('frame', .2);
  ok(!mini.hidden, 'Maya shows her minimap');
  A.signInGuest(); G.playing = true; G.emit('frame', .2);
  ok(mini.hidden, "the guest's hidden minimap stays hidden after Maya used hers");
  await A.signIn(maya.id); G.playing = true; G.emit('frame', .2);
  ok(!mini.hidden, 'and Maya gets hers back when she signs in');
  A.signInGuest(); G.playing = true; G.cityId = saveCity;
}
for (let k = 0; k < 3; k++) { G.emit('frame', .2); G.draw(.1); }
// walking map (features/view3d.js) goes through the same big map
if (G.view3d && G.view3d.openMap) { G.view3d.openMap(); ok(M.isOpen(), '3D walk map opens the big map'); M.closeBig(); }

if (errors.length) fail('errors: ' + errors.length);
console.log('map OK:', seen.size, 'kinds of things,', Object.keys(want).length, 'buildings placed and found,', legend.length, 'legend groups');
