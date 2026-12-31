/** Finds postal codes: the nearest one to a place, the place of a code, and the text for the plot under the cursor. */
import type { NearestPostal, Point, Postal } from '../api.ts';
import type { PostalCode } from '../data/name-files.ts';
import type { RoadGraph } from '../routes/road-graph.ts';
import type { Language } from './language.ts';

/** Farther away than this from each code the cursor is over the sea or in the wild. The same counts for a street. */
const NEAR_M = 200;

function streetAt(place: Point, roads: RoadGraph, language: Language): string {
  const street = roads.nearestStreet(place, NEAR_M);
  return street === null ? '' : language.nameOf(street);
}

/** The nearest code with the street at the place, or `null` when there is no code at all. */
export function nearestPostal(
  codes: readonly PostalCode[],
  roads: RoadGraph,
  language: Language,
  place: Point,
): NearestPostal | null {
  let nearest: PostalCode | null = null;
  let distance = Infinity;
  for (const one of codes) {
    const away = Math.hypot(one[1] - place.x, one[2] - place.y);
    if (away >= distance) continue;
    nearest = one;
    distance = away;
  }
  if (nearest === null) return null;
  const [code, x, y] = nearest;
  return { code, at: { x, y }, street: streetAt(place, roads, language), distance };
}

export function findPostal(
  codes: readonly PostalCode[],
  roads: RoadGraph,
  language: Language,
  wanted: string | number,
): Postal | null {
  const found = codes.find(([code]) => code === String(wanted));
  if (found === undefined) return null;
  const [code, x, y] = found;
  return { code, at: { x, y }, street: streetAt({ x, y }, roads, language) };
}

/** The code and the street of a place: "9131, Strawberry Ave.". Empty far from each code. */
export function plotText(codes: readonly PostalCode[], roads: RoadGraph, language: Language, place: Point): string {
  const postal = nearestPostal(codes, roads, language, place);
  if (postal === null || postal.distance > NEAR_M) return '';
  return postal.street === '' ? postal.code : `${postal.code}, ${postal.street}`;
}
