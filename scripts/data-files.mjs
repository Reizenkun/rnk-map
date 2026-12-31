/** The map files that git does not hold. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const ROOT = join(import.meta.dirname, '..');
export const DATA_FILES = ['ground.bin', 'labels.json', 'roads.bin'];
export const hasData = () => DATA_FILES.every((name) => existsSync(join(ROOT, 'data', name)));

/** The release that holds the map files for this source code, and the SHA-256 of its zip. `npm run build` prints it. */
export const RELEASE = {
  url: 'https://github.com/Reizenkun/rnk-map/releases/download/v1.0.0/rnk-map.zip',
  sha256: '5f23d8d1849f68c9be3f61cd6e14b6398b68792d7a83d7b7eab9bbe2124c8ed1',
};
