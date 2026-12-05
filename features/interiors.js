// Going inside buildings in 3D walk mode 🚪.
// Walk up to a building (🚶 in 3D) and press E or the 🚪 button: you step into a room made for that kind of building
// (homes, shops, offices, factories, the Car Shop, the Pet Store with wiggly animals, schools, hospitals, museums...).
// Same controls inside (WASD / joystick, Space jumps, drag to look). Furniture and walls are solid.
// Walk out through the door (or press 🚪 / E at the door) to come back to the street right outside.
// The room is drawn by features/view3d.js while G.view3d.room is set (room.build() for the still parts,
// room.dynamic(dt) every frame for the moving ones).
// API: G.interiors = { enter(i?), leave(), inside(), doorNear(), makeRoom(i), REACH }
(() => {
'use strict';
const REACH = .45;     // how close (in tiles) you must be to a building to go in
const R = .035;        // your size inside (so you can't squeeze through furniture)
const OPEN = { road: 1, part: 1, park: 1, rail: 1, rubble: 1, busstop: 1 };
let room = null, saved = null, cool = 0, ui = null;
const V = () => G.view3d;
const W = () => G.view3d && G.view3d.walk;

function enterable(t) {
  if (!t || !t.b || OPEN[t.b]) return false;
  if (G.isZone(t.b)) return t.lvl > 0;
  return !!G.buildings[t.b];
}
// the building you are standing next to: { i: anchor tile, d: distance }
function doorNear() {
  const w = W(); if (!w || !w.on || room || w.riding) return null; // (not while sitting on a bus)
  const N = G.N, gx = Math.floor(w.x), gz = Math.floor(w.z);
  let best = null; const seen = new Set();
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    const x = gx + dx, z = gz + dz; if (x < 0 || z < 0 || x >= N || z >= N) continue;
    const a = G.anchorOf(z * N + x); if (seen.has(a)) continue; seen.add(a);
    const t = G.map[a]; if (!enterable(t)) continue;
    const s = (G.buildings[t.b] && G.buildings[t.b].size) || 1, ax = a % N, az = (a / N) | 0;
    const ex = Math.max(ax - w.x, 0, w.x - (ax + s)), ez = Math.max(az - w.z, 0, w.z - (az + s)), d = Math.hypot(ex, ez);
    if (d <= REACH && (!best || d < best.d)) best = { i: a, d };
  }
  return best;
}
function distTo(i) {
  const w = W(), N = G.N, a = G.anchorOf(i), t = G.map[a], s = (G.buildings[t.b] && G.buildings[t.b].size) || 1, ax = a % N, az = (a / N) | 0;
  return Math.hypot(Math.max(ax - w.x, 0, w.x - (ax + s)), Math.max(az - w.z, 0, w.z - (az + s)));
}

// ---------- what kind of room ----------
function kindOf(t) {
  const b = t.b;
  if (b === 'carshop' || b === 'petstore') return b;
  if (G.INTERIOR_KIND && G.INTERIOR_KIND[b]) return G.INTERIOR_KIND[b]; // landmarks borrow a room kind (features/landmarks2.js)
  if (b === 'R') return 'home';
  if (b === 'C') return t.lvl >= 2 ? 'office' : 'shop';
  if (b === 'I') return G.isTech && G.isTech(t) ? 'office' : 'factory';
  if (b === 'power' || b === 'water') return 'factory';
  if (b === 'school' || b === 'university') return 'school';
  if (b === 'hospital') return 'hospital';
  if (b === 'museum') return 'museum';
  return 'hall';
}
const ZICON = { R: '🏠', C: '🏪', I: '🏭' };
const iconOf = t => G.isZone(t.b) ? (G.isMansion && G.isMansion(t) ? '🏡' : ZICON[t.b]) : (G.buildings[t.b] && G.buildings[t.b].icon) || '🏢';
const SIZES = { home: [1.5, 1.2], shop: [1.6, 1.2], office: [1.8, 1.4], factory: [2.2, 1.8], carshop: [2.4, 1.8], petstore: [1.7, 1.3],
  school: [1.8, 1.4], hospital: [1.8, 1.3], museum: [2.2, 1.8], hall: [2, 1.6] };

// ---------- making a room ----------
// A room is a list of drawing steps (replayed into the 3D mesh) plus the solid boxes you bump into.
function makeRoom(i) {
  const a = G.anchorOf(i), t = G.map[a], kind = kindOf(t), [w, d] = SIZES[kind];
  const h = kind === 'factory' || kind === 'museum' || kind === 'hall' ? .38 : .26;
  const seed = a * 7 + 3, rnd = k => G.hsh(seed, k, 5);
  const ops = [], solids = [], movers = [];
  const rm = { i: a, type: t.b, kind, w, d, h, doorX: w / 2, doorW: .15, doorH: .18, ops, solids, movers, seed,
    name: G.nameOf(t), icon: iconOf(t), sky: [168, 208, 240], uploaded: false };
  // drawing helpers (in room space: x 0..w, z 0..d, the door is in the wall at z = d)
  const bx = (x, z, bw, bd, y0, bh, c, solid = false) => { ops.push(['box', x, z, bw, bd, y0, bh, c]); if (solid) solids.push([x - bw / 2, z - bd / 2, x + bw / 2, z + bd / 2]); return y0 + bh; };
  const fl = (x0, z0, x1, z1, y, c) => ops.push(['flat', x0, z0, x1, z1, y, c]);
  const cy = (x, z, y0, r, ch, c, seg = 10, solid = false) => { ops.push(['cyl', x, z, y0, r, ch, c, seg]); if (solid) solids.push([x - r, z - r, x + r, z + r]); };
  const pal = [[240, 232, 214], [222, 236, 228], [214, 226, 240], [244, 222, 214], [236, 230, 246]];
  const wallC = { factory: [190, 192, 196], carshop: [245, 245, 248], petstore: [255, 240, 220], hospital: [236, 246, 248], museum: [236, 228, 210] }[kind] || pal[(rnd(1) * pal.length) | 0];
  const floorC = { home: [178, 132, 90], shop: [220, 220, 214], office: [120, 130, 150], factory: [140, 140, 136], carshop: [230, 230, 236],
    petstore: [196, 220, 190], school: [190, 150, 105], hospital: [210, 225, 225], museum: [200, 180, 150], hall: [176, 150, 120] }[kind];
  // floor, ceiling, walls (with a gap for the door) and a door frame
  fl(0, 0, w, d, 0, floorC);
  ops.push(['ceil', 0, 0, w, d, h, [250, 250, 250]]);
  const dx0 = rm.doorX - rm.doorW / 2, dx1 = rm.doorX + rm.doorW / 2;
  ops.push(['wall', 0, 0, w, 0, 0, h, 0, 1, wallC, kind === 'office' || kind === 'school' ? 1 : 0]);
  ops.push(['wall', 0, d, 0, 0, 0, h, 1, 0, wallC, kind === 'home' || kind === 'hospital' ? 1 : 0]);
  ops.push(['wall', w, 0, w, d, 0, h, -1, 0, wallC, kind === 'home' || kind === 'carshop' ? 1 : 0]);
  ops.push(['wall', dx0, d, 0, d, 0, h, 0, -1, wallC, kind === 'carshop' ? 1 : 0]);
  ops.push(['wall', w, d, dx1, d, 0, h, 0, -1, wallC, kind === 'carshop' ? 1 : 0]);
  ops.push(['wall', dx1, d, dx0, d, rm.doorH, h, 0, -1, wallC, 0]);
  // skirting boards and a door frame, a doormat and a green exit sign
  const trim = [Math.max(0, wallC[0] - 70), Math.max(0, wallC[1] - 70), Math.max(0, wallC[2] - 70)];
  bx(w / 2, .006, w, .012, 0, .015, trim); bx(w / 2, d - .006, w, .012, 0, .015, trim); bx(.006, d / 2, .012, d, 0, .015, trim); bx(w - .006, d / 2, .012, d, 0, .015, trim);
  bx(dx0 - .006, d - .008, .012, .016, 0, rm.doorH + .01, [120, 80, 50]); bx(dx1 + .006, d - .008, .012, .016, 0, rm.doorH + .01, [120, 80, 50]);
  bx(rm.doorX, d - .008, rm.doorW + .024, .016, rm.doorH, .012, [120, 80, 50]);
  fl(dx0, d - .1, dx1, d - .01, .002, [150, 60, 50]);
  bx(rm.doorX, d - .012, .06, .008, rm.doorH + .02, .025, [40, 190, 90]);
  // ceiling lights
  for (let x = w / 4; x < w; x += w / 2) for (let z = d / 4; z < d; z += d / 2) bx(x, z, .12, .04, h - .008, .006, [255, 250, 225]);

  // ---------- furniture by kind ----------
  const sofa = (x, z, along, c) => { // along x (back towards -z) or along z (back towards -x)
    if (along === 'x') { bx(x, z, .28, .1, 0, .035, c, true); bx(x, z - .04, .28, .025, .035, .045, c); bx(x - .13, z, .025, .1, .035, .02, c); bx(x + .13, z, .025, .1, .035, .02, c); }
    else { bx(x, z, .1, .28, 0, .035, c, true); bx(x - .04, z, .025, .28, .035, .045, c); bx(x, z - .13, .1, .025, .035, .02, c); bx(x, z + .13, .1, .025, .035, .02, c); }
  };
  const table = (x, z, tw, td, th, c) => { bx(x, z, tw, td, th - .008, .008, c, true); for (const [p, q] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) bx(x + p * (tw / 2 - .01), z + q * (td / 2 - .01), .01, .01, 0, th - .008, c); };
  const chair = (x, z, c) => { bx(x, z, .04, .04, 0, .025, c, true); bx(x, z - .018, .04, .006, .025, .03, c); };
  const plant = (x, z) => { bx(x, z, .04, .04, 0, .035, [180, 100, 60], true); cy(x, z, .035, .04, .06, [60, 150, 70], 7); };
  const shelf = (x, z, sw, sd, sh, c, goods = true) => {
    bx(x, z, sw, sd, 0, sh, c, true);
    if (goods) for (let lvl = 0; lvl < 3; lvl++) for (let k = 0; k < 5; k++) {
      const col = [[230, 70, 60], [250, 200, 50], [70, 140, 230], [90, 190, 100], [240, 140, 200]][(k + lvl + ((x * 10) | 0)) % 5];
      const along = sw > sd, len = along ? sw : sd, p = -len / 2 + (k + .5) * len / 5;
      bx(x + (along ? p : 0), z + (along ? 0 : p), along ? len / 6 : sd + .01, along ? sd + .01 : len / 6, .015 + lvl * sh / 3, sh / 3 * .55, col);
    }
  };
  const carAt = (x, z, c, alongZ) => {
    const cw = alongZ ? .15 : .28, cd = alongZ ? .28 : .15;
    bx(x, z, cw, cd, .012, .06, c, true); bx(x, z, cw * (alongZ ? .9 : .5), cd * (alongZ ? .5 : .9), .072, .045, [190, 225, 245]);
    for (const [p, q] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) bx(x + p * cw * .36, z + q * cd * .36, alongZ ? .02 : .05, alongZ ? .05 : .02, 0, .03, [30, 30, 30]);
  };
  const cage = (x, z, cw, cd, ch) => { // a wire cage: floor, roof and bars
    bx(x, z, cw, cd, 0, .03, [220, 200, 160], true); bx(x, z, cw, cd, .03 + ch, .006, [190, 190, 200]);
    fl(x - cw / 2 + .005, z - cd / 2 + .005, x + cw / 2 - .005, z + cd / 2 - .005, .031, [240, 225, 170]);
    for (let k = 0; k <= 6; k++) { const u = -cw / 2 + k * cw / 6; bx(x + u, z + cd / 2, .004, .004, .03, ch, [170, 170, 180]); bx(x + u, z - cd / 2, .004, .004, .03, ch, [170, 170, 180]); }
    for (let k = 1; k < 5; k++) { const v = -cd / 2 + k * cd / 5; bx(x + cw / 2, z + v, .004, .004, .03, ch, [170, 170, 180]); bx(x - cw / 2, z + v, .004, .004, .03, ch, [170, 170, 180]); }
  };
  const counter = (x, z, cw, cd, c) => { bx(x, z, cw, cd, 0, .05, c, true); bx(x + cw * .3, z, .035, .03, .05, .025, [60, 60, 70]); };
  const painting = (x, z, onWall, pw, ph, y0, c) => { // onWall: 'back' (z=0), 'left' (x=0), 'right' (x=w)
    if (onWall === 'back') { bx(x, .006, pw + .016, .006, y0 - .008, ph + .016, [150, 110, 50]); bx(x, .01, pw, .006, y0, ph, c); }
    else { const X = onWall === 'left' ? .006 : w - .006, X2 = onWall === 'left' ? .01 : w - .01; bx(X, z, .006, pw + .016, y0 - .008, ph + .016, [150, 110, 50]); bx(X2, z, .006, pw, y0, ph, c); }
  };

  if (kind === 'home') {
    const c1 = [[90, 120, 200], [200, 90, 80], [100, 160, 110]][(rnd(2) * 3) | 0];
    fl(w * .3, d * .35, w * .7, d * .75, .002, [210, 190, 150]);
    sofa(.1, d * .55, 'z', c1); // sofa on the left, facing the TV
    table(w * .45, d * .55, .12, .16, .035, [150, 100, 60]);
    bx(w - .04, d * .55, .06, .22, 0, .04, [90, 70, 60], true); bx(w - .03, d * .55, .01, .2, .05, .11, [20, 20, 25]);
    bx(.17, .17, .2, .3, 0, .03, [240, 240, 240], true); bx(.17, .17, .2, .2, .03, .008, c1); bx(.17, .05, .16, .06, .03, .015, [255, 255, 255]); bx(.17, .02, .22, .02, 0, .07, [150, 100, 60]);
    table(w * .75, .2, .2, .14, .05, [170, 120, 70]); chair(w * .75 - .06, .32, [150, 100, 60]); chair(w * .75 + .06, .32, [150, 100, 60]);
    bx(w * .5, .03, .24, .06, 0, .06, [235, 235, 235], true); bx(w * .5, .03, .24, .06, .06, .006, [90, 90, 95]); // kitchen counter
    plant(w - .06, .06); plant(.06, d - .06);
    painting(w * .5, 0, 'back', .14, .08, .1, [120, 180, 230]);
    bx(.05, d * .25, .03, .03, 0, .12, [200, 180, 120], true); cy(.05, d * .25, .12, .03, .03, [255, 240, 190], 8);
  } else if (kind === 'shop') {
    for (const x of [.35, .7, 1.05]) shelf(x, d * .42, .07, .46, .13, [210, 210, 215]);
    bx(w - .04, d * .4, .07, .5, 0, .16, [160, 210, 235], true); // fridge wall
    for (let k = 0; k < 4; k++) bx(w - .075, d * .2 + k * .12, .005, .1, .02, .12, [230, 245, 255]);
    counter(w - .25, d - .25, .26, .08, [180, 70, 60]);
    bx(.1, d - .12, .1, .1, 0, .05, [200, 160, 90], true); // fruit stand
    for (let k = 0; k < 6; k++) cy(.07 + (k % 3) * .03, d - .14 + ((k / 3) | 0) * .04, .05, .014, .014, [[230, 60, 50], [250, 170, 40], [120, 200, 70]][k % 3], 6);
    plant(.06, .06);
  } else if (kind === 'office') {
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
      const x = .35 + c * .5, z = .3 + r * .45;
      table(x, z, .18, .09, .045, [200, 200, 205]); bx(x, z - .025, .07, .01, .045, .045, [30, 30, 40]); bx(x, z + .02, .05, .02, .045, .004, [60, 60, 60]);
      chair(x, z + .08, [50, 90, 160]);
    }
    bx(w - .05, .05, .05, .05, 0, .08, [230, 230, 240], true); cy(w - .05, .05, .08, .02, .04, [150, 200, 240], 8); // water cooler
    plant(.06, .06); plant(w - .06, d - .06);
    painting(w / 2, 0, 'back', .3, .1, .12, [60, 120, 200]);
  } else if (kind === 'factory') {
    for (let k = 0; k < 3; k++) { // big machines
      const x = .4 + k * .7;
      bx(x, .3, .34, .26, 0, .16, [120, 130, 140], true); bx(x, .3, .36, .28, .07, .02, [240, 190, 40]);
      cy(x - .08, .3, .16, .04, .08, [160, 90, 70], 8); bx(x + .1, .44, .08, .02, .06, .05, [40, 40, 50]);
    }
    bx(w / 2, d * .6, w - .5, .1, 0, .05, [70, 70, 75], true); // conveyor belt
    for (let k = 0; k < 6; k++) movers.push({ kind: 'crate', k, x0: .25, x1: w - .25, z: d * .6, ph: k / 6 });
    for (const x of [.15, w - .15]) { cy(x, d - .25, 0, .08, .3, [180, 180, 190], 12, true); }
    bx(w - .3, d - .2, .16, .12, 0, .1, [200, 120, 40], true); // forklift-ish
    painting(w / 2, 0, 'back', .3, .06, .25, [240, 190, 40]);
  } else if (kind === 'carshop') {
    cy(w / 2, d * .45, 0, .26, .012, [200, 200, 210], 24, true);
    movers.push({ kind: 'spin', x: w / 2, z: d * .45, c: [[220, 40, 40], [40, 90, 220], [250, 200, 40]][(rnd(3) * 3) | 0] });
    carAt(.3, .3, [60, 160, 90], true); carAt(w - .3, .3, [240, 240, 245], true); carAt(.3, d - .45, [250, 140, 40], true); carAt(w - .3, d - .45, [30, 30, 40], true);
    table(w * .72, .14, .2, .08, .05, [240, 240, 240]); bx(w * .72, .13, .06, .01, .05, .04, [30, 30, 40]); chair(w * .72, .23, [220, 50, 50]);
    painting(w * .3, 0, 'back', .3, .1, .12, [220, 50, 50]); painting(d / 2, d / 2, 'left', .3, .1, .12, [60, 120, 220]);
    for (const [x, c] of [[.1, [240, 80, 80]], [w - .1, [90, 170, 255]]]) { bx(x, d - .1, .006, .006, 0, .2, [90, 90, 90], true); cy(x, d - .1, .2, .03, .06, c, 8); }
    plant(.06, d / 2); plant(w - .06, d / 2);
  } else if (kind === 'petstore') {
    // fish tank on the back wall
    bx(.35, .1, .5, .16, 0, .06, [120, 80, 50], true); bx(.35, .1, .48, .14, .06, .1, [90, 170, 230]); bx(.35, .1, .5, .16, .16, .008, [60, 60, 70]);
    fl(.12, .04, .58, .16, .062, [230, 210, 150]);
    for (let k = 0; k < 4; k++) bx(.15 + k * .1, .1, .008, .008, .062, .04 + (k % 2) * .02, [60, 170, 80]);
    for (let k = 0; k < 6; k++) movers.push({ kind: 'fish', x0: .14, x1: .56, z: .06 + (k % 3) * .03, y: .08 + (k % 3) * .025, ph: k * 1.3, c: [[255, 140, 30], [255, 220, 40], [80, 200, 255], [255, 90, 150]][k % 4] });
    // cages along the right wall with a puppy, a kitten and a bunny
    const kinds = ['dog', 'cat', 'bunny'];
    for (let k = 0; k < 3; k++) {
      const z = .2 + k * .3; cage(w - .12, z, .18, .24, .1);
      movers.push({ kind: kinds[k], x: w - .12, z, y: .031, ph: k * 2, sp: 0, range: .04, col: [[200, 150, 90], [120, 120, 125], [245, 245, 245]][k] });
    }
    // a puppy pen in the middle with two puppies running about
    const px = w * .42, pz = d * .58, pw = .44, pd = .3;
    for (const [x, z, a, b] of [[px, pz - pd / 2, pw, .01], [px, pz + pd / 2, pw, .01], [px - pw / 2, pz, .01, pd], [px + pw / 2, pz, .01, pd]]) bx(x, z, a, b, 0, .045, [230, 200, 150], true);
    solids.push([px - pw / 2, pz - pd / 2, px + pw / 2, pz + pd / 2]);
    fl(px - pw / 2 + .01, pz - pd / 2 + .01, px + pw / 2 - .01, pz + pd / 2 - .01, .003, [140, 200, 110]);
    movers.push({ kind: 'dog', x: px, z: pz - .06, y: .003, ph: 0, sp: .7, range: pw / 2 - .06, col: [240, 220, 180] });
    movers.push({ kind: 'dog', x: px, z: pz + .07, y: .003, ph: 2.5, sp: .9, range: pw / 2 - .06, col: [60, 50, 45] });
    cy(px - .1, pz, .003, .03, .02, [220, 60, 60], 8); // ball
    // bird cage on a stand
    bx(.12, d * .55, .02, .02, 0, .13, [120, 120, 130], true); cy(.12, d * .55, .13, .06, .1, [210, 200, 120], 10);
    movers.push({ kind: 'bird', x: .12, z: d * .55, y: .17, ph: 1 });
    shelf(.08, d * .3 - .05, .07, .22, .12, [220, 220, 225]); // pet food
    counter(w * .3, d - .2, .26, .08, [60, 180, 170]);
    plant(w - .06, d - .06);
  } else if (kind === 'school') {
    bx(w / 2, .006, .6, .008, .07, .13, [40, 90, 60]); bx(w / 2, .01, .6, .01, .065, .006, [150, 110, 60]);
    table(w / 2, .2, .2, .09, .05, [150, 100, 60]);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) { const x = .35 + c * .37, z = .45 + r * .25; table(x, z, .1, .07, .04, [200, 160, 100]); chair(x, z + .06, [80, 140, 220]); }
    plant(.06, .06); painting(0, d / 2, 'left', .2, .1, .1, [250, 220, 80]);
  } else if (kind === 'hospital') {
    for (let k = 0; k < 3; k++) {
      const x = .3 + k * .5;
      bx(x, .2, .14, .28, 0, .04, [245, 245, 250], true); bx(x, .09, .12, .05, .04, .015, [255, 255, 255]); bx(x, .24, .14, .18, .04, .006, [120, 180, 230]);
      bx(x + .1, .2, .006, .3, .02, .16, [170, 220, 200]); // curtain
    }
    counter(w * .7, d - .25, .34, .09, [230, 70, 70]);
    bx(w * .5, .01, .08, .006, .14, .025, [220, 40, 40]); bx(w * .5, .01, .025, .006, .1, .1, [220, 40, 40]); // red cross
    for (let k = 0; k < 3; k++) chair(.15 + k * .07, d - .15, [90, 160, 220]);
    plant(w - .06, .06);
  } else if (kind === 'museum') {
    // a blocky dinosaur!
    const dx = w / 2, dz = d * .45, bone = [235, 228, 205];
    bx(dx, dz, .5, .36, 0, .03, [120, 100, 80], true);
    for (const [p, q] of [[-.1, -.07], [-.1, .07], [.1, -.07], [.1, .07]]) bx(dx + p, dz + q, .03, .03, .03, .12, bone);
    bx(dx, dz, .3, .1, .15, .08, bone); bx(dx + .2, dz, .08, .05, .2, .1, bone); bx(dx + .27, dz, .1, .06, .29, .06, bone);
    for (let k = 0; k < 5; k++) bx(dx - .17 - k * .04, dz, .04, .04 - k * .005, .17 - k * .02, .03, bone);
    for (let k = 0; k < 5; k++) { const x = .3 + k * .4; painting(x, 0, 'back', .2, .14, .1, [[200, 80, 60], [60, 140, 200], [240, 200, 60], [90, 170, 90], [170, 90, 200]][k]); }
    for (const [x, z] of [[.3, d - .4], [w - .3, d - .4]]) { bx(x, z, .1, .1, 0, .08, [240, 240, 245], true); cy(x, z, .08, .03, .08, [235, 190, 60], 8); }
    painting(0, d / 2, 'left', .3, .15, .1, [120, 90, 60]); painting(0, d / 2, 'right', .3, .15, .1, [60, 90, 120]);
  } else { // hall: stations, landmarks, everything else, themed by the building's colour
    const th = [[220, 60, 60], [60, 120, 220], [240, 190, 40], [80, 180, 100], [170, 90, 200]][(rnd(4) * 5) | 0];
    fl(w * .3, .1, w * .7, d - .1, .002, th.map(v => Math.min(255, v + 40)));
    bx(w / 2, .01, .6, .01, .12, .16, th); bx(w / 2, .015, .5, .006, .14, .12, [250, 250, 250]);
    for (const x of [.3, w - .3]) for (const z of [.4, d - .4]) cy(x, z, 0, .05, h, [230, 225, 215], 10, true);
    for (let r = 0; r < 2; r++) for (const x of [w * .3, w * .7]) { const z = .6 + r * .3; bx(x, z, .3, .06, 0, .03, [150, 100, 60], true); bx(x, z - .025, .3, .01, .03, .03, [150, 100, 60]); }
    plant(.06, .06); plant(w - .06, .06);
  }
  G.emit('roomMade', rm, { bx, fl, cy, counter, plant, table, chair, painting }); // other features dress the room (shop counters, landmark props)
  rm.build = () => buildRoom(rm);
  rm.dynamic = dt => moveRoom(rm, dt);
  return rm;
}

// ---------- drawing the room ----------
function buildRoom(rm) {
  const M = G.view3d.mesh, C = M.C;
  for (const o of rm.ops) {
    const [k, ...a] = o;
    if (k === 'box') M.box(a[0], a[1], a[2], a[3], a[4], a[5], a[6]);
    else if (k === 'flat') M.flat(a[0], a[1], a[2], a[3], a[4], C(a[5]));
    else if (k === 'ceil') { const c = C(a[5], .85); M.quad([a[0], a[4], a[1]], [a[2], a[4], a[1]], [a[2], a[4], a[3]], [a[0], a[4], a[3]], c, [rm.w / 2, 0, rm.d / 2]); }
    else if (k === 'cyl') M.cyl(a[0], a[1], a[2], a[3], a[4], a[5], a[6]);
    else if (k === 'wall') M.wall(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], C(a[8]), a[9]);
  }
  // the bright street outside the door
  M.wall(rm.doorX - .3, rm.d + .25, rm.doorX + .3, rm.d + .25, -.05, .4, 0, -1, C([150, 205, 240]));
  M.flat(rm.doorX - .3, rm.d, rm.doorX + .3, rm.d + .25, -.001, C([170, 170, 165]));
}
// a box turned by angle `an` around the up axis
function obox(cx, cz, w, d, y0, h, an, c) {
  const M = G.view3d.mesh, col = M.C(c), ca = Math.cos(an), sa = Math.sin(an), y1 = y0 + h, ctr = [cx, y0 + h / 2, cz];
  const p = (u, v, y) => [cx + u * ca - v * sa, y, cz + u * sa + v * ca], hw = w / 2, hd = d / 2;
  const A = [-hw, -hd], B = [hw, -hd], Cc = [hw, hd], D = [-hw, hd];
  M.quad(p(...A, y1), p(...B, y1), p(...Cc, y1), p(...D, y1), col, ctr);
  for (const [s, e] of [[A, B], [B, Cc], [Cc, D], [D, A]]) M.quad(p(...s, y0), p(...e, y0), p(...e, y1), p(...s, y1), col, ctr);
}
function creature(m, x, z, y, face, tm) { // face: angle the animal looks along (0 = +x)
  const c = m.col || [200, 150, 90], dark = c.map(v => v * .6), ca = Math.cos(face), sa = Math.sin(face);
  const at = (u, v) => [x + u * ca - v * sa, z + u * sa + v * ca];
  const part = (u, v, yy, w, d, h, col) => { const [px, pz] = at(u, v); obox(px, pz, w, d, y + yy, h, face, col); };
  if (m.kind === 'dog' || m.kind === 'cat') {
    const s = m.kind === 'cat' ? .85 : 1, run = m.sp ? Math.sin(tm * 14 + m.ph) : 0, bob = Math.abs(Math.sin(tm * (m.sp ? 14 : 3) + m.ph)) * .006;
    for (const [u, v, k] of [[.022, .01, 1], [.022, -.01, -1], [-.022, .01, -1], [-.022, -.01, 1]]) part(u * s + run * .006 * k, v * s, 0, .01 * s, .01 * s, .02 * s, dark);
    part(0, 0, .018 * s + bob, .065 * s, .03 * s, .025 * s, c);
    const nod = Math.sin(tm * 2 + m.ph) * .006;
    part(.04 * s, nod, .03 * s + bob, .03 * s, .028 * s, .026 * s, c);
    part(.058 * s, nod, .034 * s + bob, .012 * s, .014 * s, .01 * s, m.kind === 'cat' ? [255, 170, 180] : [40, 30, 30]); // nose
    part(.04 * s, nod + .01 * s, .055 * s + bob, .01 * s, .008, m.kind === 'cat' ? .014 * s : .01 * s, dark); part(.04 * s, nod - .01 * s, .055 * s + bob, .01 * s, .008, m.kind === 'cat' ? .014 * s : .01 * s, dark);
    const wag = Math.sin(tm * (m.kind === 'cat' ? 3 : 16) + m.ph) * .012;
    if (m.kind === 'cat') part(-.04 * s, wag, .03 * s, .008, .008, .04, c); else part(-.04, wag, .035 + bob, .02, .008, .008, c);
  } else if (m.kind === 'bunny') {
    const hop = Math.max(0, Math.sin(tm * 5 + m.ph)) * .02;
    part(0, 0, hop, .045, .032, .03, c); part(.026, 0, .02 + hop, .024, .024, .022, c);
    const ear = Math.sin(tm * 4) * .004;
    part(.024, .007, .042 + hop, .008, .006, .03 + ear, c); part(.024, -.007, .042 + hop, .008, .006, .03 - ear, c);
    part(.04, 0, .03 + hop, .006, .008, .006, [255, 150, 170]); part(-.026, 0, .012 + hop, .012, .012, .012, [255, 255, 255]);
  } else if (m.kind === 'bird') {
    const flap = Math.sin(tm * 20) * .012;
    part(0, 0, 0, .03, .018, .02, [60, 200, 90]); part(.018, 0, .012, .016, .016, .016, [250, 210, 40]); part(.03, 0, .016, .008, .005, .004, [250, 140, 30]);
    part(0, .014, .014 + flap, .02, .014, .003, [40, 160, 220]); part(0, -.014, .014 + flap, .02, .014, .003, [40, 160, 220]);
  }
}
function moveRoom(rm, dt) {
  const M = G.view3d.mesh, tm = G.time;
  void dt;
  for (const m of rm.movers) {
    if (m.kind === 'fish') {
      const p = (Math.sin(tm * .7 + m.ph) + 1) / 2, x = m.x0 + (m.x1 - m.x0) * p, dir = Math.cos(tm * .7 + m.ph) > 0 ? 0 : Math.PI;
      const z = m.z + Math.sin(tm * 1.3 + m.ph) * .01, y = m.y + Math.sin(tm * 2 + m.ph) * .006, tail = Math.sin(tm * 12 + m.ph) * .3;
      obox(x, z, .026, .01, y, .014, dir, m.c);
      obox(x - Math.cos(dir) * .018, z, .01, .012, y + .002, .01, dir + tail, m.c.map(v => v * .8));
    } else if (m.kind === 'crate') {
      const p = ((tm * .08 + m.ph) % 1), x = m.x0 + (m.x1 - m.x0) * p;
      M.box(x, m.z, .06, .06, .05, .05, [190, 140, 80]);
    } else if (m.kind === 'spin') {
      const an = tm * .5 + (m.ph || 0); // (m.ph lets features/indoorfun.js stop the turntable)
      obox(m.x, m.z, .3, .16, .014, .065, an, m.c); obox(m.x, m.z, .16, .14, .079, .05, an, [190, 225, 245]);
      for (const [p, q] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const u = p * .1, v = q * .065; obox(m.x + u * Math.cos(an) - v * Math.sin(an), m.z + u * Math.sin(an) + v * Math.cos(an), .05, .02, .012, .032, an, [30, 30, 30]); }
    } else if (m.sp) { // running back and forth in the pen
      const s = Math.sin(tm * m.sp + m.ph), x = m.x + s * m.range, face = Math.cos(tm * m.sp + m.ph) > 0 ? 0 : Math.PI;
      creature(m, x, m.z, m.y, face, tm);
    } else { // in a cage: turns around now and then, wiggles
      const face = Math.sin(tm * .4 + m.ph) * 1.2 + Math.PI / 2 + (m.kind === 'bird' ? 0 : Math.PI / 2);
      creature(m, m.x, m.z, m.y, face, tm);
    }
  }
}

// ---------- walking inside ----------
function free(rm, x, z) {
  const inDoor = Math.abs(x - rm.doorX) < rm.doorW / 2 - R * .5;
  if (x < R || x > rm.w - R || z < R) return false;
  if (z > rm.d - R && !(inDoor && z < rm.d + .1)) return false;
  for (const s of rm.solids) if (x > s[0] - R && x < s[2] + R && z > s[1] - R && z < s[3] + R) return false;
  return true;
}
function walkInside(dt) {
  const w = W(), k = G.keys, rm = room;
  let fwd = -w.jy, side = w.jx;
  if (k.has('w') || k.has('arrowup')) fwd += 1; if (k.has('s') || k.has('arrowdown')) fwd -= 1;
  if (k.has('d')) side += 1; if (k.has('a')) side -= 1;
  if (k.has('q') || k.has('arrowleft')) w.yaw += dt * 1.8; if (k.has('e') || k.has('arrowright')) w.yaw -= dt * 1.8;
  const P = G.view3d.PITCH || 1.4; // look up and down about 80 degrees
  if (k.has('r') || k.has('pageup')) w.pitch = G.clamp(w.pitch + dt, -P, P); if (k.has('f') || k.has('pagedown')) w.pitch = G.clamp(w.pitch - dt, -P, P);
  const l = Math.hypot(fwd, side); if (l > 1) { fwd /= l; side /= l; }
  const sp = (k.has('shift') ? .9 : .45) * dt, sx = Math.sin(w.yaw), cz = Math.cos(w.yaw);
  const dx = (-sx * fwd + cz * side) * sp, dz = (-cz * fwd - sx * side) * sp;
  if (dx && free(rm, w.x + dx, w.z)) w.x += dx; // each direction on its own, so you slide along walls
  if (dz && free(rm, w.x, w.z + dz)) w.z += dz;
  if (w.z > rm.d + .02) { leave(); return; } // walked out through the door
  if (w.hop > 0 || w.vy > 0) {
    w.vy -= 7 * dt; w.hop += w.vy * dt;
    if (w.hop <= 0) { w.hop = 0; w.vy = 0; }
  }
  w.hop = Math.min(w.hop, rm.h - G.view3d.mesh.EYE - .02); // bonk: don't go through the ceiling
  w.y = G.view3d.mesh.EYE + w.hop;
}
const atDoor = () => room && Math.abs(W().x - room.doorX) < .2 && W().z > room.d - .25;

// ---------- going in and out ----------
function enter(i) {
  const w = W(); if (!w || !w.on || room || cool > 0) return false;
  let target;
  if (i === undefined) target = doorNear();
  else { const a = G.anchorOf(i); target = enterable(G.map[a]) && distTo(a) <= REACH ? { i: a } : null; }
  if (!target) { if (i === undefined) G.toast('🚪 Walk right up to a building first, then press E or 🚪.', 'bad'); return false; }
  const rm = makeRoom(target.i);
  saved = { x: w.x, z: w.z, y: w.y, yaw: w.yaw, pitch: w.pitch, swim: w.swim };
  room = rm; G.view3d.room = rm; G.indoors = true;
  Object.assign(w, { x: rm.doorX, z: rm.d - .12, yaw: 0, pitch: 0, hop: 0, vy: 0, swim: false });
  w.y = G.view3d.mesh.EYE;
  cool = .35; showUI();
  if (G.sfx) G.sfx('open');
  G.toast(`🚪 You went into the ${rm.icon} ${rm.name}! Walk out the door (or press 🚪) to leave.`, 'good');
  G.emit('enteredBuilding', rm.i, rm.kind);
  return true;
}
function leave(quiet) {
  if (!room) return false;
  const w = W(), rm = room;
  room = null; G.view3d.room = null; G.indoors = false;
  if (saved) {
    // stand just outside, facing away from the building
    Object.assign(w, { x: saved.x, z: saved.z, y: saved.y, yaw: saved.yaw + Math.PI, pitch: 0, hop: 0, vy: 0, swim: saved.swim });
    saved = null;
  }
  cool = .35; showUI();
  if (!quiet && G.sfx) G.sfx('close');
  G.emit('leftBuilding', rm.i, rm.kind);
  return true;
}

// ---------- on-screen bits: the 🚪 button and the name banner ----------
function buildUI() {
  const st = document.createElement('style');
  st.textContent = `#v3door { position: fixed; right: calc(152px + env(safe-area-inset-right, 0px)); bottom: calc(130px + env(safe-area-inset-bottom, 0px)); width: 72px; height: 72px;
    border-radius: 50%; font-size: 13px; line-height: 1.1; font-weight: 700; padding: 0; background: rgba(18,24,38,.7); border: 2px solid rgba(255,210,63,.8); z-index: 3; touch-action: none; }
    @media (max-width: 600px) { #v3door { right: calc(72px + env(safe-area-inset-right, 0px)); bottom: calc(214px + env(safe-area-inset-bottom, 0px)); } }
    #v3door b { display: block; font-size: 26px; } #v3door[hidden] { display: none; } #v3door:active { background: rgba(255,210,63,.9); color: #1b1b1b; }
    #v3room { position: fixed; left: 50%; top: 80px; transform: translateX(-50%); z-index: 3; padding: 6px 16px; font-size: 17px; font-weight: 700; color: var(--acc, #ffd23f);
      white-space: nowrap; max-width: 92vw; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
    #v3room[hidden] { display: none; }`;
  document.head.appendChild(st);
  const btn = document.createElement('button'); btn.id = 'v3door'; btn.hidden = true; btn.title = 'Go in / go out (E)';
  document.body.appendChild(btn);
  btn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (room) leave(); else enter(); });
  const ban = document.createElement('div'); ban.id = 'v3room'; ban.className = 'panel'; ban.hidden = true;
  document.body.appendChild(ban);
  ui = { btn, ban, label: '' };
}
function showUI() {
  if (!ui) buildUI();
  const w = W(), walking = !!(w && w.on && G.view3d.active !== false);
  let label = '';
  if (room) label = 'out'; else if (walking && doorNear()) label = 'in';
  if (label !== ui.label) { ui.label = label; ui.btn.innerHTML = label === 'out' ? '<b>🚪</b>Go out' : '<b>🚪</b>Go in'; }
  ui.btn.hidden = !label;
  ui.ban.hidden = !room;
  if (room) {
    ui.ban.textContent = `${room.icon} ${room.name}`;
    const tb = G.$('top') && G.$('top').getBoundingClientRect(); if (tb && tb.bottom) ui.ban.style.top = (tb.bottom + 8) + 'px';
  }
  const mini = document.getElementById('v3map'); if (mini && w && w.on) mini.hidden = !!room;
}
G.on('frame', dt => {
  if (cool > 0) cool -= dt;
  const w = W(); if (!w) return;
  if (room && !w.on) leave(true);
  if (ui || (w.on && !room)) showUI();
});

// ---------- hooks ----------
G.on('key', e => {
  if (!W() || !W().on || e.repeat) return false;
  if (e.key.toLowerCase() !== 'e' || e.ctrlKey || e.metaKey) return false;
  const ok = room ? atDoor() && leave() : !!doorNear() && enter();
  if (ok && G.keys) G.keys.delete('e'); // so it doesn't also turn you
  return ok;
});
G.on('pointerTool', () => !!room); // no building from inside a room
G.on('ready', () => {
  const V3 = G.view3d; if (!V3) return;
  const keyPan = G.keyPan;
  G.keyPan = dt => { if (room && V3.active && V3.walk.on) return walkInside(dt); return keyPan(dt); };
  const stop = V3.walkStop; V3.walkStop = () => { if (room) leave(true); return stop(); };
  const at = V3.walkAt; V3.walkAt = i => { if (room) leave(true); return at(i); };
});
for (const ev of ['newCity', 'load', 'showStart']) G.on(ev, () => { if (room) leave(true); });

G.interiors = { enter, leave, inside: () => room, doorNear, makeRoom, kindOf, REACH, walkInside };
})();
