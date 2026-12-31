import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Guide, restOf } from '../src/routes/guide.ts';
import { RoadGraph } from '../src/routes/road-graph.ts';
import { lineOf } from '../src/routes/route-line.ts';
import { turnsOf } from '../src/routes/turns.ts';
import { STREET, roadFile } from './support/stand-in.ts';

const LINE = { x: [0, 100, 100], y: [0, 0, 100], at: [0, 100, 200] };

test('the line loses the waves of the road nodes and keeps its ends and its corner', () => {
  // Waves of 2 m to both sides, then a corner to the north.
  const x = [...Array.from({ length: 41 }, (_, i) => i * 10), 400, 400];
  const y = [...Array.from({ length: 41 }, (_, i) => (i % 8 < 4 ? 2 : -2)), 200, 400];
  const at = x.map((_, i) => (i <= 40 ? i * 10 : 400 + y[i]));
  const line = lineOf({ x, y, at, length: 800 });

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
