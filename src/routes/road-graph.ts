/**
 * Finds the fastest way between two places on the roads. It keeps one-way directions.
 *
 * The search is A* over arcs, not over nodes. So it knows from where a crossing is entered, and a turn can cost time. The
 * rest of the way is estimated as a straight line at top speed, which is never too much.
 */
import type { Player } from '../api.ts';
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

  constructor(file: ArrayBuffer) {
    this.net = new RoadNet(file);
    this.#grid = new RoadGrid(this.net);
    this.#reached = new Int32Array(this.net.arcs);
    this.#closed = new Int32Array(this.net.arcs);
    this.#spent = new Float64Array(this.net.arcs);
    this.#before = new Int32Array(this.net.arcs);
  }

  /** The nearest place on a road, or `null` when none is within `reach` metres. The height and the heading help to choose. */
  nearest(place: Player, reach: number): RoadSpot | null {
    return this.#grid.nearest(place, reach);
  }

  /** The fastest route, or `null` when no open way leads there. `heading` is that of a player who drives at the start. */
  route(from: RoadSpot, to: RoadSpot, heading?: number): RoadRoute | null {
    this.#run += 1;
    this.#open = new MinHeap();
    let end = this.#start(from, to, heading);
    // When no open way can be faster than the end already found, the search is over.
    while (this.#open.leastKey < end.seconds) {
      const arc = this.#open.pop()!;
      if (this.#closed[arc] !== this.#run) end = this.#leave(arc, to, end);
    }
    if (end.arc === NO_ARC) return null;
    const arcs = [end.arc];
    for (let arc = end.before; arc !== NO_ARC; arc = this.#before[arc]) arcs.push(arc);
    return this.#shapeOf(arcs.reverse(), from, to, end.seconds);
  }

  /** Enters the open arcs of the first edge. Answers the end when the target is ahead on that edge. */
  #start(from: RoadSpot, to: RoadSpot, heading: number | undefined): RouteEnd {
    let end: RouteEnd = { seconds: Infinity, arc: NO_ARC, before: NO_ARC };
    for (const arc of [2 * from.edge, 2 * from.edge + 1]) {
      if (!this.net.isOpen(arc)) continue;
      const begin = heading !== undefined && this.#isBehind(arc, from, heading) ? START_BACK_S : 0;
      const ahead = this.#fromTail(arc, to) - this.#fromTail(arc, from);
      if (from.edge !== to.edge || ahead < 0) {
        const rest = this.net.lengthOf(from.edge) - this.#fromTail(arc, from);
        this.#enter(arc, begin + this.#secondsOn(arc, rest), NO_ARC, to);
        continue;
      }
      const seconds = begin + this.#secondsOn(arc, ahead);
      if (seconds < end.seconds) end = { seconds, arc, before: NO_ARC };
    }
    return end;
  }

  /** Goes on from the end of an arc into every arc that leaves there. Answers the better one of `end` and an end found here. */
  #leave(arc: number, to: RoadSpot, end: RouteEnd): RouteEnd {
    this.#closed[arc] = this.#run;
    let best = end;
    for (const next of this.net.exitsOf(this.net.headOf(arc))) {
      const before = this.#spent[arc] + this.net.turnSecondsOf(arc, next);
      if (next >> 1 === to.edge) {
        const seconds = before + this.#secondsOn(next, this.#fromTail(next, to));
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

  #isBehind(arc: number, { edge, along }: RoadSpot, heading: number): boolean {
    const from = this.net.placeAt(edge, Math.max(0, along - 5));
    const to = this.net.placeAt(edge, Math.min(this.net.lengthOf(edge), along + 5));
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

  /** The points of a chain of arcs, from `from` on the first one to `to` on the last one. */
  #shapeOf(arcs: readonly number[], from: RoadSpot, to: RoadSpot, seconds: number): RoadRoute {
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
      const start = i === 0 ? this.#fromTail(arc, from) : 0;
      const end = i === arcs.length - 1 ? this.#fromTail(arc, to) : edgeLength;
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
