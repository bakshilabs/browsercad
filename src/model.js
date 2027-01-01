// Document model: plain JSON data plus undo/redo and change notification.
import { CATALOG, PITCH, EAVE, COVERINGS, RAIL_MATS, FINISHES, WINDOWS, DOORS, FLOORS, roofRise, roofThick, roofShape, userPlaceholder } from './catalog.js';

const MIRROR_KEY = 'browsercad.current.v2';
const LEGACY_KEY = 'browsercad.project.v1';

let counter = 0;
export const uid = () => 'e' + Date.now().toString(36) + (counter++).toString(36);

/** Thickness of the floor between two storeys (m). */
export const SLAB = 0.3;
const PER_LEVEL = ['walls', 'openings', 'items', 'dims', 'notes', 'shapes'];   // `shapes` is only there once something is drawn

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
  settings: { name: 'Untitled house', units: 'ft', wallHeight: 2.7432, wallThickness: 0.1524 },   // 9 ft walls, 6 in thick
  levels: [emptyLevel()],  // storeys, lowest first; a roof is a storey holding roof objects
  sections: [],            // section lines { id, name, a, b } cut through every storey
});

/** Floor-to-floor height of a storey: its tallest wall plus the slab above. */
/** Floor-to-floor height of a storey: its own setting if it has one, and never less than its tallest wall plus the slab. */
export const levelHeight = (data, i) => Math.max((data.levels[i].height ?? data.settings.wallHeight + SLAB) - SLAB, ...data.levels[i].walls.map((w) => w.height)) + SLAB;
/** The height new walls get on a storey: up to the underside of the floor above. */
export const storeyWallHeight = (data, i) => (data.levels[i].height != null ? +(data.levels[i].height - SLAB).toFixed(3) : data.settings.wallHeight);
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
  it.h = +(roofRise(kind, it.w, it.d, it.pitch, it.eave ?? EAVE, it.ends) + roofThick(it)).toFixed(3);
  return it;
}

/**
 * The roof under the middle of an item, on any storey: the height of its covering there (above the item's
 * own storey) and how much it rises per metre toward +x and +y on the plan. Null when there is none.
 */
export function roofHost(data, li, it) {
  const elev = levelElevation(data, li);
  let host = null;
  data.levels.forEach((l, lj) => {
    for (const r of l.items) {
      const kind = CATALOG[r.type]?.roof;
      if (!kind) continue;
      const a = (r.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
      const lx = (it.x - r.x) * cs + (it.y - r.y) * sn, ly = -(it.x - r.x) * sn + (it.y - r.y) * cs;
      for (const f of roofShape(kind, r.w, r.d, r.pitch, r.eave ?? EAVE, r.ends).faces) {
        let inside = false;
        for (let i = 0, j = f.length - 1; i < f.length; j = i++) if ((f[i][1] > ly) !== (f[j][1] > ly) && lx < ((f[j][0] - f[i][0]) * (ly - f[i][1])) / (f[j][1] - f[i][1]) + f[i][0]) inside = !inside;
        if (!inside) continue;
        const u = [f[1][0] - f[0][0], f[1][1] - f[0][1], f[1][2] - f[0][2]], v = [f[2][0] - f[0][0], f[2][1] - f[0][1], f[2][2] - f[0][2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        if (n[2] < 0) n = n.map((k) => -k);
        if (n[2] < 1e-6) continue;
        const z = levelElevation(data, lj) + (r.z || 0) + roofThick(r) + f[0][2] - (n[0] * (lx - f[0][0]) + n[1] * (ly - f[0][1])) / n[2] - elev;
        const gx = -(n[0] * cs - n[1] * sn) / n[2], gy = -(n[0] * sn + n[1] * cs) / n[2];
        if (!host || z > host.z) host = { z, gx, gy, roof: r, poly: f.map(([x, y]) => ({ x: r.x + x * cs - y * sn, y: r.y + x * sn + y * cs })) };
      }
    }
  });
  return host;
}

/** Rooflights and dormers are turned to the slope they are on, so the plan agrees with the 3D view. */
export function syncOnRoof(data) {
  data.levels.forEach((l, li) => {
    for (const it of l.items) {
      const what = CATALOG[it.type]?.onRoof;
      if (!what) continue;
      const h = roofHost(data, li, it), m = h ? Math.hypot(h.gx, h.gy) : 0;
      if (m < 0.05) continue;
      const down = (Math.atan2(h.gx / m, -h.gy / m) * 180) / Math.PI;   // the turn that points the item's front down the slope
      const rot = what === 'dormer' ? down : down + 90 * Math.round((it.rot - down) / 90);
      it.rot = +((((rot % 360) + 360) % 360).toFixed(1));
      // Kept whole on its slope: one that overlaps an eave, ridge or hip is moved in until it fits.
      const a = (it.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a), pad = what === 'dormer' ? 0.25 : 0.1;
      const c = h.poly.reduce((s, q) => ({ x: s.x + q.x / h.poly.length, y: s.y + q.y / h.poly.length }), { x: 0, y: 0 });
      const inside = (p) => { let on = false; for (let i = 0, j = h.poly.length - 1; i < h.poly.length; j = i++) { const u = h.poly[i], v = h.poly[j]; if ((u.y > p.y) !== (v.y > p.y) && p.x < ((v.x - u.x) * (p.y - u.y)) / (v.y - u.y) + u.x) on = !on; } return on; };
      const fits = (x, y) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([i, j]) => { const lx = i * (it.w / 2 + pad), ly = j * (it.d / 2 + pad); return inside({ x: x + lx * cs - ly * sn, y: y + lx * sn + ly * cs }); });
      const L = Math.hypot(c.x - it.x, c.y - it.y);
      if (L > 0.01 && !fits(it.x, it.y)) for (let k = 0.05; k <= L; k += 0.05) {
        const x = it.x + ((c.x - it.x) * k) / L, y = it.y + ((c.y - it.y) * k) / L;
        if (fits(x, y)) { it.x = +x.toFixed(3); it.y = +y.toFixed(3); break; }
      }
    }
  });
}

export function makeItem(type, x, y, rot = 0, over = {}) {
  const def = CATALOG[type];
  // z is the height of the item's base above the floor (ceiling fittings hang from 2.7 m by default).
  const z = def.ceiling ? Math.max(0, +(2.7 - def.h).toFixed(2)) : def.z ?? 0;
  const it = { id: uid(), type, x, y, rot, w: def.w, d: def.d, h: def.h, ...(z ? { z } : {}), ...over };
  if (def.roof) syncRoof(it);
  return it;
}

const HEX = /^#[0-9a-f]{6}$/i;

export const OPENING_DEFAULTS = {
  door: { width: 0.9144, height: 2.032, sill: 0, flip: false, swing: true, open: 35 },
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
  touch() { syncOnRoof(this.data); this.emit('touch'); }

  /** Record the current state as an undo step. */
  commit() {
    syncOnRoof(this.data);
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
    const list = { wall: 'walls', opening: 'openings', item: 'items', dim: 'dims', note: 'notes', section: 'sections', shape: 'shapes' }[kind];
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
  // Feet and inches unless the project was switched to metres (older projects never said, and follow).
  base.settings.units = d.settings?.units === 'm' ? 'm' : 'ft';
  // Grid and wall dimensions: saved only when they differ from the usual (grid shown, snapping on, every wall dimensioned).
  if (d.settings?.gridShow === false) base.settings.gridShow = false;
  if (d.settings?.gridSnap === false) base.settings.gridSnap = false;
  if (num(d.settings?.gridStep, 0) > 0) base.settings.gridStep = lim(+d.settings.gridStep, 0.005, 5);
  if (['out', 'off'].includes(d.settings?.wallDims)) base.settings.wallDims = d.settings.wallDims;
  base.settings.wallHeight = num(d.settings?.wallHeight, 2.7);
  base.settings.wallThickness = num(d.settings?.wallThickness, 0.2);

  const level = (src, name) => {
    const out = emptyLevel(typeof src.name === 'string' && src.name.trim() ? src.name.trim().slice(0, 40) : name);
    if (src.id) out.id = String(src.id);
    if (Number.isFinite(+src.height) && src.height != null) out.height = lim(+src.height, 2.1, 6.3);
    for (const w of src.walls ?? []) {
      if (!w?.a || !w?.b) continue;
      if (Math.hypot(num(w.b.x, 0) - num(w.a.x, 0), num(w.b.y, 0) - num(w.a.y, 0)) < 0.01) continue;
      out.walls.push({
        id: String(w.id ?? uid()), a: pt(w.a), b: pt(w.b),
        thickness: lim(num(w.thickness, base.settings.wallThickness), 0.03, 1),
        height: lim(num(w.height, base.settings.wallHeight), 0.3, 10),
        ...(HEX.test(w.color) ? { color: w.color } : {}),
        ...(FINISHES[w.finish] ? { finish: w.finish } : {}),
        ...(HEX.test(w.outColor) ? { outColor: w.outColor } : {}),
      });
    }
    const wallIds = new Set(out.walls.map((w) => w.id));
    for (const o of src.openings ?? []) {
      if (!o || !wallIds.has(String(o.wall)) || !OPENING_DEFAULTS[o.type]) continue;
      const def = OPENING_DEFAULTS[o.type];
      out.openings.push({
        ...def, id: String(o.id ?? uid()), type: o.type, wall: String(o.wall), t: num(o.t, 0.5),
        width: lim(num(o.width, def.width), 0.2, 10), height: lim(num(o.height, def.height), 0.2, 6), sill: lim(num(o.sill, def.sill), 0, 5),
        ...(o.type === 'door' ? { flip: !!o.flip, swing: !!o.swing, open: num(o.open, def.open), ...(o.glazed ? { glazed: true } : {}) } : {}),
        ...(HEX.test(o.color) ? { color: o.color } : {}),
        ...(o.type === 'window' && WINDOWS[o.style] ? { style: o.style } : {}),
        ...(o.type === 'door' && DOORS[o.style] ? { style: o.style } : {}),
        ...(o.type === 'window' && o.grille ? { grille: true } : {}),
      });
    }
    for (const i of src.items ?? []) {
      const def = CATALOG[i?.type] ?? userPlaceholder(i);
      if (!def) continue;
      out.items.push({
        id: String(i.id ?? uid()), type: i.type, x: num(i.x, 0), y: num(i.y, 0), rot: num(i.rot, 0),
        w: lim(num(i.w, def.w), 0.05, def.flat ? 200 : 40), d: lim(num(i.d, def.d), 0.05, def.flat ? 200 : 40), h: lim(num(i.h, def.h), 0.005, 12),
        ...(num(i.z, 0) > 0 ? { z: lim(num(i.z, 0), 0, 20) } : {}),
        ...(def.roof ? { pitch: num(i.pitch, PITCH) } : {}),
        ...(def.roof && i.merge === false ? { merge: false } : {}),
        ...(def.roof && i.gutter === true ? { gutter: true } : {}),
        ...(def.roof && Number.isFinite(+i.thick) && i.thick !== null && i.thick !== '' ? { thick: lim(+i.thick, 0, 0.8) } : {}),
        ...(/^roof(Gable|Hip)$/.test(i.type) && Array.isArray(i.ends) && i.ends.some((e) => e === 'hip' || e === 'gable') ? { ends: [0, 1].map((n) => (i.ends[n] === 'hip' || i.ends[n] === 'gable' ? i.ends[n] : null)) } : {}),
        ...((def.roof || def.tint || def.stair) && HEX.test(i.color) ? { color: i.color } : {}),
        ...(def.stair && Number.isFinite(+i.fw) ? { fw: lim(+i.fw, 0.5, 3) } : {}),
        ...(def.stair && Number.isFinite(+i.steps) ? { steps: lim(Math.round(+i.steps), 2, 40) } : {}),
        ...(def.stair && ['one', 'both'].includes(i.rail) ? { rail: i.rail } : {}),
        ...(def.stair && i.flip ? { flip: true } : {}),
        ...(def.stair && i.guard === false ? { guard: false } : {}),
        ...(def.stair && RAIL_MATS[i.railMat] && i.railMat !== 'glass' ? { railMat: i.railMat } : {}),
        ...(def.stair && RAIL_MATS[i.balMat] ? { balMat: i.balMat } : {}),
        ...(def.stair && i.open ? { open: true } : {}),
        ...(def.roof && HEX.test(i.soffit) ? { soffit: i.soffit } : {}),
        ...(def.roof && Number.isFinite(+i.eave) ? { eave: lim(+i.eave, 0, 1.5) } : {}),
        ...(def.roof && COVERINGS[i.cover] ? { cover: i.cover } : {}),
      });
      syncRoof(out.items.at(-1));
    }
    // Floor finishes are marks: the room that holds the point takes the finish.
    const floors = (src.floors ?? []).filter((f) => f && FLOORS[f.finish]).map((f) => ({ x: num(f.x, 0), y: num(f.y, 0), finish: f.finish, ...(HEX.test(f.color) ? { color: f.color } : {}) }));
    if (floors.length) out.floors = floors;
    // Drawn lines and shapes: a line or polyline, a rectangle (two corners), a circle (centre and a point on it).
    const shapes = (src.shapes ?? []).filter((s) => s && ['line', 'poly', 'rect', 'circle'].includes(s.kind) && Array.isArray(s.pts) && s.pts.length >= 2).map((s) => ({
      id: String(s.id ?? uid()), kind: s.kind, pts: s.pts.slice(0, s.kind === 'poly' ? 200 : 2).map(pt),
      ...(s.kind === 'poly' && s.closed ? { closed: true } : {}),
      ...(HEX.test(s.color) ? { color: s.color } : {}), ...(HEX.test(s.fill) ? { fill: s.fill } : {}),
      ...(Number.isFinite(+s.lw) ? { lw: lim(+s.lw, 0.5, 8) } : {}), ...(s.dash ? { dash: true } : {}),
    }));
    if (shapes.length) out.shapes = shapes;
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
