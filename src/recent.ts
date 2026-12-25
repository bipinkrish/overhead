/** The last few things opened from the search box, kept in this browser only. */
import type { Place } from './state.ts';

/** Told in words that stay true: satellites, stars and galaxies are renumbered whenever their lists are made again. */
export type Where =
  | { sat: number } // its NORAD number
  | { land: string }
  | { spot: Place }
  | { deep: string }
  | { stars: string } // as links write them
  | { galaxies: string };
export interface Recent {
  name: string;
  /** What it is, in the small print beside it. */
  note: string;
  at: Where;
}
export const MOST = 3;
const KEY = 'overhead.recent',
  same = (a: Recent, b: Recent) => JSON.stringify(a.at) === JSON.stringify(b.at),
  fits = (r: any): r is Recent => typeof r?.name === 'string' && typeof r.note === 'string' && !!r.at && typeof r.at === 'object';

export function recents(): Recent[] {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(l) ? l.filter(fits).slice(0, MOST) : [];
  } catch {
    return []; // nothing readable, or storage is blocked
  }
}
/** The newest first, and each only once. */
export function remember(r: Recent): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([r, ...recents().filter((x) => !same(x, r))].slice(0, MOST)));
  } catch {
    /* storage is full or blocked, so nothing is kept */
  }
}
export function forget(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing was kept either */
  }
}
