/** RNK Map for a page of its own: `createMap` puts a map into an element. */
import type { MapOptions, MapView } from './api.ts';
import { RnkMapView } from './view/map-view.ts';

export type * from './api.ts';

export function createMap(element: HTMLElement, options: MapOptions = {}): MapView {
  return new RnkMapView(element, options);
}
