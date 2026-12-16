// Handle — gesture engine tests. Run with: node handle/tests/gestures.test.js
// Hands are drawn from a simple 2D hand model (palm length 1, fingers up), so every pose and every gesture can be
// checked without a camera: what the engine sees, which mode it chooses, and how far it turns, zooms and moves.
import { handFeatures, classify, GestureEngine, OneEuro, DEFAULTS } from "../src/gestures.js";

let pass = 0, fail = 0;
function check(name, cond, detail) { if (cond) pass++; else fail++; if (!cond || process.env.VERBOSE) console.log((cond ? "ok   " : "FAIL ") + name + (detail !== undefined ? "  → " + detail : "")); }
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---- the synthetic hand: landmark positions in palm lengths, wrist at the origin, image y pointing down ----
const MCP = { index: [-0.35, -0.95], middle: [0, -1], ring: [0.3, -0.95], pinky: [0.55, -0.85] };
function finger([x, y], state) {
  if (state === "up") return [[x, y], [x, y - 0.45], [x, y - 0.75], [x, y - 1.0]];
  if (state === "bent") return [[x, y], [x, y - 0.45], [x - 0.1, y - 0.65], [x - 0.2, y - 0.6]];     // index in a pinch
  return [[x, y], [x, y - 0.4], [x + 0.05, y - 0.2], [x + 0.05, y + 0.15]];                           // curled
}
function hand(pose, cx = 0.5, cy = 0.7, scale = 0.12, angle = 0) {
  const st = { open: ["up", "up", "up", "up"], pinch: ["bent", "curl", "curl", "curl"], pinchOpen: ["bent", "up", "up", "up"], fist: ["curl", "curl", "curl", "curl"], point: ["up", "curl", "curl", "curl"] }[pose];
  const fingers = ["index", "middle", "ring", "pinky"].map((f, i) => finger(MCP[f], st[i]));
  const indexTip = fingers[0][3];
  const thumbTip = pose === "pinch" || pose === "pinchOpen" ? [indexTip[0] + 0.02, indexTip[1] + 0.04] : pose === "fist" ? [-0.1, -0.75] : [-0.95, -0.8];
  const pts = [[0, 0], [-0.35, -0.25], [-0.6, -0.45], [-0.75, -0.65], thumbTip, ...fingers.flat()];
  const c = Math.cos(angle), s = Math.sin(angle);
  return pts.map(([x, y]) => ({ x: cx + scale * (x * c - y * s), y: cy + scale * (x * s + y * c) }));
}

// ---- poses ----
for (const pose of ["open", "pinch", "pinchOpen", "fist"]) {
  for (const [cx, cy, sc, ang] of [[0.5, 0.7, 0.12, 0], [0.2, 0.9, 0.06, 0.3], [0.8, 0.6, 0.2, -0.4]]) {
    const want = pose === "pinchOpen" ? "pinch" : pose;
    const got = classify(handFeatures(hand(pose, cx, cy, sc, ang)), false);
    check(`${pose} at scale ${sc}, tilt ${ang} is seen as ${want}`, got === want, got);
  }
}
check("a pointing hand is not a pinch, fist or open hand", classify(handFeatures(hand("point")), false) === "other", classify(handFeatures(hand("point")), false));
check("palm length is measured as 1 palm (×scale)", near(handFeatures(hand("open", 0.5, 0.5, 0.1)).palm, 0.1, 1e-9));

// hysteresis: a thumb-index gap between the on and off thresholds keeps a pinch but does not start one
{
  const f = handFeatures(hand("pinchOpen")); f.pinch = (DEFAULTS.pinchOn + DEFAULTS.pinchOff) / 2;
  check("a gap between the thresholds keeps a pinch going", classify(f, true) === "pinch");
  check("… but does not start one", classify(f, false) !== "pinch", classify(f, false));
}

// ---- the engine ----
const FRAME = 33; // ms, a 30 fps camera
function run(engine, frames, t0 = 0) { // frames: array of hand lists; returns all ops and the last result
  const ops = []; let res;
  frames.forEach((hands, i) => { res = engine.update(hands, t0 + i * FRAME); ops.push(...res.ops); });
  return { ops, res, t: t0 + frames.length * FRAME };
}
const sum = (ops, type, k) => ops.filter((o) => o.type === type).reduce((s, o) => s + o[k], 0);
const prod = (ops) => ops.filter((o) => o.type === "zoom").reduce((s, o) => s * o.factor, 1);
const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// rotate: pinch, then move the hand 0.2 of the frame width to the right over 20 frames, then hold still
{
  const e = new GestureEngine();
  const r = run(e, [...repeat(5, () => [{ key: "Right", landmarks: hand("pinch", 0.4) }]),
    ...repeat(20, (i) => [{ key: "Right", landmarks: hand("pinch", 0.4 + 0.01 * (i + 1)) }]),
    ...repeat(30, () => [{ key: "Right", landmarks: hand("pinch", 0.6) }])]);
  const dx = sum(r.ops, "rotate", "dx"), dy = sum(r.ops, "rotate", "dy");
  check("one pinching hand rotates", r.res.mode === "rotate", r.res.mode);
  check("moving it 0.2 frame widths turns 0.2 × gain about the vertical axis", near(dx, 0.2 * DEFAULTS.rotateGain, 0.02), dx.toFixed(3));
  check("… and not about the horizontal one", near(dy, 0, 1e-6), dy);
  check("starting a pinch does not turn the part", run(new GestureEngine(), repeat(4, () => [{ key: "R", landmarks: hand("pinch") }])).ops.length === 0);
}

// a hand that is not pinching does nothing
{
  const r = run(new GestureEngine(), repeat(20, (i) => [{ key: "R", landmarks: hand("point", 0.3 + i * 0.02) }]));
  check("a moving hand that is not pinching does nothing", r.ops.length === 0 && r.res.mode === "idle", r.res.mode);
}

// one misread frame does not switch modes (holdFrames)
{
  const frames = [...repeat(6, (i) => [{ key: "R", landmarks: hand("pinch", 0.4 + i * 0.01) }]), [{ key: "R", landmarks: hand("point", 0.46) }], ...repeat(6, (i) => [{ key: "R", landmarks: hand("pinch", 0.47 + i * 0.01) }])];
  const e = new GestureEngine(); const modes = frames.map((h, i) => e.update(h, i * FRAME).mode);
  check("a single misread frame does not break a rotation", modes.slice(2).every((m) => m === "rotate"), modes.join(","));
}

// zoom: two pinching hands, 0.3 apart → 0.45 apart
{
  const pair = (gap, ang = 0) => {
    const cx = 0.5, cy = 0.6, dx = Math.cos(ang) * gap / 2, dy = Math.sin(ang) * gap / 2;
    // place each hand so its pinch point (not its wrist) is where we want it
    const at = (key, x, y) => { const h = hand("pinch", 0, 0); const p = { x: (h[4].x + h[8].x) / 2, y: (h[4].y + h[8].y) / 2 }; return { key, landmarks: h.map((q) => ({ x: q.x - p.x + x, y: q.y - p.y + y })) }; };
    return [at("Left", cx - dx, cy - dy), at("Right", cx + dx, cy + dy)];
  };
  const e = new GestureEngine();
  const r = run(e, [...repeat(5, () => pair(0.3)), ...repeat(15, (i) => pair(0.3 + 0.01 * (i + 1))), ...repeat(30, () => pair(0.45))]);
  const f = prod(r.ops), want = Math.pow(1.5, DEFAULTS.zoomGain);
  check("two pinching hands zoom", r.res.mode === "zoom", r.res.mode);
  check("pulling them from 0.30 to 0.45 apart zooms in by 1.5^gain", near(f, want, 0.02 * want), f.toFixed(3) + " vs " + want.toFixed(3));
  check("pulling straight apart does not roll", near(sum(r.ops, "roll", "angle"), 0, 1e-9));
  check("zooming does not also rotate", r.ops.every((o) => o.type !== "rotate"));
  const back = run(e, [...repeat(15, (i) => pair(0.45 - 0.01 * (i + 1))), ...repeat(30, () => pair(0.3))], r.t);
  check("bringing them back together zooms out by the same amount", near(prod(back.ops) * f, 1, 0.01), (prod(back.ops) * f).toFixed(4));

  const e2 = new GestureEngine();
  const t = run(e2, [...repeat(5, () => pair(0.35, 0)), ...repeat(20, (i) => pair(0.35, 0.02 * (i + 1))), ...repeat(30, () => pair(0.35, 0.4))]);
  check("twisting the two pinches rolls by the twist angle", near(sum(t.ops, "roll", "angle"), 0.4, 0.03), sum(t.ops, "roll", "angle").toFixed(3));
  check("… without zooming", near(prod(t.ops), 1, 0.01), prod(t.ops).toFixed(4));
  const e3 = new GestureEngine({ rollEnabled: false });
  check("roll can be switched off", run(e3, [...repeat(5, () => pair(0.35, 0)), ...repeat(20, (i) => pair(0.35, 0.02 * (i + 1)))]).ops.every((o) => o.type !== "roll"));
}

// pan: a fist moving down and left
{
  const r = run(new GestureEngine(), [...repeat(4, () => [{ key: "L", landmarks: hand("fist", 0.5, 0.6) }]),
    ...repeat(10, (i) => [{ key: "L", landmarks: hand("fist", 0.5 - 0.01 * (i + 1), 0.6 + 0.005 * (i + 1)) }]),
    ...repeat(30, () => [{ key: "L", landmarks: hand("fist", 0.4, 0.65) }])]);
  check("a fist moves the part", r.res.mode === "pan", r.res.mode);
  check("… by as much as the hand moved", near(sum(r.ops, "pan", "dx"), -0.1, 0.005) && near(sum(r.ops, "pan", "dy"), 0.05, 0.005), sum(r.ops, "pan", "dx").toFixed(3) + ", " + sum(r.ops, "pan", "dy").toFixed(3));
}

// reset: both hands open for resetMs, once
{
  const open2 = () => [{ key: "Left", landmarks: hand("open", 0.3) }, { key: "Right", landmarks: hand("open", 0.7) }];
  const e = new GestureEngine();
  const short = run(e, repeat(Math.floor(DEFAULTS.resetMs / FRAME) - 4, open2));
  check("open hands held briefly do not reset", !short.ops.some((o) => o.type === "reset") && short.res.resetProgress < 1, short.res.resetProgress.toFixed(2));
  const long = run(e, repeat(60, open2), short.t);
  check("holding both hands open resets the view once", long.ops.filter((o) => o.type === "reset").length === 1, long.ops.filter((o) => o.type === "reset").length);
  check("one open hand alone does not reset", !run(new GestureEngine(), repeat(80, () => [{ key: "Left", landmarks: hand("open", 0.3) }])).ops.some((o) => o.type === "reset"));
}

// a hand lost for a moment: the rotation is held, then carries on without a jump
{
  const e = new GestureEngine();
  const a = run(e, repeat(8, (i) => [{ key: "R", landmarks: hand("pinch", 0.4 + 0.005 * i) }]));
  const gap = run(e, repeat(4, () => []), a.t); // 132 ms with no hand
  check("a hand lost for 130 ms keeps the rotation going", gap.res.mode === "rotate" && gap.ops.length === 0, gap.res.mode);
  const back = run(e, repeat(30, () => [{ key: "R", landmarks: hand("pinch", 0.6) }]), gap.t);
  const total = sum(a.ops, "rotate", "dx") + sum(back.ops, "rotate", "dx");
  check("… and when it comes back further on, the whole turn is just the hand's whole move (0.2), with no jump", near(total, 0.2 * DEFAULTS.rotateGain, 0.02), total.toFixed(3));
  const e2 = new GestureEngine();
  const b = run(e2, repeat(8, () => [{ key: "R", landmarks: hand("pinch") }]));
  const g2 = run(e2, repeat(10, () => []), b.t);
  check("a hand gone for 330 ms ends the gesture", g2.res.mode === "idle", g2.res.mode);
}

// one euro filter
{
  const f = new OneEuro(); let ok = true; for (let i = 0; i < 50; i++) ok = ok && f.filter(0.42, i * FRAME) === 0.42;
  check("the filter leaves a steady value unchanged", ok);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.01;
  const g = new OneEuro(); const raw = [], out = [];
  for (let i = 0; i < 300; i++) { const x = 0.5 + rnd(); raw.push(x); out.push(g.filter(x, i * FRAME)); }
  const sd = (a) => { const m = a.reduce((s, v) => s + v, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length); };
  check("… and cuts the jitter of a still hand at least in half", sd(out.slice(20)) < sd(raw.slice(20)) / 2, (sd(out.slice(20)) / sd(raw.slice(20))).toFixed(2));
}

console.log(`gestures: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
