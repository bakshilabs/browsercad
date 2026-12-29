// Document model: plain JSON data plus undo/redo and change notification.
import { CATALOG, PITCH, roofRise } from './catalog.js';

const MIRROR_KEY = 'browsercad.current.v2';
const LEGACY_KEY = 'browsercad.project.v1';

let counter = 0;
export const uid = () => 'e' + Date.now().toString(36) + (counter++).toString(36);

/** Thickness of the floor between two storeys (m). */
export const SLAB = 0.3;
const PER_LEVEL = ['walls', 'openings', 'items', 'dims', 'notes'];

export const emptyLevel = (name = 'Ground floor') => ({
  id: uid(), name,
  walls: [],
  openings: [],
  items: [],
  dims: [],      // linear dimensions { id, a, b, offset }
  notes: [],     // text annotations { id, x, y, text, size }
});

export const emptyProject = () => ({
  version: 2,
  settings: { name: 'Untitled house', wallHeight: 2.7, wallThickness: 0.2 },
  levels: [emptyLevel()],  // storeys, lowest first; a roof is a storey holding roof objects
  sections: [],            // section lines { id, name, a, b } cut through every storey
});

/** Floor-to-floor height of a storey: its tallest wall plus the slab above. */
export const levelHeight = (data, i) => Math.max(data.settings.wallHeight, ...data.levels[i].walls.map((w) => w.height)) + SLAB;
/** Height of a storey's floor above the ground. */
export const levelElevation = (data, i) => { let z = 0; for (let k = 0; k < i; k++) z += levelHeight(data, k); return z; };

/**
 * The editor works on one storey at a time: data.walls, data.items and so on are views of the
 * active storey. They are not enumerable, so the saved JSON holds only "levels".
 */
function attach(data, model) {
  const level = () => data.levels[Math.min(model.level, data.levels.length - 1)];
  for (const key of PER_LEVEL) {
    Object.defineProperty(data, key, { get: () => level()[key], set: (v) => { level()[key] = v; }, enumerable: false, configurable: true });
  }
  return data;
}

/** A roof's height follows from its size and pitch; keep the stored value in step. */
export function syncRoof(it) {
  const kind = CATALOG[it.type]?.roof;
  if (!kind) return it;
  it.pitch = Math.min(70, Math.max(5, Number.isFinite(+it.pitch) ? +it.pitch : PITCH));
  it.h = +roofRise(kind, it.w, it.d, it.pitch).toFixed(3);
  return it;
}

export function makeItem(type, x, y, rot = 0, over = {}) {
  const def = CATALOG[type];
  // z is the height of the item's base above the floor (ceiling fittings hang from 2.7 m by default).
  const z = def.ceiling ? Math.max(0, +(2.7 - def.h).toFixed(2)) : def.z ?? 0;
  const it = { id: uid(), type, x, y, rot, w: def.w, d: def.d, h: def.h, ...(z ? { z } : {}), ...over };
  if (def.roof) syncRoof(it);
  return it;
}

export const OPENING_DEFAULTS = {
  door: { width: 0.9, height: 2.1, sill: 0, flip: false, swing: true, open: 35 },
  window: { width: 1.2, height: 1.2, sill: 0.9 },
};

export class Model {
  constructor() {
    this.level = 0; // index of the storey being edited
    this.data = emptyProject();
    this.listeners = [];
    this.undoStack = [];
    this.redoStack = [];
    this.saved = JSON.stringify(this.data);
    this.projectId = uid();
    this.updatedAt = Date.now();
    this.mirrorOk = true;
  }

  get data() { return this._data; }
  set data(d) {
    this._data = attach(d, this);
    this.level = Math.min(this.level, d.levels.length - 1);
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
  const pt = (p) => ({ x: num(p?.x, 0), y: num(p?.y, 0) });
  if (typeof d.settings?.name === 'string') base.settings.name = d.settings.name.slice(0, 80);
  base.settings.wallHeight = num(d.settings?.wallHeight, 2.7);
  base.settings.wallThickness = num(d.settings?.wallThickness, 0.2);

  const level = (src, name) => {
    const out = emptyLevel(typeof src.name === 'string' && src.name.trim() ? src.name.trim().slice(0, 40) : name);
    if (src.id) out.id = String(src.id);
    for (const w of src.walls ?? []) {
      if (!w?.a || !w?.b) continue;
      if (Math.hypot(num(w.b.x, 0) - num(w.a.x, 0), num(w.b.y, 0) - num(w.a.y, 0)) < 0.01) continue;
      out.walls.push({
        id: String(w.id ?? uid()), a: pt(w.a), b: pt(w.b),
        thickness: lim(num(w.thickness, base.settings.wallThickness), 0.03, 1),
        height: lim(num(w.height, base.settings.wallHeight), 0.3, 10),
      });
    }
    const wallIds = new Set(out.walls.map((w) => w.id));
    for (const o of src.openings ?? []) {
      if (!o || !wallIds.has(String(o.wall)) || !OPENING_DEFAULTS[o.type]) continue;
      const def = OPENING_DEFAULTS[o.type];
      out.openings.push({
        ...def, id: String(o.id ?? uid()), type: o.type, wall: String(o.wall), t: num(o.t, 0.5),
        width: lim(num(o.width, def.width), 0.2, 10), height: lim(num(o.height, def.height), 0.2, 6), sill: lim(num(o.sill, def.sill), 0, 5),
        ...(o.type === 'door' ? { flip: !!o.flip, swing: !!o.swing, open: num(o.open, def.open) } : {}),
      });
    }
    for (const i of src.items ?? []) {
      const def = CATALOG[i?.type];
      if (!def) continue;
      out.items.push({
        id: String(i.id ?? uid()), type: i.type, x: num(i.x, 0), y: num(i.y, 0), rot: num(i.rot, 0),
        w: lim(num(i.w, def.w), 0.05, 40), d: lim(num(i.d, def.d), 0.05, 40), h: lim(num(i.h, def.h), 0.005, 12),
        ...(num(i.z, 0) > 0 ? { z: lim(num(i.z, 0), 0, 20) } : {}),
        ...(def.roof ? { pitch: num(i.pitch, PITCH) } : {}),
      });
      syncRoof(out.items.at(-1));
    }
    for (const m of src.dims ?? []) if (m?.a && m?.b) out.dims.push({ id: String(m.id ?? uid()), a: pt(m.a), b: pt(m.b), offset: num(m.offset, 0.6) });
    for (const n of src.notes ?? []) if (n) out.notes.push({ id: String(n.id ?? uid()), x: num(n.x, 0), y: num(n.y, 0), text: String(n.text ?? '').slice(0, 200), size: num(n.size, 0.25) });
    return out;
  };
  // Projects saved before storeys existed hold one storey's lists at the top.
  const sources = Array.isArray(d.levels) && d.levels.length ? d.levels.filter((l) => l && typeof l === 'object').slice(0, 12) : [d];
  base.levels = sources.map((src, i) => level(src, i ? `Floor ${i}` : 'Ground floor'));
  if (!base.levels.length) base.levels = [emptyLevel()];
  for (const s of d.sections ?? []) if (s?.a && s?.b) base.sections.push({ id: String(s.id ?? uid()), name: String(s.name ?? 'A').slice(0, 8), a: pt(s.a), b: pt(s.b) });
  return base;
}

/** A furnished two-storey house with a hipped roof and a front gable, so the app opens with something to look at. */
export function sampleProject() {
  const p = emptyProject();
  p.settings.name = 'Sample house';
  const build = (name) => {
    const L = emptyLevel(name);
    const api = {
      L,
      W: (ax, ay, bx, by) => { const w = { id: uid(), a: { x: ax, y: ay }, b: { x: bx, y: by }, thickness: 0.2, height: 2.7 }; L.walls.push(w); return w.id; },
      door: (wall, t, o = {}) => L.openings.push({ id: uid(), type: 'door', wall, t, ...OPENING_DEFAULTS.door, ...o }),
      win: (wall, t, o = {}) => L.openings.push({ id: uid(), type: 'window', wall, t, ...OPENING_DEFAULTS.window, ...o }),
      I: (type, x, y, rot = 0, over) => L.items.push(makeItem(type, x, y, rot, over)),
      note: (x, y, text) => L.notes.push({ id: uid(), x, y, text, size: 0.26 }),
      dim: (ax, ay, bx, by, offset) => L.dims.push({ id: uid(), a: { x: ax, y: ay }, b: { x: bx, y: by }, offset }),
    };
    return api;
  };

  // ---- Ground floor: main block 12 x 8 m, entrance bay to the front, garage wing to the right
  {
    const { L, W, door, win, I, note, dim } = build('Ground floor');
    const top = W(0, 0, 12, 0);
    W(12, 0, 12, 2);
    const gTop = W(12, 2, 16.5, 2);
    const gRight = W(16.5, 2, 16.5, 8);
    const gFront = W(16.5, 8, 12, 8);
    W(12, 8, 12, 10);
    const bayFront = W(12, 10, 7.5, 10);
    const bayLeft = W(7.5, 10, 7.5, 8);
    const front = W(7.5, 8, 0, 8);
    const left = W(0, 8, 0, 0);
    const spine = W(7.5, 0, 7.5, 8);
    const cross = W(7.5, 4.4, 12, 4.4);
    const wc = W(9.6, 4.4, 9.6, 8);
    W(9.6, 8, 12, 8);
    const garage = W(12, 2, 12, 8);

    door(bayFront, 0.5, { width: 1.0 });                     // front door
    door(spine, 0.775, { swing: false });                    // hall -> living
    door(cross, 0.222, { swing: false, flip: true });        // hall -> study
    door(wc, 0.5, { width: 0.8, swing: false });             // hall -> WC
    door(garage, 0.2, { width: 0.8 });                       // study -> garage
    door(gFront, 0.5, { width: 2.6, swing: false, open: 0 }); // garage door
    win(top, 0.25);
    win(top, 0.8125);
    win(left, 0.725, { width: 1.4 });
    win(left, 0.275, { width: 1.4 });
    win(front, 0.533, { width: 2.4, height: 1.5, sill: 0.6 });
    win(gTop, 0.5, { width: 1.0, height: 0.6, sill: 1.5 });
    win(gRight, 0.5, { width: 1.0, height: 0.6, sill: 1.5 });
    win(bayLeft, 0.5, { width: 0.7 });

    I('fridge', 0.47, 0.47);
    I('counter', 1.62, 0.43, 0, { w: 1.6 });
    I('sinkCounter', 3.02, 0.43);
    I('stove', 3.92, 0.43);
    I('counter', 4.82, 0.43);
    I('diningTable', 2.8, 2.7);
    I('chair', 2.3, 2.0); I('chair', 3.3, 2.0);
    I('chair', 2.3, 3.4, 180); I('chair', 3.3, 3.4, 180);
    I('rug', 4.4, 6.2, 90);
    I('sofa', 3.0, 6.2, 270);
    I('coffeeTable', 4.5, 6.2, 90);
    I('armchair', 4.6, 7.35, 180);
    I('tvUnit', 7.18, 6.9, 90);
    I('plant', 0.5, 7.5);
    I('floorLamp', 2.9, 7.55);
    I('stair', 6.9, 2.25, 0, { h: 2.7 + SLAB });
    I('desk', 11.0, 0.5, 0, { w: 1.4 });
    I('chair', 11.0, 1.15, 180);
    I('wardrobe', 7.9, 2.2, 270);
    I('toilet', 11.5, 5.0, 90);
    I('washbasin', 11.6, 7.2, 90);
    I('plant', 8.0, 9.5, 0, { w: 0.45, d: 0.45, h: 0.9 });

    dim(0, 8, 7.5, 8, 0.9);
    dim(7.5, 10, 12, 10, 0.9);
    dim(0, 0, 0, 8, 0.9);
    note(3.7, 4.6, 'Living / Kitchen');
    note(9.7, 2.6, 'Study');
    note(8.55, 6.4, 'Hall');
    note(10.8, 6.2, 'WC');
    note(14.25, 5, 'Garage');
    p.levels = [L];
  }

  // ---- First floor: over the main block and the entrance bay
  {
    const { L, W, door, win, I, note } = build('First floor');
    const top = W(0, 0, 12, 0);
    const right = W(12, 0, 12, 10);
    const bayFront = W(12, 10, 7.5, 10);
    W(7.5, 10, 7.5, 8);
    const front = W(7.5, 8, 0, 8);
    const left = W(0, 8, 0, 0);
    const a = W(5.5, 0, 5.5, 8);
    W(0, 4.6, 5.5, 4.6);
    const c = W(7.5, 0, 7.5, 8);
    W(7.5, 5, 12, 5);

    door(a, 0.3125, { swing: false });                // landing -> bedroom 1
    door(a, 0.775, { swing: false });                 // landing -> bedroom 2
    door(c, 0.58, { width: 0.8, swing: false });      // landing -> bathroom
    door(c, 0.8125, { swing: false });                // landing -> bedroom 3
    win(top, 0.229, { width: 1.6 });
    win(top, 0.54, { width: 0.8 });
    win(top, 0.8125, { width: 0.8, height: 0.7, sill: 1.4 });
    win(left, 0.7125, { width: 1.4 });
    win(left, 0.2125, { width: 1.4 });
    win(front, 0.633, { width: 1.6 });
    win(bayFront, 0.5, { width: 1.8, height: 1.3, sill: 0.8 });
    win(right, 0.2, { width: 0.8, height: 0.7, sill: 1.4 });
    win(right, 0.75, { width: 1.2 });

    I('bedDouble', 2.75, 1.15);
    I('nightstand', 1.6, 0.32); I('nightstand', 3.9, 0.32);
    I('wardrobe', 0.4, 3.4, 90);
    I('bedSingle', 1.2, 6.4, 90);
    I('desk', 4.0, 7.6, 180, { w: 1.2 });
    I('chair', 4.0, 6.95);
    I('wardrobe', 5.1, 5.6, 270);
    I('bathtub', 11.5, 1.2, 90);
    I('toilet', 9.0, 0.45);
    I('washbasin', 10.2, 0.35);
    I('bedDouble', 9.75, 6.2);
    I('nightstand', 8.6, 5.37); I('nightstand', 10.9, 5.37);
    I('rug', 9.75, 8.3);
    I('plant', 6.0, 7.4);
    // The garage roof sits on the ground-floor walls, beside this storey.
    I('roofHip', 14.475, 5, 0, { w: 4.05, d: 6, pitch: 30 });

    note(2.75, 3.3, 'Bedroom 1');
    note(2.75, 5.4, 'Bedroom 2');
    note(6.5, 5.6, 'Landing');
    note(9.75, 3.4, 'Bath');
    note(9.75, 9.55, 'Bedroom 3');
    p.levels.push(L);
  }

  // ---- Roof: a hipped main roof with a gable over the entrance bay
  {
    const { L, I } = build('Roof');
    // Same pitch on both, so the gable's slopes die into the hip along clean valleys.
    I('roofHip', 6, 4, 0, { w: 12, d: 8 });
    I('roofGable', 9.75, 6.8, 0, { w: 4.5, d: 6.4 });
    p.levels.push(L);
  }
  p.sections.push({ id: uid(), name: 'A', a: { x: -0.9, y: 5.8 }, b: { x: 17.4, y: 5.8 } });
  return p;
}
