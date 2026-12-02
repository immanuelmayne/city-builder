// City Builder input: mouse, touch (tap, drag-paint, pan, pinch), wheel and keyboard.
// Hooks: G.ask('inspectClick', i, sx, sy) -> true to handle an Inspect click yourself (e.g. clicking a citizen)
//        G.ask('pointerTool', i, sx, sy) -> true to handle a click with the current tool yourself
//        G.ask('key', e) -> true when a feature used the key
(() => {
'use strict';
const cv = G.canvas;
const pointers = new Map(); let drag = null;
function line(a, b, fn) { // grid line, one axis step at a time so roads stay connected
  const N = G.N;
  let x0 = a % N, y0 = (a / N) | 0; const x1 = b % N, y1 = (b / N) | 0;
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 400; guard++) {
    fn(y0 * N + x0);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; } else { err += dx; y0 += sy; }
  }
}
G.gridLine = line;
function use(tile, sx, sy, dragging) {
  if (!G.playing) return;
  if (G.tool === 'inspect' && !dragging && G.ask('inspectClick', tile, sx, sy)) return;
  if (G.ask('pointerTool', tile, sx, sy, dragging)) return;
  G.applyTool(tile, dragging);
}
function startPaint(tile, sx, sy) { drag = { mode: 'paint', last: tile }; use(tile, sx, sy, false); }
const isDrag = () => { const T = G.TOOL[G.tool]; return T && T.drag; };

cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [p1, p2] = [...pointers.values()];
    drag = { mode: 'pinch', d: Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1, z: G.cam.z, mx: (p1.x + p2.x) / 2, my: (p1.y + p2.y) / 2 };
    return;
  }
  if (pointers.size > 2) return;
  if (e.button === 1 || e.button === 2 || G.tool === 'pan') { drag = { mode: 'pan', x: e.clientX, y: e.clientY, cx: G.cam.x, cy: G.cam.y }; return; }
  const tile = G.pick(e.clientX, e.clientY);
  if (e.pointerType === 'touch') { drag = { mode: 'pending', x: e.clientX, y: e.clientY, tile }; return; }
  startPaint(tile, e.clientX, e.clientY);
});
cv.addEventListener('pointermove', e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (e.pointerType !== 'touch') G.hover = G.pick(e.clientX, e.clientY);
  G.mouse = { x: e.clientX, y: e.clientY };
  if (!drag) return;
  if (drag.mode === 'pinch' && pointers.size >= 2) {
    const [p1, p2] = [...pointers.values()];
    const d = Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1, mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
    G.cam.x -= (mx - drag.mx) / G.cam.z; G.cam.y -= (my - drag.my) / G.cam.z; drag.mx = mx; drag.my = my;
    G.zoomAt(mx, my, drag.z * d / drag.d); return;
  }
  if (drag.mode === 'pan') { G.cam.x = drag.cx - (e.clientX - drag.x) / G.cam.z; G.cam.y = drag.cy - (e.clientY - drag.y) / G.cam.z; G.clampCam(); return; }
  if (drag.mode === 'pending') {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 10) {
      if (isDrag()) startPaint(drag.tile, drag.x, drag.y);
      else drag = { mode: 'pan', x: e.clientX, y: e.clientY, cx: G.cam.x, cy: G.cam.y };
    } else return;
  }
  if (drag.mode === 'paint' && isDrag()) {
    const tile = G.pick(e.clientX, e.clientY);
    if (tile >= 0 && tile !== drag.last) {
      if (drag.last >= 0) line(drag.last, tile, i => { if (i !== drag.last) use(i, e.clientX, e.clientY, true); });
      else use(tile, e.clientX, e.clientY, true);
      drag.last = tile;
    }
  }
});
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (drag && drag.mode === 'pending' && e.type === 'pointerup') use(drag.tile, drag.x, drag.y, false);
  if (pointers.size === 0) drag = null;
  else if (drag && drag.mode === 'pinch') drag = null;
}
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);
cv.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') G.hover = -1; });
cv.addEventListener('wheel', e => { e.preventDefault(); G.zoomAt(e.clientX, e.clientY, G.cam.z * (e.deltaY < 0 ? 1.12 : 1 / 1.12)); }, { passive: false });

const keys = new Set();
G.keys = keys;
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
  keys.add(e.key.toLowerCase());
  if (!G.playing) return;
  if (G.ask('key', e)) return;
  if (e.key === ' ') { e.preventDefault(); G.setSpeed(G.speed ? 0 : 1); }
  const main = G.tools.filter(t => !t.cat && t.id !== 'pan');
  const n = '1234567890'.indexOf(e.key); if (n >= 0 && main[n]) G.setTool(main[n].id);
  if (e.key.toLowerCase() === 'b') G.setTool('bulldoze');
  if (e.key === 'Escape') { G.setTool('inspect'); G.sel = -1; G.renderInfo(); }
  if (e.key === '+' || e.key === '=') G.zoomAt(G.W / 2, G.H / 2, G.cam.z * 1.15);
  if (e.key === '-') G.zoomAt(G.W / 2, G.H / 2, G.cam.z / 1.15);
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
G.keyPan = dt => {
  const v = 650 * dt / G.cam.z, c = G.cam;
  if (keys.has('a') || keys.has('arrowleft')) c.x -= v;
  if (keys.has('d') || keys.has('arrowright')) c.x += v;
  if (keys.has('w') || keys.has('arrowup')) c.y -= v;
  if (keys.has('s') || keys.has('arrowdown')) c.y += v;
  G.clampCam();
};
})();
