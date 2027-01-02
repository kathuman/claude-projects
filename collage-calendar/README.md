# Collage Calendar — design a photo calendar and print it

**Early development.** Lays out wall calendars and year posters with photo collages, the holidays of 19 countries, week
numbers and your own dates, and writes a PDF at print size. Everything runs in the browser; photos are never uploaded.

**Open it → [kathuman.github.io/claude-projects/collage-calendar](https://kathuman.github.io/claude-projects/collage-calendar/)**

## What it does

- Wall calendars in A3, A4, A5, square (21, 30 cm) and slim (14.8 × 40 cm); posters in A3, A2, B2 and B1.
- 21 collages with movable, zoomable photos and resizable frames; photos can be placed by the month they were taken.
- Interface and calendar in English, Danish and Spanish, set separately. Any first month.
- Holidays proposed for the country where the calendar will hang, each with a tick, plus other days worth marking there
  (Mother's Day, clock changes, Advent and so on).
- Your own dates, with examples to start from, birthdays with ages, and a pasted list.
- PDF with vector text, embedded fonts, trim and bleed boxes. Three outputs: print shop (3 mm bleed), exact size, and
  Prodigi's undated calendar (26 pages).
- A check before export: empty frames, soft photos, dates that do not fit, text that is too small.

## Free collages and texts

Any collage, in the calendar or on its own, can be **free** instead of in frames: photos are dragged, turned to any angle,
resized and stacked, with no edge, a white edge or an instant-photo edge. Every photo can carry a text, below it or on it,
which turns with it, or dragged anywhere on the page with its own colour and angle. Frames and free photos are placed by the trimmed page, so a picture and a PDF with bleed look the same.

## Collages on their own

**[Collages](https://kathuman.github.io/claude-projects/collage-calendar/#collages)** is a second section with its own
photos, pages and undo. It makes collages without a calendar and exports them as JPEG, PNG or PDF (exact size or 3 mm
bleed), one or all at once (pictures in a zip). Sizes: prints and frames from 10 × 15 to 70 × 100 cm, A5 to A2, three
screen formats, or any size. Up to 30 collages are open at once as named tabs, each with its own size and look; opening a file
adds its collages to them. Picture files carry their dots per inch.

## What it is not

- No sample has been printed and checked yet.
- Colours are RGB, and the file is not PDF/X. Print shops convert to CMYK.
- Only national holidays are complete. Argentina sets bridge days by decree, and Peru may move some holidays; the app says so.
- It does not order prints. That is a possible later phase.

## Files

- `src/dates.js` — month grids, ISO weeks, Easter, the user's dates.
- `src/holidays.js` — holidays and other days by country, as rules, with names in three languages.
- `src/i18n.js` — the interface in Danish and Spanish; the English text is the key. `about.*.html` — the About page.
- `src/collage.js` — collage templates, dividers and cropping.
- `src/project.js` — formats, themes, page list, and cleaning of loaded files.
- `src/layout.js` — lays out a page as drawing operations in millimetres. `src/draw.js` (screen) and `src/pdf.js` (print)
  draw the same list.
- `src/place.js` — places photos and their texts, in frames or freely; hit testing and scattering.
- `src/studio.js` — the Collages section: sizes, project, layout, outputs. `src/picture.js` — dots per inch in JPEG and PNG, and the zip.
- `src/check.js` — the check before export, and the output profiles. `src/store.js` — browser storage and the saved file.
- `src/glyphs.js` — the characters in the bundled fonts. `src/exif.js` — date taken. `src/sample.js` — sample pictures.
- `app.js` — the page. `vendor/` — pdf-lib 1.17.1 and @pdf-lib/fontkit 1.1.1 (MIT). `fonts/` — subsets under the SIL OFL.

## Tests

```
node collage-calendar/tests/core.test.js
node collage-calendar/tests/release.test.js
python3 collage-calendar/tests/browser_test.py     # needs playwright, pillow and poppler-utils
```

The core tests lay out every combination of format, arrangement and day style and check that all text stays at least 3 mm
inside the trim edge. They compare the public holidays of every country for 2024–2036 with
[date-holidays](https://github.com/commenthol/date-holidays) (dates stored in `tests/holidays.json`, data CC BY-SA 3.0), and
check that no text lacks a translation. The browser test designs a calendar, reloads it, saves and reopens it, and compares the PDF with the screen.
