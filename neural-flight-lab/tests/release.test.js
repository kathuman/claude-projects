// Neural Flight Lab — release checks. Run with: node neural-flight-lab/tests/release.test.js
// Every local script, stylesheet and module import carries ?v=<the app's version>, so a browser never mixes a new
// page with an old cached script; every file it names exists.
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
}

// info bubbles: every section of the page has a text, and every text leads to a section of the about page
const { INFO } = await import("../src/info.js"), about = read("about.html");
const keys = [...html.matchAll(/data-info="([^"]+)"/g)].map((m) => m[1]);
check("every section has an info text, and no text is unused", keys.length >= 16 && keys.every((k) => INFO[k]) && Object.keys(INFO).every((k) => keys.includes(k)), keys.length + " sections");
check("every panel and control group is a section", (html.match(/class="(panel|tile)[ "]/g) || []).length === (html.match(/class="(panel|tile)[ "][^>]*data-info/g) || []).length);
check("every info text links to a section of about.html", Object.values(INFO).every((v) => about.includes(`<section id="${v[2]}">`)));
check("about.html: every contents link has a target", [...about.matchAll(/href="#([^"]+)"/g)].every((m) => about.includes(`id="${m[1]}"`)));
check("about.html uses the current stylesheet", about.includes("style.css?v=" + version));

console.log(`release: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
