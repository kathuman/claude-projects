// Keeps the calendar and its photos in this browser (IndexedDB), and packs both into one file for backup or another computer.
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open("collage-calendar", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("photos", { keyPath: "id" }); r.result.createObjectStore("state"); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error("blocked"));
});
let db;
async function run(store, mode, f) {
  db ||= open(); const d = await db;
  return new Promise((ok, no) => { const t = d.transaction(store, mode), q = f(t.objectStore(store)); t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error("The browser's storage is full")); });
}
export const store = {
  photos: async () => (await run("photos", "readonly", (s) => s.getAll())).map(({ bytes, type, ...p }) => (bytes ? { ...p, blob: new Blob([bytes], { type }) } : p)),
  // Safari refuses files (Blobs) in some windows, private ones among them, but takes plain bytes.
  addPhoto: async (p) => { try { return await run("photos", "readwrite", (s) => s.put(p)); } catch { const { blob, ...rest } = p, bytes = await blob.arrayBuffer(); return run("photos", "readwrite", (s) => s.put({ ...rest, bytes, type: blob.type })); } },
  dropPhoto: (id) => run("photos", "readwrite", (s) => s.delete(id)),
  dropPhotos: (ids) => (ids.length ? run("photos", "readwrite", (s) => { for (const id of ids) s.delete(id); }) : Promise.resolve()),
  // one project for the calendar ("project") and one for the collages ("collages"); photos say which they belong to
  load: (k) => run("state", "readonly", (s) => s.get(k)),
  save: (k, p) => run("state", "readwrite", (s) => s.put(p, k)),
};

// File: "COLCAL1\n", the length of the header as 4 bytes, the header (JSON), then the photos one after another.
const MAGIC = "COLCAL1\n";
export function pack(project, photos) {
  const head = new TextEncoder().encode(JSON.stringify({ project, photos: photos.map((f) => ({ id: f.id, name: f.name, w: f.w, h: f.h, date: f.date || null, type: f.blob.type, size: f.blob.size })) }));
  const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, head.length);
  return new Blob([MAGIC, len, head, ...photos.map((f) => f.blob)], { type: "application/octet-stream" });
}
export async function unpack(file) {
  const bad = () => new Error("This is not a calendar file, or it is damaged."), lead = await file.slice(0, 12).arrayBuffer();
  if (lead.byteLength < 12 || new TextDecoder().decode(lead.slice(0, 8)) !== MAGIC) throw bad();
  const n = new DataView(lead).getUint32(8); let head, at = 12 + n;
  if (at > file.size) throw bad();
  try { head = JSON.parse(await file.slice(12, at).text()); } catch { throw bad(); }
  if (!head || !Array.isArray(head.photos)) throw bad();
  const photos = [];
  for (const f of head.photos) {
    if (!f || typeof f.id !== "string" || !Number.isInteger(f.size) || f.size < 1 || at + f.size > file.size || !/^image\/(jpeg|png|webp|avif|gif)$/.test(f.type)) throw bad();
    photos.push({ id: f.id.slice(0, 60), name: String(f.name || "photo").slice(0, 200), date: /^\d{4}-\d\d-\d\d$/.test(f.date) ? f.date : null, blob: file.slice(at, at + f.size, f.type) }); at += f.size;
  }
  return { project: head.project, photos };
}
