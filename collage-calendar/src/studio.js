// The Collages section: collages on their own, without a calendar, exported as pictures or PDF. This file holds its
// formats, its project and its layout; frames, crops and the PDF writer are the calendar's. No DOM.
import { placePhotos, collageOf } from "./place.js?v=0.4.0";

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

export function blankStudio() {
  return { v: 1, type: "collage", format: "a4", orient: "l", own: [200, 200], gap: 3, margin: 0, bg: "#ffffff", next: 2, order: ["c1"], collages: { c1: collageOf("5m") }, title: "", subtitle: "", events: [], letters: "clean" };
}
export const studioPages = (p) => p.order.map((id, n) => ({ id, kind: "collage", photo: id, n: n + 1 }));
// Add an empty collage, or a copy of one, after `after`. Returns its place in the order.
export function addCollage(p, after, copy) { const id = "c" + p.next++, src = p.collages[p.order[after]]; p.collages[id] = copy ? JSON.parse(JSON.stringify(src)) : { ...collageOf(src.tpl), mode: src.mode, style: src.style, textAt: src.textAt, textSize: src.textSize }; p.order.splice(after + 1, 0, id); return after + 1; }
export function dropCollage(p, n) { const [id] = p.order.splice(n, 1); delete p.collages[id]; }

const num = (x, lo, hi, d) => (typeof x === "number" && isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
export function cleanStudio(r, cleanCollage) {
  const d = blankStudio(), p = { ...d, collages: {}, order: [] };
  p.format = has(SIZES, r.format) ? r.format : d.format; p.orient = r.orient === "p" ? "p" : "l"; p.letters = ["clean", "classic", "hand"].includes(r.letters) ? r.letters : "clean"; p.gap = num(r.gap, 0, 20, d.gap); p.margin = num(r.margin, 0, 40, 0);
  p.own = [0, 1].map((i) => num(Array.isArray(r.own) ? r.own[i] : 0, 30, 1000, 200)); p.bg = typeof r.bg === "string" && /^#[0-9a-f]{6}$/i.test(r.bg) ? r.bg.toLowerCase() : d.bg;
  const src = r.collages && typeof r.collages === "object" ? r.collages : {};
  for (const id of Array.isArray(r.order) ? r.order : []) if (typeof id === "string" && /^c\d{1,9}$/.test(id) && has(src, id) && !p.order.includes(id) && p.order.length < MAX) { p.order.push(id); p.collages[id] = cleanCollage(src[id], d.collages.c1); }
  if (!p.order.length) { p.order = d.order; p.collages = d.collages; }
  p.next = 1 + Math.max(...p.order.map((id) => +id.slice(1))); return p;
}
export const inkOn = (bg) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? "#1a1a1a" : "#ffffff"; };
export function layoutStudio(p, page, bleed, measure) {
  const { w, h } = studioSize(p), B = bleed, m = Math.min(p.margin, w / 5, h / 5), c = p.collages[page.photo];
  const box = m ? { x: m, y: m, w: w - 2 * m, h: h - 2 * m } : { x: -B, y: -B, w: w + 2 * B, h: h + 2 * B };
  const r = placePhotos(c, box, Math.min(p.gap, Math.min(box.w, box.h) / 12), { measure, letters: p.letters, ink: inkOn(p.bg), paper: p.bg, trim: { w, h } });
  return { ...r, w, h, bleed: B, ops: [{ t: "rect", x: -B, y: -B, w: w + 2 * B, h: h + 2 * B, fill: p.bg }, ...r.ops] };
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
export const usual = (list) => Math.max(0, list.findIndex((r) => r.mp <= 36));
