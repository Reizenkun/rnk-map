/** The zones of a map as triangles. Each one is a ring of points in metres, a circle and a box too. */
import earcut from 'earcut';
import type { Point, Zone } from '../api.ts';
import type { ZoneColours } from './colours.ts';

/** With so many points a circle of 700 m is never more than a pixel off. */
const CIRCLE_POINTS = 96;
/** x and y in metres, the colour with its opacity in 4 bytes, and the number of the zone in the list. */
export const ZONE_CORNER_BYTES = 16;

export interface Shape {
  /** Empty when the zone has no name. */
  readonly label: string;
  readonly color: string | undefined;
  readonly opacity: number | undefined;
  /** x and y of each point, one after the other. The last point joins the first one. */
  readonly ring: readonly number[];
  /** The points of each triangle of the surface by their number. */
  readonly triangles: readonly number[];
  /** Square metres. */
  readonly area: number;
}

export interface PackedZones {
  /** `ZONE_CORNER_BYTES` for each corner. */
  readonly corners: Uint8ClampedArray<ArrayBuffer>;
  /** Three for each triangle. */
  readonly indices: Uint32Array<ArrayBuffer>;
}

/** A field without a value does not count: a page can fill a zone from settings that have them all. */
function has<K extends string>(zone: Zone, field: K): zone is Extract<Zone, Record<K, unknown>> {
  return (zone as Partial<Record<K, unknown>>)[field] !== undefined;
}

function ringOf(zone: Zone): number[] {
  if (has(zone, 'points')) return zone.points.flatMap(({ x, y }) => [x, y]);
  if (has(zone, 'radius')) {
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
  const { label = '', color, opacity } = zone;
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

  /** The smallest zone with a name at a place. */
  at(place: Point): Shape | undefined {
    return this.sorted.findLast(({ label, ring }) => label !== '' && contains(ring, place));
  }
}

/** The zones for the graphics card, in the order of the list. */
export function packZones(shapes: readonly Shape[], colours: ZoneColours): PackedZones {
  const corners = new Uint8ClampedArray(shapes.reduce((sum, { ring }) => sum + ring.length / 2, 0) * ZONE_CORNER_BYTES);
  const numbers = new Float32Array(corners.buffer);
  const indices: number[] = [];
  let corner = 0;
  shapes.forEach(({ color, opacity = colours.opacity, ring, triangles }, number) => {
    const [red, green, blue, alpha] = colours.colourOf(color);
    const bytes = [red, green, blue, alpha * opacity].map((part) => part * 255);
    for (const index of triangles) indices.push(corner + index);
    for (let i = 0; i < ring.length; i += 2, corner += 1) {
      const from = corner * ZONE_CORNER_BYTES;
      numbers.set([ring[i], ring[i + 1]], from / 4);
      corners.set(bytes, from + 8);
      numbers[from / 4 + 3] = number;
    }
  });
  return { corners, indices: new Uint32Array(indices) };
}
