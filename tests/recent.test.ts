import test from 'node:test';
import assert from 'node:assert/strict';
import { forget, recents, remember, type Recent } from '../src/recent.ts';

const kept = new Map<string, string>(),
  store = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  },
  use = (s: unknown) => Object.defineProperty(globalThis, 'localStorage', { value: s, configurable: true }),
  thing = (name: string, note = ''): Recent => ({ name, note, at: { deep: name.toLowerCase() } }),
  names = () => recents().map((r) => r.name);

test('it keeps the last three, newest first, each only once', () => {
  use(store);
  for (const n of ['Mars', 'Saturn', 'Venus', 'Jupiter']) remember(thing(n));
  assert.deepEqual(names(), ['Jupiter', 'Venus', 'Saturn']);
  remember(thing('Saturn', 'world'));
  assert.deepEqual(names(), ['Saturn', 'Jupiter', 'Venus']);
  forget();
  assert.deepEqual(names(), []);
});
test('something unreadable, or no storage at all, does no harm', () => {
  use(store);
  for (const bad of ['{', '{"a":1}', '[1,null,{"name":"x"}]']) {
    kept.set('overhead.recent', bad);
    assert.deepEqual(recents(), []);
  }
  const no = () => {
    throw new Error('blocked');
  };
  use({ getItem: no, setItem: no, removeItem: no });
  remember(thing('Mars'));
  forget();
  assert.deepEqual(recents(), []);
});
