import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { ON_MAIN_LAND, isOnCayoPerico } from '../src/data/cayo-perico.ts';
import { MapFiles, filesOf } from '../src/data/files.ts';
import { readGround } from '../src/data/ground-file.ts';
import { RoadGraph } from '../src/routes/road-graph.ts';
import { readRoads } from '../src/routes/roads-file.ts';
import { Camera } from '../src/view/camera.ts';
import { scaleAt } from '../src/view/view.ts';
import { groundFile, roadFile } from './support/stand-in.ts';

/** In each list of these files something of the island stands before and behind that of the main land. */
const GROUND = groundFile([
  {
    name: 'land',
    form: 'mesh',
    chunks: [
      [4400, -5000, 5400, -5000, 4400, -4000],
      [0, 0, 10, 0, 0, 10],
    ],
    shades: [10, 20, 30, 40, 50, 60],
  },
  {
    name: 'city',
    form: 'area',
    chunks: [
      [100, 100, 110, 100, 100, 120],
      [5000, -5100, 5010, -5100, 5000, -5090],
    ],
  },
  {
    name: 'line-main',
    form: 'line',
    chunks: [
      [4500, -4500, 4600, -4500],
      [-5, 3, 25, 3],
    ],
  },
]);
const ROADS = roadFile(
  [
    [4400, -4500, 0],
    [4600, -4500, 0],
    [0, 0, 0],
    [200, 0, 0],
    [200, 200, 0],
    [4600, -4700, 0],
  ],
  [
    { from: 0, to: 1, lanes: [1, 1], through: [[4500, -4480]] },
    { from: 1, to: 5, lanes: [1, 1] },
    { from: 2, to: 3, lanes: [2, 0], street: 1, through: [[100, 10]] },
    { from: 3, to: 4, lanes: [1, 1] },
  ],
  [['First St', 'Первая улица']],
  [
    [1, 10, 20],
    [3, 30, 40],
  ],
);
const NAMES = {
  version: 1,
  places: [
    { kind: 'city', text: ['Cayo Perico', 'Кайо-Перико'], x: 5000, y: -5300, zoom: 0 },
    { kind: 'city', text: ['Los Santos', 'Лос-Сантос'], x: 0, y: 0, zoom: 0 },
  ],
  streets: [['First St', 'Первая улица']],
  spots: [
    [0, 4500, -4500, 0, 3, 3],
    [0, 100, 0, 0, 3, 3],
  ],
};

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** The network answers with the files above. */
function answer(): void {
  const files: Record<string, () => Response> = {
    'ground.bin': () => new Response(GROUND),
    'roads.bin': () => new Response(ROADS),
    'labels.json': () => Response.json(NAMES),
  };
  globalThis.fetch = (async (url: string) => files[url.split('/').at(-1)!]()) as typeof fetch;
}

test('the files of a map without the island give the main land alone', async () => {
  answer();
  const [alone, both] = [new MapFiles('https://map/data/'), new MapFiles('https://map/data/', true)];

  const chunksIn = async (files: MapFiles): Promise<number[]> =>
    [...(await files.ground()).groups.values()].map(({ chunks }) => chunks.length);
  assert.deepEqual(
    [await chunksIn(alone), await chunksIn(both)],
    [
      [1, 1, 1],
      [2, 2, 2],
    ],
  );
  const namesIn = async (files: MapFiles): Promise<string[]> => (await files.names()).places.map(({ text }) => text[0]);
  assert.deepEqual([await namesIn(alone), await namesIn(both)], [['Los Santos'], ['Cayo Perico', 'Los Santos']]);
  assert.deepEqual([(await alone.names()).spots.length, (await both.names()).spots.length], [1, 2]);

  const roadAt = async (files: MapFiles, x: number, y: number) => (await files.roads()).nearest({ x, y }, 1000);
  assert.equal(await roadAt(alone, 4500, -4500), null);
  assert.equal((await roadAt(both, 4500, -4500))?.edge, 0);
});

test('two maps of one page with different options have files of their own', () => {
  assert.equal(filesOf(), filesOf(undefined, false));
  assert.notEqual(filesOf(), filesOf(undefined, true));
  assert.equal(filesOf(undefined, true), filesOf(undefined, true));
});

test('a chunk draws the same triangles and points with the island and without it', () => {
  const [both, alone] = [readGround(GROUND), readGround(GROUND, ON_MAIN_LAND)];

  assert.deepEqual(alone.groups.get('land')?.chunks, both.groups.get('land')?.chunks.slice(1));
  assert.deepEqual(alone.groups.get('city')?.chunks, both.groups.get('city')?.chunks.slice(0, 1));
  assert.deepEqual(alone.groups.get('line-main')?.chunks, both.groups.get('line-main')?.chunks.slice(1));
  for (const list of ['corners', 'shades', 'indices', 'points'] as const) assert.deepEqual(alone[list], both[list]);
});

test('the roads that are left out leave no gap in the lists', () => {
  const roads = readRoads(ROADS, ON_MAIN_LAND);

  assert.equal(roads.edges, 2);
  assert.deepEqual(
    [[...roads.first], [...roads.second]],
    [
      [2, 3],
      [3, 4],
    ],
  );
  assert.deepEqual(
    [[...roads.lanes], [...roads.street]],
    [
      [0x20, 0x11],
      [1, 0],
    ],
  );
  assert.deepEqual([...roads.shape], [0, 3, 5]);
  const directions = [...roads.directions].map(([edge, ends]) => [edge, ...ends.map((end) => (end * 180) / Math.PI)]);
  assert.deepEqual(
    directions.map((numbers) => numbers.map(Math.round)),
    [[1, 30, 40]],
  );
  assert.deepEqual(
    [[...roads.pointX], [...roads.pointY]],
    [
      [0, 100, 200, 200, 200],
      [0, 10, 0, 0, 200],
    ],
  );
});

test('a route on the island follows its roads, and none leads over the sea', () => {
  const graph = new RoadGraph(ROADS);
  const at = (x: number, y: number) => graph.nearest({ x, y }, 100)!;
  assert.deepEqual(graph.route(at(4450, -4490), at(4600, -4700))?.arcs, [0, 2]);

  // A road that no file has leads over the sea here: the answer comes before a search.
  const withBridge = new RoadGraph(
    roadFile(
      [
        [0, 0, 0],
        [4000, -4000, 0],
      ],
      [{ from: 0, to: 1, lanes: [1, 1] }],
    ),
  );
  const [main, island] = [withBridge.nearest({ x: 0, y: 0 }, 10)!, withBridge.nearest({ x: 4000, y: -4000 }, 10)!];
  assert.deepEqual([withBridge.route(main, island), withBridge.route(island, main)], [null, null]);
});

test('the first view, the smallest zoom and the limits hold the island only when the map shows it', () => {
  const [alone, both] = [new Camera(), new Camera(true)];
  for (const camera of [alone, both]) camera.resize(1000, 1000);
  const edges = ({ view: { x, y, scaleX, scaleY } }: Camera): number[] =>
    [x - 500 / scaleX, x + 500 / scaleX, y - 500 / scaleY, y + 500 / scaleY].map(Math.round);

  assert.deepEqual(edges(alone), [-5950, 6450, -4000, 8400]);
  assert.deepEqual(edges(both), [-6200, 8800, -6600, 8400]);
  for (const camera of [alone, both]) camera.show({ x: 9000, y: -9000, zoom: -9 });
  assert.deepEqual([alone.look.x, alone.look.y, Math.round(1000 / scaleAt(alone.look.zoom))], [4500, -4000, 12400]);
  assert.deepEqual([both.look.x, both.look.y, Math.round(1000 / scaleAt(both.look.zoom))], [6600, -6600, 15000]);
});

test('the box holds the island and nothing of the main land', () => {
  // The airstrip, the villa, and the south-east corner of the main land with the sea at its coast.
  assert.deepEqual([isOnCayoPerico(4360, -4570), isOnCayoPerico(5010, -5750)], [true, true]);
  assert.deepEqual([isOnCayoPerico(1400, -3600), isOnCayoPerico(3190, -3710)], [false, false]);
});
