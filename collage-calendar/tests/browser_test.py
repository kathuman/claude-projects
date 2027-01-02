"""Collage Calendar: the whole page in a real browser. Run with: python3 collage-calendar/tests/browser_test.py [chromium|firefox|webkit]
Adds photos, drags them, edits dates, reloads, saves and reopens, and makes PDFs that are measured and compared with the screen.
Needs playwright and pillow, and poppler's pdftoppm for the comparison."""
import functools, http.server, io, os, zipfile, subprocess, sys, tempfile, threading
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageStat
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")); OUT = os.environ.get("SHOTS"); fails = []; n = 0
def check(name, ok, got=""):
    global n; n += 1
    if not ok: fails.append(name)
    if not ok or os.environ.get("VERBOSE"): print("ok  " if ok else "FAIL", name, got)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
if hasattr(__import__("signal"), "alarm"): __import__("signal").alarm(600)  # a hang is a failure
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_port}/collage-calendar/"
def jpg(i, w=3000, h=2000, month=None, turn=None):
    im = Image.new("RGB", (w, h), (40 + i * 17 % 200, 90 + i * 31 % 150, 160 - i * 13 % 120)); d = ImageDraw.Draw(im); d.rectangle([0, 0, w // 3, h // 3], fill=(250, 220, 60)); d.ellipse([w * .6, h * .5, w * .9, h * .9], fill=(200, 40, 60))
    ex = Image.Exif()
    if month: ex[0x0132] = f"2026:{month:02d}:10 12:00:00"
    if turn: ex[0x0112] = turn
    b = io.BytesIO(); im.save(b, "JPEG", exif=ex, quality=90); return {"name": f"p{i}.jpg", "mimeType": "image/jpeg", "buffer": b.getvalue()}
tmp = tempfile.mkdtemp()

def compare(pdf, page_no, shot, name):
    subprocess.run(["pdftoppm", "-r", "100", "-f", str(page_no), "-l", str(page_no), "-png", pdf, tmp + "/r"], check=True)
    f = [x for x in os.listdir(tmp) if x.startswith("r-")][0]; a = Image.open(tmp + "/" + f).convert("RGB"); os.remove(tmp + "/" + f); b = 3 / 25.4 * 100; a = a.crop((b, b, a.width - b, a.height - b)).resize((500, 707)); c = Image.open(io.BytesIO(shot)).convert("RGB").resize((500, 707))
    lower = (0, 400, 500, 707)
    # Renderers smooth thin text differently, so both are blurred a little. A copy moved by 1.3 mm must score clearly worse.
    soft = lambda im: im.crop(lower).convert("L").filter(ImageFilter.GaussianBlur(1.5)); gap = lambda x, y: ImageStat.Stat(ImageChops.difference(soft(x), soft(y))).mean[0]
    d, moved = gap(a, c), gap(a, ImageChops.offset(c, 3, 0)); check(name, d < 2.5 and d < moved / 2, (d, moved)); print(f"  PDF against screen: {d:.2f}; moved 1.3 mm: {moved:.2f}")

with sync_playwright() as p:
    kind = sys.argv[1] if len(sys.argv) > 1 else "chromium"; br = getattr(p, kind).launch(); cx = br.new_context(viewport={"width": 1400, "height": 950}, accept_downloads=True, locale="en-GB", timezone_id="Europe/Copenhagen"); g = cx.new_page(); errs = []; outside = []
    g.on("pageerror", lambda e: errs.append(str(e))); g.on("request", lambda r: outside.append(r.url) if not r.url.startswith((URL[:-len("collage-calendar/")], "blob:", "data:")) else None)
    cx.route("**/fonts.g*/**", lambda r: r.abort())
    step = lambda t: print("  ·", t, flush=True) if os.environ.get("STEPS") else None
    ready = lambda: g.wait_for_selector("html[data-ready]", timeout=30000)
    shot = lambda name: OUT and g.screenshot(path=f"{OUT}/{name}.png", full_page=True)
    state = lambda: g.evaluate("new Promise((ok,no)=>{const r=indexedDB.open('collage-calendar',1);r.onsuccess=()=>{const q=r.result.transaction('state').objectStore('state').get('project');q.onsuccess=()=>{r.result.close();ok(q.result)}};r.onerror=no})")
    def project(): g.wait_for_timeout(600); return state()
    def pdf(profile, name):
        g.click("#export"); g.check(f"input[value={profile}]")
        with g.expect_download(timeout=120000) as d: g.click("#dlg .btn.primary")
        d.value.save_as(f"{tmp}/{name}.pdf"); g.wait_for_selector("text=Your PDF is ready"); g.click("#dlg .btn.primary"); return f"{tmp}/{name}.pdf"
    boxes = lambda f: subprocess.run(["pdfinfo", "-box", f], capture_output=True, text=True).stdout

    g.goto(URL); ready(); g.wait_for_selector("#strip button"); check("starts with 13 pages", g.locator("#strip button").count() == 13); shot("empty")
    step("photos")
    g.set_input_files("#files", [jpg(1, month=5), jpg(2, month=5), jpg(3, turn=6), jpg(4, 500, 400)] + [jpg(i) for i in range(5, 40)] + [{"name": "x.heic", "mimeType": "image/heic", "buffer": b"no"}])
    g.wait_for_function("document.querySelectorAll('#tray .ph').length === 39"); check("an unreadable HEIC file is explained", "HEIC" in g.inner_text("#toast"))
    g.click("#fill-date"); s = project(); ids = g.eval_on_selector_all("#tray .ph", "e=>e.map(x=>x.dataset.id)")
    check("May photos land in May", [x["photo"] for x in s["collages"]["m4"]["slots"][:2]] == ids[:2])
    step("stored")
    size3 = g.evaluate("id=>new Promise(ok=>{const r=indexedDB.open('collage-calendar',1);r.onsuccess=()=>{const q=r.result.transaction('photos').objectStore('photos').get(id);q.onsuccess=()=>{r.result.close();ok(q.result?[q.result.w,q.result.h]:null)}}})", ids[2]); check("a phone photo marked as turned is upright", size3 == [2000, 3000], size3)
    step("drag")
    g.click("#strip button:nth-child(2)"); box = g.locator("#page").bounding_box(); at = lambda fx, fy: (box["x"] + box["width"] * fx, box["y"] + box["height"] * fy)
    def drag(a, b): g.mouse.move(*a); g.mouse.down(); g.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); g.mouse.move(*b); g.mouse.up()
    g.fill("#zoom", "2"); before = project()["collages"]["m0"]; drag(at(.3, .3), at(.2, .2)); after = project()["collages"]["m0"]; check("dragging a photo left and up shows more of its right and bottom", after["slots"][0]["cx"] > before["slots"][0]["cx"] and after["slots"][0]["cy"] > before["slots"][0]["cy"], after["slots"][0])
    drag(at(.6667, .2), at(.5, .2)); w = project()["collages"]["m0"]["weights"]; check("dragging the line between frames resizes them", "" in w and abs(w[""][0] / sum(w[""]) - .5) < .04, w)
    g.click("#undo"); check("undo takes back one drag", project()["collages"]["m0"]["weights"] == {} and project()["collages"]["m0"]["slots"][0]["cx"] == after["slots"][0]["cx"])
    g.locator("#page").focus(); g.keyboard.press("ArrowLeft"); check("arrow keys move the photo", project()["collages"]["m0"]["slots"][0]["cx"] < after["slots"][0]["cx"])
    g.drag_and_drop("#tray .ph:nth-child(6) img", "#page", target_position={"x": box["width"] * .9, "y": box["height"] * .1}); check("a photo can be dragged onto a frame", project()["collages"]["m0"]["slots"][1]["photo"] == ids[5])
    step("dates")
    g.click("#t-dates"); g.fill("#ev-name", "Søs & <b>Åse</b>"); g.fill("#ev-day", "31"); g.select_option("#ev-month", "3"); g.click("#ev-form .primary"); check("31 April is refused", "does not exist" in g.inner_text("#toast"))
    g.fill("#ev-day", "28"); g.select_option("#ev-month", "0"); g.fill("#ev-year", "1987"); g.click("#ev-form .primary"); check("a birthday is added, as text", g.inner_text("#events li span:nth-child(2)").startswith("Søs & <b>Åse</b>"))
    g.click("#t-cal"); g.select_option("#lang", "da"); g.fill("#title", "Familien"); saved = project(); g.reload(); ready(); check("everything is there after a reload", project() == saved and g.locator("#tray .ph").count() == 39)
    g.click("#strip button:nth-child(2)"); g.evaluate("document.activeElement.blur()"); g.wait_for_timeout(300); shot("month"); png = g.evaluate("document.querySelector('#page').toDataURL('image/png')"); import base64; screen = base64.b64decode(png.split(",")[1])
    step("export")
    g.click("#export"); check("the small photo is reported before export", "soft" in g.inner_text("#dlg")); shot("export"); g.keyboard.press("Escape")
    step("languages and holidays")
    was = project(); g.select_option("#ui-lang", "es"); check("the interface turns Spanish", g.inner_text("#t-photos").lower() == "fotos" and g.inner_text("#export").lower() == "crear pdf" and g.locator("#where").inner_text() == "enero 2027".capitalize(), g.inner_text("#where")); check("the app keeps its name", g.inner_text("h1").lower() == "collage calendar"); check("no tab is cut off", g.evaluate("[...document.querySelectorAll('.tabs button')].every(b=>b.scrollWidth<=b.clientWidth)")); check("a calendar set to Danish stays Danish", project()["lang"] == "da")
    g.click("#t-dates"); shot("dates-es"); left = g.evaluate("""()=>{const w=document.createTreeWalker(document.body,4),o=[];while(w.nextNode()){const n=w.currentNode;if(n.parentElement.closest('script,#strip,option,dialog'))continue;const s=n.data.trim();if(/\\b(the|your|photos?|date|day|holidays|page|with)\\b/i.test(s))o.push(s)}return o}"""); check("no English is left on the page", not left, left)
    check("Denmark is proposed from the time zone", g.input_value("#country") == "dk" and g.locator("#g-holidays .c").count() == 10 and g.locator("#g-holidays input:checked").count() == 10)
    g.select_option("#country", "cl"); check("Chile has 17 public holidays in 2027", g.locator("#g-holidays .c").count() == 17, g.locator("#g-holidays .c").count()); g.click("#g-more summary"); g.locator("#g-more .c", has_text="Mors dag").click(); q = project(); check("ticking a proposed day keeps it", q["country"] == "cl" and q["marks"] == {"mother": True}, q["marks"]); shot("chile")
    g.select_option("#country", "ar"); check("Argentina warns that dates are not final", "decreto" in g.inner_text("#country-note"))
    g.click("#examples .chip:nth-child(2)"); check("an example fills in the form", g.input_value("#ev-name") == "Aniversario de boda" and g.evaluate("document.activeElement.id") == "ev-day")
    g.fill("#ev-day", "14"); g.select_option("#ev-month", "7"); g.click("#ev-form .primary"); check("and is added", project()["events"][-1] == {"name": "Aniversario de boda", "kind": "yearly", "day": 14, "month": 7, "year": None}, project()["events"][-1])
    g.select_option("#ui-lang", "da"); g.click("#export"); check("the export window is Danish", "Trykkeri, 3 mm" in g.inner_text("#dlg")); g.keyboard.press("Escape"); g.reload(); ready(); check("the language is remembered", g.inner_text("#t-dates").lower() == "datoer"); g.select_option("#ui-lang", "es"); check("calendar and interface change together when they were the same", project()["lang"] == "es")
    g.select_option("#ui-lang", "en"); g.click("#t-dates"); g.select_option("#country", "dk"); g.click("#g-more summary") if not g.evaluate("document.querySelector('#g-more').open") else None; g.locator("#g-more .c", has_text="Mother").click(); g.click("#events li:last-child .x") if g.locator("#events li").count() > 1 else None; g.click("#t-cal"); g.select_option("#lang", "da"); g.click("#strip button:nth-child(2)"); g.wait_for_timeout(300)
    f = pdf("danish", "a4"); i = boxes(f); check("PDF: 13 pages, 216 × 303 mm", "Pages:           13" in i and "612.28 x 858.9" in i.replace("612.283", "612.28").replace("858.898", "858.9"), i)
    t = subprocess.run(["pdftotext", "-f", "2", "-l", "2", f, "-"], capture_output=True, text=True).stdout; check("PDF: real text, Danish letters included", "Januar" in t and "Søs & <b>Åse</b>" in t.replace("\n", " ") and "Nytårsdag" in t, t[:200])
    compare(f, 2, screen, "PDF and screen show the same month")
    step("save")
    saved = project()
    with g.expect_download() as d: g.click("#save")
    d.value.save_as(tmp + "/c.collage"); g.click("#new"); g.click("#dlg .btn.primary"); check("a new calendar is empty", g.locator("#tray .ph").count() == 0)
    g.set_input_files("#open-file", tmp + "/c.collage"); g.wait_for_function("document.querySelectorAll('#tray .ph').length === 39"); check("the saved file brings everything back", project() == saved)
    g.set_input_files("#open-file", {"name": "x.collage", "mimeType": "", "buffer": b"something else entirely"}); g.wait_for_selector("text=not a calendar file"); check("a wrong file changes nothing", project() == saved)
    step("formats")
    g.click("#t-cal"); g.click("[data-set=arrange] [data-v=split]"); g.click("#export"); g.check("input[value=prodigi]"); check("Prodigi needs landscape", g.locator("#dlg .btn.primary").is_disabled()); g.keyboard.press("Escape"); g.click("#orient [data-v=l]"); g.click("#strip button:nth-child(3)"); g.wait_for_timeout(300); shot("split")
    i = boxes(pdf("prodigi", "pro")); check("PDF: Prodigi, 26 pages at exact size", "Pages:           26" in i and "841.89 x 595.276" in i, i)
    g.click("[data-set=arrange] [data-v=side]"); g.click("[data-set=grid] [data-v=list]"); g.click("[data-v=night]"); g.wait_for_timeout(300); shot("side-list")
    g.select_option("#format", "slim"); g.click("#orient [data-v=p]"); g.click("[data-set=arrange] [data-v=top]"); g.click("#v-cal [data-set=letters] [data-v=hand]"); g.wait_for_timeout(300); shot("slim")
    g.click("[data-set=type] [data-v=poster]"); g.click("[data-v=linen]"); g.click("#v-cal [data-set=letters] [data-v=classic]"); g.click("#orient [data-v=l]"); g.click("#t-photos"); g.click("#fill-order"); g.click("#t-cal"); g.wait_for_timeout(4500); shot("poster"); i = boxes(pdf("danish", "poster")); check("PDF: one A2 poster page", "Pages:           1\n" in i and "1700.79 x 1207.56" in i, i)
    g.click("[data-set=poster] [data-v=mini]"); g.click("#orient [data-v=p]"); g.wait_for_timeout(300); shot("poster-mini")
    g.set_viewport_size({"width": 390, "height": 844}); g.wait_for_timeout(400); g.select_option("#ui-lang", "da"); g.click("#t-dates"); g.wait_for_timeout(300); shot("phone"); check("nothing sticks out on a phone", g.evaluate("document.documentElement.scrollWidth") <= 390, g.evaluate("document.documentElement.scrollWidth"))
    step("collages")
    g.set_viewport_size({"width": 1400, "height": 950}); g.select_option("#ui-lang", "en"); cal = project(); g.click("#m-collages"); g.wait_for_selector("#m-collages[aria-current]"); g.wait_for_selector("#strip button"); cstate = lambda: (g.wait_for_timeout(600), g.evaluate("new Promise(ok=>{const r=indexedDB.open('collage-calendar',1);r.onsuccess=()=>{const q=r.result.transaction('state').objectStore('state').get('collages');q.onsuccess=()=>{r.result.close();ok(q.result)}}})"))[1]
    check("Collages opens with one collage, no photos and no calendar settings", g.locator("#strip button").count() == 1 and g.locator("#tray .ph").count() == 0 and not g.is_visible("#t-cal") and not g.is_visible("#t-dates") and g.is_visible("#t-col"))
    n0 = len(g.evaluate("Object.values(document.querySelectorAll('#tray .ph'))")); g.click("#bring"); check("the calendar's photos can be brought over", g.locator("#tray .ph").count() == 39 and n0 == 0); g.click("#fill-order"); q = cstate(); check("and placed", len([x for x in q["collages"]["c1"]["slots"] if x]) == 5)
    g.click("#t-col"); g.fill("#col-margin", "10"); g.click("#col-dots button:nth-child(4)"); g.wait_for_timeout(300); shot("studio")
    def out(kind, name, every=False, quality=None):
        g.click("#export")
        if g.locator("#dlg [data-all]").count(): g.click(f"#dlg [data-all={str(every).lower()}]")
        g.check(f"input[value={kind}]")
        if quality: g.select_option("#quality", quality)
        with g.expect_download(timeout=120000) as d: g.click("#dlg .btn.primary")
        d.value.save_as(tmp + "/" + name); g.wait_for_selector("#dlg >> text=Download again"); g.click("#dlg .btn.primary"); return d.value.suggested_filename
    f = out("jpg", "c.jpg"); im = Image.open(tmp + "/c.jpg"); check("JPEG: A4 landscape at 300 dots per inch", im.format == "JPEG" and im.size == (3508, 2480) and tuple(round(x) for x in im.info["dpi"]) == (300, 300) and f.replace("_", " ") == "Collage 1.jpg", (im.size, im.info.get("dpi"), f))
    px = im.convert("RGB"); check("the border has the chosen colour, and the frames have photos", all(abs(a - b) < 6 for a, b in zip(px.getpixel((20, 20)), (21, 34, 46))) and px.getpixel((1754, 1240)) != px.getpixel((20, 20)), (px.getpixel((20, 20)), px.getpixel((1754, 1240))))
    import base64 as b64; g.evaluate("document.activeElement.blur()"); seen = Image.open(io.BytesIO(b64.b64decode(g.evaluate("document.querySelector('#page').toDataURL('image/png')").split(",")[1]))).convert("RGB").resize((702, 496)); a = px.resize((702, 496)).filter(ImageFilter.GaussianBlur(2)); part = (370, 60, 650, 440); d = max(ImageStat.Stat(ImageChops.difference(a.crop(part), seen.filter(ImageFilter.GaussianBlur(2)).crop(part))).mean); check("the picture shows what the screen shows", d < 6, d)
    g.click("#col-add"); g.click("#t-photos"); g.click("#fill-order"); g.click("#col-copy"); q = cstate(); check("add and copy give three collages", len(q["order"]) == 3 and g.locator("#strip button").count() == 3 and g.inner_text("#where") == "Collage 3", g.inner_text("#where"))
    f = out("png", "c.zip", True, "2"); z = zipfile.ZipFile(tmp + "/c.zip"); pics = [Image.open(io.BytesIO(z.read(x))) for x in z.namelist()]; check("all as PNG: a sound zip of three pictures", z.testzip() is None and z.namelist() == ["Collage 1.png", "Collage 2.png", "Collage 3.png"] and all(x.format == "PNG" and x.size == (1754, 1240) and round(x.info["dpi"][0]) == 150 for x in pics), (z.namelist(), [x.size for x in pics], f)); [x.load() for x in pics]
    out("bleed", "c.pdf", True); i = boxes(tmp + "/c.pdf"); check("PDF: three pages of 303 × 216 mm with bleed", "Pages:           3" in i and "858.898 x 612.283" in i, i)
    g.click("#t-col"); g.select_option("#col-format", "s916"); check("a screen format offers no bleed", (g.click("#export"), g.locator("input[value=bleed]").count())[1] == 0); g.keyboard.press("Escape"); g.click("#col-orient [data-v=p]"); out("jpg", "s.jpg"); im = Image.open(tmp + "/s.jpg"); check("a phone picture has 1080 × 1920 pixels", im.size == (1080, 1920), im.size); shot("studio-phone-format")
    g.select_option("#col-format", "own"); g.fill("#own-w", "25"); g.fill("#own-h", "12.5"); out("pdf", "o.pdf"); i = boxes(tmp + "/o.pdf"); check("own size: 25 × 12.5 cm", "708.661 x 354.331" in i, i)
    g.click("#col-drop"); check("deleting leaves two, and can be undone", len(cstate()["order"]) == 2); g.click("#toast .link"); kept = cstate(); check("undone", len(kept["order"]) == 3)
    with g.expect_download() as d: g.click("#save")
    d.value.save_as(tmp + "/k.collage"); g.reload(); ready(); g.wait_for_selector("#strip button"); check("a reload comes back to Collages with everything", g.evaluate("location.hash") == "#collages" and cstate() == kept and g.locator("#tray .ph").count() == 39)
    g.click("#new"); g.click("#dlg .btn.primary"); check("starting over empties the collages", g.locator("#tray .ph").count() == 0 and len(cstate()["order"]) == 1); g.click("#m-calendar"); check("and leaves the calendar alone", project() == cal and g.locator("#tray .ph").count() == 39 and g.inner_text("#export").lower() == "make pdf")
    g.set_input_files("#open-file", tmp + "/k.collage"); g.wait_for_function("location.hash === '#collages' && document.querySelectorAll('#tray .ph').length === 39"); check("a collage file opened from the calendar goes to Collages", cstate() == kept)
    g.set_input_files("#open-file", tmp + "/k.collage"); g.click("#m-calendar"); g.wait_for_selector("#m-calendar[aria-current]"); check("a section chosen while a file is being read opens afterwards", project() == cal and cstate() == kept); g.set_input_files("#open-file", tmp + "/k.collage"); g.wait_for_selector("text=This file holds collages"); g.keyboard.press("Escape"); check("and asks before replacing collages", g.evaluate("location.hash") == "#calendar" and project() == cal)
    g.click("#m-collages"); g.select_option("#ui-lang", "da"); g.click("#t-col"); g.set_viewport_size({"width": 390, "height": 844}); g.wait_for_timeout(400); shot("studio-phone"); check("nothing sticks out on a phone in Collages", g.evaluate("document.documentElement.scrollWidth") <= 390)
    step("free collages")
    g.set_viewport_size({"width": 1400, "height": 950}); g.select_option("#ui-lang", "en"); g.click("#m-collages") if g.evaluate("location.hash") != "#collages" else None; g.wait_for_selector("#m-collages[aria-current]"); g.click("#new"); g.click("#dlg .btn.primary"); g.click("#t-photos"); g.click("#bring"); g.click("#fill-order"); g.wait_for_timeout(300)
    def grab(sel_, fx): g.locator(sel_).scroll_into_view_if_needed(); b = g.locator(sel_).bounding_box(); return b["x"] + b["width"] * fx, b["y"] + b["height"] / 2
    g.mouse.move(*grab("#zoom", .03)); g.mouse.down(); [g.mouse.move(*grab("#zoom", f)) for f in (.2, .4, .6, .7)]; g.mouse.up(); z1 = cstate()["collages"]["c1"]["slots"][0]["zoom"]; check("the zoom slider follows the mouse all the way", z1 > 2.6, z1); g.click("#centre")
    g.fill("#photo-text", "x"); g.fill("#photo-text", ""); g.click("#photo-text"); g.keyboard.type("Søren & Åse 1987"); check("typing a text keeps the cursor in the field", cstate()["collages"]["c1"]["slots"][0]["text"] == "Søren & Åse 1987"); g.wait_for_timeout(200); shot("grid-text")
    g.click("#mode [data-v=free]"); c1 = lambda: cstate()["collages"]["c1"]; q = c1(); check("Free keeps the five photos and the text", q["mode"] == "free" and len(q["slots"]) == 5 and q["slots"][0]["text"] == "Søren & Åse 1987" and g.is_visible("#angle") and not g.is_visible("#tpls"))
    pts = lambda: (g.evaluate("document.querySelector('#page').scrollIntoView({block:'center'})"), g.wait_for_timeout(550)) and g.evaluate("""async()=>{const L=await import('./src/layout.js?v=0.4.0'),D=await import('./src/draw.js?v=0.4.0'),J=await import('./src/project.js?v=0.4.0'),p=await new Promise(ok=>{const r=indexedDB.open('collage-calendar',1);r.onsuccess=()=>{const q=r.result.transaction('state').objectStore('state').get('collages');q.onsuccess=()=>{r.result.close();ok(q.result)}}}),l=L.layoutPage(p,J.pages(p)[0],D.measurer(p.letters),3),b=document.querySelector('#page').getBoundingClientRect(),k=b.width/l.w,K=await import('./src/place.js?v=0.4.0');return l.frames.map(f=>{const o=f.outer,at=(x,y)=>{const v=K.turn(x,y,f.cx,f.cy,f.a);return[b.x+v.x*k,b.y+v.y*k]};return{c:at(f.cx,f.cy),corner:at(o.x+o.w,o.y+o.h),knob:at(o.x+o.w/2,o.y-26/k),low:at(o.x+o.w/2,o.y+o.h+26/k)}})}""")
    g.click("#which button:nth-child(5)"); g.click("#straight"); g.evaluate("document.querySelector('#page').scrollIntoView({block:'center'})"); g.wait_for_timeout(600); g.click("#page", position={"x": 5, "y": 5}) if False else None
    g.fill("#big", "40"); g.wait_for_timeout(600); a = pts()[4]["c"]; mid = g.locator("#page").bounding_box(); goal = (mid["x"] + mid["width"] * .5, mid["y"] + mid["height"] * .55); drag(a, goal); q = c1()["slots"][4]; check("a photo can be dragged on top of the others", abs(q["x"] - .5) < .03 and abs(q["y"] - .55) < .03, q)
    f5 = pts()[4]; drag(f5["knob"], (f5["c"][0] + 200, f5["c"][1])); q = c1()["slots"][4]; check("the round handle turns it a quarter", abs(q["a"] - 90) < 1, q["a"]); f5 = pts()[4]; drag(f5["knob"], (f5["c"][0] + 120, f5["c"][1] - 60)); q = c1()["slots"][4]; check("and to any angle", 60 < q["a"] < 67, q["a"])
    s0 = q["s"]; f5 = pts()[4]; drag(f5["corner"], (f5["c"][0] + (f5["corner"][0] - f5["c"][0]) * 1.3, f5["c"][1] + (f5["corner"][1] - f5["c"][1]) * 1.3)); q = c1()["slots"][4]; check("a corner makes it larger", abs(q["s"] / s0 - 1.3) < .04, q["s"] / s0)
    g.mouse.move(*grab("#angle", .5)); g.mouse.down(); [g.mouse.move(*grab("#angle", f)) for f in (.45, .4, .35)]; g.mouse.up(); q = c1()["slots"][4]; check("the angle slider follows the mouse", -62 < q["a"] < -46, q["a"])
    g.evaluate("document.querySelector('#page').scrollIntoView({block:'center'})"); g.locator("#page").focus(); g.keyboard.press("."); q2 = c1()["slots"][4]; check("keys turn it by one degree", abs(q2["a"] - q["a"] - 1) < .01); front = q2["photo"]; g.click("#behind"); q = c1(); check("to the back changes the order only", q["slots"][0]["photo"] == front and len(q["slots"]) == 5 and q["slots"][0]["a"] == q2["a"]); g.click("#front")
    g.fill("#photo-text", "Sommer på stranden"); g.click("#style [data-v=polaroid]"); n5 = len(c1()["slots"]); g.click("#t-photos"); g.click("#tray .ph:nth-child(9) button"); check("a click in the tray adds a photo", len(c1()["slots"]) == n5 + 1); g.fill("#photo-text", "Anna"); g.fill("#angle", "12"); g.wait_for_timeout(400); shot("free")
    def sees(im, name, limit=6):
        g.evaluate("document.activeElement.blur()"); g.click("#which button:nth-child(1)"); g.wait_for_timeout(200); scr = Image.open(io.BytesIO(base64.b64decode(g.evaluate("document.querySelector('#page').toDataURL('image/png')").split(",")[1]))).convert("RGB"); W = 700; H = round(W * scr.height / scr.width); k = lambda i: i.convert("RGB").resize((W, H)).filter(ImageFilter.GaussianBlur(2)); a, b = k(im), k(scr); d = ImageChops.difference(a, b).convert("L"); big = sum(d.histogram()[61:]) / (W * H); moved = sum(ImageChops.difference(a, ImageChops.offset(b, 6, 0)).convert("L").histogram()[61:]) / (W * H); check(name, big < .02 and big < moved / 1.5, (round(big, 4), round(moved, 4)))
    out("jpg", "free.jpg"); im = Image.open(tmp + "/free.jpg"); im.load(); check("the free collage exports at full size", im.size == (3508, 2480)); sees(im, "the exported picture shows the turned photos as on screen"); im.resize((1403, 992)).save(OUT + "/free-export.png") if OUT else None
    out("pdf", "free.pdf"); subprocess.run(["pdftoppm", "-r", "100", "-png", tmp + "/free.pdf", tmp + "/fp"], check=True); ff = [x for x in os.listdir(tmp) if x.startswith("fp")][0]; sees(Image.open(tmp + "/" + ff), "and so does the PDF"); txt = subprocess.run(["pdftotext", "-raw", tmp + "/free.pdf", "-"], capture_output=True, text=True).stdout; check("with its texts as real text", "Anna" in txt and "Søren" in txt, txt)
    kept = cstate(); g.reload(); ready(); g.wait_for_selector("#strip button"); check("a free collage is there after a reload", cstate() == kept); g.click("#mode [data-v=grid]"); q = c1(); check("back in frames nothing is lost", q["mode"] == "grid" and q["tpl"] == "6g" and len(q["slots"]) == 6); g.click("#undo"); g.click("#scatter"); g.wait_for_timeout(300); shot("scattered"); check("scattering can be undone", c1()["slots"] != kept["collages"]["c1"]["slots"]); g.click("#undo"); check("scatter undone", c1()["slots"] == kept["collages"]["c1"]["slots"])
    g.click("#m-calendar"); g.wait_for_selector("#m-calendar[aria-current]"); g.click("#t-cal"); g.click("[data-set=type] [data-v=wall]"); g.click("[data-set=arrange] [data-v=top]"); g.wait_for_timeout(300); g.click("#strip button:nth-child(6)"); before = project()["collages"]["m4"]; g.click("#mode [data-v=free]"); g.fill("#photo-text", "Sankthans ved fjorden"); g.wait_for_timeout(400); check("a text hidden under another photo is pointed out", g.is_visible("#text-warn")); g.click("#front"); check("until it is in front", "under another" not in g.inner_text("#text-warn") if g.is_visible("#text-warn") else True); shot("calendar-free"); check("a month can have a free collage too", project()["collages"]["m4"]["mode"] == "free" and len(before["slots"]) >= 1)
    g.set_viewport_size({"width": 390, "height": 844}); g.wait_for_timeout(400); shot("free-phone"); check("nothing sticks out on a phone with a free collage", g.evaluate("document.documentElement.scrollWidth") <= 390)
    check("no script errors", not errs, errs); bad = [u for u in outside if "fonts.g" not in u]; check("nothing is sent or fetched outside the site, apart from the page's own lettering", not bad, bad); br.close()
print(f"browser ({kind}): {n - len(fails)} passed, {len(fails)} failed"); sys.exit(bool(fails))
