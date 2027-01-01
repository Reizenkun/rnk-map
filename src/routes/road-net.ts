/**
 * The roads as the route finder drives them: the length of each edge, the ways out of each node, and the seconds that a
 * road and a turn cost.
 *
 * An ARC is an edge with a direction. Arc `2e` runs from the first node of edge `e` to the second, arc `2e + 1` runs back.
 * So `arc >> 1` is the edge, and `arc ^ 1` is the same road the other way.
 */
import type { PlaceTest } from '../data/cayo-perico.ts';
import { AVOIDED, CLASS_BITS, OUTSIDE, readRoads, type RoadFile } from './roads-file.ts';

/** The usual speed on each class of road in km/h: motorway, ramp, main road, street, minor road, track. */
const SPEEDS_KMH = [110, 60, 68, 50, 24, 30];
const KMH_PER_MPS = 3.6;
/** Metres per second on the fastest road. */
export const TOP_SPEED = SPEEDS_KMH[0] / KMH_PER_MPS;
/** An avoided road costs this many times its seconds. */
const AVOIDED_FACTOR = 3;

/** The seconds that a turn costs, by its angle in radians. */
const TURN_BACK_S = 25;
const TURN_SHARP_S = 20;
const TURN_LEFT_S = 5;
const TURN_RIGHT_S = 2.5;
const TURN_SLIGHT_S = 0.7;
const SHARP = 2.6;
const FULL = 0.7;
const SLIGHT = 0.35;
/** The direction of a road at its end is taken over this many metres. */
const DIRECTION_OVER_M = 14;

export interface RoadPlace {
  readonly x: number;
  readonly y: number;
}

function directionOf(from: RoadPlace, to: RoadPlace): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

export class RoadNet {
  readonly file: RoadFile;
  /** Metres from the first node of its edge to each point. */
  readonly along: Float32Array;
  readonly #lengths: Float32Array;
  /** The open arcs by the node they leave: those of node `n` are `#exits[#exitsFrom[n]]` to `#exits[#exitsFrom[n + 1] - 1]`. */
  readonly #exitsFrom: Int32Array;
  readonly #exits: Int32Array;
  /** The direction of each arc where it starts and where it ends, in radians from east. */
  readonly #startDirections: Float32Array;
  readonly #endDirections: Float32Array;
  readonly #seconds: Float32Array;

  constructor(bytes: ArrayBuffer, isWanted?: PlaceTest) {
    this.file = readRoads(bytes, isWanted);
    const { nodes, edges, pointX } = this.file;
    this.along = new Float32Array(pointX.length);
    this.#lengths = new Float32Array(edges);
    this.#startDirections = new Float32Array(this.arcs);
    this.#endDirections = new Float32Array(this.arcs);
    this.#seconds = new Float32Array(this.arcs);
    for (let edge = 0; edge < edges; edge += 1) this.#measure(edge);
    this.#exitsFrom = new Int32Array(nodes + 1);
    this.#exits = this.#sortExits();
  }

  get arcs(): number {
    return 2 * this.file.edges;
  }

  lengthOf(edge: number): number {
    return this.#lengths[edge];
  }

  tailOf(arc: number): number {
    return (arc % 2 === 0 ? this.file.first : this.file.second)[arc >> 1];
  }

  headOf(arc: number): number {
    return this.tailOf(arc ^ 1);
  }

  classOf(arc: number): number {
    return this.file.flags[arc >> 1] & CLASS_BITS;
  }

  /** The street of an arc: 0 or its place in `file.names` plus 1. */
  streetOf(arc: number): number {
    return this.file.street[arc >> 1];
  }

  /** Whether the arc has a lane. Nobody may drive a closed direction. */
  isOpen(arc: number): boolean {
    const lanes = this.file.lanes[arc >> 1];
    return (arc % 2 === 0 ? lanes >> 4 : lanes & 15) > 0;
  }

  /** Whether a route reaches the edge. */
  isReached(edge: number): boolean {
    return (this.file.flags[edge] & OUTSIDE) === 0;
  }

  /** The open arcs that leave a node. */
  exitsOf(node: number): Int32Array {
    return this.#exits.subarray(this.#exitsFrom[node], this.#exitsFrom[node + 1]);
  }

  secondsOf(arc: number): number {
    return this.#seconds[arc];
  }

  /** The change of direction from one arc to the next in radians. Left is positive. */
  angleOf(arc: number, next: number): number {
    let angle = this.#startDirections[next] - this.#endDirections[arc];
    while (angle > Math.PI) angle -= 2 * Math.PI;
    while (angle < -Math.PI) angle += 2 * Math.PI;
    return angle;
  }

  turnSecondsOf(arc: number, next: number): number {
    if (next === (arc ^ 1)) return TURN_BACK_S;
    const angle = this.angleOf(arc, next);
    const size = Math.abs(angle);
    if (size > SHARP) return TURN_SHARP_S;
    if (size > FULL) return angle > 0 ? TURN_LEFT_S : TURN_RIGHT_S;
    return size > SLIGHT ? TURN_SLIGHT_S : 0;
  }

  /** The place at `metres` from the first node of an edge. */
  placeAt(edge: number, metres: number): RoadPlace {
    const { pointX, pointY, shape } = this.file;
    const last = shape[edge + 1] - 1;
    let end = shape[edge] + 1;
    while (end < last && this.along[end] < metres) end += 1;
    const start = this.along[end - 1];
    const step = this.along[end] - start;
    const share = step > 0 ? Math.min(1, Math.max(0, (metres - start) / step)) : 0;
    const [x, y] = [pointX[end - 1], pointY[end - 1]];
    return { x: x + (pointX[end] - x) * share, y: y + (pointY[end] - y) * share };
  }

  /** The length of an edge, then the directions and the seconds of its two arcs. */
  #measure(edge: number): void {
    const { pointX, pointY, shape, flags, directions } = this.file;
    let length = 0;
    for (let i = shape[edge] + 1; i < shape[edge + 1]; i += 1) {
      length += Math.hypot(pointX[i] - pointX[i - 1], pointY[i] - pointY[i - 1]);
      this.along[i] = length;
    }
    this.#lengths[edge] = length;

    length = this.#lengths[edge];
    const over = Math.min(DIRECTION_OVER_M, length);
    const [atFirst, atSecond] = directions.get(edge) ?? [
      directionOf(this.placeAt(edge, 0), this.placeAt(edge, over)),
      directionOf(this.placeAt(edge, length - over), this.placeAt(edge, length)),
    ];
    const [forth, back] = [2 * edge, 2 * edge + 1];
    this.#startDirections[forth] = atFirst;
    this.#endDirections[forth] = atSecond;
    this.#startDirections[back] = atSecond + Math.PI;
    this.#endDirections[back] = atFirst + Math.PI;

    const seconds = length / ((SPEEDS_KMH[flags[edge] & CLASS_BITS] ?? SPEEDS_KMH[3]) / KMH_PER_MPS);
    this.#seconds.fill(seconds * (flags[edge] & AVOIDED ? AVOIDED_FACTOR : 1), forth, back + 1);
  }

  /** Counts the arcs that a route can take from each node into `#exitsFrom`, then answers the arcs in that order. */
  #sortExits(): Int32Array {
    const open: number[] = [];
    for (let arc = 0; arc < this.arcs; arc += 1) {
      if (this.isOpen(arc) && !(this.file.flags[arc >> 1] & OUTSIDE)) open.push(arc);
    }
    const from = this.#exitsFrom;
    for (const arc of open) from[this.tailOf(arc) + 1] += 1;
    for (let node = 0; node < this.file.nodes; node += 1) from[node + 1] += from[node];
    const exits = new Int32Array(open.length);
    const free = from.slice();
    for (const arc of open) exits[free[this.tailOf(arc)]++] = arc;
    return exits;
  }
}
