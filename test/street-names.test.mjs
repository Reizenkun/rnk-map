/** The build puts the name of a street on a straight piece of its drawn road and measures the road there. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { placeStreetNames } from '../scripts/street-names.mjs';
import { readGround } from '../src/data/ground-file.ts';
import { groundFile } from './support/stand-in.ts';

const [HOUSE, ROAD, RAIL] = [125, 200, 225];

/** A box of two triangles, with its colour. */
const box = (shade, west, south, east, north) => ({
  corners: [west, south, east, south, east, north, west, south, east, north, west, north],
  shades: Array(6).fill(shade),
});

/** Places the only name of a street: `boxes` is the drawing, `line` the street in the road graph. */
function place(boxes, line, spot) {
  const mesh = {
    name: 'road',
    form: 'mesh',
    chunks: [boxes.flatMap(({ corners }) => corners)],
    shades: boxes.flatMap(({ shades }) => shades),
  };
  const roads = {
    names: [['Elm St', '']],
    edges: 1,
    street: [1],
    first: [0],
    second: [1],
    shape: [0, line.length],
    pointX: line.map(([x]) => x),
    pointY: line.map(([, y]) => y),
  };
  const labels = { version: 1, streets: [['Elm St', '']], spots: [[0, ...spot, 2, 3]] };
  const placed = placeStreetNames(labels, readGround(groundFile([mesh])), roads);
  // The names of a release are placed already.
  if (placed.spots.length > 0) assert.equal(placeStreetNames(placed, null, null), placed);
  return placed.spots[0]?.map((number) => number + 0) ?? null;
}

const LINE = [
  [-150, 3],
  [150, 3],
];

test('a name goes to the middle of the drawn road and gets its width', () => {
  const road = box(ROAD, -150, 0, 150, 12);
  assert.deepEqual(place([road], LINE, [0, 4, 0]), [0, 0, 6, 0, 2, 3, 12]);
  // The generator of the file turned it a little, and a house stands beside the road.
  assert.deepEqual(place([road, box(HOUSE, -150, 12, 150, 40)], LINE, [20, 9, 9]), [0, 20, 6, 0, 2, 3, 12]);
});

test('rails in a street are a part of it, and rails beside it are not', () => {
  const street = [box(ROAD, -150, -10, 150, 0), box(RAIL, -150, 0.2, 150, 5.8), box(ROAD, -150, 6, 150, 16)];
  assert.deepEqual(place(street, LINE, [0, 3, 0]), [0, 0, 3, 0, 2, 3, 26]);
  assert.deepEqual(
    place(
      street.slice(0, 2),
      [
        [-150, -5],
        [150, -5],
      ],
      [0, -5, 0],
    ),
    [0, 0, -5, 0, 2, 3, 10],
  );
});

test('a name moves out of a crossing and keeps the width of its road', () => {
  const crossing = [box(ROAD, -150, 0, 150, 12), box(ROAD, -10, -100, 10, 100)];
  const [, x, y, angle, , , width] = place(crossing, LINE, [2, 6, 0]);
  assert.deepEqual([y, angle, width], [6, 0, 12]);
  assert.ok(Math.abs(x) > 20 && Math.abs(x) < 40, `it moved to ${x}`);
});

test('a name stays away where its road is too short, too narrow or not straight', () => {
  const short = [box(ROAD, 0, 0, 20, 12)];
  assert.equal(
    place(
      short,
      [
        [0, 6],
        [20, 6],
      ],
      [10, 6, 0],
    ),
    null,
  );
  assert.equal(
    place(
      [box(ROAD, -150, 0, 150, 4)],
      [
        [-150, 2],
        [150, 2],
      ],
      [0, 2, 0],
    ),
    null,
  );
  const steps = [0, 1, 2, 3, 4].map((i) => i * 16 - 32);
  const winding = steps.map((x, i) => box(ROAD, x, (i % 2) * 12, x + 16, (i % 2) * 12 + 12));
  assert.equal(
    place(
      winding,
      steps.map((x, i) => [x + 8, (i % 2) * 12 + 6]),
      [0, 6, 0],
    ),
    null,
  );
});
