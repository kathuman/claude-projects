# World Radio Map

Online radio stations on a world map: play them, search by station, city, country or category, keep favourites, and see which
stations are silent or misplaced. A spectrum analyser and an oscilloscope show the sound. [Open it](https://kathuman.github.io/claude-projects/world-radio-map/) ·
[How it was made, and where the stations come from](https://kathuman.github.io/claude-projects/world-radio-map/about.html) ·
[Android app](https://github.com/kathuman/claude-projects/releases)

```
index.html, app.js, style.css   the page
src/core.js                     the logic without the page: projection, categories, location check, problem record, city names
data/countries-*.json           country outlines, fine and coarse: Natural Earth through world-atlas 2.0.2
data/cities.json                [name, lat, lon, country, population in thousands, capital]: GeoNames, 15,000 people or more, and capitals
data/iso.json                   country codes: letters to numbers
vendor/                         hls.js 1.5.17 (Apache-2.0), topojson-client 3.1.0 (ISC)
android/                        a Java shell around the same files: background play, lock screen controls, http stations, Google Cast, output picker
tests/                          core.test.js, browser_test.py (Playwright), wave_test.py (sound display, sharing, updates;
                                Chromium and Firefox), cast_test.py (simulated speakers), phone_test.py (room for the lists on phones), globe_test.py, android-smoke.sh (emulator, live stations), cors_survey.py (how many stations can be drawn)
```

Stations come live from [Radio Browser](https://www.radio-browser.info/) (public domain). City data by
[GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Releasing

Set the new version in `app.js`, `android/app/build.gradle` (raise `versionCode` too), and the `?v=` and labels in `index.html` and
`about.html`; `core.test.js` checks them. A push to `main` with a new version builds the app and publishes it as a release.

**One key for ever.** Android installs an update only if it is signed with the same key as the app on the phone. The key is stored in
the repository secrets `WORLD_RADIO_KEYSTORE` (the file `radio.jks` in base64) and `WORLD_RADIO_KEYSTORE_PASSWORD`. Its fingerprint is in
`android/key.sha256`. Without the secrets nothing is released, and a release signed with any other key is stopped. Never commit the key
itself, and keep a copy: if it is lost, everyone has to uninstall and reinstall. Once the secrets are set, start the workflow
"World Radio Map tests" by hand on `main` to publish a version that was waiting for them.
