/**
 * The content of a language file with every text to translate. What `old` has already stays, also under a street name
 * without its full stop.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TURN_WORDS } from '../src/names/language.ts';
import { ROOT } from './data-files.mjs';
import { labelsWithFullStops, withFullStops } from './full-stops.mjs';

export function nameFile(old = {}) {
  const file = JSON.parse(readFileSync(join(ROOT, 'data', 'labels.json'), 'utf8'));
  const { places, streets } = labelsWithFullStops(file);
  const english = [...new Set([...places.map(({ text }) => text[0]), ...streets.map(([name]) => name)])].sort();
  const known = Object.fromEntries(Object.entries(old.names ?? {}).map(([name, text]) => [withFullStops(name), text]));
  return {
    turns: { ...TURN_WORDS, ...old.turns },
    names: Object.fromEntries(english.map((name) => [name, known[name] ?? ''])),
  };
}
