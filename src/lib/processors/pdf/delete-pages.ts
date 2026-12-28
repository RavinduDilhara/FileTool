import { defineProcessor, type Processor } from "@/types/processor";
import { loadSinglePdf, copyPagesToNewDocument } from "./load";
import { invertPageRanges } from "./page-ranges";

type Options = { pages: string };

/**
 * Remove the listed pages. Implemented as "copy the complement" rather than
 * `removePage` in a loop, which would shift indices under its own feet.
 */
const deletePdfPages: Processor<Options> = defineProcessor<Options>({
  id: "deletePdfPages",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 200 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    const { doc, file } = await loadSinglePdf(files, signal);
    onProgress({ fraction: 0.4, stepKey: "progress.selectingPages" });

    const kept = invertPageRanges(options.pages, doc.getPageCount());
    if (kept.length === 0) throw new Error("errors.wouldDeleteEveryPage");

    const result = await copyPagesToNewDocument(doc, kept, signal);
    onProgress({ fraction: 0.9, stepKey: "progress.writingOutput" });

    const data = await result.save({ useObjectStreams: true });
    onProgress({ fraction: 1 });

    return {
      files: [
        {
          name: file.name.replace(/\.pdf$/i, "") + ".trimmed.pdf",
          mime: "application/pdf",
          data,
        },
      ],
    };
  },
});

export default deletePdfPages;
