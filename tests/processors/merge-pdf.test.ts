import { describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import mergePdf from "@/lib/processors/pdf/merge";

async function makePdf(pageCount: number, name: string): Promise<File> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) doc.addPage([200, 200]);
  const bytes = await doc.save();
  return new File([bytes as BlobPart], name, { type: "application/pdf" });
}

const ctx = (signal = new AbortController().signal) => ({
  onProgress: vi.fn(),
  signal,
});

describe("mergePdf", () => {
  it("concatenates pages in order", async () => {
    const result = await mergePdf.run(
      {
        files: [await makePdf(2, "a.pdf"), await makePdf(3, "b.pdf")],
        options: { addBookmarkPerFile: false },
      },
      ctx(),
    );

    const merged = await PDFDocument.load(result.files[0]!.data);
    expect(merged.getPageCount()).toBe(5);
    expect(result.files[0]!.name).toBe("merged.pdf");
    expect(result.files[0]!.mime).toBe("application/pdf");
  });

  it("rejects a single file", async () => {
    await expect(
      mergePdf.run(
        { files: [await makePdf(1, "a.pdf")], options: { addBookmarkPerFile: false } },
        ctx(),
      ),
    ).rejects.toThrow("errors.needAtLeastTwoFiles");
  });

  it("skips an unreadable file but keeps the job", async () => {
    const broken = new File(["not a pdf"], "broken.pdf", {
      type: "application/pdf",
    });
    const result = await mergePdf.run(
      {
        files: [await makePdf(1, "a.pdf"), broken, await makePdf(1, "c.pdf")],
        options: { addBookmarkPerFile: false },
      },
      ctx(),
    );

    const merged = await PDFDocument.load(result.files[0]!.data);
    expect(merged.getPageCount()).toBe(2);
    expect(result.warnings?.[0]).toContain("warnings.skippedUnreadableFile");
  });

  it("fails when nothing is readable", async () => {
    const broken = () => new File(["x"], "b.pdf", { type: "application/pdf" });
    await expect(
      mergePdf.run(
        { files: [broken(), broken()], options: { addBookmarkPerFile: false } },
        ctx(),
      ),
    ).rejects.toThrow("errors.noReadablePages");
  });

  it("aborts promptly when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      mergePdf.run(
        {
          files: [await makePdf(1, "a.pdf"), await makePdf(1, "b.pdf")],
          options: { addBookmarkPerFile: false },
        },
        ctx(controller.signal),
      ),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("reports per-file progress", async () => {
    const context = ctx();
    await mergePdf.run(
      {
        files: [await makePdf(1, "a.pdf"), await makePdf(1, "b.pdf")],
        options: { addBookmarkPerFile: false },
      },
      context,
    );

    const steps = context.onProgress.mock.calls.map((c) => c[0].stepKey);
    expect(steps).toContain("progress.mergingFile");
    expect(steps).toContain("progress.writingOutput");
  });
});
