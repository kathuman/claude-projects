// The date a JPEG was taken ("2026-07-14"), read from its Exif block, or null. Works on the first bytes of the file. No DOM.
export function takenOn(buf) {
  try {
    const d = new DataView(buf); if (d.getUint16(0) !== 0xffd8) return null;
    for (let o = 2; o + 4 < d.byteLength; ) {
      const mark = d.getUint16(o), len = d.getUint16(o + 2);
      if (mark === 0xffe1 && d.getUint32(o + 4) === 0x45786966) return tiff(d, o + 10);
      if ((mark & 0xff00) !== 0xff00 || mark === 0xffda) return null;
      o += 2 + len;
    }
  } catch { /* cut short or malformed: no date */ }
  return null;
}
function tiff(d, t) {
  const le = d.getUint16(t) === 0x4949, u16 = (o) => d.getUint16(o, le), u32 = (o) => d.getUint32(o, le);
  const find = (ifd, tag) => { const n = u16(ifd); for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (u16(e) === tag) return e; } return 0; };
  const date = (e) => { if (!e) return null; let s = ""; const o = t + u32(e + 8); for (let i = 0; i < 10; i++) s += String.fromCharCode(d.getUint8(o + i)); const m = s.match(/^(\d{4}):(\d{2}):(\d{2})$/); return m && m[1] > "1900" && m[2] >= "01" && m[2] <= "12" && m[3] >= "01" && m[3] <= "31" ? `${m[1]}-${m[2]}-${m[3]}` : null; };
  const ifd = t + u32(t + 4), sub = find(ifd, 0x8769);
  return (sub && date(find(t + u32(sub + 8), 0x9003))) || date(find(ifd, 0x0132));
}
