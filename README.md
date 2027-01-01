# BrowserCAD

Draw a house as a floor plan in the browser and see it as a furnished 3D model, live.

```bash
npm install
npm run dev
```

`npm run build` produces a static site in `dist/` that can be hosted anywhere. `npm test` runs the unit tests.

## What it does

- **Plan editor** — draw walls with snapping (grid, wall ends, wall lines), place doors and windows on walls, drop in stairs and furniture from the library. Closed wall loops become rooms with a floor and an area label.
- **Storeys and roofs** — a project holds any number of storeys, edited one at a time from the tabs over the plan (the storey below shows in grey). Roofs come from the Roof tool and sit on the storey above the walls they cover; overlap several for a complex roof.
- **Roof tool** — the Roof button in the left toolbar (O) opens a panel with nine shapes (hip, gable, shed, flat with parapet, mansard, saltbox, pyramid, butterfly, gambrel), pitch, overhang, covering (clay tile, slate, standing-seam metal, shingle, green roof, membrane) and colours. Click on the house and the roof is placed on its own storey above the walls, sized to fit; select it later to change shape or any setting.
- **Stairs tool** — the Stairs button in the left toolbar (U) offers straight, L-shaped, U-shaped and spiral stairs with handrails (none, one side, both; handrail and baluster materials in black or stainless steel, timber, brass or white, or glass panels), open or closed treads and the turning direction. Click on the plan: the stair is made tall enough to reach the storey above, whose floor is opened over it. Select a stair to change its shape, size, number of steps or tread colour.
- **3D view** — generated from the plan as you draw: stacked storeys with floor slabs and stair openings, walls with real door and window openings, roofs, stairs and furniture. Click an object to select it. Show the whole building or only up to the storey being edited. Orbit, zoom and pan; perspective, top and front presets.
- **View cube** — a cube in the corner of the 3D view turns with the camera. Faces, edges and corners highlight separately: click a face for an elevation or the top, an edge for a view between two faces, a corner for an isometric view. The compass ring gives views from north, east, south and west, and the house button returns to the home view.
- **Finishes** — walls take a finish colour, windows and doors a frame colour, doors can be glazed, and roofs have tile and soffit colours. A *Block* (lintels, panels, rails, steps) and a *Floor opening* (double-height rooms, stairwells) are in the Structure category.
- **Wall types and outside finishes** — the Wall tool and any selected wall offer usual wall build-ups (2×4 partition, 2×6 exterior frame, brick veneer, masonry) or a typed thickness, and an outside finish: stucco, vinyl siding, fiber cement, wood clapboard, board and batten, cedar shingles, brick, painted brick, stone veneer, concrete or metal panel, each recolourable. The finish shows on the faces that look outdoors; one button puts it on every outside wall.
- **Left bar panels** — Library, Door and Window each open a panel beside the bar; it stays open until another is opened, and pressing the same button again puts it away.
- **Sections** — cut walls, slabs and stairs are outlined heavily and what lies beyond is drawn lighter; stairs show treads, risers and handrails, slabs show their stair openings, dormers and rooflights are drawn, and a stair on the viewer's side of the cut is dashed.
- **Door types** — the Door button on the left bar opens a list of the doors usual in U.S. houses: interior, entry, double, French patio, sliding patio, pocket, bifold closet, sliding closet, barn, Dutch, screen or storm, security grille, child safety gate, garage and cased opening. Each has its own plan symbol and 3D form, a list of the sizes it is sold in, and width and height fields that can be set before it is placed or afterwards.
- **Rugs and fixtures** — area rugs in sold sizes (5×8, 8×10, 9×12, runner, round, bath mat) that resize by dragging a corner or typing; bathtubs (alcove, soaking, freestanding, corner), showers, bathroom sinks and vanities (24 to 72 in) and kitchen sinks (single, double, farmhouse, bar, island, laundry).
- **Window types** — the Window tool offers the windows usual in U.S. houses: double-hung, twin double-hung, single-hung, casement, egress casement, awning, hopper, sliding, picture, transom, kitchen and bay, from a list beside the left bar, with sizes that can be chosen or typed before placing, each placed at its usual size and sill height, with optional colonial glazing bars. Select a window to change its type.
- **Roof shapes and coverings** — hip, gable, shed, flat, mansard, gambrel, saltbox, pyramid and butterfly; asphalt shingle, clay or concrete tile, slate, wood shake, standing-seam or corrugated metal, copper, membrane and green roof.
- **Floors** — the Floors button in the left toolbar (G) lists the storeys (switch, add, rename, set floor-to-floor height) and lays a floor finish in any room: oak, maple or walnut planks, vinyl plank, ceramic, slate or terracotta tile, marble, carpet, polished concrete, brick pavers.
- **Roofs over parts of the plan** — with the Roof tool, drag out a rectangle to roof just that part, each with its own shape; click an existing roof to change its shape; select a roof to drag its corners. Each end of a hip or gable roof can be switched between hip and gable. Roofs have a thickness (10 in unless changed). Overlapping roofs merge: each is trimmed where it runs under another and the valleys between them are drawn (a roof can opt out).
- **Land and landscape** — the Site button in the left toolbar (L): drag out lawns, driveways, paths, patios, gravel, planting beds and pools; drag a line for hedges and fences; click to plant trees and shrubs. Select a lawn or paving by its edge and drag a corner to resize it; select a hedge or fence piece to change the height or kind of the whole run.
- **Metres or feet and inches** — set per project in the Project panel. Every size is then shown and typed as feet and inches (12' 6"), the grid snaps to 6 in, and exports follow.
- **Photo render** — the camera menu in the 3D pane can path-trace the current view (soft shadows, bounced light, real glass) and save it as an image.
- **Dimensions and annotations** — a dimension tool (two points, then place the line), text notes, and section lines.
- **Elevations and sections** — the right-hand pane can show the four elevations and any section you have drawn, generated from the model and updated live.
- **Properties** — every wall, opening and object has editable dimensions; furniture is parametric (a wider sofa gets more cushions, a taller stair gets more steps).
- **Projects and autosave** — every change is saved automatically, with the save status shown in the top bar. Keep several projects, duplicate one before big changes, and restore earlier states from the version history. Backups download as `.json` files.
- **Undo/redo** throughout.

## How saving works

- Each change is written at once to a small crash-safety copy, then (within half a second) to the browser's IndexedDB database, which holds all projects.
- A history snapshot is kept when a project is opened or left and every five minutes while it is being edited (up to 50 per project). Restoring one first records the current state, and can be undone.
- If a save fails, the status turns red and offers a backup download, saving is retried every few seconds, and the browser warns before the tab is closed.
- When the app is deployed with accounts (below), every project is also saved to the signed-in person's account and appears on their other devices. Without that, projects live only in this browser, so clearing the site's data removes them; **Project > Download backup** gives a copy you control either way.

## Accounts and cloud saving (Cloudflare)

`worker/index.js` is a Cloudflare Worker that serves the built app and a small API; projects are stored per person in a D1 database (`migrations/`). Sign-in is handled by Cloudflare Access placed in front of the Worker, so only you and the email addresses you invite can reach the app at all. The Worker verifies the Access token on every API request and refuses everything until Access is configured.

How syncing behaves:

- Edits save on the device first and upload a moment later; the top bar says whether work is saved to the account, still syncing, or waiting for a connection.
- Each save names the server revision it was based on. If another device saved first, nothing is overwritten: the account's version opens and your version is kept as "(conflicted copy)".
- Deleting a project marks it deleted in the account (recoverable in the database) and removes it from your other devices.
- The account keeps its own version history (one entry per five minutes of editing, last 100), shown under **Project > Version history**.
- Projects are limited to about 1.9 MB each (D1's row limit).

One-time setup, from a machine signed in to Cloudflare (`npx wrangler login`):

```bash
npx wrangler d1 create browsercad
```

Put the printed `database_id` into `wrangler.jsonc`, then:

```bash
npx wrangler d1 migrations apply browsercad --remote
```

```bash
npm run deploy
```

Then in the Cloudflare dashboard, under Zero Trust > Access > Applications, add a self-hosted application for the Worker's hostname with a policy that allows your email and anyone you invite. Copy the application's AUD tag and your team domain (`https://<team>.cloudflareaccess.com`) into `POLICY_AUD` and `TEAM_DOMAIN` in `wrangler.jsonc` and deploy again.

To try it locally without Access, `.dev.vars` containing `DEV_USER=you@example.com` signs every request in as that address (this file is never deployed):

```bash
npx wrangler d1 migrations apply browsercad --local
```

```bash
npm run build && npx wrangler dev
```

## Furniture library

The library lists about 1,100 objects for space planning: seating, tables, desks, beds, storage, kitchen units, appliances, bathroom fixtures, lighting, large equipment, plants and garden furniture, next to the built-in parametric shapes. Furniture brought near a wall turns its back to it and sits flush (hold Alt to position freely); cards can be dragged onto the plan.


**IKEA set.** 307 IKEA models (sofas, chairs, tables, desks, beds, storage, outdoor) sit in their usual categories and come first in each; the IKEA chip lists the whole set, and searching a range name such as "billy" finds it.

**Full IKEA catalogue.** With IKEA chosen in the library, *Browse the full IKEA catalogue* opens a window with about six thousand models, arranged by IKEA's own categories, with search by name, type, colour or article number. The models live in a Cloudflare R2 bucket (`ikea-library`, bound to the Worker as `IKEA`); only a small index is loaded up front and each model is fetched when first used. Models you pick stay listed in the main library.
The models come from Poly Haven and the Sweet Home 3D model libraries. `src/models.json` holds all 1,400 converted models; `src/catalog.js` decides which are listed (small props, clothing, road pieces and the like are left out) and files them into categories by name.

**Your own models.** The Import button in the library (or dropping files on it) adds `.glb` models, including Draco-compressed ones. Each is measured, given a plan picture and a thumbnail in the browser, kept on the device and stored in your account in the `user_models` and `user_model_parts` tables (files are split into 1.4 MB chunks; up to 33 MB per model, 300 models per person). Right-click an imported card to rename or delete it.

- `models/glb/` holds the web-ready files, `src/models.json` their names and sizes, and `models/lib/` a plan-view picture and a thumbnail for each.
- `scripts/build-models.mjs` is the pipeline that produced them (download, simplify to about 9,000 triangles, 512 px WebP textures, Meshopt compression).
- When deployed, the Worker serves models at `/models/<name>.glb` and pictures at `/lib/<name>.webp` from the D1 `assets` table; `npm run models:upload` fills that table. In `npm run dev` and `npm run preview` they are read straight from `models/`.
- In the plan a model is drawn from its top-down picture. In DXF and PDF plan exports and in elevations and sections it is drawn as its bounding box.
- Each object has an "Above floor" height, used for ceiling lights, wall shelves and things standing on tables.

## Exports

| Export | Format | Notes |
| --- | --- | --- |
| Drawings | PDF | A3 landscape set, each sheet at a standard scale (1:50, 1:100 …) with scale bar and title block: floor plan with dimensions and notes, four elevations, every section, then the 3D view |
| Floor plan | DXF | 2D, on layers (WALLS, DOORS, WINDOWS, FURNITURE, STAIRS, DIMENSIONS, ROOMS), units in metres |
| 3D model | DXF | 3D faces on the same layers, z-up, units in metres |
| 3D model | GLB | glTF binary with materials, for Blender, SketchUp, game engines and web viewers |
| Rendered image | PNG | The current 3D camera at screen size, Full HD or 4K |
| Floor plan | PNG | The plan view as shown |

DWG is a proprietary binary format and is not written directly. The DXF files open in AutoCAD, ArchiCAD, Revit, BricsCAD, LibreCAD and others, and can be saved as DWG from there.

## Shortcuts

| Key | Action |
| --- | --- |
| `V` `W` `D` `N` | Select, Wall, Door, Window |
| `M` `T` `S` | Dimension, Text note, Section line |
| `R` / `Shift+R` | Rotate object 90° / 15° |
| `Del` | Delete selection |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / redo |
| `Ctrl+D` | Duplicate |
| `F` | Zoom plan to extents |
| 3D: drag, right-drag, scroll | Orbit, pan, zoom |
| `Shift` (wall tool) | Lock to 45° steps |
| `Alt` | Disable grid snapping |
| `Esc` / right-click | Finish the wall run, or leave the tool |
| Scroll, middle-drag, `Space`+drag | Zoom and pan the plan |

## Code map

- `src/model.js` — project data, undo/redo; `src/houses.js` — the example house
- `src/geometry.js` — wall maths and room detection
- `src/catalog.js` — parametric furniture and stairs, shared by plan and 3D
- `src/plan2d.js` — canvas plan editor
- `src/view3d.js` — three.js scene built from the plan
- `src/drawing.js` — elevation and section generator, drawing viewer
- `src/export.js` — DXF, PDF and download helpers
- `src/storage.js` — IndexedDB project store and version history
- `src/cloud.js` — account sync (push, pull, conflict handling)
- `worker/index.js`, `migrations/`, `wrangler.jsonc` — Cloudflare Worker API, database schema and deployment config
- `src/main.js` — toolbars, library, properties panel, shortcuts

## AI render brief

Export → AI render brief saves the 3D view as a picture and writes instructions for an AI image generator: which material goes where (read from the project), the light for a chosen time of day, and where to place people. An Eye level button stands the camera at 1.7 m, square on to the building.

## Roof details

A pitched roof can have gutters with downpipes (roof panel). Rooflights and dormers are in the library under Structure: place one over a roof and it sits on the slope; a dormer faces down the slope.

## Drawing, grid and dimensions

- **Draw** (P): lines, polylines, rectangles and circles on the plan, with colour, weight, dashes and fill. They are in the PDF and DXF.
- **Grid**: show or hide it, choose its spacing, and turn snapping on or off (status bar, or the Project panel).
- **Wall dimensions**: every wall is dimensioned in the project's unit, with dimension lines outside and tags inside; the ruler button cycles all walls, outside walls only, hidden.
