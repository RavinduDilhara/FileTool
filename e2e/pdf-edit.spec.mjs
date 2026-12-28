/**
 * Drives the two interactive PDF tools in a real browser, against the real
 * exported site: fill a form and read the answers back out, and place a drawn
 * signature and confirm it reached the page.
 *
 * The panels only exist in the browser (canvas, pointer events, a worker), so
 * the unit tests cannot reach them.
 */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { join, extname } from "node:path";
import { tmpdir } from "node:os";
import { PDFDocument, StandardFonts } from "pdf-lib";

const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".ttf": "font/ttf",
  ".wasm": "application/wasm",
};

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
const dir = await mkdtemp(join(tmpdir(), "pdfedit-"));

// ---- a fillable form ------------------------------------------------------
const formDoc = await PDFDocument.create();
const formPage = formDoc.addPage([400, 400]);
const font = await formDoc.embedFont(StandardFonts.Helvetica);
const form = formDoc.getForm();
const name = form.createTextField("applicant.name");
name.addToPage(formPage, { x: 20, y: 340, width: 220, height: 20, font });
const agree = form.createCheckBox("agree");
agree.addToPage(formPage, { x: 20, y: 300, width: 15, height: 15 });
const country = form.createDropdown("country");
country.addOptions(["UK", "LK", "DE"]);
country.addToPage(formPage, { x: 20, y: 250, width: 120, height: 20, font });
const formPath = join(dir, "application-form.pdf");
await writeFile(formPath, await formDoc.save());

// ---- a plain page to sign -------------------------------------------------
const plain = await PDFDocument.create();
plain.addPage([400, 400]).drawText("Agreement", { x: 30, y: 350, size: 18 });
const plainPath = join(dir, "agreement.pdf");
await writeFile(plainPath, await plain.save());

const browser = await chromium.launch();
const errors = [];
const results = {};

async function download(page) {
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /^download$/i }).first().click(),
  ]);
  const out = join(dir, `out-${Date.now()}.pdf`);
  await dl.saveAs(out);
  return new Uint8Array(await readFile(out));
}

// =========================== fill-pdf-form ================================
{
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(`form: ${e.message}`));
  await page.goto(`${base}/en/tools/fill-pdf-form/`, { waitUntil: "networkidle" });
  await page.setInputFiles('input[type="file"]', formPath);

  // The panel reads the AcroForm on the main thread and renders real inputs.
  await page.getByLabel("applicant.name", { exact: true }).waitFor({ timeout: 30000 });
  await page.getByLabel("applicant.name", { exact: true }).fill("Ravindu Dilhara");
  await page.getByLabel("agree", { exact: true }).check();
  await page.getByLabel("country", { exact: true }).selectOption("LK");
  await page.getByRole("button", { name: /convert/i }).click();

  const bytes = await download(page);
  const after = await PDFDocument.load(bytes);
  const f = after.getForm();
  results.form = {
    name: f.getTextField("applicant.name").getText(),
    agree: f.getCheckBox("agree").isChecked(),
    country: f.getDropdown("country").getSelected()[0],
  };
  await page.close();
}

// ============================= sign-pdf ===================================
{
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(`sign: ${e.message}`));
  await page.goto(`${base}/en/tools/sign-pdf/`, { waitUntil: "networkidle" });
  await page.setInputFiles('input[type="file"]', plainPath);

  const pad = page.getByLabel(/signature drawing area/i);
  await pad.waitFor({ timeout: 30000 });

  // Scroll it into the viewport first: page.mouse works in VIEWPORT
  // coordinates, so an element below the fold receives nothing at all.
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(
      box.x + 20 + i * 12,
      box.y + box.height / 2 + Math.sin(i) * 22,
    );
  }
  await page.mouse.up();

  await page.getByRole("button", { name: /place signature/i }).click();
  await page.getByRole("button", { name: /add date/i }).click();
  await page.getByRole("button", { name: /convert/i }).click();

  const bytes = await download(page);
  const after = await PDFDocument.load(bytes);
  // The signature is an XObject and the date is drawn text; both must have
  // made the page bigger than the plain original.
  const original = (await readFile(plainPath)).byteLength;
  results.sign = {
    pages: after.getPageCount(),
    grewBy: bytes.byteLength - original,
  };

  // Read the date back with pdf.js to prove the text really landed.
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes) });
  const doc = await task.promise;
  const content = await (await doc.getPage(1)).getTextContent();
  results.sign.text = content.items.map((i) => i.str ?? "").join(" ").trim();
  await task.destroy();
  await page.close();
}

console.log("\n=== fill-pdf-form");
console.log("  ", JSON.stringify(results.form));
console.log("=== sign-pdf");
console.log("  ", JSON.stringify(results.sign));
console.log("=== page errors:", errors.length ? errors.join(" | ") : "(none)");

await browser.close();
server.close();

const ok =
  results.form.name === "Ravindu Dilhara" &&
  results.form.agree === true &&
  results.form.country === "LK" &&
  results.sign.grewBy > 0 &&
  /\d/.test(results.sign.text) &&
  errors.length === 0;
console.log(ok ? "\nPASS" : "\nFAIL");
process.exit(ok ? 0 : 1);
