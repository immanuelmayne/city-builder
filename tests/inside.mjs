// Car Shop, Pet Store, and going inside buildings in 3D walk mode.  node tests/inside.mjs
import { boot, buildTestCity, runDays, clearArea, put } from './harness.mjs';

const { G, errors, flush } = boot();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error('FAIL:', msg); } else console.log('ok  ', msg); };

G.newCity({ name: 'Petville', seed: 11, size: 64 }); flush();
const c = buildTestCity(G);
runDays(G, 60); flush();
const V = G.view3d, I = G.interiors, walk = V.walk;
ok(!!I && !!V.mesh && !!V.ART, 'interiors and 3D hooks are there');

// ---------- the new stores ----------
ok(G.TOOL.carshop && G.TOOL.carshop.cat === 'shop' && G.TOOL.petstore && G.TOOL.petstore.cat === 'shop', 'Car Shop and Pet Store are in the Stores menu');
ok(G.buildings.carshop.size === 2 && G.buildings.petstore.size === 1, 'car shop is 2x2, pet store 1x1');
ok(G.buildings.carshop.upkeep === 0 && G.buildings.petstore.upkeep === 0, 'no monthly cost');
// a spot by a road, outside the test city
const y0 = c + 13; clearArea(G, c - 8, y0 - 1, c + 8, y0 + 3);
G.money += 1e5;
for (let x = c - 8; x <= c + 8; x++) put(G, 'road', x, y0 - 1);
const pop0 = G.S.pop; void pop0;
G.recompute(); const cj0 = G.S.cj, happy0 = G.S.happy, demR0 = G.S.demR, demC0 = G.S.demC;
let m = G.money;
ok(put(G, 'carshop', c - 4, y0), 'placed a Car Shop');
ok(m - G.money === G.buildings.carshop.cost, `Car Shop cost $${m - G.money}`);
m = G.money;
ok(put(G, 'petstore', c + 3, y0), 'placed a Pet Store');
ok(m - G.money === G.buildings.petstore.cost, `Pet Store cost $${m - G.money}`);
const csI = G.idx(c - 4, y0), psI = G.idx(c + 3, y0);
ok(G.map[csI].b === 'carshop' && G.map[G.idx(c - 3, y0 + 1)].p === csI, 'car shop covers 2x2');
G.recompute();
ok(G.S.cj >= cj0 + 30, `stores give jobs (${cj0} -> ${G.S.cj})`);
ok(G.S.demR >= demR0 && G.S.demC <= demC0 && (G.S.demR > demR0 || G.S.demC < demC0), `store jobs count for zone demand (R ${demR0.toFixed(2)} -> ${G.S.demR.toFixed(2)}, C ${demC0.toFixed(2)} -> ${G.S.demC.toFixed(2)})`);
ok(G.S.happy >= happy0, `stores don't make people sadder (${happy0.toFixed(1)} -> ${G.S.happy.toFixed(1)})`);
// money rules: can't place what you can't afford, and money never goes below $0
const keep = G.money; G.money = 100;
G.tool = 'petstore'; const r = G.canPlace(G.idx(c + 5, y0));
ok(!r.ok && /money/i.test(r.reason), 'too poor for a Pet Store: ' + r.reason);
ok(!put(G, 'petstore', c + 5, y0) && G.money === 100, 'nothing taken when you cannot afford it');
G.money = 0; runDays(G, 40); flush();
ok(G.money >= 0, `money never below $0 (${G.money})`);
G.money = keep;
// drawing them, 2D and 3D
G.sel = psI; G.renderInfo(); ok(G.$('info').innerHTML.includes('Jobs'), 'inspect panel shows store jobs');
for (let k = 0; k < 6; k++) { G.time = k * .7; G.cam.z = 1.2; G.centerOn(psI); G.draw(.05); }
const n = V.buildMesh(), buf = V.lastBuffer();
let nan = false; for (let k = 0; k < buf.length; k++) if (!Number.isFinite(buf[k])) { nan = true; break; }
ok(n > 1000 && !nan, `3D city mesh with the stores (${n} vertices, no NaN)`);

// ---------- going inside ----------
const roadNear = (a, s) => { // a road tile right next to the building's front
  for (let x = a % G.N; x < a % G.N + s; x++) { const j = G.idx(x, ((a / G.N) | 0) - 1); if (G.map[j].b === 'road') return j; }
  return -1;
};
const money0 = G.money;
// far away: no door, can't go in
ok(V.walkAt(G.idx(c + 8, y0 - 1)) && walk.on, 'walking in the city');
ok(!I.doorNear() || I.doorNear().i !== psI, 'no pet store door when far away');
ok(!I.enter(psI), "can't go into the Pet Store from far away");
ok(!I.inside(), 'still outside');
// next to the pet store
const front = roadNear(psI, 1); ok(front >= 0, 'road in front of the pet store');
V.walkAt(front); walk.z = ((psI / G.N) | 0) - .2; // step up to the wall
const dn = I.doorNear(); ok(dn && dn.i === psI, 'pet store door is near');
const outX = walk.x, outZ = walk.z;
ok(G.ask('key', { key: 'e', preventDefault() {} }), 'E goes in');
const rm = I.inside();
ok(rm && rm.kind === 'petstore' && V.room === rm, 'inside the Pet Store room');
ok(G.$('v3room').textContent.includes('Pet Store') && !G.$('v3room').hidden, 'banner shows the name: ' + G.$('v3room').textContent);
ok(G.indoors === true, 'no rain inside');
ok(rm.movers.filter(q => ['dog', 'cat', 'bunny', 'fish', 'bird'].includes(q.kind)).length >= 8, 'pets: puppies, kitten, bunny, fish, bird');
// the room's 3D shapes (city extras such as the sky train are not drawn inside)
let cityParts = 0; const cp = G.on('mesh3d', () => { cityParts++; });
V.mesh.begin(); rm.build(); const ns = V.mesh.count();
V.mesh.begin(); for (let k = 0; k < 5; k++) { G.time += .2; rm.dynamic(.05); } const nd = V.mesh.count();
G.off('mesh3d', cp); ok(cityParts === 0, 'no sky train or other city parts inside the room');
const b2 = V.lastBuffer(); nan = false; for (let k = 0; k < b2.length; k++) if (!Number.isFinite(b2[k])) { nan = true; break; }
ok(ns > 500 && nd > 100 && !nan, `room mesh ${ns} + moving pets ${nd} vertices, no NaN`);
// clicking inside does not build anything in the city
G.tool = 'road'; ok(G.ask('pointerTool', 5, 0, 0, false), 'clicks inside are not used to build');
// solid walls and furniture: walk forward into the room for a while
const inSolid = () => rm.solids.some(s => walk.x > s[0] && walk.x < s[2] && walk.z > s[1] && walk.z < s[3]);
let bad = false;
G.keys.clear(); G.keys.add('w');
for (const yaw of [0, .6, -.7, Math.PI / 2, -Math.PI / 2, 2.5]) {
  walk.yaw = yaw;
  for (let k = 0; k < 120; k++) { I.walkInside(.05); if (!I.inside()) break; if (inSolid() || walk.x < 0 || walk.x > rm.w || walk.z < 0) bad = true; }
  if (!I.inside()) break;
}
G.keys.clear();
ok(!bad, 'never walked through walls or furniture');
ok(I.inside(), 'still inside after bumping around');
// jump inside
walk.on = true; ok(V.jump(), 'can jump inside'); for (let k = 0; k < 30; k++) I.walkInside(.05);
ok(walk.hop === 0 && walk.y < rm.h, 'landed again, under the ceiling');
// walk out through the door
walk.x = rm.doorX; walk.z = rm.d - .2; walk.yaw = Math.PI; // face the door
G.keys.add('w'); for (let k = 0; k < 60 && I.inside(); k++) I.walkInside(.05); G.keys.clear();
ok(!I.inside() && !V.room && !G.indoors, 'walked out through the door');
ok(Math.abs(walk.x - outX) < .01 && Math.abs(walk.z - outZ) < .01, 'back on the street right outside');
// the car shop, with E at the door to leave
for (let k = 0; k < 30; k++) G.emit('frame', .05);
const cf = roadNear(csI, 2); V.walkAt(cf); walk.z = ((csI / G.N) | 0) - .2;
ok(I.enter(csI), 'went into the Car Shop');
ok(I.inside().kind === 'carshop' && I.inside().movers.some(q => q.kind === 'spin'), 'car shop has a spinning car on show');
ok(I.inside().solids.length >= 4, 'cars on display are solid');
for (let k = 0; k < 30; k++) G.emit('frame', .05);
ok(G.ask('key', { key: 'e', preventDefault() {} }) && !I.inside(), 'E at the door goes back out');
// stopping walking while inside takes you out too
for (let k = 0; k < 30; k++) G.emit('frame', .05);
I.enter(csI); ok(I.inside(), 'in again'); V.walkStop(); ok(!I.inside() && !walk.on, 'stop walking: back outside');
ok(G.money === money0, 'going in and out costs nothing');

// ---------- every kind of room builds ----------
const kinds = new Set();
for (const [ty, def] of Object.entries(G.buildings)) {
  if (['park', 'busstop', 'rail', 'rubble'].includes(ty)) continue;
  const a = G.idx(2, 2), t = G.map[a], old = { ...t };
  Object.assign(t, { b: ty, lvl: 1, p: -1 }); void def;
  const r2 = I.makeRoom(a); kinds.add(r2.kind);
  V.mesh.begin(); r2.build(); r2.dynamic(.05);
  if (!(V.mesh.count() > 200)) ok(false, `room for ${ty} too small`);
  Object.assign(t, old);
}
for (const z of ['R', 'C', 'I']) for (const lvl of [1, 2, 3]) {
  const a = G.idx(2, 2), t = G.map[a], old = { ...t }; Object.assign(t, { b: z, lvl, p: -1 });
  const r2 = I.makeRoom(a); kinds.add(r2.kind); V.mesh.begin(); r2.build(); r2.dynamic(.05); Object.assign(t, old);
}
ok(['home', 'shop', 'office', 'factory', 'carshop', 'petstore', 'school', 'hospital', 'museum', 'hall'].every(k => kinds.has(k)), 'all room kinds: ' + [...kinds].join(', '));

// save / load keeps the stores
G.save(); G.loadData(G.loadSave()); flush(); G.recompute();
ok(G.S.counts.carshop === 1 && G.S.counts.petstore === 1, 'stores survive save/load');

flush();
if (errors.length) { fails++; console.error(errors.slice(0, 8).join('\n---\n')); }
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
