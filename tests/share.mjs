// Share city test:  node tests/share.mjs
// encode -> decode gives back the same city; view-only mode can't build or save and never touches the viewer's own saves.
import { boot, buildTestCity, runDays, put } from './harness.mjs';
const fail = (m, errors = []) => { console.error('FAIL:', m); if (errors.length) console.error(errors.slice(0, 5).join('\n---\n')); process.exit(1); };
const web = W => Object.assign(W, { TextEncoder, TextDecoder, CompressionStream, DecompressionStream });

// --- the sharer builds a city and makes a link ---
let A = boot(); web(A.window);
A.G.newCity({ name: 'Sharetown', seed: 7 }); A.flush();
buildTestCity(A.G); runDays(A.G, 120); A.flush();
const orig = A.G.serialize(); delete orig.id;
const code = await A.G.share.encode(orig);
if (code[0] !== 'z') fail('expected deflate-raw packing, got ' + code[0]);
if (!/^[A-Za-z0-9_-]+$/.test(code)) fail('link data is not base64url');
const back = await A.G.share.decode(code); delete back.id;
if (JSON.stringify(back) !== JSON.stringify(orig)) fail('round trip changed the city');
const link = await A.G.share.link();
if (!link.includes('#see=z')) fail('link has no #see= data: ' + link.slice(0, 40));
const plainLen = JSON.stringify(orig).length;
// without CompressionStream it still works (plain packing)
const CS = A.window.CompressionStream; delete A.window.CompressionStream;
const plain = await A.G.share.encode(orig); A.window.CompressionStream = CS;
if (plain[0] !== 'j') fail('fallback packing not used');
const back2 = await A.G.share.decode(plain); delete back2.id;
if (JSON.stringify(back2) !== JSON.stringify(orig)) fail('plain round trip changed the city');
// a friend whose browser has no DecompressionStream can still open a packed link (built-in inflate)
const DS = A.window.DecompressionStream; delete A.window.DecompressionStream;
const back3 = await A.G.share.decode(code); delete back3.id;
const zl = await import('node:zlib');
const gz = 'g' + zl.gzipSync(Buffer.from(JSON.stringify(orig))).toString('base64url');
const back4 = await A.G.share.decode(gz); delete back4.id;
A.window.DecompressionStream = DS;
if (JSON.stringify(back3) !== JSON.stringify(orig) || JSON.stringify(back4) !== JSON.stringify(orig)) fail('fallback inflate changed the city');
// a tiny link that unpacks to a huge pile of data is refused (stream and fallback) instead of filling the memory
{ const bomb = 'z' + zl.deflateRawSync(Buffer.alloc(40 << 20, 32)).toString('base64url');
  for (const off of [false, true]) {
    if (off) delete A.window.DecompressionStream;
    let ok = false; try { await A.G.share.unpack(bomb); ok = true; } catch (e) { }
    A.window.DecompressionStream = DS;
    if (ok) fail('decompression bomb accepted' + (off ? ' (fallback)' : ''));
  } }
// a big link that barely packs (over 8 MiB packed, over 32 MiB unpacked) is refused by the fallback too, without a giant buffer first
{ const txt = Buffer.alloc((33 << 20) + 2, 97); txt[0] = txt[txt.length - 1] = 34;
  for (let i = 1; i < txt.length - 1; i++) txt[i] = 97 + ((i * 2654435761) >>> 27);
  const big = 'z' + zl.deflateRawSync(txt, { level: 0 }).toString('base64url');
  delete A.window.DecompressionStream;
  let ok = false; try { await A.G.share.unpack(big); ok = true; } catch (e) { }
  A.window.DecompressionStream = DS;
  if (ok) fail('oversized link accepted by the fallback'); }
// broken links are refused, and no HTML gets through in names
for (const bad of ['', 'z', 'zAAAA', 'j!!', 'jAAAA', 'q' + code.slice(1), code.slice(0, code.length >> 1)]) {
  let ok = false; try { await A.G.share.decode(bad); ok = true; } catch (e) { }
  if (ok) fail('broken link accepted: ' + bad.slice(0, 20));
}
const evil = structuredClone(orig); evil.cityName = '<img src=x onerror=alert(1)>Bad'; evil.ext.__proto__x = 1;
const ev = await A.G.share.decode(await A.G.share.encode(evil));
if (/[<>]/.test(ev.cityName)) fail('HTML left in the city name');
if (A.errors.length) fail('sharer errors', A.errors);
const sharedPop = A.G.S.pop, sharedRoads = A.G.map.filter(t => t.b === 'road').length;
A = null;

// --- a friend with their own saved city opens the link ---
const B = boot(); web(B.window);
const G = B.G;
G.newCity({ name: 'Mytown', seed: 3 }); B.flush();
G.tool = 'road'; G.money += 1e5; put(G, 'road', 5, 5); G.save(); B.flush();
const before = JSON.stringify([...B.store.entries()].sort());
const myId = G.cityId;
if (!(await G.share.view(code))) fail('view mode did not open');
B.flush();
if (!G.viewOnly || !G.playing) fail('not in view-only mode');
if (G.cityName !== 'Sharetown') fail('wrong city shown: ' + G.cityName);
if (G.map.filter(t => t.b === 'road').length !== sharedRoads) fail('shared roads missing');
if (G.cityId === myId) fail('viewer city id reused');
// can't build, bulldoze, change taxes, start a city or save
G.setTool('road'); if (G.tool !== 'inspect') fail('build tool picked in view mode: ' + G.tool);
G.setTool('bulldoze'); if (G.tool !== 'inspect') fail('bulldoze picked in view mode');
G.setTool('pan'); if (G.tool !== 'pan') fail('Move tool should work');
const road = G.map.findIndex(t => t.b === 'road');
for (const t of G.tools) { G.tool = t.id; G.applyTool(road, false); G.applyTool(0, false); }
if (G.map[road].b !== 'road') fail('a tool changed the shared city');
const tax = G.tax; G.$('taxUp').onclick(); G.$('taxDn').onclick(); if (G.tax !== tax) fail('tax changed in view mode');
if (G.save() !== false) fail('save allowed in view mode');
if (G.newCity({ name: 'Nope' }) !== false || G.cityName !== 'Sharetown') fail('new city allowed in view mode');
G.buildToolbar();
runDays(G, 90); B.flush(); // time runs (cars move) but nothing is saved
const after = JSON.stringify([...B.store.entries()].sort());
if (after !== before) fail('view mode wrote to localStorage');
if (G.cities().length !== 1 || G.cities()[0].name !== 'Mytown') fail('viewer city list changed');
const mine = G.loadSave(myId); if (!mine || mine.cityName !== 'Mytown') fail('own save damaged');
if (B.errors.length) fail('viewer errors', B.errors);

// --- a broken link goes back to the normal game ---
const C = boot(); web(C.window);
if (await C.G.share.view('zNotACity')) fail('broken link opened');
C.flush();
if (C.G.viewOnly) fail('still view-only after a broken link');
if (C.errors.length) fail('broken-link errors', C.errors);
console.log(`OK  share: round trip (${plainLen} chars of city -> ${code.length} in the link), plain fallback, broken links refused, view-only can't build/save, own save untouched (pop ${sharedPop})`);
process.exit(0);
