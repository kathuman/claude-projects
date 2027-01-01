/* World Radio Map — the logic without the page: projection, stations, categories, location check, problem record,
   city labels. Runs in the browser (window.RadioCore) and in Node (tests/core.test.js). */
(function (root) {
'use strict';

/* ---------- map projection: Natural Earth (Šavrič et al., the polynomial used by d3-geo) ---------- */
const R = Math.PI / 180;
function proj(lon, lat) {
  const l = lon * R, p = lat * R, a = p * p, b = a * a;
  return [l * (.8707 - .131979 * a + b * (-.013791 + b * (.003971 * a - .001529 * b))),
    -p * (1.007226 + a * (.015085 + b * (-.044475 + .028874 * a - .005916 * b)))];
}

function invert(x, y) {                                   // back from the flat map to [lon, lat]
  let lo = -Math.PI / 2, hi = Math.PI / 2;                // y falls steadily as latitude rises, so halve the range
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (proj(0, m / R)[1] > y) lo = m; else hi = m; }
  const lat = (lo + hi) / 2 / R;
  return [x / proj(1, lat)[0], lat];
}

/* ---------- the globe: the earth seen from far away (orthographic) ---------- */
/* A place is a point on a ball of radius 1. The view is turned so that [lon, lat] faces the viewer; then x is right, y up, z towards us. */
function vec(lon, lat) { const a = lon * R, b = lat * R, c = Math.cos(b); return [c * Math.sin(a), Math.sin(b), c * Math.cos(a)]; }
const turn = (lon, lat) => ({ sl: Math.sin(lon * R), cl: Math.cos(lon * R), sp: Math.sin(lat * R), cp: Math.cos(lat * R), lon });
function see(a, b, c, t) { const q = c * t.cl + a * t.sl; return [a * t.cl - c * t.sl, b * t.cp - q * t.sp, b * t.sp + q * t.cp]; }
function unsee(x, y, t) {                                 // a point on the disc -> [lon, lat], or null beside it
  const d = 1 - x * x - y * y; if (d < 0) return null;
  const z = Math.sqrt(d), lon = t.lon + Math.atan2(x, z * t.cp - y * t.sp) / R;
  return [((lon + 540) % 360 + 360) % 360 - 180, Math.asin(Math.max(-1, Math.min(1, y * t.cp + z * t.sp))) / R];
}
function pack(line) {                                     // [[lon, lat], ...] -> points, and the smallest cap around them to skip what is out of sight
  const p = new Float32Array(line.length * 3); let X = 0, Y = 0, Z = 0;
  line.forEach(([a, b], i) => { const v = vec(a, b); p.set(v, i * 3); X += v[0]; Y += v[1]; Z += v[2]; });
  const n = Math.hypot(X, Y, Z) || 1, m = [X / n, Y / n, Z / n]; let c = 1;
  for (let i = 0; i < p.length; i += 3) c = Math.min(c, p[i] * m[0] + p[i + 1] * m[1] + p[i + 2] * m[2]);
  return { p, m, rad: Math.acos(Math.max(-1, Math.min(1, c))) };
}
const inSight = (o, t, reach) => Math.acos(Math.max(-1, Math.min(1, see(o.m[0], o.m[1], o.m[2], t)[2]))) - o.rad < reach;   // reach: how far from the middle the screen shows, in radians
/* Adds a closed outline. What lies behind the horizon is slid out to the rim along the shorter way, so the area in front stays right. */
function ringTo(g, p, t, cx, cy, r) {
  let px = 0, py = 0, pz = 1, pa = 0, first = true, was = false;
  const n = p.length, put = (x, y) => { if (first) { g.moveTo(cx + x * r, cy - y * r); first = false; } else g.lineTo(cx + x * r, cy - y * r); };
  const rim = a => { let d = a - pa; if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
    const k = Math.ceil(Math.abs(d) / .05); for (let i = 1; i < k; i++) { const b = pa + d * i / k; put(Math.cos(b), Math.sin(b)); } put(Math.cos(a), Math.sin(a)); pa = a; };
  for (let i = 0; i < n; i += 3) {
    const a = p[i], b = p[i + 1], c = p[i + 2], q = c * t.cl + a * t.sl, x = a * t.cl - c * t.sl, y = b * t.cp - q * t.sp, z = b * t.sp + q * t.cp;
    const cross = () => { const k = pz / (pz - z); return Math.atan2(py + (y - py) * k, px + (x - px) * k); };
    if (z >= 0) { if (was) rim(cross()); put(x, y); was = false; }
    else { if (i && !was) { pa = cross(); put(Math.cos(pa), Math.sin(pa)); } const e = Math.atan2(y, x); if (!i) { pa = e; put(Math.cos(e), Math.sin(e)); } else rim(e); was = true; }
    px = x; py = y; pz = z;
  }
  g.closePath();
}
function lineTo(g, p, t, cx, cy, r) {                     // adds the part of a line in front of the horizon
  let on = false;
  for (let i = 0; i < p.length; i += 3) {
    const a = p[i], b = p[i + 1], c = p[i + 2], q = c * t.cl + a * t.sl;
    if (b * t.sp + q * t.cp < 0) { on = false; continue; }
    const X = cx + (a * t.cl - c * t.sl) * r, Y = cy - (b * t.cp - q * t.sp) * r;
    if (on) g.lineTo(X, Y); else { g.moveTo(X, Y); on = true; }
  }
}

/* ---------- stations ---------- */
/* Anyone can add a station to the directory, so an address must be an ordinary public one: not the device itself, not the home
   network (routers, printers, cameras), no name and password inside. A public name can still lead inside; the Android app
   looks that up as well (MainActivity.java), and the iPhone app checks for itself (Player.swift). */
let atHome = false;                                       // true only when the page itself runs on localhost, for the tests
const developing = on => { atHome = !!on; };
function web(u) {
  if (typeof u !== 'string' || u.length > 2000 || !/^https?:\/\//i.test(u)) return '';
  let p; try { p = new URL(u); } catch { return ''; }
  if (p.username || p.password) return '';
  const h = p.hostname.toLowerCase().replace(/\.$/, '');
  if (atHome && h === 'localhost') return u;
  const v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h);              // URL has already turned 2130706433, 0x7f.1 and the like into this form
  if (v4) { const a = +v4[1], b = +v4[2];
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b < 128) || (a === 198 && (b === 18 || b === 19)) ? '' : u; }
  if (h.startsWith('[') || !h.includes('.')) return '';    // bare IPv6 addresses, and names only a home network knows
  return /\.(local|localhost|internal|lan|home|arpa|corp|intranet)$/.test(h) ? '' : u;
}
const idOk = id => /^[\w-]{1,64}$/.test(id) && !(id in {});   // "__proto__" and friends would hit JavaScript's own machinery
function norm(r) {                                        // a Radio Browser record -> the short form the app keeps
  if (!r || typeof r !== 'object' || !idOk(String(r.stationuuid || ''))) return null;
  const url = web(r.url_resolved) || web(r.url);
  if (!url) return null;
  const la = r.geo_lat == null ? NaN : +r.geo_lat, lo = r.geo_long == null ? NaN : +r.geo_long;
  const ok = Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(Math.abs(la) < .01 && Math.abs(lo) < .01);
  return { id: String(r.stationuuid), n: String(r.name || '').trim().slice(0, 120) || 'Unnamed station', u: url, u2: web(r.url), h: web(r.homepage),
    c: /^[A-Z]{2}$/.test(r.countrycode) ? r.countrycode : '', s: String(r.state || '').trim().slice(0, 60),
    t: String(r.tags || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean).slice(0, 12).join(', ').slice(0, 200),
    k: String(r.codec || '').slice(0, 20), b: count(r.bitrate), p: count(r.clickcount), hls: +r.hls ? 1 : 0, la: ok ? la : null, lo: ok ? lo : null };
}

function count(n) { return Number.isFinite(+n) && +n > 0 ? Math.min(Math.floor(+n), 1e15) : 0; }

/* ---------- what was saved, or comes from a backup, is checked like anything from outside ---------- */
const MOST = 2000;                                        // favourites, and stations with a problem
const back = r => r && typeof r === 'object' ? norm({ stationuuid: r.id, name: r.n, url_resolved: r.u, url: r.u2, homepage: r.h, countrycode: r.c, state: r.s, tags: r.t, codec: r.k, bitrate: r.b, clickcount: r.p, hls: r.hls, geo_lat: r.la, geo_long: r.lo }) : null;
function stations(list, most) {
  const out = [], seen = new Set();
  for (const r of Array.isArray(list) ? list : []) { const s = back(r); if (s && !seen.has(s.id)) { seen.add(s.id); out.push(s); if (out.length >= most) break; } }
  return out;
}
/* Folders of favourites: [{ n: name, s: [station ids] }]. A favourite is in one folder or in none. */
const FOLDERS = 100;
const folderName = x => typeof x === 'string' ? [...x.replace(/[\u0000-\u001f\u007f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, 40).join('').trim() : '';
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
function folders(list, favs) {
  const free = new Set(favs.map(s => s.id)), out = [];
  for (const f of Array.isArray(list) ? list : []) {
    const n = folderName(f && f.n); if (!n || out.some(o => sameName(o.n, n))) continue;
    out.push({ n, s: (Array.isArray(f.s) ? f.s : []).filter(id => free.delete(id)) });
    if (out.length >= FOLDERS) break;
  }
  return out;
}
/* puts stations in a folder, or in none when there is no name, and takes them out of where they were */
function file(all, name, ids) {
  for (const f of all) f.s = f.s.filter(id => !ids.includes(id));
  const f = name && all.find(f => sameName(f.n, name)); if (f) f.s.push(...ids);
}
/* folders from a backup: those with a name already here are joined, and a station already filed here stays where it is */
function joinFolders(all, more, favs) {
  const filed = new Set(all.flatMap(f => f.s));
  for (const f of folders(more, favs)) {
    const s = f.s.filter(id => !filed.has(id)), to = all.find(o => sameName(o.n, f.n));
    if (to) to.s.push(...s); else if (all.length < FOLDERS) all.push({ n: f.n, s });
  }
}
function issues(d) {
  const out = {}; let n = 0;
  for (const e of d && typeof d === 'object' ? Object.values(d) : []) {
    const s = back(e && e.s), k = {}; if (!s || !e.k || typeof e.k !== 'object') continue;
    for (const q in PROBLEMS) { const o = e.k[q]; if (o && typeof o === 'object') k[q] = { at: count(o.at) || 1, n: count(o.n) || 1, by: o.by === 'you' ? 'you' : 'app' }; }
    if (Object.keys(k).length) { out[s.id] = { s, k }; if (++n >= MOST) break; }
  }
  return out;
}
function restore(d) {
  d = d && typeof d === 'object' ? d : {};
  const flag = k => d[k] === undefined ? {} : { [k]: d[k] ? 1 : 0 };
  const favs = stations(d.favs, MOST);
  return { favs, folders: folders(d.folders, favs), recent: stations(d.recent, 30), issues: issues(d.issues), vol: typeof d.vol === 'number' && d.vol >= 0 && d.vol <= 100 ? d.vol : 80,
    key: d.key === undefined ? true : !!d.key, ...flag('keyset'), ...flag('open'), ...flag('ball'), ...flag('cast'), view: d.view === 'scope' ? 'scope' : 'spectrum',
    ...(['en', 'es', 'da'].includes(d.lang) ? { lang: d.lang } : {}),
    ...(['globe', 'map', 'fav', 'recent', 'prob'].includes(d.pane) ? { pane: d.pane } : {}) };
}

/* ---------- categories: tags first, then the station's name; a station can be in several ---------- */
const CATEGORIES = [
  ['News', 'news|noticia|nachrichten|notizie|actualit|новост|\\binfo(rmation|rmativ[oa])?s?\\b|current affairs'],
  ['Talk and culture', 'talk|speech|spoken|conversation|cultur|kultur|podcast|hörspiel|drama|documentary|comedy|educat|hablada'],
  ['Sport', 'sport|deport|football|futbol|fútbol|soccer|baseball'],
  ['Religious', 'christian|cristian|gospel|catholic|católic|catolic|religi|islam|quran|qur\'an|coran|worship|bible|evangel|jesus|church|iglesia'],
  ['Pop and hits', '\\bpop\\b|top ?40|\\bhits?\\b|\\bchr\\b|charts|adult contemporary|\\bhot ac\\b|k-?pop|j-?pop|schlager|поп|variété|chanson'],
  ['Rock and metal', '\\brock\\b|metal|punk|grunge|\\bindie\\b|alternative|(^|[^а-я])рок'],
  ['Dance and electronic', 'electro|techno|\\bhouse\\b|trance|\\bdance\\b|\\bedm\\b|dubstep|drum ?(and|&|n) ?bass|\\bdnb\\b|\\bclub\\b'],
  ['Hip-hop, R&B and soul', 'hip.?hop|\\brap\\b|r&b|\\brnb\\b|\\bsoul\\b|\\bfunk\\b|motown|\\bdisco\\b|urban'],
  ['Jazz and blues', 'jazz|\\bblues\\b|\\bswing\\b|big ?band'],
  ['Classical', '\\bclassical\\b|klassik|classique|clásica|clasica|classica\\b|\\bopera\\b|orchestra|symphon|baroque'],
  ['Latin', '\\blatin|salsa|reggaeton|cumbia|bachata|merengue|vallenato|tropical|ranchera|\\bbanda\\b|grupera|norteñ|regional mexican|\\btango\\b|samba|sertanejo|\\bmpb\\b|bossa'],
  ['Folk and country', '\\bfolk|traditional|\\bcountry\\b|bluegrass|americana|\\bworld music\\b|celtic|volksmusik|laïko|laika\\b'],
  ['Reggae', 'reggae(?!ton)|\\bdub\\b|\\bska\\b|dancehall'],
  ['Ambient and chill', 'ambient|chill|lounge|relax|easy listening|meditat|lo-?fi|new age|\\bsleep\\b'],
  ['Oldies', 'oldies|\\b[5-9]0\'?s\\b|\\banni [5-9]0|retro|classic (hits|rock)|nostalgi|golden'],
  ['Local and community', 'community|local (radio|news|programming)|\\blocal\\b|public radio|college|university|universi|campus|student|comunitari|radio locale'],
  ['General and variety', 'full service|variety|variedad|entertainment|entretenimiento|\\bmisc|\\bmixed?\\b|general|eclectic|freeform'],
].map(([name, re]) => ({ name, re: new RegExp(re, 'i') }));
const OTHER = 'Not categorised';
function categories(s) {
  if (s._g) return s._g;
  let g = CATEGORIES.filter(c => c.re.test(s.t)).map(c => c.name);
  if (!g.length) g = CATEGORIES.filter(c => c.re.test(s.n)).map(c => c.name);
  return s._g = g.length ? g : [OTHER];
}

/* ---------- is the station inside the country it says it is in? ---------- */
const NEAR_KM = 60;                                       // coasts, borders and coarse outlines
/* Places where borders are disputed or drawn differently from country codes: a station in either counts as right. */
const ALSO = { UA: ['RU'], RU: ['UA'], MA: ['EH'], EH: ['MA'], IL: ['PS'], PS: ['IL'], RS: ['XK'], XK: ['RS'], CN: ['TW', 'HK', 'MO', 'IN'], TW: ['CN'], HK: ['CN'], MO: ['CN'],
  IN: ['PK', 'CN'], PK: ['IN'], CY: ['XC'], TR: ['XC'], SO: ['XS'], AR: ['FK'], FK: ['AR'], US: ['PR', 'GU', 'VI', 'AS', 'MP'], GB: ['IM', 'JE', 'GG'], DK: ['GL', 'FO'], NL: ['CW', 'AW', 'SX'], FI: ['AX'], AU: ['NF'],
  FR: ['MF', 'BL', 'PF', 'NC', 'PM', 'WF'], GE: ['RU'] };
function unroll(ring) {                                   // make rings that cross the date line continuous
  let off = 0, prev = null;
  return ring.map(([a, b]) => { if (prev !== null) { if (a - prev > 180) off -= 360; else if (a - prev < -180) off += 360; } prev = a; return [a + off, b]; });
}
function makeShapes(features, isoToNum) {                 // country code -> [{ring,x0,x1,y0,y1}]
  const byId = {}, extra = { Kosovo: 'XK', 'N. Cyprus': 'XC', Somaliland: 'XS' }, out = {};
  const rings = g => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map(p => {
    const ring = unroll(p[0]); let x0 = 1e3, x1 = -1e3, y0 = 1e3, y1 = -1e3;
    for (const [x, y] of ring) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return { ring, x0, x1, y0, y1 }; });
  for (const f of features) { if (!f.geometry) continue; const r = rings(f.geometry), key = extra[f.properties.name];
    if (key) out[key] = r; else if (f.id != null) byId[f.id] = (byId[f.id] || []).concat(r); }
  for (const c in isoToNum) if (byId[isoToNum[c]]) out[c] = byId[isoToNum[c]];
  return out;
}
function kmOutside(rings, lon, lat, limit) {              // 0 inside, else km to the outline (stops at limit)
  const kx = 111.32 * Math.cos(lat * R), ky = 110.57, padY = limit / ky, padX = limit / Math.max(kx, 5);
  let best = Infinity;
  for (const { ring, x0, x1, y0, y1 } of rings) for (const d of [0, 360, -360]) {
    const x = lon + d;
    if (x < x0 - padX || x > x1 + padX || lat < y0 - padY || lat > y1 + padY) continue;
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const ax = ring[i][0], ay = ring[i][1], bx = ring[j][0], by = ring[j][1];
      if ((ay > lat) !== (by > lat) && x < (bx - ax) * (lat - ay) / (by - ay) + ax) inside = !inside;
      const ux = (bx - ax) * kx, uy = (by - ay) * ky, vx = (x - ax) * kx, vy = (lat - ay) * ky, q = ux * ux + uy * uy;
      const t = q ? Math.max(0, Math.min(1, (ux * vx + uy * vy) / q)) : 0, e = Math.hypot(vx - t * ux, vy - t * uy);
      if (e < best) best = e;
    }
    if (inside) return 0;
  }
  return best;
}
function misplaced(s, shapes) {                           // true only when we can tell
  if (s.la == null || !s.c || !shapes[s.c]) return false;
  for (const c of [s.c, ...(ALSO[s.c] || [])]) if (shapes[c] && kmOutside(shapes[c], s.lo, s.la, NEAR_KM) <= NEAR_KM) return false;
  return true;
}

/* ---------- the problem record: { stationId: { s: station, k: { kind: { at, n, by } } } } ---------- */
const PROBLEMS = {
  silent: { name: 'No answer', help: 'The stream did not start on the last try.' },
  blocked: { name: 'Blocked here', help: 'The station streams without encryption, which this browser refuses. The phone apps can usually play it.' },
  place: { name: 'Wrong location', help: 'The dot is outside the country the station belongs to, or you reported it.' },
  site: { name: 'Wrong website', help: 'You reported that the website link is wrong or dead.' },
  content: { name: 'Wrong station', help: 'You reported that something else is playing.' },
};
function mark(rec, s, kind, by, at) {
  const e = rec[s.id] || (rec[s.id] = { s, k: {} }), o = e.k[kind];
  e.s = s; e.k[kind] = { at, n: (o ? o.n : 0) + 1, by };
}
function unmark(rec, id, kinds) {
  const e = rec[id]; if (!e) return false;
  let hit = false;
  for (const k of kinds) if (e.k[k]) { delete e.k[k]; hit = true; }
  if (!Object.keys(e.k).length) delete rec[id];
  return hit;
}
const failure = (urls, pageIsHttps) => pageIsHttps && urls.length && urls.every(u => /^http:/i.test(u)) ? 'blocked' : 'silent';

/* ---------- which city names fit on the screen ---------- */
/* cities: [name, lat, lon, country, population in thousands, capital], largest first (capitals count five-fold). */
const minPop = zoom => 12000 / Math.pow(zoom, 1.8);       // thousands
function pickCities(cities, toXY, W, H, zoom, width, taken, max) {
  const out = [], floor = minPop(zoom), boxes = taken.slice();
  for (const c of cities) {
    if (c[4] * (c[5] ? 5 : 1) < floor) break;
    const [x, y] = toXY(c);
    if (x < 4 || x > W - 4 || y < 8 || y > H - 8) continue;
    const w = width(c), b = [x - 5, y - 9, x + 9 + w, y + 9];
    if (b[2] > W) continue;
    if (boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
    boxes.push(b); out.push({ c, x, y });
    if (out.length >= max) break;
  }
  return out;
}
const fold = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss');
function findCity(cities, q) {
  const f = fold(q.trim()).replace(/aa/g, 'a'); if (f.length < 3) return null;
  let start = null;
  for (const c of cities) { const n = c._f || (c._f = fold(c[0]).replace(/aa/g, 'a')); if (n === f) return c; if (!start && n.startsWith(f)) start = c; }
  return start;
}

/* ---------- the spectrum analyser: how loud each band of notes is ---------- */
const LOW = 50, HIGH = 16000;                             // Hz, spread evenly by octave as the ear hears them
const bandAt = hz => Math.log(hz / LOW) / Math.log(HIGH / LOW);
/* db: the FFT, one level in dB for each step of rate / (2 * db.length) Hz. Returns n levels in dB, low notes first. */
function bands(db, rate, n) {
  const step = rate / 2 / db.length, out = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = LOW * Math.pow(HIGH / LOW, i / n) / step, b = LOW * Math.pow(HIGH / LOW, (i + 1) / n) / step;
    let v;
    if (b - a < 1.5) { const m = (a + b) / 2, k = Math.min(db.length - 2, Math.floor(m)); v = db[k] + (db[k + 1] - db[k]) * (m - k); }   // low notes: narrower than the FFT, so in between
    else { v = -Infinity; for (let k = Math.ceil(a); k < b && k < db.length; k++) if (db[k] > v) v = db[k]; }
    out[i] = Number.isFinite(v) ? v + 3 * Math.log2(Math.sqrt(a * b) * step / 1000) : -200;                                                    // +3 dB an octave: music falls by about that much
  }
  return out;
}

/* ---------- the oscilloscope: one steady screenful of the signal ---------- */
/* buf: samples from -1 to 1. Starts at a rising zero crossing, so the wave stands still instead of jittering. */
function trace(buf, n, gain) {
  const half = buf.length >> 1, step = half / n, out = new Array(n);
  let s = 0;
  for (let i = 1; i < half; i++) if (buf[i - 1] < 0 && buf[i] >= 0) { s = i; break; }
  for (let i = 0; i < n; i++) out[i] = Math.max(-1, Math.min(1, buf[s + Math.floor(i * step)] * gain));
  return out;
}
const peak = buf => { let p = 0; for (const v of buf) { const a = Math.abs(v); if (a > p) p = a; } return p; };

/* ---------- releases of the phone apps ---------- */
function newer(a, b) {                                    // is version a newer than b?
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
/* have: the version installed. A release says in its notes up to which version it cannot install over the old app. */
function latest(releases, have, kind = 'apk') {                               // the repository holds other apps too, so go by the tag
  let best = null;
  for (const r of Array.isArray(releases) ? releases : []) {
    const m = /^world-radio-map-v(\d+\.\d+\.\d+)$/.exec(r.tag_name || ''), f = (r.assets || []).find(x => String(x.name || '').endsWith('.' + kind));
    if (!m || !f || r.draft || r.prerelease || !/^https:\/\/github\.com\/kathuman\//.test(f.browser_download_url || '')) continue;
    if (!best || newer(m[1], best.version)) best = { version: m[1], url: f.browser_download_url, date: String(r.published_at || '').slice(0, 10), body: String(r.body || '') };
  }
  if (best) { const m = /version (\d+\.\d+\.\d+) or older/i.exec(best.body); best.reinstall = m ? !newer(have || '0.0.0', m[1]) : /uninstall/i.test(best.body); delete best.body; }
  return best;
}

/* ---------- what a speaker needs to be told about a stream ---------- */
function mime(codec, url, hls) {
  const c = (codec || '') + ' ' + (/\.(mp3|aac|aacp|ogg|opus|flac|m4a)(\?|$)/i.exec(url) || [''])[0];
  return hls || /\.m3u8(\?|$)/i.test(url) ? 'application/x-mpegurl' : /ogg|opus|vorbis/i.test(c) ? 'audio/ogg' : /flac/i.test(c) ? 'audio/flac' : /aac|m4a/i.test(c) ? 'audio/aac' : 'audio/mpeg';
}

const api = { developing, back, stations, issues, restore, MOST, FOLDERS, folderName, sameName, folders, file, joinFolders, invert, vec, turn, see, unsee, pack, inSight, ringTo, lineTo, mime, LOW, HIGH, bandAt, bands, trace, peak, newer, latest, proj, web, norm, CATEGORIES, OTHER, categories, makeShapes, kmOutside, misplaced, NEAR_KM, PROBLEMS, mark, unmark, failure, minPop, pickCities, findCity, fold, unroll };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RadioCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
