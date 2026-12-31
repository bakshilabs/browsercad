// Merging roofs: where roofs overlap, each is trimmed to the part that lies above the others, and
// the lines where they meet (the valleys) are found. A roof is treated as the solid under its
// slopes, which is convex for every shape here except the butterfly (handled as two halves).
import { CATALOG, roofShape, EAVE } from './catalog.js';
import { levelElevation } from './model.js';

const EPS = 1e-3;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Newell's method: a normal whose length is twice the polygon's area.
function newell(poly) {
  const n = [0, 0, 0];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    n[0] += (p[1] - q[1]) * (p[2] + q[2]); n[1] += (p[2] - q[2]) * (p[0] + q[0]); n[2] += (p[0] - q[0]) * (p[1] + q[1]);
  }
  return n;
}
const area = (poly) => (poly.length < 3 ? 0 : Math.hypot(...newell(poly)) / 2);

/** The plane of a polygon as { n, d }, with n a unit vector pointing upwards: points below it have n·p < d. */
function planeOf(poly) {
  let n = newell(poly);
  const len = Math.hypot(...n) || 1;
  n = n.map((v) => v / len);
  if (n[2] < 0) n = n.map((v) => -v);
  return { n, d: dot(n, poly[0]) };
}

/** The part of a convex polygon on one side of a plane: n·p <= d (side -1) or n·p >= d (side 1). */
function clip(poly, n, d, side) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const sp = (dot(n, p) - d) * side, sq = (dot(n, q) - d) * side;
    if (sp >= 0) out.push(p);
    if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) out.push(lerp(p, q, sp / (sp - sq)));
  }
  return out;
}

/** A convex polygon with the part inside a convex solid cut away: a few convex pieces. */
function polyMinus(poly, planes) {
  let rest = poly;
  const out = [];
  for (const { n, d } of planes) {
    const o = clip(rest, n, d - EPS, 1);
    if (area(o) > 1e-5) out.push(o);
    rest = clip(rest, n, d - EPS, -1);
    if (area(rest) < 1e-5) return [poly];   // nothing of it is inside: leave it whole
  }
  return out;
}

/** A segment with the part inside a convex solid cut away: none, one or two pieces. */
function segMinus([a, b], planes) {
  let t0 = 0, t1 = 1;
  for (const { n, d } of planes) {
    const sa = dot(n, a) - (d - EPS), sb = dot(n, b) - (d - EPS);
    if (sa > 0 && sb > 0) return [[a, b]];
    if (sa > 0) t0 = Math.max(t0, sa / (sa - sb));
    else if (sb > 0) t1 = Math.min(t1, sa / (sa - sb));
    if (t1 - t0 < 1e-9) return [[a, b]];
  }
  const L = Math.hypot(...sub(b, a)), out = [];
  if (t0 * L > 2 * EPS) out.push([a, lerp(a, b, t0)]);
  if ((1 - t1) * L > 2 * EPS) out.push([lerp(a, b, t1), b]);
  return out;
}

/** Where polygon fa crosses the plane of polygon fb, kept to the part inside fb: a segment or null. */
function crease(fa, fb, pb) {
  const pts = [];
  for (let i = 0; i < fa.length; i++) {
    const p = fa[i], q = fa[(i + 1) % fa.length], sp = dot(pb.n, p) - pb.d, sq = dot(pb.n, q) - pb.d;
    if (Math.abs(sp) < 1e-7) pts.push(p);
    else if ((sp > 0 && sq < -1e-7) || (sp < 0 && sq > 1e-7)) pts.push(lerp(p, q, sp / (sp - sq)));
  }
  if (pts.length < 2) return null;
  // The two points furthest apart (a vertex on the plane can turn up twice).
  let a = pts[0], b = pts[1], far = 0;
  for (const p of pts) for (const q of pts) { const L = Math.hypot(...sub(q, p)); if (L > far) { far = L; a = p; b = q; } }
  if (far < 2 * EPS) return null;
  // Clip to fb, edge by edge, in fb's own plane.
  const c = fb.reduce((s, p) => [s[0] + p[0] / fb.length, s[1] + p[1] / fb.length, s[2] + p[2] / fb.length], [0, 0, 0]);
  let t0 = 0, t1 = 1;
  for (let i = 0; i < fb.length; i++) {
    const e0 = fb[i], e1 = fb[(i + 1) % fb.length];
    let m = cross(pb.n, sub(e1, e0));
    if (dot(m, sub(c, e0)) < 0) m = m.map((v) => -v);
    const sa = dot(m, sub(a, e0)), sb = dot(m, sub(b, e0));
    if (sa < -1e-7 && sb < -1e-7) return null;
    if (sa < 0) t0 = Math.max(t0, sa / (sa - sb));
    else if (sb < 0) t1 = Math.min(t1, sa / (sa - sb));
  }
  if ((t1 - t0) * far < 2 * EPS) return null;
  return [lerp(a, b, t0), lerp(a, b, t1)];
}

/** A roof in world coordinates (x, y on plan, z up): surfaces, infill walls, its solid and its bounds. */
function world(it, base) {
  const kind = CATALOG[it.type].roof, shape = roofShape(kind, it.w, it.d, it.pitch, it.eave ?? EAVE);
  const a = (it.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  const W = ([x, y, h]) => [it.x + x * cs - y * sn, it.y + x * sn + y * cs, base + (h ?? 0)];
  const L = ([X, Y, Z]) => [(X - it.x) * cs + (Y - it.y) * sn, -(X - it.x) * sn + (Y - it.y) * cs, Z - base];
  const faces = shape.faces.map((f) => f.map(W)), walls = shape.walls.map((f) => f.map(W));
  const eave = shape.eave.map(([x, y]) => W([x, y, 0]));
  // The sides of the solid stand on the eaves; its underside is the eaves level.
  const mid = [it.x, it.y, base], sides = eave.map((p, i) => {
    const q = eave[(i + 1) % 4];
    let n = [q[1] - p[1], p[0] - q[0], 0];
    const len = Math.hypot(n[0], n[1]) || 1;
    n = n.map((v) => v / len);
    if (dot(n, sub(mid, p)) > 0) n = n.map((v) => -v);
    return { n, d: dot(n, p) };
  });
  const shell = [...sides, { n: [0, 0, -1], d: -(base - 0.02) }];
  let solids = [];
  if (kind === 'butterfly') {
    // Two wedges, one each side of the valley.
    const nx = [cs, sn, 0], d = dot(nx, mid);
    solids = [[planeOf(faces[0]), { n: nx, d }, ...shell], [planeOf(faces[1]), { n: nx.map((v) => -v), d: -d }, ...shell]];
  } else if (kind !== 'flat') solids = [[...faces.map(planeOf), ...shell]];
  const xs = eave.map((p) => p[0]), ys = eave.map((p) => p[1]);
  return { it, kind, faces, walls, solids, L, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], top: base + shape.rise };
}

const touching = (a, b) => a.box[0] < b.box[2] && b.box[0] < a.box[2] && a.box[1] < b.box[3] && b.box[1] < a.box[3];

/**
 * Merge a set of roofs: `list` is [{ it, base }], base being the height of each roof's eaves.
 * Returns a Map from roof id to { faces, walls, lines } in the roof's own coordinates: surfaces
 * and infill walls trimmed to what shows ([x, y, height] points), and the lines to draw on plan
 * ([[x, y], [x, y]]): edges that show, plus the valleys where it meets another roof.
 * A roof with `merge: false` is left alone and does not trim the others.
 */
export function mergeRoofs(list) {
  const roofs = list.filter(({ it }) => CATALOG[it.type]?.roof).map(({ it, base }) => world(it, base));
  const out = new Map();
  for (const r of roofs) {
    const others = r.it.merge === false ? [] : roofs.filter((o) => o !== r && o.it.merge !== false && touching(r, o));
    const solids = others.flatMap((o) => o.solids);
    const trim = (polys) => solids.reduce((ps, s) => ps.flatMap((p) => polyMinus(p, s)), polys);
    const cut = (segs) => solids.reduce((ss, s) => ss.flatMap((g) => segMinus(g, s)), segs);
    // Every edge of every surface, once.
    const seen = new Set(), edges = [];
    for (const f of r.faces) for (let i = 0; i < f.length; i++) {
      const p = f[i], q = f[(i + 1) % f.length], k = [p, q].map((v) => v.map((n) => n.toFixed(3)).join(',')).sort().join('|');
      if (!seen.has(k)) { seen.add(k); edges.push([p, q]); }
    }
    let lines = cut(edges);
    // Valleys: where a surface of this roof meets a surface of another. Each pair is drawn once, by the first of the two.
    for (const o of others) {
      if (roofs.indexOf(o) < roofs.indexOf(r)) continue;
      const rest = others.filter((x) => x !== o).flatMap((x) => x.solids);
      for (const fa of r.faces) for (const fb of o.faces) {
        const pa = planeOf(fa), pb = planeOf(fb);
        if (Math.abs(dot(pa.n, pb.n)) > 0.9999) continue;
        const seg = crease(fa, fb, pb);
        if (seg) lines.push(...rest.reduce((ss, s) => ss.flatMap((g) => segMinus(g, s)), [seg]));
      }
    }
    out.set(r.it.id, {
      merged: others.length > 0,
      faces: trim(r.faces).map((f) => f.map(r.L)),
      walls: trim(r.walls).map((f) => f.map(r.L)),
      lines: lines.map(([p, q]) => [r.L(p).slice(0, 2), r.L(q).slice(0, 2)]),
    });
  }
  return out;
}

let memo = { key: '', value: new Map() };

/** Every roof of a project merged with the roofs it overlaps, on any storey. Remembered until a roof changes. */
export function mergeModelRoofs(data) {
  const list = [];
  data.levels.forEach((l, li) => {
    const z = levelElevation(data, li);
    for (const it of l.items) if (CATALOG[it.type]?.roof) list.push({ it, base: z + (it.z || 0) });
  });
  const key = JSON.stringify(list.map(({ it, base }) => [it.id, it.type, it.x, it.y, it.w, it.d, it.rot, it.pitch, it.eave, it.merge, base]));
  if (key !== memo.key) memo = { key, value: mergeRoofs(list) };
  return memo.value;
}
