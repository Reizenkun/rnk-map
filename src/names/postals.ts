/** Finds postal codes: the nearest one to a place, and the text for the plot under the cursor. */
import type { Point, Postal } from '../api.ts';
import type { PostalCode } from '../data/name-files.ts';
import type { RoadGraph } from '../routes/road-graph.ts';
import type { Language } from './language.ts';

/** Farther away than this from each code the cursor is over the sea or in the wild. The same counts for a street. */
const NEAR_M = 200;

/** The nearest code, or `null` when there is none at all. */
export function nearestPostal(codes: readonly PostalCode[], { x, y }: Point): Postal | null {
  let nearest: PostalCode | null = null;
  let least = Infinity;
  for (const one of codes) {
    const distance = Math.hypot(one[1] - x, one[2] - y);
    if (distance >= least) continue;
    nearest = one;
    least = distance;
  }
  return nearest && { code: nearest[0], at: { x: nearest[1], y: nearest[2] }, distance: least };
}

/** The code and the street of a place: "9131, Strawberry Ave". Empty far from each code. */
export function plotText(codes: readonly PostalCode[], roads: RoadGraph, language: Language, place: Point): string {
  const postal = nearestPostal(codes, place);
  if (postal === null || postal.distance > NEAR_M) return '';
  const street = roads.nearestStreet(place, NEAR_M);
  return street === null ? postal.code : `${postal.code}, ${language.nameOf(street)}`;
}
