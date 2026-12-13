// World, land and photo features.  node tests/world.mjs
import { boot, runDays, put } from './harness.mjs';

const { G, errors, flush } = boot();
const fail = msg => { console.error('FAIL:', msg); if (errors.length) console.error(errors.slice(0, 10).join('\n---\n')); process.exit(1); };
const ok = (c, msg) => { if (!c) fail(msg); };
if (errors.length) fail('errors while loading scripts');

// every size x type: buildable land, sensible heights, owned centre
const types = ['classic', 'island', 'mountains', 'desert', 'snow'];
for (const type of types) ok(G.mapGenerators[type], 'missing generator ' + type);
for (const size of [32, 48, 64, 96]) for (const type of types) for (const seed of [1, 99]) {
  const t0 = Date.now();
  G.newCity({ name: `${type} ${size}`, seed, size, mapType: type }); flush();
  ok(G.N === size, `size ${size} not applied`);
  ok(G.opts.mapType === type, `type ${type} not applied`);
  let build = 0, water = 0, maxH = 0, owned = 0, ownedBuild = 0, bad = 0;
  for (let i = 0; i < G.N * G.N; i++) {
    const t = G.map[i];
    if (t.water) { water++; if (t.h) bad++; }
    maxH = Math.max(maxH, t.h);
    const x = i % G.N;
    if (x < G.N - 1 && Math.abs(G.map[i + 1].h - t.h) > 2) bad++;
    if (i + G.N < G.N * G.N && Math.abs(G.map[i + G.N].h - t.h) > 2) bad++;
    const flat = !t.water && !G.world.isSteep(i);
    if (flat) build++;
    if (G.owned[i]) { owned++; if (flat) ownedBuild++; }
  }
  const n = G.N * G.N;
  ok(!bad, `${type} ${size}: ${bad} bad height steps / raised water`);
  ok(build > n * .4, `${type} ${size}/${seed}: only ${build}/${n} buildable tiles`);
  ok(ownedBuild > owned * .5, `${type} ${size}/${seed}: owned land mostly unbuildable (${ownedBuild}/${owned})`);
  ok(owned > n * .3 && owned < n * .6, `${type} ${size}: owned fraction ${(owned / n).toFixed(2)}`);
  if (type === 'island') { const N = G.N; ok(G.map[0].water && G.map[N * N - 1].water && G.map[N - 1].water, 'island edge not water'); }
  if (type === 'mountains') ok(maxH >= 4, `mountains too flat (max h ${maxH})`);
  ok(water > 0, `${type} ${size}: no water at all`);
  G.draw(.05);
  if (size === 96 && seed === 1) { const d = Date.now() - t0; ok(d < 3000, `huge ${type} took ${d}ms`); }
}

// start-screen choice is used when the caller passes nothing
G.newCity({ name: 'Default' }); ok(G.N === 48 && G.opts.mapType === 'classic', 'default should be Medium Classic');
// scenarios keep all land
G.newCity({ name: 'Scen', scenario: 'x' }); ok(G.owned.every(v => v), 'scenario city should own everything');

// ---------- land ----------
G.newCity({ name: 'Land', seed: 5, size: 48, mapType: 'classic' }); flush();
G.money = 1e6;
const N = G.N, l = G.ext.land;
ok(l && l.ps === 8, 'land state missing');
const edgeOwned = l.start, outside = G.idx(edgeOwned - 1, 24), farAway = G.idx(0, 0);
ok(!G.owned[outside] && !G.owned[farAway], 'outside should not be owned');
G.tool = 'road'; ok(!G.canPlace(outside).ok, 'can build on unowned land');
G.tool = 'buyland';
ok(!G.canPlace(farAway).ok, 'bought a plot not touching your land');
const r = G.canPlace(outside); ok(r.ok && r.cost > 0, 'cannot buy adjacent plot: ' + r.reason);
const m0 = G.money, ownedBefore = G.owned.reduce((a, b) => a + b, 0);
ok(G.applyTool(outside, false), 'buy failed');
const ownedAfter = G.owned.reduce((a, b) => a + b, 0);
ok(ownedAfter - ownedBefore >= 32 && ownedAfter - ownedBefore <= 64, `plot added ${ownedAfter - ownedBefore} tiles`);
ok(G.money === m0 - r.cost, 'plot price not charged');
ok(l.bought === 1, 'bought count');
const r2 = G.canPlace(G.idx(edgeOwned - 1, 16)); ok(r2.ok, 'second plot');
G.overlay = 'owned'; G.hover = G.idx(edgeOwned - 1, 16); G.draw(.05); G.overlay = '';

// terraforming
const ti = G.idx(24, 24), tt = G.map[ti]; tt.b = ''; tt.water = false; tt.tree = false;
for (let y = 20; y < 29; y++) for (let x = 20; x < 29; x++) { const u = G.map[G.idx(x, y)]; u.b = ''; u.water = false; u.h = 0; }
const h0 = tt.h;
ok(put(G, 'raise', 24, 24), 'raise failed'); ok(tt.h === h0 + 1, 'raise did not raise');
put(G, 'raise', 24, 24); put(G, 'raise', 24, 24); put(G, 'raise', 24, 24);
ok(tt.h === h0 + 4, 'raise x4: ' + tt.h);
ok(G.map[G.idx(25, 24)].h >= tt.h - 2, 'neighbour not kept smooth');
G.tool = 'road'; ok(!G.canPlace(G.idx(25, 24)).ok, 'road allowed on steep tile');
put(G, 'lower', 24, 24); ok(tt.h === h0 + 3, 'lower');
// level: drag from a flat tile across the hill
G.tool = 'level'; G.ask('pointerTool', G.idx(21, 24), 0, 0, false);
for (let x = 21; x <= 27; x++) { G.ask('pointerTool', G.idx(x, 24), 0, 0, true); G.applyTool(G.idx(x, 24), true); }
ok(tt.h === 0, 'level did not flatten: ' + tt.h);
ok(put(G, 'dig', 24, 24), 'dig'); ok(tt.water, 'dig made no water');
ok(put(G, 'fill', 24, 24), 'fill'); ok(!tt.water, 'fill');
G.tool = 'raise'; ok(!G.canPlace(farAway).ok, 'terraform on unowned land');
G.map[ti].b = 'road'; ok(!G.canPlace(ti).ok, 'terraform under a road'); G.map[ti].b = '';
put(G, 'raise', 24, 24); put(G, 'raise', 24, 24);

// save / load keeps ownership, heights and land state
const snapOwned = Array.from(G.owned).join(''), snapH = tt.h;
G.save(); const d = G.loadSave(); G.loadData(d); flush();
ok(Array.from(G.owned).join('') === snapOwned, 'ownership not saved');
ok(G.map[ti].h === snapH, 'height not saved');
ok(G.ext.land.bought === 1, 'land state not saved');
// old save without ownership keeps everything owned
delete d.owned; delete d.ext.land; G.loadData(d); flush();
ok(G.owned.every(v => v), 'old save should own everything'); ok(G.ext.land && G.ext.land.ps, 'land defaults for old save');

// ---------- photo ----------
G.newCity({ name: 'Photo', seed: 3, mapType: 'snow' }); flush();
ok(G.photo, 'photo api');
G.photo.enter(); ok(G.photo.active && G.tool === 'pan', 'photo enter');
G.photo.tod = .2; G.draw(.05); ok(Math.abs(G.light.f - .2) < 1e-6, 'time of day override');
ok(G.photo.makePostcard(), 'postcard');
G.photo.postcard();
ok(G.ask('key', { key: 'Escape' }) && !G.photo.active, 'Esc exits photo mode');
ok(G.ask('key', { key: 'p' }) && G.photo.active, 'P enters photo mode'); G.photo.exit();
ok(G.tool !== 'pan', 'tool restored');

// ---------- special trees leave the 2D canvas visible ----------
// Cacti, palms and pines hide the round crown by setting the 2D alpha to 0 until 'treeDrawn'.
// The 3D mesh asks for tree colours too but never draws in 2D, so the alpha must come back.
for (const mapType of ['desert', 'snow', 'mountains']) {
  G.newCity({ name: 'Trees ' + mapType, seed: 7, mapType }); flush();
  ok(G.map.some(t => t.tree), `${mapType}: has trees`);
  G.ctx.globalAlpha = 1;
  G.view3d.buildMesh();
  ok(G.ctx.globalAlpha === 1, `${mapType}: 3D mesh left the 2D alpha at ${G.ctx.globalAlpha}`);
  G.draw(.05);
  ok(G.ctx.globalAlpha === 1, `${mapType}: 2D draw left the alpha at ${G.ctx.globalAlpha}`);
  G.ctx.globalAlpha = .5; // a caller drawing faded keeps its own alpha
  G.view3d.buildMesh();
  ok(G.ctx.globalAlpha === .5, `${mapType}: faded alpha not kept (${G.ctx.globalAlpha})`);
  G.ctx.globalAlpha = 1;
}

runDays(G, 60); flush();
if (errors.length) fail(`${errors.length} error(s) logged`);
console.log('OK world/land/photo');
