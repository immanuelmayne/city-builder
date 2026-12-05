// Splash Park: only on water, cleans pollution, saves, and draws in 3D.  node tests/waterpark.mjs
import { boot, buildTestCity, clearArea, runDays } from './harness.mjs';
const { G, errors, flush } = boot();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error('FAIL:', msg); } else console.log('ok  ', msg); };

G.newCity({ name: 'Splash', seed: 7, size: 64 }); flush();
buildTestCity(G); G.money += 1e6;
const T = 'seapark';
ok(G.buildings[T] && G.tools.some(t => t.id === T), 'Splash Park is a building with a tool');
// a pond to build in, and land beside it
clearArea(G, 4, 4, 30, 30);
for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) G.map[G.idx(x, y)].water = true;
G.tool = T;
const land = G.canPlace(G.idx(24, 24), T);
ok(!land.ok && /water/i.test(land.reason), 'refused on land: ' + land.reason);
const edge = G.canPlace(G.idx(9, 12), T);
ok(!edge.ok, 'refused when half on land');
ok(!G.canPlace(G.idx(24, 24)).ok, 'applyTool path refuses land too');
// a polluter next to the pond
G.map[G.idx(21, 14)].b = 'power'; G.owned[G.idx(21, 14)] = 1; G.recompute();
const probe = G.idx(19, 14), before = G.pol[probe], happy0 = G.S.happy;
ok(before > 0, 'there is pollution near the power plant: ' + before.toFixed(2));
const m0 = G.money;
ok(G.canPlace(G.idx(16, 14), T).ok, 'can place on water');
ok(G.applyTool(G.idx(16, 14), false), 'placed on water');
G.recompute();
ok(m0 - G.money === 4000, 'cost $' + (m0 - G.money));
ok(G.map[G.idx(16, 14)].b === T && G.map[G.idx(17, 15)].b === 'part', 'covers 2x2');
ok(G.pol[probe] < before - 2, `pollution dropped ${before.toFixed(2)} -> ${G.pol[probe].toFixed(2)}`);
ok(G.S.happy > happy0, 'city is happier');
ok(G.ask('walkBlocked', 16.5, 14.5, .07) && !G.ask('walkBlocked', 12.5, 12.5, .07), 'solid for walkers');
G.sel = G.idx(16, 14); G.renderInfo();
// save and load
const money = G.money, data = JSON.stringify(G.serialize ? G.serialize() : null);
if (G.serialize) {
  G.newCity({ name: 'Other', seed: 3, size: 64 }); flush();
  G.loadData(JSON.parse(data)); flush();
  ok(G.map[G.idx(16, 14)].b === T && G.map[G.idx(16, 14)].water, 'survives save/load');
} else ok(false, 'no G.serialize');
// 2D and 3D drawing
for (const night of [false, true]) { G.light.night = night; G.light.f = night ? 0 : 1; G.buildings[T].draw(G.map[0], 400, 300, 16, 14, 0); }
G.light.night = false; G.light.f = 1;
const n = G.view3d.buildMesh(), buf = G.view3d.lastBuffer();
ok(n > 1000, 'mesh builds: ' + n);
let bad = 0; for (let k = 0; k < buf.length; k++) if (!Number.isFinite(buf[k])) bad++;
ok(bad === 0, 'no NaN in mesh');
runDays(G, 40); flush();
ok(G.money >= 0, 'money never negative');
ok(errors.length === 0, 'no errors ' + errors.slice(0, 3).join('|'));
if (fails) { console.error(fails + ' failed'); process.exit(1); }
console.log('OK  waterpark');
