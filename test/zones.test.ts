import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Zone } from '../src/api.ts';
import { Zones, packZones } from '../src/ground/zones.ts';

function zonesOf(list: Record<string, Zone>): Zones {
  const zones = new Zones();
  for (const [id, zone] of Object.entries(list)) zones.set(id, zone);
  return zones;
}

const near = (values: readonly number[], wanted: readonly number[], by = 1e-6): void => {
  assert.equal(values.length, wanted.length);
  values.forEach((value, i) => assert.ok(Math.abs(value - wanted[i]) <= by, `${values} is not ${wanted}`));
};

const pointsOf = (...flat: number[]): { x: number; y: number }[] =>
  flat.flatMap((x, i) => (i % 2 === 0 ? [{ x, y: flat[i + 1] }] : []));

// A square of 100 m with a notch from the north.
const NOTCHED = [0, 0, 100, 0, 100, 100, 70, 100, 70, 30, 30, 30, 30, 100, 0, 100];

test('a box has whole sides, the width to the east, and turns counter-clockwise', () => {
  const [flat] = zonesOf({ a: { x: 10, y: 20, width: 200, height: 60 } }).sorted;
  near(flat.ring, [-90, -10, 110, -10, 110, 50, -90, 50]);
  assert.equal(flat.area, 12_000);

  const [turned] = zonesOf({ a: { x: 10, y: 20, width: 200, height: 60, heading: 90 } }).sorted;
  near(turned.ring, [40, -80, 40, 120, -20, 120, -20, -80]);
});

test('a circle is round to a hundredth of its size, and its surface has no gap', () => {
  const [{ ring, area, triangles }] = zonesOf({ a: { x: 500, y: -300, radius: 100 } }).sorted;
  for (let i = 0; i < ring.length; i += 2) near([Math.hypot(ring[i] - 500, ring[i + 1] + 300)], [100]);
  near([area / 31_416], [1], 0.01);
  assert.equal(triangles.length / 3, ring.length / 2 - 2);
});

test('the surface of a shape with a notch leaves the notch open, whichever way its points run', () => {
  const back = pointsOf(...NOTCHED).reverse();
  for (const points of [pointsOf(...NOTCHED), back, [...back, back[0]]]) {
    const [{ ring, triangles, area }] = zonesOf({ a: { points } }).sorted;
    assert.equal(area, 7200);
    let covered = 0;
    for (let i = 0; i < triangles.length; i += 3) {
      const [[ax, ay], [bx, by], [cx, cy]] = [0, 1, 2].map((k) => ring.slice(2 * triangles[i + k]));
      covered += Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2;
    }
    assert.equal(covered, 7200);
  }
});

test('the name at a place is that of the smallest zone with a name', () => {
  const zones = zonesOf({
    small: { x: 0, y: 0, radius: 10, label: 'Small' },
    unnamed: { x: 0, y: 0, radius: 20 },
    large: { x: 0, y: 0, width: 200, height: 60, heading: 30, label: 'Large' },
    notched: { points: pointsOf(...NOTCHED).map(({ x, y }) => ({ x: x + 1000, y })), label: 'Notched' },
  });
  const names = pointsOf(0, 0, 15, 0, 69, 40, 69, -40, 1010, 80, 1050, 80, 1050, 20).map((at) => zones.labelAt(at));
  assert.deepEqual(names, ['Small', 'Large', 'Large', '', 'Notched', '', 'Notched']);

  zones.set('small', { x: 500, y: 0, radius: 10, label: 'Small' });
  assert.equal(zones.labelAt({ x: 0, y: 0 }), 'Large');
  zones.set('large', null);
  assert.equal(zones.labelAt({ x: 0, y: 0 }), '');
});

test('the list stays the same until a change, and a large zone comes before a small one', () => {
  const zones = zonesOf({ small: { x: 0, y: 0, radius: 10 }, large: { x: 0, y: 0, radius: 20 } });
  const { sorted } = zones;
  assert.ok(sorted[0].area > sorted[1].area);
  assert.equal(zones.sorted, sorted);
  zones.set('more', { x: 0, y: 0, radius: 5 });
  assert.notEqual(zones.sorted, sorted);
  assert.equal(zones.sorted.length, 3);
});

test('the zones for the card: each line closes and ends, and a surface keeps to the points of its zone', () => {
  const zones = zonesOf({
    b: { points: pointsOf(7, 7, 8, 7, 8, 8), color: 'half', opacity: 0.5 },
    a: { x: 0, y: 0, width: 20, height: 20, opacity: 3 },
  });
  const { points, indices } = packZones(zones.sorted, (text) => (text === 'half' ? [1, 0.5, 0, 0.5] : [0, 0, 1, 1]));
  const places = new Float32Array(points.buffer);
  const placeAt = (i: number): number[] => [...places.subarray(i * 4, i * 4 + 2)];
  const lookAt = (i: number): number[] => [...points.subarray(i * 16 + 8, i * 16 + 16)];
  assert.equal(points.length, (5 + 4) * 16);
  assert.deepEqual([placeAt(0), placeAt(4), placeAt(5), placeAt(8)], [placeAt(4), [-10, -10], [7, 7], [7, 7]]);
  // The width and the mark of a line, the opacity of the surface, and the colour.
  assert.deepEqual([0, 3, 4].map(lookAt), [
    [0, 0, 255, 0, 0, 0, 255, 255],
    [0, 0, 255, 0, 0, 0, 255, 255],
    [0, 1, 255, 0, 0, 0, 255, 255],
  ]);
  assert.deepEqual(lookAt(5), [0, 0, 64, 0, 255, 128, 0, 255]);
  assert.equal(indices.length, 3 * (2 + 1));
  assert.deepEqual([...indices].slice(6).sort(), [5, 6, 7]);
  assert.equal(packZones([], () => [0, 0, 0, 0]).points.length, 0);
});
