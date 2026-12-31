/** The build writes the full stop of a shortened word into both files with street names. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { labelsWithFullStops, roadsWithFullStops, withFullStops } from '../scripts/full-stops.mjs';
import { readRoads } from '../src/routes/roads-file.ts';
import { ISLAND } from './support/stand-in.ts';

test('a shortened word gets one full stop, also inside a name, and a whole word gets none', () => {
  const names = {
    'Strawberry Ave': 'Strawberry Ave.',
    'Mt Haan Rd': 'Mt. Haan Rd.',
    'South Mo Milton Dr': 'South Mo Milton Dr.',
    'Boulevard Del Perro': 'Boulevard Del Perro',
    'West Mirror Drive': 'West Mirror Drive',
    'Playa Vista': 'Playa Vista',
    'Strangeways Dr': 'Strangeways Dr.',
  };
  for (const [name, wanted] of Object.entries(names)) {
    assert.equal(withFullStops(name), wanted);
    assert.equal(withFullStops(wanted), wanted);
  }
});

test('the names on the map and those of the roads change alike, and the roads stay', () => {
  const before = readRoads(ISLAND.roads);
  const bytes = roadsWithFullStops(Buffer.from(ISLAND.roads));
  const after = readRoads(Uint8Array.from(bytes).buffer);
  assert.deepEqual(after, { ...before, names: before.names.map(([english, russian]) => [`${english}.`, russian]) });
  assert.deepEqual(labelsWithFullStops({ version: 1, streets: [['First St', 'Первая улица']] }).streets, [
    ['First St.', 'Первая улица'],
  ]);
  assert.deepEqual(roadsWithFullStops(bytes), bytes);
});
