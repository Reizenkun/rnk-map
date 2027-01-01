/** Finds and loads the map files. Every failure is an error that names the address. */
import { RoadGraph } from '../routes/road-graph.ts';
import { EVERYWHERE, ON_MAIN_LAND, type PlaceTest } from './cayo-perico.ts';
import { readGround, type GroundMesh } from './ground-file.ts';
import {
  readLanguage,
  readNames,
  readPostals,
  type LanguageFile,
  type NameData,
  type PostalCode,
} from './name-files.ts';

const DATA_FOLDER = 'data/';

async function load(url: string): Promise<Response> {
  let answer: Response;
  try {
    answer = await fetch(url);
  } catch {
    throw new Error(`RNK Map cannot load ${url}: no answer from this address`);
  }
  if (!answer.ok) throw new Error(`RNK Map cannot load ${url}: the answer is ${answer.status}`);
  return answer;
}

/** Runs `read` and puts the address of the file in front of its error. */
async function readAt<T>(url: string, read: (answer: Response) => Promise<T>): Promise<T> {
  const answer = await load(url);
  try {
    return await read(answer);
  } catch (error) {
    throw new Error(`RNK Map cannot use ${url}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export class MapFiles {
  readonly #folder: string;
  /** Which ground, names and roads the files give. */
  readonly #isWanted: PlaceTest;
  readonly #kept = new Map<string, Promise<unknown>>();

  constructor(folder: string, cayoPerico = false) {
    this.#folder = folder;
    this.#isWanted = cayoPerico ? EVERYWHERE : ON_MAIN_LAND;
  }

  /** Read anew for each map: the mesh is large, and after the first picture only the graphics card needs it. */
  ground(): Promise<GroundMesh> {
    return readAt(`${this.#folder}ground.bin`, async (answer) =>
      readGround(await answer.arrayBuffer(), this.#isWanted),
    );
  }

  names(): Promise<NameData> {
    return this.#keep('labels.json', async (answer) => readNames(await answer.json(), this.#isWanted));
  }

  postals(): Promise<readonly PostalCode[]> {
    return this.#keep('postals.json', async (answer) => readPostals(await answer.json()));
  }

  roads(): Promise<RoadGraph> {
    return this.#keep('roads.bin', async (answer) => new RoadGraph(await answer.arrayBuffer(), this.#isWanted));
  }

  language(code: string): Promise<LanguageFile> {
    return this.#keep(`names.${code}.json`, async (answer) => readLanguage(await answer.json()));
  }

  /** Reads a file once for all maps of the page. After a failure the next call tries again. */
  #keep<T>(name: string, read: (answer: Response) => Promise<T>): Promise<T> {
    const known = this.#kept.get(name) as Promise<T> | undefined;
    if (known !== undefined) return known;
    const reading = readAt(this.#folder + name, read);
    this.#kept.set(name, reading);
    reading.catch(() => this.#kept.delete(name));
    return reading;
  }
}

/** Each folder has one for the maps with Cayo Perico and one for the others. */
const folders = new Map<string, MapFiles>();

/** The files in `dataUrl`, or in the folder `data` beside this module. Without `cayoPerico` they give the main land alone. */
export function filesOf(dataUrl?: string, cayoPerico = false): MapFiles {
  const folder =
    dataUrl === undefined
      ? new URL(DATA_FOLDER, import.meta.url).href
      : new URL(dataUrl.replace(/\/?$/, '/'), document.baseURI).href;
  const key = `${cayoPerico} ${folder}`;
  let files = folders.get(key);
  if (files === undefined) {
    files = new MapFiles(folder, cayoPerico);
    folders.set(key, files);
  }
  return files;
}
