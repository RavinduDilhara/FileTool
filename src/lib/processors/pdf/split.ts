import { defineProcessor, throwIfAborted, type Processor } from "@/types/processor";
import { loadSinglePdf, copyPagesToNewDocument } from "./load";
import { parsePageRangeGroups, numberedName } from "./page-ranges";

type Options = { mode: string; pages: string };

/**
 * Split one PDF into several. `everyPage` yields one file per page; `ranges`
 * yields one file per comma-separated group, so "1-3,7-9" produces two files.
 */
const splitPdf: Processor<Options> = defineProcessor<Options>({
  id: "splitPdf",
  runtime: "worker",
  limits: { maxFiles: 1, maxTotalBytes: 200 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    const { doc, file } = await loadSinglePdf(files, signal);
    const pageCount = doc.getPageCount();

    const groups =
      options.mode === "everyPage"
        ? Array.from({ length: pageCount }, (_, i) => [i])
        : parsePageRangeGroups(options.pages, pageCount);

    const outputs = [];
    for (const [index, group] of groups.entries()) {
      throwIfAborted(signal);
      onProgress({
        fraction: index / groups.length,
        stepKey: "progress.writingPart",
        stepValues: { current: index + 1, total: groups.length },
      });

      const part = await copyPagesToNewDocument(doc, group, signal);
      outputs.push({
        name: numberedName(file.name, index, groups.length, "pdf"),
        mime: "application/pdf",
        data: await part.save({ useObjectStreams: true }),
      });
    }

    onProgress({ fraction: 1 });
    return { files: outputs };
  },
});

export default splitPdf;
