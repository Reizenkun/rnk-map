/**
 * Builds the library into `dist` and the resource into `release`:
 *
 *   dist/rnk-map.js, rnk-map-leaflet.js, rnk-map.css and the types; dist/data, when the folder `data` holds the map files
 *   release/rnk-map       the resource, with the library and the map files in `web`
 *   release/rnk-map.zip   the same for a release; only with the map files
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { build } from 'esbuild';
import { zipSync } from 'fflate';
import { DATA_FILES, ROOT, hasData } from './data-files.mjs';

const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const dist = join(ROOT, 'dist');
const release = join(ROOT, 'release');
const resource = join(release, 'rnk-map');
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
  banner: { js: `/*! RNK Map ${version}, MIT licence, https://github.com/Reizenkun/rnk-map */` },
  logLevel: 'warning',
});

writeTypes();
cpSync(join(ROOT, 'resource', 'rnk-map'), resource, { recursive: true });
if (hasData()) {
  for (const name of readdirSync(join(ROOT, 'data')).filter((file) => /\.(bin|json)$/.test(file))) {
    cpSync(join(ROOT, 'data', name), join(dist, 'data', name));
  }
}
cpSync(dist, join(resource, 'web'), { recursive: true });
for (const name of ['LICENSE', 'NOTICE.md']) cpSync(join(ROOT, name), join(resource, name));

if (hasData()) {
  const zip = zipSync({ 'rnk-map': filesIn(resource) }, { level: 9 });
  writeFileSync(join(release, 'rnk-map.zip'), zip);
  console.log(`release/rnk-map.zip: ${(zip.length / 1e6).toFixed(1)} MB`);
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

/** A folder as the tree of files that the zip takes. */
function filesIn(folder) {
  const files = {};
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files[relative(folder, path).split(sep).join('/')] = readFileSync(path);
  }
  return files;
}
