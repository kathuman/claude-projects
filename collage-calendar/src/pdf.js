// Writes laid-out pages as a PDF: vector text in embedded fonts, one JPEG per photo frame, trim and bleed boxes.
// `lib` is pdf-lib and `fontkit` its font reader, passed in so the same code runs in the browser and in the tests.
const PT = 72 / 25.4;
export async function buildPdf({ lib, fontkit, fonts, pages, jpeg, title, turnLast = false, progress = () => {} }) {
  const { PDFDocument, rgb, cmyk } = lib, doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  // fonts: { r, b }, or one such pair for each lettering when pages differ
  const faces = {}; for (const [k, f] of Object.entries(!fonts ? {} : fonts.r ? { "": fonts } : fonts)) faces[k] = { false: await doc.embedFont(f.r, { subset: false }), true: await doc.embedFont(f.b, { subset: false }) };
  doc.setTitle(title); doc.setCreator("Collage Calendar"); doc.setProducer("Collage Calendar (pdf-lib)");
  // near-black and plain greys go out as black ink only: in four colours, small text prints with coloured edges
  const colour = (s) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)); return r === g && g === b && r < 255 ? cmyk(0, 0, 0, r < 40 ? 1 : 1 - r / 255) : rgb(r / 255, g / 255, b / 255); };
  for (let n = 0; n < pages.length; n++) {
    progress(n, pages.length);
    const L = pages[n], face = faces[L.letters] || faces[""], B = L.bleed, W = (L.w + 2 * B) * PT, H = (L.h + 2 * B) * PT, pg = doc.addPage([W, H]);
    pg.setBleedBox(0, 0, W, H); pg.setTrimBox(B * PT, B * PT, L.w * PT, L.h * PT);
    if (turnLast && n === pages.length - 1) pg.pushOperators(lib.concatTransformationMatrix(-1, 0, 0, -1, W, H));
    const X = (x) => (x + B) * PT, Y = (y) => H - (y + B) * PT;
    for (const q of L.ops) {
      if (q.t === "push") { const a = (-q.a * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), x = X(q.x), y = Y(q.y); pg.pushOperators(lib.pushGraphicsState(), lib.concatTransformationMatrix(c, s, -s, c, x - c * x + s * y, y - s * x - c * y)); }
      else if (q.t === "clip") pg.pushOperators(lib.pushGraphicsState(), lib.rectangle(X(q.x), Y(q.y + q.h), q.w * PT, q.h * PT), lib.clip(), lib.endPath());
      else if (q.t === "pop") pg.pushOperators(lib.popGraphicsState());
      else if (q.t === "rect") pg.drawRectangle({ x: X(q.x), y: Y(q.y + q.h), width: q.w * PT, height: q.h * PT, color: colour(q.fill) });
      else if (q.t === "line") pg.drawLine({ start: { x: X(q.x1), y: Y(q.y1) }, end: { x: X(q.x2), y: Y(q.y2) }, thickness: q.w * PT, color: colour(q.color) });
      else if (q.t === "text") {
        const f = face[q.b], s = q.size * PT, w = q.align === "left" ? 0 : f.widthOfTextAtSize(q.s, s);
        pg.drawText(q.s, { x: X(q.x) - (q.align === "right" ? w : q.align === "center" ? w / 2 : 0), y: Y(q.y), size: s, font: f, color: colour(q.color) });
      } else if (q.t === "photo" && q.slot) {
        const bytes = await jpeg(q.slot, q.w, q.h, L);
        if (bytes) pg.drawImage(await doc.embedJpg(bytes), { x: X(q.x), y: Y(q.y + q.h), width: q.w * PT, height: q.h * PT });
      }
    }
  }
  progress(pages.length, pages.length);
  return doc.save();
}
