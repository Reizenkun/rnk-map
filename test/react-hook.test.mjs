/** The hook of the React example is copied into projects with any bundler. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../examples/react/src/useRnkMap.js', import.meta.url), 'utf8');

test('the React hook loads where the bundler gives no import.meta.env', async () => {
  const alone = source.replace(/^import .* from 'react';$/m, 'const [useEffect, useRef, useState] = [];');
  assert.notEqual(alone, source);
  const { useRnkMap } = await import(`data:text/javascript,${encodeURIComponent(alone)}`);
  assert.equal(typeof useRnkMap, 'function');
});
