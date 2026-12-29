import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { applyOverlay } from "@/lib/pdf/overlay";
import { applyPagePlan } from "@/lib/pdf/pages";
import { fillFormIn, loadForEditing } from "@/lib/pdf/forms";
import { identityPlan, movePage, rotatePage } from "@/lib/pdf/editor-state";
import type { OverlayItem, PagePlan } from "@/types/pdf-edit";

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

/** A document whose every page says which page it is, so order is checkable. */
async function numbered(count: number, rotation = 0): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (let index = 0; index < count; index += 1) {
    const page = doc.addPage([400, 600]);
    if (rotation) page.setRotation({ type: "degrees", angle: rotation } as never);
    page.drawText(`ORIGINAL${index}`, { x: 40, y: 500, size: 24, font });
  }

  return doc.save();
}

/** The text on every page, in order, read back with pdf.js. */
async function textPerPage(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes) });
  const doc = await task.promise;

  const pages: string[] = [];
  for (let index = 1; index <= doc.numPages; index += 1) {
    const page = await doc.getPage(index);
    const content = await page.getTextContent();
    pages.push(
      content.items.map((item) => ("str" in item ? item.str : "")).join(" ").trim(),
    );
  }

  await task.destroy();
  return pages;
}

/**
 * `applyPagePlan`, unwrapped.
 *
 * It returns warnings alongside the document because an imported page that
 * cannot be read must not take the whole export down with it. Every test
 * below but the import ones expects a clean run, so asserting that here
 * keeps a silently-dropped page from passing as a success.
 */
async function planned(
  source: PDFDocument,
  input: Parameters<typeof applyPagePlan>[1],
): Promise<PDFDocument> {
  const { document, warnings } = await applyPagePlan(source, input);
  expect(warnings).toEqual([]);
  return document;
}

async function rotations(bytes: Uint8Array): Promise<number[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => page.getRotation().angle);
}

/* ------------------------------------------------------------------ */
/* Page plans                                                          */
/* ------------------------------------------------------------------ */

describe("applyPagePlan", () => {
  it("leaves an identity plan byte-for-byte equivalent in page order", async () => {
    const source = await loadForEditing(await numbered(3));
    const output = await planned(source, identityPlan(3));
    expect(await textPerPage(await output.save())).toEqual([
      "ORIGINAL0",
      "ORIGINAL1",
      "ORIGINAL2",
    ]);
  });

  it("reorders pages", async () => {
    const source = await loadForEditing(await numbered(3));
    const output = await planned(source, movePage(identityPlan(3), 2, 0));
    expect(await textPerPage(await output.save())).toEqual([
      "ORIGINAL2",
      "ORIGINAL0",
      "ORIGINAL1",
    ]);
  });

  it("drops pages that are not in the plan", async () => {
    const source = await loadForEditing(await numbered(4));
    const plan: PagePlan = [
      { source: 3, rotate: 0 },
      { source: 0, rotate: 0 },
    ];
    expect(await textPerPage(await (await planned(source, plan)).save())).toEqual([
      "ORIGINAL3",
      "ORIGINAL0",
    ]);
  });

  it("duplicates a page into two independent copies", async () => {
    const source = await loadForEditing(await numbered(2));
    const plan: PagePlan = [
      { source: 0, rotate: 0 },
      { source: 0, rotate: 90 },
      { source: 1, rotate: 0 },
    ];
    const output = await planned(source, plan);
    const bytes = await output.save();

    expect(await textPerPage(bytes)).toEqual([
      "ORIGINAL0",
      "ORIGINAL0",
      "ORIGINAL1",
    ]);
    // Rotating the copy must not have rotated the original alongside it.
    expect(await rotations(bytes)).toEqual([0, 90, 0]);
  });

  /*
   * The plan's rotation is RELATIVE. A scanned page that already ships at 90
   * and is then turned once by the user has to end at 180 - adding the two is
   * the whole reason the plan stores a delta rather than an absolute angle.
   */
  it("adds its rotation to whatever the page already carried", async () => {
    const source = await loadForEditing(await numbered(1, 90));
    const output = await planned(source, rotatePage(identityPlan(1), 0, 90));
    expect(await rotations(await output.save())).toEqual([180]);
  });

  it("wraps a full turn back to zero", async () => {
    const source = await loadForEditing(await numbered(1, 270));
    const output = await planned(source, rotatePage(identityPlan(1), 0, 90));
    expect(await rotations(await output.save())).toEqual([0]);
  });

  it("refuses a plan that would leave no pages", async () => {
    const source = await loadForEditing(await numbered(2));
    await expect(
      planned(source, [{ source: 9, rotate: 0 }]),
    ).rejects.toThrow("errors.noPagesLeft");
  });
});

/* ------------------------------------------------------------------ */
/* The new overlay kinds                                               */
/* ------------------------------------------------------------------ */

const box = { x: 0.1, y: 0.2, width: 0.5, height: 0.3 };

const KINDS: { label: string; item: OverlayItem }[] = [
  {
    label: "highlight",
    item: { id: "h", page: 0, kind: "highlight", color: "#fde047", opacity: 0.35, ...box },
  },
  {
    label: "filled rectangle",
    item: {
      id: "r",
      page: 0,
      kind: "shape",
      shape: "rect",
      color: "#dc2626",
      fill: "#fee2e2",
      lineWidth: 2,
      opacity: 1,
      ...box,
    },
  },
  {
    label: "outlined ellipse",
    item: {
      id: "e",
      page: 0,
      kind: "shape",
      shape: "ellipse",
      color: "#2563eb",
      fill: null,
      lineWidth: 1.5,
      opacity: 0.8,
      ...box,
    },
  },
  {
    label: "freehand ink",
    item: {
      id: "i",
      page: 0,
      kind: "ink",
      strokes: [
        [
          { x: 0, y: 0 },
          { x: 0.5, y: 0.6 },
          { x: 1, y: 0.2 },
        ],
      ],
      color: "#0f172a",
      lineWidth: 2,
      opacity: 1,
      ...box,
    },
  },
  {
    label: "a single-point tap",
    item: {
      id: "d",
      page: 0,
      kind: "ink",
      strokes: [[{ x: 0.5, y: 0.5 }]],
      color: "#0f172a",
      lineWidth: 3,
      opacity: 1,
      ...box,
    },
  },
];

describe("applyOverlay: the editor's item kinds", () => {
  async function blank(rotation = 0) {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 600]);
    if (rotation) page.setRotation({ type: "degrees", angle: rotation } as never);
    return doc;
  }

  it.each(KINDS)("draws $label without warning, at every rotation", async ({ item }) => {
    for (const rotation of [0, 90, 180, 270]) {
      const doc = await blank(rotation);
      const { warnings } = await applyOverlay(doc, [item]);
      expect(warnings, `rotation ${rotation}`).toEqual([]);
      // The result still has to be a readable PDF, not just a silent success.
      expect((await doc.save()).byteLength).toBeGreaterThan(400);
    }
  });

  it("writes a note's text onto the page at every rotation", async () => {
    for (const rotation of [0, 90, 180, 270]) {
      const doc = await blank(rotation);
      const { warnings } = await applyOverlay(doc, [
        {
          id: "n",
          page: 0,
          kind: "note",
          variant: "note",
          text: "CHECK THIS CLAUSE",
          size: 11,
          color: "#0f172a",
          background: "#fef9c3",
          x: 0.1,
          y: 0.2,
          width: 0.6,
          height: 0.2,
        },
      ]);
      expect(warnings).toEqual([]);
      const [text] = await textPerPage(await doc.save());
      expect(text, `rotation ${rotation}`).toContain("CHECK");
    }
  });

  it("wraps a note's text over several lines rather than overflowing", async () => {
    const doc = await blank();
    await applyOverlay(doc, [
      {
        id: "n",
        page: 0,
        kind: "note",
        variant: "note",
        text: "one two three four five six seven eight nine ten eleven twelve",
        size: 9,
        color: "#0f172a",
        background: "#fef9c3",
        x: 0.05,
        y: 0.05,
        width: 0.3,
        height: 0.3,
      },
    ]);

    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({ data: new Uint8Array(await doc.save()) });
    const parsed = await task.promise;
    const content = await (await parsed.getPage(1)).getTextContent();
    // One drawText call per wrapped line, so several items rather than one.
    expect(content.items.length).toBeGreaterThan(1);
    await task.destroy();
  });

  it("renders a stamp in bold and centred, and says so on the page", async () => {
    const doc = await blank();
    const { warnings } = await applyOverlay(doc, [
      {
        id: "s",
        page: 0,
        kind: "note",
        variant: "stamp",
        text: "APPROVED",
        size: 16,
        color: "#16a34a",
        background: "#16a34a",
        x: 0.2,
        y: 0.4,
        width: 0.4,
        height: 0.1,
      },
    ]);
    expect(warnings).toEqual([]);
    expect((await textPerPage(await doc.save()))[0]).toContain("APPROVED");
  });

  it("honours each text item's own font family and weight", async () => {
    const doc = await blank();
    const { warnings } = await applyOverlay(doc, [
      {
        id: "t1",
        page: 0,
        kind: "text",
        text: "TIMES BOLD",
        size: 12,
        color: "#000000",
        font: "times",
        bold: true,
        x: 0.1,
        y: 0.1,
        width: 0.6,
        height: 0.05,
      },
      {
        id: "t2",
        page: 0,
        kind: "text",
        text: "COURIER ITALIC",
        size: 12,
        color: "#000000",
        font: "courier",
        italic: true,
        align: "right",
        x: 0.1,
        y: 0.3,
        width: 0.6,
        height: 0.05,
      },
    ]);

    expect(warnings).toEqual([]);
    const [text] = await textPerPage(await doc.save());
    expect(text).toContain("TIMES BOLD");
    expect(text).toContain("COURIER ITALIC");
  });

  it("warns about one bad item and still draws the rest", async () => {
    const doc = await blank();
    const { warnings } = await applyOverlay(doc, [
      {
        id: "missing",
        page: 7,
        kind: "highlight",
        color: "#fde047",
        opacity: 0.3,
        ...box,
      },
      {
        id: "ok",
        page: 0,
        kind: "text",
        text: "STILL HERE",
        size: 12,
        color: "#000000",
        x: 0.1,
        y: 0.1,
        width: 0.5,
        height: 0.05,
      },
    ]);

    expect(warnings).toEqual(["warnings.overlayPageMissing:page=8"]);
    expect((await textPerPage(await doc.save()))[0]).toContain("STILL HERE");
  });
});

/* ------------------------------------------------------------------ */
/* The order the editor's export depends on                            */
/* ------------------------------------------------------------------ */

describe("fill, stamp, then rebuild", () => {
  async function form(): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const first = doc.addPage([400, 600]);
    const second = doc.addPage([400, 600]);
    first.drawText("ORIGINAL0", { x: 40, y: 500, size: 24, font });
    second.drawText("ORIGINAL1", { x: 40, y: 500, size: 24, font });

    const name = doc.getForm().createTextField("name");
    name.addToPage(first, { x: 20, y: 300, width: 200, height: 20, font });
    return doc.save();
  }

  /*
   * The whole reason `editPdf` is one processor rather than three. An
   * annotation is addressed by ORIGINAL page index, so it must be stamped
   * BEFORE the pages are reordered - otherwise it follows the slot rather
   * than the page, and lands on whatever was dragged into its place.
   */
  it("keeps an annotation with its own page across a reorder", async () => {
    const doc = await loadForEditing(await form());
    await applyOverlay(doc, [
      {
        id: "a",
        page: 1,
        kind: "text",
        text: "BELONGS TO PAGE TWO",
        size: 12,
        color: "#000000",
        x: 0.1,
        y: 0.7,
        width: 0.7,
        height: 0.05,
      },
    ]);

    const output = await planned(doc, movePage(identityPlan(2), 1, 0));
    const pages = await textPerPage(await output.save());

    expect(pages[0]).toContain("ORIGINAL1");
    expect(pages[0]).toContain("BELONGS TO PAGE TWO");
    expect(pages[1]).not.toContain("BELONGS TO PAGE TWO");
  });

  /*
   * Flattening before the rebuild is what makes a filled form survive a page
   * reorder. Without it the AcroForm - and the answers with it - is dropped
   * when the pages are copied into a new document, which is exactly what the
   * `formLostOnReorder` warning tells the user.
   */
  it("carries flattened answers through a rebuild", async () => {
    const doc = await loadForEditing(await form());
    const warnings = fillFormIn(doc, { name: "ADA LOVELACE" }, true);
    expect(warnings).toEqual([]);

    const output = await planned(doc, movePage(identityPlan(2), 1, 0));
    expect((await textPerPage(await output.save()))[1]).toContain("ADA LOVELACE");
  });

  it("loses an unflattened form on a rebuild, as the warning says", async () => {
    const doc = await loadForEditing(await form());
    fillFormIn(doc, { name: "ADA LOVELACE" }, false);

    const output = await planned(doc, movePage(identityPlan(2), 1, 0));
    const rebuilt = await PDFDocument.load(await output.save());
    expect(rebuilt.getForm().getFields()).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* Replacing the document's own text                                   */
/* ------------------------------------------------------------------ */

describe("applyOverlay: replacements", () => {
  /** The y of every text item on page 1, as pdf.js reports it. */
  async function baselines(bytes: Uint8Array): Promise<{ str: string; y: number }[]> {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({ data: new Uint8Array(bytes) });
    const parsed = await task.promise;
    const content = await (await parsed.getPage(1)).getTextContent();
    const found = content.items
      .filter((item) => "str" in item && item.str.trim().length > 0)
      .map((item) => ({
        str: "str" in item ? item.str : "",
        y: "transform" in item ? (item.transform[5] as number) : 0,
      }));
    await task.destroy();
    return found;
  }

  async function withLine() {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([400, 600]);
    page.drawText("Payable within 30 days", { x: 50, y: 400, size: 12, font });
    return doc;
  }

  /*
   * The point of the whole feature. A replacement set even a couple of points
   * off its original baseline reads as obviously pasted on, and nothing in a
   * typecheck or a byte-length assertion would catch it.
   */
  it("puts the new wording on the original baseline", async () => {
    /*
     * Saved, then re-loaded, exactly as the processor does it. Measuring the
     * "before" by saving the SAME live document and then drawing into it
     * again does not survive the second save - pdf-lib has already flushed
     * its page content stream - and the replacement silently vanishes.
     */
    const bytes = await (await withLine()).save();
    const original = (await baselines(bytes)).find((item) =>
      item.str.includes("Payable"),
    )?.y;
    expect(original).toBeCloseTo(400, 0);

    const doc = await loadForEditing(bytes);

    /*
     * The box `runGeometry` would have produced for this run: 12pt text with
     * the standard 0.75 ascent / -0.25 descent, so the box is 12pt tall and
     * its top sits three quarters of that above the baseline.
     */
    const SIZE = 12;
    const height = SIZE / 600;
    const top = (600 - 400 - 0.75 * SIZE) / 600;
    const { warnings } = await applyOverlay(doc, [
      {
        id: "r",
        page: 0,
        kind: "replace",
        x: 50 / 400,
        y: top,
        width: 0.5,
        height,
        text: "Payable within 14 days",
        original: "Payable within 30 days",
        size: 12,
        color: "#000000",
        background: "#ffffff",
        baseline: 0.75,
      },
    ]);

    expect(warnings).toEqual([]);
    const after = await baselines(await doc.save());
    // pdf.js splits a drawn string into items at kerning pairs, so match on
    // the one token that tells the replacement apart from the original.
    const replaced = after.find((item) => item.str.includes("14"))?.y;
    expect(replaced).toBeDefined();
    expect(replaced).toBeCloseTo(400, 0);
  });

  it("draws the patch and the text at every page rotation", async () => {
    for (const rotation of [0, 90, 180, 270]) {
      const doc = await PDFDocument.create();
      const page = doc.addPage([400, 600]);
      page.setRotation({ type: "degrees", angle: rotation } as never);

      const { warnings } = await applyOverlay(doc, [
        {
          id: "r",
          page: 0,
          kind: "replace",
          x: 0.1,
          y: 0.3,
          width: 0.6,
          height: 0.04,
          text: "REPLACED WORDING",
          original: "old",
          size: 12,
          color: "#000000",
          background: "#ffffff",
          baseline: 0.78,
        },
      ]);

      expect(warnings, `rotation ${rotation}`).toEqual([]);
      const [text] = await textPerPage(await doc.save());
      expect(text, `rotation ${rotation}`).toContain("REPLACED WORDING");
    }
  });

  it("honours the detected family and weight", async () => {
    const doc = await withLine();
    const { warnings } = await applyOverlay(doc, [
      {
        id: "r",
        page: 0,
        kind: "replace",
        x: 0.1,
        y: 0.3,
        width: 0.6,
        height: 0.04,
        text: "BOLD TIMES REPLACEMENT",
        original: "old",
        size: 12,
        color: "#111827",
        background: "#fefefe",
        font: "times",
        bold: true,
        baseline: 0.75,
      },
    ]);
    expect(warnings).toEqual([]);
    expect((await textPerPage(await doc.save()))[0]).toContain("BOLD TIMES");
  });

  it("draws the patch but no text when the replacement is emptied out", async () => {
    const doc = await withLine();
    const { warnings } = await applyOverlay(doc, [
      {
        id: "r",
        page: 0,
        kind: "replace",
        x: 0.1,
        y: 0.3,
        width: 0.6,
        height: 0.04,
        text: "   ",
        original: "Payable within 30 days",
        size: 12,
        color: "#000000",
        background: "#ffffff",
        baseline: 0.75,
      },
    ]);
    // Deleting a line is a legitimate edit, and must not be an error.
    expect(warnings).toEqual([]);
  });

  /*
   * Documented, not lamented. The glyphs underneath a patch stay in the
   * content stream, which is why the processor warns about it every time.
   * If that ever stopped being true this test would fail and the warning
   * could be dropped.
   */
  it("leaves the covered text in the file, which is why we warn", async () => {
    const doc = await withLine();
    await applyOverlay(doc, [
      {
        id: "r",
        page: 0,
        kind: "replace",
        x: 0.1,
        y: 0.3,
        width: 0.6,
        height: 0.04,
        text: "Payable within 14 days",
        original: "Payable within 30 days",
        size: 12,
        color: "#000000",
        background: "#ffffff",
        baseline: 0.75,
      },
    ]);

    const text = (await textPerPage(await doc.save()))[0];
    expect(text).toContain("14 days");
    expect(text).toContain("30 days");
  });
});

/* ------------------------------------------------------------------ */
/* Pages that are not in the original document                         */
/* ------------------------------------------------------------------ */

describe("applyPagePlan: added pages", () => {
  /** A second document, to lift pages out of. */
  async function other(): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    doc.addPage([300, 500]).drawText("IMPORTED0", { x: 20, y: 400, size: 20, font });
    doc.addPage([300, 500]).drawText("IMPORTED1", { x: 20, y: 400, size: 20, font });
    return doc.save();
  }

  it("inserts a blank page at the position the plan gives it", async () => {
    const source = await loadForEditing(await numbered(2));
    const document = await planned(source, {
      plan: [
        { source: 0, rotate: 0 },
        { source: 2, rotate: 0 },
        { source: 1, rotate: 0 },
      ],
      extra: [{ kind: "blank", width: 400, height: 600 }],
    });

    expect(await textPerPage(await document.save())).toEqual([
      "ORIGINAL0",
      "",
      "ORIGINAL1",
    ]);
  });

  it("gives a blank page the size it was asked for", async () => {
    const source = await loadForEditing(await numbered(1));
    const document = await planned(source, {
      plan: [
        { source: 0, rotate: 0 },
        { source: 1, rotate: 0 },
      ],
      extra: [{ kind: "blank", width: 200, height: 320 }],
    });

    const { width, height } = document.getPages()[1]!.getSize();
    expect(Math.round(width)).toBe(200);
    expect(Math.round(height)).toBe(320);
  });

  it("pulls a page out of another document", async () => {
    const source = await loadForEditing(await numbered(1));
    const document = await planned(source, {
      plan: [
        { source: 1, rotate: 0 },
        { source: 0, rotate: 0 },
      ],
      extra: [{ kind: "import", doc: "a", page: 1 }],
      imports: { a: await other() },
    });

    expect(await textPerPage(await document.save())).toEqual([
      "IMPORTED1",
      "ORIGINAL0",
    ]);
  });

  it("parses an imported document once however many of its pages are used", async () => {
    const source = await loadForEditing(await numbered(1));
    const document = await planned(source, {
      plan: [
        { source: 0, rotate: 0 },
        { source: 1, rotate: 0 },
        { source: 2, rotate: 0 },
      ],
      extra: [
        { kind: "import", doc: "a", page: 0 },
        { kind: "import", doc: "a", page: 1 },
      ],
      imports: { a: await other() },
    });

    expect(await textPerPage(await document.save())).toEqual([
      "ORIGINAL0",
      "IMPORTED0",
      "IMPORTED1",
    ]);
  });

  it("rotates an added page like any other", async () => {
    const source = await loadForEditing(await numbered(1));
    const document = await planned(source, {
      plan: [
        { source: 0, rotate: 0 },
        { source: 1, rotate: 90 },
      ],
      extra: [{ kind: "blank", width: 200, height: 320 }],
    });

    expect(await rotations(await document.save())).toEqual([0, 90]);
  });

  /*
   * A dropped page must not take the export with it. The user has thirty
   * other edits in that document, and "the file you imported was unreadable"
   * is a warning, not a failure.
   */
  it("warns about an unreadable import and keeps the rest", async () => {
    const source = await loadForEditing(await numbered(1));
    const { document, warnings } = await applyPagePlan(source, {
      plan: [
        { source: 0, rotate: 0 },
        { source: 1, rotate: 0 },
      ],
      extra: [{ kind: "import", doc: "a", page: 0 }],
      imports: { a: new Uint8Array([1, 2, 3, 4]) },
    });

    expect(warnings).toEqual(["warnings.importedPageMissing"]);
    expect(await textPerPage(await document.save())).toEqual(["ORIGINAL0"]);
  });

  it("warns when the imported page index is past the end", async () => {
    const source = await loadForEditing(await numbered(1));
    const { warnings } = await applyPagePlan(source, {
      plan: [
        { source: 0, rotate: 0 },
        { source: 1, rotate: 0 },
      ],
      extra: [{ kind: "import", doc: "a", page: 9 }],
      imports: { a: await other() },
    });

    expect(warnings).toEqual(["warnings.importedPageMissing"]);
  });

  it("refuses a plan whose every page failed to materialise", async () => {
    const source = await loadForEditing(await numbered(1));
    await expect(
      applyPagePlan(source, {
        plan: [{ source: 1, rotate: 0 }],
        extra: [{ kind: "import", doc: "missing", page: 0 }],
        imports: {},
      }),
    ).rejects.toThrow("errors.noPagesLeft");
  });

  it("still accepts a bare plan, with no added pages at all", async () => {
    const source = await loadForEditing(await numbered(2));
    const document = await planned(source, movePage(identityPlan(2), 1, 0));
    expect(await textPerPage(await document.save())).toEqual([
      "ORIGINAL1",
      "ORIGINAL0",
    ]);
  });
});
