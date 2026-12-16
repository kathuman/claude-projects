// Handle — FreeCAD file tests. Run with: node handle/tests/fcstd.test.js
// The zip reader opens real .FCStd files written by FreeCAD 1.1, and the shape picker draws the finished objects
// only: the Body, not its Pad and Pocket; the Cut, not its Box and Cylinder; never sketches or datum planes.
import fs from "fs";
import { listZip, readEntry, readText } from "../src/zip.js";
import { shapesToShow, unpackColor } from "../src/fcstd.js";

let pass = 0, fail = 0;
function check(name, cond, detail) { if (cond) pass++; else fail++; if (!cond || process.env.VERBOSE) console.log((cond ? "ok   " : "FAIL ") + name + (detail !== undefined ? "  → " + detail : "")); }
const here = (p) => new URL(p, import.meta.url);
async function pick(file, gui) {
  const z = listZip(fs.readFileSync(here(file)));
  const sizes = new Map([...z.entries.values()].map((e) => [e.name, e.size]));
  return { z, r: shapesToShow(await readText(z, "Document.xml"), gui, sizes) };
}

{ // the zip reader
  const { z } = await pick("../models/pillow-block.FCStd");
  check("lists every entry of an .FCStd", z.entries.size === 8 && z.entries.has("Document.xml"), [...z.entries.keys()].join(", "));
  const doc = await readText(z, "Document.xml");
  check("inflates Document.xml", doc.startsWith("<?xml") && doc.includes("</Document>"));
  const brp = new TextDecoder().decode(await readEntry(z, "Housing.Shape.brp"));
  check("inflates a B-rep to its full length", brp.length === z.entries.get("Housing.Shape.brp").size && brp.includes("CASCADE Topology"), JSON.stringify(brp.slice(0, 24)));
  let threw = false; try { listZip(new Uint8Array(100)); } catch { threw = true; }
  check("refuses a file that is not a zip", threw);
}

{ // the sample: four separate Part::Feature objects, all drawn
  const { r } = await pick("../models/pillow-block.FCStd");
  check("the pillow block draws its four parts", r.shapes.map((s) => s.name).join() === "Housing,Shaft,Bolt1,Bolt2", r.shapes.map((s) => s.name).join());
}

{ // a PartDesign Body and a Part Cut
  const { r } = await pick("fixtures/features.FCStd");
  const names = r.shapes.map((s) => s.name).join();
  check("draws the Body and the Cut, nothing else", names === "Body,Cut", names);
  check("… out of six shape objects (sketches, origin and datums are not even counted)", r.total === 6, r.total);

  // the GUI's own visibility wins when the file has a GuiDocument.xml; a ShapeColor is read too
  const gui = `<Document><ViewProviderData Count="2">
    <ViewProvider name="Body"><Properties><Property name="ShapeColor" type="App::PropertyColor"><PropertyColor value="3435973887"/></Property>
      <Property name="Visibility" type="App::PropertyBool"><Bool value="true"/></Property></Properties></ViewProvider>
    <ViewProvider name="Cut"><Properties><Property name="Visibility" type="App::PropertyBool"><Bool value="false"/></Property></Properties></ViewProvider>
  </ViewProviderData></Document>`;
  const g = (await pick("fixtures/features.FCStd", gui)).r;
  check("an object hidden in FreeCAD's GUI is not drawn", g.shapes.map((s) => s.name).join() === "Body" && g.rule === "gui", g.shapes.map((s) => s.name).join());
  const c = g.shapes[0].color;
  check("its colour comes from ShapeColor", c && c.every((v, i) => Math.abs(v - [0.8, 0.8, 0.8][i]) < 1e-9), JSON.stringify(c));
}

check("unpackColor reads FreeCAD's RGBA integer", JSON.stringify(unpackColor(0xff000000)) === "[1,0,0]" && JSON.stringify(unpackColor(0x0000ff00)) === "[0,0,1]");

console.log(`fcstd: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
