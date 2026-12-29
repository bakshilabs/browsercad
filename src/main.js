// Application shell: toolbars, object library, properties panel, shortcuts, exports.
import * as THREE from 'three';
import { Model, sampleProject, emptyProject, uid } from './model.js';
import { Plan2D } from './plan2d.js';
import { View3D } from './view3d.js';
import { CATALOG, CATEGORIES, drawPartsTopDown } from './catalog.js';
import { findRooms, wallFrame, openingSpan, same, clamp } from './geometry.js';
import { planDxf, modelDxf, drawingsPdf, download } from './export.js';

const $ = (s) => document.querySelector(s);

const HINTS = {
  select: 'Click to select · drag to move · drag empty space to pan · scroll to zoom · R rotate · Del delete',
  wall: 'Click to start a wall, click again for each corner · Shift locks 45° · Esc or right-click to finish',
  door: 'Click a wall to place a door — the side you click from sets the swing',
  window: 'Click a wall to place a window',
  place: 'Click to place · R rotates · Alt for free positioning · Esc when done',
};

class App {
  constructor() {
    this.model = new Model();
    if (!this.model.loadFromStorage()) {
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
      if (kind === 'replace') this.selection = null;
    });
    this.plan = new Plan2D($('#plan'), this);
    this.view = new View3D($('#pane-3d'), this);
    this.model.on((kind) => {
      this.plan.draw();
      this.renderProps(kind === 'replace');
      this.updateButtons();
    });

    this.buildLibrary();
    this.bindUI();
    this.setTool('select');
    this.renderProps(true);
    this.updateButtons();
    window.app = this; // handy for debugging from the console
  }

  // ---- tools & selection ------------------------------------------------

  setTool(tool, placeType = null) {
    this.tool = tool;
    this.placeType = placeType;
    if (tool !== 'select') this.selection = null;
    this.plan.cancel();
    document.body.className = document.body.className.replace(/\btool-\S+/g, '').trim() + ' tool-' + tool;
    document.querySelectorAll('#tools button').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
    document.querySelectorAll('#library button').forEach((b) => b.classList.toggle('active', tool === 'place' && b.dataset.type === placeType));
    $('#hint').textContent = HINTS[tool];
    $('#hint').classList.remove('flash');
    this.renderProps(true);
    this.plan.draw();
  }

  select(sel) {
    const changed = JSON.stringify(sel) !== JSON.stringify(this.selection);
    this.selection = sel;
    if (changed) this.renderProps(true);
    this.plan.draw();
  }

  flash(msg) {
    const el = $('#hint');
    el.textContent = msg;
    el.classList.add('flash');
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => { el.textContent = HINTS[this.tool]; el.classList.remove('flash'); }, 2500);
  }

  setStatusCoords(p) {
    $('#coords').textContent = p ? `x ${p.x.toFixed(2)} m   y ${p.y.toFixed(2)} m` : '';
  }

  selected() {
    const s = this.selection;
    if (!s) return null;
    const obj = s.kind === 'wall' ? this.model.wall(s.id) : s.kind === 'opening' ? this.model.opening(s.id) : this.model.item(s.id);
    return obj ? { kind: s.kind, obj } : null;
  }

  deleteSelection() {
    const s = this.selected();
    if (!s) return;
    const d = this.model.data;
    if (s.kind === 'wall') {
      d.walls = d.walls.filter((w) => w !== s.obj);
      d.openings = d.openings.filter((o) => o.wall !== s.obj.id);
    } else if (s.kind === 'opening') d.openings = d.openings.filter((o) => o !== s.obj);
    else d.items = d.items.filter((i) => i !== s.obj);
    this.selection = null;
    this.model.commit();
    this.renderProps(true);
  }

  duplicateSelection() {
    const s = this.selected();
    if (!s || s.kind === 'wall') return;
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
    if (this.tool === 'place') { this.placeRot = (this.placeRot + deg + 360) % 360; this.plan.draw(); return; }
    const s = this.selected();
    if (s?.kind !== 'item') return;
    s.obj.rot = (s.obj.rot + deg + 360) % 360;
    this.model.commit();
  }

  // ---- library ----------------------------------------------------------

  buildLibrary() {
    const lib = $('#library');
    for (const cat of CATEGORIES) {
      const entries = Object.entries(CATALOG).filter(([, def]) => def.cat === cat);
      if (!entries.length) continue;
      const h = document.createElement('h3');
      h.textContent = cat;
      const grid = document.createElement('div');
      grid.className = 'lib';
      for (const [type, def] of entries) {
        const b = document.createElement('button');
        b.dataset.type = type;
        b.title = `${def.name} — ${def.w} × ${def.d} m`;
        const c = document.createElement('canvas');
        c.width = c.height = 92;
        const ctx = c.getContext('2d');
        const k = 76 / Math.max(def.w, def.d);
        ctx.translate(46, 46);
        ctx.scale(k, k);
        drawPartsTopDown(ctx, def.parts(def.w, def.d, def.h), 1.5 / k);
        b.append(c, def.name);
        b.addEventListener('click', () => { this.placeRot = 0; this.setTool('place', type); });
        grid.appendChild(b);
      }
      lib.append(h, grid);
    }
  }

  // ---- properties panel -------------------------------------------------

  /** Re-render the panel. While the user is typing in it, only forced renders replace it. */
  renderProps(force = false) {
    const el = $('#props');
    if (!force && el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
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
      l.textContent = label;
      const input = document.createElement('input');
      input.type = 'number';
      input.step = step; input.min = min; input.max = max;
      input.value = +(+value).toFixed(digits);
      input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        if (!Number.isFinite(v)) return;
        set(clamp(v, min, max));
        model.touch();
      });
      input.addEventListener('change', () => { model.commit(); this.renderProps(true); });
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

    const s = this.selected();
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
      add('h3', '', 'New walls');
      num('Height (m)', st.wallHeight, (v) => (st.wallHeight = v), { min: 1.8, max: 6, step: 0.1 });
      num('Thickness (m)', st.wallThickness, (v) => (st.wallThickness = v), { min: 0.05, max: 0.6, step: 0.01 });
      buttons(['Apply to all walls', () => {
        for (const w of model.data.walls) { w.height = st.wallHeight; w.thickness = st.wallThickness; }
        for (const it of model.data.items) if (it.type === 'stair') it.h = st.wallHeight;
        model.commit();
      }]);
      add('h3', '', 'Summary');
      const stats = add('div', 'stats');
      const d = model.data;
      const area = this.rooms.reduce((a, r) => a + r.area, 0);
      const pairs = [
        ['Rooms', this.rooms.length], ['Floor area', area.toFixed(1) + ' m²'], ['Walls', d.walls.length],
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
      num('Thickness (m)', o.thickness, (v) => (o.thickness = v), { min: 0.05, max: 0.6, step: 0.01 });
      num('Height (m)', o.height, (v) => (o.height = v), { min: 0.3, max: 6, step: 0.1 });
      buttons(['Delete', () => this.deleteSelection(), 'danger']);
      add('div', 'note', 'Drag the wall to move it, or drag an end handle to reshape. Joined corners move together.');
    } else if (s.kind === 'opening') {
      const wall = model.wall(o.wall);
      const door = o.type === 'door';
      add('div', 'title', door ? 'Door' : 'Window');
      num('Width (m)', o.width, (v) => (o.width = v), { min: 0.3, max: 6 });
      num('Height (m)', o.height, (v) => (o.height = v), { min: 0.3, max: 4 });
      if (!door) num('Sill height (m)', o.sill, (v) => (o.sill = v), { min: 0, max: 3 });
      num('Position (m)', openingSpan(o, wall).c, (v) => (o.t = clamp(v / wallFrame(wall).L, 0, 1)), { min: 0, max: 200 });
      if (door) {
        num('Open angle (°)', o.open ?? 0, (v) => (o.open = v), { min: 0, max: 120, step: 5, digits: 0 });
        buttons(
          ['Flip hinge', () => { o.flip = !o.flip; model.commit(); }],
          ['Flip swing', () => { o.swing = !o.swing; model.commit(); }],
        );
      }
      buttons(['Duplicate', () => this.duplicateSelection()], ['Delete', () => this.deleteSelection(), 'danger']);
    } else {
      const def = CATALOG[o.type];
      add('div', 'title', def.name);
      num('X (m)', o.x, (v) => (o.x = v), { min: -500, max: 500 });
      num('Y (m)', o.y, (v) => (o.y = v), { min: -500, max: 500 });
      num('Rotation (°)', o.rot, (v) => (o.rot = v), { min: 0, max: 360, step: 15, digits: 0 });
      num('Width (m)', o.w, (v) => (o.w = v), { min: 0.2, max: 12 });
      num(o.type === 'stair' ? 'Run length (m)' : 'Depth (m)', o.d, (v) => (o.d = v), { min: 0.2, max: 12 });
      num(o.type === 'stair' ? 'Rise (m)' : 'Height (m)', o.h, (v) => (o.h = v), { min: 0.01, max: 6 });
      buttons(
        ['Rotate 90°', () => this.rotateSelection(90)],
        ['Reset size', () => { o.w = def.w; o.d = def.d; o.h = def.h; model.commit(); this.renderProps(true); }],
      );
      buttons(['Duplicate', () => this.duplicateSelection()], ['Delete', () => this.deleteSelection(), 'danger']);
    }
  }

  updateButtons() {
    $('#btn-undo').disabled = !this.model.undoStack.length;
    $('#btn-redo').disabled = !this.model.redoStack.length;
  }

  // ---- chrome -----------------------------------------------------------

  setMode(mode) {
    document.body.className = document.body.className.replace(/\bmode-\S+/g, '').trim() + ' mode-' + mode;
    document.querySelectorAll('#view-modes button').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  }

  fileBase() {
    return (this.model.data.settings.name || 'house').trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').toLowerCase() || 'house';
  }

  async export(kind) {
    const data = this.model.data;
    const base = this.fileBase();
    try {
      if (kind === 'plan-dxf') {
        download(base + '-plan.dxf', planDxf(data, this.rooms), 'application/dxf');
      } else if (kind === 'model-dxf') {
        this.view.snapshot(); // make sure the scene reflects the latest edits
        download(base + '-3d.dxf', modelDxf(this.view.root, THREE), 'application/dxf');
      } else if (kind === 'glb') {
        this.view.snapshot();
        const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
        const buf = await new GLTFExporter().parseAsync(this.view.root, { binary: true });
        download(base + '.glb', new Blob([buf], { type: 'model/gltf-binary' }));
      } else if (kind.startsWith('render-')) {
        const width = +kind.slice(7);
        const blob = await (await fetch(this.view.renderImage(width))).blob();
        download(`${base}-render${width ? '-' + width : ''}.png`, blob);
      } else if (kind === 'plan-png') {
        const blob = await new Promise((res) => $('#plan').toBlob(res, 'image/png'));
        if (!blob) throw new Error('switch to Plan or Split view first');
        download(base + '-plan.png', blob);
      } else if (kind === 'pdf') {
        const { jsPDF } = await import('jspdf');
        const shot = this.view.snapshot('image/jpeg');
        const usable = shot.url.length > 2000 && Number.isFinite(shot.aspect);
        const doc = drawingsPdf(jsPDF, data, this.rooms, { name: data.settings.name, image: usable ? shot.url : null, imageAspect: shot.aspect });
        doc.save(base + '-drawings.pdf');
      }
    } catch (err) {
      console.error(err);
      this.flash('Export failed: ' + err.message);
    }
  }

  bindUI() {
    document.querySelectorAll('#tools button').forEach((b) => b.addEventListener('click', () => this.setTool(b.dataset.tool)));
    document.querySelectorAll('#view-modes button').forEach((b) => b.addEventListener('click', () => this.setMode(b.dataset.mode)));
    document.querySelectorAll('#pane-3d .overlay button[data-view]').forEach((b) => b.addEventListener('click', () => this.view.frameView(b.dataset.view)));

    $('#btn-undo').addEventListener('click', () => this.model.undo());
    $('#btn-redo').addEventListener('click', () => this.model.redo());
    $('#btn-new').addEventListener('click', () => { this.model.load(emptyProject()); this.plan.fit(); this.plan.draw(); this.setTool('wall'); });
    $('#btn-sample').addEventListener('click', () => { this.model.load(sampleProject()); this.plan.fit(); this.plan.draw(); this.view.frameView('iso'); });
    $('#btn-save').addEventListener('click', () => download(this.fileBase() + '.json', JSON.stringify(this.model.data, null, 2), 'application/json'));
    $('#btn-open').addEventListener('click', () => $('#file-input').click());
    $('#file-input').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        this.model.load(JSON.parse(await file.text()));
        this.plan.fit(); this.plan.draw(); this.view.frameView('iso');
      } catch { this.flash('That file is not a BrowserCAD project'); }
    });
    $('#chk-dims').addEventListener('change', (e) => { this.plan.showDims = e.target.checked; this.plan.draw(); });

    const menus = [...document.querySelectorAll('.menu')];
    const closeMenus = (except) => menus.forEach((m) => { if (m !== except) m.querySelector('.menu-items').hidden = true; });
    for (const m of menus) {
      const items = m.querySelector('.menu-items');
      m.querySelector('.menu-toggle').addEventListener('click', (e) => { e.stopPropagation(); closeMenus(m); items.hidden = !items.hidden; });
      items.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => this.export(b.dataset.export)));
    }
    document.addEventListener('click', () => closeMenus());

    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') { if (e.key === 'Escape' || e.key === 'Enter') e.target.blur(); return; }
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === ' ') { this.plan.spaceDown = true; e.preventDefault(); }
      else if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? this.model.redo() : this.model.undo(); }
      else if (mod && k === 'y') { e.preventDefault(); this.model.redo(); }
      else if (mod && k === 'd') { e.preventDefault(); this.duplicateSelection(); }
      else if (mod) return;
      else if (e.key === 'Escape') {
        if (this.tool === 'wall' && this.plan.wallStart) this.plan.endChain();
        else if (this.tool !== 'select') this.setTool('select');
        else this.select(null);
      }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.deleteSelection(); }
      else if (k === 'r') this.rotateSelection(e.shiftKey ? 15 : 90);
      else if (k === 'v') this.setTool('select');
      else if (k === 'w') this.setTool('wall');
      else if (k === 'd') this.setTool('door');
      else if (k === 'n') this.setTool('window');
      else if (k === 'f') { this.plan.fit(); this.plan.draw(); }
    });
    window.addEventListener('keyup', (e) => { if (e.key === ' ') this.plan.spaceDown = false; });
  }
}

new App();
