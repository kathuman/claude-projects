// Run with: node tests/mechanism.test.js
// The page's cam, lever and bar motion against the CAD model: its poses, and the grooves drawn in the cam parts.
import fs from "fs";
import { SEGMENTS, LEVER, STEP, pose, lit, forwardTo, digitAt, Drums } from "../src/mechanism.js";
const text = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log("FAIL " + name, detail ?? ""); } };

// ---------- poses from the CAD tool, which shows 12:34 ----------
const { joints } = JSON.parse(text("models/clock.json")), at = Object.fromEntries(joints.map((j) => [j.name, j.rest]));
for (const [digit, shown] of [["hour_tens", 1], ["hour_ones", 2], ["minute_tens", 3], ["minute_ones", 4]]) {
  const d = digit + "_digit.";
  check(`${digit} drum is at ${shown}`, at[d + "turn"] === shown * STEP, at[d + "turn"]);
  for (const s of SEGMENTS) {
    const p = pose(s, shown * STEP);
    check(`${d}${s} bar`, Math.abs(p.bar - at[d + "flip_" + s]) < 0.5, [p.bar, at[d + "flip_" + s]]);
    check(`${d}${s} lever`, Math.abs(p.lever - at[d + "swing_" + s]) < 0.01, [p.lever, at[d + "swing_" + s]]);
  }
}

// ---------- the lever's pin stays in the middle of the groove cut in its cam, all the way round ----------
const drawn = JSON.parse(text("models/cams.json"));
const pair = String.raw`\[(-?[\d.]+)(?: mm)?, (-?[\d.]+)(?: mm)?\]`;
for (const s of SEGMENTS) {
  const cam = text(`cad/source/cam_${s}.part`), lever = text(`cad/source/lever_${s}.part`);
  const loop = (name) => [...cam.match(new RegExp(name + String.raw` = spline\(\[(\[.*?\])\]`))[1].matchAll(new RegExp(pair, "g"))].map((m) => [+m[1], +m[2]]);
  const outer = loop("outer"), inner = loop("inner");
  check(`cam ${s} has both groove walls`, outer.length > 50 && inner.length > 50, [outer.length, inner.length]);
  const gap = (loop, p) => Math.min(...loop.map((a, i) => { const b = loop[(i + 1) % loop.length], dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]); }));
  const pin = lever.match(new RegExp(String.raw`sketch (?:pin|stub)\w* on [^\n]*center: ` + pair)).slice(1).map(Number);
  const pivot = lever.match(/frame pivot = place\(origin: \[(-?[\d.]+) mm, [^,]+, (-?[\d.]+) mm/).slice(1).map(Number);
  check(`lever ${s} has the CAD's pin and post`, String(LEVER[s].pin) === String(pin) && String(LEVER[s].pivot) === String(pivot), [LEVER[s], pin, pivot]);
  const drawnLoop = (d) => d.flat().join(), round = (l) => l.map((p) => p.map((v) => +v.toFixed(2)));
  check(`cams.json has the CAD's groove ${s}`, drawnLoop(drawn[s].slice(0, 2).map(round)) === drawnLoop([outer, inner].map(round)));
  let worst = 0;
  for (let drum = 0; drum < 360; drum += 1.5) {
    const turn = (v, a) => { const c = Math.cos(a * Math.PI / 180), n = Math.sin(a * Math.PI / 180); return [c * v[0] - n * v[1], n * v[0] + c * v[1]]; };
    const q = turn([pin[0] - pivot[0], pin[1] - pivot[1]], pose(s, drum).lever), p = turn([q[0] + pivot[0], q[1] + pivot[1]], -drum);
    worst = Math.max(worst, Math.abs(gap(outer, p) - gap(inner, p)) / 2);
  }
  check(`pin ${s} is centred in its groove`, worst < 0.12, worst.toFixed(3) + " mm off");
}

// ---------- digits and drums ----------
for (let d = 0; d < 10; d++) check(`digit ${d} shows its bars`, SEGMENTS.every((s) => pose(s, d * STEP).bar < 1 === lit(s, d)));
check("9 to 0 is one step forward", forwardTo(9 * STEP, 0) === 360);
check("0 to 9 goes the long way", forwardTo(0, 9) === 9 * STEP);
const run = (from, to) => { const d = new Drums(from); d.show(to); let t = 0, most = 0, back = false;
  while (d.moving && t < 60) { const old = [...d.at]; d.tick(0.02); t += 0.02; const step = d.at.map((a, i) => a - old[i]); if (d.moving) { back ||= step.some((x) => x < 0); most = Math.max(most, step.filter((x) => x > 0).length); } }
  return { t, most, back, shown: d.at.map(digitAt).join("") }; };
const ten = run([0, 9, 5, 9], [1, 0, 0, 0]);
check("09:59 to 10:00 ends right", ten.shown === "1000", ten);
check("at most two drums move, never backward", ten.most <= 2 && !ten.back, ten);
check("09:59 to 10:00 takes about 6 s, as in the firmware's test", ten.t > 5 && ten.t < 7.5, ten.t);

console.log(`mechanism: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
