import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { MapFiles } from '../src/data/files.ts';
import { RoadGraph } from '../src/routes/road-graph.ts';
import { NameChoice, chooseNames, growthOf, namesOf, postalNameOf } from '../src/names/choice.ts';
import { DEFAULT_LANGUAGE, LanguageChoice } from '../src/names/language.ts';
import { PostalCodes, findPostal, nearestPostal, plotText } from '../src/names/postals.ts';
import { scaleAt, type View } from '../src/view/view.ts';
import { ISLAND } from './support/stand-in.ts';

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
  assert.ok(shownAt(3.4).includes('LITTLE SEOUL') && !shownAt(3.4).includes('Los Santos'));
  // A near view holds only a few streets, and no name of a district.
  assert.deepEqual([shownAt(5.5), shownAt(6)], [['LITTLE SEOUL'], []]);
});

test('a district is in capitals, and its spaces count in its width', async () => {
  const [english, russian] = [await languageOf('en'), await languageOf('ru')].map((language) =>
    namesOf(DATA, language, measure).find(({ kind }) => kind === 'district'),
  );
  assert.deepEqual([english?.lines, russian?.lines], [['LITTLE SEOUL'], ['МАЛЕНЬКИЙ', 'СЕУЛ']]);
  assert.ok(english!.widthPx > 'LITTLE SEOUL'.length * (6 + 1));
});

test('the name of a street grows with the zoom, and never past its road', async () => {
  const sizeAt = (width: number, zoom: number): number => {
    const data = { ...DATA, spots: [[0, 0, 0, 0, 2, 3, width]] } as const;
    const name = namesOf(data, DEFAULT_LANGUAGE, measure).find(({ kind }) => kind === 'road')!;
    return 10.5 * growthOf(name, viewAt(0, 0, zoom));
  };
  assert.deepEqual(
    [3, 4.75].map((zoom) => sizeAt(25, zoom)),
    [10.5, 10.5],
  );
  assert.ok(Math.abs(sizeAt(25, 7) - 23.1) < 0.01 && sizeAt(25, 8) === sizeAt(25, 7));
  for (const width of [0, 5, 8, 12, 25]) {
    let last = 10.5;
    for (let zoom = 4.5; zoom <= 7; zoom += 0.05) {
      const size = sizeAt(width, zoom);
      assert.ok(size >= last && size < last * 1.05, 'no jump and no way back');
      assert.ok(size === 10.5 || size <= width * scaleAt(zoom), `${size} px on a road of ${width} m at zoom ${zoom}`);
      last = size;
    }
  }
});

test('a larger name takes more room', () => {
  const two = {
    ...DATA,
    places: [],
    streets: [
      ['Elm St', ''],
      ['Oak St', ''],
    ],
  } as const;
  const at = (zoom: number, apart: number): number => {
    const x = apart / scaleAt(zoom);
    const names = namesOf(
      {
        ...two,
        spots: [
          [0, 0, 0, 0, 2, 1],
          [1, x, 0, 0, 2, 1],
        ],
      },
      DEFAULT_LANGUAGE,
      measure,
    );
    return chooseNames(names, viewAt(0, 0, zoom), () => false).size;
  };
  assert.deepEqual([at(4, 60), at(7, 60), at(7, 110)], [2, 1, 2]);
});

test('the postal codes stand where the names leave room', () => {
  const codes = [postalNameOf(['8001', 0, 2], measure), postalNameOf(['8002', 300, 0], measure)];
  const names = [...namesOf(DATA, DEFAULT_LANGUAGE, measure), ...codes];
  const codesAt = (zoom: number): string[] =>
    [...chooseNames(names, viewAt(0, 0, zoom), () => false)]
      .filter(({ kind }) => kind === 'postal')
      .map(({ lines }) => lines[0]);

  // The name of the district stands on the first code until it goes.
  assert.deepEqual([codesAt(4.5), codesAt(5.5), codesAt(6)], [['8002'], ['8002'], ['8001', '8002']]);
});

test('far away some of the postal codes stand for all, with more room around them', () => {
  // A code each 150 metres: 49 pixels at zoom 4, and half of that with each step away.
  const codes = Array.from({ length: 21 }, (_, i) => postalNameOf([String(8000 + i), (i - 10) * 150, 0], measure));
  const countAt = (zoom: number): number => chooseNames(codes, viewAt(0, 0, zoom), () => false).size;
  assert.deepEqual([4, 3, 2].map(countAt), [21, 7, 4]);
});

test('the nearest postal code, the place of a code, and the text under the cursor', () => {
  const roads = new RoadGraph(ISLAND.roads);
  const textAt = (x: number, y: number): string => plotText(ISLAND.postals, roads, DEFAULT_LANGUAGE, { x, y });

  assert.deepEqual(nearestPostal(ISLAND.postals, roads, DEFAULT_LANGUAGE, { x: 0, y: -1550 }), {
    code: '102',
    at: { x: 0, y: -1450 },
    street: 'Second St',
    distance: 100,
  });
  assert.equal(nearestPostal([], roads, DEFAULT_LANGUAGE, { x: 0, y: 0 }), null);
  const placeOf = (code: string | number) => findPostal(ISLAND.postals, roads, DEFAULT_LANGUAGE, code);
  assert.deepEqual(placeOf('101'), { code: '101', at: { x: -450, y: -1450 }, street: 'First St' });
  assert.deepEqual([placeOf(101), placeOf('10'), placeOf('')], [placeOf('101'), null, null]);
  assert.deepEqual([textAt(-450, -1440), textAt(10, -1440)], ['101, First St', '102, Second St']);
  // A code without a street in reach, and the open sea.
  assert.equal(plotText([['104', 0, -1000]], roads, DEFAULT_LANGUAGE, { x: 0, y: -1000 }), '104');
  assert.equal(textAt(-450, -1800), '');
});

test('a map changes its own postal codes and not those of the other maps', async () => {
  const roads = new RoadGraph(ISLAND.roads);
  const files = { postals: async () => ISLAND.postals, roads: async () => roads } as unknown as MapFiles;
  const [own, other] = [0, 1].map(() => new PostalCodes(files, () => DEFAULT_LANGUAGE));
  const before = await own.list();
  assert.equal(await own.list(), before);

  own.set('LS-12', { x: 100, y: -500 });
  own.set('0101', { x: 200, y: -500 });
  own.set(102, { x: 300, y: -500 });
  own.set('103', null);
  own.set('104', { x: 400, y: -500 });
  assert.notEqual(await own.list(), before);
  assert.deepEqual((await own.find('LS-12'))?.at, { x: 100, y: -500 });
  assert.equal((await own.nearest({ x: 300, y: -500 }))?.code, '102');
  assert.equal(await own.find('103'), null);
  const found = async (text: string) => (await own.search(text)).map(({ code }) => code);
  assert.deepEqual(
    [await found('ls'), await found('10'), await found('0')],
    [['LS-12'], ['101', '102', '104'], ['0101']],
  );

  // A code that is the whole text comes first.
  own.set('1', { x: 0, y: -500 });
  assert.equal((await found('1'))[0], '1');
  // Without a place each code is as in the file again.
  for (const code of ['1', '0101', 'LS-12', 102, '103', '104']) own.set(code);
  assert.deepEqual(await own.list(), ISLAND.postals);
  assert.deepEqual(await other.list(), ISLAND.postals);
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
  answerWith({ 'https://map/data/postals.json': [['8001', 1]] });
  await assert.rejects(files.postals(), /postals\.json: this is not a file of postal codes/);
  const good = answerWith({ 'https://map/data/labels.json': { version: 1, ...DATA } });
  await Promise.all([files.names(), files.names()]);
  await files.names();

  assert.deepEqual([asked.length, good.length], [1, 1]);
  globalThis.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
  await assert.rejects(files.ground(), /cannot load https:\/\/map\/data\/ground\.bin: no answer/);
});
