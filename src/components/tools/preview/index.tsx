"use client";

import dynamic from "next/dynamic";
import type { OutputFile } from "@/types/processor";

/**
 * Dispatches on MIME type. Each viewer is dynamically imported, so a text tool
 * never downloads the PDF renderer and a CSV tool never downloads SheetJS.
 *
 * The dispatch deliberately lives in a module with no viewer imports of its own;
 * adding a `require`-style static import here would collapse all four viewers
 * into one chunk and undo the split.
 */
const TextPreview = dynamic(() =>
  import("./text-preview").then((m) => m.TextPreview),
);
const BlobPreview = dynamic(() =>
  import("./blob-preview").then((m) => m.BlobPreview),
);
const PdfPreview = dynamic(() =>
  import("./pdf-preview").then((m) => m.PdfPreview),
);
const TablePreview = dynamic(() =>
  import("./table-preview").then((m) => m.TablePreview),
);

const SHEET_MIMES = new Set([
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
]);

const TABULAR_MIMES = new Set([
  "text/csv",
  "text/tab-separated-values",
  ...SHEET_MIMES,
]);

export function OutputPreview({ output }: { output: OutputFile }) {
  if (TABULAR_MIMES.has(output.mime)) {
    return <TablePreview output={output} />;
  }
  if (output.mime === "application/pdf") {
    return <PdfPreview output={output} />;
  }
  if (output.mime.startsWith("image/")) {
    return <BlobPreview output={output} />;
  }
  if (output.mime.startsWith("text/") || output.mime === "application/json") {
    return <TextPreview output={output} />;
  }
  return null;
}
