// Walking more: look up and down, ride the bus, and road safety (cars stop behind you, cartoon bump if you
// step right in front of one, wake up on the sidewalk).  node tests/walkmore.mjs
import { boot, clearArea, put } from './harness.mjs';

const { G, errors, flush } = boot();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error('FAIL:', msg); } else console.log('ok  ', msg); };
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }

G.newCity({ name: 'Busville', seed: 5, size: 48 }); flush();
const V = G.view3d, W = V.walk, M = G.walkmore, S = M.state;
ok(!!M && !!V, 'walkmore is loaded');
const toasts = []; const toast0 = G.toast; G.toast = (m, k) => { toasts.push(m); return toast0(m, k); };
const said = re => toasts.some(t => re.test(t));
const sounds = []; G.on('sfx', n => sounds.push(n));
G.speed = 1;
const frames = (n, dt = .05, each) => { for (let k = 0; k < n; k++) { G.keyPan(dt); G.emit('frame', dt); if (each && each(k)) return k; } return -1; };

// a street along x at row Y, with bus stops just below it
const Y = 20, X0 = 6, X1 = 40;
clearArea(G, X0 - 2, Y - 3, X1 + 2, Y + 3);
G.money += 1e6;
for (let x = X0; x <= X1; x++) put(G, 'road', x, Y);
ok(G.map[G.idx(X0 + 5, Y)].b === 'road', 'built a street');

// ---------- 1. looking up and down ----------
ok(V.walkAt(G.idx(X0 + 2, Y)) && W.on, 'walking');
V.active = true; // (the test has no WebGL; walking logic only needs this flag)
ok(V.PITCH >= 1.39 && V.PITCH < 1.5, `look range is about 80 degrees (${(V.PITCH * 180 / Math.PI).toFixed(0)}°)`);
G.keys.clear(); G.keys.add('r'); for (let k = 0; k < 60; k++) G.keyPan(.05);
ok(W.pitch > 1.38, `R looks way up (${(W.pitch * 180 / Math.PI).toFixed(0)}°)`);
G.keys.clear(); G.keys.add('pagedown'); for (let k = 0; k < 120; k++) G.keyPan(.05);
ok(W.pitch < -1.38, `PageDown looks way down (${(W.pitch * 180 / Math.PI).toFixed(0)}°)`);
G.keys.clear(); W.pitch = 0;

// ---------- 2. no buses yet ----------
const stopA = G.idx(X0 + 4, Y + 1);
ok(put(G, 'busstop', X0 + 4, Y + 1), 'built one bus stop');
G.transit.rebuild(); frames(3);
W.x = X0 + 4.5; W.z = Y + 1.5; W.y = .1;
ok(M.nearStop() === stopA, 'standing at the bus stop');
toasts.length = 0;
ok(M.action() === true && S.mode !== 'wait', 'E at a stop with no buses does not start waiting');
ok(said(/No buses come here yet.*build a bus route/i), 'kind "no buses" message: ' + toasts[0]);

// ---------- 3. wait -> board -> ride -> get off ----------
const stopB = G.idx(X0 + 14, Y + 1), stopC = G.idx(X0 + 26, Y + 1);
ok(put(G, 'busstop', X0 + 14, Y + 1) && put(G, 'busstop', X0 + 26, Y + 1), 'built two more stops');
G.transit.rebuild(); frames(5);
const buses = () => G.transit.vehicles().buses;
ok(buses().length === 2, `two buses run on the line (${buses().length})`);
ok(buses().every(b => b.from >= 0 && b.to >= 0), 'each bus knows its two stops');
const money0 = G.money;
W.x = X0 + 4.5; W.z = Y + 1.5;
toasts.length = 0;
ok(M.action() && S.mode === 'wait' && S.stop === stopA, 'E at the stop: waiting for the bus');
let sawEta = false;
const got = frames(2000, .05, () => { if (S.est > 0 && S.est < 1e6) sawEta = true; return G.transit.vehicles().buses.some(b => M.busAt(b) === stopA); });
ok(got >= 0, `a bus came and stopped at the stop (after ${(got * .05).toFixed(1)}s)`);
ok(sawEta || got < 3, 'a "bus coming" countdown was shown');
frames(20); // the bus waits for you
ok(buses().some(b => M.busAt(b) === stopA), 'the bus waits at the stop while you are there');
ok(M.action() && S.mode === 'ride' && S.bus && S.bus.rider && W.riding, 'got on the bus');
const bus = S.bus;
let maxOff = 0, moved = 0, lastX = W.x, arrived = -1;
const res = frames(4000, .05, () => {
  const p = M.busPos(bus); maxOff = Math.max(maxOff, Math.hypot(p.x - W.x, p.z - W.z));
  moved += Math.abs(W.x - lastX); lastX = W.x;
  const X = M.busAt(bus); if (X >= 0 && X !== stopA) { arrived = X; return true; }
});
ok(res >= 0 && (arrived === stopB || arrived === stopC), 'the bus drove to the next stop with you on it');
ok(moved > 3, `you moved with the bus (${moved.toFixed(1)} tiles)`);
ok(maxOff < .15, `you stay in your seat (at most ${maxOff.toFixed(3)} from the bus middle)`);
ok(said(/Bus stop!/), 'told that you can get off here');
// stay on: it carries on along the line to the stop after
if (arrived === stopB) {
  const r2 = frames(4000, .05, () => M.busAt(bus) === stopC);
  ok(r2 >= 0, 'stayed on and rode on to the stop after (the bus follows the whole line)');
}
const here = M.busAt(bus);
ok(M.getOff() && !S.mode && !W.riding && !bus.rider, 'got off the bus');
ok(Math.hypot(W.x - (here % G.N + .5), W.z - (((here / G.N) | 0) + .5)) < 1.2, 'standing at that bus stop');
ok(G.money >= money0, `the ride was free, nothing was charged ($${money0} -> $${G.money})`);
// getting off while the bus is moving is not allowed
M.action(); frames(2000, .05, () => buses().some(b => M.busAt(b) === here)); M.action();
if (S.mode === 'ride') { frames(2000, .05, () => M.busAt(S.bus) < 0); toasts.length = 0; ok(!M.getOff() && S.mode === 'ride' && said(/Wait until the bus stops/), 'can only get off at a stop'); M.getOff(true); }
S.mode = null;

// ---------- 4. cars stop behind you ----------
// a new street with no buses, just one car coming along it
clearArea(G, X0 - 2, Y + 8, X1 + 2, Y + 12);
const Y2 = Y + 10; for (let x = X0; x <= X1; x++) put(G, 'road', x, Y2);
const T = G.traffic, path = []; for (let x = X0; x <= X0 + 20; x++) path.push(G.idx(x, Y2));
const car = (p, k = 0) => ({ path, k, p, sp: 2.5, wait: 0, c: [200, 50, 50], home: -1, who: 0, toWork: true, gone: false });
T.cars.length = 0;
const c1 = car(0); T.cars.push(c1);
// you stand in the car's lane (cars drive at +0.2 to the side of the middle, here +z), 6 tiles ahead
W.x = X0 + 6.5; W.z = Y2 + .5 + .2; W.y = .1; W.hop = 0; W.vy = 0; S.inv = 0; S.tumble = 0;
ok(M.lanes().length > 0, 'you are standing in a lane');
toasts.length = 0; sounds.length = 0;
const prog = () => c1.k + c1.p;
frames(100); // 5 s
ok(!c1.gone && prog() < 6 - .3 && prog() > 4.5, `the car stopped behind you (at ${prog().toFixed(2)}, you at 6)`);
ok(S.tumble <= 0 && !said(/Ouch/), 'it did not bump you');
ok(sounds.includes('honk') && said(/Beep beep/), 'the driver honked 📯');
// step out of the road: it drives on
W.z = Y2 + .5 + .43; frames(20);
ok(prog() > 6.2, `you stepped onto the sidewalk and the car drove on (${prog().toFixed(2)})`);

// ---------- 5. stepping right in front of a moving car ----------
T.cars.length = 0; const c2 = car(0); T.cars.push(c2);
W.x = X0 + 8.5; W.z = Y2 + .5 + .43; // on the sidewalk
toasts.length = 0; sounds.length = 0;
const pos = () => c2.k + c2.p;
const m0 = G.money;
frames(200, .05, () => pos() > 8 - .2); // wait until it is just about to pass you
ok(pos() > 7.7 && pos() < 8, `the car is right there (${pos().toFixed(2)})`);
W.z = Y2 + .5 + .2; frames(1); // step out
ok(S.tumble > 0 && said(/Ouch! Look both ways/) && sounds.includes('bump'), 'bumped over: "💫 Ouch! Look both ways!"');
ok(Math.abs(W.roll) > 0 || S.tumble > 0, 'falling over');
frames(5); ok(Math.abs(W.roll) > .5, `the view tips over (roll ${W.roll.toFixed(2)})`);
frames(Math.ceil(M.TUMBLE / .05) + 2);
ok(S.tumble <= 0 && W.roll === 0, 'got up again');
ok(M.lanes().length === 0 && !V.walkBlocked(W.x, W.z), `woke up on the sidewalk (${W.x.toFixed(2)}, ${W.z.toFixed(2)})`);
const ti = G.map[Math.floor(W.z) * G.N + Math.floor(W.x)];
ok(ti.b === 'road' && Math.abs(W.z - Math.floor(W.z) - .5) > .35, 'on the raised edge of the road');
ok(S.inv > 0, 'safe for a moment after waking up');
// can't loop: step straight back in front of a moving car while still safe
T.cars.length = 0; const c3 = car(0); T.cars.push(c3);
W.x = X0 + 4.5; W.z = Y2 + .5 + .43; S.inv = M.SAFE; toasts.length = 0;
frames(200, .05, () => c3.k + c3.p > 4 - .2);
W.z = Y2 + .5 + .2; frames(2);
ok(S.tumble <= 0 && !said(/Ouch/), 'no bump while safe (no bump loops)');
ok(G.money >= m0, `getting bumped never costs money ($${m0} -> $${G.money})`);
ok(G.money >= 0, 'money is not below $0');

// ---------- 6. buses stop for you too ----------
W.z = Y2 + .5 + .43; frames(40); S.inv = 0; T.cars.length = 0;
let bb = null; frames(2000, .05, () => (bb = buses().find(o => M.busAt(o) < 0 && (o.dir > 0 ? o.path.length - 1 - o.s : o.s) > 3.5)));
ok(!!bb, 'found a bus driving along');
if (bb) {
  const P = G.transit.posAlong(bb.path, bb.s + bb.dir * 2.6), hx = P.dx * bb.dir, hz = P.dy * bb.dir;
  W.x = P.gx + .5 - hz * .2; W.z = P.gy + .5 + hx * .2; toasts.length = 0; sounds.length = 0;
  ok(M.lanes().length > 0, 'standing in the bus lane');
  let closest = 9;
  frames(120, .05, () => { const p = M.busPos(bb); closest = Math.min(closest, (W.x - p.x) * p.hx + (W.z - p.z) * p.hz); });
  ok(closest > .44 && S.tumble <= 0 && !said(/Ouch/), `the bus stopped in front of you (closest ${closest.toFixed(2)})`);
  ok(sounds.includes('honk'), 'and honked');
}

if (errors.length) { console.error(errors.slice(0, 10).join('\n---\n')); fails++; }
console.log(fails ? `\n${fails} FAILED` : '\nall walkmore tests passed');
process.exit(fails ? 1 : 0);
