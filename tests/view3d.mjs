// 3D mode: the city mesh builds for every kind of tile without errors or broken numbers.  node tests/view3d.mjs
import { boot, buildTestCity, runDays } from './harness.mjs';
const { G, errors, flush } = boot();
const fail = msg => { console.error('FAIL:', msg); if (errors.length) console.error(errors.slice(0, 5).join('\n---\n')); process.exit(1); };
if (!G.view3d || !G.view3d.buildMesh) fail('G.view3d.buildMesh missing');
G.newCity({ name: 'Cube', seed: 42 }); flush();
const c = buildTestCity(G); runDays(G, 300); flush();
G.money += 1e8; G.S.pop = Math.max(G.S.pop, 1e6); // unlock everything
const types = new Set();
for (const t of G.tools) {
  G.setTool(t.id);
  for (let k = 0; k < 6; k++) { const i = G.idx(c - 14 + k * 5, c + 14 - (k % 2) * 5); if (G.canPlace(i).ok) { G.applyTool(i, false); } }
}
flush();
for (const t of G.map) if (t.b) types.add(t.b);
const n = G.view3d.buildMesh();
if (!(n > 1000)) fail(`mesh too small: ${n} vertices`);
G.overlay = G.overlays[0].id; const n2 = G.view3d.buildMesh(); G.overlay = '';
if (!(n2 > 1000)) fail('mesh with an overlay failed');
if (errors.length) fail(`${errors.length} error(s)`);
// every building type (stamped straight onto the map), then no NaN numbers in the mesh
let x = 2;
for (const type of Object.keys(G.buildings)) {
  const s = G.buildings[type].size || 1; if (x + s >= G.N) break;
  const a = G.idx(x, 2);
  for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) { const j = G.idx(x + dx, 2 + dy); Object.assign(G.map[j], { b: j === a ? type : 'part', p: j === a ? -1 : a, lvl: 1, water: false, tree: false }); types.add(type); }
  x += s + 1;
}
for (const lvl of [0, 1, 2, 3]) for (const z of ['R', 'C', 'I']) { const j = G.idx(2 + lvl * 4 + 'RCI'.indexOf(z), 8); Object.assign(G.map[j], { b: z, lvl, p: -1 }); }
const n3 = G.view3d.buildMesh(), buf = G.view3d.lastBuffer();
for (let k = 0; k < buf.length; k++) if (!Number.isFinite(buf[k])) fail('NaN in mesh at ' + k);
if (errors.length) fail(`${errors.length} error(s)`);
console.log(`OK  view3d: ${n3} vertices, tile kinds: ${[...types].join(',')}`);
