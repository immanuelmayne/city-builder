// Things to do inside buildings (features/indoorfun.js).  node tests/indoor.mjs
import { boot, buildTestCity, runDays, clearArea, put } from './harness.mjs';

const { G, errors, flush } = boot();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error('FAIL:', msg); } else console.log('ok  ', msg); };

G.newCity({ name: 'Funville', seed: 5, size: 64 }); flush();
const c = buildTestCity(G);
runDays(G, 30); flush();
const V = G.view3d, I = G.interiors, F = G.indoorFun, walk = V.walk;
ok(!!F && !!I, 'indoor fun is there');

// a little shop by a road to walk into (we dress it up as other kinds of building below)
const y0 = c + 13; clearArea(G, c - 6, y0 - 1, c + 6, y0 + 3);
G.money += 1e5;
for (let x = c - 6; x <= c + 6; x++) put(G, 'road', x, y0 - 1);
ok(put(G, 'petstore', c, y0), 'placed a building to go into');
const bI = G.idx(c, y0), keepTile = { ...G.map[bI] };
G.recompute(); flush();
ok(V.walkAt(G.idx(c, y0 - 1)), 'walking on the street'); walk.z = y0 - .2;

const money0 = G.money, pop0 = G.S.pop;
let saves = 0; const save = G.save; G.save = (...a) => { saves++; return save(...a); };
const tick = (n = 1, dt = .05) => { for (let k = 0; k < n; k++) { G.time += dt; G.emit('frame', dt); } };
const press = () => G.ask('key', { key: 'e', preventDefault() {} });
const at = (x, z, yaw) => Object.assign(walk, { x, z, yaw, pitch: 0 });
const draw = rm => { V.mesh.begin(); rm.dynamic(.05); return V.mesh.count(); };
const noNaN = () => { const b = V.lastBuffer(); for (let k = 0; k < b.length; k++) if (!Number.isFinite(b[k])) return false; return true; };
function enterAs(b, lvl = 1) {
  if (I.inside()) I.leave(true);
  tick(10);
  Object.assign(G.map[bI], { b, lvl });
  walk.x = c + .5; walk.z = y0 - .2;
  I.enter(bI); tick(1);
  return I.inside();
}

// ---------- at home ----------
let rm = enterAs('R', 1);
ok(rm && rm.kind === 'home', 'inside a home');
const ids = F.things(rm).map(t => t.id);
ok(['sofa', 'tv', 'bed', 'fridge', 'lights'].every(id => ids.includes(id)), 'home things: ' + ids.join(', '));
const act = () => G.$('v3act'), btn = () => G.$('v3use');
// at the door: E is for going out, no prompt
tick(2); ok(!F.target() && act().hidden && btn().hidden, 'no prompt at the door');
// far from things: no prompt
at(.95, .4, 0); tick(); ok(!F.target() && act().hidden, 'no prompt far from the fridge');
// near and facing the fridge
at(.95, .2, 0); tick();
ok(F.target() && F.target().id === 'fridge', 'fridge is the target when near and facing it');
ok(!act().hidden && /<kbd>E<\/kbd>Open the fridge/.test(act().innerHTML), 'prompt shows "E: Open the fridge"');
ok(!btn().hidden, '✋ button shows');
at(.95, .2, Math.PI); tick(); ok(!F.target() || F.target().id !== 'fridge', 'not when looking the other way');
at(.95, .2, 0); tick();
ok(press() && rm.fun.fridge === true, 'E opens the fridge');
ok(F.use() && rm.fun.fridge === false, '✋ closes it again');
// TV from across the room (it has a remote)
at(w(rm) - .3, rm.d * .55, -Math.PI / 2); tick();
ok(F.target() && F.target().id === 'tv', 'TV is the target');
const nOff = draw(rm); press(); const nOn = draw(rm);
ok(rm.fun.tv === true && nOn > nOff && noNaN(), `TV turns on and glows (${nOff} -> ${nOn} vertices)`);
// sit on the sofa: lower down, then the TV is the target from there
at(.25, rm.d * .55, Math.PI / 2); tick();
ok(F.target() && F.target().id === 'sofa', 'sofa is the target');
press(); for (let k = 0; k < 20; k++) F.step(.05);
ok(F.pose() && F.pose().id === 'sofa' && walk.y < V.mesh.EYE - .01, `sitting on the sofa (eye ${walk.y.toFixed(3)})`);
tick(); ok(F.target() && F.target().id === 'tv', 'from the sofa you can use the TV');
press(); ok(rm.fun.tv === false, 'TV off from the sofa');
tick(6); G.keys.clear(); G.keys.add('w'); F.step(.05); G.keys.clear();
ok(!F.pose() && Math.abs(walk.x - .25) < .01, 'walking gets you up again, where you were');
// lie in bed
at(.17, .45, 0); tick(); ok(F.target() && F.target().id === 'bed', 'bed is the target');
press(); ok(F.pose() && F.pose().lie && G.$('v3dim').classList.contains('sleep'), 'lying in bed, the screen goes sleepy');
tick(); ok(!act().hidden, 'prompt says how to get up');
ok(press() && !F.pose() && !G.$('v3dim').classList.contains('sleep'), 'E gets you up');
// lights
at(.1, rm.d - .35, Math.PI / 2); tick(); ok(F.target() && F.target().id === 'lights', 'light switch is the target');
press(); tick(); ok(rm.fun.dark && G.$('v3dim').classList.contains('dark'), 'lights off: room goes dark');
press(); tick(); ok(!rm.fun.dark && !G.$('v3dim').classList.contains('dark'), 'lights on again');
function w(r) { return r.w; }
// leaving resets everything
rm.fun.tv = true; I.leave(true); tick();
ok(!G.$('v3dim').classList.contains('dark') && act().hidden && btn().hidden, 'outside: no prompt, no dark cover');
rm = enterAs('R', 1); ok(!rm.fun.tv && !rm.fun.dark, 'state resets when you come back in');

// ---------- every kind of room has things to do, and they all work ----------
const hallType = Object.keys(G.buildings).find(b => !['park', 'busstop', 'rail', 'rubble', 'road'].includes(b) && I.kindOf({ b, lvl: 1 }) === 'hall');
const kinds = [['R', 1], ['C', 1], ['C', 3], ['I', 1], ['carshop', 1], ['petstore', 1], ['school', 1], ['hospital', 1], ['museum', 1], [hallType, 1]];
const seen = new Set();
for (const [b, lvl] of kinds) {
  rm = enterAs(b, lvl);
  if (!rm) { ok(false, `could not go into ${b}`); continue; }
  seen.add(rm.kind);
  const th = F.things(rm), own = th.filter(t => t.id !== 'lights');
  ok(own.length >= 1, `${rm.kind}: ${own.length} things to do (${[...new Set(own.map(t => t.id.replace(/\d+$/, '')))].join(', ')})`);
  // every thing can be reached: stand next to it, look at it, and it becomes the target
  let reach = 0, bad = [];
  for (const t of th) {
    // try a few spots around it, looking at it
    let found = false;
    for (const [dx, dz] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
      const x = t.x + dx * (t.hw + .06), z = t.z + dz * (t.hd + .06);
      if (x < .04 || z < .04 || x > rm.w - .04 || z > rm.d - .04) continue;
      at(x, z, Math.atan2(dx, dz)); F.standUp();
      const tg = F.target(); if (tg && tg.id === t.id) { found = true; break; }
    }
    if (found) reach++; else bad.push(t.id);
  }
  ok(bad.length === 0, `${rm.kind}: every thing can be targeted${bad.length ? ' (not: ' + bad.join(', ') + ')' : ''}`);
  for (const t of th) { at(t.x, Math.min(rm.d - .3, t.z + t.hd + .06), 0); t.act(rm.fun); for (let k = 0; k < 4; k++) { tick(); F.step(.05); } if (F.pose()) F.use(); F.standUp(); }
  tick(10); const n = draw(rm);
  ok(n > 50 && noNaN(), `${rm.kind}: all actions used, room still draws (${n} moving vertices, no NaN)`);
  V.mesh.begin(); rm.build(); ok(V.mesh.count() > 200 && noNaN(), `${rm.kind}: room still builds`);
}
ok(['home', 'shop', 'office', 'factory', 'carshop', 'petstore', 'school', 'hospital', 'museum', 'hall'].every(k => seen.has(k)), 'all room kinds: ' + [...seen].join(', '));

// ---------- some toggles in detail ----------
rm = enterAs('I', 1);
if (rm.kind === 'factory') {
  const crate = rm.movers.find(m => m.kind === 'crate'), btnT = F.things(rm).find(t => t.id === 'button');
  const pos = () => ((G.time * .08 + crate.ph) % 1);
  draw(rm); const p0 = pos(); tick(5); draw(rm); ok(Math.abs(pos() - p0) > .01, 'conveyor belt moves');
  btnT.act(rm.fun); draw(rm); const p1 = pos(); tick(10); draw(rm);
  ok(rm.fun.stopped && Math.abs(pos() - p1) < 1e-6, 'big button stops the belt');
  btnT.act(rm.fun); draw(rm); const p2 = pos(); tick(5); draw(rm); ok(!rm.fun.stopped && Math.abs(pos() - p2) > .01, 'and starts it again');
}
rm = enterAs('carshop');
const spin = rm.movers.find(m => m.kind === 'spin'), tt = F.things(rm).find(t => t.id === 'turntable');
tt.act(rm.fun); draw(rm); const a1 = G.time * .5 + (spin.ph || 0); tick(10); draw(rm);
ok(rm.fun.still && Math.abs(G.time * .5 + spin.ph - a1) < 1e-6, 'turntable stops');
const car = F.things(rm).find(t => t.id === 'car0'); at(car.x + .15, car.z, -Math.PI / 2); car.act(rm.fun);
ok(F.pose() && F.pose().car, 'sitting in a display car');
tick(); ok(press() && F.pose(), 'E honks (still in the car)');
G.keys.add('s'); F.step(.05); tick(6); F.step(.05); G.keys.clear(); ok(!F.pose(), 'walk to get out of the car');
rm = enterAs('petstore');
const pet = F.things(rm).find(t => /^pet\d/.test(t.id)), m = rm.movers[+pet.id.slice(3)];
pet.act(rm.fun); tick(5); draw(rm); ok(m.y > m.y0 + .01, `the ${m.kind} jumps when you pet it`);
tick(30); draw(rm); ok(Math.abs(m.y - m.y0) < 1e-9, 'and lands again');
const fish = rm.movers.find(q => q.kind === 'fish'), fy = fish.y;
F.things(rm).find(t => t.id === 'fish').act(rm.fun); for (let k = 0; k < 20; k++) { tick(); draw(rm); }
ok(fish.y > fy + .02, 'feeding the fish: they swim up');
rm = enterAs('school');
const board = F.things(rm).find(t => t.id === 'board');
board.act(rm.fun); board.act(rm.fun); ok(rm.fun.chalk.length === 2, 'writing on the board');
for (let k = 0; k < 4; k++) board.act(rm.fun); ok(rm.fun.chalk.length === 0 || rm.fun.chalk.length === 1, 'full board gets wiped');
rm = enterAs('C', 1);
const shelfT = F.things(rm).find(t => t.id === 'shelf0'), till = F.things(rm).find(t => t.id === 'counter');
shelfT.act(rm.fun); ok(rm.fun.basket.length === 1 && /Buy/.test(till.label(rm.fun)), 'picked something off the shelf');
const mm = G.money; till.act(rm.fun); ok(G.money === mm && G.buy.shopOpen() === 'shop', 'the counter opens the shop (nothing is paid until you press Buy)'); G.buy.closeShop(); rm.fun.basket = [];

// ---------- never changes money, people or saves ----------
I.leave(true); Object.assign(G.map[bI], keepTile); tick(10);
ok(G.money === money0, `money unchanged ($${money0} -> $${G.money})`);
ok(G.S.pop === pop0, `population unchanged (${pop0} -> ${G.S.pop})`);
ok(saves === 0, 'nothing saved by playing inside');
G.save = save;

flush();
if (errors.length) { fails++; console.error(errors.slice(0, 8).join('\n---\n')); }
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
