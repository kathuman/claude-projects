# Collage Calendar — design a photo calendar and print it

**Early development.** Lays out wall calendars and year posters with photo collages, Danish holidays, week numbers and
your own dates, and writes a PDF at print size. Everything runs in the browser; photos are never uploaded.

**Open it → [kathuman.github.io/claude-projects/collage-calendar](https://kathuman.github.io/claude-projects/collage-calendar/)**

## What it does

- Wall calendars in A3, A4, A5, square (21, 30 cm) and slim (14.8 × 40 cm); posters in A3, A2, B2 and B1.
- 21 collages with movable, zoomable photos and resizable frames; photos can be placed by the month they were taken.
- Any first month; English, Danish and Spanish; birthdays with ages; a pasted list of dates.
- PDF with vector text, embedded fonts, trim and bleed boxes. Three outputs: print shop (3 mm bleed), exact size, and
  Prodigi's undated calendar (26 pages).
- A check before export: empty frames, soft photos, dates that do not fit, text that is too small.

## What it is not

- No sample has been printed and checked yet.
- Colours are RGB, and the file is not PDF/X. Print shops convert to CMYK.
- It does not order prints. That is a possible later phase.

## Files

- `src/dates.js` — month grids, ISO weeks, Easter and Danish holidays, the user's dates.
- `src/collage.js` — collage templates, dividers and cropping.
- `src/project.js` — formats, themes, page list, and cleaning of loaded files.
- `src/layout.js` — lays out a page as drawing operations in millimetres. `src/draw.js` (screen) and `src/pdf.js` (print)
  draw the same list.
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
inside the trim edge. The browser test designs a calendar, reloads it, saves and reopens it, and compares the PDF with the screen.
