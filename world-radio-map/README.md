# World Radio Map

Online radio stations on a world map: play them, search by station, city, country or category, keep favourites in folders, and see which
stations are silent or misplaced. A spectrum analyser and an oscilloscope show the sound. [Open it](https://kathuman.github.io/claude-projects/world-radio-map/) ·
[How it was made, and where the stations come from](https://kathuman.github.io/claude-projects/world-radio-map/about.html) ·
[Android app](https://github.com/kathuman/claude-projects/releases) ·
[iPhone](https://kathuman.github.io/claude-projects/world-radio-map/about.html#iphone)

```
index.html, app.js, style.css   the page
about.html, about.es.html, about.da.html   how it was made; change all three together
src/i18n.js                     every text in Spanish and Danish, keyed by the English one, and the names of cities
src/core.js                     the logic without the page: projection, categories, location check, problem record, city names
data/countries-*.json           country outlines, fine and coarse: Natural Earth through world-atlas 2.0.2
data/cities.json                [name, lat, lon, country, population in thousands, capital]: GeoNames, 15,000 people or more, and capitals
data/iso.json                   country codes: letters to numbers
vendor/                         hls.js 1.7.5 (Apache-2.0), topojson-client 3.1.0 (ISC)
android/                        a Java shell around the same files: background play, lock screen controls, http stations, Google Cast, output picker
ios/                            a Swift shell around the same files: Player.swift plays (background, lock screen, http stations, AirPlay), bridge.js
                                stands in for the <audio> element and the Android link. Xcode copies the page in at build time
app.webmanifest, icons/         for "Add to Home Screen"
tests/                          core.test.js, browser_test.py (Playwright), wave_test.py (sound display, sharing, updates;
                                Chromium and Firefox), cast_test.py (simulated speakers), phone_test.py (room for the lists on phones), globe_test.py, folders_test.py, language_test.py (nothing left in English, nothing cut off), security_test.py (hostile stations,
                                backups and saved data), cast_live.py (Google's script under the content policy), iphone_test.py (the page with the iPhone bridge, WebKit),
                                android-smoke.sh and ios-smoke.sh (emulator and simulator, live stations), cors_survey.py (how many stations can be drawn)
```

Stations come live from [Radio Browser](https://www.radio-browser.info/) (public domain). City data by
[GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Languages

English is written in the page and the scripts. `src/i18n.js` has each text in Spanish and Danish. In `app.js`, a text is `['English with {0}', value]`,
shown with `put()` or `t_()`; a new one goes into `i18n.js` too, or `core.test.js` fails. The Android app's own texts are in
`android/app/src/main/res/values*/strings.xml`. The choice of language is `?lang=`, then the last choice, then the browser's.

## Releasing

Set the new version in `app.js`, `android/app/build.gradle` (raise `versionCode` too), `ios/WorldRadioMap.xcodeproj/project.pbxproj`
(`MARKETING_VERSION`, and raise `CURRENT_PROJECT_VERSION`), and the `?v=` and labels in `index.html` and
the three About pages; `core.test.js` checks them. A push to `main` with a new version builds the app and publishes it as a release.

**iPhone.** The release holds `world-radio-map.ipa`, which is not signed and so installs on no iPhone by itself. Signing it, TestFlight and the
App Store need a paid Apple Developer account. None is set up here.

**One key for ever.** Android installs an update only if it is signed with the same key as the app on the phone. The key is stored in
the secrets `WORLD_RADIO_KEYSTORE` (the file `radio.jks` in base64) and `WORLD_RADIO_KEYSTORE_PASSWORD`. Its fingerprint is in
`android/key.sha256`. Without the secrets nothing is released, and a release signed with any other key is stopped. Never commit the key
itself, and keep a copy: if it is lost, everyone has to uninstall and reinstall. Once the secrets are set, start the workflow
"World Radio Map tests" by hand on `main` to publish a version that was waiting for them.

**Who can use the key.** Only the job `release` asks for it. That job builds nothing: it signs the file made by `package` with Google's
`apksigner`. Its environment is called `release`. Under Settings > Environments > release, allow only the branch `main` and keep the two
secrets there instead of at repository level, so that no other branch or workflow can read them.

**Locked tools.** The workflow names every action by commit, with the version beside it. To update one, look up the commit of the new
version and change both.
