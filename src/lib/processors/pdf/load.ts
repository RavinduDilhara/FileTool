import { PDFDocument } from "pdf-lib";
import { throwIfAborted } from "@/types/processor";

/**
 * Load the single input PDF for the one-file PDF tools.
 * Centralises the encrypted / corrupt handling so each tool doesn't repeat it.
 */
export async function loadSinglePdf(
  files: File[],
  signal: AbortSignal,
): Promise<{ doc: PDFDocument; file: File }> {
  const file = files[0];
  if (!file) throw new Error("errors.noFileSelected");

  const bytes = new Uint8Array(await file.arrayBuffer());
  throwIfAborted(signal);

  try {
    return { doc: await PDFDocument.load(bytes), file };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "";
    if (/encrypt/i.test(message)) throw new Error("errors.pdfEncrypted");
    throw new Error("errors.pdfUnreadable");
  }
}

/** Build a new document from a page subset, preserving order. */
export async function copyPagesToNewDocument(
  source: PDFDocument,
  indices: number[],
  signal: AbortSignal,
): Promise<PDFDocument> {
  const target = await PDFDocument.create();
  const copied = await target.copyPages(source, indices);
  for (const page of copied) {
    throwIfAborted(signal);
    target.addPage(page);
  }
  return target;
}
