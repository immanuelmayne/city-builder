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
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
G.canvas = cv; G.ctx = ctx;
G.W = 0; G.H = 0; G.DPR = 1;
G.cam = { x: 0, y: 48 * 16, z: 1 };
G.time = 0;
G.light = { L: 1, NT: 0, night: false, f: 1 };
G.shakeAmt = 0;
G.shake = a => { G.shakeAmt = Math.max(G.shakeAmt, a); };

const { HW, HH } = G;
G.resize = () => {
  G.DPR = Math.min(2, window.devicePixelRatio || 1); G.W = innerWidth; G.H = innerHeight;
  cv.width = G.W * G.DPR | 0; cv.height = G.H * G.DPR | 0; cv.style.width = G.W + 'px'; cv.style.height = G.H + 'px';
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
G.zoomAt = (sx, sy, nz) => {
  nz = G.clamp(nz, G.minZoom(), 2.8); const a = G.s2w(sx, sy); G.cam.z = nz; const b = G.s2w(sx, sy);
  G.cam.x += a.x - b.x; G.cam.y += a.y - b.y; G.clampCam();
};
// a tile's position on screen, lifted by some pixels (3D mode replaces this)
G.tileScreen = (i, lift = 0) => { const [x, y] = G.tileXY(i); return G.w2s(x, y - lift); };
G.centerOn = i => { const [x, y] = G.tileXY(i); G.cam.x = x; G.cam.y = y; G.clampCam(); };

// ---------- drawing helpers ----------
function sh(c, m = 1) {
  const k = m * G.light.L, NT = G.light.NT;
  return `rgb(${Math.min(255, c[0] * k * (1 - .18 * NT)) | 0},${Math.min(255, c[1] * k * (1 - .08 * NT)) | 0},${Math.min(255, c[2] * k * (1 + .15 * NT)) | 0})`;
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
  const faces = [[x - hw, y, x, y + hh, .7], [x, y + hh, x + hw, y, .86]];
  const night = G.light.night;
  // all windows of one face go in at most two paths (dark + lit): far fewer fill calls on big cities
  const quad = (ax, ay, bx, by, u1, u2, h1, h2) => {
    ctx.moveTo(ax + (bx - ax) * u1, ay + (by - ay) * u1 - h1); ctx.lineTo(ax + (bx - ax) * u2, ay + (by - ay) * u2 - h1);
    ctx.lineTo(ax + (bx - ax) * u2, ay + (by - ay) * u2 - h2); ctx.lineTo(ax + (bx - ax) * u1, ay + (by - ay) * u1 - h2); ctx.closePath();
  };
  for (let fi = 0; fi < 2; fi++) {
    const [ax, ay, bx, by, m] = faces[fi];
    // by day: one pass of glass windows. At night: only the lit ones (dark glass is invisible against a dark wall,
    // and skipping it keeps big cities fast)
    for (let pass = night ? 1 : 0; pass < (night ? 2 : 1); pass++) {
      ctx.beginPath();
      let any = false;
      for (let fl = 0; base + (fl + 1) * fh <= h - 1; fl++) {
        const h1 = base + fl * fh + fh * .3, h2 = base + fl * fh + fh * .8;
        for (let j = 0; j < cols; j++) {
          const lit = night && G.hsh(seed * 99, fl, j + fi * 7) < .55;
          if (lit !== (pass === 1)) continue;
          quad(ax, ay, bx, by, (j + .22) / cols, (j + .78) / cols, h1, h2); any = true;
        }
      }
      if (any) { ctx.fillStyle = pass ? '#ffd877' : sh(glass, m); ctx.fill(); }
    }
  }
}
function stripe(x, y, f, h1, h2, c) {
  const hw = HW * f, hh = HH * f;
  ctx.fillStyle = sh(c, .75); faceQuad(x - hw, y, x, y + hh, 0, 1, h1, h2);
  ctx.fillStyle = sh(c, .92); faceQuad(x, y + hh, x + hw, y, 0, 1, h1, h2);
}
function tree(x, y, s, seed, tint) {
  if (G.far) { // zoomed far out: a single blob
    const g = G.filter('treeColor', tint || [60, 136, 58], seed);
    ctx.fillStyle = sh(g, .95); ctx.beginPath(); ctx.arc(x, y - 8 * s, 5.5 * s, 0, 7); ctx.fill();
    return;
  }
  ctx.fillStyle = sh([110, 75, 45]); ctx.fillRect(x - 1 * s, y - 6 * s, 2 * s, 6 * s);
  let g = G.hsh(seed, 1, 2) < .5 ? [52, 128, 58] : [70, 145, 60];
  g = G.filter('treeColor', tint || g, seed);
  ctx.fillStyle = sh(g, .85); ctx.beginPath(); ctx.arc(x, y - 9 * s, 5.5 * s, 0, 7); ctx.fill();
  ctx.fillStyle = sh(g, 1.08); ctx.beginPath(); ctx.arc(x - 1.2 * s, y - 11 * s, 3.6 * s, 0, 7); ctx.fill();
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
G.gfx = { ctx, sh, poly, diamond, box, roof, faceQuad, wins, stripe, tree, smoke, flames, outline, icon };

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

function drawZone(t, x, y, gx, gy) {
  const v = t.v, seed = gx * 131 + gy;
  if (t.b === 'R') {
    if (t.lvl === 1) {
      tree(x + 13, y - 3, .8, seed);
      const w = WALLS[(v * 4) | 0], r = ROOFS[(v * 5) | 0];
      box(x - 2, y + 2, .5, 9, w); wins(x - 2, y + 2, .5, 9, 0, 9, 2, seed, [80, 110, 150]); roof(x - 2, y + 2, .5, 9, 10, r);
    } else if (t.lvl === 2) {
      const w = WALLS[(v * 4) | 0], r = ROOFS[(v * 5) | 0];
      box(x, y, .68, 20, w); wins(x, y, .68, 20, 0, 10, 2, seed, [80, 110, 150]); roof(x, y, .68, 20, 13, r);
    } else if (t.lvl >= 3) {
      const c = [[200, 190, 175], [180, 150, 130], [170, 185, 200]][(v * 3) | 0];
      box(x, y, .74, 46, c); wins(x, y, .74, 46, 0, 9, 3, seed, [70, 100, 140]);
      box(x + 4, y - 46, .2, 5, [150, 150, 150]);
    }
  } else if (t.b === 'C') {
    if (t.lvl === 1) {
      const c = [[230, 220, 200], [220, 190, 160], [200, 220, 230]][(v * 3) | 0];
      box(x, y, .78, 13, c); wins(x, y, .78, 9, 0, 9, 2, seed, [120, 170, 210]);
      stripe(x, y, .78, 9, 12, [[220, 60, 60], [40, 150, 90], [60, 110, 210]][(v * 3) | 0]);
    } else if (t.lvl === 2) {
      const c = [[110, 150, 200], [150, 160, 175], [90, 170, 175]][(v * 3) | 0];
      box(x, y, .74, 30, c); wins(x, y, .74, 30, 0, 7.5, 3, seed, [190, 225, 250]);
    } else if (t.lvl >= 3) {
      const c = [[90, 130, 190], [120, 135, 160], [70, 150, 160]][(v * 3) | 0];
      box(x, y, .66, 60, c); wins(x, y, .66, 60, 0, 7.5, 3, seed, [190, 225, 250]);
      box(x, y - 60, .44, 14, c); wins(x, y - 60, .44, 14, 0, 7, 2, seed + 3, [190, 225, 250]);
      ctx.strokeStyle = sh([200, 200, 200]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x, y - 77); ctx.lineTo(x, y - 92); ctx.stroke();
      if (G.light.night || (G.time % 1.4) < .7) { ctx.fillStyle = '#ff3b3b'; ctx.beginPath(); ctx.arc(x, y - 92, 1.6, 0, 7); ctx.fill(); }
    }
  } else if (t.b === 'I') {
    if (t.lvl === 1) {
      box(x, y, .8, 10, [160, 120, 90]); roof(x, y, .8, 10, 9, [110, 110, 120]);
    } else if (t.lvl === 2) {
      box(x, y, .8, 16, [175, 160, 130]); stripe(x, y, .8, 11, 13, [200, 150, 40]);
      box(x + 8, y - 16, .14, 18, [150, 80, 70]); smoke(x + 8, y - 36, v);
    } else if (t.lvl >= 3) {
      box(x, y, .86, 20, [150, 155, 160]); stripe(x, y, .86, 14, 16, [230, 180, 40]);
      box(x - 7, y - 20, .14, 24, [160, 90, 70]); box(x + 7, y - 20, .14, 24, [160, 90, 70]);
      smoke(x - 7, y - 46, v); smoke(x + 7, y - 46, v + .5);
    }
  }
}

// built-in building art
const B = G.buildings;
B.park.draw = (t, x, y, gx, gy) => {
  const seed = gx * 131 + gy;
  ctx.fillStyle = sh([200, 190, 150]); ctx.beginPath(); ctx.ellipse(x, y, 13, 6.5, 0, 0, 7); ctx.fill();
  ctx.fillStyle = sh([116, 196, 96]); ctx.beginPath(); ctx.ellipse(x, y, 8, 4, 0, 0, 7); ctx.fill();
  tree(x - 12, y - 3, .9, seed); tree(x + 12, y - 2, .8, seed + 1); tree(x - 2, y + 9, .75, seed + 2);
  if (G.light.night) { ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.arc(x + 4, y - 14, 2, 0, 7); ctx.fill(); }
  ctx.fillStyle = sh([90, 90, 90]); ctx.fillRect(x + 3.5, y - 13, 1, 13);
};
B.park.ground = [104, 184, 86];
B.power.draw = (t, x, y, gx) => {
  const cx = x - 9, cy = y - 2;
  ctx.fillStyle = sh([210, 208, 200]);
  ctx.beginPath(); ctx.moveTo(cx - 11, cy); ctx.quadraticCurveTo(cx - 4, cy - 16, cx - 7, cy - 32); ctx.lineTo(cx + 7, cy - 32);
  ctx.quadraticCurveTo(cx + 4, cy - 16, cx + 11, cy); ctx.ellipse(cx, cy, 11, 4, 0, 0, Math.PI); ctx.fill();
  ctx.fillStyle = sh([150, 150, 150]); ctx.beginPath(); ctx.ellipse(cx, cy - 32, 7, 2.6, 0, 0, 7); ctx.fill();
  smoke(cx, cy - 34, gx * .1, 5);
  box(x + 9, y + 4, .42, 14, [140, 145, 155]); stripe(x + 9, y + 4, .42, 10, 12, [240, 200, 40]);
  box(x + 13, y - 10, .1, 12, [120, 70, 60]);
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
B.police.draw = (t, x, y, gx, gy) => {
  box(x, y, .72, 16, [70, 105, 200]); stripe(x, y, .72, 10, 12, [240, 240, 250]); wins(x, y, .72, 9, 0, 9, 2, gx * 131 + gy, [200, 220, 250]);
  ctx.fillStyle = (G.time * 2 % 1) < .5 ? '#ff3030' : '#3060ff'; ctx.fillRect(x - 3, y - 22, 6, 3);
};
B.fire.draw = (t, x, y, gx, gy) => {
  box(x, y, .76, 16, [205, 60, 50]);
  ctx.fillStyle = sh([90, 40, 35]); faceQuad(x, y + HH * .76, x + HW * .76, y, .15, .85, 0, 10);
  wins(x, y, .76, 16, 10, 6, 2, gx * 131 + gy, [250, 230, 200]);
  box(x - 9, y - 4, .22, 30, [190, 55, 45]);
};
B.school.draw = (t, x, y, gx, gy) => {
  box(x, y, .82, 17, [215, 160, 92]); wins(x, y, .82, 17, 0, 8.5, 3, gx * 131 + gy, [200, 225, 250]); roof(x, y, .82, 17, 11, [150, 70, 55]);
  ctx.strokeStyle = sh([90, 90, 90]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 18, y + 4); ctx.lineTo(x + 18, y - 26); ctx.stroke();
  ctx.fillStyle = '#e84a4a'; ctx.beginPath(); ctx.moveTo(x + 18, y - 26); ctx.lineTo(x + 26 + Math.sin(G.time * 4) * 1.5, y - 23); ctx.lineTo(x + 18, y - 20); ctx.fill();
};
function drawRubble(x, y, seed) {
  for (let k = 0; k < 9; k++) {
    ctx.fillStyle = sh([110 + k * 6, 100 + k * 4, 90]); ctx.beginPath();
    ctx.arc(x + (G.hsh(seed, k, 1) - .5) * 30, y + (G.hsh(seed, k, 2) - .5) * 14 - 2, 2 + G.hsh(seed, k, 3) * 3, 0, 7); ctx.fill();
  }
}

function drawRoad(t, x, y, gx, gy) {
  const N = G.N, i = gy * N + gx, map = G.map;
  const c = [gx < N - 1 && map[i + 1].b === 'road', gx > 0 && map[i - 1].b === 'road', gy < N - 1 && map[i + N].b === 'road', gy > 0 && map[i - N].b === 'road'];
  if (t.water) poly(diamond(x, y + 3, 1.0), sh([90, 70, 55]));
  poly(diamond(x, y, 1.02), sh(G.filter('roadColor', [78, 80, 88], t, i)));
  const E = [x + HW, y], Sv = [x, y + HH], Wv = [x - HW, y], Nv = [x, y - HH];
  const edges = [[E, Sv], [Wv, Nv], [Sv, Wv], [Nv, E]];
  if (G.far) return;
  ctx.lineWidth = 2.5; ctx.strokeStyle = t.water ? sh([150, 110, 70]) : sh([170, 170, 165]);
  ctx.beginPath();
  for (let k = 0; k < 4; k++) if (!c[k]) {
    const [a, b] = edges[k]; const ix = (x - (a[0] + b[0]) / 2) * .08, iy = (y - (a[1] + b[1]) / 2) * .08;
    ctx.moveTo(a[0] + ix, a[1] + iy); ctx.lineTo(b[0] + ix, b[1] + iy);
  }
  ctx.stroke();
  if (G.cam.z > .45) {
    const mids = [[HW / 2, HH / 2], [-HW / 2, -HH / 2], [-HW / 2, HH / 2], [HW / 2, -HH / 2]];
    ctx.strokeStyle = sh([235, 205, 90]); ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath();
    for (let k = 0; k < 4; k++) if (c[k]) { ctx.moveTo(x, y); ctx.lineTo(x + mids[k][0], y + mids[k][1]); }
    ctx.stroke(); ctx.setLineDash([]);
  }
  if (G.light.night && (gx + gy) % 3 === 0) { ctx.fillStyle = 'rgba(255,220,130,.25)'; ctx.beginPath(); ctx.ellipse(x, y, 12, 6, 0, 0, 7); ctx.fill(); }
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

function drawGround(t, x, y, gx, gy, i) {
  if (G.ask('drawGround', t, x, y, gx, gy, i)) return;
  if (t.water) {
    const m = .9 + .08 * Math.sin(G.time * 1.4 + gx * .7 + gy * .45);
    poly(diamond(x, y, 1.02), sh(G.filter('waterColor', [50, 128, 200], t, i), m));
    return;
  }
  const a = G.map[G.anchorOf(i)], def = G.buildings[a.b];
  let g = [98 + t.v * 12, 166 + t.v * 10, 76];
  g = G.filter('groundColor', g, t, i);
  if (G.isZone(t.b) && t.lvl && t.b !== 'R') g = [168, 168, 160];
  if (def && def.ground) g = def.ground;
  poly(diamond(x, y, 1.02), sh(g, .95 + t.v * .07));
  if (G.isZone(t.b) && t.lvl === 0) {
    poly(diamond(x, y, .84), sh(ZONE_TINT[t.b], .9));
    if (G.cam.z > .5) outline(diamond(x, y, .84), sh(ZONE_TINT[t.b], .6), null, 1);
  }
}

function drawTile(gx, gy) {
  const N = G.N, i = gy * N + gx, t = G.map[i], x = (gx - gy) * HW, y = (gx + gy) * HH - t.h * G.EL;
  drawSides(t, x, y, gx, gy);
  drawGround(t, x, y, gx, gy, i);
  if (t.b === 'road') drawRoad(t, x, y, gx, gy);
  if (G.overlay) {
    const o = G.overlays.find(o => o.id === G.overlay);
    const oc = o && o.color(i); if (oc) poly(diamond(x, y, 1), oc);
  }
  if (!G.owned[i]) poly(diamond(x, y, 1.02), 'rgba(10,14,30,.45)');
  if (t.tree && !t.b) { const s = gx * 131 + gy; tree(x - 10, y - 1, .9, s); tree(x + 9, y + 1, .8, s + 1); tree(x, y + 6, 1, s + 2); }
  if (G.isZone(t.b)) { if (!G.ask('drawZone', t, x, y, gx, gy, i)) drawZone(t, x, y, gx, gy); }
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
const CAR_COLORS = [[220, 60, 60], [60, 120, 220], [240, 240, 240], [250, 200, 40], [40, 40, 50], [80, 180, 90], [240, 140, 40]];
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
// a small car at world position along a→b (used by core cars and available to features)
G.drawCar = (a, b, p, color, lane = 4.5) => {
  const N = G.N, ax = a % N, ay = (a / N) | 0, bx = b % N, by = (b / N) | 0;
  const gx = ax + (bx - ax) * p, gy = ay + (by - ay) * p;
  const h = G.map[a].h + (G.map[b].h - G.map[a].h) * p;
  let x = (gx - gy) * HW, y = (gx + gy) * HH - h * G.EL;
  const dx = (bx - ax - (by - ay)) * HW, dy = (bx - ax + by - ay) * HH, len = Math.hypot(dx, dy) || 1;
  x += -dy / len * lane; y += dx / len * lane * .5;
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x, y + 1, 5, 2.4, 0, 0, 7); ctx.fill();
  box(x, y, .13, 4, color);
  if (G.light.night) { ctx.fillStyle = '#fff2b0'; ctx.beginPath(); ctx.arc(x + dx / len * 4, y + dy / len * 4 - 2, 1.3, 0, 7); ctx.fill(); }
};
G.on('sprites', list => {
  for (const c of cars) {
    const N = G.N, ax = c.a % N, ay = (c.a / N) | 0, bx = c.b % N, by = (c.b / N) | 0;
    list.push({ gx: ax + (bx - ax) * c.p, gy: ay + (by - ay) * c.p, draw: () => G.drawCar(c.a, c.b, c.p, c.c) });
  }
});

// ---------- frame ----------
G.hover = -1;
G.draw = dt => {
  const f = G.calcLight();
  G.far = G.cam.z < .45; // simpler drawing when zoomed far out (details are too small to see)
  const W = G.W, H = G.H, DPR = G.DPR, cam = G.cam, N = G.N;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const sky = G.filter('skyColor', [120 * f + 14 * (1 - f), 178 * f + 20 * (1 - f), 212 * f + 44 * (1 - f)].map(v => v | 0));
  ctx.fillStyle = `rgb(${sky})`; ctx.fillRect(0, 0, W, H);
  let sx = 0, sy = 0;
  if (G.shakeAmt > .05) { sx = (Math.random() - .5) * G.shakeAmt * 2; sy = (Math.random() - .5) * G.shakeAmt * 2; G.shakeAmt *= Math.pow(.02, dt); } else G.shakeAmt = 0;
  const z = cam.z;
  ctx.setTransform(DPR * z, 0, 0, DPR * z, DPR * (W / 2 - cam.x * z + sx), DPR * (H / 2 - cam.y * z + sy));
  // the ground slab under the map
  const D = 22, lW = [-(N - 1) * HW - HW, (N - 1) * HH], bS = [0, (2 * N - 2) * HH + HH], rE = [(N - 1) * HW + HW, (N - 1) * HH];
  poly([lW[0], lW[1], bS[0], bS[1], bS[0], bS[1] + D, lW[0], lW[1] + D], sh([120, 86, 56], .8));
  poly([bS[0], bS[1], rE[0], rE[1], rE[0], rE[1] + D, bS[0], bS[1] + D], sh([140, 100, 64], .95));
  const vx0 = cam.x - W / 2 / z - G.TW * 2, vx1 = cam.x + W / 2 / z + G.TW * 2, vy0 = cam.y - H / 2 / z - G.TH * 2, vy1 = cam.y + H / 2 / z + 140;
  const sprites = []; G.emit('sprites', sprites);
  const buckets = new Map();
  for (const s of sprites) { const k = Math.round(s.gx + s.gy); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(s); }
  for (let s = 0; s <= 2 * N - 2; s++) {
    const y = s * HH; if (y < vy0 || y > vy1 + 40) continue;
    for (let gx = Math.max(0, s - N + 1); gx <= Math.min(N - 1, s); gx++) {
      const gy = s - gx, x = (gx - gy) * HW;
      if (x < vx0 || x > vx1) continue;
      drawTile(gx, gy);
    }
    const bc = buckets.get(s); if (bc) for (const sp of bc) { try { sp.draw(); } catch (e) { console.error(e); } }
  }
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
  const L = G.filter('light', .4 + .6 * f);
  Object.assign(G.light, { f, L, NT: 1 - f, night: f < .35 });
  return f;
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
