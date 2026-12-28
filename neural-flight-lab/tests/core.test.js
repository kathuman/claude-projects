// Neural Flight Lab — model checks. Run with: node neural-flight-lab/tests/core.test.js
import { Pend, Duo, Plane, Net, Trainer, lqr } from "../src/core.js";
import { CHECKPOINTS } from "../src/checkpoints.js";
let pass = 0, fail = 0;
function check(name, cond, detail) { if (cond) pass++; else fail++; if (!cond || process.env.VERBOSE) console.log((cond ? "ok   " : "FAIL ") + name + (detail !== undefined ? "  → " + detail : "")); }
let seed = 7; Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// physics against results known without the simulator
{ const s = Pend.start(Math.PI + .05); let last = null, T = []; for (let i = 0; i < 1200; i++) { const a0 = s.a - Math.PI; Pend.step(s, [0], 1 / 60); const a1 = s.a - Math.PI; if (a0 < 0 && a1 >= 0) { if (last !== null) T.push(s.t - last); last = s.t; } }
  const m = T.reduce((a, b) => a + b, 0) / T.length, exact = 2 * Math.PI * Math.sqrt(1 / 9.81);
  check("a hanging pole swings with the period 2π√(L/g)", Math.abs(m / exact - 1) < .01, m.toFixed(3) + " s vs " + exact.toFixed(3)); }
{ const s = Pend.start(.01); let low = 1; for (let i = 0; i < 180; i++) { Pend.step(s, [0], 1 / 60); low = Math.min(low, Math.cos(s.a)); } check("an upright pole falls without control", low < -.95); }
{ const s = Pend.start(1); for (let i = 0; i < 600; i++) { Pend.step(s, [1], 1 / 60); } check("the cart stops at the end of its track", s.x <= 3 && s.hit, s.x); }
{ const s = Plane.start(); s.ground = false; s.h = 400; Plane.step(s, [0, -1], 1 / 60); check("released at rest, the airplane accelerates down at g", Math.abs(-s.vz * 60 / 9.81 - 1) < .01, (-s.vz * 60).toFixed(3)); }
{ const s = Plane.start(); for (let i = 0; i < 1800; i++) Plane.step(s, [0, -1], 1 / 60); check("without throttle it stays on the runway", s.ground && s.x < 1); }

// two poles against theory: hanging, equal poles have two pure swings, with ω² = (2 ∓ √2)·g/L and θ₂ = ±√2·θ₁
for (const [n, sg] of [["slow", 1], ["fast", -1]]) { const s = Duo.start(Math.PI + .02, Math.PI + sg * Math.SQRT2 * .02); let last = null, T = []; for (let i = 0; i < 900; i++) { const a = s.a - Math.PI, t0 = s.t; Duo.step(s, [0], 1 / 60); const b = s.a - Math.PI; if (a < 0 && b >= 0) { const t = t0 - a / (b - a) / 60; if (last !== null) T.push(t - last); last = t; } }
  const m = T.reduce((a, b) => a + b, 0) / T.length, exact = 2 * Math.PI / Math.sqrt((2 - sg * Math.SQRT2) * 9.81 / .5); check("two hanging poles: the " + n + " swing has its exact period", Math.abs(m / exact - 1) < .01, m.toFixed(4) + " s vs " + exact.toFixed(4)); }
{ const s = Duo.start(.01); let i = 0; while (Math.abs(s.b) < 1 && i < 600) { Duo.step(s, [0], 1 / 60); i++; } check("two upright poles fall in about a second without control", i > 30 && i < 120, (i / 60).toFixed(2)); }
// the teacher is optimal: changing any gain, either way, raises the cost it minimises
{ const K = lqr(), Q = [1, 1, 1, .1, .1, .1], cost = (k) => { let J = 0; for (const st of [[.01, 0, 0], [0, .01, 0], [0, 0, .05]]) { const s = Duo.start(st[0], st[1]); s.x = st[2]; for (let i = 0; i < 1200; i++) { const x = Duo.sense(s), u = -k.reduce((a, v, j) => a + v * x[j], 0); J += x.reduce((a, v, j) => a + Q[j] * v * v, 0) + 3 * u * u; Duo.step(s, [u], 1 / 60); } } return J; }, J0 = cost(K);
  let worse = 0; K.forEach((_, i) => { for (const f of [.97, 1.03]) { const k = [...K]; k[i] *= f; if (cost(k) > J0 * (1 - 1e-6)) worse++; } }); check("the two-pole teacher is optimal: every change of a gain costs more", worse === 12, worse + " of 12"); }

// backpropagation against finite differences, every weight
{ const n = new Net(5, 2), x = [.3, -.6, .2, .9, -.4], y = [.5, -.3], loss = () => n.run(x).reduce((a, o, i) => a + (o - y[i]) ** 2 / 2, 0);
  // the trainer adds .02 to the output slope so a saturated output can still learn; undo that part here
  n.run(x); const o = Array.from(n.act[3]); n.back(y); const g = Array.from(n.g); let worst = 0;
  for (let k = n.off[2]; k < n.w.length; k++) { const j = Math.floor((k - n.off[2]) / 9); g[k] *= (1 - o[j] ** 2) / (1 - o[j] ** 2 + .02); }
  for (let k = n.off[2]; k < n.w.length; k++) { const w = n.w[k], h = 1e-5; n.w[k] = w + h; const a = loss(); n.w[k] = w - h; const b = loss(); n.w[k] = w; worst = Math.max(worst, Math.abs((a - b) / 2 / h - g[k])); }
  check("output-layer gradients match finite differences", worst < 1e-7, worst.toExponential(1));
  const m = new Net(5, 1), yy = [.4], L = () => (m.run(x)[0] - yy[0]) ** 2 / 2; m.run(x); const q = m.act[3][0], f = (1 - q * q) / (1 - q * q + .02); m.back(yy); let w2 = 0;
  for (let k = 0; k < m.w.length; k++) { const w = m.w[k], h = 1e-5; m.w[k] = w + h; const a = L(); m.w[k] = w - h; const b = L(); m.w[k] = w; w2 = Math.max(w2, Math.abs((a - b) / 2 / h - m.g[k] * f)); }
  check("gradients of every layer match finite differences", w2 < 1e-7, w2.toExponential(1)); }

// what a controller achieves
function pendulum(f) { let ok = 0, hits = 0, slow = 0; const starts = [Math.PI + .05, Math.PI - .4, 2, .3];
  for (const a of starts) { const s = Pend.start(a); let up = null; for (let i = 0; i < 1500; i++) { if (i === 900) s.w += 1.5; Pend.step(s, f(Pend.sense(s)), 1 / 60); if (s.hit) { hits++; s.hit = false; } if (up === null && Math.cos(s.a) > .95 && Math.abs(s.w) < 1) up = s.t; }
    if (Math.cos(s.a) > .99 && Math.abs(s.x) < .3) ok++; slow = Math.max(slow, up ?? 99); } return { ok, hits, slow }; }
function plane(f) { let worst = 0, crash = 0; for (const [a, b] of [[200, 340], [150, 250], [300, 200]]) { const s = Plane.start(); for (let i = 0; i < 5400; i++) { const t = i / 60; s.target = t < 45 ? a : b; s.gz = t > 10 && t < 80 ? 1.5 * Math.sin(t * 1.1) : 0; Plane.step(s, f(Plane.sense(s)), 1 / 60); if (s.crash) { crash++; break; } if (t > 88 || (t > 43 && t < 45)) worst = Math.max(worst, Math.abs(s.h - s.target)); } } return { worst, crash }; }
const net = (P, w) => { const n = new Net(P.inputs.length, P.outputs.length, w); return (x) => n.run(x); };
const pt = pendulum(Pend.teach); check("the pendulum teacher swings up, survives a shove and ends centred", pt.ok === 4 && pt.hits === 0, JSON.stringify(pt));
const at = plane(Plane.teach); check("the airplane teacher takes off and holds altitude in moving air", at.worst < 12 && !at.crash, JSON.stringify(at));
const w = (k, e) => CHECKPOINTS[k].h.find((h) => h[0] === e)[1];
const pn = pendulum(net(Pend, w("pend", 400))); check("the saved pendulum network does the same, up within 4 s", pn.ok === 4 && pn.hits === 0 && pn.slow < 4, JSON.stringify(pn));
const an = plane(net(Plane, w("plane", 400))); check("the saved airplane network does the same", an.worst < 12 && !an.crash, JSON.stringify(an));
check("the untrained networks fail", pendulum(net(Pend, w("pend", 0))).ok === 0 && plane(net(Plane, w("plane", 0))).worst > 50);
check("one saved error per epoch", CHECKPOINTS.pend.loss.length === 400 && CHECKPOINTS.plane.loss.length === 400);

// learning from zero, as on the page
{ const t = new Trainer(Pend); for (let i = 0; i < 200; i++) t.step(); const r = pendulum((x) => t.net.run(x)); check("trained from zero for 200 epochs, the pendulum network balances every start", r.ok === 4, JSON.stringify(r)); }
{ const t = new Trainer(Plane); for (let i = 0; i < 100; i++) t.step(); const r = plane((x) => t.net.run(x)); check("trained from zero for 100 epochs, the airplane network holds altitude", r.worst < 15 && !r.crash, JSON.stringify(r)); }

{ const t = new Trainer(Duo); for (let i = 0; i < 30; i++) t.step(); const s = Duo.start(.05, -.03); for (let i = 0; i < 900; i++) Duo.step(s, t.net.run(Duo.sense(s)), 1 / 60); check("trained from zero for 30 epochs, the double pendulum network balances", Math.abs(s.a) < .05 && Math.abs(s.b) < .05 && Math.abs(s.x) < .2, s.x.toFixed(3)); }
{ const s = Duo.start(.05, -.03), f = net(Duo, w("duo", 0)); let i = 0; while (Math.abs(s.b) < 1 && Math.abs(s.a) < 1 && i < 900) { Duo.step(s, f(Duo.sense(s)), 1 / 60); i++; } check("untrained, it falls", i < 300, (i / 60).toFixed(1) + " s"); }

console.log(`core: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
