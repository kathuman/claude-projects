// Collage Calendar — the page.
import { FORMATS, THEMES, size, pages, blank, clean, cleanEvent, parseDates, fill } from "./src/project.js?v=0.1.0";
import { TEMPLATES, template, split, moveDivider, crop } from "./src/collage.js?v=0.1.0";
import { names } from "./src/dates.js?v=0.1.0";
import { layoutPage } from "./src/layout.js?v=0.1.0";
import { loadFonts, measurer, drawPage, drawCrop } from "./src/draw.js?v=0.1.0";
import { PROFILES, preflight, minDpi } from "./src/check.js?v=0.1.0";
import { takenOn } from "./src/exif.js?v=0.1.0";
import { store, pack, unpack } from "./src/store.js?v=0.1.0";
import { buildPdf } from "./src/pdf.js?v=0.1.0";
var VERSION = "0.1.0";

const $ = (id) => document.getElementById(id), el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const today = new Date(), nextYear = today.getMonth() > 2 ? today.getFullYear() + 1 : today.getFullYear();
let P = blank(nextYear), cur = 0, sel = 0, tab = "photos", lay = null, scale = 1, hover = null, kind = "birthday";
const photos = new Map(), past = []; let lastTag = "", lastAt = 0, stored = true;
$("ver").textContent = "v" + VERSION;

// ---- changes, undo, saving ----
function change(tag, f) {
  const before = JSON.stringify(P), now = Date.now(); f(P);
  if (JSON.stringify(P) === before) return;
  if (tag !== lastTag || now - lastAt > 900) { past.push(before); if (past.length > 100) past.shift(); }
  lastTag = tag; lastAt = now; refresh();
}
function undo() { if (!past.length) return; P = JSON.parse(past.pop()); lastTag = ""; refresh(); }
let saveTimer; const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => store.save(P).catch(lost), 400); };
function lost() { if (stored) toast("This browser is not keeping your work. Use Save to keep a file before you close the page."); stored = false; }
let toastTimer; function toast(text, action, f) { const t = $("toast"); t.replaceChildren(text); if (action) t.append(el("button", { className: "link", textContent: action, onclick: () => { t.hidden = true; f(); } })); t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), action ? 7000 : 4000); }

// ---- drawing ----
const list = () => pages(P), page = () => list()[cur], coll = () => P.collages[page().photo];
const picture = (slot) => photos.get(slot.photo), cropOf = (slot, w, h) => { const f = photos.get(slot.photo); return f && crop(f, slot, w, h); };
function pageName(pg, short) {
  if (pg.m === undefined) return { cover: "Cover", back: "Back", overview: "Year", poster: "Poster" }[pg.kind];
  const n = names("en").months[pg.m]; return (short ? n.slice(0, 3) : n + " " + pg.y) + (pg.kind === "photo" ? (short ? " ▣" : ", photos") : "");
}
function drawStage() {
  const c = $("page"), desk = $("desk"), s = size(P), room = desk.clientWidth - 2 * parseFloat(getComputedStyle(desk).paddingLeft), dpr = Math.min(3, devicePixelRatio || 1);
  scale = Math.min(room / s.w, Math.max(320, innerHeight * 0.66) / s.h); c.width = Math.round(s.w * scale * dpr); c.height = Math.round(s.h * scale * dpr); c.style.width = s.w * scale + "px"; c.style.height = s.h * scale + "px";
  const x = c.getContext("2d"); lay = layoutPage(P, page(), measurer(P.letters), 3); drawPage(x, lay, P.letters, scale * dpr, picture, cropOf);
  x.save(); x.scale(scale * dpr, scale * dpr); const px = 1 / scale;
  if (P.type === "wall") { x.fillStyle = "rgba(8,36,68,.55)"; const n = Math.floor((s.w - 16) / 8.5), x0 = (s.w - (n - 1) * 8.5) / 2; for (let i = 0; i < n; i++) { x.beginPath(); x.arc(x0 + i * 8.5, 5.5, 1.5, 0, 7); x.fill(); } }
  const f = lay.frames[sel]; if (f) { x.lineWidth = 3 * px; x.strokeStyle = "#04202b"; const q = inside(f, s, 1.5 * px); x.strokeRect(q.x, q.y, q.w, q.h); x.strokeStyle = "#ffcf4a"; x.lineWidth = 2 * px; x.strokeRect(q.x, q.y, q.w, q.h); }
  for (const d of lay.dividers) { const on = hover && hover.path === d.path && hover.i === d.i, a = d.d === "h" ? [d.x + d.gap / 2, d.y + d.len / 2] : [d.x + d.len / 2, d.y + d.gap / 2]; x.fillStyle = on ? "#ffcf4a" : "rgba(255,255,255,.9)"; x.strokeStyle = "rgba(4,32,43,.7)"; x.lineWidth = px; x.beginPath(); const [w, h] = d.d === "h" ? [5 * px, 26 * px] : [26 * px, 5 * px]; x.roundRect(a[0] - w / 2, a[1] - h / 2, w, h, 2.5 * px); x.fill(); x.stroke(); }
  x.restore(); c.classList.toggle("hold", !!(f && coll().slots[sel])); c.setAttribute("aria-label", pageName(page()) + (lay.frames.length ? `, ${lay.frames.length} photo frames, frame ${sel + 1} selected. Arrow keys move the photo, plus and minus zoom.` : ""));
}
const inside = (f, s, p) => { const x = Math.max(f.x, 0) + p, y = Math.max(f.y, 0) + p; return { x, y, w: Math.min(f.x + f.w, s.w) - p - x, h: Math.min(f.y + f.h, s.h) - p - y }; };
let stripTimer; function stripSoon() { clearTimeout(stripTimer); stripTimer = setTimeout(drawStrip, 120); }
function drawStrip() {
  const s = size(P), k = Math.min(104 / s.h, 130 / s.w), dpr = Math.min(2, devicePixelRatio || 1), all = list(), box = $("strip");
  while (box.children.length > all.length) box.lastChild.remove();
  all.forEach((pg, i) => {
    let b = box.children[i]; if (!b) { b = el("button", {}, el("canvas"), el("span")); b.onclick = () => go(i); box.append(b); }
    const c = b.firstChild; c.width = s.w * k * dpr; c.height = s.h * k * dpr; c.style.width = s.w * k + "px"; c.style.height = s.h * k + "px";
    drawPage(c.getContext("2d"), layoutPage(P, pg, measurer(P.letters), 3), P.letters, k * dpr, picture, cropOf); b.lastChild.textContent = pageName(pg, true); b.setAttribute("aria-current", i === cur); b.title = pageName(pg);
  });
}
function go(i) { const n = list().length; cur = (i + n) % n; sel = 0; lastTag = ""; refresh(); const b = $("strip").children[cur]; if (b) { const s = $("strip"); s.scrollTo({ left: b.offsetLeft - s.offsetLeft - s.clientWidth / 2, behavior: "smooth" }); } }

// ---- controls follow the project ----
const set = (id, v) => { const e = $(id); if (document.activeElement !== e || e.type !== "text") e.value = v; };
function refresh() {
  cur = Math.min(cur, list().length - 1); const pg = page(), poster = P.type === "poster";
  sel = pg.photo ? Math.min(sel, template(coll().tpl).n - 1) : 0;
  drawStage(); stripSoon(); saveSoon();
  $("where").textContent = pageName(pg); $("undo").disabled = !past.length; $("prev").disabled = $("next").disabled = list().length < 2;
  for (const g of document.querySelectorAll("[data-set]")) for (const b of g.children) b.setAttribute("aria-pressed", P[g.dataset.set] === b.dataset.v);
  $("format").replaceChildren(...Object.entries(FORMATS).filter(([, f]) => f.for === P.type).map(([id, f]) => el("option", { value: id, textContent: f.name, selected: id === P.format })));
  const square = FORMATS[P.format].w === FORMATS[P.format].h; $("orient").hidden = square;
  set("startM", P.startM); if (document.activeElement !== $("startY")) $("startY").value = P.startY; set("title", P.title); $("title").placeholder = P.startM ? `${P.startY}–${String(P.startY + 1).slice(2)}` : String(P.startY); set("subtitle", P.subtitle); set("lang", P.lang); set("holidays", P.holidays);
  for (const k of ["weekNos", "overview", "edge"]) $(k).checked = P[k];
  $("weeks-row").hidden = poster && P.poster === "mini";
  $("overview-row").hidden = poster || P.arrange === "split"; $("arrange").hidden = $("grid").hidden = poster; $("poster").hidden = !poster; $("share-row").hidden = !poster && P.arrange === "split";
  set("share", Math.round(P.share * 100)); $("share-v").textContent = Math.round(P.share * 100) + "%"; set("gap", P.gap); $("gap-v").textContent = P.gap + " mm";
  for (const b of $("themes").children) b.setAttribute("aria-pressed", b.dataset.v === P.theme);
  $("tools").hidden = !pg.photo; if (pg.photo) { tools(); set("caption", coll().caption); $("cap-row").hidden = !(pg.kind === "month" || pg.kind === "photo"); }
  events(); usage();
}
function tools() {
  const c = coll(), box = $("tpls"), a = lay.area, k = a.w / a.h;
  box.replaceChildren(...TEMPLATES.map((t) => {
    const W = 44, H = 34, w = Math.min(W, H * k), h = w / k, r = split(t.t, { x: (W - w) / 2, y: (H - h) / 2, w, h }, 2).frames;
    const b = el("button", { title: t.n + (t.n === 1 ? " photo" : " photos") }); b.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${r.map((f) => `<rect x="${f.x.toFixed(1)}" y="${f.y.toFixed(1)}" width="${f.w.toFixed(1)}" height="${f.h.toFixed(1)}" rx="1"/>`).join("")}</svg>`;
    b.setAttribute("aria-label", b.title + ", layout " + t.id); b.setAttribute("aria-pressed", t.id === c.tpl); b.dataset.tpl = t.id;
    b.onclick = () => { change("tpl", () => { c.tpl = t.id; c.weights = {}; const kept = c.slots.filter(Boolean); c.slots = kept.slice(0, t.n); }); }; return b;
  }));
  const F = $("frame"), n = lay.frames.length, slot = c.slots[sel], ph = slot && photos.get(slot.photo); F.replaceChildren();
  if (n > 1) { const g = el("div", { className: "seg" }); g.setAttribute("role", "group"); g.setAttribute("aria-label", "Frame"); for (let i = 0; i < n; i++) { const b = el("button", { textContent: i + 1, onclick: () => { sel = i; refresh(); } }); b.setAttribute("aria-pressed", i === sel); b.setAttribute("aria-label", "Frame " + (i + 1)); g.append(b); } F.append(g); }
  if (!ph) { F.append(el("p", { className: "hint", textContent: photos.size ? "This frame is empty. Pick a photo from the tray, or drag one here." : "Add photos first, then click a frame and pick a photo for it." })); return; }
  const f = lay.frames[sel], dpi = Math.round(crop(ph, slot, f.w, f.h).dpi), soft = dpi < minDpi(P);
  const z = el("input", { type: "range", min: 1, max: 4, step: 0.01, value: slot.zoom, id: "zoom" }); z.oninput = () => { change("zoom" + sel, () => (slotNow().zoom = +z.value)); };
  const old = document.activeElement?.id === "zoom";
  F.append(el("div", { className: "ctl" }, el("label", { className: "row", htmlFor: "zoom" }, el("span", { textContent: "Zoom" }), el("output", { textContent: slot.zoom.toFixed(2) + "×" })), z),
    el("div", { className: "btns" }, el("button", { className: "btn", textContent: "Turn", onclick: () => change("turn", () => { const s = slotNow(); s.rot = (s.rot + 1) % 4; s.cx = s.cy = 0.5; }) }), el("button", { className: "btn", textContent: "Centre", onclick: () => change("centre", () => Object.assign(slotNow(), { cx: 0.5, cy: 0.5, zoom: 1 })) }), el("button", { className: "btn", textContent: "Take out", onclick: takeOut })),
    el("p", { className: "hint" + (soft ? " soft" : ""), textContent: soft ? `${dpi} dots per inch: this will look soft in print. Zoom out, make the frame smaller or use a larger photo.` : `${Math.min(dpi, 999)} dots per inch: sharp enough to print.` }));
  if (old) z.focus({ preventScroll: true });
}
const slotNow = () => coll().slots[sel];
const takeOut = () => change("out", () => { coll().slots[sel] = null; });
function place(id, i = sel) { change("place", () => { const s = coll().slots; while (s.length <= i) s.push(null); s[i] = { photo: id, zoom: 1, cx: 0.5, cy: 0.5, rot: 0 }; }); }
function pick(id) {
  if (!page().photo) { toast("This page has no photos. Choose another page first."); return; }
  const s = coll().slots, n = template(coll().tpl).n; let i = sel;
  if (s[i]) { const e = Array.from({ length: n }, (_, k) => k).find((k) => !s[k]); if (e !== undefined) i = e; }
  place(id, i); const e = Array.from({ length: n }, (_, k) => k).find((k) => !coll().slots[k]); if (e !== undefined) { sel = e; refresh(); } else { sel = i; refresh(); }
}

// ---- photos ----
async function prepare(rec) { // upright size, and a smaller copy for the screen
  const big = await createImageBitmap(rec.blob, { imageOrientation: "from-image" }), k = Math.min(1, 1200 / Math.max(big.width, big.height)), c = el("canvas", { width: Math.max(1, Math.round(big.width * k)), height: Math.max(1, Math.round(big.height * k)) });
  const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(big, 0, 0, c.width, c.height); rec.w = big.width; rec.h = big.height; rec.img = c;
  const t = el("canvas", { width: 180, height: 180 }), m = Math.min(c.width, c.height); t.getContext("2d").drawImage(c, (c.width - m) / 2, (c.height - m) / 2, m, m, 0, 0, 180, 180); rec.thumb = t.toDataURL("image/jpeg", 0.8);
  if (!/^image\/(jpeg|png|webp|avif|gif)$/.test(rec.blob.type)) { const f = el("canvas", { width: big.width, height: big.height }); f.getContext("2d").drawImage(big, 0, 0); rec.blob = await new Promise((ok) => f.toBlob(ok, "image/jpeg", 0.95)); }
  big.close(); return rec;
}
const bare = ({ id, name, size, blob, w, h, date, at }) => ({ id, name, size, blob, w, h, date, at });
async function addFiles(files, into) {
  const bad = [], added = []; let n = 0;
  for (const f of files) {
    $("photo-hint").textContent = `Reading photo ${++n} of ${files.length}…`;
    if ([...photos.values()].some((p) => p.name === f.name && p.size === f.size)) continue;
    try {
      const rec = await prepare({ id: crypto.randomUUID(), name: f.name, size: f.size, blob: f.blob || f, date: f.date || takenOn(await (f.blob || f).slice(0, 262144).arrayBuffer()), at: Date.now() + n });
      photos.set(rec.id, rec); added.push(rec); store.addPhoto(bare(rec)).catch(lost);
    } catch { bad.push(f); }
    if (n % 6 === 0) tray();
  }
  tray(); if (into !== undefined && added[0]) place(added[0].id, into); else refresh();
  if (bad.length) { const heic = bad.some((f) => /\.hei[cf]$/i.test(f.name)); toast(`${bad.length} file${bad.length > 1 ? "s" : ""} could not be read.` + (heic ? " iPhone HEIC photos open in Safari only; in other browsers, export them as JPEG first." : "")); }
  return added;
}
function tray() {
  $("tray").replaceChildren(...[...photos.values()].map((f) => {
    const b = el("button", { title: f.name + (f.date ? ", taken " + f.date : ""), onclick: () => pick(f.id) }, el("img", { src: f.thumb, alt: f.name, draggable: true })), d = el("div", { className: "ph" }, b, el("span", { className: "used" }), el("button", { className: "x", textContent: "×", ariaLabel: "Remove " + f.name, onclick: () => drop(f) }));
    d.dataset.id = f.id; b.firstChild.ondragstart = (e) => { e.dataTransfer.setData("text/x-photo", f.id); e.dataTransfer.effectAllowed = "copy"; }; return d;
  })); usage();
}
function usage() {
  const n = {}; for (const pg of list()) if (pg.photo) P.collages[pg.photo].slots.slice(0, template(P.collages[pg.photo].tpl).n).forEach((s) => s && (n[s.photo] = (n[s.photo] || 0) + 1));
  for (const d of $("tray").children) { const u = d.querySelector(".used"), k = n[d.dataset.id] || 0; u.hidden = !k; u.textContent = k > 1 ? k + "×" : "✓"; }
  let holes = 0; for (const pg of list()) if (pg.photo && pg.kind !== "back") { const c = P.collages[pg.photo]; for (let i = 0; i < template(c.tpl).n; i++) if (!c.slots[i] || !photos.has(c.slots[i].photo)) holes++; }
  $("photo-hint").textContent = photos.size ? `${photos.size} photo${photos.size > 1 ? "s" : ""}, ${Object.keys(n).length} in use. ${holes ? holes + " empty frame" + (holes > 1 ? "s" : "") + "." : "Every frame is filled."}` : "";
  $("fill-date").disabled = $("fill-order").disabled = !photos.size || !holes; $("sample").hidden = photos.size > 0;
}
function drop(f) { const used = Object.values(P.collages).some((c) => c.slots.some((s) => s && s.photo === f.id)); change("drop", () => { for (const c of Object.values(P.collages)) c.slots = c.slots.map((s) => (s && s.photo === f.id ? null : s)); });
  photos.delete(f.id); store.dropPhoto(f.id).catch(lost); tray(); toast(used ? "Photo removed here and from its pages." : "Photo removed.", "Put it back", () => { photos.set(f.id, f); store.addPhoto(bare(f)).catch(lost); if (used) undo(); tray(); refresh(); }); }
const fillAll = (byDate) => { let n = 0; change("fill", () => (n = fill(P, [...photos.values()], byDate))); toast(n ? `${n} photo${n > 1 ? "s" : ""} placed.` : "Every photo is already in use. Add more, or click one to use it again.", n ? "Undo" : "", undo); };

// ---- dates ----
const KIND = { birthday: "Add the year of birth and the age is printed too.", yearly: "Comes back every year, such as an anniversary.", once: "Happens once. Give the year." };
function events() {
  const mo = names("en").months, o = P.events.map((e, i) => ({ e, i })).sort((a, b) => a.e.month - b.e.month || a.e.day - b.e.day);
  $("events").replaceChildren(...o.map(({ e, i }) => { const li = el("li", {}, el("span", { textContent: e.day + " " + mo[e.month].slice(0, 3) }), el("span", { textContent: e.name }), el("button", { className: "x", textContent: "×", ariaLabel: "Remove " + e.name, onclick: () => change("ev", () => P.events.splice(i, 1)) })); if (e.year) li.children[1].append(el("small", { textContent: (e.kind === "birthday" ? "born " : "") + e.year })); return li; }));
}
function setKind(k) { kind = k; for (const b of $("ev-kind").children) b.setAttribute("aria-pressed", b.dataset.v === k); $("ev-hint").textContent = KIND[k]; $("ev-year").required = k === "once"; }

// ---- pointer and keys on the page ----
const mm = (e) => { const r = $("page").getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; };
const frameAt = (q) => lay.frames.findIndex((f) => q.x >= f.x && q.x <= f.x + f.w && q.y >= f.y && q.y <= f.y + f.h);
const dividerAt = (q) => lay.dividers.slice().reverse().find((d) => { const r = Math.max(d.gap / 2, 7 / scale); return d.d === "h" ? Math.abs(q.x - d.x - d.gap / 2) < r && q.y > d.y && q.y < d.y + d.len : Math.abs(q.y - d.y - d.gap / 2) < r && q.x > d.x && q.x < d.x + d.len; });
let drag = null; const cv = $("page");
cv.onpointerdown = (e) => {
  if (e.button || !page().photo) return; const q = mm(e), d = dividerAt(q), i = frameAt(q);
  if (d) { drag = { d, q }; cv.setPointerCapture(e.pointerId); return; }
  if (i < 0) return; const was = sel; sel = i; const s = coll().slots[i];
  if (s && photos.has(s.photo) && (e.pointerType === "mouse" || was === i)) { const f = lay.frames[i], c = crop(photos.get(s.photo), s, f.w, f.h); drag = { i, q, c, k: c.w / f.w }; cv.setPointerCapture(e.pointerId); }
  refresh(); cv.focus({ preventScroll: true });
};
cv.onpointermove = (e) => {
  const q = mm(e);
  if (!drag) { if (!lay) return; const d = page().photo && dividerAt(q), i = page().photo ? frameAt(q) : -1; cv.style.cursor = d ? (d.d === "h" ? "col-resize" : "row-resize") : i >= 0 ? (coll().slots[i] ? "grab" : "pointer") : "default"; if ((d && d.path + d.i) !== (hover && hover.path + hover.i)) { hover = d || null; drawStage(); } return; }
  if (drag.d) { const by = drag.d.d === "h" ? q.x - drag.q.x : q.y - drag.q.y; change("divider" + drag.d.path + drag.d.i, () => (coll().weights[drag.d.path] = moveDivider(drag.d, by))); return; }
  const c = drag.c, hold = (v, a, n) => Math.min(1 - a / n / 2, Math.max(a / n / 2, v)); change("pan" + cur + "." + drag.i, () => { const s = coll().slots[drag.i]; s.cx = hold((c.x + c.w / 2 - (q.x - drag.q.x) * drag.k) / c.iw, c.w, c.iw); s.cy = hold((c.y + c.h / 2 - (q.y - drag.q.y) * drag.k) / c.ih, c.h, c.ih); });
};
cv.onpointerup = cv.onpointercancel = () => { drag = null; lastTag = ""; };
cv.onpointerleave = () => { if (!drag && hover) { hover = null; drawStage(); } };
cv.addEventListener("wheel", (e) => { if (!page().photo || !(e.ctrlKey || e.metaKey)) return; const i = frameAt(mm(e)); if (i < 0 || !coll().slots[i]) return; e.preventDefault(); sel = i; change("zoom" + i, () => { const s = slotNow(); s.zoom = Math.min(4, Math.max(1, s.zoom * Math.exp(-e.deltaY * 0.004))); }); }, { passive: false });
cv.onkeydown = (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; const s = page().photo && slotNow(), step = 0.02, move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (!s) return;
  if (move) change("nudge" + sel, () => { s.cx = Math.min(1, Math.max(0, s.cx + move[0])); s.cy = Math.min(1, Math.max(0, s.cy + move[1])); }); else if (e.key === "+" || e.key === "=") change("zoom" + sel, () => (s.zoom = Math.min(4, s.zoom * 1.05))); else if (e.key === "-") change("zoom" + sel, () => (s.zoom = Math.max(1, s.zoom / 1.05))); else if (e.key === "Delete" || e.key === "Backspace") takeOut(); else return;
  e.preventDefault();
};
document.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) { e.preventDefault(); undo(); } });
for (const z of [$("desk"), $("drop")]) {
  z.ondragover = (e) => { e.preventDefault(); z.classList.add("over"); }; z.ondragleave = () => z.classList.remove("over");
  z.ondrop = (e) => { e.preventDefault(); z.classList.remove("over"); const id = e.dataTransfer.getData("text/x-photo"), i = z.id === "desk" && page().photo ? frameAt(mm(e)) : -1; if (id) { if (i >= 0) { sel = i; place(id, i); } } else if (e.dataTransfer.files.length) addFiles([...e.dataTransfer.files], i >= 0 ? i : undefined); };
}
document.addEventListener("dragover", (e) => e.preventDefault()); document.addEventListener("drop", (e) => e.preventDefault());

// ---- files: save, open, new, PDF ----
function download(blob, name) { const a = el("a", { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
const fileName = () => ((P.title || "Calendar") + (P.title.includes(P.startY) ? "" : " " + P.startY)).replace(/[^\p{L}\p{N} _-]+/gu, "").trim();
function saveFile() { download(pack(P, [...photos.values()]), fileName() + ".collage"); toast("Saved as a file, photos included."); }
async function openFile(f) {
  try {
    const r = await unpack(f), next = clean(r.project, nextYear), recs = []; for (const ph of r.photos) recs.push(await prepare({ ...ph, at: Date.now() + recs.length }));
    P = next; photos.clear(); await store.clearPhotos().catch(lost); for (const x of recs) { photos.set(x.id, x); store.addPhoto(bare(x)).catch(lost); } past.length = 0; cur = sel = 0; tray(); refresh(); toast("Calendar opened.");
  } catch (e) { toast(e.message || "This file could not be opened."); }
}
const dlg = $("dlg"), close = () => dlg.close();
function ask(title, text, yes, f, extra) { dlg.replaceChildren(el("h2", { textContent: title }), el("p", { textContent: text }), el("div", { className: "btns" }, el("button", { className: "btn", textContent: "Cancel", onclick: close }), ...(extra ? [extra] : []), el("button", { className: "btn primary", textContent: yes, onclick: () => { close(); f(); } }))); dlg.showModal(); }
const dirty = () => photos.size || past.length;
const script = (src) => new Promise((ok, no) => document.head.append(el("script", { src, onload: ok, onerror: () => no(new Error("A part of the PDF maker did not load. Check the connection and try again.")) })));
let profile = "danish", stop = false;
function exportDialog() {
  const r = preflight(P, photos, profile, measurer(P.letters)), opts = el("div", { className: "opts" });
  for (const [id, o] of Object.entries(PROFILES)) { if (id === "prodigi" && P.type === "poster") continue; const i = el("input", { type: "radio", name: "profile", value: id, checked: id === profile, onchange: () => { profile = id; exportDialog(); } }); opts.append(el("label", { className: "opt" }, i, el("span", {}, el("b", { textContent: o.name }), o.note))); }
  const go1 = el("button", { className: "btn primary", textContent: "Make PDF", disabled: r.findings.some((f) => f.level === "stop"), onclick: () => makePdf() });
  dlg.replaceChildren(el("h2", { textContent: "Make the PDF" }), opts, el("ul", { className: "finds" }, ...r.findings.map((f) => { const li = el("li", { className: f.level, textContent: f.text }); if (f.page) li.append(el("button", { className: "link", textContent: "Show", onclick: () => { close(); go(list().findIndex((x) => x.id === f.page)); } })); return li; })),
    el("p", { className: "facts", textContent: `${r.pages} page${r.pages > 1 ? "s" : ""}, ${r.size} after trimming, ${r.sheet} in the file` }), el("p", { className: "hint", textContent: "Colours are RGB; the print shop converts them, and bright blues and greens turn slightly duller." }), el("p"), el("div", { className: "btns" }, el("button", { className: "btn", textContent: "Cancel", onclick: close }), go1));
  if (!dlg.open) dlg.showModal(); dlg.querySelector("input:checked")?.focus();
}
async function slotJpeg(slot, w, h) { // full-size photo, cropped to its frame, at no more than 300 dots per inch and never enlarged
  const f = photos.get(slot.photo); if (!f) return null;
  const big = await createImageBitmap(f.blob, { imageOrientation: "from-image" }), c = crop(f, slot, w, h); let px = Math.min(c.w, (w / 25.4) * 300); px = Math.max(1, Math.round(Math.min(px, Math.sqrt((16e6 * w) / h))));
  const k = el("canvas", { width: px, height: Math.max(1, Math.round((px * h) / w)) }), x = k.getContext("2d"); x.fillStyle = THEMES[P.theme].bg; x.fillRect(0, 0, k.width, k.height); drawCrop(x, { img: big }, slot, c, { x: 0, y: 0, w: k.width, h: k.height }); big.close();
  const b = await new Promise((ok) => k.toBlob(ok, "image/jpeg", 0.93)); k.width = k.height = 0; if (!b) throw new Error("This browser ran out of memory for a photo."); return new Uint8Array(await b.arrayBuffer());
}
async function makePdf() {
  const bar = el("progress", { max: 1, value: 0 }), say = el("p", { textContent: "Preparing…" }); stop = false;
  dlg.replaceChildren(el("h2", { textContent: "Making the PDF" }), say, bar, el("div", { className: "btns" }, el("button", { className: "btn", textContent: "Cancel", onclick: () => { stop = true; close(); } })));
  try {
    if (!window.PDFLib) await Promise.all([script("vendor/pdf-lib.min.js?v=" + VERSION), script("vendor/fontkit.umd.min.js?v=" + VERSION)]);
    const face = async (s) => { const r = await fetch(`fonts/${P.letters}-${s}.ttf`); if (!r.ok) throw new Error("The lettering did not load. Check the connection and try again."); return r.arrayBuffer(); }, [r, b] = await Promise.all([face("r"), face("b")]), all = list(), m = measurer(P.letters);
    const bytes = await buildPdf({ lib: window.PDFLib, fontkit: window.fontkit, fonts: { r, b }, pages: all.map((pg) => layoutPage(P, pg, m, PROFILES[profile].bleed)), jpeg: (...a) => { if (stop) throw new Error("stopped"); return slotJpeg(...a); }, title: fileName(), turnLast: PROFILES[profile].turnLast, progress: (i, n) => { bar.value = i / n; say.textContent = i < n ? `Page ${i + 1} of ${n}` : "Writing the file…"; } });
    if (stop) return; const blob = new Blob([bytes], { type: "application/pdf" }); download(blob, fileName() + ".pdf");
    dlg.replaceChildren(el("h2", { textContent: "Your PDF is ready" }), el("p", { textContent: `${fileName()}.pdf, ${(blob.size / 1e6).toFixed(1)} MB, is in your downloads. Look through every page before you order, and order one copy first.` }), el("div", { className: "btns" }, el("button", { className: "btn", textContent: "Download again", onclick: () => download(blob, fileName() + ".pdf") }), el("button", { className: "btn primary", textContent: "Done", onclick: close })));
  } catch (e) { if (!stop) dlg.replaceChildren(el("h2", { textContent: "The PDF could not be made" }), el("p", { textContent: e.message }), el("div", { className: "btns" }, el("button", { className: "btn primary", textContent: "Close", onclick: close }))); }
}
dlg.addEventListener("cancel", () => (stop = true));

// ---- wiring ----
function show(t) { tab = t; for (const x of ["photos", "cal", "dates"]) { $("v-" + x).hidden = x !== t; $("t-" + x).setAttribute("aria-selected", x === t); $("t-" + x).tabIndex = x === t ? 0 : -1; } }
for (const t of ["photos", "cal", "dates"]) { $("t-" + t).onclick = () => show(t); $("t-" + t).onkeydown = (e) => { const o = ["photos", "cal", "dates"], d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = o[(o.indexOf(t) + d + 3) % 3]; show(n); $("t-" + n).focus(); } }; }
for (const g of document.querySelectorAll("[data-set]")) for (const b of g.children) b.onclick = () => change(g.dataset.set, () => { const k = g.dataset.set; if (P[k] === b.dataset.v) return; P[k] = b.dataset.v; if (k === "type") { P.format = b.dataset.v === "poster" ? "pa2" : "a4"; P.share = b.dataset.v === "poster" ? 0.4 : 0.55; cur = 0; } if (k === "arrange" && b.dataset.v === "side") P.share = Math.min(P.share, 0.5); });
$("format").onchange = (e) => change("format", () => (P.format = e.target.value)); for (const k of ["lang", "holidays"]) $(k).onchange = (e) => change(k, () => (P[k] = e.target.value));
$("startM").onchange = (e) => change("m", () => (P.startM = +e.target.value)); $("startY").oninput = (e) => { const y = +e.target.value; if (Number.isInteger(y) && y >= 1900 && y <= 2200) change("y", () => (P.startY = y)); }; $("startY").onblur = refresh;
for (const k of ["title", "subtitle"]) $(k).oninput = (e) => change(k, () => (P[k] = e.target.value)); $("caption").oninput = (e) => change("cap" + cur, () => (coll().caption = e.target.value));
for (const k of ["weekNos", "overview", "edge"]) $(k).onchange = (e) => change(k, () => (P[k] = e.target.checked));
$("share").oninput = (e) => change("share", () => (P.share = e.target.value / 100)); $("gap").oninput = (e) => change("gap", () => (P.gap = +e.target.value));
for (const [id, t] of Object.entries(THEMES)) { const i = el("i", { textContent: "12" }); i.style.cssText = `background:${t.bg};color:${t.accent}`; const b = el("button", { className: "sw", onclick: () => change("theme", () => (P.theme = id)) }, i, t.name); b.dataset.v = id; $("themes").append(b); }
for (const id of ["startM", "ev-month"]) names("en").months.forEach((n, i) => $(id).append(el("option", { value: i, textContent: n })));
for (const b of $("ev-kind").children) b.onclick = () => setKind(b.dataset.v); setKind("birthday");
$("ev-form").onsubmit = (e) => { e.preventDefault(); const v = cleanEvent({ name: $("ev-name").value, day: +$("ev-day").value, month: +$("ev-month").value, year: $("ev-year").value ? +$("ev-year").value : null, kind }); if (!v) { toast("That date does not exist. Check the day, month and year."); return; } change("ev", () => P.events.push(v)); lastTag = ""; $("ev-name").value = $("ev-day").value = $("ev-year").value = ""; $("ev-name").focus(); };
$("ev-paste").onclick = () => { const r = parseDates($("ev-list").value); change("ev", () => P.events.push(...r.good)); lastTag = ""; $("ev-list").value = r.bad.join("\n"); toast(`${r.good.length} date${r.good.length === 1 ? "" : "s"} added.` + (r.bad.length ? ` Could not read ${r.bad.length} line${r.bad.length === 1 ? "" : "s"}, left in the box.` : "")); };
$("files").onchange = (e) => { const f = [...e.target.files]; e.target.value = ""; addFiles(f); }; $("fill-date").onclick = () => fillAll(true); $("fill-order").onclick = () => fillAll(false);
$("sample").onclick = async (e) => { e.target.disabled = true; const { samplePicture } = await import("./src/sample.js?v=0.1.0"), n = list().filter((p) => p.photo && p.kind !== "back").reduce((s, p) => s + template(P.collages[p.photo].tpl).n, 0), made = []; for (let i = 0; i < n; i++) { $("photo-hint").textContent = `Drawing picture ${i + 1} of ${n}…`; const s = await samplePicture(i); made.push({ name: s.name, size: s.blob.size, blob: s.blob, date: s.date }); } await addFiles(made); fillAll(true); e.target.disabled = false; };
$("prev").onclick = () => go(cur - 1); $("next").onclick = () => go(cur + 1); $("undo").onclick = undo; $("save").onclick = saveFile; $("export").onclick = exportDialog;
$("open").onclick = () => (dirty() ? ask("Open another calendar?", "It replaces the one you are working on.", "Choose file", () => $("open-file").click(), el("button", { className: "btn", textContent: "Save this one first", onclick: () => { close(); saveFile(); } })) : $("open-file").click()); $("open-file").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) openFile(f); };
$("new").onclick = () => ask("Start a new calendar?", "Your pages and photos are removed from this browser. Your dates are kept.", "Start new", () => { const ev = P.events; P = blank(nextYear); P.events = ev; photos.clear(); store.clearPhotos().catch(lost); past.length = 0; cur = sel = 0; tray(); refresh(); }, el("button", { className: "btn", textContent: "Save this one first", onclick: () => { close(); saveFile(); } }));
new ResizeObserver(() => lay && drawStage()).observe($("desk")); addEventListener("resize", () => lay && drawStage());

show("photos");
await loadFonts();
try { const [s, all] = await Promise.all([store.load(), store.photos()]); if (s) P = clean(s, nextYear); all.sort((a, b) => (a.at || 0) - (b.at || 0)); refresh(); let n = 0; for (const r of all) { $("photo-hint").textContent = `Opening photo ${++n} of ${all.length}…`; try { photos.set(r.id, await prepare(r)); } catch { /* unreadable: leave its frame empty */ } } } catch { lost(); }
tray(); refresh(); document.documentElement.dataset.ready = "1";
