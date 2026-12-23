import test from 'node:test';
import assert from 'node:assert/strict';
import { addToCalendar, googleLink } from '../src/calendar.ts';
import type { Pass } from '../src/data.ts';
import { flybyCalendar, flybyEntry } from '../src/flybys.ts';

// From NASA/JPL's list of 23 December 2026.
const apophis: Pass = {
    id: '99942',
    n: '99942 Apophis (2004 MN4)',
    t: 10695.40629,
    km: 38011,
    lo: 38008,
    v: 7.42,
    H: 19.09,
    D: 0.34,
    far: 1,
  },
  small: Pass = { id: '2026 YO1', n: '2026 YO1', t: 9853.28, km: 958652, lo: 955637, v: 6, H: 28.168, D: null, far: 0 },
  vague: Pass = { id: '2022 BB2', n: '2022 BB2', t: 9884.3853, km: 7150205, lo: 2541245, v: 9, H: 26.54, D: null, far: 0 },
  site = 'https://example.org/map/',
  now = Date.UTC(2026, 11, 23),
  lines = (t: string) => t.replace(/\r\n /g, '').split('\r\n');

test('a flyby starts at its nearest and says how near, how fast and how big', () => {
  const l = lines(flybyCalendar([apophis], site, now));
  assert.ok(l.includes('SUMMARY:Asteroid Apophis passes the Earth\\, 38\\,000 km away'));
  assert.ok(l.some((x) => x.startsWith('DTSTART:20290413T2145')));
  const about = l.find((x) => x.startsWith('DESCRIPTION:It'))!;
  assert.match(about, /10% of the way to the Moon/);
  assert.match(about, /7\.4 km\/s/);
  assert.match(about, /about 340 m across\./);
  assert.match(about, /https:\/\/example\.org\/map\/#spaceXnear99942$/);
});
test('only what can’t be seen is called too faint', () => {
  assert.match(flybyEntry(small, site).about, /too faint to see without a telescope/);
  assert.doesNotMatch(flybyEntry(apophis, site).about, /faint/);
});
test('a path that isn’t well known is said to be so', () => {
  assert.match(flybyEntry(vague, site).about, /as near as 2\.54 million km, and the time may change/);
  assert.doesNotMatch(flybyEntry(small, site).about, /well known/);
});
test('a flyby keeps its name when its time is corrected, and another year’s is a new one', () => {
  const uid = (p: Pass) => flybyEntry(p, site).uid;
  assert.equal(uid({ ...small, t: small.t + 0.2 }), uid(small));
  assert.notEqual(uid({ ...apophis, t: apophis.t + 2600 }), uid(apophis));
  assert.match(uid(small), /^[a-z0-9-]+$/);
});

/** Press the button on a device, and see where it leads. */
function press(userAgent: string, maxTouchPoints: number, n = 1) {
  const out = { to: '', saved: '', opened: '', told: '', more: '', then: () => {} },
    fake = {
      navigator: { userAgent, maxTouchPoints },
      location: {
        set href(v: string) {
          out.to = v;
        },
      },
      open: (url: string) => void (out.opened = url),
      document: {
        createElement: () => ({
          href: '',
          download: '',
          click() {
            out.saved = this.href;
          },
        }),
      },
    },
    on = (run: () => void) => {
      const was = Object.keys(fake).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const);
      for (const [k, value] of Object.entries(fake)) Object.defineProperty(globalThis, k, { value, configurable: true });
      try {
        run();
      } finally {
        for (const [k, d] of was) d ? Object.defineProperty(globalThis, k, d) : delete (globalThis as any)[k];
      }
    };
  on(() => {
    const { say, more } = addToCalendar('Test', Array(n).fill(flybyEntry(apophis, site)), site, 'a.ics');
    Object.assign(out, { told: say, more: more?.name ?? '', then: () => on(() => more!.go()) });
  });
  return out;
}
const PHONE = 'Mozilla/5.0 (Linux; Android 16) Chrome/143.0 Mobile Safari/537.36';
test('Android opens Google Calendar with the event filled in, or its website', () => {
  const { to, saved } = press(PHONE, 5);
  assert.match(to, /^intent:\/\/calendar\.google\.com\/.*;package=com\.google\.android\.calendar;/);
  assert.equal(decodeURIComponent(to.match(/browser_fallback_url=([^;]+)/)![1]), googleLink(flybyEntry(apophis, site)));
  assert.equal(saved, '');
  const q = new URL(googleLink(flybyEntry(apophis, site))).searchParams;
  assert.match(q.get('dates')!, /^20290413T2145\d\dZ\/20290413T2200\d\dZ$/);
});
test('Google Calendar takes one event at a time, so several are saved as a file', () => {
  const { to, saved } = press(PHONE, 5, 2);
  assert.equal(to, '');
  assert.match(saved, /^blob:/);
});
test('an iPhone or iPad gets an address that Safari knows is a calendar', () => {
  for (const [ua, touch] of [
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Mobile/15E148 Safari/604.1', 5],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/19.0 Safari/605.1.15', 5],
  ] as const) {
    const p = press(ua, touch),
      { saved } = p;
    assert.match(saved, /^data:text\/calendar;charset=utf-8,BEGIN%3AVCALENDAR/);
    assert.match(decodeURIComponent(saved), /SUMMARY:Asteroid Apophis/);
    p.then();
    assert.equal(p.opened, googleLink(flybyEntry(apophis, site)));
  }
});
test('a computer opens Google Calendar and saves nothing unless asked to', () => {
  for (const ua of [
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/19.0 Safari/605.1.15',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/143.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
    'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0',
  ]) {
    const one = press(ua, 0),
      two = press(ua, 0, 2);
    assert.equal(one.opened, googleLink(flybyEntry(apophis, site)));
    assert.equal(one.saved, '');
    assert.equal(one.more, 'save a file');
    one.then();
    assert.match(one.saved, /^blob:/);
    assert.equal(two.opened, '');
    assert.match(two.saved, /^blob:/);
  }
});
test('the link to Google leaves out where you are', () => {
  const link = googleLink({ ...flybyEntry(apophis, site), place: 'Bengaluru' });
  assert.doesNotMatch(link, /Bengaluru|location/);
});
