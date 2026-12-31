/** The texts of the map in one language: the names on it and the turns of a route. */
import type { TurnKind } from '../api.ts';
import type { MapFiles } from '../data/files.ts';
import type { NameText } from '../data/name-files.ts';

/** `street` joins a turn and the street after it. */
type WordKey = TurnKind | 'street';
type Words = Readonly<Record<WordKey, string>>;

const ENGLISH: Words = {
  left: 'Turn left',
  right: 'Turn right',
  'slight-left': 'Keep left',
  'slight-right': 'Keep right',
  back: 'Make a U-turn',
  exit: 'Take the exit',
  merge: 'Enter the freeway',
  arrive: 'Destination',
  street: '{turn} onto {street}',
};

const RUSSIAN: Words = {
  left: 'Налево',
  right: 'Направо',
  'slight-left': 'Держитесь левее',
  'slight-right': 'Держитесь правее',
  back: 'Разворот',
  exit: 'Съезд с шоссе',
  merge: 'Выезд на шоссе',
  arrive: 'Конец маршрута',
  street: '{turn}, {street}',
};

export class Language {
  readonly #words: Words;
  readonly nameOf: (text: NameText) => string;

  constructor(words: Partial<Words>, nameOf: (text: NameText) => string) {
    this.#words = { ...ENGLISH, ...words };
    this.nameOf = nameOf;
  }

  instructionOf(kind: TurnKind, street: string): string {
    const turn = this.#words[kind];
    // A function as the replacement: a `$` in a name then has no meaning of its own.
    return street === '' ? turn : this.#words.street.replace('{turn}', () => turn).replace('{street}', () => street);
  }
}

export const DEFAULT_LANGUAGE = new Language(ENGLISH, ([english]) => english);
const RUSSIAN_LANGUAGE = new Language(RUSSIAN, ([, russian]) => russian);

/** The language of a code. Any other than `en` and `ru` is read from its file. */
async function languageOf(code: string, files: MapFiles): Promise<Language> {
  if (code === 'en') return DEFAULT_LANGUAGE;
  if (code === 'ru') return RUSSIAN_LANGUAGE;
  const { turns, names } = await files.language(code);
  return new Language(turns, ([english]) => names[english] || english);
}

/** The words of a new language file, for scripts/language.mjs. */
export const TURN_WORDS: Readonly<Record<string, string>> = ENGLISH;

/** The language of one map. Its file can come late, and the last choice wins. */
export class LanguageChoice {
  readonly #files: MapFiles;
  readonly #onChange: (language: Language) => void;
  #current = DEFAULT_LANGUAGE;
  #calls = 0;
  /** The first language. Without its file the map speaks English. */
  readonly first: Promise<Language>;

  constructor(files: MapFiles, code: string, onChange: (language: Language) => void) {
    this.#files = files;
    this.#onChange = onChange;
    this.first = this.set(code)
      .catch(console.error)
      .then(() => this.#current);
  }

  get current(): Language {
    return this.#current;
  }

  async set(code: string): Promise<void> {
    this.#calls += 1;
    const call = this.#calls;
    const language = await languageOf(code, this.#files);
    if (call !== this.#calls) return;
    this.#current = language;
    this.#onChange(language);
  }
}
