# World Radio Map

Online radio stations on a world map, with search, favourites and a sleep timer. One self-contained page: `index.html`.

- **Stations** are fetched in the browser from [Radio Browser](https://www.radio-browser.info/), and cached for a day.
- **Favourites** stay in the browser's local storage. Save a backup from the Favourites tab.
- **Known limit:** from an https page, browsers may block stations that only stream over http. Opening a downloaded copy of the page avoids that.
- **Status:** early development. Checked against a simulated directory and streams, and confirmed playing live stations on a laptop.

Bundled in the page: [hls.js](https://github.com/video-dev/hls.js) 1.5.17 (Apache-2.0),
[topojson-client](https://github.com/topojson/topojson-client) 3.1.0 (ISC),
[world-atlas](https://github.com/topojson/world-atlas) 2.0.2 (ISC, Natural Earth data).
