/**
 * Reads the texts of the map: `labels.json` with the names in English and Russian, `names.<code>.json` for another language,
 * and `postals.json`.
 */
import { EVERYWHERE, type PlaceTest } from './cayo-perico.ts';

export type PlaceKind = 'city' | 'town' | 'district' | 'nature' | 'water' | 'place';
/** A name in English and in Russian. */
export type NameText = readonly [en: string, ru: string];

export interface Place {
  readonly kind: PlaceKind;
  readonly text: NameText;
  readonly x: number;
  readonly y: number;
  /** The zoom where the name comes, and the one where it goes. */
  readonly zoom: number;
  readonly until?: number;
}

/**
 * A place where a street can carry its name. `street` is its index in `streets`, `angle` the slant in degrees, `width` the
 * metres of road that the letters can stand on.
 */
export type StreetSpot = readonly [
  street: number,
  x: number,
  y: number,
  angle: number,
  zoom: number,
  roadClass: number,
  width?: number,
];

export interface NameData {
  readonly places: readonly Place[];
  readonly streets: readonly NameText[];
  readonly spots: readonly StreetSpot[];
}

const VERSION = 1;

/** The names of the places that `isWanted`. */
export function readNames(file: unknown, isWanted: PlaceTest = EVERYWHERE): NameData {
  const { version, places, streets, spots } = (file ?? {}) as Partial<NameData> & { version?: number };
  if (version !== VERSION) {
    throw new Error(
      `the file has version ${version} and the library reads version ${VERSION}. Take both from one release`,
    );
  }
  if (!Array.isArray(places) || !Array.isArray(streets) || !Array.isArray(spots))
    throw new Error('this is not a file of names');
  return {
    places: places.filter(({ x, y }) => isWanted(x, y)),
    streets,
    spots: spots.filter(([, x, y]) => isWanted(x, y)),
  };
}

/** A postal code and its place in metres. */
export type PostalCode = readonly [code: string, x: number, y: number];

export function readPostals(file: unknown): readonly PostalCode[] {
  if (!Array.isArray(file) || !file.every((one) => Array.isArray(one) && one.length === 3))
    throw new Error('this is not a file of postal codes');
  return file as PostalCode[];
}

/** A language of your own: docs/language.md. */
export interface LanguageFile {
  /** The texts of the turns, as `ENGLISH` in names/language.ts. A missing one stays English. */
  readonly turns: Readonly<Record<string, string>>;
  /** The translation of each English name. A missing or empty one stays English. */
  readonly names: Readonly<Record<string, string>>;
}

export function readLanguage(file: unknown): LanguageFile {
  const { turns = {}, names = {} } = (file ?? {}) as Partial<LanguageFile>;
  return { turns, names };
}
