/**
 * Drives the all-in-one PDF editor in a real browser, against the real
 * exported site.
 *
 * Everything this exercises lives in code no unit test can reach: a canvas, a
 * pdf.js worker, pointer gestures and a Comlink worker. The last two bugs in
 * this area both shipped past a green typecheck, lint, unit suite and build,
 * so the rule here is that a feature is not verified until a browser has
 * actually performed the gesture and the resulting PDF has been read back.
 *
 * Checks, in order:
 *   1. text typed onto a page lands in the output
 *   2. a freehand scribble reaches the page
 *   3. a placed item can be DRAGGED, and the drag moves it
 *   4. form answers and annotations survive together
 *   5. pages can be reordered, and an annotation stays with its own page
 *   6. undo really walks an edit back
 *   7. a line of the document's OWN text can be retyped
 *   8. ink and paper colours are read off a tinted page
 *   9. a blank page can be inserted
 *  10. pages can be pulled in from a second PDF
 *  11. a clickable link annotation reaches the output
 *  12. search finds text and jumps to the page it is on
 *  13. keyboard shortcuts undo and delete
 */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { join, extname } from "node:path";
import { tmpdir } from "node:os";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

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
const dir = await mkdtemp(join(tmpdir(), "pdfeditor-"));

// ---- a three-page document with a form field on page 1 --------------------
const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.Helvetica);
for (let i = 0; i < 3; i++) {
  doc.addPage([400, 560]).drawText(`ORIGINAL${i}`, { x: 40, y: 470, size: 22, font });
}
/*
 * Page 3 carries dark red text on an amber band. Editing a line on a WHITE
 * page proves almost nothing about the colour sampling - black on white is
 * also what every fallback returns. This is the page that tells them apart.
 */
const tinted = doc.getPages()[2];
tinted.drawRectangle({ x: 0, y: 300, width: 400, height: 60, color: rgb(0.996, 0.953, 0.78) });
tinted.drawText("TINTED LINE", {
  x: 40, y: 320, size: 20, font, color: rgb(0.725, 0.11, 0.11),
});
const applicant = doc.getForm().createTextField("applicant.name");
applicant.addToPage(doc.getPages()[0], { x: 20, y: 300, width: 220, height: 20, font });
const srcPath = join(dir, "contract.pdf");
await writeFile(srcPath, await doc.save());

// A second document, to pull pages out of.
const annex = await PDFDocument.create();
const annexFont = await annex.embedFont(StandardFonts.Helvetica);
annex.addPage([400, 560]).drawText("ANNEXA", { x: 40, y: 470, size: 22, font: annexFont });
annex.addPage([400, 560]).drawText("ANNEXB", { x: 40, y: 470, size: 22, font: annexFont });
const annexPath = join(dir, "annex.pdf");
await writeFile(annexPath, await annex.save());

const browser = await chromium.launch();
const errors = [];
const results = {};

async function open() {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/en/tools/pdf-editor/`, { waitUntil: "networkidle" });
  await page.setInputFiles('input[type="file"]', srcPath);
  // The editor is ready once the toolbar exists; pdf.js has opened the file.
  await page.getByRole("button", { name: "Draw", exact: true }).waitFor({ timeout: 40000 });
  await page.waitForTimeout(800);
  return page;
}

async function download(page) {
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /^download$/i }).first().click(),
  ]);
  const out = join(dir, `out-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`);
  await dl.saveAs(out);
  return new Uint8Array(await readFile(out));
}

async function convert(page) {
  await page.getByRole("button", { name: /^convert$/i }).click();
  return download(page);
}

/** Text on every page of a PDF, in order. */
async function textPerPage(bytes) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes) });
  const parsed = await task.promise;
  const pages = [];
  for (let i = 1; i <= parsed.numPages; i++) {
    const content = await (await parsed.getPage(i)).getTextContent();
    pages.push(content.items.map((x) => x.str ?? "").join(" ").trim());
  }
  await task.destroy();
  return pages;
}

/**
 * The page surface, scrolled into the viewport.
 *
 * Picked as the LARGEST canvas rather than the first: the page rail comes
 * earlier in the DOM, so `canvas.first()` is a thumbnail, and clicking a
 * thumbnail silently does something entirely different from clicking the
 * page. `page.mouse` also works in viewport coordinates, so anything below
 * the fold has to be scrolled in first or it receives nothing at all.
 */
async function stage(page) {
  const boxes = await page.locator("canvas").evaluateAll((nodes) =>
    nodes.map((node, index) => {
      const r = node.getBoundingClientRect();
      return { index, area: r.width * r.height };
    }),
  );
  boxes.sort((a, b) => b.area - a.area);
  const canvas = page.locator("canvas").nth(boxes[0].index);
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("no page canvas on screen");
  return box;
}

// ======================= 1. add text ======================================
{
  const page = await open();
  await page.getByRole("button", { name: "Add text", exact: true }).click();

  const box = await stage(page);
  await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.35);

  /*
   * The inspector's own Text field, by its label. NOT getByRole("textbox"):
   * Chromium reports `input[type=color]` as a textbox, so `.first()` is the
   * toolbar's colour picker - which accepts a fill, changes the colour, and
   * leaves the item's wording untouched. The test then "passes" its typing
   * step and fails much later on the exported PDF.
   *
   * Matched case-insensitively because the label is set in small caps with
   * `text-transform`, which Playwright applies when it computes the
   * accessible name.
   */
  const field = page.getByLabel("Text", { exact: true });
  await field.waitFor({ timeout: 10000 });
  await field.fill("TYPED BY THE EDITOR");

  const bytes = await convert(page);
  results.text = (await textPerPage(bytes))[0];
  await page.close();
}

// ======================= 2. freehand ink ==================================
{
  const page = await open();
  const before = (await readFile(srcPath)).byteLength;
  await page.getByRole("button", { name: "Draw", exact: true }).click();

  const box = await stage(page);
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
  await page.mouse.down();
  for (let i = 1; i <= 14; i++) {
    await page.mouse.move(
      box.x + box.width * 0.2 + i * 9,
      box.y + box.height * 0.5 + Math.sin(i / 2) * 25,
    );
  }
  await page.mouse.up();

  const placed = await page.locator('[role="group"]').count();
  const bytes = await convert(page);
  results.ink = { placed, grewBy: bytes.byteLength - before };
  await page.close();
}

// ======================= 3. drag an item ==================================
{
  const page = await open();
  await page.getByRole("button", { name: "Add text", exact: true }).click();

  const box = await stage(page);
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.3);

  const item = page.locator('[role="group"]').first();
  await item.waitFor({ timeout: 10000 });
  const start = await item.boundingBox();

  // A real drag: press, several moves, release.
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(
      start.x + start.width / 2 + i * 10,
      start.y + start.height / 2 + i * 6,
    );
  }
  await page.mouse.up();
  await page.waitForTimeout(200);

  const end = await item.boundingBox();
  results.drag = {
    movedX: Math.round(end.x - start.x),
    movedY: Math.round(end.y - start.y),
  };
  await page.close();
}

// ======================= 4. form + annotation together ====================
{
  const page = await open();
  await page.getByRole("button", { name: /form fields/i }).click();
  const name = page.getByLabel("applicant.name", { exact: true });
  await name.waitFor({ timeout: 20000 });
  await name.fill("Ravindu Dilhara");

  await page.getByRole("button", { name: /edit page/i }).click();
  await page.getByRole("button", { name: "Stamp", exact: true }).click();
  const box = await stage(page);
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.2);

  const bytes = await convert(page);
  const after = await PDFDocument.load(bytes);
  results.both = {
    field: after.getForm().getTextField("applicant.name").getText(),
    text: (await textPerPage(bytes))[0],
  };
  await page.close();
}

// ======================= 5. reorder pages =================================
{
  const page = await open();

  // Annotate page 2 first, then drag it to the front. The annotation is
  // addressed by ORIGINAL page, so it has to travel with its own page.
  await page.getByRole("button", { name: /^page 2$/i }).click();
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Add text", exact: true }).click();
  const box = await stage(page);
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.6);
  const field = page.getByLabel("Text", { exact: true });
  await field.waitFor({ timeout: 10000 });
  await field.fill("MARKER ON PAGE TWO");

  // Move it up one place with the explicit button rather than a pointer drag:
  // this is the path a keyboard user takes, and it is the one worth proving.
  await page.getByRole("button", { name: /move page up/i }).nth(1).click();
  await page.waitForTimeout(400);

  const bytes = await convert(page);
  results.reorder = await textPerPage(bytes);
  await page.close();
}

// ======================= 6. undo ==========================================
{
  const page = await open();
  await page.getByRole("button", { name: "Add text", exact: true }).click();
  const box = await stage(page);
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.4);
  const added = await page.locator('[role="group"]').count();

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.waitForTimeout(200);
  const afterUndo = await page.locator('[role="group"]').count();

  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await page.waitForTimeout(200);
  results.undo = {
    added,
    afterUndo,
    afterRedo: await page.locator('[role="group"]').count(),
  };
  await page.close();
}

// ======================= 7. edit the document's own text ==================
{
  const page = await open();
  await page.getByRole("button", { name: "Edit text", exact: true }).click();

  // The text layer is read lazily, only once this mode is picked.
  const line = page.getByRole("button", { name: /Edit this line: ORIGINAL0/i });
  await line.waitFor({ timeout: 20000 });
  await line.scrollIntoViewIfNeeded();
  await line.click();

  const field = page.getByLabel("Text", { exact: true });
  await field.waitFor({ timeout: 10000 });
  // What the editor read out of the document, before anything is changed.
  const detected = await field.inputValue();
  await field.fill("RETYPED LINE");

  const bytes = await convert(page);
  const pages = await textPerPage(bytes);
  results.editText = {
    detected,
    page: pages[0],
    // Covering text does not remove it; the warning has to say so.
    warned: await page
      .getByText(/covered over, not removed/i)
      .count()
      .then((n) => n > 0),
  };
  await page.close();
}

// ============= 8. colours sampled off a tinted page ======================
{
  const page = await open();
  await page.getByRole("button", { name: /^page 3$/i }).click();
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: "Edit text", exact: true }).click();

  const line = page.getByRole("button", { name: /Edit this line: TINTED LINE/i });
  await line.waitFor({ timeout: 20000 });
  await line.scrollIntoViewIfNeeded();
  await line.click();

  await page.getByLabel("Text", { exact: true }).waitFor({ timeout: 10000 });
  results.colours = {
    background: await page.getByLabel(/patch colour/i).inputValue(),
    text: await page.getByLabel(/^colour$/i).inputValue(),
  };
  await page.close();
}

// ======================= 9. insert a blank page ==========================
{
  const page = await open();
  await page.getByRole("button", { name: /^add pages$/i }).click();
  await page.getByRole("menuitem", { name: /blank page/i }).click();
  await page.waitForTimeout(500);

  const bytes = await convert(page);
  const pages = await textPerPage(bytes);
  results.blank = { count: pages.length, pages };
  await page.close();
}

// ======================= 10. pages from another PDF ======================
{
  const page = await open();
  await page.getByRole("button", { name: /^add pages$/i }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("menuitem", { name: /another pdf/i }).click(),
  ]);
  await chooser.setFiles(annexPath);
  await page.waitForTimeout(1500);

  const bytes = await convert(page);
  results.insert = await textPerPage(bytes);
  await page.close();
}

// ======================= 11. a clickable link ============================
{
  const page = await open();
  await page.getByRole("button", { name: "Link", exact: true }).click();

  const box = await stage(page);
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.54);
  await page.mouse.up();

  const url = page.getByLabel(/web address/i);
  await url.waitFor({ timeout: 10000 });
  await url.fill("https://example.com/terms");

  const bytes = await convert(page);
  /*
   * Read the annotation the way a VIEWER does, with pdf.js. A link that is
   * drawn but not registered as an annotation looks identical on screen and
   * does nothing when clicked, so a byte-length check would prove nothing -
   * and grepping the raw file for the address fails anyway, because object
   * streams are compressed.
   */
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes) });
  const parsed = await task.promise;
  const annotations = await (await parsed.getPage(1)).getAnnotations();
  const links = annotations.filter((a) => a.subtype === "Link");
  results.link = { links: links.length, url: links[0]?.url ?? null };
  await task.destroy();
  await page.close();
}

// ======================= 12. search ======================================
{
  const page = await open();
  await page.getByRole("button", { name: /^search$/i }).click();
  const field = page.getByRole("searchbox", { name: /^search$/i });
  await field.fill("ORIGINAL2");
  await field.press("Enter");
  await page.waitForTimeout(2500);

  results.search = {
    label: await page.getByText(/^\d+ of \d+$/).first().textContent(),
    // Searching jumps to the page the match is on.
    onPage: await page.getByText(/^Page 3 of 3$/).count(),
  };
  await page.close();
}

// ======================= 13. keyboard shortcuts ==========================
{
  const page = await open();
  await page.getByRole("button", { name: "Add text", exact: true }).click();
  const box = await stage(page);
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.4);
  await page.waitForTimeout(200);
  const added = await page.locator('[role="group"]').count();

  await page.keyboard.press("Control+z");
  await page.waitForTimeout(200);
  const afterUndo = await page.locator('[role="group"]').count();

  await page.keyboard.press("Control+Shift+z");
  await page.waitForTimeout(200);
  const afterRedo = await page.locator('[role="group"]').count();

  // Delete removes the selected item. Click it first to be sure of selection.
  await page.locator('[role="group"]').first().click();
  await page.keyboard.press("Delete");
  await page.waitForTimeout(200);

  results.keys = {
    added,
    afterUndo,
    afterRedo,
    afterDelete: await page.locator('[role="group"]').count(),
  };
  await page.close();
}

console.log("\n=== add text   ", JSON.stringify(results.text));
console.log("=== ink        ", JSON.stringify(results.ink));
console.log("=== drag       ", JSON.stringify(results.drag));
console.log("=== form+stamp ", JSON.stringify(results.both));
console.log("=== reorder    ", JSON.stringify(results.reorder));
console.log("=== undo       ", JSON.stringify(results.undo));
console.log("=== edit text  ", JSON.stringify(results.editText));
console.log("=== colours    ", JSON.stringify(results.colours));
console.log("=== blank page ", JSON.stringify(results.blank));
console.log("=== insert     ", JSON.stringify(results.insert));
console.log("=== link       ", JSON.stringify(results.link));
console.log("=== search     ", JSON.stringify(results.search));
console.log("=== shortcuts  ", JSON.stringify(results.keys));
console.log("=== page errors:", errors.length ? errors.join(" | ") : "(none)");

await browser.close();
server.close();

/* Colours are binned before counting, so near rather than exact. */
function nearHex(actual, expected, tolerance = 14) {
  if (typeof actual !== "string" || !/^#[0-9a-f]{6}$/i.test(actual)) return false;
  const channels = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return channels(actual).every(
    (value, index) => Math.abs(value - channels(expected)[index]) <= tolerance,
  );
}

const checks = {
  "text reached the page": /TYPED BY THE EDITOR/.test(results.text ?? ""),
  "original text survived": /ORIGINAL0/.test(results.text ?? ""),
  "one ink item was created": results.ink?.placed === 1,
  "ink grew the file": (results.ink?.grewBy ?? 0) > 0,
  "drag moved the item right": (results.drag?.movedX ?? 0) > 40,
  "drag moved the item down": (results.drag?.movedY ?? 0) > 20,
  "form field was written": results.both?.field === "Ravindu Dilhara",
  "stamp reached the page": /APPROVED/.test(results.both?.text ?? ""),
  "page two is now first": /ORIGINAL1/.test(results.reorder?.[0] ?? ""),
  "the marker travelled with it": /MARKER ON PAGE TWO/.test(results.reorder?.[0] ?? ""),
  "the marker is not on page one": !/MARKER/.test(results.reorder?.[1] ?? ""),
  "undo removed the item": results.undo?.afterUndo === results.undo?.added - 1,
  "redo put it back": results.undo?.afterRedo === results.undo?.added,
  "the document's own line was detected": results.editText?.detected === "ORIGINAL0",
  "the retyped wording reached the page": /RETYPED LINE/.test(results.editText?.page ?? ""),
  "the user was warned the original remains": results.editText?.warned === true,
  "the amber background was sampled": nearHex(results.colours?.background, "#fef3c7"),
  "the dark red ink was sampled": nearHex(results.colours?.text, "#b91c1c"),
  "a blank page was inserted": results.blank?.count === 4,
  "the blank page is actually blank": results.blank?.pages?.[1] === "",
  "the original pages survived the insert": results.blank?.pages?.[0] === "ORIGINAL0",
  "pages came in from the second PDF": /ANNEXA/.test(results.insert?.join(" ") ?? ""),
  "both of its pages came in": /ANNEXB/.test(results.insert?.join(" ") ?? ""),
  "the second PDF did not replace the first": /ORIGINAL0/.test(results.insert?.join(" ") ?? ""),
  "a link annotation was registered": results.link?.links === 1,
  "a viewer sees the right address": /example\.com\/terms/.test(results.link?.url ?? ""),
  "search found the match": results.search?.label === "1 of 1",
  "search jumped to its page": (results.search?.onPage ?? 0) > 0,
  "ctrl+z undid the edit": results.keys?.afterUndo === results.keys?.added - 1,
  "ctrl+shift+z redid it": results.keys?.afterRedo === results.keys?.added,
  "delete removed the selection": results.keys?.afterDelete === 0,
  "no page errors": errors.length === 0,
};

console.log("");
for (const [label, ok] of Object.entries(checks)) {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${label}`);
}

const pass = Object.values(checks).every(Boolean);
console.log(pass ? "\nPASS" : "\nFAIL");
process.exit(pass ? 0 : 1);
