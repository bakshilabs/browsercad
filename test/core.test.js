import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { findRooms } from '../src/geometry.js';
import { Model, normalize, levelElevation } from '../src/model.js';
import { sampleProject } from '../src/houses.js';

/** The sample house opened on a given storey, as the editor sees it. */
const open = (level = 0) => { const m = new Model(); m.data = sampleProject(); m.level = level; return m.data; };
import { planDxf, modelDxf, planPrimitives } from '../src/export.js';

const wall = (ax, ay, bx, by) => ({ id: `${ax},${ay},${bx},${by}`, a: { x: ax, y: ay }, b: { x: bx, y: by }, thickness: 0.2, height: 2.7 });

test('a closed square is one room of the right area', () => {
  const rooms = findRooms([wall(0, 0, 4, 0), wall(4, 0, 4, 3), wall(4, 3, 0, 3), wall(0, 3, 0, 0)]);
  assert.equal(rooms.length, 1);
  assert.ok(Math.abs(rooms[0].area - 12) < 1e-6);
});

test('an open run of walls is not a room', () => {
  assert.equal(findRooms([wall(0, 0, 4, 0), wall(4, 0, 4, 3), wall(4, 3, 0, 3)]).length, 0);
});

test('a T-junction partition splits a room in two; a stub does not', () => {
  const box = [wall(0, 0, 4, 0), wall(4, 0, 4, 3), wall(4, 3, 0, 3), wall(0, 3, 0, 0)];
  const split = findRooms([...box, wall(1, 0, 1, 3)]);
  assert.deepEqual(split.map((r) => +r.area.toFixed(3)).sort(), [3, 9]);
  assert.equal(findRooms([...box, wall(2, 0, 2, 1.5)]).length, 1);
});

test('crossing walls are split at the crossing', () => {
  const rooms = findRooms([wall(0, 0, 4, 0), wall(4, 0, 4, 4), wall(4, 4, 0, 4), wall(0, 4, 0, 0), wall(2, 0, 2, 4), wall(0, 2, 4, 2)]);
  assert.equal(rooms.length, 4);
});

test('sample house: rooms on both storeys add up to their footprints', () => {
  const area = (p) => findRooms(p.walls).reduce((s, r) => s + r.area, 0);
  const ground = open(0), first = open(1);
  const main = 220, wings = 2 * 66.5, bays = 2 * 7.2;
  assert.equal(findRooms(ground.walls).length, 15);
  assert.ok(Math.abs(area(ground) - (main + wings + bays + 45.5)) < 1e-6); // with the garage
  assert.equal(findRooms(first.walls).length, 20);
  assert.ok(Math.abs(area(first) - (main + wings + bays + 7)) < 1e-6);     // balconies over the bays and the door
  assert.ok(Math.abs(levelElevation(first, 1) - 3.5) < 1e-9);
  assert.ok(Math.abs(levelElevation(first, 2) - 7) < 1e-9);
  const plain = JSON.parse(JSON.stringify(ground));
  assert.deepEqual(normalize(plain), plain);
});

test('a project saved before storeys existed opens as one storey', () => {
  const old = { settings: { name: 'Old' }, walls: [{ id: 'w', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }], openings: [{ type: 'door', wall: 'w', t: 0.5 }], items: [{ type: 'sofa', x: 1, y: 1 }] };
  const p = normalize(old);
  assert.equal(p.levels.length, 1);
  assert.equal(p.levels[0].walls.length, 1);
  assert.equal(p.levels[0].openings.length, 1);
  assert.equal(p.levels[0].items.length, 1);
  assert.equal('walls' in p, false);
});

test('plan DXF is well formed and door arcs sweep 90 degrees', () => {
  const p = open(0);
  const dxf = planDxf(p, findRooms(p.walls)).split('\r\n');
  assert.equal(dxf.at(-2), 'EOF');
  assert.equal(dxf.length % 2, 1); // code/value pairs plus trailing newline
  const count = (name) => dxf.filter((l, i) => i % 2 === 1 && l === name && dxf[i - 1] === '0').length;
  assert.equal(count('ARC'), p.openings.filter((o) => o.type === 'door').length);
  assert.equal(count('POLYLINE'), count('SEQEND'));
  for (let i = 0; i < dxf.length; i++) {
    if (dxf[i] === 'ARC') {
      const seg = dxf.slice(i, i + 16);
      const a0 = +seg[seg.indexOf('50') + 1], a1 = +seg[seg.indexOf('51') + 1];
      assert.ok(Math.abs(((a1 - a0 + 360) % 360) - 90) < 1e-3);
    }
  }
  // Walls are broken at openings: one more solid piece for each opening.
  assert.equal(planPrimitives(p, []).filter((q) => q.layer === 'WALLS').length, p.walls.length + p.openings.length);
});

test('3D DXF writes one z-up 3DFACE per triangle', () => {
  const root = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 3));
  m.position.set(0, 1, 0);
  m.userData.layer = 'WALLS';
  root.add(m);
  const lines = modelDxf(root, THREE).split('\r\n');
  assert.equal(lines.filter((l) => l === '3DFACE').length, 12);
  const zs = lines.filter((l, i) => i % 2 === 1 && ['30', '31', '32', '33'].includes(lines[i - 1])).map(Number);
  assert.equal(Math.min(...zs), 0);
  assert.equal(Math.max(...zs), 2);
});
