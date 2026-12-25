/** Text that sits on the scene: planets, moons, constellations, compass points and the chosen satellite. */
import * as THREE from 'three';
import { $ } from './dom.ts';
import { app, current } from './app.ts';
import { D2R, ecef } from './astro.ts';
import { unfolded } from './fold.ts';
import { pads } from './happenings.ts';
import { world } from './globe.ts';
import { state } from './state.ts';
interface T {
  text: string;
  x: number;
  y: number;
  cls: string;
  rank: number;
  dy: number;
}
/** All the words that sit on the scene, on or off together. What they belong to can still be tapped. */
export const words = { on: true };
const pool: HTMLSpanElement[] = [],
  size = new Map<string, number>();
let last = 0;
const width = (t: string, big: boolean) => {
  const k = t + big;
  let w = size.get(k);
  if (!w) size.set(k, (w = t.length * (big ? 8 : 7) + 16));
  return w;
};
export function labels(now: number): void {
  if (now - last < 30) return;
  last = now;
  const box = $('labels');
  if (box.hidden === words.on) box.hidden = !words.on;
  if (!words.on) return;
  let n = 0;
  for (const t of placed(document.body.dataset.hud === 'off' || app.globe.clear)) {
    let e = pool[n++];
    if (!e) {
      e = document.createElement('span');
      box.append(e);
      pool.push(e);
    }
    if (e.textContent !== t.text) e.textContent = t.text;
    if (e.className !== t.cls) e.className = t.cls;
    e.style.transform = `translate(${t.x.toFixed(1)}px,${t.y.toFixed(1)}px) translateX(-50%)`;
    e.style.opacity = '1';
  }
  for (let i = n; i < pool.length; i++) pool[i].style.opacity = '0';
}
/** The words that fit, the most important first. x is the middle of each and y its top. `bare` when no panel or buttons are in the way. */
export function placed(bare: boolean): { text: string; cls: string; x: number; y: number }[] {
  const out: T[] = [],
    g = app.globe,
    c = app.cosmos,
    sp = app.space,
    W = innerWidth,
    H = innerHeight,
    cam = c.camera.position,
    sky = g.mode === 'sky' && !!state.place,
    see = g.clear; // through the ground too
  const o = g.camera.position;
  let U = new THREE.Vector3();
  if (sky) {
    const [E, N, u] = g.axes();
    U = u;
    for (const [t, a] of [
      ['North', 0],
      ['East', 90],
      ['South', 180],
      ['West', 270],
    ] as const) {
      const s = g.project(
        o
          .clone()
          .addScaledVector(N, Math.cos(a * D2R))
          .addScaledVector(E, Math.sin(a * D2R))
          .addScaledVector(U, 0.012),
      );
      if (s) out.push({ text: t, x: s.x, y: s.y, cls: 'card', rank: 300, dy: 14 });
    }
    if (app.mark) {
      const { az, el } = app.mark.at(),
        c = Math.cos(el * D2R),
        s = g.project(
          o
            .clone()
            .addScaledVector(N, c * Math.cos(az * D2R))
            .addScaledVector(E, c * Math.sin(az * D2R))
            .addScaledVector(U, Math.sin(el * D2R)),
        );
      if (s && el > 0) out.push({ text: app.mark.name, x: s.x, y: s.y, cls: 'craft', rank: 350, dy: 0 });
    }
    const p = [0, 0, 0];
    [...current.b, ...current.a.filter((r) => r.s.bright).slice(0, 8)].slice(0, 12).forEach((r, i) => {
      if (g.emphTo[r.s.i] < 0.5 || !g.at(r.s.i, state.time, p)) return;
      const s = g.project(world(p));
      if (s) out.push({ text: r.s.name, x: s.x, y: s.y, cls: 'sat', rank: 200 - i, dy: 13 });
    });
  } else if (state.selected >= 0 && g.mode === 'orbit' && state.view === 'earth') {
    const s = g.project(world(g.satPos));
    if (s) out.push({ text: app.sats[state.selected].name, x: s.x, y: s.y, cls: 'big', rank: 400, dy: 26 });
  }
  if (!sky && g.dist < 14)
    for (const [i, q] of pads().entries()) {
      const w = world(ecef(q.lat, q.lon)),
        s = w.dot(o) > 1.02 ? g.project(w) : null; // on the near side
      if (s) out.push({ text: q.name, x: s.x, y: s.y, cls: 'craft', rank: 240 - i, dy: 0 });
    }
  U = U.applyQuaternion(g.root.quaternion);
  const st = app.stars,
    conOn = !!c.sky && (c.sky.lineAlpha > 0.02 || (st.stage > 0.5 && sp.showCon && !c.sysI && c.lightYears < 3));
  for (const q of c.shellLabels()) {
    const s = c.project(q.pos);
    if (s) out.push({ text: q.text, x: s.x, y: s.y, cls: 'shell', rank: 60, dy: 0 });
  }
  for (const l of c.labels()) {
    if (sky && !see && l.pos.clone().sub(cam).normalize().dot(U) < 0.02) continue;
    const s = c.project(l.pos);
    if (!s || (!see && c.hides(l.pos, l.id))) continue;
    const r = l.cls === 'craft' ? 0 : Math.min(400, c.px2(l.id));
    if (r > H * 0.16) continue;
    out.push({ text: l.text, x: s.x, y: s.y, cls: l.cls, rank: l.rank, dy: r + 13 + (l.dy ?? 0) });
  }
  if (conOn && c.sky) {
    const p = new THREE.Vector3();
    for (const l of c.sky.labels) {
      p.copy(l.dir).applyEuler(c.sky.group.rotation);
      if (sky && !see && p.dot(U) < 0.06) continue;
      p.multiplyScalar(c.away).add(cam);
      if (!see && c.hides(p, '')) continue;
      const s = c.project(p);
      if (s) out.push({ text: l.name, x: s.x, y: s.y, cls: 'con', rank: 10 - l.rank, dy: 0 });
    }
  }
  // Held up as a window, there is room for these. Elsewhere they wait until you are out among the stars.
  if (sky && see)
    for (const { i, dir } of app.won.inSky()) {
      const s = c.toward(dir),
        { n, r, ly } = app.won.list[i];
      if (s) out.push({ text: n, x: s.x, y: s.y, cls: 'deep', rank: 4 + 20 * ((r ?? 0) / ly), dy: 0 });
    }
  out.sort((a, b) => b.rank - a.rank);
  const used: [number, number, number, number][] = [],
    fit: ReturnType<typeof placed> = [];
  const tb = see || unfolded() ? $(see ? 'p-goal' : 'tools')?.getBoundingClientRect() : null,
    panel = W > 760 && !bare ? $('panel').getBoundingClientRect() : null,
    lim = see ? H - 130 : bare ? H - 24 : W > 760 ? H - 84 : $('panel').getBoundingClientRect().top - 62;
  for (const t of out) {
    const w = width(t.text, t.cls === 'big'),
      x = t.x - w / 2,
      y = t.y + t.dy - 9;
    if (x < 4 || x + w > W - 4 || y < 58 || y > lim) continue;
    if (panel && x < panel.right + 12 && y > 70) continue;
    if (W > 760 && !bare && x + w > W - 128 && Math.abs(y - H / 2) < 180) continue;
    if ((see || !bare) && tb && x < tb.right && x + w > tb.left && y < tb.bottom && y + 18 > tb.top) continue;
    if (used.some((u) => x < u[2] && x + w > u[0] && y < u[3] && y + 18 > u[1])) continue;
    used.push([x - 4, y - 2, x + w + 4, y + 20]);
    if (fit.push({ text: t.text, cls: t.cls, x: t.x, y }) > 70) break;
  }
  return fit;
}
