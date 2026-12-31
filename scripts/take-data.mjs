/** Takes the map files out of a release and puts them in place of the old ones. */
import { createHash } from 'node:crypto';
import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { readGround } from '../src/data/ground-file.ts';
import { readNames } from '../src/data/name-files.ts';
import { readRoads } from '../src/routes/roads-file.ts';
import { DATA_FILES } from './data-files.mjs';

/** About ten times what the release has now, in bytes. */
const MOST_ZIP = 20e6;
const MOST_FILES = 40e6;

const READERS = {
  'ground.bin': readGround,
  'labels.json': (bytes) => readNames(JSON.parse(new TextDecoder().decode(bytes))),
  'roads.bin': readRoads,
};

export const digestOf = (bytes) => createHash('sha256').update(bytes).digest('hex');

export async function download({ url, sha256 }) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`no release: the answer is ${answer.status}`);
  const parts = [];
  let size = 0;
  for await (const part of answer.body) {
    size += part.length;
    if (size > MOST_ZIP) throw new Error(`the release is larger than ${MOST_ZIP} bytes`);
    parts.push(part);
  }
  const zip = Buffer.concat(parts);
  if (digestOf(zip) !== sha256) throw new Error(`this is another release: its SHA-256 is ${digestOf(zip)}`);
  return zip;
}

/** The map files in the zip of a release, by name. */
export function unpack(zip) {
  const found = new Set();
  let size = 0;
  const files = unzipSync(new Uint8Array(zip), {
    filter: ({ name, originalSize }) => {
      if (!DATA_FILES.some((file) => name === `rnk-map/web/data/${file}`)) return false;
      if (found.has(name)) throw new Error(`the zip holds ${name} twice`);
      found.add(name);
      size += originalSize;
      if (size > MOST_FILES) throw new Error(`the map files are larger than ${MOST_FILES} bytes`);
      return true;
    },
  });
  return Object.fromEntries(Object.entries(files).map(([path, bytes]) => [path.split('/').pop(), bytes]));
}

/** Puts the map files into a folder. When one is missing or cannot be read, all old ones stay. */
export function replaceData(files, target) {
  const beside = mkdtempSync(join(target, 'new-'));
  try {
    for (const name of DATA_FILES) {
      if (files[name] === undefined) throw new Error(`there is no ${name}`);
      // A view of a larger buffer becomes a buffer of its own.
      READERS[name](Uint8Array.from(files[name]).buffer);
      writeFileSync(join(beside, name), files[name]);
    }
    for (const name of DATA_FILES) renameSync(join(beside, name), join(target, name));
  } finally {
    rmSync(beside, { recursive: true, force: true });
  }
}
