// Four-Legged Robot — the page: 3D view, joint sliders and movements.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { LEGS, KINDS, feet, restPose, clampPose } from "./src/kinematics.js?v=0.3.0";
import { TROT, trot, dance } from "./src/gait.js?v=0.3.0";
import { startTorque } from "./src/torque_view.js?v=0.3.0";

const VERSION = "0.3.0";
const $ = (id) => document.getElementById(id);
$("ver").textContent = "v" + VERSION;
const NAMES = { swing: "Side swing", hip: "Hip", knee: "Knee" };
const SHELL = new Set(["trunk", "cover", "head", "neck", "battery_door"]);
const nice = (s) => { s = s.replace(/_/g, " "); return s[0].toUpperCase() + s.slice(1); };

let poseLegs = () => {};                                             // set once the 3D model has loaded
startTorque((p) => { poseLegs(p); $("stage").scrollIntoView({ behavior: "smooth", block: "center" }); });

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
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true; orbit.minDistance = 0.25; orbit.maxDistance = 2.5; orbit.maxPolarAngle = Math.PI * 0.62; orbit.enablePan = false;
  const resetView = () => { const k = camera.aspect < 1 ? 1.5 : 1; camera.position.set(0.5 * k, 0.3 * k, 0.6 * k); orbit.target.set(0, 0.095, 0); orbit.update(); };
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(0.5, 1, 0.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.0006;
  Object.assign(sun.shadow.camera, { left: -0.3, right: 0.3, top: 0.3, bottom: -0.3, near: 0.3, far: 2 });
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.ShadowMaterial({ opacity: 0.35 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const GRID = 0.05, grid = new THREE.GridHelper(2, 2 / GRID, 0x2f6c9c, 0x1f5785); grid.position.y = -0.0005; scene.add(grid);
  const resize = () => { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  resize(); resetView(); new ResizeObserver(resize).observe(stage);

  const [robot, gltf] = await Promise.all([
    fetch("models/robot.json?v=" + VERSION).then((r) => { if (!r.ok) throw new Error("robot.json " + r.status); return r.json(); }),
    new GLTFLoader().loadAsync("models/robot.glb?v=" + VERSION),
  ]);
  const model = gltf.scene; scene.add(model);
  const pivots = new Map(), parts = [];
  model.traverse((o) => {
    const name = o.userData.name || o.name;                          // the loader strips ":" and "." from o.name
    if (name.startsWith("joint:")) pivots.set(name.slice(6), o);
    if (name.startsWith("part:")) o.traverse((m) => { if (m.isMesh) {
      m.material = m.material.clone(); m.castShadow = m.receiveShadow = true;
      m.userData.part = name.slice(5); m.userData.title = o.userData.title; parts.push(m);
    } });
  });
  const joints = robot.joints.map((j) => ({ ...j, k: new THREE.Vector3(...j.axis), node: pivots.get(j.name) }));

  let pose = restPose(robot), move = "stand", leg = LEGS[0], amount = 0, clock = 0;
  function show() {
    for (const j of joints) j.node.quaternion.setFromAxisAngle(j.k, THREE.MathUtils.degToRad(pose[j.name] - j.rest));
    // stand the lowest foot on the floor
    model.position.y = -(Math.min(...Object.values(feet(robot, pose)).map((p) => p[2])) - robot.footRadius) / 1000;
  }

  // ---------- controls ----------
  const legBox = $("legs"), sliders = $("sliders");
  for (const l of LEGS) {
    const b = Object.assign(document.createElement("button"), { className: "btn", type: "button", textContent: nice(l) });
    b.dataset.leg = l; b.onclick = () => { leg = l; drawSliders(); }; legBox.append(b);
  }
  // a rear hip bracket is turned around, so the same movement has the opposite sign there
  const share = (to, kind, v) => kind === "swing" && to.startsWith("rear") !== leg.startsWith("rear") ? -v : v;
  function drawSliders() {
    for (const b of legBox.children) b.setAttribute("aria-pressed", b.dataset.leg === leg);
    sliders.replaceChildren(...KINDS.map((kind) => {
      const j = joints.find((x) => x.name === `${leg}.${kind}`), id = "s-" + kind;
      const box = document.createElement("div"); box.className = "ctl";
      box.innerHTML = `<div class="row"><label for="${id}">${NAMES[kind]}</label><output for="${id}"></output></div><input type="range" id="${id}" step="1" min="${j.min}" max="${j.max}">`;
      const input = box.querySelector("input");
      input.dataset.joint = j.name;
      input.oninput = () => {
        setMove("hold");
        const v = +input.value;
        for (const l of $("allLegs").checked ? LEGS : [leg]) pose[`${l}.${kind}`] = share(l, kind, v);
        pose = clampPose(robot, pose); show(); syncSliders();
      };
      return box;
    }));
    syncSliders();
  }
  function syncSliders() {
    for (const i of sliders.querySelectorAll("input")) {
      const v = pose[i.dataset.joint];
      if (document.activeElement !== i || move !== "hold") i.value = v;
      i.closest(".ctl").querySelector("output").textContent = Math.round(v) + "°";
    }
  }
  function setMove(m) {
    if (m === move) return;
    move = m; if (m !== "hold") { clock = 0; amount = 0; }
    for (const b of document.querySelectorAll("[data-move]")) b.setAttribute("aria-pressed", b.dataset.move === m);
    if (m === "stand") { pose = restPose(robot); show(); syncSliders(); }
  }
  poseLegs = ({ hip, knee }) => {
    setMove("hold"); pose = restPose(robot);
    for (const l of LEGS) { pose[l + ".hip"] = hip; pose[l + ".knee"] = knee; }
    pose = clampPose(robot, pose); show(); syncSliders();
  };
  for (const b of document.querySelectorAll("[data-move]")) b.onclick = () => setMove(b.dataset.move);
  $("resetView").onclick = resetView;
  $("inside").onchange = (e) => { for (const m of parts) if (SHELL.has(m.userData.part)) {
    m.material.transparent = e.target.checked; m.material.opacity = e.target.checked ? 0.16 : 1; m.material.depthWrite = !e.target.checked; m.castShadow = !e.target.checked; m.material.needsUpdate = true;
  } };

  // ---------- click a part for its name ----------
  const ray = new THREE.Raycaster(), chip = $("partChip"); let down = null, lit = null;
  const canvas = renderer.domElement;
  canvas.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera);
    const hit = ray.intersectObjects(parts.filter((m) => !m.material.transparent), false)[0]?.object;
    if (lit) lit.material.emissive.set(0); lit = hit || null; chip.hidden = !hit;
    if (hit) { hit.material.emissive.set(0x3a5a10); const n = hit.userData.part.split(".")[0]; chip.textContent = LEGS.includes(n) ? `${nice(n)}: ${hit.userData.title.toLowerCase()}` : hit.userData.title; }
  });

  drawSliders(); show(); loading.hidden = true;
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (move === "walk" || move === "dance") {
      clock += dt; amount = Math.min(1, amount + dt / 0.6);
      pose = (move === "walk" ? trot : dance)(clock, amount); show(); syncSliders();
      // the floor passes at the speed of a foot that doesn't slip; the head points to +Z on screen
      if (move === "walk") grid.position.z = (grid.position.z - amount * TROT.stride / (TROT.duty * TROT.period) / 1000 * dt) % GRID;
    }
    orbit.update(); renderer.render(scene, camera);
  });
  document.documentElement.dataset.ready = "true";
}
