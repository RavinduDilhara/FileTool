/**
 * Covers the OTHER branch of `disableFontFace`.
 *
 * The converter renders in a worker (no `document`, so the glyph-outline
 * renderer). The result PREVIEW renders on the main thread, where the
 * FontFace path is kept. A fix that only tested the worker could silently
 * break the preview, so render a PDF-output tool and look at its canvas.
 */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { join, extname } from "node:path";
import { tmpdir } from "node:os";
import { PDFDocument, StandardFonts } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

const TYPES = { ".html":"text/html",".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".json":"application/json",".ttf":"font/ttf",".wasm":"application/wasm" };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  try {
    const body = await readFile(join("out", p));
    res.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404).end("nf"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const doc = await PDFDocument.create();
doc.registerFontkit(fontkit);
const standard = await doc.embedFont(StandardFonts.Helvetica);
const ttf = await readFile("node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf");
const embedded = await doc.embedFont(ttf, { subset: true });
const page = doc.addPage([400, 200]);
page.drawText("EMBEDDED SUBSET TEXT", { x: 30, y: 140, size: 18, font: embedded });
page.drawText("Page 1 Of 19", { x: 30, y: 40, size: 12, font: standard });
const dir = await mkdtemp(join(tmpdir(), "pdfprev-"));
const pdfPath = join(dir, "audit-logs.pdf");
await writeFile(pdfPath, await doc.save());

const browser = await chromium.launch();
const p = await browser.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(e.message));

// rotate-pdf outputs a PDF, so the result panel renders the PDF preview.
await p.goto(`${base}/en/tools/rotate-pdf/`, { waitUntil: "networkidle" });
await p.setInputFiles('input[type="file"]', pdfPath);
await p.getByRole("button", { name: /convert/i }).click();
const canvas = p.locator("canvas").first();
await canvas.waitFor({ timeout: 45000 });
await p.waitForTimeout(3000);
const out = join(dir, "preview.png");
await canvas.screenshot({ path: out });
console.log("  page errors :", errs.length ? errs.join(" | ") : "(none)");
console.log("  preview     :", out);
await browser.close();
server.close();
