/**
 * End-to-end check of the pdf-to-image path against the REAL exported site.
 *
 * This exists because two bugs in a row shipped past a green typecheck, lint,
 * unit suite and build:
 *   1. missing `standardFontDataUrl`  -> every glyph rendered as a tofu box
 *   2. missing `useWorkerFetch`       -> "document is not defined" in the worker
 * Neither is reachable from Node: both live in the browser worker, which no
 * unit test exercises. So drive a real browser.
 */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";

const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".ttf": "font/ttf",
  ".pfb": "application/octet-stream", ".wasm": "application/wasm",
  ".bcmap": "application/octet-stream", ".icc": "application/octet-stream",
};

const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  try {
    const body = await readFile(join("out", p));
    res.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/html" });
    res.end("not found");
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

// A PDF whose text uses a NON-EMBEDDED standard font - the exact shape of the
// document that produced the tofu boxes.
const doc = await PDFDocument.create();
doc.registerFontkit(fontkit);
// Mirror the reported document: ONE non-embedded standard font (the footer,
// which renders fine) plus an EMBEDDED SUBSET TrueType font (the body, which
// comes out as boxes).
const standard = await doc.embedFont(StandardFonts.Helvetica);
const ttf = await readFile("node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf");
const embedded = await doc.embedFont(ttf, { subset: true });
const page = doc.addPage([400, 200]);
page.drawText("EMBEDDED SUBSET TEXT", { x: 30, y: 140, size: 18, font: embedded });
page.drawText("Audit Log 2026", { x: 30, y: 110, size: 16, font: embedded });
page.drawText("Page 1 Of 19", { x: 30, y: 40, size: 12, font: standard });
const dir = await mkdtemp(join(tmpdir(), "pdfe2e-"));
const pdfPath = join(dir, "audit-logs.pdf");
await writeFile(pdfPath, await doc.save());

const browser = await chromium.launch();
const page_ = await browser.newPage();

const consoleErrors = [];
page_.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
page_.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));

const fetched = [];
const failures = [];
page_.on("response", (r) => {
  const u = new URL(r.url()).pathname;
  if (u.includes("/vendor/")) fetched.push(`${r.status()} ${u}`);
  if (r.status() >= 400) failures.push(`${r.status()} ${u}`);
});

await page_.goto(`${base}/en/tools/pdf-to-jpg/`, { waitUntil: "networkidle" });
await page_.setInputFiles('input[type="file"]', pdfPath);
await page_.getByRole("button", { name: /convert/i }).click();

// Either a result or an error alert will appear.
const result = page_.getByRole("button", { name: /^download$/i }).first();
const alert = page_.locator('[role="alert"], .text-red-700, .text-rose-700').first();
await Promise.race([
  result.waitFor({ timeout: 45000 }).catch(() => {}),
  alert.waitFor({ timeout: 45000 }).catch(() => {}),
]);
await page_.waitForTimeout(2500);

const errorText = (await page_.locator("text=/Something went wrong|not defined/i").count())
  ? await page_.locator("text=/Something went wrong|not defined/i").first().innerText()
  : null;
const hasDownload = await result.count();

console.log("\n=== RESULT");
console.log("  visible error  :", errorText ?? "(none)");
console.log("  download button:", hasDownload > 0 ? "present" : "ABSENT");
console.log("  vendor assets  :", fetched.length ? fetched.join("\n                   ") : "(none fetched)");
console.log("  console errors :", consoleErrors.length ? consoleErrors.slice(0, 5).join(" | ") : "(none)");
console.log("  HTTP failures  :", failures.length ? failures.join("\n                   ") : "(none)");

// Download the produced image and look at it: the whole point is whether the
// glyphs are real or .notdef boxes.
if (hasDownload) {
  const dl = await Promise.all([
    page_.waitForEvent("download"),
    result.click(),
  ]);
  const out = join(dir, "page-1.png");
  await dl[0].saveAs(out);
  console.log("  image saved    :", out);
}

await page_.screenshot({ path: "e2e-result.png", fullPage: true });
await browser.close();
server.close();
process.exit(errorText || !hasDownload ? 1 : 0);
