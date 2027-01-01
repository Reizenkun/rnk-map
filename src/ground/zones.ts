/** The zones of a map as triangles and lines. Each one is a ring of points in metres, a circle and a box too. */
import earcut from 'earcut';
import type { Point, Zone } from '../api.ts';
import type { Colour } from './colours.ts';

/** With so many points a circle of 700 m is never more than a pixel off. */
const CIRCLE_POINTS = 96;
const OPACITY = 0.28;
/**
 * The bytes of a point for the graphics card: x and y in metres, the width 0 and the mark 1 at the end of a line as the roads
 * have them, the opacity of the surface, an empty byte, and the colour.
 */
export const ZONE_POINT_BYTES = 16;

export interface Shape {
  /** Empty when the zone has no name. */
  readonly label: string;
  readonly color: string | undefined;
  readonly opacity: number;
  /** x and y of each point, one after the other. The last point joins the first one. */
  readonly ring: readonly number[];
  /** The points of each triangle of the surface by their number. */
  readonly triangles: readonly number[];
  /** Square metres. */
  readonly area: number;
}

function ringOf(zone: Zone): number[] {
  if ('points' in zone) return zone.points.flatMap(({ x, y }) => [x, y]);
  if ('radius' in zone) {
    return Array.from({ length: CIRCLE_POINTS }, (_, i) => (i / CIRCLE_POINTS) * 2 * Math.PI).flatMap((angle) => [
      zone.x + zone.radius * Math.cos(angle),
      zone.y + zone.radius * Math.sin(angle),
    ]);
  }
  const [right, up] = [zone.width / 2, zone.height / 2];
  const angle = ((zone.heading ?? 0) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const corners = [
    [-right, -up],
    [right, -up],
    [right, up],
    [-right, up],
  ];
  return corners.flatMap(([x, y]) => [zone.x + x * cos - y * sin, zone.y + x * sin + y * cos]);
}

function areaOf(ring: readonly number[]): number {
  let twice = 0;
  for (let i = 0, last = ring.length - 2; i < ring.length; last = i, i += 2) {
    twice += ring[last] * ring[i + 1] - ring[i] * ring[last + 1];
  }
  return Math.abs(twice) / 2;
}

function shapeOf(zone: Zone): Shape {
  const { label = '', color, opacity = OPACITY } = zone;
  const ring = ringOf(zone);
  return { label, color, opacity, ring, triangles: earcut(ring), area: areaOf(ring) };
}

/** Counts the sides that lie to the east of the place: inside of the ring their number is odd. */
function contains(ring: readonly number[], { x, y }: Point): boolean {
  let isInside = false;
  for (let i = 0, last = ring.length - 2; i < ring.length; last = i, i += 2) {
    const [fromX, fromY, toX, toY] = [ring[last], ring[last + 1], ring[i], ring[i + 1]];
    if (fromY > y !== toY > y && x < fromX + ((toX - fromX) * (y - fromY)) / (toY - fromY)) isInside = !isInside;
  }
  return isInside;
}

export interface PackedZones {
  /** `ZONE_POINT_BYTES` for each point. */
  readonly points: Uint8ClampedArray<ArrayBuffer>;
  /** Three for each triangle. */
  readonly indices: Uint32Array<ArrayBuffer>;
}

/** The zones of one map. */
export class Zones {
  readonly #shapes = new Map<string, Shape>();
  #sorted: readonly Shape[] | null = null;

  set(id: string, zone: Zone | null): void {
    if (zone === null) this.#shapes.delete(id);
    else this.#shapes.set(id, shapeOf(zone));
    this.#sorted = null;
  }

  /** The largest first, so a small zone lies on a large one. The same list until the next change. */
  get sorted(): readonly Shape[] {
    this.#sorted ??= [...this.#shapes.values()].sort((a, b) => b.area - a.area);
    return this.#sorted;
  }

  /** The name of the smallest zone with a name at a place, or an empty text. */
  labelAt(place: Point): string {
    return this.sorted.findLast(({ label, ring }) => label !== '' && contains(ring, place))?.label ?? '';
  }
}

/** The zones for the graphics card, in the order of the list. An opacity in the colour counts for the surface only. */
export function packZones(shapes: readonly Shape[], colourOf: (color: string | undefined) => Colour): PackedZones {
  const count = shapes.reduce((sum, { ring }) => sum + ring.length / 2 + 1, 0);
  const points = new Uint8ClampedArray(count * ZONE_POINT_BYTES);
  const places = new Float32Array(points.buffer);
  const indices: number[] = [];
  let at = 0;
  for (const { color, opacity, ring, triangles } of shapes) {
    const [red, green, blue, alpha] = colourOf(color).map((part) => part * 255);
    for (const index of triangles) indices.push(at + index);
    // The line comes back to its first point.
    for (let i = 0; i <= ring.length; i += 2) {
      const isEnd = i === ring.length;
      places.set(isEnd ? ring.slice(0, 2) : ring.slice(i, i + 2), (at * ZONE_POINT_BYTES) / 4);
      points.set([0, isEnd ? 1 : 0, alpha * opacity, 0, red, green, blue, 255], at * ZONE_POINT_BYTES + 8);
      at += 1;
    }
  }
  return { points, indices: new Uint32Array(indices) };
}
