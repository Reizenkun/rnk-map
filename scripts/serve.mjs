/** `npm start`: shows the page of the resource and the examples in a browser. Only this computer can open it. */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './data-files.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};
const FOLDERS = ['dist', 'examples', 'release', join('node_modules', 'leaflet', 'dist')];
const START = `<!doctype html><meta charset="utf-8"><title>RNK Map</title><ul>
<li><a href="/release/rnk-map/web/index.html">The page of the resource</a>
<li><a href="/examples/plain/index.html">Plain JavaScript: a dispatch panel</a>
<li><a href="/examples/leaflet/index.html">Leaflet</a></ul>`;

/** Starts the server on a port, or on the next free one. Answers its address and a function that stops it. */
export async function serve(port) {
  const server = createServer(async (request, answer) => {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname))
      .split(sep)
      .filter(Boolean)
      .join(sep);
    const send = (status, type, body) =>
      answer.writeHead(status, { 'content-type': type, 'cache-control': 'no-cache' }).end(body);
    if (path === 'favicon.ico') return send(204, 'image/x-icon');
    if (path === '.' || path === '') return send(200, TYPES['.html'], START);
    try {
      if (!FOLDERS.some((folder) => path.startsWith(folder + sep))) throw new Error('not served');
      return send(200, TYPES[extname(path)] ?? 'application/octet-stream', await readFile(join(ROOT, path)));
    } catch {
      return send(404, 'text/plain', 'not found');
    }
  });
  for (;;) {
    const isFree = await new Promise((resolve) => {
      server.once('error', () => resolve(false));
      server.listen(port, '127.0.0.1', () => resolve(true));
    });
    if (isFree) break;
    port += 1;
  }
  return { address: `http://127.0.0.1:${server.address().port}`, stop: () => server.close() };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { address } = await serve(Number(process.argv[2] ?? 8080));
  console.log(`${address}  Ctrl+C stops it.`);
}
