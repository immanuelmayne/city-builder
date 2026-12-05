// Stores 🛍️: a Car Shop 🚗 (2x2, shiny cars out front) and a Pet Store 🐶 (1x1, big paw sign).
// One-time cost, no monthly upkeep. Each one gives some jobs and makes people a little happier.
// In 3D walk mode you can go inside them (features/interiors.js).
// Shared: G.STORE_TYPES = { carshop: {...}, petstore: {...} }
(() => {
'use strict';
const g = G.gfx, ctx = g.ctx, sh = g.sh;

const STORES = G.STORE_TYPES = {
  carshop: { name: 'Car Shop', icon: '🚗', size: 2, cost: 1500, jobs: 20, happy: 1.5,
    tip: 'Shiny new cars for sale! Gives jobs and makes people happier. Go inside in 3D walk mode.' },
  petstore: { name: 'Pet Store', icon: '🐶', size: 1, cost: 700, jobs: 10, happy: 1.5,
    tip: 'Puppies, kittens, bunnies and fish! Gives jobs and makes people happier. Go inside in 3D walk mode.' },
};
G.registerCategory('shop', '🛍️', 'Stores');

// ---------- 2D pictures ----------
function car2d(x, y, col) {
  g.box(x, y, .2, 4, col);
  g.box(x, y - 4, .12, 3.5, [200, 228, 245]);
  g.box(x, y - 7.5, .12, .8, col);
}
function drawCarShop(t, x, y, gx, gy) {
  const lit = G.light.night;
  // car lot with white parking lines
  g.poly(g.diamond(x, y, 1.9), sh([150, 150, 156]));
  ctx.strokeStyle = sh([235, 235, 235]); ctx.lineWidth = 1;
  for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(x + k * 24 - 6, y + 18 - Math.abs(k) * 8); ctx.lineTo(x + k * 24 + 6, y + 24 - Math.abs(k) * 8); ctx.stroke(); }
  // glass showroom
  const bx = x, by = y - 8;
  g.box(bx, by, 1.1, 24, [232, 236, 242]);
  g.stripe(bx, by, 1.1, 2, 19, lit ? [255, 222, 140] : [120, 186, 228]);
  ctx.fillStyle = sh([235, 240, 245]);
  for (const [ax, ay, ex, ey] of [[bx - 35, by, bx, by + 17.6], [bx, by + 17.6, bx + 35, by]]) // window frames
    for (let k = 1; k < 4; k++) { const u = k / 4; ctx.fillRect(ax + (ex - ax) * u - .6, ay + (ey - ay) * u - 19, 1.2, 17); }
  g.stripe(bx, by, 1.1, 19, 24, [220, 50, 50]);
  // a car inside, seen through the glass
  car2d(bx - 12, by + 8, [250, 210, 40]);
  // big sign on the roof
  const sy = by - 24 - 17.6 * .3;
  ctx.fillStyle = sh([60, 60, 70]); ctx.fillRect(bx - 1, sy - 4, 2, 6);
  ctx.fillStyle = lit ? '#fff6d0' : sh([255, 255, 255]); ctx.fillRect(bx - 22, sy - 16, 44, 13);
  ctx.strokeStyle = sh([220, 50, 50]); ctx.lineWidth = 1.5; ctx.strokeRect(bx - 22, sy - 16, 44, 13);
  ctx.fillStyle = '#d83a3a'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🚗 CARS', bx, sy - 6.5);
  // shiny cars parked out front
  car2d(x - 26, y + 14, [220, 60, 60]); car2d(x, y + 22, [60, 120, 220]); car2d(x + 26, y + 14, [80, 190, 100]);
  // balloons
  const bob = Math.sin(G.time * 2) * 1.5;
  [['#ff5b5b', 48, 0], ['#ffd23f', 54, -4], ['#5bb4ff', 44, -6]].forEach(([c, dx, dy]) => {
    ctx.strokeStyle = 'rgba(80,80,80,.7)'; ctx.lineWidth = .6; ctx.beginPath(); ctx.moveTo(x + 50, y + 2); ctx.lineTo(x + dx, y - 16 + dy + bob); ctx.stroke();
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x + dx, y - 19 + dy + bob, 3, 3.6, 0, 0, 7); ctx.fill();
  });
  void gx; void gy;
}
function paw(cx, cy, r, col) {
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.ellipse(cx, cy + r * .25, r * .5, r * .4, 0, 0, 7); ctx.fill();
  for (const [dx, dy] of [[-.55, -.25], [-.2, -.6], [.2, -.6], [.55, -.25]]) { ctx.beginPath(); ctx.ellipse(cx + dx * r, cy + dy * r, r * .2, r * .24, 0, 0, 7); ctx.fill(); }
}
function drawPetStore(t, x, y) {
  const lit = G.light.night;
  g.box(x, y, .78, 17, [250, 236, 214]);
  g.stripe(x, y, .78, 2, 10, lit ? [255, 222, 140] : [140, 205, 235]);
  // stripy awning
  const hw = G.HW * .8, hh = G.HH * .8;
  for (let k = 0; k < 8; k++) {
    ctx.fillStyle = sh(k % 2 ? [255, 255, 255] : [60, 180, 170], k < 4 ? .8 : .95);
    const u0 = (k % 4) / 4, u1 = u0 + .25, [ax, ay, bx, by] = k < 4 ? [x - hw, y, x, y + hh] : [x, y + hh, x + hw, y];
    ctx.beginPath(); ctx.moveTo(ax + (bx - ax) * u0, ay + (by - ay) * u0 - 13); ctx.lineTo(ax + (bx - ax) * u1, ay + (by - ay) * u1 - 13);
    ctx.lineTo(ax + (bx - ax) * u1 + (k < 4 ? -2 : 2), ay + (by - ay) * u1 - 8); ctx.lineTo(ax + (bx - ax) * u0 + (k < 4 ? -2 : 2), ay + (by - ay) * u0 - 8); ctx.closePath(); ctx.fill();
  }
  // round paw sign on the roof
  const sy = y - 17 - 13;
  ctx.fillStyle = sh([90, 70, 60]); ctx.fillRect(x - 1, sy + 6, 2, 8);
  ctx.fillStyle = lit ? '#ffd0e0' : sh([255, 150, 185]); ctx.beginPath(); ctx.arc(x, sy, 9, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.stroke();
  paw(x, sy + 1, 6.5, '#7a4a32');
  // a little dog by the door, wagging
  const dx = x + 12, dy = y + 9, wag = Math.sin(G.time * 10) * 1.5;
  ctx.fillStyle = sh([200, 150, 90]); ctx.fillRect(dx - 4, dy - 4, 8, 3.5); ctx.fillRect(dx + 3, dy - 7, 3.5, 3.5);
  ctx.fillRect(dx - 4, dy - .5, 1.2, 2); ctx.fillRect(dx + 2.5, dy - .5, 1.2, 2);
  ctx.strokeStyle = sh([200, 150, 90]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(dx - 4, dy - 3.5); ctx.lineTo(dx - 6.5, dy - 6.5 + wag); ctx.stroke();
}

G.registerBuilding('carshop', {
  name: 'Car Shop', icon: '🚗', size: 2, cost: STORES.carshop.cost, upkeep: 0, ground: [150, 150, 156], desc: STORES.carshop.tip,
  tool: { cat: 'shop', tip: STORES.carshop.tip }, draw: drawCarShop,
});
G.registerBuilding('petstore', {
  name: 'Pet Store', icon: '🐶', size: 1, cost: STORES.petstore.cost, upkeep: 0, desc: STORES.petstore.tip,
  tool: { cat: 'shop', tip: STORES.petstore.tip }, draw: drawPetStore,
});

// ---------- jobs and happiness ----------
G.on('recompute', S => {
  let jobs = 0, happy = 0;
  for (const [type, d] of Object.entries(STORES)) { const n = (S.counts && S.counts[type]) || 0; jobs += n * d.jobs; happy += n * d.happy; }
  if (!jobs) return;
  S.cj += jobs;
  const workers = S.workers || 0, before = S.unemp || 0;
  const now = workers > 0 ? Math.max(0, workers - S.cj - S.ij) / workers : 0;
  S.unemp = now; S.happy += Math.min(6, happy) + (before - now) * 35;
  // the core worked out zone demand before these jobs were added: more jobs -> more people want to move in, fewer shops needed
  const pop = S.pop || 0;
  S.demR += jobs / (45 + pop * .08); S.demC -= jobs / (20 + pop * .04);
});
G.on('infoRows', (rows, i) => {
  const t = G.map[G.anchorOf(i)], d = STORES[t.b];
  if (d) rows.push(['💼 Jobs', d.jobs], ['😊 Happiness', `+${d.happy}`], ['🚪 Go inside', 'In 3D, walk 🚶 to the door and press E']);
  return rows;
});

// ---------- 3D looks (features/view3d.js) ----------
G.on('ready', () => {
  const V = G.view3d; if (!V || !V.ART || !V.mesh) return;
  const { box, flat, cyl, C, PX } = V.mesh;
  const car = (x, z, y, col, alongZ) => {
    const w = alongZ ? .14 : .26, d = alongZ ? .26 : .14;
    box(x, z, w, d, y, .07, col);
    box(x, z, w * (alongZ ? .86 : .55), d * (alongZ ? .55 : .86), y + .07, .05, [200, 228, 245]);
    return y + .12;
  };
  V.ART.carshop = (t, x, z, y) => {
    flat(x - .95, z - .95, x + .95, z + .95, y + .004, C([150, 150, 156]));
    for (let k = 0; k < 4; k++) flat(x + .45, z - .8 + k * .45, x + .95, z - .78 + k * .45, y + .008, C([235, 235, 235]));
    const bx = x - .3, bz = z - .3;
    const top = box(bx, bz, 1.2, 1.2, y, 26 * PX, G.light.night ? [255, 222, 140] : [150, 200, 230], true);
    box(bx, bz, 1.24, 1.24, top - 5 * PX, 5 * PX, [220, 50, 50]);
    box(bx, bz + .55, .7, .05, top, .16, [255, 255, 255]); box(bx, bz + .58, .6, .01, top + .03, .1, [220, 50, 50]);
    car(bx - .2, bz, y, [250, 210, 40], false); car(bx + .2, bz + .2, y, [240, 240, 245], true);
    car(x + .7, z - .55, y, [220, 60, 60], false); car(x + .7, z - .1, y, [60, 120, 220], false);
    car(x + .7, z + .35, y, [80, 190, 100], false); car(x - .1, z + .72, y, [250, 150, 40], true);
    const bob = Math.sin(G.time * 2) * .02;
    [[240, 80, 80], [255, 210, 60], [90, 170, 255]].forEach((c, k) => { box(x + .85, z + .85 - k * .08, .006, .006, y, .4 + k * .04, [90, 90, 90]); cyl(x + .85, z + .85 - k * .08, y + .4 + k * .04 + bob, .05, .1, c, 8, .03); });
    return top + .16;
  };
  V.ART.petstore = (t, x, z, y) => {
    const top = box(x, z, .74, .74, y, 17 * PX, [250, 236, 214], true);
    box(x, z, .82, .82, y + 10 * PX, 2 * PX, [60, 180, 170]);
    box(x, z, .04, .04, top, .1, [90, 70, 60]);
    const sy = top + .1;
    cyl(x, z, sy, .22, .03, [255, 150, 185], 16);
    const pw = [122, 74, 50];
    cyl(x + .03, z + .03, sy + .03, .08, .01, pw, 10);
    for (const [a, b] of [[-.1, -.02], [-.06, -.09], [.02, -.11], [.09, -.07]]) cyl(x + a + .03, z + b + .03, sy + .03, .033, .01, pw, 8);
    // a dog by the door
    const wag = Math.sin(G.time * 10) * .015;
    box(x + .45, z + .2, .08, .035, y, .03, [200, 150, 90]); box(x + .5, z + .2, .03, .03, y + .025, .03, [200, 150, 90]);
    box(x + .4, z + .2 + wag, .03, .008, y + .03, .008, [200, 150, 90]);
    return sy + .04;
  };
});
})();
