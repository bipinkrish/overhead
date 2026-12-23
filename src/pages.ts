/**
 * Some views have a page of their own, listed in pages/list.ts. The page brings its text and links to all the others, and the links say
 * which view each one is. So the app needs no list: it reads the links.
 */
import { $ } from './dom.ts';

const words = $('words'),
  links = [...words.querySelectorAll<HTMLAnchorElement>('nav a')],
  of = (view: string) => links.find((a) => a.dataset.view === view);

/** Where the site lives, which stays the same as the address changes. */
export const SITE = new URL('.', document.baseURI).href;
/** The view this page was opened for, written as in a link. */
export const HERE = links.find((a) => a.hasAttribute('aria-current'))?.dataset.view ?? '';
/** The address of a view: its own page if it has one, else the opening page with the view after #. */
export const addressOf = (view: string) =>
  (of(view)?.getAttribute('href') ?? './') + location.search + (of(view) ? '' : '#' + view);
/** What the browser tab says there. */
export const titleOf = (view: string) => (of(view) ?? of(''))?.dataset.title ?? document.title;
/** Put this page's text at the end of the panel while its view is on show. */
export function showWords(panel: HTMLElement, view: string): void {
  if (view !== HERE) return;
  const box = panel.querySelector('.scroll:not(#words)'),
    held = words.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  words.hidden = false;
  words.classList.toggle('scroll', !box);
  (box ?? panel).append(words);
  held?.focus({ preventScroll: true });
}
