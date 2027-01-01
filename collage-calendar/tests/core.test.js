// Collage Calendar — core checks. Run with: node collage-calendar/tests/core.test.js
import { easter, isoWeek, monthGrid, eventsOn, names, addMonths } from "../src/dates.js";
import { TEMPLATES, split, moveDivider, crop } from "../src/collage.js";
import { blank, clean, cleanEvent, parseDates, pages, fill, size, FORMATS, THEMES, LETTERING } from "../src/project.js?v=0.3.0";
import { layoutPage } from "../src/layout.js";
import { COUNTRIES, NAMES, daysOf, holidayMap, proposal, guessCountry, solstice } from "../src/holidays.js?v=0.3.0";
import { preflight, PROFILES } from "../src/check.js";
import { RANGES, printable, dropped } from "../src/glyphs.js?v=0.3.0";
import { TEXTS, LANGS, t, tn, setLang, chooseLang, known } from "../src/i18n.js?v=0.3.0";
import { takenOn } from "../src/exif.js";
import { SIZES, OUTPUTS, MAX, blankStudio, studioSize, addCollage, dropCollage, resolutions, usual } from "../src/studio.js?v=0.3.0";
import { jpegDpi, pngDpi, zip, crc32 } from "../src/picture.js";
import { pack, unpack } from "../src/store.js";
import { buildPdf } from "../src/pdf.js";
import { createRequire } from "module"; import fs from "fs";
const need = createRequire(import.meta.url), lib = need("../vendor/pdf-lib.min.js"), fontkit = need("../vendor/fontkit.umd.min.js");
const font = (f) => fs.readFileSync(new URL(`../fonts/${f}.ttf`, import.meta.url));
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) pass++; else fail++; if (!ok || process.env.VERBOSE) console.log((ok ? "ok   " : "FAIL ") + name + (got !== undefined ? "  → " + JSON.stringify(got) : "")); };
const same = (a, b) => { const f = (x) => (x && typeof x === "object" ? (Array.isArray(x) ? x.map(f) : Object.fromEntries(Object.keys(x).sort().map((k) => [k, f(x[k])]))) : x); return JSON.stringify(f(a)) === JSON.stringify(f(b)); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

// ---- dates ----
const easters = { 2024: "3-31", 2025: "4-20", 2026: "4-5", 2027: "3-28", 2028: "4-16", 2029: "4-1", 2030: "4-21", 2038: "4-25", 2000: "4-23", 1961: "4-2", 1818: "3-22" };
for (const [y, e] of Object.entries(easters)) { const r = easter(+y); check("Easter " + y, `${r.m + 1}-${r.d}` === e, r); }
check("ISO weeks at the year's ends", isoWeek(2026, 11, 31) === 53 && isoWeek(2027, 0, 3) === 53 && isoWeek(2027, 0, 4) === 1 && isoWeek(2024, 11, 30) === 1 && isoWeek(2020, 11, 31) === 53);
const feb27 = monthGrid(2027, 1); check("February 2027 starts on a Monday and is exactly four weeks", feb27.length === 4 && feb27[0].days[0].d === 1 && feb27[3].days[6].d === 28);
let ok = true; for (let y = 2020; y < 2040; y++) for (let m = 0; m < 12; m++) { const g = monthGrid(y, m), d = g.flatMap((w) => w.days).filter((x) => !x.out).map((x) => x.d); if (d.length !== new Date(y, m + 1, 0).getDate() || d.some((x, i) => x !== i + 1) || g[0].days.every((x) => x.out) || g.at(-1).days.every((x) => x.out)) ok = false; }
check("every month from 2020 to 2039 has all its days once and no empty week", ok);
// ---- holidays ----
const nm = (h, k) => (h.get(k) || []).map((x) => x.name).join(), h27 = holidayMap("dk", 2027, "da");
check("Danish holidays 2027", nm(h27, "2027-03-25") === "Skærtorsdag" && nm(h27, "2027-03-26") === "Langfredag" && nm(h27, "2027-05-06") === "Kristi himmelfartsdag" && nm(h27, "2027-05-17") === "2. pinsedag" && nm(h27, "2027-12-26") === "2. juledag");
check("Great Prayer Day ends with 2023", daysOf("dk", 2023).some((x) => x.id === "prayer") && !daysOf("dk", 2024).some((x) => x.id === "prayer"));
check("Denmark opens with the same days as before: 10 public holidays and 5 others", [...h27.values()].flat().filter((x) => x.off).length === 10 && [...h27.values()].flat().length === 15, [...h27.values()].flat().length);
{ // Public holidays of every country against an independent library (date-holidays), whose dates are stored in holidays.json.
  const ref = JSON.parse(fs.readFileSync(new URL("./holidays.json", import.meta.url))), odd = []; let n = 0;
  const known = { is: /-12-24$|-12-31$|^20(24|30)-04-(18|25)$/, es: /-12-26$/, ar: /^2024-(04-01|06-21|10-11)$/ }; // half days; the library's first day of summer a week early; regional Mondays; bridge days set by decree
  for (const c of Object.keys(COUNTRIES)) for (const [y, list] of Object.entries(ref.dates[c])) {
    const mine = new Set(daysOf(c, +y).filter((x) => x.level === 2 && x.y === +y).map((x) => x.n)), day = (s) => Date.parse(s + "T00:00Z") / 86400000, lib = new Set(list.map(day)), e = easter(+y), es = Date.UTC(+y, e.m, e.d) / 86400000;
    for (const k of new Set([...mine, ...lib])) { n++; const s = new Date(k * 86400000).toISOString().slice(0, 10); if (mine.has(k) === lib.has(k) || known[c]?.test(s)) continue; if (["cl", "co", "pe"].includes(c) && (k === es || (c === "cl" && k === es - 1))) continue; /* Easter Sunday is listed there as any Sunday; Chile's Holy Saturday is missing from the library */ odd.push(c + " " + s); }
  }
  check(`${n} public holidays in ${Object.keys(COUNTRIES).length} countries agree with an independent library`, !odd.length && n > 2500, odd.slice(0, 8)); }
const has = (c, y, id, d) => daysOf(c, y).some((x) => x.id === id && `${x.d}/${x.m + 1}` === d);
check("published 2027 dates: Chile, Argentina, Colombia, Italy, Peru", has("cl", 2027, "indigenous", "21/6") && has("cl", 2027, "peter", "28/6") && has("cl", 2027, "patriasextra", "17/9") && has("cl", 2027, "encounter", "11/10") && has("ar", 2027, "guemes", "21/6") && has("ar", 2027, "sanmartin", "16/8") && has("co", 2027, "chiquinquira", "12/7") && has("it", 2027, "francis", "4/10") && has("pe", 2027, "junin", "6/8"));
check("Mother's Day differs by country", has("dk", 2027, "mother", "9/5") && has("no", 2027, "mother", "14/2") && has("gb", 2027, "mother", "7/3") && has("es", 2027, "mother", "2/5") && has("fr", 2027, "mother", "30/5") && has("ar", 2027, "mother", "17/10") && has("mx", 2027, "mother", "10/5"));
check("clocks change on the right days", has("dk", 2027, "clockon", "28/3") && has("dk", 2027, "clockoff", "31/10") && has("us", 2027, "clockon", "14/3") && !daysOf("co", 2027).some((x) => /clock/.test(x.id)));
check("the June solstice of 2027 is at 14:10 UTC", Math.abs(solstice(2027, true) - Date.UTC(2027, 5, 21, 14, 10)) < 120000 && has("dk", 2027, "longest", "21/6") && has("cl", 2027, "shortest", "21/6") && has("dk", 2027, "shortest", "22/12"));
check("every day has a name in three languages that the lettering can print", Object.values(COUNTRIES).every((C) => C.days.every(([id]) => NAMES[id]?.length === 3)) && Object.values(NAMES).every((a) => a.length === 3 && a.every((s) => s && !["clean", "classic", "hand"].some((l) => dropped(l, s).length))));
check("no country lists a day twice", Object.values(COUNTRIES).every((C) => new Set(C.days.map((d) => d[0])).size === C.days.length), Object.entries(COUNTRIES).filter(([, C]) => new Set(C.days.map((d) => d[0])).size !== C.days.length).map(([c]) => c));
check("ticks add and remove days", !holidayMap("dk", 2027, "en", { xmas: false }).has("2027-12-25") && nm(holidayMap("dk", 2027, "es", { mother: true }), "2027-05-09") === "Día de la Madre" && holidayMap("none", 2027, "en").size === 0);
{ const r = proposal("dk", 2027, 7); check("the proposal covers the calendar's own twelve months", r.find((x) => x.id === "easter").dates[0].y === 2028 && r.find((x) => x.id === "xmas").dates[0].y === 2027 && r.every((x) => x.dates.length === 1)); }
check("the country is guessed from the time zone", guessCountry("Europe/Copenhagen") === "dk" && guessCountry("America/Santiago") === "cl" && guessCountry("America/Chicago") === "us" && guessCountry("Asia/Tokyo") === "dk");
check("month and day names", names("da").months[0] === "Januar" && names("da").days[0] === "Mandag" && names("es").days[6] === "Domingo" && names("en").months[11] === "December");
const ev = [{ name: "Ida", kind: "birthday", day: 29, month: 1, year: 2000 }, { name: "Trip", kind: "once", day: 3, month: 6, year: 2027 }, { name: "Bo", kind: "birthday", day: 3, month: 6, year: null }];
check("a 29 February birthday shows on the 28th in ordinary years, with the age", eventsOn(ev, 2027, 1, 28)[0]?.name === "Ida 27" && eventsOn(ev, 2028, 1, 29)[0]?.name === "Ida 28" && !eventsOn(ev, 2028, 1, 28).length);
check("one-off dates show once", eventsOn(ev, 2027, 6, 3).length === 2 && eventsOn(ev, 2028, 6, 3).length === 1);
check("adding months crosses the year", addMonths(2027, 8, 11).y === 2028 && addMonths(2027, 8, 11).m === 7);

// ---- collage ----
for (const t of TEMPLATES) {
  const box = { x: -3, y: -3, w: 216, h: 160 }, g = 2, { frames, dividers } = split(t.t, box, g);
  let clash = false; frames.forEach((a, i) => frames.forEach((b, j) => { if (i < j && a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6) clash = true; }));
  const reach = near(Math.min(...frames.map((f) => f.x)), -3) && near(Math.max(...frames.map((f) => f.x + f.w)), 213) && near(Math.max(...frames.map((f) => f.y + f.h)), 157);
  check(`template ${t.id}: ${t.n} frames, none overlap, edges reached`, frames.length === t.n && !clash && reach && dividers.length >= Math.min(1, t.n - 1));
}
const sp = split(TEMPLATES.find((t) => t.id === "3l").t, { x: 0, y: 0, w: 200, h: 100 }, 2), dv = sp.dividers[0], moved = split(TEMPLATES.find((t) => t.id === "3l").t, { x: 0, y: 0, w: 200, h: 100 }, 2, { "": moveDivider(dv, 10) });
check("dragging a divider 10 mm moves the edge 10 mm", near(moved.frames[0].w - sp.frames[0].w, 10), moved.frames[0].w - sp.frames[0].w);
check("a frame cannot be dragged away", split(TEMPLATES[1].t, { x: 0, y: 0, w: 200, h: 100 }, 2, { "": moveDivider(split(TEMPLATES[1].t, { x: 0, y: 0, w: 200, h: 100 }, 2).dividers[0], 999) }).frames[1].w >= 11.99);
const ph = { w: 4000, h: 3000 }; let c = crop(ph, { zoom: 1, cx: 0, cy: 0 }, 100, 100);
check("a crop fills the frame and stays inside the photo", near(c.w, 3000) && near(c.x, 0) && near(c.dpi, (3000 / 100) * 25.4));
c = crop(ph, { zoom: 2, cx: 1, cy: 1, rot: 1 }, 100, 100); check("a turned, zoomed crop stays inside", c.iw === 3000 && near(c.x + c.w, 3000) && near(c.y + c.h, 4000) && near(c.w, 1500));

// ---- project ----
{ const old = { ...blank(2027), holidays: "none" }; delete old.country; delete old.marks; check("a calendar saved by 0.1.0 opens", clean(old).country === "none" && clean({ ...old, holidays: "dk" }).country === "dk"); }
const P = blank(2027); check("a new project survives cleaning unchanged", same(clean(P), P));
for (const junk of [null, 7, [], { format: "__proto__", theme: "constructor", collages: { m0: { slots: [1, { photo: 3 }], weights: { "": ["x"], "__proto__": [1] } } }, events: [{}, null, { name: "x", day: 31, month: 1 }], startY: NaN, share: "a" }]) { const q = clean(junk, 2027); check("junk becomes a valid project", FORMATS[q.format] && THEMES[q.theme] && q.startY === 2027 && q.events.length === 0 && pages(q).length === 13); }
check("impossible dates are refused", !cleanEvent({ name: "a", kind: "yearly", day: 31, month: 3 }) && !cleanEvent({ name: "a", kind: "once", day: 29, month: 1, year: 2027 }) && cleanEvent({ name: "a", kind: "yearly", day: 29, month: 1 }));
{ const r = parseDates("28/3/1987 Anna\n5.6 Grillfest, haven\n31/2 Nej\nhej\n1-12-2001; Bo"); check("a pasted list of dates is read, and bad lines are returned", r.good.length === 3 && r.good[0].year === 1987 && r.good[0].month === 2 && r.good[0].kind === "birthday" && r.good[1].kind === "yearly" && r.good[2].name === "Bo" && r.bad.length === 2, r); }
check("page counts: 13, 14 with the year page, 26 separate, 1 poster", pages(P).length === 13 && pages({ ...P, overview: true }).length === 14 && pages({ ...P, arrange: "split" }).length === 26 && pages({ ...P, type: "poster" }).length === 1);
const F = clean(P), pics = Array.from({ length: 60 }, (_, i) => ({ id: "f" + i, w: 4000, h: 3000, date: i < 24 ? `2026-${String((i % 12) + 1).padStart(2, "0")}-10` : null }));
const placed = fill(F, pics, true), at = (id) => pics.find((f) => f.id === id);
check("photos go to the month they were taken", F.collages.m4.slots.filter((s) => at(s.photo).date?.slice(5, 7) === "05").length === 2, placed);
const ids = Object.values(F.collages).flatMap((x) => x.slots).filter(Boolean).map((s) => s.photo); check("no photo is used twice", new Set(ids).size === ids.length && ids.length === placed);

// ---- glyphs ----
for (const l of Object.keys(LETTERING)) for (const s of ["r", "b"]) { const have = new Set(fontkit.create(font(`${l}-${s}`)).characterSet); check(`the glyph list matches ${l}-${s}.ttf`, RANGES[l].every(([a, b]) => { for (let x = a; x <= b; x++) if (!have.has(x)) return false; return true; }) && [..."æøåÆØÅñéíóúü¿¡–…“”’·"].every((ch) => have.has(ch.codePointAt(0)))); }
check("unknown characters are dropped and reported", printable("clean", "Søs 🎂 50") === "Søs 50" && dropped("clean", "Søs 🎂 日").join("") === "🎂日" && printable("clean", "A\u030Ase") === "Åse");

// ---- layout: every option combination stays on the page and is readable ----
const faces = {}; for (const l of Object.keys(LETTERING)) faces[l] = { false: fontkit.create(font(l + "-r")), true: fontkit.create(font(l + "-b")) };
const memo = new Map(), measurer = (l) => (s, b, z) => { const k = l + b + s; let w = memo.get(k); if (w === undefined) { const f = faces[l][!!b]; memo.set(k, (w = f.layout(s).advanceWidth / f.unitsPerEm)); } return w * z; };
const people = [{ name: "Christoffer Alexander", kind: "birthday", day: 28, month: 2, year: 1987 }, { name: "Mormor og morfars guldbryllup", kind: "yearly", day: 28, month: 2, year: null }, { name: "Anna", kind: "birthday", day: 5, month: 5, year: 1990 }];
let combos = 0, off = [], tiny = Infinity, over = [];
for (const format of Object.keys(FORMATS)) for (const orient of ["p", "l"]) for (const arrange of ["top", "side", "split"]) for (const grid of ["boxes", "open", "list"]) for (const edge of [true, false]) for (const share of [0.25, 0.55, 0.75]) {
  const type = FORMATS[format].for; if (type === "poster" && arrange !== "top") continue;
  const letters = ["clean", "classic", "hand"][combos % 3], p = clean({ ...blank(2027), type, format, orient, arrange, grid, edge, share, letters, lang: ["da", "en", "es"][combos % 3], poster: combos % 2 ? "mini" : "planner", overview: true, title: "Familien Sepúlveda", subtitle: "Et år i billeder", events: people });
  combos++; const m = measurer(letters), { w, h } = size(p);
  for (const pg of pages(p).filter((x) => x.m === undefined || [2, 7].includes(x.m))) {
    const L = layoutPage(p, pg, m), name = [format, orient, arrange, grid, edge, share, pg.id].join(" ");
    for (const q of L.ops) if (q.t === "text") { const tw = m(q.s, q.b, q.size), x = q.align === "left" ? q.x : q.align === "right" ? q.x - tw : q.x - tw / 2; if (x < 2.9 || x + tw > w - 2.9 || q.y - q.size * 0.75 < 2.9 || q.y > h - 2.9 || !isFinite(x + q.y)) off.push(name + " “" + q.s + "”"); tiny = Math.min(tiny, q.size); }
    if (L.frames.some((f) => !(f.w > 3 && f.h > 3))) over.push(name);
  }
}
check(`${combos} combinations: all text is at least 3 mm inside the trim edge`, !off.length, off.slice(0, 6)); if (off.length) console.log(off.length);
check("no frame collapses", !over.length, over.slice(0, 4));
console.log("smallest text in any combination:", (tiny * 72 / 25.4).toFixed(1), "pt");
const dflt = Math.min(...pages(P).flatMap((pg) => layoutPage(clean({ ...P, events: people }), pg, measurer("clean")).textSizes)); check("A4 as it opens has no text under 5 pt", dflt * 72 / 25.4 >= 5, dflt * 72 / 25.4);
const days = layoutPage(P, pages(P)[3], measurer("clean")).ops.filter((q) => q.t === "text" && q.b && /^\d+$/.test(q.s)).map((q) => +q.s); check("a month page prints the days 1 to 31 once each", days.length === 31 && days.every((d, i) => d === i + 1), days.length);

// ---- checks before printing ----
const lib1 = new Map(pics.map((f) => [f.id, f])), m0 = measurer("clean");
check("an empty calendar is reported", preflight(P, new Map(), "danish", m0).findings[0].level === "warn");
const full = clean(P); fill(full, pics, false); let pf = preflight(full, lib1, "danish", m0); check("a full calendar with large photos has nothing to fix", pf.findings[0].level === "ok" && pf.sheet === "216 × 303 mm" && pf.pages === 13, pf);
pf = preflight(full, new Map(pics.map((f) => [f.id, { ...f, w: 640, h: 480 }])), "danish", m0); check("very small text is reported", preflight(clean({ ...P, format: "a5", share: 0.75, events: people }), new Map(), "danish", m0).findings.some((f) => /points/.test(f.text)));
check("small photos are reported", pf.findings.some((f) => /soft/.test(f.text)));
check("Prodigi is refused in the wrong shape, accepted in the right one", preflight(full, lib1, "prodigi", m0).findings[0].level === "stop" && !preflight(clean({ ...full, arrange: "split", orient: "l" }), lib1, "prodigi", m0).findings.some((f) => f.level === "stop"));

// ---- the interface in three languages ----
{ const gaps = (x) => (x.match(/\{\d\}/g) || []).sort().join(), read = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
  const bad = TEXTS.filter((r) => r.length !== 3 || r.some((x) => !x) || gaps(r[0]) !== gaps(r[1]) || gaps(r[0]) !== gaps(r[2])); check("every text exists in English, Danish and Spanish with the same gaps", !bad.length, bad[0]);
  check("no text is listed twice", new Set(TEXTS.map((r) => r[0])).size === TEXTS.length, TEXTS.map((r) => r[0]).filter((x, i, a) => a.indexOf(x) !== i));
  const html = read("index.html"), body = html.slice(html.indexOf("<body>")).replace(/<script[^]*?<\/script>/g, ""), plain = (x) => x.replace(/&amp;/g, "&"), same = new Set(["Collage", "Calendar", "‹", "›"]);
  const texts = [...body.matchAll(/>([^<]+)</g)].map((m) => plain(m[1]).trim()).concat([...body.matchAll(/(?:aria-label|placeholder)="([^"]+)"/g)].map((m) => plain(m[1]))).filter((x) => /[A-Za-z]/.test(x) && !same.has(x));
  const missing = texts.filter((x) => !known(x)); check(`all ${texts.length} texts of the page can be translated`, !missing.length, missing);
  const js = ["app.js", "src/check.js"].map(read).join("\n"), keys = [...js.matchAll(/\b(?:t|tn)\(([^;]*)/g)].flatMap((m) => [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((q) => q[1])).filter((k) => /^[A-Z{].*[ .:…]/.test(k)); const lost = [...new Set(keys)].filter((k) => !known(k)); check(`all ${new Set(keys).size} sentences in the code can be translated`, keys.length > 60 && !lost.length, lost);
  const named = [...Object.values(FORMATS).filter((f) => f.cm).map((f) => f.name), ...Object.values(THEMES).map((x) => x.name), ...Object.values(SIZES).flatMap((x) => (x.cm || x.px || x.name === "Own size" ? [x.name, x.group] : [x.group])), ...Object.values(OUTPUTS).flatMap((x) => [x.name, x.note]), ...Object.values(PROFILES).flatMap((x) => [x.name, x.note]), ...Object.values(COUNTRIES).map((x) => x.note).filter(Boolean), ...[...js.matchAll(/EXAMPLES = (.*);/g)].flatMap((m) => [...m[1].matchAll(/\["([^"]+)"/g)].map((q) => q[1]))]; check("names of formats, colours, outputs and examples too", named.length > 25 && named.every(known), named.filter((x) => !known(x)));
  setLang("da"); const da = preflight(P, new Map(), "danish", m0).findings[0].text; setLang("es"); const es = tn(1, "{0} photo", "{0} photos") + tn(2, "{0} photo", "{0} photos"); setLang("en");
  check("texts come out in the chosen language", /rammer har intet foto/.test(da) && es === "1 foto2 fotos", [da, es]); check("the language follows the browser, or the choice made", chooseLang(["da-DK", "en"]) === "da" && chooseLang(["es-CL"]) === "es" && chooseLang(["fr", "sv"]) === "en" && chooseLang(["da"], "es") === "es" && Object.keys(LANGS).length === 3); }

// ---- Exif ----
{ const b = new ArrayBuffer(200), d = new DataView(b), t = 12; d.setUint16(0, 0xffd8); d.setUint16(2, 0xffe1); d.setUint16(4, 150); d.setUint32(6, 0x45786966); d.setUint16(t, 0x4949); d.setUint16(t + 2, 42, true); d.setUint32(t + 4, 8, true); d.setUint16(t + 8, 1, true);
  const e = t + 10; d.setUint16(e, 0x8769, true); d.setUint32(e + 8, 30, true); d.setUint16(t + 30, 1, true); const s = t + 32; d.setUint16(s, 0x9003, true); d.setUint32(s + 8, 60, true); [..."2026:07:14 10:00:00"].forEach((ch, i) => d.setUint8(t + 60 + i, ch.charCodeAt(0)));
  check("the date taken is read from a JPEG", takenOn(b) === "2026-07-14", takenOn(b)); check("other files give no date", takenOn(new ArrayBuffer(4)) === null && takenOn(b.slice(0, 40)) === null); }

// ---- collages on their own ----
{ const S = blankStudio(); check("new collages survive cleaning unchanged, and stay collages", same(clean(S), S));
  for (const junk of [{ type: "collage" }, { type: "collage", order: ["__proto__", "c1", "c1", 4], collages: [], format: "toString", own: [NaN, 9e9], bg: "red", gap: -4, margin: 1e9 }]) { const q = clean(junk); check("junk becomes valid collages", q.order.length === 1 && q.order[0] === "c1" && SIZES[q.format] && /^#[0-9a-f]{6}$/.test(q.bg) && q.own.every((v) => v >= 30 && v <= 1000) && q.gap >= 0 && q.margin <= 40); }
  const q = clean(S); q.collages.c1.slots = [{ photo: "a", zoom: 1, cx: 0.5, cy: 0.5, rot: 0 }]; addCollage(q, 0, true); addCollage(q, 0, false); check("adding puts the new one after, copying copies the photos", q.order.join() === "c1,c3,c2" && q.collages.c2.slots[0].photo === "a" && !q.collages.c3.slots.length && pages(q).map((x) => x.n).join() === "1,2,3");
  q.collages.c2.slots[0].zoom = 3; check("a copy is independent", q.collages.c1.slots[0].zoom === 1); dropCollage(q, 1); check("deleting removes only that one", q.order.join() === "c1,c2" && !q.collages.c3 && same(clean(q), { ...q, next: 3 }));
  let wrong = []; for (const f of Object.keys(SIZES)) for (const orient of ["p", "l"]) for (const margin of [0, 40]) for (const gap of [0, 20]) for (const T of TEMPLATES) for (const B of [0, 3]) {
    const p = clean({ ...S, format: f, orient, margin, gap }); p.collages.c1.tpl = T.id; const { w, h } = studioSize(p), L = layoutPage(p, pages(p)[0], null, B), x1 = Math.max(...L.frames.map((z) => z.x + z.w)), x0 = Math.min(...L.frames.map((z) => z.x)), edge = margin ? 1 : 0;
    if (L.frames.length !== T.n || L.frames.some((z) => z.w < 2 || z.h < 2) || (edge ? x0 < 1 || x1 > w - 1 : !near(x0, -B) || !near(x1, w + B)) || L.ops.some((o) => o.t === "text")) wrong.push([f, orient, margin, gap, T.id].join(" ")); }
  check("every size, border and collage: frames fill the area, and no text", !wrong.length, wrong.slice(0, 4));
  check("screen pictures have exactly the promised pixels", ["s11", "s45", "s916"].every((f) => { const r = resolutions({ ...S, format: f, orient: "p" })[0]; return r.w === SIZES[f].px[0] && r.h === SIZES[f].px[1]; }) && resolutions({ ...S, format: "s916", orient: "l" })[0].w === 1920);
  const a4 = resolutions(S); check("A4 at 300 dots per inch is 3508 × 2480, and very large sheets start lower", a4[0].w === 3508 && a4[0].h === 2480 && usual(a4) === 0 && resolutions({ ...S, format: "p70" })[usual(resolutions({ ...S, format: "p70" }))].mp <= 36);
  const o = { only: "c1", bleed: 0 }, few = new Map([["a", { w: 500, h: 400 }]]), s1 = clean({ ...S, format: "s11" }); s1.collages.c1.tpl = "1"; s1.collages.c1.slots = [{ photo: "a" }]; check("an enlarged photo is reported for screens", /enlarged/.test(preflight(clean(s1), few, null, null, o).findings[0].text));
  const J = new Uint8Array(fs.readFileSync(new URL("./pixel.jpg", import.meta.url))), j = jpegDpi(J, 300), bare = Uint8Array.from([0xff, 0xd8, 0xff, 0xdb, 0, 2]), k = jpegDpi(bare, 150); check("a JPEG carries its dots per inch", j[13] === 1 && j[14] * 256 + j[15] === 300 && j.length === J.length && k[14] * 256 + k[15] === 150 && k.length === bare.length + 18);
  check("checksums are right", crc32(new TextEncoder().encode("123456789")) === 0xcbf43926); check("at most " + MAX + " collages", clean({ ...S, order: Array.from({ length: 99 }, (_, i) => "c" + i), collages: Object.fromEntries(Array.from({ length: 99 }, (_, i) => ["c" + i, {}])) }).order.length === MAX);
  check("a zip has an entry and a listing for each file", zip([{ name: "æ.jpg", bytes: J }, { name: "b", bytes: J }]).length === 2 * 3 + 2 * 2 + 1); void pngDpi;
  const d = await lib.PDFDocument.load(await buildPdf({ lib, fontkit, fonts: null, pages: pages(q).map((x) => layoutPage(q, x, null, 3)), jpeg: async () => J, title: "x" })); check("PDF: one page for each collage, with bleed", d.getPageCount() === 2 && near((d.getPage(0).getWidth() * 25.4) / 72, 303, 1e-3)); }

// ---- saved file ----
{ const jpg = new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }), png = new Blob([new Uint8Array([9, 8])], { type: "image/png" }), file = pack(P, [{ id: "a", name: "æ.jpg", w: 1, h: 1, date: "2026-01-02", blob: jpg }, { id: "b", name: "b", w: 1, h: 1, blob: png }]);
  const r = await unpack(file); check("a saved file opens with its photos", same(clean(r.project), P) && r.photos[0].name === "æ.jpg" && [...new Uint8Array(await r.photos[1].blob.arrayBuffer())].join() === "9,8");
  let refused = 0; for (const f of [new Blob(["hello there, not it"]), file.slice(0, file.size - 1), file.slice(0, 40)]) await unpack(f).catch(() => refused++); check("other or damaged files are refused", refused === 3, refused); }

// ---- PDF ----
{ const jpeg = new Uint8Array(fs.readFileSync(new URL("./pixel.jpg", import.meta.url))), bytes = async (p, profile) => buildPdf({ lib, fontkit, fonts: { r: font("clean-r"), b: font("clean-b") }, pages: pages(p).map((pg) => layoutPage(p, pg, m0, profile.bleed)), jpeg: async () => jpeg, title: "Test", turnLast: profile.turnLast });
  const d = await lib.PDFDocument.load(await bytes(full, { bleed: 3 })), pg = d.getPage(0), mm = (x) => (x * 25.4) / 72, t = pg.getTrimBox(), b = pg.getBleedBox();
  check("PDF: 13 pages of 216 × 303 mm with a 210 × 297 mm trim box, 3 mm in", d.getPageCount() === 13 && near(mm(pg.getWidth()), 216, 1e-3) && near(mm(pg.getHeight()), 303, 1e-3) && near(mm(t.width), 210, 1e-3) && near(mm(t.height), 297, 1e-3) && near(mm(t.x), 3, 1e-3) && near(mm(b.width), 216, 1e-3));
  const q = await lib.PDFDocument.load(await bytes(clean({ ...full, arrange: "split", orient: "l" }), { bleed: 0, turnLast: true })); check("PDF: Prodigi has 26 landscape pages at exact size", q.getPageCount() === 26 && near(mm(q.getPage(0).getWidth()), 297, 1e-3)); }

console.log(`core: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
