// Neural Flight Lab — the networks as PID controllers, and fair tests of any controller. Pure, no DOM.
// A controller is a function from the five scaled readings to the commands. Make a new one for every run: a PID
// controller with an integral term has a memory.
import { clamp, Pend, Plane } from "./core.js?v=0.3.0";
const DT = 1 / 60, isPend = (P) => P.outputs.length === 1;

/* ---------- operating points ---------- */
let trimmed = null;
// level flight at 200 m as the airplane teacher settles in it, moved to altitude h
export function level(h = 200) {
  if (!trimmed) { trimmed = Plane.start(); for (let i = 0; i < 5400; i++) Plane.step(trimmed, Plane.teach(Plane.sense(trimmed)), DT); }
  return { ...trimmed, u: [...trimmed.u], t: 0, x: 0, h: trimmed.h - 200 + h, target: h, ground: false };
}
const opPoint = (P) => (isPend(P) ? [0, 0, 1, 0, 0] : Plane.sense(level()));

/* ---------- the network as gains ---------- */
// slope of every output against every input at the operating point
export function slopes(P, f) {
  const x0 = opPoint(P), h = 1e-4, u0 = f(x0);
  return { x0, u0, J: x0.map((_, i) => { const a = [...x0], b = [...x0]; a[i] += h; b[i] -= h; const p = f(a), q = f(b); return p.map((v, o) => (v - q[o]) / (2 * h)); }) };
}
// The same slopes in physical units, as P and D pairs.
// Pendulum: the cart follows its speed command u·4 m/s with a 0.2 s lag, so the command is an acceleration (4u − v)/0.2.
// Airplane: elevator as a share of its full travel. D is written as the gain on the rate of change of what P acts on.
export const PAIRS = {
  pend: [{ name: "Pole angle", unit: "rad" }, { name: "Cart position", unit: "m" }],
  plane: [{ name: "Altitude error", unit: "m" }, { name: "Pitch", unit: "rad" }],
};
export function gains(P, f) {
  const { x0, u0, J } = slopes(P, f);
  if (isPend(P)) { const k = 4 / .2; return { x0, u0, J, pairs: [[J[1][0] * k, J[3][0] / 8 * k], [J[0][0] / 3 * k, (J[4][0] / 4) * k - 1 / .2]] }; }
  return { x0, u0, J, pairs: [[J[0][0] / 80, -J[1][0] / 15], [-J[2][0] / .5, -J[3][0]]] };
}
// a controller that uses only those gains, with an optional integral on cart position or altitude error.
// The integral only builds up near the target (2.5 m, or 10 m of altitude), or a large move would wind it up.
export function pid(P, g, ki = 0) {
  let I = 0; // g is read on every call, so a running controller follows a network that is still training
  const Ki = () => (typeof ki === "function" ? ki() : ki);
  if (isPend(P)) return (x) => {
    const { pairs } = g, pos = x[0] * 3, th = Math.atan2(x[1], x[2]), w = x[3] * 8, v = x[4] * 4; if (Math.abs(pos) < 2.5) I = clamp(I + Ki() * pos * DT, -8, 8);
    return [clamp((v + .2 * (pairs[0][0] * th + pairs[0][1] * w + pairs[1][0] * pos + pairs[1][1] * v + I)) / 4, -1, 1)]; };
  return (x) => {
    const { x0, u0, J } = g;
    if (Math.abs(x[0] * 80) < 10) I = clamp(I + Ki() * x[0] * 80 * DT, -.4, .4);
    return u0.map((u, o) => clamp(u + x.reduce((a, v, i) => a + J[i][o] * (v - x0[i]), 0) + (o ? 0 : I), -1, 1)); };
}

/* ---------- conditions: what may differ from the machine the network was trained on ---------- */
export const NORMAL = { pend: { size: 1, delay: 0, noise: 0, wind: 0 }, plane: { size: 850, delay: 0, noise: 0, wind: 0 } };
export const name = (P) => (isPend(P) ? "pend" : "plane");
export function rng(seed) { let s = seed | 0; const u = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(6.283185 * u()); }
// puts a machine in the given conditions: readings get noise (share of full scale), commands arrive late (in steps)
export function rig(P, s, c, noise) {
  const late = [];
  return {
    sense() { const x = P.sense(s); return c.noise ? x.map((v) => v + c.noise * noise()) : x; },
    act(u, gust = 0) { late.push(u); let v = s.u; while (late.length > c.delay) v = late.shift();
      if (isPend(P)) { s.L = c.size; s.wind = c.wind; } else { s.m = c.size; s.gz = c.wind + gust; }
      P.step(s, v, DT); },
  };
}

/* ---------- tests ---------- */
export const TESTS = {
  pend: { shove: { name: "Shove", T: 14 }, swing: { name: "Swing up", T: 20 } },
  plane: { climb: { name: "Climb 40 m", T: 40 }, gust: { name: "Gust", T: 30 }, takeoff: { name: "Take off", T: 60 } },
};
export const GUST = (t) => (t > 0 && t < 1.6 ? 9 * Math.sin((t / 1.6) * Math.PI) : 0);
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// one run. Every controller gets the same start, the same disturbance and the same noise.
// y: what is being controlled (cart position in m, or altitude in m); z: pole angle in degrees, or elevator in %.
export function trial(P, ctrl, test, cond, size) {
  const pend = isPend(P), k = name(P), T = TESTS[k][test]?.T ?? (pend ? 14 : 60), c = { ...NORMAL[k], ...cond };
  let s, y0 = 0, from = 0;
  if (pend) { s = Pend.start(test === "swing" ? Math.PI - .06 : test === "tilt" ? size : 0); from = test === "shove" ? 1 : 0; }
  else if (test === "takeoff") { s = Plane.start(); s.target = y0 = 200; }
  else { s = level(test === "step" ? 100 : 200); from = test === "gust" ? 2 : 0; y0 = s.target += test === "climb" ? 40 : test === "step" ? size : 0; }
  const r = rig(P, s, c, rng(11)), N = Math.round(T / DT), y = new Float32Array(N), z = new Float32Array(N), good = new Uint8Array(N);
  let n = N, work = 0, mean = 0;
  for (let i = 0; i < N; i++) {
    if (test === "shove" && i === 60) s.w += 1.5;
    const u = ctrl(r.sense()), v = s.v; r.act(u, test === "gust" ? GUST(i * DT - 2) : 0);
    if (s.crash) { n = i; break; }
    y[i] = pend ? s.x : s.h; z[i] = pend ? turn(s.a) * 57.2958 : s.el * 100;
    good[i] = pend ? Math.abs(s.x) < .1 && Math.cos(s.a) > .9 : Math.abs(s.h - y0) < 2;
    const e = pend ? (s.v - v) / DT : z[i]; work += e * e; mean += e;
  }
  const out = { y, z, n, T, y0, from, ok: false, crash: !!s.crash }; if (s.crash) return out;
  let e = 0, far = 0, calm = true; const last = 180;
  for (let i = N - last; i < N; i++) { const d = Math.abs(y[i] - y0); e += d / last; far = Math.max(far, d); if (pend && Math.abs(z[i]) > 25) calm = false; }
  out.ok = pend ? calm && far < 2.6 : e < 10 && far < 15;
  let i = N - 1; while (i >= 0 && good[i]) i--;
  out.settle = i >= N - 30 ? null : Math.max(0, (i + 1) * DT - from);
  let peak = 0; for (let j = 0; j < N; j++) peak = Math.max(peak, pend || test === "gust" ? Math.abs(y[j] - y0) : (y[j] - y0) * (y0 >= y[0] ? 1 : -1));
  out.peak = peak; out.steady = e; out.effort = Math.sqrt(Math.max(0, work / N - (pend ? 0 : (mean / N) ** 2)));
  return out;
}

/* ---------- robustness: change one thing at a time ---------- */
const ms = (v) => Math.round(v * DT * 1000) + "";
export const SWEEPS = {
  pend: [
    { id: "tilt", name: "Starting tilt (°)", values: [5, 10, 15, 20, 25, 30, 35, 45, 60, 90, 135, 180], start: true },
    { id: "size", name: "Pole length (m)", values: [.25, .4, .5, .6, .75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3] },
    { id: "delay", name: "Delay (ms)", values: [0, 2, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14], show: ms },
    { id: "noise", name: "Sensor noise (%)", values: [0, .01, .02, .03, .04, .05, .06, .07, .08, .1, .12, .15], show: (v) => Math.round(v * 100) + "" },
    { id: "wind", name: "Steady wind (m/s²)", values: [0, .25, .5, .75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4] },
  ],
  plane: [
    { id: "step", name: "Climb asked for (m)", values: [10, 20, 40, 60, 80, 100, 125, 150, 175, 200, 250, 300], start: true },
    { id: "size", name: "Mass (kg)", values: [500, 600, 700, 850, 950, 1050, 1150, 1250, 1350, 1450, 1600, 1800] },
    { id: "delay", name: "Delay (ms)", values: [0, 2, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14], show: ms },
    { id: "noise", name: "Sensor noise (%)", values: [0, .01, .02, .03, .05, .07, .1, .15, .2, .25, .3, .4], show: (v) => Math.round(v * 100) + "" },
    { id: "wind", name: "Steady vertical wind (m/s)", values: [-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6] },
  ],
};
// 0 fails, 1 controls from near its operating point only, 2 also gets there by itself (swings up, or takes off)
export function grade(P, make, sweep, value) {
  if (sweep.start) return isPend(P) ? (trial(P, make(), "tilt", {}, value / 57.2958).ok && trial(P, make(), "tilt", {}, -value / 57.2958).ok ? 2 : 0) : trial(P, make(), "step", {}, value).ok ? 2 : 0;
  const c = { [sweep.id]: value };
  if (!trial(P, make(), isPend(P) ? "shove" : "climb", c).ok) return 0;
  return trial(P, make(), isPend(P) ? "swing" : "takeoff", c).ok ? 2 : 1;
}
