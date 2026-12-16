// Handle — gesture engine. Pure: no DOM, no camera, no three.js, so it runs (and is tested) in Node.
//
// Input, once per video frame: the hands MediaPipe found, each with its 21 landmarks in image coordinates
// (x, y in 0..1, already mirrored so that moving your hand to your right moves it right on screen).
// Output: the view operations that frame asks for — rotate, zoom, roll, pan, reset — plus what it saw, for the HUD.
//
// Landmark indices (MediaPipe hand model): 0 wrist; thumb 1-4; index 5-8; middle 9-12; ring 13-16; pinky 17-20.
// For each finger the order is MCP (knuckle), PIP, DIP, tip.

export const TIP = { thumb: 4, index: 8, middle: 12, ring: 16, pinky: 20 };
const FINGERS = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]]; // [mcp, pip, tip] of index..pinky

export const DEFAULTS = {
  pinchOn: 0.32,      // thumb-to-index distance / palm length below which a pinch starts …
  pinchOff: 0.48,     // … and above which it ends (hysteresis: no flicker at the threshold)
  curl: 1.0,          // a finger is curled when its tip is no farther from the wrist than its PIP joint × this
  extend: 1.12,       // … and extended when its tip is farther than its PIP joint × this
  holdFrames: 2,      // a new pose must be seen this many frames in a row before it counts
  lostMs: 220,        // a hand missing for longer than this ends the gesture it was making
  resetMs: 1200,      // both palms open this long → reset the view
  rotateGain: 5.0,    // radians of turn per full frame width of hand movement
  panGain: 1.0,       // model widths of pan per full frame width
  zoomGain: 1.6,      // exponent on the change of distance between the two pinches
  rollEnabled: true,  // twisting the two pinches also rolls the model about the view axis
  rollDeadband: 0.004 // ignore twists smaller than this (radians per frame) so zooming does not wobble
};

const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Shape of one hand, from its landmarks alone. Everything is divided by the palm length (wrist → middle knuckle),
// so the numbers do not depend on how far the hand is from the camera.
export function handFeatures(lm) {
  const palm = d2(lm[0], lm[9]) || 1e-6;
  const pinch = d2(lm[4], lm[8]) / palm;
  const reach = FINGERS.map(([, pip, tip]) => d2(lm[tip], lm[0]) / (d2(lm[pip], lm[0]) || 1e-6));
  const center = { x: (lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5, y: (lm[0].y + lm[5].y + lm[9].y + lm[13].y + lm[17].y) / 5 };
  const pinchPoint = { x: (lm[4].x + lm[8].x) / 2, y: (lm[4].y + lm[8].y) / 2 };
  return { palm, pinch, reach, center, pinchPoint };
}

// The pose of one hand: 'pinch' (thumb and index tips together), 'fist' (all four fingers curled),
// 'open' (all four fingers straight, thumb away from index) or 'other'. `wasPinch` applies the hysteresis.
export function classify(f, wasPinch, o = DEFAULTS) {
  const curled = f.reach.filter((r) => r <= o.curl).length;
  const extended = f.reach.filter((r) => r >= o.extend).length;
  const indexCurled = f.reach[0] <= o.curl;
  // A fist also brings the thumb near the index, so it is checked first: in a pinch the index finger is not curled.
  if (curled === 4 || (indexCurled && curled >= 3)) return "fist";
  if (f.pinch < (wasPinch ? o.pinchOff : o.pinchOn)) return "pinch";
  if (extended === 4 && f.pinch > o.pinchOff) return "open";
  return "other";
}

// One Euro filter (Casiez, Roussel & Vogel, CHI 2012): smooths jitter when the hand is still and follows quickly when
// it moves. Cutoff = minCutoff + beta·|speed|.
export class OneEuro {
  constructor(minCutoff = 1.4, beta = 8, dCutoff = 1.0) { Object.assign(this, { minCutoff, beta, dCutoff }); this.reset(); }
  reset() { this.x = null; this.dx = 0; this.t = null; }
  static alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(x, tMs) {
    if (this.x === null) { this.x = x; this.t = tMs; return x; }
    const dt = Math.max(1e-3, (tMs - this.t) / 1000); this.t = tMs;
    const dx = (x - this.x) / dt;
    this.dx += OneEuro.alpha(this.dCutoff, dt) * (dx - this.dx);
    const a = OneEuro.alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt);
    this.x += a * (x - this.x);
    return this.x;
  }
}
class OneEuro2 {
  constructor() { this.fx = new OneEuro(); this.fy = new OneEuro(); }
  reset() { this.fx.reset(); this.fy.reset(); }
  filter(p, t) { return { x: this.fx.filter(p.x, t), y: this.fy.filter(p.y, t) }; }
}

// The state machine. Feed it every frame with update(hands, tMs); it returns
// { mode, ops: [...], hands: [{ key, pose, features }], resetProgress }.
// Modes: 'idle' | 'rotate' (one hand pinching) | 'zoom' (two hands pinching) | 'pan' (one fist) | 'reset'.
export class GestureEngine {
  constructor(options = {}) { this.o = { ...DEFAULTS, ...options }; this.tracks = new Map(); this.mode = "idle"; this.ref = null; this.openSince = null; this.resetDone = false; }
  set(options) { Object.assign(this.o, options); }

  // hands: [{ key: 'Left' | 'Right' | any stable id, landmarks: [{x, y}, …21] }]
  update(hands, t) {
    const o = this.o, seen = new Set();
    for (const h of hands) {
      const key = h.key; seen.add(key);
      let tr = this.tracks.get(key);
      if (!tr) { tr = { pose: "other", candidate: null, count: 0, lastSeen: t, f: null, pinchF: new OneEuro2(), centerF: new OneEuro2() }; this.tracks.set(key, tr); }
      tr.lastSeen = t;
      tr.f = handFeatures(h.landmarks);
      const p = classify(tr.f, tr.pose === "pinch", o);
      if (p === tr.pose) { tr.candidate = null; tr.count = 0; }
      else if (p === tr.candidate) { if (++tr.count >= o.holdFrames) { tr.pose = p; tr.candidate = null; tr.count = 0; } }
      else { tr.candidate = p; tr.count = 1; if (o.holdFrames <= 1) { tr.pose = p; tr.candidate = null; tr.count = 0; } }
      tr.pinchS = tr.pinchF.filter(tr.f.pinchPoint, t);
      tr.centerS = tr.centerF.filter(tr.f.center, t);
    }
    for (const [key, tr] of this.tracks) if (!seen.has(key) && t - tr.lastSeen > o.lostMs) this.tracks.delete(key);
    const live = [...this.tracks.entries()].filter(([key]) => seen.has(key));

    const pinching = live.filter(([, tr]) => tr.pose === "pinch");
    const fists = live.filter(([, tr]) => tr.pose === "fist");
    const open = live.filter(([, tr]) => tr.pose === "open");

    // A gesture survives a brief loss of one of its hands (up to lostMs): the mode is held and nothing moves,
    // instead of ending, switching to another mode and starting again with a jump.
    if (this.ref && (this.mode === "rotate" || this.mode === "zoom" || this.mode === "pan")) {
      const want = this.mode === "pan" ? "fist" : "pinch";
      const ks = this.ref.keys, missing = ks.filter((k) => this.tracks.has(k) && !seen.has(k));
      const ok = ks.every((k) => this.tracks.has(k) && (!seen.has(k) || this.tracks.get(k).pose === want));
      if (missing.length && ok) return this.result(this.mode, [], live, 0);
    }
    let mode = "idle", keys = [];
    if (pinching.length >= 2) { mode = "zoom"; keys = pinching.slice(0, 2).map(([k]) => k).sort(); }
    else if (pinching.length === 1) { mode = "rotate"; keys = [pinching[0][0]]; }
    else if (fists.length >= 1) { mode = "pan"; keys = [fists[0][0]]; }
    else if (open.length >= 2) { mode = "reset"; }

    const ops = [];
    const changed = mode !== this.mode || !this.ref || keys.join() !== this.ref.keys.join();
    if (changed) { this.mode = mode; this.ref = { keys }; this.prime(keys); }

    if (mode === "rotate" && !changed) {
      const tr = this.tracks.get(keys[0]); const p = tr.pinchS, q = this.ref.p;
      if (p.x !== q.x || p.y !== q.y) ops.push({ type: "rotate", dx: (p.x - q.x) * o.rotateGain, dy: (p.y - q.y) * o.rotateGain });
      this.ref.p = p;
    } else if (mode === "pan" && !changed) {
      const tr = this.tracks.get(keys[0]); const p = tr.centerS, q = this.ref.p;
      if (p.x !== q.x || p.y !== q.y) ops.push({ type: "pan", dx: (p.x - q.x) * o.panGain, dy: (p.y - q.y) * o.panGain });
      this.ref.p = p;
    } else if (mode === "zoom" && !changed) {
      const [a, b] = keys.map((k) => this.tracks.get(k).pinchS);
      const dist = Math.max(1e-3, d2(a, b)), ang = Math.atan2(b.y - a.y, b.x - a.x);
      const factor = Math.pow(dist / this.ref.dist, o.zoomGain);
      if (Math.abs(factor - 1) > 1e-4) ops.push({ type: "zoom", factor });
      let dAng = ang - this.ref.ang; if (dAng > Math.PI) dAng -= 2 * Math.PI; if (dAng < -Math.PI) dAng += 2 * Math.PI;
      if (o.rollEnabled && Math.abs(dAng) > o.rollDeadband) ops.push({ type: "roll", angle: dAng });
      this.ref.dist = dist; this.ref.ang = ang;
    }

    let progress = 0;
    if (mode === "reset") {
      if (this.openSince === null) this.openSince = t;
      progress = Math.min(1, (t - this.openSince) / o.resetMs);
      if (progress >= 1 && !this.resetDone) { ops.push({ type: "reset" }); this.resetDone = true; }
    } else { this.openSince = null; this.resetDone = false; }
    return this.result(mode, ops, live, progress);
  }

  prime(keys) {
    if (this.mode === "rotate") this.ref.p = this.tracks.get(keys[0]).pinchS;
    if (this.mode === "pan") this.ref.p = this.tracks.get(keys[0]).centerS;
    if (this.mode === "zoom") {
      const [a, b] = keys.map((k) => this.tracks.get(k).pinchS);
      this.ref.dist = Math.max(1e-3, d2(a, b)); this.ref.ang = Math.atan2(b.y - a.y, b.x - a.x);
    }
  }
  result(mode, ops, live, resetProgress) {
    return { mode, ops, resetProgress, hands: live.map(([key, tr]) => ({ key, pose: tr.pose, pinch: tr.f.pinch, reach: tr.f.reach })) };
  }
}
