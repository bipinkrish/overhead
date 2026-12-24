/** Phone layout: a sheet with three resting places. The globe recentres in the space that is left. */
import { $ } from './dom.ts';
import { app } from './app.ts';
export type Snap = 'peek' | 'half' | 'full';
let snap: Snap = 'half',
  y = 0,
  H = 0;
const phone = () => innerWidth < 761;
const top = (s: Snap) => {
  const full = innerHeight * 0.92;
  return s === 'full' ? 0 : s === 'half' ? full - innerHeight * 0.47 : full - 178;
};
export function sheetTo(s: Snap): void {
  snap = s;
  layoutSheet();
}
export function layoutSheet(): void {
  const p = $('panel'),
    g = app.cosmos;
  if (!g) return;
  if (document.body.dataset.hud === 'off' || 'pov' in document.body.dataset) {
    g.offTo = { x: 0, y: 0 };
    return;
  }
  if (!phone()) {
    p.style.removeProperty('--y');
    $('time').style.opacity = $('tools').style.visibility = '';
    const w = innerWidth,
      dx = w > 1500 ? 150 : w > 1000 ? 128 : 100;
    g.offTo = { x: dx, y: 0 };
    return;
  }
  H = innerHeight * 0.92;
  y = top(snap);
  set(y);
}
function set(v: number): void {
  const p = $('panel'),
    t = Math.round(innerHeight - H + v); // on a whole pixel, or a line shows where the sheet meets the shade above it
  y = v = t - innerHeight + H;
  p.style.setProperty('--y', `${v}px`);
  document.documentElement.style.setProperty('--sheetTop', `${t}px`);
  document.documentElement.style.setProperty('--hid', `${v}px`);
  const g = app.cosmos,
    o = { x: 0, y: -(innerHeight - Math.max(t, innerHeight * 0.38)) / 2 + 6 };
  g.offTo = o;
  $('time').style.opacity = t < innerHeight * 0.3 ? '0' : '1';
  $('time').style.pointerEvents = t < innerHeight * 0.3 ? 'none' : '';
  $('tools').style.visibility = t < innerHeight * 0.3 ? 'hidden' : '';
}
export function initSheet(): void {
  const p = $('panel'),
    b = $('grab');
  let y0 = 0,
    s0 = 0,
    v = 0,
    ly = 0,
    lt = 0,
    moved = false,
    id = -1;
  const down = (e: PointerEvent) => {
    if (!phone()) return;
    id = e.pointerId;
    y0 = ly = e.clientY;
    s0 = y;
    v = 0;
    lt = e.timeStamp;
    moved = false;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    const d = e.clientY - y0;
    if (!moved && Math.abs(d) < 6) return;
    if (!moved) {
      moved = true;
      p.classList.add('drag');
      $('time').classList.add('drag');
      try {
        p.setPointerCapture(id);
      } catch {
        /* gone */
      }
    }
    v = (e.clientY - ly) / Math.max(1, e.timeStamp - lt);
    ly = e.clientY;
    lt = e.timeStamp;
    set(Math.max(0, Math.min(top('peek') + 30, s0 + d)));
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    p.classList.remove('drag');
    $('time').classList.remove('drag');
    if (!moved) return;
    const aim = y + v * 170,
      o = (['full', 'half', 'peek'] as Snap[]).sort((a, c) => Math.abs(top(a) - aim) - Math.abs(top(c) - aim));
    sheetTo(o[0]);
    const stop = (q: Event) => {
      q.stopPropagation();
      q.preventDefault();
    };
    p.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => p.removeEventListener('click', stop, { capture: true } as any), 60);
  };
  const can = (e: PointerEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('input,.dual')) return false;
    const s = t.closest('.scroll');
    return !s || e.pointerType === 'mouse' ? !s : false;
  };
  p.addEventListener('pointerdown', (e) => {
    if (can(e)) down(e);
  });
  p.addEventListener('pointermove', move);
  p.addEventListener('pointerup', up);
  p.addEventListener('pointercancel', up);
  b.addEventListener('click', () => {
    if (phone()) sheetTo(snap === 'peek' ? 'half' : snap === 'half' ? 'full' : 'half');
  });
}
