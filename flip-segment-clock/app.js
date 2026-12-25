// Flip-segment Clock — the page: 3D view, the time, and the drums that show it.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { SEGMENTS, STEP, pose, digitAt, Drums } from "./src/mechanism.js?v=0.2.0";

const VERSION = "0.2.0";
const $ = (id) => document.getElementById(id);
$("ver").textContent = "v" + VERSION;
const DIGITS = ["hour_tens", "hour_ones", "minute_tens", "minute_ones"];
const NAMES = ["Hours tens", "Hours ones", "Minutes tens", "Minutes ones"];
const COVERS = /^part:(shell|cover|colon.*|.*\.carrier)$/;              // see-through in "See the cams and levers"
const TINTS = [[/\.cam_/, 0x3f9bd8], [/\.(lever_|stub)/, 0xf08a3c]];              // and the colors that tell the moving parts apart there

const loading = $("loading");
start().catch((e) => { console.error(e); loading.hidden = false; loading.textContent = "The 3D model could not be shown. Your browser may have WebGL turned off."; });

async function start() {
  const stage = $("stage");
  const renderer = new THREE.WebGLRenderer({ canvas: $("view"), antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 20);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true; orbit.minDistance = 0.2; orbit.maxDistance = 2.5; orbit.maxPolarAngle = Math.PI * 0.55; orbit.enablePan = false;
  const resetView = () => { const k = Math.max(1, 1.45 / camera.aspect); camera.position.set(0.14 * k, 0.05 + 0.11 * k, 0.49 * k); orbit.target.set(0, 0.05, 0); orbit.update(); };
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(0.35, 0.8, 0.8); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 4; sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.0009;
  Object.assign(sun.shadow.camera, { left: -0.2, right: 0.2, top: 0.2, bottom: -0.2, near: 0.3, far: 2 });
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.ShadowMaterial({ opacity: 0.35 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const grid = new THREE.GridHelper(2, 40, 0x2f6c9c, 0x1f5785); grid.position.y = -0.0005; scene.add(grid);
  const resize = () => { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  resize(); resetView(); new ResizeObserver(resize).observe(stage);

  const [data, gltf] = await Promise.all([
    fetch("models/clock.json?v=" + VERSION).then((r) => { if (!r.ok) throw new Error("clock.json " + r.status); return r.json(); }),
    new GLTFLoader().loadAsync("models/clock.glb?v=" + VERSION),
  ]);
  scene.add(gltf.scene);
  const pivots = new Map(), parts = [], covers = [], tinted = [];
  gltf.scene.traverse((o) => {
    const name = o.userData.name || o.name;                          // the loader strips ":" and "." from o.name
    if (name.startsWith("joint:")) pivots.set(name.slice(6), o);
    if (name.startsWith("part:")) o.traverse((m) => { if (m.isMesh) {
      m.material = m.material.clone(); m.castShadow = m.receiveShadow = true;
      m.userData.title = o.userData.title; parts.push(m); if (COVERS.test(name)) covers.push(m);
      const tint = TINTS.find(([re]) => re.test(name)); if (tint) tinted.push([m.material, m.material.color.clone(), new THREE.Color(tint[1])]);
    } });
  });
  const joints = new Map(data.joints.map((j) => [j.name, { node: pivots.get(j.name), rest: j.rest, axis: new THREE.Vector3(...j.axis) }]));
  const turn = (name, degrees) => { const j = joints.get(name); j.node.quaternion.setFromAxisAngle(j.axis, THREE.MathUtils.degToRad(degrees - j.rest)); };

  // ---------- the time ----------
  const digitsOf = (minutes) => { const h = Math.floor(minutes / 60), m = minutes % 60; return [Math.floor(h / 10), h % 10, Math.floor(m / 10), m % 10]; };
  const clockNow = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const DAY = 1440, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let live = true, minutes = clockNow(), next = null;
  const drums = new Drums(digitsOf(minutes));
  const drawn = [NaN, NaN, NaN, NaN];
  function draw() {
    drums.at.forEach((a, i) => {
      if (a === drawn[i]) return;
      drawn[i] = a;
      const d = DIGITS[i] + "_digit."; turn(d + "turn", a);
      for (const s of SEGMENTS) { const p = pose(s, a); turn(d + "flip_" + s, p.bar); turn(d + "swing_" + s, p.lever); }
    });
  }
  const field = $("time"), two = (n) => String(n).padStart(2, "0");
  function show(m) { minutes = m; drums.show(digitsOf(m)); field.value = two(Math.floor(m / 60)) + ":" + two(m % 60); }
  function setLive(on) { live = on; next = null; $("now").setAttribute("aria-pressed", on); if (on) show(clockNow()); }
  $("now").onclick = () => setLive(true);
  $("minute").onclick = () => { setLive(false); show((minutes + 1) % DAY); };
  $("ten").onclick = () => { setLive(false); show(599); next = 600; };
  field.onchange = () => { const m = field.value.match(/^(\d\d):(\d\d)/); if (m) { setLive(false); show(+m[1] * 60 + +m[2]); } };
  NAMES.forEach((name, i) => {
    const b = Object.assign(document.createElement("button"), { className: "btn", type: "button", textContent: "HHMM"[i] + (i % 2 ? "₂" : "₁"), title: name });
    b.setAttribute("aria-label", name + " forward one");
    b.onclick = () => { setLive(false); drums.goal[i] += STEP; field.value = ""; };
    $("digits").append(b);
  });
  $("resetView").onclick = resetView;
  $("inside").onchange = (e) => { for (const [mat, plain, tint] of tinted) mat.color.copy(e.target.checked ? tint : plain); for (const m of covers) {
    m.material.transparent = e.target.checked; m.material.opacity = e.target.checked ? 0.1 : 1; m.material.depthWrite = !e.target.checked; m.castShadow = !e.target.checked; m.material.needsUpdate = true;
  } };

  // ---------- click a part for its name ----------
  const ray = new THREE.Raycaster(), chip = $("partChip"), canvas = renderer.domElement; let down = null, lit = null;
  canvas.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera);
    const hit = ray.intersectObjects(parts.filter((m) => !m.material.transparent), false)[0]?.object;
    if (lit) lit.material.emissive.set(0); lit = hit || null; chip.hidden = !hit;
    if (hit) { hit.material.emissive.set(0x3a5a10); chip.textContent = hit.userData.title; }
  });

  loading.hidden = true;
  setLive(true); draw();
  let inView = true;                                                 // no drawing while scrolled past
  new IntersectionObserver(([e]) => { inView = e.isIntersecting; }).observe(stage);
  let last = performance.now();
  renderer.setAnimationLoop((t) => {
    const dt = Math.min(0.1, Math.max(0, (t - last) / 1000)); last = t;
    if (live && clockNow() !== minutes) show(clockNow());
    if (drums.moving) drums.tick(still ? 1e3 : dt * ($("slow").checked ? 0.25 : 1));
    else if (next !== null) { const m = next; next = null; show(m); }
    draw(); orbit.update();
    if (inView) renderer.render(scene, camera);
  });
  window.__clock = { shown: () => drums.at.map(digitAt).join(""), moving: () => drums.moving };       // for the browser check
}
