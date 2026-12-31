/**
 * Puts the map files into the folder `data`:
 *
 *   npm run data                    from the release of this version
 *   npm run data -- rnk-map.zip     from a release that you have already
 *   npm run data -- some/folder     from a folder that holds the files
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_FILES, RELEASE, ROOT } from './data-files.mjs';
import { download, replaceData, unpack } from './take-data.mjs';

replaceData(await filesOf(process.argv[2]), join(ROOT, 'data'));
console.log(`data/: ${DATA_FILES.join(', ')}`);

async function filesOf(source) {
  if (source === undefined) {
    console.log(RELEASE.url);
    return unpack(await download(RELEASE));
  }
  if (!statSync(source).isDirectory()) return unpack(readFileSync(source));
  const names = DATA_FILES.filter((name) => existsSync(join(source, name)));
  return Object.fromEntries(names.map((name) => [name, readFileSync(join(source, name))]));
}
