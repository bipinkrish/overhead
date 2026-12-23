// Every confirmed planet, from NASA's Exoplanet Archive, as the CSV that build_stars.py reads.
// node scripts/fetch-planets.mjs planets.csv
import fs from 'node:fs';
const COLS = {
  pl_name: 'planet',
  hostname: 'host_star',
  sy_snum: 'stars_in_system',
  sy_pnum: 'planets_in_system',
  disc_year: 'discovery_year',
  discoverymethod: 'discovery_method',
  disc_facility: 'discovery_facility',
  pl_orbper: 'orbital_period_days',
  pl_orbsmax: 'orbit_semi_major_axis_au',
  pl_rade: 'radius_earths',
  pl_bmasse: 'mass_earths',
  pl_eqt: 'equilibrium_temperature_k',
  st_spectype: 'star_spectral_type',
  st_teff: 'star_temperature_k',
  st_rad: 'star_radius_suns',
  st_mass: 'star_mass_suns',
  sy_dist: 'distance_parsecs',
  ra: 'ra_degrees',
  dec: 'dec_degrees',
};
export async function run({ out, get = fetch, log = console.log }) {
  const url = `https://exoplanetarchive.ipac.caltech.edu/TAP/sync?query=${encodeURIComponent(`select ${Object.keys(COLS).join(',')} from pscomppars`)}&format=csv`;
  const r = await get(url, { headers: { 'user-agent': 'overhead-static-data (GitHub Action)' } });
  if (r.status !== 200) {
    log(`The archive answered ${r.status}. Keeping the planets we have.`);
    return false;
  }
  const t = (await r.text()).split(/\r?\n/),
    head = t[0].split(',');
  if (t.length < 6000 || Object.keys(COLS).some((c) => !head.includes(c))) {
    log(`Unexpected answer: ${t.length} lines. Keeping the planets we have.`);
    return false;
  }
  fs.writeFileSync(out, [head.map((c) => COLS[c] ?? c).join(','), ...t.slice(1)].join('\n'));
  log(`${t.length - 1} planets`);
  return true;
}
if (process.argv[1]?.endsWith('fetch-planets.mjs')) {
  if (!(await run({ out: process.argv[2] ?? 'planets.csv' }))) process.exitCode = 3;
}
