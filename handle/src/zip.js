// Handle — a minimal zip reader (a FreeCAD .FCStd file is a zip). Reads the central directory, then inflates the
// entries asked for with the platform's DecompressionStream('deflate-raw'), so no library is needed. Works in
// browsers and in Node 18+. Stored (method 0) and deflated (method 8) entries; no zip64, no encryption.

export function listZip(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("not a zip file (no end-of-central-directory record)");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("corrupt zip central directory");
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    entries.set(name, { name, method, csize, size, local });
    p += 46 + nlen + xlen + clen;
  }
  return { u8, dv, entries };
}

export async function readEntry(zip, name) {
  const e = zip.entries.get(name);
  if (!e) throw new Error("no " + name + " in the zip");
  const { u8, dv } = zip;
  if (dv.getUint32(e.local, true) !== 0x04034b50) throw new Error("corrupt zip local header for " + name);
  const start = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true);
  const data = u8.subarray(start, start + e.csize);
  if (e.method === 0) return data.slice();
  if (e.method !== 8) throw new Error("unsupported zip compression method " + e.method + " for " + name);
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readText(zip, name) { return new TextDecoder().decode(await readEntry(zip, name)); }
