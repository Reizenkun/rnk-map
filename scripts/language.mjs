/**
 * Writes a language file with every text to translate:
 *
 *   npm run language -- de     data/names.de.json
 *
 * A text that stays empty is shown in English. A file that is there already keeps its translations.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './data-files.mjs';
import { nameFile } from './name-file.mjs';

const code = process.argv[2];
if (code === undefined || !/^[\w-]+$/.test(code))
  throw new Error('Give the code of the language: npm run language -- de');

const file = join(ROOT, 'data', `names.${code}.json`);
const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
const texts = nameFile(old);
writeFileSync(file, `${JSON.stringify(texts, null, 2)}\n`);
const names = Object.values(texts.names);
console.log(
  `data/names.${code}.json: ${names.length} names, ${names.filter((name) => name === '').length} without a translation`,
);
