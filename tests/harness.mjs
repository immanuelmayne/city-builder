// Headless test harness: loads index.html's scripts in Node with a fake DOM and canvas, so the game logic
// and every draw path can run without a browser. Any console.error (including failed hooks) fails the run.
//   import { boot } from './harness.mjs'; const { G, errors } = boot();
// Run the shared smoke test with:  node tests/smoke.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function fakeCtx() {
  const state = { canvas: { width: 800, height: 600 } };
  return new Proxy(state, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'measureText') return s => ({ width: String(s).length * 6 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') return () => ({ addColorStop() {} });
      if (k === 'getImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      if (k === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      if (k === 'getLineDash') return () => [];
      if (k === 'isPointInPath') return () => false;
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}

function makeDom() {
  const byId = new Map();
  const listeners = {};
  function el(tag = 'div', id = '') {
    const children = [];
    const attrs = {};
    const o = {
      tagName: tag.toUpperCase(), id, style: {}, dataset: {}, children, hidden: false, value: '', textContent: '', className: '',
      _html: '', parentNode: null,
      get innerHTML() { return this._html; },
      set innerHTML(v) { this._html = String(v); children.length = 0; },
      get firstChild() { return children[0] || null; },
      get firstElementChild() { return children[0] || null; },
      classList: { _s: new Set(), add(...c) { c.forEach(x => this._s.add(x)); }, remove(...c) { c.forEach(x => this._s.delete(x)); },
        toggle(c, f) { const on = f === undefined ? !this._s.has(c) : f; on ? this._s.add(c) : this._s.delete(c); return on; }, contains(c) { return this._s.has(c); } },
      appendChild(c) { children.push(c); c.parentNode = o; if (c.id) byId.set(c.id, c); return c; },
      prepend(c) { children.unshift(c); c.parentNode = o; return c; },
      append(...cs) { cs.forEach(c => typeof c === 'object' && o.appendChild(c)); },
      insertBefore(c) { return o.appendChild(c); },
      insertAdjacentHTML() {}, insertAdjacentElement(_, c) { return o.appendChild(c); },
      removeChild(c) { const k = children.indexOf(c); if (k >= 0) children.splice(k, 1); return c; },
      remove() { if (o.parentNode) o.parentNode.removeChild(o); if (o.id && byId.get(o.id) === o) byId.delete(o.id); },
      replaceChildren(...cs) { children.length = 0; cs.forEach(c => o.appendChild(c)); },
      setAttribute(k, v) { attrs[k] = String(v); if (k === 'id') { o.id = v; byId.set(v, o); } }, getAttribute(k) { return attrs[k] ?? null; },
      removeAttribute(k) { delete attrs[k]; }, hasAttribute(k) { return k in attrs; },
      addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
      setPointerCapture() {}, releasePointerCapture() {}, focus() {}, blur() {}, click() { if (typeof o.onclick === 'function') o.onclick({ target: o, preventDefault() {} }); },
      scrollIntoView() {}, animate() { return { finished: Promise.resolve(), cancel() {} }; },
      getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20, x: 0, y: 0 }; },
      querySelector() { return el(); }, querySelectorAll() { return []; }, closest() { return null; }, contains() { return false; },
      getContext() { return fakeCtx(); }, toDataURL() { return 'data:image/png;base64,'; }, toBlob(cb) { cb && cb(null); },
      cloneNode() { return el(tag); }, offsetWidth: 100, offsetHeight: 20, clientWidth: 100, clientHeight: 20, width: 800, height: 600,
    };
    return o;
  }
  const document = {
    getElementById(id) { if (!byId.has(id)) { const e = el(id === 'c' ? 'canvas' : 'div', id); byId.set(id, e); } return byId.get(id); },
    createElement(tag) { return el(tag); }, createElementNS(_, tag) { return el(tag); }, createTextNode(t) { return el('#text'); },
    querySelector() { return el(); }, querySelectorAll() { return []; },
    addEventListener(n, f) { (listeners['doc:' + n] ||= []).push(f); }, removeEventListener() {},
    body: el('body'), head: el('head'), documentElement: el('html'), hidden: false,
    fullscreenElement: null, exitFullscreen() { return Promise.resolve(); },
  };
  return { document, listeners, byId };
}

export function boot({ quiet = true } = {}) {
  const errors = [];
  const { document, listeners } = makeDom();
  const store = new Map();
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k),
    clear: () => store.clear(), key: n => [...store.keys()][n] ?? null, get length() { return store.size; },
  };
  const rafs = [];
  const timers = [];
  const ctxObj = {
    document, localStorage, sessionStorage: localStorage, navigator: { userAgent: 'node', vibrate() {} },
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
    performance: { now: () => Date.now() },
    requestAnimationFrame: f => { rafs.push(f); return rafs.length; }, cancelAnimationFrame() {},
    setTimeout: (f, ms) => { timers.push(f); return timers.length; }, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    addEventListener(n, f) { (listeners[n] ||= []).push(f); }, removeEventListener() {},
    confirm: () => true, alert: () => {}, prompt: () => '',
    Image: class { set src(v) { this._src = v; setTimeout(() => this.onload && this.onload()); } },
    console: {
      log: (...a) => { if (!quiet) console.log(...a); }, info: () => {}, debug: () => {},
      warn: (...a) => { if (!quiet) console.warn(...a); },
      error: (...a) => { errors.push(a.map(x => (x && x.stack) || String(x)).join(' ')); },
    },
    Math, Date, JSON, Map, Set, WeakMap, Array, Object, Number, String, Boolean, Symbol, Promise, Proxy, Reflect, Error, TypeError,
    Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Uint16Array, Int16Array, Int32Array, Uint32Array, ArrayBuffer,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent, structuredClone,
    URL, crypto: globalThis.crypto, TextEncoder, Blob: class { constructor(p) { this.parts = p; } },
  };
  ctxObj.window = ctxObj; ctxObj.globalThis = ctxObj; ctxObj.self = ctxObj;
  vm.createContext(ctxObj);
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const srcs = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);
  for (const s of srcs) {
    const code = fs.readFileSync(path.join(root, s), 'utf8');
    try { vm.runInContext(code, ctxObj, { filename: s }); } catch (e) { errors.push(`${s}: ${e.stack}`); }
  }
  const G = ctxObj.G;
  const flush = () => { while (timers.length) { const f = timers.shift(); try { f(); } catch (e) { errors.push(e.stack); } } };
  return { G, errors, window: ctxObj, flush, store, listeners };
}

// helpers for building test cities
export function clearArea(G, x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = G.map[G.idx(x, y)]; t.water = false; t.tree = false; t.b = ''; t.h = 0; t.p = -1; G.owned[G.idx(x, y)] = 1;
  }
}
export function put(G, tool, x, y) { G.tool = tool; return G.applyTool(G.idx(x, y), true); }
export function buildTestCity(G, c = Math.floor(G.N / 2)) {
  clearArea(G, c - 10, c - 10, c + 10, c + 10);
  G.money += 1e6;
  for (let k = c - 9; k <= c + 9; k++) { put(G, 'road', k, c); put(G, 'road', c, k); put(G, 'road', k, c - 5); put(G, 'road', k, c + 5); }
  for (let x = c - 9; x <= c + 9; x++) {
    if (x === c) continue;
    for (const y of [c - 7, c - 6, c - 4, c - 3]) put(G, 'R', x, y);
    for (const y of [c + 1, c + 2, c + 3]) put(G, 'C', x, y);
    for (const y of [c + 4, c + 6, c + 7]) put(G, 'I', x, y);
  }
  for (let k = 0; k < 6; k++) put(G, 'power', c + 9 - k, c - 1);
  for (let k = 0; k < 5; k++) put(G, 'water', c - 9 + k, c - 1);
  put(G, 'park', c - 3, c - 1); put(G, 'fire', c + 3, c - 1); put(G, 'police', c - 2, c - 1); put(G, 'school', c + 2, c - 1);
  return c;
}
// run game time, drawing every few days so draw hooks are exercised too
export function runDays(G, days, drawEvery = 5) {
  for (let d = 0; d < days; d++) {
    G.simDay();
    if (d % drawEvery === 0) { G.updateCars(.1); G.emit('frame', .1); G.draw(.1); }
  }
}
