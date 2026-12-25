"""Turns the CAD tool's mesh export (bodies, places, joints) into models/clock.glb and models/clock.json.

  python3 tools/make_model.py built.json

Each moving part sits under a pivot, so the page only turns the pivots: a drum, seven bars and seven levers per digit.
"""
import base64, json, struct, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
built = json.loads(Path(sys.argv[1]).read_text())
DRUM = {"spindle", "spindle_pin", "magnet", "motor_shaft"} | {"cam_" + s for s in "abcdefg"}

def pivot_of(name):
    digit, _, part = name.partition(".")
    part = part.split(".")[0]
    if part in DRUM: return digit + ".turn"
    if part == "stub": return digit + ".swing_g"
    if part.startswith("bar_"): return digit + ".flip_" + part[-1]
    if part.startswith("lever_"): return digit + ".swing_" + part[-1]
    return None

joints = [{"name": j["name"], "rest": round(j["value"], 4), "limits": j["limits"], "origin": j["axis"][0], "axis": j["axis"][1]} for j in built["joints"]]
at = {j["name"]: j for j in joints}
blob, views, access, meshes, mats, mesh_of, mat_of = bytearray(), [], [], [], [], {}, {}

def add(raw, kind, comp, count, target, extra=None):
    while len(blob) % 4: blob.append(0)
    views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(raw), "target": target})
    blob.extend(raw)
    access.append({"bufferView": len(views) - 1, "componentType": comp, "count": count, "type": kind, **(extra or {})})
    return len(access) - 1

def material(color):
    if color not in mat_of:
        lin = [((c / 12.92) if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(color[i:i + 2], 16) / 255 for i in (1, 3, 5))]
        mats.append({"name": color, "pbrMetallicRoughness": {"baseColorFactor": lin + [1], "metallicFactor": 0.05, "roughnessFactor": 0.6}})
        mat_of[color] = len(mats) - 1
    return mat_of[color]

def mesh(b):
    k = (b["shape"], b["color"])
    if k not in mesh_of:
        s = built["shapes"][b["shape"]]
        pos, nor, idx = (base64.b64decode(s[n]) for n in ("positions", "normals", "indices"))
        n = len(pos) // 12
        v = struct.unpack(f"<{n * 3}f", pos)
        ids = struct.unpack(f"<{len(idx) // 4}I", idx)
        short = n < 65536
        meshes.append({"name": b["file"].split(".")[0], "primitives": [{"attributes": {
            "POSITION": add(pos, "VEC3", 5126, n, 34962, {"min": [min(v[i::3]) for i in range(3)], "max": [max(v[i::3]) for i in range(3)]}),
            "NORMAL": add(nor, "VEC3", 5126, n, 34962)},
            "indices": add(struct.pack(f"<{len(ids)}{'H' if short else 'I'}", *ids), "SCALAR", 5123 if short else 5125, len(ids), 34963),
            "material": material(b["color"])}]})
        mesh_of[k] = len(meshes) - 1
    return mesh_of[k]

nodes = [{"name": "clock", "rotation": [-0.5 ** .5, 0, 0, 0.5 ** .5], "scale": [.001] * 3, "children": []}]  # mm, Z up -> m, Y up
pivot = {}
for j in joints:
    nodes.append({"name": "joint:" + j["name"], "translation": j["origin"], "children": []})
    pivot[j["name"]] = len(nodes) - 1
    nodes[0]["children"].append(len(nodes) - 1)
for b in built["bodies"]:
    name = b["id"].split("#")[1]
    if "screw" in name: continue  # tiny, and there are 54
    joint, m = pivot_of(name), list(b["matrix"])
    if joint:
        for i in range(3): m[12 + i] -= at[joint]["origin"][i]
    nodes.append({"name": "part:" + name, "mesh": mesh(b), "matrix": m, "extras": {"title": b["path"][-1]}})
    nodes[pivot[joint] if joint else 0]["children"].append(len(nodes) - 1)

gltf = {"asset": {"version": "2.0", "generator": "flip-segment-clock/tools/make_model.py"}, "scene": 0, "scenes": [{"nodes": [0]}],
        "nodes": nodes, "meshes": meshes, "materials": mats, "accessors": access, "bufferViews": views, "buffers": [{"byteLength": len(blob)}]}
head = json.dumps(gltf, separators=(",", ":")).encode(); head += b" " * (-len(head) % 4)
blob.extend(b"\0" * (-len(blob) % 4))
total = 28 + len(head) + len(blob)
(ROOT / "models/clock.glb").write_bytes(struct.pack("<4sII", b"glTF", 2, total) + struct.pack("<I4s", len(head), b"JSON") + head + struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob))
(ROOT / "models/clock.json").write_text(json.dumps({"units": "mm, degrees, Z up, front toward -Y", "joints": joints}) + "\n")
print(len(nodes), "nodes", len(meshes), "meshes", total, "bytes")
