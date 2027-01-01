// Exports: 2D plan and 3D model as DXF, drawings as PDF, 3D model as GLB.
// The plan is first reduced to simple primitives (in metres, y down) that both
// the DXF and PDF writers consume, so the two always show the same drawing.
import { wallFrame, wallExtensions, openingSpan, polygonCentroid, dimGeometry, sectionView, findRooms, wallSides } from './geometry.js';
import { units, fmtLen, fmtArea } from './units.js';
import { roofLines, CATALOG, itemParts, stairPath, stairGuard, BAY, SITE, FINISHES, windowMarks, doorMarks, roofThick } from './catalog.js';

const PLANTS = new Set(SITE.filter((x) => x[2] === 'point').map((x) => x[0]));

let bayRooms = null;
import { mergeRoofs, levelBlocks } from './roofmerge.js';
import { projectOnWall as onWall } from './geometry.js';

const LAYERS = {
  DRAWING: 9, WALLS: 7, DOORS: 30, WINDOWS: 4, FURNITURE: 8, STAIRS: 3, ROOF: 34, DIMENSIONS: 1, ROOMS: 5, FLOORS: 42, FINISHES: 40, ANNOTATIONS: 2, SECTIONS: 6,
};

/** Lines and 2D shapes drawn with the Draw tool. */
export function shapePrims(shapes) {
  const prims = [];
  for (const s of shapes ?? []) {
    const st = { layer: 'DRAWING', ink: s.color ?? '#30343a', lw: s.lw ?? 1.5, ...(s.dash ? { dash: [7, 5] } : {}) };
    const [a, b] = s.pts;
    if (s.kind === 'circle') prims.push({ t: 'circle', ...st, c: a, r: Math.hypot(b.x - a.x, b.y - a.y), fill: s.fill ?? null });
    else if (s.kind === 'rect') prims.push({ t: 'poly', ...st, pts: [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }], fill: s.fill });
    else if (s.kind === 'poly' && s.closed && s.pts.length > 2) prims.push({ t: 'poly', ...st, pts: s.pts, fill: s.fill });
    else for (let i = 1; i < s.pts.length; i++) prims.push({ t: 'line', ...st, a: s.pts[i - 1], b: s.pts[i] });
  }
  return prims;
}

/**
 * A dimension for every wall: a dimension line outside each outside wall, and (mode 'all') a tag on each
 * inside wall. Lengths are centre to centre, as in the wall's panel.
 */
export function wallDimPrims(walls, rooms, mode = 'all') {
  const prims = [];
  if (mode === 'off') return prims;
  const DIM = '#1f5fbf';
  for (const w of walls) {
    const f = wallFrame(w);
    if (f.L < 0.3) continue;
    const s = wallSides(w, rooms), outside = s.plus !== s.minus || (s.plus && s.minus);
    if (outside) {
      const g = dimGeometry({ a: w.a, b: w.b, offset: (s.plus && !s.minus ? 1 : -1) * (w.thickness / 2 + 0.55) });
      for (const [a, b] of g.lines) prims.push({ t: 'line', layer: 'DIMENSIONS', a, b, ink: DIM, lw: 1, auto: f.L });
      for (const [a, b] of g.ticks) prims.push({ t: 'line', layer: 'DIMENSIONS', a, b, ink: DIM, lw: 1.8, auto: f.L });
      prims.push({ t: 'text', layer: 'DIMENSIONS', ...g.text, h: 0.17, ink: DIM, auto: f.L });
    } else if (mode === 'all' && f.L > 0.6) {
      // A tag lying along the wall, just off its face.
      let rot = f.ang;
      if (rot >= Math.PI / 2 - 1e-6) rot -= Math.PI;
      if (rot < -Math.PI / 2 - 1e-6) rot += Math.PI;
      const k = w.thickness / 2 + 0.17, m = { x: (w.a.x + w.b.x) / 2 + Math.sin(rot) * k, y: (w.a.y + w.b.y) / 2 - Math.cos(rot) * k };
      prims.push({ t: 'text', layer: 'DIMENSIONS', p: m, rot, text: fmtLen(f.L, { unit: false }), h: 0.14, ink: DIM, tag: true, auto: f.L });
    }
  }
  return prims;
}

/** User-placed dimensions, text notes and section lines (shared by the plan view and exports). */
export function annotationPrims(data) {
  const prims = [];
  const DIM = '#1f5fbf', SEC = '#c0392b';
  for (const dm of data.dims ?? []) {
    const g = dimGeometry(dm);
    for (const [a, b] of g.lines) prims.push({ t: 'line', layer: 'DIMENSIONS', a, b, ink: DIM, lw: 1 });
    for (const [a, b] of g.ticks) prims.push({ t: 'line', layer: 'DIMENSIONS', a, b, ink: DIM, lw: 1.8 });
    prims.push({ t: 'text', layer: 'DIMENSIONS', ...g.text, h: 0.17, ink: DIM });
  }
  for (const n of data.notes ?? []) {
    prims.push({ t: 'text', layer: 'ANNOTATIONS', p: { x: n.x, y: n.y }, text: n.text, h: n.size, bold: true, ink: '#30343a' });
  }
  for (const s of data.sections ?? []) {
    const { r, v } = sectionView(s);
    prims.push({ t: 'line', layer: 'SECTIONS', a: s.a, b: s.b, ink: SEC, lw: 1.6, dash: [12, 4, 2, 4] });
    for (const [e, dir] of [[s.a, -1], [s.b, 1]]) {
      const tip = { x: e.x + v.x * 0.5, y: e.y + v.y * 0.5 };
      const back = (k) => ({ x: tip.x - v.x * 0.16 + r.x * k, y: tip.y - v.y * 0.16 + r.y * k });
      prims.push({ t: 'line', layer: 'SECTIONS', a: e, b: tip, ink: SEC, lw: 2.2 });
      prims.push({ t: 'poly', layer: 'SECTIONS', pts: [tip, back(0.1), back(-0.1)], fill: SEC, ink: SEC, lw: 1 });
      prims.push({ t: 'text', layer: 'SECTIONS', p: { x: e.x + r.x * dir * 0.32, y: e.y + r.y * dir * 0.32 }, text: s.name, h: 0.32, bold: true, ink: SEC });
    }
  }
  return prims;
}

/**
 * Handrail lines, on plan, of the balustrade round a stair opening: the stair is on the storey
 * below, `level` is the storey with the opening. Empty when the stair has none.
 */
export function guardLines(st, level) {
  if (!CATALOG[st.type]?.stair || st.z || st.guard === false) return [];
  const a = (st.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const W = (x, y) => ({ x: st.x + x * c - y * s, y: st.y + x * s + y * c });
  // A floor opening placed over the stair takes its place, with rails of its own.
  const covered = level.items.some((h) => CATALOG[h.type]?.hole && Math.abs(st.x - h.x) < Math.max(h.w, h.d) / 2 && Math.abs(st.y - h.y) < Math.max(h.w, h.d) / 2);
  if (covered) return [];
  const walled = (x, y) => level.walls.some((w) => onWall(W(x, y), w).dist < w.thickness / 2 + 0.2);
  return stairGuard(st, walled).filter((p) => p.s === 'rail').map((p) => [W(p.pts[0][0], p.pts[0][1]), W(p.pts.at(-1)[0], p.pts.at(-1)[1])]);
}

export function planPrimitives(data, rooms, { dims = true, below = null } = {}) {
  bayRooms = null;
  let roofCuts = null;
  const prims = shapePrims(data.shapes);   // drawn lines and shapes lie under the plan's own linework
  // Stairs arriving from the storey below: the stairwell, outlined and crossed.
  for (const it of below?.items ?? []) {
    if (!CATALOG[it.type]?.stair || it.z) continue;
    const a = (it.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a), hw = it.w / 2, hd = it.d / 2;
    const P = (x, y) => ({ x: it.x + x * cs - y * sn, y: it.y + x * sn + y * cs });
    prims.push({ t: 'poly', layer: 'STAIRS', fill: '#ffffff', ink: '#8a8f98', dash: [6, 4], pts: [P(-hw, -hd), P(hw, -hd), P(hw, hd), P(-hw, hd)] });
    // The stair seen down the opening: its treads, lighter than this storey's own lines, and the walking line.
    const faint = { layer: 'STAIRS', ink: '#8a8f98', lw: 0.6 };
    for (const p of itemParts(it)) {
      if (p.s !== 'box') continue;
      const pw = p.w / 2, pd = p.d / 2, c = Math.cos(p.a ?? 0), s = Math.sin(p.a ?? 0);
      prims.push({ t: 'poly', ...faint, pts: [[-pw, -pd], [pw, -pd], [pw, pd], [-pw, pd]].map(([x, y]) => P(p.x + x * c - y * s, p.y + x * s + y * c)) });
    }
    const path = stairPath(it), [e, f] = path.slice(-2), k = 0.18, u = Math.hypot(e[0] - f[0], e[1] - f[1]) || 1, ux = (e[0] - f[0]) / u, uy = (e[1] - f[1]) / u;
    for (let n = 1; n < path.length; n++) prims.push({ t: 'line', ...faint, a: P(...path[n - 1]), b: P(...path[n]) });
    for (const sd of [-1, 1]) prims.push({ t: 'line', ...faint, a: P(f[0] + (ux - sd * uy) * k, f[1] + (uy + sd * ux) * k), b: P(...f) });
    for (const [p, q] of guardLines(it, data)) prims.push({ t: 'line', layer: 'STAIRS', a: p, b: q, w: 2.2 });
  }

  // Rugs go underneath everything.
  const flatFirst = [...data.items].sort((a, b) => (CATALOG[b.type]?.flat ? 1 : 0) - (CATALOG[a.type]?.flat ? 1 : 0));
  for (const it of flatFirst) {
    const layer = CATALOG[it.type]?.stair ? 'STAIRS' : CATALOG[it.type]?.roof ? 'ROOF' : 'FURNITURE';
    const a = (it.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
    const P = (x, y) => ({ x: it.x + x * cs - y * sn, y: it.y + x * sn + y * cs });
    const top = (p) => p.z + (p.s === 'sph' ? p.r * 2 : p.h);
    if (CATALOG[it.type]?.roof) {
      // Roof plan: eaves, ridge and hips.
      const r = roofLines(CATALOG[it.type].roof, it.w, it.d, it.eave, it.pitch, it.ends);
      const cut = (roofCuts ??= mergeRoofs(data.items.map((o) => ({ it: o, base: (o.z || 0) + roofThick(o), thick: roofThick(o) })), levelBlocks(data.walls, 0))).get(it.id);
      if (!cut?.merged) prims.push({ t: 'poly', layer, pts: r.eave.map(([x, y]) => P(x, y)) });
      for (const [p, q] of cut?.merged ? cut.lines : r.lines) prims.push({ t: 'line', layer, a: P(p[0], p[1]), b: P(q[0], q[1]) });
      continue;
    }
    if (PLANTS.has(it.type) || /^m_s_trees_/.test(it.type)) {
      // A tree or shrub is its canopy on plan: a circle with a mark at the trunk.
      const r = Math.min(it.w, it.d) / 2, c = 0.12;
      prims.push({ t: 'poly', layer, pts: Array.from({ length: 20 }, (_, n) => P(r * Math.cos((n * Math.PI) / 10), r * Math.sin((n * Math.PI) / 10))) });
      prims.push({ t: 'line', layer, a: P(-c, 0), b: P(c, 0) }, { t: 'line', layer, a: P(0, -c), b: P(0, c) });
      continue;
    }
    for (const p of itemParts(it).sort((m, n) => top(m) - top(n))) {
      if (p.s === 'pane') continue;
      if (p.s === 'rail') {
        for (let n = 1; n < p.pts.length; n++) prims.push({ t: 'line', layer, a: P(p.pts[n - 1][0], p.pts[n - 1][1]), b: P(p.pts[n][0], p.pts[n][1]) });
      } else if (p.s === 'box') {
        const hw = p.w / 2, hd = p.d / 2, c = Math.cos(p.a ?? 0), s = Math.sin(p.a ?? 0);
        prims.push({ t: 'poly', layer, fill: '#ffffff', pts: [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => P(p.x + x * c - y * s, p.y + x * s + y * c)) });
      } else {
        prims.push({ t: 'circle', layer, fill: '#ffffff', c: P(p.x, p.y), r: p.r });
      }
    }
    if (CATALOG[it.type]?.stair) {
      // Walking line with an arrow at the top.
      const path = stairPath(it), [e, f] = path.slice(-2), k = 0.18, u = Math.hypot(e[0] - f[0], e[1] - f[1]) || 1;
      const ux = (e[0] - f[0]) / u, uy = (e[1] - f[1]) / u;
      for (let n = 1; n < path.length; n++) prims.push({ t: 'line', layer, a: P(...path[n - 1]), b: P(...path[n]) });
      for (const s of [-1, 1]) prims.push({ t: 'line', layer, a: P(f[0] + (ux - s * uy) * k, f[1] + (uy + s * ux) * k), b: P(...f) });
    }
  }

  for (const w of data.walls) {
    const f = wallFrame(w);
    if (f.L < 0.01) continue;
    const h = w.thickness / 2;
    const P = (s, o) => ({ x: w.a.x + f.u.x * s + f.n.x * o, y: w.a.y + f.u.y * s + f.n.y * o });
    const [ea, eb] = wallExtensions(w, data.walls);
    const solid = (s0, s1) => {
      if (s1 - s0 > 1e-4) prims.push({ t: 'poly', layer: 'WALLS', fill: '#3b4048', pts: [P(s0, h), P(s1, h), P(s1, -h), P(s0, -h)] });
    };
    const ops = data.openings.filter((o) => o.wall === w.id).map((o) => ({ o, sp: openingSpan(o, w) })).sort((m, n) => m.sp.x0 - n.sp.x0);
    let cursor = -ea;
    for (const { o, sp } of ops) {
      const x0 = Math.max(sp.x0, cursor);
      if (sp.x1 <= x0) continue;
      solid(cursor, x0);
      cursor = sp.x1;
      if (o.type === 'door') {
        const mk = doorMarks(o, x0, sp.x1, 2 * h);
        for (const [p, q, kind] of mk.lines) prims.push({ t: 'line', layer: 'DOORS', a: P(...p), b: P(...q), ...(kind === 'leaf' ? { heavy: true } : kind === 'dash' ? { dash: [4, 3] } : kind === 'pocket' ? { dash: [4, 3], ink: '#ffffff' } : {}) });
        for (const [cx, cy, r, a0, a1] of mk.arcs) prims.push({ t: 'arc', layer: 'DOORS', c: P(cx, cy), r, a0: a0 + f.ang, a1: a1 + f.ang });
      } else {
        prims.push({ t: 'poly', layer: 'WINDOWS', fill: '#ffffff', pts: [P(x0, h), P(sp.x1, h), P(sp.x1, -h), P(x0, -h)] });
        const side = o.style ? wallSides(w, (bayRooms ??= findRooms(data.walls))).out : 1;
        for (const [a, b] of windowMarks(o.style, x0, sp.x1, w.thickness, side)) prims.push({ t: 'line', layer: 'WINDOWS', a: P(...a), b: P(...b) });
        if (o.style === 'bay') {
          const s = side, i = Math.min(BAY, (sp.x1 - x0) / 4), pts = [P(x0, s * h), P(x0 + i, s * (h + BAY)), P(sp.x1 - i, s * (h + BAY)), P(sp.x1, s * h)];
          for (let k = 0; k < 3; k++) prims.push({ t: 'line', layer: 'WINDOWS', a: pts[k], b: pts[k + 1] });
        }
      }
    }
    solid(cursor, f.L + eb);
    // An outside finish: a line just off each face that looks outdoors, on its own layer.
    if (FINISHES[w.finish] || w.outColor) {
      const s = wallSides(w, (bayRooms ??= findRooms(data.walls)));
      for (const k of [s.plus ? 1 : 0, s.minus ? -1 : 0]) if (k) prims.push({ t: 'line', layer: 'FINISHES', a: P(-ea, k * (h + 0.05)), b: P(f.L + eb, k * (h + 0.05)) });
    }
  }

  for (const r of rooms) {
    prims.push({ t: 'text', layer: 'ROOMS', p: polygonCentroid(r.poly), text: fmtArea(r.area), h: 0.2 });
  }
  if (dims) prims.push(...wallDimPrims(data.walls, rooms, data.settings?.wallDims));
  prims.push(...annotationPrims(data));
  return prims;
}

/** Points along the short sweep of an arc primitive (plan coordinates). */
export function arcPoints(arc, n = 16) {
  let d = arc.a1 - arc.a0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = arc.a0 + (d * i) / n;
    pts.push({ x: arc.c.x + Math.cos(a) * arc.r, y: arc.c.y + Math.sin(a) * arc.r });
  }
  return pts;
}

// ---- DXF ------------------------------------------------------------------

const n6 = (v) => (Math.abs(v) < 5e-7 ? '0' : (+v.toFixed(6)).toString());

function dxfDocument(entities) {
  const out = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LTYPE', '70', '2',
    '0', 'LTYPE', '2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0.0',
    '0', 'LTYPE', '2', 'DASHED', '70', '0', '3', 'Dashed __ __ __', '72', '65', '73', '2', '40', '0.15', '49', '0.1', '49', '-0.05',
    '0', 'ENDTAB',
    '0', 'TABLE', '2', 'LAYER', '70', String(Object.keys(LAYERS).length)];
  for (const [name, color] of Object.entries(LAYERS)) out.push('0', 'LAYER', '2', name, '70', '0', '62', String(color), '6', 'CONTINUOUS');
  out.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');
  // Joined separately: a 3D model has far too many entries to spread into one call.
  return [out.join('\r\n'), entities.join('\r\n'), ['0', 'ENDSEC', '0', 'EOF'].join('\r\n')].filter(Boolean).join('\r\n') + '\r\n';
}

/** 2D floor plan as an ASCII DXF (R12). Units are metres; plan y is flipped to CAD's y-up. */
/** Move drawing primitives sideways, to lay several storeys out next to each other. */
export function shiftPrims(prims, dx) {
  const m = (p) => ({ ...p, x: p.x + dx });
  return prims.map((p) => ({ ...p, ...(p.a ? { a: m(p.a) } : {}), ...(p.b ? { b: m(p.b) } : {}), ...(p.c ? { c: m(p.c) } : {}), ...(p.p ? { p: m(p.p) } : {}), ...(p.pts ? { pts: p.pts.map(m) } : {}) }));
}

export function planDxf(data, rooms, opts) {
  const e = [];
  const xy = (p, i = 0) => [String(10 + i), n6(p.x), String(20 + i), n6(-p.y)];
  for (const p of opts?.prims ?? planPrimitives(data, rooms, opts)) {
    const lt = p.dash || p.t === 'arc' ? ['6', 'DASHED'] : [];   // what is dashed on screen is dashed here
    if (p.t === 'line') {
      e.push('0', 'LINE', '8', p.layer, ...lt, ...xy(p.a), ...xy(p.b, 1));
    } else if (p.t === 'poly') {
      if (p.stroke === false || p.seam) continue;   // a fill laid over an outline already written
      e.push('0', 'POLYLINE', '8', p.layer, ...lt, '66', '1', '70', '1');
      for (const q of p.pts) e.push('0', 'VERTEX', '8', p.layer, ...xy(q));
      e.push('0', 'SEQEND', '8', p.layer);
    } else if (p.t === 'circle') {
      e.push('0', 'CIRCLE', '8', p.layer, ...xy(p.c), '40', n6(p.r));
    } else if (p.t === 'arc') {
      // DXF arcs run counter-clockwise in y-up space; pick the order giving the short sweep.
      const deg = (a) => (((-a * 180) / Math.PI) % 360 + 360) % 360;
      let b0 = deg(p.a0), b1 = deg(p.a1);
      if ((b1 - b0 + 360) % 360 > 180) [b0, b1] = [b1, b0];
      e.push('0', 'ARC', '8', p.layer, ...lt, ...xy(p.c), '40', n6(p.r), '50', n6(b0), '51', n6(b1));
    } else if (p.t === 'text') {
      // Plain ASCII, which every CAD program reads: m2, and 6 1/4" for 6¼".
      const text = p.text.replace('²', '2').replace(/[¼½¾]/g, (c) => ' ' + { '¼': '1/4', '½': '1/2', '¾': '3/4' }[c]);
      e.push('0', 'TEXT', '8', p.layer, ...xy(p.p), '40', n6(p.h), '1', text, '50', n6((-(p.rot ?? 0) * 180) / Math.PI), '72', '1', '73', '2', ...xy(p.p, 1));
    }
  }
  return dxfDocument(e);
}

/**
 * 3D model as DXF 3DFACE entities, taken from the live three.js scene so it
 * matches the 3D view exactly. Converted to CAD's z-up axes, units in metres.
 */
export function modelDxf(root, THREE) {
  const e = [];
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  root.updateMatrixWorld(true);
  const tris = (o) => { let n = 0; o.traverse((m) => { if (m.isMesh) n += (m.geometry.index ?? m.geometry.attributes.position).count / 3; }); return n; };
  const face = (layer, pts) => { e.push('0', '3DFACE', '8', layer); [0, 1, 2, 2].forEach((k, j) => e.push(String(10 + j), n6(pts[k].x), String(20 + j), n6(-pts[k].z), String(30 + j), n6(pts[k].y))); };
  const walk = (o) => {
    if (!o.visible) return;
    // A detailed library model (a tree can be 100,000 faces) goes in as its box: the file stays a size CAD can open.
    if (o.userData.libraryModel && tris(o) > 3000) {
      const b = new THREE.Box3().setFromObject(o), c = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z));
      for (const [p, q, r, s] of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) { face('FURNITURE', [c[p], c[q], c[r]]); face('FURNITURE', [c[p], c[r], c[s]]); }
      return;
    }
    if (o.isMesh) each(o);
    for (const k of o.children) walk(k);
  };
  const each = (mesh) => {
    const layer = mesh.userData.layer ?? 'FURNITURE';
    const pos = mesh.geometry.attributes.position;
    const idx = mesh.geometry.index;
    const count = idx ? idx.count : pos.count;
    for (let i = 0; i < count; i += 3) {
      for (let k = 0; k < 3; k++) {
        v[k].fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld);
      }
      face(layer, v);
    }
  };
  walk(root);
  return dxfDocument(e);
}

// ---- PDF ------------------------------------------------------------------

const SCALES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 500, 1000];
const PDF_STYLE = { DRAWING: [0.18, 40], WALLS: [0.1, 40], DOORS: [0.18, 40], WINDOWS: [0.18, 40], FURNITURE: [0.1, 120], STAIRS: [0.12, 90], DIMENSIONS: [0.12, 110], ROOMS: [0.12, 50] };

/**
 * A3 landscape drawing set. Each sheet is { title, info, prims } and is fitted at
 * the largest standard scale that fits; an optional 3D image goes on a last page.
 * `jsPDF` is passed in so the library is only loaded when a PDF is requested.
 */
export function drawingsPdf(jsPDF, sheets, { name, image, imageAspect }) {
  const PW = 420, PH = 297, M = 12, TB = 16; // page, margin, title block height (mm)
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
  const total = sheets.length + (image ? 1 : 0);
  let pageNo = 0;

  const frame = (title, right) => {
    pageNo++;
    doc.setDrawColor(40); doc.setLineWidth(0.4); doc.setLineDashPattern([], 0);
    doc.rect(M, M, PW - 2 * M, PH - 2 * M);
    doc.line(M, PH - M - TB, PW - M, PH - M - TB);
    doc.setTextColor(30); doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
    doc.text(name, M + 5, PH - M - TB + 7);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90);
    doc.text(title, M + 5, PH - M - TB + 12.5);
    doc.text(right, PW - M - 5, PH - M - TB + 7, { align: 'right' });
    doc.text(`${new Date().toISOString().slice(0, 10)}   Sheet ${pageNo} of ${total}`, PW - M - 5, PH - M - TB + 12.5, { align: 'right' });
  };

  sheets.forEach((sheet, si) => {
    if (si) doc.addPage('a3', 'landscape');
    const prims = sheet.prims;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const grow = (p, pad = 0) => { x0 = Math.min(x0, p.x - pad); y0 = Math.min(y0, p.y - pad); x1 = Math.max(x1, p.x + pad); y1 = Math.max(y1, p.y + pad); };
    for (const p of prims) {
      if (p.t === 'line') { grow(p.a); grow(p.b); }
      else if (p.t === 'poly') p.pts.forEach((q) => grow(q));
      else if (p.t === 'circle' || p.t === 'arc') grow(p.c, p.r);
      else grow(p.p, 0.3);
    }
    if (!Number.isFinite(x0)) { x0 = 0; y0 = 0; x1 = 10; y1 = 8; }

    const availW = PW - 2 * M - 16, availH = PH - 2 * M - TB - 20;
    const den = SCALES.find((s) => ((x1 - x0) * 1000) / s <= availW && ((y1 - y0) * 1000) / s <= availH) ?? SCALES[SCALES.length - 1];
    const k = 1000 / den; // mm on paper per metre
    const cx = M + (PW - 2 * M) / 2, cy = M + (PH - 2 * M - TB) / 2;
    const X = (p) => cx + (p.x - (x0 + x1) / 2) * k;
    const Y = (p) => cy + (p.y - (y0 + y1) / 2) * k;
    const path = (pts, close) => {
      doc.moveTo(X(pts[0]), Y(pts[0]));
      for (let i = 1; i < pts.length; i++) doc.lineTo(X(pts[i]), Y(pts[i]));
      if (close) doc.close();
    };

    for (const p of prims) {
      const [lw, grey] = PDF_STYLE[p.layer] ?? [0.12, 60];
      doc.setLineWidth(p.heavy ? 0.35 : p.lw ? p.lw * 0.13 : lw);
      doc.setDrawColor(p.ink ?? grey);
      doc.setLineDashPattern(p.dash ? p.dash.map((n) => n * 0.22) : [], 0);
      if (p.t === 'line') doc.line(X(p.a), Y(p.a), X(p.b), Y(p.b));
      else if (p.t === 'poly') {
        path(p.pts, true);
        for (const h of p.holes ?? []) path(h, true);
        if (p.fill) { doc.setFillColor(p.fill); if (p.stroke === false) doc.fillEvenOdd(); else doc.fillStrokeEvenOdd(); } else doc.stroke();
      }
      else if (p.t === 'circle') { if (p.fill === null) doc.circle(X(p.c), Y(p.c), p.r * k, 'S'); else { doc.setFillColor(p.fill ?? '#ffffff'); doc.circle(X(p.c), Y(p.c), p.r * k, 'FD'); } }
      else if (p.t === 'arc') { doc.setLineDashPattern([0.8, 0.6], 0); path(arcPoints(p), false); doc.stroke(); }
      else if (p.t === 'text') {
        const pt = Math.max(5, Math.min(16, p.h * k * 2.83));
        doc.setFont('helvetica', p.bold || p.layer === 'ROOMS' ? 'bold' : 'normal');
        doc.setFontSize(pt);
        doc.setTextColor(p.ink ?? (p.layer === 'DIMENSIONS' ? 110 : 50));
        // Centre the (possibly rotated) text on its anchor by hand; jsPDF aligns before rotating.
        const rot = p.rot ?? 0, w = doc.getTextWidth(p.text), drop = pt * 0.3528 * 0.35;
        const sx = X(p.p) - (Math.cos(rot) * w) / 2 - Math.sin(rot) * drop;
        const sy = Y(p.p) - (Math.sin(rot) * w) / 2 + Math.cos(rot) * drop;
        doc.text(p.text, sx, sy, { angle: (-rot * 180) / Math.PI });
      }
    }
    doc.setLineDashPattern([], 0);

    // Scale bar
    const ft = units.get() === 'ft', U = ft ? 0.3048 : 1;
    const barN = (ft ? [5, 10, 20, 50, 100, 200] : [1, 2, 5, 10, 20, 50]).find((m) => m * U * k >= 25) ?? (ft ? 200 : 50), barM = barN * U;
    const bx = PW - M - 8 - barM * k, by = PH - M - TB - 7;
    doc.setDrawColor(30); doc.setLineWidth(0.3); doc.setFillColor(30);
    doc.rect(bx, by, barM * k, 1.2);
    doc.rect(bx, by, (barM * k) / 2, 1.2, 'F');
    doc.setFontSize(7); doc.setTextColor(60); doc.setFont('helvetica', 'normal');
    doc.text('0', bx, by - 1.2, { align: 'center' });
    doc.text(barN + (ft ? ' ft' : ' m'), bx + barM * k, by - 1.2, { align: 'center' });

    frame(sheet.title + (sheet.info ? '  -  ' + sheet.info : ''), `Scale 1:${den}  -  A3  -  ${units.get() === 'ft' ? 'feet and inches' : 'metres'}`);
  });

  if (image) {
    doc.addPage('a3', 'landscape');
    const aw = PW - 2 * M - 4, ah = PH - 2 * M - TB - 4;
    let w = aw, h = aw / imageAspect;
    if (h > ah) { h = ah; w = ah * imageAspect; }
    doc.addImage(image, 'JPEG', M + 2 + (aw - w) / 2, M + 2 + (ah - h) / 2, w, h);
    frame('3D view', 'Not to scale');
  }
  return doc;
}

// ---- downloads --------------------------------------------------------------

export function download(filename, content, type = 'application/octet-stream') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
