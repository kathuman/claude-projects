// Prints drawings/*.svg as one A3 PDF: node tools/make_pdf.mjs (needs Playwright with Chromium)
import fs from "fs";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const dir = new URL("../drawings/", import.meta.url), browser = await chromium.launch(), page = await browser.newPage();
const sheets = fs.readdirSync(dir).filter((f) => f.endsWith(".svg")).sort().map((f) => fs.readFileSync(new URL(f, dir), "utf8"));
await page.setContent(`<title>Four-legged robot: engineering drawings</title><style>@page{size:420mm 297mm;margin:0}body{margin:0}svg{display:block;break-after:page}svg:last-child{break-after:auto}</style>${sheets.join("")}`);
await page.pdf({ path: new URL("four-legged-robot-drawings.pdf", dir).pathname, preferCSSPageSize: true, printBackground: true });
await browser.close();
