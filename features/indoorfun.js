// Things to do inside buildings ✋ (goes with features/interiors.js).
// Walk up to something in a room and look at it: a little prompt shows what you can do ("E: Sit on the sofa"),
// then press E or tap the ✋ button. Sit on sofas and chairs, turn the TV and the lights on and off, sleep in bed,
// open the fridge, type at a computer, spin in an office chair, start and stop the factory belt, sit in a car and honk,
// pet the puppies, feed the fish, write on the school board, make the dinosaur roar...
// It is all just for fun: nothing here ever changes your money, your people or your save, and everything
// goes back to normal when you walk out of the room.
// API: G.indoorFun = { things(rm), target(), use(), pose(), step(dt), REACH }
(() => {
'use strict';
const REACH = .17;      // how close (in tiles) you must be to use something
const FACE = .4;        // how much you must be looking at it (cos of the angle)
const W = () => G.view3d && G.view3d.walk;
const room = () => G.interiors && G.interiors.inside();
let pose = null, ui = null, target = null;

// a box turned by angle `an` around the up axis (u along the angle, v across it)
function obox(cx, cz, w, d, y0, h, an, c) {
  const M = G.view3d.mesh, col = M.C(c), ca = Math.cos(an), sa = Math.sin(an), y1 = y0 + h, ctr = [cx, y0 + h / 2, cz];
  const p = (u, v, y) => [cx + u * ca - v * sa, y, cz + u * sa + v * ca], hw = w / 2, hd = d / 2;
  const A = [-hw, -hd], B = [hw, -hd], Cc = [hw, hd], D = [-hw, hd];
  M.quad(p(...A, y1), p(...B, y1), p(...Cc, y1), p(...D, y1), col, ctr);
  for (const [s, e] of [[A, B], [B, Cc], [Cc, D], [D, A]]) M.quad(p(...s, y0), p(...e, y0), p(...e, y1), p(...s, y1), col, ctr);
}
const pick = a => a[(Math.random() * a.length) | 0];
const since = t => G.time - (t === undefined ? -1e9 : t);

// ---------- what you can use in each kind of room ----------
// a thing: { id, x, z, hw, hd (half sizes of its box), reach?, label(f) -> text, act(f) }
function makeThings(rm) {
  const { w, d, kind } = rm, f = rm.fun, T = [];
  const add = o => { T.push(Object.assign({ hw: .02, hd: .02 }, o)); };
  const seat = (id, x, z, y, yaw, label, extra = {}) => add(Object.assign({ id, x, z, label: () => label,
    act: () => sitDown({ id, x, z, y, yaw, pitch: -.05 }, extra) }, extra.box || {}));
  const bed = (id, x, z, hw, hd, msg) => add({ id, x, z, hw, hd, label: () => 'Lie down on the bed 🛏️',
    act: () => sitDown({ id, x, z: z - hd + .07, y: .05, yaw: Math.PI, pitch: .95, lie: true }, { msg }) });

  if (kind === 'home') {
    seat('sofa', .1, d * .55, .07, -Math.PI / 2, 'Sit on the sofa 🛋️', { box: { hw: .05, hd: .14 }, msg: '🛋️ Comfy! Press E (or ✋) to turn on the TV, walk to get up.' });
    add({ id: 'tv', x: w - .03, z: d * .55, hw: .01, hd: .1, reach: 1.8, label: () => f.tv ? 'Turn the TV off 📺' : 'Turn the TV on 📺',
      act: () => { f.tv = !f.tv; f.tvAt = G.time; sfx(f.tv ? 'tvOn' : 'click'); if (f.tv) toast(pick(['📺 Cartoons are on!', '📺 It is the weather show: sunny all week!', '📺 A cooking show. Yum!', '📺 Ooh, a football match!'])); } });
    bed('bed', .17, .17, .1, .15, '💤 Zzz...');
    add({ id: 'fridge', x: .95, z: .045, hw: .04, hd: .045, label: () => f.fridge ? 'Close the fridge' : 'Open the fridge 🧊',
      act: () => { f.fridge = !f.fridge; sfx(f.fridge ? 'fridge' : 'click'); if (f.fridge) { toast(pick(['🍎 Yum! An apple.', '🧃 Yum! Some juice.', '🧀 Yum! A bit of cheese.', '🍦 Yum! Ice cream!'])); pop('😋'); } } });
  } else if (kind === 'shop') {
    const goods = [['🍫', 'a chocolate bar'], ['🥛', 'some milk'], ['🍞', 'a loaf of bread'], ['🧃', 'a juice box'], ['🍪', 'some cookies'], ['🥫', 'a can of soup']];
    [.35, .7, 1.05].forEach((x, k) => add({ id: 'shelf' + k, x, z: d * .42, hw: .035, hd: .23, label: () => 'Pick something off the shelf',
      act: () => { const g = pick(goods); f.basket = (f.basket || []).concat(g[0]).slice(-6); sfx('pop'); pop(g[0]); toast(`${g[0]} You picked up ${g[1]}! Pay at the counter when you are done.`); } }));
    add({ id: 'fridges', x: w - .04, z: d * .4, hw: .035, hd: .25, label: () => f.fridge ? 'Close the fridges' : 'Open the fridges 🧊',
      act: () => { f.fridge = !f.fridge; sfx(f.fridge ? 'fridge' : 'click'); if (f.fridge) toast('🧊 Brrr, cold! Lots of drinks in here.'); } });
    add({ id: 'counter', x: w - .25, z: d - .25, hw: .13, hd: .04, label: () => f.basket && f.basket.length ? `Pay at the counter 🛒 (${f.basket.join('')})` : 'Ring the till 🛒',
      act: () => { f.till = G.time; sfx('ding'); pop('🛒'); toast(f.basket && f.basket.length ? '🛒 Thanks for shopping! (It is free: just for fun.)' : '🛒 Ding! The till pops open. Pick something off a shelf first!'); f.basket = []; } });
    add({ id: 'fruit', x: .1, z: d - .12, hw: .05, hd: .05, label: () => 'Grab an apple 🍎', act: () => { sfx('munch'); pop('🍎'); toast('🍎 Crunch! Yum!'); } });
  } else if (kind === 'office') {
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
      const x = .35 + c * .5, z = .3 + r * .45, k = r * 3 + c;
      add({ id: 'pc' + k, x, z: z - .025, hw: .035, hd: .01, label: () => 'Type on the computer ⌨️',
        act: () => { f['type' + k] = G.time; sfx('type'); toast(pick(['⌨️ Clickety-clack! You wrote a report.', '⌨️ You sent an email to the boss: "Hello!"', '⌨️ You made a very important spreadsheet.', '⌨️ Beep boop! The computer says hi.'])); } });
      seat('chair' + k, x, z + .08, .075, 0, 'Spin in the chair 💺', { spin: 1.4, msg: '💺 Wheee! Press E (or ✋) to type, walk to get up.' });
    }
    add({ id: 'water', x: w - .05, z: .05, hw: .025, hd: .025, label: () => 'Drink some water 💧', act: () => { sfx('gulp'); pop('💧'); toast('💧 Gulp! So refreshing.'); } });
  } else if (kind === 'factory') {
    const toys = ['a toy car 🚗', 'a teddy bear 🧸', 'a rubber duck 🦆', 'a robot 🤖', 'a ball ⚽'];
    for (let k = 0; k < 3; k++) add({ id: 'machine' + k, x: .4 + k * .7, z: .3, hw: .17, hd: .13, label: () => 'Pull the machine lever ⚙️',
      act: () => { f['mach' + k] = G.time; sfx('whirr'); pop('⚙️'); toast(`⚙️ Whirr, clank, puff! The machine made ${pick(toys)}`); } });
    add({ id: 'button', x: .6, z: d * .6 + .17, hw: .03, hd: .03, label: () => f.stopped ? 'Start the conveyor belt 🟢' : 'Stop the conveyor belt 🔴',
      act: () => { f.stopped = !f.stopped; f.press = G.time; sfx(f.stopped ? 'clunk' : 'whirr'); toast(f.stopped ? '🔴 The conveyor belt stopped.' : '🟢 The conveyor belt is moving again!'); } });
  } else if (kind === 'carshop') {
    add({ id: 'turntable', x: w / 2, z: d * .45, hw: .26, hd: .26, label: () => f.still ? 'Start the turntable 🔄' : 'Stop the turntable ⏸️',
      act: () => { f.still = !f.still; sfx('click'); toast(f.still ? '⏸️ The turntable stopped.' : '🔄 Round and round it goes!'); } });
    [[.3, .3], [w - .3, .3], [.3, d - .45], [w - .3, d - .45]].forEach(([x, z], k) =>
      seat('car' + k, x, z, .13, 0, 'Sit in the car 🚗', { box: { hw: .075, hd: .14 }, car: true, msg: '🚗 Vroom! Press E (or ✋) to honk, walk to get out. (Just looking: no buying.)' }));
  } else if (kind === 'petstore') {
    const names = { dog: ['puppy', '🐶'], cat: ['kitten', '🐱'], bunny: ['bunny', '🐰'] };
    rm.movers.forEach((m, k) => {
      if (m.y0 === undefined) m.y0 = m.y;
      if (names[m.kind] && !m.sp) add({ id: 'pet' + k, x: m.x, z: m.z, hw: .09, hd: .12, label: () => `Pet the ${names[m.kind][0]} ${names[m.kind][1]}`,
        act: () => { m.jumpAt = G.time; sfx(m.kind === 'dog' ? 'woof' : m.kind === 'cat' ? 'meow' : 'squeak'); pop('❤️', 3); toast(`${names[m.kind][1]} The ${names[m.kind][0]} loves you! ❤️`); } });
    });
    add({ id: 'pen', x: w * .42, z: d * .58, hw: .22, hd: .15, label: () => 'Pet the puppies 🐶🐶',
      act: () => { for (const m of rm.movers) if (m.sp) m.jumpAt = G.time; sfx('woof'); pop('❤️', 4); toast('🐶 The puppies jump for joy! ❤️'); } });
    add({ id: 'fish', x: .35, z: .1, hw: .25, hd: .08, label: () => 'Feed the fish 🐟',
      act: () => { f.feed = G.time; sfx('splashy'); toast('🐟 Dinner time! The fish swim up to eat.'); } });
    const bird = rm.movers.find(m => m.kind === 'bird');
    if (bird) add({ id: 'bird', x: bird.x, z: bird.z, hw: .06, hd: .06, label: () => 'Make the bird sing 🐦',
      act: () => { bird.jumpAt = G.time; for (let k = 0; k < 3; k++) setTimeout(() => sfx('bird'), k * 260); pop('🎵', 3); toast('🐦 Tweet tweet! 🎵'); } });
  } else if (kind === 'school') {
    const lines = ['2 + 2 = 4', 'ABC', 'Hello!', 'I ♥ my city', 'Cat = 🐱', '10 x 10 = 100', 'No homework!'];
    add({ id: 'board', x: w / 2, z: .006, hw: .3, hd: .01, reach: .34, label: () => (f.chalk || []).length >= 5 ? 'Wipe the board 🧽' : 'Write on the board ✏️',
      act: () => {
        f.chalk = f.chalk || [];
        if (f.chalk.length >= 5) { f.chalk = []; sfx('chalk'); toast('🧽 Squeaky clean!'); return; }
        const t = pick(lines); f.chalk.push(t.length); sfx('chalk'); toast(`✏️ You wrote: "${t}"`);
      } });
    add({ id: 'bell', x: w / 2, z: .2, hw: .1, hd: .045, label: () => 'Ring the bell 🔔', act: () => { sfx('ding'); setTimeout(() => sfx('ding'), 220); pop('🔔'); toast('🔔 Ding ding! Class is starting.'); } });
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) seat(`desk${r}${c}`, .35 + c * .37, .45 + r * .25 + .06, .07, 0, 'Sit at a desk 🪑', { msg: '📚 Ready to learn! Walk to get up.' });
  } else if (kind === 'hospital') {
    for (let k = 0; k < 3; k++) bed('bed' + k, .3 + k * .5, .2, .07, .14, '🛏️ Resting... the nurse says you are doing great!');
    add({ id: 'checkup', x: w * .7, z: d - .25, hw: .17, hd: .045, label: () => 'Get a check-up 🩺',
      act: () => { f.beep = G.time; sfx('beep'); setTimeout(() => sfx('beep'), 450); pop('💪'); toast('🩺 Check-up done: you are super healthy! 💪'); } });
    for (let k = 0; k < 3; k++) seat('wait' + k, .15 + k * .07, d - .15, .07, Math.PI, 'Sit in the waiting room 💺', { msg: '💺 Waiting for the doctor... Walk to get up.' });
  } else if (kind === 'museum') {
    add({ id: 'dino', x: w / 2, z: d * .45, hw: .25, hd: .18, reach: .25, label: () => 'Make the dinosaur roar 🦖',
      act: () => { f.roar = G.time; sfx('roar'); pop('🦖'); toast('🦖 ROOOAAARRR!'); } });
    const art = ['"Sunny Day" by a famous cat', '"Blue Splash"', '"Banana on Yellow"', '"Green Hills"', '"Purple Dream"'];
    for (let k = 0; k < 5; k++) add({ id: 'art' + k, x: .3 + k * .4, z: .01, hw: .1, hd: .01, reach: .25, label: () => 'Look at the painting 🖼️',
      act: () => { sfx('ding'); toast(`🖼️ This painting is called ${art[k]}. Beautiful!`); } });
    for (const [k, x] of [[0, .3], [1, w - .3]]) add({ id: 'vase' + k, x, z: d - .4, hw: .05, hd: .05, label: () => 'Look at the golden vase 🏺',
      act: () => { sfx('ding'); pop('✨'); toast('🏺 A golden vase, 1000 years old! Shiny!'); } });
  } else { // hall
    add({ id: 'board', x: w / 2, z: .01, hw: .3, hd: .01, reach: .3, label: () => 'Read the board 📋',
      act: () => { sfx('ding'); toast(`📋 Welcome to the ${rm.icon} ${rm.name}! Have a lovely day.`); } });
    for (let r = 0; r < 2; r++) for (const x of [w * .3, w * .7]) seat(`bench${r}${x > w / 2 ? 1 : 0}`, x, .6 + r * .3, .065, Math.PI, 'Sit on the bench 🪑',
      { box: { hw: .15, hd: .03 }, msg: '🪑 Taking a little rest. Walk to get up.' });
  }
  G.emit('indoorThings', T, rm, add); // other features add their own (shop counters, landmark fun)
  // every room has a light switch on the left wall
  add({ id: 'lights', x: .006, z: d - .35, hw: .006, hd: .02, reach: .2, label: () => f.dark ? 'Turn the lights on 💡' : 'Turn the lights off 💡',
    act: () => { f.dark = !f.dark; sfx('click'); toast(f.dark ? '🌙 Lights off. Spooky!' : '💡 Lights on!'); } });
  return T;
}

// ---------- extra parts: still ones (drawn once) and moving ones (every frame) ----------
function decorate(rm) {
  if (rm.fun) return rm;
  rm.fun = { last: G.time };
  const { w, d, kind } = rm;
  if (kind === 'home') rm.solids.push([.91, 0, .99, .09]); // the fridge
  if (kind === 'factory') rm.solids.push([.57, d * .6 + .14, .63, d * .6 + .2]); // the big button
  if (kind === 'shop') rm.ops = rm.ops.filter(o => !(o[0] === 'box' && Math.abs(o[1] - (w - .075)) < 1e-6 && o[3] === .005)); // glass doors open now
  rm.things = makeThings(rm);
  const build = rm.build, dyn = rm.dynamic;
  rm.build = () => { build(); buildExtra(rm); };
  rm.dynamic = dt => { animate(rm); dyn(dt); drawExtra(rm); };
  return rm;
}
function buildExtra(rm) {
  const M = G.view3d.mesh, { d, kind } = rm;
  if (kind === 'home') { // the fridge: a hollow box open at the front, so the door (drawExtra) shows the food when it swings open
    const W = [235, 240, 245];
    M.box(.95, .008, .08, .006, 0, .17, W); M.box(.913, .045, .006, .08, 0, .17, W); M.box(.987, .045, .006, .08, 0, .17, W); // back, sides
    M.box(.95, .045, .08, .08, 0, .006, W); M.box(.95, .045, .08, .08, .164, .006, W); // floor, top
    M.box(.95, .013, .068, .002, .006, .158, [250, 250, 255]); // bright inside
  }
  if (kind === 'factory') { M.box(.6, d * .6 + .17, .05, .05, 0, .075, [70, 70, 80]); M.box(.6, d * .6 + .17, .056, .056, .07, .006, [240, 190, 40]); }
}
// moves the room's own animals and machines (pauses, jumps, feeding)
function animate(rm) {
  const f = rm.fun, dT = Math.max(0, G.time - f.last); f.last = G.time;
  for (const m of rm.movers) {
    if (m.kind === 'crate' && f.stopped) m.ph -= dT * .08;
    if (m.kind === 'spin' && f.still) m.ph = (m.ph || 0) - dT * .5;
    if (m.kind === 'fish') {
      if (m.y0 === undefined) m.y0 = m.y;
      const fed = since(f.feed) < 4.5;
      m.y += ((fed ? .14 : m.y0) - m.y) * Math.min(1, dT * 2.5);
    }
    if (m.jumpAt !== undefined) {
      if (m.y0 === undefined) m.y0 = m.y;
      const t = since(m.jumpAt);
      m.y = t < 1 ? m.y0 + Math.abs(Math.sin(t * Math.PI * 2)) * .035 : m.y0;
    }
  }
}
function drawExtra(rm) {
  const M = G.view3d.mesh, f = rm.fun, { w, d, h, kind } = rm, tm = G.time;
  if (kind === 'home') {
    if (f.tv) { // the TV screen glows and changes colour
      const k = Math.floor(tm * 1.5) % 4, cols = [[90, 200, 255], [255, 200, 80], [140, 255, 140], [255, 120, 200]];
      M.box(w - .037, d * .55, .003, .18, .057, .096, cols[k].map(v => v * (.9 + Math.sin(tm * 9) * .1)));
      M.box(w - .039, d * .55 + Math.sin(tm * 2) * .05, .002, .03, .08 + Math.abs(Math.sin(tm * 3)) * .03, .03, [255, 255, 255]);
    }
    // the fridge door swings open on its hinge
    f.door = (f.door || 0) + ((f.fridge ? 1 : 0) - (f.door || 0)) * .2;
    const an = -f.door * 1.7, hx = .99, hz = .088;
    obox(hx - Math.cos(an) * .04, hz - Math.sin(an) * .04, .08, .008, .005, .16, an, [225, 232, 240]);
    if (f.door > .3) { M.box(.95, .05, .05, .05, .06, .004, [255, 255, 230]); M.box(.935, .05, .02, .02, .065, .02, [230, 60, 50]); M.box(.965, .05, .015, .015, .065, .03, [250, 200, 60]); }
  }
  if (kind === 'shop') { // glass fridge doors
    f.door = (f.door || 0) + ((f.fridge ? 1 : 0) - (f.door || 0)) * .2;
    for (let k = 0; k < 4; k++) {
      const zc = d * .2 + k * .12, th = f.door * 1.3, an = th + Math.PI / 2, hx = w - .075, hz = zc - .05;
      obox(hx - Math.sin(th) * .05, hz + Math.cos(th) * .05, .1, .005, .02, .12, an, [230, 245, 255]);
    }
    if (since(f.till) < 1.2) M.box(w - .25 + .26 * .3, d - .25 + .03, .03, .02, .03, .008, [240, 220, 120]); // the till drawer pops out
  }
  if (kind === 'office') for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    const x = .35 + c * .5, z = .3 + r * .45, t = since(f['type' + (r * 3 + c)]);
    const col = t < 2.5 ? (Math.floor(tm * 14) % 2 ? [220, 255, 220] : [80, 200, 120]) : [60, 110, 180];
    M.box(x, z - .0185, .062, .002, .049, .038, col);
    if (t < 2.5) for (let l = 0; l < 3; l++) M.box(x - .02 + ((tm * 7 + l) % 1) * .02, z - .0175, .02, .002, .055 + l * .01, .004, [20, 60, 30]);
  }
  if (kind === 'factory') for (let k = 0; k < 3; k++) { // steam puffs out of a busy machine, and its lever is pulled down
    const t = since(f['mach' + k]), x = .4 + k * .7;
    M.box(x + .1, .44, .01, .01, .11, .05, [200, 40, 40]); M.box(x + .1, .44, .022, .022, t < 1 ? .115 : .155, .016, [230, 50, 40]);
    if (t < 2.5) for (let p = 0; p < 4; p++) { const q = (t * .8 + p / 4) % 1, s = .03 + q * .05; M.box(x - .08 + Math.sin(p * 3) * .02, .3, s, s, .24 + q * .1, s, [235, 235, 240]); }
  }
  if (kind === 'factory') { const push = since(f.press) < .3 ? .004 : 0; M.cyl(.6, d * .6 + .17, .076 - push, .018, .012, f.stopped ? [80, 200, 90] : [230, 50, 40], 10); }
  if (kind === 'petstore' && since(f.feed) < 4) { // fish food sprinkles down
    const t = since(f.feed);
    for (let k = 0; k < 8; k++) { const y = .17 - ((t * .05 + k * .013) % .09); M.box(.2 + k * .04, .1 + Math.sin(k * 2) * .03, .006, .006, y, .006, [200, 140, 70]); }
  }
  if (kind === 'school' && f.chalk) f.chalk.forEach((n, l) => { // chalk writing
    for (let k = 0; k < n; k++) M.box(w / 2 - .24 + k * .035, .0115, .025, .002, .175 - l * .022, .008, [245, 245, 240]);
  });
  if (kind === 'hospital' && since(f.beep) < 1.5) for (let k = 0; k < 3; k++) M.box(w * .7 - .1 + k * .1, d - .25, .03, .03, .05, .02 + Math.abs(Math.sin(tm * 8 + k)) * .02, [90, 230, 120]);
  if (kind === 'museum') { // the dinosaur opens its mouth to roar
    const t = since(f.roar), open = t < 1.6 ? Math.sin(Math.min(1, t * 3) * Math.PI / 2) * .035 : 0;
    M.box(w / 2 + .29, d * .45, .08, .05, .272 - open, .016, [235, 228, 205]);
    if (open) M.box(w / 2 + .3, d * .45, .05, .03, .29 - open, .01, [200, 60, 60]);
  }
  if (f.dark) for (let x = w / 4; x < w; x += w / 2) for (let z = d / 4; z < d; z += d / 2) M.box(x, z, .124, .044, h - .0095, .001, [110, 110, 120]);
  // the light switch
  M.box(.009, d - .35, .004, .025, .1, .035, [245, 245, 245]); M.box(.0115, d - .35 + (f.dark ? .004 : -.004), .003, .008, .11, .015, [200, 200, 205]);
}

// ---------- sitting, lying down, spinning ----------
function sitDown(p, extra) {
  const w = W(); if (!w) return;
  pose = Object.assign({ from: { x: w.x, z: w.z }, at: G.time }, p, { car: extra.car, spin: extra.spin });
  w.x = p.x; w.z = p.z; w.yaw = p.yaw; w.pitch = p.pitch; w.hop = 0; w.vy = 0;
  sfx(p.lie ? 'snore' : extra.car ? 'door' : 'sit');
  if (extra.msg) toast(extra.msg);
  if (p.lie) { sleepFx(true); setTimeout(() => { if (pose && pose.lie) { sleepFx(false); toast('☀️ Good morning! Walk to get up.'); } }, 2600); }
}
function standUp() {
  if (!pose) return;
  const w = W(), p = pose; pose = null; sleepFx(false);
  if (w && room()) { w.x = p.from.x; w.z = p.from.z; w.pitch = 0; w.y = G.view3d.mesh.EYE; }
}
// one frame while inside: returns true when you are sitting (then normal walking is skipped)
function step(dt) {
  const w = W(), rm = room(); if (!w || !rm) { pose = null; return false; }
  decorate(rm); const k = G.keys || new Set();
  const moving = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown'].some(c => k.has(c)) || Math.abs(w.jx || 0) + Math.abs(w.jy || 0) > .3 || w.vy > 0;
  if (pose && moving && since(pose.at) > .25) { standUp(); w.vy = 0; w.hop = 0; }
  if (!pose) return false;
  if (k.has('q') || k.has('arrowleft')) w.yaw += dt * 1.8; if (k.has('arrowright')) w.yaw -= dt * 1.8;
  if (pose.spin && since(pose.at) < pose.spin) w.yaw = pose.yaw + (1 - Math.cos(since(pose.at) / pose.spin * Math.PI)) * Math.PI * 2;
  w.x = pose.x; w.z = pose.z;
  w.y += (pose.y - w.y) * Math.min(1, dt * 8);
  return true;
}

// ---------- what you are looking at ----------
function findTarget() {
  const w = W(), rm = room(); if (!w || !w.on || !rm) return null;
  if (!pose && Math.abs(w.x - rm.doorX) < .2 && w.z > rm.d - .25) return null; // at the door, E is for going out
  decorate(rm);
  const fx = -Math.sin(w.yaw), fz = -Math.cos(w.yaw);
  let best = null, bs = 1e9;
  for (const t of rm.things) {
    if (pose && t.id === pose.id) continue;
    const px = G.clamp(w.x, t.x - t.hw, t.x + t.hw), pz = G.clamp(w.z, t.z - t.hd, t.z + t.hd);
    const dx = px - w.x, dz = pz - w.z, dist = Math.hypot(dx, dz);
    if (dist > (t.reach || REACH)) continue;
    const dot = dist < .02 ? 1 : (dx * fx + dz * fz) / dist;
    if (dot < FACE) continue;
    const s = dist - dot * .1; if (s < bs) { bs = s; best = t; }
  }
  return best;
}
function use() {
  const rm = room(); if (!rm) return false;
  const t = findTarget();
  if (t) { t.act(rm.fun); refresh(); return true; }
  if (pose) {
    if (pose.car) { sfx('honk'); pop('📯'); toast('📯 HONK HONK!'); return true; }
    standUp(); refresh(); return true;
  }
  return false;
}

// ---------- on screen: the prompt, the ✋ button, the dark / sleepy cover and little pop-ups ----------
function buildUI() {
  const st = document.createElement('style');
  st.textContent = `#v3use { position: fixed; right: calc(234px + env(safe-area-inset-right, 0px)); bottom: calc(130px + env(safe-area-inset-bottom, 0px)); width: 72px; height: 72px;
    border-radius: 50%; font-size: 13px; line-height: 1.1; font-weight: 700; padding: 0; background: rgba(18,24,38,.7); border: 2px solid rgba(120,220,140,.9); z-index: 3; touch-action: none; }
    @media (max-width: 600px) { #v3use { right: calc(16px + env(safe-area-inset-right, 0px)); } }
    #v3use b { display: block; font-size: 26px; } #v3use[hidden] { display: none; } #v3use:active { background: rgba(120,220,140,.9); color: #1b1b1b; }
    #v3act { position: fixed; left: 50%; bottom: calc(220px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 3; padding: 7px 16px; font-size: 16px; font-weight: 700;
      white-space: nowrap; max-width: 92vw; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
    #v3act kbd { display: inline-block; min-width: 1.4em; padding: 0 5px; margin-right: 6px; border-radius: 6px; background: var(--acc, #ffd23f); color: #1b1b1b; font: inherit; text-align: center; }
    #v3act[hidden] { display: none; }
    #v3dim { position: fixed; inset: 0; pointer-events: none; background: #050814; opacity: 0; transition: opacity .8s; display: flex; align-items: center; justify-content: center;
      font-size: 42px; font-weight: 800; color: #cfe0ff; }
    #v3dim.dark { opacity: .55; } #v3dim.sleep { opacity: .93; transition: opacity 1.2s; }
    .v3pop { position: fixed; left: 50%; top: 45%; z-index: 4; font-size: 40px; pointer-events: none; animation: v3pop 1.4s ease-out forwards; }
    @keyframes v3pop { from { transform: translate(-50%, 0) scale(.6); opacity: 1; } to { transform: translate(-50%, -140px) scale(1.2); opacity: 0; } }`;
  document.head.appendChild(st);
  const btn = document.createElement('button'); btn.id = 'v3use'; btn.hidden = true; btn.title = 'Use it (E)'; btn.innerHTML = '<b>✋</b>Use';
  btn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); use(); });
  const act = document.createElement('div'); act.id = 'v3act'; act.className = 'panel'; act.hidden = true;
  const dim = document.createElement('div'); dim.id = 'v3dim';
  const cv = G.$('c'); // the cover goes just above the city canvas, under all the buttons and panels
  if (cv && cv.parentNode === document.body && cv.nextSibling) document.body.insertBefore(dim, cv.nextSibling); else document.body.appendChild(dim);
  document.body.appendChild(act); document.body.appendChild(btn);
  ui = { btn, act, dim, text: '' };
}
function sleepFx(on) { if (!ui) buildUI(); ui.dim.classList.toggle('sleep', on); ui.dim.textContent = on ? '💤 Zzz...' : ''; }
function pop(emoji, n = 1) {
  for (let k = 0; k < n; k++) {
    const el = document.createElement('div'); el.className = 'v3pop'; el.textContent = emoji;
    el.style.marginLeft = ((k - (n - 1) / 2) * 44) + 'px'; el.style.animationDelay = (k * .12) + 's';
    document.body.appendChild(el); setTimeout(() => el.remove(), 1800);
  }
}
const toast = m => G.toast(m, 'good');
const sfx = n => { if (G.sfx) G.sfx(n); };
function refresh() {
  if (!ui) buildUI();
  const rm = room(), w = W(), on = !!(rm && w && w.on);
  target = on ? findTarget() : null;
  let text = '';
  if (target) text = target.label(rm.fun);
  else if (on && pose) text = pose.car ? 'Honk 📯 (walk to get out)' : 'Get up (or just walk)';
  if (text !== ui.text) { ui.text = text; ui.act.innerHTML = text ? '<kbd>E</kbd>' + text.replace(/&/g, '&amp;').replace(/</g, '&lt;') : ''; }
  ui.act.hidden = ui.btn.hidden = !text;
  ui.dim.classList.toggle('dark', !!(rm && rm.fun && rm.fun.dark));
}

// ---------- hooks ----------
G.on('enteredBuilding', () => { const rm = room(); if (rm) decorate(rm); pose = null; });
G.on('leftBuilding', () => { pose = null; target = null; if (ui) { sleepFx(false); refresh(); } });
G.on('frame', () => { if (room() || (ui && ui.text)) refresh(); else if (ui && ui.dim.className) refresh(); });
G.on('key', e => {
  const w = W(); if (!w || !w.on || !room() || e.repeat) return false;
  if (e.key.toLowerCase() !== 'e' || e.ctrlKey || e.metaKey) return false;
  const ok = use();
  if (ok && G.keys) G.keys.delete('e'); // so it doesn't also turn you
  return ok;
});
G.on('ready', () => {
  const V3 = G.view3d; if (!V3) return;
  const keyPan = G.keyPan; // (already wrapped by features/interiors.js for walking inside)
  G.keyPan = dt => { if (room() && V3.active && V3.walk.on && step(dt)) return; return keyPan(dt); };
});

G.indoorFun = { things: rm => decorate(rm).things, target: () => findTarget(), use, pose: () => pose, step, standUp, REACH };
})();
