import { describe, expect, it } from "vitest";
import {
  classifyFont,
  combineTransforms,
  groupIntoLines,
  runGeometry,
  sampleColours,
  type TextRun,
} from "@/lib/pdf/text-runs";

const VIEWPORT = { width: 400, height: 600, scale: 1 };

/** pdf.js's viewport transform for an unrotated page at scale 1. */
const UPRIGHT = [1, 0, 0, -1, 0, 600];

function close(a: number, b: number, tolerance = 1e-9) {
  expect(Math.abs(a - b)).toBeLessThan(tolerance);
}

describe("combineTransforms", () => {
  it("leaves a matrix alone when composed with the identity", () => {
    const m = [2, 0, 0, 3, 10, 20];
    expect(combineTransforms([1, 0, 0, 1, 0, 0], m)).toEqual(m);
    expect(combineTransforms(m, [1, 0, 0, 1, 0, 0])).toEqual(m);
  });

  it("flips text space into viewport space", () => {
    // A 12pt run at (50, 500) in PDF space, on a 600pt-tall page: the
    // viewport has y growing downward, so it lands 100 from the top.
    const tx = combineTransforms(UPRIGHT, [12, 0, 0, 12, 50, 500]);
    expect(tx[4]).toBe(50);
    expect(tx[5]).toBe(100);
    // The vertical scale is negated by the flip; its magnitude is the size.
    close(Math.hypot(tx[2] ?? 0, tx[3] ?? 0), 12);
  });

  it("composes translations in the right order", () => {
    const moved = combineTransforms([1, 0, 0, 1, 5, 7], [1, 0, 0, 1, 10, 20]);
    expect(moved.slice(4)).toEqual([15, 27]);
  });
});

describe("runGeometry", () => {
  const style = { ascent: 0.75, descent: -0.25 };
  const tx = combineTransforms(UPRIGHT, [12, 0, 0, 12, 40, 500]);

  it("puts the box around the baseline, not on it", () => {
    const run = runGeometry(tx, 80, style, VIEWPORT);
    expect(run).not.toBeNull();
    // Baseline is 100 from the top; the box starts an ascent above it.
    close(run!.y * VIEWPORT.height, 100 - 12 * 0.75);
    close(run!.height * VIEWPORT.height, 12);
    close(run!.x * VIEWPORT.width, 40);
    close(run!.width * VIEWPORT.width, 80);
  });

  it("reports the baseline as a fraction down the box", () => {
    const run = runGeometry(tx, 80, style, VIEWPORT);
    close(run!.baseline, 0.75);
  });

  /*
   * The round trip that matters: put the box back where it was, and the
   * baseline has to land on the same device pixel it started on. A
   * replacement set even a point off reads as obviously pasted on.
   */
  it("round-trips the baseline back to its original position", () => {
    const run = runGeometry(tx, 80, style, VIEWPORT);
    const baselineY = (run!.y + run!.height * run!.baseline) * VIEWPORT.height;
    close(baselineY, 100);
  });

  it("reports the size in points, independent of the viewport scale", () => {
    const scaled = combineTransforms([2, 0, 0, -2, 0, 1200], [12, 0, 0, 12, 40, 500]);
    const run = runGeometry(scaled, 80, style, { width: 800, height: 1200, scale: 2 });
    close(run!.size, 12);
  });

  it("uses pdf.js's own fallback metrics for a font that reports none", () => {
    const run = runGeometry(tx, 80, undefined, VIEWPORT);
    close(run!.baseline, 0.75);
  });

  it.each([
    ["rotated text", combineTransforms(UPRIGHT, [0, 12, -12, 0, 40, 500]), 80],
    ["zero width", tx, 0],
    ["a degenerate matrix", [1, 0, 0, 0, 0, 0], 80],
  ])("declines %s rather than boxing it wrongly", (_label, matrix, width) => {
    expect(runGeometry(matrix, width, style, VIEWPORT)).toBeNull();
  });

  it("declines a viewport that has not been measured", () => {
    expect(runGeometry(tx, 80, style, { width: 0, height: 0, scale: 1 })).toBeNull();
  });
});

describe("classifyFont", () => {
  it.each([
    ["ABCDEF+Arial-BoldMT", "sans-serif", "helvetica", true, false],
    ["ABCDEF+TimesNewRomanPSMT", "serif", "times", false, false],
    ["XYZQRS+CourierNewPS-ItalicMT", "monospace", "courier", false, true],
    ["ABCDEF+Georgia-BoldItalic", "serif", "times", true, true],
    ["ABCDEF+Helvetica", "sans-serif", "helvetica", false, false],
  ])("reads %s", (name, family, font, bold, italic) => {
    expect(classifyFont(family, name)).toEqual({ font, bold, italic });
  });

  it("strips the six-letter subset prefix before matching", () => {
    // "BOLDXY+" would otherwise make every font in the document bold.
    expect(classifyFont("sans-serif", "BOLDXY+Arial").bold).toBe(false);
  });

  it("falls back to Helvetica when nothing is known", () => {
    expect(classifyFont(undefined, undefined)).toEqual({
      font: "helvetica",
      bold: false,
      italic: false,
    });
  });

  it("trusts an explicit sans-serif family over a serif-looking name", () => {
    expect(classifyFont("sans-serif", "ABCDEF+BookmanSans").font).toBe("helvetica");
  });
});

/* ------------------------------------------------------------------ */

function run(partial: Partial<TextRun> & { id: string }): TextRun {
  return {
    x: 0,
    y: 0.1,
    width: 0.1,
    height: 0.02,
    text: "x",
    size: 12,
    font: "helvetica",
    bold: false,
    italic: false,
    baseline: 0.75,
    ...partial,
  };
}

describe("groupIntoLines", () => {
  it("joins fragments of one line back into a sentence", () => {
    const lines = groupIntoLines([
      run({ id: "a", x: 0.1, width: 0.1, text: "Hello" }),
      run({ id: "b", x: 0.2, width: 0.1, text: "world" }),
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.text).toBe("Helloworld");
  });

  it("inserts a space across a visible gap", () => {
    const lines = groupIntoLines([
      run({ id: "a", x: 0.1, width: 0.1, text: "Hello" }),
      run({ id: "b", x: 0.21, width: 0.1, text: "world" }),
    ]);
    expect(lines[0]?.text).toBe("Hello world");
  });

  it("does not double a space the document already has", () => {
    const lines = groupIntoLines([
      run({ id: "a", x: 0.1, width: 0.1, text: "Hello " }),
      run({ id: "b", x: 0.21, width: 0.1, text: "world" }),
    ]);
    expect(lines[0]?.text).toBe("Hello world");
  });

  it("keeps separate lines separate", () => {
    const lines = groupIntoLines([
      run({ id: "a", y: 0.1, text: "first" }),
      run({ id: "b", y: 0.3, text: "second" }),
    ]);
    expect(lines.map((line) => line.text)).toEqual(["first", "second"]);
  });

  it("does not bridge a column gap", () => {
    const lines = groupIntoLines([
      run({ id: "a", x: 0.05, width: 0.1, text: "left" }),
      run({ id: "b", x: 0.7, width: 0.1, text: "right" }),
    ]);
    expect(lines).toHaveLength(2);
  });

  /*
   * A bold word mid-sentence stays its own chunk. A replacement can carry
   * only ONE weight, so flattening the sentence would quietly un-bold it.
   */
  it("keeps a bold fragment apart from the plain text around it", () => {
    const lines = groupIntoLines([
      run({ id: "a", x: 0.1, width: 0.1, text: "the " }),
      run({ id: "b", x: 0.2, width: 0.08, text: "very", bold: true }),
      run({ id: "c", x: 0.28, width: 0.1, text: " end" }),
    ]);
    expect(lines.map((line) => line.text)).toEqual(["the ", "very", " end"]);
  });

  it("keeps fragments of different sizes apart", () => {
    const lines = groupIntoLines([
      run({ id: "a", x: 0.1, width: 0.1, size: 12 }),
      run({ id: "b", x: 0.2, width: 0.1, size: 24 }),
    ]);
    expect(lines).toHaveLength(2);
  });

  it("preserves the baseline when a merge grows the box upward", () => {
    const merged = groupIntoLines([
      run({ id: "a", x: 0.1, width: 0.1, y: 0.1, height: 0.02, baseline: 0.75 }),
      // A taller fragment on the same baseline: its box starts higher up.
      run({ id: "b", x: 0.2, width: 0.1, y: 0.095, height: 0.025, baseline: 0.8 }),
    ]);

    expect(merged).toHaveLength(1);
    const line = merged[0]!;
    const baselineY = line.y + line.height * line.baseline;
    // Unchanged from the first fragment's: 0.1 + 0.02 * 0.75.
    close(baselineY, 0.115, 1e-6);
  });

  it("drops runs that are only whitespace", () => {
    expect(groupIntoLines([run({ id: "a", text: "   " })])).toEqual([]);
  });

  /*
   * The receipt bug. pdf.js emits a synthetic " " item for the gap between a
   * table's two columns - one space character, but a box as wide as the gap.
   * Merging through it produced "Date paid September 30, 2026" in a single
   * box, and retyping that drew the value hard against its label.
   *
   * The geometry here is what pdf.js actually reported for an 8pt two-column
   * row on A4, captured rather than invented.
   */
  it("does not let a whitespace run glue two columns together", () => {
    const row = { y: 0.0945, height: 0.0088, baseline: 0.75, size: 8 };
    const lines = groupIntoLines([
      run({ ...row, id: "label", x: 0.121, width: 0.0605, text: "Date paid" }),
      run({ ...row, id: "gap", x: 0.1814, width: 0.0873, text: " " }),
      run({ ...row, id: "value", x: 0.2688, width: 0.1218, text: "September 30, 2026" }),
    ]);

    expect(lines.map((line) => line.text)).toEqual(["Date paid", "September 30, 2026"]);
    // The value keeps its own column position, so a replacement lands there.
    close(lines[1]!.x, 0.2688, 1e-9);
  });

  it("still joins words a narrow whitespace run separates", () => {
    const row = { y: 0.0945, height: 0.01, baseline: 0.75, size: 8 };
    const lines = groupIntoLines([
      run({ ...row, id: "a", x: 0.1, width: 0.05, text: "Amount" }),
      run({ ...row, id: "gap", x: 0.15, width: 0.004, text: " " }),
      run({ ...row, id: "b", x: 0.154, width: 0.03, text: "paid" }),
    ]);
    expect(lines.map((line) => line.text)).toEqual(["Amount paid"]);
  });

  it("returns nothing for a page with no text layer", () => {
    expect(groupIntoLines([])).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */

/** `count` pixels of one opaque colour. */
function pixels(...runs: [string, number][]): number[] {
  const out: number[] = [];
  for (const [hex, count] of runs) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    for (let i = 0; i < count; i += 1) out.push(r, g, b, 255);
  }
  return out;
}

/**
 * Colours are binned to 5 bits a channel before counting, so what comes back
 * is the bin's centre rather than the exact pixel. Asserting an exact hex
 * here would be asserting the bin width, which is an implementation detail.
 */
function near(actual: string, expected: string, tolerance = 9) {
  const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const [ar, ag, ab] = channels(actual);
  const [er, eg, eb] = channels(expected);
  expect(Math.abs(ar! - er!), `${actual} vs ${expected} (red)`).toBeLessThanOrEqual(tolerance);
  expect(Math.abs(ag! - eg!), `${actual} vs ${expected} (green)`).toBeLessThanOrEqual(tolerance);
  expect(Math.abs(ab! - eb!), `${actual} vs ${expected} (blue)`).toBeLessThanOrEqual(tolerance);
}

describe("sampleColours", () => {
  it("reads black ink on white paper", () => {
    const { text, background } = sampleColours(
      pixels(["#ffffff", 900], ["#000000", 100]),
    );
    expect(background).toBe("#ffffff");
    expect(text).toBe("#000000");
  });

  it("reads white ink on a dark banner", () => {
    const { text, background } = sampleColours(
      pixels(["#1e293b", 900], ["#ffffff", 100]),
    );
    expect(text).toBe("#ffffff");
    near(background, "#1e293b");
  });

  it("finds coloured ink on tinted paper", () => {
    const { text, background } = sampleColours(
      pixels(["#fef9c3", 800], ["#dc2626", 200]),
    );
    near(background, "#fef9c3");
    near(text, "#dc2626");
  });

  /*
   * Anti-aliased glyph edges are a thin halo of in-between colours. Picking
   * the single most extreme pixel would land on one of those; the ink has to
   * clear a share threshold to count.
   */
  it("ignores a handful of anti-aliasing outliers", () => {
    const { text } = sampleColours(
      pixels(["#ffffff", 900], ["#333333", 95], ["#ff0000", 2]),
    );
    expect(text.startsWith("#ff00")).toBe(false);
  });

  it("falls back to black on an empty-looking run", () => {
    expect(sampleColours(pixels(["#ffffff", 100]))).toEqual({
      text: "#000000",
      background: "#ffffff",
    });
  });

  it("falls back to white ink when the run is solidly dark", () => {
    expect(sampleColours(pixels(["#000000", 100])).text).toBe("#ffffff");
  });

  it("skips fully transparent pixels rather than counting them as paper", () => {
    const transparent = [0, 0, 0, 0, 0, 0, 0, 0];
    const { background } = sampleColours([
      ...transparent,
      ...pixels(["#ffffff", 50], ["#000000", 10]),
    ]);
    expect(background).toBe("#ffffff");
  });

  it("returns a readable default for no pixels at all", () => {
    expect(sampleColours([])).toEqual({ text: "#000000", background: "#ffffff" });
  });
});

/* ------------------------------------------------------------------ */

/**
 * The same case again, but through real pdf.js rather than captured numbers.
 *
 * The unit test above asserts the fix; this one asserts the premise - that
 * pdf.js really does hand back a one-space item spanning a whole column gap.
 * If a future version stops doing that, or starts doing something else, this
 * is what says so.
 */
describe("a two-column row, end to end", () => {
  it("reads as two editable boxes, not one collapsed line", async () => {
    const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
    const doc = await PDFDocument.create();
    const page = doc.addPage([595.28, 841.89]);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    page.drawText("Date paid", { x: 72, y: 760, size: 8, font, color: rgb(0, 0, 0) });
    page.drawText("September 30, 2026", { x: 160, y: 760, size: 8, font, color: rgb(0, 0, 0) });

    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({ data: new Uint8Array(await doc.save()) });
    const loaded = await task.promise;
    const proxy = await loaded.getPage(1);
    const viewport = proxy.getViewport({ scale: 1 });
    const content = await proxy.getTextContent();

    const scanned: TextRun[] = [];
    for (const [index, item] of content.items.entries()) {
      if (!("str" in item) || item.str.length === 0) continue;
      const style = content.styles[item.fontName] as
        | { fontFamily?: string; ascent?: number; descent?: number }
        | undefined;
      const geometry = runGeometry(
        combineTransforms(viewport.transform, item.transform),
        item.width,
        style,
        { width: viewport.width, height: viewport.height, scale: 1 },
      );
      if (!geometry) continue;
      scanned.push({
        id: `run-${index}`,
        text: item.str,
        ...geometry,
        ...classifyFont(style?.fontFamily, undefined),
      });
    }
    await task.destroy();

    // The premise: a space-only item wider than either word around it.
    const carrier = scanned.find((item) => item.text.trim().length === 0);
    expect(carrier, "pdf.js no longer emits a gap item").toBeDefined();
    expect(carrier!.width).toBeGreaterThan(0.05);

    expect(groupIntoLines(scanned).map((line) => line.text)).toEqual([
      "Date paid",
      "September 30, 2026",
    ]);
  });
});
