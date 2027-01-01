// Collage templates as nested splits, and the crop of a photo inside its frame. No DOM.
// A node is 0 (a frame) or { d: "h" | "v", w: weights, c: children }; "h" puts children side by side, "v" stacks them.
const h = (w, ...c) => ({ d: "h", w, c }), v = (w, ...c) => ({ d: "v", w, c });
const row = (n) => h(Array(n).fill(1), ...Array(n).fill(0)), col = (n) => v(Array(n).fill(1), ...Array(n).fill(0));

export const TEMPLATES = [
  { id: "1", t: 0 },
  { id: "2h", t: row(2) }, { id: "2v", t: col(2) }, { id: "2big", t: h([2, 1], 0, 0) },
  { id: "3h", t: row(3) }, { id: "3l", t: h([2, 1], 0, col(2)) }, { id: "3r", t: h([1, 2], col(2), 0) }, { id: "3t", t: v([2, 1], 0, row(2)) },
  { id: "4g", t: v([1, 1], row(2), row(2)) }, { id: "4l", t: h([2, 1], 0, col(3)) }, { id: "4t", t: v([2, 1], 0, row(3)) }, { id: "4s", t: v([1, 1], h([2, 1], 0, 0), h([1, 2], 0, 0)) },
  { id: "5t", t: v([1, 1], row(2), row(3)) }, { id: "5m", t: h([1, 2, 1], col(2), 0, col(2)) }, { id: "5l", t: h([1, 1], 0, v([1, 1], row(2), row(2))) },
  { id: "6g", t: v([1, 1], row(3), row(3)) }, { id: "6b", t: v([2, 1], h([2, 1], 0, col(2)), row(3)) },
  { id: "7m", t: v([1, 2, 1], row(2), row(3), row(2)) },
  { id: "8g", t: v([1, 1], row(4), row(4)) }, { id: "9g", t: v([1, 1, 1], row(3), row(3), row(3)) },
  { id: "12g", t: v([1, 1, 1], row(4), row(4), row(4)) },
];
const count = (t) => (t ? t.c.reduce((s, x) => s + count(x), 0) : 1);
for (const t of TEMPLATES) t.n = count(t.t);
export const template = (id) => TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];

// Frames and draggable dividers of a template inside a box. `weights` overrides the splits, keyed by path ("", "0", "0.1").
export function split(t, box, gap, weights = {}) {
  const frames = [], dividers = [];
  (function walk(n, b, path) {
    if (!n) { frames.push(b); return; }
    const o = weights[path], w = Array.isArray(o) && o.length === n.w.length ? o : n.w, sum = w.reduce((a, x) => a + x, 0);
    const across = n.d === "h", room = (across ? b.w : b.h) - gap * (w.length - 1);
    let at = across ? b.x : b.y;
    n.c.forEach((c, i) => {
      const size = (room * w[i]) / sum;
      walk(c, across ? { x: at, y: b.y, w: size, h: b.h } : { x: b.x, y: at, w: b.w, h: size }, path === "" ? String(i) : path + "." + i);
      at += size;
      if (i < w.length - 1) dividers.push({ path, i, d: n.d, w: w.slice(), sum, room, x: across ? at : b.x, y: across ? b.y : at, len: across ? b.h : b.w, gap });
      at += gap;
    });
  })(t, box, "");
  return { frames, dividers };
}

// New weights after moving a divider by `mm`; neither neighbour gets smaller than `min` mm.
export function moveDivider(dv, mm, min = 12) {
  const k = dv.sum / dv.room, w = dv.w.slice(), both = w[dv.i] + w[dv.i + 1], lo = Math.min(min * k, both / 2);
  w[dv.i] = Math.min(both - lo, Math.max(lo, dv.w[dv.i] + mm * k));
  w[dv.i + 1] = both - w[dv.i];
  return w;
}

// The part of a photo (pixels, after its quarter turns) that fills a frame. cx, cy is the centre wanted, 0 to 1.
export function crop(photo, slot, fw, fh) {
  const turned = (slot.rot || 0) % 2 === 1, iw = turned ? photo.h : photo.w, ih = turned ? photo.w : photo.h;
  const scale = Math.max(fw / iw, fh / ih) * Math.max(1, slot.zoom || 1), cw = fw / scale, ch = fh / scale;
  const cx = Math.min(iw - cw / 2, Math.max(cw / 2, (slot.cx ?? 0.5) * iw)), cy = Math.min(ih - ch / 2, Math.max(ch / 2, (slot.cy ?? 0.5) * ih));
  return { x: cx - cw / 2, y: cy - ch / 2, w: cw, h: ch, iw, ih, dpi: (cw / fw) * 25.4 };
}
