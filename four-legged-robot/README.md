# Four-Legged Robot

A dog-like desktop robot to 3D print, with three servo joints in each leg: side swing, hip and knee. The page shows the
whole robot in 3D. Move any joint, play its walk or dance, look inside the shell, check the servo torque, and download the
print files and engineering drawings.

**[Open the page](https://kathuman.github.io/claude-projects/four-legged-robot/)** · [Build guide](BUILD.md)

> **Status: early design. Nobody has built it yet.** The walking program compiles for the ESP32 and has walked the robot in
> simulation, never on real hardware. All figures come from calculation and simulation. It uses a lithium battery, so have someone qualified check the design and wiring before you power it.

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
| Walking | About 17 cm/s forward, 20 cm/s back, leaning up to 4° |
| Turning on the spot | About 90° in 5 s, leaning up to 9° |
| Sideways shove, 0.25 s | Standing: takes 2 N. Walking: takes 1 N, **falls at 2 N** |
| Servo stall margin | 2.1× walking, 1.7× turning, 1.8× dancing |
| Hard landing on one foot, 22 N (target 2) | Thigh 2.1, shin 2.43. A poor print falls below 1 and could break |

**Not proven:** the circuit, the regulator's temperature, whether the 3 A fuses hold while walking, the press fits, and the
cable lengths. At full reach the front and rear legs can hit each other, and so can the front legs when both swing fully inward.

## Torque and strength checks

- **Torque.** The page's check works out what each knee and side-swing servo needs to hold the robot up, for any knee bend, load and
  number of feet down. Standing on two feet at the usual 73° bend, the knees need 0.12 N·m of the servo's 0.32, a 2.6× margin.
  Turning and dancing fall below the 2× aim in the simulation.
- **Landing.** The shin and thigh were each clamped at the servo horn and loaded with 22 N plus a 5.5 N sideways slip. Both pass, but
  the thigh barely does, and a poor print of either would break. This is a computer estimate that leaves out heat, repeated or sudden
  loads and the screws. The setups and saved results are in [`cad/tests`](cad/tests).

## Drawings

Seven A3 sheets, also as [one PDF](drawings/four-legged-robot-drawings.pdf): [general arrangement](drawings/1-general-arrangement.svg),
[exploded view and parts list](drawings/2-exploded-view-and-parts-list.svg), [leg assembly](drawings/3-leg-assembly.svg),
[leg parts](drawings/4-leg-parts.svg), [body parts](drawings/5-body-parts.svg), [wiring](drawings/6-wiring-diagram.svg) and
[build sequence](drawings/7-build-sequence.svg). The views and overall sizes are measured from the CAD model.

## The walking program

[`firmware/walker`](firmware/walker) is an Arduino sketch for the ESP32. You drive the robot from a page that it serves to your
phone over its own Wi-Fi. It walks, reverses, turns, curves and dances. [BUILD.md](BUILD.md) covers loading (step 26), calibrating
(step 28) and the first walk (step 31).

- **The gait** is a trot tuned in the design's physics simulation. The first version slipped and managed only 8 cm/s forward.
  The program's own joint commands were then played back through that simulation, 50 a second, to get the figures above.
- **The servos stay off** until you ask it to stand, and it won't walk until you've calibrated and saved.
- **It stops** when you let go, when the phone goes quiet for 0.6 s, when something is within 17 cm ahead, or when the distance
  sensor fails. If the servo board resets, everything goes off.
- **It can't** sense a fall, a drop, or anything beside or behind it, and it doesn't measure the battery. The alarm does that.
- **Never connect USB while the battery is on.** The controller may only have one power source at a time.

## Files

| Path | What |
|---|---|
| `index.html`, `app.js`, `style.css` | The page. No build step, three.js is vendored |
| `src/kinematics.js` | Joint limits, foot positions, and hip and knee angles for a foot position |
| `src/gait.js` | The walk and the dance as joint angles over time |
| `src/torque.js`, `src/torque_view.js` | The torque check's formulas, and its part of the page |
| `firmware/walker/` | The robot's program: `gait.h` (movement), `robot.cpp` (hardware, safety, remote), `config.h` (settings) |
| `models/` | `robot.glb` with a pivot for each joint, and `robot.json` with each joint's axis, rest angle and limits |
| `print/` | 3MF plates with settings, and single STL files |
| `cad/` | STEP assembly and the CAD sources (Partdown text, from Claude's 3D Builds) |
| `cad/tests/` | The torque check and landing tests as set up in the CAD tool, with the solved stresses |
| `drawings/`, `images/` | The engineering drawings, and the stress pictures |
| `tools/` | `make_model.py` rebuilds `models/` and `drawings.py` the drawings from the CAD tool's mesh export. `stress_images.py` redraws the stress pictures |

The movements on the page are an animation of the simulated foot paths, with no forces, friction or balance.

## Run and test

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000/four-legged-robot/` if you started it in the repository's root.

```bash
npm test
```

The tests need Node and `g++`. They run the robot's whole program against a simulated servo board, sensor and clock, with
faults such as a dead sensor, and compare its walk with the page's. They check the torque formulas against the CAD tool's answers. They also compare the page's leg kinematics with poses computed by the CAD tool, keep both movements inside the joint
limits, and check that the print files, build guide and versions agree.
