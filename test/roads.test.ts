import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ON_MAIN_LAND, isOnCayoPerico } from '../src/data/cayo-perico.ts';
import { MinHeap } from '../src/routes/heap.ts';
import { RoadGraph, type RoadRoute } from '../src/routes/road-graph.ts';
import { AVOIDED, OUTSIDE, readRoads } from '../src/routes/roads-file.ts';
import { STREET, roadFile } from './support/stand-in.ts';

/** A square of 200 m: the south side is one-way to the east, the other sides are open both ways. */
const SQUARE = roadFile(
  [
    [0, 0, 10],
    [200, 0, 20],
    [200, 200, 20],
    [0, 200, 20],
  ],
  [
    { from: 0, to: 1, lanes: [2, 0] },
    { from: 0, to: 3, lanes: [1, 1] },
    { from: 1, to: 2, lanes: [1, 1], through: [[210, 100]] },
    { from: 2, to: 3, lanes: [1, 1] },
  ],
);

function routeIn(
  graph: RoadGraph,
  from: readonly [number, number],
  to: readonly [number, number],
  heading?: number,
): RoadRoute | null {
  const [start, end] = [from, to].map(([x, y]) => graph.nearest({ x, y }, 100)!);
  return graph.route(start, end, heading);
}

test('a route runs with a one-way road and goes round the block against it', () => {
  const graph = new RoadGraph(SQUARE);

  assert.equal(Math.round(routeIn(graph, [50, 0], [150, 0])!.length), 100);
  // To the east end, up the bent side, along the north side and back to the south.
  assert.equal(Math.round(routeIn(graph, [150, 0], [50, 0])!.length), 50 + 201 + 200 + 200 + 50);
});

test('a road that the game avoids costs three times its time', () => {
  const nodes = [
    [0, 0, 0],
    [0, 100, 0],
    [100, 0, 0],
    [100, 100, 0],
  ] as const;
  const roadsWith = (flags: number) => [
    { from: 0, to: 1, lanes: [1, 1] as const },
    { from: 0, to: 2, lanes: [1, 1] as const, flags },
    { from: 1, to: 3, lanes: [1, 1] as const },
    { from: 2, to: 3, lanes: [1, 1] as const },
  ];

  assert.equal(routeIn(new RoadGraph(roadFile(nodes, roadsWith(STREET))), [0, 1], [99, 0])!.length, 100);
  assert.equal(routeIn(new RoadGraph(roadFile(nodes, roadsWith(STREET | AVOIDED))), [0, 50], [100, 50])!.length, 200);
});

test('the nearest road leaves out what no route reaches, and ends at the reach', () => {
  const graph = new RoadGraph(
    roadFile(
      [
        [0, 0, 0],
        [500, 0, 0],
        [0, 50, 0],
        [500, 50, 0],
      ],
      [
        { from: 0, to: 1, lanes: [1, 1], flags: STREET | OUTSIDE },
        { from: 2, to: 3, lanes: [1, 1] },
      ],
    ),
  );

  assert.deepEqual(graph.nearest({ x: 250, y: 10 }, 100), { edge: 1, along: 250, x: 250, y: 50, distance: 40 });
  assert.equal(graph.nearest({ x: 250, y: -100 }, 100), null);
  assert.equal(graph.nearest({ x: 5000, y: 5000 }, 100), null);
});

test('the height finds the bridge, and the heading finds the lane', () => {
  const graph = new RoadGraph(
    roadFile(
      [
        [0, 0, 5],
        [0, 4, 30],
        [400, 0, 5],
        [400, 4, 30],
      ],
      [
        { from: 0, to: 2, lanes: [1, 0] },
        { from: 1, to: 3, lanes: [0, 1] },
      ],
    ),
  );

  assert.equal(graph.nearest({ x: 200, y: 1, z: 29 }, 100)?.edge, 1);
  assert.equal(graph.nearest({ x: 200, y: 3, z: 6 }, 100)?.edge, 0);
  // A heading of 90 is west, one of 270 is east.
  assert.equal(graph.nearest({ x: 200, y: 1, heading: 90 }, 100)?.edge, 1);
  assert.equal(graph.nearest({ x: 200, y: 3, heading: 270 }, 100)?.edge, 0);
});

test('a player who drives on is not sent back at once', () => {
  const graph = new RoadGraph(
    roadFile(
      [
        [0, 0, 0],
        [0, 100, 0],
        [300, 0, 0],
        [300, 100, 0],
      ],
      [
        { from: 0, to: 1, lanes: [1, 1] },
        { from: 0, to: 2, lanes: [1, 1] },
        { from: 1, to: 3, lanes: [1, 1] },
        { from: 2, to: 3, lanes: [1, 1] },
      ],
    ),
  );

  assert.equal(routeIn(graph, [140, 0], [150, 100])!.length, 140 + 100 + 150);
  assert.equal(routeIn(graph, [140, 0], [150, 100], 270)!.length, 160 + 100 + 150);
});

test('no route runs over a road that is marked as outside', () => {
  // The short way from the first node to the last one is outside, the long way round is not.
  const roadsWith = (flags: number) =>
    roadFile(
      [
        [0, 0, 0],
        [200, 0, 0],
        [200, 200, 0],
        [400, 0, 0],
      ],
      [
        { from: 0, to: 1, lanes: [1, 1] },
        { from: 0, to: 2, lanes: [1, 1] },
        { from: 1, to: 3, lanes: [1, 1], flags },
        { from: 2, to: 3, lanes: [1, 1] },
      ],
    );

  assert.equal(routeIn(new RoadGraph(roadsWith(STREET)), [100, 0], [390, 10])!.arcs.length, 3);
  const route = routeIn(new RoadGraph(roadsWith(STREET | OUTSIDE)), [100, 0], [390, 10])!;
  assert.deepEqual(
    route.arcs.map((arc) => arc >> 1),
    [0, 1, 3],
  );
});

test('a start and a target at a crossing use every open road there', () => {
  const graph = new RoadGraph(SQUARE);
  const pointsOf = (from: readonly [number, number], to: readonly [number, number]) => {
    const { x, y } = routeIn(graph, from, to)!;
    return x.map((value, i) => [Math.round(value), Math.round(y[i])]);
  };

  assert.deepEqual(pointsOf([0, 0], [0, 100]), [
    [0, 0],
    [0, 100],
  ]);
  assert.deepEqual(pointsOf([0, 0], [100, 0]), [
    [0, 0],
    [100, 0],
  ]);
  // The south side is closed in this direction, so the way goes round.
  assert.deepEqual(pointsOf([200, 0], [100, 0]), [
    [200, 0],
    [210, 100],
    [200, 200],
    [0, 200],
    [0, 0],
    [100, 0],
  ]);
  assert.deepEqual(pointsOf([205, 50], [200, 0]), [
    [205, 50],
    [200, 0],
  ]);
  assert.deepEqual(pointsOf([0, 200], [200, 0]), [
    [0, 200],
    [200, 200],
    [210, 100],
    [200, 0],
  ]);
  assert.equal(routeIn(graph, [200, 0], [200, 0])!.length, 0);
});

test('a player at a crossing is not sent back at once', () => {
  const graph = new RoadGraph(SQUARE);

  // Both ways round the block take about as long. A heading of 180 is south, so the road to the north lies behind.
  assert.deepEqual([...routeIn(graph, [0, 0], [200, 200], 180)!.x].slice(0, 2), [0, 200]);
  assert.deepEqual([...routeIn(graph, [0, 0], [200, 200], 90)!.y].slice(0, 2), [0, 200]);
});

test('the same place twice is a route of two points without a length', () => {
  const route = routeIn(new RoadGraph(SQUARE), [50, 0], [50, 0])!;

  assert.deepEqual([route.length, route.x, route.at], [0, [50, 50], [0, 0]]);
});

test('a file that is cut off or of another kind is refused with a reason', () => {
  assert.throws(() => readRoads(SQUARE.slice(0, SQUARE.byteLength - 1)), /not complete/);
  assert.throws(() => readRoads(new ArrayBuffer(8)), /not a road file/);
  const roadTo = (to: number) =>
    roadFile(
      [
        [0, 0, 0],
        [200, 0, 0],
      ],
      [{ from: 0, to, lanes: [1, 1] }],
    );
  assert.equal(readRoads(roadTo(1)).edges, 1);
  for (const to of [2, -1]) assert.throws(() => readRoads(roadTo(to)), /not in the file/);
});

test('the heap gives the smallest key first', () => {
  const heap = new MinHeap();
  const keys = [5, 3, 8, 1, 9, 2, 7, 3];
  keys.forEach((key) => heap.push(key, key * 10));

  assert.deepEqual(
    keys.map(() => heap.pop()),
    [10, 20, 30, 30, 50, 70, 80, 90],
  );
  assert.equal(heap.leastKey, Infinity);
});

const REAL_FILE = new URL('../data/roads.bin', import.meta.url);

for (const [land, isWanted] of Object.entries({ 'the main land': ON_MAIN_LAND, 'Cayo Perico': isOnCayoPerico })) {
  test(`300 routes over the real roads of ${land} keep the lanes and have no gap`, (t) => {
    if (!existsSync(REAL_FILE)) return t.skip('there are no map files');
    const graph = new RoadGraph(new Uint8Array(readFileSync(REAL_FILE)).buffer, isWanted);
    const { edges, first, nodeX, nodeY } = graph.net.file;
    if (edges === 0) return t.skip('the map files are older than the island');
    let seed = 7;
    const spot = () => {
      seed = (seed * 16807) % 2147483647;
      const node = first[seed % edges];
      return graph.nearest({ x: nodeX[node], y: nodeY[node] }, 300)!;
    };
    let found = 0;
    for (let i = 0; i < 300; i += 1) {
      const route = graph.route(spot(), spot());
      if (route === null) continue;
      found += 1;
      assert.ok(route.arcs.every((arc) => graph.net.isOpen(arc)));
      assert.ok(route.arcs.every((arc, k) => k === 0 || graph.net.tailOf(arc) === graph.net.headOf(route.arcs[k - 1])));
    }
    assert.ok(found > 290, `${found} of 300 found`);
  });
}
