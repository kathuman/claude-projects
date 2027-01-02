// Draws a laid-out page on a canvas.
export const FAMILY = { clean: "Collage Clean", classic: "Collage Classic", hand: "Collage Hand" };
export async function loadFonts(base = "fonts/") {
  await Promise.all(Object.entries(FAMILY).flatMap(([id, f]) => [["r", "400"], ["b", "700"]].map(async ([s, weight]) => { const x = new FontFace(f, `url(${base}${id}-${s}.ttf)`, { weight }); await x.load(); document.fonts.add(x); })));
}
const probe = document.createElement("canvas").getContext("2d");
export const measurer = (letters) => (s, b, size) => { probe.font = `${b ? 700 : 400} 100px "${FAMILY[letters]}"`; return (probe.measureText(s).width * size) / 100; };

// `picture(slot)` gives { img, w, h } with img already turned upright but not by the slot's quarter turns.
export function drawPage(ctx, lay, letters, scale, picture, cropOf, o = {}) {
  const B = o.bleed ? lay.bleed : 0;
  ctx.save(); ctx.scale(scale, scale); ctx.translate(B, B);
  ctx.beginPath(); ctx.rect(-B, -B, lay.w + 2 * B, lay.h + 2 * B); ctx.clip();
  for (const q of lay.ops) {
    if (q.t === "photo") {
      const pic = q.slot && picture(q.slot);
      if (pic) { const c = cropOf(q.slot, q.w, q.h); if (c) { drawCrop(ctx, pic, q.slot, c, q); continue; } }
      if (o.holes !== false) hole(ctx, q, q.slot && !pic ? "…" : "+");
    } else paint(ctx, q, letters);
  }
  ctx.restore();
}
// Everything but photos. "push" turns what follows around a point and "clip" keeps it inside a box, until "pop".
export function paint(ctx, q, letters) {
    if (q.t === "push") { ctx.save(); ctx.translate(q.x, q.y); ctx.rotate((q.a * Math.PI) / 180); ctx.translate(-q.x, -q.y); }
    else if (q.t === "clip") { ctx.save(); ctx.beginPath(); ctx.rect(q.x, q.y, q.w, q.h); ctx.clip(); }
    else if (q.t === "pop") ctx.restore();
    else if (q.t === "rect") { ctx.fillStyle = q.fill; ctx.fillRect(q.x, q.y, q.w, q.h); }
    else if (q.t === "line") { ctx.strokeStyle = q.color; ctx.lineWidth = q.w; ctx.beginPath(); ctx.moveTo(q.x1, q.y1); ctx.lineTo(q.x2, q.y2); ctx.stroke(); }
    else if (q.t === "text") {
      // set at a large size and scaled down: browsers round very small font sizes
      ctx.save(); ctx.translate(q.x, q.y); ctx.scale(q.size / 100, q.size / 100); ctx.fillStyle = q.color; ctx.textAlign = q.align; ctx.textBaseline = "alphabetic";
      ctx.font = `${q.b ? 700 : 400} 100px "${FAMILY[letters]}"`; ctx.fillText(q.s, 0, 0); ctx.restore();
    }
}
export function drawCrop(ctx, pic, slot, c, r) {
  const k = r.w / c.w, t = (slot.rot || 0) % 4;
  ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  ctx.translate(r.x - c.x * k, r.y - c.y * k); ctx.scale(k, k); // now in turned-photo pixels
  if (t === 1) { ctx.translate(c.iw, 0); ctx.rotate(Math.PI / 2); } else if (t === 2) { ctx.translate(c.iw, c.ih); ctx.rotate(Math.PI); } else if (t === 3) { ctx.translate(0, c.ih); ctx.rotate(-Math.PI / 2); }
  const turned = t % 2 === 1; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(pic.img, 0, 0, turned ? c.ih : c.iw, turned ? c.iw : c.ih); ctx.restore();
}
function hole(ctx, q, sign) {
  ctx.fillStyle = "#dfe7ee"; ctx.fillRect(q.x, q.y, q.w, q.h);
  ctx.strokeStyle = "#8aa3b8"; ctx.lineWidth = 0.5; ctx.setLineDash([2, 2]); ctx.strokeRect(q.x + 1.5, q.y + 1.5, Math.max(1, q.w - 3), Math.max(1, q.h - 3)); ctx.setLineDash([]);
  const s = Math.min(q.w, q.h) * 0.12, x = q.x + q.w / 2, y = q.y + q.h / 2;
  if (sign === "+") { ctx.lineWidth = Math.max(0.5, s * 0.14); ctx.beginPath(); ctx.moveTo(x - s, y); ctx.lineTo(x + s, y); ctx.moveTo(x, y - s); ctx.lineTo(x, y + s); ctx.stroke(); }
}
