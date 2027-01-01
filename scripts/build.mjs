/**
 * Builds the library into `dist` and the resource into `release`:
 *
 *   dist/rnk-map.js, rnk-map-leaflet.js, rnk-map.css and the types; dist/data, when the folder `data` holds the map files
 *   release/rnk-map       the resource, with the library and the map files in `web`, and a template for a language file
 *   release/rnk-map.zip   the same for a release; only with the map files
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { build } from 'esbuild';
import { zipSync } from 'fflate';
import { readGround } from '../src/data/ground-file.ts';
import { readRoads } from '../src/routes/roads-file.ts';
import { DATA_FILES, ROOT, hasData } from './data-files.mjs';
import { nameFile } from './name-file.mjs';
import { labelsWithFullStops, roadsWithFullStops } from './full-stops.mjs';
import { placeStreetNames } from './street-names.mjs';
import { digestOf } from './take-data.mjs';

const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const dist = join(ROOT, 'dist');
const release = join(ROOT, 'release');
const resource = join(release, 'rnk-map');
// The library holds the code of earcut, and the licence of earcut wants its text in each copy.
const earcut = readFileSync(join(ROOT, 'node_modules', 'earcut', 'LICENSE'), 'utf8').trim();
rmSync(dist, { recursive: true, force: true });
rmSync(release, { recursive: true, force: true });

await build({
  absWorkingDir: ROOT,
  entryPoints: ['src/rnk-map.ts', 'src/rnk-map-leaflet.ts', { in: 'src/styles/rnk-map.css', out: 'rnk-map' }].map(
    (entry) => (typeof entry === 'string' ? { in: entry, out: entry.replace(/^src\/|\.ts$/g, '') } : entry),
  ),
  outdir: dist,
  bundle: true,
  format: 'esm',
  target: 'chrome103',
  minify: true,
  banner: {
    js: `/*!\nRNK Map ${version}, MIT licence, https://github.com/Reizenkun/rnk-map\n\nearcut, ${earcut}\n*/`,
  },
  logLevel: 'warning',
});

writeTypes();
cpSync(join(ROOT, 'resource', 'rnk-map'), resource, { recursive: true });
for (const name of readdirSync(join(ROOT, 'data')).filter((file) => /\.(bin|json)$/.test(file))) {
  cpSync(join(ROOT, 'data', name), join(dist, 'data', name));
}
if (hasData()) {
  const read = (name) => readFileSync(join(ROOT, 'data', name));
  const bufferOf = (bytes) => Uint8Array.from(bytes).buffer;
  const roads = roadsWithFullStops(read('roads.bin'));
  const labels = labelsWithFullStops(JSON.parse(read('labels.json')));
  const names = placeStreetNames(labels, readGround(bufferOf(read('ground.bin'))), readRoads(bufferOf(roads)));
  writeFileSync(join(dist, 'data', 'roads.bin'), roads);
  writeFileSync(join(dist, 'data', 'labels.json'), JSON.stringify(names));
}
cpSync(dist, join(resource, 'web'), { recursive: true });
for (const name of ['LICENSE', 'NOTICE.md']) cpSync(join(ROOT, name), join(resource, name));

if (hasData()) {
  writeFileSync(join(resource, 'names.template.json'), `${JSON.stringify(nameFile(), null, 2)}\n`);
  // One date for each version, made from its number. The same files give the same zip on each day, and a server sees the
  // files of an update as new: FXServer reads a file again only when its date changes.
  const [major, minor, patch] = version.split('.').map(Number);
  const mtime = new Date(2025 + major, minor, 1 + patch);
  const zip = zipSync({ 'rnk-map': filesIn(resource) }, { level: 9, mtime });
  writeFileSync(join(release, 'rnk-map.zip'), zip);
  console.log(`release/rnk-map.zip: ${(zip.length / 1e6).toFixed(1)} MB, SHA-256 ${digestOf(zip)}`);
} else {
  console.log(
    `No map files in data/ (${DATA_FILES.join(', ')}): built without them and without a zip. See data/README.md`,
  );
}

/** The three type files of the public API. The other ones describe the inside of the library. */
function writeTypes() {
  mkdirSync(join(ROOT, 'node_modules', '.cache'), { recursive: true });
  const folder = mkdtempSync(join(ROOT, 'node_modules', '.cache', 'types-'));
  const tsc = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
  const options = [
    '--noEmit',
    'false',
    '--declaration',
    '--emitDeclarationOnly',
    '--rootDir',
    'src',
    '--outDir',
    folder,
  ];
  execFileSync(process.execPath, [tsc, '--project', join(ROOT, 'tsconfig.build.json'), ...options], {
    stdio: 'inherit',
    cwd: ROOT,
  });
  for (const name of ['api', 'rnk-map', 'rnk-map-leaflet']) {
    const text = readFileSync(join(folder, `${name}.d.ts`), 'utf8');
    writeFileSync(join(dist, `${name}.d.ts`), text.replaceAll(/(from '\.\/[\w-]+)\.ts'/g, "$1.js'"));
  }
  rmSync(folder, { recursive: true });
}

/** A folder as the files that the zip takes, always in the same order. */
function filesIn(folder) {
  const paths = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  const named = paths.map((path) => [relative(folder, path).split(sep).join('/'), readFileSync(path)]);
  return Object.fromEntries(named.sort(([a], [b]) => (a < b ? -1 : 1)));
}
