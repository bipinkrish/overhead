// Saves every launch to orbit since Sputnik as live/data/history.json, from Jonathan McDowell's General Catalog of Artificial Space Objects (CC BY).
// Run by scripts/refresh.mjs, or by hand: node scripts/fetch-history.mjs.
import fs from 'node:fs';
import path from 'node:path';

const LOG = 'https://planet4589.org/space/gcat/tsv/derived/launchlog.tsv';
/** The catalogue's codes for countries, and for the groups of countries that own satellites together. */
export const WHO = {
  AM: 'Armenia', AO: 'Angola', AR: 'Argentina', AT: 'Austria', AU: 'Australia', AZ: 'Azerbaijan', B: 'Belgium', BD: 'Bangladesh',
  BG: 'Bulgaria', BH: 'Bahrain', BM: 'Bermuda', BO: 'Bolivia', BR: 'Brazil', BT: 'Bhutan', BW: 'Botswana', BY: 'Belarus', CA: 'Canada',
  CH: 'Switzerland', CL: 'Chile', CN: 'China', CO: 'Colombia', CR: 'Costa Rica', CSFR: 'Czechoslovakia', CSSR: 'Czechoslovakia',
  CZ: 'Czechia', D: 'Germany', DJ: 'Djibouti', DK: 'Denmark', DZ: 'Algeria', E: 'Spain', EC: 'Ecuador', EE: 'Estonia', EG: 'Egypt',
  ESIB: 'Spain', ET: 'Ethiopia', F: 'France', FI: 'Finland', GH: 'Ghana', GR: 'Greece', GT: 'Guatemala', HK: 'Hong Kong', HKUK: 'Hong Kong',
  HR: 'Croatia', HU: 'Hungary', I: 'Italy', ID: 'Indonesia', IE: 'Ireland', IL: 'Israel', IN: 'India', IR: 'Iran', J: 'Japan', JO: 'Jordan',
  KE: 'Kenya', KP: 'North Korea', KR: 'South Korea', KW: 'Kuwait', KZ: 'Kazakhstan', L: 'Luxembourg', LA: 'Laos', LK: 'Sri Lanka',
  LT: 'Lithuania', LV: 'Latvia', MA: 'Morocco', MC: 'Monaco', MD: 'Moldova', ME: 'Montenegro', MN: 'Mongolia', MU: 'Mauritius', MX: 'Mexico',
  MY: 'Malaysia', MYM: 'Myanmar', N: 'Norway', NG: 'Nigeria', NL: 'Netherlands', NP: 'Nepal', NZ: 'New Zealand', OM: 'Oman', P: 'Portugal',
  PE: 'Peru', PG: 'Papua New Guinea', PH: 'Philippines', PK: 'Pakistan', PL: 'Poland', PR: 'Puerto Rico', PY: 'Paraguay', QA: 'Qatar',
  RO: 'Romania', RU: 'Russia', RW: 'Rwanda', S: 'Sweden', SA: 'Saudi Arabia', SB: 'Solomon Islands', SD: 'Sudan', SG: 'Singapore',
  SI: 'Slovenia', SK: 'Slovakia', SN: 'Senegal', SU: 'Soviet Union', T: 'Thailand', TN: 'Tunisia', TR: 'Türkiye', TW: 'Taiwan', UA: 'Ukraine',
  UAE: 'United Arab Emirates', UG: 'Uganda', UK: 'United Kingdom', US: 'United States', UY: 'Uruguay', VE: 'Venezuela', VN: 'Vietnam',
  ZA: 'South Africa', ZW: 'Zimbabwe', 'I-ARAB': 'Arabsat', 'I-ELDO': 'Europe', 'I-ESA': 'Europe', 'I-ESRO': 'Europe', 'I-EU': 'Europe',
  'I-EUM': 'Europe', 'I-EUT': 'Eutelsat', 'I-INM': 'Inmarsat', 'I-INT': 'Intelsat', 'I-NATO': 'NATO', 'I-RASC': 'Rascom',
}; // prettier-ignore
const SITE = {
  ALCA: 'Alcântara, Brazil', AND: 'Andøya, Norway', BLA: 'Barking Sands, Hawaii', BOWEN: 'Bowen, Australia', CC: 'Cape Canaveral',
  CSG: 'Kourou, French Guiana', 'GIK-1': 'Plesetsk, Russia', 'GIK-2': 'Svobodny, Russia', 'GIK-5': 'Baikonur, Kazakhstan',
  GNIIPV: 'Plesetsk, Russia', 'GTsP-4': 'Kapustin Yar, Russia', 'GTsMP-4': 'Kapustin Yar, Russia', HCSLS: 'Hainan, China',
  HMG: 'Hammaguir, Algeria', JQ: 'Jiuquan, China', KASC: 'Uchinoura, Japan', KLC: 'Kodiak, Alaska', KMR: 'Kwajalein, Marshall Islands',
  KSC: 'Kennedy Space Center', MAHIA: 'Mahia, New Zealand', MARS: 'Wallops Island, Virginia', NARO: 'Goheung, South Korea',
  'NIIP-5': 'Baikonur, Kazakhstan', 'NIIP-53': 'Plesetsk, Russia', PALB: 'Palmachim, Israel', PSCA: 'Kodiak, Alaska', SEM: 'Semnan, Iran',
  SHAR: 'Sriharikota, India', SDSC: 'Sriharikota, India', SHAHR: 'Shahroud, Iran', SOHAE: 'Sohae, North Korea', STB: 'Starbase, Texas',
  TNSC: 'Tanegashima, Japan', TYSC: 'Taiyuan, China', 'TYSC?': 'Taiyuan, China', USC: 'Uchinoura, Japan', V: 'Vandenberg, California',
  VOST: 'Vostochny, Russia', VS: 'Vandenberg, California', VSFB: 'Vandenberg, California', VSFBS: 'Vandenberg, California',
  WEN: 'Wenchang, China', WI: 'Wallops Island, Virginia', WOO: 'Woomera, Australia', XSC: 'Xichang, China', YAS: 'Yasny, Russia',
}; // prettier-ignore
const MONTH = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
/** Ships are marked by what they can carry. These flew otherwise: Artemis II and Starliner with people, Shenzhou 22 up without. */
const CREWED = { '2026-069': true, '2024-109': true, '2025-272': false };

/** Where the catalogue keeps a first official title or a capsule's name, the name that people know. */
const KNOWN = {
  '1957 ALP': 'Sputnik 1', '1957 BET': 'Sputnik 2', '1958 DEL': 'Sputnik 3', '1958-F03': 'Sputnik 3, first try', '1961 MU': 'Vostok 1',
  '1962 GAM': 'Friendship 7', '1962 TAU': 'Aurora 7', '1962 B DEL': 'Sigma 7', '1963-015': 'Faith 7', '1964-065': 'Voskhod 1',
  '1975-F02': 'Soyuz 18a', '2024-109': 'Starliner Calypso', '2025-066': 'Dragon Resilience (Fram2)',
}; // prettier-ignore
const tidy = (n) =>
  n
    .replace(/^\[|\]/g, '')
    .replace(/^-$/, '')
    .replace(/ CSM$/, '')
    .replace(/^(Kosmos|Soyuz|Vostok|Voskhod|Salyut|Progress|Molniya|Luna|Venera|Mars|Zond|Proton|Elektron|Meteor)-(?=\d)/, '$1 ');
/** One row for each launch: its number, day, rocket, place, whether people were aboard, how it went, and [country, name, how many more] for what it carried. */
export function rowsOf(tsv) {
  const [head, ...lines] = tsv.split('\n'),
    col = Object.fromEntries(
      head
        .replace(/^#/, '')
        .split('\t')
        .map((h, i) => [h.trim(), i]),
    ),
    by = new Map();
  for (const l of lines) {
    if (!l || l[0] === '#') continue;
    const c = l.split('\t').map((x) => x.trim()),
      g = (k) => c[col[k]] ?? '',
      code = g('Launch_Code');
    if (code[0] !== 'O' && code[0] !== 'D') continue; // the rest left from the Moon, or weren't meant to stay up
    const tag = g('Launch_Tag'),
      d = g('Launch_Date').match(/^(\d{4}) (\w{3}) +(\d+)/);
    if (!d) continue;
    let r = by.get(tag);
    if (!r) {
      const part = /\d/.test(code);
      by.set(
        tag,
        (r = [
          tag,
          `${d[1]}-${String(MONTH.indexOf(d[2]) + 1).padStart(2, '0')}-${d[3].padStart(2, '0')}`,
          g('LV_Type').replace('Chang Zheng', 'Long March'),
          SITE[g('Launch_Site')] ?? '',
          (CREWED[tag] ?? g('Type')[1] === 'H') ? 1 : 0,
          part ? 1 : code[1] === 'S' ? 2 : 0,
          [],
        ]),
      );
    }
    const who = WHO[g('SatState')] ?? '',
      had = r[6].find((x) => x[0] === who);
    if (had) had[2]++;
    else r[6].push([who, (!r[6].length && KNOWN[tag]) || tidy(g('Name')) || tidy(g('PLName')) || 'Not named', 0]);
  }
  return [...by.values()].sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
}
export async function run({ dir = 'live/data', url = LOG, get = fetch, now = Date.now(), log = console.log } = {}) {
  const r = await get(url);
  if (r.status !== 200) {
    log(`The catalogue of launches answered ${r.status}. The file already saved stays in use.`);
    return false;
  }
  const rows = rowsOf(await r.text());
  if (!rows.length) return false;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'history.json'),
    JSON.stringify({
      source: 'GCAT, J. McDowell, planet4589.org/space/gcat (CC BY 4.0)',
      generated: new Date(now).toISOString(),
      rows,
    }),
  );
  log(`${rows.length} launches saved`);
  return true;
}
if (import.meta.url === `file://${process.argv[1]}`) await run();
