/** What an embedded map has in place of the panel and buttons. */
import { $, utc } from './dom.ts';
import { linkNow, on } from './app.ts';
import { state } from './state.ts';

export function initFramed(): void {
  const a = document.createElement('a');
  a.id = 'open';
  a.target = '_blank';
  a.rel = 'noopener';
  a.innerHTML = '<b></b><small></small><span>Open in Overhead</span>';
  document.body.append(a);
  $<HTMLButtonElement>('brand').disabled = true;
  const [name, when] = a.children,
    put = (e: Element, t: string) => {
      if (e.textContent !== t) e.textContent = t;
    },
    show = () => {
      put(name, $('view').querySelector('h1')?.textContent?.trim() ?? '');
      put(when, utc(state.time));
      const to = new URL(linkNow(), document.baseURI).href;
      if (a.href !== to) a.href = to;
    };
  on(['view', 'selection', 'scope', 'time'], show);
  // Someone scrolling past in the article keeps scrolling. Zooming with the wheel starts once they have clicked the map.
  addEventListener('wheel', (e) => document.hasFocus() || e.stopPropagation(), { capture: true, passive: true });
}
