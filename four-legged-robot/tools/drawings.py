"""Draws the engineering sheets in drawings/ from the CAD tool's mesh export:

  python3 tools/drawings.py built.json [sheet numbers]

Every view, and every dimension marked with M(), is measured from the geometry. Sheet 6, the wiring, is a schematic.
"""
import html, json, re, sys
from pathlib import Path
import numpy as np
from hlr import Mesh, basis, lines, path

ROOT = Path(__file__).resolve().parent.parent
VERSION = re.search(r'VERSION = "([\d.]+)"', (ROOT / "app.js").read_text())[1]
D = json.loads(Path(sys.argv[1]).read_text())
MESH, BODY = {}, {}
for b in D["bodies"]:
    if b["shape"] not in MESH: MESH[b["shape"]] = Mesh(D["shapes"][b["shape"]])
    m = np.array(b["matrix"]).reshape(4, 4).T
    BODY[b["id"].split("#")[1]] = dict(mesh=MESH[b["shape"]], rot=m[:3, :3], off=m[:3, 3], title=b["path"][-1], file=b["file"], material=b["material"], print=b.get("print"))
JOINT = {j["name"]: j for j in D["joints"]}
FRONT, LEFT, RIGHT, BACK = basis((0, -1, 0)), basis((1, 0, 0)), basis((-1, 0, 0)), basis((0, 1, 0))
TOP = np.array([[0, 1, 0], [-1, 0, 0], [0, 0, 1.]])             # head to the left, as in the side view
ISO = basis((0.62, -0.62, 0.48))
W, H = 420, 297
SHEETS = ["General arrangement", "Exploded view and parts list", "Leg assembly", "Leg parts", "Body parts", "Wiring diagram", "Build sequence"]


def box(names, view=np.eye(3), shift=lambda n: 0):
    p = np.concatenate([(BODY[n]["mesh"].v @ BODY[n]["rot"].T + BODY[n]["off"] + shift(n)) @ view.T for n in names])
    return p.min(0), p.max(0)


class Sheet:
    def __init__(self, number, scale, note=""):
        self.n, self.o = number, []
        self.rect(10, 10, W - 20, H - 20, "f")
        x, y = W - 10 - 150, H - 10 - 27
        self.rect(x, y, 150, 27, "f")
        for a in ((x, y + 11, x + 150, y + 11), (x, y + 19, x + 150, y + 19), (x + 50, y + 11, x + 50, y + 27), (x + 100, y + 11, x + 100, y + 27)): self.line(*a, "t")
        self.text(x + 3, y + 4.6, "FOUR-LEGGED ROBOT", 3.2, "b"); self.text(x + 3, y + 9, SHEETS[number - 1], 3.4)
        for i, s in enumerate((f"Sheet {number} of {len(SHEETS)}", f"Scale {scale}", f"Design {VERSION}")): self.text(x + 3 + 50 * i, y + 16.5, s, 3)
        for i, s in enumerate(("" if number == 6 else "Millimetres", "Schematic" if number == 6 else "Third-angle views", "NOT BUILT OR TESTED")): self.text(x + 3 + 50 * i, y + 24.5, s, 3, "b" if i == 2 else "")
        if note: self.para(14, H - 14 - 4.2 * (len(note.split("\n")) - 1), note, 3)

    def add(self, s): self.o.append(s)
    def line(self, x1, y1, x2, y2, c="t"): self.add(f'<path class="{c}" d="M{x1:.2f} {y1:.2f}L{x2:.2f} {y2:.2f}"/>')
    def poly(self, pts, c="t"): self.add(f'<path class="{c}" d="M' + "L".join(f"{x:.2f} {y:.2f}" for x, y in pts) + '"/>')
    def rect(self, x, y, w, h, c="t"): self.add(f'<rect class="{c}" x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="{h:.2f}"/>')
    def circle(self, x, y, r, c="t"): self.add(f'<circle class="{c}" cx="{x:.2f}" cy="{y:.2f}" r="{r:.2f}"/>')
    def text(self, x, y, s, size=3, c="", anchor="start", turn=0):
        r = f' transform="rotate({turn} {x:.2f} {y:.2f})"' if turn else ""
        self.add(f'<text class="{c}" x="{x:.2f}" y="{y:.2f}" font-size="{size}" text-anchor="{anchor}"{r}>{html.escape(str(s))}</text>')
    def para(self, x, y, s, size=3, c=""):
        for i, l in enumerate(s.split("\n")): self.text(x, y + i * size * 1.4, l, size, c)
    def arrow(self, x, y, dx, dy):
        n = np.hypot(dx, dy); dx, dy = dx / n * 2.2, dy / n * 2.2
        self.add(f'<path class="a" d="M{x:.2f} {y:.2f}L{x - dx - dy * .17:.2f} {y - dy + dx * .17:.2f}L{x - dx + dy * .17:.2f} {y - dy - dx * .17:.2f}Z"/>')

    def view(self, names, view, at, scale, shift=lambda n: 0, new=(), px=None, anchor="center"):
        """Draws bodies with the middle of their box at `at` (or the model's origin there). Returns model point -> sheet."""
        items = [(BODY[n]["mesh"], BODY[n]["rot"], BODY[n]["off"] + shift(n), "n" if n in new else "v") for n in names]
        found = lines(items, view, px or 0.1 / scale, eps=0.3)
        lo, hi = box(names, view, shift)
        c = (lo + hi) / 2 if anchor == "center" else np.zeros(3)
        place = lambda x, y: (at[0] + (x - c[0]) * scale, at[1] - (y - c[1]) * scale)
        for tag in ("vk", "nk", "v", "n"):
            if tag in found: self.add(f'<path class="{tag}" d="{path(found[tag], place)}"/>')
        return lambda p: place(*(np.asarray(p, float) @ view.T)[:2])

    def dim(self, a, b, off, text, side):
        """A dimension between sheet points a and b. side 'h' measures across, with the line at y = off; 'v' up, at x = off."""
        if side == "h":
            (x1, y1), (x2, y2) = sorted((a, b)); s = np.sign(off - (y1 + y2) / 2)
            for x, y in ((x1, y1), (x2, y2)): self.line(x, y + s * 1, x, off + s * 1.5)
            short = x2 - x1 < 9
            self.line(x1 - (4 if short else 0), off, x2 + (4 if short else 0), off)
            self.arrow(x1, off, 1 if short else -1, 0); self.arrow(x2, off, -1 if short else 1, 0)
            if short: self.text(x2 + 5, off + 1, text, 3)
            else: self.text((x1 + x2) / 2, off - 1, text, 3, anchor="middle")
        else:
            (y1, x1), (y2, x2) = sorted(((a[1], a[0]), (b[1], b[0]))); s = np.sign(off - (x1 + x2) / 2)
            for x, y in ((x1, y1), (x2, y2)): self.line(x + s * 1, y, off + s * 1.5, y)
            short = y2 - y1 < 9
            self.line(off, y1 - (4 if short else 0), off, y2 + (4 if short else 0))
            self.arrow(off, y1, 0, 1 if short else -1); self.arrow(off, y2, 0, -1 if short else 1)
            if short: self.text(off - 1.5, (y1 + y2) / 2 + 1, text, 3, anchor="end")
            else: self.text(off - 1, (y1 + y2) / 2, text, 3, anchor="middle", turn=-90)

    def leader(self, tip, to, text, anchor=None):
        self.line(*tip, *to); self.circle(*tip, .5, "a")
        right = to[0] >= tip[0] if anchor is None else anchor == "start"
        self.text(to[0] + (1 if right else -1), to[1] + 1, text, 3, anchor="start" if right else "end")
    def balloon(self, tip, to, n):
        d = np.subtract(to, tip); d = d / np.hypot(*d) * 3.4
        self.line(*tip, *(np.array(to) - d)); self.circle(*tip, .5, "a"); self.circle(*to, 3.4, "w"); self.text(to[0], to[1] + 1.1, n, 3.2, "b", "middle")
    def save(self):
        css = ("svg{background:#fff}path,rect,circle{fill:none;stroke:#111;stroke-linecap:round;stroke-linejoin:round}.v{stroke-width:.22}.vk{stroke-width:.1;stroke:#667}.n{stroke-width:.34;stroke:#c2410c}.nk{stroke-width:.13;stroke:#c2410c}"
               ".t{stroke-width:.13;stroke:#334}.f{stroke-width:.5}.a{fill:#334;stroke:none}.w{fill:#fff;stroke-width:.25}.c{stroke-width:.13;stroke:#334;stroke-dasharray:6 1 1 1}"
               ".g{fill:#eef2f6;stroke-width:.3}.red{stroke:#b91c1c;stroke-width:.6}.blk{stroke:#111;stroke-width:.6}.sig{stroke:#1d4ed8;stroke-width:.35}.v33{stroke:#c2410c;stroke-width:.35}"
               "text{font-family:Arial,Helvetica,sans-serif;fill:#111}.b{font-weight:700}")
        name = f"{self.n}-" + re.sub(r"\W+", "-", SHEETS[self.n - 1].lower()) + ".svg"
        (ROOT / "drawings" / name).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}mm" height="{H}mm"><title>Four-legged robot, sheet {self.n}: {SHEETS[self.n - 1]}</title><style>{css}</style>' + "\n".join(self.o) + "</svg>\n")
        print(name)


def M(v): return f"{v:.1f}".rstrip("0").rstrip(".")
ALL = list(BODY)


def sheet1():
    s = Sheet(1, "1:2", "Shown in the standing pose: swing 12° outward, hip 37.5°, knee 73°.\nOverall sizes include the ears, tail and rubber feet.")
    k = .5; lo, hi = box(ALL); mid = (lo + hi) / 2
    side = s.view(ALL, LEFT, (194, 182), k); top = s.view(ALL, TOP, (194, 80), k); front = s.view(ALL, FRONT, (70, 182), k)
    s.view(ALL, ISO, (346, 100), k)
    P = lambda f, *p: f(p)
    zb = P(side, 0, 0, lo[2])[1]
    s.dim(P(side, 0, lo[1], lo[2]), P(side, 0, hi[1], lo[2]), zb + 24, M(hi[1] - lo[1]), "h")
    fl, rl = (BODY[n]["off"] for n in ("front_left.foot", "rear_left.foot"))
    s.dim(P(side, 0, fl[1], lo[2]), P(side, 0, rl[1], lo[2]), zb + 8, M(rl[1] - fl[1]) + " foot to foot", "h")
    h1, h2 = JOINT["front_left.hip"]["axis"][0], JOINT["rear_left.hip"]["axis"][0]
    s.dim(P(side, 0, h1[1], lo[2]), P(side, 0, h2[1], lo[2]), zb + 16, M(h2[1] - h1[1]) + " hip to hip", "h")
    xr = P(side, 0, hi[1], 0)[0]
    s.dim(P(side, 0, hi[1], lo[2]), P(side, 0, hi[1], hi[2]), xr + 20, M(hi[2] - lo[2]), "v")
    sw = JOINT["rear_left.swing"]["axis"][0]
    s.dim(P(side, 0, hi[1], lo[2]), P(side, 0, hi[1] - 12, sw[2]), xr + 10, M(sw[2] - lo[2]) + " swing axis", "v")
    s.dim(P(front, lo[0], 0, lo[2]), P(front, hi[0], 0, lo[2]), zb + 16, M(hi[0] - lo[0]), "h")
    s.dim(P(front, -fl[0], 0, lo[2]), P(front, fl[0], 0, lo[2]), zb + 8, M(2 * fl[0]) + " feet", "h")
    b = BODY["front_left.foot"]; d = box(["front_left.foot"]); tb = box(["trunk"])
    s.dim(P(top, tb[1][0], tb[0][1], 0), P(top, tb[1][0], tb[1][1], 0), P(top, hi[0], 0, 0)[1] - 6, M(tb[1][1] - tb[0][1]) + " trunk", "h")
    s.dim(P(top, tb[0][0], tb[1][1], 0), P(top, tb[1][0], tb[1][1], 0), P(top, 0, hi[1], 0)[0] + 10, M(tb[1][0] - tb[0][0]), "v")
    s.dim(P(side, 0, tb[0][1], lo[2]), P(side, 0, tb[0][1], tb[0][2]), P(side, 0, lo[1], 0)[0] - 8, M(tb[0][2] - lo[2]) + " belly", "v")
    for t, x, y in (("FRONT", 70, 124), ("LEFT SIDE", 174, 124), ("TOP", 194, 24), ("ISOMETRIC", 345, 36)): s.text(x, y, t, 3.2, "b", "middle")
    s.save()


# item: (bodies in the drawing, how many, name)
UP = {"cover": 150, "neck": 178, "head": 178, "left_ear": 200, "right_ear": 200, "tail": 190, "sensor": 178, "servo_board": 78, "controller": 78,
      "alarm": 45, "front_left_fuse": 45, "front_right_fuse": 45, "rear_left_fuse": 45, "rear_right_fuse": 45, "regulator": 45, "cutoff_board": 45, "fuse": 45,
      "battery": -60, "battery_door": -95}
def boom(n):
    v = np.array([0, 0, UP.get(n, 0)], float)
    if n in ("head", "left_ear", "right_ear"): v += (0, -42, 0)
    if n == "sensor": v += (0, -90, 0)
    if n.startswith("front_left.swing_servo"): v += (0, -30, 0)
    elif n.endswith("swing_servo"): v += (0, -30 if "front" in n else 30, 0)
    elif "." in n: v += (112, -20, -8)
    if n == "power_switch": v += (32, 0, 0)
    return v


def sheet2():
    s = Sheet(2, "1:2", "One leg is shown. The other three attach the same way. Sheet 3 takes the leg apart.\nScrews, nuts, wires and glue aren't drawn. BUILD.md lists them.")
    names = [n for n in ALL if "." not in n] + [n for n in ALL if n.endswith("swing_servo")] + [n for n in ALL if n.startswith("front_left.") and not n.endswith("swing_servo")]
    f = s.view(names, ISO, (126, 141), .5, boom)
    items = [("trunk", 1), ("cover", 1), ("neck", 1), ("head", 1), ("left_ear", 2), ("tail", 1), ("sensor", 1), ("battery_door", 1), ("battery", 1), ("cutoff_board", 1), ("regulator", 1),
             ("power_switch", 1), ("fuse", 1), ("rear_left_fuse", 4), ("alarm", 1), ("servo_board", 1), ("controller", 1), ("front_right.swing_servo", 12), ("front_left.thigh", 4)]
    tips = []
    for i, (n, _) in enumerate(items):
        a, b = box([n], np.eye(3), boom); tips.append((i, f((a + b) / 2)))
    for right in (False, True):                                      # balloons in two columns, in the order of what they point at
        col = sorted([t for t in tips if (t[1][0] > 126) == right], key=lambda t: t[1][1])
        ys = [t[1][1] for t in col]
        for k in range(1, len(ys)): ys[k] = max(ys[k], ys[k - 1] + 8.5)
        over = max(0, ys[-1] - 262)
        for k in range(len(ys) - 1, -1, -1): ys[k] = min(ys[k], 262 - 8.5 * (len(ys) - 1 - k))
        for (i, tip), y in zip(col, ys): s.balloon(tip, (238 if right else 20, y), i + 1)
    x, y = 253, 20
    s.text(x, y - 3, "PARTS LIST", 3.4, "b")
    cols = (0, 10, 60, 70)
    def row(vals, y, c=""):
        for v, dx in zip(vals, cols): s.text(x + dx + 1, y + 4.3, v, 3, c)
        s.line(x, y + 6.2, x + 153, y + 6.2)
    s.rect(x, y, 153, 6.2 * (len(items) + 1)); row(("Item", "Part", "Qty", "Made from or bought as"), y, "b")
    bought = {"sensor": "HC-SR04P, 3.3 V version", "battery": "2S 7.4 V LiPo, 800 mAh, 56 × 30 × 16", "cutoff_board": "2S, 10 A, cuts off near 3 V a cell", "regulator": "6 V, 10 A or more, 43 × 32 × 9",
              "power_switch": "KCD1 rocker, 10 A", "fuse": "Inline mini blade, 10 A", "rear_left_fuse": "Inline mini blade, 3 A", "alarm": "1S to 8S low-voltage alarm", "servo_board": "PCA9685, 16 channels",
              "controller": "ESP32 DevKit, 30 pins, 52 × 28", "front_right.swing_servo": "MG92B: swing, hip and knee of each leg"}
    for i, (n, q) in enumerate(items):
        b = BODY[n]; made = bought.get(n) or f"Printed, {b['material']}"
        title = {"front_left.thigh": "Leg (sheet 3)", "left_ear": "Ear", "rear_left_fuse": "Leg fuse", "fuse": "Main fuse"}.get(n, b["title"])
        if n == "front_left.thigh": made = "See sheet 3"
        row((i + 1, title, q, made), y + 6.2 * (i + 1))
    s.save()


LEG = ["swing_servo", "bracket", "swing_horn", "hip_servo", "hip_horn", "thigh", "hip_cap", "knee_servo", "knee_horn", "knee_cap", "shin", "foot"]
def sheet3():
    s = Sheet(3, "1:1 and as noted", "Front left leg. Right legs are mirror images. Rear legs have the hip bracket turned around.\nServos go in at their middle position with the joints at the angles shown. Horns are screwed to parts 2, 6 and 11 first.")
    leg = ["front_left." + n for n in LEG]
    out = np.array(JOINT["front_left.hip"]["axis"][1]); fwd = np.array([0, -1, 0.])
    down = np.array(BODY["front_left.foot"]["off"]) - JOINT["front_left.knee"]["axis"][0]; down /= np.linalg.norm(down)
    move = {"swing_servo": -fwd * 62, "swing_horn": -fwd * 24, "bracket": 0 * fwd, "hip_servo": out * 42, "hip_horn": out * 74, "thigh": out * 108, "hip_cap": out * 145,
            "knee_servo": out * 66 + down * 14, "knee_cap": out * 145, "knee_horn": out * 36 + down * 38, "shin": out * 24 + down * 48, "foot": out * 24 + down * 78}
    shift = lambda n: move[n.split(".")[1]]
    f = s.view(leg, basis((0.45, -0.75, 0.42)), (118, 130), .8, shift)
    s.text(118, 20, "EXPLODED, 1:1.25", 3.2, "b", "middle")
    tips = [(i + 1, f(np.mean(box([n], np.eye(3), shift), 0))) for i, n in enumerate(leg)]
    for row_y, group in ((30, sorted(tips, key=lambda t: t[1][1])[:6]), (238, sorted(tips, key=lambda t: t[1][1])[6:])):
        group = sorted(group, key=lambda t: t[1][0]); xs = [t[1][0] for t in group]
        for k in range(1, len(xs)): xs[k] = max(xs[k], xs[k - 1] + 13)
        for (i, tip), x in zip(group, xs): s.balloon(tip, (x, row_y), i)
    # side view, square to the leg's own plane, with its joints
    v = basis(out, up=np.cross(out, (0, 1, 0)))
    g = s.view(leg, v, (330, 100), 1, px=.12)
    s.text(330, 20, "SQUARE TO THE LEG, 1:1", 3.2, "b", "middle")
    hip, knee, foot = (g(p) for p in (JOINT["front_left.hip"]["axis"][0], JOINT["front_left.knee"]["axis"][0], BODY["front_left.foot"]["off"]))
    for a, b in ((hip, knee), (knee, foot)): s.line(*a, *b, "c")
    s.line(hip[0], hip[1], hip[0], foot[1] + 6, "c")
    for p in (hip, knee, foot): s.circle(*p, 1.1)
    for a, b, name, side in ((hip, knee, "thigh", 1), (knee, foot, "shin", -1)):
        a, b = np.array(a), np.array(b); d = b - a; L = np.hypot(*d); nrm = np.array([d[1], -d[0]]) / L * 27
        p, q = a + nrm, b + nrm; s.line(*a, *(a + nrm * 1.05)); s.line(*b, *(b + nrm * 1.05)); s.line(*p, *q); s.arrow(*p, *(-d)); s.arrow(*q, *d)
        ang = np.degrees(np.arctan2(d[1], d[0])); ang = ang - 180 if ang > 90 else ang + 180 if ang < -90 else ang
        mid = (p + q) / 2 + nrm / np.hypot(*nrm) * 1.2; s.text(*mid, M(L), 3, anchor="middle", turn=round(ang, 1))
    x, y = 262, 178
    s.text(x, y, "JOINT TRAVEL (front left)", 3.4, "b")
    for i, r in enumerate([("Joint", "Standing", "From", "To", "Plus turns it")] + [(n.title() if n != "swing" else "Side swing", *(M(JOINT[f"front_left.{n}"][k]) + "°" for k in ("value",)), *(M(q) + "°" for q in JOINT[f"front_left.{n}"]["limits"]), t)
                                                                               for n, t in (("swing", "foot outward"), ("hip", "knee toward the tail"), ("knee", "knee more bent"))]):
        for c, dx in zip(r, (0, 28, 48, 64, 80)): s.text(x + dx, y + 7 + 6 * i, c, 3, "" if i else "b")
        s.line(x, y + 9 + 6 * i, x + 128, y + 9 + 6 * i)
    x, y = 262, 212
    call = {"front_left.swing_servo": "Side-swing servo", "front_left.hip_servo": "Hip servo", "front_left.knee_servo": "Knee servo"}
    names = [f"{i + 1}  {call.get(n, BODY[n]['title'])}" + (f", {BODY[n]['material']}" if BODY[n]["file"] in PRINTED else ", MG92B" if "servo" in n else ", from the servo's bag") for i, n in enumerate(leg)]
    s.para(x, y, "\n".join(names[:6]), 3); s.para(x + 74, y, "\n".join(names[6:]), 3)
    s.save()


PRINTED = {"trunk.part", "cover.part", "neck.part", "head.part", "ear.part", "tail.part", "battery_door.part", "coxa.part", "thigh.part", "shin.part", "hip_cap.part", "knee_cap.part", "foot.part"}
def own(n, key):
    """The part in its own axes."""
    BODY[key] = {**BODY[n], "rot": np.eye(3), "off": np.zeros(3)}; return key


def two(s, n, v1, v2, at, k, title, gap=14, below=True):
    """A front view, and a side view to its right, with overall sizes. Returns both maps and the size box."""
    key = own(n, "_" + n); a0, a1 = box([key], v1); b0, b1 = box([key], v2)
    w, h, d = a1[0] - a0[0], a1[1] - a0[1], b1[0] - b0[0]
    c1 = (at[0], at[1]); c2 = (at[0] + (w / 2 + d / 2) * k + gap, at[1])
    f, g = s.view([key], v1, c1, k, px=.12), s.view([key], v2, c2, k, px=.12)
    yb = at[1] + h * k / 2
    s.dim((c1[0] - w * k / 2, yb), (c1[0] + w * k / 2, yb), yb + 7, M(w), "h"); s.dim((c2[0] - d * k / 2, yb), (c2[0] + d * k / 2, yb), yb + 7, M(d), "h")
    s.dim((c1[0] - w * k / 2, at[1] - h * k / 2), (c1[0] - w * k / 2, yb), c1[0] - w * k / 2 - 6, M(h), "v")
    b = BODY[n]; p = b["print"] or {"walls": 4, "infill": 100}
    s.text(c1[0] - w * k / 2 - 8, at[1] - h * k / 2 - 9, title, 3.4, "b"); s.text(c1[0] - w * k / 2 - 8, at[1] - h * k / 2 - 4.6, f"{b['material']}, {p['walls']} walls, {p['infill']}% infill", 3)
    return f, g


def sheet4():
    s = Sheet(4, "1:1", "Front left parts. Make two of each part and two mirror images, except the bracket: its four versions differ, so use the four STL files.\nHole sizes are as designed. Printed holes come out a little smaller. Thin lines show where a rounded edge starts.")
    X, Y = (1, 0, 0), (0, 1, 0); IN, OUT = basis((-1, 0, 0)), basis(X)
    f, g = two(s, "front_left.thigh", OUT, basis(Y), (43, 82), 1, "THIGH: must be solid")
    s.dim(f((0, 0, 0)), f((0, 0, -62)), f((0, 14.5, 0))[0] + 4, "62", "v")
    s.text(108, 32, "INNER FACE", 3, "b", "middle"); f = s.view(["_front_left.thigh"], IN, (108, 82), 1, px=.12)
    for p, y, t in (((12, 0, 0), 48, "ø5.5 through"), ((12, 0, -7), 56, "2 × ø1.6, 3 deep"), ((12, -1.5, -14), 64, "Horn pocket, 3.6 deep"), ((12, -3, -26), 72, "9 × 4.5 cable slot"),
                    ((12, 0, -42.65), 90, "2 × ø2.3 through, 27.7 apart"), ((12, -6, -56), 102, "Servo window, 12.6 × 23.2")): s.leader(f(p), (127, y), t)
    f, g = two(s, "front_left.shin", OUT, basis(Y), (204, 76), 1, "SHIN, knee side")
    s.dim(f((0, 0, 0)), f((0, 0, -65)), f((0, -12, 0))[0] - 13, "65 to foot centre", "v")
    for p, y, t in (((-13, 0, 0), 46, "ø5.5 through"), ((-13, 0, -7), 54, "2 × ø1.6, 3 deep"), ((-13, 1.5, -14), 62, "Horn pocket, 3.6 deep")): s.leader(f(p), (249, y), t)
    f, g = two(s, "front_left.bracket", basis((0, -1, 0)), OUT, (316, 62), 1, "HIP BRACKET, front left", gap=22)
    s.leader(f((0, -37, 0)), (328, 98), "ø5.5, behind it the horn pocket, 3.7 deep"); s.leader(g((8, -26.5, -14.35)), (374, 92), "2 × ø1.6, 8 deep"); s.leader(g((8, -22, 8)), (380, 46), "Servo window,"); s.text(381, 51, "12.6 × 23.2", 3)
    UPV = basis((0, 0, 1), up=Y); LOW = basis((0, 0, -1), up=Y); SIDE = np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0.]])
    for n, at, t, notes in (("hip_cap", (42, 185), "HIP CAP, from below", "Peg ø5.3 × 2"), ("knee_cap", (112, 193), "KNEE CAP, from below", "Servo room 12.8 × 23.4 × 8.8 deep\n2 × ø1.6, 7 deep, 27.7 apart\nCable slot 2.5 deep"), ("foot", (190, 185), "FOOT, from the leg side", "Ball ø18\nSocket 7.7 × 7.2")):
        up = n == "foot"
        two(s, "front_left." + n, UPV if up else LOW, np.array([[0, 0, -1], [0, 1, 0], [1, 0, 0.]]) if up else SIDE, at, 1, t)
        lo, hi = box(["_front_left." + n]); s.para(at[0] - (hi[0] - lo[0]) / 2 - 8, at[1] + (hi[1] - lo[1]) / 2 + 14, notes, 3)
    s.view(["_front_left.thigh"], basis((-0.8, -0.55, 0.35)), (260, 190), 1, px=.12); s.text(260, 139, "THIGH, inner side", 3, "b", "middle")
    s.view(["_front_left.shin"], basis((0.8, -0.55, 0.35)), (320, 190), 1, px=.12); s.text(320, 139, "SHIN, knee side", 3, "b", "middle")
    s.view(["_front_left.bracket"], basis((0.7, -0.6, 0.45)), (375, 180), 1, px=.12); s.text(375, 152, "BRACKET", 3, "b", "middle")
    s.save()


def sheet5():
    s = Sheet(5, "1:2", "Overall sizes, measured from the CAD model. For every feature, open the STEP file or the part's source in cad/.")
    F, L = basis((0, -1, 0)), basis((1, 0, 0))
    for n, t, at, k, v1, v2 in (("trunk", "TRUNK", (85, 48), .5, F, L), ("cover", "BACK COVER", (85, 98), .5, F, L), ("neck", "NECK", (85, 150), .5, F, L), ("head", "HEAD", (85, 206), .5, F, L),
                                ("battery_door", "BATTERY DOOR", (225, 48), .5, F, L), ("left_ear", "EAR", (222, 98), .5, F, L), ("tail", "TAIL", (222, 150), .5, F, L)):
        two(s, n, v1, v2, at, k, t)
    for n, at, v in (("trunk", (345, 55), (0.6, -0.6, 0.55)), ("cover", (345, 115), (0.6, -0.6, -0.55)), ("head", (225, 212), (0.6, -0.7, 0.35)), ("neck", (295, 212), (0.6, -0.6, 0.5)), ("battery_door", (345, 170), (0.6, -0.6, 0.55))):
        s.view(["_" + n], basis(v), at, .5)
        lo, hi = box(["_" + n], basis(v)); s.text(at[0], at[1] - (hi[1] - lo[1]) * .25 - 3, {"cover": "BACK COVER, from below"}.get(n, BODY[n]["title"].upper()), 3, "b", "middle")
    s.save()


def sheet6():
    s = Sheet(6, "none", "Nothing has checked this circuit: have someone qualified do so before you connect a battery. Cover every joint with heat-shrink. Never connect USB while the battery is on.\nMain power wires: 16 AWG. The rest: 22 AWG or thicker. Lines that cross are joined only where there's a dot.")
    def part(x, y, w, h, title, sub=""):
        s.rect(x, y, w, h, "g"); s.text(x + w / 2, y + (h / 2 + 1 if not sub else h / 2 - .8), title, 3.3, "b", "middle")
        if sub: s.text(x + w / 2, y + h / 2 + 3.6, sub, 2.8, "", "middle")
    def dot(x, y): s.circle(x, y, .9, "a")
    def pin(x, y, t, a="start"): s.text(x, y, t, 2.7, "", a)
    # power
    part(18, 60, 34, 40, "BATTERY", "2S LiPo, 800 mAh")
    part(78, 38, 26, 12, "MAIN FUSE", "10 A"); part(130, 38, 26, 12, "SWITCH", "10 A rocker"); part(190, 38, 34, 62, "REGULATOR", "6 V, 10 A or more")
    part(98, 82, 40, 24, "CUTOFF BOARD", "2S, 10 A"); part(98, 128, 40, 16, "LOW-VOLTAGE ALARM")
    s.poly([(35, 60), (35, 44), (78, 44)], "red"); s.line(104, 44, 130, 44, "red"); s.line(156, 44, 190, 44, "red"); pin(188, 42.5, "IN+", "end")
    dot(117, 44); s.poly([(117, 44), (117, 82)], "red"); pin(118.5, 80.5, "B+")
    s.poly([(35, 100), (35, 114), (88, 114), (88, 98), (98, 98)], "blk"); pin(96.5, 96.5, "B-", "end")
    s.line(138, 94, 190, 94, "blk"); pin(139.5, 92.5, "P-"); pin(188, 92.5, "IN-", "end")
    s.poly([(52, 80), (72, 80), (72, 88), (98, 88)], "sig"); pin(96.5, 86.5, "middle", "end"); pin(53, 78.5, "balance lead, middle wire")
    dot(72, 88); s.poly([(72, 88), (72, 136), (98, 136)], "sig"); pin(96.5, 134.5, "2", "end")
    dot(150, 94); s.poly([(150, 94), (150, 133), (138, 133)], "blk"); pin(139.5, 131.5, "1")
    dot(123, 44); s.poly([(123, 44), (123, 66), (163, 66), (163, 140), (138, 140)], "red"); pin(139.5, 138.5, "3")
    # servos
    legs = ["Front left", "Front right", "Rear left", "Rear right"]
    s.line(224, 44, 246, 44, "red"); pin(225.5, 42.5, "OUT+"); s.line(246, 32, 246, 176, "red"); dot(246, 44)
    for i, l in enumerate(legs):
        y = 26 + 27 * i
        part(258, y, 24, 12, "LEG FUSE", "3 A"); s.line(246, y + 6, 258, y + 6, "red"); (dot(246, y + 6) if i else None)
        s.line(282, y + 6, 304, y + 6, "red")
        part(304, y, 60, 19, l.upper(), f"3 servos: swing, hip, knee"); pin(303, y + 4.5, "3 red", "end")
        s.line(364, y + 14, 388, y + 14, "sig"); s.line(364, y + 7, 382, y + 7, "blk"); pin(365.5, y + 12.8, f"signal {3 * i}-{3 * i + 2}"); pin(365.5, y + 5.8, "ground")
        dot(382, y + 7) if i else None; dot(388, y + 14) if i else None
    s.line(382, 33, 382, 160, "blk"); s.line(388, 40, 388, 166, "sig")
    part(304, 152, 60, 40, "SERVO BOARD", "PCA9685"); s.line(382, 160, 364, 160, "blk"); s.line(388, 166, 364, 166, "sig")
    pin(362.5, 161, "GND row", "end"); pin(362.5, 167, "signals 0-11", "end"); pin(334, 156, "V+ terminal and red pins: leave empty", "middle")
    s.poly([(224, 94), (234, 94), (234, 186), (304, 186)], "blk"); pin(225.5, 92.5, "OUT-"); pin(305.5, 187, "GND terminal")
    # controller
    part(130, 176, 70, 62, "CONTROLLER", "ESP32 DevKit")
    s.line(246, 176, 246, 206, "red"); s.line(246, 206, 226, 206, "red")
    s.poly([(226, 203), (226, 209), (220, 206), (226, 203)], "red"); s.line(220, 203, 220, 209, "red"); s.line(220, 206, 200, 206, "red"); pin(201.5, 204.5, "5V"); pin(223, 214, "1N5819, stripe to controller", "middle")
    for y, xx, a, b, c in ((220, 312, "3V3", "VCC", "v33"), (225, 322, "GND", "GND", "blk"), (230, 332, "21", "SDA", "sig"), (235, 342, "22", "SCL", "sig")):
        s.poly([(200, y), (xx, y), (xx, 192)], c); pin(201.5, y - 1.2, a); pin(xx, 190.5, b, "middle")
    part(28, 176, 56, 62, "DISTANCE SENSOR", "HC-SR04P, 3.3 V version")
    for y, a, b, c in ((186, "Vcc", "3V3", "v33"), (198, "Trig", "5", "sig"), (210, "Echo", "18", "sig"), (222, "Gnd", "GND", "blk")):
        s.line(84, y, 130, y, c); pin(85.5, y - 1.5, a); pin(128.5, y - 1.5, b, "end")
    for i, (c, t) in enumerate((("red", "Battery or 6 V"), ("blk", "Ground or battery minus"), ("v33", "3.3 V"), ("sig", "Signal or balance wire"))):
        s.line(20 + 50 * i, 256, 28 + 50 * i, 256, c); s.text(30 + 50 * i, 257, t, 3)
    s.text(18, 24, "Each servo lead's red wire is cut at the servo-board end and goes to its leg's fuse instead.", 3)
    s.text(18, 29, "The 12 signal wires are drawn as one line. The switch doesn't turn the alarm off, so take the battery out to store it.", 3)
    s.save()


def sheet7():
    s = Sheet(7, "varies", "New parts in each stage are drawn in orange. Step numbers are those in BUILD.md, which has the full instructions and the checks to make before power goes on.")
    legs = ("front_left", "front_right", "rear_left", "rear_right"); L = lambda *k: [f"{l}.{x}" for l in legs for x in k]
    elec = ["regulator", "fuse", "alarm", "front_left_fuse", "front_right_fuse", "rear_left_fuse", "rear_right_fuse", "power_switch"]
    outer = ["thigh", "hip_horn", "knee_servo", "knee_cap", "shin", "knee_horn", "foot"]
    a = ["front_left." + x for x in outer]
    trunk = ["trunk", "cutoff_board"]; sw = L("swing_servo"); br = L("bracket", "swing_horn", "hip_servo"); lg = L(*outer, "hip_cap")
    top = ["cover", "neck", "servo_board", "controller"]; hd = ["head", "sensor", "left_ear", "right_ear", "tail"]
    stages = [("A  Build four legs", "Steps 1 to 6", a, a, .62, (0.5, -0.75, 0.4), None), ("B  Cutoff board and swing servos", "Steps 7 and 8", trunk + sw, ["cutoff_board"] + sw, .45, (0.6, -0.6, 0.75), None),
              ("C  Hip brackets and hip servos", "Steps 9 and 10", trunk + sw + br, br, .4, (0.62, -0.62, 0.5), None), ("D  Hang the legs", "Steps 11 and 12", trunk + sw + br + lg, lg, .36, (0.62, -0.62, 0.5), None),
              ("E  Power parts and wiring", "Steps 13 to 17", trunk + sw + br + lg + elec, elec, .36, (0.55, -0.55, 0.9), None),
              ("F  Neck and circuit boards on the cover", "Steps 18 and 19", top, top, .45, (0.6, -0.6, -0.55), None), ("G  Sensor, head, ears, tail and boards", "Steps 20 to 26", top + hd, hd, .4, (0.62, -0.62, 0.45), None),
              ("H  Battery, calibration, then close the back", "Steps 27 to 31", ALL, top + hd + ["battery", "battery_door"], .36, (0.62, -0.62, 0.48), None)]
    for i, (t, sub, names, new, k, v, _) in enumerate(stages):
        x, y = 12 + 99 * (i % 4), 14 + 116 * (i // 4)
        s.rect(x, y, 97, 113); s.text(x + 3, y + 6, t, 3.3, "b"); s.text(x + 3, y + 10.5, sub, 3)
        s.view(names, basis(v), (x + 48.5, y + 62), k, new=new)
    s.save()


if __name__ == "__main__":
    for n in [int(a) for a in sys.argv[2:]] or range(1, len(SHEETS) + 1): globals()[f"sheet{n}"]()
