/**
 * Finds the nearest road to a point. A grid over the world holds the straight parts of the roads in each of its cells, so a
 * search reads only the cells around the point.
 */
import type { Player } from '../api.ts';
import type { RoadNet } from './road-net.ts';

/** The side of a cell in metres. */
const CELL_M = 100;
/** A road at another height than the point counts as farther away: 3 m for each metre after the first 3, at most 30 m. */
const FREE_HEIGHT_M = 3;
const HEIGHT_FACTOR = 3;
const MOST_HEIGHT_M = 30;
/** A road against the heading of the player counts as 12 m farther away, one across it as 6 m. */
const ACROSS_M = 6;

/** A place on a road. */
export interface RoadSpot {
  readonly edge: number;
  /** Metres from the first node of the edge. */
  readonly along: number;
  readonly x: number;
  readonly y: number;
  /** Metres from the point that was asked for. */
  readonly distance: number;
}

function cellOf(metres: number, edge: number): number {
  return Math.floor((metres - edge) / CELL_M);
}

export class RoadGrid {
  readonly #net: RoadNet;
  readonly #west: number;
  readonly #south: number;
  readonly #columns: number;
  readonly #rows: number;
  /** The parts of cell `c` are the entries `#from[c]` to `#from[c + 1] - 1`: the first point of the part and its edge. */
  readonly #from: Int32Array;
  readonly #points: Int32Array;
  readonly #edges: Int32Array;

  constructor(net: RoadNet) {
    this.#net = net;
    const { pointX, pointY } = net.file;
    this.#west = pointX.reduce((least, x) => Math.min(least, x), Infinity);
    this.#south = pointY.reduce((least, y) => Math.min(least, y), Infinity);
    this.#columns =
      cellOf(
        pointX.reduce((most, x) => Math.max(most, x), -Infinity),
        this.#west,
      ) + 1;
    this.#rows =
      cellOf(
        pointY.reduce((most, y) => Math.max(most, y), -Infinity),
        this.#south,
      ) + 1;

    // The first pass counts the parts of each cell, the second one writes them.
    const cells = this.#columns * this.#rows;
    const from = new Int32Array(cells + 1);
    this.#eachPart((cell) => (from[cell + 1] += 1));
    for (let cell = 0; cell < cells; cell += 1) from[cell + 1] += from[cell];
    this.#from = from;
    this.#points = new Int32Array(from[cells]);
    this.#edges = new Int32Array(from[cells]);
    const free = from.slice();
    this.#eachPart((cell, point, edge) => {
      this.#points[free[cell]] = point;
      this.#edges[free[cell]++] = edge;
    });
  }

  /** The nearest place on a road that `isWanted`, or `null` when none is within `reach` metres. */
  nearest(asked: Player, reach: number, isWanted: (edge: number) => boolean): RoadSpot | null {
    const mostExtra = (asked.z === undefined ? 0 : MOST_HEIGHT_M) + (asked.heading === undefined ? 0 : 2 * ACROSS_M);
    const [column, row] = [cellOf(asked.x, this.#west), cellOf(asked.y, this.#south)];
    let best: RoadSpot | null = null;
    let bestScore = Infinity;
    for (let ring = 0; (ring - 1) * CELL_M <= reach; ring += 1) {
      // No farther ring can hold a better road.
      if ((ring - 1) * CELL_M > bestScore) break;
      this.#eachRingCell(column, row, ring, (cell) => {
        for (let i = this.#from[cell]; i < this.#from[cell + 1]; i += 1) {
          const edge = this.#edges[i];
          if (!isWanted(edge)) continue;
          const spot = this.#spotOn(edge, this.#points[i], asked);
          if (spot.distance > reach || spot.distance > bestScore) continue;
          const score = mostExtra === 0 ? spot.distance : spot.distance + this.#misfitOf(spot, this.#points[i], asked);
          if (score >= bestScore) continue;
          best = spot;
          bestScore = score;
        }
      });
    }
    return best;
  }

  /** Every straight part of a road, once for each cell of its box. */
  #eachPart(visit: (cell: number, point: number, edge: number) => void): void {
    const { shape, edges, pointX, pointY } = this.#net.file;
    for (let edge = 0; edge < edges; edge += 1) {
      for (let point = shape[edge]; point < shape[edge + 1] - 1; point += 1) {
        const [x0, x1] = [cellOf(pointX[point], this.#west), cellOf(pointX[point + 1], this.#west)];
        const [y0, y1] = [cellOf(pointY[point], this.#south), cellOf(pointY[point + 1], this.#south)];
        for (let row = Math.min(y0, y1); row <= Math.max(y0, y1); row += 1) {
          for (let column = Math.min(x0, x1); column <= Math.max(x0, x1); column += 1) {
            visit(row * this.#columns + column, point, edge);
          }
        }
      }
    }
  }

  /** The cells of the square ring around a cell, inside the grid. */
  #eachRingCell(column: number, row: number, ring: number, visit: (cell: number) => void): void {
    for (let j = Math.max(0, row - ring); j <= Math.min(this.#rows - 1, row + ring); j += 1) {
      // Between the first and the last row of the ring only its two outer cells are new.
      const step = j === row - ring || j === row + ring ? 1 : 2 * ring;
      for (let i = column - ring; i <= column + ring; i += step) {
        if (i >= 0 && i < this.#columns) visit(j * this.#columns + i);
      }
    }
  }

  /** The place nearest the asked point on the straight part from `point` to the next one. */
  #spotOn(edge: number, point: number, asked: Player): RoadSpot {
    const { pointX, pointY } = this.#net.file;
    const [startX, startY] = [pointX[point], pointY[point]];
    const [dx, dy] = [pointX[point + 1] - startX, pointY[point + 1] - startY];
    const square = dx * dx + dy * dy;
    const share =
      square > 0 ? Math.min(1, Math.max(0, ((asked.x - startX) * dx + (asked.y - startY) * dy) / square)) : 0;
    const [x, y] = [startX + dx * share, startY + dy * share];
    const along = this.#net.along[point] + Math.sqrt(square) * share;
    return { edge, along, x, y, distance: Math.hypot(asked.x - x, asked.y - y) };
  }

  /** The metres that a road counts as farther away because its height or its direction does not fit. */
  #misfitOf({ edge, along }: RoadSpot, point: number, { z, heading }: Player): number {
    const { nodeZ, first, second, pointX, pointY } = this.#net.file;
    let misfit = 0;
    if (z !== undefined) {
      const [low, high] = [nodeZ[first[edge]], nodeZ[second[edge]]];
      const height = low + ((high - low) * along) / Math.max(1, this.#net.lengthOf(edge));
      misfit += Math.min(MOST_HEIGHT_M, Math.max(0, Math.abs(z - height) - FREE_HEIGHT_M) * HEIGHT_FACTOR);
    }
    if (heading !== undefined) {
      const direction = Math.atan2(pointY[point + 1] - pointY[point], pointX[point + 1] - pointX[point]);
      const cosine = Math.cos(direction - radiansOf(heading));
      const forth = this.#net.isOpen(2 * edge) ? cosine : -1;
      const back = this.#net.isOpen(2 * edge + 1) ? -cosine : -1;
      misfit += ACROSS_M * (1 - Math.max(forth, back));
    }
    return misfit;
  }
}

/** A heading of the game, counter-clockwise from north in degrees, as radians from east. */
export function radiansOf(heading: number): number {
  return ((heading + 90) * Math.PI) / 180;
}
