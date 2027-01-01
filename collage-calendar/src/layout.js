// Lays out one page as a list of drawing operations in millimetres from the top-left trim corner. The screen and the PDF
// draw the same list, so what is shown is what prints. `measure(text, weight, size)` gives a width in mm. No DOM.
import { THEMES, BINDING, size } from "./project.js?v=0.3.0";
import { layoutStudio } from "./studio.js?v=0.3.0";
import { template, split } from "./collage.js?v=0.3.0";
import { monthGrid, isoWeek, daysIn, weekday, key, names, eventsOn, addMonths } from "./dates.js?v=0.3.0";
import { holidayMap } from "./holidays.js?v=0.3.0";
import { printable } from "./glyphs.js?v=0.3.0";

export function fit(s, w, weight, sz, measure) {
  if (measure(s, weight, sz) <= w) return s;
  let t = s;
  while (t && measure(t.trimEnd() + "…", weight, sz) > w) t = t.slice(0, -1);
  return t ? t.trimEnd() + "…" : "";
}
export function wrap(s, w, weight, sz, measure, max) {
  const lines = []; let cur = "";
  const words = s.split(" ");
  for (let i = 0; i < words.length; i++) {
    const next = cur ? cur + " " + words[i] : words[i];
    if (!cur || measure(next, weight, sz) <= w) { cur = next; continue; }
    if (lines.length === max - 1) { cur = cur + " " + words.slice(i).join(" "); break; }
    lines.push(cur); cur = words[i];
  }
  if (cur && lines.length < max) lines.push(cur);
  return lines.map((l) => fit(l, w, weight, sz, measure)).filter(Boolean);
}

export function layoutPage(p, page, measure, bleed = 3) {
  if (p.type === "collage") return layoutStudio(p, page, bleed);
  const { w, h } = size(p), T = THEMES[p.theme], B = bleed, ops = [], out = { w, h, bleed: B, ops, frames: [], dividers: [], textSizes: [] };
  const clean = (s) => printable(p.letters, s);
  const short = Math.min(w, h), M = Math.min(20, Math.max(7, short * 0.045)), top = p.type === "wall" ? Math.max(M, BINDING + 2) : M;
  const rect = (x, y, rw, rh, fill) => ops.push({ t: "rect", x, y, w: rw, h: rh, fill });
  const line = (x1, y1, x2, y2, lw = 0.2, color = T.line) => ops.push({ t: "line", x1, y1, x2, y2, w: lw, color });
  const text = (s, x, y, sz, o = {}) => { if (s) { ops.push({ t: "text", s, x, y, size: sz, b: o.b || false, align: o.align || "left", color: o.color || T.ink }); out.textSizes.push(sz); } };
  const wd = (s, sz, b) => measure(s, b || false, sz);

  rect(-B, -B, w + 2 * B, h + 2 * B, T.bg);
  const L = names(p.lang), cache = {};
  const holidays = (y) => (cache[y] ||= holidayMap(p.country, y, p.lang, p.marks));
  const marks = (y, m, d) => { // public holidays, then the user's own dates, then the rest: if room runs out, the least important go first
    const h = (holidays(y).get(key(y, m, d)) || []).map((x) => ({ name: clean(x.name), off: x.off, hol: true }));
    return [...h.filter((x) => x.off), ...eventsOn(p.events, y, m, d).map((x) => ({ ...x, name: clean(x.name) })), ...h.filter((x) => !x.off)].filter((x) => x.name);
  };
  const red = (y, m, d) => weekday(y, m, d) === 6 || (holidays(y).get(key(y, m, d)) || []).some((x) => x.off);

  function photos(box) {
    const c = p.collages[page.photo], r = split(template(c.tpl).t, box, p.gap, c.weights);
    out.frames = r.frames; out.dividers = r.dividers; out.area = box;
    r.frames.forEach((f, i) => ops.push({ t: "photo", ...f, i, slot: c.slots[i] || null }));
  }

  // ---- month as boxes or open numbers ----
  function grid(y, m, b) {
    const weeks = monthGrid(y, m), boxes = p.grid === "boxes", wk = p.weekNos ? Math.min(9, Math.max(4.5, b.w * 0.045)) : 0;
    const cw = (b.w - wk) / 7, hs = Math.min(4.2, Math.max(2.3, Math.min(cw * 0.16, b.h * 0.05))), hh = hs * 1.9, ch = (b.h - hh) / weeks.length, x0 = b.x + wk;
    const ns = Math.min(8.5, ch * 0.36, cw * 0.34), ts = Math.min(3.4, Math.max(1.8, Math.min(ch * 0.15, cw * 0.125))), pad = Math.min(1.6, cw * 0.07);
    L.days.forEach((n, c) => {
      const full = clean(n).toUpperCase(), s = wd(full, hs, true) < cw - 1.5 ? full : clean(n).slice(0, cw > hs * 3.4 ? 3 : 1).toUpperCase();
      text(s, x0 + (c + 0.5) * cw, b.y + hs, hs, { b: true, align: "center", color: c === 6 ? T.accent : T.dim });
    });
    line(b.x, b.y + hh, b.x + b.w, b.y + hh, 0.35, T.ink);
    weeks.forEach((wkRow, r) => {
      const y0 = b.y + hh + r * ch;
      if (r) line(boxes ? b.x : x0, y0, b.x + b.w, y0, boxes ? 0.2 : 0.1);
      if (wk) text(String(wkRow.no), b.x + wk / 2, y0 + pad + ts * 1.1, ts * 1.05, { align: "center", color: T.dim });
      wkRow.days.forEach((d, c) => {
        const x = x0 + c * cw, mid = x + cw / 2;
        if (d.out) { if (boxes) text(String(d.d), x + pad, y0 + pad + ns * 0.74, ns * 0.62, { color: T.line }); return; }
        text(String(d.d), boxes ? x + pad : mid, y0 + pad + ns * 0.78, ns, { b: true, align: boxes ? "left" : "center", color: red(d.y, d.m, d.d) ? T.accent : T.ink });
        cell(marks(d.y, d.m, d.d), boxes ? x + pad : mid, y0 + pad + ns * 0.98, cw - 2 * pad, ch - pad * 1.4 - ns * 0.98, ts, boxes ? "left" : "center");
      });
    });
    if (boxes) { for (let c = 0; c <= 7; c++) line(x0 + c * cw, b.y + hh, x0 + c * cw, b.y + b.h); line(b.x, b.y + b.h, b.x + b.w, b.y + b.h); }
  }
  // names under a day number: as many lines as fit, then "+n"
  function cell(list, x, y, cw, ch, ts, align) {
    const lh = ts * 1.18, room = Math.floor(ch / lh + 0.02); let n = 0;
    for (let i = 0; i < list.length; i++) {
      const more = list.length - i - 1, left = room - n;
      if (left <= 0 || (left === 1 && more)) { if (left > 0) text("+" + (more + 1), x, y + (n + 0.82) * lh, ts, { align, color: T.accent, b: true }); else if (!n) out.hidden = true; if (left <= 0) out.hidden = true; out.squeezed = true; return; }
      const e = list[i], b = !e.hol;
      for (const l of wrap(e.name, cw, b, ts, measure, Math.max(1, Math.min(3, left - more)))) {
        text(l, x, y + (n + 0.82) * lh, ts, { align, b, color: e.hol ? (e.off ? T.accent : T.dim) : e.kind === "birthday" ? T.accent : T.ink });
        if (l.endsWith("…")) out.squeezed = true;
        n++;
      }
    }
  }
  // ---- one line per day ----
  function list(y, m, b, compact) {
    const n = daysIn(y, m), cols = !compact && b.h / 31 < 4.4 && b.w > 90 ? 2 : 1, per = cols === 2 ? 16 : 31, gap = 5;
    const cw = (b.w - gap * (cols - 1)) / cols, rh = Math.min(b.h / per, 12), ts = Math.min(rh * 0.62, compact ? cw * 0.13 : 5), es = Math.max(1.7, Math.min(ts * 0.85, 3.8));
    for (let d = 1; d <= n; d++) {
      const c = Math.floor((d - 1) / per), x = b.x + c * (cw + gap), y0 = b.y + ((d - 1) % per) * rh, base = y0 + rh * 0.5 + ts * 0.35, k = weekday(y, m, d), col = red(y, m, d) ? T.accent : T.ink;
      if (compact && k >= 5) rect(x, y0, cw, rh, mix(T.bg, T.line, 0.28));
      line(x, y0 + rh, x + cw, y0 + rh, 0.12);
      text(String(d), x + ts * 1.15, base, ts, { b: true, align: "right", color: col });
      text(clean(L.days[k]).slice(0, compact ? 1 : 2), x + ts * 1.5, base, ts * 0.72, { color: k === 6 ? T.accent : T.dim });
      const left = x + ts * (compact ? 2.3 : 2.9); let right = x + cw - 0.6;
      if (p.weekNos && k === 0) { const s = String(isoWeek(y, m, d)); text(s, right, base, ts * 0.62, { align: "right", color: T.dim }); right -= wd(s, ts * 0.62) + 0.8; }
      const list = marks(y, m, d);
      if (list.length) {
        const s = list.map((e) => e.name).join(" · "), f = fit(s, right - left, !list[0].hol, es, measure), e = list[0];
        if (f !== s) out.squeezed = true;
        text(f, left, base, es, { b: !e.hol, color: e.hol && !e.off ? T.dim : e.hol || e.kind === "birthday" ? T.accent : T.ink });
      }
    }
  }
  // ---- small months, for the year page and the poster ----
  function mini(y, m, b) {
    const cw = b.w / 7, rh = b.h / 8.3, hs = Math.min(rh * 0.95, cw * 0.95), ns = Math.min(rh * 0.68, cw * 0.56);
    text(clean(L.months[m]), b.x + cw * 0.15, b.y + hs * 0.8, hs, { b: true });
    L.days.forEach((n, c) => text(clean(n).slice(0, 1).toUpperCase(), b.x + (c + 0.5) * cw, b.y + rh * 1.95, ns * 0.8, { align: "center", color: c === 6 ? T.accent : T.dim }));
    line(b.x, b.y + rh * 2.2, b.x + b.w, b.y + rh * 2.2, 0.15);
    monthGrid(y, m).forEach((wkRow, r) => wkRow.days.forEach((d, c) => {
      if (d.out) return;
      const x = b.x + (c + 0.5) * cw, base = b.y + rh * (3.05 + r), own = eventsOn(p.events, d.y, d.m, d.d).length > 0;
      if (own) line(x - ns * 0.45, base + ns * 0.22, x + ns * 0.45, base + ns * 0.22, ns * 0.11, T.accent);
      text(String(d.d), x, base, ns, { b: own, align: "center", color: red(d.y, d.m, d.d) ? T.accent : T.ink });
    }));
  }
  function year(b) {
    let best = null;
    for (const cols of [1, 2, 3, 4, 6, 12]) { const rows = 12 / cols, g = Math.min(b.w, b.h) * 0.035, cw = (b.w - g * (cols - 1)) / cols, ch = (b.h - g * (rows - 1)) / rows, s = Math.min(cw / 7, ch / 8.3); if (!best || s > best.s) best = { cols, g, cw, ch, s }; }
    for (let i = 0; i < 12; i++) { const t = addMonths(p.startY, p.startM, i); mini(t.y, t.m, { x: b.x + (i % best.cols) * (best.cw + best.g), y: b.y + Math.floor(i / best.cols) * (best.ch + best.g), w: best.cw, h: best.ch }); }
  }
  function planner(b) {
    const g = Math.min(3, b.w * 0.006), cw = (b.w - g * 11) / 12, hs = Math.min(cw * 0.17, b.h * 0.045);
    for (let i = 0; i < 12; i++) {
      const t = addMonths(p.startY, p.startM, i), x = b.x + i * (cw + g);
      text(fit(clean(L.months[t.m]), cw, true, hs, measure), x, b.y + hs * 0.8, hs, { b: true, color: T.ink });
      line(x, b.y + hs * 1.25, x + cw, b.y + hs * 1.25, 0.35, T.ink);
      list(t.y, t.m, { x, y: b.y + hs * 1.25, w: cw, h: b.h - hs * 1.25 }, true);
    }
  }
  // a month's title, caption and days inside a box
  function month(b) {
    const big = Math.min(short * 0.062, b.h * 0.13, b.w * 0.12), name = clean(L.months[page.m]), yr = String(page.y);
    text(name, b.x, b.y + big * 0.76, big, { b: true });
    const nx = b.x + wd(name, big, true) + big * 0.28; text(yr, nx, b.y + big * 0.76, big, { color: T.dim });
    const cs = Math.max(2.4, Math.min(4.2, big * 0.34)), from = nx + wd(yr, big) + 4, cap = page.photo || p.arrange !== "split" ? "" : p.collages["m" + page.i].caption;
    const capt = clean(page.photo ? p.collages[page.photo].caption : cap);
    if (capt && b.x + b.w - from > 15) { const s = fit(capt, b.x + b.w - from, false, cs, measure); if (s !== capt) out.squeezed = true; text(s, b.x + b.w, b.y + big * 0.76, cs, { align: "right", color: T.dim }); }
    const g = { x: b.x, y: b.y + big * 1.12, w: b.w, h: b.h - big * 1.12 };
    if (p.grid === "list") list(page.y, page.m, g); else grid(page.y, page.m, g);
  }
  const yearsText = () => { const e = addMonths(p.startY, p.startM, 11); return e.y === p.startY ? String(p.startY) : `${p.startY}–${String(e.y).slice(2)}`; };
  function titles(b, align) {
    const title = clean(p.title) || yearsText(), sub = clean(p.subtitle); let sz = sub ? b.h * 0.5 : b.h * 0.62;
    sz = Math.min(sz, short * 0.16, (sz * b.w) / Math.max(1, wd(title, sz, true)));
    const ss = Math.min(sz * 0.4, short * 0.035), all = sz * 0.72 + (sub ? ss * 1.7 : 0), y0 = b.y + (b.h - all) / 2, x = align === "center" ? b.x + b.w / 2 : b.x;
    text(title, x, y0 + sz * 0.72, sz, { b: true, align });
    if (sub) text(fit(sub, b.w, false, ss, measure), x, y0 + sz * 0.72 + ss * 1.5, ss, { align, color: T.dim });
  }

  const E = p.edge, k = page.kind;
  if (k === "month") {
    if (p.arrange === "side") {
      const x = w * p.share;
      photos(E ? { x: -B, y: -B, w: x + B, h: h + 2 * B } : { x: M, y: top, w: x - M, h: h - top - M });
      month({ x: x + M * 0.8, y: top, w: w - x - M * 1.8, h: h - top - M });
    } else {
      const y = h * p.share;
      photos(E ? { x: -B, y: -B, w: w + 2 * B, h: y + B } : { x: M, y: top, w: w - 2 * M, h: y - top });
      month({ x: M, y: y + M * 0.75, w: w - 2 * M, h: h - y - M * 1.75 });
    }
  } else if (k === "photo" || k === "back") photos(E ? { x: -B, y: -B, w: w + 2 * B, h: h + 2 * B } : { x: M, y: top, w: w - 2 * M, h: h - top - M });
  else if (k === "grid") month({ x: M, y: top, w: w - 2 * M, h: h - top - M });
  else if (k === "cover") {
    const band = Math.max(short * 0.16, h * 0.17), y = h - band;
    photos(E ? { x: -B, y: -B, w: w + 2 * B, h: y + B } : { x: M, y: top, w: w - 2 * M, h: y - top });
    titles({ x: M, y, w: w - 2 * M, h: band - M * 0.4 }, "center");
  } else if (k === "overview") {
    const hh = short * 0.13; titles({ x: M, y: top, w: w - 2 * M, h: hh }, "left");
    year({ x: M, y: top + hh + M * 0.4, w: w - 2 * M, h: h - top - hh - M * 1.4 });
  } else if (k === "poster") {
    const y = h * p.share, band = short * 0.1;
    photos(E ? { x: -B, y: -B, w: w + 2 * B, h: y + B } : { x: M, y: M, w: w - 2 * M, h: y - M });
    titles({ x: M, y: y + M * 0.2, w: w - 2 * M, h: band }, "left");
    const b = { x: M, y: y + band + M * 0.4, w: w - 2 * M, h: h - y - band - M * 1.4 };
    if (p.poster === "mini") year(b); else planner(b);
  }
  return out;
}

export function mix(a, b, t) { const q = (s, i) => parseInt(s.slice(i, i + 2), 16); return "#" + [1, 3, 5].map((i) => Math.round(q(a, i) * (1 - t) + q(b, i) * t).toString(16).padStart(2, "0")).join(""); }
