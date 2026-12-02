# City Builder

Lay out roads, zone homes, shops and factories, keep the power and water flowing, and grow a hamlet into a metropolis.

**Play:** https://immanuelmayne.github.io/city-builder/

- Roads, homes, shops and factories, power, water, parks, police, fire stations, schools, hospitals and a university.
- You're the mayor: move-in fees and monthly taxes fly into your money. Money only goes down when you build something, and never below $0.
- Five map types (Classic, Island, Mountains, Desert, Snow) and four sizes; buy more land and shape hills and lakes.
- Landmarks (Stadium, Airport, Space Tower, Mayor Statue, Museum, Ferris Wheel) that bring tourists.
- Commuter traffic, buses, subway and trains; citizens you can meet and follow.
- Seasons, gentle weather, parades, festivals, fireworks and lucky surprises. Nothing scary.
- City Rules, a Budget window, trade with neighbour towns, badges and challenges.
- Photo mode with postcards, day and night, map views and auto-save.

Plain HTML and JavaScript, no build step. Works with mouse, keyboard and touch.

## For developers
- `js/` holds the core (simulation, drawing, UI, input); `features/` holds one file per feature. See `FEATURES.md`.
- Tests: `node tests/smoke.mjs` (plus one test file per feature in `tests/`).
- Try it locally: `node tests/serve.mjs` then open http://localhost:8800/.
