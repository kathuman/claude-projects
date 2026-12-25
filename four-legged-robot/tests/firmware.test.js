// Run with: node tests/firmware.test.js   (needs g++)
// Compiles the robot's program for this computer, runs it against simulated hardware, and compares its walking with the
// page's: the same foot paths, inside the joint limits, no faster than a servo can turn.
import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { LEGS, KINDS, feet } from "../src/kinematics.js";
import { trot, TROT } from "../src/gait.js";

const here = path.dirname(fileURLToPath(import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "walker-"));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
const robot = JSON.parse(fs.readFileSync(path.join(here, "../models/robot.json"), "utf8"));
const build = (out, ...args) => { execFileSync("g++", ["-std=gnu++11", "-Wall", "-Wextra", "-O1", ...args, "-o", path.join(tmp, out)], { cwd: here, stdio: "inherit" }); return path.join(tmp, out); };
let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log("FAIL " + name, detail ?? ""); } };

// ---------- the whole program on simulated hardware ----------
for (const password of ["", "test-only-123"]) {                         // the remote off, then on
  const fw = path.join(tmp, "firmware/walker"), config = path.join(fw, "config.h");
  fs.cpSync(path.join(here, "../firmware/walker"), fw, { recursive: true });
  fs.writeFileSync(config, fs.readFileSync(config, "utf8").replace(/#define WIFI_PASSWORD .*/, `#define WIFI_PASSWORD "${password}"`));
  fs.cpSync(path.join(here, "mock"), path.join(tmp, "tests/mock"), { recursive: true });
  fs.copyFileSync(path.join(here, "robot_host.cpp"), path.join(tmp, "tests/robot_host.cpp"));
  try { process.stdout.write(execFileSync(build("robot", "-I" + path.join(tmp, "tests/mock"), path.join(tmp, "tests/robot_host.cpp"), path.join(fw, "robot.cpp")), { encoding: "utf8" })); pass++; }
  catch (e) { fail++; console.log(e.stdout || e.message); }
}

// ---------- the walking ----------
const names = LEGS.flatMap((l) => KINDS.map((k) => `${l}.${k}`)), at = new Map(robot.joints.map((j) => [j.name, j]));
const gait = build("gait", "firmware_host.cpp");
const run = (script) => execFileSync(gait, { input: script, encoding: "utf8" }).trim().split("\n").map((l) => l.split(" ").map(Number));
const pose = (row) => Object.fromEntries(names.map((n, i) => [n, row[i]]));

for (const [i, n] of names.entries()) check(`${n} rests and has its limits where the CAD model does`,
  run(`pulse ${i} ${at.get(n).rest}`)[0][0] === 1500 && ["min", "max"].every((m) => run(`pulse ${i} ${at.get(n)[m]}`)[0][0] === run(`pulse ${i} ${at.get(n)[m] + (m === "min" ? -9 : 9)}`)[0][0]
    && run(`pulse ${i} ${at.get(n)[m]}`)[0][0] !== run(`pulse ${i} ${at.get(n)[m] + (m === "min" ? 1 : -1)}`)[0][0]));

for (const [name, script] of Object.entries({
  forward: "drive 1 0\nrun 6", back: "drive -1 0\nrun 6", "turn left": "drive 0 -1\nrun 6", "turn right": "drive 0 1\nrun 6", curve: "drive 0.7 0.5\nrun 6",
  dance: "dance 1\nrun 6", "sudden changes": "drive 1 0\nrun 1.03\ndrive -1 0\nrun 0.5\ndrive 0 1\nrun 0.3\ndance 1\nrun 2\ndrive 1 1\nrun 1\nstop\nrun 1", nonsense: "drive nan 9\nrun 1\ndrive 99 -99\nrun 1",
})) {
  const rows = run(script);
  check(`${name} stays inside the joint limits`, rows.every((r) => r.every((v, i) => v >= at.get(names[i]).min && v <= at.get(names[i]).max)));
  check(`${name} never asks for more than 450 degrees a second`, rows.slice(1).every((r, k) => r.every((v, i) => Math.abs(v - rows[k][i]) <= 450 * 0.02 + 0.01)));
}

// Once up to speed, the robot's trot is the page's, whatever the phase. The drawn path briefly asks a knee for 587 deg/s;
// the robot holds every joint to 450, so it may lag by a degree or two there.
const steady = run("drive 1 0\nrun 6").slice(-15);
let best = Infinity;
for (let shift = 0; shift < TROT.period; shift += 0.0005) best = Math.min(best, Math.max(...steady.map((r, k) => { const p = trot(shift + k * 0.02); return Math.max(...names.map((n, i) => Math.abs(p[n] - r[i]))); })));
check("the page plays the robot's own trot", best < 2, best);

// a planted foot must push the right way: back to go forward (the head is toward -Y)
const push = (script, leg) => { const z = run(script).slice(-15).map((r) => feet(robot, pose(r))[leg]); let sum = 0;
  for (let k = 1; k < z.length; k++) if (Math.max(z[k][2], z[k - 1][2]) - Math.min(...z.map((p) => p[2])) < 1) sum += z[k][1] - z[k - 1][1]; return Math.sign(Math.round(sum)); };
for (const leg of LEGS) {
  const left = leg.endsWith("left");
  check(leg + " pushes back to go forward", push("drive 1 0\nrun 6", leg) === 1);
  check(leg + " pushes forward to go back", push("drive -1 0\nrun 6", leg) === -1);
  check(leg + " pushes the right way in a right turn", push("drive 0 1\nrun 6", leg) === (left ? 1 : -1));
}
const end = run("drive 1 0\nrun 2\nstop\nrun 2"), last = end.at(-1), base = run("run 3").at(-1);
check("stopping puts every foot back under the robot", last.every((v, i) => Math.abs(v - base[i]) < 0.5), last);
console.log(`firmware: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
