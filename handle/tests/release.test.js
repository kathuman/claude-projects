// Handle — release checks. Run with: node handle/tests/release.test.js
// Every local script, stylesheet and module import carries ?v=<the app's version>, so a browser never mixes a new
// page with an old cached script; every file it names exists; and the code downloaded from CDNs is pinned to a version.
import fs from "fs";
import path from "path";
const dir = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
let pass = 0, fail = 0;
function check(name, cond, detail) { if (cond) pass++; else fail++; if (!cond || process.env.VERBOSE) console.log((cond ? "ok   " : "FAIL ") + name + (detail !== undefined ? "  → " + detail : "")); }
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");

const version = read("app.js").match(/var VERSION = "([^"]+)"/)[1];
check("the app has a version", /^\d+\.\d+\.\d+$/.test(version), version);

const html = read("index.html");
const local = [...html.matchAll(/<script[^>]+src="([^"]+)"/g), ...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)].map((m) => m[1]).filter((u) => !/^(https?:)?\/\//.test(u));
const stale = local.filter((u) => !u.endsWith("?v=" + version));
check("index.html: every local script and stylesheet carries ?v=" + version, local.length >= 2 && !stale.length, stale.join(", ") || local.join(", "));
check("index.html: every file it loads exists", local.every((u) => fs.existsSync(path.join(dir, u.split("?")[0]))));

for (const f of ["app.js", ...fs.readdirSync(path.join(dir, "src")).map((f) => "src/" + f)]) {
  const imports = [...read(f).matchAll(/from "(\.[^"]+)"/g)].map((m) => m[1]);
  const bad = imports.filter((u) => !u.endsWith("?v=" + version));
  check(f + ": every local import carries ?v=" + version, !bad.length, bad.join(", ") || imports.length + " imports");
  const missing = imports.filter((u) => !fs.existsSync(path.join(dir, path.dirname(f), u.split("?")[0])));
  check(f + ": every local import exists", !missing.length, missing.join(", "));
  const cdn = [...read(f).matchAll(/https:\/\/cdn\.jsdelivr\.net\/npm\/((?:@[^\/"]+\/)?[^\/"]+)/g)].map((m) => m[1]);
  check(f + ": CDN code is pinned to a version", cdn.every((p) => /@\d+\.\d+\.\d+/.test(p)), cdn.join(", ") || "none");
}
check("the importmap points at the vendored three.js", fs.existsSync(path.join(dir, "vendor/three/three.module.js")) && html.includes('"three": "./vendor/three/three.module.js"'));
for (const s of [...html.matchAll(/<option value="(models\/[^"]+)"/g)].map((m) => m[1])) check("sample " + s + " exists", fs.existsSync(path.join(dir, s)));

console.log(`release: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
