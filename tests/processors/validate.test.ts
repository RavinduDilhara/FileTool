import { describe, expect, it } from "vitest";
import { validateSelection, extensionOf } from "@/lib/files/validate";
import { getTool } from "@/config/tools";

const mergeTool = getTool("merge-pdf")!;
const jsonTool = getTool("json-formatter")!;

function file(name: string, size: number, type = ""): File {
  const blob = new File([new Uint8Array(size)], name, { type });
  return blob;
}

describe("validateSelection", () => {
  it("requires a file", () => {
    expect(validateSelection([], mergeTool)?.messageKey).toBe(
      "errors.noFileSelected",
    );
  });

  it("no longer rejects a multi-file selection for a one-file tool", () => {
    // Since Phase 3 the batch queue runs a one-file processor once per file, so
    // the selection itself is valid; the per-run limit is what applies.
    const files = [file("a.json", 10), file("b.json", 10)];
    expect(validateSelection(files, jsonTool)).toBeNull();
  });

  it("still enforces a processor's per-run maxFiles", () => {
    const files = [file("a.json", 10), file("b.json", 10)];
    expect(
      validateSelection(files, jsonTool, {
        maxFiles: 1,
        maxTotalBytes: 1_000,
      })?.messageKey,
    ).toBe("errors.tooManyFiles");
  });

  it("rejects unsupported extensions", () => {
    expect(validateSelection([file("a.docx", 10)], mergeTool)?.messageKey).toBe(
      "errors.unsupportedType",
    );
  });

  it("accepts a correct extension even with an empty MIME type", () => {
    expect(validateSelection([file("a.pdf", 10)], mergeTool)).toBeNull();
  });

  it("rejects empty files", () => {
    expect(validateSelection([file("a.pdf", 0)], mergeTool)?.messageKey).toBe(
      "errors.emptyFile",
    );
  });

  it("enforces processor limits when supplied", () => {
    const limits = { maxFiles: 1, maxTotalBytes: 5 };
    expect(
      validateSelection([file("a.pdf", 10)], mergeTool, limits)?.messageKey,
    ).toBe("errors.tooLarge");
  });

  it("extracts extensions case-insensitively", () => {
    expect(extensionOf("Report.PDF")).toBe(".pdf");
    expect(extensionOf("noext")).toBe("");
  });
});
