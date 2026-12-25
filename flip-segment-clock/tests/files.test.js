// Run with: node tests/files.test.js
// The 3D model, print files, build guide and page must agree with each other.
import fs from "fs";
const url = (f) => new URL("../" + f, import.meta.url), text = (f) => fs.readFileSync(url(f), "utf8");
let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log("FAIL " + name, detail ?? ""); } };

// ---------- model ----------
const glb = fs.readFileSync(url("models/clock.glb")), { joints } = JSON.parse(text("models/clock.json"));
check("clock.glb is a complete GLB", glb.toString("latin1", 0, 4) === "glTF" && glb.readUInt32LE(8) === glb.length);
const { nodes } = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
check("60 joints", joints.length === 60, joints.length);
for (const j of joints) { const n = nodes.find((n) => n.name === "joint:" + j.name); check(`model has parts on ${j.name}`, n?.children.length > 0); }
check("28 bars in the model", nodes.filter((n) => /\.bar_[a-g]\.white$/.test(n.name)).length === 28);

// ---------- print files and build guide ----------
const plates = fs.readdirSync(url("print"));
check("a test digit and seven plates", plates.length === 8, plates);
for (const f of plates) { const b = fs.readFileSync(url("print/" + f)); check(f + " is a complete 3MF", b.readUInt32LE(0) === 0x04034b50 && b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])) > 0); }
const guide = text("BUILD.md");
for (const f of fs.readdirSync(url("cad/source")).filter((f) => f.endsWith(".part"))) {
  const s = text("cad/source/" + f), p = s.match(/made by print\(walls: (\d+), infill: (\d+)/);
  if (!p) continue;
  const name = s.match(/part "([^"]+)"/)[1];
  check(`build guide lists ${name}`, guide.includes(`| ${name} | ${p[1]} | ${p[2]}% |`));
}
// the pins in the guide are the firmware's
const pins = [...text("firmware/flip_clock/config.h").match(/COIL_PINS.*/)[0].matchAll(/\{\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+)\s*\}/g)].map((m) => m.slice(1).join(", "));
const sensors = text("firmware/flip_clock/config.h").match(/SENSOR_PINS.*\{(\d+), (\d+), (\d+), (\d+)\}/).slice(1);
check("build guide has the sensor pins", guide.includes(sensors.slice(0, 3).join(", ") + " and " + sensors[3]), sensors);
check("four motors' pins in the firmware", pins.length === 4, pins);
for (const p of pins) check(`build guide has pins ${p}`, guide.includes(p + "."));

// ---------- links and versions ----------
for (const page of ["index.html", "BUILD.md", "README.md"])
  for (const [, link] of text(page).matchAll(/(?:href="|src="|\]\()(?!https?:|data:|#|\.\.\/)([^")?#]+)/g)) check(`${page} link ${link} exists`, fs.existsSync(url(link)));
const version = text("app.js").match(/const VERSION = "([\d.]+)"/)[1];
for (const f of ["index.html", "app.js", "src/cams.js"]) for (const [, v] of text(f).matchAll(/\?v=([\d.]+)/g)) check(`${f} asks for version ${version}`, v === version, v);

console.log(`files: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
