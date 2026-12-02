// City Builder start-up and main loop. Loaded last, after every feature file.
(() => {
'use strict';
G.step = dt => { // one frame of game time (also used by the test harness)
  G.time += dt;
  if (G.playing && G.speed > 0) {
    G.acc += dt * G.filter('simSpeed', G.SPEEDS[G.speed]);
    let n = 0; while (G.acc >= G.DAY_SEC && n++ < 20) { G.acc -= G.DAY_SEC; G.simDay(); }
    if (G.acc > G.DAY_SEC) G.acc = 0;
  }
  if (G.playing) { G.keyPan(dt); G.updateCars(dt); }
  G.emit('frame', dt);
  G.draw(dt);
};
let last = performance.now();
function frame(now) {
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  G.step(dt);
  requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) G.save(); });
addEventListener('pagehide', () => G.save());
window.__immaniSave = () => G.save(); // lets the ImmaniVerse Save button capture the city right now
addEventListener('resize', G.resize);

G.resize(); G.initUI(); G.buildToolbar();
G.genMap(12345, {}); G.recompute(); G.cam.z = .7;
G.emit('ready');
G.showStart();
requestAnimationFrame(frame);
})();
