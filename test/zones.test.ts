import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Zone } from '../src/api.ts';
import type { Colour } from '../src/ground/colours.ts';
import { ZONE_CORNER_BYTES, Zones, packZones } from '../src/ground/zones.ts';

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

test('the shape is that of the field with a value: a page can fill a zone from its settings', () => {
  const none = undefined;
  const same = (given: Zone, plain: Zone): void =>
    assert.deepEqual(zonesOf({ a: given }).sorted[0].ring, zonesOf({ a: plain }).sorted[0].ring);
  const [middle, sides] = [
    { x: 10, y: 20 },
    { width: 200, height: 60 },
  ];
  same({ ...middle, radius: 50, points: none, width: none }, { ...middle, radius: 50 });
  same({ ...middle, ...sides, points: none, radius: none, heading: none }, { ...middle, ...sides });
  const points = pointsOf(...NOTCHED);
  same({ x: none, y: none, points, radius: none, width: none }, { points });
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
  const names = pointsOf(0, 0, 15, 0, 69, 40, 69, -40, 1010, 80, 1050, 80, 1050, 20).map((at) => zones.at(at)?.label);
  assert.deepEqual(names, ['Small', 'Large', 'Large', undefined, 'Notched', undefined, 'Notched']);

  zones.set('small', { x: 500, y: 0, radius: 10, label: 'Small' });
  assert.equal(zones.at({ x: 0, y: 0 })?.label, 'Large');
  zones.set('large', null);
  assert.equal(zones.at({ x: 0, y: 0 }), undefined);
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

test('a zone that goes stays until it has faded out, and one that changes does not come anew', () => {
  const zones = zonesOf({ a: { x: 0, y: 0, radius: 10, label: 'A' } });
  const [come] = zones.sorted;
  assert.equal(zones.isFading, true);
  zones.step(come.timeMs + 1000);
  assert.deepEqual([zones.isFading, zones.sorted], [false, [come]]);

  zones.set('a', { x: 50, y: 0, radius: 10, label: 'A' });
  const [changed] = zones.sorted;
  assert.deepEqual([changed.ring[0], changed.timeMs, changed.isGoing], [60, come.timeMs, false]);
  assert.equal(zones.isFading, false);

  // One that goes and comes before the next picture is as visible as before.
  zones.set('a', null);
  zones.set('a', { x: 50, y: 0, radius: 10, label: 'A' });
  assert.equal(zones.sorted.length, 1);
  assert.ok(Math.abs(zones.sorted[0].timeMs - come.timeMs) < 50);

  const nowMs = performance.now();
  zones.set('a', null);
  const [going] = zones.sorted;
  assert.deepEqual([going.isGoing, going.ring, zones.at({ x: 50, y: 0 })], [true, changed.ring, undefined]);
  zones.step(nowMs);
  assert.equal(zones.sorted.length, 1);
  zones.step(going.timeMs);
  assert.deepEqual(zones.sorted, []);
});

test('the card gets the corners of all zones with their colour and number, and triangles that keep to their zone', () => {
  const zones = zonesOf({
    b: { points: pointsOf(7, 7, 8, 7, 8, 8), color: 'half', opacity: 0.5 },
    a: { x: 0, y: 0, width: 20, height: 20, opacity: 3 },
    c: { points: pointsOf(1, 1, 2, 1, 2, 1.5) },
  });
  const colourOf = (text: string | undefined): Colour => (text === 'half' ? [1, 0.6, 0, 0.5] : [0, 0, 1, 1]);
  const { corners, indices } = packZones(zones.sorted, { opacity: 0.4, colourOf });
  const cornerAt = (i: number): number[] => {
    const from = i * ZONE_CORNER_BYTES;
    const [x, y, , number] = new Float32Array(corners.buffer, from, 4);
    return [x, y, number, ...corners.subarray(from + 8, from + 12)];
  };
  assert.equal(corners.length, (4 + 3 + 3) * ZONE_CORNER_BYTES);
  assert.deepEqual([0, 3, 4, 6, 7].map(cornerAt), [
    [-10, -10, 0, 0, 0, 255, 255],
    [-10, 10, 0, 0, 0, 255, 255],
    [7, 7, 1, 255, 153, 0, 64],
    [8, 8, 1, 255, 153, 0, 64],
    [1, 1, 2, 0, 0, 255, 102],
  ]);
  assert.equal(indices.length, 3 * (2 + 1 + 1));
  assert.deepEqual([...indices].slice(6).sort(), [4, 5, 6, 7, 8, 9]);
});
