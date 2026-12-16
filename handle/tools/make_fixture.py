# Handle — builds tests/fixtures/features.FCStd: a PartDesign Body (sketch → pad → pocket) and a Part Cut of a box by
# a cylinder, so the tests can check that only the end results are drawn, not every intermediate shape.
# Run:  "C:/Program Files/FreeCAD 1.1/bin/freecadcmd.exe" handle/tools/make_fixture.py
import os, FreeCAD as App, Part, Sketcher
from FreeCAD import Vector as V
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tests", "fixtures")
os.makedirs(OUT, exist_ok=True)
doc = App.newDocument("Features")
body = doc.addObject("PartDesign::Body", "Body")
sk = body.newObject("Sketcher::SketchObject", "Sketch")
pts = [V(0, 0, 0), V(40, 0, 0), V(40, 20, 0), V(0, 20, 0)]
for i in range(4): sk.addGeometry(Part.LineSegment(pts[i], pts[(i + 1) % 4]))
doc.recompute()
pad = body.newObject("PartDesign::Pad", "Pad"); pad.Profile = sk; pad.Length = 10
doc.recompute()
sk2 = body.newObject("Sketcher::SketchObject", "Sketch001"); sk2.AttachmentSupport = (pad, ["Face6"]); sk2.MapMode = "FlatFace"
sk2.addGeometry(Part.Circle(V(20, 10, 0), V(0, 0, 1), 5))
doc.recompute()
pocket = body.newObject("PartDesign::Pocket", "Pocket"); pocket.Profile = sk2; pocket.Length = 5
doc.recompute()
box = doc.addObject("Part::Box", "Box"); box.Placement.Base = V(60, 0, 0)
cyl = doc.addObject("Part::Cylinder", "Cylinder"); cyl.Radius = 3; cyl.Height = 20; cyl.Placement.Base = V(65, 5, -5)
cut = doc.addObject("Part::Cut", "Cut"); cut.Base = box; cut.Tool = cyl
doc.recompute()
print("visibility", [(o.Name, o.Visibility) for o in doc.Objects])
print("volumes", [(o.Name, round(o.Shape.Volume, 1)) for o in doc.Objects if hasattr(o, "Shape") and not o.Shape.isNull()])
doc.saveAs(os.path.join(OUT, "features.FCStd"))
