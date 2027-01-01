/** Where the map looks. Pure numbers: it knows no element and no time. */
import type { Point } from '../api.ts';
import { CAYO_PERICO } from '../data/cayo-perico.ts';
import { scaleAt, toScreen, toWorld, zoomOf, type View } from './view.ts';

/** The world in metres. The middle of the map stays inside it. */
const WORLD = { west: -4000, east: 4500, south: -4000, north: 8400 };
/** Cayo Perico lies to the south-east of it. */
const WORLD_WITH_CAYO_PERICO = { ...WORLD, east: CAYO_PERICO.east, south: CAYO_PERICO.south };
const MAX_ZOOM = 7;
/** `fitBounds` keeps the points this many pixels from the edges, or a fifth of the shorter side of a small map. */
const FIT_MARGIN_PX = 72;
/** `fitBounds` with one place goes no nearer than this. */
const FIT_MAX_ZOOM = 5;

/** The middle of the view and the zoom. */
export interface Look {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

const between = (least: number, value: number, most: number): number => Math.min(most, Math.max(least, value));

export class Camera {
  readonly #world: typeof WORLD;
  #x: number;
  #y: number;
  #zoom = -Infinity;
  #width = 0;
  #height = 0;

  constructor(cayoPerico = false) {
    this.#world = cayoPerico ? WORLD_WITH_CAYO_PERICO : WORLD;
    this.#x = (this.#world.west + this.#world.east) / 2;
    this.#y = (this.#world.south + this.#world.north) / 2;
  }

  get look(): Look {
    return { x: this.#x, y: this.#y, zoom: this.#zoom };
  }

  get view(): View {
    const scale = scaleAt(this.#zoom);
    const { x, y, zoom } = this.look;
    return { x, y, zoom, scaleX: scale, scaleY: scale, width: this.#width, height: this.#height };
  }

  /** The zoom that shows the whole world. A map without a size takes any zoom, so it keeps the one it was given. */
  get minZoom(): number {
    if (this.#width === 0 || this.#height === 0) return -Infinity;
    const { west, east, south, north } = this.#world;
    const [width, height] = [east - west, north - south];
    return Math.min(MAX_ZOOM, zoomOf(Math.min(this.#width / width, this.#height / height)));
  }

  /** The nearest allowed look. */
  allowed({ x, y, zoom }: Look): Look {
    return {
      x: between(this.#world.west, x, this.#world.east),
      y: between(this.#world.south, y, this.#world.north),
      zoom: between(this.minZoom, zoom, MAX_ZOOM),
    };
  }

  show(look: Look): void {
    ({ x: this.#x, y: this.#y, zoom: this.#zoom } = this.allowed(look));
  }

  resize(width: number, height: number): void {
    this.#width = width;
    this.#height = height;
    this.show(this.look);
  }

  /** The place under a pixel of the box. */
  toWorld(left: number, top: number): Point {
    return toWorld(this.view, left, top);
  }

  /** Moves the picture by pixels. */
  panBy(dx: number, dy: number): void {
    const scale = scaleAt(this.#zoom);
    this.show({ x: this.#x - dx / scale, y: this.#y + dy / scale, zoom: this.#zoom });
  }

  /** Zooms so that the place under a pixel stays there. */
  zoomAround(left: number, top: number, zoom: number): void {
    const place = this.toWorld(left, top);
    this.show({ ...this.look, zoom });
    const moved = toScreen(this.view, place.x, place.y);
    this.panBy(left - moved.left, top - moved.top);
  }

  /** The look that shows all points. */
  fit(points: readonly Point[]): Look {
    if (points.length === 0) return this.look;
    const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
    const [west, east, south, north] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const margin = Math.min(FIT_MARGIN_PX, Math.min(this.#width, this.#height) / 5);
    const scale = Math.min((this.#width - 2 * margin) / (east - west), (this.#height - 2 * margin) / (north - south));
    const zoom = Math.min(FIT_MAX_ZOOM, zoomOf(scale));
    return this.allowed({ x: (west + east) / 2, y: (south + north) / 2, zoom });
  }
}

/**
 * The look at a share of the way from one to another. The zoom changes evenly, and the middle moves so that a zoom around a
 * fixed place keeps that place where it is.
 */
export function lookBetween(from: Look, to: Look, share: number): Look {
  const zoom = from.zoom + (to.zoom - from.zoom) * share;
  const isZoom = Math.abs(to.zoom - from.zoom) > 1e-6;
  const part = isZoom ? (1 - 2 ** (from.zoom - zoom)) / (1 - 2 ** (from.zoom - to.zoom)) : share;
  return { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part, zoom };
}
