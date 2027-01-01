/**
 * The line of a route on the map. The road nodes of the game are a few metres to the left and to the right of the middle of
 * a lane, so the route itself makes waves on a straight street. The line runs through the mean of its surroundings, and then
 * keeps only the points that shape it.
 */
import type { RoadRoute } from './road-graph.ts';

/** The metres between two points of the calm line. */
const STEP_M = 5;
/** The surroundings of a point reach this far on each side, in metres. The waves are 60 to 100 m long. */
const REACH_M = 90;
/** The line never leaves the route by more than this: a corner stays a corner. */
const MOST_OFF_M = 2.5;
/** The line keeps this far from the edge of the road: half of its own width on a near map. */
const ROOM_M = 3.2;
/** On a road that is too narrow for that, the line leaves the route by this much at most. */
const LEAST_OFF_M = 0.5;
/** A point goes when the line without it moves by less than this: under one pixel near the closest zoom. */
const THIN_M = 0.5;

/** A line in metres. `at` holds the metres of the road from the start of the route to each point. */
export interface Line {
  readonly x: readonly number[];
  readonly y: readonly number[];
  readonly at: readonly number[];
}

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

/** The mean around each value. A near value counts more. Towards both ends the reach shrinks, so the ends stay in place. */
function average(values: readonly number[]): number[] {
  return values.map((_, i) => {
    const reach = Math.min(Math.round(REACH_M / STEP_M), i, values.length - 1 - i);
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
function calm(values: readonly number[]): number[] {
  const once = average(values);
  const lost = average(values.map((value, i) => value - once[i]));
  return once.map((value, i) => value + lost[i]);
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

/** `widths` are those of the edges in the road file. */
export function lineOf(route: Omit<RoadRoute, 'seconds'>, widths: ArrayLike<number>): Line {
  const steps = Math.max(1, Math.round(route.length / STEP_M));
  const [evenX, evenY] = [resample(route.x, route.at, steps), resample(route.y, route.at, steps)];
  const [x, y] = [calm(evenX), calm(evenY)];
  let arc = 0;
  for (let i = 0; i <= steps; i += 1) {
    while (route.arcAt[arc + 1] <= (route.length * i) / steps) arc += 1;
    const room = widths[route.arcs[arc] >> 1] / 2 - ROOM_M;
    const most = Math.min(MOST_OFF_M, Math.max(LEAST_OFF_M, room));
    const [dx, dy] = [x[i] - evenX[i], y[i] - evenY[i]];
    const share = Math.min(1, most / Math.max(1e-9, Math.hypot(dx, dy)));
    x[i] = evenX[i] + dx * share;
    y[i] = evenY[i] + dy * share;
  }
  const places = shapingPlacesOf(x, y);
  return {
    x: places.map((place) => x[place]),
    y: places.map((place) => y[place]),
    at: places.map((place) => (route.length * place) / steps),
  };
}
