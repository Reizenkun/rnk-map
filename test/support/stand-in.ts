/** Small map files for the tests, in the form of the real ones (docs/data-files.md). So the tests need no release. */
import type { NameData, PostalCode } from '../../src/data/name-files.ts';

interface Shapes {
  readonly name: string;
  readonly form: 'mesh' | 'area' | 'line';
  /** Each chunk is a flat list of x and y in metres: three corners for a triangle, or the points of one line. */
  readonly chunks: readonly (readonly number[])[];
  /** The shade of each corner of a `mesh`. The groups with shades come first in a file. */
  readonly shades?: readonly number[];
}

const join = (parts: readonly Uint8Array[]): ArrayBuffer => {
  const bytes = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes.buffer;
};

export function groundFile(groups: readonly Shapes[], version = 3): ArrayBuffer {
  const corners: number[] = [];
  const indices: number[] = [];
  const points: number[] = [];
  const chunkOf = (form: Shapes['form'], places: readonly number[]): number[] => {
    const [xs, ys] = [places.filter((_, i) => i % 2 === 0), places.filter((_, i) => i % 2 === 1)];
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    if (form === 'line') {
      points.push(...places);
      return [points.length / 2 - xs.length, xs.length, ...box];
    }
    corners.push(...places.map((place, i) => Math.round((place - box[i % 2]) * 30)));
    indices.push(...xs.keys());
    return [xs.length, xs.length, ...box];
  };
  const rows = groups.map(({ name, form, chunks }) => ({
    name,
    form,
    chunks: chunks.map((places) => chunkOf(form, places)),
  }));
  const shades = groups.flatMap((group) => group.shades ?? []);
  const counts = {
    corners: corners.length / 2,
    indices: indices.length,
    points: points.length / 2,
    shades: shades.length,
  };
  const text = JSON.stringify({ version, ...counts, groups: rows });
  const head = new TextEncoder().encode(text.padEnd(Math.ceil(text.length / 4) * 4));
  const pointBytes = new DataView(new ArrayBuffer(counts.points * 12));
  points.forEach((value, i) => pointBytes.setFloat32((i >> 1) * 12 + (i % 2) * 4, value, true));
  return join([
    new TextEncoder().encode('GMAP'),
    new Uint8Array(new Uint32Array([head.length]).buffer),
    head,
    new Uint8Array(new Uint16Array(corners).buffer),
    new Uint8Array(new Uint16Array(indices).buffer),
    new Uint8Array(pointBytes.buffer),
    new Uint8Array(shades),
  ]);
}

/** A road between two nodes by their index. The lanes are those there and back, 0 closes a direction. */
export interface TestRoad {
  readonly from: number;
  readonly to: number;
  readonly lanes: readonly [forth: number, back: number];
  readonly flags?: number;
  /** The index of the name plus 1. */
  readonly street?: number;
  readonly through?: readonly (readonly [x: number, y: number])[];
}

export const STREET = 3;

/** A number of variable length, as `NumberReader` in src/routes/roads-file.ts reads it. */
function unsigned(value: number): number[] {
  return value < 128 ? [value] : [(value % 128) + 128, ...unsigned(Math.floor(value / 128))];
}
const signed = (value: number): number[] => unsigned(value < 0 ? -value * 2 - 1 : value * 2);

/** Nodes are `[x, y, z]` in metres. The roads must be sorted by their first node. `directions` are in degrees from east. */
export function roadFile(
  nodes: readonly (readonly [x: number, y: number, z: number])[],
  roads: readonly TestRoad[],
  names: readonly (readonly [string, string])[] = [],
  directions: readonly (readonly [road: number, atFirst: number, atSecond: number])[] = [],
): ArrayBuffer {
  const text = [...new TextEncoder().encode(JSON.stringify(names))];
  const units = nodes.map(([x, y, z]) => [x * 10, y * 10, z * 2]);
  const nodeBytes = units.flatMap((node, i) =>
    node.flatMap((value, axis) => signed(value - (units[i - 1]?.[axis] ?? 0))),
  );
  const edgeBytes = roads.flatMap(({ from, to, lanes: [forth, back], flags = STREET, street = 0, through = [] }, i) => {
    let [x, y] = units[from];
    const shape = through.flatMap(([nextX, nextY]) => {
      const step = [...signed(nextX * 10 - x), ...signed(nextY * 10 - y)];
      [x, y] = [nextX * 10, nextY * 10];
      return step;
    });
    const width = 8;
    const head = [...unsigned(from - (roads[i - 1]?.from ?? 0)), ...signed(to - from), flags, forth * 16 + back, width];
    return [...head, ...unsigned(street), ...unsigned(through.length), ...shape];
  });
  const directionBytes = directions.flatMap(([road, ...ends], i) => [
    ...unsigned(road - (directions[i - 1]?.[0] ?? 0)),
    ...ends.flatMap((degrees) => unsigned(degrees * 10)),
  ]);
  const end = directions.length === 0 ? [] : [...unsigned(directions.length), ...directionBytes];
  const words = new Uint8Array(new Uint32Array([1, nodes.length, roads.length, text.length]).buffer);
  return join([
    new TextEncoder().encode('GTAR'),
    words,
    Uint8Array.from([...text, ...nodeBytes, ...edgeBytes, ...end]),
  ]);
}

/**
 * An island with a city, a square of streets with names, and postal codes. A second one with a road lies where Cayo Perico is.
 * For the check in the browser.
 */
export const ISLAND = {
  ground: groundFile([
    {
      name: 'land',
      form: 'mesh',
      chunks: [
        [-2000, -3000, 2000, -3000, 0, 6000],
        [4000, -6000, 6000, -6000, 5000, -4000],
      ],
      shades: [100, 100, 100, 100, 100, 100],
    },
    { name: 'city', form: 'area', chunks: [[-900, -2000, 900, -2000, 0, 500]] },
    { name: 'line-main', form: 'line', chunks: [[-500, -1500, 500, -1500]] },
  ]),
  roads: roadFile(
    [
      [-500, -1500, 10],
      [-500, -500, 10],
      [500, -1500, 10],
      [500, -500, 10],
      [4800, -5600, 10],
      [5200, -5600, 10],
    ],
    [
      { from: 0, to: 1, lanes: [1, 1], street: 1 },
      { from: 0, to: 2, lanes: [1, 1], street: 2 },
      { from: 1, to: 3, lanes: [1, 1], street: 2 },
      { from: 2, to: 3, lanes: [1, 1], street: 1 },
      { from: 4, to: 5, lanes: [1, 1] },
    ],
    [
      ['First St', 'Первая улица'],
      ['Second St', 'Вторая улица'],
    ],
  ),
  names: {
    version: 1,
    places: [
      { kind: 'city', text: ['Island City', 'Город на острове'], x: 0, y: -1000, zoom: 0 },
      { kind: 'city', text: ['Far Island', 'Дальний остров'], x: 5000, y: -5300, zoom: 0 },
    ],
    streets: [['First St', 'Первая улица']],
    spots: [[0, -500, -1000, 90, 2, 1, 12]],
  } satisfies NameData & { version: number },
  postals: [
    ['101', -450, -1450],
    ['102', 0, -1450],
    ['103', 450, -1000],
  ] satisfies PostalCode[],
};
