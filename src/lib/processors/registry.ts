import type { Processor, ProcessorRuntime } from "@/types/processor";

/**
 * The lazy processor map.
 *
 * Every value is a dynamic import, so no converter library (pdf-lib, SheetJS,
 * pdf.js, PapaParse) ends up in the shared chunk. The homepage ships none of
 * them, and a PDF tool never downloads SheetJS.
 *
 * `processorRuntimes` is declared statically alongside, because the main thread
 * must know whether to dispatch to the worker WITHOUT importing the processor
 * module first — importing it to read `.runtime` would defeat the entire split.
 * `tests/processors/registry.test.ts` asserts the two never drift.
 */
export const processorLoaders = {
  // PDF
  mergePdf: () => import("./pdf/merge").then((m) => m.default),
  splitPdf: () => import("./pdf/split").then((m) => m.default),
  rotatePdf: () => import("./pdf/rotate").then((m) => m.default),
  deletePdfPages: () => import("./pdf/delete-pages").then((m) => m.default),
  extractPdfPages: () => import("./pdf/extract-pages").then((m) => m.default),
  imageToPdf: () => import("./pdf/image-to-pdf").then((m) => m.default),
  pdfToImage: () => import("./pdf/pdf-to-image").then((m) => m.default),
  fillPdfForm: () => import("./pdf/fill-form").then((m) => m.default),
  signPdf: () => import("./pdf/sign").then((m) => m.default),
  editPdf: () => import("./pdf/edit").then((m) => m.default),

  // Image
  imageConvert: () => import("./image/convert").then((m) => m.default),
  imageCompress: () => import("./image/compress").then((m) => m.default),
  imageResize: () => import("./image/resize").then((m) => m.default),

  // Spreadsheet / data
  excelToCsv: () => import("./sheet/excel-to-csv").then((m) => m.default),
  excelToJson: () => import("./sheet/excel-to-json").then((m) => m.default),
  csvToExcel: () => import("./sheet/csv-to-excel").then((m) => m.default),
  csvToJson: () => import("./sheet/csv-to-json").then((m) => m.default),
  jsonToCsv: () => import("./sheet/json-to-csv").then((m) => m.default),
  jsonToExcel: () => import("./sheet/json-to-excel").then((m) => m.default),

  // Text / developer
  jsonFormat: () => import("./text/json-format").then((m) => m.default),
  base64Encode: () => import("./text/base64").then((m) => m.base64Encode),
  base64Decode: () => import("./text/base64").then((m) => m.base64Decode),
} as const satisfies Record<string, () => Promise<Processor<never>>>;

export type ProcessorId = keyof typeof processorLoaders;

export const processorRuntimes: Record<ProcessorId, ProcessorRuntime> = {
  mergePdf: "worker",
  splitPdf: "worker",
  rotatePdf: "worker",
  deletePdfPages: "worker",
  extractPdfPages: "worker",
  imageToPdf: "worker",
  pdfToImage: "worker",
  fillPdfForm: "worker",
  signPdf: "worker",
  editPdf: "worker",
  imageConvert: "worker",
  imageCompress: "worker",
  imageResize: "worker",
  excelToCsv: "worker",
  excelToJson: "worker",
  csvToExcel: "worker",
  csvToJson: "worker",
  jsonToCsv: "worker",
  jsonToExcel: "worker",
  jsonFormat: "main",
  base64Encode: "worker",
  base64Decode: "worker",
};

export function isProcessorId(value: string): value is ProcessorId {
  return Object.hasOwn(processorLoaders, value);
}

/**
 * Resolve a processor by id. The `ProcessorId` type means an untrusted slug can
 * never reach an arbitrary function; the runtime guard covers hand-written ids.
 */
export async function loadProcessor(id: ProcessorId): Promise<Processor<never>> {
  const loader = processorLoaders[id];
  if (!loader) throw new Error(`Unknown processor: ${id}`);
  return loader();
}
