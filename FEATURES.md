# Building features for City Builder

The game is plain browser JavaScript, no build step, no modules (it must also run from `file://`).
`index.html` loads, in order: `js/core.js`, `js/render.js`, `js/ui.js`, `js/input.js`, every `features/*.js`, then `js/main.js`.

## Rules for feature files
- Wrap each file in `(() => { 'use strict'; ... })();`. Never declare globals; everything shared is on `G`.
- Only edit your own feature files. If you need something the core does not offer, wrap the core function from
  your own file (`const orig = G.levelCap; G.levelCap = (t, i) => ...orig(t, i)...`) instead of editing `js/*.js`.
  If that is impossible, describe the change you need in your final report.
- Keep feature state in `G.ext.<yourFeature>`: set it up in `G.on('newCity', ...)` and, for old saves, in
  `G.on('load', ...)` when it is missing. It is saved and loaded with the city automatically (must be JSON-safe).
- Anything kept in `localStorage` outside a city (settings, best scores) must use `G.key('city-builder-...')` so each
  account on the device has its own (features/accounts.js); re-read it in `G.on('account', ...)`.
- Kid-friendly, upbeat wording, emoji icons, no copyrighted names. UI text in plain English.
- **Money only goes down when the player chooses to spend it.** No upkeep, no monthly bills, no automatic
  repayments, no fines. Buildings have a one-time cost (`upkeep: 0`). Income (taxes, tourism, sales) is fine.
- **Nothing scary or drastic**: no natural disasters, no random fires, no storms/lightning, no crashes, no screen shakes.
- Mobile matters: windows must fit a 375px wide phone; tap targets at least 36px.
- Performance: the map can be up to 96×96 tiles. Don't do O(N²) work per tile per frame. Per-day work is fine.
- `node tests/smoke.mjs` must pass. Add your own test file `tests/<feature>.mjs` using `tests/harness.mjs`.
- Try it in a browser: `node tests/serve.mjs <port>` then open `http://localhost:<port>/`.
  In the page, `G` is available from the console for setting up test cities.

## The G API (see the comments at the top of each js/ file for full details)
**State**: `G.N` (map size), `G.map[i]` tiles `{ water, tree, b, lvl, v, fire, pow, wat, bad, h, p }`
(`b` is '' | 'road' | 'R' | 'C' | 'I' | 'rubble' | 'part' | a building type; `h` elevation 0..; multi-tile buildings
store the type on the anchor (top corner) and `'part'` with `p = anchor index` on the other tiles),
`G.money`, `G.day` (30 days = a month, 360 = a year), `G.tax`, `G.S` stats (`pop, cj, ij, happy, demR, demC, demI,
pSup, pUse, wSup, wUse, counts{type: n}, roadList, workers, unemp`), maps `G.pol`, `G.green`, `G.des` (land value 0..1),
`G.near` (road within 2), `G.owned` (1 = player owns the tile), `G.cov.<name>` coverage maps, `G.opts` (new-city options), `G.ext`.

**Helpers**: `G.idx(x,y)`, `G.xy(i)`, `G.inb(x,y)`, `G.anchorOf(i)`, `G.footprint(i)`, `G.isZone(b)`, `G.clamp`, `G.fmt`,
`G.hsh(a,b,c)` (stable 0..1 hash), `G.mulberry32(seed)`, `G.spread(arr,x,y,r,s)`, `G.cover(arr,x,y,r)`, `G.roadNbrs(i)`, `G.roadLinks(i)`, `G.gridLine(a,b,fn)`.

**Actions**: `G.placeBuilding(i, type)`, `G.clearBuilding(i)`, `G.destroy(i, cause)` (zones drop to empty lots,
buildings and roads become rubble), `G.startFire(i)`, `G.setLevel(i, lvl)`, `G.spend(cost)`, `G.earn(amount, i, label)`,
`G.recompute()`, `G.save()`, `G.toast(msg, 'good'|'bad')`, `G.moneyPop(text, good)`, `G.floatText(i, text, color)`,
`G.beep(freq, dur, type, vol)`, `G.shake(px)`, `G.centerOn(i)`, `G.setTool(id)`, `G.setSpeed(0..3)`, `G.updateUI()`, `G.renderInfo()`.

**Registries**:
- `G.registerBuilding(type, { name, icon, size, cost, upkeep, power, water, supplies:{power,water}, cover, radius,
  pollution:[s,r], green:[s,r], burnable, onWater, ground:[r,g,b], draw(t,x,y,gx,gy,i), desc, tool:{cat, tip, unlock, lockedReason} | false })`
  `draw` gets the footprint centre in world coords (elevation applied). A tool is created automatically.
- `G.registerTool({ id, icon, name, cost, drag, cat, tip, size, radius, unlock(), lockedReason, canPlace(i) -> {ok, reason, cost, quiet}, apply(i, dragging, cost) -> false to cancel })`
  Categories `cat`: '' (main bar), 'util', 'service', 'transit', 'landmark', 'land', or `G.registerCategory(id, icon, name)`.
- `G.registerOverlay({ id, label, color(i) -> css | null })`
- `G.mapGenerators[type] = (rnd, opts) => { ...fill G.map... }` (map already sized and all grass)

**Hooks** (`G.on` events, `G.filter` returns a new value, `G.ask` returns true to take over):
- Events: `newCity(opts)`, `load(data)`, `save(data)`, `begin`, `ready`, `showStart`, `day(n)`, `afterDay`, `month(n)`, `year(n)`,
  `milestone(idx)`, `frame(dt)`, `recompute(S)` (adjust S.happy / S.demR...), `landValue(des)` (adjust land value),
  `recomputeBuilding(t,i,def)`, `levelChanged(i, old, new)`, `built(i, toolId, cost)`, `placed(i,type)`, `cleared(i,type)`,
  `destroyed(i, cause)`, `fireStarted(i)`, `advisorTips(tips)` (push `[key, text]`), `toolChanged(id)`, `updateUI`, `allocMaps(n)`.
- Drawing: `sprites(list)` push `{ gx, gy, draw() }` (depth-sorted with tiles; use `G.tileXY` / `G.drawCar`),
  `drawTileAfter(t,x,y,gx,gy,i)`, `drawWorld(ctx)` (world coords), `drawScreen(ctx)` (screen coords, top layer),
  `drawPreview(ctx, i, ok)`; asks `drawGround`, `drawZone`; filters `groundColor`, `waterColor`, `treeColor`, `roadColor`,
  `sandColor` (beaches), `cliffColor`, `skyColor`, `dayFactor` (0 night..1 noon), `light`.
- Simulation filters: `income`, `expenses`, `upkeep(v, type, i)`, `residents(v, t)`, `jobs(v, t)`, `levelCap(cap, t, i)`,
  `growChance(p, t, i)`, `moveInFee(v, t, i)`, `industryPollution(v, t, i)`, `serviceRadius(r, type, i)`, `powerSupply`, `waterSupply`,
  `fireChance(p, t, i)`, `simSpeed`, `canPlace(result, i, toolId)`, `newCityOpts(opts)`, `welcomeText`, `infoRows(rows, i)`.
- Input asks: `inspectClick(i, sx, sy)`, `pointerTool(i, sx, sy, dragging)`, `key(e)`.
- 3D (features/view3d.js): `mesh3d(P, kind)` add shapes with `P.box/flat/cyl/wall/quad` (kind 'static' = city mesh, call
  `G.view3d.invalidate()` when your shapes change; 'dynamic' = every frame); ask `walkBlocked(x, z, body)` makes things solid for the walker.
  Walking extras (features/walkmore.js): `walkMap(ctx, at(x, z) -> [px, py], scale)` marks things on the walking map; `trafficGhosts(add)`
  puts the walker in the car lanes (cars and buses stop behind them). `G.walkmore` = bus rides (wait / board / get off) and road safety.

**Drawing helpers** `G.gfx`: `ctx, sh(rgb, shade)` (applies day/night light), `poly(points, fill)`, `diamond(x, y, f)`,
`box(x, y, f, h, rgb)`, `roof(x, y, f, h, rh, rgb)`, `faceQuad`, `wins(x, y, f, h, base, floorH, cols, seed, glassRgb)`,
`stripe`, `tree(x, y, scale, seed, tint, kind)` (kind 0 round, 1 pine, 2 palm, 3 bush), `smoke(x, y, seed)`, `flames(x, y)`, `outline(points, stroke, fill, lw)`, `icon(x, y, emoji)`,
`uvRect(x, y, u0, v0, u1, v1, h)` (adds a flat rectangle on a tile to the path; u/v = -.5..+.5 along the map's x/y), `shadow(x, y, f, h)` and
`blob(x, y, r, h)` (record a cast shadow; all shadows are painted next frame with one fill, pointing away from the sun),
`ledges(x, y, f, h, base, floorH, rgb)` (balconies), `rooftop(x, y, f, h, seed)` (water tank / AC boxes / aerial on a flat roof).
**Ground picture**: everything flat (ground, water, roads, markings, beaches, driveways, flowers, and a building's
optional `def.flat(t, x, y, gx, gy, i)`) is painted once into an off-screen picture in daylight and copied each frame
with a multiply fill for the light. It repaints when the map, view, zoom or ground colour filters change; call
`G.groundDirty()` if your feature changes how the ground looks some other way. Don't animate things in `drawGround`.
`G.drawCar(a, b, p, rgb, lane, kind)`: kind 0 car, 1 van, 2 lorry. `G.skyRGB(f)` gives the sky colour (sunrise / sunset too).
Real-city details (sidewalks, zebra crossings, traffic lights, street lamps and trees, balconies, rooftop things, beaches) are only
drawn when zoomed in (`G.cam.z` >= .6), so big zoomed-out cities stay fast. Building looks are picked from the tile seed
(`gx * 131 + gy`), the same in 2D and 3D.
Tile size 64×32 (`G.HW`=32, `G.HH`=16); `f` scales a footprint (1 = whole tile; for an N×N building use up to N).
`G.light.night` is true at night (draw lit windows/lamps). `G.time` is real seconds for animation.

**UI**: `G.ui.modal(id, title, html | element, { wide, onClose })`, `G.ui.closeModal(id)`, `G.ui.menuButton(label, fn)`,
`G.ui.topButton(icon, title, fn)`, `G.ui.startOption(html)` (new-city screen; read values in `G.filter('newCityOpts', ...)`), `G.$(id)`.
CSS classes available: `.card .row`, `.big`, `.big.primary`, `button.on`, `.pos`, `.neg`.

**Map** (features/map.js): every building and tool shows on the minimap / big map by itself, with its icon and a colour made
from its name (or set `mapColor: [r, g, b]` on the building or tool). Tools that put nothing down go in `G.cityMap.NOT_THINGS`.
`G.cityMap.render(scale, icons)` gives a cached top-down picture (redrawn only when the city changes); `G.cityMap.openBig({ title, hint, pick(i) })` opens the big map.
