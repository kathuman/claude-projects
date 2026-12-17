// Handle — the camera and MediaPipe's hand landmarker. Every frame stays in the browser: the video is never uploaded.
// Only the tracking engine (WebAssembly) and its model are downloaded, once, from pinned public URLs.
//
// Works on any computer: MediaPipe can run on the graphics chip (GPU, fast) or on the processor (CPU, works
// everywhere). On some laptops the GPU path starts without an error but never finds a hand (software WebGL,
// blocklisted or old drivers), so the tracker
//   - skips the GPU when the browser's WebGL is a software renderer or missing,
//   - falls back to the CPU when the GPU throws, and
//   - while the GPU sees no hand, checks a frame on the CPU now and then; if the CPU finds a hand the GPU missed,
//     it switches to the CPU for good and remembers that for this browser.
const MP_CDNS = ["https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0", "https://unpkg.com/@mediapipe/tasks-vision@1.4.0"];
const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const PREF_KEY = "handle.tracker";          // "auto" | "GPU" | "CPU" — the user's choice
const LEARNED_KEY = "handle.tracker.learned"; // "CPU" once auto mode found the GPU blind on this browser

export const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
};

// what the browser draws WebGL with; null when there is no WebGL2 at all
export function gpuInfo() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return null;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const lose = gl.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext();
    return { renderer, software: /swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen/i.test(renderer) };
  } catch (e) { return null; }
}

let vision = null; // { HandLandmarker, fileset }, loaded once
async function loadVision() {
  if (vision) return vision;
  let last;
  for (const base of MP_CDNS) {
    try {
      const { FilesetResolver, HandLandmarker } = await import(base + "/vision_bundle.mjs");
      const fileset = await FilesetResolver.forVisionTasks(base + "/wasm");
      return (vision = { HandLandmarker, fileset });
    } catch (e) { last = e; console.warn("hand tracker: could not load from " + base, e); }
  }
  throw new Error("could not download the hand tracker (" + ((last && last.message) || last) + "). Check the internet connection, or whether a firewall blocks cdn.jsdelivr.net and unpkg.com");
}

async function makeLandmarker(delegate) {
  const { HandLandmarker, fileset } = await loadVision();
  return HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: "VIDEO", numHands: 2,
    minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
}

export class HandTracker {
  constructor(video) {
    this.video = video; this.stream = null; this.landmarker = null; this.delegate = null;
    this.probe = null; this.probing = false; this.lastTime = -1; this.lastFrameAt = 0; this.lastTs = 0;
    this.lastSeen = 0; this.lastProbe = 0; this.probeHits = 0; this.errors = 0; this.switching = false;
    this.gpu = null; this.onChange = () => {};
  }

  static get preference() { return store.get(PREF_KEY) || "auto"; }
  static set preference(v) { store.set(PREF_KEY, v === "auto" ? null : v); store.set(LEARNED_KEY, null); }

  // the engine to start with: the user's choice, or in auto mode the GPU unless it is software or known blind here
  pickDelegate() {
    const pref = HandTracker.preference;
    if (pref === "GPU" || pref === "CPU") return pref;
    if (store.get(LEARNED_KEY) === "CPU") return "CPU";
    if (!this.gpu || this.gpu.software) return "CPU";
    return "GPU";
  }

  async start(onStatus = () => {}) {
    onStatus("Asking for the camera…");
    if (!window.isSecureContext) throw new Error("the camera only works on an https:// page or on localhost");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("this browser cannot use a camera here");
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" }, audio: false });
    } catch (e) {
      // some built-in cameras reject the size or facing hints: ask for any camera instead
      if (e && (e.name === "OverconstrainedError" || e.name === "NotReadableError" || e.name === "AbortError")) this.stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      else throw e;
    }
    this.video.srcObject = this.stream;
    if (this.video.readyState < 1) await new Promise((res) => this.video.addEventListener("loadedmetadata", res, { once: true }));
    await this.video.play();
    if (!this.landmarker) {
      onStatus("Loading the hand tracker (about 8 MB, first time only)…");
      if (this.gpu === null) this.gpu = gpuInfo() || { renderer: "no WebGL2", software: true };
      await this.load(this.pickDelegate());
    }
    this.lastSeen = performance.now(); this.lastProbe = 0; this.probeHits = 0; this.errors = 0;
    onStatus("");
  }

  async load(delegate) {
    let lm = null;
    if (delegate === "GPU") {
      try { lm = await makeLandmarker("GPU"); }
      catch (e) { console.warn("hand tracker: the GPU engine failed, using the CPU", e); delegate = "CPU"; }
    }
    if (!lm && this.probe) { lm = this.probe; this.probe = null; } // the CPU checker is a ready CPU engine
    if (!lm) lm = await makeLandmarker("CPU");
    if (this.landmarker) try { this.landmarker.close(); } catch (e) { /* already gone */ }
    this.landmarker = lm; this.delegate = delegate; this.lastTs = 0;
    if (delegate === "CPU" && this.probe) { try { this.probe.close(); } catch (e) { /* */ } this.probe = null; }
  }

  // switch engines while running (from the settings, or when the GPU turns out blind); frames are skipped meanwhile
  async switchTo(delegate, reason) {
    if (this.switching) return;
    this.switching = true;
    try { await this.load(delegate); this.lastSeen = performance.now(); this.onChange(this.delegate, reason); }
    catch (e) { console.error(e); this.onChange(this.delegate, "error", e); }
    finally { this.switching = false; }
  }

  stop() {
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null; this.video.srcObject = null; this.lastTime = -1;
  }
  get running() { return !!this.stream; }

  // the hands in the newest video frame, mirrored (x → 1 − x) so the screen moves the way your hand does;
  // null when there is no new frame since the last call
  detect(now) {
    const v = this.video;
    if (!this.landmarker || this.switching || !this.stream || v.readyState < 2 || !v.videoWidth) return null;
    // a new camera frame; some browsers do not advance currentTime for a live camera, so also go on after 100 ms
    if (v.currentTime === this.lastTime && now - this.lastFrameAt < 100) return null;
    this.lastTime = v.currentTime; this.lastFrameAt = now;
    const ts = Math.max(now, this.lastTs + 1); this.lastTs = ts; // MediaPipe needs strictly rising timestamps
    let r;
    try { r = this.landmarker.detectForVideo(v, ts); this.errors = 0; }
    catch (e) {
      console.error("hand tracker:", e);
      if (this.delegate === "GPU") this.switchTo("CPU", "gpu-error");
      else if (++this.errors === 30) this.onChange(this.delegate, "error", e);
      return null;
    }
    const hands = toHands(r);
    if (hands.length) this.lastSeen = now;
    else if (this.delegate === "GPU" && HandTracker.preference === "auto") this.crossCheck(v, now);
    return hands;
  }

  // the GPU has seen no hand for 2 s: once a second, ask the CPU about the same frame. Two CPU sightings the GPU
  // missed mean the GPU is blind on this computer.
  crossCheck(v, now) {
    if (now - this.lastSeen < 2000 || now - this.lastProbe < 1000 || this.probing) return;
    this.lastProbe = now;
    if (!this.probe) {
      this.probing = true;
      makeLandmarker("CPU").then((p) => { this.probe = p; }).catch((e) => console.warn("hand tracker: no CPU check", e)).finally(() => { this.probing = false; });
      return;
    }
    let found = 0;
    try { found = this.probe.detectForVideo(v, now).landmarks.length; } catch (e) { return; }
    if (!found) { this.probeHits = 0; return; }
    if (++this.probeHits >= 2) {
      store.set(LEARNED_KEY, "CPU");
      this.switchTo("CPU", "gpu-blind");
    }
  }
}

function toHands(r) {
  const hands = (r.landmarks || []).map((lm, i) => ({
    label: (r.handedness && r.handedness[i] && r.handedness[i][0] && r.handedness[i][0].categoryName) || "Hand",
    landmarks: lm.map((p) => ({ x: 1 - p.x, y: p.y })),
  }));
  // keys must stay the same from frame to frame; the handedness label does that unless both hands get the same
  // label, in which case the side of the screen does
  const labels = hands.map((h) => h.label);
  const unique = new Set(labels).size === labels.length;
  if (unique) hands.forEach((h) => (h.key = h.label));
  else hands.slice().sort((a, b) => a.landmarks[0].x - b.landmarks[0].x).forEach((h, i) => (h.key = "side" + i));
  return hands;
}
