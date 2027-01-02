// Collage Calendar — the page.
import { FORMATS, THEMES, size, pages, blank, clean, cleanEvent, parseDates, fill } from "./src/project.js?v=0.5.0";
import { TEMPLATES, template, split, moveDivider, crop } from "./src/collage.js?v=0.5.0";
import { isFree, live, MAXFREE, toFree, scatter, freeSlot, hitFree, turn as turned, angle, hitText, textPlace } from "./src/place.js?v=0.5.0";
import { names } from "./src/dates.js?v=0.5.0";
import { layoutPage } from "./src/layout.js?v=0.5.0";
import { loadFonts, measurer, drawPage, drawCrop, paint } from "./src/draw.js?v=0.5.0";
import { SIZES, OUTPUTS, MAX, blankStudio, addCollage, dropCollage, resolutions, usual, focus, addAll, pickOne, untouched, resolutionLike } from "./src/studio.js?v=0.5.0";
import { jpegDpi, pngDpi, zip } from "./src/picture.js?v=0.5.0";
import { PROFILES, preflight, minDpi, onScreen } from "./src/check.js?v=0.5.0";
import { COUNTRIES, proposal, shown, holidayName, guessCountry } from "./src/holidays.js?v=0.5.0";
import { LANGS, t, tn, setLang, getLang, chooseLang, known } from "./src/i18n.js?v=0.5.0";
import { takenOn } from "./src/exif.js?v=0.5.0";
import { store, pack, unpack } from "./src/store.js?v=0.5.0";
import { buildPdf } from "./src/pdf.js?v=0.5.0";
var VERSION = "0.5.0";

const $ = (id) => document.getElementById(id), el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const today = new Date(), nextYear = today.getMonth() > 2 ? today.getFullYear() + 1 : today.getFullYear();
const LANG_KEY = "collage-calendar-language"; let savedLang; try { savedLang = localStorage.getItem(LANG_KEY); } catch { /* storage is off */ }
setLang(chooseLang(navigator.languages, savedLang));
const fresh = () => blank(nextYear, 0, getLang(), guessCountry(Intl.DateTimeFormat().resolvedOptions().timeZone));
let onText = false, cropping = false; // the text of the selected photo is selected; the photo is moved inside its edge
let P = fresh(), cur = 0, sel = 0, tab = "photos", lay = null, scale = 1, hover = null, kind = "birthday";
let photos = new Map(), past = []; let lastTag = "", lastAt = 0, stored = true;
$("ver").textContent = "v" + VERSION;
// Two sections, each with its own project, photos and undo: the calendar, and collages on their own.
const KEYS = { calendar: "project", collages: "collages" }, tabsOf = { calendar: ["photos", "cal", "dates"], collages: ["photos", "col"] };
let mod = "calendar", busy = 0; const rest = { collages: { P: blankStudio(), photos: new Map(), past: [], cur: 0, sel: 0, tab: "photos" } };
const studio = () => mod === "collages";
// Each collage has its own size and look: view() is the project as one page sees it, look() is where its settings are kept.
const view = (pg = page()) => (studio() ? focus(P, pg.photo) : P), look = () => (studio() ? coll().look : P);
function enter(next) {
  if (next === mod || busy) return; clearTimeout(saveTimer); store.save(KEYS[mod], P).catch(lost); rest[mod] = { P, photos, past, cur, sel, tab };
  ({ P, photos, past, cur, sel, tab } = rest[next]); mod = next; lastTag = ""; hover = drag = null; $("toast").hidden = true; onText = false; $("strip").replaceChildren(); $("docs").replaceChildren(); show(tab); tray(); refresh();
}
const other = () => (studio() ? "calendar" : "collages");
function sections() { for (const m of Object.keys(KEYS)) { if (m === mod) $("m-" + m).setAttribute("aria-current", "page"); else $("m-" + m).removeAttribute("aria-current"); } for (const v of ["photos", "col", "cal", "dates"]) $("t-" + v).hidden = !tabsOf[mod].includes(v); }
const follow = () => { const m = location.hash === "#collages" ? "collages" : "calendar"; if (busy) { wanted = m; history.replaceState(null, "", "#" + mod); } else enter(m); };
let wanted = null; // a section asked for while photos were being read: shown when that is done
function free() { busy--; if (!busy && wanted) { const m = wanted; wanted = null; enter(m); history.replaceState(null, "", "#" + mod); } }

// ---- changes, undo, saving ----
function change(tag, f) {
  const before = JSON.stringify(P), now = Date.now(); f(P);
  if (JSON.stringify(P) === before) return;
  if (tag !== lastTag || now - lastAt > 900) { past.push(before); if (past.length > 100) past.shift(); }
  lastTag = tag; lastAt = now; refresh();
}
function undo() {
  if (!past.length) return; const was = P; P = JSON.parse(past.pop()); lastTag = "";
  if (studio()) { const id = P.order.find((k) => JSON.stringify(P.collages[k]) !== JSON.stringify(was.collages[k])) || was.order[cur]; cur = Math.max(0, P.order.indexOf(id)); } // show the collage that changed
  refresh();
}
let saveTimer; const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => store.save(KEYS[mod], P).catch(lost), 400); };
function lost() { if (stored) toast(t("This browser is not keeping your work. Use Save to keep a file before you close the page.")); stored = false; }
let toastTimer; function toast(text, action, f) { const b = $("toast"); b.replaceChildren(text); if (action) b.append(el("button", { className: "link", textContent: action, onclick: () => { b.hidden = true; f(); } })); b.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (b.hidden = true), action ? 7000 : 4000); }

// ---- drawing ----
const list = () => pages(P), page = () => list()[cur], coll = () => P.collages[page().photo];
const picture = (slot) => photos.get(slot.photo), cropOf = (slot, w, h) => { const f = photos.get(slot.photo); return f && crop(f, slot, w, h); };
function pageName(pg, short) {
  if (pg.kind === "collage") return P.collages[pg.photo].name || t("Collage {0}", pg.n);
  if (pg.m === undefined) return t({ cover: "Cover", back: "Back", overview: "Year", poster: "Poster" }[pg.kind]);
  const n = names(getLang()).months[pg.m], s = short ? n.slice(0, 3) : n + " " + pg.y; return pg.kind !== "photo" ? s : short ? s + " ▣" : t("{0}, photos", s);
}
function drawStage() {
  const c = $("page"), desk = $("desk"), v = view(), s = size(v), room = desk.clientWidth - 2 * parseFloat(getComputedStyle(desk).paddingLeft), dpr = Math.min(3, devicePixelRatio || 1);
  scale = Math.min(room / s.w, Math.max(320, innerHeight * 0.66) / s.h); c.width = Math.round(s.w * scale * dpr); c.height = Math.round(s.h * scale * dpr); c.style.width = s.w * scale + "px"; c.style.height = s.h * scale + "px";
  const x = c.getContext("2d"); lay = layoutPage(P, page(), measurer(v.letters), 3); drawPage(x, lay, v.letters, scale * dpr, picture, cropOf);
  x.save(); x.scale(scale * dpr, scale * dpr); const px = 1 / scale;
  if (P.type === "wall") { x.fillStyle = "rgba(8,36,68,.55)"; const n = Math.floor((s.w - 16) / 8.5), x0 = (s.w - (n - 1) * 8.5) / 2; for (let i = 0; i < n; i++) { x.beginPath(); x.arc(x0 + i * 8.5, 5.5, 1.5, 0, 7); x.fill(); } }
  const f = lay.frames[sel], free = page().photo && isFree(coll());
  if (free) { if (f) drawHandles(x, f, px); else { x.setLineDash([6 * px, 6 * px]); x.strokeStyle = "#8aa3b8"; x.lineWidth = 1.5 * px; const q = inside(lay.room, s, 10 * px); x.strokeRect(q.x, q.y, q.w, q.h); x.setLineDash([]); } }
  else if (f) { x.lineWidth = 3 * px; x.strokeStyle = "#04202b"; const q = inside(f, s, 1.5 * px); x.strokeRect(q.x, q.y, q.w, q.h); x.strokeStyle = "#ffcf4a"; x.lineWidth = 2 * px; x.strokeRect(q.x, q.y, q.w, q.h); }
  if (f && f.text && onText) { const k = f.text, d = 3 * px; x.save(); x.translate(k.cx, k.cy); x.rotate((k.a * Math.PI) / 180); for (const [c2, w] of [["#04202b", 4], ["#ffcf4a", 2]]) { x.strokeStyle = c2; x.lineWidth = w * px; x.setLineDash([5 * px, 4 * px]); x.strokeRect(-k.w / 2 - d, -k.h / 2 - d, k.w + 2 * d, k.h + 2 * d); } x.restore(); }
  for (const d of lay.dividers) { const on = hover && hover.path === d.path && hover.i === d.i, a = d.d === "h" ? [d.x + d.gap / 2, d.y + d.len / 2] : [d.x + d.len / 2, d.y + d.gap / 2]; x.fillStyle = on ? "#ffcf4a" : "rgba(255,255,255,.9)"; x.strokeStyle = "rgba(4,32,43,.7)"; x.lineWidth = px; x.beginPath(); const [w, h] = d.d === "h" ? [5 * px, 26 * px] : [26 * px, 5 * px]; x.roundRect(a[0] - w / 2, a[1] - h / 2, w, h, 2.5 * px); x.fill(); x.stroke(); }
  x.restore(); c.classList.toggle("hold", !!(f && coll().slots[sel])); c.setAttribute("aria-label", free ? t("{0}, free collage of {1} photos, photo {2} selected. Arrow keys move it, plus and minus resize it, comma and full stop turn it.", pageName(page()), lay.frames.length, Math.min(sel + 1, lay.frames.length)) : lay.frames.length ? t("{0}, {1} photo frames, frame {2} selected. Arrow keys move the photo, plus and minus zoom.", pageName(page()), lay.frames.length, sel + 1) : pageName(page()));
}
// Where the handles of a free photo are, in mm: four corners and a knob to turn it, moved to the other side if off the page.
function handles(f) {
  const o = f.outer, at = (x, y) => turned(x, y, f.cx, f.cy, f.a), mid = o.x + o.w / 2, far = 26 / scale, s = size(view()), ok = (p) => p.x > 6 / scale && p.y > 6 / scale && p.x < s.w - 6 / scale && p.y < s.h - 6 / scale;
  const top = at(mid, o.y - far), low = at(mid, o.y + o.h + far), up = ok(top) || !ok(low);
  return { corners: [at(o.x, o.y), at(o.x + o.w, o.y), at(o.x + o.w, o.y + o.h), at(o.x, o.y + o.h)], knob: up ? top : low, root: up ? at(mid, o.y) : at(mid, o.y + o.h) };
}
function drawHandles(x, f, px) {
  const h = handles(f), path = () => { x.beginPath(); h.corners.forEach((p, i) => (i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y))); x.closePath(); x.moveTo(h.root.x, h.root.y); x.lineTo(h.knob.x, h.knob.y); x.stroke(); };
  x.strokeStyle = "#04202b"; x.lineWidth = 3.5 * px; path(); x.strokeStyle = "#ffcf4a"; x.lineWidth = 2 * px; path(); x.fillStyle = "#ffcf4a"; x.strokeStyle = "#04202b"; x.lineWidth = 1.2 * px;
  for (const p of h.corners) { x.beginPath(); x.rect(p.x - 5 * px, p.y - 5 * px, 10 * px, 10 * px); x.fill(); x.stroke(); } x.beginPath(); x.arc(h.knob.x, h.knob.y, 7 * px, 0, 7); x.fill(); x.stroke();
}
const inside = (f, s, p) => { const x = Math.max(f.x, 0) + p, y = Math.max(f.y, 0) + p; return { x, y, w: Math.min(f.x + f.w, s.w) - p - x, h: Math.min(f.y + f.h, s.h) - p - y }; };
let stripTimer; function stripSoon() { clearTimeout(stripTimer); stripTimer = setTimeout(drawStrip, 120); }
function drawStrip() {
  const dpr = Math.min(2, devicePixelRatio || 1), all = list(), box = $("strip");
  while (box.children.length > all.length) box.lastChild.remove();
  all.forEach((pg, i) => {
    let b = box.children[i]; if (!b) { b = el("button", {}, el("canvas"), el("span")); b.onclick = () => go(i); box.append(b); }
    const v = view(pg), s = size(v), k = Math.min(104 / s.h, 130 / s.w), c = b.firstChild; c.width = s.w * k * dpr; c.height = s.h * k * dpr; c.style.width = s.w * k + "px"; c.style.height = s.h * k + "px";
    drawPage(c.getContext("2d"), layoutPage(P, pg, measurer(v.letters), 3), v.letters, k * dpr, picture, cropOf); b.lastChild.textContent = pageName(pg, true); b.setAttribute("aria-current", i === cur); b.title = pageName(pg);
  });
}
// The open collages, as tabs. A double click on a name, or Rename, changes it.
let naming = false;
function tabsNow() {
  const box = $("docs"), all = list(); $("docs-row").hidden = $("col-row").hidden = !studio(); $("pager").hidden = studio(); $("strip").hidden = studio() && all.length < 2; if (!studio() || naming) return;
  while (box.children.length > all.length) box.lastChild.remove();
  all.forEach((pg, i) => {
    let b = box.children[i]; if (!b) { b = el("button", { type: "button", onclick: () => i !== cur && go(i), ondblclick: () => rename(i), onkeydown: (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); go(cur + d); box.children[cur].focus(); } else if (e.key === "F2") rename(i); } }); b.setAttribute("role", "tab"); b.setAttribute("aria-controls", "desk"); box.append(b); }
    const n = pageName(pg); if (b.textContent !== n) b.textContent = n; b.title = n; b.setAttribute("aria-selected", i === cur); b.tabIndex = i === cur ? 0 : -1;
  });
}
function rename(i = cur) {
  if (naming) return; if (i !== cur) go(i); const b = $("docs").children[i], c = coll(), was = pageName(page()), f = el("input", { type: "text", maxLength: 60, value: was, className: "rename" }); f.setAttribute("aria-label", t("Name of the collage")); f.style.width = Math.max(140, b.offsetWidth + 30) + "px";
  const end = (keep, back) => { if (!naming) return; naming = false; const v = f.value.replace(/\s+/g, " ").trim(); f.replaceWith(b); if (keep && v !== was) change("name", () => (c.name = v)); lastTag = ""; refresh(); if (back) b.focus(); };
  f.onkeydown = (e) => { if (e.key === "Enter") end(true, true); else if (e.key === "Escape") end(false, true); }; f.onblur = () => end(true); naming = true; b.replaceWith(f); f.focus(); f.select();
}
function go(i) { const n = list().length; cur = (i + n) % n; sel = 0; onText = cropping = false; lastTag = ""; refresh(); const d = $("docs").children[cur]; if (d) d.parentNode.scrollLeft = d.offsetLeft - d.parentNode.offsetLeft - 40; const b = $("strip").children[cur]; if (b) { const s = $("strip"); s.scrollTo({ left: b.offsetLeft - s.offsetLeft - s.clientWidth / 2, behavior: "smooth" }); } }

// ---- controls follow the project ----
const set = (id, v) => { const e = $(id); if (document.activeElement !== e || e.type !== "text") e.value = v; };
function refresh() {
  cur = Math.min(cur, list().length - 1); const pg = page(), poster = P.type === "poster";
  sel = pg.photo ? Math.max(0, Math.min(sel, (isFree(coll()) ? coll().slots.length : template(coll().tpl).n) - 1)) : 0;
  drawStage(); stripSoon(); saveSoon();
  tabsNow(); $("where").textContent = studio() ? "" : pageName(pg); $("undo").disabled = !past.length; $("prev").disabled = $("next").disabled = list().length < 2;
  sections(); const act = t(studio() ? "Export" : "Make PDF"); if ($("export").textContent !== act) $("export").textContent = act; const anew = t(studio() ? "Start over" : "New"); if ($("new").textContent !== anew) $("new").textContent = anew; $("fill-date").hidden = studio();
  for (const g of document.querySelectorAll("[data-set]")) for (const b of g.children) b.setAttribute("aria-pressed", look()[g.dataset.set] === b.dataset.v);
  if (studio()) { studioControls(); tools(); $("tools").hidden = false; $("cap-row").hidden = true; usage(); return; }
  $("format").replaceChildren(...Object.entries(FORMATS).filter(([, f]) => f.for === P.type).map(([id, f]) => el("option", { value: id, textContent: t(f.name, f.cm), selected: id === P.format })));
  const square = FORMATS[P.format].w === FORMATS[P.format].h; $("orient").hidden = square;
  set("startM", P.startM); if (document.activeElement !== $("startY")) $("startY").value = P.startY; set("title", P.title); $("title").placeholder = P.startM ? `${P.startY}–${String(P.startY + 1).slice(2)}` : String(P.startY); set("subtitle", P.subtitle); set("lang", P.lang); holidays();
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
  box.replaceChildren(...TEMPLATES.map((T) => {
    const W = 44, H = 34, w = Math.min(W, H * k), h = w / k, r = split(T.t, { x: (W - w) / 2, y: (H - h) / 2, w, h }, 2).frames;
    const b = el("button", { title: tn(T.n, "{0} photo", "{0} photos") }); b.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${r.map((f) => `<rect x="${f.x.toFixed(1)}" y="${f.y.toFixed(1)}" width="${f.w.toFixed(1)}" height="${f.h.toFixed(1)}" rx="1"/>`).join("")}</svg>`;
    b.setAttribute("aria-label", t("{0}, layout {1}", b.title, T.id)); b.setAttribute("aria-pressed", T.id === c.tpl); b.dataset.tpl = T.id;
    b.onclick = () => { change("tpl", () => { c.tpl = T.id; c.weights = {}; const kept = c.slots.filter(Boolean); c.slots = kept; }); }; return b;
  }));
  const free = isFree(c), n = lay.frames.length, slot = c.slots[sel], ph = slot && photos.get(slot.photo), press = (id, v) => { for (const b of $(id).children) b.setAttribute("aria-pressed", b.dataset.v === String(v)); };
  press("mode", c.mode); press("style", c.style); press("text-at", c.textAt); $("text-box").checked = c.textBox; box.hidden = free; $("free-set").hidden = !free; $("scatter").disabled = $("straight").disabled = !n; $("text-set").hidden = !live(c).some((s) => s && s.text); $("text-size").value = c.textSize; $("text-size-v").textContent = Math.round(c.textSize * 100) + "%";
  const W = $("which"); W.hidden = n < 2; while (W.children.length > n) W.lastChild.remove(); while (W.children.length < n) { const i = W.children.length, b = el("button", { textContent: i + 1, onclick: () => { select(i); refresh(); } }); W.append(b); }
  [...W.children].forEach((b, i) => { b.setAttribute("aria-pressed", i === sel); b.setAttribute("aria-label", t(free ? "Photo {0}" : "Frame {0}", i + 1)); });
  $("photo-set").hidden = !ph; $("frame-hint").hidden = !!ph; $("frame-hint").textContent = ""; for (const e of document.querySelectorAll(".free-only")) e.hidden = !free;
  if (!ph) { $("frame-hint").textContent = t(free ? (photos.size ? "Click photos in the tray to add them, or drag them here." : "Add photos first, then click them to place them.") : photos.size ? "This frame is empty. Pick a photo from the tray, or drag one here." : "Add photos first, then click a frame and pick a photo for it."); return; }
  const f = lay.frames[sel], dpi = Math.round(crop(ph, slot, f.w, f.h).dpi), soft = dpi < minDpi(view()), own = ownShape(ph, slot);
  set("photo-text", slot.text || ""); $("text-one").hidden = !slot.text; $("text-angle").value = slot.ta || 0; $("text-angle-v").textContent = Math.round(slot.ta || 0) + "°"; $("text-back").hidden = typeof slot.tx !== "number"; $("text-same").hidden = live(c).every((s) => !s || !s.text || s === slot || s.tc === slot.tc);
  for (const b of $("ink-dots").children) b.setAttribute("aria-pressed", b.dataset.v === (slot.tc || "")); $("ink").value = slot.tc || "#1a1a1a";
  $("zoom").value = slot.zoom; $("zoom-v").textContent = slot.zoom.toFixed(2) + "×"; $("crop").setAttribute("aria-pressed", cropping); $("crop").classList.toggle("on", cropping);
  if (free) { $("angle").value = slot.a; $("angle-v").textContent = Math.round(slot.a * 10) / 10 + "°"; $("big").value = slot.s * 100; $("big-v").textContent = Math.round(slot.s * 100) + "%"; for (const b of $("shape").children) b.setAttribute("aria-pressed", Math.abs(slot.r - (b.dataset.v === "own" ? own : +b.dataset.v)) < 0.005); $("behind").disabled = sel === 0; $("front").disabled = sel === n - 1; }
  $("text-warn").hidden = !(f.covered || f.off || f.faint); $("text-warn").textContent = f.covered ? t("This text is partly under another photo. Move one of them, or bring this photo to the front.") : f.off ? t("This text reaches the edge and may be cut off. Move it inwards.") : f.faint ? t("This colour is hard to see on its background.") : "";
  $("dpi").className = "hint" + (soft ? " soft" : ""); $("dpi").textContent = onScreen(view()) ? t(soft ? "This photo is enlarged and will look soft. Zoom out, make the frame smaller or use a larger photo." : "Sharp enough for the screen.") : t(soft ? "{0} dots per inch: this will look soft in print. Zoom out, make the frame smaller or use a larger photo." : "{0} dots per inch: sharp enough to print.", Math.min(dpi, 999));
}
const textNow = () => lay.frames[sel] && lay.frames[sel].text;
// Loosen the selected text from its usual place; it stays where it is until moved.
function loosen(s) { const f = lay.frames[sel], k = f && f.text; if (typeof s.tx === "number" || !k) return; Object.assign(s, textPlace(f, k.cx, k.cy), { ta: 0 }); }
const select = (i) => { if (i !== sel) onText = cropping = false; sel = i; };
const ownShape = (ph, s) => { const q = ph.w / ph.h; return Math.min(5, Math.max(0.2, s.rot % 2 ? 1 / q : q)); };
const slotNow = () => coll().slots[sel];
const takeOut = () => change("out", () => { const c = coll(); if (isFree(c)) c.slots.splice(sel, 1); else c.slots[sel] = null; });
// Add a photo to a free collage, on top, around a place given as parts of the area.
function addFree(f, x = 0.35 + Math.random() * 0.3, y = 0.35 + Math.random() * 0.3) { const s = coll().slots; if (s.length >= MAXFREE) { toast(t("A free collage holds at most {0} photos.", MAXFREE)); return; } change("place", () => s.push(freeSlot(f, x, y))); select(coll().slots.length - 1); lastTag = ""; refresh(); }
function place(id, i = sel) { change("place", () => { const s = coll().slots; while (s.length <= i) s.push(null); s[i] = { photo: id, zoom: 1, cx: 0.5, cy: 0.5, rot: 0 }; }); }
function pick(id) {
  if (!page().photo) { toast(t("This page has no photos. Choose another page first.")); return; }
  if (isFree(coll())) { addFree(photos.get(id)); return; }
  const s = coll().slots, n = template(coll().tpl).n; let i = sel;
  if (s[i]) { const e = Array.from({ length: n }, (_, k) => k).find((k) => !s[k]); if (e !== undefined) i = e; }
  place(id, i); const e = Array.from({ length: n }, (_, k) => k).find((k) => !coll().slots[k]); if (e !== undefined) { sel = e; refresh(); } else { sel = i; refresh(); }
}

// ---- photos ----
async function prepare(rec) { // upright size, and a smaller copy for the screen
  const big = await createImageBitmap(rec.blob, { imageOrientation: "from-image" }), k = Math.min(1, 1200 / Math.max(big.width, big.height)), c = el("canvas", { width: Math.max(1, Math.round(big.width * k)), height: Math.max(1, Math.round(big.height * k)) });
  const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(big, 0, 0, c.width, c.height); rec.w = big.width; rec.h = big.height; rec.img = c;
  const th = el("canvas", { width: 180, height: 180 }), m = Math.min(c.width, c.height); th.getContext("2d").drawImage(c, (c.width - m) / 2, (c.height - m) / 2, m, m, 0, 0, 180, 180); rec.thumb = th.toDataURL("image/jpeg", 0.8);
  if (!/^image\/(jpeg|png|webp|avif|gif)$/.test(rec.blob.type)) { const f = el("canvas", { width: big.width, height: big.height }); f.getContext("2d").drawImage(big, 0, 0); rec.blob = await new Promise((ok) => f.toBlob(ok, "image/jpeg", 0.95)); }
  big.close(); return rec;
}
const bare = ({ id, name, size, blob, w, h, date, at }) => ({ id, name, size, blob, w, h, date, at, in: mod });
async function addFiles(files, into) { busy++; try { return await readFiles(files, into); } finally { free(); } }
async function readFiles(files, into) {
  const bad = [], added = []; let n = 0;
  for (const f of files) {
    $("photo-hint").textContent = t("Reading photo {0} of {1}…", ++n, files.length);
    if ([...photos.values()].some((p) => p.name === f.name && p.size === f.size)) continue;
    try {
      const rec = await prepare({ id: crypto.randomUUID(), name: f.name, size: f.size, blob: f.blob || f, date: f.date || takenOn(await (f.blob || f).slice(0, 262144).arrayBuffer()), at: Date.now() + n });
      photos.set(rec.id, rec); added.push(rec); store.addPhoto(bare(rec)).catch(lost);
    } catch { bad.push(f); }
    if (n % 6 === 0) tray();
  }
  tray(); if (typeof into === "function") into(added); else if (into !== undefined && added[0]) place(added[0].id, into); else refresh();
  if (bad.length) { const heic = bad.some((f) => /\.hei[cf]$/i.test(f.name)); toast(tn(bad.length, "{0} file could not be read.", "{0} files could not be read.") + (heic ? " " + t("iPhone HEIC photos open in Safari only; in other browsers, export them as JPEG first.") : "")); }
  return added;
}
function tray() {
  $("tray").replaceChildren(...[...photos.values()].map((f) => {
    const b = el("button", { title: f.date ? t("{0}, taken {1}", f.name, f.date) : f.name, onclick: () => pick(f.id) }, el("img", { src: f.thumb, alt: f.name, draggable: true })), d = el("div", { className: "ph" }, b, el("span", { className: "used" }), el("button", { className: "x", textContent: "×", ariaLabel: t("Remove {0}", f.name), onclick: () => drop(f) }));
    d.dataset.id = f.id; b.firstChild.ondragstart = (e) => { e.dataTransfer.setData("text/x-photo", f.id); e.dataTransfer.effectAllowed = "copy"; }; return d;
  })); usage();
}
function usage() {
  const n = {}; for (const pg of list()) if (pg.photo) live(P.collages[pg.photo]).forEach((s) => s && (n[s.photo] = (n[s.photo] || 0) + 1));
  for (const d of $("tray").children) { const u = d.querySelector(".used"), k = n[d.dataset.id] || 0; u.hidden = !k; u.textContent = k > 1 ? k + "×" : "✓"; }
  let holes = 0; for (const pg of list()) if (pg.photo && pg.kind !== "back") { const c = P.collages[pg.photo]; if (isFree(c)) continue; for (let i = 0; i < template(c.tpl).n; i++) if (!c.slots[i] || !photos.has(c.slots[i].photo)) holes++; }
  $("photo-hint").textContent = photos.size ? tn(photos.size, "{0} photo, {1} in use.", "{0} photos, {1} in use.", Object.keys(n).length) + " " + (holes ? tn(holes, "{0} empty frame.", "{0} empty frames.") : t("Every frame is filled.")) : "";
  $("fill-date").disabled = $("fill-order").disabled = !photos.size || !(holes || (page().photo && isFree(coll()) && Object.keys(n).length < photos.size)); $("sample").hidden = photos.size > 0; const n2 = rest[other()].photos.size; $("bring").hidden = photos.size > 0 || !n2; $("bring").textContent = studio() ? tn(n2, "Use the calendar's photo", "Use the calendar's {0} photos") : tn(n2, "Use the photo from Collages", "Use the {0} photos from Collages");
}
function drop(f) { const used = Object.values(P.collages).some((c) => c.slots.some((s) => s && s.photo === f.id)); change("drop", () => { for (const c of Object.values(P.collages)) c.slots = isFree(c) ? c.slots.filter((s) => s.photo !== f.id) : c.slots.map((s) => (s && s.photo === f.id ? null : s)); });
  photos.delete(f.id); store.dropPhoto(f.id).catch(lost); tray(); toast(t(used ? "Photo removed here and from its pages." : "Photo removed."), t("Put it back"), () => { photos.set(f.id, f); store.addPhoto(bare(f)).catch(lost); if (used) undo(); tray(); refresh(); }); }
const fillAll = (byDate) => { let n = 0; change("fill", () => {
  n = fill(P, [...photos.values()], byDate); if (!page().photo || !isFree(coll())) return;
  // the free collage on screen takes up to twelve of the photos nobody uses, those of its own month first
  const c = coll(), used = new Set(Object.values(P.collages).flatMap(live).filter(Boolean).map((s) => s.photo)), m = page().m, mine = (f) => (byDate && m !== undefined && f.date && +f.date.slice(5, 7) - 1 === m ? 0 : 1);
  const more = [...photos.values()].filter((f) => !used.has(f.id)).sort((a, b) => mine(a) - mine(b)).slice(0, Math.max(0, 12 - c.slots.length)); if (!more.length) return;
  for (const f of more) c.slots.push(freeSlot(f, 0.5, 0.5)); scatter(c, lay.room); n += more.length;
}); toast(n ? tn(n, "{0} photo placed.", "{0} photos placed.") : t("Every photo is already in use. Add more, or click one to use it again."), n ? t("Undo") : "", undo); };

// ---- dates ----
const KIND = { birthday: "Add the year of birth and the age is printed too.", yearly: "Comes back every year, such as an anniversary.", once: "Happens once. Give the year." };
function events() {
  const mo = names(getLang()).months, o = P.events.map((e, i) => ({ e, i })).sort((a, b) => a.e.month - b.e.month || a.e.day - b.e.day);
  $("events").replaceChildren(...o.map(({ e, i }) => { const li = el("li", {}, el("span", { textContent: e.day + " " + mo[e.month].slice(0, 3) }), el("span", { textContent: e.name }), el("button", { className: "x", textContent: "×", ariaLabel: t("Remove {0}", e.name), onclick: () => change("ev", () => P.events.splice(i, 1)) })); if (e.year) li.children[1].append(el("small", { textContent: e.kind === "birthday" ? t("born {0}", e.year) : e.year })); return li; }));
}
function setKind(k) { kind = k; for (const b of $("ev-kind").children) b.setAttribute("aria-pressed", b.dataset.v === k); $("ev-hint").textContent = t(KIND[k]); $("ev-year").required = k === "once"; }

// ---- holidays: proposed by country, ticked by the user ----
const openGroups = new Set(["holidays"]);
function holidays() {
  const ui = getLang(), region = new Intl.DisplayNames([ui], { type: "region" }), label = (c) => (c === "gb" ? t("England and Wales") : region.of(c.toUpperCase())), at = new Intl.DateTimeFormat(ui, { day: "numeric", month: "short", timeZone: "UTC" });
  const all = Object.keys(COUNTRIES).map((c) => [c, label(c)]).sort((a, b) => a[1].localeCompare(b[1], ui));
  $("country").replaceChildren(...all.map(([c, n]) => el("option", { value: c, textContent: n })), el("option", { value: "none", textContent: t("No holidays") })); $("country").value = P.country;
  const C = COUNTRIES[P.country]; $("country-note").textContent = C ? [C.note ? t(C.note) : "", t("Laws change. Check the official list for your year before you print many.")].filter(Boolean).join(" ") : ""; if (!C) { $("hol").replaceChildren(); return; }
  const focus = document.activeElement?.dataset?.mark, rows = proposal(P.country, P.startY, P.startM), group = (id, title, list) => {
    const n = list.filter((r) => shown(r, P.marks)).length, every = (on) => change("marks", () => { for (const r of list) P.marks[r.id] = on; });
    const d = el("details", { open: openGroups.has(id) }, el("summary", {}, t(title) + " ", el("span", { className: "count", textContent: t("{0} of {1}", n, list.length) })),
      el("div", { className: "btns" }, el("button", { type: "button", className: "link", textContent: t("Tick all"), onclick: () => every(true) }), el("button", { type: "button", className: "link", textContent: t("Untick all"), onclick: () => every(false) })),
      el("div", { className: "marks" }, ...list.map((r) => { const box = el("input", { type: "checkbox", checked: shown(r, P.marks), onchange: (e) => change("marks", () => (P.marks[r.id] = e.target.checked)) }); box.dataset.mark = r.id; return el("label", { className: "c" }, box, el("span", { className: "when", textContent: r.dates.map((x) => at.format(Date.UTC(x.y, x.m, x.d))).join(", ") }), el("span", { textContent: holidayName(r.id, P.lang) })); })));
    d.ontoggle = () => (d.open ? openGroups.add(id) : openGroups.delete(id)); d.id = "g-" + id; return d;
  };
  $("hol").replaceChildren(group("holidays", "Public holidays", rows.filter((r) => r.level === 2)), group("more", "More days worth marking", rows.filter((r) => r.level < 2)));
  if (focus) $("hol").querySelector(`[data-mark="${focus}"]`)?.focus({ preventScroll: true });
}
// Examples of personal dates: a press fills in the form, and the day is left to the user.
const EXAMPLES = [["Anna", "birthday"], ["Wedding anniversary", "yearly"], ["The day we moved in", "yearly"], ["The dog's birthday", "birthday"], ["Family gathering", "once"], ["First day of school", "once"], ["Graduation", "once"], ["Summer holiday begins", "once"], ["Car inspection", "once"], ["Passport expires", "once"]];
function examples() { $("examples").replaceChildren(...EXAMPLES.map(([n, k]) => el("button", { type: "button", className: "chip", textContent: n === "Anna" ? t("Birthday") : t(n), onclick: () => { setKind(k); $("ev-name").value = t(n); if (k === "once" && !$("ev-year").value) $("ev-year").value = P.startY; (n === "Anna" ? $("ev-name") : $("ev-day")).focus(); if (n === "Anna") $("ev-name").select(); } }))); }

// ---- the interface's own language ----
const fixed = []; // every text in index.html, with the English original
(function walk(n) { for (const c of n.childNodes) { if (c.nodeType === 3) { const s = c.data.trim(); if (known(s)) fixed.push([c, "data", s, c.data]); } else if (c.nodeType === 1 && !/^(SCRIPT|STYLE|H1)$/.test(c.tagName)) { for (const a of ["aria-label", "placeholder"]) { const s = c.getAttribute(a); if (s && known(s)) fixed.push([c, a, s]); } walk(c); } } })(document.body);
function translate() {
  const ui = getLang(); document.documentElement.lang = ui; $("ui-lang").value = ui; $("about").href = ui === "en" ? "about.html" : `about.${ui}.html`;
  for (const [n, a, s, raw] of fixed) if (a === "data") n.data = raw.replace(s, () => t(s)); else n.setAttribute(a, t(s));
  const mo = names(ui).months; for (const id of ["startM", "ev-month"]) { const v = $(id).value; $(id).replaceChildren(...mo.map((n, i) => el("option", { value: i, textContent: n }))); $(id).value = v || 0; }
  for (const b of $("themes").children) b.lastChild.data = t(THEMES[b.dataset.v].name);
  const auto = $("ink-dots").firstChild; if (auto) auto.textContent = t("Automatic");
  examples(); setKind(kind);
}
$("ui-lang").onchange = (e) => { const was = getLang(); setLang(e.target.value); try { localStorage.setItem(LANG_KEY, getLang()); } catch { /* storage is off */ } $("toast").hidden = true; translate(); tray(); if (P.lang === was) change("lang", () => (P.lang = getLang())); refresh(); };
for (const id of ["ui-lang", "lang"]) $(id).append(...Object.entries(LANGS).map(([v, n]) => el("option", { value: v, textContent: n })));

// ---- pointer and keys on the page ----
const mm = (e) => { const r = $("page").getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; };
const frameAt = (q) => (isFree(coll()) ? hitFree(lay.frames, q) : lay.frames.findIndex((g) => { const f = g.hit || g; return q.x >= f.x && q.x <= f.x + f.w && q.y >= f.y && q.y <= f.y + f.h; }));
const dividerAt = (q) => lay.dividers.slice().reverse().find((d) => { const r = Math.max(d.gap / 2, 7 / scale); return d.d === "h" ? Math.abs(q.x - d.x - d.gap / 2) < r && q.y > d.y && q.y < d.y + d.len : Math.abs(q.y - d.y - d.gap / 2) < r && q.x > d.x && q.x < d.x + d.len; });
// Take hold of a text at q, if there is one. It moves only after a few pixels, so that a click just selects it.
function downText(e, q) {
  const i = hitText(lay.frames, q, isFree(coll())); if (i < 0) return false; const known = sel === i && onText; select(i); onText = true; const k = lay.frames[i].text;
  if (e.pointerType === "mouse" || known) { drag = { text: true, q, dx: k.cx - q.x, dy: k.cy - q.y }; cv.setPointerCapture(e.pointerId); }
  refresh(); cv.focus({ preventScroll: true }); return true;
}
function moveText(q) { if (!drag.on && Math.hypot(q.x - drag.q.x, q.y - drag.q.y) < 4 / scale) return; drag.on = true; const r = lay.room || { x: 0, y: 0, ...size(view()) }; change("textmove" + sel, () => { const s = slotNow(), f = lay.frames[sel]; loosen(s); Object.assign(s, textPlace(f, Math.min(r.x + r.w, Math.max(r.x, q.x + drag.dx)), Math.min(r.y + r.h, Math.max(r.y, q.y + drag.dy)))); }); }
let drag = null; const cv = $("page");
// Free photos: what a press at q would take hold of.
function grip(q, touch) { const f = lay.frames[sel]; if (!f) return null; const h = handles(f), near = (p, r) => Math.hypot(p.x - q.x, p.y - q.y) < (touch ? r * 1.7 : r) / scale; return near(h.knob, 13) ? "turn" : h.corners.some((p) => near(p, 10)) ? "size" : null; }
function downFree(e) {
  const q = mm(e), touch = e.pointerType !== "mouse", g = grip(q, touch); if (!g && !cropping && downText(e, q)) return; const i = g ? sel : frameAt(q); if (i < 0) return;
  const was = sel; onText = false; select(i); const s = { ...coll().slots[i] }, f = lay.frames[i], far = Math.hypot(q.x - f.cx, q.y - f.cy), ph = photos.get(s.photo);
  if (g || !touch || was === i) { const kind2 = g || (cropping && ph ? "crop" : "move"); drag = { free: kind2, q, s, f, far, dir: Math.atan2(q.y - f.cy, q.x - f.cx), c: kind2 === "crop" && crop(ph, s, f.w, f.h) }; cv.setPointerCapture(e.pointerId); }
  refresh(); cv.focus({ preventScroll: true });
}
const snap = (a) => { const k = Math.round(a / 45) * 45; return angle(Math.abs(a - k) < 2.5 ? k : Math.round(a * 2) / 2); };
function moveFree(q, shift) {
  const d = drag, a = lay.room; change(d.free + sel, () => { const s = slotNow();
    if (d.free === "move") { s.x = Math.min(1, Math.max(0, d.s.x + (q.x - d.q.x) / a.w)); s.y = Math.min(1, Math.max(0, d.s.y + (q.y - d.q.y) / a.h)); }
    else if (d.free === "size") s.s = Math.min(1.6, Math.max(0.08, (d.s.s * Math.hypot(q.x - d.f.cx, q.y - d.f.cy)) / Math.max(1, d.far)));
    else if (d.free === "turn") { const v = d.s.a + ((Math.atan2(q.y - d.f.cy, q.x - d.f.cx) - d.dir) * 180) / Math.PI; s.a = shift ? angle(Math.round(v / 15) * 15) : snap(v); }
    else { const c = d.c, k = c.w / d.f.w, p = turned(q.x - d.q.x, q.y - d.q.y, 0, 0, -d.s.a), hold = (v, w, n) => Math.min(1 - w / n / 2, Math.max(w / n / 2, v)); s.cx = hold((c.x + c.w / 2 - p.x * k) / c.iw, c.w, c.iw); s.cy = hold((c.y + c.h / 2 - p.y * k) / c.ih, c.h, c.ih); }
  });
}
cv.onpointerdown = (e) => {
  if (e.button || !page().photo) return; if (isFree(coll())) { downFree(e); return; } const q = mm(e), d = dividerAt(q), i = frameAt(q); if (!d && downText(e, q)) return;
  if (d) { drag = { d, q }; cv.setPointerCapture(e.pointerId); return; }
  if (i < 0) return; const was = sel; onText = false; sel = i; const s = coll().slots[i];
  if (s && photos.has(s.photo) && (e.pointerType === "mouse" || was === i)) { const f = lay.frames[i], c = crop(photos.get(s.photo), s, f.w, f.h); drag = { i, q, c, k: c.w / f.w }; cv.setPointerCapture(e.pointerId); }
  refresh(); cv.focus({ preventScroll: true });
};
cv.onpointermove = (e) => {
  const q = mm(e);
  if (drag && drag.text) { moveText(q); return; }
  if (drag && drag.free) { moveFree(q, e.shiftKey); return; }
  if (!drag && lay && page().photo && isFree(coll())) { const g = grip(q); cv.style.cursor = g === "turn" ? "crosshair" : g ? "nwse-resize" : hitText(lay.frames, q, true) >= 0 || frameAt(q) >= 0 ? "move" : "default"; return; }
  if (!drag) { if (!lay) return; const d = page().photo && dividerAt(q), i = page().photo ? frameAt(q) : -1; cv.style.cursor = d ? (d.d === "h" ? "col-resize" : "row-resize") : i >= 0 && hitText(lay.frames, q, false) >= 0 ? "move" : i >= 0 ? (coll().slots[i] ? "grab" : "pointer") : "default"; if ((d && d.path + d.i) !== (hover && hover.path + hover.i)) { hover = d || null; drawStage(); } return; }
  if (drag.d) { const by = drag.d.d === "h" ? q.x - drag.q.x : q.y - drag.q.y; change("divider" + drag.d.path + drag.d.i, () => (coll().weights[drag.d.path] = moveDivider(drag.d, by))); return; }
  const c = drag.c, hold = (v, a, n) => Math.min(1 - a / n / 2, Math.max(a / n / 2, v)); change("pan" + cur + "." + drag.i, () => { const s = coll().slots[drag.i]; s.cx = hold((c.x + c.w / 2 - (q.x - drag.q.x) * drag.k) / c.iw, c.w, c.iw); s.cy = hold((c.y + c.h / 2 - (q.y - drag.q.y) * drag.k) / c.ih, c.h, c.ih); });
};
cv.onpointerup = cv.onpointercancel = () => { drag = null; lastTag = ""; };
cv.onpointerleave = () => { if (!drag && hover) { hover = null; drawStage(); } };
cv.addEventListener("wheel", (e) => { if (!page().photo || !(e.ctrlKey || e.metaKey)) return; const i = frameAt(mm(e)); if (i < 0 || !coll().slots[i]) return; e.preventDefault(); select(i); if (isFree(coll())) { change("size" + i, () => { const s = slotNow(); s.s = Math.min(1.6, Math.max(0.08, s.s * Math.exp(-e.deltaY * 0.003))); }); return; } change("zoom" + i, () => { const s = slotNow(); s.zoom = Math.min(4, Math.max(1, s.zoom * Math.exp(-e.deltaY * 0.004))); }); }, { passive: false });
cv.onkeydown = (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; const s = page().photo && slotNow(), step = 0.02, move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (!s) return;
  if (onText && textNow()) {
    const k = textNow(), far = e.shiftKey ? 10 : 1;
    if (move) change("textmove" + sel, () => { loosen(s); Object.assign(s, textPlace(lay.frames[sel], k.cx + Math.sign(move[0]) * far, k.cy + Math.sign(move[1]) * far)); }); else if (",.".includes(e.key)) change("textturn" + sel, () => { loosen(s); s.ta = angle(s.ta + (e.key === "," ? -1 : 1)); }); else if (e.key === "Delete" || e.key === "Backspace") { change("textout", () => delete s.text); onText = false; refresh(); } else if (e.key === "Escape") { onText = false; refresh(); } else return;
    e.preventDefault(); return;
  }
  if (isFree(coll())) {
    const a = lay.room, far = e.shiftKey ? 10 : 1;
    if (move) change("nudge" + sel, () => { s.x = Math.min(1, Math.max(0, s.x + (Math.sign(move[0]) * far) / a.w)); s.y = Math.min(1, Math.max(0, s.y + (Math.sign(move[1]) * far) / a.h)); }); else if ("+=-".includes(e.key)) change("size" + sel, () => (s.s = Math.min(1.6, Math.max(0.08, s.s * (e.key === "-" ? 1 / 1.05 : 1.05))))); else if (",.".includes(e.key)) change("turn" + sel, () => (s.a = angle(s.a + (e.key === "," ? -1 : 1)))); else if (e.key === "Delete" || e.key === "Backspace") takeOut(); else return;
    e.preventDefault(); return;
  }
  if (move) change("nudge" + sel, () => { s.cx = Math.min(1, Math.max(0, s.cx + move[0])); s.cy = Math.min(1, Math.max(0, s.cy + move[1])); }); else if (e.key === "+" || e.key === "=") change("zoom" + sel, () => (s.zoom = Math.min(4, s.zoom * 1.05))); else if (e.key === "-") change("zoom" + sel, () => (s.zoom = Math.max(1, s.zoom / 1.05))); else if (e.key === "Delete" || e.key === "Backspace") takeOut(); else return;
  e.preventDefault();
};
document.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) { e.preventDefault(); undo(); } });
for (const z of [$("desk"), $("drop")]) {
  z.ondragover = (e) => { e.preventDefault(); z.classList.add("over"); }; z.ondragleave = () => z.classList.remove("over");
  z.ondrop = (e) => { e.preventDefault(); z.classList.remove("over"); const id = e.dataTransfer.getData("text/x-photo");
    if (z.id === "desk" && page().photo && isFree(coll())) { const q = mm(e), a = lay.room, x = (q.x - a.x) / a.w, y = (q.y - a.y) / a.h; if (id) addFree(photos.get(id), x, y); else if (e.dataTransfer.files.length) addFiles([...e.dataTransfer.files], (added) => { if (page().photo && isFree(coll())) added.forEach((f, i) => addFree(f, x + i * 0.07, y + i * 0.05)); else refresh(); }); return; }
    const i = z.id === "desk" && page().photo ? frameAt(mm(e)) : -1; if (id) { if (i >= 0) { sel = i; place(id, i); } } else if (e.dataTransfer.files.length) addFiles([...e.dataTransfer.files], i >= 0 ? i : undefined); };
}
document.addEventListener("dragover", (e) => e.preventDefault()); document.addEventListener("drop", (e) => e.preventDefault());

// ---- files: save, open, new, PDF ----
function download(blob, name) { const a = el("a", { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
const safe = (n) => n.replace(/[^\p{L}\p{N} _().-]+/gu, " ").replace(/\s+/g, " ").replace(/^[ .]+|[ .]+$/g, "");
const collName = (pg) => safe(pageName(pg)) || t("Collage {0}", pg.n);
const fileName = () => studio() ? (P.order.length > 1 ? t("Collages") : collName(page())) : ((P.title || t("Calendar")) + (P.title.includes(P.startY) ? "" : " " + P.startY)).replace(/[^\p{L}\p{N} _-]+/gu, "").trim();
function saveFile() {
  const put = (p, list2, name) => { download(pack(p, list2), name + ".collage"); toast(t("Saved as a file, photos included.")); }, all = () => put(P, [...photos.values()], fileName());
  if (!studio() || P.order.length < 2) { all(); return; }
  const one = () => { const used = new Set(coll().slots.filter(Boolean).map((x) => x.photo)); put(pickOne(P, page().photo), [...photos.values()].filter((f) => used.has(f.id)), collName(page())); };
  ask(t("Save as a file"), t("Keep all {0} collages in one file, or only the one you see.", P.order.length), t("All of them"), all, el("button", { className: "btn", id: "save-one", textContent: t("Only this one"), onclick: () => { close(); one(); } }));
}
// Collages from a file come beside the ones already open. A photo that is here already is not added twice.
async function addFromFile(next, found) {
  if (!untouched(P) && P.order.length >= MAX) { toast(t("There is room for {0} collages. Delete one first.", MAX)); return; }
  const ids = new Map(), recs = [];
  for (const ph of found) { const here = photos.get(ph.id); if (here && here.blob.size === ph.blob.size) continue; const rec = await prepare({ ...ph, at: Date.now() + recs.length }); if (here || rest.calendar?.photos.has(ph.id)) { rec.id = crypto.randomUUID(); ids.set(ph.id, rec.id); } recs.push(rec); }
  for (const x of recs) { photos.set(x.id, x); store.addPhoto(bare(x)).catch(lost); }
  let r; lastTag = ""; change("open", () => (r = addAll(P, next, ids))); tray(); go(r.at);
  toast(r.n < next.order.length ? t("Only {0} of {1} collages were opened: there is room for {2}.", r.n, next.order.length, MAX) : tn(r.n, "{0} collage opened.", "{0} collages opened."));
}
async function openFile(f, sure) {
  busy++;
  try {
    const r = await unpack(f), next = clean(r.project, nextYear), home = next.type === "collage" ? "collages" : "calendar";
    if (home === "collages") { if (home !== mod) { busy--; enter(home); busy++; history.replaceState(null, "", "#" + home); } await addFromFile(next, r.photos); return; }
    if (home !== mod && !sure && rest[home].photos.size) { ask(t("This file holds a calendar"), t("It replaces what you have under Calendar."), t("Open it"), () => openFile(f, true)); return; }
    const recs = []; for (const ph of r.photos) recs.push(await prepare({ ...ph, at: Date.now() + recs.length })); // read everything before replacing anything
    if (home !== mod) { busy--; enter(home); busy++; history.replaceState(null, "", "#" + home); }
    const old = [...photos.keys()]; P = next; photos.clear(); await store.dropPhotos(old).catch(lost); for (const x of recs) { photos.set(x.id, x); store.addPhoto(bare(x)).catch(lost); } past.length = 0; cur = sel = 0; tray(); refresh(); toast(t("Calendar opened."));
  } catch (e) { toast(t(known(e.message) ? e.message : "This file could not be opened.")); } finally { free(); }
}
const dlg = $("dlg"), close = () => dlg.close();
function ask(title, text, yes, f, extra) { dlg.replaceChildren(el("h2", { textContent: title }), el("p", { textContent: text }), el("div", { className: "btns" }, el("button", { className: "btn", textContent: t("Cancel"), onclick: close }), ...(extra ? [extra] : []), el("button", { className: "btn primary", textContent: yes, onclick: () => { close(); f(); } }))); dlg.showModal(); }
const dirty = () => photos.size || past.length;
const script = (src) => new Promise((ok, no) => document.head.append(el("script", { src, onload: ok, onerror: () => no(new Error(t("A part of the PDF maker did not load. Check the connection and try again."))) })));
let profile = "danish", stop = false;
function exportDialog() {
  if (studio()) { pictureDialog(); return; }
  const r = preflight(P, photos, profile, measurer(P.letters)), opts = el("div", { className: "opts" });
  for (const [id, o] of Object.entries(PROFILES)) { if (id === "prodigi" && P.type === "poster") continue; const i = el("input", { type: "radio", name: "profile", value: id, checked: id === profile, onchange: () => { profile = id; exportDialog(); } }); opts.append(el("label", { className: "opt" }, i, el("span", {}, el("b", { textContent: t(o.name) }), t(o.note)))); }
  const go1 = el("button", { className: "btn primary", textContent: t("Make PDF"), disabled: r.findings.some((f) => f.level === "stop"), onclick: () => makePdf() });
  dlg.replaceChildren(el("h2", { textContent: t("Make the PDF") }), opts, el("ul", { className: "finds" }, ...r.findings.map((f) => { const li = el("li", { className: f.level, textContent: f.text }); if (f.page) li.append(el("button", { className: "link", textContent: t("Show"), onclick: () => { close(); go(list().findIndex((x) => x.id === f.page)); } })); return li; })),
    el("p", { className: "facts", textContent: tn(r.pages, "{0} page, {1} after trimming, {2} in the file", "{0} pages, {1} after trimming, {2} in the file", r.size, r.sheet) }), el("p", { className: "hint", textContent: t("Colours are RGB; the print shop converts them, and bright blues and greens turn slightly duller.") }), el("p"), el("div", { className: "btns" }, el("button", { className: "btn", textContent: t("Cancel"), onclick: close }), go1));
  if (!dlg.open) dlg.showModal(); dlg.querySelector("input:checked")?.focus();
}
async function slotJpeg(slot, w, h, L) { // full-size photo, cropped to its frame, at no more than 300 dots per inch and never enlarged
  const f = photos.get(slot.photo); if (!f) return null;
  const big = await createImageBitmap(f.blob, { imageOrientation: "from-image" }), c = crop(f, slot, w, h); let px = Math.min(c.w, (w / 25.4) * 300); px = Math.max(1, Math.round(Math.min(px, Math.sqrt((16e6 * w) / h))));
  const k = el("canvas", { width: px, height: Math.max(1, Math.round((px * h) / w)) }), x = k.getContext("2d"); x.fillStyle = L.bg || THEMES[P.theme].bg; x.fillRect(0, 0, k.width, k.height); drawCrop(x, { img: big }, slot, c, { x: 0, y: 0, w: k.width, h: k.height }); big.close();
  const b = await new Promise((ok) => k.toBlob(ok, "image/jpeg", 0.93)); k.width = k.height = 0; if (!b) throw new Error(t("This browser ran out of memory for a photo.")); return new Uint8Array(await b.arrayBuffer());
}
async function makePdf(all = list(), bleed = PROFILES[profile].bleed, turnLast = PROFILES[profile].turnLast, name = fileName()) {
  const bar = el("progress", { max: 1, value: 0 }), say = el("p", { textContent: t("Preparing…") }); stop = false;
  dlg.replaceChildren(el("h2", { textContent: t("Making the PDF") }), say, bar, el("div", { className: "btns" }, el("button", { className: "btn", textContent: t("Cancel"), onclick: () => { stop = true; close(); } })));
  try {
    if (!window.PDFLib) await Promise.all([script("vendor/pdf-lib.min.js?v=" + VERSION), script("vendor/fontkit.umd.min.js?v=" + VERSION)]);
    const face = async (k, s) => { const r = await fetch(`fonts/${k}-${s}.ttf`); if (!r.ok) throw new Error(t("The lettering did not load. Check the connection and try again.")); return r.arrayBuffer(); }, fonts = {};
    for (const k of new Set(all.map((pg) => view(pg).letters))) { const [r, b] = await Promise.all([face(k, "r"), face(k, "b")]); fonts[k] = { r, b }; }
    const made = all.map((pg) => { const v = view(pg); return layoutPage(P, pg, measurer(v.letters), onScreen(v) ? 0 : bleed); });
    const bytes = await buildPdf({ lib: window.PDFLib, fontkit: window.fontkit, fonts: studio() ? fonts : fonts[P.letters], pages: made, jpeg: (...a) => { if (stop) throw new Error("stopped"); return slotJpeg(...a); }, title: name, turnLast, progress: (i, n) => { bar.value = i / n; say.textContent = i < n ? t("Page {0} of {1}", i + 1, n) : t("Writing the file…"); } });
    if (stop) return; const blob = new Blob([bytes], { type: "application/pdf" }); download(blob, name + ".pdf");
    dlg.replaceChildren(el("h2", { textContent: t("Your PDF is ready") }), el("p", { textContent: t(studio() ? "{0}, {1} MB, is in your downloads." : "{0}, {1} MB, is in your downloads. Look through every page before you order, and order one copy first.", name + ".pdf", (blob.size / 1e6).toLocaleString(getLang(), { maximumFractionDigits: 1 })) }), el("div", { className: "btns" }, el("button", { className: "btn", textContent: t("Download again"), onclick: () => download(blob, name + ".pdf") }), el("button", { className: "btn primary", textContent: t("Done"), onclick: close })));
  } catch (e) { if (!stop) dlg.replaceChildren(el("h2", { textContent: t("The PDF could not be made") }), el("p", { textContent: e.message }), el("div", { className: "btns" }, el("button", { className: "btn primary", textContent: t("Close"), onclick: close }))); }
}
// ---- collages: controls and export ----
const DOTS = ["#ffffff", "#f7f1e5", "#d9d9d6", "#15222e", "#000000", "#7a1f2b", "#1f4e5f", "#4d6b4a"];
function studioControls() {
  const p = coll().look;
  const f = SIZES[p.format], groups = {}; for (const [id, x] of Object.entries(SIZES)) (groups[x.group] ||= []).push(el("option", { value: id, textContent: t(x.name, x.cm), selected: id === p.format }));
  $("col-format").replaceChildren(...Object.entries(groups).map(([g, o]) => { if (g === "Own size") return o[0]; const e = el("optgroup", { label: t(g) }); e.append(...o); return e; }));
  $("col-orient").hidden = p.format === "own" || f.w === f.h; $("col-own").hidden = p.format !== "own"; ["own-w", "own-h"].forEach((id, i) => { if (document.activeElement !== $(id)) $(id).value = p.own[i] / 10; });
  const unit = (mm) => (f.px ? Math.round(mm * 10) + " px" : mm + " mm"); $("col-gap").value = p.gap; $("col-gap-v").textContent = unit(p.gap); $("col-margin").value = p.margin; $("col-margin-v").textContent = unit(p.margin); $("col-bg").value = p.bg;
  for (const b of $("col-dots").children) b.setAttribute("aria-pressed", b.dataset.v === p.bg);
  $("col-add").disabled = $("col-copy").disabled = P.order.length >= MAX; $("col-drop").disabled = P.order.length < 2;
}
let output = "jpg", every = false, quality = null, qualityFor = "";
function pictureDialog() {
  const many = P.order.length > 1; if (!many) every = false;
  // Collages may differ in size: the choice of picture size is then the quality, used for each in its own size.
  const views = (every ? list() : [page()]).map(view), px = views.every(onScreen), lead = views.find((v) => !onScreen(v)) || views[0], mixed = views.some((v) => size(v).w !== size(lead).w || size(v).h !== size(lead).h), list2 = resolutions(lead), sizeKey = [...new Set(views.map((v) => v.format + v.own))].join(), pic = output === "jpg" || output === "png"; if (px && output === "bleed") output = "pdf";
  if (qualityFor !== sizeKey) { quality = Math.max(...views.map((v) => usual(resolutions(v)))); qualityFor = sizeKey; }
  const r = preflight(P, photos, null, measurer(lead.letters), { only: every ? null : page().id, bleed: OUTPUTS[output].bleed || 0, by: measurer }), opts = el("div", { className: "opts" });
  for (const [id, o] of Object.entries(OUTPUTS)) { if (px && id === "bleed") continue; opts.append(el("label", { className: "opt" }, el("input", { type: "radio", name: "output", value: id, checked: id === output, onchange: () => { output = id; pictureDialog(); } }), el("span", {}, el("b", { textContent: t(o.name) }), t(o.note)))); }
  const which = el("div", { className: "seg" }); which.setAttribute("role", "group"); which.setAttribute("aria-label", t("What to export")); for (const v of [false, true]) { const b = el("button", { textContent: v ? t("All {0} collages", P.order.length) : pageName(page()), onclick: () => { every = v; pictureDialog(); } }); b.setAttribute("aria-pressed", v === every); b.dataset.all = v; which.append(b); }
  const sel2 = el("select", { id: "quality", onchange: (e) => { quality = +e.target.value; } }, ...list2.map((q, i) => el("option", { value: i, selected: i === quality, textContent: mixed ? (px ? t(i ? "Double size" : "Normal size") : t("{0} dots per inch", q.dpi)) : px ? t("{0} × {1} pixels", q.w, q.h) : t("{0} dots per inch, {1} × {2} pixels", q.dpi, q.w, q.h) })));
  dlg.replaceChildren(el("h2", { textContent: t("Export") }), ...(many ? [which] : []), opts, ...(pic ? [el("label", { className: "f" }, el("span", { textContent: t("Picture size") }), sel2)] : [el("p", { className: "facts", textContent: mixed ? t("Each page has the size of its collage.") : r.sheet })]),
    el("ul", { className: "finds" }, ...r.findings.filter((f) => f.level !== "ok").map((f) => { const li = el("li", { className: f.level, textContent: f.text }); if (f.page) li.append(el("button", { className: "link", textContent: t("Show"), onclick: () => { close(); go(list().findIndex((x) => x.id === f.page)); } })); return li; })),
    el("div", { className: "btns" }, el("button", { className: "btn", textContent: t("Cancel"), onclick: close }), el("button", { className: "btn primary", textContent: t("Export"), onclick: () => { const all = every ? list() : [page()], name = every ? t("Collages") : collName(page()); if (pic) makePictures(all, output, list2[quality], name); else makePdf(all, OUTPUTS[output].bleed, false, name); } })));
  if (!dlg.open) dlg.showModal(); dlg.querySelector("input:checked")?.focus();
}
// One collage as a picture, from the full-size photos.
async function picturePage(pg, kind2, q) {
  const v = view(pg); q = resolutionLike(v, q); const L = layoutPage(P, pg, measurer(v.letters), 0), c = el("canvas", { width: q.w, height: q.h }), x = c.getContext("2d"), big = () => new Error(t("The picture is too large for this browser. Choose a smaller picture size.")); if (!x) throw big();
  x.fillStyle = v.bg; x.fillRect(0, 0, q.w, q.h); let ok = 0; try { ok = x.getImageData(q.w - 1, q.h - 1, 1, 1).data[3]; } catch { /* no canvas of this size */ } if (ok !== 255) throw big();
  let turnedNow = 0; x.save(); x.scale(q.scale, q.scale);
  for (const o of L.ops) { if (o.t === "push") turnedNow++; else if (o.t === "pop") turnedNow--; if (o.t !== "photo") { paint(x, o, v.letters); continue; } if (!o.slot) continue; if (stop) throw new Error("stopped"); const f = photos.get(o.slot.photo); if (!f) continue;
    const img = await createImageBitmap(f.blob, { imageOrientation: "from-image" }), px = (v) => (turnedNow ? v : Math.round(v * q.scale) / q.scale), a = px(o.x), b = px(o.y); // upright photos on whole pixels, so that edges are sharp
    drawCrop(x, { img }, o.slot, crop(f, o.slot, o.w, o.h), { x: a, y: b, w: px(o.x + o.w) - a, h: px(o.y + o.h) - b }); img.close(); }
  x.restore();
  const blob = await new Promise((done) => c.toBlob(done, kind2 === "png" ? "image/png" : "image/jpeg", 0.93)); c.width = c.height = 0; if (!blob) throw big();
  const bytes = new Uint8Array(await blob.arrayBuffer()); return kind2 === "png" ? pngDpi(bytes, q.dpi) : jpegDpi(bytes, q.dpi);
}
async function makePictures(all, kind2, q, name) {
  const bar = el("progress", { max: 1, value: 0 }), say = el("p", { textContent: t("Preparing…") }); stop = false;
  dlg.replaceChildren(el("h2", { textContent: t("Making the picture") }), say, bar, el("div", { className: "btns" }, el("button", { className: "btn", textContent: t("Cancel"), onclick: () => { stop = true; close(); } })));
  try {
    const files = [], taken = new Set(), unique = (n) => { let m = n, k = 2; while (taken.has(m.toLowerCase())) m = `${n} (${k++})`; taken.add(m.toLowerCase()); return m; }; for (const [i, pg] of all.entries()) { say.textContent = t("Collage {0} of {1}", i + 1, all.length); bar.value = i / all.length; await new Promise((r) => setTimeout(r)); files.push({ name: `${unique(collName(pg))}.${kind2}`, bytes: await picturePage(pg, kind2, q) }); if (stop) return; }
    const one = files.length === 1, blob = one ? new Blob([files[0].bytes], { type: kind2 === "png" ? "image/png" : "image/jpeg" }) : new Blob(zip(files), { type: "application/zip" }), full = one ? files[0].name : name + ".zip", again = () => download(blob, full); again();
    dlg.replaceChildren(el("h2", { textContent: t(one ? "Your picture is ready" : "Your pictures are ready") }), el("p", { textContent: t("{0}, {1} MB, is in your downloads.", full, (blob.size / 1e6).toLocaleString(getLang(), { maximumFractionDigits: 1 })) }), el("div", { className: "btns" }, el("button", { className: "btn", textContent: t("Download again"), onclick: again }), el("button", { className: "btn primary", textContent: t("Done"), onclick: close })));
  } catch (e) { if (!stop) dlg.replaceChildren(el("h2", { textContent: t("The picture could not be made") }), el("p", { textContent: e.message }), el("div", { className: "btns" }, el("button", { className: "btn", textContent: t("Close"), onclick: close }), el("button", { className: "btn primary", textContent: t("Try again"), onclick: pictureDialog }))); }
}
dlg.addEventListener("cancel", () => (stop = true));

// ---- wiring ----
function show(v) { tab = v; for (const x of ["photos", "col", "cal", "dates"]) { $("v-" + x).hidden = x !== v; $("t-" + x).setAttribute("aria-selected", x === v); $("t-" + x).tabIndex = x === v ? 0 : -1; } }
for (const v of ["photos", "col", "cal", "dates"]) { $("t-" + v).onclick = () => show(v); $("t-" + v).onkeydown = (e) => { const o = tabsOf[mod], d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = o[(o.indexOf(v) + d + o.length) % o.length]; show(n); $("t-" + n).focus(); } }; }
for (const g of document.querySelectorAll("[data-set]")) for (const b of g.children) b.onclick = () => change(g.dataset.set, () => { const k = g.dataset.set, p = look(); if (p[k] === b.dataset.v) return; p[k] = b.dataset.v; if (k === "type") { P.format = b.dataset.v === "poster" ? "pa2" : "a4"; P.share = b.dataset.v === "poster" ? 0.4 : 0.55; cur = 0; } if (k === "arrange" && b.dataset.v === "side") P.share = Math.min(P.share, 0.5); });
$("format").onchange = (e) => change("format", () => (P.format = e.target.value)); for (const k of ["lang", "country"]) $(k).onchange = (e) => change(k, () => (P[k] = e.target.value)); $("to-dates").onclick = () => { show("dates"); $("country").focus(); };
$("startM").onchange = (e) => change("m", () => (P.startM = +e.target.value)); $("startY").oninput = (e) => { const y = +e.target.value; if (Number.isInteger(y) && y >= 1900 && y <= 2200) change("y", () => (P.startY = y)); }; $("startY").onblur = () => ($("startY").value = P.startY);
for (const k of ["title", "subtitle"]) $(k).oninput = (e) => change(k, () => (P[k] = e.target.value)); $("caption").oninput = (e) => change("cap" + cur, () => (coll().caption = e.target.value));
for (const k of ["weekNos", "overview", "edge"]) $(k).onchange = (e) => change(k, () => (P[k] = e.target.checked));
$("share").oninput = (e) => change("share", () => (P.share = e.target.value / 100)); $("gap").oninput = (e) => change("gap", () => (P.gap = +e.target.value));
for (const [id, T] of Object.entries(THEMES)) { const i = el("i", { textContent: "12" }); i.style.cssText = `background:${T.bg};color:${T.accent}`; const b = el("button", { className: "sw", onclick: () => change("theme", () => (P.theme = id)) }, i, T.name); b.dataset.v = id; $("themes").append(b); }
for (const b of $("ev-kind").children) b.onclick = () => setKind(b.dataset.v); translate();
$("ev-form").onsubmit = (e) => { e.preventDefault(); const v = cleanEvent({ name: $("ev-name").value, day: +$("ev-day").value, month: +$("ev-month").value, year: $("ev-year").value ? +$("ev-year").value : null, kind }); if (!v) { toast(t("That date does not exist. Check the day, month and year.")); return; } change("ev", () => P.events.push(v)); lastTag = ""; $("ev-name").value = $("ev-day").value = $("ev-year").value = ""; $("ev-name").focus(); };
$("ev-paste").onclick = () => { const r = parseDates($("ev-list").value); change("ev", () => P.events.push(...r.good)); lastTag = ""; $("ev-list").value = r.bad.join("\n"); toast(tn(r.good.length, "{0} date added.", "{0} dates added.") + (r.bad.length ? " " + tn(r.bad.length, "Could not read {0} line, left in the box.", "Could not read {0} lines, left in the box.") : "")); };
$("files").onchange = (e) => { const f = [...e.target.files]; e.target.value = ""; addFiles(f); }; $("fill-date").onclick = () => fillAll(true); $("fill-order").onclick = () => fillAll(false);
$("sample").onclick = async (e) => { e.target.disabled = true; busy++; const { samplePicture } = await import("./src/sample.js?v=0.5.0"), n = list().filter((p) => p.photo && p.kind !== "back").reduce((s, p) => s + template(P.collages[p.photo].tpl).n, 0), made = []; for (let i = 0; i < n; i++) { $("photo-hint").textContent = t("Drawing picture {0} of {1}…", i + 1, n); const s = await samplePicture(i); made.push({ name: s.name, size: s.blob.size, blob: s.blob, date: s.date }); } await addFiles(made); fillAll(!studio()); e.target.disabled = false; free(); };
$("prev").onclick = () => go(cur - 1); $("next").onclick = () => go(cur + 1); $("undo").onclick = undo; $("save").onclick = saveFile; $("export").onclick = exportDialog;
$("open").onclick = () => (!studio() && dirty() ? ask(t("Open another calendar?"), t("It replaces the one you are working on."), t("Choose file"), () => $("open-file").click(), el("button", { className: "btn", textContent: t("Save first"), onclick: () => { close(); saveFile(); } })) : $("open-file").click()); $("open-file").onchange = (e) => { const f = [...e.target.files]; e.target.value = ""; (async () => { for (const x of f) await openFile(x); })(); };
$("new").onclick = () => studio() ? ask(t("Start over?"), t("Your collages and their photos are removed from this browser. The calendar is not touched."), t("Start new"), () => { P = blankStudio(); store.dropPhotos([...photos.keys()]).catch(lost); photos.clear(); past.length = 0; cur = sel = 0; tray(); refresh(); }, el("button", { className: "btn", textContent: t("Save first"), onclick: () => { close(); saveFile(); } })) : ask(t("Start a new calendar?"), t("Your pages and photos are removed from this browser. Your dates are kept."), t("Start new"), () => { const { events, country, marks } = P; P = Object.assign(fresh(), { events, country, marks }); store.dropPhotos([...photos.keys()]).catch(lost); photos.clear(); past.length = 0; cur = sel = 0; tray(); refresh(); }, el("button", { className: "btn", textContent: t("Save first"), onclick: () => { close(); saveFile(); } }));
$("col-format").onchange = (e) => change("format", () => (coll().look.format = e.target.value)); $("col-gap").oninput = (e) => change("gap", () => (coll().look.gap = +e.target.value)); $("col-margin").oninput = (e) => change("margin", () => (coll().look.margin = +e.target.value)); $("col-bg").oninput = (e) => change("bg", () => (coll().look.bg = e.target.value));
["own-w", "own-h"].forEach((id, i) => { $(id).oninput = (e) => { const v = Math.round(+e.target.value * 10); if (v >= 30 && v <= 1000) change(id, () => (coll().look.own[i] = v)); }; $(id).onblur = () => ($(id).value = coll().look.own[i] / 10); }); // only the field: redrawing here would swallow a click in Safari
for (const c of DOTS) { const b = el("button", { type: "button", title: c, onclick: () => change("bg", () => (coll().look.bg = c)) }); b.style.background = c; b.dataset.v = c; b.setAttribute("aria-label", c); $("col-dots").append(b); }
$("col-add").onclick = () => { let n; change("add", () => (n = addCollage(P, cur, false))); go(n); }; $("col-copy").onclick = () => { let n; change("add", () => (n = addCollage(P, cur, true))); go(n); }; $("col-name").onclick = () => rename(); $("col-drop").onclick = () => { const n = pageName(page()); change("drop", () => dropCollage(P, cur)); go(Math.min(cur, P.order.length - 1)); toast(t("{0} deleted.", n), t("Undo"), undo); };
$("bring").onclick = () => { const from = [...rest[other()].photos.values()]; for (const f of from) { const c = { ...f, id: crypto.randomUUID(), at: Date.now() + photos.size }; photos.set(c.id, c); store.addPhoto(bare(c)).catch(lost); } tray(); refresh(); };
addEventListener("hashchange", follow);
for (const b of $("mode").children) b.onclick = () => { const c = coll(); if (c.mode === b.dataset.v) return; cropping = false; if (b.dataset.v === "free") change("mode", () => toFree(c, lay.frames, lay.room)); else { const n = c.slots.length; change("mode", () => { c.mode = "grid"; if (template(c.tpl).n < n) { c.tpl = (TEMPLATES.find((T) => T.n >= n) || TEMPLATES.at(-1)).id; c.weights = {}; } }); const left = n - template(c.tpl).n; if (left > 0) toast(tn(left, "{0} photo has no frame. It comes back when you choose Free.", "{0} photos have no frame. They come back when you choose Free.")); } };
for (const b of $("style").children) b.onclick = () => change("style", () => (coll().style = b.dataset.v)); for (const b of $("text-at").children) b.onclick = () => change("textAt", () => (coll().textAt = b.dataset.v)); $("text-size").oninput = (e) => change("textSize", () => (coll().textSize = +e.target.value));
$("scatter").onclick = () => { lastTag = ""; change("scatter", () => scatter(coll(), lay.room)); }; $("straight").onclick = () => change("straight", () => { for (const s of coll().slots) s.a = 0; });
$("photo-text").oninput = (e) => change("text" + cur + "." + sel, () => { const s = slotNow(); if (e.target.value) s.text = e.target.value; else delete s.text; });
// colour, angle and place of one text
const INKS = ["", "#ffffff", "#1a1a1a", "#ffd23f", "#f2545b", "#1f4e9c", "#2e7d4f", "#e07a1f", "#8e3b8a"], setInk = (v) => change("ink" + cur + "." + sel, () => { if (v) slotNow().tc = v; else delete slotNow().tc; });
for (const c of INKS) { const b = el("button", { type: "button", onclick: () => setInk(c) }); b.dataset.v = c; if (c) { b.style.background = c; b.title = c; b.setAttribute("aria-label", c); } else { b.className = "auto"; b.textContent = t("Automatic"); } $("ink-dots").append(b); }
$("ink").oninput = (e) => setInk(e.target.value); $("text-angle").oninput = (e) => { onText = true; change("textturn" + sel, () => { const s = slotNow(); loosen(s); s.ta = angle(+e.target.value); }); }; $("text-back").onclick = () => change("textback", () => { const s = slotNow(); delete s.tx; delete s.ty; delete s.ta; });
$("text-same").onclick = () => change("inkall", () => { const v = slotNow().tc; for (const s of live(coll())) if (s && s.text) { if (v) s.tc = v; else delete s.tc; } }); $("text-box").onchange = (e) => change("textBox", () => (coll().textBox = e.target.checked));
$("zoom").oninput = (e) => change("zoom" + sel, () => (slotNow().zoom = +e.target.value)); $("angle").oninput = (e) => change("turn" + sel, () => (slotNow().a = angle(+e.target.value))); $("big").oninput = (e) => change("size" + sel, () => (slotNow().s = e.target.value / 100));
for (const b of $("shape").children) b.onclick = () => change("shape", () => { const s = slotNow(); s.r = b.dataset.v === "own" ? ownShape(photos.get(s.photo), s) : +b.dataset.v; s.cx = s.cy = 0.5; if (b.dataset.v === "own") s.zoom = 1; });
$("crop").onclick = () => { cropping = !cropping; tools(); }; const order = (to) => { change("order", () => { const a = coll().slots, [x] = a.splice(sel, 1); if (to) a.push(x); else a.unshift(x); }); sel = to ? coll().slots.length - 1 : 0; refresh(); }; $("front").onclick = () => order(1); $("behind").onclick = () => order(0);
$("turn").onclick = () => change("rot", () => { const s = slotNow(); s.rot = (s.rot + 1) % 4; s.cx = s.cy = 0.5; if (isFree(coll())) s.r = 1 / s.r; }); $("centre").onclick = () => change("centre", () => Object.assign(slotNow(), { cx: 0.5, cy: 0.5, zoom: 1 })); $("take-out").onclick = takeOut;
new ResizeObserver(() => lay && drawStage()).observe($("desk")); addEventListener("resize", () => lay && drawStage());

show("photos");
await loadFonts();
busy++;
try {
  const [a, b, all] = await Promise.all([store.load(KEYS.calendar), store.load(KEYS.collages), store.photos()]); if (a) P = clean(a, nextYear); if (b) rest.collages.P = clean({ ...b, type: "collage" });
  all.sort((x, y) => (x.at || 0) - (y.at || 0)); refresh(); let n = 0;
  for (const r of all) { $("photo-hint").textContent = t("Opening photo {0} of {1}…", ++n, all.length); try { (r.in === "collages" ? rest.collages.photos : photos).set(r.id, await prepare(r)); } catch { /* unreadable: leave its frame empty */ } }
} catch { lost(); }
free(); tray(); refresh(); follow(); document.documentElement.dataset.ready = "1";
