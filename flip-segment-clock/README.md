# Flip-segment Clock

A desk clock to 3D print. Each of its four digits has seven black and white bars that turn over, so the time is shown by
moving parts and stays readable with the lights on and the motors off. One small motor per digit turns a drum of seven
cams, and a lever carries each cam's movement to its bar.

**[Open the page](https://kathuman.github.io/claude-projects/flip-segment-clock/)** · [Build guide](BUILD.md) · [Firmware](firmware/README.md)

> **Status: early design. Nobody has built it yet.** One digit's mechanism was checked in CAD every 6° of a full turn and
> nothing collided. The firmware compiles for the ESP32 and passes its tests against simulated hardware.

**Not proven:** friction, print tolerances, the press and snap fits, the wiring, and the motors' torque, which a hand
estimate puts at about twice what is needed. The sensors see the drums and not the bars, so the clock can't tell if a bar
sticks. Print and test one digit first.

## The clock

| | |
|---|---|
| Size | 240 × 110 × 86 mm |
| Drive | 4 × 28BYJ-48 steppers with ULN2003 boards, a tenth of a turn per digit, forward only |
| Finding zero | A magnet on each drum and an A3144 Hall sensor |
| Electronics | ESP32 DevKit, time over Wi-Fi, 5 V USB-C |
| Speed | About 1.1 s per digit, 6 s for 09:59 to 10:00, 13 s at midnight |
| Filament | About 625 g PLA in two colors, sized for a 256 mm bed |

## Files

| Path | What |
|---|---|
| `index.html`, `app.js`, `style.css` | The page. No build step, three.js is vendored |
| `src/mechanism.js` | Lever and bar angles for a drum angle, and the order in which the drums move |
| `src/cams.js` | The page's section on how the cams work |
| `firmware/` | The ESP32 program and its guide |
| `models/` | `clock.glb` with a pivot for each joint, and `clock.json` with each joint's axis and rest angle, `cams.json` with the groove shapes, and the exploded view |
| `print/` | 3MF plates with their settings: one test digit, and the whole clock |
| `cad/source/` | The CAD sources (Partdown text, from Claude's 3D Builds) |
| `tools/make_model.py` | Rebuilds `models/` from the CAD tool's mesh export |
| `tools/make_cams.mjs` | Rebuilds `models/cams.json` from the cam sources |

The page's bars follow the real cam grooves, with no forces or friction. Small screws are left out of its model.

## Run and test

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000/flip-segment-clock/` if you started it in the repository's root.

```bash
npm test
```

The tests need Node and `g++`. They compare the page's bars and levers with the CAD tool's poses, follow each lever's pin
around the groove in its cam, check that the print files, build guide and versions agree, and run the firmware against
simulated motors, sensors, Wi-Fi and time.
