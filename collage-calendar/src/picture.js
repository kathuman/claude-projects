// What a browser leaves out when it saves a picture: the print size (dots per inch) in JPEG and PNG files. Also a plain
// zip, for several pictures at once. No DOM.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
export function crc32(...parts) { let c = 0xffffffff; for (const p of parts) for (let i = 0; i < p.length; i++) c = TABLE[(c ^ p[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const join = (...a) => { const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let at = 0; for (const x of a) { o.set(x, at); at += x.length; } return o; };
const text = (s) => new TextEncoder().encode(s);

export function jpegDpi(b, dpi) {
  const d = Math.round(dpi), size = [1, d >> 8, d & 255, d >> 8, d & 255];
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error("not a JPEG");
  if (b[2] === 0xff && b[3] === 0xe0 && b[6] === 0x4a && b[7] === 0x46) { const o = b.slice(); o.set(size, 13); return o; }
  return join(b.subarray(0, 2), Uint8Array.from([0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, ...size, 0, 0]), b.subarray(2));
}
export function pngDpi(b, dpi) {
  if (b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) throw new Error("not a PNG");
  const body = new Uint8Array(13), v = new DataView(body.buffer), n = Math.round(dpi / 0.0254); body.set(text("pHYs")); v.setUint32(4, n); v.setUint32(8, n); body[12] = 1;
  const len = Uint8Array.from([0, 0, 0, 9]), sum = new Uint8Array(4); new DataView(sum.buffer).setUint32(0, crc32(body));
  return join(b.subarray(0, 33), len, body, sum, b.subarray(33)); // right after the header block, which is always 33 bytes in
}
// files: [{ name, bytes }]. Stored, not compressed: pictures already are.
export function zip(files, when = new Date()) {
  const out = [], dir = []; let at = 0, size = 0;
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1), date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  for (const f of files) {
    const name = text(f.name), h = new Uint8Array(30), v = new DataView(h.buffer), c = new Uint8Array(46), w = new DataView(c.buffer), crc = crc32(f.bytes);
    const common = (x, o) => { x.setUint16(o, 20, true); x.setUint16(o + 2, 0x800, true); x.setUint16(o + 6, time, true); x.setUint16(o + 8, date, true); x.setUint32(o + 10, crc, true); x.setUint32(o + 14, f.bytes.length, true); x.setUint32(o + 18, f.bytes.length, true); x.setUint16(o + 22, name.length, true); };
    v.setUint32(0, 0x04034b50, true); common(v, 4); w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); common(w, 6); w.setUint32(42, at, true);
    out.push(h, name, f.bytes); dir.push(c, name); at += 30 + name.length + f.bytes.length; size += 46 + name.length;
  }
  const e = new Uint8Array(22), v = new DataView(e.buffer); v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true);
  return [...out, ...dir, e];
}
