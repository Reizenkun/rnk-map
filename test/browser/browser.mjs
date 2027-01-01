/**
 * A browser for the checks, driven over its debug port. Chromium 103 is the engine inside FiveM, so use that one:
 * RNK_MAP_CHROMIUM=<path to chrome.exe> (build 1002927 of the Chromium snapshots is version 103.0.5060).
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts a browser with one page. `close` ends it. */
export async function openBrowser({ width = 1280, height = 720, scale = 1, args = [] } = {}) {
  const program = process.env.RNK_MAP_CHROMIUM;
  if (program === undefined) throw new Error('Set RNK_MAP_CHROMIUM to the path of a Chromium');
  const profile = mkdtempSync(join(tmpdir(), 'rnk-map-'));
  const browser = spawn(program, [
    '--headless=chrome',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--disable-extensions',
    `--window-size=${width},${height}`,
    ...args,
    'about:blank',
  ]);
  const address = await new Promise((resolve, reject) => {
    let text = '';
    browser.stderr.on('data', (part) => {
      text += part;
      const found = /DevTools listening on ws:\/\/([^/]+)/.exec(text);
      if (found) resolve(found[1]);
    });
    browser.once('exit', () => reject(new Error(`the browser ended: ${text.slice(-500)}`)));
  });
  const targets = await (await fetch(`http://${address}/json`)).json();
  const socket = new WebSocket(targets.find(({ type }) => type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));

  let calls = 0;
  const waiting = new Map();
  const listeners = new Set();
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id === undefined) return listeners.forEach((listener) => listener(message));
    const { resolve, reject } = waiting.get(message.id);
    waiting.delete(message.id);
    return message.error ? reject(new Error(message.error.message)) : resolve(message.result);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      calls += 1;
      waiting.set(calls, { resolve, reject });
      socket.send(JSON.stringify({ id: calls, method, params }));
    });

  /** The errors and warnings of the page. */
  const faults = [];
  listeners.add(({ method, params }) => {
    if (method === 'Runtime.exceptionThrown')
      faults.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) {
      faults.push(params.args.map((arg) => arg.value ?? arg.description).join(' '));
    }
    if (method === 'Log.entryAdded' && params.entry.level === 'error')
      faults.push(`${params.entry.text} ${params.entry.url ?? ''}`);
  });
  await Promise.all(['Page.enable', 'Runtime.enable', 'Log.enable'].map((method) => send(method)));
  const resize = (size) =>
    send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false, ...size });
  await resize({});

  return {
    send,
    faults,
    resize,
    async goto(url) {
      const loaded = new Promise((resolve) => {
        const listener = ({ method }) => {
          if (method !== 'Page.loadEventFired') return;
          listeners.delete(listener);
          resolve();
        };
        listeners.add(listener);
      });
      await send('Page.navigate', { url });
      await loaded;
    },
    /** Gives an answer of its own for the addresses that match: `answerOf(url)` returns the bytes, or null for "not found". */
    async intercept(patterns, answerOf) {
      listeners.add(({ method, params }) => {
        if (method !== 'Fetch.requestPaused') return;
        const bytes = answerOf(params.request.url);
        // The pictures of the game come without the permission to read them.
        const isPicture = params.request.url.startsWith('https://nui-img/');
        const type = isPicture ? 'image/png' : params.request.url.endsWith('.css') ? 'text/css' : 'text/javascript';
        void send('Fetch.fulfillRequest', {
          requestId: params.requestId,
          responseCode: bytes === null ? 404 : 200,
          responseHeaders: [
            ...(isPicture ? [] : [{ name: 'access-control-allow-origin', value: '*' }]),
            { name: 'content-type', value: type },
          ],
          body: Buffer.from(bytes ?? '').toString('base64'),
        });
      });
      await send('Fetch.enable', { patterns: patterns.map((urlPattern) => ({ urlPattern })) });
    },
    /** Runs a function in the page with plain values, and answers what it returns. */
    async run(fn, ...values) {
      const expression = `(${fn})(${values.map((value) => JSON.stringify(value)).join(', ')})`;
      const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    /** `type` is mousePressed, mouseMoved, mouseReleased or mouseWheel. */
    mouse: (type, x, y, more = {}) =>
      send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: 1, clickCount: 1, ...more }),
    async picture() {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      return Buffer.from(data, 'base64');
    },
    async close() {
      const ended = new Promise((resolve) => browser.once('exit', resolve));
      await Promise.race([send('Browser.close').catch(() => {}), pause(3000)]);
      socket.close();
      await Promise.race([ended, pause(3000)]);
      browser.kill();
      // Windows holds the folder for a moment. `rmSync` does not try again then.
      await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}

export { pause };
