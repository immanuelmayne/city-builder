// Splash Park: a water park that floats ON the water (it can only be built on lakes and the sea). 2x2 tiles.
// It cleans the air (a lot more than a park does), makes the people around it happier, and is solid to walk into.
// Uses: G.registerBuilding (js/core.js: green [strength, radius] also removes pollution), G.view3d.ART, G.on('walkBlocked').
(() => {
'use strict';
if (!G.registerBuilding || !G.lmKit) return;
const TYPE = 'seapark', COST = 4000, SIZE = 2;
const g = G.gfx, ctx = g.ctx, sh = g.sh;
const { P, quad, rbox, line } = G.lmKit;

function drawSeaPark(t, x, y) {
  const wob = (a, f = 1) => Math.sin(G.time * f + a);
  quad(x, y, -.95, .95, -.95, .95, 0, sh([232, 214, 160]));           // sandy deck
  quad(x, y, -.8, .8, -.8, .8, 0, sh([60, 175, 230]));                  // the pool
  quad(x, y, -.55, .55, -.55, .55, 0, sh([105, 215, 245]));
  ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1;
  for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.ellipse(x, y, 10 + k * 8 + wob(k, 2) * 1.5, 5 + k * 4, 0, .2, 2.8); ctx.stroke(); }
  // a tower with three bright slides
  rbox(x, y, -.95, -.6, -.95, -.6, 52, [240, 240, 245]);
  const [tx, ty] = P(x, y, -.78, -.78), top = [tx, ty - 54];
  [['#ff4d6d', 0], ['#ffd23f', 1], ['#3ac0ff', 2]].forEach(([c, k]) => {
    ctx.strokeStyle = c; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(top[0], top[1] + k * 3);
    ctx.bezierCurveTo(top[0] + 34 + k * 6, top[1] - 4, top[0] + 4 + k * 20, top[1] + 52, x - 4 + k * 12, y + 6 + k * 2); ctx.stroke(); ctx.lineCap = 'butt'; });
  // swimmers, splashes and a flag
  for (let k = 0; k < 4; k++) { const a = G.time * .6 + k * 1.6; ctx.fillStyle = ['#ff6b6b', '#ffd23f', '#6ee07a', '#fff'][k]; ctx.fillRect(x + 6 + Math.cos(a) * 14, y + 6 + Math.sin(a) * 6 - 2, 3, 3); }
  for (let k = 0; k < 6; k++) { const p = (G.time * 1.4 + k / 6) % 1; ctx.fillStyle = `rgba(255,255,255,${1 - p})`; ctx.fillRect(x - 6 + (k % 3) * 14 + Math.sin(k * 7) * 3, y + 10 - p * 16, 2, 2); }
  const [px, py] = P(x, y, .6, -.6); line(px, py, px, py - 20, '#777', 1);
  ctx.fillStyle = '#ff6b6b'; ctx.beginPath(); ctx.moveTo(px, py - 20); ctx.lineTo(px + 9 + wob(1, 3) * 1.5, py - 17); ctx.lineTo(px, py - 14); ctx.fill();
}

G.registerBuilding(TYPE, {
  name: 'Splash Park', icon: '🛝', size: SIZE, cost: COST, upkeep: 0, power: 0, water: 0, burnable: false, onWater: true,
  green: [3, 6], ground: [232, 214, 160], mapColor: [60, 190, 255], draw: drawSeaPark,
  desc: 'A water park that floats on the water! Cleans the air and makes people happy.',
  tool: { cat: 'service', name: 'Splash Park', tip: `🌊 Build it ON THE WATER only. Slides and pools! Cleans pollution far away and makes people happy. $${COST}`,
    canPlace: i => {
      for (const j of G.toolFootprint(i, G.TOOL[TYPE])) {
        if (j < 0) return { ok: false, reason: "It doesn't fit here." };
        const u = G.map[j];
        if (!u.water) return { ok: false, reason: '🌊 Water parks go IN the water! Pick a lake or the sea.' };
        if (u.b) return { ok: false, reason: 'Something is in the way. Bulldoze 🚜 it first.' };
        if (!G.owned[j]) return { ok: false, reason: "You don't own all of this water." };
      }
      return { ok: true, cost: COST };
    } },
});

// happier people: each Splash Park adds a little to the city's happiness (up to 5 of them count)
G.on('recompute', S => { S.happy += Math.min(5, (S.counts[TYPE] || 0)) * 1.5; });

// solid: you can swim up to a water park but not through it
G.on('walkBlocked', (x, z) => {
  const N = G.N, gx = Math.floor(x), gz = Math.floor(z);
  if (gx < 0 || gz < 0 || gx >= N || gz >= N) return false;
  const i = gz * N + gx, t = G.map[i];
  return !!t && (t.b === TYPE || (t.b === 'part' && G.map[G.anchorOf(i)].b === TYPE));
});

// 3D look: a sandy deck, a pool, a tower with coloured slides and a flag
G.on('ready', () => {
  const V = G.view3d; if (!V || !V.ART || !V.mesh) return;
  const { flat, box, C } = V.mesh;
  V.ART[TYPE] = (t, x, z, y) => {
    flat(x - .98, z - .98, x + .98, z + .98, y + .012, C([232, 214, 160]));
    flat(x - .8, z - .8, x + .8, z + .8, y + .02, C([60, 175, 230]));
    flat(x - .5, z - .3, x + .7, z + .7, y + .026, C([110, 218, 246]));
    const tw = box(x - .72, z - .72, .3, .3, y, 1.0, [240, 240, 245], true);
    for (const [k, c] of [[0, [255, 77, 109]], [1, [255, 210, 63]], [2, [58, 192, 255]]]) for (let s = 0; s < 8; s++) box(x - .55 + s * .1 + k * .08, z - .5 + s * .14 + k * .18, .09, .09, y + .95 - s * .1, .04, c);
    box(x + .7, z - .7, .03, .03, y, .5, [120, 120, 125]); box(x + .8, z - .7, .18, .03, y + .38, .1, [255, 107, 107]);
    for (let k = 0; k < 3; k++) { const a = G.time * .6 + k * 2.1; box(x + .1 + Math.cos(a) * .35, z + .25 + Math.sin(a) * .3, .1, .1, y + .03, .04, [[255, 210, 63], [255, 107, 107], [255, 255, 255]][k]); }
    return tw;
  };
});
})();
