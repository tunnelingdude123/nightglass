# Nightglass

An astronomy forecast and session planner. **Use it at https://tunnelingdude123.github.io/nightglass/**, or download this folder and open `index.html` in Chrome, Edge, Firefox or Safari. There is nothing to install and no account.

The first time, type a town or coordinates and say what you like to look at. After that it opens on your site. Any word with a dotted line under it explains itself when you tap it, and `Ctrl K` finds anything.

## What it does

**Forecast.** Ten nights, hour by hour, with the best one marked. Each night is rated for four things: galaxies and nebulae, planets, the Moon, and stargazing by eye. You also see whether its forecast is improving or falling apart, and the night laid out in order from sunset to sunrise. Cloud comes from up to thirteen sources, shown one by one and as an average, with a measure of how much they disagree. Below that: transparency with smoke, seeing, jet stream, sky darkness, Kp, temperature and dew point, wind and rain. Bluer is better on every row. Simple hides the technical rows, Detailed shows them all.

Keep scrolling and the rest of the night is on the same page: a cloud map that follows the hour you pick in the chart, how high the Moon, planets and best targets get, the night in order, the Moon and the next eclipse, a three-month timeline of events, passes, aurora, and what each cloud source says. Each part loads as you get near it. The other pages have the full versions.

**Targets.** 2,155 deep-sky objects and 54 double stars ranked for the night you pick, allowing for clear hours, altitude, the Moon, your horizon and your field of view. Open one to see which of the next ten nights suits it best. Tick off what you have seen, and add up your exposures by filter toward a goal. Frame a target over a sky photo, as a mosaic if it is too big, then build a timed plan you can print, copy, or save as CSV or a calendar file.

**Planets, Moon and comets.** A map of the Moon as it will look that night, with the craters the low Sun is picking out. Jupiter's moons, their shadows and the Great Red Spot, with times. Current comets.

**At the telescope.** Big text for use in the dark: what you are on, how long is left, when to flip the mount, what is next, and how much dark sky remains. The screen stays awake. Press `F`.

**Sky.** The sky at any time of night, handled like a planetarium. Drag to look around and zoom from the whole sky down to Jupiter's belts, with fainter stars appearing as you go, about 118,000 in all. Tap anything to learn what it is and when it is up, and it stays in the middle as the sky turns. Twilight, moonlight and your site's light pollution are drawn in, and so are your own trees and rooftops if you have entered them. Constellation drawings, boundaries and grids are under Layers. On a phone it can show whatever you point it at.

**Map.** Live satellite and radar, light pollution, and forecast cloud, seeing, jet stream, smoke, dew and wind. The cloud map is drawn straight from NOAA's model files: HRRR at 3 km for the next two days in the US, the National Blend after that, and GFS elsewhere. Play it to watch cloud move through the night. "Find clear dark sky" looks for somewhere better within driving distance.

**Events.** Everything coming up at your site, day by day for the next week, month, season or year: meteor showers, Moon phases, eclipses, Great Red Spot crossings, Jupiter's moons and their shadows, close pairings, stars and planets hidden by the Moon, oppositions, the Lunar X, Algol, comets and more. Filter by kind, by what you have to look with, by what is visible from where you are, or down to the highlights. Export what is left to your own calendar.

**Calendar.** Moon phases, meteor showers, eclipses, planets, close pairings and the darkest weekends for any year, worked out for your site, plus a chart of every night of the year.

**Passes.** ISS, Tiangong and Hubble, and whether aurora might reach you.

**Tools.** Equipment, sub-exposure length, eyepieces, polar alignment, mount setup, untracked exposures, sky brightness, packing list.

**Log.** Notes on each night, saved next to what the forecast had said. The last forecast before dark is kept for three weeks, so you can write the night up the morning after. Your Messier, Caldwell and double star lists. After a few nights it shows which cloud source has been right at your site.

Press `?` in the app for keyboard shortcuts. `R` turns everything on screen pure red.

## Good to know

- Your sites, plans and log live in the browser you use, not in this folder. Settings has a backup button, and the log reminds you to use it.
- If the main weather service is down, cloud still comes from MET Norway and, in the US, the National Weather Service. MET Norway also stands in for wind, rain and temperature. Where wind or rain is unknown, a night is never rated better than Maybe.
- It needs a connection for new forecasts. Without one it shows the last forecast it saved. Targets, the sky chart, the calendar and most tools work offline.
- Seeing is an estimate. It is better at telling good nights from bad ones than at predicting arcseconds. If you log your star sizes, it will offer a correction for your site.
- Ratings and "Best" are judgements built from the forecast. Settings has the limits they use.
- The forecast history behind "improving" and "getting worse" builds up as you use the app, so it is empty at first.
- The Great Red Spot drifts. Its times can be off by 10 to 20 minutes, and you can enter a newer longitude under the list.
- Alerts only fire while Nightglass is open in a tab, though it can be in the background.
- The weather feeds are free for personal, non-commercial use. If you want to sell this or run it for a lot of people, you need a paid Open-Meteo plan and should check the terms of the others.

## Using it on a phone

Open https://tunnelingdude123.github.io/nightglass/ on your phone and add it to the home screen. It also opens offline, or on a very weak signal, after the first visit. What you save stays on that device; use the backup in Settings to move it to another.

Held upright, a phone gets its own layout. The forecast opens on the cloud map with the whole night under it, sunset to sunrise in one frame: cloud, transparency, seeing, Kp, Sun and Moon, wind, temperature and dew point. Tap an hour to read it out and move the map there, tap an icon to learn what it means, and switch to Detailed for every other row. The sky chart fills the screen; its Menu button leads to the other pages.

To host your own copy, put the whole folder on any static web host. GitHub Pages, Netlify and Cloudflare Pages all have free plans.

## Changing things

Plain HTML, CSS and JavaScript with no build step. Edit a file, reload the page.

    js/sources.js      every outside feed, and the list of cloud models
    js/forecast.js     averaging, scoring, the sentence at the top
    js/seeing.js       the seeing calculation and its calibration
    js/models.js       reads NOAA's model files for the forecast maps
    js/score.js        what a night is good for, the best night, forecast history
    js/targets.js      how targets are ranked
    js/solar.js        the Moon map, Jupiter's moons and the Red Spot
    js/events.js       the yearly events: phases, showers, eclipses, planets, pairings
    js/events-soon.js  the night by night ones: Red Spot, Jupiter's moons, Lunar X, Algol
    js/progress.js     what you have seen and captured
    js/explain.js      the explanations
    js/search.js       search everything
    js/chart.js        the forecast chart
    js/sections.js     everything under the chart on the forecast page
    js/sky-gl.js       paints the stars, air and ground of the sky chart on the graphics card
    js/view-*.js       one file per page
    css/app.css        colours are at the top
    css/fonts-inline.css  the fonts written into the page, only for opening it from disk
    data/              catalogues
    tests/run.js       checks the sums against published values: node tests/run.js
    tests/pages.js     opens every page in a browser with made-up weather (needs Playwright)
    tests/feeds.js     asks every live service once whether it still answers as expected: node tests/feeds.js

The first two sets of checks run on GitHub after every push. The live services are asked once a week, separately, so an outage elsewhere never holds up a change; if that one fails, a service has changed. A service that was only busy shows up as a warning. When you change a file the app uses, raise the number at the top of `sw.js` once before it goes to `main`, or people keep their old offline copy. `tests/run.js` fails if you forget.

## Credits

Weather: Open-Meteo (NOAA, ECMWF, DWD, Environment Canada, Met Office, Météo-France, JMA, CMA, CAMS), MET Norway, US National Weather Service. Forecast maps: NOAA HRRR, National Blend of Models and GFS, from the NOAA Open Data program. Space weather: NOAA SWPC. Satellite imagery: NASA GIBS, EUMETSAT. Radar: RainViewer. Light pollution: David Lorenz. Orbits: CelesTrak, Minor Planet Center. Meteor showers: International Meteor Organization. Sky photos: Digitized Sky Survey via CDS. Base maps: Esri, NASA, OpenStreetMap contributors.

Code: Astronomy Engine (MIT), satellite.js (MIT), Leaflet (BSD-2). Typeface: Encode Sans (OFL). Stars and Milky Way outline: d3-celestial (BSD-3). Constellation lines and boundaries: Stellarium (CC BY-SA). Constellation drawings: Johan Meuris, from Stellarium (Free Art License). Deep-sky data: OpenNGC (CC BY-SA 4.0) and Stellarium (GPL-2.0-or-later), so `data/dso.js` carries those licences if you share it.
