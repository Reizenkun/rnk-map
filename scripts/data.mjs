/**
 * Puts the map files into the folder `data`:
 *
 *   npm run data                    from the latest release
 *   npm run data -- rnk-map.zip     from a release that you have already
 *   npm run data -- some/folder     from a folder that holds the files
 */
import { copyFileSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { DATA_FILES, ROOT } from './data-files.mjs';

const RELEASE = 'https://github.com/Reizenkun/rnk-map/releases/latest/download/rnk-map.zip';
const target = join(ROOT, 'data');
const source = process.argv[2];

if (source !== undefined && statSync(source).isDirectory()) {
  for (const name of DATA_FILES) copyFileSync(join(source, name), join(target, name));
} else {
  const zip = source === undefined ? await download() : readFileSync(source);
  const files = unzipSync(new Uint8Array(zip), {
    filter: ({ name }) => DATA_FILES.some((file) => name.endsWith(`/data/${file}`)),
  });
  for (const name of DATA_FILES) {
    const entry = Object.keys(files).find((path) => path.endsWith(`/${name}`));
    if (entry === undefined) throw new Error(`the zip holds no ${name}`);
    writeFileSync(join(target, name), files[entry]);
  }
}
console.log(`data/: ${DATA_FILES.join(', ')}`);

async function download() {
  console.log(RELEASE);
  const answer = await fetch(RELEASE);
  if (!answer.ok) throw new Error(`no release: the answer is ${answer.status}`);
  return Buffer.from(await answer.arrayBuffer());
}
