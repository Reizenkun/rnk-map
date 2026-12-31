/** The map files that git does not hold. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const ROOT = join(import.meta.dirname, '..');
export const DATA_FILES = ['ground.bin', 'labels.json', 'roads.bin'];
export const hasData = () => DATA_FILES.every((name) => existsSync(join(ROOT, 'data', name)));
