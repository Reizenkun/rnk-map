/** What a map shows: the place in its middle, the zoom and the size of its box. */

/** Pixels in a metre at zoom 0. Each zoom step doubles them. */
const SCALE_AT_ZOOM_0 = 0.02058;

export interface View {
  /** The place in the middle of the box, in metres. */
  readonly x: number;
  readonly y: number;
  /** The zoom of RNK Map. It decides which names and which details show. */
  readonly zoom: number;
  /** CSS pixels in a metre on each axis. */
  readonly scaleX: number;
  readonly scaleY: number;
  /** The box in CSS pixels. */
  readonly width: number;
  readonly height: number;
}

export function scaleAt(zoom: number): number {
  return SCALE_AT_ZOOM_0 * 2 ** zoom;
}

export function zoomOf(scale: number): number {
  return Math.log2(scale / SCALE_AT_ZOOM_0);
}

export function isSameView(a: View, b: View): boolean {
  const isSamePlace = a.x === b.x && a.y === b.y && a.scaleX === b.scaleX && a.scaleY === b.scaleY;
  return isSamePlace && a.width === b.width && a.height === b.height;
}

/** Where a place of the world is in the box, in CSS pixels from its top left corner. */
export function toScreen(view: View, x: number, y: number): { left: number; top: number } {
  return { left: view.width / 2 + (x - view.x) * view.scaleX, top: view.height / 2 + (view.y - y) * view.scaleY };
}

/** The place of the world under a pixel of the box. */
export function toWorld(view: View, left: number, top: number): { x: number; y: number } {
  return { x: view.x + (left - view.width / 2) / view.scaleX, y: view.y - (top - view.height / 2) / view.scaleY };
}

/** A gentle start and a gentle end. `share` runs from 0 to 1. */
export function ease(share: number): number {
  return share * share * (3 - 2 * share);
}
