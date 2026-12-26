<p align="center"><img src="docs/logo.svg" width="88" alt=""></p>
<h1 align="center">Overhead</h1>
<p align="center">Explore from the edge of the universe to the satellites overhead.</p>

![The Earth with every active satellite around it](docs/screenshots/earth.webp)

<p align="center">
  <img src="docs/screenshots/earth-at-night.webp" width="49%" alt="City lights, with dawn along the edge of the Earth">
  <img src="docs/screenshots/space-station.webp" width="49%" alt="Following the Space Station">
  <img src="docs/screenshots/saturn.webp" width="49%" alt="Saturn in front of the Milky Way">
  <img src="docs/screenshots/jupiter.webp" width="49%" alt="Jupiter">
  <img src="docs/screenshots/carina-nebula.webp" width="49%" alt="The Carina Nebula">
  <img src="docs/screenshots/black-hole.webp" width="49%" alt="The black hole at the centre of the Milky Way">
  <img src="docs/screenshots/milky-way.webp" width="49%" alt="The Milky Way from outside">
  <img src="docs/screenshots/moon-missions.webp" width="49%" alt="Landing places on the Moon">
</p>

Overhead is a live 3D map of space in the browser. It is free, with no ads and no account. It opens on the Earth, and one continuous zoom leads out through the Solar System and the stars to other galaxies, all at true scale.

## Features

- **Satellites:** about 17,000, updated through the day. Pick a country or your own location to see what is above it, who owns it and when it leaves.
- **Solar System:** planets, moons, spacecraft and asteroids at their real positions, with landing sites on the Moon, Mars, Venus and more.
- **Stars and planets:** 113,000 stars at their measured distances and about 6,500 known planets around them.
- **Galaxies and beyond:** nebulae, the Milky Way and its black hole, and 46,780 other galaxies.
- **Passes to see:** when the Space Station, Tiangong or Hubble crosses your night sky, with calendar reminders.
- **POV:** hold up your phone and see the planets, stars and satellites over its camera picture, or through the ground. Search for something and an arrow leads you to it.
- **Every space mission:** a list to search by name and country, with 335 missions to the Moon, the planets and beyond, every flight to orbit with people aboard, and every launch since Sputnik.
- **What to see:** meteor showers, eclipses with the Moon's shadow crossing the globe, aurora, rocket launches, planets tonight and Starlink trains, worked out for your place.
- **Tonight in one look:** whether it is worth going out, from the cloud forecast, the Moon and what is up.
- **Find a dark sky:** how dark it is where you are, and the nearest place that shows the Milky Way.
- **What did I just see?** Say when and where, and it names the satellites, planets or meteors it may have been.
- **Birthday sky:** the stars and planets over any place on any night of the past 119 years.
- **Compare:** any two things side by side at true size, with the distance and travel time between them.
- **Guided tours**, and free movement: drag with two fingers, the right button or Shift to move sideways, and zoom towards whatever you point at.
- **Asteroids passing close:** when each is nearest, how far away and how big, with calendar reminders.
- **Share:** save a picture of any view, send a link to it, or put it on your own website.
- **Install:** add it to a phone or computer as an app. It then opens without a connection too.

Built with TypeScript, Three.js, satellite.js and Vite.

## Getting started

You need Node.js 22 or later, and Python 3 with `numpy` and `opencv-python-headless` for the data step.

```sh
npm install
npm run data    # download the latest data into live/
npm run dev     # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run build` | Builds the site into `dist/` |
| `npm test` | Tests the code |
| `npm run test:data` | Checks the downloaded data |
| `npm run cards` | Makes share pictures for new pages |
| `python3 scripts/build_dark.py` | Works out the map of the night sky's glow |
| `npm run icons` | Draws the app icons from the logo |

## Deployment

The included workflow deploys to GitHub Pages.

1. Push to the `main` branch of a GitHub repository.
2. In **Settings → Pages**, set the source to **GitHub Actions**.
3. In **Actions**, open **Fetch data and deploy** and run the workflow.

It then runs every 6 hours to refresh the data, and on every push. Fetched data goes straight to the site and is never committed.

GitHub pauses scheduled workflows in public repositories after 60 days without activity. You can enable the workflow again from the Actions tab.

## Data API

The deployed site also publishes its data as CSV and JSON. `/api/` has the documentation, and `/api/v1/index.json` lists every dataset with its fields, date, credit and licence.

## Documentation

- [Notes](docs/NOTES.md): how it works, accuracy and known limits
- [Adding a page](docs/NOTES.md#pages-of-their-own): pages such as `/voyager-1/`
- [Credits](CREDITS.md): data and image sources, with their licences
- [`src/config.ts`](src/config.ts): settings

## Licence

The code is released under the [MIT Licence](LICENSE). Data, maps, images and models keep their own licences, listed in [CREDITS.md](CREDITS.md).

Positions are estimates. Do not use them for navigation or collision avoidance.
