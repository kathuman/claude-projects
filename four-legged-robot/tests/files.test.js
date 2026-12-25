// Run with: node tests/files.test.js
// The 3D model, print files, build guide and page must agree with each other.
import fs from "fs";
const url = (f) => new URL("../" + f, import.meta.url), text = (f) => fs.readFileSync(url(f), "utf8");
let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log("FAIL " + name, detail ?? ""); } };

// ---------- model ----------
const glb = fs.readFileSync(url("models/robot.glb")), robot = JSON.parse(text("models/robot.json"));
check("robot.glb is a complete GLB", glb.toString("latin1", 0, 4) === "glTF" && glb.readUInt32LE(8) === glb.length);
const gltf = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12))), names = gltf.nodes.map((n) => n.name);
for (const j of robot.joints) check(`model has the pivot ${j.name}`, names.includes("joint:" + j.name));
check("12 servos in the model", names.filter((n) => /_servo$/.test(n)).length === 12, names);

// ---------- print files ----------
const stls = fs.readdirSync(url("print/stl"));
for (const f of stls) {
  const b = fs.readFileSync(url("print/stl/" + f)), n = b.readUInt32LE(80);
  check(f + " is a complete binary STL", n > 0 && b.length === 84 + 50 * n);
  let low = Infinity; const size = [0, 1, 2].map((k) => { let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) for (let v = 0; v < 3; v++) { const x = b.readFloatLE(84 + 50 * i + 12 + 12 * v + 4 * k); lo = Math.min(lo, x); hi = Math.max(hi, x); }
    if (k === 2) low = lo; return hi - lo; });
  check(f + " stands on the bed", Math.abs(low) < 0.01, low);
  check(f + " fits a 256 mm bed", size.every((s) => s < 256), size);
}
check("three print plates", fs.readdirSync(url("print")).filter((f) => f.endsWith(".3mf")).length === 3);

// ---------- build guide: every printed CAD part, with its own settings ----------
const guide = text("BUILD.md");
for (const f of fs.readdirSync(url("cad/source")).filter((f) => f.endsWith(".part"))) {
  const s = text("cad/source/" + f), p = s.match(/made by print\(walls: (\d+), infill: (\d+)/);
  if (!p) continue;
  const name = s.match(/part "([^"]+)"/)[1], row = guide.split("\n").find((l) => l.startsWith(`| ${name} | ${p[1]} |`));
  check(`build guide lists ${name} at ${p[2]}% infill`, !!row && row.includes(p[2] + "%"), row);
}

// ---------- drawings ----------
const sheets = fs.readdirSync(url("drawings")).filter((f) => f.endsWith(".svg")).sort(), release = text("app.js").match(/const VERSION = "([\d.]+)"/)[1];
check("seven drawing sheets", sheets.length === 7, sheets);
for (const [i, f] of sheets.entries()) {
  const s = text("drawings/" + f);
  check(`${f} is numbered and marked for this version`, s.includes(`Sheet ${i + 1} of 7`) && s.includes(`Design ${release}<`));
  check(`${f} says it is untested`, s.includes("NOT BUILT OR TESTED"));
  check(`the page shows ${f}`, text("index.html").includes(`src="drawings/${f}"`));
  check(`${f} has no broken numbers`, !/NaN|Infinity/.test(s));
}
const leg = text("drawings/" + sheets[2]);
for (const kind of ["swing", "hip", "knee"]) { const j = robot.joints.find((x) => x.name === "front_left." + kind); for (const v of [j.rest, j.min, j.max]) check(`the leg sheet gives ${kind} ${v}`, leg.includes(`>${v}°<`)); }

// ---------- links and versions ----------
for (const page of ["index.html", "BUILD.md", "README.md"])
  for (const [, link] of text(page).matchAll(/(?:href="|src="|\]\()(?!https?:|data:|#|\.\.\/)([^")?#]+)/g)) check(`${page} link ${link} exists`, fs.existsSync(url(link)));
const version = text("app.js").match(/const VERSION = "([\d.]+)"/)[1];
for (const f of ["index.html", "app.js", "src/gait.js", "src/torque_view.js"]) for (const [, v] of text(f).matchAll(/\?v=([\d.]+)/g)) check(`${f} asks for version ${version}`, v === version, v);

console.log(`files: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
