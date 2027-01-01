import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Guide, restOf } from '../src/routes/guide.ts';
import { RoadGraph } from '../src/routes/road-graph.ts';
import { lineOf } from '../src/routes/route-line.ts';
import { turnsOf } from '../src/routes/turns.ts';
import { Navigation } from '../src/view/navigation.ts';
import { MapFiles } from '../src/data/files.ts';
import { planRoute } from '../src/routes/planner.ts';
import { DEFAULT_LANGUAGE } from '../src/names/language.ts';
import { STREET, roadFile } from './support/stand-in.ts';

const LINE = { x: [0, 100, 100], y: [0, 0, 100], at: [0, 100, 200] };

test('the line loses the waves of the road nodes and keeps its ends and its corner', () => {
  // Waves of 2 m to both sides, then a corner to the north.
  const x = [...Array.from({ length: 41 }, (_, i) => i * 10), 400, 400];
  const y = [...Array.from({ length: 41 }, (_, i) => (i % 8 < 4 ? 2 : -2)), 200, 400];
  const at = x.map((_, i) => (i <= 40 ? i * 10 : 400 + y[i]));
  const line = lineOf({ arcs: [0], arcAt: [0], x, y, at, length: 800 }, [12]);

  assert.deepEqual([line.x[0], line.y[0], line.x.at(-1), line.y.at(-1), line.at.at(-1)], [0, 2, 400, 400, 800]);
  assert.ok(line.x.length < x.length / 2, `${line.x.length} points`);
  // In the middle of the street the line is calm.
  const middle = line.x
    .map((value, i) => ({ x: value, y: line.y[i] }))
    .filter((point) => point.x > 100 && point.x < 300);
  assert.ok(middle.every((point) => Math.abs(point.y) < 1));
  // No point is far from the corner's two streets.
  assert.ok(line.x.every((value, i) => Math.abs(line.y[i]) < 5 || Math.abs(value - 400) < 5));
});

/** Waves of 4 m to both sides, 160 m long. */
const waveAt = (metres: number): number => 4 * Math.sin((metres * Math.PI) / 80);
const WAVES = Array.from({ length: 81 }, (_, i) => i * 10);
const WAVY = { x: WAVES, y: WAVES.map(waveAt), at: WAVES, length: 800 };

test('the line leaves the route only as far as its road has room', () => {
  // The first half of the road is 8 m wide, the second one 20 m.
  const line = lineOf({ ...WAVY, arcs: [0, 3], arcAt: [0, 400] }, [8, 20]);

  const mostOff = (from: number, to: number): number =>
    Math.max(...line.x.map((x, i) => (x > from && x < to ? Math.abs(line.y[i] - waveAt(x)) : 0)));
  assert.ok(mostOff(0, 350) < 1, `${mostOff(0, 350)} m on the narrow road`);
  assert.ok(mostOff(450, 800) > 2, `${mostOff(450, 800)} m on the wide road`);
});

test('a short narrow piece of a wide road makes no step in the line', () => {
  const line = lineOf({ ...WAVY, arcs: [0, 2, 4], arcAt: [0, 200, 210] }, [20, 8, 20]);

  const directions = line.x.slice(1).map((x, i) => Math.atan2(line.y[i + 1] - line.y[i], x - line.x[i]));
  const most = Math.max(...directions.slice(1).map((direction, i) => Math.abs(direction - directions[i])));
  assert.ok(most < 0.15, `a bend of ${most}`);
});

test('the line loses the hook of a lane that meets the other direction at a node', () => {
  // The node is in the middle of the road, 4 m beside the lane.
  const x = Array.from({ length: 41 }, (_, i) => i * 20);
  const y = x.map((value) => (value === 400 ? 4 : 0));
  const line = lineOf({ arcs: [0], arcAt: [0], x, y, at: x, length: 800 }, [5]);

  assert.ok(Math.max(...line.y) < 2.2, `${Math.max(...line.y)} m`);
});

test('the guide knows the metres driven, also where a route passes one place twice', () => {
  const guide = new Guide({ x: [0, 300, 300, 0], y: [0, 0, 6, 6], at: [0, 300, 306, 606] });

  guide.move(50, 2, 0);
  assert.equal(guide.at, 50);
  // From here the second street of the route is nearer, but it is far ahead.
  guide.move(60, 5, 100);
  assert.equal(guide.at, 60);
  guide.move(290, 0, 200);
  guide.move(250, 6, 300);
  assert.equal(guide.at, 356);
});

test('one bad position is no reason for a new route, but some in a row are', () => {
  const guide = new Guide(LINE);

  assert.equal(guide.move(50, 0, 0), false);
  assert.equal(guide.move(50, 60, 100), false);
  assert.equal(guide.move(60, 0, 200), false);
  assert.equal(guide.move(60, 60, 5000), false);
  assert.equal(guide.move(60, 70, 5300), false);
  assert.equal(guide.move(60, 80, 5600), true);
});

test('a player who starts far from the road and comes nearer has not left the route', () => {
  const guide = new Guide(LINE);

  assert.ok([300, 250, 200, 100, 20].every((y, i) => !guide.move(50, -y, i * 1000)));
  // Now they were near: 60 m away is away.
  guide.move(50, -60, 10_000);
  assert.equal(guide.move(50, -60, 11_000), true);
});

test('the rest of a line starts at the place of the player', () => {
  assert.deepEqual(restOf(LINE, 150), { x: [100, 100], y: [50, 100], at: [150, 200] });
  assert.deepEqual(restOf(LINE, 50), { x: [50, 100, 100], y: [0, 0, 100], at: [50, 100, 200] });
  assert.deepEqual(restOf(LINE, 500), { x: [100, 100], y: [100, 100], at: [200, 200] });
});

/** A crossing in the middle, 200 m to each side; the west road is street 1, the others are streets 2 (north), 3 (east), 4 (south). */
const CROSSING = roadFile(
  [
    [0, 0, 0],
    [-200, 0, 0],
    [0, 200, 0],
    [200, 0, 0],
    [0, -200, 0],
  ],
  [
    { from: 0, to: 1, lanes: [1, 1], street: 1 },
    { from: 0, to: 2, lanes: [1, 1], street: 2 },
    { from: 0, to: 3, lanes: [1, 1], street: 3 },
    { from: 0, to: 4, lanes: [1, 1], street: 4 },
  ],
);

test('the turns have a side, a street and a place, and a way straight on is no turn', () => {
  const graph = new RoadGraph(CROSSING);
  const turnsTo = (x: number, y: number) => {
    const [from, to] = [graph.nearest({ x: -100, y: 0 }, 50)!, graph.nearest({ x, y }, 50)!];
    return turnsOf(graph.net, graph.route(from, to)!);
  };

  assert.deepEqual(turnsTo(0, 100), [
    { at: 100, kind: 'left', street: 2 },
    { at: 200, kind: 'arrive', street: 0 },
  ]);
  assert.deepEqual(turnsTo(0, -100)[0], { at: 100, kind: 'right', street: 4 });
  assert.deepEqual(turnsTo(100, 0), [{ at: 200, kind: 'arrive', street: 0 }]);
});

test('a street that bends is no turn, and a turn that stays on the street does not name it', () => {
  // Street 1 comes from the west and turns to the north. The side street leads to the south, or straight on to the east.
  const turnsWith = (sideX: number, sideY: number) => {
    const graph = new RoadGraph(
      roadFile(
        [
          [0, 0, 0],
          [-200, 0, 0],
          [0, 200, 0],
          [sideX, sideY, 0],
        ],
        [
          { from: 0, to: 1, lanes: [1, 1], street: 1 },
          { from: 0, to: 2, lanes: [1, 1], street: 1 },
          { from: 0, to: 3, lanes: [1, 1], street: 2 },
        ],
      ),
    );
    const [from, to] = [graph.nearest({ x: -100, y: 0 }, 5)!, graph.nearest({ x: 0, y: 100 }, 5)!];
    return turnsOf(graph.net, graph.route(from, to)!);
  };
  const arrive = { at: 200, kind: 'arrive', street: 0 };

  assert.deepEqual(turnsWith(-120, -160), [arrive]);
  assert.deepEqual(turnsWith(200, 0), [{ at: 100, kind: 'left', street: 0 }, arrive]);
});

test('a street that goes straight on over a crossing is no turn, also when the node stands beside the lane', () => {
  // The node of the crossing is 8 m to the north, so the route goes 58 degrees to the left before it and 116 to the right in it.
  const graph = new RoadGraph(
    roadFile(
      [
        [0, 8, 0],
        [-200, 0, 0],
        [200, 0, 0],
        [0, 200, 0],
      ],
      [
        { from: 0, to: 1, lanes: [1, 1], street: 1, through: [[-5, 0]] },
        { from: 0, to: 2, lanes: [1, 1], street: 1, through: [[5, 0]] },
        { from: 0, to: 3, lanes: [1, 1], street: 2 },
      ],
    ),
  );
  const [from, to] = [graph.nearest({ x: -100, y: 0 }, 5)!, graph.nearest({ x: 100, y: 0 }, 5)!];

  assert.deepEqual(
    turnsOf(graph.net, graph.route(from, to)!).map(({ kind }) => kind),
    ['arrive'],
  );
});

test('a driver hears of the exit of a motorway and of the turn behind it', () => {
  const [motorway, ramp] = [0, 1];
  const graph = new RoadGraph(
    roadFile(
      [
        [0, 0, 0],
        [500, 0, 0],
        [1000, 0, 0],
        [700, -60, 0],
        [900, -300, 0],
        [600, -320, 0],
        [1200, -320, 0],
      ],
      [
        { from: 0, to: 1, lanes: [2, 0], flags: motorway },
        { from: 1, to: 2, lanes: [2, 0], flags: motorway },
        { from: 1, to: 3, lanes: [1, 0], flags: ramp },
        { from: 3, to: 4, lanes: [1, 0], flags: ramp },
        { from: 4, to: 5, lanes: [1, 1], flags: STREET },
        { from: 4, to: 6, lanes: [1, 1], flags: STREET },
      ],
    ),
  );
  const [from, to] = [graph.nearest({ x: 100, y: 0 }, 50)!, graph.nearest({ x: 650, y: -320 }, 50)!];
  const kinds = turnsOf(graph.net, graph.route(from, to)!).map(({ kind }) => kind);

  assert.deepEqual(kinds, ['exit', 'right', 'arrive']);
});

test('two turns that follow at once are one: a way back over a road with two carriageways', () => {
  const oneWay = { lanes: [1, 0] as const, flags: STREET };
  const graph = new RoadGraph(
    roadFile(
      [
        [0, -200, 0],
        [0, 0, 0],
        [0, 200, 0],
        [-20, 200, 0],
        [-20, 0, 0],
        [-20, -200, 0],
        [-200, 0, 0],
      ],
      [
        { from: 0, to: 1, ...oneWay },
        { from: 1, to: 2, ...oneWay },
        { from: 1, to: 4, lanes: [1, 1], flags: STREET },
        { from: 3, to: 4, ...oneWay },
        { from: 4, to: 5, ...oneWay },
        { from: 4, to: 6, lanes: [1, 1], flags: STREET },
      ],
    ),
  );
  const [from, to] = [graph.nearest({ x: 0, y: -100 }, 5)!, graph.nearest({ x: -20, y: -100 }, 5)!];

  assert.deepEqual(turnsOf(graph.net, graph.route(from, to)!), [
    { at: 100, kind: 'back', street: 0 },
    { at: 220, kind: 'arrive', street: 0 },
  ]);
});

test('two turns at two crossings stay two, also when they follow at once', () => {
  // North on street 1, 20 m to the west on a piece of road, then north again on street 2. Each corner has another way out.
  const roads = (street: number) => [
    { from: 0, to: 1, lanes: [1, 1] as const, street: 1 },
    { from: 1, to: 2, lanes: [1, 1] as const, street },
    { from: 1, to: 3, lanes: [1, 1] as const, street },
    { from: 2, to: 4, lanes: [1, 1] as const, street: 2 },
    { from: 2, to: 5, lanes: [1, 1] as const, street },
  ];
  for (const street of [0, 3]) {
    const graph = new RoadGraph(
      roadFile(
        [
          [0, -200, 0],
          [0, 0, 0],
          [-20, 0, 0],
          [200, 0, 0],
          [-20, 200, 0],
          [-200, 0, 0],
        ],
        roads(street),
      ),
    );
    const [from, to] = [graph.nearest({ x: 0, y: -100 }, 5)!, graph.nearest({ x: -20, y: 100 }, 5)!];

    assert.deepEqual(
      turnsOf(graph.net, graph.route(from, to)!).map(({ kind, at }) => [kind, at]),
      [
        ['left', 100],
        ['right', 120],
        ['arrive', 220],
      ],
    );
  }
});

test('a lane that the drawing holds beside its road is a turn by the direction of the real lane', () => {
  // On the map the lane to the south runs beside the road for its first 25 m. The real one leaves with 30 degrees.
  const roadsWith = (directions: readonly (readonly [number, number, number])[]): ArrayBuffer =>
    roadFile(
      [
        [0, 0, 0],
        [200, 0, 0],
        [400, 0, 0],
        [260, -100, 0],
      ],
      [
        { from: 0, to: 1, lanes: [1, 1] },
        { from: 1, to: 2, lanes: [1, 1] },
        {
          from: 1,
          to: 3,
          lanes: [1, 0],
          through: [
            [225, -3],
            [240, -20],
          ],
        },
      ],
      [],
      directions,
    );
  const kindsWith = (file: ArrayBuffer): string[] => {
    const graph = new RoadGraph(file);
    const route = graph.route(graph.nearest({ x: 0, y: 0 }, 10)!, graph.nearest({ x: 260, y: -100 }, 10)!)!;
    return turnsOf(graph.net, route).map((turn) => turn.kind);
  };

  assert.deepEqual(kindsWith(roadsWith([])), ['arrive']);
  assert.deepEqual(kindsWith(roadsWith([[2, 330, 284]])), ['slight-right', 'arrive']);
});

test('a turn names the street behind the crossing, not a short piece in it and not a street behind the next turn', () => {
  // Street 1 comes from the south. To the east lie a piece of road and then street 2, which goes on or turns to the north.
  const turnsWith = (street: number, metres: number, end: readonly [x: number, y: number]) => {
    const graph = new RoadGraph(
      roadFile(
        [
          [0, 0, 0],
          [0, -200, 0],
          [-200, 0, 0],
          [metres, 0, 0],
          [...end, 0],
          [metres, -200, 0],
        ],
        [
          { from: 0, to: 1, lanes: [1, 1], street: 1 },
          { from: 0, to: 2, lanes: [1, 1], street: 2 },
          { from: 0, to: 3, lanes: [1, 1], street },
          { from: 3, to: 4, lanes: [1, 1], street: 2 },
          { from: 3, to: 5, lanes: [1, 1], street: 3 },
        ],
      ),
    );
    const [from, to] = [graph.nearest({ x: 0, y: -100 }, 5)!, graph.nearest({ x: end[0], y: end[1] }, 5)!];
    const turns = turnsOf(graph.net, graph.route(from, to)!);
    return turns.map((turn) => [turn.kind, turn.street]);
  };

  for (const piece of [0, 1, 3]) {
    assert.deepEqual(turnsWith(piece, 18, [300, 0]), [
      ['right', 2],
      ['arrive', 0],
    ]);
  }
  // A piece that is longer than a crossing is a street.
  assert.deepEqual(turnsWith(3, 40, [300, 0])[0], ['right', 3]);
  assert.deepEqual(turnsWith(0, 40, [40, 200]), [
    ['right', 0],
    ['left', 2],
    ['arrive', 0],
  ]);
});

test('a street that goes on over the lanes of a divided road is no turn', () => {
  // Street 1 comes from the south, runs 20 m to the west inside the crossing and goes on to the north.
  const graph = new RoadGraph(
    roadFile(
      [
        [0, -200, 0],
        [0, 0, 0],
        [-20, 0, 0],
        [200, 0, 0],
        [-20, 200, 0],
        [-200, 0, 0],
      ],
      [
        { from: 0, to: 1, lanes: [1, 1], street: 1 },
        { from: 1, to: 2, lanes: [1, 0], street: 2 },
        { from: 1, to: 3, lanes: [1, 1], street: 2 },
        { from: 2, to: 4, lanes: [1, 1], street: 1 },
        { from: 2, to: 5, lanes: [1, 1], street: 2 },
      ],
    ),
  );
  const [from, to] = [graph.nearest({ x: 0, y: -100 }, 5)!, graph.nearest({ x: -20, y: 100 }, 5)!];

  assert.deepEqual(
    turnsOf(graph.net, graph.route(from, to)!).map(({ kind }) => kind),
    ['arrive'],
  );
});

/** A street of 1000 m to the east, and a navigation along it to a target. */
async function driveTo(target: { x: number; y: number }) {
  const street = roadFile(
    [
      [0, 0, 0],
      [1000, 0, 0],
    ],
    [{ from: 0, to: 1, lanes: [1, 1] }],
  );
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(street)) as typeof fetch;
  const files = new MapFiles('https://map/data/');
  const plan = await planRoute(files, { x: 100, y: 0 }, target);
  globalThis.fetch = realFetch;
  const navigation = new Navigation(files, target, plan!);
  const move = (x: number, y: number, ms: number) => navigation.move({ x, y }, ms, DEFAULT_LANGUAGE);
  return move;
}

test('a player far beside the end of the route has not arrived', async () => {
  const move = await driveTo({ x: 800, y: 0 });
  move(100, 0, 0);
  move(700, 0, 1000);

  assert.equal(move(800, 500, 1100).arrived, false);
  assert.equal(move(795, 8, 1200).arrived, true);
});

test('a place off the road is reached at the end of the route or at the place itself', async () => {
  const target = { x: 800, y: 200 };
  const move = await driveTo(target);

  assert.equal(move(700, 100, 0).arrived, false);
  assert.equal(move(800, 100, 100).arrived, false);
  assert.equal(move(800, 195, 200).arrived, true);
  assert.equal((await driveTo(target))(799, 0, 0).arrived, true);
});
