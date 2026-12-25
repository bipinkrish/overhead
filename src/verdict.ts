/** Whether tonight is worth going out for: how long it is dark, how much of that is clear, and in which hours. */
export interface Verdict {
  /** `unknown` without a cloud forecast. `none` when it never gets dark. */
  is: 'good' | 'mixed' | 'poor' | 'unknown' | 'none';
  /** The longest clear spell in the dark. */
  clear: [from: number, to: number] | null;
}
const STEP = 30 * 60000,
  CLEAR = 30, // percent of cloud, under which most of the sky shows
  GAPS = 65;
/** `cover` gives the percent of the sky under cloud at a moment, or null when that isn't known. */
export function verdict(dark: [number, number] | null, cover: (ms: number) => number | null): Verdict {
  if (!dark) return { is: 'none', clear: null };
  const at: { t: number; c: number }[] = [];
  for (let t = dark[0]; t <= dark[1]; t += STEP) {
    const c = cover(t);
    if (c === null) return { is: 'unknown', clear: null };
    at.push({ t, c });
  }
  let clear: Verdict['clear'] = null,
    from = -1;
  at.forEach(({ t, c }, i) => {
    if (c <= CLEAR && from < 0) from = t;
    if (from < 0 || (c <= CLEAR && i < at.length - 1)) return;
    const to = c <= CLEAR ? dark[1] : t;
    if (!clear || to - from > clear[1] - clear[0]) clear = [from, to];
    from = -1;
  });
  const long = clear ? clear[1] - clear[0] : 0,
    all = dark[1] - dark[0];
  if (long >= Math.min(2 * 36e5, all * 0.6)) return { is: 'good', clear };
  return { is: long || at.some((x) => x.c <= GAPS) ? 'mixed' : 'poor', clear };
}
