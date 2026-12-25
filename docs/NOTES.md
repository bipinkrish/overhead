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
| `pages/` | Pages with an address of their own, such as `/voyager-1/`. `list.ts` is the list, `facts.ts` works out their numbers, `build.ts` makes them |
| `src/sightings.ts`, `flybys.ts` | Which passes are worth going out for, and what a calendar says about them and about asteroids |
| `src/calendar.ts` | Calendar files, and how each kind of phone takes one. `pages/calendars.ts` makes the ones to subscribe to |
| `src/picture.ts` | Save image |
| `src/pov.ts`, `guide.ts`, `attitude.ts`, `magnet.ts` | POV: the phone as a window, the arrow to what you chose, which way the phone points, and where its compass points |
| `src/goal.ts` | Anything that can be searched for or opened: how to open it, and which way it lies from where you stand |
| `src/fold.ts` | The buttons at the top right: all of them, or on a phone most of them behind three dots |
| `src/switches.ts` | Options, in full on the map and only the sky's switches in POV |
| `src/install.ts`, `pages/offline.js`, `public/app.webmanifest` | The site as an installed app |
| `src/embed.ts`, `framed.ts` | The map inside other websites, at `/embed/` |
| `src/pages.ts` | Keeps such a page's address, title and text while its view is on show |
| `scripts/refresh.mjs` | Fetches and checks the data that changes |
| `scripts/build_paths.py` | Makes the paths of missions that have ended, once |
| `src/sources.ts` | The source of every page, linked at its end, and shared with About |
| `scripts/build-api.mjs` | Writes the open data API |
| `public/` | What never changes: maps, models, pictures, borders, galaxies |
| `live/` | What does. Git ignores it; it is served at the same addresses as `public/` |

## Pages of their own

Search engines ignore what comes after `#`, so popular views get a page. All of them are in `pages/list.ts`.

To add one:

1. Open the view on the site and copy what comes after `#` in the address. That is its `view`.
2. Add an entry to `pages/list.ts`.
3. Run `npm run cards` to make its share picture. This needs Chrome.
4. Run `npm test`. It says what is missing or too long.

To remove one, delete its entry and its picture in `public/cards/`. People who follow an old link get a short page that leads to the map. An address that has been shared is best left as it is.

Everything else follows from the list: the page, the links on the opening view and on the other pages, the share tags and `sitemap.xml`. The numbers are worked out again at each build, so every 6 hours. The sitemap, the share tags and the not-found page need the site's full address, so they are only made when `SITE_URL` is set, as the workflow does.

Going to a view that has a page changes the address to it, wherever you came from, so a shared link shows the right picture. The page's text only shows on that page.

## Passes to see

A place's panel lists the passes of the Space Station, Tiangong and Hubble in the next 5 days that climb to 30° or more, in sunlight, while the Sun is at least 6° below the horizon. They are worked out in the browser, so a location stays on the device. Each can go into a calendar with a reminder.

Every city of over a million people also has a calendar to subscribe to, such as `/passes/london.ics`. Each build makes them again, so every 6 hours. Calendar apps decide for themselves how often to look, which can be once a day. The site only learns which city's file was asked for. They need the site's full address, so they are only made when `SITE_URL` is set. The list looks no further than 5 days because errors in an orbit grow, and a station can move to a new one.

## What to see

`src/state.ts` lists the pages about what there is to see from the ground, with their letters in links, and `src/happenings.ts` draws them. Three of them are about other times, so there the clock may leave the three days for which satellite orbits are good, and the satellites step aside.

- **Eclipses** come from Astronomy Engine. The shadow on the globe is worked out for each point of the ground from where the Sun and Moon stand. Its middle is within 0.1° of NASA's table for August 2027, and darkness at Luxor lasts within about 5 seconds of the published time.
- **Meteor showers** peak when the International Meteor Organization says, within an hour or two. How many you could count is a rough model: the radiant's height, the Moon and twilight. It leaves out street lights.
- **What did I just see?** looks at CelesTrak's list of bright objects, the three craft with passes, Starlink trains, five planets and the ten brightest stars, within five minutes and 60° of what was reported. It knows nothing about aircraft.
- **Aurora** is NOAA's picture for the next half hour, asked for by the browser while it is on show. The storm needed at a place follows from its magnetic latitude, 2° for each step.
- **Rocket launches** are fetched by the job, never by a visitor's browser, because Launch Library allows 15 requests an hour.
- **The verdict on tonight** needs the cloud forecast. Two clear hours in the dark make a good night. Without a forecast it only says when it is dark.
- **Dark skies** come from `public/dark/sky.webp`, made by `scripts/build_dark.py`. Each point adds up the city lights within 200 km, weakened by distance to the power of 2.31. That was fitted to 1,251 places with clear, moonless readings from Globe at Night. Fitted on the Americas and tried elsewhere, and the other way round, it was typically 0.5 magnitudes off, so the page gives kinds of sky and no figures. City centres come out about a magnitude too dark because the picture of the lights is overexposed there, and observatories on mountains near towns come out too bright.
- **Clouds** are the one thing that sends a location anywhere: rounded to 0.1°, to Open-Meteo, after someone presses the button. The choice is kept in the browser and can be turned off.

## Moving around

The view hangs from one world, as `focus` in `src/cosmos.ts`. `pan` moves its middle off that world. When another world looks clearly bigger, `hold` hangs the view from that one instead, without the picture moving. Zooming in on a world brings it to the middle.

## Links

What follows `#` in the address says what is open, with its filters and the time if the clock was moved. An eclipse, a shower or a launch that someone opened is part of it, as in `me20270802`. Things to compare may be stars and galaxies too. It stays short, so it leaves out the camera's angle and Options, which only the code for other websites has. Your location and a date of birth are in neither.

## Calendars

An asteroid that is still to come has a "Remind me" button, and `/passes/asteroids.ics` holds all of NASA/JPL's list to subscribe to: the next 60 days within 7.5 million km, and the great passes years ahead. An event starts when the asteroid is nearest. If the measurements allow it to come much nearer than expected, the event says so.

Pressing it opens the calendar itself wherever a website can do that:

- **Android** opens Google Calendar with the event filled in, or its website if the app is missing. The link has no field for a reminder, so Google's usual one applies. It also leaves the place out.
- **iPhone and iPad** get the file as a `data:` address, because Safari doesn't recognise a calendar in a `blob:` one. Other browsers there may only save the file.
- **Computers** open Google Calendar in a new tab with the event filled in. A website has no way to hand one event to Apple Calendar or Outlook, so the message after it offers a file for those.

Several events at once are always a file, because Google's link holds one. The links to subscribe open Apple Calendar or Outlook themselves.

This follows what the add-to-calendar-button library does. It hasn't been tried on a real phone yet.

## POV

The button asks for motion sensors, location and the camera, in that order, because an iPhone only asks about motion straight after a tap. Whatever is refused is left out: without the camera the sky is drawn on its own, without a location you choose a city, and without motion sensors, as on a computer, you drag.

It keeps to the switches in Options. Whatever was open when it starts, or is picked from its search, is pointed to with an arrow until it is on the screen and a circle from then on. Without sensors the view turns there by itself. Lists, such as the asteroid flybys, lie in no one direction, so its search leaves them out.

- **North:** Android gives angles counted from magnetic north. An iPhone gives steady angles that start from anywhere, and beside them the compass heading of the phone's top edge. That heading can turn round once the phone leans back towards the sky, so it only counts while the phone is tilted down, and the gyroscope carries it from there. Both are then turned from magnetic to true north with NOAA's model, which matches all 100 of its test values within 0.01°. The model runs out at the end of 2029.
- **Size:** websites aren't told how wide a camera sees. The sky assumes 64° along the long side of the video, so things near the edge of the screen can be a degree or two off.
- **Checked** with made-up sensor readings and a drawn camera picture, upright and sideways: the Sun and planets fell within 2 pixels of where they should be above the horizon, and within 5 below it. It hasn't been tried on a real phone yet.

## As an app

Chrome and Edge offer to install the site by themselves, and the button passes that on. Safari can't be asked, so the button says where to press. Firefox on a computer can't do it, so there is no button.

The offline worker (`/sw.js`) is only registered once the app is installed, so visitors never have files kept for them. It keeps what has been opened, about 30 MB to begin with, always asks for the newest page and data first, and clears out old code when a new build arrives.

## The map on other websites

Share, then "Copy embed code", gives a frame for `/embed/` with the view after `#`. It shows a picture until someone taps it, because the map downloads tens of megabytes. Scrolling the article moves the article until the map is clicked. Like a link, the code never includes your location. It does carry what you changed in Options, one word each, which can also be added by hand after `#` with hyphens between them: `zlabels`, `zconstellations`, `zorbits`, `zsatellites`, `zasteroids`, `zpassing`, `zlandings`, `znebulae`, `zclusters` and `zpulsars` turn those off, and `zaurora`, `ztoday` (latest Earth photo), `zhosts` (stars with planets only) and `zzone` (habitable zone) turn those on. The word that starts with `q` is the camera's place, from `src/viewpoint.ts`. Over the Earth it keeps the same ground in view, and at another world the same side lit.

## The data that changes

| In `live/` | From | Renewed |
| --- | --- | --- |
| `data/` | CelesTrak, as OMM records, so six-digit numbers work; rocket launches from Launch Library | every 6 hours; owners and groups once a day |
| `deep/` | NASA/JPL Horizons and the close-approach table | once a day |
| `tex/today*` | NASA GIBS | once a day |
| `stars/` | NASA Exoplanet Archive, HYG, Open Exoplanet Catalogue | once a week |

Each group has a check in `tests/live/`. If a source refuses, or sends something that fails its check, the last good copy stays and the run's summary says so. If your own site can't be reached, the run stops and the site stays as it is. A push sends out new code with the data the site already has. On the very first run there is nothing to fall back on, so a source that refuses leaves a gap until the next run.

`npm run data -- --from=https://you.github.io/repo` copies the data from your running site instead of asking every source.

## The open data API

Within `/api/v1/`, files and columns may be added but never renamed or removed. The page doesn't use the API, so its own packed files can change freely. GitHub Pages lets any website read the files; on another host, send `Access-Control-Allow-Origin: *` for `/api/`. CelesTrak doesn't say whether its data may be passed on, so ask before you promote the satellite file as a feed. Nebulae and star clusters are left out because their pictures come under many licences.

## Checked

- 998 satellites against an independent chain (Python sgp4 and astropy): within 63 m in low orbit.
- Passes over New York against Heavens-Above: starts and ends within 6 seconds, heights the same to the degree.
- Satellite counts above 12 countries against a direct count of every satellite: identical.
- The Earth's turning against the Sun's direction through a year: within 0.03 degrees.
- Voyager 1 on the day it was one light-day away: agrees to about one part in 70 million.
- The Sun's height at each of the six Apollo landings against NASA SP-4029: within 0.6 degrees. The table has the planned angle for Apollo 16, which landed almost six hours late.
- Asteroid passes against JPL's table: within a minute or two and 0.2% of the distance.
- 35 star orbits give the central black hole the same mass to within 3.5%. Its shadow has the right size to better than 1%.

## Limits

- **The Moon's ground** is measured everywhere, but not equally well. The whole Moon has heights every 1.9 km and pictures of 20 to 100 m. Within 30 km of an Apollo lander or Chandrayaan-3's the heights are 60 m apart, and within 1 km 2 to 5 m, with photographs of half a metre (1.2 m at Apollo 17, 1 m at Chandrayaan-3, taken before it landed). Detail finer than that is made up soil, only seen near a lander. Hills don't throw shadows; landers do.
- **The ground of Mars** is made the same way. The whole planet has heights every 3.7 km and pictures of 230 and 100 m; the finer one is a heat camera's by day, so warm ground looks bright in it. Within 30 km of the ten landers and rovers shown on the ground the heights are 200 m apart, and within 1 km 1 m, with photographs of 60 cm. Heights count from the Martian "sea level" and are drawn on a ball, so the planet's bulge is left out. The close heights were moved up or down by a few metres to meet the wide ones. Near the ground the light and dark are the photographs', but the colour of the soil, the sky and the haze are matched by eye. Rovers stand where they landed, turned an arbitrary way. The sides of the Viking 2 picture, which the sharper camera didn't cover, come from the heat camera.
- **Our own models.** NASA has no free model of Vikram, Pathfinder, Phoenix or Zhurong and its platform, so these are plain ones built from published sizes and photographs. Phoenix and Zhurong's platform stand where the photograph from orbit shows them. Pathfinder can't be told from the boulders there, so it stands 860 m and 1 km from the Twin Peaks, the distances NASA gives, good to about 100 m.
- **Paths on the ground** cover 14 missions. Perseverance, Ingenuity, Curiosity, Spirit, Opportunity, Zhurong and Pragyan have dates, so their marks move with the clock; between two noted stops a mark moves at an even speed. The Apollo and Lunokhod paths have no dates. Lunokhod 1 and 2 were traced from printed maps, and where a rover crossed its own tracks the trace has one line, so both come out shorter than the 9.9 and 39 km that were driven. Lunokhod 2 lies within about 30 m of 13 published positions. Drives for Apollo 15 to 17 are the buggy's only. Pragyan's path is read off two printed maps that differ by up to 3 m; it comes to 98.5 m of the 101.4 m that ISRO gives. Its days are known, its hours are not, so each day's drive is spread over 12 of them. No coordinates have been published for Yutu and Yutu-2, and Sojourner's few metres have no known direction, so none of the three is drawn. The rover models stay where they landed.
- **Old orbits drift.** A day-old orbit is typically off by 0.3 km, or 4.5 km for Starlink; after three days, 1.2 km and 22 km.
- **Not tested:** a real phone or a slow laptop, a screen reader, the job running on GitHub, and requests to CelesTrak and NASA's planet archive, which could not be reached from the build machine. Look at the first run's log.
- **Spacecraft** without a NASA model use a representative one and say so. All are drawn larger than life. Some countries don't publish where their craft are, so those are missing.
- **Moons** follow one measured orbit, so allow a few degrees. Parts of eight small worlds were never photographed and are plain; their pages say how much.
- **Asteroids:** about 40,000 of some 1.5 million known. The 38,000 fainter ones are carried forward on circular paths.
- **Other stars' planets:** 26 host stars have no known distance and are left out. Sizes not measured by a transit are estimates, and marked. What a planet looks like is imagined.
- **Galaxies:** most are placed by their speed away from us, so clusters are smeared along our line of sight.
- **Nebulae** match their photograph from the Earth's side. Their depth is made up.
- **The black hole's** glow is a model, and its spin is ignored.
- **The Earth** first shows cloud-free imagery with a real cloud picture that is not today's. "Latest Earth photo" in Options shows yesterday's.
