/** Calendar files, in the format that Apple, Google and Outlook all read, and how each kind of device takes one. */
import { android, apple, download, saveFile } from './dom.ts';

export interface Entry {
  /** Stays the same when a newer forecast moves it, so that a calendar moves it too instead of adding another. */
  uid: string;
  from: number;
  to: number;
  /** What happens, also the words of the reminder, and what its title adds. */
  what: string;
  more: string;
  place?: string;
  about: string;
}
/** Minutes before, for the reminder. */
export const EARLY = 10;
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');

/** Lines may be 75 bytes long at most, and go on after a line break and a space. */
function fold(line: string): string {
  let out = '',
    n = 0;
  for (const c of line) {
    const b = new TextEncoder().encode(c).length;
    if (n + b > 73) {
      out += '\r\n ';
      n = 1;
    }
    out += c;
    n += b;
  }
  return out;
}
export function ics(name: string, list: Entry[], site: string, made: number): string {
  const text = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n'),
    host = new URL(site).host;
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Overhead//Passes to see//EN',
      `X-WR-CALNAME:${text(name)}`,
      'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
      'X-PUBLISHED-TTL:PT6H',
      ...list.flatMap((e) => [
        'BEGIN:VEVENT',
        `UID:${e.uid}@${host}`,
        `DTSTAMP:${stamp(made)}`,
        `DTSTART:${stamp(e.from)}`,
        `DTEND:${stamp(e.to)}`,
        `SUMMARY:${text(`${e.what}, ${e.more}`)}`,
        ...(e.place ? [`LOCATION:${text(e.place)}`] : []),
        `DESCRIPTION:${text(e.about)}`,
        'TRANSP:TRANSPARENT',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${text(`${e.what} in ${EARLY} minutes`)}`,
        `TRIGGER:-PT${EARLY}M`,
        'END:VALARM',
        'END:VEVENT',
      ]),
      'END:VCALENDAR',
    ]
      .map(fold)
      .join('\r\n') + '\r\n'
  );
}

/** Google Calendar with the event filled in. It has no field for a reminder, and leaves the place out because this is a link. */
export const googleLink = (e: Entry) =>
  `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: 'TEMPLATE',
    text: `${e.what}, ${e.more}`,
    dates: `${stamp(e.from)}/${stamp(e.to)}`,
    details: e.about,
  })}`;
/**
 * Put events in the calendar, opening it directly wherever that can be done. Returns what to tell the reader, and another way to offer.
 * Android opens Google Calendar on one event, or its website without the app. Safari on an iPhone offers to add a file only when it comes
 * from an address of its own, and a data: address counts while a blob: one doesn't. A computer has no way to hand one event to an app, so
 * it opens Google Calendar in a tab, and a file is there for the others. Google takes one event at a time, so several are always a file.
 */
export function addToCalendar(
  name: string,
  list: Entry[],
  site: string,
  file: string,
): { say: string; more?: { name: string; go: () => void } } {
  const one = list.length === 1 ? googleLink(list[0]) : '',
    text = () => ics(name, list, site, Date.now()),
    save = () => saveFile(new Blob([text()], { type: 'text/calendar' }), file),
    tab = () => void open(one, '_blank', 'noopener');
  if (apple()) {
    download(`data:text/calendar;charset=utf-8,${encodeURIComponent(text())}`, file);
    return one ? { say: 'You can also use', more: { name: 'Google Calendar', go: tab } } : { say: '' };
  }
  if (!one) {
    save();
    return { say: 'Open the file to add them all to your calendar.' };
  }
  if (android()) {
    location.href = `intent://${one.slice(8)}#Intent;scheme=https;package=com.google.android.calendar;S.browser_fallback_url=${encodeURIComponent(one)};end`;
    return { say: '' };
  }
  tab();
  return { say: 'Opened in Google Calendar. For Apple Calendar or Outlook,', more: { name: 'save a file', go: save } };
}
