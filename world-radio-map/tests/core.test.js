// The logic behind World Radio Map: node tests/core.test.js
const fs = require('fs'), path = require('path'), C = require('../src/core.js'), topo = require('../vendor/topojson-client.min.js');
const D = f => path.join(__dirname, '..', f), json = f => JSON.parse(fs.readFileSync(D(f), 'utf8'));
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.error('FAIL', m); } };
const S = o => C.norm({ stationuuid: 'x', name: 'X', url: 'https://a.test/s', ...o });

// stations from the directory
ok(C.norm(null) === null && C.norm({ stationuuid: 'a', url: 'javascript:alert(1)' }) === null, 'only web streams');
ok(S({ homepage: 'javascript:alert(1)' }).h === '', 'only web links');
ok(S({ geo_lat: 0, geo_long: 0 }).la === null, '0,0 is a missing location');
ok(S({ geo_lat: 95, geo_long: 0 }).la === null && S({ geo_lat: '55.7', geo_long: 12 }).la === 55.7, 'coordinates are checked');
ok(S({ url: 'http://a.test', url_resolved: 'https://b.test' }).u === 'https://b.test', 'the resolved stream comes first');

// addresses: only ordinary public ones
for (const u of ['https://stream.dr.dk/p3', 'http://1.2.3.4:8000/live', 'https://172.32.0.1/', 'http://100.128.0.1/', 'https://xn--rksmrgs-5wao1o.se/', 'http://local.radio.fm/']) ok(C.web(u) === u, 'allowed: ' + u);
for (const u of ['http://192.168.0.1/', 'http://10.1.2.3', 'http://127.1/', 'http://017700000001/', 'http://172.16.0.1/', 'http://172.31.9.9/', 'http://100.64.0.1/', 'http://0/', 'http://224.0.0.1/', 'http://localhost/', 'http://LOCALHOST./', 'http://a.localhost/', 'http://router.lan/', 'http://[::ffff:10.0.0.1]/', 'http://a:b@x.fm/', 'ftp://x.fm/', 'https://' + 'a'.repeat(2100) + '.fm', 5, null]) ok(C.web(u) === '', 'refused: ' + String(u).slice(0, 40));
{ const r = C.restore({ favs: [{ id: 'a', n: 'A', u: 'https://x.fm/' }, { id: 'a', n: 'twice', u: 'https://x.fm/' }, { id: 'toString', n: 'B', u: 'https://x.fm/' }], vol: 55, pane: 'fav', ball: 1, other: 'x', issues: { a: { s: { id: 'a', n: 'A', u: 'https://x.fm/' }, k: { silent: { at: 1767225600000, n: 2, by: 'you' }, evil: { at: 1 } } } } });
  ok(r.favs.length === 1 && r.vol === 55 && r.pane === 'fav' && r.ball === 1 && !('other' in r), 'saved data keeps what is known');
  ok(r.issues.a.k.silent.at === 1767225600000 && r.issues.a.k.silent.by === 'you' && !r.issues.a.k.evil, 'and the problem record');
  const s = S({ name: 'Ü', tags: 'jazz', geo_lat: 1, geo_long: 2, homepage: 'https://h.fm/' }); ok(JSON.stringify(C.back(s)) === JSON.stringify(s), 'a station survives saving unchanged'); }

// projection: symmetric, and the equator is as wide as published (0.8707 pi)
ok(Math.abs(C.proj(180, 0)[0] - .8707 * Math.PI) < 1e-12 && C.proj(30, 40)[0] === -C.proj(-30, 40)[0] && C.proj(0, 40)[1] === -C.proj(0, -40)[1], 'projection');

// and back again, and the globe
for (const [a, b] of [[12.57, 55.68], [-179, -60], [120, 80], [0, 0], [-70.67, -33.45]]) { const [x, y] = C.invert(...C.proj(a, b)); ok(Math.abs(x - a) < 1e-9 && Math.abs(y - b) < 1e-9, `the flat map can be read back at ${a}, ${b}`); }
{ const t = C.turn(-70.67, -33.45), at = (lo, la) => C.see(...C.vec(lo, la), t), m = at(-70.67, -33.45), dk = at(12.57, 55.68);
  ok(Math.abs(m[0]) < 1e-9 && Math.abs(m[1]) < 1e-9 && Math.abs(m[2] - 1) < 1e-9, 'the chosen place faces the viewer');
  ok(dk[2] < 0 && at(-60, -33)[0] > 0 && at(-70.67, 0)[1] > 0, 'Copenhagen is behind the globe from Santiago; east is right, north is up');
  const u = C.unsee(...at(-60, -20).slice(0, 2), t); ok(Math.abs(u[0] + 60) < 1e-9 && Math.abs(u[1] + 20) < 1e-9 && C.unsee(.9, .9, t) === null, 'a point on the disc leads back to its place');
  // a cap of 30 degrees around a place: its area in front must be right however much of it is behind the horizon
  const cap = off => { const line = []; for (let i = 0; i <= 360; i += 2) { const e = i * Math.PI / 180, c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6); line.push([off + Math.atan2(s * Math.cos(e), c) * 180 / Math.PI, Math.asin(s * Math.sin(e)) * 180 / Math.PI]); }
    const q = [], g = { moveTo: (x, y) => q.push([x, y]), lineTo: (x, y) => q.push([x, y]), closePath() {} }; C.ringTo(g, C.pack(line).p, C.turn(0, 0), 0, 0, 1);
    let a = 0; q.forEach((p, i) => { const r = q[(i + 1) % q.length]; a += p[0] * r[1] - r[0] * p[1]; }); return Math.abs(a / 2); };
  const count = off => { const m = C.vec(off, 0); let n = 0, k = 400; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const x = (i + .5) / k * 2 - 1, y = (j + .5) / k * 2 - 1, d = 1 - x * x - y * y; if (d > 0 && x * m[0] + y * m[1] + Math.sqrt(d) * m[2] > Math.cos(Math.PI / 6)) n++; } return n * 4 / k / k; };
  for (const off of [0, 50, 75, 90, 105, 125]) ok(Math.abs(cap(off) - count(off)) < .004, `area in front at ${off} degrees: ${cap(off).toFixed(3)} against ${count(off).toFixed(3)}`); }

// categories
const cat = (t, name = 'X') => C.categories(S({ tags: t, name })).join('|');
for (const [t, want] of [['jazz,smooth', 'Jazz and blues'], ['classic rock', 'Rock and metal|Oldies'], ['classical', 'Classical'], ['reggaeton', 'Latin'], ['reggae', 'Reggae'], ['noticias', 'News'],
  ['hip hop', 'Hip-hop, R&B and soul'], ['gospel', 'Religious'], ['80s', 'Oldies'], ['usa,florida', C.OTHER], ['', C.OTHER], ['popular culture', 'Talk and culture'], ['поп-музыка', 'Pop and hits']]) ok(cat(t) === want, `category of "${t}": ${cat(t)}`);
ok(cat('', 'Radio Swiss Jazz') === 'Jazz and blues', 'the name decides when the tags say nothing');
ok(cat('news', 'Jazz FM') === 'News', 'tags win over the name');

// location check, on real places
const w = json('data/countries-50m.json'), sh = C.makeShapes(topo.feature(w, w.objects.countries).features, json('data/iso.json'));
const at = (c, la, lo) => C.misplaced(S({ countrycode: c, geo_lat: la, geo_long: lo }), sh);
for (const [c, la, lo, m] of [['DK', 55.68, 12.57, 'Copenhagen'], ['DK', 55.1, 14.7, 'Bornholm'], ['CL', -33.45, -70.67, 'Santiago'], ['CL', -27.11, -109.35, 'Easter Island'], ['US', 21.3, -157.86, 'Honolulu'], ['US', 51.88, -176.65, 'Adak'],
  ['FJ', -16.8, 179.98, 'Taveuni'], ['FJ', -16.8, -179.98, 'Taveuni, other side of the date line'], ['RU', 66.2, -169.8, 'Chukotka'], ['NL', 52.37, 4.9, 'Amsterdam'], ['GP', 16.2, -61.5, 'Guadeloupe (no outline)'],
  ['UA', 44.95, 34.1, 'Simferopol'], ['MA', 27.15, -13.2, 'Laayoune'], ['CY', 35.33, 33.32, 'Kyrenia'], ['', 0.5, 0.5, 'no country given']]) ok(!at(c, la, lo), m + ' is accepted');
for (const [c, la, lo, m] of [['DE', 44.46, 17.73, 'a German station in Bosnia'], ['US', 51.3, 10.1, 'a US station in Germany'], ['IE', 50.6, -6.6 - 8, 'an Irish station in the Atlantic'], ['DK', -55.68, 12.57, 'a flipped latitude'], ['CL', -70.67, -33.45, 'swapped coordinates']]) ok(at(c, la, lo), m + ' is caught');
ok(C.kmOutside(sh.DK, 9.5, 56.2, 60) === 0, 'inside means 0 km');
{ const sq = [{ ring: [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], x0: 0, x1: 1, y0: 0, y1: 1 }]; ok(Math.abs(C.kmOutside(sq, 0.5, 1.3, 60) - .3 * 110.57) < .01, 'distance to the outline'); }

// the problem record
const rec = {}, s = S({});
C.mark(rec, s, 'silent', 'app', 1); C.mark(rec, s, 'silent', 'app', 2); C.mark(rec, s, 'site', 'you', 3);
ok(rec.x.k.silent.n === 2 && rec.x.k.silent.at === 2 && rec.x.k.site.by === 'you', 'problems are counted and dated');
ok(C.unmark(rec, 'x', ['silent', 'blocked']) && rec.x.k.site && !rec.x.k.silent, 'a station that plays again keeps your own report');
ok(C.unmark(rec, 'x', ['site']) && !rec.x && !C.unmark(rec, 'x', ['site']), 'the last mark removes the entry');
ok(C.failure(['http://a'], true) === 'blocked' && C.failure(['http://a'], false) === 'silent' && C.failure(['http://a', 'https://a'], true) === 'silent', 'blocked and silent are told apart');

// cities
const cities = json('data/cities.json');
ok(cities.length > 30000 && cities.every(c => c.length === 6 && Math.abs(c[1]) <= 90 && Math.abs(c[2]) <= 180), 'city file');
ok(cities.every((c, i) => !i || c[4] * (c[5] ? 5 : 1) <= cities[i - 1][4] * (cities[i - 1][5] ? 5 : 1)), 'cities are sorted by weight');
const view = (la, lo, zoom) => { const k = 180 * zoom, [cx, cy] = C.proj(lo, la); return C.pickCities(cities, c => { const [x, y] = C.proj(c[2], c[1]); return [(x - cx) * k + 500, (y - cy) * k + 350]; }, 1000, 700, zoom, c => c[0].length * 7, [], 60); };
const v = view(55.9, 11, 40), nm = v.map(o => o.c[0]);
ok(nm.includes('Copenhagen') && nm.includes('Odense') && nm.includes('Aalborg'), 'Denmark shows its cities: ' + nm.slice(0, 8));
ok(v.every((a, i) => v.every((b, j) => i >= j || a.x + 9 + a.c[0].length * 7 <= b.x - 5 || b.x + 9 + b.c[0].length * 7 <= a.x - 5 || Math.abs(a.y - b.y) >= 18)), 'city names never overlap');
ok(view(55.9, 11, 3).length < 60 && view(55.9, 11, 3).every(o => o.c[4] > 300), 'only large cities when zoomed out');
ok(['Aarhus', 'århus', 'arhus'].every(q => C.findCity(cities, q)[3] === 'DK'), 'search ignores accents and spelling of å');
ok(C.findCity(cities, 'Santiago')[3] === 'CL' && C.findCity(cities, 'sao pau')[3] === 'BR' && C.findCity(cities, 'zz') === null, 'city search');

// the spectrum analyser: a pure note must land in its own band
{ const rate = 48000, bins = 2048, step = rate / 2 / bins, note = hz => Float32Array.from({ length: bins }, (_, k) => -20 - 12 * Math.abs(k - hz / step));
  for (const hz of [80, 220, 1000, 4000, 12000]) { const v = C.bands(note(hz), rate, 40), i = v.indexOf(Math.max(...v)); ok(Math.abs(i + .5 - C.bandAt(hz) * 40) <= 1.2, `${hz} Hz is drawn in band ${i}`); }
  ok(C.bandAt(50) === 0 && C.bandAt(16000) === 1, 'the scale runs from 50 to 16,000 Hz');
  ok(C.bands(new Float32Array(bins).fill(-Infinity), rate, 40).every(v => v === -200) && C.bands(note(100), 22050, 40).length === 40, 'silence and slow sample rates'); }

// the oscilloscope
{ const N = 4096, f = p => Float32Array.from({ length: N }, (_, i) => .1 * Math.sin(i / 20 + p)), a = C.trace(f(0), 200, 9), b = C.trace(f(2), 200, 9);
  ok(Math.abs(Math.max(...a) - .9) < .02 && a.every((v, i) => Math.abs(v - b[i]) < .06), 'the wave stands still whatever the phase');
  ok(C.trace(f(0), 50, 99).every(v => v >= -1 && v <= 1) && C.trace(new Float32Array(N), 50, 9).every(v => v === 0) && Math.abs(C.peak(f(0)) - .1) < 1e-3, 'loud is clipped, silence is flat'); }

// what a speaker is told
for (const [k, u, h, want] of [['MP3', 'http://a/x', 0, 'audio/mpeg'], ['AAC+', 'http://a/x', 0, 'audio/aac'], ['UNKNOWN', 'http://a/x.ogg?z', 0, 'audio/ogg'], ['', 'http://a/x', 0, 'audio/mpeg'], ['AAC', 'http://a/x', 1, 'application/x-mpegurl'], ['AAC', 'http://a/l.m3u8', 0, 'application/x-mpegurl'], ['FLAC', 'http://a/', 0, 'audio/flac']]) ok(C.mime(k, u, h) === want, `${k} ${u} is ${want}`);
ok(/^[0-9a-f]{64}\n$/.test(fs.readFileSync(D('android/key.sha256'), 'utf8')), 'the fingerprint of the one signing key');

// updates of the Android app
ok(C.newer('0.10.0', '0.9.9') && C.newer('1.0', '0.9.9') && !C.newer('0.4.0', '0.4.0') && !C.newer('0.3.9', '0.4.0'), 'versions compare as numbers');
{ const rel = (tag, o = {}) => ({ tag_name: tag, published_at: '2026-12-31T10:00:00Z', body: '', assets: [{ name: 'a.apk', browser_download_url: 'https://github.com/kathuman/x/' + tag }], ...o });
  const l = C.latest([rel('other-app-v9.0.0'), rel('world-radio-map-v0.9.0'), rel('world-radio-map-v0.10.0', { body: 'If you have version 0.4.0 or older: uninstall it first.' }), rel('world-radio-map-v0.11.0', { draft: true }), rel('world-radio-map-v0.12.0', { assets: [] }),
    rel('world-radio-map-v0.13.0', { assets: [{ name: 'a.apk', browser_download_url: 'https://evil.test/a.apk' }] })], '0.4.0');
  ok(l.version === '0.10.0' && l.reinstall && l.date === '2026-12-31', 'the newest real release of this app wins');
  ok(!C.latest([rel('world-radio-map-v0.6.0', { body: 'If you have version 0.4.0 or older: uninstall it first.' })], '0.5.0').reinstall && C.latest([rel('world-radio-map-v0.4.0', { body: 'uninstall it' })], '0.3.0').reinstall, 'only old keys need a reinstall');
  ok(C.latest([]) === null && C.latest({ message: 'rate limit' }) === null, 'no release, no crash'); }

// release: one version everywhere
const ver = fs.readFileSync(D('app.js'), 'utf8').match(/VERSION='([\d.]+)'/)[1];
for (const f of ['index.html', 'about.html', 'about.es.html', 'about.da.html']) for (const m of fs.readFileSync(D(f), 'utf8').matchAll(/\?v=([\d.]+)/g)) ok(m[1] === ver, `${f} asks for version ${m[1]}, not ${ver}`);
ok(fs.readFileSync(D('index.html'), 'utf8').includes('v' + ver), 'the version label');
if (fs.existsSync(D('android/app/build.gradle'))) ok(fs.readFileSync(D('android/app/build.gradle'), 'utf8').includes(`versionName "${ver}"`), 'the Android version');
if (fs.existsSync(D('ios/WorldRadioMap.xcodeproj/project.pbxproj'))) ok(fs.readFileSync(D('ios/WorldRadioMap.xcodeproj/project.pbxproj'), 'utf8').includes(`MARKETING_VERSION = ${ver};`), 'the iPhone version');
{ const r = [{ tag_name: 'world-radio-map-v9.0.0', assets: ['a.apk', 'b.ipa'].map(name => ({ name, browser_download_url: 'https://github.com/kathuman/x/' + name })) }]; ok(C.latest(r, '0.8.0', 'ipa').url.endsWith('b.ipa') && C.latest(r, '0.8.0').url.endsWith('a.apk'), 'each phone app finds its own file'); }
/* ---------- languages ---------- */
{
  const X = require('../src/i18n.js'), gaps = t => (t.match(/\{\d\}/g) || []).sort().join(), app = fs.readFileSync(D('app.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/ .*$/gm, '');
  const html = fs.readFileSync(D('index.html'), 'utf8'), body = html.slice(html.indexOf('<body>')).replace(/<h1>.*?<\/h1>/, '');
  const bad = X.TEXTS.filter(t => t.length !== 3 || t.some(x => !x || x !== x.trim()) || gaps(t[0]) !== gaps(t[1]) || gaps(t[0]) !== gaps(t[2]));
  ok(!bad.length, 'every text is in Spanish and Danish with the same gaps ' + bad.map(t => t[0]));
  ok(new Set(X.TEXTS.map(t => t[0])).size === X.TEXTS.length, 'no text is listed twice');
  const lit = [...app.matchAll(/'((?:\\.|[^'\\\n])*)'/g)].map(m => m[1].replace(/\\n/g, '\n').replace(/\\(.)/g, '$1'));
  const own = ['use strict', 'Polygon', 'HTTP ', 'Unexpected answer', 'World radio map', 'World Radio Map', 'stream failed, readable ', 'too slow', 'NotAllowedError', 'NotSupportedError', 'not a public address', 'Escape', 'PLAYING', 'BUFFERING', 'IDLE', 'ERROR', '.brand h1,script'];
  const left = lit.filter(x => /[A-Za-z]{3,}/.test(x) && (/^[A-Z]/.test(x) || /[a-z] [a-z]/.test(x)) && !/[<{=]|^#/.test(x) && !X.has(x) && !own.includes(x));
  ok(!left.length, 'no text in app.js is missing from the languages: ' + left);
  const page = [...body.matchAll(/>([^<>]+)<|(?:aria-label|title|placeholder)="([^"]+)"/g)].map(m => (m[1] || m[2]).trim()).filter(x => /[A-Za-z]{3,}/.test(x));
  ok(page.length > 90 && page.every(x => X.has(x) || x === 'Radio Browser'), 'nor in index.html: ' + page.filter(x => !X.has(x)));
  ok([...C.CATEGORIES.map(c => c.name), C.OTHER, ...Object.values(C.PROBLEMS).flatMap(p => [p.name, p.help])].every(X.has), 'categories and problems are translated');
  const java = fs.readFileSync(D('android/app/src/main/java/com/kathuman/worldradiomap/CastLink.java'), 'utf8'), says = [...java.matchAll(/"radioCastHelp", "([^"]+)"/g)].map(m => m[1]);
  ok(says.length === 2 && says.every(X.has), "and so is what the Android app's Cast link says");
  const ids = l => [...fs.readFileSync(D('android/app/src/main/res/values' + l + '/strings.xml'), 'utf8').matchAll(/name="(\w+)"/g)].map(m => m[1]).join();
  ok(ids('') && ids('') === ids('-es') && ids('') === ids('-da'), 'the Android app has the same texts in each language');
  ok(X.choose(['da-DK', 'en'], undefined) === 'da' && X.choose(['fr', 'es-CL', 'en']) === 'es' && X.choose(['nb-NO', 'de']) === 'en' && X.choose(['da'], 'es') === 'es' && X.choose(['da'], 'xx') === 'da' && X.choose(undefined) === 'en', "the reader's language, unless another was chosen");
  ok(C.restore({ lang: 'da' }).lang === 'da' && C.restore({ lang: '<b>' }).lang === undefined, 'the choice is remembered, and only a real one');
  const cities = JSON.parse(fs.readFileSync(D('data/cities.json'))), names = new Set(cities.map(c => c[0]));
  ok(X.CITIES.every(t => t.length === 3 && names.has(t[0])), 'every renamed city exists ' + X.CITIES.filter(t => !names.has(t[0])).map(t => t[0]));
  ok(X.city('da', 'Copenhagen', 'DK') === 'København' && X.city('es', 'London', 'CA') === 'London' && X.city('es', 'London', 'GB') === 'Londres' && X.city('es', 'Florence', 'US') === 'Florence' && X.city('en', 'Rome', 'IT') === 'Rome', 'cities get their Spanish and Danish names, their namesakes do not');
  const bones = f => [...fs.readFileSync(D(f), 'utf8').split('<section')].slice(1).join('').match(/<(\/?\w+)[^>]*>/g).join('');
  ok(bones('about.html') === bones('about.es.html') && bones('about.html') === bones('about.da.html'), 'the three About pages have the same sections, links and marks');
}

/* ---------- folders of favourites ---------- */
{
  const st = id => ({ id, n: id, u: 'https://a.example/' + id, c: 'DK', t: '' }), favs = ['a', 'b', 'c', 'd'].map(st);
  const r = C.restore({ favs, folders: [{ n: '  Morning \u202e\n news ', s: ['a', 'gone', 'a', 5] }, { n: 'morning news', s: ['b'] }, { n: '', s: ['b'] }, null, 7, { n: 'Jazz', s: ['a', 'b'] }, { n: 'Empty', s: 'x' }] }).folders;
  ok(JSON.stringify(r) === JSON.stringify([{ n: 'Morning news', s: ['a'] }, { n: 'Jazz', s: ['b'] }, { n: 'Empty', s: [] }]), 'saved folders are checked: clean names, no twins, real favourites, each in one folder ' + JSON.stringify(r));
  ok(C.restore({ favs }).folders.length === 0 && C.restore({ folders: '<b>' }).folders.length === 0, 'earlier versions had none');
  ok(C.restore({ folders: Array.from({ length: 300 }, (_, i) => ({ n: 'f' + i })) }).folders.length === C.FOLDERS, 'at most ' + C.FOLDERS);
  ok([...C.folderName('🎷'.repeat(60))].length === 40, 'a long name is cut between characters');
  C.file(r, 'JAZZ', ['a', 'c']); ok(r[0].s.length === 0 && r[1].s.join() === 'b,a,c', 'moving takes a station out of its old folder'); C.file(r, '', ['a']); ok(r[1].s.join() === 'b,c', 'or out of all');
  C.joinFolders(r, [{ n: 'jazz', s: ['d', 'gone'] }, { n: 'New', s: ['b', 'a'] }], favs); ok(r[1].s.join() === 'b,c,d' && r[3].n === 'New' && r[3].s.join() === 'a', 'a backup adds to folders and leaves filed stations where they are');
}

console.log(`${n - bad} of ${n} checks pass`); process.exit(bad ? 1 : 0);
