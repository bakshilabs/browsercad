// Parametric object library. Each object is a list of simple solids in local
// coordinates (origin at the footprint centre, "back" towards -y, z = height off
// the floor). The same parts are drawn top-down in the plan and built in 3D.

import MODELS from './models.json' with { type: 'json' };

const box = (x, y, z, w, d, h, c, o) => ({ s: 'box', x, y, z, w, d, h, c, ...o });
const cyl = (x, y, z, r, h, c, o) => ({ s: 'cyl', x, y, z, r, h, c, ...o });
const sph = (x, y, z, r, c) => ({ s: 'sph', x, y, z, r, c });

/** How far a roof's eaves reach beyond the walls (m). */
export const EAVE = 0.45;

const COL = {
  roof: '#8a5140', stone: '#d8d3c6', gravel: '#c9c1ae', grass: '#86ab6c', brick: '#b9b2a3',
  fabric: '#7b8da6', fabricDark: '#5d6f88', fabricLight: '#94a5bc',
  wood: '#b98a5a', woodDark: '#7a573a', woodLight: '#d2ab7f',
  white: '#f3f2ee', linen: '#fbfaf7', steel: '#b4bac1', black: '#2a2c30',
  cabinet: '#e6e0d4', worktop: '#56595e', plinth: '#3c3f44',
  water: '#b5dcec', glass: '#bfe3f0', green: '#4f8a4c', greenLight: '#6aa35f',
  pot: '#c0714d', rug: '#b5624d', rugLight: '#e0c9a6', blanket: '#5f7fa8',
};

// A mixer tap standing at (x, y) on a surface at height z, its spout pointing to the front (+y).
const tap = (x, y, z) => [cyl(x, y, z, 0.016, 0.2, COL.steel), box(x, y + 0.07, z + 0.18, 0.024, 0.15, 0.024, COL.steel)];
const rugOf = (name, wFt, dFt, c, inner) => ({
  name, cat: 'Decor', w: +(wFt * 0.3048).toFixed(3), d: +(dFt * 0.3048).toFixed(3), h: 0.015, flat: true, tint: 'first',
  parts: (w, d, h) => [box(0, 0, 0, w, d, h, c), box(0, 0, h, Math.max(0.05, w - 0.3), Math.max(0.05, d - 0.3), 0.002, inner)],
});
// A built-in tub: apron, rim and water, with the taps at one end.
const tub = (w, d, h) => [box(0, 0, 0, w, d, h, COL.white), box(0, 0, h, w - 0.18, d - 0.18, 0.004, COL.water), cyl(-w / 2 + 0.06, 0, h, 0.018, 0.14, COL.steel), box(-w / 2 + 0.11, 0, h + 0.12, 0.12, 0.025, 0.025, COL.steel)];
// A shower: a low tray, glass on the two open sides, and a head on the back wall.
const shower = (w, d, h) => [box(0, 0, 0, w, d, 0.08, COL.white), box(0, 0, 0.08, w - 0.12, d - 0.12, 0.003, '#dfe7ea'), cyl(0, 0, 0.083, 0.04, 0.003, COL.steel),
  box(0, d / 2 - 0.01, 0.08, w, 0.012, h - 0.08, COL.glass, { op: 0.3 }), box(w / 2 - 0.01, 0, 0.08, 0.012, d, h - 0.08, COL.glass, { op: 0.3 }),
  cyl(-w / 2 + 0.05, -d / 2 + 0.05, 0.08, 0.012, h - 0.18, COL.steel), box(-w / 2 + 0.14, -d / 2 + 0.05, h - 0.12, 0.2, 0.025, 0.025, COL.steel)];
// A bathroom vanity: cabinet, top, and one basin, or two once it is 5 ft wide.
const vanityParts = (w, d, h) => {
  const n = w >= 1.45 ? 2 : 1, r = Math.min(0.2, d * 0.34, w / n * 0.36);
  return [box(0, 0.01, 0.1, w - 0.03, d - 0.05, h - 0.14, COL.woodLight), box(0, 0.02, 0, w - 0.1, d - 0.12, 0.1, COL.plinth), box(0, 0, h - 0.04, w, d, 0.04, COL.white),
    ...Array.from({ length: n }, (_, i) => { const x = n === 1 ? 0 : (i ? 1 : -1) * w / 4; return [cyl(x, 0.03, h, r, 0.004, '#cfd9df'), ...tap(x, -d / 2 + 0.06, h)]; }).flat()];
};
const vanityOf = (name, inches) => ({ name, cat: 'Bathroom', w: +(inches * 0.0254).toFixed(3), d: 0.533, h: 0.864, parts: vanityParts });
// A kitchen sink in its base cabinet: one bowl or two, and optionally a farmhouse apron front.
const ksink = (w, d, h, bowls, apron) => {
  const sw = Math.min(w - 0.12, bowls === 2 ? 0.8 : 0.62), sd = Math.min(d - 0.2, 0.46), y = apron ? d / 2 - sd / 2 : 0.03;
  return [...cabinetBase(w, d, h), box(0, y, h, sw, sd, 0.008, apron ? COL.white : COL.steel),
    ...(bowls === 2 ? [-1, 1].map((k) => box(k * sw / 4, y, h + 0.008, sw / 2 - 0.05, sd - 0.07, 0.002, '#858b92')) : [box(0, y, h + 0.008, sw - 0.07, sd - 0.07, 0.002, apron ? '#d9dee1' : '#858b92')]),
    ...(apron ? [box(0, d / 2 + 0.005, h - 0.22, sw, 0.02, 0.23, COL.white)] : []), ...tap(0, -d / 2 + 0.07, h)];
};
const ksinkOf = (name, inches, bowls, apron) => ({ name, cat: 'Kitchen', w: +(inches * 0.0254).toFixed(3), d: 0.635, h: 0.914, parts: (w, d, h) => ksink(w, d, h, bowls, apron) });

function legs(w, d, h, t, c, inset = 0.05) {
  const lx = w / 2 - inset - t / 2, ly = d / 2 - inset - t / 2;
  return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => box(sx * lx, sy * ly, 0, t, t, h, c));
}

function table(w, d, h, top = COL.wood, leg = COL.woodDark) {
  return [...legs(w, d, h - 0.04, 0.06, leg), box(0, 0, h - 0.04, w, d, 0.04, top)];
}

function sofa(w, d, h) {
  const arm = Math.min(0.18, w * 0.15), back = 0.22, seat = 0.26;
  const inner = w - 2 * arm;
  const n = Math.max(1, Math.round(inner / 0.7));
  const cw = inner / n;
  const parts = [
    box(0, 0, 0.06, w, d, seat - 0.06, COL.fabricDark),
    box(0, -d / 2 + back / 2, seat, inner, back, h - seat, COL.fabric),
    box(-w / 2 + arm / 2, 0, seat, arm, d, 0.36, COL.fabric),
    box(w / 2 - arm / 2, 0, seat, arm, d, 0.36, COL.fabric),
  ];
  for (let i = 0; i < n; i++) {
    parts.push(box(-inner / 2 + cw * (i + 0.5), back / 2, seat, cw - 0.03, d - back - 0.03, 0.17, COL.fabricLight));
  }
  return parts;
}

function cabinetBase(w, d, h, top = COL.worktop) {
  const parts = [
    box(0, -0.03, 0, w, d - 0.08, 0.1, COL.plinth),
    box(0, -0.01, 0.1, w, d - 0.02, h - 0.14, COL.cabinet),
    box(0, 0, h - 0.04, w, d, 0.04, top),
  ];
  const n = Math.max(1, Math.round(w / 0.6));
  const mw = w / n;
  for (let i = 0; i < n; i++) {
    parts.push(box(-w / 2 + mw * (i + 0.5), d / 2 - 0.005, h - 0.2, mw * 0.4, 0.02, 0.02, COL.steel));
  }
  return parts;
}

function bed(w, d, h) {
  const parts = [
    box(0, 0, 0.08, w, d, 0.22, COL.wood),
    box(0, -d / 2 + 0.04, 0, w, 0.08, h, COL.woodDark),
    box(0, 0.03, 0.3, w - 0.08, d - 0.14, 0.2, COL.linen),
    box(0, d * 0.17, 0.5, w - 0.06, d * 0.58, 0.04, COL.blanket),
  ];
  const n = w > 1.2 ? 2 : 1;
  const pw = (w - 0.2) / n;
  for (let i = 0; i < n; i++) {
    parts.push(box(-(w - 0.2) / 2 + pw * (i + 0.5), -d / 2 + 0.4, 0.5, pw - 0.1, 0.42, 0.1, COL.white));
  }
  return parts;
}

/** Stair shapes offered by the Stairs tool, each a catalogue type. */
export const STAIRS = { straight: 'stair', l: 'stairL', u: 'stairU', spiral: 'stairSpiral' };
const RAIL = 0.9;
/** Handrail and baluster materials: name, colour, metalness (glass is drawn as clear panels). */
export const RAIL_MATS = {
  steel: ['Black steel', '#3a3f46', 0.5], stainless: ['Stainless steel', '#c3c8cd', 0.85], timber: ['Timber', '#9a6b3f', 0],
  brass: ['Brass', '#b6924c', 0.85], white: ['White painted', '#f1eee8', 0], glass: ['Glass panels', '#bfe3f0', 0],
};

/** Layout shared by the 3D steps and the walking line on the plan. */
function stairLayout(kind, w, d, h, it = {}) {
  const n = Math.max(2, Math.min(40, Math.round(it.steps ?? h / 0.18)));
  if (kind === 'l') {
    const fw = Math.max(0.5, Math.min(it.fw ?? 1, w - 0.3, d - 0.3)), L1 = d - fw, L2 = w - fw;
    const n1 = Math.max(1, Math.min(n - 2, Math.round(((n - 1) * L1) / (L1 + L2))));
    return { n, fw, L1, L2, n1, n2: n - 1 - n1 };
  }
  if (kind === 'u') {
    const g = 0.1, fw = (w - g) / 2, ld = Math.min(fw, d * 0.4), n1 = Math.max(1, Math.floor((n - 1) / 2));
    return { n, g, fw, ld, L: d - ld, n1, n2: n - 1 - n1 };
  }
  if (kind === 'spiral') return { n, R: Math.min(w, d) / 2, da: (Math.min(24, 400 / n) * Math.PI) / 180 };
  return { n };
}

/**
 * Steps of a stair. The bottom step is at the front (+y); L and U stairs climb the left side
 * first and turn right, spiral stairs turn clockwise on plan (item.flip mirrors all of them).
 */
function stair(w, d, h, it = {}, kind = 'straight') {
  const q = stairLayout(kind, w, d, h, it), rise = h / q.n, parts = [];
  const open = kind === 'spiral' || it.open, rail = it.rail ?? 'none';
  const tone = (i) => it.color ?? (i % 2 ? COL.wood : COL.woodLight);
  const hand = RAIL_MATS[it.railMat === 'glass' ? 'steel' : it.railMat] ?? RAIL_MATS.steel, bal = RAIL_MATS[it.balMat] ?? RAIL_MATS.steel;
  const glass = it.balMat === 'glass';
  const H = { m: hand[2] }, B = glass ? { op: 0.35 } : { m: bal[2] };
  // Handrails: one continuous run per side, through a point above each step.
  const runs = {};
  const railAt = (key, x, y, z) => (runs[key] ??= []).push([x, y, z]);
  // One step: centre, size, index; `along` is the direction of travel, `sides` the edges that take a rail.
  // `up` is the way the flight climbs ([x, y]); a landing has none.
  const step = (x, y, sw, sd, i, along, sides = [], keys = ['a', 'b'], up = [0, 0]) => {
    const top = (i + 1) * rise;
    // `step` ([rise, way up]) lets drawings show the block as a stair is built: a tread on a sloping waist slab.
    parts.push(open ? box(x, y, top - 0.05, sw, sd, 0.05, tone(i), kind === 'spiral' ? {} : { step: [up[0] || up[1] ? rise : 0, ...up, 1] }) : box(x, y, 0, sw, sd, top, tone(i), { step: [up[0] || up[1] ? rise : 0, ...up] }));
    sides.forEach((s, k) => {
      const [px, py] = along === 'y' ? [x + s * (sw / 2 - 0.03), y] : [x, y + s * (sd / 2 - 0.03)];
      // Balusters: a post on each step, or a glass panel the length of the tread.
      if (!glass) parts.push(box(px, py, top, 0.035, 0.035, RAIL, bal[1], B));
      railAt(keys[k], px, py, top + RAIL);
    });
  };
  // Which edges get a rail: [inner (open side), outer (wall side)] as -1/+1 across the flight.
  const pick = (inner, outer) => (rail === 'both' ? [inner, outer] : rail === 'one' ? [inner] : []);
  if (kind === 'l') {
    const x1 = -w / 2 + q.fw / 2, yb = -d / 2 + q.fw / 2;
    for (let i = 0; i < q.n1; i++) step(x1, d / 2 - (i + 0.5) * (q.L1 / q.n1), q.fw, q.L1 / q.n1, i, 'y', pick(1, -1), undefined, [0, -1]);
    step(x1, yb, q.fw, q.fw, q.n1, 'y');
    const lz = (q.n1 + 1) * rise + RAIL, e = 0.03;
    if (rail !== 'none') railAt('a', -w / 2 + q.fw - e, -d / 2 + q.fw - e, lz);
    if (rail === 'both') railAt('b', -w / 2 + e, -d / 2 + e, lz);
    for (let j = 0; j < q.n2; j++) step(-w / 2 + q.fw + (j + 0.5) * (q.L2 / q.n2), yb, q.L2 / q.n2, q.fw, q.n1 + 1 + j, 'x', pick(1, -1), undefined, [1, 0]);
  } else if (kind === 'u') {
    const x1 = -(q.g / 2 + q.fw / 2);
    for (let i = 0; i < q.n1; i++) step(x1, d / 2 - (i + 0.5) * (q.L / q.n1), q.fw, q.L / q.n1, i, 'y', pick(1, -1), undefined, [0, -1]);
    step(0, -d / 2 + q.ld / 2, w, q.ld, q.n1, 'y');
    const lz = (q.n1 + 1) * rise + RAIL, e = 0.03;
    if (rail !== 'none') { railAt('a', -q.g / 2 - e, -d / 2 + q.ld, lz); railAt('a', q.g / 2 + e, -d / 2 + q.ld, lz); }
    if (rail === 'both') { railAt('b', -w / 2 + e, -d / 2 + e, lz); railAt('b', w / 2 - e, -d / 2 + e, lz); }
    for (let j = 0; j < q.n2; j++) step(-x1, -d / 2 + q.ld + (j + 0.5) * (q.L / q.n2), q.fw, q.L / q.n2, q.n1 + 1 + j, 'y', pick(-1, 1), undefined, [0, 1]);
  } else if (kind === 'spiral') {
    const { R, da } = q, len = R - 0.06;
    parts.push(cyl(0, 0, 0, 0.07, h + RAIL, glass ? RAIL_MATS.steel[1] : bal[1], glass ? {} : B));
    for (let i = 0; i < q.n; i++) {
      const a = Math.PI / 2 - (i + 0.5) * da, top = (i + 1) * rise, c = Math.cos(a), sn = Math.sin(a);
      parts.push(box((c * (R + 0.06)) / 2, (sn * (R + 0.06)) / 2, top - 0.05, len, 2 * R * 0.62 * Math.tan(da / 2) + 0.06, 0.05, tone(i), { a, step: [0, 0, 0, 1] }));
      if (rail !== 'none') {
        if (!glass) parts.push(box(c * (R - 0.03), sn * (R - 0.03), top, 0.035, 0.035, RAIL, bal[1], B));
        railAt('a', c * (R - 0.03), sn * (R - 0.03), top + RAIL);
      }
    }
  } else {
    const tread = d / q.n;
    for (let i = 0; i < q.n; i++) step(0, d / 2 - (i + 0.5) * tread, w, tread, i, 'y', pick(-1, 1), undefined, [0, -1]);
  }
  for (const pts of Object.values(runs)) {
    if (pts.length < 2) continue;
    // Carry each end on by half a step, so the rail covers the first and last tread.
    const ext = (p, q2) => [p[0] + (p[0] - q2[0]) / 2, p[1] + (p[1] - q2[1]) / 2, p[2] + (p[2] - q2[2]) / 2];
    const line = [ext(pts[0], pts[1]), ...pts, ext(pts.at(-1), pts.at(-2))];
    const zs = line.map((p) => p[2]);
    // Glass infill: one pane under each stretch of rail, its top and bottom edges sloping with it.
    if (glass) {
      for (let k = 1; k < line.length; k++) {
        const [p, q2] = [line[k - 1], line[k]], lo = RAIL - 0.08, hi = 0.03;
        const pane = [[p[0], p[1], p[2] - lo], [q2[0], q2[1], q2[2] - lo], [q2[0], q2[1], q2[2] - hi], [p[0], p[1], p[2] - hi]];
        parts.push({ s: 'pane', pts: pane, c: bal[1], op: 0.35, x: 0, y: 0, z: Math.min(p[2], q2[2]) - lo, h: lo });
      }
    }
    parts.push({ s: 'rail', pts: line, r: 0.025, c: hand[1], m: hand[2], smooth: kind === 'spiral', x: 0, y: 0, z: Math.min(...zs), h: Math.max(...zs) - Math.min(...zs) });
  }
  return it.flip ? parts.map((p) => ({ ...p, x: -p.x, ...(p.a != null ? { a: Math.PI - p.a } : {}), ...(p.pts ? { pts: p.pts.map(([x, y, z]) => [-x, y, z]) } : {}) })) : parts;
}

/** The walking line of a stair on plan, bottom to top, in its own coordinates. */
export function stairPath(it) {
  const kind = CATALOG[it.type]?.stair, { w, d } = it, q = stairLayout(kind, w, d, it.h, it);
  let pts;
  if (kind === 'l') { const x = -w / 2 + q.fw / 2, y = -d / 2 + q.fw / 2; pts = [[x, d / 2 - 0.12], [x, y], [w / 2 - 0.2, y]]; }
  else if (kind === 'u') { const x = q.g / 2 + q.fw / 2, y = -d / 2 + q.ld / 2; pts = [[-x, d / 2 - 0.12], [-x, y], [x, y], [x, d / 2 - 0.2]]; }
  else if (kind === 'spiral') { pts = []; const m = q.n * 2; for (let i = 0; i <= m; i++) { const a = Math.PI / 2 - (i / m) * q.n * q.da; pts.push([Math.cos(a) * q.R * 0.62, Math.sin(a) * q.R * 0.62]); } }
  else pts = [[0, d / 2 - 0.12], [0, -d / 2 + 0.2]];
  return it.flip ? pts.map(([x, y]) => [-x, y]) : pts;
}

/**
 * The balustrade round a stair's opening in the floor above, in the stair's own coordinates
 * with heights from that floor. The edge where the stair arrives is left open; `walled(x, y)`
 * says whether a point is against a wall, where no balustrade is needed.
 */
export function stairGuard(it, walled = () => false) {
  const kind = CATALOG[it.type]?.stair, { w, d } = it, q = stairLayout(kind, w, d, it.h, it);
  const m = 0.1, a = w / 2 + m, b = d / 2 + m, f = it.flip ? -1 : 1, GH = 1.0;
  // The four edges as [from, to]; the arrival gap is cut out of one of them.
  let edges = [[[-a, -b], [a, -b]], [[a, -b], [a, b]], [[a, b], [-a, b]], [[-a, b], [-a, -b]]];
  const cut = (n, from, to) => { const [p, r] = edges[n]; edges[n] = null; const out = []; if (Math.hypot(from[0] - p[0], from[1] - p[1]) > 0.15) out.push([p, from]); if (Math.hypot(r[0] - to[0], r[1] - to[1]) > 0.15) out.push([to, r]); edges.push(...out); };
  if (kind === 'l') cut(1, [a, -b], [a, -d / 2 + q.fw + m]);           // top of the second flight, on the right
  else if (kind === 'u') cut(2, [a, b], [q.g / 2, b]);                 // return flight, front right
  else if (kind === 'spiral') { const t = Math.PI / 2 - q.n * q.da, c = Math.cos(t), s = Math.sin(t); edges[Math.abs(c) > Math.abs(s) ? (c > 0 ? 1 : 3) : s > 0 ? 2 : 0] = null; }
  else edges[0] = null;                                                 // straight: top at the back
  const hand = RAIL_MATS[it.railMat === 'glass' ? 'steel' : it.railMat] ?? RAIL_MATS.steel, bal = RAIL_MATS[it.balMat] ?? RAIL_MATS.steel;
  const glass = it.balMat === 'glass', parts = [];
  for (const e of edges) {
    if (!e) continue;
    const [p, r] = e.map(([x, y]) => [x * f, y]);
    if (walled((p[0] + r[0]) / 2, (p[1] + r[1]) / 2)) continue;
    const len = Math.hypot(r[0] - p[0], r[1] - p[1]), n = Math.max(1, Math.round(len / (glass ? 1.2 : 0.12)));
    for (let k = 0; k <= n; k++) {
      const x = p[0] + ((r[0] - p[0]) * k) / n, y = p[1] + ((r[1] - p[1]) * k) / n;
      const post = k === 0 || k === n;
      if (!glass || post) parts.push(box(x, y, 0, post ? 0.05 : 0.03, post ? 0.05 : 0.03, GH, glass ? hand[1] : bal[1], { m: glass ? hand[2] : bal[2] }));
    }
    if (glass) parts.push({ s: 'pane', pts: [[p[0], p[1], 0.08], [r[0], r[1], 0.08], [r[0], r[1], GH - 0.03], [p[0], p[1], GH - 0.03]], c: bal[1], op: 0.35, x: 0, y: 0, z: 0.08, h: GH });
    parts.push({ s: 'rail', pts: [[p[0], p[1], GH], [(p[0] + r[0]) / 2, (p[1] + r[1]) / 2, GH], [r[0], r[1], GH]], r: 0.025, c: hand[1], m: hand[2], x: 0, y: 0, z: GH, h: 0.05 });
  }
  return parts;
}

/** How many steps a stair has, and the height of each. */
export function stairSteps(it) {
  const n = stairLayout(CATALOG[it.type]?.stair, it.w, it.d, it.h, it).n;
  return { n, rise: it.h / n };
}

export const CATEGORIES = ['Imported', 'Structure', 'Sofas & armchairs', 'Chairs & stools', 'Tables', 'Desks & office', 'Beds', 'Wardrobes & storage', 'Kitchen units', 'Appliances', 'Bathroom', 'Lighting', 'Equipment & leisure', 'Rugs & plants', 'Garden & outdoor'];

export const CATALOG = {
  // Stairs come from the Stairs tool.
  stair: { name: 'Straight stairs', cat: 'Structure', w: 0.9144, d: 4.05, h: 2.7, stair: 'straight', hidden: true, parts: (w, d, h, it) => stair(w, d, h, it, 'straight') },
  stairL: { name: 'L-shaped stairs', cat: 'Structure', w: 2.6, d: 3.0, h: 2.7, stair: 'l', hidden: true, parts: (w, d, h, it) => stair(w, d, h, it, 'l') },
  stairU: { name: 'U-shaped stairs', cat: 'Structure', w: 2.1, d: 3.2, h: 2.7, stair: 'u', hidden: true, parts: (w, d, h, it) => stair(w, d, h, it, 'u') },
  stairSpiral: { name: 'Spiral stairs', cat: 'Structure', w: 1.8, d: 1.8, h: 2.7, stair: 'spiral', hidden: true, parts: (w, d, h, it) => stair(w, d, h, it, 'spiral') },
  // Roofs are placed like any object, on the storey above the walls they cover. Width and depth
  // are the walls underneath (the eaves overhang them); height is the rise to the ridge.
  column: {
    name: 'Column', cat: 'Structure', w: 0.5, d: 0.5, h: 3,
    parts: (w, d, h) => [box(0, 0, 0, w, d, 0.18, COL.white), cyl(0, 0, 0.18, Math.min(w, d) * 0.38, h - 0.4, COL.white), box(0, 0, h - 0.22, w, d, 0.22, COL.white)],
  },
  // A plain coloured block: lintels, canopies, cladding panels, plinths, steps.
  block: { name: 'Block', cat: 'Structure', w: 1.2, d: 0.3, h: 0.4, tint: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.stone)] },
  // These two sit on whatever roof is under them (`View3D.buildOnRoof`); the block is their plan shape.
  rooflight: { name: 'Rooflight', cat: 'Structure', w: 0.8, d: 1.2, h: 0.1, onRoof: 'light', parts: (w, d, h) => [box(0, 0, 0, w, d, h, '#a9cfe2'), box(0, 0, h, w * 0.04, d, 0.001, '#5d646c'), box(0, 0, h, w, d * 0.03, 0.001, '#5d646c')] },
  dormer: { name: 'Dormer', cat: 'Structure', w: 1.8, d: 2.2, h: 1.8, onRoof: 'dormer', parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.stone), box(0, 0, h, w * 0.03, d, 0.001, '#7a4b3a')] },
  // Cuts the floor of its storey: double-height rooms and stairwells.
  void: { name: 'Floor opening', cat: 'Structure', w: 3, d: 3, h: 0.02, flat: true, hole: true, parts: (w, d) => [box(0, 0, 0, w, d, 0.001, '#ffffff'), box(0, 0, 0.001, w * 0.06, d * 0.9, 0.001, '#9aa1ac'), box(0, 0, 0.001, w * 0.9, d * 0.06, 0.001, '#9aa1ac')] },
  chimney: {
    name: 'Chimney', cat: 'Structure', w: 1.1, d: 0.7, h: 4,
    parts: (w, d, h) => [box(0, 0, 0, w, d, h - 0.25, COL.brick), box(0, 0, h - 0.25, w + 0.16, d + 0.16, 0.14, COL.stone),
      cyl(-w / 4, 0, h - 0.11, 0.13, 0.36, COL.pot), cyl(w / 4, 0, h - 0.11, 0.13, 0.36, COL.pot)],
  },
  // Site surfaces lie flat on the ground; a lawn is picked by its edge so the plan over it still pans.
  lawn: { name: 'Lawn', cat: 'Garden & outdoor', w: 10, d: 8, h: 0.02, flat: true, ground: true, tint: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.grass)] },
  paving: { name: 'Paving', cat: 'Garden & outdoor', w: 4, d: 3, h: 0.05, flat: true, tint: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.stone)] },
  driveway: { name: 'Driveway', cat: 'Garden & outdoor', w: 3.5, d: 8, h: 0.045, flat: true, tint: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, '#5c5f63')] },
  path: { name: 'Path', cat: 'Garden & outdoor', w: 1.2, d: 5, h: 0.055, flat: true, tint: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, '#c9c2b4')] },
  patio: { name: 'Patio', cat: 'Garden & outdoor', w: 4, d: 3, h: 0.06, flat: true, tint: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, '#b9a995')] },
  flowerBed: { name: 'Planting bed', cat: 'Garden & outdoor', w: 3, d: 1, h: 0.08, flat: true, tint: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, '#5d4a3a')] },
  gravel: { name: 'Gravel', cat: 'Garden & outdoor', w: 6, d: 4, h: 0.04, flat: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.gravel)] },
  pool: {
    name: 'Swimming pool', cat: 'Garden & outdoor', w: 10, d: 4.5, h: 0.09, flat: true,
    parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.stone), box(0, 0, h, w - 0.7, d - 0.7, 0.004, '#5fb4d6')],
  },
  roofHip: { name: 'Hip roof', cat: 'Structure', w: 8, d: 6, h: 2.2, roof: 'hip', hidden: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.roof)] },
  roofGable: { name: 'Gable roof', cat: 'Structure', w: 6, d: 8, h: 2.2, roof: 'gable', hidden: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.roof)] },
  roofShed: { name: 'Shed roof', cat: 'Structure', w: 8, d: 6, h: 2.2, roof: 'shed', hidden: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.roof)] },
  roofFlat: { name: 'Flat roof', cat: 'Structure', w: 8, d: 6, h: 2.2, roof: 'flat', hidden: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.roof)] },
  roofMansard: { name: 'Mansard roof', cat: 'Structure', w: 8, d: 6, h: 2.2, roof: 'mansard', hidden: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.roof)] },
  roofSaltbox: { name: 'Saltbox roof', cat: 'Structure', w: 6, d: 8, h: 2.2, roof: 'saltbox', hidden: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.roof)] },
  roofPyramid: { name: 'Pyramid roof', cat: 'Structure', w: 6, d: 6, h: 2.2, roof: 'pyramid', hidden: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.roof)] },
  roofButterfly: { name: 'Butterfly roof', cat: 'Structure', w: 6, d: 8, h: 2.2, roof: 'butterfly', hidden: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.roof)] },
  roofGambrel: { name: 'Gambrel roof', cat: 'Structure', w: 8, d: 6, h: 2.2, roof: 'gambrel', hidden: true, parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.roof)] },

  sofa: { name: 'Sofa', cat: 'Equipment & leisure', w: 2.2, d: 0.95, h: 0.82, parts: sofa },
  armchair: { name: 'Armchair', cat: 'Equipment & leisure', w: 0.95, d: 0.9, h: 0.82, parts: sofa },
  coffeeTable: { name: 'Coffee table', cat: 'Equipment & leisure', w: 1.1, d: 0.6, h: 0.42, parts: (w, d, h) => table(w, d, h) },
  tvUnit: {
    name: 'TV unit', cat: 'Equipment & leisure', w: 1.6, d: 0.42, h: 0.45,
    parts: (w, d, h) => [
      box(0, 0, 0.04, w, d, h - 0.04, COL.woodDark),
      box(0, 0, h, 0.3, 0.2, 0.03, COL.black),
      box(0, -0.02, h + 0.03, Math.min(w * 0.85, 1.4), 0.05, 0.72, COL.black),
    ],
  },
  bookshelf: {
    name: 'Bookshelf', cat: 'Equipment & leisure', w: 0.9, d: 0.32, h: 1.9,
    parts: (w, d, h) => {
      const parts = [
        box(-w / 2 + 0.015, 0, 0, 0.03, d, h, COL.wood),
        box(w / 2 - 0.015, 0, 0, 0.03, d, h, COL.wood),
        box(0, -d / 2 + 0.01, 0, w - 0.06, 0.02, h, COL.woodDark),
      ];
      const n = Math.max(2, Math.round(h / 0.38));
      for (let i = 0; i <= n; i++) {
        const z = (h - 0.03) * (i / n);
        parts.push(box(0, 0.01, z, w - 0.06, d - 0.02, 0.03, COL.wood));
        if (i < n) parts.push(box(-w * 0.12, 0.02, z + 0.03, w * 0.5, d * 0.6, (h / n) * 0.6, ['#a0524a', '#4d6e8f', '#c9a44f'][i % 3]));
      }
      return parts;
    },
  },

  counter: { name: 'Counter', cat: 'Kitchen', w: 1.2, d: 0.62, h: 0.9, parts: (w, d, h) => cabinetBase(w, d, h) },
  sinkCounter: {
    name: 'Sink', cat: 'Kitchen', w: 1.2, d: 0.62, h: 0.9,
    parts: (w, d, h) => [
      ...cabinetBase(w, d, h),
      box(0, 0.02, h, Math.min(0.6, w - 0.2), d - 0.24, 0.008, COL.steel),
      box(0, 0.02, h + 0.008, Math.min(0.5, w - 0.3), d - 0.32, 0.002, '#858b92'),
      cyl(0, -d / 2 + 0.07, h, 0.016, 0.26, COL.steel),
      box(0, -d / 2 + 0.14, h + 0.24, 0.025, 0.16, 0.025, COL.steel),
    ],
  },
  stove: {
    name: 'Stove', cat: 'Kitchen', w: 0.6, d: 0.62, h: 0.9,
    parts: (w, d, h) => [
      box(0, -0.03, 0, w, d - 0.08, 0.1, COL.plinth),
      box(0, -0.01, 0.1, w, d - 0.02, h - 0.14, COL.steel),
      box(0, 0, h - 0.04, w, d, 0.04, COL.worktop),
      box(0, d / 2 - 0.005, 0.2, w - 0.1, 0.014, 0.46, COL.black),
      box(0, d / 2 + 0.01, 0.72, w - 0.14, 0.02, 0.02, COL.steel),
      box(0, 0, h, w - 0.06, d - 0.1, 0.008, COL.black),
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => cyl(sx * w * 0.22, sy * d * 0.19, h + 0.008, 0.075, 0.004, '#6b6f75')),
    ],
  },
  fridge: {
    name: 'Fridge', cat: 'Kitchen', w: 0.7, d: 0.7, h: 1.9,
    parts: (w, d, h) => [
      box(0, -0.02, 0, w, d - 0.04, h, '#c9cdd2'),
      box(0, d / 2 - 0.02, 0.04, w - 0.01, 0.04, h * 0.36, COL.steel),
      box(0, d / 2 - 0.02, 0.06 + h * 0.36, w - 0.01, 0.04, h * 0.62 - 0.08, COL.steel),
      box(-w / 2 + 0.06, d / 2 + 0.015, h * 0.5, 0.025, 0.03, 0.45, '#8d9399'),
      box(-w / 2 + 0.06, d / 2 + 0.015, h * 0.2, 0.025, 0.03, 0.18, '#8d9399'),
    ],
  },
  island: {
    name: 'Kitchen island', cat: 'Kitchen', w: 2.0, d: 0.95, h: 0.9,
    parts: (w, d, h) => [
      box(0, 0, 0, w - 0.12, d - 0.16, 0.1, COL.plinth),
      box(0, 0, 0.1, w - 0.06, d - 0.08, h - 0.15, COL.cabinet),
      box(0, 0, h - 0.05, w, d, 0.05, COL.woodLight),
    ],
  },

  diningTable: { name: 'Dining table', cat: 'Tables', w: 1.8, d: 0.9, h: 0.75, parts: (w, d, h) => table(w, d, h, COL.woodLight, COL.wood) },
  roundTable: {
    name: 'Round table', cat: 'Tables', w: 1.1, d: 1.1, h: 0.75,
    parts: (w, d, h) => [cyl(0, 0, 0, 0.22, 0.03, COL.woodDark), cyl(0, 0, 0.03, 0.05, h - 0.07, COL.woodDark), cyl(0, 0, h - 0.04, Math.min(w, d) / 2, 0.04, COL.woodLight)],
  },
  chair: {
    name: 'Chair', cat: 'Tables', w: 0.45, d: 0.48, h: 0.9,
    parts: (w, d, h) => [...legs(w, d, 0.43, 0.04, COL.woodDark, 0.02), box(0, 0, 0.43, w, d, 0.05, COL.fabric), box(0, -d / 2 + 0.025, 0.48, w, 0.05, h - 0.48, COL.woodDark)],
  },
  desk: {
    name: 'Desk', cat: 'Tables', w: 1.3, d: 0.65, h: 0.75,
    parts: (w, d, h) => [...table(w, d, h), box(w / 2 - 0.25, 0, h - 0.34, 0.4, d - 0.1, 0.3, COL.woodDark)],
  },

  bedDouble: { name: 'Double bed', cat: 'Beds', w: 1.6, d: 2.05, h: 1.0, parts: bed },
  bedSingle: { name: 'Single bed', cat: 'Beds', w: 0.95, d: 2.05, h: 0.9, parts: bed },
  nightstand: {
    name: 'Nightstand', cat: 'Beds', w: 0.45, d: 0.4, h: 0.5,
    parts: (w, d, h) => [box(0, 0, 0.05, w, d, h - 0.05, COL.wood), box(0, d / 2, h * 0.6, 0.1, 0.02, 0.02, COL.steel), cyl(0, 0, h, 0.07, 0.02, COL.black), cyl(0, 0, h + 0.02, 0.012, 0.2, COL.black), cyl(0, 0, h + 0.2, 0.11, 0.15, '#f2e2b8')],
  },
  wardrobe: {
    name: 'Wardrobe', cat: 'Beds', w: 1.8, d: 0.6, h: 2.1,
    parts: (w, d, h) => {
      const parts = [box(0, -0.01, 0, w, d - 0.02, h, COL.woodLight)];
      const n = Math.max(1, Math.round(w / 0.6));
      const dw = w / n;
      for (let i = 0; i < n; i++) {
        const cx = -w / 2 + dw * (i + 0.5);
        parts.push(box(cx, d / 2 - 0.01, 0.06, dw - 0.015, 0.02, h - 0.08, COL.white));
        parts.push(box(cx + (i % 2 ? -1 : 1) * (dw / 2 - 0.06), d / 2 + 0.01, h * 0.45, 0.02, 0.025, 0.25, COL.steel));
      }
      return parts;
    },
  },

  toilet: {
    name: 'Toilet', cat: 'Bathroom', w: 0.4, d: 0.68, h: 0.8,
    parts: (w, d, h) => [
      box(0, -d / 2 + 0.09, 0.36, w, 0.18, h - 0.36, COL.white),
      box(0, -0.02, 0, w * 0.55, d * 0.55, 0.36, COL.white),
      cyl(0, d / 2 - w / 2, 0.3, w / 2, 0.1, COL.white),
      box(0, -0.06, 0.3, w, d * 0.36, 0.1, COL.white),
      cyl(0, d / 2 - w / 2, 0.4, w / 2 - 0.05, 0.012, '#d5dde2'),
    ],
  },
  bathtub: {
    name: 'Bathtub', cat: 'Bathroom', w: 1.7, d: 0.75, h: 0.58,
    parts: (w, d, h) => [
      box(0, 0, 0, w, d, h, COL.white),
      box(0, 0, h, w - 0.16, d - 0.16, 0.004, COL.water),
      cyl(-w / 2 + 0.06, 0, h, 0.018, 0.14, COL.steel),
      box(-w / 2 + 0.11, 0, h + 0.12, 0.12, 0.025, 0.025, COL.steel),
    ],
  },
  washbasin: {
    name: 'Washbasin', cat: 'Bathroom', w: 0.7, d: 0.48, h: 0.85,
    parts: (w, d, h) => [
      box(0, -0.01, 0.2, w - 0.04, d - 0.04, h - 0.26, COL.woodLight),
      box(0, 0, h - 0.06, w, d, 0.06, COL.white),
      cyl(0, 0.03, h, Math.min(w, d) * 0.34, 0.004, '#cfd9df'),
      cyl(0, -d / 2 + 0.06, h, 0.014, 0.16, COL.steel),
      box(0, -d / 2 + 0.11, h + 0.14, 0.02, 0.1, 0.02, COL.steel),
      box(0, -d / 2 + 0.012, 1.15, w, 0.02, 0.7, '#d3e9f3'),
    ],
  },
  shower: {
    name: 'Shower', cat: 'Bathroom', w: 0.9, d: 0.9, h: 2.0,
    parts: (w, d, h) => [
      box(0, 0, 0, w, d, 0.06, COL.white),
      box(w / 2 - 0.01, 0, 0.06, 0.02, d, h - 0.06, COL.glass, { op: 0.3 }),
      box(0, d / 2 - 0.01, 0.06, w, 0.02, h - 0.06, COL.glass, { op: 0.3 }),
      cyl(-w / 2 + 0.06, -d / 2 + 0.06, 0.06, 0.014, h - 0.1, COL.steel),
      cyl(-w / 2 + 0.17, -d / 2 + 0.17, h - 0.08, 0.1, 0.02, COL.steel),
      cyl(0, 0, 0.06, 0.04, 0.003, '#8d9399'),
    ],
  },

  plant: {
    name: 'Plant', cat: 'Decor', w: 0.6, d: 0.6, h: 1.2,
    parts: (w, d, h) => {
      const r = Math.min(w, d) / 2;
      return [
        cyl(0, 0, 0, r * 0.55, h * 0.25, COL.pot),
        cyl(0, 0, h * 0.25, r * 0.07, h * 0.25, COL.woodDark),
        sph(0, 0, h * 0.42, r, COL.green),
        sph(r * 0.3, r * 0.15, h * 0.66, r * 0.68, COL.greenLight),
      ];
    },
  },
  rug: {
    name: 'Rug', cat: 'Decor', w: 2.4, d: 1.6, h: 0.015, flat: true, tint: 'first',
    parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.rug), box(0, 0, h, w - 0.3, d - 0.3, 0.002, COL.rugLight)],
  },
  // Area rugs in the sizes they are sold in (feet). Drag a corner on the plan, or type a size, to change one.
  rug5x8: rugOf('Area rug 5 × 8 ft', 8, 5, '#7d8fa3', '#e6e1d6'),
  rug8x10: rugOf('Area rug 8 × 10 ft', 10, 8, '#a8624f', '#e8d5b5'),
  rug9x12: rugOf('Area rug 9 × 12 ft', 12, 9, '#6d7f6a', '#e3dcc8'),
  rugRunner: rugOf('Runner 2½ × 8 ft', 8, 2.5, '#8a5a52', '#e2cdb0'),
  bathMat: rugOf('Bath mat 20 × 30 in', 2.5, 1.67, '#9fb4c2', '#dfe8ee'),
  rugRound: {
    name: 'Round rug 6 ft', cat: 'Decor', w: 1.83, d: 1.83, h: 0.015, flat: true, tint: 'first',
    parts: (w, d, h) => [cyl(0, 0, 0, Math.min(w, d) / 2, h, '#b08a5c'), cyl(0, 0, h, Math.max(0.05, Math.min(w, d) / 2 - 0.15), 0.002, '#ead9bd')],
  },
  // Bathroom and kitchen fixtures in U.S. sizes; each follows the width and depth it is given.
  tubAlcove: { name: 'Alcove bathtub 60 × 30 in', cat: 'Bathroom', w: 1.524, d: 0.762, h: 0.51, parts: (w, d, h) => tub(w, d, h) },
  tubSoaking: { name: 'Soaking tub 66 × 36 in', also: 'bathtub bath', cat: 'Bathroom', w: 1.676, d: 0.914, h: 0.58, parts: (w, d, h) => tub(w, d, h) },
  tubFree: {
    name: 'Freestanding tub 67 × 32 in', also: 'bathtub bath', cat: 'Bathroom', w: 1.7, d: 0.81, h: 0.6,
    parts: (w, d, h) => { const r = d / 2, L = Math.max(0.02, w - d); return [
      box(0, 0, 0.03, L, d, h - 0.03, COL.white), cyl(-L / 2, 0, 0.03, r, h - 0.03, COL.white), cyl(L / 2, 0, 0.03, r, h - 0.03, COL.white),
      box(0, 0, h, L, d - 0.14, 0.004, COL.water), cyl(-L / 2, 0, h, r - 0.07, 0.004, COL.water), cyl(L / 2, 0, h, r - 0.07, 0.004, COL.water),
      cyl(0, -d / 2 - 0.08, 0, 0.02, h + 0.25, COL.steel), box(0, -d / 2 + 0.02, h + 0.23, 0.03, 0.2, 0.03, COL.steel)]; },
  },
  tubCorner: {
    name: 'Corner tub 60 × 60 in', also: 'bathtub bath', cat: 'Bathroom', w: 1.524, d: 1.524, h: 0.56,
    parts: (w, d, h) => [box(0, 0, 0, w, d, h, COL.white), cyl(0.04, 0.04, h, Math.min(w, d) / 2 - 0.16, 0.004, COL.water), cyl(-w / 2 + 0.14, -d / 2 + 0.14, h, 0.02, 0.14, COL.steel)],
  },
  shower36: { name: 'Shower stall 36 × 36 in', cat: 'Bathroom', w: 0.914, d: 0.914, h: 2.0, parts: (w, d, h) => shower(w, d, h) },
  shower60: { name: 'Walk-in shower 60 × 32 in', cat: 'Bathroom', w: 1.524, d: 0.813, h: 2.0, parts: (w, d, h) => shower(w, d, h) },
  sinkPedestal: {
    name: 'Pedestal sink 24 in', cat: 'Bathroom', w: 0.61, d: 0.48, h: 0.86,
    parts: (w, d, h) => [cyl(0, -0.04, 0, 0.09, h - 0.18, COL.white), box(0, 0, h - 0.18, w, d, 0.18, COL.white), cyl(0, 0.03, h, Math.min(w, d) * 0.36, 0.004, '#cfd9df'), ...tap(0, -d / 2 + 0.06, h)],
  },
  sinkWall: {
    name: 'Wall-mounted sink 20 in', cat: 'Bathroom', w: 0.51, d: 0.43, h: 0.86,
    parts: (w, d, h) => [box(0, 0, h - 0.16, w, d, 0.16, COL.white), cyl(0, 0.03, h, Math.min(w, d) * 0.36, 0.004, '#cfd9df'), cyl(0, -d / 2 + 0.1, h - 0.5, 0.025, 0.34, COL.steel), ...tap(0, -d / 2 + 0.06, h)],
  },
  vanity24: vanityOf('Vanity 24 in', 24), vanity36: vanityOf('Vanity 36 in', 36), vanity48: vanityOf('Vanity 48 in', 48),
  vanity60: vanityOf('Double vanity 60 in', 60), vanity72: vanityOf('Double vanity 72 in', 72),
  ksinkSingle: ksinkOf('Kitchen sink, single bowl, 30 in base', 30, 1),
  ksinkDouble: ksinkOf('Kitchen sink, double bowl, 36 in base', 36, 2),
  ksinkFarm: ksinkOf('Farmhouse sink, 36 in base', 36, 1, true),
  ksinkBar: ksinkOf('Bar or prep sink, 18 in base', 18, 1),
  ksinkIsland: { name: 'Island with sink 72 × 36 in', cat: 'Kitchen', w: 1.829, d: 0.914, h: 0.914, parts: (w, d, h) => ksink(w, d, h, 2) },
  sinkUtility: {
    name: 'Laundry sink 24 in', cat: 'Kitchen', w: 0.61, d: 0.61, h: 0.86,
    parts: (w, d, h) => [...legs(w, d, h - 0.33, 0.04, COL.steel), box(0, 0, h - 0.33, w, d, 0.33, COL.white), box(0, 0.01, h, w - 0.1, d - 0.12, 0.004, '#cfd9df'), ...tap(0, -d / 2 + 0.05, h)],
  },
  floorLamp: {
    name: 'Floor lamp', cat: 'Decor', w: 0.4, d: 0.4, h: 1.6,
    parts: (w, d, h) => [cyl(0, 0, 0, 0.14, 0.03, COL.black), cyl(0, 0, 0.03, 0.012, h - 0.33, COL.black), cyl(0, 0, h - 0.3, Math.min(w, d) / 2, 0.3, '#f2e2b8')],
  },
};

// The built-in shapes above are grouped with the model library's categories.
const RECAT = {
  sofa: 'Sofas & armchairs', armchair: 'Sofas & armchairs', coffeeTable: 'Tables', tvUnit: 'Wardrobes & storage', bookshelf: 'Wardrobes & storage',
  diningTable: 'Tables', roundTable: 'Tables', chair: 'Chairs & stools', desk: 'Desks & office',
  bedDouble: 'Beds', bedSingle: 'Beds', nightstand: 'Tables', wardrobe: 'Wardrobes & storage',
  plant: 'Rugs & plants', rug: 'Rugs & plants', floorLamp: 'Lighting',
  rug5x8: 'Rugs & plants', rug8x10: 'Rugs & plants', rug9x12: 'Rugs & plants', rugRunner: 'Rugs & plants', rugRound: 'Rugs & plants', bathMat: 'Rugs & plants',
  tubAlcove: 'Bathroom', tubSoaking: 'Bathroom', tubFree: 'Bathroom', tubCorner: 'Bathroom', shower36: 'Bathroom', shower60: 'Bathroom',
  sinkPedestal: 'Bathroom', sinkWall: 'Bathroom', vanity24: 'Bathroom', vanity36: 'Bathroom', vanity48: 'Bathroom', vanity60: 'Bathroom', vanity72: 'Bathroom',
  ksinkSingle: 'Kitchen units', ksinkDouble: 'Kitchen units', ksinkFarm: 'Kitchen units', ksinkBar: 'Kitchen units', ksinkIsland: 'Kitchen units', sinkUtility: 'Kitchen units',
};
for (const [type, cat] of Object.entries(RECAT)) { CATALOG[type].cat = cat; CATALOG[type].basic = true; }
for (const def of Object.values(CATALOG)) {
  if (def.cat === 'Kitchen') def.cat = /fridge|stove/i.test(def.name) ? 'Appliances' : 'Kitchen units';
  if (def.cat === 'Decor') def.cat = 'Rugs & plants';
}

// 3D models from Poly Haven and the Sweet Home 3D model libraries. Until a model has loaded, and in
// plan exports and elevations, an item is represented by its bounding box.
// The library is for space planning: furniture, casework, fixtures and large equipment. Small
// props, clothing, road pieces and the like stay loadable (a saved project may use one) but are
// not listed. Categories are worked out from what a thing is, not which pack it came from.
const NOT_LISTED = /\b(frame|picture|road|lanes?|crossroad|parking|railroad|rail crossing|pedestrian|arrow|bridge|highway|bump|sidewalk|edge|wire|heap|symbol|sphere|newspaper|racket|pliers|saw|shovel|tool|grinder|bread|bowl|bottles?|basket|box|clothes heap|dress|jacket|short|trousers|hanging|sleeping bag|train|xylophone|blocks|doll|rocking horse|litter|suitcase|cinder|crate|barrel|pallet|container|cornice|arch|beam|polygonal roof|slate roof|imac|monitor|keyboard|microphone|stereo|amplifier|projector|vacuum|fryer|coffee machine|ironing|dart|cage|cat tree|doormat|bathmat|grab bar|shower head|faucet|towel rack|clothes lines?|cloth lines|antenna|flag|mailbox|motorbike|trashcan|pole|basketball|football goal|diving|pool ladder|tent|barnum|chimney|slope|rail|contemporary living room|drums|air mattress|ladder|trunck|flipper|blind|curtain rod|punching|pump|mower|wheelchair|tablecloth|gnome|folding table and chair|child hut|children game|game|snow|flashlight|traffic|switch|camping|oil lamp|brush|dispenser|little lamp|painting light|christmas|artwork|vase)\b/i;
const RULES = [
  ['Structure', /stair|escalator|lift\b/],
  ['Equipment & leisure', /piano|organ|fireplace|aquarium|treadmill|bike|fitness|abdominal|pool table|football table|table tennis|sewing|water heater|internal unit|clothes horse|step ladder/],
  ['Lighting', /lamp|light|chandelier|pendant|fluorescent/],
  ['Garden & outdoor', /tree|palm|\bpine\b|birch|acacia|bamboo|poplar|maple|beech|cypress|aspen|tupelo|ficus|hydrangea|bush|hedge|blossom|fence|gate|pergola|awning|greenhouse|garden|deck|beach|swimming|pool lounge|jacuzzi|fountain|barbecue|grill|hammock|umbrella|swing|dog house|picnic|cafe|concrete bench|painted bench|plant box|flower box|street light|park light|external unit|railing|balustrade|handrail|sauna/],
  ['Bathroom', /bath|toilet|washbasin|basin|shower|bidet|vanity|lavatory|towel|mirror cabinet|cupboard mirror/],
  ['Appliances', /fridge|refrigerator|freezer|oven|cooker|stove|hob|cooktop|hood|dishwasher|washing|washer|dryer|microwave|television|\btv\b|radiator|heater|furnace|air conditioning|ceiling fan/],
  ['Kitchen units', /cabinet with (basin|sink)|sink|island|pantry|lower cabinet|upper cabinet|corner cabinet|drawers cabinet|\bgray |\bred |wood (corner|drawer|glass|lower|upper|pantry)|counter|kitchen|bar table|cart|waitress|corner shelves/],
  ['Beds', /\bbed\b|bunk|crib|futon|daybed|trundle|mezzanine/],
  ['Sofas & armchairs', /sofa|couch|armchair|settee|ottoman|puff|pouf|lounge chair|upholstered|recliner/],
  ['Desks & office', /desk|office|filing|photocopier|printer|white board|safe|school|class seat|pc table|technical table|secretary/],
  ['Chairs & stools', /chair|stool|bench|seat/],
  ['Tables', /table|nightstand/],
  ['Wardrobes & storage', /wardrobe|bookcase|bookshel|shel[fv]|cabinet|cupboard|dresser|chest|commode|sideboard|rack|drawer|storage|locker|hat and coat/],
  ['Rugs & plants', /rug|carpet|tatami|plant|fern|yucca|bonsai|spathiphyllum|mirror|curtain|screen|clock/],
];
function classify(m) {
  if (m.brand) return { cat: m.cat, hidden: false, brand: m.brand }; // supplied sets come ready sorted
  const name = m.name.toLowerCase();
  // Ceiling and wall fittings are small on plan but belong; other things under 45 cm are props.
  const small = Math.max(m.w, m.d) < 0.45 && !/lamp|light|chandelier|pendant|toilet|basin|stool|radiator/.test(name);
  const cat = (name.includes('table') && /bar|kitchen/.test(name) ? 'Tables' : null) ?? RULES.find(([, re]) => re.test(name))?.[0];
  return { cat: cat ?? 'Equipment & leisure', hidden: small || NOT_LISTED.test(name) || !cat };
}

for (const [id, m] of Object.entries(MODELS)) {
  CATALOG['m_' + id] = {
    ...classify(m),
    name: m.name, w: m.w, d: m.d, h: m.h, model: m.file ?? id, z: m.z, ceiling: m.ceiling,
    parts: (w, d, h) => [box(0, 0, 0, w, d, h, '#cfc8bb')],
  };
}

/** Add (or fill in) a model from the full IKEA catalogue. Listed in the main library only once it has been used. */
const IKEA_CATS = { 'Storage furniture': 'Wardrobes & storage', 'Tables & chairs': 'Tables', Kitchens: 'Kitchen units', 'Baby & children': 'Beds', 'Living room seating': 'Sofas & armchairs',
  'Office furniture': 'Desks & office', 'Outdoor living': 'Garden & outdoor', Decoration: 'Rugs & plants', 'Beds & mattresses': 'Beds', 'Bathroom furniture & storage': 'Bathroom',
  'Home storage & organisation': 'Wardrobes & storage', Lighting: 'Lighting', 'Home textiles & rugs': 'Rugs & plants', 'Plants & plant pots': 'Rugs & plants' };
export function registerIkea(m) {
  const type = 'm_ikea_' + m.no, old = CATALOG[type];
  if (old && !old.stub) return old;                // already part of the built-in set
  const cat = m.cat === 'Outdoor living' ? 'Garden & outdoor' : RULES.find(([, re]) => re.test(m.name.toLowerCase()))?.[0] ?? IKEA_CATS[m.cat] ?? 'Wardrobes & storage';
  CATALOG[type] = {
    cat, brand: 'IKEA', hidden: old ? old.hidden : true, name: m.name, w: m.w, d: m.d, h: m.h, model: 'ikea_' + m.no, outline: true,
    // Wall-mounted models are stored lying on their backs and ceiling ones upside down: `turn` rights them (1 stand up, 2 flip).
    ...(m.turn === 2 ? { turn: 2, ceiling: true } : m.turn === 1 ? { turn: 1, z: +Math.min(1.5, Math.max(0.4, 2.2 - m.h)).toFixed(2) } : {}),
    parts: (w, d, h) => [box(0, 0, 0, w, d, h, '#cfc8bb')],
  };
  return CATALOG[type];
}

/** Add (or refresh) a model the person imported themselves; its files are fetched by id. */
export function registerUserModel(m) {
  const size = m.size;
  CATALOG['u_' + m.id] = {
    cat: 'Imported', name: m.name, w: m.w, d: m.d, h: m.h, model: 'u:' + m.id, user: m.id, size,
    parts: (w, d, h) => [box(0, 0, 0, w, d, h, '#cfc8bb')],
  };
  return CATALOG['u_' + m.id];
}

/**
 * A project can name an imported model this device has not heard of yet (the list from the account
 * arrives later, or the model was deleted). Keep the object, as a stand-in of its own size.
 */
export function userPlaceholder(item) {
  const n = (v) => (Number.isFinite(+v) && +v > 0 ? +v : 1);
  // A model from the full IKEA catalogue, before its index has arrived: its files are found by article number.
  if (typeof item?.type === 'string' && /^m_ikea_\d{6,10}$/.test(item.type)) return Object.assign(registerIkea({ no: item.type.slice(7), name: 'IKEA item', cat: '', w: n(item.w), d: n(item.d), h: n(item.h) }), { stub: true, hidden: false });
  if (typeof item?.type !== 'string' || !/^u_[A-Za-z0-9_-]{1,64}$/.test(item.type)) return undefined;
  return registerUserModel({ id: item.type.slice(2), name: 'Imported model', w: n(item.w), d: n(item.d), h: n(item.h) });
}

/** Solids for a placed item, using its own (possibly resized) dimensions. */
export function itemParts(item) {
  const def = CATALOG[item.type];
  if (!def) return [];
  const parts = def.parts(item.w, item.d, item.h, item);
  // A rug keeps its border: only its ground takes the colour.
  return def.tint && item.color ? parts.map((p, i) => (def.tint === 'first' && i ? p : { ...p, c: item.color })) : parts;
}

/** Draw parts top-down, lowest first. The context must already be in item-local metres. */
export function drawPartsTopDown(ctx, parts, lineWidth, alpha = 1) {
  const top = (p) => p.z + (p.s === 'sph' ? p.r * 2 : p.h);
  const sorted = [...parts].sort((a, b) => top(a) - top(b));
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = 'rgba(30,34,40,0.55)';
  for (const p of sorted) {
    ctx.globalAlpha = alpha * (p.op ? 0.45 : 1);
    ctx.fillStyle = p.c;
    ctx.beginPath();
    if (p.s === 'pane') continue; // under the rail, which is drawn
    if (p.s === 'rail') { p.pts.forEach(([x, y], k) => ctx[k ? 'lineTo' : 'moveTo'](x, y)); ctx.stroke(); continue; }
    if (p.s === 'box' && p.a != null) {
      const c = Math.cos(p.a), sn = Math.sin(p.a), hw = p.w / 2, hd = p.d / 2;
      [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].forEach(([x, y], k) => ctx[k ? 'lineTo' : 'moveTo'](p.x + x * c - y * sn, p.y + x * sn + y * c));
      ctx.closePath();
    } else if (p.s === 'box') ctx.rect(p.x - p.w / 2, p.y - p.d / 2, p.w, p.d);
    else ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Default roof pitch in degrees. Roofs that share a pitch meet in clean valleys and hips. */
export const PITCH = 35;

/** Roof shapes offered by the Roof tool, each a catalogue type. */
export const ROOFS = { hip: 'roofHip', gable: 'roofGable', shed: 'roofShed', flat: 'roofFlat', mansard: 'roofMansard', gambrel: 'roofGambrel', saltbox: 'roofSaltbox', pyramid: 'roofPyramid', butterfly: 'roofButterfly' };
/** Roof coverings: name, colour, and how the surface catches light. */
export const COVERINGS = {
  shingle: ['Asphalt shingle', '#5e544b', 0.95, 0, 'shingle'], tile: ['Clay tile', '#8a5140', 0.85, 0, 'tile'], concrete: ['Concrete tile', '#7d7570', 0.9, 0, 'tile'],
  slate: ['Slate', '#4b5058', 0.7, 0, 'slate'], shake: ['Wood shake', '#8a6b4a', 0.95, 0, 'shingle'],
  metal: ['Standing-seam metal', '#7b868f', 0.42, 0.55, 'seam'], corrugated: ['Corrugated metal', '#9aa3a8', 0.45, 0.5, 'ribs'], copper: ['Copper', '#b06f45', 0.4, 0.6, 'seam'],
  membrane: ['Flat-roof membrane', '#a5a59f', 0.9, 0, 'none'], green: ['Green roof', '#6f8f55', 1, 0, 'stucco'],
};

/** Finishes for the outside face of a wall: name, colour and surface pattern. */
export const FINISHES = {
  stucco: ['Stucco', '#e6dfd0', 'stucco'], vinyl: ['Vinyl siding', '#dfe3e3', 'lap'], fibre: ['Fiber cement siding', '#9aa7ad', 'lap'],
  wood: ['Wood clapboard', '#b98b5e', 'lap'], batten: ['Board and batten', '#e9e7e1', 'batten'], shake: ['Cedar shingles', '#9b7652', 'shingle'],
  brick: ['Brick', '#a4553f', 'brick'], brickPaint: ['Painted brick', '#f0ede6', 'brick'], stone: ['Stone veneer', '#b3aa9a', 'stone'],
  concrete: ['Concrete', '#b9b9b5', 'stucco'], metal: ['Metal panel', '#6f7880', 'batten'],
};

/** Floor finishes for rooms: name, colour, pattern, roughness. */
export const FLOORS = {
  oak: ['Oak planks', '#c79a63', 'plank', 0.6], maple: ['Maple planks', '#e0c097', 'plank', 0.55], walnut: ['Walnut planks', '#6b4a33', 'plank', 0.55],
  lvp: ['Vinyl plank, grey', '#a39a8f', 'plank', 0.7], tile: ['Ceramic tile', '#dcd8cf', 'square', 0.4], slate: ['Slate tile', '#565c63', 'square', 0.6],
  terracotta: ['Terracotta tile', '#b4654a', 'square', 0.75], marble: ['Marble', '#eeebe6', 'slab', 0.2], carpet: ['Carpet, beige', '#c2b7a3', 'stucco', 1],
  carpetGrey: ['Carpet, grey', '#8f9296', 'stucco', 1], concrete: ['Polished concrete', '#a8a8a4', 'slab', 0.35], brick: ['Brick pavers', '#a4553f', 'brick', 0.85],
};

/** Window types common in U.S. houses, with a usual size and sill height in metres. */
export const WINDOWS = {
  double: win('Double-hung', 36, 60, 24), single: win('Single-hung', 36, 60, 24), casement: win('Casement', 30, 48, 36), awning: win('Awning', 36, 24, 54),
  hopper: win('Hopper', 32, 18, 63), slider: win('Sliding', 60, 36, 42), picture: win('Picture', 60, 48, 30), bay: win('Bay', 72, 54, 24),
  twin: win('Twin double-hung', 72, 60, 24), transom: win('Transom', 36, 14, 84), egress: win('Egress casement', 30, 54, 30), garden: win('Kitchen', 36, 36, 42),
};
/** Sizes these windows are commonly sold in, width x height in inches (the first is the usual one). */
export const WINDOW_SIZES = {
  double: [[36, 60], [24, 36], [28, 54], [30, 60], [32, 48], [36, 48], [36, 72], [48, 60]], single: [[36, 60], [24, 36], [30, 48], [30, 60], [36, 48], [36, 72]],
  casement: [[30, 48], [24, 36], [24, 48], [30, 60], [36, 60], [48, 48], [60, 48]], awning: [[36, 24], [24, 18], [30, 24], [48, 24], [48, 36]],
  hopper: [[32, 18], [32, 14], [32, 24], [36, 24]], slider: [[60, 36], [36, 24], [48, 36], [48, 48], [60, 48], [72, 48], [96, 48]],
  picture: [[60, 48], [36, 36], [48, 48], [60, 60], [72, 60], [96, 60]], bay: [[72, 54], [60, 48], [84, 54], [96, 60]],
  twin: [[72, 60], [48, 48], [60, 60], [64, 60], [72, 72]], transom: [[36, 14], [30, 12], [48, 14], [60, 18], [72, 18]],
  egress: [[30, 54], [28, 48], [30, 60], [36, 60]], garden: [[36, 36], [30, 36], [48, 36], [48, 42]],
};

/**
 * Door types common in U.S. houses. `op` is how the door works (swing, double, slide, bypass, pocket, bifold,
 * barn, overhead, none); `look` is what its leaf is made of. Sizes in inches, as doors are sold.
 */
export const DOORS = {
  interior: door('Interior door', 30, 80, 'swing', 'panel', 'Hinged, one leaf. Bedrooms are usually 30 or 32 in wide, bathrooms and closets 24 to 28 in.', [[30, 80], [24, 80], [28, 80], [32, 80], [36, 80], [30, 96], [36, 96]]),
  entry: door('Entry door', 36, 80, 'swing', 'entry', 'The front door: 36 in wide by 6 ft 8 in is the standard; a taller 8 ft door suits high ceilings.', [[36, 80], [32, 80], [42, 80], [36, 96], [42, 96]], '#6b4a34'),
  double: door('Double door', 60, 80, 'double', 'panel', 'Two hinged leaves meeting in the middle: a study, a primary bedroom or a double front door.', [[60, 80], [48, 80], [64, 80], [72, 80], [72, 96]]),
  french: door('French patio door', 72, 80, 'double', 'glass', 'Two glazed leaves that swing; needs clear floor to open into.', [[72, 80], [60, 80], [64, 80], [72, 96], [96, 80]], '#fafafa'),
  slider: door('Sliding patio door', 72, 80, 'slide', 'glass', 'Glazed panels, one sliding past the other: no floor space is lost. 6 ft wide is the most common.', [[72, 80], [60, 80], [96, 80], [108, 80], [144, 80], [72, 96], [96, 96]], '#fafafa'),
  pocket: door('Pocket door', 30, 80, 'pocket', 'panel', 'Slides into the wall, so it needs no room to swing: small bathrooms, pantries, closets.', [[30, 80], [24, 80], [28, 80], [32, 80], [36, 80]]),
  bifold: door('Bifold closet door', 36, 80, 'bifold', 'louvre', 'Folds back on itself: closets and laundry. Wide ones fold from both sides.', [[36, 80], [24, 80], [30, 80], [48, 80], [60, 80], [72, 80]], '#f3f2ee'),
  bypass: door('Sliding closet door', 60, 80, 'bypass', 'panel', 'Two or three panels sliding past each other across a closet.', [[60, 80], [48, 80], [72, 80], [96, 80]], '#f3f2ee'),
  barn: door('Barn door', 36, 84, 'barn', 'plank', 'Hangs from a rail on the face of the wall and slides along it; leave that much clear wall beside it.', [[36, 84], [30, 84], [42, 84], [48, 84], [60, 84]], '#8a6a4c'),
  dutch: door('Dutch door', 36, 80, 'swing', 'dutch', 'Split across the middle so the top can open while the bottom stays shut.', [[36, 80], [32, 80], [30, 80]]),
  storm: door('Screen or storm door', 36, 80, 'swing', 'screen', 'A light outer door with a screen or glass, hung outside an entry door.', [[36, 80], [32, 80], [30, 80]], '#fafafa'),
  grille: door('Security grille door', 36, 80, 'swing', 'grille', 'A steel gate door outside an entry: air passes through its bars.', [[36, 80], [32, 80], [42, 80], [72, 80]], '#2f3338'),
  gate: door('Child safety gate', 36, 80, 'swing', 'gate', 'A low gate across a doorway or at the head of the stairs. The opening stays clear above it.', [[36, 80], [30, 80], [42, 80], [48, 80]], '#fafafa'),
  garage: door('Garage door', 108, 84, 'overhead', 'sections', 'Sectional overhead door. 9 ft wide takes one car, 16 ft takes two; 7 ft high is usual, 8 ft for trucks.', [[108, 84], [96, 84], [120, 84], [192, 84], [216, 84], [108, 96], [192, 96]], '#c9ccd0'),
  cased: door('Cased opening', 36, 80, 'none', 'none', 'A framed opening with no door in it.', [[36, 80], [30, 80], [48, 80], [60, 80], [72, 80], [96, 80]], '#fafafa'),
};
function door(name, w, h, op, look, note, sizes, color) { return { name, width: w * 0.0254, height: h * 0.0254, op, look, note, sizes, ...(color ? { color } : {}) }; }
/** How a door works: its own type's way, or an ordinary swing for doors made before there were types. */
export const doorOp = (o) => DOORS[o.style]?.op ?? 'swing';

/**
 * The plan symbol of a door: lines and arcs in the wall's own frame (x along the wall from x0 to x1, y across it).
 * `dir` is +1 when hinged at x0, `s` the side it opens to. Lines are [p, q, kind] with kind 'leaf' (heavy), 'thin'
 * or 'dash'; arcs are [cx, cy, r, from, to] in radians.
 */
export function doorMarks(o, x0, x1, t) {
  const op = doorOp(o), W = x1 - x0, m = (x0 + x1) / 2, dir = o.flip ? -1 : 1, s = o.swing ? 1 : -1, hx = o.flip ? x1 : x0, q = t / 5;
  const lines = [[[x0, -t / 2], [x0, t / 2], 'thin'], [[x1, -t / 2], [x1, t / 2], 'thin']], arcs = [];
  const swing = (h, d, w) => { lines.push([[h, 0], [h, s * w], 'leaf']); arcs.push([h, 0, w, d > 0 ? 0 : Math.PI, (s * Math.PI) / 2]); };
  if (op === 'swing') swing(hx, dir, W);
  else if (op === 'double') { swing(x0, 1, W / 2); swing(x1, -1, W / 2); }
  else if (op === 'slide' || op === 'bypass') {
    const lap = Math.min(0.06, W / 10), n = op === 'bypass' && W > 2.1 ? 3 : 2;
    for (let i = 0; i < n; i++) lines.push([[x0 + (W * i) / n - (i ? lap : 0), i % 2 ? q : -q], [x0 + (W * (i + 1)) / n + (i < n - 1 ? lap : 0), i % 2 ? q : -q], 'leaf']);
  } else if (op === 'pocket') {
    // Half open: the leaf runs from the middle of the opening into the wall on the hinge side.
    lines.push([[m, 0], [hx, 0], 'leaf'], [[hx, 0], [hx - dir * W / 2, 0], 'pocket']);
  } else if (op === 'bifold') {
    const fold = (h, d, w) => lines.push([[h, 0], [h + d * w / 4, s * w / 4], 'leaf'], [[h + d * w / 4, s * w / 4], [h + d * w / 2, 0], 'leaf']);
    if (W > 1.1) { fold(x0, 1, W / 2 * 0.9); fold(x1, -1, W / 2 * 0.9); } else fold(hx, dir, W * 0.9);
  } else if (op === 'barn') {
    // Half open, on the face of the wall, overlapping it on the side it slides to.
    const y = s * (t / 2 + 0.04);
    lines.push([[hx - dir * W * 0.5, y], [hx + dir * W * 0.55, y], 'leaf']);
  } else if (op === 'overhead') {
    // The door's position when open, overhead inside the garage.
    const depth = s * Math.min(2.1, Math.max(1.2, o.height ?? 2.1));
    lines.push([[x0, 0], [x1, 0], 'leaf'], [[x0, 0], [x0, depth], 'dash'], [[x1, 0], [x1, depth], 'dash'], [[x0, depth], [x1, depth], 'dash']);
  }
  return { lines, arcs };
}
// Sizes are whole inches, as these windows are sold.
function win(name, w, h, sill) { return { name, width: w * 0.0254, height: h * 0.0254, sill: sill * 0.0254 }; }
/**
 * The plan symbol of a window: lines in the wall's own frame (x along the wall from x0 to x1,
 * y across it, `out` = +1 or -1 for the outdoor side, t the wall's thickness).
 */
export function windowMarks(style, x0, x1, t, out = 1) {
  const W = x1 - x0, m = (x0 + x1) / 2, q = t / 5, face = (out * t) / 2, lines = [];
  if (style === 'double' || style === 'single' || style === 'twin') {
    // Two sashes, one behind the other (a twin is two such windows with a post between).
    lines.push([[x0, -q], [x1, -q]], [[x0, q], [x1, q]]);
    if (style === 'twin') lines.push([[m, -t / 2], [m, t / 2]]);
  } else if (style === 'slider') {
    // Two panels that pass each other.
    const lap = Math.min(0.08, W / 8);
    lines.push([[x0, -q], [m + lap, -q]], [[m - lap, q], [x1, q]]);
  } else if (style === 'casement' || style === 'egress') {
    // Each leaf shown part open, hinged at the jamb and swinging outdoors.
    const n = W > 1 ? 2 : 1, leaf = W / n, c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
    lines.push([[x0, 0], [x1, 0]], [[x0, face], [x0 + leaf * c, face + out * leaf * s]]);
    if (n === 2) lines.push([[x1, face], [x1 - leaf * c, face + out * leaf * s]]);
  } else if (style === 'awning' || style === 'hopper') {
    // Hinged along its length: an awning tips outdoors, a hopper indoors.
    const y = style === 'awning' ? face + out * 0.12 : -face - out * 0.12, y0 = style === 'awning' ? face : -face;
    lines.push([[x0, 0], [x1, 0]], [[x0, y0], [x0, y]], [[x0, y], [x1, y]], [[x1, y], [x1, y0]]);
  } else lines.push([[x0, 0], [x1, 0]]);
  return lines;
}

/** How far a bay window stands out from the wall. */
export const BAY = 0.45;

/**
 * The Site tool's choices: catalogue type, name, and how it is drawn. An 'area' is dragged out as
 * a rectangle, a 'line' is dragged from end to end and filled with pieces, a 'point' is clicked.
 * A fourth entry is the height it is made at, where the model's own is not the usual one.
 */
export const SITE = [
  ['lawn', 'Lawn', 'area'], ['driveway', 'Driveway', 'area'], ['path', 'Path', 'area'], ['patio', 'Patio', 'area'],
  ['gravel', 'Gravel', 'area'], ['flowerBed', 'Planting bed', 'area'], ['pool', 'Pool', 'area'],
  ['m_s_scopia_hedgeTextured', 'Hedge', 'line'], ['m_s_scopia_high_hedge', 'Tall hedge', 'line'], ['m_s_fal_fence_picket', 'Picket fence', 'line'], ['m_s_fal_privacyFence', 'Privacy fence', 'line', 1.83],
  ['m_s_trees_tree', 'Tree', 'point'], ['m_s_scopia_sycamoreMaple', 'Maple', 'point'], ['m_s_trees_birch', 'Birch', 'point'], ['m_s_trees_quakingAspen', 'Aspen', 'point'],
  ['m_s_trees_pine', 'Pine', 'point'], ['m_s_scopia_cypress', 'Cypress', 'point'], ['m_s_scopia_japaneseMaple', 'Japanese maple', 'point'], ['m_s_trees_palm', 'Palm', 'point'],
  ['m_s_scopia_bush', 'Bush', 'point'], ['m_s_scopia_lavender_bush', 'Lavender', 'point'], ['m_s_scopia_roses_bush', 'Roses', 'point'],
];

/**
 * The whole shape of a roof in its own coordinates (x across, y along the depth, heights from the eaves):
 *   eave   outline on plan, [[x, y] x4]
 *   faces  roof surfaces, each a list of [x, y, height]
 *   walls  wall infill under the roof (gable ends and the like), same form
 *   lines  ridges, hips and breaks for the plan, [[[x, y], [x, y]], ...]
 *   rise   height of the highest point above the eaves
 * A gable or gambrel ridge runs front to back; a hip roof's runs along its longer side;
 * a shed roof is low on the left and high on the right.
 */
export function roofShape(kind, w, d, pitch = PITCH, over = EAVE, ends = null) {
  const t = Math.tan((Math.min(Math.max(pitch, 5), 70) * Math.PI) / 180);
  const a = w / 2 + over, b = d / 2 + over, hw = w / 2, hd = d / 2;
  const eave = [[-a, -b], [a, -b], [a, b], [-a, b]];
  const re = roofEnds(kind, w, d, ends);
  if (re && re.ends.join() !== (kind === 'gable' ? 'gable,gable' : 'hip,hip')) {
    // A ridge with each end its own way: worked out with the ridge along y, then turned if it runs along x.
    const X = re.along === 'x', A = X ? b : a, B = X ? a : b, HW = X ? hd : hw, HD = X ? hw : hd, h = t * A;
    const hips = re.ends.filter((e) => e === 'hip').length, inset = Math.min(A, (2 * B) / (hips || 1));
    const y = [-1, 1].map((s, i) => s * (B - (re.ends[i] === 'hip' ? inset : 0)));
    const faces = [[[-A, -B, 0], [0, y[0], h], [0, y[1], h], [-A, B, 0]], [[A, -B, 0], [A, B, 0], [0, y[1], h], [0, y[0], h]]];
    const walls = [], lines = [[[0, y[0]], [0, y[1]]]];
    [-1, 1].forEach((s, i) => {
      if (re.ends[i] === 'hip') { faces.push([[-A, s * B, 0], [A, s * B, 0], [0, y[i], h]]); lines.push([[-A, s * B], [0, y[i]]], [[A, s * B], [0, y[i]]]); }
      else walls.push([[-HW, s * HD, 0], [HW, s * HD, 0], [0, s * HD, (h * HW) / A]]);
    });
    const turn = (p) => (X ? [p[1], p[0], ...p.slice(2)] : p);
    return { eave, rise: h, faces: faces.map((f) => f.map(turn)), walls: walls.map((f) => f.map(turn)), lines: lines.map((l) => l.map(turn)) };
  }
  const flat2 = (l) => l.map(([p, q]) => [[p[0], p[1]], [q[0], q[1]]]);
  // A hip roof over the rectangle ±A, ±B, standing at height z0.
  const hip = (A, B, z0) => {
    const c = [[-A, -B, z0], [A, -B, z0], [A, B, z0], [-A, B, z0]];
    const h = z0 + t * Math.min(A, B);
    const [r0, r1] = A >= B ? [[-(A - B), 0, h], [A - B, 0, h]] : [[0, -(B - A), h], [0, B - A, h]];
    const faces = A >= B
      ? [[c[0], c[1], r1, r0], [c[3], r0, r1, c[2]], [c[0], r0, c[3]], [c[1], c[2], r1]]
      : [[c[0], r0, r1, c[3]], [c[1], c[2], r1, r0], [c[0], c[1], r0], [c[3], r1, c[2]]];
    const near = (q) => (Math.hypot(q[0] - r0[0], q[1] - r0[1]) <= Math.hypot(q[0] - r1[0], q[1] - r1[1]) ? r0 : r1);
    return { faces, lines: [[r0, r1], ...c.map((q) => [q, near(q)])], rise: h };
  };
  if (kind === 'flat') {
    return { eave, faces: [[[-a, -b, 0.012], [a, -b, 0.012], [a, b, 0.012], [-a, b, 0.012]]], walls: [], lines: [], rise: 0.4 };
  }
  if (kind === 'shed') {
    const at = (x) => t * (x + a), h = at(a);
    const side = (y) => [[-hw, y, 0], [hw, y, 0], [hw, y, at(hw)], [-hw, y, at(-hw)]];
    return { eave, rise: h, lines: [], faces: [[[-a, -b, 0], [a, -b, h], [a, b, h], [-a, b, 0]]],
      walls: [side(-hd), side(hd), [[hw, -hd, 0], [hw, hd, 0], [hw, hd, at(hw)], [hw, -hd, at(hw)]], [[-hw, -hd, 0], [-hw, hd, 0], [-hw, hd, at(-hw)], [-hw, -hd, at(-hw)]]] };
  }
  if (kind === 'gable') {
    const h = t * a, k = hw / a;
    return { eave, rise: h, lines: [[[0, -b], [0, b]]],
      faces: [[[-a, -b, 0], [0, -b, h], [0, b, h], [-a, b, 0]], [[a, -b, 0], [a, b, 0], [0, b, h], [0, -b, h]]],
      walls: [-hd, hd].map((y) => [[-hw, y, 0], [hw, y, 0], [0, y, h * k]]) };
  }
  if (kind === 'saltbox') {
    // A gable with its ridge off centre: a short steep side and a long shallow one at the chosen pitch.
    const xr = -a / 3, h = t * (a - xr), prof = (x) => (x < xr ? (h * (x + a)) / (xr + a) : (h * (a - x)) / (a - xr));
    return { eave, rise: h, lines: [[[xr, -b], [xr, b]]],
      faces: [[[-a, -b, 0], [xr, -b, h], [xr, b, h], [-a, b, 0]], [[a, -b, 0], [a, b, 0], [xr, b, h], [xr, -b, h]]],
      walls: [-hd, hd].map((y) => [[-hw, y, 0], [hw, y, 0], [hw, y, prof(hw)], [xr, y, h], [-hw, y, prof(-hw)]]) };
  }
  if (kind === 'pyramid') {
    const h = t * Math.min(a, b), top = [0, 0, h], c = eave.map(([x, y]) => [x, y, 0]);
    return { eave, rise: h, walls: [], lines: eave.map((q) => [q, [0, 0]]), faces: [0, 1, 2, 3].map((n) => [c[n], c[(n + 1) % 4], top]) };
  }
  if (kind === 'butterfly') {
    // Two slopes falling to a valley along the middle.
    const h = t * a, hh = t * hw;
    const side = (s) => [[s * hw, -hd, 0], [s * hw, hd, 0], [s * hw, hd, hh], [s * hw, -hd, hh]];
    return { eave, rise: h, lines: [[[0, -b], [0, b]]],
      faces: [[[-a, -b, h], [0, -b, 0], [0, b, 0], [-a, b, h]], [[a, -b, h], [a, b, h], [0, b, 0], [0, -b, 0]]],
      walls: [side(-1), side(1), ...[-hd, hd].flatMap((y) => [[[0, y, 0], [hw, y, 0], [hw, y, hh]], [[0, y, 0], [-hw, y, hh], [-hw, y, 0]]])] };
  }
  if (kind === 'gambrel') {
    // Two slopes each side: a steep lower one, then the chosen pitch up to the ridge.
    const steep = Math.tan((62 * Math.PI) / 180);
    const i = Math.min(0.35 * a, 2.2 / steep), hl = steep * i, xb = a - i, h = hl + t * xb;
    const prof = (x) => (Math.abs(x) >= xb ? (hl * (a - Math.abs(x))) / i : hl + t * (xb - Math.abs(x)));
    const half = (s) => [[[s * a, -b, 0], [s * xb, -b, hl], [s * xb, b, hl], [s * a, b, 0]], [[s * xb, -b, hl], [0, -b, h], [0, b, h], [s * xb, b, hl]]];
    const end = (y) => [[-hw, y, 0], [hw, y, 0], [hw, y, prof(hw)], ...(xb < hw ? [[xb, y, hl]] : []), [0, y, h], ...(xb < hw ? [[-xb, y, hl]] : []), [-hw, y, prof(hw)]];
    return { eave, rise: h, faces: [...half(-1), ...half(1)], walls: [end(-hd), end(hd)], lines: [[[0, -b], [0, b]], [[-xb, -b], [-xb, b]], [[xb, -b], [xb, b]]] };
  }
  if (kind === 'mansard') {
    // Steep slopes all round up to a break, then a low hip roof on top.
    const steep = Math.tan((70 * Math.PI) / 180);
    const hl = Math.min(1.6, steep * Math.min(a, b) * 0.35), i = hl / steep, A = a - i, B = b - i;
    const top = hip(A, B, hl);
    const lo = eave.map(([x, y]) => [x, y, 0]), up = [[-A, -B, hl], [A, -B, hl], [A, B, hl], [-A, B, hl]];
    const skirt = [0, 1, 2, 3].map((n) => [lo[n], lo[(n + 1) % 4], up[(n + 1) % 4], up[n]]);
    return { eave, rise: top.rise, walls: [], faces: [...skirt, ...top.faces],
      lines: flat2([...top.lines, ...[0, 1, 2, 3].flatMap((n) => [[lo[n], up[n]], [up[n], up[(n + 1) % 4]]])]) };
  }
  const r = hip(a, b, 0);
  return { eave, rise: r.rise, faces: r.faces, walls: [], lines: flat2(r.lines) };
}

/**
 * For a roof with a ridge whose ends can each be a hip or a gable (gable and hip roofs):
 * { along: 'x' | 'y' (the way the ridge runs), ends: ['hip' | 'gable', same] } for the low and
 * high end of that axis. `ends` is the roof's own choice, where it has made one. Null for other roofs.
 */
export function roofEnds(kind, w, d, ends) {
  if (kind !== 'gable' && kind !== 'hip') return null;
  const usual = kind === 'gable' ? 'gable' : 'hip';
  return { along: kind === 'gable' || d >= w ? 'y' : 'x', ends: [0, 1].map((i) => (ends?.[i] === 'hip' || ends?.[i] === 'gable' ? ends[i] : usual)) };
}

/** How thick a pitched roof is drawn when it has not been given a thickness. */
export const ROOF_THICK = 0.254;   // 10 in: rafters, sheathing and covering

/** A roof's thickness: its own, or the usual one for its kind (a flat roof has none unless given). */
export function roofThick(it) {
  return Math.max(0, it.thick ?? (CATALOG[it.type]?.roof === 'flat' ? 0 : ROOF_THICK));
}

/** Outline and plan lines of a roof: { eave, lines }. */
export function roofLines(kind, w, d, over = EAVE, pitch = PITCH, ends = null) {
  const r = roofShape(kind, w, d, pitch, over, ends);
  return { eave: r.eave, lines: r.lines };
}

/** Rise from the eaves to the highest point. */
export function roofRise(kind, w, d, pitch = PITCH, over = EAVE, ends = null) {
  return roofShape(kind, w, d, pitch, over, ends).rise;
}
