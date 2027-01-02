// The Collages section: collages on their own, without a calendar, exported as pictures or PDF. This file holds its
// formats, its project and its layout; frames, crops and the PDF writer are the calendar's. No DOM.
import { placePhotos, collageOf, inkOn } from "./place.js?v=0.5.0";

// Upright sizes in mm. Screen formats have `px`, the picture's exact size; they are laid out at 10 pixels to the mm.
const print = (w, h) => ({ name: "{0}", cm: `${w / 10} × ${h / 10} cm`, w, h, group: "Prints and frames" }), paper = (name, w, h) => ({ name, w, h, group: "Paper" }), screen = (name, w, h) => ({ name, cm: `${w} × ${h} px`, w: w / 10, h: h / 10, px: [w, h], group: "Screens" });
export const SIZES = {
  p10: print(100, 150), p13: print(130, 180), p20: print(200, 200), p21: print(210, 300), p30: print(300, 400), p40: print(400, 500), p50: print(500, 700), p70: print(700, 1000),
  a5: paper("A5", 148, 210), a4: paper("A4", 210, 297), a3: paper("A3", 297, 420), a2: paper("A2", 420, 594),
  s11: screen("Square post, {0}", 1080, 1080), s45: screen("Portrait post, {0}", 1080, 1350), s916: screen("Full screen, {0}", 1080, 1920),
  own: { name: "Own size", group: "Own size" },
};
const has = (o, k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);
export function studioSize(p) { const f = p.format === "own" ? { w: p.own[0], h: p.own[1] } : SIZES[p.format]; return p.orient === "l" && p.format !== "own" ? { w: f.h, h: f.w } : { w: f.w, h: f.h }; }
export const MAX = 30;

// Each collage has its own size and look. `focus` gives the project as seen by one of them.
export const blankLook = () => ({ format: "a4", orient: "l", own: [200, 200], gap: 3, margin: 0, bg: "#ffffff", letters: "clean" });
export const focus = (p, id) => ({ ...p, ...p.collages[id].look });
const fresh = (tpl, look, more = {}) => ({ ...collageOf(tpl), ...more, name: "", look });
export const blankStudio = () => ({ v: 2, type: "collage", next: 2, order: ["c1"], collages: { c1: fresh("5m", blankLook()) }, title: "", subtitle: "", events: [] });
// `n` is the number in the name of a collage that has none; it stays the same when others are deleted.
export const studioPages = (p) => p.order.map((id) => ({ id, kind: "collage", photo: id, n: +id.slice(1) }));
const copyOf = (x) => JSON.parse(JSON.stringify(x));
// A new collage at the end, in the size and look of the one at `from`; or a copy of that one, right after it. Returns its place.
export function addCollage(p, from, copy) {
  const id = "c" + p.next++, src = p.collages[p.order[from]], at = copy ? from + 1 : p.order.length;
  p.collages[id] = copy ? copyOf(src) : fresh(src.tpl, copyOf(src.look), { mode: src.mode, style: src.style, textAt: src.textAt, textSize: src.textSize, textBox: src.textBox });
  if (copy && src.name) { const taken = new Set(Object.values(p.collages).map((c) => c.name)), stem = src.name.replace(/ \(\d+\)$/, ""); let k = 2; while (taken.has(`${stem} (${k})`)) k++; p.collages[id].name = `${stem} (${k})`.slice(0, 60); }
  p.order.splice(at, 0, id); return at;
}
export function dropCollage(p, n) { const [id] = p.order.splice(n, 1); delete p.collages[id]; }
export const untouched = (p) => p.order.length === 1 && !p.collages[p.order[0]].slots.some(Boolean) && !p.collages[p.order[0]].name;
// Put the collages of q after those of p; a project that is still empty is replaced. `ids` maps photo ids. Returns the place of the first and how many.
export function addAll(p, q, ids = new Map()) {
  const empty = untouched(p); if (empty) { p.order = []; p.collages = {}; }
  const at = p.order.length; let n = 0;
  for (const old of q.order) { if (p.order.length >= MAX) break; const id = empty ? old : "c" + p.next++, c = copyOf(q.collages[old]); for (const s of c.slots) if (s && ids.has(s.photo)) s.photo = ids.get(s.photo); p.order.push(id); p.collages[id] = c; n++; }
  if (empty) p.next = q.next; return { at, n };
}
export const pickOne = (p, id) => ({ ...p, order: [id], collages: { [id]: p.collages[id] } });

const num = (x, lo, hi, d) => (typeof x === "number" && isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
function cleanLook(raw) {
  const r = raw && typeof raw === "object" ? raw : {}, d = blankLook();
  return { format: has(SIZES, r.format) ? r.format : d.format, orient: r.orient === "p" ? "p" : "l", own: [0, 1].map((i) => num(Array.isArray(r.own) ? r.own[i] : 0, 30, 1000, 200)), gap: num(r.gap, 0, 20, d.gap), margin: num(r.margin, 0, 40, 0), bg: typeof r.bg === "string" && /^#[0-9a-f]{6}$/i.test(r.bg) ? r.bg.toLowerCase() : d.bg, letters: ["clean", "classic", "hand"].includes(r.letters) ? r.letters : d.letters };
}
export function cleanStudio(r, cleanCollage) {
  const d = blankStudio(), p = { ...d, collages: {}, order: [] }, src = r.collages && typeof r.collages === "object" ? r.collages : {};
  for (const id of Array.isArray(r.order) ? r.order : []) if (typeof id === "string" && /^c\d{1,9}$/.test(id) && has(src, id) && !p.order.includes(id) && p.order.length < MAX) {
    const c = src[id] && typeof src[id] === "object" ? src[id] : {}; p.order.push(id);
    p.collages[id] = { ...cleanCollage(src[id], d.collages.c1), name: typeof c.name === "string" ? c.name.slice(0, 60) : "", look: cleanLook(c.look || r) }; // before 0.5.0 all collages shared one look, kept beside them
  }
  if (!p.order.length) { p.order = d.order; p.collages = d.collages; p.collages.c1.look = cleanLook(r); }
  p.next = 1 + Math.max(...p.order.map((id) => +id.slice(1))); return p;
}
export function layoutStudio(all, page, bleed, measure) {
  const p = focus(all, page.photo), { w, h } = studioSize(p), B = bleed, m = Math.min(p.margin, w / 5, h / 5), c = p.collages[page.photo];
  const box = m ? { x: m, y: m, w: w - 2 * m, h: h - 2 * m } : { x: -B, y: -B, w: w + 2 * B, h: h + 2 * B };
  const r = placePhotos(c, box, Math.min(p.gap, Math.min(box.w, box.h) / 12), { measure, letters: p.letters, ink: inkOn(p.bg), paper: p.bg, trim: { w, h } });
  return { ...r, w, h, bleed: B, bg: p.bg, letters: p.letters, ops: [{ t: "rect", x: -B, y: -B, w: w + 2 * B, h: h + 2 * B, fill: p.bg }, ...r.ops] };
}

// ---- export ----
export const OUTPUTS = {
  jpg: { name: "JPEG picture", note: "For sending, sharing and photo labs. The smallest file." },
  png: { name: "PNG picture", note: "Nothing is lost in compression. A much larger file." },
  pdf: { name: "PDF, exact size", note: "For your own printer. Print at 100%.", bleed: 0 },
  bleed: { name: "PDF with 3 mm bleed", note: "For a print shop that trims the edges.", bleed: 3 },
};
// The choices of picture size, each with its pixels; a megapixel limit keeps the first choice within what browsers manage.
export function resolutions(p) {
  const s = studioSize(p), f = SIZES[p.format];
  const list = f.px ? [1, 2].map((k) => ({ k, scale: 10 * k, dpi: 72 })) : [300, 200, 150, 96].map((dpi) => ({ dpi, scale: dpi / 25.4 }));
  for (const r of list) { r.w = Math.round(s.w * r.scale); r.h = Math.round(s.h * r.scale); r.mp = (r.w * r.h) / 1e6; }
  return list;
}
// For several collages at once: the same quality for each. Prints follow the dots per inch; screen pictures are single or double.
export function resolutionLike(p, q) { const l = resolutions(p); return l.find((r) => (r.k ? r.k === (q.k || 1) : r.dpi === (q.k ? 300 : q.dpi))) || l[0]; }
export const usual = (list) => Math.max(0, list.findIndex((r) => r.mp <= 36));
