import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { choices, keep } from '../src/options.ts';

const put = (v: unknown) => Object.defineProperty(globalThis, 'localStorage', { value: v, configurable: true });
const box = (text: string | null = null) => ({ getItem: () => text, setItem: (_: string, v: string) => void (text = v) });

test('a choice in Options is there on the next visit, and only what was touched is saved', () => {
  put(box());
  assert.deepEqual(choices(), {});
  keep('satellites', false);
  keep('zone', true);
  keep('satellites', true);
  assert.deepEqual(choices(), { satellites: true, zone: true });
});
test('damaged or blocked storage means the usual options, not a broken page', () => {
  for (const bad of ['{', 'null', '7', '{"satellites":"no"}']) {
    put(box(bad));
    assert.deepEqual(choices(), {});
  }
  const no = () => {
    throw new Error('blocked');
  };
  put({ getItem: no, setItem: no });
  keep('satellites', false);
  assert.deepEqual(choices(), {});
});
test('the tagline reads the same everywhere it is used', () => {
  for (const f of ['index.html', 'README.md', 'package.json', 'pages/build.ts', 'scripts/cards.mjs'])
    assert.match(fs.readFileSync(f, 'utf8'), /Explore from the edge of the universe to the satellites overhead/, f);
});
