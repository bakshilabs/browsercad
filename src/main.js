// Application shell: toolbars, object library, properties panel, shortcuts, exports.
import * as THREE from 'three';
import { Model, emptyProject, uid, emptyLevel, SLAB, syncRoof, levelHeight, levelElevation, makeItem } from './model.js';
import { Plan2D } from './plan2d.js';
import { View3D } from './view3d.js';
import { initViewCube } from './viewcube.js';
import { startIkea, showIkea } from './ikea.js';
import { renderBrief, TIMES, PEOPLE } from './brief.js';
import { units, gridStep, fmtLen, fmtDims, fmtArea, fmtSmall, unitLabel, parseLen, feetInches } from './units.js';
import { sampleProject } from './houses.js';
import { initUserModels, importModel, renameUserModel, deleteUserModel } from './usermodels.js';
import { modelImage, forgetModel } from './models3d.js';
import { CATALOG, CATEGORIES, drawPartsTopDown, ROOFS, roofEnds, ROOF_THICK, COVERINGS, FINISHES, WINDOWS, WINDOW_SIZES, DOORS, SITE, FLOORS, EAVE, PITCH, STAIRS, RAIL_MATS, stairSteps } from './catalog.js';
import { findRooms, wallFrame, openingSpan, same, clamp, sectionView, wallSides, pointInside, pointInPoly } from './geometry.js';
import { planDxf, modelDxf, drawingsPdf, planPrimitives, shiftPrims, download } from './export.js';
import { DrawingView, ELEVATIONS, projectScene, primsExtent } from './drawing.js';
import { ProjectStore } from './storage.js';
import { Sync, signature } from './cloud.js';
import { toast, initTooltips, contextMenu, closeContextMenu, confirmDialog, clearToasts } from './ui.js';

const SAVE_DELAY = 400;            // ms after the last change before writing to IndexedDB
const SNAPSHOT_EVERY = 5 * 60000;  // at most one automatic history snapshot per 5 minutes

const $ = (s) => document.querySelector(s);

const HINTS = {
  select: 'Click to select · drag to move · drag empty space to pan · scroll to zoom · R rotate · Del delete',
  wall: 'Click to start a wall, click again for each corner · Shift locks 45° · Esc or right-click to finish',
  door: 'Click a wall to place a door — the side you click from sets the swing',
  window: 'Choose the window type on the right, then click a wall to place it',
  floor: 'Choose a floor finish on the right, then click a room to lay it · switch storeys in the panel',
  site: 'Choose what to add on the right · drag out lawns and paving, drag a line for hedges and fences, click to plant trees · Esc when done',
  stairs: 'Choose the stair shape on the right, then click where it should go · the floor above opens over it',
  roof: 'Choose a roof shape on the right · click the house to fit one roof to it, or drag out a rectangle to roof one part · click an existing roof to change its shape',
  place: 'Click to place · snaps flush to walls · R rotates · Alt for free positioning · Esc when done',
  dim: 'Click the two points to measure, then click again to position the dimension line · Esc when done',
  draw: 'Choose line, polyline, rectangle or circle on the right · click point to point · Shift locks 45° · Esc when done',
  note: 'Click where the text should go, then type it in the panel on the right',
  section: 'Click two points to draw a section line across the plan · Shift locks 45°',
};

const TOUCH = matchMedia('(pointer: coarse)').matches;
const TOUCH_HINTS = {
  select: 'Tap to select · drag to move · one finger on empty space pans · pinch to zoom',
  wall: 'Pencil: press, drag and lift to draw each wall (or tap corner to corner) · finger pans · tap Finish wall when done',
  door: 'Tap a wall to place a door',
  window: 'Choose the window type in the panel, then tap a wall',
  floor: 'Choose a floor finish in the panel, then tap a room',
  site: 'Choose what to add in the panel · Pencil: drag out an area or a line (or tap its two ends) · tap to plant trees',
  roof: 'Choose a roof shape in the panel · drag out the part to roof (two fingers move the plan) · tap the house to fit one roof, tap a roof to change its shape',
  stairs: 'Choose the stair shape in the panel, then tap where it should go',
  place: 'Tap to place · snaps flush to walls · tap Done when finished',
  dim: 'Drag between the two points to measure, then drag out to position the line',
  draw: 'Choose a shape in the panel · Pencil: drag it out (or tap point to point) · tap Done to finish a polyline',
  note: 'Tap where the text should go, then type it in the panel',
  section: 'Drag a line across the plan to cut a section',
};

/** What to call a placed object: one sold by size ("Vanity 48 in") gives the size it has now once it is resized. */
const SIZED = /,?\s+[\d½.]+(\s*×\s*[\d½.]+)?\s*(in|ft)(\s+base)?$/;
function itemName(it) {
  const def = CATALOG[it.type];
  if (!SIZED.test(def.name) || (Math.abs(it.w - def.w) < 0.005 && Math.abs(it.d - def.d) < 0.005)) return def.name;
  return `${def.name.replace(SIZED, '')} ${fmtDims(it.w, it.d)}`;
}

// Pictures of each window type for the menus.
const WICON = { double: 'M5 3h14v18H5zM5 12h14', single: 'M5 3h14v18H5zM5 12h14M9 16h6', casement: 'M5 3h14v18H5zM5 3l14 9-14 9', awning: 'M4 6h16v12H4zM4 18l8-12 8 12', hopper: 'M4 6h16v12H4zM4 6l8 12 8-12',
        slider: 'M3 6h18v12H3zM12 6v12M6 12h3M15 12h3', picture: 'M3 5h18v14H3z', twin: 'M2 4h9v16H2zM13 4h9v16h-9zM2 12h9M13 12h9', transom: 'M2 9h20v6H2z', egress: 'M6 3h12v18H6zM6 3l12 9-12 9M9 12h1', garden: 'M3 7h18v11H3zM8 7v11M16 7v11M3 7l3-3h12l3 3', bay: 'M2 9l5-3h10l5 3M2 9v9l5 2h10l5-2V9M7 6v14M17 6v14' };

// Plan-style pictures of each door type for the menus.
const DOOR_ICON = {
  interior: 'M4 20h3M17 20h3M7 20V6M7 6a14 14 0 0 1 10 14', entry: 'M4 20h3M17 20h3M7 20V6M7 6a14 14 0 0 1 10 14M9 9h2',
  double: 'M3 20h2M19 20h2M5 20v-7M19 20v-7M5 13a7 7 0 0 1 7 7M19 13a7 7 0 0 0-7 7', french: 'M3 20h2M19 20h2M5 20v-7M19 20v-7M5 13a7 7 0 0 1 7 7M19 13a7 7 0 0 0-7 7M3 8h18',
  slider: 'M2 12h3M19 12h3M5 10h8M11 14h8M14 10l-2-2M14 10l-2 2', pocket: 'M2 12h6M18 12h4M8 12h6M14 9v6', bifold: 'M3 18h2M19 18h2M5 18l4-7 4 7M13 18l3-5 3 5',
  bypass: 'M2 12h2M20 12h2M4 10h7M9 14h7M14 10h6', barn: 'M2 14h8M16 14h6M6 11h12M3 8h18', dutch: 'M6 3h12v18H6zM6 12h12M15 8h1M15 16h1',
  storm: 'M6 3h12v18H6zM8 5h8v8H8zM8 15h8v4H8z', grille: 'M6 3h12v18H6zM9 3v18M12 3v18M15 3v18M6 9h12M6 15h12', gate: 'M4 6v14M20 6v14M4 10h16M4 19h16M8 10v9M12 10v9M16 10v9',
  garage: 'M3 20V6h18v14M3 10h18M3 14h18M3 18h18', cased: 'M5 20V5h14v15',
};

const SHAPES = { line: 'Line', poly: 'Polyline', rect: 'Rectangle', circle: 'Circle' };

class App {
  constructor() {
    this.model = new Model();
    units.get = () => (this.model.data.settings.units === 'm' ? 'm' : 'ft');
    units.step = () => this.model.data.settings.gridStep || 0;
    units.snap = () => this.model.data.settings.gridSnap !== false;
    this.shape = { kind: 'line', color: '#30343a', lw: 1.5, dash: false, fill: '' };   // what the Draw tool makes next
    // A first visit on this device starts from the sample house, unless the account already has projects.
    this.freshStart = !this.model.loadFromStorage();
    if (this.freshStart) {
      this.model.data = sampleProject();
      this.model.saved = JSON.stringify(this.model.data);
    }
    this.tool = 'select';
    this.placeType = null;
    this.placeRot = 0;
    this.selection = null;
    this.rooms = findRooms(this.model.data.walls);

    // Rooms must be up to date before the views redraw, so this listener goes first.
    this.model.on((kind) => {
      this.rooms = findRooms(this.model.data.walls);
      // Library cards show sizes, so they follow the project's units (another project, undo, reload).
      const u = units.get();
      if (this.libUnits !== u) { this.libUnits = u; if (this.libReady) this.renderLibrary(); }
      $('#btn-units').textContent = u === 'ft' ? 'ft-in' : 'm';
      this.gridButtons();
      if (kind === 'replace') {
        // Undo/redo or a different project: keep the selection only if it still exists,
        // and drop any half-drawn wall or dimension that referred to the old state.
        if (this.selection && !this.model.find(this.selection.kind, this.selection.id)) this.selection = null;
        if (this.plan) { this.plan.wallStart = null; this.plan.pending = []; }
      }
      this.renderLevels();
    });
    this.showAbove = true; // 3D shows every storey, not just up to the one being edited
    this.plan = new Plan2D($('#plan'), this);
    this.view = new View3D($('#pane-3d'), this);
    this.drawing = new DrawingView($('#drawing'));
    this.drawingKey = '3d';
    this.model.on((kind) => {
      if (kind === 'commit') this.freshStart = false;
      if (kind !== 'touch') this.scheduleSave();
      this.plan.draw();
      this.refreshDrawingList();
      this.updateDrawing(false);
      this.renderProps(kind === 'replace');
      this.updateButtons();
    });

    this.buildLibrary();
    this.roof = { kind: 'hip', pitch: PITCH, eave: EAVE, cover: 'tile' };
    this.stair = { kind: 'straight', rail: 'both' };
    this.win = { style: 'double' };
    this.door = { style: 'interior' };   // the Door tool's next door      // the Window tool's next window
    this.wall = {};                      // the Wall tool's outside finish for new walls
    this.site = { type: 'lawn' };        // the Site tool's current choice
    this.floor = { finish: 'oak' };      // the Floors tool's finish for the next room
    initViewCube(this.view, $('#viewcube'));
    // The full IKEA catalogue's index arrives in the background; saved projects may use models from it.
    startIkea().then((rows) => { if (rows.length) { this.ikeaCount = rows.length; this.renderLibrary(); this.plan?.draw?.(); } });
    this.bindUI();
    this.refreshDrawingList();
    this.setTool('select');
    this.renderProps(true);
    this.updateButtons();
    window.app = this; // handy for debugging from the console
    this.ready = this.initStorage();
  }

  // ---- saving, projects and version history ------------------------------

  /** Top-bar status: where the work is safe right now (this device, and the account if signed in). */
  setSaveStatus(state, text) {
    const el = $('#save-status');
    this.saveState = state;
    const sync = this.sync?.state ?? 'off';
    let cls = state, label = text, title = 'Your work is saved automatically in this browser. Project > Download backup keeps a copy elsewhere.';
    if (state === 'error') title = 'Automatic saving is failing. Click to download a backup file now.';
    else if (state === 'saved' && sync !== 'off') {
      const who = this.sync.email ? ` (${this.sync.email})` : '';
      if (sync === 'synced') { label = text.replace('Saved', 'Saved to your account'); title = 'Saved on this device and in your account' + who + '.'; }
      else if (sync === 'syncing') { cls = 'saving'; label = 'Saved here · syncing…'; title = 'Saved on this device; uploading to your account' + who + '.'; }
      else if (sync === 'offline') { cls = 'saving'; label = 'Saved here · offline'; title = 'Saved on this device. It will upload to your account when the connection returns.'; }
      else if (sync === 'signed-out') { cls = 'error'; label = 'Saved here · sign in to sync'; title = 'Saved on this device only. Click to sign in again and resume syncing.'; }
    }
    this.statusText = text;
    el.className = 'save-status ' + cls;
    el.textContent = label;
    el.title = title;
  }

  createSync() {
    this.sync = new Sync(this.store, {
      onState: () => { if (this.statusText) this.setSaveStatus(this.saveState, this.statusText); },
      flushOpen: () => this.saveNow(),
      openSig: () => signature(this.model.saved),
      currentId: () => this.model.projectId,
      canReplaceOpen: () => this.saveState === 'saved' && !this.plan.drag,
      flash: (msg) => this.flash(msg, 9000),
      onOpenReplaced: (rec, why) => {
        this.model.reset(rec.data, rec.id, rec.updatedAt);
        this.plan.fit(); this.plan.draw();
        if (why) this.flash(why);
      },
    });
  }

  async initStorage() {
    this.store = new ProjectStore();
    this.lastSnapshotAt = 0;
    const opening = this.store.open();
    this.saveChain = opening.catch(() => {}); // saves requested meanwhile wait for the database
    try {
      await opening;
      this.createSync();
      // New device: if the account already holds projects, open the latest one rather than a sample.
      if (this.freshStart && !(await this.store.list()).length) {
        await Promise.race([this.sync.connect(), new Promise((r) => setTimeout(r, 4000))]);
        if (this.sync.mode === 'on') {
          await this.sync.tick();
          const latest = (await this.store.list())[0];
          if (latest && this.freshStart) {
            const rec = await this.store.get(latest.id);
            this.model.reset(rec.data, rec.id, rec.updatedAt);
            this.plan.fit(); this.plan.draw();
          }
        }
      }
      // If the durable copy is newer than the crash mirror (or there was no mirror), prefer it.
      const stored = await this.store.get(this.model.projectId);
      if (stored && stored.updatedAt > this.model.updatedAt) this.model.reset(stored.data, stored.id, stored.updatedAt);
      this.lastSnapshotAt = Date.now(); // the 'Opened' entry below is this session's first snapshot
      await this.saveNow();
      await this.store.addSnapshot(this.model.projectId, this.model.saved, 'Opened');
      this.sync.start(); // not awaited: local saving never waits for the network
    } catch (err) {
      console.error(err);
      this.store = null;
      this.setSaveStatus(this.model.mirrorOk ? 'saving' : 'error', this.model.mirrorOk ? 'Saved (basic mode, no history)' : 'Not saved · get backup');
    }
  }

  scheduleSave() {
    if (!this.store) {
      if (this.saveChain) this.setSaveStatus(this.model.mirrorOk ? 'saving' : 'error', this.model.mirrorOk ? 'Saved (basic mode, no history)' : 'Not saved · get backup');
      return;
    }
    this.setSaveStatus('saving', 'Saving…');
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveNow(), SAVE_DELAY);
  }

  /** Write the open project to IndexedDB. Writes are queued so they never overlap. */
  saveNow() {
    if (!this.store) return Promise.resolve();
    clearTimeout(this.saveTimer);
    const m = this.model;
    const json = m.saved;
    const record = { id: m.projectId, name: m.data.settings.name, updatedAt: m.updatedAt, data: JSON.parse(json), sig: signature(json) };
    this.saveChain = this.saveChain.then(async () => {
      try {
        // Keep the sync bookkeeping, and only flag the project for upload if its content really changed.
        const stored = await this.store.update(record.id, (prev) => ({
          ...record, revision: prev?.revision || 0, dirty: prev ? prev.dirty || prev.sig !== record.sig || prev.name !== record.name : true,
        }));
        if (stored.dirty) this.sync?.queue(record.id);
        if (Date.now() - this.lastSnapshotAt > SNAPSHOT_EVERY) {
          this.lastSnapshotAt = Date.now();
          await this.store.addSnapshot(record.id, json, 'Autosave');
        }
        if (m.saved === json && m.projectId === record.id) {
          this.setSaveStatus('saved', 'Saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        }
        clearTimeout(this.retryTimer);
      } catch (err) {
        console.error('Autosave failed', err);
        this.setSaveStatus('error', 'Not saved · get backup');
        clearTimeout(this.retryTimer);
        this.retryTimer = setTimeout(() => this.saveNow(), 5000);
      }
    });
    return this.saveChain;
  }

  downloadBackup() {
    download(this.fileBase() + '.json', JSON.stringify(this.model.data, null, 2), 'application/json');
  }

  /** Leave the current project safely (saved, with a history entry) and open another. */
  async openProject(record) {
    if (this.store) {
      await this.saveNow();
      await this.store.addSnapshot(this.model.projectId, this.model.saved, 'Closed').catch(() => {});
    }
    this.model.reset(record.data, record.id);
    this.lastSnapshotAt = Date.now();
    this.selection = null;
    this.setTool('select');
    this.plan.fit(); this.plan.draw();
    this.view.ensureBuilt(); this.view.frameView('iso');
    await this.saveNow();
    if (this.store) await this.store.addSnapshot(record.id, this.model.saved, 'Opened').catch(() => {});
    toast(`Opened "${this.model.data.settings.name}"`, { ms: 2200 });
  }

  async createProject(data, name) {
    const names = new Set(this.store ? (await this.store.list()).map((p) => p.name) : []);
    names.add(this.model.data.settings.name);
    let unique = name, n = 2;
    while (names.has(unique)) unique = `${name} ${n++}`;
    const copy = JSON.parse(JSON.stringify(data));
    copy.settings = { ...copy.settings, name: unique };
    await this.openProject({ id: uid(), data: copy });
  }

  showDialog(title, note) {
    $('#dlg-title').textContent = title;
    $('#dlg-note').textContent = note;
    const list = $('#dlg-list');
    list.textContent = '';
    if (!$('#dlg').open) $('#dlg').showModal();
    return (label, sub, cls, ...actions) => {
      const row = document.createElement('div');
      row.className = 'dlg-row ' + (cls || '');
      const grow = document.createElement('div');
      grow.className = 'grow';
      grow.append(Object.assign(document.createElement('b'), { textContent: label }), Object.assign(document.createElement('small'), { textContent: sub }));
      row.append(grow);
      for (const [text, fn, c] of actions) {
        const b = document.createElement('button');
        b.textContent = text;
        if (c) b.className = c;
        b.addEventListener('click', fn);
        row.append(b);
      }
      list.append(row);
    };
  }

  async showProjects() {
    if (!this.store) return this.flash('Project storage is unavailable in this browser');
    await this.saveNow();
    const when = (t) => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    const signedIn = this.sync?.mode === 'on' || this.sync?.mode === 'offline';
    const row = this.showDialog('All projects', signedIn
      ? `Signed in as ${this.sync.email ?? 'your account'}. Projects are saved on this device and in your account, and appear on your other devices.`
      : 'Projects are stored in this browser on this device only. Download a backup to keep a copy elsewhere.');
    for (const p of await this.store.list()) {
      const current = p.id === this.model.projectId;
      row(p.name, 'Last changed ' + when(p.updatedAt), current ? 'current' : '',
        ...(current ? [] : [['Open', async () => { await this.openProject(await this.store.get(p.id)); $('#dlg').close(); }]]),
        ['Delete', async () => {
          if (!(await confirmDialog(`Delete "${p.name}"?`, 'The project and its version history will be removed from this device and your account.'))) return this.showProjects();
          await this.store.remove(p.id);
          this.sync?.remove(p.id);
          if (current) {
            const rest = await this.store.list();
            if (rest.length) await this.openProject(await this.store.get(rest[0].id));
            else { this.model.reset(emptyProject(), uid()); await this.saveNow(); this.plan.fit(); this.plan.draw(); }
          }
          this.showProjects();
        }, 'danger']);
    }
  }

  async showHistory() {
    if (!this.store) return this.flash('Version history is unavailable in this browser');
    await this.saveNow();
    const id = this.model.projectId;
    const row = this.showDialog('Version history — ' + this.model.data.settings.name,
      'Saved automatically when you open or leave the project and every few minutes while you work. Restoring keeps the current state as a new entry, so nothing is lost.');
    const snaps = await this.store.snapshots(id);
    if (!snaps.length) row('No earlier versions yet', '', '');
    const restore = async (d, at) => {
      await this.store.addSnapshot(id, this.model.saved, 'Before restore');
      this.model.load(d); // undoable
      this.plan.fit(); this.plan.draw();
      await this.saveNow();
      $('#dlg').close();
      this.flash('Restored the version from ' + new Date(at).toLocaleTimeString());
    };
    if (this.sync?.mode === 'on') {
      // Versions kept in the account, which also cover work done on other devices.
      this.sync.versions(id).then((list) => {
        if (this.model.projectId !== id || !$('#dlg').open) return;
        for (const v of list) {
          row(new Date(v.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'medium' }), `In your account · revision ${v.revision}`, '',
            ['Restore', async () => restore((await this.sync.version(id, v.vid)).data, v.at)]);
        }
      }).catch(() => {});
    }
    for (const s of snaps) {
      const d = JSON.parse(s.json);
      const same = s.json === this.model.saved;
      const count = (k) => (d.levels ?? [d]).reduce((n, l) => n + (l[k]?.length ?? 0), 0);
      row(new Date(s.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'medium' }),
        `${s.reason} · ${count('walls')} walls, ${count('openings')} openings, ${count('items')} objects${same ? ' · same as now' : ''}`, '',
        ...(same ? [] : [['Restore', () => restore(d, s.at)]]));
    }
  }

  async action(kind) {
    if (kind === 'dims') return $('#btn-dims').click();
    if (kind === 'help') return this.showShortcuts();
    try {
      if (kind === 'new') await this.createProject(emptyProject(), 'Untitled house');
      else if (kind === 'sample') await this.createProject(sampleProject(), 'Modern classical house');
      else if (kind === 'duplicate') await this.createProject(this.model.data, this.model.data.settings.name + ' copy');
      else if (kind === 'projects') await this.showProjects();
      else if (kind === 'history') await this.showHistory();
      else if (kind === 'backup') this.downloadBackup();
      else if (kind === 'import') $('#file-input').click();
    } catch (err) {
      console.error(err);
      this.flash('That did not work: ' + err.message);
    }
  }

  // ---- tools & selection ------------------------------------------------

  setTool(tool, placeType = null) {
    // Safari leaves a typed-in field focused when a button is pressed, and a focused field holds its panel
    // as it is. Picking a tool is a fresh start: let go of the field so the tool's own panel can show.
    const held = document.activeElement;
    if (held?.tagName === 'INPUT' && $('#props').contains(held)) held.blur();
    this.plan.endShape();   // a polyline being drawn is kept, whichever way its tool is left
    this.tool = tool;
    this.placeType = tool === 'roof' ? ROOFS[this.roof.kind] : tool === 'stairs' ? STAIRS[this.stair.kind] : tool === 'site' ? this.site.type : placeType;
    if (tool !== 'select') this.selection = null;
    this.plan.cancel();
    // On a narrow screen the panel is a drawer; these tools keep all their choices there, so it opens with them.
    if (innerWidth <= 900 && ['floor', 'site', 'roof', 'draw', 'door', 'window'].includes(tool) && tool !== this.lastTool) document.body.classList.remove('hide-props');
    this.lastTool = tool;
    document.body.className = document.body.className.replace(/\btool-\S+/g, '').trim() + ' tool-' + tool;
    // With the side panel open, the Door or Window tool brings its own list into it, however the tool was picked.
    if ((tool === 'door' || tool === 'window') && !document.body.classList.contains('hide-side') && this.panel !== tool) { this.panel = tool; }
    if (this.panel === tool) this.renderPanel();
    document.querySelectorAll('.tools button').forEach((b) => { b.classList.toggle('active', b.dataset.tool === tool); b.setAttribute('aria-pressed', b.dataset.tool === tool); });
    clearToasts();
    document.querySelectorAll('#library button').forEach((b) => b.classList.toggle('active', tool === 'place' && b.dataset.type === placeType));
    $('#hint').textContent = this.hint();
    this.toolStateChanged();
    this.renderProps(true);
    this.plan.draw();
  }

  select(sel) {
    const changed = JSON.stringify(sel) !== JSON.stringify(this.selection);
    this.selection = sel;
    // On a narrow screen the properties panel is a drawer: open it when something is picked.
    if (changed && innerWidth <= 900) {
      // The properties sheet opens with a selection and goes away with it.
      document.body.classList.toggle('hide-props', !sel);
      if (sel) { document.body.classList.add('hide-side'); requestAnimationFrame(() => this.keepSelectionVisible()); }
    }
    if (changed) this.renderProps(true);
    this.plan.draw();
  }

  /**
   * The panel beside the tool bar shows one thing at a time: the library, or the list of door or window types.
   * Whatever was opened last stays until something else is opened; pressing its button again puts the panel away.
   */
  showPanel(name, toggle = false) {
    const body = document.body.classList, shown = !body.contains('hide-side');
    if (toggle && shown && this.panel === name) body.add('hide-side');
    else { this.panel = name; body.remove('hide-side'); }
    this.renderPanel();
    // The drawing area changed size: keep the plan centred in it.
    if (shown === body.contains('hide-side') && innerWidth > 900) requestAnimationFrame(() => { this.plan.fit(); this.plan.draw(); });
  }

  renderPanel() {
    const name = this.panel ?? 'library', shown = !document.body.classList.contains('hide-side'), list = name === 'door' || name === 'window';
    $('#lib-view').hidden = list;
    const m = $('#tool-menu');
    m.hidden = !list;
    $('#btn-library').classList.toggle('open', shown && !list);
    $('#btn-library').setAttribute('aria-expanded', shown && !list);
    for (const t of ['door', 'window']) $(`[data-tool="${t}"]`).classList.toggle('open', shown && name === t);
    if (!list) return;
    const door = name === 'door', now = door ? this.door.style : this.win.style, at = m.dataset.kind === name ? m.scrollTop : 0;
    m.textContent = '';
    m.dataset.kind = name;
    m.append(Object.assign(document.createElement('h3'), { textContent: door ? 'Doors' : 'Windows' }));
    for (const [k, t] of Object.entries(door ? DOORS : WINDOWS)) {
      const b = document.createElement('button');
      b.className = k === now ? 'active' : '';
      b.setAttribute('aria-pressed', k === now);
      b.innerHTML = `<svg viewBox="0 0 24 24" width="26" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${(door ? DOOR_ICON : WICON)[k]}"/></svg>`;
      b.append(Object.assign(document.createElement('span'), { textContent: door ? t.name : `${t.name} window` }), Object.assign(document.createElement('small'), { textContent: fmtDims(t.width, t.height) }));
      b.addEventListener('click', () => {
        if (door) this.door = { style: k }; else this.win = { style: k, grille: this.win.grille };
        this.setTool(name);   // shows the type's settings; the list stays open
        // On a narrow screen the panel floats over the plan, so it steps aside for the wall to be tapped.
        if (innerWidth <= 900) { document.body.classList.add('hide-side'); this.renderPanel(); }
      });
      m.append(b);
    }
    m.append(Object.assign(document.createElement('p'), { className: 'note', textContent: `Pick a type, then click a wall. Its sizes are in the panel on the right.` }));
    m.scrollTop = at;
  }

  /** Keep the grid, snap and wall-dimension buttons in step with the project. */
  gridButtons() {
    const st = this.model.data.settings;
    $('#btn-grid').setAttribute('aria-pressed', st.gridShow !== false);
    $('#btn-snap').setAttribute('aria-pressed', st.gridSnap !== false);
    $('#btn-dims').setAttribute('aria-pressed', st.wallDims === 'off' ? 'false' : st.wallDims === 'out' ? 'mixed' : 'true');
  }

  hint() { return (TOUCH ? TOUCH_HINTS : HINTS)[this.tool]; }

  /** Keep the on-screen Done / Finish button in step with the tool (there may be no keyboard). */
  toolStateChanged() {
    const b = $('#btn-done');
    b.hidden = this.tool === 'select';
    b.textContent = this.tool === 'wall' && this.plan.wallStart ? 'Finish wall' : 'Done';
    // The active tool's instructions sit on the canvas, where the eyes already are.
    const pill = $('#hint-pill');
    pill.hidden = this.tool === 'select';
    if (!pill.hidden) {
      const name = this.tool === 'place' ? CATALOG[this.placeType]?.name : { wall: 'Wall', door: 'Door', window: 'Window', roof: 'Roof', stairs: 'Stairs', floor: 'Floors', site: SITE.find((x) => x[0] === this.site.type)?.[1] ?? 'Site', dim: 'Measure', note: 'Text', section: 'Section', draw: SHAPES[this.shape.kind] }[this.tool];
      pill.textContent = '';
      pill.append(Object.assign(document.createElement('b'), { textContent: name }), this.hint());
    }
  }

  /** Called after every plan redraw: keeps the on-canvas controls in step with the view. */
  planDrawn() {
    const plan = this.plan;
    $('#zoom-level').textContent = Math.round((plan.scale / 55) * 100) + '%';
    const ft = units.get() === 'ft', k = ft ? 0.3048 : 1;
    const nice = (ft ? [0.5, 1, 2, 5, 10, 20, 50, 100, 200] : [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50]).find((m) => m * k * plan.scale >= 56) ?? (ft ? 200 : 50);
    $('#scalebar i').style.width = nice * k * plan.scale + 'px';
    $('#scalebar span').textContent = ft ? (nice < 1 ? '6 in' : nice + ' ft') : nice < 1 ? nice * 100 + ' cm' : nice + ' m';
    const d = this.model.data;
    const empty = d.levels.every((l) => !l.walls.length && !l.items.length && !l.shapes?.length) && this.tool === 'select' && !this.plan.drag;
    $('#empty').hidden = !empty;
    $('#empty-3d').hidden = d.levels.some((l) => l.walls.length || l.items.length) || this.drawingKey !== '3d';
    this.placeSelBar();
  }

  /** Floating actions above the selected object. */
  placeSelBar() {
    const bar = $('#sel-bar');
    const s = this.tool === 'select' && !this.plan.drag ? this.selected() : null;
    if (!s) { bar.hidden = true; return; }
    const key = s.kind + ':' + (s.obj.id ?? '');
    if (bar.hidden || this.selBarKey !== key) this.selBarShown = performance.now();
    this.selBarKey = key;
    const o = s.obj, plan = this.plan;
    let p, up = 0.5;
    if (s.kind === 'item') { p = o; up = Math.hypot(o.w, o.d) / 2; }
    else if (s.kind === 'wall') p = { x: (o.a.x + o.b.x) / 2, y: (o.a.y + o.b.y) / 2 };
    else if (s.kind === 'opening') { const w = this.model.wall(o.wall); p = w ? { x: w.a.x + (w.b.x - w.a.x) * o.t, y: w.a.y + (w.b.y - w.a.y) * o.t } : null; up = o.width / 2 + 0.2; }
    else if (s.kind === 'note') p = o;
    else if (s.kind === 'shape') p = { x: o.pts.reduce((t, q) => t + q.x, 0) / o.pts.length, y: Math.min(...o.pts.map((q) => q.y)) };
    else p = { x: (o.a.x + o.b.x) / 2, y: (o.a.y + o.b.y) / 2 };
    if (!p) { bar.hidden = true; return; }
    const sc = plan.toScreen(p), w = plan.canvas.clientWidth;
    bar.hidden = false;
    bar.querySelector('[data-act="rotate"]').hidden = s.kind !== 'item';
    bar.querySelector('[data-act="flip"]').hidden = !(s.kind === 'opening' && o.type === 'door');
    bar.querySelector('[data-act="duplicate"]').hidden = s.kind !== 'item' && s.kind !== 'opening';
    bar.style.left = clamp(sc.x, 90, Math.max(90, w - 90)) + 'px';
    bar.style.top = Math.max(64, sc.y - up * plan.scale - 14) + 'px';
  }

  selAction(act) {
    const s = this.selected();
    if (!s) return;
    if (act === 'rotate') this.rotateSelection(90);
    else if (act === 'duplicate') this.duplicateSelection();
    else if (act === 'flip') { s.obj.flip = !s.obj.flip; this.model.commit(); }
    else if (act === 'delete') this.deleteSelection();
  }

  /** Right-click (or long-press) menu on the plan. */
  planMenu(e) {
    const plan = this.plan, r = plan.canvas.getBoundingClientRect();
    if (this.tool !== 'select') return;
    const hit = plan.hitTest(plan.toWorld(e.clientX - r.left, e.clientY - r.top));
    this.select(hit ?? null);
    const s = this.selected();
    const items = [];
    if (s) {
      if (s.kind === 'item') items.push(['Rotate 90°', () => this.selAction('rotate'), '', 'R']);
      if (s.kind === 'opening' && s.obj.type === 'door') items.push(['Flip swing', () => this.selAction('flip')]);
      if (s.kind === 'item' || s.kind === 'opening') items.push(['Duplicate', () => this.selAction('duplicate'), '', 'Ctrl D']);
      if (s.kind === 'section') items.push(['Show section drawing', () => this.openDrawing('sec:' + s.obj.id)]);
      items.push(['Properties', () => document.body.classList.remove('hide-props')], null, ['Delete', () => this.selAction('delete'), 'danger', 'Del']);
    } else {
      items.push(['Draw walls', () => this.setTool('wall'), '', 'W'], ['Fit plan to window', () => { plan.fit(); plan.draw(); }, '', 'F'], null,
        ['Undo', () => this.undo(), '', 'Ctrl Z'], ['Redo', () => this.redo(), '', 'Ctrl Y']);
    }
    contextMenu(e.clientX, e.clientY, items);
  }

  undo() {
    // While a shape is being drawn, undo takes back its last point.
    if (this.tool === 'draw' && this.plan.pending.length) { this.plan.pending.pop(); this.plan.draw(); return; }
    this.undoNow();
  }

  undoNow() { if (this.model.undoStack.length) { this.model.undo(); clearToasts(); toast('Undone', { ms: 1400 }); } }
  redo() { if (this.model.redoStack.length) { this.model.redo(); clearToasts(); toast('Redone', { ms: 1400 }); } }

  /** A click on something in the 3D view selects it, exactly as a click in the plan would. */
  pick3d(sel) {
    if (this.tool === 'floor') {
      // The Floors tool lays its finish in the room clicked, in 3D as on the plan.
      const h = this.view.lastHit, p = h && { x: h.x, y: h.z };
      if (p && this.plan.roomAt(p)) this.layFloor(p);
      else this.flash('Click a room of the storey being edited to lay the floor');
      return;
    }
    if (this.tool !== 'select') { if (!sel) return; this.setTool('select'); }
    if (sel && sel.level !== this.model.level) this.setLevel(sel.level);
    this.select(sel && { kind: sel.kind, id: sel.id });
  }

  /** On a small screen, slide the plan up if the properties sheet would cover what was just picked. */
  keepSelectionVisible() {
    const s = this.selected();
    if (!s) return;
    const o = s.obj, p = o.a ? { x: (o.a.x + o.b.x) / 2, y: (o.a.y + o.b.y) / 2 } : o.x != null ? o : null;
    if (!p) return;
    const sheet = $('#props').getBoundingClientRect(), plan = $('#plan').getBoundingClientRect();
    const y = plan.top + this.plan.toScreen(p).y;
    const limit = sheet.top - 90;
    if (sheet.height && y > limit) { this.plan.oy -= y - limit; this.plan.draw(); }
  }

  /** A storey chosen by hand. With only the 3D view open, the building is opened down to it so the change can be seen. */
  pickLevel(i) {
    // Where the 3D view is on screen, picking a storey opens the building down to it.
    if (!document.body.classList.contains('mode-2d')) {
      const top = i >= this.model.data.levels.length - 1;
      this.setAbove(top);
      clearToasts();
      toast(top ? 'Showing the whole building' : `Showing up to "${this.model.data.levels[i].name}"`, { ms: 3200, action: top ? undefined : ['Show all storeys', () => this.setAbove(true)] });
    }
    this.setLevel(i);
  }

  /** Whether the 3D view shows the storeys above the one being edited. */
  setAbove(on) {
    this.showAbove = on;
    const b = $('#btn-above');
    b.setAttribute('aria-pressed', on);
    b.querySelector('span').textContent = on ? 'All storeys' : 'Up to this storey';
    this.view.dirty = true;
    if (this.tool === 'floor' && !this.selection) this.renderProps(true);
  }

  /** Switch project units: 'm' or 'ft'. Only display and typing change; the model stays in metres. */
  setUnits(u) {
    const st = this.model.data.settings;
    st.units = u === 'm' ? 'm' : 'ft';
    delete st.gridStep;   // a spacing in the other unit would be an odd one here: back to the usual grid
    this.model.commit();
    this.renderProps(true);
    this.plan.draw();
    toast(u === 'ft' ? 'Sizes are now in feet and inches' : 'Sizes are now in metres', { ms: 2200 });
  }

  /** Lay the Floors tool's finish in the room at a point of the plan. */
  layFloor(p) {
    const room = this.plan.roomAt(p), lv = this.model.data.levels[this.model.level];
    if (!room) { this.flash('Click inside a room: a floor needs walls all the way round'); return; }
    this.setRoomFloor(lv, room, p);
    this.model.commit();
  }

  setRoomFloor(lv, room, p) {
    const inRoom = (q) => { let c = false; for (let i = 0, j = room.poly.length - 1; i < room.poly.length; j = i++) { const a = room.poly[i], b = room.poly[j]; if ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
    lv.floors = (lv.floors ?? []).filter((f) => !inRoom(f));
    // The mark sits in the middle of the room, where moving a wall is least likely to leave it outside.
    p = pointInside(room.poly) ?? p;
    if (this.floor.finish) lv.floors.push({ x: +p.x.toFixed(3), y: +p.y.toFixed(3), finish: this.floor.finish, ...(this.floor.color ? { color: this.floor.color } : {}) });
    if (!lv.floors.length) delete lv.floors;
  }

  /** After walls move: put each floor mark back in the middle of its room, so the finish stays with the room. */
  anchorFloors() {
    const lv = this.model.data.levels[this.model.level];
    if (!lv.floors?.length) return;
    const rooms = findRooms(lv.walls);
    for (const f of lv.floors) {
      const r = rooms.find((q) => pointInPoly(f, q.poly)), c = r && pointInside(r.poly);
      if (c) { f.x = +c.x.toFixed(3); f.y = +c.y.toFixed(3); }
    }
  }

  /** Set the active storey's floor-to-floor height: its walls, stairs and ceiling fittings follow. */
  setStoreyHeight(v) {
    const model = this.model, lv = model.data.levels[model.level];
    // Stairs keep their share of the climb: a half flight to a landing stays a half flight.
    const k = v / levelHeight(model.data, model.level);
    lv.height = +v.toFixed(3);
    for (const w of lv.walls) w.height = +(v - SLAB).toFixed(3);
    for (const it of lv.items) {
      const def = CATALOG[it.type];
      if (def?.stair) { it.h = +(it.h * k).toFixed(3); if (it.z) it.z = +(it.z * k).toFixed(3); }
      else if (def?.ceiling) it.z = Math.max(0, +(v - SLAB - it.h).toFixed(2));
    }
  }

  /** Switch the storey being edited. */
  setLevel(i) {
    const n = this.model.data.levels.length;
    this.model.level = Math.max(0, Math.min(n - 1, i));
    this.selection = null;
    this.plan.cancel();
    this.rooms = findRooms(this.model.data.walls);
    this.renderLevels();
    this.renderProps(true);
    this.plan.draw();
    this.view.dirty = true;
  }

  addLevel() {
    const d = this.model.data;
    // A storey that holds only roofs stays on top: the new one goes beneath it.
    const top = d.levels.at(-1);
    const roofOnTop = d.levels.length > 1 && !top.walls.length && top.items.length && top.items.every((it) => CATALOG[it.type]?.roof);
    const at = roofOnTop ? d.levels.length - 1 : d.levels.length;
    const level = emptyLevel(['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor'][at] ?? `Floor ${at}`);
    d.levels.splice(at, 0, level);
    this.model.commit();
    this.setLevel(at);
    // Outside walls of the storey below: those with a room on one side only.
    const below = d.levels[at - 1], rooms = below ? findRooms(below.walls) : [];
    const inRoom = (p) => rooms.some((r) => { let c = false; for (let i = 0, j = r.poly.length - 1; i < r.poly.length; j = i++) { const a = r.poly[i], b = r.poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; });
    const outer = (below?.walls ?? []).filter((w) => {
      const f = wallFrame(w), m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }, k = w.thickness / 2 + 0.15;
      return inRoom({ x: m.x + f.n.x * k, y: m.y + f.n.y * k }) !== inRoom({ x: m.x - f.n.x * k, y: m.y - f.n.y * k });
    });
    toast(`Added "${level.name}" — the walls below show in grey to build over`, { ms: 9000, action: outer.length ? ['Copy outside walls', () => {
      level.walls.push(...outer.map((w) => ({ ...structuredClone(w), id: uid() })));
      this.model.commit();
    }] : undefined });
  }

  async deleteLevel() {
    const d = this.model.data;
    if (d.levels.length < 2) return;
    const l = d.levels[this.model.level];
    if ((l.walls.length || l.items.length) && !(await confirmDialog(`Delete "${l.name}"?`, 'Everything on this storey is removed. You can undo this.', 'Delete storey'))) return;
    d.levels.splice(this.model.level, 1);
    this.model.level = Math.max(0, this.model.level - 1);
    this.model.commit();
    this.setLevel(this.model.level);
  }

  /** The storey tabs over the plan, top storey first as in a building. */
  renderLevels() {
    const host = $('#levels');
    if (!host) return;
    const levels = this.model.data.levels;
    // Rebuilt only when something changed: replacing a tab between press and release loses the tap.
    const sig = JSON.stringify([levels.map((l) => l.name), this.model.level]);
    if (sig === this.levelSig && host.childElementCount) return;
    if (this.pressed) { if (!this.levelsLater) { this.levelsLater = true; this.afterTap(() => { this.levelsLater = false; this.renderLevels(); }); } return; }
    this.levelSig = sig;
    host.replaceChildren();
    for (let i = levels.length - 1; i >= 0; i--) {
      const b = document.createElement('button');
      b.textContent = levels[i].name;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', i === this.model.level);
      b.classList.toggle('active', i === this.model.level);
      b.addEventListener('click', () => this.pickLevel(i));
      host.append(b);
    }
    const add = document.createElement('button');
    add.className = 'add';
    add.textContent = '+ Storey';
    add.title = 'Add a storey on top (under the roof, if there is one)';
    add.addEventListener('click', () => this.addLevel());
    host.prepend(add);
  }

  /** Arrow keys move the selected object one grid step (a centimetre with Alt). */
  nudge(dx, dy, fine) {
    const s = this.selected();
    const step = fine ? 0.01 : 0.05;
    if (s?.kind === 'shape') { for (const q of s.obj.pts) { q.x = +(q.x + dx * step).toFixed(3); q.y = +(q.y + dy * step).toFixed(3); } this.model.commit(); this.renderProps(true); return true; }
    if (s?.kind !== 'item' && s?.kind !== 'note') return false;
    s.obj.x = +(s.obj.x + dx * step).toFixed(3);
    s.obj.y = +(s.obj.y + dy * step).toFixed(3);
    this.model.commit();
    this.renderProps(true);
    return true;
  }

  copySelection() {
    const s = this.selected();
    if (!s || (s.kind !== 'item' && s.kind !== 'opening')) return;
    this.clip = { kind: s.kind, obj: JSON.parse(JSON.stringify(s.obj)), n: 0 };
    toast(`Copied ${s.kind === 'item' ? itemName(s.obj) : s.obj.type}`, { ms: 1400 });
  }

  paste() {
    const c = this.clip;
    if (!c) return;
    const copy = { ...JSON.parse(JSON.stringify(c.obj)), id: uid() };
    c.n++;
    if (c.kind === 'item') {
      copy.x += 0.4 * c.n; copy.y += 0.4 * c.n;
      this.model.data.items.push(copy);
    } else {
      const w = this.model.wall(copy.wall);
      if (!w) return toast('The wall that opening was on is gone', { kind: 'warn' });
      copy.t = clamp(copy.t + (c.n * (copy.width + 0.3)) / wallFrame(w).L, 0, 1);
      this.model.data.openings.push(copy);
    }
    if (this.tool !== 'select') this.setTool('select');
    this.selection = { kind: c.kind, id: copy.id };
    this.model.commit();
    this.renderProps(true);
  }

  /** Dragging a library card onto the plan places the object where it is dropped. */
  startLibraryDrag(card, type, e) {
    const start = { x: e.clientX, y: e.clientY };
    let ghost = null;
    const over = (ev) => { const r = $('#plan').getBoundingClientRect(); return r.width && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom; };
    const move = (ev) => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 8) return;
        ghost = document.createElement('div');
        ghost.className = 'drag-ghost';
        const pic = card.querySelector('.pic img, .pic canvas');
        if (pic?.tagName === 'IMG') ghost.append(Object.assign(new Image(), { src: pic.src }));
        else if (pic) { const c = document.createElement('canvas'); c.width = pic.width; c.height = pic.height; c.getContext('2d').drawImage(pic, 0, 0); ghost.append(c); }
        document.body.append(ghost);
        this.placeRot = 0;
        this.setTool('place', type);
      }
      ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px';
      ghost.style.visibility = over(ev) ? 'hidden' : 'visible'; // over the plan the real outline takes over
      if (over(ev)) this.plan.onMove(ev);
    };
    const end = (ev) => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      if (!ghost) return; // a plain click: the card's own handler picks the object
      ghost.remove();
      this.dragged = true; setTimeout(() => { this.dragged = false; }, 0); // swallow the click that follows
      if (ev.type === 'pointerup' && over(ev)) {
        const m = this.plan.eventPos(ev);
        const it = this.plan.placeItem(this.plan.toWorld(m.x, m.y), ev);
        this.setTool('select');
        this.select({ kind: 'item', id: it.id });
      } else this.setTool('select');
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  }

  /** Open the photo-render window and trace the current 3D view. */
  async photoRender() {
    const dlg = $('#photo');
    const { PhotoRender } = await import('./render.js');
    this.view.snapshot(); // make sure the scene reflects the latest edits
    let job = null;
    const status = (n, total, text) => {
      $('#photo-fill').style.width = Math.round((n / total) * 100) + '%';
      $('#photo-status').textContent = text ?? `Pass ${n} of ${total}`;
    };
    const run = (quality) => {
      job?.stop();
      for (const b of dlg.querySelectorAll('#photo-quality button')) b.classList.toggle('active', b.dataset.q === quality);
      try {
        job = new PhotoRender(this.view, { canvasHost: $('#photo-stage'), onProgress: status });
        job.start(quality).catch((err) => { console.error(err); status(0, 1, 'This device could not make a photo render'); });
      } catch (err) {
        console.error(err);
        status(0, 1, 'This device could not make a photo render');
      }
    };
    $('#photo-quality').onclick = (e) => { const q = e.target.closest('button')?.dataset.q; if (q) run(q); };
    $('#photo-save').onclick = async () => {
      const blob = job && job.samples > 0 ? await job.blob() : null;
      if (!blob) return this.flash('Wait for the first pass to finish');
      download(`${this.fileBase()}-photo.png`, blob);
      this.flash('Saved the photo render');
    };
    $('#photo-close').onclick = () => dlg.close();
    dlg.onclose = () => { job?.stop(); job = null; $('#photo-stage').replaceChildren(); };
    dlg.showModal();
    run('good');
  }

  /** Stand the 3D camera at eye level in front of the building, keeping the side it is looking from. */
  eyeLevelView() {
    const v = this.view, walls = this.model.data.levels.flatMap((l) => l.walls);
    if (!walls.length) return;
    const xs = walls.flatMap((w) => [w.a.x, w.b.x]), ys = walls.flatMap((w) => [w.a.y, w.b.y]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...ys) + Math.max(...ys)) / 2;
    // From standing height, square on to the nearest side (the front when in doubt), far enough back
    // for the roof and both ends of the building to be in the picture.
    const wx = Math.max(...xs) - Math.min(...xs), wy = Math.max(...ys) - Math.min(...ys);
    const top = Math.max(...this.model.data.levels.map((l, i) => (l.walls.length ? levelElevation(this.model.data, i) + Math.max(...l.walls.map((w) => w.height)) : 0))) + 2;
    let dx = v.camera.position.x - v.controls.target.x, dz = v.camera.position.z - v.controls.target.z;
    if (Math.abs(dz) >= Math.abs(dx) * 0.99) { dx = 0; dz = dz < 0 ? -1 : 1; } else { dz = 0; dx = Math.sign(dx); }
    this.standAt(cx, cz, dx, dz, wx, wy, top);
  }

  /** Put the camera at eye level, looking at the building's middle from the direction (dx, dz). */
  standAt(cx, cz, dx, dz, wx, wy, top) {
    const v = this.view, L = Math.hypot(dx, dz) || 1, c = Math.abs(dz / L), s = Math.abs(dx / L);
    const vf = (v.camera.fov * Math.PI) / 360, hf = Math.atan((Math.tan(vf) * 16) / 9);   // the saved picture is 16:9 whatever the pane's shape
    const eaves = 0.7;   // the roof stands out past the walls
    const halfW = (c * wx + s * wy) / 2 + eaves, halfD = (s * wx + c * wy) / 2;
    // Far enough back for the width, and for both the roof and the foot of the wall to be in the picture.
    let gap = Math.max((halfW / Math.tan(hf)) * 1.04, 3);
    const up = () => Math.atan((top - 1.7) / gap), down = () => Math.atan(1.7 / gap);
    while (up() + down() > 2 * vf * 0.86 && gap < 200) gap *= 1.05;
    const dist = halfD + gap;
    this.stand = { cx, cz, wx, wy, top };
    v.userMoved = true;
    v.controls.maxPolarAngle = Math.PI / 2 + 0.3;   // it aims a little above the eye, at the middle of the building
    v.controls.target.set(cx, 1.7 + dist * Math.tan((up() - down()) / 2), cz);
    v.camera.position.set(cx + (dx / L) * dist, 1.7, cz + (dz / L) * dist);
    v.controls.update();
  }

  /** Export → AI render brief: the current 3D view as a picture, with instructions written from the project. */
  briefDialog() {
    this.showDialog('AI render brief', 'Save the picture, then give it to an AI image generator (such as ChatGPT) together with the instructions below. The materials are read from this project.');
    const host = $('#dlg-list'), o = (this.brief ??= { time: 'sunrise', people: 'few', notes: '' });
    const wrap = Object.assign(document.createElement('div'), { className: 'brief' });
    const img = Object.assign(document.createElement('img'), { className: 'brief-view', alt: 'The view that will be saved' });
    const text = Object.assign(document.createElement('textarea'), { className: 'brief-text', rows: 14, spellcheck: false });
    text.setAttribute('aria-label', 'Instructions for the image generator');
    const cam = () => ({ pos: this.view.camera.position.toArray(), target: this.view.controls.target.toArray() });
    // Once the text has been edited by hand it is left alone; a button rewrites it from the project.
    let edited = false;
    const redo = Object.assign(document.createElement('div'), { className: 'brief-edited', hidden: true });
    const write = (force) => {
      if (edited && !force) { redo.hidden = false; return; }
      edited = false; redo.hidden = true; text.value = renderBrief(this.model.data, cam(), { ...o, feet: units.get() === 'ft' });
    };
    text.addEventListener('input', () => { edited = true; });
    const shoot = () => { this.view.setLight(o.time); img.src = this.view.renderImage(1280, 'image/jpeg'); write(); };
    // The picture is lit for the chosen time only while this window is open.
    this.briefClose ??= ($('#dlg').addEventListener('close', () => { this.view.setLight(null); if (this.briefBack) this.setMode(this.briefBack); this.briefBack = null; }), true);
    const row = (label, el) => { const r = Object.assign(document.createElement('label'), { className: 'brief-row' }); r.append(Object.assign(document.createElement('span'), { textContent: label }), el); return r; };
    const pick = (opts, key) => { const s = document.createElement('select'); for (const [k, v] of Object.entries(opts)) s.append(Object.assign(document.createElement('option'), { value: k, textContent: Array.isArray(v) ? v[0] : v, selected: o[key] === k })); s.addEventListener('change', () => { o[key] = s.value; key === 'time' ? shoot() : write(); }); return s; };
    const btn = (label, fn, cls = '') => { const b = Object.assign(document.createElement('button'), { textContent: label, className: cls, type: 'button' }); b.addEventListener('click', fn); return b; };
    const views = Object.assign(document.createElement('div'), { className: 'brief-buttons' });
    views.append(
      btn('Eye level', () => { this.eyeLevelView(); shoot(); }),
      btn('Turn left', () => { this.orbitBy(-Math.PI / 8); shoot(); }),
      btn('Turn right', () => { this.orbitBy(Math.PI / 8); shoot(); }),
      btn('Closer', () => { this.dollyBy(0.85); shoot(); }),
      btn('Further', () => { this.dollyBy(1.18); shoot(); }),
    );
    const notes = Object.assign(document.createElement('input'), { type: 'text', value: o.notes, placeholder: 'for example: autumn, wet paving after rain' });
    notes.addEventListener('input', () => { o.notes = notes.value; write(); });
    const actions = Object.assign(document.createElement('div'), { className: 'brief-buttons' });
    const copy = btn('Copy instructions', async () => {
      try { await navigator.clipboard.writeText(text.value); } catch { text.select(); document.execCommand('copy'); }
      copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy instructions'; }, 1600);
    }, 'primary');
    actions.append(
      btn('Save picture (PNG)', async () => download(`${this.fileBase()}-view.png`, await (await fetch(this.view.renderImage(2560))).blob()), 'primary'),
      copy,
      btn('Save instructions (.txt)', () => download(`${this.fileBase()}-render-brief.txt`, text.value, 'text/plain')),
    );
    redo.append('You have edited the instructions, so they were not rewritten for that change. ', btn('Rewrite from the project', () => write(true)));
    wrap.append(img, views, row('Time of day', pick(TIMES, 'time')), row('People', pick(PEOPLE, 'people')), row('Anything else', notes), text, redo, actions);
    host.append(wrap);
    // The picture is of the 3D view, so that has to be on screen (and sized) first.
    // The picture is of the whole building, with nothing picked out.
    this.select(null);
    if (!this.showAbove) this.setAbove(true);
    const first = () => { if (!this.view.userMoved) this.eyeLevelView(); shoot(); };   // the opening bird's-eye view is too far off to be of use
    if (document.body.classList.contains('mode-2d')) { this.briefBack = '2d'; this.setMode('3d'); setTimeout(first, 250); } else first();
  }

  /** Turn the 3D camera about the point it looks at, or move it nearer or further. */
  orbitBy(angle) {
    const v = this.view, t = v.controls.target, p = v.camera.position, dx = p.x - t.x, dz = p.z - t.z, c = Math.cos(angle), s = Math.sin(angle);
    // From the eye-level view a turn stays at eye level and is fitted again, so no end is cut off.
    if (this.stand && Math.abs(p.y - 1.7) < 0.01) { const d = this.stand; this.standAt(d.cx, d.cz, dx * c - dz * s, dx * s + dz * c, d.wx, d.wy, d.top); return; }
    v.userMoved = true; p.set(t.x + dx * c - dz * s, p.y, t.z + dx * s + dz * c); v.controls.update();
  }

  dollyBy(k) {
    const v = this.view, t = v.controls.target, p = v.camera.position;
    v.userMoved = true; p.set(t.x + (p.x - t.x) * k, p.y, t.z + (p.z - t.z) * k); v.controls.update();
  }

  showShortcuts() {
    const touch = matchMedia('(pointer: coarse)').matches;
    this.showDialog('Help', 'Watch a house being built from an empty project, then the ' + (touch ? 'gestures' : 'keyboard shortcuts') + ' below.');
    const video = Object.assign(document.createElement('video'), { className: 'help-video', controls: true, preload: 'none', playsInline: true, poster: 'lib/demo.poster.webp', src: 'lib/demo.mp4' });
    video.setAttribute('aria-label', 'Demonstration: starting a new project and building a house');
    // A second film for the tools added later: units, finishes, window types, floors, roofs and the site.
    const more = Object.assign(document.createElement('video'), { className: 'help-video', controls: true, preload: 'none', playsInline: true, poster: 'lib/features.poster.webp', src: 'lib/features.mp4' });
    more.setAttribute('aria-label', 'Demonstration: units, wall finishes, window types, floors, roofs and the site tools');
    $('#dlg-list').append(video, Object.assign(document.createElement('div'), { className: 'help-caption', textContent: 'The newer tools: units, wall finishes, window types, floors, roofs over each part of the house, and the site' }), more);
    // A third film: the door and window lists, fixtures, rugs, roof thickness and the status bar switches.
    const latest = Object.assign(document.createElement('video'), { className: 'help-video', controls: true, preload: 'none', playsInline: true, poster: 'lib/latest.poster.webp', src: 'lib/latest.mp4' });
    latest.setAttribute('aria-label', 'Demonstration: door and window types and sizes, bathroom and kitchen fixtures, rugs, roof thickness and gutters');
    $('#dlg-list').append(Object.assign(document.createElement('div'), { className: 'help-caption', textContent: 'The latest tools: door and window types with sizes, tubs, vanities and sinks, rugs, roof thickness and gutters, wall dimensions and the grid' }), latest);
    $('#dlg').addEventListener('close', () => { video.pause(); more.pause(); latest.pause(); }, { once: true });
    if (touch) {
      const tips = Object.assign(document.createElement('div'), { className: 'keys' });
      for (const [a, b] of [['Pan the plan', 'drag with two fingers'], ['Zoom', 'pinch'], ['Select', 'tap'], ['Move', 'drag the selection'], ['Draw a wall', 'Wall tool, then tap each corner'],
        ['Add furniture', 'tap it in the library, then tap the plan'], ['Orbit the 3D view', 'drag with one finger'], ['Pan the 3D view', 'drag with two fingers']])
        tips.append(Object.assign(document.createElement('span'), { textContent: a }), Object.assign(document.createElement('span'), { textContent: b }));
      $('#dlg-list').append(tips);
    }
    const grid = Object.assign(document.createElement('div'), { className: 'keys' });
    const rows = [['Select and move', 'V'], ['Draw walls', 'W'], ['Door', 'D'], ['Window', 'N'], ['Measure', 'M'], ['Draw lines and shapes', 'P'], ['Text note', 'T'], ['Section line', 'S'],
      ['Rotate selected object', 'R'], ['Rotate by 15°', 'Shift R'], ['Duplicate', 'Ctrl D'], ['Copy / paste', 'Ctrl C / V'], ['Nudge selected object', '← ↑ → ↓'], ['Delete', 'Del'], ['Undo', 'Ctrl Z'], ['Redo', 'Ctrl Y'],
      ['Fit plan to window', 'F'], ['Pan', 'Space drag'], ['Lock walls to 45°', 'Shift'], ['Place without snapping', 'Alt'], ['Finish / cancel', 'Esc']];
    for (const [label, keys] of rows) {
      const k = document.createElement('span');
      for (const part of keys.split(' ')) k.append(Object.assign(document.createElement('kbd'), { textContent: part }));
      grid.append(Object.assign(document.createElement('span'), { textContent: label }), k);
    }
    $('#dlg-list').append(grid);
  }

  finishTool() {
    if (this.tool === 'wall' && this.plan.wallStart) this.plan.endChain();
    else this.setTool('select');
    this.toolStateChanged();
  }

  togglePanel(cls) {
    document.body.classList.toggle(cls);
    // The drawing area changed size: keep the plan centred in it.
    requestAnimationFrame(() => { this.plan.fit(); this.plan.draw(); });
  }

  flash(msg, ms = 3200, opts = {}) { toast(msg, { ms, ...opts }); }

  setStatusCoords(p) {
    $('#coords').textContent = !p ? '' : units.get() === 'ft' ? `x ${feetInches(p.x)}   y ${feetInches(p.y)}` : `x ${(p.x + 0).toFixed(2).replace(/^-0\.00$/, '0.00')} m   y ${(p.y + 0).toFixed(2).replace(/^-0\.00$/, '0.00')} m`;
  }

  selected() {
    const s = this.selection;
    if (!s) return null;
    const obj = this.model.find(s.kind, s.id);
    return obj ? { kind: s.kind, obj } : null;
  }

  deleteSelection() {
    const s = this.selected();
    if (!s) return;
    const d = this.model.data;
    if (s.kind === 'wall') {
      d.walls = d.walls.filter((w) => w !== s.obj);
      d.openings = d.openings.filter((o) => o.wall !== s.obj.id);
    } else {
      const list = { opening: 'openings', item: 'items', dim: 'dims', note: 'notes', section: 'sections', shape: 'shapes' }[s.kind];
      d[list] = d[list].filter((o) => o !== s.obj);
    }
    this.selection = null;
    if (innerWidth <= 900) document.body.classList.add('hide-props'); // the sheet goes away with the selection
    this.model.commit();
    this.renderProps(true);
    const what = s.kind === 'item' ? itemName(s.obj) : s.kind === 'opening' ? s.obj.type : { dim: 'dimension', note: 'text note', shape: SHAPES[s.obj.kind]?.toLowerCase() }[s.kind] ?? s.kind;
    toast(`Deleted ${what}`, { action: ['Undo', () => this.model.undo()] });
  }

  duplicateSelection() {
    const s = this.selected();
    if (s?.kind === 'shape') {
      const copy = { ...s.obj, id: uid(), pts: s.obj.pts.map((q) => ({ x: q.x + 2 * gridStep(), y: q.y + 2 * gridStep() })) };
      this.model.data.shapes.push(copy);
      this.model.commit();
      this.select({ kind: 'shape', id: copy.id });
      return;
    }
    if (!s || (s.kind !== 'item' && s.kind !== 'opening')) return;
    const copy = { ...s.obj, id: uid() };
    if (s.kind === 'item') {
      copy.x += 0.4; copy.y += 0.4;
      this.model.data.items.push(copy);
    } else {
      const w = this.model.wall(copy.wall);
      const { L } = wallFrame(w);
      copy.t = clamp(copy.t + (copy.width + 0.3) / L, 0, 1);
      this.model.data.openings.push(copy);
    }
    this.selection = { kind: s.kind, id: copy.id };
    this.model.commit();
    this.renderProps(true);
  }

  rotateSelection(deg) {
    if (this.tool === 'place' || this.tool === 'stairs') { this.placeRot = (this.placeRot + deg + 360) % 360; this.plan.draw(); return; }
    const s = this.selected();
    if (s?.kind !== 'item') return;
    s.obj.rot = (s.obj.rot + deg + 360) % 360;
    // A roof turned a quarter keeps covering the same walls: its width and depth change places.
    if (CATALOG[s.obj.type]?.roof && deg % 180) { [s.obj.w, s.obj.d] = [s.obj.d, s.obj.w]; syncRoof(s.obj); }
    this.model.commit();
  }

  // ---- library ----------------------------------------------------------

  buildLibrary() {
    this.libCat = 'All';
    const cats = $('#lib-cats');
    for (const cat of ['All', 'IKEA', ...CATEGORIES]) {
      const b = document.createElement('button');
      b.textContent = cat;
      b.addEventListener('click', () => { this.libCat = cat; this.renderLibrary(); $('#library').scrollTop = 0; });
      cats.appendChild(b);
    }
    $('#lib-import').addEventListener('click', () => $('#lib-file').click());
    $('#lib-file').addEventListener('change', (e) => { this.importModels([...e.target.files]); e.target.value = ''; });
    // Dropping .glb files anywhere on the library imports them too.
    const side = $('#lib-file').closest('aside') ?? document.body;
    side.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
    side.addEventListener('drop', (e) => { const f = [...(e.dataTransfer?.files ?? [])].filter((x) => /\.glb$/i.test(x.name)); if (f.length) { e.preventDefault(); this.importModels(f); } });
    initUserModels(() => { this.renderLibrary(); this.plan.draw(); this.view.dirty = true; });
    $('#lib-search').addEventListener('input', () => { if ($('#lib-search').value.trim()) this.libCat = 'All'; this.renderLibrary(); });
    this.libReady = true; this.libUnits = units.get();
    $('#btn-units').textContent = units.get() === 'ft' ? 'ft-in' : 'm';
    this.renderLibrary();
  }

  /** Add .glb files to the library, one after another, and open the Imported category. */
  async importModels(files) {
    if (!files.length) return;
    let done = 0;
    for (const f of files) {
      toast(`Importing ${f.name}…`, { ms: 60000 });
      try { await importModel(f); done++; } catch (err) { console.error(err); clearToasts(); toast(`${f.name}: ${err.message || 'could not be read'}`, { ms: 6000 }); await new Promise((r) => setTimeout(r, 1500)); }
    }
    clearToasts();
    if (!done) return;
    this.libCat = 'Imported';
    $('#lib-search').value = '';
    this.renderLibrary();
    $('#library').scrollTop = 0;
    toast(done === 1 ? 'Model added to Imported — click it to place' : `${done} models added to Imported`, { ms: 3600 });
  }

  userModelMenu(type, x, y) {
    const def = CATALOG[type];
    contextMenu(x, y, [
      ['Rename…', async () => {
        const name = prompt('Name for this model', def.name)?.trim();
        if (name) { await renameUserModel(def.user, name.slice(0, 60)); this.renderLibrary(); }
      }],
      null,
      ['Delete from library', async () => {
        if (!(await confirmDialog(`Delete "${def.name}" from your library?`, 'It is removed from this device and your account. Copies already placed in projects turn into plain boxes.'))) return;
        if (this.placeType === type) this.setTool('select');
        await deleteUserModel(def.user);
        forgetModel(def.model);
        this.renderLibrary(); this.plan.draw(); this.view.dirty = true;
      }, 'danger'],
    ]);
  }

  /** Library cards, filtered by the search box and the chosen category. */
  renderLibrary() {
    const rank = (name, q) => { const n = name.toLowerCase(); return n.startsWith(q) ? 0 : new RegExp('\\b' + q.replace(/[^a-z0-9 ]/g, '')).test(n) ? 1 : n.includes(q) ? 2 : 3; };
    const lib = $('#library');
    const q = $('#lib-search').value.trim().toLowerCase();
    document.querySelectorAll('#lib-cats button').forEach((b) => b.classList.toggle('active', b.textContent === this.libCat));
    lib.textContent = '';
    let shown = 0, count = 0;
    const brand = !q && this.libCat === 'IKEA';
    if ((brand || q) && this.ikeaCount) {
      const all = document.createElement('button');
      all.className = 'lib-more ikea-all';
      all.textContent = `Browse the full IKEA catalogue · ${this.ikeaCount.toLocaleString()} models`;
      all.addEventListener('click', () => showIkea((type) => {
        // Objects are placed on the plan, so bring it back if only the 3D view is showing.
        if (document.body.classList.contains('mode-3d')) this.setMode(innerWidth <= 1250 ? '2d' : 'split');
        this.placeRot = 0; this.setTool('place', type); this.renderLibrary();
        if (innerWidth <= 900) document.body.classList.add('hide-side');
      }, $('#lib-search').value.trim()));
      lib.append(all);
    }
    for (const cat of CATEGORIES) {
      if (!q && !brand && this.libCat !== 'All' && cat !== this.libCat) continue;
      // Textured models first, then the plain built-in shapes.
      const entries = Object.entries(CATALOG)
        .filter(([, def]) => !def.hidden && def.cat === cat && (!brand || def.brand === 'IKEA') && (!q || q.split(/\s+/).every((word) => (def.name + ' ' + def.cat + ' ' + (def.also ?? '')).toLowerCase().includes(word))))
        // Names that match the search come before those found only through their category.
        .sort(([, a], [, b]) => (q ? rank(a.name, q) - rank(b.name, q) : 0) || (b.brand ? 1 : 0) - (a.brand ? 1 : 0) || (cat === 'Structure' ? -1 : 1) * ((a.model ? 0 : 1) - (b.model ? 0 : 1)));
      if (!entries.length) continue;
      // The overview shows a few of each kind; the chip (or "Show all") opens the whole category.
      const total = entries.length;
      count += total;
      const brief = !q && !brand && this.libCat === 'All' && total > 6;
      if (brief) entries.length = 6;
      const h = document.createElement('h3');
      h.textContent = cat;
      const grid = document.createElement('div');
      grid.className = 'lib';
      for (const [type, def] of entries) {
        const b = document.createElement('button');
        b.dataset.type = type;
        b.title = `${def.name} — ${fmtDims(def.w, def.d)}, ${fmtLen(def.h)} high`;
        b.classList.toggle('active', this.tool === 'place' && this.placeType === type);
        const pic = document.createElement('div');
        pic.className = 'pic';
        if (def.basic || (!def.model && cat !== 'Structure' && cat !== 'Kitchen' && cat !== 'Bathroom')) pic.append(Object.assign(document.createElement('span'), { className: 'badge', textContent: 'Basic' }));
        if (def.model) {
          const img = document.createElement('img');
          img.loading = 'lazy';
          img.draggable = false; // the card is dragged by our own code, not as an image
          img.alt = '';
          if (def.user) { const t = modelImage(def.model, 'thumb', () => { img.src = t.src; }); if (t.src) img.src = t.src; }
          else img.src = new URL(`lib/${def.model}.thumb.webp`, document.baseURI).href;
          pic.appendChild(img);
        } else {
          const c = document.createElement('canvas');
          c.width = c.height = 120;
          const ctx = c.getContext('2d');
          const k = 104 / Math.max(def.w, def.d);
          ctx.translate(60, 60);
          ctx.scale(k, k);
          drawPartsTopDown(ctx, def.parts(def.w, def.d, def.h), 1.5 / k);
          pic.appendChild(c);
        }
        const cap = document.createElement('div');
        cap.className = 'cap';
        cap.textContent = def.name;
        const dims = document.createElement('small');
        dims.textContent = fmtDims(def.w, def.d);
        cap.appendChild(dims);
        b.append(pic, cap);
        b.addEventListener('pointerdown', (e) => { if (e.button === 0) this.startLibraryDrag(b, type, e); });
        if (def.user) b.addEventListener('contextmenu', (e) => { e.preventDefault(); this.userModelMenu(type, e.clientX, e.clientY); });
        b.addEventListener('click', () => {
          if (this.dragged) return;
          this.placeRot = 0;
          this.setTool('place', type);
          if (innerWidth <= 900) document.body.classList.add('hide-side'); // the floating library would cover the plan
        });
        grid.appendChild(b);
        shown++;
      }
      lib.append(h, grid);
      if (brief) {
        const more = document.createElement('button');
        more.className = 'lib-more';
        more.textContent = `Show all ${total} in ${cat}`;
        more.addEventListener('click', () => { this.libCat = cat; this.renderLibrary(); lib.scrollTop = 0; });
        lib.append(more);
      }
    }
    if (!shown) { const e = document.createElement('div'); e.className = 'lib-empty'; e.textContent = !q && this.libCat === 'Imported' ? 'Nothing imported yet. Use Import to add your own .glb models.' : 'Nothing matches that search.'; lib.appendChild(e); }
    $('#lib-count').textContent = count.toLocaleString() + ' items';
  }

  // ---- properties panel -------------------------------------------------

  /** Re-render the panel. While the user is typing in it, only forced renders replace it. */
  renderProps(force = false) {
    const el = $('#props');
    if (!force && el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    // The tap just now landed on a field of the panel: leave the panel alone so the field keeps the cursor.
    if (Date.now() - (this.fieldTap ?? 0) < 700 && el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    // A press is under way (a field's change fires as the next control is pressed): rebuilding the
    // panel now would take that control away before the tap lands, so wait for the tap.
    if (this.pressed) {
      if (!this.propsLater) { this.propsLater = true; this.afterTap(() => { this.propsLater = false; this.renderProps(!(el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')); }); }
      return;
    }
    el.textContent = '';
    const model = this.model;
    const add = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      el.appendChild(n);
      return n;
    };
    const num = (label, value, set, { step = 0.05, min = 0, max = 1000, digits = 2 } = {}) => {
      const row = add('div', 'field');
      const l = document.createElement('label');
      // Lengths are labelled "(m)"; in a feet-and-inches project they are typed as 12' 6".
      const feet = units.get() === 'ft' && label.endsWith('(m)');
      l.textContent = feet ? label.replace('(m)', `(${unitLabel()})`) : label;
      const input = document.createElement('input');
      if (feet) { input.type = 'text'; input.inputMode = 'text'; input.value = feetInches(+value); input.title = 'For example 12\' 6", 6 3/4", 3/4" or 12.5 (feet)'; }
      else { input.type = 'number'; input.step = step; input.min = min; input.max = max; input.value = +(+value).toFixed(digits); }
      // In a small field (a thickness, say) a bare number too big to be feet is taken as inches: 6 is 6".
      const read = () => {
        if (!feet) return parseFloat(input.value);
        const v = parseLen(input.value);
        return /^\s*\d+(\.\d+)?\s*$/.test(input.value) && v > max + 1e-9 && v / 12 <= max && v / 12 >= min ? v / 12 : v;
      };
      input.addEventListener('input', () => {
        const v = read();
        if (!Number.isFinite(v)) return;
        set(clamp(v, min, max));
        model.touch();
      });
      // Leaving a field by tapping another control fires this between press and release:
      // rebuilding the panel at once would swallow that tap, so it waits for the tap to land.
      input.addEventListener('change', () => {
        // A value outside what the field takes is pulled back, and says so.
        const v = read();
        if (!Number.isFinite(v) && input.value.trim()) toast(`“${input.value.trim().slice(0, 20)}” is not a length. ${feet ? 'Try 12\' 6", 6 3/4" or 12.5' : 'Type a number'}`, { ms: 2600 });
        if (Number.isFinite(v) && (v < min - 1e-9 || v > max + 1e-9)) toast(`${label.replace(/ \(m\)$/, '')} is kept between ${label.endsWith('(m)') ? fmtLen(feet ? Math.ceil(min / 0.0254 - 1e-6) * 0.0254 : min) : min} and ${label.endsWith('(m)') ? fmtLen(feet ? Math.floor(max / 0.0254 + 1e-6) * 0.0254 : max) : max}`, { ms: 2600 });
        model.commit(); this.afterTap(() => this.renderProps(true));
      });
      row.append(l, input);
    };
    const choice = (label, value, options, set) => {
      const row = add('div', 'field sel');
      const sel = document.createElement('select');
      for (const [v, text] of options) sel.append(Object.assign(document.createElement('option'), { value: v, textContent: text, selected: v === value }));
      sel.addEventListener('change', () => { set(sel.value); model.commit(); this.plan.draw(); this.renderProps(true); });
      row.append(Object.assign(document.createElement('label'), { textContent: label }), sel);
    };
    // Line colour, weight, dashes and fill of a drawn shape (or of the next one the Draw tool makes).
    const shapeStyle = (o, fillable) => {
      colour('Line colour', o.color, '#30343a', (v) => (o.color = v));
      choice('Line weight', String(o.lw ?? 1.5), [['0.75', 'Fine'], ['1.5', 'Medium'], ['3', 'Heavy'], ['5', 'Extra heavy']], (v) => (o.lw = +v));
      choice('Line type', o.dash ? 'dash' : '', [['', 'Solid'], ['dash', 'Dashed']], (v) => { if (v) o.dash = true; else if (o === this.shape) o.dash = false; else delete o.dash; });
      if (fillable) {
        choice('Fill', o.fill ? 'fill' : '', [['', 'None'], ['fill', 'Coloured']], (v) => { if (v) o.fill = o.fill || '#d9e6ee'; else if (o === this.shape) o.fill = ''; else delete o.fill; });
        if (o.fill) colour('Fill colour', o.fill, '#d9e6ee', (v) => (o.fill = v));
      }
    };
    const colour = (label, value, fallback, set) => {
      const row = add('div', 'field');
      const l = document.createElement('label');
      l.textContent = label;
      const input = document.createElement('input');
      input.type = 'color';
      input.value = value ?? fallback;
      input.addEventListener('input', () => { set(input.value); model.touch(); });
      input.addEventListener('change', () => model.commit());
      row.append(l, input);
    };
    const buttons = (...defs) => {
      const row = add('div', 'row');
      for (const [label, fn, cls] of defs) {
        const b = document.createElement('button');
        b.textContent = label;
        if (cls) b.className = cls;
        b.addEventListener('click', fn);
        row.appendChild(b);
      }
    };

    // Shape, slope, overhang and covering of a roof: used by the Roof tool and for a selected roof.
    const ICON = { hip: 'M2 17 7 8h10l5 9z', gable: 'M3 17l9-10 9 10z', shed: 'M3 17 21 8v9z', flat: 'M3 13h18v4H3z', mansard: 'M2 17l3-7 4-2h6l4 2 3 7z', gambrel: 'M3 17l3-6 6-4 6 4 3 6z', saltbox: 'M3 17l5-10 13 10z', pyramid: 'M3 17l9-11 9 11zM12 6v11', butterfly: 'M3 7l9 7 9-7v10H3z' };
    // A single slope is shallow; the other shapes start at the usual pitch.
    const usualPitch = (r, k) => { const low = k === 'shed' || k === 'butterfly'; if (low && (r.pitch ?? PITCH) === PITCH) r.pitch = 12; else if (!low && r.pitch === 12) r.pitch = PITCH; };
    const roofFields = (r, kind, pick, changed) => {
      const grid = add('div', 'roof-kinds');
      for (const [k, type] of Object.entries(ROOFS)) {
        const b = document.createElement('button');
        b.className = k === kind ? 'active' : '';
        b.setAttribute('aria-pressed', k === kind);
        b.innerHTML = `<svg viewBox="0 0 24 24" width="30" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
        b.append(Object.assign(document.createElement('span'), { textContent: CATALOG[type].name.replace(' roof', '') }));
        b.addEventListener('click', () => { usualPitch(r, k); pick(k); });
        grid.appendChild(b);
      }
      if (kind !== 'flat') num(kind === 'mansard' || kind === 'gambrel' ? 'Upper pitch (°)' : 'Pitch (°)', r.pitch ?? PITCH, (v) => { r.pitch = v; changed(); }, { min: 5, max: 70, step: 1, digits: 0 });
      num('Overhang (m)', r.eave ?? EAVE, (v) => { r.eave = v; changed(); }, { min: 0, max: 1.5, step: 0.05 });
      num('Thickness (m)', r.thick ?? (kind === 'flat' ? 0 : ROOF_THICK), (v) => { r.thick = v; changed(); }, { min: 0, max: 0.8, step: 0.05 });
      const row = add('div', 'field sel');
      const sel = document.createElement('select');
      for (const [k, c] of Object.entries(COVERINGS)) sel.append(Object.assign(document.createElement('option'), { value: k, textContent: c[0], selected: k === (r.cover ?? 'tile') }));
      sel.addEventListener('change', () => { r.cover = sel.value; delete r.color; changed(); model.commit(); this.renderProps(true); });
      row.append(Object.assign(document.createElement('label'), { textContent: 'Covering' }), sel);
      colour('Colour', r.color, COVERINGS[r.cover ?? 'tile'][1], (v) => (r.color = v));
      colour('Soffit colour', r.soffit, '#e9e6df', (v) => (r.soffit = v));
      // Each end of the ridge can be a hip (sloping) or a gable (a wall up to the ridge), named by where it is on the plan.
      const re = r.id ? roofEnds(kind, r.w, r.d, r.ends) : null;
      if (re) re.ends.forEach((e, i) => {
        const g = ((r.rot || 0) * Math.PI) / 180, s = i ? 1 : -1;
        const [dx, dy] = re.along === 'y' ? [-s * Math.sin(g), s * Math.cos(g)] : [s * Math.cos(g), s * Math.sin(g)];
        const where = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'Right' : 'Left') : dy > 0 ? 'Bottom' : 'Top';
        choice(`${where} end`, e, [['hip', 'Hip (sloping end)'], ['gable', 'Gable (wall to the ridge)']], (v) => {
          const ends = [...re.ends]; ends[i] = v; r.ends = ends; changed();
        });
      });
      if (kind !== 'flat' && kind !== 'butterfly') choice('Gutters', r.gutter ? 'yes' : '', [['', 'None'], ['yes', 'Along the eaves, with downpipes']], (v) => { if (v) r.gutter = true; else delete r.gutter; changed(); });
      choice('Where roofs overlap', r.merge === false ? 'no' : '', [['', 'Merge: trim to each other'], ['no', 'Leave this roof whole']], (v) => { if (v) r.merge = false; else delete r.merge; changed(); });
    };

    // Shape, handrails and steps of a stair: used by the Stairs tool and for a selected stair.
    const STAIR_ICON = { straight: 'M5 20h3v-4h3v-4h3V8h3V4', l: 'M5 20V9h14M5 16h3M5 12.5h3M9 9v3M13 9v3M17 9v3', u: 'M7 20V6h10v14M7 16h3M7 12h3M14 16h3M14 12h3M12 6v14', spiral: 'M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 12V4M12 12l6.9-4M12 12l6.9 4M12 12v8' };
    const stairFields = (r, kind, pick, placed) => {
      const grid = add('div', 'roof-kinds stair-kinds');
      for (const [k, type] of Object.entries(STAIRS)) {
        const b = document.createElement('button');
        b.className = k === kind ? 'active' : '';
        b.setAttribute('aria-pressed', k === kind);
        b.innerHTML = `<svg viewBox="0 0 24 24" width="30" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${STAIR_ICON[k]}"/></svg>`;
        b.append(Object.assign(document.createElement('span'), { textContent: CATALOG[type].name.replace(' stairs', '') }));
        b.addEventListener('click', () => pick(k));
        grid.appendChild(b);
      }
      if (kind === 'l') num('Flight width (m)', r.fw ?? 1, (v) => (r.fw = v), { min: 0.6, max: 2, step: 0.05 });
      choice('Handrails', r.rail ?? 'none', kind === 'spiral' ? [['none', 'None'], ['both', 'Outer rail']] : [['none', 'None'], ['one', 'One side'], ['both', 'Both sides']], (v) => { if (v === 'none') delete r.rail; else r.rail = v; });
      if ((r.rail ?? 'none') !== 'none') {
        const mats = Object.entries(RAIL_MATS).map(([k, m]) => [k, m[0]]);
        choice('Handrail material', r.railMat ?? 'steel', mats.filter(([k]) => k !== 'glass'), (v) => (r.railMat = v));
        choice('Baluster material', r.balMat ?? 'steel', mats, (v) => (r.balMat = v));
      }
      choice('Opening above', r.guard === false ? 'none' : 'guard', [['guard', 'Balustrade'], ['none', 'No balustrade']], (v) => { if (v === 'none') r.guard = false; else delete r.guard; });
      if (kind !== 'spiral') choice('Treads', r.open ? 'open' : 'closed', [['closed', 'Closed (solid)'], ['open', 'Open treads']], (v) => { if (v === 'open') r.open = true; else delete r.open; });
      if (kind !== 'straight') choice(kind === 'spiral' ? 'Climbs' : 'Turns', r.flip ? 'l' : 'r', kind === 'spiral' ? [['r', 'Clockwise'], ['l', 'Anticlockwise']] : [['r', 'To the right'], ['l', 'To the left']], (v) => { if (v === 'l') r.flip = true; else delete r.flip; });
      if (placed) {
        const q = stairSteps(r);
        num('Steps', q.n, (v) => (r.steps = Math.round(v)), { min: 2, max: 40, step: 1, digits: 0 });
        add('div', 'note', `${q.n} steps of ${fmtSmall(q.rise)} each. A comfortable step is ${units.get() === 'ft' ? '6–7½ in' : '15–19 cm'}.`);
        colour('Tread colour', r.color, '#c79a6b', (v) => (r.color = v));
      }
    };

    // Usual U.S. wall build-ups, as overall thickness.
    const THICK = [[0.114, 'Interior partition, 2×4'], [0.14, 'Exterior frame, 2×4'], [0.165, 'Exterior frame, 2×6'], [0.254, 'Exterior with brick veneer'], [0.203, 'Masonry block, 8 in'], [0.305, 'Solid masonry, 12 in']];
    const thickness = (value, set) => {
      const at = THICK.findIndex(([t]) => Math.abs(t - value) < 0.002);
      choice('Wall type', String(at), [...(at < 0 ? [['-1', 'Custom thickness']] : []), ...THICK.map(([t, name], i) => [String(i), `${name} · ${fmtSmall(t)}`])], (i) => set(THICK[+i][0]));
      num('Thickness (m)', value, set, { min: 0.05, max: 1, step: 0.005, digits: 3 });
    };
    // Outside finish of a wall: used by the Wall tool and for a selected wall.
    const finishFields = (r, all) => {
      choice('Outside finish', r.finish ?? '', [['', 'Plain (painted)'], ...Object.entries(FINISHES).map(([k, f]) => [k, f[0]])], (v) => { if (v) r.finish = v; else delete r.finish; delete r.outColor; });
      colour('Outside colour', r.outColor, r.finish ? FINISHES[r.finish][1] : r.color ?? '#f1eee8', (v) => (r.outColor = v));
      if (all) buttons(['Use on all outside walls', () => this.finishOutside(r.finish, r.outColor)]);
    };
    // A list of the sizes a door or window is sold in (inches in the catalogue), plus whatever size it has now.
    const sizes = (label, list, w, h, set) => {
      const IN = 0.0254, key = (a, b) => `${Math.round(a / IN)}x${Math.round(b / IN)}`, now = key(w, h);
      const rows = list.map(([a, b]) => [`${a}x${b}`, fmtDims(a * IN, b * IN)]);
      if (!rows.some(([k]) => k === now)) rows.unshift([now, `${fmtDims(w, h)} (as set)`]);
      choice(label, now, rows, (v) => { const [a, b] = v.split('x').map(Number); set(a * IN, b * IN); });
    };
    const doorKinds = (style, pick) => {
      const grid = add('div', 'roof-kinds stair-kinds door-kinds');
      for (const [k, t] of Object.entries(DOORS)) {
        const b = document.createElement('button');
        b.className = k === style ? 'active' : '';
        b.setAttribute('aria-pressed', k === style);
        b.title = `${t.name}, usually ${fmtLen(t.width)} wide by ${fmtLen(t.height)} high`;
        b.innerHTML = `<svg viewBox="0 0 24 24" width="30" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${DOOR_ICON[k]}"/></svg>`;
        b.append(Object.assign(document.createElement('span'), { textContent: t.name.replace(/ door$| closet door$/, '') }));
        b.addEventListener('click', () => pick(k));
        grid.appendChild(b);
      }
    };
    const windowKinds = (style, pick) => {

      const grid = add('div', 'roof-kinds stair-kinds');
      for (const [k, w] of Object.entries(WINDOWS)) {
        const b = document.createElement('button');
        b.className = k === style ? 'active' : '';
        b.setAttribute('aria-pressed', k === style);
        b.title = `${w.name} window, usually about ${fmtLen(w.width)} wide by ${fmtLen(w.height)} high`;
        b.innerHTML = `<svg viewBox="0 0 24 24" width="30" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${WICON[k]}"/></svg>`;
        b.append(Object.assign(document.createElement('span'), { textContent: w.name }));
        b.addEventListener('click', () => pick(k));
        grid.appendChild(b);
      }
    };
    const WINDOW_NOTE = { twin: 'Two double-hung windows joined side by side: the usual wide window in a bedroom or living room.', transom: 'A short fixed light set above a door or another window.', egress: 'A casement big enough to climb out of, as bedrooms and finished basements need for escape.', garden: 'Over the kitchen sink: a fixed middle light with an opening sash each side.', double: 'Two sashes that both slide up and down. The most common window in U.S. houses.', single: 'Looks like a double-hung, but only the lower sash moves.',
      casement: 'Hinged at the side and cranked outwards. Wide ones are split into several sashes.', awning: 'Hinged at the top and opens outwards; often set high, or above another window.',
      hopper: 'Hinged at the bottom and tips inwards; usual in basements and bathrooms.', slider: 'Sashes slide sideways. Wider than it is tall.',
      picture: 'A large fixed pane that does not open.', bay: 'Stands out from the wall: a centre window with an angled one each side, on a seat.' };

    const s = this.selected();
    if (!s && this.tool === 'wall') {
      const st = model.data.settings;
      add('div', 'title', 'Wall');
      add('div', 'note', 'Click corner to corner on the plan. These settings are used for the walls you draw next.');
      thickness(st.wallThickness, (v) => (st.wallThickness = v));
      finishFields(this.wall, false);
      add('div', 'note', 'The finish shows on the side of a wall that faces outdoors, once its rooms are closed. Select a wall afterwards to change its thickness or finish.');
      return;
    }
    if (!s && this.tool === 'door') {
      const t = DOORS[this.door.style], d = this.door;
      add('div', 'title', 'Door');
      doorKinds(d.style, (k) => { this.door = { style: k }; this.renderProps(true); this.plan.draw(); });
      add('div', 'note', t.note);
      sizes('Common sizes', t.sizes, d.width ?? t.width, d.height ?? t.height, (w, h) => { d.width = w; d.height = h; });
      num('Width (m)', d.width ?? t.width, (v) => (d.width = v), { min: 0.3, max: 6 });
      num('Height (m)', d.height ?? t.height, (v) => (d.height = v), { min: 0.3, max: 4 });
      add('div', 'note', 'Click a wall to place it; the side you click from is the side it opens to. Select a door afterwards to change its type, size, colour or how far it stands open.');
      return;
    }
    if (!s && this.tool === 'window') {
      add('div', 'title', 'Window');
      windowKinds(this.win.style, (k) => { this.win = { style: k, grille: this.win.grille }; this.renderProps(true); this.plan.draw(); });
      {
        const u = WINDOWS[this.win.style], d = this.win;
        sizes('Common sizes', WINDOW_SIZES[d.style], d.width ?? u.width, d.height ?? u.height, (w, h) => { d.width = w; d.height = h; });
        num('Width (m)', d.width ?? u.width, (v) => (d.width = v), { min: 0.3, max: 6 });
        num('Height (m)', d.height ?? u.height, (v) => (d.height = v), { min: 0.2, max: 4 });
        num('Sill height (m)', d.sill ?? u.sill, (v) => (d.sill = v), { min: 0, max: 4 });
      }
      add('div', 'note', WINDOW_NOTE[this.win.style]);
      const w = WINDOWS[this.win.style], stats = add('div', 'stats');
      stats.append(Object.assign(document.createElement('span'), { textContent: 'Usual size' }), Object.assign(document.createElement('span'), { textContent: `${fmtLen(w.width)} × ${fmtLen(w.height)}` }));
      choice('Glazing bars', this.win.grille ? '1' : '', [['', 'None'], ['1', 'Colonial grid']], (v) => { this.win.grille = !!v; });
      add('div', 'note', 'Click a wall to place it. Select a window afterwards to change its type, size or sill height.');
      return;
    }
    if (!s && this.tool === 'floor') {
      const d = model.data, lv = d.levels[model.level];
      add('div', 'title', 'Floors');
      add('h3', '', 'Storeys');
      const list = add('div', 'storey-list');
      for (let i = d.levels.length - 1; i >= 0; i--) {
        const b = document.createElement('button');
        b.className = i === model.level ? 'active' : '';
        b.setAttribute('aria-pressed', i === model.level);
        b.append(Object.assign(document.createElement('span'), { textContent: d.levels[i].name }), Object.assign(document.createElement('small'), { textContent: `floor at ${fmtLen(levelElevation(d, i))}` }));
        b.addEventListener('click', () => this.pickLevel(i));
        list.appendChild(b);
      }
      buttons(['+ Add a storey', () => this.addLevel()], [this.showAbove ? '3D: all storeys' : '3D: up to this storey', () => this.setAbove(!this.showAbove)]);
      {
        const row = add('div', 'field');
        const name = Object.assign(document.createElement('input'), { type: 'text', value: lv.name, maxLength: 40 });
        name.addEventListener('change', () => { lv.name = name.value.trim() || lv.name; model.commit(); this.afterTap(() => this.renderProps(true)); });
        row.append(Object.assign(document.createElement('label'), { textContent: 'Name' }), name);
      }
      if (lv.walls.length) num('Floor to floor (m)', levelHeight(d, model.level), (v) => this.setStoreyHeight(v), { min: 2.1, max: 6.3, step: 0.05 });
      if (d.levels.length > 1) buttons(['Delete this storey', () => this.deleteLevel(), 'danger']);
      add('h3', '', 'Floor finish');
      add('div', 'note', this.rooms.length ? 'Pick a finish, then click a room on the plan to lay it.' : 'This storey has no closed rooms yet. Draw walls all the way round a room first.');
      const grid = add('div', 'roof-kinds site-kinds');
      const pickFinish = (k) => { this.floor = k ? { finish: k } : { finish: '' }; this.renderProps(true); };
      for (const [k, f] of [['', ['Default boards', '#d9b98c']], ...Object.entries(FLOORS)]) {
        const b = document.createElement('button');
        b.className = k === this.floor.finish ? 'active' : '';
        b.setAttribute('aria-pressed', k === this.floor.finish);
        const sw = document.createElement('i');
        sw.style.background = f[1];
        b.append(sw, Object.assign(document.createElement('span'), { textContent: f[0] }));
        b.addEventListener('click', () => pickFinish(k));
        grid.appendChild(b);
      }
      if (this.floor.finish) colour('Colour', this.floor.color, FLOORS[this.floor.finish][1], (v) => (this.floor.color = v));
      if (this.rooms.length) buttons(['Use in every room of this storey', () => {
        for (const r of this.rooms) this.setRoomFloor(lv, r, pointInside(r.poly));
        model.commit();
        toast(`Floor laid in ${this.rooms.length} room${this.rooms.length === 1 ? '' : 's'}`, { action: ['Undo', () => model.undo()] });
      }]);
      return;
    }
    if (!s && this.tool === 'site') {
      add('div', 'title', 'Land and landscape');
      const HOW = { area: 'Drag out a rectangle on the plan (or click its two opposite corners).', line: 'Drag a line on the plan (or click its two ends): it is filled from end to end.', point: 'Click to plant. Keep clicking for more.' };
      for (const [title, kind] of [['Ground', 'area'], ['Hedges and fences', 'line'], ['Trees and plants', 'point']]) {
        add('h3', '', title);
        const grid = add('div', 'roof-kinds site-kinds');
        for (const [type, name, k] of SITE) {
          const def = CATALOG[type];
          if (k !== kind || !def) continue;
          const b = document.createElement('button');
          b.className = type === this.site.type ? 'active' : '';
          b.setAttribute('aria-pressed', type === this.site.type);
          if (def.model) {
            const img = Object.assign(document.createElement('img'), { alt: '', loading: 'lazy', width: 44, height: 44 });
            img.src = new URL(`lib/${def.model}.thumb.webp`, document.baseURI).href;
            b.append(img);
          } else {
            const sw = document.createElement('i');
            sw.style.background = def.parts(1, 1, 0.1)[0].c;
            b.append(sw);
          }
          b.append(Object.assign(document.createElement('span'), { textContent: name }));
          b.addEventListener('click', () => { this.site.type = type; this.setTool('site'); });
          grid.appendChild(b);
        }
      }
      add('div', 'note', HOW[SITE.find((x) => x[0] === this.site.type)?.[2] ?? 'area'] + ' Afterwards, click a lawn or paving on its edge to select it, then drag a corner to resize it.');
      return;
    }
    if (!s && this.tool === 'draw') {
      add('div', 'title', 'Draw');
      choice('Shape', this.shape.kind, Object.entries(SHAPES), (v) => { this.plan.endShape(); this.plan.pending = []; this.shape.kind = v; });
      shapeStyle(this.shape, this.shape.kind !== 'line');
      add('div', 'note', { line: 'Click the two ends of the line.', poly: 'Click each corner. Click the first point again to close the outline, or press Enter (or Done) to leave it open.', rect: 'Click two opposite corners.', circle: 'Click the centre, then a point on the circle.' }[this.shape.kind] + ' Points snap to the grid and to walls; hold Alt to place them freely.');
      add('div', 'note', 'These are drawn on the plan of this storey and in the PDF and DXF. They do not show in 3D.');
      return;
    }
    if (!s && this.tool === 'stairs') {
      add('div', 'title', 'Stairs');
      add('div', 'note', 'Pick a shape and click on the plan. The stair is made tall enough to reach the storey above, and that floor is opened over it.');
      stairFields(this.stair, this.stair.kind, (k) => { this.stair.kind = k; if (k === 'spiral' && this.stair.rail === 'one') this.stair.rail = 'both'; this.setTool('stairs'); }, false);
      add('div', 'note', 'R turns the stair before placing. Select it afterwards to set its size, the number of steps and the colour.');
      return;
    }
    if (!s && this.tool === 'roof') {
      add('div', 'title', 'Roof');
      add('div', 'note', this.model.data.levels.some((l) => l.items.some((o) => CATALOG[o.type]?.roof))
        ? 'Drag out a rectangle over any part of the plan to give that part its own roof. Click an existing roof to change it to the shape picked here.'
        : 'Click on the house for one roof fitted to all of it, or drag out a rectangle to roof just one part. Each part can have its own shape.');
      roofFields(this.roof, this.roof.kind, (k) => { this.roof.kind = k; this.setTool('roof'); }, () => this.plan.draw());
      add('div', 'note', 'Drawn on a storey with walls, the roof sits on top of those walls, so a single-storey wing gets a lower roof. Let roofs overlap where wings meet: with the same pitch they join cleanly. Select a roof to drag its corners or change it.');
      return;
    }
    if (!s) {
      const st = model.data.settings;
      add('div', 'title', 'Project');
      const row = add('div', 'field wide');
      const l = document.createElement('label');
      l.textContent = 'Name (used in exports)';
      const name = document.createElement('input');
      name.type = 'text';
      name.value = st.name;
      name.addEventListener('change', () => { st.name = name.value.trim() || 'Untitled house'; model.commit(); });
      row.append(l, name);
      choice('Units', units.get(), [['ft', 'Feet and inches'], ['m', 'Metres']], (v) => { st.units = v === 'm' ? 'm' : 'ft'; });
      add('div', 'note', 'The button at the bottom right of the window switches units too.');
      add('h3', '', 'Grid and dimensions');
      choice('Grid', st.gridShow === false ? 'off' : '', [['', 'Shown'], ['off', 'Hidden']], (v) => { if (v) st.gridShow = false; else delete st.gridShow; this.gridButtons(); });
      choice('Grid spacing', String(st.gridStep ?? 0), units.get() === 'ft'
        ? [['0', '6 in (usual)'], ['0.0254', '1 in'], ['0.0762', '3 in'], ['0.3048', '1 ft'], ['0.6096', '2 ft'], ['1.2192', '4 ft']]
        : [['0', '10 cm (usual)'], ['0.01', '1 cm'], ['0.05', '5 cm'], ['0.25', '25 cm'], ['0.5', '50 cm'], ['1', '1 m']], (v) => { if (+v) st.gridStep = +v; else delete st.gridStep; });
      choice('Snap to grid', st.gridSnap === false ? 'off' : '', [['', 'On'], ['off', 'Off']], (v) => { if (v) st.gridSnap = false; else delete st.gridSnap; this.gridButtons(); });
      choice('Wall dimensions', st.wallDims ?? 'all', [['all', 'On every wall'], ['out', 'Outside walls only'], ['off', 'Hidden']], (v) => { if (v === 'all') delete st.wallDims; else st.wallDims = v; this.gridButtons(); });
      add('div', 'note', 'Outside walls get a dimension line, inside walls a tag. They are in the PDF and DXF too. Alt places a point off the grid.');
      {
        const lv = model.data.levels[model.level];
        add('h3', '', 'This storey');
        const r = add('div', 'field');
        const l = document.createElement('label'); l.textContent = 'Name';
        const inp = document.createElement('input'); inp.type = 'text'; inp.setAttribute('type', 'text'); inp.value = lv.name; inp.maxLength = 40;
        inp.addEventListener('change', () => { lv.name = inp.value.trim() || lv.name; model.commit(); });
        r.append(l, inp);
        // Floor-to-floor height: the storey's walls, its stairs and its ceiling fittings follow it.
        if (lv.walls.length || !lv.items.some((it) => CATALOG[it.type]?.roof)) {
          const setHeight = (v) => this.setStoreyHeight(v);
          const ff = levelHeight(model.data, model.level);
          num('Floor to floor (m)', ff, setHeight, { min: 2.1, max: 6.3, step: 0.05 });
          add('div', 'note', `Walls ${fmtLen(ff - SLAB)} high, plus a ${fmtLen(SLAB)} floor. Storeys above move with it, and stairs on this storey reach the next floor.`);
        }
        if (model.data.levels.length > 1) buttons(['Delete this storey', () => this.deleteLevel(), 'danger']);
      }
      add('h3', '', 'New walls');
      num('Height (m)', st.wallHeight, (v) => (st.wallHeight = v), { min: 1.8, max: 6, step: 0.1 });
      thickness(st.wallThickness, (v) => (st.wallThickness = v));
      buttons(['Apply to all walls', () => {
        for (const w of model.data.walls) { w.height = st.wallHeight; w.thickness = st.wallThickness; }
        for (const it of model.data.items) if (CATALOG[it.type]?.stair && !it.z) it.h = st.wallHeight + SLAB;
        delete model.data.levels[model.level].height; // this storey follows its walls again
        model.commit();
      }]);
      add('h3', '', 'Summary');
      const stats = add('div', 'stats');
      const d = model.data;
      const area = this.rooms.reduce((a, r) => a + r.area, 0);
      const pairs = [
        ['Rooms', this.rooms.length], ['Floor area', fmtArea(area)], ['Walls', d.walls.length],
        ['Doors', d.openings.filter((o) => o.type === 'door').length],
        ['Windows', d.openings.filter((o) => o.type === 'window').length], ['Objects', d.items.length],
      ];
      for (const [k, v] of pairs) { stats.append(Object.assign(document.createElement('span'), { textContent: k }), Object.assign(document.createElement('span'), { textContent: v })); }
      const note = add('div', 'note');
      note.innerHTML = 'Draw walls with <kbd>W</kbd>, then add doors <kbd>D</kbd>, windows <kbd>N</kbd> and objects from the library. Closed wall loops become rooms with floors. The 3D view updates as you draw.';
      return;
    }

    const o = s.obj;
    if (s.kind === 'wall') {
      add('div', 'title', 'Wall');
      num('Length (m)', wallFrame(o).L, (v) => {
        // Move end B (and anything joined to it) along the wall's direction.
        const f = wallFrame(o);
        const nb = { x: o.a.x + f.u.x * v, y: o.a.y + f.u.y * v };
        const old = { ...o.b };
        for (const w of model.data.walls) for (const e of [w.a, w.b]) if (same(e, old)) { e.x = nb.x; e.y = nb.y; }
      }, { min: 0.1, max: 200 });
      thickness(o.thickness, (v) => (o.thickness = v));
      num('Height (m)', o.height, (v) => (o.height = v), { min: 0.3, max: 6, step: 0.1 });
      colour('Inside colour', o.color, '#f1eee8', (v) => (o.color = v));
      finishFields(o, true);
      buttons(['Delete', () => this.deleteSelection(), 'danger']);
      add('div', 'note', 'Drag the wall to move it, or drag an end handle to reshape. Joined corners move together.');
    } else if (s.kind === 'opening') {
      const wall = model.wall(o.wall);
      const door = o.type === 'door';
      add('div', 'title', door ? DOORS[o.style]?.name ?? 'Door' : 'Window');
      if (door) {
        doorKinds(o.style ?? 'interior', (k) => {
          // A door still at its old type's usual size takes the new type's; a size someone set is kept if it suits.
          const was = DOORS[o.style ?? 'interior'], t = DOORS[k], own = Math.abs(o.width - was.width) > 0.005 && o.width >= t.width * 0.6 && o.width <= t.width * 1.7;
          o.style = k;
          if (!own) { o.width = Math.min(t.width, Math.max(0.3, Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y) - 0.1)); o.height = Math.min(t.height, wall.height); }
          if (t.look === 'glass') o.glazed = true; else delete o.glazed;
          if (t.color) delete o.color;
          model.commit(); this.renderProps(true);
        });
        if (o.style) add('div', 'note', DOORS[o.style].note);
        sizes('Common sizes', DOORS[o.style ?? 'interior'].sizes, o.width, o.height, (w, h) => { o.width = w; o.height = Math.min(h, wall.height); });
      }
      if (!door) {
        windowKinds(o.style, (k) => {
          const side = wallSides(wall, this.rooms);
          if (k === 'bay' && !side.plus && !side.minus) { this.flash('A bay window stands out of the house: it needs an outside wall'); return; }
          o.style = k; model.commit(); this.renderProps(true);
        });
        if (o.style) {
          add('div', 'note', WINDOW_NOTE[o.style]);
          const u = WINDOWS[o.style];
          buttons([`Usual size (${fmtLen(u.width)} × ${fmtLen(u.height)})`, () => { o.width = u.width; o.height = u.height; o.sill = u.sill; model.commit(); this.renderProps(true); }]);
          choice('Glazing bars', o.grille ? '1' : '', [['', 'None'], ['1', 'Colonial grid']], (v) => { if (v) o.grille = true; else delete o.grille; });
          sizes('Common sizes', WINDOW_SIZES[o.style], o.width, o.height, (w, h) => { o.width = w; o.height = Math.min(h, wall.height - o.sill); });
        }
      }
      num('Width (m)', o.width, (v) => (o.width = v), { min: 0.3, max: 6 });
      // Kept under the top of the wall, which is where the 3D view would cut it off anyway.
      num('Height (m)', o.height, (v) => (o.height = v), { min: 0.3, max: Math.max(0.3, wall.height - (door ? 0 : o.sill)) });
      if (!door) num('Sill height (m)', o.sill, (v) => (o.sill = v), { min: 0, max: Math.max(0, wall.height - o.height) });
      num('Position (m)', openingSpan(o, wall).c, (v) => (o.t = clamp(v / wallFrame(wall).L, 0, 1)), { min: 0, max: 200 });
      colour(door ? 'Door colour' : 'Frame colour', o.color, door ? DOORS[o.style]?.color ?? '#c79a6b' : '#fafafa', (v) => (o.color = v));
      if (door) {
        num('Open angle (°)', o.open ?? 0, (v) => (o.open = v), { min: 0, max: 120, step: 5, digits: 0 });
        buttons(
          ['Flip hinge', () => { o.flip = !o.flip; model.commit(); }],
          ['Flip swing', () => { o.swing = !o.swing; model.commit(); }],
        );
        if (['panel', 'entry', 'plank', 'louvre'].includes(DOORS[o.style]?.look ?? 'panel')) buttons([o.glazed ? 'Make solid' : 'Make glazed', () => { o.glazed = !o.glazed; model.commit(); this.renderProps(true); }]);
      }
      buttons(['Duplicate', () => this.duplicateSelection()], ['Delete', () => this.deleteSelection(), 'danger']);
    } else if (s.kind === 'shape') {
      add('div', 'title', SHAPES[o.kind]);
      const stats = add('div', 'stats'), stat = (k, v) => stats.append(Object.assign(document.createElement('span'), { textContent: k }), Object.assign(document.createElement('span'), { textContent: v }));
      const [a, b] = o.pts, seg = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);
      if (o.kind === 'circle') { const r = seg(a, b); stat('Radius', fmtLen(r)); stat('Area', fmtArea(Math.PI * r * r)); num('Radius (m)', r, (v) => { const k = v / (seg(o.pts[0], o.pts[1]) || 1); o.pts[1] = { x: a.x + (o.pts[1].x - a.x) * k, y: a.y + (o.pts[1].y - a.y) * k }; }, { min: 0.02, max: 200 }); }
      else if (o.kind === 'rect') {
        stat('Size', fmtDims(Math.abs(b.x - a.x), Math.abs(b.y - a.y))); stat('Area', fmtArea(Math.abs((b.x - a.x) * (b.y - a.y))));
        num('Width (m)', Math.abs(b.x - a.x), (v) => { o.pts[1].x = o.pts[0].x + (o.pts[1].x < o.pts[0].x ? -v : v); }, { min: 0.02, max: 500 });
        num('Depth (m)', Math.abs(b.y - a.y), (v) => { o.pts[1].y = o.pts[0].y + (o.pts[1].y < o.pts[0].y ? -v : v); }, { min: 0.02, max: 500 });
      } else {
        let L = 0, A = 0;
        o.pts.forEach((q, i) => { const n = o.pts[(i + 1) % o.pts.length]; if (i < o.pts.length - 1 || o.closed) L += seg(q, n); A += q.x * n.y - n.x * q.y; });
        stat(o.closed ? 'Outline' : 'Length', fmtLen(L));
        if (o.closed) stat('Area', fmtArea(Math.abs(A) / 2));
        if (o.kind === 'line') num('Length (m)', L, (v) => { const k = v / (seg(o.pts[0], o.pts[1]) || 1); o.pts[1] = { x: a.x + (o.pts[1].x - a.x) * k, y: a.y + (o.pts[1].y - a.y) * k }; }, { min: 0.02, max: 500 });
        else choice('Outline', o.closed ? 'closed' : 'open', [['open', 'Open'], ['closed', 'Closed']], (v) => { if (v === 'closed') o.closed = true; else { delete o.closed; delete o.fill; } });
      }
      shapeStyle(o, o.kind === 'rect' || o.kind === 'circle' || o.closed);
      buttons(['Duplicate', () => this.duplicateSelection()], ['Delete', () => this.deleteSelection(), 'danger']);
      add('div', 'note', 'Drag it to move it, or drag a handle to reshape it.');
    } else if (s.kind === 'dim') {
      add('div', 'title', 'Dimension');
      const stats = add('div', 'stats');
      stats.append(Object.assign(document.createElement('span'), { textContent: 'Measured length' }), Object.assign(document.createElement('span'), { textContent: fmtLen(wallFrame(o).L) }));
      num('Offset (m)', o.offset, (v) => (o.offset = v), { min: -20, max: 20 });
      buttons(['Flip side', () => { o.offset = -o.offset; model.commit(); this.renderProps(true); }], ['Delete', () => this.deleteSelection(), 'danger']);
      add('div', 'note', 'Drag the dimension line to move it nearer or further from the measured points.');
    } else if (s.kind === 'note') {
      add('div', 'title', 'Text');
      const row = add('div', 'field wide');
      const input = document.createElement('input');
      input.type = 'text';
      input.id = 'prop-focus';
      input.value = o.text;
      input.maxLength = 200;
      input.addEventListener('input', () => { o.text = input.value; model.touch(); });
      input.addEventListener('change', () => model.commit());
      row.append(input);
      num('Text height (m)', o.size, (v) => (o.size = v), { min: 0.08, max: 2, step: 0.02 });
      buttons(['Delete', () => this.deleteSelection(), 'danger']);
    } else if (s.kind === 'section') {
      add('div', 'title', 'Section ' + o.name);
      const row = add('div', 'field');
      const l = document.createElement('label');
      l.textContent = 'Name';
      const input = document.createElement('input');
      input.type = 'text';
      input.value = o.name;
      input.maxLength = 8;
      input.addEventListener('change', () => { o.name = input.value.trim() || o.name; model.commit(); this.renderProps(true); });
      row.append(l, input);
      buttons(
        ['Show drawing', () => this.openDrawing('sec:' + o.id)],
        ['Flip direction', () => { [o.a, o.b] = [o.b, o.a]; model.commit(); }],
      );
      buttons(['Delete', () => this.deleteSelection(), 'danger']);
      add('div', 'note', 'The arrows show which way the section looks. Drag the line or its ends to move the cut.');
    } else {
      const def = CATALOG[o.type], site = SITE.find((x) => x[0] === o.type);
      // A hedge or fence is a run of pieces: its type and height are set for the whole run at once.
      const row = site?.[2] === 'line' ? this.siteRow(o) : [o];
      add('div', 'title', site?.[1] ?? itemName(o));
      num('X (m)', o.x, (v) => (o.x = v), { min: -500, max: 500 });
      num('Y (m)', o.y, (v) => (o.y = v), { min: -500, max: 500 });
      num('Rotation (°)', o.rot, (v) => (o.rot = v), { min: 0, max: 360, step: 15, digits: 0 });
      const most = def.roof ? 40 : def.flat ? 200 : 12; // a lawn or a drive can be far bigger than furniture
      num('Width (m)', o.w, (v) => { o.w = v; syncRoof(o); }, { min: 0.2, max: most });
      num(o.type === 'stair' ? 'Run length (m)' : 'Depth (m)', o.d, (v) => { o.d = v; syncRoof(o); }, { min: 0.2, max: most });
      if (def.roof) roofFields(o, def.roof, (k) => { this.reshapeRoof(o, k); model.commit(); this.renderProps(true); }, () => syncRoof(o));
      else if (!def.hole) num(def.stair ? 'Rise (m)' : def.flat ? 'Thickness (m)' : 'Height (m)', o.h, (v) => { for (const q of row) q.h = v; }, { min: 0.01, max: 6 });
      if (def.stair) stairFields(o, def.stair, (k) => { const nd = CATALOG[STAIRS[k]]; o.type = STAIRS[k]; o.w = nd.w; o.d = nd.d; if (k === 'spiral' && o.rail === 'one') o.rail = 'both'; model.commit(); this.renderProps(true); }, true);
      if (def.tint) colour('Colour', o.color, /^#[0-9a-f]{6}$/i.test(def.parts(1, 1, 1, {})[0]?.c) ? def.parts(1, 1, 1, {})[0].c : '#c9c4b8', (v) => (o.color = v));
      if (!def.hole) num('Above floor (m)', o.z || 0, (v) => { if (v > 0) o.z = v; else delete o.z; }, { min: 0, max: 20 });
      buttons(
        ['Rotate 90°', () => this.rotateSelection(90)],
        ...(def.roof ? [] : [['Reset size', () => { o.w = def.w; o.d = def.d; o.h = def.h; model.commit(); this.renderProps(true); }]]),
      );
      buttons(['Duplicate', () => this.duplicateSelection()], ['Delete', () => this.deleteSelection(), 'danger']);
      if (row.length > 1) {
        add('h3', '', `Whole run · ${row.length} pieces`);
        choice('Kind', o.type, SITE.filter((x) => x[2] === 'line' && CATALOG[x[0]]).map((x) => [x[0], x[1]]), (v) => this.siteRowType(row, v));
        buttons(['Delete the run', () => { model.data.items = model.data.items.filter((q) => !row.includes(q)); this.selection = null; model.commit(); }, 'danger']);
        add('div', 'note', 'Height also applies to the whole run. Width, position and Delete change this piece only.');
      } else if (def.flat) add('div', 'note', 'Drag a corner on the plan to resize it.');
    }
  }

  /** The pieces of hedge or fence laid end to end with this one: same kind, same direction, touching. */
  siteRow(it) {
    const row = [it], turn = (a, b) => Math.abs((((a.rot - b.rot) % 180) + 270) % 180 - 90) < 1;
    for (let i = 0; i < row.length; i++) {
      const p = row[i], a = (p.rot * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a);
      for (const q of this.model.data.items) {
        if (q.type !== it.type || row.includes(q) || !turn(p, q)) continue;
        const along = (q.x - p.x) * ux + (q.y - p.y) * uy, off = (q.y - p.y) * ux - (q.x - p.x) * uy;
        if (Math.abs(off) < 0.05 && Math.abs(Math.abs(along) - (p.w + q.w) / 2) < 0.05) row.push(q);
      }
    }
    return row;
  }

  /** Lay a run of hedge or fence again as another kind, between the same two ends. */
  siteRowType(row, type) {
    const p = row[0], a = (p.rot * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a), items = this.model.data.items;
    const at = (q) => (q.x - p.x) * ux + (q.y - p.y) * uy;
    const t0 = Math.min(...row.map((q) => at(q) - q.w / 2)), t1 = Math.max(...row.map((q) => at(q) + q.w / 2));
    const made = this.plan.siteItems({ x: p.x + ux * t0, y: p.y + uy * t0 }, { x: p.x + ux * t1, y: p.y + uy * t1 }, type);
    if (!made.length) return;
    items.splice(items.indexOf(p), 0, ...made);
    this.model.data.items = items.filter((q) => !row.includes(q));
    this.selection = { kind: 'item', id: made[0].id };
  }

  focusProp() {
    // Deferred: the click that placed the note would otherwise take focus straight back.
    setTimeout(() => {
      const el = $('#prop-focus');
      if (el) { el.focus(); el.select(); }
    }, 260);   // after the panel has been rebuilt, which waits for the tap to finish
  }

  // ---- elevation / section drawings -------------------------------------

  drawingDefs() {
    const defs = [];
    for (const [key, e] of Object.entries(ELEVATIONS)) defs.push({ key, title: e.name });
    for (const s of this.model.data.sections) defs.push({ key: 'sec:' + s.id, title: `Section ${s.name}-${s.name}` });
    return defs;
  }

  /** Primitives for one generated drawing, projected from the current 3D scene. */
  drawingPrims(key) {
    const root = this.view.ensureBuilt();
    if (key.startsWith('sec:')) {
      const s = this.model.find('section', key.slice(4));
      return s ? projectScene(root, { origin: s.a, to: s.b, v: sectionView(s).v, cut: true }) : null;
    }
    const c = this.view.bounds().getCenter(new THREE.Vector3());
    return ELEVATIONS[key] ? projectScene(root, { origin: { x: c.x, y: c.z }, v: ELEVATIONS[key].v }) : null;
  }

  refreshDrawingList() {
    const sel = $('#drawing-select');
    const defs = [{ key: '3d', title: '3D view' }, ...this.drawingDefs()];
    const sig = JSON.stringify(defs);
    if (sig !== this.drawingSig) {
      this.drawingSig = sig;
      sel.textContent = '';
      for (const d of defs) sel.add(new Option(d.title, d.key));
    }
    if (!defs.some((d) => d.key === this.drawingKey)) this.drawingKey = '3d';
    sel.value = this.drawingKey;
  }

  openDrawing(key) {
    this.drawingKey = key;
    this.refreshDrawingList();
    if (document.body.classList.contains('mode-2d')) this.setMode('split');
    this.updateDrawing(true);
  }

  updateDrawing(refit) {
    const is3d = this.drawingKey === '3d';
    $('#drawing').hidden = is3d;
    $('#pane-3d').classList.toggle('show-drawing', !is3d);
    $('#nav-hint').textContent = is3d ? 'Drag to orbit · right-drag to pan · scroll to zoom' : 'Drag to pan · scroll to zoom';
    if (is3d) return;
    const prims = this.drawingPrims(this.drawingKey);
    if (!prims) { this.openDrawing('3d'); return; }
    const title = this.drawingDefs().find((d) => d.key === this.drawingKey)?.title ?? '';
    this.drawing.set(prims, title, refit);
  }

  updateButtons() {
    $('#btn-undo').disabled = !this.model.undoStack.length;
    $('#btn-redo').disabled = !this.model.redoStack.length;
  }

  // ---- chrome -----------------------------------------------------------

  setMode(mode) {
    document.body.className = document.body.className.replace(/\bmode-\S+/g, '').trim() + ' mode-' + mode;
    document.querySelectorAll('#view-modes button').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    // The panes change size, so re-fit the plan once layout has settled.
    requestAnimationFrame(() => { this.plan?.fit(); this.plan?.draw(); });
  }

  fileBase() {
    return (this.model.data.settings.name || 'house').trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').toLowerCase() || 'house';
  }

  /** What the Roof tool will place: its settings without the shape. */
  stairOptions() { const { kind, ...rest } = this.stair; return structuredClone(rest); }

  roofOptions() { const { kind, ...rest } = this.roof; return structuredClone(rest); }

  /** Run something once the tap in progress (if any) has been delivered. */
  afterTap(fn) {
    if (!this.pressed) { fn(); return; }
    const wait = setInterval(() => { if (!this.pressed) { clearInterval(wait); fn(); } }, 40);
  }

  /** Type, usual size and glazing bars of the Window tool's next window. */
  windowOptions() {
    const { name, ...size } = WINDOWS[this.win.style], own = this.win;
    return { ...size, ...(own.width ? { width: own.width } : {}), ...(own.height ? { height: own.height } : {}), ...(own.sill != null ? { sill: own.sill } : {}), style: own.style, ...(own.grille ? { grille: true } : {}) };
  }

  /** What the Door tool places next: the chosen type, at its usual size unless another was set. */
  doorOptions() {
    const t = DOORS[this.door.style], own = this.door;
    return { width: own.width ?? t.width, height: own.height ?? t.height, style: own.style, ...(t.look === 'glass' ? { glazed: true } : {}), ...(['slide', 'bypass', 'pocket', 'barn', 'bifold'].includes(t.op) ? { open: 30 } : {}) };
  }

  wallOptions() { return structuredClone(this.wall); }

  /** Give every outside wall of the house (a room on one side only) this finish and colour. */
  finishOutside(finish, outColor) {
    let n = 0;
    for (const lv of this.model.data.levels) {
      const rooms = findRooms(lv.walls);
      for (const w of lv.walls) {
        const s = wallSides(w, rooms);
        if (s.plus === s.minus) continue;
        if (finish) w.finish = finish; else delete w.finish;
        if (outColor) w.outColor = outColor; else delete w.outColor;
        n++;
      }
    }
    this.model.commit();
    toast(n ? `Finish applied to ${n} outside wall${n === 1 ? '' : 's'}` : 'No outside walls found: close the rooms first');
  }

  /** Plan drawing of every storey that has something on it. */
  storeyPlans() {
    const data = this.model.data;
    return data.levels.map((l, i, all) => {
      const rooms = findRooms(l.walls);
      return { name: l.name, rooms, keep: l.walls.length || l.items.length, prims: planPrimitives({ ...l, settings: data.settings, sections: data.sections }, rooms, { dims: true, below: all[i - 1] }) };
    }).filter((s) => s.keep);
  }

  /**
   * A roof dropped on a storey that has walls belongs above them: put it on the storey over
   * this one (adding a "Roof" storey if there is none) and size it to the walls it covers.
   */
  /** The roof whose outline on plan holds this point, on this storey or any above (the topmost, then the smallest). */
  roofAt(p) {
    const d = this.model.data;
    for (let l = d.levels.length - 1; l >= 0; l--) {
      const hit = d.levels[l].items.filter((o) => {
        if (!CATALOG[o.type]?.roof) return false;
        const a = (-o.rot * Math.PI) / 180, dx = p.x - o.x, dy = p.y - o.y;
        return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= o.w / 2 && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= o.d / 2;
      }).sort((m, n) => m.w * m.d - n.w * n.d)[0];
      if (hit) return { roof: hit, level: l };
    }
    return null;
  }

  /** Give a roof another shape, keeping its place, size and covering. */
  reshapeRoof(o, k) {
    const ridged = /gable|gambrel|shed|saltbox|butterfly/, was = CATALOG[o.type].roof, low = /shed|butterfly/;
    // A ridge runs along the long side; single slopes and butterflies are shallow.
    if (ridged.test(k) && !ridged.test(was) && o.w > o.d) Object.assign(o, { w: o.d, d: o.w, rot: (o.rot + 90) % 360 });
    // Only when going between a shallow kind and a pitched one, and only from the usual pitch: a pitch that was typed in is kept.
    if (low.test(k) && !low.test(was) && (o.pitch ?? PITCH) === PITCH) o.pitch = 12; else if (!low.test(k) && low.test(was) && o.pitch === 12) o.pitch = PITCH;
    o.type = ROOFS[k];
    delete o.ends;
    syncRoof(o);
  }

  /** A roof of the Roof tool's shape over the rectangle between two plan points (null if too small). */
  roofFor(a, b) {
    const w = Math.abs(b.x - a.x), d = Math.abs(b.y - a.y);
    if (w < 1 || d < 1) return null;
    const it = makeItem(ROOFS[this.roof.kind], +((a.x + b.x) / 2).toFixed(3), +((a.y + b.y) / 2).toFixed(3), 0, { ...this.roofOptions(), w: +w.toFixed(2), d: +d.toFixed(2) });
    // The ridge runs along the long side.
    if (/gable|gambrel|shed|saltbox|butterfly/.test(this.roof.kind) && it.w > it.d) Object.assign(it, { w: it.d, d: it.w, rot: 90 });
    syncRoof(it);
    return it;
  }

  /** Put a roof over a dragged-out part of the plan: on the storey above when this one has walls, otherwise here. */
  /** The highest storey that has a room under a plan rectangle (its middle or the middle of any quarter), or -1. */
  wallsUnder(x0, y0, x1, y1) {
    const d = this.model.data, at = (u, v) => ({ x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * v });
    const pts = [at(0.5, 0.5), at(0.25, 0.25), at(0.75, 0.25), at(0.75, 0.75), at(0.25, 0.75)];
    for (let l = d.levels.length - 1; l >= 0; l--) {
      if (!d.levels[l].walls.length) continue;
      const rooms = findRooms(d.levels[l].walls);
      if (pts.some((q) => rooms.some((r) => pointInPoly(q, r.poly)))) return l;
    }
    return -1;
  }

  roofOver(a, b) {
    const it = this.roofFor(a, b), d = this.model.data, i = this.model.level;
    if (!it) { this.flash(`Drag out a larger area for the roof (at least ${fmtLen(1)} each way)`); return; }
    // The roof goes on top of the highest walls standing under it, whichever storey is being looked at.
    const hw = (it.rot % 180 ? it.d : it.w) / 2, hd = (it.rot % 180 ? it.w : it.d) / 2;
    const top = this.wallsUnder(it.x - hw, it.y - hd, it.x + hw, it.y + hd);
    const target = top < 0 ? i : top + 1;
    if (!d.levels[target]) d.levels.push(emptyLevel('Roof'));
    d.levels[target].items.push(it);
    this.model.commit();
    this.plan.draw();
    clearToasts();
    toast(target === i ? `${CATALOG[it.type].name} added — drag out another, or pick Select to adjust it`
      : `${CATALOG[it.type].name} added on top of these walls, on "${d.levels[target].name}" — drag out another for a different part`,
      { ms: 5200, action: ['Adjust it', () => { this.setLevel(target); this.setTool('select'); this.select({ kind: 'item', id: it.id }); }] });
  }

  placeRoof(it, e) {
    const d = this.model.data, i = this.model.level;
    // Clicking a roof that is already there changes its shape; Alt adds another on top of it instead.
    const at = e?.altKey ? null : this.roofAt(it);
    if (at) {
      const k = this.roof.kind, same = CATALOG[at.roof.type].roof === k;
      if (!same) { this.reshapeRoof(at.roof, k); this.model.commit(); }
      if (at.level !== i) this.setLevel(at.level);
      this.setTool('select');
      this.select({ kind: 'item', id: at.roof.id });
      toast(same ? `This roof is already a ${CATALOG[at.roof.type].name.toLowerCase()} — change its shape in the panel` : `Roof changed to a ${CATALOG[at.roof.type].name.toLowerCase()}`, same ? { ms: 3600 } : { action: ['Undo', () => this.model.undo()] });
      return true;
    }
    // The roof belongs on the highest walls at the place clicked, whichever storey is being looked at.
    const box = (l) => { const xs = l.walls.flatMap((w) => [w.a.x, w.b.x]), ys = l.walls.flatMap((w) => [w.a.y, w.b.y]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
    // Under the point clicked; a click just outside the walls counts for the lowest storey reaching there.
    let ui = this.wallsUnder(it.x, it.y, it.x, it.y);
    for (let l = 0; l < d.levels.length && ui < 0; l++) if (d.levels[l].walls.length) { const [bx0, by0, bx1, by1] = box(d.levels[l]); if (it.x >= bx0 - 1 && it.x <= bx1 + 1 && it.y >= by0 - 1 && it.y <= by1 + 1) ui = l; }
    if (ui < 0) {
      if (!d.levels.some((l) => l.walls.length)) return false;   // nothing built yet: set it down like any object
      this.flash('Click on the house to roof it, or drag out a rectangle for the roof');
      return true;
    }
    const under = d.levels[ui], here = under;
    const xs = under.walls.flatMap((w) => [w.a.x, w.b.x]), ys = under.walls.flatMap((w) => [w.a.y, w.b.y]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const t = Math.max(...under.walls.map((w) => w.thickness));
    // Fit only when this is the first roof over these walls; a second one is the user composing a roof.
    const target = ui + 1;
    const first = !(d.levels[target]?.items ?? []).some((o) => CATALOG[o.type]?.roof);
    if (first) Object.assign(it, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: +(x1 - x0 + t).toFixed(2), d: +(y1 - y0 + t).toFixed(2), rot: 0 });
    // A gable's ridge runs along the long side of the house.
    if (first && /gable|gambrel|shed|saltbox|butterfly/.test(CATALOG[it.type].roof) && it.w > it.d) Object.assign(it, { w: it.d, d: it.w, rot: 90 });
    syncRoof(it);
    if (d.levels[target]?.walls.length) { this.flash('Another storey stands on part of these walls — drag out a rectangle over the part to roof'); return true; }
    let made = false;
    if (!d.levels[target]) { d.levels.push(emptyLevel('Roof')); made = true; }
    d.levels[target].items.push(it);
    this.model.commit();
    if (target !== i) this.setLevel(target);
    this.setTool('select');
    this.select({ kind: 'item', id: it.id });
    this.plan.fit(); this.plan.draw();
    toast(!first ? `Added as a second roof on "${d.levels[target].name}" — drag its corners to size it, or next time drag out a rectangle with the Roof tool`
      : target !== i ? `The roof sits on top of the walls, on ${made ? 'a new ' : 'the '}"${d.levels[target].name}" storey, sized to the house` : 'Roof sized to the walls below', { ms: 5200 });
    return true;
  }

  async export(kind) {
    const data = this.model.data;
    const base = this.fileBase();
    try {
      if (kind === 'plan-dxf') {
        // Every storey goes in, side by side, each under its name.
        const plans = this.storeyPlans();
        let x = 0; const prims = [];
        for (const s of plans) {
          const b = primsExtent(s.prims);
          if (plans.length > 1) s.prims.push({ t: 'text', layer: 'ANNOTATIONS', p: { x: (b.x0 + b.x1) / 2, y: b.y0 - 1.2 }, h: 0.45, text: s.name });
          prims.push(...shiftPrims(s.prims, x - b.x0));
          x += b.x1 - b.x0 + 6;
        }
        download(base + '-plan.dxf', planDxf(data, this.rooms, { prims }), 'application/dxf');
      } else if (kind === 'model-dxf') {
        this.view.snapshot(); // make sure the scene reflects the latest edits
        await this.view.modelsReady();   // library models still on their way would be missing from the file
        download(base + '-3d.dxf', modelDxf(this.view.root, THREE), 'application/dxf');
      } else if (kind === 'glb') {
        this.view.snapshot();
        const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
        const buf = await new GLTFExporter().parseAsync(this.view.root, { binary: true });
        download(base + '.glb', new Blob([buf], { type: 'model/gltf-binary' }));
      } else if (kind === 'photo') {
        await this.photoRender();
      } else if (kind === 'brief') {
        this.briefDialog();
        return;   // nothing is saved until a button in that window is pressed
      } else if (kind.startsWith('render-')) {
        const width = +kind.slice(7);
        const blob = await (await fetch(this.view.renderImage(width))).blob();
        download(`${base}-render${width ? '-' + width : ''}.png`, blob);
      } else if (kind === 'plan-png') {
        const blob = await this.plan.image();
        if (!blob) throw new Error('the plan could not be drawn');
        download(base + '-plan.png', blob);
      } else if (kind === 'pdf') {
        const { jsPDF } = await import('jspdf');
        // Rendered at a fixed 16:9 size so the sheet does not depend on the on-screen pane shape.
        const cam = [this.view.camera.position.clone(), this.view.controls.target.clone()];
        this.view.camera.aspect = 16 / 9; this.view.zoomExtents(); // the sheet shows the whole house, however the pane is zoomed
        const shot = { url: this.view.renderImage(2400, 'image/jpeg'), aspect: 16 / 9 };
        this.view.camera.position.copy(cam[0]); this.view.controls.target.copy(cam[1]); this.view.controls.update(); this.view.needsRender = true;
        const usable = shot.url.length > 2000;
        const plans = this.storeyPlans();
        const sheets = [
          ...plans.map((s) => ({ title: plans.length > 1 ? `${s.name} — plan` : 'Floor plan', prims: s.prims,
            info: s.rooms.length ? `${s.rooms.length} ${s.rooms.length === 1 ? 'room' : 'rooms'}, ${fmtArea(s.rooms.reduce((a, r) => a + r.area, 0))} to wall centrelines` : '' })),
          ...this.drawingDefs().map((d) => ({ title: d.title, prims: this.drawingPrims(d.key) })),
        ];
        const doc = drawingsPdf(jsPDF, sheets, { name: data.settings.name, image: usable ? shot.url : null, imageAspect: shot.aspect });
        doc.save(base + '-drawings.pdf');
      }
      toast('Downloaded — check your downloads folder', { ms: 2600 });
    } catch (err) {
      console.error(err);
      this.flash('Export failed: ' + err.message);
    }
  }

  bindUI() {
    document.querySelectorAll('.tools button').forEach((b) => b.addEventListener('click', () => {
      if (!b.dataset.tool) return;
      const again = this.tool === b.dataset.tool;
      this.setTool(b.dataset.tool);
      // Doors and windows open their list of types in the panel beside the bar; a second press puts it away.
      if (b.dataset.tool === 'door' || b.dataset.tool === 'window') this.showPanel(b.dataset.tool, again);
    }));
    $('#btn-library').addEventListener('click', () => this.showPanel('library', true));
    // Blur afterwards so letter shortcuts go to the tools, not the dropdown.
    $('#drawing-select').addEventListener('change', (e) => { this.openDrawing(e.target.value); e.target.blur(); });
    $('#btn-fit-plan').addEventListener('click', () => { this.plan.fit(); this.plan.draw(); });
    $('#btn-fit-right').addEventListener('click', () => (this.drawingKey === '3d' ? this.view.zoomExtents() : this.drawing.fit()));
    document.querySelectorAll('#view-modes button').forEach((b) => b.addEventListener('click', () => { if (b.dataset.mode === '3d' && b.classList.contains('active') === false && this.drawingKey !== '3d') this.openDrawing('3d'); this.setMode(b.dataset.mode); }));
    const presets = [...document.querySelectorAll('#view-presets button')];
    const markPreset = (kind) => presets.forEach((b) => b.classList.toggle('active', b.dataset.view === kind));
    presets.forEach((b) => b.addEventListener('click', () => { this.view.frameView(b.dataset.view); markPreset(b.dataset.view); }));
    this.view.onUserMove = () => markPreset(null); // orbiting leaves the preset
    // "Pressed" lasts a moment past the release: on a touch screen the field's change and the click both come after it.
    // A release that never arrives (a pencil lifted outside the window, a system gesture) must not leave the
    // panels waiting for ever: the press also ends on any other kind of release, and after 2.5 s at the latest.
    addEventListener('pointerdown', (e) => { clearTimeout(this.pressTimer); this.pressed = true; this.pressTimer = setTimeout(() => { this.pressed = false; }, 2500); if (e.target.closest?.('#props input')) this.fieldTap = Date.now(); }, true);
    for (const t of ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'mouseup']) addEventListener(t, () => { clearTimeout(this.pressTimer); this.pressTimer = setTimeout(() => { this.pressed = false; }, 160); }, true);
    $('#btn-units').addEventListener('click', () => this.setUnits(units.get() === 'ft' ? 'm' : 'ft'));
    const flip = (key, on, off) => { const st = this.model.data.settings; if (st[key] === false) delete st[key]; else st[key] = false; this.model.commit(); this.gridButtons(); this.renderProps(true); toast(st[key] === false ? off : on, { ms: 1500 }); };
    $('#btn-grid').addEventListener('click', () => flip('gridShow', 'Grid shown', 'Grid hidden'));
    $('#btn-snap').addEventListener('click', () => flip('gridSnap', 'Snapping to the grid', 'Snap off: points go exactly where you click'));
    $('#btn-above').addEventListener('click', () => {
      this.setAbove(!this.showAbove);
      toast(this.showAbove ? 'Showing the whole building' : `Showing up to "${this.model.data.levels[this.model.level].name}"`, { ms: 1800 });
    });
    this.renderLevels();

    $('#btn-undo').addEventListener('click', () => this.undo());
    $('#btn-redo').addEventListener('click', () => this.redo());
    $('#btn-help').addEventListener('click', () => this.showShortcuts());
    $('#empty-draw').addEventListener('click', () => this.setTool('wall'));
    $('#empty-sample').addEventListener('click', () => this.action('sample'));
    // On touch the bar can appear under the finger that just selected something: ignore that same tap.
    $('#sel-bar').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && (e.pointerType === 'mouse' || performance.now() - (this.selBarShown ?? 0) > 450)) this.selAction(b.dataset.act); });
    $('#plan').addEventListener('contextmenu', (e) => this.planMenu(e));
    const zoom = (k) => { const c = this.plan.canvas; this.plan.zoomBy(k, c.clientWidth / 2, c.clientHeight / 2); };
    $('#zoom-in').addEventListener('click', () => zoom(1.25));
    $('#zoom-out').addEventListener('click', () => zoom(0.8));
    $('#zoom-level').addEventListener('click', () => zoom(55 / this.plan.scale));
    const name = $('#proj-name');
    const showName = () => { if (document.activeElement !== name) name.value = this.model.data.settings.name; };
    this.model.on(showName); showName();
    name.addEventListener('change', () => { this.model.data.settings.name = name.value.trim() || 'Untitled'; this.model.commit(); name.blur(); });
    initTooltips();
    $('#btn-done').addEventListener('click', () => this.finishTool());
    $('#btn-toggle-side').addEventListener('click', () => this.showPanel(this.panel ?? 'library', true));
    $('#btn-toggle-props').addEventListener('click', () => this.togglePanel('hide-props'));
    // The panel beside the tool bar starts shut: the Library, Door and Window buttons open it.
    document.body.classList.add('hide-side');
    if (innerWidth <= 900) document.body.classList.add('hide-props');
    this.renderPanel();
    if (innerWidth <= 1250) this.setMode('2d'); // not enough room for plan and 3D side by side
    $('#save-status').addEventListener('click', () => {
      if (this.saveState === 'error') this.downloadBackup();
      else if (this.sync?.mode === 'signed-out') location.reload(); // Access shows its sign-in page
    });
    $('#dlg-close').addEventListener('click', () => $('#dlg').close());
    // Flush pending saves when the tab is hidden or closed; warn if the work is not safely stored.
    const flush = () => { if (this.saveState !== 'saved') this.saveNow(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', (e) => {
      flush();
      if (this.saveState === 'error') { e.preventDefault(); e.returnValue = ''; }
    });
    $('#file-input').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!data || !Array.isArray(data.walls)) throw new Error('not a project');
        await this.createProject(data, data.settings?.name || file.name.replace(/\.json$/i, ''));
      } catch { this.flash('That file is not a BrowserCAD project'); }
    });
    // One press for each: on every wall, outside walls only, hidden.
    $('#btn-dims').addEventListener('click', () => {
      const st = this.model.data.settings, next = { all: 'out', out: 'off', off: 'all' }[st.wallDims ?? 'all'];
      if (next === 'all') delete st.wallDims; else st.wallDims = next;
      this.model.commit(); this.gridButtons(); this.renderProps(true);
      toast({ all: 'Dimensions on every wall', out: 'Dimensions on outside walls only', off: 'Wall dimensions hidden' }[next], { ms: 1800 });
    });

    const menus = [...document.querySelectorAll('.menu')];
    const closeMenus = (except) => menus.forEach((m) => { if (m !== except) m.querySelector('.menu-items').hidden = true; });
    for (const m of menus) {
      const items = m.querySelector('.menu-items');
      m.querySelector('.menu-toggle').addEventListener('click', (e) => { e.stopPropagation(); closeMenus(m); items.hidden = !items.hidden; });
      items.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => (b.dataset.action ? this.action(b.dataset.action) : this.export(b.dataset.export))));
    }
    document.addEventListener('click', () => { closeMenus(); closeContextMenu(); });
    this.closeMenus = () => { closeMenus(); closeContextMenu(); };
    addEventListener('blur', () => closeContextMenu());

    // Safari's page pinch-zoom would magnify the whole interface; the canvases handle pinches themselves.
    for (const g of ['gesturestart', 'gesturechange']) document.addEventListener(g, (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.closeMenus();
      if (document.querySelector('dialog[open]')) return; // shortcuts belong to the drawing, not to a window over it
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') { if (e.key === 'Escape' || e.key === 'Enter') e.target.blur(); return; }
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === ' ') { this.plan.spaceDown = true; e.preventDefault(); }
      else if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); }
      else if (mod && k === 'y') { e.preventDefault(); this.redo(); }
      else if (mod && k === 'd') { e.preventDefault(); this.duplicateSelection(); }
      else if (mod && k === 'c') this.copySelection();
      else if (mod && k === 'v') { if (this.clip) { e.preventDefault(); this.paste(); } }
      else if (mod) return;
      else if (e.key === 'Escape') {
        if (this.tool === 'wall' && (this.plan.wallStart || this.plan.landed)) { this.plan.landed = false; this.plan.endChain(); }
        else if (this.tool === 'site' && this.plan.pending.length) this.plan.cancel();
        else if (this.tool === 'roof' && this.plan.down?.roofStart) { this.plan.down.cancelled = true; this.plan.down.roofStart = null; this.plan.draw(); }
        else if (this.tool !== 'select') this.setTool('select');
        else this.select(null);
      }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.deleteSelection(); }
      else if (e.key.startsWith('Arrow')) {
        const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (this.nudge(dx, dy, e.altKey)) e.preventDefault();
      }
      else if (k === 'r') this.rotateSelection(e.shiftKey ? 15 : 90);
      else if (k === 'v') this.setTool('select');
      else if (k === 'w') this.setTool('wall');
      else if (k === 'b') this.showPanel('library', true);
      else if (k === 'd') this.setTool('door');
      else if (k === 'n') this.setTool('window');
      else if (k === 'o') this.setTool('roof');
      else if (k === 'u') this.setTool('stairs');
      else if (k === 'l') this.setTool('site');
      else if (k === 'g') this.setTool('floor');
      else if (k === 'm') this.setTool('dim');
      else if (k === 't') this.setTool('note');
      else if (k === 'p') this.setTool('draw');
      else if (e.key === 'Enter' && this.tool === 'draw') { this.plan.endShape(); this.plan.draw(); }
      else if (k === 's') this.setTool('section');
      else if (k === 'f') { this.plan.fit(); this.plan.draw(); }
      else if (e.key === '?') this.showShortcuts();
    });
    window.addEventListener('keyup', (e) => { if (e.key === ' ') this.plan.spaceDown = false; });
  }
}

new App();
