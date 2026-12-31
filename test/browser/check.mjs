/**
 * Looks at the page of the resource, at the examples and at the map itself in a real browser:
 *
 *   npm run build
 *   RNK_MAP_CHROMIUM=<path to chrome.exe> npm run test:browser
 *
 * It writes a picture of each page into the folder `pictures`. Without the map files it takes a small island of its own.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, hasData } from '../../scripts/data-files.mjs';
import { serve } from '../../scripts/serve.mjs';
import { ISLAND } from '../support/stand-in.ts';
import { openBrowser, pause } from './browser.mjs';

const RESOURCE = 'https://cfx-nui-rnk-map/';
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
};

/** The files of the resource at its address in the game, and the island in place of map files that are not there. */
function answerOf(url) {
  const { origin, pathname } = new URL(url);
  const name = pathname.split('/').pop();
  if (!hasData() && pathname.includes('/data/')) return STAND_IN[name] ?? null;
  const folder = `${origin}/` === RESOURCE ? join(ROOT, 'release', 'rnk-map') : ROOT;
  const file = join(folder, pathname);
  return existsSync(file) ? readFileSync(file) : null;
}

const { address, stop } = await serve(8090);
const browser = await openBrowser();
await browser.intercept([`${RESOURCE}*`, ...(hasData() ? [] : ['*/data/*'])], answerOf);
let failures = 0;

/** Runs one check. A page that writes an error or a warning into the console fails it. */
async function check(name, run, faults = []) {
  // The page before can still report a file that it did not get in time.
  await browser.goto('about:blank');
  browser.faults.length = 0;
  try {
    await Promise.race([run(), pause(20_000).then(() => Promise.reject(new Error('no end after 20 seconds')))]);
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

const near = (value, wanted, by) => assert.ok(Math.abs(value - wanted) <= by, `${value} is not near ${wanted}`);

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
