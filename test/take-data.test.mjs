/** `npm run data` takes only good files, and keeps the old ones when anything is wrong. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { zipSync } from 'fflate';
import { DATA_FILES } from '../scripts/data-files.mjs';
import { digestOf, download, replaceData, unpack } from '../scripts/take-data.mjs';
import { ISLAND } from './support/stand-in.ts';

const GOOD = {
  'ground.bin': new Uint8Array(ISLAND.ground),
  'labels.json': new TextEncoder().encode(JSON.stringify(ISLAND.names)),
  'roads.bin': new Uint8Array(ISLAND.roads),
};
const zipOf = (files) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([name, bytes]) => [`rnk-map/web/data/${name}`, bytes])));

/** A folder with old files. Answers what is in it after `run`. */
function afterwards(t, run) {
  const folder = mkdtempSync(join(tmpdir(), 'rnk-map-'));
  t.after(() => rmSync(folder, { recursive: true }));
  for (const name of DATA_FILES) writeFileSync(join(folder, name), 'old');
  run(folder);
  return Object.fromEntries(
    readdirSync(folder).map((name) => [name, new Uint8Array(readFileSync(join(folder, name)))]),
  );
}

/** A server that gives one zip. */
async function serveZip(t, zip) {
  const server = createServer((_, answer) => answer.end(zip)).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}/rnk-map.zip`;
}

test('the files of a release take the place of the old ones', (t) => {
  assert.deepEqual(
    afterwards(t, (folder) => replaceData(unpack(zipOf(GOOD)), folder)),
    GOOD,
  );
});

test('a file that is missing or cannot be read leaves all old files', (t) => {
  const old = Object.fromEntries(DATA_FILES.map((name) => [name, new TextEncoder().encode('old')]));
  const { 'roads.bin': _, ...withoutRoads } = GOOD;
  for (const [files, message] of [
    [withoutRoads, /no roads\.bin/],
    [{ ...GOOD, 'roads.bin': GOOD['roads.bin'].slice(0, 40) }, /./],
    [{ ...GOOD, 'labels.json': new TextEncoder().encode('{') }, /JSON/],
  ]) {
    const found = afterwards(t, (folder) => assert.throws(() => replaceData(unpack(zipOf(files)), folder), message));
    assert.deepEqual(found, old);
  }
});

test('a zip with a file twice is refused', () => {
  // The same length: the second name can take the place of the first one in the bytes of the zip.
  const zip = Buffer.from(
    zipSync({ 'rnk-map/web/data/roads.bin': GOOD['roads.bin'], 'rnk-map/web/data/roads.bim': GOOD['roads.bin'] }),
  );
  for (let at = zip.indexOf('roads.bim'); at !== -1; at = zip.indexOf('roads.bim')) zip.write('roads.bin', at);
  assert.throws(() => unpack(zip), /twice/);
});

test('a zip that unpacks to very much is refused', () => {
  const zip = zipOf({ ...GOOD, 'ground.bin': new Uint8Array(50e6) });
  assert.ok(zip.length < 1e5);
  assert.throws(() => unpack(zip), /larger than/);
});

test('a download is taken only with the right digest and up to a size', async (t) => {
  const zip = zipOf(GOOD);
  const url = await serveZip(t, zip);
  assert.deepEqual(new Uint8Array(await download({ url, sha256: digestOf(zip) })), zip);
  await assert.rejects(download({ url, sha256: digestOf(GOOD['roads.bin']) }), /another release/);
  const large = await serveZip(t, Buffer.alloc(21e6));
  await assert.rejects(download({ url: large, sha256: '' }), /larger than/);
});
