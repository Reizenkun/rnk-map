/** The map files that git does not hold. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const ROOT = join(import.meta.dirname, '..');
export const DATA_FILES = ['ground.bin', 'labels.json', 'roads.bin'];
export const hasData = () => DATA_FILES.every((name) => existsSync(join(ROOT, 'data', name)));

/** The release that holds the map files for this source code, and the SHA-256 of its zip. `npm run build` prints it. */
export const RELEASE = {
  url: 'https://github.com/Reizenkun/rnk-map/releases/download/v1.1.0/rnk-map.zip',
  sha256: '265e698098b532aa308e5f06d90ac2d242e0fb8cb4201b7e813a11948e1a00e9',
};
