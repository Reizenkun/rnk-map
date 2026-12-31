/** Reads the names of the map: `labels.json` with English and Russian, and `names.<code>.json` for another language. */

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

/** A place where a street can carry its name. `street` is its index in `streets`, `angle` the slant in degrees. */
export type StreetSpot = readonly [
  street: number,
  x: number,
  y: number,
  angle: number,
  zoom: number,
  roadClass: number,
];

export interface NameData {
  readonly places: readonly Place[];
  readonly streets: readonly NameText[];
  readonly spots: readonly StreetSpot[];
}

const VERSION = 1;

export function readNames(file: unknown): NameData {
  const { version, places, streets, spots } = (file ?? {}) as Partial<NameData> & { version?: number };
  if (version !== VERSION) {
    throw new Error(
      `the file has version ${version} and the library reads version ${VERSION}. Take both from one release`,
    );
  }
  if (!Array.isArray(places) || !Array.isArray(streets) || !Array.isArray(spots))
    throw new Error('this is not a file of names');
  return { places, streets, spots };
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
