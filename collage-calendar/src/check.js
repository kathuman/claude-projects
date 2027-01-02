// What to look at before printing. No DOM.
import { pages, size } from "./project.js?v=0.5.0";
import { crop } from "./collage.js?v=0.5.0";
import { layoutPage } from "./layout.js?v=0.5.0";
import { live, isFree } from "./place.js?v=0.5.0";
import { SIZES, focus } from "./studio.js?v=0.5.0";
import { t, tn } from "./i18n.js?v=0.5.0";
import { dropped } from "./glyphs.js?v=0.5.0";

export const PROFILES = {
  danish: { name: "Print shop, 3 mm bleed", bleed: 3, note: "The size Danish print shops ask for: the page plus 3 mm on every side, one page per side of paper, no crop marks." },
  exact: { name: "Exact size, no bleed", bleed: 0, note: "For a home or office printer, or a service that adds its own bleed. Print at 100%, not “fit to page”." },
  prodigi: { name: "Prodigi undated calendar", bleed: 0, turnLast: true, note: "26 pages at exact size with the back cover turned upside down, following Prodigi's published guide. Not yet tried in an order." },
};
// Below this many dots per inch a photo looks soft. Posters are seen from further away.
// On screens it is the picture's own 254 pixels to the inch of layout: below that, a photo is enlarged.
export const onScreen = (p) => p.type === "collage" && !!SIZES[p.format].px;
export const minDpi = (p) => (onScreen(p) ? 250 : p.type === "poster" || (p.type === "collage" && Math.max(size(p).w, size(p).h) > 420) ? 100 : 150);

// Each finding: { level: "stop" | "warn" | "ok", text, page } — page is the id of the first page concerned.
// `only` limits it to one page; `bleed` stands in for an output profile.
export function preflight(p, photos, profile, measure, { only, bleed, by } = {}) {
  const view = (pg) => (p.type === "collage" ? focus(p, pg.photo) : p), bleedOf = (v) => (onScreen(v) ? 0 : P.bleed);
  const list = pages(p).filter((x) => !only || x.id === only), out = [], P = PROFILES[profile] || { bleed }, empty = [], soft = [], cut = [], hidden = [], none = [], short = [], off = [], under = [], faint = [];
  let frames = 0, lowest = Infinity, small = null;
  for (const pg of list) {
    const v = view(pg), L = layoutPage(p, pg, by ? by(v.letters) : measure, bleedOf(v));
    const pt = onScreen(v) ? Infinity : Math.min(...L.textSizes) * (72 / 25.4); if (!small || pt < small.pt) small = { pt, pg };
    if (L.hidden) hidden.push(pg); else if (L.squeezed) cut.push(pg);
    if (!pg.photo) continue;
    for (let i = 0; i < L.shortText; i++) short.push(pg); for (let i = 0; i < L.offText; i++) off.push(pg); for (let i = 0; i < L.coverText; i++) under.push(pg); for (let i = 0; i < L.faintText; i++) faint.push(pg);
    if (isFree(p.collages[pg.photo]) && !L.frames.length && pg.kind !== "back") none.push(pg);
    L.frames.forEach((f, i) => {
      frames++;
      const s = p.collages[pg.photo].slots[i], ph = s && photos.get(s.photo);
      if (!ph) { if (pg.kind !== "back") empty.push(pg); return; }
      const d = crop(ph, s, f.w, f.h).dpi; lowest = Math.min(lowest, d); if (d < minDpi(v)) soft.push({ pg, d, v });
    });
  }
  const s = size(view(list[0]));
  if (profile === "prodigi" && !(p.type === "wall" && p.arrange === "split" && ["a4", "a5"].includes(p.format) && p.orient === "l"))
    out.push({ level: "stop", text: t("Prodigi's calendar is A4 or A5, landscape, with photos and months on separate pages. Change those three under Calendar.") });
  if (empty.length) out.push({ level: "warn", id: "empty", text: tn(empty.length, "{0} frame has no photo and will print as plain background.", "{0} frames have no photo and will print as plain background."), page: empty[0].id });
  if (none.length) out.push({ level: "warn", id: "none", text: tn(none.length, "{0} collage has no photos.", "{0} collages have no photos."), page: none[0].id });
  if (under.length) out.push({ level: "warn", id: "under", text: tn(under.length, "The text of {0} photo is partly under another photo.", "The texts of {0} photos are partly under other photos."), page: under[0].id });
  if (faint.length) out.push({ level: "warn", id: "faint", text: tn(faint.length, "The colour of {0} text is hard to see on its background.", "The colours of {0} texts are hard to see on their background."), page: faint[0].id });
  if (off.length) out.push({ level: "warn", id: "off", text: tn(off.length, "The text of {0} photo reaches the edge and may be cut off. Move it inwards.", "The texts of {0} photos reach the edge and may be cut off. Move them inwards."), page: off[0].id });
  if (short.length) out.push({ level: "warn", id: "short", text: tn(short.length, "{0} photo text is too long and is shortened. Use fewer words, smaller text or a larger photo.", "{0} photo texts are too long and are shortened. Use fewer words, smaller text or larger photos."), page: short[0].id });
  if (soft.length) out.push({ level: "warn", id: "soft", text: onScreen(soft[0].v) ? tn(soft.length, "{0} photo is enlarged and will look soft. Use a smaller frame, zoom out or pick a larger photo.", "{0} photos are enlarged and will look soft. Use a smaller frame, zoom out or pick a larger photo.") : tn(soft.length, "{0} photo will look soft: it has {1} dots per inch, and {2} is the least to aim for. Use a smaller frame, zoom out or pick a larger photo.", "{0} photos will look soft: the lowest has {1} dots per inch, and {2} is the least to aim for. Use a smaller frame, zoom out or pick a larger photo.", Math.round(Math.min(...soft.map((x) => x.d))), minDpi(soft[0].v)), page: soft[0].pg.id });
  const odd = new Set(), look = (letters, texts) => { for (const s of texts) for (const c of dropped(letters, s)) odd.add(c); };
  if (p.type !== "collage") look(p.letters, [p.title, p.subtitle, ...p.events.map((e) => e.name)]);
  for (const x of list) if (x.photo) look(view(x).letters, [p.collages[x.photo].caption, ...live(p.collages[x.photo]).map((s) => (s && s.text) || "")]);
  if (odd.size) out.push({ level: "warn", id: "odd", text: t("These characters are not in the lettering and will be left out: {0}", [...odd].slice(0, 12).join(" ")) });
  if (hidden.length) out.push({ level: "warn", id: "hidden", text: tn(hidden.length, "Some dates do not fit on {0} page and will not print. Give the month more room, or use the list of days.", "Some dates do not fit on {0} pages and will not print. Give the month more room, or use the list of days."), page: hidden[0].id });
  if (small && small.pt < 5) out.push({ level: "warn", id: "small", text: t("The smallest text is {0} points, hard to read on paper. Give the photos less room or pick a larger format.", small.pt.toFixed(1)), page: small.pg.id });
  if (cut.length) out.push({ level: "warn", id: "cut", text: tn(cut.length, "Some names are shortened or counted as “+2” on {0} page.", "Some names are shortened or counted as “+2” on {0} pages."), page: cut[0].id });
  if (!out.some((x) => x.level !== "ok")) out.push({ level: "ok", text: t("Nothing to fix: every frame has a photo, and every photo is sharp enough.") });
  return { findings: out, pages: list.length, frames, lowest, size: `${s.w} × ${s.h} mm`, sheet: `${s.w + 2 * bleedOf(view(list[0]))} × ${s.h + 2 * bleedOf(view(list[0]))} mm` };
}
