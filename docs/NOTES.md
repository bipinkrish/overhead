# Notes

How Overhead works, what was checked, and where it falls short.

## Where things are

| Path | What |
| --- | --- |
| `src/data.ts` | The only module that touches the network. Files are cached in the browser; CelesTrak is never asked for orbits twice in 2 hours, or for the catalogue twice in 24 |
| `src/orbit.worker.ts` | SGP4 for every satellite, and when each enters and leaves a country |
| `src/cosmos.ts` | The one camera and scene. Everything is placed around a floating origin, so a satellite 400 km up and Voyager 1 share coordinates |
| `src/globe.ts`, `space.ts`, `stars.ts`, `exo.ts`, `galaxies.ts`, `hole.ts`, `wonders.ts` | What each distance shows |
| `src/visits.ts`, `missions.ts` | Passing asteroids, landing places, craft round other worlds |
| `src/app.ts`, `state.ts`, `panel.ts`, `main.ts` | State, shareable links and the interface |
| `scripts/refresh.mjs` | Fetches and checks the data that changes |
| `scripts/build-api.mjs` | Writes the open data API |
| `public/` | What never changes: maps, models, pictures, borders, galaxies |
| `live/` | What does. Git ignores it; it is served at the same addresses as `public/` |

## The data that changes

| In `live/` | From | Renewed |
| --- | --- | --- |
| `data/` | CelesTrak, as OMM records, so six-digit numbers work | every 6 hours; owners and groups once a day |
| `deep/` | NASA/JPL Horizons and the close-approach table | once a day |
| `tex/today*` | NASA GIBS | once a day |
| `stars/` | NASA Exoplanet Archive, HYG, Open Exoplanet Catalogue | once a week |

Each group has a check in `tests/live/`. If a source refuses, or sends something that fails its check, the last good copy stays and the run's summary says so. If your own site can't be reached, the run stops and the site stays as it is. A push sends out new code with the data the site already has. On the very first run there is nothing to fall back on, so a source that refuses leaves a gap until the next run.

`npm run data -- --from=https://you.github.io/repo` copies the data from your running site instead of asking every source.

## The open data API

Within `/api/v1/`, files and columns may be added but never renamed or removed. The page doesn't use the API, so its own packed files can change freely. GitHub Pages lets any website read the files; on another host, send `Access-Control-Allow-Origin: *` for `/api/`. CelesTrak doesn't say whether its data may be passed on, so ask before you promote the satellite file as a feed. Nebulae and star clusters are left out because their pictures come under many licences.

## Checked

- 998 satellites against an independent chain (Python sgp4 and astropy): within 63 m in low orbit.
- Satellite counts above 12 countries against a direct count of every satellite: identical.
- The Earth's turning against the Sun's direction through a year: within 0.03 degrees.
- Voyager 1 on the day it was one light-day away: agrees to about one part in 70 million.
- Asteroid passes against JPL's table: within a minute or two and 0.2% of the distance.
- 35 star orbits give the central black hole the same mass to within 3.5%. Its shadow has the right size to better than 1%.

## Limits

- **Old orbits drift.** A day-old orbit is typically off by 0.3 km, or 4.5 km for Starlink; after three days, 1.2 km and 22 km.
- **Not tested:** a real phone or a slow laptop, a screen reader, the job running on GitHub, and requests to CelesTrak and NASA's planet archive, which could not be reached from the build machine. Look at the first run's log.
- **Spacecraft** without a NASA model use a representative one and say so. All are drawn larger than life. Some countries don't publish where their craft are, so those are missing.
- **Moons** follow one measured orbit, so allow a few degrees. Parts of eight small worlds were never photographed and are plain; their pages say how much.
- **Asteroids:** about 40,000 of some 1.5 million known. The 38,000 fainter ones are carried forward on circular paths.
- **Other stars' planets:** 26 host stars have no known distance and are left out. Sizes not measured by a transit are estimates, and marked. What a planet looks like is imagined.
- **Galaxies:** most are placed by their speed away from us, so clusters are smeared along our line of sight.
- **Nebulae** match their photograph from the Earth's side. Their depth is made up.
- **The black hole's** glow is a model, and its spin is ignored.
- **The Earth** first shows cloud-free imagery with a real cloud picture that is not today's. "Most recent satellite picture" in Options shows yesterday's.
