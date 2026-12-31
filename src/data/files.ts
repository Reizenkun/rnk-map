/** Finds and loads the map files. Every failure is an error that names the address. */
import { RoadGraph } from '../routes/road-graph.ts';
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
  readonly #kept = new Map<string, Promise<unknown>>();

  constructor(folder: string) {
    this.#folder = folder;
  }

  /** Read anew for each map: the mesh is large, and after the first picture only the graphics card needs it. */
  ground(): Promise<GroundMesh> {
    return readAt(`${this.#folder}ground.bin`, async (answer) => readGround(await answer.arrayBuffer()));
  }

  names(): Promise<NameData> {
    return this.#keep('labels.json', async (answer) => readNames(await answer.json()));
  }

  postals(): Promise<readonly PostalCode[]> {
    return this.#keep('postals.json', async (answer) => readPostals(await answer.json()));
  }

  roads(): Promise<RoadGraph> {
    return this.#keep('roads.bin', async (answer) => new RoadGraph(await answer.arrayBuffer()));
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

const folders = new Map<string, MapFiles>();

/** The files in `dataUrl`, or in the folder `data` beside this module. */
export function filesOf(dataUrl?: string): MapFiles {
  const folder =
    dataUrl === undefined
      ? new URL(DATA_FOLDER, import.meta.url).href
      : new URL(dataUrl.replace(/\/?$/, '/'), document.baseURI).href;
  let files = folders.get(folder);
  if (files === undefined) {
    files = new MapFiles(folder);
    folders.set(folder, files);
  }
  return files;
}
