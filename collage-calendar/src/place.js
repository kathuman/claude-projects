// Puts a collage's photos and their texts inside a box, as drawing operations: in the frames of a template, or freely, each
// photo with its own place, size and angle, later ones on top. Used by the calendar and by Collages. No DOM.
import { template, split } from "./collage.js?v=0.5.0";
import { printable } from "./glyphs.js?v=0.5.0";

export const MAXFREE = 40, STYLES = ["none", "white", "polaroid"];
export const isFree = (c) => c.mode === "free";
// The photos a collage shows: a template may hold fewer than are kept.
export const live = (c) => (isFree(c) ? c.slots : c.slots.slice(0, template(c.tpl).n));
export const collageOf = (tpl) => ({ tpl, slots: [], weights: {}, caption: "", mode: "grid", style: "white", textAt: "below", textSize: 1, textBox: true });
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x)), rad = (a) => (a * Math.PI) / 180;
export const angle = (a) => { const x = (((a + 180) % 360) + 360) % 360 - 180; return x === -180 ? 180 : x; };
// A point turned by `a` degrees (clockwise on the page) around a centre.
export function turn(x, y, cx, cy, a) { const c = Math.cos(rad(a)), s = Math.sin(rad(a)), dx = x - cx, dy = y - cy; return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c }; }

const light = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const inkOn = (bg) => (contrast(bg, "#1a1a1a") > contrast(bg, "#ffffff") ? "#1a1a1a" : "#ffffff");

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

// env: measure, letters, ink and paper colours, trim { w, h }, clip (true keeps free photos inside the box)
export function placePhotos(c, box, gap, env) {
  // free photos are placed by the trimmed page, so that they sit the same with and without bleed
  const rx = Math.max(box.x, 0), ry = Math.max(box.y, 0), room = { x: rx, y: ry, w: Math.min(box.x + box.w, env.trim.w) - rx, h: Math.min(box.y + box.h, env.trim.h) - ry };
  const ops = [], out = { ops, frames: [], dividers: [], area: box, room, textSizes: [], shortText: 0, offText: 0, coverText: 0, faintText: 0 }, SAFE = 4;
  const safe = { x0: Math.max(box.x, SAFE), y0: Math.max(box.y, SAFE), x1: Math.min(box.x + box.w, env.trim.w - SAFE), y1: Math.min(box.y + box.h, env.trim.h - SAFE) };
  const want = Math.max(1.9, Math.min(room.w, room.h) * 0.034 * (c.textSize || 1));
  const lay = (slot, w, cap) => { const s = slot && slot.text ? printable(env.letters, slot.text) : ""; if (!s || w < 4) return null; const size = Math.min(want, cap), lines = wrap(s, w, false, size, env.measure, 3); if (!lines.length) return null; if (lines.some((l) => l.endsWith("…")) && !s.endsWith("…")) out.shortText++; out.textSizes.push(size); return { size, lines, h: lines.length * size * 1.2, w: Math.max(...lines.map((l) => env.measure(l, false, size))) }; };
  const write = (t, x, y, align, color) => t.lines.forEach((s, i) => ops.push({ t: "text", s, x, y: y + (i + 0.82) * t.size * 1.2 - t.size * 0.1, size: t.size, b: false, align, color }));
  const boxed = c.textBox !== false, colour = (slot, back) => slot.tc || (back === env.paper ? env.ink : inkOn(back)), behind = (ink) => (contrast(ink, env.paper) >= 2.5 ? env.paper : inkOn(ink));
  const faint = (slot, back) => !!slot.tc && contrast(slot.tc, back) < 2;
  const label = (t, slot, x, y, w) => { const p = t.size * 0.4, ink = colour(slot, env.paper), q = { w: Math.min(t.w + 2 * p, w), h: t.h + 1.3 * p }; if (boxed) ops.push({ t: "rect", x, y: y - q.h, ...q, fill: behind(ink) }); write(t, x + p, y - t.h - 0.5 * p, "left", ink); return { cx: x + q.w / 2, cy: y - q.h / 2, ...q }; };
  // Texts the user has moved: placed from the middle of their photo, in parts of its size, turning with it, above all photos.
  const moved = [], isMoved = (slot) => !!slot && typeof slot.tx === "number";
  const place = (slot, t, base, f) => {
    const p = turn(base.cx + slot.tx * base.w, base.cy + slot.ty * base.h, base.cx, base.cy, base.a), cx = clamp(p.x, room.x, room.x + room.w), cy = clamp(p.y, room.y, room.y + room.h), a = angle(base.a + (slot.ta || 0)), pad = t.size * 0.4, w = t.w + 2 * pad, h = t.h + 1.3 * pad, ink = colour(slot, env.paper);
    moved.push(() => { ops.push({ t: "push", x: cx, y: cy, a }); if (boxed) ops.push({ t: "rect", x: cx - w / 2, y: cy - h / 2, w, h, fill: behind(ink) }); write(t, cx, cy - t.h / 2, "center", ink); ops.push({ t: "pop" }); });
    f.text = { cx, cy, w, h, a, moved: true };
  };
  const finish = () => { moved.forEach((go) => go()); for (const f of out.frames) if (f.text) { const k = f.text; f.off = [[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([u, v]) => { const q = turn(k.cx + (u * k.w) / 2, k.cy + (v * k.h) / 2, k.cx, k.cy, k.a); return q.x < safe.x0 - 2 || q.x > safe.x1 + 2 || q.y < safe.y0 - 2 || q.y > safe.y1 + 2; }); if (f.off) out.offText++; if (f.faint) out.faintText++; } };

  if (env.clip) ops.push({ t: "clip", ...box });
  if (!isFree(c)) {
    // Divided by the trimmed page, so that the screen, a picture and a PDF with bleed agree; only the outer frames then reach into the bleed.
    const r = split(template(c.tpl).t, room, gap, c.weights), e = 1e-6; out.dividers = r.dividers;
    r.frames.forEach((b, i) => {
      const fx = b.x - room.x < e ? box.x : b.x, fy = b.y - room.y < e ? box.y : b.y, f = { x: fx, y: fy, w: (room.x + room.w - b.x - b.w < e ? box.x + box.w : b.x + b.w) - fx, h: (room.y + room.h - b.y - b.h < e ? box.y + box.h : b.y + b.h) - fy };
      const slot = c.slots[i] || null, x0 = Math.max(f.x, safe.x0), x1 = Math.min(f.x + f.w, safe.x1), y1 = Math.min(f.y + f.h, safe.y1), pad = want * 0.5, tall = y1 - Math.max(f.y, 0), t = lay(slot, x1 - x0 - 2 * pad, tall * 0.13), q = { ...f }, away = isMoved(slot), under = t && !away && c.textAt === "below";
      if (under) q.h = y1 - t.h - t.size * 0.5 - f.y;
      ops.push({ t: "photo", ...q, i, slot }); const g = { ...q, hit: f, base: { cx: b.x + b.w / 2, cy: b.y + b.h / 2, w: b.w, h: b.h, a: 0 } }; out.frames.push(g);
      if (t && away) place(slot, t, g.base, g);
      else if (under) { const y = q.y + q.h + t.size * 0.25; write(t, (x0 + x1) / 2, y, "center", colour(slot, env.paper)); g.faint = faint(slot, env.paper); g.text = { cx: (x0 + x1) / 2, cy: y + t.h / 2, w: t.w, h: t.h, a: 0 }; }
      else if (t) g.text = { ...label(t, slot, x0 + pad * 0.6, y1 - pad * 0.6, x1 - x0), a: 0 };
    });
    finish(); if (env.clip) ops.push({ t: "pop" });
    return out;
  }
  c.slots.forEach((slot, i) => {
    const S = Math.sqrt(room.w * room.h) * slot.s, w = S * Math.sqrt(slot.r), h = S / Math.sqrt(slot.r), cx = room.x + slot.x * room.w, cy = room.y + slot.y * room.h, x = cx - w / 2, y = cy - h / 2;
    const b = c.style === "white" ? S * 0.028 : c.style === "polaroid" ? S * 0.045 : 0, away = isMoved(slot), below = c.textAt === "below" && !away, t = lay(slot, below || away ? w : w - want, h * 0.16), under = t && below, foot = Math.max(c.style === "polaroid" ? S * 0.17 : b, under ? t.h + t.size * 0.7 : 0);
    ops.push({ t: "push", x: cx, y: cy, a: slot.a });
    const o = { x: x - b, y: y - b, w: w + 2 * b, h: h + b + foot }, back = b ? "#ffffff" : env.paper, ink = t && colour(slot, back);
    if (b) { ops.push({ t: "rect", ...o, fill: "#ffffff" }); for (const [x1, y1, x2, y2] of [[o.x, o.y, o.x + o.w, o.y], [o.x + o.w, o.y, o.x + o.w, o.y + o.h], [o.x + o.w, o.y + o.h, o.x, o.y + o.h], [o.x, o.y + o.h, o.x, o.y]]) ops.push({ t: "line", x1, y1, x2, y2, w: 0.12, color: "#bdbdbd" }); }
    else if (under && boxed) ops.push({ t: "rect", x, y: y + h, w, h: foot, fill: behind(ink) });
    ops.push({ t: "photo", x, y, w, h, i, slot });
    const g = { x, y, w, h, a: slot.a, cx, cy, base: { cx, cy, w, h, a: slot.a }, outer: b ? o : { x, y, w, h: h + (under ? foot : 0) } }; out.frames.push(g);
    const at = (k) => { const p = turn(k.cx, k.cy, cx, cy, slot.a); g.text = { cx: p.x, cy: p.y, w: k.w, h: k.h, a: slot.a }; };
    if (under) { const ty = y + h + (foot - t.h) / 2; write(t, cx, ty, "center", ink); g.faint = b > 0 && faint(slot, back); at({ cx, cy: ty + t.h / 2, w: t.w, h: t.h }); }
    else if (t && !away) { const d = t.size * 0.4; at(label(t, slot, x + d, y + h - d, w - 2 * d)); }
    ops.push({ t: "pop" });
    if (t && away) place(slot, t, g.base, g);
  });
  finish(); if (env.clip) ops.push({ t: "pop" });
  // texts that lie, wholly or partly, under a photo placed later
  out.frames.forEach((f, i) => { const k = f.text; if (!k || k.moved) return; const above = out.frames.slice(i + 1); for (let n = 0; n <= 8 && !f.covered; n++) for (const v of [-0.3, 0.3]) if (hitFree(above, turn(k.cx + k.w * (n / 8 - 0.5), k.cy + k.h * v, k.cx, k.cy, k.a)) >= 0) f.covered = true; if (f.covered) out.coverText++; });
  return out;
}

// The topmost photo under a point; -1 if none.
export function hitFree(frames, q) { for (let i = frames.length - 1; i >= 0; i--) { const f = frames[i], p = turn(q.x, q.y, f.cx, f.cy, -f.a), o = f.outer; if (p.x >= o.x && p.x <= o.x + o.w && p.y >= o.y && p.y <= o.y + o.h) return i; } return -1; }

// The photo whose text is under a point, or -1: moved texts lie on top; the others only count where no later photo hides them.
export function hitText(frames, q, free) {
  const on = (k) => { const p = turn(q.x, q.y, k.cx, k.cy, -k.a); return Math.abs(p.x - k.cx) <= k.w / 2 && Math.abs(p.y - k.cy) <= k.h / 2; };
  for (const away of [true, false]) for (let i = frames.length - 1; i >= 0; i--) { const k = frames[i].text; if (k && !!k.moved === away && on(k) && (away || !free || hitFree(frames, q) === i)) return i; }
  return -1;
}
// Where a text is, seen from its photo: what to store so that its middle comes at (x, y).
export function textPlace(f, x, y) { const b = f.base, p = turn(x, y, b.cx, b.cy, -b.a); return { tx: (p.x - b.cx) / b.w, ty: (p.y - b.cy) / b.h }; }

// ---- making a free collage ----
const tilt = (rng, max) => Math.round((rng() * 2 - 1) * max * 2) / 2;
export const freeSlot = (photo, x, y, rng = Math.random) => ({ photo: photo.id, zoom: 1, cx: 0.5, cy: 0.5, rot: 0, x: clamp(x, 0, 1), y: clamp(y, 0, 1), s: 0.42, a: tilt(rng, 9), r: clamp(photo.w / photo.h, 0.4, 2.5) });
// From frames: every photo keeps its place and shape, a little larger and a little turned, so that they overlap.
export function toFree(c, frames, box, rng = Math.random) {
  const k = Math.sqrt(box.w * box.h);
  c.slots = live(c).map((s, i) => { const f = frames[i]; return s && f && { ...s, x: clamp((f.x + f.w / 2 - box.x) / box.w, 0, 1), y: clamp((f.y + f.h / 2 - box.y) / box.h, 0, 1), s: clamp((Math.sqrt(f.w * f.h) / k) * 1.04, 0.08, 1.6), a: tilt(rng, 7), r: clamp(f.w / f.h, 0.2, 5) }; }).filter(Boolean);
  c.mode = "free";
}
// Spread the photos over the box again, in loose rows, in a new order on top of each other.
export function scatter(c, box, rng = Math.random) {
  const n = c.slots.length; if (!n) return; const ratio = box.w / box.h, cols = clamp(Math.round(Math.sqrt(n * ratio * 0.8)), 1, n), rows = Math.ceil(n / cols), cw = box.w / cols, ch = box.h / rows, k = Math.sqrt(box.w * box.h);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [c.slots[i], c.slots[j]] = [c.slots[j], c.slots[i]]; }
  const spots = c.slots.map((_, i) => { const row = Math.floor(i / cols), inRow = row === rows - 1 ? n - cols * row : cols; return { x: ((i % cols) + 0.5) / inRow, y: (row + 0.5) / rows, w: box.w / inRow }; });
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
  c.slots.forEach((s, i) => { const p = spots[i], w = Math.min(p.w, cw * 1.5) * 1.06, size = Math.min(w / Math.sqrt(s.r), ch * 1.06 * Math.sqrt(s.r)); s.s = clamp(size / k, 0.08, 0.8); s.x = clamp(p.x + (rng() - 0.5) * 0.16 / cols, 0.06, 0.94); s.y = clamp(p.y + (rng() - 0.5) * 0.16 / rows, 0.06, 0.94); s.a = tilt(rng, 11); });
}
const num = (x, lo, hi, d) => (typeof x === "number" && isFinite(x) ? clamp(x, lo, hi) : d);
// The parts of a saved collage that belong here; `slot` is already valid as a photo in a frame.
export function cleanStyle(c) { return { mode: c.mode === "free" ? "free" : "grid", style: STYLES.includes(c.style) ? c.style : "white", textAt: c.textAt === "on" ? "on" : "below", textSize: num(c.textSize, 0.5, 3, 1), textBox: c.textBox !== false }; }
export function cleanPlace(raw, slot, free) {
  if (typeof raw.text === "string" && raw.text) slot.text = raw.text.slice(0, 160);
  if (typeof raw.tc === "string" && /^#[0-9a-f]{6}$/i.test(raw.tc)) slot.tc = raw.tc.toLowerCase();
  if (typeof raw.tx === "number") Object.assign(slot, { tx: num(raw.tx, -20, 20, 0), ty: num(raw.ty, -20, 20, 0), ta: angle(num(raw.ta, -3600, 3600, 0)) });
  if (free || typeof raw.s === "number") Object.assign(slot, { x: num(raw.x, 0, 1, 0.5), y: num(raw.y, 0, 1, 0.5), s: num(raw.s, 0.08, 1.6, 0.42), a: angle(num(raw.a, -3600, 3600, 0)), r: num(raw.r, 0.2, 5, 1.5) });
  return slot;
}
