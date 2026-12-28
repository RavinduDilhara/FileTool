import { defineProcessor, type Processor } from "@/types/processor";
import { loadSinglePdf, copyPagesToNewDocument } from "./load";
import { parsePageRanges } from "./page-ranges";

type Options = { pages: string };

/** Keep only the listed pages, as one document. */
const extractPdfPages: Processor<Options> = defineProcessor<Options>({
  id: "extractPdfPages",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 200 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    const { doc, file } = await loadSinglePdf(files, signal);
    onProgress({ fraction: 0.4, stepKey: "progress.selectingPages" });

    const indices = parsePageRanges(options.pages, doc.getPageCount());
    if (indices.length === 0) throw new Error("errors.emptyPageRange");

    const extracted = await copyPagesToNewDocument(doc, indices, signal);
    onProgress({ fraction: 0.9, stepKey: "progress.writingOutput" });

    const data = await extracted.save({ useObjectStreams: true });
    onProgress({ fraction: 1 });

    return {
      files: [
        {
          name: file.name.replace(/\.pdf$/i, "") + ".extracted.pdf",
          mime: "application/pdf",
          data,
        },
      ],
    };
  },
});

export default extractPdfPages;
