// Neural Flight Lab — gains, comparison and robustness. Run with: node neural-flight-lab/tests/control.test.js
import { Pend, Duo, Plane, Net } from "../src/core.js";
import { CHECKPOINTS } from "../src/checkpoints.js";
import { fallen, gains, pid, level, rig, rng, trial, grade, NORMAL, SWEEPS } from "../src/control.js";
let pass = 0, fail = 0;
function check(name, cond, detail) { if (cond) pass++; else fail++; if (!cond || process.env.VERBOSE) console.log((cond ? "ok   " : "FAIL ") + name + (detail !== undefined ? "  → " + detail : "")); }
const net = (P, k) => { const n = new Net(P.inputs.length, P.outputs.length, CHECKPOINTS[k].h.at(-1)[1]); return (x) => n.run(x); };
const near = (a, b, t) => Math.abs(a - b) <= t * Math.max(1e-9, Math.abs(b));

// a controller whose gains are known must give those gains back
{ const k = [[30, 8], [2, 4]], f = (x) => [(x[4] * 4 + .2 * (k[0][0] * Math.atan2(x[1], x[2]) + k[0][1] * x[3] * 8 + k[1][0] * x[0] * 3 + k[1][1] * x[4] * 4)) / 4], g = gains(Pend, f).pairs;
  check("pendulum: known gains are recovered", g.flat().every((v, i) => near(v, k.flat()[i], 1e-3)), JSON.stringify(g)); }
{ const k = [[.02, .03], [2.5, .6]], f = (x) => [.1 + k[0][0] * x[0] * 80 - k[0][1] * x[1] * 15 - k[1][0] * x[2] * .5 - k[1][1] * x[3], 0], g = gains(Plane, f).pairs;
  check("airplane: known gains are recovered", g.flat().every((v, i) => near(v, k.flat()[i], 1e-3)), JSON.stringify(g)); }

const NP = net(Pend, "pend"), NA = net(Plane, "plane"), gp = gains(Pend, NP), ga = gains(Plane, NA);
// the PID controller must agree with the network close to the operating point
{ let w = 0; for (const [a, b, c, d] of [[.01, 0, 0, 0], [0, .02, 0, 0], [0, 0, .05, 0], [0, 0, 0, .05], [-.01, .01, -.03, .02]]) { const x = [a / 3, Math.sin(b), Math.cos(b), c / 8, d / 4]; w = Math.max(w, Math.abs(NP(x)[0] - pid(Pend, gp)(x)[0])); }
  check("pendulum PID equals the network near upright", w < .01, w.toFixed(4)); }
{ let w = 0; for (let i = 0; i < 5; i++) for (const s of [-.02, .02]) { const x = [...ga.x0]; x[i] += s; const a = NA(x), b = pid(Plane, ga)(x); w = Math.max(w, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])); }
  check("airplane PID equals the network near level flight", w < .01, w.toFixed(4)); }
{ const s = level(300); for (let i = 0; i < 600; i++) Plane.step(s, Plane.teach(Plane.sense(s)), 1 / 60); check("level(h) really is level flight", Math.abs(s.h - 300) < 1 && Math.abs(s.vz) < .1, s.h.toFixed(2)); }

// what the gains can and cannot do
const PP = (ki) => pid(Pend, gp, ki), PA = (ki) => pid(Plane, ga, ki);
check("the pendulum gains recover from a shove", trial(Pend, PP(), "shove").ok);
check("they cannot swing the pole up; the network can", !trial(Pend, PP(), "swing").ok && trial(Pend, NP, "swing").ok);
check("the airplane gains climb 40 m", trial(Plane, PA(), "climb").ok);
check("they cannot take off; the network can", !trial(Plane, PA(), "takeoff").ok && trial(Plane, NA, "takeoff").ok);

// a disturbance leaves a steady error that only an integral term removes; the size follows from the balance of forces
{ const w = 1, r = trial(Pend, PP(), "shove", { wind: w }), th = -Math.atan(w / 9.81), want = Math.abs(gp.pairs[0][0] * th / gp.pairs[1][0]);
  check("pendulum in wind: the steady error is P(angle)·θ / P(position), θ = atan(wind/g)", near(r.steady, want, .03), r.steady.toFixed(3) + " m vs " + want.toFixed(3));
  const i = trial(Pend, PP(1.5), "shove", { wind: w }); check("an I term removes it", i.ok && i.steady < .1 && i.steady < r.steady / 10, i.steady.toFixed(3)); }
{ const r = trial(Plane, PA(), "climb", { wind: 3 }), i = trial(Plane, PA(.003), "climb", { wind: 3 }); check("airplane in rising air: the same", r.steady > 3 && i.ok && i.steady < .5, r.steady.toFixed(2) + " → " + i.steady.toFixed(2)); }

// two poles
const ND = net(Duo, "duo"), gd = gains(Duo, ND), PD = (ki) => pid(Duo, gd, ki);
{ const k = [[180, 9], [-240, -38], [-3, -7]], f = (x) => [(x[5] * 4 + .2 * (k[0][0] * x[1] * .5 + k[0][1] * x[3] * 4 + k[1][0] * x[2] * .5 + k[1][1] * x[4] * 4 + k[2][0] * x[0] * 3 + k[2][1] * x[5] * 4)) / 4], g = gains(Duo, f).pairs;
  check("double: known gains are recovered", g.flat().every((v, i) => near(v, k.flat()[i], 1e-3)), JSON.stringify(g)); }
{ let w = 0; for (let i = 0; i < 6; i++) for (const s of [-.02, .02]) { const x = Array(6).fill(0); x[i] = s; w = Math.max(w, Math.abs(ND(x)[0] - PD()(x)[0])); } check("double: the PID equals the network near upright", w < .02, w.toFixed(4)); }
for (const t of ["shove", "bent", "side"]) check("double: network, teacher and PID all pass " + t, [ND, Duo.teach, PD()].every((c) => trial(Duo, c, t).ok));
{ const w = .5, r = trial(Duo, PD(), "shove", { wind: w }), th = -Math.atan(w / 9.81), p = gd.pairs, want = Math.abs((p[0][0] + p[1][0]) * th / p[2][0]), i = trial(Duo, PD(.5), "shove", { wind: w });
  check("double in wind: the steady error follows from the gains, and an I term removes it", near(r.steady, want, .03) && i.ok && i.steady < .1, r.steady.toFixed(3) + " m vs " + want.toFixed(3) + " → " + i.steady.toFixed(3)); }

// fairness and conditions
{ const a = trial(Pend, NP, "shove", { noise: .03 }), b = trial(Pend, NP, "shove", { noise: .03 }); check("the same test twice gives the same run, noise included", a.y.every((v, i) => v === b.y[i])); }
{ const s = Pend.start(1), c = { ...NORMAL.pend, delay: 3 }, r = rig(Pend, s, c, rng(1)); const seen = []; for (let i = 1; i <= 6; i++) { r.act([i / 10]); seen.push(s.u[0]); } check("a delay of 3 steps applies each command 3 steps late", seen.join() === "0,0,0,0.1,0.2,0.3", seen.join()); c.delay = 0; r.act([.7]); check("removing the delay takes effect at once", s.u[0] === .7); }
{ const g = rng(5); let m = 0, v = 0; for (let i = 0; i < 20000; i++) { const x = g(); m += x / 20000; v += x * x / 20000; } check("the noise has mean 0 and standard deviation 1", Math.abs(m) < .03 && Math.abs(v - 1) < .04, m.toFixed(3) + ", " + v.toFixed(3)); }
{ const T = (L) => { const s = Pend.start(Math.PI + .05); s.L = L; let last = null, t = []; for (let i = 0; i < 1500; i++) { const a = s.a - Math.PI; Pend.step(s, [0], 1 / 60); if (a < 0 && s.a >= Math.PI) { if (last !== null) t.push(s.t - last); last = s.t; } } return t.reduce((a, b) => a + b, 0) / t.length; };
  check("a 2 m pole swings √2 times slower than a 1 m pole", near(T(2) / T(1), Math.SQRT2, .01), (T(2) / T(1)).toFixed(4)); }
{ const fall = (m) => { const s = Plane.start(); s.ground = false; s.h = 400; s.vx = 50; s.m = m; Plane.step(s, [0, -1], 1 / 60); return s.vz; }; check("a heavier airplane sinks faster at the same speed", fall(1700) < fall(850)); }

// robustness
for (const [k, P, f] of [["pend", Pend, NP], ["duo", Duo, ND], ["plane", Plane, NA]]) { const S = SWEEPS[k];
  check(k + ": every sweep has 12 values, and includes normal where there is one", S.every((s) => s.values.length === 12 && (s.start || (k === "plane" && s.id === "wind") || s.values.includes(NORMAL[k][s.id]))));
  check(k + ": the network passes everything under normal conditions", S.filter((s) => !s.start).every((s) => grade(P, () => f, s, NORMAL[k][s.id]) === 2)); }
{ const s = SWEEPS.pend[0], g = s.values.map((v) => grade(Pend, () => PP(), s, v)); check("the pendulum gains hold for small tilts and fail for large ones, with one boundary", g[0] === 2 && g.at(-1) === 0 && g.every((v, i) => !i || v <= g[i - 1]), g.join("")); }

console.log(`control: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
