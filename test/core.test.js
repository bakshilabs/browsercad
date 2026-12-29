import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { findRooms } from '../src/geometry.js';
import { sampleProject, normalize } from '../src/model.js';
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

test('sample house has four rooms totalling the footprint', () => {
  const p = sampleProject();
  const rooms = findRooms(p.walls);
  assert.equal(rooms.length, 4);
  assert.ok(Math.abs(rooms.reduce((s, r) => s + r.area, 0) - 96) < 1e-6);
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(p))), p);
});

test('plan DXF is well formed and door arcs sweep 90 degrees', () => {
  const p = sampleProject();
  const dxf = planDxf(p, findRooms(p.walls)).split('\r\n');
  assert.equal(dxf.at(-2), 'EOF');
  assert.equal(dxf.length % 2, 1); // code/value pairs plus trailing newline
  const count = (name) => dxf.filter((l, i) => i % 2 === 1 && l === name && dxf[i - 1] === '0').length;
  assert.equal(count('ARC'), 4);
  assert.equal(count('POLYLINE'), count('SEQEND'));
  for (let i = 0; i < dxf.length; i++) {
    if (dxf[i] === 'ARC') {
      const seg = dxf.slice(i, i + 16);
      const a0 = +seg[seg.indexOf('50') + 1], a1 = +seg[seg.indexOf('51') + 1];
      assert.ok(Math.abs(((a1 - a0 + 360) % 360) - 90) < 1e-3);
    }
  }
  // Walls are broken at openings: 7 walls + 10 openings = 17 solid pieces.
  assert.equal(planPrimitives(p, []).filter((q) => q.layer === 'WALLS').length, 17);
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
