export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/**
 * Replace what a box holds without touching a field someone is using. Rebuilding the field would put the caret back at the start,
 * break a phone keyboard in the middle of a word, or drop a slider mid-drag. True when such a field was kept.
 */
export function fill(box: HTMLElement, html: string): boolean {
  const a = document.activeElement as HTMLElement | null,
    f = a && a.tagName === 'INPUT' && box.contains(a) ? a.dataset.f : undefined;
  if (!a || !f) {
    box.innerHTML = html;
    return false;
  }
  const t = document.createElement('template');
  t.innerHTML = html;
  const b = t.content.querySelector(`input[data-f="${CSS.escape(f)}"]`),
    line = (root: Node, n: Node) => {
      const l: Element[] = [];
      for (let x: Node | null = n; x && x !== root; x = x.parentNode) l.unshift(x as Element);
      return l;
    };
  const A = line(box, a),
    B = b ? line(t.content, b) : [];
  if (A.length !== B.length || A.some((e, i) => e.tagName !== B[i].tagName)) {
    box.innerHTML = html;
    return false;
  }
  let p: Node = box,
    q: Node = t.content;
  A.forEach((o, i) => {
    while (o.previousSibling) o.previousSibling.remove();
    while (o.nextSibling) o.nextSibling.remove();
    const kids = [...q.childNodes],
      at = kids.indexOf(B[i]);
    kids.slice(0, at).forEach((k) => p.insertBefore(k, o));
    kids.slice(at + 1).forEach((k) => p.appendChild(k));
    if (o !== a) for (const n of B[i].attributes) if (o.getAttribute(n.name) !== n.value) o.setAttribute(n.name, n.value);
    p = o;
    q = B[i];
  });
  return true;
}
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const P: Record<string, string> = {
  search: '<circle cx="8" cy="8" r="5.2"/><path d="m12 12 4 4"/>',
  list: '<path d="M3 4.5h12M3 9h12M3 13.5h12"/>',
  planet:
    '<circle cx="9" cy="9" r="4.2"/><path d="M5.2 11.2C2.6 12.9 1.3 14 1.8 14.6c.8 1 4.7-1 8.6-3.9s6.6-5.6 5.8-6.5c-.5-.6-2.2 0-4.5 1.3"/>',
  globe:
    '<circle cx="9" cy="9" r="6.7"/><path d="M2.5 9h13M9 2.3c2.2 2 3 4.3 3 6.7s-.8 4.7-3 6.7c-2.2-2-3-4.3-3-6.7s.8-4.7 3-6.7"/>',
  share: '<path d="M9 11.4V2.6M5.9 5.5 9 2.4l3.1 3.1M5.6 7.9H4.2v7.4h9.6V7.9h-1.4"/>',
  link: '<path d="M7.6 10.4a3 3 0 0 0 4.3 0l2.6-2.6a3 3 0 0 0-4.3-4.3l-1 1M10.4 7.6a3 3 0 0 0-4.3 0L3.5 10.2a3 3 0 0 0 4.3 4.3l1-1"/>',
  code: '<path d="M6 5 2 9l4 4M12 5l4 4-4 4"/>',
  info: '<circle cx="9" cy="9" r="6.7"/><path d="M9 8.3v4M9 5.7v.1"/>',
  more: '<path d="M4 9h.01M9 9h.01M14 9h.01" stroke-width="2.4"/>',
  x: '<path d="m4 4 10 10M14 4 4 14"/>',
  back: '<path d="M11 3.5 5.5 9l5.5 5.5"/>',
  down: '<path d="m4 6.5 5 5 5-5"/>',
  eyeoff:
    '<path d="M1.7 9S4.3 4.2 9 4.2 16.3 9 16.3 9 13.7 13.8 9 13.8 1.7 9 1.7 9z"/><circle cx="9" cy="9" r="2.1"/><path d="m3.2 14.8 11.6-11.6"/>',
  sliders:
    '<path d="M2.5 5.5h6M13 5.5h2.5M2.5 12.5h2.5M9.5 12.5h6"/><circle cx="10.8" cy="5.5" r="2.1"/><circle cx="7.2" cy="12.5" r="2.1"/>',
  path: '<circle cx="4" cy="14" r="1.6"/><circle cx="14" cy="4" r="1.6"/><path d="M5.6 14h5.2a2.5 2.5 0 0 0 0-5H7.2a2.5 2.5 0 0 1 0-5h5.2"/>',
  play: '<path d="M6 3.8v10.4l8-5.2z" fill="currentColor"/>',
  pause: '<path d="M6 4v10M12 4v10" stroke-width="2"/>',
  slower: '<path d="M4 9h10"/>',
  faster: '<path d="M4 9h10M9 4v10"/>',
  film: '<path d="M2 5h9.2v8H2zM11.2 8.2 16 5.6v6.8l-4.8-2.6"/>',
  filmoff: '<path d="M2 5h9.2v8H2zM11.2 8.2 16 5.6v6.8l-4.8-2.6M3 15.6 14.6 2.4"/>',
  install: '<path d="M9 2.4v8.2M5.8 7.6 9 10.8l3.2-3.2M3 11.4v3.8h12v-3.8"/>',
  pov: '<path d="M2.4 6V3h3M12.6 3h3v3M15.6 12v3h-3M5.4 15h-3v-3"/><circle cx="9" cy="9" r="2.5"/>',
  station: '<path d="M5.2 9h7.6M9 5.6v6.8M7.6 7.6h2.8v2.8H7.6zM2.2 5h3v8h-3zM12.8 5h3v8h-3z"/>',
  pin: '<path d="M9 16s5-4.6 5-8.5a5 5 0 0 0-10 0C4 11.4 9 16 9 16z"/><circle cx="9" cy="7.5" r="1.7"/>',
  tonight: '<path d="M14.8 11.2A6.6 6.6 0 1 1 7.2 2.9a5.3 5.3 0 0 0 7.6 8.3zM13 2.6v3.8M11.1 4.5h3.8"/>',
  galaxy:
    '<circle cx="9" cy="9" r="1.6" fill="currentColor"/><path d="M9 5.2c3.2-.9 6.3.9 6.6 3.9.2 2-1 3.7-2.6 4.6M9 12.8c-3.2.9-6.3-.9-6.6-3.9-.2-2 1-3.7 2.6-4.6"/>',
  stars:
    '<path d="M3 13.5 7 6l4.5 3L15 3.5"/><circle cx="3" cy="13.5" r="1.2"/><circle cx="7" cy="6" r="1.2"/><circle cx="11.5" cy="9" r="1.2"/><circle cx="15" cy="3.5" r="1.2"/>',
  calendar: '<path d="M2.8 4.2h12.4v11H2.8zM2.8 7.6h12.4M6 2.4v3M12 2.4v3"/>',
  next: '<path d="M7 3.5 12.5 9 7 14.5"/>',
  cloud: '<path d="M5 14h8a3.2 3.2 0 0 0 .5-6.4A4.6 4.6 0 0 0 4.7 8.3 2.9 2.9 0 0 0 5 14z"/>',
  scales: '<circle cx="6.2" cy="9" r="4.4"/><circle cx="14" cy="11.6" r="1.8"/>',
  camera: '<path d="M2.2 5.3h3l1.3-2h5l1.3 2h3v9H2.2z"/><circle cx="9" cy="9.6" r="2.7"/>',
  eye: '<path d="M1.5 9S4.5 4 9 4s7.5 5 7.5 5-3 5-7.5 5S1.5 9 1.5 9z"/><circle cx="9" cy="9" r="2.1"/>',
  filter: '<path d="M2.5 5h13M5 9h8M7.5 13h3"/>',
};
export const icon = (n: string) => `<svg class="i" viewBox="0 0 18 18" aria-hidden="true">${P[n]}</svg>`;
/** Each purpose has its own shape as well as its own colour. */
const G = [
  '<path d="M1 5h8M5 1v8"/>',
  '<path d="M5 1 9 8.5H1z"/>',
  '<circle cx="5" cy="5" r="2" fill="currentColor"/>',
  '<circle cx="5" cy="5" r="3.7"/>',
  '<path d="M5 .8 9.2 5 5 9.2.8 5z"/>',
  '<path d="M1.5 1.5h7v7h-7z"/>',
  '<path d="M1.5 1.5l7 7M8.5 1.5l-7 7"/>',
  '<path d="M2 5h6"/>',
];
export const glyph = (p: number, color: string) =>
  `<svg class="gl" viewBox="0 0 10 10" style="color:${color}" stroke="currentColor" aria-hidden="true">${G[p]}</svg>`;

/** Hand someone a file to keep. */
export function download(url: string, name: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
}
export function saveFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  download(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
/** An iPhone or iPad. An iPad says it is a Mac, but no Mac has a touchscreen. */
export const apple = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const android = () => /Android/.test(navigator.userAgent);

const nf = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }),
  n1 = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  n2 = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = (v: number, d = 0) => (d === 0 ? nf : d === 1 ? n1 : n2).format(v);
export function clock(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600),
    m = Math.floor((sec % 3600) / 60),
    s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
export function span(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 1) return 'under a minute';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} ${d === 1 ? 'day' : 'days'}`;
}
/** The clock's time in words, such as 23 Dec 2026, 16:13 UTC. */
export const utc = (ms: number) =>
  `${new Date(ms).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC`;
export const coord = (la: number, lo: number) =>
  `${Math.abs(la).toFixed(1)}° ${la >= 0 ? 'N' : 'S'}, ${Math.abs(lo).toFixed(1)}° ${lo >= 0 ? 'E' : 'W'}`;
export function km(v: number): string {
  return v < 1e6 ? `${num(v)} km` : v < 1e9 ? `${num(v / 1e6, v < 1e7 ? 2 : 1)} million km` : `${num(v / 1e9, 2)} billion km`;
}
export function light(sec: number): string {
  if (sec < 60) return `${num(sec, sec < 10 ? 2 : 1)} s`;
  const m = sec / 60;
  if (m < 60) return `${Math.floor(m)} min ${Math.floor(sec % 60)} s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ${Math.floor(m % 60)} min`;
  return `${Math.floor(h / 24)} day ${h % 24} h ${Math.floor(m % 60)} min`;
}
