// Run with: node tests/torque.test.js
// The page's torque check must give the CAD tool's answers, and the page must quote the landing tests as solved.
import fs from "fs";
import zlib from "zlib";
import { torque, STALL } from "../src/torque.js";
const text = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log("FAIL " + name, detail ?? ""); } };
const near = (name, got, want, by) => check(name, Math.abs(got - want) <= by, `${got}, not ${want}`);

// the CAD tool's readings: bend, load, margin, knee, side, load at 2x
for (const [bend, load, margin, knee, side, spare] of [[73, 0, 2.6, 0.123, 0.0839, 0.206], [20, 0, 3.2, 0.0358, 0.0998, 2.35], [105, 0.5, 1.1, 0.284, 0.116, 0]]) {
  const t = torque(bend, 2, load), at = ` at ${bend} deg with ${load} kg`;
  near("margin" + at, t.margin, margin, 0.051); near("knee" + at, t.knee, knee, 0.0006); near("side" + at, t.side, side, 0.0006); near("spare load" + at, t.spare, spare, 0.006);
}
near("four feet halve the knee torque", torque(73, 4).knee, torque(73, 2).knee / 2, 1e-12);
near("carrying the spare load leaves 2x at the knee", STALL / torque(73, 2, torque(73).spare).knee, 2, 1e-9);
near("the standing pose keeps the foot under the hip", torque(73).hip, 37.5, 0.3);
near("stall matches the CAD project", STALL, parseFloat(JSON.parse(text("cad/tests/check-torque.json")).let.stall), 0);

// each landing test's saved answer holds the solver's safety factor
const page = text("index.html"), readme = text("README.md");
for (const part of ["shin", "thigh"]) {
  const raw = zlib.gunzipSync(Buffer.from(text(`cad/tests/${part}-landing.stress.txt`).split(",")[1], "base64")).toString("latin1");
  const factor = JSON.parse(raw.slice(0, raw.indexOf("\n"))).answer.figures[0].value, shown = String(Math.floor(factor * 100) / 100);
  const target = JSON.parse(text(`cad/tests/${part}-landing.test.json`)).target;
  check(`${part} meets its target`, factor >= target, factor);
  check(`the page quotes the ${part}'s factor`, page.includes(`id="${part}-factor">${shown}<`), shown);
  check(`the README quotes the ${part}'s factor`, new RegExp(part + " " + shown + "\\b", "i").test(readme), shown);
}
console.log(`torque: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
