/** The buttons at the top right. On a phone most of them wait behind three dots; elsewhere there is room for all of them. */
import { $ } from './dom.ts';
import { phone, sheetTo } from './sheet.ts';

type Rows = Record<'nav' | 'tools', string[]>;
const WIDE: Rows = {
    nav: ['n-search', 't-image', 'n-hud'],
    tools: ['t-opts', 't-share', 't-about', 'n-line', 'n-me', 'n-iss', 'n-1', 'n-pov', 'n-install'],
  },
  FOLDED: Rows = {
    nav: ['n-search', 'n-pov', 'n-more'],
    tools: ['n-me', 'n-iss', 'n-1', 'n-line', 't-image', 't-opts', 't-share', 'n-hud', 't-about', 'n-install'],
  },
  // with the controls away, the eye that brings them back takes the place of the dots
  AWAY: Rows = {
    nav: ['n-search', 'n-pov', 'n-hud'],
    tools: ['n-me', 'n-iss', 'n-1', 'n-line', 't-image', 't-opts', 't-share', 'n-more', 't-about', 'n-install'],
  };

const isOpen = () => 'more' in document.body.dataset;
function set(open: boolean): void {
  if (open === isOpen()) return;
  document.body.toggleAttribute('data-more', open);
  const b = $('n-more'),
    t = open ? 'Close' : 'More';
  b.setAttribute('aria-expanded', String(open));
  b.setAttribute('aria-label', t);
  b.title = t;
  if (open) sheetTo('half'); // pulled all the way up, it would lie under them
}
/** Whether the lower rows are on the screen. */
export const unfolded = () => !phone() || isOpen();
/** Put the lower rows away. False if they already were. */
export function fold(): boolean {
  const was = isOpen();
  set(false);
  return was;
}
let now: Rows | null = null;
/** Deal the buttons out for this width, and for whether the controls are away. */
export function deal(): void {
  const rows = !phone() ? WIDE : document.body.dataset.hud === 'off' ? AWAY : FOLDED;
  if (rows === now) return;
  now = rows;
  fold();
  $('n-more').hidden = rows !== FOLDED;
  $('nav').append(...rows.nav.map($));
  $('tools').append(...rows.tools.map($));
}
export function initFold(): void {
  // over everything but the buttons, so a tap outside them only closes them
  const veil = document.createElement('div');
  veil.id = 'veil';
  veil.onpointerup = veil.onpointercancel = () => fold();
  $('tools').before(veil);
  $('n-more').onclick = () => set(!isOpen());
  for (const id of ['nav', 'tools'])
    $(id).addEventListener(
      'click',
      (e) => {
        const b = (e.target as Element).closest('button');
        if (b && b.id !== 'n-more') fold();
      },
      true, // before the button's own work, which may redraw it
    );
  addEventListener('resize', deal);
  deal();
}
/** A box opened by one of the buttons has closed. `had` when the keyboard was in it, which then goes back to that button or the dots it is behind. */
export function giveBack(opener: string, had: boolean): void {
  const b = $(opener);
  b?.setAttribute('aria-expanded', 'false');
  if (had) (b?.closest('#tools') && !unfolded() ? $('n-more') : b)?.focus({ preventScroll: true });
}
