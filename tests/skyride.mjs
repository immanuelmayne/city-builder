// Riding the sky train in 3D walk mode: wait at a sky station -> get on -> ride at track height along the track ->
// get off at a station (on the ground, not inside a building) -> walking again.  node tests/skyride.mjs
import { boot, clearArea, put } from './harness.mjs';

const { G, errors, flush } = boot();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error('FAIL:', msg); } else console.log('ok  ', msg); };
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }

G.newCity({ name: 'Skyville', seed: 5, size: 48 }); flush();
const V = G.view3d, W = V.walk, M = G.walkmore, K = M.sky;
ok(!!M && !!V && !!G.skytrain, 'walkmore and skytrain are loaded');
const toasts = []; const toast0 = G.toast; G.toast = (m, k) => { toasts.push(m); return toast0(m, k); };
const said = re => toasts.some(t => re.test(t));
G.speed = 1;
const frames = (n, dt = .05, each) => { for (let k = 0; k < n; k++) { G.keyPan(dt); G.emit('frame', dt); if (each && each(k)) return k; } return -1; };

const Y = 20, X0 = 8, X1 = 30;
clearArea(G, X0 - 2, Y - 3, X1 + 2, Y + 3);
G.money += 1e6;
for (let x = X0; x <= X1; x++) put(G, 'skytrack', x, Y);
const A = G.idx(X0, Y), B = G.idx(X1, Y);

// ---------- 1. one station only: no trains ----------
ok(put(G, 'skystation', X0, Y), 'built a sky station');
G.skytrain.rebuild();
ok(V.walkAt(G.idx(X0, Y + 1)) && W.on, 'walking');
V.active = true;
W.x = X0 + .5; W.z = Y + .5; frames(2);
ok(M.nearStation() === A, 'standing at the station');
toasts.length = 0;
ok(M.action() === true && K.mode !== 'wait', 'E with no trains does not start waiting');
ok(said(/No sky trains come here yet/), 'kind message: ' + toasts[0]);

// ---------- 2. wait -> board ----------
ok(put(G, 'skystation', X1, Y), 'built the second station');
G.skytrain.rebuild(); frames(3);
const trains = () => G.skytrain.trains();
ok(trains().length === 1, `a sky train runs (${trains().length})`);
const money0 = G.money;
W.x = X0 + .5; W.z = Y + .5; W.y = .1; toasts.length = 0;
ok(M.action() && K.mode === 'wait' && K.stop === A, 'E at the station: waiting for the train');
const got = frames(3000, .05, () => M.trainAt(trains()[0]) === A);
ok(got >= 0, `the train came to the station (after ${(got * .05).toFixed(1)}s)`);
frames(20);
ok(M.trainAt(trains()[0]) === A, 'the train waits while you are there');
ok(M.action() && K.mode === 'ride' && W.riding && K.train.rider, 'got on the sky train');
const deck = G.skytrain.deckAt(A) / 34;
ok(W.y > deck - .01 && W.y < deck + .4, `you are up at track height (eye ${W.y.toFixed(2)}, deck ${deck.toFixed(2)})`);
ok(said(/All aboard/), 'friendly message: all aboard');
ok(W.y > .2, 'high above the ground');

// ---------- 3. riding: moves along the track, at height, looking around is fine ----------
const x0 = W.x, t = K.train; let maxX = W.x, minY = 9, off = 0, arrived = -1;
const yaw0 = W.yaw; G.keys.clear(); G.keys.add('a'); G.keys.add('w'); // moving keys must not walk you off the train
const res = frames(3000, .05, () => {
  maxX = Math.max(maxX, W.x); minY = Math.min(minY, W.y);
  const q = G.skytrain.cars(t)[1]; off = Math.max(off, Math.hypot(q.gx + .5 - W.x, q.gy + .5 - W.z));
  const X = M.trainAt(t); if (X >= 0 && X !== A) { arrived = X; return true; }
});
G.keys.clear();
ok(res >= 0 && arrived === B, `rode to the other station (after ${(res * .05).toFixed(1)}s)`);
ok(maxX - x0 > (X1 - X0) * .9, `moved along the track (${(maxX - x0).toFixed(1)} tiles)`);
ok(minY > .25, `stayed up at track height the whole ride (lowest eye ${minY.toFixed(2)})`);
ok(off < .3, `you stay in the middle car (${off.toFixed(2)} tiles away at most)`);
ok(K.mode === 'ride' && W.riding, 'still riding at the station');
ok(said(/Sky station! Press E/), 'told it is a station');
ok(W.yaw !== yaw0, 'could look around while riding');
ok(G.money === money0 && G.money >= 0, `the ride is free (money $${money0} -> $${G.money})`);

// ---------- 4. get off ----------
ok(M.action() && K.mode === null && !W.riding && !K.train, 'got off');
ok(Math.abs(W.x - (X1 + .5)) < 1.5 && Math.abs(W.z - (Y + .5)) < 1.5, `you are at the station (${W.x.toFixed(2)}, ${W.z.toFixed(2)})`);
ok(!V.walkBlocked(W.x, W.z), 'not stuck inside a building or a pillar');
frames(60);
ok(W.y < .45, `walked down to the ground (eye ${W.y.toFixed(2)})`);
ok(!t.rider, 'the train is free again');
ok(W.on && K.mode === null, 'back to walking');
const px = W.x; G.keys.add('d'); frames(10); G.keys.clear();
ok(Math.abs(W.x - px) > .001 || Math.abs(W.z) > 0, 'walking works again');
ok(G.money === money0, 'still no money taken');

// ---------- 5. no getting off between stations; walking away cancels waiting ----------
W.x = X1 + .5; W.z = Y + .5; frames(2);
ok(M.action() && K.mode === 'wait' && K.stop === B, 'wait at the other station');
frames(3000, .05, () => M.trainAt(trains()[0]) === B);
ok(M.action() && K.mode === 'ride', 'boarded at the other station');
const t2 = K.train;
const left = frames(400, .05, () => M.trainAt(t2) < 0);
ok(left >= 0, 'the train set off');
toasts.length = 0;
ok(M.action() === true && K.mode === 'ride' && said(/Wait until the train stops/), 'cannot get off between stations');
frames(3000, .05, () => M.trainAt(t2) === A);
ok(M.action() && K.mode === null, 'got off at the first station');
W.x = X0 + .5; W.z = Y + .5; frames(2);
M.action(); ok(K.mode === 'wait', 'waiting again'); W.x += 5; toasts.length = 0; frames(2);
ok(K.mode === null && said(/walked away/), 'walking away stops waiting');

// ---------- 5. riding over a road: cars below do not stop for you ----------
for (let x = X0 + 3; x <= X1 - 3; x++) put(G, 'road', x, Y);
let walkerGhosts = 0;
const spy = (a, b, p, len, who) => { if (who && who.walker) walkerGhosts++; };
const ghostsNow = () => { walkerGhosts = 0; G.emit('trafficGhosts', spy); return walkerGhosts; };
W.x = X0 + 6.5; W.z = Y + .5; frames(1);
ok(ghostsNow() > 0, 'walking on the road, cars see you');
W.x = X0 + .5; W.z = Y + .5; frames(2);
ok(M.action() && K.mode === 'wait', 'waiting for a ride over the road');
frames(3000, .05, () => M.trainAt(trains()[0]) === A);
ok(M.action() && K.mode === 'ride', 'on the train again');
const t3 = K.train;
let seen = 0, overRoad = 0;
frames(3000, .05, () => {
  const gx = Math.floor(W.x);
  if (gx >= X0 + 4 && gx <= X1 - 4) { overRoad++; seen += ghostsNow(); }
  return M.trainAt(t3) === B;
});
ok(overRoad > 10 && seen === 0, `riding over the road, cars below do not stop for you (${overRoad} frames over the road, ${seen} walker ghosts)`);

console.log(fails ? `\n${fails} FAILED` : '\nall sky ride tests passed');
if (errors.length) { console.error(errors.slice(0, 5).join('\n---\n')); fails++; }
process.exit(fails ? 1 : 0);
