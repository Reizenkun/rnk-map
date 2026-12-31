/**
 * Writes a language file with every text to translate:
 *
 *   npm run language -- de     data/names.de.json
 *
 * A text that stays empty is shown in English. A file that is there already keeps its translations.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TURN_WORDS } from '../src/names/language.ts';
import { ROOT } from './data-files.mjs';

const code = process.argv[2];
if (code === undefined || !/^[\w-]+$/.test(code))
  throw new Error('Give the code of the language: npm run language -- de');

const file = join(ROOT, 'data', `names.${code}.json`);
const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
const { places, streets } = JSON.parse(readFileSync(join(ROOT, 'data', 'labels.json'), 'utf8'));
const english = [...new Set([...places.map(({ text }) => text[0]), ...streets.map(([name]) => name)])].sort();

const turns = { ...TURN_WORDS, ...old.turns };
const names = Object.fromEntries(english.map((name) => [name, old.names?.[name] ?? '']));
writeFileSync(file, `${JSON.stringify({ turns, names }, null, 2)}\n`);
const open = Object.values(names).filter((name) => name === '').length;
console.log(`data/names.${code}.json: ${english.length} names, ${open} without a translation`);
