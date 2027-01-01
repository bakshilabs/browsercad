# BrowserCAD — notes for Claude Code sessions

A browser-based house design tool in the spirit of ArchiCAD: draw a floor plan, see it live in 3D,
furnish it, and export drawings. Personal-use app for the owner and a few invited people.
`README.md` is the user-facing feature list; this file is what a new session needs to work safely.

## Owner's standing preferences

- **No credits or attribution** anywhere in the app ("this app is for personal use").
- Accent colour is `#00A0D1`.
- Do not open a pull request unless asked. Work on the branch the session is given.
- Never put secrets in code, env vars or chat. No personal email addresses in the repository.
- The owner tests on the live site and on an iPad with Apple Pencil; touch must keep working.
- The owner likes agent reviews: after a feature, send an independent agent to use the app,
  record its findings, fix them, and repeat until it passes. Report plainly what was and was not verified.
- Small, hard-to-use library objects annoy them: the library is for space planning (furniture,
  casework, fixtures, large equipment), not props.
- Sites that refuse automated downloads are not to be worked around.

## Stack

- Vite 6, vanilla JS ES modules, three.js 0.170, jsPDF. No framework, no TypeScript.
- Cloudflare: one Worker (`worker/index.js`) serves the built app and `/api/*`, behind
  Cloudflare Access (email one-time PIN, long sessions so devices stay signed in).
  D1 database `browsercad` holds projects, version history, people's imported models, and the
  built-in library files (table `assets`). R2 bucket `ikea-library` holds the full IKEA catalogue.
- Live: `https://browsercad.autotechture.workers.dev` (Access-protected: a session cannot sign in,
  so the live site can never be tested directly — test locally and say so).

## Commands

```bash
npm test                    # node --test, 13 tests, must pass before every commit
npm run dev                 # vite dev server
npx vite build --outDir <dir> --emptyOutDir
npm run deploy:embedded     # THE deploy command (see below)
```

### Deploying

```bash
export CLOUDFLARE_API_TOKEN=proxy-injected WRANGLER_SEND_METRICS=false
npm run deploy:embedded
```

- In a cloud session the proxy swaps `proxy-injected` for the real token; the same header value
  works for `curl` against `api.cloudflare.com`.
- **`deploy:embedded` uses `wrangler.embedded.jsonc`, not `wrangler.jsonc`.** It embeds `dist/`
  into the Worker (`scripts/embed.mjs` → `.embed/worker.js`). Any new binding (D1, R2, vars)
  must be added to **both** config files. Forgetting this once left the IKEA catalogue invisible
  on the live site. The deploy output lists the bindings; check it.
- `npm run deploy:embedded` rebuilds `dist/`.

## Source map

| File | What it holds |
| --- | --- |
| `src/main.js` | The `App` class: tools, library panel, properties panel (`renderProps`), dialogs, keyboard, exports menu, storeys. Exposed as `window.app`. |
| `src/model.js` | Data model, `normalize()` (whitelists every saved field — **new item/level fields must be added here or they vanish on load**), undo, `levelHeight`, `storeyWallHeight`, `SLAB = 0.3`. |
| `src/catalog.js` | `CATALOG` of object types; the "parts" system; roofs (`ROOFS`, `roofShape`, `COVERINGS`); stairs (`STAIRS`, `stair()`, `stairGuard`, `RAIL_MATS`); library registration (`models.json`, `registerIkea`, `registerUserModel`). |
| `src/plan2d.js` | The 2D plan canvas: drawing, snapping, placing, selection, touch/pencil. |
| `src/view3d.js` | three.js scene built from the model: walls, floors with stair openings, roofs, parts, models. `lookFrom(dir)`, `frameView(kind)`, `zoomExtents()`. |
| `src/viewcube.js` | View cube (faces, edges, corners, compass ring, home). |
| `src/models3d.js` | Loads `.glb` models and plan pictures on demand, with caching, retry and outlines. |
| `src/ikea.js` | Full IKEA catalogue: index loading, the catalogue window. |
| `src/usermodels.js` | People's own imported models; `pictures()` renders a plan picture and thumbnail. |
| `src/export.js`, `src/drawing.js` | Plan primitives, PDF, DXF, elevations and sections. |
| `src/houses.js` | The example house (two-storey, six-bedroom, modern classical). |
| `src/cloud.js`, `src/storage.js` | Cloud save / local autosave. |
| `worker/index.js` | API, Access JWT check, `asset()` (library files from D1, falling back to R2 for IKEA). |

### Data model

`{ settings, levels: [{ name, height?, walls, openings, items, dims, notes }], sections }`.
`model.data.walls` etc. are proxies for the active storey (`model.level`). A roof is a storey
holding roof items. A storey's floor-to-floor height is `level.height` if set, otherwise the
tallest wall plus `SLAB`.

### Parts

Built-in objects are lists of parts: `box(x,y,z,w,d,h,c,opts)`, `cyl`, `sph`, plus `{s:'rail', pts}`
(a handrail tube) and `{s:'pane', pts}` (a glass quad). A new part kind must be handled in
**three** places: `View3D.addPart` (3D), `drawPartsTopDown` in `catalog.js` (plan) and
`planPrimitives` in `export.js` (PDF/DXF).

### Library and assets

- Built-in models: `src/models.json`, files in `models/glb/*.glb` and `models/lib/*.plan.webp` /
  `*.thumb.webp` (plus `demo.mp4`). Locally vite serves these from `/models` and `/lib`; in
  production the Worker reads them from the D1 `assets` table. After adding or changing any,
  run `python3 tools/dev/upload-assets.py` from the repo root. A D1 row holds about 2 MB, so the
  script uploads larger files in pieces (`unhex(hex(body) || ?)` — plain `||` on blobs corrupts them).
- Full IKEA catalogue (about 6,180 models): in R2 bucket `ikea-library`:
  `glb/<8 digits>.glb`, `lib/<8 digits>.plan.webp`, `lib/<8 digits>.thumb.webp`, `index.json`
  (rows `[no, name, category, subcategory, w, d, h, turn?]`), and source data `manifest.json`,
  `meta/done.json` (measured sizes), `meta/turned.json` (corrected models).
  The app asks for `models/ikea_<no>.glb`, `lib/ikea_<no>.*.webp` and `lib/ikea-index.json`;
  the Worker maps those to bucket keys. Catalogue types are `m_ikea_<no>`.
  `turn` rights models IKEA stores lying down (1, wall-mounted) or upside down (2, ceiling).
- Tools for the catalogue are in `tools/ikea/` (see below).

## Testing in a session

- Playwright and Chromium are pre-installed. Launch with
  `chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })` so WebGL works.
- Serve a build with `npx vite preview --port <p> --strictPort --outDir <dir>`. Preview servers
  die when the cloud worker is replaced; restart them rather than assuming a result is fresh.
- `tools/dev/vite.bucket.mjs` is a preview config that also reads IKEA files from the real bucket:
  `CF_ACC=<account id> npx vite preview -c tools/dev/vite.bucket.mjs --port 4176 --outDir <dir>`.
  This is the closest thing to testing the live catalogue.
- Useful hooks: `app.action('new'|'sample'|'help')`, `app.setTool(name)`, `app.model.data`,
  `app.plan.scale`, `app.view`. Selectors: `#view-modes [data-mode="2d"|"split"|"3d"]`,
  `#levels button`, `[data-tool="select|wall|door|window|roof|stairs|floor|site|draw|dim|note|section"]`,
  `#btn-library` (open it before using `#lib-search` or `.lib button[data-type]`), `#lib-cats button`, `.ikea-all`, `#ikea-dlg`, `#viewcube`, `#btn-export`, `#btn-help`.
- A vite **dev** server reloads pages when `src/` changes, which kills any rendering job using it.
  Do not edit `src/` while `tools/ikea/*.cjs` is running.
- `tools/dev/narrate.py <dir> <kokoro dir> <out.mp4>` adds the spoken narration to either help video and encodes it
  under 2 MB. Voice: Kokoro `bm_george` (owner's choice; they disliked the Piper ljspeech voice). Needs
  `pip install kokoro-onnx soundfile` and the model files from the kokoro-onnx GitHub release `model-files-v1.0`.
- `tools/dev/record-features.cjs <dir> [url]` records the second help video (`features.mp4`, the newer tools);
  both are listed in `upload-assets.py` and shown in `showShortcuts`.
- `tools/dev/record-latest.cjs <dir> [url]` records the third help video (`latest.mp4`: door and window lists, fixtures,
  rugs, roof thickness, status bar switches); narrate it the same way. A placed object sold by size is named by its
  current size once resized (`itemName` in `main.js`).
- `tools/dev/record-demo.cjs` records the captioned help video (then encode with ffmpeg to
  under 2 MB so it fits one D1 row, and upload with `upload-assets.py`).

## IKEA catalogue pipeline (`tools/ikea/`)

All need `CF_ACC` (Cloudflare account id) and a vite dev server on port 5199.

- `render-all.cjs` — for every manifest entry: fetch the model, render plan picture and thumbnail,
  measure it, store pictures in the bucket, record sizes in `done.json`. Resumable. About an hour.
- `turn.cjs out.json <no>:<turn> … [--put]` — re-render chosen models with a correction.
- `index.py <out>` — build `index.json` from `manifest.json`, `done.json`, `turned.json`
  (drops models over 5 m, which are stored at the wrong scale). Upload the result as `index.json`.
- Six models cannot be parsed and are left out. 97 `.glb` files on the owner's Mac were not in
  the manifest and were never uploaded.
- The models came from a folder on the owner's Mac, sent through a temporary upload Worker that
  has been deleted. To add more, repeat that pattern: a short-lived token-protected Worker with
  an R2 binding, removed afterwards.

### Units, finishes, windows, site (added together)

- Feet and inches is the unit of every project unless `settings.units === 'm'` (the owner asked for this;
  projects saved before the change had no unit stored and now open in feet). New projects start with 9 ft
  walls, 6 in thick.
- `src/units.js`: the model is always metres. `settings.units === 'ft'` only changes display and
  typing (`fmtLen`, `fmtArea`, `parseLen`, `grid()`). A panel field whose label ends in `(m)` is
  shown and read in feet and inches automatically by `num()` in `renderProps`.
- `FINISHES` (wall `finish`, `outColor`), `COVERINGS` (roof `cover`), `WINDOWS` (window `style`,
  `grille`), `SITE` (the Site tool's choices) and `BAY` are in `catalog.js`. `src/textures.js`
  draws the repeating surface patterns; `View3D.surfaceMat` / `tileUV` apply them in metres.
- A finish shows only on wall faces that look outdoors: `wallSides(w, rooms)` in `geometry.js`.
- Windows without a `style` are older plain windows and still draw the old way.
- Site tool (`[data-tool="site"]`, key L): `Plan2D.siteClick` / `siteItems`. Areas are dragged
  rectangles of flat items, lines are runs of hedge/fence models, points are single plants.

- `SITE` rows may carry a fourth entry, the height the piece is made at. A hedge or fence run is
  found by geometry (`App.siteRow`), not by a saved field.
- Flat items (lawns, paving, rugs) have corner size handles: `Plan2D.sizeHandles`, drag type `size`.
- Finished walls: jambs are lined with boxes marked `userData.lining` (skipped in drawings), and
  wall ends use a polygon-offset clone (`material.userData.behind`) so corners do not flicker.
- Openings are checked for overlap (and bays for an outside wall) only when placed or retyped,
  not when dragged.

- Floors tool (`[data-tool="floor"]`, key G): storey list plus floor finishes. A finish is a mark
  `{x, y, finish, color?}` in `level.floors`; the room holding the point takes it (`roomFloor`).
  `FLOORS` is in `catalog.js`. `level.floors` is not proxied on `model.data`: read it from the level.
- Roof tool: roofs go on the highest rooms under them, whichever storey is active (`wallsUnder`). A click fits one roof to the house or reshapes the roof clicked (`placeRoof`,
  `reshapeRoof`); a drag draws a roof over that rectangle (`roofOver`), on the storey above when
  the current one has walls. Roofs have corner size handles like flat items.
- `src/roofmerge.js`: overlapping roofs are merged automatically (`merge: false` on a roof opts
  out). Each roof is the convex solid under its slopes (butterfly = two halves); surfaces are
  trimmed against the other solids for 3D, and the plan/PDF/DXF draw only visible edges plus the
  valleys. Elevation outlines (`userData.polys`) stay untrimmed on purpose: trimmed pieces would
  add stray lines. Rooms of any storey that stand in a roof's way cut it too (`levelBlocks`), unless that
  would leave under 15% of it (a roof standing inside the rooms is left alone).
- Hip and gable roofs can have each ridge end set to hip or gable: `ends: [low, high]` on the roof
  (`roofEnds` in `catalog.js`; cleared when the roof's shape is changed). The panel names the ends by
  where they are on the plan (Left/Right/Top/Bottom end).
- A floor mark is stored at the middle of its room and re-centred after a wall drag (`anchorFloors`).
  The Floors tool also lays a floor from a click in 3D (`pick3d` uses `view.lastHit`).
- With the Roof tool a single finger drags out a roof (two fingers pan); hovering outlines the roof a
  click would reshape. Roofs export on the DXF layer `ROOF`.
- Roof thickness: `thick` on a roof (default `ROOF_THICK` 10 in, 0 for flat). The covering is lifted by it above
  the shape's surfaces, which become the underside; rim edges get a fascia (`buildRoof`). Roofs are merged at
  their top surfaces (`base + roofThick(it)`), `it.h` includes the thickness, and where a taller storey's
  rooms block a roof its rim, soffit and parapet are cut with `cut.trim` (local polygons, lifted frame).
- Eaves: under a pitched roof the slab on the walls stops at their outside face, and each level rim edge at
  eaves height gets a thin soffit board back to the wall (`buildRoof`); gable verges are left open. A flat
  roof's slab runs to the edge. (A slab out to the edge on every side hid the eave overhang.)
- Gutters: `gutter: true` on a pitched roof hangs a gutter on each eave with a downpipe to the ground (`buildRoof`).
- Rooflights and dormers are catalogue objects with `onRoof` (`rooflight`, `dormer`, in Structure). `View3D.buildOnRoof`
  finds the roof under the object's middle on any storey and takes height and slope from it; a dormer always
  faces down the slope. With no roof under them they show as their plain block. They are not cut into the roof,
  not in the roof merge, and are drawn in plan as their block; elevations do not outline them.
- Rooflights and dormers are turned to their slope whenever the model changes (`syncOnRoof` in `model.js`, from
  `touch` and `commit`; `roofHost` finds the roof), so plan and 3D agree: R cannot turn a dormer.
- The slab under a pitched roof is fitted to the outside faces of the walls found under it (`buildRoof`), not to the
  roof's size. Where an eave meets a verge its soffit stops at the wall. A downpipe that would stand inside a lower
  room moves to the eave's other end or is left out. Butterfly roofs have no gutter choice (their low edge is a valley).
- In a feet field a bare number too big for the field is read as inches (`read` in `num`): 6 in a thickness is 6".
- `SLAB` stays 0.3 m: the example house and saved projects are built on it (a 1 ft slab was tried and broke the test).
- Draw tool (`[data-tool="draw"]`, key P): lines, polylines, rectangles and circles on the plan. They are
  `level.shapes` (`{id, kind: line|poly|rect|circle, pts, closed?, color?, lw?, dash?, fill?}`), present only once
  something is drawn, so read it with `?? []`. `shapePrims` in `export.js` turns them into plan/PDF/DXF primitives
  (DXF layer `DRAWING`); `Plan2D.shapeClick`, `shapePoint`, `endShape`, `onShape`. Selection kind is `shape`. Not in 3D.
- Grid: `settings.gridShow` (false hides), `settings.gridStep` (metres, absent = 6 in / 10 cm), `settings.gridSnap`
  (false = off). `grid()` in `units.js` is the snapping step and returns 1 mm when snap is off; `gridStep()` is the
  spacing. `#btn-grid` and `#btn-snap` in the status bar, and the Project panel. `App.gridButtons` keeps them in step.
- Wall dimensions: `settings.wallDims` (`out`, `off`; absent = every wall). `wallDimPrims` in `export.js`: a dimension
  line outside each outside wall, a tag (`tag: true` text) on inside walls; on the plan they hide when a wall is under
  about 58 px long. `#btn-dims` cycles the three. (`Plan2D.showDims` and the old per-device switch are gone.)
- Shapes are drawn under doors and furniture (`Plan2D.draw`, and first in `planPrimitives`), not with the other
  annotations. Hit order: a shape's outline first unless it lies on a wall, its filled inside last. `App.setTool`
  calls `plan.endShape()` before changing `this.tool`, so a polyline in progress is kept. A rectangle has four corner
  handles (drag type `corner`); a circle's centre handle moves it. Undo while drawing takes back the last point.
- Wall dimensions run between wall centre lines (the same figure as the wall's Length), one per wall; there are no
  overall or chained dimensions. Upright dimension text reads bottom to top. Switching units resets `gridStep`.
- The 3D DXF export waits for library models (`View3D.modelsReady`).
- 3D DXF: a library model over 3,000 faces is written as its box (`userData.libraryModel`); the example house went
  from about 340 MB to 11 MB.
- A rooflight or dormer overlapping the edge of its slope is moved in until it fits (`syncOnRoof`); one too big for
  the slope stays where it is.
- In the brief window a light change must only redraw (`View3D.setLight` calls `draw`): a rebuild drops
  library models from the picture until they load again. Hand-edited instructions are not regenerated.
- AI render brief (`data-export="brief"`, `App.briefDialog`, `src/brief.js`): the current 3D view plus a prompt
  built from the project (wall finishes by storey and by side relative to the camera, roofs, windows, site,
  light for a time of day, people). `eyeLevelView`/`standAt` put the camera at 1.7 m; they raise
  `controls.maxPolarAngle`, which the controls' `start` event puts back. While the window is open the scene is
  lit for the chosen time (`View3D.setLight`, `LIGHTS`); closing `#dlg` puts daylight back. People are named
  only for doors and areas the camera can see (`clear` in `brief.js`).
- Plan symbols differ by window type (`windowMarks` in `catalog.js`, used by the plan and by PDF/DXF). An outside
  finish is a coloured band along outdoor wall faces on the plan and a line on DXF layer `FINISHES`.
- A number field that is typed outside its range says so in a toast (`num` in `renderProps`).
- Storey tabs are rebuilt only when their names or the active storey change (`levelSig`), and a
  panel re-render after a field edit waits for the tap in progress (`afterTap`). Rebuilding a
  control between press and release loses the tap; this was the "cannot switch floors" bug.
  `renderProps` and `renderLevels` themselves now wait while `app.pressed` is set (it lasts 160 ms past
  release, because on touch the field's `change` and the click both come after `pointerup`).
- In 3D-only mode, picking a storey opens the building down to it (`pickLevel`, `setAbove`).
- `#btn-units` in the status bar switches units, as does the Project panel.

- Door types: `DOORS` in `catalog.js` (`op` = how it works: swing, double, slide, bypass, pocket, bifold, barn,
  overhead, none; `look` = what the leaf is made of; `sizes` in inches). A door's `style` is saved; doors without
  one are older plain swing doors. `doorMarks` gives the plan symbol (used by the plan and by PDF/DXF),
  `View3D.buildDoor` the 3D. `WINDOW_SIZES` lists the sizes each window type is sold in.
- The panel beside the left bar (`#libpanel`) shows one thing at a time: the library (`#lib-view`, opened by
  `#btn-library`, key B) or the list of door or window types (`#tool-menu`). `App.showPanel(name, toggle)` /
  `renderPanel`; it starts shut, and what was opened last stays until another is opened (the owner asked for this:
  lists that closed after each pick annoyed them). On screens up to 900 px it floats, so a pick puts it away.
  `app.door` / `app.win` hold the next door or window (`doorOptions`, `windowOptions`), including a typed size.
- `setTool` blurs a focused panel field first: Safari leaves a field focused when a button is pressed, and a focused
  field holds its panel as it is (this showed the Project panel under the Door tool). `app.pressed` also ends after 2.5 s.
- Sections (`projectScene` in `drawing.js`): what is cut is outlined heavily, what is beyond is thin and light (`FAR`).
  Stair steps carry `userData.step` (`[rise, way up]`) and are drawn as treads on a sloping waist slab, the cut ones
  outlined together then filled (`stroke: false` prims, skipped in DXF); stairs on the viewer's side of the cut are
  dashed. Floor slabs carry `userData.slab` (outline and openings) and are cut with a gap at each opening. Dormers
  and rooflights carry `userData.polys` (the part above the roof) and `onPoly` (painted after their slope).
- More on sections: a point exactly on the cut plane counts as just in front of it. Roof/dormer polys crossed by
  the cut leave heavy cut lines (`roofCuts`; a closed ring is filled). A stair is dashed only when it is cut or
  within 2 m in front of the cut (`stairNear`). Open treads carry `step[3] = 1` (no waist slab). Door pivots
  carry `userData.ajar` and are drawn shut in every elevation and section. A dormer or rooflight on a slope
  facing away is left out of a section. Textured materials keep their real colour in `material.userData.colour`.
- A roof's covering and underside meshes carry `userData.shell` (the trimmed surfaces); a section joins their cut
  lines, across merged roofs, into rings that are filled (`shellCuts`). A section is clipped to the two ends of its
  line (`to` in `projectScene`). Library models up to `MODEL_FACES` are drawn from their own triangles (fills with
  `seam: true`, plus crease lines); heavier ones as their stand-in box. Spiral treads are open steps (dashed too).
- Where two merged roofs have slopes in one plane, the earlier roof keeps the shared part (`first` in `roofmerge.js`).
- DXF has a `DASHED` line type: anything dashed on screen, and door swings, use it.
- An upper-floor plan shows the stair below inside its opening (faint treads and walking line), in PDF/DXF too.
- Built-in rugs, tubs, showers, bathroom sinks/vanities and kitchen sinks are parts-based catalogue items in U.S.
  sizes (`rugOf`, `tub`, `shower`, `vanityOf`, `ksinkOf` in `catalog.js`). `tint: 'first'` recolours only a rug's ground.

## Things that have bitten before

- Two wrangler configs (above).
- `normalize()` silently drops unknown fields.
- Global keyboard shortcuts must stay off while any `<dialog>` is open
  (`document.querySelector('dialog[open]')` in the keydown handler).
- A dialog that is reused must not add a new observer/listener per opening.
- White furniture vanishes on the pale plan: catalogue plan pictures get a grey edge at draw time
  (`outlinedPicture`); built-in pictures had it baked in.
- Stairs: changing a storey height scales stairs proportionally (half flights stay half flights).
- The example house is a template (`Project → New from example house`), not a saved project.

## Known gaps (not yet done)

- Wall finishes are a coloured band on the plan and a line in DXF, not a hatch; elevations and sections show a colour tone only.
- Only hip and gable roofs have the per-end choice.
- Sections: a library model over 6,000 faces is still drawn as its box; a roof cut where rooms block it may show lines without a fill.
- Each roof is a rectangle; L/T/U roofs are made from several merged rectangles. Dormers and rooflights sit on the roof without cutting it.
- Stair openings are the stair's whole rectangle; L and U handrails turn sharply at landings.
- In split view a storey pick also opens the building down to it (as in 3D-only mode).
- View cube: click only (no drag to orbit); elevations there are perspective views.
- Doors and windows are not resized when a storey is lowered; slab thickness is fixed at 0.3 m.
- In feet, floor to floor reads 9' 11¾" for 9 ft walls (metric slab).
- Drawn shapes cannot be rotated as a whole, and there is no arc, ellipse or freehand line.
- Catalogue: orientation was fixed by product type, so an odd wall item may still lie flat;
  many near-identical names; some names truncated in the source data.
- Never verified on a real iPad/Safari or on the live site by a session — only by the owner.
- Room labels can overlap furniture; rooms are not clickable to name.
