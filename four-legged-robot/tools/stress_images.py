"""Draws images/*-landing.webp from the CAD tool's saved stress results: python3 tools/stress_images.py (needs numpy and Pillow)"""
import base64, gzip, json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from hlr import basis

ROOT = Path(__file__).resolve().parent.parent
BG, INK, WARN = (8, 36, 68), (191, 228, 255), (255, 207, 74)
RAMP = np.array([[22, 66, 108], [40, 110, 165], [90, 175, 225], [170, 222, 250], [250, 253, 255]], float)
TOP = 20                                    # MPa at the bright end; only a few spots go above it
K = 2                                       # pixels are drawn at twice the size and scaled down


def load(name):
    """The file is JSON, a line break, then its byte arrays in order: zigzag differences, with each number's bytes split up."""
    raw = gzip.decompress(base64.b64decode((ROOT / f"cad/tests/{name}-landing.stress.txt").read_text().split(",", 1)[1]))
    head, end = json.JSONDecoder().raw_decode(raw.decode("latin1")); at = end + 1
    def fill(o):
        nonlocal at
        if isinstance(o, dict):
            if "$bytes" in o: at += o["$bytes"]; return raw[at - o["$bytes"]:at]
            return {k: fill(v) for k, v in o.items()}
        return [fill(x) for x in o] if isinstance(o, list) else o
    a = fill(head)["answer"]
    def numbers(o, width):
        b = np.frombuffer(o["bytes"], np.uint8); n = len(b) // 4
        u = sum(b[i * n:(i + 1) * n].astype(np.int64) << 8 * i for i in range(4))
        return np.cumsum(((u >> 1) ^ -(u & 1)).reshape(-1, width), 0) * o["step"]
    v, t, s = numbers(a["skin"]["xyz"], 3), numbers(a["skin"]["tri"], 1).astype(int).reshape(-1, 3), numbers(a["stress"], 1)[:, 0]
    assert abs(s.max() - a["peak"]) < .05 and np.linalg.norm(v[s.argmax()] - a["peakAt"]) < .05, "decoded wrongly"
    return v, t, s, np.array(a["peakAt"]), a["peak"]


def render(v, t, s, view, scale, w, h):
    p = v @ view.T; mid = (p.min(0) + p.max(0)) / 2
    q = np.c_[w / 2 + (p[:, 0] - mid[0]) * scale, h / 2 - (p[:, 1] - mid[1]) * scale, p[:, 2]]
    img, z = np.full((h, w, 3), BG, float), np.full((h, w), -1e9)
    n = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12
    light = .72 + .28 * np.clip(n @ (np.array([-.3, .5, .81])), 0, 1)
    for i in np.nonzero(n[:, 2] > 1e-6)[0]:
        a, b, c = q[t[i]]; x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)[:2]).astype(int); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)[:2]).astype(int) + 1
        gx, gy = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9: continue
        u = ((gx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (gy - a[1])) / d; r = ((b[0] - a[0]) * (gy - a[1]) - (gx - a[0]) * (b[1] - a[1])) / d
        depth = a[2] + u * (b[2] - a[2]) + r * (c[2] - a[2]); part = z[y0:y1, x0:x1]
        hit = (u >= -1e-6) & (r >= -1e-6) & (u + r <= 1 + 1e-6) & (depth > part)
        val = np.clip((s[t[i, 0]] + u * (s[t[i, 1]] - s[t[i, 0]]) + r * (s[t[i, 2]] - s[t[i, 0]])) / TOP, 0, 1) * (len(RAMP) - 1)
        col = np.stack([np.interp(val, range(len(RAMP)), RAMP[:, k]) for k in range(3)], -1) * light[i]
        part[hit] = depth[hit]; img[y0:y1, x0:x1][hit] = col[hit]
    to = lambda m: (w / 2 + ((np.asarray(m, float) @ view.T)[0] - mid[0]) * scale, h / 2 - ((np.asarray(m, float) @ view.T)[1] - mid[1]) * scale)
    return Image.fromarray(img.astype(np.uint8)), to


def font(size): return ImageFont.truetype("DejaVuSans.ttf", size * K)


def arrow(d, tip, vec, length, color):
    e = np.array(vec, float); e = e / np.hypot(*e); tip = np.array(tip); tail = tip - e * length; side = np.array([-e[1], e[0]])
    d.line([tuple(tail), tuple(tip - e * 9 * K)], fill=color, width=3 * K); d.polygon([tuple(tip), tuple(tip - e * 13 * K + side * 6 * K), tuple(tip - e * 13 * K - side * 6 * K)], fill=color)
    return tail


def draw(name, face, corner, foot, landing, slip):
    v, t, s, peak_at, peak = load(name)
    W, H = 760 * K, 520 * K; out = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(out); scale = 4.3 * K
    for i, view in enumerate((basis(face), basis(corner))):
        img, to = render(v, t, s, view, scale, W // 2, 440 * K); out.paste(img, (i * W // 2, 0)); off = np.array([i * W // 2, 0])
        if i == 0:
            p = np.array(to(peak_at)) + off; d.ellipse([*(p - 9 * K), *(p + 9 * K)], outline=WARN, width=2 * K)
            d.line([tuple(p + [9 * K, 0]), (p[0] + 95 * K, p[1])], fill=WARN, width=K); d.text((p[0] + 99 * K, p[1] - 17 * K), f"Highest\n{peak:.0f} MPa", INK, font(13))
        else:
            tip = np.array(to(foot)) + off
            for vec, text, up in ((landing, "Landing 22 N", 0), (slip, "Slip 5.5 N", 1)):
                e = (np.array(vec) @ view.T)[:2] * [1, -1]; tail = arrow(d, tip, e, 62 * K, WARN)
                box = d.textbbox((0, 0), text, font(13)); wide = box[2]; left = e[0] > 0
                x = tail[0] - wide - 6 * K if left else tail[0] + 6 * K; d.text((min(max(x, W // 2), W - wide - 6 * K), tail[1] - 8 * K), text, INK, font(13))
    x, y, w = 230 * K, 470 * K, 300 * K
    for k in range(w): d.line([(x + k, y), (x + k, y + 12 * K)], fill=tuple(int(np.interp(k / w * (len(RAMP) - 1), range(len(RAMP)), RAMP[:, c])) for c in range(3)))
    for f, text in ((0, "0"), (.5, "10"), (1, "20 MPa or more")): d.text((x + w * f - 4 * K, y + 17 * K), text, INK, font(13))
    d.text((x, y - 21 * K), "Estimated stress", INK, font(13))
    out.resize((W // 1, H // 1)).save(ROOT / f"images/{name}-landing.webp", quality=88); print(name, f"{peak:.1f} MPa,", f"{(s > TOP).mean():.1%} of points above {TOP}")


draw("shin", (1, 0, 0), (.75, -.55, .35), (-15.95, 0, -67), (4.58, -12.5, 17.51), (1, 0, 0))
draw("thigh", (-1, 0, 0), (-.75, -.55, .35), (12.2, 0, -70.35), (4.58, 13.09, 17.07), (1, 0, 0))
