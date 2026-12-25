"""Turns the CAD kernel's mesh export (bodies, places, joints) into models/robot.glb and models/robot.json.

  python3 tools/make_model.py built.json [posed.json]

The GLB nests each leg's parts under three pivots (swing > hip > knee), so a viewer only turns the pivots.
posed.json, the same export at another pose, becomes the fixture that the kinematics are tested against.
"""
import base64, json, struct, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LINK = {"bracket": "swing", "swing_horn": "swing", "hip_servo": "swing",
        "thigh": "hip", "hip_horn": "hip", "hip_cap": "hip", "knee_servo": "hip", "knee_cap": "hip",
        "shin": "knee", "knee_horn": "knee", "foot": "knee"}
PARENT = {"swing": None, "hip": "swing", "knee": "hip"}
built = json.loads(Path(sys.argv[1]).read_text())

def joints_of(d):
    return [{"name": j["name"], "rest": j["value"], "min": j["limits"][0], "max": j["limits"][1],
             "origin": j["axis"][0], "axis": j["axis"][1]} for j in d["joints"]]

def feet_of(d):  # foot centre = the foot part's own origin
    return {b["id"].split("#")[1].split(".")[0]: b["matrix"][12:15] for b in d["bodies"] if b["id"].endswith(".foot")}

joints = joints_of(built)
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
        prim = {"attributes": {
            "POSITION": add(pos, "VEC3", 5126, n, 34962, {"min": [min(v[i::3]) for i in range(3)], "max": [max(v[i::3]) for i in range(3)]}),
            "NORMAL": add(nor, "VEC3", 5126, n, 34962)},
            "indices": add(struct.pack(f"<{len(ids)}{'H' if short else 'I'}", *ids), "SCALAR", 5123 if short else 5125, len(ids), 34963),
            "material": material(b["color"])}
        meshes.append({"name": b["file"].split(".")[0], "primitives": [prim]})
        mesh_of[k] = len(meshes) - 1
    return mesh_of[k]

nodes = [{"name": "robot", "rotation": [-0.5 ** .5, 0, 0, 0.5 ** .5], "scale": [.001] * 3, "children": []}]  # mm, Z up -> m, Y up
pivot = {}
for j in joints:
    leg, kind = j["name"].split(".")
    up = PARENT[kind] and pivot[f"{leg}.{PARENT[kind]}"]
    base = at[f"{leg}.{PARENT[kind]}"]["origin"] if up else [0, 0, 0]
    nodes.append({"name": "joint:" + j["name"], "translation": [a - b for a, b in zip(j["origin"], base)], "children": []})
    pivot[j["name"]] = len(nodes) - 1
    nodes[up or 0]["children"].append(len(nodes) - 1)
for b in built["bodies"]:
    name = b["id"].split("#")[1]
    leg, _, part = name.partition(".")
    joint = f"{leg}.{LINK[part]}" if part in LINK else None
    m = list(b["matrix"])
    if joint:
        for i in range(3): m[12 + i] -= at[joint]["origin"][i]
    nodes.append({"name": "part:" + name, "mesh": mesh(b), "matrix": m, "extras": {"title": b["path"][-1]}})
    nodes[pivot[joint] if joint else 0]["children"].append(len(nodes) - 1)

gltf = {"asset": {"version": "2.0", "generator": "four-legged-robot/tools/make_model.py"}, "scene": 0, "scenes": [{"nodes": [0]}],
        "nodes": nodes, "meshes": meshes, "materials": mats, "accessors": access, "bufferViews": views, "buffers": [{"byteLength": len(blob)}]}
head = json.dumps(gltf, separators=(",", ":")).encode(); head += b" " * (-len(head) % 4)
blob.extend(b"\0" * (-len(blob) % 4))
total = 28 + len(head) + len(blob)
(ROOT / "models/robot.glb").write_bytes(struct.pack("<4sII", b"glTF", 2, total) + struct.pack("<I4s", len(head), b"JSON") + head + struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob))
(ROOT / "models/robot.json").write_text(json.dumps({"units": "mm, degrees, Z up, head toward -Y", "footRadius": 9, "joints": joints, "feet": feet_of(built)}, indent=1) + "\n")
if len(sys.argv) > 2:
    posed = json.loads(Path(sys.argv[2]).read_text())
    (ROOT / "tests/fixtures/posed.json").write_text(json.dumps({"pose": {j["name"]: j["value"] for j in posed["joints"]}, "feet": feet_of(posed)}, indent=1) + "\n")
print(len(nodes), "nodes", len(meshes), "meshes", total, "bytes")
