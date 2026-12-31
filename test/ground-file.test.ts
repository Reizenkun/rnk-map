import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readGround } from '../src/data/ground-file.ts';
import { groundFile } from './support/stand-in.ts';

const FILE = groundFile([
  { name: 'road', form: 'mesh', chunks: [[-3000, 50, -2990, 50, -3000, 60.5]], shades: [200, 175, 190] },
  {
    name: 'city',
    form: 'area',
    chunks: [
      [0, 0, 10, 0, 0, 10],
      [100, 100, 110, 100, 100, 120],
      [5, 5, 6, 5, 5, 6],
    ],
  },
  { name: 'line-main', form: 'line', chunks: [[-5, 3, 25, 3]] },
]);

test('the groups know their chunks, and the buffers hold every corner, index and point', () => {
  const mesh = readGround(FILE);

  assert.deepEqual(mesh.groups.get('city')?.chunks.slice(0, 2), [
    { start: 3, count: 3, west: 0, south: 0, east: 10, north: 10 },
    { start: 6, count: 3, west: 100, south: 100, east: 110, north: 120 },
  ]);
  assert.deepEqual(mesh.groups.get('line-main')?.chunks, [
    { start: 0, count: 2, west: -5, south: 3, east: 25, north: 3 },
  ]);
  assert.deepEqual([...mesh.corners.slice(0, 8)], [-3000, 50, -2990, 50, -3000, 60.5, 0, 0]);
  assert.deepEqual([...mesh.indices], [...Array(12).keys()]);
  assert.equal(mesh.points.byteLength, 24);
});

test('a corner without a shade gets one that nothing draws', () => {
  assert.deepEqual([...readGround(FILE).shades], [200, 175, 190, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test('a file that is cut off, of another kind or of another version is refused with a reason', () => {
  assert.throws(() => readGround(new ArrayBuffer(0)), /not a ground file/);
  assert.throws(() => readGround(new TextEncoder().encode('<!doctype html> ').buffer), /not a ground file/);
  assert.throws(() => readGround(FILE.slice(0, FILE.byteLength - 1)), /not complete/);
  assert.throws(() => readGround(groundFile([], 2)), /version 2 and the library reads version 3/);
});
