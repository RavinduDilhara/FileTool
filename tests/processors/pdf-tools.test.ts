import { describe, expect, it, vi } from "vitest";
import { PDFDocument, degrees } from "pdf-lib";
import splitPdf from "@/lib/processors/pdf/split";
import rotatePdf from "@/lib/processors/pdf/rotate";
import deletePdfPages from "@/lib/processors/pdf/delete-pages";
import extractPdfPages from "@/lib/processors/pdf/extract-pages";
import imageToPdf from "@/lib/processors/pdf/image-to-pdf";

async function makePdf(pageCount: number, name = "doc.pdf"): Promise<File> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) doc.addPage([200, 300]);
  const bytes = await doc.save();
  return new File([bytes as BlobPart], name, { type: "application/pdf" });
}

const ctx = (signal = new AbortController().signal) => ({
  onProgress: vi.fn(),
  signal,
});

describe("splitPdf", () => {
  it("emits one file per page in everyPage mode", async () => {
    const result = await splitPdf.run(
      { files: [await makePdf(3)], options: { mode: "everyPage", pages: "all" } },
      ctx(),
    );

    expect(result.files).toHaveLength(3);
    expect(result.files.map((f) => f.name)).toEqual([
      "doc-1.pdf",
      "doc-2.pdf",
      "doc-3.pdf",
    ]);
    const first = await PDFDocument.load(result.files[0]!.data);
    expect(first.getPageCount()).toBe(1);
  });

  it("emits one file per comma-separated range", async () => {
    const result = await splitPdf.run(
      {
        files: [await makePdf(6)],
        options: { mode: "ranges", pages: "1-2,5-6" },
      },
      ctx(),
    );

    expect(result.files).toHaveLength(2);
    const second = await PDFDocument.load(result.files[1]!.data);
    expect(second.getPageCount()).toBe(2);
  });
});

describe("rotatePdf", () => {
  it("adds to the existing rotation rather than replacing it", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([200, 300]).setRotation(degrees(90));
    const bytes = await doc.save();
    const file = new File([bytes as BlobPart], "r.pdf", {
      type: "application/pdf",
    });

    const result = await rotatePdf.run(
      { files: [file], options: { angle: "90", pages: "all" } },
      ctx(),
    );

    const rotated = await PDFDocument.load(result.files[0]!.data);
    expect(rotated.getPage(0).getRotation().angle).toBe(180);
  });

  it("wraps past 360", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([200, 300]).setRotation(degrees(270));
    const bytes = await doc.save();
    const file = new File([bytes as BlobPart], "r.pdf", {
      type: "application/pdf",
    });

    const result = await rotatePdf.run(
      { files: [file], options: { angle: "180", pages: "all" } },
      ctx(),
    );

    const rotated = await PDFDocument.load(result.files[0]!.data);
    expect(rotated.getPage(0).getRotation().angle).toBe(90);
  });

  it("only touches the selected pages", async () => {
    const result = await rotatePdf.run(
      { files: [await makePdf(3)], options: { angle: "90", pages: "2" } },
      ctx(),
    );

    const rotated = await PDFDocument.load(result.files[0]!.data);
    expect(rotated.getPage(0).getRotation().angle).toBe(0);
    expect(rotated.getPage(1).getRotation().angle).toBe(90);
    expect(rotated.getPage(2).getRotation().angle).toBe(0);
  });

  it("rejects an unsupported angle", async () => {
    await expect(
      rotatePdf.run(
        { files: [await makePdf(1)], options: { angle: "45", pages: "all" } },
        ctx(),
      ),
    ).rejects.toThrow("errors.invalidRotation");
  });
});

describe("deletePdfPages", () => {
  it("keeps the complement of the selection", async () => {
    const result = await deletePdfPages.run(
      { files: [await makePdf(5)], options: { pages: "2,4" } },
      ctx(),
    );

    const trimmed = await PDFDocument.load(result.files[0]!.data);
    expect(trimmed.getPageCount()).toBe(3);
  });

  it("refuses to delete every page", async () => {
    await expect(
      deletePdfPages.run(
        { files: [await makePdf(2)], options: { pages: "1-2" } },
        ctx(),
      ),
    ).rejects.toThrow("errors.wouldDeleteEveryPage");
  });
});

describe("extractPdfPages", () => {
  it("keeps only the selected pages, in ascending order", async () => {
    const result = await extractPdfPages.run(
      { files: [await makePdf(6)], options: { pages: "5,2" } },
      ctx(),
    );

    const extracted = await PDFDocument.load(result.files[0]!.data);
    expect(extracted.getPageCount()).toBe(2);
    expect(result.files[0]!.name).toBe("doc.extracted.pdf");
  });
});

describe("imageToPdf", () => {
  // 1x1 PNG, the smallest valid input that exercises the real embed path.
  const PNG_1X1 = Uint8Array.from(
    atob(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    ),
    (c) => c.charCodeAt(0),
  );
  const pngFile = (name = "a.png") =>
    new File([PNG_1X1 as BlobPart], name, { type: "image/png" });

  it("adds one page per image", async () => {
    const result = await imageToPdf.run(
      {
        files: [pngFile("a.png"), pngFile("b.png")],
        options: { pageSize: "fit", margin: 0 },
      },
      ctx(),
    );

    const doc = await PDFDocument.load(result.files[0]!.data);
    expect(doc.getPageCount()).toBe(2);
    expect(result.files[0]!.name).toBe("images.pdf");
  });

  it("sizes the page to the image in fit mode", async () => {
    const result = await imageToPdf.run(
      { files: [pngFile()], options: { pageSize: "fit", margin: 0 } },
      ctx(),
    );

    const doc = await PDFDocument.load(result.files[0]!.data);
    const { width, height } = doc.getPage(0).getSize();
    expect(width).toBe(1);
    expect(height).toBe(1);
  });

  it("uses a fixed A4 page when asked", async () => {
    const result = await imageToPdf.run(
      { files: [pngFile()], options: { pageSize: "a4", margin: 24 } },
      ctx(),
    );

    const doc = await PDFDocument.load(result.files[0]!.data);
    expect(doc.getPage(0).getSize().width).toBeCloseTo(595.28, 1);
  });

  it("requires at least one image", async () => {
    await expect(
      imageToPdf.run({ files: [], options: { pageSize: "fit", margin: 0 } }, ctx()),
    ).rejects.toThrow("errors.noFileSelected");
  });
});
