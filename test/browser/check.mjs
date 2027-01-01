/**
 * Looks at the page of the resource, at the examples and at the map itself in a real browser:
 *
 *   npm run build
 *   RNK_MAP_CHROMIUM=<path to chrome.exe> npm run test:browser
 *
 * With a text behind the command only the checks with this text in their name run.
 *
 * It writes a picture of each page into the folder `pictures`. Without the map files it takes a small island of its own.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, hasData } from '../../scripts/data-files.mjs';
import { serve } from '../../scripts/serve.mjs';
import { iconSheet } from '../support/icon-sheet.mjs';
import { ISLAND } from '../support/stand-in.ts';
import { openBrowser, pause } from './browser.mjs';

const RESOURCE = 'https://cfx-nui-rnk-map/';
const GAME_PICTURES = 'https://nui-img';
const SHEET = iconSheet();
const PAGES = [
  ['resource', 'release/rnk-map/web/index.html'],
  ['plain', 'examples/plain/index.html'],
  ['leaflet', 'examples/leaflet/index.html'],
  // The built page takes the library from the address of the resource, as it does in the game.
  ['react', 'examples/react/dist/index.html'],
];
const pictures = join(ROOT, 'pictures');
mkdirSync(pictures, { recursive: true });

const STAND_IN = {
  'ground.bin': new Uint8Array(ISLAND.ground),
  'roads.bin': new Uint8Array(ISLAND.roads),
  'labels.json': JSON.stringify(ISLAND.names),
  'postals.json': JSON.stringify(ISLAND.postals),
};

/** The files of the resource at its address in the game, and the island in place of map files that are not there. */
function answerOf(url) {
  const { origin, pathname } = new URL(url);
  if (origin === GAME_PICTURES) return SHEET;
  const name = pathname.split('/').pop();
  if (pathname.includes('/island/') || (!hasData() && pathname.includes('/data/'))) return STAND_IN[name] ?? null;
  const folder = `${origin}/` === RESOURCE ? join(ROOT, 'release', 'rnk-map') : ROOT;
  const file = join(folder, pathname);
  return existsSync(file) ? readFileSync(file) : null;
}

const { address, stop } = await serve(8090);
const browser = await openBrowser();
await browser.intercept(
  [`${RESOURCE}*`, `${GAME_PICTURES}/*`, '*/island/*', ...(hasData() ? [] : ['*/data/*'])],
  answerOf,
);
let failures = 0;

/** Runs one check. A page that writes an error or a warning into the console fails it. */
async function check(name, run, faults = []) {
  if (process.argv[2] !== undefined && !name.includes(process.argv[2])) return;
  // The page before can still report a file that it did not get in time.
  await browser.goto('about:blank');
  browser.faults.length = 0;
  try {
    await Promise.race([run(), pause(20_000).then(() => Promise.reject(new Error('no end after 20 seconds')))]);
    // The browser names a file that it did not get a moment after the page knows it.
    for (let i = 0; i < 40 && browser.faults.length < faults.length; i += 1) await pause(50);
    assert.equal(browser.faults.length, faults.length, browser.faults.join('\n'));
    for (const fault of faults)
      assert.ok(
        browser.faults.some((text) => fault.test(text)),
        browser.faults.join('\n'),
      );
    console.log(`ok    ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL  ${name}\n      ${error.message.slice(0, 600)}`);
  }
}

const isDrawn = () => document.querySelector('.rnk-map-ground canvas') && document.querySelector('.rnk-map-name');

async function waitFor(condition, ...values) {
  for (let i = 0; i < 100; i += 1) {
    if (await browser.run(condition, ...values)) return;
    await pause(50);
  }
  throw new Error(`waited too long for ${condition}`);
}

/** Opens an empty page with a map in it: `map` is its map, and `seen` counts what it does. */
async function openMap(options = {}, { css = true, webgl = true } = {}) {
  await browser.goto(`${address}/`);
  await browser.run(
    async (mapOptions, hasCss, hasWebgl) => {
      window.seen = { contexts: [], draws: 0, frames: 0, clicks: [], markers: [], follow: [], progress: [] };
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...more) {
        if (type === 'webgl2' && !hasWebgl) return null;
        const context = getContext.call(this, type, ...more);
        if (type === 'webgl2') seen.contexts.push(context);
        return context;
      };
      const { clear } = WebGL2RenderingContext.prototype;
      WebGL2RenderingContext.prototype.clear = function (mask) {
        seen.draws += 1;
        return clear.call(this, mask);
      };
      const request = window.requestAnimationFrame;
      window.requestAnimationFrame = (run) => {
        seen.frames += 1;
        return request(run);
      };

      document.body.innerHTML = '<div id="map" style="position:absolute;inset:0"></div>';
      if (hasCss) {
        const style = document.createElement('link');
        style.rel = 'stylesheet';
        style.href = '/dist/rnk-map.css';
        await new Promise((resolve) => {
          style.onload = resolve;
          document.head.append(style);
        });
      }
      const { createMap } = await import('/dist/rnk-map.js');
      window.createMap = createMap;
      window.openMap = () => createMap(document.getElementById('map'), mapOptions);
      window.map = openMap();
      map.onClick((point) => seen.clicks.push(point));
      map.onMarkerClick((id) => seen.markers.push(id));
      map.onFollowChange((isFollowing) => seen.follow.push(isFollowing));
      map.onProgress((progress) => seen.progress.push(progress));
    },
    options,
    css,
    webgl,
  );
}

async function click(x, y) {
  await browser.mouse('mousePressed', x, y);
  await browser.mouse('mouseReleased', x, y, { buttons: 0 });
}

const move = (x, y, more = { button: 'none', buttons: 0 }) => browser.mouse('mouseMoved', x, y, more);

const type = (text) => browser.send('Input.insertText', { text });

async function pressKey(key, text) {
  await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, text });
  await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key });
}

/** What the label at the cursor says. One that is on its way out says nothing. */
const hoverText = () => document.querySelector('.rnk-map-hover-shown')?.innerText ?? '';

const readData = (name) => browser.run(async (path) => (await fetch(path)).json(), `/dist/data/${name}`);

const near = (value, wanted, by) => assert.ok(Math.abs(value - wanted) <= by, `${value} is not near ${wanted}`);

/** The first picture, markers, zones and the route come and go within this time. */
const FADED_MS = 400;

/** Waits until the map rests, and answers how many pictures of the ground it took. Each step of a fade is one of its own. */
async function drawsOf(act) {
  const before = await browser.run(() => seen.draws);
  await act();
  for (let [last, now] = [null, before]; now !== last;) {
    await pause(300);
    [last, now] = [now, await browser.run(() => seen.draws)];
  }
  return (await browser.run(() => seen.draws)) - before;
}

// The pages ---------------------------------------------------------------------------------------------------------------

for (const [name, path] of PAGES) {
  if (!existsSync(join(ROOT, path))) {
    console.log(`skip  ${name}: ${path} is not built`);
    continue;
  }
  for (const theme of ['dark', 'light']) {
    await check(`page ${name}, ${theme}`, async () => {
      await browser.goto(`${address}/${path}?theme=${theme}`);
      await waitFor(isDrawn);
      await pause(1200);
      writeFileSync(join(pictures, `${name}-${theme}.png`), await browser.picture());
    });
  }
}

await check('page of the FiveM example', async () => {
  await browser.goto(`${address}/examples/fivem/rnk-map-example/web/index.html`);
  await browser.run(() => {
    const send = (message) => window.postMessage(message);
    send({ action: 'show' });
    send({
      action: 'position',
      player: { x: -300, y: -1500, z: 10, heading: 270 },
      waypoint: { x: 480, y: -1100 },
    });
  });
  await waitFor(() => document.getElementById('turn').textContent !== '' && document.querySelector('canvas') !== null);
  await pause(1200);
  writeFileSync(join(pictures, 'fivem.png'), await browser.picture());
  await browser.run(() => window.postMessage({ action: 'hide' }));
  await waitFor(() => document.querySelector('canvas') === null);
});

await check('the card of a waypoint names its postal code, and does not when the codes are off', async () => {
  for (const [postals, wanted] of [
    ['hover', /, postal \d+$/],
    ['off', /\d min$/],
  ]) {
    await browser.goto(`${address}/release/rnk-map/web/index.html?postals=${postals}`);
    await waitFor(isDrawn);
    await click(700, 500);
    await waitFor(() => document.getElementById('rest').textContent.includes('min'));
    assert.match(await browser.run(() => document.getElementById('rest').textContent), wanted);
  }
});

await check('the search takes a postal code, goes there and sets the waypoint', async () => {
  const rows = () => [...document.querySelectorAll('#codes button')].map((row) => row.innerText);
  const isOpen = () => !document.getElementById('page').hidden;

  await browser.goto(`${address}/release/rnk-map/web/index.html`);
  await waitFor(isDrawn);
  const file = await readData('postals.json');
  const [code] = file[1];
  const start = code.slice(0, 1);
  const wanted = file.filter(([one]) => one.startsWith(start)).slice(0, 5);
  assert.equal(await browser.run(() => document.activeElement.tagName), 'BODY');
  await click(200, 78);
  assert.equal(await browser.run(() => document.activeElement.id), 'code');
  await type(start);
  await waitFor(() => document.querySelector('#codes button') !== null);
  const found = await browser.run(rows);
  assert.equal(found.length, wanted.length);
  for (const [i, [one]] of wanted.entries()) assert.match(found[i], new RegExp(`^${one}[^0-9]`));
  writeFileSync(join(pictures, 'search.png'), await browser.picture());

  // Escape empties the field, a wrong number says so, and Enter takes the first code.
  await pressKey('Escape');
  await waitFor(() => document.getElementById('codes').textContent === '');
  assert.deepEqual(await browser.run(() => document.getElementById('code').value), '');
  assert.ok(await browser.run(isOpen));
  await type('00');
  await waitFor(() => document.getElementById('nothing').innerText === 'Nothing found');
  await pressKey('Enter', '\r');
  await pressKey('Escape');
  await type(code);
  await pressKey('Enter', '\r');
  await waitFor((text) => document.getElementById('rest').textContent.endsWith(`postal ${text}`), code);
  assert.deepEqual(await browser.run(() => [document.activeElement.tagName, document.getElementById('code').value]), [
    'BODY',
    code,
  ]);
  await waitFor(() => getComputedStyle(document.getElementById('places')).visibility === 'hidden');

  // A row does the same. Then the field has no focus, so Escape closes the map.
  await click(200, 78);
  await type(start);
  await waitFor((count) => document.querySelectorAll('#codes button').length === count, wanted.length);
  await browser.run(() => document.querySelector('#codes button:last-child').click());
  await waitFor((text) => document.getElementById('rest').textContent.endsWith(`postal ${text}`), wanted.at(-1)[0]);
  await pressKey('Escape');
  await waitFor(() => document.getElementById('page').hidden);

  // With `ClickSetsWaypoint = false` the map only goes there and shows the code. Without codes and places there is no field.
  const message = {
    action: 'open',
    language: 'ru',
    theme: 'light',
    zoom: 5,
    player: { x: 215, y: -810 },
    waypoint: false,
    blips: [],
    markers: [],
    changedPostals: [{ code: 'LS-12', x: 250, y: -800 }],
  };
  await browser.run((data) => window.postMessage(data), { ...message, postals: 'hover', clickSetsWaypoint: false });
  await waitFor(isDrawn);
  assert.equal(await browser.run(() => document.getElementById('code').value), '');
  await click(200, 78);
  await type(code);
  await pressKey('Enter', '\r');
  await waitFor((text) => document.querySelector('.rnk-map-markers').textContent.includes(text), code);
  assert.ok(await browser.run(() => document.getElementById('card').hidden));
  await browser.run((data) => window.postMessage(data), { ...message, postals: 'off', clickSetsWaypoint: true });
  await waitFor(() => document.getElementById('search').hidden);
  assert.ok(await browser.run(() => document.getElementById('fold').hidden));
});

/** Opens the page of the resource as client.lua does: `places` are blips and markers. */
async function openPage(places, shown = places.length, options = {}) {
  await browser.goto(`${address}/release/rnk-map/web/index.html`);
  const message = { action: 'open', language: 'en', theme: 'dark', postals: 'hover', zoom: 4, clickSetsWaypoint: true };
  const player = { x: 0, y: -1500 };
  await browser.run((data) => window.postMessage((window.opening = data)), {
    ...message,
    player,
    waypoint: false,
    blips: places,
    markers: [],
    changedPostals: [],
    ...options,
  });
  await waitFor(isDrawn);
  await waitFor((count) => document.querySelectorAll('.rnk-map-marker').length === count, shown);
  await pause(FADED_MS);
}

/** The colours of the screen at some places, as `[red, green, blue]`. A picture of another address cannot be read in the page. */
async function coloursAt(points) {
  return browser.run(
    async (picture, places) => {
      const image = new Image();
      image.src = `data:image/png;base64,${picture}`;
      await image.decode();
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
      context.drawImage(image, 0, 0);
      return places.map(([x, y]) => [...context.getImageData(x, y, 1, 1).data].slice(0, 3));
    },
    (await browser.picture()).toString('base64'),
    points,
  );
}

const zoomOfBox = () => document.querySelector('.rnk-map-box').dataset.zoom;

/** The postal codes are a part of the picture, so the checks give them a colour that is nowhere else. */
const CODE_COLOUR = '#f0f';

/** Opens a map that shows its postal codes in this colour. */
async function openCodes(options) {
  await openMap({ zoom: 6, postals: 'always', ...options });
  await browser.run(async (colour) => {
    await map.ready;
    document.getElementById('map').style.setProperty('--rnk-map-name-postal', colour);
    map.setTheme('dark');
  }, CODE_COLOUR);
  await pause(900);
}

/** The letters of the postal codes in a part of the screen: their middle, and how much of the colour is there. */
async function codesIn(left = 0, top = 0, width = 1280, height = 720) {
  const picture = (await browser.picture()).toString('base64');
  return browser.run(
    async (picture, left, top, width, height) => {
      const image = new Image();
      image.src = `data:image/png;base64,${picture}`;
      await image.decode();
      const context = new OffscreenCanvas(width, height).getContext('2d');
      context.drawImage(image, -left, -top);
      const { data } = context.getImageData(0, 0, width, height);
      const places = [];
      let colour = 0;
      for (let i = 0; i < data.length; i += 4) {
        const more = data[i] - data[i + 1];
        if (more < 90) continue;
        places.push(left + ((i / 4) % width) + 0.5);
        colour += more;
      }
      return { middle: (Math.min(...places) + Math.max(...places)) / 2, colour };
    },
    picture,
    left,
    top,
    width,
    height,
  );
}

// The page is 1152 x 648 pixels in the middle of the screen, so its middle is that of the screen.
const SHOP = { id: 'blip:1', x: 304, y: -1500, sprite: 52, color: 2, label: '24/7', category: 'shops' };
const GANG = {
  id: 'marker:gangs:1',
  x: -304,
  y: -1500,
  sprite: 1,
  color: 0x0080ffff,
  label: 'Gang',
  category: 'Gangs',
};

await check('a blip has the icon of the game in its colour, and one without an icon is a dot', async () => {
  await openPage([SHOP, GANG]);
  const [shop, edge, dot, dotEdge] = await coloursAt([
    [740, 360],
    [740 + 9, 360],
    [540, 360],
    [540 + 8, 360],
  ]);
  shop.forEach((value, i) => near(value, [0x71, 0xcb, 0x71][i], 8));
  assert.ok(Math.max(...edge) < 40, `the edge is ${edge}`);
  dot.forEach((value, i) => near(value, [0x00, 0x80, 0xff][i], 8));
  assert.ok(Math.max(...dotEdge) < 110, `the edge of the dot is ${dotEdge}`);
  await move(740, 360);
  assert.equal(await browser.run(hoverText), '');
  assert.equal(
    await browser.run(() => document.querySelector('.rnk-map-marker:hover .rnk-map-label').textContent),
    '24/7',
  );
});

await check('a blip has the scale that its script gave it, and a small one is easy to hit', async () => {
  const small = { ...SHOP, id: 'blip:2', x: -304, scale: 0.5 };
  const width = () => document.querySelector("[data-id='blip:2'] .icon").getBoundingClientRect().width;
  await openPage([SHOP, small]);
  assert.equal(await browser.run(width), 14);
  // The picture ends 7 pixels from its middle.
  await move(540 - 9, 360);
  assert.equal(await browser.run(() => document.querySelector('.rnk-map-marker:hover')?.dataset.id), 'blip:2');
  await browser.run((data) => window.postMessage(data), {
    action: 'markers',
    set: [{ ...small, scale: 1.5 }],
    remove: [],
  });
  await waitFor(() => document.querySelector("[data-id='blip:2'] .icon").getBoundingClientRect().width === 42);
});

await check('the icons are smaller when the map is far, and stay on their place', async () => {
  await openPage([SHOP, GANG]);
  // The width of each icon, and how far its middle is from its place.
  const icons = () =>
    [...document.querySelectorAll('.rnk-map-marker .icon')].map((icon) => {
      const [box, place] = [icon, icon.closest('.rnk-map-marker')].map((element) => element.getBoundingClientRect());
      return [box.width, box.left + box.width / 2 - place.left, box.top + box.height / 2 - place.top].join(' ');
    });
  assert.deepEqual(await browser.run(icons), ['28 0 0', '28 0 0']);
  for (const [zoom, size] of [
    ['3', 22],
    ['2', 18],
  ]) {
    // Turns the wheel until the map is there.
    for (let i = 0; i < 20 && (await browser.run(zoomOfBox)) !== zoom; i++) {
      await browser.mouse('mouseWheel', 640, 360, { deltaX: 0, deltaY: 60, button: 'none', buttons: 0 });
      await pause(200);
    }
    assert.deepEqual(await browser.run(icons), [`${size} 0 0`, `${size} 0 0`]);
  }
});

/** Clicks into the middle of the first element on the page that fits and whose text starts with `text`. */
async function press(selector, text = '') {
  // A row can still be on its way.
  await waitFor(() => document.getAnimations().length === 0);
  const place = await browser.run(
    (one, start) => {
      const isIt = (element) => element.offsetParent !== null && element.textContent.trim().startsWith(start);
      const { left, top, width, height } = [...document.querySelectorAll(one)].find(isIt).getBoundingClientRect();
      return [left + width / 2, top + height / 2];
    },
    selector,
    text,
  );
  await click(...place);
}

await check('a click on a blip sets the waypoint on it, and the card names it', async () => {
  await openPage([SHOP, { ...GANG, zone: { radius: 90 } }], 1);
  const setWaypoint = ({ x, y }) =>
    browser.run((waypoint) => window.postMessage({ action: 'waypoint', waypoint }), { x, y });
  const cardEndsWith = (end) =>
    waitFor((text) => new RegExp(`${text}$`).test(document.getElementById('rest').textContent), end);
  const noName = ' min(, postal \\d+)?';
  await click(740, 360);
  await cardEndsWith(', 24/7');

  // It does not name a zone, and no place that the player has turned off.
  await setWaypoint(GANG);
  await cardEndsWith(noName);
  await click(740, 360);
  await cardEndsWith(', 24/7');
  await press('#fold');
  await press('[aria-label="Shops"]');
  await setWaypoint(SHOP);
  await cardEndsWith(noName);
  await browser.run(() => localStorage.clear());
});

/** The rows of the list, each as its name, its number and whether its places show. An empty list: it is closed. */
const rowsOfList = () =>
  [...document.querySelectorAll('#places .row')]
    .filter((row) => row.offsetParent !== null && getComputedStyle(row).visibility === 'visible')
    .map(
      (row) =>
        `${row.querySelector('.name').textContent} ${row.querySelector('.number').textContent} ${row.dataset.on}`,
    );

/** Waits until the map has the markers with these ids, and no others. */
const showsMarkers = (...ids) =>
  waitFor((wanted) => {
    const shown = [...document.querySelectorAll('.rnk-map-marker')].map(({ dataset }) => dataset.id);
    return shown.sort().join() === wanted;
  }, ids.join());

const SHOP_2 = { ...SHOP, id: 'blip:2', x: -800 };
const SHOP_3 = { ...SHOP, id: 'blip:3', x: 0, y: -2500 };
const GUNS = { ...SHOP, id: 'blip:4', x: 0, y: -1000, sprite: 110, color: 1, label: 'Guns' };

await check('the list counts the places by category and type and hides them, also the next time', async () => {
  await openPage([SHOP, SHOP_2, GUNS, GANG]);
  assert.deepEqual(await browser.run(rowsOfList), []);
  await press('#fold');
  assert.deepEqual(await browser.run(rowsOfList), ['All places 4 true', 'Gangs 1 true', 'Shops 3 true']);
  await press('.category .main', 'Shops');
  await press('[aria-label="24/7"]');
  const some = ['All places 4 mixed', 'Gangs 1 true', 'Shops 3 mixed', '24/7 2 false', 'Guns 1 true'];
  assert.deepEqual(await browser.run(rowsOfList), some);
  await showsMarkers('blip:4', 'marker:gangs:1');

  // A blip that comes later into a hidden type stays hidden, and one that goes leaves the list.
  await browser.run((data) => window.postMessage(data), { action: 'markers', set: [SHOP_3], remove: [GANG.id] });
  await waitFor(() => document.querySelector('#all .number').textContent === '4');
  assert.deepEqual(await browser.run(rowsOfList), [
    'All places 4 mixed',
    'Shops 4 mixed',
    '24/7 3 false',
    'Guns 1 true',
  ]);
  await showsMarkers('blip:4');

  // The next time the map opens it is the same, and a category or all places have one switch.
  await openPage([SHOP, SHOP_2, GUNS, GANG], 2);
  await press('#fold');
  await press('.category .main', 'Shops');
  assert.deepEqual(await browser.run(rowsOfList), some);
  await press('[aria-label="Shops"]');
  await showsMarkers('blip:1', 'blip:2', 'blip:4', 'marker:gangs:1');
  await press('[aria-label="Shops"]');
  await showsMarkers('marker:gangs:1');
  await press('#all');
  await showsMarkers('blip:1', 'blip:2', 'blip:4', 'marker:gangs:1');
  await press('#all');
  assert.deepEqual(await browser.run(rowsOfList), [
    'All places 4 false',
    'Gangs 1 false',
    'Shops 3 false',
    '24/7 2 false',
    'Guns 1 false',
  ]);
  await openPage([SHOP, GANG], 0);
  await browser.run(() => localStorage.clear());
});

/** The place that the list has chosen: its id, which one of its type it is, and whether it stands in the middle of the map. */
const chosenPlace = () => {
  const mark = document.querySelector('[data-id="visit"]');
  if (mark === null) return null;
  const isBelow = (one) => one !== mark && one.style.transform === mark.style.transform;
  const { left, top } = mark.getBoundingClientRect();
  const isInMiddle = Math.hypot(left - innerWidth / 2, top - innerHeight / 2) < 2;
  const step = [...document.querySelectorAll('.steps')].find((steps) => steps.offsetParent !== null);
  return [
    [...document.querySelectorAll('.rnk-map-marker')].find(isBelow)?.dataset.id,
    step?.innerText.trim() ?? '',
    isInMiddle,
  ].join(' ');
};
const goesTo = (wanted) => waitFor(`(wanted) => (${chosenPlace})() === wanted`, wanted);

await check('the list brings the map to the nearest place of a type, and then to the next ones', async () => {
  await openPage([SHOP_2, SHOP, SHOP_3, GUNS, GANG]);
  await press('#fold');
  await press('.category .main', 'Shops');
  await press('.type .main', '24/7');
  await goesTo('blip:1 1/3 true');
  assert.equal(await browser.run(() => document.querySelector('[data-id="visit"]').innerText), '24/7');
  writeFileSync(join(pictures, 'list.png'), await browser.picture());
  await press('.type .main', '24/7');
  await goesTo('blip:2 2/3 true');
  await press('.next');
  await goesTo('blip:3 3/3 true');
  await press('.next');
  await goesTo('blip:1 1/3 true');
  await press('.back');
  await goesTo('blip:3 3/3 true');

  // A type that the player has turned off shows again, and one with a single place has no steps.
  await press('[aria-label="Guns"]');
  await press('.type .main', 'Guns');
  await goesTo('blip:4  true');
  assert.equal(
    await browser.run(() => document.querySelector('[aria-label="Guns"]').getAttribute('aria-checked')),
    'true',
  );

  // The mark goes with its place, and a click on it does what a click on the place does.
  await browser.run((data) => window.postMessage(data), { action: 'markers', set: [{ ...GUNS, x: 30 }], remove: [] });
  await goesTo('blip:4  false');
  await browser.run((data) => window.postMessage(data), { action: 'markers', set: [GUNS], remove: [] });
  await goesTo('blip:4  true');
  await click(640, 360);
  await waitFor(() => document.getElementById('rest').textContent.endsWith('Guns'));
  assert.equal(await browser.run(chosenPlace), null);

  // A click on the map takes the mark away, and so does the end of the place.
  await press('.type .main', 'Guns');
  await goesTo('blip:4  true');
  await click(900, 500);
  assert.equal(await browser.run(chosenPlace), null);
  await press('.type .main', 'Guns');
  await goesTo('blip:4  true');
  await browser.run((data) => window.postMessage(data), { action: 'markers', set: [], remove: ['blip:4'] });
  await waitFor(() => document.querySelector('[data-id="visit"]') === null);
  await browser.run(() => localStorage.clear());
});

await check('the search finds the types of places, and Enter goes to the first one', async () => {
  await openPage([SHOP, SHOP_2, GUNS, { ...GANG, label: 'The Guards' }, { ...SHOP, id: 'blip:5', label: 'Legume' }]);
  const found = () => [...document.querySelectorAll('#categories .text')].map(({ innerText }) => innerText);
  await click(200, 78);
  await type('gu');
  // The start of the name comes first, then the start of a word, then the rest.
  await waitFor(() => document.querySelectorAll('#categories .text').length === 3);
  assert.deepEqual(await browser.run(found), ['Guns\nShops', 'The Guards\nGangs', 'Legume\nShops']);
  writeFileSync(join(pictures, 'search-places.png'), await browser.picture());
  await pressKey('Enter', '\r');
  await goesTo('blip:4  true');

  // The name of a category finds all its types, and without a text the categories are back.
  await pressKey('Escape');
  await type('SHOP');
  await waitFor(() => document.querySelectorAll('#categories .text').length === 3);
  assert.deepEqual(await browser.run(found), ['24/7\nShops', 'Guns\nShops', 'Legume\nShops']);
  await press('#empty');
  await waitFor(() => document.querySelectorAll('#categories .category').length === 2);

  // At most 50 types come, and the first one is in view, also when the list was scrolled down.
  await openPage(Array.from({ length: 60 }, (_, i) => ({ ...SHOP, id: `blip:${i}`, category: `Group ${i}` })));
  await press('#fold');
  const scrolled = () => document.getElementById('places').scrollTop;
  await browser.run(() => document.getElementById('places').scrollTo(0, 200));
  assert.equal(await browser.run(scrolled), 200);
  await click(200, 78);
  await type('24');
  await waitFor(() => document.querySelectorAll('#categories .text').length === 50);
  assert.equal(await browser.run(scrolled), 0);
});

await check('the arrow keys go through the list, open a category and go from place to place', async () => {
  await openPage([SHOP, SHOP_2, GUNS, GANG]);
  await press('#fold');
  await click(200, 78);
  const focused = () => document.activeElement.textContent.trim().split(/\s/)[0];
  const after = async (...keys) => {
    for (const key of keys) await pressKey(key);
    return browser.run(focused);
  };
  assert.equal(await after('ArrowDown'), 'All');
  assert.equal(await after('ArrowDown', 'ArrowDown'), 'Shops');
  assert.equal(await after('ArrowRight', 'ArrowDown'), '24/7');
  await after('ArrowRight');
  await goesTo('blip:1 1/2 true');
  await after('ArrowRight');
  await goesTo('blip:2 2/2 true');
  await after('ArrowLeft');
  await goesTo('blip:1 1/2 true');
  assert.equal(await after('ArrowUp'), 'Shops');
  await after('ArrowLeft');
  await waitFor(() => document.querySelector('.type') === null);
  assert.equal((await browser.run(rowsOfList)).length, 3);
});

let films = 0;

/** The different answers of `read`, frame by frame: while `act` runs, and for half a second after it. */
async function film(read, act) {
  films += 1;
  const name = `film${films}`;
  await browser.run(`() => {
    const seen = (window.${name} = []);
    const look = () => {
      const now = (${read})();
      if (now !== seen.at(-1)) seen.push(now);
      if (window.${name} === seen) requestAnimationFrame(look);
    };
    look();
  }`);
  await act();
  await pause(500);
  return browser.run((name) => {
    const seen = window[name];
    window[name] = null;
    return seen;
  }, name);
}

/** Checks that something went from one number to another one in many small steps. */
function isSmooth(seen, from, to) {
  assert.deepEqual([seen[0], seen.at(-1)], [from, to]);
  assert.ok(seen.length > 5, `only ${seen}`);
}

/** For `film`: how much of an element there is to see. -1: it is not in the page. */
const opacityOf = (selector) => `() => {
  const element = document.querySelector('${selector}');
  return element === null ? -1 : Number(getComputedStyle(element).opacity);
}`;

await check('the page fades when it closes, and one that opens again on the way is all there', async () => {
  await openPage([SHOP]);
  const opacity = `() => document.getElementById('page').hidden ? 0 : (${opacityOf('#page')})()`;
  isSmooth(await film(opacity, () => pressKey('Escape')), 1, 0);
  assert.ok(
    await browser.run(() => document.getElementById('page').hidden && document.querySelector('.rnk-map') === null),
  );

  await openPage([SHOP]);
  await browser.run(async () => {
    window.postMessage({ action: 'close' });
    await new Promise((resolve) => setTimeout(resolve, 60));
    window.postMessage(window.opening);
  });
  await pause(200);
  await waitFor(isDrawn);
  await pause(FADED_MS);
  const isThere = `() => !document.getElementById('page').hidden && document.querySelectorAll('.rnk-map-marker').length`;
  assert.deepEqual([await browser.run(isThere), await film(opacityOf('#page'), () => pause(0))], [1, [1]]);
});

await check('the list, the card of the route and the names come and go smoothly', async () => {
  await openPage([SHOP, SHOP_2, GUNS, GANG]);
  isSmooth(await film(opacityOf('#places'), () => press('#fold')), 0, 1);
  isSmooth(await film(opacityOf('#places'), () => press('#fold')), 1, 0);

  // A search that ends keeps its rows until the list has gone.
  const look = () => {
    const { visibility } = getComputedStyle(document.getElementById('places'));
    return `${visibility} ${document.querySelectorAll('#places .row:not([hidden])').length}`;
  };
  await click(200, 78);
  await type('gu');
  await waitFor(() => document.querySelectorAll('#categories .type').length === 1);
  const rows = await film(look, () => pressKey('Escape'));
  assert.equal(rows.at(-1), 'hidden 3');
  assert.deepEqual(
    rows.filter((one) => one.startsWith('visible')),
    ['visible 1'],
  );

  // Another waypoint only changes the text of the card, and it has a pin of its own.
  isSmooth(await film(opacityOf('#card'), () => click(900, 500)), 0, 1);
  const pins = `() => document.querySelectorAll('.rnk-map-pin').length`;
  const count = await film(pins, async () => {
    assert.deepEqual(await film(opacityOf('#card'), () => click(700, 250)), [1]);
  });
  assert.deepEqual(count, [1, 2, 1]);
  isSmooth(await film(opacityOf('#card'), () => press('#clear')), 1, 0);

  const name = opacityOf('[data-id="blip:1"] .rnk-map-label');
  isSmooth(await film(name, () => move(740, 360)), 0, 1);
  isSmooth(await film(name, () => move(900, 500)), 1, 0);
  isSmooth(await film(opacityOf('.rnk-map-hover'), () => move(740, 360)), 1, 0);
});

await check('a category slides open and shut, and its row covers the list up to the top edge', async () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ ...SHOP, id: `blip:${i}`, label: `Shop ${i}` }));
  await openPage([...many, { ...SHOP_2, id: 'blip:30', label: 'Shop 1' }, GANG]);
  await press('#fold');
  const height = () => document.querySelector('.category [aria-label="Shops"]').closest('section').offsetHeight;
  const turn = () => browser.run(() => document.querySelector('[aria-label="Shops"] + .main').click());
  const count = () => document.querySelectorAll('.type').length;
  const opened = await film(height, turn);
  isSmooth(opened, 44, 44 + 30 * 48 + 4);
  assert.equal(await browser.run(count), 30);

  // Rows go by under the row of the category, and nothing of them comes out above it.
  await browser.run(() => document.getElementById('places').scrollBy(0, 400));
  const top = () => {
    const { left, top: edge, width } = document.getElementById('places').getBoundingClientRect();
    return document
      .elementFromPoint(left + width / 2, edge + 2)
      .closest('.category')
      ?.querySelector('.name').textContent;
  };
  assert.equal(await browser.run(top), 'Shops');
  // It closes from where the player has scrolled to: the first row that shows stays the same.
  const first = () => {
    const { left, top: edge } = document.getElementById('places').getBoundingClientRect();
    return document
      .elementFromPoint(left + 100, edge + 60)
      ?.closest('.type')
      ?.querySelector('.name').textContent;
  };
  const before = await browser.run(first);
  await turn();
  assert.equal(await browser.run(first), before);
  await waitFor(() => document.querySelector('.type') === null);
  assert.equal(await browser.run(height), 44);

  // A double click opens it once.
  await turn();
  await turn();

  // The buttons of the steps keep away from the number between them, and a long list from the card of the route.
  await press('.type .main', 'Shop 1');
  const room = await browser.run(() => {
    const [back, number, next] = ['.back', '.at', '.next'].map((one) => {
      return document.querySelector(`[data-steps] ${one}`).getBoundingClientRect();
    });
    return [number.left - back.right, next.left - number.right];
  });
  assert.ok(Math.min(...room) >= 4, `the buttons are ${room} pixels from the number`);
  await click(900, 500);
  await waitFor(() => !document.getElementById('card').hidden && document.getAnimations().length === 0);
  const gap = await browser.run(() => {
    const [list, card] = ['places', 'card'].map((id) => document.getElementById(id).getBoundingClientRect());
    return card.top - list.bottom;
  });
  near(gap, 8, 0.5);
});

await check('the name of a place at the right edge of the map stands on the left of its picture', async () => {
  // The page ends at 1216 pixels: 576 from its middle.
  const place = (right) => ({ ...SHOP, label: 'A long name', x: right * 3.037, y: -1900 });
  await openPage([
    { ...place(300), id: 'blip:1' },
    { ...place(550), id: 'blip:2' },
  ]);
  const sideOf = async (right) => {
    await move(640 + right, 492);
    return browser.run(() => {
      const [picture, name] = ['.icon', '.rnk-map-label'].map((part) => {
        return document.querySelector(`.rnk-map-marker:hover ${part}`).getBoundingClientRect();
      });
      // The ground of the name lies under the picture.
      if (name.left > picture.left || name.right < picture.right || name.right > innerWidth * 0.95) return 'wrong';
      return picture.left - name.left < name.right - picture.right ? 'right' : 'left';
    });
  };
  assert.deepEqual([await sideOf(300), await sideOf(550), await sideOf(300)], ['right', 'left', 'right']);
});

await check('without postal codes the field finds places only, and without places it finds codes only', async () => {
  const look = () => {
    const isThere = (id) => document.getElementById(id).offsetParent !== null;
    return [document.getElementById('code').placeholder, isThere('fold')];
  };
  await openPage([SHOP]);
  assert.deepEqual(await browser.run(look), ['Place or postal code', true]);
  await openPage([SHOP], 1, { postals: 'off' });
  assert.deepEqual(await browser.run(look), ['Find a place', true]);
  await click(200, 78);
  await type('24');
  await waitFor(() => document.querySelector('#categories .type') !== null);
  await openPage([]);
  assert.deepEqual(await browser.run(look), ['Postal code', false]);
  await click(200, 78);
  await type('00');
  await waitFor(() => document.getElementById('nothing').innerText === 'No such code');
});

await check('the page shows the zones of the game and of other resources, and hides them by category', async () => {
  const zone = (id, x, color, label, shape) => {
    return { id, x, y: -1500, color, label, category: 'areas', zone: { ...shape, opacity: 1 } };
  };
  const zones = [
    // A number of the game, a colour with its own opacity and a text of CSS.
    zone('blip:2', -304, 1, 'Circle', { radius: 90 }),
    zone('blip:3', 0, 0x0080ffff, undefined, { width: 300, height: 60, heading: 90 }),
    zone('zone:jobs:a', 304, '#00ff00', 'Shape', {
      points: [
        [204, -1400],
        [304, -1480],
        [404, -1400],
        [304, -1600],
      ],
    }),
  ];
  const places = [
    [540, 360],
    [640, 320],
    [740, 370],
  ];
  const outside = [
    [540, 325],
    [680, 360],
    [740, 345],
  ];
  const colours = [
    [224, 50, 50],
    [0, 128, 255],
    [0, 255, 0],
  ];
  const look = async (shown) => {
    await pause(FADED_MS);
    const found = await coloursAt([...places, ...outside]);
    found.forEach((colour, i) => {
      const isZone = i < 3 && shown[i];
      const isNear = Math.max(...colour.map((value, k) => Math.abs(value - colours[i % 3][k]))) < 4;
      assert.equal(isNear, isZone, `place ${i} is ${colour}`);
    });
  };
  await openPage([{ ...SHOP, x: 900 }, ...zones], 1);
  await browser.run(() =>
    document.head.insertAdjacentHTML('beforeend', '<style>.rnk-map-names { display: none }</style>'),
  );
  await move(640, 20);
  await look([true, true, true]);
  assert.equal(await browser.run(() => document.querySelector('#all .number').textContent), '4');
  await move(740, 370);
  assert.match(await browser.run(hoverText), /^Shape/);
  await move(640, 320);
  assert.doesNotMatch(await browser.run(hoverText), /undefined|null/);
  writeFileSync(join(pictures, 'page-zones.png'), await browser.picture());

  const turnAreas = () => browser.run(() => document.querySelector('[aria-label="Areas"]').click());
  await turnAreas();
  await look([false, false, false]);
  await turnAreas();
  await look([true, true, true]);

  // The game gives the number of a circle that is gone to a blip with an icon, and the other way round.
  const send = (message) => browser.run((data) => window.postMessage(data), { action: 'markers', ...message });
  await send({ set: [{ ...zones[1], id: 'blip:2', zone: undefined, sprite: 52 }], remove: ['zone:jobs:a'] });
  await look([false, true, false]);
  assert.equal(await browser.run(() => document.querySelectorAll('.rnk-map-marker').length), 2);
  await send({ set: [zones[0], zones[2]], remove: ['blip:3'] });
  await look([true, false, true]);
  assert.equal(await browser.run(() => document.querySelectorAll('.rnk-map-marker').length), 1);
});

await check('the page of the resource tells client.lua that it listens, and asks again without an answer', async () => {
  await browser.goto(`${address}/`);
  const asked = await browser.run(async () => {
    const calls = [];
    const realFetch = window.fetch;
    window.GetParentResourceName = () => 'rnk-map';
    window.fetch = (url, ...more) => {
      if (!String(url).startsWith('https://rnk-map/')) return realFetch(url, ...more);
      calls.push(url);
      // At first client.lua does not run yet.
      return calls.length < 3 ? Promise.reject(new TypeError('no answer')) : Promise.resolve(new Response('"ok"'));
    };
    document.body.innerHTML = await (await realFetch('/release/rnk-map/web/index.html')).text();
    await import('/release/rnk-map/web/page.js');
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return calls;
  });
  assert.deepEqual(asked, Array(3).fill('https://rnk-map/ready'));
  // This page has another folder, so the two style sheets of the page are not there.
  browser.faults.length = 0;
});

// The map -----------------------------------------------------------------------------------------------------------------

const START = { center: { x: 0, y: -1500 }, zoom: 4 };

await check('nothing is drawn while the map rests', async () => {
  await openMap(START);
  await browser.run(() => map.ready);
  await browser.run(() => {
    map.setPlayer({ x: 0, y: -1500, heading: 10 });
    map.setMarker('a', { x: 100, y: -1500, label: 'A' });
  });
  await pause(1500);
  const count = () => browser.run(() => [seen.draws, seen.frames]);
  const before = await count();
  await pause(1500);
  assert.ok(before[0] > 0);
  assert.deepEqual(await count(), before);
});

await check('twenty openings and closings leave no context and no element', async () => {
  await openMap(START);
  const left = await browser.run(async () => {
    for (let i = 0; i < 20; i += 1) {
      await map.ready;
      map.destroy();
      map = openMap();
    }
    await map.ready;
    map.destroy();
    const box = document.getElementById('map');
    return [seen.contexts.length, seen.contexts.filter((context) => !context.isContextLost()).length, box.outerHTML];
  });
  assert.deepEqual(left, [21, 0, '<div id="map" style="position:absolute;inset:0" class=""></div>']);
});

await check('a map can be destroyed before it is ready, and twice', async () => {
  await openMap(START);
  const contexts = await browser.run(async () => {
    map.destroy();
    map.destroy();
    await map.ready;
    // Every call after the end is allowed.
    map.setTheme('light');
    map.setPlayer({ x: 1, y: 2 });
    map.setMarker('a', { x: 1, y: 2 });
    map.setFollow(true);
    map.setView({ x: 0, y: 0 }, 5);
    await new Promise((resolve) => setTimeout(resolve, 500));
    return seen.contexts.length;
  });
  assert.equal(contexts, 0);
});

await check('a click gives the place under the cursor, and a marker its id', async () => {
  await openMap(START);
  await browser.run(() => map.ready);
  await click(640 + 100, 360 - 50);
  await browser.run(() => map.setMarker('garage', { x: 0, y: -1500 }));
  await pause(100);
  // The pin stands over its point.
  await click(640, 360 - 20);
  const { clicks, markers } = await browser.run(() => seen);
  assert.equal(clicks.length, 1);
  near(clicks[0].x, 304, 1);
  near(clicks[0].y, -1348, 1);
  assert.deepEqual(markers, ['garage']);
});

await check('the first picture comes smoothly: the ground, the names and the markers', async () => {
  await openMap(START);
  await browser.run(() => map.ready);
  await pause(FADED_MS);
  for (const part of ['.rnk-map-ground canvas', '.rnk-map-sheet', '.rnk-map-markers']) {
    const seen = await film(opacityOf(part), () =>
      browser.run(async () => {
        map.destroy();
        window.map = openMap();
        map.setMarker('shop', { x: 0, y: -1500 });
        await map.ready;
      }),
    );
    // The last map, no map, and the new one.
    assert.deepEqual(seen.slice(0, 2), [1, -1]);
    isSmooth(seen.slice(2), 0, 1);
  }
});

await check('a marker grows when it comes and shrinks when it goes, alone and with a hundred others', async () => {
  await openMap(START);
  await browser.run(async () => {
    await map.ready;
    map.setMarker('stays', { x: 300, y: -1500 });
    window.change = (count, isThere) => {
      for (let i = 0; i < count; i += 1) map.setMarker(`${i}`, isThere ? { x: i * 10 - 500, y: -1700 } : null);
    };
  });
  await pause(FADED_MS);
  // A marker that goes has no id any more, so the film keeps its element. The sheet around it can fade in its place.
  const look = `() => {
    const root = (window.first = document.querySelector('[data-id="0"]') ?? window.first);
    if (!root?.isConnected) return 0;
    const [body, sheet] = [root.firstElementChild, root.parentElement].map((element) => getComputedStyle(element).opacity);
    return body * sheet;
  }`;
  const width = `() => document.querySelector('[data-id="0"]')?.firstElementChild.getBoundingClientRect().width ?? 0`;
  const stays = `() => {
    const root = document.querySelector('[data-id="stays"]');
    return getComputedStyle(root.firstElementChild).opacity * getComputedStyle(root.parentElement).opacity;
  }`;
  for (const count of [1, 100]) {
    for (const isThere of [true, false]) {
      const act = () => browser.run((...values) => change(...values), count, isThere);
      const seen = await film(stays, async () => isSmooth(await film(look, act), isThere ? 0 : 1, isThere ? 1 : 0));
      assert.deepEqual(seen, [1]);
      assert.equal(
        await browser.run(() => document.querySelectorAll('.rnk-map-marker').length),
        isThere ? count + 1 : 1,
      );
    }
  }
  const sizes = await film(width, () => browser.run(() => change(1, true)));
  assert.ok(sizes.length > 5 && Math.min(...sizes.slice(1)) < 0.8 * sizes.at(-1), `the widths are ${sizes}`);

  // One that goes and comes before the next picture stays as it is.
  const again = await film(stays, () =>
    browser.run(() => {
      const root = document.querySelector('[data-id="stays"]');
      map.setMarker('stays', null);
      map.setMarker('stays', { x: 320, y: -1500 });
      if (document.querySelector('[data-id="stays"]') !== root) throw new Error('another element');
    }),
  );
  assert.deepEqual(again, [1]);

  // For a player who wants no motion they come and go at once.
  const setMotion = (value) =>
    browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
  await setMotion('reduce');
  try {
    assert.deepEqual(await film(look, () => browser.run(() => change(1, false))), [1, 0]);
    assert.deepEqual(await film(look, () => browser.run(() => change(1, true))), [0, 1]);
  } finally {
    await setMotion('');
  }
});

await check('a label can come under the cursor only, in place of the postal code', async () => {
  await openMap({ ...START, postals: 'hover' });
  await browser.run(() => map.ready);
  const label = () => {
    const element = document.querySelector('.rnk-map-label');
    return getComputedStyle(element).visibility === 'hidden' ? '' : element.textContent;
  };
  await browser.run(() => map.setMarker('shop', { x: 0, y: -1500, label: 'Shop', labelMode: 'hover' }));
  await waitFor(() => document.querySelector('.rnk-map-hover'));
  await move(700, 340);
  assert.notEqual(await browser.run(hoverText), '');
  assert.equal(await browser.run(label), '');
  await move(640, 340);
  assert.deepEqual([await browser.run(label), await browser.run(hoverText)], ['Shop', '']);
  await pause(200);
  writeFileSync(join(pictures, 'label.png'), await browser.picture());
  await move(700, 340);
  await waitFor(`() => (${label})() === ''`);
  assert.notEqual(await browser.run(hoverText), '');
  // A marker without a name has nothing to show in place of the code.
  for (const name of ['', undefined]) {
    await browser.run((text) => map.setMarker('shop', { x: 0, y: -1500, label: text, labelMode: 'hover' }), name);
    await pause(100);
    await move(640, 340);
    assert.notEqual(await browser.run(hoverText), '');
    await move(700, 340);
  }
  // All pictures are one layer, also those without a name: with 300 layers a drag costs four times as much.
  const layer = () => getComputedStyle(document.querySelector('.rnk-map-marker')).willChange;
  assert.equal(await browser.run(layer), 'auto');
});

// At zoom 4 a pixel is 3.037 metres. The places of these zones are pixels from the middle of the view.
const METRES = 1 / (0.02058 * 2 ** 4);
const at = (right, up) => ({ x: right * METRES, y: -1500 + up * METRES });
const ZONES = {
  circle: { ...at(-300, 0), radius: 80 * METRES, color: '#ff8000', label: 'Circle' },
  box: { ...at(0, 0), width: 200 * METRES, height: 60 * METRES, heading: 30, color: 'rgb(0, 160, 255)', label: 'Box' },
  // A square with a notch from the north.
  notched: {
    points: [
      at(220, -80),
      at(380, -80),
      at(380, 80),
      at(330, 80),
      at(330, -30),
      at(270, -30),
      at(270, 80),
      at(220, 80),
    ],
    color: '#e03232',
    opacity: 0.5,
  },
};
const INSIDE = {
  circle: [
    [-300, 0],
    [-245, 50],
  ],
  // The box turns counter-clockwise, so its right end is up.
  box: [
    [0, 0],
    [69, 40],
    [-69, -40],
  ],
  notched: [
    [245, 60],
    [355, 60],
    [300, -55],
  ],
};
const OUTSIDE = [
  [-240, 60],
  [-215, 0],
  [69, -40],
  [-69, 40],
  [300, 40],
  [300, -10],
  [215, 0],
  [385, 0],
];
const pixelOf = ([right, up]) => [640 + right, 360 - up];

async function setZones(zones) {
  await browser.run((list) => {
    for (const [id, zone] of Object.entries(list)) map.setZone(id, zone);
  }, zones);
  await pause(FADED_MS);
}

/** A map without its names: a letter on a zone has no colour of the zone. */
async function openBareMap(options = {}) {
  await openMap({ ...START, ...options });
  await browser.run(async () => {
    document.head.insertAdjacentHTML('beforeend', '<style>.rnk-map-names { display: none }</style>');
    await map.ready;
  });
  await pause(FADED_MS);
}

const ZONE_COLOURS = { circle: [255, 128, 0], box: [0, 160, 255], notched: [224, 50, 50] };
/** The ground with a colour over it. */
const mixed = (ground, colour, opacity) => ground.map((value, i) => value * (1 - opacity) + colour[i] * opacity);
const nearColour = (colour, wanted, by = 2) =>
  assert.ok(
    Math.max(...colour.map((value, i) => Math.abs(value - wanted[i]))) <= by,
    `${colour} is not near ${wanted}`,
  );

for (const [theme, usual] of [
  ['dark', 0.36],
  ['light', 0.44],
]) {
  await check(`a zone has its colour inside, none outside and no line around it, ${theme}`, async () => {
    const inside = Object.entries(INSIDE).flatMap(([id, places]) => places.map((place) => [id, place]));
    // Two pixels from the border, to both sides.
    const nearBorder = [
      ['circle', [-223, 0]],
      ['notched', [300, -33]],
      [null, [-217, 0]],
      [null, [300, -27]],
    ];
    const wanted = [...inside, ...nearBorder, ...OUTSIDE.map((place) => [null, place])];
    const places = wanted.map(([, place]) => pixelOf(place));
    await openBareMap({ theme });
    await move(5, 5);
    const before = await coloursAt(places);
    await setZones(ZONES);
    const after = await coloursAt(places);
    writeFileSync(join(pictures, `zones-${theme}.png`), await browser.picture());
    wanted.forEach(([id], i) => {
      if (id === null) assert.deepEqual(after[i], before[i]);
      else nearColour(after[i], mixed(before[i], ZONE_COLOURS[id], ZONES[id].opacity ?? usual));
    });
    await setZones({ circle: null, box: null, notched: null });
    assert.deepEqual(await coloursAt(places), before);
  });
}

await check('a white zone is grey on the light map, and the opacity of the theme can be another one', async () => {
  const [inside, other] = [pixelOf([0, 0]), pixelOf([300, 0])];
  for (const [theme, usual, wanted] of [
    ['dark', 0.36, [255, 255, 255]],
    ['light', 0.44, [0x8a, 0x90, 0x99]],
  ]) {
    await openBareMap({ theme });
    await move(5, 5);
    const [ground, ground2] = await coloursAt([inside, other]);
    await setZones({
      white: { ...at(0, 0), radius: 50 * METRES, color: '#ffffff' },
      nearly: { ...at(300, 0), radius: 50 * METRES, color: '#ffffd0' },
    });
    const [white, nearly] = await coloursAt([inside, other]);
    nearColour(white, mixed(ground, wanted, usual));
    nearColour(nearly, mixed(ground2, [255, 255, 0xd0], usual));
    await browser.run((same) => {
      document.getElementById('map').style.setProperty('--rnk-map-zone-opacity', '0.9');
      map.setTheme(same);
    }, theme);
    await pause(100);
    nearColour((await coloursAt([inside]))[0], mixed(ground, wanted, 0.9));
  }
});

await check('the border of a zone is smooth', async () => {
  await openBareMap();
  // One colour below: the samples of a pixel on the border then give steps between two colours.
  await setZones({
    ground: { ...at(0, 0), radius: 4000, color: '#000000', opacity: 1 },
    top: { ...at(0, 0), width: 300 * METRES, height: 300 * METRES, heading: 7, color: '#ffffff', opacity: 1 },
  });
  // The upper side goes down by one pixel in eight, so a column crosses it with one or two grey pixels.
  const columns = [-60, -40, -20, 0, 20, 40, 60, 80].map((right) =>
    [-4, -3, -2, -1, 0, 1, 2, 3].map((more) => [right, more]),
  );
  const upAt = (right) => Math.round(150 / Math.cos((7 * Math.PI) / 180) + right * Math.tan((7 * Math.PI) / 180));
  const colours = await coloursAt(columns.flat().map(([right, more]) => pixelOf([right, upAt(right) + more])));
  const greys = new Set(colours.map(([red]) => red).filter((red) => red > 5 && red < 250));
  assert.ok(greys.size >= 3, `the greys of the border are ${[...greys]}`);
});

await check('zones, their light and the route fade, and a change of one that is there takes one picture', async () => {
  await openBareMap();
  await move(5, 5);
  const setZone = (zone) => drawsOf(() => browser.run((one) => map.setZone('zone', one), zone));
  const setRoute = (...ups) =>
    drawsOf(() =>
      browser.run(
        (points) => map.setRoute(points),
        ups.length === 0 ? null : { points: ups.map((up) => at(-300 + up * 5, up)) },
      ),
    );
  const fades = async (counting) => {
    const count = await counting;
    assert.ok(count > 6 && count < 40, `${count} pictures`);
  };
  const zone = { ...at(0, 0), radius: 50 * METRES, label: 'Zone' };
  await fades(setZone(zone));
  assert.equal(await setZone({ ...zone, color: '#00ff00' }), 1);
  await fades(drawsOf(() => move(...pixelOf([0, 0]))));
  await fades(drawsOf(() => move(5, 5)));
  await fades(setZone(null));
  await fades(setRoute(0, 100));
  assert.equal(await setRoute(0, 120), 1);
  await fades(setRoute());
});

await check('the zone that the cursor names gets stronger, and only this one', async () => {
  await openBareMap();
  await browser.run(() => (document.head.lastElementChild.textContent += '.rnk-map-hovers { display: none }'));
  const places = [
    [-300, 20],
    [-380, 90],
    [0, 0],
    [300, -55],
  ].map(pixelOf);
  await move(5, 5);
  const ground = await coloursAt(places);
  await setZones({
    ...ZONES,
    notched: { ...ZONES.notched, label: 'Not visible', opacity: 0 },
    unnamed: { ...at(-300, 0), radius: 15 * METRES },
    large: { ...at(-300, 0), radius: 150 * METRES, color: '#00ff00', label: 'Large' },
  });
  const look = async (circle, large, box) => {
    await pause(FADED_MS);
    const [first, second, third, last] = await coloursAt(places);
    const green = (colour) => mixed(colour, [0, 255, 0], large);
    nearColour(first, mixed(green(ground[0]), ZONE_COLOURS.circle, circle));
    nearColour(second, green(ground[1]));
    nearColour(third, mixed(ground[2], ZONE_COLOURS.box, box));
    assert.deepEqual(last, ground[3]);
  };
  await look(0.36, 0.36, 0.36);
  // The zone at the cursor has no name, so the circle around it has the word.
  await move(...pixelOf([-300, 0]));
  await look(0.5, 0.36, 0.36);
  writeFileSync(join(pictures, 'zone-lit.png'), await browser.picture());
  await move(...pixelOf([-400, 0]));
  await look(0.36, 0.5, 0.36);
  await move(...pixelOf([300, -55]));
  await look(0.36, 0.36, 0.36);
  // A cursor that stays in its zone draws nothing, and a drag takes the light away.
  await move(...pixelOf([-400, 0]));
  await pause(FADED_MS);
  const draws = await browser.run(() => seen.draws);
  await move(...pixelOf([-401, 0]));
  await pause(100);
  assert.equal(await browser.run(() => seen.draws), draws);
  await browser.mouse('mousePressed', ...pixelOf([-401, 0]));
  await move(...pixelOf([-401, 1]), {});
  await look(0.36, 0.36, 0.36);
  await browser.mouse('mouseReleased', ...pixelOf([-401, 1]), { buttons: 0 });
});

await check(
  'a small zone lies on a large one, the route on both, and a new theme and a lost context keep them',
  async () => {
    await openBareMap();
    await setZones({
      small: { ...at(0, 0), radius: 50 * METRES, color: '#00ff00', opacity: 1 },
      large: { ...at(0, 0), radius: 200 * METRES, opacity: 1 },
    });
    await browser.run((points) => map.setRoute({ points }), [at(-300, 20), at(300, 20)]);
    await pause(FADED_MS);
    const places = [
      [0, -20],
      [100, -20],
      [0, 20],
      [100, 20],
    ].map(pixelOf);
    const bytesOf = (text) => [1, 3, 5].map((from) => Number.parseInt(text.slice(from, from + 2), 16));
    const look = async () => {
      const [pin, route] = await browser.run(() => {
        const style = getComputedStyle(document.getElementById('map'));
        return ['pin', 'route'].map((name) => style.getPropertyValue(`--rnk-map-${name}`).trim());
      });
      const wanted = ['#00ff00', pin, route, route].map(bytesOf);
      (await coloursAt(places)).forEach((colour, i) => colour.forEach((value, k) => near(value, wanted[i][k], 2)));
    };
    await look();
    await browser.run(() => {
      document.getElementById('map').style.setProperty('--rnk-map-pin', '#8040c0');
      map.setTheme('light');
    });
    await pause(100);
    await look();
    await browser.run(async () => {
      const lost = seen.contexts[0].getExtension('WEBGL_lose_context');
      lost.loseContext();
      await new Promise((resolve) => setTimeout(resolve, 100));
      lost.restoreContext();
    });
    await waitFor(() => seen.contexts.length === 2 && document.querySelector('.rnk-map-ground canvas') !== null);
    await pause(500);
    await look();
  },
);

await check(
  'the name of a zone comes under the cursor, above the postal code, and a click goes to the map',
  async () => {
    await openMap(START);
    await browser.run(() => map.ready);
    const hoverAt = async (...place) => {
      await move(...pixelOf(place));
      return browser.run(hoverText);
    };
    await setZones(ZONES);
    assert.equal(await hoverAt(-300, 0), 'Circle');
    assert.equal(await hoverAt(69, 40), 'Box');
    assert.equal(await hoverAt(69, -40), '');
    // It has no label.
    assert.equal(await hoverAt(300, -55), '');
    await click(...pixelOf([0, 0]));
    const { clicks, markers } = await browser.run(() => seen);
    assert.deepEqual([clicks.length, markers], [1, []]);

    // The smallest zone counts, a marker with a name of its own goes first, and all of it changes under a cursor that rests.
    await hoverAt(0, 0);
    await setZones({ small: { ...at(0, 0), radius: 20 * METRES, label: '<b>Small</b>' } });
    assert.equal(await browser.run(hoverText), '<b>Small</b>');
    await setZones({ small: null });
    assert.equal(await browser.run(hoverText), 'Box');
    await browser.run(() => map.setView({ x: 0, y: -2500 }));
    await waitFor(() => document.querySelector('.rnk-map-hover-shown') === null);
    await browser.run(() => map.setView({ x: 0, y: -1500 }));
    await waitFor(() => document.querySelector('.rnk-map-hover-shown'));
    await pause(700);
    await browser.run(() => map.setMarker('shop', { x: 0, y: -1500, label: 'Shop', labelMode: 'hover' }));
    await pause(100);
    assert.equal(await hoverAt(0, 15), '');
    await browser.run(() => map.setMarker('shop', { x: 0, y: -1500, labelMode: 'hover' }));
    await pause(100);
    assert.equal(await hoverAt(0, 16), 'Box');
    await browser.run(() => map.setMarker('shop', null));

    const [[code, x, y]] = await readData('postals.json');
    await browser.run(
      (center) => {
        map.setPostals('hover');
        map.setView(center);
        map.setZone('home', { ...center, radius: 150, label: 'Home' });
      },
      { x, y },
    );
    await pause(900);
    await hoverAt(0, 0);
    await waitFor(() => document.querySelector('.rnk-map-hover span') !== null);
    assert.match(await browser.run(hoverText), new RegExp(`^Home\n${code}, .+`));
    writeFileSync(join(pictures, 'zone-name.png'), await browser.picture());
    // Near the lower edge of the map the two lines stand over the cursor.
    await browser.run((center) => map.setView(center), { x, y: y + 310 * METRES });
    await pause(900);
    for (const up of [-310, -350]) {
      assert.match(await hoverAt(0, up), /^Home\n\d/);
      const [top, bottom] = await browser.run(() => {
        const box = document.querySelector('.rnk-map-hover').getBoundingClientRect();
        return [box.top, box.bottom];
      });
      assert.ok(bottom <= 720 && (top > 360 - up || bottom < 360 - up), `the label is from ${top} to ${bottom}`);
    }
    await hoverAt(0, -310);
    // With the codes off the zones keep their names, and without zones there is no label at all.
    await browser.run(() => map.setPostals('off'));
    await waitFor(() => document.querySelector('.rnk-map-hover').textContent === 'Home');
    await setZones({ circle: null, box: null, notched: null, home: null });
    assert.ok(await browser.run(() => document.querySelector('.rnk-map-hover') === null));
  },
);

await check('a drag moves the map with the cursor, is no click and ends the following', async () => {
  await openMap(START);
  await browser.run(() => map.ready);
  await browser.run(() => {
    map.setPlayer({ x: 0, y: -1500 });
    map.setFollow(true);
  });
  await pause(600);
  await browser.mouse('mousePressed', 600, 300);
  for (let i = 1; i <= 10; i += 1) await browser.mouse('mouseMoved', 600 + i * 10, 300 + i * 5);
  // A cursor that rests before it lets go: the map does not run on.
  await pause(150);
  await browser.mouse('mouseMoved', 700, 350);
  await browser.mouse('mouseReleased', 700, 350, { buttons: 0 });
  await pause(300);
  const [{ clicks, follow }, view] = await browser.run(() => [seen, map.getView()]);
  // 100 pixels are 304 metres at zoom 4.
  near(view.center.x, -304, 14);
  near(view.center.y, -1500 + 152, 14);
  assert.deepEqual([clicks.length, follow], [0, [true, false]]);
});

await check('a button that is let go outside of the page does not leave the map on the cursor', async () => {
  await openMap(START);
  await browser.run(() => map.ready);
  await browser.run(() => {
    map.setPlayer({ x: 0, y: -1500 });
    map.setFollow(true);
  });
  await pause(600);
  // The page gets the press, but not the release.
  await browser.mouse('mousePressed', 600, 300);
  for (let i = 1; i <= 10; i += 1)
    await browser.mouse('mouseMoved', 600 + i * 10, 300 + i * 5, { button: 'none', buttons: 0 });
  await pause(300);
  const [{ follow }, view] = await browser.run(() => [seen, map.getView()]);
  near(view.center.x, 0, 1);
  near(view.center.y, -1500, 1);
  assert.deepEqual(follow, [true]);
});

await check('the wheel zooms and keeps the place under the cursor', async () => {
  await openMap(START);
  await browser.run(() => map.ready);
  await click(900, 200);
  await browser.mouse('mouseWheel', 900, 200, { deltaX: 0, deltaY: -350, button: 'none', buttons: 0 });
  await pause(900);
  await click(900, 200);
  const [{ clicks }, view] = await browser.run(() => [seen, map.getView()]);
  near(view.zoom, 5, 0.01);
  near(clicks[1].x, clicks[0].x, 0.5);
  near(clicks[1].y, clicks[0].y, 0.5);
});

await check('the way to a place gets shorter, and the end of it is told once', async () => {
  await openMap(START);
  const [first, progress] = await browser.run(async () => {
    map.setPlayer({ x: -300, y: -1500 });
    const route = await map.navigateTo({ x: 300, y: -1500 });
    for (const point of route.points) map.setPlayer(point);
    map.setPlayer(route.points.at(-1));
    return [route.distance, seen.progress];
  });
  assert.ok(first > 0 && progress.length > 1);
  assert.ok(progress.every(({ distance }, i) => i === 0 || distance <= progress[i - 1].distance));
  assert.deepEqual(progress.map(({ arrived }) => arrived).filter(Boolean), [true]);
  assert.equal(progress.at(-1).arrived, true);
});

await check('the layer for Leaflet fits maps of any scale, also after a drag and a zoom', async () => {
  await browser.goto(`${address}/examples/leaflet/index.html`);
  const distances = await browser.run(async () => {
    const { createLeafletLayer } = await import('/dist/rnk-map-leaflet.js');
    const { places } = await (await fetch('/dist/data/labels.json')).json();
    const city = places.find(({ kind }) => kind === 'city');
    const own = { ...L.CRS.Simple, transformation: new L.Transformation(0.02072, 117.3, -0.0205, 172.8) };
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const found = [];
    for (const [crs, zoom] of [
      [L.CRS.Simple, -4],
      [L.extend({}, L.CRS.Simple, own), 2],
    ]) {
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;inset:20px 90px 60px 30px;z-index:9999';
      document.body.append(box);
      const leaflet = L.map(box, { crs, minZoom: -5, maxZoom: 5 }).setView([city.y + 700, city.x - 900], zoom);
      const layer = createLeafletLayer(L).addTo(leaflet);
      await layer.ready;
      // How far the name of the city is from the place where Leaflet would put a marker.
      const measure = async () => {
        await pause(400);
        const name = [...box.querySelectorAll('.rnk-map-name')].find(({ textContent }) => textContent === city.text[0]);
        const [at, corner] = [name.getBoundingClientRect(), box.getBoundingClientRect()];
        const wanted = leaflet.latLngToContainerPoint([city.y, city.x]);
        found.push(Math.hypot(at.left - corner.left - wanted.x, at.top - corner.top - wanted.y));
      };
      await measure();
      leaflet.panBy([130, 70], { animate: false });
      await measure();
      leaflet.setZoomAround([city.y, city.x + 300], zoom + 1);
      await measure();
      leaflet.remove();
      box.remove();
    }
    return found;
  });
  assert.equal(distances.length, 6);
  for (const distance of distances) near(distance, 0, 1);
});

/** An empty page with Leaflet: `openLeaflet(options)` makes a map in a box of its own. */
async function openLeafletPage() {
  await browser.goto(`${address}/examples/leaflet/index.html`);
  await browser.run(async () => {
    const { createLeafletLayer } = await import('/dist/rnk-map-leaflet.js');
    window.createLayer = (options) => createLeafletLayer(L, options);
    window.pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const { places } = await (await fetch('/dist/data/labels.json')).json();
    window.city = places.find(({ kind }) => kind === 'city');
    window.openLeaflet = (options) => {
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;inset:20px 90px 60px 30px;z-index:9999';
      document.body.append(box);
      return L.map(box, { crs: L.CRS.Simple, minZoom: -5, maxZoom: 5, ...options }).setView([city.y, city.x], -4);
    };
    window.nameOf = (leaflet, text) =>
      [...leaflet.getContainer().querySelectorAll('.rnk-map-name')].find(({ textContent }) => textContent === text);
  });
}

await check('the layer for Leaflet can go before it is ready and come again with a new language', async () => {
  await openLeafletPage();
  const [removed, isNew, english, russian] = await browser.run(async () => {
    const leaflet = openLeaflet({});
    const layer = createLayer().addTo(leaflet);
    const first = layer.ready;
    layer.remove();
    const end = await Promise.race([first.then(() => 'settled'), pause(3000).then(() => 'open')]);
    await layer.setLanguage('ru');
    layer.addTo(leaflet);
    const second = layer.ready;
    await second;
    await pause(300);
    return [
      end,
      second !== first,
      nameOf(leaflet, city.text[0]) !== undefined,
      nameOf(leaflet, city.text[1]) !== undefined,
    ];
  });
  assert.deepEqual([removed, isNew, english, russian], ['settled', true, false, true]);
});

await check(
  'the layer for Leaflet refuses a map that does not count in metres to the east and to the north',
  async () => {
    await openLeafletPage();
    const answers = await browser.run(async () => {
      const crsOf = (own) => L.extend({}, L.CRS.Simple, own);
      const found = [];
      for (const crs of [
        // The default of Leaflet, for maps of the earth.
        L.CRS.EPSG3857,
        // The south is up.
        crsOf({ transformation: new L.Transformation(1, 0, 1, 0) }),
        // The two axes are the other way round.
        crsOf({
          projection: { ...L.Projection.LonLat, project: ({ lat, lng }) => L.point(lat, lng) },
        }),
      ]) {
        const leaflet = openLeaflet({ crs, minZoom: -5 });
        const answer = await createLayer()
          .addTo(leaflet)
          .ready.then(() => 'ready')
          .catch(({ message }) => message);
        found.push([answer, leaflet.getContainer().querySelector('.rnk-map-error')?.textContent ?? '']);
        leaflet.remove();
      }
      return found;
    });
    for (const [answer, line] of answers) {
      assert.match(answer, /L\.CRS\.Simple/);
      assert.equal(line, answer);
    }
  },
  Array(3).fill(/L\.CRS\.Simple/),
);

await check('the ground stays under the markers while Leaflet zooms, also when a route comes', async () => {
  await openLeafletPage();
  const runs = await browser.run(async () => {
    const found = [];
    for (const withRoute of [false, true]) {
      const leaflet = openLeaflet({});
      const layer = createLayer().addTo(leaflet);
      await layer.ready;
      const marker = L.marker([city.y, city.x], {
        icon: L.divIcon({ iconSize: [0, 0], iconAnchor: [0, 0], html: '' }),
      }).addTo(leaflet);
      await pause(400);
      const off = [];
      leaflet.setZoomAround([city.y + 1500, city.x + 1500], leaflet.getZoom() + 1);
      const startMs = performance.now();
      while (performance.now() - startMs < 230) {
        // A task after the frame sees what the frame shows.
        await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
        if (withRoute && off.length === 5)
          layer.setRoute({
            points: [
              { x: 0, y: -1000 },
              { x: 500, y: -1000 },
            ],
          });
        const [name, mark] = [nameOf(leaflet, city.text[0]), marker.getElement()].map((one) =>
          one.getBoundingClientRect(),
        );
        off.push(Math.hypot(name.left - mark.left, name.top - mark.top));
      }
      found.push(off);
      // Leaflet ends its zoom by a timer, also on a map that is gone.
      await pause(200);
      leaflet.remove();
    }
    return found;
  });
  for (const off of runs) {
    assert.ok(off.length > 6, `${off.length} frames`);
    assert.ok(Math.max(...off) < 1.5, `pixels off in each frame: ${off.map((one) => one.toFixed(1)).join(' ')}`);
  }
});

// The names and the postal codes ------------------------------------------------------------------------------------------

await check('a street name grows evenly with the wheel, and at rest its letters have the new size', async () => {
  // The island has one street name, so no other one takes its place while the zoom changes.
  await openMap({ dataUrl: `${address}/island/`, center: { x: -500, y: -1000 }, zoom: 4.7 });
  await browser.run(() => map.ready);
  await waitFor(() => document.querySelector('.rnk-map-name-road'));
  await pause(300);
  await browser.run(() => {
    const element = document.querySelector('.rnk-map-name-road');
    const letters = element.firstElementChild;
    window.sizes = [];
    const look = () => {
      const { width, height } = letters.getBoundingClientRect();
      if (element.isConnected) sizes.push([map.getView().zoom, Math.hypot(width, height), letters.offsetWidth]);
      requestAnimationFrame(look);
    };
    look();
  });
  // The browser can put several turns of the wheel together, so their count is open.
  for (let i = 0; i < 100 && (await browser.run(() => map.getView().zoom)) < 6.95; i += 1) {
    await browser.mouse('mouseWheel', 640, 360, { button: 'none', buttons: 0, deltaX: 0, deltaY: -120 });
    await pause(30);
  }
  await pause(700);
  const sizes = await browser.run(() => sizes);
  const [first, last] = [sizes[0], sizes.at(-1)];
  near(last[0], 7, 0.1);
  assert.ok(last[1] / first[1] > 1.5, `${first[1]} px became ${last[1]} px`);
  assert.ok(last[2] / first[2] > 1.5, `the letters are ${last[2]} px wide and were ${first[2]} px`);
  // Letters of two sizes are not alike to the last part of a pixel.
  for (let i = 1; i < sizes.length; i += 1) {
    const step = sizes[i][1] / sizes[i - 1][1];
    assert.ok(step > 0.97 && step < 1.12, `${sizes[i - 1][1]} px to ${sizes[i][1]} px at zoom ${sizes[i][0]}`);
  }
});

await check('a drag moves the sheet with the names, and not each name', async () => {
  await openMap(START);
  await browser.run(() => map.ready);
  await waitFor(() => document.querySelector('.rnk-map-name'));
  await pause(900);
  const look = () => {
    window.watched ??= document.querySelector('.rnk-map-name');
    return [watched.style.transform, watched.getBoundingClientRect().left];
  };
  const [place, left] = await browser.run(look);
  await browser.mouse('mousePressed', 600, 300);
  for (let i = 1; i <= 5; i += 1) await move(600 + i * 4, 300, {});
  await pause(100);
  const [placeAfter, leftAfter] = await browser.run(look);
  await browser.mouse('mouseReleased', 620, 300, { buttons: 0 });
  assert.equal(placeAfter, place);
  near(leftAfter - left, 20, 5);
});

await check('a name that comes later is as sharp as one of the first picture', async () => {
  await openMap(START);
  await browser.run(() => map.ready);
  const { places } = await readData('labels.json');
  const { x, y } = places.find(({ kind }) => kind === 'city');
  // The box of a turned name can hold a part of another name.
  const lookFrom = async (zoom) => {
    await openMap({ center: { x, y }, zoom });
    await browser.run(() => map.ready);
    await waitFor(() => document.querySelector('.rnk-map-name'));
    await browser.run(() => map.setView(map.getView().center, 5.5));
    await pause(1200);
    const names = await browser.run(() =>
      [...document.querySelectorAll('.rnk-map-name:not(.rnk-map-name-road)')].map((name) => {
        const { left, top, width, height } = name.firstElementChild.getBoundingClientRect();
        return { key: name.textContent + name.style.transform, box: [left, top, width, height] };
      }),
    );
    return { names, picture: (await browser.picture()).toString('base64') };
  };
  const [first, later] = [await lookFrom(5.5), await lookFrom(4.5)];
  const boxes = later.names
    .filter(({ key }) => first.names.some((name) => name.key === key))
    .map(({ box }) => box)
    .filter(([left, top, width, height]) => left > 0 && top > 0 && left + width < 1280 && top + height < 720);
  assert.ok(boxes.length > 0);
  const differences = await browser.run(
    async (pictures, boxes) => {
      const [a, b] = await Promise.all(
        pictures.map(async (picture) => {
          const image = new Image();
          image.src = `data:image/png;base64,${picture}`;
          await image.decode();
          const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
          context.drawImage(image, 0, 0);
          return (box) => context.getImageData(...box).data;
        }),
      );
      return boxes.map((box) => {
        const other = b(box);
        return a(box).reduce((most, value, i) => Math.max(most, Math.abs(value - other[i])), 0);
      });
    },
    [first.picture, later.picture],
    boxes,
  );
  assert.ok(Math.max(...differences) < 13, `differences of the letters: ${differences}`);
});

await check('the postal codes stand on the map only when they are asked for, and come and go smoothly', async () => {
  await openMap(START);
  await browser.run(() => map.ready);
  const [[, x, y]] = await readData('postals.json');
  await openCodes({ center: { x, y }, postals: 'off' });
  assert.equal((await codesIn()).colour, 0);
  assert.ok((await drawsOf(() => browser.run(() => map.setPostals('always')))) > 6);
  const near = await codesIn();
  assert.ok(near.colour > 0);

  // Also far away, and back again they are as sharp as before.
  await drawsOf(() => browser.run((center) => map.setView(center, 2), { x, y }));
  assert.ok((await codesIn()).colour > 0);
  await drawsOf(() => browser.run((center) => map.setView(center, 6), { x, y }));
  assert.deepEqual(await codesIn(), near);
  assert.ok((await drawsOf(() => browser.run(() => map.setPostals('off')))) > 6);
  assert.equal((await codesIn()).colour, 0);
});

await check(
  'the label at the cursor names the plot, and is not there in a drag, for a finger and over the sea',
  async () => {
    await openMap({ ...START, postals: 'hover' });
    const [[code, x, y]] = await readData('postals.json');
    await browser.run(
      async (center) => {
        await map.ready;
        map.setView(center, 6);
      },
      { x, y },
    );
    await pause(900);
    assert.equal(await browser.run(hoverText), '');
    await move(640, 360);
    await waitFor(() => document.querySelector('.rnk-map-hover-shown'));
    assert.match(await browser.run(hoverText), new RegExp(`^${code}, .+`));
    const nearest = await browser.run((point) => map.nearestPostal(point), { x: x + 3, y: y + 4 });
    assert.deepEqual([nearest.code, nearest.at, nearest.distance], [code, { x, y }, 5]);
    assert.deepEqual(await browser.run((text) => map.findPostal(text), code).then(({ at }) => at), { x, y });
    assert.equal(await browser.run(() => map.findPostal('no code')), null);
    writeFileSync(join(pictures, 'hover.png'), await browser.picture());

    // A click keeps the label, a drag takes it away, and the end of the drag brings it back.
    await browser.mouse('mousePressed', 640, 360);
    assert.notEqual(await browser.run(hoverText), '');
    await move(650, 360, {});
    assert.equal(await browser.run(hoverText), '');
    await pause(150);
    await browser.mouse('mouseReleased', 650, 360, { buttons: 0 });
    await waitFor(() => document.querySelector('.rnk-map-hover-shown'));

    // The map can also go away under a cursor that rests.
    await browser.run(() => map.setView({ x: -3900, y: 8300 }, 6));
    await waitFor(() => document.querySelector('.rnk-map-hover-shown') === null);
    await browser.run((center) => map.setView(center, 6), { x, y });
    await waitFor(() => document.querySelector('.rnk-map-hover-shown'));

    await browser.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 600, y: 360 }] });
    await browser.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 640, y: 380 }] });
    assert.equal(await browser.run(hoverText), '');
    await browser.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await pause(100);
    assert.equal(await browser.run(hoverText), '');
    await browser.run(() => map.setPostals('off'));
    await waitFor(() => document.querySelector('.rnk-map-hover') === null);
  },
);

await check('a postal code of your own shows on the map and under the cursor, also after a move', async () => {
  // Over the sea, where no other name takes the place.
  await openCodes({ center: { x: 3000, y: -3000 } });
  const write = async (place) => {
    await browser.run((place) => map.setPostal('LS-1', place), place);
    await pause(500);
    return [await codesIn(610, 340, 55, 40), await codesIn(665, 340, 55, 40)];
  };
  const [first] = await write({ x: 3000, y: -3000 });
  near(first.middle, 640, 2);
  // 40 metres are 53 pixels here.
  const [old, moved] = await write({ x: 3040, y: -3000 });
  assert.equal(old.colour, 0);
  near(moved.middle, 693, 2);
  await browser.run(() => map.setPostals('hover'));
  await waitFor(() => document.querySelector('.rnk-map-hover'));
  await move(693, 360);
  assert.equal(await browser.run(hoverText), 'LS-1');
  // The label changes under a cursor that rests.
  await browser.run(() => map.setPostal('LS-1', null));
  await waitFor(() => document.querySelector('.rnk-map-hover-shown') === null);
  assert.equal(await browser.run(() => map.findPostal('LS-1')), null);
});

await check('the layer for Leaflet has the postal codes too, and no label over its buttons', async () => {
  await openLeafletPage();
  const [[code, x, y]] = await readData('postals.json');
  const found = await browser.run(
    async (at, code) => {
      window.leaflet = openLeaflet({});
      window.layer = createLayer({ postals: 'hover' }).addTo(leaflet);
      await layer.ready;
      leaflet.setView([at.y, at.x], 0, { animate: false });
      await pause(300);
      layer.setPostal('LS-1', { x: 0, y: 0 });
      const own = (await layer.searchPostals('ls')).map(({ code }) => code);
      return [(await layer.nearestPostal(at)).code, (await layer.findPostal(code)).at, own];
    },
    { x, y },
    code,
  );
  assert.deepEqual(found, [code, { x, y }, ['LS-1']]);
  const [middle, button] = await browser.run(() => {
    const middleOf = (element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return [left + width / 2, top + height / 2];
    };
    const map = leaflet.getContainer();
    return [middleOf(map), middleOf(map.querySelector('.leaflet-control-zoom-in'))];
  });
  // The page of the example has a map of its own.
  const labelText = () => leaflet.getContainer().querySelector('.rnk-map-hover-shown')?.textContent ?? '';
  await move(...middle);
  await waitFor(() => leaflet.getContainer().querySelector('.rnk-map-hover-shown'));
  assert.match(await browser.run(labelText), new RegExp(`^${code}, .+`));
  await move(...button);
  assert.equal(await browser.run(labelText), '');
  assert.equal((await codesIn()).colour, 0);
  await browser.run((colour) => {
    leaflet.getContainer().style.setProperty('--rnk-map-name-postal', colour);
    layer.setPostals('always');
  }, CODE_COLOUR);
  await pause(600);
  assert.ok((await codesIn()).colour > 0);
  assert.equal(await browser.run(() => leaflet.getContainer().querySelector('.rnk-map-hover')), null);
});

await check('the layer for Leaflet has the zones too, in one picture, and keeps them for the next map', async () => {
  await openLeafletPage();
  const counts = await browser.run(async () => {
    const draws = [];
    const { clear } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.clear = function (mask) {
      draws.push(mask);
      return clear.call(this, mask);
    };
    window.leaflet = openLeaflet({});
    window.layer = createLayer().addTo(leaflet);
    await layer.ready;
    await pause(300);
    const before = draws.length;
    for (let i = 0; i < 50; i += 1) layer.setZone(`zone ${i}`, { x: city.x, y: city.y, radius: 900 - i, opacity: 0 });
    layer.setZone('top', { x: city.x, y: city.y, radius: 600, color: '#00ff00', opacity: 1, label: 'Zone' });
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const count = draws.length - before;
    await pause(400);
    return count;
  });
  assert.equal(counts, 1);
  const place = await browser.run(() => {
    const { left, top, width, height } = leaflet.getContainer().getBoundingClientRect();
    return [left + width / 2, top + height / 2 + 20];
  });
  const isThere = async () => assert.deepEqual(await coloursAt([place]), [[0, 255, 0]]);
  await isThere();
  await move(...place);
  assert.equal(await browser.run(() => leaflet.getContainer().querySelector('.rnk-map-hover').textContent), 'Zone');
  await browser.run(() => {
    layer.remove();
    layer.addTo(leaflet);
    return layer.ready;
  });
  await pause(300);
  await isThere();
});

await check('a CSS reset of the page does not let the map out of its element', async () => {
  await openMap(START);
  const boxes = await browser.run(async () => {
    map.destroy();
    document.body.innerHTML = '<div id="map" style="width:300px;height:200px;margin:50px 42px"></div>';
    const reset = document.createElement('style');
    reset.textContent = 'div { position: static } img, svg, canvas { display: block; max-width: 100%; height: auto }';
    document.head.append(reset);
    const element = document.getElementById('map');
    const inside = createMap(element, { center: { x: 0, y: -1500 }, zoom: 4 });
    await inside.ready;
    const icon = document.createElement('canvas');
    [icon.width, icon.height] = [40, 30];
    inside.setMarker('a', { x: 0, y: -1500, icon: icon.toDataURL() });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const sizeOf = (one) => {
      const { left, top, width, height } = one.getBoundingClientRect();
      return [left, top, width, height];
    };
    const answer = [
      sizeOf(document.querySelector('.rnk-map-ground canvas')),
      sizeOf(document.querySelector('.rnk-map-marker img')).slice(2),
    ];
    inside.destroy();
    return [...answer, element.getAttribute('style')];
  });
  assert.deepEqual(boxes, [[50, 50, 300, 200], [40, 30], 'width: 300px; height: 200px; margin: 50px 42px;']);
});

await check(
  'on a larger screen the page of the resource grows with it, stays sharp and takes clicks where they are',
  async () => {
    const look = async () =>
      browser.run(() => {
        const canvas = document.querySelector('.rnk-map-ground canvas');
        const { left, top, right, bottom } = document.getElementById('page').getBoundingClientRect();
        const button = document.getElementById('fold').getBoundingClientRect();
        return [[canvas.width, canvas.height], [left, top, right, bottom], button.height];
      });
    await openPage([SHOP]);
    assert.deepEqual(await look(), [[1152, 648], [64, 36, 1216, 684], 44]);
    await browser.resize({ width: 3840, height: 2160 });
    try {
      // The screen changes while the map is open, and then the map opens on it.
      for (let i = 0; i < 2; i += 1) {
        await pause(FADED_MS);
        assert.deepEqual(await look(), [[3456, 1944], [192, 108, 3648, 2052], 88]);
        await click(1920 + 200, 1080);
        await waitFor(() => document.getElementById('rest').textContent.endsWith(', 24/7'));
        await openPage([SHOP]);
      }
      writeFileSync(join(pictures, 'page-4k.png'), await browser.picture());
    } finally {
      await browser.resize({});
    }
  },
);

await check('a map of 150 to 75 pixels fits its element on a sharp screen', async () => {
  await browser.resize({ deviceScaleFactor: 2 });
  await openMap(START);
  const size = await browser.run(async () => {
    map.destroy();
    document.getElementById('map').style.cssText = 'width:150px;height:75px';
    map = openMap();
    await map.ready;
    const { width, height } = document.querySelector('.rnk-map-ground canvas').getBoundingClientRect();
    return [width, height];
  });
  await browser.resize({});
  assert.deepEqual(size, [150, 75]);
});

await check(
  'a map that lost its graphics says so when it cannot load again, and comes back by itself',
  async () => {
    await openMap(START);
    const lines = await browser.run(async () => {
      await map.ready;
      const line = () => document.querySelector('.rnk-map-error')?.textContent ?? '';
      const until = async (condition) => {
        for (let i = 0; i < 160 && !condition(); i += 1) await new Promise((resolve) => setTimeout(resolve, 50));
        return condition();
      };
      const lost = seen.contexts[0].getExtension('WEBGL_lose_context');
      const realFetch = window.fetch;
      window.fetch = () => Promise.resolve(new Response('', { status: 503 }));
      lost.loseContext();
      await new Promise((resolve) => setTimeout(resolve, 100));
      lost.restoreContext();
      const hasFailed = await until(() => line() !== '');
      const text = line();
      window.fetch = realFetch;
      const isBack = await until(() => line() === '' && document.querySelector('.rnk-map-ground canvas') !== null);
      return [hasFailed, text, isBack, seen.contexts.filter((context) => !context.isContextLost()).length];
    });
    assert.deepEqual([lines[0], lines[2], lines[3]], [true, true, 1]);
    assert.match(lines[1], /the answer is 503/);
  },
  [/the answer is 503/],
);

// Cayo Perico -------------------------------------------------------------------------------------------------------------

// The second island of the test files lies there. At zoom 3 a pixel is 6.074 metres.
const FAR_LOOK = { center: { x: 2500, y: -3500 }, zoom: 3 };
/** Whether the far island has another colour than the sea beside it. `left` is the middle of the map on the page. */
async function isFarIslandShown(left, { x: middleX, y: middleY }) {
  const pixel = (x, y) => [Math.round(left + (x - middleX) / 6.074), Math.round(360 - (y - middleY) / 6.074)];
  const [ground, sea] = await coloursAt([pixel(5000, -5050), pixel(4200, -4700)]);
  return String(ground) !== String(sea);
}
const islandNames = () =>
  [...document.querySelectorAll('.rnk-map-name')]
    .map(({ textContent }) => textContent)
    .filter((name) => name.includes('Island'))
    .sort();

for (const theme of ['dark', 'light']) {
  await check(`Cayo Perico is on the map only with its option: ground, name, roads and limits, ${theme}`, async () => {
    for (const cayoPerico of [false, true]) {
      await openMap({ dataUrl: '/island/', ...FAR_LOOK, theme, cayoPerico });
      await browser.run(() => map.ready);
      await pause(FADED_MS);
      assert.equal(await isFarIslandShown(640, FAR_LOOK.center), cayoPerico);
      const names = cayoPerico ? ['Far Island', 'Island City'] : ['Island City'];
      assert.deepEqual(await browser.run(islandNames), names);
      const routes = await browser.run(async () => {
        const [west, east] = [
          { x: 4800, y: -5600 },
          { x: 5200, y: -5600 },
        ];
        const [city, harbour] = [
          { x: -500, y: -1500 },
          { x: 500, y: -1500 },
        ];
        const found = [];
        for (const way of [
          [west, east],
          [city, harbour],
          [city, west],
          [east, harbour],
        ])
          found.push((await map.findRoute(...way))?.distance ?? null);
        return found.map((metres) => metres && Math.round(metres));
      });
      assert.deepEqual(routes, [cayoPerico ? 400 : null, 1000, null, null]);
      writeFileSync(join(pictures, `far-island-${theme}-${cayoPerico ? 'on' : 'off'}.png`), await browser.picture());

      const [corner, first] = await browser.run(
        (options) => {
          map.destroy();
          const viewWith = (look) => {
            const other = createMap(document.getElementById('map'), { ...options, ...look });
            const { center, zoom } = other.getView();
            other.destroy();
            return [center.x, center.y, 2 ** zoom * 0.02058];
          };
          return [viewWith({ center: { x: 9000, y: -9000 }, zoom: 9 }), viewWith({})];
        },
        { dataUrl: '/island/', cayoPerico },
      );
      assert.deepEqual(corner.slice(0, 2), cayoPerico ? [6600, -6600] : [4500, -4000]);
      assert.deepEqual(first.slice(0, 2), cayoPerico ? [1300, 900] : [250, 2200]);
      near(720 / first[2], cayoPerico ? 15_000 : 12_400, 1);
    }
  });
}

await check('a map with Cayo Perico and one without it stand on one page, whichever comes first', async () => {
  const look = { dataUrl: '/island/', center: { x: 4500, y: -4000 }, zoom: 3 };
  for (const isFirst of [true, false]) {
    await openMap(look);
    const routes = await browser.run(
      async (options, first) => {
        map.destroy();
        document.body.innerHTML = `
          <div id="left" style="position:absolute;inset:0 640px 0 0"></div>
          <div id="right" style="position:absolute;inset:0 0 0 640px"></div>`;
        const mapIn = (id, cayoPerico) => createMap(document.getElementById(id), { ...options, cayoPerico });
        const maps = [mapIn('left', first), mapIn('right', !first)];
        await Promise.all(maps.map((one) => one.ready));
        const ways = maps.map((one) => one.findRoute({ x: 4800, y: -5600 }, { x: 5200, y: -5600 }));
        return (await Promise.all(ways)).map((route) => route !== null);
      },
      look,
      isFirst,
    );
    await pause(FADED_MS);
    assert.deepEqual(routes, [isFirst, !isFirst]);
    const shown = [await isFarIslandShown(320, look.center), await isFarIslandShown(960, look.center)];
    assert.deepEqual(shown, [isFirst, !isFirst]);
  }
});

await check('the layer for Leaflet shows Cayo Perico only with its option', async () => {
  await openLeafletPage();
  for (const cayoPerico of [false, true]) {
    const [hasName, metres] = await browser.run(async (isShown) => {
      const leaflet = openLeaflet({}).setView([-5000, 4600], -3, { animate: false });
      const layer = createLayer({ dataUrl: '/island/', cayoPerico: isShown }).addTo(leaflet);
      await layer.ready;
      await pause(300);
      const route = await layer.findRoute({ x: 4800, y: -5600 }, { x: 5200, y: -5600 });
      const found = [nameOf(leaflet, 'Far Island') !== undefined, route && Math.round(route.distance)];
      window.last = leaflet;
      return found;
    }, cayoPerico);
    assert.deepEqual([hasName, metres], [cayoPerico, cayoPerico ? 400 : null]);
    const [ground, sea] = await browser.run(() => {
      const corner = last.getContainer().getBoundingClientRect();
      const at = (x, y) => {
        const point = last.latLngToContainerPoint([y, x]);
        return [Math.round(corner.left + point.x), Math.round(corner.top + point.y)];
      };
      return [at(5000, -4800), at(4200, -4700)];
    });
    const colours = await coloursAt([ground, sea]);
    assert.equal(String(colours[0]) !== String(colours[1]), cayoPerico, `${colours[0]} and ${colours[1]}`);
    await browser.run(() => {
      last.getContainer().remove();
      last.remove();
    });
  }
});

const error = () => document.querySelector('.rnk-map-error')?.textContent ?? '';
const failed = () => browser.run(() => map.ready.then(() => 'ready').catch(({ message }) => message));

await check(
  'a missing file is named on the map',
  async () => {
    await openMap({ ...START, dataUrl: '/nowhere/' });
    assert.match(await failed(), /cannot load .*nowhere\/\S+: the answer is 404/);
    assert.match(await browser.run(error), /nowhere/);
  },
  [/404/, /404/, /RNK Map cannot load/],
);

await check(
  'a page without the style sheet is told so',
  async () => {
    await openMap(START, { css: false });
    assert.match(await failed(), /add rnk-map\.css/);
    assert.match(await browser.run(error), /rnk-map\.css/);
  },
  [/rnk-map\.css/],
);

await check(
  'a browser without WebGL2 is told so',
  async () => {
    await openMap(START, { webgl: false });
    assert.match(await failed(), /needs WebGL2/);
    assert.match(await browser.run(error), /hardware acceleration/);
  },
  [/WebGL2/],
);

await browser.close();
stop();
console.log(failures === 0 ? 'All checks passed. Look at the folder pictures.' : `${failures} checks failed`);
process.exitCode = failures === 0 ? 0 : 1;
