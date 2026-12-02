// Photo mode: 📷 top-bar button or the P key. Hides all the game UI and shows a small control strip:
// time of day, cars and weather toggles, pause, "Save postcard" (PNG with a caption) and Exit (Esc).
// Other features can check G.photo.active, and G.flags.photoNoWeather (true when weather is switched off).
(() => {
'use strict';
const P = G.photo = { active: false, tod: 1, weather: true, cars: true };
let prevTool = 'inspect', prevSpeed = 1, prevCars = true, bar = null;

const css = document.createElement('style');
css.textContent = `
  body.photo > *:not(canvas):not(#photoBar):not(.phFlash):not(script):not(style) { display: none !important; }
  #photoBar { position: fixed; left: 50%; bottom: 10px; transform: translateX(-50%); z-index: 20; display: flex; flex-wrap: wrap;
    align-items: center; justify-content: center; gap: 6px; padding: 7px 10px; max-width: calc(100% - 16px);
    background: rgba(18,24,38,.78); border: 1px solid rgba(255,255,255,.14); border-radius: 14px; backdrop-filter: blur(6px); }
  #photoBar[hidden] { display: none; }
  #photoBar button { min-height: 36px; min-width: 36px; }
  #photoBar label { display: flex; align-items: center; gap: 4px; font-size: 13px; color: #cfd9ee; }
  #photoBar input[type=range] { width: 110px; }
`;
document.head.appendChild(css);

function buildBar() {
  bar = document.createElement('div'); bar.id = 'photoBar'; bar.hidden = true;
  bar.innerHTML = `<label title="Time of day">🌙<input type="range" id="phTod" min="0" max="100" value="100">☀️</label>
    <button id="phCars" class="on" title="Cars on/off">🚗</button>
    <button id="phWx" class="on" title="Weather on/off">🌦️</button>
    <button id="phPause" title="Pause / play">⏸️</button>
    <button id="phSave" title="Save a postcard picture">💾 Postcard</button>
    <button id="phExit" title="Back to building (Esc)">✕ Exit</button>`;
  document.body.appendChild(bar);
  const $ = id => bar.querySelector('#' + id) || G.$(id);
  const tod = $('phTod');
  if (tod) tod.oninput = e => { P.tod = +e.target.value / 100; };
  const set = (id, on) => { const b = $(id); if (b) b.classList.toggle('on', on); };
  $('phCars').onclick = () => { P.cars = !P.cars; G.flags.coreCars = P.cars; set('phCars', P.cars); };
  $('phWx').onclick = () => { P.weather = !P.weather; G.flags.photoNoWeather = !P.weather; set('phWx', P.weather); G.emit('photoWeather', P.weather); };
  $('phPause').onclick = () => { G.setSpeed(G.speed ? 0 : 1); $('phPause').textContent = G.speed ? '⏸️' : '▶️'; };
  $('phSave').onclick = () => P.postcard();
  $('phExit').onclick = () => P.exit();
}

P.enter = () => {
  if (P.active || !G.playing) return;
  if (!bar) buildBar();
  P.active = true; prevTool = G.tool; prevSpeed = G.speed; prevCars = G.flags.coreCars;
  P.tod = G.light.f; const r = bar.querySelector('#phTod') || G.$('phTod'); if (r) r.value = Math.round(P.tod * 100);
  P.cars = prevCars; P.weather = true; G.flags.photoNoWeather = false;
  G.setTool('pan'); G.sel = -1; G.hover = -1; G.renderInfo();
  document.body.classList.add('photo'); bar.hidden = false;
  const pb = bar.querySelector('#phPause') || G.$('phPause'); if (pb) pb.textContent = G.speed ? '⏸️' : '▶️';
  G.emit('photoMode', true);
};
P.exit = () => {
  if (!P.active) return;
  P.active = false; document.body.classList.remove('photo'); if (bar) bar.hidden = true;
  G.flags.coreCars = prevCars; G.flags.photoNoWeather = false;
  G.setTool(prevTool); if (!G.speed && prevSpeed) G.setSpeed(prevSpeed);
  G.emit('photoMode', false);
};
P.toggle = () => P.active ? P.exit() : P.enter();

G.on('dayFactor', f => P.active ? P.tod : f);
G.on('frame', () => { if (P.active) G.hover = -1; });
G.on('begin', () => { if (P.active) P.exit(); });
G.on('key', e => {
  const k = e.key.toLowerCase();
  if (k === 'p' && !e.ctrlKey && !e.metaKey) { P.toggle(); return true; }
  if (P.active && e.key === 'Escape') { P.exit(); return true; }
  return false;
});
G.ui.topButton('📷', 'Photo mode (P)', () => P.enter());

// ---------- postcard ----------
P.makePostcard = () => {
  G.draw(0); // a fresh frame without any UI
  const src = G.canvas, w = src.width, h = src.height, k = G.DPR || 1;
  const pad = Math.round(14 * k), cv = document.createElement('canvas');
  cv.width = w + pad * 2; cv.height = h + pad * 2;
  const c = cv.getContext('2d');
  c.fillStyle = '#fbf7ee'; c.fillRect(0, 0, cv.width, cv.height);
  c.drawImage(src, pad, pad);
  // caption band
  const bh = Math.round(Math.min(110, Math.max(70, h * .14 / k)) * k), by = pad + h - bh;
  const g = c.createLinearGradient(0, by, 0, by + bh);
  g.addColorStop(0, 'rgba(10,14,28,0)'); g.addColorStop(1, 'rgba(10,14,28,.72)');
  c.fillStyle = g; c.fillRect(pad, by, w, bh);
  const fs = Math.round(Math.min(40, Math.max(20, w / k / 26)) * k);
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 6 * k;
  c.fillStyle = '#ffffff'; c.font = `bold ${fs}px Georgia, "Times New Roman", serif`;
  c.fillText(`Greetings from ${G.cityName}!`, pad + 18 * k, pad + h - fs * .95);
  c.font = `${Math.round(fs * .45)}px system-ui, sans-serif`; c.fillStyle = '#ffe9a8';
  const title = G.MILESTONES[G.msIdx] ? G.MILESTONES[G.msIdx][1] : '';
  c.fillText(`📅 ${G.dateText()}   👥 ${G.fmt(G.S.pop)} people   ${title ? '🏙️ ' + title : ''}`, pad + 20 * k, pad + h - fs * .35);
  c.shadowBlur = 0;
  c.textAlign = 'right'; c.font = `${Math.round(11 * k)}px system-ui, sans-serif`; c.fillStyle = 'rgba(255,255,255,.75)';
  c.fillText('📷 City Builder postcard', pad + w - 12 * k, pad + h - 10 * k);
  return cv;
};
P.postcard = () => {
  try {
    const url = P.makePostcard().toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url; a.download = `${(G.cityName || 'city').replace(/[^\w\- ]+/g, '').trim() || 'city'}-postcard.png`;
    document.body.appendChild(a); a.click(); a.remove();
    // also show it, so it can be saved by long-press / right-click where downloads are blocked
    G.ui.modal('postcard', '💾 Your postcard', `<img src="${url}" alt="Postcard of ${G.cityName}" style="width:100%;border-radius:10px;display:block">` +
      '<p>If it did not download, press and hold (or right-click) the picture to save it.</p>');
    G.beep(880, .08, 'triangle', .05); setTimeout(() => G.beep(1320, .1, 'triangle', .04), 90);
    flash();
  } catch (e) { console.warn('postcard failed', e); }
};
function flash() { // a quick camera flash
  const f = document.createElement('div'); f.className = 'phFlash';
  f.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:.85;z-index:30;pointer-events:none;transition:opacity .5s';
  document.body.appendChild(f);
  setTimeout(() => { f.style.opacity = '0'; setTimeout(() => f.remove(), 550); }, 30);
}
})();
