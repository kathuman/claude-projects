# Handle — builds the sample model with FreeCAD: a pillow-block bearing housing with its shaft and four bolts.
# Run:  "C:/Program Files/FreeCAD 1.1/bin/freecadcmd.exe" handle/tools/make_sample.py
# Writes handle/models/pillow-block.FCStd, .step, .stl and .glb (all from the same shapes).
import os, FreeCAD as App, Part, Mesh, Import
from FreeCAD import Vector as V

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "models")
doc = App.newDocument("PillowBlock")

# base plate 120 x 44 x 12 with rounded vertical edges
base = Part.makeBox(120, 44, 12, V(-60, -22, 0))
base = base.makeFillet(6, [e for e in base.Edges if abs(e.Vertexes[0].Point.z - e.Vertexes[1].Point.z) > 1])
# pedestal block and a round housing on top
ped = Part.makeBox(60, 44, 30, V(-30, -22, 12))
ring = Part.makeCylinder(32, 44, V(0, -22, 42), V(0, 1, 0))
body = base.fuse(ped).fuse(ring).removeSplitter()
# bore, bearing seat recesses, bolt holes, grease nipple hole
body = body.cut(Part.makeCylinder(15, 44, V(0, -22, 42), V(0, 1, 0)))
for y in (-22, 16):
    body = body.cut(Part.makeCylinder(21, 6, V(0, y, 42), V(0, 1, 0)))
for x in (-46, 46):
    body = body.cut(Part.makeCylinder(5.5, 12, V(x, 0, 0)))
body = body.cut(Part.makeCylinder(3, 20, V(0, 0, 66)))
housing = doc.addObject("Part::Feature", "Housing"); housing.Shape = body

shaft = doc.addObject("Part::Feature", "Shaft")
s = Part.makeCylinder(15, 110, V(0, -55, 42), V(0, 1, 0))
shaft.Shape = s.cut(Part.makeBox(30, 40, 3, V(-15, -50, 54)))   # keyway flat

for i, x in enumerate((-46, 46)):
    bolt = Part.makeCylinder(5, 26, V(x, 0, -6))
    head = Part.makePolygon([V(x + 9 * __import__("math").cos(a * 3.14159265 / 3), 9 * __import__("math").sin(a * 3.14159265 / 3), 12) for a in range(7)])
    head = Part.Face(Part.Wire(head)).extrude(V(0, 0, 6))
    washer = Part.makeCylinder(10, 1.5, V(x, 0, 12)).cut(Part.makeCylinder(5.5, 1.5, V(x, 0, 12)))
    head.translate(V(0, 0, 1.5))
    o = doc.addObject("Part::Feature", "Bolt%d" % (i + 1)); o.Shape = bolt.fuse(head).fuse(washer).removeSplitter()

doc.recompute()
objs = [o for o in doc.Objects]
for o in objs:
    o.Shape.tessellate(0.05)
doc.saveAs(os.path.join(OUT, "pillow-block.FCStd"))
Import.export(objs, os.path.join(OUT, "pillow-block.step"))
Import.export(objs, os.path.join(OUT, "pillow-block.glb"))
Mesh.export(objs, os.path.join(OUT, "pillow-block.stl"))
print("volumes", [round(o.Shape.Volume) for o in objs])
