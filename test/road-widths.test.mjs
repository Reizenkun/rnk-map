/** The build puts the name of a street into the middle of its drawn road. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { withRoadWidths } from '../scripts/road-widths.mjs';
import { readGround } from '../src/data/ground-file.ts';
import { groundFile } from './support/stand-in.ts';

const ROAD = 200;
const HOUSE = 125;

/** A box of two triangles. */
const box = (west, south, east, north) => [
  west,
  south,
  east,
  south,
  east,
  north,
  west,
  south,
  east,
  north,
  west,
  north,
];

test('a spot goes to the middle of its road and gets the width of it', () => {
  const ground = readGround(
    groundFile([
      {
        name: 'road',
        form: 'mesh',
        chunks: [[...box(-100, 0, 100, 12), ...box(-100, 40, 100, 60)]],
        shades: [...Array(6).fill(ROAD), ...Array(6).fill(HOUSE)],
      },
    ]),
  );
  const spots = [
    [0, 0, 4, 0, 2, 3],
    [0, 0, -5, 0, 2, 3],
    [0, 0, 50, 0, 2, 3],
    [0, 0, 6, 90, 2, 3],
  ];
  const found = withRoadWidths({ version: 1, spots }, ground);

  assert.equal(found.version, 1);
  assert.deepEqual(found.spots, [
    [0, 0, 6, 0, 2, 3, 12],
    // Beside the road.
    [0, 0, 6, 0, 2, 3, 12],
    // On a house.
    [0, 0, 50, 0, 2, 3, 0],
    // Across the road: the letters have no room.
    [0, 0, 6, 90, 2, 3, 0],
  ]);
  assert.deepEqual(withRoadWidths(found, ground), found);
});
