/** The map files that git does not hold. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const ROOT = join(import.meta.dirname, '..');
export const DATA_FILES = ['ground.bin', 'labels.json', 'roads.bin'];
export const hasData = () => DATA_FILES.every((name) => existsSync(join(ROOT, 'data', name)));

/** The release that holds the map files for this source code, and the SHA-256 of its zip. `npm run build` prints it. */
export const RELEASE = {
  url: 'https://github.com/Reizenkun/rnk-map/releases/download/v1.1.0/rnk-map.zip',
  sha256: '2a1ac3b248cbc1be3299db7b02f2449621a030d5a6ec98249d845fe0d17e46fa',
};
