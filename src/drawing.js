// Elevation and section drawings, generated from the live 3D scene by projecting
// every solid onto a vertical plane and painting faces far-to-near (hidden-line look).
// Output is the same primitive list the plan export uses: metres, x right, y down.
import * as THREE from 'three';
import { arcPoints } from './export.js';

export const ELEVATIONS = {
  south: { name: 'South elevation', v: { x: 0, y: -1 } },
  north: { name: 'North elevation', v: { x: 0, y: 1 } },
  east: { name: 'East elevation', v: { x: -1, y: 0 } },
  west: { name: 'West elevation', v: { x: 1, y: 0 } },
};

const INK = '#2b2f36';
const FAR = '#7d838c';   // ink for what lies beyond a section's cut
const MODEL_FACES = 6000;   // a library model with more faces than this is drawn as its box
const WAIST = 0.15;   // thickness of the slab under a flight of stairs (m)
const WHITE = new THREE.Color('#ffffff');
const BOX_FACES = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]];
const BOX_EDGES = [];
for (let i = 0; i < 8; i++) for (const bit of [1, 2, 4]) if (!(i & bit)) BOX_EDGES.push([i, i | bit]);

function hull(points) {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list) => {
    const h = [];
    for (const q of list) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], q) <= 1e-12) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half(p.reverse())];
}

/** Keep the part of a polygon at or beyond the cut plane (d >= 0). */
function clip(poly) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if (a.d >= 0) out.push(a);
    if ((a.d >= 0) !== (b.d >= 0)) {
      const t = a.d / (a.d - b.d);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, d: 0 });
    }
  }
  return out;
}

/**
 * Project the scene. `v` is the horizontal view direction in plan coordinates and
 * `origin` a plan point on the picture plane; with `cut`, everything in front of
 * that plane is removed and solids crossing it are shown as cut (poché).
 */
export function projectScene(root, { origin, to = null, v, cut = false }) {
  const r = { x: -v.y, y: v.x };
  // A point lying exactly on the cut plane counts as just in front of it, so that a solid with a face on
  // the plane is either wholly cut or wholly gone, the same whichever way the section looks.
  const P = (p) => {
    const d = (p.x - origin.x) * v.x + (p.z - origin.y) * v.y;
    return { x: (p.x - origin.x) * r.x + (p.z - origin.y) * r.y, y: -p.y, d: cut && Math.abs(d) < 1e-4 ? -1e-4 : d };
  };
  const faces = [];
  const cuts = [], stairCuts = [], hidden = [], flights = {}, landings = [], stairNear = {}, roofCuts = [], shellCuts = [];
  const dashed = (a, b) => { if (Math.hypot(a.x - b.x, a.y - b.y) > 1e-3) hidden.push({ t: 'line', a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, ink: FAR, lw: 0.8, dash: [5, 3], layer: 'STAIRS' }); };
  const tmp = new THREE.Vector3();
  const depth = (pts) => pts.reduce((s, q) => s + q.d, 0) / pts.length;
  const addFace = (pts, style, holes) => {
    if (cut) pts = clip(pts);
    if (pts.length < 3) return;
    if (holes) holes = holes.map((h) => (cut ? clip(h) : h)).filter((h) => h.length >= 3);
    faces.push({ d: depth(pts), prim: { t: 'poly', pts, holes, ink: INK, ...style } });
  };

  // Doors are drawn shut, whatever angle they stand at in 3D.
  const ajar = [];
  root.traverse((o) => { if (o.userData.ajar) { ajar.push([o, o.rotation.y]); o.rotation.y = 0; } });
  root.updateMatrixWorld(true);
  // Where the cut plane crosses a polygon: the two points, or nothing.
  const crossing = (pts) => {
    const at = [];
    pts.forEach((a, k) => { const b = pts[(k + 1) % pts.length]; if ((a.d >= 0) !== (b.d >= 0)) { const t = a.d / (a.d - b.d); at.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); } });
    return at.length === 2 ? at : null;
  };
  const onSite = (o) => { for (; o; o = o.parent) if (o.userData.site) return true; return false; };
  // Library models that are light enough are drawn as themselves; the rest as the box that stands in for them.
  const modelled = new Set(), inModel = new Set();
  root.traverse((o) => {
    if (!o.userData.libraryModel) return;
    const meshes = [];
    let n = 0;
    o.traverse((m) => { if (m.isMesh && m.geometry?.attributes?.position) { meshes.push(m); n += (m.geometry.index ?? m.geometry.attributes.position).count / 3; } });
    if (!n || n > MODEL_FACES) return;
    modelled.add(o.parent);
    for (const m of meshes) inModel.add(m);
  });
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  root.traverse((mesh) => {
    if (!mesh.isMesh || mesh.userData.lining || onSite(mesh)) return; // a jamb lining is paint, not a thing to draw
    if (!mesh.visible && modelled.has(mesh.parent)) return;           // the stand-in box of a model drawn as itself
    if (inModel.has(mesh)) {
      const geo = mesh.geometry, pos = geo.attributes.position, idx = geo.index, mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const tone = mat?.transparent ? '#dcedf5' : '#' + new THREE.Color(mat?.color ?? '#cccccc').lerp(WHITE, 0.55).getHexString();
      const at = (k, t) => P(t.fromBufferAttribute(pos, idx ? idx.getX(k) : k).applyMatrix4(mesh.matrixWorld));
      const count = (idx ?? pos).count;
      for (let k = 0; k + 2 < count; k += 3) addFace([at(k, A), at(k + 1, B), at(k + 2, C)], { fill: tone, ink: tone, lw: 0.5, seam: true, layer: 'FURNITURE' });
      // Its creases and rim, so it reads as the object and not as a patch of colour.
      const edge = (geo.userData.creases ??= new THREE.EdgesGeometry(geo, 28).attributes.position);
      for (let k = 0; k + 1 < edge.count; k += 2) {
        let a = P(A.fromBufferAttribute(edge, k).applyMatrix4(mesh.matrixWorld)), b = P(B.fromBufferAttribute(edge, k + 1).applyMatrix4(mesh.matrixWorld));
        if (cut) {
          if (a.d < 0 && b.d < 0) continue;
          if (a.d < 0 || b.d < 0) { const t = a.d / (a.d - b.d), m = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, d: 0 }; if (a.d < 0) a = m; else b = m; }
        }
        faces.push({ d: (a.d + b.d) / 2 - 0.03, prim: { t: 'line', a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, ink: INK, lw: 0.6, layer: 'FURNITURE' } });
      }
      return;
    }
    const g = mesh.geometry, par = g.parameters;
    const wallish = mesh.userData.layer === 'WALLS';
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const glass = material.transparent;
    const fill = glass ? '#dcedf5' : wallish ? '#f6f3ec' : '#' + new THREE.Color(material.userData.colour ?? material.color).lerp(WHITE, 0.55).getHexString();
    const cutFill = wallish ? '#3b4048' : '#a9aeb6';
    const style = { fill, lw: wallish ? 1.3 : 0.8, layer: mesh.userData.layer };

    if (mesh.userData.slab) {
      // A floor slab: its edges (round the outside and round each opening) seen beyond the cut, and the slab
      // itself shown solid where the cut passes through it, with a gap at every opening.
      const { loops, depth: th } = mesh.userData.slab, at = [];
      const slabStyle = { fill: '#e9e6df', lw: 0.8, layer: 'FLOORS' };
      for (const loop of loops) {
        loop.forEach((a, k) => {
          const b = loop[(k + 1) % loop.length];
          const q = [[a, 0], [b, 0], [b, -th], [a, -th]].map(([[x, z], y]) => P(tmp.set(x, y, z).applyMatrix4(mesh.matrixWorld)));
          addFace(q, slabStyle);
          if (cut && (q[0].d >= 0) !== (q[1].d >= 0)) { const t = q[0].d / (q[0].d - q[1].d); at.push(q[0].x + (q[1].x - q[0].x) * t); }
        });
      }
      if (cut && at.length >= 2) {
        const top = P(tmp.set(0, 0, 0).applyMatrix4(mesh.matrixWorld)).y, bot = P(tmp.set(0, -th, 0).applyMatrix4(mesh.matrixWorld)).y;
        at.sort((a, b) => a - b);
        for (let k = 0; k + 1 < at.length; k += 2) if (at[k + 1] - at[k] > 0.01) cuts.push({ t: 'poly', pts: [{ x: at[k], y: top }, { x: at[k + 1], y: top }, { x: at[k + 1], y: bot }, { x: at[k], y: bot }], fill: cutFill, ink: INK, lw: 1.6, layer: 'FLOORS' });
      }
    } else if (mesh.userData.polys) {
      // Roof surfaces, each drawn whole. Where the cut passes through one, the line of the cut is kept: the
      // lines of a roof's top, underside and edges join into its cut thickness (below).
      let faceOn = true;
      if (mesh.userData.onPoly) {
        // A dormer or rooflight is painted after the slope it stands on, wherever on the slope it is, but only
        // when that slope faces the viewer: on a slope facing away it is behind the roof.
        const [p0, p1, p2] = mesh.userData.onPoly.map(([x, y, z]) => new THREE.Vector3(x, y, z).applyMatrix4(mesh.matrixWorld));
        const n = p1.clone().sub(p0).cross(p2.clone().sub(p0));
        if (n.y < 0) n.negate();
        faceOn = n.x * v.x + n.z * v.y < 1e-6;
        if (cut && !faceOn) return;
      }
      // A roof's covering and underside are cut as built (trimmed where roofs merge), to join into its thickness.
      if (cut) for (const poly of mesh.userData.shell ?? []) { const sg = crossing(poly.map(([x, y, z]) => P(tmp.set(x, y, z).applyMatrix4(mesh.matrixWorld)))); if (sg) shellCuts.push(sg); }
      for (const poly of mesh.userData.polys) {
        const pts = poly.map(([x, y, z]) => P(tmp.set(x, y, z).applyMatrix4(mesh.matrixWorld)));
        if (cut && pts.every((q) => q.d < 0)) continue;
        if (cut && !mesh.userData.shell && !glass && pts.some((q) => q.d < 0)) { const sg = crossing(pts); if (sg) roofCuts.push(sg); }
        const had = faces.length;
        addFace(pts, style);
        if (mesh.userData.onPoly && faceOn && faces.length > had) {
          let hp = mesh.userData.onPoly.map(([x, y, z]) => P(tmp.set(x, y, z).applyMatrix4(mesh.matrixWorld)));
          if (cut) hp = clip(hp);
          const f = faces[had];
          if (hp.length >= 3) f.d = Math.min(f.d, depth(hp) - 0.02) - (glass ? 0.5 : 0);   // its glass last, over its frame
        }
      }
    } else if (g.type === 'BoxGeometry') {
      const c = [], st = mesh.userData.step;
      for (let i = 0; i < 8; i++) {
        // A stair step is a block down to the floor in 3D. Drawn, it is a tread on a waist slab whose underside
        // slopes with the flight, so that the steps of a flight join into one stair.
        let low = -par.height / 2;
        if (st && !st[3]) low = Math.max(low, par.height / 2 - WAIST - ((i & 4 ? 1 : -1) * st[1] + (i & 1 ? 1 : -1) * st[2] < 0 ? st[0] : 0));
        tmp.set(((i & 4 ? 1 : -1) * par.width) / 2, i & 2 ? par.height / 2 : low, ((i & 1 ? 1 : -1) * par.depth) / 2);
        c.push(P(tmp.applyMatrix4(mesh.matrixWorld)));
      }
      if (cut && c.every((q) => q.d < 0)) {
        // A stair on the viewer's side of the cut is gone from the section and is shown dashed: a flight as one
        // outline (below), a landing or an open tread as its own outline. Only for a stair that is cut or
        // stands close in front of the cut: one across the house has nothing to do with this section.
        if (st) {
          const id = mesh.parent?.id;
          stairNear[id] = Math.max(stairNear[id] ?? -Infinity, ...c.map((q) => q.d));
          if (st[0] && !st[3]) (flights[`${id}|${st[1]}|${st[2]}`] ??= []).push(mesh);
          else landings.push([id, hull(c)]);
        }
        return;
      }
      const centre = { x: 0, y: 0, d: 0 };
      for (const q of c) { centre.x += q.x / 8; centre.y += q.y / 8; centre.d += q.d / 8; }
      BOX_FACES.forEach((idx, fi) => {
        if (mesh.userData.wallPiece && fi >= 4) return; // drawn as one face per wall, below
        const pts = idx.map((i) => c[i]);
        const fd = depth(pts) - centre.d;
        // (the sloping underside of a step has the depth of its middle: kept, so a flight seen from its high end is solid)
        if (fd < -1e-5 || (st && st[0] && !st[3] && fd < 1e-5)) addFace(pts, style);
      });
      if (cut && c.some((q) => q.d < 0)) {
        const pts = [];
        for (const [i, j] of BOX_EDGES) {
          const a = c[i], b = c[j];
          if ((a.d >= 0) !== (b.d >= 0)) {
            const t = a.d / (a.d - b.d);
            pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
          }
        }
        const h = hull(pts);
        if (st) stairNear[mesh.parent?.id] = 0;
        if (h.length >= 3) (st && !st[3] ? stairCuts : cuts).push({ t: 'poly', pts: h, fill: cutFill, ink: INK, lw: 1.6, layer: mesh.userData.layer });
      }
    } else if (g.type === 'CylinderGeometry' || g.type === 'SphereGeometry') {
      const c = P(mesh.getWorldPosition(tmp));
      const rad = g.type === 'SphereGeometry' ? par.radius : par.radiusTop;
      if (cut && c.d < -rad) return;
      const crossing = cut && Math.abs(c.d) < rad;
      const k = crossing ? Math.sqrt(rad * rad - c.d * c.d) : rad;
      const st = crossing ? { fill: cutFill, ink: INK, lw: 1.6, layer: mesh.userData.layer } : { ...style, ink: INK };
      let prim;
      if (g.type === 'SphereGeometry') prim = { t: 'circle', c: { x: c.x, y: c.y }, r: k, ...st };
      else {
        const hh = par.height / 2;
        prim = { t: 'poly', pts: [{ x: c.x - k, y: c.y - hh }, { x: c.x + k, y: c.y - hh }, { x: c.x + k, y: c.y + hh }, { x: c.x - k, y: c.y + hh }], ...st };
      }
      if (crossing) cuts.push(prim); else faces.push({ d: c.d - rad, prim });
    }
  });

  // Each wall side as a single face with the openings as holes, so there are no seams.
  const wallGroups = [];
  root.traverse((g) => { if (g.userData.wallFaces) wallGroups.push(g); }); // walls sit inside their storey's group
  for (const g of wallGroups) {
    const wf = g.userData.wallFaces;
    for (const sz of [-1, 1]) {
      const n = tmp.set(0, 0, sz).transformDirection(g.matrixWorld);
      if (n.x * v.x + n.z * v.y > -1e-6) continue;
      const z = (sz * wf.T) / 2;
      const rect = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => P(tmp.set(x, y, z).applyMatrix4(g.matrixWorld)));
      // A finished outside face is toned with its colour (brick reads as brick-coloured, not as bare wall).
      const tone = wf.tone?.[sz];
      addFace(rect(wf.x0, wf.x1, 0, wf.H), { fill: tone ? '#' + new THREE.Color(tone).lerp(WHITE, 0.55).getHexString() : '#f6f3ec', lw: 1.3, layer: 'WALLS' }, wf.holes.map((h) => rect(h.x0, h.x1, h.y0, h.y1)));
    }
  }

  // Each hidden flight: its two sides as stepped outlines (treads and risers above, the sloping underside of
  // the waist below) and a line across at every nosing, so it reads as a stair from the side and from the end.
  const shownDashed = (id) => stairNear[id] > -2;
  for (const [id, h] of landings) if (shownDashed(id)) h.forEach((a, k) => dashed(a, h[(k + 1) % h.length]));
  for (const [key, steps] of Object.entries(flights)) {
    if (!shownDashed(key.split('|')[0])) continue;
    const W3 = (m, s, a, y) => {   // a point of a step: s = -1 low end / +1 high end of the tread, a = side, y = local height
      const { width, depth } = m.geometry.parameters, [, ux, uz] = m.userData.step, uh = (ux ? width : depth) / 2, ah = (ux ? depth : width) / 2;
      return new THREE.Vector3(ux * s * uh - uz * a * ah, y, uz * s * uh + ux * a * ah).applyMatrix4(m.matrixWorld);
    };
    const topOf = (m) => m.geometry.parameters.height / 2;
    steps.sort((m, n) => W3(m, 0, 0, topOf(m)).y - W3(n, 0, 0, topOf(n)).y);
    const first = steps[0], last = steps[steps.length - 1], rise = W3(first, 0, 0, 0).distanceTo(W3(first, 0, 0, first.userData.step[0]));
    const onFloor = Math.abs(first.geometry.parameters.height - first.userData.step[0]) < 1e-3;
    const sides = [-1, 1].map((a) => {
      const pts = [];
      const foot = W3(first, -1, a, topOf(first) - first.userData.step[0]);
      pts.push(foot);
      for (const m of steps) pts.push(W3(m, -1, a, topOf(m)), W3(m, 1, a, topOf(m)));
      // The underside: a waist below the nosings, running down to the floor or to the landing it starts from.
      const end = pts[pts.length - 1], tread = end.clone().sub(pts[pts.length - 2]);
      const q0 = end.clone(); q0.y -= WAIST;
      const base = foot.y - (onFloor ? 0 : WAIST), k = Math.max(0, (q0.y - base) / rise);
      const q1 = q0.clone().addScaledVector(tread, -k); q1.y = base;
      pts.push(q0, q1);
      return pts.map((q) => P(q));
    });
    for (const pts of sides) pts.forEach((q, k) => dashed(q, pts[(k + 1) % pts.length]));
    for (let k = 1; k < sides[0].length - 2; k += 2) dashed(sides[0][k], sides[1][k]);
    dashed(sides[0][sides[0].length - 3], sides[1][sides[1].length - 3]);
  }

  // A roof's cut lines: those of its covering, edges and underside join into rings, each the cut thickness of
  // the roof (of several roofs, where they are merged), which is filled. What does not close stays a heavy line.
  {
    const nodes = [], id = (q) => { let k = nodes.findIndex((n) => Math.hypot(n.x - q.x, n.y - q.y) < 0.004); if (k < 0) { k = nodes.length; nodes.push({ x: q.x, y: q.y, segs: [] }); } return k; };
    const segs = shellCuts.map(([a, b]) => [id(a), id(b)]).filter(([a, b]) => a !== b);
    segs.forEach(([a, b], i) => { nodes[a].segs.push(i); nodes[b].segs.push(i); });
    const used = new Set();
    segs.forEach((sg, i) => {
      if (used.has(i)) return;
      const ring = [sg[0]], mine = new Set([i]);
      let cur = sg[1], last = i, closed = false;
      while (nodes[cur].segs.length === 2) {
        if (cur === sg[0]) { closed = true; break; }
        ring.push(cur);
        const next = nodes[cur].segs.find((j) => j !== last);
        if (next === undefined || mine.has(next) || used.has(next)) break;
        mine.add(next); last = next; cur = segs[next][0] === cur ? segs[next][1] : segs[next][0];
      }
      if (closed && ring.length >= 3) { for (const j of mine) used.add(j); cuts.push({ t: 'poly', pts: ring.map((k) => ({ x: nodes[k].x, y: nodes[k].y })), fill: '#a9aeb6', layer: 'ROOF' }); }
    });
    segs.forEach(([a, b], i) => { if (!used.has(i)) cuts.push({ t: 'line', a: { x: nodes[a].x, y: nodes[a].y }, b: { x: nodes[b].x, y: nodes[b].y }, layer: 'ROOF' }); });
    for (const [a, b] of roofCuts) cuts.push({ t: 'line', a, b, layer: 'ROOF' });
  }
  for (const [o, y] of ajar) o.rotation.y = y;
  if (ajar.length) root.updateMatrixWorld(true);

  faces.sort((a, b) => b.d - a.d);
  // The cut steps of a stair are outlined together and then filled, so that no lines show between them.
  // In a section, what the cut passes through is outlined heavily and everything seen beyond it is drawn in
  // thinner, lighter lines, as on a drafted section.
  const beyond = (p) => (p.seam ? p : cut ? { ...p, lw: Math.min(p.lw ?? 0.8, p.layer === 'WALLS' ? 0.7 : 0.5), ink: FAR } : p);
  const heavy = (p) => ({ ...p, lw: 2.6, ink: '#14171c' });
  let prims = [...faces.map((f) => beyond(f.prim)), ...cuts.map(heavy), ...stairCuts.map((p) => ({ ...heavy(p), lw: 5.2 })), ...stairCuts.map((p) => ({ ...p, ink: p.fill, lw: 0.6, seam: true })), ...hidden];
  // A section shows what lies along its line, and stops at the line's two ends.
  if (cut && to) {
    const xb = (to.x - origin.x) * r.x + (to.y - origin.y) * r.y, lo = Math.min(0, xb), hi = Math.max(0, xb);
    const half = (pts, s, lim) => {
      const out = [];
      pts.forEach((a, k) => {
        const b = pts[(k + 1) % pts.length], ia = s * (a.x - lim) >= 0, ib = s * (b.x - lim) >= 0;
        if (ia) out.push(a);
        if (ia !== ib) { const t = (lim - a.x) / (b.x - a.x); out.push({ x: lim, y: a.y + (b.y - a.y) * t }); }
      });
      return out;
    };
    const within = (pts) => half(half(pts, 1, lo), -1, hi);
    prims = prims.flatMap((p) => {
      if (p.t === 'poly') { const pts = within(p.pts); return pts.length < 3 ? [] : [{ ...p, pts, holes: p.holes?.map(within).filter((h) => h.length >= 3) }]; }
      if (p.t === 'line') {
        let { a, b } = p;
        if (Math.max(a.x, b.x) < lo || Math.min(a.x, b.x) > hi) return [];
        const at = (x) => ({ x, y: a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x) });
        const fit = (q) => (q.x < lo ? at(lo) : q.x > hi ? at(hi) : q);
        return [{ ...p, a: fit(a), b: fit(b) }];
      }
      if (p.t === 'circle') return p.c.x < lo || p.c.x > hi ? [] : [p];
      return [p];
    });
  }
  let x0 = Infinity, x1 = -Infinity;
  for (const p of prims) for (const q of p.pts ?? (p.t === 'line' ? [p.a, p.b] : [{ x: p.c.x - p.r }, { x: p.c.x + p.r }])) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); }
  if (Number.isFinite(x0)) prims.push({ t: 'line', a: { x: x0 - 1.2, y: 0 }, b: { x: x1 + 1.2, y: 0 }, ink: INK, lw: 2.4, layer: 'WALLS' });
  return prims;
}

/** Paint primitives on a canvas whose transform is already in metres; px = metres per pixel. */
export function drawPrims(ctx, prims, px) {
  ctx.lineJoin = 'round';
  const path = (pts) => { pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); };
  for (const p of prims) {
    ctx.lineWidth = (p.lw ?? 1) * px;
    ctx.strokeStyle = p.ink ?? '#30343a';
    ctx.setLineDash(p.dash ? p.dash.map((n) => n * px) : []);
    if (p.t === 'poly') {
      ctx.beginPath();
      path(p.pts); ctx.closePath();
      for (const h of p.holes ?? []) { path(h); ctx.closePath(); }
      if (p.fill) { ctx.fillStyle = p.fill; ctx.fill('evenodd'); }
      if (p.stroke !== false) ctx.stroke();
    } else if (p.t === 'line') {
      ctx.beginPath(); ctx.moveTo(p.a.x, p.a.y); ctx.lineTo(p.b.x, p.b.y); ctx.stroke();
    } else if (p.t === 'circle') {
      ctx.beginPath(); ctx.arc(p.c.x, p.c.y, p.r, 0, Math.PI * 2);
      if (p.fill) { ctx.fillStyle = p.fill; ctx.fill(); }
      ctx.stroke();
    } else if (p.t === 'arc') {
      ctx.setLineDash([4 * px, 3 * px]);
      ctx.beginPath(); path(arcPoints(p)); ctx.stroke();
    } else if (p.t === 'text') {
      ctx.save();
      ctx.translate(p.p.x, p.p.y);
      ctx.rotate(p.rot ?? 0);
      ctx.scale(px, px);
      ctx.font = `${p.bold ? 600 : 400} ${Math.max(9, p.h / px)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (p.tag) {
        const w = ctx.measureText(p.text).width + 8, h = Math.max(9, p.h / px) + 5;
        ctx.fillStyle = '#fff'; ctx.strokeStyle = p.ink ?? '#30343a'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.roundRect?.(-w / 2, -h / 2, w, h, 3); if (!ctx.roundRect) ctx.rect(-w / 2, -h / 2, w, h); ctx.fill(); ctx.stroke();
      } else if (p.halo) { ctx.strokeStyle = p.halo; ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.strokeText(p.text, 0, 0); }
      ctx.fillStyle = p.ink ?? '#30343a';
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }
  }
  ctx.setLineDash([]);
}

export function primsExtent(prims) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (p, pad = 0) => { x0 = Math.min(x0, p.x - pad); y0 = Math.min(y0, p.y - pad); x1 = Math.max(x1, p.x + pad); y1 = Math.max(y1, p.y + pad); };
  for (const p of prims) {
    if (p.t === 'line') { grow(p.a); grow(p.b); }
    else if (p.t === 'poly') p.pts.forEach((q) => grow(q));
    else if (p.t === 'circle' || p.t === 'arc') grow(p.c, p.r);
    else if (p.t === 'text') grow(p.p, 0.3);
  }
  return Number.isFinite(x0) ? { x0, y0, x1, y1 } : { x0: 0, y0: -3, x1: 10, y1: 0 };
}

/** Pan/zoom viewer for a generated drawing, shown over the 3D pane. */
export class DrawingView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.prims = [];
    this.title = '';
    this.scale = 40; this.ox = 0; this.oy = 0;
    this.needsFit = true;
    new ResizeObserver(() => this.resize()).observe(canvas);
    // One pointer pans; two fingers pinch-zoom about their midpoint.
    const pts = new Map();
    let g = null;
    const begin = () => {
      const r = canvas.getBoundingClientRect();
      const v = [...pts.values()];
      const mx = v.reduce((s, q) => s + q.x, 0) / v.length - r.left, my = v.reduce((s, q) => s + q.y, 0) / v.length - r.top;
      g = { mx, my, d: v.length > 1 ? Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y) || 1 : 0, scale: this.scale, ox: this.ox, oy: this.oy };
    };
    canvas.addEventListener('pointerdown', (e) => {
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      begin();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId) || !g) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const r = canvas.getBoundingClientRect();
      const v = [...pts.values()];
      const mx = v.reduce((s, q) => s + q.x, 0) / v.length - r.left, my = v.reduce((s, q) => s + q.y, 0) / v.length - r.top;
      const ns = g.d && v.length > 1 ? Math.max(5, Math.min(800, (g.scale * Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y)) / g.d)) : g.scale;
      this.ox = mx - ((g.mx - g.ox) / g.scale) * ns;
      this.oy = my - ((g.my - g.oy) / g.scale) * ns;
      this.scale = ns;
      this.draw();
    });
    const end = (e) => { pts.delete(e.pointerId); if (pts.size) begin(); else g = null; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      const k = Math.exp(-e.deltaY * 0.0015);
      const ns = Math.max(5, Math.min(800, this.scale * k));
      this.ox = mx - ((mx - this.ox) * ns) / this.scale;
      this.oy = my - ((my - this.oy) * ns) / this.scale;
      this.scale = ns;
      this.draw();
    }, { passive: false });
  }

  set(prims, title, refit) {
    this.prims = prims;
    this.title = title;
    if (refit) this.needsFit = true;
    this.draw();
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.needsFit = true; // the pane changed size, so re-centre the drawing
    this.draw();
  }

  fit() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    const e = primsExtent(this.prims);
    this.scale = Math.max(5, Math.min((w - 80) / Math.max(e.x1 - e.x0, 1), (h - 140) / Math.max(e.y1 - e.y0, 1), 300));
    this.ox = w / 2 - ((e.x0 + e.x1) / 2) * this.scale;
    this.oy = h / 2 + 10 - ((e.y0 + e.y1) / 2) * this.scale;
    this.needsFit = false;
    this.draw();
  }

  draw() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    if (this.needsFit) { this.fit(); return; }
    const ctx = this.ctx, dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#fbfaf7';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(this.ox, this.oy);
    ctx.scale(this.scale, this.scale);
    drawPrims(ctx, this.prims, 1 / this.scale);
    ctx.restore();
    ctx.fillStyle = '#30343a';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(this.title, 16, 52);
  }
}
