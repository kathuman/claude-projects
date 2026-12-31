# World Radio Map

Online radio stations on a world map: play them, search by station, city, country or category, keep favourites, and see which
stations are silent or misplaced. A spectrum analyser and an oscilloscope show the sound. [Open it](https://kathuman.github.io/claude-projects/world-radio-map/) ·
[How it was made, and where the stations come from](https://kathuman.github.io/claude-projects/world-radio-map/about.html) ·
[Android app](https://github.com/kathuman/claude-projects/releases)

```
index.html, app.js, style.css   the page
src/core.js                     the logic without the page: projection, categories, location check, problem record, city names
data/countries-50m.json         country outlines: Natural Earth through world-atlas 2.0.2
data/cities.json                [name, lat, lon, country, population in thousands, capital]: GeoNames, 15,000 people or more, and capitals
data/iso.json                   country codes: letters to numbers
vendor/                         hls.js 1.5.17 (Apache-2.0), topojson-client 3.1.0 (ISC)
android/                        a Java shell around the same files: background play, lock screen controls, http stations
tests/                          core.test.js, browser_test.py (Playwright), wave_test.py (sound display, sharing, updates;
                                Chromium and Firefox), android-smoke.sh (emulator, live stations), cors_survey.py (how many stations can be drawn)
```

Stations come live from [Radio Browser](https://www.radio-browser.info/) (public domain). City data by
[GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Releasing

Set the new version in `app.js`, `android/app/build.gradle` (raise `versionCode` too), and the `?v=` and labels in `index.html`
and `about.html`, with the download link; `core.test.js` checks most of these. A push to `main` with a new version builds the app and
publishes it as a release.

Without a signing key, each release gets a one-off key and cannot be installed over the previous one. To fix that for good, create
a key once and store it as repository secrets:

```bash
keytool -genkeypair -keystore radio.jks -alias radio -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 radio.jks      # -> secret WORLD_RADIO_KEYSTORE; its password -> WORLD_RADIO_KEYSTORE_PASSWORD
```

Keep `radio.jks` somewhere safe and never commit it.
