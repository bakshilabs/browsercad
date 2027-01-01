// Merging roofs: where roofs overlap, each is trimmed to the part that lies above the others, and
// the lines where they meet (the valleys) are found. A roof is treated as the solid under its
// slopes, which is convex for every shape here except the butterfly (handled as two halves).
import { CATALOG, roofShape, EAVE, roofThick } from './catalog.js';
import { levelElevation } from './model.js';
import { findRooms } from './geometry.js';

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
function polyMinus(poly, planes, e = -EPS) {
  let rest = poly;
  const out = [];
  for (const { n, d } of planes) {
    const o = clip(rest, n, d + e, 1);
    if (area(o) > 1e-5) out.push(o);
    rest = clip(rest, n, d + e, -1);
    if (area(rest) < 1e-5) return [poly];   // nothing of it is inside: leave it whole
  }
  return out;
}

/** A segment with the part inside a convex solid cut away: none, one or two pieces. */
function segMinus([a, b], planes, e = -EPS) {
  let t0 = 0, t1 = 1;
  for (const { n, d } of planes) {
    const sa = dot(n, a) - (d + e), sb = dot(n, b) - (d + e);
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
    // An end lying on the edge counts as neither side, so a segment that only touches the edge is outside.
    if (sa < 1e-7 && sb < 1e-7) return null;
    if (sa < -1e-7) t0 = Math.max(t0, sa / (sa - sb));
    else if (sb < -1e-7) t1 = Math.min(t1, sa / (sa - sb));
  }
  if ((t1 - t0) * far < 2 * EPS) return null;
  return [lerp(a, b, t0), lerp(a, b, t1)];
}

/** A roof in world coordinates (x, y on plan, z up): surfaces, infill walls, its solid and its bounds. */
function world(it, base, cuts = [], thick = 0) {
  const kind = CATALOG[it.type].roof, shape = roofShape(kind, it.w, it.d, it.pitch, it.eave ?? EAVE, it.ends);
  const a = (it.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  const W = ([x, y, h]) => [it.x + x * cs - y * sn, it.y + x * sn + y * cs, base + (h ?? 0)];
  const L = ([X, Y, Z]) => [(X - it.x) * cs + (Y - it.y) * sn, -(X - it.x) * sn + (Y - it.y) * cs, Z - base];
  // `cuts` are upright planes the roof has been cut back to (see `strays`): it ends there.
  const keep = (polys) => cuts.reduce((ps, c) => ps.map((f) => clip(f, c.n, c.d, -1)).filter((f) => area(f) > 1e-5), polys);
  const faces = keep(shape.faces.map((f) => f.map(W))), walls = keep(shape.walls.map((f) => f.map(W)));
  const planes = shape.faces.map((f) => planeOf(f.map(W)));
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
  // `base` is where the covering starts; the solid reaches down through the roof's thickness, so a thinner
  // roof beside it does not show through underneath.
  const shell = [...sides, ...cuts, { n: [0, 0, -1], d: -(base - (thick ?? 0) - 0.02) }];
  let solids = [];
  if (kind === 'butterfly') {
    // Two wedges, one each side of the valley.
    const nx = [cs, sn, 0], d = dot(nx, mid);
    solids = [[planes[0], { n: nx, d }, ...shell], [planes[1], { n: nx.map((v) => -v), d: -d }, ...shell]];
  } else if (kind !== 'flat') solids = [[...planes, ...shell]];
  const xs = eave.map((p) => p[0]), ys = eave.map((p) => p[1]);
  return { it, base, kind, faces, walls, solids, L, W, axes: [[cs, sn, 0], [-sn, cs, 0]], box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], top: base + shape.rise };
}

const touching = (a, b) => a.box[0] < b.box[2] && b.box[0] < a.box[2] && a.box[1] < b.box[3] && b.box[1] < a.box[3];

/**
 * Merge a set of roofs: `list` is [{ it, base }], base being the height of each roof's eaves.
 * Returns a Map from roof id to { faces, walls, lines } in the roof's own coordinates: surfaces
 * and infill walls trimmed to what shows ([x, y, height] points), and the lines to draw on plan
 * ([[x, y], [x, y]]): edges that show, plus the valleys where it meets another roof.
 * A roof with `merge: false` is left alone and does not trim the others.
 */
export function mergeRoofs(list, blocks = []) {
  list = list.filter(({ it }) => CATALOG[it.type]?.roof);
  // A roof that crosses another leaves a scrap on the far side. Such a roof is cut back to end
  // inside the roof it crosses, and the whole set is merged again (a cut can free another scrap).
  const cuts = new Map();
  let roofs, out;
  for (let pass = 0; pass < 4; pass++) {
    roofs = list.map(({ it, base, thick }) => world(it, base, cuts.get(it.id), thick));
    out = merge(roofs, blocks);
    let again = false;
    for (const r of roofs) {
      const c = strays(r, out.get(r.it.id).world);
      if (c) { cuts.set(r.it.id, [...(cuts.get(r.it.id) ?? []), c]); again = true; }
    }
    if (!again) break;
  }
  for (const v of out.values()) delete v.world;
  return out;
}

const near = (p, a, b) => {
  const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1)));
  return Math.hypot(...sub(p, lerp(a, b, t))) < 4 * EPS;
};
const joined = (f, g) => f.some((p) => g.some((q, i) => near(p, q, g[(i + 1) % g.length]))) || g.some((p) => f.some((q, i) => near(p, q, f[(i + 1) % f.length])));

/**
 * If the visible surfaces of a roof fall into separate groups and one is a scrap (under a fifth of
 * the largest), the upright plane, square to the roof, that cuts the scrap off: { n, d }, keeping n·p <= d.
 */
function strays(r, pieces) {
  if (pieces.length < 2) return null;
  const group = pieces.map((_, i) => i), find = (i) => (group[i] === i ? i : (group[i] = find(group[i])));
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) if (find(i) !== find(j) && joined(pieces[i], pieces[j])) group[find(i)] = find(j);
  const sets = new Map();
  pieces.forEach((f, i) => { const k = find(i); sets.set(k, [...(sets.get(k) ?? []), f]); });
  if (sets.size < 2) return null;
  const sized = [...sets.values()].map((fs) => ({ fs, a: fs.reduce((s, f) => s + area(f), 0) })).sort((m, n) => n.a - m.a);
  const scrap = sized.find((g) => g.a < 0.2 * sized[0].a);
  if (!scrap) return null;
  const rest = sized.filter((g) => g !== scrap).flatMap((g) => g.fs), mid = [r.it.x, r.it.y, 0];
  for (const ax of r.axes) {
    const span = (fs) => { const v = fs.flat().map((p) => dot(ax, sub(p, mid))); return [Math.min(...v), Math.max(...v)]; };
    const [s0, s1] = span(scrap.fs), [m0, m1] = span(rest);
    if (s1 <= m0 + EPS) { const c = (s1 + m0) / 2; return { n: ax.map((v) => -v), d: -(c + dot(ax, mid)) }; }
    if (s0 >= m1 - EPS) { const c = (s0 + m1) / 2; return { n: ax, d: c + dot(ax, mid) }; }
  }
  return null;
}

function merge(roofs, blocks) {
  const out = new Map();
  for (const r of roofs) {
    const others = r.it.merge === false ? [] : roofs.filter((o) => o !== r && o.it.merge !== false && touching(r, o));
    // Rooms of a storey that stands beside or through the roof cut it too: the roof stops at their walls.
    let walls = r.it.merge === false ? [] : blocks.filter((b) => touching(r, b) && b.z1 > r.base + 0.05 && b.z0 < r.top + 1);
    if (walls.length) {
      const whole = r.faces.reduce((a, f) => a + area(f), 0), left = walls.reduce((ps, b) => ps.flatMap((p) => polyMinus(p, b.planes)), r.faces).reduce((a, f) => a + area(f), 0);
      if (left < 0.15 * whole) walls = [];   // it would all but vanish: this roof stands inside the rooms, so leave it
    }
    const solids = [...others.flatMap((o) => o.solids), ...walls.map((b) => b.planes)];
    // Where two roofs have a slope in the same plane, the earlier roof keeps that part and the later one
    // gives it up (its solid counts as a hair bigger), so the shared part is not drawn twice.
    const first = new Set(others.filter((o) => roofs.indexOf(o) < roofs.indexOf(r)).flatMap((o) => o.solids));
    const trim = (polys) => solids.reduce((ps, s) => ps.flatMap((p) => polyMinus(p, s)), polys);
    const trimTop = (polys) => solids.reduce((ps, s) => ps.flatMap((p) => polyMinus(p, s, first.has(s) ? EPS : -EPS)), polys);
    const cut = (segs) => solids.reduce((ss, s) => ss.flatMap((g) => segMinus(g, s, first.has(s) ? EPS : -EPS)), segs);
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
    const shown = trimTop(r.faces);
    out.set(r.it.id, {
      merged: others.length > 0 || walls.length > 0,
      // Other parts of the roof (its edge, its soffit) are cut by the rooms in its way, in the roof's own frame.
      blocked: walls.length > 0,
      trim: (polys) => walls.reduce((ps, b) => ps.flatMap((p) => polyMinus(p, b.planes)), polys.map((f) => f.map(r.W))).map((f) => f.map(r.L)),
      world: others.length ? shown : [],
      faces: shown.map((f) => f.map(r.L)),
      walls: trim(r.walls).map((f) => f.map(r.L)),
      // Scraps a few centimetres long are left where three surfaces nearly meet; they are not edges.
      lines: lines.map(([p, q]) => [r.L(p).slice(0, 2), r.L(q).slice(0, 2)]).filter(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.04),
    });
  }
  return out;
}

/** A plan polygon ({x, y} points) as convex pieces: itself if it is convex, otherwise triangles. */
function convexPieces(poly) {
  let pts = poly.map((p) => [p.x, p.y]);
  const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (pts.reduce((s, p, i) => s + turn([0, 0], p, pts[(i + 1) % pts.length]), 0) < 0) pts.reverse();
  if (pts.every((p, i) => turn(p, pts[(i + 1) % pts.length], pts[(i + 2) % pts.length]) >= -1e-9)) return [pts];
  const out = [];
  for (let guard = 0; pts.length > 3 && guard < 2000; guard++) {
    const n = pts.length;
    let cut = -1;
    for (let i = 0; i < n && cut < 0; i++) {
      const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
      if (turn(a, b, c) <= 1e-9) continue;
      if (!pts.some((q) => q !== a && q !== b && q !== c && turn(a, b, q) > 1e-9 && turn(b, c, q) > 1e-9 && turn(c, a, q) > 1e-9)) cut = i;
    }
    if (cut < 0) break;
    out.push([pts[(cut + n - 1) % n], pts[cut], pts[(cut + 1) % n]]);
    pts.splice(cut, 1);
  }
  if (pts.length === 3) out.push(pts);
  return out;
}

/** The rooms of every storey as upright convex solids, for cutting roofs that run into them. */
function storeyBlocks(data) {
  return data.levels.flatMap((l, li) => levelBlocks(l.walls, levelElevation(data, li)));
}

/** The rooms of one storey, whose floor is at height z0, as upright convex solids. */
export function levelBlocks(walls, z0) {
  const blocks = [];
  {
    if (!walls.length) return blocks;
    const z1 = z0 + Math.max(...walls.map((w) => w.height));
    for (const room of findRooms(walls)) for (const piece of convexPieces(room.poly)) {
      const planes = piece.map((p, i) => { const q = piece[(i + 1) % piece.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, n = [(q[1] - p[1]) / len, (p[0] - q[0]) / len, 0]; return { n, d: n[0] * p[0] + n[1] * p[1] }; });
      planes.push({ n: [0, 0, 1], d: z1 }, { n: [0, 0, -1], d: -(z0 - 0.02) });
      const xs = piece.map((p) => p[0]), ys = piece.map((p) => p[1]);
      blocks.push({ planes, z0, z1, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
    }
  }
  return blocks;
}

let memo = { key: '', value: new Map() };

/** Every roof of a project merged with the roofs it overlaps, on any storey. Remembered until a roof changes. */
export function mergeModelRoofs(data) {
  const list = [];
  data.levels.forEach((l, li) => {
    const z = levelElevation(data, li);
    // Roofs meet at their top surfaces, so each is merged where its covering is: lifted by its thickness.
    for (const it of l.items) if (CATALOG[it.type]?.roof) list.push({ it, base: z + (it.z || 0) + roofThick(it), thick: roofThick(it) });
  });
  const key = JSON.stringify([list.map(({ it, base }) => [it.id, it.type, it.x, it.y, it.w, it.d, it.rot, it.pitch, it.eave, it.merge, it.ends, it.thick, base]), data.levels.map((l) => l.walls.map((w) => [w.a.x, w.a.y, w.b.x, w.b.y, w.height]))]);
  if (key !== memo.key) memo = { key, value: mergeRoofs(list, list.length ? storeyBlocks(data) : []) };
  return memo.value;
}
