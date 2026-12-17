// Handle — page logic: the 3D view, mouse/touch control, and hand control through the gesture engine.
// The view is a fixed camera looking down −Z at a pivot; rotating turns the pivot (as if you held the part),
// zooming moves the camera along Z, moving shifts the camera sideways. All model units are millimetres.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GestureEngine, DEFAULTS } from "./src/gestures.js?v=1.0.1";
import { HandTracker, BONES } from "./src/hands.js?v=1.0.1";
import { loadFiles, loadUrl, FORMATS, ext } from "./src/loaders.js?v=1.0.1";

var VERSION = "1.0.1";
const $ = (id) => document.getElementById(id);
$("ver").textContent = "v" + VERSION;

// ---------- scene ----------
const canvas = $("view"), stage = $("stage");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 1e6);
scene.add(camera);
const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(0.6, 1, 1.2); camera.add(key);
scene.add(new THREE.HemisphereLight(0xdff2ff, 0x0a2f52, 0.6));
const pivot = new THREE.Group(); scene.add(pivot);
let model = null, parts = [], radius = 50, fitDist = 200, currentFile = null;
const view = { dist: 200, panX: 0, panY: 0 };

// colour-blind-separable part colours, readable on the blueprint background
const PALETTE = ["#c9d6e3", "#e0a458", "#6fb7d6", "#9bd39b", "#d68c8c", "#b7a1e0", "#e3d27a", "#8fc9c0"];
const edgeMat = new THREE.LineBasicMaterial({ color: 0x0a2440, transparent: true, opacity: 0.55 });

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); fit(false);
}
new ResizeObserver(resize).observe(stage);

// ---------- loading ----------
const loadingEl = $("loading");
function status(msg, err = false) { loadingEl.hidden = !msg; loadingEl.textContent = msg || ""; loadingEl.classList.toggle("err", err); }

async function open(getter, label) {
  status("Opening " + label + "…");
  try {
    const res = await getter((m) => status(m));
    show(res, label);
    status("");
  } catch (e) { console.error(e); status("Could not open " + label + ": " + (e.message || e), true); }
}

function show(res, label) {
  if (model) { pivot.remove(model); model.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
  currentFile = { ...res, label };
  model = new THREE.Group();
  const upWrap = new THREE.Group(); upWrap.add(res.root); model.add(upWrap); model.userData.upWrap = upWrap;
  parts = res.parts.map((p, i) => {
    const mesh = p.object;
    const c = mesh.userData.color ? new THREE.Color().setRGB(...mesh.userData.color, THREE.SRGBColorSpace) : new THREE.Color(PALETTE[i % PALETTE.length]);
    if (!mesh.userData.keepMaterial) mesh.material = new THREE.MeshStandardMaterial({ color: c, metalness: 0.35, roughness: 0.45, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    else if (mesh.material) mesh.material.side = THREE.DoubleSide;
    const tris = (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.getAttribute("position").count) / 3;
    return { name: p.name, mesh, color: "#" + c.getHexString(THREE.SRGBColorSpace), tris, edges: null };
  });
  pivot.add(model);
  applyUp(); buildEdges(); listParts(); applyWire();
  setView("iso", false); fit(true);
  const tris = parts.reduce((s, p) => s + p.tris, 0);
  info(label, res, tris);
}

function applyUp() {
  if (!model) return;
  const sel = $("upSel").value, up = sel === "auto" ? currentFile.upAxis : sel;
  const w = model.userData.upWrap; w.rotation.set(up === "z" ? -Math.PI / 2 : 0, 0, 0);
  w.position.set(0, 0, 0); w.updateMatrixWorld(true);
  // centre the part on the pivot so it turns about its own middle
  const box = new THREE.Box3().setFromObject(w);
  const c = box.getCenter(new THREE.Vector3()); w.position.sub(c);
  const s = box.getBoundingSphere(new THREE.Sphere()); radius = Math.max(1e-3, s.radius);
  model.userData.size = box.getSize(new THREE.Vector3());
  camera.near = radius / 100; camera.far = radius * 400; camera.updateProjectionMatrix();
}

function buildEdges() {
  for (const p of parts) {
    if (p.edges) { p.edges.parent.remove(p.edges); p.edges.geometry.dispose(); p.edges = null; }
    if (!$("edgesChk").checked || p.tris > 400000) continue;
    p.edges = new THREE.LineSegments(new THREE.EdgesGeometry(p.mesh.geometry, 28), edgeMat);
    p.edges.visible = p.mesh.visible; p.mesh.add(p.edges);
  }
}
function applyWire() { for (const p of parts) if (p.mesh.material) p.mesh.material.wireframe = $("wireChk").checked; }

function listParts() {
  const ul = $("parts"); ul.textContent = "";
  if (parts.length < 2) return;
  for (const p of parts) {
    const li = document.createElement("li"), lab = document.createElement("label"), cb = document.createElement("input");
    cb.type = "checkbox"; cb.checked = true;
    cb.onchange = () => { p.mesh.visible = cb.checked; };
    const sw = document.createElement("span"); sw.className = "sw"; sw.style.background = p.color;
    const n = document.createElement("span"); n.className = "n"; n.textContent = p.name; n.title = p.name;
    lab.append(cb, sw, n); li.append(lab); ul.append(li);
  }
}

function info(label, res, tris) {
  const s = model.userData.size; // in three.js axes after the up-axis turn: x, y (up), z
  const cad = [s.x, s.z, s.y].map((v) => v >= 100 ? v.toFixed(0) : v.toFixed(1));
  const el = $("info"); el.textContent = "";
  const add = (k, v) => { const sp = document.createElement("span"); sp.append(k + " "); const b = document.createElement("b"); b.textContent = v; sp.append(b); el.append(sp); };
  add("file", label); add("size", cad.join(" × ") + " mm"); add("parts", String(parts.length)); add("triangles", tris.toLocaleString("en"));
  if (res.note) add("note", res.note);
}

// ---------- the view ----------
const tmpQ = new THREE.Quaternion(), AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
function turn(axis, angle) { tmpQ.setFromAxisAngle(AX[axis], angle); pivot.quaternion.premultiply(tmpQ); }
function zoomBy(f) { view.dist = THREE.MathUtils.clamp(view.dist / f, radius * 0.25, radius * 40); }
function panBy(dxFrac, dyFrac) {
  // a full-width move of the hand or pointer moves the part across the visible width at its distance
  const h = 2 * view.dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), w = h * camera.aspect;
  view.panX -= dxFrac * w; view.panY += dyFrac * h;
}
function fit(reset) {
  fitDist = radius / Math.sin(THREE.MathUtils.degToRad(Math.min(camera.fov, camera.fov * camera.aspect) / 2)) * 1.08;
  if (reset) { view.dist = fitDist; view.panX = view.panY = 0; }
}

const VIEWS = { // pivot orientation that shows each FreeCAD view (FreeCAD Z-up has been turned to three.js Y-up)
  front: new THREE.Euler(0, 0, 0),
  top: new THREE.Euler(Math.PI / 2, 0, 0),
  right: new THREE.Euler(0, -Math.PI / 2, 0),
  iso: new THREE.Euler(Math.atan(1 / Math.SQRT2), -Math.PI / 4, 0, "XYZ"),
};
let anim = null;
function setView(name, animate = true) {
  const q = new THREE.Quaternion().setFromEuler(VIEWS[name]);
  spin.w = null;
  if (!animate) { pivot.quaternion.copy(q); return; }
  anim = { from: pivot.quaternion.clone(), to: q, t0: performance.now(), dist0: view.dist, pan0: [view.panX, view.panY], resetZoom: false };
}
function resetView() { setView("iso"); anim.resetZoom = true; }

// spin after a flick: angular velocity about the screen axes, decaying
const spin = { w: null, recent: [] };
function noteTurn(dx, dy, t) { spin.recent.push({ dx, dy, t }); while (spin.recent.length && t - spin.recent[0].t > 120) spin.recent.shift(); }
function release(t) {
  const r = spin.recent.filter((s) => t - s.t < 120); spin.recent = [];
  if (!$("spinChk").checked || r.length < 2) return;
  const dt = Math.max(16, t - r[0].t) / 1000, dx = r.reduce((s, a) => s + a.dx, 0) / dt, dy = r.reduce((s, a) => s + a.dy, 0) / dt;
  if (Math.hypot(dx, dy) > 1.2) spin.w = { x: dx, y: dy };
}

// ---------- mouse and touch ----------
const pointers = new Map(); let pinchRef = null;
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId); spin.w = null; anim = null;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey });
  pinchRef = null;
});
canvas.addEventListener("pointermove", (e) => {
  const p = pointers.get(e.pointerId); if (!p) return;
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (pointers.size === 1) {
    const dx = (e.clientX - p.x) / W, dy = (e.clientY - p.y) / H;
    if (p.pan) panBy(dx, dy);
    else { const g = 2 * Math.PI * 0.9; turn("y", dx * g); turn("x", dy * g * H / W); noteTurn(dx * g, dy * g * H / W, performance.now()); }
  } else if (pointers.size === 2) {
    p.x = e.clientX; p.y = e.clientY;
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (pinchRef) { zoomBy(d / pinchRef.d); panBy((m.x - pinchRef.m.x) / W, (m.y - pinchRef.m.y) / H); }
    pinchRef = { d, m };
    return;
  }
  p.x = e.clientX; p.y = e.clientY;
});
const up = (e) => { if (pointers.delete(e.pointerId) && pointers.size === 0) release(performance.now()); pinchRef = null; };
canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

// ---------- hands ----------
const engine = new GestureEngine();
const tracker = new HandTracker($("video"));
const overlay = $("overlay"), octx = overlay.getContext("2d");
let lastHands = [], lastResult = null, trackFps = 0, lastDetect = 0;

function applyGains() {
  const r = +$("rotGain").value, z = +$("zoomGain").value, p = +$("pinchGain").value;
  engine.set({ rotateGain: DEFAULTS.rotateGain * r, zoomGain: DEFAULTS.zoomGain * z, pinchOn: DEFAULTS.pinchOn * p, pinchOff: DEFAULTS.pinchOff * p, rollEnabled: $("rollChk").checked });
  $("rotOut").textContent = r.toFixed(1) + "×"; $("zoomOut").textContent = z.toFixed(1) + "×"; $("pinchOut").textContent = p.toFixed(2) + "×";
}
for (const id of ["rotGain", "zoomGain", "pinchGain", "rollChk"]) $(id).addEventListener("input", applyGains);
applyGains();

async function toggleHands() {
  const btn = $("camBtn");
  if (tracker.running) {
    tracker.stop(); btn.textContent = "Start hand control"; btn.classList.remove("on"); $("camBox").hidden = true; $("modeChip").hidden = true; $("ring").hidden = true;
    $("camStatus").textContent = ""; return;
  }
  btn.disabled = true;
  try {
    await tracker.start((m) => { $("camStatus").textContent = m; });
    noHandSince = 0; hinted = false;
    btn.textContent = "Stop hand control"; btn.classList.add("on");
    $("camBox").hidden = false; $("modeChip").hidden = false;
    $("camStatus").textContent = trackingText() + " Hold your hand up in front of the camera.";
  } catch (e) {
    console.error(e); tracker.stop();
    $("camStatus").textContent = e && e.name === "NotAllowedError" ? "Camera permission was refused. Allow the camera for this page and try again."
      : e && e.name === "NotFoundError" ? "No camera was found." : "Could not start hand control: " + (e.message || e);
  } finally { btn.disabled = false; }
}
$("camBtn").addEventListener("click", toggleHands);

const ENGINE_NAME = { GPU: "the graphics chip", CPU: "the processor" };
const trackingText = () => "Tracking on " + ENGINE_NAME[tracker.delegate] + ".";
tracker.onChange = (delegate, reason, err) => {
  if (!tracker.running) return;
  $("camStatus").textContent = reason === "gpu-blind" ? "This computer's graphics chip missed your hand, so tracking moved to the processor. It will start there next time."
    : reason === "gpu-error" ? "The graphics chip failed, so tracking moved to the processor."
    : reason === "error" ? "The hand tracker keeps failing: " + ((err && err.message) || err) + ". Try the other engine under “Hand tracker runs on”."
    : trackingText();
};
$("engineSel").value = HandTracker.preference;
$("engineSel").addEventListener("change", (e) => {
  HandTracker.preference = e.target.value;
  if (tracker.running) { $("camStatus").textContent = "Switching the hand tracker…"; tracker.switchTo(tracker.pickDelegate(), "user"); }
});

const MODE_LABEL = { idle: "Hands: ready", rotate: "Rotate", zoom: "Zoom", pan: "Move", reset: "Hold to reset" };
const POSE_COLOR = { pinch: "#7dd3fc", fist: "#7ee0a0", open: "#ffcf4a", other: "#bfe4ff" };
let noHandSince = 0, hinted = false;
function handFrame(now) {
  let hands;
  try { hands = tracker.detect(now); } catch (e) { console.error(e); return; } // never let tracking stop the 3D view
  if (!hands) return;
  // no hand for 8 s: say what helps
  if (hands.length) { noHandSince = 0; if (hinted) { hinted = false; $("camStatus").textContent = trackingText(); } }
  else if (!noHandSince) noHandSince = now;
  else if (!hinted && now - noHandSince > 8000) {
    hinted = true;
    $("camStatus").textContent = "No hand seen yet. Hold your palm toward the camera, 30–80 cm away, with light on it." +
      (tracker.delegate === "GPU" ? " If it still finds nothing, choose “Processor” under “Hand tracker runs on”." : "");
  }
  if (lastDetect) trackFps = trackFps * 0.9 + (1000 / Math.max(1, now - lastDetect)) * 0.1;
  lastDetect = now; lastHands = hands;
  applyResult(engine.update(hands, now), now);
}
function applyResult(res, now) {
  const prevMode = lastResult ? lastResult.mode : "idle"; lastResult = res;
  for (const op of res.ops) {
    if (op.type === "rotate") { spin.w = null; anim = null; turn("y", op.dx); turn("x", op.dy); noteTurn(op.dx, op.dy, now); }
    else if (op.type === "zoom") { anim = null; zoomBy(op.factor); }
    else if (op.type === "roll") turn("z", -op.angle);
    else if (op.type === "pan") { anim = null; panBy(op.dx, op.dy); }
    else if (op.type === "reset") resetView();
  }
  if (prevMode === "rotate" && res.mode !== "rotate") release(now);
  const chip = $("modeChip"); chip.textContent = MODE_LABEL[res.mode]; chip.className = "chip " + res.mode;
  const ring = $("ring"); ring.hidden = res.mode !== "reset";
  $("ringFg").style.strokeDashoffset = String(150.8 * (1 - res.resetProgress));
  document.querySelectorAll(".gestures tr").forEach((tr, i) => tr.classList.toggle("active", ["rotate", "zoom", "pan", "reset"][i] === res.mode));
  drawHands(res);
}

function drawHands(res) {
  const w = overlay.clientWidth, h = overlay.clientHeight, dpr = window.devicePixelRatio || 1;
  if (overlay.width !== Math.round(w * dpr)) { overlay.width = Math.round(w * dpr); overlay.height = Math.round(h * dpr); }
  octx.setTransform(dpr, 0, 0, dpr, 0, 0); octx.clearRect(0, 0, w, h);
  // the video is drawn with object-fit: cover; map landmark coordinates the same way
  const v = $("video"), vw = v.videoWidth || 640, vh = v.videoHeight || 480, s = Math.max(w / vw, h / vh);
  const ox = (w - vw * s) / 2, oy = (h - vh * s) / 2, P = (p) => [ox + p.x * vw * s, oy + p.y * vh * s];
  for (const hand of lastHands) {
    const pose = (res.hands.find((x) => x.key === hand.key) || {}).pose || "other";
    octx.strokeStyle = POSE_COLOR[pose]; octx.lineWidth = 2; octx.globalAlpha = 0.9;
    octx.beginPath();
    for (const [a, b] of BONES) { const [x1, y1] = P(hand.landmarks[a]), [x2, y2] = P(hand.landmarks[b]); octx.moveTo(x1, y1); octx.lineTo(x2, y2); }
    octx.stroke();
    octx.fillStyle = POSE_COLOR[pose];
    for (const p of hand.landmarks) { const [x, y] = P(p); octx.beginPath(); octx.arc(x, y, 2.2, 0, 7); octx.fill(); }
    if (pose === "pinch") { const [x, y] = P({ x: (hand.landmarks[4].x + hand.landmarks[8].x) / 2, y: (hand.landmarks[4].y + hand.landmarks[8].y) / 2 }); octx.lineWidth = 2.5; octx.beginPath(); octx.arc(x, y, 9, 0, 7); octx.stroke(); }
  }
  octx.globalAlpha = 1;
  const dbg = $("debug"); dbg.hidden = !$("debugChk").checked;
  if (!dbg.hidden) dbg.textContent = trackFps.toFixed(0) + " fps · " + tracker.delegate + " · " + res.mode + "\n" + res.hands.map((x) => x.key + ": " + x.pose + "  pinch " + x.pinch.toFixed(2) + "  reach " + x.reach.map((r) => r.toFixed(2)).join(" ")).join("\n");
}
$("previewChk").addEventListener("change", () => $("camBox").classList.toggle("nopreview", !$("previewChk").checked));

// ---------- loop ----------
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (tracker.running) handFrame(now);
  if (anim) {
    const k = Math.min(1, (now - anim.t0) / 450), e = 1 - Math.pow(1 - k, 3);
    pivot.quaternion.slerpQuaternions(anim.from, anim.to, e);
    if (anim.resetZoom) { view.dist = anim.dist0 + (fitDist - anim.dist0) * e; view.panX = anim.pan0[0] * (1 - e); view.panY = anim.pan0[1] * (1 - e); }
    if (k >= 1) anim = null;
  }
  if (spin.w) {
    turn("y", spin.w.x * dt); turn("x", spin.w.y * dt);
    const decay = Math.exp(-dt * 1.6); spin.w.x *= decay; spin.w.y *= decay;
    if (Math.hypot(spin.w.x, spin.w.y) < 0.05) spin.w = null;
  }
  camera.position.set(view.panX, view.panY, view.dist);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- controls ----------
$("views").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setView(b.dataset.v); });
$("fitBtn").addEventListener("click", resetView);
$("edgesChk").addEventListener("change", buildEdges);
$("wireChk").addEventListener("change", applyWire);
$("upSel").addEventListener("change", () => { if (model) { applyUp(); fit(true); info(currentFile.label, currentFile, parts.reduce((s, p) => s + p.tris, 0)); } });
$("openBtn").addEventListener("click", () => $("fileIn").click());
$("fileIn").addEventListener("change", (e) => { const files = [...e.target.files]; if (files.length) openFiles(files); e.target.value = ""; });
$("sampleSel").addEventListener("change", (e) => { $("upSel").value = "auto"; open((s) => loadUrl(e.target.value, s), e.target.value.split("/").pop()); });
function openFiles(files) {
  const main = files.find((f) => FORMATS.includes(ext(f.name)));
  $("upSel").value = "auto";
  open((s) => loadFiles(files, s), main ? main.name : files[0].name);
}
let dragDepth = 0;
stage.addEventListener("dragenter", (e) => { e.preventDefault(); dragDepth++; $("drop").hidden = false; });
stage.addEventListener("dragover", (e) => e.preventDefault());
stage.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; $("drop").hidden = true; } });
stage.addEventListener("drop", (e) => { e.preventDefault(); dragDepth = 0; $("drop").hidden = true; const files = [...e.dataTransfer.files]; if (files.length) openFiles(files); });
window.addEventListener("keydown", (e) => {
  if (e.target.closest("input, select, textarea") || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === "h") toggleHands();
  else if (k === "r") resetView();
  else if (k === "f") setView("front"); else if (k === "t") setView("top"); else if (k === "s") setView("right"); else if (k === "i") setView("iso");
  else if (k === "e") { $("edgesChk").checked = !$("edgesChk").checked; buildEdges(); }
  else if (k === "w") { $("wireChk").checked = !$("wireChk").checked; applyWire(); }
});

// for tests and the curious: the engine and the view, reachable from the console
window.handle = { engine, view, pivot, get parts() { return parts; }, feed: (hands, t) => { lastHands = hands; const r = engine.update(hands, t); applyResult(r, t); return r; }, VERSION };

open((s) => loadUrl($("sampleSel").value, s), "pillow-block.glb");
