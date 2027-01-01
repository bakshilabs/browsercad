// 2D floor plan editor on a canvas: drawing, snapping, selection and dragging.
import {
  wallFrame, projectOnWall, wallPolygon, openingSpan, polygonCentroid, same, snapTo, clamp,
  dimGeometry, distToSegment, wallSides, roomFloor, pointInPoly,
} from './geometry.js';
import { annotationPrims, guardLines, shapePrims, wallDimPrims } from './export.js';
import { drawPrims } from './drawing.js';
import { CATALOG, itemParts, drawPartsTopDown, roofLines, stairPath, SITE, BAY, FLOORS, FINISHES, windowMarks, doorMarks } from './catalog.js';
import { modelImage, outlinedPicture } from './models3d.js';
import { units, grid, gridStep, fmtLen, fmtArea, fmtDims } from './units.js';
import { mergeModelRoofs } from './roofmerge.js';
import { uid, makeItem, OPENING_DEFAULTS, SLAB, storeyWallHeight, syncRoof } from './model.js';

const PAPER = '#f7f5f0';
const WALL = '#3b4048';
const ACCENT = '#00a0d1';

// A colour washed out towards white, for filling a room without drowning what stands in it.
const tint = (hex) => { const n = parseInt(hex.slice(1), 16); return 'rgb(' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * 0.38)).join(',') + ')'; };

export class Plan2D {
  constructor(canvas, app) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.app = app;
    this.model = app.model;
    this.scale = 55; // pixels per metre
    this.ox = 60;
    this.oy = 60;
    this.mouse = { x: 0, y: 0 };
    this.cursor = null; // snapped world position under the pointer
    this.drag = null;
    this.wallStart = null;
    this.pending = []; // points clicked so far by the dimension / section tools
    this.showDims = false;
    this.spaceDown = false;
    this.tolK = 1;            // hit tolerance multiplier for the pointer in use
    this.touches = new Map(); // active finger positions, for pinch and two-finger pan
    this.pinch = null;
    this.down = null;         // where and how the current press started
    this.penDown = false;
    this.penTime = -1e9;
    this.fitted = false;

    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointercancel', (e) => this.onUp(e, true));
    canvas.addEventListener('pointerleave', () => { this.cursor = null; this.draw(); });
    canvas.addEventListener('dblclick', () => this.endChain());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
  }

  // ---- view -------------------------------------------------------------

  resize() {
    const dpr = window.devicePixelRatio || 1;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    // Keep the whole plan in view as the pane changes size, until the user sets their own view.
    const v = this.fitView;
    if (!this.fitted || (v && v[0] === this.scale && v[1] === this.ox && v[2] === this.oy)) this.fit();
    this.draw();
  }

  fit() {
    const { clientWidth: w, clientHeight: h } = this.shot ? { clientWidth: this.shot.w, clientHeight: this.shot.h } : this.canvas;
    if (!w || !h) return;
    const pts = [];
    // Every storey counts, so the view does not jump when switching between them.
    for (const l of this.model.data.levels) for (const wl of l.walls) pts.push(wl.a, wl.b);
    // With a building drawn, fit to it (and its dimensions) rather than to the grounds around it.
    // Room for the dimension lines outside the walls.
    if (pts.length && this.model.data.settings.wallDims !== 'off') { const k = 0.9; for (const q of [...pts]) pts.push({ x: q.x - k, y: q.y - k }, { x: q.x + k, y: q.y + k }); }
    for (const m of this.model.data.dims) { const g = dimGeometry(m); pts.push(g.A, g.B); }
    for (const s of this.model.data.shapes ?? []) {
      if (s.kind === 'circle') { const [c, q] = s.pts, r = Math.hypot(q.x - c.x, q.y - c.y); pts.push({ x: c.x - r, y: c.y - r }, { x: c.x + r, y: c.y + r }); }
      else pts.push(...s.pts);
    }
    if (!pts.length) {
      for (const l of this.model.data.levels) for (const it of l.items) pts.push(it);
      for (const n of this.model.data.notes) pts.push(n);
      for (const s of this.model.data.sections) pts.push(s.a, s.b);
    }
    if (!pts.length) { this.scale = 55; this.ox = w / 2 - 5 * 55; this.oy = h / 2 - 4 * 55; this.fitted = true; return; }
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const m = Math.max(44, Math.min(w, h) * 0.1); // breathing room around the drawing
    // The storey list floats over the left edge of the plan: keep the drawing clear of it.
    const tabs = this.shot ? null : document.getElementById('levels');
    const left = tabs && tabs.offsetParent && w > 420 ? Math.max(m, tabs.offsetLeft + tabs.offsetWidth + 28) : m;
    this.scale = clamp(Math.min((w - left - m) / Math.max(x1 - x0, 1), (h - 2 * m) / Math.max(y1 - y0, 1)), 4, 160);
    this.ox = left + (w - left - m) / 2 - ((x0 + x1) / 2) * this.scale;
    this.oy = h / 2 - ((y0 + y1) / 2) * this.scale;
    this.fitted = true;
    this.fitView = [this.scale, this.ox, this.oy];
  }

  toWorld(sx, sy) { return { x: (sx - this.ox) / this.scale, y: (sy - this.oy) / this.scale }; }
  toScreen(p) { return { x: p.x * this.scale + this.ox, y: p.y * this.scale + this.oy }; }
  px(n) { return n / this.scale; }
  /** Like px(), but more generous for fingers and the Pencil than for a mouse. */
  tol(n) { return (n * this.tolK) / this.scale; }

  eventPos(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** Zoom by factor k about a screen point. */
  zoomBy(k, sx, sy) {
    const before = this.toWorld(sx, sy);
    this.scale = clamp(this.scale * k, 4, 400);
    this.ox = sx - before.x * this.scale;
    this.oy = sy - before.y * this.scale;
    this.draw();
  }

  onWheel(e) {
    e.preventDefault();
    const m = this.eventPos(e);
    const before = this.toWorld(m.x, m.y);
    this.scale = clamp(this.scale * Math.exp(-e.deltaY * 0.0015), 4, 400);
    this.ox = m.x - before.x * this.scale;
    this.oy = m.y - before.y * this.scale;
    this.draw();
  }

  // ---- snapping & hit testing -------------------------------------------

  /** Snap to wall ends, then wall centrelines, then the grid. */
  snap(p, { exclude = null, free = false } = {}) {
    const tol = this.tol(11);
    let best = null;
    for (const w of this.model.data.walls) {
      if (exclude?.has(w.id)) continue;
      for (const e of [w.a, w.b]) {
        const d = Math.hypot(p.x - e.x, p.y - e.y);
        if (d < tol && (!best || d < best.d)) best = { d, x: e.x, y: e.y, kind: 'end' };
      }
    }
    if (best) return best;
    for (const w of this.model.data.walls) {
      if (exclude?.has(w.id)) continue;
      const pr = projectOnWall(p, w);
      if (pr.dist < tol && pr.s > 0 && pr.s < pr.L && (!best || pr.dist < best.d)) {
        const f = wallFrame(w);
        const s = free ? pr.s : clamp(snapTo(pr.s, grid() / 2), 0, pr.L);
        best = { d: pr.dist, x: w.a.x + f.u.x * s, y: w.a.y + f.u.y * s, kind: 'wall' };
      }
    }
    if (best) return best;
    if (free) return { x: p.x, y: p.y, kind: 'free' };
    return { x: snapTo(p.x, grid()), y: snapTo(p.y, grid()), kind: 'grid' };
  }

  nearestWall(p, maxDist) {
    let best = null;
    for (const w of this.model.data.walls) {
      const pr = projectOnWall(p, w);
      if (pr.dist <= maxDist && (!best || pr.dist < best.pr.dist)) best = { wall: w, pr };
    }
    return best;
  }

  itemLocal(it, p) {
    const a = (-it.rot * Math.PI) / 180;
    const dx = p.x - it.x, dy = p.y - it.y;
    return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
  }

  rotateHandle(it) {
    const a = (it.rot * Math.PI) / 180;
    const r = it.d / 2 + this.px(22);
    return { x: it.x + Math.sin(a) * r, y: it.y - Math.cos(a) * r };
  }

  /** Corner handles of ground and other flat things (lawns, paving, rugs), which are sized by dragging. */
  sizeHandles(it) {
    if (!CATALOG[it.type]?.flat && !CATALOG[it.type]?.roof) return [];
    const a = (it.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => ({ x: it.x + (sx * it.w * c - sy * it.d * s) / 2, y: it.y + (sx * it.w * s + sy * it.d * c) / 2 }));
  }

  noteBox(n) { return { hw: Math.max(2, n.text.length) * Math.max(n.size, this.px(9)) * 0.3, hh: Math.max(n.size, this.px(9)) * 0.7 }; }

  hitTest(p) {
    const d = this.model.data;
    // Annotations sit on top of the drawing.
    for (const n of d.notes) {
      const b = this.noteBox(n);
      if (Math.abs(p.x - n.x) <= b.hw && Math.abs(p.y - n.y) <= b.hh) return { kind: 'note', id: n.id };
    }
    for (const m of d.dims) {
      const g = dimGeometry(m);
      if (distToSegment(p, g.A, g.B) < this.tol(7) || Math.hypot(p.x - g.text.p.x, p.y - g.text.p.y) < this.tol(14)) return { kind: 'dim', id: m.id };
    }
    // A drawn line is picked by its outline, unless it lies on a wall (which hides it); a filled shape's inside is tried last.
    const onWall = d.walls.some((w) => projectOnWall(p, w).dist <= w.thickness / 2);
    const picked = this.app.selection?.kind === 'shape' ? this.app.selection.id : null;
    for (const s of [...(d.shapes ?? [])].reverse()) if ((!onWall || s.id === picked) && this.onShape(s, p, false)) return { kind: 'shape', id: s.id };
    // A section line crosses the whole plan, so furniture under it wins; right on the line it still does.
    const section = d.sections.find((s) => distToSegment(p, s.a, s.b) < this.tol(7));
    if (section && distToSegment(p, section.a, section.b) < this.px(4)) return { kind: 'section', id: section.id };
    const inItem = (it) => {
      const l = this.itemLocal(it, p);
      return Math.abs(l.x) <= it.w / 2 && Math.abs(l.y) <= it.d / 2;
    };
    // Flat things (rugs) sit under everything else, so test them last.
    const items = [...d.items].reverse();
    for (const it of items) if (!CATALOG[it.type]?.flat && inItem(it)) return { kind: 'item', id: it.id };
    if (section) return { kind: 'section', id: section.id };
    for (const op of d.openings) {
      const w = this.model.wall(op.wall);
      if (!w) continue;
      const pr = projectOnWall(p, w);
      const sp = openingSpan(op, w);
      if (pr.s >= sp.x0 && pr.s <= sp.x1 && Math.abs(pr.off) <= w.thickness / 2 + this.tol(6)) return { kind: 'opening', id: op.id };
    }
    const onEdge = (it) => { const l = this.itemLocal(it, p), m = Math.max(0.4, this.tol(10)); return Math.abs(l.x) > it.w / 2 - m || Math.abs(l.y) > it.d / 2 - m; };
    for (const it of items) if (CATALOG[it.type]?.flat && inItem(it) && (!CATALOG[it.type].ground || onEdge(it))) {
      // Let walls win over a rug lying beneath them.
      const wallHit = this.nearestWall(p, this.px(5));
      if (!wallHit || wallHit.pr.dist > wallHit.wall.thickness / 2) return { kind: 'item', id: it.id };
    }
    let best = null;
    for (const w of d.walls) {
      const pr = projectOnWall(p, w);
      if (pr.dist <= w.thickness / 2 + this.tol(5) && (!best || pr.dist < best.dist)) best = { dist: pr.dist, id: w.id };
    }
    if (best) return { kind: 'wall', id: best.id };
    for (const s of [...(d.shapes ?? [])].reverse()) if (this.onShape(s, p)) return { kind: 'shape', id: s.id };
    return null;
  }

  /** Whether a point is on a drawn line or shape: on its outline, or anywhere inside one that is filled. */
  onShape(s, p, inside = true) {
    const t = this.tol(6), [a, b] = s.pts;
    if (s.kind === 'circle') { const r = Math.hypot(b.x - a.x, b.y - a.y), q = Math.hypot(p.x - a.x, p.y - a.y); return s.fill && inside ? q < r + t : Math.abs(q - r) < t; }
    const pts = s.kind === 'rect' ? [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }] : s.pts, closed = s.kind === 'rect' || s.closed;
    for (let i = 1; i < pts.length + (closed ? 1 : 0); i++) if (distToSegment(p, pts[i - 1], pts[i % pts.length]) < t) return true;
    return !!(inside && closed && s.fill && inPoly(p, pts));
  }

  /** Endpoints of any wall that coincide with p, so corners stay joined when moved. */
  coincidentEnds(p) {
    const out = [];
    for (const w of this.model.data.walls) {
      if (same(w.a, p)) out.push(w.a);
      if (same(w.b, p)) out.push(w.b);
    }
    return out;
  }

  // ---- pointer handling -------------------------------------------------

  /** Run the active drawing/placing tool at a point (one "click"). */
  toolClick(p, e) {
    const t = this.app.tool;
    if (t === 'wall') this.wallClick(p, e);
    else if (t === 'door' || t === 'window') this.placeOpening(p);
    else if (t === 'place' || t === 'roof' || t === 'stairs') this.placeItem(p, e);
    else if (t === 'dim') this.dimClick(p, e);
    else if (t === 'section') this.sectionClick(p, e);
    else if (t === 'note') this.noteClick(p);
    else if (t === 'site') this.siteClick(p, e);
    else if (t === 'floor') this.app.layFloor(p);
    else if (t === 'draw') this.shapeClick(p, e);
  }

  startPinch() {
    const [a, b] = [...this.touches.values()];
    this.drag = null;
    if (this.down) { this.down.cancelled = true; this.down.roofStart = null; }
    this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, scale: this.scale, ox: this.ox, oy: this.oy };
  }

  // Input model: mouse and Apple Pencil draw and select; a finger pans (and taps to
  // place points while a drawing tool is active); two fingers pinch-zoom and pan.
  onDown(e) {
    const m = this.eventPos(e);
    const app = this.app;
    if (e.pointerType === 'pen') { this.penDown = true; this.penTime = performance.now(); }
    if (e.pointerType === 'touch') {
      // Palm rejection: ignore skin contact while the Pencil is on or has just left the screen.
      if (this.penDown || performance.now() - this.penTime < 400) return;
      this.touches.set(e.pointerId, m);
      if (this.touches.size === 2) { this.startPinch(); return; }
      if (this.touches.size > 2) return;
    }
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* synthetic or already released */ }
    this.tolK = e.pointerType === 'touch' ? 2.2 : e.pointerType === 'pen' ? 1.4 : 1;
    this.down = { x: m.x, y: m.y, tool: app.tool };
    const p = this.toWorld(m.x, m.y);

    if (e.button === 2 && app.tool === 'wall' && (this.wallStart || this.landed)) { this.landed = false; this.endChain(); return; }
    if (e.button === 2 && app.tool !== 'select') { app.setTool('select'); return; }
    if (e.button === 1 || e.button === 2 || this.spaceDown) { this.startPan(m); return; }
    if (e.button !== 0) return;

    if (app.tool !== 'select') {
      // A finger pans; lifting it without moving counts as a tap and places a point (see onUp).
      // (With the Roof tool a finger drags out a roof like the Pencil does; two fingers still pan and zoom.)
      if (e.pointerType === 'touch' && app.tool !== 'roof') { this.down.tap = true; this.startPan(m); return; }
      // The third dimension click is committed on release, so the line can be dragged into place.
      if (app.tool === 'dim' && this.pending.length === 2) { this.down.finishDim = true; this.cursor = p; this.draw(); return; }
      this.cursor = app.tool === 'wall' ? this.wallCursor(p, e) : app.tool === 'draw' ? this.shapePoint(p, e) : p;
      // A roof is decided on release: a click fits or reshapes one, a drag draws one over part of the plan.
      if (app.tool === 'roof') { this.down.roofStart = this.sitePoint(p, e); this.draw(); return; }
      this.toolClick(p, e);
      return;
    }

    // Select tool: handles of the current selection take priority.
    const sel = app.selection;
    if (sel?.kind === 'item') {
      const it = this.model.item(sel.id);
      const h = it && this.rotateHandle(it);
      if (h && Math.hypot(p.x - h.x, p.y - h.y) < this.tol(9)) { this.drag = { type: 'rotate', it }; return; }
      // A corner handle resizes; the opposite corner stays where it is.
      const corners = it ? this.sizeHandles(it) : [], at = corners.findIndex((q) => Math.hypot(p.x - q.x, p.y - q.y) < this.tol(9));
      if (at >= 0) { this.drag = { type: 'size', it, fixed: corners[(at + 2) % 4] }; return; }
    }
    if (sel?.kind === 'wall') {
      const w = this.model.wall(sel.id);
      for (const end of w ? [w.a, w.b] : []) {
        if (Math.hypot(p.x - end.x, p.y - end.y) < this.tol(9)) {
          const joined = this.model.data.walls.filter((o) => same(o.a, end) || same(o.b, end)).map((o) => o.id);
          this.drag = { type: 'endpoint', pts: this.coincidentEnds(end), exclude: new Set(joined) };
          return;
        }
      }
    }

    if (sel?.kind === 'shape') {
      const sh = this.model.find('shape', sel.id);
      const grab = (q) => Math.hypot(p.x - q.x, p.y - q.y) < this.tol(9);
      if (sh?.kind === 'rect') {
        // Each corner takes its x from one stored point and its y from one (they may be the same point).
        const [a, b] = sh.pts;
        for (const [xr, yr] of [[a, a], [b, a], [b, b], [a, b]]) if (grab({ x: xr.x, y: yr.y })) { this.drag = { type: 'corner', xr, yr }; return; }
      } else if (sh?.kind === 'circle') {
        if (grab(sh.pts[1])) { this.drag = { type: 'endpoint', pts: [sh.pts[1]] }; return; }
        if (grab(sh.pts[0])) { this.drag = { type: 'wall', start: p, pts: sh.pts.map((ref) => ({ ref, x: ref.x, y: ref.y })) }; return; }
      } else for (const end of sh?.pts ?? []) if (grab(end)) { this.drag = { type: 'endpoint', pts: [end] }; return; }
    }

    if (sel?.kind === 'section') {
      const sec = this.model.find('section', sel.id);
      for (const end of sec ? [sec.a, sec.b] : []) {
        if (Math.hypot(p.x - end.x, p.y - end.y) < this.tol(9)) { this.drag = { type: 'endpoint', pts: [end], gridOnly: true }; return; }
      }
    }

    const hit = this.hitTest(p);
    app.select(hit);
    if (!hit) { this.startPan(m); return; }
    if (hit.kind === 'note') {
      const it = this.model.find('note', hit.id);
      this.drag = { type: 'item', it, dx: p.x - it.x, dy: p.y - it.y };
      return;
    }
    if (hit.kind === 'shape') { this.drag = { type: 'wall', start: p, pts: this.model.find('shape', hit.id).pts.map((ref) => ({ ref, x: ref.x, y: ref.y })) }; return; }
    if (hit.kind === 'dim') { this.drag = { type: 'dim', dm: this.model.find('dim', hit.id) }; return; }
    if (hit.kind === 'section') {
      const sec = this.model.find('section', hit.id);
      this.drag = { type: 'wall', start: p, pts: [sec.a, sec.b].map((ref) => ({ ref, x: ref.x, y: ref.y })) };
      return;
    }
    if (hit.kind === 'item') {
      const it = this.model.item(hit.id);
      this.drag = { type: 'item', it, dx: p.x - it.x, dy: p.y - it.y };
    } else if (hit.kind === 'opening') {
      this.drag = { type: 'opening', op: this.model.opening(hit.id) };
    } else {
      const w = this.model.wall(hit.id);
      const pts = [...new Set([...this.coincidentEnds(w.a), ...this.coincidentEnds(w.b)])];
      this.drag = { type: 'wall', start: p, pts: pts.map((ref) => ({ ref, x: ref.x, y: ref.y })) };
    }
  }

  startPan(m) { this.drag = { type: 'pan', mx: m.x, my: m.y, ox: this.ox, oy: this.oy }; }

  onMove(e) {
    const m = this.eventPos(e);
    if (e.pointerType === 'touch') {
      if (!this.touches.has(e.pointerId)) return; // a rejected palm
      this.touches.set(e.pointerId, m);
      if (this.pinch) {
        const [a, b] = [...this.touches.values()];
        if (!b) return;
        const g = this.pinch;
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const ns = clamp((g.scale * Math.hypot(a.x - b.x, a.y - b.y)) / g.d, 4, 400);
        this.ox = mx - ((g.mx - g.ox) / g.scale) * ns;
        this.oy = my - ((g.my - g.oy) / g.scale) * ns;
        this.scale = ns;
        this.draw();
        return;
      }
    }
    this.mouse = m;
    const p = this.toWorld(m.x, m.y);
    const g = e.altKey ? 0.001 : grid() / 2;
    const dr = this.drag;

    if (dr?.type === 'pan') {
      this.ox = dr.ox + m.x - dr.mx;
      this.oy = dr.oy + m.y - dr.my;
    } else if (dr?.type === 'item') {
      dr.it.x = snapTo(p.x - dr.dx, g);
      dr.it.y = snapTo(p.y - dr.dy, g);
      if (!e.altKey) this.wallSnap(dr.it);
      dr.moved = true;
    } else if (dr?.type === 'size') {
      const it = dr.it, a = (it.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      const q = { x: snapTo(p.x, g), y: snapTo(p.y, g) }, dx = q.x - dr.fixed.x, dy = q.y - dr.fixed.y;
      const lx = dx * c + dy * s, ly = -dx * s + dy * c;   // the drag in the item's own directions
      const w = Math.max(0.3, Math.abs(lx)), d = Math.max(0.3, Math.abs(ly)), kx = (lx < 0 ? -w : w) / 2, ky = (ly < 0 ? -d : d) / 2;
      Object.assign(it, { w: +w.toFixed(3), d: +d.toFixed(3), x: +(dr.fixed.x + kx * c - ky * s).toFixed(3), y: +(dr.fixed.y + kx * s + ky * c).toFixed(3) });
      if (CATALOG[it.type]?.roof) syncRoof(it);
      dr.moved = true;
    } else if (dr?.type === 'rotate') {
      let deg = (Math.atan2(p.y - dr.it.y, p.x - dr.it.x) * 180) / Math.PI + 90;
      if (!e.altKey) deg = snapTo(deg, 15);
      dr.it.rot = ((deg % 360) + 360) % 360;
      dr.moved = true;
    } else if (dr?.type === 'opening') {
      const near = this.nearestWall(p, 1.0) ?? { wall: this.model.wall(dr.op.wall), pr: projectOnWall(p, this.model.wall(dr.op.wall)) };
      dr.op.wall = near.wall.id;
      dr.op.t = clamp(snapTo(near.pr.sc, g), 0, near.pr.L) / near.pr.L;
      dr.moved = true;
    } else if (dr?.type === 'wall') {
      const dx = snapTo(p.x - dr.start.x, g), dy = snapTo(p.y - dr.start.y, g);
      for (const q of dr.pts) { q.ref.x = q.x + dx; q.ref.y = q.y + dy; }
      dr.moved = true;
    } else if (dr?.type === 'dim') {
      dr.dm.offset = this.dimOffset(dr.dm.a, dr.dm.b, p);
      dr.moved = true;
    } else if (dr?.type === 'corner') {
      const s = this.snap(p, { free: e.altKey });
      dr.xr.x = s.x; dr.yr.y = s.y;
      dr.moved = true;
    } else if (dr?.type === 'endpoint') {
      const s = dr.gridOnly ? { x: snapTo(p.x, g), y: snapTo(p.y, g) } : this.snap(p, { exclude: dr.exclude, free: e.altKey });
      for (const ref of dr.pts) { ref.x = s.x; ref.y = s.y; }
      dr.moved = true;
    }

    const t = this.app.tool;
    this.cursor = t === 'wall' ? this.wallCursor(p, e)
      : t === 'dim' && this.pending.length < 2 ? this.snap(p, { free: e.altKey })
      : t === 'section' ? this.sectionPoint(p, e) : t === 'draw' ? this.shapePoint(p, e) : p;
    if (dr?.moved) this.model.touch(); else this.draw();
    this.app.setStatusCoords(this.cursor);
  }

  onUp(e, cancelled = false) {
    if (e.pointerType === 'pen') { this.penDown = false; this.penTime = performance.now(); }
    if (e.pointerType === 'touch') {
      if (!this.touches.delete(e.pointerId)) return;
      if (this.pinch) {
        // End the gesture only when every finger is up, so a leftover finger does not start a pan.
        if (this.touches.size === 0) this.pinch = null;
        this.down = null;
        return;
      }
    }
    const dr = this.drag;
    const d = this.down;
    this.drag = null;
    this.down = null;
    if (dr?.moved) { this.app.anchorFloors?.(); this.model.commit(); }
    if (d && !cancelled && !d.cancelled && d.tool === this.app.tool) {
      const m = this.eventPos(e);
      const p = this.toWorld(m.x, m.y);
      const moved = Math.hypot(m.x - d.x, m.y - d.y);
      const inProgress = this.wallStart || this.pending.length;
      if (d.roofStart) { if (moved > 14) this.app.roofOver(d.roofStart, this.sitePoint(p, e)); else this.toolClick(p, e); }
      else if (d.tap) { if (moved < 10) this.toolClick(p, e); }
      else if (d.finishDim) this.dimClick(p, e);
      // Press-drag-release draws a segment in one stroke (natural with the Pencil).
      else if (moved > 14 && inProgress && ['wall', 'dim', 'section', 'site', 'draw'].includes(d.tool)) this.toolClick(p, e);
    }
    if (e.pointerType !== 'mouse') this.cursor = null; // no hover, so drop the ghost
    this.draw();
    this.app.toolStateChanged?.();
  }

  // ---- tools ------------------------------------------------------------

  /** Snapped cursor for the wall tool; Shift locks to 45° steps from the start point. */
  wallCursor(p, e) {
    const s = this.snap(p, { free: e.altKey });
    const a = this.wallStart;
    if (a && e.shiftKey) {
      const ang = snapTo(Math.atan2(p.y - a.y, p.x - a.x), Math.PI / 4);
      const len = snapTo(Math.hypot(p.x - a.x, p.y - a.y), grid());
      return { x: a.x + Math.cos(ang) * len, y: a.y + Math.sin(ang) * len, kind: 'grid' };
    }
    return s;
  }

  wallClick(p, e) {
    const s = this.wallCursor(p, e);
    this.landed = false;
    if (!this.wallStart) { this.wallStart = { x: s.x, y: s.y }; this.draw(); return; }
    const a = this.wallStart;
    if (Math.hypot(s.x - a.x, s.y - a.y) < 0.05) return;
    const st = this.model.data.settings;
    // Landing on an existing wall closes the run; otherwise keep chaining.
    const lands = this.model.data.walls.some((w) => projectOnWall(s, w).dist < 1e-3);
    this.model.data.walls.push({ id: uid(), a: { x: a.x, y: a.y }, b: { x: s.x, y: s.y }, thickness: st.wallThickness, height: storeyWallHeight(this.model.data, this.model.level), ...this.app.wallOptions() });
    this.wallStart = lands ? null : { x: s.x, y: s.y };
    this.landed = lands; // the run just closed itself: the next Esc should not also leave the tool
    this.model.commit();
  }

  endChain() {
    if (this.wallStart) { this.wallStart = null; this.draw(); }
  }

  // Dimension tool: two measured points, then a third click sets how far the line sits from them.
  dimOffset(a, b, p) {
    const f = wallFrame({ a, b });
    const off = snapTo((p.x - a.x) * f.n.x + (p.y - a.y) * f.n.y, grid() / 2);
    return Math.abs(off) < 0.15 ? (off < 0 ? -0.15 : 0.15) : off;
  }

  dimClick(p, e) {
    const pts = this.pending;
    if (pts.length < 2) {
      const s = this.snap(p, { free: e.altKey });
      if (pts.length === 1 && Math.hypot(s.x - pts[0].x, s.y - pts[0].y) < 0.05) return;
      pts.push({ x: s.x, y: s.y });
      this.draw();
      return;
    }
    this.model.data.dims.push({ id: uid(), a: pts[0], b: pts[1], offset: this.dimOffset(pts[0], pts[1], p) });
    this.pending = [];
    this.model.commit();
  }

  /** Snapped cursor for the Draw tool; Shift locks to 45° steps from the point before. */
  shapePoint(p, e) {
    const a = this.pending.at(-1), kind = this.app.shape.kind;
    if (e?.shiftKey && a && (kind === 'line' || kind === 'poly')) {
      const ang = snapTo(Math.atan2(p.y - a.y, p.x - a.x), Math.PI / 4), len = snapTo(Math.hypot(p.x - a.x, p.y - a.y), grid());
      return { x: a.x + Math.cos(ang) * len, y: a.y + Math.sin(ang) * len, kind: 'grid' };
    }
    return this.snap(p, { free: e?.altKey });
  }

  /** The shape the Draw tool would make from the points so far and the cursor. */
  shapeFrom(pts, closed = false) {
    const o = this.app.shape, kind = o.kind;
    return { id: uid(), kind, pts: pts.map((q) => ({ x: q.x, y: q.y })), ...(kind === 'poly' && closed ? { closed: true } : {}),
      color: o.color, lw: o.lw, ...(o.dash ? { dash: true } : {}), ...(o.fill && (kind === 'rect' || kind === 'circle' || closed) ? { fill: o.fill } : {}) };
  }

  addShape(s) {
    const lv = this.model.data.levels[this.model.level];
    (lv.shapes ??= []).push(s);
    this.pending = [];
    this.model.commit();
  }

  /** Finish a polyline that is being drawn (Esc, Enter, Done, or another tool). */
  endShape() {
    if (this.app.tool === 'draw' && this.app.shape.kind === 'poly' && this.pending.length >= 2) this.addShape(this.shapeFrom(this.pending));
  }

  shapeClick(p, e) {
    const pts = this.pending, s = this.shapePoint(p, e), q = { x: s.x, y: s.y }, near = (a) => a && Math.hypot(q.x - a.x, q.y - a.y) < Math.max(0.02, this.tol(7));
    if (this.app.shape.kind === 'poly') {
      // A click on the first point closes the outline; a second click on the last point ends it open.
      if (pts.length >= 3 && near(pts[0])) { this.addShape(this.shapeFrom(pts, true)); return; }
      if (near(pts.at(-1)) || (pts.length === 2 && near(pts[0]))) { if (pts.length >= 2) this.addShape(this.shapeFrom(pts)); return; }
      pts.push(q);
      this.draw();
      return;
    }
    if (!pts.length) { pts.push(q); this.draw(); return; }
    if (Math.hypot(q.x - pts[0].x, q.y - pts[0].y) < 0.02) return;
    if (this.app.shape.kind === 'rect' && (Math.abs(q.x - pts[0].x) < 0.02 || Math.abs(q.y - pts[0].y) < 0.02)) return;   // no width or no depth
    this.addShape(this.shapeFrom([pts[0], q]));
  }

  sectionPoint(p, e) {
    const a = this.pending[0];
    if (a && e.shiftKey) {
      const ang = snapTo(Math.atan2(p.y - a.y, p.x - a.x), Math.PI / 4);
      const len = snapTo(Math.hypot(p.x - a.x, p.y - a.y), grid());
      return { x: a.x + Math.cos(ang) * len, y: a.y + Math.sin(ang) * len };
    }
    return { x: snapTo(p.x, grid()), y: snapTo(p.y, grid()) };
  }

  sectionClick(p, e) {
    const s = this.sectionPoint(p, e);
    if (!this.pending.length) { this.pending = [s]; this.draw(); return; }
    const a = this.pending[0];
    if (Math.hypot(s.x - a.x, s.y - a.y) < 0.3) return;
    const used = new Set(this.model.data.sections.map((x) => x.name));
    const name = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((c) => !used.has(c)) ?? 'S' + (used.size + 1);
    const sec = { id: uid(), name, a, b: s };
    this.model.data.sections.push(sec);
    this.pending = [];
    this.model.commit();
    this.app.setTool('select');
    this.app.select({ kind: 'section', id: sec.id });
    this.app.openDrawing('sec:' + sec.id);
  }

  noteClick(p) {
    const note = { id: uid(), x: snapTo(p.x, grid() / 2), y: snapTo(p.y, grid() / 2), text: 'Note', size: 0.25 };
    this.model.data.notes.push(note);
    this.model.commit();
    this.app.setTool('select');
    this.app.select({ kind: 'note', id: note.id });
    this.app.focusProp();
  }

  cancel() {
    this.endShape();
    this.pending = [];
    this.wallStart = null;
    this.drag = null;
    this.draw();
  }

  openingGhost(p) {
    const type = this.app.tool;
    const near = this.nearestWall(p, 0.8);
    if (!near) return null;
    return {
      id: 'ghost', type, wall: near.wall.id, ...OPENING_DEFAULTS[type], ...(type === 'window' ? this.app.windowOptions() : this.app.doorOptions()),
      t: clamp(snapTo(near.pr.sc, grid() / 2), 0, near.pr.L) / near.pr.L,
      ...(type === 'door' ? { swing: near.pr.off >= 0 } : {}),
    };
  }

  placeOpening(p) {
    const g = this.openingGhost(p);
    if (!g) { this.app.flash('Click on a wall to place a ' + this.app.tool); return; }
    const op = { ...g, id: uid() }, wall = this.model.wall(op.wall), L = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y), asked = [op.width, op.height];
    const what = op.type === 'door' ? 'door' : 'window';
    if (op.width > L - 0.05) { this.app.flash(`This wall is ${fmtLen(L)} long: too short for a ${fmtLen(op.width)} ${what}`); return; }
    // Kept clear of the wall's ends, so where it is stored is where it is drawn.
    op.t = Math.min(1 - op.width / 2 / L, Math.max(op.width / 2 / L, op.t));
    const sp = openingSpan(op, wall);
    // Two openings in the same piece of wall, or a bay facing into another room, cannot be built.
    if (this.model.data.openings.some((o) => { const q = o.wall === wall.id && openingSpan(o, wall); return q && q.x0 < sp.x1 - 0.01 && q.x1 > sp.x0 + 0.01; })) { this.app.flash('There is already a door or window here'); return; }
    const side = wallSides(wall, this.app.rooms);
    if (op.style === 'bay' && !side.plus && !side.minus) { this.app.flash('A bay window stands out of the house: put it on an outside wall'); return; }
    // Kept under the top of the wall, so the sizes in the panel are the ones that are built.
    if (op.type === 'window') { op.sill = Math.min(op.sill, Math.max(0, wall.height - 0.5)); op.height = Math.max(0.2, Math.min(op.height, wall.height - op.sill - 0.1)); }
    else op.height = Math.min(op.height, wall.height);
    if (op.height < asked[1] - 0.005) this.app.flash(`Made ${fmtLen(op.height)} high to fit under the top of the wall`);
    this.model.data.openings.push(op);
    this.model.commit();
  }

  /**
   * Furniture brought close to a wall turns its back to it and sits flush against it,
   * which is how most of it is placed. Hold Alt to position freely.
   */
  /** The plan of the storey being edited as a picture, fitted to the drawing whatever the pane shows. */
  async image(w = 1500, h = 1000) {
    const c = this.canvas, keep = [c.width, c.height, this.scale, this.ox, this.oy, this.fitted, this.fitView, this.app.selection];
    this.shot = { w, h }; this.app.selection = null;
    c.width = w * 2; c.height = h * 2;
    this.fit(); this.draw();
    const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
    this.shot = null;
    [c.width, c.height, this.scale, this.ox, this.oy, this.fitted, this.fitView, this.app.selection] = keep;
    this.draw();
    return blob;
  }

  wallSnap(it) {
    const def = CATALOG[it.type];
    if (!def || def.flat || def.roof || def.ceiling || it.z || def.stair) return;
    let best = null;
    for (const w of this.model.data.walls) {
      const f = wallFrame(w);
      if (f.L < 0.05) continue;
      const rx = it.x - w.a.x, ry = it.y - w.a.y;
      const s = rx * f.u.x + ry * f.u.y;
      if (s < 0 || s > f.L) continue;
      const nx = -f.u.y, ny = f.u.x;
      const dn = rx * nx + ry * ny;
      const gap = Math.abs(dn) - w.thickness / 2 - it.d / 2;
      if (gap > 0.15 || Math.abs(dn) < 0.02 || (best && Math.abs(gap) >= Math.abs(best.gap))) continue;
      const side = Math.sign(dn);
      best = { gap, x: w.a.x + f.u.x * s + nx * side * (w.thickness / 2 + it.d / 2), y: w.a.y + f.u.y * s + ny * side * (w.thickness / 2 + it.d / 2), rot: (Math.atan2(-nx * side, ny * side) * 180) / Math.PI };
    }
    if (!best) return;
    it.x = +best.x.toFixed(3); it.y = +best.y.toFixed(3);
    it.rot = (Math.round(best.rot * 100) / 100 + 360) % 360;
  }

  roomAt(p) { return this.app.rooms.find((r) => pointInPoly(p, r.poly)) ?? null; }

  /** What the Site tool would make between two points: one rectangle, or a run of hedge or fence pieces. */
  siteItems(a, b, type = this.app.site.type) {
    const [, , kind, h] = SITE.find((x) => x[0] === type) ?? [], def = CATALOG[type];
    if (!def) return [];
    if (kind === 'area') {
      const w = Math.abs(b.x - a.x), d = Math.abs(b.y - a.y);
      return w < 0.3 || d < 0.3 ? [] : [makeItem(type, (a.x + b.x) / 2, (a.y + b.y) / 2, 0, { w, d })];
    }
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 0.3) return [];
    const n = Math.max(1, Math.round(L / def.w)), len = L / n, rot = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    return Array.from({ length: n }, (_, i) => makeItem(type, a.x + ((b.x - a.x) * (i + 0.5)) / n, a.y + ((b.y - a.y) * (i + 0.5)) / n, rot, { w: len, ...(h ? { h } : {}) }));
  }

  sitePoint(p, e) {
    const g = e?.altKey ? 0.001 : grid() / 2;
    return { x: snapTo(p.x, g), y: snapTo(p.y, g) };
  }

  siteClick(p, e) {
    const type = this.app.site.type, kind = SITE.find((x) => x[0] === type)?.[2];
    if (!CATALOG[type]) return;
    const q = this.sitePoint(p, e), items = this.model.data.items;
    if (kind === 'point') {
      // Each plant is turned a different way, so a row of the same tree does not look stamped.
      items.push(makeItem(type, q.x, q.y, Math.floor(Math.random() * 24) * 15));
      this.model.commit();
      return;
    }
    if (!this.pending.length) { this.pending = [q]; this.draw(); return; }
    const made = this.siteItems(this.pending[0], q);
    if (!made.length) return;
    // Ground goes underneath furniture and planting, but on top of ground laid earlier (a path over a lawn).
    if (kind === 'area') { let at = 0; items.forEach((it, i) => { if (CATALOG[it.type]?.flat) at = i + 1; }); items.splice(at, 0, ...made); }
    else items.push(...made);
    this.pending = [];
    this.model.commit();
  }

  placeItem(p, e) {
    const g = e.altKey ? 0.001 : grid() / 2;
    const roof = this.app.tool === 'roof', stairs = this.app.tool === 'stairs';
    const it = makeItem(this.app.placeType, snapTo(p.x, g), snapTo(p.y, g), roof ? 0 : this.app.placeRot, roof ? this.app.roofOptions() : stairs ? this.app.stairOptions() : {});
    if (!e.altKey) this.wallSnap(it);
    if (CATALOG[it.type].stair) it.h = storeyWallHeight(this.model.data, this.model.level) + SLAB; // reach the floor above
    if (CATALOG[it.type].ceiling) it.z = Math.max(0, +(storeyWallHeight(this.model.data, this.model.level) - it.h).toFixed(2));
    if (CATALOG[it.type].roof && this.app.placeRoof(it, e)) return it;
    this.model.data.items.push(it);
    this.model.commit();
    if (roof || stairs) { this.app.setTool('select'); this.app.select({ kind: 'item', id: it.id }); }
    return it;
  }

  // ---- drawing ----------------------------------------------------------

  draw() {
    const ctx = this.ctx;
    const dpr = this.shot ? 2 : window.devicePixelRatio || 1;
    const W = this.shot?.w ?? this.canvas.clientWidth, H = this.shot?.h ?? this.canvas.clientHeight;
    if (!W || !H) return;
    const d = this.model.data;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, H);
    this.drawGrid(W, H);

    ctx.save();
    ctx.translate(this.ox, this.oy);
    ctx.scale(this.scale, this.scale);
    ctx.lineJoin = 'round';

    // Lawns lie under everything, floors included.
    for (const it of d.items) if (CATALOG[it.type]?.ground) this.drawItem(it);

    // The storey below, greyed, to build over.
    const below = d.levels[this.model.level - 1];
    if (below) {
      ctx.fillStyle = '#d9d6cf';
      for (const w of below.walls) this.pathPoly(wallPolygon(w, below.walls)), ctx.fill();
    }

    // Rooms
    for (const r of this.app.rooms) {
      ctx.beginPath();
      r.poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      // A floor finish tints its room, so it can be told apart on the plan.
      const fin = roomFloor(r, this.model.data.levels[this.model.level].floors);
      ctx.fillStyle = fin ? tint(fin.color ?? FLOORS[fin.finish][1]) : '#efe7d6';
      ctx.fill();
    }

    // Roofs on the storey above: a dashed outline, so the parts already roofed can be seen from here.
    for (const it of d.levels.slice(this.model.level + 1).flatMap((l) => l.items)) {
      if (!CATALOG[it.type]?.roof) continue;
      const e = it.eave ?? 0.45;
      ctx.save();
      ctx.translate(it.x, it.y); ctx.rotate((it.rot * Math.PI) / 180);
      ctx.setLineDash([this.px(7), this.px(5)]); ctx.lineWidth = this.px(1.3); ctx.strokeStyle = '#9a6b52';
      // Where a taller storey stands in the roof's way, the outline stops at its walls, as the roof does.
      const cut = mergeModelRoofs(d).get(it.id), a = it.w / 2 + e, b = it.d / 2 + e;
      const pieces = cut?.blocked ? cut.trim([[[-a, -b, 0.1], [a, -b, 0.1], [a, b, 0.1], [-a, b, 0.1]]]) : [[[-a, -b], [a, -b], [a, b], [-a, b]]];
      for (const f of pieces) { ctx.beginPath(); f.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke(); }
      ctx.restore();
    }

    // Stairs coming up from the storey below: dashed, so the stairwell is planned around.
    for (const it of below?.items ?? []) {
      if (!CATALOG[it.type]?.stair || it.z) continue;
      ctx.save();
      ctx.translate(it.x, it.y);
      ctx.rotate((it.rot * Math.PI) / 180);
      ctx.strokeStyle = '#8a8f98'; ctx.lineWidth = this.px(1.3); ctx.setLineDash([this.px(6), this.px(4)]);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(-it.w / 2, -it.d / 2, it.w, it.d);
      ctx.strokeRect(-it.w / 2, -it.d / 2, it.w, it.d);
      // The stair itself, seen down the opening: its treads, faint, with the walking line to its top.
      ctx.setLineDash([]);
      drawPartsTopDown(ctx, itemParts(it).filter((p) => p.s === 'box'), this.px(1), 0.4);
      const path = stairPath(it), [e, f] = path.slice(-2), k = 0.18, u = Math.hypot(e[0] - f[0], e[1] - f[1]) || 1, ux = (e[0] - f[0]) / u, uy = (e[1] - f[1]) / u;
      ctx.lineWidth = this.px(1.1);
      ctx.beginPath(); path.forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      for (const sd of [-1, 1]) { ctx.moveTo(f[0] + (ux - sd * uy) * k, f[1] + (uy + sd * ux) * k); ctx.lineTo(f[0], f[1]); }
      ctx.stroke();
      ctx.restore();
      // The balustrade round the opening: a solid double line, open where the stair arrives.
      ctx.save();
      ctx.lineCap = 'round';
      for (const [w2, col] of [[4.2, '#30343a'], [1.6, '#ffffff']]) {
        ctx.strokeStyle = col; ctx.lineWidth = this.px(w2);
        ctx.beginPath();
        for (const [p, q] of guardLines(it, d)) { ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Rugs first so walls and furniture sit on top of them.
    for (const it of d.items) if (CATALOG[it.type]?.flat && !CATALOG[it.type].ground) this.drawItem(it);

    // Walls
    ctx.fillStyle = WALL;
    for (const w of d.walls) this.pathPoly(wallPolygon(w, d.walls)), ctx.fill();
    // An outside finish shows as a band of its colour along the faces that look outdoors.
    for (const w of d.walls) {
      const col = FINISHES[w.finish] ? w.outColor ?? FINISHES[w.finish][1] : w.outColor;
      if (!col) continue;
      const f = wallFrame(w), s = wallSides(w, this.app.rooms), off = w.thickness / 2 + this.px(2.5);
      for (const k of [s.plus ? 1 : 0, s.minus ? -1 : 0]) {
        if (!k) continue;
        ctx.beginPath();
        ctx.moveTo(w.a.x + f.n.x * off * k, w.a.y + f.n.y * off * k); ctx.lineTo(w.b.x + f.n.x * off * k, w.b.y + f.n.y * off * k);
        ctx.lineCap = 'round'; ctx.lineWidth = this.px(5); ctx.strokeStyle = '#7d8590'; ctx.stroke();
        ctx.lineWidth = this.px(3.4); ctx.strokeStyle = col; ctx.stroke();
      }
    }
    ctx.lineCap = 'butt';

    drawPrims(ctx, shapePrims(d.shapes), this.px(1));   // under doors and furniture, so a filled shape does not hide them
    for (const op of d.openings) this.drawOpening(op);
    for (const it of d.items) if (!CATALOG[it.type]?.flat) this.drawItem(it);
    // Zoomed far out, names and dimension figures would pile up: keep the lines, drop the text.
    // Zoomed out, text keeps a readable size on screen; zoomed far out it drops away and the lines stay.
    // A room name is shrunk to fit its room, or left out when it cannot, and sits on a pale halo.
    const small = (q) => q.t === 'text' && q.layer !== 'SECTIONS';
    const fitted = [];
    // A dimension on every wall, while there is room on screen to read it.
    const auto = this.scale < 13 ? [] : wallDimPrims(d.walls, this.app.rooms, d.settings.wallDims).filter((q) => q.auto * this.scale > (q.tag ? 110 : 58) && !(q.tag && this.scale < 34));
    for (const q of [...auto, ...annotationPrims(d)]) {
      if (!small(q)) { fitted.push(q); continue; }
      if (this.scale < 9.5) continue;
      if (q.layer === 'DIMENSIONS') { fitted.push({ ...q, h: Math.max(q.h, this.px(10.5)), halo: 'rgba(255,255,255,0.8)' }); continue; }
      let h = Math.max(q.h * this.scale, 10.5);
      const room = this.app.rooms.find((r) => inPoly(q.p, r.poly));
      if (room) {
        ctx.font = `600 ${h}px system-ui, sans-serif`;
        const xs = room.poly.map((v) => v.x);
        const k = ((Math.max(...xs) - Math.min(...xs)) * this.scale - 8) / ctx.measureText(q.text).width;
        if (k < 1) h *= k;
        if (h < 8) continue;
        // Rooms are not all rectangles: shrink further while the name would run over a wall.
        const inside = (hh) => {
          ctx.font = `600 ${hh}px system-ui, sans-serif`;
          const hw = (ctx.measureText(q.text).width / 2 + 3) / this.scale, hv = (hh * 0.6) / this.scale;
          return [[-hw, -hv], [hw, -hv], [-hw, hv], [hw, hv], [-hw, 0], [hw, 0]].every(([x, y]) => inPoly({ x: q.p.x + x, y: q.p.y + y }, room.poly));
        };
        let hh = h;
        while (hh >= 8 && !inside(hh)) hh *= 0.92;
        if (hh >= 8) h = hh;
      }
      fitted.push({ ...q, h: h / this.scale, halo: 'rgba(252,249,241,0.85)' });
    }
    drawPrims(ctx, fitted, this.px(1));

    this.drawSelection();
    this.pills = [];   // size labels of the preview are in screen pixels, so they are drawn after the plan's own scale is undone
    this.drawToolPreview();
    ctx.restore();
    for (const q of this.pills) this.pill(...q);

    this.drawRoomAreas();
    this.drawLabels();
    this.app.planDrawn?.();
  }

  pathPoly(poly) {
    const ctx = this.ctx;
    ctx.beginPath();
    poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
  }

  drawGrid(W, H) {
    const ctx = this.ctx;
    if (this.model.data.settings.gridShow === false) return;
    const ft = units.get() === 'ft', F = 0.3048; // feet-and-inches projects get a grid in feet
    // A grid of the project's own spacing is drawn as it is, doubling while its lines would crowd together.
    let own = units.step();
    while (own && own * this.scale < 7) own *= 2;
    const steps = own ? [own, ft && own < F - 1e-9 && Math.abs(F / own - Math.round(F / own)) < 1e-6 ? F : own * 5] : ft ? (this.scale > 110 ? [F / 2, 5 * F] : this.scale > 28 ? [F, 5 * F] : this.scale > 11 ? [5 * F, 10 * F] : [10 * F, 50 * F])
      : this.scale > 110 ? [0.1, 1] : this.scale > 28 ? [0.5, 1] : this.scale > 11 ? [1, 5] : [5, 10];
    steps.forEach((step, i) => {
      ctx.strokeStyle = i ? 'rgba(60,70,90,0.16)' : 'rgba(60,70,90,0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const x0 = Math.floor(-this.ox / this.scale / step) * step;
      for (let x = x0; x * this.scale + this.ox < W; x += step) {
        const sx = Math.round(x * this.scale + this.ox) + 0.5;
        ctx.moveTo(sx, 0); ctx.lineTo(sx, H);
      }
      const y0 = Math.floor(-this.oy / this.scale / step) * step;
      for (let y = y0; y * this.scale + this.oy < H; y += step) {
        const sy = Math.round(y * this.scale + this.oy) + 0.5;
        ctx.moveTo(0, sy); ctx.lineTo(W, sy);
      }
      ctx.stroke();
    });
  }

  drawOpening(op, alpha = 1) {
    const w = this.model.wall(op.wall);
    if (!w) return;
    const ctx = this.ctx;
    const f = wallFrame(w);
    const sp = openingSpan(op, w);
    const t = w.thickness;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(w.a.x, w.a.y);
    ctx.rotate(f.ang);
    ctx.fillStyle = '#fdfcf9';
    ctx.fillRect(sp.x0, -t / 2 - this.px(0.5), sp.width, t + this.px(1));
    ctx.strokeStyle = WALL;
    ctx.lineWidth = this.px(1.4);
    if (op.type === 'door') {
      const mk = doorMarks(op, sp.x0, sp.x1, t);
      for (const [p, q, kind] of mk.lines) {
        const save = ctx.strokeStyle;
        if (kind === 'pocket') ctx.strokeStyle = '#ffffff';   // inside the dark wall
        ctx.lineWidth = this.px(kind === 'leaf' ? 2.2 : kind === 'thin' ? 1.4 : 1.2);
        ctx.setLineDash(kind === 'dash' || kind === 'pocket' ? [this.px(4), this.px(3)] : []);
        ctx.beginPath(); ctx.moveTo(...p); ctx.lineTo(...q); ctx.stroke();
        ctx.strokeStyle = save;
      }
      ctx.lineWidth = this.px(1);
      ctx.setLineDash([this.px(4), this.px(3)]);
      for (const [cx, cy, r, a0, a1] of mk.arcs) {
        // The short way round from shut to open.
        ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1, ((a1 - a0 + 4 * Math.PI) % (2 * Math.PI)) > Math.PI); ctx.stroke();
      }
      ctx.setLineDash([]);
    } else {
      if (op.style === 'bay') {
        // The bay stands out from the wall on its outdoor side.
        const o = wallSides(w, this.app.rooms).out, i = Math.min(BAY, sp.width / 4), y0 = (o * t) / 2, y1 = o * (t / 2 + BAY);
        ctx.beginPath();
        ctx.moveTo(sp.x0, y0); ctx.lineTo(sp.x0 + i, y1); ctx.lineTo(sp.x1 - i, y1); ctx.lineTo(sp.x1, y0);
        ctx.fillStyle = '#d8ecf5'; ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = '#d8ecf5';
      ctx.fillRect(sp.x0, -t / 2, sp.width, t);
      ctx.strokeRect(sp.x0, -t / 2, sp.width, t);
      ctx.beginPath();
      const marks = windowMarks(op.style, sp.x0, sp.x1, t, op.style && op.style !== 'bay' && op.style !== 'picture' ? wallSides(w, this.app.rooms).out : 1);
      for (const [p, q] of marks) { ctx.moveTo(...p); ctx.lineTo(...q); }
      ctx.stroke();
    }
    ctx.restore();
  }

  drawItem(it, alpha = 1) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(it.x, it.y);
    ctx.rotate((it.rot * Math.PI) / 180);
    const def = CATALOG[it.type];
    if (def.roof) {
      // Roof plan: eaves, ridge and hips over a light wash so what is underneath stays readable.
      const r = roofLines(def.roof, it.w, it.d, it.eave, it.pitch, it.ends);
      // Merged with the roofs it overlaps: only the edges that show, and the valleys between them.
      const cut = mergeModelRoofs(this.model.data).get(it.id);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      r.eave.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = 'rgba(138, 81, 64, 0.16)';
      if (cut?.merged) {
        // The wash covers only the part of the roof that shows, so merged roofs read as one.
        const eave = new Path2D();
        ctx.save(); ctx.clip();   // seams between the pieces would show as hairlines without a small overlap
        for (const f of cut.faces) { f.forEach(([x, y], i) => (i ? eave.lineTo(x, y) : eave.moveTo(x, y))); eave.closePath(); }
        ctx.fill(eave, 'nonzero');
        ctx.restore();
        ctx.beginPath();
      } else ctx.fill();
      ctx.strokeStyle = '#7a4335';
      ctx.lineWidth = this.px(1.6);
      if (!cut?.merged) ctx.stroke();
      ctx.beginPath();
      for (const [p, q] of cut?.merged ? cut.lines : r.lines) { ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); }
      if (def.roof === 'shed') { // arrow pointing up the slope
        const k = Math.min(it.w, it.d) * 0.12; ctx.moveTo(-it.w / 4, 0); ctx.lineTo(it.w / 4, 0); ctx.moveTo(it.w / 4 - k, -k * 0.6); ctx.lineTo(it.w / 4, 0); ctx.lineTo(it.w / 4 - k, k * 0.6);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.restore();
      return;
    }
    if (def.hole) {
      // A floor opening: dashed outline with a cross, the usual sign for a void.
      const hw = it.w / 2, hd = it.d / 2;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(-hw, -hd, it.w, it.d);
      ctx.strokeStyle = '#6b7280';
      ctx.lineWidth = this.px(1.2);
      ctx.setLineDash([this.px(6), this.px(4)]);
      ctx.beginPath();
      ctx.rect(-hw, -hd, it.w, it.d);
      ctx.moveTo(-hw, -hd); ctx.lineTo(hw, hd); ctx.moveTo(hw, -hd); ctx.lineTo(-hw, hd);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.restore();
      return;
    }
    const img = def.model && modelImage(def.model, 'plan', () => this.draw());
    if (img && img.complete && img.naturalWidth) {
      ctx.globalAlpha = alpha;
      ctx.drawImage(def.outline ? outlinedPicture(img) : img, -it.w / 2, -it.d / 2, it.w, it.d);
      ctx.globalAlpha = 1;
    } else drawPartsTopDown(ctx, itemParts(it), this.px(1), alpha);
    if (/fence/i.test(it.type) && SITE.some((x) => x[0] === it.type)) {
      // A fence seen from above is a hair's breadth: drawn as a line with its posts, so it reads on the plan.
      const hw = it.w / 2, k = Math.max(this.px(2), 0.05);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ctx.fillStyle = '#6b6f76';
      ctx.lineWidth = this.px(1.6);
      ctx.beginPath(); ctx.moveTo(-hw, 0); ctx.lineTo(hw, 0); ctx.stroke();
      for (const x of [-hw, hw]) ctx.fillRect(x - k, -k, 2 * k, 2 * k);
      ctx.globalAlpha = 1;
    }
    if (def.stair) {
      // Walking line with an arrow at the top.
      const path = stairPath(it), [e, f] = path.slice(-2), k = 0.18, u = Math.hypot(e[0] - f[0], e[1] - f[1]) || 1;
      const ux = (e[0] - f[0]) / u, uy = (e[1] - f[1]) / u;
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#30343a';
      ctx.lineWidth = this.px(1.5);
      ctx.beginPath();
      path.forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.moveTo(f[0] + (ux - uy) * k, f[1] + (uy + ux) * k); ctx.lineTo(f[0], f[1]); ctx.lineTo(f[0] + (ux + uy) * k, f[1] + (uy - ux) * k);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  drawSelection() {
    const sel = this.app.selection;
    if (!sel) return;
    const ctx = this.ctx;
    ctx.strokeStyle = ACCENT;
    ctx.fillStyle = '#fff';
    ctx.lineWidth = this.px(2);
    const handle = (p) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, this.px(5.5), 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    };
    if (sel.kind === 'wall') {
      const w = this.model.wall(sel.id);
      if (!w) return;
      this.pathPoly(wallPolygon(w, this.model.data.walls));
      ctx.fillStyle = 'rgba(47,125,246,0.35)';
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff';
      handle(w.a); handle(w.b);
    } else if (sel.kind === 'opening') {
      const op = this.model.opening(sel.id);
      const w = op && this.model.wall(op.wall);
      if (!w) return;
      const sp = openingSpan(op, w);
      ctx.save();
      ctx.translate(w.a.x, w.a.y);
      ctx.rotate(wallFrame(w).ang);
      ctx.fillStyle = 'rgba(47,125,246,0.25)';
      const m = this.px(3);
      ctx.fillRect(sp.x0 - m, -w.thickness / 2 - m, sp.width + 2 * m, w.thickness + 2 * m);
      ctx.strokeRect(sp.x0 - m, -w.thickness / 2 - m, sp.width + 2 * m, w.thickness + 2 * m);
      ctx.restore();
    } else if (sel.kind === 'note') {
      const n = this.model.find('note', sel.id);
      if (!n) return;
      const b = this.noteBox(n);
      ctx.setLineDash([this.px(5), this.px(4)]);
      ctx.strokeRect(n.x - b.hw, n.y - b.hh, b.hw * 2, b.hh * 2);
      ctx.setLineDash([]);
    } else if (sel.kind === 'dim') {
      const m = this.model.find('dim', sel.id);
      if (!m) return;
      const g = dimGeometry(m);
      ctx.lineWidth = this.px(3);
      ctx.beginPath(); ctx.moveTo(g.A.x, g.A.y); ctx.lineTo(g.B.x, g.B.y); ctx.stroke();
      ctx.lineWidth = this.px(2);
      handle(m.a); handle(m.b);
    } else if (sel.kind === 'shape') {
      const s = this.model.find('shape', sel.id);
      if (!s) return;
      drawPrims(ctx, shapePrims([{ ...s, color: ACCENT, fill: undefined, dash: false, lw: (s.lw ?? 1.5) + 1.5 }]), this.px(1));
      ctx.strokeStyle = ACCENT; ctx.fillStyle = '#fff'; ctx.lineWidth = this.px(2);
      for (const q of s.kind === 'rect' ? [s.pts[0], { x: s.pts[1].x, y: s.pts[0].y }, s.pts[1], { x: s.pts[0].x, y: s.pts[1].y }] : s.pts) handle(q);
    } else if (sel.kind === 'section') {
      const s = this.model.find('section', sel.id);
      if (!s) return;
      ctx.lineWidth = this.px(3);
      ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
      ctx.lineWidth = this.px(2);
      handle(s.a); handle(s.b);
    } else if (sel.kind === 'item') {
      const it = this.model.item(sel.id);
      if (!it) return;
      ctx.save();
      ctx.translate(it.x, it.y);
      ctx.rotate((it.rot * Math.PI) / 180);
      const m = this.px(4);
      ctx.setLineDash([this.px(5), this.px(4)]);
      ctx.strokeRect(-it.w / 2 - m, -it.d / 2 - m, it.w + 2 * m, it.d + 2 * m);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(0, -it.d / 2 - m); ctx.lineTo(0, -it.d / 2 - this.px(22));
      ctx.stroke();
      ctx.restore();
      handle(this.rotateHandle(it));
      for (const q of this.sizeHandles(it)) handle(q);
    }
  }

  drawToolPreview() {
    const ctx = this.ctx;
    const app = this.app;
    const c = this.cursor;
    if (!c) {
      // With touch or Pencil there is no hover, so keep the points placed so far visible.
      const pts = app.tool === 'wall' && this.wallStart ? [this.wallStart] : this.pending;
      ctx.fillStyle = ACCENT;
      for (const q of pts) { ctx.beginPath(); ctx.arc(q.x, q.y, this.px(6), 0, Math.PI * 2); ctx.fill(); }
      if (app.tool === 'dim' && pts.length === 2) drawPrims(ctx, [{ t: 'line', a: pts[0], b: pts[1], ink: ACCENT, lw: 1.5, dash: [5, 4] }], this.px(1));
      if (app.tool === 'draw' && pts.length > 1) drawPrims(ctx, shapePrims([{ ...this.shapeFrom(pts), color: ACCENT }]), this.px(1));
      return;
    }
    if (this.drag) return;
    if (app.tool === 'wall') {
      const st = this.model.data.settings;
      if (this.wallStart && Math.hypot(c.x - this.wallStart.x, c.y - this.wallStart.y) > 0.01) {
        const ghost = { id: 'ghost', a: this.wallStart, b: c, thickness: st.wallThickness };
        this.pathPoly(wallPolygon(ghost, []));
        ctx.fillStyle = 'rgba(47,125,246,0.45)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(c.x, c.y, this.px(c.kind === 'end' ? 7 : 4.5), 0, Math.PI * 2);
      ctx.fillStyle = c.kind === 'grid' || c.kind === 'free' ? ACCENT : '#f08a24';
      ctx.fill();
    } else if (app.tool === 'door' || app.tool === 'window') {
      const g = this.openingGhost(c);
      if (g) {
        // Temporarily resolve the ghost against its wall without touching the model.
        this.drawOpening(g, 0.75);
      }
    } else if (app.tool === 'draw') {
      const pts = this.pending, kind = app.shape.kind, a = pts.at(-1);
      if (pts.length) {
        const ghost = this.shapeFrom(kind === 'poly' ? [...pts, c] : [pts[0], c]);
        drawPrims(ctx, shapePrims([{ ...ghost, color: ACCENT, fill: ghost.fill ? 'rgba(0,160,209,0.15)' : undefined }]), this.px(1));
        const L = Math.hypot(c.x - a.x, c.y - a.y);
        if (L > 0.01) this.pills.push([kind === 'rect' ? fmtDims(Math.abs(c.x - a.x), Math.abs(c.y - a.y)) : kind === 'circle' ? `radius ${fmtLen(L)}` : fmtLen(L), { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 - this.px(18) }, { bg: ACCENT }]);
      }
      for (const q of [...pts, c]) {
        ctx.beginPath(); ctx.arc(q.x, q.y, this.px(q === c ? 4.5 : 3.5), 0, Math.PI * 2);
        ctx.fillStyle = q === c && (c.kind === 'end' || c.kind === 'wall') ? '#f08a24' : ACCENT;
        ctx.fill();
      }
    } else if (app.tool === 'dim' || app.tool === 'section') {
      const pts = this.pending;
      let prims = [];
      if (app.tool === 'dim' && pts.length === 2) prims = annotationPrims({ dims: [{ a: pts[0], b: pts[1], offset: this.dimOffset(pts[0], pts[1], c) }] });
      else if (pts.length === 1 && Math.hypot(c.x - pts[0].x, c.y - pts[0].y) > 0.05) {
        prims = app.tool === 'dim'
          ? [{ t: 'line', a: pts[0], b: c, ink: ACCENT, lw: 1.5, dash: [5, 4] }]
          : annotationPrims({ sections: [{ name: '', a: pts[0], b: c }] });
      }
      drawPrims(ctx, prims, this.px(1));
      for (const q of [...pts, ...(pts.length < 2 ? [c] : [])]) {
        ctx.beginPath(); ctx.arc(q.x, q.y, this.px(4.5), 0, Math.PI * 2);
        ctx.fillStyle = c.kind === 'end' || c.kind === 'wall' ? '#f08a24' : ACCENT;
        ctx.fill();
      }
    } else if (app.tool === 'roof' && this.down?.roofStart && this.mouse && Math.hypot(this.mouse.x - this.down.x, this.mouse.y - this.down.y) > 14) {
      // Dragging out a roof over part of the plan.
      const a = this.down.roofStart, q = this.sitePoint(c), it = app.roofFor(a, q);
      if (it) { this.drawItem(it, 0.6); this.pills.push([`${fmtLen(Math.abs(q.x - a.x))} × ${fmtLen(Math.abs(q.y - a.y))}`, { x: q.x, y: q.y - this.px(22) }]); }
    } else if (app.tool === 'roof' && app.model.data.levels.some((l) => l.walls.length)) {
      // What a click here would do: the roof under the cursor is outlined (it would change shape).
      const at = app.roofAt(c);
      if (at) {
        const o = at.roof, e = o.eave ?? 0.45;
        ctx.save(); ctx.translate(o.x, o.y); ctx.rotate((o.rot * Math.PI) / 180);
        ctx.fillStyle = 'rgba(0,160,209,0.12)'; ctx.strokeStyle = ACCENT; ctx.lineWidth = this.px(2);
        ctx.fillRect(-o.w / 2 - e, -o.d / 2 - e, o.w + 2 * e, o.d + 2 * e); ctx.strokeRect(-o.w / 2 - e, -o.d / 2 - e, o.w + 2 * e, o.d + 2 * e);
        ctx.restore();
      }
    } else if (app.tool === 'place' || app.tool === 'roof' || app.tool === 'stairs') {
      const it = makeItem(app.placeType, snapTo(c.x, grid() / 2), snapTo(c.y, grid() / 2), app.tool === 'roof' ? 0 : app.placeRot, app.tool === 'roof' ? app.roofOptions() : app.tool === 'stairs' ? app.stairOptions() : {});
      this.wallSnap(it);
      this.drawItem(it, 0.6);
    } else if (app.tool === 'floor') {
      // The room under the cursor previews the finish it would take.
      const r = this.roomAt(c), F = FLOORS[app.floor.finish];
      if (r && F) {
        ctx.beginPath(); r.poly.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath();
        ctx.globalAlpha = 0.55; ctx.fillStyle = app.floor.color ?? F[1]; ctx.fill(); ctx.globalAlpha = 1;
      }
    } else if (app.tool === 'site' && CATALOG[app.site.type]) {
      const q = this.sitePoint(c), from = this.pending[0];
      if (from) {
        const made = this.siteItems(from, q);
        for (const it of made) this.drawItem(it, 0.6);
        const kind = SITE.find((x) => x[0] === app.site.type)?.[2];
        if (made.length) this.pills.push([kind === 'area' ? `${fmtLen(Math.abs(q.x - from.x))} × ${fmtLen(Math.abs(q.y - from.y))}` : fmtLen(Math.hypot(q.x - from.x, q.y - from.y)), { x: q.x, y: q.y - this.px(22) }]);
      } else if (SITE.find((x) => x[0] === app.site.type)?.[2] === 'point') this.drawItem(makeItem(app.site.type, q.x, q.y, 0), 0.6);
      ctx.beginPath(); ctx.arc(q.x, q.y, this.px(4), 0, Math.PI * 2);
      ctx.fillStyle = ACCENT; ctx.fill();
    }
  }

  pill(text, p, { color = '#fff', bg = 'rgba(40,46,56,0.88)', size = 11 } = {}) {
    const ctx = this.ctx;
    const s = this.toScreen(p);
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    const w = ctx.measureText(text).width + 10;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(s.x - w / 2, s.y - size / 2 - 4, w, size + 8, 4);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, s.x, s.y + 0.5);
  }

  /** Room areas, drawn on top: under the room's name when it has one, otherwise on a clear patch of floor. */
  drawRoomAreas() {
    const d = this.model.data;
    if (this.scale < 14) return;
    const busy = (q) => d.items.some((it) => !CATALOG[it.type]?.flat && Math.abs(q.x - it.x) < Math.max(it.w, it.d) / 2 + this.px(26) && Math.abs(q.y - it.y) < Math.max(it.w, it.d) / 2 + this.px(10));
    for (const r of this.app.rooms) {
      const name = d.notes.find((n) => inPoly(n, r.poly));
      const xs = r.poly.map((q) => q.x), ys = r.poly.map((q) => q.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      if ((x1 - x0) * this.scale < 64 || (y1 - y0) * this.scale < 44) continue;
      let at;
      if (name) at = { x: name.x, y: name.y + Math.max(name.size, this.px(10.5)) * 0.6 + this.px(12) };
      else {
        const c = polygonCentroid(r.poly), dx = (x1 - x0) / 4, dy = (y1 - y0) / 4;
        at = [c, { x: c.x, y: c.y - dy }, { x: c.x, y: c.y + dy }, { x: c.x - dx, y: c.y }, { x: c.x + dx, y: c.y }, { x: c.x - dx, y: c.y - dy }, { x: c.x + dx, y: c.y + dy }]
          .find((q) => inPoly(q, r.poly) && !busy(q));
        if (!at) continue; // no clear floor: the area is still in the summary
      }
      if (!inPoly({ x: at.x, y: at.y + this.px(8) }, r.poly)) continue; // would land on a wall
      this.pill(fmtArea(r.area), at, { bg: 'rgba(255,253,247,0.92)', color: '#6b5a36', size: 11 });
    }
  }

  drawLabels() {
    const d = this.model.data;
    const ctx = this.ctx;
    // Wall lengths
    const sel = this.app.selection;
    for (const w of d.walls) {
      const selected = sel?.kind === 'wall' && sel.id === w.id;
      if (!selected) continue;
      const f = wallFrame(w);
      if (f.L * this.scale < 46) continue;
      const off = w.thickness / 2 + this.px(13);
      const mid = { x: (w.a.x + w.b.x) / 2 - f.n.x * off, y: (w.a.y + w.b.y) / 2 - f.n.y * off };
      this.pill(fmtLen(f.L), mid, selected ? { bg: ACCENT } : { bg: 'rgba(247,245,240,0.85)', color: '#5b6370', size: 10 });
    }
    // Live length while drawing
    if (this.app.tool === 'wall' && this.wallStart && this.cursor) {
      const a = this.wallStart, c = this.cursor;
      const L = Math.hypot(c.x - a.x, c.y - a.y);
      if (L > 0.01) {
        const deg = Math.round((Math.atan2(-(c.y - a.y), c.x - a.x) * 180) / Math.PI);
        this.pill(`${fmtLen(L)}  ·  ${((deg % 360) + 360) % 360}°`, { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 - this.px(18) }, { bg: ACCENT });
      }
    }
  }
}

function inPoly(n, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > n.y) !== (b.y > n.y) && n.x < ((b.x - a.x) * (n.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
