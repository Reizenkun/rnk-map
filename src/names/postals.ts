/** Finds postal codes: the nearest one to a place, the place of a code, and the text for the plot under the cursor. */
import type { NearestPostal, Point, Postal } from '../api.ts';
import type { MapFiles } from '../data/files.ts';
import type { PostalCode } from '../data/name-files.ts';
import type { RoadGraph } from '../routes/road-graph.ts';
import type { Language } from './language.ts';

/** Farther away than this from each code the cursor is over the sea or in the wild. The same counts for a street. */
const NEAR_M = 200;
/** The most codes that a search answers. */
const MOST_FOUND = 5;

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

/** The codes that start with a text. The one that is the whole text comes before the longer ones. */
export function searchPostals(
  codes: readonly PostalCode[],
  roads: RoadGraph,
  language: Language,
  start: string,
): Postal[] {
  const wanted = start.toLowerCase();
  const found = codes.filter(([code]) => code.toLowerCase().startsWith(wanted));
  return found
    .sort(([a], [b]) => a.length - b.length)
    .slice(0, MOST_FOUND)
    .map(([code, x, y]) => ({ code, at: { x, y }, street: streetAt({ x, y }, roads, language) }));
}

/** The code and the street of a place: "9131, Strawberry Ave.". Empty far from each code. */
export function plotText(codes: readonly PostalCode[], roads: RoadGraph, language: Language, place: Point): string {
  const postal = nearestPostal(codes, roads, language, place);
  if (postal === null || postal.distance > NEAR_M) return '';
  return postal.street === '' ? postal.code : `${postal.code}, ${postal.street}`;
}

/** The codes of one map: those of the file, which all maps of the page share, with the changes of `setPostal`. */
export class PostalCodes {
  readonly #files: MapFiles;
  readonly #language: () => Language;
  readonly #changes = new Map<string, PostalCode | null>();
  #list: readonly PostalCode[] | null = null;

  constructor(files: MapFiles, language: () => Language) {
    this.#files = files;
    this.#language = language;
  }

  set(code: string | number, place?: Point | null): void {
    const text = String(code);
    if (place === undefined) this.#changes.delete(text);
    else this.#changes.set(text, place && [text, place.x, place.y]);
    this.#list = null;
  }

  /** The same list until the next change. */
  async list(): Promise<readonly PostalCode[]> {
    const file = await this.#files.postals();
    this.#list ??= this.#changed(file);
    return this.#list;
  }

  async nearest(place: Point): Promise<NearestPostal | null> {
    const [codes, roads] = await this.#read();
    return nearestPostal(codes, roads, this.#language(), place);
  }

  async find(code: string | number): Promise<Postal | null> {
    const [codes, roads] = await this.#read();
    return findPostal(codes, roads, this.#language(), code);
  }

  async search(start: string): Promise<Postal[]> {
    const [codes, roads] = await this.#read();
    return searchPostals(codes, roads, this.#language(), start);
  }

  #read(): Promise<[readonly PostalCode[], RoadGraph]> {
    return Promise.all([this.list(), this.#files.roads()]);
  }

  #changed(file: readonly PostalCode[]): PostalCode[] {
    const own = [...this.#changes.values()].filter((one) => one !== null);
    return [...file.filter(([code]) => !this.#changes.has(code)), ...own];
  }
}
