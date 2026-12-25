// Run with: node tests/kinematics.test.js
// The page's kinematics against the CAD kernel's own poses, the inverse against the forward, and every movement
// against the joint limits.
import fs from "fs";
import { LEGS, feet, legAngles, restPose, clampPose, THIGH, SHIN } from "../src/kinematics.js";
import { trot, dance, TROT } from "../src/gait.js";
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), "utf8"));
const robot = read("../models/robot.json"), posed = read("./fixtures/posed.json");
let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log("FAIL " + name, detail ?? ""); } };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

check("12 joints", robot.joints.length === 12);
for (const j of robot.joints) {
  check(j.name + " rests inside its limits", j.min < j.rest && j.rest < j.max);
  check(j.name + " axis is a unit vector", Math.abs(Math.hypot(...j.axis) - 1) < 1e-9);
}
const moved = feet(robot, posed.pose);
for (const leg of LEGS) check(leg + " foot is where the CAD kernel puts it", dist(moved[leg], posed.feet[leg]) < 1e-3, [moved[leg], posed.feet[leg]]);

const at = (n) => robot.joints.find((j) => j.name === n).origin;
const across = (p, q, k) => { const d = p.map((v, i) => v - q[i]), n = d[0] * k[0] + d[1] * k[1] + d[2] * k[2]; return Math.hypot(...d.map((v, i) => v - n * k[i])); };
const hipAxis = robot.joints.find((j) => j.name === "front_left.hip").axis;
check("thigh length matches the CAD model", Math.abs(across(at("front_left.knee"), at("front_left.hip"), hipAxis) - THIGH) < 1e-3);
check("shin length matches the CAD model", Math.abs(across(robot.feet.front_left, at("front_left.knee"), hipAxis) - SHIN) < 1e-3);
for (let back = -35; back <= 35; back += 7) for (let down = 80; down <= 112; down += 8) {
  const a = legAngles(back, down), r = Math.PI / 180;
  const y = THIGH * Math.sin(a.hip * r) + SHIN * Math.sin((a.hip - a.knee) * r), z = THIGH * Math.cos(a.hip * r) + SHIN * Math.cos((a.hip - a.knee) * r);
  check(`leg angles reach ${back}, ${down}`, Math.hypot(y - back, z - down) < 1e-6, [y, z]);
}
// upright leg: the whole-robot model must agree with the two-link one
const pose = { ...restPose(robot) }; const a = legAngles(20, 95);
Object.assign(pose, { "front_left.swing": 0, "front_left.hip": a.hip, "front_left.knee": a.knee });
const f = feet(robot, pose).front_left;
check("two-link and full models agree", Math.abs(f[1] - (at("front_left.hip")[1] + 20)) < 0.05, f);

for (const [name, move] of [["trot", trot], ["dance", dance]]) for (let t = 0; t < 3.6; t += 0.005) {
  const p = move(t), c = clampPose(robot, p);
  const over = Object.keys(p).filter((k) => Math.abs(p[k] - c[k]) > 1e-9);
  if (over.length || Object.keys(p).length !== 12) { check(`${name} stays inside the joint limits`, false, [t, over]); break; }
  if (name === "trot") {
    const z = LEGS.map((l) => feet(robot, p)[l][2]).sort((x, y) => x - y);
    if (z[1] - z[0] > 1.5) { check("trot keeps two feet on the floor", false, [t, z]); break; }
  }
}
check("trot steps are periodic", LEGS.every((l) => dist(feet(robot, trot(0.1))[l], feet(robot, trot(0.1 + TROT.period))[l]) < 1e-6));
console.log(`kinematics: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
