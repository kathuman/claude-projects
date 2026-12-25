// How a drum angle moves the seven bars of one digit: cam groove -> lever -> bar. Angles in degrees, lengths in mm.
export const SEGMENTS = ["a", "b", "c", "d", "e", "f", "g"];
export const STEP = 36;                    // drum angle from one digit to the next
const LIT = { a: "02356789", b: "01234789", c: "013456789", d: "0235689", e: "0268", f: "045689", g: "2345689" };
const RAMP = 34, CRANK = 4.6;              // the part of each step in which bars turn, and the bar's crank radius
const RAD = Math.PI / 180;
// lever: pivot, the pin in the cam's groove, fork centre with the lever level, the fork's working direction, and its shift from there when the bar is black
export const LEVER = {
  a: { pivot: [-23, 12], pin: [-3.415, 16.143], fork: [5, 30.5], along: 1, shift: -3.25 }, b: { pivot: [23, -12], pin: [15.194, 6.434], fork: [15.25, 21.75], along: 0, shift: 3.25 },
  c: { pivot: [23, 12], pin: [15.194, -6.434], fork: [15.25, -21.75], along: 0, shift: -3.25 }, d: { pivot: [23, -12], pin: [3.415, -16.143], fork: [-5, -30.5], along: 1, shift: 3.25 },
  e: { pivot: [-23, 12], pin: [-15.194, -6.434], fork: [-15.25, -21.75], along: 0, shift: -3.25 }, f: { pivot: [-23, -12], pin: [-15.194, 6.434], fork: [-15.25, 21.75], along: 0, shift: 3.25 },
  g: { pivot: [23, 12], pin: [3.415, 16.143], fork: [-6, 0], along: 1, shift: 3.25 },
};

export const lit = (segment, digit) => LIT[segment].includes(String(digit));
export const digitAt = (drum) => ((Math.round(drum / STEP) % 10) + 10) % 10;

const forkShift = (l, swing) => {
  const x = l.fork[0] - l.pivot[0], y = l.fork[1] - l.pivot[1], c = Math.cos(swing * RAD), s = Math.sin(swing * RAD);
  return l.along ? s * x + c * y - y : c * x - s * y - x;
};
function solve(l, shift) {
  let lo = -20, hi = 20; const up = forkShift(l, hi) > forkShift(l, lo);
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if ((forkShift(l, m) < shift) === up) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
for (const l of Object.values(LEVER)) { l.black = solve(l, l.shift); l.white = solve(l, -l.shift); }

/** The lever's angle and the bar's (0 = black out, 90 = white out) at a drum angle. */
export function pose(segment, drum) {
  const l = LEVER[segment], from = Math.floor(drum / STEP), part = drum / STEP - from;
  const end = (n) => (lit(segment, ((n % 10) + 10) % 10) ? l.black : l.white);
  const t = Math.min(1, Math.max(0, (part * STEP - (STEP - RAMP) / 2) / RAMP)), ease = t - 0.7 * Math.sin(2 * Math.PI * t) / (2 * Math.PI);
  const lever = end(from) + (end(from + 1) - end(from)) * ease;
  const reach = Math.max(-1, Math.min(1, forkShift(l, lever) * Math.sign(l.shift) / CRANK));
  return { lever, bar: Math.max(0, Math.min(90, 45 - Math.asin(reach) / RAD)) };
}

/** The next drum angle that shows a digit. Drums only turn forward. */
export function forwardTo(drum, digit) {
  const now = Math.round(drum / STEP);
  return (now + ((digit - now) % 10 + 10) % 10) * STEP;
}

/** Four drums, moved the way the firmware moves them: forward only, at most two at once. */
export class Drums {
  constructor(digits, { rate = 400 / 4096 * 360, atOnce = 2 } = {}) {
    this.at = digits.map((d) => d * STEP); this.goal = [...this.at]; this.rate = rate; this.atOnce = atOnce;
  }
  show(digits) { digits.forEach((d, i) => { if (digitAt(this.goal[i]) !== d) this.goal[i] = forwardTo(this.goal[i], d); }); }
  get moving() { return this.at.some((a, i) => a < this.goal[i]); }
  tick(seconds) {
    let running = 0;
    // a drum that is between digits goes first, so none is left half way
    const order = [0, 1, 2, 3].sort((a, b) => (this.at[b] % STEP > 1e-6) - (this.at[a] % STEP > 1e-6) || a - b);
    for (const i of order) if (this.at[i] < this.goal[i] && running < this.atOnce) { running++; this.at[i] = Math.min(this.goal[i], this.at[i] + this.rate * seconds); }
    if (!this.moving) this.at = this.at.map((a, i) => (this.goal[i] = a % 360));
  }
}
