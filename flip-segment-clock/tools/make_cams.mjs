// Writes models/cams.json from the grooves drawn in cad/source/cam_*.part.   node tools/make_cams.mjs
import fs from "fs";
const url = (f) => new URL("../" + f, import.meta.url), out = {};
for (const s of "abcdefg") {
  const cam = fs.readFileSync(url(`cad/source/cam_${s}.part`), "utf8");
  const wall = (name) => [...cam.match(new RegExp(name + String.raw` = spline\(\[(\[.*?\])\]`))[1].matchAll(/\[(-?[\d.]+)(?: mm)?, (-?[\d.]+)(?: mm)?\]/g)].map((m) => [+(+m[1]).toFixed(2), +(+m[2]).toFixed(2)]);
  const walls = [wall("outer"), wall("inner")];
  // the groove's middle where it crosses the vertical, above and below the shaft, for the side section
  const cross = (sign) => +(walls.reduce((sum, w) => { const p = w.filter((p) => p[1] * sign > 0).sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]))[0]; return sum + Math.hypot(...p); }, 0) / 2).toFixed(2);
  out[s] = [...walls, [cross(1), cross(-1)]];
}
fs.writeFileSync(url("models/cams.json"), JSON.stringify(out) + "\n");
