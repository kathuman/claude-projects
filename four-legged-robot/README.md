# Four-Legged Robot

A dog-like desktop robot to 3D print, with three servo joints in each leg: side swing, hip and knee. The page shows the
whole robot in 3D. Move any joint, play its walk or dance, look inside the shell, and download the print files.

**[Open the page](https://kathuman.github.io/claude-projects/four-legged-robot/)** · [Build guide](BUILD.md)

> **Status: early design. Nobody has built it yet, and there is no walking program yet.** All figures come from calculation
> and simulation. It uses a lithium battery, so have someone qualified check the design and wiring before you power it.

## The robot

| | |
|---|---|
| Joints | 12, each a direct servo drive (MG92B at 6 V) |
| Weight | 678 g, calculated |
| Leg | 62 mm thigh, 65 mm shin |
| Electronics | ESP32, PCA9685 servo board, HC-SR04P distance sensor, 2S 800 mAh LiPo |
| Protection | 10 A main fuse, a 3 A fuse for each leg, cutoff board, low-voltage alarm |
| Filament | About 369 g PETG and 10 g TPU, sized for a 256 mm bed |

| Simulated or calculated | Result |
|---|---|
| Walking, 10 s scene | Stays upright, covers 0.57 m |
| Sideways shove, 2 N for 0.25 s | Stays upright |
| Servo stall margin | 2.1× walking, 1.8× dancing |
| Hard landing (target 2) | Thigh 2.1, shin 2.43. A poor print falls below 1 and could break |

**Not proven:** the circuit, the regulator's temperature, whether the 3 A fuses hold while walking, the press fits, and the
cable lengths. At full reach the front and rear legs can hit each other, and so can the front legs when both swing fully inward.

## Files

| Path | What |
|---|---|
| `index.html`, `app.js`, `style.css` | The page. No build step, three.js is vendored |
| `src/kinematics.js` | Joint limits, foot positions, and hip and knee angles for a foot position |
| `src/gait.js` | The walk and the dance as joint angles over time |
| `models/` | `robot.glb` with a pivot for each joint, and `robot.json` with each joint's axis, rest angle and limits |
| `print/` | 3MF plates with settings, and single STL files |
| `cad/` | STEP assembly and the CAD sources (Partdown text, from Claude's 3D Builds) |
| `tools/make_model.py` | Rebuilds `models/` from the CAD tool's mesh export |

The movements on the page are an animation of the simulated foot paths, with no forces, friction or balance.

## Run and test

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000/four-legged-robot/` if you started it in the repository's root.

```bash
npm test
```

The tests compare the page's leg kinematics with poses computed by the CAD tool, keep both movements inside the joint
limits, and check that the print files, build guide and versions agree.
