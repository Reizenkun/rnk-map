/**
 * The line of a route on the map. The road nodes of the game are a few metres to the left and to the right of the middle of
 * a lane, so the route itself makes waves on a straight street. The line runs through the mean of its surroundings, and then
 * keeps only the points that shape it.
 */
import type { RoadRoute } from './road-graph.ts';

/** The metres between two points of the calm line. */
const STEP_M = 5;
/** The mean over so many metres to each side takes out the hook of a lane that meets the other direction at a node. */
const HOOK_M = 25;
/** The mean over so many metres to each side then takes out the waves: they are 60 to 100 m long. */
const WAVE_M = 90;
/** Each mean moves the line by this much at most: a corner stays a corner. */
const MOST_OFF_M = 2.5;
/** The second one also keeps the line this far from the edge of the road: half of the width of the line on a near map. */
const ROOM_M = 3.2;
/** On a road that is too narrow for that, it moves the line by this much at most. */
const LEAST_OFF_M = 0.5;
/** Where the width changes, the limit changes over so many metres to each side: a step in it would be a step in the line. */
const LIMIT_M = 50;
/** A point goes when the line without it moves by less than this: under one pixel near the closest zoom. */
const THIN_M = 0.5;

/** A line in metres. `at` holds the metres of the road from the start of the route to each point. */
export interface Line {
  readonly x: readonly number[];
  readonly y: readonly number[];
  readonly at: readonly number[];
}

type Places = readonly [x: readonly number[], y: readonly number[]];

/** The values of a list at even steps along the route. */
function resample(values: readonly number[], at: readonly number[], steps: number): number[] {
  const step = at[at.length - 1] / steps;
  let i = 1;
  return Array.from({ length: steps + 1 }, (_, place) => {
    const metres = place * step;
    while (i < at.length - 1 && at[i] < metres) i += 1;
    const share = at[i] > at[i - 1] ? Math.min(1, (metres - at[i - 1]) / (at[i] - at[i - 1])) : 0;
    return values[i - 1] + (values[i] - values[i - 1]) * share;
  });
}

/** The mean around each value. A near value counts more. Towards both ends it reaches less far, so the ends stay in place. */
function average(values: readonly number[], over: number): number[] {
  return values.map((_, i) => {
    const reach = Math.min(Math.round(over / STEP_M), i, values.length - 1 - i);
    let sum = 0;
    let weights = 0;
    for (let step = -reach; step <= reach; step += 1) {
      const weight = reach + 1 - Math.abs(step);
      sum += values[i + step] * weight;
      weights += weight;
    }
    return sum / weights;
  });
}

/** The values without their waves. An average alone cuts each curve short; the average of what it lost puts it back. */
function calm(values: readonly number[], over: number): number[] {
  const once = average(values, over);
  const lost = average(
    values.map((value, i) => value - once[i]),
    over,
  );
  return once.map((value, i) => value + lost[i]);
}

/** The places without their waves, each one at most so many metres from where it was. */
function calmPlaces([x, y]: Places, over: number, most: readonly number[]): Places {
  const [toX, toY] = [calm(x, over), calm(y, over)];
  const shares = most.map((metres, i) =>
    Math.min(1, metres / Math.max(1e-9, Math.hypot(toX[i] - x[i], toY[i] - y[i]))),
  );
  return [
    x.map((value, i) => value + (toX[i] - value) * shares[i]),
    y.map((value, i) => value + (toY[i] - value) * shares[i]),
  ];
}

/** The places of the points that shape the line within `THIN_M`, both ends included (Douglas and Peucker). */
function shapingPlacesOf(x: readonly number[], y: readonly number[]): number[] {
  const last = x.length - 1;
  const kept = new Set([0, last]);
  const open: [start: number, end: number][] = [[0, last]];
  for (let part = open.pop(); part !== undefined; part = open.pop()) {
    const [start, end] = part;
    const [dx, dy] = [x[end] - x[start], y[end] - y[start]];
    const square = dx * dx + dy * dy;
    let farthest = start;
    let most = THIN_M;
    for (let i = start + 1; i < end; i += 1) {
      const [px, py] = [x[i] - x[start], y[i] - y[start]];
      const share = square > 0 ? Math.min(1, Math.max(0, (px * dx + py * dy) / square)) : 0;
      const off = Math.hypot(px - share * dx, py - share * dy);
      if (off > most) [farthest, most] = [i, off];
    }
    if (farthest === start) continue;
    kept.add(farthest);
    open.push([start, farthest], [farthest, end]);
  }
  return [...kept].sort((a, b) => a - b);
}

/** The metres that the line may leave each place by, so that it stays on its road. */
function limitsOf(
  route: Pick<RoadRoute, 'arcs' | 'arcAt' | 'length'>,
  widths: ArrayLike<number>,
  steps: number,
): number[] {
  let arc = 0;
  const limits = Array.from({ length: steps + 1 }, (_, place) => {
    while (route.arcAt[arc + 1] <= (route.length * place) / steps) arc += 1;
    const width = widths[route.arcs[arc] >> 1];
    // A road that the map does not draw has no edge to stay away from.
    return width === 0 ? MOST_OFF_M : Math.min(MOST_OFF_M, Math.max(LEAST_OFF_M, width / 2 - ROOM_M));
  });
  return average(limits, LIMIT_M);
}

/** `widths` are those of the edges in the road file. */
export function lineOf(route: Omit<RoadRoute, 'seconds'>, widths: ArrayLike<number>): Line {
  const steps = Math.max(1, Math.round(route.length / STEP_M));
  const even: Places = [resample(route.x, route.at, steps), resample(route.y, route.at, steps)];
  const withoutHooks = calmPlaces(even, HOOK_M, Array<number>(steps + 1).fill(MOST_OFF_M));
  const [x, y] = calmPlaces(withoutHooks, WAVE_M, limitsOf(route, widths, steps));
  const places = shapingPlacesOf(x, y);
  return {
    x: places.map((place) => x[place]),
    y: places.map((place) => y[place]),
    at: places.map((place) => (route.length * place) / steps),
  };
}
