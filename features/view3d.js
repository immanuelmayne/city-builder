// 3D mode: 🧊 top-bar button or the V key. Draws the city as real 3D shapes with WebGL that you can spin, tilt and zoom.
// You can still build: tap/click uses the current tool, drag paints with road/zone/bulldoze tools.
// Controls: drag (with Inspect or ✋, or Shift+drag) spins, right-drag or two fingers move, wheel or pinch zooms,
// two-finger twist spins, Q/E spin, R/F tilt, WASD move. The 3D picture is copied onto the normal game canvas,
// so coins, "+$" numbers, weather and postcards keep working.
// API: G.view3d = { active, enter, exit, toggle, buildMesh, cam }
(() => {
'use strict';
const V = G.view3d = { active: false };
const PX = 1 / 34;                 // 2D pixels -> 3D units (1 tile = 1 unit)
const ELU = () => G.EL * PX;       // one elevation step
const cam = V.cam = { tx: 24, tz: 24, yaw: Math.PI / 4, pitch: .62, dist: 22, spin: false };
// walking as a person: position, which way you face, and the on-screen joystick
const walk = V.walk = { on: false, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, jx: 0, jy: 0, hop: 0, vy: 0 };
const EYE = .09; // eye height (a house is about .3 tall)
const PITCH = V.PITCH = 1.4; // you can look up and down about 80 degrees

// ---------- mesh builder ----------
// vertex: position(3) normal(3) colour(3) uv(3: u, v, kind 0 plain / 1 windows / 2 water / 3 grass / 4 lamp, glows at night / 5 lamp light on the road)
const mk = () => ({ buf: new Float32Array(1 << 16), n: 0 });
let B = mk();
// scratch buffers that are reused every frame / every chunk (making new big arrays all the time makes the game stutter)
const reuse = s => { s.n = 0; return s; };
const dynB = mk(), prevB = mk(), chunkB = mk(), shB = mk();
function ensure(k) { if (B.n + k > B.buf.length) { const b = new Float32Array(Math.max(B.buf.length * 2, B.n + k)); b.set(B.buf.subarray(0, B.n)); B.buf = b; } }
function v(x, y, z, nx, ny, nz, c, u, w, k) { const b = B.buf; let n = B.n; b[n++] = x; b[n++] = y; b[n++] = z; b[n++] = nx; b[n++] = ny; b[n++] = nz; b[n++] = c[0]; b[n++] = c[1]; b[n++] = c[2]; b[n++] = u; b[n++] = w; b[n++] = k; B.n = n; }
const C = (c, m = 1) => [Math.min(1, c[0] / 255 * m), Math.min(1, c[1] / 255 * m), Math.min(1, c[2] / 255 * m)];
// a flat triangle; the normal is turned to face away from `ctr` (the middle of the shape)
function tri(a, b, c, col, ctr, k = 0) {
  ensure(36);
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
  let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
  const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  if (ctr) { const mx = (a[0] + b[0] + c[0]) / 3 - ctr[0], my = (a[1] + b[1] + c[1]) / 3 - ctr[1], mz = (a[2] + b[2] + c[2]) / 3 - ctr[2]; if (nx * mx + ny * my + nz * mz < 0) { nx = -nx; ny = -ny; nz = -nz; } }
  v(a[0], a[1], a[2], nx, ny, nz, col, 0, 0, k); v(b[0], b[1], b[2], nx, ny, nz, col, 0, 0, k); v(c[0], c[1], c[2], nx, ny, nz, col, 0, 0, k);
}
const quad = (a, b, c, d, col, ctr, k) => { tri(a, b, c, col, ctr, k); tri(a, c, d, col, ctr, k); };
// flat horizontal rectangle
function flat(x0, z0, x1, z1, y, col, k = 0) {
  ensure(72);
  v(x0, y, z0, 0, 1, 0, col, 0, 0, k); v(x1, y, z0, 0, 1, 0, col, 0, 0, k); v(x1, y, z1, 0, 1, 0, col, 0, 0, k);
  v(x0, y, z0, 0, 1, 0, col, 0, 0, k); v(x1, y, z1, 0, 1, 0, col, 0, 0, k); v(x0, y, z1, 0, 1, 0, col, 0, 0, k);
}
// vertical wall from (ax,az) to (bx,bz); u runs along it and v up it (for windows)
function wall(ax, az, bx, bz, y0, y1, nx, nz, col, k = 0) {
  ensure(72);
  const L = Math.hypot(bx - ax, bz - az), h = y1 - y0;
  v(ax, y0, az, nx, 0, nz, col, 0, 0, k); v(bx, y0, bz, nx, 0, nz, col, L, 0, k); v(bx, y1, bz, nx, 0, nz, col, L, h, k);
  v(ax, y0, az, nx, 0, nz, col, 0, 0, k); v(bx, y1, bz, nx, 0, nz, col, L, h, k); v(ax, y1, az, nx, 0, nz, col, 0, h, k);
}
// a box centred on (cx, cz): w along x, d along z, from y0 up by h
function box(cx, cz, w, d, y0, h, c, win = false) {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y0 + h, col = C(c), k = win && h > .22 ? 1 : 0;
  flat(x0, z0, x1, z1, y1, col);
  wall(x0, z0, x1, z0, y0, y1, 0, -1, col, k); wall(x1, z1, x0, z1, y0, y1, 0, 1, col, k);
  wall(x0, z1, x0, z0, y0, y1, -1, 0, col, k); wall(x1, z0, x1, z1, y0, y1, 1, 0, col, k);
  return y1;
}
function gable(cx, cz, w, d, y, rh, c) { // pointed roof, ridge along the longer side
  const col = C(c), ctr = [cx, y, cz], hw = w / 2, hd = d / 2;
  if (w >= d) {
    const A = [cx - hw, y, cz - hd], Bp = [cx + hw, y, cz - hd], Cp = [cx + hw, y, cz + hd], D = [cx - hw, y, cz + hd], R0 = [cx - hw, y + rh, cz], R1 = [cx + hw, y + rh, cz];
    quad(A, Bp, R1, R0, col, ctr); quad(D, Cp, R1, R0, col, ctr); tri(A, D, R0, col, ctr); tri(Bp, Cp, R1, col, ctr);
  } else {
    const A = [cx - hw, y, cz - hd], Bp = [cx - hw, y, cz + hd], Cp = [cx + hw, y, cz + hd], D = [cx + hw, y, cz - hd], R0 = [cx, y + rh, cz - hd], R1 = [cx, y + rh, cz + hd];
    quad(A, Bp, R1, R0, col, ctr); quad(D, Cp, R1, R0, col, ctr); tri(A, D, R0, col, ctr); tri(Bp, Cp, R1, col, ctr);
  }
  return y + rh;
}
function cyl(cx, cz, y0, r, h, c, seg = 10, rTop = r, cap = true, win = false) {
  const col = C(c), ctr = [cx, y0 + h / 2, cz], y1 = y0 + h;
  for (let s = 0; s < seg; s++) {
    const a0 = s / seg * Math.PI * 2, a1 = (s + 1) / seg * Math.PI * 2;
    const p0 = [cx + Math.cos(a0) * r, y0, cz + Math.sin(a0) * r], p1 = [cx + Math.cos(a1) * r, y0, cz + Math.sin(a1) * r];
    const q0 = [cx + Math.cos(a0) * rTop, y1, cz + Math.sin(a0) * rTop], q1 = [cx + Math.cos(a1) * rTop, y1, cz + Math.sin(a1) * rTop];
    if (rTop > 0) quad(p0, p1, q1, q0, col, ctr, win ? 1 : 0); else tri(p0, p1, q0, col, ctr);
    if (cap && rTop > 0) tri([cx, y1, cz], q0, q1, col, [cx, y0, cz]);
  }
  return y1;
}
// a box whose faces all have one kind (4 lamp glow, 6 red tail light glow, 8 cloud / steam)
function kbox(cx, cz, w, d, y0, h, c, k) {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y0 + h, col = C(c);
  flat(x0, z0, x1, z1, y1, col, k);
  wall(x0, z0, x1, z0, y0, y1, 0, -1, col, k); wall(x1, z1, x0, z1, y0, y1, 0, 1, col, k);
  wall(x0, z1, x0, z0, y0, y1, -1, 0, col, k); wall(x1, z0, x1, z1, y0, y1, 1, 0, col, k);
  return y1;
}
// trees come in kinds like in 2D: 0 round leafy tree, 1 pine, 2 palm, 3 bush (no kind: the seed picks round or pine)
const TREE_GREEN = [[52, 128, 58], [72, 146, 60], [88, 140, 52], [60, 120, 70]];
let treeShadows = null; // while the city mesh is built: [x, z, radius, y, height] of every tree, for shadows
function tree(x, z, y, s, seed, tint, kind) {
  if (kind === undefined) kind = G.hsh(seed, 4, 4) < .28 ? 1 : 0;
  const g = G.filter('treeColor', tint || (kind === 1 ? [40, 112, 66] : kind === 2 ? [64, 152, 72] : TREE_GREEN[(G.hsh(seed, 1, 2) * 4) | 0]), seed), dk = g.map(c => c * .82);
  G.emit('treeColorDone'); // no 2D tree is drawn here: let the World feature show the 2D canvas again
  if (treeShadows) treeShadows.push(x, z, (kind === 3 ? .1 : .15) * s, y, (kind === 3 ? .12 : kind === 2 ? .5 : .45) * s);
  if (kind === 3) { cyl(x, z, y, .13 * s, .1 * s, dk, 6, .08 * s); return; }
  if (kind === 2) { // palm: a leaning trunk and long drooping leaves
    const lx = (G.hsh(seed, 2, 7) - .5) * .12 * s;
    for (let k = 0; k < 3; k++) box(x + lx * k / 3, z, .035 * s, .035 * s, y + k * .15 * s, .16 * s, [150, 112, 72]);
    const tx = x + lx, ty = y + .46 * s, ctr = [tx, ty - 1, z];
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2 + seed, ca = Math.cos(a), sa = Math.sin(a), L = .26 * s, w = .05 * s;
      const tip = [tx + ca * L, ty - .08 * s, z + sa * L], l = [tx - sa * w, ty + .02, z + ca * w], r = [tx + sa * w, ty + .02, z - ca * w];
      tri(l, r, tip, C(g), ctr);
    }
    return;
  }
  box(x, z, .045 * s, .045 * s, y, .1 * s, [105, 74, 48]);
  if (kind === 1) { // pine: three cones
    cyl(x, z, y + .06 * s, .17 * s, .24 * s, dk, 6, 0, false); cyl(x, z, y + .2 * s, .13 * s, .2 * s, g, 6, 0, false); cyl(x, z, y + .33 * s, .085 * s, .16 * s, g, 6, 0, false);
    return;
  }
  cyl(x, z, y + .09 * s, .12 * s, .14 * s, dk, 6, .19 * s, false); // round tree: a ball of leaves
  cyl(x, z, y + .23 * s, .19 * s, .2 * s, g, 6, 0, false);
}

// ---------- the city ----------
const ZT = G.ZONE_TINT || { R: [120, 210, 110], C: [110, 160, 240], I: [230, 195, 80] };
const WALLS = [[240, 232, 214], [222, 200, 172], [205, 214, 226], [236, 214, 200]];
const ROOFS = [[196, 72, 60], [122, 84, 62], [72, 96, 150], [170, 112, 58], [80, 120, 90]];
const pick = (arr, v) => arr[Math.min(arr.length - 1, (v * arr.length) | 0)];
let hTop = new Float32Array(0); // top of whatever is on each tile (for picking)
const groundY = i => { const t = G.map[i]; return t.h * ELU() - (t.water ? .08 : 0); };

// Every lot looks a bit different. The seed is the same one the 2D view uses (gx * 131 + gy), so both views agree.
const SIGNS = [[220, 60, 60], [40, 150, 90], [60, 110, 210], [240, 160, 30], [170, 70, 190]];
const CARS = G.CAR_COLORS || [[220, 60, 60], [60, 120, 220], [240, 240, 240]];
const seedOf = i => (i % G.N) * 131 + ((i / G.N) | 0);
function roofThings(x, z, top, f, seed, kinds = 3) { // water tank, air-conditioning boxes or an aerial on a flat roof
  const r = G.hsh(seed, 5, 9) * kinds, hw = f * .5;
  if (r < 1) { const tx = x - hw * .4, tz = z - hw * .3; box(tx, tz, .1, .1, top, .08, [90, 90, 95]); cyl(tx, tz, top + .08, .08, .16, [150, 112, 80], 8); return top + .3; }
  if (r < 2) { box(x + hw * .35, z - hw * .2, .13, .1, top, 3 * PX, [205, 207, 212]); box(x - hw * .3, z + hw * .25, .1, .1, top, 2.5 * PX, [190, 192, 198]); return top + .1; }
  box(x + hw * .3, z + hw * .3, .015, .015, top, 12 * PX, [110, 110, 115]); box(x + hw * .3, z + hw * .3, .12, .01, top + 9 * PX, .01, [110, 110, 115]); return top + 12 * PX;
}
function slabs(x, z, w, y, h, fh, c) { // balcony slabs sticking out all round, one per floor
  for (let fl = 1; fl * fh < h - 2 * PX; fl++) box(x, z, w + .05, w + .05, y + fl * fh - .3 * PX, 1.2 * PX, c.map(v => v * .92));
}
function drive(i, x, z, y, seed) { // driveway to the nearest road (and maybe the family car); returns the side or -1
  const c = G.roadLinks(i), k = c[0] ? 0 : c[2] ? 2 : c[1] ? 1 : c[3] ? 3 : -1;
  if (k < 0) return -1;
  const R = [[.12, .12, .5, .32], [-.5, .12, -.12, .32], [.12, .12, .32, .5], [.12, -.5, .32, -.12]][k];
  flat(x + R[0], z + R[1], x + R[2], z + R[3], y + .004, C([170, 168, 160]));
  if (G.hsh(seed, 8, 1) < .55) { const along = k < 2, cx = x + (R[0] + R[2]) / 2, cz = z + (R[1] + R[3]) / 2, col = CARS[(G.hsh(seed, 8, 2) * CARS.length) | 0];
    box(cx, cz, along ? .2 : .12, along ? .12 : .2, y, .06, col); box(cx, cz, along ? .11 : .1, along ? .1 : .11, y + .06, .04, col.map(v => v * .8)); }
  return k;
}
function fence(x, z, y, col, skip) { // low fence along the +x and +z edges (the front in the normal view)
  if (skip !== 2) box(x, z + .47, .94, .015, y, .05, col);
  if (skip !== 0) box(x + .47, z, .015, .94, y, .05, col);
}
function zone(t, i, x, z, y) {
  const v = t.v, L = t.lvl, seed = seedOf(i), r1 = G.hsh(seed, 3, 1), r2 = G.hsh(seed, 3, 2);
  if (G.isMansion && G.isMansion(t)) {
    const top = box(x, z - .05, .74, .56, y, 17 * PX, [238, 228, 210], true);
    flat(x - .35, z + .28, x - .05, z + .44, y + .01, C([90, 190, 235]), 2);
    return gable(x, z - .05, .82, .64, top, 12 * PX, [70, 70, 110]);
  }
  if (G.isTech && G.isTech(t)) {
    const top = box(x, z, .8, .8, y, (L >= 3 ? 44 : 22) * PX, [150, 205, 230], true);
    return box(x, z, .3, .3, top, .08, [230, 240, 250]);
  }
  if (t.b === 'R') {
    if (L === 1) { // house with garden, fence, driveway and chimney
      const f = .46 + r1 * .1, h = (8 + ((r2 * 4) | 0)) * PX, k = drive(i, x, z, y, seed);
      fence(x, z, y, r2 < .5 ? [250, 250, 245] : [150, 110, 75], k);
      tree(x + .3, z - .3, y, .8, i);
      if (r2 > .6) tree(x - .32, z + .3, y, .55, i + 7);
      const top = box(x - .05, z + .05, f, f, y, h, pick(WALLS, v), true);
      box(x - .05 + f * .25, z + .05 - f * .2, .07, .07, top, 12 * PX, [150, 80, 70]);
      return gable(x - .05, z + .05, f + .08, f + .06, top, 10 * PX, pick(ROOFS, v));
    }
    if (L === 2) {
      if (r1 < .5) { const top = box(x, z, .68, .68, y, 20 * PX, pick(WALLS, v), true); return gable(x, z, .76, .74, top, 13 * PX, pick(ROOFS, v)); }
      const w = pick(WALLS, v), h = (24 + ((r2 * 4) | 0)) * PX, top = box(x, z, .7, .7, y, h, w, true);
      slabs(x, z, .7, y, h, 8 * PX, w); box(x, z, .72, .72, top - 1.5 * PX, 1.5 * PX - .006, [150, 150, 150]); // top trim (just under the roof, no flicker)
      return roofThings(x, z, top, .7, seed, 2);
    }
    if (L >= 3) { // apartment tower with balconies
      const c = pick([[200, 190, 175], [180, 150, 130], [170, 185, 200], [215, 205, 190]], v), f = .7 + r1 * .06, h = (38 + ((r2 * 18) | 0)) * PX;
      const top = box(x, z, f, f, y, h, c, true); slabs(x, z, f, y, h, 9 * PX, c); box(x, z, f + .02, f + .02, top - 2 * PX, 2 * PX - .006, [140, 140, 140]);
      return roofThings(x, z, top, f, seed);
    }
  } else if (t.b === 'C') {
    if (L === 1) { // shop with a striped awning and a sign, sometimes with its own car park
      const c = pick([[230, 220, 200], [220, 190, 160], [200, 220, 230]], v), sc = SIGNS[(r2 * SIGNS.length) | 0];
      let cx = x, cz = z, f = .78;
      if (r1 < .4) { cx = x - .12; cz = z - .05; f = .58; for (let k = 0; k <= 5; k++) { const px = x - .42 + k * .144; flat(px - .007, z + .18, px + .007, z + .42, y + .004, C([235, 235, 230])); } }
      const top = box(cx, cz, f, f, y, 13 * PX, c, true);
      box(cx, cz, f + .06, f + .06, y + 9 * PX, 3 * PX, sc);
      for (let k = 0; k < 4; k++) { const a = -f / 2 + (k * 2 + .5) * f / 8; box(cx + a, cz + f / 2 + .03, f / 8, .012, y + 9 * PX, 3 * PX + .002, [245, 245, 240]); box(cx + f / 2 + .03, cz + a, .012, f / 8, y + 9 * PX, 3 * PX + .002, [245, 245, 240]); }
      box(cx + f / 2 - .02, cz, .02, f * .6, top, 5 * PX, sc); // sign on the roof edge
      return f > .6 ? roofThings(cx, cz, top, f, seed, 2) : top + 5 * PX;
    }
    if (L === 2) { // office block
      const c = pick([[110, 150, 200], [150, 160, 175], [90, 170, 175], [175, 165, 150]], v), h = (26 + ((r2 * 12) | 0)) * PX;
      const top = box(x, z, .74, .74, y, h, c, true); box(x, z, .75, .75, y, 5 * PX, [70, 80, 95]);
      return roofThings(x, z, top, .74, seed, 2);
    }
    if (L >= 3) { // skyscraper: taller where land is worth more (downtown)
      const c = pick([[90, 130, 190], [120, 135, 160], [70, 150, 160]], v), val = G.des ? G.des[i] || 0 : .5, h = (52 + ((val * 30 + r2 * 10) | 0)) * PX;
      if (r1 < .4) {
        let top = box(x, z, .66, .66, y, h, c, true); top = box(x, z, .44, .44, top, 14 * PX, c, true);
        box(x, z, .03, .03, top, 15 * PX, [200, 200, 200]); return box(x, z, .07, .07, top + 15 * PX, .06, [255, 60, 60]);
      }
      if (r1 < .75) { const top = box(x, z, .7, .7, y, h, c, true); box(x, z, .72, .72, top - 3 * PX, 3 * PX - .006, [220, 225, 235]); return roofThings(x, z, top, .7, seed, 2); }
      const base = box(x, z, .8, .8, y, 18 * PX, [170, 175, 185], true), top = box(x, z, .52, .52, base, h - 18 * PX, c, true);
      return roofThings(x, z, top, .52, seed + 2);
    }
  } else if (t.b === 'I') {
    const bays = (cx, cz, f, n, hd) => { for (let k = 0; k < n; k++) box(cx + f / 2 + .006, cz - f / 2 + (k + .5) * f / n, .012, f / n * .6, y, hd, [70, 72, 80]); };
    if (L === 1) { const f = .74 + r1 * .08, top = box(x, z, f, f, y, 10 * PX, [160 + r2 * 30 | 0, 120, 90]); bays(x, z, f, 3, 6 * PX); return gable(x, z, f + .06, f + .06, top, 9 * PX, [110, 110, 120]); }
    if (L === 2) { const top = box(x, z, .8, .8, y, 16 * PX, [175, 160, 130]); bays(x, z, .8, 3, 8 * PX); box(x, z, .82, .82, y + 11 * PX, 2 * PX, [200, 150, 40]); box(x + .25, z - .25, .14, .14, top, 18 * PX, [150, 80, 70]);
      if (r1 < .5) box(x - .2, z + .1, .16, .16, top, 3 * PX, [160, 165, 170]); return top; }
    if (L >= 3) {
      if (r1 < .4) { const top = box(x - .08, z - .08, .66, .66, y, 20 * PX, [150, 155, 160]); bays(x - .08, z - .08, .66, 2, 9 * PX); box(x - .08, z - .08, .68, .68, y + 14 * PX, 2 * PX, [230, 180, 40]);
        cyl(x + .3, z + .3, y, .17, 12 * PX, [215, 215, 210], 10); box(x - .3, z - .3, .14, .14, top, 24 * PX, [160, 90, 70]); return top + 24 * PX; }
      const top = box(x, z, .86, .86, y, 20 * PX, [150, 155, 160]); bays(x, z, .86, 3, 9 * PX); box(x, z, .88, .88, y + 14 * PX, 2 * PX, [230, 180, 40]); box(x - .22, z - .22, .14, .14, top, 24 * PX, [160, 90, 70]); box(x + .22, z + .22, .14, .14, top, 24 * PX, [160, 90, 70]); return top + 24 * PX;
    }
  }
  // empty zone: a tinted square
  flat(x - .42, z - .42, x + .42, z + .42, y + .004, C(ZT[t.b] || [200, 200, 200], .9));
  return y;
}
// roads: asphalt, raised sidewalks with kerbs, lane lines or zebra crossings, street lamps, trees and traffic lights
const SWW = .17, SWH = .012; // sidewalk width and height
function road3d(i, t, x0, z0, x, z, y) {
  let ry = y + .006;
  if (t.water) { ry = y + .14; box(x, z, .2, .2, y - .3, .44, [120, 95, 70]); }
  flat(x0, z0, x0 + 1, z0 + 1, ry, C(G.filter('roadColor', [78, 80, 88], t, i)));
  const c = G.roadLinks(i), n = c[0] + c[1] + c[2] + c[3], a = .5 - SWW, wc = t.water ? [150, 110, 70] : [190, 188, 180];
  const slab = (u0, v0, u1, v1) => box(x + (u0 + u1) / 2, z + (v0 + v1) / 2, u1 - u0, v1 - v0, ry, t.water ? .03 : SWH, wc);
  if (!c[0]) slab(a, -.5, .5, .5); if (!c[1]) slab(-.5, -.5, -a, .5); if (!c[2]) slab(-.5, a, .5, .5); if (!c[3]) slab(-.5, -.5, .5, -a);
  if (c[0] && c[3]) slab(a, -.5, .5, -a); if (c[0] && c[2]) slab(a, a, .5, .5); if (c[1] && c[2]) slab(-.5, a, -a, .5); if (c[1] && c[3]) slab(-.5, -.5, -a, -a);
  if (n >= 3) { // zebra crossings on every arm
    const W = C([238, 238, 232]);
    for (let k = 0; k < 4; k++) if (c[k]) for (let s = 0; s < 5; s++) {
      const w0 = -a + .05 + s * (2 * a - .1) / 5, w1 = w0 + (2 * a - .1) / 10;
      if (k === 0) flat(x + .3, z + w0, x + .46, z + w1, ry + .003, W); else if (k === 1) flat(x - .46, z + w0, x - .3, z + w1, ry + .003, W);
      else if (k === 2) flat(x + w0, z + .3, x + w1, z + .46, ry + .003, W); else flat(x + w0, z - .46, x + w1, z - .3, ry + .003, W);
    }
  } else { // thin dashed middle line
    const line = C([235, 205, 90]);
    for (const [p, q] of [[.06, .2], [.3, .44]]) {
      if (c[0]) flat(x + p, z - .008, x + q, z + .008, ry + .004, line); if (c[1]) flat(x - q, z - .008, x - p, z + .008, ry + .004, line);
      if (c[2]) flat(x - .008, z + p, x + .008, z + q, ry + .004, line); if (c[3]) flat(x - .008, z - q, x + .008, z - p, ry + .004, line);
    }
  }
  if (t.water) return ry;
  const gx = i % G.N, gy = (i / G.N) | 0, top = ry + SWH, m = .5 - SWW / 2;
  if (n >= 3) { // traffic lights on two corners, taking turns
    const go = ((G.time / 4 + (gx * 3 + gy) * .37) % 1) < .5;
    for (const [s, g] of [[-1, go], [1, !go]]) {
      const px = x + s * m, pz = z + s * m;
      box(px, pz, .025, .025, top, .38, [60, 62, 70]); box(px, pz, .06, .06, top + .38, .16, [40, 42, 48]);
      box(px, pz, .065, .065, top + (g ? .4 : .48), .05, g ? [60, 255, 106] : [255, 59, 48]);
    }
  } else if (n === 2 && ((c[0] && c[1]) || (c[2] && c[3]))) {
    const along = c[0], k = (gx * 7 + gy * 3) % 4, side = (gx + gy) % 2 ? 1 : -1, s = m * side;
    const px = along ? x : x + s, pz = along ? z + s : z;
    if (k === 0 || k === 2) { // street lamp leaning over the road; its lamp glows at night (kind 4)
      const hx = along ? x : x + s * .6, hz = along ? z + s * .6 : z, H = .46;
      box(px, pz, .022, .022, top, H, [70, 72, 80]);
      box((px + hx) / 2, (pz + hz) / 2, along ? .03 : Math.abs(px - hx) + .03, along ? Math.abs(pz - hz) + .03 : .03, top + H, .02, [70, 72, 80]);
      box(hx, hz, .07, .07, top + H - .02, .025, [90, 92, 100]);
      flat(hx - .03, hz - .03, hx + .03, hz + .03, top + H + .006, C([225, 225, 215]), 4);
      pool(hx, hz, ry + .002, .3, C(G.filter('roadColor', [78, 80, 88], t, i)));
    } else if (k === 1) tree(px, pz, top, .5, i * 5);
  }
  return ry;
}
// a round pool of lamp light on the road: invisible by day, warm at night (kind 5; u = 0 in the middle, 1 at the edge)
function pool(cx, cz, y, r, col) {
  const S = 10; ensure(S * 36);
  for (let k = 0; k < S; k++) {
    const a0 = k / S * Math.PI * 2, a1 = (k + 1) / S * Math.PI * 2;
    v(cx, y, cz, 0, 1, 0, col, 0, 0, 5); v(cx + Math.cos(a0) * r, y, cz + Math.sin(a0) * r, 0, 1, 0, col, 1, 0, 5); v(cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r, 0, 1, 0, col, 1, 0, 5);
  }
}
// sand along the water on open land
function sand(i, gx, gz, x0, z0, y) {
  const N = G.N, m = G.map, t = m[i], w = .16, col = C(G.filter('sandColor', [226, 210, 160]));
  const on = j => m[j].water && m[j].h === t.h && m[j].b !== 'road';
  if (gx < N - 1 && on(i + 1)) flat(x0 + 1 - w, z0, x0 + 1, z0 + 1, y + .003, col);
  if (gx > 0 && on(i - 1)) flat(x0, z0, x0 + w, z0 + 1, y + .003, col);
  if (gz < N - 1 && on(i + N)) flat(x0, z0 + 1 - w, x0 + 1, z0 + 1, y + .003, col);
  if (gz > 0 && on(i - N)) flat(x0, z0, x0 + 1, z0 + w, y + .003, col);
}

// white foam where water meets the land (kind 7 shimmers)
function foam(i, gx, gz, x0, z0, y) {
  const N = G.N, m = G.map, w = .06, col = C([240, 248, 255]), land = j => !m[j].water;
  if (gx < N - 1 && land(i + 1)) flat(x0 + 1 - w, z0, x0 + 1, z0 + 1, y + .004, col, 7);
  if (gx > 0 && land(i - 1)) flat(x0, z0, x0 + w, z0 + 1, y + .004, col, 7);
  if (gz < N - 1 && land(i + N)) flat(x0, z0 + 1 - w, x0 + 1, z0 + 1, y + .004, col, 7);
  if (gz > 0 && land(i - N)) flat(x0, z0, x0 + 1, z0 + w, y + .004, col, 7);
}
// a parked or driving car (see car3d below) for building art
const parked = (x, z, y, alongX, col, kind = 0) => car3d(x, z, y, alongX ? 1 : 0, alongX ? 0 : 1, col, kind, false, true);
// buildings (x, z = middle of the footprint, s = size in tiles)
function ferrisCabins(x, z, y) { // drawn every frame so the wheel turns
  const R = .78, hub = y + R + .25, rot = G.time * .25, cols = [[240, 70, 70], [250, 160, 40], [250, 220, 60], [80, 200, 90], [70, 150, 240], [160, 90, 220]];
  for (let k = 0; k < 14; k++) { const a = rot + k / 14 * Math.PI * 2; box(x + Math.cos(a) * R, z, .12, .3, hub + Math.sin(a) * R - .06, .12, cols[k % 6]); }
}
const ART = {
  park(t, x, z, y, s, i) { // mown stripes, a sandy path round a lawn or a pond, flowers, trees, bushes, a bench and a lamp
    for (const [a, b] of [[-.3, -.16], [.1, .24]]) flat(x - .46, z + a, x + .46, z + b, y + .003, C([116, 196, 96]));
    cyl(x, z, y, .4, .006, [206, 194, 152], 14);
    const pond = G.hsh(seedOf(i), 6, 6) < .4;
    cyl(x, z, y, .25, .01, pond ? [70, 150, 205] : [116, 196, 96], 14);
    if (pond) cyl(x, z, y, .25, .011, [70, 150, 205], 14);
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2 + i, fx = x + Math.cos(a) * .44, fz = z + Math.sin(a) * .44; flat(fx - .02, fz - .02, fx + .02, fz + .02, y + .012, C([[236, 72, 96], [250, 212, 64], [246, 246, 250], [176, 112, 232]][(G.hsh(seedOf(i), k, 44) * 4) | 0])); }
    tree(x - .3, z + .25, y, .9, i, undefined, 0); tree(x + .3, z - .2, y, .8, i + 1); tree(x + .25, z + .3, y, .75, i + 2, undefined, 0);
    tree(x - .35, z - .3, y, .7, i + 3, undefined, 3); tree(x + .05, z + .42, y, .6, i + 4, undefined, 3);
    box(x - .05, z - .3, .2, .05, y + .04, .02, [140, 98, 62]); box(x - .05, z - .32, .2, .015, y + .06, .05, [140, 98, 62]); // bench
    box(x + .12, z - .12, .02, .02, y, .42, [90, 90, 90]); kbox(x + .12, z - .12, .06, .06, y + .42, .03, [230, 225, 200], 4);
    return y + .4; },
  power(t, x, z, y) { // two cooling towers (steam comes out, see dynamicParts), a turbine hall and a striped chimney
    flat(x - .46, z - .46, x + .46, z + .46, y + .003, C([170, 166, 156]));
    for (const [tx, tz, h] of [[-.32, -.08, 28], [.02, -.34, 25]]) {
      const H = h * PX; cyl(x + tx, z + tz, y, .25, H * .6, [216, 214, 208], 12, .16, false); cyl(x + tx, z + tz, y + H * .6, .16, H * .4, [222, 220, 214], 12, .19, false);
      cyl(x + tx, z + tz, y + H - .01, .18, .005, [80, 80, 84], 12);
    }
    const hall = box(x + .2, z + .22, .38, .38, y, 13 * PX, [150, 154, 164], true); box(x + .2, z + .22, .39, .39, y + 9 * PX, 2 * PX, [240, 200, 40]);
    for (let k = 0; k < 4; k++) cyl(x + .38, z - .1, y + k * 9.5 * PX, .05, 9.5 * PX, k % 2 ? [236, 236, 236] : [200, 50, 45], 6, .05, k === 3);
    return Math.max(hall, y + 38 * PX); },
  water(t, x, z, y) { for (const [a, b] of [[-.22, -.22], [.22, -.22], [-.22, .22], [.22, .22]]) box(x + a, z + b, .04, .04, y, 24 * PX, [120, 120, 130]);
    return cyl(x, z, y + 24 * PX, .32, 15 * PX, [100, 165, 225], 12); },
  police(t, x, z, y) { // blue and white station, a car park with a police car
    flat(x + .1, z - .46, x + .47, z + .46, y + .003, C([150, 150, 154]));
    for (let k = 0; k <= 2; k++) flat(x + .12, z - .44 + k * .27 - .007, x + .45, z - .44 + k * .27 + .007, y + .005, C([235, 235, 230]));
    const top = box(x - .125, z, .6, .6, y, 16 * PX, [70, 105, 200], true); box(x - .125, z, .62, .62, y + 10 * PX, 2 * PX, [240, 240, 250]);
    parked(x + .3, z + .28, y, false, [245, 245, 248]);
    const on = (G.time * 2 % 1) < .5; kbox(x + .3, z + .28, .06, .03, y + .125, .015, on ? [255, 48, 48] : [48, 96, 255], 0);
    return box(x - .125, z, .2, .08, top, .05, on ? [255, 48, 48] : [48, 96, 255]); },
  fire(t, x, z, y) { // red fire station with two garage doors, a hose tower and a fire engine out front
    flat(x - .4, z + .12, x + .4, z + .48, y + .003, C([176, 174, 168]));
    const top = box(x - .1, z - .12, .6, .6, y, 16 * PX, [205, 60, 50], true);
    for (const a of [-.24, .04]) { box(x + a, z + .18 + .004, .2, .01, y, 10 * PX, [70, 36, 34]); for (let k = 1; k < 4; k++) box(x + a, z + .186, .2, .006, y + k * 2.5 * PX, .006, [150, 90, 80]); }
    box(x - .36, z - .34, .2, .2, y, 30 * PX, [190, 55, 45]);
    parked(x - .1, z + .34, y, true, [214, 36, 34], 3);
    return Math.max(top, y + 30 * PX); },
  school(t, x, z, y) { // brick school with a playground: a ball court, a hoop and a little fence, and a flag
    flat(x - .46, z + .1, x + .46, z + .47, y + .003, C([150, 152, 160]));
    flat(x - .4, z + .22, x + .16, z + .44, y + .005, C([206, 96, 70]));
    for (const [a, b, c, d] of [[-.4, .22, .16, .235], [-.4, .425, .16, .44], [-.4, .22, -.385, .44], [.145, .22, .16, .44], [-.127, .22, -.113, .44]]) flat(x + a, z + b, x + c, z + d, y + .007, C([245, 245, 240]));
    box(x, z + .47, .94, .012, y, .05, [120, 124, 132]); box(x + .47, z, .012, .94, y, .05, [120, 124, 132]);
    box(x - .38, z + .33, .015, .015, y, 10 * PX, [120, 124, 132]); box(x - .36, z + .33, .03, .04, y + 9 * PX, .01, [240, 120, 40]);
    const top = box(x - .12, z - .14, .6, .6, y, 17 * PX, [200, 120, 84], true);
    box(x + .42, z + .38, .02, .02, y, 30 * PX, [90, 90, 90]); box(x + .48, z + .38, .1, .02, y + 24 * PX, 5 * PX, [232, 74, 74]);
    return gable(x - .12, z - .14, .68, .68, top, 11 * PX, [150, 70, 55]); },
  hospital(t, x, z, y, s) { // white hospital: a back wing, a tall front block with a red cross, a helipad on the roof and an ambulance
    box(x - .2, z - .15, s * .52, s * .42, y, 22 * PX, [236, 240, 246], true);
    const top = box(x + .12, z + .06, s * .41, s * .41, y, 40 * PX, [248, 250, 252], true); box(x + .12, z + .06, s * .42, s * .42, y + 2 * PX, 4 * PX, [70, 150, 210]);
    const fz = z + .06 + s * .205 + .004, fx = x + .12 + s * .205 + .004;
    box(x + .12, fz, .3, .012, y + 22 * PX, .1, [225, 40, 45]); box(x + .12, fz, .1, .012, y + 22 * PX - .1, .3, [225, 40, 45]);
    box(fx, z + .06, .012, .3, y + 22 * PX, .1, [225, 40, 45]); box(fx, z + .06, .012, .1, y + 22 * PX - .1, .3, [225, 40, 45]);
    cyl(x + .12, z + .06, top, .32, .006, [245, 245, 245], 14); cyl(x + .12, z + .06, top, .28, .01, [80, 150, 105], 14);
    for (const [a, b, c, d] of [[-.1, -.1, -.06, .1], [.06, -.1, .1, .1], [-.06, -.02, .06, .02]]) flat(x + .12 + a, z + .06 + b, x + .12 + c, z + .06 + d, top + .012, C([255, 255, 255]));
    parked(x + .75, z + .75, y, true, [246, 246, 246], 1);
    return top; },
  busstop(t, x, z, y) { box(x - .2, z, .03, .03, y, 12 * PX, [80, 80, 90]); box(x + .2, z, .03, .03, y, 12 * PX, [80, 80, 90]); box(x, z, .5, .22, y + 12 * PX, .03, [60, 130, 220]); return y + .4; },
  subway(t, x, z, y) { const top = box(x, z, .55, .55, y, 12 * PX, [70, 160, 90]); box(x, z, .2, .2, top, .05, [255, 255, 255]); return top; },
  trainstation(t, x, z, y, s) { const top = box(x, z, s * .75, s * .5, y, 22 * PX, [200, 160, 120], true); box(x, z + s * .32, s * .9, .25, y + 14 * PX, .03, [120, 70, 60]); return gable(x, z, s * .8, s * .55, top, 12 * PX, [120, 70, 60]); },
  university(t, x, z, y, s) { const top = box(x, z, s * .8, s * .6, y, 26 * PX, [200, 170, 140], true); gable(x, z, s * .86, s * .66, top, 14 * PX, [90, 60, 60]);
    const tt = box(x, z + s * .3, .3, .3, y, 56 * PX, [190, 160, 130], true); return gable(x, z + s * .3, .34, .34, tt, 12 * PX, [90, 60, 60]); },
  rubble(t, x, z, y, s, i) { for (let k = 0; k < 6; k++) box(x + (G.hsh(i, k, 1) - .5) * .7, z + (G.hsh(i, k, 2) - .5) * .7, .12, .12, y, .06 + G.hsh(i, k, 3) * .08, [120 + k * 6, 110 + k * 4, 95]); return y + .15; },
  // landmarks
  statue(t, x, z, y) { const p = box(x, z, 1.1, 1.1, y, .3, [170, 170, 175]); const g = [235, 190, 60];
    const b = box(x, z, .36, .26, p, .9, g); box(x + .25, z, .09, .09, b - .2, .5, g); return cyl(x, z, b, .14, .22, g, 8); },
  ferris(t, x, z, y) { const R = .78, hub = y + R + .25;
    for (const dz of [-.18, .18]) { box(x - .35, z + dz, .06, .06, y, hub - y, [200, 200, 210]); box(x + .35, z + dz, .06, .06, y, hub - y, [200, 200, 210]); }
    for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; box(x + Math.cos(a) * R, z, .05, .04, hub + Math.sin(a) * R, .05, [230, 230, 240]); }
    return hub + R; },
  museum(t, x, z, y) { const top = box(x, z, 2.3, 1.7, y, .6, [235, 225, 200], true);
    for (let k = 0; k < 6; k++) cyl(x - .9 + k * .36, z + 1.0, y, .06, .55, [245, 240, 230], 6);
    box(x, z + 1.0, 2.1, .2, y + .55, .08, [235, 225, 200]);
    let yy = top; for (let k = 0; k < 4; k++) { const r = .6 * Math.cos(k / 4 * Math.PI / 2), r2 = .6 * Math.cos((k + 1) / 4 * Math.PI / 2); cyl(x, z, yy, r, .15, [90, 160, 120], 12, r2, k === 3); yy += .15; } return yy; },
  stadium(t, x, z, y) { cyl(x, z, y, 1.35, .5, [170, 170, 178], 18, 1.4, false); cyl(x, z, y, 1.05, .25, [200, 70, 70], 18, 1.3, false); flat(x - .75, z - .5, x + .75, z + .5, y + .02, C([80, 170, 80]));
    for (const [a, b] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) { box(x + a, z + b, .06, .06, y, 1.1, [190, 190, 200]); box(x + a, z + b, .25, .1, y + 1.1, .12, G.light.night ? [255, 250, 210] : [230, 230, 240]); } return y + 1.2; },
  airport(t, x, z, y) { flat(x - 1.4, z + .3, x + 1.4, z + .95, y + .01, C([70, 72, 80])); for (let k = 0; k < 7; k++) flat(x - 1.2 + k * .38, z + .6, x - 1.05 + k * .38, z + .65, y + .015, C([240, 240, 240]));
    box(x - .3, z - .55, 1.4, .6, y, .35, [200, 215, 230], true); cyl(x + .9, z - .7, y, .09, 1.0, [220, 220, 225], 8); return cyl(x + .9, z - .7, y + 1.0, .2, .16, [120, 190, 230], 8); },
  spacetower(t, x, z, y) { box(x, z, .9, .9, y, .15, [175, 180, 195]); cyl(x, z, y + .15, .2, 3.6, [240, 240, 248], 10, .14); cyl(x, z, y + 3.1, .55, .16, [120, 180, 230], 14); return cyl(x, z, y + 3.75, .04, 1.0, [230, 230, 240], 6, .01); },
};
function railLinks(i) { const N = G.N, x = i % N, y = (i / N) | 0, m = G.map, ok = j => m[j].b === 'rail' || m[G.anchorOf(j)].b === 'trainstation';
  return [x < N - 1 && ok(i + 1), x > 0 && ok(i - 1), y < N - 1 && ok(i + N), y > 0 && ok(i - N)]; }
function rail(i, x, z, y) {
  const c = railLinks(i), alongX = c[0] || c[1] || !(c[2] || c[3]), alongZ = c[2] || c[3];
  const steel = C([110, 110, 120]), wood = C([110, 80, 60]);
  if (alongX) { for (let k = 0; k < 4; k++) flat(x - .45 + k * .25, z - .22, x - .38 + k * .25, z + .22, y + .01, wood); flat(x - .5, z - .14, x + .5, z - .1, y + .02, steel); flat(x - .5, z + .1, x + .5, z + .14, y + .02, steel); }
  if (alongZ) { for (let k = 0; k < 4; k++) flat(x - .22, z - .45 + k * .25, x + .22, z - .38 + k * .25, y + .01, wood); flat(x - .14, z - .5, x - .1, z + .5, y + .02, steel); flat(x + .1, z - .5, x + .14, z + .5, y + .02, steel); }
}
function generic(t, x, z, y, s, def, i) {
  const c = [120 + G.hsh(i, 3, 1) * 110 | 0, 120 + G.hsh(i, 3, 2) * 110 | 0, 120 + G.hsh(i, 3, 3) * 110 | 0];
  return box(x, z, s * .8, s * .8, y, .4 + s * .15, c, true);
}
const parseRGBA = s => { const m = /rgba?\(([^)]+)\)/.exec(s || ''); if (!m) return null; const p = m[1].split(',').map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };

// ---------- construction: new buildings rise out of the ground behind scaffolding ----------
const RISE = 2.6; // seconds
const rising = new Map(); let risingTiles = [];
const startRise = i => {
  if (!G.map[i]) return;
  rising.set(i, G.time);
  if (rising.size > 400) rising.delete(rising.keys().next().value);
  sigT = 0; // rebuild soon so the finished building is taken out of the city mesh
};
G.on('placed', (i, type) => { if (type !== 'road' && type !== 'rail') startRise(i); });
G.on('levelChanged', (i, old, lvl) => { if (lvl > old) startRise(i); });
for (const ev of ['newCity', 'load']) G.on(ev, () => { rising.clear(); risingTiles = []; });
function drawBuilding(t, i, gx, gz, x, z, y) {
  if (G.isZone(t.b)) return zone(t, i, x, z, y);
  const def = G.buildings[t.b], s = (def && def.size) || 1, cx = gx + s / 2, cz = gz + s / 2, art = ART[t.b];
  return art ? art(t, cx, cz, y, s, i) : generic(t, cx, cz, y, s, def, i);
}
function risingParts() {
  for (const r of risingTiles) {
    const [i, gx, gz, x, z, y] = r, t = G.map[i], t0 = rising.get(i);
    if (t0 === undefined || !t.b || t.b === 'part' || t.b === 'road' || t.b === 'rail') continue;
    let p = (G.time - t0) / RISE;
    if (p >= 1) { p = 1; rising.delete(i); dirtyTile(i); } // done: its chunk draws it for good
    const e = 1 - Math.pow(1 - G.clamp(p * 1.1, 0, 1), 2), start = B.n;
    const top = drawBuilding(t, i, gx, gz, x, z, y), buf = B.buf;
    for (let k = start; k < B.n; k += 12) buf[k + 1] = y + (buf[k + 1] - y) * Math.max(.02, e);
    if (p >= 1) continue;
    // scaffolding poles at the corners, a plank ring at the current height, and a little crane
    const def = G.buildings[t.b], s = G.isZone(t.b) ? 1 : (def && def.size) || 1, cx = gx + s / 2, cz = gz + s / 2;
    const H = Math.max(.25, (top - y) * 1.05 + .05), hw = s * .42, pole = [235, 160, 50], now = y + (top - y) * e;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(cx + a * hw, cz + b * hw, .03, .03, y, H, pole);
    box(cx, cz - hw, hw * 2, .05, now, .02, [150, 110, 70]); box(cx, cz + hw, hw * 2, .05, now, .02, [150, 110, 70]);
    box(cx - hw, cz, .05, hw * 2, now, .02, [150, 110, 70]); box(cx + hw, cz, .05, hw * 2, now, .02, [150, 110, 70]);
    const mx = cx + hw + .08, mz = cz - hw - .08, mh = H + .25;
    box(mx, mz, .05, .05, y, mh, [250, 200, 40]);
    box(mx - s * .35, mz, s * .9, .04, y + mh, .04, [250, 200, 40]);
    const hook = cx - s * .2 + Math.sin(G.time * 2) * s * .15;
    box(hook, mz, .01, .01, now + .05, y + mh - now - .05, [60, 60, 60]);
    box(hook, mz, .06, .06, now + .02, .04, [120, 120, 130]);
  }
}
// everything on one tile: ground, cliffs, trees, roads and buildings. L collects ferris wheels (wl), rising buildings (rl),
// power stations for steam (tw) and building shadows (SH); tree shadows go into treeShadows when it is a list.
function tileMesh(gx, gz, o, cliff, L) {
  const N = G.N, map = G.map;
  const i = gz * N + gx, t = map[i], y = groundY(i), x0 = gx, z0 = gz, x = gx + .5, z = gz + .5;
  hTop[i] = Math.max(hTop[i], y);
  // ground colour
  let g;
  if (t.water) g = G.filter('waterColor', [50, 128, 200], t, i);
  else {
    const a = map[G.anchorOf(i)], def = G.buildings[a.b];
    g = G.filter('groundColor', [98 + t.v * 12, 166 + t.v * 10, 76], t, i);
    if (G.isZone(t.b) && t.lvl && t.b !== 'R') g = [168, 168, 160];
    if (def && def.ground) g = def.ground;
    g = g.map(c => c * (.95 + t.v * .07));
  }
  if (o) { const oc = parseRGBA(o.color(i)); if (oc) g = g.map((c, k) => c * (1 - oc[3]) + oc[k] * oc[3]); }
  if (!G.owned[i]) g = g.map(c => c * .55);
  flat(x0, z0, x0 + 1, z0 + 1, y, C(g), t.water ? 2 : !t.b || t.b === 'R' || t.b === 'park' ? 3 : 0); // 3 = grass texture
  if (!t.water && !t.b && !o && G.owned[i]) sand(i, gx, gz, x0, z0, y);
  if (t.water && t.b !== 'road') foam(i, gx, gz, x0, z0, y);
  // cliffs down to lower neighbours, and the sides of the map
  const nb = [[1, 0, x0 + 1, z0, x0 + 1, z0 + 1], [-1, 0, x0, z0 + 1, x0, z0], [0, 1, x0 + 1, z0 + 1, x0, z0 + 1], [0, -1, x0, z0, x0 + 1, z0]];
  for (const [dx, dz, ax, az, bx, bz] of nb) {
    const nx = gx + dx, nz = gz + dz, edge = nx < 0 || nz < 0 || nx >= N || nz >= N;
    const ny = edge ? -.7 : groundY(nz * N + nx);
    if (ny < y - .001) wall(ax, az, bx, bz, ny, y, dx, dz, C(edge ? [130, 94, 60] : cliff, edge ? .8 : 1));
  }
  if (!t.b && t.tree) {
    const wet = (gx < N - 1 && map[i + 1].water) || (gx > 0 && map[i - 1].water) || (gz < N - 1 && map[i + N].water) || (gz > 0 && map[i - N].water), s2 = gx * 131 + gz;
    const kind = k => wet && G.hsh(s2, k, 61) < .6 ? 2 : t.h >= 2 && G.hsh(s2, k, 62) < .65 ? 1 : undefined;
    tree(x - .22, z + .12, y, .9, i * 3, undefined, kind(0)); tree(x + .18, z - .14, y, .8, i * 3 + 1, undefined, kind(1)); tree(x + .16, z + .24, y, 1, i * 3 + 2, undefined, kind(2)); hTop[i] = y + .4; return;
  }
  if (!t.b || t.b === 'part') return;
  if (t.b === 'ferris') L.wl.push(i);
  if (t.b === 'power') L.tw.push(i);
  if (t.b === 'road') { hTop[i] = road3d(i, t, x0, z0, x, z, y); return; }
  if (t.b === 'rail') { rail(i, x, z, y); return; }
  if (rising.has(i)) { L.rl.push([i, gx, gz, x, z, y]); return; } // drawn growing, every frame
  let top = y;
  if (G.isZone(t.b)) { top = zone(t, i, x, z, y); if (t.lvl && top > y + .05) { const f = t.b === 'R' && t.lvl === 1 ? .27 : .37; L.SH.push(x, z, f, f, y, top - y); } }
  else {
    const def = G.buildings[t.b], s = (def && def.size) || 1;
    top = drawBuilding(t, i, gx, gz, x, z, y);
    if (top > y + .05 && t.b !== 'park') L.SH.push(gx + s / 2, gz + s / 2, s * .38, s * .38, y, Math.min(top - y, 2.5));
    for (let dz = 0; dz < s; dz++) for (let dx = 0; dx < s; dx++) if (G.inb(gx + dx, gz + dz)) hTop[(gz + dz) * N + gx + dx] = Math.max(hTop[(gz + dz) * N + gx + dx], top);
  }
  hTop[i] = Math.max(hTop[i], top);
}
const overlayNow = () => G.overlay && G.overlays.find(o => o.id === G.overlay);
const cliffColor = () => G.filter('cliffColor', [140, 104, 70], {});
// the whole city in one go (tests use this; the 3D view itself builds it in chunks, see 'chunks' below)
V.buildMesh = () => {
  B = mk(); wheels = []; towers = []; risingTiles = []; treeShadows = []; const SH = []; // SH: [x, z, half width, half depth, y, height] of each building, for shadows
  const N = G.N; hTop = new Float32Array(N * N);
  const o = overlayNow(), cliff = cliffColor(), L = { wl: wheels, rl: risingTiles, tw: towers, SH };
  for (let gz = 0; gz < N; gz++) for (let gx = 0; gx < N; gx++) tileMesh(gx, gz, o, cliff, L);
  G.emit('mesh3d', V.parts, 'static'); // features add their own shapes (e.g. features/skytrain.js)
  const city = B;
  shadowBuf = shadowMesh(SH, treeShadows); treeShadows = null;
  B = city;
  return B.n / 12;
};
// Shadows: each building or tree adds its footprint, the same footprint moved away from the sun (the vertex shader
// moves it, so the sun can go round without rebuilding anything) and the four edges swept between them. Drawn with the
// stencil buffer so every spot is only darkened once, however many shapes cover it.
let shadowBuf = null;
function shadowMesh(SH, TS, into) {
  B = into ? reuse(into) : mk();
  const col = [0, 0, 0];
  const add = (cx, cz, hw, hd, y, h) => {
    const yy = y + .021, P = [[cx - hw, cz - hd], [cx + hw, cz - hd], [cx + hw, cz + hd], [cx - hw, cz + hd]];
    const V = (q, m) => v(q[0], yy, q[1], 0, 1, 0, col, h, m, 9);
    ensure(36 * 12);
    for (const m of [0, 1]) { V(P[0], m); V(P[1], m); V(P[2], m); V(P[0], m); V(P[2], m); V(P[3], m); }
    for (let k = 0; k < 4; k++) { const a = P[k], b = P[(k + 1) % 4]; V(a, 0); V(b, 0); V(b, 1); V(a, 0); V(b, 1); V(a, 1); }
  };
  for (let k = 0; k < SH.length; k += 6) add(SH[k], SH[k + 1], SH[k + 2], SH[k + 3], SH[k + 4], SH[k + 5]);
  for (let k = 0; k < TS.length; k += 5) add(TS[k], TS[k + 1], TS[k + 2], TS[k + 2], TS[k + 3], TS[k + 4]);
  return B;
}

// ---------- WebGL ----------
let gl = null, glc = null, prog = null, loc = {}, vboS = null, vboD = null, vboP = null, vboSh = null, staticCount = 0, shadowCount = 0, hasStencil = false;
// kinds (uv.z): 0 plain, 1 windows, 2 water, 3 grass, 4 lamp (glows at night), 5 lamp light on the road, 6 red tail
// light (glows at night), 7 shore foam, 8 cloud / steam, 9 shadow (moved away from the sun by uv.x (height) * uv.y)
const VS = `attribute vec3 p;attribute vec3 nm;attribute vec3 c;attribute vec3 uv;uniform mat4 M;uniform vec2 shv;
varying vec3 vN;varying vec3 vC;varying vec3 vUV;varying vec3 vP;
void main(){vN=nm;vC=c;vUV=uv;vec3 q=p;if(uv.z>8.5)q.xz+=shv*uv.x*uv.y;vP=q;gl_Position=M*vec4(q,1.);}`;
const FS = `precision highp float;varying vec3 vN;varying vec3 vC;varying vec3 vUV;varying vec3 vP;
uniform vec3 sun;uniform vec3 tint;uniform vec3 sky;uniform vec3 eye;uniform float L;uniform float night;uniform float time;uniform float alpha;uniform float fog0;uniform float fog1;uniform float lit;uniform float shA;
float hs(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}
void main(){float fo=clamp((length(vP-eye)-fog0)/(fog1-fog0),0.,1.)*.8;
 if(vUV.z>8.5){gl_FragColor=vec4(.04,.06,.13,shA*(1.-fo));return;}
 vec3 n=normalize(vN);float d=max(dot(n,sun),0.);vec3 col=vC*(.56+.45*d+.05*n.y);vec3 add=vec3(0.);
 if(vUV.z>1.5&&vUV.z<2.5){col*=.9+.08*sin(time*1.4+vP.x*.7+vP.z*.45);
  vec3 wn=normalize(vec3(.09*cos(time*1.3+vP.x*3.1+vP.z*1.7),1.,.09*sin(time*1.1+vP.z*2.9-vP.x*1.3)));vec3 vd=normalize(eye-vP);
  col=mix(col,sky,.3*pow(1.-max(vd.y,0.),3.));add=vec3(1.,.97,.9)*pow(max(dot(wn,normalize(vd+sun)),0.),70.)*(1.-night)*.7;}
 if(vUV.z>2.5&&vUV.z<3.5){col*=.94+.1*hs(floor(vP.xz*7.))-.04*hs(floor(vP.xz*2.3));}
 if(vUV.z>6.5&&vUV.z<7.5){col=vec3(.96,.98,1.)*(.8+.2*sin(time*1.5+vP.x*5.+vP.z*3.));}
 if(vUV.z>7.5&&vUV.z<8.5){col=vC*(.86+.14*n.y);}
 col*=L*tint;col+=add*L;
 if(vUV.z>3.5&&vUV.z<4.5&&night>.5)col=vec3(1.,.93,.7);
 if(vUV.z>5.5&&vUV.z<6.5&&night>.5)col=vec3(1.,.18,.12);
 if(vUV.z>4.5&&vUV.z<5.5&&night>.5)col+=vec3(.42,.34,.18)*(1.-vUV.x)*(1.-vUV.x);
 if(vUV.z>.5&&vUV.z<1.5){vec2 g=vec2(vUV.x/.2,vUV.y/.28);vec2 f=fract(g);
  if(f.x>.22&&f.x<.78&&f.y>.3&&f.y<.8&&vUV.y>.05){float r=hs(floor(g)+floor(vP.xz*2.)+n.xz*7.);
   if(night>.5&&r<lit) col=r<lit*.2?vec3(.8,.88,1.):vec3(1.,.85,.47); else col=mix(col,vec3(.32,.45,.6)*L,.6);}}
 col=mix(col,sky,fo);
 gl_FragColor=vec4(col,alpha);}`;
function initGL() {
  if (gl) return true;
  try {
    glc = document.createElement('canvas');
    gl = glc.getContext('webgl', { antialias: true, alpha: false, stencil: true, preserveDrawingBuffer: false }) || glc.getContext('experimental-webgl');
    if (!gl) return false;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    for (const a of ['p', 'nm', 'c', 'uv']) loc[a] = gl.getAttribLocation(prog, a);
    for (const u of ['M', 'sun', 'tint', 'sky', 'eye', 'L', 'night', 'time', 'alpha', 'fog0', 'fog1', 'lit', 'shA', 'shv']) loc[u] = gl.getUniformLocation(prog, u);
    vboS = gl.createBuffer(); vboD = gl.createBuffer(); vboP = gl.createBuffer(); vboSh = gl.createBuffer();
    const at = gl.getContextAttributes && gl.getContextAttributes(); hasStencil = !!(at && at.stencil);
    return true;
  } catch (e) { console.warn('3D failed', e); gl = null; return false; }
}
function bindVBO(b) {
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  const S = 48; let off = 0;
  for (const a of ['p', 'nm', 'c', 'uv']) { if (loc[a] >= 0) { gl.enableVertexAttribArray(loc[a]); gl.vertexAttribPointer(loc[a], 3, gl.FLOAT, false, S, off); } off += 12; }
}

// ---------- camera maths ----------
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; }
const FOV = .8;
let M = null, eye = [0, 0, 0], basis = null;
function targetY() { const N = G.N, gx = G.clamp(Math.floor(cam.tx), 0, N - 1), gz = G.clamp(Math.floor(cam.tz), 0, N - 1); return G.map[gz * N + gx] ? Math.max(0, groundY(gz * N + gx)) : 0; }
function setupCamera(W, H) {
  let f;
  if (walk.on) { // through a person's eyes
    eye = [walk.x, walk.y, walk.z];
    const cp = Math.cos(walk.pitch);
    f = norm([-Math.sin(walk.yaw) * cp, Math.sin(walk.pitch), -Math.cos(walk.yaw) * cp]);
  } else {
    const ty = targetY(), cp = Math.cos(cam.pitch);
    eye = [cam.tx + cam.dist * cp * Math.sin(cam.yaw), ty + cam.dist * Math.sin(cam.pitch), cam.tz + cam.dist * cp * Math.cos(cam.yaw)];
    f = norm([cam.tx - eye[0], ty - eye[1], cam.tz - eye[2]]);
  }
  let r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  if (walk.on && walk.roll) { // falling over (features/walkmore.js): tip the picture sideways
    const c = Math.cos(walk.roll), s = Math.sin(walk.roll), r0 = r;
    r = [r0[0] * c + u[0] * s, r0[1] * c + u[1] * s, r0[2] * c + u[2] * s]; u = [u[0] * c - r0[0] * s, u[1] * c - r0[1] * s, u[2] * c - r0[2] * s];
  }
  basis = { f, r, u, aspect: W / H };
  const view = new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]);
  const near = walk.on ? .01 : .1, far = walk.on ? G.N * 1.6 : cam.dist * 4 + G.N * 2, t = 1 / Math.tan(FOV / 2), nf = 1 / (near - far);
  const proj = new Float32Array([t / basis.aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  M = mul(proj, view);
}
// world point -> screen (CSS pixels), or null when behind the camera
function toScreen(x, y, z) {
  if (!M) return null;
  const cx = M[0] * x + M[4] * y + M[8] * z + M[12], cy = M[1] * x + M[5] * y + M[9] * z + M[13], w = M[3] * x + M[7] * y + M[11] * z + M[15];
  if (w <= .01) return null;
  return { x: (cx / w * .5 + .5) * G.W, y: (1 - (cy / w * .5 + .5)) * G.H };
}
// screen point -> tile under it (walks along the view ray until it goes below the ground or a building top)
function pick3d(sx, sy) {
  if (!basis || hTop.length !== G.N * G.N) return -1;
  const th = Math.tan(FOV / 2), nx = (sx / G.W) * 2 - 1, ny = 1 - (sy / G.H) * 2, { f, r, u, aspect } = basis;
  const d = norm([f[0] + r[0] * nx * th * aspect + u[0] * ny * th, f[1] + r[1] * nx * th * aspect + u[1] * ny * th, f[2] + r[2] * nx * th * aspect + u[2] * ny * th]);
  const N = G.N, maxT = cam.dist * 4 + N * 2;
  let prev = -1;
  for (let s = 0; s < maxT; s += .05) {
    const x = eye[0] + d[0] * s, y = eye[1] + d[1] * s, z = eye[2] + d[2] * s;
    if (y < -1) break;
    const gx = Math.floor(x), gz = Math.floor(z);
    if (gx < 0 || gz < 0 || gx >= N || gz >= N) { if (prev >= 0) break; continue; }
    const i = gz * N + gx; prev = i;
    if (y <= hTop[i]) return i;
  }
  return -1;
}
V.pick = pick3d;
V.lastBuffer = () => B.buf.subarray(0, B.n);
// shape makers for other features (features/shops.js adds 3D looks to V.ART, features/interiors.js builds rooms)
V.ART = ART;
V.mesh = { box, flat, wall, cyl, gable, tri, quad, C, PX, EYE, begin: () => { B = mk(); }, count: () => B.n / 12 };
// shape makers for features: G.on('mesh3d', (P, kind) => ...) with kind 'static' (city mesh) or 'dynamic' (every frame)
V.parts = { box, flat, cyl, wall, quad, C, groundY, PX };
V.invalidate = () => { extraDirty = true; }; // rebuild the shapes features add (G.on("mesh3d", ..., "static")); map changes are found by themselves

// ---------- drawing ----------
let sigT = 0;
let wheels = [], towers = [];
function upload(vbo, data, count, usage) { gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 12), usage); }
function dynamicParts(dt) {
  // cars: run every sprite's draw with G.drawCar swapped for a recorder (other 2D sprites draw off-screen)
  const list = []; G.emit('sprites', list);
  const cars = [], vans = [], od = G.drawCar, ov = G.drawVehicle, ctx = G.ctx;
  G.drawCar = (a, b, p, color, lane, kind) => { cars.push([a, b, p, color, kind || 0]); };
  G.drawVehicle = (...a) => { vans.push(a); };
  ctx.save(); ctx.setTransform(1, 0, 0, 1, -1e5, -1e5);
  for (const s of list) { try { s.draw(); } catch (e) { } }
  ctx.restore(); G.drawCar = od; G.drawVehicle = ov;
  B = reuse(dynB);
  const N = G.N, near = (x, z) => walk.on && Math.abs(x - walk.x) < 3 && Math.abs(z - walk.z) < 3, solid = [];
  // buses and train wagons sit right on their road / track
  for (const [gx, gy, h, dx, dy, L, Wd, H, rgb, glass] of vans) {
    const i = Math.round(gy) * N + Math.round(gx); if (!G.map[i]) continue;
    const t = G.map[i], y = (t.water ? groundY(i) + (t.b === 'road' ? .14 : 0) : groundY(i)) + .02;
    const x = gx + .5, z = gy + .5, w = Math.abs(dx) > 0 ? L * 2 : Wd * 2, d = Math.abs(dx) > 0 ? Wd * 2 : L * 2, hh = H * PX;
    box(x, z, w * .92, d * .92, y, .03, [36, 38, 44]); // wheels and underneath
    box(x, z, w, d, y + .025, hh - .025, rgb, !!glass); // windows all round (lit at night)
    flat(x - w * .4, z - d * .4, x + w * .4, z + d * .4, y + hh + .002, C(rgb, 1.15)); // roof
    if (glass) { const ax = Math.abs(dx) > 0, sx = Math.sign(dx + dy) || 1; // a dark door on each side, near the front
      if (ax) { box(x + sx * w * .3, z, .06, d + .006, y + .03, hh * .8, [50, 52, 60]); } else { box(x, z + sx * d * .3, w + .006, .06, y + .03, hh * .8, [50, 52, 60]); } }
    if (near(x, z)) solid.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]);
  }
  const far2 = (cam.dist * 1.4) ** 2;
  for (const [a, b, p, col, kind] of cars) {
    if (!G.map[a] || !G.map[b]) continue;
    const ax = a % N, az = (a / N) | 0, bx = b % N, bz = (b / N) | 0, dx = bx - ax, dz = bz - az;
    const x = ax + .5 + dx * p - dz * .2, z = az + .5 + dz * p + dx * .2;
    const ya = G.map[a].water ? groundY(a) + .14 : groundY(a), yb = G.map[b].water ? groundY(b) + .14 : groundY(b);
    const y = ya + (yb - ya) * p + .01, along = Math.abs(dx) > 0;
    car3d(x, z, y, dx, dz, col, kind, true, walk.on || (x - cam.tx) ** 2 + (z - cam.tz) ** 2 < far2);
    if (near(x, z)) solid.push(along ? [x - .13, z - .07, x + .13, z + .07] : [x - .07, z - .13, x + .07, z + .13]);
  }
  clouds3d(); steam3d();
  vehBoxes = solid; // you can't walk through cars, buses or trains
  G.emit('mesh3d', V.parts, 'dynamic');
  risingParts();
  // moving landmark parts
  updatePeds(G.playing ? dt : 0); drawPeds();
  for (const i of wheels) { const t = G.map[i]; if (t && t.b === 'ferris') { const s = G.buildings.ferris.size; ferrisCabins(i % N + s / 2, ((i / N) | 0) + s / 2, groundY(i)); } }
  return B.n / 12;
}
// A car with real shapes: body, a cabin with windows, dark wheels underneath, headlights at the front and red tail
// lights at the back that glow at night (and light up the road in front). kind 0 car, 1 van, 2 lorry, 3 fire engine.
// Far from the camera only the body and cabin are drawn.
function car3d(x, z, y, dx, dz, col, kind = 0, lit = true, detail = true) {
  const along = dx !== 0, L = kind >= 2 ? .32 : kind === 1 ? .26 : .24, W = kind >= 2 ? .14 : .13;
  const bx = (l, w) => along ? l : w, bz = (l, w) => along ? w : l, fx = dx || 0, fz = dz || 0;
  const glass = [62, 82, 108];
  if (detail) box(x, z, bx(L * .78, W + .012), bz(L * .78, W + .012), y, .03, [30, 31, 36]); // wheels
  if (kind >= 2) { // lorry / fire engine: a cab in front, a box (or ladder deck) behind
    box(x + fx * L * .34, z + fz * L * .34, bx(L * .3, W), bz(L * .3, W), y + .02, .1, col);
    box(x + fx * L * .4, z + fz * L * .4, bx(L * .12, W * .9), bz(L * .12, W * .9), y + .07, .04, glass);
    box(x - fx * L * .15, z - fz * L * .15, bx(L * .68, W * 1.04), bz(L * .68, W * 1.04), y + .02, kind === 3 ? .09 : .15, kind === 3 ? col : [228, 228, 224]);
    if (kind === 3) box(x - fx * L * .1, z - fz * L * .1, bx(L * .7, W * .5), bz(L * .7, W * .5), y + .115, .012, [220, 222, 228]);
  } else if (kind === 1) { // van
    box(x, z, bx(L, W), bz(L, W), y + .02, .13, col);
    box(x + fx * L * .2, z + fz * L * .2, bx(L * .5, W * 1.02), bz(L * .5, W * 1.02), y + .085, .04, glass);
  } else { // car: low body, then a glass cabin with a roof, set back a little
    box(x, z, bx(L, W), bz(L, W), y + .02, .055, col);
    box(x - fx * .02, z - fz * .02, bx(L * .5, W * .86), bz(L * .5, W * .86), y + .075, .04, glass);
    flat(x - fx * .02 - bx(L * .22, W * .4), z - fz * .02 - bz(L * .22, W * .4), x - fx * .02 + bx(L * .22, W * .4), z - fz * .02 + bz(L * .22, W * .4), y + .1155, C(col));
  }
  if (!detail || !lit) return;
  const hx = x + fx * L / 2, hz = z + fz * L / 2, tx = x - fx * L / 2, tz = z - fz * L / 2, s = .007;
  kbox(hx + fx * s, hz + fz * s, bx(.012, W * .8), bz(.012, W * .8), y + .04, .02, [235, 232, 210], 4); // headlights
  kbox(tx - fx * s, tz - fz * s, bx(.012, W * .8), bz(.012, W * .8), y + .04, .02, [150, 30, 30], 6); // tail lights
  if (G.light.night) pool(x + fx * .32, z + fz * .32, y - .006, .16, C([78, 80, 88]));
}
// fair-weather clouds drifting high over the city (the same ones as in 2D)
function clouds3d() {
  if (walk.on && G.N < 8) return;
  const N = G.N, n = 3 + Math.round(N / 14), span = N + 16, c = G.light.night ? [120, 126, 146] : [250, 251, 255];
  for (let k = 0; k < n; k++) {
    const u = ((G.hsh(k, 1, 77) * span + G.time * .06) % span) - 8, v = G.hsh(k, 2, 77) * N, s = .7 + G.hsh(k, 3, 77) * .8, y = 6.5 + s;
    for (let j = 0; j < 4; j++) kbox(u + (j - 1.5) * .7 * s, v + (G.hsh(k, j, 79) - .5) * .8 * s, (1.1 + G.hsh(k, j, 78) * .6) * s, (.9 + G.hsh(k, j, 80) * .5) * s, y - (j % 2) * .1, (.3 + (j === 1 || j === 2 ? .25 : 0)) * s, c, 8);
  }
}
// white steam rising from power station cooling towers
function steam3d() {
  const N = G.N, c = G.light.night ? [150, 158, 178] : [246, 247, 250];
  for (const i of towers) {
    const t = G.map[i]; if (!t || t.b !== 'power') continue;
    const x = i % N + .5, z = ((i / N) | 0) + .5, y = groundY(i);
    for (const [tx, tz, h] of [[-.32, -.08, 28], [.02, -.34, 25]]) for (let k = 0; k < 4; k++) {
      const p = (G.time * .18 + k / 4 + tx) % 1, r = .14 + p * .22;
      kbox(x + tx + p * .3, z + tz - p * .1, r * 2, r * 2, y + h * PX + p * 1.1, r * 1.3, c, 8);
    }
  }
}
// people walking on the pavements (just for looks)
let peds = [];
const SHIRTS = [[220, 60, 60], [60, 120, 220], [250, 200, 40], [80, 180, 90], [240, 140, 40], [170, 90, 200], [240, 240, 240], [40, 40, 50]];
const SKIN = [[248, 216, 188], [236, 194, 152], [205, 150, 110], [150, 100, 70], [100, 65, 45]];
const HAIR3 = [[32, 26, 22], [74, 48, 32], [150, 110, 62], [222, 192, 124], [128, 128, 132]];
G.on('newCity', () => { peds = []; }); G.on('load', () => { peds = []; });
function updatePeds(dt) {
  const S = G.S, list = S.roadList || [], target = Math.min(walk.on ? 140 : 70, Math.floor(S.pop / 15), list.length * 2);
  for (let k = 0; k < 8 && peds.length < target; k++) {
    let a = list[(Math.random() * list.length) | 0];
    if (walk.on) for (let tries = 0; tries < 6; tries++) { // put most people near you
      const j = list[(Math.random() * list.length) | 0]; if (Math.hypot(j % G.N - walk.x, ((j / G.N) | 0) - walk.z) < 10) { a = j; break; } }
    const nb = G.roadNbrs(a); if (!nb.length) continue;
    peds.push({ a, b: nb[(Math.random() * nb.length) | 0], p: Math.random(), side: Math.random() < .5 ? 1 : -1, sp: .25 + Math.random() * .2,
      shirt: SHIRTS[(Math.random() * SHIRTS.length) | 0], skin: SKIN[(Math.random() * SKIN.length) | 0], legs: [[60, 70, 110], [70, 60, 50], [40, 42, 50], [128, 116, 104]][(Math.random() * 4) | 0], hair: HAIR3[(Math.random() * HAIR3.length) | 0], ph: Math.random() * 6 });
  }
  if (peds.length > target) peds.length = target;
  const mult = G.speed ? Math.min(2, G.SPEEDS[G.speed]) : 0;
  // one behind the other on the same pavement: the one behind slows down instead of walking through
  const lanes = new Map(), NN = G.N * G.N;
  for (const q of peds) { const key = (q.a * NN + q.b) * 2 + (q.side > 0 ? 1 : 0); let l = lanes.get(key); if (!l) lanes.set(key, l = []); l.push(q); }
  for (const l of lanes.values()) if (l.length > 1) { l.sort((x, y) => y.p - x.p); for (let k = 1; k < l.length; k++) l[k].lim = l[k - 1].p - .1; }
  peds = peds.filter(q => {
    if (!G.map[q.a] || !G.map[q.b] || G.map[q.a].b !== 'road' || G.map[q.b].b !== 'road') return false;
    const lim = q.lim; q.lim = undefined;
    q.p = lim === undefined ? q.p + dt * q.sp * mult : Math.max(q.p, Math.min(q.p + dt * q.sp * mult, lim));
    while (q.p >= 1) { q.p -= 1; const nb = G.roadNbrs(q.b); if (!nb.length) return false; const fw = nb.filter(n => n !== q.a), ch = fw.length ? fw : nb; q.a = q.b; q.b = ch[(Math.random() * ch.length) | 0]; }
    return true;
  });
}
function drawPeds() {
  const N = G.N;
  for (const q of peds) {
    const ax = q.a % N, az = (q.a / N) | 0, dx = q.b % N - ax, dz = ((q.b / N) | 0) - az;
    const off = .41 * q.side - .035; // keep right, so people walking towards each other pass side by side
    const x = ax + .5 + dx * q.p - dz * off, z = az + .5 + dz * q.p + dx * off;
    const ga = groundY(q.a) + (G.map[q.a].water ? .14 : 0), gb = groundY(q.b) + (G.map[q.b].water ? .14 : 0), y = ga + (gb - ga) * q.p + .006 + SWH; // on the sidewalk
    const step = Math.sin(G.time * 9 + q.ph) * .009 * (G.speed ? 1 : 0), ox = -dz * .009, oz = dx * .009; // ox, oz: sideways
    box(x + ox + dx * step, z + oz + dz * step, .013, .013, y, .046, q.legs); box(x - ox - dx * step, z - oz - dz * step, .013, .013, y, .046, q.legs); // two legs stepping
    box(x, z, dx ? .022 : .036, dx ? .036 : .022, y + .044, .044, q.shirt); // body
    box(x + ox * 2.3 - dx * step, z + oz * 2.3 - dz * step, .01, .01, y + .052, .034, q.shirt); box(x - ox * 2.3 + dx * step, z - oz * 2.3 + dz * step, .01, .01, y + .052, .034, q.shirt); // arms
    box(x, z, .024, .024, y + .09, .024, q.skin);
    box(x - dx * .002, z - dz * .002, .026, .026, y + .108, .008, q.hair || [40, 30, 24]); // hair
  }
}
function previewParts() {
  B = reuse(prevB);
  if (G.hover >= 0 && G.tool !== 'pan' && G.tool !== 'inspect' && G.playing && G.hover < G.N * G.N) {
    const T = G.TOOL[G.tool], ok = G.canPlace(G.hover).ok, col = ok ? C([255, 255, 255]) : C([255, 70, 70]);
    for (const j of G.toolFootprint(G.hover, T)) { if (j < 0) continue; const x = j % G.N, z = (j / G.N) | 0, y = groundY(j) + .03; flat(x + .03, z + .03, x + .97, z + .97, y, col); }
  }
  if (G.sel >= 0 && G.sel < G.N * G.N) for (const j of G.footprint(G.sel)) { const x = j % G.N, z = (j / G.N) | 0, y = groundY(j) + .035;
    const c = C([255, 210, 63]); flat(x, z, x + 1, z + .06, y, c); flat(x, z + .94, x + 1, z + 1, y, c); flat(x, z, x + .06, z + 1, y, c); flat(x + .94, z, x + 1, z + 1, y, c); }
  return B.n / 12;
}
// ---------- the city mesh, in chunks ----------
// The city is cut into CH x CH tile chunks, each with its own GPU buffer. Only chunks whose tiles changed are rebuilt,
// a few per frame (unbuilt and nearest first, within a small time budget), so opening 3D or a growing city never
// freezes the game. Until a chunk is built a quick low-detail version of it is shown. The chunks stay on the GPU
// between 3D visits, so opening 3D again is instant.
const CH = 8, BUDGET = 10; // tiles per chunk side, ms of chunk building per frame
let chunks = [], chunkN = 0, chunkFor = null, lodVBO = null, extraVBO = null, extraCount = 0, extraDirty = true, lookKey = '', rollT = 0, rollK = 0;
function tileSig(i) { // everything about a tile that changes how its chunk (and its neighbours' chunks) looks
  const t = G.map[i], b = t.b;
  return ((b ? b.charCodeAt(0) * 7 + (b.charCodeAt(1) || 0) * 3 + b.length : 0) + t.lvl * 131 + t.h * 17 + (t.water ? 3 : 0) + (t.tree ? 5 : 0) +
    (G.owned[i] ? 11 : 0) + (t.wk ? t.wk.charCodeAt(0) * 19 : 0) + Math.round((t.v || 0) * 6) * 29 + (t.fire ? 37 : 0) + (rising.has(i) ? 41 : 0)) | 0;
}
function chunkSig(c) {
  const N = G.N; let s = 7;
  for (let z = Math.max(0, c.z0 - 1); z < Math.min(N, c.z1 + 1); z++) for (let x = Math.max(0, c.x0 - 1); x < Math.min(N, c.x1 + 1); x++) s = (Math.imul(s, 31) + tileSig(z * N + x)) | 0;
  return s;
}
function resetChunks() {
  for (const c of chunks) { if (c.vbo) gl.deleteBuffer(c.vbo); if (c.shVbo) gl.deleteBuffer(c.shVbo); }
  const N = G.N, n = Math.ceil(N / CH); chunkN = n; chunks = []; chunkFor = G.map;
  for (let cz = 0; cz < n; cz++) for (let cx = 0; cx < n; cx++)
    chunks.push({ x0: cx * CH, z0: cz * CH, x1: Math.min(N, (cx + 1) * CH), z1: Math.min(N, (cz + 1) * CH), sig: null, dirty: true, built: false, vbo: null, count: 0, shVbo: null, shCount: 0, wl: [], rl: [], tw: [], top: 1, lodFirst: 0, lodCount: 0 });
  hTop = new Float32Array(N * N); extraDirty = true; wheels = []; towers = []; risingTiles = [];
  buildLod();
}
function dirtyTile(i) { // a building finished rising, etc.
  if (!chunks.length || !(i >= 0 && i < G.N * G.N)) return;
  const c = chunks[Math.floor(((i / G.N) | 0) / CH) * chunkN + Math.floor((i % G.N) / CH)]; if (c) c.dirty = true;
}
function buildLod() { // a very simple city (flat ground + one box per building) shown where chunks are not built yet
  const N = G.N; B = reuse(chunkB);
  for (const c of chunks) {
    c.lodFirst = B.n / 12;
    for (let z = c.z0; z < c.z1; z++) for (let x = c.x0; x < c.x1; x++) {
      const i = z * N + x, t = G.map[i], y = groundY(i);
      let col = t.water ? [50, 128, 200] : t.b === 'road' ? [92, 96, 104] : t.tree ? [76, 136, 64] : [104, 170, 80];
      if (!G.owned[i]) col = col.map(v => v * .55);
      flat(x, z, x + 1, z + 1, y, C(col), t.water ? 2 : 0);
      hTop[i] = y; // so clicks stop at hills (and buildings, below) while the chunk is still this simple version
      if (t.b && t.b !== 'road' && t.b !== 'part' && t.b !== 'rail') {
        const zoneT = G.isZone(t.b), def = G.buildings[t.b], s = zoneT ? 1 : (def && def.size) || 1, h = zoneT ? (t.lvl ? .1 + t.lvl * .1 : 0) : .3;
        if (h) hTop[i] = box(x + s / 2, z + s / 2, s * .8, s * .8, y, h, t.b === 'R' ? [214, 186, 150] : t.b === 'C' ? [150, 176, 210] : t.b === 'I' ? [196, 184, 120] : [190, 186, 176]);
      }
    }
    c.lodCount = B.n / 12 - c.lodFirst;
  }
  if (!lodVBO) lodVBO = gl.createBuffer();
  upload(lodVBO, B.buf, B.n / 12, gl.STATIC_DRAW);
}
function buildChunk(c, o, cliff) {
  const N = G.N;
  for (let z = c.z0; z < c.z1; z++) for (let x = c.x0; x < c.x1; x++) hTop[z * N + x] = 0;
  B = reuse(chunkB); c.wl = []; c.rl = []; c.tw = []; treeShadows = [];
  const L = { wl: c.wl, rl: c.rl, tw: c.tw, SH: [] };
  for (let z = c.z0; z < c.z1; z++) for (let x = c.x0; x < c.x1; x++) tileMesh(x, z, o, cliff, L);
  const TS = treeShadows; treeShadows = null;
  let top = 0;
  for (let z = c.z0; z < c.z1; z++) for (let x = c.x0; x < c.x1; x++) { // big buildings that start in a neighbouring chunk
    const i = z * N + x, a = G.anchorOf(i);
    if (a !== i) { const ax = a % N, az = (a / N) | 0; if (ax < c.x0 || az < c.z0 || ax >= c.x1 || az >= c.z1) hTop[i] = Math.max(hTop[i], hTop[a]); }
    top = Math.max(top, hTop[i]);
  }
  c.top = top;
  if (!c.vbo) c.vbo = gl.createBuffer();
  c.count = B.n / 12; upload(c.vbo, B.buf, c.count, gl.STATIC_DRAW);
  shadowMesh(L.SH, TS, shB); c.shCount = B.n / 12; // this chunk's building and tree shadows
  if (c.shCount) { if (!c.shVbo) c.shVbo = gl.createBuffer(); upload(c.shVbo, B.buf, c.shCount, gl.STATIC_DRAW); }
  c.dirty = false; c.built = true;
}
function updateChunks(dt) {
  if (!chunks.length || chunkFor !== G.map || chunkN !== Math.ceil(G.N / CH) || hTop.length !== G.N * G.N) resetChunks();
  const ov = G.overlay || '';
  const look = ov + '|' + Math.floor(G.day / 30) + '|' + (G.weather && G.weather.now ? G.weather.now() : '');
  if (look !== lookKey) { lookKey = look; for (const c of chunks) c.dirty = true; extraDirty = true; }
  let changed = false;
  sigT -= dt;
  if (sigT <= 0) {
    sigT = .4;
    for (const c of chunks) { const s = chunkSig(c); if (s !== c.sig) { if (c.sig !== null) changed = true; c.sig = s; c.dirty = true; } }
    if (changed) extraDirty = true;
  }
  // a slow round of refreshing (land value colours, overlays and wet ground change without the map changing)
  rollT += dt * chunks.length / (ov ? 4 : 20);
  while (rollT >= 1) { rollT--; rollK = (rollK + 1) % chunks.length; chunks[rollK].dirty = true; }
  let n = 0;
  for (const c of chunks) if (c.dirty) n++;
  if (n) {
    const px = walk.on ? walk.x : cam.tx, pz = walk.on ? walk.z : cam.tz;
    const pri = c => { const dx = (c.x0 + c.x1) / 2 - px, dz = (c.z0 + c.z1) / 2 - pz; return dx * dx + dz * dz - (c.built ? 0 : 1e7); };
    const todo = chunks.filter(c => c.dirty).sort((a, b) => pri(a) - pri(b));
    const t0 = performance.now(), o = overlayNow(), cliff = cliffColor();
    for (let k = 0; k < todo.length; k++) { if (k && performance.now() - t0 > BUDGET) break; buildChunk(todo[k], o, cliff); }
    wheels = []; risingTiles = []; towers = [];
    for (const c of chunks) { for (const w of c.wl) wheels.push(w); for (const r of c.rl) risingTiles.push(r); for (const w of c.tw) towers.push(w); }
  }
  if (extraDirty) { // shapes from features (e.g. the sky train track): G.on('mesh3d', (P, 'static'))
    extraDirty = false; B = reuse(chunkB); G.emit('mesh3d', V.parts, 'static');
    if (!extraVBO) extraVBO = gl.createBuffer();
    extraCount = B.n / 12; upload(extraVBO, B.buf, extraCount, gl.STATIC_DRAW);
  }
}
function chunkVisible(c) { // skip chunks outside the view (all 8 corners beyond the same edge of the screen)
  // 2-3 tile buildings anchored near the edge reach up to 2 tiles past it (+x / +z), roofs and trees a little either way
  const xs = [c.x0 - .5, c.x1 + 2], ys = [-.8, c.top + 3], zs = [c.z0 - .5, c.z1 + 2], out = [0, 0, 0, 0, 0, 0];
  for (const x of xs) for (const y of ys) for (const z of zs) {
    const cx = M[0] * x + M[4] * y + M[8] * z + M[12], cy = M[1] * x + M[5] * y + M[9] * z + M[13];
    const cz = M[2] * x + M[6] * y + M[10] * z + M[14], cw = M[3] * x + M[7] * y + M[11] * z + M[15];
    if (cx < -cw) out[0]++; if (cx > cw) out[1]++; if (cy < -cw) out[2]++; if (cy > cw) out[3]++; if (cz < -cw) out[4]++; if (cz > cw) out[5]++;
  }
  return out.every(k => k < 8);
}
function drawChunks() {
  let lodBound = false;
  for (const c of chunks) {
    if (!chunkVisible(c)) continue;
    if (c.built) { if (c.count) { bindVBO(c.vbo); gl.drawArrays(gl.TRIANGLES, 0, c.count); lodBound = false; } }
    else if (c.lodCount) { if (!lodBound) { bindVBO(lodVBO); lodBound = true; } gl.drawArrays(gl.TRIANGLES, c.lodFirst, c.lodCount); }
  }
  if (extraCount) { bindVBO(extraVBO); gl.drawArrays(gl.TRIANGLES, 0, extraCount); }
}
V.chunkStats = () => ({ chunks: chunks.length, built: chunks.filter(c => c.built).length, dirty: chunks.filter(c => c.dirty).length });
function draw3d(dt) {
  const f = G.calcLight(), Lt = G.light;
  const cv = G.canvas, W = cv.width, H = cv.height;
  if (glc.width !== W || glc.height !== H) { glc.width = W; glc.height = H; }
  if (cam.spin) cam.yaw += dt * .15;
  // rebuild the city shapes that changed (a few chunks per frame)
  const room = V.room; // inside a building (features/interiors.js): its room is drawn instead of the city
  if (room) {
    if (!room.uploaded) { B = mk(); room.build(); staticCount = B.n / 12; upload(vboS, B.buf, staticCount, gl.STATIC_DRAW); room.uploaded = true; }
  } else updateChunks(dt);
  const dynCount = room ? (B = mk(), room.dynamic(dt), B.n / 12) : dynamicParts(dt); upload(vboD, B.buf, dynCount, gl.DYNAMIC_DRAW);
  const prevCount = room ? (B = mk(), 0) : previewParts(); upload(vboP, B.buf, prevCount, gl.DYNAMIC_DRAW);
  setupCamera(G.W, G.H);
  const sky = room ? room.sky.map(c => c / 255) : G.skyRGB(f).map(c => c / 255);
  gl.viewport(0, 0, W, H);
  gl.clearColor(sky[0], sky[1], sky[2], 1); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
  gl.useProgram(prog);
  gl.uniformMatrix4fv(loc.M, false, M);
  // the sun goes round with the time of day, the same way as the 2D shadows (low and long in the morning and evening)
  const len = Math.min(2.4, .5 + .8 * (1 - Lt.el) / (Lt.el + .3));
  gl.uniform3fv(loc.sun, room || !Lt.gx ? norm([.35, 1, .15]) : norm([-Lt.gx, 1 / len, -Lt.gy]));
  gl.uniform2f(loc.shv, Lt.gx * len, Lt.gy * len); gl.uniform1f(loc.shA, 0);
  { const h = Lt.hour, b = h >= 17 && h < 22 ? .62 : h >= 22 ? .42 : h < 5 ? .2 : .36; gl.uniform1f(loc.lit, b); } gl.uniform3fv(loc.sky, sky); gl.uniform3fv(loc.eye, eye);
  gl.uniform3fv(loc.tint, room ? [1, 1, 1] : [1 - .18 * Lt.NT, 1 - .08 * Lt.NT, 1 + .15 * Lt.NT]);
  gl.uniform1f(loc.L, room ? 1 : Lt.L); gl.uniform1f(loc.night, Lt.night && !room ? 1 : 0); gl.uniform1f(loc.time, G.time);
  if (room) { gl.uniform1f(loc.fog0, 30); gl.uniform1f(loc.fog1, 60); }
  else if (walk.on) { gl.uniform1f(loc.fog0, 6); gl.uniform1f(loc.fog1, G.N * 1.2); }
  else { gl.uniform1f(loc.fog0, cam.dist * 1.3); gl.uniform1f(loc.fog1, cam.dist * 3.6 + 10); }
  gl.uniform1f(loc.alpha, 1); gl.disable(gl.BLEND); gl.depthMask(true);
  if (room) { bindVBO(vboS); gl.drawArrays(gl.TRIANGLES, 0, staticCount); } else drawChunks();
  if (dynCount) { bindVBO(vboD); gl.drawArrays(gl.TRIANGLES, 0, dynCount); }
  if (!room && chunks.some(c => c.built && c.shCount) && Lt.sa > .005) { // shadows: see-through dark, each spot darkened once (stencil)
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    if (hasStencil) { gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); }
    gl.uniform1f(loc.shA, Math.min(.3, Lt.sa * 1.2)); for (const c of chunks) if (c.built && c.shCount) { bindVBO(c.shVbo); gl.drawArrays(gl.TRIANGLES, 0, c.shCount); }
    if (hasStencil) gl.disable(gl.STENCIL_TEST);
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  if (prevCount) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.uniform1f(loc.alpha, .45);
    bindVBO(vboP); gl.drawArrays(gl.TRIANGLES, 0, prevCount); gl.depthMask(true); gl.disable(gl.BLEND); }
  // copy onto the game canvas, then the usual screen things on top
  const ctx = G.ctx;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(glc, 0, 0);
  ctx.setTransform(G.DPR, 0, 0, G.DPR, 0, 0);
  G.emit('drawScreen', ctx);
  G.drawFx(dt);
  if (walk.on && !room) drawMini();
}

// ---------- switching on and off ----------
const draw2d = G.draw;
G.draw = dt => { if (V.active && gl) { try { draw3d(dt); return; } catch (e) { console.error(e); V.exit(); G.toast('😕 3D stopped working, back to the normal view.', 'bad'); } } draw2d(dt); };
const tileScreen2d = G.tileScreen;
G.tileScreen = (i, lift = 0) => {
  if (!V.active) return tileScreen2d(i, lift);
  const x = i % G.N + .5, z = ((i / G.N) | 0) + .5, y = (hTop[i] || groundY(i)) + lift * PX * .6;
  return toScreen(x, y, z) || { x: -999, y: -999 };
};
const centerOn2d = G.centerOn;
G.centerOn = i => { centerOn2d(i); if (V.active) { cam.tx = i % G.N + .5; cam.tz = ((i / G.N) | 0) + .5; } };
const keyPan2d = G.keyPan;
G.keyPan = dt => {
  if (!V.active) return keyPan2d(dt);
  if (walk.on) return walkStep(dt);
  const k = G.keys, sp = cam.dist * .9 * dt;
  let mx = 0, mz = 0;
  if (k.has('a') || k.has('arrowleft')) mx -= 1; if (k.has('d') || k.has('arrowright')) mx += 1;
  if (k.has('w') || k.has('arrowup')) mz += 1; if (k.has('s') || k.has('arrowdown')) mz -= 1;
  if (mx || mz) move(mx * sp, mz * sp);
  if (k.has('q')) cam.yaw += dt * 1.5; if (k.has('e')) cam.yaw -= dt * 1.5;
  if (k.has('r')) cam.pitch = G.clamp(cam.pitch + dt, .15, 1.5); if (k.has('f')) cam.pitch = G.clamp(cam.pitch - dt, .15, 1.5);
};
function move(right, fwd) { // move the camera target along the ground, relative to where you look
  const sx = Math.sin(cam.yaw), cz = Math.cos(cam.yaw);
  cam.tx = G.clamp(cam.tx + right * cz - fwd * sx, 0, G.N); cam.tz = G.clamp(cam.tz - right * sx - fwd * cz, 0, G.N);
}
const zoom = k => { cam.dist = G.clamp(cam.dist * k, 2.5, G.N * 1.7); };

// ---------- walking ----------
const OPEN = { road: 1, park: 1, rail: 1, rubble: 1, busstop: 1 };
function canStand(x, z) { // streets, parks, grass, empty zones and water (you swim) yes; buildings no
  const N = G.N, gx = Math.floor(x), gz = Math.floor(z);
  if (gx < 0 || gz < 0 || gx >= N || gz >= N) return false;
  const i = gz * N + gx, t = G.map[i], a = G.map[G.anchorOf(i)];
  if (t.water) return true; // water, or a bridge over it
  return !a.b || !!OPEN[a.b] || (G.isZone(a.b) && !a.lvl);
}
// ---------- bumping into things: buildings, trees and cars are solid ----------
const BODY = .07; // half the width of a person
// trees drawn on a tile: [x, z, size] from the tile corner (wild trees) or from the park's middle
const WILD_TREES = [[.28, .62, .9], [.68, .36, .8], [.66, .74, 1]], PARK_TREES = [[-.3, .25, .9], [.3, -.2, .8], [.25, .3, .75]];
let vehBoxes = []; // [x0, z0, x1, z1] of cars, buses and trains near you (filled while drawing)
function hitsTree(x, z, gx, gz) {
  const N = G.N; if (gx < 0 || gz < 0 || gx >= N || gz >= N) return false;
  const i = gz * N + gx, t = G.map[i];
  let list = null, ox = gx, oz = gz;
  if (!t.b && t.tree && !t.water) list = WILD_TREES;
  else if (t.b === 'park' || t.b === 'part') {
    const a = G.anchorOf(i); if (G.map[a].b !== 'park') return false;
    if (a !== i) return false; // each park's trees are checked once, from its corner tile
    const s = (G.buildings.park && G.buildings.park.size) || 1; ox = gx + s / 2; oz = gz + s / 2; list = PARK_TREES;
  }
  if (!list) return false;
  for (const [tx, tz, s] of list) { const r = .1 * s + BODY, ddx = x - ox - tx, ddz = z - oz - tz; if (ddx * ddx + ddz * ddz < r * r) return true; }
  return false;
}
// would a person standing at x, z bump into something?
function blocked(x, z) {
  const x0 = x - BODY, x1 = x + BODY, z0 = z - BODY, z1 = z + BODY;
  if (!canStand(x0, z0) || !canStand(x1, z0) || !canStand(x0, z1) || !canStand(x1, z1)) return true; // a wall
  const ga = Math.floor(x0), gb = Math.floor(x1), ha = Math.floor(z0), hb = Math.floor(z1);
  for (let gz = ha; gz <= hb; gz++) for (let gx = ga; gx <= gb; gx++) if (hitsTree(x, z, gx, gz)) return true;
  for (let k = 0; k < vehBoxes.length; k++) { const b = vehBoxes[k]; if (x1 > b[0] && x0 < b[2] && z1 > b[1] && z0 < b[3]) return true; }
  if (G.ask('walkBlocked', x, z, BODY)) return true; // features' solid things (sky train pillars...)
  return false;
}
// stuck inside something (a building was built on you, a car drove into you)? hop to the nearest free spot
function unstick() {
  if (!blocked(walk.x, walk.z)) return true;
  for (let r = .04; r <= .6; r += .04) for (let a = 0; a < 16; a++) {
    const x = walk.x + Math.cos(a / 16 * Math.PI * 2) * r, z = walk.z + Math.sin(a / 16 * Math.PI * 2) * r;
    if (!blocked(x, z)) { walk.x = x; walk.z = z; return true; }
  }
  const N = G.N, cx = Math.floor(walk.x), cz = Math.floor(walk.z);
  for (let r = 1; r <= 12; r++) { // look further and further away, tile by tile
    let best = null, bd = 1e9;
    for (let gz = cz - r; gz <= cz + r; gz++) for (let gx = cx - r; gx <= cx + r; gx++) {
      if (Math.max(Math.abs(gx - cx), Math.abs(gz - cz)) !== r || gx < 0 || gz < 0 || gx >= N || gz >= N) continue;
      const d = (gx + .5 - walk.x) ** 2 + (gz + .5 - walk.z) ** 2;
      if (d < bd && !blocked(gx + .5, gz + .5)) { bd = d; best = [gx + .5, gz + .5]; }
    }
    if (best) { walk.x = best[0]; walk.z = best[1]; return true; }
  }
  return false; // nowhere free nearby: let you walk out
}
// move by dx, dz without going through anything; x and z are tried on their own so you slide along walls
function walkMove(dx, dz) {
  const free = unstick();
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / .04)), sx = dx / n, sz = dz / n;
  for (let s = 0; s < n; s++) {
    if (sx) for (const f of [1, .5, .25]) if (!free || !blocked(walk.x + sx * f, walk.z)) { walk.x += sx * f; break; }
    if (sz) for (const f of [1, .5, .25]) if (!free || !blocked(walk.x, walk.z + sz * f)) { walk.z += sz * f; break; }
  }
  walk.x = G.clamp(walk.x, BODY, G.N - BODY); walk.z = G.clamp(walk.z, BODY, G.N - BODY);
}
V.walkBlocked = blocked; V.walkMove = walkMove; V.setVehicleBoxes = b => { vehBoxes = b; };
const swimming = (x, z) => { const t = G.map[Math.floor(z) * G.N + Math.floor(x)]; return !!(t && t.water && t.b !== 'road'); };
function standY(x, z) { // where your feet are (in water: below the surface, so only your head pokes out)
  const N = G.N, i = Math.floor(z) * N + Math.floor(x), t = G.map[i];
  if (t.water && t.b === 'road') return groundY(i) + .146; // on a bridge
  if (t.water) return groundY(i) - EYE + .035;
  return groundY(i) + (t.b === 'road' ? .006 : 0);
}
function walkStep(dt) {
  const k = G.keys;
  let fwd = -walk.jy, side = walk.jx;
  if (k.has('w') || k.has('arrowup')) fwd += 1; if (k.has('s') || k.has('arrowdown')) fwd -= 1;
  if (k.has('d')) side += 1; if (k.has('a')) side -= 1;
  if (k.has('q') || k.has('arrowleft')) walk.yaw += dt * 1.8; if (k.has('e') || k.has('arrowright')) walk.yaw -= dt * 1.8;
  if (k.has('r') || k.has('pageup')) walk.pitch = G.clamp(walk.pitch + dt, -PITCH, PITCH); if (k.has('f') || k.has('pagedown')) walk.pitch = G.clamp(walk.pitch - dt, -PITCH, PITCH);
  const l = Math.hypot(fwd, side); if (l > 1) { fwd /= l; side /= l; }
  const swim = swimming(walk.x, walk.z);
  const sp = (k.has('shift') ? 3.2 : 1.4) * (swim ? .55 : 1) * dt, sx = Math.sin(walk.yaw), cz = Math.cos(walk.yaw);
  const dx = (-sx * fwd + cz * side) * sp, dz = (-cz * fwd - sx * side) * sp;
  walkMove(dx, dz); // bumps into buildings, trees and cars, and slides along them
  const nowSwim = swimming(walk.x, walk.z);
  if (nowSwim !== walk.swim) { // jumping in or climbing out
    walk.swim = nowSwim;
    if (nowSwim) { if (G.sfx) G.sfx('splash'); if (!walk.swamOnce) { walk.swamOnce = true; G.toast('🏊 Splash! You are swimming. Swim to the shore to walk again.', 'good'); } }
  }
  const bob = nowSwim ? Math.sin(G.time * 2.4) * .006 : 0;
  if (walk.hop > 0 || walk.vy > 0) { // in the air after a jump
    walk.vy -= 7 * dt; walk.hop += walk.vy * dt;
    if (walk.hop <= 0 || nowSwim) { walk.hop = 0; walk.vy = 0; }
    walk.y = standY(walk.x, walk.z) + EYE + walk.hop;
    return;
  }
  walk.y += (standY(walk.x, walk.z) + EYE + bob - walk.y) * Math.min(1, dt * (nowSwim ? 4 : 10));
}
// jump (Space or the ⤴️ button); not while swimming or already in the air
V.jump = () => {
  if (!walk.on || walk.swim || walk.hop > 0 || walk.vy > 0) return false;
  walk.vy = 1.9; walk.hop = .0001; return true; // about 2.5x your height
};
// tapping 🚶 opens the map so you can choose where to appear
V.walkStart = () => {
  if (!V.active) V.enter(); if (!V.active) return;
  if (!G.map.some((t, i) => canStand(i % G.N + .5, ((i / G.N) | 0) + .5))) { G.toast('😕 There is nowhere to stand yet. Build a road first!', 'bad'); return; }
  openPicker();
};
// appear on a tile (facing along the street when there is one)
V.walkAt = i => {
  const N = G.N, x = i % N + .5, z = ((i / N) | 0) + .5;
  if (!canStand(x, z)) return false;
  let yaw = walk.on ? walk.yaw : cam.yaw;
  if (G.map[i].b === 'road') { const c = G.roadLinks(i); if ((c[0] || c[1]) && !(c[2] || c[3])) yaw = Math.PI / 2; else if ((c[2] || c[3]) && !(c[0] || c[1])) yaw = 0; }
  const first = !walk.on; closePicker();
  Object.assign(walk, { on: true, x, z, yaw, pitch: .05, jx: 0, jy: 0 });
  walk.y = standY(x, z) + EYE; walk.swim = swimming(x, z); cam.spin = false;
  showWalkUI(true);
  if (first) G.toast('🚶 You are walking in your city! Use WASD or the joystick to walk, Space or ⤴️ to jump, drag to look around, and tap the map to go somewhere else.', 'good');
  return true;
};
V.walkStop = () => {
  if (!walk.on) return;
  walk.on = false; cam.tx = walk.x; cam.tz = walk.z; cam.yaw = walk.yaw; showWalkUI(false);
};
let joy = null, jumpBtn = null;
function showWalkUI(on) {
  if (bar) { const b = bar.querySelector('[data-a=w]'); if (b) { b.classList.toggle('on', on); b.title = on ? 'Stop walking (look from the sky)' : 'Walk around as a person'; } }
  if (on && !joy) buildJoystick();
  if (joy) joy.hidden = !on;
  document.body.classList.toggle('walking', !!on);
  if (jumpBtn) jumpBtn.hidden = !on;
  if (on && !mini) buildMini();
  if (mini) { mini.hidden = !on; if (on) placeMini(); }
}

// ---------- maps: a minimap while walking, and a big map to choose where to go ----------
// the city seen from above is drawn by features/map.js (every kind of thing has its own colour; redrawn only when the city changes)
const CM = () => G.cityMap;
const heading = () => Math.atan2(-Math.cos(walk.yaw), -Math.sin(walk.yaw)); // map: x right, z down
const mapCss = document.createElement('style');
mapCss.textContent = `#v3map { position: fixed; left: 8px; top: 100px; z-index: 3; width: 156px; padding: 4px; background: rgba(18,24,38,.8); border: 1px solid rgba(255,255,255,.18); border-radius: 14px; }
    #v3map[hidden] { display: none; }
    #v3map canvas { position: static; inset: auto; display: block; width: 146px; height: 146px; border-radius: 10px; cursor: pointer; }
    #v3map .mbtns { display: flex; gap: 4px; margin-top: 4px; } #v3map .mbtns button { flex: 1; min-height: 30px; padding: 0; }`;
document.head.appendChild(mapCss);
let mini = null, miniCv = null, miniZoom = 16;
function buildMini() {
  mini = document.createElement('div'); mini.id = 'v3map'; mini.hidden = true;
  mini.innerHTML = '<canvas></canvas><div class="mbtns"><button data-m="in" title="Zoom the map in">＋</button><button data-m="out" title="Zoom the map out">－</button><button data-m="big" title="Big map: tap to go somewhere">🗺️</button></div>';
  document.body.appendChild(mini);
  miniCv = mini.querySelector('canvas');
  miniCv.onclick = () => openPicker();
  mini.querySelector('.mbtns').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m === 'in') miniZoom = Math.max(6, miniZoom - 4); if (b.dataset.m === 'out') miniZoom = Math.min(G.N / 2, miniZoom + 4); if (b.dataset.m === 'big') openPicker();
  };
  addEventListener('resize', () => { if (!mini.hidden) placeMini(); });
}
function placeMini() { // just under the top bar, beside the R C I bars when they are on the left
  const tb = G.$('top').getBoundingClientRect(), r = G.$('rci') && G.$('rci').getBoundingClientRect();
  let left = 8;
  if (r && r.width && r.top < tb.bottom + 170 && r.bottom > tb.bottom) left = r.right + 8;
  mini.style.top = (tb.bottom + 8) + 'px'; mini.style.left = left + 'px';
}
function drawMini() {
  if (!miniCv) return;
  const k = Math.min(2, window.devicePixelRatio || 1), S = 146;
  if (miniCv.width !== S * k) { miniCv.width = miniCv.height = S * k; }
  const c = miniCv.getContext('2d'); c.setTransform(k, 0, 0, k, 0, 0); c.imageSmoothingEnabled = true;
  c.fillStyle = '#0e1322'; c.fillRect(0, 0, S, S);
  const R = miniZoom, s = 8; // the map picture has 8 pixels per tile
  c.drawImage(CM().render(s, false), (walk.x - R) * s, (walk.z - R) * s, R * 2 * s, R * 2 * s, 0, 0, S, S);
  G.emit('walkMap', c, (x, z) => [(x - walk.x + R) * S / (R * 2), (z - walk.z + R) * S / (R * 2)], S / (R * 2)); // features mark things on the map (bus stops, buses...)
  CM().drawArrow(c, S / 2, S / 2, heading(), 9);
}
// the big map: tap where you want to walk (tapping a building tells you what it is)
function openPicker() {
  CM().openBig({ title: walk.on ? '🗺️ Where do you want to go?' : '🚶 Where do you want to start?',
    hint: 'Tap a street, park, grass or water (you can swim!). You can\'t stand on buildings. Tap a name in the list to find it.',
    pick: i => V.walkAt(i) || `🚧 You can't stand on that: ${CM().nameAt(i)}. Pick a street, park, grass or water.` });
}
function closePicker() { CM().closeBig(); }
V.openMap = openPicker;
function buildJoystick() {
  joy = document.createElement('div'); joy.id = 'v3joy'; joy.hidden = true; joy.title = 'Walk';
  joy.innerHTML = '<div></div>';
  const st = document.createElement('style');
  st.textContent = `#v3joy { position: fixed; left: calc(16px + env(safe-area-inset-left, 0px)); bottom: calc(112px + env(safe-area-inset-bottom, 0px)); width: 116px; height: 116px; border-radius: 50%;
    background: rgba(18,24,38,.55); border: 2px solid rgba(255,255,255,.35); z-index: 3; touch-action: none; }
    #v3joy[hidden] { display: none; }
    /* phones: the 3D buttons (#v3bar) stand along the right edge, so the action buttons sit in two columns left of it
       (✋ Use / 🚪 Door at 72px, ⤴️ Jump / 🚗 Drive / 🚏 Bus at 152px) and the stick stays bottom-left; the 2D demand
       meter and tool tip would sit under the stick, so they hide while walking */
    @media (max-width: 600px) { body.walking #rci, body.walking #tip { display: none !important; } }
    @media (max-width: 360px) { body #v3joy { left: calc(8px + env(safe-area-inset-left, 0px)); width: 104px; height: 104px; }
      body #v3jump, body #v3use, body #v3door, body #v3drive { width: 64px; height: 64px; }
      body #v3jump, body #v3drive { right: calc(140px + env(safe-area-inset-right, 0px)); } body #v3bus { right: calc(72px + env(safe-area-inset-right, 0px)); } }
    #v3joy div { position: absolute; left: 50%; top: 50%; width: 48px; height: 48px; margin: -24px 0 0 -24px; border-radius: 50%; background: rgba(255,210,63,.9); pointer-events: none; }`;
  document.head.appendChild(st); document.body.appendChild(joy);
  const knob = joy.firstChild; let id = null;
  const set = e => {
    const r = joy.getBoundingClientRect(), R = r.width / 2;
    let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    walk.jx = x; walk.jy = y; knob.style.transform = `translate(${x * R * .6}px, ${y * R * .6}px)`;
  };
  const reset = () => { id = null; walk.jx = walk.jy = 0; knob.style.transform = ''; };
  joy.addEventListener('pointerdown', e => { id = e.pointerId; joy.setPointerCapture(id); set(e); e.preventDefault(); });
  joy.addEventListener('pointermove', e => { if (e.pointerId === id) set(e); });
  joy.addEventListener('pointerup', reset); joy.addEventListener('pointercancel', reset);
  // jump button on the other side, for thumbs
  jumpBtn = document.createElement('button'); jumpBtn.id = 'v3jump'; jumpBtn.hidden = true; jumpBtn.title = 'Jump (Space)'; jumpBtn.textContent = '⤴️';
  const js = document.createElement('style');
  js.textContent = `#v3jump { position: fixed; right: calc(70px + env(safe-area-inset-right, 0px)); bottom: calc(130px + env(safe-area-inset-bottom, 0px)); width: 72px; height: 72px;
    border-radius: 50%; font-size: 28px; background: rgba(18,24,38,.55); border: 2px solid rgba(255,255,255,.35); z-index: 3; touch-action: none; }
    @media (max-width: 600px) { #v3jump { right: calc(152px + env(safe-area-inset-right, 0px)); } }
    #v3jump[hidden] { display: none; } #v3jump:active { background: rgba(255,210,63,.9); }`;
  document.head.appendChild(js); document.body.appendChild(jumpBtn);
  jumpBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); V.jump(); });
}

let bar = null, btn = null;
function buildBar() {
  bar = document.createElement('div'); bar.id = 'v3bar'; bar.className = 'panel'; bar.hidden = true;
  bar.innerHTML = `<button data-a="l" title="Spin left (Q)">⟲</button><button data-a="r" title="Spin right (E)">⟳</button>
    <button data-a="u" title="Look from higher up (R)">⤒</button><button data-a="d" title="Look from lower down (F)">⤓</button>
    <button data-a="i" title="Zoom in">＋</button><button data-a="o" title="Zoom out">－</button>
    <button data-a="w" title="Walk around as a person">🚶</button><button data-a="s" title="Slowly spin around the city">🎠</button><button data-a="x" title="Back to the flat view (V)">2D</button>`;
  document.body.appendChild(bar);
  const st = document.createElement('style');
  st.textContent = `#v3bar { right: calc(8px + env(safe-area-inset-right, 0px)); top: 50%; transform: translateY(-50%); display: flex; flex-direction: column; gap: 5px; padding: 6px; z-index: 2; }
    #v3bar[hidden] { display: none; } #v3bar button { min-width: 40px; min-height: 36px; font-size: 17px; }`;
  document.head.appendChild(st);
  bar.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'w') { if (walk.on) V.walkStop(); else V.walkStart(); return; }
    if (walk.on) { // buttons turn and tilt your head while walking
      if (a === 'l') walk.yaw += Math.PI / 4; if (a === 'r') walk.yaw -= Math.PI / 4;
      if (a === 'u') walk.pitch = G.clamp(walk.pitch + .2, -PITCH, PITCH); if (a === 'd') walk.pitch = G.clamp(walk.pitch - .2, -PITCH, PITCH);
      if (a === 'x') V.exit();
      return;
    }
    if (a === 'l') cam.yaw += Math.PI / 4; if (a === 'r') cam.yaw -= Math.PI / 4;
    if (a === 'u') cam.pitch = G.clamp(cam.pitch + .2, .15, 1.5); if (a === 'd') cam.pitch = G.clamp(cam.pitch - .2, .15, 1.5);
    if (a === 'i') zoom(1 / 1.25); if (a === 'o') zoom(1.25);
    if (a === 's') { cam.spin = !cam.spin; b.classList.toggle('on', cam.spin); }
    if (a === 'x') V.exit();
  };
}
V.enter = () => {
  if (V.active || !G.playing) return;
  if (!initGL()) { G.toast('😕 Sorry, 3D does not work on this device or browser.', 'bad'); return; }
  if (!bar) buildBar();
  // start looking at the same spot as the flat view
  const c = G.cam, fx = (c.x / G.HW + c.y / G.HH) / 2, fy = (c.y / G.HH - c.x / G.HW) / 2;
  cam.tx = G.clamp(fx + .5, 0, G.N); cam.tz = G.clamp(fy + .5, 0, G.N); cam.dist = G.clamp(17 / c.z, 4, G.N * 1.7);
  cam.yaw = Math.PI / 4; cam.pitch = .62;
  V.active = true; sigT = 0; bar.hidden = false; if (btn) btn.classList.add('on');
  G.hover = -1;
  G.toast('🧊 3D mode! Drag to spin (or use the buttons on the right), pinch or scroll to zoom.', 'good');
  if (G.sfx) G.sfx('open');
};
V.exit = () => {
  if (!V.active) return;
  closePicker(); V.walkStop();
  V.active = false; cam.spin = false; if (bar) { bar.hidden = true; const s = bar.querySelector('[data-a=s]'); if (s) s.classList.remove('on'); }
  if (btn) btn.classList.remove('on');
  G.cam.x = (cam.tx - cam.tz) * G.HW; G.cam.y = (cam.tx + cam.tz - 1) * G.HH; G.cam.z = G.clamp(17 / cam.dist, G.minZoom(), 2.8); G.clampCam();
  if (G.sfx) G.sfx('close');
};
V.toggle = () => V.active ? V.exit() : V.enter();
G.on('ready', () => { btn = G.ui.topButton('🧊', '3D view (V)', V.toggle); });
G.on('showStart', () => V.exit());
G.on('newCity', () => { chunkFor = null; }); // a different map: start the chunks again
G.on('load', () => { chunkFor = null; });
G.on('key', e => {
  const k = e.key.toLowerCase();
  if (k === 'v' && !e.ctrlKey && !e.metaKey) { V.toggle(); return true; }
  if (V.active && 'qerf'.includes(k) && k.length === 1) return true; // handled in keyPan
  if (V.active && k === 'g') { if (walk.on) V.walkStop(); else V.walkStart(); return true; }
  if (walk.on && k === 'm') { openPicker(); return true; }
  if (walk.on && e.key === ' ') { e.preventDefault(); V.jump(); return true; }
  if (walk.on && e.key === 'Escape') { V.walkStop(); return true; }
  if (V.active && (e.key === '+' || e.key === '=')) { zoom(1 / 1.15); return true; }
  if (V.active && e.key === '-') { zoom(1.15); return true; }
  return false;
});

// ---------- pointer input while in 3D (caught before the flat-view handlers) ----------
const pointers = new Map(); let drag = null;
const isDragTool = () => { const T = G.TOOL[G.tool]; return T && T.drag; };
function use(tile, sx, sy, dragging) {
  if (!G.playing || tile < 0) return;
  if (G.ask('pointerTool', tile, sx, sy, dragging)) return;
  G.applyTool(tile, dragging);
}
function paintTo(tile, sx, sy) {
  if (tile < 0 || tile === drag.last) return;
  if (drag.last >= 0) G.gridLine(drag.last, tile, i => { if (i !== drag.last) use(i, sx, sy, true); }); else use(tile, sx, sy, true);
  drag.last = tile;
}
const mine = e => V.active && e.target === G.canvas;
const stop = e => { e.stopImmediatePropagation(); e.stopPropagation(); };
addEventListener('pointerdown', e => {
  if (!mine(e)) return; stop(e);
  G.canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    drag = { mode: 'two', d: Math.hypot(a.x - b.x, a.y - b.y) || 1, ang: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, dist: cam.dist };
    return;
  }
  if (pointers.size > 2) return;
  cam.spin = false;
  if (e.button === 1 || e.button === 2) { drag = walk.on ? { mode: 'look', x: e.clientX, y: e.clientY } : { mode: 'pan', x: e.clientX, y: e.clientY }; return; }
  const tile = pick3d(e.clientX, e.clientY);
  if (walk.on) { drag = { mode: 'pending', x: e.clientX, y: e.clientY, tile, look: true }; return; }
  if (e.shiftKey || G.tool === 'pan') { drag = { mode: 'orbit', x: e.clientX, y: e.clientY }; return; }
  if (isDragTool() && e.pointerType !== 'touch') { drag = { mode: 'paint', last: tile }; use(tile, e.clientX, e.clientY, false); return; }
  drag = { mode: 'pending', x: e.clientX, y: e.clientY, tile };
}, true);
addEventListener('pointermove', e => {
  if (!mine(e) && !(V.active && drag && pointers.has(e.pointerId))) return; stop(e);
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (e.pointerType !== 'touch') G.hover = pick3d(e.clientX, e.clientY);
  G.mouse = { x: e.clientX, y: e.clientY };
  if (!drag) return;
  if (drag.mode === 'two' && pointers.size >= 2 && !walk.on) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y) || 1, ang = Math.atan2(b.y - a.y, b.x - a.x), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    cam.dist = G.clamp(drag.dist * drag.d / d, 2.5, G.N * 1.7);
    cam.yaw -= ang - drag.ang; drag.ang = ang;
    const k = cam.dist / G.H * 1.6; move(-(mx - drag.mx) * k, (my - drag.my) * k / Math.max(.35, Math.sin(cam.pitch))); drag.mx = mx; drag.my = my;
    return;
  }
  if (drag.mode === 'look') {
    walk.yaw -= (e.clientX - drag.x) * .006; walk.pitch = G.clamp(walk.pitch - (e.clientY - drag.y) * .005, -PITCH, PITCH);
    drag.x = e.clientX; drag.y = e.clientY; return;
  }
  if (walk.on && drag.mode === 'two' && pointers.size >= 2) { // two fingers while walking: look around (and up and down) too
    const [a, b] = [...pointers.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    walk.yaw -= (mx - drag.mx) * .006; walk.pitch = G.clamp(walk.pitch - (my - drag.my) * .005, -PITCH, PITCH); drag.mx = mx; drag.my = my; return;
  }
  if (drag.mode === 'pan') { const k = cam.dist / G.H * 1.6; move(-(e.clientX - drag.x) * k, (e.clientY - drag.y) * k / Math.max(.35, Math.sin(cam.pitch))); drag.x = e.clientX; drag.y = e.clientY; return; }
  if (drag.mode === 'orbit') {
    cam.yaw -= (e.clientX - drag.x) * .008; cam.pitch = G.clamp(cam.pitch + (e.clientY - drag.y) * .006, .15, 1.5);
    drag.x = e.clientX; drag.y = e.clientY; return;
  }
  if (drag.mode === 'pending') {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 10) return;
    if (drag.look) { drag = { mode: 'look', x: drag.x, y: drag.y }; return; }
    if (isDragTool()) { const t0 = drag.tile; drag = { mode: 'paint', last: -1 }; paintTo(t0, e.clientX, e.clientY); }
    else { drag = { mode: 'orbit', x: drag.x, y: drag.y }; return; }
  }
  if (drag.mode === 'paint') paintTo(pick3d(e.clientX, e.clientY), e.clientX, e.clientY);
}, true);
function end(e) {
  if (!V.active || !pointers.has(e.pointerId)) return; stop(e);
  pointers.delete(e.pointerId);
  if (drag && drag.mode === 'pending' && e.type === 'pointerup') use(drag.tile, drag.x, drag.y, false);
  if (pointers.size === 0) drag = null; else if (drag && drag.mode === 'two') drag = null;
}
addEventListener('pointerup', end, true);
addEventListener('pointercancel', end, true);
addEventListener('wheel', e => { if (!mine(e)) return; stop(e); e.preventDefault(); if (walk.on) return; zoom(e.deltaY < 0 ? 1 / 1.12 : 1.12); }, { capture: true, passive: false });
})();
