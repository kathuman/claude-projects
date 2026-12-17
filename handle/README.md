# Handle — turn a CAD model with your hands

Open a model made in FreeCAD and turn it, zoom it and move it with your bare hands in front of a webcam.

| Gesture | What it does |
|---|---|
| Pinch thumb and index, move the hand | **Rotate** — as if you held the part |
| Pinch with both hands, pull apart / push together | **Zoom** in / out (twist both to roll) |
| Make a fist and move it | **Move** the part |
| Hold both hands open for a second | **Reset** the view |

Mouse and touch work too (drag, right-drag, wheel, pinch).

**Files:** FreeCAD `.FCStd` directly, STEP, IGES, BREP, STL, OBJ, glTF/GLB. From FreeCAD you can save the
`.FCStd` as usual and open it here, or use *File → Export* to STEP or glTF.

**Privacy:** the camera picture never leaves the browser. MediaPipe's Hand Landmarker (pinned, from jsDelivr and
Google's model store) runs on the device; OpenCascade (occt-import-js, pinned, jsDelivr) is downloaded only when a
STEP, IGES, BREP or FCStd file is opened.

## How it works

- `src/gestures.js` — the gesture engine, pure and tested: each hand's pose from its 21 landmarks (measured in palm
  lengths, so distance from the camera does not matter), pinch hysteresis, a two-frame debounce, a One Euro filter
  on the controlling point, and a state machine that turns poses into rotate / zoom / roll / move / reset. A hand
  lost for up to 220 ms holds the gesture instead of ending it with a jump.
- `src/fcstd.js` + `src/zip.js` — an .FCStd is a zip of B-rep files, one per object *including* the intermediate
  ones (a Body's Pad and Pocket, a Cut's Box and Cylinder). Only the finished objects are drawn: no sketches or
  datums, nothing another solid is built from, nothing hidden in FreeCAD.
- `src/loaders.js` — every format to three.js meshes in millimetres; glTF is metres by its spec (×1000); CAD formats
  are Z-up and turned to three.js's Y-up.
- `tools/make_sample.py` builds the sample pillow block with FreeCAD (`freecadcmd`), `tools/make_fixture.py` the
  Body/Cut test file.

## If it does not see your hand

The tracker can run on the graphics chip (fast) or on the processor (works on every computer). On some laptops the
graphics chip starts fine but never finds a hand. In **Automatic** mode Handle avoids software graphics, falls back to
the processor when the graphics chip fails, and, while the graphics chip sees nothing, checks a frame on the processor
now and then: if the processor finds a hand the graphics chip missed, Handle moves to the processor and remembers that
for this browser. You can also choose the engine under **Hand tracker runs on**. The tracker downloads from
cdn.jsdelivr.net, with unpkg.com as a backup, and its model from storage.googleapis.com.

## Tests

```
node handle/tests/gestures.test.js
node handle/tests/fcstd.test.js
node handle/tests/release.test.js
```
