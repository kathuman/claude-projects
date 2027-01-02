// The calendar being designed: formats, defaults, its list of pages, and cleaning of anything loaded from a file. No DOM.
import { template } from "./collage.js?v=0.4.0";
import { addMonths } from "./dates.js?v=0.4.0";
import { studioSize, studioPages, cleanStudio } from "./studio.js?v=0.4.0";
import { collageOf, cleanStyle, cleanPlace, isFree } from "./place.js?v=0.4.0";
import { COUNTRIES, NAMES } from "./holidays.js?v=0.4.0";

// Trim sizes in mm, upright.
export const FORMATS = {
  a4: { name: "A4", w: 210, h: 297, for: "wall" }, a3: { name: "A3", w: 297, h: 420, for: "wall" }, a5: { name: "A5", w: 148, h: 210, for: "wall" },
  sq21: { name: "Square {0}", cm: "21 × 21 cm", w: 210, h: 210, for: "wall" }, sq30: { name: "Square {0}", cm: "30 × 30 cm", w: 300, h: 300, for: "wall" },
  slim: { name: "Slim {0}", cm: "14.8 × 40 cm", w: 148, h: 400, for: "wall" },
  pa3: { name: "A3", w: 297, h: 420, for: "poster" }, pa2: { name: "A2", w: 420, h: 594, for: "poster" },
  pb2: { name: "B2 (50 × 70 cm)", w: 500, h: 700, for: "poster" }, pb1: { name: "B1 (70 × 100 cm)", w: 700, h: 1000, for: "poster" },
};
export const THEMES = {
  paper: { name: "Paper", bg: "#ffffff", ink: "#1a1a1a", dim: "#6b6b6b", line: "#c8c8c8", accent: "#b8322a" },
  linen: { name: "Linen", bg: "#f7f1e5", ink: "#3a2c1f", dim: "#7d6a56", line: "#d6c7b0", accent: "#a4472a" },
  fjord: { name: "Fjord", bg: "#ffffff", ink: "#12344d", dim: "#58748a", line: "#bfd0dc", accent: "#c2571a" },
  forest: { name: "Forest", bg: "#eef2ea", ink: "#20352a", dim: "#5f7567", line: "#c2cfc2", accent: "#a8481f" },
  night: { name: "Night", bg: "#15222e", ink: "#f3f1ea", dim: "#a3b1bd", line: "#3f5162", accent: "#f4b84a" },
};
export const LETTERING = { clean: "Clean", classic: "Classic", hand: "Handwritten" };
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export function size(p) {
  if (p.type === "collage") return studioSize(p);
  const f = FORMATS[p.format];
  return p.orient === "l" ? { w: f.h, h: f.w } : { w: f.w, h: f.h };
}
// Wall calendars are bound along the top edge: holes and hook need this much room, in mm.
export const BINDING = 12;

// Every page, in printing order. `photo` names the collage it carries, if any.
export function pages(p) {
  if (p.type === "collage") return studioPages(p);
  if (p.type === "poster") return [{ id: "poster", kind: "poster", photo: "poster" }];
  const out = [{ id: "cover", kind: "cover", photo: "cover" }];
  for (let i = 0; i < 12; i++) {
    const t = addMonths(p.startY, p.startM, i);
    if (p.arrange === "split") out.push({ id: "p" + i, kind: "photo", photo: "m" + i, ...t, i }, { id: "g" + i, kind: "grid", ...t, i });
    else out.push({ id: "m" + i, kind: "month", photo: "m" + i, ...t, i });
  }
  if (p.arrange === "split") out.push({ id: "back", kind: "back", photo: "back" });
  else if (p.overview) out.push({ id: "overview", kind: "overview" });
  return out;
}

export const COLLAGES = ["cover", ...Array.from({ length: 12 }, (_, i) => "m" + i), "back", "poster"];
const collage = collageOf;

export function blank(year, month = 0, lang = "en", country = "dk") {
  const c = {};
  for (const id of COLLAGES) c[id] = collage("1");
  ["3l", "2big", "4g", "3t", "3r", "2h", "4l", "3l", "4s", "3t", "2big", "4g"].forEach((t, i) => (c["m" + i].tpl = t));
  c.poster.tpl = "5m";
  return {
    v: 1, type: "wall", format: "a4", orient: "p", startY: year, startM: month, title: "", subtitle: "", lang, country, marks: {}, weekNos: true,
    arrange: "top", share: 0.55, grid: "boxes", poster: "planner", edge: true, gap: 2, theme: "paper", letters: "clean", overview: false, events: [], collages: c,
  };
}

const num = (x, lo, hi, d) => (typeof x === "number" && isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
const int = (x, lo, hi, d) => Math.round(num(x, lo, hi, d));
const text = (x, n) => (typeof x === "string" ? x.slice(0, n) : "");
const one = (x, list, d) => (list.includes(x) ? x : d);

// Turn anything (an old save, a damaged or hand-edited file) into a valid project.
export function clean(raw, year = new Date().getFullYear()) {
  const r = raw && typeof raw === "object" ? raw : {};
  if (r.type === "collage") return cleanStudio(r, cleanCollage);
  const d = blank(year), p = { ...d, marks: {} };
  p.type = one(r.type, ["wall", "poster"], d.type);
  p.format = typeof r.format === "string" && has(FORMATS, r.format) && FORMATS[r.format].for === p.type ? r.format : p.type === "poster" ? "pa2" : "a4";
  p.orient = one(r.orient, ["p", "l"], "p");
  p.startY = int(r.startY, 1900, 2200, d.startY); p.startM = int(r.startM, 0, 11, 0);
  p.title = text(r.title, 80); p.subtitle = text(r.subtitle, 120);
  p.lang = one(r.lang, ["en", "da", "es"], "en"); // before 0.2.0 the choice was "holidays": Denmark or none
  p.country = one(r.country, [...Object.keys(COUNTRIES), "none"], r.holidays === "none" ? "none" : "dk");
  for (const [k, on] of Object.entries(r.marks && typeof r.marks === "object" ? r.marks : {})) if (has(NAMES, k) && typeof on === "boolean") p.marks[k] = on;
  p.weekNos = r.weekNos !== false;
  p.arrange = one(r.arrange, ["top", "side", "split"], "top"); p.share = num(r.share, 0.25, 0.75, 0.55);
  p.grid = one(r.grid, ["boxes", "open", "list"], "boxes"); p.poster = one(r.poster, ["planner", "mini"], "planner");
  p.edge = r.edge !== false; p.gap = num(r.gap, 0, 12, 2);
  p.theme = typeof r.theme === "string" && has(THEMES, r.theme) ? r.theme : "paper"; p.letters = typeof r.letters === "string" && has(LETTERING, r.letters) ? r.letters : "clean";
  p.overview = r.overview === true;
  p.events = (Array.isArray(r.events) ? r.events : []).slice(0, 1000).map((e) => cleanEvent(e)).filter(Boolean);
  const src = r.collages && typeof r.collages === "object" ? r.collages : {};
  p.collages = {};
  for (const id of COLLAGES) {
    p.collages[id] = cleanCollage(src[id], d.collages[id]);
  }
  return p;
}

function cleanCollage(raw, fallback) {
  const c = raw && typeof raw === "object" ? raw : fallback, tpl = template(c.tpl), weights = {}, look = cleanStyle(c), free = look.mode === "free";
  for (const [k, w] of Object.entries(c.weights && typeof c.weights === "object" ? c.weights : {}))
    if (/^(\d+(\.\d+)*)?$/.test(k) && Array.isArray(w) && w.length < 9 && w.every((x) => typeof x === "number" && isFinite(x) && x > 0)) weights[k] = w.slice();
  return {
    tpl: tpl.id, weights, caption: text(c.caption, 120), ...look,
    slots: (Array.isArray(c.slots) ? c.slots : []).slice(0, 40).map((s) => (s && typeof s === "object" && typeof s.photo === "string"
      ? cleanPlace(s, { photo: s.photo.slice(0, 60), zoom: num(s.zoom, 1, 6, 1), cx: num(s.cx, 0, 1, 0.5), cy: num(s.cy, 0, 1, 0.5), rot: int(s.rot, 0, 3, 0) }, free) : null)).filter((s) => s || !free),
  };
}

// A date of the user's, or null if it cannot exist.
export function cleanEvent(e) {
  if (!e || typeof e !== "object") return null;
  const name = text(e.name, 60).trim(), kind = one(e.kind, ["birthday", "yearly", "once"], "yearly");
  const month = e.month, day = e.day, year = Number.isInteger(e.year) && e.year >= 1800 && e.year <= 2200 ? e.year : null;
  if (!name || !Number.isInteger(month) || month < 0 || month > 11 || !Number.isInteger(day) || day < 1) return null;
  if (kind === "once" && !year) return null;
  if (day > new Date(Date.UTC(kind === "once" ? year : 2000, month + 1, 0)).getUTCDate()) return null;
  return { name, kind, day, month, year };
}

// Put photos into the empty frames. With dates, each photo goes to the month it was taken; the rest fill what is left, in order.
export function fill(p, photos, byDate) {
  const used = new Set(), empty = [];
  for (const pg of pages(p)) {
    if (!pg.photo) continue;
    const c = p.collages[pg.photo], n = template(c.tpl).n;
    if (isFree(c)) { for (const s of c.slots) used.add(s.photo); continue; } // free collages have no frames to fill
    for (let i = 0; i < n; i++) if (c.slots[i]) used.add(c.slots[i].photo); else empty.push({ c, i, m: pg.m, back: pg.kind === "back" });
  }
  const rest = photos.filter((f) => !used.has(f.id)), put = (e, f) => { while (e.c.slots.length < e.i) e.c.slots.push(null); e.c.slots[e.i] = { photo: f.id, zoom: 1, cx: 0.5, cy: 0.5, rot: 0 }; };
  let placed = 0;
  if (byDate) for (const e of empty) {
    if (e.m === undefined) continue;
    const k = rest.findIndex((f) => f.date && Number(f.date.slice(5, 7)) - 1 === e.m);
    if (k >= 0) { put(e, rest.splice(k, 1)[0]); e.done = true; placed++; }
  }
  for (const e of empty) if (!e.done && !e.back && rest.length) { put(e, rest.shift()); placed++; }
  return placed;
}

// A pasted list of dates, one per line: "28/3/1987 Anna" or "5.6 Wedding day" (day first). A year makes it a birthday with an age.
export function parseDates(s) {
  const good = [], bad = [];
  for (const line of s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
    const m = line.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?\.?[\s,;:]+(.+)$/), e = m && cleanEvent({ name: m[4], day: +m[1], month: +m[2] - 1, year: m[3] ? +m[3] : null, kind: m[3] ? "birthday" : "yearly" });
    if (e) good.push(e); else bad.push(line);
  }
  return { good, bad };
}
