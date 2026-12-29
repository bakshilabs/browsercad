// Document model: plain JSON data plus undo/redo and change notification.
import { CATALOG } from './catalog.js';

const MIRROR_KEY = 'browsercad.current.v2';
const LEGACY_KEY = 'browsercad.project.v1';

let counter = 0;
export const uid = () => 'e' + Date.now().toString(36) + (counter++).toString(36);

export const emptyProject = () => ({
  version: 1,
  settings: { name: 'Untitled house', wallHeight: 2.7, wallThickness: 0.2 },
  walls: [],
  openings: [],
  items: [],
  dims: [],      // linear dimensions { id, a, b, offset }
  notes: [],     // text annotations { id, x, y, text, size }
  sections: [],  // section lines { id, name, a, b }
});

export function makeItem(type, x, y, rot = 0, over = {}) {
  const def = CATALOG[type];
  // z is the height of the item's base above the floor (ceiling fittings hang from 2.7 m by default).
  const z = def.ceiling ? Math.max(0, +(2.7 - def.h).toFixed(2)) : def.z ?? 0;
  return { id: uid(), type, x, y, rot, w: def.w, d: def.d, h: def.h, ...(z ? { z } : {}), ...over };
}

export const OPENING_DEFAULTS = {
  door: { width: 0.9, height: 2.1, sill: 0, flip: false, swing: true, open: 35 },
  window: { width: 1.2, height: 1.2, sill: 0.9 },
};

export class Model {
  constructor() {
    this.data = emptyProject();
    this.listeners = [];
    this.undoStack = [];
    this.redoStack = [];
    this.saved = JSON.stringify(this.data);
    this.projectId = uid();
    this.updatedAt = Date.now();
    this.mirrorOk = true;
  }

  on(fn) { this.listeners.push(fn); }
  emit(kind) { for (const fn of this.listeners) fn(kind); }

  /** Notify of an in-progress change (e.g. during a drag) without an undo step. */
  touch() { this.emit('touch'); }

  /** Record the current state as an undo step. */
  commit() {
    const s = JSON.stringify(this.data);
    if (s === this.saved) { this.emit('touch'); return; }
    this.undoStack.push(this.saved);
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
    this.saved = s;
    this.persist();
    this.emit('commit');
  }

  undo() {
    if (!this.undoStack.length) return;
    this.redoStack.push(this.saved);
    this.restore(this.undoStack.pop());
  }

  redo() {
    if (!this.redoStack.length) return;
    this.undoStack.push(this.saved);
    this.restore(this.redoStack.pop());
  }

  restore(s) {
    this.saved = s;
    this.data = JSON.parse(s);
    this.persist();
    this.emit('replace');
  }

  /** Replace the whole project (undoable). */
  load(data) {
    this.undoStack.push(this.saved);
    this.redoStack = [];
    this.restore(JSON.stringify(normalize(data)));
  }

  /**
   * Synchronous crash-safety copy of the open project. The durable copy and the
   * version history live in IndexedDB (see storage.js) and are written by the app.
   */
  persist() {
    this.updatedAt = Date.now();
    try {
      localStorage.setItem(MIRROR_KEY, `{"id":${JSON.stringify(this.projectId)},"updatedAt":${this.updatedAt},"data":${this.saved}}`);
      this.mirrorOk = true;
    } catch { this.mirrorOk = false; }
  }

  /** Restore the mirror left by the last session. Returns false if there is none. */
  loadFromStorage() {
    try {
      const m = JSON.parse(localStorage.getItem(MIRROR_KEY) ?? 'null');
      if (m?.data) {
        this.data = normalize(m.data);
        this.projectId = String(m.id);
        this.updatedAt = +m.updatedAt || Date.now();
      } else {
        const legacy = localStorage.getItem(LEGACY_KEY);
        if (!legacy) return false;
        this.data = normalize(JSON.parse(legacy));
      }
      this.saved = JSON.stringify(this.data);
      return true;
    } catch { return false; }
  }

  /** Switch to a different project: no undo across projects. */
  reset(data, projectId, updatedAt) {
    this.data = normalize(data);
    this.saved = JSON.stringify(this.data);
    this.undoStack = [];
    this.redoStack = [];
    this.projectId = projectId;
    this.persist();
    if (updatedAt) this.updatedAt = updatedAt;
    this.emit('replace');
  }

  wall(id) { return this.data.walls.find((w) => w.id === id); }
  opening(id) { return this.data.openings.find((o) => o.id === id); }
  find(kind, id) {
    const list = { wall: 'walls', opening: 'openings', item: 'items', dim: 'dims', note: 'notes', section: 'sections' }[kind];
    return this.data[list]?.find((o) => o.id === id);
  }
  item(id) { return this.data.items.find((i) => i.id === id); }
}

/** Validate loaded data enough that the editor cannot crash on it. */
export function normalize(d) {
  const base = emptyProject();
  if (!d || typeof d !== 'object') return base;
  const num = (v, f) => (Number.isFinite(+v) ? +v : f);
  const lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  if (typeof d.settings?.name === 'string') base.settings.name = d.settings.name.slice(0, 80);
  base.settings.wallHeight = num(d.settings?.wallHeight, 2.7);
  base.settings.wallThickness = num(d.settings?.wallThickness, 0.2);
  for (const w of d.walls ?? []) {
    if (!w?.a || !w?.b) continue;
    if (Math.hypot(num(w.b.x, 0) - num(w.a.x, 0), num(w.b.y, 0) - num(w.a.y, 0)) < 0.01) continue;
    base.walls.push({
      id: String(w.id ?? uid()),
      a: { x: num(w.a.x, 0), y: num(w.a.y, 0) },
      b: { x: num(w.b.x, 0), y: num(w.b.y, 0) },
      thickness: lim(num(w.thickness, base.settings.wallThickness), 0.03, 1),
      height: lim(num(w.height, base.settings.wallHeight), 0.3, 10),
    });
  }
  const wallIds = new Set(base.walls.map((w) => w.id));
  for (const o of d.openings ?? []) {
    if (!o || !wallIds.has(String(o.wall)) || !OPENING_DEFAULTS[o.type]) continue;
    const def = OPENING_DEFAULTS[o.type];
    base.openings.push({
      ...def, id: String(o.id ?? uid()), type: o.type, wall: String(o.wall), t: num(o.t, 0.5),
      width: lim(num(o.width, def.width), 0.2, 10), height: lim(num(o.height, def.height), 0.2, 6), sill: lim(num(o.sill, def.sill), 0, 5),
      ...(o.type === 'door' ? { flip: !!o.flip, swing: !!o.swing, open: num(o.open, def.open) } : {}),
    });
  }
  for (const i of d.items ?? []) {
    const def = CATALOG[i?.type];
    if (!def) continue;
    base.items.push({
      id: String(i.id ?? uid()), type: i.type, x: num(i.x, 0), y: num(i.y, 0), rot: num(i.rot, 0),
      w: lim(num(i.w, def.w), 0.05, 20), d: lim(num(i.d, def.d), 0.05, 20), h: lim(num(i.h, def.h), 0.005, 10),
      ...(num(i.z, 0) > 0 ? { z: lim(num(i.z, 0), 0, 20) } : {}),
    });
  }
  const pt = (p) => ({ x: num(p?.x, 0), y: num(p?.y, 0) });
  for (const m of d.dims ?? []) if (m?.a && m?.b) base.dims.push({ id: String(m.id ?? uid()), a: pt(m.a), b: pt(m.b), offset: num(m.offset, 0.6) });
  for (const n of d.notes ?? []) if (n) base.notes.push({ id: String(n.id ?? uid()), x: num(n.x, 0), y: num(n.y, 0), text: String(n.text ?? '').slice(0, 200), size: num(n.size, 0.25) });
  for (const s of d.sections ?? []) if (s?.a && s?.b) base.sections.push({ id: String(s.id ?? uid()), name: String(s.name ?? 'A').slice(0, 8), a: pt(s.a), b: pt(s.b) });
  return base;
}

/** A furnished single-storey house so the app opens with something to look at. */
export function sampleProject() {
  const p = emptyProject();
  p.settings.name = 'Sample house';
  const W = (ax, ay, bx, by) => {
    const w = { id: uid(), a: { x: ax, y: ay }, b: { x: bx, y: by }, thickness: 0.2, height: 2.7 };
    p.walls.push(w);
    return w.id;
  };
  const top = W(0, 0, 12, 0);
  const right = W(12, 0, 12, 8);
  const bottom = W(12, 8, 0, 8);
  const left = W(0, 8, 0, 0);
  const spine = W(7.5, 0, 7.5, 8);
  const cross = W(7.5, 4.4, 12, 4.4);
  const bath = W(9.6, 4.4, 9.6, 8);

  const door = (wall, t, o = {}) => p.openings.push({ id: uid(), type: 'door', wall, t, ...OPENING_DEFAULTS.door, ...o });
  const win = (wall, t, o = {}) => p.openings.push({ id: uid(), type: 'window', wall, t, ...OPENING_DEFAULTS.window, ...o });
  door(bottom, 0.2875, { width: 1.0 });                 // front door
  door(spine, 0.65, { swing: false });                  // hall -> living
  door(cross, 0.222, { swing: false, flip: true });     // hall -> bedroom
  door(bath, 0.53, { width: 0.8, swing: false });       // hall -> bathroom
  win(top, 0.25);
  win(left, 0.725, { width: 1.4 });
  win(left, 0.275, { width: 1.4 });
  win(bottom, 0.708, { width: 2.4, height: 1.5, sill: 0.6 });
  win(right, 0.275, { width: 1.6 });
  win(right, 0.775, { width: 0.7, height: 0.6, sill: 1.5 });

  const I = (type, x, y, rot = 0, over) => p.items.push(makeItem(type, x, y, rot, over));
  // Kitchen along the top wall
  I('fridge', 0.47, 0.47);
  I('counter', 1.62, 0.43, 0, { w: 1.6 });
  I('sinkCounter', 3.02, 0.43);
  I('stove', 3.92, 0.43);
  I('counter', 4.82, 0.43);
  // Dining
  I('diningTable', 2.8, 2.7);
  I('chair', 2.3, 2.0); I('chair', 3.3, 2.0);
  I('chair', 2.3, 3.4, 180); I('chair', 3.3, 3.4, 180);
  // Living
  I('rug', 4.4, 6.2, 90);
  I('sofa', 3.0, 6.2, 270);
  I('coffeeTable', 4.5, 6.2, 90);
  I('armchair', 4.6, 7.35, 180);
  I('tvUnit', 7.18, 6.9, 90);
  I('plant', 0.5, 7.5);
  I('floorLamp', 2.9, 7.55);
  I('stair', 6.9, 2.25);
  // Bedroom
  I('bedDouble', 10.3, 1.15);
  I('nightstand', 9.15, 0.32); I('nightstand', 11.45, 0.32);
  I('wardrobe', 7.9, 1.6, 270);
  I('desk', 11.55, 3.5, 90, { w: 1.2 });
  I('chair', 10.95, 3.5, 270);
  // Bathroom
  I('bathtub', 11.5, 6.1, 90);
  I('toilet', 10.4, 7.55, 180);
  I('washbasin', 10.4, 4.75);
  // Hall
  I('plant', 9.15, 7.55, 0, { w: 0.45, d: 0.45, h: 0.9 });

  p.dims.push({ id: uid(), a: { x: 0, y: 8 }, b: { x: 7.5, y: 8 }, offset: 0.9 });
  p.dims.push({ id: uid(), a: { x: 7.5, y: 8 }, b: { x: 12, y: 8 }, offset: 0.9 });
  p.dims.push({ id: uid(), a: { x: 12, y: 0 }, b: { x: 12, y: 4.4 }, offset: -0.9 });
  p.dims.push({ id: uid(), a: { x: 12, y: 4.4 }, b: { x: 12, y: 8 }, offset: -0.9 });
  const note = (x, y, text) => p.notes.push({ id: uid(), x, y, text, size: 0.26 });
  note(4.6, 4.6, 'Living / Kitchen');
  note(9.6, 3.0, 'Bedroom');
  note(8.55, 5.6, 'Hall');
  note(10.6, 5.5, 'Bath');
  p.sections.push({ id: uid(), name: 'A', a: { x: -0.9, y: 5.2 }, b: { x: 12.9, y: 5.2 } });
  return p;
}
