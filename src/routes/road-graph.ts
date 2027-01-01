/**
 * Finds the fastest way between two places on the roads. It keeps one-way directions.
 *
 * The search is A* over arcs, not over nodes. So it knows from where a crossing is entered, and a turn can cost time. The
 * rest of the way is estimated as a straight line at top speed, which is never too much.
 */
import type { Player, Point } from '../api.ts';
import { isOnCayoPerico, type PlaceTest } from '../data/cayo-perico.ts';
import type { NameText } from '../data/name-files.ts';
import { MinHeap } from './heap.ts';
import { RoadGrid, radiansOf, type RoadSpot } from './road-grid.ts';
import { RoadNet, TOP_SPEED } from './road-net.ts';

/** Two points of a route are at least this far apart, in metres. */
const LEAST_STEP_M = 0.05;
/** A start against the heading of the player costs this many seconds: they have to turn round. */
const START_BACK_S = 20;
const NO_ARC = -1;

export interface RoadRoute {
  /** The arcs in the order of the drive, and the metres from the start of the route to each of them. */
  readonly arcs: readonly number[];
  readonly arcAt: readonly number[];
  /** The points in metres, and the metres from the start to each of them. */
  readonly x: readonly number[];
  readonly y: readonly number[];
  readonly at: readonly number[];
  readonly length: number;
  readonly seconds: number;
}

/** The end of a route: its seconds, its last arc and the arc before it. */
interface RouteEnd {
  readonly seconds: number;
  readonly arc: number;
  readonly before: number;
}

/** A start or a target as the search sees it. One at a crossing is on every road there: then `node` is the crossing. */
interface RoutePlace extends RoadSpot {
  readonly node: number | null;
}

export class RoadGraph {
  readonly net: RoadNet;
  readonly #grid: RoadGrid;
  /** The memory of the search, by arc. A mark equal to `#run` belongs to this search, so nothing has to be cleared. */
  readonly #reached: Int32Array;
  readonly #closed: Int32Array;
  readonly #spent: Float64Array;
  readonly #before: Int32Array;
  #run = 0;
  #open = new MinHeap();

  /** The graph holds the roads that `isWanted`. */
  constructor(file: ArrayBuffer, isWanted?: PlaceTest) {
    this.net = new RoadNet(file, isWanted);
    this.#grid = new RoadGrid(this.net);
    this.#reached = new Int32Array(this.net.arcs);
    this.#closed = new Int32Array(this.net.arcs);
    this.#spent = new Float64Array(this.net.arcs);
    this.#before = new Int32Array(this.net.arcs);
  }

  /** The nearest place on a road, or `null` when none is within `reach` metres. The height and the heading help to choose. */
  nearest(place: Player, reach: number): RoadSpot | null {
    return this.#grid.nearest(place, reach, (edge) => this.net.isReached(edge));
  }

  /** The nearest street with a name, or `null` when none is within `reach` metres. */
  nearestStreet(place: Point, reach: number): NameText | null {
    const { names, street } = this.net.file;
    const spot = this.#grid.nearest(place, reach, (edge) => street[edge] !== 0);
    return spot === null ? null : names[street[spot.edge] - 1];
  }

  /** The fastest route, or `null` when no open way leads there. `heading` is that of a player who drives at the start. */
  route(from: RoadSpot, to: RoadSpot, heading?: number): RoadRoute | null {
    // No road crosses the sea. A search would drive on every road of one land before it knows that.
    if (isOnCayoPerico(from.x, from.y) !== isOnCayoPerico(to.x, to.y)) return null;
    this.#run += 1;
    this.#open = new MinHeap();
    const [start, target] = [this.#placeOf(from), this.#placeOf(to)];
    let end = this.#start(start, target, heading);
    // When no open way can be faster than the end already found, the search is over.
    while (this.#open.leastKey < end.seconds) {
      const arc = this.#open.pop()!;
      if (this.#closed[arc] !== this.#run) end = this.#leave(arc, target, end);
    }
    if (end.arc === NO_ARC) return null;
    const arcs = [end.arc];
    for (let arc = end.before; arc !== NO_ARC; arc = this.#before[arc]) arcs.push(arc);
    return this.#shapeOf(arcs.reverse(), start, target, end.seconds);
  }

  #placeOf(spot: RoadSpot): RoutePlace {
    const arc = [2 * spot.edge, 2 * spot.edge + 1].find((one) => this.#fromTail(one, spot) < LEAST_STEP_M);
    return { ...spot, node: arc === undefined ? null : this.net.tailOf(arc) };
  }

  /** Enters the open arcs that leave the start. Answers the end when the target is ahead on one of them. */
  #start(from: RoutePlace, to: RoutePlace, heading: number | undefined): RouteEnd {
    let end: RouteEnd = { seconds: Infinity, arc: NO_ARC, before: NO_ARC };
    const both = [2 * from.edge, 2 * from.edge + 1].filter((arc) => this.net.isOpen(arc));
    for (const arc of from.node === null ? both : this.net.exitsOf(from.node)) {
      const start = this.#metresTo(arc, from) ?? 0;
      const target = this.#metresTo(arc, to);
      const begin = heading !== undefined && this.#isBehind(arc, start, heading) ? START_BACK_S : 0;
      if (target === null || target < start) {
        const rest = this.net.lengthOf(arc >> 1) - start;
        this.#enter(arc, begin + this.#secondsOn(arc, rest), NO_ARC, to);
        continue;
      }
      const seconds = begin + this.#secondsOn(arc, target - start);
      if (seconds < end.seconds) end = { seconds, arc, before: NO_ARC };
    }
    return end;
  }

  /** Goes on from the end of an arc into every arc that leaves there. Answers the better one of `end` and an end found here. */
  #leave(arc: number, to: RoutePlace, end: RouteEnd): RouteEnd {
    this.#closed[arc] = this.#run;
    let best = end;
    for (const next of this.net.exitsOf(this.net.headOf(arc))) {
      const before = this.#spent[arc] + this.net.turnSecondsOf(arc, next);
      const target = this.#metresTo(next, to);
      if (target !== null) {
        const seconds = before + this.#secondsOn(next, target);
        if (seconds < best.seconds) best = { seconds, arc: next, before: arc };
      }
      if (this.#closed[next] === this.#run) continue;
      const seconds = before + this.net.secondsOf(next);
      if (this.#reached[next] !== this.#run || seconds < this.#spent[next]) this.#enter(next, seconds, arc, to);
    }
    return best;
  }

  /** Notes the seconds at the end of an arc, and opens it with the least that the rest of the way can take. */
  #enter(arc: number, seconds: number, before: number, to: RoadSpot): void {
    this.#reached[arc] = this.#run;
    this.#spent[arc] = seconds;
    this.#before[arc] = before;
    const node = this.net.headOf(arc);
    const rest = Math.hypot(this.net.file.nodeX[node] - to.x, this.net.file.nodeY[node] - to.y);
    this.#open.push(seconds + rest / TOP_SPEED, arc);
  }

  /** Whether the road, so many metres after the start of the arc, runs against the heading of the player. */
  #isBehind(arc: number, metres: number, heading: number): boolean {
    const length = this.net.lengthOf(arc >> 1);
    const along = arc % 2 === 0 ? metres : length - metres;
    const from = this.net.placeAt(arc >> 1, Math.max(0, along - 5));
    const to = this.net.placeAt(arc >> 1, Math.min(length, along + 5));
    const direction = Math.atan2(to.y - from.y, to.x - from.x) + (arc % 2 === 0 ? 0 : Math.PI);
    return Math.cos(direction - radiansOf(heading)) < -0.3;
  }

  #secondsOn(arc: number, metres: number): number {
    return (this.net.secondsOf(arc) * metres) / Math.max(0.01, this.net.lengthOf(arc >> 1));
  }

  /** The metres from the start of the arc to a place on its edge. */
  #fromTail(arc: number, { along }: RoadSpot): number {
    return arc % 2 === 0 ? along : this.net.lengthOf(arc >> 1) - along;
  }

  /** The metres from the start of the arc to a start or a target, or `null` when the arc does not touch it. */
  #metresTo(arc: number, place: RoutePlace): number | null {
    if (place.node === null) return arc >> 1 === place.edge ? this.#fromTail(arc, place) : null;
    if (this.net.tailOf(arc) === place.node) return 0;
    return this.net.headOf(arc) === place.node ? this.net.lengthOf(arc >> 1) : null;
  }

  /** The points of a chain of arcs, from `from` on the first one to `to` on the last one. */
  #shapeOf(arcs: readonly number[], from: RoutePlace, to: RoutePlace, seconds: number): RoadRoute {
    const { along, file } = this.net;
    const [x, y, at, arcAt]: number[][] = [[], [], [], []];
    let length = 0;
    const add = (place: { x: number; y: number }): void => {
      const last = x.length - 1;
      const step = last < 0 ? 0 : Math.hypot(place.x - x[last], place.y - y[last]);
      if (last >= 0 && step < LEAST_STEP_M) return;
      length += step;
      x.push(place.x);
      y.push(place.y);
      at.push(length);
    };
    arcs.forEach((arc, i) => {
      arcAt.push(length);
      const edge = arc >> 1;
      const isBack = arc % 2 === 1;
      const edgeLength = this.net.lengthOf(edge);
      // From metres along the arc to metres along the edge, and the other way.
      const turned = (metres: number): number => (isBack ? edgeLength - metres : metres);
      const start = i === 0 ? (this.#metresTo(arc, from) ?? 0) : 0;
      const end = i === arcs.length - 1 ? (this.#metresTo(arc, to) ?? edgeLength) : edgeLength;
      const [first, last] = [file.shape[edge], file.shape[edge + 1] - 1];
      add(this.net.placeAt(edge, turned(start)));
      for (let k = 1; k < last - first; k += 1) {
        const point = isBack ? last - k : first + k;
        const metres = turned(along[point]);
        if (metres > start && metres < end) add({ x: file.pointX[point], y: file.pointY[point] });
      }
      add(this.net.placeAt(edge, turned(end)));
    });
    // The start and the target are the same place: a line needs two points.
    if (x.length === 1) {
      x.push(x[0]);
      y.push(y[0]);
      at.push(length);
    }
    return { arcs, arcAt, x, y, at, length, seconds };
  }
}
