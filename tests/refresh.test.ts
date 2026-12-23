import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-ignore plain JavaScript
import { GROUPS, run } from '../scripts/refresh.mjs';

/** Two made-up groups, a made-up site, and a check that wants every file to say "good". */
const now = Date.UTC(2026, 11, 23),
  H = 3600e3,
  log = () => {},
  text = (d: string, f: string) => fs.readFileSync(path.join(d, f), 'utf8');
const world = (o: { site?: Record<string, string>; says?: () => Record<string, string> | false; status?: number } = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-')),
    asked: string[] = [],
    seen: string[] = [];
  const group = (id: string, files: string[], whole = false) => ({
    id,
    name: id,
    every: 20 * H,
    whole,
    files,
    made: (d: string) => +text(d, files[0]).split(' ')[1],
    fetch: async (d: string) => {
      asked.push(id);
      const s = (o.says ?? (() => Object.fromEntries(files.map((f) => [f, `good ${now}`]))))();
      if (!s) return false;
      for (const [f, t] of Object.entries(s)) if (files.includes(f)) fs.writeFileSync(path.join(d, f), t);
      return true;
    },
  });
  const groups = [group('a', ['a1', 'a2']), group('b', ['b1', 'b2'], true)],
    check = (g: any, d: string) => g.files.every((f: string) => text(d, f).startsWith('good'));
  const get = async (u: string) => {
    seen.push(u);
    const f = new URL(u).pathname.split('/').pop()!;
    if (o.status) return { status: o.status };
    const t = o.site?.[f];
    return t === undefined ? { status: 404 } : { status: 200, arrayBuffer: async () => new TextEncoder().encode(t).buffer };
  };
  return {
    dir,
    asked,
    seen,
    go: (more = {}) => run({ dir, from: 'https://me.example/overhead/', groups, get, now, wait: 0, check, log, ...more }),
  };
};
const all = (t: string) => ({ a1: t, a2: t, b1: t, b2: t }),
  states = (o: any[]) => o.map((x) => x.state).join(' ');

test('first run: nothing on the site, so everything is fetched', async () => {
  const w = world();
  assert.equal(states(await w.go()), 'renewed renewed');
  assert.deepEqual(w.asked, ['a', 'b']);
  assert.equal(text(w.dir, 'b2'), `good ${now}`);
  assert.ok(w.seen[0].startsWith('https://me.example/overhead/a1'));
});
test('a fresh copy on the site is used as it is', async () => {
  const w = world({ site: all(`good ${now - 6 * H}`) });
  assert.equal(states(await w.go()), 'kept kept');
  assert.deepEqual(w.asked, []);
});
test('an old copy is renewed, but not when only new code goes out', async () => {
  const site = all(`good ${now - 24 * H}`),
    w = world({ site }),
    v = world({ site });
  assert.equal(states(await w.go()), 'renewed renewed');
  assert.equal(states(await v.go({ onlyMissing: true })), 'kept kept');
  assert.deepEqual(v.asked, []);
});
test('a source that refuses leaves the last copy in use', async () => {
  const site = all(`good ${now - 24 * H}`),
    w = world({ site, says: () => false }),
    o = await w.go();
  assert.equal(states(o), 'kept kept');
  assert.equal(o[0].why, 'the source refused');
  assert.equal(text(w.dir, 'a1'), site.a1);
});
test('data that fails its check is thrown away', async () => {
  const site = all(`good ${now - 24 * H}`),
    w = world({ site, says: () => all('bad') }),
    o = await w.go();
  assert.equal(states(o), 'kept kept');
  assert.equal(o[1].why, 'what came failed its check');
  assert.equal(text(w.dir, 'a1'), site.a1);
});
test('a site that is down stops the run before anything is asked', async () => {
  const w = world({ status: 503 });
  await assert.rejects(w.go(), /answered 503.*stays as it is/);
  assert.deepEqual(w.asked, []);
  assert.equal(w.seen.length, 3);
});
test('first run with a source down: files that must match are left out, the rest is kept for next time', async () => {
  const w = world({ says: () => ({ a1: `good ${now}`, b1: `good ${now}` }) });
  assert.equal(states(await w.go()), 'incomplete missing');
  assert.deepEqual(fs.readdirSync(w.dir), ['a1']);
});
test('every fetched group has a check, and nothing fetched sits among the fixed files', () => {
  for (const g of GROUPS) {
    assert.ok(fs.existsSync(`tests/live/${g.id}.test.ts`), g.id);
    for (const f of g.files) assert.ok(!fs.existsSync(`public/${f}`), f);
  }
});
