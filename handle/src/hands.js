// Handle — the camera and MediaPipe's hand landmarker. Every frame stays in the browser: the video is never uploaded.
// Only the tracking engine (WebAssembly) and its model are downloaded, once, from pinned public URLs.
const MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0";
const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

export class HandTracker {
  constructor(video) { this.video = video; this.landmarker = null; this.stream = null; this.lastTime = -1; this.delegate = null; }

  async start(onStatus = () => {}) {
    onStatus("Asking for the camera…");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("this browser cannot use a camera here (the page needs https)");
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" }, audio: false });
    this.video.srcObject = this.stream;
    await this.video.play();
    if (!this.landmarker) {
      onStatus("Loading the hand tracker (about 8 MB, first time only)…");
      const { FilesetResolver, HandLandmarker } = await import(MP + "/vision_bundle.mjs");
      const fileset = await FilesetResolver.forVisionTasks(MP + "/wasm");
      const opts = (delegate) => ({ baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: "VIDEO", numHands: 2,
        minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.6, minTrackingConfidence: 0.5 });
      try { this.landmarker = await HandLandmarker.createFromOptions(fileset, opts("GPU")); this.delegate = "GPU"; }
      catch (e) { this.landmarker = await HandLandmarker.createFromOptions(fileset, opts("CPU")); this.delegate = "CPU"; }
    }
    onStatus("");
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
    if (!this.landmarker || !this.stream || v.readyState < 2 || v.currentTime === this.lastTime) return null;
    this.lastTime = v.currentTime;
    const r = this.landmarker.detectForVideo(v, now);
    const hands = r.landmarks.map((lm, i) => ({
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
}
