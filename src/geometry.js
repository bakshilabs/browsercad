import { fmtLen } from './units.js';
// Plan geometry helpers. All coordinates are metres; plan space is x right, y down.

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const same = (p, q, e = 1e-3) => Math.abs(p.x - q.x) < e && Math.abs(p.y - q.y) < e;
export const snapTo = (v, step) => Math.round(v / step) * step;

/** Length, unit direction, unit normal and angle of a wall. */
export function wallFrame(w) {
  const dx = w.b.x - w.a.x;
  const dy = w.b.y - w.a.y;
  const L = Math.hypot(dx, dy) || 1e-9;
  return { L, u: { x: dx / L, y: dy / L }, n: { x: -dy / L, y: dx / L }, ang: Math.atan2(dy, dx) };
}

/** Project a point onto a wall: s = distance along, off = signed distance across. */
export function projectOnWall(p, w) {
  const f = wallFrame(w);
  const rx = p.x - w.a.x;
  const ry = p.y - w.a.y;
  const s = rx * f.u.x + ry * f.u.y;
  const off = rx * f.n.x + ry * f.n.y;
  const sc = clamp(s, 0, f.L);
  const point = { x: w.a.x + f.u.x * sc, y: w.a.y + f.u.y * sc };
  return { s, sc, off, point, dist: Math.hypot(p.x - point.x, p.y - point.y), L: f.L };
}

/**
 * How far each end of a wall is extended so corners close up.
 * Only ends that meet another wall's endpoint are extended.
 */
export function wallExtensions(w, walls) {
  const ext = [0, 0];
  [w.a, w.b].forEach((p, i) => {
    for (const o of walls) {
      if (o.id === w.id) continue;
      if (same(p, o.a) || same(p, o.b)) ext[i] = Math.max(ext[i], o.thickness / 2);
    }
  });
  return ext;
}

/** The four plan corners of a wall, including corner extensions. */
export function wallPolygon(w, walls) {
  const f = wallFrame(w);
  const [ea, eb] = wallExtensions(w, walls);
  const h = w.thickness / 2;
  const ax = w.a.x - f.u.x * ea, ay = w.a.y - f.u.y * ea;
  const bx = w.b.x + f.u.x * eb, by = w.b.y + f.u.y * eb;
  return [
    { x: ax + f.n.x * h, y: ay + f.n.y * h },
    { x: bx + f.n.x * h, y: by + f.n.y * h },
    { x: bx - f.n.x * h, y: by - f.n.y * h },
    { x: ax - f.n.x * h, y: ay - f.n.y * h },
  ];
}

/** Where an opening sits along its wall, clamped so it always fits. */
export function openingSpan(op, wall) {
  const { L } = wallFrame(wall);
  const margin = 0.05;
  const width = Math.max(0.2, Math.min(op.width, L - 2 * margin));
  const half = width / 2;
  const c = clamp(op.t * L, half + margin, Math.max(half + margin, L - half - margin));
  return { c, x0: c - half, x1: c + half, width, L };
}

export function polygonArea(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export function polygonCentroid(poly) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const k = p.x * q.y - q.x * p.y;
    a += k; cx += (p.x + q.x) * k; cy += (p.y + q.y) * k;
  }
  if (Math.abs(a) < 1e-9) return poly[0];
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

/**
 * Detect rooms: the enclosed faces of the planar graph formed by wall centrelines.
 * Walls are split where they cross or where another wall ends on them (T-junctions).
 * Returns [{ poly: [{x,y}], area }].
 */
export function findRooms(walls) {
  const key = (p) => Math.round(p.x * 1000) + ',' + Math.round(p.y * 1000);
  const nodes = new Map(); // key -> { p, nbrs:Set<key> }
  const node = (p) => {
    const k = key(p);
    if (!nodes.has(k)) nodes.set(k, { p: { x: p.x, y: p.y }, nbrs: new Set() });
    return k;
  };

  for (const w of walls) {
    const f = wallFrame(w);
    if (f.L < 1e-3) continue;
    const ts = [0, 1];
    for (const o of walls) {
      if (o === w) continue;
      for (const p of [o.a, o.b]) {
        const pr = projectOnWall(p, w);
        if (pr.dist < 2e-3 && pr.s > 1e-3 && pr.s < f.L - 1e-3) ts.push(pr.s / f.L);
      }
      // Proper crossing
      const d1x = w.b.x - w.a.x, d1y = w.b.y - w.a.y;
      const d2x = o.b.x - o.a.x, d2y = o.b.y - o.a.y;
      const den = d1x * d2y - d1y * d2x;
      if (Math.abs(den) > 1e-9) {
        const ex = o.a.x - w.a.x, ey = o.a.y - w.a.y;
        const t = (ex * d2y - ey * d2x) / den;
        const s = (ex * d1y - ey * d1x) / den;
        if (t > 1e-6 && t < 1 - 1e-6 && s > 1e-6 && s < 1 - 1e-6) ts.push(t);
      }
    }
    ts.sort((a, b) => a - b);
    let prev = null;
    for (const t of ts) {
      const k = node({ x: w.a.x + (w.b.x - w.a.x) * t, y: w.a.y + (w.b.y - w.a.y) * t });
      if (prev !== null && prev !== k) {
        nodes.get(prev).nbrs.add(k);
        nodes.get(k).nbrs.add(prev);
      }
      prev = k;
    }
  }

  // Remove dangling stubs so they do not put spikes into room outlines.
  let pruned = true;
  while (pruned) {
    pruned = false;
    for (const [k, n] of nodes) {
      if (n.nbrs.size <= 1) {
        for (const m of n.nbrs) nodes.get(m).nbrs.delete(k);
        nodes.delete(k);
        pruned = true;
      }
    }
  }

  const sorted = new Map();
  for (const [k, n] of nodes) {
    const arr = [...n.nbrs];
    arr.sort((a, b) => {
      const pa = nodes.get(a).p, pb = nodes.get(b).p;
      return Math.atan2(pa.y - n.p.y, pa.x - n.p.x) - Math.atan2(pb.y - n.p.y, pb.x - n.p.x);
    });
    sorted.set(k, arr);
  }

  const visited = new Set();
  const rooms = [];
  for (const [k0, arr0] of sorted) {
    for (const k1 of arr0) {
      if (visited.has(k0 + '>' + k1)) continue;
      const poly = [];
      let a = k0, b = k1, guard = 0;
      while (!visited.has(a + '>' + b) && guard++ < 10000) {
        visited.add(a + '>' + b);
        poly.push(nodes.get(a).p);
        const nb = sorted.get(b);
        const i = nb.indexOf(a);
        const next = nb[(i - 1 + nb.length) % nb.length];
        a = b; b = next;
      }
      const area = polygonArea(poly);
      // Enclosed faces come out with positive area; the unbounded outer face is negative.
      if (area > 0.05 && poly.length >= 3) rooms.push({ poly, area });
    }
  }
  return rooms;
}

/** Lines and label placement for a linear dimension { a, b, offset }. */
export function dimGeometry(dm) {
  const f = wallFrame(dm);
  const s = dm.offset >= 0 ? 1 : -1;
  const at = (p, k) => ({ x: p.x + f.n.x * k, y: p.y + f.n.y * k });
  const A = at(dm.a, dm.offset), B = at(dm.b, dm.offset);
  const tick = (p) => {
    const tx = (f.u.x + f.n.x) * 0.06, ty = (f.u.y + f.n.y) * 0.06;
    return [{ x: p.x - tx, y: p.y - ty }, { x: p.x + tx, y: p.y + ty }];
  };
  // Keep the label upright and on the upper side of the dimension line.
  let rot = f.ang;
  // (An upright dimension reads from the right-hand side of the sheet, bottom to top.)
  if (rot >= Math.PI / 2 - 1e-6) rot -= Math.PI;
  if (rot < -Math.PI / 2 - 1e-6) rot += Math.PI;
  const mid = { x: (A.x + B.x) / 2 + Math.sin(rot) * 0.14, y: (A.y + B.y) / 2 - Math.cos(rot) * 0.14 };
  return {
    A, B,
    lines: [[at(dm.a, s * 0.06), at(A, s * 0.1)], [at(dm.b, s * 0.06), at(B, s * 0.1)], [A, B]],
    ticks: [tick(A), tick(B)],
    text: { p: mid, rot, text: fmtLen(f.L, { unit: false }) },
  };
}

/** View direction of a section line: you look to the left of a→b... seen so that a is on the left of the drawing. */
export function sectionView(sec) {
  const f = wallFrame(sec);
  return { r: f.u, v: { x: f.u.y, y: -f.u.x }, L: f.L };
}

export function distToSegment(p, a, b) {
  return projectOnWall(p, { a, b }).dist;
}

export function pointInPoly(p, poly) {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on;
  }
  return on;
}

/**
 * Which faces of a wall look outdoors, given the rooms of its storey: `plus` is the face on the
 * side of the wall's normal, `minus` the other. `out` is +1 or -1 for the outdoor side of a wall
 * with a room on exactly one side (+1 when it cannot be told).
 */
export function wallSides(w, rooms) {
  const f = wallFrame(w), m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }, k = w.thickness / 2 + 0.12;
  const room = (s) => rooms.some((r) => pointInPoly({ x: m.x + f.n.x * k * s, y: m.y + f.n.y * k * s }, r.poly));
  const plus = !room(1), minus = !room(-1);
  return { plus, minus, out: minus && !plus ? -1 : 1 };
}

/** The floor finish mark that lies in a room, if any (the last one laid wins). */
export function roomFloor(room, floors) {
  return (floors ?? []).findLast((f) => pointInPoly(f, room.poly)) ?? null;
}

/** A point that is certainly inside a polygon: its centroid, or failing that (an L-shaped room) the middle of one of its corners. */
export function pointInside(poly) {
  const c = polygonCentroid(poly);
  if (pointInPoly(c, poly)) return c;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], d = poly[(i + 2) % poly.length], q = { x: (a.x + b.x + d.x) / 3, y: (a.y + b.y + d.y) / 3 };
    if (pointInPoly(q, poly)) return q;
  }
  return c;
}
