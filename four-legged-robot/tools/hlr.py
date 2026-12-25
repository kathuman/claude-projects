"""Line drawings from triangle meshes: visible edges and outlines, with hidden lines removed by a depth buffer."""
import base64
import json
import numpy as np


class Mesh:
    """A closed part from the CAD kernel's export. Drawn: corners, outlines, and (thinly) where a curved face runs into another."""

    def __init__(self, shape):
        a = lambda n, t: np.frombuffer(base64.b64decode(shape[n]), t)
        v = a("positions", "<f4").reshape(-1, 3).astype(float)
        t = a("indices", "<u4").reshape(-1, 3).astype(int)
        _, first, inv = np.unique(np.round(v, 3), axis=0, return_index=True, return_inverse=True)
        self.v, t = v[first], inv.reshape(-1)[t]
        n = np.cross(self.v[t[:, 1]] - self.v[t[:, 0]], self.v[t[:, 2]] - self.v[t[:, 0]])
        size = np.linalg.norm(n, axis=1)
        keep = size > 1e-9
        face = np.zeros(len(keep), int); kinds = []
        for i, f in enumerate(shape["faces"]):
            face[f["first"]:f["first"] + f["count"]] = i
            kinds.append(json.dumps([f["kind"]] + [np.round(f[k], 2).tolist() for k in ("axis", "origin", "radius", "normal") if k in f]))
        self.t, self.n, face = t[keep], n[keep] / size[keep, None], face[keep]
        seen = {}
        for i, tri in enumerate(self.t):
            for k in range(3):
                a_, b = tri[k], tri[(k + 1) % 3]
                seen.setdefault((min(a_, b), max(a_, b)), []).append(i)
        pairs = [(e, f[0], f[-1]) for e, f in seen.items()]
        self.e = np.array([p[0] for p in pairs])
        self.f = np.array([[p[1], p[2]] for p in pairs])
        dots = np.einsum("ij,ij->i", self.n[self.f[:, 0]], self.n[self.f[:, 1]])
        self.corner = (dots < 0.88) | (self.f[:, 0] == self.f[:, 1])      # sharper than about 28 degrees
        g = face[self.f]
        self.soft = ~self.corner & np.array([a != b and kinds[a] != kinds[b] for a, b in g])


def basis(toward, up=(0, 0, 1)):
    """Rows right, up, toward-the-viewer."""
    w = np.array(toward, float); w /= np.linalg.norm(w)
    r = np.cross(up, w); r /= np.linalg.norm(r)
    return np.array([r, np.cross(w, r), w])


def lines(items, view, px=0.25, eps=0.35):
    """items: [(mesh, rotation 3x3, offset 3, tag)]. Returns {tag: [[x1, y1, x2, y2], ...]} in view millimetres, with "k" added to the tag for soft edges."""
    done = []
    for m, rot, off, tag in items:
        done.append((m, (m.v @ rot.T + off) @ view.T, m.n @ rot.T @ view.T, tag))
    allp = np.concatenate([p[:, :2] for _, p, _, _ in done])
    lo = allp.min(0) - 3 * px
    w, h = (np.ceil((allp.max(0) - lo) / px).astype(int) + 4)
    depth = np.full((h, w), -1e9)
    for m, p, n, _ in done:
        for tri in p[m.t[n[:, 2] > 1e-6]]:
            q = (tri[:, :2] - lo) / px
            x0, y0 = np.floor(q.min(0)).astype(int); x1, y1 = np.ceil(q.max(0)).astype(int) + 1
            d = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
            if abs(d) < 1e-9: continue
            gx, gy = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
            b = ((gx - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (gy - q[0, 1])) / d
            c = ((q[1, 0] - q[0, 0]) * (gy - q[0, 1]) - (gx - q[0, 0]) * (q[1, 1] - q[0, 1])) / d
            inside = (b >= -1e-6) & (c >= -1e-6) & (b + c <= 1 + 1e-6)
            z = tri[0, 2] + b * (tri[1, 2] - tri[0, 2]) + c * (tri[2, 2] - tri[0, 2])
            part = depth[y0:y1, x0:x1]
            np.maximum(part, np.where(inside, z, -1e9), out=part)
    # the farthest of the 3 x 3 pixels around: an edge shows if any side of it is open
    near = np.min([np.roll(depth, (i, j), (0, 1)) for i in (-1, 0, 1) for j in (-1, 0, 1)], axis=0)
    out = {}
    for m, p, n, tag in done:
        front = n[:, 2] > 1e-6
        outline = front[m.f[:, 0]] != front[m.f[:, 1]]
        some = front[m.f[:, 0]] | front[m.f[:, 1]]
        main = (m.corner & some) | outline
        for (a, b), strong in zip(p[m.e[main | (m.soft & some)]], main[main | (m.soft & some)]):
            res = out.setdefault(tag if strong else tag + "k", [])
            k = max(2, int(np.hypot(*(b - a)[:2]) / px) + 1)
            s = np.linspace(0, 1, k)[:, None]
            pts = a + (b - a) * s
            ij = np.round((pts[:, :2] - lo) / px).astype(int)
            vis = pts[:, 2] >= near[ij[:, 1], ij[:, 0]] - eps
            i = 0
            while i < k:
                if not vis[i]: i += 1; continue
                j = i
                while j + 1 < k and vis[j + 1]: j += 1
                if j > i: res.append([*pts[i, :2], *pts[j, :2]])
                i = j + 1
    return out


def path(segments, place):
    """SVG path data, joining pieces that run on. place maps view millimetres to the sheet."""
    ends, segs = {}, []
    for x1, y1, x2, y2 in segments:
        a, b = (tuple(np.round(place(*p), 2)) for p in ((x1, y1), (x2, y2)))
        if a != b: segs.append((a, b))
    segs = list(dict.fromkeys(tuple(sorted(s)) for s in segs))
    for i, s in enumerate(segs):
        for p in s: ends.setdefault(p, []).append(i)
    used, d = set(), []
    for i, (a, b) in enumerate(segs):
        if i in used: continue
        used.add(i); chain = [a, b]
        for flip in (0, 1):
            while True:
                nxt = next((k for k in ends[chain[-1]] if k not in used), None)
                if nxt is None: break
                used.add(nxt); s = segs[nxt]; chain.append(s[1] if s[0] == chain[-1] else s[0])
            chain.reverse()
        d.append("M" + "L".join(f"{x:g} {y:g}" for x, y in chain))
    return "".join(d)
