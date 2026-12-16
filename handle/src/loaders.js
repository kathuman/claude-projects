// Handle — turns a file into three.js meshes. Every loader returns { root, parts, units, upAxis, note } where
// root is a THREE.Group in millimetres, parts is [{ name, object }] and upAxis is the file's own up axis
// ('z' for CAD formats, 'y' for glTF, which the caller turns into three.js's Y-up).
//
// Formats: STL, OBJ (mesh formats: units unknown, read as millimetres), glTF/GLB (metres by the glTF spec → ×1000),
// STEP, IGES and BREP (B-rep: triangulated by OpenCascade compiled to WebAssembly, occt-import-js, loaded only when
// such a file is opened), and FreeCAD's own .FCStd (a zip of BREP files; see fcstd.js for which ones are drawn).
import * as THREE from "three";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { listZip, readEntry, readText } from "./zip.js?v=1.0.0";
import { shapesToShow } from "./fcstd.js?v=1.0.0";

const OCCT = "https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/";
export const FORMATS = ["stl", "obj", "glb", "gltf", "step", "stp", "iges", "igs", "brep", "brp", "fcstd"];
export const ext = (name) => (name.match(/\.([a-z0-9]+)$/i) || [, ""])[1].toLowerCase();

let occtPromise = null;
function occt() {
  if (!occtPromise) occtPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = OCCT + "occt-import-js.js"; s.async = true;
    s.onload = () => window.occtimportjs({ locateFile: (f) => OCCT + f }).then(resolve, reject);
    s.onerror = () => { occtPromise = null; reject(new Error("could not download the STEP/FreeCAD reader (OpenCascade) — are you online?")); };
    document.head.appendChild(s);
  });
  return occtPromise;
}
// fine enough to look smooth on fillets, coarse enough to stay fast: deflection relative to the part's size
const TRI = { linearDeflectionType: "bounding_box_ratio", linearDeflection: 0.0008, angularDeflection: 0.25 };

function occtMeshes(result, label) {
  if (!result || !result.success) throw new Error("OpenCascade could not read " + label);
  return result.meshes.map((m, i) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(m.attributes.position.array, 3));
    if (m.attributes.normal) g.setAttribute("normal", new THREE.Float32BufferAttribute(m.attributes.normal.array, 3));
    g.setIndex(new THREE.Uint32BufferAttribute(Uint32Array.from(m.index.array), 1));
    if (!m.attributes.normal) g.computeVertexNormals();
    return { name: m.name || label + (result.meshes.length > 1 ? " " + (i + 1) : ""), geometry: g, color: m.color || null };
  });
}

function group(parts) {
  const root = new THREE.Group();
  return { root, parts: parts.map((p) => { const mesh = new THREE.Mesh(p.geometry, null); mesh.name = p.name; mesh.userData.color = p.color; root.add(mesh); return { name: p.name, object: mesh }; }) };
}

// files: the File objects picked or dropped together (a .gltf may come with its .bin and textures)
export async function loadFiles(files, onStep = () => {}) {
  const main = files.find((f) => FORMATS.includes(ext(f.name)) && ext(f.name) !== "bin");
  if (!main) throw new Error("open an .stl, .obj, .glb/.gltf, .step/.stp, .iges, .brep or FreeCAD .FCStd file");
  const kind = ext(main.name), name = main.name;
  const buf = await main.arrayBuffer();

  if (kind === "stl") {
    const g = new STLLoader().parse(buf);
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    return { ...group([{ name: name.replace(/\.stl$/i, ""), geometry: g, color: g.hasColors ? null : null }]), units: "mm (assumed)", upAxis: "z", note: "STL has no units; millimetres assumed" };
  }
  if (kind === "obj") {
    const obj = new OBJLoader().parse(new TextDecoder().decode(buf));
    const parts = [];
    obj.traverse((o) => { if (o.isMesh) parts.push({ name: o.name || "part " + (parts.length + 1), geometry: o.geometry, color: null }); });
    return { ...group(parts), units: "mm (assumed)", upAxis: "z", note: "OBJ has no units; millimetres assumed" };
  }
  if (kind === "glb" || kind === "gltf") {
    const urls = new Map(files.map((f) => [f.name, URL.createObjectURL(f)]));
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((u) => { const base = decodeURIComponent(u.split("/").pop().split("?")[0]); return urls.get(base) || u; });
    try {
      const gltf = await new GLTFLoader(manager).loadAsync(urls.get(main.name));
      const root = gltf.scene; root.scale.multiplyScalar(1000); // glTF is in metres; Handle works in millimetres
      const parts = [];
      root.traverse((o) => { if (o.isMesh) { const m = Array.isArray(o.material) ? o.material[0] : o.material; o.userData.color = m && m.color ? [m.color.r, m.color.g, m.color.b] : null; o.userData.keepMaterial = !!(m && m.map); parts.push({ name: o.name || (o.parent && o.parent.name) || "part " + (parts.length + 1), object: o }); } });
      const wrap = new THREE.Group(); wrap.add(root);
      return { root: wrap, parts, units: "mm (from metres)", upAxis: "y", note: "" };
    } finally { setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 5000); }
  }
  if (["step", "stp", "iges", "igs", "brep", "brp"].includes(kind)) {
    onStep("Loading the CAD reader (OpenCascade, 7 MB, first time only)…");
    const o = await occt();
    onStep("Triangulating " + name + "…"); await nextPaint();
    const data = new Uint8Array(buf);
    const r = kind === "step" || kind === "stp" ? o.ReadStepFile(data, { ...TRI, linearUnit: "millimeter" })
      : kind === "iges" || kind === "igs" ? o.ReadIgesFile(data, { ...TRI, linearUnit: "millimeter" }) : o.ReadBrepFile(data, TRI);
    return { ...group(occtMeshes(r, name.replace(/\.[^.]+$/, ""))), units: "mm", upAxis: "z", note: "" };
  }
  if (kind === "fcstd") {
    const zip = listZip(buf);
    const sizes = new Map([...zip.entries.values()].map((e) => [e.name, e.size]));
    const gui = zip.entries.has("GuiDocument.xml") ? await readText(zip, "GuiDocument.xml") : null;
    const pick = shapesToShow(await readText(zip, "Document.xml"), gui, sizes);
    if (!pick.shapes.length) throw new Error("this FreeCAD file has no solid shapes to show (sketches and datums are skipped)");
    onStep("Loading the CAD reader (OpenCascade, 7 MB, first time only)…");
    const o = await occt();
    const parts = [];
    for (const [i, s] of pick.shapes.entries()) {
      onStep("Triangulating " + s.label + " (" + (i + 1) + " of " + pick.shapes.length + ")…"); await nextPaint();
      const ms = occtMeshes(o.ReadBrepFile(await readEntry(zip, s.file), TRI), s.label);
      ms.forEach((m, j) => parts.push({ ...m, name: ms.length > 1 ? s.label + " " + (j + 1) : s.label, color: s.color || m.color }));
    }
    return { ...group(parts), units: "mm", upAxis: "z", note: pick.shapes.length + " of " + pick.total + " shapes shown (the finished objects, not the features they were built from)" };
  }
  throw new Error("cannot open ." + kind + " files");
}

export async function loadUrl(url, onStep) {
  const res = await fetch(url); if (!res.ok) throw new Error("could not download " + url);
  const name = url.split("/").pop().split("?")[0];
  return loadFiles([new File([await res.arrayBuffer()], name)], onStep);
}

const nextPaint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
