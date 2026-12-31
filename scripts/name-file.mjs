/** The content of a language file with every text to translate. What `old` has already stays. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TURN_WORDS } from '../src/names/language.ts';
import { ROOT } from './data-files.mjs';

export function nameFile(old = {}) {
  const { places, streets } = JSON.parse(readFileSync(join(ROOT, 'data', 'labels.json'), 'utf8'));
  const english = [...new Set([...places.map(({ text }) => text[0]), ...streets.map(([name]) => name)])].sort();
  return {
    turns: { ...TURN_WORDS, ...old.turns },
    names: Object.fromEntries(english.map((name) => [name, old.names?.[name] ?? ''])),
  };
}
