import { PDFDocument } from "pdf-lib";
import {
  defineProcessor,
  throwIfAborted,
  type Processor,
} from "@/types/processor";

type Options = { addBookmarkPerFile: boolean };

/**
 * Merge several PDFs into one, in the order the user arranged them.
 *
 * Phase-0 reference implementation for the `worker` runtime: real files, real
 * byte output, genuine incremental progress, and abort checks between units of
 * work so cancellation is responsive on large inputs.
 */
const mergePdf: Processor<Options> = defineProcessor<Options>({
  id: "mergePdf",
  runtime: "worker",
  limits: { maxFiles: 50, maxTotalBytes: 300 * 1024 * 1024 },

  async run({ files, options }, { onProgress, signal }) {
    if (files.length < 2) {
      throw new Error("errors.needAtLeastTwoFiles");
    }

    const merged = await PDFDocument.create();
    const warnings: string[] = [];

    for (const [index, file] of files.entries()) {
      throwIfAborted(signal);
      onProgress({
        fraction: index / files.length,
        stepKey: "progress.mergingFile",
        stepValues: { current: index + 1, total: files.length },
      });

      const bytes = new Uint8Array(await file.arrayBuffer());
      throwIfAborted(signal);

      let source: PDFDocument;
      try {
        source = await PDFDocument.load(bytes, { ignoreEncryption: false });
      } catch {
        // A single unreadable input shouldn't discard the whole job.
        warnings.push(`warnings.skippedUnreadableFile:${file.name}`);
        continue;
      }

      const pageIndices = source.getPageIndices();
      const copied = await merged.copyPages(source, pageIndices);
      for (const page of copied) merged.addPage(page);

      if (options.addBookmarkPerFile) {
        // pdf-lib has no outline API yet; recorded so the UI can say so.
        warnings.push("warnings.bookmarksUnsupported");
      }
    }

    if (merged.getPageCount() === 0) {
      throw new Error("errors.noReadablePages");
    }

    throwIfAborted(signal);
    onProgress({ fraction: 0.95, stepKey: "progress.writingOutput" });

    const data = await merged.save({ useObjectStreams: true });
    onProgress({ fraction: 1 });

    return {
      files: [{ name: "merged.pdf", mime: "application/pdf", data }],
      warnings: [...new Set(warnings)],
    };
  },
});

export default mergePdf;
