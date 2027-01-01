// What to look at before printing. No DOM.
import { pages, size, FORMATS } from "./project.js?v=0.2.0";
import { template, crop } from "./collage.js?v=0.2.0";
import { layoutPage } from "./layout.js?v=0.2.0";
import { t, tn } from "./i18n.js?v=0.2.0";
import { dropped } from "./glyphs.js?v=0.2.0";

export const PROFILES = {
  danish: { name: "Print shop, 3 mm bleed", bleed: 3, note: "The size Danish print shops ask for: the page plus 3 mm on every side, one page per side of paper, no crop marks." },
  exact: { name: "Exact size, no bleed", bleed: 0, note: "For a home or office printer, or a service that adds its own bleed. Print at 100%, not “fit to page”." },
  prodigi: { name: "Prodigi undated calendar", bleed: 0, turnLast: true, note: "26 pages at exact size with the back cover turned upside down, following Prodigi's published guide. Not yet tried in an order." },
};
// Below this many dots per inch a photo looks soft. Posters are seen from further away.
export const minDpi = (p) => (p.type === "poster" ? 100 : 150);

// Each finding: { level: "stop" | "warn" | "ok", text, page } — page is the id of the first page concerned.
export function preflight(p, photos, profile, measure) {
  const list = pages(p), out = [], P = PROFILES[profile], empty = [], soft = [], cut = [], hidden = [];
  let frames = 0, lowest = Infinity, small = null;
  for (const pg of list) {
    const L = layoutPage(p, pg, measure, P.bleed);
    const pt = Math.min(...L.textSizes) * (72 / 25.4); if (!small || pt < small.pt) small = { pt, pg };
    if (L.hidden) hidden.push(pg); else if (L.squeezed) cut.push(pg);
    if (!pg.photo) continue;
    L.frames.forEach((f, i) => {
      frames++;
      const s = p.collages[pg.photo].slots[i], ph = s && photos.get(s.photo);
      if (!ph) { if (pg.kind !== "back") empty.push(pg); return; }
      const d = crop(ph, s, f.w, f.h).dpi; lowest = Math.min(lowest, d); if (d < minDpi(p)) soft.push({ pg, d });
    });
  }
  const s = size(p);
  if (profile === "prodigi" && !(p.type === "wall" && p.arrange === "split" && ["a4", "a5"].includes(p.format) && p.orient === "l"))
    out.push({ level: "stop", text: t("Prodigi's calendar is A4 or A5, landscape, with photos and months on separate pages. Change those three under Calendar.") });
  if (empty.length) out.push({ level: "warn", id: "empty", text: tn(empty.length, "{0} frame has no photo and will print as plain background.", "{0} frames have no photo and will print as plain background."), page: empty[0].id });
  if (soft.length) out.push({ level: "warn", id: "soft", text: tn(soft.length, "{0} photo will look soft: it has {1} dots per inch, and {2} is the least to aim for. Use a smaller frame, zoom out or pick a larger photo.", "{0} photos will look soft: the lowest has {1} dots per inch, and {2} is the least to aim for. Use a smaller frame, zoom out or pick a larger photo.", Math.round(Math.min(...soft.map((x) => x.d))), minDpi(p)), page: soft[0].pg.id });
  const odd = new Set(); for (const s of [p.title, p.subtitle, ...p.events.map((e) => e.name), ...list.filter((x) => x.photo).map((x) => p.collages[x.photo].caption)]) for (const c of dropped(p.letters, s)) odd.add(c);
  if (odd.size) out.push({ level: "warn", id: "odd", text: t("These characters are not in the lettering and will be left out: {0}", [...odd].slice(0, 12).join(" ")) });
  if (hidden.length) out.push({ level: "warn", id: "hidden", text: tn(hidden.length, "Some dates do not fit on {0} page and will not print. Give the month more room, or use the list of days.", "Some dates do not fit on {0} pages and will not print. Give the month more room, or use the list of days."), page: hidden[0].id });
  if (small && small.pt < 5) out.push({ level: "warn", id: "small", text: t("The smallest text is {0} points, hard to read on paper. Give the photos less room or pick a larger format.", small.pt.toFixed(1)), page: small.pg.id });
  if (cut.length) out.push({ level: "warn", id: "cut", text: tn(cut.length, "Some names are shortened or counted as “+2” on {0} page.", "Some names are shortened or counted as “+2” on {0} pages."), page: cut[0].id });
  if (!out.some((x) => x.level !== "ok")) out.push({ level: "ok", text: t("Nothing to fix: every frame has a photo, and every photo is sharp enough.") });
  return { findings: out, pages: list.length, frames, lowest, size: `${s.w} × ${s.h} mm`, sheet: `${s.w + 2 * P.bleed} × ${s.h + 2 * P.bleed} mm`, format: FORMATS[p.format].name };
}
