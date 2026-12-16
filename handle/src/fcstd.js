// Handle — which shapes of a FreeCAD document to show. Pure: takes the text of Document.xml (and GuiDocument.xml if
// the file has one) and returns { shapes: [{ name, label, file, type, color }], … }, one per object to draw.
//
// A .FCStd stores a B-rep (.brp) for every shape object, including the intermediate ones: a PartDesign Body holds its
// Pad, Pocket and Fillet, a Part Cut holds the two shapes it cut, and sketches and datum planes have shapes too.
// Drawing them all would stack copies of the part on top of each other, so an object is drawn only if
//   1. it is a solid-modelling object (not a sketch, an origin, a datum or a shape binder) with a non-empty B-rep;
//   2. no other such object is built from it (FreeCAD's ObjectDeps): the Body is drawn, not its Pad and Pocket;
//      the Cut, not its Box and Cylinder;
//   3. FreeCAD does not hide it: Visibility in GuiDocument.xml (written by the FreeCAD GUI), or in Document.xml.
// FreeCAD run without its GUI leaves every object visible, which is why rule 2 cannot be left to rule 3.

export const SKIP_TYPE = /^(Sketcher::|App::(Origin|Line|Plane|Point|Placement)|PartDesign::(Plane|Line|Point|CoordinateSystem|ShapeBinder|SubShapeBinder)|Part::(Datum|Part2DObject))/;

const attr = (tag, name) => { const m = tag.match(new RegExp("\\b" + name + "=\"([^\"]*)\"")); return m ? m[1] : null; };
const unescape = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&amp;/g, "&");

// split <ObjectData>…</ObjectData> (or the ViewProviderData of GuiDocument.xml) into { name: body } blocks
function blocks(xml, section, tag) {
  const out = new Map();
  const s = xml.indexOf("<" + section); if (s < 0) return out;
  const e = xml.indexOf("</" + section + ">", s); const part = xml.slice(s, e < 0 ? undefined : e);
  const re = new RegExp("<" + tag + "\\s+name=\"([^\"]+)\"[^>]*>([\\s\\S]*?)</" + tag + ">", "g");
  let m; while ((m = re.exec(part))) out.set(m[1], m[2]);
  return out;
}
function prop(body, name) {
  const m = body.match(new RegExp("<Property\\s+name=\"" + name + "\"[^>]*>([\\s\\S]*?)</Property>"));
  return m ? m[1] : null;
}
function boolProp(body, name) { const p = prop(body, name); if (p === null) return null; const v = attr(p, "value"); return v === null ? null : v === "true"; }

// FreeCAD PropertyColor: an unsigned 32-bit RGBA integer (red in the top byte)
export function unpackColor(v) { const n = Number(v) >>> 0; return [((n >>> 24) & 255) / 255, ((n >>> 16) & 255) / 255, ((n >>> 8) & 255) / 255]; }

// sizes (optional): Map of zip entry name → uncompressed size, to drop empty B-reps
export function shapesToShow(docXml, guiXml = null, sizes = null) {
  const types = new Map();
  for (const m of docXml.matchAll(/<Object\s+type="([^"]+)"\s+name="([^"]+)"[^>]*\/>/g)) types.set(m[2], m[1]);
  const deps = new Map();
  for (const m of docXml.matchAll(/<ObjectDeps\s+Name="([^"]+)"[^>]*>([\s\S]*?)<\/ObjectDeps>/g)) deps.set(m[1], [...m[2].matchAll(/<Dep\s+Name="([^"]+)"/g)].map((d) => d[1]));
  const data = blocks(docXml, "ObjectData", "Object");
  const gui = guiXml ? blocks(guiXml, "ViewProviderData", "ViewProvider") : new Map();

  const shapes = [];
  for (const [name, body] of data) {
    const type = types.get(name) || "";
    if (SKIP_TYPE.test(type)) continue;
    const sp = prop(body, "Shape"); if (!sp) continue;
    const pm = sp.match(/<Part\b[^>]*\bfile="([^"]+)"/); if (!pm) continue;
    if (sizes && !(sizes.get(pm[1]) > 0)) continue;
    const lp = prop(body, "Label"); const label = lp ? unescape(attr(lp, "value") || name) : name;
    const vb = gui.get(name);
    const guiVisible = vb ? boolProp(vb, "Visibility") : null;
    const c = vb && prop(vb, "ShapeColor"); const cv = c && attr(c, "value");
    shapes.push({ name, label, file: pm[1], type, visible: guiVisible !== null ? guiVisible : boolProp(body, "Visibility") !== false, color: cv ? unpackColor(cv) : null });
  }
  // A PartDesign feature also links back to the Body it sits in (Body ↔ Pocket). That back-link does not mean the
  // feature is built from the Body, so an edge to a container that lists the object in turn is not counted.
  const isContainer = (n) => /^(PartDesign::Body|App::Part)\b/.test(types.get(n) || "");
  const used = new Set(shapes.flatMap((s) => (deps.get(s.name) || []).filter((d) => !(isContainer(d) && (deps.get(d) || []).includes(s.name)))));
  const shown = shapes.filter((s) => s.visible && !used.has(s.name)).map(({ name, label, file, type, color }) => ({ name, label, file, type, color }));
  return { shapes: shown, total: shapes.length, rule: gui.size ? "gui" : "document" };
}
