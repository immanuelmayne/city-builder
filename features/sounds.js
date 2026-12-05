// Sound pack: made in the browser with Web Audio (no sound files), always short and friendly.
//   Effects: building roads, zones and buildings, bulldozing, trees, land shaping, buildings growing, taxes
//   landing as coins, milestones, opening windows, choosing tools, pause / play / fast-forward, gentle errors.
//   Ambience: birds by day, crickets at night, soft rain when it rains (only while the game is running).
//   The 🔊 button cycles: everything → effects only (no ambience) → off. Remembered in this browser.
// Other features can play these with G.sfx(name).
(() => {
'use strict';

// ---------- settings ----------
const MODES = [['all', '🔊', 'Sound: effects and nature sounds'], ['fx', '🔉', 'Sound: effects only'], ['off', '🔇', 'Sound: off']];
let mode = 'all';
function readMode() { mode = 'all'; try { const m = localStorage.getItem(G.key('city-builder-sound')); if (MODES.some(x => x[0] === m)) mode = m; } catch (e) { } }
readMode();
G.on('account', () => { readMode(); applyMode(); }); // each account has its own sound setting
function applyMode() {
  G.sound = mode !== 'off';
  const b = G.$('sndBtn'), M = MODES.find(x => x[0] === mode);
  if (b) { b.textContent = M[1]; b.title = M[2]; }
  if (mode !== 'all') stopRain();
}
G.on('ready', () => {
  applyMode();
  G.$('sndBtn').onclick = () => {
    mode = MODES[(MODES.findIndex(x => x[0] === mode) + 1) % MODES.length][0];
    try { localStorage.setItem(G.key('city-builder-sound'), mode); } catch (e) { }
    applyMode();
    G.toast(MODES.find(x => x[0] === mode)[2]);
    if (G.sound) play('tool');
  };
});

// ---------- synth helpers ----------
let noiseBuf = null;
function ctx() { if (!G.sound) return null; const a = G.audio && G.audio(); return a && a.ctx.state !== 'closed' ? a : null; }
// a tone that can slide in pitch: tone(freq, seconds, { type, vol, to, delay, attack })
function tone(f, d, o = {}) {
  const a = ctx(); if (!a) return; const ac = a.ctx, t0 = ac.currentTime + (o.delay || 0);
  const osc = ac.createOscillator(), g = ac.createGain();
  osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(f, t0);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + d);
  const v = o.vol || .04, at = o.attack || .005;
  g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + at); g.gain.exponentialRampToValueAtTime(.0001, t0 + d);
  osc.connect(g).connect(a.out); osc.start(t0); osc.stop(t0 + d + .03);
}
// a burst of filtered noise: noise(seconds, { vol, freq, to, kind: 'lowpass' | 'bandpass' | 'highpass', q, delay })
function noise(d, o = {}) {
  const a = ctx(); if (!a) return; const ac = a.ctx, t0 = ac.currentTime + (o.delay || 0);
  if (!noiseBuf || noiseBuf.sampleRate !== ac.sampleRate) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const ch = noiseBuf.getChannelData(0); for (let k = 0; k < ch.length; k++) ch[k] = Math.random() * 2 - 1;
  }
  const src = ac.createBufferSource(), flt = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = noiseBuf; src.loop = true;
  flt.type = o.kind || 'lowpass'; flt.frequency.setValueAtTime(o.freq || 800, t0); flt.Q.value = o.q || .8;
  if (o.to) flt.frequency.exponentialRampToValueAtTime(o.to, t0 + d);
  g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(o.vol || .05, t0 + .01); g.gain.exponentialRampToValueAtTime(.0001, t0 + d);
  src.connect(flt).connect(g).connect(a.out); src.start(t0, Math.random() * .5); src.stop(t0 + d + .03);
}
const notes = (list, gap, o = {}) => list.forEach((f, k) => tone(f, o.d || .14, Object.assign({ type: 'triangle', vol: .045 }, o, { delay: (o.delay || 0) + k * gap })));

// ---------- the sounds ----------
const SOUNDS = {
  road: () => { noise(.07, { vol: .05, freq: 700, kind: 'lowpass' }); tone(150, .09, { to: 90, vol: .05 }); },
  bridge: () => { tone(220, .1, { to: 140, vol: .05, type: 'triangle' }); noise(.05, { vol: .03, freq: 1800, kind: 'bandpass', delay: .03 }); },
  R: () => { tone(523, .07, { type: 'triangle', vol: .035 }); tone(784, .06, { type: 'triangle', vol: .025, delay: .04 }); },
  C: () => { tone(659, .07, { type: 'triangle', vol: .035 }); tone(988, .06, { type: 'triangle', vol: .025, delay: .04 }); },
  I: () => { tone(392, .07, { type: 'triangle', vol: .035 }); tone(587, .06, { type: 'triangle', vol: .025, delay: .04 }); },
  build: () => { // tap-tap-tap, ding!
    for (let k = 0; k < 3; k++) noise(.035, { vol: .07, freq: 2200, kind: 'bandpass', q: 3, delay: k * .09 });
    tone(880, .25, { type: 'triangle', vol: .04, delay: .29 }); tone(1320, .3, { vol: .02, delay: .31 });
  },
  buildBig: () => {
    for (let k = 0; k < 4; k++) noise(.04, { vol: .08, freq: 1600, kind: 'bandpass', q: 3, delay: k * .1 });
    notes([523, 659, 784, 1047, 1319], .09, { delay: .42, d: .22, vol: .045 });
  },
  bulldoze: () => { noise(.3, { vol: .09, freq: 1200, to: 180, kind: 'lowpass' }); tone(80, .25, { type: 'sawtooth', vol: .02, to: 55 }); },
  tree: () => { tone(700, .07, { to: 1300, vol: .035 }); noise(.05, { vol: .02, freq: 4000, kind: 'highpass', delay: .02 }); },
  dirt: () => { noise(.12, { vol: .06, freq: 500, to: 250, kind: 'lowpass' }); tone(110, .1, { to: 80, vol: .03 }); },
  splash: () => { noise(.18, { vol: .05, freq: 2500, to: 600, kind: 'bandpass', q: 1.5 }); tone(600, .12, { to: 300, vol: .02, delay: .02 }); },
  grow: () => { tone(1047, .09, { type: 'triangle', vol: .022 }); tone(1568, .12, { type: 'triangle', vol: .018, delay: .07 }); },
  taxes: () => { // a little shower of coins
    for (let k = 0; k < 7; k++) tone(1900 + Math.random() * 900, .07, { type: 'triangle', vol: .03, delay: k * .055 + Math.random() * .02 });
    tone(2637, .25, { vol: .02, delay: .42 });
  },
  milestone: () => { notes([523, 659, 784, 1047], .11, { d: .22, vol: .05 }); notes([1319, 1568], .08, { delay: .5, d: .3, vol: .03, type: 'sine' }); },
  tool: () => tone(1250, .03, { vol: .018 }),
  open: () => tone(380, .1, { to: 720, vol: .03 }),
  close: () => tone(700, .09, { to: 380, vol: .025 }),
  play: () => { tone(523, .07, { type: 'triangle', vol: .03 }); tone(784, .09, { type: 'triangle', vol: .03, delay: .07 }); },
  pause: () => { tone(784, .07, { type: 'triangle', vol: .03 }); tone(523, .09, { type: 'triangle', vol: .03, delay: .07 }); },
  fast: () => notes([523, 659, 784], .05, { d: .07, vol: .028 }),
  error: () => tone(330, .16, { to: 220, type: 'triangle', vol: .04 }),
  honk: () => { tone(415, .16, { type: 'square', vol: .022 }); tone(523, .16, { type: 'square', vol: .016 }); tone(415, .2, { type: 'square', vol: .022, delay: .22 }); tone(523, .2, { type: 'square', vol: .016, delay: .22 }); },
  bump: () => { noise(.18, { vol: .09, freq: 500, to: 120, kind: 'lowpass' }); tone(160, .22, { to: 60, vol: .06, type: 'triangle' }); tone(900, .35, { to: 1500, vol: .012, type: 'sine', delay: .2 }); },
  ding: () => { tone(1318, .5, { type: 'sine', vol: .03 }); tone(1046, .6, { type: 'sine', vol: .025, delay: .18 }); },
  bird: () => {
    const n = 2 + (Math.random() * 3 | 0), base = 2600 + Math.random() * 900;
    for (let k = 0; k < n; k++) tone(base, .07, { to: base * (1.25 + Math.random() * .2), vol: .01, delay: k * (.09 + Math.random() * .04) });
  },
  // things you do inside buildings (features/indoorfun.js)
  click: () => { noise(.03, { vol: .05, freq: 3000, kind: 'bandpass', q: 4 }); tone(1800, .03, { vol: .015 }); },
  tvOn: () => { tone(90, .25, { to: 2200, vol: .02, type: 'sawtooth' }); noise(.25, { vol: .02, freq: 5000, kind: 'highpass', delay: .05 }); },
  fridge: () => { noise(.12, { vol: .03, freq: 400, kind: 'lowpass' }); tone(120, .4, { vol: .015, type: 'triangle' }); },
  pop: () => tone(500, .08, { to: 1200, vol: .04 }),
  ding: () => { tone(1568, .4, { type: 'triangle', vol: .04 }); tone(2093, .5, { vol: .02, delay: .02 }); },
  munch: () => { for (let k = 0; k < 3; k++) noise(.05, { vol: .06, freq: 1500, kind: 'bandpass', q: 2, delay: k * .12 }); },
  type: () => { for (let k = 0; k < 8; k++) noise(.02, { vol: .05, freq: 2500 + Math.random() * 1500, kind: 'bandpass', q: 3, delay: k * .07 + Math.random() * .03 }); },
  gulp: () => { tone(300, .1, { to: 180, vol: .04 }); tone(280, .1, { to: 160, vol: .04, delay: .18 }); },
  clunk: () => { noise(.1, { vol: .08, freq: 600, kind: 'lowpass' }); tone(110, .3, { to: 60, vol: .04, type: 'square' }); },
  whirr: () => { tone(80, .6, { to: 160, vol: .03, type: 'sawtooth' }); noise(.5, { vol: .03, freq: 900, kind: 'bandpass', q: 1 }); },
  woof: () => { tone(320, .09, { to: 200, vol: .06, type: 'square' }); tone(300, .1, { to: 180, vol: .06, type: 'square', delay: .18 }); },
  meow: () => tone(600, .45, { to: 900, vol: .04, type: 'triangle', attack: .08 }),
  squeak: () => { tone(1800, .07, { to: 2400, vol: .03 }); tone(2000, .07, { to: 2600, vol: .03, delay: .1 }); },
  splashy: () => { noise(.2, { vol: .04, freq: 2000, to: 700, kind: 'bandpass', q: 1.5 }); tone(900, .06, { to: 1400, vol: .02, delay: .1 }); },
  chalk: () => { for (let k = 0; k < 4; k++) noise(.07, { vol: .03, freq: 6000, kind: 'highpass', delay: k * .09 }); },
  beep: () => tone(1000, .12, { type: 'square', vol: .02 }),
  roar: () => { noise(1.1, { vol: .14, freq: 500, to: 160, kind: 'lowpass' }); tone(140, 1.1, { to: 60, vol: .06, type: 'sawtooth', attack: .1 }); },
  snore: () => { noise(.6, { vol: .04, freq: 300, kind: 'lowpass' }); noise(.5, { vol: .025, freq: 800, kind: 'lowpass', delay: .9 }); },
  door: () => { noise(.08, { vol: .07, freq: 500, kind: 'lowpass' }); tone(160, .1, { to: 90, vol: .04 }); },
  sit: () => noise(.15, { vol: .04, freq: 350, kind: 'lowpass' }),
  honk: () => { tone(415, .35, { type: 'square', vol: .04 }); tone(523, .35, { type: 'square', vol: .03 }); },
  cricket: () => { const f = 4300 + Math.random() * 400; for (let k = 0; k < 6; k++) tone(f, .025, { type: 'triangle', vol: .005, delay: k * .045 }); },
};
const minGap = { road: 85, bridge: 85, R: 85, C: 85, I: 85, tree: 70, dirt: 80, splash: 90, bulldoze: 140, grow: 180, tool: 40, build: 120, buildBig: 300 };
const last = {};
let burst = 0, burstAt = 0;
function play(name) {
  const fn = SOUNDS[name]; if (!fn || !G.sound) return;
  const now = performance.now();
  if (now - (last[name] || 0) < (minGap[name] || 60)) return;
  if (now - burstAt > 1000) { burst = 0; burstAt = now; }
  if (++burst > 14) return; // never more than 14 sounds a second
  last[name] = now;
  try { fn(); } catch (e) { }
}
G.on('sfx', play);
G.sounds = { play, names: Object.keys(SOUNDS), mode: () => mode };

// ---------- when to play them ----------
G.click = () => {}; // each build plays its own sound below
G.on('built', (i, id) => {
  const t = G.map[i], def = G.buildings[id];
  if (id === 'road') play(t && t.water ? 'bridge' : 'road');
  else if (id === 'R' || id === 'C' || id === 'I') play(id);
  else if (id === 'bulldoze') play('bulldoze');
  else if (id === 'tree') play('tree');
  else if (id === 'raise' || id === 'lower' || id === 'level') play('dirt');
  else if (id === 'dig' || id === 'fill') play('splash');
  else if (id === 'buyland') { /* Buy Land plays its own jingle */ }
  else if (def) play(def.size > 1 ? 'buildBig' : 'build');
  else play('tool');
});
G.on('levelChanged', (i, from, to) => { if (to > from) play('grow'); });
G.on('toolChanged', () => play('tool'));
G.on('ready', () => {
  const setSpeed = G.setSpeed;
  G.setSpeed = s => { const before = G.speed; setSpeed(s); if (!G.playing || s === before) return; play(s === 0 ? 'pause' : before === 0 ? 'play' : s > before ? 'fast' : 'play'); };
  const modal = G.ui.modal, closeModal = G.ui.closeModal;
  G.ui.modal = (id, ...rest) => { const m = G.$('m-' + id), wasOpen = m && !m.hidden; const r = modal(id, ...rest); if (!wasOpen) play('open'); return r; };
  G.ui.closeModal = id => { const m = G.$('m-' + id), wasOpen = m && !m.hidden; closeModal(id); if (wasOpen) play('close'); };
});

// ---------- nature sounds ----------
let nextAmb = 3, rain = null;
function startRain() {
  const a = ctx(); if (!a || rain) return; const ac = a.ctx;
  if (!noiseBuf) noise(.01, { vol: .0002 }); // makes the noise buffer
  if (!noiseBuf) return;
  const src = ac.createBufferSource(), flt = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = noiseBuf; src.loop = true; flt.type = 'bandpass'; flt.frequency.value = 1400; flt.Q.value = .5;
  g.gain.setValueAtTime(.0001, ac.currentTime); g.gain.exponentialRampToValueAtTime(.018, ac.currentTime + 2);
  src.connect(flt).connect(g).connect(a.out); src.start();
  rain = { src, g, ac };
}
function stopRain() {
  if (!rain) return; const { src, g, ac } = rain; rain = null;
  try { g.gain.cancelScheduledValues(ac.currentTime); g.gain.setValueAtTime(Math.max(.0001, g.gain.value), ac.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + 1.5); src.stop(ac.currentTime + 1.6); } catch (e) { }
}
G.on('frame', dt => {
  const running = G.playing && G.speed > 0 && mode === 'all' && !document.hidden;
  const wx = G.weather && G.weather.now ? G.weather.now() : 'clear';
  if (running && wx === 'rain' && !G.flags.photoNoWeather) startRain(); else stopRain();
  if (!running) return;
  nextAmb -= dt;
  if (nextAmb > 0) return;
  nextAmb = 3 + Math.random() * 6;
  const winter = G.weather && G.weather.season && G.weather.season() === 0;
  if (wx === 'rain' || wx === 'snow') return;
  if (G.light.f > .55 && !winter && G.cam.z > .5) play('bird');
  else if (G.light.night && !winter) play('cricket');
});
})();
