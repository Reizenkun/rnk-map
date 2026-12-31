import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { MapFiles } from '../src/data/files.ts';
import { NameChoice, chooseNames, namesOf } from '../src/names/choice.ts';
import { LanguageChoice } from '../src/names/language.ts';
import { scaleAt, type View } from '../src/view/view.ts';

const DATA = {
  places: [
    { kind: 'district', text: ['Little Seoul', 'Маленький Сеул'], x: 0, y: 0, zoom: 2 },
    { kind: 'city', text: ['Los Santos', 'Лос-Сантос'], x: 10, y: 10, zoom: 0, until: 3.3 },
    { kind: 'nature', text: ['Chiliad Mountain State Wilderness', 'Заповедник'], x: 2500, y: 0, zoom: 2 },
  ],
  streets: [['Alta St', 'Альта-стрит']],
  spots: [
    [0, -900, 0, 90, 2, 1],
    [0, -900, 100, 90, 2, 1],
    [0, -900, 1500, 90, 2, 1],
  ],
} as const;
const measure = (_font: string, text: string): number => text.length * 6;
const viewAt = (x: number, y: number, zoom: number): View => {
  return { x, y, zoom, scaleX: scaleAt(zoom), scaleY: scaleAt(zoom), width: 1200, height: 900 };
};

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** The network answers with these files, and 404 for any other address. */
function answerWith(files: Record<string, unknown>): string[] {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    return url in files ? Response.json(files[url]) : new Response('', { status: 404 });
  }) as typeof fetch;
  return asked;
}

async function languageOf(code: string, files: Record<string, unknown> = {}) {
  answerWith(files);
  return new LanguageChoice(new MapFiles('https://map/data/'), code, () => undefined).first;
}

test('the important name gets the place, and its own zooms decide when it shows', async () => {
  const names = namesOf(DATA, await languageOf('en'), measure);
  const shownAt = (zoom: number) =>
    [...chooseNames(names, viewAt(0, 0, zoom), () => false)].map(({ lines }) => lines.join(' '));

  // The city takes the place of the district that lies under it. The second spot of the street is too near to the first.
  assert.deepEqual(shownAt(2.1).slice(0, 2), ['Los Santos', 'Chiliad Mountain State Wilderness']);
  assert.equal(shownAt(2.1).filter((name) => name === 'Alta St').length, 1);
  assert.ok(shownAt(3.4).includes('Little Seoul') && !shownAt(3.4).includes('Los Santos'));
});

test('a long name breaks into lines', async () => {
  const names = namesOf(DATA, await languageOf('en'), measure);

  assert.deepEqual(names.find(({ kind }) => kind === 'nature')?.lines, ['Chiliad Mountain', 'State Wilderness']);
});

test('the first names are there at once, later ones fade, and one that goes leaves', async () => {
  const choice = new NameChoice(namesOf(DATA, await languageOf('en'), measure));
  choice.follow(viewAt(0, 0, 2.1), true);
  assert.equal(choice.isFading, false);
  const before = choice.shown.size;

  choice.follow(viewAt(4000, 7000, 5), true);
  assert.equal(choice.isFading, true);
  for (let ms = 0; ms < 400; ms += 16) choice.step(ms);
  assert.deepEqual([before > 0, choice.isFading, choice.shown.size], [true, false, 0]);
});

test('Russian is built in, and a language file fills the rest with English', async () => {
  const russian = await languageOf('ru');
  assert.equal(russian.nameOf(['Alta St', 'Альта-стрит']), 'Альта-стрит');
  assert.equal(russian.instructionOf('left', 'Альта-стрит'), 'Налево, Альта-стрит');

  const german = await languageOf('de', {
    'https://map/data/names.de.json': {
      turns: { left: 'Links', street: '{turn} auf {street}' },
      names: { 'Los Santos': 'Die Heiligen', 'Alta St': '' },
    },
  });
  assert.equal(german.nameOf(['Los Santos', 'Лос-Сантос']), 'Die Heiligen');
  assert.equal(german.nameOf(['Alta St', 'Альта-стрит']), 'Alta St');
  assert.equal(german.instructionOf('left', 'Alta $& St'), 'Links auf Alta $& St');
  assert.equal(german.instructionOf('right', ''), 'Turn right');
});

test('without its file the map speaks English and says which address failed', async (context) => {
  const errors = context.mock.method(console, 'error', () => undefined);
  const language = await languageOf('xx');

  assert.equal(language.instructionOf('left', ''), 'Turn left');
  assert.match(String(errors.mock.calls[0].arguments[0]), /https:\/\/map\/data\/names\.xx\.json: the answer is 404/);
});

test('of two choices the last one wins, also when its file is faster', async () => {
  answerWith({ 'https://map/data/names.de.json': {} });
  const changes: string[] = [];
  const choice = new LanguageChoice(new MapFiles('https://map/data/'), 'en', (language) =>
    changes.push(language.instructionOf('left', '')),
  );
  await choice.first;
  await Promise.all([choice.set('de'), choice.set('ru')]);

  assert.deepEqual(changes, ['Turn left', 'Налево']);
});

test('a file is read once for all maps, and again after a failure', async () => {
  const files = new MapFiles('https://map/data/');
  const asked = answerWith({});
  await assert.rejects(files.names(), /cannot load https:\/\/map\/data\/labels\.json: the answer is 404/);
  answerWith({ 'https://map/data/labels.json': { version: 2 } });
  await assert.rejects(files.names(), /cannot use https:\/\/map\/data\/labels\.json: the file has version 2/);
  const good = answerWith({ 'https://map/data/labels.json': { version: 1, ...DATA } });
  await Promise.all([files.names(), files.names()]);
  await files.names();

  assert.deepEqual([asked.length, good.length], [1, 1]);
  globalThis.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
  await assert.rejects(files.ground(), /cannot load https:\/\/map\/data\/ground\.bin: no answer/);
});
