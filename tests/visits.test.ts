import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as THREE from 'three';
import { Body } from 'astronomy-engine';
import { axes } from '../src/turn.ts';
import { AU, J2000, days, moonAu } from '../src/ephem.ts';
import { across, along, title } from '../src/paths.ts';
import { CRAFT_AT, HOSTS, MISSIONS, findMissions } from '../src/missions.ts';
import { BODIES } from '../src/bodies.ts';
// @ts-ignore plain JavaScript
import { CRAFT, thin } from '../scripts/fetch-deep.mjs';
// @ts-ignore plain JavaScript
import { run as close } from '../scripts/fetch-close.mjs';

const read = (n: string) => JSON.parse(fs.readFileSync(new URL(`../public/deep/${n}.json`, import.meta.url), 'utf8')),
  plain = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
test('the Moon keeps the same face to us, nodding by up to eight degrees', () => {
  let most = 0;
  for (let k = 0; k < 60; k++) {
    const ms = Date.UTC(2026, 0, 1) + k * 5.3 * 86400000,
      n = new THREE.Vector3(),
      x = new THREE.Vector3(),
      m = moonAu(ms),
      us = new THREE.Vector3(-m[0], -m[2], m[1]).normalize();
    axes(Body.Moon, new Date(ms), n, x);
    assert.ok(Math.abs(n.dot(x)) < 1e-6);
    most = Math.max(most, (x.angleTo(us) * 180) / Math.PI);
  }
  assert.ok(most > 5 && most < 10.5, `${most}`);
});
test('flights to the Moon get there, and Artemis II goes as far as reported', () => {
  for (const r of read('journeys').rows) {
    if (r.round) continue;
    let near = 1e9,
      far = 0;
    for (let t = r.pt[0]; t < r.pt[r.pt.length - 1]; t += 0.02) {
      const p = along(r, t)!,
        m = moonAu(J2000 + t * 86400000);
      near = Math.min(near, Math.hypot(p[0] - m[0] * AU, p[1] - m[1] * AU, p[2] - m[2] * AU));
      far = Math.max(far, Math.hypot(...p));
    }
    assert.ok(near < 16000, `${r.id} only came within ${near} km`);
    if (r.id === 'artemis-2') assert.ok(Math.abs(far - 6371 - 406771) < 60, `${far}`);
  }
});
test('Mangalyaan comes in from afar and goes round Mars as ISRO reported', () => {
  const r = read('journeys').rows.find((x: { id: string }) => x.id === 'mangalyaan'),
    up = (t: number) => Math.hypot(...along(r, t)!) - 3389.5,
    from = r.pt[0] + 2; // caught by then
  let low = 1e9,
    high = 0;
  for (let t = from; t < r.pt[r.pt.length - 1]; t += 0.002) {
    low = Math.min(low, up(t));
    high = Math.max(high, up(t));
  }
  assert.equal(r.round, 'mars');
  assert.ok(up(r.pt[0]) > 70000);
  // 421.7 km by 76,993.6 km
  assert.ok(Math.abs(low - 422) < 25 && Math.abs(high - 76994) < 250, `${low} by ${high}`);
});
test('every mission has a world, a date and a place that make sense', () => {
  const ids = new Set<string>();
  for (const m of MISSIONS) {
    assert.ok(!ids.has(m.id), m.id);
    ids.add(m.id);
    assert.ok(
      BODIES.some((b) => b.id === m.at),
      m.id,
    );
    assert.ok(Date.parse(m.when) > Date.UTC(1959, 0, 1) && Date.parse(m.when) < Date.now(), m.id);
    if (m.site) assert.ok(Math.abs(m.site[0]) <= 90 && Math.abs(m.site[1]) <= 180, m.id);
    if (m.launch) assert.ok(Date.parse(m.launch) < Date.parse(m.when), m.id);
  }
  const craft = CRAFT.map((c: string[]) => c[0]);
  for (const k of Object.keys(CRAFT_AT)) assert.ok(craft.includes(k), k);
  for (const c of craft) assert.ok(!ids.has(c), c);
  assert.ok(HOSTS.has('moon'));
});
test('searching finds missions by name, nickname and agency', () => {
  const f = (q: string) => findMissions(MISSIONS, q, plain, 9).map((m) => m.id);
  assert.deepEqual(f('chandrayaan').slice(0, 3), ['chandrayaan-3', 'chandrayaan-2', 'chandrayaan-1']);
  assert.ok(f('vikram').includes('chandrayaan-3'));
  assert.ok(f('isro').length >= 5);
  assert.equal(f('mangalyaan')[0], 'mangalyaan');
  assert.equal(f("chang'e 6")[0], 'change-6');
});
test('names and sizes of asteroids', () => {
  assert.deepEqual(title({ n: '99942 Apophis (2004 MN4)' } as any), { name: 'Apophis', other: 'number 99942, 2004 MN4' });
  assert.equal(title({ n: '2026 YP' } as any).name, '2026 YP');
  assert.equal(title({ n: '153814 (2001 WN5)' } as any).name, '2001 WN5');
  const s = across({ D: null, H: 25 } as any)!;
  assert.ok(s.lo > 20 && s.lo < 35 && s.hi > 50 && s.hi < 70 && !s.sure);
  assert.equal(across({ D: null, H: null } as any), null);
});
test('thinning keeps the curve within its promise', () => {
  const r = Array.from({ length: 2000 }, (_, i) => {
      const t = i / 144,
        w = 2 * Math.PI * 12.2,
        R = 1840;
      return [
        t,
        R * Math.cos(w * t),
        R * Math.sin(w * t),
        0,
        (-R * w * Math.sin(w * t)) / 86400,
        (R * w * Math.cos(w * t)) / 86400,
        0,
      ];
    }),
    k = thin(r, 8, 86400),
    t = { pt: k.map((x: number[]) => x[0]), pv: k.flatMap((x: number[]) => x.slice(1)) };
  assert.ok(k.length < r.length * 0.8);
  for (const x of r) {
    const p = along(t, x[0])!;
    assert.ok(Math.hypot(p[0] - x[1], p[1] - x[2], p[2] - x[3]) < 8.5);
  }
});
test('close passes: one request at a time, and any refusal keeps the old file', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-')),
    now = Date.UTC(2026, 11, 23),
    T = now / 86400000 + 2440587.5 + 2;
  let open = 0,
    n = 0;
  const F = ['des', 'jd', 'dist', 'dist_min', 'v_rel', 'h', 'diameter', 'fullname'];
  const get =
    (bad = 1e9) =>
    async (u: string) => {
      assert.equal(++open, 1);
      await new Promise((k) => setTimeout(k, 0));
      open--;
      if (++n >= bad) return { status: 503, text: async () => '' };
      const q = new URL(u).searchParams;
      if (u.includes('cad.api'))
        return {
          status: 200,
          text: async () =>
            JSON.stringify(
              q.get('h-max')
                ? { count: 0 }
                : { fields: F, data: [['2026 YP', String(T), '0.00363', '0.0036', '2.32', '29.4', null, '       (2026 YP)']] },
            ),
        };
      const L: string[] = [];
      for (let t = T - 4; t <= T + 4; t += 1 / 72) L.push(`${t.toFixed(9)}, A.D. x, ${(t - T) * 200448}, 543000, 0, 2.32, 0, 0,`);
      return { status: 200, text: async () => `$$SOE\n${L.join('\n')}\n$$EOE` };
    };
  assert.equal(await close({ dir, now, get: get(), wait: 0, log: () => {} }), true);
  const a = fs.readFileSync(path.join(dir, 'close.json'), 'utf8'),
    p = JSON.parse(a).rows[0];
  assert.equal(p.n, '2026 YP');
  assert.ok(Math.abs(p.t - (T - 2451545)) < 0.001 && p.pt.length >= 2);
  assert.ok(days(now) < p.t);
  n = 0;
  assert.equal(await close({ dir, now, get: get(3), wait: 0, log: () => {} }), false);
  assert.equal(fs.readFileSync(path.join(dir, 'close.json'), 'utf8'), a);
});
