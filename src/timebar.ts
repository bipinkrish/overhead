/** The slim timeline and the distance scale. */
import { $, icon, span } from './dom.ts';
import {
  app,
  centre,
  goLive,
  on,
  openGalaxy,
  openSight,
  toEverything,
  openStar,
  toHole,
  rateText,
  rates,
  setRate,
  setTime,
  setWhole,
  toDeep,
  togglePlay,
} from './app.ts';
import { LY_KM } from './stars.ts';
import { CONFIG } from './config.ts';
import { sunElevation } from './astro.ts';
import { state } from './state.ts';
import { E, K, U, mixLog } from './scales.ts';
let bandKey = '';
/** Three days either way near the Earth. In the Solar System a year, then more as you travel further from today. */
const reach = () => {
  if (state.view === 'earth') return CONFIG.timeRangeMs;
  const y = 365.25 * 86400000,
    d = Math.abs(state.time - Date.now());
  return d < 0.96 * y ? y : d < 4.8 * y ? 5 * y : CONFIG.spaceRangeMs;
};
const range = () => [Date.now() - reach(), Date.now() + reach()];
export function initTime(): void {
  $('time').innerHTML =
    `<div class="play"><button id="pp" type="button"></button><button class="st" id="sl" type="button" aria-label="Slower">${icon('slower')}</button><output id="rate" aria-label="Speed" tabindex="0"></output><button class="st" id="fa" type="button" aria-label="Faster">${icon('faster')}</button></div><div id="track" role="slider" tabindex="0" aria-label="Time" aria-valuemin="-72" aria-valuemax="72"><canvas></canvas></div><div class="clock"><span id="loc"></span><div class="r2"><small id="utc"></small><button id="goLive" type="button" hidden>Back to live</button></div></div>`;
  $('pp').onclick = togglePlay;
  const step = (d: number) => {
    const R = rates(),
      i = R.reduce((a, r, k) => (Math.abs(r - state.rate) < Math.abs(R[a] - state.rate) ? k : a), 0);
    setRate(R[Math.max(0, Math.min(R.length - 1, i + d))]);
  };
  $('sl').onclick = () => step(-1);
  $('fa').onclick = () => step(1);
  $('rate').onclick = () => {
    if (innerWidth < 761) {
      const R = rates();
      setRate(R[(R.indexOf(state.rate) + 1) % R.length]);
    }
  };
  $('goLive').onclick = goLive;
  const t = $('track');
  let d = false;
  const to = (x: number) => {
    const b = t.getBoundingClientRect(),
      [a, z] = range();
    const v = a + ((x - b.left) / b.width) * (z - a);
    if (Math.abs(((v - Date.now()) / (z - a)) * b.width) < 5) goLive();
    else setTime(v);
  };
  t.addEventListener('pointerdown', (e) => {
    d = true;
    t.setPointerCapture(e.pointerId);
    to(e.clientX);
  });
  t.addEventListener('pointermove', (e) => {
    if (d) to(e.clientX);
  });
  for (const k of ['pointerup', 'pointercancel']) t.addEventListener(k, () => (d = false));
  t.addEventListener('keydown', (e) => {
    const s = { ArrowLeft: -1, ArrowRight: 1, PageDown: -12, PageUp: 12 }[e.key];
    if (s) {
      e.preventDefault();
      e.stopPropagation();
      setTime(state.time + s * (state.view !== 'earth' ? 86400000 * (e.shiftKey ? 30 : 1) : e.shiftKey ? 3600000 : 600000));
    }
    if (e.key === 'Home') goLive();
  });
  on('time', draw);
  on(['scope', 'view'], () => {
    bandKey = '';
    draw();
  });
  addEventListener('resize', () => {
    bandKey = '';
    draw();
  });
  draw();
}
let band: HTMLCanvasElement | null = null;
function draw(): void {
  const pp = $('pp'),
    on2 = state.playing;
  if (pp.dataset.s !== String(on2)) {
    pp.dataset.s = String(on2);
    pp.innerHTML = icon(on2 ? 'pause' : 'play');
    pp.setAttribute('aria-label', on2 ? 'Pause' : 'Play');
  }
  $('rate').textContent = rateText();
  $('goLive').hidden = state.live;
  $('utc').hidden = !state.live;
  const d = new Date(state.time),
    phone = innerWidth < 761,
    hm = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  $('loc').textContent =
    state.view !== 'earth'
      ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) +
        (state.live || phone ? '' : `, ${hm}`)
      : phone
        ? state.live
          ? hm
          : `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${hm}`
        : d
            .toLocaleString('en-GB', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })
            .replace(',', '')
            .replace(',', '');
  $('utc').textContent =
    `${d.toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', ...(phone ? {} : { second: '2-digit' }) })} UTC`;
  const t = $('track'),
    c = t.querySelector('canvas')!,
    w = t.clientWidth,
    h = t.clientHeight,
    q = Math.min(2, devicePixelRatio || 1);
  if (!w) return;
  if (c.width !== Math.round(w * q)) {
    c.width = Math.round(w * q);
    c.height = Math.round(h * q);
    bandKey = '';
  }
  const x = c.getContext('2d')!,
    [a, z] = range(),
    X = (m: number) => ((m - a) / (z - a)) * w,
    y = h / 2 - 4;
  const deep = state.view !== 'earth';
  // Night at the chosen place shows as a break in the line's light.
  const [la, lo] = centre(),
    key = `${deep},${la},${lo},${w},${deep ? z - a : Math.floor(a / 1800000)}`;
  if (key !== bandKey) {
    bandKey = key;
    band = document.createElement('canvas');
    band.width = Math.ceil(w);
    band.height = 1;
    const b = band.getContext('2d')!;
    for (let i = 0; i < w; i++) {
      const k = deep ? 0.35 : Math.max(0, Math.min(1, (sunElevation(la, lo, a + (i / w) * (z - a)) + 9) / 16));
      b.fillStyle = `rgba(${150 + 60 * k},${182 + 34 * k},232,${0.16 + 0.62 * k})`;
      b.fillRect(i, 0, 1, 1);
    }
  }
  x.setTransform(q, 0, 0, q, 0, 0);
  x.clearRect(0, 0, w, h);
  x.drawImage(band!, 0, y - 1, w, 2);
  x.font = `400 13px Anek, sans-serif`;
  x.textAlign = 'center';
  x.fillStyle = '#9dabc3';
  let last = -99;
  if (deep) {
    const yrs = (z - a) / 31557600000,
      months = yrs < 3,
      stepY = yrs < 12 ? 1 : 10,
      d0 = new Date(a);
    for (
      let c = new Date(
        Date.UTC(
          months ? d0.getUTCFullYear() : Math.ceil(d0.getUTCFullYear() / stepY) * stepY,
          months ? d0.getUTCMonth() + 1 : 0,
          1,
        ),
      );
      c.getTime() < z;
      c = new Date(Date.UTC(c.getUTCFullYear() + (months ? 0 : stepY), months ? c.getUTCMonth() + 3 : 0, 1))
    ) {
      const px = X(c.getTime());
      if (px < 14 || px > w - 14) continue;
      x.fillRect(px, y - 4, 1, 8);
      if (px - last > 46) {
        x.fillText(
          months
            ? c.toLocaleDateString(
                'en-GB',
                c.getUTCMonth() < 3 ? { month: 'short', year: '2-digit', timeZone: 'UTC' } : { month: 'short', timeZone: 'UTC' },
              )
            : String(c.getUTCFullYear()),
          px,
          h - 3,
        );
        last = px;
      }
    }
  } else {
    const dd = new Date(a);
    dd.setHours(24, 0, 0, 0);
    for (let m = dd.getTime(); m < z; m += 86400000) {
      x.fillRect(X(m), y - 4, 1, 8);
      const mid = X(m + 43200000);
      if (mid < w - 14 && mid - last > 34) {
        x.fillText(
          new Date(m + 43200000).toLocaleDateString(
            'en-GB',
            w > 420 ? { weekday: 'short', day: 'numeric' } : { weekday: w > 230 ? 'short' : 'narrow' },
          ),
          mid,
          h - 3,
        );
        last = mid;
      }
    }
  }
  const n = X(Date.now());
  if (!state.live) {
    x.fillStyle = '#8fbcff';
    x.fillRect(n - 0.5, y - 7, 1, 14);
  }
  const p = X(state.time);
  x.fillStyle = '#04070f';
  x.beginPath();
  x.arc(p, y, 9, 0, 7);
  x.fill();
  x.fillStyle = state.live ? '#8fbcff' : '#e8eefa';
  x.beginPath();
  x.arc(p, y, 5.5, 0, 7);
  x.fill();
  t.setAttribute('aria-valuenow', ((state.time - Date.now()) / 3600000).toFixed(1));
  t.setAttribute(
    'aria-valuetext',
    state.live ? 'Live' : `${span(Math.abs(state.time - Date.now()))} ${state.time > Date.now() ? 'ahead' : 'ago'}`,
  );
}

// ---------- distance scale ----------
// One log ruler from low orbit to a billion light-years. The marker is you; the ticks on its left are every satellite, by height.
const L0 = Math.log10(200),
  L1 = Math.log10(1.2e24),
  Y = (km: number) => (Math.log10(Math.max(km, 200)) - L0) / (L1 - L0);
const orbitAt = (km: number, room: number) => {
  if (state.scope !== 'earth' && state.view !== 'earth') setWhole(false);
  app.cosmos.toEarth(1 + km / 6371 + room);
};
const byName = async (n: string) => {
  await app.stars.load().catch(() => {});
  for (const [i, e] of app.stars.names) if (e.n[0] === n) return openStar(i);
};
const bySight = async (n: string) => {
  await app.won.load().catch(() => {});
  const i = app.won.id(n);
  if (i >= 0) void openSight(i);
};
const byGalaxy = async (n: string) => {
  await app.gal.load().catch(() => {});
  const i = app.gal.id(n);
  if (i >= 0) void openGalaxy(i);
};
const MARKS: [string, number, () => void][] = [
  ['Oldest light', 4.51e10 * LY_KM, () => void toEverything()],
  ['3C 273', 2.17e9 * LY_KM, () => void bySight('3c273')],
  ['Virgo Cluster', 5.4e7 * LY_KM, () => void byGalaxy('NGC 4486')],
  ['Andromeda', 2.45e6 * LY_KM, () => void byGalaxy('NGC 224')],
  ['Galactic centre', 26996 * LY_KM, () => void toHole()],
  ['Betelgeuse', 498 * LY_KM, () => void byName('Betelgeuse')],
  ['Sirius', 8.6 * LY_KM, () => void byName('Sirius')],
  ['Neptune', 4.4e9, () => void toDeep('neptune')],
  ['Sun', 1.48e8, () => void toDeep('sun')],
  ['Moon', 384400, () => void toDeep('moon')],
  ['Geostationary', 35786, () => orbitAt(35786, 4.4)],
  ['Low orbit', 550, () => orbitAt(550, 0.4)],
];
let histo: number[] = [];
export function initScale(): void {
  const s = $('scale');
  s.innerHTML =
    '<canvas></canvas>' +
    MARKS.map(
      ([n, k], i) =>
        `<button type="button" data-m="${i}" style="bottom:${(Y(k) * 100).toFixed(2)}%" aria-label="Go to ${n}">${n}</button>`,
    ).join('');
  s.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-m]') as HTMLElement | null;
    if (b) MARKS[+b.dataset.m!][2]();
  });
  on('data', () => {
    histo = new Array(110).fill(0);
    for (const k of app.sats) histo[Math.min(109, Math.floor(Y((k.perigee + k.apogee) / 2) * 110))]++;
  });
  on('time', rule);
}
/** How far the camera is from the Earth, in real kilometres. Out in the squeezed system this undoes the squeeze. */
function viewKm(): number {
  if (app.cosmos.sysI) return Math.max(app.cosmos.lightYears, app.stars.ready ? app.stars.pivot.value.length() : 0) * LY_KM;
  if (app.cosmos.lightYears > 0.02) return app.cosmos.lightYears * LY_KM;
  const c = app.cosmos;
  if (c.focus === 'earth' && c.out < 0.02) {
    const t = c.scaleTau,
      far = 0.3 * (Math.exp(Math.min(c.dist, 40) / K) - 1) * 1.496e8;
    return Math.max(0.03, c.distR - 1) * 6371 * (t > 0.98 ? 1 : 0) || mixLog(far, (c.dist - E) / U, t);
  }
  if (c.out < 0.5) return Math.max(3e5, app.space.facts(c.focus, state.time)?.earth ?? 1e9);
  return state.trueScale ? (c.dist * 0.4) / U : 0.3 * (Math.exp((Math.min(c.dist, 64) * 0.7) / K) - 1) * 1.496e8;
}
let my = -1;
function rule(): void {
  const s = $('scale');
  s.style.visibility = app.globe.mode === 'sky' || !app.cosmos ? 'hidden' : '';
  const c = s.querySelector('canvas')!,
    w = s.clientWidth,
    h = s.clientHeight,
    q = Math.min(2, devicePixelRatio || 1);
  if (!w) return;
  if (c.width !== w * q || c.height !== h * q) {
    c.width = w * q;
    c.height = h * q;
  }
  const x = c.getContext('2d')!,
    X = w - 6;
  x.setTransform(q, 0, 0, q, 0, 0);
  x.clearRect(0, 0, w, h);
  const m = Math.max(...histo, 1);
  histo.forEach((v, i) => {
    if (!v) return;
    const l = 2 + Math.sqrt(v / m) * 9;
    x.fillStyle = 'rgba(143,188,255,.55)';
    x.fillRect(X - l, h - ((i + 0.5) / 110) * h, l, 1.2);
  });
  x.fillStyle = 'rgba(152,182,232,.34)';
  x.fillRect(X, 0, 1, h);
  for (let p = 3; p < 25; p++) {
    const y = h - Y(10 ** p) * h;
    x.fillRect(X, y, 4, 1);
  }
  const want = h - Y(viewKm()) * h;
  my = my < 0 || app.globe.reduced ? want : my + (want - my) * 0.5;
  x.fillStyle = '#e8eefa';
  x.beginPath();
  x.arc(X + 0.5, my, 3.6, 0, 7);
  x.fill();
}
