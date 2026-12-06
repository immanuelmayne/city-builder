// City Builder renderer: camera, picking, drawing helpers (G.gfx) and the frame draw.
// Draw order is back-to-front by diagonal (gx + gy). Hooks:
//   G.ask('drawZone', t, x, y, gx, gy, i)  return true to draw a zone tile yourself
//   G.ask('drawGround', t, x, y, gx, gy, i) return true to draw a tile's ground yourself
//   G.filter('groundColor', rgb, t, i)      change grass colour (seasons, snow, desert...)
//   G.emit('drawTileAfter', t, x, y, gx, gy, i)  draw extra things on a tile (world coords)
//   G.emit('sprites', list)  push { gx, gy, h?, draw(x, y) } to be drawn in depth order (cars, people...)
//   G.emit('drawWorld', ctx)  after the map, world coords      G.emit('drawScreen', ctx)  screen coords, on top
//   G.filter('dayFactor', f)  0 = midnight, 1 = noon           G.filter('light', L)
(() => {
'use strict';
const cv = document.getElementById('c'), MAIN = cv.getContext('2d');
let ctx = MAIN; // the ground cache swaps this for its own canvas while it paints
G.canvas = cv; G.ctx = MAIN;
G.W = 0; G.H = 0; G.DPR = 1;
G.cam = { x: 0, y: 48 * 16, z: 1 };
G.time = 0;
// L brightness, NT night amount, W warm sunrise/sunset light, kr kg kb colour of the light, sx sy which way and how long
// shadows fall (screen pixels per pixel of height), sa how dark they are (0 at night)
G.light = { L: 1, NT: 0, night: false, f: 1, W: 0, kr: 1, kg: 1, kb: 1, hour: 14.5, sx: 0, sy: 0, sa: 0, gx: 0, gy: 0, el: 1 };
G.shakeAmt = 0;
G.shake = a => { G.shakeAmt = Math.max(G.shakeAmt, a); };

const { HW, HH } = G;
G.resize = () => {
  G.DPR = Math.min(2, window.devicePixelRatio || 1); G.W = innerWidth; G.H = innerHeight;
  cv.width = G.W * G.DPR | 0; cv.height = G.H * G.DPR | 0; cv.style.width = G.W + 'px'; cv.style.height = G.H + 'px';
  if (G.N) G.fitCam(); // a bigger window can raise the zoom floor
};
// tile centre in world coords (including elevation)
G.tileXY = i => { const x = i % G.N, y = (i / G.N) | 0, t = G.map[i]; return [(x - y) * HW, (x + y) * HH - (t ? t.h * G.EL : 0)]; };
G.s2w = (sx, sy) => ({ x: (sx - G.W / 2) / G.cam.z + G.cam.x, y: (sy - G.H / 2) / G.cam.z + G.cam.y });
G.w2s = (wx, wy) => ({ x: (wx - G.cam.x) * G.cam.z + G.W / 2, y: (wy - G.cam.y) * G.cam.z + G.H / 2 });
// screen point -> tile index (front-most tile whose raised diamond contains the point), or -1
G.pick = (sx, sy) => {
  const w = G.s2w(sx, sy), N = G.N;
  const fx = (w.x / HW + w.y / HH) / 2, fy = (w.y / HH - w.x / HW) / 2;
  const bx = Math.round(fx), by = Math.round(fy);
  let best = -1, bestS = -1;
  for (let d = -1; d <= 6; d++) for (let o = -1; o <= 1; o++) {
    const gx = bx + d + (o > 0 ? 1 : 0), gy = by + d + (o < 0 ? 1 : 0);
    if (gx < 0 || gy < 0 || gx >= N || gy >= N) continue;
    const t = G.map[gy * N + gx], cx = (gx - gy) * HW, cy = (gx + gy) * HH - t.h * G.EL;
    if (Math.abs(w.x - cx) / HW + Math.abs(w.y - cy) / HH <= 1.001 && gx + gy > bestS) { best = gy * N + gx; bestS = gx + gy; }
  }
  return best;
};
// keep the map on screen: you can't zoom out until it is a speck, or drag it away into the blue
G.minZoom = () => Math.max(.25, Math.min(1, .9 * Math.min((G.W || 900) / (2 * G.N * HW), (G.H || 700) / (2 * G.N * HH))));
G.clampCam = () => {
  const c = G.cam, N = G.N, z = c.z || 1;
  const mx = Math.max(0, N * HW - (G.W || 900) / (2 * z) * .6), my = Math.max(0, N * HH - (G.H || 700) / (2 * z) * .6), cy = (N - 1) * HH;
  c.x = G.clamp(c.x, -mx, mx); c.y = G.clamp(c.y, cy - my, cy + my);
};
// bring the saved / current zoom inside the allowed range (old saves could be zoomed out further than the floor)
G.fitCam = () => { G.cam.z = G.clamp(G.cam.z || 1, G.minZoom(), 2.8); G.clampCam(); };
G.zoomAt = (sx, sy, nz) => {
  nz = G.clamp(nz, G.minZoom(), 2.8); const a = G.s2w(sx, sy); G.cam.z = nz; const b = G.s2w(sx, sy);
  G.cam.x += a.x - b.x; G.cam.y += a.y - b.y; G.clampCam();
};
// a tile's position on screen, lifted by some pixels (3D mode replaces this)
G.tileScreen = (i, lift = 0) => { const [x, y] = G.tileXY(i); return G.w2s(x, y - lift); };
G.centerOn = i => { const [x, y] = G.tileXY(i); G.cam.x = x; G.cam.y = y; G.clampCam(); };

// ---------- drawing helpers ----------
function sh(c, m = 1) { // colour c in this moment's light (bluish at night, warm at sunrise and sunset)
  const l = G.light, k = m * l.L;
  return `rgb(${Math.min(255, c[0] * k * l.kr) | 0},${Math.min(255, c[1] * k * l.kg) | 0},${Math.min(255, c[2] * k * l.kb) | 0})`;
}
function poly(p, fill) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
const diamond = (x, y, f) => [x, y - HH * f, x + HW * f, y, x, y + HH * f, x - HW * f, y];
function box(x, y, f, h, c) {
  const hw = HW * f, hh = HH * f;
  if (G.far) { // zoomed far out: one shaded body + the roof (2 fills instead of 3)
    poly([x - hw, y, x, y + hh, x + hw, y, x + hw, y - h, x, y + hh - h, x - hw, y - h], sh(c, .78));
    poly([x, y - hh - h, x + hw, y - h, x, y + hh - h, x - hw, y - h], sh(c, 1.04));
    return;
  }
  poly([x - hw, y, x, y + hh, x, y + hh - h, x - hw, y - h], sh(c, .7));
  poly([x, y + hh, x + hw, y, x + hw, y - h, x, y + hh - h], sh(c, .86));
  poly([x, y - hh - h, x + hw, y - h, x, y + hh - h, x - hw, y - h], sh(c, 1.04));
}
function roof(x, y, f, h, rh, c) {
  const hw = HW * f * 1.1, hh = HH * f * 1.1, by = y - h;
  poly([x - hw, by, x, by + hh, x, by - rh], sh(c, .78));
  poly([x, by + hh, x + hw, by, x, by - rh], sh(c, 1));
}
function faceQuad(ax, ay, bx, by, u1, u2, h1, h2) {
  ctx.beginPath();
  ctx.moveTo(ax + (bx - ax) * u1, ay + (by - ay) * u1 - h1); ctx.lineTo(ax + (bx - ax) * u2, ay + (by - ay) * u2 - h1);
  ctx.lineTo(ax + (bx - ax) * u2, ay + (by - ay) * u2 - h2); ctx.lineTo(ax + (bx - ax) * u1, ay + (by - ay) * u1 - h2);
  ctx.fill();
}
function wins(x, y, f, h, base, fh, cols, seed, glass) {
  if (G.cam.z < .5) return;
  const hw = HW * f, hh = HH * f;
  const faces = [[x - hw, y, x, y + hh], [x, y + hh, x + hw, y]];
  const night = G.light.night, lit = night ? litShare(seed) : 1;
  // all windows of both faces go in one path and one fill (glass by day, only the lit ones at night: dark glass is
  // invisible against a dark wall): far fewer fill calls on big cities. At night some lights are warm lamps and a
  // few are cool TV / LED light, and fewer stay on late at night.
  for (let pass = 0; pass < (night ? 2 : 1); pass++) {
    ctx.beginPath();
    let any = false;
    for (let fi = 0; fi < 2; fi++) {
      const [ax, ay, bx, by] = faces[fi];
      for (let fl = 0; base + (fl + 1) * fh <= h - 1; fl++) {
        const h1 = base + fl * fh + fh * .3, h2 = base + fl * fh + fh * .8;
        for (let j = 0; j < cols; j++) {
          if (night) { const r = G.hsh(seed * 99, fl, j + fi * 7); if (r >= lit || (r < lit * .2) !== (pass === 1)) continue; }
          qp(ax, ay, bx, by, (j + .22) / cols, (j + .78) / cols, h1, h2); any = true;
        }
      }
    }
    if (any) { ctx.fillStyle = !night ? sh(glass, .8) : pass ? '#cfe2ff' : '#ffd877'; ctx.fill(); }
  }
}
// how many windows of a building have the light on at night (each building is a bit different)
function litShare(seed) {
  const h = G.light.hour, base = h >= 17 && h < 22 ? .62 : h >= 22 ? .42 : h < 5 ? .2 : .36;
  return base * (.55 + G.hsh(seed, 1, 1) * .9);
}
function stripe(x, y, f, h1, h2, c) {
  const hw = HW * f, hh = HH * f;
  ctx.fillStyle = sh(c, .75); faceQuad(x - hw, y, x, y + hh, 0, 1, h1, h2);
  ctx.fillStyle = sh(c, .92); faceQuad(x, y + hh, x + hw, y, 0, 1, h1, h2);
}
// ---- real-city details (all skipped when zoomed far out, so big cities stay fast) ----
const detail = () => !G.far && G.cam.z >= .6;
// add a quad on a wall face (a→b along the ground, u = 0..1 along it, h = height) to the current path
function qp(ax, ay, bx, by, u1, u2, h1, h2) {
  ctx.moveTo(ax + (bx - ax) * u1, ay + (by - ay) * u1 - h1); ctx.lineTo(ax + (bx - ax) * u2, ay + (by - ay) * u2 - h1);
  ctx.lineTo(ax + (bx - ax) * u2, ay + (by - ay) * u2 - h2); ctx.lineTo(ax + (bx - ax) * u1, ay + (by - ay) * u1 - h2); ctx.closePath();
}
// add a flat rectangle on a tile to the current path. u runs along the map's +x, v along +y, both -.5..+.5 from the
// tile middle (x, y); h lifts it up (e.g. onto a roof)
function uvRect(x, y, u0, v0, u1, v1, h = 0) {
  y -= h;
  ctx.moveTo(x + (u0 - v0) * HW, y + (u0 + v0) * HH); ctx.lineTo(x + (u1 - v0) * HW, y + (u1 + v0) * HH);
  ctx.lineTo(x + (u1 - v1) * HW, y + (u1 + v1) * HH); ctx.lineTo(x + (u0 - v1) * HW, y + (u0 + v1) * HH); ctx.closePath();
}
const uvx = (x, u, v) => x + (u - v) * HW, uvy = (y, u, v) => y + (u + v) * HH;
// both front faces of a box: [ax, ay, bx, by, shade]
const faces = (x, y, f) => [[x - HW * f, y, x, y + HH * f, .7], [x, y + HH * f, x + HW * f, y, .86]];
// add a thin line to the current path as a filled shape (much cheaper to paint than a stroke): straight up/down lines
// become rectangles, others a thin slanted strip w pixels tall
function bar(x0, y0, x1, y1, w = 1) {
  if (x0 === x1) { ctx.rect(x0 - w / 2, Math.min(y0, y1), w, Math.abs(y1 - y0)); return; }
  ctx.moveTo(x0, y0 - w / 2); ctx.lineTo(x1, y1 - w / 2); ctx.lineTo(x1, y1 + w / 2); ctx.lineTo(x0, y0 + w / 2); ctx.closePath();
}
// ---- shadows ----
// While a frame is drawn, buildings, trees, cars and people only write down where they stand. The next frame paints
// all those shadows with ONE fill under everything (one frame late, which you can't see). Overlapping shadows don't
// get darker, like real ones. By day they point away from the sun (long and soft in the morning and evening, short at
// midday); at night only a faint patch stays under each thing.
let SHN = [], SHP = [], inPass = false; // kind (0 building, 1 round blob), x, y, size, height; inPass: only while the 2D frame draws
function shadow(x, y, f, h = 10) { if (inPass && !G.far) SHN.push(0, x, y, f, h); } // building: diamond footprint f, h pixels tall
function blob(x, y, r, h) { if (inPass && !G.far) SHN.push(1, x, y, r, h); }         // tree, car or person: radius r, h tall
const DV = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // diamond corners: top, right, bottom, left (clockwise on screen)
function drawShadows() {
  const A = SHN; SHN = SHP; SHN.length = 0; SHP = A;
  if (!A.length || G.far) return;
  const l = G.light, day = l.sa > .005, dx = day ? l.sx : 0, dy = day ? l.sy : 0;
  // a diamond moved by (dx, dy) and swept: which corners of the start and the moved copy make the outline. Every
  // diamond has the same shape, so this is worked out once for all of them
  const pat = [];
  if (day) {
    const face = k => { const a = DV[k], b = DV[(k + 1) % 4], ex = (b[0] - a[0]) * HW, ey = (b[1] - a[1]) * HH; return ey * dx - ex * dy > 0; };
    for (let k = 0; k < 4; k++) {
      const fp = face((k + 3) % 4), fn = face(k);
      if (!fp && !fn) pat.push(k, 0); else if (fp && fn) pat.push(k, 1); else if (fn) pat.push(k, 0, k, 1); else pat.push(k, 1, k, 0);
    }
  }
  const dl = Math.hypot(dx, dy), rot = Math.atan2(dy, dx);
  ctx.beginPath();
  for (let k = 0; k < A.length; k += 5) {
    const x = A[k + 1], y = A[k + 2], s = A[k + 3], h = A[k + 4];
    if (A[k] === 0) {
      const hw = HW * (s + .06), hh = HH * (s + .06), ox = dx * h, oy = dy * h, yy = y + 1;
      if (!day) { ctx.moveTo(x, yy - hh); ctx.lineTo(x + hw, yy); ctx.lineTo(x, yy + hh); ctx.lineTo(x - hw, yy); ctx.closePath(); continue; }
      for (let q = 0; q < pat.length; q += 2) {
        const c = DV[pat[q]], m = pat[q + 1], px = x + c[0] * hw + ox * m, py = yy + c[1] * hh + oy * m;
        if (q) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.closePath();
    } else {
      const L = dl * h, rx = s + L * .5, cx = x + dx * h * .5, cy = y + dy * h * .5;
      ctx.moveTo(cx + rx * Math.cos(rot), cy + rx * Math.sin(rot)); ctx.ellipse(cx, cy, rx, s * .5, rot, 0, 6.2832);
    }
  }
  ctx.fillStyle = `rgba(14,20,40,${day ? l.sa : .12})`; ctx.fill();
}
// balcony slabs / floor ledges on both front faces, one per floor
function ledges(x, y, f, h, base, fh, c) {
  if (!detail()) return;
  ctx.beginPath();
  for (const [ax, ay, bx, by] of faces(x, y, f))
    for (let fl = 1; base + fl * fh < h - 2; fl++) { const h1 = base + fl * fh - .4; qp(ax, ay, bx, by, .06, .94, h1, h1 + 2); }
  ctx.fillStyle = sh(c, .9); ctx.fill();
}
// little things on a flat roof: water tank, air-conditioning boxes or an aerial (picked by the seed)
function rooftop(x, y, f, h, seed, kinds = 3) {
  if (!detail()) return;
  const r = G.hsh(seed, 5, 9) * kinds, ty = y - h, hw = f * .5;
  if (r < 1) { // water tank on legs
    const px = uvx(x, -hw * .4, -hw * .3), py = uvy(ty, -hw * .4, -hw * .3);
    ctx.fillStyle = sh([140, 105, 76]); ctx.beginPath(); ctx.rect(px - 3.4, py - 4, .8, 4); ctx.rect(px + 2.6, py - 4, .8, 4); ctx.moveTo(px - 4, py - 4); ctx.lineTo(px - 4, py - 10); ctx.lineTo(px, py - 13);
    ctx.lineTo(px + 4, py - 10); ctx.lineTo(px + 4, py - 4); ctx.fill();
  } else if (r < 2) { // air-conditioning units
    const u = [[hw * .35, -hw * .2, .12], [-hw * .3, hw * .25, .1]]; // two boxes, drawn with one fill for sides and one for tops
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath();
      for (const [a, b, f] of u) {
        const px = uvx(x, a, b), py = uvy(ty, a, b), w = HW * f, d = HH * f, h = 3;
        if (pass) { ctx.moveTo(px, py - d - h); ctx.lineTo(px + w, py - h); ctx.lineTo(px, py + d - h); ctx.lineTo(px - w, py - h); }
        else { ctx.moveTo(px - w, py); ctx.lineTo(px, py + d); ctx.lineTo(px + w, py); ctx.lineTo(px + w, py - h); ctx.lineTo(px, py + d - h); ctx.lineTo(px - w, py - h); }
        ctx.closePath();
      }
      ctx.fillStyle = sh([200, 202, 208], pass ? 1.04 : .78); ctx.fill();
    }
  } else { // aerial
    const px = uvx(x, hw * .3, hw * .3), py = uvy(ty, hw * .3, hw * .3);
    ctx.beginPath(); ctx.rect(px - .45, py - 12, .9, 12); ctx.rect(px - 3, py - 9.4, 6, .8); ctx.rect(px - 2, py - 6.4, 4, .8);
    ctx.fillStyle = sh([110, 110, 115]); ctx.fill();
  }
}
// Trees come in kinds: 0 round leafy tree, 1 pine, 2 palm (by beaches), 3 bush. Without a kind the seed picks round or pine.
const TREE_GREEN = [[52, 128, 58], [72, 146, 60], [88, 140, 52], [60, 120, 70]];
function circ(cx, cy, r) { ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, 6.2832); }
function tree(x, y, s, seed, tint, kind) {
  if (kind === undefined) kind = G.hsh(seed, 4, 4) < .28 ? 1 : 0;
  const g = G.filter('treeColor', tint || (kind === 1 ? [40, 112, 66] : kind === 2 ? [64, 152, 72] : TREE_GREEN[(G.hsh(seed, 1, 2) * 4) | 0]), seed);
  if (MAIN.globalAlpha === 0) { G.emit('treeDrawn', x, y, s, seed); return; } // the World feature draws this one (cactus, pine...)
  if (G.far) { // zoomed far out: a single blob
    ctx.fillStyle = sh(g, .95); ctx.beginPath();
    if (kind === 1) { ctx.moveTo(x - 5 * s, y - 3 * s); ctx.lineTo(x + 5 * s, y - 3 * s); ctx.lineTo(x, y - 16 * s); } else circ(x, y - (kind === 3 ? 3 : 8) * s, (kind === 3 ? 3.5 : 5.5) * s);
    ctx.fill(); return;
  }
  blob(x, y, (kind === 3 ? 3 : 4.2) * s, (kind === 3 ? 4 : kind === 2 ? 16 : 13) * s);
  if (kind === 1) { // pine: three layers, the sunny right half lighter
    ctx.fillStyle = sh([95, 68, 45]); ctx.fillRect(x - .8 * s, y - 4 * s, 1.6 * s, 4 * s);
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const by = y - 3 * s - k * 3.8 * s, w = (5.2 - k * 1.3) * s, ty = by - 6.5 * s;
        if (pass) { ctx.moveTo(x, ty); ctx.lineTo(x + w, by); ctx.lineTo(x + w * .1, by); } else { ctx.moveTo(x - w, by); ctx.lineTo(x + w, by); ctx.lineTo(x, ty); }
        ctx.closePath();
      }
      ctx.fillStyle = sh(g, pass ? 1.05 : .78); ctx.fill();
    }
  } else if (kind === 2) { // palm: a bent trunk and long leaves
    const lean = (G.hsh(seed, 2, 7) - .5) * 6 * s, tx = x + lean, ty = y - 15 * s;
    ctx.beginPath();
    for (let k = 0; k < 4; k++) { const a = k / 4, b = (k + 1) / 4; bar(x + lean * a * a, y - 15 * s * a, x + lean * b * b, y - 15 * s * b, 1.7 * s); }
    ctx.fillStyle = sh([150, 112, 72]); ctx.fill();
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * 6.2832 + seed, cx = tx + Math.cos(a) * 4 * s, cy = ty + Math.sin(a) * 1.8 * s + 1.2 * s;
      ctx.moveTo(cx + 4.6 * s * Math.cos(a), cy + 4.6 * s * Math.sin(a)); ctx.ellipse(cx, cy, 4.6 * s, 1.2 * s, a, 0, 6.2832);
    }
    ctx.fillStyle = sh(g, .95); ctx.fill();
  } else if (kind === 3) { // bush
    ctx.fillStyle = sh(g, .8); ctx.beginPath(); circ(x - 1.6 * s, y - 2.4 * s, 2.6 * s); circ(x + 1.8 * s, y - 2.2 * s, 2.4 * s); circ(x, y - 3.6 * s, 2.6 * s); ctx.fill();
    ctx.fillStyle = sh(g, 1.06); ctx.beginPath(); circ(x - .6 * s, y - 4.4 * s, 1.5 * s); ctx.fill();
  } else { // round leafy tree: a few clumps of leaves, lit from the upper left
    ctx.fillStyle = sh([105, 74, 48]); ctx.fillRect(x - .9 * s, y - 6 * s, 1.8 * s, 6 * s);
    ctx.fillStyle = sh(g, .82); ctx.beginPath(); circ(x, y - 9.4 * s, 5 * s); circ(x - 3 * s, y - 7.4 * s, 3.4 * s); circ(x + 3.2 * s, y - 7.8 * s, 3.3 * s); ctx.fill();
    ctx.fillStyle = sh(g, 1.08); ctx.beginPath(); circ(x - 1.4 * s, y - 11.2 * s, 3 * s); circ(x + 1.8 * s, y - 10 * s, 1.9 * s); ctx.fill();
  }
  G.emit('treeDrawn', x, y, s, seed);
}
function smoke(x, y, seed, n = 4) {
  if (G.far) return;
  ctx.fillStyle = G.light.night ? '#8a8f9c' : '#e4e4e4';
  for (let k = 0; k < n; k++) {
    const p = (G.time * .35 + k / n + seed) % 1;
    ctx.globalAlpha = .5 * (1 - p);
    ctx.beginPath(); ctx.arc(x + p * 14 + Math.sin(p * 6 + seed * 9) * 2, y - p * 34, 2.5 + p * 6, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function flames(x, y) {
  for (let k = 0; k < 6; k++) {
    const p = (G.time * 1.6 + k / 6) % 1;
    ctx.globalAlpha = 1 - p; ctx.fillStyle = k % 2 ? '#ffc02a' : '#ff5a1f';
    ctx.beginPath(); ctx.arc(x + Math.sin(k * 2.3 + G.time * 5) * 9, y - 8 - p * 32, 8 * (1 - p) + 2, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1; smoke(x, y - 40, .3, 5);
}
function outline(d, stroke, fill, lw) {
  ctx.beginPath(); ctx.moveTo(d[0], d[1]); for (let k = 2; k < d.length; k += 2) ctx.lineTo(d[k], d[k + 1]); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
}
function icon(x, y, text, bg = 'rgba(200,30,30,.85)') {
  ctx.font = '13px sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(x, y - 5, 8, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(text, x, y);
}
G.gfx = { ctx, sh, poly, diamond, box, roof, faceQuad, wins, stripe, tree, smoke, flames, outline, icon, uvRect, shadow, blob, ledges, rooftop };

// ---------- floating "+$" text ----------
let floaters = [];
G.floatText = (i, text, color = '#7dff9b') => { if (floaters.length < 50) floaters.push({ i, text, color, t: 0 }); };
G.on('newCity', () => { floaters = []; });
// coins flying from a tile up into the money counter (screen space)
let coins = [];
G.coinTo = i => { if (coins.length < 40) coins.push({ i, t: -Math.random() * .5 }); };
G.on('newCity', () => { coins = []; });
function drawCoins(dt) {
  if (!coins.length) return;
  const r = document.getElementById('money').getBoundingClientRect(), tx = r.left + r.width / 2, ty = r.top + r.height / 2;
  ctx.font = '18px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  coins = coins.filter(c => {
    c.t += dt; if (c.t < 0) return true; if (c.t > 1 || c.i >= G.N * G.N) return false;
    const s = G.tileScreen(c.i, 30), e = c.t * c.t * (3 - 2 * c.t);
    ctx.globalAlpha = c.t > .85 ? (1 - c.t) / .15 : 1;
    ctx.fillText('🪙', s.x + (tx - s.x) * e, s.y + (ty - s.y) * e - Math.sin(e * Math.PI) * 80);
    return true;
  });
  ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic';
}
function drawFloaters(dt) { // screen coords
  if (!floaters.length) return;
  ctx.font = `bold ${Math.round(13 * G.clamp(G.cam.z, .7, 1.6))}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.7)';
  floaters = floaters.filter(f => {
    f.t += dt; if (f.t > 1.6 || f.i >= G.N * G.N) return false;
    const p = G.tileScreen(f.i, 30), x = p.x, y = p.y - f.t * 28 * G.clamp(G.cam.z, .7, 1.6);
    ctx.globalAlpha = Math.min(1, (1.6 - f.t) * 2);
    ctx.strokeText(f.text, x, y); ctx.fillStyle = f.color; ctx.fillText(f.text, x, y);
    return true;
  });
  ctx.globalAlpha = 1;
}

// ---------- tiles ----------
const ZONE_TINT = { R: [120, 210, 110], C: [110, 160, 240], I: [230, 195, 80] };
const WALLS = [[240, 232, 214], [222, 200, 172], [205, 214, 226], [236, 214, 200]];
const ROOFS = [[196, 72, 60], [122, 84, 62], [72, 96, 150], [170, 112, 58], [80, 120, 90]];
G.ZONE_TINT = ZONE_TINT;

// Every lot looks a bit different: the tile's own seed picks sizes, heights, roofs and details, so it never flickers.
const SIGNS = [[220, 60, 60], [40, 150, 90], [60, 110, 210], [240, 160, 30], [170, 70, 190]];
function fence(x, y, c, skip) { // low garden fence along the two front edges (not across the driveway side)
  if (!detail()) return;
  ctx.beginPath();
  const L = [x - HW * .94, y], B = [x, y + HH * .94], Rr = [x + HW * .94, y];
  for (const [P, Q] of skip === 2 ? [[B, Rr]] : skip === 0 ? [[L, B]] : [[L, B], [B, Rr]]) {
    bar(P[0], P[1] - 3, Q[0], Q[1] - 3);
    for (let k = 0; k <= 6; k++) { const f = k / 6; ctx.rect(P[0] + (Q[0] - P[0]) * f - .5, P[1] + (Q[1] - P[1]) * f - 4, 1, 4); }
  }
  ctx.fillStyle = sh(c); ctx.fill();
}
// a grey driveway from the house to the nearest road (painted in the ground picture), sometimes with the family car on it
const DRIVE = [[.12, .12, .5, .32], [-.5, .12, -.12, .32], [.12, .12, .32, .5], [.12, -.5, .32, -.12]];
function driveSide(i) { const c = G.roadLinks(i); return c[0] ? 0 : c[2] ? 2 : c[1] ? 1 : c[3] ? 3 : -1; } // -> 0..3, or -1
function parkedCar(x, y, i, seed) { // -> the driveway side, or -1
  if (!detail()) return -1;
  const k = driveSide(i);
  if (k >= 0 && G.hsh(seed, 8, 1) < .55) {
    const R = DRIVE[k], u = (R[0] + R[2]) / 2, v = (R[1] + R[3]) / 2;
    carShape(uvx(x, u, v), uvy(y, u, v), k < 2 ? 1 : 0, k < 2 ? 0 : 1, CAR_COLORS[(G.hsh(seed, 8, 2) * CAR_COLORS.length) | 0], 0, false);
  }
  return k;
}
// shop awning: stripes of colour and white over the shop windows
function awning(x, y, f, h1, h2, c) {
  for (let fi = 0; fi < 2; fi++) {
    const [ax, ay, bx, by, m] = faces(x, y, f)[fi];
    ctx.fillStyle = sh(c, m); faceQuad(ax, ay, bx, by, 0, 1, h1, h2);
    if (!detail()) continue;
    ctx.beginPath(); for (let k = 0; k < 8; k += 2) qp(ax, ay, bx, by, k / 8, (k + 1) / 8, h1, h2);
    ctx.fillStyle = sh([245, 245, 240], m); ctx.fill();
  }
}
// a sign board standing on the front edge of the roof
function sign(x, y, f, h, c) {
  if (!detail()) return;
  const [, , , , m] = faces(x, y, f)[1], ax = x, ay = y + HH * f, bx = x + HW * f, by = y;
  ctx.fillStyle = sh(c, m); faceQuad(ax, ay, bx, by, .2, .8, h, h + 5);
  ctx.fillStyle = sh([250, 250, 250]); faceQuad(ax, ay, bx, by, .3, .7, h + 1.8, h + 3.2);
}
// dark loading-bay doors along the bottom of a factory's right face
function bays(x, y, f, n, hd) {
  if (!detail()) return;
  ctx.beginPath(); for (let k = 0; k < n; k++) qp(x, y + HH * f, x + HW * f, y, (k + .2) / n, (k + .8) / n, 0, hd);
  ctx.fillStyle = sh([70, 72, 80]); ctx.fill();
}
function parking(x, y, u0, v0, u1, v1, n) { // white parking lines (in the ground picture)
  ctx.beginPath();
  for (let k = 0; k <= n; k++) { const u = u0 + (u1 - u0) * k / n; bar(uvx(x, u, v0), uvy(y, u, v0), uvx(x, u, v1), uvy(y, u, v1), .8); }
  ctx.fillStyle = sh([235, 235, 230]); ctx.fill();
}
function tank(x, y, r, hgt, c) { // round storage tank
  ctx.fillStyle = sh(c, .82); ctx.fillRect(x - r, y - hgt, r * 2, hgt);
  ctx.beginPath(); ctx.ellipse(x, y, r, r * .5, 0, 0, Math.PI); ctx.fill();
  ctx.fillStyle = sh(c, 1.05); ctx.beginPath(); ctx.ellipse(x, y - hgt, r, r * .5, 0, 0, 7); ctx.fill();
}

function drawZone(t, x, y, gx, gy, i) {
  const v = t.v, seed = gx * 131 + gy, r1 = G.hsh(seed, 3, 1), r2 = G.hsh(seed, 3, 2);
  if (i === undefined) i = gy * G.N + gx;
  if (t.b === 'R') {
    if (t.lvl === 1) { // house with a garden, fence and driveway
      const w = WALLS[(v * 4) | 0], r = ROOFS[(v * 5) | 0], f = .46 + r1 * .1, h = 8 + ((r2 * 4) | 0);
      fence(x, y, r2 < .5 ? [250, 250, 245] : [150, 110, 75], parkedCar(x, y, i, seed));
      tree(x + 13, y - 3, .8, seed);
      if (r2 > .6 && detail()) tree(x - 15, y + 3, .55, seed + 5);
      shadow(x - 2, y + 2, f, h + 6);
      box(x - 2, y + 2, f, h, w); wins(x - 2, y + 2, f, h, 0, h, 2, seed, [80, 110, 150]);
      if (detail()) box(x - 2 + HW * f * .25, y + 2 - h - 2, .07, 8, [150, 80, 70]); // chimney
      roof(x - 2, y + 2, f, h, 10, r);
    } else if (t.lvl === 2) {
      const w = WALLS[(v * 4) | 0], r = ROOFS[(v * 5) | 0];
      shadow(x, y, .68, r1 < .5 ? 27 : 26);
      if (r1 < .5) { // town house with a pointed roof
        box(x, y, .68, 20, w); wins(x, y, .68, 20, 0, 10, 2, seed, [80, 110, 150]); roof(x, y, .68, 20, 13, r);
      } else { // small flat-roofed apartments with balconies
        const h = 24 + ((r2 * 4) | 0);
        box(x, y, .7, h, w); wins(x, y, .7, h, 0, 8, 3, seed, [80, 110, 150]); ledges(x, y, .7, h, 0, 8, w);
        stripe(x, y, .7, h - 1.5, h, [150, 150, 150]); rooftop(x, y, .7, h, seed, 2);
      }
    } else if (t.lvl >= 3) { // apartment tower: balconies on every floor, things on the roof
      const c = [[200, 190, 175], [180, 150, 130], [170, 185, 200], [215, 205, 190]][(v * 4) | 0];
      const f = .7 + r1 * .06, h = 38 + ((r2 * 18) | 0);
      shadow(x, y, f, h);
      box(x, y, f, h, c); wins(x, y, f, h, 0, 9, 3, seed, [70, 100, 140]); ledges(x, y, f, h, 0, 9, c);
      stripe(x, y, f, h - 2, h, [140, 140, 140]); rooftop(x, y, f, h, seed);
    }
  } else if (t.b === 'C') {
    if (t.lvl === 1) { // shop: awning and a sign, or a smaller shop with its own car park
      const c = [[230, 220, 200], [220, 190, 160], [200, 220, 230]][(v * 3) | 0], sc = SIGNS[(r2 * SIGNS.length) | 0];
      if (r1 < .4) {
        shadow(x - 3, y - 3, .58, 14);
        box(x - 3, y - 3, .58, 13, c); wins(x - 3, y - 3, .58, 9, 0, 9, 2, seed, [120, 170, 210]);
        awning(x - 3, y - 3, .58, 9, 12, sc); sign(x - 3, y - 3, .58, 13, sc);
        if (detail() && G.cam.z >= .9) for (const u of r2 < .5 ? [-.27] : [-.27, .13]) carShape(uvx(x, u, .3), uvy(y, u, .3), 0, 1, CAR_COLORS[(G.hsh(seed, u * 9 | 0, 8) * CAR_COLORS.length) | 0], 0, false);
      } else {
        shadow(x, y, .78, 14);
        box(x, y, .78, 13, c); wins(x, y, .78, 9, 0, 9, 2, seed, [120, 170, 210]);
        awning(x, y, .78, 9, 12, sc); sign(x, y, .78, 13, sc); rooftop(x, y, .78, 13, seed, 2);
      }
    } else if (t.lvl === 2) { // office block
      const c = [[110, 150, 200], [150, 160, 175], [90, 170, 175], [175, 165, 150]][(v * 4) | 0], h = 26 + ((r2 * 12) | 0);
      shadow(x, y, .74, h);
      box(x, y, .74, h, c); wins(x, y, .74, h, 0, 7.5, r1 < .5 ? 3 : 4, seed, [190, 225, 250]);
      stripe(x, y, .74, 0, 5, [70, 80, 95]); // dark glass shop floor
      rooftop(x, y, .74, h, seed, 2);
    } else if (t.lvl >= 3) { // skyscraper: taller where land is worth more (downtown)
      const c = [[90, 130, 190], [120, 135, 160], [70, 150, 160]][(v * 3) | 0];
      const val = G.des ? G.des[i] || 0 : .5, h = 52 + ((val * 30 + r2 * 10) | 0);
      shadow(x, y, .7, h + 8);
      if (r1 < .4) { // stepped tower with a mast
        box(x, y, .66, h, c); wins(x, y, .66, h, 0, 7.5, 3, seed, [190, 225, 250]);
        box(x, y - h, .44, 14, c); wins(x, y - h, .44, 14, 0, 7, 2, seed + 3, [190, 225, 250]);
        ctx.strokeStyle = sh([200, 200, 200]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x, y - h - 17); ctx.lineTo(x, y - h - 32); ctx.stroke();
        if (G.light.night || (G.time % 1.4) < .7) { ctx.fillStyle = '#ff3b3b'; ctx.beginPath(); ctx.arc(x, y - h - 32, 1.6, 0, 7); ctx.fill(); }
      } else if (r1 < .75) { // glass slab with lots of windows and a roof crown
        box(x, y, .7, h, c); wins(x, y, .7, h, 0, 6.5, 4, seed, [200, 232, 252]);
        stripe(x, y, .7, h - 3, h, [220, 225, 235]); rooftop(x, y, .7, h, seed, 2);
      } else { // wide base with a slim tower on top
        box(x, y, .8, 18, [170, 175, 185]); wins(x, y, .8, 18, 0, 6, 4, seed, [190, 225, 250]);
        box(x, y - 18, .52, h - 18, c); wins(x, y - 18, .52, h - 18, 0, 7.5, 2, seed + 1, [190, 225, 250]);
        rooftop(x, y, .52, h, seed + 2, 3);
      }
    }
  } else if (t.b === 'I') {
    if (t.lvl === 1) { // warehouse with loading doors
      const f = .74 + r1 * .08;
      shadow(x, y, f, 15);
      box(x, y, f, 10, [160 + r2 * 30 | 0, 120, 90]); bays(x, y, f, 3, 6); roof(x, y, f, 10, 9, [110, 110, 120]);
    } else if (t.lvl === 2) {
      shadow(x, y, .8, 18);
      box(x, y, .8, 16, [175, 160, 130]); bays(x, y, .8, 3, 8); stripe(x, y, .8, 11, 13, [200, 150, 40]);
      box(x + 8, y - 16, .14, 18, [150, 80, 70]); smoke(x + 8, y - 36, v);
      if (r1 < .5 && detail()) box(x - 8, y - 12, .16, 3, [160, 165, 170]); // roof vent
    } else if (t.lvl >= 3) {
      shadow(x, y, .86, 22);
      if (r1 < .4) { // tanks beside a smaller hall
        box(x - 4, y - 2, .66, 20, [150, 155, 160]); bays(x - 4, y - 2, .66, 2, 9); stripe(x - 4, y - 2, .66, 14, 16, [230, 180, 40]);
        tank(uvx(x, .32, .3), uvy(y, .32, .3), 6, 12, [215, 215, 210]);
        box(x - 10, y - 22, .14, 24, [160, 90, 70]); smoke(x - 10, y - 48, v);
      } else {
        box(x, y, .86, 20, [150, 155, 160]); bays(x, y, .86, 3, 9); stripe(x, y, .86, 14, 16, [230, 180, 40]);
        box(x - 7, y - 20, .14, 24, [160, 90, 70]); box(x + 7, y - 20, .14, 24, [160, 90, 70]);
        smoke(x - 7, y - 46, v); smoke(x + 7, y - 46, v + .5);
      }
    }
  }
}

// built-in building art
const B = G.buildings;
// park: mown lawn stripes, a sandy path round a lawn or a little pond, flower beds (flat, in the ground picture);
// trees, bushes, a bench and a lamp standing up
B.park.flat = (t, x, y, gx, gy) => {
  const seed = gx * 131 + gy;
  ctx.beginPath(); uvRect(x, y, -.46, -.3, .46, -.16); uvRect(x, y, -.46, .1, .46, .24); ctx.fillStyle = sh([116, 196, 96]); ctx.fill();
  ctx.fillStyle = sh([206, 194, 152]); ctx.beginPath(); ctx.ellipse(x, y, 13, 6.5, 0, 0, 7); ctx.fill();
  const pond = G.hsh(seed, 6, 6) < .4;
  ctx.fillStyle = pond ? sh([70, 150, 205]) : sh([116, 196, 96]); ctx.beginPath(); ctx.ellipse(x, y, 8, 4, 0, 0, 7); ctx.fill();
  if (pond) { ctx.fillStyle = sh([150, 205, 235]); ctx.beginPath(); ctx.ellipse(x - 1.5, y - .8, 4, 1.4, 0, 0, 7); ctx.fill(); }
  for (let k = 0; k < 12; k++) { const a = k / 12 * 6.2832 + seed; GD.fl[(G.hsh(seed, k, 44) * 4) | 0].push(x + Math.cos(a) * 16.5, y + Math.sin(a) * 8.3); }
  flushDeco();
};
B.park.draw = (t, x, y, gx, gy) => {
  const seed = gx * 131 + gy;
  tree(x - 12, y - 3, .9, seed, undefined, 0); tree(x + 12, y - 2, .8, seed + 1); tree(x - 2, y + 9, .75, seed + 2, undefined, 0);
  if (detail()) {
    tree(x + 7, y + 8, .7, seed + 3, undefined, 3); tree(x - 18, y + 3, .65, seed + 4, undefined, 3);
    ctx.beginPath(); bar(x + 6, y - 7.5, x + 12, y - 4.5, 1.6); ctx.rect(x + 6.3, y - 7, .7, 2); ctx.rect(x + 11.2, y - 4, .7, 2); // bench
    ctx.fillStyle = sh([140, 98, 62]); ctx.fill();
  }
  if (G.light.night) { ctx.fillStyle = 'rgba(255,220,130,.22)'; ctx.beginPath(); ctx.ellipse(x + 4, y, 10, 5, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.arc(x + 4, y - 14, 2, 0, 7); ctx.fill(); }
  ctx.fillStyle = sh([90, 90, 90]); ctx.fillRect(x + 3.5, y - 13, 1, 13);
};
B.park.ground = [104, 184, 86];
// power plant: two big cooling towers puffing white steam, a turbine hall and a red-and-white chimney on a gravel yard
B.power.flat = (t, x, y) => { poly(diamond(x, y, .92), sh([170, 166, 156])); };
function coolingTower(cx, cy, r, hgt, seed) {
  const top = cy - hgt, w = r * .62, wt = r * .72;
  const side = (s) => { // one half of the curved tower (s = -1 left, +1 right)
    ctx.beginPath(); ctx.moveTo(cx, cy + r * .36); ctx.lineTo(cx + s * r, cy); ctx.quadraticCurveTo(cx + s * w * .78, cy - hgt * .55, cx + s * wt, top); ctx.lineTo(cx, top); ctx.closePath();
  };
  side(-1); ctx.fillStyle = sh([206, 204, 198], .8); ctx.fill();
  side(1); ctx.fillStyle = sh([226, 224, 218], 1); ctx.fill();
  ctx.fillStyle = sh([92, 92, 96]); ctx.beginPath(); ctx.ellipse(cx, top, wt, wt * .36, 0, 0, 7); ctx.fill();
  steam(cx, top - 2, r, seed);
}
function steam(x, y, r, seed) { // big soft white clouds of steam rising and drifting
  if (G.far) return;
  ctx.fillStyle = G.light.night ? 'rgba(150,158,178,.5)' : 'rgba(250,250,252,.75)';
  ctx.beginPath();
  for (let k = 0; k < 5; k++) { const p = (G.time * .18 + k / 5 + seed) % 1, rr = r * (.55 + p * 1.1); circ(x + p * 16 + Math.sin(p * 5 + seed * 9) * 2, y - p * 34, rr * (1 - p * .35)); }
  ctx.globalAlpha = .9; ctx.fill(); ctx.globalAlpha = 1;
}
B.power.draw = (t, x, y, gx, gy) => {
  const seed = gx * .1 + gy * .07;
  shadow(x - 6, y - 4, .6, 26);
  coolingTower(uvx(x, -.32, -.08), uvy(y, -.32, -.08), 9, 28, seed);
  coolingTower(uvx(x, .02, -.34), uvy(y, .02, -.34), 8, 25, seed + .5);
  box(x + 9, y + 5, .4, 13, [150, 154, 164]); stripe(x + 9, y + 5, .4, 9, 11, [240, 200, 40]); // turbine hall
  if (detail()) bays(x + 9, y + 5, .4, 2, 6);
  const cx = uvx(x, .38, -.1), cy = uvy(y, .38, -.1); // chimney with red and white bands
  ctx.fillStyle = sh([236, 236, 236]); ctx.fillRect(cx - 1.8, cy - 38, 3.6, 38);
  ctx.fillStyle = sh([200, 50, 45]); ctx.beginPath(); for (let k = 0; k < 4; k++) ctx.rect(cx - 1.8, cy - 38 + k * 9.5, 3.6, 4.5); ctx.fill();
  if (G.light.night || (G.time % 1.6) < .8) { ctx.fillStyle = '#ff3b3b'; ctx.fillRect(cx - 1, cy - 40, 2, 2); }
  smoke(cx, cy - 40, seed, 3);
};
B.water.draw = (t, x, y) => {
  ctx.strokeStyle = sh([120, 120, 130]); ctx.lineWidth = 1.6; ctx.beginPath();
  ctx.moveTo(x - 9, y + 2); ctx.lineTo(x - 6, y - 22); ctx.moveTo(x + 9, y + 2); ctx.lineTo(x + 6, y - 22);
  ctx.moveTo(x, y + 6); ctx.lineTo(x, y - 22); ctx.moveTo(x - 8, y - 8); ctx.lineTo(x + 8, y - 8); ctx.stroke();
  ctx.fillStyle = sh([90, 160, 225], .85); ctx.fillRect(x - 11, y - 38, 22, 15);
  ctx.beginPath(); ctx.ellipse(x, y - 23, 11, 4, 0, 0, Math.PI); ctx.fill();
  ctx.fillStyle = sh([120, 190, 245], 1.05); ctx.beginPath(); ctx.ellipse(x, y - 38, 11, 4, 0, 0, 7); ctx.fill();
  ctx.fillStyle = sh([240, 240, 255]); ctx.font = 'bold 7px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('H₂O', x, y - 27);
};
// police station: blue and white, a car park in front with a police car (its lights flash at night)
B.police.flat = (t, x, y) => { ctx.beginPath(); uvRect(x, y, .1, -.46, .47, .46); ctx.fillStyle = sh([150, 150, 154]); ctx.fill(); parking(x, y, .12, -.44, .45, .1, 2); };
B.police.draw = (t, x, y, gx, gy) => {
  shadow(x - 4, y - 2, .6, 18);
  box(x - 4, y - 2, .6, 16, [70, 105, 200]); stripe(x - 4, y - 2, .6, 10, 12, [240, 240, 250]); wins(x - 4, y - 2, .6, 9, 0, 9, 2, gx * 131 + gy, [200, 220, 250]);
  const px = uvx(x, .3, .28), py = uvy(y, .3, .28);
  if (detail()) carShape(px, py, 0, 1, [245, 245, 248], 0, false);
  const on = (G.time * 2 % 1) < .5;
  ctx.fillStyle = on ? '#ff3030' : '#3060ff'; ctx.fillRect(x - 7, y - 22, 6, 3);
  if (detail()) { ctx.fillStyle = on ? '#3060ff' : '#ff3030'; ctx.fillRect(px - 1.5, py - 7.6, 3, 1.6); }
};
// fire station: two big garage doors, a fire engine parked out front and a tall hose tower
B.fire.flat = (t, x, y) => { ctx.beginPath(); uvRect(x, y, -.4, .12, .4, .48); ctx.fillStyle = sh([176, 174, 168]); ctx.fill(); };
B.fire.draw = (t, x, y, gx, gy) => {
  const bx = x - 1, by = y - 4.3;
  shadow(bx, by, .6, 18);
  box(bx - 9, by - 3, .22, 30, [190, 55, 45]); // hose tower at the back
  box(bx, by, .6, 16, [205, 60, 50]);
  ctx.beginPath(); for (const [u1, u2] of [[.08, .44], [.56, .92]]) qp(bx - HW * .6, by, bx, by + HH * .6, u1, u2, 0, 10); // garage doors
  ctx.fillStyle = sh([70, 36, 34]); ctx.fill();
  if (detail()) { ctx.beginPath(); for (const [u1, u2] of [[.08, .44], [.56, .92]]) for (let k = 1; k < 4; k++) qp(bx - HW * .6, by, bx, by + HH * .6, u1, u2, k * 2.5 - .3, k * 2.5 + .3); ctx.fillStyle = sh([150, 90, 80]); ctx.fill(); }
  wins(bx, by, .6, 16, 10, 6, 2, gx * 131 + gy, [250, 230, 200]);
  if (detail()) carShape(uvx(x, -.17, .34), uvy(y, -.17, .34), 0, 1, [214, 36, 34], 3, false);
};
// school: brick building with a pointed roof, a playground with a ball court in front, and a flag
B.school.flat = (t, x, y) => {
  ctx.beginPath(); uvRect(x, y, -.46, .1, .46, .47); ctx.fillStyle = sh([150, 152, 160]); ctx.fill();
  if (!detail()) return;
  ctx.beginPath(); uvRect(x, y, -.4, .22, .16, .44); ctx.fillStyle = sh([206, 96, 70]); ctx.fill(); // ball court
  ctx.beginPath(); for (const [u0, v0, u1, v1] of [[-.4, .22, .16, .235], [-.4, .425, .16, .44], [-.4, .22, -.385, .44], [.145, .22, .16, .44], [-.127, .22, -.113, .44]]) uvRect(x, y, u0, v0, u1, v1);
  ctx.fillStyle = sh([245, 245, 240]); ctx.fill();
  for (let k = 0; k < 3; k++) { const u = .26 + k * .055; ctx.beginPath(); uvRect(x, y, u, .24, u + .03, .4); ctx.fillStyle = sh(FLOWER[k]); ctx.fill(); } // hopscotch
};
B.school.draw = (t, x, y, gx, gy) => {
  const bx = x + .6, by = y - 4.2;
  shadow(bx, by, .6, 26);
  box(bx, by, .6, 17, [200, 120, 84]); wins(bx, by, .6, 17, 0, 8.5, 3, gx * 131 + gy, [200, 225, 250]); roof(bx, by, .6, 17, 11, [150, 70, 55]);
  if (detail()) { // little fence round the playground, and a hoop
    ctx.beginPath(); bar(x - HW * .94, y, x, y + HH * .94, 1); bar(x - HW * .94, y - 3, x, y + HH * .94 - 3, .8); bar(x, y + HH * .94, x + HW * .94, y, 1); bar(x, y + HH * .94 - 3, x + HW * .94, y - 3, .8);
    const hx = uvx(x, -.38, .33), hy = uvy(y, -.38, .33); ctx.rect(hx - .5, hy - 10, 1, 10);
    ctx.fillStyle = sh([120, 124, 132]); ctx.fill();
    ctx.fillStyle = sh([240, 120, 40]); ctx.fillRect(hx - .5, hy - 10, 3, 1);
  }
  ctx.strokeStyle = sh([90, 90, 90]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 18, y + 4); ctx.lineTo(x + 18, y - 26); ctx.stroke();
  ctx.fillStyle = '#e84a4a'; ctx.beginPath(); ctx.moveTo(x + 18, y - 26); ctx.lineTo(x + 26 + Math.sin(G.time * 4) * 1.5, y - 23); ctx.lineTo(x + 18, y - 20); ctx.fill();
};
function drawRubble(x, y, seed) {
  for (let k = 0; k < 9; k++) {
    ctx.fillStyle = sh([110 + k * 6, 100 + k * 4, 90]); ctx.beginPath();
    ctx.arc(x + (G.hsh(seed, k, 1) - .5) * 30, y + (G.hsh(seed, k, 2) - .5) * 14 - 2, 2 + G.hsh(seed, k, 3) * 3, 0, 7); ctx.fill();
  }
}

const SW = .17; // sidewalk width (part of a tile)
// the flat part of a road (asphalt, sidewalks, markings): painted into the ground picture
function drawRoad(t, x, y, gx, gy) {
  const N = G.N, i = gy * N + gx, map = G.map;
  const c = [gx < N - 1 && map[i + 1].b === 'road', gx > 0 && map[i - 1].b === 'road', gy < N - 1 && map[i + N].b === 'road', gy > 0 && map[i - N].b === 'road'];
  if (t.water) poly(diamond(x, y + 3, 1.0), sh([90, 70, 55]));
  const asphalt = sh(G.filter('roadColor', [78, 80, 88], t, i));
  if (G.far) { poly(diamond(x, y, 1.02), asphalt); return; }
  // the tile is sidewalk, with the road on top as one plus-shaped polygon: its arms reach the edge where another road
  // joins, so sidewalks stay along the other sides and in the corners between two joining roads (2 simple fills)
  poly(diamond(x, y, 1.02), t.water ? sh([150, 110, 70]) : sh([190, 188, 180]));
  const a = .5 - SW, e0 = c[0] ? .52 : a, e1 = c[1] ? -.52 : -a, e2 = c[2] ? .52 : a, e3 = c[3] ? -.52 : -a;
  const P = [-a, e3, a, e3, a, -a, e0, -a, e0, a, a, a, a, e2, -a, e2, -a, a, e1, a, e1, -a, -a, -a];
  ctx.beginPath(); for (let k = 0; k < 24; k += 2) ctx.lineTo(x + (P[k] - P[k + 1]) * HW, y + (P[k] + P[k + 1]) * HH);
  ctx.closePath(); ctx.fillStyle = asphalt; ctx.fill();
  const n = c[0] + c[1] + c[2] + c[3], straight = n === 2 && ((c[0] && c[1]) || (c[2] && c[3]));
  if (G.cam.z > .45) {
    if (n >= 3) { // junction: zebra crossings on every arm
      const Z = ST.zebra;
      for (let k = 0; k < 4; k++) if (c[k]) for (let s = 0; s < 5; s++) {
        const w0 = -a + .05 + s * (2 * a - .1) / 5, w1 = w0 + (2 * a - .1) / 10;
        if (k === 0) Z.push(x, y, .3, w0, .46, w1); else if (k === 1) Z.push(x, y, -.46, w0, -.3, w1);
        else if (k === 2) Z.push(x, y, w0, .3, w1, .46); else Z.push(x, y, w0, -.46, w1, -.3);
      }
    } else { // lane markings: dashed middle line
      for (let k = 0; k < 4; k++) if (c[k]) ST.dash.push(x, y, x + (k === 0 || k === 3 ? HW : -HW) / 2, y + (k === 0 || k === 2 ? HH : -HH) / 2);
    }
  }
}
// the things standing on a road (lamps, traffic lights, street trees), drawn every frame in depth order
function roadThings(t, x, y, gx, gy) {
  const N = G.N, i = gy * N + gx, map = G.map;
  const c = [gx < N - 1 && map[i + 1].b === 'road', gx > 0 && map[i - 1].b === 'road', gy < N - 1 && map[i + N].b === 'road', gy > 0 && map[i - N].b === 'road'];
  const n = c[0] + c[1] + c[2] + c[3], straight = n === 2 && ((c[0] && c[1]) || (c[2] && c[3]));
  const night = G.light.night;
  if (!detail()) { if (night && (gx + gy) % 3 === 0) { ctx.fillStyle = 'rgba(255,220,130,.25)'; ctx.beginPath(); ctx.ellipse(x, y, 12, 6, 0, 0, 7); ctx.fill(); } return; }
  if (n >= 3 && !t.water) { // traffic lights on two corners, taking turns
    const go = ((G.time / 4 + (gx * 3 + gy) * .37) % 1) < .5, m = .5 - SW / 2;
    const ax = uvx(x, -m, -m), ay = uvy(y, -m, -m), bx = uvx(x, m, m), by = uvy(y, m, m);
    ST.pole.push(ax, ay, ax, ay - 13, bx, by, bx, by - 13); ST.box.push(ax, ay, bx, by);
    if (go) ST.green.push(ax, ay - 13.8), ST.red.push(bx, by - 17.2); else ST.green.push(bx, by - 13.8), ST.red.push(ax, ay - 17.2);
  } else if (straight && !t.water) {
    const along = c[0], k = (gx * 7 + gy * 3) % 4, side = (gx + gy) % 2 ? 1 : -1, m = (.5 - SW / 2) * side;
    const lu = along ? 0 : m, lv = along ? m : 0, px = uvx(x, lu, lv), py = uvy(y, lu, lv);
    if (k === 0 || k === 2) { // street lamp leaning over the road
      const ru = along ? 0 : m * .6, rv = along ? m * .6 : 0, hx = uvx(x, ru, rv), hy = uvy(y, ru, rv) - 16;
      ST.pole.push(px, py, px, py - 16, px, py - 16, hx, hy); ST.head.push(hx, hy + .6, uvx(x, ru, rv), uvy(y, ru, rv));
    } else if (k === 1) tree(px, py, .5, gx * 131 + gy); // street tree
  }
}
// street lamps, traffic lights and road markings: collected for a row of tiles, then drawn with a few paint calls
const ST = { dash: [], zebra: [], pole: [], box: [], head: [], green: [], red: [] };
function flushStreet() {
  const night = G.light.night, P = ST.pole, H = ST.head, D = ST.dash, Z = ST.zebra;
  if (D.length) {
    ctx.beginPath(); for (let k = 0; k < D.length; k += 4) { ctx.moveTo(D[k], D[k + 1]); ctx.lineTo(D[k + 2], D[k + 3]); }
    ctx.strokeStyle = sh([235, 205, 90]); ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
  }
  if (Z.length) { ctx.beginPath(); for (let k = 0; k < Z.length; k += 6) uvRect(Z[k], Z[k + 1], Z[k + 2], Z[k + 3], Z[k + 4], Z[k + 5]); ctx.fillStyle = sh([238, 238, 232]); ctx.fill(); }
  if (!P.length) { D.length = Z.length = 0; return; }
  if (night && H.length) { ctx.beginPath(); for (let k = 0; k < H.length; k += 4) { ctx.moveTo(H[k + 2] + 13, H[k + 3]); ctx.ellipse(H[k + 2], H[k + 3], 13, 6.5, 0, 0, 7); } ctx.fillStyle = 'rgba(255,220,130,.22)'; ctx.fill(); }
  // poles, arms and traffic light boxes in one dark fill
  ctx.beginPath(); for (let k = 0; k < P.length; k += 4) bar(P[k], P[k + 1], P[k + 2], P[k + 3]);
  for (let k = 0; k < ST.box.length; k += 2) ctx.rect(ST.box[k] - 1.6, ST.box[k + 1] - 19, 3.2, 7);
  ctx.fillStyle = sh([55, 57, 64]); ctx.fill();
  if (H.length) { ctx.beginPath(); for (let k = 0; k < H.length; k += 4) ctx.rect(H[k] - 2.2, H[k + 1] - .8, 4.4, 1.6); ctx.fillStyle = night ? '#fff1b8' : sh([110, 112, 120]); ctx.fill(); }
  for (const [A, col] of [[ST.green, '#3dff6a'], [ST.red, '#ff3b30']]) if (A.length) {
    ctx.beginPath(); for (let k = 0; k < A.length; k += 2) ctx.rect(A[k] - 1, A[k + 1] - 1, 2, 2); ctx.fillStyle = col; ctx.fill();
  }
  for (const k in ST) ST[k].length = 0;
}
G.roadLinks = i => { // [+x, -x, +y, -y] neighbours that are road
  const N = G.N, gx = i % N, gy = (i / N) | 0, m = G.map;
  return [gx < N - 1 && m[i + 1].b === 'road', gx > 0 && m[i - 1].b === 'road', gy < N - 1 && m[i + N].b === 'road', gy > 0 && m[i - N].b === 'road'];
};

// cliff sides where the neighbour in front is lower
const CLIFF = [140, 104, 70];
function drawSides(t, x, y, gx, gy) {
  const N = G.N, EL = G.EL;
  const hR = gx < N - 1 ? G.map[gy * N + gx + 1].h : -2.75, hL = gy < N - 1 ? G.map[(gy + 1) * N + gx].h : -2.75;
  if (hR >= t.h && hL >= t.h) return; // no visible side (most tiles)
  const base = G.filter('cliffColor', CLIFF, t);
  if (hR < t.h) { const d = (t.h - hR) * EL; poly([x + HW, y, x, y + HH, x, y + HH + d, x + HW, y + d], sh(base, .95)); }
  if (hL < t.h) { const d = (t.h - hL) * EL; poly([x - HW, y, x, y + HH, x, y + HH + d, x - HW, y + d], sh(base, .78)); }
}

// shore: sand (or grey rocks) on open land along the water. Collected for a row of tiles and painted with one fill each.
const SHORE = [[], []]; // sand, rocks: [x, y, u0, v0, u1, v1, ...]
function shore(t, x, y, gx, gy, i) {
  const N = G.N, m = G.map, w = .16, out = SHORE[G.hsh(gx, gy, 11) < .3 ? 1 : 0];
  for (let k = 0; k < 4; k++) {
    const o = k === 0 ? gx < N - 1 && m[i + 1] : k === 1 ? gx > 0 && m[i - 1] : k === 2 ? gy < N - 1 && m[i + N] : gy > 0 && m[i - N];
    if (!o || !o.water || o.h !== t.h || o.b === 'road') continue;
    if (k === 0) out.push(x, y, .5 - w, -.5, .5, .5); else if (k === 1) out.push(x, y, -.5, -.5, -.5 + w, .5);
    else if (k === 2) out.push(x, y, -.5, .5 - w, .5, .5); else out.push(x, y, -.5, -.5, .5, -.5 + w);
  }
}
function flushShore() {
  for (let s = 0; s < 2; s++) {
    const a = SHORE[s]; if (!a.length) continue;
    ctx.beginPath(); for (let k = 0; k < a.length; k += 6) uvRect(a[k], a[k + 1], a[k + 2], a[k + 3], a[k + 4], a[k + 5]);
    ctx.fillStyle = s === 1 ? sh([150, 146, 138]) : sh(G.filter('sandColor', [226, 210, 160])); ctx.fill();
    a.length = 0;
  }
}
function drawGround(t, x, y, gx, gy, i) {
  if (G.ask('drawGround', t, x, y, gx, gy, i)) return;
  if (t.water) {
    // shallow water by the shore is lighter and greener; each tile a little different. Waves and foam move on top (waterFx)
    const N = G.N, m = G.map, land = [gx < N - 1 && !m[i + 1].water, gx > 0 && !m[i - 1].water, gy < N - 1 && !m[i + N].water, gy > 0 && !m[i - N].water];
    let c = G.filter('waterColor', [50, 128, 200], t, i);
    if (land[0] || land[1] || land[2] || land[3]) c = [c[0] * .75 + 70 * .25, c[1] * .75 + 182 * .25, c[2] * .75 + 196 * .25];
    poly(diamond(x, y, 1.02), sh(c, .92 + G.hsh(gx, gy, 31) * .06));
    if (ctx !== MAIN && t.b !== 'road' && !G.far) {
      GC.water.push(x, y, G.hsh(gx, gy, 32));
      for (let k = 0; k < 4; k++) if (land[k]) GC.foam.push(x, y, k, G.hsh(gx, gy, 33 + k));
    }
    return;
  }
  const a = G.map[G.anchorOf(i)], def = G.buildings[a.b];
  let g = [98 + t.v * 12, 166 + t.v * 10, 76];
  g = G.filter('groundColor', g, t, i);
  if (G.isZone(t.b) && t.lvl && t.b !== 'R') g = [168, 168, 160];
  if (def && def.ground) g = def.ground;
  poly(diamond(x, y, 1.02), sh(g, .95 + t.v * .07));
  if (!G.far) {
    if (!t.b && G.owned[i] && !G.overlay) shore(t, x, y, gx, gy, i);
  }
  if (G.isZone(t.b) && t.lvl === 0) {
    poly(diamond(x, y, .84), sh(ZONE_TINT[t.b], .9));
    if (G.cam.z > .5) outline(diamond(x, y, .84), sh(ZONE_TINT[t.b], .6), null, 1);
  }
}
// the flat part of a tile: cliff sides, ground, road surface, driveways, flowers... (into the ground picture)
function groundTile(gx, gy) {
  const N = G.N, i = gy * N + gx, t = G.map[i], x = (gx - gy) * HW, y = (gx + gy) * HH - t.h * G.EL;
  drawSides(t, x, y, gx, gy);
  drawGround(t, x, y, gx, gy, i);
  if (t.b === 'road') drawRoad(t, x, y, gx, gy);
  else if (G.owned[i] && !G.far && detail()) groundDeco(t, x, y, gx, gy, i);
  if (!G.owned[i]) poly(diamond(x, y, 1.02), 'rgba(10,14,30,.45)');
}
// flat bits on the ground, painted in batches: tufts of grass, wild flowers, flower beds, driveways
const GD = { tuft: [], drive: [], fl: [[], [], [], []] };
const FLOWER = [[236, 72, 96], [250, 212, 64], [246, 246, 250], [176, 112, 232]];
function flowers(x, y, u0, v0, u1, v1, n, seed) { // n flowers scattered in a patch of the tile
  for (let k = 0; k < n; k++) { const u = u0 + (u1 - u0) * G.hsh(seed, k, 41), v = v0 + (v1 - v0) * G.hsh(seed, k, 42); GD.fl[(G.hsh(seed, k, 43) * 4) | 0].push(uvx(x, u, v), uvy(y, u, v)); }
}
function groundDeco(t, x, y, gx, gy, i) {
  if (t.water) return;
  const seed = gx * 131 + gy;
  if (!t.b) { // plain grass: a few darker tufts, and sometimes wild flowers
    if (!t.tree) for (let k = 0; k < 3; k++) GD.tuft.push(uvx(x, G.hsh(seed, k, 21) - .5, G.hsh(seed, k, 22) - .5) , uvy(y, G.hsh(seed, k, 21) - .5, G.hsh(seed, k, 22) - .5));
    if (G.hsh(seed, 9, 9) < .1) flowers(x, y, -.35, -.35, .35, .35, 5, seed);
    return;
  }
  if (G.isZone(t.b)) {
    if (!t.lvl || (G.isMansion && G.isMansion(t)) || (G.isTech && G.isTech(t))) return;
    if (t.b === 'R' && t.lvl === 1) { // driveway, and a flower bed along the front fence
      const k = driveSide(i); if (k >= 0) GD.drive.push(x, y, ...DRIVE[k]);
      if (G.hsh(seed, 7, 7) < .65) flowers(x, y, -.42, .36, -.05, .44, 6, seed);
    } else if (t.b === 'C' && t.lvl === 1 && G.hsh(seed, 3, 1) < .4) parking(x, y, -.42, .18, .3, .42, 5);
    return;
  }
  if (t.b === 'part' || G.buildings[t.b]) flatAt(t, i, gx, gy);
}
function flushDeco() {
  if (GD.drive.length) { const D = GD.drive; ctx.beginPath(); for (let k = 0; k < D.length; k += 6) uvRect(D[k], D[k + 1], D[k + 2], D[k + 3], D[k + 4], D[k + 5]); ctx.fillStyle = sh([170, 168, 160]); ctx.fill(); D.length = 0; }
  if (GD.tuft.length) {
    const T = GD.tuft; ctx.beginPath();
    for (let k = 0; k < T.length; k += 2) { const x = T[k], y = T[k + 1]; ctx.moveTo(x - 2, y); ctx.lineTo(x - 1.2, y - 2.2); ctx.lineTo(x - .3, y - .4); ctx.lineTo(x + .5, y - 2.6); ctx.lineTo(x + 1.2, y - .3); ctx.lineTo(x + 2, y - 1.8); ctx.lineTo(x + 2.3, y); ctx.closePath(); }
    ctx.fillStyle = sh(G.filter('groundColor', [70, 132, 58], G.map[0], 0)); ctx.fill(); T.length = 0;
  }
  for (let c = 0; c < 4; c++) { const F = GD.fl[c]; if (!F.length) continue; ctx.beginPath(); for (let k = 0; k < F.length; k += 2) ctx.rect(F[k] - .8, F[k + 1] - .8, 1.6, 1.6); ctx.fillStyle = sh(FLOWER[c]); ctx.fill(); F.length = 0; }
}
// flat ground art of a building (park lawns, school yard...): def.flat(t, x, y, gx, gy, i), once per building like def.draw
function flatAt(t, i, gx, gy) {
  const ai = G.anchorOf(i), a = G.map[ai], def = G.buildings[a.b];
  if (!def || !def.flat) return;
  const s = def.size, [ax, ay] = G.xy(ai);
  if (s > 1 && (gx !== ax + s - 1 || gy !== ay + s - 1)) return;
  const cgx = ax + (s - 1) / 2, cgy = ay + (s - 1) / 2;
  def.flat(a, (cgx - cgy) * HW, (cgx + cgy) * HH - a.h * G.EL, ax, ay, ai);
}
// trees on a wild tile: palms by the water, pines up on hills, round trees and pines elsewhere
function wildTrees(t, x, y, gx, gy, i) {
  const s = gx * 131 + gy, N = G.N, m = G.map;
  const wet = (gx < N - 1 && m[i + 1].water) || (gx > 0 && m[i - 1].water) || (gy < N - 1 && m[i + N].water) || (gy > 0 && m[i - N].water);
  const kind = k => wet && G.hsh(s, k, 61) < .6 ? 2 : t.h >= 2 && G.hsh(s, k, 62) < .65 ? 1 : undefined;
  tree(x - 10, y - 1, .9, s, undefined, kind(0)); tree(x + 9, y + 1, .8, s + 1, undefined, kind(1)); tree(x, y + 6, 1, s + 2, undefined, kind(2));
}
function drawTile(gx, gy, cached) {
  const N = G.N, i = gy * N + gx, t = G.map[i], x = (gx - gy) * HW, y = (gx + gy) * HH - t.h * G.EL;
  if (!cached || t.h) groundTile(gx, gy); // tiles up on a hill are drawn again in order, so they hide what is behind them
  if (G.overlay) {
    const o = G.overlays.find(o => o.id === G.overlay);
    const oc = o && o.color(i); if (oc) poly(diamond(x, y, 1), oc);
  }
  if (t.b === 'road') roadThings(t, x, y, gx, gy);
  if (t.tree && !t.b) wildTrees(t, x, y, gx, gy, i);
  if (G.isZone(t.b)) { if (!G.ask('drawZone', t, x, y, gx, gy, i)) drawZone(t, x, y, gx, gy, i); }
  else if (t.b === 'rubble') drawRubble(x, y, gx * 131 + gy);
  else if (t.b && t.b !== 'road') drawBuildingAt(t, i, gx, gy);
  G.emit('drawTileAfter', t, x, y, gx, gy, i);
  // fire, and problem icons, on the anchor of a building
  const a = t.b === 'part' ? null : t;
  if (a && a.fire) flames(x, y);
  if (a && G.cam.z > .45 && (G.isZone(t.b) || (G.buildings[t.b] && G.buildings[t.b].power)) && (G.time % 1.2) < .75) {
    const ic = !t.pow ? '⚡' : G.isZone(t.b) && !G.near[i] ? '🛣️' : '';
    if (ic) icon(x, y - (G.isZone(t.b) ? [14, 24, 34, 60][t.lvl] || 30 : 30), ic);
  }
}
// multi-tile buildings are drawn once, when their front tile (largest gx+gy) is drawn
function drawBuildingAt(t, i, gx, gy) {
  const ai = G.anchorOf(i), a = G.map[ai], def = G.buildings[a.b];
  if (!def || !def.draw) return;
  const s = def.size, [ax, ay] = G.xy(ai);
  if (s > 1 && (gx !== ax + s - 1 || gy !== ay + s - 1)) return;
  const cgx = ax + (s - 1) / 2, cgy = ay + (s - 1) / 2;
  const x = (cgx - cgy) * HW, y = (cgx + cgy) * HH - a.h * G.EL;
  def.draw(a, x, y, ax, ay, ai);
  if (s > 1 && a.fire) flames(x, y);
}
G.drawZoneDefault = drawZone;

// ---------- core cars ----------
let cars = [];
// real car colours: lots of white, silver, grey and black, some red and blue, a few green, beige and yellow taxis
const CAR_COLORS = [[236, 236, 234], [236, 236, 234], [190, 194, 200], [190, 194, 200], [140, 144, 152], [62, 64, 70], [34, 35, 40], [34, 35, 40],
  [176, 34, 40], [146, 28, 36], [36, 66, 134], [62, 106, 176], [44, 88, 62], [198, 184, 152], [245, 196, 36], [112, 40, 44]];
// A car (or van, or lorry) drawn with real shapes: body, cabin with windows, wheels, and lights that glow at night.
// x, y: its middle on the road; dx, dy: which way it points on the map (1,0 / -1,0 / 0,1 / 0,-1); kind 0 car, 1 van,
// 2 lorry; lit: headlights / tail lights at night (parked cars have them off)
function carShape(x, y, dx, dy, col, kind = 0, lit = true) {
  if (!dx && !dy) dx = 1;
  const fx = (dx - dy) * HW, fy = (dx + dy) * HH, lx = (-dy - dx) * HW, ly = (-dy + dx) * HH; // forward / left, per tile
  const X = (a, b) => x + fx * a + lx * b, Y = (a, b, z) => y + fy * a + ly * b - z;
  const front = dx + dy > 0, sideV = dx - dy > 0 ? 1 : -1, endM = dx ? .86 : .7, sideM = dx ? .7 : .86; // faces we can see
  // a box from a0..a1 (along the car), b0..b1 (across), z0..z1 (up); the top can be smaller (t: how much, for windscreens)
  const face = (a0, b0, a1, b1, z0, z1, ta = 0) => {
    ctx.moveTo(X(a0, b0), Y(a0, b0, z0)); ctx.lineTo(X(a1, b1), Y(a1, b1, z0));
    const s = a0 === a1 ? (a0 > 0 ? -ta : ta) : 0; // end faces lean in at the top
    ctx.lineTo(X(a1 + s, b1), Y(a1 + s, b1, z1)); ctx.lineTo(X(a0 + s, b0), Y(a0 + s, b0, z1)); ctx.closePath();
  };
  const topQ = (a0, a1, b0, b1, z) => { ctx.moveTo(X(a0, b0), Y(a0, b0, z)); ctx.lineTo(X(a1, b0), Y(a1, b0, z)); ctx.lineTo(X(a1, b1), Y(a1, b1, z)); ctx.lineTo(X(a0, b1), Y(a0, b1, z)); ctx.closePath(); };
  const part = (a0, a1, b0, b1, z0, z1, c) => {
    const ea = front ? a1 : a0, sb = sideV > 0 ? b1 : b0;
    ctx.beginPath(); face(ea, b0, ea, b1, z0, z1); ctx.fillStyle = sh(c, endM); ctx.fill();
    ctx.beginPath(); face(a0, sb, a1, sb, z0, z1); ctx.fillStyle = sh(c, sideM); ctx.fill();
    ctx.beginPath(); topQ(a0, a1, b0, b1, z1); ctx.fillStyle = sh(c, 1.05); ctx.fill();
  };
  const L = kind >= 2 ? .16 : kind === 1 ? .13 : .115, W = kind >= 2 ? .07 : kind === 1 ? .064 : .058, sb = sideV > 0 ? W : -W;
  const night = lit && G.light.night;
  if (night) { // headlight beams on the road in front
    ctx.beginPath(); ctx.moveTo(X(L, -W * .8), Y(L, -W * .8, 0)); ctx.lineTo(X(L + .42, -W * 2.4), Y(L + .42, -W * 2.4, 0));
    ctx.lineTo(X(L + .42, W * 2.4), Y(L + .42, W * 2.4, 0)); ctx.lineTo(X(L, W * .8), Y(L, W * .8, 0)); ctx.closePath();
    ctx.fillStyle = 'rgba(255,236,170,.2)'; ctx.fill();
  }
  ctx.beginPath(); // wheels on the side we can see
  for (const a of kind >= 2 ? [-.11, -.06, .1] : [-L * .6, L * .6]) circ(X(a, sb), Y(a, sb, 1.25), 1.3);
  ctx.fillStyle = sh([28, 29, 33]); ctx.fill();
  const glass = sh([62, 82, 108], .95);
  if (kind >= 2) { // lorry: a cab and a big box behind it (3: fire engine, all red with a ladder on top)
    const cab = () => part(.065, L, -W, W, .9, 5.6, col), box_ = () => part(-L, .05, -W * 1.05, W * 1.05, .9, kind === 3 ? 6 : 7.8, kind === 3 ? col : [228, 228, 224]);
    if (front) { box_(); cab(); } else { cab(); box_(); }
    ctx.beginPath(); if (front) face(L, -W * .8, L, W * .8, 3.2, 5.1, .01); face(.08, sb, .14, sb, 3.2, 5); ctx.fillStyle = glass; ctx.fill();
    if (kind === 3) { ctx.beginPath(); topQ(-L, .09, -W * .5, -W * .3, 6.8); topQ(-L, .09, W * .3, W * .5, 6.8); for (let k = 0; k < 6; k++) topQ(-L + k * .045, -L + k * .045 + .012, -W * .5, W * .5, 6.8); ctx.fillStyle = sh([220, 222, 228]); ctx.fill(); }
  } else if (kind === 1) { // van: one tall box with windows at the front
    part(-L, L, -W, W, .9, 6.6, col);
    ctx.beginPath(); if (front) face(L, -W * .82, L, W * .82, 3.8, 5.9, .012); face(.0, sb, .1, sb, 3.8, 5.8); ctx.fillStyle = glass; ctx.fill();
  } else { // car: body with bonnet and boot, a cabin with sloping windscreens
    part(-L, L, -W, W, .9, 3.4, col);
    const c0 = -.07, c1 = .04, cw = W * .86, ea = front ? c1 : c0, sw = sideV > 0 ? cw : -cw;
    ctx.beginPath(); face(ea, -cw, ea, cw, 3.4, 5.9, .022); face(c0, sw, c1, sw, 3.4, 5.9); ctx.fillStyle = glass; ctx.fill();
    ctx.beginPath(); topQ(c0 + .02, c1 - .022, -cw, cw, 5.9); ctx.fillStyle = sh(col, 1.1); ctx.fill();
  }
  if (night) { // two headlights (or red tail lights when it drives away from us)
    const ea = front ? L : -L;
    ctx.beginPath(); circ(X(ea, -W * .6), Y(ea, -W * .6, 2.3), .9); circ(X(ea, W * .6), Y(ea, W * .6, 2.3), .9);
    ctx.fillStyle = front ? '#fff6d0' : '#ff3a30'; ctx.fill();
  }
}
G.CAR_COLORS = CAR_COLORS;
function roadNbrs(i) {
  const N = G.N, x = i % N, y = (i / N) | 0, out = [], m = G.map;
  if (x > 0 && m[i - 1].b === 'road') out.push(i - 1);
  if (x < N - 1 && m[i + 1].b === 'road') out.push(i + 1);
  if (y > 0 && m[i - N].b === 'road') out.push(i - N);
  if (y < N - 1 && m[i + N].b === 'road') out.push(i + N);
  return out;
}
G.roadNbrs = roadNbrs;
G.on('newCity', () => { cars = []; });
G.on('load', () => { cars = []; });
function updateCars(dt) {
  if (!G.flags.coreCars) { cars = []; return; }
  const S = G.S;
  const target = Math.min(160, Math.floor(S.roads / 2.5), Math.floor(S.pop / 14) + (S.roads > 4 ? 2 : 0));
  let tries = 0;
  while (cars.length < target && tries++ < 10) {
    const a = S.roadList[(Math.random() * S.roadList.length) | 0], nb = roadNbrs(a);
    if (nb.length) cars.push({ a, b: nb[(Math.random() * nb.length) | 0], p: Math.random(), c: CAR_COLORS[(Math.random() * CAR_COLORS.length) | 0], sp: .9 + Math.random() * .8 });
  }
  if (cars.length > target) cars.length = target;
  const mult = G.speed ? Math.min(2.2, G.SPEEDS[G.speed]) : 0;
  cars = cars.filter(c => {
    if (!G.map[c.a] || !G.map[c.b] || G.map[c.a].b !== 'road' || G.map[c.b].b !== 'road') return false;
    c.p += dt * c.sp * mult;
    while (c.p >= 1) {
      c.p -= 1;
      const nb = roadNbrs(c.b); if (!nb.length) return false;
      const fwd = nb.filter(n => n !== c.a), choice = fwd.length ? fwd : nb;
      c.a = c.b; c.b = choice[(Math.random() * choice.length) | 0];
    }
    return true;
  });
}
// a car at world position along a→b (used by core cars and available to features); kind 0 car, 1 van, 2 lorry
G.drawCar = (a, b, p, color, lane = 4.5, kind = 0) => {
  const N = G.N, ax = a % N, ay = (a / N) | 0, bx = b % N, by = (b / N) | 0;
  const gx = ax + (bx - ax) * p, gy = ay + (by - ay) * p;
  const h = G.map[a].h + (G.map[b].h - G.map[a].h) * p;
  let x = (gx - gy) * HW, y = (gx + gy) * HH - h * G.EL;
  const dx = (bx - ax - (by - ay)) * HW, dy = (bx - ax + by - ay) * HH, len = Math.hypot(dx, dy) || 1;
  x += -dy / len * lane; y += dx / len * lane * .5;
  blob(x, y + .5, kind ? 5.5 : 4.6, kind ? 7 : 5);
  if (G.far || G.cam.z < .6) { // zoomed out: a simple block
    if (G.far) { ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x, y + 1, 5, 2.4, 0, 0, 7); ctx.fill(); }
    box(x, y, .13, 4, color);
    if (G.light.night) { ctx.fillStyle = '#fff2b0'; ctx.beginPath(); ctx.arc(x + dx / len * 4, y + dy / len * 4 - 2, 1.3, 0, 7); ctx.fill(); }
    return;
  }
  carShape(x, y, bx - ax, by - ay, color, kind, true);
};
G.drawCarShape = carShape;
G.on('sprites', list => {
  for (const c of cars) {
    const N = G.N, ax = c.a % N, ay = (c.a / N) | 0, bx = c.b % N, by = (c.b / N) | 0;
    list.push({ gx: ax + (bx - ax) * c.p, gy: ay + (by - ay) * c.p, draw: () => G.drawCar(c.a, c.b, c.p, c.c) });
  }
});

// ---------- frame ----------
G.hover = -1;
// ---------- the ground picture ----------
// Everything flat on the ground (grass, water, roads and their markings, sidewalks, beaches, driveways, car parks,
// flowers, zone colours) hardly ever changes, so it is painted once into a picture off screen, in plain daylight, and
// copied onto the screen every frame; one "multiply" fill then gives it this moment's light. It is painted again when
// the map changes, the view moves or zooms too far, or weather and seasons change its colours. Tiles up on hills are
// also drawn the normal way every frame, so they still hide what is behind them. This makes most frames much cheaper.
const GC = { cv: null, c: null, key: '', x: 0, y: 0, z: 0, sig: 0, sigT: 0, dirty: true, ok: true, water: [], foam: [], paints: 0 };
const GM = 128; // spare pixels round the screen, so small moves don't need a new picture
for (const ev of ['built', 'placed', 'cleared', 'destroyed', 'levelChanged', 'newCity', 'load', 'begin', 'allocMaps']) G.on(ev, () => { GC.dirty = true; });
G.groundDirty = () => { GC.dirty = true; }; // features that change how the ground looks can call this
G.groundCache = GC;
function mapSig() {
  const m = G.map, o = G.owned; let s = G.N * 7;
  for (let i = 0; i < m.length; i++) {
    const t = m[i], b = t.b;
    s = (Math.imul(s, 31) + (b ? b.charCodeAt(0) * 7 + b.charCodeAt(b.length - 1) * 3 + b.length : 0) + t.lvl * 131 + t.h * 17 + (t.water ? 3 : 0) + (t.tree ? 5 : 0) + (o[i] ? 11 : 0) + (t.wk ? t.wk.charCodeAt(0) : 0)) | 0;
  }
  return s;
}
function groundKey(W, H, DPR) { // colours that features change (seasons, snow, rain on the roads...) and the view size
  const m = G.map, a = m[0], b = m[(m.length / 2) | 0];
  return [W, H, DPR, G.far ? 1 : 0, detail() ? 1 : 0, G.cam.z > .45 ? 1 : 0, G.overlay, G.filter('groundColor', [100, 170, 76], a, 0), G.filter('groundColor', [100, 170, 76], b, (m.length / 2) | 0),
    G.filter('waterColor', [50, 128, 200], b, (m.length / 2) | 0), G.filter('roadColor', [78, 80, 88], b, (m.length / 2) | 0), G.filter('sandColor', [226, 210, 160]), G.filter('cliffColor', CLIFF, b)].join('|');
}
function groundReady(W, H, DPR, z, dt, sx, sy) {
  if (!GC.ok) return false;
  if (!GC.cv) {
    try { GC.cv = document.createElement('canvas'); GC.c = GC.cv.getContext('2d'); } catch (e) { GC.c = null; }
    if (!GC.c) { GC.ok = false; return false; }
  }
  GC.sigT -= dt || 0;
  if (GC.sigT <= 0) { GC.sigT = .3; const s = mapSig(); if (s !== GC.sig) { GC.sig = s; GC.dirty = true; } }
  const key = groundKey(W, H, DPR), cam = G.cam;
  if (z !== GC.lz) { GC.lz = z; GC.zt = 0; } else GC.zt += dt || 0;
  let redo = GC.dirty || key !== GC.key || Math.abs(cam.x - GC.x) * z > GM || Math.abs(cam.y - GC.y) * z > GM;
  if (!redo && z !== GC.z) {
    // while the zoom is still moving, stretch the old picture (if it still covers the screen) instead of repainting every frame
    const k = z / GC.z, ox = gridX(W, DPR, z, sx) - k * GC.tx, oy = gridY(H, DPR, z, sy) - k * GC.ty;
    redo = GC.zt > .2 || ox > 0 || oy > 0 || ox + k * GC.cv.width < W * DPR || oy + k * GC.cv.height < H * DPR;
  }
  if (redo) paintGround(W, H, DPR, z, key);
  return true;
}
// where the map's origin lands on screen, in whole device pixels (so ground and buildings never drift apart)
function gridX(W, DPR, z, sx) { return Math.round(DPR * (W / 2 - G.cam.x * z + (sx || 0))); }
function gridY(H, DPR, z, sy) { return Math.round(DPR * (H / 2 - G.cam.y * z + (sy || 0))); }
function paintGround(W, H, DPR, z, key) {
  const cw = Math.ceil((W + 2 * GM) * DPR), ch = Math.ceil((H + 2 * GM) * DPR), c = GC.c, cam = G.cam, N = G.N;
  if (GC.cv.width !== cw || GC.cv.height !== ch) { GC.cv.width = cw; GC.cv.height = ch; }
  Object.assign(GC, { x: cam.x, y: cam.y, z, key, dirty: false, tx: Math.round(DPR * (W / 2 + GM - cam.x * z)), ty: Math.round(DPR * (H / 2 + GM - cam.y * z)) }); GC.paints++;
  GC.water.length = 0; GC.foam.length = 0;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cw, ch);
  c.setTransform(DPR * z, 0, 0, DPR * z, GC.tx, GC.ty);
  const l = G.light, keep = { L: l.L, NT: l.NT, W: l.W, kr: l.kr, kg: l.kg, kb: l.kb, night: l.night };
  Object.assign(l, { L: 1, NT: 0, W: 0, kr: 1, kg: 1, kb: 1, night: false }); // paint in plain daylight
  ctx = c;
  try {
    slab();
    const vx0 = cam.x - (W / 2 + GM) / z - G.TW, vx1 = cam.x + (W / 2 + GM) / z + G.TW, vy0 = cam.y - (H / 2 + GM) / z - G.TH, vy1 = cam.y + (H / 2 + GM) / z + G.TH + 6 * G.EL;
    for (let s = 0; s <= 2 * N - 2; s++) {
      const y = s * HH; if (y < vy0 || y > vy1) continue;
      for (let gx = Math.max(0, s - N + 1); gx <= Math.min(N - 1, s); gx++) {
        const gy = s - gx, x = (gx - gy) * HW;
        if (x < vx0 || x > vx1) continue;
        groundTile(gx, gy);
      }
      flushShore(); flushStreet();
    }
    flushDeco();
  } catch (e) { console.error(e); GC.ok = false; }
  ctx = MAIN; Object.assign(l, keep);
}
function slab() { // the brown ground slab under the map
  const N = G.N, D = 22, lW = [-(N - 1) * HW - HW, (N - 1) * HH], bS = [0, (2 * N - 2) * HH + HH], rE = [(N - 1) * HW + HW, (N - 1) * HH];
  poly([lW[0], lW[1], bS[0], bS[1], bS[0], bS[1] + D, lW[0], lW[1] + D], sh([120, 86, 56], .8));
  poly([bS[0], bS[1], rE[0], rE[1], rE[0], rE[1] + D, bS[0], bS[1] + D], sh([140, 100, 64], .95));
}
function lightGround() { // give the daylight ground picture this moment's light: one multiply fill over the map
  const l = G.light, r = Math.min(1, l.L * l.kr), g = Math.min(1, l.L * l.kg), b = Math.min(1, l.L * l.kb);
  if (r > .995 && g > .995 && b > .995) return;
  const N = G.N, D = 23, e = 2;
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `rgb(${r * 255 | 0},${g * 255 | 0},${b * 255 | 0})`;
  ctx.beginPath(); ctx.moveTo(0, -HH - e); ctx.lineTo(N * HW + e, (N - 1) * HH); ctx.lineTo(N * HW + e, (N - 1) * HH + D);
  ctx.lineTo(0, (2 * N - 1) * HH + D + e); ctx.lineTo(-N * HW - e, (N - 1) * HH + D); ctx.lineTo(-N * HW - e, (N - 1) * HH); ctx.closePath(); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
}
// gently moving waves and sparkles on the water, and white foam where it meets the land (one fill each)
function waterFx() {
  const Wt = GC.water, F = GC.foam;
  if (G.far || G.cam.z < .55 || (!Wt.length && !F.length)) return;
  const t = G.time, night = G.light.night;
  ctx.beginPath();
  for (let k = 0; k < Wt.length; k += 3) {
    const x = Wt[k], y = Wt[k + 1], ph = Wt[k + 2];
    for (let j = 0; j < 2; j++) {
      const p = (t * .1 + ph + j * .5) % 1, w = 7 * Math.sin(p * Math.PI), cx = x + (j ? -8 : 7) + Math.sin(t * .7 + ph * 9) * 3, cy = y + (p - .5) * 13;
      ctx.moveTo(cx - w, cy); ctx.quadraticCurveTo(cx, cy - 1.6, cx + w, cy); ctx.quadraticCurveTo(cx, cy - .5, cx - w, cy);
    }
    if (!night && ph < .3 && Math.sin(t * 2.6 + ph * 40) > .8) ctx.rect(x + (ph - .15) * 60, y + (ph * 7 % 1 - .5) * 10, 1.6, 1.6); // a sparkle of sunlight
  }
  ctx.fillStyle = night ? 'rgba(200,215,255,.12)' : 'rgba(255,255,255,.3)'; ctx.fill();
  if (F.length) {
    ctx.beginPath();
    for (let k = 0; k < F.length; k += 4) {
      const x = F[k], y = F[k + 1], e = F[k + 2], w = .045 + .035 * Math.sin(t * 1.5 + F[k + 3] * 12);
      if (e === 0) uvRect(x, y, .5 - w, -.5, .5, .5); else if (e === 1) uvRect(x, y, -.5, -.5, -.5 + w, .5);
      else if (e === 2) uvRect(x, y, -.5, .5 - w, .5, .5); else uvRect(x, y, -.5, -.5, .5, -.5 + w);
    }
    ctx.fillStyle = night ? 'rgba(200,215,240,.25)' : 'rgba(250,252,255,.62)'; ctx.fill();
  }
}
// ---------- clouds ----------
// a few fair-weather clouds drift over the city, with their soft shadows on the ground; they fade away as you zoom in
const CLOUD_LIFT = 230;
function clouds(fn) {
  const N = G.N, n = 3 + Math.round(N / 14), span = N + 16;
  for (let k = 0; k < n; k++) {
    const u = ((G.hsh(k, 1, 77) * span + G.time * .06) % span) - 8, v = G.hsh(k, 2, 77) * N, s = .7 + G.hsh(k, 3, 77) * .8;
    fn((u - v) * HW, (u + v) * HH, s, k);
  }
}
function cloudAlpha() { return G.clamp((1.35 - G.cam.z) / .55, 0, 1); }
function cloudShadows() {
  const a = cloudAlpha() * G.light.sa * .45; if (a < .01 || G.far) return;
  ctx.beginPath(); clouds((x, y, s) => { ctx.moveTo(x + 70 * s, y); ctx.ellipse(x, y, 70 * s, 30 * s, 0, 0, 6.2832); });
  ctx.fillStyle = `rgba(14,20,40,${a})`; ctx.fill();
}
function drawClouds() {
  const a = cloudAlpha(); if (a < .01) return;
  const l = G.light, top = sh([255, 255, 255]), under = sh([200, 210, 226]);
  for (const [col, al, dy] of [[under, .5, 6], [top, .62, 0]]) {
    ctx.beginPath();
    clouds((x, y, s, k) => {
      y -= CLOUD_LIFT + dy * s;
      for (let j = 0; j < 5; j++) { const cx = x + (j - 2) * 22 * s, cy = y - (j % 2 ? 10 : 2) * s - (j === 2 ? 10 * s : 0), r = (j === 2 ? 26 : j % 2 ? 22 : 16) * s * (.85 + G.hsh(k, j, 78) * .3); ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, 6.2832); }
    });
    ctx.globalAlpha = al * a * (l.night ? .45 : 1); ctx.fillStyle = col; ctx.fill();
  }
  ctx.globalAlpha = 1;
}
G.draw = dt => {
  const f = G.calcLight();
  G.far = G.cam.z < .45; // simpler drawing when zoomed far out (details are too small to see)
  const W = G.W, H = G.H, DPR = G.DPR, cam = G.cam, N = G.N;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const sky = G.skyRGB(f), sg = ctx.createLinearGradient(0, 0, 0, H); // darker at the top, lighter at the horizon
  sg.addColorStop(0, `rgb(${sky.map(v => v * .82 | 0)})`); sg.addColorStop(1, `rgb(${sky.map(v => Math.min(255, v + (255 - v) * .22) | 0)})`);
  ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
  let sx = 0, sy = 0;
  if (G.shakeAmt > .05) { sx = (Math.random() - .5) * G.shakeAmt * 2; sy = (Math.random() - .5) * G.shakeAmt * 2; G.shakeAmt *= Math.pow(.02, dt); } else G.shakeAmt = 0;
  const z = cam.z, ox = gridX(W, DPR, z, sx), oy = gridY(H, DPR, z, sy), world = () => ctx.setTransform(DPR * z, 0, 0, DPR * z, ox, oy);
  const cached = groundReady(W, H, DPR, z, dt, sx, sy);
  if (cached) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (z === GC.z) ctx.drawImage(GC.cv, ox - GC.tx, oy - GC.ty);
    else { const k = z / GC.z; ctx.drawImage(GC.cv, ox - k * GC.tx, oy - k * GC.ty, k * GC.cv.width, k * GC.cv.height); }
    world(); lightGround();
  } else { world(); slab(); }
  waterFx(); drawShadows(); cloudShadows();
  const vx0 = cam.x - W / 2 / z - G.TW * 2, vx1 = cam.x + W / 2 / z + G.TW * 2, vy0 = cam.y - H / 2 / z - G.TH * 2, vy1 = cam.y + H / 2 / z + 140;
  const sprites = []; G.emit('sprites', sprites);
  inPass = true;
  const buckets = new Map();
  for (const s of sprites) { const k = Math.round(s.gx + s.gy); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(s); }
  for (let s = 0; s <= 2 * N - 2; s++) {
    const y = s * HH; if (y < vy0 || y > vy1 + 40) continue;
    for (let gx = Math.max(0, s - N + 1); gx <= Math.min(N - 1, s); gx++) {
      const gy = s - gx, x = (gx - gy) * HW;
      if (x < vx0 || x > vx1) continue;
      drawTile(gx, gy, cached);
    }
    flushShore(); flushStreet(); flushDeco(); // beaches, road markings, lamps and traffic lights of this row
    const bc = buckets.get(s); if (bc) for (const sp of bc) { try { sp.draw(); } catch (e) { console.error(e); } }
  }
  inPass = false;
  drawClouds();
  G.emit('drawWorld', ctx);
  drawPreview();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  G.emit('drawScreen', ctx);
  G.drawFx(dt);
};
G.drawFx = dt => { drawFloaters(dt); drawCoins(dt); }; // "+$" numbers and flying coins, in screen coords
// light for this moment of the day (also used by 3D mode)
G.calcLight = () => {
  const cyc = (G.hour() - 12) / 24; // 0 = noon
  let f = G.dayCycle ? G.clamp(.5 + Math.cos(cyc * Math.PI * 2) * .95, 0, 1) : 1;
  f = G.filter('dayFactor', f);
  const L = G.filter('light', .4 + .6 * f), NT = 1 - f, h = G.dayCycle ? G.hour() : 14.5;
  // warm orange light around sunrise (about 6:30) and sunset (about 17:30)
  const W = G.dayCycle ? Math.max(0, 1 - Math.abs(h - 6.4) / 1.5, 1 - Math.abs(h - 17.6) / 1.5) * Math.min(1, f * 2) : 0;
  // the sun goes round from the right (morning) to the front (evening), low in the morning and evening, so shadows
  // swing round and are long then and short at midday. gx, gy: shadow direction on the map; el: sun height 0..1
  const hc = G.clamp(h, 5.2, 18.8), ph = (180 - (hc - 6) / 12 * 90) * Math.PI / 180, el = Math.max(.08, Math.sin(Math.PI * (hc - 6) / 12));
  const len = Math.min(2.4, .5 + .8 * (1 - el) / (el + .3)) / 34, gx = Math.cos(ph) * len, gy = Math.sin(ph) * len;
  const sa = f < .35 ? 0 : (.1 + .13 * el) * Math.min(1, (f - .35) / .15);
  Object.assign(G.light, { f, L, NT, night: f < .35, W, hour: h, kr: 1 - .18 * NT + .16 * W, kg: 1 - .08 * NT + .03 * W, kb: 1 + .15 * NT - .18 * W,
    gx: Math.cos(ph), gy: Math.sin(ph), el, sx: (gx - gy) * HW, sy: (gx + gy) * HH, sa });
  return f;
};
// sky colour for daylight f (also used by 3D mode): blue by day, dark blue at night, orange near the horizon at sunrise and sunset
G.skyRGB = f => {
  const W = G.light.W, b = [120 * f + 14 * (1 - f), 178 * f + 20 * (1 - f), 212 * f + 44 * (1 - f)];
  return G.filter('skyColor', [b[0] + (250 - b[0]) * W * .5, b[1] + (165 - b[1]) * W * .45, b[2] + (120 - b[2]) * W * .4].map(v => v | 0));
};
function drawPreview() {
  const z = G.cam.z, N = G.N;
  if (G.hover >= 0 && G.tool !== 'pan' && G.playing) {
    const T = G.TOOL[G.tool], R = T && T.radius;
    const [hx, hy] = G.xy(G.hover), s = (T && T.size) || 1, cgx = hx + (s - 1) / 2, cgy = hy + (s - 1) / 2;
    if (R) {
      ctx.fillStyle = 'rgba(255,255,255,.12)';
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > R * R) continue; const xx = Math.round(cgx) + dx, yy = Math.round(cgy) + dy; if (!G.inb(xx, yy)) continue;
        const [x, y] = G.tileXY(G.idx(xx, yy)); outline(diamond(x, y, 1), null, 'rgba(255,255,255,.12)');
      }
    }
    const ok = G.canPlace(G.hover).ok;
    for (const j of G.toolFootprint(G.hover, T)) {
      if (j < 0) continue;
      const [x, y] = G.tileXY(j);
      outline(diamond(x, y, 1), ok ? 'rgba(255,255,255,.95)' : 'rgba(255,70,70,.95)', ok ? 'rgba(255,255,255,.18)' : 'rgba(255,60,60,.2)', 2 / z);
    }
    G.emit('drawPreview', ctx, G.hover, ok);
  }
  if (G.sel >= 0 && G.tool === 'inspect' && G.sel < N * N) {
    for (const j of G.footprint(G.sel)) { const [x, y] = G.tileXY(j); outline(diamond(x, y, 1), '#ffd23f', null, 2.5 / z); }
  }
}
G.updateCars = updateCars;
})();
