// Neural Flight Lab — the networks as PID controllers, and fair tests of any controller. Pure, no DOM.
// A controller is a function from the five scaled readings to the commands. Make a new one for every run: a PID
// controller with an integral term has a memory.
import { clamp, bend, Pend, Duo, Plane } from "./core.js?v=0.4.0";
const DT = 1 / 60, isCart = (P) => P.key !== "plane", isDuo = (P) => P.key === "duo";

/* ---------- operating points ---------- */
let trimmed = null;
// level flight at 200 m as the airplane teacher settles in it, moved to altitude h
export function level(h = 200) {
  if (!trimmed) { trimmed = Plane.start(); for (let i = 0; i < 5400; i++) Plane.step(trimmed, Plane.teach(Plane.sense(trimmed)), DT); }
  return { ...trimmed, u: [...trimmed.u], t: 0, x: 0, h: trimmed.h - 200 + h, target: h, ground: false };
}
const opPoint = (P) => (isDuo(P) ? [0, 0, 0, 0, 0, 0] : isCart(P) ? [0, 0, 1, 0, 0] : Plane.sense(level()));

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
  duo: [{ name: "Lower pole angle", unit: "rad" }, { name: "Upper pole angle", unit: "rad" }, { name: "Cart position", unit: "m" }],
  plane: [{ name: "Altitude error", unit: "m" }, { name: "Pitch", unit: "rad" }],
};
export function gains(P, f) {
  const { x0, u0, J } = slopes(P, f);
  const k = 4 / .2;
  if (isDuo(P)) return { x0, u0, J, pairs: [[J[1][0] / .5 * k, J[3][0] / 4 * k], [J[2][0] / .5 * k, J[4][0] / 4 * k], [J[0][0] / 3 * k, J[5][0] / 4 * k - 1 / .2]] };
  if (isCart(P)) return { x0, u0, J, pairs: [[J[1][0] * k, J[3][0] / 8 * k], [J[0][0] / 3 * k, (J[4][0] / 4) * k - 1 / .2]] };
  return { x0, u0, J, pairs: [[J[0][0] / 80, -J[1][0] / 15], [-J[2][0] / .5, -J[3][0]]] };
}
// a controller that uses only those gains, with an optional integral on cart position or altitude error.
// It takes the sign of the position gain, which is negative with two poles.
// The integral only builds up near the target (2.5 m, or 10 m of altitude), or a large move would wind it up.
export function pid(P, g, ki = 0) {
  let I = 0; // g is read on every call, so a running controller follows a network that is still training
  const Ki = () => (typeof ki === "function" ? ki() : ki);
  if (isCart(P)) return (x) => {
    // the angles and swing speeds, then the cart, in the order of PAIRS
    const { pairs } = g, pos = x[0] * 3, v = x.at(-1) * 4, poles = isDuo(P) ? [[x[1] * .5, x[3] * 4], [x[2] * .5, x[4] * 4]] : [[Math.atan2(x[1], x[2]), x[3] * 8]]; if (Math.abs(pos) < 2.5) I = clamp(I + Math.sign(pairs.at(-1)[0]) * Ki() * pos * DT, -8, 8);
    return [clamp((v + .2 * ([...poles, [pos, v]].reduce((a, q, i) => a + pairs[i][0] * q[0] + pairs[i][1] * q[1], I))) / 4, -1, 1)]; };
  return (x) => {
    const { x0, u0, J } = g;
    if (Math.abs(x[0] * 80) < 10) I = clamp(I + Ki() * x[0] * 80 * DT, -.4, .4);
    return u0.map((u, o) => clamp(u + x.reduce((a, v, i) => a + J[i][o] * (v - x0[i]), 0) + (o ? 0 : I), -1, 1)); };
}

/* ---------- conditions: what may differ from the machine the network was trained on ---------- */
export const NORMAL = { pend: { size: 1, delay: 0, noise: 0, wind: 0 }, duo: { size: .5, delay: 0, noise: 0, wind: 0 }, plane: { size: 850, delay: 0, noise: 0, wind: 0 } };
export function rng(seed) { let s = seed | 0; const u = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(6.283185 * u()); }
// puts a machine in the given conditions: readings get noise (share of full scale), commands arrive late (in steps)
export function rig(P, s, c, noise) {
  const late = [];
  return {
    sense() { const x = P.sense(s); return c.noise ? x.map((v) => v + c.noise * noise()) : x; },
    act(u, gust = 0) { late.push(u); let v = s.u; while (late.length > c.delay) v = late.shift();
      if (isCart(P)) { s.L = c.size; s.wind = c.wind; } else { s.m = c.size; s.gz = c.wind + gust; }
      P.step(s, v, DT); },
  };
}

/* ---------- tests ---------- */
export const TESTS = {
  pend: { shove: { name: "Shove", T: 14 }, swing: { name: "Swing up", T: 20 } },
  duo: { shove: { name: "Shove", T: 14 }, bent: { name: "Bent start", T: 14 }, side: { name: "Off centre", T: 14 } },
  plane: { climb: { name: "Climb 40 m", T: 40 }, gust: { name: "Gust", T: 30 }, takeoff: { name: "Take off", T: 60 } },
};
export const GUST = (t) => (t > 0 && t < 1.6 ? 9 * Math.sin((t / 1.6) * Math.PI) : 0);
const RAD = 57.2958;
export const fallen = (s) => Math.abs(bend(s.a)) > 1 || Math.abs(bend(s.b)) > 1;
// the starts that the robustness sweeps vary
export function startAt(P, id, v) { return isDuo(P) ? Duo.start(v / RAD, (id === "bend" ? -v : v) / RAD) : isCart(P) ? Pend.start(v / RAD) : level(100); }
// one run. Every controller gets the same start, the same disturbance and the same noise.
// y: what is being controlled (cart position in m, or altitude in m); z: pole angle in degrees, or elevator in %.
// z: pole angle in degrees (the upper pole of two), or elevator in %. Ends early on a crash, or when two poles fall.
export function trial(P, ctrl, test, cond, size) {
  const cart = isCart(P), duo = isDuo(P), k = P.key, T = TESTS[k][test]?.T ?? (cart ? 14 : 60), c = { ...NORMAL[k], ...cond };
  let s, y0 = 0, from = 0;
  if (size !== undefined) { s = startAt(P, test, size); if (!cart) y0 = s.target += size; }
  else if (duo) { s = test === "bent" ? Duo.start(.05, -.05) : Duo.start(); if (test === "side") s.x = -1.5; }
  else if (cart) s = Pend.start(test === "swing" ? Math.PI - .06 : 0);
  else if (test === "takeoff") { s = Plane.start(); s.target = y0 = 200; }
  else { s = level(200); from = test === "gust" ? 2 : 0; y0 = s.target += test === "climb" ? 40 : 0; }
  if (test === "shove") from = 1;
  const r = rig(P, s, c, rng(11)), N = Math.round(T / DT), y = new Float32Array(N), z = new Float32Array(N), good = new Uint8Array(N);
  let n = N, work = 0, mean = 0;
  for (let i = 0; i < N; i++) {
    if (test === "shove" && i === 60) { if (duo) s.z += .4; else s.w += 1.5; }
    const u = ctrl(r.sense()), v = s.v; r.act(u, test === "gust" ? GUST(i * DT - 2) : 0);
    if (s.crash || (duo && fallen(s))) { n = i; break; }
    y[i] = cart ? s.x : s.h; z[i] = duo ? bend(s.b) * RAD : cart ? bend(s.a) * RAD : s.el * 100;
    good[i] = duo ? Math.abs(s.x) < .1 && Math.abs(s.a) < .2 && Math.abs(s.b) < .2 : cart ? Math.abs(s.x) < .1 && Math.cos(s.a) > .9 : Math.abs(s.h - y0) < 2;
    const e = cart ? (s.v - v) / DT : z[i]; work += e * e; mean += e;
  }
  const out = { y, z, n, T, y0, from, ok: false, crash: n < N }; if (n < N) return out;
  let e = 0, far = 0, calm = true; const last = 180;
  for (let i = N - last; i < N; i++) { const d = Math.abs(y[i] - y0); e += d / last; far = Math.max(far, d); if (cart && Math.abs(z[i]) > 25) calm = false; }
  out.ok = cart ? calm && far < 2.6 : e < 10 && far < 15;
  let i = N - 1; while (i >= 0 && good[i]) i--;
  out.settle = i >= N - 30 ? null : Math.max(0, (i + 1) * DT - from);
  let peak = 0; for (let j = 0; j < N; j++) peak = Math.max(peak, cart || test === "gust" ? Math.abs(y[j] - y0) : (y[j] - y0) * (y0 >= y[0] ? 1 : -1));
  out.peak = peak; out.steady = e; out.effort = Math.sqrt(Math.max(0, work / N - (cart ? 0 : (mean / N) ** 2)));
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
  duo: [
    { id: "lean", name: "Both poles leaning (°)", values: [1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 25], start: true },
    { id: "bend", name: "Poles leaning opposite ways (°)", values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15], start: true },
    { id: "size", name: "Length of each pole (m)", values: [.1, .2, .3, .4, .5, .6, .7, .8, 1, 1.25, 1.5, 2] },
    { id: "delay", name: "Delay (ms)", values: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], show: ms },
    { id: "noise", name: "Sensor noise (%)", values: [0, .005, .01, .015, .02, .025, .03, .035, .04, .05, .06, .08], show: (v) => +(v * 100).toFixed(1) + "" },
    { id: "wind", name: "Steady wind (m/s²)", values: [0, .1, .2, .3, .4, .5, .6, .7, .8, 1, 1.25, 1.5] },
  ],
  plane: [
    { id: "step", name: "Climb asked for (m)", values: [10, 20, 40, 60, 80, 100, 125, 150, 175, 200, 250, 300], start: true },
    { id: "size", name: "Mass (kg)", values: [500, 600, 700, 850, 950, 1050, 1150, 1250, 1350, 1450, 1600, 1800] },
    { id: "delay", name: "Delay (ms)", values: [0, 2, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14], show: ms },
    { id: "noise", name: "Sensor noise (%)", values: [0, .01, .02, .03, .05, .07, .1, .15, .2, .25, .3, .4], show: (v) => Math.round(v * 100) + "" },
    { id: "wind", name: "Steady vertical wind (m/s)", values: [-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6] },
  ],
};
// 0 fails, 1 passes the easier test only, 2 also the harder one (swing up, a bent start, or taking off)
export const PAIR = { pend: ["shove", "swing"], duo: ["shove", "bent"], plane: ["climb", "takeoff"] };
export function grade(P, make, sweep, value) {
  if (sweep.start) return (isCart(P) ? [value, -value] : [value]).every((v) => trial(P, make(), sweep.id, {}, v).ok) ? 2 : 0;
  const c = { [sweep.id]: value }, [easy, hard] = PAIR[P.key];
  return !trial(P, make(), easy, c).ok ? 0 : trial(P, make(), hard, c).ok ? 2 : 1;
}
