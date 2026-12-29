# BrowserCAD

Draw a house as a floor plan in the browser and see it as a furnished 3D model, live.

```bash
npm install
npm run dev
```

`npm run build` produces a static site in `dist/` that can be hosted anywhere. `npm test` runs the unit tests.

## What it does

- **Plan editor** — draw walls with snapping (grid, wall ends, wall lines), place doors and windows on walls, drop in stairs and furniture from the library. Closed wall loops become rooms with a floor and an area label.
- **3D view** — generated from the plan as you draw: walls with real door and window openings, door leaves, glazed windows, stairs and furniture. Orbit, zoom and pan; perspective, top and front presets.
- **Dimensions and annotations** — a dimension tool (two points, then place the line), text notes, and section lines.
- **Elevations and sections** — the right-hand pane can show the four elevations and any section you have drawn, generated from the model and updated live.
- **Properties** — every wall, opening and object has editable dimensions; furniture is parametric (a wider sofa gets more cushions, a taller stair gets more steps).
- **Projects and autosave** — every change is saved automatically, with the save status shown in the top bar. Keep several projects, duplicate one before big changes, and restore earlier states from the version history. Backups download as `.json` files.
- **Undo/redo** throughout.

## How saving works

- Each change is written at once to a small crash-safety copy, then (within half a second) to the browser's IndexedDB database, which holds all projects.
- A history snapshot is kept when a project is opened or left and every five minutes while it is being edited (up to 50 per project). Restoring one first records the current state, and can be undone.
- If a save fails, the status turns red and offers a backup download, saving is retried every few seconds, and the browser warns before the tab is closed.
- Everything is stored in this browser on this computer. There is no cloud sync yet, so clearing the site's data removes projects; use **Project > Download backup** for a copy you control.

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

- `src/model.js` — project data, undo/redo, sample house
- `src/geometry.js` — wall maths and room detection
- `src/catalog.js` — parametric furniture and stairs, shared by plan and 3D
- `src/plan2d.js` — canvas plan editor
- `src/view3d.js` — three.js scene built from the plan
- `src/drawing.js` — elevation and section generator, drawing viewer
- `src/export.js` — DXF, PDF and download helpers
- `src/storage.js` — IndexedDB project store and version history
- `src/main.js` — toolbars, library, properties panel, shortcuts
